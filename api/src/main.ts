import 'reflect-metadata';
import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { apiSource } from './modules/monitoring/application/monitor.service';
import { monitor, settingsFromEnv } from './modules/monitoring/application/monitor-recorder';
import { installProcessMonitoring } from './modules/monitoring/application/process-handlers';
import { MonitorLogger } from './modules/monitoring/infrastructure/monitor-logger';
import { requestMonitorMiddleware } from './modules/monitoring/presentation/request-monitor.middleware';
import { RedisIoAdapter } from './modules/realtime/infrastructure/redis-io.adapter';
import { AppConfig } from './shared/infrastructure/config/env.schema';
import { AllExceptionsFilter } from './shared/presentation/filters/all-exceptions.filter';
import { DomainExceptionFilter } from './shared/presentation/filters/domain-exception.filter';
import { ResponseEnvelopeInterceptor } from './shared/presentation/interceptors/response-envelope.interceptor';
import { setupSwagger } from './shared/presentation/swagger';

async function bootstrap(): Promise<void> {
  // MONITOR-1: recording starts before Nest so boot failures are captured too;
  // the buffer is written to the DB once MonitorService is up.
  monitor.configure(settingsFromEnv());
  installProcessMonitoring(apiSource());

  // PAYNET-1: rawBody keeps the exact request bytes (req.rawBody) so payment
  // webhooks can verify their HMAC signature over the raw body.
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    bufferLogs: false,
    rawBody: true,
    // MONITOR-1: prints like the default logger + records every error/warning.
    logger: new MonitorLogger(apiSource()),
  });
  // MONITOR-1: first middleware — request id + one monitoring event per action /
  // failure / slow request (see request-monitor.middleware.ts).
  const slowMs = Number(process.env.MONITOR_SLOW_MS);
  const captureBody = process.env.MONITOR_CAPTURE_BODY;
  app.use(
    requestMonitorMiddleware({
      source: apiSource(),
      slowMs: Number.isFinite(slowMs) && slowMs > 0 ? slowMs : 1_500,
      logReads: process.env.MONITOR_LOG_READS === 'true',
      captureBody: captureBody === 'all' || captureBody === 'none' ? captureBody : 'errors',
    }),
  );
  // REPORT-XLSX-1: report exports POST the rendered table (can exceed the 100kb default).
  app.useBodyParser('json', { limit: '5mb' });
  const logger = new Logger('Bootstrap');
  const config = app.get(ConfigService<AppConfig, true>);

  // Trust the reverse proxy (Nginx + Tailscale) so `req.ip` / `X-Forwarded-For`
  // resolve to the REAL client IP (3A). Without this every request looks like the
  // proxy IP and branch IP policy is meaningless. Accepts a hop count, a boolean,
  // or a subnet/keyword Express understands.
  const trustProxyRaw = config.get('TRUST_PROXY', { infer: true });
  const trustProxy: boolean | number | string =
    trustProxyRaw === 'true'
      ? true
      : trustProxyRaw === 'false'
        ? false
        : /^\d+$/.test(trustProxyRaw)
          ? Number(trustProxyRaw)
          : trustProxyRaw;
  // Set on the underlying Express instance (INestApplication has no `.set`).
  (app.getHttpAdapter().getInstance() as { set(k: string, v: unknown): void }).set(
    'trust proxy',
    trustProxy,
  );
  logger.log(`trust proxy = ${String(trustProxy)} (real client IP from X-Forwarded-For)`);

  // Global request validation.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  // Standard error shape + success envelope.
  // DomainExceptionFilter handles DomainError; AllExceptionsFilter is the catch-all.
  app.useGlobalFilters(new AllExceptionsFilter(), new DomainExceptionFilter());
  app.useGlobalInterceptors(new ResponseEnvelopeInterceptor());

  // CORS from env.
  const corsOrigins = config.get('CORS_ORIGINS', { infer: true });
  app.enableCors({
    origin: corsOrigins === '*' ? true : corsOrigins,
    credentials: true,
    // MONITOR-1: let the apps read the request id to show / report it.
    exposedHeaders: ['X-Request-Id'],
  });

  // Real-time: Socket.IO adapter.
  //  - CLOUD: Redis adapter so broadcasts fan out across every API instance.
  //  - EDGE: default in-process adapter (single node, no Redis).
  // Must be set before the server starts listening.
  if (config.get('APP_MODE', { infer: true }) === 'EDGE') {
    logger.log('EDGE mode: using in-process Socket.IO adapter (no Redis)');
  } else {
    const redisIoAdapter = new RedisIoAdapter(app, config.get('REDIS_URL', { infer: true }));
    await redisIoAdapter.connectToRedis();
    app.useWebSocketAdapter(redisIoAdapter);
  }

  // Swagger at /docs.
  setupSwagger(app);

  // Graceful shutdown (Prisma onModuleDestroy etc.).
  app.enableShutdownHooks();

  const port = config.get('PORT', { infer: true });
  await app.listen(port);
  logger.log(`Restaurant OS API listening on http://localhost:${port}`);
  logger.log(`Swagger UI available at http://localhost:${port}/docs`);
}

bootstrap().catch((err: Error) => {
  // MONITOR-1: a failed boot (bad env, DB unreachable…) used to be an unhandled
  // rejection with no trace of why; log it clearly and exit for the restart policy.
  console.error('[bootstrap] API failed to start:', err);
  process.exit(1);
});
