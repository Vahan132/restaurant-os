import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../shared/infrastructure/prisma/prisma.service';
import { CatalogCategoryView } from '../../domain/repositories/catalog-taxonomy.reader';
import {
  CatalogCategoryPatch,
  CatalogTaxonomyWriter,
} from '../../domain/repositories/catalog-taxonomy.writer';

const view = (r: {
  id: string;
  slug: string;
  labelHy: string;
  labelRu: string;
  labelEn: string;
  position: number;
}): CatalogCategoryView => ({
  id: r.id,
  slug: r.slug,
  labelHy: r.labelHy,
  labelRu: r.labelRu,
  labelEn: r.labelEn,
  position: r.position,
});

@Injectable()
export class PrismaCatalogTaxonomyWriter implements CatalogTaxonomyWriter {
  constructor(private readonly prisma: PrismaService) {}

  async slugExists(slug: string): Promise<boolean> {
    return (await this.prisma.catalogCategory.count({ where: { slug } })) > 0;
  }

  async create(input: {
    slug: string;
    labelHy: string;
    labelRu: string;
    labelEn: string;
    position: number;
  }): Promise<CatalogCategoryView> {
    return view(await this.prisma.catalogCategory.create({ data: input }));
  }

  async update(id: string, patch: CatalogCategoryPatch): Promise<CatalogCategoryView | null> {
    const exists = await this.prisma.catalogCategory.count({ where: { id } });
    if (!exists) return null;
    return view(await this.prisma.catalogCategory.update({ where: { id }, data: patch }));
  }

  async nextPosition(): Promise<number> {
    const last = await this.prisma.catalogCategory.findFirst({ orderBy: { position: 'desc' } });
    return (last?.position ?? -1) + 1;
  }
}
