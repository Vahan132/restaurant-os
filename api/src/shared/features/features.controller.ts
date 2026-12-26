import { Body, ConflictException, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { IsIn } from 'class-validator';
import { RequirePermissions } from '../auth/permissions.decorator';
import { EdgeConfigService } from '../edge/edge-config.service';
import { CurrentTenant } from '../tenancy/current-tenant.decorator';
import type { TenantContext } from '../tenancy/tenant-context';
import { BUSINESS_TYPES, BusinessType } from './feature-catalog';
import { FeatureAccessService } from './feature-access.service';

export class EnabledFeaturesResponse {
  @ApiProperty({ type: [String], description: 'Enabled feature codes (core + switched on).' })
  enabled!: string[];

  @ApiProperty({
    enum: BUSINESS_TYPES,
    description: 'BIZTYPE-1: kind of business — apps adapt wording and the home screen.',
  })
  businessType!: BusinessType;
}

export class SetBusinessTypeDto {
  @ApiProperty({ enum: BUSINESS_TYPES })
  @IsIn(BUSINESS_TYPES)
  businessType!: BusinessType;
}

/** FEATURES-1 — what the signed-in account may use (apps hide the rest). */
@ApiTags('features')
@ApiBearerAuth()
@Controller('features')
export class FeaturesController {
  constructor(
    private readonly features: FeatureAccessService,
    private readonly edge: EdgeConfigService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Feature codes enabled for the current account + its business type.' })
  @ApiOkResponse({ type: EnabledFeaturesResponse })
  async list(@CurrentTenant() tenant: TenantContext): Promise<EnabledFeaturesResponse> {
    const p = await this.features.profile(tenant.organizationId);
    return { enabled: [...p.codes].sort(), businessType: p.businessType };
  }

  @Put('business-type')
  @RequirePermissions('SETTINGS_MANAGE')
  @ApiOperation({
    summary:
      'BIZTYPE-1: change the kind of business. Switches type defaults (e.g. Rooms) — the plan still limits.',
  })
  @ApiOkResponse({ type: EnabledFeaturesResponse })
  async setBusinessType(
    @CurrentTenant() tenant: TenantContext,
    @Body() dto: SetBusinessTypeDto,
  ): Promise<EnabledFeaturesResponse> {
    if (this.edge.isEdge) {
      throw new ConflictException({
        code: 'CLOUD_ONLY',
        message: 'Change the business type in the cloud admin.',
      });
    }
    await this.features.setBusinessType(tenant.organizationId, dto.businessType);
    return this.list(tenant);
  }
}
