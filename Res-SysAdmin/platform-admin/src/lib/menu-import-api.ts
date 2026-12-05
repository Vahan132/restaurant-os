import { useMutation } from "@tanstack/react-query";
import customInstance from "@/lib/api-client";

/** MENU-UPLOAD-1 — hand-written until the orval client is regenerated. */

export type MenuImportMode = "DRY_RUN" | "APPLY";
export type MenuImportStrategy = "OVERWRITE" | "SKIP";
export type MenuImportAction = "CREATE" | "UPDATE" | "UNCHANGED" | "SKIP" | "ERROR";

export interface MenuImportMessage {
  code: string;
  field?: string;
  detail: string;
}

export interface MenuImportRow {
  line: number;
  code: string | null;
  name: string;
  category: string | null;
  action: MenuImportAction;
  /** Minor units. */
  priceAmount: number | null;
  previousPriceAmount: number | null;
  changes: string[];
  messages: MenuImportMessage[];
}

export interface MenuImportSummary {
  total: number;
  toCreate: number;
  toUpdate: number;
  unchanged: number;
  skipped: number;
  errors: number;
}

export interface MenuImportBranch {
  branchId: string;
  branchName: string;
  summary: MenuImportSummary;
  newCategories: string[];
  rows: MenuImportRow[];
}

export interface MenuImportResult {
  mode: MenuImportMode;
  conflictStrategy: MenuImportStrategy;
  applied: boolean;
  fileName: string;
  restaurantId: string;
  currency: string;
  branches: MenuImportBranch[];
}

export interface MenuImportVars {
  file: File;
  restaurantId: string;
  /** Branch ids, or "ALL". */
  branchIds: string[] | "ALL";
  mode: MenuImportMode;
  conflictStrategy: MenuImportStrategy;
}

export function useMenuImport(orgId: string) {
  return useMutation({
    mutationFn: (v: MenuImportVars) => {
      const form = new FormData();
      form.append("file", v.file);
      form.append("restaurantId", v.restaurantId);
      form.append("branchIds", v.branchIds === "ALL" ? "ALL" : v.branchIds.join(","));
      form.append("mode", v.mode);
      form.append("conflictStrategy", v.conflictStrategy);
      return customInstance<MenuImportResult>({
        url: `/platform/organizations/${orgId}/menu-import`,
        method: "POST",
        data: form,
        // Overrides the JSON default; the browser adds the multipart boundary.
        headers: { "Content-Type": "multipart/form-data" },
      });
    },
  });
}

const TEMPLATE_HEADERS = [
  "code",
  "category",
  "name",
  "price",
  "description",
  "nameHy",
  "nameRu",
  "nameEn",
  "station",
  "prepTime",
  "adgCode",
];

const TEMPLATE_ROWS = [
  [
    "",
    "Աղցաններ",
    "Կեսար աղցան",
    "2800",
    "Հավի մսով",
    "Կեսար աղցան",
    "Салат Цезарь",
    "Caesar salad",
    "KITCHEN",
    "10",
    "",
  ],
  ["", "Ըմպելիքներ", "Լիմոնադ", "1200", "", "", "Лимонад", "Lemonade", "BAR", "", ""],
];

/** Template CSV with a BOM so Excel opens Armenian and Russian text correctly. */
export function downloadMenuTemplate() {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  const csv =
    "﻿" + [TEMPLATE_HEADERS, ...TEMPLATE_ROWS].map((r) => r.map(esc).join(",")).join("\n") + "\n";
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "menu-template.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
