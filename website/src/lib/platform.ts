/**
 * URLs of the sibling platform apps, from env. Each may contain `{slug}` —
 * every restaurant runs its apps on its own subdomain
 * (https://{slug}.artrestos.am/admin, /pos, /kitchen) — so call
 * {@link platformUrlsFor} with the restaurant slug.
 */
export const platformUrls = {
  admin: process.env.NEXT_PUBLIC_ADMIN_URL ?? "",
  pos: process.env.NEXT_PUBLIC_POS_URL ?? "",
  kds: process.env.NEXT_PUBLIC_KDS_URL ?? "",
};

/** {@link platformUrls} with `{slug}` filled in; entries needing a slug are blank without one. */
export function platformUrlsFor(slug: string): typeof platformUrls {
  const fill = (tpl: string) =>
    tpl.includes("{slug}") ? (slug ? tpl.replaceAll("{slug}", slug) : "") : tpl;
  return {
    admin: fill(platformUrls.admin),
    pos: fill(platformUrls.pos),
    kds: fill(platformUrls.kds),
  };
}

/**
 * Build a customer storefront URL from NEXT_PUBLIC_CUSTOMER_URL_TEMPLATE,
 * substituting {slug} and {qr}. Works for both the path-based query template
 * ("https://{slug}.artrestos.am/qr-menu?qr={qr}") and the legacy subdomain/path form
 * ("http://{slug}.localhost:3004/{qr}"). With no qr, a dangling empty "?qr="
 * (or "&qr=") and any trailing slash left by {qr} are trimmed for a clean
 * preview.
 */
export function buildCustomerUrl(slug: string, qr = ""): string {
  const template =
    process.env.NEXT_PUBLIC_CUSTOMER_URL_TEMPLATE ??
    "https://{slug}.artrestos.am/qr-menu?qr={qr}";
  let url = template.replaceAll("{slug}", slug).replace("{qr}", qr);
  if (!qr) {
    url = url.replace(/[?&]qr=$/i, "").replace(/\/+$/, "");
  }
  return url;
}
