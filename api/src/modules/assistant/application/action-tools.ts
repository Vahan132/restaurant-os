/**
 * AI-3 — generic tools over the action catalog (api-catalog.ts), so the chat
 * can do anything the restaurant admin can: find an action, read its inputs,
 * run reads directly, and run changes only after the user confirms.
 */
import { getOpenApiDocument } from '../../../shared/presentation/openapi-document';
import {
  ApiAction,
  buildCatalog,
  describeAction,
  fillPath,
  MAX_BODY_CHARS,
  pickQuery,
  searchActions,
} from './api-catalog';
import type { AssistantTool, ChangePreview, ToolEnv } from './assistant-tools';

let cache: { doc: unknown; actions: ApiAction[] } | null = null;

/** The catalog for the running API (rebuilt only if the document changes). */
export function actionCatalog(): ApiAction[] {
  const doc = getOpenApiDocument();
  if (!cache || cache.doc !== doc) cache = { doc, actions: buildCatalog(doc) };
  return cache.actions;
}

export const SENSITIVE_LOCKED =
  'This is a sensitive action (passwords, PINs, keys, billing, online payments, HDM, hubs or devices) and it is turned off for this restaurant. ' +
  'The owner can turn on sensitive actions in the assistant panel settings, at their own responsibility; until then do it on the admin page.';

function actionById(id: unknown, kind: 'read' | 'change', env: ToolEnv): ApiAction {
  const a = actionCatalog().find((x) => x.id === id);
  if (!a) throw new Error(`Unknown action "${String(id)}". Use find_actions first.`);
  if (a.sensitive && !env.sensitiveAllowed) throw new Error(SENSITIVE_LOCKED);
  if (a.kind !== kind) {
    throw new Error(
      kind === 'read'
        ? `"${a.id}" changes data: use run_change_action.`
        : `"${a.id}" only reads: use run_read_action.`,
    );
  }
  return a;
}

const MAX_CALLS = 20;

interface PreparedCall {
  action: ApiAction;
  path: string;
  query: Record<string, string | number | boolean>;
  body: unknown;
}

/** Same checks for the Confirm card and the run, so what runs is what was shown. */
function prepareCalls(args: Record<string, unknown>, env: ToolEnv): PreparedCall[] {
  const raw = Array.isArray(args.calls) ? args.calls : [];
  if (raw.length === 0) throw new Error('Give at least one call.');
  if (raw.length > MAX_CALLS) throw new Error(`At most ${MAX_CALLS} calls in one change.`);
  return raw.map((c) => {
    const call = (c && typeof c === 'object' ? c : {}) as Record<string, unknown>;
    const action = actionById(call.actionId, 'change', env);
    const body = call.body === undefined || call.body === null ? undefined : call.body;
    if (body !== undefined && (typeof body !== 'object' || Array.isArray(body))) {
      throw new Error(`Body for ${action.id} must be a JSON object.`);
    }
    if (body !== undefined && !action.hasBody) throw new Error(`${action.id} takes no body.`);
    if (body === undefined && action.bodyRequired) {
      throw new Error(`${action.id} needs a body: see describe_action.`);
    }
    if (body !== undefined && JSON.stringify(body).length > MAX_BODY_CHARS) {
      throw new Error('Body too large.');
    }
    return {
      action,
      path: fillPath(action, call.pathParams),
      query: pickQuery(action, call.query),
      body,
    };
  });
}

/** "name: Cola 0,5 · priceAmount: 50000 · lines: 3 entries" */
function summarizeBody(body: unknown): string {
  if (!body || typeof body !== 'object') return '';
  const parts: string[] = [];
  for (const [k, v] of Object.entries(body as Record<string, unknown>)) {
    if (v === undefined || v === null || v === '') continue;
    let shown: string;
    if (Array.isArray(v)) shown = `${v.length} entr${v.length === 1 ? 'y' : 'ies'}`;
    else if (typeof v === 'object') shown = '{…}';
    else shown = String(v);
    parts.push(`${k}: ${shown.length > 60 ? `${shown.slice(0, 57)}…` : shown}`);
    if (parts.length >= 10) {
      parts.push('…');
      break;
    }
  }
  return parts.join(' · ');
}

