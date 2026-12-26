import { EmailVerifiedListener } from '../listeners/email-verified.listener';
import { ApproveSignupUseCase } from './approve-signup.usecase';

const review = (status: string) => ({
  organizationId: 'o1',
  organizationName: 'Ararat LLC',
  subscriptionStatus: status,
  planName: 'Pro',
  restaurantName: 'Ararat',
  restaurantSlug: 'ararat',
  restaurantLanguage: 'hy',
  ownerName: 'Anna',
  ownerEmail: 'anna@ararat.am',
  ownerEmailVerified: true,
});

function mailer() {
  return {
    send: jest.fn(
      async (_i: {
        to: string;
        email: { subject: string; text: string };
        replyTo?: string | null;
      }) => ({
        delivered: true as const,
        id: 'em1',
      }),
    ),
    restaurantAdminUrl: (slug: string) => `https://${slug}.artrestos.am/admin`,
    platformAdminUrl: () => 'https://platform.artrestos.am',
    supportAddress: async () => 'support@artrestos.am',
  };
}

describe('SIGNUP-APPROVAL-1 approve', () => {
  it('starts the trial and emails the owner their admin link in their language', async () => {
    const m = mailer();
    let status = 'PENDING';
    const reviews = { get: jest.fn(async () => review(status)) };
    const activate = {
      execute: jest.fn(async () => {
        status = 'TRIALING';
        return 'ACTIVATED' as const;
      }),
    };
    const uc = new ApproveSignupUseCase(activate as never, reviews as never, m as never);
    const r = await uc.execute({ organizationId: 'o1', platformUserId: 'p1' });
    expect(activate.execute).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'o1',
        changedByType: 'PLATFORM_USER',
        changedByUserId: 'p1',
      }),
    );
    expect(r.ownerNotified).toBe(true);
    expect(r.review.subscriptionStatus).toBe('TRIALING');
    const sent = m.send.mock.calls[0][0];
    expect(sent.to).toBe('anna@ararat.am');
    expect(sent.email.text).toContain('https://ararat.artrestos.am/admin');
    expect(sent.email.subject).toContain('հաստատված');
  });

  it('refuses accounts that are not pending', async () => {
    const uc = new ApproveSignupUseCase(
      { execute: async () => 'NOT_PENDING' } as never,
      { get: async () => review('TRIALING') } as never,
      mailer() as never,
    );
    await expect(uc.execute({ organizationId: 'o1', platformUserId: 'p1' })).rejects.toMatchObject({
      response: { code: 'NOT_PENDING_APPROVAL' },
    });
  });

  it('approval stands even if the email fails', async () => {
    const m = mailer();
    m.send.mockRejectedValueOnce(new Error('Resend down'));
    const uc = new ApproveSignupUseCase(
      { execute: async () => 'ACTIVATED' } as never,
      { get: async () => review('TRIALING') } as never,
      m as never,
    );
    expect((await uc.execute({ organizationId: 'o1', platformUserId: 'p1' })).ownerNotified).toBe(
      false,
    );
  });
});

describe('SIGNUP-APPROVAL-1 email confirmed → notify support (no activation)', () => {
  it('emails support with the review link when the account is pending', async () => {
    const m = mailer();
    await new EmailVerifiedListener(
      { get: async () => review('PENDING') } as never,
      m as never,
    ).handle({
      userId: 'u1',
      organizationId: 'o1',
    });
    const sent = m.send.mock.calls[0][0];
    expect(sent.to).toBe('support@artrestos.am');
    expect(sent.replyTo).toBe('anna@ararat.am');
    expect(sent.email.text).toContain('https://platform.artrestos.am/organizations/o1');
  });

  it('stays quiet for accounts that are not pending, and never throws', async () => {
    const m = mailer();
    await new EmailVerifiedListener(
      { get: async () => review('TRIALING') } as never,
      m as never,
    ).handle({ userId: 'u1', organizationId: 'o1' });
    expect(m.send).not.toHaveBeenCalled();
    m.send.mockRejectedValueOnce(new Error('boom'));
    await expect(
      new EmailVerifiedListener({ get: async () => review('PENDING') } as never, m as never).handle(
        { userId: 'u1', organizationId: 'o1' },
      ),
    ).resolves.toBeUndefined();
  });
});
