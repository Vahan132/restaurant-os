"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Modal } from "@/components/ui/dialog";
import { Button, Field, Input, Select, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import { formatSize, type MailboxSettings, useSendMail } from "@/lib/mailbox-api";

const MAX_TOTAL = 3_500_000;

export interface ComposeDraft {
  to: string;
  cc?: string;
  subject: string;
  text: string;
  from?: string;
  inReplyTo?: string;
  title?: string;
}

interface PickedFile {
  name: string;
  size: number;
  type: string;
  content: string;
}

function parseList(v: string): string[] {
  return v
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

/** MAILBOX-1 — write, reply or forward through Resend. */
export function ComposeDialog({
  draft,
  settings,
  onClose,
}: {
  draft: ComposeDraft | null;
  settings: MailboxSettings | undefined;
  onClose: () => void;
}) {
  const toast = useToast();
  const send = useSendMail();
  const fileInput = useRef<HTMLInputElement>(null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [cc, setCc] = useState("");
  const [bcc, setBcc] = useState("");
  const [showCc, setShowCc] = useState(false);
  const [subject, setSubject] = useState("");
  const [text, setText] = useState("");
  const [files, setFiles] = useState<PickedFile[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [idem, setIdem] = useState("");

  useEffect(() => {
    if (!draft) return;
    setFrom(
      draft.from && settings?.fromChoices.includes(draft.from)
        ? draft.from
        : (settings?.fromChoices[0] ?? ""),
    );
    setTo(draft.to);
    setCc(draft.cc ?? "");
    setBcc("");
    setShowCc(Boolean(draft.cc));
    setSubject(draft.subject);
    setText(draft.text);
    setFiles([]);
    setError(null);
    setIdem(
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : String(Date.now()),
    );
  }, [draft, settings]);

  if (!draft) return null;
  const total = files.reduce((n, f) => n + f.size, 0);

  async function addFiles(list: FileList | null) {
    if (!list) return;
    const picked: PickedFile[] = [];
    for (const f of Array.from(list)) {
      picked.push({ name: f.name, size: f.size, type: f.type, content: await readBase64(f) });
    }
    const next = [...files, ...picked].slice(0, 10);
    if (next.reduce((n, f) => n + f.size, 0) > MAX_TOTAL) {
      toast.error("Attachments are too large", "Keep them under 3.5 MB in total.");
      return;
    }
    setFiles(next);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    const toList = parseList(to);
    const ccList = parseList(cc);
    const bccList = parseList(bcc);
    const bad = [...toList, ...ccList, ...bccList].find((a) => !EMAIL.test(a));
    if (!toList.length) return setError("Add at least one recipient.");
    if (bad) return setError(`"${bad}" is not a valid email address.`);
    if (!subject.trim()) return setError("Add a subject.");
    setError(null);
    try {
      await send.mutateAsync({
        from,
        to: toList,
        ...(ccList.length ? { cc: ccList } : {}),
        ...(bccList.length ? { bcc: bccList } : {}),
        subject: subject.trim(),
        text,
        ...(draft?.inReplyTo ? { inReplyTo: draft.inReplyTo } : {}),
        ...(files.length
          ? {
              attachments: files.map((f) => ({
                filename: f.name,
                content: f.content,
                contentType: f.type || undefined,
              })),
            }
          : {}),
        idempotencyKey: idem,
      });
      toast.success("Message sent", `To ${toList.join(", ")}`);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err, "Could not send the message"));
    }
  }

  return (
    <Modal open onClose={onClose} title={draft.title ?? "New message"} widthClass="max-w-2xl">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <Field label="From" htmlFor="mc-from">
            <Select id="mc-from" value={from} onChange={(e) => setFrom(e.target.value)}>
              {(settings?.fromChoices ?? []).map((a) => (
                <option key={a} value={a}>
                  {settings?.fromName ? `${settings.fromName} <${a}>` : a}
                </option>
              ))}
            </Select>
          </Field>
          {!showCc ? (
            <div className="flex items-end">
              <Button type="button" variant="ghost" size="sm" onClick={() => setShowCc(true)}>
                Cc / Bcc
              </Button>
            </div>
          ) : null}
        </div>
        <Field label="To" htmlFor="mc-to" hint="Separate several addresses with commas.">
          <Input
            id="mc-to"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            autoFocus={!draft.to}
          />
        </Field>
        {showCc ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Cc" htmlFor="mc-cc">
              <Input id="mc-cc" value={cc} onChange={(e) => setCc(e.target.value)} />
            </Field>
            <Field label="Bcc" htmlFor="mc-bcc">
              <Input id="mc-bcc" value={bcc} onChange={(e) => setBcc(e.target.value)} />
            </Field>
          </div>
        ) : null}
        <Field label="Subject" htmlFor="mc-subject">
          <Input id="mc-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
        </Field>
        <Field
          label="Message"
          htmlFor="mc-text"
          hint={settings?.signature ? "Your mailbox signature is added at the end." : undefined}
        >
          <Textarea
            id="mc-text"
            rows={12}
            className="font-sans text-sm"
            value={text}
            autoFocus={Boolean(draft.to)}
            onChange={(e) => setText(e.target.value)}
          />
        </Field>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => fileInput.current?.click()}
            >
              📎 Attach files
            </Button>
            <span className="text-xs text-gray-500">
              {files.length ? `${formatSize(total)} of 3.5 MB` : "Up to 3.5 MB in total"}
            </span>
            <input
              ref={fileInput}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                void addFiles(e.target.files);
                e.target.value = "";
              }}
            />
          </div>
          {files.length ? (
            <div className="flex flex-wrap gap-2">
              {files.map((f, i) => (
                <span
                  key={`${f.name}-${i}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-gray-50 px-2 py-1 text-xs"
                >
                  {f.name} <span className="text-gray-400">{formatSize(f.size)}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    className="text-gray-400 hover:text-red-600"
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>
          ) : null}
        </div>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={send.isPending}>
            Discard
          </Button>
          <Button type="submit" loading={send.isPending} disabled={!from}>
            Send
          </Button>
        </div>
      </form>
    </Modal>
  );
}
