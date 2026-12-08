import { ForbiddenException } from '@nestjs/common';

/** 403 for a switched-off feature. Clients hide the screen on this code. */
export function FeatureDisabled(feature: string): ForbiddenException {
  return new ForbiddenException({
    code: 'FEATURE_DISABLED',
    message: 'This feature is not enabled for your account.',
    details: { feature },
  });
}
