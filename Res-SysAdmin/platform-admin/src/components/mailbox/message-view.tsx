"use client";

import { useMemo, useState } from "react";
import { Button, ErrorState, Skeleton } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { getErrorMessage } from "@/lib/errors";
import {
  attachmentUrl,
  type Folder,
  formatSize,
  type MailMessage,
  useMailMessage,
  useMarkRead,
} from "@/lib/mailbox-api";
import { StatusPill } from "@/components/mailbox/status-pill";

const REMOTE_IMG = /<img[^>]+src\s*=\s*["']?\s*(https?:)?\/\//i;

/**
 * Email HTML is untrusted: it is rendered in a sandboxed iframe (no scripts, no
 * same-origin access) with a CSP that blocks remote images — and so tracking
 * pixels — until "Show images" is pressed. Links open in a new tab.
 */
function buildDoc(html: string, showImages: boolean): string {
  const img = showImages ? "img-src https: http: data: cid:;" : "img-src data: cid:;";
  return `<!doctype html><html><head><meta charset="utf-8"><base target="_blank">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; ${img} style-src 'unsafe-inline'; font-src data:;">
<style>body{font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#111;margin:16px;overflow-wrap:anywhere}img{max-width:100%;height:auto}table{max-width:100%}</style>
</head><body>${html}</body></html>`;
}

export function MessageView({
  folder,
  id,
  canSend,
  onReply,
  onForward,
  onBack,
}: {
  folder: Folder;
  id: string;
  canSend: boolean;
  onReply: (m: MailMessage, all: boolean) => void;
  onForward: (m: MailMessage) => void;
  onBack: () => void;
}) {
  const toast = useToast();
  const { data: m, isLoading, isError, error, refetch } = useMailMessage(folder, id);
  const markRead = useMarkRead();
  const [showImages, setShowImages] = useState(false);
  const hasRemoteImages = useMemo(() => Boolean(m?.html && REMOTE_IMG.test(m.html)), [m?.html]);

  if (isLoading) {
    return (
      <div className="space-y-3 p-4">
        <Skeleton className="h-6 w-2/3" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }
  if (isError || !m) {
    return (
      <ErrorState
        message={getErrorMessage(error, "Could not open the message")}
        onRetry={() => refetch()}
      />
    );
  }

  async function download(attId: string) {
    try {
      const r = await attachmentUrl(m!.id, attId);
      window.open(r.url, "_blank", "noopener,noreferrer");
    } catch (err) {
      toast.error("Could not download", getErrorMessage(err));
    }
  }

  const files = m.attachments.filter((a) => !a.inline);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="space-y-2 border-b border-gray-100 p-4">
        <div className="flex flex-wrap items-start gap-2">
          <button
            type="button"
            onClick={onBack}
            className="text-sm text-gray-500 hover:text-gray-800 lg:hidden"
          >
            ← Back
          </button>
          <h2 className="min-w-0 flex-1 break-words text-lg font-semibold text-gray-900">
            {m.subject || "(no subject)"}
          </h2>
          {folder === "sent" && m.status ? <StatusPill status={m.status} /> : null}
        </div>
        <div className="text-sm text-gray-700">
          <span className="font-medium">{m.from}</span>
          <span className="text-gray-400"> · {new Date(m.createdAt).toLocaleString()}</span>
        </div>
        <div className="text-xs text-gray-500">
          To: {m.to.join(", ")}
          {m.cc.length ? ` · Cc: ${m.cc.join(", ")}` : ""}
          {m.replyTo.length ? ` · Reply-to: ${m.replyTo.join(", ")}` : ""}
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          {folder === "inbox" && canSend ? (
            <>
              <Button size="sm" onClick={() => onReply(m, false)}>
                Reply
              </Button>
              {m.to.length + m.cc.length > 1 ? (
                <Button size="sm" variant="secondary" onClick={() => onReply(m, true)}>
                  Reply all
                </Button>
              ) : null}
            </>
          ) : null}
          {canSend ? (
            <Button size="sm" variant="secondary" onClick={() => onForward(m)}>
              Forward
            </Button>
          ) : null}
          {folder === "inbox" ? (
            <Button
              size="sm"
              variant="ghost"
              loading={markRead.isPending}
              onClick={async () => {
                await markRead.mutateAsync({ id: m.id, state: "unread" });
                onBack();
              }}
            >
              Mark unread
            </Button>
          ) : null}
        </div>
      </div>

      {files.length ? (
        <div className="flex flex-wrap gap-2 border-b border-gray-100 px-4 py-2">
          {files.map((a) => (
            <button
              key={a.id}
              type="button"
              onClick={() => download(a.id)}
              className="inline-flex items-center gap-1.5 rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-100"
            >
              📎 {a.filename ?? "attachment"}{" "}
              <span className="text-gray-400">{formatSize(a.size)}</span>
            </button>
          ))}
        </div>
      ) : null}

      {hasRemoteImages && !showImages ? (
        <div className="flex items-center gap-2 border-b border-yellow-100 bg-yellow-50 px-4 py-1.5 text-xs text-yellow-900">
          Remote images are hidden to protect your privacy.
          <button
            type="button"
            className="font-medium underline"
            onClick={() => setShowImages(true)}
          >
            Show images
          </button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1">
        {m.html ? (
          <iframe
            title="Message"
            sandbox="allow-popups allow-popups-to-escape-sandbox"
            srcDoc={buildDoc(m.html, showImages)}
            className="h-full min-h-[420px] w-full border-0"
          />
        ) : (
          <pre className="h-full overflow-auto whitespace-pre-wrap break-words p-4 font-sans text-sm text-gray-800">
            {m.text ?? ""}
          </pre>
        )}
      </div>
    </div>
  );
}
