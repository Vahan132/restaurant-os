import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

const lowerTrim = ({ value }: { value: unknown }) =>
  Array.isArray(value)
    ? value.map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v)).filter((v) => v !== '')
    : typeof value === 'string'
      ? value.trim().toLowerCase()
      : value;

/** MAILBOX-1 — list query shared by inbox and sent. */
export class MailboxListQuery {
  @ApiPropertyOptional({ default: 30, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: 'Older page: messages after this id.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  after?: string;

  @ApiPropertyOptional({ description: 'Newer page: messages before this id.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  before?: string;

  @ApiPropertyOptional({ description: 'Inbox only: one mailbox address.' })
  @IsOptional()
  @Transform(lowerTrim)
  @IsEmail()
  address?: string;
}

/** MAILBOX-2 — each admin edits only their own signature (shared addresses are set in Team). */
export class UpdateMailboxSettingsDto {
  @ApiPropertyOptional({
    nullable: true,
    description: 'Plain-text signature added to sent messages.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  signature?: string | null;
}

export class OutgoingAttachmentDto {
  @ApiProperty() @IsString() @MinLength(1) @MaxLength(200) filename!: string;
  @ApiProperty({ description: 'Base64 file content.' })
  @IsString()
  @Matches(/^[A-Za-z0-9+/=\s]+$/, { message: 'Attachment content must be base64.' })
  content!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(150) contentType?: string;
}

export class SendMailDto {
  @ApiProperty({ example: 'support@artrestos.am' })
  @Transform(lowerTrim)
  @IsEmail()
  from!: string;

  @ApiProperty({ type: [String] })
  @Transform(lowerTrim)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsEmail({}, { each: true })
  to!: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(lowerTrim)
  @IsArray()
  @ArrayMaxSize(50)
  @IsEmail({}, { each: true })
  cc?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @Transform(lowerTrim)
  @IsArray()
  @ArrayMaxSize(50)
  @IsEmail({}, { each: true })
  bcc?: string[];

  @ApiProperty() @IsString() @MinLength(1) @MaxLength(400) subject!: string;

  @ApiProperty({ description: 'Plain-text body (turned into simple HTML; signature appended).' })
  @IsString()
  @MaxLength(200_000)
  text!: string;

  @ApiPropertyOptional({ description: 'Message-ID being answered (threads the reply).' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  inReplyTo?: string;

  @ApiPropertyOptional({ type: [OutgoingAttachmentDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @ValidateNested({ each: true })
  @Type(() => OutgoingAttachmentDto)
  attachments?: OutgoingAttachmentDto[];

  @ApiPropertyOptional({ description: 'Client-generated id so a retried click never sends twice.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;
}

export class MarkReadDto {
  @ApiProperty({ enum: ['read', 'unread'] })
  @IsIn(['read', 'unread'])
  state!: 'read' | 'unread';
}

/* ── responses ─────────────────────────────────────────────────────────── */

export class MailboxSettingsResponse {
  /** Everything this admin can read and send from: login email first. */
  @ApiProperty({ type: [String] }) addresses!: string[];
  @ApiProperty() personalAddress!: string;
  @ApiProperty({ type: [String] }) sharedAddresses!: string[];
  @ApiProperty({ nullable: true, type: String }) signature!: string | null;
  @ApiProperty() fromName!: string;
  @ApiProperty({ type: [String] }) fromChoices!: string[];
  @ApiProperty() keyConfigured!: boolean;
}

export class MailAttachmentView {
  @ApiProperty() id!: string;
  @ApiProperty({ nullable: true, type: String }) filename!: string | null;
  @ApiProperty({ nullable: true, type: String }) contentType!: string | null;
  @ApiProperty({ nullable: true, type: Number }) size!: number | null;
  @ApiProperty() inline!: boolean;
}

export class MailSummaryView {
  @ApiProperty() id!: string;
  @ApiProperty() from!: string;
  @ApiProperty({ type: [String] }) to!: string[];
  @ApiProperty() subject!: string;
  @ApiProperty() createdAt!: string;
  @ApiProperty() hasAttachments!: boolean;
  /** Inbox: opened in Platform Admin. Sent: always true. */
  @ApiProperty() read!: boolean;
  /** Sent: Resend delivery status (delivered, bounced, opened…). */
  @ApiProperty({ nullable: true, type: String }) status!: string | null;
}

export class MailListView {
  @ApiProperty({ type: [MailSummaryView] }) messages!: MailSummaryView[];
  @ApiProperty() hasMore!: boolean;
  /** Pass as `after` to load older messages. */
  @ApiProperty({ nullable: true, type: String }) nextCursor!: string | null;
}

export class MailMessageView extends MailSummaryView {
  @ApiProperty({ type: [String] }) cc!: string[];
  @ApiProperty({ type: [String] }) replyTo!: string[];
  @ApiProperty({ nullable: true, type: String }) messageId!: string | null;
  @ApiProperty({ nullable: true, type: String }) html!: string | null;
  @ApiProperty({ nullable: true, type: String }) text!: string | null;
  @ApiProperty({ type: [MailAttachmentView] }) attachments!: MailAttachmentView[];
}
