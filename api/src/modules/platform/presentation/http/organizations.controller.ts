import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Paginated } from '../../../../shared/application/pagination';
import { Public } from '../../../../shared/auth/public.decorator';
import { ActivateOrganizationUseCase } from '../../application/commands/activate-organization.usecase';
import { ApproveSignupUseCase } from '../../application/commands/approve-signup.usecase';
import { ConfirmOwnerEmailUseCase } from '../../application/commands/confirm-owner-email.usecase';
import { SignupReviewResponse } from '../../application/dto/signup-review.dto';
import { PrismaSignupReviewReader } from '../../infrastructure/persistence/prisma-signup-review.reader';
import { ProvisionOrganizationUseCase } from '../../application/commands/provision-organization.usecase';
import { SuspendOrganizationUseCase } from '../../application/commands/suspend-organization.usecase';
import { CurrentPlatformUser } from '../platform-request';
import { PlatformAccessTokenPayload } from '../../application/ports/platform-token.service';
import { ProvisionOrganizationDto } from '../../application/dto/provision.dto';
import {
  OrganizationDetailResponse,
  OrganizationSummaryResponse,
  ProvisionResponse,
} from '../../application/dto/responses';
import { GetOrganizationUseCase } from '../../application/queries/get-organization.usecase';
import { ListOrganizationsUseCase } from '../../application/queries/list-organizations.usecase';
import { ListOrganizationsQuery } from '../../application/dto/list-organizations.query';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { PlatformAnyOf, PlatformSection } from '../platform-access.decorator';
import { Inject } from '@nestjs/common';
import {
  PLATFORM_ADMIN_QUERY,
  PlatformAdminQuery,
} from '../../application/ports/platform-admin-query.port';

@ApiTags('platform-organizations')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@PlatformSection('organizations')
@Controller('platform/organizations')
export class OrganizationsController {
  constructor(
    private readonly provision: ProvisionOrganizationUseCase,
    private readonly listOrganizations: ListOrganizationsUseCase,
    private readonly getOrganization: GetOrganizationUseCase,
    @Inject(PLATFORM_ADMIN_QUERY) private readonly adminQuery: PlatformAdminQuery,
    private readonly suspend: SuspendOrganizationUseCase,
    private readonly activate: ActivateOrganizationUseCase,
    private readonly approveSignup: ApproveSignupUseCase,
    private readonly confirmOwnerEmail: ConfirmOwnerEmailUseCase,
    private readonly signupReviews: PrismaSignupReviewReader,
  ) {}

  @Get(':id/signup-review')
  @ApiOperation({ summary: 'Self-serve signup review: owner, email confirmation, plan, status.' })
  @ApiOkResponse({ type: SignupReviewResponse })
  async signupReview(@Param('id') id: string): Promise<SignupReviewResponse> {
    const r = await this.signupReviews.get(id);
    if (!r) {
      throw new NotFoundException({
        code: 'ORGANIZATION_NOT_FOUND',
        message: 'Organization not found.',
      });
    }
    return { ...r, ownerNotified: null };
  }

  @Post(':id/approve')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'Approve a pending self-serve signup: start the trial of the chosen plan and email the owner.',
  })
  @ApiOkResponse({ type: SignupReviewResponse })
  async approve(
    @CurrentPlatformUser() actor: PlatformAccessTokenPayload,
    @Param('id') id: string,
  ): Promise<SignupReviewResponse> {
    const r = await this.approveSignup.execute({ organizationId: id, platformUserId: actor.sub });
    return { ...r.review, ownerNotified: r.ownerNotified };
  }

  @Post(':id/confirm-owner-email')
  @HttpCode(200)
  @ApiOperation({
    summary:
      "Confirm the owner's email on their behalf (skips the confirmation link). Does not approve the account.",
  })
  @ApiOkResponse({ type: SignupReviewResponse })
  async confirmEmail(
    @CurrentPlatformUser() actor: PlatformAccessTokenPayload,
    @Param('id') id: string,
  ): Promise<SignupReviewResponse> {
    const r = await this.confirmOwnerEmail.execute({
      organizationId: id,
      platformUserId: actor.sub,
    });
    return { ...r, ownerNotified: null };
  }

  @Post()
  @ApiOperation({
    summary: 'Provision a full account (org+subscription+restaurant+settings+roles+owner).',
  })
  @ApiCreatedResponse({ type: ProvisionResponse })
  async create(
    @CurrentPlatformUser() actor: PlatformAccessTokenPayload,
    @Body() dto: ProvisionOrganizationDto,
  ): Promise<ProvisionResponse> {
    return this.provision.execute({
      org: dto.org,
      planCode: dto.planCode,
      restaurant: dto.restaurant,
      owner: dto.owner,
      actorUserId: actor.sub,
    });
  }

  // Org list feeds the dashboard and the Users filter too.
  @PlatformAnyOf('organizations.view', 'dashboard.view', 'users.view')
  @Get()
  @ApiOperation({ summary: 'List organizations (paginated, platform-wide).' })
  @ApiOkResponse({ type: [OrganizationSummaryResponse] })
  async list(
    @Query() query: ListOrganizationsQuery,
  ): Promise<Paginated<OrganizationSummaryResponse>> {
    const page = await this.listOrganizations.execute({ page: query.page, limit: query.limit });
    return {
      data: page.data.map(OrganizationSummaryResponse.fromListItem),
      pagination: page.pagination,
    };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get an organization with restaurants + subscription.' })
  @ApiOkResponse({ type: OrganizationDetailResponse })
  async get(@Param('id') id: string): Promise<OrganizationDetailResponse> {
    const detail = await this.getOrganization.execute({ organizationId: id });
    const billing = await this.adminQuery.orgBilling(id);
    return OrganizationDetailResponse.from(
      detail,
      billing as unknown as Record<string, unknown> | null,
    );
  }

  @Post(':id/suspend')
  @HttpCode(200)
  @ApiOperation({ summary: 'Suspend an organization.' })
  @ApiOkResponse({ type: OrganizationSummaryResponse })
  async suspendOrg(
    @CurrentPlatformUser() actor: PlatformAccessTokenPayload,
    @Param('id') id: string,
  ): Promise<OrganizationSummaryResponse> {
    const org = await this.suspend.execute({ organizationId: id, actorUserId: actor.sub });
    return OrganizationSummaryResponse.fromAggregate(org);
  }

  @Post(':id/activate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Activate (un-suspend) an organization.' })
  @ApiOkResponse({ type: OrganizationSummaryResponse })
  async activateOrg(@Param('id') id: string): Promise<OrganizationSummaryResponse> {
    const org = await this.activate.execute({ organizationId: id });
    return OrganizationSummaryResponse.fromAggregate(org);
  }
}
