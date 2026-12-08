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

/** Ids that are clearly not chat models (embeddings, audio, images…). */
const NON_CHAT =
  /(embed|whisper|tts|dall-e|image|moderation|audio|realtime|transcribe|search|computer-use|davinci|babbage|aqa|imagen|veo|rerank)/i;

export function isChatModelId(id: string): boolean {
  return !NON_CHAT.test(id);
}

/** Finds `want` in a provider's list, allowing `vendor/` prefixes and dated suffixes. */
function findModel(available: string[], want: string): string | undefined {
  const w = want.toLowerCase();
  return (
    available.find((a) => a.toLowerCase() === w) ??
    available.find((a) => a.toLowerCase().endsWith(`/${w}`)) ??
    available.find((a) => a.toLowerCase().replace(/^.*\//, '').startsWith(`${w}-`))
  );
}

/**
 * AI-2: the model a connection test should use. An explicit model always wins.
 * Otherwise the default or a suggested model the key really offers, then any
 * small chat model in the list (proxies such as OpenRouter name models their
 * own way), and the built-in default only when the provider lists nothing.
 */
export function pickTestModel(
  provider: AiProvider,
  explicit: string | null | undefined,
  available: string[],
): string {
  const asked = explicit?.trim();
  if (asked) return asked;
  const info = AI_PROVIDER_INFO[provider];
  if (available.length === 0) return info.defaultModel;
  for (const want of [info.defaultModel, ...info.suggestedModels]) {
    const hit = findModel(available, want);
    if (hit) return hit;
  }
  const chat = available.filter(isChatModelId);
  return chat.find((m) => /(mini|flash|haiku|small|lite)/i.test(m)) ?? chat[0] ?? info.defaultModel;
}

/** A few chat model ids to suggest after a "model not found" failure. */
export function modelHint(available: string[], max = 5): string {
  const chat = available.filter(isChatModelId);
  if (chat.length === 0) return '';
  const shown = chat.slice(0, max).join(', ');
  return ` This key offers ${chat.length} chat model${chat.length === 1 ? '' : 's'}, e.g. ${shown}.`;
}
