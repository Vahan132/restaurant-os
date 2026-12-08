import { Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProperty,
  ApiTags,
} from '@nestjs/swagger';
import { ActiveBranchId } from '../../../../shared/auth/active-branch.decorator';
import { BranchScoped } from '../../../../shared/auth/branch-scoped.decorator';
import { RequirePermissions } from '../../../../shared/auth/permissions.decorator';
import { RequiresFeature } from '../../../../shared/features/requires-feature.decorator';
import { CurrentTenant } from '../../../../shared/tenancy/current-tenant.decorator';
import { CurrentUser } from '../../../../shared/tenancy/current-user.decorator';
import { CurrentUserContext, TenantContext } from '../../../../shared/tenancy/tenant-context';
import { PERMISSIONS } from '../../../identity/domain/permissions.catalog';
import {
  ListRoomTimersUseCase,
  RoomTimerView,
  StartRoomTimerUseCase,
  StopRoomTimerUseCase,
} from '../../application/commands/room-timers.usecases';

const P = PERMISSIONS;

export class RoomTimerResponse {
  @ApiProperty() id!: string;
  @ApiProperty() tableId!: string;
  @ApiProperty({ description: 'The room tab the time is charged to.' }) orderId!: string;
  @ApiProperty() startedAt!: string;
  @ApiProperty({ nullable: true, type: String }) stoppedAt!: string | null;
  @ApiProperty({ description: 'Minor units per started hour (snapshot at start).' })
  hourlyRateAmount!: number;
  @ApiProperty() graceMinutes!: number;
  @ApiProperty({ description: 'Hours charged so far (running) or charged (stopped).' })
  hours!: number;
  @ApiProperty({ description: 'hours x rate, minor units.' }) amount!: number;
  @ApiProperty() discarded!: boolean;

  static from(v: RoomTimerView): RoomTimerResponse {
    return {
      ...v,
      startedAt: v.startedAt.toISOString(),
      stoppedAt: v.stoppedAt ? v.stoppedAt.toISOString() : null,
    };
  }
}

/** ROOMS-1 — hourly room timers (POS / staff app). */
@ApiTags('rooms')
@ApiBearerAuth('access-token')
@BranchScoped()
@RequiresFeature('ROOMS')
@Controller('rooms')
export class RoomTimersController {
  constructor(
    private readonly list: ListRoomTimersUseCase,
    private readonly start: StartRoomTimerUseCase,
    private readonly stop: StopRoomTimerUseCase,
  ) {}

  @Get('timers')
  @RequirePermissions(P.ORDER_CREATE)
  @ApiOperation({ summary: 'Running room timers of the active branch (live hours + amount).' })
  @ApiOkResponse({ type: [RoomTimerResponse] })
  async running(
    @CurrentTenant() tenant: TenantContext,
    @ActiveBranchId() branchId: string,
  ): Promise<RoomTimerResponse[]> {
    const rows = await this.list.execute({ restaurantId: tenant.restaurantId, branchId });
    return rows.map(RoomTimerResponse.from);
  }

  @Post(':tableId/timer/start')
  @HttpCode(200)
  @RequirePermissions(P.ORDER_CREATE)
  @ApiForbiddenResponse({ description: 'Missing ORDER_CREATE permission.' })
  @ApiOperation({ summary: "Start a room's timer (opens the room's tab if there is none)." })
  @ApiOkResponse({ type: RoomTimerResponse })
  async startTimer(
    @CurrentTenant() tenant: TenantContext,
    @ActiveBranchId() branchId: string,
    @CurrentUser() user: CurrentUserContext,
    @Param('tableId') tableId: string,
  ): Promise<RoomTimerResponse> {
    return RoomTimerResponse.from(
      await this.start.execute({
        restaurantId: tenant.restaurantId,
        branchId,
        tableId,
        userId: user.sub,
      }),
    );
  }

  @Post(':tableId/timer/stop')
  @HttpCode(200)
  @RequirePermissions(P.ORDER_EDIT)
  @ApiForbiddenResponse({ description: 'Missing ORDER_EDIT permission.' })
  @ApiOperation({ summary: 'Stop the timer and add the hours to the room tab.' })
  @ApiOkResponse({ type: RoomTimerResponse })
  async stopTimer(
    @CurrentTenant() tenant: TenantContext,
    @ActiveBranchId() branchId: string,
    @CurrentUser() user: CurrentUserContext,
    @Param('tableId') tableId: string,
  ): Promise<RoomTimerResponse> {
    return RoomTimerResponse.from(
      await this.stop.execute({
        restaurantId: tenant.restaurantId,
        branchId,
        tableId,
        userId: user.sub,
      }),
    );
  }

  @Post(':tableId/timer/discard')
  @HttpCode(200)
  @RequirePermissions(P.ORDER_CANCEL)
  @ApiForbiddenResponse({ description: 'Missing ORDER_CANCEL permission.' })
  @ApiOperation({ summary: 'Stop the timer WITHOUT charging (started by mistake).' })
  @ApiOkResponse({ type: RoomTimerResponse })
  async discardTimer(
    @CurrentTenant() tenant: TenantContext,
    @ActiveBranchId() branchId: string,
    @CurrentUser() user: CurrentUserContext,
    @Param('tableId') tableId: string,
  ): Promise<RoomTimerResponse> {
    return RoomTimerResponse.from(
      await this.stop.execute({
        restaurantId: tenant.restaurantId,
        branchId,
        tableId,
        userId: user.sub,
        discard: true,
      }),
    );
  }
}
