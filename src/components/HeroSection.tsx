import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  ChevronLeft,
  ChevronRight,
  Images,
} from 'lucide-react';
import type { Album, PhotoItem, WatermarkConfig } from '../types';
import { ProtectedPhoto } from './ProtectedPhoto';
import { useLanguage } from '../lib/i18n';

interface HeroSectionProps {
  albums: Album[];
  photos: PhotoItem[];
  albumCount: number;
  photoCount: number;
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
  albumCount,
  photoCount,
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
      className="relative overflow-hidden l4-surface-primary dark:bg-[#050505]"
    >
      {/* Subtle unified ambient wash tied to the user's selected accent color */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.14] sm:opacity-[0.18] dark:opacity-[0.15]"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 72% 46%, var(--color-accent), transparent 72%)',
          maskImage: 'linear-gradient(to bottom, transparent 0%, black 28%)',
          WebkitMaskImage: 'linear-gradient(to bottom, transparent 0%, black 28%)',
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-8 sm:pt-7 sm:pb-10 lg:pt-8 lg:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-stretch">
          {/* Left editorial column */}
          <div className="lg:col-span-5 flex flex-col justify-between py-1 min-w-0">
            <div>
              <p className="text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 flex items-center gap-2 tracking-wide">
                <span className="font-semibold text-accent">CegaAjans</span>
                <span aria-hidden="true">·</span>
                <span>{t('heroTagline')}</span>
              </p>

              <h1
                className="mt-3 font-display font-bold text-zinc-950 dark:text-white tracking-tight text-balance leading-[1.06] break-words"
                style={{ fontSize: 'clamp(2.05rem, 3.7vw, 3.45rem)' }}
              >
                {t('heroTitle')}
              </h1>

