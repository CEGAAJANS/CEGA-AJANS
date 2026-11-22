import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  BellRing,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import type { KtffLeagueOption, KtffLivePayload, KtffMatchItem } from '../types';
import { KTFF_LEAGUES } from '../data/ktffStaticData';
import { isMatchWithinMinutesOfStarting } from '../utils/matchReminders';
import { TeamLogo } from './TeamLogo';
import { translateMatchStatus, useLanguage } from '../lib/i18n';

interface HomeLiveScoresSectionProps {
  liveData: KtffLivePayload | null;
  loading: boolean;
  error?: string;
  reminderIds: Set<string>;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onRefresh: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onOpenKtffPage: (leagueSlug?: string) => void;
}

type MobileCardDensity = 'mini' | 'compact' | 'normal';

const MOBILE_DENSITY_STORAGE_KEY = 'cegaajans_mobile_scores_density';

export const HomeLiveScoresSection: React.FC<HomeLiveScoresSectionProps> = ({
  liveData,
  loading,
  error,
  reminderIds,
  onToggleReminder,
  onRefresh,
  onSelectMatch,
  onOpenKtffPage,
}) => {
  const { t } = useLanguage();
  const [leagueFilter, setLeagueFilter] = useState<string>('all');
  const [onlyReminders, setOnlyReminders] = useState(false);
  const [mobileDensity, setMobileDensity] = useState<MobileCardDensity>(() => {
    try {
      const saved = localStorage.getItem(MOBILE_DENSITY_STORAGE_KEY);
      if (saved === 'mini' || saved === 'compact' || saved === 'normal') return saved;
    } catch {
      // Ignore storage errors
    }
    return 'compact';
  });
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    try {
      localStorage.setItem(MOBILE_DENSITY_STORAGE_KEY, mobileDensity);
    } catch {
      // Ignore storage errors
    }
  }, [mobileDensity]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const liveMatches = liveData?.liveMatches || [];
  const todayMatches = liveData?.todayMatches || [];
  const recentResults = liveData?.recentResults || [];

  const allLeagueOptions = useMemo<KtffLeagueOption[]>(() => {
    const map = new Map<string, KtffLeagueOption>();
    for (const lg of KTFF_LEAGUES) {
      map.set(lg.slug, lg);
    }
    for (const m of [...liveMatches, ...todayMatches, ...recentResults]) {
      if (m.leagueSlug && !map.has(m.leagueSlug)) {
        const name = m.leagueName || m.leagueSlug;
        map.set(m.leagueSlug, { slug: m.leagueSlug, name, shortName: name });
      }
    }
    return Array.from(map.values());
  }, [liveMatches, todayMatches, recentResults]);

  const matchCountByLeague = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of [...liveMatches, ...todayMatches, ...recentResults]) {
      if (!m.leagueSlug) continue;
      counts.set(m.leagueSlug, (counts.get(m.leagueSlug) || 0) + 1);
    }
    return counts;
  }, [liveMatches, todayMatches, recentResults]);

  const filterMatches = (items: KtffMatchItem[]) =>
    items.filter((m) => {
      const matchesLeague =
        leagueFilter === 'all' || m.leagueSlug === leagueFilter;
      const matchesReminder = !onlyReminders || reminderIds.has(m.id);
      return matchesLeague && matchesReminder;
    });

  const visibleLive = filterMatches(liveMatches);
  const filteredToday = filterMatches(todayMatches);
  const filteredResults = filterMatches(recentResults);

  const totalAllMatchesCount =
    liveMatches.length + todayMatches.length + recentResults.length;

  // Combine upcoming and completed matches without any date/week/count restriction
  const combinedNonLive = [...filteredToday, ...filteredResults];

  const totalReminderCount = reminderIds.size;
  const hasAnyFilteredMatches = visibleLive.length > 0 || combinedNonLive.length > 0;
  const hasStartingSoonReminder = todayMatches.some(
    (m) => reminderIds.has(m.id) && isMatchWithinMinutesOfStarting(m, 30, nowTick)
  );

  return (
    <section
      id="canli-skorlar"
      className="border-b border-zinc-200 dark:border-zinc-800/80 bg-[#EEEEF1] dark:bg-[#08080A] py-12 sm:py-16"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-zinc-200 dark:border-zinc-800/80">
          <div>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-red-600 dark:text-red-500">
              <Trophy className="w-4 h-4 shrink-0 text-red-600 dark:text-red-500" />
              <span>{t('liveScoreCenter')}</span>
            </div>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance">
              {t('liveScoresAndAllMatches')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              aria-pressed={onlyReminders}
              onClick={() => setOnlyReminders((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                onlyReminders
                  ? 'border-red-500 bg-red-600 text-white shadow-sm'
                  : 'border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 hover:border-red-500 hover:text-red-600 dark:hover:text-red-400'
              }`}
            >
              {onlyReminders || totalReminderCount > 0 ? (
                <BellRing
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                  }`}
                />
              ) : (
                <Bell
                  className={`w-3.5 h-3.5 shrink-0 ${
                    hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                  }`}
                />
              )}
              <span>
                {t('reminders')}
                {totalReminderCount > 0 ? ` · ${totalReminderCount}` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-red-500 hover:text-red-600 dark:hover:text-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('refresh')}</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenKtffPage(leagueFilter === 'all' ? 'aksa-super-lig-163' : leagueFilter)
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <span>{t('standingsAndLeagues')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* All KTFF & Supabase League Filter Strip */}
        <div className="mt-4 overflow-x-auto lg:overflow-visible no-scrollbar pb-1">
          <div className="inline-flex lg:flex lg:flex-wrap items-center gap-1.5 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] min-w-max lg:min-w-0 lg:w-full">
            <button
              type="button"
              onClick={() => setLeagueFilter('all')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                leagueFilter === 'all'
                  ? 'bg-red-600 text-white shadow-sm'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <span>{t('all')}</span>
              {totalAllMatchesCount > 0 && (
                <span
                  className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
                    leagueFilter === 'all'
                      ? 'bg-white/20 text-white'
                      : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                  }`}
                >
                  {totalAllMatchesCount}
                </span>
              )}
            </button>
            {allLeagueOptions.map((lg) => {
              const count = matchCountByLeague.get(lg.slug) || 0;
              const active = leagueFilter === lg.slug;
              return (
                <button
                  key={lg.slug}
                  type="button"
                  onClick={() => setLeagueFilter(lg.slug)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-red-600 text-white shadow-sm'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <span>{lg.name}</span>
                  {count > 0 && (
                    <span
                      className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
                        active
                          ? 'bg-white/20 text-white'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                      }`}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {error && !liveData ? (
          <div className="mt-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 text-center text-sm text-zinc-600 dark:text-zinc-400">
            <p>{error}</p>
            <button
              type="button"
              onClick={onRefresh}
              className="mt-3 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-500 cursor-pointer"
            >
              Tekrar Dene
            </button>
          </div>
        ) : onlyReminders && !hasAnyFilteredMatches ? (
          <div className="mt-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] px-6 py-10 text-center max-w-xl mx-auto">
            <div className="w-11 h-11 rounded-xl bg-red-500/10 dark:bg-red-500/15 border border-red-500/35 flex items-center justify-center text-red-600 dark:text-red-500 mx-auto">
              <Bell className="w-5 h-5" />
            </div>
            <h3 className="mt-4 font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white">
              {totalReminderCount === 0
                ? 'Henüz aktif maç hatırlatıcınız bulunmuyor'
                : 'Seçili ligde hatırlatıcısı aktif maç bulunamadı'}
            </h3>
            <p className="mt-1.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              {totalReminderCount === 0
                ? 'Karşılaşma kartlarındaki "Hatırlat" butonuna dokunarak maç başlamadan önce ve gol olduğunda bildirim alabilirsiniz.'
                : 'Diğer liglerdeki hatırlatıcılarınızı görmek veya yeni maç eklemek için tüm karşılaşmalara dönebilirsiniz.'}
            </p>
            <button
              type="button"
              onClick={() => {
                setOnlyReminders(false);
                setLeagueFilter('all');
              }}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-500 transition-colors cursor-pointer"
            >
              <span>Tüm Maçları Göster</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <div className="mt-4 md:mt-6 space-y-5 md:space-y-6">
            {/* Mobile-only card size selector */}
            <div className="md:hidden flex items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Kart Boyutu
              </span>
              <div
                role="group"
                aria-label="Mobil maç kartı boyutu"
                className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214]"
              >
                {(
                  [
                    { id: 'mini', label: 'Küçük' },
                    { id: 'compact', label: 'Orta' },
                    { id: 'normal', label: 'Büyük' },
                  ] as const
                ).map((opt) => {
                  const active = mobileDensity === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setMobileDensity(opt.id)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-red-600 text-white shadow-xs'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Live Matches */}
            {visibleLive.length > 0 && (
              <div>
                <p className="text-xs font-bold text-red-600 dark:text-red-400 mb-3 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse" />
                  <span>Şu An Oynanan Canlı Karşılaşmalar ({visibleLive.length})</span>
                </p>
                <div
                  className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 md:gap-4 ${
                    mobileDensity === 'mini'
                      ? 'gap-2'
                      : mobileDensity === 'compact'
                        ? 'gap-2.5'
                        : 'gap-4'
                  }`}
                >
                  {visibleLive.map((m) => (
                    <MatchCard
                      key={`live-${m.id}`}
                      match={m}
                      mobileDensity={mobileDensity}
                      hasReminder={reminderIds.has(m.id)}
                      isStartingSoon={isMatchWithinMinutesOfStarting(m, 30, nowTick)}
                      onToggleReminder={onToggleReminder}
                      onSelectMatch={onSelectMatch}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Today / Upcoming + Completed Results (All matches from Supabase without truncation) */}
            {combinedNonLive.length > 0 && (
              <div
                className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 md:gap-4 ${
                  mobileDensity === 'mini'
                    ? 'gap-2'
                    : mobileDensity === 'compact'
                      ? 'gap-2.5'
                      : 'gap-4'
                }`}
              >
                {combinedNonLive.map((m) => (
                  <MatchCard
                    key={`${m.isPlayed ? 'res' : 'up'}-${m.leagueSlug || 'lig'}-${m.id}`}
                    match={m}
                    mobileDensity={mobileDensity}
                    hasReminder={reminderIds.has(m.id)}
                    isStartingSoon={isMatchWithinMinutesOfStarting(m, 30, nowTick)}
                    onToggleReminder={onToggleReminder}
                    onSelectMatch={onSelectMatch}
                  />
                ))}
              </div>
            )}

            {loading && visibleLive.length === 0 && combinedNonLive.length === 0 ? (
              <div
                aria-label="Maçlar yükleniyor"
                className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5 sm:gap-4"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-4 animate-pulse space-y-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="h-3.5 w-28 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="h-5 w-16 rounded-md bg-zinc-200 dark:bg-zinc-800" />
                    </div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1 space-y-2.5">
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-full bg-zinc-200 dark:bg-zinc-800 shrink-0" />
                          <div className="h-3.5 w-32 rounded bg-zinc-200 dark:bg-zinc-800" />
                        </div>
                        <div className="flex items-center gap-2.5">
                          <div className="w-7 h-7 rounded-full bg-zinc-200 dark:bg-zinc-800 shrink-0" />
                          <div className="h-3.5 w-28 rounded bg-zinc-200 dark:bg-zinc-800" />
                        </div>
                      </div>
                      <div className="w-14 h-12 rounded-lg bg-zinc-200 dark:bg-zinc-800 shrink-0" />
                    </div>
                    <div className="pt-2.5 border-t border-zinc-100 dark:border-zinc-800/70 flex items-center justify-between gap-2">
                      <div className="h-3 w-24 rounded bg-zinc-200 dark:bg-zinc-800" />
                      <div className="h-7 w-20 rounded-lg bg-zinc-200 dark:bg-zinc-800" />
                    </div>
                  </div>
                ))}
              </div>
            ) : !loading && visibleLive.length === 0 && combinedNonLive.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] px-6 py-10 text-center max-w-xl mx-auto">
                <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                  {t('noMatchesListed')}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {t('noMatchesSubtext')}
                </p>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
};

