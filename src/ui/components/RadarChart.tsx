import { useId } from 'react';
import type { SliderAvg } from '../../profile/profile';

export interface RadarSeries {
  label: string;
  values: SliderAvg;
  /** primary: gradient wedges, cream outline, coloured dots (approved style E). muted: dashed cream outline. */
  tone: 'primary' | 'muted';
}

/** Axes clockwise from the top, each with its taste colour token. */
export const TASTE_AXES = [
  { key: 'acidity', label: 'Acidity', colour: 'var(--taste-acidity)' },
  { key: 'sweetness', label: 'Sweetness', colour: 'var(--taste-sweetness)' },
  { key: 'body', label: 'Body', colour: 'var(--taste-body)' },
  { key: 'bitterness', label: 'Bitterness', colour: 'var(--taste-bitterness)' },
] as const;

const C = 62; // centre of the 124 × 124 drawing (as in the mockup)
const R = 50; // outer ring radius
const f = (n: number) => n.toFixed(1);
const angle = (i: number) => -Math.PI / 2 + (i * Math.PI) / 2;
const at = (i: number, r: number) => ({ x: C + Math.cos(angle(i)) * r, y: C + Math.sin(angle(i)) * r });
const ring = (k: number) => TASTE_AXES.map((_, i) => { const p = at(i, R * k); return `${f(p.x)},${f(p.y)}`; }).join(' ');
const shown = (v: number | null) => (v === null ? '–' : String(Math.round(v * 10) / 10));

/**
 * The four-axis taste shape. Values are 0–10; a null axis is drawn at 0 (and gets no dot).
 * Accessible as an image with a title, plus a visually hidden table of the numbers.
 */
export function RadarChart({ series, size = 176 }: { series: RadarSeries[]; size?: number }) {
  const uid = useId().replace(/:/g, '');
  const titleId = `${uid}-title`;
  const edge = TASTE_AXES.map((_, i) => at(i, R));
  const title = `Taste shape: ${series
    .map((s) => `${s.label}, ${TASTE_AXES.map((a) => `${a.label.toLowerCase()} ${shown(s.values[a.key])}`).join(', ')}`)
    .join('; ')}`;

  return (
    <div className="radar" style={{ width: size }}>
      <svg width={size} height={size} viewBox="0 0 124 124" role="img" aria-labelledby={titleId}>
        <title id={titleId}>{title}</title>
        <defs>
          {TASTE_AXES.map((a, i) => {
            const p = edge[i];
            const q = edge[(i + 1) % 4];
            return (
              <linearGradient key={a.key} id={`${uid}-g${i}`} gradientUnits="userSpaceOnUse" x1={f(p.x)} y1={f(p.y)} x2={f(q.x)} y2={f(q.y)}>
                <stop offset="0" style={{ stopColor: a.colour }} />
                <stop offset="1" style={{ stopColor: TASTE_AXES[(i + 1) % 4].colour }} />
              </linearGradient>
            );
          })}
        </defs>
        {TASTE_AXES.map((a, i) => {
          const p = edge[i];
          const q = edge[(i + 1) % 4];
          return <polygon key={a.key} points={`${C},${C} ${f(p.x)},${f(p.y)} ${f(q.x)},${f(q.y)}`} fill={`url(#${uid}-g${i})`} fillOpacity=".14" />;
        })}
        <polygon points={ring(0.5)} fill="none" stroke="#ffffff22" />
        <polygon points={ring(1)} fill="none" stroke="#ffffff33" />
        {series.map((s) => <Shape key={s.label} s={s} uid={uid} />)}
      </svg>
      <table className="sr-only">
        <caption>Taste values out of 10</caption>
        <thead>
          <tr>
            <th scope="col">Taste</th>
            {series.map((s) => <th key={s.label} scope="col">{s.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {TASTE_AXES.map((a) => (
            <tr key={a.key}>
              <th scope="row">{a.label}</th>
              {series.map((s) => <td key={s.label}>{shown(s.values[a.key])}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Shape({ s, uid }: { s: RadarSeries; uid: string }) {
  const pts = TASTE_AXES.map((a, i) => ({ ...at(i, (Math.max(0, Math.min(10, s.values[a.key] ?? 0)) / 10) * R), set: s.values[a.key] !== null }));
  const outline = pts.map((p) => `${f(p.x)},${f(p.y)}`).join(' ');
  if (s.tone === 'muted') {
    return (
      <polygon
        data-part="outline" points={outline} fill="none" stroke="#f3eee6" strokeOpacity=".55" strokeWidth="1.5"
        strokeDasharray="4 4" strokeLinejoin="round"
      />
    );
  }
  return (
    <g>
      {pts.map((p, i) => {
        const q = pts[(i + 1) % 4];
        return (
          <polygon
            key={i} data-part="wedge" points={`${C},${C} ${f(p.x)},${f(p.y)} ${f(q.x)},${f(q.y)}`}
            fill={`url(#${uid}-g${i})`} fillOpacity=".9"
          />
        );
      })}
      <polygon
        data-part="outline" points={outline} fill="none" stroke="#fffaf3" strokeWidth="1.5" strokeLinejoin="round"
        strokeOpacity=".9"
      />
      {pts.map((p, i) => p.set && (
        <circle
          key={i} data-part="dot" cx={f(p.x)} cy={f(p.y)} r="5" style={{ fill: TASTE_AXES[i].colour }}
          stroke="#110f0e" strokeWidth="2"
        />
      ))}
    </g>
  );
}
