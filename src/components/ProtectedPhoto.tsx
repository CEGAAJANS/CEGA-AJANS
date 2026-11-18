import React, { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import type { WatermarkConfig } from '../types';
import {
  DEFAULT_WATERMARK_CONFIG,
  OFFICIAL_LOGO_URL,
  renderWatermarkedPreviewFromUrl,
} from '../utils/watermark';

interface ProtectedPhotoProps {
  src: string;
  alt: string;
  watermarkConfig?: WatermarkConfig;
  isPreWatermarked?: boolean;
  maxEdge?: number;
  numeratorLabel?: string;
  className?: string;
  imgClassName?: string;
}

const previewCache = new Map<string, string>();

export const ProtectedPhoto: React.FC<ProtectedPhotoProps> = ({
  src,
  alt,
  watermarkConfig = DEFAULT_WATERMARK_CONFIG,
  isPreWatermarked = false,
  maxEdge = 560,
  numeratorLabel,
  className = '',
  imgClassName = '',
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(false);
  const [resolvedSrc, setResolvedSrc] = useState<string>(isPreWatermarked ? src : '');
  const [needsFallbackOverlay, setNeedsFallbackOverlay] = useState(false);
  const [hasError, setHasError] = useState(false);

  const cacheKey = `v9-fast::${src}::${maxEdge}::${numeratorLabel || ''}::${JSON.stringify(
    watermarkConfig
  )}`;

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    if (previewCache.has(cacheKey) || isPreWatermarked) {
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
      { rootMargin: '360px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [cacheKey, isPreWatermarked]);

  useEffect(() => {
    if (!inView) return;
    let active = true;
    setHasError(false);
    setNeedsFallbackOverlay(false);

    if (isPreWatermarked) {
      setResolvedSrc(src);
      return;
    }

    const cached = previewCache.get(cacheKey);
    if (cached) {
      setResolvedSrc(cached);
      return;
    }

    renderWatermarkedPreviewFromUrl(src, watermarkConfig, maxEdge, numeratorLabel)
      .then((dataUrl) => {
        if (!active) return;
        previewCache.set(cacheKey, dataUrl);
        setResolvedSrc(dataUrl);
      })
      .catch(() => {
        if (!active) return;
        setNeedsFallbackOverlay(true);
        setResolvedSrc(src);
      });

    return () => {
      active = false;
    };
  }, [inView, src, cacheKey, isPreWatermarked, maxEdge, numeratorLabel, watermarkConfig]);

  if (hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-zinc-900 via-[#121214] to-black text-zinc-400 p-6 select-none ${className}`}
      >
        <Camera className="w-7 h-7 text-[#F2B705] mb-2" strokeWidth={1.6} />
        <span className="text-xs text-center text-zinc-400 line-clamp-2">{alt}</span>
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
      className={`protected-photo-surface relative overflow-hidden bg-zinc-950 select-none ${className}`}
    >
      {resolvedSrc ? (
        <>
          {/* Hidden preloader to detect load failure without exposing a saveable <img> in layout */}
          <img
            src={resolvedSrc}
            alt=""
            aria-hidden="true"
            draggable={false}
            onError={() => setHasError(true)}
            className="hidden"
          />
          {/* Non-saveable background surface (blocks browser "Save Image As" and mobile long-press save) */}
          <div
            aria-hidden="true"
            className={`w-full h-full bg-center bg-no-repeat select-none pointer-events-none ${
              isContain ? 'bg-contain' : 'bg-cover'
            } ${imgClassName}`}
            style={{ backgroundImage: `url("${resolvedSrc}")` }}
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
        <div className="w-full h-full bg-zinc-900 animate-pulse" />
      )}
    </div>
  );
};
