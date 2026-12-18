import { Module } from '@nestjs/common';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { AvatarController } from './avatar.controller';
import { AvatarService } from './avatar.service';
import { BusinessesController } from './businesses.controller';
import { IdCardController } from './id-card.controller';
import { PhotosController } from './photos.controller';
import { PhotosService } from './photos.service';
import { BusinessesService } from './businesses.service';
import { InviteModule } from './invite.module';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';

@Module({
  imports: [SubscriptionsModule, InviteModule],
  controllers: [BusinessesController, AvatarController, IdCardController, PhotosController, StaffController],
  providers: [BusinessesService, AvatarService, PhotosService, StaffService],
})
export class BusinessesModule {}
