import {
  Body,
  Controller,
  HttpCode,
  Param,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { Request } from 'express';
import { Public } from '../../../../shared/auth/public.decorator';
import { MenuImportNoFile } from '../../application/application.errors';
import { ImportOrganizationMenuUseCase } from '../../application/commands/import-organization-menu.usecase';
import { MenuImportRequestDto, MenuImportResponse } from '../../application/dto/menu-import.dto';
import { MENU_FILE_MAX_BYTES } from '../../application/menu-import/menu-file.reader';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { PlatformSection } from '../platform-access.decorator';

interface UploadedMenuFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

/**
 * MENU-UPLOAD-1 — platform admin uploads a menu price list for an organization.
 * Needs `organizations.manage`. DRY_RUN returns the per-branch preview; APPLY
 * writes it (all branches in one transaction) when no row has an error.
 */
@ApiTags('Platform Menu Import')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@PlatformSection('organizations')
@Controller('platform/organizations/:orgId/menu-import')
export class PlatformMenuImportController {
  constructor(private readonly importMenu: ImportOrganizationMenuUseCase) {}

  @Post()
  @HttpCode(200)
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MENU_FILE_MAX_BYTES } }))
  @ApiOperation({
    summary: 'Upload a menu price list (.xlsx/.csv) into restaurant branches (preview or apply).',
  })
  @ApiParam({ name: 'orgId' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'restaurantId', 'branchIds', 'mode'],
      properties: {
        file: { type: 'string', format: 'binary', description: '.xlsx or .csv file.' },
        restaurantId: { type: 'string' },
        branchIds: { type: 'string', description: 'Comma-separated ids or ALL.' },
        mode: { type: 'string', enum: ['DRY_RUN', 'APPLY'] },
        conflictStrategy: { type: 'string', enum: ['OVERWRITE', 'SKIP'] },
      },
    },
  })
  @ApiOkResponse({ type: MenuImportResponse })
  async upload(
    @Param('orgId') orgId: string,
    @Body() dto: MenuImportRequestDto,
    @Req() req: Request,
    @UploadedFile() file?: UploadedMenuFile,
  ): Promise<MenuImportResponse> {
    if (!file?.buffer?.length) throw MenuImportNoFile();
    const platformUser = (req as unknown as { platformUser?: { sub?: string } }).platformUser;
    const branchIds =
      dto.branchIds.trim().toUpperCase() === 'ALL'
        ? ('ALL' as const)
        : dto.branchIds
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean);
    const result = await this.importMenu.execute({
      organizationId: orgId,
      restaurantId: dto.restaurantId,
      branchIds,
      mode: dto.mode,
      conflictStrategy: dto.conflictStrategy,
      // multer decodes the multipart filename as latin1; restore UTF-8 names.
      fileName: Buffer.from(file.originalname || 'menu', 'latin1').toString('utf8'),
      content: file.buffer,
      actorId: platformUser?.sub ?? null,
      ip: req.ip ?? null,
      userAgent: req.headers['user-agent'] ?? null,
    });
    return MenuImportResponse.from(result);
  }
}
