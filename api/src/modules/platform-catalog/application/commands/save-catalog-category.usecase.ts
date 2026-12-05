import { Inject, Injectable } from '@nestjs/common';
import { CatalogCategoryView } from '../../domain/repositories/catalog-taxonomy.reader';
import {
  CATALOG_TAXONOMY_WRITER,
  CatalogCategoryPatch,
  CatalogTaxonomyWriter,
} from '../../domain/repositories/catalog-taxonomy.writer';
import { CatalogCategoryNotFound, CatalogCategorySlugExists } from '../catalog.errors';

/**
 * CATALOG-EDIT-1 — create and rename catalog categories from Platform Admin.
 * Categories are never deleted here: items and restaurants reference them.
 */
@Injectable()
export class SaveCatalogCategoryUseCase {
  constructor(@Inject(CATALOG_TAXONOMY_WRITER) private readonly writer: CatalogTaxonomyWriter) {}

  async create(input: {
    slug: string;
    labelHy: string;
    labelRu: string;
    labelEn: string;
    position?: number;
  }): Promise<CatalogCategoryView> {
    const slug = input.slug.trim().toLowerCase();
    if (await this.writer.slugExists(slug)) throw CatalogCategorySlugExists();
    return this.writer.create({
      slug,
      labelHy: input.labelHy.trim(),
      labelRu: input.labelRu.trim(),
      labelEn: input.labelEn.trim(),
      position: input.position ?? (await this.writer.nextPosition()),
    });
  }

  async update(id: string, patch: CatalogCategoryPatch): Promise<CatalogCategoryView> {
    const clean: CatalogCategoryPatch = {};
    if (patch.labelHy !== undefined) clean.labelHy = patch.labelHy.trim();
    if (patch.labelRu !== undefined) clean.labelRu = patch.labelRu.trim();
    if (patch.labelEn !== undefined) clean.labelEn = patch.labelEn.trim();
    if (patch.position !== undefined) clean.position = patch.position;
    const updated = await this.writer.update(id, clean);
    if (!updated) throw CatalogCategoryNotFound();
    return updated;
  }
}
