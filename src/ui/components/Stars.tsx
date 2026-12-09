import { useRef, type KeyboardEvent } from 'react';

export const STAR_PATH = 'M12 2l2.9 6.6 7.1.6-5.4 4.7 1.6 7-6.2-3.7-6.2 3.7 1.6-7L2 9.2l7.1-.6z';

type Fill = 'full' | 'half' | 'empty';
const fillFor = (value: number, i: number): Fill => {
  const f = Math.max(0, Math.min(1, value - i));
  return f >= 1 ? 'full' : f > 0 ? 'half' : 'empty';
};

/** One star, filled from the left by `fill`. */
function StarShape({ fill }: { fill: Fill }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" data-fill={fill}>
      <path d={STAR_PATH} className="stars__off" />
      {fill !== 'empty' && (
        <path d={STAR_PATH} className="stars__on" style={fill === 'half' ? { clipPath: 'inset(0 50% 0 0)' } : undefined} />
      )}
    </svg>
  );
}

const label = (v: number) => `${v} star${v === 1 ? '' : 's'}`;

/**
 * Five stars with half steps. Read-only unless `onChange` is given; then each star has two tap
 * halves (left = x.5, right = x) in a radio group, and arrow keys move by half a star.
 */
export function Stars({ value, onChange, size = 'sm' }: { value: number; onChange?: (v: number) => void; size?: 'sm' | 'lg' }) {
  const group = useRef<HTMLDivElement>(null);
  const cls = `stars stars--${size}`;
  if (!onChange) {
    return (
      <span className={cls} role="img" aria-label={label(value)}>
        {[0, 1, 2, 3, 4].map((i) => (
          <span key={i} className="stars__star"><StarShape fill={fillFor(value, i)} /></span>
        ))}
      </span>
    );
  }

  // The checked radio is the tab stop; with no rating yet, the first one is.
  const focusValue = value >= 0.5 && value <= 5 ? value : 0.5;
  const onKeyDown = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 0.5 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -0.5 : 0;
    if (!step) return;
    e.preventDefault();
    const next = Math.max(0.5, Math.min(5, (value >= 0.5 ? value : 0) + step));
    onChange(next);
    group.current?.querySelector<HTMLElement>(`[data-value="${next}"]`)?.focus();
  };
  return (
    <div className={`${cls} stars--input`} role="radiogroup" aria-label="Rating" ref={group} onKeyDown={onKeyDown}>
      {[0, 1, 2, 3, 4].map((i) => (
        <span key={i} className="stars__star">
          <StarShape fill={fillFor(value, i)} />
          {[i + 0.5, i + 1].map((v) => (
            <button
              key={v}
              type="button"
              role="radio"
              aria-checked={value === v}
              aria-label={label(v)}
              tabIndex={v === focusValue ? 0 : -1}
              data-value={v}
              className={`stars__half stars__half--${v % 1 ? 'left' : 'right'}`}
              onClick={() => onChange(v)}
            />
          ))}
        </span>
      ))}
    </div>
  );
}
