import { ActivatePendingSubscriptionUseCase } from './application/commands/activate-pending-subscription.usecase';
import { EmailVerifiedListener } from './application/listeners/email-verified.listener';
import { ApproveSignupUseCase } from './application/commands/approve-signup.usecase';
import { ConfirmOwnerEmailUseCase } from './application/commands/confirm-owner-email.usecase';
import { PrismaSignupReviewReader } from './infrastructure/persistence/prisma-signup-review.reader';
import { NotificationsModule } from '../notifications/notifications.module';
import { PlatformEmailController } from './presentation/http/platform-email.controller';
import { PlatformAiController } from './presentation/http/platform-ai.controller';
import { PlatformSiteContentController } from './presentation/http/platform-site-content.controller';
import { PublicSiteContentController } from './presentation/http/public-site-content.controller';
import { PlatformAiService } from './application/services/platform-ai.service';
import { SiteContentService } from './application/services/site-content.service';
import { PlatformAiSettingsStore } from './infrastructure/ai/platform-ai-settings.store';
import { GeminiClient } from './infrastructure/ai/gemini.client';
import { AiProviderKeysStore } from './infrastructure/ai/ai-provider-keys.store';
import { OpenAiCompatClient } from './infrastructure/ai/openai-compat.client';
import { PlatformTeamController } from './presentation/http/platform-team.controller';
import { PlatformMailboxController } from './presentation/http/platform-mailbox.controller';
import { PlatformMailboxService } from './application/services/platform-mailbox.service';
import { PlatformMonitoringController } from './presentation/http/platform-monitoring.controller';
import { PlatformMonitoringService } from './application/services/platform-monitoring.service';
import { PlatformMailboxStore } from './infrastructure/mail/platform-mailbox.store';
import { ResendMailboxClient } from './infrastructure/mail/resend-mailbox.client';
import { PlatformTeamService } from './application/services/platform-team.service';
import { PlatformPrincipalService } from './application/services/platform-principal.service';
import { PlatformChangePasswordUseCase } from './application/commands/platform-change-password.usecase';
import { PlatformEmailSettingsService } from './application/services/platform-email-settings.service';
import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { IdentityModule } from '../identity/identity.module';
import { ConsumerModule } from '../consumer/consumer.module';
import { PlatformCatalogModule } from '../platform-catalog/platform-catalog.module';
import { AuditModule } from '../audit/audit.module';
import { FiscalConfigModule } from '../fiscal-config/fiscal-config.module';
import { FiscalizationModule } from '../fiscalization/fiscalization.module';
import { PlatformFiscalConfigController } from './presentation/http/platform-fiscal-config.controller';
import { UpsertFiscalConfigUseCase } from './application/commands/upsert-fiscal-config.usecase';
import { SetFiscalDepartmentsUseCase } from './application/commands/set-fiscal-departments.usecase';
import { CheckFiscalConnectionUseCase } from './application/commands/check-fiscal-connection.usecase';
import { SetFiscalCertUseCase } from './application/commands/set-fiscal-cert.usecase';
import { SetFiscalDeviceUseCase } from './application/commands/set-fiscal-device.usecase';
import { SetFiscalPrintModeUseCase } from './application/commands/set-fiscal-print-mode.usecase';
import { ListRestaurantBranchesUseCase } from './application/queries/list-restaurant-branches.usecase';
import { GetFiscalConfigStatusUseCase } from './application/queries/get-fiscal-config-status.usecase';
import { PASSWORD_HASHER } from '../identity/application/ports/password-hasher';
import { Argon2PasswordHasher } from '../identity/infrastructure/services/argon2-password-hasher';

import { PLATFORM_USER_REPOSITORY } from './domain/repositories/platform-user.repository';
import { ORGANIZATION_REPOSITORY } from './domain/repositories/organization.repository';
import { PLAN_REPOSITORY } from './domain/repositories/plan.repository';
import { SUBSCRIPTION_REPOSITORY } from './domain/repositories/subscription.repository';
import { ORGANIZATION_PROVISIONING_REPOSITORY } from './domain/repositories/provisioning.repository';
import { PLATFORM_TOKEN_SERVICE } from './application/ports/platform-token.service';
import { PLATFORM_REFRESH_TOKEN_REPOSITORY } from './application/ports/platform-refresh-token.repository';

