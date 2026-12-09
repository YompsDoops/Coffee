import type { Bean, Drink, ID, Roaster } from '../db/schema';

export type SliderAvg = { acidity: number | null; sweetness: number | null; body: number | null; bitterness: number | null };
export type Group = { key: string; avg: number; n: number };
type Attr = 'origin' | 'process' | 'roastLevel' | 'roaster' | 'drinkType';
export interface Profile {
  ratedCount: number;
  enough: boolean;
  favourite: SliderAvg;
  overall: SliderAvg;
  topTags: { tag: string; count: number }[];
  byAttribute: Record<Attr, Group[]>;
  bagVsYou: { beanId: ID; beanName: string; roasterNotes: string; myTags: string[] }[];
  headline: string | null;
}

const MIN_GROUP = 3;
const MIN_DELTA = 0.3;
const EPSILON = 1e-9; // guards float error, e.g. 4 - 3.7 = 0.2999999999999998
const SLIDERS = ['acidity', 'sweetness', 'body', 'bitterness'] as const;

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function sliderAvg(drinks: Drink[]): SliderAvg {
  const out = { acidity: null, sweetness: null, body: null, bitterness: null } as SliderAvg;
  for (const k of SLIDERS) {
    const vals = drinks.map((d) => d.sliders[k]).filter((v): v is number => typeof v === 'number');
    out[k] = vals.length ? mean(vals) : null;
  }
  return out;
}

function countTags(drinks: Drink[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const d of drinks) for (const t of d.flavourTags) counts.set(t, (counts.get(t) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : a.tag > b.tag ? 1 : 0));
}

export function computeProfile(input: { drinks: Drink[]; beans: Bean[]; roasters: Roaster[] }): Profile {
  const drinks = input.drinks.filter((d) => d.deletedAt == null);
  const beans = input.beans.filter((b) => b.deletedAt == null);
  const beanById = new Map(beans.map((b) => [b.id, b]));
  const roasterById = new Map(input.roasters.filter((r) => r.deletedAt == null).map((r) => [r.id, r.name]));

  const ratedCount = drinks.length;
  const enough = ratedCount >= 5;
  const overallRating = mean(drinks.map((d) => d.rating));
  const favs = drinks.filter((d) => d.rating >= 4);

  const keyOf = (d: Drink, attr: Attr): string | null => {
    if (attr === 'drinkType') return d.drinkType || null;
    const b = d.beanId ? beanById.get(d.beanId) : undefined;
    if (!b) return null;
    if (attr === 'origin') return b.origin.trim() || null;
    if (attr === 'roaster') return roasterById.get(b.roasterId) ?? null;
    const v = b[attr];
    return v && v !== 'unknown' ? v : null;
  };

  const byAttribute = {} as Record<Attr, Group[]>;
  for (const attr of ['origin', 'process', 'roastLevel', 'roaster', 'drinkType'] as const) {
    const m = new Map<string, number[]>();
    for (const d of drinks) {
      const k = keyOf(d, attr);
      if (k) m.set(k, [...(m.get(k) ?? []), d.rating]);
    }
    byAttribute[attr] = [...m]
      .map(([key, rs]) => ({ key, avg: mean(rs), n: rs.length }))
      .filter((g) => g.n >= MIN_GROUP)
      .sort((a, b) => b.avg - a.avg || b.n - a.n || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  }

  const bagVsYou: Profile['bagVsYou'] = [];
  for (const b of beans) {
    const notes = b.roasterNotes.trim();
    if (!notes) continue;
    const tags = countTags(drinks.filter((d) => d.beanId === b.id)).slice(0, 5).map((t) => t.tag);
    if (tags.length) bagVsYou.push({ beanId: b.id, beanName: b.name, roasterNotes: b.roasterNotes, myTags: tags });
  }

  let headline: string | null = null;
  if (enough) {
    const top = (attr: Attr) => {
      const g = byAttribute[attr][0];
      return g && g.avg - overallRating >= MIN_DELTA - EPSILON ? g.key : null;
    };
    const roast = top('roastLevel');
    const process = top('process');
    const type = top('drinkType');
    const parts = [roast && `${roast} roast`, process].filter((x): x is string => !!x);
    if (parts.length) {
      headline = `You rate ${parts.join(', ')} coffees highest${type ? ` — especially as ${type}` : ''}.`;
    } else if (type) {
      headline = `You enjoy coffee most as ${type}.`;
    }
  }

  return {
    ratedCount, enough,
    favourite: sliderAvg(favs),
    overall: sliderAvg(drinks),
    topTags: countTags(favs).slice(0, 5),
    byAttribute, bagVsYou, headline,
  };
}

export type Period = '3m' | '6m' | '1y' | 'all';
const PERIOD_MONTHS = { '3m': 3, '6m': 6, '1y': 12 } as const;

/** Earliest timestamp (ms) included in the period; callers keep drinks with at >= this. */
export function periodStart(p: Period, now: number): number {
  if (p === 'all') return -Infinity;
  const d = new Date(now);
  d.setMonth(d.getMonth() - PERIOD_MONTHS[p]);
  return d.getTime();
}
