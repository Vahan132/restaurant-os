import { Body, Controller, Get, HttpCode, Param, Post, Put, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../shared/auth/public.decorator';
import {
  ContentSurfaceDetail,
  ContentSurfaceView,
  RevertContentDto,
  SaveContentDto,
  TranslateContentDto,
  TranslateContentResponse,
} from '../../application/dto/site-content.dto';
import { PlatformAccessTokenPayload } from '../../application/ports/platform-token.service';
import { SiteContentService } from '../../application/services/site-content.service';
import { PlatformAuthGuard } from '../platform-auth.guard';
import { PlatformSection } from '../platform-access.decorator';
import { CurrentPlatformUser } from '../platform-request';

/** CONTENT-1 — edit and translate the text of the website (later: every app). */
@ApiTags('Platform Content')
@ApiBearerAuth('platform-token')
@Public()
@UseGuards(PlatformAuthGuard)
@PlatformSection('content')
@Controller('platform/content')
export class PlatformSiteContentController {
  constructor(private readonly service: SiteContentService) {}

  @Get()
  @ApiOperation({ summary: 'Apps whose content can be edited.' })
  @ApiOkResponse({ type: [ContentSurfaceView] })
  list(): Promise<ContentSurfaceView[]> {
    return this.service.listSurfaces();
  }

  @Get(':surface')
  @ApiOperation({ summary: 'Every content key of an app, in every language.' })
  @ApiOkResponse({ type: ContentSurfaceDetail })
  get(@Param('surface') surface: string): Promise<ContentSurfaceDetail> {
    return this.service.getSurface(surface);
  }

  @Post(':surface/sync')
  @HttpCode(200)
  @ApiOperation({ summary: 'Reload the bundled content list from the app.' })
  @ApiOkResponse({ type: ContentSurfaceView })
  sync(@Param('surface') surface: string): Promise<ContentSurfaceView> {
    return this.service.sync(surface);
  }

  @Put(':surface/values')
  @ApiOperation({ summary: 'Save edited values (a value equal to the original removes the edit).' })
  @ApiOkResponse({ type: ContentSurfaceDetail })
  save(
    @Param('surface') surface: string,
    @Body() dto: SaveContentDto,
    @CurrentPlatformUser() principal: PlatformAccessTokenPayload,
  ): Promise<ContentSurfaceDetail> {
    return this.service.save(surface, dto.changes, principal.sub);
  }

  @Post(':surface/revert')
  @HttpCode(200)
  @ApiOperation({ summary: 'Drop edits and go back to the original text.' })
  @ApiOkResponse({ type: ContentSurfaceDetail })
  revert(
    @Param('surface') surface: string,
    @Body() dto: RevertContentDto,
  ): Promise<ContentSurfaceDetail> {
    return this.service.revert(surface, dto.items);
  }

  @Post(':surface/translate')
  @HttpCode(200)
  @ApiOperation({ summary: 'Translate keys with Gemini from the source language into the others.' })
  @ApiOkResponse({ type: TranslateContentResponse })
  translate(
    @Param('surface') surface: string,
    @Body() dto: TranslateContentDto,
    @CurrentPlatformUser() principal: PlatformAccessTokenPayload,
  ): Promise<TranslateContentResponse> {
    return this.service.translate(surface, dto, principal.sub);
  }
}
