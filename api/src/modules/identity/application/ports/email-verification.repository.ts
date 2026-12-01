export const EMAIL_VERIFICATION_REPOSITORY = Symbol('EmailVerificationRepository');

export interface EmailVerificationRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  verifiedAt: Date | null;
  lastSentAt: Date;
}

/**
 * SIGNUP-VERIFY-1 — one row per self-serve signup owner. Pending = a row with
 * verifiedAt null. Users without a row are treated as verified.
 */
export interface EmailVerificationRepository {
  /** Create or replace the user's pending token (resets lastSentAt). */
  upsertPending(input: {
    id: string;
    userId: string;
    tokenHash: string;
    expiresAt: Date;
  }): Promise<void>;
  findByHash(tokenHash: string): Promise<EmailVerificationRecord | null>;
  findByUserId(userId: string): Promise<EmailVerificationRecord | null>;
  isPending(userId: string): Promise<boolean>;
  /** Returns true when a pending row was confirmed by this call. */
  markVerified(userId: string, at?: Date): Promise<boolean>;
}
