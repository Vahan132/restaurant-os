import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import customInstance from "@/lib/api-client";
import type { PlatformUserResponse } from "@/api/generated/model";
import { useAuthStore } from "@/stores/auth-store";

/**
 * Hand-written hooks for EMAIL-1 (email settings) and PLATFORM-PW-1 (change
 * password) — the orval client isn't regenerated for these endpoints yet.
 */

export interface EmailSettings {
  enabled: boolean;
  provider: "RESEND";
  apiKeyConfigured: boolean;
  apiKeyLast4: string | null;
  encryptionAvailable: boolean;
  envKeyPresent: boolean;
  fromName: string;
  noReplyEmail: string;
  supportEmail: string;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  updatedAt: string | null;
}

export interface UpdateEmailSettings {
  enabled?: boolean;
  apiKey?: string;
  clearApiKey?: boolean;
  fromName?: string;
  noReplyEmail?: string;
  supportEmail?: string;
}

export interface TestEmailResult {
  ok: boolean;
  id: string | null;
  error: string | null;
}

const EMAIL_KEY = ["platform", "email-settings"] as const;

export function useEmailSettings() {
  return useQuery({
    queryKey: EMAIL_KEY,
    queryFn: () => customInstance<EmailSettings>({ url: "/platform/email-settings", method: "GET" }),
  });
}

export function useUpdateEmailSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: UpdateEmailSettings) =>
      customInstance<EmailSettings>({ url: "/platform/email-settings", method: "PUT", data }),
    onSuccess: (s) => qc.setQueryData(EMAIL_KEY, s),
  });
}

export function useSendTestEmail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (to: string) =>
      customInstance<TestEmailResult>({ url: "/platform/email-settings/test", method: "POST", data: { to } }),
    onSettled: () => qc.invalidateQueries({ queryKey: EMAIL_KEY }),
  });
}

interface TokensResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
  user: PlatformUserResponse;
}

/** Changes the password; the server signs out other sessions and returns new tokens for this one. */
export function useChangePassword() {
  const setSession = useAuthStore((s) => s.setSession);
  const setPlatformUser = useAuthStore((s) => s.setPlatformUser);
  return useMutation({
    mutationFn: (data: { currentPassword: string; newPassword: string }) =>
      customInstance<TokensResponse>({ url: "/platform/auth/change-password", method: "POST", data }),
    onSuccess: (r) => {
      setSession({ accessToken: r.accessToken, refreshToken: r.refreshToken });
      setPlatformUser(r.user);
    },
  });
}
