import React, { useLayoutEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Images, Newspaper, Search, Share2 } from 'lucide-react';
import type { Album, NewsArticle } from '../types';
import { NewsCoverPhoto } from './NewsCoverPhoto';
import { useLanguage } from '../lib/i18n';

interface NewsPageProps {
  news: NewsArticle[];
  albums: Album[];
  loading?: boolean;
  selectedSlug: string | null;
  previewArticle?: NewsArticle | null;
  onSelectArticle: (article: NewsArticle | null) => void;
  onShareArticle: (article: NewsArticle) => void;
  onOpenAlbum: (album: Album) => void;
  onBackHome: () => void;
}

function formatNewsDate(iso: string, lang: 'tr' | 'en'): string {
  try {
    return new Date(iso).toLocaleDateString(lang === 'en' ? 'en-US' : 'tr-TR', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return '';
  }
}

export const NewsPage: React.FC<NewsPageProps> = ({
  news,
  albums,
  loading = false,
  selectedSlug,
  previewArticle = null,
  onSelectArticle,
  onShareArticle,
  onOpenAlbum,
  onBackHome,
}) => {
  const { lang, t } = useLanguage();
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const htmlEl = document.documentElement;
    const bodyEl = document.body;
    const prevHtml = htmlEl.style.scrollBehavior;
    const prevBody = bodyEl.style.scrollBehavior;
    htmlEl.style.scrollBehavior = 'auto';
    bodyEl.style.scrollBehavior = 'auto';
    htmlEl.scrollTop = 0;
    bodyEl.scrollTop = 0;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    htmlEl.style.scrollBehavior = prevHtml;
    bodyEl.style.scrollBehavior = prevBody;
  }, [selectedSlug]);

  const categories = useMemo(() => {
    const set = new Set<string>(['ALL']);
    for (const item of news) {
      if (item.category) set.add(item.category);
    }
    return Array.from(set);
  }, [news]);

  const activeArticle = useMemo(() => {
    if (!selectedSlug) return null;
    const pubMatch = news.find((n) => n.slug === selectedSlug);
    if (pubMatch) return pubMatch;
    if (previewArticle && previewArticle.slug === selectedSlug) {
      return previewArticle;
    }
    return null;
  }, [news, selectedSlug, previewArticle]);

  const filteredNews = useMemo(() => {
    return news.filter((item) => {
      const catMatch = categoryFilter === 'ALL' || item.category === categoryFilter;
      const q = searchQuery.trim().toLowerCase();
      const qMatch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q);
      return catMatch && qMatch;
    });
  }, [news, categoryFilter, searchQuery]);

  if (activeArticle) {
    const linkedAlbum = activeArticle.albumId
      ? albums.find((a) => a.id === activeArticle.albumId)
      : undefined;
    const otherArticles = news.filter((n) => n.id !== activeArticle.id).slice(0, 3);

    return (
      <article className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
          <button
            type="button"
            onClick={() => onSelectArticle(null)}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-accent transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{t('allNews')}</span>
          </button>

          {activeArticle.status !== 'draft' && (
            <button
              type="button"
              onClick={() => onShareArticle(activeArticle)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('share')}</span>
            </button>
          )}
        </div>

        {activeArticle.status === 'draft' && (
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-300">
            <span>
              TASLAK ÖNİZLEME — Bu haber şu an taslak modunda, ziyaretçilere görünmez.
            </span>
            <span className="text-[11px] font-medium opacity-80">
              Yayına almak için Yönetim Paneli &rarr; Yayınla butonunu kullanın.
            </span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-300">
          <span className="text-accent font-semibold">{activeArticle.category}</span>
          <span aria-hidden="true">·</span>
          <span>{formatNewsDate(activeArticle.publishedAt, lang)}</span>
          <span aria-hidden="true">·</span>
          <span>{activeArticle.author}</span>
        </div>

        <h1 className="mt-3 font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance leading-[1.15]">
          {activeArticle.title}
        </h1>

        <p className="mt-4 text-base sm:text-lg text-zinc-700 dark:text-zinc-200 leading-relaxed">
          {activeArticle.summary}
        </p>

        <div className="mt-6 rounded-2xl border border-zinc-200 dark:border-zinc-700/85 overflow-hidden bg-zinc-200 dark:bg-zinc-900 aspect-[16/10]">
          <NewsCoverPhoto
            src={activeArticle.coverUrl}
            alt={activeArticle.title}
            maxEdge={1100}
            sizes="(max-width: 896px) 100vw, 832px"
            priority
            variant="hero"
            className="w-full h-full"
          />
        </div>

        <div className="mt-8 space-y-4 text-sm sm:text-base text-zinc-800 dark:text-zinc-200 leading-relaxed whitespace-pre-line">
          {activeArticle.content}
        </div>

        <div className="mt-8 p-5 rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] shadow-xs dark:shadow-[0_10px_28px_rgba(0,0,0,0.4)] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="text-xs text-zinc-600 dark:text-zinc-300">
            <p className="font-semibold text-zinc-950 dark:text-white">
              Telif Hakkı: © {new Date().getFullYear()} Cemil Garip &amp; Tandoğan Garip
            </p>
            <p className="mt-1">
              Bu haber ve görseller izinsiz kopyalanamaz veya yapay zeka araçlarıyla düzenlenemez.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {linkedAlbum && (
              <button
                type="button"
                onClick={() => onOpenAlbum(linkedAlbum)}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700/85 bg-zinc-50 dark:bg-[#222530] text-xs font-semibold text-zinc-900 dark:text-white hover:border-accent hover:text-accent transition-colors cursor-pointer"
              >
                <Images className="w-3.5 h-3.5" />
                <span>{t('openAlbum')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onShareArticle(activeArticle)}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{t('share')}</span>
            </button>
          </div>
        </div>

        {otherArticles.length > 0 && (
          <div className="mt-12 pt-8 border-t border-zinc-200 dark:border-zinc-800">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white mb-4">Diğer Haberler</h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {otherArticles.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onSelectArticle(item)}
                  className="text-left rounded-xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] p-4 hover:border-accent/60 transition-colors cursor-pointer shadow-xs dark:shadow-none"
                >
                  <p className="text-[11px] font-medium text-accent">{item.category}</p>
                  <p className="mt-1 text-sm font-semibold text-zinc-950 dark:text-white line-clamp-2">{item.title}</p>
                </button>
              ))}
            </div>
          </div>
        )}
      </article>
    );
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-accent transition-colors mb-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('navBackHome')}</span>
          </button>

          <div className="flex items-center gap-2 text-xs font-semibold text-accent">
            <Newspaper className="w-4 h-4" />
            <span>{t('newsBrandLabel')}</span>
          </div>
          <h1 className="mt-2 font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance">
            {t('navNews')}
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300 max-w-2xl">
            {lang === 'en'
              ? 'On-pitch coverage, match reports and announcements through the lens of Cemil Garip & Tandoğan Garip.'
              : 'Cemil Garip ve Tandoğan Garip objektifinden saha içi gelişmeler, karşılaşma raporları ve duyurular. Her haberi doğrudan bağlantısıyla sosyal medyada paylaşabilirsiniz.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={lang === 'en' ? 'Search news...' : 'Haberlerde ara...'}
              className="w-full sm:w-56 pl-9 pr-3 py-2 rounded-xl bg-white dark:bg-[#181A22] border border-zinc-300 dark:border-zinc-700/85 text-xs text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-400 focus:outline-none focus:border-accent"
            />
          </div>
        </div>
      </div>

      {/* Category Filter */}
      <div className="mt-6 flex flex-wrap items-center gap-1.5">
        {categories.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategoryFilter(cat)}
            className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              categoryFilter === cat
                ? 'bg-accent text-accent-fg'
                : 'bg-white dark:bg-[#181A22] border border-zinc-200 dark:border-zinc-700/85 text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            {cat === 'ALL' ? t('all') : cat}
          </button>
        ))}
      </div>

      {loading && news.length === 0 ? (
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
                  <div className="h-3 w-20 rounded bg-zinc-200 dark:bg-zinc-700/70" />
                  <div className="h-3 w-24 rounded bg-zinc-200 dark:bg-zinc-700/70" />
                </div>
                <div className="h-5 w-11/12 rounded bg-zinc-200 dark:bg-zinc-700/70" />
                <div className="h-5 w-3/4 rounded bg-zinc-200 dark:bg-zinc-700/70" />
                <div className="space-y-1.5 pt-1">
                  <div className="h-3 w-full rounded bg-zinc-200 dark:bg-zinc-700/70" />
                  <div className="h-3 w-5/6 rounded bg-zinc-200 dark:bg-zinc-700/70" />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : filteredNews.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] p-12 text-center shadow-xs dark:shadow-none">
          <p className="text-base font-semibold text-zinc-950 dark:text-white">{t('noMatchingNews')}</p>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
            {t('noMatchingNewsHint')}
          </p>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredNews.map((article) => (
            <article
              key={article.id}
              className="rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] overflow-hidden flex flex-col justify-between group shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_12px_32px_rgba(0,0,0,0.4)] hover:border-accent/55 transition-colors"
            >
              <div>
                <button
                  type="button"
                  onClick={() => onSelectArticle(article)}
                  className="w-full block aspect-[16/10] overflow-hidden bg-zinc-200 dark:bg-zinc-900 cursor-pointer"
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
                    <span>{formatNewsDate(article.publishedAt, lang)}</span>
                  </div>
                  <h2 className="mt-2 font-display text-lg font-bold text-zinc-950 dark:text-white leading-snug">
                    <button
                      type="button"
                      onClick={() => onSelectArticle(article)}
                      className="text-left hover:text-accent transition-colors cursor-pointer"
                    >
                      {article.title}
                    </button>
                  </h2>
                  <p className="mt-2 text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed line-clamp-3">
                    {article.summary}
                  </p>
                </div>
              </div>

              <div className="px-5 pb-5 pt-3 border-t border-zinc-200 dark:border-zinc-700/70 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onShareArticle(article)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700/85 bg-transparent dark:bg-[#222530] text-xs font-medium text-zinc-700 dark:text-zinc-100 hover:border-accent hover:text-accent transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{t('share')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onSelectArticle(article)}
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
    </section>
  );
};
