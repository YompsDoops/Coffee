import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { db as defaultDb, type JournalDB } from '../../db/db';
import {
  deleteDrink, findOrCreatePlace, findOrCreateRoaster, lastUsedPlaceId, listBeans, listDrinks, listOptions,
  saveBean, saveDrink, saveOption, type BeanView, type DrinkInput,
} from '../../db/repo';
import type { Drink, ID, OptionRecord, Place, Sliders } from '../../db/schema';
import { HOME_PLACE_ID } from '../../db/seeds';
import { addGuideDrinkToTypes, findGuideDrink } from '../../guide/drinkGuide';
import { PhotoError, savePhotoFromFile, type Decoder } from '../../photos/resize';
import { useOptionalSync } from '../../sync/SyncProvider';
import { BeanCover } from '../components/BeanCover';
import { Combo, type ComboOption } from '../components/Combo';
import { FlavourTag, flavourParents } from '../components/FlavourTag';
import { PhotoInput, type PhotoValue } from '../components/PhotoInput';
import { RadarChart, TASTE_AXES } from '../components/RadarChart';
import { Slider } from '../components/Slider';
import { Stars } from '../components/Stars';
import { TagPicker } from '../components/TagPicker';

export const PHOTO_FAILED = "Couldn't read that photo — saved without it.";
const NEW_BEAN_INCOMPLETE = 'Add the roaster and the bean name, or choose Unknown bean.';
const SAVE_FAILED = "Couldn't save. Please try again.";
const LOCALE = 'en-GB';
const NO_SLIDERS: Sliders = { acidity: null, sweetness: null, body: null, bitterness: null };

type PlaceChoice = { id: ID } | { newName: string };
type BeanChoice =
  | { kind: 'none' }
  | { kind: 'existing'; id: ID }
  /** `photo` becomes the saved photo's id once Save has stored it (so a retry does not store it twice). */
  | { kind: 'new'; roaster: string; name: string; photo: PhotoValue }
  | { kind: 'unknown'; label: string };

interface Form {
  drinkType: string;
  milk: string | null;
  place: PlaceChoice;
  placeIsLastUsed: boolean;
  bean: BeanChoice;
  sliders: Sliders;
  tags: string[];
  notes: string;
  photo: PhotoValue;
  rating: number;
}

const norm = (s: string) => s.trim().toLowerCase();

const fileKeys = new WeakMap<File, number>();
let nextFileKey = 0;
/** A comparable form: chosen files by identity (JSON would turn every File into {}). */
const formKey = (f: Form) =>
  JSON.stringify(f, (_k, v: unknown) => {
    if (!(v instanceof File)) return v;
    if (!fileKeys.has(v)) fileKeys.set(v, ++nextFileKey);
    return `file:${fileKeys.get(v)}`;
  });
