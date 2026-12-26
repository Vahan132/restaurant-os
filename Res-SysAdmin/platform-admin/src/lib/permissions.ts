import type { PlatformUserResponse } from "@/api/generated/model";

/**
 * TEAM-1 — client-side view of platform permissions. The API enforces them on
 * every request; this only hides what a member can't open and explains why.
 * "<section>.manage" implies "<section>.view"; SUPER_ADMIN has everything.
 */

export function isSuperAdmin(user: PlatformUserResponse | null | undefined): boolean {
  return user?.role === "SUPER_ADMIN";
}

export function can(user: PlatformUserResponse | null | undefined, permission: string): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  const granted = user.permissions ?? [];
  if (granted.includes(permission)) return true;
  return permission.endsWith(".view") && granted.includes(permission.replace(/\.view$/, ".manage"));
}

export function canAny(
  user: PlatformUserResponse | null | undefined,
  permissions: string[],
): boolean {
  return permissions.some((p) => can(user, p));
}

/** What each page needs to open. `null` = super admins only. */
export const ROUTE_ACCESS: Array<{ prefix: string; anyOf: string[] | null; exact?: boolean }> = [
  { prefix: "/", anyOf: ["dashboard.view"], exact: true },
  { prefix: "/organizations", anyOf: ["organizations.view"] },
  { prefix: "/plans", anyOf: ["plans.view"] },
  { prefix: "/subscriptions", anyOf: ["organizations.view"] },
  { prefix: "/users", anyOf: ["users.view"] },
  { prefix: "/monitoring", anyOf: ["monitoring.view"] },
  { prefix: "/payments", anyOf: ["organizations.view"] },
  { prefix: "/attributes", anyOf: ["attributes.view"] },
  { prefix: "/catalog", anyOf: ["catalog.view"] },
  { prefix: "/content", anyOf: ["content.view"] },
  { prefix: "/ai", anyOf: ["ai.view"] },
  { prefix: "/mailbox", anyOf: ["mailbox.view"] },
  { prefix: "/email", anyOf: ["email.view"] },
  { prefix: "/team", anyOf: null },
  { prefix: "/account", anyOf: [] },
];

export function routeAccess(pathname: string) {
  return ROUTE_ACCESS.find((r) =>
    r.exact ? pathname === r.prefix : pathname === r.prefix || pathname.startsWith(`${r.prefix}/`),
  );
}

export function canOpen(user: PlatformUserResponse | null | undefined, pathname: string): boolean {
  const rule = routeAccess(pathname);
  if (!rule) return isSuperAdmin(user);
  if (rule.anyOf === null) return isSuperAdmin(user);
  return rule.anyOf.length === 0 || canAny(user, rule.anyOf);
}

export function roleLabel(role?: string | null): string {
  return role === "SUPER_ADMIN" ? "Super admin" : role === "SUPPORT" ? "Team member" : (role ?? "");
}
