import React, { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { Calendar, Download, History, X } from 'lucide-react';
import type { KtffMatchItem, KtffStandingRow } from '../types';
import {
  computeStandingsFromMatches,
  getMatchSortTimestamp,
  isUnknownMatchTime,
} from '../data/supabaseMatches';
import { findKtffTeamLogo } from '../data/ktffStaticData';
import { normalizeFavoriteTeamName } from '../utils/favoriteTeam';
import { TeamLogo } from './TeamLogo';

interface MatchComparisonModalProps {
  match: KtffMatchItem | null;
  allMatches: KtffMatchItem[];
  standingsByLeague: Record<string, KtffStandingRow[]>;
  onClose: () => void;
  onOpenScoreCard: (match: KtffMatchItem) => void;
}

interface TeamFormBadge {
  matchId: string;
  result: 'G' | 'B' | 'M';
  tooltip: string;
}

interface TeamComparisonStats {
  rank: number | null;
  points: number | null;
  form: TeamFormBadge[];
  goalsForAvg: string;
  goalsAgainstAvg: string;
  sampleMatches: number;
}

function getLeagueDivisionTier(slug?: string): string {
  const s = (slug || '').toLowerCase();
  if (!s) return 'senior';
  if (s.includes('u17') || s.includes('u-17')) return 'u17';
  if (s.includes('u15') || s.includes('u-15')) return 'u15';
  if (s.includes('a2')) return 'a2';
  if (s.includes('kadin') || s.includes('women')) return 'women';
  if (s.includes('btm')) return 'btm';
  return 'senior';
}

function isCompletedWithScore(m: KtffMatchItem): boolean {
  if (!m.isPlayed || m.isLive || m.isHalfTime) return false;
  const hs = Number(m.homeScore);
  const as = Number(m.awayScore);
  return Number.isFinite(hs) && Number.isFinite(as);
}

function findTeamStanding(
  teamName: string,
  leagueSlug: string | undefined,
  standingsByLeague: Record<string, KtffStandingRow[]>,
  allMatches: KtffMatchItem[]
): KtffStandingRow | null {
  const target = normalizeFavoriteTeamName(teamName);
  if (!target) return null;

  if (leagueSlug && Array.isArray(standingsByLeague[leagueSlug])) {
    const found = standingsByLeague[leagueSlug].find(
      (row) => normalizeFavoriteTeamName(row.team) === target
    );
    if (found) return found;
  }

  if (leagueSlug) {
    const leagueMatches = allMatches.filter((m) => m.leagueSlug === leagueSlug);
    if (leagueMatches.some(isCompletedWithScore)) {
      const computed = computeStandingsFromMatches(leagueMatches);
      const found = computed.find((row) => normalizeFavoriteTeamName(row.team) === target);
      if (found) return found;
    }
  }

  return null;
}

function computeTeamStats(
  teamName: string,
  leagueSlug: string | undefined,
  allMatches: KtffMatchItem[],
  standingsByLeague: Record<string, KtffStandingRow[]>
): TeamComparisonStats {
  const target = normalizeFavoriteTeamName(teamName);
  const targetTier = getLeagueDivisionTier(leagueSlug);
  const standing = findTeamStanding(teamName, leagueSlug, standingsByLeague, allMatches);

  const completedMatches = allMatches
    .filter((m) => {
      if (!isCompletedWithScore(m)) return false;
      if (getLeagueDivisionTier(m.leagueSlug) !== targetTier) return false;
      const h = normalizeFavoriteTeamName(m.homeTeam);
      const a = normalizeFavoriteTeamName(m.awayTeam);
      return h === target || a === target;
    })
    .sort((a, b) => getMatchSortTimestamp(b) - getMatchSortTimestamp(a));

  const leagueCompleted = leagueSlug
    ? completedMatches.filter((m) => m.leagueSlug === leagueSlug)
    : completedMatches;
  const statsPool = leagueCompleted.length > 0 ? leagueCompleted : completedMatches;

  // Last 5 completed matches sorted newest -> oldest
  const form: TeamFormBadge[] = statsPool.slice(0, 5).map((m) => {
    const isHome = normalizeFavoriteTeamName(m.homeTeam) === target;
    const hs = Number(m.homeScore);
    const as = Number(m.awayScore);
    const gf = isHome ? hs : as;
    const ga = isHome ? as : hs;
    const result: 'G' | 'B' | 'M' = gf > ga ? 'G' : gf < ga ? 'M' : 'B';
    const opponent = isHome ? m.awayTeam : m.homeTeam;
    const datePart = m.shortDate || m.dateLabel || '';
    return {
      matchId: m.id,
      result,
      tooltip: `${opponent} (${hs}-${as})${datePart ? ` · ${datePart}` : ''}`,
    };
  });

  let goalsForAvg = '—';
  let goalsAgainstAvg = '—';
  let sampleMatches = statsPool.length;

  if (standing && standing.played > 0 && standing.played >= statsPool.length) {
    goalsForAvg = (standing.gf / standing.played).toFixed(1);
    goalsAgainstAvg = (standing.ga / standing.played).toFixed(1);
    sampleMatches = standing.played;
  } else if (statsPool.length > 0) {
    let totalGf = 0;
    let totalGa = 0;
    for (const m of statsPool) {
      const isHome = normalizeFavoriteTeamName(m.homeTeam) === target;
      const hs = Number(m.homeScore);
      const as = Number(m.awayScore);
      totalGf += isHome ? hs : as;
      totalGa += isHome ? as : hs;
    }
    goalsForAvg = (totalGf / statsPool.length).toFixed(1);
    goalsAgainstAvg = (totalGa / statsPool.length).toFixed(1);
  }

  return {
    rank: standing ? standing.rank : null,
    points: standing ? standing.points : null,
    form,
    goalsForAvg,
    goalsAgainstAvg,
    sampleMatches,
  };
}

export const MatchGeneralSummaryContent: React.FC<{
  match: KtffMatchItem;
  allMatches: KtffMatchItem[];
  standingsByLeague: Record<string, KtffStandingRow[]>;
}> = ({ match, allMatches, standingsByLeague }) => {
  const homeStats = useMemo(
    () => computeTeamStats(match.homeTeam, match.leagueSlug, allMatches, standingsByLeague),
    [match, allMatches, standingsByLeague]
  );

  const awayStats = useMemo(
    () => computeTeamStats(match.awayTeam, match.leagueSlug, allMatches, standingsByLeague),
    [match, allMatches, standingsByLeague]
  );

  const h2hMatches = useMemo(() => {
    const homeNorm = normalizeFavoriteTeamName(match.homeTeam);
    const awayNorm = normalizeFavoriteTeamName(match.awayTeam);
    const targetTier = getLeagueDivisionTier(match.leagueSlug);
    const currentTs = getMatchSortTimestamp(match);

    return allMatches
      .filter((m) => {
        if (String(m.id) === String(match.id)) return false;
        if (!isCompletedWithScore(m)) return false;
        if (getLeagueDivisionTier(m.leagueSlug) !== targetTier) return false;
        const mHome = normalizeFavoriteTeamName(m.homeTeam);
        const mAway = normalizeFavoriteTeamName(m.awayTeam);
        const samePair =
          (mHome === homeNorm && mAway === awayNorm) ||
          (mHome === awayNorm && mAway === homeNorm);
        if (!samePair) return false;
        if (match.isPlayed && currentTs > 0) {
          const mTs = getMatchSortTimestamp(m);
          if (mTs > 0 && mTs > currentTs) return false;
        }
        return true;
      })
      .sort((a, b) => getMatchSortTimestamp(b) - getMatchSortTimestamp(a));
  }, [match, allMatches]);

  const renderFormRow = (badges: TeamFormBadge[]) => {
    if (badges.length === 0) {
      return <span className="text-sm font-mono text-[var(--text-muted)]">—</span>;
    }
    return (
      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {badges.map((b) => {
          const badgeClass =
            b.result === 'G'
              ? 'bg-emerald-600 text-white'
              : b.result === 'M'
                ? 'bg-red-600 text-white'
                : 'bg-zinc-500 text-white';
          return (
            <span
              key={b.matchId}
              title={b.tooltip}
              className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-[11px] font-bold font-mono tabular-nums ${badgeClass}`}
            >
              {b.result}
            </span>
          );
        })}
      </div>
    );
  };

  return (
    <div className="space-y-3">
      {/* a) League Rank & Points */}
      <div className="rounded-[12px] border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.03] p-3.5">
        <p className="text-[11.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 text-center mb-2">
          Lig Sırası &amp; Puan
        </p>
        <div className="grid grid-cols-2 gap-3 items-center text-center">
          <div className="pr-2 border-r border-zinc-200 dark:border-white/[0.08]">
            <span className="font-mono text-sm sm:text-base font-bold text-zinc-950 dark:text-white tabular-nums">
              {homeStats.rank !== null && homeStats.points !== null
                ? `${homeStats.rank}. Sıra · ${homeStats.points} P`
                : '—'}
            </span>
          </div>
          <div className="pl-2">
            <span className="font-mono text-sm sm:text-base font-bold text-zinc-950 dark:text-white tabular-nums">
              {awayStats.rank !== null && awayStats.points !== null
                ? `${awayStats.rank}. Sıra · ${awayStats.points} P`
                : '—'}
            </span>
          </div>
        </div>
      </div>

      {/* b) Last 5 Completed Form */}
      <div className="rounded-[12px] border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.03] p-3.5">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">En yeni</span>
          <p className="text-[11.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 text-center">
            Son 5 Tamamlanan Maç Formu
          </p>
          <span className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">Eski</span>
        </div>
        <div className="grid grid-cols-2 gap-3 items-center">
          <div className="pr-2 border-r border-zinc-200 dark:border-white/[0.08] flex justify-center">
            {renderFormRow(homeStats.form)}
          </div>
          <div className="pl-2 flex justify-center">
            {renderFormRow(awayStats.form)}
          </div>
        </div>
      </div>

      {/* c) Goals Scored & Conceded Per Match */}
      <div className="rounded-[12px] border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.03] p-3.5">
        <p className="text-[11.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 text-center mb-2">
          Maç Başına Gol Ortalaması (Atılan / Yenilen)
        </p>
        <div className="grid grid-cols-2 gap-3 text-center">
          <div className="pr-2 border-r border-zinc-200 dark:border-white/[0.08] space-y-1">
            <div className="flex items-center justify-center gap-2 font-mono text-sm sm:text-base font-bold tabular-nums">
              <span className="text-emerald-600 dark:text-emerald-400">
                {homeStats.goalsForAvg}
              </span>
              <span className="text-zinc-400 dark:text-zinc-500">/</span>
              <span className="text-rose-600 dark:text-rose-400">
                {homeStats.goalsAgainstAvg}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              {homeStats.sampleMatches > 0 ? `${homeStats.sampleMatches} maç` : 'Veri yok'}
            </p>
          </div>

          <div className="pl-2 space-y-1">
            <div className="flex items-center justify-center gap-2 font-mono text-sm sm:text-base font-bold tabular-nums">
              <span className="text-emerald-600 dark:text-emerald-400">
                {awayStats.goalsForAvg}
              </span>
              <span className="text-zinc-400 dark:text-zinc-500">/</span>
              <span className="text-rose-600 dark:text-rose-400">
                {awayStats.goalsAgainstAvg}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
              {awayStats.sampleMatches > 0 ? `${awayStats.sampleMatches} maç` : 'Veri yok'}
            </p>
          </div>
        </div>
      </div>

      {/* d) Head-to-Head History */}
      <div className="rounded-[12px] border border-zinc-200/80 dark:border-white/[0.08] bg-zinc-50/70 dark:bg-white/[0.03] p-3.5">
        <div className="flex items-center justify-center gap-1.5 mb-2.5">
          <History className="w-3.5 h-3.5 text-[var(--accent-text)]" />
          <p className="text-[11.5px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
            Önceki Karşılaşmalar
          </p>
        </div>

        {h2hMatches.length === 0 ? (
          <p className="text-center text-[13px] text-zinc-500 dark:text-zinc-400 py-1.5">
            Kayıtlı önceki maç bulunamadı
          </p>
        ) : (
          <div className="space-y-1.5">
            {h2hMatches.map((prev) => (
              <div
                key={prev.id}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-zinc-200/80 dark:border-white/[0.07] bg-white dark:bg-[#141720] text-xs"
              >
                <span className="inline-flex items-center gap-1 text-[11.5px] text-zinc-500 dark:text-zinc-400 shrink-0 tabular-nums">
                  <Calendar className="w-3 h-3" />
                  <span>{prev.shortDate || prev.dateLabel || '—'}</span>
                </span>
                <span className="min-w-0 truncate text-right font-medium text-zinc-900 dark:text-zinc-100">
                  {prev.homeTeam}{' '}
                  <strong className="font-mono font-extrabold text-[var(--accent-text)] tabular-nums mx-1">
                    {prev.homeScore} - {prev.awayScore}
                  </strong>{' '}
                  {prev.awayTeam}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export const MatchComparisonModal: React.FC<MatchComparisonModalProps> = ({
  match,
  allMatches,
  standingsByLeague,
  onClose,
  onOpenScoreCard,
}) => {
  useEffect(() => {
    if (!match) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [match, onClose]);

  if (!match) return null;

  const isLive = Boolean(match.isLive);
  const isHalfTime = Boolean(match.isHalfTime);
  const isFinished = Boolean(match.isPlayed && !isLive && !isHalfTime);
  const hasScore = isLive || isHalfTime || isFinished;
  const homeLogo = findKtffTeamLogo(match.homeTeam) || match.homeLogo;
  const awayLogo = findKtffTeamLogo(match.awayTeam) || match.awayLogo;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${match.homeTeam} - ${match.awayTeam} genel özeti`}
      onClick={onClose}
      className="fixed inset-0 z-[75] flex items-center justify-center bg-black/70 p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] overflow-hidden my-auto"
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[var(--bg-category-bar)] border-b border-[var(--border-subtle)]">
          <div className="min-w-0">
            <p className="text-[12.5px] font-bold text-[var(--accent-text)] uppercase tracking-wider truncate">
              Genel Özet
            </p>
            <p className="text-[12.5px] text-[var(--text-muted)] truncate">
              {match.leagueName || 'KTFF'}
              {match.shortDate || match.dateLabel ? ` · ${match.shortDate || match.dateLabel}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 max-h-[78dvh] overflow-y-auto">
          <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] p-4">
            <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
              <div className="flex flex-col items-center text-center min-w-0">
                <TeamLogo
                  src={homeLogo}
                  alt={match.homeTeam}
                  imgClassName="w-12 h-12 rounded-full object-contain bg-white p-1 border border-[var(--border-subtle)] shrink-0"
                  shieldClassName="w-8 h-8 text-[var(--text-muted)] shrink-0"
                />
                <p className="mt-2 font-display text-sm font-bold text-[var(--text-main)] leading-snug line-clamp-2">
                  {match.homeTeam}
                </p>
              </div>
              <div className="flex flex-col items-center justify-center shrink-0">
                <div className="px-4 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] font-mono text-lg sm:text-xl font-extrabold tabular-nums text-[var(--text-main)] whitespace-nowrap">
                  {hasScore
                    ? `${match.homeScore} : ${match.awayScore}`
                    : isUnknownMatchTime(match.time)
                      ? 'VS'
                      : match.time}
                </div>
              </div>
              <div className="flex flex-col items-center text-center min-w-0">
                <TeamLogo
                  src={awayLogo}
                  alt={match.awayTeam}
                  imgClassName="w-12 h-12 rounded-full object-contain bg-white p-1 border border-[var(--border-subtle)] shrink-0"
                  shieldClassName="w-8 h-8 text-[var(--text-muted)] shrink-0"
                />
                <p className="mt-2 font-display text-sm font-bold text-[var(--text-main)] leading-snug line-clamp-2">
                  {match.awayTeam}
                </p>
              </div>
            </div>
          </div>

          <MatchGeneralSummaryContent
            match={match}
            allMatches={allMatches}
            standingsByLeague={standingsByLeague}
          />
        </div>

        <div className="px-4 sm:px-5 py-3.5 bg-[var(--bg-category-bar)] border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-end gap-2">
          {isFinished && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenScoreCard(match);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Skor Kartı İndir</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-main)] cursor-pointer"
          >
            Kapat
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
