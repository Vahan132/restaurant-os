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
import { IsIn, IsObject, IsOptional } from 'class-validator';
import { Public } from '../../../../shared/auth/public.decorator';
import {
  BUSINESS_TYPE_DEFAULT_OFF,
  BUSINESS_TYPES,
  BusinessType,
  CORE_FEATURES,
  FEATURE_APPS,
  FEATURE_CATALOG,
  FEATURE_CODES,
  isAppFunction,
} from '../../../../shared/features/feature-catalog';
import {
  FeatureAccessService,
  OrganizationFeatureState,
} from '../../../../shared/features/feature-access.service';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { PlatformSection } from '../platform-access.decorator';

export class FeatureDefinitionResponse {
  @ApiProperty() code!: string;
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty() group!: string;
  @ApiPropertyOptional({
    enum: FEATURE_APPS,
    description: 'APPFN-1: set when this is a function of one app (not sold by plan).',
  })
  app?: string;
}

export class FeatureCatalogResponse {
  @ApiProperty({ type: [FeatureDefinitionResponse] }) features!: FeatureDefinitionResponse[];
  @ApiProperty({ type: [String], description: 'Always-on features (not switchable).' })
  core!: string[];
  @ApiProperty({ enum: BUSINESS_TYPES, isArray: true }) businessTypes!: string[];
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'array', items: { type: 'string' } },
    description: 'BIZTYPE-1: features each business type switches off by default.',
  })
  businessTypeDefaultOff!: Record<string, string[]>;
}

export class OrganizationFeatureRow {
  @ApiProperty() code!: string;
  @ApiProperty({ description: 'Included in the subscription plan.' }) inPlan!: boolean;
  @ApiProperty({ description: 'BIZTYPE-1: on by default for the business type.' })
  typeDefault!: boolean;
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
  @ApiProperty({ enum: BUSINESS_TYPES }) businessType!: string;
  @ApiProperty({ type: [OrganizationFeatureRow] }) features!: OrganizationFeatureRow[];
}

export class SetOrganizationFeaturesDto {
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'boolean', nullable: true },
    description: 'Feature code → true (force on), false (force off) or null (follow the plan).',
    example: { ROOMS: true, INVENTORY: false, KDS: null },
  })
  @IsOptional()
  @IsObject()
  overrides?: Record<string, boolean | null>;

  @ApiPropertyOptional({
    enum: BUSINESS_TYPES,
    description: 'BIZTYPE-1: change the kind of business.',
  })
  @IsOptional()
  @IsIn(BUSINESS_TYPES)
  businessType?: BusinessType;
}

function toResponse(st: OrganizationFeatureState): OrganizationFeaturesResponse {
  const typeOff = BUSINESS_TYPE_DEFAULT_OFF[st.businessType] ?? [];
  return {
    planName: st.planName,
    businessType: st.businessType,
    features: FEATURE_CODES.map((code) => ({
      code,
      inPlan: st.planModules === null || isAppFunction(code) ? true : st.planModules.includes(code),
      typeDefault: !typeOff.includes(code),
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
@PlatformSection('organizations')
@Controller('platform')
export class PlatformFeaturesController {
  constructor(private readonly features: FeatureAccessService) {}

  @Get('features')
  @ApiOperation({ summary: 'Switchable features (plan modules that the apps enforce).' })
  @ApiOkResponse({ type: FeatureCatalogResponse })
  catalog(): FeatureCatalogResponse {
    return {
      features: FEATURE_CATALOG.map((f) => ({ ...f })),
      core: [...CORE_FEATURES],
      businessTypes: [...BUSINESS_TYPES],
      businessTypeDefaultOff: Object.fromEntries(
        BUSINESS_TYPES.map((t) => [t, [...BUSINESS_TYPE_DEFAULT_OFF[t]]]),
      ),
    };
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
    if (dto.businessType) {
      if (!(await this.features.setBusinessType(id, dto.businessType))) throw this.notFound();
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
