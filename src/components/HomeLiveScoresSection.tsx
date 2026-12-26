import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  BellRing,
  Check,
  ChevronRight,
  Clock,
  CloudSun,
  Download,
  ExternalLink,
  LayoutGrid,
  ListOrdered,
  MapPin,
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
  getCupMatchDisplayMeta,
  getCyprusDateKey,
  getMatchSortTimestamp,
  isExtraTimeGoalMinute,
  isShootoutEvent,
  isUnknownMatchTime,
} from '../data/supabaseMatches';
import {
  isMatchWithinMinutesOfStarting,
  isReminderDisabledLeague,
} from '../utils/matchReminders';
import {
  isFavoriteTeamMatchName,
  type FavoriteTeamOption,
} from '../utils/favoriteTeam';
import {
  loadUpcomingMatchesWeather,
  type MatchWeatherSummary,
} from '../utils/matchWeather';
import { resolveMatchVenueInfo, type ResolvedKtffVenue } from '../utils/ktffVenues';
import { FavoriteTeamPickerModal } from './FavoriteTeamPickerModal';
import { MatchScoreCardModal } from './MatchScoreCardModal';
import type { SelectedTeamStatsTarget } from './TeamSeasonStatsModal';
import { TeamLogo } from './TeamLogo';
import { SoccerBallIcon } from './SoccerBallIcon';
import { LeagueLogoBadge, LeagueSelectDropdown } from './LeagueSelectDropdown';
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
  onSelectTeamStats?: (target: SelectedTeamStatsTarget) => void;
  onOpenKtffPage: (leagueSlug?: string) => void;
  onOpenTeamCompare?: () => void;
}

type HomeScoresTab = 'leagues' | 'standings';
type TimeFilter = 'today' | 'upcoming' | 'finished';

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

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

const TR_GROUP_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const TR_GROUP_WEEKDAYS = [
  'Pazar',
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
];

const EN_GROUP_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
];

const EN_GROUP_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const TR_SHORT_WEEKDAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const EN_SHORT_WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface MatchDateGroup {
  key: string;
  label: string;
  dayDisplay: string;
  subtitleDisplay: string;
  matches: KtffMatchItem[];
  hasLive: boolean;
  liveCount: number;
  sortKey: string;
}

function buildDateGroupMeta(
  dateKey: string,
  todayKey: string,
  tomorrowKey: string,
  yesterdayKey: string,
  lang: 'tr' | 'en'
): { label: string; dayDisplay: string; subtitleDisplay: string } {
  const parts = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!parts) {
    return { label: dateKey, dayDisplay: '?', subtitleDisplay: dateKey };
  }

  const year = Number.parseInt(parts[1], 10);
  const monthIdx = Number.parseInt(parts[2], 10) - 1;
  const day = Number.parseInt(parts[3], 10);
  const utcDate = new Date(Date.UTC(year, monthIdx, day));
  const weekdayIdx = utcDate.getUTCDay();

  const fullMonth = (lang === 'en' ? EN_GROUP_MONTHS : TR_GROUP_MONTHS)[monthIdx] || '';
  const fullWeekday = (lang === 'en' ? EN_GROUP_WEEKDAYS : TR_GROUP_WEEKDAYS)[weekdayIdx] || '';
  const shortWeekday = (lang === 'en' ? EN_SHORT_WEEKDAYS : TR_SHORT_WEEKDAYS)[weekdayIdx] || '';

  const fullText =
    lang === 'en'
      ? `${fullWeekday}, ${day} ${fullMonth} ${year}`
      : `${day} ${fullMonth} ${year}, ${fullWeekday}`;

  if (dateKey === todayKey) {
    return {
      label: `${lang === 'en' ? 'Today' : 'Bugün'} · ${fullText}`,
      dayDisplay: String(day),
      subtitleDisplay: `${lang === 'en' ? 'Today' : 'Bugün'} · ${shortWeekday}`,
    };
  }
  if (dateKey === tomorrowKey) {
    return {
      label: `${lang === 'en' ? 'Tomorrow' : 'Yarın'} · ${fullText}`,
      dayDisplay: String(day),
      subtitleDisplay: `${lang === 'en' ? 'Tomorrow' : 'Yarın'} · ${shortWeekday}`,
    };
  }
  if (dateKey === yesterdayKey) {
    return {
      label: `${lang === 'en' ? 'Yesterday' : 'Dün'} · ${fullText}`,
      dayDisplay: String(day),
      subtitleDisplay: `${lang === 'en' ? 'Yesterday' : 'Dün'} · ${shortWeekday}`,
    };
  }
  return {
    label: fullText,
    dayDisplay: String(day),
    subtitleDisplay: `${fullMonth} · ${shortWeekday}`,
  };
}

