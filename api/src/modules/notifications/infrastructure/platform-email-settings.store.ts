import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../shared/infrastructure/prisma/prisma.service';
import {
  CURRENT_KEK_VERSION,
  FiscalCryptoService,
  GcmBlob,
} from '../../fiscal-config/infrastructure/crypto/fiscal-crypto.service';

const ROW_ID = 'default';

/** Non-secret view for Platform Admin — structurally has no key field. */
export interface PlatformEmailSettingsStatus {
  enabled: boolean;
  provider: 'RESEND';
  apiKeyConfigured: boolean;
  apiKeyLast4: string | null;
  /** True when the key can be stored encrypted (FISCAL_MASTER_KEK present). */
  encryptionAvailable: boolean;
  /** True when RESEND_API_KEY is set in the server env (used if no key is saved). */
  envKeyPresent: boolean;
  fromName: string;
  noReplyEmail: string;
  supportEmail: string;
  lastTestAt: Date | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  updatedAt: Date | null;
}

/** Decrypted settings — in-process only, never on an HTTP response. */
export interface PlatformEmailSecrets {
  enabled: boolean;
  apiKey: string | null;
  fromName: string;
  noReplyEmail: string;
  supportEmail: string;
}

export interface UpsertPlatformEmailSettingsInput {
  enabled?: boolean;
  /** Omit/blank to keep the stored key. */
  apiKey?: string | null;
  /** true removes the stored key. */
  clearApiKey?: boolean;
  fromName?: string;
  noReplyEmail?: string;
  supportEmail?: string;
}

export const DEFAULT_EMAIL_IDENTITY = {
  fromName: 'ArtRestOS',
  noReplyEmail: 'no-reply@artrestos.am',
  supportEmail: 'support@artrestos.am',
} as const;

/**
 * EMAIL-1 — the platform's outbound email settings (singleton row). The Resend
 * API key is envelope-encrypted exactly like Paynet keys: a random DEK seals the
 * key, the DEK is wrapped by FISCAL_MASTER_KEK.
 */
@Injectable()
export class PlatformEmailSettingsStore {
  constructor(
    private readonly prisma: PrismaService,
    private readonly crypto: FiscalCryptoService,
  ) {}

  async getStatus(envKeyPresent: boolean): Promise<PlatformEmailSettingsStatus> {
    const row = await this.prisma.platformEmailSettings.findUnique({ where: { id: ROW_ID } });
    return {
      enabled: row?.enabled ?? false,
      provider: 'RESEND',
      apiKeyConfigured: Boolean(row?.apiKeyCipher),
      apiKeyLast4: row?.apiKeyLast4 ?? null,
      encryptionAvailable: this.crypto.isConfigured,
      envKeyPresent,
      fromName: row?.fromName ?? DEFAULT_EMAIL_IDENTITY.fromName,
      noReplyEmail: row?.noReplyEmail ?? DEFAULT_EMAIL_IDENTITY.noReplyEmail,
      supportEmail: row?.supportEmail ?? DEFAULT_EMAIL_IDENTITY.supportEmail,
      lastTestAt: row?.lastTestAt ?? null,
      lastTestOk: row?.lastTestOk ?? null,
      lastTestError: row?.lastTestError ?? null,
      updatedAt: row?.updatedAt ?? null,
    };
  }

  async upsert(input: UpsertPlatformEmailSettingsInput): Promise<void> {
    const row = await this.prisma.platformEmailSettings.findUnique({ where: { id: ROW_ID } });
    const data: Record<string, unknown> = {};
    if (input.enabled !== undefined) data.enabled = input.enabled;
    if (input.fromName !== undefined) data.fromName = input.fromName.trim();
    if (input.noReplyEmail !== undefined)
      data.noReplyEmail = input.noReplyEmail.trim().toLowerCase();
    if (input.supportEmail !== undefined)
      data.supportEmail = input.supportEmail.trim().toLowerCase();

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

    if (row) {
      await this.prisma.platformEmailSettings.update({ where: { id: ROW_ID }, data });
    } else {
      await this.prisma.platformEmailSettings.create({ data: { id: ROW_ID, ...data } });
    }
  }

  async getSecrets(): Promise<PlatformEmailSecrets> {
    const row = await this.prisma.platformEmailSettings.findUnique({ where: { id: ROW_ID } });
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
      apiKey,
      fromName: row?.fromName ?? DEFAULT_EMAIL_IDENTITY.fromName,
      noReplyEmail: row?.noReplyEmail ?? DEFAULT_EMAIL_IDENTITY.noReplyEmail,
      supportEmail: row?.supportEmail ?? DEFAULT_EMAIL_IDENTITY.supportEmail,
    };
  }

  async recordTest(ok: boolean, error: string | null): Promise<void> {
    const data = {
      lastTestAt: new Date(),
      lastTestOk: ok,
      lastTestError: error?.slice(0, 500) ?? null,
    };
    await this.prisma.platformEmailSettings.upsert({
      where: { id: ROW_ID },
      create: { id: ROW_ID, ...data },
      update: data,
    });
  }
}
