import {
  BranchMenuSnapshot,
  CategoryRef,
  PlannedCreate,
  PlannedUpdate,
} from '../menu-import/menu-import.planner';

export const MENU_IMPORT_STORE = Symbol('MENU_IMPORT_STORE');

export interface MenuImportBranchWrites {
  branchId: string;
  newCategories: Array<{ code: string; name: string; displayOrder: number }>;
  creates: PlannedCreate[];
  updates: PlannedUpdate[];
}

/** MENU-UPLOAD-1 — reads and writes the platform menu upload needs. */
export interface MenuImportStore {
  /** The restaurant when it belongs to the organization and is not deleted. */
  findRestaurant(
    organizationId: string,
    restaurantId: string,
  ): Promise<{ id: string; name: string; currency: string } | null>;
  listBranches(restaurantId: string): Promise<Array<{ id: string; name: string }>>;
  loadBranchMenu(restaurantId: string, branchId: string): Promise<BranchMenuSnapshot>;
  /** Writes every branch in ONE transaction (all or nothing). */
  apply(restaurantId: string, branches: MenuImportBranchWrites[]): Promise<void>;
}

export type { CategoryRef };
