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

  const albumsSubtitle =
    albumCount > 0
      ? lang === 'en'
        ? `${albumCount} albums · ${photoCount.toLocaleString('en-US')} photos`
        : `${albumCount} albüm · ${photoCount.toLocaleString('tr-TR')} kare`
      : t('quickAlbumsSubtitle');

  const newsSubtitle =
    newsCount > 0
      ? lang === 'en'
        ? `${newsCount} latest sports stories`
        : `${newsCount} güncel spor haberi`
      : t('quickNewsSubtitle');

  const ktffSubtitle =
    liveMatchesCount > 0
      ? lang === 'en'
        ? `${liveMatchesCount} live now · Standings`
        : `${liveMatchesCount} maç canlı · Puan durumu`
      : t('quickKtffSubtitle');

  const cards = [
    {
      id: 'albums',
      title: t('navAlbums'),
      subtitle: albumsSubtitle,
      icon: Images,
      onClick: onOpenAlbums,
    },
    {
      id: 'news',
      title: t('navNews'),
      subtitle: newsSubtitle,
      icon: Newspaper,
      onClick: onOpenNews,
    },
    {
      id: 'ktff',
      title: t('navLeaguesStandings'),
      subtitle: ktffSubtitle,
      icon: Trophy,
      onClick: onOpenKtff,
    },
  ];

  return (
    <section aria-label={t('quickAccessLabel')} className="relative">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3.5 sm:pt-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3.5">
          {cards.map((card) => {
            const Icon = card.icon;
            return (
              <button
                key={card.id}
                type="button"
                onClick={card.onClick}
                className="group w-full text-left flex items-center justify-between gap-3 px-3.5 py-2.5 sm:px-4 sm:py-3 rounded-xl border border-slate-200/95 dark:border-zinc-800/90 bg-white dark:bg-[#12141B] hover:border-accent/80 dark:hover:border-accent/65 shadow-[0_4px_14px_rgba(15,23,42,0.04)] dark:shadow-none hover:shadow-[0_6px_20px_rgba(15,23,42,0.08)] active:scale-[0.99] transition-all duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg border border-amber-500/25 dark:border-amber-400/20 bg-amber-500/12 dark:bg-amber-400/10 text-amber-700 dark:text-accent flex items-center justify-center shrink-0 transition-colors group-hover:bg-accent group-hover:text-accent-fg group-hover:border-accent">
                    <Icon className="w-4 h-4 sm:w-[18px] sm:h-[18px]" strokeWidth={2.1} />
                  </span>
                  <div className="min-w-0">
                    <p className="font-display text-sm sm:text-[15px] font-bold text-slate-950 dark:text-white leading-tight truncate group-hover:text-amber-700 dark:group-hover:text-accent transition-colors">
                      {card.title}
                    </p>
                    <p className="mt-0.5 text-[11px] sm:text-xs text-slate-500 dark:text-zinc-400 tabular-nums truncate">
                      {card.subtitle}
                    </p>
                  </div>
                </div>

                <ChevronRight
                  className="w-4 h-4 text-slate-400 dark:text-zinc-500 group-hover:text-accent group-hover:translate-x-0.5 transition-all shrink-0"
                  strokeWidth={2.2}
                />
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
});

