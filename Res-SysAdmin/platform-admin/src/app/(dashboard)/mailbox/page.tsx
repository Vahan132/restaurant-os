"use client";

import { useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/layout/app-shell";
import { ComposeDialog, type ComposeDraft } from "@/components/mailbox/compose-dialog";
import { MessageView } from "@/components/mailbox/message-view";
import { MailboxSettingsDialog } from "@/components/mailbox/settings-dialog";
import { StatusPill } from "@/components/mailbox/status-pill";
import { Button, Card, ErrorState, Select, Skeleton } from "@/components/ui/primitives";
import { getErrorCode, getErrorMessage } from "@/lib/errors";
import {
  bareAddress,
  displayName,
  type Folder,
  type MailMessage,
  useMailboxSettings,
  useMailList,
} from "@/lib/mailbox-api";
import { can } from "@/lib/permissions";
import { useAuthStore } from "@/stores/auth-store";

function shortDate(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString([], { day: "numeric", month: "short" });
}

/** Plain text of a message for quoting in a reply or forward. */
function bodyText(m: MailMessage): string {
  if (m.text) return m.text;
  if (!m.html || typeof window === "undefined") return "";
  const doc = new DOMParser().parseFromString(
    m.html.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n"),
    "text/html",
  );
  return (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

const withPrefix = (prefix: string, subject: string) =>
  new RegExp(`^${prefix}:`, "i").test(subject.trim()) ? subject : `${prefix}: ${subject}`;

/** MAILBOX-1 — inbox, sent mail and sending, all through Resend. */
export default function MailboxPage() {
  const me = useAuthStore((s) => s.platformUser);
  const canSend = can(me, "mailbox.manage");
  const settings = useMailboxSettings();

  const [folder, setFolder] = useState<Folder>("inbox");
  const [address, setAddress] = useState("");
  const [cursors, setCursors] = useState<string[]>([]); // stack of "after" ids (older pages)
  const [openId, setOpenId] = useState<string | null>(null);
  const [draft, setDraft] = useState<ComposeDraft | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const after = cursors[cursors.length - 1];
  const list = useMailList(folder, after ? { after } : {}, address || undefined);
  const messages = list.data?.messages ?? [];
  const mine = new Set((settings.data?.fromChoices ?? []).map((a) => a.toLowerCase()));

  function switchFolder(f: Folder) {
    setFolder(f);
    setCursors([]);
    setOpenId(null);
  }

  function reply(m: MailMessage, all: boolean) {
    const sender = bareAddress(m.replyTo[0] ?? m.from);
    const others = all
      ? [...m.to, ...m.cc]
          .map(bareAddress)
          .filter((a) => a.toLowerCase() !== sender.toLowerCase() && !mine.has(a.toLowerCase()))
      : [];
    const ownAddress = m.to.map(bareAddress).find((a) => mine.has(a.toLowerCase()));
    const quoted = bodyText(m)
      .split("\n")
      .map((l) => `> ${l}`)
      .join("\n");
    setDraft({
      title: all ? "Reply all" : "Reply",
      from: ownAddress,
      to: sender,
      cc: others.join(", "),
      subject: withPrefix("Re", m.subject),
      text: `\n\nOn ${new Date(m.createdAt).toLocaleString()}, ${m.from} wrote:\n${quoted}`,
      inReplyTo: m.messageId ?? undefined,
    });
  }

  function forward(m: MailMessage) {
    setDraft({
      title: "Forward",
      to: "",
      subject: withPrefix("Fwd", m.subject),
      text: `\n\n---------- Forwarded message ----------\nFrom: ${m.from}\nDate: ${new Date(m.createdAt).toLocaleString()}\nSubject: ${m.subject}\nTo: ${m.to.join(", ")}\n\n${bodyText(m)}${
        m.attachments.some((a) => !a.inline)
          ? "\n\n(Attachments of the original message are not forwarded.)"
          : ""
      }`,
    });
  }

  const listError = list.isError ? getErrorCode(list.error) : null;
  const setupNeeded =
    listError === "MAILBOX_NOT_CONFIGURED" ||
    listError === "MAILBOX_KEY_RESTRICTED" ||
    listError === "MAILBOX_KEY_INVALID";

  return (
    <div className="flex h-full min-h-0 flex-col">
      <PageHeader
        title="Mailbox"
        description={
          settings.data
            ? `Your mail: ${settings.data.personalAddress}${
                settings.data.sharedAddresses.length
                  ? ` + shared ${settings.data.sharedAddresses.join(", ")}`
                  : ""
              } — sent and received through Resend.`
            : undefined
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => setSettingsOpen(true)}>
              Settings
            </Button>
            {canSend ? (
              <Button
                onClick={() => setDraft({ to: "", subject: "", text: "" })}
                disabled={!settings.data?.keyConfigured}
              >
                Compose
              </Button>
            ) : null}
          </div>
        }
      />

      <Card className="flex min-h-[560px] flex-1 overflow-hidden">
        {/* Message list */}
        <div
          className={[
            "flex w-full min-w-0 flex-col border-r border-gray-100 lg:w-[380px] lg:shrink-0",
            openId ? "hidden lg:flex" : "flex",
          ].join(" ")}
        >
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-2">
            <div className="inline-flex overflow-hidden rounded-md border border-gray-300">
              {(["inbox", "sent"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => switchFolder(f)}
                  className={[
                    "px-3 py-1.5 text-sm font-medium",
                    folder === f
                      ? "bg-brand-600 text-white"
                      : "bg-white text-gray-700 hover:bg-gray-50",
                  ].join(" ")}
                >
                  {f === "inbox" ? "Inbox" : "Sent"}
                </button>
              ))}
            </div>
            {folder === "inbox" && (settings.data?.addresses.length ?? 0) > 1 ? (
              <div className="min-w-[10rem] flex-1">
                <Select
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    setCursors([]);
                    setOpenId(null);
                  }}
                  aria-label="Mailbox address"
                >
                  <option value="">All addresses</option>
                  {settings.data?.addresses.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </Select>
              </div>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              onClick={() => list.refetch()}
              loading={list.isFetching}
            >
              Refresh
            </Button>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto">
            {list.isLoading ? (
              <div className="space-y-2 p-3">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            ) : list.isError ? (
              <div className="p-4">
                <ErrorState
                  message={getErrorMessage(list.error, "Could not load mail")}
                  onRetry={() => list.refetch()}
                />
                {setupNeeded ? (
                  <p className="text-center text-sm">
                    <Link href="/email" className="font-medium text-brand-700 hover:underline">
                      Open Email settings
                    </Link>{" "}
                    ·{" "}
                    <button
                      type="button"
                      className="font-medium text-brand-700 hover:underline"
                      onClick={() => setSettingsOpen(true)}
                    >
                      Setup checklist
                    </button>
                  </p>
                ) : null}
              </div>
            ) : !messages.length ? (
              <div className="px-4 py-12 text-center text-sm text-gray-500">
                {folder === "inbox" ? (
                  <>
                    No messages yet.
                    <br />
                    <button
                      type="button"
                      className="mt-1 text-brand-700 hover:underline"
                      onClick={() => setSettingsOpen(true)}
                    >
                      Is receiving set up in Resend?
                    </button>
                  </>
                ) : list.data?.hasMore ? (
                  "None of the latest emails were sent from your addresses. Press Older → to look further back."
                ) : (
                  "Nothing sent from your addresses yet."
                )}
              </div>
            ) : (
              <ul className="divide-y divide-gray-100">
                {messages.map((m) => {
                  const who =
                    folder === "inbox"
                      ? displayName(m.from)
                      : `To: ${m.to.map(bareAddress).join(", ")}`;
                  const unread = folder === "inbox" && !m.read;
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => setOpenId(m.id)}
                        className={[
                          "block w-full px-3 py-2.5 text-left hover:bg-gray-50",
                          openId === m.id ? "bg-brand-50" : "",
                        ].join(" ")}
                      >
                        <div className="flex items-center gap-2">
                          {unread ? (
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-brand-600"
                              aria-label="Unread"
                            />
                          ) : null}
                          <span
                            className={[
                              "min-w-0 flex-1 truncate text-sm",
                              unread ? "font-semibold text-gray-900" : "text-gray-700",
                            ].join(" ")}
                          >
                            {who}
                          </span>
                          <span className="shrink-0 text-xs text-gray-400">
                            {shortDate(m.createdAt)}
                          </span>
                        </div>
                        <div className="mt-0.5 flex items-center gap-2">
                          <span
                            className={[
                              "min-w-0 flex-1 truncate text-sm",
                              unread ? "font-medium text-gray-900" : "text-gray-500",
                            ].join(" ")}
                          >
                            {m.subject || "(no subject)"}
                          </span>
                          {m.hasAttachments ? (
                            <span className="text-xs text-gray-400">📎</span>
                          ) : null}
                          {folder === "sent" && m.status ? <StatusPill status={m.status} /> : null}
                        </div>
                        {folder === "sent" ? (
                          <div className="mt-0.5 truncate text-[11px] text-gray-400">
                            From {bareAddress(m.from)}
                          </div>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="flex items-center justify-between border-t border-gray-100 p-2">
            <Button
              size="sm"
              variant="ghost"
              disabled={!cursors.length}
              onClick={() => setCursors(cursors.slice(0, -1))}
            >
              ← Newer
            </Button>
            <span className="text-xs text-gray-400">Page {cursors.length + 1}</span>
            <Button
              size="sm"
              variant="ghost"
              disabled={!list.data?.hasMore || !list.data?.nextCursor}
              onClick={() => {
                const next = list.data?.nextCursor;
                if (next) setCursors([...cursors, next]);
              }}
            >
              Older →
            </Button>
          </div>
        </div>

        {/* Reading pane */}
        <div className={["min-w-0 flex-1", openId ? "block" : "hidden lg:block"].join(" ")}>
          {openId ? (
            <MessageView
              key={`${folder}:${openId}`}
              folder={folder}
              id={openId}
              canSend={canSend}
              onReply={reply}
              onForward={forward}
              onBack={() => setOpenId(null)}
            />
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-sm text-gray-400">
              Select a message to read it.
            </div>
          )}
        </div>
      </Card>

      <ComposeDialog draft={draft} settings={settings.data} onClose={() => setDraft(null)} />
      <MailboxSettingsDialog
        open={settingsOpen}
        settings={settings.data}
        canEdit={canSend}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
