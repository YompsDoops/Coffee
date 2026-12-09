import type { CSSProperties } from 'react';
import type { Profile as ProfileData } from '../../profile/profile';
import { familyColour, FlavourTag } from '../components/FlavourTag';
import { RadarChart } from '../components/RadarChart';
import { capitalise, drinks as drinkCount, oneDp } from '../text';

const HEADLINE = /^(You rate )(.+?)( coffees highest.*)$/s;

/** "You rate X coffees highest…" with X in orange italic; any other headline stays plain. */
export function Headline({ text }: { text: string }) {
  const m = HEADLINE.exec(text);
  return (
    <p className="headline">
      {m ? <>{m[1]}<em>{m[2]}</em>{m[3]}</> : text}
    </p>
  );
}

export function Stats({ drinks, beans, avg }: { drinks: number; beans: number; avg: number }) {
  return (
    <div className="stats">
      <div><b>{drinks}</b>drinks</div>
      <div><b>{beans}</b>beans</div>
      <div><b>{oneDp(avg)}</b>avg rating</div>
    </div>
  );
}

export function TasteShape({ profile }: { profile: ProfileData }) {
  return (
    <section className="sec">
      <div className="lab">Your taste shape</div>
      <div className="bigradar">
        <RadarChart size={220} series={[
          { label: 'Everything', values: profile.overall, tone: 'muted' },
          { label: 'Your 4★+ drinks', values: profile.favourite, tone: 'primary' },
        ]} />
        <div className="key">
          <span><i className="key__fill" />Your 4★+ drinks</span>
          <span><i className="key__dash" />Everything</span>
        </div>
      </div>
    </section>
  );
}

export function TopNotes({ tags, parents }: { tags: ProfileData['topTags']; parents: Map<string, string> }) {
  if (!tags.length) return null;
  const max = Math.max(...tags.map((t) => t.count));
  return (
    <section className="sec">
      <div className="lab">Top flavour notes in your 4★+ drinks</div>
      <div className="bars">
        {tags.map((t) => (
          <div className="brow" key={t.tag}>
            <span>{t.tag}</span>
            <span className="tr"><i style={{ width: `${(t.count / max) * 100}%`, '--c': familyColour(parents.get(t.tag)) } as CSSProperties} /></span>
            <b>{t.count}</b>
          </div>
        ))}
      </div>
    </section>
  );
}

const GROUPS = [
  ['roastLevel', 'Roast'], ['process', 'Process'], ['origin', 'Origin'], ['roaster', 'Roaster'], ['drinkType', 'Drink'],
] as const;

export function RatedHighest({ by }: { by: ProfileData['byAttribute'] }) {
  const shown = GROUPS.filter(([k]) => by[k].length > 0);
  if (!shown.length) return null;
  return (
    <section className="sec">
      <div className="lab">What you rate highest</div>
      {shown.map(([k, title]) => (
        <div className="group" key={k}>
          <h3>{title}</h3>
          <div className="bars">
            {by[k].map((g, i) => (
              <div className="brow" key={g.key}>
                <span>{capitalise(g.key)}<small>{drinkCount(g.n)}</small></span>
                <span className="tr"><i style={{ width: `${(g.avg / 5) * 100}%`, '--c': i ? '#6b645c' : 'var(--accent)' } as CSSProperties} /></span>
                <b>{oneDp(g.avg)}</b>
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

/** A roaster's free-text notes as up to five tags. */
export const splitNotes = (s: string) =>
  [...new Set(s.split(/\s*(?:,|\/|&|\band\b)\s*/i).map((t) => t.trim()).filter(Boolean))].slice(0, 5);

export function BagVsYou({ rows, parents }: { rows: ProfileData['bagVsYou']; parents: Map<string, string> }) {
  if (!rows.length) return null;
  return (
    <section className="sec">
      <div className="lab">Bag vs you</div>
      {rows.map((r) => (
        <div className="bvy" key={r.beanId}>
          <h3>{r.beanName}</h3>
          <div>
            <div className="bvy__lab">Bag says</div>
            <div className="tags">{splitNotes(r.roasterNotes).map((t) => <FlavourTag key={t} tag={t} parent={parents.get(t.toLowerCase())} />)}</div>
          </div>
          <div>
            <div className="bvy__lab">You tasted</div>
            <div className="tags">{r.myTags.map((t) => <FlavourTag key={t} tag={t} parent={parents.get(t)} />)}</div>
          </div>
        </div>
      ))}
    </section>
  );
}
