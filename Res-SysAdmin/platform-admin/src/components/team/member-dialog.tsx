"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button, Field, Input, Textarea } from "@/components/ui/primitives";
import { PermissionMatrix } from "@/components/team/permission-matrix";
import { getErrorMessage } from "@/lib/errors";
import type { PermissionSection, TeamMember, TeamRole } from "@/lib/team-api";

export interface MemberFormValue {
  email: string;
  fullName: string;
  role: TeamRole;
  permissions: string[];
  password: string;
  /** MAILBOX-2: shared mailbox addresses, one per line */
  mailboxAddresses: string;
}

/** TEAM-1 — add or edit a team member: name, email, role and permissions. */
export function MemberDialog({
  open,
  member,
  isSelf,
  sections,
  saving,
  onClose,
  onSubmit,
}: {
  open: boolean;
  /** null = add a new member */
  member: TeamMember | null;
  isSelf: boolean;
  sections: PermissionSection[];
  saving: boolean;
  onClose: () => void;
  onSubmit: (v: MemberFormValue) => Promise<void>;
}) {
  const [value, setValue] = useState<MemberFormValue>({
    email: "",
    fullName: "",
    role: "SUPPORT",
    permissions: [],
    password: "",
    mailboxAddresses: "",
  });
  const [setOwnPassword, setSetOwnPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    setSetOwnPassword(false);
    setValue({
      email: member?.email ?? "",
      fullName: member?.fullName ?? "",
      role: (member?.role as TeamRole) ?? "SUPPORT",
      permissions: member && member.role !== "SUPER_ADMIN" ? (member.permissions ?? []) : [],
      password: "",
      mailboxAddresses: (member?.mailboxAddresses ?? []).join("\n"),
    });
  }, [open, member]);

  const editing = Boolean(member);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!value.fullName.trim()) return setError("Enter a name.");
    if (!editing && !/^\S+@\S+\.\S+$/.test(value.email.trim()))
      return setError("Enter a valid email.");
    if (!editing && setOwnPassword) {
      if (
        value.password.length < 8 ||
        !/[A-Za-z]/.test(value.password) ||
        !/\d/.test(value.password)
      ) {
        return setError("The password needs 8+ characters with a letter and a number.");
      }
    }
    if (value.role === "SUPPORT" && value.permissions.length === 0) {
      return setError("Give at least one permission, or make them a super admin.");
    }
    setError(null);
    try {
      await onSubmit({ ...value, password: setOwnPassword ? value.password : "" });
    } catch (err) {
      setError(getErrorMessage(err, "Could not save"));
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={editing ? `Edit ${member?.fullName}` : "Add team member"}
      widthClass="max-w-2xl"
    >
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Full name" htmlFor="m-name" required>
            <Input
              id="m-name"
              value={value.fullName}
              onChange={(e) => setValue({ ...value, fullName: e.target.value })}
              autoFocus
            />
          </Field>
          <Field
            label="Email"
            htmlFor="m-email"
            required={!editing}
            hint={editing ? "Email can't be changed." : undefined}
          >
            <Input
              id="m-email"
              type="email"
              value={value.email}
              disabled={editing}
              onChange={(e) => setValue({ ...value, email: e.target.value })}
            />
          </Field>
        </div>

        <div className="space-y-2">
          <p className="text-sm font-medium text-gray-700">Role</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                {
                  id: "SUPPORT",
                  title: "Team member",
                  text: "Only the sections you choose below.",
                },
                {
                  id: "SUPER_ADMIN",
                  title: "Super admin",
                  text: "Everything, including managing the team. Give this sparingly.",
                },
              ] as const
            ).map((r) => (
              <label
                key={r.id}
                className={[
                  "flex cursor-pointer gap-2 rounded-md border p-3 text-sm",
                  value.role === r.id
                    ? "border-brand-500 bg-brand-50"
                    : "border-gray-200 hover:bg-gray-50",
                  isSelf ? "cursor-not-allowed opacity-60" : "",
                ].join(" ")}
              >
                <input
                  type="radio"
                  name="role"
                  className="mt-0.5"
                  checked={value.role === r.id}
                  disabled={isSelf}
                  onChange={() => setValue({ ...value, role: r.id })}
                />
                <span>
                  <span className="block font-medium text-gray-900">{r.title}</span>
                  <span className="block text-xs text-gray-500">{r.text}</span>
                </span>
              </label>
            ))}
          </div>
          {isSelf ? (
            <p className="text-xs text-gray-500">You can&apos;t change your own role.</p>
          ) : null}
        </div>

        {value.role === "SUPPORT" ? (
          <PermissionMatrix
            sections={sections}
            value={value.permissions}
            onChange={(permissions) => setValue({ ...value, permissions })}
          />
        ) : null}

        <Field
          label="Shared mailbox addresses"
          htmlFor="m-mailbox"
          hint="Optional, one per line — e.g. support@artrestos.am. Besides their own login email, they can read and send mail for these in Mailbox. Another person's login can't be shared."
        >
          <Textarea
            id="m-mailbox"
            rows={2}
            className="font-sans text-sm"
            value={value.mailboxAddresses}
            onChange={(e) => setValue({ ...value, mailboxAddresses: e.target.value })}
            placeholder="support@artrestos.am"
          />
        </Field>

        {!editing ? (
          <div className="space-y-2 rounded-md bg-gray-50 p-3">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input
                type="checkbox"
                checked={setOwnPassword}
                onChange={(e) => setSetOwnPassword(e.target.checked)}
              />
              Set the temporary password myself
            </label>
            {setOwnPassword ? (
              <Input
                type="text"
                autoComplete="off"
                placeholder="8+ characters with a letter and a number"
                value={value.password}
                onChange={(e) => setValue({ ...value, password: e.target.value })}
              />
            ) : (
              <p className="text-xs text-gray-500">
                A temporary password is generated and shown once. They must change it at first
                sign-in.
              </p>
            )}
          </div>
        ) : null}

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" loading={saving}>
            {editing ? "Save changes" : "Add member"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
