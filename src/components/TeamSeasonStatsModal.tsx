import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeftRight,
  Award,
  Calendar,
  ChevronRight,
  Shield,
  Target,
  Trophy,
  X,
} from 'lucide-react';
import type {
  KtffLeagueOption,
  KtffMatchItem,
  KtffStandingRow,
  KtffTopScorerRow,
} from '../types';
import { findKtffTeamLogo, KTFF_LEAGUES } from '../data/ktffStaticData';
import { getMatchSortTimestamp, isShootoutEvent } from '../data/supabaseMatches';
import { useLanguage } from '../lib/i18n';
import { normalizeFavoriteTeamName } from '../utils/favoriteTeam';
import { useBodyScrollLock } from '../utils/scrollLock';
import {
  findTeamStanding,
  getLeagueDivisionTier,
  isCompletedWithScore,
} from '../utils/teamComparison';
import { LeagueLogoBadge } from './LeagueSelectDropdown';
import { useKtffPlayersContext } from './PlayerLookupContext';
import { TeamLogo } from './TeamLogo';

export interface SelectedTeamStatsTarget {
  teamName: string;
  leagueSlug?: string;
  leagueName?: string;
  logoUrl?: string;
}

interface TeamSeasonStatsModalProps {
  target: SelectedTeamStatsTarget | null;
  allMatches: KtffMatchItem[];
  standingsByLeague: Record<string, KtffStandingRow[]>;
  topScorersByLeague?: Record<string, KtffTopScorerRow[]>;
  leagues?: KtffLeagueOption[];
  onClose: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onCompareTeam?: (teamName: string) => void;
}

interface TeamScorerSummary {
  name: string;
  goals: number;
  penalties?: number;
}

