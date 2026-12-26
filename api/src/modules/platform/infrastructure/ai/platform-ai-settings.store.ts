import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import {
  CURRENT_KEK_VERSION,
  FiscalCryptoService,
  GcmBlob,
} from '../../../fiscal-config/infrastructure/crypto/fiscal-crypto.service';

const ROW_ID = 'default';
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';

/** Non-secret view for Platform Admin — structurally has no key field. */
export interface PlatformAiSettingsStatus {
  provider: 'GEMINI';
  enabled: boolean;
  model: string;
  apiKeyConfigured: boolean;
  apiKeyLast4: string | null;
  /** True when the key can be stored encrypted (FISCAL_MASTER_KEK present). */
  encryptionAvailable: boolean;
  /** True when GEMINI_API_KEY is set in the server env (used if no key is saved). */
  envKeyPresent: boolean;
  lastTestAt: Date | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  updatedAt: Date | null;
  /** AI-2: which provider/model does each job. */
  translationProvider: string;
  translationModel: string | null;
  assistantEnabled: boolean;
  assistantProvider: string;
  assistantModel: string | null;
  assistantMonthlyLimit: number;
}

/** Decrypted settings — in-process only, never on an HTTP response. */
export interface PlatformAiSecrets {
  enabled: boolean;
  model: string;
  apiKey: string | null;
}

export interface UpsertPlatformAiSettingsInput {
  enabled?: boolean;
  model?: string;
  /** Omit/blank to keep the stored key. */
  apiKey?: string | null;
  /** true removes the stored key. */
  clearApiKey?: boolean;
  // AI-2
  translationProvider?: string;
  translationModel?: string | null;
  assistantEnabled?: boolean;
  assistantProvider?: string;
  assistantModel?: string | null;
  assistantMonthlyLimit?: number;
}

/**
 * AI-1 — the platform's AI provider settings (singleton row). The Gemini API key
 * is envelope-encrypted like the Resend key: a random DEK seals the key, the DEK
 * is wrapped by FISCAL_MASTER_KEK.
 */
@Injectable()
export class PlatformAiSettingsStore {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FiscalCryptoService,
  ) {}

  async getStatus(envKeyPresent: boolean): Promise<PlatformAiSettingsStatus> {
    const row = await this.prisma.platformAiSettings.findUnique({ where: { id: ROW_ID } });
    return {
      provider: 'GEMINI',
      enabled: row?.enabled ?? false,
      model: row?.model ?? DEFAULT_GEMINI_MODEL,
      apiKeyConfigured: Boolean(row?.apiKeyCipher),
      apiKeyLast4: row?.apiKeyLast4 ?? null,
      encryptionAvailable: this.crypto.isConfigured,
      envKeyPresent,
      lastTestAt: row?.lastTestAt ?? null,
      lastTestOk: row?.lastTestOk ?? null,
      lastTestError: row?.lastTestError ?? null,
      updatedAt: row?.updatedAt ?? null,
      translationProvider: row?.translationProvider ?? 'GEMINI',
      translationModel: row?.translationModel ?? null,
      assistantEnabled: row?.assistantEnabled ?? false,
      assistantProvider: row?.assistantProvider ?? 'ANTHROPIC',
      assistantModel: row?.assistantModel ?? null,
      assistantMonthlyLimit: row?.assistantMonthlyLimit ?? 300,
    };
  }

  async upsert(input: UpsertPlatformAiSettingsInput): Promise<void> {
    const data: Record<string, unknown> = {};
    if (input.enabled !== undefined) data.enabled = input.enabled;
    if (input.model !== undefined) data.model = input.model.trim() || DEFAULT_GEMINI_MODEL;
    if (input.translationProvider !== undefined)
      data.translationProvider = input.translationProvider;
    if (input.translationModel !== undefined)
      data.translationModel = input.translationModel?.trim() || null;
    if (input.assistantEnabled !== undefined) data.assistantEnabled = input.assistantEnabled;
    if (input.assistantProvider !== undefined) data.assistantProvider = input.assistantProvider;
    if (input.assistantModel !== undefined)
      data.assistantModel = input.assistantModel?.trim() || null;
    if (input.assistantMonthlyLimit !== undefined)
      data.assistantMonthlyLimit = input.assistantMonthlyLimit;

    const newKey = input.apiKey?.trim();
    if (input.clearApiKey) {
      Object.assign(data, {
        apiKeyLast4: null,
        apiKeyCipher: null,
        apiKeyIv: null,
        apiKeyAuthTag: null,
        dekCipher: null,
        dekIv: null,
        dekAuthTag: null,
        kekVersion: null,
        lastTestAt: null,
        lastTestOk: null,
        lastTestError: null,
      });
    } else if (newKey) {
      // Throws a clear error when FISCAL_MASTER_KEK is not configured.
      const dek = this.crypto.generateDek();
      const wrapped = this.crypto.wrapDek(dek);
      const sealed: GcmBlob = this.crypto.sealUnderDek(dek, Buffer.from(newKey, 'utf8'));
      Object.assign(data, {
        apiKeyLast4: newKey.slice(-4),
        apiKeyCipher: sealed.cipher,
        apiKeyIv: sealed.iv,
        apiKeyAuthTag: sealed.authTag,
        dekCipher: wrapped.cipher,
        dekIv: wrapped.iv,
        dekAuthTag: wrapped.authTag,
        kekVersion: CURRENT_KEK_VERSION,
        // A new key invalidates the previous test result.
        lastTestAt: null,
        lastTestOk: null,
        lastTestError: null,
      });
    }

    await this.prisma.platformAiSettings.upsert({
      where: { id: ROW_ID },
      create: { id: ROW_ID, ...data },
      update: data,
    });
  }

  async getSecrets(): Promise<PlatformAiSecrets> {
    const row = await this.prisma.platformAiSettings.findUnique({ where: { id: ROW_ID } });
    let apiKey: string | null = null;
    if (
      row?.apiKeyCipher &&
      row.apiKeyIv &&
      row.apiKeyAuthTag &&
      row.dekCipher &&
      row.dekIv &&
      row.dekAuthTag &&
      this.crypto.isConfigured
    ) {
      const dek = this.crypto.unwrapDek({
        cipher: Buffer.from(row.dekCipher),
        iv: Buffer.from(row.dekIv),
        authTag: Buffer.from(row.dekAuthTag),
      });
      apiKey = this.crypto
        .openUnderDek(dek, {
          cipher: Buffer.from(row.apiKeyCipher),
          iv: Buffer.from(row.apiKeyIv),
          authTag: Buffer.from(row.apiKeyAuthTag),
        })
        .toString('utf8');
    }
    return {
      enabled: row?.enabled ?? false,
      model: row?.model ?? DEFAULT_GEMINI_MODEL,
      apiKey,
    };
  }

  async recordTest(ok: boolean, error: string | null): Promise<void> {
    const data = {
      lastTestAt: new Date(),
      lastTestOk: ok,
      lastTestError: error?.slice(0, 500) ?? null,
    };
    await this.prisma.platformAiSettings.upsert({
      where: { id: ROW_ID },
      create: { id: ROW_ID, ...data },
      update: data,
    });
  }
}
