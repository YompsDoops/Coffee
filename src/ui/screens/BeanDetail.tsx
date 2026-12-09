import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { bestAs, setOnHand, setWouldRebuy, sliderAvg } from '../../db/collections';
import { db as defaultDb, type JournalDB } from '../../db/db';
import { deleteBean, getBeanDetail, saveBean, type BeanView, type DrinkView } from '../../db/repo';
import { suggestDrink } from '../../guide/drinkGuide';
import { guideTitle } from '../../guide/guideText';
import { PhotoError, savePhotoFromFile, type Decoder } from '../../photos/resize';
import { useOptionalSync } from '../../sync/SyncProvider';
import { BackButton } from '../components/BackButton';
import { FlavourTag, flavourParents } from '../components/FlavourTag';
import { RadarChart, TASTE_AXES } from '../components/RadarChart';
import { Switch } from '../components/Switch';
import { buyLink, capitalise, drinks as drinkCount, oneDp } from '../text';
import { BeanHero } from './BeanHero';

const LOCALE = 'en-GB';
const PHOTO_FAILED = "Couldn't read that photo. Try another.";

function shortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return date.toLocaleDateString(LOCALE, { day: 'numeric', month: 'short', ...(y === new Date().getFullYear() ? {} : { year: 'numeric' }) });
}

function Facts({ bean }: { bean: BeanView }) {
  const facts: [string, string][] = [];
  if (bean.origin.trim()) facts.push(['Origin', bean.origin]);
  if (bean.process !== 'unknown') facts.push(['Process', capitalise(bean.process)]);
  if (bean.roastLevel !== 'unknown') facts.push(['Roast', capitalise(bean.roastLevel)]);
  if (bean.roastDate && /^\d{4}-\d{2}-\d{2}$/.test(bean.roastDate)) facts.push(['Roasted', shortDate(bean.roastDate)]);
  if (bean.variety?.trim()) facts.push(['Variety', bean.variety]);
  if (!facts.length) {
    return <p className="sec small"><Link className="more" to={`/beans/${bean.id}/edit`} state={{ fromBean: true }}>Add origin, process and roast →</Link></p>;
  }
  return <div className="facts">{facts.map(([k, v]) => <div key={k}>{k}<b>{v}</b></div>)}</div>;
}

function DrinkRow({ d }: { d: DrinkView }) {
  const day = new Date(d.at).toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return (
    <li>
      <Link className="drow" to={`/log/${d.id}`}>
        <div>
          <div className="t">{capitalise(d.drinkType)}</div>
          <div className="m">{[day, d.placeName].filter(Boolean).join(' · ')}</div>
        </div>
        <div className="r">{d.rating}<span className="sr-only"> stars</span></div>
      </Link>
    </li>
  );
}

function DeleteBean({ count, onDelete }: { count: number; onDelete: () => void }) {
  const [asking, setAsking] = useState(false);
  const question = count === 0 ? 'Delete this bean?'
    : `Delete this bean? Its ${count === 1 ? '1 drink' : `${count} drinks`} will be kept as 'unknown bean'.`;
  return asking ? (
    <div className="delete__confirm delete__confirm--stack" role="group" aria-label="Delete this bean?">
      <span>{question}</span>
      <div>
        <button type="button" className="btn-small btn-small--danger" onClick={onDelete}>Yes, delete</button>
        <button type="button" className="link keep" onClick={() => setAsking(false)}>Keep</button>
      </div>
    </div>
  ) : (
    <button type="button" className="link link--danger" onClick={() => setAsking(true)}>Delete bean</button>
  );
}

