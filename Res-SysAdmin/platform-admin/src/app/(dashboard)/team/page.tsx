"use client";

import { useState } from "react";
import { PageHeader } from "@/components/layout/app-shell";
import { MemberDialog, type MemberFormValue } from "@/components/team/member-dialog";
import { summarizePermissions } from "@/components/team/permission-matrix";
import { TemporaryPasswordDialog } from "@/components/team/temporary-password";
import { ConfirmDialog } from "@/components/ui/dialog";
import { Button, Card, EmptyState, ErrorState } from "@/components/ui/primitives";
import { Table, TBody, TD, TH, THead, TR, TableSkeleton } from "@/components/ui/table";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import { formatDateTime } from "@/lib/format";
import { roleLabel } from "@/lib/permissions";
import {
  type TeamMember,
  useCreateMember,
  usePermissionCatalog,
  useRemoveMember,
  useResetMemberPassword,
  useTeam,
  useUpdateMember,
} from "@/lib/team-api";
import { useAuthStore } from "@/stores/auth-store";

type Confirm = { kind: "block" | "unblock" | "reset" | "remove"; member: TeamMember } | null;

/** TEAM-1 — who can sign in to Platform Admin and what each person may do. Super admins only. */
export default function TeamPage() {
  const toast = useToast();
  const me = useAuthStore((s) => s.platformUser);
  const team = useTeam();
  const catalog = usePermissionCatalog();
  const create = useCreateMember();
  const update = useUpdateMember();
  const reset = useResetMemberPassword();
  const remove = useRemoveMember();

  const [dialog, setDialog] = useState<{ open: boolean; member: TeamMember | null }>({
    open: false,
    member: null,
  });
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [reveal, setReveal] = useState<{ name: string; email: string; password: string } | null>(
    null,
  );

  const sections = catalog.data ?? [];

  async function submit(v: MemberFormValue) {
    const mailboxAddresses = v.mailboxAddresses
      .split(/[\s,;]+/)
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean);
    if (dialog.member) {
      await update.mutateAsync({
        id: dialog.member.id,
        fullName: v.fullName.trim(),
        ...(dialog.member.id !== me?.id ? { role: v.role } : {}),
        permissions: v.role === "SUPPORT" ? v.permissions : [],
        mailboxAddresses,
      });
      toast.success("Changes saved", "They apply to their next action.");
    } else {
      const r = await create.mutateAsync({
        email: v.email.trim().toLowerCase(),
        fullName: v.fullName.trim(),
        role: v.role,
        permissions: v.role === "SUPPORT" ? v.permissions : [],
        mailboxAddresses,
        ...(v.password ? { password: v.password } : {}),
      });
      toast.success(`${r.member.fullName} added`);
      if (r.temporaryPassword) {
        setReveal({
          name: r.member.fullName,
          email: r.member.email,
          password: r.temporaryPassword,
        });
      }
    }
    setDialog({ open: false, member: null });
  }

  async function runConfirm() {
    if (!confirm) return;
    const { kind, member } = confirm;
    try {
      if (kind === "block" || kind === "unblock") {
        await update.mutateAsync({
          id: member.id,
          status: kind === "block" ? "BLOCKED" : "ACTIVE",
        });
        toast.success(
          kind === "block"
            ? `${member.fullName} is blocked`
            : `${member.fullName} can sign in again`,
        );
      } else if (kind === "reset") {
        const r = await reset.mutateAsync({ id: member.id });
        if (r.temporaryPassword) {
          setReveal({ name: member.fullName, email: member.email, password: r.temporaryPassword });
        }
      } else {
        await remove.mutateAsync(member.id);
        toast.success(`${member.fullName} removed`);
      }
    } catch (err) {
      toast.error("Could not complete that", getErrorMessage(err));
    } finally {
      setConfirm(null);
    }
  }

  const confirmText: Record<
    NonNullable<Confirm>["kind"],
    { title: string; body: string; label: string; danger: boolean }
  > = {
    block: {
      title: "Block this member?",
      body: "They are signed out right away and can't sign in until unblocked.",
      label: "Block",
      danger: true,
    },
    unblock: {
      title: "Unblock this member?",
      body: "They can sign in again with their password.",
      label: "Unblock",
      danger: false,
    },
    reset: {
      title: "Reset their password?",
      body: "A new temporary password is generated and shown once. They are signed out everywhere and must choose a new password at sign-in.",
      label: "Reset password",
      danger: false,
    },
    remove: {
      title: "Remove this member?",
      body: "They are signed out and lose all access. You can add the same email again later.",
      label: "Remove",
      danger: true,
    },
  };

  return (
    <div>
      <PageHeader
        title="Team"
        description="People who can sign in to Platform Admin, and what each of them can see and change."
        action={
          <Button
            onClick={() => setDialog({ open: true, member: null })}
            disabled={!sections.length}
          >
            Add member
          </Button>
        }
      />

      <Card>
        {team.isLoading ? (
          <TableSkeleton rows={4} cols={5} />
        ) : team.isError ? (
          <ErrorState
            message={getErrorMessage(team.error, "Could not load the team")}
            onRetry={() => team.refetch()}
          />
        ) : !team.data?.length ? (
          <EmptyState title="No team members yet" />
        ) : (
          <Table>
            <THead>
              <TR>
                <TH>Member</TH>
                <TH>Access</TH>
                <TH>Status</TH>
                <TH>Last sign-in</TH>
                <TH className="text-right">Actions</TH>
              </TR>
            </THead>
            <TBody>
              {team.data.map((m) => {
                const self = m.id === me?.id;
                const blocked = m.status === "BLOCKED";
                return (
                  <TR key={m.id}>
                    <TD>
                      <div className="font-medium text-gray-900">
                        {m.fullName}
                        {self ? (
                          <span className="ml-1.5 text-xs font-normal text-gray-500">(you)</span>
                        ) : null}
                      </div>
                      <div className="text-xs text-gray-500">{m.email}</div>
                    </TD>
                    <TD className="max-w-md">
                      <span
                        className={[
                          "mb-1 inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                          m.role === "SUPER_ADMIN"
                            ? "bg-purple-100 text-purple-800"
                            : "bg-gray-100 text-gray-700",
                        ].join(" ")}
                      >
                        {roleLabel(m.role)}
                      </span>
                      {m.role !== "SUPER_ADMIN" ? (
                        <p className="text-xs text-gray-600">
                          {summarizePermissions(sections, m.permissions ?? [])}
                        </p>
                      ) : (
                        <p className="text-xs text-gray-600">Everything, including the team</p>
                      )}
                      {m.mailboxAddresses?.length ? (
                        <p className="mt-0.5 text-xs text-gray-500">
                          Shared mail: {m.mailboxAddresses.join(", ")}
                        </p>
                      ) : null}
                    </TD>
                    <TD>
                      <span
                        className={[
                          "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                          blocked ? "bg-red-100 text-red-800" : "bg-green-100 text-green-800",
                        ].join(" ")}
                      >
                        {blocked ? "Blocked" : "Active"}
                      </span>
                      {m.mustChangePassword && !blocked ? (
                        <p className="mt-1 text-xs text-yellow-700">
                          Hasn&apos;t set a password yet
                        </p>
                      ) : null}
                    </TD>
                    <TD className="whitespace-nowrap text-sm text-gray-600">
                      {m.lastLoginAt ? formatDateTime(m.lastLoginAt) : "Never"}
                    </TD>
                    <TD className="text-right">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => setDialog({ open: true, member: m })}
                        >
                          Edit
                        </Button>
                        {!self ? (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setConfirm({ kind: "reset", member: m })}
                            >
                              Reset password
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setConfirm({ kind: blocked ? "unblock" : "block", member: m })
                              }
                            >
                              {blocked ? "Unblock" : "Block"}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-red-600 hover:bg-red-50"
                              onClick={() => setConfirm({ kind: "remove", member: m })}
                            >
                              Remove
                            </Button>
                          </>
                        ) : null}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </TBody>
          </Table>
        )}
      </Card>

      <p className="mt-3 text-xs text-gray-500">
        Changes apply within seconds — a blocked or removed member is signed out on their next
        click. Only super admins can manage the team.
      </p>

      <MemberDialog
        open={dialog.open}
        member={dialog.member}
        isSelf={dialog.member?.id === me?.id}
        sections={sections}
        saving={create.isPending || update.isPending}
        onClose={() => setDialog({ open: false, member: null })}
        onSubmit={submit}
      />

      {confirm ? (
        <ConfirmDialog
          open
          title={confirmText[confirm.kind].title}
          message={
            <span>
              <strong>{confirm.member.fullName}</strong> ({confirm.member.email}).{" "}
              {confirmText[confirm.kind].body}
            </span>
          }
          confirmLabel={confirmText[confirm.kind].label}
          tone={confirmText[confirm.kind].danger ? "danger" : "primary"}
          loading={update.isPending || reset.isPending || remove.isPending}
          onConfirm={runConfirm}
          onCancel={() => setConfirm(null)}
        />
      ) : null}

      <TemporaryPasswordDialog value={reveal} onClose={() => setReveal(null)} />
    </div>
  );
}
