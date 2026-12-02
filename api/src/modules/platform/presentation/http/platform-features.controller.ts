import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Put,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsObject } from 'class-validator';
import { Public } from '../../../../shared/auth/public.decorator';
import {
  CORE_FEATURES,
  FEATURE_CATALOG,
  FEATURE_CODES,
} from '../../../../shared/features/feature-catalog';
import {
  FeatureAccessService,
  OrganizationFeatureState,
} from '../../../../shared/features/feature-access.service';
import { PlatformAuthGuard } from '../platform-auth.guard';

export class FeatureDefinitionResponse {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty() group!: string;
}

export class FeatureCatalogResponse {
  @ApiProperty({ type: [FeatureDefinitionResponse] }) features!: FeatureDefinitionResponse[];
  @ApiProperty({ type: [String], description: 'Always-on features (not switchable).' })
  core!: string[];
}

export class OrganizationFeatureRow {
  @ApiProperty() code!: string;
  @ApiProperty({ description: 'Included in the subscription plan.' }) inPlan!: boolean;
  @ApiPropertyOptional({
    type: Boolean,
    nullable: true,
    description: 'Super-admin override; null = follow the plan.',
  })
  override!: boolean | null;
  @ApiProperty({ description: 'Effective: on for this account.' }) enabled!: boolean;
}

export class OrganizationFeaturesResponse {
  @ApiPropertyOptional({ type: String, nullable: true }) planName!: string | null;
  @ApiProperty({ type: [OrganizationFeatureRow] }) features!: OrganizationFeatureRow[];
}

export class SetOrganizationFeaturesDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'boolean', nullable: true },
    description: 'Feature code → true (force on), false (force off) or null (follow the plan).',
    example: { ROOMS: true, INVENTORY: false, KDS: null },
  })
  @IsObject()
  overrides!: Record<string, boolean | null>;
}

function toResponse(st: OrganizationFeatureState): OrganizationFeaturesResponse {
  return {
    planName: st.planName,
    features: FEATURE_CODES.map((code) => ({
      code,
      inPlan: st.planModules === null ? true : st.planModules.includes(code),
      override: typeof st.overrides[code] === 'boolean' ? st.overrides[code]! : null,
      enabled: st.effective.includes(code),
    })),
  };
}

/** FEATURES-1 — Platform Admin: the feature catalog + per-account switches. */
@ApiTags('platform-features')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@Controller('platform')
export class PlatformFeaturesController {
  constructor(private readonly features: FeatureAccessService) {}

  @Get('features')
  @ApiOperation({ summary: 'Switchable features (plan modules that the apps enforce).' })
  @ApiOkResponse({ type: FeatureCatalogResponse })
  catalog(): FeatureCatalogResponse {
    return { features: FEATURE_CATALOG.map((f) => ({ ...f })), core: [...CORE_FEATURES] };
  }

  @Get('organizations/:id/features')
  @ApiOperation({ summary: "An account's features: plan default, override, effective." })
  @ApiOkResponse({ type: OrganizationFeaturesResponse })
  async get(@Param('id') id: string): Promise<OrganizationFeaturesResponse> {
    const st = await this.features.state(id);
    if (!st) throw this.notFound();
    return toResponse(st);
  }

  @Put('organizations/:id/features')
  @ApiOperation({ summary: 'Force features on/off for one account (null = follow the plan).' })
  @ApiOkResponse({ type: OrganizationFeaturesResponse })
  async set(
    @Param('id') id: string,
    @Body() dto: SetOrganizationFeaturesDto,
  ): Promise<OrganizationFeaturesResponse> {
    const changes: Record<string, boolean | null> = {};
    for (const [code, v] of Object.entries(dto.overrides ?? {})) {
      if (!(FEATURE_CODES as readonly string[]).includes(code)) {
        throw new BadRequestException({
          code: 'UNKNOWN_FEATURE',
          message: `Unknown feature ${code}.`,
        });
      }
      if (v !== null && typeof v !== 'boolean') {
        throw new BadRequestException({
          code: 'INVALID_FEATURE_VALUE',
          message: `${code} must be true, false or null.`,
        });
      }
      changes[code] = v;
    }
    const st = await this.features.setOverrides(id, changes);
    if (!st) throw this.notFound();
    return toResponse(st);
  }

  private notFound(): NotFoundException {
    return new NotFoundException({
      code: 'ORGANIZATION_NOT_FOUND',
      message: 'Organization not found.',
    });
  }
}
