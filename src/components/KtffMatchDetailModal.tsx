import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Bell,
  BellRing,
  Building2,
  Calendar,
  Check,
  Clock,
  Hash,
  MapPin,
  RefreshCw,
  Shield,
  Trophy,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import type {
  KtffLineupPlayer,
  KtffMatchDetail,
  KtffMatchItem,
  KtffMatchTimelineEvent,
  KtffTeamLineup,
} from '../types';
import {
  buildMatchDetailFromMatch,
  extractNumericMinute,
  fetchMatchByIdFromSupabase,
  getCupMatchDisplayMeta,
  getMatchSortTimestamp,
  isExtraTimeGoalMinute,
  isShootoutEvent,
  isShootoutMissedEvent,
  isUnknownMatchTime,
} from '../data/supabaseMatches';
import {
  isMatchWithinMinutesOfStarting,
  isReminderDisabledLeague,
} from '../utils/matchReminders';
import { findKtffTeamLogo } from '../data/ktffStaticData';
import { TeamLogo } from './TeamLogo';
import { SoccerBallIcon } from './SoccerBallIcon';
import { translateMatchStatus, useLanguage } from '../lib/i18n';

interface KtffMatchDetailModalProps {
  match: KtffMatchItem | null;
  allMatches?: KtffMatchItem[];
  hasReminder?: boolean;
  onToggleReminder?: (match: KtffMatchItem, minutesBefore?: number) => void;
  onClose: () => void;
  onOpenLeagueStandings?: (leagueSlug?: string) => void;
}

type DetailTab = 'events' | 'lineups' | 'info';

interface TeamFormEntry {
  result: 'G' | 'B' | 'M' | '-';
  tooltip?: string;
}

function normalizeTeamKey(name: string): string {
  return name
    .toLocaleLowerCase('tr-TR')
    .replace(/\s+/g, ' ')
    .trim();
}

function computeTeamRecentForm(
  teamName: string,
  currentMatchId: string,
  explicitForm: string[] | undefined,
  allMatches: KtffMatchItem[],
  lang: 'tr' | 'en'
): TeamFormEntry[] {
  const normalizedTarget = normalizeTeamKey(teamName);
  const results: TeamFormEntry[] = [];

  if (normalizedTarget && allMatches.length > 0) {
    const played = allMatches
      .filter((m) => {
        if (!m.isPlayed || m.isLive) return false;
        if (String(m.id) === String(currentMatchId)) return false;
        const h = normalizeTeamKey(m.homeTeam);
        const a = normalizeTeamKey(m.awayTeam);
        return h === normalizedTarget || a === normalizedTarget;
      })
      .sort((a, b) => getMatchSortTimestamp(a) - getMatchSortTimestamp(b))
      .slice(-5);

    for (const m of played) {
      const hs = Number(m.homeScore);
      const as = Number(m.awayScore);
      if (!Number.isFinite(hs) || !Number.isFinite(as)) continue;
      const isHome = normalizeTeamKey(m.homeTeam) === normalizedTarget;
      const teamGoals = isHome ? hs : as;
      const oppGoals = isHome ? as : hs;
      const res: 'G' | 'B' | 'M' =
        teamGoals > oppGoals ? 'G' : teamGoals < oppGoals ? 'M' : 'B';
      const outcomeLabel =
        res === 'G'
          ? lang === 'en'
            ? 'Win'
            : 'Galibiyet'
          : res === 'M'
            ? lang === 'en'
              ? 'Loss'
              : 'Mağlubiyet'
            : lang === 'en'
              ? 'Draw'
              : 'Beraberlik';
      const datePart = m.shortDate || m.dateLabel?.split(',')[0]?.trim() || '';
      results.push({
        result: res,
        tooltip: `${outcomeLabel} · ${m.homeTeam} ${hs} - ${as} ${m.awayTeam}${
          datePart ? ` (${datePart})` : ''
        }`,
      });
    }
  }

  // Fallback to explicit form from detail if no matches found in DB pool
  if (results.length === 0 && explicitForm && explicitForm.length > 0) {
    for (const raw of explicitForm.slice(-5)) {
      const upper = raw.trim().toUpperCase();
      const mapped: 'G' | 'B' | 'M' =
        upper === 'G' || upper === 'W'
          ? 'G'
          : upper === 'M' || upper === 'L'
            ? 'M'
            : 'B';
      results.push({ result: mapped });
    }
  }

  return results;
}

