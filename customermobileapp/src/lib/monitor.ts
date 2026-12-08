/**
 * MONITOR-1 — crash / error reporter for the mobile apps (React Native).
 *
 * Sends to the API's POST /monitoring/client-events (Platform Admin → Monitoring):
 *  - JS crashes caught by React Native's global handler (fatal or not);
 *  - render crashes caught by the root ErrorBoundary (app/_layout.tsx);
 *  - failed API calls (5xx / network) with the server's X-Request-Id;
 *  - the user's last ~25 steps (screens, API calls) as breadcrumbs.
 *
 * Reports go to the same API (cloud or the branch hub) and with the same bearer
 * token as the app's last API call, so they are attributed to the signed-in
 * staff member. Never throws; rate-limited and de-duplicated.
 */
import type { AxiosError, AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from 'axios';
import { Platform } from 'react-native';

type Level = 'INFO' | 'WARN' | 'ERROR' | 'FATAL';
interface Crumb {
  t: string;
  type: string;
  message: string;
}

const MAX_CRUMBS = 25;
const MAX_PER_MINUTE = 30;
const DEDUPE_MS = 10_000;

const state = {
  source: 'staff-app',
  appVersion: undefined as string | undefined,
  apiBase: '',
  auth: null as string | null,
  crumbs: [] as Crumb[],
  queue: [] as Array<Record<string, unknown>>,
  timer: null as ReturnType<typeof setTimeout> | null,
  sentThisMinute: 0,
  minuteStart: 0,
  recent: new Map<string, number>(),
  installed: false,
  getApiBase: undefined as (() => string) | undefined,
  getContext: undefined as (() => Record<string, unknown>) | undefined,
};

interface ErrorUtilsShape {
  getGlobalHandler(): (error: unknown, isFatal?: boolean) => void;
  setGlobalHandler(handler: (error: unknown, isFatal?: boolean) => void): void;
}

export function initMonitor(opts: {
  source?: string;
  appVersion?: string;
  /** Fallback API base before the first API call (cloud or hub). */
  getApiBase?: () => string;
  getContext?: () => Record<string, unknown>;
}): void {
  if (opts.source) state.source = opts.source;
  state.appVersion = opts.appVersion;
  state.getApiBase = opts.getApiBase;
  state.getContext = opts.getContext;
  if (state.installed) return;
  state.installed = true;

  const eu = (globalThis as unknown as { ErrorUtils?: ErrorUtilsShape }).ErrorUtils;
  if (eu?.getGlobalHandler && eu.setGlobalHandler) {
    const previous = eu.getGlobalHandler();
    eu.setGlobalHandler((error, isFatal) => {
      reportError(error, {
        type: isFatal ? 'crash' : 'error',
        level: isFatal ? 'FATAL' : 'ERROR',
      });
      if (isFatal) {
        // Give the report a moment to leave before the default handler closes the app.
        flush();
        setTimeout(() => previous(error, isFatal), 800);
      } else {
        previous(error, isFatal);
      }
    });
  }
}

export function addBreadcrumb(type: string, message: string): void {
  try {
    const last = state.crumbs[state.crumbs.length - 1];
    if (last && last.type === type && last.message === message) return;
    state.crumbs.push({
      t: new Date().toISOString(),
      type,
      message: String(message).slice(0, 300),
    });
    if (state.crumbs.length > MAX_CRUMBS) state.crumbs.shift();
  } catch {
    /* ignore */
  }
}

export function reportError(
  error: unknown,
  opts: {
    type?: string;
    level?: Level;
    requestId?: string;
    errorCode?: string;
    context?: Record<string, unknown>;
  } = {},
): void {
  try {
    const err = error instanceof Error ? error : new Error(safeString(error));
    const message = `${err.name && err.name !== 'Error' ? `${err.name}: ` : ''}${err.message || 'Unknown error'}`;
    const key = `${opts.type ?? 'error'}|${message}`;
    const now = Date.now();
    const seen = state.recent.get(key);
    if (seen && now - seen < DEDUPE_MS) return;
    state.recent.set(key, now);
    if (state.recent.size > 200) state.recent.clear();

    let extra: Record<string, unknown> = {};
    try {
      extra = state.getContext?.() ?? {};
    } catch {
      /* ignore */
    }
    const lastScreen = [...state.crumbs].reverse().find((c) => c.type === 'navigate')?.message;
    state.queue.push({
      source: state.source,
      level: opts.level ?? 'ERROR',
      type: opts.type ?? 'error',
      message: message.slice(0, 4000),
      stack: err.stack?.slice(0, 20_000),
      url: lastScreen,
      errorCode: opts.errorCode,
      requestId: opts.requestId,
      appVersion: state.appVersion,
      occurredAt: new Date().toISOString(),
      breadcrumbs: state.crumbs.slice(),
      context: {
        ...extra,
        ...(opts.context ?? {}),
        platform: Platform.OS,
        osVersion: String(Platform.Version),
      },
    });
    schedule();
  } catch {
    /* never throw from the reporter */
  }
}

/** Register BEFORE the app's own interceptors so the raw axios error is seen. */
export function attachAxios(instance: AxiosInstance): void {
  const remember = (config?: InternalAxiosRequestConfig) => {
    if (!config) return;
    if (config.baseURL) state.apiBase = String(config.baseURL).replace(/\/$/, '');
    const h = config.headers as unknown as {
      get?: (k: string) => unknown;
      Authorization?: unknown;
    };
    const auth = (h?.get?.('Authorization') ?? h?.Authorization) as string | undefined;
    if (typeof auth === 'string' && auth.startsWith('Bearer ')) state.auth = auth;
  };
  const describe = (config?: InternalAxiosRequestConfig) =>
    `${(config?.method ?? 'get').toUpperCase()} ${(config?.url ?? '').split('?')[0]}`;

  instance.interceptors.response.use(
    (res: AxiosResponse) => {
      remember(res.config);
      addBreadcrumb('api', `${describe(res.config)} → ${res.status}`);
      return res;
    },
    (error: AxiosError) => {
      try {
        remember(error.config);
        const status = error.response?.status;
        const rawId = (error.response?.headers as Record<string, unknown> | undefined)?.[
          'x-request-id'
        ];
        const requestId = typeof rawId === 'string' ? rawId : undefined;
        addBreadcrumb('api', `${describe(error.config)} → ${status ?? 'network error'}`);
        if (
          !error.config?.url?.includes('/monitoring/client-events') &&
          (!status || status >= 500)
        ) {
          const body = error.response?.data as
            { error?: { code?: string; message?: string } } | undefined;
          reportError(
            new Error(
              status
                ? `${describe(error.config)} failed with ${status}: ${body?.error?.message ?? error.message}`
                : `${describe(error.config)} — network error (${error.code ?? error.message})`,
            ),
            {
              type: status ? 'api-error' : 'network-error',
              level: status ? 'ERROR' : 'WARN',
              requestId,
              errorCode: body?.error?.code ?? (status ? `HTTP_${status}` : error.code),
            },
          );
        }
      } catch {
        /* ignore */
      }
      return Promise.reject(error);
    },
  );
}

function schedule(): void {
  if (state.timer) return;
  state.timer = setTimeout(() => {
    state.timer = null;
    flush();
  }, 1_000);
}

function flush(): void {
  let base = state.apiBase;
  if (!base) {
    try {
      base = (state.getApiBase?.() ?? '').replace(/\/$/, '');
    } catch {
      base = '';
    }
  }
  if (!state.queue.length || !base) return;
  const now = Date.now();
  if (now - state.minuteStart >= 60_000) {
    state.minuteStart = now;
    state.sentThisMinute = 0;
  }
  const batch = state.queue.splice(
    0,
    Math.max(0, Math.min(MAX_PER_MINUTE - state.sentThisMinute, 10)),
  );
  if (state.queue.length > 50) state.queue.splice(0, state.queue.length - 50);
  if (!batch.length) return;
  state.sentThisMinute += batch.length;
  try {
    void fetch(`${base}/monitoring/client-events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(state.auth ? { Authorization: state.auth } : {}),
      },
      body: JSON.stringify({ events: batch }),
    }).catch(() => undefined);
  } catch {
    /* ignore */
  }
  if (state.queue.length) schedule();
}

function safeString(v: unknown): string {
  try {
    return typeof v === 'object' ? JSON.stringify(v) : String(v);
  } catch {
    return String(v);
  }
}
