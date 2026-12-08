import { Module } from '@nestjs/common';
import { FiscalCryptoService } from '../fiscal-config/infrastructure/crypto/fiscal-crypto.service';
import { MailerService } from './application/mailer.service';
import { PlatformEmailSettingsStore } from './infrastructure/platform-email-settings.store';
import { ResendClient } from './infrastructure/resend.client';

/**
 * EMAIL-1 — outbound email (Resend). Provides its own FiscalCryptoService
 * instance (same master KEK) instead of importing FiscalConfigModule, so any
 * module — identity included — can import this one without a module cycle.
 */
@Module({
  providers: [FiscalCryptoService, PlatformEmailSettingsStore, ResendClient, MailerService],
  exports: [MailerService, PlatformEmailSettingsStore],
})
export class NotificationsModule {}
