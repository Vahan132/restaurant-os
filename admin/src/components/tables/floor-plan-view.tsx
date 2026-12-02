'use client';

import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import type { FloorResponse, TableResponse } from '@/api/generated/model';
import { FloorPlanCanvas } from '@/components/tables/floor-plan-canvas';
import { FloorPlanEditor } from '@/components/tables/floor-plan-editor';
import { StatusLegend } from '@/components/tables/status-legend';
import { TableStatusMenu } from '@/components/tables/table-status-menu';
import { Button } from '@/components/ui/button';
import { useFloorPlanLive } from '@/lib/realtime/use-floor-plan-live';
import { PERMISSIONS } from '@/lib/permissions';
import { usePermission } from '@/lib/auth/use-permission';
import { asLayout } from '@/lib/tables/floor-layout';
import { STATUS_STYLE } from '@/lib/tables/status-style';
import type { TableStatus } from '@/lib/tables/transitions';
import {
  useFloors,
  useRestaurantSettings,
  useTables,
  useTablesInvalidation,
} from '@/lib/tables/use-tables-data';
import { useVenueWords } from '@/lib/features/venue';

function TableTile({
  table,
  allowManual,
  canStatus,
  onChanged,
}: {
  table: TableResponse;
  allowManual: boolean;
  canStatus: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const t = useTranslations('tables');
  const venue = useVenueWords();
  const style = STATUS_STYLE[table.status as TableStatus];
  return (
    <div className={`flex flex-col gap-2 rounded-lg border p-3 ${style.tile}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className={`truncate font-semibold ${style.text}`}>{table.name}</p>
          <p className="text-xs text-gray-600">
            {table.seatCapacity} {venue.w('seats')}
          </p>
        </div>
        <span className={`shrink-0 text-xs font-medium ${style.text}`}>
          {t(`status.${table.status}`)}
        </span>
      </div>
      {canStatus && (
        <div className="flex justify-end">
          <TableStatusMenu table={table} allowManual={allowManual} onChanged={onChanged} />
        </div>
      )}
    </div>
  );
}

/** FLOOR-PLAN-1: the drawn room plan, live table colours, click a table for its status menu. */
function FloorRoomPlan({
  floor,
  tables,
  allowManual,
  canStatus,
  onChanged,
}: {
  floor: FloorResponse;
  tables: TableResponse[];
  allowManual: boolean;
  canStatus: boolean;
  onChanged: () => void | Promise<void>;
}) {
  const t = useTranslations('tables');
  const layout = asLayout(floor.layout);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  if (!layout) return null;
  const selected = tables.find((x) => x.id === selectedId) ?? null;
  const unplaced = tables.filter((x) => !layout.tables[x.id]);
  return (
    <div className="space-y-3">
      <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white">
        <div className="min-w-[640px]">
          <FloorPlanCanvas
            layout={layout}
            tables={tables}
            mode="view"
            selected={selectedId ? { type: 'table', id: selectedId } : null}
            onTableClick={(id) => setSelectedId((cur) => (cur === id ? null : id))}
          />
        </div>
      </div>
      {selected ? (
        <div className="max-w-xs">
          <TableTile table={selected} allowManual={allowManual} canStatus={canStatus} onChanged={onChanged} />
        </div>
      ) : null}
      {unplaced.length ? (
        <div className="space-y-2">
          <p className="text-xs font-medium text-gray-500">{t('plan.notOnPlan')}</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {unplaced.map((table) => (
              <TableTile key={table.id} table={table} allowManual={allowManual} canStatus={canStatus} onChanged={onChanged} />
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function FloorPlanView() {
  const t = useTranslations('tables');
  const canStatus = usePermission(PERMISSIONS.TABLE_STATUS_UPDATE);
  const canManage = usePermission(PERMISSIONS.TABLE_MANAGE);
  const [editing, setEditing] = useState<string | null>(null);

  const { floors, isLoading: floorsLoading } = useFloors(false);
  const { tables, isLoading: tablesLoading } = useTables();
  const { settings } = useRestaurantSettings();
  const invalidate = useTablesInvalidation();

  // Subscribe to live table.status_changed events.
  useFloorPlanLive();

  const allowManual = settings?.allowManualTableStatus ?? false;
  const isLoading = floorsLoading || tablesLoading;

  const tablesByFloor = useMemo(() => {
    const map = new Map<string, TableResponse[]>();
    for (const tbl of tables) {
      const list = map.get(tbl.floorId) ?? [];
      list.push(tbl);
      map.set(tbl.floorId, list);
    }
    for (const list of map.values()) list.sort((a, b) => a.name.localeCompare(b.name));
    return map;
  }, [tables]);

  const editingFloor = floors.find((f) => f.id === editing) ?? null;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusLegend />
        <Button size="sm" variant="secondary" onClick={() => void invalidate()}>
          ↻ {t('refresh')}
        </Button>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          {[0, 1].map((i) => (
            <div key={i} className="h-32 animate-pulse rounded-lg bg-gray-100" />
          ))}
        </div>
      ) : floors.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-500">{t('noFloors')}</p>
      ) : (
        <div className="space-y-6">
          {floors.map((floor) => {
            const floorTables = tablesByFloor.get(floor.id) ?? [];
            const hasPlan = !!asLayout(floor.layout);
            return (
              <section key={floor.id}>
                <div className="mb-2 flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-gray-900">{floor.name}</h3>
                  {canManage ? (
                    <Button size="sm" variant={hasPlan ? 'secondary' : 'primary'} onClick={() => setEditing(floor.id)}>
                      {hasPlan ? t('plan.edit') : t('plan.draw')}
                    </Button>
                  ) : null}
                </div>
                {hasPlan ? (
                  <FloorRoomPlan
                    floor={floor}
                    tables={floorTables}
                    allowManual={allowManual}
                    canStatus={canStatus}
                    onChanged={invalidate}
                  />
                ) : floorTables.length === 0 ? (
                  <p className="text-sm text-gray-500">{t('noTables')}</p>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {floorTables.map((table) => (
                      <TableTile
                        key={table.id}
                        table={table}
                        allowManual={allowManual}
                        canStatus={canStatus}
                        onChanged={invalidate}
                      />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {editingFloor ? (
        <FloorPlanEditor floor={editingFloor} tables={tables} onClose={() => setEditing(null)} />
      ) : null}
    </div>
  );
}
