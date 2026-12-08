import { Injectable } from '@nestjs/common';
import OpenAI from 'openai';
import type {
  ChatCompletion,
  ChatCompletionMessageParam,
  ChatCompletionTool,
} from 'openai/resources/chat/completions';
import type { AiConnection } from './ai-providers';
import { AI_PROVIDER_INFO } from './ai-providers';

const REQUEST_TIMEOUT_MS = 120_000;

export class AiCallError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

/**
 * AI-2 — one client for OpenAI, Claude and Gemini through the OpenAI SDK.
 * Claude uses Anthropic's OpenAI-compatible endpoint, Gemini Google's; a
 * Platform Admin can point a provider at another compatible URL.
 */
@Injectable()
export class OpenAiCompatClient {
  private sdk(conn: AiConnection): OpenAI {
    return new OpenAI({
      apiKey: conn.apiKey,
      baseURL: conn.baseUrl,
      timeout: REQUEST_TIMEOUT_MS,
      maxRetries: 1,
    });
  }

  /** Model ids the key can use (empty when the provider doesn't list them). */
  async listModels(conn: AiConnection): Promise<string[]> {
    try {
      const out: string[] = [];
      for await (const m of this.sdk(conn).models.list()) {
        out.push(m.id.replace(/^models\//, ''));
        if (out.length >= 200) break;
      }
      return out.sort();
    } catch (err) {
      throw toAiError(err, conn);
    }
  }

  async chat(
    conn: AiConnection,
    params: {
      model: string;
      messages: ChatCompletionMessageParam[];
      tools?: ChatCompletionTool[];
      maxTokens?: number;
      temperature?: number;
    },
  ): Promise<ChatCompletion> {
    try {
      return await this.sdk(conn).chat.completions.create({
        model: params.model,
        messages: params.messages,
        ...(params.tools?.length ? { tools: params.tools, tool_choice: 'auto' as const } : {}),
        max_tokens: params.maxTokens ?? 1500,
        temperature: params.temperature ?? 0.2,
      });
    } catch (err) {
      throw toAiError(err, conn);
    }
  }

  /** One prompt whose answer must be a JSON document; returns it parsed. */
  async generateJson<T>(
    conn: AiConnection,
    model: string,
    system: string,
    prompt: string,
  ): Promise<T> {
    const res = await this.chat(conn, {
      model,
      maxTokens: 8000,
      messages: [
        { role: 'system', content: `${system}\nAnswer with one JSON document only, no prose.` },
        { role: 'user', content: prompt },
      ],
    });
    const text = res.choices[0]?.message?.content ?? '';
    if (!text.trim()) throw new AiCallError(`${label(conn)} returned no text.`);
    try {
      return JSON.parse(stripFences(text)) as T;
    } catch {
      throw new AiCallError(
        res.choices[0]?.finish_reason === 'length'
          ? `${label(conn)} ran out of output tokens — translate fewer items at once.`
          : `${label(conn)} returned an unreadable answer. Try again.`,
      );
    }
  }
}

const label = (conn: AiConnection) => AI_PROVIDER_INFO[conn.provider].label;

export function stripFences(text: string): string {
  const t = text.trim();
  const m = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(t);
  return m ? m[1] : t;
}

function toAiError(err: unknown, conn: AiConnection): AiCallError {
  if (err instanceof AiCallError) return err;
  if (err instanceof OpenAI.APIError) {
    const msg = (err.error as { message?: string } | undefined)?.message ?? err.message;
    return new AiCallError(`${label(conn)}: ${msg}`, err.status);
  }
  const e = err as Error;
  return new AiCallError(
    e?.name === 'APIConnectionTimeoutError'
      ? `${label(conn)} did not answer in time.`
      : `Could not reach ${label(conn)}: ${e?.message ?? String(err)}`,
  );
}
