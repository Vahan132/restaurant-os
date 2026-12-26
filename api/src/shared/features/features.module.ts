import { Global, Module } from '@nestjs/common';
import { FeatureAccessService } from './feature-access.service';
import { FeaturesController } from './features.controller';

/** FEATURES-1 — global feature switches (service + GET /features). */
@Global()
@Module({
  controllers: [FeaturesController],
  providers: [FeatureAccessService],
  exports: [FeatureAccessService],
})
export class FeaturesModule {}
