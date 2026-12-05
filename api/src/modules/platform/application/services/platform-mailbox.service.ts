import {
  BadGatewayException,
  BadRequestException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../../../../shared/infrastructure/config/env.schema';
import { PlatformEmailSettingsStore } from '../../../notifications/infrastructure/platform-email-settings.store';
import { PlatformMailboxStore } from '../../infrastructure/mail/platform-mailbox.store';
import {
  ResendAttachmentMeta,
  ResendMailboxClient,
  ResendMailboxError,
} from '../../infrastructure/mail/resend-mailbox.client';
import {
  MailAttachmentView,
  MailboxListQuery,
  MailboxSettingsResponse,
  MailListView,
  MailMessageView,
  SendMailDto,
  UpdateMailboxSettingsDto,
} from '../dto/mailbox.dto';

/** Base64 of all attachments together, before the 5 MB JSON body limit. */
const MAX_ATTACHMENT_BYTES = 3_500_000;
const DEFAULT_LIMIT = 30;

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Plain text → simple, safe HTML: escaped, links clickable, line breaks kept. */
export function textToHtml(text: string): string {
  const linked = escapeHtml(text).replace(
    /\bhttps?:\/\/[^\s<]+[^\s<.,;:!?)]/g,
    (url) => `<a href="${url}">${url}</a>`,
  );
  return linked.replace(/\r?\n/g, '<br>\n');
}

/** Body + signature (separated by the usual "-- " line) as text and HTML. */
export function composeBody(
  text: string,
  signature: string | null,
): { text: string; html: string } {
  const sig = signature?.trim();
  const fullText = sig ? `${text.replace(/\s+$/, '')}\n\n-- \n${sig}\n` : text;
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#111">` +
    textToHtml(text.replace(/\s+$/, '')) +
    (sig ? `<br><br><div style="color:#555">-- <br>${textToHtml(sig)}</div>` : '') +
    `</div>`;
  return { text: fullText, html };
}

/** Decoded size of a base64 string. */
export function base64Bytes(b64: string): number {
  const clean = b64.replace(/\s/g, '');
  const pad = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  return Math.floor((clean.length * 3) / 4) - pad;
}

/**
 * MAILBOX-1 — Platform Admin → Mailbox. A thin view over Resend: received mail
 * (Resend Receiving), sent mail (every email sent with the key, automated ones
 * included) and sending from the configured mailbox addresses. Nothing but read
 * marks and mailbox settings is stored here.
 */
