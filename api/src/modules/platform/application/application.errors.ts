import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

/** Platform application-level error helpers (standard error shape). */

export const PlatformInvalidCredentials = () =>
  new UnauthorizedException({
    code: 'PLATFORM_INVALID_CREDENTIALS',
    message: 'Invalid email or password.',
  });

export const PlatformAccountBlocked = () =>
  new ForbiddenException({ code: 'PLATFORM_ACCOUNT_BLOCKED', message: 'This account is blocked.' });

export const PlatformInvalidRefreshToken = () =>
  new UnauthorizedException({
    code: 'PLATFORM_INVALID_REFRESH_TOKEN',
    message: 'Refresh token is invalid, expired, or has been revoked.',
  });

export const PlatformUserNotFound = () =>
  new NotFoundException({ code: 'PLATFORM_USER_NOT_FOUND', message: 'Platform user not found.' });

export const PlanNotFound = () =>
  new NotFoundException({ code: 'PLAN_NOT_FOUND', message: 'Plan not found.' });

export const PlanCodeAlreadyExists = () =>
  new ConflictException({ code: 'PLAN_CODE_ALREADY_EXISTS', message: 'Plan code already exists.' });

export const OrganizationNotFound = () =>
  new NotFoundException({ code: 'ORGANIZATION_NOT_FOUND', message: 'Organization not found.' });

export const OrganizationSlugAlreadyExists = () =>
  new ConflictException({
    code: 'ORGANIZATION_SLUG_ALREADY_EXISTS',
    message: 'Organization slug already exists.',
  });

export const SubscriptionNotFound = () =>
  new NotFoundException({ code: 'SUBSCRIPTION_NOT_FOUND', message: 'Subscription not found.' });

export const PlatformWrongCurrentPassword = () =>
  new BadRequestException({
    code: 'PLATFORM_WRONG_CURRENT_PASSWORD',
    message: 'The current password is not correct.',
  });

export const PlatformSamePassword = () =>
  new BadRequestException({
    code: 'PLATFORM_SAME_PASSWORD',
    message: 'Choose a password different from the current one.',
  });

export const EmailNotConfigured = () =>
  new BadRequestException({
    code: 'EMAIL_NOT_CONFIGURED',
    message: 'Save a Resend API key first.',
  });

export const EmailEncryptionUnavailable = () =>
  new BadRequestException({
    code: 'EMAIL_ENCRYPTION_UNAVAILABLE',
    message:
      'FISCAL_MASTER_KEK is not set on the server, so the API key cannot be stored encrypted. Set it in .env (openssl rand -hex 32) or use RESEND_API_KEY.',
  });

/* ── AI-1 / CONTENT-1 ─────────────────────────────────────────────────────── */

export const AiNotConfigured = () =>
  new BadRequestException({
    code: 'AI_NOT_CONFIGURED',
    message: 'Connect Google Gemini first: Platform Admin → AI & translation.',
  });

export const AiDisabled = () =>
  new BadRequestException({
    code: 'AI_DISABLED',
    message: 'Gemini translation is turned off. Turn it on in Platform Admin → AI & translation.',
  });

export const AiEncryptionUnavailable = () =>
  new BadRequestException({
    code: 'AI_ENCRYPTION_UNAVAILABLE',
    message:
      'FISCAL_MASTER_KEK is not set on the server, so the API key cannot be stored encrypted. Set it in .env (openssl rand -hex 32) or use GEMINI_API_KEY.',
  });

export const AiProviderError = (message: string) =>
  new BadRequestException({ code: 'AI_PROVIDER_ERROR', message });

export const ContentSurfaceNotFound = () =>
  new NotFoundException({ code: 'CONTENT_SURFACE_NOT_FOUND', message: 'Unknown content surface.' });

export const ContentCatalogNotSynced = (detail: string) =>
  new ConflictException({
    code: 'CONTENT_CATALOG_NOT_SYNCED',
    message: `The content list hasn't been loaded from the app yet. ${detail}`,
  });

export const ContentSyncFailed = (detail: string) =>
  new BadRequestException({ code: 'CONTENT_SYNC_FAILED', message: detail });

export const ContentInvalidValue = (
  details: Array<{ key: string; locale: string; message: string }>,
) =>
  new BadRequestException({
    code: 'CONTENT_INVALID_VALUE',
    message:
      details.length === 1
        ? `${details[0].key} (${details[0].locale}): ${details[0].message}`
        : `${details.length} values are invalid.`,
    details,
  });

/* ── TEAM-1: platform team management ─────────────────────────────────────── */

export const PlatformEmailTaken = () =>
  new ConflictException({
    code: 'PLATFORM_EMAIL_TAKEN',
    message: 'A platform admin with this email already exists.',
  });

export const PlatformUnknownPermissions = (unknown: string[]) =>
  new BadRequestException({
    code: 'PLATFORM_UNKNOWN_PERMISSIONS',
    message: `Unknown permission(s): ${unknown.join(', ')}.`,
  });

export const PlatformCannotChangeSelf = (what: string) =>
  new BadRequestException({
    code: 'PLATFORM_CANNOT_CHANGE_SELF',
    message: `You can't ${what} your own account. Ask another super admin.`,
  });

export const PlatformLastSuperAdmin = () =>
  new BadRequestException({
    code: 'PLATFORM_LAST_SUPER_ADMIN',
    message: 'At least one active super admin must remain.',
  });

// ── MENU-UPLOAD-1 ────────────────────────────────────────────────────────────
export const MenuImportRestaurantNotFound = () =>
  new NotFoundException({
    code: 'MENU_IMPORT_RESTAURANT_NOT_FOUND',
    message: 'Restaurant not found in this organization.',
  });

export const MenuImportBranchNotFound = (ids: string[]) =>
  new BadRequestException({
    code: 'MENU_IMPORT_BRANCH_NOT_FOUND',
    message: `Branch(es) not found in this restaurant: ${ids.join(', ')}.`,
  });

export const MenuImportNoBranches = () =>
  new BadRequestException({
    code: 'MENU_IMPORT_NO_BRANCHES',
    message: 'Choose at least one branch.',
  });

export const MenuImportNoFile = () =>
  new BadRequestException({ code: 'MENU_IMPORT_NO_FILE', message: 'Attach a .xlsx or .csv file.' });

export const MenuImportInvalidFile = (detail: string) =>
  new BadRequestException({ code: 'MENU_IMPORT_INVALID_FILE', message: detail });
