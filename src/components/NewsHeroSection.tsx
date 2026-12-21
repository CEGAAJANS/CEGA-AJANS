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
        className="relative py-4 sm:py-6"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-6 sm:px-7 sm:py-8 lg:px-9 lg:py-10">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch animate-pulse">
              <div className="lg:col-span-5 flex flex-col justify-between py-1">
                <div>
                  <div className="h-6 w-44 rounded-full bg-[var(--bg-category-bar)]" />
                  <div className="mt-4 h-28 rounded-xl bg-[var(--bg-category-bar)]" />
                  <div className="mt-4 h-16 rounded-xl bg-[var(--bg-category-bar)]" />
                  <div className="mt-7 flex gap-3">
                    <div className="h-11 w-32 rounded-xl bg-[var(--bg-category-bar)]" />
                    <div className="h-11 w-36 rounded-xl bg-[var(--bg-category-bar)]" />
                  </div>
                </div>
                <div className="mt-8 pt-5 border-t border-[var(--border-subtle)]">
                  <div className="h-10 rounded-lg bg-[var(--bg-category-bar)]" />
                </div>
              </div>
              <div className="lg:col-span-7">
                <div className="rounded-[12px] border border-[var(--border-subtle)] overflow-hidden bg-[var(--bg-page)] shadow-lg">
                  <div className="h-[250px] sm:h-[330px] lg:h-[400px] bg-[var(--bg-category-bar)]" />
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
      className="relative py-4 sm:py-6"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="relative overflow-hidden rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-6 sm:px-7 sm:py-8 lg:px-9 lg:py-10 shadow-xs">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-28 right-0 w-[460px] h-[460px] rounded-full bg-accent/10 blur-[120px] dark:bg-accent/[0.06]"
          />

          <div className="relative grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
            {/* Left editorial news column */}
            <div className="hidden lg:flex lg:col-span-5 flex-col justify-between py-1 min-w-0">
              <div>
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] text-[11px] font-bold uppercase tracking-wider text-[var(--accent)]">
                  <Newspaper className="w-3.5 h-3.5" />
                  <span>{t('newsHeroTagline')}</span>
                </span>

                <h2
                  className="mt-4 font-display font-extrabold text-[var(--text-main)] tracking-tight text-balance leading-[1.08] break-words line-clamp-3 min-h-[3.2em]"
                  style={{ fontSize: 'clamp(1.7rem, 2.8vw, 2.5rem)' }}
                >
                  {activeArticle.title}
                </h2>

                <p className="mt-4 text-sm sm:text-base text-[var(--text-muted)] leading-relaxed max-w-lg line-clamp-3 min-h-[4.6em]">
                  {activeArticle.summary}
                </p>

                <div className="mt-7 flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onReadArticle(activeArticle)}
                    className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-accent text-accent-fg text-sm font-bold shadow-md hover:bg-accent-hover hover:-translate-y-0.5 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span>{t('readNews')}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={onOpenAllNews}
                    className="inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-main)] text-sm font-semibold shadow-xs hover:border-[var(--accent)] hover:text-[var(--accent)] hover:-translate-y-0.5 transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                  >
                    <span>{t('allNews')}</span>
                  </button>
                </div>
              </div>

              {/* Synchronized spotlight metadata readout */}
              <div className="mt-8 pt-5 border-t border-[var(--border-subtle)]">
                <div className="flex items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
                  <span className="font-semibold uppercase tracking-wider text-[11px] text-[var(--accent)]">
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
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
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
              className="lg:col-span-7 flex flex-col min-w-0"
              onMouseEnter={() => setIsPaused(true)}
              onMouseLeave={() => setIsPaused(false)}
              onFocus={() => setIsPaused(true)}
              onBlur={() => setIsPaused(false)}
            >
              <div className="flex-1 flex flex-col rounded-[12px] border border-[var(--border-subtle)] overflow-hidden bg-[var(--bg-page)] shadow-lg">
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
                    priority
                    variant="hero"
                    className="w-full h-full"
                    imgClassName="transition-transform duration-500 ease-out group-hover:scale-[1.03]"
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
                      <p className="mt-0.5 font-display text-base sm:text-lg font-bold text-white truncate">
                        {activeArticle.title}
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-xs font-bold shadow-sm whitespace-nowrap shrink-0 mb-4 sm:mb-5">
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
                      className="w-9 h-9 rounded-xl bg-black/60 backdrop-blur-sm border border-white/20 text-white hover:border-accent hover:text-accent transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={handleNext}
                      aria-label="Sonraki haber"
                      className="w-9 h-9 rounded-xl bg-black/60 backdrop-blur-sm border border-white/20 text-white hover:border-accent hover:text-accent transition-colors flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>

              {slides.length > 1 && (
                <div
                  className={`grid ${thumbGridCols} gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-category-bar)] p-2.5`}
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
                        className={`relative h-12 sm:h-15 rounded-lg border-2 overflow-hidden cursor-pointer transition-all duration-150 focus-visible:outline-2 focus-visible:outline-accent ${
                          isActive
                            ? 'border-[var(--accent)] opacity-100 shadow-xs'
                            : 'border-transparent opacity-60 hover:opacity-95 hover:border-[var(--border-subtle)]'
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

