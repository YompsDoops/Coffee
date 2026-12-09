import { useRef, useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import type { BeanView } from '../../db/repo';
import { AddPhoto } from '../components/AddPhoto';
import { BackButton } from '../components/BackButton';
import { BeanCover } from '../components/BeanCover';
import { GeneratedPrint, PALETTES, printFor } from '../components/GeneratedPrint';
import { Photo } from '../components/Photo';

/**
 * Top of the bean page: the bag tilted on a glow of its print colour (a swipeable carousel when there
 * are several bag photos), round Back and Edit buttons, then the name and the strip of bag photos.
 */
export function BeanHero({ bean, onAddPhoto, photoError }: { bean: BeanView; onAddPhoto: (f: File) => void; photoError: string | null }) {
  const carousel = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  const ids = bean.photoIds;
  const glow = PALETTES[printFor(bean.id).palette][1];
  const many = ids.length > 1;

  const show = (i: number) => {
    const el = carousel.current;
    if (el) el.scrollTo({ left: i * el.clientWidth, behavior: 'smooth' });
    setShown(i);
  };

  return (
    <>
      <div className="hero" style={{ '--h': glow } as CSSProperties}>
        <div className="pic">
          {many ? (
            <div
              className="carousel" ref={carousel} tabIndex={0} aria-label={`${ids.length} bag photos, swipe to see them`}
              onScroll={(e) => setShown(Math.round(e.currentTarget.scrollLeft / Math.max(1, e.currentTarget.clientWidth)))}
            >
              {ids.map((id, i) => <div key={id}><Photo value={id} alt={`Your photo of ${bean.name}, ${i + 1} of ${ids.length}`} /></div>)}
            </div>
          ) : (
            <BeanCover bean={bean} size="fill" />
          )}
        </div>
        {many && (
          <div className="dots" aria-hidden="true">
            {ids.map((id, i) => <i key={id} className={i === shown ? 'on' : undefined} />)}
          </div>
        )}
        <BackButton fallback="/cupboard" />
        <Link className="back back--right" to={`/beans/${bean.id}/edit`} state={{ fromBean: true }} aria-label="Edit bean">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" aria-hidden="true">
            <path d="M4 20h4L19 9l-4-4L4 16z" /><path d="M13 7l4 4" />
          </svg>
        </Link>
      </div>
      <h1 className="bname">{bean.name}</h1>
      <p className="roaster">{bean.roasterName}</p>
      <div className="strip">
        {ids.length ? ids.map((id, i) => (
          many ? (
            <button key={id} type="button" className="thumb" aria-label={`Show bag photo ${i + 1}`} aria-pressed={i === shown} onClick={() => show(i)}>
              <Photo value={id} alt="" />
            </button>
          ) : (
            <div key={id} className="thumb"><Photo value={id} alt="" /></div>
          )
        )) : (
          <div className="thumb"><GeneratedPrint seed={bean.id} name={bean.name} /></div>
        )}
        <AddPhoto label="Add a bag photo" onFile={onAddPhoto} />
      </div>
      <p className="strip__hint" role={photoError ? 'alert' : undefined}>
        {photoError ?? (ids.length
          ? `${ids.length === 1 ? '1 bag photo' : `${ids.length} bag photos`} · the first is the cover`
          : 'No photo yet, so it gets a print. Add one and it becomes the cover.')}
      </p>
    </>
  );
}
