import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

/** MONITOR-1 — Platform Admin → Monitoring DTOs. */

export class MonitorEventsQuery {
  @ApiPropertyOptional({ default: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ description: 'Comma-separated: INFO,WARN,ERROR,FATAL' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  level?: string;

  @ApiPropertyOptional({ description: 'Only WARN / ERROR / FATAL.' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true' || value === '1')
  @IsBoolean()
  problemsOnly?: boolean;

  @ApiPropertyOptional({ description: 'Comma-separated: REQUEST,CLIENT,LOG,JOB,CRASH,SYSTEM' })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  kind?: string;

  @ApiPropertyOptional({ description: 'Comma-separated: api, edge-hub, pos, kds, admin, …' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  source?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  organizationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  restaurantId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  branchId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  actorId?: string;

  @ApiPropertyOptional({ description: 'STAFF | PLATFORM | CONSUMER | DEVICE | ANONYMOUS | SYSTEM' })
  @IsOptional()
  @IsString()
  @MaxLength(20)
  actorType?: string;

  @ApiPropertyOptional({ description: 'X-Request-Id a user quoted.' })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  requestId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  fingerprint?: string;

  @ApiPropertyOptional({ description: 'Only responses with status >= this.' })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(100)
  @Max(599)
  statusMin?: number;

  @ApiPropertyOptional({
    description: 'Search message, path, action, error code; or paste a request / event id.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  q?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  from?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class MonitorSummaryQuery {
  @ApiPropertyOptional({
    default: 24,
    description: 'Look-back window in hours (max 168 = 7 days).',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(168)
  hours?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  organizationId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(40)
  source?: string;
}

export class MonitorGroupsQuery extends MonitorSummaryQuery {
  @ApiPropertyOptional({ description: 'Comma-separated levels (default ERROR,FATAL).' })
  @IsOptional()
  @IsString()
  @MaxLength(60)
  level?: string;

  @ApiPropertyOptional({ default: 50, maximum: 100 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class MonitorEventRowResponse {
  @ApiProperty() id!: string;
  @ApiProperty({ enum: ['REQUEST', 'CLIENT', 'LOG', 'JOB', 'CRASH', 'SYSTEM'] }) kind!: string;
  @ApiProperty({ enum: ['INFO', 'WARN', 'ERROR', 'FATAL'] }) level!: string;
  @ApiProperty() source!: string;
  @ApiPropertyOptional({ nullable: true }) requestId!: string | null;
  @ApiPropertyOptional({ nullable: true }) method!: string | null;
  @ApiPropertyOptional({ nullable: true }) path!: string | null;
  @ApiPropertyOptional({ nullable: true }) route!: string | null;
  @ApiPropertyOptional({ nullable: true }) statusCode!: number | null;
  @ApiPropertyOptional({ nullable: true }) durationMs!: number | null;
  @ApiPropertyOptional({ nullable: true }) action!: string | null;
  @ApiPropertyOptional({ nullable: true }) errorCode!: string | null;
  @ApiPropertyOptional({ nullable: true }) message!: string | null;
  @ApiPropertyOptional({ nullable: true }) actorType!: string | null;
  @ApiPropertyOptional({ nullable: true }) actorId!: string | null;
  @ApiPropertyOptional({ nullable: true }) actorName!: string | null;
  @ApiPropertyOptional({ nullable: true }) actorEmail!: string | null;
  @ApiPropertyOptional({ nullable: true }) organizationId!: string | null;
  @ApiPropertyOptional({ nullable: true }) organizationName!: string | null;
  @ApiPropertyOptional({ nullable: true }) restaurantId!: string | null;
  @ApiPropertyOptional({ nullable: true }) restaurantName!: string | null;
  @ApiPropertyOptional({ nullable: true }) branchId!: string | null;
  @ApiPropertyOptional({ nullable: true }) branchName!: string | null;
  @ApiPropertyOptional({ nullable: true }) fingerprint!: string | null;
  @ApiPropertyOptional({ nullable: true }) appVersion!: string | null;
  @ApiProperty() createdAt!: string;
}

export class MonitorGroupStatsResponse {
  @ApiProperty() fingerprint!: string;
  @ApiProperty() last24h!: number;
  @ApiProperty() last7d!: number;
  @ApiProperty() total!: number;
  @ApiPropertyOptional({ nullable: true }) firstSeen!: string | null;
  @ApiPropertyOptional({ nullable: true }) lastSeen!: string | null;
}

export class MonitorEventDetailResponse extends MonitorEventRowResponse {
  @ApiPropertyOptional({ nullable: true }) stack!: string | null;
  @ApiPropertyOptional({ nullable: true, type: Object }) context!: Record<string, unknown> | null;
  @ApiPropertyOptional({ nullable: true }) ip!: string | null;
  @ApiPropertyOptional({ nullable: true }) userAgent!: string | null;
  @ApiProperty({ type: [MonitorEventRowResponse], description: 'Same request id.' })
  related!: MonitorEventRowResponse[];
  @ApiProperty({
    type: [MonitorEventRowResponse],
    description: 'What the same person / device did in the hour before (oldest first).',
  })
  timeline!: MonitorEventRowResponse[];
  @ApiPropertyOptional({ type: MonitorGroupStatsResponse, nullable: true })
  group!: MonitorGroupStatsResponse | null;
}

export class MonitorGroupResponse {
  @ApiProperty() fingerprint!: string;
  @ApiProperty() count!: number;
  @ApiProperty() firstSeen!: string;
  @ApiProperty() lastSeen!: string;
  @ApiProperty() affectedUsers!: number;
  @ApiProperty() affectedOrganizations!: number;
  @ApiPropertyOptional({ type: MonitorEventRowResponse, nullable: true })
  sample!: MonitorEventRowResponse | null;
}

export class MonitorSummaryResponse {
  @ApiProperty() hours!: number;
  @ApiProperty() since!: string;
  @ApiProperty({ type: Object, description: 'Count per level.' }) totals!: Record<string, number>;
  @ApiProperty({ type: Object, description: 'Count per kind.' }) byKind!: Record<string, number>;
  @ApiProperty({ description: 'Successful user write actions.' }) userActions!: number;
  @ApiProperty() crashes!: number;
  @ApiProperty({ type: Object, isArray: true })
  bySource!: Array<{ source: string; total: number; errors: number; warnings: number }>;
  @ApiProperty({ type: Object, isArray: true })
  topOrganizations!: Array<{
    organizationId: string;
    organizationName: string | null;
    errors: number;
  }>;
  @ApiProperty({ type: Object, isArray: true })
  slowRoutes!: Array<{
    method: string | null;
    route: string | null;
    avgMs: number;
    maxMs: number;
    count: number;
  }>;
  @ApiProperty({ type: Object, isArray: true })
  hourly!: Array<{ hour: string; info: number; warn: number; error: number }>;
  @ApiProperty({ type: [MonitorGroupResponse] }) topErrors!: MonitorGroupResponse[];
  @ApiProperty({ type: Object, description: 'This API instance’s recorder counters.' })
  recorder!: Record<string, number | boolean>;
}
