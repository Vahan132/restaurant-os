/**
 * URL of the ArtRestOS website (signup, password reset). The admin runs on
 * {slug}.artrestos.am/admin, so the website is the parent domain. On a hub's
 * LAN address there is no website (returns null → links are hidden).
 * NEXT_PUBLIC_WEBSITE_URL overrides the derivation.
 */
export function websiteUrl(): string | null {
  const env = process.env.NEXT_PUBLIC_WEBSITE_URL?.trim();
  if (env) return env.replace(/\/+$/, '');
  if (typeof window === 'undefined') return null;
  const { hostname, protocol, port } = window.location;
  const m = /^[a-z0-9-]+\.(artrestos\.am|localhost)$/i.exec(hostname);
  if (!m) return null;
  return `${protocol}//${m[1]}${port ? `:${port}` : ''}`;
}
