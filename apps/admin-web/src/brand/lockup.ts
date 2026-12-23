/**
 * The STYLEK lockup, as drawn: the comb, a gap of 0.55 of the word's cap, then
 * the wordmark. The mark is the comb that is on the launcher icon, in the QR
 * code on the printed card, and in the app header; this file is the same
 * drawing, so the panel cannot drift from the app.
 *
 * Where the numbers come from, so nobody has to guess later:
 * - The comb is apps/api/assets/brand/stylek-mark-gold.svg, the one asset the
 *   printed card uses. Its own box is 88 x 57.5 units.
 * - The wordmark is the word path of the lockup the panel has always used
 *   (the S was the old mark, a separate path, and it is gone). It is kept
 *   byte for byte: its ink runs from x 139.27 to x 746.61 with the cap at
 *   100.14 and the baseline at y 112.
 * - The mark is 0.95 of the cap high and its bottom sits on the baseline; the
 *   gap to the word is 0.55 of the cap. Both are the app header's numbers.
 *
 * Do not re-cut these paths from a font: the wordmark is a drawing, not a
 * setting, and re-setting it changes the letterforms.
 */

export const LOCKUP_VIEWBOX = '0 0 808.01 112.2';
export const LOCKUP_RATIO = 7.2015;
export const MARK_VIEWBOX = '4 38 88 57.5';
export const MARK_RATIO = 1.5304;

/** The comb, in the mark's own mirrored box (4 38 88 57.5). */
export const COMB_PATHS: { d: string; stroke?: string; strokeWidth?: string }[] = [
  { d: 'M 12 58 L 74 58 A 4 4 0 0 1 78 62 L 78 71 A 4 4 0 0 1 74 75 L 12 75 A 4 4 0 0 1 8 71 L 8 62 A 4 4 0 0 1 12 58 Z' },
  { d: 'M 14 38 L 25 38 A 2 2 0 0 1 27 40 L 27 56 A 2 2 0 0 1 25 58 L 14 58 A 2 2 0 0 1 12 56 L 12 40 A 2 2 0 0 1 14 38 Z' },
  { d: 'M 40 38 L 51 38 A 2 2 0 0 1 53 40 L 53 56 A 2 2 0 0 1 51 58 L 40 58 A 2 2 0 0 1 38 56 L 38 40 A 2 2 0 0 1 40 38 Z' },
  { d: 'M 66 38 L 77 38 A 2 2 0 0 1 79 40 L 79 56 A 2 2 0 0 1 77 58 L 66 58 A 2 2 0 0 1 64 56 L 64 40 A 2 2 0 0 1 66 38 Z' },
  { d: 'M 76 66.5 C 92 66.5 92 87 70 87', stroke: '#C89A52', strokeWidth: '17' },
];

/** Places the comb's box at the head of the lockup, on the baseline. */
export const COMB_TRANSFORM = 'translate(-6.6179 -46.0035) scale(1.654487)';
/** The comb is drawn facing one way and the brand uses it mirrored. */
export const COMB_MIRROR = 'translate(100,0) scale(-1,1)';

/** The wordmark's own path, moved clear of the mark by the cap gap. */
export const WORD_TRANSFORM = 'translate(61.402 0)';
export const WORD_PATH =
  'M216.73056711780455 12.0V31.543509272467915H190.19704358000143V112.14265335235379H165.803320327505V31.543509272467915H139.26979678970184V12.0ZM362.07607353720545 12.0 327.4113089152368 79.04707560627676V112.14265335235379H303.0175856627404V79.04707560627676L268.35282104077174 12.0H296.02757139740515L315.42842731751927 53.94008559201142L334.6866298852796 12.0ZM443.5128781021126 93.31241084165478H475.46722902935943V112.14265335235379H419.1191548496162V12.0H443.5128781021126ZM558.7585271748658 31.543509272467915V51.800285306704716H591.4261448638815V70.63052781740372H558.7585271748658V92.59914407988589H595.7057454344949V112.14265335235379H534.3648039223693V12.0H595.7057454344949V31.543509272467915ZM716.8001819537533 112.14265335235379 683.133990798261 67.9201141226819V112.14265335235379H658.7402675457646V12.0H683.133990798261V55.937232524964344L716.5148752490456 12.0H745.1881990721555L706.3864872319273 61.07275320970044L746.6147325956933 112.14265335235379Z';
