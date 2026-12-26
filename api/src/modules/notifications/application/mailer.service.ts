import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppConfig } from '../../../shared/infrastructure/config/env.schema';
import { PlatformEmailSettingsStore } from '../infrastructure/platform-email-settings.store';
import { ResendClient } from '../infrastructure/resend.client';
import { RenderedEmail } from './email-templates';

export type SenderIdentity = 'noReply' | 'support';

export interface SendEmailInput {
  to: string;
  email: RenderedEmail;
  /** no-reply@ for automated mail (default), support@ for human-facing mail. */
  from?: SenderIdentity;
  /** Defaults to the support address so replies reach a person. */
  replyTo?: string | null;
  idempotencyKey?: string;
}

export type SendEmailResult =
  | { delivered: true; id: string }
  | { delivered: false; reason: 'NOT_CONFIGURED' | 'DISABLED' };

/**
 * EMAIL-1 — sends transactional email through Resend.
 * Key source: Platform Admin → Email (encrypted in DB) → RESEND_API_KEY env.
 * With neither (local dev, hubs), the message is logged instead of sent, so flows
 * never break; production delivery errors are thrown to the caller.
 */
@Injectable()
export class MailerService {
  private readonly logger = new Logger(MailerService.name);

  constructor(
    private readonly settings: PlatformEmailSettingsStore,
    private readonly resend: ResendClient,
    private readonly config: ConfigService<AppConfig, true>,
  ) {}

  /** Base URL of the marketing website (signup / login / reset pages). */
  websiteUrl(): string {
    const explicit = this.config.get('PUBLIC_WEBSITE_URL', { infer: true }) as string | undefined;
    if (explicit) return explicit.replace(/\/+$/, '');
    const root = this.config.get('PLATFORM_ROOT_DOMAIN', { infer: true });
    const local = root === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(root);
    return `${local ? 'http' : 'https'}://${root}`;
  }

  /** Platform Admin URL (platform.<root>), for links in support emails. */
  platformAdminUrl(): string {
    const web = new URL(this.websiteUrl());
    web.hostname = `platform.${web.hostname.replace(/^www\./, '')}`;
    return web.origin;
  }

  /** A restaurant's admin URL ({slug}.<root>/admin). */
  restaurantAdminUrl(slug: string): string {
    const web = new URL(this.websiteUrl());
    web.hostname = `${slug}.${web.hostname.replace(/^www\./, '')}`;
    return `${web.origin}/admin`;
  }

  /** The support address configured in Platform Admin → Email. */
  async supportAddress(): Promise<string> {
    return (await this.settings.getSecrets()).supportEmail;
  }

  envKeyPresent(): boolean {
    return Boolean(this.config.get('RESEND_API_KEY', { infer: true }));
  }

  async send(input: SendEmailInput, opts: { force?: boolean } = {}): Promise<SendEmailResult> {
    const s = await this.settings.getSecrets();
    const apiKey =
      s.apiKey ??
      (this.config.get('RESEND_API_KEY', { infer: true }) as string | undefined) ??
      null;

    if (!apiKey) {
      this.logDev(input, 'no Resend API key configured');
      return { delivered: false, reason: 'NOT_CONFIGURED' };
    }
    // A key saved in Platform Admin must be switched on; the env key alone counts as on.
    if (s.apiKey && !s.enabled && !opts.force) {
      this.logDev(input, 'email sending is disabled in Platform Admin');
      return { delivered: false, reason: 'DISABLED' };
    }

    const address = input.from === 'support' ? s.supportEmail : s.noReplyEmail;
    const from = s.fromName ? `${s.fromName} <${address}>` : address;
    const replyTo = input.replyTo === undefined ? s.supportEmail : (input.replyTo ?? undefined);
    const { id } = await this.resend.send(apiKey, {
      from,
      to: [input.to],
      subject: input.email.subject,
      html: input.email.html,
      text: input.email.text,
      replyTo: replyTo && replyTo !== address ? replyTo : undefined,
      idempotencyKey: input.idempotencyKey,
    });
    this.logger.log(`Email "${input.email.subject}" sent to ${maskEmail(input.to)} (id ${id}).`);
    return { delivered: true, id };
  }

  private logDev(input: SendEmailInput, why: string): void {
    // Links are what a developer needs from the log (verify / reset).
    const links = input.email.text.match(/https?:\/\/\S+/g) ?? [];
    this.logger.warn(
      `[EMAIL NOT SENT — ${why}] to=${input.to} subject="${input.email.subject}"${
        links.length ? ` links=${links.join(' ')}` : ''
      }`,
    );
  }
}

export function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return '***';
  return `${user.slice(0, 2)}***@${domain}`;
}
