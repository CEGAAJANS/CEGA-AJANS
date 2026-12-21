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
      className="relative py-4 sm:py-6"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-6 sm:px-7 sm:py-8 lg:px-9 lg:py-10 shadow-xs">
          {/* Subtle Ambient Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 right-0 w-[460px] h-[460px] rounded-full bg-accent/10 blur-[120px] dark:bg-accent/[0.06]"
          />

          <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left editorial column */}
            <div className="lg:col-span-5 flex flex-col justify-between py-1 min-w-0">
              <div>
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                  <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" />
                  <span>{t('heroTagline')}</span>
                </span>

                <h1
                  className="mt-4 font-display font-extrabold text-[var(--text-main)] tracking-tight text-balance leading-[1.06] break-words"
                  style={{ fontSize: 'clamp(2rem, 3.6vw, 3.25rem)' }}
                >
                  {t('heroTitle')}
                </h1>

                <p className="mt-4 text-sm sm:text-base text-[var(--text-muted)] leading-relaxed max-w-lg">
                  {t('heroDesc')}
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={onExploreAlbums}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-accent text-accent-fg text-sm font-bold shadow-md hover:bg-accent-hover hover:-translate-y-0.5 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span>{t('exploreAlbums')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  {activeSlide && (
                    <button
                      type="button"
                      onClick={() => onSelectAlbum(activeSlide.album)}
                      className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-main)] text-sm font-semibold shadow-xs hover:border-[var(--accent)] hover:text-[var(--accent)] hover:-translate-y-0.5 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                    >
                      <span>{t('inspectSelectedAlbum')}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Synchronized spotlight metadata readout */}
              {activeSlide && (
                <div className="mt-8 pt-5 border-t border-[var(--border-subtle)]">
                  <div className="flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
                    <span className="font-semibold uppercase tracking-wider text-[11px] text-[var(--accent)]">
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
                  <div className="mt-1 flex items-center gap-x-2 text-xs text-[var(--text-muted)] min-h-[20px] truncate whitespace-nowrap overflow-hidden">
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
              className="lg:col-span-7 flex flex-col min-w-0"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onFocus={() => setIsPaused(true)}
              onBlur={() => setIsPaused(false)}
            >
              <div className="flex-1 flex flex-col rounded-[12px] border border-[var(--border-subtle)] overflow-hidden bg-[var(--bg-page)] shadow-lg">
                {/* Primary Spotlight Frame */}
                <div
                  className="relative h-[250px] sm:h-[330px] lg:h-[400px] bg-[var(--bg-page)] overflow-hidden touch-pan-y select-none"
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
                      loading="lazy"
                      decoding="async"
                      priority
                      className="w-full h-full"
                      imgClassName="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
                    />

                    {/* Bottom contrast scrim */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-20"
                    />

                    {/* Bottom caption */}
                    <div className="absolute inset-x-0 bottom-0 z-20 p-4 sm:p-5 flex items-end justify-between gap-4 text-left">
                      <div className="min-w-0">
                        <p className="text-[11px] sm:text-xs font-medium text-zinc-200 truncate">
                          {activeSlide.album.location
                            ? `${activeSlide.album.location} · ${activeSlide.albumPhotoCount} ${t('framesLabel')}`
                            : `${activeSlide.albumPhotoCount} ${t('framesLabel')}`}
                        </p>
                        <p className="mt-0.5 font-display text-base sm:text-lg font-bold text-white truncate">
                          {activeSlide.album.title}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-xs font-bold shadow-sm whitespace-nowrap shrink-0">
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
                    loading="lazy"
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
                      className="w-9 h-9 rounded-xl bg-black/60 backdrop-blur-sm border border-white/20 text-white hover:border-accent hover:text-accent transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      aria-label="Sonraki kare"
                      className="w-9 h-9 rounded-xl bg-black/60 backdrop-blur-sm border border-white/20 text-white hover:border-accent hover:text-accent transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Integrated Filmstrip Selector Dock */}
              {slides.length > 1 && (
                <div
                  className={`grid ${thumbGridCols} gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-category-bar)] p-2.5`}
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
                        className={`relative h-12 sm:h-15 rounded-lg border-2 overflow-hidden cursor-pointer transition-all duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
                          isActive
                            ? 'border-[var(--accent)] opacity-100 shadow-xs'
                            : 'border-transparent opacity-60 hover:opacity-95 hover:border-[var(--border-subtle)]'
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

