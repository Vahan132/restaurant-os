import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { ZoneStatus } from '../../domain/enums';

export class CreateFloorDto {
  @ApiProperty({ example: 'Main Hall' })
  @IsString()
  @MinLength(1)
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ default: 0, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;
}

export class UpdateFloorDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MinLength(1)
  name?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;
}

export class SetFloorStatusDto {
  @ApiProperty({ enum: ZoneStatus })
  @IsEnum(ZoneStatus)
  status!: ZoneStatus;
}

export class FloorReorderEntryDto {
  @ApiProperty()
  @IsString()
  @MinLength(1)
  id!: string;

  @ApiProperty({ minimum: 0 })
  @IsInt()
  @Min(0)
  displayOrder!: number;
}

export class ReorderFloorsDto {
  @ApiProperty({ type: [FloorReorderEntryDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => FloorReorderEntryDto)
  order!: FloorReorderEntryDto[];
}

export class ListFloorsQuery {
  @ApiPropertyOptional({ enum: ZoneStatus })
  @IsOptional()
  @IsEnum(ZoneStatus)
  status?: ZoneStatus;

  @ApiPropertyOptional({ description: 'Include INACTIVE floors.', enum: ['true', 'false'] })
  @IsOptional()
  @IsString()
  includeInactive?: string;
}

/** FLOOR-PLAN-1 — validated in depth by normalizeFloorLayout (domain). */
export class SetFloorLayoutDto {
  @ApiProperty({
    nullable: true,
    type: 'object',
    additionalProperties: true,
    description:
      'Room plan: { width, height, grid, room: { points: [{x,y}], color }, fixtures: [...], tables: { [tableId]: { x, y, w, h, rotation, shape } } } in cm. null clears it.',
  })
  @IsOptional()
  @IsObject()
  layout!: Record<string, unknown> | null;
}
