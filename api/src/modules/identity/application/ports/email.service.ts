export const EMAIL_SERVICE = Symbol('EmailService');

export interface VerificationEmailInput {
  email: string;
  name: string;
  restaurantName: string;
  link: string;
  locale?: string | null;
  ttlHours: number;
}

/**
 * Outbound email port (identity flows). Implemented by TransactionalEmailService
 * (Resend via NotificationsModule; logs the message when email isn't configured).
 */
export interface EmailService {
  /** Base URL of the marketing website, where verify/reset pages live. */
  websiteUrl(): string;
  sendPasswordReset(
    email: string,
    link: string,
    locale?: string | null,
    ttlMinutes?: number,
  ): Promise<void>;
  sendEmailVerification(input: VerificationEmailInput): Promise<void>;
}
