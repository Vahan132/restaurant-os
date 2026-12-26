import { Email } from '../../../identity/domain/value-objects/email';
import { PasswordHash } from '../../../identity/domain/value-objects/password-hash';
import {
  PlatformRole,
  PlatformUser,
  PlatformUserStatus,
} from '../../domain/entities/platform-user';
import { PlatformChangePasswordUseCase } from './platform-change-password.usecase';

function make(status = PlatformUserStatus.ACTIVE) {
  const user = PlatformUser.reconstitute('p1', {
    email: Email.create('support@artrestos.am'),
    passwordHash: PasswordHash.fromHash('hash:OldPass123'),
    fullName: 'Support',
    role: PlatformRole.SUPER_ADMIN,
    status,
    permissions: [],
    mustChangePassword: true,
    lastLoginAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  });
  const users = {
    findById: jest.fn(async () => user),
    update: jest.fn(),
    findByEmail: jest.fn(),
    list: jest.fn(),
    create: jest.fn(),
    countActiveSuperAdmins: jest.fn(),
  };
  const hasher = {
    hash: jest.fn(async (p: string) => `hash:${p}`),
    verify: jest.fn(async (h: string, p: string) => h === `hash:${p}`),
  };
  const refresh = {
    create: jest.fn(),
    findByHash: jest.fn(),
    revoke: jest.fn(),
    revokeAllForUser: jest.fn(),
  };
  const issuer = {
    issueFor: jest.fn(async () => ({ accessToken: 'a', refreshToken: 'r', expiresIn: 900 })),
  };
  const uc = new PlatformChangePasswordUseCase(users, hasher as never, refresh, issuer as never);
  return { uc, user, users, refresh, issuer };
}

describe('PLATFORM-PW-1 change password', () => {
  it('changes the hash, revokes sessions and returns new tokens', async () => {
    const { uc, user, users, refresh } = make();
    const r = await uc.execute({
      userId: 'p1',
      currentPassword: 'OldPass123',
      newPassword: 'NewPass456',
    });
    expect(user.passwordHash.value).toBe('hash:NewPass456');
    // TEAM-1: changing the password clears a pending forced change.
    expect(user.mustChangePassword).toBe(false);
    expect(users.update).toHaveBeenCalledWith(user);
    expect(refresh.revokeAllForUser).toHaveBeenCalledWith('p1');
    expect(r.accessToken).toBe('a');
  });

  it('rejects a wrong current password', async () => {
    const { uc, users } = make();
    await expect(
      uc.execute({ userId: 'p1', currentPassword: 'nope', newPassword: 'NewPass456' }),
    ).rejects.toMatchObject({ response: { code: 'PLATFORM_WRONG_CURRENT_PASSWORD' } });
    expect(users.update).not.toHaveBeenCalled();
  });

  it('rejects the same password and weak passwords', async () => {
    const { uc } = make();
    await expect(
      uc.execute({ userId: 'p1', currentPassword: 'OldPass123', newPassword: 'OldPass123' }),
    ).rejects.toMatchObject({ response: { code: 'PLATFORM_SAME_PASSWORD' } });
    await expect(
      uc.execute({ userId: 'p1', currentPassword: 'OldPass123', newPassword: 'short' }),
    ).rejects.toThrow();
  });

  it('refuses blocked admins', async () => {
    const { uc } = make(PlatformUserStatus.BLOCKED);
    await expect(
      uc.execute({ userId: 'p1', currentPassword: 'OldPass123', newPassword: 'NewPass456' }),
    ).rejects.toMatchObject({ response: { code: 'PLATFORM_ACCOUNT_BLOCKED' } });
  });
});
