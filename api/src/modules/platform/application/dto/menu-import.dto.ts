import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsNotEmpty, IsOptional, IsString } from 'class-validator';
import { ImportOrganizationMenuResult } from '../commands/import-organization-menu.usecase';

/** Multipart fields of `POST platform/organizations/:orgId/menu-import` (besides `file`). */
export class MenuImportRequestDto {
  @ApiProperty({ description: 'Restaurant of the organization to import into.' })
  @IsString()
  @IsNotEmpty()
  restaurantId!: string;

  @ApiProperty({ description: 'Comma-separated branch ids, or ALL for every branch.' })
  @IsString()
  @IsNotEmpty()
  branchIds!: string;

  @ApiProperty({ enum: ['DRY_RUN', 'APPLY'] })
  @IsIn(['DRY_RUN', 'APPLY'])
  mode!: 'DRY_RUN' | 'APPLY';

  @ApiPropertyOptional({
    enum: ['OVERWRITE', 'SKIP'],
    default: 'OVERWRITE',
    description: 'OVERWRITE updates items that exist; SKIP only adds new ones.',
  })
  @IsOptional()
  @IsIn(['OVERWRITE', 'SKIP'])
  conflictStrategy?: 'OVERWRITE' | 'SKIP';
}

export class MenuImportMessageResponse {
  @ApiProperty() code!: string;
  @ApiPropertyOptional() field?: string;
  @ApiProperty() detail!: string;
}

export class MenuImportRowResponse {
  @ApiProperty() line!: number;
  @ApiPropertyOptional({ nullable: true }) code!: string | null;
  @ApiProperty() name!: string;
  @ApiPropertyOptional({ nullable: true }) category!: string | null;
  @ApiProperty({ enum: ['CREATE', 'UPDATE', 'UNCHANGED', 'SKIP', 'ERROR'] }) action!: string;
  @ApiPropertyOptional({ nullable: true, description: 'New price, minor units.' })
  priceAmount!: number | null;
  @ApiPropertyOptional({ nullable: true, description: 'Current price, minor units.' })
  previousPriceAmount!: number | null;
  @ApiProperty({ type: [String] }) changes!: string[];
  @ApiProperty({ type: [MenuImportMessageResponse] }) messages!: MenuImportMessageResponse[];
}

export class MenuImportSummaryResponse {
  @ApiProperty() total!: number;
  @ApiProperty() toCreate!: number;
  @ApiProperty() toUpdate!: number;
  @ApiProperty() unchanged!: number;
  @ApiProperty() skipped!: number;
  @ApiProperty() errors!: number;
}

export class MenuImportBranchResponse {
  @ApiProperty() branchId!: string;
  @ApiProperty() branchName!: string;
  @ApiProperty({ type: MenuImportSummaryResponse }) summary!: MenuImportSummaryResponse;
  @ApiProperty({ type: [String], description: 'Categories this import creates.' })
  newCategories!: string[];
  @ApiProperty({ type: [MenuImportRowResponse] }) rows!: MenuImportRowResponse[];
}

export class MenuImportResponse {
  @ApiProperty({ enum: ['DRY_RUN', 'APPLY'] }) mode!: string;
  @ApiProperty({ enum: ['OVERWRITE', 'SKIP'] }) conflictStrategy!: string;
  @ApiProperty({ description: 'True when APPLY wrote the changes.' }) applied!: boolean;
  @ApiProperty() fileName!: string;
  @ApiProperty() restaurantId!: string;
  @ApiProperty() currency!: string;
  @ApiProperty({ type: [MenuImportBranchResponse] }) branches!: MenuImportBranchResponse[];

  static from(r: ImportOrganizationMenuResult): MenuImportResponse {
    return {
      mode: r.mode,
      conflictStrategy: r.conflictStrategy,
      applied: r.applied,
      fileName: r.fileName,
      restaurantId: r.restaurantId,
      currency: r.currency,
      branches: r.branches.map((b) => ({
        branchId: b.branchId,
        branchName: b.branchName,
        summary: b.summary,
        newCategories: b.newCategories.map((c) => c.name),
        rows: b.rows,
      })),
    };
  }
}
