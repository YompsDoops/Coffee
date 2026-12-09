import { useLiveQuery } from 'dexie-react-hooks';
import { memo, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { db as defaultDb, type JournalDB } from '../../db/db';
import { listDrinks, type DrinkView } from '../../db/repo';
import type { Bean, ID } from '../../db/schema';
import { usePhotoUrl } from '../../photos/usePhotoUrl';
import { useOptionalSync } from '../../sync/SyncProvider';
import { BeanCover } from '../components/BeanCover';
import { FlavourTag, flavourParents } from '../components/FlavourTag';
import { STAR_PATH } from '../components/Stars';
import { SyncBanner } from '../components/SyncBanner';

export const EMPTY_COPY = 'No drinks yet. Had something great? Log it.';
const LOCALE = 'en-GB';

const dayKey = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
};
const daysBefore = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return dayKey(d.getTime());
};
const time = (t: number) => {
  const d = new Date(t);
  return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "Wednesday" + "9 December · Today" (the year is added outside the current year). */
function DayHeading({ at }: { at: number }) {
  const d = new Date(at);
  const key = dayKey(at);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  const date = d.toLocaleDateString(LOCALE, { day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
  const rel = key === daysBefore(0) ? ' · Today' : key === daysBefore(1) ? ' · Yesterday' : '';
  return (
    <h2 className="dayh">
      <b>{d.toLocaleDateString(LOCALE, { weekday: 'long' })}</b>
      <span>{date + rel}</span>
    </h2>
  );
}

function DrinkPhoto({ photoId }: { photoId: ID }) {
  const url = usePhotoUrl(photoId);
  return <div className="photo">{url && <img src={url} alt="Your photo of the drink" draggable={false} />}</div>;
}

const Entry = memo(function Entry({ d, bean, parents }: { d: DrinkView; bean: Bean | undefined; parents: Map<string, string> }) {
  const showRoaster = !!d.roasterName && d.roasterName !== d.placeName;
  const notes = d.notes.trim();
  const tags = d.flavourTags.slice(0, 3);
  return (
    <Link className="page" to={`/log/${d.id}`}>
      <div className="top">
        <span>{d.placeName ? `${time(d.at)} · ${d.placeName}` : time(d.at)}</span>
        <b>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d={STAR_PATH} /></svg>
          {d.rating}
          <span className="sr-only"> stars</span>
        </b>
      </div>
      <div className="head">
        <div>
          <div className="t">{capitalise(d.drinkType)}</div>
          <div className="b">
            {d.beanName ? (
              <>
                <em>{d.beanName}</em>
                {showRoaster && ` · ${d.roasterName}`}
              </>
            ) : (
              d.unknownBeanLabel?.trim() || 'Unknown bean'
            )}
          </div>
        </div>
        {bean ? (
          <div className="thumb"><BeanCover bean={bean} size="fill" /></div>
        ) : (
          <div className="thumb none" aria-hidden="true">?</div>
        )}
      </div>
      {d.photoId && <DrinkPhoto photoId={d.photoId} />}
      {notes && <p className="hand">{notes}</p>}
      {tags.length > 0 && (
        <div className="tags">
          {tags.map((t) => <FlavourTag key={t} tag={t} parent={parents.get(t)} />)}
        </div>
      )}
    </Link>
  );
});

function JournalList({ db, query }: { db: JournalDB; query: string }) {
  const drinks = useLiveQuery(() => listDrinks(db, { search: query }), [db, query]);
  const beans = useLiveQuery(async () => new Map((await db.beans.toArray()).map((b) => [b.id, b])), [db]);
  const options = useLiveQuery(() => db.options.toArray(), [db]);
  const parents = useMemo(() => flavourParents(options), [options]);

  const days = useMemo(() => {
    const out: { key: string; drinks: DrinkView[] }[] = [];
    for (const d of drinks ?? []) {
      const key = dayKey(d.at);
      if (out.at(-1)?.key !== key) out.push({ key, drinks: [] });
      out.at(-1)!.drinks.push(d);
    }
    return out;
  }, [drinks]);

  if (!drinks || !beans) return null; // loading: show nothing rather than a flash of the empty state
  if (!drinks.length) {
    return query.trim() ? (
      <p className="empty">Nothing matches “{query.trim()}”.</p>
    ) : (
      <p className="empty">
        No drinks yet. Had something great? <Link to="/log">Log it.</Link>
      </p>
    );
  }
  return (
    <>
      {days.map((day) => (
        <section key={day.key} className="day">
          <DayHeading at={day.drinks[0].at} />
          {day.drinks.map((d) => {
            const bean = d.beanId ? beans.get(d.beanId) : undefined;
            return <Entry key={d.id} d={d} bean={bean && bean.deletedAt === null ? bean : undefined} parents={parents} />;
          })}
        </section>
      ))}
    </>
  );
}

/** Kept apart from the sync context, so sync state changes re-render only the banner. */
const JournalPage = memo(function JournalPage({ db, withSync }: { db: JournalDB; withSync: boolean }) {
  const [query, setQuery] = useState('');
  const total = useLiveQuery(() => db.drinks.filter((d) => d.deletedAt === null).count(), [db]);
  const month = new Date().toLocaleDateString(LOCALE, { month: 'long', year: 'numeric' });
  return (
    <>
      <div className="bar">
        <span>{month}</span>
        {total !== undefined && <span>{total === 1 ? '1 drink' : `${total} drinks`}</span>}
      </div>
      <h1>Journal</h1>
      <label className="search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="11" cy="11" r="6" />
          <path d="M20 20l-4.5-4.5" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search beans, cafés, notes"
          aria-label="Search"
          enterKeyHint="search"
          autoComplete="off"
        />
      </label>
      {withSync && <SyncBanner />}
      <div className="journal-list">
        <JournalList db={db} query={query} />
      </div>
      <Link to="/log" className="fab">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        Log a drink
      </Link>
    </>
  );
});

/** The diary: drinks grouped under day headings, newest first. */
export function Journal() {
  const sync = useOptionalSync();
  return <JournalPage db={sync?.db ?? defaultDb} withSync={!!sync} />;
}
