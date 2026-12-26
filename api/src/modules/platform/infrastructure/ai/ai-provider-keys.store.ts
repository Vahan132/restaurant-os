import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import {
  CURRENT_KEK_VERSION,
  FiscalCryptoService,
} from '../../../fiscal-config/infrastructure/crypto/fiscal-crypto.service';

/** Providers whose keys live in platform_ai_providers (Gemini stays in the settings row). */
export type KeyedProvider = 'OPENAI' | 'ANTHROPIC';

export interface ProviderKeyStatus {
  apiKeyConfigured: boolean;
  apiKeyLast4: string | null;
  baseUrl: string | null;
  lastTestAt: Date | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
}

export interface UpsertProviderKeyInput {
  /** Omit/blank keeps the stored key. */
  apiKey?: string | null;
  clearApiKey?: boolean;
  /** '' resets to the provider's default URL. */
  baseUrl?: string | null;
}

/**
 * AI-2 — API keys for OpenAI and Anthropic, envelope-encrypted exactly like the
 * Gemini and Resend keys (random DEK seals the key; FISCAL_MASTER_KEK wraps the DEK).
 */
@Injectable()
export class AiProviderKeysStore {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FiscalCryptoService,
  ) {}

  async status(provider: KeyedProvider): Promise<ProviderKeyStatus> {
    const row = await this.prisma.platformAiProvider.findUnique({ where: { provider } });
    return {
      apiKeyConfigured: Boolean(row?.apiKeyCipher),
      apiKeyLast4: row?.apiKeyLast4 ?? null,
      baseUrl: row?.baseUrl ?? null,
      lastTestAt: row?.lastTestAt ?? null,
      lastTestOk: row?.lastTestOk ?? null,
      lastTestError: row?.lastTestError ?? null,
    };
  }

  async upsert(provider: KeyedProvider, input: UpsertProviderKeyInput): Promise<void> {
    const data: Record<string, unknown> = {};
    if (input.baseUrl !== undefined) data.baseUrl = input.baseUrl?.trim() || null;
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
      const dek = this.crypto.generateDek();
      const wrapped = this.crypto.wrapDek(dek);
      const sealed = this.crypto.sealUnderDek(dek, Buffer.from(newKey, 'utf8'));
      Object.assign(data, {
        apiKeyLast4: newKey.slice(-4),
        apiKeyCipher: sealed.cipher,
        apiKeyIv: sealed.iv,
        apiKeyAuthTag: sealed.authTag,
        dekCipher: wrapped.cipher,
        dekIv: wrapped.iv,
        dekAuthTag: wrapped.authTag,
        kekVersion: CURRENT_KEK_VERSION,
        lastTestAt: null,
        lastTestOk: null,
        lastTestError: null,
      });
    }
    await this.prisma.platformAiProvider.upsert({
      where: { provider },
      create: { provider, ...data },
      update: data,
    });
  }

  /** Decrypted key, or null. In-process only — never on an HTTP response. */
  async apiKey(provider: KeyedProvider): Promise<string | null> {
    const row = await this.prisma.platformAiProvider.findUnique({ where: { provider } });
    if (
      !row?.apiKeyCipher ||
      !row.apiKeyIv ||
      !row.apiKeyAuthTag ||
      !row.dekCipher ||
      !row.dekIv ||
      !row.dekAuthTag ||
      !this.crypto.isConfigured
    ) {
      return null;
    }
    const dek = this.crypto.unwrapDek({
      cipher: Buffer.from(row.dekCipher),
      iv: Buffer.from(row.dekIv),
      authTag: Buffer.from(row.dekAuthTag),
    });
    return this.crypto
      .openUnderDek(dek, {
        cipher: Buffer.from(row.apiKeyCipher),
        iv: Buffer.from(row.apiKeyIv),
        authTag: Buffer.from(row.apiKeyAuthTag),
      })
      .toString('utf8');
  }

  async recordTest(provider: KeyedProvider, ok: boolean, error: string | null): Promise<void> {
    const data = {
      lastTestAt: new Date(),
      lastTestOk: ok,
      lastTestError: error?.slice(0, 500) ?? null,
    };
    await this.prisma.platformAiProvider.upsert({
      where: { provider },
      create: { provider, ...data },
      update: data,
    });
  }
}
