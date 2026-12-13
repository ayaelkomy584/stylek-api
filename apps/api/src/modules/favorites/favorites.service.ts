import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../common/prisma/prisma.service';
import { DiscoveryService } from '../discovery/discovery.service';
import { publiclyVisibleBusinessWhere } from '../../common/subscription-gate';

@Injectable()
export class FavoritesService {
  constructor(private readonly prisma: PrismaService, private readonly discovery: DiscoveryService) {}

  async list(userId: string) {
    const rows = await this.prisma.favorite.findMany({
      where: { userId, branch: { status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere() } },
      orderBy: { createdAt: 'desc' },
      select: { branchId: true, createdAt: true },
    });
    const branches = await Promise.all(rows.map((row) => this.discovery.branch(row.branchId).catch(() => null)));
    return branches.filter(Boolean).map((branch, index) => ({ ...branch, favoritedAt: rows[index].createdAt }));
  }

  async add(userId: string, branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere() },
      select: { id: true },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not available' });
    await this.prisma.favorite.upsert({
      where: { userId_branchId: { userId, branchId } },
      update: {},
      create: { userId, branchId },
    });
    return { branchId, favorited: true };
  }

  async remove(userId: string, branchId: string) {
    await this.prisma.favorite.deleteMany({ where: { userId, branchId } });
    return { branchId, favorited: false };
  }
}
