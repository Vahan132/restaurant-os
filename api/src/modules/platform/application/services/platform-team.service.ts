import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { randomInt } from 'crypto';
import {
  PASSWORD_HASHER,
  PasswordHasher,
} from '../../../identity/application/ports/password-hasher';
import { ID_GENERATOR, IdGenerator } from '../../../identity/application/ports/id-generator';
import { Email } from '../../../identity/domain/value-objects/email';
import { PasswordHash } from '../../../identity/domain/value-objects/password-hash';
import { RawPassword } from '../../../identity/domain/value-objects/raw-password';
import {
  PlatformRole,
  PlatformUser,
  PlatformUserStatus,
} from '../../domain/entities/platform-user';
import { unknownPermissions } from '../../domain/platform-permissions';
import {
  PLATFORM_USER_REPOSITORY,
  PlatformUserRepository,
} from '../../domain/repositories/platform-user.repository';
import {
  PlatformCannotChangeSelf,
  PlatformEmailTaken,
  PlatformLastSuperAdmin,
  PlatformUnknownPermissions,
} from '../application.errors';
import {
  CreateTeamMemberDto,
  ResetTeamPasswordDto,
  TeamMemberResponse,
  TeamMemberWithPasswordResponse,
  UpdateTeamMemberDto,
} from '../dto/team.dto';
import { PlatformUserResponse } from '../dto/responses';
import {
  PLATFORM_REFRESH_TOKEN_REPOSITORY,
  PlatformRefreshTokenRepository,
} from '../ports/platform-refresh-token.repository';
import { PlatformPrincipalService } from './platform-principal.service';
import { PlatformMailboxStore } from '../../infrastructure/mail/platform-mailbox.store';
import { BadRequestException } from '@nestjs/common';

const PASSWORD_ALPHABET = 'abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** A readable 14-character temporary password, e.g. "kQ7m-x2Pa-9tRw" (always letters + digits). */
export function generateTemporaryPassword(): string {
  for (;;) {
    const chars = Array.from(
      { length: 12 },
      () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)],
    );
    const pw = `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}-${chars.slice(8).join('')}`;
    if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) return pw;
  }
}

/**
 * TEAM-1 — Platform Admin → Team. Super admins add members, choose their
 * section permissions, block/unblock, reset passwords and remove them.
 * Guards: you can't demote, block or remove yourself, and at least one active
 * super admin always remains. Every change that affects access revokes the
 * member's sessions or refreshes the guard's cache immediately.
 */
@Injectable()
export class PlatformTeamService {
  constructor(
    @Inject(PLATFORM_USER_REPOSITORY) private readonly users: PlatformUserRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(ID_GENERATOR) private readonly ids: IdGenerator,
    @Inject(PLATFORM_REFRESH_TOKEN_REPOSITORY)
    private readonly refreshTokens: PlatformRefreshTokenRepository,
    private readonly principals: PlatformPrincipalService,
    private readonly mailbox: PlatformMailboxStore,
  ) {}

  async list(): Promise<TeamMemberResponse[]> {
    const users = await this.users.list();
    const profiles = await this.mailbox.profiles(users.map((u) => u.id));
    return users.map((u) => ({
      ...PlatformUserResponse.from(u),
      mailboxAddresses: profiles.get(u.id)?.extraAddresses ?? [],
    }));
  }

  /**
   * MAILBOX-2 — shared mailbox addresses must never be another admin's login
   * email (that would let one person read another's mail).
   */
  private async checkSharedAddresses(addresses: string[], ownEmail: string): Promise<string[]> {
    const clean = [...new Set(addresses.map((a) => a.trim().toLowerCase()))].filter(
      (a) => a !== ownEmail.toLowerCase(),
    );
    if (!clean.length) return clean;
    const logins = new Set((await this.users.list()).map((u) => u.email.value.toLowerCase()));
    const taken = clean.filter((a) => logins.has(a));
    if (taken.length) {
      throw new BadRequestException({
        code: 'MAILBOX_ADDRESS_IS_PERSONAL',
        message: `${taken.join(', ')} is someone's personal login address and can't be shared.`,
      });
    }
    return clean;
  }

