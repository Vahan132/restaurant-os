import createNextIntlPlugin from 'next-intl/plugin';

// Point next-intl at our request config (locale resolved from a cookie — no URL prefix).
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Served on {slug}.artrestos.am (cloud) and the hub LAN IP under this basePath.
const basePath = '/pos';

/** @type {import('next').NextConfig} */
const nextConfig = {
  // HUB-NATIVE: the Windows (no-Docker) hub bundle builds a self-contained
  // server (api/windows-native/build-bundle.ps1). Every other build is unchanged.
  output: process.env.NEXT_OUTPUT === 'standalone' ? 'standalone' : undefined,
  basePath,
  assetPrefix: basePath,
  // Expose the basePath to client code so non-React hard redirects (e.g. the
  // 401 -> /login bounce in the axios mutator) can prefix it correctly.
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  reactStrictMode: true,
};

export default withNextIntl(nextConfig);
