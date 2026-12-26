import { BadRequestException, ForbiddenException, Logger } from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';

function host(requestId = 'req-1') {
  const res: Record<string, any> = { locals: {}, headersSent: false };
  res.status = jest.fn(() => res);
  res.json = jest.fn(() => res);
  const req = { method: 'POST', url: '/x', requestId };
  return {
    res,
    host: {
      getType: () => 'http',
      switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }),
    } as never,
  };
}

function prismaError(code: string, meta?: Record<string, unknown>) {
  const e = new Error(
    'Invalid `prisma.menuItem.create()` invocation:\n\nUnique constraint failed on the fields: (`code`)',
  ) as Error & { code: string; meta?: unknown };
  e.name = 'PrismaClientKnownRequestError';
  e.code = code;
  e.meta = meta;
  return e;
}

describe('MONITOR-1 AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();
  beforeAll(() => jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined));

  it('never leaks an unexpected error message, returns the request id, keeps the real reason for monitoring', () => {
    const { res, host: h } = host();
    filter.catch(new TypeError("Cannot read properties of undefined (reading 'id')"), h);
    expect(res.status).toHaveBeenCalledWith(500);
    const body = res.json.mock.calls[0][0];
    expect(body.error.code).toBe('INTERNAL_SERVER_ERROR');
    expect(body.error.message).not.toContain('Cannot read');
    expect(body.error.requestId).toBe('req-1');
    expect(res.locals.monitorError.message).toContain('Cannot read');
    expect(res.locals.monitorError.stack).toContain('TypeError');
  });

  it('maps a Prisma unique violation to 409 instead of a 500 with the query text', () => {
    const { res, host: h } = host();
    filter.catch(prismaError('P2002', { target: ['code'] }), h);
    expect(res.status).toHaveBeenCalledWith(409);
    const body = res.json.mock.calls[0][0];
    expect(body.error).toMatchObject({ code: 'UNIQUE_CONSTRAINT', details: { fields: ['code'] } });
    expect(JSON.stringify(body)).not.toContain('prisma');
  });

  it('maps a missing record (P2025) to 404', () => {
    const { res, host: h } = host();
    filter.catch(prismaError('P2025'), h);
    expect(res.status).toHaveBeenCalledWith(404);
  });

  it('keeps validation details and HttpException codes/details', () => {
    const v = host();
    filter.catch(new BadRequestException({ message: ['name must be a string'] }), v.host);
    expect(v.res.json.mock.calls[0][0].error).toMatchObject({
      code: 'VALIDATION_ERROR',
      details: ['name must be a string'],
    });
    const f = host();
    filter.catch(
      new ForbiddenException({
        code: 'PLATFORM_FORBIDDEN',
        message: 'No',
        details: { required: ['a.view'] },
      }),
      f.host,
    );
    expect(f.res.json.mock.calls[0][0].error).toEqual({
      code: 'PLATFORM_FORBIDDEN',
      message: 'No',
      details: { required: ['a.view'] },
      requestId: 'req-1',
    });
  });

  it('body-parser 413 / aborted are 4xx, not 500', () => {
    const big = Object.assign(new Error('request entity too large'), {
      status: 413,
      statusCode: 413,
      expose: true,
      type: 'entity.too.large',
    });
    const a = host();
    filter.catch(big, a.host);
    expect(a.res.status).toHaveBeenCalledWith(413);
    expect(a.res.json.mock.calls[0][0].error.code).toBe('PAYLOAD_TOO_LARGE');
    const aborted = Object.assign(new Error('request aborted'), {
      status: 400,
      type: 'request.aborted',
    });
    const b = host();
    filter.catch(aborted, b.host);
    expect(b.res.status).toHaveBeenCalledWith(400);
  });

  it('malformed JSON never echoes the body back', () => {
    const { res, host: h } = host();
    filter.catch(
      new BadRequestException(`Unexpected token 'h', "{"password":"hunter2"" is not valid JSON`),
      h,
    );
    const body = res.json.mock.calls[0][0];
    expect(body.error.code).toBe('INVALID_JSON');
    expect(JSON.stringify(body)).not.toContain('hunter2');
    expect(JSON.stringify(res.locals.monitorError)).not.toContain('hunter2');
  });

  it('stores only the kind + reason of a Prisma error, never its argument dump', () => {
    const e = new Error(
      '\nInvalid `prisma.user.create()` invocation:\n\n{\n  data: {\n    passwordHash: "$argon2id$secret",\n    email: "a@b.am"\n  }\n}\n\nArgument `fullName` is missing.',
    ) as Error & { code?: string };
    e.name = 'PrismaClientValidationError';
    e.stack = `${e.message}\n    at Object.create (/app/x.js:1:1)`;
    const { res, host: h } = host();
    filter.catch(e, h);
    expect(res.status).toHaveBeenCalledWith(500);
    const stored = JSON.stringify(res.locals.monitorError);
    expect(stored).not.toContain('argon2');
    expect(stored).not.toContain('a@b.am');
    expect(res.locals.monitorError.message).toContain('Argument `fullName` is missing.');
    expect(res.locals.monitorError.stack).toContain('at Object.create');
  });

  it('turns a 413 into PAYLOAD_TOO_LARGE (was a bare "ERROR")', () => {
    const { res, host: h } = host();
    const { PayloadTooLargeException } = jest.requireActual('@nestjs/common');
    filter.catch(new PayloadTooLargeException('File too large'), h);
    expect(res.json.mock.calls[0][0].error.code).toBe('PAYLOAD_TOO_LARGE');
  });
});
