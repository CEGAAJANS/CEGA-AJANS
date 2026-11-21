import React, { useEffect, useState } from 'react';
import { Shield } from 'lucide-react';

interface TeamLogoProps {
  src?: string;
  alt: string;
  imgClassName?: string;
  shieldClassName?: string;
  shieldWrapperClassName?: string;
}

/**
 * Displays a real team logo URL if available; if empty or if loading fails,
 * falls back cleanly to the default Shield icon.
 */
export const TeamLogo: React.FC<TeamLogoProps> = ({
  src,
  alt,
  imgClassName = 'w-6 h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0',
  shieldClassName = 'w-5 h-5 text-zinc-400 dark:text-zinc-500 shrink-0',
  shieldWrapperClassName,
}) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  const cleanSrc = typeof src === 'string' ? src.trim() : '';

  if (cleanSrc && !failed) {
    return (
      <img
        src={cleanSrc}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={imgClassName}
      />
    );
  }

  if (shieldWrapperClassName) {
    return (
      <div className={shieldWrapperClassName}>
        <Shield className={shieldClassName} />
      </div>
    );
  }

  return <Shield className={shieldClassName} />;
};
