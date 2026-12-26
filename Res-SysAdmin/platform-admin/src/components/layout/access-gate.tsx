"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { platformAuthControllerMe } from "@/api/generated/endpoints/platform-auth/platform-auth";
import { Card, CardBody } from "@/components/ui/primitives";
import { canOpen, ROUTE_ACCESS } from "@/lib/permissions";
import { useAuthStore } from "@/stores/auth-store";

/** First page this user may open (for "/" when they can't see the dashboard). */
function firstAllowed(user: Parameters<typeof canOpen>[0]): string {
  const hit = ROUTE_ACCESS.find(
    (r) => r.prefix !== "/" && r.prefix !== "/account" && canOpen(user, r.prefix),
  );
  return hit?.prefix ?? "/account";
}

/**
 * TEAM-1 — keeps the signed-in admin's permissions fresh (re-reads /me every
 * minute and on focus), sends anyone with a temporary password to set their own,
 * and shows a "no access" note on pages outside their permissions. The API
 * enforces the same rules; this only keeps the UI honest.
 */
export function AccessGate({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const user = useAuthStore((s) => s.platformUser);
  const setPlatformUser = useAuthStore((s) => s.setPlatformUser);

  const me = useQuery({
    queryKey: ["platform", "me"],
    queryFn: () => platformAuthControllerMe(),
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
  });

  useEffect(() => {
    if (me.data) setPlatformUser(me.data);
  }, [me.data, setPlatformUser]);

  const mustChange = Boolean(user?.mustChangePassword);
  const allowed = !user || canOpen(user, pathname);

  useEffect(() => {
    if (!user) return;
    if (mustChange && pathname !== "/account") router.replace("/account");
    else if (!mustChange && pathname === "/" && !canOpen(user, "/"))
      router.replace(firstAllowed(user));
  }, [user, mustChange, pathname, router]);

  if (mustChange && pathname !== "/account") return null;
  if (!allowed) {
    if (pathname === "/") return null; // redirecting to the first allowed page
    return (
      <Card className="mx-auto mt-10 max-w-lg">
        <CardBody className="space-y-2 text-center">
          <p className="text-base font-semibold text-gray-900">
            You don&apos;t have access to this page
          </p>
          <p className="text-sm text-gray-500">Ask a super admin to give you access in Team.</p>
          <Link
            href={firstAllowed(user)}
            className="text-sm font-medium text-brand-700 hover:underline"
          >
            Go to a page you can open
          </Link>
        </CardBody>
      </Card>
    );
  }
  return <>{children}</>;
}
