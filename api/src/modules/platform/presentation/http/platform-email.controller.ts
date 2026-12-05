import { Body, Controller, Get, HttpCode, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../shared/auth/public.decorator';
import {
  EmailSettingsResponse,
  SendTestEmailDto,
  SendTestEmailResponse,
  UpdateEmailSettingsDto,
} from '../../application/dto/email-settings.dto';
import { PlatformAccessTokenPayload } from '../../application/ports/platform-token.service';
import { PlatformEmailSettingsService } from '../../application/services/platform-email-settings.service';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { PlatformSection } from '../platform-access.decorator';
import { CurrentPlatformUser } from '../platform-request';

/**
 * EMAIL-1 — platform-wide outbound email (Resend): API key (write-only, stored
 * encrypted), sender addresses, on/off switch and a test send.
 */
@ApiTags('Platform Email')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@PlatformSection('email')
@Controller('platform/email-settings')
export class PlatformEmailController {
  constructor(private readonly service: PlatformEmailSettingsService) {}

  @Get()
  @ApiOperation({ summary: 'Current email settings (never returns the API key).' })
  @ApiOkResponse({ type: EmailSettingsResponse })
  get(): Promise<EmailSettingsResponse> {
    return this.service.get();
  }

  @Put()
  @ApiOperation({ summary: 'Update email settings; a blank apiKey keeps the saved one.' })
  @ApiOkResponse({ type: EmailSettingsResponse })
  update(@Body() dto: UpdateEmailSettingsDto): Promise<EmailSettingsResponse> {
    return this.service.update(dto);
  }

  @Post('test')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send a test email from the support address.' })
  @ApiOkResponse({ type: SendTestEmailResponse })
  test(
    @Body() dto: SendTestEmailDto,
    @CurrentPlatformUser() principal: PlatformAccessTokenPayload,
  ): Promise<SendTestEmailResponse> {
    return this.service.sendTest(dto.to, principal.sub);
  }
}
