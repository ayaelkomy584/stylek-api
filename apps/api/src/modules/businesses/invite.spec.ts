import { awardsOwed, makeInviteCode, INVITE_ALPHABET } from './invite.service';

/**
 * The arithmetic that decides a free month. He settled it as a running count with
 * carry-over and no cap, so the only questions are how many months a count has
 * earned and whether a second crossing stands on its own.
 */
describe('months earned by a running count', () => {
  it('owes nothing below the threshold', () => {
    expect(awardsOwed(29, 0, 30)).toBe(0);
  });

  it('owes one month at exactly thirty, and one at a time after that', () => {
    expect(awardsOwed(30, 0, 30)).toBe(1);
    expect(awardsOwed(59, 0, 30)).toBe(1);
    expect(awardsOwed(60, 0, 30)).toBe(2);
    expect(awardsOwed(90, 0, 30)).toBe(3);
  });

  it('counts what was already granted, so a retry grants nothing', () => {
    expect(awardsOwed(30, 1, 30)).toBe(0);
    expect(awardsOwed(60, 1, 30)).toBe(1);
    expect(awardsOwed(60, 2, 30)).toBe(0);
  });

  it('never goes negative when the count falls after a correction', () => {
    // A no-show revoked a credit: 29 counted, one month already given. The month is
    // not taken back here; it is flagged elsewhere.
    expect(awardsOwed(29, 1, 30)).toBe(0);
    expect(awardsOwed(0, 3, 30)).toBe(0);
  });

  it('treats a nonsense threshold as nothing owed rather than a divide by zero', () => {
    expect(awardsOwed(100, 0, 0)).toBe(0);
  });
});

describe('the code a customer types', () => {
  it('is six characters from an alphabet with no O, 0, I or 1', () => {
    const code = makeInviteCode((max) => max - 1);
    expect(code).toHaveLength(6);
    for (const letter of code) expect(INVITE_ALPHABET).toContain(letter);
    expect(code).not.toMatch(/[O0I1]/);
  });

  it('uses the whole alphabet rather than a fixed prefix', () => {
    const first = makeInviteCode(() => 0);
    const last = makeInviteCode((max) => max - 1);
    expect(first).not.toBe(last);
  });
});
