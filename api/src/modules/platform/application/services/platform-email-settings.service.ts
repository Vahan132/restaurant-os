import { Inject, Injectable } from '@nestjs/common';
import {
  PLATFORM_USER_REPOSITORY,
  PlatformUserRepository,
} from '../../domain/repositories/platform-user.repository';
import { testEmailTemplate } from '../../../notifications/application/email-templates';
import { MailerService } from '../../../notifications/application/mailer.service';
import {
  PlatformEmailSettingsStatus,
  PlatformEmailSettingsStore,
  UpsertPlatformEmailSettingsInput,
} from '../../../notifications/infrastructure/platform-email-settings.store';
import { EmailSettingsResponse, SendTestEmailResponse } from '../dto/email-settings.dto';
import { EmailEncryptionUnavailable, EmailNotConfigured } from '../application.errors';

/** EMAIL-1 — Platform Admin → Email settings (Resend). */
@Injectable()
export class PlatformEmailSettingsService {
  constructor(
    private readonly store: PlatformEmailSettingsStore,
    private readonly mailer: MailerService,
    @Inject(PLATFORM_USER_REPOSITORY) private readonly users: PlatformUserRepository,
  ) {}

  async get(): Promise<EmailSettingsResponse> {
    return toResponse(await this.store.getStatus(this.mailer.envKeyPresent()));
  }

  async update(input: UpsertPlatformEmailSettingsInput): Promise<EmailSettingsResponse> {
    const status = await this.store.getStatus(this.mailer.envKeyPresent());
    if (input.apiKey?.trim() && !status.encryptionAvailable) {
      throw EmailEncryptionUnavailable();
    }
    await this.store.upsert(input);
    return this.get();
  }

  /** Sends a test email even when sending is switched off, and records the result. */
  async sendTest(to: string, platformUserId: string): Promise<SendTestEmailResponse> {
    const admin = await this.users.findById(platformUserId);
    const sentBy = admin ? `${admin.fullName} <${admin.email.value}>` : 'a platform admin';
    const status = await this.store.getStatus(this.mailer.envKeyPresent());
    if (!status.apiKeyConfigured && !status.envKeyPresent) {
      throw EmailNotConfigured();
    }
    try {
      const r = await this.mailer.send(
        { to, email: testEmailTemplate({ sentBy }), from: 'support' },
        { force: true },
      );
      const id = r.delivered ? r.id : null;
      await this.store.recordTest(r.delivered, r.delivered ? null : r.reason);
      return { ok: r.delivered, id, error: r.delivered ? null : r.reason };
    } catch (err) {
      const message = (err as Error).message;
      await this.store.recordTest(false, message);
      return { ok: false, id: null, error: message };
    }
  }
}

function toResponse(s: PlatformEmailSettingsStatus): EmailSettingsResponse {
  return {
    ...s,
    lastTestAt: s.lastTestAt ? s.lastTestAt.toISOString() : null,
    updatedAt: s.updatedAt ? s.updatedAt.toISOString() : null,
  };
}
