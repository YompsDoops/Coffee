import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { db as defaultDb, type JournalDB } from '../../db/db';
import { findOrCreateRoaster, saveBean, type BeanInput } from '../../db/repo';
import type { ID, Process, RoastLevel } from '../../db/schema';
import { PhotoError, savePhotoFromFile, type Decoder } from '../../photos/resize';
import { useOptionalSync } from '../../sync/SyncProvider';
import { AddPhoto } from '../components/AddPhoto';
import { Combo } from '../components/Combo';
import { Photo } from '../components/Photo';
import { Switch } from '../components/Switch';

const INCOMPLETE = 'Add the roaster and the bean name.';
const PHOTO_FAILED = "Couldn't read a photo — saved without it.";
const SAVE_FAILED = "Couldn't save. Please try again.";

const PROCESSES: [Process, string][] = [
  ['washed', 'Washed'], ['natural', 'Natural'], ['honey', 'Honey'], ['anaerobic', 'Anaerobic'], ['other', 'Other'], ['unknown', 'Not sure'],
];
const ROASTS: [RoastLevel, string][] = [
  ['light', 'Light'], ['medium-light', 'Medium-light'], ['medium', 'Medium'], ['medium-dark', 'Medium-dark'], ['dark', 'Dark'], ['unknown', 'Not sure'],
];

interface Form {
  roaster: string; name: string; origin: string; variety: string; process: Process; roastLevel: RoastLevel;
  roastDate: string; roasterNotes: string; whereToBuy: string; personalNotes: string; onHand: boolean; wouldRebuy: boolean;
  /** Bag photos in order (the first is the cover): saved ids, or files chosen here and saved on Save. */
  photos: (ID | File)[];
}

const BLANK: Form = {
  roaster: '', name: '', origin: '', variety: '', process: 'unknown', roastLevel: 'unknown', roastDate: '',
  roasterNotes: '', whereToBuy: '', personalNotes: '', onHand: true, wouldRebuy: false, photos: [],
};

async function load(db: JournalDB, id: ID | undefined): Promise<Form | null> {
  if (!id) return BLANK;
  const b = await db.beans.get(id);
  if (!b || b.deletedAt !== null) return null;
  const r = await db.roasters.get(b.roasterId);
  return {
    roaster: r?.name ?? '', name: b.name, origin: b.origin, variety: b.variety ?? '', process: b.process,
    roastLevel: b.roastLevel, roastDate: b.roastDate ?? '', roasterNotes: b.roasterNotes, whereToBuy: b.whereToBuy ?? '',
    personalNotes: b.personalNotes ?? '', onHand: b.onHand, wouldRebuy: b.wouldRebuy, photos: [...b.photoIds],
  };
}

function Field({ label, children, hint }: { label: string; children: (id: string) => ReactNode; hint?: string }) {
  const id = useId();
  return (
    <section className="sec">
      <div className="lab"><label htmlFor={id}>{label}</label>{hint && <span className="lab__hint">{hint}</span>}</div>
      {children(id)}
    </section>
  );
}

function Chips<T extends string>({ label, options, value, onChange }: { label: string; options: [T, string][]; value: T; onChange: (v: T) => void }) {
  const id = useId();
  return (
    <section className="sec" aria-labelledby={id}>
      <div className="lab"><span id={id}>{label}</span></div>
      <div className="row row--wrap" role="group" aria-labelledby={id}>
        {options.map(([v, text]) => (
          <button key={v} type="button" className="chip" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
        ))}
      </div>
    </section>
  );
}

