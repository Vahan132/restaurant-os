import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import {
  accountApprovedTemplate,
  toEmailLocale,
} from '../../../notifications/application/email-templates';
import { MailerService } from '../../../notifications/application/mailer.service';
import {
  PrismaSignupReviewReader,
  SignupReview,
} from '../../infrastructure/persistence/prisma-signup-review.reader';
import { ActivatePendingSubscriptionUseCase } from './activate-pending-subscription.usecase';
import { TRIAL_DAYS } from './provision-organization.usecase';

export interface ApproveSignupInput {
  organizationId: string;
  platformUserId: string;
}

export interface ApproveSignupOutput {
  review: SignupReview;
  /** False when the approval email could not be sent (approval still stands). */
  ownerNotified: boolean;
}

/**
 * SIGNUP-APPROVAL-1 — a platform admin approves a self-serve signup: the PENDING
 * subscription becomes TRIALING (trial of the chosen plan starts now) and the
 * owner gets an email with their admin link. Until then the owner cannot log in.
 */
@Injectable()
export class ApproveSignupUseCase implements UseCase<ApproveSignupInput, ApproveSignupOutput> {
  private readonly logger = new Logger(ApproveSignupUseCase.name);

  constructor(
    private readonly activate: ActivatePendingSubscriptionUseCase,
    private readonly reviews: PrismaSignupReviewReader,
    private readonly mailer: MailerService,
  ) {}

  async execute(input: ApproveSignupInput): Promise<ApproveSignupOutput> {
    const before = await this.reviews.get(input.organizationId);
    if (!before) {
      throw new NotFoundException({
        code: 'ORGANIZATION_NOT_FOUND',
        message: 'Organization not found.',
      });
    }
    const result = await this.activate.execute({
      organizationId: input.organizationId,
      changedByType: 'PLATFORM_USER',
      changedByUserId: input.platformUserId,
      reason: 'approved_by_platform_admin',
    });
    if (result !== 'ACTIVATED') {
      throw new ConflictException({
        code: 'NOT_PENDING_APPROVAL',
        message: 'This account is not waiting for approval.',
      });
    }
    const review = (await this.reviews.get(input.organizationId)) ?? before;

    let ownerNotified = false;
    if (review.ownerEmail && review.restaurantSlug) {
      try {
        const r = await this.mailer.send({
          to: review.ownerEmail,
          email: accountApprovedTemplate({
            locale: toEmailLocale(review.restaurantLanguage),
            name: review.ownerName ?? review.ownerEmail,
            restaurantName: review.restaurantName ?? review.organizationName,
            adminUrl: this.mailer.restaurantAdminUrl(review.restaurantSlug),
            trialDays: TRIAL_DAYS,
          }),
        });
        ownerNotified = r.delivered;
      } catch (err) {
        this.logger.error(`Approval email failed: ${(err as Error).message}`);
      }
    }
    return { review, ownerNotified };
  }
}
