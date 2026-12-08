import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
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
import { IsArray, IsIn, IsOptional } from 'class-validator';
import { Request } from 'express';
import { ActiveBranchId } from '../../../shared/auth/active-branch.decorator';
import { BranchScoped } from '../../../shared/auth/branch-scoped.decorator';
import { RequiresFeature } from '../../../shared/features/requires-feature.decorator';
import { CurrentUser } from '../../../shared/tenancy/current-user.decorator';
import { CurrentUserContext } from '../../../shared/tenancy/tenant-context';
import {
  AssistantService,
  AssistantStatus,
  ChatTurnResult,
  ConfirmResult,
} from '../application/assistant.service';
import { CallerContext } from '../application/own-api.client';

export class AssistantChatDto {
  @ApiProperty({
    description:
      'The conversation so far (OpenAI chat format: user / assistant / tool messages), oldest first. Checked and trimmed on the server.',
    type: 'array',
    items: { type: 'object' },
  })
  @IsArray()
  messages!: unknown[];

  @ApiPropertyOptional({ enum: ['en', 'hy', 'ru'] })
  @IsOptional()
  @IsIn(['en', 'hy', 'ru'])
  locale?: 'en' | 'hy' | 'ru';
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
  @Post('chat')
  @HttpCode(200)
  @ApiOperation({
    summary: 'One assistant turn: reads freely, stops at the first change for Confirm.',
  })
  chat(
    @Req() req: Request,
    @CurrentUser() user: CurrentUserContext,
    @ActiveBranchId() branchId: string,
    @Body() dto: AssistantChatDto,
  ): Promise<ChatTurnResult> {
    return this.assistant.chat(caller(req, user, branchId), dto.messages, dto.locale);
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
  ): Promise<ConfirmResult> {
    return this.assistant.confirm(caller(req, user, branchId), id);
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
  ): Promise<{ toolCallId: string }> {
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
