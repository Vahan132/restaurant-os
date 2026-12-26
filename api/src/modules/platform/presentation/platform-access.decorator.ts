import { SetMetadata } from '@nestjs/common';

/**
 * TEAM-1 — what a platform route requires, read by PlatformAuthGuard.
 *
 *  - section:       "<section>.view" for GET/HEAD, "<section>.manage" otherwise
 *  - anyOf:         at least one of the listed permissions
 *  - authenticated: any signed-in, active platform admin (own account routes)
 *  - superAdmin:    SUPER_ADMIN only
 *
 * A route WITHOUT this metadata is SUPER_ADMIN-only (fail closed), so a new
 * endpoint is never accidentally open to every team member.
 */
export type PlatformAccessSpec =
  | { kind: 'section'; section: string }
  | { kind: 'anyOf'; permissions: string[] }
  | { kind: 'authenticated' }
  | { kind: 'superAdmin' };

export const PLATFORM_ACCESS_KEY = 'platform:access';

/** Class or method: view on reads, manage on writes. */
export const PlatformSection = (section: string) =>
  SetMetadata(PLATFORM_ACCESS_KEY, { kind: 'section', section } satisfies PlatformAccessSpec);

/** Method: allowed with any one of these permissions. */
export const PlatformAnyOf = (...permissions: string[]) =>
  SetMetadata(PLATFORM_ACCESS_KEY, { kind: 'anyOf', permissions } satisfies PlatformAccessSpec);

/** Any signed-in platform admin (also allowed while a password change is pending). */
export const PlatformAuthenticated = () =>
  SetMetadata(PLATFORM_ACCESS_KEY, { kind: 'authenticated' } satisfies PlatformAccessSpec);

export const PlatformSuperAdminOnly = () =>
  SetMetadata(PLATFORM_ACCESS_KEY, { kind: 'superAdmin' } satisfies PlatformAccessSpec);

/** Permissions a request needs, or null when only a SUPER_ADMIN may call it. */
export function requiredPermissions(
  spec: PlatformAccessSpec | undefined,
  httpMethod: string,
): string[] | null {
  if (!spec || spec.kind === 'superAdmin') return null;
  if (spec.kind === 'authenticated') return [];
  if (spec.kind === 'anyOf') return spec.permissions;
  const read = httpMethod === 'GET' || httpMethod === 'HEAD';
  return [`${spec.section}.${read ? 'view' : 'manage'}`];
}
