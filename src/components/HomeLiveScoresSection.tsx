import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BellRing,
  ChevronDown,
  ChevronRight,
  LayoutGrid,
  ListOrdered,
  RefreshCw,
  Search,
  Star,
  Trophy,
  X,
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
import {
  isMatchWithinMinutesOfStarting,
  isReminderDisabledLeague,
} from '../utils/matchReminders';
import {
  isFavoriteTeamMatchName,
  type FavoriteTeamOption,
} from '../utils/favoriteTeam';
import { FavoriteTeamPickerModal } from './FavoriteTeamPickerModal';
import { TeamLogo } from './TeamLogo';
import { SoccerBallIcon } from './SoccerBallIcon';
import { useLanguage } from '../lib/i18n';

interface HomeLiveScoresSectionProps {
  liveData: KtffLivePayload | null;
  supabaseLeagues?: KtffLeagueOption[];
  supabaseStandings?: Record<string, KtffStandingRow[]>;
  loading: boolean;
  error?: string;
  reminderIds: Set<string>;
  favoriteTeam?: string | null;
  availableFavoriteTeams?: FavoriteTeamOption[];
  onSelectFavoriteTeam?: (teamName: string | null) => void;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onRefresh: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onOpenKtffPage: (leagueSlug?: string) => void;
}

type HomeScoresTab = 'leagues' | 'standings';
type TimeFilter = 'today' | 'upcoming' | 'finished';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const QUICK_CHIP_SLUGS = ['aksa-super-lig-163', 'aksa-1lig-164'] as const;

const PRIMARY_HOME_LEAGUE_SLUGS = new Set([
  'aksa-super-lig-163',
  'aksa-1lig-164',
  'kibris-kupasi',
  'aksa-a2-super-lig-165',
  'aksa-a2-1lig-166',
]);

const LEAGUE_ORDER_PRIORITY = [
  'aksa-super-lig-163',
  'aksa-1lig-164',
  'kibris-kupasi',
  'aksa-a2-super-lig-165',
  'aksa-a2-1lig-166',
];

function dedupeMatches(items: KtffMatchItem[]): KtffMatchItem[] {
  const seen = new Set<string>();
  const out: KtffMatchItem[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
  }
  return out;
}

function getLeagueOrderRank(slug: string, fallbackIndex: number): number {
  const idx = LEAGUE_ORDER_PRIORITY.indexOf(slug);
  if (idx !== -1) return idx;
  return LEAGUE_ORDER_PRIORITY.length + fallbackIndex;
}

function formatCompactPlayerName(raw?: string, shorten = false): string {
  const cleaned = (raw || '').trim();
  if (!cleaned) return '';
  if (!shorten) return cleaned;
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return cleaned;
  return `${parts[0].charAt(0)}. ${parts.slice(1).join(' ')}`;
}

function getGoalTag(detail?: string): string {
  if (!detail) return '';
  const lower = detail.toLocaleLowerCase('tr-TR');
  if (lower.includes('penalt') || lower.includes('(p)')) return ' (P)';
  if (lower.includes('kendi') || lower.includes('(kk)')) return ' (KK)';
  return '';
}