export const HomeLiveScoresSection: React.FC<HomeLiveScoresSectionProps> = React.memo(({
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
  onSelectTeamStats,
  onOpenKtffPage,
  onOpenTeamCompare,
}) => {
  const { lang, t } = useLanguage();
  const [activeTab, setActiveTab] = useState<HomeScoresTab>('leagues');
  const [userTimeFilter, setUserTimeFilter] = useState<TimeFilter | null>(null);
  const [userLeagueFilter, setUserLeagueFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [standingsLeagueSlug, setStandingsLeagueSlug] = useState<string>('aksa-super-lig-163');
  const [onlyReminders, setOnlyReminders] = useState(false);
  const [onlyFavoriteTeam, setOnlyFavoriteTeam] = useState(false);
  const [favoritePickerOpen, setFavoritePickerOpen] = useState(false);
  const [scoreCardMatch, setScoreCardMatch] = useState<KtffMatchItem | null>(null);
  const [weatherByMatchId, setWeatherByMatchId] = useState<Record<string, MatchWeatherSummary>>({});
  const [selectedDateKey, setSelectedDateKey] = useState<string | null>(null);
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

  useEffect(() => {
    setSelectedDateKey(null);
  }, [userTimeFilter, userLeagueFilter, onlyReminders, onlyFavoriteTeam, activeTab]);

  const liveMatches = useMemo(
    () => dedupeMatches(liveData?.liveMatches || []),
    [liveData?.liveMatches]
  );

  const upcomingMatches = useMemo(
    () => dedupeMatches(liveData?.todayMatches || []),
    [liveData?.todayMatches]
  );

  useEffect(() => {
    if (upcomingMatches.length === 0) return;
    let cancelled = false;
    void loadUpcomingMatchesWeather(upcomingMatches).then((data) => {
      if (!cancelled) {
        setWeatherByMatchId(data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [upcomingMatches]);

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
    const list = Array.from(map.values()).filter(
      (lg) =>
        homeMatchesPool.some((m) => m.leagueSlug === lg.slug) ||
        PRIMARY_HOME_LEAGUE_SLUGS.has(lg.slug)
    );
    const originalIdx = new Map(list.map((lg, i) => [lg.slug, i]));
    list.sort(
      (a, b) =>
        getLeagueOrderRank(a.slug, originalIdx.get(a.slug) ?? 999) -
        getLeagueOrderRank(b.slug, originalIdx.get(b.slug) ?? 999)
    );
    return list;
  }, [supabaseLeagues, homeMatchesPool]);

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
    const list = Array.from(map.values()).filter((lg) => {
      const official = supabaseStandings[lg.slug];
      if (official && official.length > 0) return true;
      return (
        homeMatchesPool.some((m) => m.leagueSlug === lg.slug) ||
        allKnownResults.some((m) => m.leagueSlug === lg.slug)
      );
    });
    const originalIdx = new Map(list.map((lg, i) => [lg.slug, i]));
    list.sort(
      (a, b) =>
        getLeagueOrderRank(a.slug, originalIdx.get(a.slug) ?? 999) -
        getLeagueOrderRank(b.slug, originalIdx.get(b.slug) ?? 999)
    );
    return list;
  }, [supabaseLeagues, supabaseStandings, homeMatchesPool, liveData?.recentResults]);

  const baseTimePool = useMemo(() => {
    const pool =
      effectiveTimeFilter === 'today'
        ? todayMatchesPool
        : effectiveTimeFilter === 'upcoming'
          ? upcomingMatches
          : finishedLastWeekMatches;
    if (effectiveTimeFilter !== 'finished' && liveMatches.length > 0) {
      return dedupeMatches([...liveMatches, ...pool]);
    }
    return pool;
  }, [effectiveTimeFilter, todayMatchesPool, upcomingMatches, finishedLastWeekMatches, liveMatches]);

  const allVenuePool = useMemo(
    () =>
      dedupeMatches([
        ...(liveData?.liveMatches || []),
        ...(liveData?.todayMatches || []),
        ...(liveData?.recentResults || []),
      ]),
    [liveData]
  );

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase('tr-TR');

  const defaultLeagueSlug = 'all';

  const leagueFilter = useMemo(() => {
    if (userLeagueFilter !== null) {
      if (userLeagueFilter === 'all' || allLeagueOptions.some((lg) => lg.slug === userLeagueFilter)) {
        return userLeagueFilter;
      }
      return defaultLeagueSlug;
    }
    return defaultLeagueSlug;
  }, [userLeagueFilter, allLeagueOptions]);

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
  }, [
    activeStandingsLeague,
    supabaseStandings,
    liveMatches,
    upcomingMatches,
    liveData?.recentResults,
  ]);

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

  const leagueShortNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const lg of allLeagueOptions) {
      map.set(lg.slug, lg.shortName || lg.name);
    }
    return map;
  }, [allLeagueOptions]);

  const leagueMatchCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of baseTimePool) {
      if (!m.leagueSlug) continue;
      counts.set(m.leagueSlug, (counts.get(m.leagueSlug) || 0) + 1);
    }
    return counts;
  }, [baseTimePool]);

  const leagueDropdownOptions = useMemo(() => {
    const source = activeTab === 'standings' ? standingsLeagueOptions : allLeagueOptions;
    return source.map((lg) => ({
      slug: lg.slug,
      name: lg.name,
      count: activeTab === 'leagues' ? leagueMatchCounts.get(lg.slug) || 0 : undefined,
    }));
  }, [activeTab, standingsLeagueOptions, allLeagueOptions, leagueMatchCounts]);

  const displayMatches = useMemo(() => {
    const filtered = baseTimePool.filter((m) => {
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

    // Pin live matches first, then favorite matches, then chronological/recency order
    return [...filtered].sort((a, b) => {
      if (Boolean(a.isLive) !== Boolean(b.isLive)) return a.isLive ? -1 : 1;
      const aFav =
        Boolean(favoriteTeam) &&
        (isFavoriteTeamMatchName(a.homeTeam, favoriteTeam) ||
          isFavoriteTeamMatchName(a.awayTeam, favoriteTeam));
      const bFav =
        Boolean(favoriteTeam) &&
        (isFavoriteTeamMatchName(b.homeTeam, favoriteTeam) ||
          isFavoriteTeamMatchName(b.awayTeam, favoriteTeam));
      if (aFav !== bFav) return aFav ? -1 : 1;

      if (effectiveTimeFilter === 'finished') {
        return getMatchSortTimestamp(b) - getMatchSortTimestamp(a);
      }
      return getMatchSortTimestamp(a) - getMatchSortTimestamp(b);
    });
  }, [
    baseTimePool,
    leagueFilter,
    onlyReminders,
    reminderIds,
    onlyFavoriteTeam,
    favoriteTeam,
    normalizedSearch,
    effectiveTimeFilter,
  ]);

  const visibleLiveCount = useMemo(
    () => displayMatches.filter((m) => m.isLive).length,
    [displayMatches]
  );

  const matchDateGroups = useMemo<MatchDateGroup[]>(() => {
    if (displayMatches.length === 0) return [];

    const todayKey = getCyprusDateKey(new Date(nowTick));
    const tomorrowKey = getCyprusDateKey(new Date(nowTick + 24 * 60 * 60 * 1000));
    const yesterdayKey = getCyprusDateKey(new Date(nowTick - 24 * 60 * 60 * 1000));

    const groupsMap = new Map<
      string,
      {
        label: string;
        dayDisplay: string;
        subtitleDisplay: string;
        matches: KtffMatchItem[];
        hasLive: boolean;
        liveCount: number;
        sortKey: string;
      }
    >();

    for (const m of displayMatches) {
      const ts = getMatchSortTimestamp(m);
      const isValidDate = ts > 0;
      const dateKey = isValidDate
        ? getCyprusDateKey(new Date(ts))
        : `undated-${m.dateLabel || m.shortDate || 'tbd'}`;

      let existing = groupsMap.get(dateKey);
      if (!existing) {
        const meta = isValidDate
          ? buildDateGroupMeta(dateKey, todayKey, tomorrowKey, yesterdayKey, lang)
          : {
              label: m.dateLabel || m.shortDate || (lang === 'en' ? 'Date TBD' : 'Tarihi Belirlenecek'),
              dayDisplay: '?',
              subtitleDisplay:
                m.dateLabel || m.shortDate || (lang === 'en' ? 'Date TBD' : 'Tarihi Belirlenecek'),
            };
        existing = {
          label: meta.label,
          dayDisplay: meta.dayDisplay,
          subtitleDisplay: meta.subtitleDisplay,
          matches: [],
          hasLive: false,
          liveCount: 0,
          sortKey: isValidDate ? dateKey : '9999-99-99',
        };
        groupsMap.set(dateKey, existing);
      }

      existing.matches.push(m);
      if (m.isLive) {
        existing.hasLive = true;
        existing.liveCount += 1;
      }
    }

    const groups: MatchDateGroup[] = [];
    for (const [key, val] of groupsMap.entries()) {
      const sortedMatches = [...val.matches].sort((a, b) => {
        if (Boolean(a.isLive) !== Boolean(b.isLive)) return a.isLive ? -1 : 1;
        const aFav =
          Boolean(favoriteTeam) &&
          (isFavoriteTeamMatchName(a.homeTeam, favoriteTeam) ||
            isFavoriteTeamMatchName(a.awayTeam, favoriteTeam));
        const bFav =
          Boolean(favoriteTeam) &&
          (isFavoriteTeamMatchName(b.homeTeam, favoriteTeam) ||
            isFavoriteTeamMatchName(b.awayTeam, favoriteTeam));
        if (aFav !== bFav) return aFav ? -1 : 1;

        const diff = getMatchSortTimestamp(a) - getMatchSortTimestamp(b);
        if (diff !== 0) return diff;
        return (a.leagueName || '').localeCompare(b.leagueName || '', 'tr');
      });

      groups.push({
        key,
        label: val.label,
        dayDisplay: val.dayDisplay,
        subtitleDisplay: val.subtitleDisplay,
        matches: sortedMatches,
        hasLive: val.hasLive,
        liveCount: val.liveCount,
        sortKey: val.sortKey,
      });
    }

    groups.sort((a, b) => {
      if (a.hasLive !== b.hasLive) return a.hasLive ? -1 : 1;
      const aUndated = a.sortKey === '9999-99-99';
      const bUndated = b.sortKey === '9999-99-99';
      if (aUndated !== bUndated) return aUndated ? 1 : -1;

      if (effectiveTimeFilter === 'finished') {
        return b.sortKey.localeCompare(a.sortKey);
      }
      return a.sortKey.localeCompare(b.sortKey);
    });

    return groups;
  }, [displayMatches, nowTick, lang, favoriteTeam, effectiveTimeFilter]);

  const showAllFilteredDates =
    Boolean(normalizedSearch) || onlyReminders || onlyFavoriteTeam;

  const activeDateGroup = useMemo(() => {
    if (matchDateGroups.length === 0) return null;
    if (selectedDateKey) {
      const found = matchDateGroups.find((g) => g.key === selectedDateKey);
      if (found) return found;
    }
    return matchDateGroups[0];
  }, [matchDateGroups, selectedDateKey]);

  const totalReminderCount = reminderIds.size;
  const hasStartingSoonReminder = upcomingMatches.some(
    (m) => reminderIds.has(m.id) && isMatchWithinMinutesOfStarting(m, 30, nowTick)
  );

  const resetAllFilters = () => {
    setOnlyReminders(false);
    setOnlyFavoriteTeam(false);
    setUserLeagueFilter('all');
    setSearchQuery('');
    setUserTimeFilter(upcomingMatches.length > 0 ? 'upcoming' : 'finished');
  };

  const handleLeagueDropdownChange = (nextValue: string) => {
    if (activeTab === 'standings') {
      setStandingsLeagueSlug(nextValue);
      setUserLeagueFilter(nextValue);
      return;
    }
    setUserLeagueFilter(nextValue);
    if (nextValue !== 'all' && standingsLeagueOptions.some((lg) => lg.slug === nextValue)) {
      setStandingsLeagueSlug(nextValue);
    }
  };

  return (
    <section
      id="canli-skorlar"
      className="perf-offscreen-scores"
    >
      <div className="site-container">
        {/* SINGLE UNIFIED PANEL */}
        <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
          {/* Primary Header / Category Bar */}
          <div className="-mx-4 sm:-mx-5 -mt-4 sm:-mt-5 px-4 sm:px-5 py-4 mb-4 rounded-t-[11px] bg-[var(--bg-category-bar)] border-b border-[var(--border-subtle)] flex flex-col xl:flex-row xl:items-center justify-between gap-3 xl:gap-2.5">
            {/* Title + Live Indicator */}
            <div className="flex items-center justify-between gap-2.5 sm:gap-3 min-w-0 shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1 sm:flex-none">
                <h2 className="inline-flex items-center justify-center sm:justify-start gap-2 px-3.5 xl:px-3 py-2 rounded-[9px] bg-[var(--accent)] text-[#090B10] font-display text-[1rem] sm:text-[1.05rem] xl:text-[0.95rem] font-extrabold uppercase tracking-[0.04em] shadow-xs min-w-0 flex-1 sm:flex-none max-w-full">
                  <Trophy className="w-4 h-4 shrink-0" />
                  <span className="truncate">
                    {t('liveScoreCenter').toLocaleUpperCase(lang === 'en' ? 'en-US' : 'tr-TR')}
                  </span>
                </h2>
                {visibleLiveCount > 0 && activeTab === 'leagues' && (
                  <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/35 text-[11px] font-mono font-bold text-red-600 dark:text-red-400 shrink-0">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    <span>
                      {visibleLiveCount} {t('liveBadge')}
                    </span>
                  </span>
                )}
              </div>

              {/* Mobile Refresh Quick Button */}
              <button
                type="button"
                onClick={onRefresh}
                aria-label={t('refresh')}
                title={t('refresh')}
                className="sm:hidden w-10 h-10 inline-flex items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Right Controls: Time Segmented Control + Single League Select + Standings Toggle */}
            <div className="flex flex-col sm:flex-row sm:flex-wrap xl:flex-nowrap items-stretch sm:items-center gap-[10px] xl:gap-1.5 w-full xl:w-auto xl:min-w-0">
              {activeTab === 'leagues' && (
                <div
                  role="tablist"
                  aria-label="Maç zaman filtresi"
                  className="grid grid-cols-3 sm:inline-flex items-center gap-[10px] xl:gap-1 w-full sm:w-auto shrink-0"
                >
                  {(
                    [
                      { id: 'today', label: t('todayTab') },
                      { id: 'upcoming', label: t('upcomingTab') },
                      { id: 'finished', label: t('finishedTab') },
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
                        className={`px-[14px] xl:px-2.5 py-[8px] rounded-lg text-xs font-bold transition-colors duration-150 whitespace-nowrap text-center cursor-pointer ${
                          active
                            ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                            : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                        }`}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Custom League Selector Dropdown with Official KTFF Logos */}
              <LeagueSelectDropdown
                ariaLabel={t('selectLeagueLabel')}
                value={
                  activeTab === 'standings'
                    ? activeStandingsLeague?.slug || standingsLeagueSlug
                    : leagueFilter
                }
                options={leagueDropdownOptions}
                onChange={handleLeagueDropdownChange}
                accent="amber"
                includeAllOption={activeTab === 'leagues'}
                allOptionLabel={t('allLeagues')}
                allCount={activeTab === 'leagues' ? baseTimePool.length : undefined}
                allFirst
                className="w-full sm:w-[230px] xl:w-[210px] shrink-0"
              />

              <div className="grid grid-cols-2 w-full sm:w-auto sm:flex items-center gap-[10px] xl:gap-1.5 shrink-0">
                {/* Switch Inline Between Match Cards & Standings Table */}
                <button
                  type="button"
                  onClick={() => {
                    if (activeTab === 'leagues') {
                      if (
                        leagueFilter !== 'all' &&
                        standingsLeagueOptions.some((lg) => lg.slug === leagueFilter)
                      ) {
                        setStandingsLeagueSlug(leagueFilter);
                      }
                      setActiveTab('standings');
                    } else {
                      setActiveTab('leagues');
                    }
                  }}
                  className={`min-h-[44px] xl:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-[14px] xl:px-3 py-[8px] rounded-[12px] border text-xs font-bold transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer ${
                    activeTab === 'standings'
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent-text)]'
                  }`}
                >
                  {activeTab === 'standings' ? (
                    <>
                      <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                      <span>{lang === 'en' ? 'Matches' : 'Maçlar'}</span>
                    </>
                  ) : (
                    <>
                      <ListOrdered className="w-3.5 h-3.5 shrink-0" />
                      <span>{t('standings')}</span>
                    </>
                  )}
                </button>

                {/* Full KTFF Fixtures Page Link */}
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
                  className="min-h-[44px] xl:min-h-[38px] inline-flex items-center justify-center gap-1.5 px-[14px] xl:px-3 py-[8px] rounded-[12px] bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t('fixturesAndResults')}</span>
                  <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                </button>
              </div>
            </div>
          </div>

          {/* Slim Utility Bar: Search + Favorite Team + Reminders + Refresh */}
          <div className="mb-5 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
            {activeTab === 'leagues' ? (
              <div className="relative w-full md:max-w-xs">
                <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t('searchMatchPlaceholder')}
                  aria-label={t('searchMatchPlaceholder')}
                  className="w-full min-h-[40px] pl-8.5 pr-8 py-1.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label={t('clearFilters')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] min-w-0">
                <LeagueLogoBadge
                  slug={activeStandingsLeague?.slug}
                  name={activeStandingsLeague?.name}
                  sizeClassName="w-5 h-5"
                />
                <span className="font-semibold text-[var(--text-main)] truncate">
                  {activeStandingsLeague?.name || t('leagues')}
                </span>
                {activeStandingsResult.rows.length > 0 && (
                  <span className="shrink-0">
                    ·{' '}
                    {activeStandingsResult.isOfficial
                      ? t('officialStandings')
                      : t('computedStandings')}
                  </span>
                )}
              </div>
            )}

            <div
              className={`grid ${
                activeTab === 'leagues' ? 'grid-cols-3' : 'grid-cols-2'
              } w-full sm:w-auto sm:flex sm:flex-wrap items-center gap-1.5 sm:gap-[10px]`}
            >
              {activeTab === 'leagues' && (
                <button
                  type="button"
                  aria-pressed={onlyReminders}
                  onClick={() => setOnlyReminders((prev) => !prev)}
                  className={`min-h-[38px] sm:min-h-[40px] min-w-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-[14px] py-[7px] sm:py-[8px] rounded-[12px] border text-[11px] sm:text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer ${
                    onlyReminders
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-main)] hover:border-red-500/45'
                  }`}
                >
                  {onlyReminders || totalReminderCount > 0 ? (
                    <BellRing className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <Bell className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  )}
                  <span className="tabular-nums truncate">
                    {t('reminders')}
                    {totalReminderCount > 0 ? ` (${totalReminderCount})` : ''}
                  </span>
                  {hasStartingSoonReminder && (
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
                  )}
                </button>
              )}

              {onSelectFavoriteTeam && availableFavoriteTeams.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFavoritePickerOpen(true)}
                  className={`min-h-[38px] sm:min-h-[40px] min-w-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-[14px] py-[7px] sm:py-[8px] rounded-[12px] border text-[11px] sm:text-xs font-semibold transition-colors duration-150 whitespace-nowrap cursor-pointer sm:max-w-[195px] ${
                    favoriteTeam
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-main)] hover:border-[var(--accent)]'
                  }`}
                >
                  {favoriteTeam && selectedFavoriteOption?.logoUrl ? (
                    <TeamLogo
                      src={selectedFavoriteOption.logoUrl}
                      alt={favoriteTeam}
                      imgClassName="w-3.5 h-3.5 sm:w-4 sm:h-4 rounded-full object-contain bg-white border border-[var(--border-subtle)] p-0.5 shrink-0"
                      shieldClassName="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0"
                    />
                  ) : (
                    <Star
                      className={`w-3.5 h-3.5 shrink-0 ${
                        favoriteTeam ? 'text-[var(--accent-text)] fill-current' : 'text-[var(--accent-text)]'
                      }`}
                    />
                  )}
                  <span className="truncate">{favoriteTeam || t('favoriteTeam')}</span>
                </button>
              )}

              {onOpenTeamCompare && (
                <button
                  type="button"
                  onClick={onOpenTeamCompare}
                  className="min-h-[38px] sm:min-h-[40px] min-w-0 inline-flex items-center justify-center gap-1 sm:gap-1.5 px-2 sm:px-[14px] py-[7px] sm:py-[8px] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] hover:border-[var(--accent)]/60 text-[11px] sm:text-xs font-semibold text-[var(--text-main)] hover:text-[var(--accent-text)] transition-colors duration-150 whitespace-nowrap cursor-pointer"
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                  <span className="truncate">{lang === 'en' ? 'Compare' : 'Karşılaştır'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={onRefresh}
                className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 px-[14px] py-[8px] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] text-xs font-medium text-[var(--text-main)] hover:border-red-500/45 transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>{t('refresh')}</span>
              </button>
            </div>
          </div>

          {/* FAVORİ TAKIMIM COMPACT SPOTLIGHT STRIP */}
          {favoriteTeam && onSelectFavoriteTeam && (
            <div className="mb-5 rounded-xl border border-amber-500/35 bg-gradient-to-r from-amber-500/10 via-amber-500/[0.04] to-transparent dark:from-amber-500/12 dark:via-amber-500/[0.04] px-3.5 sm:px-4 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <TeamLogo
                  src={selectedFavoriteOption?.logoUrl}
                  alt={favoriteTeam}
                  imgClassName="w-8 h-8 rounded-full object-contain bg-white border border-amber-400/50 p-0.5 shrink-0"
                  shieldClassName="w-5 h-5 text-amber-500 shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-xs sm:text-sm font-bold text-zinc-950 dark:text-white truncate">
                    {favoriteTeam}
                  </p>
                  {selectedFavoriteOption?.leagueName && (
                    <p className="text-[10.5px] text-zinc-500 dark:text-zinc-300 truncate">
                      {t('favoriteTeam')} · {selectedFavoriteOption.leagueName}
                    </p>
                  )}
                </div>
              </div>

              {favoriteHighlightMatch && (
                <button
                  type="button"
                  onClick={() => onSelectMatch(favoriteHighlightMatch.match)}
                  className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#191B22] hover:border-amber-500/50 transition-colors duration-150 cursor-pointer text-left min-w-0"
                >
                  <div className="flex items-center gap-2 min-w-0 text-xs">
                    <span
                      className={`px-1.5 py-0.5 rounded font-mono tabular-nums text-[10px] font-bold shrink-0 ${
                        favoriteHighlightMatch.kind === 'live'
                          ? 'bg-red-600 text-white'
                          : 'bg-zinc-100 dark:bg-[#222530] text-zinc-700 dark:text-zinc-200'
                      }`}
                    >
                      {favoriteHighlightMatch.kind === 'live'
                        ? favoriteHighlightMatch.match.isHalfTime
                          ? /uzatma|uzt/i.test(
                              `${favoriteHighlightMatch.match.status || ''} ${favoriteHighlightMatch.match.minute || ''}`
                            )
                            ? t('extraTimeBreakShort')
                            : t('halfTimeShort')
                          : favoriteHighlightMatch.match.minute || t('liveBadge')
                        : favoriteHighlightMatch.kind === 'upcoming'
                          ? favoriteHighlightMatch.match.shortDate ||
                            favoriteHighlightMatch.match.time
                          : favoriteHighlightMatch.match.penaltyScoreText
                            ? `Pen. ${favoriteHighlightMatch.match.penaltyScoreText.replace(/\s+/g, '')}`
                            : /uzt|uzatma/i.test(favoriteHighlightMatch.match.status || '')
                              ? t('extraTimeBadge')
                              : t('fullTimeShort')}
                    </span>
                    <span className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {favoriteHighlightMatch.match.homeTeam}{' '}
                      <span className="font-mono font-extrabold tabular-nums text-amber-700 dark:text-amber-300">
                        {favoriteHighlightMatch.match.isLive ||
                        favoriteHighlightMatch.match.isPlayed
                          ? `${favoriteHighlightMatch.match.homeScore}-${favoriteHighlightMatch.match.awayScore}`
                          : favoriteHighlightMatch.match.time}
                      </span>{' '}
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
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors duration-150 cursor-pointer ${
                      onlyFavoriteTeam
                        ? 'border-amber-500 bg-amber-500 text-zinc-950'
                        : 'border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#191B22] text-zinc-700 dark:text-zinc-200 hover:border-amber-500/50'
                    }`}
                  >
                    <Star
                      className={`w-3 h-3 ${
                        onlyFavoriteTeam ? 'fill-zinc-950' : 'text-amber-500'
                      }`}
                    />
                    <span>{t('onlyFavoriteTeamMatches')}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFavoritePickerOpen(true)}
                  className="px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#191B22] text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 hover:border-amber-500/50 cursor-pointer"
                >
                  {t('changeFavoriteTeam')}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectFavoriteTeam(null)}
                  aria-label={t('clearFavoriteTeam')}
                  title={t('clearFavoriteTeam')}
                  className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#191B22] text-zinc-500 hover:text-red-500 hover:border-red-500/40 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* MAIN CONTENT AREA INSIDE THE SINGLE PANEL */}
          {activeTab === 'standings' ? (
            <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] overflow-hidden">
              {loading && activeStandingsResult.rows.length === 0 ? (
                <div className="p-4 sm:p-5 space-y-2.5">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div
                      key={n}
                      className="h-9 rounded-lg bg-[var(--bg-category-bar)]"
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
                      <tr className="border-b border-zinc-200 dark:border-zinc-700/80 text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-300">
                        <th className="py-2.5 sm:py-3 pl-2.5 pr-0.5 sm:px-5 font-semibold w-[28px] sm:w-10">
                          #
                        </th>
                        <th className="py-2.5 sm:py-3 px-1 sm:px-3 font-semibold w-auto">
                          {t('colTeam')}
                        </th>
                        <th className="py-2.5 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[21px] sm:w-auto">
                          {t('colPlayed')}
                        </th>
                        <th className="py-2.5 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[19px] sm:w-auto hidden min-[350px]:table-cell sm:table-cell">
                          {t('colWon')}
                        </th>
                        <th className="py-2.5 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[19px] sm:w-auto hidden min-[350px]:table-cell sm:table-cell">
                          {t('colDrawn')}
                        </th>
                        <th className="py-2.5 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[19px] sm:w-auto hidden min-[350px]:table-cell sm:table-cell">
                          {t('colLost')}
                        </th>
                        <th className="py-3 px-2 text-center font-semibold hidden sm:table-cell">
                          {t('colGF')}
                        </th>
                        <th className="py-3 px-2 text-center font-semibold hidden sm:table-cell">
                          {t('colGA')}
                        </th>
                        <th className="py-2.5 sm:py-3 px-0.5 sm:px-2 text-center font-semibold w-[26px] sm:w-auto">
                          {t('colGD')}
                        </th>
                        <th className="py-2.5 sm:py-3 pl-0.5 pr-2.5 sm:px-5 text-right font-semibold w-[30px] sm:w-auto text-zinc-950 dark:text-white">
                          {t('colPts')}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 dark:divide-zinc-700/60 text-[11px] sm:text-sm">
                      {activeStandingsResult.rows.map((row) => {
                        const isFavRow = isFavoriteTeamMatchName(row.team, favoriteTeam);
                        const openTeamStats = () => {
                          if (!onSelectTeamStats) return;
                          onSelectTeamStats({
                            teamName: row.team,
                            leagueSlug: activeStandingsLeague?.slug || standingsLeagueSlug,
                            leagueName: activeStandingsLeague?.name,
                            logoUrl: row.logoUrl,
                          });
                        };
                        return (
                          <tr
                            key={row.team}
                            role={onSelectTeamStats ? 'button' : undefined}
                            tabIndex={onSelectTeamStats ? 0 : undefined}
                            onClick={openTeamStats}
                            onKeyDown={(e) => {
                              if (!onSelectTeamStats) return;
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openTeamStats();
                              }
                            }}
                            title={
                              onSelectTeamStats
                                ? lang === 'en'
                                  ? `${row.team} — View season stats`
                                  : `${row.team} — Sezon istatistiklerini gör`
                                : undefined
                            }
                            className={`group transition-colors ${
                              onSelectTeamStats ? 'cursor-pointer' : ''
                            } ${
                              isFavRow
                                ? 'bg-amber-500/10 dark:bg-amber-500/12 hover:bg-amber-500/16'
                                : 'hover:bg-zinc-100/80 dark:hover:bg-white/[0.04]'
                            }`}
                          >
                            <td className="py-2 sm:py-2.5 pl-2.5 pr-0.5 sm:px-5 font-mono font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                              <span
                                className="inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded text-[10px] sm:text-xs"
                                style={
                                  row.zoneColor
                                    ? {
                                        backgroundColor: `${row.zoneColor}22`,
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
                                  imgClassName="w-4 h-4 sm:w-5 sm:h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                  shieldClassName="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-400 dark:text-zinc-500 shrink-0"
                                />
                                <span
                                  className={`truncate sm:max-w-none transition-colors ${
                                    isFavRow
                                      ? 'font-bold text-amber-800 dark:text-amber-300'
                                      : 'font-semibold text-zinc-950 dark:text-white group-hover:text-[var(--accent-text)]'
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
                            <td className="py-2.5 px-2 text-center font-mono text-zinc-500 dark:text-zinc-300 tabular-nums hidden sm:table-cell">
                              {row.gf}
                            </td>
                            <td className="py-2.5 px-2 text-center font-mono text-zinc-500 dark:text-zinc-300 tabular-nums hidden sm:table-cell">
                              {row.ga}
                            </td>
                            <td className="py-2 sm:py-2.5 px-0.5 sm:px-2 text-center font-mono text-zinc-700 dark:text-zinc-200 tabular-nums">
                              {row.gd}
                            </td>
                            <td className="py-2 sm:py-2.5 pl-0.5 pr-2.5 sm:px-5 text-right font-mono font-extrabold text-amber-700 dark:text-accent tabular-nums">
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
          ) : error && !liveData ? (
            <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] p-8 text-center text-sm text-[var(--text-muted)]">
              <p>{error}</p>
              <button
                type="button"
                onClick={onRefresh}
                className="mt-3 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover cursor-pointer"
              >
                {t('retry')}
              </button>
            </div>
          ) : loading && displayMatches.length === 0 ? (
            <div
              aria-label={t('loadingScores')}
              className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3"
            >
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div
                  key={n}
                  className="h-[168px] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4 sm:p-5 flex flex-col justify-between"
                >
                  <div className="h-4 w-32 mx-auto rounded bg-[var(--bg-category-bar)]" />
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-11 h-11 rounded-full bg-[var(--bg-category-bar)]" />
                      <div className="h-3.5 w-16 rounded bg-[var(--bg-category-bar)]" />
                    </div>
                    <div className="h-8 w-16 rounded-xl bg-[var(--bg-category-bar)]" />
                    <div className="flex flex-col items-center gap-2">
                      <div className="w-11 h-11 rounded-full bg-[var(--bg-category-bar)]" />
                      <div className="h-3.5 w-16 rounded bg-[var(--bg-category-bar)]" />
                    </div>
                  </div>
                  <div className="h-3 w-28 mx-auto rounded bg-[var(--bg-category-bar)]" />
                </div>
              ))}
            </div>
          ) : onlyReminders && displayMatches.length === 0 ? (
            <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] px-6 py-10 text-center max-w-xl mx-auto">
              <div className="w-11 h-11 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-500 mx-auto">
                <Bell className="w-5 h-5" />
              </div>
              <h3 className="mt-4 font-display text-base sm:text-lg font-bold text-[var(--text-main)]">
                {totalReminderCount === 0
                  ? 'Henüz aktif maç hatırlatıcınız bulunmuyor'
                  : 'Seçili filtrede hatırlatıcısı aktif maç bulunamadı'}
              </h3>
              <p className="mt-1.5 text-xs sm:text-sm text-[var(--text-muted)] leading-relaxed">
                {totalReminderCount === 0
                  ? 'Maç kartlarındaki zil simgesine dokunarak maç başlamadan 30 dk önce ve gol olduğunda bildirim alabilirsiniz.'
                  : 'Diğer liglerdeki hatırlatıcılarınızı görmek için filtreleri temizleyebilirsiniz.'}
              </p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
              >
                <span>{t('clearFilters')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : displayMatches.length === 0 ? (
            <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] px-6 py-10 text-center max-w-xl mx-auto">
              <p className="text-sm font-semibold text-[var(--text-main)]">
                {normalizedSearch ? t('noSearchResults') : t('noMatchesListed')}
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-300">
                Farklı bir zaman sekmesi veya lig seçebilir ya da aramayı temizleyebilirsiniz.
              </p>
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {effectiveTimeFilter === 'today' && upcomingMatches.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setUserTimeFilter('upcoming')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-500 cursor-pointer"
                  >
                    <span>{t('upcomingTab')}</span>
                  </button>
                )}
                {finishedLastWeekMatches.length > 0 && effectiveTimeFilter !== 'finished' && (
                  <button
                    type="button"
                    onClick={() => setUserTimeFilter('finished')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#191B22] text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-accent/60 cursor-pointer"
                  >
                    <span>{t('finishedTab')}</span>
                  </button>
                )}
                {(normalizedSearch || leagueFilter !== 'all' || onlyFavoriteTeam) && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#191B22] text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-accent/60 cursor-pointer"
                  >
                    <span>{t('clearFilters')}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            /* DESIGN 03: TOP CALENDAR DAY TILES (DESKTOP EQUAL GRID + MOBILE HORIZONTAL SCROLLER) + ACTIVE DAY MATCH GRID */
            <div className="space-y-4">
              {!showAllFilteredDates && matchDateGroups.length > 1 && (
                <div
                  role="tablist"
                  aria-label={lang === 'en' ? 'Select match date' : 'Maç tarihi seçin'}
                  className="flex overflow-x-auto gap-2.5 pb-1 md:pb-0 md:grid md:grid-cols-[repeat(auto-fit,minmax(130px,1fr))] md:overflow-visible snap-x snap-mandatory [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  {matchDateGroups.map((group) => {
                    const isSelected = activeDateGroup?.key === group.key;
                    const countLabel =
                      lang === 'en'
                        ? `${group.matches.length} ${group.matches.length === 1 ? 'match' : 'matches'}`
                        : `${group.matches.length} maç`;

                    return (
                      <button
                        key={group.key}
                        type="button"
                        role="tab"
                        aria-selected={isSelected}
                        onClick={() => setSelectedDateKey(group.key)}
                        className={`relative min-w-[114px] md:min-w-0 shrink-0 snap-start rounded-[12px] border px-3.5 py-3 flex flex-col items-center justify-center text-center transition-colors duration-150 cursor-pointer ${
                          isSelected
                            ? 'border-[var(--accent)] bg-[var(--accent-soft)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-page)] hover:border-[var(--accent)]/60 hover:bg-[var(--bg-category-bar)]/70'
                        }`}
                      >
                        {group.hasLive && (
                          <span className="absolute top-2 right-2.5 inline-flex items-center gap-1 text-[10px] font-mono font-bold text-red-500">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                            <span>{t('liveBadge')}</span>
                          </span>
                        )}

                        <span
                          className={`font-mono text-2xl sm:text-[1.75rem] font-extrabold leading-none tabular-nums ${
                            isSelected ? 'text-[var(--accent-text)]' : 'text-[var(--text-main)]'
                          }`}
                        >
                          {group.dayDisplay}
                        </span>

                        <span
                          className={`mt-1.5 text-[11.5px] sm:text-xs font-medium whitespace-nowrap truncate max-w-full ${
                            isSelected ? 'text-[var(--accent-text)]' : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {group.subtitleDisplay}
                        </span>

                        <span
                          className={`mt-1 text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                            isSelected
                              ? 'text-[var(--accent-text)] underline underline-offset-4 decoration-[var(--accent)]/60'
                              : 'text-[var(--text-muted)]/90'
                          }`}
                        >
                          {countLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              {showAllFilteredDates ? (
                <div className="space-y-5">
                  {matchDateGroups.map((group) => (
                    <div key={group.key} className="space-y-2.5">
                      <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
                        <span className="text-xs sm:text-sm font-bold text-[var(--text-main)] truncate">
                          {group.label}
                        </span>
                        <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums shrink-0">
                          {lang === 'en'
                            ? `${group.matches.length} ${group.matches.length === 1 ? 'match' : 'matches'}`
                            : `${group.matches.length} maç`}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {group.matches.map((m) => (
                          <BroadcastMatchCard
                            key={`d2-${m.id}`}
                            match={m}
                            leagueShortName={
                              leagueShortNameMap.get(m.leagueSlug || '') || m.leagueName || 'Ligler'
                            }
                            hasReminder={reminderIds.has(m.id)}
                            favoriteTeam={favoriteTeam}
                            isStartingSoon={isMatchWithinMinutesOfStarting(m, 30, nowTick)}
                            weatherSummary={
                              !m.isPlayed && !m.isLive && !m.isHalfTime
                                ? weatherByMatchId[m.id]
                                : undefined
                            }
                            resolvedVenue={resolveMatchVenueInfo(m, null, allVenuePool)}
                            onToggleReminder={onToggleReminder}
                            onSelectMatch={onSelectMatch}
                            onOpenScoreCard={setScoreCardMatch}
                          />
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : activeDateGroup ? (
                <div className="space-y-3">
                  {matchDateGroups.length === 1 && (
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[var(--border-subtle)]">
                      <span className="text-xs sm:text-sm font-bold text-[var(--text-main)] truncate">
                        {activeDateGroup.label}
                      </span>
                      <span className="text-xs font-semibold text-[var(--text-muted)] tabular-nums shrink-0">
                        {lang === 'en'
                          ? `${activeDateGroup.matches.length} ${activeDateGroup.matches.length === 1 ? 'match' : 'matches'}`
                          : `${activeDateGroup.matches.length} maç`}
                      </span>
                    </div>
                  )}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {activeDateGroup.matches.map((m) => (
                      <BroadcastMatchCard
                        key={`d2-${m.id}`}
                        match={m}
                        leagueShortName={
                          leagueShortNameMap.get(m.leagueSlug || '') || m.leagueName || 'Ligler'
                        }
                        hasReminder={reminderIds.has(m.id)}
                        favoriteTeam={favoriteTeam}
                        isStartingSoon={isMatchWithinMinutesOfStarting(m, 30, nowTick)}
                        weatherSummary={
                          !m.isPlayed && !m.isLive && !m.isHalfTime
                            ? weatherByMatchId[m.id]
                            : undefined
                        }
                        resolvedVenue={resolveMatchVenueInfo(m, null, allVenuePool)}
                        onToggleReminder={onToggleReminder}
                        onSelectMatch={onSelectMatch}
                        onOpenScoreCard={setScoreCardMatch}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {effectiveTimeFilter === 'finished' &&
                totalSeasonFinishedCount > finishedLastWeekMatches.length && (
                  <div className="pt-2 flex flex-wrap items-center justify-end gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                    <button
                      type="button"
                      onClick={() =>
                        onOpenKtffPage(leagueFilter === 'all' ? 'aksa-super-lig-163' : leagueFilter)
                      }
                      className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-accent hover:underline cursor-pointer"
                    >
                      <span>
                        {lang === 'en'
                          ? 'View full season archive'
                          : 'Tüm sezon geçmişini gör'}
                      </span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                )}
            </div>
          )}
        </div>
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

      <MatchScoreCardModal
        match={scoreCardMatch}
        onClose={() => setScoreCardMatch(null)}
      />
    </section>
  );
});

/* ============================================================================
 * D2 Broadcast Matchday Card
 * ==========================================================================*/
const BroadcastMatchCard = React.memo<{
  match: KtffMatchItem;
  leagueShortName: string;
  hasReminder: boolean;
  favoriteTeam?: string | null;
  isStartingSoon?: boolean;
  weatherSummary?: MatchWeatherSummary;
  resolvedVenue?: ResolvedKtffVenue | null;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onOpenScoreCard: (match: KtffMatchItem) => void;
}>(({
  match,
  leagueShortName,
  hasReminder,
  favoriteTeam = null,
  isStartingSoon = false,
  weatherSummary,
  resolvedVenue,
  onToggleReminder,
  onSelectMatch,
  onOpenScoreCard,
}) => {
  const { t, lang } = useLanguage();
  const shortDate =
    match.shortDate || (match.dateLabel ? match.dateLabel.split(',')[0].trim() : '');
  const isLive = Boolean(match.isLive);
  const isHalfTime = Boolean(match.isHalfTime);
  const isFinished = match.isPlayed && !isLive && !isHalfTime;
  const isHomeFavorite = isFavoriteTeamMatchName(match.homeTeam, favoriteTeam);
  const isAwayFavorite = isFavoriteTeamMatchName(match.awayTeam, favoriteTeam);
  const isFavoriteMatch = isHomeFavorite || isAwayFavorite;

  const allEvents = (match.events || []).filter((e) => e.type !== 'status');
  const goals = allEvents.filter((e) => e.type === 'goal' && !isShootoutEvent(e));
  const reds = allEvents.filter(
    (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
  );
  const cupMeta = getCupMatchDisplayMeta(match);
  const hasScoreline = isLive || isHalfTime || isFinished || match.isPlayed;
  const homeScoreNum = Math.max(0, Number(match.homeScore) || 0);
  const awayScoreNum = Math.max(0, Number(match.awayScore) || 0);
  const hasGoalsInScore = homeScoreNum + awayScoreNum > 0;
  const rawHomeGoals = goals.filter((e) => e.side === 'home');
  const rawAwayGoals = goals.filter((e) => e.side === 'away');
  const homeGoals = hasScoreline && homeScoreNum === 0 ? [] : rawHomeGoals;
  const awayGoals = hasScoreline && awayScoreNum === 0 ? [] : rawAwayGoals;

  const canRemind =
    !match.isPlayed && !isReminderDisabledLeague(match.leagueSlug, match.leagueName);

  const centerText =
    hasScoreline
      ? `${match.homeScore} : ${match.awayScore}`
      : isUnknownMatchTime(match.time)
        ? 'VS'
        : match.time;

  const formattedRegularScore = cupMeta.regularScoreText
    ? cupMeta.regularScoreText.replace(/\s*[-–:]\s*/, ' : ')
    : undefined;
  const formattedPenaltyScore = cupMeta.penaltyScoreText
    ? cupMeta.penaltyScoreText.replace(/\s*[-–:]\s*/, ' : ')
    : undefined;
  const showCupExtraTimeBlock =
    hasScoreline && !isHalfTime && cupMeta.isExtraTime && !cupMeta.isPenalty;
  const showCupPenaltyBlock = hasScoreline && !isHalfTime && cupMeta.isPenalty;
  const isFinalChampion =
    cupMeta.isFinal && cupMeta.winnerSide !== null && isFinished && !isHalfTime && !isLive;
  const championWinnerName = isFinalChampion
    ? cupMeta.winnerSide === 'home'
      ? match.homeTeam
      : match.awayTeam
    : '';
  const showMiddleCupStrip =
    hasScoreline && !isHalfTime && (cupMeta.isPenalty || cupMeta.isExtraTime || isFinalChampion);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onSelectMatch(match)}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return;
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelectMatch(match);
        }
      }}
      className={`rounded-[12px] border p-4 sm:p-5 transition-colors duration-150 cursor-pointer group flex flex-col gap-3 ${
        isFinalChampion
          ? 'border-amber-500/45 border-t-[3px] border-t-amber-400 bg-[var(--bg-page)] hover:border-amber-400'
          : isFavoriteMatch
            ? 'border-[var(--border-subtle)] bg-[var(--accent-soft)]/35 hover:border-[var(--accent)]'
            : isLive || isHalfTime
              ? 'border-[var(--border-subtle)] bg-red-500/[0.05] dark:bg-red-950/20 hover:border-red-500'
              : 'border-[var(--border-subtle)] bg-[var(--bg-page)] hover:border-[var(--accent)]'
      }`}
    >
      {/* Card Top Metadata Strip */}
      <div className="relative flex items-center justify-center min-h-[22px]">
        {isLive || isHalfTime ? (
          <div className="inline-flex items-center gap-1.5 text-[12.5px] font-bold tabular-nums">
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                isHalfTime ? 'bg-amber-500' : 'bg-red-500'
              }`}
            />
            <span className={isHalfTime ? 'text-amber-600 dark:text-amber-400' : 'text-red-500'}>
              {isHalfTime
                ? /uzatma|uzt/i.test(`${match.status || ''} ${match.minute || ''}`)
                  ? t('extraTimeBreakShort')
                  : t('halfTimeShort')
                : `${t('liveBadge')} ${match.minute || ''}`.trim()}
            </span>
            <span className="text-[var(--text-muted)]">·</span>
            <span className="text-[var(--text-muted)] font-medium truncate max-w-[140px]">
              {leagueShortName}
            </span>
          </div>
        ) : (
          <span className="text-[12.5px] font-medium text-[var(--text-muted)] tabular-nums truncate px-7">
            {leagueShortName}
            {isFinished
              ? ` · ${
                  cupMeta.penaltyScoreText
                    ? `Pen. ${cupMeta.penaltyScoreText.replace(/\s+/g, '')}`
                    : cupMeta.isPenalty
                      ? lang === 'en'
                        ? 'PEN'
                        : 'Penaltılar'
                      : cupMeta.isExtraTime
                        ? lang === 'en'
                          ? 'AET'
                          : 'MS (Uzt.)'
                        : t('fullTimeShort')
                }${shortDate ? ` · ${shortDate}` : ''}`
              : shortDate
                ? ` · ${shortDate}`
                : !isUnknownMatchTime(match.time)
                  ? ` · ${match.time}`
                  : ''}
          </span>
        )}

        {canRemind ? (
          <button
            type="button"
            aria-label={hasReminder ? t('remindingShort') : t('remind')}
            title={
              isStartingSoon
                ? 'Karşılaşmanın başlamasına 30 dakikadan az kaldı'
                : hasReminder
                  ? t('remindingShort')
                  : t('remind')
            }
            onClick={(e) => {
              e.stopPropagation();
              onToggleReminder(match, 30);
            }}
            className={`absolute right-0 top-1/2 -translate-y-1/2 p-1.5 rounded-lg border transition-colors duration-150 cursor-pointer ${
              hasReminder
                ? 'border-emerald-500/45 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300'
                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-amber-500 hover:border-amber-500/50'
            }`}
          >
            {hasReminder ? (
              <BellRing className="w-3.5 h-3.5" />
            ) : (
              <Bell className="w-3.5 h-3.5" />
            )}
          </button>
        ) : match.halfTimeScore ? (
          <span className="absolute right-0 top-1/2 -translate-y-1/2 font-mono text-[11px] font-semibold text-[var(--text-muted)] tabular-nums">
            İY {match.halfTimeScore}
          </span>
        ) : null}
      </div>

      {/* Center Broadcast Matchup: Crest | Score Block | Crest */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-3">
        <div className="flex flex-col items-center text-center min-w-0">
          <div className="relative inline-flex">
            <TeamLogo
              src={match.homeLogo}
              alt={match.homeTeam}
              imgClassName={`w-11 h-11 sm:w-12 sm:h-12 rounded-full object-contain bg-white p-1 shrink-0 ${
                cupMeta.winnerSide === 'home'
                  ? 'border-2 border-amber-400'
                  : 'border border-[var(--border-subtle)]'
              }`}
              shieldClassName="w-8 h-8 text-zinc-400 dark:text-zinc-500 shrink-0"
            />
            {cupMeta.winnerSide === 'home' && (
              <span
                title={cupMeta.isFinal ? t('championBadgeLabel') : t('winnerBadgeLabel')}
                aria-label={cupMeta.isFinal ? t('championBadgeLabel') : t('winnerBadgeLabel')}
                className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-amber-400 text-zinc-950 border-2 border-white dark:border-[#13151C] flex items-center justify-center"
              >
                {isFinalChampion ? (
                  <Trophy className="w-2.5 h-2.5 stroke-[2.5]" />
                ) : (
                  <Check className="w-3 h-3 stroke-[3]" />
                )}
              </span>
            )}
          </div>
          <span
            className={`mt-2 text-xs sm:text-[13px] font-bold leading-tight line-clamp-2 break-words ${
              isHomeFavorite || cupMeta.winnerSide === 'home'
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-[var(--text-main)] group-hover:text-[var(--accent-text)] transition-colors duration-150'
            }`}
          >
            {match.homeTeam}
          </span>
        </div>

        <div className="flex flex-col items-center justify-center shrink-0">
          {showCupPenaltyBlock ? (
            <div className="inline-flex flex-col items-stretch overflow-hidden rounded-xl border border-[var(--border-subtle)]">
              <div
                className={`px-3.5 py-1.5 font-mono text-base sm:text-lg font-extrabold tabular-nums tracking-tight whitespace-nowrap text-center ${
                  isLive
                    ? 'bg-red-600 text-white'
                    : 'bg-[var(--bg-surface)] text-[var(--text-main)]'
                }`}
              >
                {centerText}
              </div>
              <div className="px-2.5 py-0.5 bg-red-600 text-white font-mono text-[10.5px] sm:text-[11px] font-extrabold tracking-tight tabular-nums whitespace-nowrap text-center">
                {formattedPenaltyScore
                  ? `PEN. ${formattedPenaltyScore}`
                  : lang === 'en'
                    ? 'PENALTIES'
                    : 'PENALTILAR'}
              </div>
            </div>
          ) : (
            <>
              <div
                className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl border font-mono text-base sm:text-lg font-extrabold tabular-nums tracking-tight whitespace-nowrap inline-flex items-center gap-1.5 ${
                  isLive && !isHalfTime
                    ? 'border-red-500/50 bg-red-600/15 text-red-600 dark:text-white'
                    : isHalfTime
                      ? 'border-amber-500/45 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)]'
                }`}
              >
                <span>{centerText}</span>
                {showCupExtraTimeBlock && (
                  <span className="text-[10.5px] sm:text-[11px] font-extrabold text-[var(--accent-text)] tracking-wide">
                    [{t('extraTimeBadge')}]
                  </span>
                )}
              </div>
              {showCupExtraTimeBlock && formattedRegularScore && (
                <div className="mt-1 px-2.5 py-0.5 rounded-full border border-amber-500/35 bg-amber-500/10 text-[10.5px] font-mono font-bold text-amber-800 dark:text-amber-300 tabular-nums whitespace-nowrap">
                  {t('regularTimeCompact')} {formattedRegularScore}
                </div>
              )}
            </>
          )}
        </div>

        <div className="flex flex-col items-center text-center min-w-0">
          <div className="relative inline-flex">
            <TeamLogo
              src={match.awayLogo}
              alt={match.awayTeam}
              imgClassName={`w-11 h-11 sm:w-12 sm:h-12 rounded-full object-contain bg-white p-1 shrink-0 ${
                cupMeta.winnerSide === 'away'
                  ? 'border-2 border-amber-400'
                  : 'border border-[var(--border-subtle)]'
              }`}
              shieldClassName="w-8 h-8 text-zinc-400 dark:text-zinc-500 shrink-0"
            />
            {cupMeta.winnerSide === 'away' && (
              <span
                title={cupMeta.isFinal ? t('championBadgeLabel') : t('winnerBadgeLabel')}
                aria-label={cupMeta.isFinal ? t('championBadgeLabel') : t('winnerBadgeLabel')}
                className="absolute -top-1 -right-1 w-5 h-5 rounded-full bg-amber-400 text-zinc-950 border-2 border-white dark:border-[#13151C] flex items-center justify-center"
              >
                {isFinalChampion ? (
                  <Trophy className="w-2.5 h-2.5 stroke-[2.5]" />
                ) : (
                  <Check className="w-3 h-3 stroke-[3]" />
                )}
              </span>
            )}
          </div>
          <span
            className={`mt-2 text-xs sm:text-[13px] font-bold leading-tight line-clamp-2 break-words ${
              isAwayFavorite || cupMeta.winnerSide === 'away'
                ? 'text-amber-700 dark:text-amber-300'
                : 'text-[var(--text-main)] group-hover:text-[var(--accent-text)] transition-colors duration-150'
            }`}
          >
            {match.awayTeam}
          </span>
        </div>
      </div>

      {/* Cup Round / Championship Strip */}
      {showMiddleCupStrip && (
        <div className="pt-2 border-t border-zinc-200/80 dark:border-zinc-700/60 space-y-2">
          {isFinalChampion ? (
            <div className="flex items-stretch overflow-hidden rounded-[10px] border border-amber-400/70 bg-zinc-900 dark:bg-[#0B0E14]">
              <div className="w-12 sm:w-14 shrink-0 bg-amber-400 text-zinc-950 flex items-center justify-center">
                <Trophy className="w-5 h-5 stroke-[2.2]" />
              </div>
              <div className="min-w-0 flex-1 px-3 py-2 flex flex-col justify-center gap-0.5">
                <div className="flex items-center justify-between gap-2 min-w-0">
                  <span className="text-[10px] font-extrabold uppercase tracking-[0.08em] text-amber-300 truncate">
                    {leagueShortName && leagueShortName.length <= 22
                      ? `${leagueShortName} · ${t('championRoundBadge')}`
                      : t('championRoundBadge')}
                  </span>
                  <span className="text-[10px] font-mono font-bold text-zinc-300 whitespace-nowrap shrink-0">
                    {(() => {
                      const parts: string[] = [];
                      if (cupMeta.isPenalty) {
                        parts.push(lang === 'en' ? 'PEN' : 'PEN');
                      } else if (cupMeta.isExtraTime) {
                        parts.push(lang === 'en' ? 'AET' : 'UZT');
                      } else {
                        parts.push(lang === 'en' ? 'FINAL' : 'FİNAL');
                      }
                      if (match.halfTimeScore) {
                        parts.push(`${t('halfTimeShort')} ${match.halfTimeScore.replace(/\s+/g, '')}`);
                      }
                      return parts.join(' · ');
                    })()}
                  </span>
                </div>
                <span className="text-[13px] sm:text-sm font-extrabold text-white leading-tight break-words">
                  {championWinnerName}
                </span>
              </div>
            </div>
          ) : (
            <div className="text-center text-[10.5px] font-bold text-amber-700 dark:text-amber-300 tracking-tight">
              {cupMeta.isPenalty
                ? t('cupRoundPenaltiesTitle')
                : `${t('cupRoundExtraTimeTitle')}${
                    match.halfTimeScore ? ` · ${t('halfTimeShort')} ${match.halfTimeScore.replace(/\s+/g, '')}` : ''
                  }`}
            </div>
          )}

          {cupMeta.isPenalty && cupMeta.hasShootoutKicks && (
            <div className="grid grid-cols-2 gap-3 items-center">
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {cupMeta.homeShootoutKicks.map((kick, idx) => (
                  <span
                    key={`hs-${idx}`}
                    title={`${kick.label} · ${kick.player || ''} (${kick.scored ? t('scoredPenaltyLabel') : t('missedPenaltyLabel')})`}
                    className={`w-4.5 h-4.5 rounded-full inline-flex items-center justify-center text-[9px] font-black text-white ${
                      kick.scored ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  >
                    {kick.scored ? '✓' : '✕'}
                  </span>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5 border-l border-zinc-200 dark:border-zinc-700/60 pl-2">
                {cupMeta.awayShootoutKicks.map((kick, idx) => (
                  <span
                    key={`as-${idx}`}
                    title={`${kick.label} · ${kick.player || ''} (${kick.scored ? t('scoredPenaltyLabel') : t('missedPenaltyLabel')})`}
                    className={`w-4.5 h-4.5 rounded-full inline-flex items-center justify-center text-[9px] font-black text-white ${
                      kick.scored ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  >
                    {kick.scored ? '✓' : '✕'}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Event Summary Footer / Minimalist Empty-State Footer */}
      {homeGoals.length > 0 || awayGoals.length > 0 || reds.length > 0 ? (
        (() => {
          const homeReds = reds.filter((r) => r.side === 'home');
          const awayReds = reds.filter((r) => r.side === 'away');

          const renderEventList = (
            sideGoals: typeof goals,
            sideReds: typeof reds,
            alignRight = false
          ) => {
            const etGoals = sideGoals.filter((g) => isExtraTimeGoalMinute(g.minute));
            const regGoals = sideGoals.filter((g) => !isExtraTimeGoalMinute(g.minute));
            let visibleGoals = sideGoals;
            let hiddenRegCount = 0;

            if (sideGoals.length > 5) {
              const regSliceCount = etGoals.length > 0 ? Math.min(4, regGoals.length) : 4;
              const visibleReg = regGoals.slice(0, regSliceCount);
              hiddenRegCount = Math.max(0, regGoals.length - regSliceCount);
              visibleGoals = [...visibleReg, ...etGoals];
            }

            return (
              <div
                className={`flex flex-col gap-1 min-w-0 ${
                  alignRight ? 'items-end text-right' : 'items-start text-left'
                }`}
              >
                {visibleGoals.map((g, idx) => {
                  const isEt = isExtraTimeGoalMinute(g.minute);
                  const isOg = /kendi\s*kalesi|\(k\.?k\.?\)|\bkk\b|\bog\b|own[\s_-]*goal/i.test(
                    g.detail || ''
                  );
                  return (
                    <span
                      key={`b1g-${alignRight ? 'a' : 'h'}-${idx}-${g.minute}`}
                      className={`inline-flex items-center gap-1 max-w-full ${
                        alignRight ? 'flex-row-reverse' : ''
                      } ${isEt ? 'text-amber-700 dark:text-amber-200 font-semibold' : ''}`}
                    >
                      <SoccerBallIcon
                        className={`w-2.5 h-2.5 shrink-0 ${
                          isOg
                            ? 'text-rose-500 dark:text-rose-400'
                            : isEt
                              ? 'text-amber-500 dark:text-amber-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      />
                      {g.minute && (
                        <span
                          className={`font-mono font-bold shrink-0 ${
                            isOg
                              ? 'text-rose-500 dark:text-rose-400'
                              : isEt
                                ? 'text-amber-600 dark:text-amber-300'
                                : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {g.minute}
                        </span>
                      )}
                      <span className="truncate">
                        {formatCompactPlayerName(g.player || 'Gol', true)}
                        {getGoalTag(g.detail)}
                      </span>
                      {isEt && (
                        <span className="font-mono text-[9.5px] font-extrabold text-amber-600 dark:text-amber-300 shrink-0">
                          [{t('extraTimeBadge')}]
                        </span>
                      )}
                    </span>
                  );
                })}
                {hiddenRegCount > 0 && (
                  <span className="font-mono text-[10px] text-zinc-400">
                    +{hiddenRegCount} gol
                  </span>
                )}
                {sideReds.map((r, idx) => (
                  <span
                    key={`b1r-${alignRight ? 'a' : 'h'}-${idx}-${r.minute}`}
                    className={`inline-flex items-center gap-1 text-red-500 dark:text-red-400 font-semibold max-w-full ${
                      alignRight ? 'flex-row-reverse' : ''
                    }`}
                  >
                    <span className="w-1.5 h-2.5 rounded-[1px] bg-red-600 inline-block shrink-0" />
                    <span className="truncate">
                      {r.minute ? `${r.minute} ` : ''}
                      {formatCompactPlayerName(r.player || 'Kırmızı', true)}
                    </span>
                  </span>
                ))}
              </div>
            );
          };

          return (
            <div className="mt-auto pt-2.5 border-t border-[var(--border-subtle)] grid grid-cols-2 gap-3 text-[10.5px] text-[var(--text-muted)]">
              <div className="min-w-0 pr-2 border-r border-[var(--border-subtle)]">
                {renderEventList(homeGoals, homeReds, false)}
              </div>
              <div className="min-w-0 pl-0.5">
                {renderEventList(awayGoals, awayReds, true)}
              </div>
            </div>
          );
        })()
      ) : hasScoreline && !cupMeta.hasShootoutKicks ? (
        <div className="mt-auto pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          {hasGoalsInScore && (
            <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
          )}
          <span className="truncate">
            {hasGoalsInScore
              ? lang === 'en'
                ? 'Goal details not yet updated'
                : 'Gol detayları henüz güncellenmedi'
              : isLive || isHalfTime
                ? lang === 'en'
                  ? 'Goalless so far'
                  : 'Henüz gol yok'
                : lang === 'en'
                  ? 'Goalless draw'
                  : 'Golsüz beraberlik'}
          </span>
          <span className="text-zinc-400 dark:text-zinc-500 shrink-0">·</span>
          <span className="inline-flex items-center gap-0.5 font-semibold text-zinc-700 dark:text-zinc-200 group-hover:text-[var(--accent-text)] transition-colors shrink-0">
            <span>
              {hasGoalsInScore
                ? lang === 'en'
                  ? 'Details'
                  : 'Detay'
                : isLive || isHalfTime
                  ? lang === 'en'
                    ? 'Live'
                    : 'Canlı akış'
                  : lang === 'en'
                    ? 'Stats'
                    : 'İstatistikler'}
            </span>
            <ChevronRight className="w-3 h-3" />
          </span>
        </div>
      ) : null}

      {!hasScoreline && (resolvedVenue?.stadium || weatherSummary) && (
        <div className="mt-auto pt-2.5 border-t border-[var(--border-subtle)] space-y-1.5">
          {resolvedVenue?.stadium && (
            <div className="flex items-center justify-between gap-2 text-[11.5px] text-[var(--text-muted)] min-w-0">
              <span
                title={
                  resolvedVenue.isConfirmedFixtureVenue
                    ? resolvedVenue.stadium
                    : `${resolvedVenue.stadium} (Ev sahibi kulüp sahası)`
                }
                className="inline-flex items-center gap-1.5 min-w-0"
              >
                <MapPin className="w-3.5 h-3.5 shrink-0 text-[var(--accent-text)]" />
                <span className="truncate font-medium text-[var(--text-main)]">
                  {resolvedVenue.stadium}
                </span>
              </span>
              <a
                href={resolvedVenue.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => e.stopPropagation()}
                title={lang === 'en' ? 'Open stadium in Google Maps' : "Sahayı Google Maps'te aç"}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent-text)] hover:underline underline-offset-2 shrink-0 whitespace-nowrap"
              >
                <span>{lang === 'en' ? 'Venue Location' : 'Sahanın Konumu'}</span>
                <ExternalLink className="w-2.5 h-2.5" />
              </a>
            </div>
          )}

          {weatherSummary && (
            <div
              title={`${weatherSummary.regionName} · ${weatherSummary.temperatureC}°C · Rüzgâr ${weatherSummary.windKmh} km/s · Yağış %${weatherSummary.precipitationPct}`}
              className="flex items-center justify-center gap-1.5 text-[11.5px] text-[var(--text-muted)] tabular-nums whitespace-nowrap overflow-hidden"
            >
              <CloudSun className="w-3.5 h-3.5 shrink-0 opacity-75" />
              <span className="truncate">
                {`${weatherSummary.temperatureC}°C · Rüzgâr ${weatherSummary.windKmh} km/s · Yağış %${weatherSummary.precipitationPct}`}
              </span>
            </div>
          )}
        </div>
      )}

      {hasScoreline && (resolvedVenue?.stadium || isFinished) && (
        <div
          className={`${
            homeGoals.length > 0 ||
            awayGoals.length > 0 ||
            reds.length > 0 ||
            (hasScoreline && !cupMeta.hasShootoutKicks)
              ? 'pt-2.5 border-t border-[var(--border-subtle)]/70'
              : 'mt-auto pt-2.5 border-t border-[var(--border-subtle)]'
          } flex flex-wrap items-center justify-between gap-2`}
        >
          {resolvedVenue?.stadium ? (
            <a
              href={resolvedVenue.googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              onKeyDown={(e) => e.stopPropagation()}
              title={
                resolvedVenue.isConfirmedFixtureVenue
                  ? `${resolvedVenue.stadium} — Google Maps`
                  : `${resolvedVenue.stadium} (Ev sahibi kulüp sahası) — Google Maps`
              }
              className="inline-flex items-center gap-1.5 min-w-0 max-w-full text-[11px] text-[var(--text-muted)] hover:text-[var(--accent-text)] transition-colors group/map"
            >
              <MapPin className="w-3.5 h-3.5 shrink-0 text-[var(--accent-text)]" />
              <span className="truncate font-medium text-[var(--text-main)] group-hover/map:text-[var(--accent-text)]">
                {resolvedVenue.stadium}
              </span>
              <span className="text-[var(--text-muted)] shrink-0">·</span>
              <span className="font-bold text-[var(--accent-text)] group-hover/map:underline underline-offset-2 whitespace-nowrap shrink-0">
                {lang === 'en' ? 'Venue Location' : 'Sahanın Konumu'}
              </span>
              <ExternalLink className="w-2.5 h-2.5 shrink-0 text-[var(--accent-text)]" />
            </a>
          ) : (
            <span />
          )}

          {isFinished && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenScoreCard(match);
              }}
              onKeyDown={(e) => e.stopPropagation()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[11px] font-bold text-[var(--accent-text)] hover:border-[var(--accent)] hover:bg-[var(--accent-soft)] transition-colors duration-150 cursor-pointer ml-auto shrink-0"
            >
              <Download className="w-3 h-3" />
              <span>Skor Kartı İndir</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
});

