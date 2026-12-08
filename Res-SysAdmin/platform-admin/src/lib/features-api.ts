import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import customInstance from "@/lib/api-client";

/** FEATURES-1 — hand-written until the orval client is regenerated. */
export interface FeatureDefinition {
  code: string;
  name: string;
  description: string;
  group: string;
}

export interface FeatureCatalog {
  features: FeatureDefinition[];
  core: string[];
  businessTypes?: string[];
  businessTypeDefaultOff?: Record<string, string[]>;
}

/** BIZTYPE-1 — kind of business (defaults + wording; the plan still limits). */
export type BusinessType = "RESTAURANT" | "BAR" | "ENTERTAINMENT" | "MIXED";

export const BUSINESS_TYPE_LABELS: Record<BusinessType, string> = {
  RESTAURANT: "Restaurant / café",
  BAR: "Bar / lounge",
  ENTERTAINMENT: "Entertainment venue",
  MIXED: "Mixed",
};

export interface OrganizationFeatureRow {
  code: string;
  inPlan: boolean;
  /** BIZTYPE-1: on by default for the business type. */
  typeDefault?: boolean;
  /** null = follow the plan. */
  override: boolean | null;
  enabled: boolean;
}

export interface OrganizationFeatures {
  planName: string | null;
  businessType?: BusinessType;
  features: OrganizationFeatureRow[];
}

export function useFeatureCatalog() {
  return useQuery({
    queryKey: ["platform", "features"],
    staleTime: 5 * 60_000,
    queryFn: () => customInstance<FeatureCatalog>({ url: "/platform/features", method: "GET" }),
  });
}

const orgKey = (orgId: string) => ["platform", "org-features", orgId] as const;

export function useOrganizationFeatures(orgId: string) {
  return useQuery({
    queryKey: orgKey(orgId),
    queryFn: () =>
      customInstance<OrganizationFeatures>({
        url: `/platform/organizations/${orgId}/features`,
        method: "GET",
      }),
  });
}

export function useSetOrganizationFeatures(orgId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { overrides?: Record<string, boolean | null>; businessType?: BusinessType }) =>
      customInstance<OrganizationFeatures>({
        url: `/platform/organizations/${orgId}/features`,
        method: "PUT",
        data: body,
      }),
    onSuccess: (r) => qc.setQueryData(orgKey(orgId), r),
  });
}

/** Invalidate after a plan change (the plan decides the defaults). */
export function invalidateOrganizationFeatures(qc: ReturnType<typeof useQueryClient>, orgId?: string) {
  return qc.invalidateQueries({ queryKey: orgId ? orgKey(orgId) : ["platform", "org-features"] });
}
