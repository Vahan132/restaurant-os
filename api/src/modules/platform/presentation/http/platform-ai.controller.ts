import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../shared/auth/public.decorator';
import {
  AiSettingsResponse,
  AiTestResponse,
  TranslateTextsDto,
  TranslateTextsResponse,
  UpdateAiSettingsDto,
} from '../../application/dto/ai-settings.dto';
import { PlatformAiService } from '../../application/services/platform-ai.service';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { PlatformAnyOf, PlatformAuthenticated, PlatformSection } from '../platform-access.decorator';

const MAX_TEXTS = 100;
const MAX_CHARS = 60_000;

/**
 * AI-1 — Google Gemini connection (API key write-only, stored encrypted; model;
 * on/off; test) and the generic translate endpoint behind every "Translate"
 * button in Platform Admin forms.
 */
@ApiTags('Platform AI')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@PlatformSection('ai')
@Controller('platform/ai')
export class PlatformAiController {
  constructor(private readonly service: PlatformAiService) {}

  // Non-secret status: every Translate button needs to know if Gemini is ready.
  @PlatformAuthenticated()
  @Get('settings')
  @ApiOperation({ summary: 'Current Gemini settings (never returns the API key).' })
  @ApiOkResponse({ type: AiSettingsResponse })
  get(): Promise<AiSettingsResponse> {
    return this.service.getSettings();
  }

  @Put('settings')
  @ApiOperation({ summary: 'Update Gemini settings; a blank apiKey keeps the saved one.' })
  @ApiOkResponse({ type: AiSettingsResponse })
  update(@Body() dto: UpdateAiSettingsDto): Promise<AiSettingsResponse> {
    return this.service.updateSettings(dto);
  }

  @Post('settings/test')
  @HttpCode(200)
  @ApiOperation({ summary: 'Check the key/model and translate a sample sentence.' })
  @ApiOkResponse({ type: AiTestResponse })
  test(): Promise<AiTestResponse> {
    return this.service.test();
  }

  @PlatformAnyOf('content.manage', 'attributes.manage', 'catalog.manage', 'ai.manage')
  @Post('translate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Translate texts between languages (nothing is saved).' })
  @ApiOkResponse({ type: TranslateTextsResponse })
  async translate(@Body() dto: TranslateTextsDto): Promise<TranslateTextsResponse> {
    const entries = Object.entries(dto.texts ?? {});
    if (!entries.length || entries.length > MAX_TEXTS) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: `Send between 1 and ${MAX_TEXTS} texts.`,
      });
    }
    let chars = 0;
    for (const [id, text] of entries) {
      if (typeof text !== 'string' || id.length > 200) {
        throw new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'texts must map ids to strings.',
        });
      }
      chars += text.length;
    }
    if (chars > MAX_CHARS) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'The texts are too long.',
      });
    }
    return this.service.translate(
      dto.sourceLocale,
      dto.targetLocales,
      entries.map(([id, text]) => ({
        id,
        text,
        format: dto.format ?? 'text',
        context: dto.context,
      })),
    );
  }
}
