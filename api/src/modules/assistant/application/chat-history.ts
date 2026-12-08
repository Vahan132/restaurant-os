import { HttpException } from '@nestjs/common';
import { toolByName } from './assistant-tools';
import { MAX_TOOL_OUTPUT } from './restaurant-mcp';

/** The message shapes the admin may send back (OpenAI chat format, subset). */
export type ChatMessage =
  | { role: 'user'; content: string }
  | {
      role: 'assistant';
      content: string | null;
      tool_calls?: {
        id: string;
        type: 'function';
        function: { name: string; arguments: string };
      }[];
    }
  | { role: 'tool'; tool_call_id: string; content: string };

const MAX_MESSAGES = 60;
const MAX_TOTAL_CHARS = 120_000;
const MAX_USER_CHARS = 4_000;

const isStr = (v: unknown, max: number): v is string => typeof v === 'string' && v.length <= max;

function bad(message: string): HttpException {
  return new HttpException({ code: 'VALIDATION_ERROR', message }, 400);
}

/**
 * AI-2 — the conversation lives in the browser and is sent back each turn, so
 * it is checked here: only user / assistant / tool messages (never system),
 * size limits, known tool names, and every tool call answered exactly once.
 * The client can only mislead itself with an edited history: changes still run
 * only from a server-stored pending action and the user's Confirm.
 */
export function sanitizeHistory(raw: unknown): ChatMessage[] {
  if (!Array.isArray(raw)) throw bad('messages must be an array.');
  const parsed: ChatMessage[] = [];
  for (const m of raw.slice(-MAX_MESSAGES * 2)) {
    if (!m || typeof m !== 'object') throw bad('Bad message.');
    const r = m as Record<string, unknown>;
    if (r.role === 'user') {
      if (!isStr(r.content, MAX_USER_CHARS) || !r.content.trim())
        throw bad('A message is empty or too long.');
      parsed.push({ role: 'user', content: r.content });
    } else if (r.role === 'assistant') {
      const content = r.content === null || r.content === undefined ? null : r.content;
      if (content !== null && !isStr(content, 16_000)) throw bad('Bad assistant message.');
      const calls = Array.isArray(r.tool_calls) ? r.tool_calls.slice(0, 8) : [];
      const toolCalls = calls.flatMap((c) => {
        const cc = c as { id?: unknown; function?: { name?: unknown; arguments?: unknown } };
        if (
          !isStr(cc.id, 120) ||
          !isStr(cc.function?.name, 80) ||
          !toolByName(cc.function!.name as string)
        )
          return [];
        const args = isStr(cc.function?.arguments, 4_000)
          ? (cc.function!.arguments as string)
          : '{}';
        return [
          {
            id: cc.id,
            type: 'function' as const,
            function: { name: cc.function!.name as string, arguments: args },
          },
        ];
      });
      parsed.push({
        role: 'assistant',
        content,
        ...(toolCalls.length ? { tool_calls: toolCalls } : {}),
      });
    } else if (r.role === 'tool') {
      if (!isStr(r.tool_call_id, 120)) throw bad('Bad tool message.');
      const content = isStr(r.content, MAX_TOOL_OUTPUT + 200)
        ? r.content
        : JSON.stringify({ error: 'Result too long.' });
      parsed.push({ role: 'tool', tool_call_id: r.tool_call_id, content });
    } else {
      throw bad('Unknown message role.');
    }
  }
  return trim(repairToolPairs(parsed));
}

/** Every assistant tool call is followed by exactly one answer; strays are dropped. */
export function repairToolPairs(msgs: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  let open: string[] = [];
  const closeOpen = () => {
    for (const id of open)
      out.push({ role: 'tool', tool_call_id: id, content: JSON.stringify({ error: 'Not run.' }) });
    open = [];
  };
  for (const m of msgs) {
    if (m.role === 'tool') {
      const i = open.indexOf(m.tool_call_id);
      if (i === -1) continue; // answers nothing still open
      open.splice(i, 1);
      out.push(m);
      continue;
    }
    closeOpen();
    out.push(m);
    if (m.role === 'assistant' && m.tool_calls?.length) open = m.tool_calls.map((c) => c.id);
  }
  closeOpen();
  return out;
}

/** Keep the newest turns within the limits, always starting at a user message. */
function trim(msgs: ChatMessage[]): ChatMessage[] {
  let start = Math.max(0, msgs.length - MAX_MESSAGES);
  const size = (from: number) => msgs.slice(from).reduce((s, m) => s + JSON.stringify(m).length, 0);
  while (start < msgs.length && (msgs[start].role !== 'user' || size(start) > MAX_TOTAL_CHARS))
    start++;
  return msgs.slice(start);
}
