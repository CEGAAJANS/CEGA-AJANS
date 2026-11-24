import React from 'react';
import { ArrowRight, Newspaper, Share2 } from 'lucide-react';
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

export const NewsSection: React.FC<NewsSectionProps> = ({
  news,
  loading = false,
  onReadArticle,
  onShareArticle,
  onOpenAllNews,
}) => {
  const { t } = useLanguage();
  const previewNews = news.slice(0, 3);

  return (
    <section
      id="haberler"
      className="border-t border-zinc-200 dark:border-zinc-800/80 bg-[#F4F4F5] dark:bg-[#050505] py-12 sm:py-16 lg:py-20"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-zinc-200 dark:border-zinc-800/80">
          <div>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-accent">
              <Newspaper className="w-4 h-4" />
              <span>{t('newsBrandLabel')}</span>
            </div>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance">
              {t('navNews')}
            </h2>
          </div>

          <button
            type="button"
            onClick={onOpenAllNews}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700/90 bg-white dark:bg-[#181A22] text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-accent hover:text-accent transition-colors whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
          >
            <span>
              {t('allNews')} ({news.length})
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {loading && previewNews.length === 0 ? (
          <div
            aria-label="Haberler yükleniyor"
            className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6"
          >
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] overflow-hidden animate-pulse"
              >
                <div className="aspect-[16/10] bg-zinc-200 dark:bg-zinc-800" />
                <div className="p-5 space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="h-3 w-20 rounded bg-zinc-200 dark:bg-zinc-700" />
                    <div className="h-3 w-24 rounded bg-zinc-200 dark:bg-zinc-700" />
                  </div>
                  <div className="h-5 w-11/12 rounded bg-zinc-200 dark:bg-zinc-700" />
                  <div className="h-5 w-3/4 rounded bg-zinc-200 dark:bg-zinc-700" />
                  <div className="space-y-1.5 pt-1">
                    <div className="h-3 w-full rounded bg-zinc-200 dark:bg-zinc-700" />
                    <div className="h-3 w-5/6 rounded bg-zinc-200 dark:bg-zinc-700" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : previewNews.length === 0 ? (
          <div className="mt-8 rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] p-10 text-center">
            <p className="text-sm font-medium text-zinc-900 dark:text-white">
              {t('noNewsYet')}
            </p>
          </div>
        ) : (
          <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {previewNews.map((article) => (
              <article
                key={article.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] overflow-hidden flex flex-col justify-between group shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_12px_28px_rgba(0,0,0,0.45)]"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => onReadArticle(article)}
                    className="w-full block aspect-[16/10] overflow-hidden bg-zinc-200 dark:bg-[#111319] cursor-pointer"
                  >
                    <NewsCoverPhoto
                      src={article.coverUrl}
                      alt={article.title}
                      maxEdge={760}
                      sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                      loading="lazy"
                      variant="card"
                      className="w-full h-full"
                      imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                  </button>

                  <div className="p-5">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-300">
                      <span className="text-accent font-semibold">{article.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatTrDate(article.publishedAt)}</span>
                    </div>

                    <h3 className="mt-2 font-display text-lg font-bold text-zinc-950 dark:text-white leading-snug line-clamp-2">
                      <button
                        type="button"
                        onClick={() => onReadArticle(article)}
                        className="text-left hover:text-accent transition-colors cursor-pointer"
                      >
                        {article.title}
                      </button>
                    </h3>

                    <p className="mt-2 text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-3">
                      {article.summary}
                    </p>
                  </div>
                </div>

                <div className="px-5 pb-5 pt-3 border-t border-zinc-200 dark:border-zinc-700/75 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onShareArticle(article)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-transparent dark:bg-[#21242E] text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-accent hover:text-accent transition-colors cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{t('share')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onReadArticle(article)}
                    className="inline-flex items-center gap-1 text-xs font-bold text-accent hover:text-accent-hover transition-colors cursor-pointer"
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
};
