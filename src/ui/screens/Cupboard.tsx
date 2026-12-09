import { useLiveQuery } from 'dexie-react-hooks';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { listCupboard, setOnHand, setWouldRebuy, type CupboardItem } from '../../db/collections';
import { db as defaultDb, type JournalDB } from '../../db/db';
import { guideTitle } from '../../guide/guideText';
import { useOptionalSync } from '../../sync/SyncProvider';
import { BeanCover } from '../components/BeanCover';
import { Switch } from '../components/Switch';
import { Toast, type ToastMessage } from '../components/Toast';
import { capitalise, oneDp } from '../text';

export const EMPTY_COPY = 'Nothing in the cupboard. Add the bags you have at home.';
/** Links into a bean page remember which tab they came from, so the bottom bar keeps it lit. */
const FROM_CUPBOARD = { tab: '/cupboard' };

function roasted(days: number): string {
  if (days === 0) return 'Roasted today';
  if (days === 1) return 'Roasted yesterday';
  return `Roasted ${days} days ago`;
}

function Bag({ item, db, onFinished }: { item: CupboardItem; db: JournalDB; onFinished: (item: CupboardItem) => void }) {
  const to = `/beans/${item.id}`;
  const days = item.daysSinceRoast;
  return (
    <article className="shelfcard">
      {/* The name below is the link for screen readers and keyboards; the cover is an extra tap target. */}
      <Link className="pic" to={to} state={FROM_CUPBOARD} tabIndex={-1} aria-hidden="true">
        <BeanCover bean={item} size="fill" />
        {item.photoIds.length > 0 && <span className="ph">Your photo</span>}
      </Link>
      <div>
        <h2><Link to={to} state={FROM_CUPBOARD}>{item.name}</Link></h2>
        <p className="ro">{item.roasterName}</p>
        {days !== null && days >= 0 && (
          <div className="fresh">
            <span>{roasted(days)}</span>
            <span className="tr" aria-hidden="true"><i style={{ width: `${Math.min(100, (days / 30) * 100)}%` }} /></span>
          </div>
        )}
        <dl className="kv">
          <dt>Best as</dt>
          <dd>
            {item.bestAs ? (
              <>
                <span>{capitalise(item.bestAs.drinkType)}</span>
                <small>★ {oneDp(item.bestAs.avg)} · {item.bestAs.n}×</small>
              </>
            ) : (
              <span className="kv__none">Not tried yet</span>
            )}
          </dd>
          <dt>Try</dt>
          <dd>
            <Link className="try" to={`/guide/${encodeURIComponent(item.tryNext.id)}?bean=${item.id}`}>
              {guideTitle(item.tryNext.name)}
              <span aria-hidden="true"> →</span>
            </Link>
          </dd>
        </dl>
      </div>
      <div className="cbot">
        <Switch
          label="Would rebuy" ariaLabel={`Would rebuy ${item.name}`} checked={item.wouldRebuy}
          onChange={(v) => setWouldRebuy(db, item.id, v)}
        />
        <button type="button" className="ghost" aria-label={`Finished ${item.name}`} onClick={() => onFinished(item)}>
          Finished
        </button>
      </div>
    </article>
  );
}

/** The bags at home: what each is best as, a drink to try, Would rebuy, and Finished (with undo). */
export function Cupboard(props: { db?: JournalDB }) {
  const sync = useOptionalSync();
  const db = props.db ?? sync?.db ?? defaultDb;
  const items = useLiveQuery(() => listCupboard(db), [db]);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const clearToast = useCallback(() => setToast(null), []);

  const finish = async (item: CupboardItem) => {
    await setOnHand(db, item.id, false);
    setToast({ id: Date.now(), text: `${item.name} finished`, undo: () => { void setOnHand(db, item.id, true); } });
  };

  return (
    <>
      <div className="bar">
        <span>On hand</span>
        {items && <span>{items.length === 1 ? '1 bag' : `${items.length} bags`}</span>}
      </div>
      <h1>Cupboard</h1>
      {items && (
        <>
          {items.length ? items.map((it) => <Bag key={it.id} item={it} db={db} onFinished={finish} />) : <p className="empty">{EMPTY_COPY}</p>}
          <Link to="/beans/new" className="addrow addrow--card">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <path d="M12 5v14M5 12h14" />
            </svg>
            Add a bag
          </Link>
        </>
      )}
      <Toast toast={toast} onDone={clearToast} />
    </>
  );
}
