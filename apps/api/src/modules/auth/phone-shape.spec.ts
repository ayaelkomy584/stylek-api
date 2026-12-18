import { BadRequestException } from '@nestjs/common';
import { assertPhoneShape, normalisePhone } from './otp.service';

/**
 * A phone is the identity an account signs in with, so a number that cannot be
 * dialled is an account nobody can get back into. The app sends the digits
 * exactly as they were typed, and a nine-digit number was accepted silently,
 * which is how a real person ended up with an account keyed to a number that is
 * not his. These are the rules that stop that at the door.
 */
describe('phone shape', () => {
  it('normalises the ways a real person writes an Egyptian mobile', () => {
    expect(normalisePhone('+201024232045')).toBe('+201024232045');
    expect(normalisePhone('+20 102 423 2045')).toBe('+201024232045');
    expect(normalisePhone('01024232045')).toBe('+201024232045');
    expect(normalisePhone('00201024232045')).toBe('+201024232045');
    expect(normalisePhone('(010) 2423-2045')).toBe('+201024232045');
  });

  it('accepts a full Egyptian mobile number', () => {
    expect(assertPhoneShape('+201024232045')).toBe('+201024232045');
    expect(assertPhoneShape('+201000000002')).toBe('+201000000002');
  });

  it('refuses the nine-digit number that created an account nobody could sign into', () => {
    // This is exactly what reached the database: a number with no country code
    // and three digits missing, which normalised to +102423245.
    expect(() => assertPhoneShape(normalisePhone('102423245'))).toThrow(BadRequestException);
  });

  it('refuses other shapes that are not an Egyptian mobile', () => {
    expect(() => assertPhoneShape('+15551234567')).toThrow(BadRequestException);
    expect(() => assertPhoneShape('+201234')).toThrow(BadRequestException);
    expect(() => assertPhoneShape('+2010242320456')).toThrow(BadRequestException);
  });

  it('says what is wrong in a way the app can show', () => {
    try {
      assertPhoneShape('+102423245');
      fail('expected a refusal');
    } catch (error) {
      const body = (error as BadRequestException).getResponse() as { code: string; message: string };
      expect(body.code).toBe('PHONE_INVALID');
      // The app shows this same sentence, so it has to be the owner's line and not
      // an English one from the API.
      expect(body.message).toBe('الرقم مش مظبوط. اكتبه زي 01012345678.');
    }
  });
});
