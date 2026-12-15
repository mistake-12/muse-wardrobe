import { useEffect, useState } from 'react';
import { Shirt } from 'lucide-react';

export function GarmentThumb({
  src,
  alt,
  cover = false,
  className = '',
}: {
  src?: string | null;
  alt: string;
  cover?: boolean;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);

  return (
    <div className={`m2-thumb${cover ? ' cover' : ''} ${className}`}>
      {src && !failed ? (
        <img
          key={src}
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : (
        <Shirt size={22} aria-hidden="true" />
      )}
    </div>
  );
}
