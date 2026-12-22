import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import {
  PrismaSignupReviewReader,
  SignupReview,
} from '../../infrastructure/persistence/prisma-signup-review.reader';

export interface ConfirmOwnerEmailInput {
  organizationId: string;
  platformUserId: string;
}

/**
 * SIGNUP-VERIFY-BYPASS-1 — a platform admin confirms the owner's email on their
 * behalf (the confirmation email never arrived, or the address was checked by
 * phone). After this the owner no longer gets `EMAIL_NOT_VERIFIED` at login.
 *
 * It does NOT approve the account: a PENDING subscription still needs
 * "Approve & start trial". No `identity.user.email_verified` event is published —
 * that one only tells support a signup is ready, and the admin is already here.
 */
@Injectable()
export class ConfirmOwnerEmailUseCase implements UseCase<ConfirmOwnerEmailInput, SignupReview> {
  private readonly logger = new Logger(ConfirmOwnerEmailUseCase.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly reviews: PrismaSignupReviewReader,
  ) {}

  async execute(input: ConfirmOwnerEmailInput): Promise<SignupReview> {
    // Same owner the review panel shows (see PrismaSignupReviewReader).
    const owner = await this.prisma.user.findFirst({
      where: {
        organizationId: input.organizationId,
        deletedAt: null,
        role: { code: 'OWNER' },
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    if (!owner) {
      const org = await this.reviews.get(input.organizationId);
      if (!org) {
        throw new NotFoundException({
          code: 'ORGANIZATION_NOT_FOUND',
          message: 'Organization not found.',
        });
      }
      throw new ConflictException({
        code: 'EMAIL_NOT_PENDING',
        message: 'This account has no owner waiting for email confirmation.',
      });
    }

    const r = await this.prisma.emailVerificationToken.updateMany({
      where: { userId: owner.id, verifiedAt: null },
      data: { verifiedAt: new Date() },
    });
    if (r.count === 0) {
      throw new ConflictException({
        code: 'EMAIL_NOT_PENDING',
        message: 'The owner email is already confirmed.',
      });
    }
    this.logger.log(
      `Owner email confirmed manually: org=${input.organizationId} user=${owner.id} by platformUser=${input.platformUserId}`,
    );

    const review = await this.reviews.get(input.organizationId);
    if (!review) {
      throw new NotFoundException({
        code: 'ORGANIZATION_NOT_FOUND',
        message: 'Organization not found.',
      });
    }
    return review;
  }
}
