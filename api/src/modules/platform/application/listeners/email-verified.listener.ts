import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { signupAwaitingApprovalTemplate } from '../../../notifications/application/email-templates';
import { MailerService } from '../../../notifications/application/mailer.service';
import { PrismaSignupReviewReader } from '../../infrastructure/persistence/prisma-signup-review.reader';

interface EmailVerifiedPayload {
  userId: string;
  organizationId: string;
}

/**
 * SIGNUP-APPROVAL-1 — when a self-serve owner confirms the email
 * (`identity.user.email_verified`) and the account is still PENDING, tell the
 * support address that a signup is ready for review. The account is NOT turned
 * on here: a platform admin approves it (ApproveSignupUseCase). Best-effort — a
 * failed notification never fails the confirmation.
 */
@Injectable()
export class EmailVerifiedListener {
  private readonly logger = new Logger(EmailVerifiedListener.name);

  constructor(
    private readonly reviews: PrismaSignupReviewReader,
    private readonly mailer: MailerService,
  ) {}

  @OnEvent('identity.user.email_verified', { promisify: true })
  async handle(event: EmailVerifiedPayload): Promise<void> {
    try {
      const r = await this.reviews.get(event.organizationId);
      if (!r || r.subscriptionStatus !== 'PENDING') return;
      await this.mailer.send({
        to: await this.mailer.supportAddress(),
        from: 'noReply',
        replyTo: r.ownerEmail,
        email: signupAwaitingApprovalTemplate({
          organizationName: r.organizationName,
          restaurantName: r.restaurantName ?? r.organizationName,
          slug: r.restaurantSlug ?? '—',
          ownerName: r.ownerName ?? '—',
          ownerEmail: r.ownerEmail ?? '—',
          planName: r.planName ?? '—',
          reviewUrl: `${this.mailer.platformAdminUrl()}/organizations/${r.organizationId}`,
        }),
      });
    } catch (err) {
      this.logger.error(`Signup review notification failed: ${(err as Error).message}`);
    }
  }
}
