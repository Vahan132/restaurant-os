import {
  Inject,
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
  PLATFORM_USER_REPOSITORY,
  PlatformUserRepository,
} from '../../domain/repositories/platform-user.repository';
import {
  ResendAttachmentMeta,
  ResendReceivedSummary,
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

/** "Anna <anna@x.am>" → "anna@x.am" (lower-case). */
export function bareAddress(value: string): string {
  const m = /<([^>]+)>/.exec(value);
  return (m?.[1] ?? value).trim().toLowerCase();
}

/** Sent-folder scan: Resend can't filter sent mail by sender, so we page through. */
const SCAN_PAGE = 100;
const MAX_SCAN_PAGES = 5;
/** Resend allows ~2 requests/second per team. */
const SCAN_PAUSE_MS = 550;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The addresses one platform admin may read and send from. */
export interface Mailbox {
  userId: string;
  /** login email first, then assigned shared addresses (lower-case, unique) */
  addresses: string[];
  signature: string | null;
}

/**
 * MAILBOX-1/2 — Platform Admin → Mailbox, a thin per-person view over Resend.
 * Everyone — super admins included — sees ONLY mail for their own login email
 * plus the shared addresses a super admin assigned to them (Team). Every list,
 * message, attachment and send is checked against those addresses on the
 * server, so a message id from someone else's mailbox can't be opened.
 */
@Injectable()
export class PlatformMailboxService {
  constructor(
    private readonly resend: ResendMailboxClient,
    private readonly emailSettings: PlatformEmailSettingsStore,
    private readonly store: PlatformMailboxStore,
    @Inject(PLATFORM_USER_REPOSITORY) private readonly users: PlatformUserRepository,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /** The viewer's mailbox: their login email + assigned shared addresses. */
  async mailboxOf(userId: string): Promise<Mailbox> {
    const [user, profile] = await Promise.all([
      this.users.findById(userId),
      this.store.getProfile(userId),
    ]);
    if (!user) {
      throw new NotFoundException({
        code: 'PLATFORM_USER_NOT_FOUND',
        message: 'Account not found.',
      });
    }
    const addresses = [
      ...new Set([user.email.value, ...profile.extraAddresses].map((a) => a.trim().toLowerCase())),
    ];
    return { userId, addresses, signature: profile.signature };
  }

  /* ───────────────────────────── settings ───────────────────────────── */

  async settings(viewerId: string): Promise<MailboxSettingsResponse> {
    const [secrets, box] = await Promise.all([
      this.emailSettings.getSecrets(),
      this.mailboxOf(viewerId),
    ]);
    return {
      addresses: box.addresses,
      personalAddress: box.addresses[0] ?? '',
      sharedAddresses: box.addresses.slice(1),
      signature: box.signature,
      fromName: secrets.fromName,
      fromChoices: box.addresses,
      keyConfigured: Boolean(secrets.apiKey ?? this.envKey()),
    };
  }

  /** Each admin edits only their own signature; shared addresses are set in Team. */
  async updateSettings(
    viewerId: string,
    dto: UpdateMailboxSettingsDto,
  ): Promise<MailboxSettingsResponse> {
    if (dto.signature !== undefined) {
      await this.store.saveProfile(viewerId, { signature: dto.signature?.trim() || null });
    }
    return this.settings(viewerId);
  }

  /* ───────────────────────────── inbox ──────────────────────────────── */

  async inbox(viewerId: string, q: MailboxListQuery): Promise<MailListView> {
    const [key, box] = await Promise.all([this.key(), this.mailboxOf(viewerId)]);
    if (q.address && !box.addresses.includes(q.address)) throw notYours();
    const to = q.address ? [q.address] : box.addresses;
    const list = await this.wrap(() =>
      this.resend.listReceived(key, { limit: q.limit ?? DEFAULT_LIMIT, after: q.after, to }),
    );
    // Belt and braces: never show a message that isn't addressed to this mailbox.
    const mine = list.data.filter((m) => addressedTo(m, box.addresses));
    const read = await this.store.readIds(
      viewerId,
      mine.map((m) => m.id),
    );
    const last = list.data[list.data.length - 1];
    return {
      hasMore: list.has_more,
      nextCursor: list.has_more && last ? last.id : null,
      messages: mine.map((m) => ({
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
    const [key, box] = await Promise.all([this.key(), this.mailboxOf(viewerId)]);
    const m = await this.wrap(() => this.resend.getReceived(key, id));
    if (!addressedTo(m, box.addresses)) throw notFound();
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
    // Read marks are per person, so they never reveal anything about other mailboxes.
    if (state === 'read') await this.store.markRead(id, viewerId);
    else await this.store.markUnread(id, viewerId);
    return { ok: true };
  }

  /** A short-lived signed download link for one received attachment (own mail only). */
  async attachmentUrl(
    emailId: string,
    attachmentId: string,
    viewerId: string,
  ): Promise<{ url: string; expiresAt: string | null }> {
    const [key, box] = await Promise.all([this.key(), this.mailboxOf(viewerId)]);
    const m = await this.wrap(() => this.resend.getReceived(key, emailId));
    if (!addressedTo(m, box.addresses)) throw notFound();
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

  /**
   * Mail sent FROM this mailbox. Resend's list can't filter by sender, so this
   * scans up to MAX_SCAN_PAGES × 100 recent emails per call and returns a cursor
   * where the scan stopped; "Older" continues from there.
   */
  async sent(viewerId: string, q: MailboxListQuery): Promise<MailListView> {
    const [key, box] = await Promise.all([this.key(), this.mailboxOf(viewerId)]);
    const limit = q.limit ?? DEFAULT_LIMIT;
    const mine = new Set(box.addresses);
    const out: MailListView['messages'] = [];
    let after = q.after;
    let more = true;
    let cursor: string | null = null;

    for (let page = 0; page < MAX_SCAN_PAGES && more && out.length < limit; page++) {
      if (page > 0) await pause(SCAN_PAUSE_MS);
      const list = await this.wrap(() => this.resend.listSent(key, { limit: SCAN_PAGE, after }));
      more = list.has_more;
      cursor = null;
      for (const m of list.data) {
        after = m.id;
        if (!mine.has(bareAddress(m.from))) continue;
        out.push({
          id: m.id,
          from: m.from,
          to: m.to ?? [],
          subject: m.subject ?? '',
          createdAt: m.created_at,
          hasAttachments: false,
          read: true,
          status: m.last_event ?? null,
        });
        if (out.length >= limit) {
          cursor = m.id; // stopped mid-page: continue right after this message
          break;
        }
      }
      if (!list.data.length) more = false;
    }
    const hasMore = cursor !== null || more;
    return { messages: out, hasMore, nextCursor: hasMore ? (cursor ?? after ?? null) : null };
  }

  async sentMessage(id: string, viewerId: string): Promise<MailMessageView> {
    const [key, box] = await Promise.all([this.key(), this.mailboxOf(viewerId)]);
    const m = await this.wrap(() => this.resend.getSent(key, id));
    if (!box.addresses.includes(bareAddress(m.from))) throw notFound();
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

  async send(viewerId: string, dto: SendMailDto): Promise<{ id: string }> {
    const [key, box, secrets] = await Promise.all([
      this.key(),
      this.mailboxOf(viewerId),
      this.emailSettings.getSecrets(),
    ]);
    if (!box.addresses.includes(dto.from)) {
      throw new BadRequestException({
        code: 'MAILBOX_FROM_NOT_ALLOWED',
        message: `You can send from: ${box.addresses.join(', ')}.`,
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

    const body = composeBody(dto.text, box.signature);
    const headers: Record<string, string> = {};
    if (dto.inReplyTo) {
      headers['In-Reply-To'] = dto.inReplyTo;
      headers['References'] = dto.inReplyTo;
    }
    return this.wrap(() =>
      this.resend.send(
        key,
        {
          from: secrets.fromName ? `${secrets.fromName} <${dto.from}>` : dto.from,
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

/** True when the message was sent to (to/cc/forwarded-for) one of `addresses`. */
function addressedTo(
  m: ResendReceivedSummary & { received_for?: string[] | null },
  addresses: string[],
): boolean {
  const mine = new Set(addresses);
  return [...(m.to ?? []), ...(m.cc ?? []), ...(m.received_for ?? [])].some((a) =>
    mine.has(bareAddress(a)),
  );
}

/** Someone else's message looks exactly like a missing one. */
function notFound(): NotFoundException {
  return new NotFoundException({
    code: 'MAILBOX_MESSAGE_NOT_FOUND',
    message: 'Message not found in your mailbox.',
  });
}

function notYours(): BadRequestException {
  return new BadRequestException({
    code: 'MAILBOX_ADDRESS_NOT_YOURS',
    message: 'That address is not part of your mailbox.',
  });
}
