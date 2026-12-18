import { ACCOUNT_DELETE_REASONS } from './accounts.service';

/**
 * The app sends these codes and shows its own Arabic for each. Renaming one is a
 * breaking change for the app, so it has to break a test first.
 */
describe('account deletion reasons', () => {
  it('are exactly the codes the app was told about', () => {
    expect([...ACCOUNT_DELETE_REASONS]).toEqual([
      'not_using',
      'too_expensive',
      'missing_feature',
      'found_alternative',
      'nothing_nearby',
      'privacy',
      'other',
    ]);
  });

  it('are a closed set, so a typo is refused rather than stored as a new reason', () => {
    const typed = (value: string) => (ACCOUNT_DELETE_REASONS as readonly string[]).includes(value);
    expect(typed('not_using')).toBe(true);
    expect(typed('Not_Using')).toBe(false);
    expect(typed('bored')).toBe(false);
  });
});
