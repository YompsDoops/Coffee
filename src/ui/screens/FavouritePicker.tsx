import { useEffect, useId, useRef } from 'react';
import type { PairStat } from '../../db/collections';
import type { Bean, ID } from '../../db/schema';
import { BeanCover } from '../components/BeanCover';
import { capitalise, drinks, oneDp } from '../text';

/**
 * "Add a favourite": a sheet over the Hall of Fame listing the drink + bean pairs you've logged that
 * aren't ranked yet, best first. Escape, Cancel or a tap outside closes it.
 */
export function FavouritePicker({ pairs, beans, hasLogged, onPick, onClose }: {
  pairs: PairStat[];
  beans: Map<ID, Bean>;
  /** Whether any pair has been logged at all (picks the empty message). */
  hasLogged: boolean;
  onPick: (p: PairStat) => void;
  onClose: () => void;
}) {
  const titleId = useId();
  const sheet = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    sheet.current?.querySelector<HTMLElement>('.pick, .sheet__close')?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      opener?.focus();
    };
  }, [onClose]);

  return (
    <div className="sheet-back" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby={titleId} ref={sheet}>
        <div className="sheet__head">
          <h2 id={titleId}>Add a favourite</h2>
          <button type="button" className="link sheet__close" onClick={onClose}>Cancel</button>
        </div>
        <p className="sheet__hint">Pick from drink + bean pairs you’ve logged</p>
        {pairs.length ? (
          <ul className="picks">
            {pairs.map((p) => {
              const bean = beans.get(p.beanId);
              return (
                <li key={`${p.drinkType}\u0000${p.beanId}`}>
                  <button type="button" className="pick" onClick={() => onPick(p)}>
                    <span className="pic">{bean && <BeanCover bean={bean} size="fill" />}</span>
                    <span className="who">
                      <span className="t">{capitalise(p.drinkType)}</span>
                      <span className="m">with {p.beanName}</span>
                    </span>
                    <span className="s">{oneDp(p.avg)}<small>{drinks(p.n)}</small></span>
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="empty">
            {hasLogged ? 'Everything you’ve logged is already in your ranking.' : 'Log a drink with a bean and it can go here.'}
          </p>
        )}
      </div>
    </div>
  );
}
