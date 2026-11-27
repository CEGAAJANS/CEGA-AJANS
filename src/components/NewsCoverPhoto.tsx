import React, { useState } from 'react';
import { Newspaper } from 'lucide-react';
import { getResponsiveSrcSet, pickBestSourceForWidth } from '../utils/responsiveImage';

export const NEWS_SIGNATURE_LOGO_URL = '/assets/cegaajans-news-signature-2026.webp';

interface NewsCoverPhotoProps {
  src: string;
  alt: string;
  maxEdge?: number;
  sizes?: string;
  loading?: 'lazy' | 'eager';
  priority?: boolean;
  variant?: 'card' | 'hero';
  showSignature?: boolean;
  className?: string;
  imgClassName?: string;
}

export const NewsCoverPhoto: React.FC<NewsCoverPhotoProps> = ({
  src,
  alt,
  maxEdge = 760,
  sizes = '(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw',
  loading,
  priority = false,
  variant = 'card',
  showSignature = true,
  className = '',
  imgClassName = '',
}) => {
  const [hasError, setHasError] = useState(false);

  const resolvedSrc = pickBestSourceForWidth(src, maxEdge);
  const resolvedSrcSet = getResponsiveSrcSet(src);
  const effectiveLoading = loading ?? (priority ? 'eager' : 'lazy');

  if (hasError || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-zinc-100 via-zinc-200 to-zinc-300 dark:from-zinc-900 dark:via-[#121214] dark:to-black text-zinc-600 dark:text-zinc-400 p-6 select-none ${className}`}
      >
        <Newspaper className="w-7 h-7 text-accent mb-2" strokeWidth={1.6} />
        <span className="text-xs text-center text-zinc-600 dark:text-zinc-400 line-clamp-2">
          {alt}
        </span>
      </div>
    );
  }

  return (
    <div
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`relative overflow-hidden bg-zinc-200 dark:bg-zinc-950 select-none ${className}`}
    >
      <img
        src={resolvedSrc}
        srcSet={resolvedSrcSet}
        sizes={resolvedSrcSet ? sizes : undefined}
        alt={alt}
        loading={effectiveLoading}
        decoding="async"
        fetchPriority={priority ? 'high' : 'auto'}
        draggable={false}
        onError={() => setHasError(true)}
        className={`w-full h-full object-cover pointer-events-none select-none ${imgClassName}`}
      />

      {/* Compact corner-docked translucent frosted white editorial signature tab */}
      {showSignature && (
        <div
          aria-hidden="true"
          className={`pointer-events-none select-none absolute bottom-0 right-0 z-20 flex items-center bg-gradient-to-br from-white/38 via-white/26 to-white/18 backdrop-blur-sm border-t border-l border-white/45 shadow-[inset_0_1px_0_rgba(255,255,255,0.55),-2px_-2px_12px_rgba(0,0,0,0.16)] ${
            variant === 'hero'
              ? 'gap-2 pl-2.5 pr-3 py-1.5 sm:pl-3 sm:pr-3.5 sm:py-1.5 rounded-tl-xl'
              : 'gap-1.5 pl-2 pr-2.5 py-1 rounded-tl-lg'
          }`}
        >
          <span
            className={`shrink-0 rounded-full bg-accent shadow-[0_0_6px_rgba(242,183,5,0.65)] ${
              variant === 'hero' ? 'w-[2.5px] h-4 sm:h-5' : 'w-[2px] h-3.5'
            }`}
          />
          <img
            src={NEWS_SIGNATURE_LOGO_URL}
            alt=""
            loading={variant === 'hero' ? 'eager' : 'lazy'}
            decoding="async"
            draggable={false}
            className={`w-auto object-contain block contrast-110 saturate-110 drop-shadow-[0_1px_2px_rgba(0,0,0,0.42)] ${
              variant === 'hero' ? 'h-5 sm:h-6' : 'h-4 sm:h-[18px]'
            }`}
          />
        </div>
      )}
    </div>
  );
};
