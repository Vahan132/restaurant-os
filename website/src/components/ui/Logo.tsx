import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/cn";
import { site } from "@/config/site";
import logoLight from "@/assets/brand/logo-horizontal.svg";
import logoDark from "@/assets/brand/logo-horizontal-dark.svg";

/**
 * ArtRestOS horizontal logo (logo kit v1, outlined SVG — no fonts needed).
 * `variant="dark"` is for ink/dark backgrounds.
 */
export function Logo({ className, variant = "light" }: { className?: string; variant?: "light" | "dark" }) {
  const t = useTranslations("nav");
  const src = variant === "dark" ? logoDark : logoLight;
  return (
    <Link
      href="/"
      aria-label={t("homeAria", { brand: site.name })}
      className={cn("group inline-flex items-center", className)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src.src}
        alt={site.name}
        width={170}
        height={30}
        className="h-[30px] w-auto transition-opacity duration-base group-hover:opacity-85"
      />
    </Link>
  );
}
