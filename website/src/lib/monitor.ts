/**
 * MONITOR-1 — client error reporter (same file in every web app).
 *
 * Sends to the API's POST /monitoring/client-events (Platform Admin → Monitoring):
 *  - crashes: window "error", unhandled promise rejections, React render errors
 *    (app/global-error.tsx calls reportError);
 *  - failed API calls: 5xx and network failures, with the server's X-Request-Id
 *    so the report links to the server-side error;
 *  - the user's last ~25 steps (page changes, clicks, API calls) as breadcrumbs.
 *
 * No dependencies, never throws, never reports about itself. Rate-limited and
 * de-duplicated so a crash loop cannot flood the API. The report goes to the
 * same API (and with the same bearer token) as the app's last API call, so it
 * is attributed to the signed-in user and works on a branch hub too.
 */
import type { AxiosError, AxiosInstance, AxiosResponse, InternalAxiosRequestConfig } from "axios";

type Level = "INFO" | "WARN" | "ERROR" | "FATAL";
interface Crumb {
  t: string;
  type: string;
  message: string;
}
interface ClientEvent {
  source: string;
  level: Level;
  type: string;
  message: string;
  stack?: string;
  url?: string;
  errorCode?: string;
  requestId?: string;
  appVersion?: string;
  occurredAt: string;
  breadcrumbs?: Crumb[];
  context?: Record<string, unknown>;
}

const MAX_CRUMBS = 25;
const MAX_PER_MINUTE = 30;
const DEDUPE_MS = 10_000;

const state = {
  source: "",
  appVersion: undefined as string | undefined,
  apiBase: "",
  auth: null as string | null,
  crumbs: [] as Crumb[],
  queue: [] as ClientEvent[],
  timer: null as ReturnType<typeof setTimeout> | null,
  sentThisMinute: 0,
  minuteStart: 0,
  recent: new Map<string, number>(),
  installed: false,
  getContext: undefined as (() => Record<string, unknown>) | undefined,
};

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

/** Call once on the client (e.g. in Providers). Safe to call again. */
export function initMonitor(opts: {
  source: string;
  apiBase?: string;
  appVersion?: string;
  /** Extra detail attached to every report (branch, device id…). */
  getContext?: () => Record<string, unknown>;
}): void {
  state.source = opts.source;
  if (opts.apiBase) state.apiBase = opts.apiBase.replace(/\/$/, "");
  state.appVersion = opts.appVersion;
  state.getContext = opts.getContext;
  if (!isBrowser() || state.installed) return;
  state.installed = true;

  window.addEventListener("error", (ev: ErrorEvent) => {
    // Resource load errors (img/script) have no `error`; keep only real exceptions.
    if (!ev.error && !ev.message) return;
    reportError(ev.error ?? new Error(ev.message), { type: "crash", level: "ERROR" });
  });
  window.addEventListener("unhandledrejection", (ev: PromiseRejectionEvent) => {
    const reason = ev.reason;
    // Axios rejections are already reported by the interceptor (5xx/network) or are
    // expected (4xx handled by the UI).
    if (
      reason &&
      typeof reason === "object" &&
      ("isAxiosError" in reason || (!(reason instanceof Error) && "code" in reason))
    )
      return;
    reportError(reason, { type: "unhandled-rejection", level: "ERROR" });
  });
  document.addEventListener(
    "click",
    (ev) => {
      const el = (ev.target as Element | null)?.closest?.(
        'button,a,[role="button"],[role="tab"],[role="menuitem"]',
      );
      if (!el) return;
      const label =
        el.getAttribute("aria-label") ||
        (el as HTMLElement).innerText?.trim().replace(/\s+/g, " ").slice(0, 60) ||
        el.getAttribute("href") ||
        el.tagName.toLowerCase();
      addBreadcrumb("click", label);
    },
    { capture: true, passive: true },
  );
  const nav = () => addBreadcrumb("navigate", location.pathname);
  for (const fn of ["pushState", "replaceState"] as const) {
    const orig = history[fn];
    history[fn] = function (this: History, ...args: Parameters<History["pushState"]>) {
      const r = orig.apply(this, args);
      try {
        nav();
      } catch {
        /* ignore */
      }
      return r;
    } as History["pushState"];
  }
  window.addEventListener("popstate", nav);
  window.addEventListener("pagehide", () => flush(true));
  nav();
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

/** Report an error (or any thrown value). */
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
    if (!isBrowser() || !state.source) return;
    const err =
      error instanceof Error
        ? error
        : new Error(typeof error === "string" ? error : safeString(error));
    const message = `${err.name && err.name !== "Error" ? `${err.name}: ` : ""}${err.message || "Unknown error"}`;
    const key = `${opts.type ?? "error"}|${message}`;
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
    state.queue.push({
      source: state.source,
      level: opts.level ?? "ERROR",
      type: opts.type ?? "error",
      message: message.slice(0, 4000),
      stack: err.stack?.slice(0, 20_000),
      // Path only: query strings can carry secrets (?token= on reset links).
      url: (location.origin + location.pathname).slice(0, 1000),
      errorCode: opts.errorCode,
      requestId: opts.requestId,
      appVersion: state.appVersion,
      occurredAt: new Date().toISOString(),
      breadcrumbs: state.crumbs.slice(),
      context: {
        ...extra,
        ...(opts.context ?? {}),
        screen: `${window.innerWidth}x${window.innerHeight}`,
        online: navigator.onLine,
        language: navigator.language,
      },
    });
    schedule();
  } catch {
    /* never throw from the reporter */
  }
}

