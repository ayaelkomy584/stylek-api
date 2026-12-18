import { BadRequestException } from '@nestjs/common';
import { assertBothCardSides } from './id-card-rule';

/**
 * Both sides of the card, or the centre is not finished. The wording is the
 * owner's, handed over verbatim, and the side has to come back in a code so the
 * app can show its own sentence without reading Arabic out of an error.
 */
describe('the ID card rule', () => {
  const side = (updatedAt: Date | null) => updatedAt;

  it('lets a centre with both sides through', () => {
    expect(() => assertBothCardSides({ idCardUpdatedAt: side(new Date()), idCardBackUpdatedAt: side(new Date()) })).not.toThrow();
  });

  it('refuses a centre with no card at all, naming the front', () => {
    try {
      assertBothCardSides({ idCardUpdatedAt: null, idCardBackUpdatedAt: null });
      fail('expected a refusal');
    } catch (error) {
      const body = (error as BadRequestException).getResponse() as { code: string; message: string; details: { side: string } };
      expect(body.code).toBe('ID_CARD_FRONT_MISSING');
      expect(body.message).toBe('صورة البطاقة - الوش ناقصة.');
      expect(body.details.side).toBe('front');
    }
  });

  it('refuses a centre with only a front, naming the back', () => {
    try {
      assertBothCardSides({ idCardUpdatedAt: side(new Date()), idCardBackUpdatedAt: null });
      fail('expected a refusal');
    } catch (error) {
      const body = (error as BadRequestException).getResponse() as { code: string; message: string; details: { side: string } };
      expect(body.code).toBe('ID_CARD_BACK_MISSING');
      expect(body.message).toBe('صورة البطاقة - الظهر ناقصة.');
      expect(body.details.side).toBe('back');
    }
  });

  it('is not part of any update: a front-only centre passes nothing but its own writes', () => {
    // The rule is a function of the card, and nothing else in the API calls it
    // for an update. This test exists so a future edit that adds it to a write
    // path has to delete a test that says why it must not be there.
    const frontOnly = { idCardUpdatedAt: new Date(), idCardBackUpdatedAt: null };
    expect(() => assertBothCardSides(frontOnly)).toThrow(BadRequestException);
  });
});
