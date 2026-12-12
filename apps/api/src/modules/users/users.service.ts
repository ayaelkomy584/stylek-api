import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(params: { search?: string; limit: number; offset: number }) {
    const where: Prisma.UserWhereInput = { deletedAt: null };
    if (params.search) {
      where.OR = [
        { fullName: { contains: params.search, mode: 'insensitive' } },
        { phone: { contains: params.search } },
      ];
    }
    const [rows, total] = await Promise.all([
      this.prisma.user.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: params.limit,
        skip: params.offset,
        select: { id: true, phone: true, email: true, fullName: true, status: true, createdAt: true, avatarUpdatedAt: true },
      }),
      this.prisma.user.count({ where }),
    ]);
    return {
      data: rows.map(({ avatarUpdatedAt, ...rest }) => ({
        ...rest,
        avatarUrl: avatarUpdatedAt ? `/api/users/${rest.id}/avatar` : null,
      })),
      total,
    };
  }
}
