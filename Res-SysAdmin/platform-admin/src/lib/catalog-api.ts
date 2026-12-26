import { useMutation, useQueryClient } from "@tanstack/react-query";
import customInstance from "@/lib/api-client";
import type { CatalogItemResponse } from "@/api/generated/model/catalogItemResponse";

/**
 * CATALOG-EDIT-1 — hand-written catalog mutations (restore + categories are
 * newer than the orval client). Every change refreshes the catalog list and
 * the category taxonomy queries.
 */

export type CatalogUnit = "GRAM" | "MILLILITER" | "PIECE";

export interface CatalogItemInput {
  nameEn: string;
  nameRu: string;
  nameHy: string;
  categoryId: string | null;
  baseUnit: CatalogUnit;
}

export interface CatalogCategory {
  id: string;
  slug: string;
  labelEn: string;
  labelRu: string;
  labelHy: string;
  position: number;
}

function useInvalidateCatalog() {
  const qc = useQueryClient();
  return () =>
    qc.invalidateQueries({
      predicate: (q) =>
        typeof q.queryKey[0] === "string" &&
        ((q.queryKey[0] as string).startsWith("/platform/catalog-items") ||
          (q.queryKey[0] as string).startsWith("/platform/catalog-taxonomy")),
    });
}

export function useCreateCatalogItem() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (data: CatalogItemInput & { slug: string }) =>
      customInstance<CatalogItemResponse>({ url: "/platform/catalog-items", method: "POST", data }),
    onSuccess: invalidate,
  });
}

export function useUpdateCatalogItem() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ id, ...data }: Partial<CatalogItemInput> & { id: string }) =>
      customInstance<CatalogItemResponse>({
        url: `/platform/catalog-items/${encodeURIComponent(id)}`,
        method: "PATCH",
        data,
      }),
    onSuccess: invalidate,
  });
}

/** Same as useUpdateCatalogItem but without refreshing — for bulk loops (refresh once at the end). */
export function patchCatalogItem(id: string, data: Partial<CatalogItemInput>) {
  return customInstance<CatalogItemResponse>({
    url: `/platform/catalog-items/${encodeURIComponent(id)}`,
    method: "PATCH",
    data,
  });
}

export function useRefreshCatalog() {
  return useInvalidateCatalog();
}

export function useArchiveCatalogItem() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({ id, restore }: { id: string; restore?: boolean }) =>
      customInstance<CatalogItemResponse>({
        url: `/platform/catalog-items/${encodeURIComponent(id)}/${restore ? "restore" : "archive"}`,
        method: "POST",
      }),
    onSuccess: invalidate,
  });
}

export function useCreateCatalogCategory() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: (data: { slug: string; labelEn: string; labelRu: string; labelHy: string }) =>
      customInstance<CatalogCategory>({
        url: "/platform/catalog-taxonomy/categories",
        method: "POST",
        data,
      }),
    onSuccess: invalidate,
  });
}

export function useUpdateCatalogCategory() {
  const invalidate = useInvalidateCatalog();
  return useMutation({
    mutationFn: ({
      id,
      ...data
    }: {
      id: string;
      labelEn?: string;
      labelRu?: string;
      labelHy?: string;
      position?: number;
    }) =>
      customInstance<CatalogCategory>({
        url: `/platform/catalog-taxonomy/categories/${encodeURIComponent(id)}`,
        method: "PATCH",
        data,
      }),
    onSuccess: invalidate,
  });
}

/** "Fresh Milk 3.2%" → "fresh-milk-3-2" */
export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

export const CATALOG_NAME_CONTEXT =
  "Name of a kitchen ingredient / stock item in a restaurant inventory catalog (short noun phrase, no extra words)";
export const CATALOG_CATEGORY_CONTEXT =
  "Category of kitchen ingredients in a restaurant inventory catalog";
