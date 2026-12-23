import {
  COMB_MIRROR,
  COMB_PATHS,
  COMB_TRANSFORM,
  LOCKUP_RATIO,
  LOCKUP_VIEWBOX,
  MARK_RATIO,
  MARK_VIEWBOX,
  WORD_PATH,
  WORD_TRANSFORM,
} from '../brand/lockup';

/**
 * The brand gold, the same value as --gold in styles.css. It is written here as
 * well because the mark keeps its gold in both modes: it is the one thing on
 * the panel that is never the ink colour, on cream and on charcoal alike.
 */
const GOLD = '#C89A52';

function Comb({ transform }: { transform?: string }) {
  return (
    <g transform={transform}>
      <g transform={COMB_MIRROR} fill={GOLD}>
        {COMB_PATHS.map((p, i) =>
          p.stroke ? (
            <path key={i} d={p.d} fill="none" stroke={p.stroke} strokeWidth={p.strokeWidth} strokeLinecap="round" />
          ) : (
            <path key={i} d={p.d} />
          ),
        )}
      </g>
    </g>
  );
}

/**
 * The lockup: comb, a gap of 0.55 of the cap, then the wordmark. The word takes
 * the ink colour of wherever it sits, so one component works on cream and on
 * charcoal; the comb stays gold in both.
 */
export function BrandLockup({ height = 34 }: { height?: number }) {
  return (
    <svg
      viewBox={LOCKUP_VIEWBOX}
      width={Math.round(height * LOCKUP_RATIO)}
      height={height}
      role="img"
      aria-label="STYLEK"
      style={{ display: 'block', maxWidth: '100%' }}
    >
      <Comb transform={COMB_TRANSFORM} />
      <g transform={WORD_TRANSFORM} fill="currentColor">
        <path d={WORD_PATH} />
      </g>
    </svg>
  );
}

/** The comb alone, for the sidebar and anywhere the mark sits beside a word. */
export function BrandMark({ height = 20 }: { height?: number }) {
  return (
    <svg
      viewBox={MARK_VIEWBOX}
      width={Math.round(height * MARK_RATIO)}
      height={height}
      aria-hidden="true"
      style={{ display: 'block', flex: 'none' }}
    >
      <Comb />
    </svg>
  );
}
