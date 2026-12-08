import { PlatformUser } from '../entities/platform-user';

export const PLATFORM_USER_REPOSITORY = Symbol('PlatformUserRepository');

/** Cross-tenant: keyed by global email / id (NO organizationId). */
export interface PlatformUserRepository {
  findById(id: string): Promise<PlatformUser | null>;
  findByEmail(email: string): Promise<PlatformUser | null>;
  update(user: PlatformUser): Promise<void>;
  /** TEAM-1 */
  list(): Promise<PlatformUser[]>;
  /** Inserts the user; reuses (revives) a removed account with the same email. */
  create(user: PlatformUser): Promise<PlatformUser>;
  /** Number of ACTIVE, not-removed SUPER_ADMINs. */
  countActiveSuperAdmins(): Promise<number>;
}