import { PlatformLoginUseCase } from './application/commands/platform-login.usecase';
import { PlatformRefreshUseCase } from './application/commands/platform-refresh.usecase';
import { PlatformLogoutUseCase } from './application/commands/platform-logout.usecase';
import { PlatformGetMeUseCase } from './application/queries/platform-get-me.usecase';
import { ListPlansUseCase } from './application/queries/list-plans.usecase';
import { CreatePlanUseCase } from './application/commands/create-plan.usecase';
import { UpdatePlanUseCase } from './application/commands/update-plan.usecase';
import { DeactivatePlanUseCase } from './application/commands/deactivate-plan.usecase';
import { ProvisionOrganizationUseCase } from './application/commands/provision-organization.usecase';
import { ListOrganizationsUseCase } from './application/queries/list-organizations.usecase';
import { GetOrganizationUseCase } from './application/queries/get-organization.usecase';
import { SuspendOrganizationUseCase } from './application/commands/suspend-organization.usecase';
import { ActivateOrganizationUseCase } from './application/commands/activate-organization.usecase';
import { ChangePlanUseCase } from './application/commands/change-plan.usecase';
import { SetSubscriptionStatusUseCase } from './application/commands/set-subscription-status.usecase';
import { SUBSCRIPTION_HISTORY_REPOSITORY } from './application/ports/subscription-history.repository';
import { SubscriptionHistoryAppender } from './application/services/subscription-history-appender';
import { PrismaSubscriptionHistoryRepository } from './infrastructure/persistence/prisma-subscription-history.repository';
import { PlatformTokenIssuer } from './application/services/platform-token-issuer';

import { PrismaPlatformUserRepository } from './infrastructure/persistence/prisma-platform-user.repository';
import { PrismaPlatformRefreshTokenRepository } from './infrastructure/persistence/prisma-platform-refresh-token.repository';
import { PrismaPlanRepository } from './infrastructure/persistence/prisma-plan.repository';
import { PrismaOrganizationRepository } from './infrastructure/persistence/prisma-organization.repository';
import { PrismaSubscriptionRepository } from './infrastructure/persistence/prisma-subscription.repository';
import { PrismaOrganizationProvisioningRepository } from './infrastructure/persistence/prisma-organization-provisioning.repository';
import { PlatformJwtTokenService } from './infrastructure/services/platform-jwt-token.service';

import { PlatformAuthGuard } from './presentation/platform-auth.guard';
import { PlatformAuthController } from './presentation/http/platform-auth.controller';
import { PlansController } from './presentation/http/plans.controller';
import { OrganizationsController } from './presentation/http/organizations.controller';
import { SubscriptionsController } from './presentation/http/subscriptions.controller';
import { PlatformAdminController } from './presentation/http/platform-admin.controller';
import { PlatformConsumerListingController } from './presentation/http/platform-consumer-listing.controller';
import { PlatformCatalogItemsController } from './presentation/http/platform-catalog-items.controller';
import { PlatformCatalogTaxonomyController } from './presentation/http/platform-catalog-taxonomy.controller';
import { PLATFORM_ADMIN_QUERY } from './application/ports/platform-admin-query.port';
import { PlatformMenuImportController } from './presentation/http/platform-menu-import.controller';
import { ImportOrganizationMenuUseCase } from './application/commands/import-organization-menu.usecase';
import { MENU_IMPORT_STORE } from './application/ports/menu-import.store';
import { PrismaMenuImportStore } from './infrastructure/persistence/prisma-menu-import.store';
import { PrismaPlatformAdminQueryService } from './infrastructure/persistence/prisma-platform-admin-query.service';
import { GetOrgRestaurantsUseCase } from './application/queries/get-org-restaurants.usecase';
import { GetSubscriptionHistoryUseCase } from './application/queries/get-subscription-history.usecase';
import { ListPlatformUsersUseCase } from './application/queries/list-platform-users.usecase';
import { GetPlatformDashboardUseCase } from './application/queries/get-platform-dashboard.usecase';

/**
 * Platform (cross-tenant super-admin) module. Imports IdentityModule to reuse
 * SystemRoleSeeder + UserFactory + ID_GENERATOR for provisioning. All routes
 * live under /platform and are protected solely by PlatformAuthGuard.
 */
