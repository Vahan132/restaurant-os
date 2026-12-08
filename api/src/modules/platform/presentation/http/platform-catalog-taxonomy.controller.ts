import { Body, Controller, Get, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../shared/auth/public.decorator';
import {
  CatalogCategoryResponse,
  CatalogTaxonomyResponse,
} from '../../../platform-catalog/application/dto/catalog-responses';
import { GetCatalogTaxonomyUseCase } from '../../../platform-catalog/application/queries/get-catalog-taxonomy.usecase';
import { SaveCatalogCategoryUseCase } from '../../../platform-catalog/application/commands/save-catalog-category.usecase';
import {
  CreateCatalogCategoryDto,
  UpdateCatalogCategoryDto,
} from '../../../platform-catalog/application/dto/catalog-item.dto';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { PlatformSection } from '../platform-access.decorator';

/**
 * Category taxonomy for the catalog curation picker (CATALOG-2-FE), plus
 * CATALOG-EDIT-1 create/rename (catalog.manage). Platform-admin guarded.
 * Global reference data; no tenant scope.
 */
@ApiTags('platform-catalog-taxonomy')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@PlatformSection('catalog')
@Controller('platform/catalog-taxonomy')
export class PlatformCatalogTaxonomyController {
  constructor(
    private readonly getTaxonomy: GetCatalogTaxonomyUseCase,
    private readonly saveCategory: SaveCatalogCategoryUseCase,
  ) {}

  @Get()
  @ApiOperation({ summary: 'List the category taxonomy for the picker.' })
  @ApiOkResponse({ type: CatalogTaxonomyResponse })
  async get(): Promise<CatalogTaxonomyResponse> {
    const { categories } = await this.getTaxonomy.execute();
    return { categories: categories.map(CatalogCategoryResponse.from) };
  }

  @Post('categories')
  @ApiOperation({ summary: 'Create a catalog category.' })
  @ApiOkResponse({ type: CatalogCategoryResponse })
  async create(@Body() dto: CreateCatalogCategoryDto): Promise<CatalogCategoryResponse> {
    return CatalogCategoryResponse.from(await this.saveCategory.create(dto));
  }

  @Patch('categories/:id')
  @ApiOperation({ summary: 'Rename (any language) or reorder a catalog category.' })
  @ApiOkResponse({ type: CatalogCategoryResponse })
  async update(
    @Param('id') id: string,
    @Body() dto: UpdateCatalogCategoryDto,
  ): Promise<CatalogCategoryResponse> {
    return CatalogCategoryResponse.from(await this.saveCategory.update(id, dto));
  }
}
