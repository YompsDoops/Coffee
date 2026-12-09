import { useId, useState, type KeyboardEvent } from 'react';

export interface ComboOption { id: string; label: string; hint?: string }

const CREATE = '\u0000create';
const norm = (s: string) => s.trim().toLowerCase();

/**
 * A text box with a list of matching choices (ARIA combobox + listbox). Typing filters `options`;
 * when `onCreate` is given and the text matches no option, "+ Add “text”" is offered. `actions`
 * (e.g. "+ New bean") are always listed last and are not filtered.
 * `list="always"` keeps the list open (a picker panel); `list="focus"` shows it only while typing.
 */
export function Combo({
  label, options, onSelect, onCreate, actions = [], defaultQuery = '', onQueryChange, placeholder,
  autoFocus = false, onCancel, list = 'always',
}: {
  label: string;
  options: ComboOption[];
  onSelect: (option: ComboOption) => void;
  onCreate?: (text: string) => void;
  actions?: ComboOption[];
  defaultQuery?: string;
  onQueryChange?: (text: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  onCancel?: () => void;
  list?: 'always' | 'focus';
}) {
  const uid = useId();
  const [query, setQuery] = useState(defaultQuery);
  const [active, setActive] = useState(-1);
  const [focused, setFocused] = useState(false);

  const q = norm(query);
  const matches = q
    ? options.filter((o) => norm(`${o.label} ${o.hint ?? ''}`).includes(q))
    : options;
  const canCreate = !!onCreate && !!q && !options.some((o) => norm(o.label) === q);
  const items: ComboOption[] = [
    ...matches,
    ...(canCreate ? [{ id: CREATE, label: `+ Add “${query.trim()}”` }] : []),
    ...actions,
  ];
  const typedOnly = list === 'focus' && (!focused || (!q && !actions.length));
  const open = items.length > 0 && !typedOnly;

  const choose = (o: ComboOption) => {
    if (o.id === CREATE) onCreate?.(query.trim());
    else {
      if (list === 'focus') { setQuery(o.label); onQueryChange?.(o.label); setFocused(false); }
      onSelect(o);
    }
    setActive(-1);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!items.length) return;
      const step = e.key === 'ArrowDown' ? 1 : -1;
      setActive((a) => (a + step + items.length) % items.length);
    } else if (e.key === 'Enter') {
      const pick = items[active] ?? (canCreate ? items[matches.length] : matches.length === 1 ? matches[0] : undefined);
      if (pick && open) { e.preventDefault(); choose(pick); }
    } else if (e.key === 'Escape') {
      if (list === 'focus' && open) setFocused(false);
      else onCancel?.();
    }
  };

  const optionId = (i: number) => `${uid}-o${i}`;
  return (
    <div className={`combo combo--${list}`}>
      <input
        className="field"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={`${uid}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && active >= 0 ? optionId(active) : undefined}
        // The picker opens because the user asked to change this value, so focus goes straight to it.
        autoFocus={autoFocus}
        value={query}
        placeholder={placeholder}
        autoComplete="off"
        enterKeyHint="done"
        onChange={(e) => { setQuery(e.target.value); setActive(-1); onQueryChange?.(e.target.value); }}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyDown={onKeyDown}
      />
      {open && (
        <ul className="combo__list" role="listbox" id={`${uid}-list`} aria-label={label}>
          {items.map((o, i) => (
            <li
              key={o.id}
              id={optionId(i)}
              role="option"
              aria-selected={i === active}
              className={o.id === CREATE || actions.includes(o) ? 'combo__action' : undefined}
              // Keep focus in the text box so the list is not closed by blur before the tap lands.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(o)}
            >
              {o.label}
              {o.hint && <small> {o.hint}</small>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
