import { Injectable, Logger } from '@nestjs/common';

const BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const REQUEST_TIMEOUT_MS = 120_000;

export interface GeminiCallOptions {
  apiKey: string;
  model: string;
}

export class GeminiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string; thought?: boolean }> };
    finishReason?: string;
  }>;
  promptFeedback?: { blockReason?: string };
  error?: { message?: string };
}

/**
 * AI-1 — minimal Google Gemini REST client (Generative Language API). Uses the
 * global fetch (Node 20); the key travels in the x-goog-api-key header, never
 * in the URL, so it can't leak into proxy/access logs.
 */
@Injectable()
export class GeminiClient {
  private readonly logger = new Logger(GeminiClient.name);

  /** Cheap key + model check: fetches the model's metadata (no tokens spent). */
  async checkModel(opts: GeminiCallOptions): Promise<void> {
    const res = await this.request(`${BASE_URL}/models/${encodeURIComponent(opts.model)}`, {
      method: 'GET',
      headers: { 'x-goog-api-key': opts.apiKey },
    });
    if (!res.ok) throw await toError(res);
  }

  /** Runs one prompt that must answer with a JSON document; returns it parsed. */
  async generateJson<T>(
    opts: GeminiCallOptions,
    systemInstruction: string,
    prompt: string,
  ): Promise<T> {
    const url = `${BASE_URL}/models/${encodeURIComponent(opts.model)}:generateContent`;
    const res = await this.request(url, {
      method: 'POST',
      headers: { 'x-goog-api-key': opts.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 },
      }),
    });
    if (!res.ok) throw await toError(res);

    const body = (await res.json()) as GeminiGenerateResponse;
    if (body.promptFeedback?.blockReason) {
      throw new GeminiError(`Gemini blocked the request (${body.promptFeedback.blockReason}).`);
    }
    const candidate = body.candidates?.[0];
    const text = (candidate?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join('');
    if (!text.trim()) {
      throw new GeminiError(
        `Gemini returned no text (finish reason: ${candidate?.finishReason ?? 'unknown'}).`,
      );
    }
    try {
      return JSON.parse(stripFences(text)) as T;
    } catch {
      this.logger.warn(`Gemini returned non-JSON output (${text.length} chars).`);
      throw new GeminiError(
        candidate?.finishReason === 'MAX_TOKENS'
          ? 'Gemini ran out of output tokens — translate fewer items at once.'
          : 'Gemini returned an unreadable answer. Try again.',
      );
    }
  }

  private async request(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    } catch (err) {
      const e = err as Error;
      throw new GeminiError(
        e.name === 'TimeoutError'
          ? 'Gemini did not answer in time.'
          : `Could not reach Gemini: ${e.message}`,
      );
    }
  }
}

function stripFences(text: string): string {
  const t = text.trim();
  const m = /^```(?:json)?\s*([\s\S]*?)\s*```$/.exec(t);
  return m ? m[1] : t;
}

async function toError(res: Response): Promise<GeminiError> {
  let message = `Gemini request failed (HTTP ${res.status}).`;
  try {
    const body = (await res.json()) as GeminiGenerateResponse;
    if (body.error?.message) message = `Gemini: ${body.error.message}`;
  } catch {
    /* keep the generic message */
  }
  return new GeminiError(message, res.status);
}
