-- SIGNUP-ACTIVATE-1: self-serve signups wait in PENDING (plan attached, no trial
-- dates) until the owner confirms the email; then they become TRIALING.
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'PENDING' BEFORE 'TRIALING';
