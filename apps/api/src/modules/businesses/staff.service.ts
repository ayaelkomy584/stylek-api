import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import { AuditService } from '../audit/audit.service';
import type { Access } from '../../common/types/access.types';
import { normalisePhone } from '../auth/otp.service';

const BLOCKED_ROLES = ['business_owner', 'platform_admin', 'platform_staff', 'customer'];

@Injectable()
export class StaffService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async list(access: Access, businessId: string, branchId?: string) {
    this.access.assertBusiness(access, businessId);
    const rows = await this.prisma.userRole.findMany({
      where: {
        businessId,
        ...(branchId ? { branchId } : {}),
        role: { scope: { in: ['business', 'branch'] }, code: { not: 'business_owner' } },
      },
      orderBy: { createdAt: 'asc' },
      include: {
        user: { select: { id: true, fullName: true, phone: true, status: true, avatarUpdatedAt: true } },
        role: { select: { code: true, nameAr: true, scope: true } },
        branch: { select: { id: true, nameAr: true } },
      },
    });
    return rows.map(({ user, ...row }) => ({
      ...row,
      user: user
        ? { ...user, avatarUrl: user.avatarUpdatedAt ? `/api/users/${user.id}/avatar` : null }
        : null,
    }));
  }

  async grant(
    actorId: string,
    access: Access,
    businessId: string,
    dto: { phone?: string; userId?: string; roleCode: string; branchId?: string },
  ) {
    if (!dto.branchId) this.access.assertBusiness(access, businessId);

    if (BLOCKED_ROLES.includes(dto.roleCode)) {
      throw new BadRequestException({
        code: 'ROLE_NOT_ASSIGNABLE',
        message: 'This role cannot be assigned through staff management',
        details: { blocked: BLOCKED_ROLES },
      });
    }

    const role = await this.prisma.role.findUnique({
      where: { code: dto.roleCode },
      include: { permissions: { include: { permission: true } } },
    });
    if (!role) throw new NotFoundException({ code: 'ROLE_NOT_FOUND', message: 'Unknown role' });
    if (role.scope === 'platform' || role.scope === 'self') {
      throw new BadRequestException({
        code: 'ROLE_NOT_ASSIGNABLE',
        message: 'Only business and branch roles can be assigned here',
      });
    }

    // Nobody can hand out a permission they do not hold themselves.
    if (!access.isPlatform) {
      const missing = role.permissions
        .map((p) => p.permission.code)
        .filter((code) => !access.permissions.has(code));
      if (missing.length > 0) {
        throw new ForbiddenException({
          code: 'ROLE_ESCALATION',
          message: 'This account cannot grant a role that carries permissions it does not hold',
          details: { missing },
        });
      }
    }

    let branchId: string | null = null;
    if (dto.branchId) {
      const branch = await this.prisma.branch.findUnique({ where: { id: dto.branchId } });
      if (!branch || branch.businessId !== businessId) {
        throw new BadRequestException({ code: 'BRANCH_NOT_IN_BUSINESS', message: 'The branch does not belong to this business' });
      }
      this.access.assertBranch(access, branch);
      branchId = branch.id;
    } else if (role.scope === 'branch') {
      throw new BadRequestException({ code: 'BRANCH_REQUIRED', message: 'A branch role needs a branchId' });
    }

    const user = dto.userId
      ? await this.prisma.user.findUnique({ where: { id: dto.userId } })
      : dto.phone
        ? await this.prisma.user.findUnique({ where: { phone: normalisePhone(dto.phone) } })
        : null;
    if (!user) {
      throw new NotFoundException({
        code: 'USER_NOT_FOUND',
        message: 'No account matches this phone number. The person signs up in the app first, then you add them.',
      });
    }

    const existing = await this.prisma.userRole.findFirst({
      where: { userId: user.id, roleId: role.id, businessId, branchId },
    });
    if (existing) {
      throw new BadRequestException({ code: 'GRANT_EXISTS', message: 'This person already holds this role here' });
    }

    return this.prisma.$transaction(async (tx) => {
      const grant = await tx.userRole.create({
        data: { userId: user.id, roleId: role.id, businessId, branchId, grantedBy: actorId },
      });
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'staff.grant',
        entityType: 'user_role',
        entityId: grant.id,
        businessId,
        branchId,
        after: { userId: user.id, roleCode: role.code, branchId },
      });
      return { id: grant.id, userId: user.id, roleCode: role.code, businessId, branchId };
    });
  }

  async revoke(actorId: string, access: Access, businessId: string, grantId: string) {
    const grant = await this.prisma.userRole.findUnique({
      where: { id: grantId },
      include: { role: true },
    });
    if (!grant || grant.businessId !== businessId) {
      throw new NotFoundException({ code: 'GRANT_NOT_FOUND', message: 'Unknown staff assignment in this business' });
    }
    if (grant.role.code === 'business_owner') {
      throw new BadRequestException({ code: 'OWNER_NOT_REMOVABLE', message: 'The owner role is changed by transferring the business, not here' });
    }
    if (grant.branchId) {
      const branch = await this.prisma.branch.findUnique({ where: { id: grant.branchId } });
      if (!branch || branch.businessId !== businessId) {
        throw new NotFoundException({ code: 'GRANT_NOT_FOUND', message: 'Unknown staff assignment in this business' });
      }
      this.access.assertBranch(access, branch);
    } else {
      this.access.assertBusiness(access, businessId);
    }

    return this.prisma.$transaction(async (tx) => {
      await tx.userRole.delete({ where: { id: grantId } });
      // The person keeps their account and any other role; only this access goes.
      await this.audit.log(tx, {
        actorUserId: actorId,
        action: 'staff.revoke',
        entityType: 'user_role',
        entityId: grantId,
        businessId,
        branchId: grant.branchId,
        before: { userId: grant.userId, roleCode: grant.role.code, branchId: grant.branchId },
      });
      return { id: grantId, revoked: true };
    });
  }
}
