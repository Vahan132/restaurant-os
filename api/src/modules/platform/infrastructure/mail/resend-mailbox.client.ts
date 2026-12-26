import { Injectable } from '@nestjs/common';

const BASE = 'https://api.resend.com';
const TIMEOUT_MS = 20_000;

export class ResendMailboxError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
    readonly code: string | null,
  ) {
    super(message);
    this.name = 'ResendMailboxError';
  }
}

export interface ResendList<T> {
  object: 'list';
  has_more: boolean;
  data: T[];
}

export interface ResendAttachmentMeta {
  id: string;
  filename: string | null;
  content_type: string | null;
  content_id: string | null;
  content_disposition: string | null;
  size: number | null;
  download_url?: string;
  expires_at?: string;
}

export interface ResendReceivedSummary {
  id: string;
  to: string[];
  from: string;
  created_at: string;
  subject: string | null;
  cc: string[] | null;
  bcc: string[] | null;
  reply_to: string[] | null;
  message_id: string | null;
  attachments?: ResendAttachmentMeta[];
}

export interface ResendReceivedEmail extends ResendReceivedSummary {
  html: string | null;
  text: string | null;
  headers: Record<string, string> | null;
}

export interface ResendSentSummary {
  id: string;
  to: string[];
  from: string;
  created_at: string;
  subject: string | null;
  cc: string[] | null;
  bcc: string[] | null;
  reply_to: string[] | null;
  last_event: string | null;
  message_id?: string | null;
}

export interface ResendSentEmail extends ResendSentSummary {
  html: string | null;
  text: string | null;
}

export interface ResendOutgoing {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  reply_to?: string[];
  subject: string;
  html: string;
  text: string;
  headers?: Record<string, string>;
  attachments?: Array<{ filename: string; content: string; content_type?: string }>;
}

export interface Page {
  limit: number;
  after?: string;
  before?: string;
}

/**
 * MAILBOX-1 — the Resend endpoints behind Platform Admin → Mailbox: list/read
 * sent mail (GET /emails), list/read received mail (GET /emails/receiving) and
 * its attachments, and send (POST /emails). Reading needs a FULL-ACCESS key;
 * a sending-only key gets 401/403 from the list/read endpoints.
 */
@Injectable()
export class ResendMailboxClient {
  listSent(apiKey: string, page: Page): Promise<ResendList<ResendSentSummary>> {
    return this.call(apiKey, 'GET', `/emails${query(page)}`);
  }

  getSent(apiKey: string, id: string): Promise<ResendSentEmail> {
    return this.call(apiKey, 'GET', `/emails/${encodeURIComponent(id)}`);
  }

  listReceived(
    apiKey: string,
    page: Page & { to?: string[] },
  ): Promise<ResendList<ResendReceivedSummary>> {
    return this.call(apiKey, 'GET', `/emails/receiving${query(page)}`);
  }

  getReceived(apiKey: string, id: string): Promise<ResendReceivedEmail> {
    return this.call(apiKey, 'GET', `/emails/receiving/${encodeURIComponent(id)}`);
  }

  listReceivedAttachments(
    apiKey: string,
    emailId: string,
  ): Promise<ResendList<ResendAttachmentMeta>> {
    return this.call(
      apiKey,
      'GET',
      `/emails/receiving/${encodeURIComponent(emailId)}/attachments?limit=100`,
    );
  }

  send(apiKey: string, email: ResendOutgoing, idempotencyKey?: string): Promise<{ id: string }> {
    return this.call(apiKey, 'POST', '/emails', email, idempotencyKey);
  }

  private async call<T>(
    apiKey: string,
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
    idempotencyKey?: string,
  ): Promise<T> {
    let res: Response;
    try {
      res = await fetch(`${BASE}${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${apiKey}`,
          Accept: 'application/json',
          ...(body ? { 'Content-Type': 'application/json' } : {}),
          ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      const e = err as Error;
      throw new ResendMailboxError(
        e.name === 'TimeoutError'
          ? 'Resend did not answer in time.'
          : `Could not reach Resend: ${e.message}`,
        null,
        null,
      );
    }
    const json = (await res.json().catch(() => null)) as
      (T & { message?: string; name?: string }) | null;
    if (!res.ok || json === null) {
      throw new ResendMailboxError(
        json?.message ?? `Resend request failed (HTTP ${res.status}).`,
        res.status,
        json?.name ?? null,
      );
    }
    return json;
  }
}

function query(page: Page & { to?: string[] }): string {
  const q = new URLSearchParams();
  q.set('limit', String(page.limit));
  if (page.after) q.set('after', page.after);
  else if (page.before) q.set('before', page.before);
  if (page.to?.length) q.set('to', page.to.slice(0, 20).join(','));
  return `?${q.toString()}`;
}