function BagPhotos({ photos, onChange }: { photos: (ID | File)[]; onChange: (photos: (ID | File)[]) => void }) {
  // Files have no id; a WeakMap gives each a stable key while it is in the list.
  const keys = useRef(new WeakMap<File, string>());
  const keyOf = (p: ID | File, i: number) => {
    if (typeof p === 'string') return p;
    if (!keys.current.has(p)) keys.current.set(p, `file-${i}-${p.name}-${p.lastModified}-${Math.random()}`);
    return keys.current.get(p)!;
  };
  return (
    <section className="sec">
      <div className="lab"><span>Bag photos</span><span className="lab__hint">the first is the cover</span></div>
      <ul className="bagphotos">
        {photos.map((p, i) => (
          <li key={keyOf(p, i)} className="bagphoto">
            <div className="bagphoto__img"><Photo value={p} alt={`Bag photo ${i + 1}`} /></div>
            {i === 0 ? (
              <span className="bagphoto__cover">Cover</span>
            ) : (
              <button
                type="button" className="link" aria-label={`Make cover: bag photo ${i + 1}`}
                onClick={() => onChange([p, ...photos.filter((_, k) => k !== i)])}
              >
                Make cover
              </button>
            )}
            <button type="button" className="link bagphoto__remove" aria-label={`Remove bag photo ${i + 1}`} onClick={() => onChange(photos.filter((_, k) => k !== i))}>
              Remove
            </button>
          </li>
        ))}
      </ul>
      <AddPhoto label="Add a bag photo" text="Add a bag photo" className="addrow bagphoto__add" onFile={(f) => onChange([...photos, f])} />
    </section>
  );
}

