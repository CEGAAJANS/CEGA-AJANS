import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  BellRing,
  ChevronDown,
  ChevronUp,
  LayoutGrid,
  ListOrdered,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import type {
  KtffLeagueOption,
  KtffLivePayload,
  KtffMatchItem,
  KtffStandingRow,
} from '../types';
import { KTFF_LEAGUES } from '../data/ktffStaticData';
import {
  computeStandingsFromMatches,
  getCyprusDateKey,
  getMatchSortTimestamp,
} from '../data/supabaseMatches';
import { isMatchWithinMinutesOfStarting } from '../utils/matchReminders';
import { TeamLogo } from './TeamLogo';
import { SoccerBallIcon } from './SoccerBallIcon';
import { translateMatchStatus, useLanguage } from '../lib/i18n';

interface HomeLiveScoresSectionProps {
  liveData: KtffLivePayload | null;
  supabaseLeagues?: KtffLeagueOption[];
  supabaseStandings?: Record<string, KtffStandingRow[]>;
  loading: boolean;
  error?: string;
  reminderIds: Set<string>;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onRefresh: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onOpenKtffPage: (leagueSlug?: string) => void;
}

type HomeScoresTab = 'leagues' | 'standings';

type MobileCardDensity = 'mini' | 'compact' | 'normal';

const MOBILE_DENSITY_STORAGE_KEY = 'cegaajans_mobile_scores_density';

const PRIMARY_HOME_LEAGUE_SLUGS = new Set([
  'aksa-super-lig-163',
  'aksa-1lig-164',
  'aksa-a2-super-lig-165',
  'aksa-a2-1lig-166',
]);

