import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import type { Access, AccessEntry } from '../../common/types/access.types';

export const EMPTY_SCOPE_ID = '00000000-0000-0000-0000-000000000000';

@Injectable()
export class AccessService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Null when the account is gone: a deleted or suspended row keeps a valid
   * signature until the token expires, and no route should honour that. The
   * guard turns null into 401.
   */
  async load(userId: string): Promise<Access | null> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { status: true, deletedAt: true } });
    if (!user || user.deletedAt !== null || user.status !== 'active') return null;
    const rows = await this.prisma.userRole.findMany({
      where: {
        userId,
        OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      },
      include: {
        role: { include: { permissions: { include: { permission: true } } } },
      },
    });

    const entries: AccessEntry[] = rows.map((r) => ({
      roleCode: r.role.code,
      // A business role granted against one branch is a branch-scoped entry:
      // that is how a delegated manager is limited to chosen branches.
      scope: r.role.scope === 'business' && r.branchId ? 'branch' : r.role.scope,
      businessId: r.businessId,
      branchId: r.branchId,
      permissions: r.role.permissions.map((p) => p.permission.code),
    }));

    const permissions = new Set<string>();
    for (const e of entries) for (const p of e.permissions) permissions.add(p);

    return {
      userId,
      isPlatform: entries.some((e) => e.scope === 'platform'),
      entries,
      permissions,
      roleCodes: [...new Set(entries.map((e) => e.roleCode))],
    };
  }

  /** Branch ids the account may read directly, plus businesses it covers wholly. */
  scope(access: Access): { all: boolean; businessIds: string[]; branchIds: string[] } {
    if (access.isPlatform) return { all: true, businessIds: [], branchIds: [] };
    return {
      all: false,
      businessIds: access.entries.filter((e) => e.scope === 'business' && e.businessId).map((e) => e.businessId as string),
      branchIds: access.entries.filter((e) => e.scope === 'branch' && e.branchId).map((e) => e.branchId as string),
    };
  }

  branchFilter(access: Access): Record<string, unknown> {
    const s = this.scope(access);
    if (s.all) return {};
    if (s.businessIds.length === 0 && s.branchIds.length === 0) {
      return { id: EMPTY_SCOPE_ID };
    }
    return {
      OR: [
        { businessId: { in: s.businessIds } },
        { id: { in: s.branchIds.length ? s.branchIds : [EMPTY_SCOPE_ID] } },
      ],
    };
  }

  businessFilter(access: Access): Record<string, unknown> {
    const s = this.scope(access);
    if (s.all) return {};
    if (s.businessIds.length === 0 && s.branchIds.length === 0) {
      return { id: EMPTY_SCOPE_ID };
    }
    return {
      OR: [
        { id: { in: s.businessIds.length ? s.businessIds : [EMPTY_SCOPE_ID] } },
        { branches: { some: { id: { in: s.branchIds.length ? s.branchIds : [EMPTY_SCOPE_ID] } } } },
      ],
    };
  }

  canAccessBranch(access: Access, branch: { id: string; businessId: string }): boolean {
    if (access.isPlatform) return true;
    return access.entries.some(
      (e) =>
        (e.scope === 'business' && e.businessId === branch.businessId) ||
        (e.scope === 'branch' && e.branchId === branch.id),
    );
  }

  assertBranch(access: Access, branch: { id: string; businessId: string }): void {
    if (!this.canAccessBranch(access, branch)) {
      throw new ForbiddenException({
        code: 'BRANCH_FORBIDDEN',
        message: 'This account has no access to this branch',
        details: { branchId: branch.id },
      });
    }
  }

  assertPlatform(access: Access): void {
    if (!access.isPlatform) {
      throw new ForbiddenException({
        code: 'PLATFORM_ONLY',
        message: 'This action is limited to platform staff',
      });
    }
  }

  /**
   * Read-only visibility of a business. A branch-scoped employee may see the
   * business he works for without gaining any of the business-wide rights a
   * business role carries: writes still go through assertBusiness below.
   */
  async assertBusinessVisible(access: Access, businessId: string): Promise<void> {
    if (access.isPlatform) return;
    if (access.entries.some((e) => e.scope === 'business' && e.businessId === businessId)) return;
    const branchIds = access.entries
      .filter((e) => e.scope === 'branch' && e.branchId)
      .map((e) => e.branchId as string);
    if (branchIds.length > 0) {
      const hit = await this.prisma.branch.findFirst({
        where: { id: { in: branchIds }, businessId },
        select: { id: true },
      });
      if (hit) return;
    }
    throw new ForbiddenException({
      code: 'BUSINESS_FORBIDDEN',
      message: 'This account has no access to this business',
      details: { businessId },
    });
  }

  assertBusiness(access: Access, businessId: string): void {
    if (access.isPlatform) return;
    const ok = access.entries.some((e) => e.scope === 'business' && e.businessId === businessId);
    if (!ok) {
      throw new ForbiddenException({
        code: 'BUSINESS_FORBIDDEN',
        message: 'This account has no access to this business',
        details: { businessId },
      });
    }
  }
}
