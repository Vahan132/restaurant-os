import { Inject, Injectable } from '@nestjs/common';
import { UseCase } from '../../../../shared/application/use-case';
import { CatalogItem } from '../../domain/entities/catalog-item';
import {
  CATALOG_ITEM_REPOSITORY,
  CatalogItemRepository,
} from '../../domain/repositories/catalog-item.repository';
import { CatalogItemNotFound } from '../catalog.errors';

/** CATALOG-EDIT-1 — un-archive a CatalogItem so restaurants can adopt it again. Idempotent. */
@Injectable()
export class RestoreCatalogItemUseCase implements UseCase<{ catalogItemId: string }, CatalogItem> {
  constructor(@Inject(CATALOG_ITEM_REPOSITORY) private readonly repo: CatalogItemRepository) {}

  async execute(input: { catalogItemId: string }): Promise<CatalogItem> {
    const item = await this.repo.findById(input.catalogItemId);
    if (item === null) {
      throw CatalogItemNotFound();
    }
    item.restore();
    await this.repo.update(item);
    return item;
  }
}
