import type { ConfigContext, ExpoConfig } from 'expo/config';

/**
 * ArtRestOS Staff — one app for waiters, cashiers (POS), hosts (reservations)
 * and kitchen displays. The device mode is chosen at enrollment.
 *
 * EXPO_PUBLIC_API_BASE_URL is the default server (can be changed on the device
 * at enrollment). EAS_PROJECT_ID is filled by `eas init` (see BUILD.md).
 */
const projectId = process.env.EAS_PROJECT_ID;

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'ArtRestOS Staff',
  slug: 'artrestos-staff',
  scheme: 'artrestosstaff',
  version: '1.0.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'dark',
  backgroundColor: '#121011',
  newArchEnabled: true,
  splash: {
    image: './assets/splash.png',
    resizeMode: 'contain',
    backgroundColor: '#121011',
  },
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
      backgroundColor: '#121011',
    },
    edgeToEdgeEnabled: true,
    permissions: ['android.permission.VIBRATE'],
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  web: { bundler: 'metro', output: 'single' },
  plugins: [
    'expo-router',
    'expo-localization',
    'expo-secure-store',
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 180, backgroundColor: '#121011', resizeMode: 'contain' },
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
