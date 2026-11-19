import React, { useEffect, useState } from 'react';
import { ArrowRight, Bell, BellRing, ChevronDown, ChevronUp, RefreshCw, Shield, Trophy } from 'lucide-react';
import type { KtffLivePayload, KtffMatchItem } from '../types';
import { isMatchWithinMinutesOfStarting } from '../utils/matchReminders';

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
  const [leagueFilter, setLeagueFilter] = useState<'all' | 'aksa-super-lig-163' | 'aksa-1lig-164'>(
    'all'
  );
  const [onlyReminders, setOnlyReminders] = useState(false);
  const [showAllMatches, setShowAllMatches] = useState(false);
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

  const filterMatches = (items: KtffMatchItem[]) =>
    items.filter((m) => {
      const matchesLeague =
        leagueFilter === 'all' || !m.leagueSlug || m.leagueSlug === leagueFilter;
      const matchesReminder = !onlyReminders || reminderIds.has(m.id);
      return matchesLeague && matchesReminder;
    });

  const visibleLive = filterMatches(liveMatches);
  const filteredToday = filterMatches(todayMatches);
  const filteredResults = filterMatches(recentResults);

  // Combine upcoming and recent results; show all when a specific league or reminder filter is selected or when expanded
  const combinedNonLive = [...filteredToday, ...filteredResults];
  const defaultLimit =
    leagueFilter === 'all' && !onlyReminders ? 9 : combinedNonLive.length;
  const displayedNonLive = showAllMatches
    ? combinedNonLive
    : combinedNonLive.slice(0, defaultLimit);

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
              <span>Canlı Skor Merkezi</span>
            </div>
            <h2 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance">
              Canlı Skorlar ve Haftanın Sonuçları
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="inline-flex items-center p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214]">
              <button
                type="button"
                onClick={() => setLeagueFilter('all')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  leagueFilter === 'all'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                Tümü
              </button>
              <button
                type="button"
                onClick={() => setLeagueFilter('aksa-super-lig-163')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  leagueFilter === 'aksa-super-lig-163'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                AKSA Süper Lig
              </button>
              <button
                type="button"
                onClick={() => setLeagueFilter('aksa-1lig-164')}
                className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  leagueFilter === 'aksa-1lig-164'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                AKSA 1. Lig
              </button>
            </div>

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
                Hatırlatıcılar
                {totalReminderCount > 0 ? ` · ${totalReminderCount}` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-red-500 hover:text-red-600 dark:hover:text-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Yenile</span>
            </button>

            <button
              type="button"
              onClick={() =>
                onOpenKtffPage(leagueFilter === 'all' ? 'aksa-super-lig-163' : leagueFilter)
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <span>Puan Durumu &amp; Ligler</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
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

            {/* Today / Upcoming + Completed Results */}
            <div
              className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 md:gap-4 ${
                mobileDensity === 'mini'
                  ? 'gap-2'
                  : mobileDensity === 'compact'
                    ? 'gap-2.5'
                    : 'gap-4'
              }`}
            >
              {displayedNonLive.map((m) => (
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

            {combinedNonLive.length > defaultLimit && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllMatches((prev) => !prev)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-red-500/40 bg-red-500/10 text-xs font-bold text-red-600 dark:text-red-400 hover:bg-red-500/20 transition-colors cursor-pointer"
                >
                  {showAllMatches ? (
                    <>
                      <span>Daha Az Karşılaşma Göster</span>
                      <ChevronUp className="w-4 h-4" />
                    </>
                  ) : (
                    <>
                      <span>Tüm Haftanın Maçlarını Göster ({combinedNonLive.length} Maç)</span>
                      <ChevronDown className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            )}

            {loading && visibleLive.length === 0 && combinedNonLive.length === 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {[1, 2, 3].map((n) => (
                  <div
                    key={n}
                    className="h-28 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] animate-pulse"
                  />
                ))}
              </div>
            )}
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
  const shortDate = match.dateLabel ? match.dateLabel.split(',')[0].trim() : '';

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
                match.isLive
                  ? 'border-red-500/60 bg-red-600/15 dark:bg-red-600/25 text-red-600 dark:text-red-300'
                  : 'border-zinc-200 dark:border-zinc-700/80 bg-zinc-100 dark:bg-[#23252E] text-red-600 dark:text-red-400'
              }`}
            >
              {match.isLive
                ? `CANLI · ${match.minute || 'Oynanıyor'}`
                : match.isPlayed
                  ? 'MS'
                  : match.time}
            </span>

            {mobileDensity === 'mini' && !match.isPlayed && (
              <button
                type="button"
                aria-label={hasReminder ? 'Hatırlatıcıyı kapat' : 'Maç hatırlatıcısı kur'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReminder(match, 15);
                }}
                className={`md:hidden inline-flex items-center justify-center w-6 h-6 rounded-md transition-colors cursor-pointer ${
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
            {match.homeLogo ? (
              <img
                src={match.homeLogo}
                alt={match.homeTeam}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className={`${logoSize} rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0`}
              />
            ) : (
              <Shield className={`${fallbackLogoSize} text-zinc-400 dark:text-zinc-500 shrink-0`} />
            )}
            <span className={`font-bold text-zinc-950 dark:text-white break-words ${teamNameSize}`}>
              {match.homeTeam}
            </span>
          </div>

          <span
            className={`font-mono font-extrabold tabular-nums whitespace-nowrap ${scoreBoxSize} ${
              match.isLive
                ? 'bg-red-600 text-white border border-red-400 shadow-[0_0_12px_rgba(239,68,68,0.35)]'
                : match.isPlayed
                  ? 'bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 border border-red-300 dark:border-red-500/45'
                  : 'bg-zinc-100 dark:bg-[#23252F] text-zinc-950 dark:text-white border border-zinc-200 dark:border-zinc-600/80 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
            }`}
          >
            {match.isPlayed || match.isLive
              ? `${match.homeScore} - ${match.awayScore}`
              : match.time}
          </span>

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
            {match.awayLogo ? (
              <img
                src={match.awayLogo}
                alt={match.awayTeam}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                className={`${logoSize} rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0`}
              />
            ) : (
              <Shield className={`${fallbackLogoSize} text-zinc-400 dark:text-zinc-500 shrink-0`} />
            )}
          </div>
        </div>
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
          {shortDate ? `${shortDate} · ` : ''}Detaylar için dokunun
        </span>
        {!match.isPlayed ? (
          <button
            type="button"
            title={isStartingSoon ? 'Karşılaşmanın başlamasına 30 dakikadan az kaldı' : undefined}
            onClick={(e) => {
              e.stopPropagation();
              onToggleReminder(match, 15);
            }}
            className={`inline-flex items-center gap-1 rounded-lg font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
                <span>Bildirim Aktif</span>
              </>
            ) : (
              <>
                <Bell
                  className={`w-3 h-3 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                />
                <span>Hatırlat</span>
              </>
            )}
          </button>
        ) : (
          <span className="text-zinc-500 dark:text-zinc-300 font-semibold shrink-0">Maç Sonucu</span>
        )}
      </div>
    </div>
  );
};
