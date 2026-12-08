import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import { Request, Response } from 'express';
import { DomainError } from '../../domain/domain-error';
import { ErrorResponseBody } from './all-exceptions.filter';

/**
 * Maps domain errors (DomainError subclasses) to the standard error shape using
 * their `code` and `httpStatus`. Registered before the catch-all filter.
 *
 * MONITOR-1: also hands the error to the request monitor and returns the
 * request id; a 5xx domain error is logged with its stack.
 */
@Catch(DomainError)
export class DomainExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(DomainExceptionFilter.name);

  catch(exception: DomainError, host: ArgumentsHost): void {
    if (host.getType() !== 'http') return;
    const response = host.switchToHttp().getResponse<Response>();
    const request = host.switchToHttp().getRequest<Request>();
    const details = (exception as DomainError & { details?: unknown }).details;

    response.locals.monitorError = {
      code: exception.code,
      message: exception.message,
      stack: exception.stack,
      name: exception.name,
      details,
    };
    if (exception.httpStatus >= 500) {
      this.logger.error(
        `${request.method} ${request.url} -> ${exception.httpStatus} ${exception.code}: ${exception.message} [req ${request.requestId ?? '-'}]`,
        exception.stack,
      );
    }
    if (response.headersSent) return;

    const body: ErrorResponseBody = {
      error: {
        code: exception.code,
        message: exception.message,
        ...(details !== undefined ? { details } : {}),
        ...(request.requestId ? { requestId: request.requestId } : {}),
      },
    };
    response.status(exception.httpStatus).json(body);
  }
}
