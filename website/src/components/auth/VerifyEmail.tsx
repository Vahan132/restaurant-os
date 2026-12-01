"use client";

import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { AuthShell } from "./AuthShell";
import { ResendVerification } from "./ResendVerification";
import { ButtonLink } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { useVerifyEmail } from "@/api/hooks";

type State =
  | { kind: "checking" }
  | { kind: "done"; email: string }
  | { kind: "invalid" }
  /** Opened without a token (e.g. from the restaurant admin login): just resend. */
  | { kind: "request" };

/** /verify-email?token=… — confirms a signup email, then sends the owner to sign in. */
export function VerifyEmail() {
  const t = useTranslations("auth.verify");
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const verify = useVerifyEmail();
  const [state, setState] = useState<State>(token ? { kind: "checking" } : { kind: "request" });
  const [email, setEmail] = useState(params.get("email") ?? "");
  const ran = useRef(false);

  useEffect(() => {
    // Once per page load (StrictMode runs effects twice in dev).
    if (!token || ran.current) return;
    ran.current = true;
    verify
      .mutateAsync(token)
      .then((r) => setState({ kind: "done", email: r.email }))
      .catch(() => setState({ kind: "invalid" }));
  }, [token, verify]);

  if (state.kind === "checking") {
    return (
      <AuthShell title={t("checkingTitle")} subtitle={t("checkingSubtitle")}>
        <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-line border-t-terracotta" />
      </AuthShell>
    );
  }

  if (state.kind === "done") {
    return (
      <AuthShell title={t("doneTitle")} subtitle={t("doneSubtitle")}>
        {/* SIGNUP-APPROVAL-1: sign-in opens after a platform admin approves the account. */}
        <ButtonLink href="/" size="lg" variant="secondary" className="w-full">
          {t("backHome")}
        </ButtonLink>
      </AuthShell>
    );
  }

  return (
    <AuthShell
      title={state.kind === "request" ? t("requestTitle") : t("invalidTitle")}
      subtitle={state.kind === "request" ? t("requestSubtitle") : t("invalidSubtitle")}
      footer={
        <Link href="/login" className="font-semibold text-terracotta-ink hover:underline">
          {t("backToSignin")}
        </Link>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label={t("email")} htmlFor="email">
          <Input
            id="email"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <ResendVerification email={email.trim()} variant="primary" />
      </div>
    </AuthShell>
  );
}
