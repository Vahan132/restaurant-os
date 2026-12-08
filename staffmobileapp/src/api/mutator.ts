import axios, {
  AxiosError,
  type AxiosRequestConfig,
  type AxiosResponse,
  type InternalAxiosRequestConfig,
} from 'axios';
import { useAuthStore } from '@/stores/auth';
import { useBranchStore } from '@/stores/branch';
import { resolveApiBaseUrl } from '@/stores/endpoint';
import { getDeviceSecret } from '@/stores/device';
import { attachAxios } from '@/lib/monitor';

/**
 * Axios mutator used by every orval-generated hook (ported from the POS web app):
 *  - baseURL resolved per request (cloud or Local hub)
 *  - Bearer token, X-Branch-Id and X-Device-Secret headers
 *  - unwraps the { data } success envelope
 *  - normalizes errors to { code, message, status, details }
 *  - on 401: one shared /auth/refresh, retry; otherwise clear the session
 *    (the root gate then shows the staff-picker login).
 */

export interface ApiError {
  code: string;
  message: string;
  status?: number;
  details?: unknown;
}

export const axiosInstance = axios.create({
  headers: { 'Content-Type': 'application/json' },
  timeout: 20_000,
});

// MONITOR-1: before the app's own interceptors, so the raw error (status +
// X-Request-Id) is seen; reports 5xx / network failures, keeps breadcrumbs.
attachAxios(axiosInstance);

axiosInstance.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  config.baseURL = resolveApiBaseUrl();
  const token = useAuthStore.getState().accessToken;
  if (token && !config.headers.has?.('Authorization')) {
    config.headers.set?.('Authorization', `Bearer ${token}`);
  }
  const branchId = useBranchStore.getState().activeBranchId;
  if (branchId && !config.headers.has?.('X-Branch-Id')) {
    config.headers.set?.('X-Branch-Id', branchId);
  }
  const deviceSecret = getDeviceSecret();
  if (deviceSecret && !config.headers.has?.('X-Device-Secret')) {
    config.headers.set?.('X-Device-Secret', deviceSecret);
  }
  return config;
});

export function unwrap<T>(response: AxiosResponse | { data: unknown }): T {
  const body = response.data;
  if (body && typeof body === 'object' && !Array.isArray(body) && 'data' in body) {
    return (body as { data: T }).data;
  }
  return body as T;
}

let refreshPromise: Promise<string | null> | null = null;

function isAuthEndpoint(url?: string): boolean {
  if (!url) return false;
  return (
    url.includes('/auth/refresh') ||
    url.includes('/auth/login') ||
    url.includes('/auth/pin-login') ||
    url.includes('/auth/logout')
  );
}

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return null;
  try {
    const res = await axios.post(`${resolveApiBaseUrl()}/auth/refresh`, { refreshToken });
    const data = (res.data?.data ?? res.data) as { accessToken?: string; refreshToken?: string };
    if (!data?.accessToken) return null;
    useAuthStore.getState().setTokens(data.accessToken, data.refreshToken ?? refreshToken);
    return data.accessToken;
  } catch {
    return null;
  }
}

export function normalizeError(error: unknown): ApiError {
  if (axios.isAxiosError(error)) {
    const axErr = error as AxiosError<{ code?: string; message?: string | string[]; details?: unknown }>;
    const body = axErr.response?.data;
    const rawMessage = Array.isArray(body?.message) ? body?.message.join(', ') : body?.message;
    let message = rawMessage ?? axErr.message ?? 'Something went wrong. Please try again.';
    if (!axErr.response) {
      message = 'Cannot reach the server. Check the connection and server address.';
    }
    return {
      code: body?.code ?? axErr.code ?? 'UNKNOWN_ERROR',
      message,
      status: axErr.response?.status,
      details: body?.details,
    };
  }
  if (error && typeof error === 'object' && 'code' in error && 'message' in error) {
    return error as ApiError;
  }
  return { code: 'UNKNOWN_ERROR', message: 'Something went wrong. Please try again.' };
}

export const apiRequest = async <T>(
  config: AxiosRequestConfig,
  options?: AxiosRequestConfig,
): Promise<T> => {
  try {
    const response = await axiosInstance({
      ...config,
      ...options,
      headers: { ...(config.headers ?? {}), ...(options?.headers ?? {}) },
    });
    return unwrap<T>(response);
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const original = error.config as (AxiosRequestConfig & { _retried?: boolean }) | undefined;
      if (original && !original._retried && !isAuthEndpoint(original.url)) {
        original._retried = true;
        refreshPromise = refreshPromise ?? refreshAccessToken();
        const newToken = await refreshPromise;
        refreshPromise = null;
        if (newToken) {
          try {
            original.headers = { ...(original.headers ?? {}), Authorization: `Bearer ${newToken}` };
            const retry = await axiosInstance(original);
            return unwrap<T>(retry);
          } catch (retryErr) {
            throw normalizeError(retryErr);
          }
        }
        useAuthStore.getState().clear();
      }
    }
    throw normalizeError(error);
  }
};

export default apiRequest;
