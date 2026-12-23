/**
 * The brand drawing, and nothing else.
 *
 * The lockup is one file in the repo, assets/brand/stylek-lockup.svg, imported
 * here as text so the panel renders the same drawing the app ships. The ink is
 * swapped for currentColor at build time: the word and the S take the colour of
 * wherever they sit (espresso on cream, white on charcoal), while the comb keeps
 * the brand gold in both.
 *
 * If the lockup has to change, it changes in that file, once.
 */
import lockupRaw from '../../../../assets/brand/stylek-lockup.svg?raw';
import markRaw from '../../../../apps/api/assets/brand/stylek-mark-gold.svg?raw';

const INK = /#4B3024/gi;

/** The lockup with its ink left to CSS. */
export const LOCKUP_SVG = lockupRaw.replace(INK, 'currentColor');

/** The comb alone, for the sidebar. Same file the printed card draws. */
export const MARK_SVG = markRaw;

/** Width over height of the lockup's own box, for laying it out at a height. */
export const LOCKUP_RATIO = 933.21 / 112.2;

/** Width over height of the comb's box. */
export const MARK_RATIO = 88 / 57.5;
