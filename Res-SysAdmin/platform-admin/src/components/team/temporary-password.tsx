"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button } from "@/components/ui/primitives";

/** Shows a generated temporary password once, with copy. It is never shown again. */
export function TemporaryPasswordDialog({
  value,
  onClose,
}: {
  value: { name: string; email: string; password: string } | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (!value) return null;

  const text = `Platform Admin: ${typeof window !== "undefined" ? window.location.origin : ""}\nEmail: ${value.email}\nTemporary password: ${value.password}`;

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Temporary password" widthClass="max-w-md">
      <div className="space-y-4 text-sm">
        <p className="text-gray-600">
          Give these sign-in details to <strong>{value.name}</strong>. They will be asked to choose
          their own password at first sign-in. This password is shown only now.
        </p>
        <div className="space-y-1 rounded-md bg-gray-50 p-3 font-mono text-sm">
          <div>{value.email}</div>
          <div className="select-all text-base font-semibold tracking-wide text-gray-900">
            {value.password}
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={copy}>
            {copied ? "Copied ✓" : "Copy sign-in details"}
          </Button>
          <Button onClick={onClose}>Done</Button>
        </div>
      </div>
    </Modal>
  );
}