              <p className="mt-4 text-sm sm:text-[15.5px] text-zinc-600 dark:text-zinc-200 leading-relaxed max-w-lg">
                {t('heroDesc')}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onExploreAlbums}
                  className="inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-accent text-accent-fg text-sm font-bold hover:bg-accent-hover transition-all duration-150 hover:-translate-y-0.5 shadow-sm whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span>{t('exploreAlbums')}</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2.2} />
                </button>

                {activeSlide && (
                  <button
                    type="button"
                    onClick={() => onSelectAlbum(activeSlide.album)}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700/90 bg-white/80 dark:bg-[#191B23] text-zinc-900 dark:text-zinc-100 text-sm font-semibold hover:border-accent/70 hover:text-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span>{t('inspectSelectedAlbum')}</span>
                  </button>
                )}
              </div>
            </div>

            {/* Synchronized spotlight metadata readout linking left story to right stage */}
            {activeSlide && (
              <div className="mt-7 pt-5 border-t border-zinc-200/90 dark:border-zinc-700/75">
                <div className="flex items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-300">
                  <span className="font-medium">{t('featuredFrame')}</span>
                  <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
                    {String(safeIndex + 1).padStart(2, '0')} /{' '}
                    {String(slides.length).padStart(2, '0')}
                  </span>
                </div>
                <p className="mt-1 font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white truncate">
                  {activeSlide.album.title}
                </p>
                <div className="mt-1 flex items-center gap-x-2 text-xs text-zinc-600 dark:text-zinc-300 min-h-[20px] truncate whitespace-nowrap overflow-hidden">
                  <span className="font-semibold text-accent shrink-0">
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
                      <span className="font-mono tabular-nums shrink-0">{activeSlide.photoLabel}</span>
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
            <div className="flex-1 flex flex-col rounded-2xl border border-slate-200/95 dark:border-zinc-700/85 overflow-hidden bg-white dark:bg-[#171922] shadow-[0_14px_38px_rgba(15,23,42,0.08)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
              {/* Primary Spotlight Frame */}
              <div
                className="relative h-[240px] sm:h-[320px] lg:h-[380px] bg-zinc-100 dark:bg-[#12141B] overflow-hidden touch-pan-y select-none"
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
                      maxEdge={1100}
                      sizes="(max-width: 1024px) 100vw, 58vw"
                      loading="lazy"
                      decoding="async"
                      priority
                      className="w-full h-full"
                      imgClassName="transition-transform duration-500 ease-out group-hover:scale-[1.025]"
                    />

                    {/* Measured bottom contrast scrim */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-20"
                    />

                    {/* Editorial bottom caption */}
                    <div className="absolute inset-x-0 bottom-0 z-20 p-4 sm:p-5 flex items-end justify-between gap-4 text-left">
                      <div className="min-w-0">
                        <p className="text-[11px] sm:text-xs font-medium text-zinc-300 truncate">
                          {activeSlide.album.location
                            ? `${activeSlide.album.location} · ${activeSlide.albumPhotoCount} ${t('framesLabel')}`
                            : `${activeSlide.albumPhotoCount} ${t('framesLabel')}`}
                        </p>
                        <p className="mt-0.5 font-display text-sm sm:text-lg font-bold text-white truncate">
                          {activeSlide.album.title}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-white group-hover:text-accent transition-colors whitespace-nowrap shrink-0">
                        <span>{t('openAlbum')}</span>
                        <ArrowUpRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                      </span>
                    </div>
                  </button>
                ) : (
                  <ProtectedPhoto
                    src="/src/assets/images/hero_studio_camera_1794814741059.jpg"
                    alt="CegaAjans Spor Fotoğrafçılığı"
                    watermarkConfig={watermarkConfig}
                    maxEdge={1100}
                    sizes="(max-width: 1024px) 100vw, 58vw"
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
                      className="w-10 h-10 rounded-xl bg-black/55 backdrop-blur-md border border-white/15 text-white hover:bg-accent hover:text-accent-fg hover:border-accent transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      aria-label="Sonraki kare"
                      className="w-10 h-10 rounded-xl bg-black/55 backdrop-blur-md border border-white/15 text-white hover:bg-accent hover:text-accent-fg hover:border-accent transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {/* Integrated Filmstrip Selector Dock */}
              {slides.length > 1 && (
                <div
                  className={`grid ${thumbGridCols} gap-2 border-t border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] p-2 sm:p-2.5`}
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
                        className={`relative h-12 sm:h-16 rounded-lg overflow-hidden cursor-pointer transition-all duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
                          isActive
                            ? 'ring-2 ring-accent opacity-100'
                            : 'opacity-60 hover:opacity-95'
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
                            className="absolute inset-x-0 bottom-0 h-0.5 bg-accent z-20"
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

        {/* Responsive 2-column architectural stat cards (mobile + desktop) */}
        <div className="mt-6 sm:mt-8 pt-5 sm:pt-6 border-t border-slate-200/90 dark:border-zinc-800/90 grid grid-cols-2 gap-2.5 sm:gap-4">
          <div className="rounded-xl sm:rounded-2xl border border-slate-200/95 dark:border-zinc-700/85 bg-white dark:bg-gradient-to-b dark:from-[#21242E] dark:to-[#161820] px-3 py-3 sm:px-6 sm:py-5 flex flex-col items-center text-center shadow-[0_6px_18px_rgba(15,23,42,0.05)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]">
            <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-slate-100 dark:bg-zinc-700/75 text-slate-700 dark:text-zinc-200 flex items-center justify-center mb-2 sm:mb-2.5">
              <Images className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
            </span>
            <p className="font-mono text-xl sm:text-2xl font-extrabold text-slate-950 dark:text-white tabular-nums leading-none">
              {albumCount}
            </p>
            <p className="mt-1.5 sm:mt-2 text-[11px] sm:text-sm font-bold text-slate-800 dark:text-white leading-tight">
              {t('publishedAlbums')}
            </p>
            <p className="mt-0.5 text-[10px] sm:text-xs text-slate-500 dark:text-zinc-300 leading-tight">
              {t('activeArchive')}
            </p>
          </div>

          <div className="rounded-xl sm:rounded-2xl border border-amber-300/80 dark:border-accent/45 bg-gradient-to-b from-amber-50/85 to-white dark:from-[#282315] dark:to-[#19160E] px-3 py-3 sm:px-6 sm:py-5 flex flex-col items-center text-center shadow-[0_6px_18px_rgba(242,183,5,0.12)] dark:shadow-[inset_0_1px_0_rgba(242,183,5,0.2)]">
            <span className="w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl bg-amber-500/15 dark:bg-accent/15 text-amber-700 dark:text-accent flex items-center justify-center mb-2 sm:mb-2.5">
              <Camera className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5" />
            </span>
            <p className="font-mono text-xl sm:text-2xl font-extrabold text-amber-700 dark:text-accent tabular-nums leading-none">
              {photoCount}
            </p>
            <p className="mt-1.5 sm:mt-2 text-[11px] sm:text-sm font-bold text-slate-900 dark:text-white leading-tight">
              {t('totalPhotos')}
            </p>
            <p className="mt-0.5 text-[10px] sm:text-xs text-slate-500 dark:text-zinc-300 leading-tight">
              {t('highResolution')}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
});

