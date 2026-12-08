import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Put,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../shared/auth/public.decorator';
import {
  AiModelsResponse,
  AiSettingsResponse,
  AiTestResponse,
  TestAiProviderDto,
  UpdateAiProviderDto,
  TranslateTextsDto,
  TranslateTextsResponse,
  UpdateAiSettingsDto,
} from '../../application/dto/ai-settings.dto';
import { PlatformAiService } from '../../application/services/platform-ai.service';
import { AiProvider, isAiProvider } from '../../infrastructure/ai/ai-providers';
import { PlatformAuthGuard } from '../platform-auth.guard';
import {
  PlatformAnyOf,
  PlatformAuthenticated,
  PlatformSection,
} from '../platform-access.decorator';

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

  // ── AI-2: provider connections (OpenAI, Claude, Gemini) ──

  @Put('providers/:provider')
  @ApiOperation({
    summary: 'Save, replace or remove a provider key / base URL (key is write-only).',
  })
  @ApiOkResponse({ type: AiSettingsResponse })
  updateProvider(
    @Param('provider') provider: string,
    @Body() dto: UpdateAiProviderDto,
  ): Promise<AiSettingsResponse> {
    return this.service.updateProvider(parseProvider(provider), dto);
  }

  @Post('providers/:provider/test')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send one short message to the provider with the given model.' })
  @ApiOkResponse({ type: AiTestResponse })
  testProvider(
    @Param('provider') provider: string,
    @Body() dto: TestAiProviderDto,
  ): Promise<AiTestResponse> {
    return this.service.testProvider(parseProvider(provider), dto.model);
  }

  @Get('providers/:provider/models')
  @ApiOperation({ summary: 'Model ids the saved key can use (as the provider lists them).' })
  @ApiOkResponse({ type: AiModelsResponse })
  models(@Param('provider') provider: string): Promise<AiModelsResponse> {
    return this.service.listModels(parseProvider(provider));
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

function parseProvider(raw: string): AiProvider {
  const p = raw.toUpperCase();
  if (!isAiProvider(p)) {
    throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Unknown AI provider.' });
  }
  return p;
}
