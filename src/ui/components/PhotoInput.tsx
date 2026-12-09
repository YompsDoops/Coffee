import { useEffect, useState } from 'react';
import type { ID } from '../../db/schema';
import { usePhotoUrl } from '../../photos/usePhotoUrl';

/** A newly chosen file, a saved photo's id, or nothing. */
export type PhotoValue = File | ID | null;

/** Object URL for a chosen (not yet saved) file, revoked when it changes or unmounts. */
export function useFileUrl(file: File | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!file) { setUrl(null); return; }
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  return url;
}

/**
 * A dashed "add a photo" tile (as on the bean page strip). Once a photo is chosen it shows a
 * thumbnail with Remove. `capture` opens the back camera directly (bag photos).
 */
export function PhotoInput({ label, alt, removeLabel, value, onChange, capture = false }: {
  label: string;
  alt: string;
  removeLabel: string;
  value: PhotoValue;
  onChange: (file: File | null) => void;
  capture?: boolean;
}) {
  const fileUrl = useFileUrl(value instanceof File ? value : null);
  const savedUrl = usePhotoUrl(typeof value === 'string' ? value : null);
  const url = value instanceof File ? fileUrl : savedUrl;

  if (value) {
    return (
      <div className="photo-in">
        <div className="photo-in__thumb">{url && <img src={url} alt={alt} draggable={false} />}</div>
        <button type="button" className="link" onClick={() => onChange(null)} aria-label={removeLabel}>
          Remove
        </button>
      </div>
    );
  }
  return (
    <div className="photo-in">
      <label className="photo-in__add">
        <input
          className="sr-only"
          type="file"
          accept="image/*"
          {...(capture ? { capture: 'environment' as const } : {})}
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) onChange(f);
          }}
        />
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
          <path d="M12 5v14M5 12h14" />
        </svg>
        <span>{label}</span>
      </label>
    </div>
  );
}
