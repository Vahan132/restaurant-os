import { Inject, Injectable } from '@nestjs/common';
import { createHash, randomBytes } from 'node:crypto';
import { UseCase } from '../../../../shared/application/use-case';
import { USER_REPOSITORY, UserRepository } from '../../domain/repositories/user.repository';
import { ID_GENERATOR, IdGenerator } from '../ports/id-generator';
import { EMAIL_SERVICE, EmailService } from '../ports/email.service';
import { localeSegment } from './send-email-verification.usecase';
import {
  PASSWORD_RESET_TOKEN_REPOSITORY,
  PasswordResetTokenRepository,
} from '../ports/password-reset-token.repository';

export interface ForgotPasswordInput {
  email: string;
  /** Website locale of the requester (hy / ru / en) for the email + link. */
  locale?: string | null;
}

const RESET_TTL_MINUTES = 60;
const RESET_TTL_MS = RESET_TTL_MINUTES * 60 * 1000; // 1h

/**
 * Issue a password-reset token + email link for an active user. ALWAYS resolves
 * (never reveals whether the email exists). The stored value is sha256(token).
 */
@Injectable()
export class ForgotPasswordUseCase implements UseCase<ForgotPasswordInput, void> {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(PASSWORD_RESET_TOKEN_REPOSITORY)
    private readonly tokens: PasswordResetTokenRepository,
    @Inject(EMAIL_SERVICE) private readonly email: EmailService,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
  ) {}

  async execute(input: ForgotPasswordInput): Promise<void> {
    const email = input.email.trim().toLowerCase();
    const user = await this.users.findByEmailGlobalUnique(email);
    if (!user || !user.isActive()) {
      return; // non-enumerable: behave identically whether or not the user exists
    }
    const token = randomBytes(32).toString('hex');
    const tokenHash = createHash('sha256').update(token).digest('hex');
    await this.tokens.create({
      id: this.ids.generate(),
      userId: user.id,
      tokenHash,
      expiresAt: new Date(Date.now() + RESET_TTL_MS),
    });
    const locale = localeSegment(input.locale);
    // EMAIL-1: the reset page lives on the website (artrestos.am/<locale>/reset-password).
    const link = `${this.email.websiteUrl()}/${locale}/reset-password?token=${token}`;
    await this.email.sendPasswordReset(user.email.value, link, locale, RESET_TTL_MINUTES);
  }
}
