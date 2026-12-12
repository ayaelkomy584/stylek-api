import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';

@Injectable()
export class HolidaysService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  private async branch(access: Access, branchId: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    return branch;
  }

  async list(access: Access, branchId: string) {
    await this.branch(access, branchId);
    return this.prisma.branchHoliday.findMany({
      where: { branchId, date: { gte: new Date(new Date().toDateString()) } },
      orderBy: { date: 'asc' },
    });
  }

  async add(actorId: string, access: Access, branchId: string, dto: { date: string; reason?: string }) {
    const branch = await this.branch(access, branchId);
    const date = new Date(`${dto.date}T00:00:00.000Z`);
    if (Number.isNaN(date.getTime())) {
      throw new NotFoundException({ code: 'INVALID_DATE', message: 'Use YYYY-MM-DD' });
    }
    const existing = await this.prisma.branchHoliday.findFirst({ where: { branchId, date } });
    if (existing) {
      throw new ConflictException({ code: 'HOLIDAY_EXISTS', message: 'This day is already a holiday' });
    }
    return this.prisma.$transaction(async (tx) => {
      const holiday = await tx.branchHoliday.create({
        data: { branchId, date, reason: dto.reason ?? null },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'branch.holiday.add',
        entityType: 'branch_holiday',
        entityId: holiday.id,
        businessId: branch.businessId,
        branchId,
        after: { date: dto.date, reason: dto.reason ?? null },
      });
      return holiday;
    });
  }

  async remove(actorId: string, access: Access, branchId: string, holidayId: string) {
    const branch = await this.branch(access, branchId);
    const holiday = await this.prisma.branchHoliday.findFirst({ where: { id: holidayId, branchId } });
    if (!holiday) throw new NotFoundException({ code: 'HOLIDAY_NOT_FOUND', message: 'Unknown holiday' });
    return this.prisma.$transaction(async (tx) => {
      await tx.branchHoliday.delete({ where: { id: holidayId } });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'branch.holiday.remove',
        entityType: 'branch_holiday',
        entityId: holidayId,
        businessId: branch.businessId,
        branchId,
        before: { date: holiday.date },
      });
      return { id: holidayId, removed: true };
    });
  }
}
