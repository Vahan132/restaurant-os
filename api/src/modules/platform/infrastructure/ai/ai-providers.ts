/**
 * AI-2 — the AI providers Platform Admin can connect. All three are reached
 * through the OpenAI SDK (each offers an OpenAI-compatible API); Gemini also
 * keeps its native client for translation (JSON mode), as before.
 */
export const AI_PROVIDERS = ['OPENAI', 'ANTHROPIC', 'GEMINI'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

export interface AiProviderInfo {
  label: string;
  /** OpenAI-compatible base URL (the SDK appends /chat/completions, /models). */
  baseUrl: string;
  /** Server env variable used when no key is saved in Platform Admin. */
  envKey: 'OPENAI_API_KEY' | 'ANTHROPIC_API_KEY' | 'GEMINI_API_KEY';
  /** Shown as suggestions; "List models" on the page fetches the real list. */
  suggestedModels: string[];
  /** Used when a job names this provider but no model. */
  defaultModel: string;
}

export const AI_PROVIDER_INFO: Readonly<Record<AiProvider, AiProviderInfo>> = {
  OPENAI: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    envKey: 'OPENAI_API_KEY',
    suggestedModels: ['gpt-4.1', 'gpt-4.1-mini', 'gpt-4o', 'gpt-4o-mini'],
    defaultModel: 'gpt-4.1-mini',
  },
  ANTHROPIC: {
    label: 'Claude (Anthropic)',
    // Anthropic's OpenAI SDK compatibility endpoint.
    baseUrl: 'https://api.anthropic.com/v1/',
    envKey: 'ANTHROPIC_API_KEY',
    suggestedModels: ['claude-sonnet-5-5', 'claude-haiku-5-5', 'claude-opus-5-5'],
    defaultModel: 'claude-sonnet-5-5',
  },
  GEMINI: {
    label: 'Google Gemini',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/',
    envKey: 'GEMINI_API_KEY',
    suggestedModels: ['gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-2.5-pro'],
    defaultModel: 'gemini-2.5-flash',
  },
};

export function isAiProvider(v: unknown): v is AiProvider {
  return typeof v === 'string' && (AI_PROVIDERS as readonly string[]).includes(v);
}

/** A ready-to-call connection: key + where to send it. In-process only. */
export interface AiConnection {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
}