/** A bean's page (/beans/:id): cover and photos, facts, cupboard and rebuy switches, taste and drinks. */
export function BeanDetail(props: { db?: JournalDB; decoder?: Decoder }) {
  const sync = useOptionalSync();
  const db = props.db ?? sync?.db ?? defaultDb;
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const detail = useLiveQuery(() => getBeanDetail(db, id), [db, id]);
  const options = useLiveQuery(() => db.options.toArray(), [db]);
  const parents = useMemo(() => flavourParents(options), [options]);
  const [photoError, setPhotoError] = useState<string | null>(null);

  if (detail === undefined) return null;
  if (detail === null) {
    return (
      <>
        <div className="bar"><BackButton fallback="/cupboard" /></div>
        <p className="empty">That bean is not in your journal. <Link to="/cupboard">Back to the cupboard</Link></p>
      </>
    );
  }

  const { bean, drinks, myTopTags } = detail;
  const best = bestAs(drinks);
  const avg = sliderAvg(drinks);
  const tryNext = suggestDrink({ bean, myAvg: avg, triedTypes: drinks.map((d) => d.drinkType) });
  const buy = bean.whereToBuy?.trim() ? buyLink(bean.whereToBuy) : null;
  const bagNotes = bean.roasterNotes.split(/[,;\n·]+/).map((s) => s.trim()).filter(Boolean);

  async function addPhoto(file: File) {
    setPhotoError(null);
    try {
      const photo = await savePhotoFromFile(db, file, props.decoder);
      const raw = await db.beans.get(bean.id);
      if (raw && raw.deletedAt === null) await saveBean(db, { ...raw, photoIds: [...raw.photoIds, photo.id] });
    } catch (e) {
      if (!(e instanceof PhotoError)) throw e;
      setPhotoError(PHOTO_FAILED);
    }
  }

  async function remove() {
    await deleteBean(db, bean.id);
    if (location.key === 'default') navigate('/cupboard', { replace: true });
    else navigate(-1);
  }

  return (
    <div className="beanpage">
      <BeanHero bean={bean} onAddPhoto={addPhoto} photoError={photoError} />
      <Facts bean={bean} />

      <div className="toggles">
        <Switch
          variant="row" label="In my cupboard" hint={bean.onHand ? 'You have a bag at home' : 'Not at home right now'}
          checked={bean.onHand} onChange={(v) => setOnHand(db, bean.id, v)}
        />
        <Switch
          variant="row" label="Would rebuy" hint={bean.wouldRebuy ? 'Marked to buy again' : 'Not marked'}
          checked={bean.wouldRebuy} onChange={(v) => setWouldRebuy(db, bean.id, v)}
        />
      </div>

      <div className="duo">
        <div>
          <small>Best as</small>
          {best ? (
            <><b>{capitalise(best.drinkType)}</b><small>★ {oneDp(best.avg)} · {drinkCount(best.n)}</small></>
          ) : (
            <b className="none">Not tried yet</b>
          )}
        </div>
        <div>
          <small>Try</small>
          <Link className="try" to={`/guide/${encodeURIComponent(tryNext.id)}?bean=${bean.id}`}>
            <b>{guideTitle(tryNext.name)}<span aria-hidden="true"> →</span></b>
          </Link>
        </div>
      </div>

      {bean.whereToBuy?.trim() && (buy ? (
        <a className="buy" href={buy.href} target="_blank" rel="noopener noreferrer">
          <span>Where to buy</span><span className="mute">{buy.label} <span aria-hidden="true">↗</span></span>
        </a>
      ) : (
        <div className="buy"><span>Where to buy</span><span className="mute">{bean.whereToBuy}</span></div>
      ))}

      <section className="sec">
        <div className="lab">Bag says / you tasted</div>
        <div className="vs">
          <div>
            <h3>Roaster’s notes</h3>
            {bagNotes.length
              ? <div className="tags">{bagNotes.map((n) => <FlavourTag key={n} tag={n} parent={parents.get(n.toLowerCase())} />)}</div>
              : <p className="none">Not on the bag</p>}
          </div>
          <div>
            <h3>Your notes</h3>
            {myTopTags.length
              ? <div className="tags">{myTopTags.slice(0, 5).map((t) => <FlavourTag key={t} tag={t} parent={parents.get(t)} />)}</div>
              : <p className="none">None yet</p>}
          </div>
        </div>
      </section>

      {drinks.length > 0 && (
        <section className="sec">
          <div className="lab">Your average taste <span className="lab__hint">{drinkCount(drinks.length)} · {oneDp(bean.avgRating)} avg</span></div>
          <div className="tastebox">
            <RadarChart size={150} series={[{ label: 'Your average', values: avg, tone: 'primary' }]} />
            <div className="legend" aria-hidden="true">
              {TASTE_AXES.map((a) => (
                <div key={a.key}><span><i style={{ background: a.colour }} />{a.label}</span><b>{oneDp(avg[a.key])}</b></div>
              ))}
            </div>
          </div>
        </section>
      )}

      {bean.personalNotes?.trim() && (
        <section className="sec">
          <div className="lab">Your notes on the bag</div>
          <p className="hand">{bean.personalNotes}</p>
        </section>
      )}

      <section className="sec drinks-head"><div className="lab" id="bean-drinks">Drinks with this bean</div></section>
      {drinks.length ? (
        <ul className="drows" aria-labelledby="bean-drinks">{drinks.map((d) => <DrinkRow key={d.id} d={d} />)}</ul>
      ) : (
        <p className="sec small mute">No drinks with this bean yet.</p>
      )}

      <section className="sec bean-actions">
        <Link className="link more" to={`/beans/${bean.id}/edit`} state={{ fromBean: true }}>Edit details</Link>
        <DeleteBean count={drinks.length} onDelete={remove} />
      </section>
    </div>
  );
}
