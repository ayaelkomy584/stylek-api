import { Module } from '@nestjs/common';
import { AvatarController } from './avatar.controller';
import { AvatarService } from './avatar.service';
import { BusinessesController } from './businesses.controller';
import { BusinessesService } from './businesses.service';
import { StaffController } from './staff.controller';
import { StaffService } from './staff.service';

@Module({ controllers: [BusinessesController, AvatarController, StaffController], providers: [BusinessesService, AvatarService, StaffService] })
export class BusinessesModule {}
