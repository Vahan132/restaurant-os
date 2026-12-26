/**
 * MONITOR-1 — shape of one monitoring event before it is persisted
 * (mirrors the `monitor_events` table). Framework-free.
 */
export type MonitorKind = 'REQUEST' | 'CLIENT' | 'LOG' | 'JOB' | 'CRASH' | 'SYSTEM';
export type MonitorLevelName = 'INFO' | 'WARN' | 'ERROR' | 'FATAL';
export type MonitorActorType =
  | 'STAFF'
  | 'PLATFORM'
  | 'CONSUMER'
  | 'DEVICE'
  | 'ANONYMOUS'
  | 'SYSTEM';

export interface MonitorEventInput {
  kind: MonitorKind;
  level: MonitorLevelName;
  source: string;
  requestId?: string | null;
  method?: string | null;
  path?: string | null;
  route?: string | null;
  statusCode?: number | null;
  durationMs?: number | null;
  action?: string | null;
  errorCode?: string | null;
  message?: string | null;
  stack?: string | null;
  context?: Record<string, unknown> | null;
  actorType?: MonitorActorType | null;
  actorId?: string | null;
  organizationId?: string | null;
  restaurantId?: string | null;
  branchId?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  appVersion?: string | null;
  fingerprint?: string | null;
  /** Set by the recorder; callers may pass it for client events (clamped). */
  createdAt?: Date;
}

/** Web/mobile apps that may report client events. */
export const CLIENT_SOURCES = [
  'admin',
  'pos',
  'kds',
  'customer',
  'website',
  'platform-admin',
  'staff-app',
  'customer-app',
] as const;
export type ClientSource = (typeof CLIENT_SOURCES)[number];
