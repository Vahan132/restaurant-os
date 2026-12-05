import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';

const LOCALE = /^[a-z]{2,3}(-[A-Z]{2})?$/;

/** CONTENT-1 — one edited value. */
export class ContentChangeDto {
  @ApiProperty({ example: 'home.hero.title' }) @IsString() @MaxLength(300) key!: string;
  @ApiProperty({ example: 'hy' }) @IsString() @Matches(LOCALE) locale!: string;
  @ApiProperty() @IsString() @MaxLength(200_000) value!: string;
}

export class SaveContentDto {
  @ApiProperty({ type: [ContentChangeDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ContentChangeDto)
  changes!: ContentChangeDto[];
}

export class ContentRefDto {
  @ApiProperty() @IsString() @MaxLength(300) key!: string;
  @ApiProperty() @IsString() @Matches(LOCALE) locale!: string;
}

export class RevertContentDto {
  @ApiProperty({ type: [ContentRefDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => ContentRefDto)
  items!: ContentRefDto[];
}

export class TranslateContentDto {
  @ApiProperty({ description: 'Content keys to translate (max 100 per call).' })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @IsString({ each: true })
  keys!: string[];

  @ApiPropertyOptional({ description: 'Defaults to the surface default locale (en).' })
  @IsOptional()
  @IsString()
  @Matches(LOCALE)
  sourceLocale?: string;

  @ApiPropertyOptional({ description: 'Defaults to every other locale.' })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @Matches(LOCALE, { each: true })
  targetLocales?: string[];

  @ApiPropertyOptional({
    description: 'Unsaved source text per key (what is typed in the editor right now).',
  })
  @IsOptional()
  sourceOverrides?: Record<string, string>;

  @ApiPropertyOptional({ description: 'true (default) saves the translations as overrides.' })
  @IsOptional()
  @IsBoolean()
  save?: boolean;
}

export class ContentValueView {
  @ApiProperty() value!: string;
  @ApiProperty() bundled!: string;
  @ApiProperty() overridden!: boolean;
  @ApiProperty({ nullable: true, type: String }) source!: 'MANUAL' | 'AI' | null;
  @ApiProperty({ nullable: true, type: String }) updatedAt!: string | null;
}

export class ContentEntryView {
  @ApiProperty() key!: string;
  @ApiProperty() section!: string;
  @ApiProperty({ enum: ['text', 'icu', 'markdown', 'i18next'] })
  format!: 'text' | 'icu' | 'markdown' | 'i18next';
  @ApiProperty({ description: 'locale → value' }) values!: Record<string, ContentValueView>;
  /** Source text changed after this locale's translation (needs re-translating). */
  @ApiProperty({ type: [String] }) staleLocales!: string[];
}

export class ContentSurfaceView {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['website', 'web-app', 'mobile-app'] }) kind!:
    'website' | 'web-app' | 'mobile-app';
  @ApiProperty() name!: string;
  @ApiProperty() description!: string;
  @ApiProperty() synced!: boolean;
  @ApiProperty({ nullable: true, type: String }) syncedAt!: string | null;
  @ApiProperty({ type: [String] }) locales!: string[];
  @ApiProperty({ nullable: true, type: String }) defaultLocale!: string | null;
  @ApiProperty() entryCount!: number;
  @ApiProperty() overrideCount!: number;
}

export class ContentSurfaceDetail extends ContentSurfaceView {
  @ApiProperty({ type: [ContentEntryView] }) entries!: ContentEntryView[];
}

export class TranslateContentResponse {
  @ApiProperty() translations!: Record<string, Record<string, string>>;
  @ApiProperty() errors!: Array<{ id: string; locale: string; message: string }>;
  @ApiProperty() saved!: number;
}

export class PublicContentResponse {
  @ApiProperty() surface!: string;
  @ApiProperty() locale!: string;
  @ApiProperty({ description: 'key → value (only edited keys; everything else is bundled).' })
  values!: Record<string, string>;
  @ApiProperty({ nullable: true, type: String }) updatedAt!: string | null;
}
