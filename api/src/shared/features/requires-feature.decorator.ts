import { SetMetadata } from '@nestjs/common';
import type { FeatureCode } from './feature-catalog';

export const REQUIRED_FEATURES_KEY = 'requiredFeatures';

/**
 * @RequiresFeature('INVENTORY') — the caller's organization must have the
 * feature enabled (plan + super-admin override), else 403 FEATURE_DISABLED.
 * Enforced by FeatureGuard on authenticated routes. Public routes check
 * explicitly with FeatureAccessService.assertEnabledForRestaurant().
 */
export const RequiresFeature = (...features: FeatureCode[]) =>
  SetMetadata(REQUIRED_FEATURES_KEY, features);
