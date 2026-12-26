import { AccountStateChecker } from './account-state.checker';

const make = (
  state: { organizationStatus: string; subscriptionStatus: string | null } | null,
  isEdge = false,
) => new AccountStateChecker({ getByOrganization: async () => state }, { isEdge } as never);

describe('AccountStateChecker (SIGNUP-APPROVAL-1)', () => {
  it('blocks a PENDING self-serve signup with ACCOUNT_PENDING_APPROVAL', async () => {
    await expect(
      make({ organizationStatus: 'ACTIVE', subscriptionStatus: 'PENDING' }).assertGoodStanding(
        'o1',
      ),
    ).rejects.toMatchObject({ response: { code: 'ACCOUNT_PENDING_APPROVAL' } });
  });

  it.each(['TRIALING', 'ACTIVE', null])('lets %s in', async (sub) => {
    await expect(
      make({ organizationStatus: 'ACTIVE', subscriptionStatus: sub }).assertGoodStanding('o1'),
    ).resolves.toBeUndefined();
  });

  it.each([
    { organizationStatus: 'SUSPENDED', subscriptionStatus: 'TRIALING' },
    { organizationStatus: 'ACTIVE', subscriptionStatus: 'CANCELED' },
  ])('still suspends bad standing (%o)', async (state) => {
    await expect(make(state).assertGoodStanding('o1')).rejects.toMatchObject({
      response: { code: 'ACCOUNT_SUSPENDED' },
    });
  });

  it('skips the gate on a hub', async () => {
    await expect(
      make(
        { organizationStatus: 'ACTIVE', subscriptionStatus: 'PENDING' },
        true,
      ).assertGoodStanding('o1'),
    ).resolves.toBeUndefined();
  });
});
