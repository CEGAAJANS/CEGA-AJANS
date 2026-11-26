import React from 'react';
import { ChevronRight, Newspaper } from 'lucide-react';
import type { NewsArticle } from '../types';
import { useLanguage } from '../lib/i18n';

interface NewsStripBarProps {
  news: NewsArticle[];
  loading?: boolean;
  onReadArticle: (article: NewsArticle) => void;
  onOpenAllNews: () => void;
}

function formatShortDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('tr-TR', {
      day: 'numeric',
      month: 'short',
    });
  } catch {
    return '';
  }
}

export const NewsStripBar: React.FC<NewsStripBarProps> = ({
  news,
  loading = false,
  onReadArticle,
  onOpenAllNews,
}) => {
  const { t } = useLanguage();
  if (!news || news.length === 0) {
    if (!loading) return null;
    return (
      <div
        aria-hidden="true"
        className="bg-white/95 dark:bg-[#12141B] border-b border-slate-200/90 dark:border-zinc-700/80"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-10 flex items-center gap-3 animate-pulse">
          <div className="h-5 w-16 rounded-md bg-zinc-200 dark:bg-zinc-800 shrink-0" />
          <div className="h-3.5 flex-1 max-w-md rounded bg-zinc-200 dark:bg-zinc-800" />
        </div>
      </div>
    );
  }

  const stripItems = news.slice(0, 6);

  return (
    <div className="bg-white/95 dark:bg-[#12141B] border-b border-slate-200/90 dark:border-zinc-700/80 text-xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 sm:py-0 sm:h-10 flex items-center justify-between gap-3">
        {/* Static Left Label */}
        <button
          type="button"
          onClick={onOpenAllNews}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-red-500/10 dark:bg-red-500/20 border border-red-500/35 dark:border-red-500/45 font-display text-[11px] font-bold text-red-600 dark:text-red-400 hover:bg-red-500/20 dark:hover:bg-red-500/30 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Newspaper className="w-3.5 h-3.5 shrink-0" />
          <span>{t('navNews')}</span>
        </button>

        {/* Static (Non-Moving) Horizontal News Strip */}
        <div className="flex-1 min-w-0 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-4 whitespace-nowrap">
            {stripItems.map((article, idx) => (
              <React.Fragment key={article.id}>
                {idx > 0 && (
                  <span
                    className="text-zinc-300 dark:text-zinc-600 select-none shrink-0"
                    aria-hidden="true"
                  >
                    |
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => onReadArticle(article)}
                  className="inline-flex items-center gap-2 text-left group shrink-0 cursor-pointer"
                >
                  <span className="text-[11px] font-semibold text-accent shrink-0">
                    {article.category}
                  </span>
                  <span className="text-xs sm:text-[13px] font-medium text-zinc-800 dark:text-zinc-100 group-hover:text-accent transition-colors">
                    {article.title}
                  </span>
                  <span className="hidden md:inline text-[11px] text-zinc-500 dark:text-zinc-300 shrink-0">
                    ({formatShortDate(article.publishedAt)})
                  </span>
                </button>
              </React.Fragment>
            ))}
          </div>
        </div>

        {/* Right Quick Link */}
        <button
          type="button"
          onClick={onOpenAllNews}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 hover:text-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <span className="hidden sm:inline">{t('allNews')}</span>
          <span className="sm:hidden">{t('all')}</span>
          <ChevronRight className="w-3.5 h-3.5 text-accent" />
        </button>
      </div>
    </div>
  );
};
