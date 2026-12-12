import type { BookingStatus, DepositStatus, Prisma } from '@prisma/client';

/**
 * Plain Arabic notice shown on the booking screen and in the admin. The app is
 * not a party to the deposit: it never takes, holds, verifies or refunds money.
 */
export const DEPOSIT_NOTICE_AR =
  'العربون بيتدفع للمحل مباشرة على بيانات التحصيل اللي فوق. ستايلك مش طرف في العملية، ' +
  'ومش بيستلم ولا يحتفظ ولا يرد أي مبالغ، ومش بيقدر يتأكد إن التحويل وصل. ' +
  'التأكيد بيتم بينك وبين المحل، ولو حصل خلاف على العربون فهو بينك وبين المحل.';

/** Allowed deposit transitions. Anything else is refused with 409 INVALID_DEPOSIT_STEP. */
export const DEPOSIT_TRANSITIONS: Record<DepositStatus, DepositStatus[]> = {
  not_required: [],
  awaiting_transfer: ['transfer_claimed', 'received', 'not_received'],
  transfer_claimed: ['received', 'not_received'],
  received: [],
  not_received: [],
};

export const canMoveDeposit = (from: DepositStatus, to: DepositStatus): boolean =>
  DEPOSIT_TRANSITIONS[from].includes(to);

/** Deposit for a service: none, a fixed amount, or a percentage of the price. */
export function depositFor(
  service: { depositType: string; depositValue: Prisma.Decimal | null; priceEgp: Prisma.Decimal | null },
): number | null {
  const value = service.depositValue == null ? null : Number(service.depositValue);
  if (value == null || value <= 0 || service.depositType === 'none') return null;
  if (service.depositType === 'fixed') return Number(value.toFixed(2));
  const price = service.priceEgp == null ? null : Number(service.priceEgp);
  if (!price || price <= 0) return null;
  return Number(((price * value) / 100).toFixed(2));
}

/** A deposit-pending booking is not confirmed until the branch says the money arrived. */
export const statusForDeposit = (amount: number | null): BookingStatus =>
  amount == null ? 'pending' : 'deposit_pending';
