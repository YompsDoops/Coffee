import { useId } from 'react';

/**
 * An on/off switch (filled cream when on, approved style E). `mini`: the small switch + label used on
 * cupboard cards. `row`: a full-width row with a title, a hint that follows the state, and the switch.
 */
export function Switch({ checked, onChange, label, ariaLabel, hint, variant = 'mini' }: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  /** Accessible name when the visible label needs context (it should start with `label`). */
  ariaLabel?: string;
  hint?: string;
  variant?: 'mini' | 'row';
}) {
  const id = useId();
  if (variant === 'row') {
    return (
      <button
        type="button" role="switch" aria-checked={checked} className="toggle"
        aria-labelledby={`${id}-l`} aria-describedby={hint ? `${id}-h` : undefined} onClick={() => onChange(!checked)}
      >
        <span>
          <b id={`${id}-l`}>{label}</b>
          {hint && <small id={`${id}-h`}>{hint}</small>}
        </span>
        <span className="sw" aria-hidden="true" />
      </button>
    );
  }
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={ariaLabel} className="mini" onClick={() => onChange(!checked)}>
      <span className="sw" aria-hidden="true" />
      {label}
    </button>
  );
}