import { PlatformFeaturesController } from './presentation/http/platform-features.controller';
@Module({
  imports: [
    JwtModule.register({}),
    IdentityModule,
    ConsumerModule,
    PlatformCatalogModule,
    AuditModule,
    FiscalConfigModule,
    FiscalizationModule,
    NotificationsModule,
  ],
  controllers: [
    PlatformAuthController,
    // MONITOR-1
    PlatformMonitoringController,
    PlatformEmailController,
    PlatformAiController,
    PlatformSiteContentController,
    PublicSiteContentController,
    PlatformTeamController,
    PlatformMailboxController,
    PlansController,
    OrganizationsController,
    SubscriptionsController,
    PlatformAdminController,
    PlatformConsumerListingController,
    PlatformCatalogItemsController,
    PlatformCatalogTaxonomyController,
    PlatformFiscalConfigController,
    PlatformMenuImportController,
    PlatformFeaturesController,
  ],
  providers: [
    PlatformAuthGuard,
    PlatformTokenIssuer,
    // auth
    PlatformLoginUseCase,
    PlatformRefreshUseCase,
    PlatformLogoutUseCase,
    PlatformChangePasswordUseCase,
    PlatformEmailSettingsService,
    // AI-1 / CONTENT-1: Gemini translation + editable site content
    PlatformAiSettingsStore,
    GeminiClient,
    AiProviderKeysStore,
    OpenAiCompatClient,
    PlatformAiService,
    SiteContentService,
    // TEAM-1: platform team + permissions
    PlatformPrincipalService,
    PlatformTeamService,
    // MAILBOX-1: mailbox over Resend
    ResendMailboxClient,
    PlatformMailboxStore,
    PlatformMailboxService,
    PlatformMonitoringService,
    PlatformGetMeUseCase,
    // plans
    ListPlansUseCase,
    CreatePlanUseCase,
    UpdatePlanUseCase,
    DeactivatePlanUseCase,
    // organizations / provisioning
    ProvisionOrganizationUseCase,
    ListOrganizationsUseCase,
    GetOrganizationUseCase,
    SuspendOrganizationUseCase,
    ActivateOrganizationUseCase,
    // subscriptions
    ChangePlanUseCase,
    SetSubscriptionStatusUseCase,
    ActivatePendingSubscriptionUseCase,
    ApproveSignupUseCase,
    ConfirmOwnerEmailUseCase,
    PrismaSignupReviewReader,
    EmailVerifiedListener,
    SubscriptionHistoryAppender,
    // admin read panel
    GetOrgRestaurantsUseCase,
    GetSubscriptionHistoryUseCase,
    ListPlatformUsersUseCase,
    GetPlatformDashboardUseCase,
    // fiscal config (FISCAL-4)
    UpsertFiscalConfigUseCase,
    SetFiscalDepartmentsUseCase,
    CheckFiscalConnectionUseCase,
    GetFiscalConfigStatusUseCase,
    SetFiscalCertUseCase,
    SetFiscalDeviceUseCase,
    SetFiscalPrintModeUseCase,
    ListRestaurantBranchesUseCase,
    ImportOrganizationMenuUseCase,
    { provide: MENU_IMPORT_STORE, useClass: PrismaMenuImportStore },

    // port -> implementation bindings
    { provide: PLATFORM_USER_REPOSITORY, useClass: PrismaPlatformUserRepository },
    { provide: PLATFORM_REFRESH_TOKEN_REPOSITORY, useClass: PrismaPlatformRefreshTokenRepository },
    { provide: PLAN_REPOSITORY, useClass: PrismaPlanRepository },
    { provide: ORGANIZATION_REPOSITORY, useClass: PrismaOrganizationRepository },
    { provide: SUBSCRIPTION_REPOSITORY, useClass: PrismaSubscriptionRepository },
    {
      provide: ORGANIZATION_PROVISIONING_REPOSITORY,
      useClass: PrismaOrganizationProvisioningRepository,
    },
    { provide: PLATFORM_TOKEN_SERVICE, useClass: PlatformJwtTokenService },
    // reuse identity's argon2 hasher implementation
    { provide: PASSWORD_HASHER, useClass: Argon2PasswordHasher },
    { provide: SUBSCRIPTION_HISTORY_REPOSITORY, useClass: PrismaSubscriptionHistoryRepository },
    { provide: PLATFORM_ADMIN_QUERY, useClass: PrismaPlatformAdminQueryService },
  ],
  exports: [
    // AI-2: the admin assistant uses the platform's model connections.
    PlatformAiService,
    OpenAiCompatClient,
    // Reused by the self-serve account module (signup + owner change-plan + history).
    ProvisionOrganizationUseCase,
    ChangePlanUseCase,
    ListPlansUseCase,
    PLAN_REPOSITORY,
    SUBSCRIPTION_REPOSITORY,
    SUBSCRIPTION_HISTORY_REPOSITORY,
  ],
})
export class PlatformModule {}
