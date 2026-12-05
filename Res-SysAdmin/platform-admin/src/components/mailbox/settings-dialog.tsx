"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button, Field, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import { type MailboxSettings, useSaveMailboxSettings } from "@/lib/mailbox-api";

/** MAILBOX-1 — mailbox addresses, signature and the Resend setup checklist. */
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
  const [addresses, setAddresses] = useState("");
  const [signature, setSignature] = useState("");

  useEffect(() => {
    if (!open || !settings) return;
    setAddresses(settings.addresses.join("\n"));
    setSignature(settings.signature ?? "");
  }, [open, settings]);

  async function submit() {
    const list = addresses
      .split(/[\s,;]+/)
      .map((a) => a.trim().toLowerCase())
      .filter(Boolean);
    try {
      await save.mutateAsync({ addresses: list, signature: signature.trim() || null });
      toast.success("Mailbox settings saved");
      onClose();
    } catch (err) {
      toast.error("Could not save", getErrorMessage(err));
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Mailbox settings" widthClass="max-w-2xl">
      <div className="space-y-4">
        <Field
          label="Mailbox addresses"
          htmlFor="mb-addresses"
          hint="One per line. The inbox shows mail sent to these addresses, and you can send from them. Empty = the support address."
        >
          <Textarea
            id="mb-addresses"
            rows={4}
            value={addresses}
            disabled={!canEdit}
            onChange={(e) => setAddresses(e.target.value)}
            placeholder={"support@artrestos.am\ninfo@artrestos.am"}
          />
        </Field>
        <Field
          label="Signature"
          htmlFor="mb-signature"
          hint="Added to the end of every message you send from here."
        >
          <Textarea
            id="mb-signature"
            rows={4}
            className="font-sans text-sm"
            value={signature}
            disabled={!canEdit}
            onChange={(e) => setSignature(e.target.value)}
            placeholder={"ArtRestOS Support\nartrestos.am"}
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
              add the MX record Resend shows at your DNS provider.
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
            Messages stay stored in Resend (also visible in the Resend dashboard); this page reads
            them from there.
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
