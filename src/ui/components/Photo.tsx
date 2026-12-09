import type { ID } from '../../db/schema';
import { usePhotoUrl } from '../../photos/usePhotoUrl';
import { useFileUrl } from './PhotoInput';

/** A saved photo (by id) or a just-chosen file, filling its box (empty while it loads). */
export function Photo({ value, alt }: { value: ID | File; alt: string }) {
  const saved = usePhotoUrl(typeof value === 'string' ? value : null);
  const chosen = useFileUrl(value instanceof File ? value : null);
  const url = typeof value === 'string' ? saved : chosen;
  return url ? <img src={url} alt={alt} draggable={false} /> : null;
}
