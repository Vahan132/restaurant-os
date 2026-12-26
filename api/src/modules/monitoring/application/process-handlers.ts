import { monitor } from './monitor-recorder';

let installed = false;

/**
 * MONITOR-1 — last line of defence for the API process.
 *
 *  - unhandledRejection: recorded as a CRASH (ERROR) and the process keeps
 *    serving. (Node's default is to exit, which took the whole API — or a
 *    branch's hub — down over one forgotten `.catch()`.)
 *  - uncaughtException: recorded as FATAL, flushed to the database (max 3 s),
 *    then the process exits(1) so Docker restarts it from a clean state, as
 *    Node recommends after an uncaught exception.
 */
export function installProcessMonitoring(source: string): void {
  if (installed) return;
  installed = true;

  process.on('unhandledRejection', (reason) => {
    const err = reason instanceof Error ? reason : null;
    console.error('[monitor] Unhandled promise rejection:', reason);
    monitor.record({
      kind: 'CRASH',
      level: 'ERROR',
      source,
      action: 'unhandledRejection',
      errorCode: err?.name ?? 'UnhandledRejection',
      message: err?.message ?? String(reason),
      stack: err?.stack ?? null,
      actorType: 'SYSTEM',
    });
  });

  process.on('uncaughtException', (error, origin) => {
    console.error(`[monitor] Uncaught exception (${origin}):`, error);
    monitor.record({
      kind: 'CRASH',
      level: 'FATAL',
      source,
      action: origin,
      errorCode: error?.name ?? 'UncaughtException',
      message: error?.message ?? String(error),
      stack: error?.stack ?? null,
      actorType: 'SYSTEM',
      context: { pid: process.pid, uptimeSeconds: Math.round(process.uptime()) },
    });
    const timeout = new Promise((resolve) => setTimeout(resolve, 3_000));
    void Promise.race([monitor.flush(), timeout]).finally(() => process.exit(1));
  });
}
