import { FiscalCryptoService } from '../../fiscal-config/infrastructure/crypto/fiscal-crypto.service';
import { PlatformEmailSettingsStore } from './platform-email-settings.store';

function fakePrisma() {
  let row: Record<string, unknown> | null = null;
  return {
    get row() {
      return row;
    },
    platformEmailSettings: {
      findUnique: jest.fn(async () => row),
      create: jest.fn(async ({ data }) => {
        row = {
          enabled: false,
          fromName: 'ArtRestOS',
          noReplyEmail: 'no-reply@artrestos.am',
          supportEmail: 'support@artrestos.am',
          ...data,
          updatedAt: new Date(),
        };
      }),
      update: jest.fn(async ({ data }) => {
        row = { ...row, ...data, updatedAt: new Date() };
      }),
      upsert: jest.fn(async ({ create, update }) => {
        row = row ? { ...row, ...update } : { ...create };
      }),
    },
  };
}

const crypto = (kek?: string) => new FiscalCryptoService({ get: () => kek } as never);
const KEK = 'a'.repeat(64);

describe('EMAIL-1 PlatformEmailSettingsStore', () => {
  it('stores the key encrypted and decrypts it back; status never exposes it', async () => {
    const prisma = fakePrisma();
    const store = new PlatformEmailSettingsStore(prisma as never, crypto(KEK));
    await store.upsert({ enabled: true, apiKey: 're_live_SECRET_9876' });
    const raw = JSON.stringify(prisma.row);
    expect(raw).not.toContain('re_live_SECRET_9876');
    const status = await store.getStatus(false);
    expect(status).toMatchObject({
      enabled: true,
      apiKeyConfigured: true,
      apiKeyLast4: '9876',
      encryptionAvailable: true,
    });
    expect(JSON.stringify(status)).not.toContain('SECRET');
    expect((await store.getSecrets()).apiKey).toBe('re_live_SECRET_9876');
  });

  it('keeps the key on a blank update and clears it on request', async () => {
    const prisma = fakePrisma();
    const store = new PlatformEmailSettingsStore(prisma as never, crypto(KEK));
    await store.upsert({ apiKey: 're_key_abcdefgh' });
    await store.upsert({ apiKey: '', fromName: 'ArtRestOS Team' });
    expect((await store.getSecrets()).apiKey).toBe('re_key_abcdefgh');
    expect((await store.getStatus(false)).fromName).toBe('ArtRestOS Team');
    await store.upsert({ clearApiKey: true });
    expect((await store.getSecrets()).apiKey).toBeNull();
    expect((await store.getStatus(false)).apiKeyConfigured).toBe(false);
  });

  it('cannot save a key without FISCAL_MASTER_KEK', async () => {
    const store = new PlatformEmailSettingsStore(fakePrisma() as never, crypto(undefined));
    await expect(store.upsert({ apiKey: 're_key_abcdefgh' })).rejects.toThrow(/FISCAL_MASTER_KEK/);
    expect((await store.getStatus(true)).encryptionAvailable).toBe(false);
  });
});
