import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { Album, PhotoItem, WatermarkConfig } from '../types';
import { ProtectedPhoto } from './ProtectedPhoto';
import { useLanguage } from '../lib/i18n';

interface HeroSectionProps {
  albums: Album[];
  photos: PhotoItem[];
  watermarkConfig: WatermarkConfig;
  onExploreAlbums: () => void;
  onSelectAlbum: (album: Album) => void;
}

interface HeroSlide {
  id: string;
  album: Album;
  src: string;
  thumbSrc: string;
  isPreWatermarked: boolean;
  watermark: WatermarkConfig;
  albumPhotoCount: number;
  photoLabel?: string;
}

export const HeroSection: React.FC<HeroSectionProps> = React.memo(({
  albums,
  photos,
  watermarkConfig,
  onExploreAlbums,
  onSelectAlbum,
}) => {
  const { t } = useLanguage();
  const slides = useMemo<HeroSlide[]>(() => {
    const items: HeroSlide[] = [];
    const usedSrcs = new Set<string>();

    // First, pick one representative frame per album (up to 5 albums)
    for (const album of albums.slice(0, 5)) {
      const albumPhotos = photos.filter((p) => p.albumId === album.id);
      const leadPhoto = albumPhotos[0];
      const src = leadPhoto ? leadPhoto.previewUrl : album.coverUrl;
      if (!src || usedSrcs.has(src)) continue;
      usedSrcs.add(src);
      items.push({
        id: leadPhoto ? `slide-${leadPhoto.id}` : `slide-album-${album.id}`,
        album,
        src,
        thumbSrc: leadPhoto ? leadPhoto.thumbnailUrl || leadPhoto.previewUrl : album.coverUrl,
        isPreWatermarked: Boolean(album.isSupabase || (leadPhoto && !leadPhoto.isSeedAsset)),
        watermark: album.watermarkConfig || watermarkConfig,
        albumPhotoCount: album.photoCount ?? albumPhotos.length,
        photoLabel: leadPhoto?.code
          ? `Kare ${leadPhoto.code}`
          : leadPhoto?.photoNumber
            ? `Kare #${leadPhoto.photoNumber}`
            : undefined,
      });
    }

    // If fewer than 5 slides (e.g., 1 album with multiple shots), enrich the spotlight reel with additional frames
    if (items.length < 5 && albums.length > 0) {
      for (const photo of photos) {
        if (items.length >= 5) break;
        if (!photo.previewUrl || usedSrcs.has(photo.previewUrl)) continue;
        const parentAlbum = albums.find((a) => a.id === photo.albumId) || albums[0];
        const albumPhotoCount = photos.filter((p) => p.albumId === parentAlbum.id).length;
        usedSrcs.add(photo.previewUrl);
        items.push({
          id: `slide-${photo.id}`,
          album: parentAlbum,
          src: photo.previewUrl,
          thumbSrc: photo.thumbnailUrl || photo.previewUrl,
          isPreWatermarked: !photo.isSeedAsset,
          watermark: parentAlbum.watermarkConfig || watermarkConfig,
          albumPhotoCount,
          photoLabel: photo.photoNumber ? `Kare #${photo.photoNumber}` : undefined,
        });
      }
    }

    return items;
  }, [albums, photos, watermarkConfig]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;
  const activeSlide = slides[safeIndex] || null;

  useEffect(() => {
    setActiveIndex(0);
  }, [slides.length]);

  useEffect(() => {
    if (slides.length <= 1 || isPaused) return;
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % slides.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [slides.length, isPaused]);

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (slides.length <= 1) return;
    setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (slides.length <= 1) return;
    setActiveIndex((prev) => (prev + 1) % slides.length);
  };

  const startSwipe = (x: number, y: number) => {
    swipeStartRef.current = { x, y };
    didSwipeRef.current = false;
  };

  const finishSwipe = (x: number, y: number) => {
    const start = swipeStartRef.current;
    swipeStartRef.current = null;
    if (!start || slides.length <= 1) return;
    const dx = x - start.x;
    const dy = y - start.y;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) {
      didSwipeRef.current = true;
      if (dx < 0) {
        setActiveIndex((prev) => (prev + 1) % slides.length);
      } else {
        setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
      }
    }
  };

  const thumbGridCols =
    slides.length === 2
      ? 'grid-cols-2'
      : slides.length === 3
        ? 'grid-cols-3'
        : slides.length === 4
          ? 'grid-cols-4'
          : 'grid-cols-5';

  return (
    <section
      id="top"
      className="relative"
    >
      <div className="site-container">
        <div className="relative overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
            {/* Left editorial column */}
            <div className="lg:col-span-5 flex flex-col justify-between py-1 min-w-0">
              <div>
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] text-[12.5px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent-text)]" />
                  <span>{t('heroTagline')}</span>
                </span>

                <h1
                  className="mt-3.5 font-display font-extrabold text-[var(--text-main)] tracking-tight text-balance leading-[1.2] break-words"
                  style={{ fontSize: 'clamp(1.35rem, 2.2vw, 1.85rem)', lineHeight: 1.2 }}
                >
                  {t('heroTitle')}
                </h1>

                <p className="mt-3 text-[15px] leading-[1.55] text-[var(--text-muted)] max-w-lg">
                  {t('heroDesc')}
                </p>

                <div
                  className={
                    activeSlide
                      ? 'mt-5 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3'
                      : 'mt-5 flex items-center'
                  }
                >
                  <button
                    type="button"
                    onClick={onExploreAlbums}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 h-10 sm:h-auto px-2 sm:px-5 py-2.5 rounded-xl bg-accent text-accent-fg text-[12px] sm:text-sm font-bold hover:bg-accent-hover transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span className="truncate">{t('exploreAlbums')}</span>
                    <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  </button>

                  {activeSlide && (
                    <button
                      type="button"
                      onClick={() => onSelectAlbum(activeSlide.album)}
                      className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 h-10 sm:h-auto px-2 sm:px-4 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-main)] text-[12px] sm:text-sm font-semibold hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <span className="truncate">{t('inspectSelectedAlbum')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Synchronized spotlight metadata readout */}
              {activeSlide && (
                <div className="mt-6 pt-4 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-3 text-[12.5px] text-[var(--text-muted)]">
                    <span className="font-semibold uppercase tracking-wider text-[12.5px] text-[var(--accent-text)]">
                      {t('featuredFrame')}
                    </span>
                    <span className="font-mono tabular-nums font-bold text-[var(--text-main)]">
                      {String(safeIndex + 1).padStart(2, '0')} /{' '}
                      {String(slides.length).padStart(2, '0')}
                    </span>
                  </div>
                  <p className="mt-1.5 font-display text-base font-bold text-[var(--text-main)] truncate">
                    {activeSlide.album.title}
                  </p>
                  <div className="mt-1 flex items-center gap-x-2 text-[13px] text-[var(--text-muted)] min-h-[20px] truncate whitespace-nowrap overflow-hidden">
                    <span className="font-semibold text-[var(--text-main)] shrink-0">
                      {activeSlide.album.category || t('heroTagline')}
                    </span>
                    {activeSlide.album.shootDate && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{activeSlide.album.shootDate}</span>
                      </>
                    )}
                    {activeSlide.photoLabel && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono shrink-0">{activeSlide.photoLabel}</span>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Right cohesive interactive gallery stage */}
            <div
              tabIndex={0}
              role="region"
              aria-roledescription="carousel"
              aria-label="Manşet fotoğraf galerisi"
              onKeyDown={(e) => {
                if (slides.length <= 1) return;
                if (e.key === 'ArrowLeft') {
                  e.preventDefault();
                  setActiveIndex((prev) => (prev - 1 + slides.length) % slides.length);
                } else if (e.key === 'ArrowRight') {
                  e.preventDefault();
                  setActiveIndex((prev) => (prev + 1) % slides.length);
                }
              }}
              className="lg:col-span-7 flex flex-col min-w-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent rounded-[12px]"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onFocus={() => setIsPaused(true)}
              onBlur={() => setIsPaused(false)}
            >
              <div className="flex-1 flex flex-col rounded-[12px] border border-[var(--border-strip)] overflow-hidden bg-[var(--bg-strip)]">
                {/* Primary Spotlight Frame */}
                <div
                  className="relative aspect-[16/10] sm:aspect-auto sm:h-[330px] lg:h-[390px] w-full bg-[var(--bg-category-bar)] overflow-hidden touch-pan-y select-none"
                onTouchStart={(e) => {
                  const pt = e.touches[0];
                  if (pt) startSwipe(pt.clientX, pt.clientY);
                }}
                onTouchEnd={(e) => {
                  const pt = e.changedTouches[0];
                  if (pt) finishSwipe(pt.clientX, pt.clientY);
                }}
                onPointerDown={(e) => {
                  if (e.pointerType === 'mouse' && e.button === 0) {
                    startSwipe(e.clientX, e.clientY);
                  }
                }}
                onPointerUp={(e) => {
                  if (e.pointerType === 'mouse') {
                    finishSwipe(e.clientX, e.clientY);
                  }
                }}
              >
                {activeSlide ? (
                  <button
                    type="button"
                    onClick={() => {
                      if (didSwipeRef.current) {
                        didSwipeRef.current = false;
                        return;
                      }
                      onSelectAlbum(activeSlide.album);
                    }}
                    aria-label={`${activeSlide.album.title} albümünü aç`}
                    className="absolute inset-0 w-full h-full block cursor-pointer group focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <ProtectedPhoto
                      key={activeSlide.id}
                      src={activeSlide.src}
                      alt={activeSlide.album.title}
                      watermarkConfig={activeSlide.watermark}
                      isPreWatermarked={activeSlide.isPreWatermarked}
                      maxEdge={1280}
                      sizes="(max-width: 1024px) 100vw, 60vw"
                      loading="eager"
                      decoding="async"
                      priority
                      className="w-full h-full"
                    />

                    {activeSlide.photoLabel && (
                      <div className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-full bg-black/72 border border-white/20 font-mono text-xs font-bold tracking-tight text-white tabular-nums pointer-events-none">
                        {activeSlide.photoLabel}
                      </div>
                    )}

                    {/* Bottom contrast scrim */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/88 via-black/45 to-transparent z-20"
                    />

                    {/* Bottom caption */}
                    <div className="absolute inset-x-0 bottom-0 z-20 p-4 sm:p-5 flex items-end justify-between gap-4 text-left">
                      <div className="min-w-0">
                        <p className="text-[12.5px] sm:text-[13px] font-medium text-zinc-200 truncate">
                          {activeSlide.album.location
                            ? `${activeSlide.album.location} · ${activeSlide.albumPhotoCount} ${t('framesLabel')}`
                            : `${activeSlide.albumPhotoCount} ${t('framesLabel')}`}
                        </p>
                        <p className="mt-0.5 font-display text-base sm:text-lg font-bold text-white truncate">
                          {activeSlide.album.title}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-xs font-bold whitespace-nowrap shrink-0">
                        <span>{t('openAlbum')}</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </button>
                ) : (
                  <ProtectedPhoto
                    src="/src/assets/images/hero_studio_camera_1794814741059.jpg"
                    alt="CegaAjans Spor Fotoğrafçılığı"
                    watermarkConfig={watermarkConfig}
                    maxEdge={1280}
                    sizes="(max-width: 1024px) 100vw, 60vw"
                    loading="eager"
                    decoding="async"
                    priority
                    className="w-full h-full"
                    imgClassName="lg:h-full object-cover"
                  />
                )}

                {/* Gallery step controls */}
                {slides.length > 1 && (
                  <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handlePrev}
                      aria-label="Önceki kare"
                      className="w-9 h-9 rounded-xl bg-black/75 border border-white/20 text-white hover:border-accent hover:text-accent transition-colors duration-150 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      aria-label="Sonraki kare"
                      className="w-9 h-9 rounded-xl bg-black/75 border border-white/20 text-white hover:border-accent hover:text-accent transition-colors duration-150 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Integrated Filmstrip Selector Dock */}
              {slides.length > 1 && (
                <div
                  className={`grid ${thumbGridCols} gap-2 border-t border-[var(--border-strip)] bg-[var(--bg-strip)] p-2.5 sm:p-3`}
                  role="tablist"
                  aria-label="Vitrin fotoğraf seçici"
                >
                  {slides.map((slide, idx) => {
                    const isActive = idx === safeIndex;
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={`${idx + 1}. kareyi önizle: ${slide.album.title}`}
                        onClick={() => setActiveIndex(idx)}
                        className={`relative h-12 sm:h-15 bg-[var(--bg-surface)] rounded-lg overflow-hidden cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
                          isActive
                            ? 'border-2 border-[var(--accent)] opacity-100'
                            : 'border border-[var(--border-strip)] opacity-85 hover:opacity-100 hover:border-[var(--accent-text)]'
                        }`}
                      >
                        <ProtectedPhoto
                          src={slide.thumbSrc}
                          alt={slide.photoLabel || slide.album.title}
                          watermarkConfig={slide.watermark}
                          isPreWatermarked={slide.isPreWatermarked}
                          maxEdge={280}
                          sizes="(max-width: 640px) 20vw, 140px"
                          loading="lazy"
                          decoding="async"
                          className="w-full h-full"
                        />
                        {isActive && (
                          <span
                            aria-hidden="true"
                            className="absolute inset-x-0 bottom-0 h-0.5 bg-[var(--accent)] z-20"
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
        </div>
      </div>
    </section>
  );
});

