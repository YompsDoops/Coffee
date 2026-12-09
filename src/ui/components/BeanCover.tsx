import { memo, useState } from 'react';
import type { Bean } from '../../db/schema';
import { usePhotoUrl } from '../../photos/usePhotoUrl';
import { GeneratedPrint } from './GeneratedPrint';

export type CoverSize = 'sm' | 'md' | 'lg' | 'fill';

/**
 * A bean's cover (owner's rule): the first bag photo when there is one, otherwise the generated
 * print. The print also shows while the photo loads and if it cannot be loaded.
 */
export const BeanCover = memo(function BeanCover({ bean, size }: { bean: Bean; size: CoverSize }) {
  const photoId = bean.photoIds[0] ?? null;
  const url = usePhotoUrl(photoId);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showPhoto = !!url && failedUrl !== url;
  return (
    <div className={`cover cover--${size}`}>
      {showPhoto ? (
        <img src={url} alt={`Your photo of ${bean.name}`} onError={() => setFailedUrl(url)} draggable={false} />
      ) : (
        <GeneratedPrint seed={bean.id} name={bean.name} />
      )}
    </div>
  );
});
