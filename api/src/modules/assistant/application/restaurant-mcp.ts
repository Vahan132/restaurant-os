import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool,
} from '@modelcontextprotocol/sdk/types.js';
import { AssistantTool, ToolEnv } from './assistant-tools';
import { OwnApiError } from './own-api.client';

/** Longest tool answer handed to the model (characters of JSON). */
export const MAX_TOOL_OUTPUT = 12_000;

export interface RestaurantMcpOptions {
  tools: readonly AssistantTool[];
  env: ToolEnv;
  /**
   * Write tools only run when true. The chat loop opens the server WITHOUT
   * writes; only the Confirm endpoint (the user's own click) opens one with
   * writes allowed, for exactly one stored call.
   */
  allowWrites: boolean;
}

/**
 * AI-2 — the restaurant MCP server. One server per request, bound to the
 * caller's own sign-in (through `env.api`), connected to an in-process MCP
 * client. The chat loop discovers tools and calls them through MCP; a later
 * step can expose the same server over Streamable HTTP for outside clients.
 */
export async function openRestaurantMcp(opts: RestaurantMcpOptions): Promise<{
  client: Client;
  close: () => Promise<void>;
}> {
  const server = new Server(
    { name: 'artrestos-restaurant', version: '1.0.0' },
    {
      capabilities: { tools: {} },
      instructions:
        'Tools for one restaurant branch, acting as the signed-in staff member. Write tools need the user to confirm first.',
    },
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: opts.tools.map(
      (t): Tool => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema,
        annotations: {
          readOnlyHint: t.kind === 'read',
          destructiveHint: false,
          idempotentHint: t.kind === 'read',
          openWorldHint: false,
        },
      }),
    ),
  }));

  server.setRequestHandler(CallToolRequestSchema, async (req): Promise<CallToolResult> => {
    const tool = opts.tools.find((t) => t.name === req.params.name);
    if (!tool) return errorResult(`Unknown tool ${req.params.name}.`);
    if (tool.kind === 'write' && !opts.allowWrites) {
      return errorResult('This change needs the user to press Confirm first.');
    }
    try {
      const out = await tool.run((req.params.arguments ?? {}) as Record<string, unknown>, opts.env);
      return { content: [{ type: 'text', text: clip(JSON.stringify(out ?? null)) }] };
    } catch (err) {
      if (err instanceof OwnApiError) {
        return errorResult(
          err.status === 403
            ? `Not allowed for this user: ${err.message}`
            : `${err.message} (HTTP ${err.status})`,
        );
      }
      return errorResult((err as Error).message ?? 'Tool failed.');
    }
  });

  const [serverSide, clientSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'artrestos-assistant', version: '1.0.0' });
  await client.connect(clientSide);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

/** Text of a tool result (what goes back to the model). */
export function resultText(res: Awaited<ReturnType<Client['callTool']>>): {
  text: string;
  isError: boolean;
} {
  const parts = Array.isArray(res.content) ? res.content : [];
  const text = parts
    .map((p) =>
      p && typeof p === 'object' && (p as { type?: string }).type === 'text'
        ? (p as { text: string }).text
        : '',
    )
    .join('\n');
  return { text: clip(text), isError: Boolean(res.isError) };
}

function errorResult(message: string): CallToolResult {
  return { isError: true, content: [{ type: 'text', text: JSON.stringify({ error: message }) }] };
}

function clip(s: string): string {
  return s.length > MAX_TOOL_OUTPUT ? `${s.slice(0, MAX_TOOL_OUTPUT)}…(cut)` : s;
}
