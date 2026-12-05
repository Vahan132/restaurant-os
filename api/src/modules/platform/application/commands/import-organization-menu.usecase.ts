import { Inject, Injectable } from '@nestjs/common';
import { AppendAuditLogUseCase } from '../../../audit/application/commands/append-audit-log.usecase';
import { AuditActorType } from '../../../audit/domain/enums';
import {
  MenuImportBranchNotFound,
  MenuImportInvalidFile,
  MenuImportNoBranches,
  MenuImportRestaurantNotFound,
} from '../application.errors';
import { readMenuFile } from '../menu-import/menu-file.reader';
import { BranchPlan, ConflictStrategy, planBranchImport } from '../menu-import/menu-import.planner';
import { MenuSheetError, ParsedMenuRow, parseMenuRows } from '../menu-import/menu-sheet';
import { MENU_IMPORT_STORE, MenuImportStore } from '../ports/menu-import.store';

export interface ImportOrganizationMenuCommand {
  organizationId: string;
  restaurantId: string;
  /** Branch ids, or 'ALL' for every branch of the restaurant. */
  branchIds: string[] | 'ALL';
  mode: 'DRY_RUN' | 'APPLY';
  conflictStrategy?: ConflictStrategy;
  fileName: string;
  content: Buffer;
  actorId: string | null;
  ip?: string | null;
  userAgent?: string | null;
}

export interface ImportOrganizationMenuResult {
  mode: 'DRY_RUN' | 'APPLY';
  conflictStrategy: ConflictStrategy;
  /** True only when APPLY wrote the changes. APPLY with any row error writes nothing. */
  applied: boolean;
  fileName: string;
  restaurantId: string;
  currency: string;
  branches: Array<BranchPlan & { branchId: string; branchName: string }>;
}

/**
 * MENU-UPLOAD-1 — platform admin uploads a menu price list (.xlsx / .csv) into
 * one or more branches of an organization's restaurant. DRY_RUN previews per
 * branch; APPLY writes all branches in one transaction, and only when no row has
 * an error. Every applied branch gets a MENU_IMPORTED audit entry.
 */
@Injectable()
export class ImportOrganizationMenuUseCase {
  constructor(
    @Inject(MENU_IMPORT_STORE) private readonly store: MenuImportStore,
    private readonly audit: AppendAuditLogUseCase,
  ) {}

  async execute(cmd: ImportOrganizationMenuCommand): Promise<ImportOrganizationMenuResult> {
    const strategy: ConflictStrategy = cmd.conflictStrategy ?? 'OVERWRITE';
    const restaurant = await this.store.findRestaurant(cmd.organizationId, cmd.restaurantId);
    if (!restaurant) throw MenuImportRestaurantNotFound();

    const all = await this.store.listBranches(restaurant.id);
    let branches = all;
    if (cmd.branchIds !== 'ALL') {
      const wanted = [...new Set(cmd.branchIds)];
      if (wanted.length === 0) throw MenuImportNoBranches();
      const unknown = wanted.filter((id) => !all.some((b) => b.id === id));
      if (unknown.length > 0) throw MenuImportBranchNotFound(unknown);
      branches = all.filter((b) => wanted.includes(b.id));
    }
    if (branches.length === 0) throw MenuImportNoBranches();

    let rows: ParsedMenuRow[];
    try {
      rows = parseMenuRows(await readMenuFile(cmd.content, cmd.fileName), restaurant.currency);
    } catch (err) {
      if (err instanceof MenuSheetError) throw MenuImportInvalidFile(err.message);
      throw err;
    }
    if (rows.length === 0) throw MenuImportInvalidFile('The file has a header but no data rows.');

    const plans: ImportOrganizationMenuResult['branches'] = [];
    for (const b of branches) {
      const snapshot = await this.store.loadBranchMenu(restaurant.id, b.id);
      plans.push({
        branchId: b.id,
        branchName: b.name,
        ...planBranchImport(rows, snapshot, strategy),
      });
    }

    const hasErrors = plans.some((p) => p.summary.errors > 0);
    let applied = false;
    if (cmd.mode === 'APPLY' && !hasErrors) {
      await this.store.apply(
        restaurant.id,
        plans.map((p) => ({
          branchId: p.branchId,
          newCategories: p.newCategories,
          creates: p.creates,
          updates: p.updates,
        })),
      );
      applied = true;
      for (const p of plans) {
        await this.audit.execute({
          organizationId: cmd.organizationId,
          restaurantId: restaurant.id,
          branchId: p.branchId,
          actorType: AuditActorType.PLATFORM_USER,
          actorId: cmd.actorId,
          action: 'MENU_IMPORTED',
          entityType: 'Menu',
          entityId: p.branchId,
          newValue: {
            fileName: cmd.fileName,
            conflictStrategy: strategy,
            created: p.summary.toCreate,
            updated: p.summary.toUpdate,
            categoriesCreated: p.newCategories.map((c) => c.name),
          },
          ip: cmd.ip ?? null,
          userAgent: cmd.userAgent ?? null,
        });
      }
    }

    return {
      mode: cmd.mode,
      conflictStrategy: strategy,
      applied,
      fileName: cmd.fileName,
      restaurantId: restaurant.id,
      currency: restaurant.currency,
      branches: plans,
    };
  }
}
