import type { CSSProperties } from 'react';

/**
 * A 0–10 taste slider. Untouched is null (shown as "–", thumb dimmed at 0); tapping the name
 * clears it back to null. Track 6px in the taste colour, 22px cream thumb, serif value.
 */
export function Slider({ name, label, colour, value, onChange }: {
  name: string;
  label: string;
  colour: string;
  value: number | null;
  onChange: (v: number | null) => void;
}) {
  const id = `slider-${name}`;
  const set = (raw: string) => onChange(Math.max(0, Math.min(10, Math.round(Number(raw)))));
  return (
    <div className={`sl${value === null ? ' sl--unset' : ''}`} data-testid={id}>
      <button type="button" className="sl__name" aria-label={`Clear ${label.toLowerCase()}`} onClick={() => onChange(null)}>
        {label}
      </button>
      <input
        id={id}
        type="range"
        min={0}
        max={10}
        step={1}
        value={value ?? 0}
        aria-label={label}
        aria-valuetext={value === null ? 'not set' : String(value)}
        style={{ '--p': `${(value ?? 0) * 10}%`, '--sc': colour } as CSSProperties}
        onChange={(e) => set(e.target.value)}
        // Tapping the thumb where it already sits (0 while unset) fires no change event; count it as setting 0.
        onPointerUp={(e) => { if (value === null) set(e.currentTarget.value); }}
      />
      <output htmlFor={id} aria-hidden="true">{value ?? '–'}</output>
    </div>
  );
}
