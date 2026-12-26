import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Paginated } from '../../../../shared/application/pagination';
import { Public } from '../../../../shared/auth/public.decorator';
import {
  MonitorEventDetailResponse,
  MonitorEventRowResponse,
  MonitorEventsQuery,
  MonitorGroupResponse,
  MonitorGroupsQuery,
  MonitorSummaryQuery,
  MonitorSummaryResponse,
} from '../../application/dto/monitoring.dto';
import { PlatformMonitoringService } from '../../application/services/platform-monitoring.service';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { PlatformSection } from '../platform-access.decorator';

/**
 * MONITOR-1 — Platform Admin → Monitoring (read-only; `monitoring.view`).
 * The log of every user action, failed or slow request, server error, crash and
 * app error across all organizations, for supporting restaurants.
 */
@ApiTags('Platform Monitoring')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@PlatformSection('monitoring')
@Controller('platform/monitoring')
export class PlatformMonitoringController {
  constructor(private readonly monitoring: PlatformMonitoringService) {}

  @Get('summary')
  @ApiOperation({
    summary: 'Counts, hourly trend, top errors, slow routes, noisiest organizations.',
  })
  @ApiOkResponse({ type: MonitorSummaryResponse })
  summary(@Query() q: MonitorSummaryQuery): Promise<MonitorSummaryResponse> {
    return this.monitoring.summary(q);
  }

  @Get('groups')
  @ApiOperation({ summary: 'Repeating problems grouped by fingerprint, most frequent first.' })
  @ApiOkResponse({ type: [MonitorGroupResponse] })
  groups(@Query() q: MonitorGroupsQuery): Promise<MonitorGroupResponse[]> {
    return this.monitoring.groups(q);
  }

  @Get('events')
  @ApiOperation({ summary: 'Search the monitoring log (newest first).' })
  @ApiOkResponse({ type: [MonitorEventRowResponse] })
  events(@Query() q: MonitorEventsQuery): Promise<Paginated<MonitorEventRowResponse>> {
    return this.monitoring.list(q);
  }

  @Get('events/:id')
  @ApiOperation({
    summary: 'One event with stack, context, same-request events and the user’s preceding steps.',
  })
  @ApiOkResponse({ type: MonitorEventDetailResponse })
  event(@Param('id') id: string): Promise<MonitorEventDetailResponse> {
    return this.monitoring.detail(id);
  }
}
