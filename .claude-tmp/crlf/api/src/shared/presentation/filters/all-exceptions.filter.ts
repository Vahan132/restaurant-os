import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Request, Response } from 'express';

/** Standard error envelope shape (see CONVENTIONS.md). */
export interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    /** MONITOR-1: quote this to support — it finds the exact request in Platform Admin → Monitoring. */
    requestId?: string;
  };
}

/** Map an HTTP status to a default UPPER_SNAKE error code. */
export function defaultCodeForStatus(status: number): string {
  const map: Record<number, string> = {
    [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
    [HttpStatus.UNAUTHORIZED]: 'UNAUTHORIZED',
    [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
    [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
    [HttpStatus.METHOD_NOT_ALLOWED]: 'METHOD_NOT_ALLOWED',
    [HttpStatus.REQUEST_TIMEOUT]: 'REQUEST_TIMEOUT',
    [HttpStatus.CONFLICT]: 'CONFLICT',
    [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
    [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'UNSUPPORTED_MEDIA_TYPE',
    [HttpStatus.UNPROCESSABLE_ENTITY]: 'UNPROCESSABLE_ENTITY',
    [HttpStatus.TOO_MANY_REQUESTS]: 'TOO_MANY_REQUESTS',
    [HttpStatus.INTERNAL_SERVER_ERROR]: 'INTERNAL_SERVER_ERROR',
    [HttpStatus.BAD_GATEWAY]: 'BAD_GATEWAY',
    [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
    [HttpStatus.GATEWAY_TIMEOUT]: 'GATEWAY_TIMEOUT',
  };
  return map[status] ?? 'ERROR';
}

interface PrismaLikeError {
  name: string;
  code?: string;
  meta?: Record<string, unknown>;
}

function isPrismaError(e: unknown): e is PrismaLikeError {
  return e instanceof Error && typeof e.name === 'string' && e.name.startsWith('PrismaClient');
}

/**
 * Translate the Prisma errors a client can legitimately cause into proper 4xx
 * responses (instead of a 500 that leaked the raw query text). Anything else
 * from Prisma stays a 500 with a generic message.
 */
export function mapPrismaError(
  e: PrismaLikeError,
): { status: number; code: string; message: string; details?: unknown } | null {
  if (e.name === 'PrismaClientKnownRequestError') {
    switch (e.code) {
      case 'P2002': {
        const target = e.meta?.target;
        return {
          status: HttpStatus.CONFLICT,
          code: 'UNIQUE_CONSTRAINT',
          message: 'A record with the same value already exists.',
          ...(target ? { details: { fields: target } } : {}),
        };
      }
      case 'P2025':
        return { status: HttpStatus.NOT_FOUND, code: 'NOT_FOUND', message: 'Record not found.' };
      case 'P2003':
        return {
          status: HttpStatus.CONFLICT,
          code: 'RELATION_CONSTRAINT',
          message: 'This record is linked to other data and cannot be changed this way.',
        };
      case 'P2000':
        return {
          status: HttpStatus.BAD_REQUEST,
          code: 'VALUE_TOO_LONG',
          message: 'A value is too long.',
        };
      case 'P2034':
        return {
          status: HttpStatus.CONFLICT,
          code: 'WRITE_CONFLICT',
          message: 'Someone else changed this at the same time. Please try again.',
        };
      default:
        return null;
    }
  }
  if (e.name === 'PrismaClientInitializationError') {
    return {
      status: HttpStatus.SERVICE_UNAVAILABLE,
      code: 'DATABASE_UNAVAILABLE',
      message: 'The service is temporarily unavailable. Please try again shortly.',
    };
  }
  return null;
}

const INVALID_JSON_MESSAGE = 'The request body is not valid JSON.';

function isJsonParseMessage(message: string): boolean {
  return /JSON|Unexpected (token|end of)/i.test(message);
}

interface ClientHttpError extends Error {
  status?: number;
  statusCode?: number;
  type?: string;
  expose?: boolean;
}

/** An http-errors style 4xx (what body-parser throws). */
function isClientHttpError(e: unknown): e is ClientHttpError {
  if (!(e instanceof Error)) return false;
  const status = (e as ClientHttpError).status ?? (e as ClientHttpError).statusCode;
  return typeof status === 'number' && status >= 400 && status < 500;
}

/** "PrismaClientKnownRequestError P2002 (MenuItem): Unique constraint failed …" — no arguments. */
export function summarizePrismaError(e: PrismaLikeError & { message?: string }): string {
  const lines = (e.message ?? '')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
  const invocation = lines.find((l) => l.startsWith('Invalid `')) ?? '';
  const reason = lines[lines.length - 1] ?? '';
  const model = typeof e.meta?.modelName === 'string' ? ` (${e.meta.modelName})` : '';
  const head = `${e.name}${e.code ? ` ${e.code}` : ''}${model}`;
  return [head, invocation.replace(/ invocation.*$/, ''), reason.slice(0, 300)]
    .filter(Boolean)
    .join(': ');
}

/** Keep only the "at …" frames of a stack (drops a message that embeds data). */
export function stackFramesOnly(stack: string | undefined): string | undefined {
  if (!stack) return stack;
  const frames = stack.split('\n').filter((l) => /^\s+at /.test(l));
  return frames.length ? frames.join('\n') : undefined;
}

/**
 * Global exception filter. Normalizes every thrown error into:
 *   { error: { code, message, details?, requestId } }
 * with the correct HTTP status.
 *
 * MONITOR-1: leaves the error (with stack) on `res.locals.monitorError` so the
 * request monitor records it, and never sends an unexpected error's internal
 * message to the client — they get a generic message plus the request id.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    // Only HTTP is handled here (gateways have their own exception handling).
    if (host.getType() !== 'http') return;
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code = 'INTERNAL_SERVER_ERROR';
    let message = 'Something went wrong on our side. Please try again.';
    let details: unknown;
    /** The real reason, for the monitoring log only. */
    let internalMessage = exception instanceof Error ? exception.message : String(exception);
    let stack = exception instanceof Error ? exception.stack : undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      code = defaultCodeForStatus(status);
      const res = exception.getResponse();

      if (typeof res === 'string') {
        message = res;
      } else if (res && typeof res === 'object') {
        const r = res as Record<string, unknown>;
        // class-validator ValidationPipe returns { message: string[] | string }
        if (Array.isArray(r.message)) {
          code = 'VALIDATION_ERROR';
          message = 'Request validation failed';
          details = r.message;
        } else if (typeof r.message === 'string') {
          message = r.message;
        }
        if (typeof r.code === 'string') {
          code = r.code;
        } else if (status === HttpStatus.BAD_REQUEST && isJsonParseMessage(message)) {
          // Nest turns body-parser's SyntaxError into a 400 whose V8 message can
          // quote the raw body (e.g. the start of {"password":…}) — never echo it.
          code = 'INVALID_JSON';
          message = INVALID_JSON_MESSAGE;
        }
        if (r.details !== undefined && details === undefined) {
          details = r.details;
        }
      }
      internalMessage = message;
    } else if (isPrismaError(exception)) {
      // Prisma messages / stacks embed the full call arguments (user data, hashes):
      // keep only the error kind and its reason for the monitoring log.
      internalMessage = summarizePrismaError(exception);
      stack = stackFramesOnly((exception as Error).stack);
      const mapped = mapPrismaError(exception);
      if (mapped) {
        status = mapped.status;
        code = mapped.code;
        message = mapped.message;
        details = mapped.details;
      }
    } else if (isClientHttpError(exception)) {
      // body-parser / http-errors (413 entity.too.large, 400 request.aborted,
      // 415 charset…): not HttpExceptions, but the client's fault — not a 500.
      status = exception.status ?? exception.statusCode ?? HttpStatus.BAD_REQUEST;
      code =
        exception.type === 'entity.parse.failed' ? 'INVALID_JSON' : defaultCodeForStatus(status);
      message =
        code === 'INVALID_JSON'
          ? INVALID_JSON_MESSAGE
          : status === HttpStatus.PAYLOAD_TOO_LARGE
            ? 'The request is too large.'
            : 'The request could not be read.';
      internalMessage = `${exception.type ?? exception.name}: ${message}`;
    }

    if (status >= HttpStatus.INTERNAL_SERVER_ERROR) {
      this.logger.error(
        `${request.method} ${request.url} -> ${status} ${code}: ${internalMessage} [req ${request.requestId ?? '-'}]`,
        stack,
      );
    }

    response.locals.monitorError = {
      code,
      message: status >= HttpStatus.INTERNAL_SERVER_ERROR ? internalMessage : message,
      // Only server errors need a stack (a 4xx stack can embed the client's input).
      stack: status >= HttpStatus.INTERNAL_SERVER_ERROR ? stack : undefined,
      name: exception instanceof Error ? exception.name : undefined,
      details,
    };

    if (response.headersSent) return;
    const body: ErrorResponseBody = {
      error: {
        code,
        message,
        ...(details !== undefined ? { details } : {}),
        ...(request.requestId ? { requestId: request.requestId } : {}),
      },
    };

    response.status(status).json(body);
  }
}
