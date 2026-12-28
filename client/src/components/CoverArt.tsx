import { useEffect, useState } from 'react';
import type { PlatformFamily } from '@shared/types';

interface CoverArtProps {
  coverUrl?: string;
  title: string;
  platformShortName: string;
  family?: PlatformFamily;
  productId?: string;
  compact?: boolean;
}

export function CoverArt({
  coverUrl,
  title,
  platformShortName,
  family = 'playstation',
  productId,
  compact = false,
}: CoverArtProps) {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [coverUrl]);

  if (coverUrl && !failed) {
    return (
      <img
        src={coverUrl}
        alt={`Cover art van ${title}`}
        loading="lazy"
        onError={() => setFailed(true)}
      />
    );
  }

  return (
    <div
      className={`archival-sleeve family-${family}`}
      style={compact ? { padding: '8px' } : undefined}
    >
      <div
        className="archival-sleeve-title"
        style={compact ? { fontSize: '11px', marginTop: '4px' } : undefined}
      >
        {title}
      </div>
      <div
        className="archival-sleeve-bottom"
        style={compact ? { fontSize: '9px' } : undefined}
      >
        <span>{platformShortName}</span>
        {!compact && productId && <span>{productId}</span>}
      </div>
    </div>
  );
}
