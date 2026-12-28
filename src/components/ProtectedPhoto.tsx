import React, { useEffect, useId, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import type { WatermarkConfig } from '../types';
import {
  DEFAULT_WATERMARK_CONFIG,
  OFFICIAL_LOGO_URL,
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
  return `v19-wm-model4-80::${src}::${maxEdge}::${numeratorLabel || ''}::${JSON.stringify(watermarkConfig)}`;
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
  const rawUid = useId();
  const haloFilterId = `cega-halo-${rawUid.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const cacheKey = buildProtectedCacheKey(src, maxEdge, numeratorLabel, watermarkConfig);

  const [inView, setInView] = useState(priority || Boolean(previewCache.get(cacheKey)));
  const [renderMode, setRenderMode] = useState<'canvas' | 'img'>('canvas');
  const [canvasDims, setCanvasDims] = useState<{ w: number; h: number } | null>(null);
  const [imgDims, setImgDims] = useState<{ w: number; h: number } | null>(null);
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
    if (isPreWatermarked) {
      if (!skipCorsCanvas) {
        setRenderMode('canvas');
        loadCorsCanvasImage(optimalSrc)
          .then((loadedImg) => {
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
              setResolved({
                src: optimalSrc,
                srcSet: getResponsiveSrcSet(src),
              });
              return;
            }
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(loadedImg, 0, 0, drawW, drawH);
            setCanvasReady(true);
            setIsLoaded(true);
          })
          .catch(() => {
            if (!active) return;
            if (origin) {
              corsBlockedOrigins.add(origin);
            }
            setRenderMode('img');
            setResolved({
              src: optimalSrc,
              srcSet: getResponsiveSrcSet(src),
            });
          });
      } else {
        setRenderMode('img');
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
          onLoad={(e) => {
            const el = e.currentTarget;
            if (el.naturalWidth && el.naturalHeight) {
              setImgDims({ w: el.naturalWidth, h: el.naturalHeight });
            }
            setIsLoaded(true);
          }}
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

      {needsFallbackOverlay && (isLoaded || !isContain) && (
        <div
          aria-hidden="true"
          className={`absolute inset-0 pointer-events-none z-20 overflow-hidden ${
            isContain ? 'flex items-center justify-center' : ''
          }`}
        >
          <svg
            viewBox={`0 0 ${imgDims?.w || 1200} ${imgDims?.h || 800}`}
            preserveAspectRatio={isContain ? 'xMidYMid meet' : 'xMidYMid slice'}
            style={{
              aspectRatio: isContain && imgDims ? `${imgDims.w} / ${imgDims.h}` : undefined,
              opacity: isPreWatermarked ? 0.72 : Math.max(0.68, watermarkConfig.opacity || 0.72),
            }}
            className={
              isContain
                ? 'max-w-full max-h-full w-auto h-auto pointer-events-none'
                : 'w-full h-full pointer-events-none'
            }
          >
            <defs>
              <filter id={haloFilterId} x="-25%" y="-35%" width="150%" height="170%">
                <feMorphology operator="dilate" radius="1.8" in="SourceAlpha" result="thick" />
                <feGaussianBlur in="thick" stdDeviation="3.2" result="blur" />
                <feFlood floodColor="rgba(255, 255, 255, 0.86)" result="haloColor" />
                <feComposite in="haloColor" in2="blur" operator="in" result="glow" />
                <feDropShadow dx="2" dy="2" stdDeviation="1.5" floodColor="rgba(0,0,0,0.68)" />
                <feMerge>
                  <feMergeNode in="glow" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            <g filter={`url(#${haloFilterId})`}>
              {[0.07, 0.1871, 0.3043, 0.4214, 0.5386, 0.6557, 0.7729, 0.89].flatMap((yf, row) => {
                const svgW = imgDims?.w || 1200;
                const svgH = imgDims?.h || 800;
                const logoW = svgW * 0.084;
                const logoH = (logoW * 162) / 480;
                const rowShift = row % 2 === 1 ? 0.026 : -0.0117;
                const baseXs = [0.05, 0.1478, 0.2456, 0.3433, 0.4411, 0.5389, 0.6367, 0.7344, 0.8322, 0.93];
                return baseXs.map((baseXf, col) => {
                  const cx = svgW * (baseXf + rowShift);
                  const cy = svgH * yf;
                  return (
                    <image
                      key={`${row}-${col}`}
                      href={OFFICIAL_LOGO_URL}
                      x={cx - logoW / 2}
                      y={cy - logoH / 2}
                      width={logoW}
                      height={logoH}
                      transform={`rotate(-14 ${cx} ${cy})`}
                    />
                  );
                });
              })}
            </g>
          </svg>
        </div>
      )}
    </div>
  );
};
