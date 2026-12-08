/**
 * AI-3 — every restaurant-admin endpoint as an assistant "action", built from
 * the API's own OpenAPI document. The assistant finds an action, reads its
 * inputs, then runs it over loopback as the signed-in user, so permissions,
 * branch access and features apply exactly as in the admin. Changes still go
 * through the Confirm card.
 *
 * Never offered: Platform Admin, sign-in, guest/public and hub-sync endpoints,
 * media and file uploads, and the assistant's own settings.
 *
 * AI-4: SENSITIVE actions are listed but locked until the account owner turns
 * them on (Assistant settings, at their own responsibility): anything whose
 * input or answer holds a password, PIN, key or token, and every change to
 * billing, online payments, HDM, hubs and devices.
 */
import type { OpenAPIObject } from '@nestjs/swagger';
import type { HttpMethod } from './own-api.client';

export type ActionKind = 'read' | 'change';

export interface ApiAction {
  /** Stable id: the OpenAPI operationId (e.g. ItemsController_create). */
  id: string;
  method: HttpMethod;
  path: string;
  summary: string;
  area: string;
  kind: ActionKind;
  pathParams: string[];
  query: ParamInfo[];
  hasBody: boolean;
  bodyRequired: boolean;
  /** AI-4: locked unless the account allows sensitive actions. */
  sensitive: boolean;
}

interface ParamInfo {
  name: string;
  required: boolean;
  schema: unknown;
  description?: string;
}

/** First path segment → whether the chat may use it at all / only read it. */
const EXCLUDED_AREAS = new Set([
  'platform',
  'platform-admin',
  'public',
  'consumer',
  'auth',
  'edge',
  'edge-sync',
  'health',
  'media',
  'assistant',
]);
/** Changes here are sensitive (billing, online payments, HDM, hubs, devices). */
const SENSITIVE_AREAS = new Set(['account', 'payments', 'fiscal', 'edge-nodes', 'devices']);
/** Endpoints left out even though their area is allowed. */
const EXCLUDED_PATHS = [/^\/sales-import$/];
/** Reads that reveal a secret (a staff member's current PIN). */
const SENSITIVE_PATHS = [/^\/staff-pins\/\{[^}]+\}\/pin$/];
/** Actions whose RESPONSE carries a secret (a new PIN, token or device secret). */
const SECRET_RESPONSE = /\bONCE\b|\b(show|reveal)s?\b.*\bpin\b/i;

/** Input fields that hold secrets: such actions stay in the admin's forms. */
const SECRET_FIELD = /(password|secret|api_?key|token|^pin$|pinCode|newPin|privateKey|webhook)/i;

const METHODS: HttpMethod[] = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

type Doc = Pick<OpenAPIObject, 'paths' | 'components'>;
type Json = Record<string, unknown>;

/* ───────────────────────── building ───────────────────────── */

export function buildCatalog(doc: Doc | null): ApiAction[] {
  if (!doc?.paths) return [];
  const out: ApiAction[] = [];
  for (const [path, item] of Object.entries(doc.paths)) {
    const area = path.split('/')[1] ?? '';
    if (EXCLUDED_AREAS.has(area) || EXCLUDED_PATHS.some((re) => re.test(path))) continue;
    for (const method of METHODS) {
      const op = (item as Json)[method.toLowerCase()] as Json | undefined;
      if (!op) continue;
      const kind: ActionKind = method === 'GET' ? 'read' : 'change';
      const body = requestBody(op);
      if (body === 'unsupported') continue; // file uploads
      const params = ((op.parameters as Json[] | undefined) ?? []).map((p) =>
        resolve(doc, p),
      ) as Json[];
      const sensitive =
        SECRET_RESPONSE.test(String(op.summary ?? '')) ||
        SENSITIVE_PATHS.some((re) => re.test(path)) ||
        (kind === 'change' && SENSITIVE_AREAS.has(area)) ||
        Boolean(body && hasSecretField(resolve(doc, body.schema), doc, 0)) ||
        params.some((p) => SECRET_FIELD.test(String(p.name)));
      out.push({
        id: String(op.operationId ?? `${method} ${path}`),
        method,
        path,
        summary: String(op.summary ?? op.description ?? `${method} ${path}`)
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 200),
        area,
        kind,
        pathParams: [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]),
        query: params
          .filter((p) => p.in === 'query')
          .map((p) => ({
            name: String(p.name),
            required: Boolean(p.required),
            schema: p.schema ?? {},
            description: p.description ? String(p.description).slice(0, 160) : undefined,
          })),
        hasBody: Boolean(body),
        bodyRequired: Boolean(body?.required),
        sensitive,
      });
    }
  }
  return out;
}

