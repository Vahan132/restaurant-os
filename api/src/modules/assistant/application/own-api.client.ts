/**
 * AI-2 — the assistant's only way into restaurant data: the API's own HTTP
 * endpoints, called over loopback with the SIGNED-IN USER's access token and
 * active branch. Every guard (permissions, branch access, features, edge rules)
 * runs exactly as for the admin itself, so the assistant can never see or do
 * more than the person chatting.
 */
export interface CallerContext {
  /** The caller's own "Bearer …" header, passed through unchanged. */
  authorization: string;
  branchId: string;
  userId: string;
  organizationId: string;
}

export class OwnApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
  }
}

export type Query = Record<string, string | number | boolean | undefined | null>;
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

const TIMEOUT_MS = 20_000;

export class OwnApiClient {
  constructor(
    private readonly baseUrl: string,
    private readonly caller: CallerContext,
  ) {}

  get<T>(path: string, query?: Query): Promise<T> {
    return this.request<T>('GET', path, query);
  }

  post<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('POST', path, undefined, body);
  }

  patch<T>(path: string, body?: unknown): Promise<T> {
    return this.request<T>('PATCH', path, undefined, body);
  }

  /**
   * AI-3: any method, for the generic actions. Keeps the whole success body
   * (so lists keep their pagination) and returns non-JSON bodies as text.
   */
  send(method: HttpMethod, path: string, query?: Query, body?: unknown): Promise<unknown> {
    return this.request<unknown>(method, path, query, body, true);
  }

  private async request<T>(
    method: string,
    path: string,
    query?: Query,
    body?: unknown,
    keepEnvelope = false,
  ): Promise<T> {
    if (!path.startsWith('/') || path.includes('..') || path.startsWith('//')) {
      throw new OwnApiError('Bad internal path.', 400);
    }
    const url = new URL(path, this.baseUrl);
    for (const [k, v] of Object.entries(query ?? {})) {
      if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
    }
    let res: Response;
    try {
      res = await fetch(url, {
        method,
        headers: {
          authorization: this.caller.authorization,
          'x-branch-id': this.caller.branchId,
          ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
          'x-request-source': 'assistant',
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      throw new OwnApiError(`Internal call failed: ${(err as Error).message}`, 502);
    }
    const text = await res.text();
    let json: unknown = undefined;
    try {
      json = text ? JSON.parse(text) : undefined;
    } catch {
      /* non-JSON body */
    }
    if (!res.ok) {
      const err = (json as { error?: { message?: string; code?: string } } | undefined)?.error;
      throw new OwnApiError(
        err?.message ?? `Request failed (HTTP ${res.status}).`,
        res.status,
        err?.code,
      );
    }
    if (keepEnvelope) return (json === undefined ? text : json) as T;
    // Unwrap the success envelope like the apps do: { data } or { data, pagination }.
    if (json && typeof json === 'object' && 'data' in (json as object)) {
      return (json as { data: T }).data;
    }
    return json as T;
  }
}
