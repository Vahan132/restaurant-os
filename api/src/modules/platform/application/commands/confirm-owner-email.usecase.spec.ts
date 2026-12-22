import { ConfirmOwnerEmailUseCase } from './confirm-owner-email.usecase';

const review = { organizationId: 'o1', ownerEmail: 'anna@ararat.am', ownerEmailVerified: true };

function prisma(owner: { id: string } | null, updated: number) {
  return {
    user: { findFirst: jest.fn(async () => owner) },
    emailVerificationToken: { updateMany: jest.fn(async () => ({ count: updated })) },
  };
}

describe('SIGNUP-VERIFY-BYPASS-1 confirm owner email', () => {
  it("marks the owner's pending confirmation as verified", async () => {
    const p = prisma({ id: 'u1' }, 1);
    const uc = new ConfirmOwnerEmailUseCase(p as never, { get: async () => review } as never);
    const r = await uc.execute({ organizationId: 'o1', platformUserId: 'p1' });
    expect(p.user.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: 'o1', deletedAt: null, role: { code: 'OWNER' } },
      }),
    );
    expect(p.emailVerificationToken.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1', verifiedAt: null },
      data: { verifiedAt: expect.any(Date) },
    });
    expect(r.ownerEmailVerified).toBe(true);
  });

  it('refuses when nothing is waiting for confirmation', async () => {
    const uc = new ConfirmOwnerEmailUseCase(
      prisma({ id: 'u1' }, 0) as never,
      { get: async () => review } as never,
    );
    await expect(uc.execute({ organizationId: 'o1', platformUserId: 'p1' })).rejects.toMatchObject({
      response: { code: 'EMAIL_NOT_PENDING' },
    });
  });

  it('404s for an unknown organization', async () => {
    const uc = new ConfirmOwnerEmailUseCase(
      prisma(null, 0) as never,
      { get: async () => null } as never,
    );
    await expect(
      uc.execute({ organizationId: 'nope', platformUserId: 'p1' }),
    ).rejects.toMatchObject({ response: { code: 'ORGANIZATION_NOT_FOUND' } });
  });
});