export const HomeLiveScoresSection: React.FC<HomeLiveScoresSectionProps> = ({
  liveData,
  supabaseLeagues = [],
  supabaseStandings = {},
  loading,
  error,
  reminderIds,
  favoriteTeam = null,
  availableFavoriteTeams = [],
  onSelectFavoriteTeam,
  onToggleReminder,
  onRefresh,
  onSelectMatch,
  onOpenKtffPage,
}) => {
  const { lang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<HomeScoresTab>('leagues');
  const [userTimeFilter, setUserTimeFilter] = useState<TimeFilter | null>(null);
  const [leagueFilter, setLeagueFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [standingsLeagueSlug, setStandingsLeagueSlug] = useState<string>('aksa-super-lig-163');
  const [onlyReminders, setOnlyReminders] = useState(false);
  const [onlyFavoriteTeam, setOnlyFavoriteTeam] = useState(false);
  const [favoritePickerOpen, setFavoritePickerOpen] = useState(false);
  const [expandedLeagues, setExpandedLeagues] = useState<Record<string, boolean>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (!favoriteTeam && onlyFavoriteTeam) {
      setOnlyFavoriteTeam(false);
    }
  }, [favoriteTeam, onlyFavoriteTeam]);

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const liveMatches = useMemo(
    () => dedupeMatches(liveData?.liveMatches || []),
    [liveData?.liveMatches]
  );

  const upcomingMatches = useMemo(
    () => dedupeMatches(liveData?.todayMatches || []),
    [liveData?.todayMatches]
  );

  // Completed matches scoped to last 7 days
  const finishedLastWeekMatches = useMemo(() => {
    const sortedAll = dedupeMatches(liveData?.recentResults || []).sort(
      (a, b) => getMatchSortTimestamp(b) - getMatchSortTimestamp(a)
    );
    if (sortedAll.length === 0) return [];

    const withinLastWeek = sortedAll.filter((m) => {
      const ts = getMatchSortTimestamp(m);
      return ts > 0 && nowTick - ts >= 0 && nowTick - ts <= SEVEN_DAYS_MS;
    });
    if (withinLastWeek.length > 0) return withinLastWeek;

    const latestTs = getMatchSortTimestamp(sortedAll[0]);
    if (latestTs <= 0) return sortedAll.slice(0, 20);
    return sortedAll.filter((m) => {
      const ts = getMatchSortTimestamp(m);
      return ts > 0 && latestTs - ts <= SEVEN_DAYS_MS;
    });
  }, [liveData?.recentResults, nowTick]);

  const totalSeasonFinishedCount = liveData?.recentResults?.length || 0;

  const todayMatchesPool = useMemo(() => {
    const todayKey = getCyprusDateKey(new Date(nowTick));
    const isTodayMatch = (m: KtffMatchItem): boolean => {
      if (m.isLive) return true;
      if (m.kickoffIso) {
        const ts = Date.parse(m.kickoffIso);
        if (Number.isFinite(ts)) {
          if (getCyprusDateKey(new Date(ts)) === todayKey) return true;
          if (m.isPlayed && nowTick - ts >= 0 && nowTick - ts <= 16 * 60 * 60 * 1000) {
            return true;
          }
        }
      }
      if (m.isPlayed) {
        const sortTs = getMatchSortTimestamp(m);
        if (sortTs > 0 && nowTick - sortTs >= 0 && nowTick - sortTs <= 16 * 60 * 60 * 1000) {
          return true;
        }
      }
      return false;
    };

    return dedupeMatches([
      ...liveMatches,
      ...upcomingMatches,
      ...finishedLastWeekMatches,
    ]).filter(isTodayMatch);
  }, [liveMatches, upcomingMatches, finishedLastWeekMatches, nowTick]);

  const homeMatchesPool = useMemo(
    () => dedupeMatches([...liveMatches, ...upcomingMatches, ...finishedLastWeekMatches]),
    [liveMatches, upcomingMatches, finishedLastWeekMatches]
  );

  const effectiveTimeFilter: TimeFilter =
    userTimeFilter ??
    (todayMatchesPool.length > 0
      ? 'today'
      : upcomingMatches.length > 0
        ? 'upcoming'
        : 'finished');

  const activeTimeBasePool =
    effectiveTimeFilter === 'today'
      ? todayMatchesPool
      : effectiveTimeFilter === 'upcoming'
        ? upcomingMatches
        : finishedLastWeekMatches;

  const matchCountByLeague = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of activeTimeBasePool) {
      if (!m.leagueSlug) continue;
      counts.set(m.leagueSlug, (counts.get(m.leagueSlug) || 0) + 1);
    }
    return counts;
  }, [activeTimeBasePool]);

  const allLeagueOptions = useMemo<KtffLeagueOption[]>(() => {
    const map = new Map<string, KtffLeagueOption>();
    for (const lg of KTFF_LEAGUES) {
      map.set(lg.slug, lg);
    }
    for (const lg of supabaseLeagues) {
      if (!lg.slug) continue;
      const existing = map.get(lg.slug);
      map.set(lg.slug, {
        slug: lg.slug,
        name: lg.name || existing?.name || lg.slug,
        shortName: lg.shortName || existing?.shortName || lg.name || lg.slug,
      });
    }
    for (const m of homeMatchesPool) {
      if (m.leagueSlug && !map.has(m.leagueSlug)) {
        const name = m.leagueName || m.leagueSlug;
        map.set(m.leagueSlug, { slug: m.leagueSlug, name, shortName: name });
      }
    }
    return Array.from(map.values()).filter(
      (lg) =>
        homeMatchesPool.some((m) => m.leagueSlug === lg.slug) ||
        PRIMARY_HOME_LEAGUE_SLUGS.has(lg.slug)
    );
  }, [supabaseLeagues, homeMatchesPool]);

  const quickChipLeagues = useMemo(
    () =>
      QUICK_CHIP_SLUGS.map((slug) => allLeagueOptions.find((lg) => lg.slug === slug)).filter(
        (lg): lg is KtffLeagueOption => Boolean(lg)
      ),
    [allLeagueOptions]
  );

  const secondaryLeagues = useMemo(
    () =>
      allLeagueOptions.filter(
        (lg) => !(QUICK_CHIP_SLUGS as readonly string[]).includes(lg.slug)
      ),
    [allLeagueOptions]
  );

  const standingsLeagueOptions = useMemo<KtffLeagueOption[]>(() => {
    const map = new Map<string, KtffLeagueOption>();
    for (const lg of KTFF_LEAGUES) {
      map.set(lg.slug, lg);
    }
    for (const lg of supabaseLeagues) {
      if (!lg.slug) continue;
      const existing = map.get(lg.slug);
      map.set(lg.slug, {
        slug: lg.slug,
        name: lg.name || existing?.name || lg.slug,
        shortName: lg.shortName || existing?.shortName || lg.name || lg.slug,
      });
    }
    for (const [slug, rows] of Object.entries(supabaseStandings)) {
      if (slug && rows.length > 0 && !map.has(slug)) {
        map.set(slug, { slug, name: slug, shortName: slug });
      }
    }
    const allKnownResults = liveData?.recentResults || [];
    return Array.from(map.values()).filter((lg) => {
      const official = supabaseStandings[lg.slug];
      if (official && official.length > 0) return true;
      return (
        homeMatchesPool.some((m) => m.leagueSlug === lg.slug) ||
        allKnownResults.some((m) => m.leagueSlug === lg.slug)
      );
    });
  }, [supabaseLeagues, supabaseStandings, homeMatchesPool, liveData?.recentResults]);

  useEffect(() => {
    if (leagueFilter !== 'all' && !allLeagueOptions.some((lg) => lg.slug === leagueFilter)) {
      setLeagueFilter('all');
    }
  }, [leagueFilter, allLeagueOptions]);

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
    const allKnown = dedupeMatches([
      ...liveMatches,
      ...upcomingMatches,
      ...(liveData?.recentResults || []),
    ]).filter((m) => m.leagueSlug === slug);
    return { rows: computeStandingsFromMatches(allKnown), isOfficial: false };
  }, [activeStandingsLeague, supabaseStandings, liveMatches, upcomingMatches, liveData?.recentResults]);

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase('tr-TR');

  const selectedFavoriteOption = useMemo(
    () =>
      favoriteTeam
        ? availableFavoriteTeams.find((item) => isFavoriteTeamMatchName(item.name, favoriteTeam))
        : undefined,
    [availableFavoriteTeams, favoriteTeam]
  );

  const favoriteHighlightMatch = useMemo(() => {
    if (!favoriteTeam) return null;
    const isFavMatch = (m: KtffMatchItem) =>
      isFavoriteTeamMatchName(m.homeTeam, favoriteTeam) ||
      isFavoriteTeamMatchName(m.awayTeam, favoriteTeam);

    const favLive = liveMatches.find(isFavMatch);
    if (favLive) return { kind: 'live' as const, match: favLive };

    const favUpcoming = [...upcomingMatches]
      .sort((a, b) => getMatchSortTimestamp(a) - getMatchSortTimestamp(b))
      .find(isFavMatch);
    if (favUpcoming) return { kind: 'upcoming' as const, match: favUpcoming };

    const favRecent = [...(liveData?.recentResults || [])]
      .sort((a, b) => getMatchSortTimestamp(b) - getMatchSortTimestamp(a))
      .find(isFavMatch);
    if (favRecent) return { kind: 'finished' as const, match: favRecent };

    return null;
  }, [favoriteTeam, liveMatches, upcomingMatches, liveData?.recentResults]);

  const applyCommonFilters = (items: KtffMatchItem[]) =>
    items.filter((m) => {
      if (leagueFilter !== 'all' && m.leagueSlug !== leagueFilter) return false;
      if (onlyReminders && !reminderIds.has(m.id)) return false;
      if (
        onlyFavoriteTeam &&
        favoriteTeam &&
        !isFavoriteTeamMatchName(m.homeTeam, favoriteTeam) &&
        !isFavoriteTeamMatchName(m.awayTeam, favoriteTeam)
      ) {
        return false;
      }
      if (normalizedSearch) {
        const hay = `${m.homeTeam} ${m.awayTeam} ${m.leagueName || ''}`.toLocaleLowerCase('tr-TR');
        if (!hay.includes(normalizedSearch)) return false;
      }
      return true;
    });

  const filteredTodayPool = applyCommonFilters(todayMatchesPool);
  const filteredUpcomingPool = applyCommonFilters(upcomingMatches);
  const filteredFinishedPool = applyCommonFilters(finishedLastWeekMatches);

  const visibleLiveMatches = applyCommonFilters(liveMatches);
  const showLiveSpotlight = visibleLiveMatches.length > 0 && effectiveTimeFilter !== 'finished';

  const activePoolMatches = useMemo(() => {
    const base =
      effectiveTimeFilter === 'today'
        ? filteredTodayPool
        : effectiveTimeFilter === 'upcoming'
          ? filteredUpcomingPool
          : filteredFinishedPool;

    if (!showLiveSpotlight) return base;
    const liveIdSet = new Set(visibleLiveMatches.map((m) => m.id));
    return base.filter((m) => !liveIdSet.has(m.id));
  }, [
    effectiveTimeFilter,
    filteredTodayPool,
    filteredUpcomingPool,
    filteredFinishedPool,
    showLiveSpotlight,
    visibleLiveMatches,
  ]);

  const groupedLeagues = useMemo(() => {
    const leagueMeta = new Map<string, string>();
    for (const lg of allLeagueOptions) {
      leagueMeta.set(lg.slug, lg.name);
    }

    const groups = new Map<string, { slug: string; name: string; matches: KtffMatchItem[] }>();
    for (const m of activePoolMatches) {
      const slug = m.leagueSlug || 'diger';
      const name = leagueMeta.get(slug) || m.leagueName || slug;
      if (!groups.has(slug)) {
        groups.set(slug, { slug, name, matches: [] });
      }
      groups.get(slug)!.matches.push(m);
    }

    const allArr = Array.from(groups.values());
    const optionIndexMap = new Map(allLeagueOptions.map((lg, i) => [lg.slug, i]));

    allArr.sort((a, b) => {
      const rankA = getLeagueOrderRank(a.slug, optionIndexMap.get(a.slug) ?? 999);
      const rankB = getLeagueOrderRank(b.slug, optionIndexMap.get(b.slug) ?? 999);
      if (rankA !== rankB) return rankA - rankB;
      return b.matches.length - a.matches.length;
    });

    return allArr;
  }, [activePoolMatches, allLeagueOptions]);

  const isLeagueExpanded = (slug: string, index: number): boolean => {
    if (normalizedSearch || (onlyFavoriteTeam && favoriteTeam)) return true;
    if (slug in expandedLeagues) return expandedLeagues[slug];
    if (leagueFilter !== 'all' || onlyReminders || effectiveTimeFilter === 'today') {
      return true;
    }
    return PRIMARY_HOME_LEAGUE_SLUGS.has(slug) || index < 2;
  };

  const toggleLeagueAccordion = (slug: string, currentlyExpanded: boolean) => {
    setExpandedLeagues((prev) => ({
      ...prev,
      [slug]: !currentlyExpanded,
    }));
  };

  const totalReminderCount = reminderIds.size;
  const hasStartingSoonReminder = upcomingMatches.some(
    (m) => reminderIds.has(m.id) && isMatchWithinMinutesOfStarting(m, 30, nowTick)
  );
  const hasAnyVisibleContent =
    (showLiveSpotlight && visibleLiveMatches.length > 0) || activePoolMatches.length > 0;
  const isSecondaryLeagueActive = secondaryLeagues.some((lg) => lg.slug === leagueFilter);

  const resetAllFilters = () => {
    setOnlyReminders(false);
    setOnlyFavoriteTeam(false);
    setLeagueFilter('all');
    setSearchQuery('');
    setUserTimeFilter(upcomingMatches.length > 0 ? 'upcoming' : 'finished');
  };

  return (
    <section
      id="canli-skorlar"
      className="border-b border-zinc-200 dark:border-zinc-800/80 bg-[#EEEEF1] dark:bg-[#08080A] py-7 sm:py-14"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Section Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3.5 sm:gap-5 pb-5">
          <div>
            <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-red-600 dark:text-red-500">
              <Trophy className="w-4 h-4 shrink-0 text-red-600 dark:text-red-500" />
              <span>{t('liveScoreCenter')}</span>
            </div>
            <h2 className="mt-1 sm:mt-1.5 font-display text-xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance">
              {t('liveScoresAndAllMatches')}
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
            {/* Primary Section Tabs: Ligler <-> Puan Durumu */}
            <div
              role="tablist"
              aria-label={t('standingsAndLeagues')}
              className="inline-flex items-center p-1 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#14161E]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'leagues'}
                onClick={() => setActiveTab('leagues')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === 'leagues'
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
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
                    ? 'bg-red-600 text-white shadow-xs'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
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
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  onlyReminders
                    ? 'border-red-500 bg-red-600 text-white shadow-xs'
                    : 'border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#14161E] text-zinc-700 dark:text-zinc-200 hover:border-red-500/60 hover:text-red-600 dark:hover:text-red-400'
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

            {onSelectFavoriteTeam && availableFavoriteTeams.length > 0 && (
              <button
                type="button"
                onClick={() => setFavoritePickerOpen(true)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer max-w-[190px] ${
                  favoriteTeam
                    ? 'border-amber-500/60 bg-amber-500/12 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 hover:bg-amber-500/20'
                    : 'border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#14161E] text-zinc-700 dark:text-zinc-200 hover:border-amber-500/60 hover:text-amber-600 dark:hover:text-amber-300'
                }`}
              >
                {favoriteTeam && selectedFavoriteOption?.logoUrl ? (
                  <TeamLogo
                    src={selectedFavoriteOption.logoUrl}
                    alt={favoriteTeam}
                    imgClassName="w-4 h-4 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                    shieldClassName="w-3.5 h-3.5 text-amber-500 shrink-0"
                  />
                ) : (
                  <Star
                    className={`w-3.5 h-3.5 shrink-0 ${
                      favoriteTeam ? 'text-amber-500 fill-amber-400' : 'text-amber-500'
                    }`}
                  />
                )}
                <span className="truncate">{favoriteTeam || t('favoriteTeam')}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onRefresh}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#14161E] text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-red-500/60 hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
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
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <span>{t('standingsAndLeagues')}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* FAVORİ TAKIMIM SPOTLIGHT BAR */}
        {favoriteTeam && onSelectFavoriteTeam && (
          <div className="mb-4 rounded-2xl border border-amber-500/45 bg-gradient-to-r from-amber-500/10 via-white to-white dark:from-amber-500/12 dark:via-[#14161E] dark:to-[#14161E] px-3.5 sm:px-4 py-3 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-xs">
            <div className="flex items-center gap-3 min-w-0">
              <TeamLogo
                src={selectedFavoriteOption?.logoUrl}
                alt={favoriteTeam}
                imgClassName="w-9 h-9 rounded-full object-contain bg-white border border-amber-500/40 p-0.5 shrink-0"
                shieldClassName="w-6 h-6 text-amber-500 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-300">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-500" />
                    <span>{t('favoriteTeam')}</span>
                  </span>
                  {selectedFavoriteOption?.leagueName && (
                    <span className="text-[10.5px] text-zinc-500 dark:text-zinc-400 truncate">
                      · {selectedFavoriteOption.leagueName}
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold text-zinc-950 dark:text-white truncate">
                  {favoriteTeam}
                </p>
              </div>
            </div>

            {favoriteHighlightMatch && (
              <button
                type="button"
                onClick={() => onSelectMatch(favoriteHighlightMatch.match)}
                className="flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl border border-zinc-200/90 dark:border-white/[0.08] bg-white/90 dark:bg-white/[0.04] hover:border-amber-500/60 transition-colors cursor-pointer text-left min-w-0"
              >
                <div className="flex items-center gap-2 min-w-0 text-xs">
                  <span
                    className={`px-1.5 py-0.5 rounded font-mono text-[10px] font-bold shrink-0 ${
                      favoriteHighlightMatch.kind === 'live'
                        ? 'bg-red-600 text-white'
                        : 'bg-zinc-100 dark:bg-white/10 text-zinc-700 dark:text-zinc-200'
                    }`}
                  >
                    {favoriteHighlightMatch.kind === 'live'
                      ? favoriteHighlightMatch.match.isHalfTime
                        ? t('halfTimeShort')
                        : favoriteHighlightMatch.match.minute || t('liveBadge')
                      : favoriteHighlightMatch.kind === 'upcoming'
                        ? favoriteHighlightMatch.match.shortDate || favoriteHighlightMatch.match.time
                        : t('fullTimeShort')}
                  </span>
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                    {favoriteHighlightMatch.match.homeTeam}
                    {' '}
                    <span className="font-mono font-extrabold text-zinc-950 dark:text-amber-300">
                      {favoriteHighlightMatch.match.isLive || favoriteHighlightMatch.match.isPlayed
                        ? `${favoriteHighlightMatch.match.homeScore}-${favoriteHighlightMatch.match.awayScore}`
                        : favoriteHighlightMatch.match.time}
                    </span>
                    {' '}
                    {favoriteHighlightMatch.match.awayTeam}
                  </span>
                </div>
                <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              </button>
            )}

            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {activeTab === 'leagues' && (
                <button
                  type="button"
                  aria-pressed={onlyFavoriteTeam}
                  onClick={() => setOnlyFavoriteTeam((prev) => !prev)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                    onlyFavoriteTeam
                      ? 'border-amber-500 bg-amber-500 text-zinc-950'
                      : 'border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-zinc-700 dark:text-zinc-200 hover:border-amber-500/60'
                  }`}
                >
                  <Star
                    className={`w-3 h-3 ${
                      onlyFavoriteTeam ? 'fill-zinc-950 text-zinc-950' : 'text-amber-500'
                    }`}
                  />
                  <span>{t('onlyFavoriteTeamMatches')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setFavoritePickerOpen(true)}
                className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 hover:border-amber-500/60 cursor-pointer"
              >
                {t('changeFavoriteTeam')}
              </button>
              <button
                type="button"
                onClick={() => onSelectFavoriteTeam(null)}
                aria-label={t('clearFavoriteTeam')}
                title={t('clearFavoriteTeam')}
                className="p-1.5 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-zinc-500 hover:text-red-500 hover:border-red-500/50 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* STANDINGS VIEW */}
        {activeTab === 'standings' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#14161E]">
              <span className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 px-1">
                {t('selectLeagueLabel')}:
              </span>
              <div className="relative flex-1 sm:max-w-xs">
                <select
                  aria-label={t('selectLeagueLabel')}
                  value={activeStandingsLeague?.slug || ''}
                  onChange={(e) => setStandingsLeagueSlug(e.target.value)}
                  className="w-full appearance-none pl-3.5 pr-9 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-[#1B1F2B] text-xs sm:text-sm font-semibold text-zinc-900 dark:text-white cursor-pointer focus:outline-none focus:border-red-500"
                >
                  {standingsLeagueOptions.map((lg) => {
                    const teamCount = supabaseStandings[lg.slug]?.length || 0;
                    return (
                      <option
                        key={lg.slug}
                        value={lg.slug}
                        className="bg-white dark:bg-[#181A22] text-zinc-900 dark:text-zinc-100"
                      >
                        {lg.name} {teamCount > 0 ? `(${teamCount} ${t('teams')})` : ''}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown className="w-4 h-4 text-zinc-400 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
              </div>
            </div>

            <div className="rounded-3xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] overflow-hidden shadow-xs dark:shadow-[0_24px_60px_-24px_rgba(0,0,0,0.85)]">
              <div className="px-4 sm:px-6 py-4 border-b border-zinc-100 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-3">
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
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-white/[0.04] text-xs font-semibold text-zinc-700 dark:text-zinc-100 hover:border-red-500/60 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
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
                      className="h-9 rounded-lg bg-zinc-100 dark:bg-white/[0.05] animate-pulse"
                    />
                  ))}
                </div>
              ) : activeStandingsResult.rows.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-300">
                  Bu lig için henüz puan durumu verisi bulunmuyor.
                </div>
              ) : (
                <div className="overflow-x-hidden sm:overflow-x-auto">
                  <table className="w-full table-fixed sm:table-auto text-left border-collapse">
                    <thead>
                      <tr className="border-b border-zinc-100 dark:border-white/[0.06] text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400">
                        <th className="py-2 sm:py-3 pl-2 pr-0.5 sm:px-5 font-semibold w-[26px] sm:w-10">
                          #
                        </th>
                        <th className="py-2 sm:py-3 px-1 sm:px-3 font-semibold w-auto">
                          {t('colTeam')}
                        </th>
                        <th className="py-2 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[21px] sm:w-auto">
                          {t('colPlayed')}
                        </th>
                        <th className="py-2 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[19px] sm:w-auto hidden min-[350px]:table-cell sm:table-cell">
                          {t('colWon')}
                        </th>
                        <th className="py-2 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[19px] sm:w-auto hidden min-[350px]:table-cell sm:table-cell">
                          {t('colDrawn')}
                        </th>
                        <th className="py-2 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[19px] sm:w-auto hidden min-[350px]:table-cell sm:table-cell">
                          {t('colLost')}
                        </th>
                        <th className="py-3 px-2 text-center font-semibold hidden sm:table-cell">
                          {t('colGF')}
                        </th>
                        <th className="py-3 px-2 text-center font-semibold hidden sm:table-cell">
                          {t('colGA')}
                        </th>
                        <th className="py-2 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[26px] sm:w-auto">
                          {t('colGD')}
                        </th>
                        <th className="py-2 sm:py-3 pl-0.5 pr-2 sm:px-5 text-right font-semibold w-[28px] sm:w-auto text-zinc-900 dark:text-red-400">
                          {t('colPts')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.05] text-[11px] sm:text-sm">
                      {activeStandingsResult.rows.map((row) => {
                        const isFavRow = isFavoriteTeamMatchName(row.team, favoriteTeam);
                        return (
                        <tr
                          key={row.team}
                          className={`transition-colors ${
                            isFavRow
                              ? 'bg-amber-500/12 dark:bg-amber-400/12 hover:bg-amber-500/18'
                              : 'hover:bg-zinc-50/80 dark:hover:bg-white/[0.025]'
                          }`}
                        >
                          <td className="py-2 sm:py-2.5 pl-2 pr-0.5 sm:px-5 font-mono font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                            <span
                              className="inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded text-[10px] sm:text-xs"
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
                          <td className="py-2 sm:py-2.5 px-1 sm:px-3 min-w-0">
                            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
                              <TeamLogo
                                src={row.logoUrl}
                                alt={row.team}
                                imgClassName="w-4 h-4 sm:w-5 sm:h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                shieldClassName="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-400 dark:text-zinc-500 shrink-0"
                              />
                              <span
                                className={`truncate sm:max-w-none ${
                                  isFavRow
                                    ? 'font-bold text-amber-800 dark:text-amber-300'
                                    : 'font-medium text-zinc-950 dark:text-white'
                                }`}
                              >
                                {row.team}
                              </span>
                              {isFavRow && (
                                <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
                              )}
                            </div>
                          </td>
                          <td className="py-2 sm:py-2.5 px-0.5 sm:px-2 text-center font-mono text-zinc-700 dark:text-zinc-200 tabular-nums">
                            {row.played}
                          </td>
                          <td className="py-2 sm:py-2.5 px-0.5 sm:px-2 text-center font-mono text-zinc-700 dark:text-zinc-200 tabular-nums hidden min-[350px]:table-cell sm:table-cell">
                            {row.won}
                          </td>
                          <td className="py-2 sm:py-2.5 px-0.5 sm:px-2 text-center font-mono text-zinc-700 dark:text-zinc-200 tabular-nums hidden min-[350px]:table-cell sm:table-cell">
                            {row.drawn}
                          </td>
                          <td className="py-2 sm:py-2.5 px-0.5 sm:px-2 text-center font-mono text-zinc-700 dark:text-zinc-200 tabular-nums hidden min-[350px]:table-cell sm:table-cell">
                            {row.lost}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums hidden sm:table-cell">
                            {row.gf}
                          </td>
                          <td className="py-2.5 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums hidden sm:table-cell">
                            {row.ga}
                          </td>
                          <td className="py-2 sm:py-2.5 px-0.5 sm:px-2 text-center font-mono text-zinc-700 dark:text-zinc-200 tabular-nums">
                            {row.gd}
                          </td>
                          <td className="py-2 sm:py-2.5 pl-0.5 pr-2 sm:px-5 text-right font-mono font-bold text-zinc-950 dark:text-red-400 tabular-nums">
                            {row.points}
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : (
          /* A1 — EDITORIAL MAÇ BİLET KARTLARI */
          <div className="space-y-5">
            {/* LIVE SPOTLIGHT ROW (A1 ambient red-glow editorial cards) */}
            {showLiveSpotlight && (
              <div>
                <div className="mb-2.5 flex items-center gap-2 text-xs sm:text-sm font-bold text-red-600 dark:text-red-400">
                  <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
                  <span>
                    {t('liveNowStrip')} ({visibleLiveMatches.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
                  {visibleLiveMatches.map((m) => (
                    <LiveEditorialCard
                      key={`live-a1-${m.id}`}
                      match={m}
                      hasReminder={reminderIds.has(m.id)}
                      favoriteTeam={favoriteTeam}
                      isStartingSoon={isMatchWithinMinutesOfStarting(m, 30, nowTick)}
                      onToggleReminder={onToggleReminder}
                      onSelectMatch={onSelectMatch}
                    />
                  ))}
                </div>
              </div>
            )}

            {/* A1 FLOATING PILL BAR */}
            <div className="rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#14161E] p-2.5 sm:px-3.5 sm:py-2.5 shadow-xs dark:shadow-[0_14px_36px_-16px_rgba(0,0,0,0.8)] flex flex-col xl:flex-row xl:items-center justify-between gap-2.5">
              {/* Time Pills + League Pills */}
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="tablist"
                  aria-label="Maç zaman filtresi"
                  className="inline-flex items-center gap-1 overflow-x-auto max-w-full no-scrollbar"
                >
                  {(
                    [
                      { id: 'today', label: t('todayTab'), count: filteredTodayPool.length },
                      {
                        id: 'upcoming',
                        label: t('upcomingTab'),
                        count: filteredUpcomingPool.length,
                      },
                      {
                        id: 'finished',
                        label: t('finishedTab'),
                        count: filteredFinishedPool.length,
                      },
                    ] as const
                  ).map((tab) => {
                    const active = effectiveTimeFilter === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setUserTimeFilter(tab.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'border-zinc-950 dark:border-white bg-zinc-950 dark:bg-white text-white dark:text-zinc-950 shadow-xs'
                            : 'border-zinc-200/90 dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.03] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                        }`}
                      >
                        <span>{tab.label}</span>
                        <span
                          className={`font-mono text-[10.5px] font-bold tabular-nums ${
                            active
                              ? 'text-white/75 dark:text-zinc-600'
                              : 'text-zinc-400 dark:text-zinc-500'
                          }`}
                        >
                          {tab.count}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <span
                  aria-hidden="true"
                  className="hidden sm:inline-block w-px h-5 bg-zinc-200 dark:bg-white/[0.08]"
                />

                {/* League Quick Pills + Other Leagues Select */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setLeagueFilter('all')}
                    className={`px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      leagueFilter === 'all'
                        ? 'border-zinc-950 dark:border-white bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                        : 'border-zinc-200/90 dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.03] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                    }`}
                  >
                    {t('allLeagues')}
                  </button>

                  {quickChipLeagues.map((lg) => {
                    const active = leagueFilter === lg.slug;
                    const count = matchCountByLeague.get(lg.slug) || 0;
                    return (
                      <button
                        key={lg.slug}
                        type="button"
                        onClick={() => setLeagueFilter(active ? 'all' : lg.slug)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'border-zinc-950 dark:border-white bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                            : 'border-zinc-200/90 dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.03] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                        }`}
                      >
                        <span>{lg.name}</span>
                        {count > 0 && (
                          <span
                            className={`font-mono text-[10.5px] tabular-nums ${
                              active
                                ? 'text-white/75 dark:text-zinc-600'
                                : 'text-zinc-400 dark:text-zinc-500'
                            }`}
                          >
                            {count}
                          </span>
                        )}
                      </button>
                    );
                  })}

                  {secondaryLeagues.length > 0 && (
                    <div className="relative inline-flex items-center">
                      <select
                        aria-label={t('otherLeagues')}
                        value={isSecondaryLeagueActive ? leagueFilter : ''}
                        onChange={(e) => setLeagueFilter(e.target.value || 'all')}
                        className={`appearance-none pl-3 pr-7 py-1.5 rounded-full border text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-red-500/60 max-w-[200px] sm:max-w-[240px] truncate ${
                          isSecondaryLeagueActive
                            ? 'border-zinc-950 dark:border-white bg-zinc-950 dark:bg-white text-white dark:text-zinc-950'
                            : 'border-zinc-200/90 dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.03] text-zinc-600 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/20'
                        }`}
                      >
                        <option
                          value=""
                          className="bg-white dark:bg-[#181A22] text-zinc-900 dark:text-zinc-100"
                        >
                          {t('otherLeagues')} ({secondaryLeagues.length})
                        </option>
                        {secondaryLeagues.map((lg) => {
                          const count = matchCountByLeague.get(lg.slug) || 0;
                          return (
                            <option
                              key={lg.slug}
                              value={lg.slug}
                              className="bg-white dark:bg-[#181A22] text-zinc-900 dark:text-zinc-100"
                            >
                              {lg.name} {count > 0 ? `(${count})` : ''}
                            </option>
                          );
                        })}
                      </select>
                      <ChevronDown
                        className={`w-3.5 h-3.5 pointer-events-none absolute right-2.5 ${
                          isSecondaryLeagueActive
                            ? 'text-white dark:text-zinc-950'
                            : 'text-zinc-400 dark:text-zinc-400'
                        }`}
                      />
                    </div>
                  )}
                </div>
              </div>

              {/* Search Input */}
              <div className="relative w-full xl:w-64 shrink-0">
                <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('searchMatchPlaceholder')}
                  aria-label={t('searchMatchPlaceholder')}
                  className="w-full pl-8.5 pr-8 py-1.5 rounded-xl border border-zinc-200/80 dark:border-white/[0.07] bg-zinc-50 dark:bg-[#0D0F15] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-red-500/60 transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('clearFilters')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {effectiveTimeFilter === 'finished' && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-[11.5px] text-zinc-500 dark:text-zinc-400">
                <span>
                  {lang === 'en'
                    ? `Showing last 7 days (${finishedLastWeekMatches.length} matches)`
                    : `Son 7 günde tamamlanan karşılaşmalar (${finishedLastWeekMatches.length} maç)`}
                </span>
                {totalSeasonFinishedCount > finishedLastWeekMatches.length && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenKtffPage(leagueFilter === 'all' ? 'aksa-super-lig-163' : leagueFilter)
                    }
                    className="inline-flex items-center gap-1 font-semibold text-red-600 dark:text-red-400 hover:underline cursor-pointer"
                  >
                    <span>
                      {lang === 'en'
                        ? `View full season archive (${totalSeasonFinishedCount})`
                        : `Tüm sezon geçmişini gör (${totalSeasonFinishedCount})`}
                    </span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            )}

            {/* CONTENT STATES */}
            {error && !liveData ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#13161F] p-8 text-center text-sm text-zinc-600 dark:text-zinc-300">
                <p>{error}</p>
                <button
                  type="button"
                  onClick={onRefresh}
                  className="mt-3 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-500 cursor-pointer"
                >
                  {t('retry')}
                </button>
              </div>
            ) : loading && !hasAnyVisibleContent ? (
              <div
                aria-label={t('loadingScores')}
                className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5"
              >
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className="h-28 rounded-2xl border border-zinc-200 dark:border-white/[0.07] bg-white dark:bg-[#13161F] p-4 animate-pulse"
                  />
                ))}
              </div>
            ) : onlyReminders && !hasAnyVisibleContent ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#13161F] px-6 py-10 text-center max-w-xl mx-auto">
                <div className="w-11 h-11 rounded-2xl bg-red-500/10 border border-red-500/25 flex items-center justify-center text-red-600 dark:text-red-400 mx-auto">
                  <Bell className="w-5 h-5" />
                </div>
                <h3 className="mt-4 font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white">
                  {totalReminderCount === 0
                    ? 'Henüz aktif maç hatırlatıcınız bulunmuyor'
                    : 'Seçili filtrede hatırlatıcısı aktif maç bulunamadı'}
                </h3>
                <p className="mt-1.5 text-xs sm:text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
                  {totalReminderCount === 0
                    ? 'Maç kartlarının sağ üst köşesindeki "Hatırlat" butonuna dokunarak maç başlamadan 30 dk önce ve gol olduğunda bildirim alabilirsiniz.'
                    : 'Diğer liglerdeki hatırlatıcılarınızı görmek veya yeni maç eklemek için filtreleri temizleyebilirsiniz.'}
                </p>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-500 transition-colors cursor-pointer"
                >
                  <span>{t('clearFilters')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : !hasAnyVisibleContent ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#13161F] px-6 py-10 text-center max-w-xl mx-auto">
                <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                  {normalizedSearch ? t('noSearchResults') : t('noMatchesListed')}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {normalizedSearch || leagueFilter !== 'all' || effectiveTimeFilter === 'today'
                    ? 'Farklı bir sekme veya lig seçebilir ya da aramayı temizleyebilirsiniz.'
                    : t('noMatchesSubtext')}
                </p>
                {(normalizedSearch || leagueFilter !== 'all' || effectiveTimeFilter === 'today') && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-white/[0.04] text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-red-500/60 cursor-pointer"
                  >
                    <span>{t('clearFilters')}</span>
                  </button>
                )}
              </div>
            ) : (
              /* A1 LEAGUE-GROUPED EDITORIAL TICKET CARD GRIDS */
              <div className="space-y-6">
                {groupedLeagues.map((group, idx) => {
                  const expanded = isLeagueExpanded(group.slug, idx);
                  return (
                    <div key={group.slug} className="space-y-3">
                      <button
                        type="button"
                        aria-expanded={expanded}
                        onClick={() => toggleLeagueAccordion(group.slug, expanded)}
                        className="w-full flex items-center justify-between gap-3 px-3 py-2 rounded-xl border border-zinc-200/80 dark:border-white/[0.07] bg-zinc-50/90 dark:bg-[#14161E] hover:border-zinc-300 dark:hover:border-white/[0.16] text-left group cursor-pointer transition-colors"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {expanded ? (
                            <ChevronDown className="w-4 h-4 text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-white transition-colors shrink-0" />
                          ) : (
                            <ChevronRight className="w-4 h-4 text-zinc-500 dark:text-zinc-400 group-hover:text-zinc-900 dark:group-hover:text-white transition-colors shrink-0" />
                          )}
                          <h3 className="font-display text-sm sm:text-base font-bold tracking-tight text-zinc-950 dark:text-white truncate">
                            {group.name}
                          </h3>
                          <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                            · {group.matches.length} maç
                          </span>
                        </div>
                        <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 group-hover:text-zinc-700 dark:group-hover:text-zinc-300 whitespace-nowrap shrink-0">
                          {expanded ? 'Kapat' : t('tapToExpandLeague')}
                        </span>
                      </button>

                      {expanded && (
                        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                          {group.matches.map((m) => (
                            <EditorialTicketCard
                              key={`${group.slug}-${m.id}`}
                              match={m}
                              hasReminder={reminderIds.has(m.id)}
                              favoriteTeam={favoriteTeam}
                              isStartingSoon={isMatchWithinMinutesOfStarting(m, 30, nowTick)}
                              onToggleReminder={onToggleReminder}
                              onSelectMatch={onSelectMatch}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {onSelectFavoriteTeam && (
        <FavoriteTeamPickerModal
          open={favoritePickerOpen}
          favoriteTeam={favoriteTeam}
          teams={availableFavoriteTeams}
          onSelectTeam={onSelectFavoriteTeam}
          onClose={() => setFavoritePickerOpen(false)}
        />
      )}
    </section>
  );
};

/* ============================================================================
 * A1 Live Editorial Spotlight Card (Red/Amber Ambient Glow)
 * ==========================================================================*/
const LiveEditorialCard: React.FC<{
  match: KtffMatchItem;
  hasReminder: boolean;
  favoriteTeam?: string | null;
  isStartingSoon?: boolean;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onSelectMatch: (match: KtffMatchItem) => void;
}> = ({
  match,
  hasReminder,
  favoriteTeam = null,
  isStartingSoon = false,
  onToggleReminder,
  onSelectMatch,
}) => {
  const { t } = useLanguage();
  const isHalfTime = Boolean(match.isHalfTime);
  const isHomeFavorite = isFavoriteTeamMatchName(match.homeTeam, favoriteTeam);
  const isAwayFavorite = isFavoriteTeamMatchName(match.awayTeam, favoriteTeam);
  const isFavoriteMatch = isHomeFavorite || isAwayFavorite;
  const allEvents = (match.events || []).filter((e) => e.type !== 'status');
  const goals = allEvents.filter((e) => e.type === 'goal');
  const reds = allEvents.filter(
    (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
  );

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
      className={`rounded-2xl border p-4 transition-all cursor-pointer ${
        isHalfTime
          ? 'border-amber-500/45 bg-amber-50/75 dark:bg-[#19150E] dark:shadow-[0_0_26px_-10px_rgba(245,158,11,0.4)] hover:border-amber-500'
          : isFavoriteMatch
            ? 'border-amber-500/65 bg-white dark:bg-[#171217] dark:shadow-[0_0_28px_-10px_rgba(245,158,11,0.45)] hover:border-amber-500'
            : 'border-red-500/45 bg-white dark:bg-[#171217] dark:shadow-[0_0_28px_-10px_rgba(220,38,38,0.45)] hover:border-red-500'
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`font-mono font-bold tabular-nums shrink-0 ${
              isHalfTime
                ? 'text-amber-700 dark:text-amber-400'
                : 'text-red-600 dark:text-red-400'
            }`}
          >
            {isHalfTime ? t('halfTimeShort') : match.minute || t('liveBadge')}
          </span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-600">
            ·
          </span>
          <span className="truncate font-medium text-zinc-500 dark:text-zinc-400">
            {match.leagueName || 'KTFF'}
          </span>
        </div>

        {!isReminderDisabledLeague(match.leagueSlug, match.leagueName) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleReminder(match, 30);
            }}
            className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[10.5px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              hasReminder
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold'
                : 'border-red-500/30 bg-red-500/[0.06] text-red-600 dark:text-red-400 hover:bg-red-500/15'
            }`}
          >
            {hasReminder ? (
              <>
                <BellRing
                  className={`w-3 h-3 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                />
                <span>{t('remindingShort')}</span>
              </>
            ) : (
              <>
                <Bell className={`w-3 h-3 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`} />
                <span>{t('remind')}</span>
              </>
            )}
          </button>
        )}
      </div>

      <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        <div className="flex items-center justify-end gap-2.5 min-w-0">
          <span className="text-xs sm:text-[13.5px] font-bold text-zinc-950 dark:text-white text-right leading-snug line-clamp-2">
            {match.homeTeam}
          </span>
          <TeamLogo
            src={match.homeLogo}
            alt={match.homeTeam}
            imgClassName="w-7 h-7 rounded-full object-contain bg-white border border-zinc-200/80 dark:border-transparent p-0.5 shrink-0"
            shieldClassName="w-5 h-5 text-zinc-400 dark:text-zinc-500 shrink-0"
          />
        </div>

        <div className="px-2.5 text-center">
          <span
            className={`font-mono text-lg sm:text-xl font-extrabold tabular-nums tracking-tight whitespace-nowrap ${
              isHalfTime
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-red-600 dark:text-white'
            }`}
          >
            {`${match.homeScore} - ${match.awayScore}`}
          </span>
        </div>

        <div className="flex items-center justify-start gap-2.5 min-w-0">
          <TeamLogo
            src={match.awayLogo}
            alt={match.awayTeam}
            imgClassName="w-7 h-7 rounded-full object-contain bg-white border border-zinc-200/80 dark:border-transparent p-0.5 shrink-0"
            shieldClassName="w-5 h-5 text-zinc-400 dark:text-zinc-500 shrink-0"
          />
          <span className="text-xs sm:text-[13.5px] font-bold text-zinc-950 dark:text-white text-left leading-snug line-clamp-2">
            {match.awayTeam}
          </span>
        </div>
      </div>

      {(goals.length > 0 || reds.length > 0) && (
        <div className="mt-2.5 pt-2 border-t border-zinc-200/60 dark:border-white/[0.06] flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-zinc-600 dark:text-zinc-300">
          {goals.slice(0, 4).map((g, idx) => (
            <span key={`lg-${idx}-${g.minute}`} className="inline-flex items-center gap-1">
              <SoccerBallIcon className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                {g.minute || ''}
              </span>
              <span className="truncate max-w-[120px]">
                {formatCompactPlayerName(g.player || 'Gol', true)}
                {getGoalTag(g.detail)}
              </span>
            </span>
          ))}
          {reds.map((r, idx) => (
            <span
              key={`lr-${idx}-${r.minute}`}
              className="inline-flex items-center gap-1 text-red-700 dark:text-red-300 font-semibold"
            >
              <span className="w-1.5 h-2.5 rounded-[1px] bg-red-500 inline-block shrink-0" />
              <span>
                {r.minute ? `${r.minute} ` : ''}
                {formatCompactPlayerName(r.player || 'Kırmızı', true)}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
};

/* ============================================================================
 * A1 Editorial Match Ticket Card (Clean Crest-Score-Crest + Top-Right Hatırlat)
 * ==========================================================================*/
const EditorialTicketCard: React.FC<{
  match: KtffMatchItem;
  hasReminder: boolean;
  favoriteTeam?: string | null;
  isStartingSoon?: boolean;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onSelectMatch: (match: KtffMatchItem) => void;
}> = ({
  match,
  hasReminder,
  favoriteTeam = null,
  isStartingSoon = false,
  onToggleReminder,
  onSelectMatch,
}) => {
  const { t } = useLanguage();
  const shortDate =
    match.shortDate || (match.dateLabel ? match.dateLabel.split(',')[0].trim() : '');
  const isFinished = match.isPlayed && !match.isLive && !match.isHalfTime;
  const isHomeFavorite = isFavoriteTeamMatchName(match.homeTeam, favoriteTeam);
  const isAwayFavorite = isFavoriteTeamMatchName(match.awayTeam, favoriteTeam);
  const isFavoriteMatch = isHomeFavorite || isAwayFavorite;
  const allEvents = (match.events || []).filter((e) => e.type !== 'status');
  const goals = allEvents.filter((e) => e.type === 'goal');
  const reds = allEvents.filter(
    (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
  );
  const yellows = allEvents.filter((e) => e.type === 'yellow-card');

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
      className={`rounded-2xl border p-3.5 sm:p-4 transition-all cursor-pointer group flex flex-col justify-between gap-2.5 shadow-xs dark:shadow-[0_10px_24px_-16px_rgba(0,0,0,0.85)] ${
        isFavoriteMatch
          ? 'border-amber-500/65 bg-amber-50/40 dark:bg-[#191712] hover:border-amber-500'
          : 'border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] hover:border-red-500/45 dark:hover:border-red-500/45'
      }`}
    >
      {/* Top quiet meta + delicate top-right Hatırlat pill */}
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500 tabular-nums">
          {isFavoriteMatch && (
            <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />
          )}
          <span>{isFinished ? `${t('fullTimeShort')} · ${shortDate}` : shortDate || '—'}</span>
        </span>

        {!match.isPlayed && !isReminderDisabledLeague(match.leagueSlug, match.leagueName) ? (
          <button
            type="button"
            title={isStartingSoon ? 'Karşılaşmanın başlamasına 30 dakikadan az kaldı' : undefined}
            onClick={(e) => {
              e.stopPropagation();
              onToggleReminder(match, 30);
            }}
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-medium active:scale-95 transition-all duration-150 touch-manipulation select-none whitespace-nowrap shrink-0 cursor-pointer ${
              hasReminder
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-500/20'
                : 'border-red-500/25 bg-red-500/[0.05] text-red-600/90 dark:text-red-400/90 hover:bg-red-500/15 hover:border-red-500/45'
            }`}
          >
            {hasReminder ? (
              <>
                <BellRing
                  className={`w-2.5 h-2.5 shrink-0 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                />
                <span>{t('remindingShort')}</span>
              </>
            ) : (
              <>
                <Bell
                  className={`w-2.5 h-2.5 shrink-0 ${isStartingSoon ? 'animate-reminder-pulse' : ''}`}
                />
                <span>{t('remind')}</span>
              </>
            )}
          </button>
        ) : match.halfTimeScore ? (
          <span className="font-mono text-[10.5px] font-medium text-zinc-400 dark:text-zinc-500 tabular-nums">
            İY {match.halfTimeScore}
          </span>
        ) : null}
      </div>

      {/* Center Matchup: Home Crest + Name | Unboxed Large Time/Score | Name + Away Crest */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5">
        <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
          <TeamLogo
            src={match.homeLogo}
            alt={match.homeTeam}
            imgClassName="w-8 h-8 rounded-full object-contain bg-white border border-zinc-200/80 dark:border-transparent p-0.5 shrink-0"
            shieldClassName="w-6 h-6 text-zinc-400 dark:text-zinc-500 shrink-0"
          />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-red-600 dark:group-hover:text-white transition-colors leading-tight line-clamp-2 break-words">
            {match.homeTeam}
          </span>
        </div>

        <div className="px-1.5 flex flex-col items-center justify-center">
          <span className="font-mono text-lg sm:text-xl font-extrabold text-zinc-950 dark:text-white tabular-nums tracking-tight whitespace-nowrap">
            {isFinished || match.isPlayed
              ? `${match.homeScore} - ${match.awayScore}`
              : match.time}
          </span>
        </div>

        <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
          <TeamLogo
            src={match.awayLogo}
            alt={match.awayTeam}
            imgClassName="w-8 h-8 rounded-full object-contain bg-white border border-zinc-200/80 dark:border-transparent p-0.5 shrink-0"
            shieldClassName="w-6 h-6 text-zinc-400 dark:text-zinc-500 shrink-0"
          />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 group-hover:text-red-600 dark:group-hover:text-white transition-colors leading-tight line-clamp-2 break-words">
            {match.awayTeam}
          </span>
        </div>
      </div>

      {/* Inline Scorer & Card Summary (rendered only when events exist) */}
      {(goals.length > 0 || reds.length > 0 || yellows.length > 0) && (
        <div className="pt-2 border-t border-zinc-100 dark:border-white/[0.06] flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[10.5px] text-zinc-500 dark:text-zinc-400">
          {goals.slice(0, 3).map((g, idx) => (
            <span key={`eg-${idx}-${g.minute}`} className="inline-flex items-center gap-1">
              <SoccerBallIcon className="w-2.5 h-2.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
              {g.minute && (
                <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400 tabular-nums">
                  {g.minute}
                </span>
              )}
              <span className="truncate max-w-[95px]">
                {formatCompactPlayerName(g.player || 'Gol', true)}
                {getGoalTag(g.detail)}
              </span>
            </span>
          ))}
          {goals.length > 3 && (
            <span className="font-mono text-[10px] text-zinc-400">+{goals.length - 3} gol</span>
          )}
          {reds.map((r, idx) => (
            <span
              key={`er-${idx}-${r.minute}`}
              className="inline-flex items-center gap-1 text-red-600 dark:text-red-300 font-semibold"
            >
              <span className="w-1.5 h-2.5 rounded-[1px] bg-red-500 inline-block shrink-0" />
              <span>
                {r.minute ? `${r.minute} ` : ''}
                {formatCompactPlayerName(r.player || 'Kırmızı', true)}
              </span>
            </span>
          ))}
          {yellows.length > 0 && (
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-yellow-300 font-semibold">
              <span className="w-1.5 h-2.5 rounded-[1px] bg-yellow-400 inline-block shrink-0" />
              <span>{yellows.length}</span>
            </span>
          )}
        </div>
      )}
    </div>
  );
};
