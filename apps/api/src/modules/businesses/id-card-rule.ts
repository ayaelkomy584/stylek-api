import { BadRequestException } from '@nestjs/common';

/**
 * A centre is not finished without both sides of its ID card. The app refuses to
 * finish one, and the server has to agree or the app is the only thing enforcing
 * it.
 *
 * This is deliberately not applied to any update: a centre created before the
 * rule has only a front, and it must still be able to change its hours, services
 * and staff without being blocked by a photo it never knew it needed. The rule
 * sits on the two moments a centre is finished, submission for review and
 * platform approval, which are also the only two doors to being visible at all.
 */
export type CardSides = { idCardUpdatedAt: Date | null; idCardBackUpdatedAt: Date | null };

export const assertBothCardSides = (row: CardSides): void => {
  const front = row.idCardUpdatedAt != null;
  const back = row.idCardBackUpdatedAt != null;
  if (front && back) return;
  const side = front ? 'back' : 'front';
  throw new BadRequestException({
    code: side === 'front' ? 'ID_CARD_FRONT_MISSING' : 'ID_CARD_BACK_MISSING',
    // The owner's lines, handed over verbatim. The side also travels in details,
    // so a client can show its own sentence later without parsing Arabic.
    message: side === 'front' ? 'صورة البطاقة - الوش ناقصة.' : 'صورة البطاقة - الظهر ناقصة.',
    details: { side },
  });
};
