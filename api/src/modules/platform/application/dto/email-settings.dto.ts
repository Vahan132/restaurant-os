import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

/** EMAIL-1 — Platform Admin → Email (Resend). */
export class UpdateEmailSettingsDto {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() enabled?: boolean;

  @ApiPropertyOptional({
    description: 'Resend API key (re_…). Omit or leave blank to keep the saved key.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  @Matches(/^(re_[A-Za-z0-9_-]{8,})?$/, { message: 'A Resend API key starts with "re_".' })
  apiKey?: string;

  @ApiPropertyOptional({ description: 'true removes the saved key.' })
  @IsOptional()
  @IsBoolean()
  clearApiKey?: boolean;

  @ApiPropertyOptional({ example: 'ArtRestOS' })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  fromName?: string;

  @ApiPropertyOptional({ example: 'no-reply@artrestos.am' })
  @IsOptional()
  @IsEmail()
  noReplyEmail?: string;

  @ApiPropertyOptional({ example: 'support@artrestos.am' })
  @IsOptional()
  @IsEmail()
  supportEmail?: string;
}

export class SendTestEmailDto {
  @ApiProperty({ example: 'support@artrestos.am' })
  @IsEmail()
  to!: string;
}

export class EmailSettingsResponse {
  @ApiProperty() enabled!: boolean;
  @ApiProperty({ enum: ['RESEND'] }) provider!: 'RESEND';
  @ApiProperty() apiKeyConfigured!: boolean;
  @ApiProperty({ nullable: true, type: String }) apiKeyLast4!: string | null;
  @ApiProperty() encryptionAvailable!: boolean;
  @ApiProperty() envKeyPresent!: boolean;
  @ApiProperty() fromName!: string;
  @ApiProperty() noReplyEmail!: string;
  @ApiProperty() supportEmail!: string;
  @ApiProperty({ nullable: true, type: String }) lastTestAt!: string | null;
  @ApiProperty({ nullable: true, type: Boolean }) lastTestOk!: boolean | null;
  @ApiProperty({ nullable: true, type: String }) lastTestError!: string | null;
  @ApiProperty({ nullable: true, type: String }) updatedAt!: string | null;
}

export class SendTestEmailResponse {
  @ApiProperty() ok!: boolean;
  @ApiProperty({ nullable: true, type: String }) id!: string | null;
  @ApiProperty({ nullable: true, type: String }) error!: string | null;
}