function previewCalls(calls: PreparedCall[]): ChangePreview {
  const deletes = calls.some((c) => c.action.method === 'DELETE');
  const details: string[] = [];
  for (const c of calls) {
    const body = summarizeBody(c.body);
    details.push(
      `${c.action.summary.replace(/\.$/, '')}${calls.length > 1 ? '' : ` (${c.action.method} ${c.path})`}${body ? ` — ${body}` : ''}`,
    );
  }
  if (deletes) details.push('Deleting cannot be undone from the chat.');
  const sensitive = calls.some((c) => c.action.sensitive);
  if (sensitive) {
    details.push(
      'Sensitive action: it can touch passwords, PINs, keys, billing, payments or the HDM. Allowed by the owner for this restaurant.',
    );
  }
  const first = calls[0].action.summary.replace(/\.$/, '');
  return {
    title: calls.length === 1 ? first : `${calls.length} changes`,
    details,
    sensitive,
  };
}

export const ACTION_TOOLS: AssistantTool[] = [
  {
    name: 'find_actions',
    kind: 'read',
    description:
      'Search every restaurant-admin action (menu, modifiers, inventory, suppliers, recipes, orders, bookings, tables, floors, rooms, staff, roles, expenses, reports, settings, audit log…) when no specific tool fits. ' +
      'Query in English with a verb and a noun, e.g. "create supplier", "update table", "list write-offs". Returns action ids.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', maxLength: 120 },
        kind: { type: 'string', enum: ['read', 'change'] },
      },
      required: ['query'],
      additionalProperties: false,
    },
    async run(a, env: ToolEnv) {
      const hits = searchActions(
        actionCatalog(),
        String(a.query ?? ''),
        a.kind === 'read' || a.kind === 'change' ? a.kind : undefined,
      );
      if (hits.length === 0) return { actions: [], hint: 'Nothing matched. Try other words.' };
      return {
        actions: hits.map((h) => ({
          id: h.id,
          kind: h.kind,
          method: h.method,
          path: h.path,
          summary: h.summary,
          ...(h.sensitive ? { sensitive: true, locked: !env.sensitiveAllowed } : {}),
        })),
      };
    },
  },
  {
    name: 'describe_action',
    kind: 'read',
    description:
      'The exact inputs of one action from find_actions: path parameters, query parameters and the JSON body schema. Call it before running an action you have not used in this chat.',
    inputSchema: {
      type: 'object',
      properties: { actionId: { type: 'string', maxLength: 120 } },
      required: ['actionId'],
      additionalProperties: false,
    },
    async run(a) {
      const action = actionCatalog().find((x) => x.id === a.actionId);
      if (!action)
        throw new Error(`Unknown action "${String(a.actionId)}". Use find_actions first.`);
      return describeAction(getOpenApiDocument(), action);
    },
  },
  {
    name: 'run_read_action',
    kind: 'read',
    description:
      'Run a read action (GET) from find_actions as the signed-in user. Lists are paginated: pass page/limit in query when the action has them.',
    inputSchema: {
      type: 'object',
      properties: {
        actionId: { type: 'string', maxLength: 120 },
        pathParams: { type: 'object' },
        query: { type: 'object' },
      },
      required: ['actionId'],
      additionalProperties: false,
    },
    async run(a, env: ToolEnv) {
      const action = actionById(a.actionId, 'read', env);
      return env.api.send('GET', fillPath(action, a.pathParams), pickQuery(action, a.query));
    },
  },
  {
    name: 'run_change_action',
    kind: 'write',
    description:
      `Run up to ${MAX_CALLS} change actions (create, update, delete…) from find_actions, as the signed-in user, after they confirm one card. ` +
      'Put several in "calls" when the user asks for many similar changes (e.g. ten dishes). Use describe_action for the body shape. ' +
      'Money fields such as priceAmount are integers in minor units: for AMD, 350 dram = 35000. Use ids from read actions; never invent them.',
    inputSchema: {
      type: 'object',
      properties: {
        calls: {
          type: 'array',
          minItems: 1,
          maxItems: MAX_CALLS,
          items: {
            type: 'object',
            properties: {
              actionId: { type: 'string', maxLength: 120 },
              pathParams: { type: 'object' },
              query: { type: 'object' },
              body: { type: 'object' },
            },
            required: ['actionId'],
            additionalProperties: false,
          },
        },
      },
      required: ['calls'],
      additionalProperties: false,
    },
    async preview(a, env: ToolEnv) {
      return previewCalls(prepareCalls(a, env));
    },
    async run(a, env: ToolEnv) {
      const calls = prepareCalls(a, env);
      const results: { action: string; ok: boolean; result?: unknown; error?: string }[] = [];
      for (const c of calls) {
        try {
          const result = await env.api.send(c.action.method, c.path, c.query, c.body);
          results.push({ action: c.action.id, ok: true, result });
        } catch (err) {
          results.push({ action: c.action.id, ok: false, error: (err as Error).message });
        }
      }
      return { ok: results.every((r) => r.ok), results };
    },
  },
];