export const KtffMatchDetailModal: React.FC<KtffMatchDetailModalProps> = ({
  match,
  allMatches = [],
  hasReminder = false,
  onToggleReminder,
  onClose,
  onOpenLeagueStandings,
}) => {
  const { lang, t } = useLanguage();
  const [detail, setDetail] = useState<KtffMatchDetail | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [activeTab, setActiveTab] = useState<DetailTab>('events');
  const [minutesBefore, setMinutesBefore] = useState<number>(30);

  const resolvedMatchId = React.useMemo(() => {
    if (!match) return '';
    return String(match.id || '');
  }, [match]);

  const matchRef = React.useRef<KtffMatchItem | null>(match);
  matchRef.current = match;

  const fetchMatchDetail = useCallback(async (id: string) => {
    const currentMatch = matchRef.current;
    if (!id && !currentMatch) return;
    setLoading(true);
    setError('');
    try {
      const freshMatch = id ? await fetchMatchByIdFromSupabase(id) : null;
      const target = freshMatch || currentMatch;
      if (target) {
        setDetail(buildMatchDetailFromMatch(target));
      }
    } catch (err) {
      if (currentMatch) {
        setDetail(buildMatchDetailFromMatch(currentMatch));
      } else {
        setError(err instanceof Error ? err.message : 'Maç detayları yüklenemedi.');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Sync modal immediately whenever real-time match prop updates
  useEffect(() => {
    if (!match) {
      setDetail(null);
      setError('');
      return;
    }
    setDetail(buildMatchDetailFromMatch(match));
    setError('');
  }, [match]);

  // Reset tab and fetch latest stadium, referees, lineups, and events from Supabase when opening a match
  useEffect(() => {
    if (!match?.id) return;
    setActiveTab('events');
    void fetchMatchDetail(String(match.id));
  }, [match?.id, fetchMatchDetail]);

  useEffect(() => {
    if (!match) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [match, onClose]);

  if (!match) return null;

  const homeTeam = detail?.homeTeam || match.homeTeam;
  const awayTeam = detail?.awayTeam || match.awayTeam;
  const homeLogo = findKtffTeamLogo(homeTeam) || detail?.homeLogo || match.homeLogo;
  const awayLogo = findKtffTeamLogo(awayTeam) || detail?.awayLogo || match.awayLogo;
  const isLive = detail?.isLive ?? match.isLive;
  const isPlayed = detail?.isPlayed ?? match.isPlayed;
  const isHalfTime = Boolean(match.isHalfTime);
  const displayTime = isUnknownMatchTime(match.time) ? '--:--' : match.time;
  const displayTimeDetail = isUnknownMatchTime(match.time) ? 'Saati Belirlenecek' : match.time;
  const rawHomeScore = detail?.homeScore ?? match.homeScore ?? '';
  const rawAwayScore = detail?.awayScore ?? match.awayScore ?? '';
  const cupMeta = getCupMatchDisplayMeta({
    homeScore: rawHomeScore,
    awayScore: rawAwayScore,
    regularScoreText: detail?.regularScoreText ?? match.regularScoreText,
    penaltyScoreText: detail?.penaltyScoreText ?? match.penaltyScoreText,
    status: detail?.statusLabel || match.status,
    minute: match.minute,
    leagueName: detail?.leagueLabel || match.leagueName,
    leagueSlug: match.leagueSlug,
    isPlayed,
    isLive,
    isHalfTime,
    events: detail?.events || match.events,
  });
  const regularScoreText = cupMeta.regularScoreText;
  const penaltyScoreText = cupMeta.penaltyScoreText;
  const statusNorm = (detail?.statusLabel || match.status || '')
    .toLocaleLowerCase('tr-TR')
    .trim();
  const minuteNorm = (match.minute || '').toLocaleLowerCase('tr-TR').trim();
  const isPenaltyMatch = cupMeta.isPenalty;
  const isExtraTimeMatch = cupMeta.isExtraTime;
  const cornerBadgeText =
    isExtraTimeMatch && !isPenaltyMatch ? t('extraTimeBadge') : '';
  const winnerSide = cupMeta.winnerSide;

  const scoreDisplay =
    isPlayed || isLive
      ? `${rawHomeScore || '0'} - ${rawAwayScore || '0'}`
      : displayTime || 'vs';
  const isExtraTimeHalfTime =
    isHalfTime &&
    (statusNorm.includes('uzatma') || minuteNorm.includes('uzatma') || statusNorm === 'uzt iy');
  const statusText = isExtraTimeHalfTime
    ? `${t('extraTimeBreak')} (${t('extraTimeBreakShort')})`
    : isHalfTime
      ? `${t('halfTime')} (${t('halfTimeShort')})`
      : isLive
        ? match.minute || t('liveBadge')
        : isPlayed
          ? translateMatchStatus(detail?.statusLabel || match.status || t('fullTime'), lang)
          : detail?.statusLabel
            ? translateMatchStatus(detail.statusLabel, lang)
            : t('scheduled');

  const resolvedStadium = detail?.venue?.stadium || match.stadium || '';
  const resolvedReferees =
    detail?.officials && detail.officials.length > 0
      ? detail.officials
      : match.referees && match.referees.length > 0
        ? match.referees
        : match.officials || [];

  const homeLineup: KtffTeamLineup = detail?.lineups?.home ||
    match.lineups?.home || {
      teamName: homeTeam,
      logoUrl: homeLogo,
      starting: [],
      substitutes: [],
      staff: [],
    };
  const awayLineup: KtffTeamLineup = detail?.lineups?.away ||
    match.lineups?.away || {
      teamName: awayTeam,
      logoUrl: awayLogo,
      starting: [],
      substitutes: [],
      staff: [],
    };

  const homeLineupCount =
    homeLineup.starting.length + homeLineup.substitutes.length + homeLineup.staff.length;
  const awayLineupCount =
    awayLineup.starting.length + awayLineup.substitutes.length + awayLineup.staff.length;
  const hasLineups = homeLineupCount > 0 || awayLineupCount > 0;
  const totalPlayersCount =
    homeLineup.starting.length +
    homeLineup.substitutes.length +
    awayLineup.starting.length +
    awayLineup.substitutes.length;

  const homeFormEntries = computeTeamRecentForm(
    homeTeam,
    resolvedMatchId,
    detail?.homeForm,
    allMatches,
    lang
  );
  const awayFormEntries = computeTeamRecentForm(
    awayTeam,
    resolvedMatchId,
    detail?.awayForm,
    allMatches,
    lang
  );

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-3 sm:p-6 bg-black/80 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`${homeTeam} - ${awayTeam} Maç Detayı`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-3xl max-h-[90dvh] my-auto flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#171922] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="shrink-0 px-4 sm:px-6 py-3.5 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#1E212B] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <Trophy className="w-4 h-4 text-accent shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-zinc-900 dark:text-accent truncate">
                {detail?.leagueLabel || match.leagueName || 'Karşılaşma Merkezi'}
              </p>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-300 truncate">
                {detail?.dateTimeLabel ||
                  [match.dateLabel || '', displayTimeDetail].filter(Boolean).join(' · ')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {resolvedMatchId && (
              <button
                type="button"
                onClick={() => fetchMatchDetail(resolvedMatchId)}
                title="Verileri yenile"
                aria-label="Maç verilerini yenile"
                className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#252834] text-zinc-600 dark:text-zinc-300 hover:text-accent hover:border-accent/50 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Kapat"
              className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#252834] text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scoreboard Hero */}
        <div className="shrink-0 px-4 sm:px-6 py-4 sm:py-5 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-100/70 dark:bg-[#13151C]">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-5">
            {/* Home Team */}
            <div className="flex flex-col items-center text-center gap-2 min-w-0">
              <div className="relative inline-flex">
                <TeamLogo
                  src={homeLogo}
                  alt={homeTeam}
                  imgClassName={`w-12 h-12 sm:w-14 sm:h-14 rounded-full object-contain bg-white/95 p-1 shadow ${
                    winnerSide === 'home'
                      ? 'border-2 border-amber-400 ring-2 ring-amber-400/30'
                      : 'border border-zinc-200 dark:border-transparent'
                  }`}
                  shieldWrapperClassName="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-zinc-200 dark:bg-[#232632] border border-zinc-300 dark:border-zinc-700/80 flex items-center justify-center"
                  shieldClassName="w-6 h-6 text-zinc-500 dark:text-zinc-300"
                />
                {winnerSide === 'home' && (
                  <span
                    title={t('winnerBadgeLabel')}
                    aria-label={t('winnerBadgeLabel')}
                    className="absolute -top-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-amber-400 text-zinc-950 border-2 border-zinc-100 dark:border-[#13151C] shadow flex items-center justify-center"
                  >
                    <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[3]" />
                  </span>
                )}
              </div>
              <span className="font-display text-xs sm:text-sm font-bold text-zinc-950 dark:text-white leading-snug break-words">
                {homeTeam}
              </span>
              <TeamFormStrip entries={homeFormEntries} lang={lang} />
              {winnerSide && (
                <div className="min-h-[24px] flex items-center justify-center">
                  {winnerSide === 'home' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-500/15 dark:bg-accent/15 border border-amber-500/40 dark:border-accent/40 text-[9.5px] sm:text-[10px] font-extrabold tracking-wider uppercase text-amber-800 dark:text-accent whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-600 dark:bg-accent shrink-0" />
                      <span>{t('advancedRoundBadge')}</span>
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Score Center */}
            <div className="flex flex-col items-center shrink-0">
              {(isPlayed || isLive) && regularScoreText && (
                <div className="mb-2 inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-lg bg-white/90 dark:bg-[#1B1E28] border border-zinc-300 dark:border-zinc-700/80 text-[10.5px] sm:text-[11px] leading-none whitespace-nowrap shadow-2xs">
                  <span className="font-medium text-zinc-500 dark:text-zinc-400">
                    {t('regularTimeLabel')}
                  </span>
                  <span className="font-mono font-bold tabular-nums text-zinc-900 dark:text-white">
                    {regularScoreText}
                  </span>
                </div>
              )}

              {isPlayed || isLive ? (
                !isHalfTime && isPenaltyMatch ? (
                  <div className="inline-flex flex-col items-stretch overflow-hidden rounded-xl border border-amber-400/75 shadow-sm">
                    <span
                      className={`px-4 sm:px-6 py-1.5 sm:py-2 font-mono text-xl sm:text-3xl font-bold tabular-nums whitespace-nowrap text-center ${
                        isLive
                          ? 'bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300'
                          : 'bg-white dark:bg-[#0B0E16] text-zinc-950 dark:text-white'
                      }`}
                    >
                      {scoreDisplay}
                    </span>
                    <span className="px-3 py-0.5 sm:py-1 bg-amber-400 text-zinc-950 font-mono text-[11px] sm:text-xs font-extrabold tabular-nums whitespace-nowrap text-center tracking-wide">
                      {penaltyScoreText
                        ? `PEN. ${penaltyScoreText.replace(/\s*-\s*/, ' : ')}`
                        : t('penaltyBadge')}
                    </span>
                  </div>
                ) : (
                  <div className={`relative inline-flex ${cornerBadgeText && !regularScoreText ? 'mt-1.5' : ''}`}>
                    <span
                      className={`px-4 sm:px-6 py-1.5 sm:py-2.5 rounded-xl font-mono text-xl sm:text-3xl font-bold tabular-nums whitespace-nowrap ${
                        isHalfTime
                          ? 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/45'
                          : isLive
                            ? 'bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 border border-rose-500/40'
                            : 'bg-accent/15 text-zinc-950 dark:text-accent border border-accent/45'
                      }`}
                    >
                      {scoreDisplay}
                    </span>
                    {cornerBadgeText && !isHalfTime && (
                      <span
                        className={`absolute -top-2 -right-2 px-1.5 py-0.5 rounded-md text-[9.5px] sm:text-[10px] font-extrabold tracking-wider uppercase leading-none shadow-sm ring-2 ring-zinc-100 dark:ring-[#13151C] ${
                          isLive
                            ? 'bg-rose-600 text-white'
                            : 'bg-accent text-accent-fg'
                        }`}
                      >
                        {cornerBadgeText}
                      </span>
                    )}
                  </div>
                )
              ) : (
                <div className="px-4 sm:px-5 py-2 rounded-xl bg-white dark:bg-[#232632] border border-zinc-300 dark:border-zinc-700/80 flex flex-col items-center justify-center leading-none">
                  <span
                    title={isUnknownMatchTime(match.time) ? 'Maç saati henüz açıklanmadı' : undefined}
                    className="font-mono text-lg sm:text-2xl font-bold tabular-nums text-zinc-900 dark:text-white whitespace-nowrap"
                  >
                    {displayTime || 'vs'}
                  </span>
                  {(match.shortDate || match.dateLabel) && (
                    <span className="mt-1 text-[11px] font-semibold text-zinc-500 dark:text-zinc-300 whitespace-nowrap">
                      {match.shortDate || match.dateLabel?.split(',')[0].trim()}
                    </span>
                  )}
                </div>
              )}
              <span className="mt-2 text-[11px] sm:text-xs font-semibold text-zinc-700 dark:text-zinc-200 flex items-center gap-1.5">
                {isLive && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                      isHalfTime ? 'bg-amber-500' : 'bg-rose-500'
                    }`}
                  />
                )}
                <span>{statusText}</span>
              </span>
              {resolvedStadium && (
                <span className="mt-1 inline-flex items-center gap-1 text-[11px] text-zinc-500 dark:text-zinc-300 max-w-[180px] sm:max-w-[260px] truncate">
                  <MapPin className="w-3 h-3 text-zinc-500 dark:text-zinc-300 shrink-0" />
                  <span className="truncate">{resolvedStadium}</span>
                </span>
              )}
            </div>

            {/* Away Team */}
            <div className="flex flex-col items-center text-center gap-2 min-w-0">
              <div className="relative inline-flex">
                <TeamLogo
                  src={awayLogo}
                  alt={awayTeam}
                  imgClassName={`w-12 h-12 sm:w-14 sm:h-14 rounded-full object-contain bg-white/95 p-1 shadow ${
                    winnerSide === 'away'
                      ? 'border-2 border-amber-400 ring-2 ring-amber-400/30'
                      : 'border border-zinc-200 dark:border-transparent'
                  }`}
                  shieldWrapperClassName="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-zinc-200 dark:bg-[#232632] border border-zinc-300 dark:border-zinc-700/80 flex items-center justify-center"
                  shieldClassName="w-6 h-6 text-zinc-500 dark:text-zinc-300"
                />
                {winnerSide === 'away' && (
                  <span
                    title={t('winnerBadgeLabel')}
                    aria-label={t('winnerBadgeLabel')}
                    className="absolute -top-1 -right-1 w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-amber-400 text-zinc-950 border-2 border-zinc-100 dark:border-[#13151C] shadow flex items-center justify-center"
                  >
                    <Check className="w-3 h-3 sm:w-3.5 sm:h-3.5 stroke-[3]" />
                  </span>
                )}
              </div>
              <span className="font-display text-xs sm:text-sm font-bold text-zinc-950 dark:text-white leading-snug break-words">
                {awayTeam}
              </span>
              <TeamFormStrip entries={awayFormEntries} lang={lang} />
              {winnerSide && (
                <div className="min-h-[24px] flex items-center justify-center">
                  {winnerSide === 'away' && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-500/15 dark:bg-accent/15 border border-amber-500/40 dark:border-accent/40 text-[9.5px] sm:text-[10px] font-extrabold tracking-wider uppercase text-amber-800 dark:text-accent whitespace-nowrap">
                      <span className="w-1.5 h-1.5 rounded-full bg-amber-600 dark:bg-accent shrink-0" />
                      <span>{t('advancedRoundBadge')}</span>
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Sub-Navigation Tabs */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#1E212B]">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar sm:grid sm:grid-cols-3">
            <button
              type="button"
              onClick={() => setActiveTab('events')}
              className={`shrink-0 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
                activeTab === 'events'
                  ? 'bg-accent text-accent-fg'
                  : 'bg-white dark:bg-[#262A36] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {t('matchEvents')} {detail ? `(${detail.events.length})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('lineups')}
              className={`shrink-0 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
                activeTab === 'lineups'
                  ? 'bg-accent text-accent-fg'
                  : 'bg-white dark:bg-[#262A36] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {t('lineups')} {totalPlayersCount > 0 ? `(${totalPlayersCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('info')}
              className={`shrink-0 px-3.5 sm:px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap text-center cursor-pointer ${
                activeTab === 'info'
                  ? 'bg-accent text-accent-fg'
                  : 'bg-white dark:bg-[#262A36] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              {t('venueAndReferees')} {resolvedReferees.length > 0 ? `(${resolvedReferees.length})` : ''}
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-6">
          {loading && !detail ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="h-11 rounded-xl bg-zinc-200 dark:bg-[#232632] animate-pulse" />
              ))}
            </div>
          ) : error && !detail ? (
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#1D202A] p-6 text-center text-sm text-zinc-600 dark:text-zinc-300">
              <p>{error}</p>
              {resolvedMatchId && (
                <button
                  type="button"
                  onClick={() => fetchMatchDetail(resolvedMatchId)}
                  className="mt-3 px-4 py-2 rounded-lg bg-accent text-accent-fg text-xs font-bold cursor-pointer"
                >
                  Tekrar Dene
                </button>
              )}
            </div>
          ) : activeTab === 'events' ? (
            detail && detail.events.length > 0 ? (
              <MatchEventsCard
                events={detail.events}
                homeTeam={homeTeam}
                awayTeam={awayTeam}
                homeLogo={homeLogo}
                awayLogo={awayLogo}
                penaltyScoreText={penaltyScoreText}
              />
            ) : (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#1D202A] overflow-hidden">
                <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] border-t-2 border-t-accent flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-accent/15 border border-accent/40 flex items-center justify-center text-accent shrink-0">
                      <Activity className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white">
                        {t('matchEvents')}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-300">
                        {t('minuteByMinute')}
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded-md bg-zinc-200/80 dark:bg-[#232632] border border-zinc-300 dark:border-zinc-700 font-mono text-[10px] font-semibold text-zinc-600 dark:text-zinc-300">
                    0 {t('eventsCount')}
                  </span>
                </div>
                <div className="p-8 text-center">
                  <Calendar className="w-7 h-7 text-zinc-400 dark:text-zinc-400 mx-auto mb-2.5" />
                  <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                    {isLive
                      ? t('noEventsLive')
                      : isPlayed
                        ? t('noEventsPlayed')
                        : t('matchNotStartedYet')}
                  </p>
                  <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                    {t('eventsLiveHint')}
                  </p>
                </div>
              </div>
            )
          ) : activeTab === 'lineups' ? (
            hasLineups ? (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <TeamLineupColumn
                  lineup={homeLineup}
                  fallbackName={homeTeam}
                  fallbackLogo={homeLogo}
                  side="home"
                />
                <TeamLineupColumn
                  lineup={awayLineup}
                  fallbackName={awayTeam}
                  fallbackLogo={awayLogo}
                  side="away"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#1D202A] p-8 text-center">
                <Users className="w-7 h-7 text-zinc-400 dark:text-zinc-400 mx-auto mb-2.5" />
                <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                  {t('lineupsNotAnnounced')}
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-300">
                  {t('lineupsHint')}
                </p>
              </div>
            )
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Stadium & Match Info Card */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#1D202A] overflow-hidden flex flex-col">
                <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] border-t-2 border-t-accent flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-accent/15 border border-accent/40 flex items-center justify-center text-accent shrink-0">
                      <MapPin className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
                        {t('stadiumAndMatchInfo')}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-300 truncate">
                        {t('venueDetailsSubtitle')}
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded-md bg-zinc-200/80 dark:bg-[#232632] border border-zinc-300 dark:border-zinc-700 font-mono text-[10px] font-semibold text-zinc-900 dark:text-accent shrink-0">
                    #{detail?.matchNo || resolvedMatchId || match.id}
                  </span>
                </div>

                <div className="p-3.5 sm:p-4 space-y-2">
                  <div className="flex items-center justify-between mb-1 px-1">
                    <span className="text-[11px] font-bold text-zinc-900 dark:text-accent uppercase tracking-wider">
                      {t('matchDetailsHeader')}
                    </span>
                  </div>

                  <InfoRowCard
                    icon={<MapPin className="w-3.5 h-3.5 text-accent" />}
                    accent="yellow"
                    label={t('stadiumLabel')}
                    value={resolvedStadium || t('notSpecified')}
                  />

                  {detail?.venue?.city && (
                    <InfoRowCard
                      icon={<Building2 className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />}
                      label="Şehir / Bölge"
                      value={detail.venue.city}
                    />
                  )}

                  {(detail?.dateTimeLabel || match.dateLabel || match.time) && (
                    <InfoRowCard
                      icon={<Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-300" />}
                      accent="sky"
                      label="Tarih / Saat"
                      value={
                        detail?.dateTimeLabel ||
                        [match.dateLabel || '', displayTimeDetail].filter(Boolean).join(' · ')
                      }
                    />
                  )}

                  {(detail?.leagueLabel || match.leagueName) && (
                    <InfoRowCard
                      icon={<Trophy className="w-3.5 h-3.5 text-zinc-600 dark:text-zinc-300" />}
                      label="Organizasyon"
                      value={detail?.leagueLabel || match.leagueName || ''}
                    />
                  )}

                  <InfoRowCard
                    icon={<Hash className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300" />}
                    label="Maç Numarası"
                    value={`#${detail?.matchNo || resolvedMatchId || match.id}`}
                    mono
                  />
                </div>
              </div>

              {/* Referees & Officials Card */}
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#1D202A] overflow-hidden flex flex-col">
                <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] border-t-2 border-t-zinc-400 dark:border-t-zinc-500 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-zinc-200 dark:bg-[#232632] border border-zinc-300 dark:border-zinc-700 flex items-center justify-center text-zinc-800 dark:text-zinc-200 shrink-0">
                      <UserCheck className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
                        {t('refereesAndOfficials')}
                      </h3>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-300 truncate">
                        {t('officialsSubtitle')}
                      </p>
                    </div>
                  </div>
                  <span className="px-2 py-1 rounded-md bg-zinc-200/80 dark:bg-[#232632] border border-zinc-300 dark:border-zinc-700 font-mono text-[10px] font-semibold text-zinc-700 dark:text-zinc-200 shrink-0">
                    {resolvedReferees.length} {t('officialsCount')}
                  </span>
                </div>

                <div className="p-3.5 sm:p-4 space-y-2 flex-1">
                  <div className="flex items-center justify-between mb-1 px-1">
                    <span className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200 uppercase tracking-wider">
                      {t('refereeSquad')}
                    </span>
                    {resolvedReferees.length > 0 && (
                      <span className="text-[10px] text-zinc-500 dark:text-zinc-300 font-mono">
                        {resolvedReferees.length} {t('peopleCount')}
                      </span>
                    )}
                  </div>

                  {resolvedReferees.length > 0 ? (
                    <div className="space-y-1.5">
                      {resolvedReferees.map((off, idx) => (
                        <OfficialRowCard
                          key={`${off.role}-${off.name}-${idx}`}
                          role={off.role}
                          name={off.name}
                          index={idx}
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] p-6 text-center">
                      <UserCheck className="w-6 h-6 text-zinc-400 dark:text-zinc-400 mx-auto mb-2" />
                      <p className="text-xs font-medium text-zinc-700 dark:text-zinc-200">
                        {t('noRefereesYet')}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500 dark:text-zinc-300">
                        {t('noRefereesHint')}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Bottom Footer */}
        <div className="shrink-0 px-4 sm:px-6 py-3 border-t border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#1E212B] flex flex-wrap items-center justify-between gap-3 text-xs">
          <span className="text-zinc-500 dark:text-zinc-300">{t('liveMatchDataNote')}</span>
          <div className="flex flex-wrap items-center gap-2">
            {!isPlayed &&
              onToggleReminder &&
              !isReminderDisabledLeague(match.leagueSlug, match.leagueName) && (
              <div className="inline-flex items-center gap-1.5">
                {!hasReminder && !isLive && (
                  <select
                    aria-label={t('reminders')}
                    value={minutesBefore}
                    onChange={(e) => setMinutesBefore(Number(e.target.value))}
                    className="px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#111319] border border-zinc-300 dark:border-zinc-700 text-[11px] font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-accent"
                  >
                    <option value={30}>{t('minutesBefore30')}</option>
                    <option value={15}>{t('minutesBefore15')}</option>
                    <option value={0}>{t('atKickoff')}</option>
                  </select>
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onToggleReminder(match, minutesBefore);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg font-bold active:scale-95 transition-all duration-100 touch-manipulation select-none cursor-pointer whitespace-nowrap shrink-0 ${
                    hasReminder
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-red-600 text-white hover:bg-red-500'
                  }`}
                >
                  {hasReminder ? (
                    <>
                      <BellRing
                        className={`w-3.5 h-3.5 ${
                          isMatchWithinMinutesOfStarting(match, 30) ? 'animate-reminder-pulse' : ''
                        }`}
                      />
                      <span>{t('reminding')}</span>
                    </>
                  ) : (
                    <>
                      <Bell
                        className={`w-3.5 h-3.5 ${
                          isMatchWithinMinutesOfStarting(match, 30) ? 'animate-reminder-pulse' : ''
                        }`}
                      />
                      <span>{t('remind')}</span>
                    </>
                  )}
                </button>
              </div>
            )}
            {match.leagueSlug && onOpenLeagueStandings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLeagueStandings(match.leagueSlug);
                }}
                className="px-3.5 py-1.5 rounded-lg bg-accent text-accent-fg font-bold hover:bg-accent-hover transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {t('goToLeagueStandings')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

const TeamFormStrip: React.FC<{ entries: TeamFormEntry[]; lang: 'tr' | 'en' }> = ({
  entries,
  lang,
}) => {
  // Always display 5 compact slots (padded on the left with empty placeholders when fewer than 5 played matches exist)
  const paddedSlots: TeamFormEntry[] = [
    ...Array.from({ length: Math.max(0, 5 - entries.length) }, () => ({
      result: '-' as const,
      tooltip: lang === 'en' ? 'No recorded match' : 'Kayıtlı maç yok',
    })),
    ...entries.slice(-5),
  ];

  return (
    <div
      className="flex flex-col items-center gap-1"
      aria-label={lang === 'en' ? 'Last 5 matches form' : 'Son 5 maç form durumu'}
    >
      <span className="text-[9.5px] font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-300">
        {lang === 'en' ? 'Last 5' : 'Son 5 Maç'}
      </span>
      <div className="flex items-center justify-center gap-1">
        {paddedSlots.map((slot, idx) => (
          <FormBadge
            key={`form-${idx}-${slot.result}`}
            result={slot.result}
            tooltip={slot.tooltip}
            lang={lang}
          />
        ))}
      </div>
    </div>
  );
};

const FormBadge: React.FC<{ result: 'G' | 'B' | 'M' | '-'; tooltip?: string; lang: 'tr' | 'en' }> = ({
  result,
  tooltip,
  lang,
}) => {
  if (result === '-') {
    return (
      <span
        title={tooltip}
        className="w-5 h-5 rounded text-[10px] font-mono font-bold inline-flex items-center justify-center border border-dashed border-zinc-300 dark:border-zinc-700/80 bg-zinc-100/60 dark:bg-zinc-900/50 text-zinc-400 dark:text-zinc-600 select-none"
      >
        –
      </span>
    );
  }

  const displayLetter =
    lang === 'en' ? (result === 'G' ? 'W' : result === 'M' ? 'L' : 'D') : result;

  const colorCls =
    result === 'G'
      ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-400 border-emerald-500/45'
      : result === 'M'
        ? 'bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-400 border-rose-500/45'
        : 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border-amber-500/45';

  return (
    <span
      title={tooltip}
      className={`w-5 h-5 rounded text-[10px] font-mono font-extrabold inline-flex items-center justify-center border shadow-2xs select-none ${colorCls}`}
    >
      {displayLetter}
    </span>
  );
};

type EventFilterType = 'all' | 'goal' | 'yellow' | 'red' | 'sub';

const MatchEventsCard: React.FC<{
  events: KtffMatchTimelineEvent[];
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  penaltyScoreText?: string;
}> = ({ events, homeTeam, awayTeam, homeLogo, awayLogo, penaltyScoreText }) => {
  const { lang, t } = useLanguage();
  const [filter, setFilter] = useState<EventFilterType>('all');

  const inPlayEvents = React.useMemo(
    () => events.filter((e) => !isShootoutEvent(e)),
    [events]
  );
  const shootoutEvents = React.useMemo(
    () => events.filter((e) => isShootoutEvent(e)),
    [events]
  );

  const goalCount = inPlayEvents.filter((e) => e.type === 'goal').length;
  const yellowCount = inPlayEvents.filter((e) => e.type === 'yellow-card').length;
  const redCount = inPlayEvents.filter(
    (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
  ).length;
  const subCount = inPlayEvents.filter((e) => e.type === 'substitution').length;
  const nonStatusCount =
    inPlayEvents.filter((e) => e.type !== 'status').length + shootoutEvents.length;

  const filteredEvents = React.useMemo(() => {
    const base =
      filter === 'all'
        ? inPlayEvents
        : filter === 'goal'
          ? inPlayEvents.filter((e) => e.type === 'goal')
          : filter === 'yellow'
            ? inPlayEvents.filter((e) => e.type === 'yellow-card')
            : filter === 'red'
              ? inPlayEvents.filter((e) => e.type === 'red-card' || e.type === 'yellow-red-card')
              : inPlayEvents.filter((e) => e.type === 'substitution');

    // Automatically insert Half Time and Extra Time dividers for chronological flow
    if (filter !== 'all') return base;
    const hasExplicitHalfTime = base.some(
      (ev) =>
        ev.side === 'neutral' &&
        (ev.minute === 'İY' ||
          ev.minute === 'HT' ||
          (!(ev.detail || '').toLowerCase().includes('uzatma') &&
            ((ev.detail || '').toLowerCase().includes('devre') ||
              (ev.detail || '').toLowerCase().includes('half'))))
    );
    const hasExplicitExtraTime = base.some(
      (ev) =>
        ev.side === 'neutral' &&
        ((ev.detail || '').toLowerCase().includes('uzatma') ||
          ev.minute === 'UZT' ||
          ev.minute === 'ET')
    );

    const firstHalfEvents: KtffMatchTimelineEvent[] = [];
    const secondHalfEvents: KtffMatchTimelineEvent[] = [];
    const extraTimeEvents: KtffMatchTimelineEvent[] = [];

    for (const ev of base) {
      const mVal = extractNumericMinute(ev.minute);
      if (mVal > 0 && mVal <= 4599) {
        firstHalfEvents.push(ev);
      } else if (mVal >= 9100 && mVal < 20000) {
        extraTimeEvents.push(ev);
      } else {
        secondHalfEvents.push(ev);
      }
    }

    const composed: KtffMatchTimelineEvent[] = [];
    composed.push(...firstHalfEvents);
    if (!hasExplicitHalfTime && firstHalfEvents.length > 0 && (secondHalfEvents.length > 0 || extraTimeEvents.length > 0)) {
      composed.push({
        minute: t('halfTimeShort'),
        side: 'neutral' as const,
        type: 'status' as const,
        detail: t('halfTime'),
      });
    }
    composed.push(...secondHalfEvents);
    if (!hasExplicitExtraTime && extraTimeEvents.length > 0) {
      composed.push({
        minute: t('extraTimeDividerShort'),
        side: 'neutral' as const,
        type: 'status' as const,
        detail: t('extraTimeDivider'),
      });
    }
    composed.push(...extraTimeEvents);

    return composed;
  }, [inPlayEvents, filter, t]);

  const filterButtons: Array<{
    id: EventFilterType;
    label: string;
    count: number;
    icon?: React.ReactNode;
    activeCls: string;
  }> = [
    {
      id: 'all',
      label: t('filterAllEvents'),
      count: nonStatusCount || events.length,
      activeCls: 'bg-accent text-accent-fg border-accent',
    },
    {
      id: 'goal',
      label: t('filterGoals'),
      count: goalCount,
      icon: <SoccerBallIcon className="w-3 h-3" />,
      activeCls: 'bg-emerald-600 text-white border-emerald-600',
    },
    {
      id: 'yellow',
      label: t('filterYellowCards'),
      count: yellowCount,
      icon: <span className="w-2 h-3 rounded-[1px] bg-yellow-400 border border-yellow-600/30 inline-block shrink-0" />,
      activeCls: 'bg-yellow-400 text-zinc-950 border-yellow-500',
    },
    {
      id: 'red',
      label: t('filterRedCards'),
      count: redCount,
      icon: <span className="w-2 h-3 rounded-[1px] bg-red-500 inline-block shrink-0" />,
      activeCls: 'bg-red-600 text-white border-red-600',
    },
    {
      id: 'sub',
      label: t('filterSubstitutions'),
      count: subCount,
      icon: <ArrowLeftRight className="w-3 h-3 shrink-0" />,
      activeCls: 'bg-sky-600 text-white border-sky-600',
    },
  ];

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#1D202A] overflow-hidden flex flex-col">
      {/* Header matching TeamLineupColumn */}
      <div className="px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] border-t-2 border-t-accent flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-accent/15 border border-accent/40 flex items-center justify-center text-accent shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
              {t('matchFlowTitle')}
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-300 truncate">
              {t('matchFlowSubtitle')}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
          {goalCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-500/15 border border-emerald-500/35 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums">
              <SoccerBallIcon className="w-3 h-3" />
              <span>{goalCount}</span>
            </span>
          )}
          {yellowCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-yellow-400/15 border border-yellow-500/40 font-mono text-[10px] font-bold text-yellow-800 dark:text-yellow-300 tabular-nums">
              <span className="w-2 h-2.5 rounded-[1px] bg-yellow-400 inline-block" />
              <span>{yellowCount}</span>
            </span>
          )}
          {redCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-red-500/15 border border-red-500/40 font-mono text-[10px] font-bold text-red-700 dark:text-red-300 tabular-nums">
              <span className="w-2 h-2.5 rounded-[1px] bg-red-500 inline-block" />
              <span>{redCount}</span>
            </span>
          )}
          {subCount > 0 && (
            <span className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-500/15 border border-sky-500/35 font-mono text-[10px] font-bold text-sky-700 dark:text-sky-300 tabular-nums">
              <ArrowLeftRight className="w-2.5 h-2.5" />
              <span>{subCount}</span>
            </span>
          )}
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="px-3.5 sm:px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#191C25] overflow-x-auto no-scrollbar">
        <div className="flex items-center gap-1.5 min-w-max">
          {filterButtons.map((btn) => {
            const isActive = filter === btn.id;
            return (
              <button
                key={btn.id}
                type="button"
                aria-pressed={isActive}
                onClick={() => setFilter(btn.id)}
                className={`min-h-[34px] inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? btn.activeCls
                    : 'bg-zinc-50 dark:bg-[#262A36] text-zinc-700 dark:text-zinc-200 border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600'
                }`}
              >
                {btn.icon}
                <span>{btn.label}</span>
                <span
                  className={`px-1.5 py-0.2 rounded font-mono text-[10px] tabular-nums ${
                    isActive
                      ? 'bg-black/15'
                      : 'bg-zinc-200/80 dark:bg-zinc-700 text-zinc-600 dark:text-zinc-200'
                  }`}
                >
                  {btn.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Team Columns Legend Bar */}
      <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-100/70 dark:bg-[#14161D] grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        <div className="flex items-center justify-end gap-2 min-w-0">
          <span className="text-[11px] font-bold text-zinc-950 dark:text-white truncate text-right">{homeTeam}</span>
          <TeamLogo
            src={homeLogo}
            alt={homeTeam}
            imgClassName="w-5 h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
          />
        </div>

        <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 dark:text-zinc-300 px-1.5">
          {lang === 'en' ? 'MIN' : 'DK'}
        </span>

        <div className="flex items-center justify-start gap-2 min-w-0">
          <TeamLogo
            src={awayLogo}
            alt={awayTeam}
            imgClassName="w-5 h-5 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
          />
          <span className="text-[11px] font-bold text-zinc-950 dark:text-white truncate text-left">{awayTeam}</span>
        </div>
      </div>

      {/* Timeline Event Cards */}
      <div className="p-3.5 sm:p-4 space-y-2">
        {filteredEvents.length === 0 && !(filter === 'all' && shootoutEvents.length > 0) ? (
          <div className="py-6 text-center text-xs text-zinc-500 dark:text-zinc-300">
            {t('noFilteredEvents')}
          </div>
        ) : (
          filteredEvents.map((ev, idx) => (
            <TimelineRow key={`${ev.minute}-${ev.type}-${idx}`} event={ev} />
          ))
        )}

        {filter === 'all' && shootoutEvents.length > 0 && (
          <div className="pt-3 space-y-2">
            <div className="flex items-center gap-3 py-1 px-1">
              <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700/80" />
              <span className="px-3 py-1 rounded-lg bg-amber-500/15 dark:bg-accent/15 border border-amber-500/40 dark:border-accent/40 text-[11px] font-bold text-amber-900 dark:text-accent inline-flex items-center gap-2 shrink-0">
                <span className="font-mono uppercase">{t('penaltyBadge')}</span>
                <span className="text-zinc-400 dark:text-zinc-500">·</span>
                <span>{t('shootoutTitle')}</span>
                {penaltyScoreText && (
                  <>
                    <span className="text-zinc-400 dark:text-zinc-500">·</span>
                    <span className="font-mono font-extrabold tabular-nums">{penaltyScoreText}</span>
                  </>
                )}
              </span>
              <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700/80" />
            </div>

            {(() => {
              const homeKicks = shootoutEvents.filter((ev) => ev.side === 'home');
              const awayKicks = shootoutEvents.filter((ev) => ev.side === 'away');
              if (homeKicks.length === 0 && awayKicks.length === 0) return null;
              return (
                <div className="grid grid-cols-2 gap-3 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/90 dark:bg-[#14161D] px-3 py-2.5">
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    {homeKicks.map((kick, idx) => {
                      const missed = isShootoutMissedEvent(kick);
                      return (
                        <span
                          key={`mh-${idx}`}
                          title={`${kick.minute || 'P'} · ${kick.player || ''}`}
                          className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-black text-white shadow-2xs ${
                            missed ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                        >
                          {missed ? '✕' : '✓'}
                        </span>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-1.5 border-l border-zinc-200 dark:border-zinc-700/80 pl-3">
                    {awayKicks.map((kick, idx) => {
                      const missed = isShootoutMissedEvent(kick);
                      return (
                        <span
                          key={`ma-${idx}`}
                          title={`${kick.minute || 'P'} · ${kick.player || ''}`}
                          className={`w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-black text-white shadow-2xs ${
                            missed ? 'bg-rose-500' : 'bg-emerald-500'
                          }`}
                        >
                          {missed ? '✕' : '✓'}
                        </span>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {shootoutEvents.map((ev, idx) => (
              <ShootoutKickRow key={`pen-${ev.minute}-${idx}`} event={ev} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

const ShootoutKickRow: React.FC<{ event: KtffMatchTimelineEvent }> = ({ event }) => {
  const { t } = useLanguage();
  const isMissed = isShootoutMissedEvent(event);

  const cardStyle = isMissed
    ? 'border-rose-500/35 bg-rose-50/70 dark:bg-[#261218] hover:border-rose-500/60'
    : 'border-emerald-500/40 bg-emerald-50/70 dark:bg-[#112419] hover:border-emerald-500/65';

  const badgeIcon = isMissed ? (
    <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-400 shrink-0">
      <XCircle className="w-4 h-4" />
    </span>
  ) : (
    <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/40 shrink-0">
      <SoccerBallIcon className="w-4 h-4" />
    </span>
  );

  const minuteCls = isMissed
    ? 'bg-rose-500/15 dark:bg-rose-500/20 text-rose-700 dark:text-rose-300 border-rose-500/40'
    : 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/45';

  const snapCls = isMissed
    ? 'bg-rose-500/15 dark:bg-rose-500/20 border-rose-500/35 text-rose-700 dark:text-rose-300'
    : 'bg-emerald-500/15 dark:bg-emerald-500/20 border-emerald-500/40 text-emerald-700 dark:text-emerald-300';

  const renderKickBody = (align: 'left' | 'right') => {
    const isRightText = align === 'left';
    const outcomeText = isMissed ? t('missedPenaltyLabel') : t('scoredPenaltyLabel');
    return (
      <div className={`min-w-0 ${isRightText ? 'text-right' : 'text-left'}`}>
        <div
          className={`flex flex-wrap items-center gap-1.5 ${
            isRightText ? 'justify-end' : 'justify-start'
          }`}
        >
          <span className="text-xs font-semibold text-zinc-950 dark:text-white leading-snug break-words">
            {event.player || outcomeText}
          </span>
          {event.scoreSnapshot && (
            <span
              className={`px-1.5 py-0.5 rounded border font-mono text-[10px] font-bold tabular-nums shrink-0 ${snapCls}`}
            >
              {event.scoreSnapshot}
            </span>
          )}
        </div>
        <p
          className={`mt-0.5 text-[10px] font-semibold leading-snug ${
            isMissed ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'
          }`}
        >
          {outcomeText}
        </p>
      </div>
    );
  };

  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-3 rounded-xl border px-3 py-2.5 transition-colors ${cardStyle}`}
    >
      <div className="flex items-center justify-end gap-2.5 min-w-0">
        {event.side === 'home' && (
          <>
            {renderKickBody('left')}
            {badgeIcon}
          </>
        )}
      </div>

      <span
        className={`min-w-[2.5rem] h-7 px-1.5 rounded-lg font-mono text-xs font-bold flex items-center justify-center tabular-nums border shrink-0 ${minuteCls}`}
      >
        {event.minute || 'P'}
      </span>

      <div className="flex items-center justify-start gap-2.5 min-w-0">
        {event.side === 'away' && (
          <>
            {badgeIcon}
            {renderKickBody('right')}
          </>
        )}
      </div>
    </div>
  );
};

const TimelineRow: React.FC<{ event: KtffMatchTimelineEvent }> = ({ event }) => {
  const { lang, t } = useLanguage();

  if (event.side === 'neutral') {
    return (
      <div className="flex items-center gap-3 py-1.5 px-1">
        <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700/80" />
        <span className="px-3 py-1 rounded-lg bg-zinc-100 dark:bg-[#222530] border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-900 dark:text-accent inline-flex items-center gap-1.5 shrink-0">
          {event.minute && (
            <span className="font-mono text-zinc-700 dark:text-zinc-200">{event.minute}</span>
          )}
          {event.minute && <span className="text-zinc-400 dark:text-zinc-500">·</span>}
          <span>{event.detail}</span>
        </span>
        <div className="h-px flex-1 bg-zinc-200 dark:bg-zinc-700/80" />
      </div>
    );
  }

  const cardStyle =
    event.type === 'goal'
      ? 'border-emerald-500/40 bg-emerald-50/70 dark:bg-[#112419] hover:border-emerald-500/65'
      : event.type === 'red-card' || event.type === 'yellow-red-card'
        ? 'border-red-500/45 bg-red-50/70 dark:bg-[#261218] hover:border-red-500/70'
        : event.type === 'yellow-card'
          ? 'border-yellow-500/45 bg-yellow-50/70 dark:bg-[#241E0F] hover:border-yellow-400/70'
          : event.type === 'substitution'
            ? 'border-sky-500/35 bg-sky-50/70 dark:bg-[#121D29] hover:border-sky-500/60'
            : 'border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#232632] hover:border-zinc-300 dark:hover:border-zinc-600';

  const minuteStyle =
    event.type === 'goal'
      ? 'bg-emerald-500/15 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border-emerald-500/45'
      : event.type === 'red-card' || event.type === 'yellow-red-card'
        ? 'bg-red-500/15 dark:bg-red-500/20 text-red-700 dark:text-red-300 border-red-500/45'
        : event.type === 'yellow-card'
          ? 'bg-yellow-400/20 text-yellow-800 dark:text-yellow-300 border-yellow-500/45'
          : event.type === 'substitution'
            ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35'
            : 'bg-zinc-200 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-300 dark:border-zinc-700/80';

  const localizeEventDetail = (raw?: string): string | undefined => {
    if (!raw) {
      if (event.type === 'yellow-card') return t('yellowCardLabel');
      if (event.type === 'red-card') return t('redCardLabel');
      if (event.type === 'yellow-red-card') return t('secondYellowLabel');
      if (event.type === 'goal') return t('goalLabel');
      return undefined;
    }
    if (lang === 'tr') return raw;
    const lower = raw.toLowerCase();
    if (lower.includes('ikinci') || lower.includes('2. sarı') || lower.includes('çift')) {
      return t('secondYellowLabel');
    }
    if (lower.includes('kırmızı')) return t('redCardLabel');
    if (lower.includes('sarı')) return t('yellowCardLabel');
    if (lower.includes('kendi kalesine')) return t('ownGoalLabel');
    if (lower.includes('penaltı') || lower.includes('penalti')) return t('penaltyLabel');
    if (lower === 'gol') return t('goalLabel');
    if (lower.includes('değişikliği') || lower.includes('degisikligi')) return t('substitutionLabel');
    return raw;
  };

  const renderBadgeBox = () => {
    if (event.type === 'goal') {
      return (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-500/40 shrink-0">
          <SoccerBallIcon className="w-4 h-4" />
        </span>
      );
    }
    if (event.type === 'yellow-card') {
      return (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-yellow-400/15 border border-yellow-500/45 shrink-0">
          <span className="w-2.5 h-3.5 rounded-[2px] bg-yellow-400 border border-yellow-600/30 inline-block shadow-2xs" />
        </span>
      );
    }
    if (event.type === 'red-card') {
      return (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-red-500/15 border border-red-500/45 shrink-0">
          <span className="w-2.5 h-3.5 rounded-[2px] bg-red-500 inline-block shadow-2xs" />
        </span>
      );
    }
    if (event.type === 'yellow-red-card') {
      return (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-red-500/15 border border-red-500/45 gap-0.5 shrink-0">
          <span className="w-2 h-3 rounded-[1px] bg-yellow-400 border border-yellow-600/30" />
          <span className="w-2 h-3 rounded-[1px] bg-red-500" />
        </span>
      );
    }
    if (event.type === 'substitution') {
      return (
        <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-sky-500/15 border border-sky-500/35 text-sky-700 dark:text-sky-300 shrink-0">
          <ArrowLeftRight className="w-3.5 h-3.5" />
        </span>
      );
    }
    return (
      <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-zinc-200 dark:bg-zinc-900 border border-zinc-300 dark:border-zinc-700/80 shrink-0">
        <span className="w-2 h-2 rounded-full bg-zinc-500 dark:bg-zinc-400" />
      </span>
    );
  };

  const renderBody = (align: 'left' | 'right') => {
    const isRightText = align === 'left';
    if (event.type === 'substitution') {
      const subIn = event.playerIn || event.player;
      const subOut = event.playerOut;
      return (
        <div className={`min-w-0 space-y-0.5 ${isRightText ? 'text-right' : 'text-left'}`}>
          {subIn && (
            <p
              className={`text-xs font-semibold text-emerald-700 dark:text-emerald-300 flex items-center gap-1 leading-snug ${
                isRightText ? 'justify-end' : 'justify-start'
              }`}
            >
              <ArrowUpRight className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
              <span className="truncate">{subIn}</span>
            </p>
          )}
          {subOut && (
            <p
              className={`text-[11px] text-zinc-600 dark:text-zinc-400 flex items-center gap-1 leading-snug ${
                isRightText ? 'justify-end' : 'justify-start'
              }`}
            >
              <ArrowDownLeft className="w-3 h-3 shrink-0 text-red-500 dark:text-red-400" />
              <span className="truncate">{subOut}</span>
            </p>
          )}
          {!subIn && !subOut && event.detail && (
            <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200 leading-snug">
              {localizeEventDetail(event.detail)}
            </p>
          )}
        </div>
      );
    }

    const localizedDetail = localizeEventDetail(event.detail);
    const isPenalty = (event.detail || '').toLowerCase().includes('penalt');
    const isOwnGoal = (event.detail || '').toLowerCase().includes('kendi');

    return (
      <div className={`min-w-0 ${isRightText ? 'text-right' : 'text-left'}`}>
        <div
          className={`flex flex-wrap items-center gap-1.5 ${
            isRightText ? 'justify-end' : 'justify-start'
          }`}
        >
          <span className="text-xs font-semibold text-zinc-950 dark:text-white leading-snug break-words">
            {event.player || localizedDetail}
          </span>
          {event.type === 'goal' && isPenalty && (
            <span className="px-1 py-0.2 rounded bg-emerald-500/15 border border-emerald-500/35 font-mono text-[9.5px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
              P
            </span>
          )}
          {event.type === 'goal' && isOwnGoal && (
            <span className="px-1 py-0.2 rounded bg-red-500/15 border border-red-500/35 font-mono text-[9.5px] font-bold text-red-700 dark:text-red-300 shrink-0">
              {lang === 'en' ? 'OG' : 'KK'}
            </span>
          )}
          {event.type === 'goal' && isExtraTimeGoalMinute(event.minute) && (
            <span className="px-1.5 py-0.2 rounded bg-amber-400/20 border border-amber-400/50 font-mono text-[9.5px] font-extrabold text-amber-700 dark:text-amber-300 shrink-0">
              [{t('extraTimeBadge')}]
            </span>
          )}
          {event.scoreSnapshot && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 dark:bg-emerald-500/20 border border-emerald-500/40 font-mono text-[10px] font-bold text-emerald-700 dark:text-emerald-300 tabular-nums shrink-0">
              {event.scoreSnapshot}
            </span>
          )}
        </div>
        {localizedDetail && event.player && (
          <p className="mt-0.5 text-[10px] text-zinc-600 dark:text-zinc-400 leading-snug">
            {localizedDetail}
          </p>
        )}
      </div>
    );
  };

  return (
    <div
      className={`grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5 sm:gap-3 rounded-xl border px-3 py-2.5 transition-colors ${cardStyle}`}
    >
      {/* Home Side */}
      <div className="flex items-center justify-end gap-2.5 min-w-0">
        {event.side === 'home' && (
          <>
            {renderBody('left')}
            {renderBadgeBox()}
          </>
        )}
      </div>

      {/* Minute Box (mirrors jersey number box) */}
      <span
        className={`min-w-[2.5rem] h-7 px-1.5 rounded-lg font-mono text-xs font-bold flex items-center justify-center tabular-nums border shrink-0 ${minuteStyle}`}
      >
        {event.minute || '·'}
      </span>

      {/* Away Side */}
      <div className="flex items-center justify-start gap-2.5 min-w-0">
        {event.side === 'away' && (
          <>
            {renderBadgeBox()}
            {renderBody('right')}
          </>
        )}
      </div>
    </div>
  );
};

const InfoRowCard: React.FC<{
  icon: React.ReactNode;
  label: string;
  value: string;
  accent?: 'yellow' | 'sky' | 'default';
  mono?: boolean;
}> = ({ icon, label, value, accent = 'default', mono = false }) => {
  const iconBoxCls =
    accent === 'yellow'
      ? 'bg-accent/15 border-accent/40'
      : accent === 'sky'
        ? 'bg-sky-500/15 border-sky-500/35'
        : 'bg-zinc-200/80 dark:bg-[#1B1E28] border-zinc-300 dark:border-zinc-700/80';

  return (
    <div className="px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#232632] hover:border-zinc-300 dark:hover:border-zinc-600 flex items-center justify-between gap-3 transition-colors">
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${iconBoxCls}`}
        >
          {icon}
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-medium uppercase tracking-wider text-zinc-500 dark:text-zinc-300">{label}</p>
          <p
            className={`text-xs font-semibold leading-snug break-words ${
              mono ? 'font-mono text-zinc-900 dark:text-accent' : 'text-zinc-950 dark:text-white'
            }`}
          >
            {value}
          </p>
        </div>
      </div>
    </div>
  );
};

const getOfficialRoleBadge = (role: string, index: number) => {
  const lower = role.toLowerCase();
  if (lower.includes('4. hakem') || lower.includes('dördüncü')) {
    return { code: '4.H', tone: 'zinc' as const };
  }
  if (lower.includes('1. yardımcı') || (lower.includes('yardımcı') && index === 1)) {
    return { code: '1.Y', tone: 'sky' as const };
  }
  if (lower.includes('2. yardımcı') || (lower.includes('yardımcı') && index === 2)) {
    return { code: '2.Y', tone: 'sky' as const };
  }
  if (lower.includes('yardımcı')) {
    return { code: 'YH', tone: 'sky' as const };
  }
  if (lower.includes('gözlemci')) {
    return { code: 'GÖZ', tone: 'zinc' as const };
  }
  if (lower.includes('temsilci') || lower.includes('saha komiseri')) {
    return { code: 'TEM', tone: 'zinc' as const };
  }
  if (lower.includes('hakem') || index === 0) {
    return { code: 'H', tone: 'yellow' as const };
  }
  return { code: String(index + 1), tone: 'zinc' as const };
};

const OfficialRowCard: React.FC<{ role: string; name: string; index: number }> = ({
  role,
  name,
  index,
}) => {
  const { code, tone } = getOfficialRoleBadge(role, index);
  const badgeCls =
    tone === 'yellow'
      ? 'bg-accent/20 text-zinc-900 dark:text-accent border-accent/50'
      : tone === 'sky'
        ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35'
        : 'bg-zinc-200 dark:bg-[#1B1E28] text-zinc-700 dark:text-zinc-200 border-zinc-300 dark:border-zinc-700/80';

  return (
    <div className="px-3 py-2.5 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#232632] hover:border-zinc-300 dark:hover:border-zinc-600 flex items-center justify-between gap-2.5 transition-colors">
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-8 h-7 rounded-lg font-mono text-[11px] font-bold flex items-center justify-center shrink-0 border ${badgeCls}`}
        >
          {code}
        </span>
        <div className="min-w-0">
          <p className="text-xs font-semibold text-zinc-950 dark:text-white truncate">{name}</p>
          <p className="text-[10px] text-zinc-500 dark:text-zinc-300 truncate">{role}</p>
        </div>
      </div>
      {tone === 'yellow' && (
        <span className="px-1.5 py-0.5 rounded bg-accent/15 border border-accent/40 font-mono text-[9px] font-bold text-zinc-900 dark:text-accent shrink-0">
          ORTA HAKEM
        </span>
      )}
    </div>
  );
};

const STAFF_ROLE_LABELS: Record<string, string> = {
  TD: 'Teknik Direktör',
  KA: 'Kaleci Antrenörü',
  ANT: 'Antrenör',
  YÖN: 'Yönetici',
  FİZ: 'Fizyoterapist',
  MZ: 'Malzemeci',
  DR: 'Doktor',
  MAS: 'Masör',
};

const PlayerEventPills: React.FC<{ badges: string[] }> = ({ badges }) => {
  if (!badges.length) return null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
      {badges.map((raw, idx) => {
        const b = raw.trim();
        if (/^Kaleci$/i.test(b) || /^KL$/i.test(b)) {
          return (
            <span
              key={`b-${idx}`}
              title="Kaleci"
              className="px-1.5 py-0.5 rounded bg-sky-500/15 border border-sky-500/35 text-[10px] font-mono font-bold text-sky-700 dark:text-sky-300"
            >
              KL
            </span>
          );
        }
        if (/^Kaptan$/i.test(b)) {
          return (
            <span
              key={`b-${idx}`}
              title="Takım Kaptanı"
              className="px-1.5 py-0.5 rounded bg-accent/20 border border-accent/50 text-[10px] font-mono font-bold text-zinc-900 dark:text-accent"
            >
              K
            </span>
          );
        }
        if (/^Gol:/i.test(b)) {
          const mins = b.replace(/^Gol:\s*/i, '').trim();
          return (
            <span
              key={`b-${idx}`}
              title={b}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/40 text-[10px] font-mono font-bold text-emerald-700 dark:text-emerald-300"
            >
              <SoccerBallIcon className="w-3 h-3" />
              <span>{mins}</span>
            </span>
          );
        }
        if (/İkinci\s*sarı/i.test(b)) {
          const mins = b.replace(/.*:\s*/, '').trim();
          return (
            <span
              key={`b-${idx}`}
              title={b}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-[10px] font-mono font-bold text-rose-700 dark:text-rose-300"
            >
              <span className="inline-flex items-center gap-0.5">
                <span className="w-1.5 h-2.5 rounded-[1px] bg-accent" />
                <span className="w-1.5 h-2.5 rounded-[1px] bg-rose-500" />
              </span>
              <span>{mins}</span>
            </span>
          );
        }
        if (/Kırmızı\s*kart/i.test(b)) {
          const mins = b.replace(/^Kırmızı\s*kart:\s*/i, '').trim();
          return (
            <span
              key={`b-${idx}`}
              title={b}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-500/15 border border-rose-500/40 text-[10px] font-mono font-bold text-rose-700 dark:text-rose-300"
            >
              <span className="w-2 h-2.5 rounded-[1px] bg-rose-500 inline-block" />
              <span>{mins}</span>
            </span>
          );
        }
        if (/Sarı\s*kart/i.test(b)) {
          const mins = b.replace(/^Sarı\s*kart:\s*/i, '').trim();
          return (
            <span
              key={`b-${idx}`}
              title={b}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-accent/15 border border-accent/40 text-[10px] font-mono font-bold text-zinc-900 dark:text-accent"
            >
              <span className="w-2 h-2.5 rounded-[1px] bg-accent inline-block" />
              <span>{mins}</span>
            </span>
          );
        }
        if (/Oyundan\s*çıktı/i.test(b)) {
          const mins = b.replace(/^Oyundan\s*çıktı:\s*/i, '').trim();
          return (
            <span
              key={`b-${idx}`}
              title={b}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800/90 border border-zinc-300 dark:border-zinc-700 text-[10px] font-mono font-medium text-rose-700 dark:text-rose-300"
            >
              <ArrowDownLeft className="w-2.5 h-2.5" />
              <span>{mins}</span>
            </span>
          );
        }
        if (/Oyuna\s*girdi/i.test(b)) {
          const mins = b.replace(/^Oyuna\s*girdi:\s*/i, '').trim();
          return (
            <span
              key={`b-${idx}`}
              title={b}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[10px] font-mono font-medium text-emerald-700 dark:text-emerald-300"
            >
              <ArrowUpRight className="w-2.5 h-2.5" />
              <span>{mins}</span>
            </span>
          );
        }
        return (
          <span
            key={`b-${idx}`}
            className="px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-800 text-[10px] font-medium text-zinc-700 dark:text-zinc-300"
          >
            {b}
          </span>
        );
      })}
    </div>
  );
};

const PlayerRowCard: React.FC<{
  player: KtffLineupPlayer;
  variant: 'starting' | 'sub';
  index?: number;
}> = ({ player, variant, index }) => {
  const isGk = player.badges.some((b) => /^Kaleci$/i.test(b) || /^KL$/i.test(b));
  const isCaptain = player.badges.some((b) => /^Kaptan$/i.test(b));
  const subbedIn = player.badges.some((b) => /Oyuna\s*girdi/i.test(b));

  const visibleBadges = player.badges.filter(
    (b) => !/^Kaleci$/i.test(b) && !/^KL$/i.test(b) && !/^Kaptan$/i.test(b)
  );

  const displayNumber = player.number || (typeof index === 'number' ? String(index + 1) : '-');

  return (
    <div
      className={`px-3 py-2 rounded-xl border flex items-center justify-between gap-2.5 transition-colors ${
        variant === 'starting'
          ? 'border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#232632] hover:border-zinc-300 dark:hover:border-zinc-600'
          : subbedIn
            ? 'border-emerald-500/35 bg-emerald-50/70 dark:bg-[#12221B]'
            : 'border-zinc-200/80 dark:border-zinc-700/70 bg-zinc-50/60 dark:bg-[#1B1E28]'
      }`}
    >
      <div className="flex items-center gap-2.5 min-w-0">
        <span
          className={`w-7 h-7 rounded-lg font-mono text-xs font-bold flex items-center justify-center shrink-0 tabular-nums border ${
            isCaptain
              ? 'bg-accent/20 text-zinc-900 dark:text-accent border-accent/50'
              : isGk
                ? 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/35'
                : variant === 'starting'
                  ? 'bg-white dark:bg-[#151821] text-zinc-950 dark:text-white border-zinc-300 dark:border-zinc-600/80'
                  : 'bg-zinc-100 dark:bg-[#151821] text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700'
          }`}
        >
          {displayNumber}
        </span>

        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className={`text-xs font-semibold truncate ${
                variant === 'starting' ? 'text-zinc-950 dark:text-white' : 'text-zinc-800 dark:text-zinc-200'
              }`}
            >
              {player.name}
            </span>
            {isCaptain && (
              <span
                title="Takım Kaptanı"
                className="px-1.5 py-0.2 rounded bg-accent text-accent-fg font-mono text-[9px] font-extrabold shrink-0"
              >
                K
              </span>
            )}
            {isGk && (
              <span
                title="Kaleci"
                className="px-1.5 py-0.2 rounded bg-sky-500/15 dark:bg-sky-500/20 text-sky-700 dark:text-sky-300 border border-sky-500/40 font-mono text-[9px] font-bold shrink-0"
              >
                KL
              </span>
            )}
          </div>
        </div>
      </div>

      <PlayerEventPills badges={visibleBadges} />
    </div>
  );
};

const TeamLineupColumn: React.FC<{
  lineup: KtffTeamLineup;
  fallbackName: string;
  fallbackLogo?: string;
  side: 'home' | 'away';
}> = ({ lineup, fallbackName, fallbackLogo, side }) => {
  const hasAny =
    lineup.starting.length > 0 || lineup.substitutes.length > 0 || lineup.staff.length > 0;
  const startingTitle =
    lineup.substitutes.length === 0 && lineup.starting.length > 11 ? 'Kadro' : 'İlk 11';
  const countBadge =
    lineup.substitutes.length > 0
      ? `${lineup.starting.length} + ${lineup.substitutes.length}`
      : `${lineup.starting.length} Oyuncu`;

  return (
    <div className="rounded-2xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#1D202A] overflow-hidden flex flex-col">
      {/* Team Header Card */}
      <div
        className={`px-4 py-3.5 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] flex items-center justify-between gap-3 ${
          side === 'home' ? 'border-t-2 border-t-accent' : 'border-t-2 border-t-zinc-400 dark:border-t-zinc-500'
        }`}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <TeamLogo
            src={lineup.logoUrl || fallbackLogo}
            alt={lineup.teamName || fallbackName}
            imgClassName="w-8 h-8 rounded-full object-contain bg-white/95 border border-zinc-200 dark:border-transparent p-0.5 shrink-0 shadow"
            shieldWrapperClassName="w-8 h-8 rounded-full bg-zinc-200 dark:bg-[#232632] border border-zinc-300 dark:border-zinc-700 flex items-center justify-center shrink-0"
            shieldClassName="w-4 h-4 text-zinc-500 dark:text-zinc-300"
          />
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
              {lineup.teamName || fallbackName}
            </h3>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-300">
              {side === 'home' ? 'Ev Sahibi' : 'Konuk Ekip'}
            </p>
          </div>
        </div>

        <div className="text-right shrink-0">
          <span className="px-2 py-1 rounded-md bg-zinc-200/80 dark:bg-[#232632] border border-zinc-300 dark:border-zinc-700 font-mono text-[10px] font-semibold text-zinc-700 dark:text-zinc-200">
            {countBadge}
          </span>
        </div>
      </div>

      <div className="p-3.5 sm:p-4 space-y-5">
        {!hasAny && (
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] p-5 text-center">
            <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">
              Bu takım için kadro listesi henüz girilmedi.
            </p>
          </div>
        )}

        {lineup.starting.length > 0 && (
          <div>
            <div className="flex items-center justify-between mb-2.5 px-1">
              <span className="text-[11px] font-bold text-zinc-900 dark:text-accent uppercase tracking-wider">
                {startingTitle}
              </span>
              <span className="text-[10px] text-zinc-500 dark:text-zinc-300 font-mono">
                {lineup.starting.length} Oyuncu
              </span>
            </div>
            <div className="space-y-1.5">
              {lineup.starting.map((p, i) => (
                <PlayerRowCard key={`st-${i}`} player={p} variant="starting" index={i} />
              ))}
            </div>
          </div>
        )}

      {lineup.substitutes.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2.5 px-1 pt-2 border-t border-zinc-200 dark:border-zinc-700/80">
            <span className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200 uppercase tracking-wider">
              Yedekler
            </span>
            <span className="text-[10px] text-zinc-500 dark:text-zinc-300 font-mono">
              {lineup.substitutes.length} Oyuncu
            </span>
          </div>
          <div className="space-y-1.5">
            {lineup.substitutes.map((p, i) => (
              <PlayerRowCard key={`sub-${i}`} player={p} variant="sub" index={i} />
            ))}
          </div>
        </div>
      )}

      {lineup.staff.length > 0 && (
        <div>
          <div className="flex items-center justify-between mb-2.5 px-1 pt-2 border-t border-zinc-200 dark:border-zinc-700/80">
            <span className="text-[11px] font-bold text-zinc-600 dark:text-zinc-300 uppercase tracking-wider">
              Teknik Ekip
            </span>
            <span className="text-[10px] text-zinc-500 dark:text-zinc-300 font-mono">{lineup.staff.length}</span>
          </div>
          <div className="space-y-1.5">
            {lineup.staff.map((p, i) => {
              const roleCode = p.number?.trim().toUpperCase() || '';
              const roleLabel = STAFF_ROLE_LABELS[roleCode] || roleCode || 'Görevli';
              return (
                <div
                  key={`staff-${i}`}
                  className="px-3 py-2 rounded-xl border border-zinc-200/80 dark:border-zinc-700/70 bg-zinc-50/70 dark:bg-[#1B1E28] flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-[#262A36] border border-zinc-300 dark:border-zinc-600/80 font-mono text-[10px] font-bold text-zinc-700 dark:text-zinc-200 shrink-0">
                      {roleCode || 'EKİP'}
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">{p.name}</p>
                      <p className="text-[10px] text-zinc-500 dark:text-zinc-300 truncate">{roleLabel}</p>
                    </div>
                  </div>
                  <PlayerEventPills badges={p.badges} />
                </div>
              );
            })}
          </div>
        </div>
      )}
      </div>
    </div>
  );
};
