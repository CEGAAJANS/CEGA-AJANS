import React, { useMemo, useRef } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Newspaper, Share2 } from 'lucide-react';
import type { NewsArticle } from '../types';
import { NewsCoverPhoto } from './NewsCoverPhoto';
import { useLanguage } from '../lib/i18n';

interface NewsSectionProps {
  news: NewsArticle[];
  loading?: boolean;
  onReadArticle: (article: NewsArticle) => void;
  onShareArticle: (article: NewsArticle) => void;
  onOpenAllNews: () => void;
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function isNewsWithinLastMonth(article: NewsArticle, nowMs = Date.now()): boolean {
  if (!article.publishedAt) return false;
  const ts = Date.parse(article.publishedAt);
  return Number.isFinite(ts) && ts >= nowMs - THIRTY_DAYS_MS;
}

function formatTrDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export const NewsSection: React.FC<NewsSectionProps> = React.memo(({
  news,
  loading = false,
  onReadArticle,
  onShareArticle,
  onOpenAllNews,
}) => {
  const { t } = useLanguage();
  const carouselRef = useRef<HTMLDivElement>(null);
  const dragStateRef = useRef<{ startX: number; scrollLeft: number; dragged: boolean } | null>(null);

  const recentNews = useMemo(() => {
    const nowMs = Date.now();
    return news.filter((article) => isNewsWithinLastMonth(article, nowMs));
  }, [news]);

  const scrollCarousel = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 380, behavior: 'smooth' });
  };

  return (
    <section
      id="haberler"
      className="py-10 sm:py-14 perf-offscreen-section"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--accent)]">
              <Newspaper className="w-3.5 h-3.5" />
              <span>{t('newsBrandLabel')}</span>
            </div>
            <h2 className="mt-1.5 font-display text-2xl sm:text-3xl font-extrabold text-[var(--text-main)] tracking-tight text-balance">
              {t('navNews')}
            </h2>
            <p className="mt-1 text-xs text-[var(--text-muted)]">
              {t('lastMonthNewsNote')}
              {recentNews.length > 0 ? ` · ${recentNews.length}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-auto">
            {recentNews.length > 1 && (
              <div className="hidden sm:flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => scrollCarousel(-1)}
                  aria-label="Önceki haberler"
                  className="w-9 h-9 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollCarousel(1)}
                  aria-label="Sonraki haberler"
                  className="w-9 h-9 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] flex items-center justify-center text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={onOpenAllNews}
              className="inline-flex items-center gap-2 px-[14px] py-[8px] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t('allNews')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {loading && recentNews.length === 0 ? (
          <div
            aria-label="Haberler yükleniyor"
            className="mt-7 flex items-stretch gap-4 sm:gap-5 overflow-x-auto pb-3 no-scrollbar"
          >
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="w-[82vw] max-w-[330px] sm:w-[340px] lg:w-[376px] shrink-0 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden animate-pulse"
              >
                <div className="aspect-[16/10] bg-[var(--bg-category-bar)]" />
                <div className="p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="h-5 w-20 rounded-full bg-[var(--bg-category-bar)]" />
                    <div className="h-3 w-24 rounded bg-[var(--bg-category-bar)]" />
                  </div>
                  <div className="h-5 w-11/12 rounded bg-[var(--bg-category-bar)]" />
                  <div className="h-5 w-3/4 rounded bg-[var(--bg-category-bar)]" />
                  <div className="space-y-1.5 pt-1">
                    <div className="h-3 w-full rounded bg-[var(--bg-category-bar)]" />
                    <div className="h-3 w-5/6 rounded bg-[var(--bg-category-bar)]" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : recentNews.length === 0 ? (
          <div className="mt-7 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-10 text-center">
            <p className="text-sm font-medium text-[var(--text-main)]">
              {news.length > 0 ? t('noRecentNewsHint') : t('noNewsYet')}
            </p>
            {news.length > 0 && (
              <button
                type="button"
                onClick={onOpenAllNews}
                className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
              >
                <span>{t('viewAllNews')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ) : (
          <div
            ref={carouselRef}
            onPointerDown={(e) => {
              if (e.pointerType !== 'mouse' || e.button !== 0 || !carouselRef.current) return;
              dragStateRef.current = {
                startX: e.clientX,
                scrollLeft: carouselRef.current.scrollLeft,
                dragged: false,
              };
            }}
            onPointerMove={(e) => {
              const st = dragStateRef.current;
              if (!st || e.pointerType !== 'mouse' || !carouselRef.current) return;
              const dx = e.clientX - st.startX;
              if (Math.abs(dx) > 6) st.dragged = true;
              carouselRef.current.scrollLeft = st.scrollLeft - dx;
            }}
            onPointerUp={() => {
              window.setTimeout(() => {
                dragStateRef.current = null;
              }, 0);
            }}
            onPointerCancel={() => {
              dragStateRef.current = null;
            }}
            onClickCapture={(e) => {
              if (dragStateRef.current?.dragged) {
                e.preventDefault();
                e.stopPropagation();
                dragStateRef.current.dragged = false;
              }
            }}
            className="mt-7 flex items-stretch gap-4 sm:gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-3 no-scrollbar select-none"
          >
            {recentNews.map((article) => (
              <article
                key={article.id}
                className="w-[82vw] max-w-[330px] sm:w-[340px] lg:w-[376px] shrink-0 snap-start rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-sm hover:shadow-xl hover:border-[var(--accent)] transition-all duration-300 overflow-hidden flex flex-col justify-between group"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => onReadArticle(article)}
                    className="w-full block aspect-[16/10] overflow-hidden bg-[var(--bg-page)] cursor-pointer"
                  >
                    <NewsCoverPhoto
                      src={article.coverUrl}
                      alt={article.title}
                      maxEdge={760}
                      sizes="(max-width: 640px) 82vw, 376px"
                      loading="lazy"
                      variant="card"
                      className="w-full h-full"
                      imgClassName="transition-transform duration-500 group-hover:scale-105"
                    />
                  </button>

                  <div className="p-5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--text-muted)]">
                      <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] font-bold text-[var(--accent)]">
                        {article.category}
                      </span>
                      <span>·</span>
                      <span>{formatTrDate(article.publishedAt)}</span>
                    </div>

                    <h3 className="mt-3 font-display text-lg font-bold text-[var(--text-main)] leading-snug line-clamp-2">
                      <button
                        type="button"
                        onClick={() => onReadArticle(article)}
                        className="text-left hover:text-[var(--accent)] transition-colors cursor-pointer"
                      >
                        {article.title}
                      </button>
                    </h3>

                    <p className="mt-2 text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed line-clamp-3">
                      {article.summary}
                    </p>
                  </div>
                </div>

                <div className="px-5 pb-4 pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onShareArticle(article)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] text-xs font-medium text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-all cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{t('share')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onReadArticle(article)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[var(--accent)] hover:opacity-85 transition-colors cursor-pointer"
                  >
                    <span>{t('readNews')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
});

