import { Inject, Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { UseCase } from '../../../../shared/application/use-case';
import { DomainEventPublisher } from '../../../../shared/infrastructure/events/domain-event-publisher';
import { UserEmailVerifiedEvent } from '../../domain/events/user-events';
import { USER_REPOSITORY, UserRepository } from '../../domain/repositories/user.repository';
import { InvalidVerificationToken } from '../application.errors';
import {
  EMAIL_VERIFICATION_REPOSITORY,
  EmailVerificationRepository,
} from '../ports/email-verification.repository';

export interface VerifyEmailOutput {
  email: string;
  alreadyVerified: boolean;
}

/**
 * SIGNUP-VERIFY-1 — consume a confirmation link. Idempotent: opening the link a
 * second time (mail scanners do) still succeeds while the token row exists.
 */
@Injectable()
export class VerifyEmailUseCase implements UseCase<{ token: string }, VerifyEmailOutput> {
  constructor(
    @Inject(EMAIL_VERIFICATION_REPOSITORY) private readonly tokens: EmailVerificationRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    private readonly events: DomainEventPublisher,
  ) {}

  async execute(input: { token: string }): Promise<VerifyEmailOutput> {
    const tokenHash = createHash('sha256').update(input.token.trim()).digest('hex');
    const record = await this.tokens.findByHash(tokenHash);
    if (!record) {
      throw InvalidVerificationToken();
    }
    const user = await this.users.findByIdGlobal(record.userId);
    if (!user || user.isDeleted()) {
      throw InvalidVerificationToken();
    }
    if (record.verifiedAt) {
      return { email: user.email.value, alreadyVerified: true };
    }
    if (record.expiresAt.getTime() < Date.now()) {
      throw InvalidVerificationToken();
    }
    await this.tokens.markVerified(record.userId);
    // SIGNUP-APPROVAL-1: the platform tells support a signup is ready for review.
    await this.events.publish(new UserEmailVerifiedEvent(user.id, user.organizationId));
    return { email: user.email.value, alreadyVerified: false };
  }
}
