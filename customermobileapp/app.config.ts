import type { ExpoConfig, ConfigContext } from 'expo/config';

/**
 * App config.
 *
 * Brand: ArtRestOS guest app (`am.artrestos.app`). Icons/splash come from the
 * ArtRestOS logo kit v1 (terracotta variants).
 *
 * `EXPO_PUBLIC_API_BASE_URL` is read from the environment and surfaced to runtime code
 * via `expo-constants` (`Constants.expoConfig.extra.apiBaseUrl`). It is also directly
 * readable as `process.env.EXPO_PUBLIC_API_BASE_URL` because of the EXPO_PUBLIC_ prefix;
 * exposing it through `extra` as well gives a single typed accessor (see src/config.ts).
 */
// Paste the ID printed by `eas init` here (docs/mobile-apps-build.md, A3).
// EAS_PROJECT_ID in the environment overrides it.
const EAS_PROJECT_ID = '8b1303bf-93b2-4221-8f10-3695360f2944';
const projectId = process.env.EAS_PROJECT_ID || EAS_PROJECT_ID || undefined;

// TestFlight / Play / APK builds talk only to https://api.artrestos.am, so plain
// http is allowed only in development builds and local `expo start`.
const storeBuild = ['preview', 'production'].includes(process.env.EAS_BUILD_PROFILE ?? '');

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'ArtRestOS',
  slug: 'artrestos',
  scheme: 'artrestos',
  version: '1.0.0',
  icon: './assets/icon.png',
  backgroundColor: '#1B1914',
  orientation: 'portrait',
  userInterfaceStyle: 'dark',
  newArchEnabled: true,
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'am.artrestos.app',
    buildNumber: '1',
    infoPlist: {
      ITSAppUsesNonExemptEncryption: false,
      NSAppTransportSecurity: storeBuild
        ? { NSAllowsLocalNetworking: true }
        : { NSAllowsArbitraryLoads: true },
    },
    usesAppleSignIn: true, // CX-APP-2: Apple sign-in entitlement (dev build)
  },
  android: {
    package: 'am.artrestos.app',
    versionCode: 1,
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#BE4D2B' },
    edgeToEdgeEnabled: true,
    // expo-camera only scans QR codes — no audio recording.
    blockedPermissions: ['android.permission.RECORD_AUDIO'],
  },
  web: {
    bundler: 'metro',
    output: 'static',
    favicon: './assets/favicon.png',
  },
  plugins: [
    'expo-router',
    [
      'expo-splash-screen',
      { image: './assets/splash-icon.png', imageWidth: 288, backgroundColor: '#BE4D2B', resizeMode: 'contain' },
    ],
    ['expo-build-properties', { android: { usesCleartextTraffic: !storeBuild } }],
    'expo-localization',
    'expo-secure-store',
    'expo-apple-authentication',
    'expo-web-browser',
    // ORDER-4: table-QR scanner. The camera permission string is shown on first scan.
    [
      'expo-camera',
      {
        cameraPermission: 'Allow $(PRODUCT_NAME) to use the camera to scan table QR codes.',
        microphonePermission: false,
        recordAudioAndroid: false,
      },
    ],
  ],
  experiments: {
    typedRoutes: true,
  },
  extra: {
    ...(projectId ? { eas: { projectId } } : {}),
    // Single typed source of the API base URL for runtime (see src/config.ts).
    apiBaseUrl: process.env.EXPO_PUBLIC_API_BASE_URL ?? '',
    // Google OAuth client IDs (expo-auth-session). Set the EXPO_PUBLIC_GOOGLE_* env
    // vars from your Google Cloud OAuth credentials; blank → the Google button errors
    // gracefully (OTP/Apple still work). See README.
    googleIosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID ?? '',
    googleAndroidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID ?? '',
    googleWebClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? '',
  },
});
