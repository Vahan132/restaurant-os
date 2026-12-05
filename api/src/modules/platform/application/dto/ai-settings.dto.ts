import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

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
