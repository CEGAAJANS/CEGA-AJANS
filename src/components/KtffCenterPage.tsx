import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Calendar,
  Check,
  ChevronLeft,
  ChevronRight,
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
  KtffTopScorerRow,
} from '../types';
import { KTFF_LEAGUES } from '../data/ktffStaticData';
import {
  computeStandingsFromMatches,
  getCupMatchDisplayMeta,
  getMatchSortTimestamp,
  isShootoutEvent,
} from '../data/supabaseMatches';
import { isFavoriteTeamMatchName } from '../utils/favoriteTeam';
import { TeamLogo } from './TeamLogo';
import { SoccerBallIcon } from './SoccerBallIcon';
import {
  CompactSelectDropdown,
  LeagueLogoBadge,
  LeagueSelectDropdown,
} from './LeagueSelectDropdown';
import { useLanguage } from '../lib/i18n';

interface KtffCenterPageProps {
  initialLeagueSlug?: string;
  liveData: KtffLivePayload | null;
  supabaseMatches?: KtffMatchItem[];
  supabaseLeagues?: KtffLeagueOption[];
  supabaseStandings?: Record<string, KtffStandingRow[]>;
  supabaseTopScorers?: Record<string, KtffTopScorerRow[]>;
  favoriteTeam?: string | null;
  loading?: boolean;
  error?: string;
  onRefreshLive: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onBackHome: () => void;
}

type CenterHubTab = 'overview' | 'standings' | 'fixtures' | 'scorers';

