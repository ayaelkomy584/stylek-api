import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';

@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  categories() {
    return this.prisma.category.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
      select: { id: true, code: true, nameAr: true, parentId: true, sortOrder: true },
    });
  }

  async createCategory(actorId: string, access: Access, dto: { code: string; nameAr: string; parentId?: string }) {
    this.access.assertPlatform(access);
    return this.prisma.$transaction(async (tx) => {
      const category = await tx.category.create({
        data: { code: dto.code, nameAr: dto.nameAr, parentId: dto.parentId ?? null },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'category.create',
        entityType: 'category',
        entityId: category.id,
        after: { code: category.code, nameAr: category.nameAr },
      });
      return category;
    });
  }

  async listServices(access: Access, branchId: string, q: { limit: number; offset: number }) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    const where: Prisma.ServiceWhereInput = { branchId, deletedAt: null };
    const [data, total] = await Promise.all([
      this.prisma.service.findMany({
        where,
        orderBy: [{ sortOrder: 'asc' }, { nameAr: 'asc' }],
        take: q.limit,
        skip: q.offset,
        include: { category: { select: { id: true, code: true, nameAr: true } } },
      }),
      this.prisma.service.count({ where }),
    ]);
    return { data, total };
  }

  async createService(
    actorId: string,
    access: Access,
    branchId: string,
    dto: {
      nameAr: string;
      categoryId?: string;
      descriptionAr?: string;
      priceEgp?: number;
      durationMinutes: number;
      depositType?: 'none' | 'fixed' | 'percent';
      depositValue?: number;
      isPublic?: boolean;
    },
  ) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    await this.requireDepositDetails(branchId, dto.depositType ?? 'none', dto.depositValue ?? null);
    return this.prisma.$transaction(async (tx) => {
      const service = await tx.service.create({
        data: {
          businessId: branch.businessId,
          branchId,
          categoryId: dto.categoryId ?? null,
          nameAr: dto.nameAr,
          descriptionAr: dto.descriptionAr ?? null,
          priceEgp: dto.priceEgp ?? null,
          durationMinutes: dto.durationMinutes,
          depositType: dto.depositType ?? 'none',
          depositValue: dto.depositValue ?? null,
          isPublic: dto.isPublic ?? true,
        },
      });
      // A service added after signup joins the branch's default employee, so a
      // new service never comes back with no times. A branch with real staff
      // has no default employee, and there the owner assigns people himself.
      const defaultEmployee = await tx.employee.findFirst({
        where: { branchId, isDefault: true, isActive: true },
        select: { id: true },
      });
      if (defaultEmployee) {
        await tx.employeeService.createMany({
          data: [{ employeeId: defaultEmployee.id, serviceId: service.id }],
          skipDuplicates: true,
        });
      }
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'service.create',
        entityType: 'service',
        entityId: service.id,
        businessId: branch.businessId,
        branchId,
        after: { nameAr: service.nameAr, priceEgp: service.priceEgp?.toString() ?? null },
      });
      return service;
    });
  }

  async updateService(
    actorId: string,
    access: Access,
    serviceId: string,
    dto: {
      nameAr?: string;
      descriptionAr?: string;
      priceEgp?: number | null;
      durationMinutes?: number;
      isActive?: boolean;
      isPublic?: boolean;
      depositType?: 'none' | 'fixed' | 'percent';
      depositValue?: number | null;
    },
  ) {
    const before = await this.prisma.service.findUnique({ where: { id: serviceId } });
    if (!before) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'Unknown service' });
    this.access.assertBranch(access, { id: before.branchId, businessId: before.businessId });
    await this.requireDepositDetails(
      before.branchId,
      dto.depositType ?? before.depositType,
      dto.depositValue === undefined ? before.depositValue : dto.depositValue,
    );
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.service.update({
        where: { id: serviceId },
        data: {
          nameAr: dto.nameAr ?? undefined,
          descriptionAr: dto.descriptionAr ?? undefined,
          priceEgp: dto.priceEgp === undefined ? undefined : dto.priceEgp,
          durationMinutes: dto.durationMinutes ?? undefined,
          isActive: dto.isActive ?? undefined,
          isPublic: dto.isPublic ?? undefined,
          depositType: dto.depositType ?? undefined,
          depositValue: dto.depositValue === undefined ? undefined : dto.depositValue,
        },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'service.update',
        entityType: 'service',
        entityId: serviceId,
        businessId: before.businessId,
        branchId: before.branchId,
        before: { nameAr: before.nameAr, priceEgp: before.priceEgp?.toString() ?? null, isActive: before.isActive },
        after: { nameAr: after.nameAr, priceEgp: after.priceEgp?.toString() ?? null, isActive: after.isActive, isPublic: after.isPublic },
      });
      return after;
    });
  }

  /**
   * A deposit is the customer's money leaving his hand, so the branch has to be
   * able to receive it first. Without this a service could carry a 20 EGP
   * deposit while the branch had no channel at all, and the customer's deposit
   * screen would ask him for money and then offer nothing but a WhatsApp link.
   * The refusal is the product owner's sentence, not mine.
   */
  private async requireDepositDetails(
    branchId: string,
    depositType: string | undefined,
    depositValue: Prisma.Decimal | number | null | undefined,
  ) {
    const value = depositValue == null ? 0 : Number(depositValue);
    if (!depositType || depositType === 'none' || !(value > 0)) return;
    const channels = await this.prisma.branchPaymentDetail.count({ where: { branchId, isActive: true } });
    if (channels > 0) return;
    throw new BadRequestException({
      code: 'DEPOSIT_DETAILS_REQUIRED',
      message: 'ضيف بيانات استلام العربون الأول قبل ما تحدد عربون.',
      details: { branchId },
    });
  }

  /**
   * Removes a service. It is never destroyed: the row stays so every past booking
   * keeps the service it was made with. A service with bookings still to come is
   * refused, because those customers are expecting it.
   */
  async deleteService(actorId: string, access: Access, serviceId: string) {
    const service = await this.prisma.service.findUnique({
      where: { id: serviceId },
      select: { id: true, branchId: true, businessId: true, nameAr: true, deletedAt: true },
    });
    if (!service || service.deletedAt) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'Unknown service' });
    const branch = await this.prisma.branch.findUnique({ where: { id: service.branchId }, select: { id: true, businessId: true } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);

    const future = await this.prisma.booking.count({
      where: {
        serviceId,
        status: { in: ['pending', 'deposit_pending', 'confirmed', 'approaching', 'in_service'] },
        OR: [{ scheduledAt: { gte: new Date() } }, { scheduledAt: null }],
      },
    });
    if (future > 0) {
      throw new ConflictException({
        code: 'SERVICE_HAS_FUTURE_BOOKINGS',
        message: 'This service still has bookings to come',
        details: { bookings: future },
      });
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.service.update({ where: { id: serviceId }, data: { deletedAt: new Date(), isActive: false } });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'service.delete',
        entityType: 'service',
        entityId: serviceId,
        businessId: service.businessId,
        branchId: service.branchId,
        before: { nameAr: service.nameAr },
      });
    });
    return { id: serviceId, deleted: true };
  }
}