const MatchCard: React.FC<{
  match: KtffMatchItem;
  mobileDensity: MobileCardDensity;
  hasReminder: boolean;
  isStartingSoon?: boolean;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onSelectMatch: (match: KtffMatchItem) => void;
}> = ({
  match,
  mobileDensity,
  hasReminder,
  isStartingSoon = false,
  onToggleReminder,
  onSelectMatch,
}) => {
  const { lang, t } = useLanguage();
  const shortDate =
    match.shortDate || (match.dateLabel ? match.dateLabel.split(',')[0].trim() : '');
  const fullShortDate = match.dateLabel ? match.dateLabel.split(',')[0].trim() : shortDate;

  const cardPadding =
    mobileDensity === 'mini'
      ? 'px-2.5 py-2 rounded-xl md:p-4 md:rounded-2xl'
      : mobileDensity === 'compact'
        ? 'p-2.5 rounded-xl md:p-4 md:rounded-2xl'
        : 'p-4 rounded-2xl';

  const logoSize =
    mobileDensity === 'mini'
      ? 'w-5 h-5 md:w-8 md:h-8'
      : mobileDensity === 'compact'
        ? 'w-6 h-6 md:w-8 md:h-8'
        : 'w-8 h-8';

  const fallbackLogoSize =
    mobileDensity === 'mini'
      ? 'w-4 h-4 md:w-7 md:h-7'
      : mobileDensity === 'compact'
        ? 'w-5 h-5 md:w-7 md:h-7'
        : 'w-7 h-7';

  const teamNameSize =
    mobileDensity === 'mini'
      ? 'text-[11px] truncate md:whitespace-normal md:text-sm md:line-clamp-2'
      : mobileDensity === 'compact'
        ? 'text-[11.5px] leading-snug line-clamp-2 md:text-sm'
        : 'text-[13px] sm:text-sm leading-tight line-clamp-2';

  const scoreBoxSize =
    mobileDensity === 'mini'
      ? 'px-2 py-0.5 rounded-lg text-xs md:px-3.5 md:py-2 md:rounded-xl md:text-lg'
      : mobileDensity === 'compact'
        ? 'px-2.5 py-1 rounded-lg text-xs sm:text-sm md:px-3.5 md:py-2 md:rounded-xl md:text-lg'
        : 'px-3.5 py-2 rounded-xl text-base sm:text-lg';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelectMatch(match)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectMatch(match);
        }
      }}
      className={`relative overflow-hidden w-full text-left border transition-all duration-200 cursor-pointer group flex flex-col justify-between shadow-xs ${cardPadding} ${
        match.isLive
          ? 'border-red-500/65 bg-red-50/75 dark:bg-gradient-to-b dark:from-[#2A141A] dark:via-[#1E0F14] dark:to-[#150A0E] hover:border-red-500 dark:hover:border-red-400 dark:shadow-[inset_0_1px_0_rgba(255,190,190,0.18),0_10px_26px_-14px_rgba(0,0,0,0.85)]'
          : 'border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-gradient-to-b dark:from-[#1E2027] dark:via-[#17181E] dark:to-[#121318] hover:border-red-500/65 dark:hover:border-red-400/70 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_26px_-14px_rgba(0,0,0,0.85)]'
      }`}
    >
      {/* Subtle soft top ambient light inside dark-mode match cards */}
      <div
        aria-hidden="true"
        className={`pointer-events-none hidden dark:block absolute inset-x-0 top-0 h-20 ${
          match.isLive
            ? 'bg-[radial-gradient(ellipse_at_top,rgba(248,113,113,0.16),transparent_72%)]'
            : 'bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.09),transparent_72%)]'
        }`}
      />

      <div className="relative z-10">
        <div
          className={`flex items-center justify-between gap-2 ${
            mobileDensity === 'mini'
              ? 'text-[10px] md:text-xs'
              : mobileDensity === 'compact'
                ? 'text-[11px] md:text-xs'
                : 'text-xs'
          }`}
        >
          <span className="truncate font-bold text-red-600 dark:text-red-400">
            {match.leagueName || 'AKSA Süper Lig'}
            {mobileDensity === 'mini' && shortDate ? (
              <span className="md:hidden font-normal text-zinc-500 dark:text-zinc-300/80">
                {' '}
                · {shortDate}
              </span>
            ) : null}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`shrink-0 rounded-md border font-mono font-bold tabular-nums ${
                mobileDensity === 'mini'
                  ? 'px-1.5 py-0.5 text-[9.5px] md:px-2.5 md:text-[11px]'
                  : mobileDensity === 'compact'
                    ? 'px-2 py-0.5 text-[10px] md:px-2.5 md:text-[11px]'
                    : 'px-2.5 py-0.5 text-[11px]'
              } ${
                match.isHalfTime
                  ? 'border-amber-500/60 bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                  : match.isLive
                    ? 'border-red-500/60 bg-red-600/15 dark:bg-red-600/25 text-red-600 dark:text-red-300'
                    : 'border-zinc-200 dark:border-zinc-700/80 bg-zinc-100 dark:bg-[#23252E] text-red-600 dark:text-red-400'
              }`}
            >
              {match.isHalfTime
                ? t('halfTime').toUpperCase()
                : match.isLive
                  ? `${t('liveBadge')} · ${match.minute || t('playing')}`
                  : match.isPlayed
                    ? t('fullTimeShort')
                    : translateMatchStatus(match.status, lang)}
            </span>

            {mobileDensity === 'mini' && !match.isPlayed && (
              <button
                type="button"
                aria-label={hasReminder ? 'Hatırlatıcıyı kapat' : 'Maç hatırlatıcısı kur'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReminder(match, 15);
                }}
                className={`md:hidden inline-flex items-center justify-center w-7 h-7 rounded-md active:scale-95 transition-all duration-100 touch-manipulation select-none cursor-pointer ${
                  hasReminder
                    ? 'bg-emerald-600 text-white'
                    : 'bg-red-600/15 text-red-600 dark:text-red-400 hover:bg-red-600 hover:text-white'
                }`}
              >
                {hasReminder ? (
                  <BellRing
                    className={`w-3 h-3 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                  />
                ) : (
                  <Bell
                    className={`w-3 h-3 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                  />
                )}
              </button>
            )}
          </div>
        </div>

        <div
          className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center ${
            mobileDensity === 'mini'
              ? 'mt-1.5 gap-1.5 md:mt-3.5 md:gap-3'
              : mobileDensity === 'compact'
                ? 'mt-2 gap-1.5 md:mt-3.5 md:gap-3'
                : 'mt-3.5 gap-2.5 sm:gap-3'
          }`}
        >
          <div
            className={`flex items-center min-w-0 ${
              mobileDensity === 'mini'
                ? 'gap-1.5 md:gap-2.5'
                : mobileDensity === 'compact'
                  ? 'gap-1.5 md:gap-2.5'
                  : 'gap-2.5'
            }`}
          >
            <TeamLogo
              src={match.homeLogo}
              alt={match.homeTeam}
              imgClassName={`${logoSize} rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0`}
              shieldClassName={`${fallbackLogoSize} text-zinc-400 dark:text-zinc-500 shrink-0`}
            />
            <span className={`font-bold text-zinc-950 dark:text-white break-words ${teamNameSize}`}>
              {match.homeTeam}
            </span>
          </div>

          {match.isPlayed || match.isLive ? (
            <span
              className={`font-mono font-extrabold tabular-nums whitespace-nowrap ${scoreBoxSize} ${
                match.isLive
                  ? 'bg-red-600 text-white border border-red-400 shadow-[0_0_12px_rgba(239,68,68,0.35)]'
                  : 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-300 dark:border-red-500/45'
              }`}
            >
              {`${match.homeScore} - ${match.awayScore}`}
            </span>
          ) : (
            <div
              className={`flex flex-col items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-100 dark:bg-[#23252F] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] text-center leading-none ${
                mobileDensity === 'mini'
                  ? 'px-2 py-1 md:px-3 md:py-1.5'
                  : mobileDensity === 'compact'
                    ? 'px-2.5 py-1 md:px-3.5 md:py-1.5'
                    : 'px-3.5 py-1.5'
              }`}
            >
              <span
                className={`font-mono font-extrabold tabular-nums text-zinc-950 dark:text-white whitespace-nowrap ${
                  mobileDensity === 'mini'
                    ? 'text-[11px] md:text-sm'
                    : mobileDensity === 'compact'
                      ? 'text-xs md:text-sm'
                      : 'text-sm sm:text-base'
                }`}
              >
                {match.time}
              </span>
              {shortDate && (
                <span className="mt-0.5 text-[9.5px] sm:text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  {shortDate}
                </span>
              )}
            </div>
          )}

          <div
            className={`flex items-center justify-end min-w-0 ${
              mobileDensity === 'mini'
                ? 'gap-1.5 md:gap-2.5'
                : mobileDensity === 'compact'
                  ? 'gap-1.5 md:gap-2.5'
                  : 'gap-2.5'
            }`}
          >
            <span
              className={`font-bold text-zinc-950 dark:text-white text-right break-words ${teamNameSize}`}
            >
              {match.awayTeam}
            </span>
            <TeamLogo
              src={match.awayLogo}
              alt={match.awayTeam}
              imgClassName={`${logoSize} rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0`}
              shieldClassName={`${fallbackLogoSize} text-zinc-400 dark:text-zinc-500 shrink-0`}
            />
          </div>
        </div>

        {/* Compact Match Events Strip (Goals, Cards, Substitutions) */}
        {(() => {
          const events = (match.events || []).filter((e) => e.type !== 'status');
          if (events.length === 0) return null;

          const goals = events.filter((e) => e.type === 'goal');
          const yellows = events.filter((e) => e.type === 'yellow-card');
          const reds = events.filter(
            (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
          );
          const subs = events.filter((e) => e.type === 'substitution');
          const latestEvent = events[events.length - 1];

          return (
            <div
              className={`mt-2.5 pt-2 border-t border-zinc-200/80 dark:border-white/10 space-y-1.5 ${
                mobileDensity === 'mini' ? 'hidden md:block' : 'block'
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono font-bold">
                {goals.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300">
                    <span>⚽</span>
                    <span>{goals.length}</span>
                  </span>
                )}
                {yellows.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-amber-700 dark:text-amber-300">
                    <span className="w-2 h-2.5 rounded-[1px] bg-amber-400 inline-block" />
                    <span>{yellows.length}</span>
                  </span>
                )}
                {reds.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/35 text-rose-700 dark:text-rose-300">
                    <span className="w-2 h-2.5 rounded-[1px] bg-rose-500 inline-block" />
                    <span>{reds.length}</span>
                  </span>
                )}
                {subs.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-700 dark:text-sky-300">
                    <ArrowLeftRight className="w-2.5 h-2.5" />
                    <span>{subs.length}</span>
                  </span>
                )}
              </div>

              {latestEvent && (
                <p className="text-[11px] text-zinc-600 dark:text-zinc-300 truncate flex items-center gap-1.5">
                  <span className="font-mono font-bold text-zinc-800 dark:text-zinc-200 shrink-0">
                    {latestEvent.minute || '·'}
                  </span>
                  <span className="shrink-0">
                    {latestEvent.type === 'goal' ? (
                      '⚽'
                    ) : latestEvent.type === 'yellow-card' ? (
                      <span className="w-2 h-2.5 rounded-[1px] bg-amber-400 inline-block align-middle" />
                    ) : latestEvent.type === 'red-card' ||
                      latestEvent.type === 'yellow-red-card' ? (
                      <span className="w-2 h-2.5 rounded-[1px] bg-rose-500 inline-block align-middle" />
                    ) : (
                      <ArrowLeftRight className="w-3 h-3 text-sky-500 inline-block align-middle" />
                    )}
                  </span>
                  <span className="truncate">
                    {latestEvent.type === 'substitution'
                      ? `${latestEvent.playerIn || 'Giren'}${
                          latestEvent.playerOut ? ` ↔ ${latestEvent.playerOut}` : ''
                        }`
                      : latestEvent.player || latestEvent.detail || 'Maç olayı'}
                  </span>
                </p>
              )}
            </div>
          );
        })()}
      </div>

      <div
        className={`relative z-10 border-t border-zinc-200 dark:border-white/10 items-center justify-between gap-2 ${
          mobileDensity === 'mini'
            ? 'hidden md:flex md:mt-3.5 md:pt-3 md:text-[11px]'
            : mobileDensity === 'compact'
              ? 'flex mt-2 pt-2 text-[10px] md:mt-3.5 md:pt-3 md:text-[11px]'
              : 'flex mt-3.5 pt-3 text-[11px]'
        }`}
      >
        <span className="text-zinc-500 dark:text-zinc-300/80 truncate">
          {fullShortDate ? `${fullShortDate} · ` : ''}
          {t('tapForDetails')}
        </span>
        {!match.isPlayed ? (
          <button
            type="button"
            title={isStartingSoon ? 'Karşılaşmanın başlamasına 30 dakikadan az kaldı' : undefined}
            onClick={(e) => {
              e.stopPropagation();
              onToggleReminder(match, 15);
            }}
            className={`inline-flex items-center gap-1 rounded-lg font-bold active:scale-95 transition-all duration-100 touch-manipulation select-none cursor-pointer whitespace-nowrap shrink-0 ${
              mobileDensity === 'compact'
                ? 'px-2.5 py-1 text-[10px] md:px-3 md:text-[11px]'
                : 'px-3 py-1'
            } ${
              hasReminder
                ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                : 'bg-red-600 text-white hover:bg-red-500'
            }`}
          >
            {hasReminder ? (
              <>
                <BellRing
                  className={`w-3 h-3 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                />
                <span>{t('reminding')}</span>
              </>
            ) : (
              <>
                <Bell
                  className={`w-3 h-3 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                />
                <span>{t('remind')}</span>
              </>
            )}
          </button>
        ) : (
          <span className="text-zinc-500 dark:text-zinc-300 font-semibold shrink-0">
            {t('fullTime')}
          </span>
        )}
      </div>
    </div>
  );
};
