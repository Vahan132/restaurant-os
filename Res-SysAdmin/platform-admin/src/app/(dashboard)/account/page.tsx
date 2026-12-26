"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PageHeader } from "@/components/layout/app-shell";
import { Button, Card, CardBody, CardHeader, Field, Input } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import { useChangePassword } from "@/lib/account-email-api";
import { useAuthStore } from "@/stores/auth-store";

/** Same rule as the API (RawPassword): 8+ characters with a letter and a number. */
function passwordProblem(pw: string): string | null {
  if (pw.length < 8) return "At least 8 characters.";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use at least one letter and one number.";
  return null;
}

export default function AccountPage() {
  const toast = useToast();
  const me = useAuthStore((s) => s.platformUser);
  const change = useChangePassword();
  const router = useRouter();
  // TEAM-1: a new member (or after a reset) must replace the temporary password first.
  const mustChange = Boolean(me?.mustChangePassword);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const problem = passwordProblem(next);
    if (problem) return setError(problem);
    if (next !== confirm) return setError("The new passwords don't match.");
    if (next === current) return setError("Choose a password different from the current one.");
    setError(null);
    try {
      await change.mutateAsync({ currentPassword: current, newPassword: next });
      setCurrent("");
      setNext("");
      setConfirm("");
      toast.success("Password changed", "Other sessions were signed out.");
      if (mustChange) router.replace("/");
    } catch (err) {
      setError(getErrorMessage(err, "Could not change the password"));
    }
  }

  return (
    <div className="max-w-xl">
      <PageHeader title="My account" description={me ? `${me.fullName} · ${me.email}` : undefined} />
      {mustChange ? (
        <p className="mb-4 rounded-md bg-yellow-50 p-3 text-sm text-yellow-900">
          Welcome! You signed in with a temporary password. Choose your own password to continue.
        </p>
      ) : null}
      <Card>
        <CardHeader title="Change password" />
        <CardBody>
          <form onSubmit={submit} className="space-y-4" noValidate>
            <Field label={mustChange ? "Temporary password" : "Current password"} htmlFor="current" required>
              <Input
                id="current"
                type="password"
                autoComplete="current-password"
                value={current}
                onChange={(e) => setCurrent(e.target.value)}
              />
            </Field>
            <Field label="New password" htmlFor="next" hint="8+ characters with a letter and a number." required>
              <Input
                id="next"
                type="password"
                autoComplete="new-password"
                value={next}
                onChange={(e) => setNext(e.target.value)}
              />
            </Field>
            <Field label="Repeat new password" htmlFor="confirm" required>
              <Input
                id="confirm"
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </Field>
            {error ? <p className="text-sm text-red-600">{error}</p> : null}
            <Button type="submit" loading={change.isPending} disabled={!current || !next || !confirm}>
              Change password
            </Button>
          </form>
        </CardBody>
      </Card>
    </div>
  );
}
