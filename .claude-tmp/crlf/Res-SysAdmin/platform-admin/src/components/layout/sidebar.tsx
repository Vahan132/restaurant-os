"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import brandMark from "@/assets/brand/mark.svg";
import { useMobileNavStore } from "@/stores/mobile-nav-store";
import { useAuthStore } from "@/stores/auth-store";
import { canOpen } from "@/lib/permissions";

const NAV = [
  { href: "/", label: "Dashboard", exact: true },
  { href: "/organizations", label: "Organizations" },
  { href: "/plans", label: "Plans" },
  { href: "/subscriptions", label: "Subscriptions" },
  { href: "/users", label: "Users" },
  { href: "/monitoring", label: "Monitoring" },
  { href: "/payments", label: "Payments" },
  { href: "/attributes", label: "Attributes" },
  { href: "/catalog", label: "Catalog" },
  { href: "/content", label: "Content" },
  { href: "/ai", label: "AI & translation" },
  { href: "/mailbox", label: "Mailbox" },
  { href: "/email", label: "Email" },
  { href: "/team", label: "Team" },
];

export function Sidebar() {
  const pathname = usePathname();
  const user = useAuthStore((s) => s.platformUser);
  // TEAM-1: only the sections this admin may open (Team is super-admin only).
  const nav = NAV.filter((item) => canOpen(user, item.href));
  const mobileOpen = useMobileNavStore((s) => s.open);
  const setMobileOpen = useMobileNavStore((s) => s.setOpen);

  // Close the off-canvas menu after navigating.
  useEffect(() => {
    setMobileOpen(false);
  }, [pathname, setMobileOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen, setMobileOpen]);

  const content = (
    <>
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-gray-100 px-4">
        <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={brandMark.src} alt="ArtRestOS" className="h-6 w-auto" />
          Platform Admin
        </span>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-md p-1.5 text-xl leading-none text-gray-500 hover:bg-gray-100 md:hidden"
          aria-label="Close menu"
        >
          ×
        </button>
      </div>
      <nav className="min-h-0 flex-1 space-y-1 overflow-y-auto p-3">
        {nav.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={[
                "block rounded-md px-3 py-2 text-sm font-medium",
                active
                  ? "bg-brand-50 text-brand-700"
                  : "text-gray-600 hover:bg-gray-50 hover:text-gray-900",
              ].join(" ")}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-gray-100 p-3 text-xs text-gray-400">Internal tool</div>
    </>
  );

  return (
    <>
      <aside className="hidden h-full w-56 shrink-0 flex-col border-r border-gray-200 bg-white md:flex">
        {content}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div
            className="absolute inset-0 bg-black/30"
            onClick={() => setMobileOpen(false)}
            aria-hidden
          />
          <aside className="relative flex h-[100dvh] w-64 max-w-[85vw] flex-col bg-white shadow-xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
