import React, { useState } from 'react';
import { Disc3 } from 'lucide-react';

interface ArtworkImageProps {
  src?: string;
  alt: string;
  accentColor?: string;
  className?: string;
  rounded?: string;
}

export const ArtworkImage: React.FC<ArtworkImageProps> = ({
  src,
  alt,
  accentColor = '#1DB954',
  className = 'w-full h-full',
  rounded = 'rounded-md',
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${className} ${rounded} flex items-center justify-center overflow-hidden select-none shrink-0`}
        style={{
          background: `linear-gradient(135deg, ${accentColor}55 0%, #282828 100%)`,
        }}
        role="img"
        aria-label={alt}
      >
        <Disc3 className="w-1/2 h-1/2 text-white/60" />
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${className} ${rounded} object-cover shrink-0 bg-[#282828]`}
      loading="lazy"
    />
  );
};
