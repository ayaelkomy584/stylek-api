import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { currentRequest } from '../../common/http/request-context';

export type AuditEntry = {
  actorUserId?: string | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  businessId?: string | null;
  branchId?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
};

type Db = Prisma.TransactionClient | PrismaService;

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Writes one audit row. Pass the transaction client when the change itself is
   * transactional, so the log and the change commit or roll back together.
   */
  async log(db: Db, entry: AuditEntry): Promise<void> {
    // The caller's address is bound to the request; a call site never has to
    // remember to pass it, and none of the 43 of them had.
    const ctx = currentRequest();
    await db.auditLog.create({
      data: {
        actorUserId: entry.actorUserId ?? null,
        actorRole: entry.actorRole ?? null,
        action: entry.action,
        entityType: entry.entityType,
        entityId: entry.entityId ?? null,
        businessId: entry.businessId ?? null,
        branchId: entry.branchId ?? null,
        before: (entry.before ?? undefined) as Prisma.InputJsonValue | undefined,
        after: (entry.after ?? undefined) as Prisma.InputJsonValue | undefined,
        ip: entry.ip ?? ctx?.ip ?? null,
        userAgent: entry.userAgent ?? ctx?.userAgent ?? null,
        requestId: entry.requestId ?? ctx?.requestId ?? null,
      },
    });
  }

  async list(params: { branchId?: string; entityType?: string; limit: number; offset: number }) {
    // Sign-in records are written but not shown on the operations page: it has no
    // words for them yet. They stay queryable in the table and in the API filter.
    const where: Prisma.AuditLogWhereInput = { NOT: { action: { startsWith: 'auth.' } } };
    if (params.branchId) where.branchId = params.branchId;
    if (params.entityType) where.entityType = params.entityType;
    const [data, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: params.limit,
        skip: params.offset,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    // A booking that was removed leaves its audit rows behind. Mark them so the
    // panel can say the booking is gone instead of printing a bare uuid.
    const bookingIds = data.filter((row) => row.entityType === 'booking' && row.entityId).map((row) => row.entityId as string);
    const alive = bookingIds.length
      ? new Set((await this.prisma.booking.findMany({ where: { id: { in: bookingIds } }, select: { id: true } })).map((b) => b.id))
      : new Set<string>();
    // audit_logs uses a bigint primary key; JSON needs it as a string.
    return {
      data: data.map((row) => ({
        ...row,
        id: row.id.toString(),
        entityMissing: row.entityType === 'booking' && row.entityId ? !alive.has(row.entityId) : false,
      })),
      total,
    };
  }
}