const capitalise = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const stamp = (t: number) => {
  const d = new Date(t);
  const day = d.toLocaleDateString(LOCALE, { weekday: 'short', day: 'numeric', month: 'short' }).replace(',', '');
  return `${day} · ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** The starting form: the drink being edited, or defaults (last place and type used) plus any guide prefill. */
async function initialForm(db: JournalDB, id: ID | undefined, params: URLSearchParams): Promise<{ form: Form; drink: Drink | null } | null> {
  if (id) {
    const d = await db.drinks.get(id);
    if (!d || d.deletedAt !== null) return null;
    return {
      drink: d,
      form: {
        drinkType: d.drinkType, milk: d.milk ?? null, place: { id: d.placeId }, placeIsLastUsed: false,
        bean: d.beanId ? { kind: 'existing', id: d.beanId } : d.unknownBeanLabel !== undefined
          ? { kind: 'unknown', label: d.unknownBeanLabel } : { kind: 'none' },
        sliders: { ...NO_SLIDERS, ...d.sliders }, tags: [...d.flavourTags], notes: d.notes, photo: d.photoId ?? null,
        rating: d.rating,
      },
    };
  }
  const [placeId, [latest], types] = await Promise.all([lastUsedPlaceId(db), listDrinks(db), listOptions(db, 'drinkType')]);
  let drinkType = latest?.drinkType ?? '';
  const wanted = params.get('type');
  if (wanted) {
    const known = types.find((t) => norm(t.value) === norm(wanted))?.value ?? findGuideDrink(wanted)?.name;
    if (known) drinkType = known;
  }
  let bean: BeanChoice = { kind: 'none' };
  const beanId = params.get('bean');
  if (beanId) {
    const b = await db.beans.get(beanId);
    if (b && b.deletedAt === null) bean = { kind: 'existing', id: b.id };
  }
  return {
    drink: null,
    form: {
      drinkType, milk: null, place: { id: placeId }, placeIsLastUsed: !!latest, bean,
      sliders: { ...NO_SLIDERS }, tags: [], notes: '', photo: null, rating: 0,
    },
  };
}

/** Height of the on-screen keyboard over the layout viewport, so the Save footer can sit above it. */
function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    vv.addEventListener('resize', update);
    vv.addEventListener('scroll', update);
    update();
    return () => {
      vv.removeEventListener('resize', update);
      vv.removeEventListener('scroll', update);
    };
  }, []);
  return inset;
}

function Section({ label, action, children, group }: { label: string; action?: ReactNode; children: ReactNode; group?: boolean }) {
  const id = useId();
  return (
    <section className="sec" aria-labelledby={id}>
      <div className="lab"><span id={id}>{label}</span>{action}</div>
      {group ? <div className="row" role="group" aria-labelledby={id}>{children}</div> : children}
    </section>
  );
}

function Chip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" className="chip" aria-pressed={pressed} onClick={onClick}>{children}</button>;
}

/** Drink type chips in one scrolling row; the chosen one is scrolled into view. */
function DrinkTypes({ types, value, onChange }: { types: string[]; value: string; onChange: (v: string) => void }) {
  const row = useRef<HTMLDivElement>(null);
  const [centred, setCentred] = useState(false);
  useEffect(() => {
    if (centred || !value || !row.current) return;
    const el = row.current.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (el) row.current.scrollLeft = el.offsetLeft - (row.current.clientWidth - el.offsetWidth) / 2;
    setCentred(true);
  }, [value, centred]);
  const id = useId();
  return (
    <section className="sec" aria-labelledby={id}>
      <div className="lab"><span id={id}>Drink</span></div>
      <div className="row" role="group" aria-labelledby={id} ref={row}>
        {types.map((t) => <Chip key={t} pressed={norm(t) === norm(value)} onClick={() => onChange(t)}>{capitalise(t)}</Chip>)}
      </div>
    </section>
  );
}

const ChangeButton = ({ what, onClick, open }: { what: string; onClick: () => void; open: boolean }) => (
  <button type="button" className="link" aria-label={open ? `Cancel changing ${what}` : `Change ${what}`} onClick={onClick}>
    {open ? 'Cancel' : 'Change'}
  </button>
);

function PlaceView({ place, isNew, lastUsed }: { place: { name: string; kind: Place['kind'] }; isNew: boolean; lastUsed: boolean }) {
  const note = isNew ? 'Café · new'
    : place.kind === 'home' ? (lastUsed ? 'last used' : '')
    : lastUsed ? 'Café · last used' : 'Café';
  return (
    <div className="place">
      <i className="dot" aria-hidden="true" />
      <div>{place.name}{note && <small>{note}</small>}</div>
    </div>
  );
}

function BeanView({ bean, parents }: { bean: BeanView; parents: Map<string, string> }) {
  const meta = [bean.roasterName, bean.origin, bean.process !== 'unknown' && capitalise(bean.process),
    bean.roastLevel !== 'unknown' && capitalise(bean.roastLevel.replace('-', ' '))].filter(Boolean).join(' · ');
  const notes = bean.roasterNotes.split(/[,;\n·]+/).map((s) => s.trim()).filter(Boolean);
  return (
    <div className="bean">
      <div className="bag"><BeanCover bean={bean} size="fill" /></div>
      <div>
        <h2>{bean.name}</h2>
        <p className="meta">{meta}</p>
        {notes.length > 0 && (
          <>
            <p className="says">Roaster’s notes</p>
            <div className="tags">{notes.map((n) => <FlavourTag key={n} tag={n} parent={parents.get(n.toLowerCase())} />)}</div>
          </>
        )}
      </div>
    </div>
  );
}

function NewBeanForm({ value, roasters, onChange }: {
  value: Extract<BeanChoice, { kind: 'new' }>;
  roasters: ComboOption[];
  onChange: (v: Extract<BeanChoice, { kind: 'new' }>) => void;
}) {
  return (
    <div className="bean bean--form">
      <PhotoInput
        label="Bag photo" alt="Your photo of the bag" removeLabel="Remove bag photo" value={value.photo}
        onChange={(photo) => onChange({ ...value, photo })}
      />
      <div className="bean__fields">
        <Combo
          label="Roaster" list="focus" options={roasters} defaultQuery={value.roaster} placeholder="Roaster"
          onQueryChange={(roaster) => onChange({ ...value, roaster })} onSelect={() => undefined}
        />
        <input
          className="field" aria-label="Bean name" placeholder="Bean name" value={value.name} autoComplete="off"
          onChange={(e) => onChange({ ...value, name: e.target.value })}
        />
        <p className="hint">Origin, process and roast can wait for the bean page.</p>
      </div>
    </div>
  );
}

function UnknownBean({ label, onChange }: { label: string; onChange: (label: string) => void }) {
  return (
    <div className="bean bean--form">
      <div className="bag bag--unknown" aria-hidden="true">?</div>
      <div className="bean__fields">
        <h2>Unknown bean</h2>
        <input
          className="field" aria-label="Bean label" placeholder="e.g. house espresso" value={label} autoComplete="off"
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </div>
  );
}

/** Log a new drink (/log) or edit one (/log/:id). Full screen, Save pinned above the keyboard. */
export function LogDrink(props: { db?: JournalDB; decoder?: Decoder }) {
  const sync = useOptionalSync();
  const db = props.db ?? sync?.db ?? defaultDb;
  const { id } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const keyboard = useKeyboardInset();

  const [loaded, setLoaded] = useState<{ form: Form; drink: Drink | null } | null | undefined>(undefined);
  const [form, setForm] = useState<Form | null>(null);
  const [picker, setPicker] = useState<'place' | 'bean' | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [now] = useState(() => Date.now());
  /** A photo could not be read on an earlier (failed) save attempt; still tell the owner on success. */
  const photoFailedBefore = useRef(false);

  useEffect(() => {
    let live = true;
    initialForm(db, id, params).then((r) => {
      if (!live) return;
      setLoaded(r);
      setForm(r?.form ?? null);
    }, () => live && setLoaded(null));
    return () => { live = false; };
    // Load once per drink (params deliberately left out): later query changes must not reset the form.
  }, [db, id]);

  const types = useLiveQuery(() => listOptions(db, 'drinkType'), [db]);
  const milks = useLiveQuery(() => listOptions(db, 'milk'), [db]);
  const flavours = useLiveQuery(() => listOptions(db, 'flavourTag'), [db]);
  const places = useLiveQuery(async () => (await db.places.toArray()).filter((p) => p.deletedAt === null), [db]);
  const beans = useLiveQuery(() => listBeans(db), [db]);
  const roasters = useLiveQuery(async () => (await db.roasters.toArray()).filter((r) => r.deletedAt === null), [db]);
  const parents = useMemo(() => flavourParents(flavours), [flavours]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => navigate('/', { replace: true }), 2400);
    return () => clearTimeout(t);
  }, [notice, navigate]);

  const leave = () => (location.key === 'default' ? navigate('/') : navigate(-1));
  // Closing an unsaved, changed form asks first; an untouched (or already saved) one closes at once.
  const dirty = !!form && !!loaded && !notice && formKey(form) !== formKey(loaded.form);
  const close = () => {
    if (dirty && !window.confirm('Discard this drink?')) return;
    leave();
  };
  const editing = !!id;
  const title = editing ? 'Edit drink' : 'New drink';
  const header = (
    <div className="bar">
      <button type="button" className="link" onClick={close}>Close</button>
      <span>{stamp(loaded?.drink?.at ?? now)}</span>
    </div>
  );

  if (loaded === null) {
    return (
      <div className="log">
        {header}
        <h1>{title}</h1>
        <p className="empty">That drink is not in your journal. <Link to="/">Back to the journal</Link></p>
      </div>
    );
  }
  if (!loaded || !form || !types || !milks || !flavours || !places || !beans || !roasters) {
    return <div className="log">{header}<h1>{title}</h1></div>;
  }

  const set = (patch: Partial<Form>) => { setForm((f) => (f ? { ...f, ...patch } : f)); setError(null); };
  const typeValues = types.map((t) => t.value);
  const chips = typeValues.some((t) => norm(t) === norm(form.drinkType)) || !form.drinkType
    ? typeValues : [form.drinkType, ...typeValues];
  const typeOption: OptionRecord | undefined = types.find((t) => norm(t.value) === norm(form.drinkType));
  const hasMilk = !!form.drinkType && (typeOption?.hasMilk ?? findGuideDrink(form.drinkType)?.hasMilk ?? false);

  const placeRec = 'id' in form.place ? places.find((p) => p.id === (form.place as { id: ID }).id) : undefined;
  const placeShown = 'newName' in form.place
    ? { name: form.place.newName, kind: 'cafe' as const }
    : placeRec ?? { name: 'Home', kind: 'home' as const };
  const placeOptions: ComboOption[] = [...places]
    .sort((a, b) => (a.id === HOME_PLACE_ID ? -1 : b.id === HOME_PLACE_ID ? 1 : a.name.localeCompare(b.name)))
    .map((p) => ({ id: p.id, label: p.name }));

  const beanOptions: ComboOption[] = [...beans]
    .sort((a, b) => Number(b.onHand) - Number(a.onHand) || a.name.localeCompare(b.name))
    .map((b) => ({ id: b.id, label: `${b.name} · ${b.roasterName}` }));
  const beanActions: ComboOption[] = [{ id: 'new', label: '+ New bean' }, { id: 'unknown', label: 'Unknown bean' }];
  const chosenBean = form.bean.kind === 'existing' ? beans.find((b) => b.id === (form.bean as { id: ID }).id) : undefined;

  const canSave = !!form.drinkType && form.rating >= 0.5 && !saving && !notice;

  async function savePhoto(file: File): Promise<ID | null> {
    try {
      return (await savePhotoFromFile(db, file, props.decoder)).id;
    } catch (e) {
      if (e instanceof PhotoError) return null;
      throw e;
    }
  }

  async function onSave() {
    if (!form || !canSave) return;
    const { bean } = form;
    if (bean.kind === 'new' && (!bean.roaster.trim() || !bean.name.trim())) {
      setError(NEW_BEAN_INCOMPLETE);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      let photoFailed = false;
      const place = 'id' in form.place
        ? await db.places.get(form.place.id) ?? await db.places.get(HOME_PLACE_ID)
        : await findOrCreatePlace(db, form.place.newName);
      const placeId = place?.id ?? HOME_PLACE_ID;

      let beanId: ID | null = null;
      let unknownBeanLabel: string | undefined;
      if (bean.kind === 'existing') beanId = bean.id;
      if (bean.kind === 'unknown') unknownBeanLabel = bean.label.trim() || undefined;
      if (bean.kind === 'new') {
        const roaster = await findOrCreateRoaster(db, bean.roaster);
        let bagId = typeof bean.photo === 'string' ? bean.photo : null;
        if (bean.photo instanceof File) {
          bagId = await savePhoto(bean.photo);
          if (!bagId) photoFailed = photoFailedBefore.current = true;
          // Written back so a retry after a later failure reuses this photo instead of storing it again.
          const kept = bagId;
          setForm((f) => (f && f.bean.kind === 'new' ? { ...f, bean: { ...f.bean, photo: kept } } : f));
        }
        const saved = await saveBean(db, {
          roasterId: roaster.id, name: bean.name, origin: '', process: 'unknown', roastLevel: 'unknown',
          roasterNotes: '', photoIds: bagId ? [bagId] : [], wouldRebuy: false, onHand: place?.kind === 'home',
        });
        beanId = saved.id;
        // A retry reuses this bean rather than creating a second one.
        setForm((f) => (f ? { ...f, bean: { kind: 'existing', id: saved.id } } : f));
      }

      let photoId: ID | null = typeof form.photo === 'string' ? form.photo : null;
      if (form.photo instanceof File) {
        photoId = await savePhoto(form.photo);
        if (!photoId) photoFailed = photoFailedBefore.current = true;
        const kept = photoId;
        setForm((f) => (f ? { ...f, photo: kept } : f));
      }
      if (photoFailedBefore.current) photoFailed = true;

      let drinkType = typeOption?.value ?? form.drinkType;
      if (!typeOption) {
        const guide = findGuideDrink(form.drinkType);
        if (guide) drinkType = (await addGuideDrinkToTypes(db, guide)).value;
      }

      const input: DrinkInput = {
        ...(loaded?.drink ? { id: loaded.drink.id } : {}),
        at: loaded?.drink?.at ?? Date.now(),
        placeId, drinkType, beanId,
        ...(unknownBeanLabel !== undefined ? { unknownBeanLabel } : {}),
        ...(hasMilk && form.milk ? { milk: form.milk } : {}),
        sliders: form.sliders, flavourTags: form.tags, notes: form.notes.trim(), rating: form.rating, photoId,
      };
      await saveDrink(db, input);
      if (photoFailed) setNotice(PHOTO_FAILED);
      else navigate('/', { replace: true });
    } catch (e) {
      console.error('Could not save the drink', e);
      setError(SAVE_FAILED);
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!loaded?.drink) return;
    await deleteDrink(db, loaded.drink.id);
    navigate('/', { replace: true });
  }

  async function createTag(value: string, parent: string) {
    const order = (flavours ?? []).reduce((m, o) => Math.max(m, o.order), -1) + 1;
    await saveOption(db, { kind: 'flavourTag', value, parent, hidden: false, order });
  }

  return (
    <div className="log">
      {header}
      <h1>{title}</h1>

      <DrinkTypes types={chips} value={form.drinkType} onChange={(drinkType) => set({ drinkType })} />

      {hasMilk && (
        <Section label="Milk" group>
          {milks.map((m) => (
            <Chip key={m.id} pressed={form.milk === m.value} onClick={() => set({ milk: form.milk === m.value ? null : m.value })}>
              {capitalise(m.value)}
            </Chip>
          ))}
        </Section>
      )}

      <Section label="Where" action={<ChangeButton what="place" open={picker === 'place'} onClick={() => setPicker(picker === 'place' ? null : 'place')} />}>
        {picker === 'place' ? (
          <Combo
            label="Place" placeholder="Home or a café" options={placeOptions} onCancel={() => setPicker(null)}
            onSelect={(o) => { set({ place: { id: o.id }, placeIsLastUsed: false }); setPicker(null); }}
            onCreate={(name) => {
              const match = places.find((p) => norm(p.name) === norm(name));
              set({ place: match ? { id: match.id } : { newName: name }, placeIsLastUsed: false });
              setPicker(null);
            }}
          />
        ) : (
          <PlaceView place={placeShown} isNew={'newName' in form.place} lastUsed={form.placeIsLastUsed} />
        )}
      </Section>

      <Section label="Bean" action={<ChangeButton what="bean" open={picker === 'bean'} onClick={() => setPicker(picker === 'bean' ? null : 'bean')} />}>
        {picker === 'bean' ? (
          <Combo
            label="Bean" placeholder="Search your beans" options={beanOptions} actions={beanActions}
            onCancel={() => setPicker(null)}
            onSelect={(o) => {
              setPicker(null);
              if (o.id === 'new') set({ bean: { kind: 'new', roaster: '', name: '', photo: null } });
              else if (o.id === 'unknown') set({ bean: { kind: 'unknown', label: '' } });
              else set({ bean: { kind: 'existing', id: o.id } });
            }}
          />
        ) : form.bean.kind === 'new' ? (
          <NewBeanForm
            value={form.bean} roasters={roasters.map((r) => ({ id: r.id, label: r.name }))}
            onChange={(bean) => set({ bean })}
          />
        ) : form.bean.kind === 'unknown' ? (
          <UnknownBean label={form.bean.label} onChange={(label) => set({ bean: { kind: 'unknown', label } })} />
        ) : chosenBean ? (
          <BeanView bean={chosenBean} parents={parents} />
        ) : (
          <button type="button" className="addrow" onClick={() => setPicker('bean')}>Choose a bean</button>
        )}
      </Section>

      <Section label="Taste" action={<span className="lab__hint">tap a name to clear</span>}>
        <div className="taste">
          <RadarChart size={176} series={[{ label: 'This drink', values: form.sliders, tone: 'primary' }]} />
          <div>
            {TASTE_AXES.map((a) => (
              <Slider
                key={a.key} name={a.key} label={a.label} colour={a.colour} value={form.sliders[a.key]}
                onChange={(v) => set({ sliders: { ...form.sliders, [a.key]: v } })}
              />
            ))}
          </div>
        </div>
      </Section>

      <TagPicker options={flavours} selected={form.tags} onChange={(tags) => set({ tags })} onCreate={createTag} />

      <section className="sec">
        <div className="lab"><label htmlFor="log-notes">Notes</label></div>
        <textarea id="log-notes" value={form.notes} placeholder="What did it remind you of?" onChange={(e) => set({ notes: e.target.value })} />
      </section>

      <Section label="Photo">
        <PhotoInput
          label="Add a photo" alt="Your photo of the drink" removeLabel="Remove photo" value={form.photo}
          onChange={(photo) => set({ photo })}
        />
      </Section>

      <Section label="Rating">
        <div className="rate">
          <Stars size="lg" value={form.rating} onChange={(rating) => set({ rating })} />
          <b aria-hidden="true">{form.rating || '–'}</b>
        </div>
      </Section>

      {editing && (
        <section className="sec delete">
          {confirmDelete ? (
            <div className="delete__confirm" role="group" aria-label="Delete this drink?">
              <span>Delete this drink?</span>
              <button type="button" className="btn-small btn-small--danger" onClick={onDelete}>Yes, delete</button>
              <button type="button" className="link" onClick={() => setConfirmDelete(false)}>Keep</button>
            </div>
          ) : (
            <button type="button" className="link link--danger" onClick={() => setConfirmDelete(true)}>Delete drink</button>
          )}
        </section>
      )}

      <div className="foot" style={keyboard ? { bottom: keyboard } : undefined}>
        {error && <p className="foot__msg" role="alert">{error}</p>}
        {notice && <p className="foot__msg" role="status">{notice}</p>}
        <button type="button" className="save" disabled={!canSave} onClick={onSave}>
          {saving ? 'Saving…' : 'Save to journal'}
        </button>
      </div>
    </div>
  );
}