@Injectable()
export class PlatformMailboxService {
  constructor(
    private readonly resend: ResendMailboxClient,
    private readonly emailSettings: PlatformEmailSettingsStore,
    private readonly store: PlatformMailboxStore,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /* ───────────────────────────── settings ───────────────────────────── */

  async settings(): Promise<MailboxSettingsResponse> {
    const [secrets, mailbox] = await Promise.all([
      this.emailSettings.getSecrets(),
      this.store.getSettings(),
    ]);
    const addresses = mailbox.addresses.length ? mailbox.addresses : [secrets.supportEmail];
    return {
      addresses,
      signature: mailbox.signature,
      fromName: secrets.fromName,
      fromChoices: [...new Set([...addresses, secrets.supportEmail])],
      keyConfigured: Boolean(secrets.apiKey ?? this.envKey()),
    };
  }

  async updateSettings(dto: UpdateMailboxSettingsDto): Promise<MailboxSettingsResponse> {
    await this.store.saveSettings({
      addresses: dto.addresses ? [...new Set(dto.addresses)] : undefined,
      signature: dto.signature === undefined ? undefined : dto.signature?.trim() || null,
    });
    return this.settings();
  }

  /* ───────────────────────────── inbox ──────────────────────────────── */

  async inbox(q: MailboxListQuery): Promise<MailListView> {
    const key = await this.key();
    const { addresses } = await this.settings();
    const to = q.address ? [q.address] : addresses;
    const list = await this.wrap(() =>
      this.resend.listReceived(key, {
        limit: q.limit ?? DEFAULT_LIMIT,
        after: q.after,
        before: q.before,
        to,
      }),
    );
    const read = await this.store.readIds(list.data.map((m) => m.id));
    return {
      hasMore: list.has_more,
      messages: list.data.map((m) => ({
        id: m.id,
        from: m.from,
        to: m.to ?? [],
        subject: m.subject ?? '',
        createdAt: m.created_at,
        hasAttachments: (m.attachments ?? []).some((a) => !isInline(a)),
        read: read.has(m.id),
        status: null,
      })),
    };
  }

  async inboxMessage(id: string, viewerId: string): Promise<MailMessageView> {
    const key = await this.key();
    const m = await this.wrap(() => this.resend.getReceived(key, id));
    await this.store.markRead(m.id, viewerId);
    const attachments = (m.attachments ?? []).map(toAttachment);
    return {
      id: m.id,
      // headers.from keeps the display name ("Anna <anna@x.am>"); `from` is the bare address.
      from: m.headers?.from ?? m.from,
      to: m.to ?? [],
      cc: m.cc ?? [],
      replyTo: m.reply_to ?? [],
      subject: m.subject ?? '',
      createdAt: m.created_at,
      messageId: m.message_id ?? null,
      html: m.html,
      text: m.text,
      attachments,
      hasAttachments: attachments.some((a) => !a.inline),
      read: true,
      status: null,
    };
  }

  async setRead(id: string, state: 'read' | 'unread', viewerId: string): Promise<{ ok: true }> {
    if (state === 'read') await this.store.markRead(id, viewerId);
    else await this.store.markUnread(id);
    return { ok: true };
  }

  /** A short-lived signed download link for one received attachment. */
  async attachmentUrl(
    emailId: string,
    attachmentId: string,
  ): Promise<{ url: string; expiresAt: string | null }> {
    const key = await this.key();
    const list = await this.wrap(() => this.resend.listReceivedAttachments(key, emailId));
    const a = list.data.find((x) => x.id === attachmentId);
    if (!a?.download_url) {
      throw new NotFoundException({
        code: 'MAILBOX_ATTACHMENT_NOT_FOUND',
        message: 'Attachment not found.',
      });
    }
    return { url: a.download_url, expiresAt: a.expires_at ?? null };
  }

  /* ───────────────────────────── sent ───────────────────────────────── */

  async sent(q: MailboxListQuery): Promise<MailListView> {
    const key = await this.key();
    const list = await this.wrap(() =>
      this.resend.listSent(key, {
        limit: q.limit ?? DEFAULT_LIMIT,
        after: q.after,
        before: q.before,
      }),
    );
    return {
      hasMore: list.has_more,
      messages: list.data.map((m) => ({
        id: m.id,
        from: m.from,
        to: m.to ?? [],
        subject: m.subject ?? '',
        createdAt: m.created_at,
        hasAttachments: false,
        read: true,
        status: m.last_event ?? null,
      })),
    };
  }

  async sentMessage(id: string): Promise<MailMessageView> {
    const key = await this.key();
    const m = await this.wrap(() => this.resend.getSent(key, id));
    return {
      id: m.id,
      from: m.from,
      to: m.to ?? [],
      cc: m.cc ?? [],
      replyTo: m.reply_to ?? [],
      subject: m.subject ?? '',
      createdAt: m.created_at,
      messageId: m.message_id ?? null,
      html: m.html,
      text: m.text,
      attachments: [],
      hasAttachments: false,
      read: true,
      status: m.last_event ?? null,
    };
  }

  /* ───────────────────────────── send ───────────────────────────────── */

  async send(dto: SendMailDto): Promise<{ id: string }> {
    const key = await this.key();
    const settings = await this.settings();
    if (!settings.fromChoices.includes(dto.from)) {
      throw new BadRequestException({
        code: 'MAILBOX_FROM_NOT_ALLOWED',
        message: `Send from one of the mailbox addresses: ${settings.fromChoices.join(', ')}.`,
      });
    }
    const attachments = dto.attachments ?? [];
    const total = attachments.reduce((n, a) => n + base64Bytes(a.content), 0);
    if (total > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException({
        code: 'MAILBOX_ATTACHMENTS_TOO_LARGE',
        message: 'Attachments can be at most 3.5 MB in total.',
      });
    }

    const body = composeBody(dto.text, settings.signature);
    const headers: Record<string, string> = {};
    if (dto.inReplyTo) {
      headers['In-Reply-To'] = dto.inReplyTo;
      headers['References'] = dto.inReplyTo;
    }
    return this.wrap(() =>
      this.resend.send(
        key,
        {
          from: settings.fromName ? `${settings.fromName} <${dto.from}>` : dto.from,
          to: dto.to,
          ...(dto.cc?.length ? { cc: dto.cc } : {}),
          ...(dto.bcc?.length ? { bcc: dto.bcc } : {}),
          subject: dto.subject.trim(),
          text: body.text,
          html: body.html,
          ...(Object.keys(headers).length ? { headers } : {}),
          ...(attachments.length
            ? {
                attachments: attachments.map((a) => ({
                  filename: a.filename,
                  content: a.content.replace(/\s/g, ''),
                  ...(a.contentType ? { content_type: a.contentType } : {}),
                })),
              }
            : {}),
        },
        dto.idempotencyKey,
      ),
    );
  }

  /* ──────────────────────────── helpers ─────────────────────────────── */

  private envKey(): string | undefined {
    return (this.config.get('RESEND_API_KEY', { infer: true }) as string | undefined) || undefined;
  }

  private async key(): Promise<string> {
    const key = (await this.emailSettings.getSecrets()).apiKey ?? this.envKey();
    if (!key) {
      throw new BadRequestException({
        code: 'MAILBOX_NOT_CONFIGURED',
        message: 'Add a Resend API key in Platform Admin → Email first.',
      });
    }
    return key;
  }

  /** Turns Resend failures into clear Platform Admin errors. */
  private async wrap<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (!(err instanceof ResendMailboxError)) throw err;
      const restricted =
        err.code === 'restricted_api_key' || /restricted|only send/i.test(err.message);
      if (restricted || err.status === 403) {
        throw new BadRequestException({
          code: 'MAILBOX_KEY_RESTRICTED',
          message:
            'Your Resend API key can only send. To read mail here, create a key with Full access in Resend → API Keys and save it in Platform Admin → Email.',
        });
      }
      if (err.status === 401) {
        throw new BadRequestException({
          code: 'MAILBOX_KEY_INVALID',
          message: `Resend rejected the API key (${err.message}). Check it in Platform Admin → Email.`,
        });
      }
      if (err.status === 404) {
        throw new NotFoundException({
          code: 'MAILBOX_MESSAGE_NOT_FOUND',
          message: 'Message not found in Resend.',
        });
      }
      if (err.status === 422 || err.status === 400) {
        throw new BadRequestException({
          code: 'MAILBOX_REJECTED',
          message: `Resend: ${err.message}`,
        });
      }
      if (err.status === 429) {
        throw new HttpException(
          {
            code: 'MAILBOX_RATE_LIMITED',
            message: 'Resend is rate-limiting requests. Try again in a moment.',
          },
          429,
        );
      }
      throw new BadGatewayException({ code: 'MAILBOX_PROVIDER_ERROR', message: err.message });
    }
  }
}

function isInline(a: ResendAttachmentMeta): boolean {
  return a.content_disposition === 'inline' && Boolean(a.content_id);
}

function toAttachment(a: ResendAttachmentMeta): MailAttachmentView {
  return {
    id: a.id,
    filename: a.filename,
    contentType: a.content_type,
    size: a.size,
    inline: isInline(a),
  };
}
