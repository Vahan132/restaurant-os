import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../shared/auth/public.decorator';
import { PlatformUserResponse } from '../../application/dto/responses';
import {
  CreateTeamMemberDto,
  PermissionSectionResponse,
  permissionCatalog,
  ResetTeamPasswordDto,
  TeamMemberWithPasswordResponse,
  UpdateTeamMemberDto,
} from '../../application/dto/team.dto';
import { PlatformAccessTokenPayload } from '../../application/ports/platform-token.service';
import { PlatformTeamService } from '../../application/services/platform-team.service';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { PlatformSuperAdminOnly } from '../platform-access.decorator';
import { CurrentPlatformUser } from '../platform-request';

/** TEAM-1 — the people who can sign in to Platform Admin, and what they may do. */
@ApiTags('Platform Team')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@PlatformSuperAdminOnly()
@Controller('platform/team')
export class PlatformTeamController {
  constructor(private readonly team: PlatformTeamService) {}

  @Get()
  @ApiOperation({ summary: 'Platform admins (team members).' })
  @ApiOkResponse({ type: [PlatformUserResponse] })
  list(): Promise<PlatformUserResponse[]> {
    return this.team.list();
  }

  @Get('permissions')
  @ApiOperation({ summary: 'Sections and actions that can be granted.' })
  @ApiOkResponse({ type: [PermissionSectionResponse] })
  permissions(): PermissionSectionResponse[] {
    return permissionCatalog();
  }

  @Post()
  @ApiOperation({
    summary: 'Add a team member (temporary password, must change at first sign-in).',
  })
  @ApiOkResponse({ type: TeamMemberWithPasswordResponse })
  create(@Body() dto: CreateTeamMemberDto): Promise<TeamMemberWithPasswordResponse> {
    return this.team.create(dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Change name, role, permissions or status (block/unblock).' })
  @ApiOkResponse({ type: PlatformUserResponse })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateTeamMemberDto,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<PlatformUserResponse> {
    return this.team.update(id, dto, me.sub);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Set a temporary password and sign the member out everywhere.' })
  @ApiOkResponse({ type: TeamMemberWithPasswordResponse })
  resetPassword(
    @Param('id') id: string,
    @Body() dto: ResetTeamPasswordDto,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<TeamMemberWithPasswordResponse> {
    return this.team.resetPassword(id, dto, me.sub);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove a team member and sign them out everywhere.' })
  async remove(
    @Param('id') id: string,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<void> {
    await this.team.remove(id, me.sub);
  }
}
