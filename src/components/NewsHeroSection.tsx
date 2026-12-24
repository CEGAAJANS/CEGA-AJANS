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
        className="relative perf-offscreen-news"
      >
        <div className="site-container">
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
              <div className="lg:col-span-5 flex flex-col justify-between py-1">
                <div>
                  <div className="h-6 w-44 rounded-full bg-[var(--bg-category-bar)]" />
                  <div className="mt-3.5 h-24 rounded-xl bg-[var(--bg-category-bar)]" />
                  <div className="mt-3 h-16 rounded-xl bg-[var(--bg-category-bar)]" />
                  <div className="mt-5 flex gap-3">
                    <div className="h-10 w-32 rounded-xl bg-[var(--bg-category-bar)]" />
                    <div className="h-10 w-36 rounded-xl bg-[var(--bg-category-bar)]" />
                  </div>
                </div>
                <div className="mt-6 pt-4 border-t border-[var(--border-subtle)]">
                  <div className="h-10 rounded-lg bg-[var(--bg-category-bar)]" />
                </div>
              </div>
              <div className="lg:col-span-7">
                <div className="rounded-[12px] border border-[var(--border-subtle)] overflow-hidden bg-[var(--bg-category-bar)]">
                  <div className="aspect-[16/10] sm:aspect-auto sm:h-[330px] lg:h-[390px] w-full bg-[var(--bg-category-bar)]" />
                </div>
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
      className="relative perf-offscreen-news"
    >
      <div className="site-container">
        <div className="relative overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
          <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-stretch">
            {/* Left editorial news column */}
            <div className="lg:col-span-5 flex flex-col justify-between py-1 min-w-0">
              <div>
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] text-[12.5px] font-bold uppercase tracking-wider text-[var(--accent-text)]">
                  <Newspaper className="w-3.5 h-3.5" />
                  <span>{t('newsHeroTagline')}</span>
                </span>

                <h2
                  className="mt-3.5 font-display font-extrabold text-[var(--text-main)] tracking-tight text-balance leading-[1.2] break-words line-clamp-3 min-h-[3.6em]"
                  style={{ fontSize: 'clamp(1.35rem, 2.2vw, 1.85rem)', lineHeight: 1.2 }}
                >
                  {activeArticle.title}
                </h2>

                <p className="mt-3 text-[15px] leading-[1.55] text-[var(--text-muted)] max-w-lg line-clamp-3 min-h-[4.65em]">
                  {activeArticle.summary}
                </p>

                <div className="mt-5 grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => onReadArticle(activeArticle)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 h-10 sm:h-auto px-3 sm:px-5 py-2.5 rounded-xl bg-accent text-accent-fg text-[12.5px] sm:text-sm font-bold hover:bg-accent-hover transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span className="truncate">{t('readNews')}</span>
                    <ArrowRight className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  </button>

                  <button
                    type="button"
                    onClick={onOpenAllNews}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 sm:gap-2 h-10 sm:h-auto px-3 sm:px-4 py-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-main)] text-[12.5px] sm:text-sm font-semibold hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span className="truncate">{t('allNews')}</span>
                  </button>
                </div>
              </div>

              {/* Synchronized spotlight metadata readout */}
              <div className="mt-6 pt-4 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between gap-3 text-[12.5px] text-[var(--text-muted)]">
                  <span className="font-semibold uppercase tracking-wider text-[12.5px] text-[var(--accent-text)]">
                    {t('featuredNews')}
                  </span>
                  <span className="font-mono tabular-nums font-bold text-[var(--text-main)]">
                    {String(safeIndex + 1).padStart(2, '0')} /{' '}
                    {String(slides.length).padStart(2, '0')}
                  </span>
                </div>
                <p className="mt-1.5 font-display text-base font-bold text-[var(--text-main)] truncate">
                  {activeArticle.title}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] text-[var(--text-muted)]">
                  <span className="font-semibold text-[var(--text-main)]">
                    {activeArticle.category}
                  </span>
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
              tabIndex={0}
              role="region"
              aria-roledescription="carousel"
              aria-label="Öne çıkan haber galerisi"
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
                    maxEdge={1280}
                    sizes="(max-width: 1024px) 100vw, 60vw"
                    loading="lazy"
                    variant="hero"
                    className="w-full h-full"
                  />

                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/85 via-black/40 to-transparent z-20"
                  />

                  <div className="absolute inset-x-0 bottom-0 z-20 p-4 sm:p-5 flex items-end justify-between gap-4 text-left">
                    <div className="min-w-0">
                      <p className="text-[12.5px] sm:text-[13px] font-medium text-zinc-200 truncate">
                        {activeArticle.category}
                        {formattedDate ? ` · ${formattedDate}` : ''}
                      </p>
                      <p className="mt-0.5 font-display text-base sm:text-lg font-bold text-white truncate">
                        {activeArticle.title}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-xs font-bold whitespace-nowrap shrink-0">
                      <span>{t('readNews')}</span>
                      <ArrowUpRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </button>

                {slides.length > 1 && (
                  <div className="absolute top-3 right-3 z-30 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handlePrev}
                      aria-label="Önceki haber"
                      className="w-9 h-9 rounded-xl bg-black/75 border border-white/20 text-white hover:border-accent hover:text-accent transition-colors duration-150 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      aria-label="Sonraki haber"
                      className="w-9 h-9 rounded-xl bg-black/75 border border-white/20 text-white hover:border-accent hover:text-accent transition-colors duration-150 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {slides.length > 1 && (
                <div
                  className={`grid ${thumbGridCols} gap-2 border-t border-[var(--border-strip)] bg-[var(--bg-strip)] p-2.5 sm:p-3`}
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
                        className={`relative h-12 sm:h-15 bg-[var(--bg-surface)] rounded-lg overflow-hidden cursor-pointer transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
                          isActive
                            ? 'border-2 border-[var(--accent)] opacity-100'
                            : 'border border-[var(--border-strip)] opacity-85 hover:opacity-100 hover:border-[var(--accent-text)]'
                        }`}
                      >
                        <NewsCoverPhoto
                          src={article.coverUrl}
                          alt={article.title}
                          maxEdge={320}
                          sizes="(max-width: 640px) 20vw, 140px"
                          loading="lazy"
                          variant="card"
                          showSignature={false}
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

