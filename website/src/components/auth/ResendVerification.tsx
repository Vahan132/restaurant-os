"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { useResendVerification } from "@/api/hooks";
import { useApiError } from "@/hooks/useApiError";
import { toast } from "@/lib/toast";

const COOLDOWN_S = 60;

/**
 * "Send the link again" button with a 60 s cooldown (the API silently ignores
 * faster repeats). Used after signup, on login (EMAIL_NOT_VERIFIED) and on an
 * expired confirmation link.
 */
export function ResendVerification({
  email,
  startCoolingDown = false,
  variant = "secondary",
}: {
  email: string;
  startCoolingDown?: boolean;
  variant?: "primary" | "secondary" | "ghost";
}) {
  const t = useTranslations("auth.verify");
  const locale = useLocale();
  const resend = useResendVerification();
  const { toastError } = useApiError();
  const [left, setLeft] = useState(startCoolingDown ? COOLDOWN_S : 0);

  useEffect(() => {
    if (left <= 0) return;
    const id = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);

  async function send() {
    try {
      await resend.mutateAsync({ email, locale });
      toast.success(t("resentTitle"), { description: t("resentBody", { email }) });
      setLeft(COOLDOWN_S);
    } catch (err) {
      toastError(err, t("resendError"));
    }
  }

  return (
    <Button
      type="button"
      variant={variant}
      className="w-full"
      onClick={send}
      disabled={!email || left > 0 || resend.isPending}
    >
      {resend.isPending ? t("resending") : left > 0 ? t("resendIn", { seconds: left }) : t("resend")}
    </Button>
  );
}
