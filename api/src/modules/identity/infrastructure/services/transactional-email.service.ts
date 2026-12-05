import { Injectable } from '@nestjs/common';
import {
  passwordResetTemplate,
  toEmailLocale,
  verifyEmailTemplate,
} from '../../../notifications/application/email-templates';
import { MailerService } from '../../../notifications/application/mailer.service';
import { EmailService, VerificationEmailInput } from '../../application/ports/email.service';

/** EMAIL-1 — identity emails rendered with the shared templates, sent from no-reply@. */
@Injectable()
export class TransactionalEmailService implements EmailService {
  constructor(private readonly mailer: MailerService) {}

  websiteUrl(): string {
    return this.mailer.websiteUrl();
  }

  async sendPasswordReset(
    email: string,
    link: string,
    locale?: string | null,
    ttlMinutes = 60,
  ): Promise<void> {
    await this.mailer.send({
      to: email,
      email: passwordResetTemplate({ locale: toEmailLocale(locale), url: link, ttlMinutes }),
    });
  }

  async sendEmailVerification(input: VerificationEmailInput): Promise<void> {
    await this.mailer.send({
      to: input.email,
      email: verifyEmailTemplate({
        locale: toEmailLocale(input.locale),
        name: input.name,
        restaurantName: input.restaurantName,
        url: input.link,
        ttlHours: input.ttlHours,
      }),
    });
  }
}
