import { memo, type ReactElement } from 'react';

/**
 * Generated bag print for a bean without a photo: a flat, poster-like pattern in four colours,
 * ported from the approved mockup (docs/design/screens.html, `art()`). Style and palette come
 * from a hash of `seed` (the bean id), so a bean always gets the same print.
 */

type Palette = readonly [string, string, string, string];
export const PALETTES: readonly Palette[] = [
  ['#f0a9c2', '#2340d9', '#ffd23f', '#ff6b2c'], // pink, ultramarine, yellow, orange (Geometry)
  ['#6b3fa0', '#f7a47c', '#f3d9c4', '#2a1446'], // violet, peach, cream, plum (Guji)
  ['#9bb08f', '#f2ead9', '#b2472f', '#2d3a2a'], // sage, cream, rust, forest (Southern Weather)
  ['#0f5c5a', '#e8c46a', '#f4ead8', '#0b2e2d'], // teal, gold, cream, deep teal (Gesha)
  ['#e7dfd0', '#3b3a7a', '#d98c5f', '#1d1c3a'], // paper, indigo, terracotta, ink (Decaf)
  ['#f4d35e', '#0d3b66', '#ee964b', '#f95738'], // mustard, navy, apricot, tomato
  ['#e9d8c4', '#8c2f39', '#f2a541', '#3a1f1d'], // oat, burgundy, marigold, cocoa
  ['#b8d8d8', '#4f6d7a', '#e56b6f', '#1f2d3a'], // seafoam, slate, coral, night
  ['#ffb4a2', '#264653', '#e9c46a', '#2a9d8f'], // blush, petrol, sand, jade
  ['#d4e09b', '#5c4d7d', '#f6f4d2', '#a44a3f'], // lime, dusk, chalk, brick
  ['#1f3b2d', '#e07a5f', '#f2cc8f', '#81b29a'], // bottle green, clay, butter, mint
];
export const STYLES = ['arch', 'sun', 'waves', 'stripes', 'dots'] as const;
type Style = (typeof STYLES)[number];

/** FNV-1a, 32-bit. */
function hash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function printFor(seed: string): { style: Style; palette: number } {
  const h = hash(seed);
  return { style: STYLES[h % STYLES.length], palette: Math.floor(h / STYLES.length) % PALETTES.length };
}

function shapes(style: Style, [a, c, d, e]: Palette): ReactElement[] {
  switch (style) {
    case 'arch':
      return [
        <path key="1" d="M-6 134V78a56 56 0 0 1 112 0v56z" fill={c} />,
        <path key="2" d="M8 134V80a42 42 0 0 1 84 0v54" fill="none" stroke={a} strokeWidth="1.2" opacity=".5" />,
        <circle key="3" cx="50" cy="60" r="17" fill={d} />,
        <rect key="4" y="112" width="100" height="22" fill={e} />,
        <circle key="5" cx="76" cy="26" r="4" fill="#15120f" />,
      ];
    case 'sun':
      return [
        ...[0, 1, 2, 3, 4, 5].map((i) => (
          <circle key={`r${i}`} cx="50" cy="86" r={58 - i * 9} fill={i % 2 ? a : c} opacity={1 - i * 0.08} />
        )),
        <circle key="core" cx="50" cy="86" r="12" fill={c} />,
        <rect key="ground" y="104" width="100" height="30" fill={e} />,
        <rect key="line" x="14" y="20" width="72" height="1.2" fill={d} />,
      ];
    case 'waves':
      return [
        ...[c, c, c, d, e].map((fill, i) => (
          <path key={`w${i}`} d={`M0 ${44 + i * 20} q25 -14 50 0 t50 0 V134 H0z`} fill={fill} opacity={i % 2 ? 0.85 : 1} />
        )),
        <circle key="moon" cx="72" cy="26" r="11" fill={d} />,
      ];
    case 'stripes':
      return [
        ...[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <rect key={`s${i}`} x={i * 16 - 4} y="0" width="8" height="134" fill={i % 2 ? c : e} opacity=".9" />
        )),
        <rect key="label" x="18" y="46" width="64" height="48" rx="2" fill={c} />,
        <circle key="dot" cx="50" cy="70" r="13" fill={d} />,
      ];
    case 'dots':
      return Array.from({ length: 30 }, (_, i) => (
        <circle key={i} cx={10 + (i % 5) * 20} cy={12 + Math.floor(i / 5) * 22} r={4 + ((i * 7) % 5)} fill={[c, d, e][i % 3]} />
      ));
  }
}

/** `name` is accepted for the cover contract but does not change the print (the id alone decides it). */
export const GeneratedPrint = memo(function GeneratedPrint({ seed }: { seed: string; name: string }) {
  const { style, palette } = printFor(seed);
  const pal = PALETTES[palette];
  return (
    <svg
      className="art"
      viewBox="0 0 100 134"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
      data-style={style}
      data-palette={palette}
    >
      <rect width="100" height="134" fill={pal[0]} />
      {shapes(style, pal)}
    </svg>
  );
});
