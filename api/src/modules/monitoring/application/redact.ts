import { createHash } from 'node:crypto';

/**
 * MONITOR-1 — keep secrets and oversized payloads out of the monitoring log.
 * Pure helpers (unit-tested in redact.spec.ts).
 */

/** Keys whose VALUES are never stored (matched case-insensitively, ignoring _ and -). */
const SECRET_KEY_PARTS = [
  'password',
  'passwd',
  'secret',
  'token',
  'apikey',
  'authorization',
  'cookie',
  'cvv',
  'cvc',
  'cardnumber',
  'kek',
  'privatekey',
  'privkey',
  'pem',
  'certificate',
  'pincode',
  'pinhash',
  'signature',
];
/** Exact keys that are secrets but too short/generic to match by substring. */
const SECRET_EXACT_KEYS = new Set([
  'key',
  'pwd',
  'codeverifier',
  'cert',
  'pan',
  'otp',
  'otpcode',
  'smscode',
]);
/** Substring false positives that must stay readable (e.g. "pin" inside these). */
const NOT_SECRET_KEYS = new Set(['opinion']);

export const REDACTED = '[redacted]';
const MAX_STRING = 500;
const MAX_ARRAY = 30;
const MAX_DEPTH = 5;
const MAX_KEYS = 60;

export function isSecretKey(key: string): boolean {
  const k = key.toLowerCase().replace(/[_-]/g, '');
  if (NOT_SECRET_KEYS.has(k)) return false;
  if (SECRET_EXACT_KEYS.has(k)) return true;
  // staffPin, newPin, managerPin… (but not toppings / shipping / isPinned).
  if (k.endsWith('pin')) return true;
  return SECRET_KEY_PARTS.some((p) => k.includes(p));
}

/**
 * Deep-copy `value` with secret keys replaced, long strings cut, big arrays and
 * objects trimmed, Buffers summarized. Never throws (cycles become "[cycle]").
 */
export function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    const v = stripNul(value);
    return v.length > MAX_STRING ? `${v.slice(0, MAX_STRING)}…(${v.length})` : v;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'function' || typeof value === 'symbol') return undefined;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return `[binary ${value.length} bytes]`;
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[cycle]';
  if (depth >= MAX_DEPTH) return '[nested]';
  seen.add(value);

  if (Array.isArray(value)) {
    const out = value.slice(0, MAX_ARRAY).map((v) => redact(v, depth + 1, seen));
    if (value.length > MAX_ARRAY) out.push(`…(+${value.length - MAX_ARRAY} more)`);
    return out;
  }
  const out: Record<string, unknown> = {};
  const entries = Object.entries(value as Record<string, unknown>);
  for (const [rawKey, v] of entries.slice(0, MAX_KEYS)) {
    const k = stripNul(rawKey);
    out[k] = isSecretKey(k) ? (v === null || v === '' ? v : REDACTED) : redact(v, depth + 1, seen);
  }
  if (entries.length > MAX_KEYS) out['…'] = `+${entries.length - MAX_KEYS} more keys`;
  return out;
}

/** Cut text to `max` characters (null-safe). */
export function clip(text: string | null | undefined, max: number): string | null {
  if (text === null || text === undefined) return null;
  const s = stripNul(String(text));
  return s.length > max ? `${s.slice(0, max)}…` : s;
}

/** Postgres rejects NUL (\u0000) in TEXT and JSONB — one such event would fail a whole batch. */
export function stripNul(s: string): string {
  return s.includes('\u0000') ? s.split('\u0000').join('') : s;
}

/** JSON size guard: returns the value, or a stub when it serializes above `maxBytes`. */
export function capJson(value: unknown, maxBytes = 16_384): unknown {
  try {
    const json = JSON.stringify(value);
    if (json === undefined) return null;
    if (json.length <= maxBytes) return value;
    return { truncated: true, preview: json.slice(0, maxBytes) };
  } catch {
    return { unserializable: true };
  }
}

/** Remove the query string from a URL path. */
export function stripQuery(url: string): string {
  const i = url.indexOf('?');
  return i === -1 ? url : url.slice(0, i);
}

/**
 * Replace the variable parts of an error message (ids, numbers, quoted values)
 * so repeats of the same failure share one fingerprint.
 */
export function normalizeMessage(message: string): string {
  return message
    .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi, '<uuid>')
    .replace(/\bc[a-z0-9]{20,32}\b/g, '<id>')
    .replace(/(["'`]).*?\1/g, '<v>')
    .replace(/\d+/g, '<n>')
    .slice(0, 300);
}

/** First stack frame that is not node internals / node_modules. */
export function topFrame(stack: string | null | undefined): string {
  if (!stack) return '';
  const frame = stack
    .split('\n')
    .slice(1)
    .map((l) => l.trim())
    .find((l) => l.startsWith('at ') && !l.includes('node_modules') && !l.includes('node:'));
  // Drop line:column so a rebuild does not split the group.
  return (frame ?? '').replace(/:\d+:\d+\)?$/, '');
}

/** Stable group key for an error. */
export function fingerprint(parts: {
  source: string;
  kind: string;
  errorCode?: string | null;
  route?: string | null;
  message?: string | null;
  stack?: string | null;
}): string {
  const basis = [
    parts.source,
    parts.kind,
    parts.errorCode ?? '',
    parts.route ?? '',
    normalizeMessage(parts.message ?? ''),
    topFrame(parts.stack),
  ].join('|');
  return createHash('sha1').update(basis).digest('hex').slice(0, 16);
}

/**
 * Hide secret query parameters inside any text that contains URLs
 * (e.g. "/reset-password?token=abc" → "/reset-password?token=[redacted]").
 * Used for client-reported page URLs and breadcrumbs.
 */
export function redactUrlSecrets(text: string | null | undefined): string | null {
  if (text === null || text === undefined) return null;
  return String(text).replace(
    /([?&#;])([^=&#\s?]+)=([^&#\s]*)/g,
    (whole, sep: string, key: string) => {
      let decoded = key;
      try {
        decoded = decodeURIComponent(key);
      } catch {
        /* keep raw */
      }
      return isSecretKey(decoded) ? `${sep}${key}=${REDACTED}` : whole;
    },
  );
}
