import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import customInstance from "@/lib/api-client";

/** SIGNUP-APPROVAL-1 — hand-written until the orval client is regenerated. */
export interface SignupReview {
  organizationId: string;
  organizationName: string;
  subscriptionStatus: string | null;
  planName: string | null;
  restaurantName: string | null;
  restaurantSlug: string | null;
  restaurantLanguage: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  ownerEmailVerified: boolean | null;
  ownerNotified: boolean | null;
}

const key = (orgId: string) => ["platform", "signup-review", orgId] as const;

export function useSignupReview(orgId: string, enabled = true) {
  return useQuery({
    queryKey: key(orgId),
    enabled,
    queryFn: () =>
      customInstance<SignupReview>({
        url: `/platform/organizations/${orgId}/signup-review`,
        method: "GET",
      }),
  });
}

export function useApproveSignup(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      customInstance<SignupReview>({
        url: `/platform/organizations/${orgId}/approve`,
        method: "POST",
      }),
    onSuccess: (r) => qc.setQueryData(key(orgId), r),
  });
}

/** SIGNUP-VERIFY-BYPASS-1 — confirm the owner's email for them (no link needed). */
export function useConfirmOwnerEmail(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () =>
      customInstance<SignupReview>({
        url: `/platform/organizations/${orgId}/confirm-owner-email`,
        method: "POST",
      }),
    onSuccess: (r) => qc.setQueryData(key(orgId), r),
  });
}
