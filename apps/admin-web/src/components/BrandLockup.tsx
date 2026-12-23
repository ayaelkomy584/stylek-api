import { LOCKUP_RATIO, LOCKUP_SVG, MARK_RATIO, MARK_SVG } from '../brand/lockup';

/**
 * The lockup: comb, gap, S, gap, wordmark. The drawing is the repo's one file
 * (assets/brand/stylek-lockup.svg); this only sets the height and lets the ink
 * follow the text colour around it, so the same component is right on the cream
 * card and on the charcoal night surface.
 */
export function BrandLockup({ height = 34 }: { height?: number }) {
  return (
    <div
      className="lockup"
      role="img"
      aria-label="STYLEK"
      style={{ height, width: Math.round(height * LOCKUP_RATIO) }}
      dangerouslySetInnerHTML={{ __html: LOCKUP_SVG }}
    />
  );
}

/** The comb alone, beside ستايلك in the sidebar. */
export function BrandMark({ height = 20 }: { height?: number }) {
  return (
    <div
      className="mark"
      aria-hidden="true"
      style={{ height, width: Math.round(height * MARK_RATIO), flex: 'none' }}
      dangerouslySetInnerHTML={{ __html: MARK_SVG }}
    />
  );
}
