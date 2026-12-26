import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * ArtRestOS Staff — one app for waiters, cashiers (POS), hosts (reservations)
 * and kitchen displays. The device mode is chosen at enrollment.
 *
 * EXPO_PUBLIC_API_BASE_URL is the default server (can be changed on the device
 * at enrollment). EAS_PROJECT_ID is filled by `eas init` (see BUILD.md).
 */
// Paste the ID printed by `eas init` here (docs/mobile-apps-build.md, A3).
// EAS_PROJECT_ID in the environment overrides it.
const EAS_PROJECT_ID = 'c2619ad2-7697-4921-9adf-caf3e38b4b2a';
const projectId = process.env.EAS_PROJECT_ID || EAS_PROJECT_ID || undefined;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'ArtRestOS Staff',
  slug: 'artrestos-staff',
  scheme: 'artrestosstaff',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#23201A',
  newArchEnabled: true,
  ios: {
    bundleIdentifier: 'am.artrestos.staff',
    buildNumber: '1',
    supportsTablet: true,
    requireFullScreen: false,
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      // Local hubs on the restaurant LAN are plain http.
      NSAppTransportSecurity: {
        NSAllowsArbitraryLoads: true,
        NSAllowsLocalNetworking: true,
      },
      NSLocalNetworkUsageDescription:
        'ArtRestOS Staff connects to the restaurant’s local hub on this network.',
    },
  },
  android: {
    package: 'am.artrestos.staff',
    versionCode: 1,
    adaptiveIcon: {
      foregroundImage: './assets/adaptive-icon.png',
      backgroundColor: '#23201A',
    },
    edgeToEdgeEnabled: true,
    permissions: ['android.permission.VIBRATE'],
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  web: { bundler: 'metro', output: 'single', favicon: './assets/favicon.png' },
  plugins: [
    'expo-router',
    'expo-localization',
    'expo-secure-store',
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 200, backgroundColor: '#23201A', resizeMode: 'contain' },
    ],
    [
      'expo-build-properties',
      {
        android: { usesCleartextTraffic: true },
      },
    ],
  ],
  experiments: { typedRoutes: false },
  extra: {
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? '',
    ...(projectId ? { eas: { projectId } } : {}),
  },
  ...(projectId ? { updates: { url: `https://u.expo.dev/${projectId}` }, runtimeVersion: { policy: 'appVersion' } } : {}),
});
