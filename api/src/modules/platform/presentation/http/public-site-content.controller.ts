import { BadRequestException, Controller, Get, Header, Param } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../../../../shared/auth/public.decorator';
import { PublicContentResponse } from '../../application/dto/site-content.dto';
import { SiteContentService } from '../../application/services/site-content.service';

/**
 * CONTENT-1 — public read of edited content, merged by the app over its bundled
 * strings. Returns only text that is already public on the site.
 */
@ApiTags('Site Content')
@Public()
@Controller('site-content')
export class PublicSiteContentController {
  constructor(private readonly service: SiteContentService) {}

  @Get(':surface/:locale')
  @Header('Cache-Control', 'public, max-age=30')
  @ApiOperation({ summary: 'Edited values of one app in one language.' })
  @ApiOkResponse({ type: PublicContentResponse })
  get(
    @Param('surface') surface: string,
    @Param('locale') locale: string,
  ): Promise<PublicContentResponse> {
    if (!/^[a-z]{2,3}(-[A-Z]{2})?$/.test(locale)) {
      throw new BadRequestException({ code: 'VALIDATION_ERROR', message: 'Invalid locale.' });
    }
    return this.service.publicValues(surface, locale);
  }
}
