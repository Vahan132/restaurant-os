import Constants from 'expo-constants';

/**
 * Build-time defaults. The API URL can be changed on the device at enrollment
 * (Settings → Server), so a wrong/missing default never bricks a build.
 */
const extra = (Constants.expoConfig?.extra ?? {}) as { apiBaseUrl?: string };

export const DEFAULT_API_BASE_URL: string = (
  extra.apiBaseUrl ||
  process.env.EXPO_PUBLIC_API_BASE_URL ||
  ''
).replace(/\/+$/, '');

export const APP_VERSION: string = Constants.expoConfig?.version ?? '1.0.0';
