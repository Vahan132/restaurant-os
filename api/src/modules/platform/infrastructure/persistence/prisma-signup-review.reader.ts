import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';

/** SIGNUP-APPROVAL-1 — everything Platform Admin needs to review a self-serve signup. */
export interface SignupReview {
  organizationId: string;
  organizationName: string;
  subscriptionStatus: string | null;
  planName: string | null;
  restaurantName: string | null;
  restaurantSlug: string | null;
  restaurantLanguage: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  /** null = no confirmation needed (account not created by self-serve signup). */
  ownerEmailVerified: boolean | null;
}

@Injectable()
export class PrismaSignupReviewReader {
  constructor(private readonly prisma: PrismaService) {}

  async get(organizationId: string): Promise<SignupReview | null> {
    const org = await this.prisma.organization.findUnique({
      where: { id: organizationId },
      select: {
        id: true,
        name: true,
        subscription: { select: { status: true, plan: { select: { name: true } } } },
        restaurants: {
          where: { deletedAt: null },
          orderBy: { createdAt: 'asc' },
          take: 1,
          select: { name: true, slug: true, defaultLanguage: true },
        },
        users: {
          where: { deletedAt: null, role: { code: 'OWNER' } },
          orderBy: { createdAt: 'asc' },
          take: 1,
          select: { id: true, fullName: true, email: true },
        },
      },
    });
    if (!org) return null;
    const owner = org.users[0] ?? null;
    const restaurant = org.restaurants[0] ?? null;
    let ownerEmailVerified: boolean | null = null;
    if (owner) {
      const token = await this.prisma.emailVerificationToken.findUnique({
        where: { userId: owner.id },
        select: { verifiedAt: true },
      });
      ownerEmailVerified = token ? token.verifiedAt !== null : null;
    }
    return {
      organizationId: org.id,
      organizationName: org.name,
      subscriptionStatus: org.subscription?.status ?? null,
      planName: org.subscription?.plan.name ?? null,
      restaurantName: restaurant?.name ?? null,
      restaurantSlug: restaurant?.slug ?? null,
      restaurantLanguage: restaurant?.defaultLanguage ?? null,
      ownerName: owner?.fullName ?? null,
      ownerEmail: owner?.email ?? null,
      ownerEmailVerified,
    };
  }
}
