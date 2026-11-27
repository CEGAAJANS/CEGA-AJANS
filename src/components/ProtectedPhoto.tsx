import React, { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import type { WatermarkConfig } from '../types';
import {
  DEFAULT_WATERMARK_CONFIG,
  OFFICIAL_LOGO_URL,
  renderResponsiveWatermarkedSetFromUrl,
} from '../utils/watermark';
import { getResponsiveSrcSet, pickBestSourceForWidth } from '../utils/responsiveImage';

interface ProtectedPhotoProps {
  src: string;
  alt: string;
  watermarkConfig?: WatermarkConfig;
  isPreWatermarked?: boolean;
  maxEdge?: number;
  sizes?: string;
  loading?: 'lazy' | 'eager';
  decoding?: 'async' | 'sync' | 'auto';
  numeratorLabel?: string;
  priority?: boolean;
  className?: string;
  imgClassName?: string;
}

interface ResolvedPhotoAsset {
  src: string;
  srcSet?: string;
}

const previewCache = new Map<string, ResolvedPhotoAsset>();

export function buildProtectedCacheKey(
  src: string,
  maxEdge: number,
  numeratorLabel: string | undefined,
  watermarkConfig: WatermarkConfig
): string {
  return `v11-resp::${src}::${maxEdge}::${numeratorLabel || ''}::${JSON.stringify(watermarkConfig)}`;
}

export function warmProtectedPhotoPreview(
  src: string,
  watermarkConfig: WatermarkConfig = DEFAULT_WATERMARK_CONFIG,
  maxEdge = 1200,
  numeratorLabel?: string
): void {
  if (typeof window === 'undefined' || !src) return;
  const key = buildProtectedCacheKey(src, maxEdge, numeratorLabel, watermarkConfig);
  if (previewCache.has(key)) return;
  renderResponsiveWatermarkedSetFromUrl(src, watermarkConfig, maxEdge, numeratorLabel)
    .then((asset) => {
      previewCache.set(key, asset);
    })
    .catch(() => {
      // Ignore preload errors
    });
}

export const ProtectedPhoto: React.FC<ProtectedPhotoProps> = ({
  src,
  alt,
  watermarkConfig = DEFAULT_WATERMARK_CONFIG,
  isPreWatermarked = false,
  maxEdge = 640,
  sizes = '(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw',
  loading,
  decoding = 'async',
  numeratorLabel,
  priority = false,
  className = '',
  imgClassName = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const cacheKey = buildProtectedCacheKey(src, maxEdge, numeratorLabel, watermarkConfig);
  const initialCached = isPreWatermarked
    ? {
        src: pickBestSourceForWidth(src, maxEdge),
        srcSet: getResponsiveSrcSet(src),
      }
    : previewCache.get(cacheKey) || null;

  const [inView, setInView] = useState(priority || Boolean(previewCache.get(cacheKey)));
  const [resolved, setResolved] = useState<ResolvedPhotoAsset | null>(initialCached);
  const [isLoaded, setIsLoaded] = useState(Boolean(initialCached));
  const [needsFallbackOverlay, setNeedsFallbackOverlay] = useState(false);
  const [hasError, setHasError] = useState(false);

  const effectiveLoading = loading ?? (priority ? 'eager' : 'lazy');

  useEffect(() => {
    if (priority || previewCache.has(cacheKey)) {
      setInView(true);
      return;
    }
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '750px 0px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [cacheKey, priority]);

  useEffect(() => {
    if (!inView) return;
    let active = true;
    setHasError(false);
    setNeedsFallbackOverlay(false);

    if (isPreWatermarked) {
      setResolved({
        src: pickBestSourceForWidth(src, maxEdge),
        srcSet: getResponsiveSrcSet(src),
      });
      return;
    }

    const cached = previewCache.get(cacheKey);
    if (cached) {
      setResolved(cached);
      setIsLoaded(true);
      return;
    }

    // Clear stale image immediately so navigation never appears stuck on the previous photo
    setResolved(null);
    setIsLoaded(false);

    renderResponsiveWatermarkedSetFromUrl(src, watermarkConfig, maxEdge, numeratorLabel)
      .then((asset) => {
        if (!active) return;
        previewCache.set(cacheKey, asset);
        setResolved(asset);
      })
      .catch(() => {
        if (!active) return;
        setNeedsFallbackOverlay(true);
        setResolved({
          src: pickBestSourceForWidth(src, maxEdge),
          srcSet: getResponsiveSrcSet(src),
        });
      });

    return () => {
      active = false;
    };
  }, [inView, src, cacheKey, isPreWatermarked, maxEdge, numeratorLabel, watermarkConfig]);

  if (hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-zinc-100 via-zinc-200 to-zinc-300 dark:from-zinc-900 dark:via-[#121214] dark:to-black text-zinc-600 dark:text-zinc-400 p-6 select-none ${className}`}
      >
        <Camera className="w-7 h-7 text-accent mb-2" strokeWidth={1.6} />
        <span className="text-xs text-center text-zinc-600 dark:text-zinc-400 line-clamp-2">
          {alt}
        </span>
      </div>
    );
  }

  const isContain = imgClassName.includes('object-contain');

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={alt}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      className={`protected-photo-surface relative overflow-hidden bg-zinc-200 dark:bg-zinc-950 select-none ${className}`}
    >
      {resolved ? (
        <>
          <img
            ref={imgRef}
            src={resolved.src}
            srcSet={resolved.srcSet}
            sizes={resolved.srcSet ? sizes : undefined}
            alt=""
            aria-hidden="true"
            loading={effectiveLoading}
            decoding={decoding}
            fetchPriority={priority ? 'high' : 'auto'}
            draggable={false}
            onLoad={() => setIsLoaded(true)}
            onError={() => setHasError(true)}
            className={`w-full h-full pointer-events-none select-none transition-opacity duration-300 ${
              isContain ? 'object-contain' : 'object-cover'
            } ${isLoaded || imgRef.current?.complete ? 'opacity-100' : 'opacity-0'} ${imgClassName}`}
          />
          {/* Transparent anti-download / anti-touch-callout shield */}
          <div
            aria-hidden="true"
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onDragStart={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            className="absolute inset-0 z-10 select-none"
          />
          {needsFallbackOverlay && (
            <div
              aria-hidden="true"
              className="absolute inset-0 pointer-events-none z-20"
              style={{
                backgroundImage: `url(${OFFICIAL_LOGO_URL})`,
                backgroundRepeat: 'repeat',
                backgroundSize: '120px 120px',
                opacity: Math.max(0.4, watermarkConfig.opacity || 0.44),
              }}
            />
          )}
        </>
      ) : (
        <div className="w-full h-full bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
      )}
    </div>
  );
};
