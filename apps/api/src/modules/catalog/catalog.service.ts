import { Injectable, NotFoundException } from '@nestjs/common';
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
    const where: Prisma.ServiceWhereInput = { branchId };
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
    },
  ) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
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
        },
      });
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
      depositType?: 'none' | 'fixed' | 'percent';
      depositValue?: number | null;
    },
  ) {
    const before = await this.prisma.service.findUnique({ where: { id: serviceId } });
    if (!before) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'Unknown service' });
    this.access.assertBranch(access, { id: before.branchId, businessId: before.businessId });
    return this.prisma.$transaction(async (tx) => {
      const after = await tx.service.update({
        where: { id: serviceId },
        data: {
          nameAr: dto.nameAr ?? undefined,
          descriptionAr: dto.descriptionAr ?? undefined,
          priceEgp: dto.priceEgp === undefined ? undefined : dto.priceEgp,
          durationMinutes: dto.durationMinutes ?? undefined,
          isActive: dto.isActive ?? undefined,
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
        after: { nameAr: after.nameAr, priceEgp: after.priceEgp?.toString() ?? null, isActive: after.isActive },
      });
      return after;
    });
  }
}
