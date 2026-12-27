import React, { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import type { WatermarkConfig } from '../types';
import {
  DEFAULT_WATERMARK_CONFIG,
  OFFICIAL_LOGO_URL,
  drawLegacyReinforcementWatermark,
  drawWatermarkOnCanvas,
  ensureWatermarkLogoLoaded,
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
const corsBlockedOrigins = new Set<string>();

function getUrlOrigin(rawUrl: string): string | null {
  if (!rawUrl || rawUrl.startsWith('/') || rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
    return typeof window !== 'undefined' ? window.location.origin : null;
  }
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
}

function loadCorsCanvasImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('CORS image load failed'));
    img.src = src;
  });
}

export function buildProtectedCacheKey(
  src: string,
  maxEdge: number,
  numeratorLabel: string | undefined,
  watermarkConfig: WatermarkConfig
): string {
  return `v14-wm-dark45::${src}::${maxEdge}::${numeratorLabel || ''}::${JSON.stringify(watermarkConfig)}`;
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
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cacheKey = buildProtectedCacheKey(src, maxEdge, numeratorLabel, watermarkConfig);

  const [inView, setInView] = useState(priority || Boolean(previewCache.get(cacheKey)));
  const [renderMode, setRenderMode] = useState<'canvas' | 'img'>('canvas');
  const [canvasDims, setCanvasDims] = useState<{ w: number; h: number } | null>(null);
  const [canvasReady, setCanvasReady] = useState(false);
  const [resolved, setResolved] = useState<ResolvedPhotoAsset | null>(() => {
    const cached = previewCache.get(cacheKey);
    return cached || null;
  });
  const [isLoaded, setIsLoaded] = useState(false);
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
    setCanvasReady(false);
    setIsLoaded(false);

    const optimalSrc = pickBestSourceForWidth(src, maxEdge);
    const origin = getUrlOrigin(optimalSrc);
    const skipCorsCanvas = origin !== null && corsBlockedOrigins.has(origin);
    const isBakedV3Watermark = /-wm3\.(?:webp|jpe?g|png)(?:[?#]|$)/i.test(optimalSrc);

    if (isPreWatermarked) {
      if (!skipCorsCanvas) {
        setRenderMode('canvas');
        const loaderPromise = isBakedV3Watermark
          ? loadCorsCanvasImage(optimalSrc).then((img) => [img] as const)
          : Promise.all([loadCorsCanvasImage(optimalSrc), ensureWatermarkLogoLoaded()]);

        loaderPromise
          .then(([loadedImg]) => {
            if (!active) return;
            const natW = loadedImg.naturalWidth || loadedImg.width;
            const natH = loadedImg.naturalHeight || loadedImg.height;
            if (!natW || !natH) throw new Error('Empty image dimensions');
            const scale = Math.min(1, maxEdge / Math.max(natW, natH));
            const drawW = Math.max(1, Math.round(natW * scale));
            const drawH = Math.max(1, Math.round(natH * scale));
            setCanvasDims({ w: drawW, h: drawH });
            const canvas = canvasRef.current;
            if (!canvas) {
              setRenderMode('img');
              if (!isBakedV3Watermark) setNeedsFallbackOverlay(true);
              setResolved({
                src: optimalSrc,
                srcSet: getResponsiveSrcSet(src),
              });
              return;
            }
            canvas.width = drawW;
            canvas.height = drawH;
            const ctx = canvas.getContext('2d');
            if (!ctx) {
              setRenderMode('img');
              if (!isBakedV3Watermark) setNeedsFallbackOverlay(true);
              setResolved({
                src: optimalSrc,
                srcSet: getResponsiveSrcSet(src),
              });
              return;
            }
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(loadedImg, 0, 0, drawW, drawH);
            if (!isBakedV3Watermark) {
              drawLegacyReinforcementWatermark(ctx, drawW, drawH);
            }
            setCanvasReady(true);
            setIsLoaded(true);
          })
          .catch(() => {
            if (!active) return;
            if (origin) {
              corsBlockedOrigins.add(origin);
            }
            setRenderMode('img');
            if (!isBakedV3Watermark) {
              setNeedsFallbackOverlay(true);
            }
            setResolved({
              src: optimalSrc,
              srcSet: getResponsiveSrcSet(src),
            });
          });
      } else {
        setRenderMode('img');
        if (!isBakedV3Watermark) {
          setNeedsFallbackOverlay(true);
        }
        setResolved({
          src: optimalSrc,
          srcSet: getResponsiveSrcSet(src),
        });
      }
      return () => {
        active = false;
      };
    }

    // Dynamic client-side watermarking path (seed / non-R2 photos): render straight onto DOM canvas
    if (!skipCorsCanvas) {
      setRenderMode('canvas');
      Promise.all([loadCorsCanvasImage(optimalSrc), ensureWatermarkLogoLoaded()])
        .then(([loadedImg]) => {
          if (!active) return;
          const natW = loadedImg.naturalWidth || loadedImg.width;
          const natH = loadedImg.naturalHeight || loadedImg.height;
          if (!natW || !natH) throw new Error('Empty image dimensions');
          const scale = Math.min(1, maxEdge / Math.max(natW, natH));
          const drawW = Math.max(1, Math.round(natW * scale));
          const drawH = Math.max(1, Math.round(natH * scale));
          setCanvasDims({ w: drawW, h: drawH });
          const canvas = canvasRef.current;
          if (!canvas) throw new Error('Canvas unavailable');
          canvas.width = drawW;
          canvas.height = drawH;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas 2d context unavailable');
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(loadedImg, 0, 0, drawW, drawH);
          drawWatermarkOnCanvas(ctx, drawW, drawH, watermarkConfig, numeratorLabel);
          setCanvasReady(true);
          setIsLoaded(true);
        })
        .catch(() => {
          if (!active) return;
          const cached = previewCache.get(cacheKey);
          if (cached) {
            setRenderMode('img');
            setResolved(cached);
            setIsLoaded(true);
            return;
          }
          renderResponsiveWatermarkedSetFromUrl(src, watermarkConfig, maxEdge, numeratorLabel)
            .then((asset) => {
              if (!active) return;
              previewCache.set(cacheKey, asset);
              setRenderMode('img');
              setResolved(asset);
            })
            .catch(() => {
              if (!active) return;
              if (origin) {
                corsBlockedOrigins.add(origin);
              }
              setRenderMode('img');
              setNeedsFallbackOverlay(true);
              setResolved({
                src: optimalSrc,
                srcSet: getResponsiveSrcSet(src),
              });
            });
        });
    } else {
      setRenderMode('img');
      setNeedsFallbackOverlay(true);
      setResolved({
        src: optimalSrc,
        srcSet: getResponsiveSrcSet(src),
      });
    }

    return () => {
      active = false;
    };
  }, [inView, src, cacheKey, isPreWatermarked, maxEdge, numeratorLabel, watermarkConfig]);

  if (hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[var(--bg-category-bar)] text-[var(--text-muted)] p-6 select-none ${className}`}
      >
        <Camera className="w-7 h-7 text-accent mb-2" strokeWidth={1.6} />
        <span className="text-xs text-center text-[var(--text-muted)] line-clamp-2">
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
      onCopy={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      style={{
        WebkitTouchCallout: 'none',
        WebkitUserSelect: 'none',
        userSelect: 'none',
      }}
      className={`protected-photo-surface relative overflow-hidden bg-[var(--bg-category-bar)] select-none ${
        isContain ? 'flex items-center justify-center' : ''
      } ${className}`}
    >
      {renderMode === 'canvas' && (
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
          }}
          style={{
            aspectRatio: isContain && canvasDims ? `${canvasDims.w} / ${canvasDims.h}` : undefined,
            WebkitTouchCallout: 'none',
            WebkitUserSelect: 'none',
            userSelect: 'none',
          }}
          className={`pointer-events-none select-none ${
            isContain
              ? 'max-w-full max-h-full w-auto h-auto object-contain'
              : 'w-full h-full object-cover'
          } ${canvasReady ? 'opacity-100' : 'opacity-0'} ${imgClassName}`}
        />
      )}

      {renderMode === 'img' && resolved && (
        <img
          ref={imgRef}
          src={resolved.src}
          srcSet={resolved.srcSet}
          sizes={resolved.srcSet ? sizes : undefined}
          alt=""
          aria-hidden="true"
          loading={effectiveLoading}
          decoding={decoding}
          fetchPriority={priority ? 'high' : 'low'}
          draggable={false}
          onLoad={() => setIsLoaded(true)}
          onError={() => setHasError(true)}
          className={`w-full h-full pointer-events-none select-none ${
            isContain ? 'object-contain' : 'object-cover'
          } ${isLoaded || imgRef.current?.complete || effectiveLoading === 'eager' ? 'opacity-100' : 'opacity-0'} ${imgClassName}`}
        />
      )}

      {/* Transparent anti-download, anti-copy & anti-iOS-touch-callout shield */}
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
        onCopy={(e) => {
          e.preventDefault();
          e.stopPropagation();
        }}
        style={{
          WebkitTouchCallout: 'none',
          WebkitUserSelect: 'none',
          userSelect: 'none',
        }}
        className="absolute inset-0 z-10 select-none"
      />

      {needsFallbackOverlay && (
        <div
          aria-hidden="true"
          className="absolute inset-x-0 top-[4%] bottom-[13%] overflow-hidden pointer-events-none z-20"
        >
          <div
            className="absolute -inset-[28%]"
            style={{
              backgroundImage: `url(${OFFICIAL_LOGO_URL})`,
              backgroundRepeat: 'repeat',
              backgroundSize: '7.4% auto',
              transform: 'rotate(-13.75deg)',
              opacity: isPreWatermarked ? 0.56 : Math.max(0.58, watermarkConfig.opacity || 0.65),
              filter: 'brightness(0.76) contrast(1.22) drop-shadow(0 1px 2px rgba(0, 0, 0, 0.45))',
            }}
          />
        </div>
      )}
    </div>
  );
};
