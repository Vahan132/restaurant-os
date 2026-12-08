import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../../../../shared/infrastructure/config/env.schema';
import {
  AI_PROVIDER_INFO,
  AI_PROVIDERS,
  AiConnection,
  AiProvider,
  isAiProvider,
  modelHint,
  pickTestModel,
} from '../../infrastructure/ai/ai-providers';
import { AiProviderKeysStore } from '../../infrastructure/ai/ai-provider-keys.store';
import { GeminiClient, GeminiError } from '../../infrastructure/ai/gemini.client';
import { AiCallError, OpenAiCompatClient } from '../../infrastructure/ai/openai-compat.client';
import {
  PlatformAiSettingsStatus,
  PlatformAiSettingsStore,
  UpsertPlatformAiSettingsInput,
} from '../../infrastructure/ai/platform-ai-settings.store';
import {
  AiDisabled,
  AiEncryptionUnavailable,
  AiNotConfigured,
  AiProviderError,
} from '../application.errors';
import {
  AiModelsResponse,
  AiProviderStatusResponse,
  AiSettingsResponse,
  AiTestResponse,
  UpdateAiProviderDto,
} from '../dto/ai-settings.dto';
import {
  buildTranslatePrompt,
  checkValue,
  chunkItems,
  TranslationItem,
  TRANSLATOR_SYSTEM_INSTRUCTION,
} from '../content/translation-rules';

export interface TranslateResult {
  /** id → locale → text (only values that passed the safety checks). */
  translations: Record<string, Record<string, string>>;
  errors: Array<{ id: string; locale: string; message: string }>;
}

/** What the admin assistant needs to call a model. In-process only. */
export interface AssistantModelConfig {
  ready: boolean;
  /** Why it isn't ready (for logs and the status endpoint). */
  reason: 'OFF' | 'NO_KEY' | null;
  connection: AiConnection | null;
  model: string;
  monthlyLimit: number;
}

/** How many model calls run at once for one translate request. */
const PARALLEL_CALLS = 3;

/**
 * AI-1 / AI-2 — Platform Admin → AI. Owns the provider connections (Gemini,
 * OpenAI, Claude), which provider/model does each job (translation, admin
 * assistant), and the translation engine every "Translate" button uses.
 * Key source per provider: Platform Admin (encrypted in DB) → server env.
 */
@Injectable()
export class PlatformAiService {
  private readonly logger = new Logger(PlatformAiService.name);

