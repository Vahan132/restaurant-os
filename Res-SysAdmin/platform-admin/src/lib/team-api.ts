import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import customInstance from "@/lib/api-client";
import type { PlatformUserResponse } from "@/api/generated/model";

/** Hand-written hooks for TEAM-1 (platform team) — not in the orval client yet. */

/** MAILBOX-2: mailboxAddresses = shared mailbox addresses besides the login email. */
export type TeamMember = PlatformUserResponse & { mailboxAddresses?: string[] };
export type TeamRole = "SUPER_ADMIN" | "SUPPORT";

export interface PermissionSection {
  id: string;
  label: string;
  description: string;
  actions: Array<"view" | "manage">;
}

export interface MemberWithPassword {
  member: TeamMember;
  temporaryPassword: string | null;
}

const TEAM_KEY = ["platform", "team"] as const;

/** Lists come back as { items } from customInstance (API envelope) — accept every shape. */
function asList<T>(body: unknown): T[] {
  if (Array.isArray(body)) return body as T[];
  const rec = body as { items?: T[]; data?: T[] } | null;
  return rec?.items ?? rec?.data ?? [];
}

export function useTeam() {
  return useQuery({
    queryKey: TEAM_KEY,
    queryFn: async () =>
      asList<TeamMember>(await customInstance<unknown>({ url: "/platform/team", method: "GET" })),
  });
}

export function usePermissionCatalog() {
  return useQuery({
    queryKey: [...TEAM_KEY, "permissions"],
    queryFn: async () =>
      asList<PermissionSection>(
        await customInstance<unknown>({ url: "/platform/team/permissions", method: "GET" }),
      ),
    staleTime: Infinity,
  });
}

export function useCreateMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: {
      email: string;
      fullName: string;
      role: TeamRole;
      permissions: string[];
      password?: string;
      mailboxAddresses?: string[];
    }) => customInstance<MemberWithPassword>({ url: "/platform/team", method: "POST", data }),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}

export function useUpdateMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({
      id,
      ...data
    }: {
      id: string;
      fullName?: string;
      role?: TeamRole;
      permissions?: string[];
      status?: "ACTIVE" | "BLOCKED";
      mailboxAddresses?: string[];
    }) =>
      customInstance<TeamMember>({
        url: `/platform/team/${encodeURIComponent(id)}`,
        method: "PATCH",
        data,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}

export function useResetMemberPassword() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, password }: { id: string; password?: string }) =>
      customInstance<MemberWithPassword>({
        url: `/platform/team/${encodeURIComponent(id)}/reset-password`,
        method: "POST",
        data: password ? { password } : {},
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}

export function useRemoveMember() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      customInstance<void>({ url: `/platform/team/${encodeURIComponent(id)}`, method: "DELETE" }),
    onSuccess: () => qc.invalidateQueries({ queryKey: TEAM_KEY }),
  });
}