/** Add a bag (/beans/new, starts in the cupboard) or edit a bean (/beans/:id/edit): every bean field. */
export function BeanEdit(props: { db?: JournalDB; decoder?: Decoder }) {
  const sync = useOptionalSync();
  const db = props.db ?? sync?.db ?? defaultDb;
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState<Form | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Saved, but a photo couldn't be read: show the notice, then leave. */
  const [savedId, setSavedId] = useState<ID | null>(null);
  const busy = useRef(false);
  /** A photo could not be read on an earlier (failed) save attempt; still tell the owner on success. */
  const photoFailedBefore = useRef(false);
  const roasters = useLiveQuery(async () => (await db.roasters.toArray()).filter((r) => r.deletedAt === null), [db]);

  useEffect(() => {
    let live = true;
    load(db, id).then((f) => live && setForm(f), () => live && setForm(null));
    return () => { live = false; };
  }, [db, id]);

  const leave = (beanId: ID) => (id && location.state?.fromBean ? navigate(-1) : navigate(`/beans/${beanId}`, { replace: true }));
  useEffect(() => {
    if (!savedId) return;
    const t = setTimeout(() => leave(savedId), 2400);
    return () => clearTimeout(t);
    // leave() only reads the route, which can't change while this screen shows the notice
  }, [savedId]);

  const close = () => (location.key === 'default' ? navigate(id ? `/beans/${id}` : '/cupboard', { replace: true }) : navigate(-1));
  const title = id ? 'Edit bean' : 'Add a bag';
  const header = (
    <div className="bar">
      <button type="button" className="link" onClick={close}>Close</button>
    </div>
  );
  if (form === null) {
    return <div className="log">{header}<h1>{title}</h1><p className="empty">That bean is not in your journal. <Link to="/cupboard">Back to the cupboard</Link></p></div>;
  }
  if (!form || !roasters) return <div className="log">{header}<h1>{title}</h1></div>;

  const set = (patch: Partial<Form>) => { setForm({ ...form, ...patch }); setError(null); };

  async function onSave() {
    if (!form || busy.current || notice) return;
    if (!form.roaster.trim() || !form.name.trim()) { setError(INCOMPLETE); return; }
    busy.current = true;
    setSaving(true);
    try {
      const photoIds: ID[] = [];
      const stored = new Map<File, ID | null>(); // null: could not be read, dropped
      try {
        for (const p of form.photos) {
          if (typeof p === 'string') { photoIds.push(p); continue; }
          try {
            const saved = (await savePhotoFromFile(db, p, props.decoder)).id;
            stored.set(p, saved);
            photoIds.push(saved);
          } catch (e) {
            if (!(e instanceof PhotoError)) throw e;
            stored.set(p, null);
            photoFailedBefore.current = true;
          }
        }
      } finally {
        // Written back so a retry after a later failure reuses the stored photos instead of saving them again.
        if (stored.size) {
          setForm((f) => (f ? {
            ...f,
            photos: f.photos.flatMap((p) => (typeof p === 'string' || !stored.has(p) ? [p] : stored.get(p) ? [stored.get(p)!] : [])),
          } : f));
        }
      }
      const photoFailed = photoFailedBefore.current;
      const roaster = await findOrCreateRoaster(db, form.roaster);
      const opt = (v: string) => v.trim() || undefined;
      const input: BeanInput = {
        ...(id ? { id } : {}),
        roasterId: roaster.id, name: form.name, origin: form.origin.trim(), process: form.process,
        roastLevel: form.roastLevel, roasterNotes: form.roasterNotes.trim(), photoIds,
        wouldRebuy: form.wouldRebuy, onHand: form.onHand,
        ...(opt(form.variety) ? { variety: opt(form.variety) } : {}),
        ...(form.roastDate ? { roastDate: form.roastDate } : {}),
        ...(opt(form.whereToBuy) ? { whereToBuy: opt(form.whereToBuy) } : {}),
        ...(opt(form.personalNotes) ? { personalNotes: opt(form.personalNotes) } : {}),
      };
      const saved = await saveBean(db, input);
      if (photoFailed) {
        setNotice(PHOTO_FAILED);
        setSavedId(saved.id);
      } else leave(saved.id);
    } catch (e) {
      console.error('Could not save the bean', e);
      setError(SAVE_FAILED);
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  return (
    <div className="log bean-edit">
      {header}
      <h1>{title}</h1>

      <BagPhotos photos={form.photos} onChange={(photos) => set({ photos })} />

      <section className="sec">
        <div className="lab"><span>Bean</span></div>
        <div className="bean__fields">
          <Combo
            label="Roaster" list="focus" placeholder="Roaster" defaultQuery={form.roaster}
            options={roasters.map((r) => ({ id: r.id, label: r.name }))}
            onQueryChange={(roaster) => set({ roaster })} onSelect={(o) => set({ roaster: o.label })}
          />
          <input
            className="field" aria-label="Bean name" placeholder="Bean name" autoComplete="off" value={form.name}
            onChange={(e) => set({ name: e.target.value })}
          />
        </div>
      </section>

      <Field label="Origin">
        {(fid) => <input id={fid} className="field" placeholder="e.g. Ethiopia" autoComplete="off" value={form.origin} onChange={(e) => set({ origin: e.target.value })} />}
      </Field>
      <Field label="Variety">
        {(fid) => <input id={fid} className="field" placeholder="e.g. Heirloom" autoComplete="off" value={form.variety} onChange={(e) => set({ variety: e.target.value })} />}
      </Field>
      <Chips label="Process" options={PROCESSES} value={form.process} onChange={(process) => set({ process })} />
      <Chips label="Roast" options={ROASTS} value={form.roastLevel} onChange={(roastLevel) => set({ roastLevel })} />
      <Field label="Roast date">
        {(fid) => <input id={fid} type="date" className="field field--date" value={form.roastDate} onChange={(e) => set({ roastDate: e.target.value })} />}
      </Field>
      <Field label="Roaster’s notes" hint="separate with commas">
        {(fid) => <input id={fid} className="field" placeholder="e.g. berry, chocolate, jasmine" autoComplete="off" value={form.roasterNotes} onChange={(e) => set({ roasterNotes: e.target.value })} />}
      </Field>
      <Field label="Where to buy">
        {(fid) => <input id={fid} className="field" placeholder="Web address or shop" autoComplete="off" inputMode="url" value={form.whereToBuy} onChange={(e) => set({ whereToBuy: e.target.value })} />}
      </Field>
      <Field label="Your notes">
        {(fid) => <textarea id={fid} placeholder="Anything to remember about this bag" value={form.personalNotes} onChange={(e) => set({ personalNotes: e.target.value })} />}
      </Field>

      <div className="toggles">
        <Switch
          variant="row" label="In my cupboard" hint={form.onHand ? 'You have a bag at home' : 'Not at home right now'}
          checked={form.onHand} onChange={(onHand) => set({ onHand })}
        />
        <Switch
          variant="row" label="Would rebuy" hint={form.wouldRebuy ? 'Marked to buy again' : 'Not marked'}
          checked={form.wouldRebuy} onChange={(wouldRebuy) => set({ wouldRebuy })}
        />
      </div>

      <div className="foot">
        {error && <p className="foot__msg" role="alert">{error}</p>}
        {notice && <p className="foot__msg" role="status">{notice}</p>}
        <button type="button" className="save" disabled={saving || !!notice} onClick={onSave}>
          {saving ? 'Saving…' : 'Save bean'}
        </button>
      </div>
    </div>
  );
}
