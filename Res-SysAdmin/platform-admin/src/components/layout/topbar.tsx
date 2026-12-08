"use client";

import Link from "next/link";
import { useAuthStore } from "@/stores/auth-store";
import { Button } from "@/components/ui/primitives";
import { useLogout } from "@/hooks/use-auth";
import { useMobileNavStore } from "@/stores/mobile-nav-store";
import { roleLabel } from "@/lib/permissions";

export function Topbar() {
  const user = useAuthStore((s) => s.platformUser);
  const { logout, loading } = useLogout();
  const toggleNav = useMobileNavStore((s) => s.toggle);

  return (
    <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-gray-200 bg-white px-3 sm:px-6">
      <button
        type="button"
        onClick={toggleNav}
        className="-ml-1 rounded-md p-2 text-gray-600 hover:bg-gray-100 md:hidden"
        aria-label="Open menu"
      >
        <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden>
          <path
            fillRule="evenodd"
            d="M2 4.75A.75.75 0 0 1 2.75 4h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 4.75Zm0 5.25a.75.75 0 0 1 .75-.75h14.5a.75.75 0 0 1 0 1.5H2.75A.75.75 0 0 1 2 10Zm.75 4.5a.75.75 0 0 0 0 1.5h14.5a.75.75 0 0 0 0-1.5H2.75Z"
            clipRule="evenodd"
          />
        </svg>
      </button>
      <div className="hidden md:block" />
      <div className="flex min-w-0 items-center gap-2 sm:gap-4">
        <div className="hidden min-w-0 text-right sm:block">
          <p className="text-sm font-medium text-gray-900">{user?.fullName ?? "—"}</p>
          <p className="text-xs text-gray-500">
            {user?.email}
            {user?.role ? ` · ${roleLabel(user.role)}` : ""}
          </p>
        </div>
        <Link
          href="/account"
          className="whitespace-nowrap text-sm font-medium text-gray-600 hover:text-gray-900 hover:underline"
        >
          Change password
        </Link>
        <Button variant="secondary" size="sm" onClick={() => logout()} loading={loading}>
          Log out
        </Button>
      </div>
    </header>
  );
}
