import { memo, type ReactElement } from 'react';
import type { GuideDrink } from '../../guide/drinkGuide';

/**
 * A flat, poster-like illustration of a guide drink seen from above (same spirit as the generated bag
 * prints), for the round hero on a guide entry. Deliberately an illustration, not a stand-in photo.
 * The drawing is chosen from the drink's name and whether it has milk, so it never changes.
 */

const TABLE = '#4a2f1f';
const GRAIN = '#3d2618';
const CHINA = '#efe8dc';
const CHINA_EDGE = '#d9cfc1';
const CREMA = '#b8733a';
const CREMA_DARK = '#7a3f18';
const MILK = '#f2e4cf';
const BLACK = '#3a1d0e';

type Kind = 'shot' | 'milk' | 'long' | 'glass' | 'affogato' | 'mocha' | 'spiced' | 'lemon';

function kindOf(d: GuideDrink): Kind {
  const n = d.name;
  if (n.includes('tonic') || n.startsWith('iced')) return 'glass';
  if (n === 'affogato') return 'affogato';
  if (n === 'mocha') return 'mocha';
  if (n === 'dirty chai') return 'spiced';
  if (n === 'espresso romano') return 'lemon';
  if (['americano', 'long black', 'red eye', 'lungo'].includes(n)) return 'long';
  return d.hasMilk ? 'milk' : 'shot';
}

/** Latte-art heart, centred on (50, 50). */
const heart = (fill: string) => (
  <path d="M50 44c-5-6-14-3-14 3 0 6 8 10 14 16 6-6 14-10 14-16 0-6-9-9-14-3z" fill={fill} />
);

function cup(r: number, liquid: ReactElement[]): ReactElement[] {
  return [
    <ellipse key="shadow" cx="53" cy="54" rx="37" ry="36" fill="#000" opacity=".28" />,
    <circle key="saucer" cx="50" cy="50" r="36" fill={CHINA} />,
    <circle key="saucer-ring" cx="50" cy="50" r="31" fill="none" stroke={CHINA_EDGE} strokeWidth="1" />,
    <rect key="handle" x={50 + r - 1} y="45" width="13" height="10" rx="5" fill={CHINA} stroke={CHINA_EDGE} strokeWidth="1" />,
    <circle key="cup" cx="50" cy="50" r={r} fill="#f7f2ea" stroke={CHINA_EDGE} strokeWidth="1" />,
    ...liquid,
  ];
}

