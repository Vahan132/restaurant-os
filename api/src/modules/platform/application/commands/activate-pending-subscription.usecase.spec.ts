import { Subscription, SubscriptionStatus } from '../../domain/entities/subscription';
import { ActivatePendingSubscriptionUseCase } from './activate-pending-subscription.usecase';
import { SetSubscriptionStatusUseCase } from './set-subscription-status.usecase';
import { TRIAL_DAYS } from './provision-organization.usecase';

function sub(status: SubscriptionStatus) {
  return Subscription.reconstitute('s1', {
    organizationId: 'o1',
    planId: 'plan-pro',
    status,
    trialEndsAt: null,
    currentPeriodStart: null,
    currentPeriodEnd: null,
    createdAt: new Date('2026-11-01'),
    updatedAt: new Date('2026-11-01'),
  });
}

function make(s: Subscription | null) {
  const subscriptions = { findByOrganizationId: jest.fn(async () => s), update: jest.fn() };
  const history = { append: jest.fn() };
  const events = { publishFromAggregate: jest.fn(), publish: jest.fn() };
  return {
    subscriptions,
    history,
    events,
    activate: new ActivatePendingSubscriptionUseCase(
      subscriptions,
      history as never,
      events as never,
    ),
    setStatus: new SetSubscriptionStatusUseCase(subscriptions, events as never, history as never),
  };
}

describe('SIGNUP-ACTIVATE-1', () => {
  it('turns a PENDING signup on: TRIALING with the attached plan, trial starting now', async () => {
    const s = sub(SubscriptionStatus.PENDING);
    const { activate, subscriptions, history, events } = make(s);
    const before = Date.now();
    expect(await activate.execute({ organizationId: 'o1' })).toBe('ACTIVATED');
    expect(s.status).toBe(SubscriptionStatus.TRIALING);
    expect(s.planId).toBe('plan-pro');
    const start = s.currentPeriodStart!.getTime();
    expect(start).toBeGreaterThanOrEqual(before);
    expect(s.trialEndsAt!.getTime() - start).toBe(TRIAL_DAYS * 86_400_000);
    expect(s.currentPeriodEnd).toEqual(s.trialEndsAt);
    expect(subscriptions.update).toHaveBeenCalledWith(s);
    expect(history.append).toHaveBeenCalledWith(
      expect.objectContaining({
        fromStatus: 'PENDING',
        toStatus: 'TRIALING',
        toPlanId: 'plan-pro',
        changedByType: 'SYSTEM',
        reason: 'email_verified',
      }),
    );
    expect(events.publishFromAggregate).toHaveBeenCalled();
  });

  it.each([SubscriptionStatus.TRIALING, SubscriptionStatus.ACTIVE, SubscriptionStatus.SUSPENDED])(
    'leaves %s untouched (idempotent)',
    async (status) => {
      const s = sub(status);
      const { activate, subscriptions, history } = make(s);
      expect(await activate.execute({ organizationId: 'o1' })).toBe('NOT_PENDING');
      expect(s.status).toBe(status);
      expect(subscriptions.update).not.toHaveBeenCalled();
      expect(history.append).not.toHaveBeenCalled();
    },
  );

  it('reports a missing subscription', async () => {
    expect(await make(null).activate.execute({ organizationId: 'o1' })).toBe('NO_SUBSCRIPTION');
  });

  it('platform admin setting PENDING → TRIALING also starts the trial', async () => {
    const s = sub(SubscriptionStatus.PENDING);
    await make(s).setStatus.execute({ organizationId: 'o1', status: SubscriptionStatus.TRIALING });
    expect(s.status).toBe(SubscriptionStatus.TRIALING);
    expect(s.trialEndsAt).not.toBeNull();
  });
});