/**
 * Hook an axios instance: breadcrumbs for every call, a report for 5xx and
 * network failures, and remember the API base + token for reports.
 * Attach AFTER the app's own interceptors are registered.
 */
export function attachAxios(instance: AxiosInstance): void {
  const remember = (config?: InternalAxiosRequestConfig) => {
    if (!config) return;
    if (config.baseURL) state.apiBase = String(config.baseURL).replace(/\/$/, "");
    const h = config.headers as unknown as {
      get?: (k: string) => unknown;
      Authorization?: unknown;
    };
    const auth = (h?.get?.("Authorization") ?? h?.Authorization) as string | undefined;
    if (typeof auth === "string" && auth.startsWith("Bearer ")) state.auth = auth;
  };
  const describe = (config?: InternalAxiosRequestConfig) =>
    `${(config?.method ?? "get").toUpperCase()} ${stripQuery(config?.url ?? "")}`;

  instance.interceptors.response.use(
    (res: AxiosResponse) => {
      remember(res.config);
      addBreadcrumb("api", `${describe(res.config)} → ${res.status}`);
      return res;
    },
    (error: AxiosError) => {
      try {
        remember(error.config);
        const status = error.response?.status;
        const requestId = headerValue(error.response?.headers, "x-request-id");
        addBreadcrumb("api", `${describe(error.config)} → ${status ?? "network error"}`);
        if (
          !error.config?.url?.includes("/monitoring/client-events") &&
          (!status || status >= 500)
        ) {
          const body = error.response?.data as
            | { error?: { code?: string; message?: string } }
            | undefined;
          reportError(
            new Error(
              status
                ? `${describe(error.config)} failed with ${status}: ${body?.error?.message ?? error.message}`
                : `${describe(error.config)} — network error (${error.code ?? error.message})`,
            ),
            {
              type: status ? "api-error" : "network-error",
              level: status ? "ERROR" : "WARN",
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
    flush(false);
  }, 1_000);
}

function flush(unloading: boolean): void {
  if (!state.queue.length || !state.apiBase) return;
  const now = Date.now();
  if (now - state.minuteStart >= 60_000) {
    state.minuteStart = now;
    state.sentThisMinute = 0;
  }
  const room = MAX_PER_MINUTE - state.sentThisMinute;
  // keepalive (page closing) bodies are capped at 64 KB by browsers: send fewer.
  const batch = state.queue.splice(0, Math.max(0, Math.min(room, unloading ? 3 : 10)));
  if (state.queue.length > 50) state.queue.splice(0, state.queue.length - 50);
  if (!batch.length) return;
  state.sentThisMinute += batch.length;
  try {
    void fetch(`${state.apiBase}/monitoring/client-events`, {
      method: "POST",
      keepalive: unloading,
      headers: {
        "Content-Type": "application/json",
        ...(state.auth ? { Authorization: state.auth } : {}),
      },
      body: JSON.stringify({ events: batch }),
    }).catch(() => undefined);
  } catch {
    /* ignore */
  }
  if (state.queue.length && !unloading) schedule();
}

function headerValue(headers: unknown, name: string): string | undefined {
  if (!headers) return undefined;
  const h = headers as { get?: (k: string) => unknown } & Record<string, unknown>;
  const v = typeof h.get === "function" ? h.get(name) : (h[name] ?? h[name.toLowerCase()]);
  return typeof v === "string" ? v : undefined;
}

function stripQuery(url: string): string {
  const i = url.indexOf("?");
  return i === -1 ? url : url.slice(0, i);
}

function safeString(v: unknown): string {
  try {
    return typeof v === "object" ? JSON.stringify(v) : String(v);
  } catch {
    return String(v);
  }
}
