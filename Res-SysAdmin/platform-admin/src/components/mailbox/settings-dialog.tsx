"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button, Field, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import { type MailboxSettings, useSaveMailboxSettings } from "@/lib/mailbox-api";

/**
 * MAILBOX-1/2 — your mailbox addresses (read-only: your login + shared ones a
 * super admin assigned in Team), your signature, and the Resend setup checklist.
 */
export function MailboxSettingsDialog({
  open,
  settings,
  canEdit,
  onClose,
}: {
  open: boolean;
  settings: MailboxSettings | undefined;
  canEdit: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const save = useSaveMailboxSettings();
  const [signature, setSignature] = useState("");

  useEffect(() => {
    if (!open || !settings) return;
    setSignature(settings.signature ?? "");
  }, [open, settings]);

  async function submit() {
    try {
      await save.mutateAsync({ signature: signature.trim() || null });
      toast.success("Signature saved");
      onClose();
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Mailbox settings" widthClass="max-w-2xl">
      <div className="space-y-4">
        <div className="space-y-1 text-sm">
          <p className="font-medium text-gray-700">Your mailbox</p>
          <p className="text-gray-900">
            {settings?.personalAddress}{" "}
            <span className="text-xs text-gray-500">(your login — only you see this mail)</span>
          </p>
          {settings?.sharedAddresses.length ? (
            <p className="text-gray-700">Shared: {settings.sharedAddresses.join(", ")}</p>
          ) : null}
          <p className="text-xs text-gray-500">
            Shared addresses like support@ are given to people by a super admin in Team.
          </p>
        </div>

        <Field
          label="Your signature"
          htmlFor="mb-signature"
          hint="Added to the end of every message you send."
        >
          <Textarea
            id="mb-signature"
            rows={4}
            className="font-sans text-sm"
            value={signature}
            disabled={!canEdit}
            onChange={(e) => setSignature(e.target.value)}
            placeholder={"Anna Petrosyan\nArtRestOS Support"}
          />
        </Field>

        <div className="space-y-2 rounded-md bg-gray-50 p-3 text-sm text-gray-700">
          <p className="font-medium text-gray-900">Set up receiving in Resend (once)</p>
          <ol className="list-decimal space-y-1 pl-5">
            <li>
              <strong>Full access key:</strong> reading mail needs a Resend API key with Full access
              (a &quot;Sending access&quot; key can only send). Create one in Resend → API Keys and
              save it in Platform Admin → Email.
            </li>
            <li>
              <strong>Receiving:</strong> in Resend → Domains → your domain, turn on Receiving and
              add the MX record Resend shows at your DNS provider. Each person&apos;s login address
              must be on that domain to receive and send mail here.
            </li>
            <li>
              <strong>Careful with existing mailboxes:</strong> the MX record decides who gets the
              domain&apos;s email. If people already receive mail at this domain (e.g. Google
              Workspace), use a subdomain for Resend instead (e.g.{" "}
              <code>support@mail.artrestos.am</code>) or forward a mailbox to it — otherwise those
              inboxes stop getting mail.
            </li>
          </ol>
          <p className="text-xs text-gray-500">
            Messages stay stored in Resend; this page reads them from there and shows each person
            only their own.
          </p>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>
            {canEdit ? "Cancel" : "Close"}
          </Button>
          {canEdit ? (
            <Button onClick={submit} loading={save.isPending}>
              Save
            </Button>
          ) : null}
        </div>
      </div>
    </Modal>
  );
}
