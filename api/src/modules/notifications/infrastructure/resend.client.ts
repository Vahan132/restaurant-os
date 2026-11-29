import { Injectable } from '@nestjs/common';

export interface ResendEmail {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: string;
  /** Prevents duplicates when a request is retried (Resend keeps it 24h). */
  idempotencyKey?: string;
}

export class ResendError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'ResendError';
  }
}

const RESEND_URL = 'https://api.resend.com/emails';
const TIMEOUT_MS = 10_000;

/** Minimal Resend REST client (POST /emails). No SDK dependency. */
@Injectable()
export class ResendClient {
  async send(apiKey: string, email: ResendEmail): Promise<{ id: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(RESEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          ...(email.idempotencyKey ? { 'Idempotency-Key': email.idempotencyKey } : {}),
        },
        body: JSON.stringify({
          from: email.from,
          to: email.to,
          subject: email.subject,
          html: email.html,
          text: email.text,
          ...(email.replyTo ? { reply_to: email.replyTo } : {}),
        }),
        signal: controller.signal,
      });
      const body = (await res.json().catch(() => null)) as {
        id?: string;
        message?: string;
        name?: string;
      } | null;
      if (!res.ok || !body?.id) {
        const msg = body?.message ?? body?.name ?? `HTTP ${res.status}`;
        throw new ResendError(`Resend: ${msg}`, res.status);
      }
      return { id: body.id };
    } catch (err) {
      if (err instanceof ResendError) throw err;
      const msg =
        (err as Error)?.name === 'AbortError' ? 'request timed out' : (err as Error)?.message;
      throw new ResendError(`Resend: ${msg ?? 'network error'}`, null);
    } finally {
      clearTimeout(timer);
    }
  }
}
