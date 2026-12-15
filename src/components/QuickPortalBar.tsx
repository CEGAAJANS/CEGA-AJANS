import React from 'react';
import { ArrowUpRight } from 'lucide-react';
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

  const archiveKicker = lang === 'en' ? 'Photo Archive' : 'Fotoğraf Arşivi';
  const albumsSubtitle =
    albumCount > 0
      ? lang === 'en'
        ? `${albumCount} albums · ${photoCount.toLocaleString(locale)} photos`
        : `${albumCount} albüm · ${photoCount.toLocaleString(locale)} kare`
      : t('quickAlbumsSubtitle');

  const albumsHeroMetric =
    photoCount > 0
      ? photoCount.toLocaleString(locale)
      : albumCount > 0
        ? String(albumCount)
        : '';

  const newsSubtitle =
    newsCount > 0
      ? lang === 'en'
        ? `${newsCount} latest stories`
        : `${newsCount} güncel haber`
      : t('quickNewsSubtitle');

  const ktffShortTitle = lang === 'en' ? 'Fixtures & Tables' : 'Fikstür & Puan';
  const ktffSubtitle =
    liveMatchesCount > 0
      ? lang === 'en'
        ? `${liveMatchesCount} live · Standings`
        : `${liveMatchesCount} canlı · Tablo`
      : lang === 'en'
        ? 'Live scores · Tables'
        : 'Canlı skor · Tablo';

  return (
    <section aria-label={t('quickAccessLabel')} className="relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3.5 sm:pt-4">
        <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 sm:gap-3 items-stretch">
          {/* Primary Asymmetric Feature Block: Albümler */}
          <button
            type="button"
            onClick={onOpenAlbums}
            className="group col-span-2 sm:col-span-6 w-full text-left rounded-2xl px-4 py-3.5 sm:px-5 sm:py-4 border border-zinc-900 dark:border-white/[0.10] bg-zinc-950 dark:bg-gradient-to-r dark:from-[#141720] dark:to-[#101218] text-white hover:border-accent/70 active:scale-[0.99] transition-all duration-150 flex items-center justify-between gap-3 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="min-w-0">
              <p className="text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-[#F2B705]">
                {archiveKicker}
              </p>
              <p className="font-display text-base sm:text-[17px] font-bold leading-tight mt-0.5 text-white group-hover:text-[#F2B705] transition-colors truncate">
                {t('navAlbums')}
              </p>
              <p className="text-xs text-zinc-400 mt-0.5 tabular-nums truncate">
                {albumsSubtitle}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {albumsHeroMetric && (
                <span className="font-display text-2xl sm:text-[26px] font-extrabold tabular-nums tracking-tight leading-none text-white">
                  {albumsHeroMetric}
                </span>
              )}
              <ArrowUpRight
                className="w-4 h-4 text-[#F2B705] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0"
                strokeWidth={2.2}
              />
            </div>
          </button>

          {/* Secondary Split Block 1: Haberler */}
          <button
            type="button"
            onClick={onOpenNews}
            className="group col-span-1 sm:col-span-3 w-full text-left rounded-2xl px-3.5 py-3 sm:px-4 sm:py-4 border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#101218] text-zinc-950 dark:text-white hover:border-zinc-400 dark:hover:border-white/20 active:scale-[0.99] transition-all duration-150 flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-[15px] font-bold leading-tight truncate group-hover:text-[#B57C00] dark:group-hover:text-[#F2B705] transition-colors">
                {t('navNews')}
              </p>
              <p className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums truncate">
                {newsSubtitle}
              </p>
            </div>
            <ArrowUpRight
              className="w-4 h-4 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-[#F2B705] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
              strokeWidth={2}
            />
          </button>

          {/* Secondary Split Block 2: Fikstür & Puan */}
          <button
            type="button"
            onClick={onOpenKtff}
            className="group col-span-1 sm:col-span-3 w-full text-left rounded-2xl px-3.5 py-3 sm:px-4 sm:py-4 border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#101218] text-zinc-950 dark:text-white hover:border-zinc-400 dark:hover:border-white/20 active:scale-[0.99] transition-all duration-150 flex items-center justify-between gap-2 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <div className="min-w-0">
              <p className="font-display text-sm sm:text-[15px] font-bold leading-tight truncate group-hover:text-[#B57C00] dark:group-hover:text-[#F2B705] transition-colors">
                <span className="sm:hidden">{ktffShortTitle}</span>
                <span className="hidden sm:inline">{t('navLeaguesStandings')}</span>
              </p>
              <p className="text-[11px] sm:text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 tabular-nums truncate flex items-center gap-1.5">
                {liveMatchesCount > 0 && (
                  <span
                    aria-hidden="true"
                    className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-pulse shrink-0"
                  />
                )}
                <span className="truncate">{ktffSubtitle}</span>
              </p>
            </div>
            <ArrowUpRight
              className="w-4 h-4 text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-900 dark:group-hover:text-[#F2B705] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all shrink-0"
              strokeWidth={2}
            />
          </button>
        </div>
      </div>
    </section>
  );
});
