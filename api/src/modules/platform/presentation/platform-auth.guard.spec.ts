import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Email } from '../../identity/domain/value-objects/email';
import { PasswordHash } from '../../identity/domain/value-objects/password-hash';
import { PlatformRole, PlatformUser, PlatformUserStatus } from '../domain/entities/platform-user';
import { PLATFORM_ACCESS_KEY, PlatformAccessSpec } from './platform-access.decorator';
import { PlatformAuthGuard } from './platform-auth.guard';

function user(
  over: Partial<{
    role: PlatformRole;
    status: PlatformUserStatus;
    permissions: string[];
    mustChangePassword: boolean;
    deletedAt: Date | null;
  }> = {},
) {
  return PlatformUser.reconstitute('u1', {
    email: Email.create('anna@artrestos.am'),
    passwordHash: PasswordHash.fromHash('h'),
    fullName: 'Anna',
    role: over.role ?? PlatformRole.SUPPORT,
    status: over.status ?? PlatformUserStatus.ACTIVE,
    permissions: over.permissions ?? [],
    mustChangePassword: over.mustChangePassword ?? false,
    lastLoginAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: over.deletedAt ?? null,
  });
}

function setup(u: PlatformUser | null, spec: PlatformAccessSpec | undefined, method = 'GET') {
  const tokens = { verifyAccessToken: () => ({ sub: 'u1', scope: 'platform', role: 'SUPPORT' }) };
  const reflector = new Reflector();
  jest
    .spyOn(reflector, 'getAllAndOverride')
    .mockImplementation((key) => (key === PLATFORM_ACCESS_KEY ? spec : undefined));
  const principals = { load: jest.fn(async () => u), invalidate: jest.fn() };
  const guard = new PlatformAuthGuard(tokens as never, reflector, principals as never);
  const request: Record<string, unknown> = { method, headers: { authorization: 'Bearer t' } };
  const ctx = {
    switchToHttp: () => ({ getRequest: () => request }),
    getHandler: () => null,
    getClass: () => null,
  };
  return { run: () => guard.canActivate(ctx as never), request };
}

describe('PlatformAuthGuard (TEAM-1 permissions)', () => {
  const section: PlatformAccessSpec = { kind: 'section', section: 'plans' };

  it('lets a super admin through everything, including unannotated routes', async () => {
    await expect(
      setup(user({ role: PlatformRole.SUPER_ADMIN }), undefined, 'DELETE').run(),
    ).resolves.toBe(true);
  });

  it('maps GET to view and writes to manage', async () => {
    const viewer = user({ permissions: ['plans.view'] });
    await expect(setup(viewer, section, 'GET').run()).resolves.toBe(true);
    await expect(setup(viewer, section, 'POST').run()).rejects.toBeInstanceOf(ForbiddenException);
    const manager = user({ permissions: ['plans.manage'] });
    await expect(setup(manager, section, 'GET').run()).resolves.toBe(true);
    await expect(setup(manager, section, 'PATCH').run()).resolves.toBe(true);
  });

  it('fails closed: unannotated and super-admin-only routes reject members', async () => {
    const all = user({ permissions: ['plans.manage', 'content.manage', 'organizations.manage'] });
    await expect(setup(all, undefined).run()).rejects.toBeInstanceOf(ForbiddenException);
    await expect(setup(all, { kind: 'superAdmin' }).run()).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('accepts any one of an anyOf list', async () => {
    const spec: PlatformAccessSpec = {
      kind: 'anyOf',
      permissions: ['content.manage', 'ai.manage'],
    };
    await expect(setup(user({ permissions: ['ai.manage'] }), spec, 'POST').run()).resolves.toBe(
      true,
    );
    await expect(
      setup(user({ permissions: ['content.view'] }), spec, 'POST').run(),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('cuts off blocked and removed accounts with 401', async () => {
    await expect(
      setup(
        user({ status: PlatformUserStatus.BLOCKED, permissions: ['plans.view'] }),
        section,
      ).run(),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    await expect(setup(user({ deletedAt: new Date() }), section).run()).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(setup(null, section).run()).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('allows only own-account routes while a password change is pending', async () => {
    const fresh = user({ role: PlatformRole.SUPER_ADMIN, mustChangePassword: true });
    await expect(setup(fresh, { kind: 'authenticated' }).run()).resolves.toBe(true);
    await expect(setup(fresh, section).run()).rejects.toMatchObject({
      response: { code: 'PLATFORM_PASSWORD_CHANGE_REQUIRED' },
    });
  });

  it('puts the live role on the request', async () => {
    const s = setup(user({ role: PlatformRole.SUPER_ADMIN }), section);
    await s.run();
    expect((s.request.platformUser as { role: string }).role).toBe('SUPER_ADMIN');
  });
});
