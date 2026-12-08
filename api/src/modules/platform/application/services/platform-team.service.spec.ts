import { Email } from '../../../identity/domain/value-objects/email';
import { PasswordHash } from '../../../identity/domain/value-objects/password-hash';
import {
  PlatformRole,
  PlatformUser,
  PlatformUserStatus,
} from '../../domain/entities/platform-user';
import { generateTemporaryPassword, PlatformTeamService } from './platform-team.service';

function member(id: string, role: PlatformRole, status = PlatformUserStatus.ACTIVE) {
  return PlatformUser.reconstitute(id, {
    email: Email.create(`${id}@artrestos.am`),
    passwordHash: PasswordHash.fromHash('h'),
    fullName: id,
    role,
    status,
    permissions: [],
    mustChangePassword: false,
    lastLoginAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  });
}

function setup(users: PlatformUser[], superAdmins = 1) {
  const repo = {
    findById: jest.fn(
      async (id: string) => users.find((u) => u.id === id && !u.isDeleted()) ?? null,
    ),
    findByEmail: jest.fn(async (e: string) => users.find((u) => u.email.value === e) ?? null),
    update: jest.fn(),
    list: jest.fn(async () => users),
    create: jest.fn(async (u: PlatformUser) => u),
    countActiveSuperAdmins: jest.fn(async () => superAdmins),
  };
  const hasher = { hash: jest.fn(async (p: string) => `hash:${p}`), verify: jest.fn() };
  const ids = { generate: () => 'new1' };
  const refresh = { revokeAllForUser: jest.fn() };
  const principals = { invalidate: jest.fn(), load: jest.fn() };
  const mailbox = {
    profiles: jest.fn(async () => new Map()),
    getProfile: jest.fn(async () => ({ extraAddresses: [], signature: null })),
    saveProfile: jest.fn(),
    holdersOf: jest.fn(async (): Promise<string[]> => []),
  };
  const svc = new PlatformTeamService(
    repo as never,
    hasher as never,
    ids as never,
    refresh as never,
    principals as never,
    mailbox as never,
  );
  return { svc, repo, refresh, principals, hasher, mailbox };
}

