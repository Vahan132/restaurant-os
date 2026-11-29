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