export const TeamSeasonStatsModal: React.FC<TeamSeasonStatsModalProps> = ({
  target,
  allMatches,
  standingsByLeague,
  topScorersByLeague = {},
  leagues = [],
  onClose,
  onSelectMatch,
  onCompareTeam,
}) => {
  const { lang } = useLanguage();
  const { openPlayerCard } = useKtffPlayersContext();
  const isOpen = Boolean(target?.teamName);

  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [isOpen, onClose]);

  const leagueNameLookup = useMemo(() => {
    const map = new Map<string, string>();
    for (const lg of KTFF_LEAGUES) {
      if (lg.slug && lg.name) map.set(lg.slug, lg.name);
    }
    for (const lg of leagues) {
      if (lg.slug && lg.name) map.set(lg.slug, lg.name);
    }
    return map;
  }, [leagues]);

  const statsData = useMemo(() => {
    if (!target?.teamName) return null;

    const normTarget = normalizeFavoriteTeamName(target.teamName);
    const standingRes = findTeamStanding(
      target.teamName,
      target.leagueSlug,
      standingsByLeague,
      allMatches
    );
    const resolvedSlug = target.leagueSlug || standingRes?.leagueSlug;
    const resolvedLeagueName =
      target.leagueName ||
      (resolvedSlug ? leagueNameLookup.get(resolvedSlug) : undefined) ||
      'KTFF';
    const targetTier = resolvedSlug ? getLeagueDivisionTier(resolvedSlug) : null;

    const teamMatches = allMatches.filter((m) => {
      if (targetTier && getLeagueDivisionTier(m.leagueSlug) !== targetTier) return false;
      const h = normalizeFavoriteTeamName(m.homeTeam);
      const a = normalizeFavoriteTeamName(m.awayTeam);
      return h === normTarget || a === normTarget;
    });

    const completedAll = teamMatches
      .filter(isCompletedWithScore)
      .sort((a, b) => getMatchSortTimestamp(b) - getMatchSortTimestamp(a));

    const leagueCompleted = resolvedSlug
      ? completedAll.filter((m) => m.leagueSlug === resolvedSlug)
      : completedAll;
    const completedPool = leagueCompleted.length > 0 ? leagueCompleted : completedAll;

    const upcomingAll = teamMatches
      .filter((m) => !m.isPlayed && !m.isLive && !m.isHalfTime)
      .sort((a, b) => getMatchSortTimestamp(a) - getMatchSortTimestamp(b));
    const nextMatch =
      (resolvedSlug ? upcomingAll.find((m) => m.leagueSlug === resolvedSlug) : undefined) ||
      upcomingAll[0] ||
      null;

    // Aggregate official standings vs computed match totals
    const row = standingRes?.row || null;
    let played = 0;
    let won = 0;
    let drawn = 0;
    let lost = 0;
    let gf = 0;
    let ga = 0;
    let points = 0;

    if (row && row.played > 0 && row.played >= completedPool.length) {
      played = row.played;
      won = row.won;
      drawn = row.drawn;
      lost = row.lost;
      gf = row.gf;
      ga = row.ga;
      points = row.points;
    } else if (completedPool.length > 0) {
      for (const m of completedPool) {
        const isHome = normalizeFavoriteTeamName(m.homeTeam) === normTarget;
        const mGf = Number(isHome ? m.homeScore : m.awayScore);
        const mGa = Number(isHome ? m.awayScore : m.homeScore);
        played += 1;
        gf += mGf;
        ga += mGa;
        if (mGf > mGa) {
          won += 1;
          points += 3;
        } else if (mGf === mGa) {
          drawn += 1;
          points += 1;
        } else {
          lost += 1;
        }
      }
    }

    let cleanSheets = 0;
    for (const m of completedPool) {
      const isHome = normalizeFavoriteTeamName(m.homeTeam) === normTarget;
      const mGa = Number(isHome ? m.awayScore : m.homeScore);
      if (mGa === 0) cleanSheets += 1;
    }

    const gd = gf - ga;
    const winRatePct = played > 0 ? Math.round((won / played) * 100) : 0;
    const gfAvg = played > 0 ? (gf / played).toFixed(2) : '0.00';
    const gaAvg = played > 0 ? (ga / played).toFixed(2) : '0.00';

    // Top Scorers for this team (merge official league scorers + match events)
    const scorerMap = new Map<string, TeamScorerSummary>();
    const officialLeagueScorers = resolvedSlug ? topScorersByLeague[resolvedSlug] || [] : [];
    for (const sc of officialLeagueScorers) {
      if (normalizeFavoriteTeamName(sc.teamName || '') !== normTarget) continue;
      const key = normalizeFavoriteTeamName(sc.playerName);
      if (!key) continue;
      scorerMap.set(key, {
        name: sc.playerName,
        goals: sc.goals,
        penalties: sc.penalties,
      });
    }

    const eventScorerCounts = new Map<string, { name: string; goals: number; penalties: number }>();
    for (const m of completedPool) {
      const isHome = normalizeFavoriteTeamName(m.homeTeam) === normTarget;
      const side = isHome ? 'home' : 'away';
      for (const ev of m.events || []) {
        if (ev.type !== 'goal' || isShootoutEvent(ev) || ev.side !== side) continue;
        const player = (ev.player || '').trim();
        if (!player) continue;
        const detail = (ev.detail || '').toLocaleLowerCase('tr-TR');
        if (detail.includes('kendi') || detail.includes('(kk)')) continue;
        const key = normalizeFavoriteTeamName(player);
        if (!key) continue;
        const cur = eventScorerCounts.get(key) || { name: player, goals: 0, penalties: 0 };
        cur.goals += 1;
        if (detail.includes('penalt') || detail.includes('(p)')) {
          cur.penalties += 1;
        }
        eventScorerCounts.set(key, cur);
      }
    }

    for (const [key, item] of eventScorerCounts.entries()) {
      const existing = scorerMap.get(key);
      if (!existing) {
        scorerMap.set(key, {
          name: item.name,
          goals: item.goals,
          penalties: item.penalties > 0 ? item.penalties : undefined,
        });
      } else if (item.goals > existing.goals) {
        existing.goals = item.goals;
      }
    }

    const teamScorers = Array.from(scorerMap.values())
      .sort((a, b) => b.goals - a.goals || a.name.localeCompare(b.name, 'tr'))
      .slice(0, 6);

    const recentMatches = completedPool.slice(0, 6).map((m) => {
      const isHome = normalizeFavoriteTeamName(m.homeTeam) === normTarget;
      const mGf = Number(isHome ? m.homeScore : m.awayScore);
      const mGa = Number(isHome ? m.awayScore : m.homeScore);
      const result: 'G' | 'B' | 'M' = mGf > mGa ? 'G' : mGf < mGa ? 'M' : 'B';
      return { match: m, isHome, mGf, mGa, result };
    });

    const logoSrc =
      target.logoUrl ||
      row?.logoUrl ||
      findKtffTeamLogo(target.teamName) ||
      completedPool[0]?.homeLogo;

    return {
      teamName: row?.team || target.teamName,
      rank: row?.rank ?? null,
      zoneColor: row?.zoneColor,
      leagueSlug: resolvedSlug,
      leagueName: resolvedLeagueName,
      logoSrc,
      played,
      won,
      drawn,
      lost,
      gf,
      ga,
      gd,
      points,
      winRatePct,
      gfAvg,
      gaAvg,
      cleanSheets,
      teamScorers,
      recentMatches,
      nextMatch,
    };
  }, [target, allMatches, standingsByLeague, topScorersByLeague, leagueNameLookup]);

  if (!isOpen || !statsData || typeof document === 'undefined') return null;

  const wonPct = statsData.played > 0 ? (statsData.won / statsData.played) * 100 : 0;
  const drawnPct = statsData.played > 0 ? (statsData.drawn / statsData.played) * 100 : 0;
  const lostPct = statsData.played > 0 ? (statsData.lost / statsData.played) * 100 : 0;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${statsData.teamName} Sezon İstatistikleri`}
      onClick={onClose}
      className="fixed inset-0 z-[85] flex items-center justify-center p-0 sm:p-5 bg-black/75 backdrop-blur-xs overflow-hidden overscroll-none touch-none"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl h-dvh sm:h-auto sm:max-h-[88dvh] flex flex-col rounded-none sm:rounded-2xl sm:border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] shadow-2xl overflow-hidden touch-auto pt-[env(safe-area-inset-top)] sm:pt-0 pb-[env(safe-area-inset-bottom)] sm:pb-0"
      >
        {/* Header */}
        <div className="px-4 sm:px-6 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-category-bar)] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-white border border-[var(--border-subtle)] p-1 flex items-center justify-center shrink-0">
              <TeamLogo
                src={statsData.logoSrc}
                alt={statsData.teamName}
                imgClassName="w-full h-full object-contain rounded-full"
                shieldClassName="w-6 h-6 text-zinc-400"
              />
            </span>
            <div className="min-w-0">
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[var(--text-main)] truncate">
                {statsData.teamName}
              </h2>
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] sm:text-xs text-[var(--text-muted)] mt-0.5">
                {statsData.leagueSlug && (
                  <LeagueLogoBadge
                    slug={statsData.leagueSlug}
                    name={statsData.leagueName}
                    sizeClassName="w-3.5 h-3.5"
                  />
                )}
                <span className="truncate">{statsData.leagueName}</span>
                {statsData.rank !== null && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-bold text-[var(--accent-text)] tabular-nums">
                      #{statsData.rank} {lang === 'en' ? 'Rank' : 'Sıra'}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-bold text-[var(--text-main)] tabular-nums">
                  {statsData.points} {lang === 'en' ? 'Pts' : 'Puan'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={lang === 'en' ? 'Close' : 'Kapat'}
            className="p-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-[var(--text-main)] hover:border-[var(--accent)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y p-4 sm:p-6 space-y-5">
          {/* 1. Primary Season KPI Cards */}
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)]">
                <Trophy className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                <span>{lang === 'en' ? 'This Season Summary' : 'Bu Sezon Özeti'}</span>
              </span>
              {onCompareTeam && (
                <button
                  type="button"
                  onClick={() => {
                    const name = statsData.teamName;
                    onClose();
                    onCompareTeam(name);
                  }}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--accent-text)] hover:underline cursor-pointer"
                >
                  <ArrowLeftRight className="w-3 h-3" />
                  <span>{lang === 'en' ? 'Compare Club' : 'Takımla Karşılaştır'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-2 sm:gap-2.5">
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-2.5 sm:p-3 text-center">
                <p className="text-[10.5px] font-semibold text-[var(--text-muted)]">
                  {lang === 'en' ? 'Played' : 'Maç'}
                </p>
                <p className="mt-0.5 font-mono text-lg sm:text-xl font-extrabold text-[var(--text-main)] tabular-nums">
                  {statsData.played}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-2.5 sm:p-3 text-center">
                <p className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {lang === 'en' ? 'Wins' : 'Galibiyet'}
                </p>
                <p className="mt-0.5 font-mono text-lg sm:text-xl font-extrabold text-emerald-600 dark:text-emerald-400 tabular-nums">
                  {statsData.won}
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-2.5 sm:p-3 text-center">
                <p className="text-[10.5px] font-semibold text-amber-700 dark:text-amber-300">
                  {lang === 'en' ? 'Draws' : 'Berabere'}
                </p>
                <p className="mt-0.5 font-mono text-lg sm:text-xl font-extrabold text-amber-600 dark:text-amber-300 tabular-nums">
                  {statsData.drawn}
                </p>
              </div>
              <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-2.5 sm:p-3 text-center">
                <p className="text-[10.5px] font-semibold text-rose-700 dark:text-rose-300">
                  {lang === 'en' ? 'Losses' : 'Mağlubiyet'}
                </p>
                <p className="mt-0.5 font-mono text-lg sm:text-xl font-extrabold text-rose-600 dark:text-rose-400 tabular-nums">
                  {statsData.lost}
                </p>
              </div>
            </div>

            {/* W/D/L Bar */}
            {statsData.played > 0 && (
              <div className="mt-2.5 space-y-1">
                <div className="h-2 w-full rounded-full bg-[var(--bg-category-bar)] overflow-hidden flex">
                  {wonPct > 0 && (
                    <div
                      className="h-full bg-emerald-500"
                      style={{ width: `${wonPct}%` }}
                      title={`${statsData.won} Galibiyet`}
                    />
                  )}
                  {drawnPct > 0 && (
                    <div
                      className="h-full bg-amber-400"
                      style={{ width: `${drawnPct}%` }}
                      title={`${statsData.drawn} Beraberlik`}
                    />
                  )}
                  {lostPct > 0 && (
                    <div
                      className="h-full bg-rose-500"
                      style={{ width: `${lostPct}%` }}
                      title={`${statsData.lost} Mağlubiyet`}
                    />
                  )}
                </div>
                <div className="flex items-center justify-between text-[11px] text-[var(--text-muted)] font-mono tabular-nums">
                  <span>
                    {lang === 'en' ? 'Win Rate' : 'Galibiyet Oranı'}: %{statsData.winRatePct}
                  </span>
                  <span>
                    {lang === 'en' ? 'Pts' : 'Puan'}: {statsData.points}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 2. Goals & Defense Metrics */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-2.5">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Target className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
                <span>{lang === 'en' ? 'Goals For' : 'Attığı Gol'}</span>
              </div>
              <p className="mt-1 font-mono text-lg font-extrabold text-[var(--text-main)] tabular-nums">
                {statsData.gf}
              </p>
              <p className="text-[10.5px] text-[var(--text-muted)] font-mono tabular-nums">
                {statsData.gfAvg} / {lang === 'en' ? 'match' : 'maç'}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-3">
              <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                <Shield className="w-3.5 h-3.5 text-sky-500 shrink-0" />
                <span>{lang === 'en' ? 'Goals Against' : 'Yediği Gol'}</span>
              </div>
              <p className="mt-1 font-mono text-lg font-extrabold text-[var(--text-main)] tabular-nums">
                {statsData.ga}
              </p>
              <p className="text-[10.5px] text-[var(--text-muted)] font-mono tabular-nums">
                {statsData.gaAvg} / {lang === 'en' ? 'match' : 'maç'}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-3">
              <p className="text-[11px] text-[var(--text-muted)]">
                {lang === 'en' ? 'Goal Diff.' : 'Averaj'}
              </p>
              <p
                className={`mt-1 font-mono text-lg font-extrabold tabular-nums ${
                  statsData.gd > 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : statsData.gd < 0
                      ? 'text-rose-600 dark:text-rose-400'
                      : 'text-[var(--text-main)]'
                }`}
              >
                {statsData.gd > 0 ? `+${statsData.gd}` : statsData.gd}
              </p>
              <p className="text-[10.5px] text-[var(--text-muted)]">
                {lang === 'en' ? 'Season diff' : 'Sezon farkı'}
              </p>
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] p-3">
              <p className="text-[11px] text-[var(--text-muted)]">
                {lang === 'en' ? 'Clean Sheets' : 'Gol Yemediği'}
              </p>
              <p className="mt-1 font-mono text-lg font-extrabold text-[var(--text-main)] tabular-nums">
                {statsData.cleanSheets}
              </p>
              <p className="text-[10.5px] text-[var(--text-muted)]">
                {lang === 'en' ? 'Matches' : 'Maçta kalesi kapalı'}
              </p>
            </div>
          </div>

          {/* 3. Team Top Scorers This Season */}
          {statsData.teamScorers.length > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/70 flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--text-main)]">
                  <Award className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                  <span>
                    {lang === 'en' ? 'Top Scorers This Season' : 'Bu Sezon En Çok Gol Atanlar'}
                  </span>
                </span>
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {statsData.teamScorers.map((scorer, idx) => (
                  <div
                    key={scorer.name}
                    className="px-3.5 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-5 h-5 rounded-md bg-[var(--bg-category-bar)] border border-[var(--border-subtle)] flex items-center justify-center font-mono text-[10px] font-bold tabular-nums shrink-0">
                        {idx + 1}
                      </span>
                      <button
                        type="button"
                        onClick={() => openPlayerCard(scorer.name, statsData.teamName)}
                        className="font-semibold text-[var(--text-main)] hover:text-[var(--accent-text)] hover:underline underline-offset-2 truncate text-left cursor-pointer"
                      >
                        {scorer.name}
                      </button>
                    </div>
                    <span className="font-mono font-extrabold text-[var(--accent-text)] tabular-nums shrink-0">
                      {scorer.goals} {lang === 'en' ? 'G' : 'Gol'}
                      {typeof scorer.penalties === 'number' && scorer.penalties > 0 && (
                        <span className="ml-1 text-[10px] font-normal text-[var(--text-muted)]">
                          ({scorer.penalties} P)
                        </span>
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4. Next Upcoming Match */}
          {statsData.nextMatch && (
            <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)]/40 p-3">
              <p className="text-[10.5px] font-bold uppercase tracking-wider text-[var(--accent-text)] mb-1.5 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Next Fixture' : 'Sıradaki Maç'}</span>
              </p>
              <button
                type="button"
                onClick={() => {
                  const m = statsData.nextMatch!;
                  onClose();
                  onSelectMatch(m);
                }}
                className="w-full flex items-center justify-between gap-2 text-left cursor-pointer group"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs sm:text-sm font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)] truncate">
                    {statsData.nextMatch.homeTeam} - {statsData.nextMatch.awayTeam}
                  </p>
                  <p className="text-[11px] text-[var(--text-muted)] truncate">
                    {statsData.nextMatch.dateLabel || statsData.nextMatch.shortDate}
                    {statsData.nextMatch.time ? ` · ${statsData.nextMatch.time}` : ''}
                    {statsData.nextMatch.stadium ? ` · ${statsData.nextMatch.stadium}` : ''}
                  </p>
                </div>
                <ChevronRight className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              </button>
            </div>
          )}

          {/* 5. Recent Played Matches */}
          {statsData.recentMatches.length > 0 && (
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/70 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-main)]">
                  {lang === 'en' ? 'Recent Matches' : 'Son Karşılaşmalar'}
                </span>
                <span className="text-[10.5px] text-[var(--text-muted)]">
                  {lang === 'en' ? 'Tap match for details' : 'Detay için maça dokunun'}
                </span>
              </div>
              <div className="divide-y divide-[var(--border-subtle)]">
                {statsData.recentMatches.map(({ match: m, isHome, result }) => {
                  const badgeCls =
                    result === 'G'
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/35'
                      : result === 'B'
                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/35'
                        : 'bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-500/35';
                  const opponent = isHome ? m.awayTeam : m.homeTeam;
                  const opponentLogo = isHome ? m.awayLogo : m.homeLogo;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        onClose();
                        onSelectMatch(m);
                      }}
                      className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2.5 hover:bg-[var(--bg-category-bar)]/50 transition-colors text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <span
                          className={`w-6 h-6 rounded-md border flex items-center justify-center font-mono text-[11px] font-extrabold shrink-0 ${badgeCls}`}
                        >
                          {result}
                        </span>
                        <span className="w-5 h-5 rounded-full bg-white border border-[var(--border-subtle)] p-0.5 flex items-center justify-center shrink-0">
                          <TeamLogo
                            src={opponentLogo || findKtffTeamLogo(opponent)}
                            alt={opponent}
                            imgClassName="w-full h-full object-contain rounded-full"
                            shieldClassName="w-3 h-3 text-zinc-400"
                          />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-[var(--text-main)] truncate">
                            <span className="text-[var(--text-muted)] mr-1">
                              {isHome ? '(E)' : '(D)'}
                            </span>
                            {opponent}
                          </p>
                          <p className="text-[10.5px] text-[var(--text-muted)] truncate">
                            {m.dateLabel || m.shortDate || 'Tamamlandı'}
                          </p>
                        </div>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-[var(--bg-category-bar)] border border-[var(--border-subtle)] font-mono text-xs font-bold text-[var(--text-main)] tabular-nums shrink-0">
                        {m.homeScore} : {m.awayScore}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return createPortal(modalNode, document.body);
};