export const KtffCenterPage: React.FC<KtffCenterPageProps> = ({
  initialLeagueSlug,
  liveData,
  supabaseMatches = [],
  supabaseLeagues = [],
  supabaseStandings = {},
  supabaseTopScorers = {},
  favoriteTeam = null,
  loading = false,
  error = '',
  onRefreshLive,
  onSelectMatch,
  onBackHome,
}) => {
  const { lang, t } = useLanguage();

  const leagues = useMemo<KtffLeagueOption[]>(() => {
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
    for (const m of supabaseMatches) {
      if (m.leagueSlug && !map.has(m.leagueSlug)) {
        const name = m.leagueName || m.leagueSlug;
        map.set(m.leagueSlug, { slug: m.leagueSlug, name, shortName: name });
      }
    }
    for (const [slug, rows] of Object.entries(supabaseStandings)) {
      if (slug && rows.length > 0 && !map.has(slug)) {
        map.set(slug, { slug, name: slug, shortName: slug });
      }
    }
    for (const [slug, rows] of Object.entries(supabaseTopScorers)) {
      if (slug && rows.length > 0 && !map.has(slug)) {
        const name = rows[0]?.leagueName || slug;
        map.set(slug, { slug, name, shortName: name });
      }
    }
    return Array.from(map.values());
  }, [supabaseLeagues, supabaseMatches, supabaseStandings, supabaseTopScorers]);

  const safeInitialLeagueSlug =
    typeof initialLeagueSlug === 'string' && initialLeagueSlug.trim()
      ? initialLeagueSlug.trim()
      : 'aksa-super-lig-163';

  const [selectedSlug, setSelectedSlug] = useState<string>(safeInitialLeagueSlug);
  const [hubTab, setHubTab] = useState<CenterHubTab>('overview');
  const [selectedWeek, setSelectedWeek] = useState<number | 'all' | 'auto'>('auto');
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    if (typeof initialLeagueSlug === 'string' && initialLeagueSlug.trim()) {
      setSelectedSlug(initialLeagueSlug.trim());
      setSelectedWeek('auto');
    }
  }, [initialLeagueSlug]);

  const effectiveSelectedSlug = useMemo(() => {
    if (selectedSlug === 'all') return 'all';
    if (leagues.some((lg) => lg.slug === selectedSlug)) return selectedSlug;
    return leagues[0]?.slug || 'aksa-super-lig-163';
  }, [leagues, selectedSlug]);

  useEffect(() => {
    if (effectiveSelectedSlug !== selectedSlug) {
      setSelectedSlug(effectiveSelectedSlug);
    }
  }, [effectiveSelectedSlug, selectedSlug]);

  const isAllLeagues = effectiveSelectedSlug === 'all';

  const selectedLeague = useMemo(
    () =>
      isAllLeagues
        ? { slug: 'all', name: t('allLeagues'), shortName: t('all') }
        : leagues.find((lg) => lg.slug === effectiveSelectedSlug) || leagues[0],
    [isAllLeagues, leagues, effectiveSelectedSlug, t]
  );

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase('tr-TR');

  const leagueSupabaseMatches = useMemo(() => {
    const filtered = isAllLeagues
      ? supabaseMatches
      : supabaseMatches.filter((m) => m.leagueSlug === effectiveSelectedSlug);
    return [...filtered].sort((a, b) => {
      const tsDiff = getMatchSortTimestamp(a) - getMatchSortTimestamp(b);
      if (tsDiff !== 0) return tsDiff;
      return `${a.dateLabel || ''} ${a.time || ''}`.localeCompare(
        `${b.dateLabel || ''} ${b.time || ''}`,
        'tr'
      );
    });
  }, [supabaseMatches, effectiveSelectedSlug, isAllLeagues]);

  const officialLeagueStandings = useMemo(
    () => (!isAllLeagues ? supabaseStandings[effectiveSelectedSlug] || [] : []),
    [isAllLeagues, supabaseStandings, effectiveSelectedSlug]
  );

  const isUsingOfficialStandings = officialLeagueStandings.length > 0;

  const standings = useMemo(() => {
    const base = isAllLeagues
      ? []
      : isUsingOfficialStandings
        ? officialLeagueStandings
        : computeStandingsFromMatches(leagueSupabaseMatches);
    if (!normalizedSearch) return base;
    return base.filter((row) =>
      row.team.toLocaleLowerCase('tr-TR').includes(normalizedSearch)
    );
  }, [
    leagueSupabaseMatches,
    isAllLeagues,
    isUsingOfficialStandings,
    officialLeagueStandings,
    normalizedSearch,
  ]);

  const standingsZones = useMemo(() => {
    const seen = new Map<string, { color: string; label: string }>();
    const raw = isUsingOfficialStandings ? officialLeagueStandings : [];
    const total = raw.length;
    for (const row of raw) {
      if (!row.zoneColor) continue;
      const key = row.zoneColor.toLowerCase();
      if (seen.has(key)) continue;
      let label: string;
      if (row.rank <= 2) {
        label = lang === 'en' ? 'Title / Promotion Zone' : 'Şampiyonluk / Üst Sıra';
      } else if (row.rank <= Math.ceil(total * 0.45)) {
        label = lang === 'en' ? 'Play-Off Zone' : 'Play-Off Hattı';
      } else if (row.rank >= Math.max(total - 2, Math.ceil(total * 0.8))) {
        label = lang === 'en' ? 'Relegation Zone' : 'Düşme Hattı';
      } else {
        label = lang === 'en' ? 'Play-Out Zone' : 'Play-Out Hattı';
      }
      seen.set(key, { color: row.zoneColor, label });
    }
    return Array.from(seen.values());
  }, [officialLeagueStandings, isUsingOfficialStandings, lang]);

  const standingsByLeague = useMemo<
    Array<{ league: KtffLeagueOption; rows: KtffStandingRow[]; isOfficial: boolean }>
  >(() => {
    if (!isAllLeagues) return [];
    const groups: Array<{ league: KtffLeagueOption; rows: KtffStandingRow[]; isOfficial: boolean }> =
      [];
    for (const lg of leagues) {
      const official = supabaseStandings[lg.slug];
      if (official && official.length > 0) {
        const rows = normalizedSearch
          ? official.filter((r) => r.team.toLocaleLowerCase('tr-TR').includes(normalizedSearch))
          : official;
        if (rows.length > 0) groups.push({ league: lg, rows, isOfficial: true });
        continue;
      }
      const lgMatches = supabaseMatches.filter((m) => m.leagueSlug === lg.slug);
      if (lgMatches.length === 0) continue;
      const computed = computeStandingsFromMatches(lgMatches);
      const rows = normalizedSearch
        ? computed.filter((r) => r.team.toLocaleLowerCase('tr-TR').includes(normalizedSearch))
        : computed;
      if (rows.length > 0) {
        groups.push({ league: lg, rows, isOfficial: false });
      }
    }
    return groups;
  }, [isAllLeagues, leagues, supabaseMatches, supabaseStandings, normalizedSearch]);

  const selectedLeagueScorers = useMemo<KtffTopScorerRow[]>(() => {
    const base = !isAllLeagues ? supabaseTopScorers[selectedSlug] || [] : [];
    if (!normalizedSearch) return base;
    return base.filter(
      (row) =>
        row.playerName.toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
        (row.teamName || '').toLocaleLowerCase('tr-TR').includes(normalizedSearch)
    );
  }, [isAllLeagues, supabaseTopScorers, selectedSlug, normalizedSearch]);

  const scorersByLeague = useMemo<
    Array<{ league: KtffLeagueOption; rows: KtffTopScorerRow[] }>
  >(() => {
    if (!isAllLeagues) return [];
    const groups: Array<{ league: KtffLeagueOption; rows: KtffTopScorerRow[] }> = [];
    for (const lg of leagues) {
      const rawRows = supabaseTopScorers[lg.slug];
      if (!rawRows || rawRows.length === 0) continue;
      const filtered = normalizedSearch
        ? rawRows.filter(
            (r) =>
              r.playerName.toLocaleLowerCase('tr-TR').includes(normalizedSearch) ||
              (r.teamName || '').toLocaleLowerCase('tr-TR').includes(normalizedSearch)
          )
        : rawRows.slice(0, 8);
      if (filtered.length > 0) {
        groups.push({ league: lg, rows: filtered });
      }
    }
    return groups;
  }, [isAllLeagues, leagues, supabaseTopScorers, normalizedSearch]);

  const availableWeeks = useMemo(() => {
    return Array.from(
      new Set(
        leagueSupabaseMatches
          .map((m) => m.week)
          .filter((w): w is number => typeof w === 'number' && Number.isFinite(w))
      )
    ).sort((a, b) => a - b);
  }, [leagueSupabaseMatches]);

  // Default active week: latest played/live week ("son oynanan hafta"), or earliest available week if season hasn't started
  const defaultActiveWeek = useMemo<number | null>(() => {
    if (availableWeeks.length === 0) return null;
    const playedWeeks = availableWeeks.filter((wk) =>
      leagueSupabaseMatches.some((m) => m.week === wk && (m.isPlayed || m.isLive))
    );
    if (playedWeeks.length > 0) {
      return playedWeeks[playedWeeks.length - 1];
    }
    return availableWeeks[0];
  }, [availableWeeks, leagueSupabaseMatches]);

  // Focus on selected week (or default last played week) in both overview & fixtures tabs unless user searches or selects "all"
  const activeWeekForView = useMemo<number | null>(() => {
    if (normalizedSearch || isAllLeagues) return null;
    if (selectedWeek === 'all') return null;
    if (selectedWeek !== 'auto' && availableWeeks.includes(selectedWeek)) return selectedWeek;
    if (hubTab === 'overview' || hubTab === 'fixtures') return defaultActiveWeek;
    return null;
  }, [
    normalizedSearch,
    isAllLeagues,
    selectedWeek,
    availableWeeks,
    hubTab,
    defaultActiveWeek,
  ]);

  const activeFixtures = useMemo(() => {
    let list = leagueSupabaseMatches;
    if (activeWeekForView !== null) {
      list = list.filter((m) => m.week === activeWeekForView);
    }
    if (normalizedSearch) {
      list = list.filter((m) =>
        `${m.homeTeam} ${m.awayTeam} ${m.leagueName || ''}`
          .toLocaleLowerCase('tr-TR')
          .includes(normalizedSearch)
      );
    }
    return list;
  }, [leagueSupabaseMatches, activeWeekForView, normalizedSearch]);

  const fixturesByDay = useMemo(() => {
    const groups: Array<{
      dateLabel: string;
      week?: number;
      sortTs: number;
      matches: KtffMatchItem[];
    }> = [];
    const map = new Map<
      string,
      { dateLabel: string; week?: number; sortTs: number; matches: KtffMatchItem[] }
    >();
    for (const match of activeFixtures) {
      const dateKey = match.dateLabel || 'Maç Programı';
      const groupKey = match.week ? `${match.week}__${dateKey}` : dateKey;
      const ts = getMatchSortTimestamp(match);
      if (!map.has(groupKey)) {
        const group = {
          dateLabel: dateKey,
          week: match.week,
          sortTs: ts,
          matches: [] as KtffMatchItem[],
        };
        map.set(groupKey, group);
        groups.push(group);
      }
      const g = map.get(groupKey)!;
      if (ts > g.sortTs) g.sortTs = ts;
      g.matches.push(match);
    }
    if (activeWeekForView === null) {
      groups.sort((a, b) => {
        const weekDiff = (b.week ?? 0) - (a.week ?? 0);
        if (weekDiff !== 0) return weekDiff;
        return b.sortTs - a.sortTs;
      });
    }
    return groups;
  }, [activeFixtures, activeWeekForView]);

  const effectiveStepWeek = activeWeekForView ?? defaultActiveWeek;
  const activeWeekIdx =
    effectiveStepWeek !== null ? availableWeeks.indexOf(effectiveStepWeek) : -1;
  const canGoPrevWeek = availableWeeks.length > 1 && activeWeekIdx > 0;
  const canGoNextWeek =
    availableWeeks.length > 1 &&
    activeWeekIdx !== -1 &&
    activeWeekIdx < availableWeeks.length - 1;

  const handleStepPrevWeek = () => {
    if (availableWeeks.length === 0) return;
    if (activeWeekIdx > 0) {
      setSelectedWeek(availableWeeks[activeWeekIdx - 1]);
    } else if (selectedWeek === 'all' && defaultActiveWeek !== null) {
      setSelectedWeek(defaultActiveWeek);
    }
  };

  const handleStepNextWeek = () => {
    if (availableWeeks.length === 0) return;
    if (activeWeekIdx !== -1 && activeWeekIdx < availableWeeks.length - 1) {
      setSelectedWeek(availableWeeks[activeWeekIdx + 1]);
    }
  };

  const liveMatches = useMemo(() => {
    const raw = liveData?.liveMatches || [];
    if (isAllLeagues) return raw;
    return raw.filter((m) => m.leagueSlug === selectedSlug);
  }, [liveData?.liveMatches, isAllLeagues, selectedSlug]);

  const renderStandingsTable = (rows: KtffStandingRow[], compact = false) => (
    <div className="overflow-x-hidden sm:overflow-x-auto">
      <table className="w-full table-fixed sm:table-auto text-left border-collapse">
        <thead>
          <tr className="border-b border-zinc-100 dark:border-white/[0.06] text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400">
            <th className="py-2 sm:py-2.5 pl-2 pr-0.5 sm:px-4 font-semibold w-[26px] sm:w-10">#</th>
            <th className="py-2 sm:py-2.5 px-1 sm:px-3 font-semibold w-auto">{t('colTeam')}</th>
            <th className="py-2 sm:py-2.5 px-0.5 sm:px-2 font-semibold text-center w-[21px] sm:w-auto">
              {t('colPlayed')}
            </th>
            <th className="py-2 sm:py-2.5 px-0.5 sm:px-2 font-semibold text-center w-[19px] sm:w-auto hidden min-[350px]:table-cell sm:table-cell">
              {t('colWon')}
            </th>
            <th className="py-2 sm:py-2.5 px-0.5 sm:px-2 font-semibold text-center w-[19px] sm:w-auto hidden min-[350px]:table-cell sm:table-cell">
              {t('colDrawn')}
            </th>
            <th className="py-2 sm:py-2.5 px-0.5 sm:px-2 font-semibold text-center w-[19px] sm:w-auto hidden min-[350px]:table-cell sm:table-cell">
              {t('colLost')}
            </th>
            {!compact && (
              <>
                <th className="py-2.5 px-2 font-semibold text-center hidden sm:table-cell">
                  {t('colGF')}
                </th>
                <th className="py-2.5 px-2 font-semibold text-center hidden sm:table-cell">
                  {t('colGA')}
                </th>
              </>
            )}
            <th className="py-2 sm:py-2.5 px-0.5 sm:px-2 font-semibold text-center w-[26px] sm:w-auto">
              {t('colGD')}
            </th>
            <th className="py-2 sm:py-2.5 pl-0.5 pr-2 sm:px-4 font-semibold text-right w-[28px] sm:w-auto text-zinc-900 dark:text-red-400">
              {t('colPts')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.05] text-[11px] sm:text-[13px]">
          {rows.map((row) => {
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
              <td className="py-2 sm:py-2.5 pl-2 pr-0.5 sm:px-4 font-mono font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
                <span
                  className="inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-md text-[10px] sm:text-[11px]"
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
                    imgClassName="w-4 h-4 sm:w-5 sm:h-5 rounded-full object-contain bg-white border border-zinc-200/80 dark:border-transparent p-0.5 shrink-0"
                    shieldClassName="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-400 dark:text-zinc-500 shrink-0"
                  />
                  <span
                    className={`truncate sm:max-w-[200px] ${
                      isFavRow
                        ? 'font-bold text-amber-800 dark:text-amber-300'
                        : 'font-medium text-zinc-950 dark:text-white'
                    }`}
                  >
                    {row.team}
                  </span>
                  {isFavRow && <Star className="w-3 h-3 text-amber-500 fill-amber-400 shrink-0" />}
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
              {!compact && (
                <>
                  <td className="py-2.5 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums hidden sm:table-cell">
                    {row.gf}
                  </td>
                  <td className="py-2.5 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums hidden sm:table-cell">
                    {row.ga}
                  </td>
                </>
              )}
              <td className="py-2 sm:py-2.5 px-0.5 sm:px-2 text-center font-mono text-zinc-700 dark:text-zinc-200 tabular-nums">
                {row.gd}
              </td>
              <td className="py-2 sm:py-2.5 pl-0.5 pr-2 sm:px-4 text-right font-mono font-bold text-zinc-950 dark:text-red-400 tabular-nums">
                {row.points}
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const renderTopScorersTable = (rows: KtffTopScorerRow[]) => (
    <div className="overflow-x-hidden sm:overflow-x-auto">
      <table className="w-full table-fixed sm:table-auto text-left border-collapse">
        <thead>
          <tr className="border-b border-zinc-100 dark:border-white/[0.06] text-[10px] sm:text-[11px] text-zinc-500 dark:text-zinc-400">
            <th className="py-2.5 sm:py-3 pl-2.5 pr-1 sm:px-5 font-semibold w-8 sm:w-10">#</th>
            <th className="py-2.5 sm:py-3 px-1.5 sm:px-3 font-semibold w-auto">{t('colPlayer')}</th>
            <th className="py-2.5 sm:py-3 px-1.5 sm:px-3 font-semibold w-[36%] sm:w-auto">
              {t('colClub')}
            </th>
            <th className="py-2.5 sm:py-3 pl-1 pr-2.5 sm:px-5 font-semibold text-right w-14 sm:w-auto text-zinc-900 dark:text-red-400">
              {t('colGoals')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-white/[0.05] text-xs sm:text-sm">
          {rows.map((row) => {
            const rankBadgeCls =
              row.rank === 1
                ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-500/45'
                : row.rank === 2
                  ? 'bg-zinc-300/40 dark:bg-zinc-700/60 text-zinc-800 dark:text-zinc-200 border border-zinc-400/40'
                  : row.rank === 3
                    ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/40'
                    : 'text-zinc-600 dark:text-zinc-300';

            return (
              <tr
                key={row.id}
                className="hover:bg-zinc-50/80 dark:hover:bg-white/[0.025] transition-colors"
              >
                <td className="py-2.5 sm:py-3 pl-2.5 pr-1 sm:px-5 font-mono font-bold tabular-nums">
                  <span
                    className={`inline-flex items-center justify-center w-5 h-5 sm:w-6 sm:h-6 rounded-md text-[10px] sm:text-xs ${rankBadgeCls}`}
                  >
                    {row.rank}
                  </span>
                </td>
                <td className="py-2.5 sm:py-3 px-1.5 sm:px-3 font-semibold text-zinc-950 dark:text-white min-w-0">
                  <span className="block truncate sm:max-w-[260px]">
                    {row.playerName}
                  </span>
                </td>
                <td className="py-2.5 sm:py-3 px-1.5 sm:px-3 min-w-0">
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <TeamLogo
                      src={row.teamLogo}
                      alt={row.teamName}
                      imgClassName="w-4 h-4 sm:w-5 sm:h-5 rounded-full object-contain bg-white border border-zinc-200/80 dark:border-transparent p-0.5 shrink-0"
                      shieldClassName="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-400 dark:text-zinc-500 shrink-0"
                    />
                    <span className="text-[11px] sm:text-xs text-zinc-700 dark:text-zinc-200 truncate sm:max-w-[220px]">
                      {row.teamName || '—'}
                    </span>
                  </div>
                </td>
                <td className="py-2.5 sm:py-3 pl-1 pr-2.5 sm:px-5 text-right font-mono font-extrabold tabular-nums">
                  <span className="text-zinc-950 dark:text-red-400">{row.goals}</span>
                  {typeof row.penalties === 'number' && row.penalties > 0 && (
                    <span className="ml-0.5 sm:ml-1 text-[9.5px] sm:text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
                      ({row.penalties} {t('colPenalties')})
                    </span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const renderWeekControls = (showAllOption = true) => {
    if (availableWeeks.length === 0) return null;
    const weekOptions = [
      ...(showAllOption ? [{ value: 'all', label: t('allWeeks') }] : []),
      ...[...availableWeeks].reverse().map((wk) => ({
        value: String(wk),
        label: `${wk}. Hafta`,
      })),
    ];

    return (
      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:flex items-center gap-1.5 sm:gap-2 w-full sm:w-auto">
        <button
          type="button"
          disabled={!canGoPrevWeek}
          onClick={handleStepPrevWeek}
          className="min-h-[40px] inline-flex items-center justify-center sm:justify-start gap-1 px-2.5 py-1.5 rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/80 dark:bg-white/[0.03] text-[11.5px] sm:text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07] hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
          <span>
            {lang === 'en' ? 'Prev' : 'Önceki'}
            <span className="hidden min-[390px]:inline">
              {lang === 'en' ? ' Week' : ' Hafta'}
            </span>
          </span>
        </button>

        <CompactSelectDropdown
          ariaLabel="Hafta seçimi"
          value={activeWeekForView !== null ? String(activeWeekForView) : 'all'}
          options={weekOptions}
          onChange={(val) => {
            setSelectedWeek(val === 'all' ? 'all' : Number(val));
          }}
        />

        <button
          type="button"
          disabled={!canGoNextWeek}
          onClick={handleStepNextWeek}
          className="min-h-[40px] inline-flex items-center justify-center sm:justify-end gap-1 px-2.5 py-1.5 rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/80 dark:bg-white/[0.03] text-[11.5px] sm:text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.07] hover:text-zinc-950 dark:hover:text-white disabled:opacity-35 disabled:pointer-events-none transition-colors whitespace-nowrap cursor-pointer"
        >
          <span>
            {lang === 'en' ? 'Next' : 'Sonraki'}
            <span className="hidden min-[390px]:inline">
              {lang === 'en' ? ' Week' : ' Hafta'}
            </span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 shrink-0" />
        </button>
      </div>
    );
  };

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-11">
      {/* B4 COMPACT HEADER + SINGLE LEAGUE DROPDOWN + TEAM SEARCH */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 pb-5">
        <div>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-red-600 dark:hover:text-red-400 transition-colors mb-2.5 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('navBackHome')}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-red-600 dark:text-red-400">
            <Trophy className="w-4 h-4 shrink-0" />
            <span>{t('footballLeagueCenter')}</span>
            <span aria-hidden="true">·</span>
            <span className="text-zinc-500 dark:text-zinc-400 font-medium">
              {t('seasonLabel')}
            </span>
          </div>

          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance">
            {t('leaguesStandingsResultsTitle')}
          </h1>
        </div>

        {/* Single Clean Control Bar with Official KTFF League Logos */}
        <div className="w-full lg:w-auto flex flex-col sm:flex-row sm:items-center gap-2.5 shrink-0">
          <LeagueSelectDropdown
            ariaLabel={t('selectLeagueLabel')}
            value={effectiveSelectedSlug}
            options={leagues.map((lg) => ({ slug: lg.slug, name: lg.name }))}
            onChange={(nextSlug) => {
              setSelectedSlug(nextSlug);
              setSelectedWeek('auto');
            }}
            accent="red"
            includeAllOption
            allOptionLabel={t('allLeagues')}
            allFirst={false}
            className="w-full sm:w-[270px]"
          />

          <div className="grid grid-cols-[minmax(0,1fr)_auto] sm:flex items-center gap-2 w-full sm:w-auto">
            {/* Search Input */}
            <div className="relative w-full sm:w-52 min-w-0">
              <Search className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('searchTeamPlaceholder')}
                aria-label={t('searchTeamPlaceholder')}
                className="w-full min-h-[44px] pl-8.5 pr-8 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#141720] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:border-red-500 transition-colors"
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

            <button
              type="button"
              onClick={onRefreshLive}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#141720] text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-red-500/60 hover:text-red-600 dark:hover:text-red-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>{t('updateData')}</span>
            </button>
          </div>
        </div>
      </div>

      {/* B4 UNDERLINE HUB TABS: Genel Bakış · Puan Durumu · Fikstür & Sonuçlar · Gol Kralları */}
      <div
        role="tablist"
        aria-label={selectedLeague?.name || t('leagues')}
        className="flex items-center gap-2 sm:gap-6 border-b border-zinc-200 dark:border-white/[0.08] overflow-x-auto no-scrollbar"
      >
        {(
          [
            { id: 'overview', label: t('overviewTab'), icon: Trophy },
            { id: 'standings', label: t('standings'), icon: Trophy },
            { id: 'fixtures', label: t('fixturesAndResults'), icon: Calendar },
            { id: 'scorers', label: t('topScorers'), icon: Award },
          ] as const
        ).map((tab) => {
          const active = hubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setHubTab(tab.id)}
              className={`relative inline-flex items-center gap-1.5 py-3 px-1 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'border-red-600 text-zinc-950 dark:text-white'
                  : 'border-transparent text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
              }`}
            >
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Live Matches Banner if any live */}
      {liveMatches.length > 0 && (
        <div className="mt-5 rounded-2xl border border-red-500/35 bg-white dark:bg-[#171217] p-4 shadow-xs">
          <p className="text-xs font-bold text-red-600 dark:text-red-400 flex items-center gap-2 mb-3">
            <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
            <span>
              {t('liveMatchesNow')} ({liveMatches.length})
            </span>
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {liveMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m)}
                className="w-full text-left rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.04] hover:border-red-500/60 px-3.5 py-2.5 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                  <TeamLogo
                    src={m.homeLogo}
                    alt={m.homeTeam}
                    imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                    shieldClassName="w-4 h-4 text-zinc-400 shrink-0"
                  />
                  <span className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                    {m.homeTeam}
                  </span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded-md font-mono text-xs font-bold tabular-nums shrink-0 ${
                    m.isHalfTime
                      ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      : 'bg-red-600 text-white'
                  }`}
                >
                  {m.homeScore} - {m.awayScore} · {m.isHalfTime ? 'İY' : m.minute || 'CANLI'}
                </span>
                <span className="inline-flex items-center justify-end gap-2 min-w-0 flex-1">
                  <span className="text-xs font-semibold text-zinc-950 dark:text-white truncate text-right">
                    {m.awayTeam}
                  </span>
                  <TeamLogo
                    src={m.awayLogo}
                    alt={m.awayTeam}
                    imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                    shieldClassName="w-4 h-4 text-zinc-400 shrink-0"
                  />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {error && supabaseMatches.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#13161F] p-10 text-center">
          <p className="text-sm font-medium text-zinc-950 dark:text-white">{error}</p>
          <button
            type="button"
            onClick={onRefreshLive}
            className="mt-4 px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
          >
            {t('retry')}
          </button>
        </div>
      ) : hubTab === 'overview' ? (
        /* ============================================================================
         * B4 TAB 1: GENEL BAKIŞ (Compact Standings Left + Week Matchday Cards Right)
         * ==========================================================================*/
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Compact Standings Table with Zone Legend */}
          <div className="lg:col-span-6 rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] overflow-hidden shadow-xs dark:shadow-[0_18px_42px_-20px_rgba(0,0,0,0.8)]">
            <div className="px-3.5 sm:px-5 py-3 sm:py-3.5 border-b border-zinc-100 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <LeagueLogoBadge
                  slug={selectedLeague?.slug}
                  name={selectedLeague?.name}
                  sizeClassName="w-7 h-7"
                />
                <div className="min-w-0">
                  <h2 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white truncate">
                    {selectedLeague?.name} · {t('standings')}
                  </h2>
                  {!isAllLeagues && standings.length > 0 && (
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                      {isUsingOfficialStandings ? t('officialStandings') : t('computedStandings')}
                      {' · '}
                      {standings.length} {t('teams')}
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHubTab('standings')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline whitespace-nowrap cursor-pointer shrink-0"
              >
                <span>{t('viewFullTable')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {isAllLeagues ? (
              standingsByLeague.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  {t('noMatchesListed')}
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 dark:divide-white/[0.08]">
                  {standingsByLeague.slice(0, 3).map(({ league, rows }) => (
                    <div key={league.slug}>
                      <div className="px-4 py-2 bg-zinc-50 dark:bg-white/[0.025] flex items-center gap-2 text-xs font-bold text-zinc-700 dark:text-zinc-200">
                        <LeagueLogoBadge
                          slug={league.slug}
                          name={league.name}
                          sizeClassName="w-5 h-5"
                        />
                        <span className="truncate">{league.name}</span>
                      </div>
                      {renderStandingsTable(rows.slice(0, 6), true)}
                    </div>
                  ))}
                </div>
              )
            ) : loading && standings.length === 0 ? (
              <div className="p-5 space-y-2.5">
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <div
                    key={n}
                    className="h-8 rounded bg-zinc-100 dark:bg-white/[0.05] animate-pulse"
                  />
                ))}
              </div>
            ) : standings.length === 0 ? (
              <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                Bu ligde henüz puan durumu verisi bulunmuyor.
              </div>
            ) : (
              <>
                {renderStandingsTable(standings, true)}
                {standingsZones.length > 0 && (
                  <div className="px-3 sm:px-5 py-2.5 border-t border-zinc-100 dark:border-white/[0.06] bg-zinc-50/50 dark:bg-white/[0.015] flex flex-nowrap items-center justify-between sm:justify-start gap-2 min-[400px]:gap-3.5 sm:gap-5 overflow-x-auto no-scrollbar text-[10px] min-[400px]:text-[11px] text-zinc-600 dark:text-zinc-300">
                    {standingsZones.map((z) => (
                      <span
                        key={z.label}
                        className="inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0"
                      >
                        <span
                          className="w-1.5 h-2.5 sm:w-2 sm:h-3 rounded-[2px] shrink-0"
                          style={{ backgroundColor: z.color }}
                        />
                        <span>{z.label}</span>
                      </span>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* Right: B4 Matchday Week Stepper + Clean 2-Column Matchday Cards */}
          <div className="lg:col-span-6 space-y-3.5">
            <div className="rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] px-3.5 sm:px-4 py-3 shadow-xs">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h2 className="font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white flex items-center gap-2 min-w-0">
                  <Calendar className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
                  <span className="truncate">
                    {activeWeekForView !== null
                      ? `${activeWeekForView}. Hafta Karşılaşmaları`
                      : t('fixturesAndResults')}
                  </span>
                </h2>
                <button
                  type="button"
                  onClick={() => setHubTab('fixtures')}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{t('allWeeks')}</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
              {!isAllLeagues && renderWeekControls(true)}
            </div>

            {loading && activeFixtures.length === 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#13161F] animate-pulse"
                  />
                ))}
              </div>
            ) : activeFixtures.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                Seçili hafta veya filtre için karşılaşma bulunmuyor.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeFixtures.slice(0, isAllLeagues ? 12 : undefined).map((m) => (
                  <OverviewMatchdayCard
                    key={`ov-${m.id}`}
                    match={m}
                    showLeagueName={isAllLeagues}
                    onSelectMatch={onSelectMatch}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      ) : hubTab === 'standings' ? (
        /* ============================================================================
         * B4 TAB 2: FULL STANDINGS
         * ==========================================================================*/
        <div className="mt-6 space-y-5">
          {isAllLeagues ? (
            standingsByLeague.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#13161F] p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                {t('noMatchesListed')}
              </div>
            ) : (
              standingsByLeague.map(({ league, rows, isOfficial }) => (
                <div
                  key={league.slug}
                  className="rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] overflow-hidden shadow-xs"
                >
                  <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-zinc-100 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <LeagueLogoBadge slug={league.slug} name={league.name} sizeClassName="w-7 h-7" />
                      <div className="min-w-0">
                        <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white truncate">
                          {league.name} · {t('standings')}
                        </h2>
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {isOfficial ? t('officialStandings') : t('computedStandings')}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                      {rows.length} {t('teams')}
                    </span>
                  </div>
                  {renderStandingsTable(rows, false)}
                </div>
              ))
            )
          ) : (
            <div className="rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] overflow-hidden shadow-xs">
              <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-zinc-100 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <LeagueLogoBadge
                    slug={selectedLeague?.slug}
                    name={selectedLeague?.name}
                    sizeClassName="w-7 h-7"
                  />
                  <div className="min-w-0">
                    <h2 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white truncate">
                      {selectedLeague?.name} · {t('standings')}
                    </h2>
                    {standings.length > 0 && (
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                        {isUsingOfficialStandings ? t('officialStandings') : t('computedStandings')}
                      </p>
                    )}
                  </div>
                </div>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                  {standings.length} {t('teams')}
                </span>
              </div>
              {loading && standings.length === 0 ? (
                <div className="p-6 space-y-3">
                  {[1, 2, 3, 4, 5, 6].map((n) => (
                    <div
                      key={n}
                      className="h-9 rounded bg-zinc-100 dark:bg-white/[0.05] animate-pulse"
                    />
                  ))}
                </div>
              ) : standings.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  Bu ligde henüz oynanmış veya kayıtlı karşılaşma bulunmuyor.
                </div>
              ) : (
                <>
                  {renderStandingsTable(standings, false)}
                  {standingsZones.length > 0 && (
                    <div className="px-3 sm:px-5 py-2.5 sm:py-3 border-t border-zinc-100 dark:border-white/[0.06] bg-zinc-50/50 dark:bg-white/[0.015] flex flex-nowrap items-center justify-between sm:justify-start gap-2 min-[400px]:gap-3.5 sm:gap-5 overflow-x-auto no-scrollbar text-[10px] min-[400px]:text-[11px] sm:text-xs text-zinc-600 dark:text-zinc-300">
                      {standingsZones.map((z) => (
                        <span
                          key={z.label}
                          className="inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0"
                        >
                          <span
                            className="w-1.5 h-2.5 sm:w-2 sm:h-3 rounded-[2px] shrink-0"
                            style={{ backgroundColor: z.color }}
                          />
                          <span>{z.label}</span>
                        </span>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      ) : hubTab === 'fixtures' ? (
        /* ============================================================================
         * B4 TAB 3: FULL FIXTURES & RESULTS
         * ==========================================================================*/
        <div className="mt-6 rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] overflow-hidden shadow-xs">
          <div className="px-3.5 sm:px-6 py-3.5 sm:py-4 border-b border-zinc-100 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-white/[0.02] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <LeagueLogoBadge
                slug={selectedLeague?.slug}
                name={selectedLeague?.name}
                sizeClassName="w-7 h-7"
              />
              <h2 className="font-display text-sm sm:text-lg font-bold text-zinc-950 dark:text-white truncate">
                {selectedLeague?.name} ·{' '}
                {activeWeekForView !== null
                  ? `${activeWeekForView}. Hafta`
                  : t('fixturesAndResults')}
              </h2>
            </div>
            {!isAllLeagues && renderWeekControls(true)}
          </div>

          {loading && activeFixtures.length === 0 ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-14 rounded-xl bg-zinc-100 dark:bg-white/[0.05] animate-pulse"
                />
              ))}
            </div>
          ) : fixturesByDay.length === 0 ? (
            <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
              Seçili ligde henüz kayıtlı karşılaşma bulunmuyor.
            </div>
          ) : (
            <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
              {fixturesByDay.map((group) => (
                <div key={group.week ? `${group.week}-${group.dateLabel}` : group.dateLabel}>
                  <div className="px-4 sm:px-6 py-2.5 bg-zinc-50/90 dark:bg-white/[0.025] flex items-center justify-between gap-2 text-[11px] font-semibold text-zinc-500 dark:text-zinc-400">
                    <span>{group.dateLabel}</span>
                    {group.week !== undefined && (
                      <span className="font-mono text-[10.5px] font-bold text-zinc-600 dark:text-zinc-300 shrink-0">
                        {group.week}. Hafta
                      </span>
                    )}
                  </div>
                  <div className="divide-y divide-zinc-100 dark:divide-white/[0.05]">
                    {group.matches.map((m) => {
                      const evList = (m.events || []).filter((e) => e.type !== 'status');
                      const goalsCount = evList.filter(
                        (e) => e.type === 'goal' && !isShootoutEvent(e)
                      ).length;
                      const yellowsCount = evList.filter((e) => e.type === 'yellow-card').length;
                      const redsCount = evList.filter(
                        (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
                      ).length;
                      const subsCount = evList.filter((e) => e.type === 'substitution').length;
                      const cupMeta = getCupMatchDisplayMeta(m);
                      const formattedPen = cupMeta.penaltyScoreText
                        ? cupMeta.penaltyScoreText.replace(/\s*[-–:]\s*/, ':')
                        : undefined;
                      const formattedReg = cupMeta.regularScoreText
                        ? cupMeta.regularScoreText.replace(/\s*[-–:]\s*/, ':')
                        : undefined;

                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onSelectMatch(m)}
                          className="w-full text-left px-3 sm:px-6 py-3 sm:py-3.5 hover:bg-zinc-50/90 dark:hover:bg-white/[0.025] transition-colors cursor-pointer space-y-1.5"
                        >
                          {isAllLeagues && m.leagueName && (
                            <div className="text-[10.5px] font-bold text-red-600 dark:text-red-400 truncate">
                              {m.leagueName}
                            </div>
                          )}
                          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 sm:gap-3">
                            <div className="flex items-center justify-end gap-1.5 sm:gap-2.5 min-w-0">
                              <span
                                className={`text-[11.5px] sm:text-sm font-semibold truncate text-right ${
                                  cupMeta.winnerSide === 'home'
                                    ? 'text-amber-700 dark:text-amber-300 font-bold'
                                    : 'text-zinc-950 dark:text-white'
                                }`}
                              >
                                {m.homeTeam}
                              </span>
                              <div className="relative inline-flex shrink-0">
                                <TeamLogo
                                  src={m.homeLogo}
                                  alt={m.homeTeam}
                                  imgClassName={`w-5 h-5 sm:w-6 sm:h-6 rounded-full object-contain bg-white p-0.5 shrink-0 ${
                                    cupMeta.winnerSide === 'home'
                                      ? 'border border-amber-400 ring-1 ring-amber-400/40'
                                      : 'border border-zinc-200/80 dark:border-transparent'
                                  }`}
                                  shieldClassName="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-400 shrink-0"
                                />
                                {cupMeta.winnerSide === 'home' && (
                                  <span
                                    title={t('winnerBadgeLabel')}
                                    className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-400 text-zinc-950 border border-white dark:border-[#13161F] flex items-center justify-center"
                                  >
                                    <Check className="w-2 h-2 stroke-[3]" />
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col items-center min-w-[64px] sm:min-w-[88px] shrink-0">
                              {m.isPlayed || m.isLive ? (
                                <>
                                  <span
                                    className={`font-mono text-xs sm:text-[15px] font-extrabold tabular-nums inline-flex items-center gap-1 ${
                                      m.isHalfTime
                                        ? 'text-amber-600 dark:text-amber-300'
                                        : m.isLive
                                          ? 'text-red-600 dark:text-red-400'
                                          : 'text-zinc-950 dark:text-white'
                                    }`}
                                  >
                                    <span>{`${m.homeScore} - ${m.awayScore}`}</span>
                                    {!m.isHalfTime && cupMeta.isExtraTime && !cupMeta.isPenalty && (
                                      <span className="text-[9.5px] font-extrabold text-amber-600 dark:text-amber-400">
                                        [{t('extraTimeBadge')}]
                                      </span>
                                    )}
                                  </span>
                                  {!m.isHalfTime && cupMeta.isPenalty ? (
                                    <span className="mt-0.5 px-1.5 py-0.2 rounded bg-amber-400 text-zinc-950 font-mono text-[9.5px] font-extrabold tabular-nums whitespace-nowrap">
                                      {formattedPen ? `PEN. ${formattedPen}` : t('penaltyBadge')}
                                    </span>
                                  ) : (
                                    <span className="text-[9.5px] sm:text-[10px] font-medium text-zinc-400 dark:text-zinc-500 tabular-nums whitespace-nowrap">
                                      {m.isHalfTime
                                        ? /uzatma|uzt/i.test(`${m.status || ''} ${m.minute || ''}`)
                                          ? t('extraTimeBreakShort')
                                          : t('halfTimeShort')
                                        : m.isLive
                                          ? m.minute || t('liveBadge')
                                          : cupMeta.isExtraTime && formattedReg
                                            ? `${t('regularTimeCompact')} ${formattedReg}`
                                            : cupMeta.isExtraTime
                                              ? m.halfTimeScore
                                                ? `Uzt. · İY ${m.halfTimeScore}`
                                                : 'MS (Uzt.)'
                                              : m.halfTimeScore
                                                ? `MS · İY ${m.halfTimeScore}`
                                                : t('fullTimeShort')}
                                    </span>
                                  )}
                                </>
                              ) : (
                                <span className="font-mono text-xs sm:text-sm font-bold tabular-nums text-zinc-900 dark:text-zinc-100 whitespace-nowrap">
                                  {m.time}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center justify-start gap-1.5 sm:gap-2.5 min-w-0">
                              <div className="relative inline-flex shrink-0">
                                <TeamLogo
                                  src={m.awayLogo}
                                  alt={m.awayTeam}
                                  imgClassName={`w-5 h-5 sm:w-6 sm:h-6 rounded-full object-contain bg-white p-0.5 shrink-0 ${
                                    cupMeta.winnerSide === 'away'
                                      ? 'border border-amber-400 ring-1 ring-amber-400/40'
                                      : 'border border-zinc-200/80 dark:border-transparent'
                                  }`}
                                  shieldClassName="w-3.5 h-3.5 sm:w-4 sm:h-4 text-zinc-400 shrink-0"
                                />
                                {cupMeta.winnerSide === 'away' && (
                                  <span
                                    title={t('winnerBadgeLabel')}
                                    className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-400 text-zinc-950 border border-white dark:border-[#13161F] flex items-center justify-center"
                                  >
                                    <Check className="w-2 h-2 stroke-[3]" />
                                  </span>
                                )}
                              </div>
                              <span
                                className={`text-[11.5px] sm:text-sm font-semibold truncate ${
                                  cupMeta.winnerSide === 'away'
                                    ? 'text-amber-700 dark:text-amber-300 font-bold'
                                    : 'text-zinc-950 dark:text-white'
                                }`}
                              >
                                {m.awayTeam}
                              </span>
                            </div>
                          </div>

                          {evList.length > 0 && (
                            <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] font-mono font-bold pt-0.5">
                              {goalsCount > 0 && (
                                <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                                  <SoccerBallIcon className="w-3 h-3" />
                                  <span>{goalsCount}</span>
                                </span>
                              )}
                              {yellowsCount > 0 && (
                                <span className="inline-flex items-center gap-1 text-amber-700 dark:text-yellow-300">
                                  <span className="w-2 h-2.5 rounded-[1px] bg-yellow-400 inline-block" />
                                  <span>{yellowsCount}</span>
                                </span>
                              )}
                              {redsCount > 0 && (
                                <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
                                  <span className="w-2 h-2.5 rounded-[1px] bg-red-500 inline-block" />
                                  <span>{redsCount}</span>
                                </span>
                              )}
                              {subsCount > 0 && (
                                <span className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400">
                                  <ArrowLeftRight className="w-2.5 h-2.5" />
                                  <span>{subsCount}</span>
                                </span>
                              )}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ============================================================================
         * B4 TAB 4: TOP SCORERS
         * ==========================================================================*/
        <div className="mt-6 space-y-5">
          {isAllLeagues ? (
            scorersByLeague.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#13161F] p-8 text-center">
                <Award className="w-7 h-7 text-zinc-400 mx-auto mb-2.5" />
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {t('noTopScorersYet')}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                  {t('noTopScorersHint')}
                </p>
              </div>
            ) : (
              scorersByLeague.map(({ league, rows }) => (
                <div
                  key={`scorers-${league.slug}`}
                  className="rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] overflow-hidden shadow-xs"
                >
                  <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-zinc-100 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-2">
                    <h2 className="font-display text-sm sm:text-lg font-bold text-zinc-950 dark:text-white flex items-center gap-2.5 min-w-0">
                      <LeagueLogoBadge slug={league.slug} name={league.name} sizeClassName="w-6 h-6" />
                      <span className="truncate">
                        {league.name} · {t('topScorers')}
                      </span>
                    </h2>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                      {rows.length} {t('scorerCountLabel')}
                    </span>
                  </div>
                  {renderTopScorersTable(rows)}
                </div>
              ))
            )
          ) : (
            <div className="rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] overflow-hidden shadow-xs">
              <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-zinc-100 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-white/[0.02] flex items-center justify-between gap-2">
                <h2 className="font-display text-sm sm:text-lg font-bold text-zinc-950 dark:text-white flex items-center gap-2.5 min-w-0">
                  <LeagueLogoBadge
                    slug={selectedLeague?.slug}
                    name={selectedLeague?.name}
                    sizeClassName="w-6 h-6"
                  />
                  <span className="truncate">
                    {selectedLeague?.name} · {t('topScorers')}
                  </span>
                </h2>
                <span className="text-xs text-zinc-500 dark:text-zinc-400 tabular-nums shrink-0">
                  {selectedLeagueScorers.length} {t('scorerCountLabel')}
                </span>
              </div>

              {selectedLeagueScorers.length === 0 ? (
                <div className="p-8 text-center">
                  <Award className="w-7 h-7 text-zinc-400 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                    {t('noTopScorersYet')}
                  </p>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                    {t('noTopScorersHint')}
                  </p>
                </div>
              ) : (
                renderTopScorersTable(selectedLeagueScorers)
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
};

/* ============================================================================
 * B4 Overview Matchday Card (Crest-Score-Crest + Team Names + Date Meta)
 * ==========================================================================*/
const OverviewMatchdayCard: React.FC<{
  match: KtffMatchItem;
  showLeagueName?: boolean;
  onSelectMatch: (match: KtffMatchItem) => void;
}> = ({ match, showLeagueName = false, onSelectMatch }) => {
  const { t, lang } = useLanguage();
  const shortDate =
    match.shortDate || (match.dateLabel ? match.dateLabel.split(',')[0].trim() : '');
  const evList = (match.events || []).filter((e) => e.type !== 'status');
  const goalsCount = evList.filter((e) => e.type === 'goal' && !isShootoutEvent(e)).length;
  const yellowsCount = evList.filter((e) => e.type === 'yellow-card').length;
  const redsCount = evList.filter(
    (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
  ).length;
  const cupMeta = getCupMatchDisplayMeta(match);
  const formattedPen = cupMeta.penaltyScoreText
    ? cupMeta.penaltyScoreText.replace(/\s*[-–:]\s*/, ' : ')
    : undefined;
  const formattedReg = cupMeta.regularScoreText
    ? cupMeta.regularScoreText.replace(/\s*[-–:]\s*/, ' : ')
    : undefined;

  return (
    <button
      type="button"
      onClick={() => onSelectMatch(match)}
      className="w-full text-left rounded-2xl border border-zinc-200/90 dark:border-white/[0.08] bg-white dark:bg-[#13161F] hover:border-red-500/45 p-3.5 transition-all cursor-pointer group flex flex-col justify-between gap-2.5 shadow-xs"
    >
      <div className="flex items-center justify-between gap-2 text-[10.5px] font-medium text-zinc-400 dark:text-zinc-500">
        <span className="truncate">
          {showLeagueName && match.leagueName
            ? match.leagueName
            : match.week
              ? `${match.week}. Hafta · ${shortDate}`
              : shortDate}
        </span>
        <span className="shrink-0 tabular-nums">
          {match.isHalfTime
            ? /uzatma|uzt/i.test(`${match.status || ''} ${match.minute || ''}`)
              ? t('extraTimeBreakShort')
              : t('halfTimeShort')
            : match.isLive
              ? match.minute || t('liveBadge')
              : match.isPlayed
                ? cupMeta.penaltyScoreText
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
                : match.time}
        </span>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
        <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
          <div className="relative inline-flex">
            <TeamLogo
              src={match.homeLogo}
              alt={match.homeTeam}
              imgClassName={`w-7 h-7 rounded-full object-contain bg-white p-0.5 shrink-0 ${
                cupMeta.winnerSide === 'home'
                  ? 'border-2 border-amber-400'
                  : 'border border-zinc-200/80 dark:border-transparent'
              }`}
              shieldClassName="w-5 h-5 text-zinc-400 shrink-0"
            />
            {cupMeta.winnerSide === 'home' && (
              <span
                title={t('winnerBadgeLabel')}
                className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-400 text-zinc-950 border border-white dark:border-[#13161F] flex items-center justify-center"
              >
                <Check className="w-2 h-2 stroke-[3]" />
              </span>
            )}
          </div>
          <span
            className={`text-[11.5px] font-semibold leading-tight line-clamp-2 break-words ${
              cupMeta.winnerSide === 'home'
                ? 'text-amber-700 dark:text-amber-300 font-bold'
                : 'text-zinc-900 dark:text-zinc-100 group-hover:text-red-600 dark:group-hover:text-white'
            }`}
          >
            {match.homeTeam}
          </span>
        </div>

        <div className="px-1 flex flex-col items-center">
          {(match.isPlayed || match.isLive) && !match.isHalfTime && cupMeta.isPenalty ? (
            <div className="inline-flex flex-col items-stretch overflow-hidden rounded-lg border border-amber-400/70">
              <span className="px-2 py-0.5 bg-zinc-50 dark:bg-[#0B0E16] font-mono text-sm sm:text-base font-extrabold tabular-nums text-zinc-950 dark:text-white text-center whitespace-nowrap">
                {`${match.homeScore} : ${match.awayScore}`}
              </span>
              <span className="px-2 py-0.2 bg-amber-400 text-zinc-950 font-mono text-[9.5px] font-extrabold tabular-nums text-center whitespace-nowrap">
                {formattedPen ? `PEN. ${formattedPen}` : t('penaltyBadge')}
              </span>
            </div>
          ) : (
            <>
              <span
                className={`font-mono text-base sm:text-lg font-extrabold tabular-nums tracking-tight whitespace-nowrap inline-flex items-center gap-1 ${
                  match.isHalfTime
                    ? 'text-amber-600 dark:text-amber-300'
                    : match.isLive
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-zinc-950 dark:text-white'
                }`}
              >
                <span>
                  {match.isPlayed || match.isLive
                    ? `${match.homeScore} - ${match.awayScore}`
                    : match.time}
                </span>
                {match.isPlayed && !match.isHalfTime && cupMeta.isExtraTime && (
                  <span className="text-[10px] font-extrabold text-amber-600 dark:text-amber-400">
                    [{t('extraTimeBadge')}]
                  </span>
                )}
              </span>
              {match.isPlayed && !match.isHalfTime && cupMeta.isExtraTime && formattedReg ? (
                <span className="mt-0.5 px-1.5 py-0.2 rounded border border-zinc-200 dark:border-white/[0.1] bg-zinc-50 dark:bg-[#0B0E16] text-[9.5px] font-mono font-bold text-zinc-600 dark:text-zinc-300 tabular-nums whitespace-nowrap">
                  {t('regularTimeCompact')} {formattedReg}
                </span>
              ) : (
                match.isPlayed &&
                match.halfTimeScore && (
                  <span className="text-[9.5px] font-mono text-zinc-400 dark:text-zinc-500">
                    İY {match.halfTimeScore}
                  </span>
                )
              )}
            </>
          )}
        </div>

        <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
          <div className="relative inline-flex">
            <TeamLogo
              src={match.awayLogo}
              alt={match.awayTeam}
              imgClassName={`w-7 h-7 rounded-full object-contain bg-white p-0.5 shrink-0 ${
                cupMeta.winnerSide === 'away'
                  ? 'border-2 border-amber-400'
                  : 'border border-zinc-200/80 dark:border-transparent'
              }`}
              shieldClassName="w-5 h-5 text-zinc-400 shrink-0"
            />
            {cupMeta.winnerSide === 'away' && (
              <span
                title={t('winnerBadgeLabel')}
                className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-amber-400 text-zinc-950 border border-white dark:border-[#13161F] flex items-center justify-center"
              >
                <Check className="w-2 h-2 stroke-[3]" />
              </span>
            )}
          </div>
          <span
            className={`text-[11.5px] font-semibold leading-tight line-clamp-2 break-words ${
              cupMeta.winnerSide === 'away'
                ? 'text-amber-700 dark:text-amber-300 font-bold'
                : 'text-zinc-900 dark:text-zinc-100 group-hover:text-red-600 dark:group-hover:text-white'
            }`}
          >
            {match.awayTeam}
          </span>
        </div>
      </div>

      {cupMeta.isPenalty && cupMeta.hasShootoutKicks && (
        <div className="pt-1.5 border-t border-zinc-100 dark:border-white/[0.06] grid grid-cols-2 gap-2">
          <div className="flex flex-wrap items-center justify-center gap-1">
            {cupMeta.homeShootoutKicks.map((kick, idx) => (
              <span
                key={`oh-${idx}`}
                className={`w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[8px] font-black text-white ${
                  kick.scored ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              >
                {kick.scored ? '✓' : '✕'}
              </span>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1 border-l border-zinc-100 dark:border-white/[0.06] pl-2">
            {cupMeta.awayShootoutKicks.map((kick, idx) => (
              <span
                key={`oa-${idx}`}
                className={`w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[8px] font-black text-white ${
                  kick.scored ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
              >
                {kick.scored ? '✓' : '✕'}
              </span>
            ))}
          </div>
        </div>
      )}

      {evList.length > 0 && (
        <div className="pt-1.5 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-center gap-2.5 text-[10px] font-mono font-bold">
          {goalsCount > 0 && (
            <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <SoccerBallIcon className="w-2.5 h-2.5" />
              <span>{goalsCount}</span>
            </span>
          )}
          {yellowsCount > 0 && (
            <span className="inline-flex items-center gap-1 text-amber-700 dark:text-yellow-300">
              <span className="w-1.5 h-2.5 rounded-[1px] bg-yellow-400 inline-block" />
              <span>{yellowsCount}</span>
            </span>
          )}
          {redsCount > 0 && (
            <span className="inline-flex items-center gap-1 text-red-600 dark:text-red-400">
              <span className="w-1.5 h-2.5 rounded-[1px] bg-red-500 inline-block" />
              <span>{redsCount}</span>
            </span>
          )}
        </div>
      )}
    </button>
  );
};
