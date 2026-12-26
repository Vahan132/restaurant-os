import { CatalogCategoryView } from './catalog-taxonomy.reader';

export const CATALOG_TAXONOMY_WRITER = Symbol('CatalogTaxonomyWriter');

export interface CatalogCategoryPatch {
  labelHy?: string;
  labelRu?: string;
  labelEn?: string;
  position?: number;
}

/** CATALOG-EDIT-1 — Platform Admin edits of the global catalog categories. */
export interface CatalogTaxonomyWriter {
  slugExists(slug: string): Promise<boolean>;
  create(input: {
    slug: string;
    labelHy: string;
    labelRu: string;
    labelEn: string;
    position: number;
  }): Promise<CatalogCategoryView>;
  /** null when the category does not exist. */
  update(id: string, patch: CatalogCategoryPatch): Promise<CatalogCategoryView | null>;
  nextPosition(): Promise<number>;
}
