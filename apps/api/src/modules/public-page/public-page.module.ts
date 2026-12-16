import { Module } from '@nestjs/common';
import { BranchPageController, PublicPageController } from './public-page.controller';
import { PublicPageService } from './public-page.service';

@Module({
  controllers: [PublicPageController, BranchPageController],
  providers: [PublicPageService],
  exports: [PublicPageService],
})
export class PublicPageModule {}
