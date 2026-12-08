import { MailerService, maskEmail } from './mailer.service';

const email = { subject: 'S', html: '<p>h</p>', text: 'see https://artrestos.am/x' };

function make(opts: {
  saved?: string | null;
  enabled?: boolean;
  env?: string;
  root?: string;
  web?: string;
}) {
  const settings = {
    getSecrets: jest.fn(async () => ({
      enabled: opts.enabled ?? true,
      apiKey: opts.saved ?? null,
      fromName: 'ArtRestOS',
      noReplyEmail: 'no-reply@artrestos.am',
      supportEmail: 'support@artrestos.am',
    })),
  };
  const resend = { send: jest.fn(async (_key: string, _email: unknown) => ({ id: 'em_1' })) };
  const cfg: Record<string, unknown> = {
    RESEND_API_KEY: opts.env,
    PLATFORM_ROOT_DOMAIN: opts.root ?? 'artrestos.am',
    PUBLIC_WEBSITE_URL: opts.web,
  };
  const config = { get: (k: string) => cfg[k] };
  return { mailer: new MailerService(settings as never, resend as never, config as never), resend };
}

describe('EMAIL-1 MailerService', () => {
  it('sends from no-reply with support as reply-to using the saved key', async () => {
    const { mailer, resend } = make({ saved: 're_saved_key_1234' });
    expect(await mailer.send({ to: 'a@b.am', email })).toEqual({ delivered: true, id: 'em_1' });
    expect(resend.send).toHaveBeenCalledWith('re_saved_key_1234', {
      from: 'ArtRestOS <no-reply@artrestos.am>',
      to: ['a@b.am'],
      subject: 'S',
      html: '<p>h</p>',
      text: email.text,
      replyTo: 'support@artrestos.am',
      idempotencyKey: undefined,
    });
  });

  it('uses the support identity without a redundant reply-to', async () => {
    const { mailer, resend } = make({ saved: 're_saved_key_1234' });
    await mailer.send({ to: 'a@b.am', email, from: 'support' });
    expect(resend.send.mock.calls[0][1]).toMatchObject({
      from: 'ArtRestOS <support@artrestos.am>',
      replyTo: undefined,
    });
  });

  it('falls back to RESEND_API_KEY, else logs and reports NOT_CONFIGURED', async () => {
    const a = make({ env: 're_env_key_123456' });
    expect((await a.mailer.send({ to: 'a@b.am', email })).delivered).toBe(true);
    expect(a.resend.send.mock.calls[0][0]).toBe('re_env_key_123456');
    const b = make({});
    expect(await b.mailer.send({ to: 'a@b.am', email })).toEqual({
      delivered: false,
      reason: 'NOT_CONFIGURED',
    });
    expect(b.resend.send).not.toHaveBeenCalled();
  });

  it('respects the off switch unless forced (test email)', async () => {
    const { mailer, resend } = make({ saved: 're_saved_key_1234', enabled: false });
    expect(await mailer.send({ to: 'a@b.am', email })).toEqual({
      delivered: false,
      reason: 'DISABLED',
    });
    expect((await mailer.send({ to: 'a@b.am', email }, { force: true })).delivered).toBe(true);
    expect(resend.send).toHaveBeenCalledTimes(1);
  });

  it('derives the website URL', () => {
    expect(make({}).mailer.websiteUrl()).toBe('https://artrestos.am');
    expect(make({ root: 'localhost' }).mailer.websiteUrl()).toBe('http://localhost');
    expect(make({ web: 'https://www.x.am/' }).mailer.websiteUrl()).toBe('https://www.x.am');
    expect(maskEmail('support@artrestos.am')).toBe('su***@artrestos.am');
    expect(make({}).mailer.platformAdminUrl()).toBe('https://platform.artrestos.am');
    expect(make({}).mailer.restaurantAdminUrl('ararat')).toBe('https://ararat.artrestos.am/admin');
    expect(make({ root: 'localhost' }).mailer.restaurantAdminUrl('demo')).toBe(
      'http://demo.localhost/admin',
    );
  });
});
