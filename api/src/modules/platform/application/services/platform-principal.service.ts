import { Inject, Injectable } from '@nestjs/common';
import { PlatformUser } from '../../domain/entities/platform-user';
import {
  PLATFORM_USER_REPOSITORY,
  PlatformUserRepository,
} from '../../domain/repositories/platform-user.repository';

const TTL_MS = 10_000;

/**
 * TEAM-1 — loads the platform admin behind a request so the guard can check
 * status and permissions on every call (a blocked or removed member is cut off
 * within seconds, not when their token expires). Cached briefly per process;
 * team changes invalidate the entry immediately.
 */
@Injectable()
export class PlatformPrincipalService {
  private readonly cache = new Map<string, { at: number; user: PlatformUser | null }>();

  constructor(@Inject(PLATFORM_USER_REPOSITORY) private readonly users: PlatformUserRepository) {}

  async load(id: string): Promise<PlatformUser | null> {
    const hit = this.cache.get(id);
    if (hit && Date.now() - hit.at < TTL_MS) return hit.user;
    const user = await this.users.findById(id);
    if (this.cache.size > 500) this.cache.clear();
    this.cache.set(id, { at: Date.now(), user });
    return user;
  }

  invalidate(id: string): void {
    this.cache.delete(id);
  }
}
