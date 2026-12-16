import { Module } from '@nestjs/common';
import { BranchPageController, PublicPageController } from './public-page.controller';
import { PublicPageService } from './public-page.service';
import { BookingsModule } from '../bookings/bookings.module';

@Module({
  imports: [BookingsModule],
  controllers: [PublicPageController, BranchPageController],
  providers: [PublicPageService],
  exports: [PublicPageService],
})
export class PublicPageModule {}