  async create(dto: CreateTeamMemberDto): Promise<TeamMemberWithPasswordResponse> {
    const permissions = dto.permissions ?? [];
    const unknown = unknownPermissions(permissions);
    if (unknown.length) throw PlatformUnknownPermissions(unknown);
    if (await this.users.findByEmail(dto.email)) throw PlatformEmailTaken();
    // MAILBOX-2: a personal login can't also be someone else's shared mailbox.
    if ((await this.mailbox.holdersOf(dto.email)).length) {
      throw new BadRequestException({
        code: 'MAILBOX_ADDRESS_SHARED',
        message: `${dto.email} is assigned as a shared mailbox address. Remove it from that member in Team first.`,
      });
    }
    const shared = await this.checkSharedAddresses(dto.mailboxAddresses ?? [], dto.email);

    const generated = dto.password ? null : generateTemporaryPassword();
    const raw = RawPassword.create(dto.password ?? (generated as string));
    const user = PlatformUser.create(this.ids.generate(), {
      email: Email.create(dto.email),
      passwordHash: PasswordHash.fromHash(await this.hasher.hash(raw.value)),
      fullName: dto.fullName,
      role: dto.role as PlatformRole,
      permissions,
    });
    const saved = await this.users.create(user);
    await this.mailbox.saveProfile(saved.id, { extraAddresses: shared });
    return {
      member: { ...PlatformUserResponse.from(saved), mailboxAddresses: shared },
      temporaryPassword: generated,
    };
  }

  async update(id: string, dto: UpdateTeamMemberDto, actorId: string): Promise<TeamMemberResponse> {
    const user = await this.get(id);
    const self = user.id === actorId;

    if (dto.permissions) {
      const unknown = unknownPermissions(dto.permissions);
      if (unknown.length) throw PlatformUnknownPermissions(unknown);
    }
    if (self && dto.role !== undefined && dto.role !== user.role) {
      throw PlatformCannotChangeSelf('change the role of');
    }
    if (self && dto.status === 'BLOCKED') throw PlatformCannotChangeSelf('block');

    const losesSuperAdmin =
      user.isSuperAdmin() &&
      user.status === PlatformUserStatus.ACTIVE &&
      ((dto.role !== undefined && dto.role !== 'SUPER_ADMIN') || dto.status === 'BLOCKED');
    if (losesSuperAdmin && (await this.users.countActiveSuperAdmins()) <= 1) {
      throw PlatformLastSuperAdmin();
    }

    if (dto.fullName !== undefined) user.rename(dto.fullName);
    if (dto.role !== undefined && dto.role !== user.role) user.setRole(dto.role as PlatformRole);
    if (dto.permissions !== undefined) user.setPermissions(dto.permissions);
    let blocked = false;
    if (dto.status === 'BLOCKED' && user.status !== PlatformUserStatus.BLOCKED) {
      user.block();
      blocked = true;
    } else if (dto.status === 'ACTIVE' && user.status === PlatformUserStatus.BLOCKED) {
      user.unblock();
    }

    const shared =
      dto.mailboxAddresses !== undefined
        ? await this.checkSharedAddresses(dto.mailboxAddresses, user.email.value)
        : undefined;

    await this.users.update(user);
    if (shared !== undefined) await this.mailbox.saveProfile(user.id, { extraAddresses: shared });
    if (blocked) await this.refreshTokens.revokeAllForUser(user.id);
    this.principals.invalidate(user.id);
    const profile = await this.mailbox.getProfile(user.id);
    return { ...PlatformUserResponse.from(user), mailboxAddresses: profile.extraAddresses };
  }

  async resetPassword(
    id: string,
    dto: ResetTeamPasswordDto,
    actorId: string,
  ): Promise<TeamMemberWithPasswordResponse> {
    if (id === actorId) throw PlatformCannotChangeSelf('reset the password of');
    const user = await this.get(id);
    const generated = dto.password ? null : generateTemporaryPassword();
    const raw = RawPassword.create(dto.password ?? (generated as string));
    user.resetPassword(PasswordHash.fromHash(await this.hasher.hash(raw.value)));
    await this.users.update(user);
    await this.refreshTokens.revokeAllForUser(user.id);
    this.principals.invalidate(user.id);
    const profile = await this.mailbox.getProfile(user.id);
    return {
      member: { ...PlatformUserResponse.from(user), mailboxAddresses: profile.extraAddresses },
      temporaryPassword: generated,
    };
  }

  async remove(id: string, actorId: string): Promise<void> {
    if (id === actorId) throw PlatformCannotChangeSelf('remove');
    const user = await this.get(id);
    if (
      user.isSuperAdmin() &&
      user.status === PlatformUserStatus.ACTIVE &&
      (await this.users.countActiveSuperAdmins()) <= 1
    ) {
      throw PlatformLastSuperAdmin();
    }
    user.markDeleted();
    await this.users.update(user);
    await this.refreshTokens.revokeAllForUser(user.id);
    this.principals.invalidate(user.id);
  }

  private async get(id: string): Promise<PlatformUser> {
    const user = await this.users.findById(id);
    if (!user) {
      throw new NotFoundException({
        code: 'PLATFORM_USER_NOT_FOUND',
        message: 'Team member not found.',
      });
    }
    return user;
  }
}