function drawing(kind: Kind, milkHeavy: boolean): ReactElement[] {
  switch (kind) {
    case 'milk':
      return cup(26, [
        <circle key="l" cx="50" cy="50" r="22" fill={CREMA} />,
        <circle key="l2" cx="50" cy="50" r="22" fill="none" stroke={CREMA_DARK} strokeWidth="2.5" opacity=".55" />,
        ...(milkHeavy ? [<circle key="foam" cx="50" cy="52" r="13" fill={MILK} opacity=".35" />] : []),
        <g key="art">{heart(MILK)}</g>,
        <path key="tail" d="M50 63v7" stroke={MILK} strokeWidth="2.4" strokeLinecap="round" />,
      ]);
    case 'mocha':
      return cup(26, [
        <circle key="l" cx="50" cy="50" r="22" fill="#5b2f1a" />,
        <path key="swirl" d="M38 50a12 12 0 1 1 12 12a8 8 0 1 1 -8 -8a4 4 0 1 1 4 4" fill="none" stroke={MILK} strokeWidth="2.2" strokeLinecap="round" />,
      ]);
    case 'spiced':
      return cup(26, [
        <circle key="l" cx="50" cy="50" r="22" fill="#c08a5a" />,
        <g key="art">{heart('#f0dcc0')}</g>,
        ...[[40, 40], [58, 38], [62, 56], [44, 62], [52, 47], [36, 54], [56, 64]].map(([x, y], i) => (
          <circle key={`dust${i}`} cx={x} cy={y} r="1.3" fill="#7a3a17" opacity=".8" />
        )),
      ]);
    case 'long':
      return cup(26, [
        <circle key="l" cx="50" cy="50" r="22" fill={BLACK} />,
        <circle key="crema" cx="47" cy="48" r="11" fill={CREMA} opacity=".55" />,
        <path key="glint" d="M38 41a16 16 0 0 1 12-6" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".35" fill="none" />,
      ]);
    case 'lemon':
      return [
        ...cup(18, [
          <circle key="l" cx="50" cy="50" r="15" fill={CREMA} />,
          <circle key="l2" cx="50" cy="50" r="15" fill="none" stroke={CREMA_DARK} strokeWidth="2" opacity=".6" />,
        ]),
        <path key="peel" d="M24 70c6 6 16 8 24 4" stroke="#f2c230" strokeWidth="4" strokeLinecap="round" fill="none" />,
        <path key="peel2" d="M24 70c6 6 16 8 24 4" stroke="#fff3b0" strokeWidth="1.2" strokeLinecap="round" fill="none" opacity=".7" />,
      ];
    case 'glass':
      return [
        <ellipse key="shadow" cx="53" cy="54" rx="30" ry="29" fill="#000" opacity=".28" />,
        <circle key="glass" cx="50" cy="50" r="28" fill="#d7e2e0" opacity=".3" />,
        <circle key="rim" cx="50" cy="50" r="28" fill="none" stroke="#eef4f3" strokeWidth="1.4" opacity=".7" />,
        <circle key="l" cx="50" cy="50" r="24" fill={milkHeavy ? '#c9a27e' : '#5a3320'} opacity=".9" />,
        ...[[40, 40, 8], [56, 38, 22], [60, 54, 40], [44, 58, 64], [50, 48, 12]].map(([x, y, a], i) => (
          <rect key={`ice${i}`} x={x - 5} y={y - 5} width="10" height="10" rx="2.5" fill="#fff" opacity=".42" transform={`rotate(${a} ${x} ${y})`} />
        )),
        <circle key="bubble1" cx="36" cy="52" r="1.2" fill="#fff" opacity=".6" />,
        <circle key="bubble2" cx="63" cy="44" r="1" fill="#fff" opacity=".6" />,
      ];
    case 'affogato':
      return [
        <ellipse key="shadow" cx="53" cy="54" rx="31" ry="30" fill="#000" opacity=".28" />,
        <circle key="bowl" cx="50" cy="50" r="29" fill="#d7e2e0" opacity=".3" />,
        <circle key="rim" cx="50" cy="50" r="29" fill="none" stroke="#eef4f3" strokeWidth="1.4" opacity=".7" />,
        <circle key="pool" cx="50" cy="50" r="24" fill={CREMA_DARK} />,
        <circle key="scoop" cx="49" cy="49" r="15" fill="#f4ead8" />,
        <path key="pour" d="M36 50c6 7 20 9 27-1" stroke="#6b3412" strokeWidth="4.5" strokeLinecap="round" fill="none" opacity=".85" />,
      ];
    case 'shot':
    default:
      return cup(20, [
        <circle key="l" cx="50" cy="50" r="17" fill={CREMA} />,
        <circle key="l2" cx="50" cy="50" r="17" fill="none" stroke={CREMA_DARK} strokeWidth="2.4" opacity=".6" />,
        <ellipse key="hi" cx="46" cy="46" rx="7" ry="5" fill="#e0a466" opacity=".6" />,
        <path key="tiger" d="M41 55c5-3 12-4 18-1" stroke={CREMA_DARK} strokeWidth="1.2" fill="none" opacity=".5" />,
      ]);
  }
}

export const GuideArt = memo(function GuideArt({ drink }: { drink: GuideDrink }) {
  const kind = kindOf(drink);
  const milkHeavy = ['latte', 'iced latte', 'café con leche', 'breve', 'spanish latte', 'flat white', 'cappuccino'].includes(drink.name);
  return (
    <svg className="art" viewBox="0 0 100 100" aria-hidden="true" data-kind={kind}>
      <rect width="100" height="100" fill={TABLE} />
      {[14, 31, 49, 68, 86].map((y, i) => (
        <path key={y} d={`M0 ${y} C30 ${y + 3} 70 ${y - 4} 100 ${y + (i % 2 ? 2 : -1)}`} stroke={GRAIN} strokeWidth="1.6" fill="none" />
      ))}
      {/* drawn at saucer size 36 of 50, then enlarged so the cup fills the round as in the mockup */}
      <g transform="translate(50 50) scale(1.22) translate(-50 -50)">{drawing(kind, milkHeavy)}</g>
    </svg>
  );
});
