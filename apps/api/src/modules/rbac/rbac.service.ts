import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';

@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  listRoles() {
    return this.prisma.role.findMany({
      orderBy: { code: 'asc' },
      include: { permissions: { include: { permission: true } } },
    });
  }

  listPermissions() {
    return this.prisma.permission.findMany({ orderBy: { code: 'asc' } });
  }

  async grant(access: Access, input: {
    actorId: string;
    userId: string;
    roleCode: string;
    businessId?: string | null;
    branchId?: string | null;
  }) {
    const role = await this.prisma.role.findUnique({ where: { code: input.roleCode }, include: { permissions: { include: { permission: true } } } });
    if (!role) throw new NotFoundException({ code: 'ROLE_NOT_FOUND', message: 'Unknown role code' });

    const user = await this.prisma.user.findUnique({ where: { id: input.userId } });
    if (!user) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Unknown user' });

    if (role.scope === 'business' && !input.businessId) {
      throw new BadRequestException({ code: 'BUSINESS_REQUIRED', message: 'A business role needs a businessId' });
    }
    if (role.scope === 'branch') {
      if (!input.branchId) {
        throw new BadRequestException({ code: 'BRANCH_REQUIRED', message: 'A branch role needs a branchId' });
      }
      const branch = await this.prisma.branch.findUnique({ where: { id: input.branchId } });
      if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
      if (input.businessId && input.businessId !== branch.businessId) {
        throw new BadRequestException({ code: 'BRANCH_BUSINESS_MISMATCH', message: 'branchId does not belong to businessId' });
      }
      input.businessId = branch.businessId;
    }
    if (role.scope === 'platform') {
      input.businessId = null;
      input.branchId = null;
    }

    // Who may hand out what. Before this check any account holding user.manage
    // could grant any role on any business, including platform_admin.
    if (!access.isPlatform) {
      if (role.scope === 'platform') {
        throw new ForbiddenException({ code: 'PLATFORM_ONLY', message: 'Only platform staff can grant a platform role' });
      }
      const entry = access.entries.find(
        (e) =>
          (e.scope === 'business' && e.businessId === (input.businessId ?? null)) ||
          (e.scope === 'branch' && e.branchId === (input.branchId ?? null)),
      );
      if (!entry) {
        throw new ForbiddenException({ code: 'GRANT_OUT_OF_SCOPE', message: 'This account cannot grant a role in that business or branch' });
      }
      // Nobody hands out more than they hold themselves.
      const missing = role.permissions.map((p) => p.permission.code).filter((code) => !access.permissions.has(code));
      if (missing.length > 0) {
        throw new ForbiddenException({
          code: 'GRANT_ESCALATION',
          message: 'This role has permissions the account does not hold',
          details: { missing },
        });
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.userRole.findFirst({
        where: {
          userId: input.userId,
          roleId: role.id,
          businessId: input.businessId ?? null,
          branchId: input.branchId ?? null,
        },
      });
      if (existing) return existing;
      const created = await tx.userRole.create({
        data: {
          userId: input.userId,
          roleId: role.id,
          businessId: input.businessId ?? null,
          branchId: input.branchId ?? null,
          grantedBy: input.actorId,
        },
      });
      await this.audit.log(tx, {
        actorUserId: input.actorId,
        action: 'user_role.grant',
        entityType: 'user_role',
        entityId: created.id,
        businessId: created.businessId,
        branchId: created.branchId,
        after: { userId: created.userId, roleCode: role.code },
      });
      return created;
    });
  }
}
