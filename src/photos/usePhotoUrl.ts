import { useEffect, useState } from 'react';
import { db } from '../db/db';
import type { ID } from '../db/schema';

export function usePhotoUrl(photoId: ID | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    setUrl(null);
    if (!photoId) return;
    let cancelled = false;
    let created: string | null = null;
    db.photoBlobs.get(photoId).then((row) => {
      if (cancelled || !row) return;
      created = URL.createObjectURL(row.blob);
      setUrl(created);
    });
    return () => {
      cancelled = true;
      if (created) URL.revokeObjectURL(created);
    };
  }, [photoId]);
  return url;
}
