import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import QRCode from 'qrcode';
import { PrismaService } from '../../common/prisma/prisma.service';
import { publiclyVisibleBusinessWhere } from '../../common/subscription-gate';

export const QR_SIZE_DEFAULT = 1024;
export const QR_SIZE_MIN = 256;
export const QR_SIZE_MAX = 2048;
/** A branch cannot hand out more than this many tickets in one day. */
export const TICKETS_PER_DAY_MAX = 500;

@Injectable()
export class PublicPageService {
  constructor(private readonly prisma: PrismaService) {}

  /** The address a printed code points at. The path never changes, only the host. */
  pageUrl(branchId: string): string {
    const base = (process.env.PUBLIC_BASE_URL ?? 'https://stylek-api.onrender.com').replace(/\/+$/, '');
    return `${base}/b/${branchId}`;
  }

  /**
   * The code itself: pure black on white, a four-module quiet margin, nothing
   * drawn inside it. A logo is what makes a counter code fail to scan.
   */
  async qrPng(branchId: string, size?: number): Promise<{ buffer: Buffer; url: string; size: number }> {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, deletedAt: null },
      select: { id: true },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    const pixels = Math.min(QR_SIZE_MAX, Math.max(QR_SIZE_MIN, Math.round(size ?? QR_SIZE_DEFAULT)));
    const url = this.pageUrl(branchId);
    const buffer = await QRCode.toBuffer(url, {
      type: 'png',
      width: pixels,
      margin: 4,
      errorCorrectionLevel: 'M',
      color: { dark: '#000000ff', light: '#ffffffff' },
    });
    return { buffer, url, size: pixels };
  }

  /**
   * A ticket for someone standing in the shop, with no account and no booking:
   * the name they typed is the whole identity. Same daily numbering as the
   * counter, so the two never collide.
   */
  async takeTicket(branchId: string, dto: { name: string; serviceId?: string }) {
    const name = (dto.name ?? '').trim();
    if (name.length < 2) {
      throw new BadRequestException({ code: 'NAME_REQUIRED', message: 'Type the name the shop should call' });
    }
    if (name.length > 80) {
      throw new BadRequestException({ code: 'NAME_TOO_LONG', message: 'The name is longer than 80 characters' });
    }

    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, deletedAt: null, business: publiclyVisibleBusinessWhere() },
      select: { id: true, businessId: true, nameAr: true },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not available' });

    if (dto.serviceId) {
      const service = await this.prisma.service.findFirst({
        where: { id: dto.serviceId, branchId, isActive: true, deletedAt: null },
        select: { id: true },
      });
      if (!service) throw new NotFoundException({ code: 'SERVICE_NOT_FOUND', message: 'This service is not offered here' });
    }

    const serviceDate = new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
    return this.prisma.$transaction(async (tx) => {
      // Serialise on the branch so two phones scanning at once cannot take the
      // same ticket number.
      await tx.$queryRaw`SELECT id FROM branches WHERE id = ${branchId}::uuid FOR UPDATE`;
      const last = await tx.queueEntry.findFirst({
        where: { branchId, serviceDate },
        orderBy: { ticketNumber: 'desc' },
        select: { ticketNumber: true },
      });
      const ticketNumber = (last?.ticketNumber ?? 0) + 1;
      if (ticketNumber > TICKETS_PER_DAY_MAX) {
        throw new BadRequestException({ code: 'QUEUE_CLOSED', message: 'This queue is full for today' });
      }
      const entry = await tx.queueEntry.create({
        data: {
          businessId: branch.businessId,
          branchId,
          visitorName: name,
          serviceId: dto.serviceId ?? null,
          ticketNumber,
          serviceDate,
          status: 'waiting',
        },
        select: { id: true, ticketNumber: true, joinedAt: true },
      });
      const ahead = await tx.queueEntry.count({
        where: { branchId, serviceDate, status: 'waiting', ticketNumber: { lt: ticketNumber } },
      });
      return {
        id: entry.id,
        ticketNumber: entry.ticketNumber,
        ahead,
        serviceDate: serviceDate.toISOString().slice(0, 10),
        branchName: branch.nameAr,
      };
    });
  }
}
