import { createHash } from 'node:crypto';
import {
  EmailVerificationRecord,
  EmailVerificationRepository,
} from '../ports/email-verification.repository';
import { EmailService } from '../ports/email.service';
import { ResendVerificationUseCase } from './resend-verification.usecase';
import { SendEmailVerificationUseCase, localeSegment } from './send-email-verification.usecase';
import { VerifyEmailUseCase } from './verify-email.usecase';

class MemRepo implements EmailVerificationRepository {
  rows = new Map<string, EmailVerificationRecord>();
  async upsertPending(i: { id: string; userId: string; tokenHash: string; expiresAt: Date }) {
    this.rows.set(i.userId, { ...i, verifiedAt: null, lastSentAt: new Date() });
  }
  async findByHash(h: string) {
    return [...this.rows.values()].find((r) => r.tokenHash === h) ?? null;
  }
  async findByUserId(u: string) {
    return this.rows.get(u) ?? null;
  }
  async isPending(u: string) {
    const r = this.rows.get(u);
    return !!r && !r.verifiedAt;
  }
  async markVerified(u: string) {
    const r = this.rows.get(u);
    if (r && !r.verifiedAt) {
      r.verifiedAt = new Date();
      return true;
    }
    return false;
  }
}

const user = {
  id: 'u1',
  organizationId: 'o1',
  email: { value: 'owner@cafe.am' },
  fullName: 'Owner',
  restaurantId: 'r1',
  isDeleted: () => false,
};

function setup() {
  const repo = new MemRepo();
  const sent: { link: string; locale?: string | null }[] = [];
  const email: EmailService = {
    websiteUrl: () => 'https://artrestos.am',
    sendPasswordReset: jest.fn(),
    sendEmailVerification: jest.fn(async (i) => {
      sent.push({ link: i.link, locale: i.locale });
    }),
  };
  const users = {
    findByIdGlobal: jest.fn(async (id: string) => (id === 'u1' ? user : null)),
    findByEmailGlobalUnique: jest.fn(async (e: string) => (e === 'owner@cafe.am' ? user : null)),
  };
  let n = 0;
  const send = new SendEmailVerificationUseCase(repo, email, { generate: () => `id${++n}` });
  const published: { eventName: string; organizationId: string }[] = [];
  const events = {
    publish: jest.fn(async (e: { eventName: string; organizationId: string }) => {
      published.push(e);
    }),
  };
  const verify = new VerifyEmailUseCase(repo, users as never, events as never);
  const resend = new ResendVerificationUseCase(
    users as never,
    repo,
    { nameOf: async () => 'Cafe' },
    send,
  );
  return { repo, sent, send, verify, resend, published };
}

const tokenOf = (link: string) => new URL(link).searchParams.get('token') as string;

describe('SIGNUP-VERIFY-1', () => {
  it('sends a locale-prefixed link and stores only the token hash', async () => {
    const { repo, sent, send } = setup();
    await send.execute({
      userId: 'u1',
      email: 'owner@cafe.am',
      name: 'Owner',
      restaurantName: 'Cafe',
      locale: 'ru',
    });
    expect(sent[0].link).toMatch(/^https:\/\/artrestos\.am\/ru\/verify-email\?token=[0-9a-f]{64}$/);
    const row = repo.rows.get('u1')!;
    expect(row.tokenHash).toBe(createHash('sha256').update(tokenOf(sent[0].link)).digest('hex'));
    expect(await repo.isPending('u1')).toBe(true);
  });

  it('verifies once, then reports alreadyVerified; both turn the account on (idempotent)', async () => {
    const { repo, sent, send, verify, published } = setup();
    await send.execute({ userId: 'u1', email: 'owner@cafe.am', name: 'O', restaurantName: 'C' });
    const token = tokenOf(sent[0].link);
    expect(await verify.execute({ token })).toEqual({
      email: 'owner@cafe.am',
      alreadyVerified: false,
    });
    expect(await repo.isPending('u1')).toBe(false);
    expect(await verify.execute({ token })).toEqual({
      email: 'owner@cafe.am',
      alreadyVerified: true,
    });
    expect(published.map((e) => [e.eventName, e.organizationId])).toEqual([
      ['identity.user.email_verified', 'o1'],
      ['identity.user.email_verified', 'o1'],
    ]);
  });

  it('rejects unknown and expired tokens without turning anything on', async () => {
    const { repo, sent, send, verify, published } = setup();
    await expect(verify.execute({ token: 'nope-nope-nope' })).rejects.toMatchObject({
      response: { code: 'INVALID_VERIFICATION_TOKEN' },
    });
    await send.execute({ userId: 'u1', email: 'owner@cafe.am', name: 'O', restaurantName: 'C' });
    repo.rows.get('u1')!.expiresAt = new Date(Date.now() - 1000);
    await expect(verify.execute({ token: tokenOf(sent[0].link) })).rejects.toMatchObject({
      response: { code: 'INVALID_VERIFICATION_TOKEN' },
    });
    expect(published).toHaveLength(0);
  });

  it('resend: replaces the token after the cooldown, silent for unknown emails', async () => {
    const { repo, sent, send, resend } = setup();
    await send.execute({ userId: 'u1', email: 'owner@cafe.am', name: 'O', restaurantName: 'C' });
    await resend.execute({ email: 'owner@cafe.am' }); // within cooldown → skipped
    expect(sent).toHaveLength(1);
    repo.rows.get('u1')!.lastSentAt = new Date(Date.now() - 120_000);
    await resend.execute({ email: 'OWNER@cafe.am', locale: 'hy' });
    expect(sent).toHaveLength(2);
    expect(sent[1].link).toContain('/hy/verify-email');
    expect(tokenOf(sent[0].link)).not.toBe(tokenOf(sent[1].link));
    await resend.execute({ email: 'nobody@x.am' });
    expect(sent).toHaveLength(2);
  });

  it('resend does nothing once verified', async () => {
    const { repo, sent, send, resend } = setup();
    await send.execute({ userId: 'u1', email: 'owner@cafe.am', name: 'O', restaurantName: 'C' });
    await repo.markVerified('u1');
    repo.rows.get('u1')!.lastSentAt = new Date(0);
    await resend.execute({ email: 'owner@cafe.am' });
    expect(sent).toHaveLength(1);
  });

  it('localeSegment falls back to en', () => {
    expect(localeSegment('hy')).toBe('hy');
    expect(localeSegment(undefined)).toBe('en');
    expect(localeSegment('fr')).toBe('en');
  });
});