export const HomeLiveScoresSection: React.FC<HomeLiveScoresSectionProps> = ({
  liveData,
  supabaseLeagues = [],
  supabaseStandings = {},
  loading,
  error,
  reminderIds,
  onToggleReminder,
  onRefresh,
  onSelectMatch,
  onOpenKtffPage,
}) => {
  const { t } = useLanguage();
  // Ligler sekmesi varsayılan ve öncelikli olarak ilk sırada açılır
  const [activeTab, setActiveTab] = useState<HomeScoresTab>('leagues');
  const [leagueFilter, setLeagueFilter] = useState<string>('all');
  const [standingsLeagueSlug, setStandingsLeagueSlug] = useState<string>('aksa-super-lig-163');
  const [onlyReminders, setOnlyReminders] = useState(false);
  const [matchesExpanded, setMatchesExpanded] = useState(false);
  const [isLargeDesktop, setIsLargeDesktop] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(min-width: 1024px)').matches : false
  );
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
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const handleChange = () => setIsLargeDesktop(mq.matches);
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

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

  // Include matches completed today (same Cyprus local day or within last 16h) so MS cards + scorers stay visible on matchdays
  const todayFinishedMatches = useMemo(() => {
    const todayKey = getCyprusDateKey(new Date(nowTick));
    return recentResults.filter((m) => {
      if (m.kickoffIso) {
        const ts = Date.parse(m.kickoffIso);
        if (Number.isFinite(ts)) {
          if (getCyprusDateKey(new Date(ts)) === todayKey) return true;
          if (nowTick - ts >= 0 && nowTick - ts <= 16 * 60 * 60 * 1000) return true;
        }
      }
      const sortTs = getMatchSortTimestamp(m);
      return sortTs > 0 && nowTick - sortTs >= 0 && nowTick - sortTs <= 16 * 60 * 60 * 1000;
    });
  }, [recentResults, nowTick]);

  // Home screen shows live, upcoming, and today's completed matches; older weeks live in Ligler & Puan Durumu
  const homeActiveMatches = useMemo(
    () => [...liveMatches, ...todayMatches, ...todayFinishedMatches],
    [liveMatches, todayMatches, todayFinishedMatches]
  );

  const matchCountByLeague = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of homeActiveMatches) {
      if (!m.leagueSlug) continue;
      counts.set(m.leagueSlug, (counts.get(m.leagueSlug) || 0) + 1);
    }
    return counts;
  }, [homeActiveMatches]);

  const allLeagueOptions = useMemo<KtffLeagueOption[]>(() => {
    const map = new Map<string, KtffLeagueOption>();
    for (const lg of KTFF_LEAGUES) {
      map.set(lg.slug, lg);
    }
    for (const lg of supabaseLeagues) {
      if (!lg.slug) continue;
      if (!map.has(lg.slug)) {
        map.set(lg.slug, lg);
      } else {
        const existing = map.get(lg.slug)!;
        map.set(lg.slug, {
          slug: lg.slug,
          name: lg.name || existing.name,
          shortName: lg.shortName || existing.shortName,
        });
      }
    }
    for (const m of homeActiveMatches) {
      if (m.leagueSlug && !map.has(m.leagueSlug)) {
        const name = m.leagueName || m.leagueSlug;
        map.set(m.leagueSlug, { slug: m.leagueSlug, name, shortName: name });
      }
    }
    // Always keep the 4 primary AKSA leagues visible alongside any other league with live/upcoming matches
    return Array.from(map.values()).filter(
      (lg) => (matchCountByLeague.get(lg.slug) || 0) > 0 || PRIMARY_HOME_LEAGUE_SLUGS.has(lg.slug)
    );
  }, [supabaseLeagues, homeActiveMatches, matchCountByLeague]);

  // All known leagues (used for Standings league picker so every league with standings is accessible)
  const standingsLeagueOptions = useMemo<KtffLeagueOption[]>(() => {
    const map = new Map<string, KtffLeagueOption>();
    for (const lg of KTFF_LEAGUES) {
      map.set(lg.slug, lg);
    }
    for (const lg of supabaseLeagues) {
      if (!lg.slug) continue;
      if (!map.has(lg.slug)) {
        map.set(lg.slug, lg);
      } else {
        const existing = map.get(lg.slug)!;
        map.set(lg.slug, {
          slug: lg.slug,
          name: lg.name || existing.name,
          shortName: lg.shortName || existing.shortName,
        });
      }
    }
    for (const [slug, rows] of Object.entries(supabaseStandings)) {
      if (slug && rows.length > 0 && !map.has(slug)) {
        map.set(slug, { slug, name: slug, shortName: slug });
      }
    }
    return Array.from(map.values()).filter((lg) => {
      const official = supabaseStandings[lg.slug];
      if (official && official.length > 0) return true;
      return (
        liveMatches.some((m) => m.leagueSlug === lg.slug) ||
        todayMatches.some((m) => m.leagueSlug === lg.slug) ||
        recentResults.some((m) => m.leagueSlug === lg.slug)
      );
    });
  }, [supabaseLeagues, supabaseStandings, liveMatches, todayMatches, recentResults]);

  useEffect(() => {
    if (leagueFilter !== 'all' && !allLeagueOptions.some((lg) => lg.slug === leagueFilter)) {
      setLeagueFilter('all');
    }
  }, [leagueFilter, allLeagueOptions]);

  useEffect(() => {
    setMatchesExpanded(false);
  }, [leagueFilter, onlyReminders]);

  useEffect(() => {
    if (
      standingsLeagueOptions.length > 0 &&
      !standingsLeagueOptions.some((lg) => lg.slug === standingsLeagueSlug)
    ) {
      setStandingsLeagueSlug(standingsLeagueOptions[0].slug);
    }
  }, [standingsLeagueOptions, standingsLeagueSlug]);

  const activeStandingsLeague = useMemo(
    () =>
      standingsLeagueOptions.find((lg) => lg.slug === standingsLeagueSlug) ||
      standingsLeagueOptions[0],
    [standingsLeagueOptions, standingsLeagueSlug]
  );

  const activeStandingsResult = useMemo(() => {
    const slug = activeStandingsLeague?.slug;
    if (!slug) return { rows: [] as KtffStandingRow[], isOfficial: false };
    const official = supabaseStandings[slug];
    if (official && official.length > 0) {
      return { rows: official, isOfficial: true };
    }
    const allKnown = [...liveMatches, ...todayMatches, ...recentResults].filter(
      (m) => m.leagueSlug === slug
    );
    return { rows: computeStandingsFromMatches(allKnown), isOfficial: false };
  }, [activeStandingsLeague, supabaseStandings, liveMatches, todayMatches, recentResults]);

  const filterMatches = (items: KtffMatchItem[]) =>
    items.filter((m) => {
      const matchesLeague =
        leagueFilter === 'all' || m.leagueSlug === leagueFilter;
      const matchesReminder = !onlyReminders || reminderIds.has(m.id);
      return matchesLeague && matchesReminder;
    });

  const visibleLive = filterMatches(liveMatches);
  const visibleUpcoming = filterMatches(todayMatches);
  const visibleTodayFinished = filterMatches(todayFinishedMatches);

  const totalAllMatchesCount =
    liveMatches.length + todayMatches.length + todayFinishedMatches.length;

  const totalReminderCount = reminderIds.size;
  const hasAnyFilteredMatches =
    visibleLive.length > 0 || visibleUpcoming.length > 0 || visibleTodayFinished.length > 0;
  const hasStartingSoonReminder = todayMatches.some(
    (m) => reminderIds.has(m.id) && isMatchWithinMinutesOfStarting(m, 30, nowTick)
  );

  const initialUpcomingLimit = isLargeDesktop ? 6 : 4;
  const hiddenUpcomingCount = Math.max(0, visibleUpcoming.length - initialUpcomingLimit);
  const displayedUpcoming = matchesExpanded
    ? visibleUpcoming
    : visibleUpcoming.slice(0, initialUpcomingLimit);

  return (
    <section
      id="canli-skorlar"
      className="border-b border-zinc-200 dark:border-zinc-800/80 bg-[#EEEEF1] dark:bg-[#08080A] py-7 sm:py-16"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3.5 sm:gap-5 pb-4 sm:pb-6 border-b border-zinc-200 dark:border-zinc-800/80">
          <div>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-red-600 dark:text-red-500">
              <Trophy className="w-4 h-4 shrink-0 text-red-600 dark:text-red-500" />
              <span>{t('liveScoreCenter')}</span>
            </div>
            <h2 className="mt-1 sm:mt-2 font-display text-xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance">
              {t('liveScoresAndAllMatches')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {/* Primary Section Tabs: Ligler (first/default) -> Puan Durumu (second) */}
            <div
              role="tablist"
              aria-label={t('standingsAndLeagues')}
              className="inline-flex items-center p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'leagues'}
                onClick={() => setActiveTab('leagues')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'leagues'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                <span>{t('leagues')}</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'standings'}
                onClick={() => {
                  if (
                    leagueFilter !== 'all' &&
                    standingsLeagueOptions.some((lg) => lg.slug === leagueFilter)
                  ) {
                    setStandingsLeagueSlug(leagueFilter);
                  }
                  setActiveTab('standings');
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'standings'
                    ? 'bg-red-600 text-white shadow-sm'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                <span>{t('standings')}</span>
              </button>
            </div>

            {activeTab === 'leagues' && (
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
            )}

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
                onOpenKtffPage(
                  activeTab === 'standings'
                    ? activeStandingsLeague?.slug || 'aksa-super-lig-163'
                    : leagueFilter === 'all'
                      ? 'aksa-super-lig-163'
                      : leagueFilter
                )
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <span>{t('standingsAndLeagues')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Prioritized League Selection Strip (immediately accessible at top for both Ligler & Puan Durumu) */}
        <div className="mt-4 overflow-x-auto lg:overflow-visible no-scrollbar pb-1">
          {activeTab === 'leagues' ? (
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
          ) : (
            <div className="inline-flex lg:flex lg:flex-wrap items-center gap-1.5 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] min-w-max lg:min-w-0 lg:w-full">
              {standingsLeagueOptions.map((lg) => {
                const active = activeStandingsLeague?.slug === lg.slug;
                const teamCount = supabaseStandings[lg.slug]?.length || 0;
                return (
                  <button
                    key={lg.slug}
                    type="button"
                    onClick={() => setStandingsLeagueSlug(lg.slug)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-red-600 text-white shadow-sm'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    <span>{lg.name}</span>
                    {teamCount > 0 && (
                      <span
                        className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
                          active
                            ? 'bg-white/20 text-white'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                        }`}
                      >
                        {teamCount}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {activeTab === 'standings' ? (
          <div className="mt-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none">
            <div className="px-4 sm:px-5 py-3.5 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white">
                  {activeStandingsLeague?.name || t('leagues')} · {t('standings')}
                </h3>
                {activeStandingsResult.rows.length > 0 && (
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    {activeStandingsResult.isOfficial
                      ? t('officialStandings')
                      : t('computedStandings')}
                    {' · '}
                    {activeStandingsResult.rows.length} {t('teams')}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenKtffPage(activeStandingsLeague?.slug || 'aksa-super-lig-163')
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#18181B] text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:border-red-500/60 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
              >
                <span>{t('fixturesAndResults')} &amp; {t('topScorers')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {loading && activeStandingsResult.rows.length === 0 ? (
              <div className="p-5 space-y-2.5">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className="h-9 rounded bg-zinc-200 dark:bg-zinc-900 animate-pulse"
                  />
                ))}
              </div>
            ) : activeStandingsResult.rows.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                Bu lig için henüz puan durumu verisi bulunmuyor.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
                      <th className="py-2.5 px-3 sm:px-4 font-semibold w-10">#</th>
                      <th className="py-2.5 px-2 sm:px-3 font-semibold">{t('colTeam')}</th>
                      <th className="py-2.5 px-2 text-center font-semibold">{t('colPlayed')}</th>
                      <th className="py-2.5 px-2 text-center font-semibold">{t('colWon')}</th>
                      <th className="py-2.5 px-2 text-center font-semibold">{t('colDrawn')}</th>
                      <th className="py-2.5 px-2 text-center font-semibold">{t('colLost')}</th>
                      <th className="py-2.5 px-2 text-center font-semibold hidden sm:table-cell">
                        {t('colGF')}
                      </th>
                      <th className="py-2.5 px-2 text-center font-semibold hidden sm:table-cell">
                        {t('colGA')}
                      </th>
                      <th className="py-2.5 px-2 text-center font-semibold">{t('colGD')}</th>
                      <th className="py-2.5 px-3 sm:px-4 text-right font-semibold text-zinc-900 dark:text-red-400">
                        {t('colPts')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/70 text-xs sm:text-sm">
                    {activeStandingsResult.rows.map((row) => (
                      <tr
                        key={row.team}
                        className="hover:bg-zinc-100/70 dark:hover:bg-zinc-900/50 transition-colors"
                      >
                        <td className="py-2.5 px-3 sm:px-4 font-mono font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                          <span
                            className="inline-flex items-center justify-center w-6 h-6 rounded text-xs"
                            style={
                              row.zoneColor
                                ? {
                                    backgroundColor: `${row.zoneColor}26`,
                                    color: row.zoneColor,
                                    border: `1px solid ${row.zoneColor}55`,
                                  }
                                : undefined
                            }
                          >
                            {row.rank}
                          </span>
                        </td>
                        <td className="py-2.5 px-2 sm:px-3">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <TeamLogo
                              src={row.logoUrl}
                              alt={row.team}
                              imgClassName="w-5 h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                              shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0"
                            />
                            <span className="font-medium text-zinc-950 dark:text-white truncate max-w-[140px] sm:max-w-none">
                              {row.team}
                            </span>
                          </div>
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                          {row.played}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                          {row.won}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                          {row.drawn}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                          {row.lost}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums hidden sm:table-cell">
                          {row.gf}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums hidden sm:table-cell">
                          {row.ga}
                        </td>
                        <td className="py-2.5 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                          {row.gd}
                        </td>
                        <td className="py-2.5 px-3 sm:px-4 text-right font-mono font-bold text-zinc-950 dark:text-red-400 tabular-nums">
                          {row.points}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : error && !liveData ? (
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
            {/* Card size selector (mobile & desktop) */}
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] sm:text-xs font-medium text-zinc-500 dark:text-zinc-400">
                Kart Boyutu
              </span>
              <div
                role="group"
                aria-label="Maç kartı boyutu"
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
                      className={`px-2.5 sm:px-3 py-1 rounded-md text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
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
                  className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 ${
                    mobileDensity === 'mini'
                      ? 'gap-2 sm:gap-2.5'
                      : mobileDensity === 'compact'
                        ? 'gap-2.5 sm:gap-3'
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

            {/* Upcoming / Scheduled Matches only */}
            {visibleUpcoming.length > 0 && (
              <div className="space-y-3">
                <div
                  className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 ${
                    mobileDensity === 'mini'
                      ? 'gap-2 sm:gap-2.5'
                      : mobileDensity === 'compact'
                        ? 'gap-2.5 sm:gap-3'
                        : 'gap-4'
                  }`}
                >
                  {displayedUpcoming.map((m) => (
                    <MatchCard
                      key={`up-${m.leagueSlug || 'lig'}-${m.id}`}
                      match={m}
                      mobileDensity={mobileDensity}
                      hasReminder={reminderIds.has(m.id)}
                      isStartingSoon={isMatchWithinMinutesOfStarting(m, 30, nowTick)}
                      onToggleReminder={onToggleReminder}
                      onSelectMatch={onSelectMatch}
                    />
                  ))}
                </div>

                {/* Compact expand/collapse bar (mobile & desktop) so home screen never scrolls endlessly */}
                {hiddenUpcomingCount > 0 && (
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => setMatchesExpanded((prev) => !prev)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] text-xs sm:text-sm font-bold text-zinc-900 dark:text-white hover:border-red-500/60 active:scale-[0.99] transition-all cursor-pointer shadow-xs"
                    >
                      {matchesExpanded ? (
                        <>
                          <ChevronUp className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                          <span>Daha Az Göster</span>
                        </>
                      ) : (
                        <>
                          <ChevronDown className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                          <span>Tüm Maçları Göster (+{hiddenUpcomingCount} Maç)</span>
                        </>
                      )}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Today's Finished Matches (MS) */}
            {visibleTodayFinished.length > 0 && (
              <div className="pt-1">
                <p className="text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-3 flex items-center gap-2">
                  <span className="inline-flex items-center justify-center px-1.5 py-0.5 rounded bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950 font-mono text-[10px] font-extrabold">
                    MS
                  </span>
                  <span>Bugün Tamamlanan Karşılaşmalar ({visibleTodayFinished.length})</span>
                </p>
                <div
                  className={`grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 ${
                    mobileDensity === 'mini'
                      ? 'gap-2 sm:gap-2.5'
                      : mobileDensity === 'compact'
                        ? 'gap-2.5 sm:gap-3'
                        : 'gap-4'
                  }`}
                >
                  {visibleTodayFinished.slice(0, matchesExpanded ? undefined : 6).map((m) => (
                    <MatchCard
                      key={`fin-${m.leagueSlug || 'lig'}-${m.id}`}
                      match={m}
                      mobileDensity={mobileDensity}
                      hasReminder={reminderIds.has(m.id)}
                      isStartingSoon={false}
                      onToggleReminder={onToggleReminder}
                      onSelectMatch={onSelectMatch}
                    />
                  ))}
                </div>
              </div>
            )}

            {recentResults.length > 0 && hasAnyFilteredMatches && (
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() =>
                    onOpenKtffPage(leagueFilter === 'all' ? 'aksa-super-lig-163' : leagueFilter)
                  }
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-red-500/60 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
                >
                  <span>
                    Oynanan {recentResults.length} geçmiş maç sonucu, puan durumu ve gol kralları için Fikstürler &amp; Puan Durumu
                  </span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            )}

            {loading && !hasAnyFilteredMatches ? (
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
            ) : !loading && !hasAnyFilteredMatches ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] px-6 py-10 text-center max-w-xl mx-auto">
                <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                  {t('noMatchesListed')}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {t('noMatchesSubtext')}
                </p>
                {leagueFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => onOpenKtffPage(leagueFilter)}
                    className="mt-4 inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-red-600 text-white text-xs font-bold hover:bg-red-500 transition-colors cursor-pointer"
                  >
                    <span>{t('standingsAndLeagues')}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : null}
          </div>
        )}
      </div>
    </section>
  );
};

function formatCompactPlayerName(raw?: string, shorten = false): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  if (!shorten) return cleaned;
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return cleaned;
  const first = parts[0];
  const last = parts.slice(1).join(' ');
  return `${first.charAt(0)}. ${last}`;
}

function getGoalTag(detail?: string): string {
  if (!detail) return '';
  const lower = detail.toLocaleLowerCase('tr-TR');
  if (lower.includes('penalt') || lower.includes('(p)')) return ' (P)';
  if (lower.includes('kendi') || lower.includes('(kk)')) return ' (KK)';
  return '';
}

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

  const isHalfTime = Boolean(match.isHalfTime);
  const isActivelyPlaying = match.isLive && !isHalfTime;
  const isFinished = match.isPlayed && !match.isLive && !isHalfTime;

  const cardPadding =
    mobileDensity === 'mini'
      ? 'px-2.5 py-2 rounded-xl'
      : mobileDensity === 'compact'
        ? 'p-2.5 sm:p-3 rounded-xl'
        : 'p-4 rounded-2xl';

  const logoSize =
    mobileDensity === 'mini'
      ? 'w-5 h-5'
      : mobileDensity === 'compact'
        ? 'w-6 h-6'
        : 'w-8 h-8';

  const fallbackLogoSize =
    mobileDensity === 'mini'
      ? 'w-4 h-4'
      : mobileDensity === 'compact'
        ? 'w-5 h-5'
        : 'w-7 h-7';

  const teamNameSize =
    mobileDensity === 'mini'
      ? 'text-[11px] sm:text-xs truncate'
      : mobileDensity === 'compact'
        ? 'text-[11.5px] sm:text-xs leading-snug line-clamp-2'
        : 'text-[13px] sm:text-sm leading-tight line-clamp-2';

  const scoreBoxSize =
    mobileDensity === 'mini'
      ? 'px-2 py-0.5 rounded-lg text-xs'
      : mobileDensity === 'compact'
        ? 'px-2.5 py-1 rounded-lg text-xs sm:text-sm'
        : 'px-3.5 py-2 rounded-xl text-base sm:text-lg';

  const allEvents = (match.events || []).filter((e) => e.type !== 'status');
  const goals = allEvents.filter((e) => e.type === 'goal');
  const homeGoals = goals.filter((e) => e.side !== 'away');
  const awayGoals = goals.filter((e) => e.side === 'away');
  const yellows = allEvents.filter((e) => e.type === 'yellow-card');
  const reds = allEvents.filter(
    (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
  );
  const subs = allEvents.filter((e) => e.type === 'substitution');
  const maxGoalsPerCol = mobileDensity === 'normal' ? 5 : 3;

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
        isHalfTime
          ? 'border-amber-500/70 bg-amber-50/70 dark:bg-gradient-to-b dark:from-[#261D0D] dark:via-[#1B140A] dark:to-[#120E08] hover:border-amber-500 dark:hover:border-amber-400 dark:shadow-[inset_0_1px_0_rgba(251,191,36,0.18),0_10px_26px_-14px_rgba(0,0,0,0.85)]'
          : isActivelyPlaying
            ? 'border-red-500/75 bg-red-50/75 dark:bg-gradient-to-b dark:from-[#2C1319] dark:via-[#1E0E13] dark:to-[#140A0D] hover:border-red-500 dark:hover:border-red-400 dark:shadow-[inset_0_1px_0_rgba(255,190,190,0.2),0_10px_26px_-14px_rgba(0,0,0,0.85)]'
            : 'border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-gradient-to-b dark:from-[#1E2027] dark:via-[#17181E] dark:to-[#121318] hover:border-red-500/65 dark:hover:border-red-400/70 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12),0_10px_26px_-14px_rgba(0,0,0,0.85)]'
      }`}
    >
      {/* Subtle soft top ambient light inside dark-mode match cards */}
      <div
        aria-hidden="true"
        className={`pointer-events-none hidden dark:block absolute inset-x-0 top-0 h-20 ${
          isHalfTime
            ? 'bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.16),transparent_72%)]'
            : isActivelyPlaying
              ? 'bg-[radial-gradient(ellipse_at_top,rgba(248,113,113,0.18),transparent_72%)]'
              : 'bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.09),transparent_72%)]'
        }`}
      />

      <div className="relative z-10">
        <div
          className={`flex items-center justify-between gap-2 ${
            mobileDensity === 'mini'
              ? 'text-[10px] sm:text-[11px]'
              : mobileDensity === 'compact'
                ? 'text-[11px]'
                : 'text-xs'
          }`}
        >
          <span className="truncate font-bold text-red-600 dark:text-red-400">
            {match.leagueName || 'AKSA Süper Lig'}
            {mobileDensity === 'mini' && shortDate ? (
              <span className="font-normal text-zinc-500 dark:text-zinc-300/80">
                {' '}
                · {shortDate}
              </span>
            ) : null}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              className={`inline-flex items-center gap-1.5 shrink-0 rounded-md border font-mono font-extrabold tracking-wide tabular-nums ${
                mobileDensity === 'mini'
                  ? 'px-1.5 py-0.5 text-[9.5px] sm:text-[10px]'
                  : mobileDensity === 'compact'
                    ? 'px-2 py-0.5 text-[10px]'
                    : 'px-2.5 py-0.5 text-[11px]'
              } ${
                isHalfTime
                  ? 'border-amber-400 bg-amber-500 text-zinc-950 shadow-xs'
                  : isActivelyPlaying
                    ? 'border-red-400 bg-red-600 text-white shadow-[0_0_10px_rgba(220,38,38,0.4)]'
                    : isFinished
                      ? 'border-zinc-800 dark:border-zinc-200 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'border-zinc-200 dark:border-zinc-700/80 bg-zinc-100 dark:bg-[#23252E] text-red-600 dark:text-red-400'
              }`}
            >
              {isActivelyPlaying && (
                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse shrink-0" />
              )}
              {isHalfTime ? (
                <span>
                  {mobileDensity === 'mini'
                    ? t('halfTimeShort')
                    : `${t('halfTimeShort')} · ${t('halfTime').toUpperCase()}`}
                </span>
              ) : isActivelyPlaying ? (
                <span>{`${t('liveBadge')} · ${match.minute || t('playing')}`}</span>
              ) : isFinished ? (
                <span>
                  {mobileDensity === 'mini'
                    ? t('fullTimeShort')
                    : `${t('fullTimeShort')} · ${lang === 'en' ? 'FT' : 'BİTTİ'}`}
                </span>
              ) : (
                <span>{translateMatchStatus(match.status, lang)}</span>
              )}
            </span>

            {mobileDensity === 'mini' && !match.isPlayed && (
              <button
                type="button"
                aria-label={hasReminder ? 'Hatırlatıcıyı kapat' : 'Maç hatırlatıcısı kur'}
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleReminder(match, 15);
                }}
                className={`inline-flex items-center justify-center w-7 h-7 rounded-md active:scale-95 transition-all duration-100 touch-manipulation select-none cursor-pointer ${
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
              ? 'mt-1.5 gap-1.5'
              : mobileDensity === 'compact'
                ? 'mt-2 gap-1.5 sm:gap-2'
                : 'mt-3.5 gap-2.5 sm:gap-3'
          }`}
        >
          <div
            className={`flex items-center min-w-0 ${
              mobileDensity === 'mini'
                ? 'gap-1.5'
                : mobileDensity === 'compact'
                  ? 'gap-1.5 sm:gap-2'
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
            <div className="flex flex-col items-center">
              <span
                className={`font-mono font-extrabold tabular-nums whitespace-nowrap border ${scoreBoxSize} ${
                  isHalfTime
                    ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300 border-amber-500/60'
                    : isActivelyPlaying
                      ? 'bg-red-600 text-white border-red-400 shadow-[0_0_12px_rgba(239,68,68,0.35)]'
                      : 'bg-zinc-100 dark:bg-zinc-800/90 text-zinc-950 dark:text-white border-zinc-300 dark:border-zinc-700'
                }`}
              >
                {`${match.homeScore} - ${match.awayScore}`}
              </span>
              {isFinished && match.halfTimeScore && mobileDensity !== 'mini' && (
                <span className="mt-0.5 font-mono text-[9.5px] font-semibold text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                  İY {match.halfTimeScore}
                </span>
              )}
            </div>
          ) : (
            <div
              className={`flex flex-col items-center justify-center rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-100 dark:bg-[#23252F] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] text-center leading-none ${
                mobileDensity === 'mini'
                  ? 'px-2 py-1'
                  : mobileDensity === 'compact'
                    ? 'px-2.5 py-1'
                    : 'px-3.5 py-1.5'
              }`}
            >
              <span
                className={`font-mono font-extrabold tabular-nums text-zinc-950 dark:text-white whitespace-nowrap ${
                  mobileDensity === 'mini'
                    ? 'text-[11px] sm:text-xs'
                    : mobileDensity === 'compact'
                      ? 'text-xs'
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
                ? 'gap-1.5'
                : mobileDensity === 'compact'
                  ? 'gap-1.5 sm:gap-2'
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

        {/* Detailed Goal Scorers & Cards Summary */}
        {allEvents.length > 0 && (
          <div
            className={`mt-2.5 pt-2 border-t border-zinc-200/80 dark:border-white/10 space-y-2 ${
              mobileDensity === 'mini' ? 'hidden' : 'block'
            }`}
          >
            {/* Goal Scorers Split Under Home & Away Teams */}
            {goals.length > 0 && (
              <div className="grid grid-cols-2 gap-2.5 text-[10.5px] sm:text-[11px]">
                <div className="space-y-1 min-w-0">
                  {homeGoals.slice(0, maxGoalsPerCol).map((g, idx) => (
                    <div
                      key={`hg-${idx}-${g.minute}-${g.player || ''}`}
                      className="flex items-center gap-1 text-zinc-800 dark:text-zinc-200 min-w-0"
                    >
                      <SoccerBallIcon className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      {g.minute && (
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                          {g.minute}
                        </span>
                      )}
                      <span className="truncate font-medium">
                        {formatCompactPlayerName(g.player || 'Gol', mobileDensity === 'compact')}
                        {getGoalTag(g.detail)}
                      </span>
                    </div>
                  ))}
                  {homeGoals.length > maxGoalsPerCol && (
                    <span className="block text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                      +{homeGoals.length - maxGoalsPerCol} gol daha
                    </span>
                  )}
                </div>

                <div className="space-y-1 min-w-0 text-right">
                  {awayGoals.slice(0, maxGoalsPerCol).map((g, idx) => (
                    <div
                      key={`ag-${idx}-${g.minute}-${g.player || ''}`}
                      className="flex items-center justify-end gap-1 text-zinc-800 dark:text-zinc-200 min-w-0"
                    >
                      <span className="truncate font-medium">
                        {formatCompactPlayerName(g.player || 'Gol', mobileDensity === 'compact')}
                        {getGoalTag(g.detail)}
                      </span>
                      {g.minute && (
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 shrink-0 tabular-nums">
                          {g.minute}
                        </span>
                      )}
                      <SoccerBallIcon className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                    </div>
                  ))}
                  {awayGoals.length > maxGoalsPerCol && (
                    <span className="block text-[10px] font-mono text-zinc-500 dark:text-zinc-400">
                      +{awayGoals.length - maxGoalsPerCol} gol daha
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Cards & Substitutions Summary Row */}
            {(yellows.length > 0 || reds.length > 0 || subs.length > 0) && (
              <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                {reds.map((r, idx) => (
                  <span
                    key={`rc-${idx}-${r.minute}-${r.player || ''}`}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300 font-semibold max-w-full"
                    title={`${r.detail || 'Kırmızı Kart'} · ${r.player || ''}`}
                  >
                    <span className="w-2 h-2.5 rounded-[1px] bg-red-500 inline-block shrink-0" />
                    <span className="truncate">
                      {r.minute ? `${r.minute} ` : ''}
                      {formatCompactPlayerName(r.player || 'Kırmızı Kart', true)}
                      {r.type === 'yellow-red-card' ? ' (2S)' : ''}
                    </span>
                  </span>
                ))}

                {yellows.length > 0 && (
                  <span
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-yellow-400/15 border border-yellow-500/40 text-yellow-800 dark:text-yellow-300 font-semibold max-w-full"
                    title={yellows
                      .map((y) => `${y.minute ? `${y.minute} ` : ''}${y.player || ''}`.trim())
                      .join(', ')}
                  >
                    <span className="w-2 h-2.5 rounded-[1px] bg-yellow-400 inline-block shrink-0" />
                    {mobileDensity === 'normal' || yellows.length <= 2 ? (
                      <span className="truncate">
                        {yellows
                          .slice(0, 4)
                          .map((y) =>
                            `${y.minute ? `${y.minute} ` : ''}${formatCompactPlayerName(y.player || 'Sarı', true)}`.trim()
                          )
                          .join(', ')}
                        {yellows.length > 4 ? ` +${yellows.length - 4}` : ''}
                      </span>
                    ) : (
                      <span className="font-mono font-bold">
                        {yellows.length} Sarı
                      </span>
                    )}
                  </span>
                )}

                {subs.length > 0 && (
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-700 dark:text-sky-300 font-mono font-bold">
                    <ArrowLeftRight className="w-2.5 h-2.5 shrink-0" />
                    <span>{subs.length}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      <div
        className={`relative z-10 border-t border-zinc-200 dark:border-white/10 items-center justify-between gap-2 ${
          mobileDensity === 'mini'
            ? 'hidden'
            : mobileDensity === 'compact'
              ? 'flex mt-2 pt-2 text-[10px] sm:text-[10.5px]'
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
                ? 'px-2.5 py-1 text-[10px] sm:text-[10.5px]'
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
          <span className="text-zinc-600 dark:text-zinc-300 font-bold shrink-0">
            {t('fullTime')}
          </span>
        )}
      </div>
    </div>
  );
};
