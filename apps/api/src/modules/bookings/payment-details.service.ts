import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentChannel, Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AccessService } from '../rbac/access.service';
import type { Access } from '../../common/types/access.types';
import { DEPOSIT_NOTICE_AR } from './deposit';
import { publiclyVisibleBusinessWhere } from '../../common/subscription-gate';

export type PaymentDetailInput = {
  channel: PaymentChannel;
  label: string;
  accountValue: string;
  holderName?: string | null;
  instructions?: string | null;
  isActive?: boolean;
  sortOrder?: number;
};

/** The branch's own receiving details. Display only: nothing here can move money. */
@Injectable()
export class PaymentDetailsService {
  constructor(private readonly prisma: PrismaService, private readonly access: AccessService) {}

  async listPublic(branchId: string) {
    const branch = await this.prisma.branch.findFirst({
      where: { id: branchId, status: 'active', deletedAt: null, business: publiclyVisibleBusinessWhere() },
      select: { id: true, nameAr: true, phone: true },
    });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'This branch is not available' });
    const channels = await this.prisma.branchPaymentDetail.findMany({
      where: { branchId, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
      select: { id: true, channel: true, label: true, accountValue: true, holderName: true, instructions: true },
    });
    return { branchId, branchName: branch.nameAr, phone: branch.phone, notice: DEPOSIT_NOTICE_AR, channels };
  }

  async listForBranch(access: Access, branchId: string) {
    await this.assertBranch(access, branchId);
    return this.prisma.branchPaymentDetail.findMany({
      where: { branchId },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async create(access: Access, branchId: string, input: PaymentDetailInput) {
    const branch = await this.assertBranch(access, branchId);
    return this.prisma.branchPaymentDetail.create({
      data: {
        branchId,
        channel: input.channel,
        label: input.label,
        accountValue: input.accountValue,
        holderName: input.holderName ?? null,
        instructions: input.instructions ?? null,
        isActive: input.isActive ?? true,
        sortOrder: input.sortOrder ?? 0,
      },
    });
  }

  async update(access: Access, id: string, input: Partial<PaymentDetailInput>) {
    const existing = await this.prisma.branchPaymentDetail.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException({ code: 'PAYMENT_DETAIL_NOT_FOUND', message: 'Unknown receiving detail' });
    await this.assertBranch(access, existing.branchId);
    return this.prisma.branchPaymentDetail.update({
      where: { id },
      data: {
        channel: input.channel ?? undefined,
        label: input.label ?? undefined,
        accountValue: input.accountValue ?? undefined,
        holderName: input.holderName === undefined ? undefined : input.holderName,
        instructions: input.instructions === undefined ? undefined : input.instructions,
        isActive: input.isActive ?? undefined,
        sortOrder: input.sortOrder ?? undefined,
      },
    });
  }

  async remove(access: Access, id: string) {
    const existing = await this.prisma.branchPaymentDetail.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException({ code: 'PAYMENT_DETAIL_NOT_FOUND', message: 'Unknown receiving detail' });
    await this.assertBranch(access, existing.branchId);
    // The same rule as setting a deposit, from the other side: removing the last
    // active channel while a service still carries a deposit leaves customers
    // asked for money with nowhere to send it.
    if (existing.isActive) {
      const others = await this.prisma.branchPaymentDetail.count({
        where: { branchId: existing.branchId, isActive: true, id: { not: id } },
      });
      const deposits = await this.prisma.service.count({
        where: { branchId: existing.branchId, isActive: true, depositType: { not: 'none' }, depositValue: { gt: 0 } },
      });
      if (others === 0 && deposits > 0) {
        throw new BadRequestException({
          code: 'DEPOSIT_DETAILS_REQUIRED',
          message: 'ضيف بيانات استلام العربون الأول قبل ما تحدد عربون.',
          details: { branchId: existing.branchId },
        });
      }
    }
    await this.prisma.branchPaymentDetail.delete({ where: { id } });
    return { id, deleted: true };
  }

  /** WhatsApp and phone links so the customer and the shop settle the deposit between them. */
  buildContact(branch: { nameAr: string; phone: string }, reference: string, amount: number | null) {
    const digits = branch.phone.replace(/[^\d]/g, '');
    const message = amount
      ? `مرحباً ${branch.nameAr}، عايز أأكد حجز رقم ${reference} وأرسل العربون ${amount} جنيه.`
      : `مرحباً ${branch.nameAr}، عايز أأكد حجز رقم ${reference}.`;
    return {
      whatsappUrl: `https://wa.me/${digits}?text=${encodeURIComponent(message)}`,
      callUrl: `tel:+${digits}`,
    };
  }

  private async assertBranch(access: Access, branchId: string) {
    const branch = await this.prisma.branch.findUnique({ where: { id: branchId } });
    if (!branch) throw new NotFoundException({ code: 'BRANCH_NOT_FOUND', message: 'Unknown branch' });
    this.access.assertBranch(access, branch);
    return branch;
  }
}
