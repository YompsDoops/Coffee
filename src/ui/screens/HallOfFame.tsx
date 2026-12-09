import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { addFavourite, listBestBeans, listFavourites, listPairs, type PairStat } from '../../db/collections';
import { db as defaultDb, type JournalDB } from '../../db/db';
import type { BeanView } from '../../db/repo';
import { useOptionalSync } from '../../sync/SyncProvider';
import { BeanCover } from '../components/BeanCover';
import { drinks, oneDp } from '../text';
import { FavouritePicker } from './FavouritePicker';
import { MyRanking } from './MyRanking';

export const RANKING_EMPTY = "Rank the drinks you can't stop thinking about.";
export const BEST_EMPTY = 'Rate a few drinks and your best beans appear here.';
const FROM_FAME = { tab: '/fame' };

const Rebuy = ({ on }: { on: boolean }) => (on ? <span className="rb">Rebuy</span> : null);

function BestBeans({ beans }: { beans: BeanView[] }) {
  if (!beans.length) return <p className="empty">{BEST_EMPTY}</p>;
  return (
    <>
      <ol className="podium" aria-label="Top three beans">
        {beans.slice(0, 3).map((b, i) => (
          <li key={b.id}>
            <Link className="pod" to={`/beans/${b.id}`} state={FROM_FAME}>
              <div className="pic"><BeanCover bean={b} size="fill" /><span className="badge">{i + 1}</span></div>
              <h3>{b.name}</h3>
              <p>{oneDp(b.avgRating)} · {drinks(b.drinkCount)}<Rebuy on={b.wouldRebuy} /></p>
            </Link>
          </li>
        ))}
      </ol>
      {beans.length > 3 && (
        <ol className="blist" aria-label="More beans" start={4}>
          {beans.slice(3).map((b, i) => (
            <li key={b.id}>
              <Link to={`/beans/${b.id}`} state={FROM_FAME}>
                <span className="i">{i + 4}</span>
                <span>
                  <b>{b.name}</b>
                  <small>{b.roasterName} · {drinks(b.drinkCount)}<Rebuy on={b.wouldRebuy} /></small>
                </span>
                <b>{oneDp(b.avgRating)}</b>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </>
  );
}

/** Hall of Fame: the owner's own ranking of drink + bean pairs, then the best beans by average score. */
export function HallOfFame(props: { db?: JournalDB }) {
  const sync = useOptionalSync();
  const db = props.db ?? sync?.db ?? defaultDb;
  const favs = useLiveQuery(() => listFavourites(db), [db]);
  const best = useLiveQuery(() => listBestBeans(db), [db]);
  const pairs = useLiveQuery(() => listPairs(db), [db]);
  const beans = useLiveQuery(async () => new Map((await db.beans.toArray()).map((b) => [b.id, b])), [db]);
  const [picking, setPicking] = useState(false);
  const close = useCallback(() => setPicking(false), []);

  if (!favs || !best || !pairs || !beans) {
    return <><div className="bar"><span>Your favourites</span></div><h1>Hall of Fame</h1></>;
  }

  const ranked = new Set(favs.map((f) => `${f.drinkType}\u0000${f.beanId}`));
  const unranked = pairs.filter((p) => !ranked.has(`${p.drinkType}\u0000${p.beanId}`));
  const pick = async (p: PairStat) => {
    await addFavourite(db, p.drinkType, p.beanId);
    setPicking(false);
  };

  return (
    <>
      <div className="bar"><span>Your favourites</span><span>{favs.length} ranked</span></div>
      <h1>Hall of Fame</h1>
      <section>
        <div className="lab sec sec--lab">My ranking {favs.length > 1 && <span className="lab__hint">Drag to reorder</span>}</div>
        {favs.length ? <MyRanking db={db} favs={favs} beans={beans} /> : <p className="empty">{RANKING_EMPTY}</p>}
        <button type="button" className="addrow addrow--card addrow--fame" onClick={() => setPicking(true)}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          Add a favourite
        </button>
      </section>
      <section className="best">
        <div className="lab sec sec--lab">Best beans <span className="lab__hint">By your average score</span></div>
        <BestBeans beans={best} />
      </section>
      {picking && <FavouritePicker pairs={unranked} beans={beans} hasLogged={pairs.length > 0} onPick={pick} onClose={close} />}
    </>
  );
}