function requestBody(op: Json): { schema: unknown; required: boolean } | null | 'unsupported' {
  const rb = op.requestBody as Json | undefined;
  if (!rb) return null;
  const content = (rb.content ?? {}) as Json;
  const json = content['application/json'] as Json | undefined;
  if (!json) return Object.keys(content).length > 0 ? 'unsupported' : null;
  return { schema: json.schema ?? {}, required: Boolean(rb.required) };
}

function resolve(doc: Doc, node: unknown): unknown {
  let cur = node;
  for (let i = 0; i < 8 && cur && typeof cur === 'object' && '$ref' in (cur as Json); i++) {
    const ref = String((cur as Json).$ref);
    const name = ref.replace('#/components/schemas/', '').replace('#/components/parameters/', '');
    const comps = (doc.components ?? {}) as Json;
    cur =
      ((comps.schemas as Json | undefined)?.[name] as unknown) ??
      ((comps.parameters as Json | undefined)?.[name] as unknown);
  }
  return cur;
}

function hasSecretField(schema: unknown, doc: Doc, depth: number): boolean {
  if (!schema || typeof schema !== 'object' || depth > 4) return false;
  const s = schema as Json;
  for (const [k, v] of Object.entries((s.properties ?? {}) as Json)) {
    if (SECRET_FIELD.test(k)) return true;
    if (hasSecretField(resolve(doc, v), doc, depth + 1)) return true;
  }
  if (s.items && hasSecretField(resolve(doc, s.items), doc, depth + 1)) return true;
  for (const key of ['allOf', 'oneOf', 'anyOf']) {
    for (const part of (s[key] as unknown[] | undefined) ?? []) {
      if (hasSecretField(resolve(doc, part), doc, depth + 1)) return true;
    }
  }
  return false;
}

/* ───────────────────────── finding ───────────────────────── */

const STOP = new Set(['a', 'an', 'the', 'to', 'of', 'for', 'and', 'or', 'in', 'on', 'my', 'all']);

/** Words of a query, with a few plural/verb forms folded so "items" finds "item". */
function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w));
}

const SYNONYMS: Record<string, string[]> = {
  dish: ['item', 'menu'],
  drink: ['item', 'menu'],
  product: ['item', 'stock'],
  add: ['create'],
  new: ['create'],
  remove: ['delete'],
  edit: ['update', 'change'],
  rename: ['update'],
  price: ['price'],
  booking: ['reservation'],
  staff: ['user'],
  employee: ['user'],
  waiter: ['user'],
  ingredient: ['stock', 'inventory'],
  supplier: ['supplier'],
  sale: ['report', 'sale'],
  revenue: ['report', 'sale'],
  hall: ['floor', 'room'],
  stop: ['availability'],
};

export function searchActions(
  catalog: ApiAction[],
  query: string,
  kind?: ActionKind,
  limit = 12,
): ApiAction[] {
  const q = words(query).flatMap((w) => [w, ...(SYNONYMS[w] ?? [])]);
  if (q.length === 0) return [];
  const scored = catalog
    .filter((a) => !kind || a.kind === kind)
    .map((a) => {
      const hay = new Set(words(`${a.summary} ${a.path} ${a.id} ${a.area}`));
      const area = new Set(words(`${a.path} ${a.area}`));
      let score = 0;
      for (const w of q) {
        if (area.has(w)) score += 3;
        else if (hay.has(w)) score += 2;
        else if ([...hay].some((h) => h.startsWith(w) || w.startsWith(h))) score += 1;
      }
      return { a, score };
    })
    .filter((x) => x.score > 0)
    .sort((x, y) => y.score - x.score || x.a.path.length - y.a.path.length);
  return scored.slice(0, limit).map((x) => x.a);
}

