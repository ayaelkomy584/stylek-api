import { Module } from '@nestjs/common';
import { BranchesController } from './branches.controller';
import { BranchesService } from './branches.service';
import { HolidaysService } from './holidays.service';

@Module({ controllers: [BranchesController], providers: [BranchesService, HolidaysService] })
export class BranchesModule {}