  constructor(
    private readonly store: PlatformAiSettingsStore,
    private readonly keys: AiProviderKeysStore,
    private readonly gemini: GeminiClient,
    private readonly compat: OpenAiCompatClient,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  private envKey(provider: AiProvider): string | undefined {
    const name = AI_PROVIDER_INFO[provider].envKey;
    return (this.config.get(name, { infer: true }) as string | undefined) || undefined;
  }

  /* ─────────────────────────── settings ─────────────────────────── */

  async getSettings(): Promise<AiSettingsResponse> {
    const s = await this.store.getStatus(Boolean(this.envKey('GEMINI')));
    const providers = await this.providerStatuses(s);
    const has = (p: string) => providers.find((x) => x.provider === p)?.ready ?? false;
    const translationProvider = isAiProvider(s.translationProvider)
      ? s.translationProvider
      : 'GEMINI';
    const assistantProvider = isAiProvider(s.assistantProvider) ? s.assistantProvider : 'ANTHROPIC';
    return {
      provider: 'GEMINI',
      enabled: s.enabled,
      model: s.model,
      apiKeyConfigured: s.apiKeyConfigured,
      apiKeyLast4: s.apiKeyLast4,
      encryptionAvailable: s.encryptionAvailable,
      envKeyPresent: s.envKeyPresent,
      // Translation can run: switched on and its provider has a key.
      ready: s.enabled && has(translationProvider),
      lastTestAt: s.lastTestAt ? s.lastTestAt.toISOString() : null,
      lastTestOk: s.lastTestOk,
      lastTestError: s.lastTestError,
      updatedAt: s.updatedAt ? s.updatedAt.toISOString() : null,
      providers,
      translation: {
        provider: translationProvider,
        model: this.translationModel(s, translationProvider),
      },
      assistant: {
        enabled: s.assistantEnabled,
        provider: assistantProvider,
        model: s.assistantModel || AI_PROVIDER_INFO[assistantProvider].defaultModel,
        monthlyLimit: s.assistantMonthlyLimit,
        ready: s.assistantEnabled && has(assistantProvider),
      },
    };
  }

  async updateSettings(input: UpsertPlatformAiSettingsInput): Promise<AiSettingsResponse> {
    const status = await this.store.getStatus(Boolean(this.envKey('GEMINI')));
    if (input.apiKey?.trim() && !status.encryptionAvailable) throw AiEncryptionUnavailable();
    await this.store.upsert(input);
    return this.getSettings();
  }

  /** Save, replace or remove one provider's key / base URL. */
  async updateProvider(
    provider: AiProvider,
    dto: UpdateAiProviderDto,
  ): Promise<AiSettingsResponse> {
    if (provider === 'GEMINI') {
      return this.updateSettings({ apiKey: dto.apiKey, clearApiKey: dto.clearApiKey });
    }
    const status = await this.store.getStatus(false);
    if (dto.apiKey?.trim() && !status.encryptionAvailable) throw AiEncryptionUnavailable();
    await this.keys.upsert(provider, dto);
    return this.getSettings();
  }

  private async providerStatuses(s: PlatformAiSettingsStatus): Promise<AiProviderStatusResponse[]> {
    const out: AiProviderStatusResponse[] = [];
    for (const provider of AI_PROVIDERS) {
      const info = AI_PROVIDER_INFO[provider];
      const envKeyPresent = Boolean(this.envKey(provider));
      if (provider === 'GEMINI') {
        out.push({
          provider,
          label: info.label,
          apiKeyConfigured: s.apiKeyConfigured,
          apiKeyLast4: s.apiKeyLast4,
          envKeyPresent,
          ready: s.apiKeyConfigured || envKeyPresent,
          baseUrl: null,
          defaultBaseUrl: info.baseUrl,
          suggestedModels: info.suggestedModels,
          lastTestAt: s.lastTestAt ? s.lastTestAt.toISOString() : null,
          lastTestOk: s.lastTestOk,
          lastTestError: s.lastTestError,
        });
        continue;
      }
      const k = await this.keys.status(provider);
      out.push({
        provider,
        label: info.label,
        apiKeyConfigured: k.apiKeyConfigured,
        apiKeyLast4: k.apiKeyLast4,
        envKeyPresent,
        ready: k.apiKeyConfigured || envKeyPresent,
        baseUrl: k.baseUrl,
        defaultBaseUrl: info.baseUrl,
        suggestedModels: info.suggestedModels,
        lastTestAt: k.lastTestAt ? k.lastTestAt.toISOString() : null,
        lastTestOk: k.lastTestOk,
        lastTestError: k.lastTestError,
      });
    }
    return out;
  }

  private translationModel(s: PlatformAiSettingsStatus, provider: AiProvider): string {
    if (s.translationModel) return s.translationModel;
    // Gemini keeps using the model saved before AI-2.
    return provider === 'GEMINI' ? s.model : AI_PROVIDER_INFO[provider].defaultModel;
  }

  /** Key + URL for a provider, or null when it has no key anywhere. */
  async connection(provider: AiProvider): Promise<AiConnection | null> {
    const info = AI_PROVIDER_INFO[provider];
    if (provider === 'GEMINI') {
      const apiKey = (await this.store.getSecrets()).apiKey ?? this.envKey('GEMINI');
      return apiKey ? { provider, apiKey, baseUrl: info.baseUrl } : null;
    }
    const apiKey = (await this.keys.apiKey(provider)) ?? this.envKey(provider);
    if (!apiKey) return null;
    const baseUrl = (await this.keys.status(provider)).baseUrl || info.baseUrl;
    return { provider, apiKey, baseUrl };
  }

  /* ─────────────────────────── tests & models ─────────────────────────── */

  /** AI-1 test kept for the old page: Gemini key + model + a sample translation. */
  async test(): Promise<AiTestResponse> {
    const { apiKey, model } = await this.geminiCredentials(false);
    try {
      await this.gemini.checkModel({ apiKey, model });
      const out = await this.gemini.generateJson<Record<string, Record<string, string>>>(
        { apiKey, model },
        TRANSLATOR_SYSTEM_INSTRUCTION,
        buildTranslatePrompt(
          'en',
          ['hy', 'ru'],
          [{ id: 'sample', text: 'Welcome to {brand}!', format: 'icu' }],
        ),
      );
      const sample = out?.sample
        ? `hy: ${out.sample.hy ?? '—'} · ru: ${out.sample.ru ?? '—'}`
        : null;
      await this.store.recordTest(true, null);
      return { ok: true, error: null, sample };
    } catch (err) {
      const message = (err as Error).message;
      await this.store.recordTest(false, message);
      return { ok: false, error: message, sample: null };
    }
  }

  /** AI-2: one short reply from `model` (default: the provider's default). */
  async testProvider(provider: AiProvider, model?: string): Promise<AiTestResponse> {
    const conn = await this.connection(provider);
    if (!conn) throw AiNotConfigured();
    // List the key's models first: it proves the key works and lets the test
    // use a model this endpoint really serves (proxies differ from the vendor).
    let available: string[] = [];
    let listError: string | null = null;
    try {
      available = await this.compat.listModels(conn);
    } catch (err) {
      listError = (err as Error).message;
    }
    const useModel = pickTestModel(provider, model, available);
    try {
      const res = await this.compat.chat(conn, {
        model: useModel,
        maxTokens: 20,
        messages: [{ role: 'user', content: 'Reply with the single word: OK' }],
      });
      const sample = `${useModel}: ${(res.choices[0]?.message?.content ?? '').trim().slice(0, 60)}`;
      await this.recordProviderTest(provider, true, null);
      return { ok: true, error: null, sample };
    } catch (err) {
      let message = (err as Error).message;
      if (available.length > 0 && !available.includes(useModel)) message += modelHint(available);
      else if (available.length === 0 && listError && !/model/i.test(message))
        message += ` (listing models also failed: ${listError})`;
      await this.recordProviderTest(provider, false, message);
      return { ok: false, error: message, sample: null };
    }
  }

  private recordProviderTest(provider: AiProvider, ok: boolean, error: string | null) {
    return provider === 'GEMINI'
      ? this.store.recordTest(ok, error)
      : this.keys.recordTest(provider, ok, error);
  }

  async listModels(provider: AiProvider): Promise<AiModelsResponse> {
    const conn = await this.connection(provider);
    if (!conn) return { models: [], error: 'No API key saved for this provider.' };
    try {
      return { models: await this.compat.listModels(conn), error: null };
    } catch (err) {
      return { models: [], error: (err as Error).message };
    }
  }

  /* ─────────────────────────── jobs ─────────────────────────── */

  /** True when a translate call would be accepted right now. */
  async isReady(): Promise<boolean> {
    return (await this.getSettings()).ready;
  }

  /** AI-2: the admin assistant's provider, model and limit. */
  async assistantConfig(): Promise<AssistantModelConfig> {
    const s = await this.getSettings();
    const provider = s.assistant.provider as AiProvider;
    const connection = s.assistant.enabled ? await this.connection(provider) : null;
    return {
      ready: Boolean(s.assistant.enabled && connection),
      reason: !s.assistant.enabled ? 'OFF' : connection ? null : 'NO_KEY',
      connection,
      model: s.assistant.model,
      monthlyLimit: s.assistant.monthlyLimit,
    };
  }

  /**
   * Translates items from one locale into several. Every output is checked
   * against its source (placeholders, tags) and dropped into `errors` when it
   * would break the page, so callers only ever save safe text.
   */
  async translate(
    sourceLocale: string,
    targetLocales: string[],
    items: TranslationItem[],
    opts: { engine?: 'GEMINI' } = {},
  ): Promise<TranslateResult> {
    const targets = [...new Set(targetLocales)].filter((l) => l !== sourceLocale);
    const result: TranslateResult = { translations: {}, errors: [] };
    const work = items.filter((it) => it.text.trim() !== '');
    for (const it of items) {
      if (it.text.trim() === '') {
        result.translations[it.id] = Object.fromEntries(targets.map((l) => [l, '']));
      }
    }
    if (!targets.length || !work.length) return result;

    const generate =
      opts.engine === 'GEMINI' ? await this.geminiEngine() : await this.translationEngine();
    const chunks = chunkItems(work);
    let firstError: Error | null = null;

    const runChunk = async (chunk: TranslationItem[]) => {
      let out: Record<string, Record<string, unknown>> = {};
      try {
        out = await generate(buildTranslatePrompt(sourceLocale, targets, chunk));
      } catch (err) {
        if (err instanceof GeminiError || err instanceof AiCallError) {
          firstError ??= err;
          for (const it of chunk) {
            for (const l of targets)
              result.errors.push({ id: it.id, locale: l, message: err.message });
          }
          return;
        }
        throw err;
      }
      for (const it of chunk) {
        const row = out?.[it.id];
        for (const l of targets) {
          const value = row && typeof row === 'object' ? row[l] : undefined;
          if (typeof value !== 'string' || (value.trim() === '' && it.text.trim() !== '')) {
            result.errors.push({ id: it.id, locale: l, message: 'No translation returned.' });
            continue;
          }
          const problem = checkValue(it.text, value, it.format, true);
          if (problem) {
            result.errors.push({ id: it.id, locale: l, message: problem });
            continue;
          }
          (result.translations[it.id] ??= {})[l] = value;
        }
      }
    };

    for (let i = 0; i < chunks.length; i += PARALLEL_CALLS) {
      await Promise.all(chunks.slice(i, i + PARALLEL_CALLS).map(runChunk));
    }

    // Nothing at all came back → surface the provider error instead of a list.
    if (firstError && Object.keys(result.translations).length === 0) {
      this.logger.warn(`Translation failed: ${(firstError as Error).message}`);
      throw AiProviderError((firstError as Error).message);
    }
    return result;
  }

  /** The translation call for the chosen provider (Gemini keeps its native JSON mode). */
  private async translationEngine(): Promise<
    (prompt: string) => Promise<Record<string, Record<string, unknown>>>
  > {
    const s = await this.getSettings();
    if (!s.enabled) {
      const secrets = await this.store.getSecrets();
      if (!secrets.enabled) throw AiDisabled();
    }
    const provider = s.translation.provider as AiProvider;
    const model = s.translation.model;
    if (provider === 'GEMINI') {
      const { apiKey } = await this.geminiCredentials(true);
      return (prompt) =>
        this.gemini.generateJson({ apiKey, model }, TRANSLATOR_SYSTEM_INSTRUCTION, prompt);
    }
    const conn = await this.connection(provider);
    if (!conn) throw AiNotConfigured();
    return (prompt) => this.compat.generateJson(conn, model, TRANSLATOR_SYSTEM_INSTRUCTION, prompt);
  }

  /**
   * AI-4: restaurant menu translations always use Gemini, whichever provider
   * translates platform content. Needs only a Gemini key, not the platform's
   * content-translation switch.
   */
  private async geminiEngine(): Promise<
    (prompt: string) => Promise<Record<string, Record<string, unknown>>>
  > {
    const { apiKey, model: savedModel } = await this.geminiCredentials(false);
    const s = await this.getSettings();
    const model = s.translation.provider === 'GEMINI' ? s.translation.model : savedModel;
    return (prompt) =>
      this.gemini.generateJson({ apiKey, model }, TRANSLATOR_SYSTEM_INSTRUCTION, prompt);
  }

  private async geminiCredentials(
    requireEnabled: boolean,
  ): Promise<{ apiKey: string; model: string }> {
    const secrets = await this.store.getSecrets();
    const apiKey = secrets.apiKey ?? this.envKey('GEMINI');
    if (!apiKey) throw AiNotConfigured();
    if (requireEnabled && !secrets.enabled) throw AiDisabled();
    return { apiKey, model: secrets.model };
  }
}
