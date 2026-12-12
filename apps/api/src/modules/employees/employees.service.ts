import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';

@Injectable()
export class EmployeesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async list(access: Access, branchId: string, q: { limit: number; offset: number }) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    const where = { branchId };
    const [data, total] = await Promise.all([
      this.prisma.employee.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        take: q.limit,
        skip: q.offset,
        include: { user: { select: { id: true, fullName: true, phone: true } }, services: true },
      }),
      this.prisma.employee.count({ where }),
    ]);
    return { data, total };
  }

  async create(
    actorId: string,
    access: Access,
    branchId: string,
    dto: { userId?: string; titleAr?: string; acceptsBookings?: boolean; serviceIds?: string[] },
  ) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);

    if (dto.userId) {
      const user = await this.prisma.user.findUnique({ where: { id: dto.userId } });
      if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown user' });
      const existing = await this.prisma.employee.findFirst({ where: { branchId, userId: dto.userId } });
      if (existing) {
        throw new BadRequestException({ code: 'EMPLOYEE_EXISTS', message: 'This user is already an employee of this branch' });
      }
    }

    if (dto.serviceIds?.length) {
      const count = await this.prisma.service.count({ where: { id: { in: dto.serviceIds }, branchId } });
      if (count !== dto.serviceIds.length) {
        throw new BadRequestException({ code: 'SERVICE_NOT_IN_BRANCH', message: 'Every service must belong to this branch' });
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const employee = await tx.employee.create({
        data: {
          businessId: branch.businessId,
          branchId,
          userId: dto.userId ?? null,
          titleAr: dto.titleAr ?? null,
          acceptsBookings: dto.acceptsBookings ?? true,
        },
      });
      if (dto.serviceIds?.length) {
        await tx.employeeService.createMany({
          data: dto.serviceIds.map((serviceId) => ({ employeeId: employee.id, serviceId })),
        });
      }
      if (dto.userId) {
        const role = await tx.role.findUnique({ where: { code: 'employee' } });
        if (!role) throw new Error('role catalog missing: employee');
        const already = await tx.userRole.findFirst({ where: { userId: dto.userId, roleId: role.id, branchId } });
        if (!already) {
          await tx.userRole.create({
            data: { userId: dto.userId, roleId: role.id, businessId: branch.businessId, branchId, grantedBy: actorId },
          });
        }
      }
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'employee.create',
        entityType: 'employee',
        entityId: employee.id,
        businessId: branch.businessId,
        branchId,
        after: { userId: employee.userId, titleAr: employee.titleAr },
      });
      return employee;
    });
  }
}