/* ───────────────────────── describing ───────────────────────── */

/** A compact input schema the model can read (refs resolved, depth-limited). */
export function describeAction(doc: Doc | null, action: ApiAction): Json {
  let body: unknown = null;
  if (doc && action.hasBody) {
    const op = (doc.paths[action.path] as Json)[action.method.toLowerCase()] as Json;
    const rb = requestBody(op);
    if (rb && rb !== 'unsupported') body = compact(doc, rb.schema, 0);
  }
  return {
    id: action.id,
    method: action.method,
    path: action.path,
    summary: action.summary,
    kind: action.kind,
    sensitive: action.sensitive,
    pathParams: action.pathParams,
    query: action.query.map((q) => ({
      name: q.name,
      required: q.required,
      ...(doc ? { schema: compact(doc, q.schema, 2) } : {}),
      ...(q.description ? { description: q.description } : {}),
    })),
    body,
    bodyRequired: action.bodyRequired,
  };
}

function compact(doc: Doc, node: unknown, depth: number): unknown {
  const s = resolve(doc, node) as Json | undefined;
  if (!s || typeof s !== 'object') return {};
  if (depth > 4) return { type: s.type ?? 'object' };
  const out: Json = {};
  for (const k of [
    'type',
    'format',
    'enum',
    'minimum',
    'maximum',
    'maxLength',
    'nullable',
    'default',
  ]) {
    if (s[k] !== undefined) out[k] = s[k];
  }
  if (s.description) out.description = String(s.description).slice(0, 160);
  if (s.example !== undefined) out.example = s.example;
  if (s.properties) {
    out.properties = Object.fromEntries(
      Object.entries(s.properties as Json).map(([k, v]) => [k, compact(doc, v, depth + 1)]),
    );
    if (Array.isArray(s.required) && s.required.length) out.required = s.required;
  }
  if (s.items) out.items = compact(doc, s.items, depth + 1);
  for (const key of ['allOf', 'oneOf', 'anyOf']) {
    if (Array.isArray(s[key]))
      out[key] = (s[key] as unknown[]).map((p) => compact(doc, p, depth + 1));
  }
  return out;
}

/* ───────────────────────── running ───────────────────────── */

/** Fills `{id}`-style path parameters; refuses anything that could change the path. */
export function fillPath(action: ApiAction, params: unknown): string {
  const p = params && typeof params === 'object' ? (params as Json) : {};
  return action.path.replace(/\{([^}]+)\}/g, (_m, name: string) => {
    const v = p[name];
    if (typeof v !== 'string' && typeof v !== 'number') {
      throw new Error(`Missing path parameter "${name}".`);
    }
    const value = String(v);
    if (!value || value.length > 120 || /[/\\?#]|\.\./.test(value)) {
      throw new Error(`Bad value for path parameter "${name}".`);
    }
    return encodeURIComponent(value);
  });
}

/** Only the query parameters the action declares, as plain values. */
export function pickQuery(
  action: ApiAction,
  query: unknown,
): Record<string, string | number | boolean> {
  const q = query && typeof query === 'object' ? (query as Json) : {};
  const out: Record<string, string | number | boolean> = {};
  for (const p of action.query) {
    const v = q[p.name];
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') {
      out[p.name] = typeof v === 'string' ? v.slice(0, 200) : v;
    } else if (Array.isArray(v)) {
      out[p.name] = v.filter((x) => typeof x === 'string' || typeof x === 'number').join(',');
    }
  }
  return out;
}

export const MAX_BODY_CHARS = 20_000;
