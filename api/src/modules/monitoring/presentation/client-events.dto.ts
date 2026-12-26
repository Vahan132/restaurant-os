import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsIn,
  IsISO8601,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { CLIENT_SOURCES, ClientSource } from '../application/monitor-event';

/** One error/event reported by a web or mobile app. */
export class ClientEventDto {
  @ApiProperty({ enum: CLIENT_SOURCES })
  @IsIn(CLIENT_SOURCES as unknown as string[])
  source!: ClientSource;

  @ApiProperty({ enum: ['INFO', 'WARN', 'ERROR', 'FATAL'] })
  @IsIn(['INFO', 'WARN', 'ERROR', 'FATAL'])
  level!: 'INFO' | 'WARN' | 'ERROR' | 'FATAL';

  @ApiProperty({ description: 'crash | unhandled-rejection | api-error | render-error | log …' })
  @IsString()
  @MaxLength(60)
  type!: string;

  @ApiProperty()
  @IsString()
  @MaxLength(4_000)
  message!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(20_000)
  stack?: string;

  @ApiPropertyOptional({ description: 'Page / screen where it happened.' })
  @IsOptional()
  @IsString()
  @MaxLength(1_000)
  url?: string;

  @ApiPropertyOptional({ description: 'Error code from the API, when it was an API call.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  errorCode?: string;

  @ApiPropertyOptional({
    description: 'X-Request-Id of the failed API call (links to the server event).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  requestId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(60)
  appVersion?: string;

  @ApiPropertyOptional({ description: 'When it happened on the device (ISO 8601).' })
  @IsOptional()
  @IsISO8601()
  occurredAt?: string;

  @ApiPropertyOptional({ description: "The user's last actions before the error." })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  breadcrumbs?: Array<Record<string, unknown>>;

  @ApiPropertyOptional({ description: 'Any extra detail (device, screen size, branch…).' })
  @IsOptional()
  @IsObject()
  context?: Record<string, unknown>;
}

export class ClientEventsDto {
  @ApiProperty({ type: [ClientEventDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => ClientEventDto)
  events!: ClientEventDto[];
}

export class ClientEventsAcceptedResponse {
  @ApiProperty()
  accepted!: number;
}
