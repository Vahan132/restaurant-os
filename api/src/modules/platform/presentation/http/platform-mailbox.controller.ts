import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../shared/auth/public.decorator';
import {
  MailboxListQuery,
  MailboxSettingsResponse,
  MailListView,
  MailMessageView,
  MarkReadDto,
  SendMailDto,
  UpdateMailboxSettingsDto,
} from '../../application/dto/mailbox.dto';
import { PlatformAccessTokenPayload } from '../../application/ports/platform-token.service';
import { PlatformMailboxService } from '../../application/services/platform-mailbox.service';
import { PlatformAnyOf, PlatformSection } from '../platform-access.decorator';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { CurrentPlatformUser } from '../platform-request';

/**
 * MAILBOX-1/2 — Platform Admin mailbox over Resend. Per person: each admin
 * sees and sends only from their login email + shared addresses assigned in
 * Team. Read = mailbox.view, send/signature = mailbox.manage.
 */
@ApiTags('Platform Mailbox')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@PlatformSection('mailbox')
@Controller('platform/mailbox')
export class PlatformMailboxController {
  constructor(private readonly mailbox: PlatformMailboxService) {}

  @Get('settings')
  @ApiOperation({ summary: 'Mailbox addresses, signature and sender choices.' })
  @ApiOkResponse({ type: MailboxSettingsResponse })
  settings(
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<MailboxSettingsResponse> {
    return this.mailbox.settings(me.sub);
  }

  @Put('settings')
  @ApiOperation({ summary: 'Change mailbox addresses and signature.' })
  @ApiOkResponse({ type: MailboxSettingsResponse })
  updateSettings(
    @Body() dto: UpdateMailboxSettingsDto,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<MailboxSettingsResponse> {
    return this.mailbox.updateSettings(me.sub, dto);
  }

  @Get('inbox')
  @ApiOperation({ summary: 'Received messages (newest first), from Resend Receiving.' })
  @ApiOkResponse({ type: MailListView })
  inbox(
    @Query() q: MailboxListQuery,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<MailListView> {
    return this.mailbox.inbox(me.sub, q);
  }

  @Get('inbox/:id')
  @ApiOperation({ summary: 'One received message (marks it read).' })
  @ApiOkResponse({ type: MailMessageView })
  inboxMessage(
    @Param('id') id: string,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<MailMessageView> {
    return this.mailbox.inboxMessage(id, me.sub);
  }

  @Post('inbox/:id/read')
  @HttpCode(200)
  @PlatformAnyOf('mailbox.view')
  @ApiOperation({ summary: 'Mark a received message read or unread.' })
  setRead(
    @Param('id') id: string,
    @Body() dto: MarkReadDto,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<{ ok: true }> {
    return this.mailbox.setRead(id, dto.state, me.sub);
  }

  @Get('inbox/:id/attachments/:attachmentId')
  @ApiOperation({ summary: 'Short-lived download link for a received attachment.' })
  attachment(
    @Param('id') id: string,
    @Param('attachmentId') attachmentId: string,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<{ url: string; expiresAt: string | null }> {
    return this.mailbox.attachmentUrl(id, attachmentId, me.sub);
  }

  @Get('sent')
  @ApiOperation({ summary: 'Sent messages (everything sent with the Resend key, newest first).' })
  @ApiOkResponse({ type: MailListView })
  sent(
    @Query() q: MailboxListQuery,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<MailListView> {
    return this.mailbox.sent(me.sub, q);
  }

  @Get('sent/:id')
  @ApiOperation({ summary: 'One sent message with its delivery status.' })
  @ApiOkResponse({ type: MailMessageView })
  sentMessage(
    @Param('id') id: string,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<MailMessageView> {
    return this.mailbox.sentMessage(id, me.sub);
  }

  @Post('send')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send (or reply) from a mailbox address through Resend.' })
  send(
    @Body() dto: SendMailDto,
    @CurrentPlatformUser() me: PlatformAccessTokenPayload,
  ): Promise<{ id: string }> {
    return this.mailbox.send(me.sub, dto);
  }
}
