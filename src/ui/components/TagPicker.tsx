import { Fragment, useId, useState, type CSSProperties, type FormEvent } from 'react';
import type { OptionRecord } from '../../db/schema';
import { FLAVOURS } from '../../db/seeds';
import { familyColour } from './FlavourTag';

const SEED_FAMILIES = Object.keys(FLAVOURS);
const norm = (s: string) => s.trim().toLowerCase();

function Tag({ tag, family, pressed, onClick }: { tag: string; family: string; pressed: boolean; onClick: () => void }) {
  return (
    <button
      type="button" className="ftag" aria-pressed={pressed} onClick={onClick}
      style={{ '--fc': familyColour(family) } as CSSProperties}
    >
      <i aria-hidden="true" />{tag}
    </button>
  );
}

/**
 * Flavour notes: one chip per family; tapping a family opens its tags in place. Chosen tags stay
 * visible after their family closes. "+ Add" creates the owner's own tag (via `onCreate`) and picks it.
 */
export function TagPicker({ options, selected, onChange, onCreate }: {
  options: OptionRecord[];
  selected: string[];
  onChange: (tags: string[]) => void;
  onCreate: (value: string, parent: string) => Promise<void>;
}) {
  const uid = useId();
  const [open, setOpen] = useState<string[]>([]);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [draftFamily, setDraftFamily] = useState('other');

  const byFamily = new Map<string, string[]>(SEED_FAMILIES.map((f) => [f, []]));
  const familyOf = new Map<string, string>();
  for (const o of options) {
    const fam = o.parent || 'other';
    if (!byFamily.has(fam)) byFamily.set(fam, []);
    byFamily.get(fam)!.push(o.value);
    familyOf.set(o.value, fam);
  }
  // Chosen tags that are no longer options still show (under "other") so they can be removed.
  for (const t of selected) if (!familyOf.has(t)) { familyOf.set(t, 'other'); byFamily.get('other')!.push(t); }

  const toggle = (t: string) => onChange(selected.includes(t) ? selected.filter((x) => x !== t) : [...selected, t]);
  const toggleFamily = (f: string) => {
    setOpen((o) => (o.includes(f) ? o.filter((x) => x !== f) : [...o, f]));
    setDraftFamily(f);
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    const value = draft.trim();
    if (!value) return;
    const existing = options.find((o) => norm(o.value) === norm(value));
    if (!existing) await onCreate(value, draftFamily);
    const tag = existing?.value ?? value;
    if (!selected.includes(tag)) onChange([...selected, tag]);
    setDraft('');
    setAdding(false);
  };

  return (
    <section className="sec" aria-labelledby={`${uid}-l`}>
      <div className="lab">
        <span id={`${uid}-l`}>Flavour notes</span>
        <button type="button" className="link" aria-expanded={adding} onClick={() => setAdding((a) => !a)}>+ Add</button>
      </div>
      {adding && (
        <form className="tag-add" onSubmit={add}>
          <input
            className="field" aria-label="New flavour" placeholder="e.g. rhubarb" value={draft} autoFocus
            onChange={(e) => setDraft(e.target.value)} enterKeyHint="done" autoComplete="off"
          />
          <select className="field" aria-label="Family" value={draftFamily} onChange={(e) => setDraftFamily(e.target.value)}>
            {[...byFamily.keys()].map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
          <button type="submit" className="btn-small" aria-label="Add flavour" disabled={!draft.trim()}>Add</button>
        </form>
      )}
      <div className="ftags">
        {[...byFamily.entries()].map(([family, tags]) => {
          const isOpen = open.includes(family);
          const shown = isOpen ? tags : tags.filter((t) => selected.includes(t));
          if (!tags.length) return null;
          return (
            <Fragment key={family}>
              <button
                type="button" className="ftag ftag--family" aria-expanded={isOpen} onClick={() => toggleFamily(family)}
                style={{ '--fc': familyColour(family) } as CSSProperties}
              >
                <i aria-hidden="true" />{family}
                <svg viewBox="0 0 12 12" aria-hidden="true"><path d={isOpen ? 'M3 7.5l3-3 3 3' : 'M3 4.5l3 3 3-3'} /></svg>
              </button>
              {shown.map((t) => (
                <Tag key={t} tag={t} family={family} pressed={selected.includes(t)} onClick={() => toggle(t)} />
              ))}
            </Fragment>
          );
        })}
      </div>
    </section>
  );
}
