import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import { USER_REPOSITORY, UserRepository } from '../../domain/repositories/user.repository';
import {
  EMAIL_VERIFICATION_REPOSITORY,
  EmailVerificationRepository,
} from '../ports/email-verification.repository';
import { RESTAURANT_NAME_READER, RestaurantNameReader } from '../ports/restaurant-name.reader';
import { SendEmailVerificationUseCase } from './send-email-verification.usecase';

/** Minimum gap between two confirmation emails to the same user. */
export const RESEND_COOLDOWN_MS = 60_000;

/**
 * SIGNUP-VERIFY-1 — send the confirmation link again. Always resolves without
 * saying whether the email exists or is pending (non-enumerable); silently
 * skips when the last email went out less than a minute ago.
 */
@Injectable()
export class ResendVerificationUseCase implements UseCase<
  { email: string; locale?: string | null },
  void
> {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(EMAIL_VERIFICATION_REPOSITORY) private readonly tokens: EmailVerificationRepository,
    @Inject(RESTAURANT_NAME_READER) private readonly restaurants: RestaurantNameReader,
    private readonly send: SendEmailVerificationUseCase,
  ) {}

  async execute(input: { email: string; locale?: string | null }): Promise<void> {
    const user = await this.users.findByEmailGlobalUnique(input.email.trim().toLowerCase());
    if (!user || user.isDeleted()) return;
    const record = await this.tokens.findByUserId(user.id);
    if (!record || record.verifiedAt) return;
    if (Date.now() - record.lastSentAt.getTime() < RESEND_COOLDOWN_MS) return;
    const restaurantName = user.restaurantId
      ? ((await this.restaurants.nameOf(user.restaurantId)) ?? 'ArtRestOS')
      : 'ArtRestOS';
    await this.send.execute({
      userId: user.id,
      email: user.email.value,
      name: user.fullName,
      restaurantName,
      locale: input.locale,
    });
  }
}
