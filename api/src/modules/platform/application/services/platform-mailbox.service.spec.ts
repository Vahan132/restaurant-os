import { Email } from '../../../identity/domain/value-objects/email';
import { ResendMailboxError } from '../../infrastructure/mail/resend-mailbox.client';
import {
  bareAddress,
  base64Bytes,
  composeBody,
  PlatformMailboxService,
  textToHtml,
} from './platform-mailbox.service';

const received = (id: string, to: string[], extra: Record<string, unknown> = {}) => ({
  id,
  from: 'guest@x.am',
  to,
  created_at: '2026-12-05T10:00:00Z',
  subject: `subject ${id}`,
  cc: [],
  bcc: [],
  reply_to: [],
  message_id: `<${id}>`,
  attachments: [],
  ...extra,
});

const sentMail = (id: string, from: string) => ({
  id,
  from,
  to: ['guest@x.am'],
  created_at: '2026-12-05T10:00:00Z',
  subject: `sent ${id}`,
  cc: null,
  bcc: null,
  reply_to: null,
  last_event: 'delivered',
});

/** Viewer "anna" (login anna@artrestos.am) with shared support@ assigned. */
function setup(opts: { apiKey?: string | null; extra?: string[]; signature?: string | null } = {}) {
  const resend = {
    listReceived: jest.fn(async () => ({
      object: 'list',
      has_more: true,
      data: [
        received('r1', ['anna@artrestos.am'], {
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
        }),
        received('r2', ['Support@ArtRestOS.am'], {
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
        }),
        // Should never be returned by the `to` filter — and is dropped if it is.
        received('r3', ['gor@artrestos.am']),
      ],
    })),
    getReceived: jest.fn(async (_k: string, id: string) => ({
      ...received(id, id === 'gor-mail' ? ['gor@artrestos.am'] : ['anna@artrestos.am']),
      html: '<p>Hi</p>',
      text: 'Hi',
      headers: { from: 'Guest <guest@x.am>' },
    })),
    listSent: jest.fn(),
    getSent: jest.fn(async (_k: string, id: string) => ({
      ...sentMail(
        id,
        id === 'gor-sent' ? 'ArtRestOS <gor@artrestos.am>' : 'ArtRestOS <anna@artrestos.am>',
      ),
      html: '<p>x</p>',
      text: 'x',
    })),
    listReceivedAttachments: jest.fn(async () => ({
      object: 'list',
      has_more: false,
      data: [
        {
          id: 'a2',
          filename: 'menu.pdf',
          content_type: 'application/pdf',
          content_id: null,
          content_disposition: 'attachment',
          size: 10,
          download_url: 'https://cdn/x',
        },
      ],
    })),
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
    getProfile: jest.fn(async () => ({
      extraAddresses: opts.extra ?? ['support@artrestos.am'],
      signature: opts.signature ?? null,
    })),
    saveProfile: jest.fn(),
    readIds: jest.fn(async () => new Set(['r2'])),
    markRead: jest.fn(),
    markUnread: jest.fn(),
  };
  const users = {
    findById: jest.fn(async () => ({ id: 'anna', email: Email.create('anna@artrestos.am') })),
  };
  const config = { get: jest.fn(() => undefined) };
  const svc = new PlatformMailboxService(
    resend as never,
    emailSettings as never,
    store as never,
    users as never,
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
  it('measures base64 size and normalizes addresses', () => {
    expect(base64Bytes(Buffer.from('hello world').toString('base64'))).toBe(11);
    expect(bareAddress('Anna <Anna@X.am>')).toBe('anna@x.am');
  });
});

