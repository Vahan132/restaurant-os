import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { CurrentTenant } from '../tenancy/current-tenant.decorator';
import type { TenantContext } from '../tenancy/tenant-context';
import { FeatureAccessService } from './feature-access.service';

export class EnabledFeaturesResponse {
  @ApiProperty({ type: [String], description: 'Enabled feature codes (core + switched on).' })
  enabled!: string[];
}

/** FEATURES-1 — what the signed-in account may use (apps hide the rest). */
@ApiTags('features')
@ApiBearerAuth()
@Controller('features')
export class FeaturesController {
  constructor(private readonly features: FeatureAccessService) {}

  @Get()
  @ApiOperation({ summary: 'Feature codes enabled for the current account.' })
  @ApiOkResponse({ type: EnabledFeaturesResponse })
  async list(@CurrentTenant() tenant: TenantContext): Promise<EnabledFeaturesResponse> {
    const codes = await this.features.enabled(tenant.organizationId);
    return { enabled: [...codes].sort() };
  }
}
