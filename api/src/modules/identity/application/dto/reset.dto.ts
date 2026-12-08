import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEmail, IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class ForgotPasswordDto {
  @ApiProperty()
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ enum: ['hy', 'ru', 'en'], description: 'Language of the email + link.' })
  @IsOptional()
  @IsIn(['hy', 'ru', 'en'])
  locale?: string;
}

/** SIGNUP-VERIFY-1 */
export class VerifyEmailDto {
  @ApiProperty()
  @IsString()
  @MinLength(10)
  @MaxLength(200)
  token!: string;
}

export class VerifyEmailResponse {
  @ApiProperty() email!: string;
  @ApiProperty() alreadyVerified!: boolean;
}

export class ResendVerificationDto {
  @ApiProperty()
  @IsEmail()
  email!: string;

  @ApiPropertyOptional({ enum: ['hy', 'ru', 'en'] })
  @IsOptional()
  @IsIn(['hy', 'ru', 'en'])
  locale?: string;
}

export class ResetPasswordDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  token!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  newPassword!: string;
}
