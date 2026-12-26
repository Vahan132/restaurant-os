import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';
import { TableKind, TableStatus } from '../../domain/enums';

export class CreateTableDto {
  @ApiProperty({ description: 'Floor id (must belong to your restaurant).' })
  @IsString()
  @MinLength(1)
  floorId!: string;

  @ApiProperty({ example: 'T1' })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiProperty({ minimum: 1, example: 4 })
  @IsInt()
  @Min(1)
  seatCapacity!: number;

  @ApiPropertyOptional({ description: 'QR identifier (unique; future QR menu).' })
  @IsOptional()
  @IsString()
  qrIdentifier?: string;
  @ApiPropertyOptional({
    enum: TableKind,
    description: 'ROOMS-1: TABLE (default) or ROOM (rented by the hour).',
  })
  @IsOptional()
  @IsEnum(TableKind)
  kind?: TableKind;

  @ApiPropertyOptional({ description: 'ROOM: price per started hour, minor units.', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  hourlyRateAmount?: number;

  @ApiPropertyOptional({
    description: 'ROOM: minutes over a full hour that are not charged.',
    minimum: 0,
    maximum: 59,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(59)
  graceMinutes?: number;

  @ApiPropertyOptional({ description: 'ROOM: fiscal ATG code for the room-time line.' })
  @IsOptional()
  @IsString()
  timeAdgCode?: string;

  @ApiPropertyOptional({ description: 'ROOM: fiscal department for the room-time line.' })
  @IsOptional()
  @IsString()
  timeDep?: string;
}

export class UpdateTableDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @ApiPropertyOptional({ minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  seatCapacity?: number;

  @ApiPropertyOptional({ description: 'Move to another floor in your restaurant.' })
  @IsOptional()
  @IsString()
  floorId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  qrIdentifier?: string;
  @ApiPropertyOptional({
    enum: TableKind,
    description: 'ROOMS-1: TABLE (default) or ROOM (rented by the hour).',
  })
  @IsOptional()
  @IsEnum(TableKind)
  kind?: TableKind;

  @ApiPropertyOptional({ description: 'ROOM: price per started hour, minor units.', minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  hourlyRateAmount?: number;

  @ApiPropertyOptional({
    description: 'ROOM: minutes over a full hour that are not charged.',
    minimum: 0,
    maximum: 59,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(59)
  graceMinutes?: number;

  @ApiPropertyOptional({ description: 'ROOM: fiscal ATG code for the room-time line.' })
  @IsOptional()
  @IsString()
  timeAdgCode?: string;

  @ApiPropertyOptional({ description: 'ROOM: fiscal department for the room-time line.' })
  @IsOptional()
  @IsString()
  timeDep?: string;
}

export class ChangeTableStatusDto {
  @ApiProperty({ enum: TableStatus })
  @IsEnum(TableStatus)
  status!: TableStatus;
}

export class ListTablesQuery {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  floorId?: string;

  @ApiPropertyOptional({ enum: TableStatus })
  @IsOptional()
  @IsEnum(TableStatus)
  status?: TableStatus;
}
