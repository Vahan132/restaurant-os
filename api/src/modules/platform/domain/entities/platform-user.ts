import { AggregateRoot } from '../../../../shared/domain/aggregate-root';
// Reuse identity's pure value objects (spec-sanctioned).
import { Email } from '../../../identity/domain/value-objects/email';
import { PasswordHash } from '../../../identity/domain/value-objects/password-hash';
import {
  PlatformUserAlreadyBlockedError,
  PlatformUserNotActiveError,
  PlatformUserNotBlockedError,
} from '../platform.errors';
import { grants, normalizePermissions } from '../platform-permissions';

export enum PlatformRole {
  SUPER_ADMIN = 'SUPER_ADMIN',
  SUPPORT = 'SUPPORT',
}

export enum PlatformUserStatus {
  ACTIVE = 'ACTIVE',
  BLOCKED = 'BLOCKED',
}

export interface PlatformUserProps {
  email: Email;
  passwordHash: PasswordHash;
  fullName: string;
  role: PlatformRole;
  status: PlatformUserStatus;
  /** TEAM-1: section permissions (ignored for SUPER_ADMIN). */
  permissions: string[];
  /** TEAM-1: must set a new password before doing anything else. */
  mustChangePassword: boolean;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

/**
 * PlatformUser aggregate — a CROSS-TENANT super-admin. Has NO organizationId and
 * never collides with tenant data; authenticated with separate secrets.
 */
export class PlatformUser extends AggregateRoot<string> {
  private props: PlatformUserProps;

  private constructor(id: string, props: PlatformUserProps) {
    super(id);
    this.props = props;
  }

  static reconstitute(id: string, props: PlatformUserProps): PlatformUser {
    return new PlatformUser(id, props);
  }

  /**
   * TEAM-1 — a new team member created by a super admin. Starts active with a
   * temporary password that must be changed at first sign-in.
   */
  static create(
    id: string,
    input: {
      email: Email;
      passwordHash: PasswordHash;
      fullName: string;
      role: PlatformRole;
      permissions: string[];
    },
    now: Date = new Date(),
  ): PlatformUser {
    return new PlatformUser(id, {
      email: input.email,
      passwordHash: input.passwordHash,
      fullName: input.fullName.trim(),
      role: input.role,
      status: PlatformUserStatus.ACTIVE,
      permissions: input.role === PlatformRole.SUPER_ADMIN ? [] : normalizePermissions(input.permissions),
      mustChangePassword: true,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    });
  }

  get email(): Email {
    return this.props.email;
  }
  get passwordHash(): PasswordHash {
    return this.props.passwordHash;
  }
  get fullName(): string {
    return this.props.fullName;
  }
  get role(): PlatformRole {
    return this.props.role;
  }
  get status(): PlatformUserStatus {
    return this.props.status;
  }
  get permissions(): string[] {
    return [...this.props.permissions];
  }
  get mustChangePassword(): boolean {
    return this.props.mustChangePassword;
  }
  get deletedAt(): Date | null {
    return this.props.deletedAt;
  }
  get lastLoginAt(): Date | null {
    return this.props.lastLoginAt;
  }
  get createdAt(): Date {
    return this.props.createdAt;
  }
  get updatedAt(): Date {
    return this.props.updatedAt;
  }

  isDeleted(): boolean {
    return this.props.deletedAt !== null;
  }

  isActive(): boolean {
    return this.props.status === PlatformUserStatus.ACTIVE && !this.isDeleted();
  }

  private touch(): void {
    this.props.updatedAt = new Date();
  }

  block(): void {
    if (this.props.status === PlatformUserStatus.BLOCKED) {
      throw new PlatformUserAlreadyBlockedError();
    }
    this.props.status = PlatformUserStatus.BLOCKED;
    this.touch();
  }

  unblock(): void {
    if (this.props.status !== PlatformUserStatus.BLOCKED) {
      throw new PlatformUserNotBlockedError();
    }
    this.props.status = PlatformUserStatus.ACTIVE;
    this.touch();
  }

  /** Own password change — also clears a pending forced change. */
  changePassword(passwordHash: PasswordHash): void {
    this.props.passwordHash = passwordHash;
    this.props.mustChangePassword = false;
    this.touch();
  }

  isSuperAdmin(): boolean {
    return this.props.role === PlatformRole.SUPER_ADMIN;
  }

  /** TEAM-1 — SUPER_ADMIN can do everything; others need the permission. */
  can(permission: string): boolean {
    return this.isSuperAdmin() || grants(this.props.permissions, permission);
  }

  rename(fullName: string): void {
    this.props.fullName = fullName.trim();
    this.touch();
  }

  setRole(role: PlatformRole): void {
    this.props.role = role;
    if (role === PlatformRole.SUPER_ADMIN) this.props.permissions = [];
    this.touch();
  }

  setPermissions(permissions: string[]): void {
    this.props.permissions =
      this.props.role === PlatformRole.SUPER_ADMIN ? [] : normalizePermissions(permissions);
    this.touch();
  }

  /** An admin set a temporary password: the user must replace it at sign-in. */
  resetPassword(passwordHash: PasswordHash): void {
    this.props.passwordHash = passwordHash;
    this.props.mustChangePassword = true;
    this.touch();
  }

  markDeleted(at: Date = new Date()): void {
    this.props.deletedAt = at;
    this.touch();
  }

  recordLogin(at: Date = new Date()): void {
    if (!this.isActive()) {
      throw new PlatformUserNotActiveError();
    }
    this.props.lastLoginAt = at;
    this.touch();
  }
}
