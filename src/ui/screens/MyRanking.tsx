import { useEffect, useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { moveFavourite, removeFavourite, type FavouriteView } from '../../db/collections';
import type { JournalDB } from '../../db/db';
import type { Bean, ID } from '../../db/schema';
import { BeanCover } from '../components/BeanCover';
import { capitalise, drinks, oneDp } from '../text';

const FROM_FAME = { tab: '/fame' };
/** Pointer travel before a press on the handle counts as a drag rather than a tap. */
const DRAG_SLOP = 4;

interface Drag { id: ID; pointerId: number; startY: number; from: number; moved: boolean }
type FocusTarget = { id: ID; on: 'handle' | 'up' | 'down' };

const arrayMove = (ids: ID[], id: ID, to: number) => {
  const rest = ids.filter((x) => x !== id);
  return [...rest.slice(0, to), id, ...rest.slice(to)];
};

/**
 * "My ranking": numbered favourites. Drag a row by its handle (the row follows the finger over the other
 * rows; saved once on drop). The handle also takes the arrow keys, and pressing it shows Move up, Move down
 * and Remove buttons.
 */
export function MyRanking({ db, favs, beans }: { db: JournalDB; favs: FavouriteView[]; beans: Map<ID, Bean> }) {
  const hintId = useId();
  const list = useRef<HTMLOListElement>(null);
  /** The order shown while dragging, and after a drop until the saved order comes back. */
  const [order, setOrderState] = useState<ID[] | null>(null);
  const orderRef = useRef<ID[] | null>(null);
  const setOrder = (o: ID[] | null) => { orderRef.current = o; setOrderState(o); };
  const [dragId, setDragId] = useState<ID | null>(null);
  const [open, setOpen] = useState<ID | null>(null);
  const [said, setSaid] = useState('');
  const drag = useRef<Drag | null>(null);
  const swallowClick = useRef(false);
  const settling = useRef(false);
  const focusTarget = useRef<FocusTarget | null>(null);

  const ids = favs.map((f) => f.id);
  useEffect(() => {
    // The saved order has come back from the database: stop showing the dropped one.
    if (settling.current) { settling.current = false; setOrder(null); }
    const t = focusTarget.current;
    if (t) {
      focusTarget.current = null;
      const row = list.current?.querySelector(`[data-fav="${t.id}"]`);
      const btn = row?.querySelector<HTMLButtonElement>(`[data-act="${t.on}"]:not(:disabled)`) ?? row?.querySelector<HTMLButtonElement>('[data-act="handle"]');
      btn?.focus();
    }
  }, [favs]);

  const byId = new Map(favs.map((f) => [f.id, f]));
  const shownIds = order ? [...order.filter((id) => byId.has(id)), ...ids.filter((id) => !order.includes(id))] : ids;
  const label = (f: FavouriteView) => `${capitalise(f.drinkType)} with ${f.stat.beanName}`;

  async function move(f: FavouriteView, to: number, on: FocusTarget['on']) {
    const from = ids.indexOf(f.id);
    if (to < 0 || to >= ids.length || to === from) return;
    focusTarget.current = { id: f.id, on };
    await moveFavourite(db, f.id, to);
    setSaid(`${label(f)} moved to number ${to + 1} of ${ids.length}`);
  }

  // Values the window listeners read during a drag (they outlive the render that started it).
  const latest = useRef({ shownIds, byId, ids });
  latest.current = { shownIds, byId, ids };
  const stopListening = useRef<(() => void) | null>(null);
  useEffect(() => () => stopListening.current?.(), []);

  const onDragMove = (e: globalThis.PointerEvent) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    if (!d.moved) {
      if (Math.abs(e.clientY - d.startY) < DRAG_SLOP) return;
      d.moved = true;
      setDragId(d.id);
      setOpen(null);
    }
    // Where the finger is over the other rows decides the slot (as in the approved mockup).
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('li[data-fav]') ?? [])];
    const to = rows.filter((r) => {
      if (r.dataset.fav === d.id) return false;
      const b = r.getBoundingClientRect();
      return b.top + b.height / 2 < e.clientY;
    }).length;
    const current = orderRef.current ?? latest.current.shownIds;
    if (current.indexOf(d.id) !== to) setOrder(arrayMove(current, d.id, to));
  };

  const endDrag = async (e: globalThis.PointerEvent, cancelled: boolean) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.pointerId) return;
    drag.current = null;
    stopListening.current?.();
    setDragId(null);
    if (!d.moved) return; // a tap: the click handler opens the buttons
    // The click that may follow this pointerup must not open the buttons (browsers differ on whether it comes).
    swallowClick.current = true;
    setTimeout(() => { swallowClick.current = false; }, 0);
    const { shownIds: shown, byId: favsById, ids: all } = latest.current;
    const to = (orderRef.current ?? shown).indexOf(d.id);
    const f = favsById.get(d.id);
    if (cancelled || to === d.from || !f) { setOrder(null); return; }
    settling.current = true;
    try {
      await moveFavourite(db, d.id, to);
      setSaid(`${label(f)} moved to number ${to + 1} of ${all.length}`);
    } catch (err) {
      console.error('Could not move the favourite', err);
      settling.current = false;
      setOrder(null);
    }
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>, f: FavouriteView) => {
    if (e.button !== 0 || drag.current) return;
    swallowClick.current = false; // a new press: any click left over from the last drag is gone
    drag.current = { id: f.id, pointerId: e.pointerId, startY: e.clientY, from: shownIds.indexOf(f.id), moved: false };
    // Listen on the window, not the handle: the dragged row is re-inserted as it changes slot, which
    // would drop pointer capture and lose the pointerup.
    const move = (ev: globalThis.PointerEvent) => onDragMove(ev);
    const up = (ev: globalThis.PointerEvent) => void endDrag(ev, false);
    const cancel = (ev: globalThis.PointerEvent) => void endDrag(ev, true);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    stopListening.current = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      stopListening.current = null;
    };
  };

  async function remove(f: FavouriteView, i: number) {
    setOpen(null);
    const next = shownIds[i + 1] ?? shownIds[i - 1];
    focusTarget.current = next ? { id: next, on: 'handle' } : null;
    await removeFavourite(db, f.id);
    setSaid(`${label(f)} removed from your ranking`);
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, f: FavouriteView, i: number) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    void move(f, e.key === 'ArrowUp' ? i - 1 : i + 1, 'handle');
  };

  return (
    <>
      <p id={hintId} className="sr-only">Drag, or use the up and down arrow keys, to reorder. Press for Move up, Move down and Remove.</p>
      <ol className="rank" ref={list} aria-label="My ranking">
        {shownIds.map((fid, i) => {
          const f = byId.get(fid)!;
          const bean = beans.get(f.beanId);
          const to = `/beans/${f.beanId}`;
          const isOpen = open === f.id;
          return (
            <li key={f.id} data-fav={f.id} className={dragId === f.id ? 'drag' : undefined}>
              <span className="n">{i + 1}</span>
              <Link className="pic" to={to} state={FROM_FAME} tabIndex={-1} aria-hidden="true">
                {bean && <BeanCover bean={bean} size="fill" />}
              </Link>
              <Link className="who" to={to} state={FROM_FAME}>
                <div className="t">{capitalise(f.drinkType)}</div>
                <div className="m">with {f.stat.beanName}</div>
              </Link>
              <div className="s">{f.stat.n ? oneDp(f.stat.avg) : '–'}<small>{drinks(f.stat.n)}</small></div>
              <button
                type="button" className="handle" data-act="handle" aria-label={`Move ${label(f)}`} aria-describedby={hintId}
                aria-expanded={isOpen}
                onPointerDown={(e) => onPointerDown(e, f)}
                onClick={() => {
                  if (swallowClick.current) { swallowClick.current = false; return; }
                  setOpen(isOpen ? null : f.id);
                }}
                onKeyDown={(e) => onKeyDown(e, f, i)}
              >
                <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  {[6, 12, 18].map((y) => [9, 15].map((x) => <circle key={`${x}-${y}`} cx={x} cy={y} r="1.6" />))}
                </svg>
              </button>
              {isOpen && (
                <div className="rank__acts" role="group" aria-label={label(f)}>
                  <button type="button" data-act="up" disabled={i === 0} onClick={() => void move(f, i - 1, 'up')}>Move up</button>
                  <button type="button" data-act="down" disabled={i === shownIds.length - 1} onClick={() => void move(f, i + 1, 'down')}>Move down</button>
                  <button type="button" className="danger" onClick={() => void remove(f, i)}>Remove</button>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <p className="sr-only" aria-live="polite">{said}</p>
    </>
  );
}
