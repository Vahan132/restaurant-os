import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../../../../shared/infrastructure/config/env.schema';
import { GeminiClient, GeminiError } from '../../infrastructure/ai/gemini.client';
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
import { AiSettingsResponse, AiTestResponse } from '../dto/ai-settings.dto';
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

/** How many Gemini calls run at once for one translate request. */
const PARALLEL_CALLS = 3;

/**
 * AI-1 — Platform Admin → AI & translation. Owns the Gemini connection settings
 * and the translation engine every "Translate" button in Platform Admin uses.
 * Key source: Platform Admin (encrypted in DB) → GEMINI_API_KEY env.
 */
@Injectable()
export class PlatformAiService {
  private readonly logger = new Logger(PlatformAiService.name);

  constructor(
    private readonly store: PlatformAiSettingsStore,
    private readonly gemini: GeminiClient,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  private envKey(): string | undefined {
    return (this.config.get('GEMINI_API_KEY', { infer: true }) as string | undefined) || undefined;
  }

  async getSettings(): Promise<AiSettingsResponse> {
    return toResponse(await this.store.getStatus(Boolean(this.envKey())));
  }

  async updateSettings(input: UpsertPlatformAiSettingsInput): Promise<AiSettingsResponse> {
    const status = await this.store.getStatus(Boolean(this.envKey()));
    if (input.apiKey?.trim() && !status.encryptionAvailable) throw AiEncryptionUnavailable();
    await this.store.upsert(input);
    return this.getSettings();
  }

  /** Checks the key + model and runs one tiny translation; records the result. */
  async test(): Promise<AiTestResponse> {
    const { apiKey, model } = await this.credentials(false);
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

  /** True when a translate call would be accepted right now. */
  async isReady(): Promise<boolean> {
    return (await this.getSettings()).ready;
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
  ): Promise<TranslateResult> {
    const targets = [...new Set(targetLocales)].filter((l) => l !== sourceLocale);
    const result: TranslateResult = { translations: {}, errors: [] };
    const work = items.filter((it) => it.text.trim() !== '');
    // Empty sources translate to empty strings without a model call.
    for (const it of items) {
      if (it.text.trim() === '') {
        result.translations[it.id] = Object.fromEntries(targets.map((l) => [l, '']));
      }
    }
    if (!targets.length || !work.length) return result;

    const { apiKey, model } = await this.credentials(true);
    const chunks = chunkItems(work);
    let firstError: GeminiError | null = null;

    const runChunk = async (chunk: TranslationItem[]) => {
      let out: Record<string, Record<string, unknown>> = {};
      try {
        out = await this.gemini.generateJson(
          { apiKey, model },
          TRANSLATOR_SYSTEM_INSTRUCTION,
          buildTranslatePrompt(sourceLocale, targets, chunk),
        );
      } catch (err) {
        if (err instanceof GeminiError) {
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
      this.logger.warn(`Gemini translation failed: ${(firstError as GeminiError).message}`);
      throw AiProviderError((firstError as GeminiError).message);
    }
    return result;
  }

  private async credentials(requireEnabled: boolean): Promise<{ apiKey: string; model: string }> {
    const secrets = await this.store.getSecrets();
    const apiKey = secrets.apiKey ?? this.envKey();
    if (!apiKey) throw AiNotConfigured();
    if (requireEnabled && !secrets.enabled) throw AiDisabled();
    return { apiKey, model: secrets.model };
  }
}

function toResponse(s: PlatformAiSettingsStatus): AiSettingsResponse {
  return {
    ...s,
    ready: s.enabled && (s.apiKeyConfigured || s.envKeyPresent),
    lastTestAt: s.lastTestAt ? s.lastTestAt.toISOString() : null,
    updatedAt: s.updatedAt ? s.updatedAt.toISOString() : null,
  };
}
