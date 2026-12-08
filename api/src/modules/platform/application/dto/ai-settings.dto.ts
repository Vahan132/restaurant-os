import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { AI_PROVIDERS } from '../../infrastructure/ai/ai-providers';

/** AI-2: model ids differ per provider (gpt-4.1-mini, claude-…, models/gemini-…). */
const MODEL_ID = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/;

/** AI-1 — Platform Admin → AI & translation (Google Gemini). */
export class UpdateAiSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() enabled?: boolean;

  @ApiPropertyOptional({ example: 'gemini-2.5-flash' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  @Matches(/^[a-z0-9][a-z0-9.\-]*$/, { message: 'Use a Gemini model id such as gemini-2.5-flash.' })
  model?: string;

  @ApiPropertyOptional({
    description: 'Gemini API key (AIza…). Omit or leave blank to keep the saved key.',
  })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(300)
  // Google issues more than one key format (AIza…, AQ.…); Gemini itself verifies
  // the key on "Test connection", so only reject obvious paste mistakes here.
  @Matches(/^(\S{20,})?$/, {
    message: 'Paste the whole API key (at least 20 characters, no spaces).',
  })
  apiKey?: string;

  @ApiPropertyOptional({ description: 'true removes the saved key.' })
  @IsOptional()
  @IsBoolean()
  clearApiKey?: boolean;

  // ── AI-2: which provider/model does each job ──
  @ApiPropertyOptional({ enum: AI_PROVIDERS })
  @IsOptional()
  @IsIn(AI_PROVIDERS as unknown as string[])
  translationProvider?: string;

  @ApiPropertyOptional({ description: 'Blank = the provider default.' })
  @IsOptional()
  @IsString()
  @Matches(/^$|^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/, {
    message: 'Use a model id such as gpt-4.1-mini.',
  })
  translationModel?: string;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() assistantEnabled?: boolean;

  @ApiPropertyOptional({ enum: AI_PROVIDERS })
  @IsOptional()
  @IsIn(AI_PROVIDERS as unknown as string[])
  assistantProvider?: string;

  @ApiPropertyOptional({ description: 'Blank = the provider default.' })
  @IsOptional()
  @IsString()
  @Matches(/^$|^[A-Za-z0-9][A-Za-z0-9._:/-]{0,99}$/, {
    message: 'Use a model id such as claude-sonnet-5-5.',
  })
  assistantModel?: string;

  @ApiPropertyOptional({
    description: 'Chat messages per account per month.',
    minimum: 0,
    maximum: 100000,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100_000)
  assistantMonthlyLimit?: number;
}

/** AI-2: save, replace or remove one provider's key (and, for OpenAI/Claude, its URL). */
export class UpdateAiProviderDto {
  @ApiPropertyOptional({ description: 'API key. Omit or leave blank to keep the saved key.' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(400)
  @Matches(/^(\S{20,})?$/, {
    message: 'Paste the whole API key (at least 20 characters, no spaces).',
  })
  apiKey?: string;

  @ApiPropertyOptional({ description: 'true removes the saved key.' })
  @IsOptional()
  @IsBoolean()
  clearApiKey?: boolean;

  @ApiPropertyOptional({
    description: 'OpenAI-compatible base URL (https). Blank = the provider default.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  @Matches(/^$|^https:\/\/\S+$/, { message: 'Use an https:// URL.' })
  baseUrl?: string;
}

export class TestAiProviderDto {
  @ApiPropertyOptional({ description: 'Model to try; default = the provider default.' })
  @IsOptional()
  @IsString()
  @Matches(MODEL_ID, { message: 'Use a model id such as gpt-4.1-mini.' })
  model?: string;
}

export class AiProviderStatusResponse {
  @ApiProperty({ enum: AI_PROVIDERS }) provider!: string;
  @ApiProperty() label!: string;
  @ApiProperty() apiKeyConfigured!: boolean;
  @ApiProperty({ nullable: true, type: String }) apiKeyLast4!: string | null;
  @ApiProperty() envKeyPresent!: boolean;
  /** Has a key (saved or env). */
  @ApiProperty() ready!: boolean;
  @ApiProperty({ nullable: true, type: String }) baseUrl!: string | null;
  @ApiProperty() defaultBaseUrl!: string;
  @ApiProperty({ type: [String] }) suggestedModels!: string[];
  @ApiProperty({ nullable: true, type: String }) lastTestAt!: string | null;
  @ApiProperty({ nullable: true, type: Boolean }) lastTestOk!: boolean | null;
  @ApiProperty({ nullable: true, type: String }) lastTestError!: string | null;
}

export class AiJobResponse {
  @ApiProperty({ enum: AI_PROVIDERS }) provider!: string;
  @ApiProperty() model!: string;
}

export class AiAssistantSettingsResponse extends AiJobResponse {
  @ApiProperty() enabled!: boolean;
  @ApiProperty() monthlyLimit!: number;
  /** Switched on and its provider has a key. */
  @ApiProperty() ready!: boolean;
}

export class AiModelsResponse {
  @ApiProperty({ type: [String] }) models!: string[];
  @ApiProperty({ nullable: true, type: String }) error!: string | null;
}

export class AiSettingsResponse {
  @ApiProperty({ enum: ['GEMINI'] }) provider!: 'GEMINI';
  @ApiProperty() enabled!: boolean;
  @ApiProperty() model!: string;
  @ApiProperty() apiKeyConfigured!: boolean;
  @ApiProperty({ nullable: true, type: String }) apiKeyLast4!: string | null;
  @ApiProperty() encryptionAvailable!: boolean;
  @ApiProperty() envKeyPresent!: boolean;
  /** True when translation can run right now (key present and switched on). */
  @ApiProperty() ready!: boolean;
  @ApiProperty({ nullable: true, type: String }) lastTestAt!: string | null;
  @ApiProperty({ nullable: true, type: Boolean }) lastTestOk!: boolean | null;
  @ApiProperty({ nullable: true, type: String }) lastTestError!: string | null;
  @ApiProperty({ nullable: true, type: String }) updatedAt!: string | null;
  // AI-2
  @ApiProperty({ type: [AiProviderStatusResponse] }) providers!: AiProviderStatusResponse[];
  @ApiProperty({ type: AiJobResponse }) translation!: AiJobResponse;
  @ApiProperty({ type: AiAssistantSettingsResponse }) assistant!: AiAssistantSettingsResponse;
}

export class AiTestResponse {
  @ApiProperty() ok!: boolean;
  @ApiProperty({ nullable: true, type: String }) error!: string | null;
  @ApiProperty({ nullable: true, type: String }) sample!: string | null;
}

/** Translate free text from any Platform Admin form (nothing is saved). */
export class TranslateTextsDto {
  @ApiProperty({ example: 'en' })
  @IsString()
  @Matches(/^[a-z]{2,3}(-[A-Z]{2})?$/)
  sourceLocale!: string;

  @ApiProperty({ example: ['hy', 'ru'] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @Matches(/^[a-z]{2,3}(-[A-Z]{2})?$/, { each: true })
  targetLocales!: string[];

  @ApiProperty({
    description: 'id → source text. Up to 100 texts.',
    example: { name: 'Main hall' },
  })
  @IsObject()
  texts!: Record<string, string>;

  @ApiPropertyOptional({ enum: ['text', 'icu', 'markdown'] })
  @IsOptional()
  @IsIn(['text', 'icu', 'markdown'])
  format?: 'text' | 'icu' | 'markdown';

  @ApiPropertyOptional({ description: 'Where the text is used, as a hint for the model.' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  context?: string;
}

export class TranslationErrorDto {
  @ApiProperty() id!: string;
  @ApiProperty() locale!: string;
  @ApiProperty() message!: string;
}

export class TranslateTextsResponse {
  @ApiProperty({ description: 'id → locale → translated text' })
  translations!: Record<string, Record<string, string>>;
  @ApiProperty({ type: [TranslationErrorDto] })
  @Type(() => TranslationErrorDto)
  errors!: TranslationErrorDto[];
}
