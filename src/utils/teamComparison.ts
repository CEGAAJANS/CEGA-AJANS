import type { KtffMatchItem, KtffStandingRow } from '../types';
import {
  computeStandingsFromMatches,
  getMatchSortTimestamp,
} from '../data/supabaseMatches';
import { normalizeFavoriteTeamName } from './favoriteTeam';

export interface TeamFormBadge {
  matchId: string;
  result: 'G' | 'B' | 'M';
  tooltip: string;
}

export interface TeamComparisonStats {
  rank: number | null;
  points: number | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  winRatePct: number | null;
  form: TeamFormBadge[];
  goalsForAvg: string;
  goalsAgainstAvg: string;
  goalsForAvgNum: number;
  goalsAgainstAvgNum: number;
  sampleMatches: number;
  leagueSlug?: string;
}

export function getLeagueDivisionTier(slug?: string): string {
  const s = (slug || '').toLowerCase();
  if (!s) return 'senior';
  if (s.includes('u17') || s.includes('u-17')) return 'u17';
  if (s.includes('u15') || s.includes('u-15')) return 'u15';
  if (s.includes('a2')) return 'a2';
  if (s.includes('kadin') || s.includes('women')) return 'women';
  if (s.includes('btm')) return 'btm';
  return 'senior';
}

export function isCompletedWithScore(m: KtffMatchItem): boolean {
  if (!m.isPlayed || m.isLive || m.isHalfTime) return false;
  const hs = Number(m.homeScore);
  const as = Number(m.awayScore);
  return Number.isFinite(hs) && Number.isFinite(as);
}

const SENIOR_PRIORITY_SLUGS = [
  'aksa-super-lig-163',
  'aksa-1lig-164',
  'digiturk-kibris-btm-1lig-kirmizi-grup',
  'digiturk-kibris-btm-1lig-beyaz-grup',
];

export function findTeamStanding(
  teamName: string,
  leagueSlug: string | undefined,
  standingsByLeague: Record<string, KtffStandingRow[]>,
  allMatches: KtffMatchItem[]
): { row: KtffStandingRow; leagueSlug: string } | null {
  const target = normalizeFavoriteTeamName(teamName);
  if (!target) return null;

  if (leagueSlug && Array.isArray(standingsByLeague[leagueSlug])) {
    const found = standingsByLeague[leagueSlug].find(
      (row) => normalizeFavoriteTeamName(row.team) === target
    );
    if (found) return { row: found, leagueSlug };
  }

  if (leagueSlug) {
    const leagueMatches = allMatches.filter((m) => m.leagueSlug === leagueSlug);
    if (leagueMatches.some(isCompletedWithScore)) {
      const computed = computeStandingsFromMatches(leagueMatches);
      const found = computed.find((row) => normalizeFavoriteTeamName(row.team) === target);
      if (found) return { row: found, leagueSlug };
    }
  }

  // Fallback: search across all standings prioritizing senior divisions
  const allSlugs = [
    ...SENIOR_PRIORITY_SLUGS,
    ...Object.keys(standingsByLeague).filter((s) => !SENIOR_PRIORITY_SLUGS.includes(s)),
  ];
  for (const slug of allSlugs) {
    const rows = standingsByLeague[slug];
    if (!Array.isArray(rows)) continue;
    const found = rows.find((row) => normalizeFavoriteTeamName(row.team) === target);
    if (found) return { row: found, leagueSlug: slug };
  }

  return null;
}

