import React from 'react';
import { ChevronRight, Images, Newspaper, Trophy } from 'lucide-react';
import { useLanguage } from '../lib/i18n';

interface QuickPortalBarProps {
  albumCount: number;
  photoCount: number;
  newsCount: number;
  liveMatchesCount: number;
  onOpenAlbums: () => void;
  onOpenNews: () => void;
  onOpenKtff: () => void;
}

export const QuickPortalBar: React.FC<QuickPortalBarProps> = React.memo(({
  albumCount,
  photoCount,
  newsCount,
  liveMatchesCount,
  onOpenAlbums,
  onOpenNews,
  onOpenKtff,
}) => {
  const { lang, t } = useLanguage();
  const locale = lang === 'en' ? 'en-US' : 'tr-TR';

  const albumsSubtitle =
    albumCount > 0
      ? lang === 'en'
        ? `${albumCount} albums · ${photoCount.toLocaleString(locale)} photos`
        : `${albumCount} albüm · ${photoCount.toLocaleString(locale)} kare`
      : t('quickAlbumsSubtitle');

  const newsSubtitle =
    newsCount > 0
      ? lang === 'en'
        ? `${newsCount} sports articles`
        : `${newsCount} spor haberi`
      : t('quickNewsSubtitle');

  const ktffSubtitle =
    liveMatchesCount > 0
      ? lang === 'en'
        ? `${liveMatchesCount} live · Standings`
        : `${liveMatchesCount} canlı maç · Tablo`
      : t('quickKtffSubtitle');

  return (
    <section aria-label={t('quickAccessLabel')} className="relative">
      <div className="site-container">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {/* Card 1: Albümler */}
          <button
            type="button"
            onClick={onOpenAlbums}
            className="group w-full text-left rounded-[12px] p-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)] transition-colors duration-150 flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-subtle)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                <Images className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-[15px] font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)] transition-colors duration-150 truncate">
                  {t('navAlbums')}{' '}
                  {photoCount > 0 && (
                    <span className="text-xs font-mono text-[var(--accent-text)] tabular-nums">
                      ({photoCount.toLocaleString(locale)})
                    </span>
                  )}
                </p>
                <p className="text-[12.5px] text-[var(--text-muted)] truncate">
                  {albumsSubtitle}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-text)] transition-colors duration-150 shrink-0" />
          </button>

          {/* Card 2: Haberler */}
          <button
            type="button"
            onClick={onOpenNews}
            className="group w-full text-left rounded-[12px] p-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)] transition-colors duration-150 flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-sky-500/15 border border-sky-500/30 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                <Newspaper className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-[15px] font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)] transition-colors duration-150 truncate">
                  {t('navNews')}
                </p>
                <p className="text-[12.5px] text-[var(--text-muted)] truncate">
                  {newsSubtitle}
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-[var(--accent-text)] transition-colors duration-150 shrink-0" />
          </button>

          {/* Card 3: Fikstürler & Puan Durumu */}
          <button
            type="button"
            onClick={onOpenKtff}
            className="group w-full text-left rounded-[12px] p-4 border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-red-500/60 transition-colors duration-150 flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="flex items-center gap-3 min-w-0">
              <span className="w-10 h-10 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
                <Trophy className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <p className="font-display text-sm sm:text-[15px] font-bold text-[var(--text-main)] group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors duration-150 truncate">
                  {t('navLeaguesStandings')}
                </p>
                <p className="text-[12.5px] text-[var(--text-muted)] truncate flex items-center gap-1.5">
                  {liveMatchesCount > 0 && (
                    <span
                      aria-hidden="true"
                      className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0"
                    />
                  )}
                  <span className="truncate">{ktffSubtitle}</span>
                </p>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-[var(--text-muted)] group-hover:text-red-500 transition-colors duration-150 shrink-0" />
          </button>
        </div>
      </div>
    </section>
  );
});
