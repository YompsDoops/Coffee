import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { db as defaultDb, type JournalDB } from '../../db/db';
import { computeProfile, periodStart, type Period } from '../../profile/profile';
import { useOptionalSync } from '../../sync/SyncProvider';
import { flavourParents } from '../components/FlavourTag';
import { BagVsYou, Headline, RatedHighest, Stats, TasteShape, TopNotes } from './ProfileSections';

const PERIODS: { id: Period; short: string; name: string }[] = [
  { id: '3m', short: '3M', name: '3 months' },
  { id: '6m', short: '6M', name: '6 months' },
  { id: '1y', short: '1Y', name: '1 year' },
  { id: 'all', short: 'All', name: 'All time' },
];

export const emptyCopy = (n: number) => `Rate at least 5 drinks and your tasting profile will start to appear. (${n} so far)`;

/** What the journal says about the owner's taste, for a chosen period. */
export function Profile(props: { db?: JournalDB }) {
  const sync = useOptionalSync();
  const db = props.db ?? sync?.db ?? defaultDb;
  const [period, setPeriod] = useState<Period>('all');
  const data = useLiveQuery(async () => {
    const [drinks, beans, roasters, options] = await Promise.all([
      db.drinks.toArray(), db.beans.toArray(), db.roasters.toArray(), db.options.toArray(),
    ]);
    return { drinks, beans, roasters, options };
  }, [db]);
  const parents = useMemo(() => flavourParents(data?.options), [data]);

  const view = useMemo(() => {
    if (!data) return null;
    const from = periodStart(period, Date.now());
    const drinks = data.drinks.filter((d) => d.deletedAt === null && d.at >= from);
    const mean = drinks.length ? drinks.reduce((a, d) => a + d.rating, 0) / drinks.length : 0;
    const beans = new Set(drinks.map((d) => d.beanId).filter((id) => id !== null)).size;
    return { profile: computeProfile({ drinks, beans: data.beans, roasters: data.roasters }), beans, mean };
  }, [data, period]);

  const p = view?.profile;
  return (
    <>
      <div className="bar">
        <span>{PERIODS.find((x) => x.id === period)!.name}</span>
        <span>Profile</span>
      </div>
      <h1>Your taste</h1>
      <div className="seg" role="group" aria-label="Period">
        {PERIODS.map((x) => (
          <button key={x.id} type="button" aria-pressed={period === x.id} aria-label={x.name} onClick={() => setPeriod(x.id)}>
            {x.short}
          </button>
        ))}
      </div>
      {view && p && (p.enough ? (
        <>
          {p.headline && <Headline text={p.headline} />}
          <Stats drinks={p.ratedCount} beans={view.beans} avg={view.mean} />
          <TasteShape profile={p} />
          <TopNotes tags={p.topTags} parents={parents} />
          <RatedHighest by={p.byAttribute} />
          <BagVsYou rows={p.bagVsYou} parents={parents} />
        </>
      ) : (
        <p className="empty">{emptyCopy(p.ratedCount)}</p>
      ))}
    </>
  );
}
