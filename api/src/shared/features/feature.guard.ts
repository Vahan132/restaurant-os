import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Request } from 'express';
import type { FeatureCode } from './feature-catalog';
import { FeatureAccessService } from './feature-access.service';
import { REQUIRED_FEATURES_KEY } from './requires-feature.decorator';

/**
 * Global guard (after auth + tenant): enforces @RequiresFeature(...) for the
 * caller's organization. Routes without the decorator, and public routes (no
 * tenant), pass — public routes check explicitly.
 */
@Injectable()
export class FeatureGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly features: FeatureAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<FeatureCode[]>(REQUIRED_FEATURES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required || required.length === 0) return true;
    const request = context.switchToHttp().getRequest<Request>();
    const orgId = request.tenant?.organizationId;
    if (!orgId) return true;
    await this.features.assertEnabled(orgId, ...required);
    return true;
  }
}
