import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ActivatePendingSubscriptionUseCase } from '../commands/activate-pending-subscription.usecase';

interface EmailVerifiedPayload {
  userId: string;
  organizationId: string;
}

/**
 * SIGNUP-ACTIVATE-1 — when a self-serve owner confirms the email
 * (`identity.user.email_verified`), turn the account on: start the trial of the
 * plan chosen at signup. Awaited by the publisher (emitAsync), so the owner can
 * sign in right after the confirmation page loads; a failure surfaces to the
 * verify request, and opening the link again retries.
 */
@Injectable()
export class EmailVerifiedListener {
  private readonly logger = new Logger(EmailVerifiedListener.name);

  constructor(private readonly activate: ActivatePendingSubscriptionUseCase) {}

  @OnEvent('identity.user.email_verified', { promisify: true, suppressErrors: false })
  async handle(event: EmailVerifiedPayload): Promise<void> {
    const result = await this.activate.execute({ organizationId: event.organizationId });
    if (result === 'ACTIVATED') {
      this.logger.log(`Organization ${event.organizationId} turned on after email confirmation.`);
    }
  }
}