export function computeTeamComparisonStats(
  teamName: string,
  leagueSlug: string | undefined,
  allMatches: KtffMatchItem[],
  standingsByLeague: Record<string, KtffStandingRow[]>
): TeamComparisonStats {
  const target = normalizeFavoriteTeamName(teamName);
  const standingResult = findTeamStanding(teamName, leagueSlug, standingsByLeague, allMatches);
  const resolvedSlug = leagueSlug || standingResult?.leagueSlug;
  const targetTier = resolvedSlug ? getLeagueDivisionTier(resolvedSlug) : null;

  const completedMatches = allMatches
    .filter((m) => {
      if (!isCompletedWithScore(m)) return false;
      if (targetTier && getLeagueDivisionTier(m.leagueSlug) !== targetTier) return false;
      const h = normalizeFavoriteTeamName(m.homeTeam);
      const a = normalizeFavoriteTeamName(m.awayTeam);
      return h === target || a === target;
    })
    .sort((a, b) => getMatchSortTimestamp(b) - getMatchSortTimestamp(a));

  const leagueCompleted = resolvedSlug
    ? completedMatches.filter((m) => m.leagueSlug === resolvedSlug)
    : completedMatches;
  const statsPool = leagueCompleted.length > 0 ? leagueCompleted : completedMatches;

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

  const standing = standingResult?.row || null;
  let goalsForAvg = '—';
  let goalsAgainstAvg = '—';
  let goalsForAvgNum = 0;
  let goalsAgainstAvgNum = 0;
  let played = 0;
  let won = 0;
  let drawn = 0;
  let lost = 0;

  if (standing && standing.played > 0 && standing.played >= statsPool.length) {
    goalsForAvgNum = standing.gf / standing.played;
    goalsAgainstAvgNum = standing.ga / standing.played;
    goalsForAvg = goalsForAvgNum.toFixed(1);
    goalsAgainstAvg = goalsAgainstAvgNum.toFixed(1);
    played = standing.played;
    won = standing.won;
    drawn = standing.drawn;
    lost = standing.lost;
  } else if (statsPool.length > 0) {
    let totalGf = 0;
    let totalGa = 0;
    for (const m of statsPool) {
      const isHome = normalizeFavoriteTeamName(m.homeTeam) === target;
      const hs = Number(m.homeScore);
      const as = Number(m.awayScore);
      const gf = isHome ? hs : as;
      const ga = isHome ? as : hs;
      totalGf += gf;
      totalGa += ga;
      if (gf > ga) won += 1;
      else if (gf < ga) lost += 1;
      else drawn += 1;
    }
    played = statsPool.length;
    goalsForAvgNum = totalGf / statsPool.length;
    goalsAgainstAvgNum = totalGa / statsPool.length;
    goalsForAvg = goalsForAvgNum.toFixed(1);
    goalsAgainstAvg = goalsAgainstAvgNum.toFixed(1);
  }

  const winRatePct = played > 0 ? Math.round((won / played) * 100) : null;

  return {
    rank: standing ? standing.rank : null,
    points: standing ? standing.points : null,
    played,
    won,
    drawn,
    lost,
    winRatePct,
    form,
    goalsForAvg,
    goalsAgainstAvg,
    goalsForAvgNum,
    goalsAgainstAvgNum,
    sampleMatches: played,
    leagueSlug: resolvedSlug,
  };
}

export function findHeadToHeadMatches(
  teamA: string,
  teamB: string,
  allMatches: KtffMatchItem[],
  excludeMatchId?: string,
  maxSortTs?: number,
  restrictDivisionTier?: string
): KtffMatchItem[] {
  const normA = normalizeFavoriteTeamName(teamA);
  const normB = normalizeFavoriteTeamName(teamB);
  if (!normA || !normB || normA === normB) return [];

  return allMatches
    .filter((m) => {
      if (excludeMatchId && String(m.id) === String(excludeMatchId)) return false;
      if (!isCompletedWithScore(m)) return false;
      if (restrictDivisionTier && getLeagueDivisionTier(m.leagueSlug) !== restrictDivisionTier) {
        return false;
      }
      const mHome = normalizeFavoriteTeamName(m.homeTeam);
      const mAway = normalizeFavoriteTeamName(m.awayTeam);
      const samePair =
        (mHome === normA && mAway === normB) || (mHome === normB && mAway === normA);
      if (!samePair) return false;
      if (typeof maxSortTs === 'number' && maxSortTs > 0) {
        const mTs = getMatchSortTimestamp(m);
        if (mTs > 0 && mTs > maxSortTs) return false;
      }
      return true;
    })
    .sort((a, b) => getMatchSortTimestamp(b) - getMatchSortTimestamp(a));
}
