import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';
import { PLATFORM_SECTIONS } from '../../domain/platform-permissions';
import { PlatformUserResponse } from './responses';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);

/** TEAM-1 — add a member to the platform team. */
export class CreateTeamMemberDto {
  @ApiProperty({ example: 'anna@artrestos.am' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'Anna Petrosyan' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fullName!: string;

  @ApiProperty({ enum: ['SUPER_ADMIN', 'SUPPORT'] })
  @IsIn(['SUPER_ADMIN', 'SUPPORT'])
  role!: 'SUPER_ADMIN' | 'SUPPORT';

  @ApiPropertyOptional({ type: [String], example: ['content.manage', 'organizations.view'] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  permissions?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'MAILBOX-2: shared mailbox addresses (e.g. support@) this member can read and send from, besides their login email.',
  })
  @IsOptional()
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value
          .map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v))
          .filter((v) => v !== '')
      : value,
  )
  @IsArray()
  @ArrayMaxSize(10)
  @IsEmail({}, { each: true })
  mailboxAddresses?: string[];

  @ApiPropertyOptional({
    description:
      'Temporary password (8+ chars, a letter and a number). Omit to generate one; it is returned once.',
  })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;
}

export class UpdateTeamMemberDto {
  @ApiPropertyOptional()
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(120)
  fullName?: string;

  @ApiPropertyOptional({ enum: ['SUPER_ADMIN', 'SUPPORT'] })
  @IsOptional()
  @IsIn(['SUPER_ADMIN', 'SUPPORT'])
  role?: 'SUPER_ADMIN' | 'SUPPORT';

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  permissions?: string[];

  @ApiPropertyOptional({
    type: [String],
    description:
      'MAILBOX-2: shared mailbox addresses (e.g. support@) this member can read and send from, besides their login email.',
  })
  @IsOptional()
  @Transform(({ value }) =>
    Array.isArray(value)
      ? value
          .map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v))
          .filter((v) => v !== '')
      : value,
  )
  @IsArray()
  @ArrayMaxSize(10)
  @IsEmail({}, { each: true })
  mailboxAddresses?: string[];

  @ApiPropertyOptional({ enum: ['ACTIVE', 'BLOCKED'] })
  @IsOptional()
  @IsIn(['ACTIVE', 'BLOCKED'])
  status?: 'ACTIVE' | 'BLOCKED';
}

export class ResetTeamPasswordDto {
  @ApiPropertyOptional({ description: 'Omit to generate one; it is returned once.' })
  @IsOptional()
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password?: string;
}

/** MAILBOX-2: a team member with their shared mailbox addresses. */
export class TeamMemberResponse extends PlatformUserResponse {
  @ApiProperty({ type: [String] }) mailboxAddresses!: string[];
}

export class TeamMemberWithPasswordResponse {
  @ApiProperty({ type: TeamMemberResponse }) member!: TeamMemberResponse;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'The generated temporary password — shown once, never stored in plain text.',
  })
  temporaryPassword!: string | null;
}

export class PermissionSectionResponse {
  @ApiProperty() id!: string;
  @ApiProperty() label!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: [String], enum: ['view', 'manage'] }) actions!: string[];
}

export function permissionCatalog(): PermissionSectionResponse[] {
  return PLATFORM_SECTIONS.map((s) => ({ ...s, actions: [...s.actions] }));
}