describe('PlatformMailboxService — per-person mailbox (MAILBOX-2)', () => {
  it("settings: the viewer's login first, then their shared addresses", async () => {
    const { svc } = setup();
    const s = await svc.settings('anna');
    expect(s.addresses).toEqual(['anna@artrestos.am', 'support@artrestos.am']);
    expect(s.personalAddress).toBe('anna@artrestos.am');
    expect(s.sharedAddresses).toEqual(['support@artrestos.am']);
    expect(s.fromChoices).toEqual(s.addresses);
  });

  it('inbox asks Resend only for the viewer’s addresses and drops anything else', async () => {
    const { svc, resend, store } = setup();
    const r = await svc.inbox('anna', {});
    expect(resend.listReceived).toHaveBeenCalledWith(
      're_key',
      expect.objectContaining({ to: ['anna@artrestos.am', 'support@artrestos.am'], limit: 30 }),
    );
    expect(r.messages.map((m) => [m.id, m.read, m.hasAttachments])).toEqual([
      ['r1', false, false],
      ['r2', true, true],
    ]);
    expect(store.readIds).toHaveBeenCalledWith('anna', ['r1', 'r2']);
    expect(r.nextCursor).toBe('r3');
  });

  it('without shared addresses the inbox is the login email only', async () => {
    const { svc, resend } = setup({ extra: [] });
    await svc.inbox('anna', {});
    expect(resend.listReceived).toHaveBeenCalledWith(
      're_key',
      expect.objectContaining({ to: ['anna@artrestos.am'] }),
    );
    await expect(svc.inbox('anna', { address: 'gor@artrestos.am' })).rejects.toMatchObject({
      response: { code: 'MAILBOX_ADDRESS_NOT_YOURS' },
    });
  });

  it("someone else's message, attachment or sent mail looks like it doesn't exist", async () => {
    const { svc, store } = setup();
    await expect(svc.inboxMessage('gor-mail', 'anna')).rejects.toMatchObject({
      response: { code: 'MAILBOX_MESSAGE_NOT_FOUND' },
    });
    expect(store.markRead).not.toHaveBeenCalled();
    await expect(svc.attachmentUrl('gor-mail', 'a2', 'anna')).rejects.toMatchObject({
      response: { code: 'MAILBOX_MESSAGE_NOT_FOUND' },
    });
    await expect(svc.sentMessage('gor-sent', 'anna')).rejects.toMatchObject({
      response: { code: 'MAILBOX_MESSAGE_NOT_FOUND' },
    });
    // Own ones open fine.
    await expect(svc.inboxMessage('r9', 'anna')).resolves.toMatchObject({
      from: 'Guest <guest@x.am>',
    });
    await expect(svc.attachmentUrl('r9', 'a2', 'anna')).resolves.toEqual({
      url: 'https://cdn/x',
      expiresAt: null,
    });
    await expect(svc.sentMessage('own', 'anna')).resolves.toMatchObject({ id: 'own' });
  });

  it('read marks are per person', async () => {
    const { svc, store } = setup();
    await svc.inboxMessage('r9', 'anna');
    expect(store.markRead).toHaveBeenCalledWith('r9', 'anna');
    await svc.setRead('r9', 'unread', 'anna');
    expect(store.markUnread).toHaveBeenCalledWith('r9', 'anna');
  });

  it('sent shows only mail from the viewer’s addresses, scanning pages and returning a cursor', async () => {
    jest.useFakeTimers();
    const { svc, resend } = setup({ extra: [] });
    resend.listSent
      .mockResolvedValueOnce({
        object: 'list',
        has_more: true,
        data: [
          sentMail('s1', 'ArtRestOS <no-reply@artrestos.am>'),
          sentMail('s2', 'ArtRestOS <anna@artrestos.am>'),
        ],
      })
      .mockResolvedValueOnce({
        object: 'list',
        has_more: false,
        data: [sentMail('s3', 'ArtRestOS <gor@artrestos.am>'), sentMail('s4', 'anna@artrestos.am')],
      });
    const p = svc.sent('anna', { limit: 30 });
    await jest.runAllTimersAsync();
    const r = await p;
    jest.useRealTimers();
    expect(r.messages.map((m) => m.id)).toEqual(['s2', 's4']);
    expect(r.hasMore).toBe(false);
    expect(r.nextCursor).toBeNull();
    expect(resend.listSent).toHaveBeenNthCalledWith(2, 're_key', { limit: 100, after: 's2' });
  });

  it('sent stops mid-page at the limit and resumes right after the last shown message', async () => {
    const { svc, resend } = setup({ extra: [] });
    resend.listSent.mockResolvedValueOnce({
      object: 'list',
      has_more: true,
      data: [
        sentMail('s1', 'anna@artrestos.am'),
        sentMail('s2', 'anna@artrestos.am'),
        sentMail('s3', 'anna@artrestos.am'),
      ],
    });
    const r = await svc.sent('anna', { limit: 2 });
    expect(r.messages.map((m) => m.id)).toEqual(['s1', 's2']);
    expect(r).toMatchObject({ hasMore: true, nextCursor: 's2' });
  });

  it('sends only from the viewer’s addresses, with their own signature', async () => {
    const { svc, resend } = setup({ signature: 'Anna' });
    await expect(
      svc.send('anna', { from: 'gor@artrestos.am', to: ['a@b.am'], subject: 's', text: 't' }),
    ).rejects.toMatchObject({ response: { code: 'MAILBOX_FROM_NOT_ALLOWED' } });
    await svc.send('anna', {
      from: 'support@artrestos.am',
      to: ['guest@x.am'],
      subject: ' Re: Hi ',
      text: 'Thanks',
      inReplyTo: '<m1>',
      idempotencyKey: 'k1',
    });
    const [, email, idem] = resend.send.mock.calls[0] as unknown as [
      string,
      Record<string, unknown>,
      string,
    ];
    expect(idem).toBe('k1');
    expect(email.from).toBe('ArtRestOS <support@artrestos.am>');
    expect(email.subject).toBe('Re: Hi');
    expect(email.text).toBe('Thanks\n\n-- \nAnna\n');
    expect(email.headers).toEqual({ 'In-Reply-To': '<m1>', References: '<m1>' });
  });

  it('refuses oversized attachments and explains key problems', async () => {
    const { svc, resend } = setup();
    const big = Buffer.alloc(3_600_000).toString('base64');
    await expect(
      svc.send('anna', {
        from: 'anna@artrestos.am',
        to: ['a@b.am'],
        subject: 's',
        text: 't',
        attachments: [{ filename: 'x.bin', content: big }],
      }),
    ).rejects.toMatchObject({ response: { code: 'MAILBOX_ATTACHMENTS_TOO_LARGE' } });
    await expect(setup({ apiKey: null }).svc.inbox('anna', {})).rejects.toMatchObject({
      response: { code: 'MAILBOX_NOT_CONFIGURED' },
    });
    resend.listReceived.mockRejectedValueOnce(
      new ResendMailboxError(
        'This API key is restricted to only send emails',
        401,
        'restricted_api_key',
      ),
    );
    await expect(svc.inbox('anna', {})).rejects.toMatchObject({
      response: { code: 'MAILBOX_KEY_RESTRICTED' },
    });
  });
});
