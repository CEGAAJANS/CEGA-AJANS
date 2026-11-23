import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  Award,
  Calendar,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Trophy,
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
  getMatchSortTimestamp,
} from '../data/supabaseMatches';
import { TeamLogo } from './TeamLogo';
import { SoccerBallIcon } from './SoccerBallIcon';
import { useLanguage } from '../lib/i18n';

interface KtffCenterPageProps {
  initialLeagueSlug?: string;
  liveData: KtffLivePayload | null;
  supabaseMatches?: KtffMatchItem[];
  supabaseLeagues?: KtffLeagueOption[];
  supabaseStandings?: Record<string, KtffStandingRow[]>;
  supabaseTopScorers?: Record<string, KtffTopScorerRow[]>;
  loading?: boolean;
  error?: string;
  onRefreshLive: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onBackHome: () => void;
}

export const KtffCenterPage: React.FC<KtffCenterPageProps> = ({
  initialLeagueSlug,
  liveData,
  supabaseMatches = [],
  supabaseLeagues = [],
  supabaseStandings = {},
  supabaseTopScorers = {},
  loading = false,
  error = '',
  onRefreshLive,
  onSelectMatch,
  onBackHome,
}) => {
  const { t } = useLanguage();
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
        // Keep official updated league name if provided by Supabase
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

  const [selectedSlug, setSelectedSlug] = useState<string>(
    initialLeagueSlug || 'aksa-super-lig-163'
  );
  // null means "Tüm Maçlar" (no week/date restriction)
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [mobileTab, setMobileTab] = useState<'standings' | 'fixtures' | 'scorers'>('standings');
  const [desktopLeftTab, setDesktopLeftTab] = useState<'standings' | 'scorers'>('standings');

  useEffect(() => {
    if (initialLeagueSlug) {
      setSelectedSlug(initialLeagueSlug);
      setSelectedWeek(null);
    }
  }, [initialLeagueSlug]);

  const matchCountByLeague = useMemo(() => {
    const counts = new Map<string, number>();
    for (const m of supabaseMatches) {
      if (!m.leagueSlug) continue;
      counts.set(m.leagueSlug, (counts.get(m.leagueSlug) || 0) + 1);
    }
    return counts;
  }, [supabaseMatches]);

  const isAllLeagues = selectedSlug === 'all';

  const selectedLeague = useMemo(
    () =>
      isAllLeagues
        ? { slug: 'all', name: t('allLeagues'), shortName: t('all') }
        : leagues.find((lg) => lg.slug === selectedSlug) || leagues[0],
    [isAllLeagues, leagues, selectedSlug, t]
  );

  // All matches for the selected league (or all leagues) sorted chronologically by date/time
  const leagueSupabaseMatches = useMemo(() => {
    const filtered = isAllLeagues
      ? supabaseMatches
      : supabaseMatches.filter((m) => m.leagueSlug === selectedSlug);
    return [...filtered].sort((a, b) => {
      const tsDiff = getMatchSortTimestamp(a) - getMatchSortTimestamp(b);
      if (tsDiff !== 0) return tsDiff;
      return `${a.dateLabel || ''} ${a.time || ''}`.localeCompare(
        `${b.dateLabel || ''} ${b.time || ''}`,
        'tr'
      );
    });
  }, [supabaseMatches, selectedSlug, isAllLeagues]);

  const officialLeagueStandings = useMemo(
    () => (!isAllLeagues ? supabaseStandings[selectedSlug] || [] : []),
    [isAllLeagues, supabaseStandings, selectedSlug]
  );

  const isUsingOfficialStandings = officialLeagueStandings.length > 0;

  const standings = useMemo(
    () =>
      isAllLeagues
        ? []
        : isUsingOfficialStandings
          ? officialLeagueStandings
          : computeStandingsFromMatches(leagueSupabaseMatches),
    [leagueSupabaseMatches, isAllLeagues, isUsingOfficialStandings, officialLeagueStandings]
  );

  const standingsByLeague = useMemo<
    Array<{ league: KtffLeagueOption; rows: KtffStandingRow[]; isOfficial: boolean }>
  >(() => {
    if (!isAllLeagues) return [];
    const groups: Array<{ league: KtffLeagueOption; rows: KtffStandingRow[]; isOfficial: boolean }> =
      [];
    for (const lg of leagues) {
      const official = supabaseStandings[lg.slug];
      if (official && official.length > 0) {
        groups.push({ league: lg, rows: official, isOfficial: true });
        continue;
      }
      const lgMatches = supabaseMatches.filter((m) => m.leagueSlug === lg.slug);
      if (lgMatches.length === 0) continue;
      const rows = computeStandingsFromMatches(lgMatches);
      if (rows.length > 0) {
        groups.push({ league: lg, rows, isOfficial: false });
      }
    }
    return groups;
  }, [isAllLeagues, leagues, supabaseMatches, supabaseStandings]);

  const selectedLeagueScorers = useMemo<KtffTopScorerRow[]>(
    () => (!isAllLeagues ? supabaseTopScorers[selectedSlug] || [] : []),
    [isAllLeagues, supabaseTopScorers, selectedSlug]
  );

  const scorersByLeague = useMemo<
    Array<{ league: KtffLeagueOption; rows: KtffTopScorerRow[] }>
  >(() => {
    if (!isAllLeagues) return [];
    const groups: Array<{ league: KtffLeagueOption; rows: KtffTopScorerRow[] }> = [];
    for (const lg of leagues) {
      const rows = supabaseTopScorers[lg.slug];
      if (rows && rows.length > 0) {
        groups.push({ league: lg, rows: rows.slice(0, 8) });
      }
    }
    return groups;
  }, [isAllLeagues, leagues, supabaseTopScorers]);

  const availableWeeks = useMemo(() => {
    const supabaseWeeks = Array.from(
      new Set(
        leagueSupabaseMatches
          .map((m) => m.week)
          .filter((w): w is number => typeof w === 'number' && Number.isFinite(w))
      )
    ).sort((a, b) => a - b);

    return supabaseWeeks;
  }, [leagueSupabaseMatches]);

  // Display weeks newest-first in the switcher so upcoming & recent played weeks are immediately reachable
  const availableWeeksDesc = useMemo(
    () => [...availableWeeks].reverse(),
    [availableWeeks]
  );

  // Never auto-restrict to a single week: when selectedWeek is null, show ALL matches (newest days first)
  const activeFixtures = useMemo(() => {
    if (selectedWeek !== null && availableWeeks.includes(selectedWeek)) {
      return leagueSupabaseMatches.filter((m) => m.week === selectedWeek);
    }
    return leagueSupabaseMatches;
  }, [leagueSupabaseMatches, selectedWeek, availableWeeks]);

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
    if (selectedWeek === null) {
      // When showing all weeks, surface upcoming & latest played weeks at the top, followed by earlier played weeks
      groups.sort((a, b) => {
        const weekDiff = (b.week ?? 0) - (a.week ?? 0);
        if (weekDiff !== 0) return weekDiff;
        return b.sortTs - a.sortTs;
      });
    }
    return groups;
  }, [activeFixtures, selectedWeek]);

  const activeWeekIdx =
    selectedWeek !== null ? availableWeeks.indexOf(selectedWeek) : -1;
  const canGoPrevWeek =
    availableWeeks.length > 1 &&
    (selectedWeek === null ? true : activeWeekIdx > 0);
  const canGoNextWeek =
    availableWeeks.length > 1 &&
    selectedWeek !== null &&
    activeWeekIdx < availableWeeks.length - 1;

  const handleStepPrevWeek = () => {
    if (availableWeeks.length === 0) return;
    if (selectedWeek === null) {
      // Jump to most recent previous played week
      const idx = Math.max(0, availableWeeks.length - 2);
      setSelectedWeek(availableWeeks[idx]);
    } else if (activeWeekIdx > 0) {
      setSelectedWeek(availableWeeks[activeWeekIdx - 1]);
    }
  };

  const handleStepNextWeek = () => {
    if (availableWeeks.length === 0 || selectedWeek === null) return;
    if (activeWeekIdx < availableWeeks.length - 1) {
      setSelectedWeek(availableWeeks[activeWeekIdx + 1]);
    }
  };

  const liveMatches = liveData?.liveMatches || [];

  const renderStandingsTable = (rows: KtffStandingRow[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
            <th className="py-3 px-3 sm:px-4 font-semibold w-10">#</th>
            <th className="py-3 px-2 sm:px-3 font-semibold">{t('colTeam')}</th>
            <th className="py-3 px-2 font-semibold text-center">{t('colPlayed')}</th>
            <th className="py-3 px-2 font-semibold text-center">{t('colWon')}</th>
            <th className="py-3 px-2 font-semibold text-center">{t('colDrawn')}</th>
            <th className="py-3 px-2 font-semibold text-center">{t('colLost')}</th>
            <th className="py-3 px-2 font-semibold text-center">{t('colGF')}</th>
            <th className="py-3 px-2 font-semibold text-center">{t('colGA')}</th>
            <th className="py-3 px-2 font-semibold text-center">{t('colGD')}</th>
            <th className="py-3 px-3 sm:px-4 font-semibold text-right text-zinc-900 dark:text-accent">
              {t('colPts')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/70 text-xs sm:text-sm">
          {rows.map((row) => (
            <tr
              key={row.team}
              className="hover:bg-zinc-100/70 dark:hover:bg-zinc-900/50 transition-colors"
            >
              <td className="py-3 px-3 sm:px-4 font-mono font-bold tabular-nums text-zinc-700 dark:text-zinc-200">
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
              <td className="py-3 px-2 sm:px-3">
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
              <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                {row.played}
              </td>
              <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                {row.won}
              </td>
              <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                {row.drawn}
              </td>
              <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                {row.lost}
              </td>
              <td className="py-3 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                {row.gf}
              </td>
              <td className="py-3 px-2 text-center font-mono text-zinc-500 dark:text-zinc-400 tabular-nums">
                {row.ga}
              </td>
              <td className="py-3 px-2 text-center font-mono text-zinc-700 dark:text-zinc-300 tabular-nums">
                {row.gd}
              </td>
              <td className="py-3 px-3 sm:px-4 text-right font-mono font-bold text-zinc-950 dark:text-accent tabular-nums">
                {row.points}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const renderTopScorersTable = (rows: KtffTopScorerRow[]) => (
    <div className="overflow-x-auto">
      <table className="w-full text-left border-collapse">
        <thead>
          <tr className="border-b border-zinc-200 dark:border-zinc-800 text-[11px] text-zinc-500 dark:text-zinc-400">
            <th className="py-3 px-3 sm:px-4 font-semibold w-10">#</th>
            <th className="py-3 px-2 sm:px-3 font-semibold">{t('colPlayer')}</th>
            <th className="py-3 px-2 sm:px-3 font-semibold">{t('colClub')}</th>
            <th className="py-3 px-3 sm:px-4 font-semibold text-right text-zinc-900 dark:text-accent">
              {t('colGoals')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/70 text-xs sm:text-sm">
          {rows.map((row) => {
            const rankBadgeCls =
              row.rank === 1
                ? 'bg-amber-400/20 text-amber-700 dark:text-amber-300 border border-amber-500/45'
                : row.rank === 2
                  ? 'bg-zinc-300/40 dark:bg-zinc-700/60 text-zinc-800 dark:text-zinc-200 border border-zinc-400/40'
                  : row.rank === 3
                    ? 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border border-orange-500/40'
                    : 'text-zinc-600 dark:text-zinc-400';

            return (
              <tr
                key={row.id}
                className="hover:bg-zinc-100/70 dark:hover:bg-zinc-900/50 transition-colors"
              >
                <td className="py-3 px-3 sm:px-4 font-mono font-bold tabular-nums">
                  <span
                    className={`inline-flex items-center justify-center w-6 h-6 rounded text-xs ${rankBadgeCls}`}
                  >
                    {row.rank}
                  </span>
                </td>
                <td className="py-3 px-2 sm:px-3 font-semibold text-zinc-950 dark:text-white">
                  <span className="block truncate max-w-[150px] sm:max-w-[230px]">
                    {row.playerName}
                  </span>
                </td>
                <td className="py-3 px-2 sm:px-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <TeamLogo
                      src={row.teamLogo}
                      alt={row.teamName}
                      imgClassName="w-5 h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                      shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0"
                    />
                    <span className="text-xs text-zinc-700 dark:text-zinc-300 truncate max-w-[120px] sm:max-w-[190px]">
                      {row.teamName || '—'}
                    </span>
                  </div>
                </td>
                <td className="py-3 px-3 sm:px-4 text-right font-mono font-extrabold tabular-nums">
                  <span className="text-zinc-950 dark:text-accent">{row.goals}</span>
                  {typeof row.penalties === 'number' && row.penalties > 0 && (
                    <span className="ml-1 text-[10px] font-medium text-zinc-500 dark:text-zinc-400">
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

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-accent transition-colors mb-3 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('navBackHome')}</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-accent">
            <Trophy className="w-4 h-4" />
            <span>{t('footballLeagueCenter')}</span>
            <span aria-hidden="true">·</span>
            <span className="text-zinc-600 dark:text-zinc-400 font-medium">
              {t('seasonLabel')}
            </span>
          </div>

          <h1 className="mt-2 font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance">
            {t('leaguesStandingsResultsTitle')}
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-2xl">
            Anlık olarak güncellenen canlı maç skorları, otomatik hesaplanan puan tabloları ve tüm
            liglerin maç programı.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              onRefreshLive();
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#121214] text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-accent hover:text-accent transition-colors cursor-pointer shadow-xs dark:shadow-none"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>{t('updateData')}</span>
          </button>
        </div>
      </div>

      {/* Live Matches Banner if any live */}
      {liveMatches.length > 0 && (
        <div className="mt-6 rounded-2xl border border-rose-500/35 bg-white dark:bg-[#121214] p-5 shadow-xs dark:shadow-none">
          <p className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-2 mb-3">
            <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
            <span>{t('liveMatchesNow')}</span>
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {liveMatches.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectMatch(m)}
                className="w-full text-left rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0A0A0C] hover:border-accent/60 px-4 py-3 flex items-center justify-between gap-2.5 transition-colors cursor-pointer"
              >
                <span className="inline-flex items-center gap-2 min-w-0 flex-1">
                  <TeamLogo
                    src={m.homeLogo}
                    alt={m.homeTeam}
                    imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                    shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0"
                  />
                  <span className="text-xs font-semibold text-zinc-950 dark:text-white truncate">
                    {m.homeTeam}
                  </span>
                </span>
                <span
                  className={`px-2 py-0.5 rounded font-mono text-xs font-bold tabular-nums shrink-0 ${
                    m.isHalfTime
                      ? 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300'
                      : 'bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400'
                  }`}
                >
                  {m.homeScore} - {m.awayScore} ·{' '}
                  {m.isHalfTime ? 'DEVRE ARASI' : m.minute || 'CANLI'}
                </span>
                <span className="inline-flex items-center justify-end gap-2 min-w-0 flex-1">
                  <span className="text-xs font-semibold text-zinc-950 dark:text-white truncate text-right">
                    {m.awayTeam}
                  </span>
                  <TeamLogo
                    src={m.awayLogo}
                    alt={m.awayTeam}
                    imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                    shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0"
                  />
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* League Selector Tabs (Tümü + All 8 Leagues) */}
      <div className="mt-6 overflow-x-auto lg:overflow-visible pb-1">
        <div className="inline-flex lg:flex lg:flex-wrap items-center gap-1.5 p-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] shadow-xs dark:shadow-none min-w-max lg:min-w-0 lg:w-full">
          <button
            type="button"
            onClick={() => {
              setSelectedSlug('all');
              setSelectedWeek(null);
            }}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              isAllLeagues
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <span>{t('all')}</span>
            {supabaseMatches.length > 0 && (
              <span
                className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
                  isAllLeagues
                    ? 'bg-black/15 text-accent-fg'
                    : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300'
                }`}
              >
                {supabaseMatches.length}
              </span>
            )}
          </button>

          {leagues.map((lg) => {
            const count = matchCountByLeague.get(lg.slug) || 0;
            const active = selectedSlug === lg.slug;
            return (
              <button
                key={lg.slug}
                type="button"
                onClick={() => {
                  setSelectedSlug(lg.slug);
                  setSelectedWeek(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-accent text-accent-fg'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <span>{lg.name}</span>
                {count > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded font-mono text-[10px] font-bold ${
                      active
                        ? 'bg-black/15 text-accent-fg'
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

      {/* Mobile 3-Tab View Switcher */}
      <div className="mt-5 grid grid-cols-3 gap-1.5 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab('standings')}
          className={`min-h-[44px] px-2 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
            mobileTab === 'standings'
              ? 'bg-accent text-accent-fg border-accent'
              : 'bg-white dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
          }`}
        >
          {t('standings')}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('fixtures')}
          className={`min-h-[44px] px-2 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
            mobileTab === 'fixtures'
              ? 'bg-accent text-accent-fg border-accent'
              : 'bg-white dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
          }`}
        >
          {t('fixturesAndResults')}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('scorers')}
          className={`min-h-[44px] px-2 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
            mobileTab === 'scorers'
              ? 'bg-accent text-accent-fg border-accent'
              : 'bg-white dark:bg-[#121214] text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800'
          }`}
        >
          {t('topScorers')}
        </button>
      </div>

      {error && supabaseMatches.length === 0 ? (
        <div className="mt-8 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-10 text-center shadow-xs dark:shadow-none">
          <p className="text-sm font-medium text-zinc-950 dark:text-white">{error}</p>
          <button
            type="button"
            onClick={onRefreshLive}
            className="mt-4 px-5 py-2.5 rounded-xl bg-accent text-accent-fg text-xs font-bold cursor-pointer"
          >
            {t('retry')}
          </button>
        </div>
      ) : (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Standings OR Top Scorers Table */}
          <div
            className={`lg:col-span-7 space-y-5 ${
              mobileTab === 'standings' || mobileTab === 'scorers' ? 'block' : 'hidden lg:block'
            }`}
          >
            {/* Desktop Left Panel Switcher: Puan Durumu | Gol Kralları */}
            <div className="hidden lg:inline-flex items-center gap-1 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214]">
              <button
                type="button"
                onClick={() => setDesktopLeftTab('standings')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  desktopLeftTab === 'standings'
                    ? 'bg-accent text-accent-fg'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <Trophy className="w-3.5 h-3.5" />
                <span>{t('standings')}</span>
              </button>
              <button
                type="button"
                onClick={() => setDesktopLeftTab('scorers')}
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  desktopLeftTab === 'scorers'
                    ? 'bg-accent text-accent-fg'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <Award className="w-3.5 h-3.5" />
                <span>{t('topScorers')}</span>
              </button>
            </div>

            {/* Standings View */}
            <div
              className={`space-y-6 ${
                mobileTab === 'standings' ? 'block' : 'hidden'
              } ${desktopLeftTab === 'standings' ? 'lg:block' : 'lg:hidden'}`}
            >
              {isAllLeagues ? (
                standingsByLeague.length === 0 ? (
                  <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none">
                    <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800">
                      <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                        {t('allLeaguesStandings')}
                      </h2>
                    </div>
                    {loading ? (
                      <div className="p-6 space-y-3">
                        {[1, 2, 3, 4, 5, 6].map((n) => (
                          <div
                            key={n}
                            className="h-9 rounded bg-zinc-200 dark:bg-zinc-900 animate-pulse"
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                        {t('noMatchesListed')}
                      </div>
                    )}
                  </div>
                ) : (
                  standingsByLeague.map(({ league, rows, isOfficial }) => (
                    <div
                      key={league.slug}
                      className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none"
                    >
                      <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                            {league.name} · {t('standings')}
                          </h2>
                          <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                            {isOfficial ? t('officialStandings') : t('computedStandings')}
                          </p>
                        </div>
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          {rows.length} {t('teams')}
                        </span>
                      </div>
                      {renderStandingsTable(rows)}
                    </div>
                  ))
                )
              ) : (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none">
                  <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                        {selectedLeague?.name || t('leagues')} · {t('standings')}
                      </h2>
                      {standings.length > 0 && (
                        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                          {isUsingOfficialStandings
                            ? t('officialStandings')
                            : t('computedStandings')}
                        </p>
                      )}
                    </div>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      {standings.length} {t('teams')}
                    </span>
                  </div>

                  {loading && standings.length === 0 ? (
                    <div className="p-6 space-y-3">
                      {[1, 2, 3, 4, 5, 6].map((n) => (
                        <div
                          key={n}
                          className="h-9 rounded bg-zinc-200 dark:bg-zinc-900 animate-pulse"
                        />
                      ))}
                    </div>
                  ) : standings.length === 0 ? (
                    <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                      Bu ligde henüz oynanmış veya kayıtlı karşılaşma bulunmuyor.
                    </div>
                  ) : (
                    renderStandingsTable(standings)
                  )}
                </div>
              )}
            </div>

            {/* Top Scorers ("Gol Kralları") View */}
            <div
              className={`space-y-6 ${
                mobileTab === 'scorers' ? 'block' : 'hidden'
              } ${desktopLeftTab === 'scorers' ? 'lg:block' : 'lg:hidden'}`}
            >
              {isAllLeagues ? (
                scorersByLeague.length === 0 ? (
                  <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none">
                    <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center gap-2">
                      <Award className="w-4 h-4 text-accent" />
                      <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                        {t('allLeagues')} · {t('topScorers')}
                      </h2>
                    </div>
                    <div className="p-8 text-center">
                      <Award className="w-7 h-7 text-zinc-400 dark:text-zinc-500 mx-auto mb-2.5" />
                      <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                        {t('noTopScorersYet')}
                      </p>
                      <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                        {t('noTopScorersHint')}
                      </p>
                    </div>
                  </div>
                ) : (
                  scorersByLeague.map(({ league, rows }) => (
                    <div
                      key={`scorers-${league.slug}`}
                      className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none"
                    >
                      <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                        <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                          <Award className="w-4 h-4 text-accent shrink-0" />
                          <span>
                            {league.name} · {t('topScorers')}
                          </span>
                        </h2>
                        <span className="text-xs text-zinc-500 dark:text-zinc-400">
                          {rows.length} {t('scorerCountLabel')}
                        </span>
                      </div>
                      {renderTopScorersTable(rows)}
                    </div>
                  ))
                )
              ) : (
                <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none">
                  <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                      <Award className="w-4 h-4 text-accent shrink-0" />
                      <span>
                        {selectedLeague?.name || t('leagues')} · {t('topScorers')}
                      </span>
                    </h2>
                    <span className="text-xs text-zinc-500 dark:text-zinc-400">
                      {selectedLeagueScorers.length} {t('scorerCountLabel')}
                    </span>
                  </div>

                  {selectedLeagueScorers.length === 0 ? (
                    <div className="p-8 text-center">
                      <Award className="w-7 h-7 text-zinc-400 dark:text-zinc-500 mx-auto mb-2.5" />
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
          </div>

          {/* Right: All League Matches & Results (Chronological, No Week Restriction) */}
          <div
            className={`lg:col-span-5 ${
              mobileTab === 'fixtures' ? 'block' : 'hidden lg:block'
            }`}
          >
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-hidden shadow-xs dark:shadow-none">
              <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-accent" />
                    <span>
                      {selectedWeek !== null
                        ? `${selectedWeek}. Hafta Maçları`
                        : 'Maç Programı & Sonuçlar'}
                    </span>
                  </h2>
                  <span className="text-xs text-zinc-500 dark:text-zinc-400">
                    {activeFixtures.length} Maç
                  </span>
                </div>

                {/* Week Switcher — browse all previous played weeks + current & upcoming week */}
                {availableWeeks.length > 1 && (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        disabled={!canGoPrevWeek}
                        onClick={handleStepPrevWeek}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-zinc-100 dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-accent/60 hover:text-zinc-950 dark:hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <ChevronLeft className="w-3.5 h-3.5" />
                        <span>Önceki Hafta</span>
                      </button>
                      <span className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400">
                        {selectedWeek !== null
                          ? `${selectedWeek}. Hafta`
                          : `${availableWeeks[0]}–${availableWeeks[availableWeeks.length - 1]}. Haftalar`}
                      </span>
                      <button
                        type="button"
                        disabled={!canGoNextWeek}
                        onClick={handleStepNextWeek}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-zinc-100 dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:border-accent/60 hover:text-zinc-950 dark:hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
                      >
                        <span>Sonraki Hafta</span>
                        <ChevronRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setSelectedWeek(null)}
                        className={`px-2.5 py-1 rounded-md font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          selectedWeek === null
                            ? 'bg-accent text-accent-fg'
                            : 'bg-zinc-100 dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                        }`}
                      >
                        Tümü
                      </button>
                      {availableWeeksDesc.map((wk) => (
                        <button
                          key={wk}
                          type="button"
                          onClick={() => setSelectedWeek(wk)}
                          className={`px-2.5 py-1 rounded-md font-mono text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            selectedWeek === wk
                              ? 'bg-accent text-accent-fg'
                              : 'bg-zinc-100 dark:bg-[#0A0A0C] border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                          }`}
                        >
                          {wk}.H
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {loading && activeFixtures.length === 0 ? (
                <div className="p-5 space-y-3">
                  {[1, 2, 3, 4].map((n) => (
                    <div
                      key={n}
                      className="h-16 rounded-xl bg-zinc-200 dark:bg-zinc-900 animate-pulse"
                    />
                  ))}
                </div>
              ) : fixturesByDay.length === 0 ? (
                <div className="p-8 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  Seçili ligde henüz kayıtlı karşılaşma bulunmuyor.
                </div>
              ) : (
                <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {fixturesByDay.map((group) => (
                    <div key={group.week ? `${group.week}-${group.dateLabel}` : group.dateLabel}>
                      <div className="px-5 py-2.5 bg-zinc-100 dark:bg-[#0A0A0C] flex items-center justify-between gap-2 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                        <span>{group.dateLabel}</span>
                        {group.week !== undefined && (
                          <span className="font-mono text-[10px] font-bold px-2 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 shrink-0">
                            {group.week}. Hafta
                          </span>
                        )}
                      </div>
                      <div className="divide-y divide-zinc-200/80 dark:divide-zinc-800/70">
                        {group.matches.map((m) => {
                          const evList = (m.events || []).filter((e) => e.type !== 'status');
                          const goalsCount = evList.filter((e) => e.type === 'goal').length;
                          const yellowsCount = evList.filter(
                            (e) => e.type === 'yellow-card'
                          ).length;
                          const redsCount = evList.filter(
                            (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
                          ).length;
                          const subsCount = evList.filter(
                            (e) => e.type === 'substitution'
                          ).length;

                          return (
                            <button
                              key={m.id}
                              type="button"
                              onClick={() => onSelectMatch(m)}
                              className="w-full text-left px-4 sm:px-5 py-3.5 hover:bg-zinc-50 dark:hover:bg-zinc-900/60 transition-colors cursor-pointer space-y-2"
                            >
                              {isAllLeagues && m.leagueName && (
                                <div className="text-[10px] font-bold text-red-600 dark:text-red-400 truncate">
                                  {m.leagueName}
                                </div>
                              )}
                              <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                                <div className="flex items-center gap-2 min-w-0">
                                  <TeamLogo
                                    src={m.homeLogo}
                                    alt={m.homeTeam}
                                    imgClassName="w-5 h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                    shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0"
                                  />
                                  <span className="text-xs sm:text-sm font-medium text-zinc-950 dark:text-white truncate">
                                    {m.homeTeam}
                                  </span>
                                </div>

                                <div className="flex flex-col items-center shrink-0">
                                  {m.isPlayed || m.isLive ? (
                                    <>
                                      <span
                                        className={`px-2.5 py-0.5 rounded font-mono text-xs font-bold tabular-nums ${
                                          m.isHalfTime
                                            ? 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/45'
                                            : m.isLive
                                              ? 'bg-red-600 text-white border border-red-400'
                                              : 'bg-accent/15 text-zinc-900 dark:text-accent border border-accent/40'
                                        }`}
                                      >
                                        {`${m.homeScore} - ${m.awayScore}`}
                                      </span>
                                      <span
                                        className={`mt-1 text-[10px] tabular-nums ${
                                          m.isHalfTime
                                            ? 'text-amber-600 dark:text-amber-400 font-bold'
                                            : m.isLive
                                              ? 'text-red-600 dark:text-red-400 font-bold'
                                              : 'text-zinc-500'
                                        }`}
                                      >
                                        {m.isHalfTime
                                          ? t('halfTime').toUpperCase()
                                          : m.isLive
                                            ? m.minute || t('liveBadge')
                                            : t('fullTimeShort')}
                                      </span>
                                    </>
                                  ) : (
                                    <div className="px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 flex flex-col items-center justify-center leading-none">
                                      <span className="font-mono text-xs font-bold tabular-nums text-zinc-900 dark:text-white whitespace-nowrap">
                                        {m.time}
                                      </span>
                                      {(m.shortDate || m.dateLabel) && (
                                        <span className="mt-0.5 text-[9.5px] font-semibold text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                                          {m.shortDate || m.dateLabel?.split(',')[0].trim()}
                                        </span>
                                      )}
                                    </div>
                                  )}
                                </div>

                                <div className="flex items-center justify-end gap-2 min-w-0">
                                  <span className="text-xs sm:text-sm font-medium text-zinc-950 dark:text-white truncate text-right">
                                    {m.awayTeam}
                                  </span>
                                  <TeamLogo
                                    src={m.awayLogo}
                                    alt={m.awayTeam}
                                    imgClassName="w-5 h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                    shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-600 shrink-0"
                                  />
                                </div>
                              </div>

                              {evList.length > 0 && (
                                <div className="flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-mono font-bold pt-0.5">
                                  {goalsCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-emerald-700 dark:text-emerald-300">
                                      <SoccerBallIcon className="w-3 h-3" />
                                      <span>{goalsCount}</span>
                                    </span>
                                  )}
                                  {yellowsCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-yellow-400/15 border border-yellow-500/40 text-yellow-800 dark:text-yellow-300">
                                      <span className="w-2 h-2.5 rounded-[1px] bg-yellow-400 inline-block" />
                                      <span>{yellowsCount}</span>
                                    </span>
                                  )}
                                  {redsCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 border border-red-500/40 text-red-700 dark:text-red-300">
                                      <span className="w-2 h-2.5 rounded-[1px] bg-red-500 inline-block" />
                                      <span>{redsCount}</span>
                                    </span>
                                  )}
                                  {subsCount > 0 && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-sky-700 dark:text-sky-300">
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
          </div>
        </div>
      )}
    </section>
  );
};
