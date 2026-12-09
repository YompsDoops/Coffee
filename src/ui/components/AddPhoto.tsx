/**
 * A dashed camera tile that picks one photo. No `capture` attribute (R19): Android then offers the
 * camera or the gallery, so a photo taken earlier (e.g. at a café) can be attached.
 */
export function AddPhoto({ label, onFile, className = 'add', text }: {
  label: string;
  onFile: (file: File) => void;
  className?: string;
  /** Visible words beside the camera (the bean page tile shows the icon only). */
  text?: string;
}) {
  return (
    <label className={className}>
      <input
        className="sr-only" type="file" accept="image/*" aria-label={label}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
        <circle cx="12" cy="13" r="3.5" />
      </svg>
      {text && <span aria-hidden="true">{text}</span>}
    </label>
  );
}