describe('PlatformTeamService (TEAM-1)', () => {
  it('creates a member with normalized permissions and a one-time temporary password', async () => {
    const { svc, repo, hasher } = setup([]);
    const r = await svc.create({
      email: 'anna@artrestos.am',
      fullName: ' Anna ',
      role: 'SUPPORT',
      permissions: ['content.manage'],
    });
    expect(r.temporaryPassword).toMatch(/^[A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4}$/);
    expect(hasher.hash).toHaveBeenCalledWith(r.temporaryPassword);
    const saved = repo.create.mock.calls[0][0] as PlatformUser;
    expect(saved.fullName).toBe('Anna');
    expect(saved.permissions).toEqual(['content.view', 'content.manage']);
    expect(saved.mustChangePassword).toBe(true);
    expect(r.member.permissions).toEqual(['content.view', 'content.manage']);
  });

  it('rejects unknown permissions and taken emails', async () => {
    const { svc } = setup([member('anna', PlatformRole.SUPPORT)]);
    await expect(
      svc.create({
        email: 'x@artrestos.am',
        fullName: 'X',
        role: 'SUPPORT',
        permissions: ['team.manage'],
      }),
    ).rejects.toMatchObject({ response: { code: 'PLATFORM_UNKNOWN_PERMISSIONS' } });
    await expect(
      svc.create({ email: 'anna@artrestos.am', fullName: 'A', role: 'SUPPORT' }),
    ).rejects.toMatchObject({ response: { code: 'PLATFORM_EMAIL_TAKEN' } });
  });

  it('never lets you demote, block, reset or remove yourself', async () => {
    const me = member('me', PlatformRole.SUPER_ADMIN);
    const { svc } = setup([me], 2);
    await expect(svc.update('me', { role: 'SUPPORT' }, 'me')).rejects.toMatchObject({
      response: { code: 'PLATFORM_CANNOT_CHANGE_SELF' },
    });
    await expect(svc.update('me', { status: 'BLOCKED' }, 'me')).rejects.toMatchObject({
      response: { code: 'PLATFORM_CANNOT_CHANGE_SELF' },
    });
    await expect(svc.resetPassword('me', {}, 'me')).rejects.toMatchObject({
      response: { code: 'PLATFORM_CANNOT_CHANGE_SELF' },
    });
    await expect(svc.remove('me', 'me')).rejects.toMatchObject({
      response: { code: 'PLATFORM_CANNOT_CHANGE_SELF' },
    });
    // Renaming yourself is fine.
    await expect(svc.update('me', { fullName: 'Me' }, 'me')).resolves.toMatchObject({
      fullName: 'Me',
    });
  });

  it('keeps at least one active super admin', async () => {
    const other = member('boss', PlatformRole.SUPER_ADMIN);
    const { svc } = setup([other], 1);
    await expect(svc.update('boss', { role: 'SUPPORT' }, 'me')).rejects.toMatchObject({
      response: { code: 'PLATFORM_LAST_SUPER_ADMIN' },
    });
    await expect(svc.update('boss', { status: 'BLOCKED' }, 'me')).rejects.toMatchObject({
      response: { code: 'PLATFORM_LAST_SUPER_ADMIN' },
    });
    await expect(svc.remove('boss', 'me')).rejects.toMatchObject({
      response: { code: 'PLATFORM_LAST_SUPER_ADMIN' },
    });
  });

  it('blocking revokes sessions and refreshes the access cache', async () => {
    const anna = member('anna', PlatformRole.SUPPORT);
    const { svc, refresh, principals } = setup([anna]);
    await svc.update('anna', { status: 'BLOCKED', permissions: ['plans.view'] }, 'me');
    expect(anna.status).toBe(PlatformUserStatus.BLOCKED);
    expect(anna.permissions).toEqual(['plans.view']);
    expect(refresh.revokeAllForUser).toHaveBeenCalledWith('anna');
    expect(principals.invalidate).toHaveBeenCalledWith('anna');
  });

  it('reset forces a password change and signs the member out; remove soft-deletes', async () => {
    const anna = member('anna', PlatformRole.SUPPORT);
    const { svc, refresh } = setup([anna]);
    const r = await svc.resetPassword('anna', {}, 'me');
    expect(r.temporaryPassword).toBeTruthy();
    expect(anna.mustChangePassword).toBe(true);
    expect(refresh.revokeAllForUser).toHaveBeenCalledWith('anna');
    await svc.remove('anna', 'me');
    expect(anna.isDeleted()).toBe(true);
  });

  it('generates passwords that pass the password policy', () => {
    for (let i = 0; i < 200; i++) {
      const p = generateTemporaryPassword();
      expect(p).toMatch(/[A-Za-z]/);
      expect(p).toMatch(/\d/);
      expect(p).toHaveLength(14);
    }
  });

  it("MAILBOX-2: shared addresses can never be another admin's login email", async () => {
    const anna = member('anna', PlatformRole.SUPPORT);
    const gor = member('gor', PlatformRole.SUPPORT);
    const { svc, mailbox } = setup([anna, gor]);
    await expect(
      svc.update('anna', { mailboxAddresses: ['gor@artrestos.am'] }, 'me'),
    ).rejects.toMatchObject({ response: { code: 'MAILBOX_ADDRESS_IS_PERSONAL' } });
    await svc.update(
      'anna',
      { mailboxAddresses: [' Support@ArtRestOS.am ', 'anna@artrestos.am'] },
      'me',
    );
    expect(mailbox.saveProfile).toHaveBeenCalledWith('anna', {
      extraAddresses: ['support@artrestos.am'],
    });
  });

  it("MAILBOX-2: a new member's login can't be someone's shared address", async () => {
    const { svc, mailbox } = setup([]);
    mailbox.holdersOf.mockResolvedValueOnce(['anna']);
    await expect(
      svc.create({
        email: 'support@artrestos.am',
        fullName: 'S',
        role: 'SUPPORT',
        permissions: ['mailbox.view'],
      }),
    ).rejects.toMatchObject({ response: { code: 'MAILBOX_ADDRESS_SHARED' } });
  });
});
