import { ResendMailboxError } from '../../infrastructure/mail/resend-mailbox.client';
import {
  base64Bytes,
  composeBody,
  PlatformMailboxService,
  textToHtml,
} from './platform-mailbox.service';

function setup(
  opts: { apiKey?: string | null; addresses?: string[]; signature?: string | null } = {},
) {
  const resend = {
    listReceived: jest.fn(async () => ({
      object: 'list',
      has_more: true,
      data: [
        {
          id: 'r1',
          from: 'guest@x.am',
          to: ['support@artrestos.am'],
          created_at: '2026-12-05T10:00:00Z',
          subject: 'Hi',
          cc: [],
          bcc: [],
          reply_to: [],
          message_id: '<m1>',
          attachments: [
            {
              id: 'a1',
              filename: 'logo.png',
              content_type: 'image/png',
              content_id: 'logo',
              content_disposition: 'inline',
              size: 10,
            },
          ],
        },
        {
          id: 'r2',
          from: 'b@x.am',
          to: ['support@artrestos.am'],
          created_at: '2026-12-05T09:00:00Z',
          subject: null,
          cc: [],
          bcc: [],
          reply_to: [],
          message_id: null,
          attachments: [
            {
              id: 'a2',
              filename: 'menu.pdf',
              content_type: 'application/pdf',
              content_id: null,
              content_disposition: 'attachment',
              size: 10,
            },
          ],
        },
      ],
    })),
    getReceived: jest.fn(async () => ({
      id: 'r1',
      from: 'guest@x.am',
      to: ['support@artrestos.am'],
      created_at: 't',
      subject: 'Hi',
      cc: null,
      bcc: null,
      reply_to: null,
      message_id: '<m1>',
      html: '<p>Hi</p>',
      text: 'Hi',
      headers: { from: 'Guest <guest@x.am>' },
      attachments: [],
    })),
    listSent: jest.fn(),
    getSent: jest.fn(),
    listReceivedAttachments: jest.fn(),
    send: jest.fn(async () => ({ id: 's1' })),
  };
  const emailSettings = {
    getSecrets: jest.fn(async () => ({
      enabled: true,
      apiKey: opts.apiKey === undefined ? 're_key' : opts.apiKey,
      fromName: 'ArtRestOS',
      noReplyEmail: 'no-reply@artrestos.am',
      supportEmail: 'support@artrestos.am',
    })),
  };
  const store = {
    getSettings: jest.fn(async () => ({
      addresses: opts.addresses ?? [],
      signature: opts.signature ?? null,
    })),
    saveSettings: jest.fn(),
    readIds: jest.fn(async () => new Set(['r2'])),
    markRead: jest.fn(),
    markUnread: jest.fn(),
  };
  const config = { get: jest.fn(() => undefined) };
  const svc = new PlatformMailboxService(
    resend as never,
    emailSettings as never,
    store as never,
    config as never,
  );
  return { svc, resend, store };
}

describe('mailbox helpers', () => {
  it('turns text into safe HTML with links and line breaks', () => {
    expect(textToHtml('<b>Hi</b>\nsee https://artrestos.am.')).toBe(
      '&lt;b&gt;Hi&lt;/b&gt;<br>\nsee <a href="https://artrestos.am">https://artrestos.am</a>.',
    );
  });
  it('appends the signature after a "-- " line', () => {
    const b = composeBody('Hello\n\n', 'Vahan\nArtRestOS');
    expect(b.text).toBe('Hello\n\n-- \nVahan\nArtRestOS\n');
    expect(b.html).toContain('Vahan<br>\nArtRestOS');
  });
  it('measures base64 size', () => {
    expect(base64Bytes(Buffer.from('hello world').toString('base64'))).toBe(11);
  });
});

describe('PlatformMailboxService (MAILBOX-1)', () => {
  it('lists the inbox for the mailbox addresses (support by default) with read marks', async () => {
    const { svc, resend } = setup();
    const r = await svc.inbox({});
    expect(resend.listReceived).toHaveBeenCalledWith(
      're_key',
      expect.objectContaining({ to: ['support@artrestos.am'], limit: 30 }),
    );
    expect(r.hasMore).toBe(true);
    expect(r.messages.map((m) => [m.id, m.read, m.hasAttachments])).toEqual([
      ['r1', false, false], // inline image only
      ['r2', true, true],
    ]);
    expect(r.messages[1].subject).toBe('');
  });

  it('opening a message marks it read and keeps the display name', async () => {
    const { svc, store } = setup();
    const m = await svc.inboxMessage('r1', 'me');
    expect(store.markRead).toHaveBeenCalledWith('r1', 'me');
    expect(m.from).toBe('Guest <guest@x.am>');
  });

  it('sends from an allowed address with name, signature and reply threading', async () => {
    const { svc, resend } = setup({ addresses: ['info@artrestos.am'], signature: 'Team' });
    await svc.send({
      from: 'support@artrestos.am',
      to: ['guest@x.am'],
      subject: ' Re: Hi ',
      text: 'Thanks',
      inReplyTo: '<m1>',
      idempotencyKey: 'k1',
    });
    const [key, email, idem] = resend.send.mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
      string,
    ];
    expect(key).toBe('re_key');
    expect(idem).toBe('k1');
    expect(email.from).toBe('ArtRestOS <support@artrestos.am>');
    expect(email.subject).toBe('Re: Hi');
    expect(email.text).toBe('Thanks\n\n-- \nTeam\n');
    expect(email.headers).toEqual({ 'In-Reply-To': '<m1>', References: '<m1>' });
  });

  it('refuses unknown senders and oversized attachments', async () => {
    const { svc } = setup();
    await expect(
      svc.send({ from: 'ceo@gmail.com', to: ['a@b.am'], subject: 's', text: 't' }),
    ).rejects.toMatchObject({ response: { code: 'MAILBOX_FROM_NOT_ALLOWED' } });
    const big = Buffer.alloc(3_600_000).toString('base64');
    await expect(
      svc.send({
        from: 'support@artrestos.am',
        to: ['a@b.am'],
        subject: 's',
        text: 't',
        attachments: [{ filename: 'x.bin', content: big }],
      }),
    ).rejects.toMatchObject({ response: { code: 'MAILBOX_ATTACHMENTS_TOO_LARGE' } });
  });

  it('explains a missing key and a sending-only key', async () => {
    await expect(setup({ apiKey: null }).svc.inbox({})).rejects.toMatchObject({
      response: { code: 'MAILBOX_NOT_CONFIGURED' },
    });
    const { svc, resend } = setup();
    resend.listReceived.mockRejectedValueOnce(
      new ResendMailboxError(
        'This API key is restricted to only send emails',
        401,
        'restricted_api_key',
      ),
    );
    await expect(svc.inbox({})).rejects.toMatchObject({
      response: { code: 'MAILBOX_KEY_RESTRICTED' },
    });
    resend.listReceived.mockRejectedValueOnce(
      new ResendMailboxError('API key is invalid', 401, 'validation_error'),
    );
    await expect(svc.inbox({})).rejects.toMatchObject({
      response: { code: 'MAILBOX_KEY_INVALID' },
    });
  });
});
