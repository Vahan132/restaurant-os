import { Global, Module } from '@nestjs/common';
import { MonitorService } from './application/monitor.service';
import { OptionalPrincipalResolver } from './application/optional-principal.resolver';
import { ClientEventsController } from './presentation/client-events.controller';

/**
 * MONITOR-1 — platform-wide monitoring log.
 *
 * Recording is process-wide (application/monitor-recorder.ts) and wired in
 * main.ts: the request middleware (every action / failure), the exception
 * filters (errors with stack), the MonitorLogger (every Logger.error/warn) and
 * the process crash handlers. This module persists the buffer, prunes old rows
 * and receives client (web / mobile app) error reports.
 *
 * Loaded in CLOUD and EDGE: a hub keeps its own log locally. Reading the log
 * (Platform Admin → Monitoring) lives in the cloud-only PlatformModule.
 */
@Global()
@Module({
  providers: [MonitorService, OptionalPrincipalResolver],
  controllers: [ClientEventsController],
  exports: [MonitorService],
})
export class MonitoringModule {}
