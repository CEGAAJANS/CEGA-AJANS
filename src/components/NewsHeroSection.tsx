import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  Newspaper,
} from 'lucide-react';
import type { NewsArticle } from '../types';
import { NewsCoverPhoto } from './NewsCoverPhoto';
import { useLanguage } from '../lib/i18n';

interface NewsHeroSectionProps {
  news: NewsArticle[];
  loading?: boolean;
  onReadArticle: (article: NewsArticle) => void;
  onOpenAllNews: () => void;
}

function formatTrDate(iso: string, lang: 'tr' | 'en'): string {
  try {
    return new Date(iso).toLocaleDateString(lang === 'en' ? 'en-GB' : 'tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export const NewsHeroSection: React.FC<NewsHeroSectionProps> = React.memo(({
  news,
  loading = false,
  onReadArticle,
  onOpenAllNews,
}) => {
  const { lang, t } = useLanguage();
  const slides = useMemo(() => news.slice(0, 5), [news]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const swipeStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  const safeIndex = slides.length > 0 ? activeIndex % slides.length : 0;
  const activeArticle = slides[safeIndex] || null;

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
    }, 7000);
    return () => window.clearInterval(timer);
  }, [slides.length, isPaused]);

  if (!activeArticle) {
    if (!loading) {
      return null;
    }
    return (
      <section
        id="haber-vitrini"
        aria-label="Haber vitrini yükleniyor"
        className="relative overflow-hidden border-b border-slate-200/90 dark:border-zinc-800/80 bg-white/95 dark:bg-[#050505]"
      >
        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8 sm:pt-8 sm:pb-10 lg:pt-10 lg:pb-12">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-stretch animate-pulse">
            <div className="lg:col-span-5 flex flex-col justify-between py-1">
              <div>
                <div className="h-4 w-44 rounded bg-zinc-200 dark:bg-zinc-800" />
                <div className="mt-4 h-28 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
                <div className="mt-4 h-16 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
                <div className="mt-6 flex gap-3">
                  <div className="h-11 w-32 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
                  <div className="h-11 w-36 rounded-xl bg-zinc-200 dark:bg-zinc-800" />
                </div>
              </div>
              <div className="mt-7 pt-5 border-t border-zinc-200/90 dark:border-zinc-700/75">
                <div className="h-10 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
              </div>
            </div>
            <div className="lg:col-span-7">
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-700/85 overflow-hidden bg-white dark:bg-[#171922]">
                <div className="h-[240px] sm:h-[320px] lg:h-[380px] bg-zinc-200 dark:bg-zinc-800" />
              </div>
            </div>
          </div>
        </div>
      </section>
    );
  }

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

  const formattedDate = formatTrDate(activeArticle.publishedAt, lang);

  return (
    <section
      id="haber-vitrini"
      className="relative overflow-hidden l4-surface-secondary dark:bg-[#0B0E16]"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.09] dark:opacity-[0.13]"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 72% 40%, var(--color-accent), transparent 72%)',
        }}
      />

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-8 sm:pt-8 sm:pb-10 lg:pt-10 lg:pb-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 lg:gap-10 items-stretch">
          {/* Left editorial news column (desktop only; mobile focuses on showcase below) */}
          <div className="hidden lg:flex lg:col-span-5 flex-col justify-between py-1 min-w-0">
            <div>
              <p className="text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 flex items-center gap-2 tracking-wide">
                <span className="inline-flex items-center gap-1.5 font-semibold text-accent">
                  <Newspaper className="w-3.5 h-3.5" />
                  <span>CegaAjans</span>
                </span>
                <span aria-hidden="true">·</span>
                <span>{t('newsHeroTagline')}</span>
              </p>

              <h2
                className="mt-3 font-display font-bold text-zinc-950 dark:text-white tracking-tight text-balance leading-[1.08] break-words line-clamp-3 min-h-[3.25em]"
                style={{ fontSize: 'clamp(1.8rem, 3.1vw, 2.85rem)' }}
              >
                {activeArticle.title}
              </h2>

              <p className="mt-4 text-sm sm:text-[15.5px] text-zinc-600 dark:text-zinc-200 leading-relaxed max-w-lg line-clamp-3 min-h-[4.9em]">
                {activeArticle.summary}
              </p>

              <div className="mt-6 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onReadArticle(activeArticle)}
                  className="inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-accent text-accent-fg text-sm font-bold hover:bg-accent-hover transition-all duration-150 hover:-translate-y-0.5 shadow-sm whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span>{t('readNews')}</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2.2} />
                </button>

                <button
                  type="button"
                  onClick={onOpenAllNews}
                  className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-zinc-300 dark:border-zinc-700/90 bg-white/80 dark:bg-[#191B23] text-zinc-900 dark:text-zinc-100 text-sm font-semibold hover:border-accent/70 hover:text-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                >
                  <span>{t('allNews')}</span>
                </button>
              </div>
            </div>

            {/* Synchronized spotlight metadata readout */}
            <div className="mt-7 pt-5 border-t border-zinc-200/90 dark:border-zinc-700/75">
              <div className="flex items-center justify-between gap-3 text-xs text-zinc-500 dark:text-zinc-300">
                <span className="font-medium">{t('featuredNews')}</span>
                <span className="font-mono tabular-nums text-zinc-700 dark:text-zinc-200">
                  {String(safeIndex + 1).padStart(2, '0')} /{' '}
                  {String(slides.length).padStart(2, '0')}
                </span>
              </div>
              <p className="mt-1 font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white truncate">
                {activeArticle.title}
              </p>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-600 dark:text-zinc-300">
                <span className="font-semibold text-accent">{activeArticle.category}</span>
                {formattedDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{formattedDate}</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Right cohesive interactive news cover stage */}
          <div
            className="lg:col-span-7 flex flex-col min-w-0"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
            onFocus={() => setIsPaused(true)}
            onBlur={() => setIsPaused(false)}
          >
            <div className="flex-1 flex flex-col rounded-2xl border border-stone-200/95 dark:border-zinc-700/85 overflow-hidden bg-white dark:bg-[#171922] shadow-[0_14px_36px_-12px_rgba(68,52,24,0.08)] dark:shadow-[0_14px_34px_rgba(0,0,0,0.45)]">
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
                <button
                  type="button"
                  onClick={() => {
                    if (didSwipeRef.current) {
                      didSwipeRef.current = false;
                      return;
                    }
                    onReadArticle(activeArticle);
                  }}
                  aria-label={`${activeArticle.title} haberini oku`}
                  className="absolute inset-0 w-full h-full block cursor-pointer group focus-visible:outline-2 focus-visible:outline-accent"
                >
                  <NewsCoverPhoto
                    key={activeArticle.id}
                    src={activeArticle.coverUrl}
                    alt={activeArticle.title}
                    maxEdge={1200}
                    sizes="(max-width: 1024px) 100vw, 58vw"
                    priority
                    variant="hero"
                    className="w-full h-full"
                    imgClassName="transition-transform duration-500 ease-out group-hover:scale-[1.025]"
                  />

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-20"
                  />

                  <div className="absolute inset-x-0 bottom-0 z-20 p-4 sm:p-5 flex items-end justify-between gap-4 text-left">
                    <div className="min-w-0 pr-24 sm:pr-28">
                      <p className="text-[11px] sm:text-xs font-medium text-zinc-200 truncate">
                        {activeArticle.category}
                        {formattedDate ? ` · ${formattedDate}` : ''}
                      </p>
                      <p className="mt-0.5 font-display text-sm sm:text-lg font-bold text-white truncate">
                        {activeArticle.title}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-white group-hover:text-accent transition-colors whitespace-nowrap shrink-0 mb-4 sm:mb-5">
                      <span>{t('readNews')}</span>
                      <ArrowUpRight className="w-4 h-4 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                    </span>
                  </div>
                </button>

                {slides.length > 1 && (
                  <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handlePrev}
                      aria-label="Önceki haber"
                      className="w-10 h-10 rounded-xl bg-black/55 backdrop-blur-md border border-white/15 text-white hover:bg-accent hover:text-accent-fg hover:border-accent transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      aria-label="Sonraki haber"
                      className="w-10 h-10 rounded-xl bg-black/55 backdrop-blur-md border border-white/15 text-white hover:bg-accent hover:text-accent-fg hover:border-accent transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {slides.length > 1 && (
                <div
                  className={`grid ${thumbGridCols} gap-2 border-t border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] p-2 sm:p-2.5`}
                  role="tablist"
                  aria-label="Öne çıkan haber seçici"
                >
                  {slides.map((article, idx) => {
                    const isActive = idx === safeIndex;
                    return (
                      <button
                        key={article.id}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        aria-label={`${idx + 1}. haberi önizle: ${article.title}`}
                        onClick={() => setActiveIndex(idx)}
                        className={`relative h-12 sm:h-16 rounded-lg overflow-hidden cursor-pointer transition-all duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
                          isActive
                            ? 'ring-2 ring-accent opacity-100'
                            : 'opacity-60 hover:opacity-95'
                        }`}
                      >
                        <NewsCoverPhoto
                          src={article.coverUrl}
                          alt={article.title}
                          maxEdge={320}
                          sizes="(max-width: 640px) 20vw, 140px"
                          loading="eager"
                          variant="card"
                          showSignature={false}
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
      </div>
    </section>
  );
});

