"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import brandMark from "@/assets/brand/mark.svg";

const NAV = [
  { href: "/", label: "Dashboard", exact: true },
  { href: "/organizations", label: "Organizations" },
  { href: "/plans", label: "Plans" },
  { href: "/subscriptions", label: "Subscriptions" },
  { href: "/users", label: "Users" },
  { href: "/payments", label: "Payments" },
  { href: "/attributes", label: "Attributes" },
  { href: "/catalog", label: "Catalog" },
  { href: "/email", label: "Email" },
];

export function Sidebar() {
  const pathname = usePathname();

  return (
    <aside className="flex h-screen w-56 shrink-0 flex-col border-r border-gray-200 bg-white">
      <div className="flex h-14 items-center border-b border-gray-100 px-4">
        <span className="flex items-center gap-2 text-sm font-semibold text-gray-900">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={brandMark.src} alt="ArtRestOS" className="h-6 w-auto" />
          Platform Admin
        </span>
      </div>
      <nav className="flex-1 space-y-1 p-3">
        {NAV.map((item) => {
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
    </aside>
  );
}
