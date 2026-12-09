import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import type { JournalDB } from '../../db/db';
import { saveOption } from '../../db/repo';
import type { OptionRecord } from '../../db/schema';
import { FLAVOURS } from '../../db/seeds';
import { DRINK_GUIDE, addGuideDrinkToTypes } from '../../guide/drinkGuide';
import { useSync } from '../../sync/SyncProvider';
import { familyColour } from '../components/FlavourTag';

type Kind = OptionRecord['kind'];

const KINDS: Record<Kind, { title: string; singular: string; placeholder: string }> = {
  drinkType: { title: 'Drink types', singular: 'drink type', placeholder: 'New drink type' },
  flavourTag: { title: 'Flavour notes', singular: 'flavour note', placeholder: 'New flavour note' },
  milk: { title: 'Milk', singular: 'milk', placeholder: 'New milk' },
};

const norm = (s: string) => s.trim().toLowerCase();

function toInput(o: OptionRecord, patch: Partial<OptionRecord>) {
  const { createdAt: _c, updatedAt: _u, deletedAt: _d, ...rest } = o;
  void _c; void _u; void _d;
  return { ...rest, ...patch };
}

function OptionRow({ o, db }: { o: OptionRecord; db: JournalDB }) {
  return (
    <div className={`srow${o.hidden ? ' srow--hidden' : ''}`}>
      <span>
        {o.value}
        {o.hidden && <small>Hidden</small>}
      </span>
      <button
        type="button" className="btn" aria-label={`${o.hidden ? 'Unhide' : 'Hide'} ${o.value}`}
        onClick={() => void saveOption(db, toInput(o, { hidden: !o.hidden }))}
      >
        {o.hidden ? 'Unhide' : 'Hide'}
      </button>
    </div>
  );
}

function AddForm({ kind, options, db }: { kind: Kind; options: OptionRecord[]; db: JournalDB }) {
  const [value, setValue] = useState('');
  const [family, setFamily] = useState<string | null>(null);
  const [hasMilk, setHasMilk] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = KINDS[kind];
  const families = [...new Set([...Object.keys(FLAVOURS), ...options.map((o) => o.parent).filter((p): p is string => !!p)])];
  const ready = value.trim() !== '' && (kind !== 'flavourTag' || family !== null);

  const add = async () => {
    const v = value.trim();
    if (!v) return;
    const dupe = options.find((o) => norm(o.value) === norm(v));
    if (dupe) {
      setError(dupe.hidden ? `"${dupe.value}" is already in your list, hidden. Unhide it below.` : `"${dupe.value}" is already in your list.`);
      return;
    }
    const order = options.reduce((m, o) => Math.max(m, o.order), -1) + 1;
    await saveOption(db, {
      kind, value: v, hidden: false, order,
      ...(kind === 'flavourTag' ? { parent: family! } : {}),
      ...(kind === 'drinkType' ? { hasMilk } : {}),
    });
    setValue('');
    setFamily(null);
    setHasMilk(false);
    setError(null);
  };

  return (
    <form className="settings-add" onSubmit={(e) => { e.preventDefault(); void add(); }}>
      <div className="tag-add">
        <input
          className="field" value={value} placeholder={copy.placeholder} aria-label={`New ${copy.singular}`}
          onChange={(e) => { setValue(e.target.value); setError(null); }}
        />
        <button type="submit" className="btn-small" disabled={!ready}>Add</button>
      </div>
      {kind === 'flavourTag' && (
        <div className="row" role="group" aria-label="Family">
          {families.map((f) => (
            <button key={f} type="button" className="chip" aria-pressed={family === f} onClick={() => setFamily(f)}>{f}</button>
          ))}
        </div>
      )}
      {kind === 'drinkType' && (
        <div className="row">
          <button type="button" className="chip" aria-pressed={hasMilk} onClick={() => setHasMilk(!hasMilk)}>With milk</button>
        </div>
      )}
      {error && <p className="settings-error" role="alert">{error}</p>}
    </form>
  );
}

function GuideDrinks({ options, db }: { options: OptionRecord[]; db: JournalDB }) {
  const missing = DRINK_GUIDE.filter((g) => !options.some((o) => norm(o.value) === norm(g.name)));
  if (missing.length === 0) return null;
  return (
    <section>
      <h2 className="lab sec settings-lab">From the drink guide</h2>
      <div className="list">
        {missing.map((g) => (
          <div className="srow" key={g.id}>
            <span>{g.name}<small>{g.hasMilk ? 'With milk' : 'No milk'}</small></span>
            <button
              type="button" className="btn cream" aria-label={`Add ${g.name}`}
              onClick={() => void addGuideDrinkToTypes(db, g).then((rec) => {
                if (rec.hidden) return saveOption(db, toInput(rec, { hidden: false }));
              })}
            >
              Add
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}

/** Every option of one kind, with hide/unhide and an add field. Seeded entries can be hidden, never deleted. */
export function SettingsList() {
  const { kind } = useParams();
  const { db } = useSync();
  const valid = kind === 'drinkType' || kind === 'flavourTag' || kind === 'milk';
  const options = useLiveQuery(
    async () => (valid ? (await db.options.toArray()).filter((o) => o.kind === kind && o.deletedAt === null).sort((a, b) => a.order - b.order) : []),
    [db, kind, valid],
  );
  if (!valid) return <Navigate to="/settings" replace />;
  const copy = KINDS[kind];
  const list = options ?? [];

  const groups: { name: string; items: OptionRecord[] }[] =
    kind === 'flavourTag'
      ? [...new Set([...Object.keys(FLAVOURS), ...list.map((o) => o.parent ?? 'other')])]
          .map((name) => ({ name, items: list.filter((o) => (o.parent ?? 'other') === name) }))
          .filter((g) => g.items.length > 0)
      : [{ name: '', items: list }];

  return (
    <>
      <div className="bar">
        <Link className="link" to="/settings">‹ Settings</Link>
        <span>Espresso Journal</span>
      </div>
      <h1>{copy.title}</h1>
      <AddForm kind={kind} options={list} db={db} />
      {kind === 'drinkType' && <GuideDrinks options={list} db={db} />}
      {groups.map((g) => (
        <section key={g.name || 'all'} aria-label={g.name || copy.title}>
          {g.name && (
            <h2 className="lab sec settings-lab settings-family" style={{ '--c': familyColour(g.name) } as React.CSSProperties}>
              {g.name}
            </h2>
          )}
          <div className="list">
            {g.items.map((o) => <OptionRow key={o.id} o={o} db={db} />)}
          </div>
        </section>
      ))}
    </>
  );
}
