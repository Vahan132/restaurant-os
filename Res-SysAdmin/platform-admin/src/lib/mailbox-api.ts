import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import customInstance from "@/lib/api-client";

/** MAILBOX-1 — hand-written hooks for Platform Admin → Mailbox (Resend-backed). */

export type Folder = "inbox" | "sent";

export interface MailSummary {
  id: string;
  from: string;
  to: string[];
  subject: string;
  createdAt: string;
  hasAttachments: boolean;
  read: boolean;
  status: string | null;
}

export interface MailAttachment {
  id: string;
  filename: string | null;
  contentType: string | null;
  size: number | null;
  inline: boolean;
}

export interface MailMessage extends MailSummary {
  cc: string[];
  replyTo: string[];
  messageId: string | null;
  html: string | null;
  text: string | null;
  attachments: MailAttachment[];
}

export interface MailList {
  messages: MailSummary[];
  hasMore: boolean;
  /** Pass as `after` for the next (older) page. */
  nextCursor: string | null;
}

/** MAILBOX-2: everything is per person — your login email + shared addresses assigned in Team. */
export interface MailboxSettings {
  addresses: string[];
  personalAddress: string;
  sharedAddresses: string[];
  signature: string | null;
  fromName: string;
  fromChoices: string[];
  keyConfigured: boolean;
}

export interface OutgoingMail {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  text: string;
  inReplyTo?: string;
  attachments?: Array<{ filename: string; content: string; contentType?: string }>;
  idempotencyKey?: string;
}

const KEY = ["platform", "mailbox"] as const;

export function useMailboxSettings() {
  return useQuery({
    queryKey: [...KEY, "settings"],
    queryFn: () =>
      customInstance<MailboxSettings>({ url: "/platform/mailbox/settings", method: "GET" }),
  });
}

export function useSaveMailboxSettings() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: { signature?: string | null }) =>
      customInstance<MailboxSettings>({ url: "/platform/mailbox/settings", method: "PUT", data }),
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}

export function useMailList(
  folder: Folder,
  cursor: { after?: string; before?: string },
  address?: string,
) {
  return useQuery({
    queryKey: [...KEY, folder, cursor, address ?? ""],
    queryFn: () =>
      customInstance<MailList>({
        url: `/platform/mailbox/${folder}`,
        method: "GET",
        params: {
          limit: 30,
          ...(cursor.after ? { after: cursor.after } : {}),
          ...(cursor.before ? { before: cursor.before } : {}),
          ...(folder === "inbox" && address ? { address } : {}),
        },
      }),
    // New mail shows up without a reload while looking at the newest page.
    refetchInterval: !cursor.after && !cursor.before ? 60_000 : false,
    retry: false,
  });
}

export function useMailMessage(folder: Folder, id: string | null) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: [...KEY, "message", folder, id],
    enabled: Boolean(id),
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const m = await customInstance<MailMessage>({
        url: `/platform/mailbox/${folder}/${encodeURIComponent(id as string)}`,
        method: "GET",
      });
      // Opening a received message marks it read — refresh the list's bold rows.
      if (folder === "inbox") qc.invalidateQueries({ queryKey: [...KEY, "inbox"] });
      return m;
    },
  });
}

export function useMarkRead() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, state }: { id: string; state: "read" | "unread" }) =>
      customInstance<{ ok: true }>({
        url: `/platform/mailbox/inbox/${encodeURIComponent(id)}/read`,
        method: "POST",
        data: { state },
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...KEY, "inbox"] }),
  });
}

export function attachmentUrl(emailId: string, attachmentId: string) {
  return customInstance<{ url: string; expiresAt: string | null }>({
    url: `/platform/mailbox/inbox/${encodeURIComponent(emailId)}/attachments/${encodeURIComponent(attachmentId)}`,
    method: "GET",
  });
}

export function useSendMail() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (data: OutgoingMail) =>
      customInstance<{ id: string }>({ url: "/platform/mailbox/send", method: "POST", data }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...KEY, "sent"] }),
  });
}

/** "Anna <anna@x.am>" → "anna@x.am" */
export function bareAddress(value: string): string {
  const m = /<([^>]+)>/.exec(value);
  return (m?.[1] ?? value).trim();
}

/** "Anna <anna@x.am>" → "Anna" (falls back to the address). */
export function displayName(value: string): string {
  const m = /^\s*"?([^"<]+?)"?\s*</.exec(value);
  return (m?.[1] ?? value).trim();
}

export function formatSize(bytes: number | null): string {
  if (!bytes) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
