import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import {
  PASSWORD_HASHER,
  PasswordHasher,
} from '../../../identity/application/ports/password-hasher';
import { PasswordHash } from '../../../identity/domain/value-objects/password-hash';
import { RawPassword } from '../../../identity/domain/value-objects/raw-password';
import { PlatformUser } from '../../domain/entities/platform-user';
import {
  PLATFORM_USER_REPOSITORY,
  PlatformUserRepository,
} from '../../domain/repositories/platform-user.repository';
import {
  PlatformAccountBlocked,
  PlatformInvalidCredentials,
  PlatformSamePassword,
  PlatformWrongCurrentPassword,
} from '../application.errors';
import {
  PLATFORM_REFRESH_TOKEN_REPOSITORY,
  PlatformRefreshTokenRepository,
} from '../ports/platform-refresh-token.repository';
import { PlatformTokenIssuer } from '../services/platform-token-issuer';

export interface PlatformChangePasswordInput {
  userId: string;
  currentPassword: string;
  newPassword: string;
}

export interface PlatformChangePasswordOutput {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: PlatformUser;
}

/**
 * PLATFORM-PW-1 — a platform admin changes their own password. Requires the
 * current password; signs out every other session (all refresh tokens revoked)
 * and returns a fresh token pair for this one.
 */
@Injectable()
export class PlatformChangePasswordUseCase implements UseCase<
  PlatformChangePasswordInput,
  PlatformChangePasswordOutput
> {
  constructor(
    @Inject(PLATFORM_USER_REPOSITORY) private readonly users: PlatformUserRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(PLATFORM_REFRESH_TOKEN_REPOSITORY)
    private readonly refreshTokens: PlatformRefreshTokenRepository,
    private readonly issuer: PlatformTokenIssuer,
  ) {}

  async execute(input: PlatformChangePasswordInput): Promise<PlatformChangePasswordOutput> {
    const user = await this.users.findById(input.userId);
    if (!user || user.isDeleted()) {
      throw PlatformInvalidCredentials();
    }
    if (!user.isActive()) {
      throw PlatformAccountBlocked();
    }
    if (!(await this.hasher.verify(user.passwordHash.value, input.currentPassword))) {
      throw PlatformWrongCurrentPassword();
    }
    if (input.currentPassword === input.newPassword) {
      throw PlatformSamePassword();
    }
    const raw = RawPassword.create(input.newPassword);
    user.changePassword(PasswordHash.fromHash(await this.hasher.hash(raw.value)));
    await this.users.update(user);
    await this.refreshTokens.revokeAllForUser(user.id);
    const tokens = await this.issuer.issueFor(user);
    return { ...tokens, user };
  }
}
