import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from '@nestjs/swagger';
import { IsBoolean, IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { Request } from 'express';
import { ActiveBranchId } from '../../../shared/auth/active-branch.decorator';
import { BranchScoped } from '../../../shared/auth/branch-scoped.decorator';
import { RequirePermissions } from '../../../shared/auth/permissions.decorator';
import { RequiresFeature } from '../../../shared/features/requires-feature.decorator';
import { PERMISSIONS } from '../../identity/domain/permissions.catalog';
import { CurrentUser } from '../../../shared/tenancy/current-user.decorator';
import { CurrentUserContext } from '../../../shared/tenancy/tenant-context';
import {
  AssistantService,
  AssistantSettingsView,
  AssistantStatus,
  ConversationView,
} from '../application/assistant.service';
import { CallerContext } from '../application/own-api.client';

export class AssistantChatDto {
  @ApiPropertyOptional({ description: 'Continue this saved chat; omit to start a new one.' })
  @IsOptional()
  @IsString()
  @MaxLength(40)
  conversationId?: string;

  @ApiProperty({ description: "The user's new message.", maxLength: 4000 })
  @IsString()
  @MaxLength(4000)
  message!: string;

  @ApiPropertyOptional({ enum: ['en', 'hy', 'ru'] })
  @IsOptional()
  @IsIn(['en', 'hy', 'ru'])
  locale?: 'en' | 'hy' | 'ru';
}

export class AssistantActionDto {
  @ApiPropertyOptional({ enum: ['en', 'hy', 'ru'] })
  @IsOptional()
  @IsIn(['en', 'hy', 'ru'])
  locale?: 'en' | 'hy' | 'ru';
}

export class AssistantSettingsDto {
  @ApiProperty({
    description:
      'Allow sensitive actions (passwords, PINs, keys, billing, payments, HDM, hubs, devices).',
  })
  @IsBoolean()
  sensitiveActions!: boolean;

  @ApiPropertyOptional({ description: 'Required when turning on: the owner takes responsibility.' })
  @IsOptional()
  @IsBoolean()
  acknowledge?: boolean;
}

/**
 * AI-2 — the admin's AI assistant. Branch-scoped: it works on the caller's
 * active branch and, through the restaurant MCP tools, with the caller's own
 * sign-in — never more than they could do in the admin themselves.
 */
@ApiTags('assistant')
@ApiBearerAuth('access-token')
@BranchScoped()
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Get('status')
  @ApiOperation({ summary: 'Whether the assistant can be used here, and this month’s usage.' })
  status(@CurrentUser() user: CurrentUserContext): Promise<AssistantStatus> {
    return this.assistant.status(user.organizationId);
  }

  @RequiresFeature('AI_ASSISTANT')
  @Get('settings')
  @ApiOperation({ summary: "AI-4: this account's assistant options (sensitive actions switch)." })
  settingsGet(@CurrentUser() user: CurrentUserContext): Promise<AssistantSettingsView> {
    return this.assistant.getSettings(user.organizationId);
  }

  @RequiresFeature('AI_ASSISTANT')
  @RequirePermissions(PERMISSIONS.ROLE_MANAGE)
  @Put('settings')
  @ApiOperation({
    summary:
      'AI-4: turn sensitive actions on or off (owner only; turning on needs acknowledge=true). Never reachable from the chat itself.',
  })
  settingsPut(
    @Req() req: Request,
    @CurrentUser() user: CurrentUserContext,
    @ActiveBranchId() branchId: string,
    @Body() dto: AssistantSettingsDto,
  ): Promise<AssistantSettingsView> {
    return this.assistant.setSensitive(
      caller(req, user, branchId),
      dto.sensitiveActions,
      dto.acknowledge === true,
    );
  }

  @RequiresFeature('AI_ASSISTANT')
  @Get('conversations')
  @ApiOperation({ summary: 'AI-4: my saved chats in this branch, newest first.' })
  conversationsList(
    @Req() req: Request,
    @CurrentUser() user: CurrentUserContext,
    @ActiveBranchId() branchId: string,
  ) {
    return this.assistant.listConversations(caller(req, user, branchId));
  }

  @RequiresFeature('AI_ASSISTANT')
  @Get('conversations/:id')
  @ApiOperation({ summary: 'AI-4: open one of my saved chats.' })
  conversationGet(
    @Req() req: Request,
    @CurrentUser() user: CurrentUserContext,
    @ActiveBranchId() branchId: string,
    @Param('id') id: string,
  ): Promise<ConversationView> {
    return this.assistant.getConversation(caller(req, user, branchId), id);
  }

  @RequiresFeature('AI_ASSISTANT')
  @Delete('conversations/:id')
  @ApiOperation({ summary: 'AI-4: delete one of my saved chats.' })
  conversationDelete(
    @Req() req: Request,
    @CurrentUser() user: CurrentUserContext,
    @ActiveBranchId() branchId: string,
    @Param('id') id: string,
  ): Promise<{ deleted: boolean }> {
    return this.assistant.deleteConversation(caller(req, user, branchId), id);
  }

  @RequiresFeature('AI_ASSISTANT')
  @Post('chat')
  @HttpCode(200)
  @ApiOperation({
    summary:
      'One assistant turn on a saved chat: reads freely, stops at the first change for Confirm.',
  })
  chat(
    @Req() req: Request,
    @CurrentUser() user: CurrentUserContext,
    @ActiveBranchId() branchId: string,
    @Body() dto: AssistantChatDto,
  ): Promise<ConversationView> {
    return this.assistant.chat(caller(req, user, branchId), dto);
  }

  @RequiresFeature('AI_ASSISTANT')
  @Post('actions/:id/confirm')
  @HttpCode(200)
  @ApiOperation({ summary: 'Run a proposed change (once). Only its proposer, in the same branch.' })
  confirm(
    @Req() req: Request,
    @CurrentUser() user: CurrentUserContext,
    @ActiveBranchId() branchId: string,
    @Param('id') id: string,
    @Body() dto: AssistantActionDto,
  ): Promise<ConversationView> {
    return this.assistant.confirm(caller(req, user, branchId), id, dto?.locale);
  }

  @RequiresFeature('AI_ASSISTANT')
  @Post('actions/:id/decline')
  @HttpCode(200)
  @ApiOperation({ summary: 'Drop a proposed change.' })
  decline(
    @Req() req: Request,
    @CurrentUser() user: CurrentUserContext,
    @ActiveBranchId() branchId: string,
    @Param('id') id: string,
  ): Promise<ConversationView> {
    return this.assistant.decline(caller(req, user, branchId), id);
  }
}

function caller(req: Request, user: CurrentUserContext, branchId: string): CallerContext {
  const authorization = req.headers.authorization;
  if (typeof authorization !== 'string' || !/^Bearer\s+\S+$/.test(authorization)) {
    throw new UnauthorizedException();
  }
  return { authorization, branchId, userId: user.sub, organizationId: user.organizationId };
}
