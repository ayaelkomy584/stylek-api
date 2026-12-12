import { Module } from '@nestjs/common';
import { SubscriptionsModule } from '../subscriptions/subscriptions.module';
import { AvatarController } from './avatar.controller';
import { AvatarService } from './avatar.service';
import { BusinessesController } from './businesses.controller';
import { IdCardController } from './id-card.controller';
import { BusinessesService } from './businesses.service';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';

@Module({
  imports: [SubscriptionsModule],
  controllers: [BusinessesController, AvatarController, IdCardController, StaffController],
  providers: [BusinessesService, AvatarService, StaffService],
})
export class BusinessesModule {}
