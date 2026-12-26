import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import { DomainEventPublisher } from '../../../../shared/infrastructure/events/domain-event-publisher';
import { SubscriptionStatus } from '../../domain/entities/subscription';
import {
  SUBSCRIPTION_REPOSITORY,
  SubscriptionRepository,
} from '../../domain/repositories/subscription.repository';
import { ChangedByType } from '../ports/subscription-history.repository';
import { SubscriptionHistoryAppender } from '../services/subscription-history-appender';
import { TRIAL_DAYS } from './provision-organization.usecase';

export interface ActivatePendingSubscriptionInput {
  organizationId: string;
  changedByType?: ChangedByType;
  changedByUserId?: string | null;
  reason?: string;
}

export type ActivationResult = 'ACTIVATED' | 'NOT_PENDING' | 'NO_SUBSCRIPTION';

/**
 * SIGNUP-ACTIVATE-1 — turn a self-serve account on: its PENDING subscription
 * (plan chosen at signup) becomes TRIALING and the trial starts now. Idempotent:
 * anything that isn't PENDING is left untouched.
 */
@Injectable()
export class ActivatePendingSubscriptionUseCase implements UseCase<
  ActivatePendingSubscriptionInput,
  ActivationResult
> {
  constructor(
    @Inject(SUBSCRIPTION_REPOSITORY) private readonly subscriptions: SubscriptionRepository,
    private readonly history: SubscriptionHistoryAppender,
    private readonly events: DomainEventPublisher,
  ) {}

  async execute(input: ActivatePendingSubscriptionInput): Promise<ActivationResult> {
    const subscription = await this.subscriptions.findByOrganizationId(input.organizationId);
    if (!subscription) return 'NO_SUBSCRIPTION';
    if (subscription.status !== SubscriptionStatus.PENDING) return 'NOT_PENDING';

    subscription.startTrial(new Date(), TRIAL_DAYS);
    await this.subscriptions.update(subscription);
    await this.history.append({
      organizationId: input.organizationId,
      subscriptionId: subscription.id,
      fromStatus: SubscriptionStatus.PENDING,
      toStatus: SubscriptionStatus.TRIALING,
      toPlanId: subscription.planId,
      changedByType: input.changedByType ?? 'SYSTEM',
      changedByUserId: input.changedByUserId ?? null,
      reason: input.reason ?? 'email_verified',
    });
    await this.events.publishFromAggregate(subscription);
    return 'ACTIVATED';
  }
}
