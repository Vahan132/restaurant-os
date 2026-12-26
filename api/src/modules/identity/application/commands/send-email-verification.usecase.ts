import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { UseCase } from '../../../../shared/application/use-case';
import {
  EMAIL_VERIFICATION_REPOSITORY,
  EmailVerificationRepository,
} from '../ports/email-verification.repository';
import { EMAIL_SERVICE, EmailService } from '../ports/email.service';
import { ID_GENERATOR, IdGenerator } from '../ports/id-generator';

export const VERIFICATION_TTL_HOURS = 48;

export interface SendEmailVerificationInput {
  userId: string;
  email: string;
  name: string;
  restaurantName: string;
  locale?: string | null;
}

/**
 * SIGNUP-VERIFY-1 — (re)issue the owner's email-confirmation token and email the
 * link <website>/<locale>/verify-email?token=…. Only sha256(token) is stored; a
 * new call replaces the previous token.
 */
@Injectable()
export class SendEmailVerificationUseCase implements UseCase<SendEmailVerificationInput, void> {
  constructor(
    @Inject(EMAIL_VERIFICATION_REPOSITORY) private readonly tokens: EmailVerificationRepository,
    @Inject(EMAIL_SERVICE) private readonly email: EmailService,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async execute(input: SendEmailVerificationInput): Promise<void> {
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await this.tokens.upsertPending({
      id: this.ids.generate(),
      userId: input.userId,
      tokenHash,
      expiresAt: new Date(Date.now() + VERIFICATION_TTL_HOURS * 3600_000),
    });
    const locale = localeSegment(input.locale);
    const link = `${this.email.websiteUrl()}/${locale}/verify-email?token=${token}`;
    await this.email.sendEmailVerification({
      email: input.email,
      name: input.name,
      restaurantName: input.restaurantName,
      link,
      locale,
      ttlHours: VERIFICATION_TTL_HOURS,
    });
  }
}

/** Website locale segment (hy / ru / en); anything else → en. */
export function localeSegment(locale: string | null | undefined): 'hy' | 'ru' | 'en' {
  const v = (locale ?? '').trim().toLowerCase().slice(0, 2);
  return v === 'hy' || v === 'ru' ? v : 'en';
}
