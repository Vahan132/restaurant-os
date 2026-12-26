import { BadRequestException, ConflictException, Inject, Injectable, Logger } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import { FeatureAccessService } from '../../../../shared/features/feature-access.service';
import type { BusinessType } from '../../../../shared/features/feature-catalog';
import { SendEmailVerificationUseCase } from '../../../identity/application/commands/send-email-verification.usecase';
import { ProvisionOrganizationUseCase } from '../../../platform/application/commands/provision-organization.usecase';
import { ACCOUNT_QUERY, AccountQuery } from '../ports/account-query.port';
import { slugFormatReason } from '../reserved-subdomains';

export interface SignupInput {
  ownerName: string;
  email: string;
  password: string;
  businessName: string;
  planCode: string;
  restaurantName: string;
  slug: string;
  currency?: string;
  defaultLanguage?: string;
  timezone?: string;
  /** Website locale (hy / ru / en) for the confirmation email. */
  locale?: string;
  /** BIZTYPE-1: kind of business chosen at signup. */
  businessType?: BusinessType;
}
export interface SignupResult {
  email: string;
  verificationRequired: true;
}

/**
 * Self-serve signup: validate slug, provision a full account (org + TRIALING
 * subscription + restaurant + owner via the platform ProvisionOrganization),
 * then email the owner a confirmation link from no-reply@ (SIGNUP-VERIFY-1).
 * The subscription is created PENDING with the chosen plan; confirming the email
 * turns the account on and starts the trial (SIGNUP-ACTIVATE-1).
 */
@Injectable()
export class SignupUseCase implements UseCase<SignupInput, SignupResult> {
  private readonly logger = new Logger(SignupUseCase.name);

  constructor(
    private readonly provision: ProvisionOrganizationUseCase,
    private readonly features: FeatureAccessService,
    private readonly sendVerification: SendEmailVerificationUseCase,
    @Inject(ACCOUNT_QUERY) private readonly query: AccountQuery,
  ) {}

  async execute(input: SignupInput): Promise<SignupResult> {
    const slug = input.slug.trim().toLowerCase();
    const email = input.email.trim().toLowerCase();
    const formatReason = slugFormatReason(slug);
    if (formatReason) {
      throw new BadRequestException({ code: 'INVALID_SLUG', message: formatReason });
    }
    if (await this.query.isSlugTaken(slug)) {
      throw new ConflictException({
        code: 'SLUG_TAKEN',
        message: 'This subdomain is already taken.',
      });
    }
    if (await this.query.isEmailTaken(email)) {
      throw new ConflictException({
        code: 'EMAIL_TAKEN',
        message: 'An account with this email already exists.',
      });
    }

    // ProvisionOrganization validates plan exists+active and org-slug uniqueness,
    // creates everything in one transaction, and appends "created" history.
    const result = await this.provision.execute({
      org: { name: input.businessName, slug },
      planCode: input.planCode,
      restaurant: {
        name: input.restaurantName,
        slug,
        currency: input.currency ?? 'USD',
        defaultLanguage: input.defaultLanguage,
        timezone: input.timezone,
      },
      owner: { fullName: input.ownerName, email, password: input.password },
      // actorUserId omitted -> history records changedByType SYSTEM (self-serve).
      // SIGNUP-ACTIVATE-1: the plan is attached now but the account stays off
      // (subscription PENDING) until the owner confirms the email.
      pendingActivation: true,
    });

    // BIZTYPE-1: kind of business → default features + app wording.
    if (input.businessType && input.businessType !== 'RESTAURANT') {
      await this.features.setBusinessType(result.organizationId, input.businessType);
    }

    // The account exists from here on (slug reserved); login stays blocked until
    // the emailed link is opened. A failed send is not fatal — the website offers
    // "send the link again".
    try {
      await this.sendVerification.execute({
        userId: result.ownerUserId,
        email: result.ownerEmail,
        name: input.ownerName,
        restaurantName: input.restaurantName,
        locale: input.locale ?? input.defaultLanguage,
      });
    } catch (err) {
      this.logger.error(`Signup confirmation email failed: ${(err as Error).message}`);
    }
    return { email: result.ownerEmail, verificationRequired: true };
  }
}
