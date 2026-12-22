import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowDown,
  ArrowUp,
  Bell,
  BellRing,
  Calendar,
  Check,
  ChevronRight,
  Download,
  ExternalLink,
  MapPin,
  RefreshCw,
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
  KtffStandingRow,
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
import { MatchGeneralSummaryContent } from './MatchComparisonModal';
import { MatchScoreCardModal } from './MatchScoreCardModal';
import { useKtffPlayersContext } from './PlayerLookupContext';
import { formatCityDisplay, resolveMatchVenueInfo } from '../utils/ktffVenues';
import { translateMatchStatus, useLanguage } from '../lib/i18n';

interface KtffMatchDetailModalProps {
  match: KtffMatchItem | null;
  allMatches?: KtffMatchItem[];
  standingsByLeague?: Record<string, KtffStandingRow[]>;
  hasReminder?: boolean;
  onToggleReminder?: (match: KtffMatchItem, minutesBefore?: number) => void;
  onClose: () => void;
  onOpenLeagueStandings?: (leagueSlug?: string) => void;
}

type DetailTab = 'summary' | 'events' | 'lineups' | 'info';
type EventFilterType = 'all' | 'goal' | 'yellow' | 'red' | 'sub';

interface TeamFormEntry {
  result: 'G' | 'B' | 'M' | '-';
  tooltip?: string;
}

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

const MiniCardIcon: React.FC<{ color: 'yellow' | 'red'; className?: string }> = ({
  color,
  className = 'w-2.5 h-3.5',
}) => (
  <span
    aria-hidden="true"
    className={`inline-block shrink-0 rounded-[2px] -rotate-6 ${
      color === 'yellow' ? 'bg-[#F5C518]' : 'bg-[#E53935]'
    } ${className}`}
  />
);

const DualCardIcon: React.FC = () => (
  <span className="inline-flex items-center shrink-0" aria-hidden="true">
    <span className="w-2 h-3 rounded-[1.5px] bg-[#F5C518] -rotate-6" />
    <span className="w-2 h-3 rounded-[1.5px] bg-[#E53935] -rotate-6 -ml-0.5" />
  </span>
);

const SubArrowIcon: React.FC = () => (
  <span className="inline-flex items-center shrink-0" aria-hidden="true">
    <ArrowUp className="w-3 h-3 text-emerald-500 -mr-1" strokeWidth={2.5} />
    <ArrowDown className="w-3 h-3 text-rose-500" strokeWidth={2.5} />
  </span>
);

export const KtffMatchDetailModal: React.FC<KtffMatchDetailModalProps> = ({
  match,
  allMatches = [],
  standingsByLeague = {},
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
  const [lineupSide, setLineupSide] = useState<'home' | 'away'>('home');
  const [minutesBefore, setMinutesBefore] = useState<number>(30);
  const [scoreCardOpen, setScoreCardOpen] = useState<boolean>(false);

  const resolvedMatchId = useMemo(() => {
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

  useEffect(() => {
    if (!match) {
      setDetail(null);
      setError('');
      return;
    }
    setDetail(buildMatchDetailFromMatch(match));
    setError('');
  }, [match]);

  useEffect(() => {
    if (!match?.id) return;
    setActiveTab(!match.isPlayed && !match.isLive ? 'summary' : 'events');
    setLineupSide('home');
    setScoreCardOpen(false);
    void fetchMatchDetail(String(match.id));
  }, [match?.id, match?.isPlayed, match?.isLive, fetchMatchDetail]);

  useEffect(() => {
    if (!match) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !scoreCardOpen) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [match, scoreCardOpen, onClose]);

  // Lock background page scroll cleanly across mobile (iOS/Android) & desktop while modal is open
  useEffect(() => {
    if (!match) return;
    const scrollY = window.scrollY;
    const html = document.documentElement;
    const body = document.body;

    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      window.scrollTo(0, scrollY);
    };
  }, [match]);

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

  const resolvedVenue = resolveMatchVenueInfo(match, detail, allMatches);
  const resolvedStadium = resolvedVenue?.stadium || detail?.venue?.stadium || match.stadium || '';
  const resolvedCity = formatCityDisplay(resolvedVenue?.city || detail?.venue?.city || match.city);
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

  const dateLine =
    detail?.dateTimeLabel ||
    [match.dateLabel || '', displayTimeDetail].filter(Boolean).join(' · ');

  const eventCount = detail?.events.length ?? 0;

  const modalNode = (
    <div
      className="fixed inset-0 z-[75] overflow-hidden overscroll-none flex items-end sm:items-center justify-center sm:p-5 bg-black/80"
      role="dialog"
      aria-modal="true"
      aria-label={`${homeTeam} - ${awayTeam} Maç Detayı`}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[92dvh] sm:max-h-[88dvh] flex flex-col rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#1E2430] text-zinc-950 dark:text-[#E7EAF0] border-t sm:border border-zinc-200/90 dark:border-[#353F52] shadow-2xl overflow-hidden overscroll-contain"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Sheet Handle + Quiet Utility Bar */}
        <div className="shrink-0 pt-2.5 sm:pt-4 pb-2 px-5 bg-white dark:bg-[#181D27]">
          <div className="w-9 h-1 rounded-full bg-zinc-200 dark:bg-[#353F52] mx-auto mb-2.5 sm:hidden" />
          <div className="flex items-center justify-between gap-3">
            <p className="text-[11px] font-medium text-zinc-500 dark:text-[#9BA5B7] truncate">
              {detail?.leagueLabel || match.leagueName || 'Karşılaşma Merkezi'}
            </p>
            <div className="flex items-center gap-1.5 shrink-0">
              {resolvedMatchId && (
                <button
                  type="button"
                  onClick={() => fetchMatchDetail(resolvedMatchId)}
                  title="Verileri yenile"
                  aria-label="Maç verilerini yenile"
                  className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-[#262E3D] text-zinc-600 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-[#323C4F] flex items-center justify-center transition-colors cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="Kapat"
                className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-[#262E3D] text-zinc-600 dark:text-zinc-200 hover:bg-zinc-200/80 dark:hover:bg-[#323C4F] flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Airy Swiss Scoreboard Header */}
        <div className="shrink-0 px-5 pt-2 pb-4 bg-white dark:bg-[#181D27] border-b border-zinc-100 dark:border-[#353F52]">
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 sm:gap-5">
            {/* Home Team */}
            <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
              <div className="relative inline-flex">
                <TeamLogo
                  src={homeLogo}
                  alt={homeTeam}
                  imgClassName={`w-12 h-12 sm:w-14 sm:h-14 rounded-full object-contain bg-white p-0.5 ${
                    winnerSide === 'home'
                      ? 'ring-2 ring-amber-400 border border-amber-400'
                      : 'border border-zinc-200 dark:border-[#353F52]'
                  }`}
                  shieldWrapperClassName="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-zinc-100 dark:bg-[#262E3D] border border-zinc-200 dark:border-[#353F52] flex items-center justify-center"
                  shieldClassName="w-6 h-6 text-zinc-500 dark:text-zinc-300"
                />
                {winnerSide === 'home' && (
                  <span
                    title={t('winnerBadgeLabel')}
                    aria-label={t('winnerBadgeLabel')}
                    className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-amber-400 text-zinc-950 border-2 border-white dark:border-[#181D27] flex items-center justify-center"
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                )}
              </div>
              <span className="font-display text-[13px] sm:text-sm font-bold text-zinc-950 dark:text-white leading-tight break-words">
                {homeTeam}
              </span>
              <TeamFormStrip entries={homeFormEntries} lang={lang} />
              {winnerSide === 'home' && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-accent">
                  {t('advancedRoundBadge')}
                </span>
              )}
            </div>

            {/* Score Center — Pure Typography, Zero Boxes */}
            <div className="flex flex-col items-center shrink-0">
              {(isPlayed || isLive) && regularScoreText && (
                <p className="mb-1 text-[10.5px] font-mono text-zinc-500 dark:text-zinc-400 tabular-nums whitespace-nowrap">
                  {t('regularTimeLabel')} {regularScoreText}
                </p>
              )}

              {isPlayed || isLive ? (
                <div className="flex flex-col items-center">
                  <div
                    className={`font-display text-[36px] sm:text-[42px] font-extrabold tracking-tight leading-none tabular-nums whitespace-nowrap flex items-center ${
                      isLive && !isHalfTime
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-zinc-950 dark:text-white'
                    }`}
                  >
                    <span>{rawHomeScore || '0'}</span>
                    <span className="mx-2 text-zinc-300 dark:text-zinc-600 font-normal">-</span>
                    <span>{rawAwayScore || '0'}</span>
                  </div>

                  {!isHalfTime && isPenaltyMatch && (
                    <span className="mt-1.5 font-mono text-[11px] font-bold text-amber-700 dark:text-accent tabular-nums">
                      {penaltyScoreText
                        ? `PEN. ${penaltyScoreText.replace(/\s*-\s*/, ' : ')}`
                        : t('penaltyBadge')}
                    </span>
                  )}
                </div>
              ) : (
                <div className="text-center">
                  <span
                    title={isUnknownMatchTime(match.time) ? 'Maç saati henüz açıklanmadı' : undefined}
                    className="font-mono text-2xl sm:text-3xl font-bold tabular-nums text-zinc-950 dark:text-white whitespace-nowrap"
                  >
                    {displayTime || 'vs'}
                  </span>
                  {(match.shortDate || match.dateLabel) && (
                    <p className="mt-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                      {match.shortDate || match.dateLabel?.split(',')[0].trim()}
                    </p>
                  )}
                </div>
              )}

              <div className="mt-1.5 flex items-center justify-center gap-1.5 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                {isLive && (
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      isHalfTime ? 'bg-amber-500' : 'bg-rose-500'
                    }`}
                  />
                )}
                <span>{statusText}</span>
                {cornerBadgeText && !isHalfTime && (
                  <span className="font-mono font-bold text-amber-700 dark:text-accent">
                    · {cornerBadgeText}
                  </span>
                )}
              </div>
            </div>

            {/* Away Team */}
            <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
              <div className="relative inline-flex">
                <TeamLogo
                  src={awayLogo}
                  alt={awayTeam}
                  imgClassName={`w-12 h-12 sm:w-14 sm:h-14 rounded-full object-contain bg-white p-0.5 ${
                    winnerSide === 'away'
                      ? 'ring-2 ring-amber-400 border border-amber-400'
                      : 'border border-zinc-200 dark:border-[#353F52]'
                  }`}
                  shieldWrapperClassName="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-zinc-100 dark:bg-[#262E3D] border border-zinc-200 dark:border-[#353F52] flex items-center justify-center"
                  shieldClassName="w-6 h-6 text-zinc-500 dark:text-zinc-300"
                />
                {winnerSide === 'away' && (
                  <span
                    title={t('winnerBadgeLabel')}
                    aria-label={t('winnerBadgeLabel')}
                    className="absolute -top-0.5 -right-0.5 w-5 h-5 rounded-full bg-amber-400 text-zinc-950 border-2 border-white dark:border-[#181D27] flex items-center justify-center"
                  >
                    <Check className="w-3 h-3 stroke-[3]" />
                  </span>
                )}
              </div>
              <span className="font-display text-[13px] sm:text-sm font-bold text-zinc-950 dark:text-white leading-tight break-words">
                {awayTeam}
              </span>
              <TeamFormStrip entries={awayFormEntries} lang={lang} />
              {winnerSide === 'away' && (
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 dark:text-accent">
                  {t('advancedRoundBadge')}
                </span>
              )}
            </div>
          </div>

          {/* Quiet Metadata Line (Stadium · Google Maps · Date) */}
          {(resolvedStadium || dateLine) && (
            <div className="mt-3 text-center text-[11px] text-zinc-500 dark:text-[#9BA5B7] flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1">
              {resolvedStadium && resolvedVenue?.googleMapsUrl ? (
                <a
                  href={resolvedVenue.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Google Maps'te Aç"
                  className="inline-flex items-center gap-1 text-zinc-600 dark:text-zinc-200 hover:text-[var(--accent-text)] hover:underline underline-offset-2 font-medium max-w-full"
                >
                  <MapPin className="w-3 h-3 shrink-0 text-[var(--accent-text)]" />
                  <span className="truncate">{resolvedStadium}</span>
                  <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-75" />
                </a>
              ) : resolvedStadium ? (
                <span className="inline-flex items-center gap-1 truncate max-w-full">
                  <MapPin className="w-3 h-3 shrink-0" />
                  <span className="truncate">{resolvedStadium}</span>
                </span>
              ) : null}
              {resolvedStadium && dateLine && <span aria-hidden="true">·</span>}
              {dateLine && <span className="truncate">{dateLine}</span>}
            </div>
          )}

          {/* Crisp Layered Segmented Control */}
          <div className="mt-4 p-1 rounded-xl bg-[#EAEFF5] dark:bg-[#12161F] border border-zinc-200/70 dark:border-[#2D3648] grid grid-cols-2 sm:grid-cols-4 gap-1">
            <button
              type="button"
              onClick={() => setActiveTab('summary')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap truncate cursor-pointer border ${
                activeTab === 'summary'
                  ? 'bg-white dark:bg-[#2A3346] text-zinc-950 dark:text-white border-zinc-200/80 dark:border-[#495773] shadow-xs'
                  : 'border-transparent text-zinc-600 dark:text-[#9BA5B7] hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {lang === 'en' ? 'Overview' : 'Genel Özet'}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('events')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap truncate cursor-pointer border ${
                activeTab === 'events'
                  ? 'bg-white dark:bg-[#2A3346] text-zinc-950 dark:text-white border-zinc-200/80 dark:border-[#495773] shadow-xs'
                  : 'border-transparent text-zinc-600 dark:text-[#9BA5B7] hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {t('matchEvents')}
              {eventCount > 0 ? ` (${eventCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('lineups')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap truncate cursor-pointer border ${
                activeTab === 'lineups'
                  ? 'bg-white dark:bg-[#2A3346] text-zinc-950 dark:text-white border-zinc-200/80 dark:border-[#495773] shadow-xs'
                  : 'border-transparent text-zinc-600 dark:text-[#9BA5B7] hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {t('lineups')}
              {totalPlayersCount > 0 ? ` (${totalPlayersCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('info')}
              className={`py-2 px-2 rounded-lg text-xs font-semibold transition-colors duration-150 whitespace-nowrap truncate cursor-pointer border ${
                activeTab === 'info'
                  ? 'bg-white dark:bg-[#2A3346] text-zinc-950 dark:text-white border-zinc-200/80 dark:border-[#495773] shadow-xs'
                  : 'border-transparent text-zinc-600 dark:text-[#9BA5B7] hover:text-zinc-900 dark:hover:text-white'
              }`}
            >
              {t('venueAndReferees')}
              {resolvedReferees.length > 0 ? ` (${resolvedReferees.length})` : ''}
            </button>
          </div>
        </div>

        {/* Scrollable Content Canvas */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch] px-5 py-4 sm:py-5 bg-white dark:bg-[#1E2430]">
          {loading && !detail ? (
            <div className="space-y-3 py-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="h-10 rounded-xl bg-zinc-100 dark:bg-[#262E3D]"
                />
              ))}
            </div>
          ) : error && !detail ? (
            <div className="py-10 text-center text-sm text-zinc-600 dark:text-zinc-400">
              <p>{error}</p>
              {resolvedMatchId && (
                <button
                  type="button"
                  onClick={() => fetchMatchDetail(resolvedMatchId)}
                  className="mt-3 px-4 py-2 rounded-xl bg-zinc-900 dark:bg-accent text-white dark:text-accent-fg text-xs font-semibold cursor-pointer"
                >
                  Tekrar Dene
                </button>
              )}
            </div>
          ) : activeTab === 'summary' ? (
            <MatchGeneralSummaryContent
              match={match}
              allMatches={allMatches}
              standingsByLeague={standingsByLeague}
            />
          ) : activeTab === 'events' ? (
            detail && detail.events.length > 0 ? (
              <SwissMatchTimeline
                events={detail.events}
                homeTeam={homeTeam}
                awayTeam={awayTeam}
                penaltyScoreText={penaltyScoreText}
              />
            ) : (
              <div className="py-10 text-center">
                <Calendar className="w-7 h-7 text-zinc-300 dark:text-zinc-600 mx-auto mb-2.5" />
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {isLive
                    ? t('noEventsLive')
                    : isPlayed
                      ? t('noEventsPlayed')
                      : t('matchNotStartedYet')}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto leading-relaxed">
                  {t('eventsLiveHint')}
                </p>
              </div>
            )
          ) : activeTab === 'lineups' ? (
            hasLineups ? (
              <SwissLineupsView
                homeLineup={homeLineup}
                awayLineup={awayLineup}
                homeTeam={homeTeam}
                awayTeam={awayTeam}
                homeLogo={homeLogo}
                awayLogo={awayLogo}
                selectedSide={lineupSide}
                onSelectSide={setLineupSide}
              />
            ) : (
              <div className="py-10 text-center">
                <Users className="w-7 h-7 text-zinc-300 dark:text-zinc-600 mx-auto mb-2.5" />
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {t('lineupsNotAnnounced')}
                </p>
                <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400 max-w-xs mx-auto leading-relaxed">
                  {t('lineupsHint')}
                </p>
              </div>
            )
          ) : (
            <SwissMatchInfoView
              stadium={resolvedStadium}
              city={resolvedCity}
              capacity={resolvedVenue?.capacity}
              googleMapsUrl={resolvedVenue?.googleMapsUrl}
              isConfirmedFixtureVenue={resolvedVenue?.isConfirmedFixtureVenue ?? true}
              dateTimeLabel={dateLine}
              leagueLabel={detail?.leagueLabel || match.leagueName}
              matchNo={detail?.matchNo || resolvedMatchId || match.id}
              referees={resolvedReferees}
            />
          )}
        </div>

        {/* Clean Minimal Footer */}
        <div className="shrink-0 px-5 py-3 border-t border-zinc-100 dark:border-[#353F52] bg-zinc-50/60 dark:bg-[#161B24] flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <span className="text-[11px] text-zinc-400 dark:text-[#9BA5B7]">
            {t('liveMatchDataNote')}
          </span>
          <div className="flex flex-wrap items-center gap-2 ml-auto">
            {!isPlayed &&
              onToggleReminder &&
              !isReminderDisabledLeague(match.leagueSlug, match.leagueName) && (
                <div className="inline-flex items-center gap-1.5">
                  {!hasReminder && !isLive && (
                    <select
                      aria-label={t('reminders')}
                      value={minutesBefore}
                      onChange={(e) => setMinutesBefore(Number(e.target.value))}
                      className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1E2430] border border-zinc-200 dark:border-[#353F52] text-[11px] font-medium text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-accent"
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
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-semibold transition-colors duration-150 touch-manipulation select-none cursor-pointer whitespace-nowrap shrink-0 ${
                      hasReminder
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-rose-600 text-white hover:bg-rose-500'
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
            {isPlayed && !isLive && !isHalfTime && (
              <button
                type="button"
                onClick={() => setScoreCardOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-accent text-accent-fg font-bold hover:bg-accent-hover transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{lang === 'en' ? 'Download Score Card' : 'Skor Kartı İndir'}</span>
              </button>
            )}
            {match.leagueSlug && onOpenLeagueStandings && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenLeagueStandings(match.leagueSlug);
                }}
                className="inline-flex items-center gap-1 px-3.5 py-1.5 rounded-xl bg-zinc-900 dark:bg-white/10 text-white font-semibold hover:bg-zinc-800 dark:hover:bg-white/20 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>{t('goToLeagueStandings')}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );

  const portalRoot =
    typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;

  return (
    <>
      {portalRoot}
      <MatchScoreCardModal
        match={scoreCardOpen ? match : null}
        onClose={() => setScoreCardOpen(false)}
      />
    </>
  );
};

/* ----------------------------------------------------------------------------
 * Minimalist Form Strip (Unboxed Typography — Zero Pill Soup)
 * ---------------------------------------------------------------------------- */
const TeamFormStrip: React.FC<{ entries: TeamFormEntry[]; lang: 'tr' | 'en' }> = ({
  entries,
  lang,
}) => {
  if (entries.length === 0) return null;

  return (
    <div
      className="flex items-center justify-center gap-1.5 mt-0.5"
      aria-label={lang === 'en' ? 'Last 5 matches form' : 'Son 5 maç form durumu'}
    >
      {entries.slice(-5).map((slot, idx) => {
        const displayLetter =
          slot.result === '-'
            ? '·'
            : lang === 'en'
              ? slot.result === 'G'
                ? 'W'
                : slot.result === 'M'
                  ? 'L'
                  : 'D'
              : slot.result;

        const toneCls =
          slot.result === 'G'
            ? 'text-emerald-600 dark:text-emerald-400'
            : slot.result === 'M'
              ? 'text-rose-500 dark:text-rose-400'
              : slot.result === 'B'
                ? 'text-amber-600 dark:text-amber-400'
                : 'text-zinc-300 dark:text-zinc-600';

        return (
          <span
            key={`form-${idx}-${slot.result}`}
            title={slot.tooltip}
            className={`font-mono text-[10px] font-bold select-none ${toneCls}`}
          >
            {displayLetter}
          </span>
        );
      })}
    </div>
  );
};

/* ----------------------------------------------------------------------------
 * Swiss Vertical Thread Match Timeline (Tasarım 5 Signature)
 * ---------------------------------------------------------------------------- */
const SwissMatchTimeline: React.FC<{
  events: KtffMatchTimelineEvent[];
  homeTeam: string;
  awayTeam: string;
  penaltyScoreText?: string;
}> = ({ events, homeTeam, awayTeam, penaltyScoreText }) => {
  const { lang, t } = useLanguage();
  const { openPlayerCard } = useKtffPlayersContext();
  const [filter, setFilter] = useState<EventFilterType>('all');

  const inPlayEvents = useMemo(
    () => events.filter((e) => !isShootoutEvent(e)),
    [events]
  );
  const shootoutEvents = useMemo(
    () => events.filter((e) => isShootoutEvent(e)),
    [events]
  );

  const shootoutGoalEvents = useMemo(
    () => shootoutEvents.filter((e) => !isShootoutMissedEvent(e)),
    [shootoutEvents]
  );

  const inPlayGoalCount = inPlayEvents.filter((e) => e.type === 'goal').length;
  const goalCount = inPlayGoalCount + shootoutGoalEvents.length;
  const yellowCount = inPlayEvents.filter((e) => e.type === 'yellow-card').length;
  const redCount = inPlayEvents.filter(
    (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
  ).length;
  const subCount = inPlayEvents.filter((e) => e.type === 'substitution').length;
  const nonStatusCount =
    inPlayEvents.filter((e) => e.type !== 'status').length + shootoutEvents.length;

  const filteredEvents = useMemo(() => {
    const base =
      filter === 'all'
        ? inPlayEvents
        : filter === 'goal'
          ? inPlayEvents.filter((e) => e.type === 'goal')
          : filter === 'yellow'
            ? inPlayEvents.filter((e) => e.type === 'yellow-card')
            : filter === 'red'
              ? inPlayEvents.filter(
                  (e) => e.type === 'red-card' || e.type === 'yellow-red-card'
                )
              : inPlayEvents.filter((e) => e.type === 'substitution');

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
    if (
      !hasExplicitHalfTime &&
      firstHalfEvents.length > 0 &&
      (secondHalfEvents.length > 0 || extraTimeEvents.length > 0)
    ) {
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

  const filterItems: Array<{ id: EventFilterType; label: string; count: number }> = [
    { id: 'all', label: t('filterAllEvents'), count: nonStatusCount || events.length },
    { id: 'goal', label: t('filterGoals'), count: goalCount },
    { id: 'yellow', label: t('filterYellowCards'), count: yellowCount },
    { id: 'red', label: t('filterRedCards'), count: redCount },
    { id: 'sub', label: t('filterSubstitutions'), count: subCount },
  ];

  const localizeEventDetail = (ev: KtffMatchTimelineEvent): string | undefined => {
    const raw = ev.detail;
    if (!raw) {
      if (ev.type === 'yellow-card') return t('yellowCardLabel');
      if (ev.type === 'red-card') return t('redCardLabel');
      if (ev.type === 'yellow-red-card') return t('secondYellowLabel');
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
    if (lower.includes('değişikliği') || lower.includes('degisikligi')) {
      return t('substitutionLabel');
    }
    return raw;
  };

  const hasVisibleShootoutInAll = filter === 'all' && shootoutEvents.length > 0;
  const hasVisibleShootoutGoals = filter === 'goal' && shootoutGoalEvents.length > 0;

  return (
    <div>
      {/* Quiet Unboxed Interactive Filter Strip */}
      <div className="flex items-center gap-4 pb-3 mb-4 border-b border-zinc-100 dark:border-[#353F52] overflow-x-auto no-scrollbar text-xs">
        {filterItems.map((btn) => {
          const isActive = filter === btn.id;
          return (
            <button
              key={btn.id}
              type="button"
              aria-pressed={isActive}
              onClick={() => setFilter(btn.id)}
              className={`whitespace-nowrap shrink-0 cursor-pointer transition-colors py-0.5 ${
                isActive
                  ? 'text-[#B57C00] dark:text-accent font-bold'
                  : 'text-zinc-500 dark:text-[#9BA5B7] hover:text-zinc-800 dark:hover:text-white font-medium'
              }`}
            >
              {btn.label} ({btn.count})
            </button>
          );
        })}
      </div>

      {/* Vertical Thread Timeline */}
      {filteredEvents.length === 0 && !hasVisibleShootoutInAll && !hasVisibleShootoutGoals ? (
        <div className="py-8 text-center text-xs text-zinc-500 dark:text-[#9BA5B7]">
          {t('noFilteredEvents')}
        </div>
      ) : (
        <>
          {filteredEvents.length > 0 && (
            <div className="relative pl-12 space-y-4">
              <div
                aria-hidden="true"
                className="absolute left-[38px] top-2 bottom-2 w-px bg-zinc-200 dark:bg-[#353F52]"
              />

              {filteredEvents.map((ev, idx) => {
                if (ev.side === 'neutral') {
                  return (
                    <div
                      key={`div-${ev.minute}-${idx}`}
                      className="relative -ml-12 py-1.5 flex items-center gap-3"
                    >
                      <div className="h-px flex-1 bg-zinc-100 dark:bg-[#353F52]" />
                      <span className="px-2.5 bg-white dark:bg-[#1E2430] text-[10px] font-mono font-semibold uppercase tracking-[0.14em] text-zinc-500 dark:text-[#B4BED0] shrink-0">
                        {ev.minute ? `${ev.minute} · ` : ''}
                        {ev.detail}
                      </span>
                      <div className="h-px flex-1 bg-zinc-100 dark:bg-[#353F52]" />
                    </div>
                  );
                }

                const teamLabel = ev.side === 'home' ? homeTeam : awayTeam;
                const isPenalty = (ev.detail || '').toLowerCase().includes('penalt');
                const isOwnGoal =
                  /kendi\s*kalesi|\(k\.?k\.?\)|\bkk\b|\bog\b|own[\s_-]*goal/i.test(
                    ev.detail || ''
                  );
                const dotColor =
                  ev.type === 'goal'
                    ? isOwnGoal
                      ? 'bg-rose-500'
                      : 'bg-emerald-500'
                    : ev.type === 'yellow-card'
                      ? 'bg-amber-400'
                      : ev.type === 'red-card' || ev.type === 'yellow-red-card'
                        ? 'bg-rose-500'
                        : ev.type === 'substitution'
                          ? 'bg-sky-500'
                          : 'bg-zinc-400';

                const localizedNote = localizeEventDetail(ev);
                const showNote =
                  ev.type === 'goal'
                    ? isPenalty || isOwnGoal
                    : Boolean(localizedNote && ev.type !== 'substitution');

                return (
                  <div
                    key={`ev-${ev.minute}-${ev.type}-${idx}`}
                    className="relative flex items-start justify-between gap-3"
                  >
                    {/* Tabular Minute */}
                    <span className="absolute -left-12 top-0.5 w-8 text-right font-mono text-[11px] font-semibold text-zinc-500 dark:text-[#B4BED0] tabular-nums">
                      {ev.minute || '·'}
                    </span>

                    {/* Thread Node */}
                    <span
                      aria-hidden="true"
                      className="absolute -left-[15.5px] top-1 w-3 h-3 rounded-full bg-white dark:bg-[#1E2430] border border-zinc-200 dark:border-[#495773] flex items-center justify-center"
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${dotColor}`} />
                    </span>

                    {/* Event Content */}
                    <div className="min-w-0 flex-1 pl-2">
                      {ev.type === 'substitution' ? (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0">
                            <SubArrowIcon />
                            {ev.playerIn || ev.player ? (
                              <button
                                type="button"
                                onClick={() =>
                                  openPlayerCard(ev.playerIn || ev.player || '', teamLabel)
                                }
                                title="Oyuncu Lisans & Transfer Kartını Aç"
                                className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[var(--accent-text)] hover:underline underline-offset-2 truncate cursor-pointer text-left"
                              >
                                {ev.playerIn || ev.player}
                              </button>
                            ) : (
                              <span className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {localizeEventDetail(ev)}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-[#9BA5B7] mt-0.5 truncate">
                            {teamLabel}
                            {ev.playerOut ? (
                              <>
                                {' · Çıkan: '}
                                <button
                                  type="button"
                                  onClick={() => openPlayerCard(ev.playerOut || '', teamLabel)}
                                  title="Oyuncu Lisans & Transfer Kartını Aç"
                                  className="hover:text-[var(--accent-text)] hover:underline underline-offset-2 cursor-pointer"
                                >
                                  {ev.playerOut}
                                </button>
                              </>
                            ) : null}
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5 min-w-0">
                            {ev.type === 'goal' && (
                              <SoccerBallIcon
                                className={`w-3.5 h-3.5 ${isOwnGoal ? 'text-rose-500' : ''}`}
                              />
                            )}
                            {ev.type === 'yellow-card' && <MiniCardIcon color="yellow" />}
                            {ev.type === 'red-card' && <MiniCardIcon color="red" />}
                            {ev.type === 'yellow-red-card' && <DualCardIcon />}
                            {ev.player ? (
                              <button
                                type="button"
                                onClick={() => openPlayerCard(ev.player || '', teamLabel)}
                                title="Oyuncu Lisans & Transfer Kartını Aç"
                                className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[var(--accent-text)] hover:underline underline-offset-2 truncate cursor-pointer text-left"
                              >
                                {ev.player}
                              </button>
                            ) : (
                              <span className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                                {localizedNote}
                              </span>
                            )}
                            {ev.type === 'goal' && isPenalty && (
                              <span className="font-mono text-[10px] font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                                (P)
                              </span>
                            )}
                            {ev.type === 'goal' && isOwnGoal && (
                              <span className="font-mono text-[10px] font-bold text-rose-500 shrink-0">
                                ({lang === 'en' ? 'OG' : 'KK'})
                              </span>
                            )}
                            {ev.type === 'goal' && isExtraTimeGoalMinute(ev.minute) && (
                              <span className="font-mono text-[10px] font-bold text-amber-600 dark:text-accent shrink-0">
                                [{t('extraTimeBadge')}]
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-zinc-500 dark:text-[#9BA5B7] mt-0.5 truncate">
                            {teamLabel}
                            {showNote && localizedNote ? ` · ${localizedNote}` : ''}
                          </p>
                        </>
                      )}
                    </div>

                    {/* Right-aligned Running Score (Goals only) */}
                    {ev.scoreSnapshot && (
                      <span className="font-mono text-xs font-bold text-zinc-900 dark:text-white tabular-nums shrink-0 pt-0.5">
                        {ev.scoreSnapshot}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Penalty Shootout Scored Goals inside Goller tab under "Penaltılar" heading */}
          {hasVisibleShootoutGoals && (
            <div
              className={
                filteredEvents.length > 0
                  ? 'mt-6 pt-5 border-t border-zinc-100 dark:border-white/[0.07]'
                  : ''
              }
            >
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-accent">
                  {lang === 'en' ? 'Penalties' : 'Penaltılar'}
                </span>
                {penaltyScoreText && (
                  <span className="font-mono text-xs font-extrabold text-zinc-900 dark:text-white tabular-nums">
                    {penaltyScoreText}
                  </span>
                )}
              </div>

              <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
                {shootoutGoalEvents.map((ev, idx) => {
                  const teamLabel = ev.side === 'home' ? homeTeam : awayTeam;
                  return (
                    <div
                      key={`pen-goal-${ev.minute}-${idx}`}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                          {ev.minute || 'P'}
                        </span>
                        <SoccerBallIcon className="w-3.5 h-3.5" />
                        <div className="min-w-0">
                          {ev.player ? (
                            <button
                              type="button"
                              onClick={() => openPlayerCard(ev.player || '', teamLabel)}
                              title="Oyuncu Lisans & Transfer Kartını Aç"
                              className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[var(--accent-text)] hover:underline underline-offset-2 truncate cursor-pointer text-left block max-w-full"
                            >
                              {ev.player}
                            </button>
                          ) : (
                            <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {t('scoredPenaltyLabel')}
                            </p>
                          )}
                          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
                            {teamLabel} · {t('scoredPenaltyLabel')}
                          </p>
                        </div>
                      </div>
                      {ev.scoreSnapshot && (
                        <span className="font-mono text-xs font-bold text-zinc-900 dark:text-white tabular-nums shrink-0">
                          {ev.scoreSnapshot}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Full Penalty Shootout Section (All Events tab) */}
          {hasVisibleShootoutInAll && (
            <div className="mt-6 pt-5 border-t border-zinc-100 dark:border-white/[0.07]">
              <div className="flex items-center justify-between gap-2 mb-3">
                <span className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-accent">
                  {t('shootoutTitle')}
                </span>
                {penaltyScoreText && (
                  <span className="font-mono text-xs font-extrabold text-zinc-900 dark:text-white tabular-nums">
                    {penaltyScoreText}
                  </span>
                )}
              </div>

              {(() => {
                const homeKicks = shootoutEvents.filter((ev) => ev.side === 'home');
                const awayKicks = shootoutEvents.filter((ev) => ev.side === 'away');
                if (homeKicks.length === 0 && awayKicks.length === 0) return null;
                return (
                  <div className="grid grid-cols-2 gap-4 py-2.5 mb-4 border-y border-zinc-100 dark:border-white/[0.07]">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {homeKicks.map((kick, i) => {
                        const missed = isShootoutMissedEvent(kick);
                        return (
                          <span
                            key={`sh-h-${i}`}
                            title={`${kick.minute || 'P'} · ${kick.player || ''}`}
                            className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-black text-white ${
                              missed ? 'bg-rose-500' : 'bg-emerald-500'
                            }`}
                          >
                            {missed ? '✕' : '✓'}
                          </span>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                      {awayKicks.map((kick, i) => {
                        const missed = isShootoutMissedEvent(kick);
                        return (
                          <span
                            key={`sh-a-${i}`}
                            title={`${kick.minute || 'P'} · ${kick.player || ''}`}
                            className={`w-5 h-5 rounded-full inline-flex items-center justify-center text-[10px] font-black text-white ${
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

              <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
                {shootoutEvents.map((ev, idx) => {
                  const missed = isShootoutMissedEvent(ev);
                  const teamLabel = ev.side === 'home' ? homeTeam : awayTeam;
                  return (
                    <div
                      key={`pen-${ev.minute}-${idx}`}
                      className="py-2.5 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="w-7 font-mono text-[11px] text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                          {ev.minute || 'P'}
                        </span>
                        {missed ? (
                          <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                        ) : (
                          <SoccerBallIcon className="w-3.5 h-3.5" />
                        )}
                        <div className="min-w-0">
                          {ev.player ? (
                            <button
                              type="button"
                              onClick={() => openPlayerCard(ev.player || '', teamLabel)}
                              title="Oyuncu Lisans & Transfer Kartını Aç"
                              className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 hover:text-[var(--accent-text)] hover:underline underline-offset-2 truncate cursor-pointer text-left block max-w-full"
                            >
                              {ev.player}
                            </button>
                          ) : (
                            <p className="text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                              {missed ? t('missedPenaltyLabel') : t('scoredPenaltyLabel')}
                            </p>
                          )}
                          <p className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
                            {teamLabel} · {missed ? t('missedPenaltyLabel') : t('scoredPenaltyLabel')}
                          </p>
                        </div>
                      </div>
                      {ev.scoreSnapshot && (
                        <span className="font-mono text-xs font-bold text-zinc-900 dark:text-white tabular-nums shrink-0">
                          {ev.scoreSnapshot}
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

/* ----------------------------------------------------------------------------
 * Swiss Touch-Friendly Lineups View (Mobile Switcher + Desktop Side-by-Side)
 * ---------------------------------------------------------------------------- */
const SwissLineupsView: React.FC<{
  homeLineup: KtffTeamLineup;
  awayLineup: KtffTeamLineup;
  homeTeam: string;
  awayTeam: string;
  homeLogo?: string;
  awayLogo?: string;
  selectedSide: 'home' | 'away';
  onSelectSide: (side: 'home' | 'away') => void;
}> = ({
  homeLineup,
  awayLineup,
  homeTeam,
  awayTeam,
  homeLogo,
  awayLogo,
  selectedSide,
  onSelectSide,
}) => {
  return (
    <div>
      {/* Mobile Team Switcher */}
      <div className="flex items-center gap-2 mb-4 md:hidden">
        <button
          type="button"
          onClick={() => onSelectSide('home')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 border transition-colors cursor-pointer min-w-0 ${
            selectedSide === 'home'
              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-[#F5B82E] dark:bg-[#2A3346] dark:text-white'
              : 'border-zinc-200 dark:border-[#353F52] text-zinc-600 dark:text-[#9BA5B7] bg-white dark:bg-[#141820]'
          }`}
        >
          <TeamLogo
            src={homeLineup.logoUrl || homeLogo}
            alt={homeLineup.teamName || homeTeam}
            imgClassName="w-4 h-4 rounded-full bg-white object-contain shrink-0"
          />
          <span className="truncate">{homeLineup.teamName || homeTeam}</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSide('away')}
          className={`flex-1 py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 border transition-colors cursor-pointer min-w-0 ${
            selectedSide === 'away'
              ? 'border-zinc-900 bg-zinc-900 text-white dark:border-[#F5B82E] dark:bg-[#2A3346] dark:text-white'
              : 'border-zinc-200 dark:border-[#353F52] text-zinc-600 dark:text-[#9BA5B7] bg-white dark:bg-[#141820]'
          }`}
        >
          <TeamLogo
            src={awayLineup.logoUrl || awayLogo}
            alt={awayLineup.teamName || awayTeam}
            imgClassName="w-4 h-4 rounded-full bg-white object-contain shrink-0"
          />
          <span className="truncate">{awayLineup.teamName || awayTeam}</span>
        </button>
      </div>

      {/* Mobile: active team only. Desktop (md+): crisp 2-column side-by-side */}
      <div className="md:grid md:grid-cols-2 md:gap-7">
        <div className={selectedSide === 'home' ? 'block' : 'hidden md:block'}>
          <div className="hidden md:flex items-center gap-2 pb-2.5 mb-2 border-b border-zinc-200 dark:border-[#353F52]">
            <TeamLogo
              src={homeLineup.logoUrl || homeLogo}
              alt={homeLineup.teamName || homeTeam}
              imgClassName="w-5 h-5 rounded-full bg-white object-contain border border-zinc-200 dark:border-[#353F52] shrink-0"
            />
            <span className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
              {homeLineup.teamName || homeTeam}
            </span>
          </div>
          <TeamRosterList lineup={homeLineup} teamName={homeLineup.teamName || homeTeam} />
        </div>

        <div className={selectedSide === 'away' ? 'block' : 'hidden md:block'}>
          <div className="hidden md:flex items-center gap-2 pb-2.5 mb-2 border-b border-zinc-200 dark:border-[#353F52]">
            <TeamLogo
              src={awayLineup.logoUrl || awayLogo}
              alt={awayLineup.teamName || awayTeam}
              imgClassName="w-5 h-5 rounded-full bg-white object-contain border border-zinc-200 dark:border-[#353F52] shrink-0"
            />
            <span className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
              {awayLineup.teamName || awayTeam}
            </span>
          </div>
          <TeamRosterList lineup={awayLineup} teamName={awayLineup.teamName || awayTeam} />
        </div>
      </div>
    </div>
  );
};

const TeamRosterList: React.FC<{ lineup: KtffTeamLineup; teamName: string }> = ({
  lineup,
  teamName,
}) => {
  const hasAny =
    lineup.starting.length > 0 || lineup.substitutes.length > 0 || lineup.staff.length > 0;

  if (!hasAny) {
    return (
      <p className="py-8 text-center text-xs text-zinc-400 dark:text-zinc-500">
        Bu takım için kadro listesi henüz girilmedi.
      </p>
    );
  }

  const startingTitle =
    lineup.substitutes.length === 0 && lineup.starting.length > 11 ? 'Kadro' : 'İlk 11';

  return (
    <div>
      {lineup.starting.length > 0 && (
        <div>
          <p className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 mb-1.5">
            {startingTitle} · {lineup.starting.length}
          </p>
          <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
            {lineup.starting.map((p, i) => (
              <SwissPlayerRow key={`st-${i}`} player={p} index={i} teamName={teamName} />
            ))}
          </div>
        </div>
      )}

      {lineup.substitutes.length > 0 && (
        <div className="mt-5">
          <p className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 mb-1.5">
            Yedekler · {lineup.substitutes.length}
          </p>
          <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
            {lineup.substitutes.map((p, i) => (
              <SwissPlayerRow key={`sub-${i}`} player={p} index={i} teamName={teamName} isSub />
            ))}
          </div>
        </div>
      )}

      {lineup.staff.length > 0 && (
        <div className="mt-5">
          <p className="text-[11px] font-semibold text-zinc-400 dark:text-zinc-500 mb-1.5">
            Teknik Ekip
          </p>
          <div className="divide-y divide-zinc-100 dark:divide-white/[0.06]">
            {lineup.staff.map((p, i) => {
              const roleCode = p.number?.trim().toUpperCase() || '';
              const roleLabel = STAFF_ROLE_LABELS[roleCode] || roleCode || 'Görevli';
              return (
                <div
                  key={`staff-${i}`}
                  className="py-2.5 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                      {p.name}
                    </p>
                    <p className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate">
                      {roleLabel}
                    </p>
                  </div>
                  <InlinePlayerEvents badges={p.badges} />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

const SwissPlayerRow: React.FC<{
  player: KtffLineupPlayer;
  index: number;
  teamName: string;
  isSub?: boolean;
}> = ({ player, index, teamName, isSub = false }) => {
  const { openPlayerCard } = useKtffPlayersContext();
  const isGk = player.badges.some((b) => /^Kaleci$/i.test(b) || /^KL$/i.test(b));
  const isCaptain = player.badges.some((b) => /^Kaptan$/i.test(b));
  const visibleBadges = player.badges.filter(
    (b) => !/^Kaleci$/i.test(b) && !/^KL$/i.test(b) && !/^Kaptan$/i.test(b)
  );
  const displayNumber = player.number || String(index + 1);

  return (
    <div className="py-2.5 flex items-center justify-between gap-2.5">
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-6 font-mono text-xs font-bold text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
          {displayNumber}
        </span>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => openPlayerCard(player.name, teamName)}
              title="Oyuncu Lisans & Transfer Kartını Aç"
              className={`text-[13px] truncate text-left hover:text-[var(--accent-text)] hover:underline underline-offset-2 cursor-pointer ${
                isSub
                  ? 'font-medium text-zinc-700 dark:text-zinc-300'
                  : 'font-semibold text-zinc-900 dark:text-zinc-100'
              }`}
            >
              {player.name}
            </button>
            {isCaptain && (
              <span className="text-[10px] font-bold text-[#B57C00] dark:text-accent shrink-0">
                Kaptan
              </span>
            )}
            {isGk && (
              <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400 shrink-0">
                KL
              </span>
            )}
          </div>
        </div>
      </div>

      <InlinePlayerEvents badges={visibleBadges} />
    </div>
  );
};

const InlinePlayerEvents: React.FC<{ badges: string[] }> = ({ badges }) => {
  if (!badges.length) return null;

  return (
    <div className="flex flex-wrap items-center justify-end gap-2 shrink-0">
      {badges.map((raw, idx) => {
        const b = raw.trim();
        if (/^Gol:/i.test(b)) {
          const mins = b.replace(/^Gol:\s*/i, '').trim();
          return (
            <span
              key={`pe-${idx}`}
              title={b}
              className="inline-flex items-center gap-1 font-mono text-[11px] font-bold text-zinc-700 dark:text-zinc-200 tabular-nums"
            >
              <SoccerBallIcon className="w-3.5 h-3.5" />
              {mins && <span>{mins}</span>}
            </span>
          );
        }
        if (/İkinci\s*sarı/i.test(b)) {
          const mins = b.replace(/.*:\s*/, '').trim();
          return (
            <span
              key={`pe-${idx}`}
              title={b}
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-rose-500 tabular-nums"
            >
              <DualCardIcon />
              {mins && <span>{mins}</span>}
            </span>
          );
        }
        if (/Kırmızı\s*kart/i.test(b)) {
          const mins = b.replace(/^Kırmızı\s*kart:\s*/i, '').trim();
          return (
            <span
              key={`pe-${idx}`}
              title={b}
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-rose-500 tabular-nums"
            >
              <MiniCardIcon color="red" />
              {mins && <span>{mins}</span>}
            </span>
          );
        }
        if (/Sarı\s*kart/i.test(b)) {
          const mins = b.replace(/^Sarı\s*kart:\s*/i, '').trim();
          return (
            <span
              key={`pe-${idx}`}
              title={b}
              className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400 tabular-nums"
            >
              <MiniCardIcon color="yellow" />
              {mins && <span>{mins}</span>}
            </span>
          );
        }
        if (/Oyundan\s*çıktı/i.test(b)) {
          const mins = b.replace(/^Oyundan\s*çıktı:\s*/i, '').trim();
          return (
            <span
              key={`pe-${idx}`}
              title={b}
              className="font-mono text-[10.5px] font-medium text-rose-500 tabular-nums"
            >
              ↓ {mins}
            </span>
          );
        }
        if (/Oyuna\s*girdi/i.test(b)) {
          const mins = b.replace(/^Oyuna\s*girdi:\s*/i, '').trim();
          return (
            <span
              key={`pe-${idx}`}
              title={b}
              className="font-mono text-[10.5px] font-medium text-emerald-600 dark:text-emerald-400 tabular-nums"
            >
              ↑ {mins}
            </span>
          );
        }
        return (
          <span
            key={`pe-${idx}`}
            className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400"
          >
            {b}
          </span>
        );
      })}
    </div>
  );
};

/* ----------------------------------------------------------------------------
 * Swiss Key-Value Venue & Referees Ledger
 * ---------------------------------------------------------------------------- */
const SwissMatchInfoView: React.FC<{
  stadium: string;
  city?: string;
  capacity?: string;
  googleMapsUrl?: string;
  isConfirmedFixtureVenue?: boolean;
  dateTimeLabel?: string;
  leagueLabel?: string;
  matchNo: string;
  referees: Array<{ role: string; name: string }>;
}> = ({
  stadium,
  city,
  capacity,
  googleMapsUrl,
  isConfirmedFixtureVenue = true,
  dateTimeLabel,
  leagueLabel,
  matchNo,
  referees,
}) => {
  const { lang, t } = useLanguage();

  return (
    <div className="space-y-6">
      {stadium && (
        <div className="rounded-2xl border border-zinc-200/80 dark:border-[#353F52] bg-zinc-50/80 dark:bg-[#141820] p-4 sm:p-5 flex flex-col items-center text-center">
          <div className="w-12 h-12 rounded-full bg-white dark:bg-[#1E2430] border border-zinc-200 dark:border-[#353F52] flex items-center justify-center mb-3">
            <MapPin className="w-5 h-5 text-[var(--accent-text)]" />
          </div>
          <p className="text-sm sm:text-base font-extrabold text-zinc-900 dark:text-white leading-snug">
            {stadium}
          </p>
          <p className="mt-1 text-[10.5px] font-bold uppercase tracking-[0.12em] text-zinc-500 dark:text-[#9BA5B7]">
            {isConfirmedFixtureVenue
              ? lang === 'en'
                ? 'MATCH VENUE'
                : 'MAÇIN OYNANDIĞI SAHA'
              : lang === 'en'
                ? 'REGISTERED HOME VENUE'
                : 'EV SAHİBİ KULÜP SAHASI'}
          </p>
          {(city || capacity) && (
            <div className="mt-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              {city && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  <span>{city.toLocaleUpperCase('tr-TR')}</span>
                </span>
              )}
              {capacity && (
                <span className="text-zinc-500 dark:text-[#9BA5B7] font-mono text-[11px]">
                  {lang === 'en' ? 'Capacity:' : 'Kapasite:'} {capacity}
                </span>
              )}
            </div>
          )}
          {googleMapsUrl && (
            <a
              href={googleMapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3.5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors"
            >
              <MapPin className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Venue Location (Google Maps)' : 'Sahanın Konumu'}</span>
              <ExternalLink className="w-3 h-3 opacity-80" />
            </a>
          )}
        </div>
      )}

      <div>
        <p className="text-[11px] font-semibold text-zinc-500 dark:text-[#9BA5B7] mb-1.5">
          {t('stadiumAndMatchInfo')}
        </p>
        <div className="divide-y divide-zinc-100 dark:divide-[#353F52] text-xs">
          <div className="py-3 flex items-center justify-between gap-4">
            <span className="text-zinc-500 dark:text-[#9BA5B7] shrink-0">{t('stadiumLabel')}</span>
            <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-right">
              {stadium || t('notSpecified')}
            </span>
          </div>
          {city && (
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-zinc-500 dark:text-[#9BA5B7] shrink-0">Şehir / Bölge</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-right">
                {city}
              </span>
            </div>
          )}
          {capacity && (
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-zinc-500 dark:text-[#9BA5B7] shrink-0">Kapasite</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-right font-mono">
                {capacity}
              </span>
            </div>
          )}
          {dateTimeLabel && (
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-zinc-500 dark:text-[#9BA5B7] shrink-0">Tarih & Saat</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-right">
                {dateTimeLabel}
              </span>
            </div>
          )}
          {leagueLabel && (
            <div className="py-3 flex items-center justify-between gap-4">
              <span className="text-zinc-500 dark:text-[#9BA5B7] shrink-0">Organizasyon</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-right">
                {leagueLabel}
              </span>
            </div>
          )}
          <div className="py-3 flex items-center justify-between gap-4">
            <span className="text-zinc-500 dark:text-[#9BA5B7] shrink-0">Maç Numarası</span>
            <span className="font-mono font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums">
              #{matchNo}
            </span>
          </div>
        </div>
      </div>

      <div>
        <p className="text-[11px] font-semibold text-zinc-500 dark:text-[#9BA5B7] mb-1.5">
          {t('refereesAndOfficials')}
        </p>
        {referees.length > 0 ? (
          <div className="divide-y divide-zinc-100 dark:divide-[#353F52] text-xs">
            {referees.map((off, idx) => (
              <div
                key={`${off.role}-${off.name}-${idx}`}
                className="py-3 flex items-center justify-between gap-4"
              >
                <span className="text-zinc-400 dark:text-zinc-500 shrink-0">{off.role}</span>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100 text-right">
                  {off.name}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-8 text-center">
            <UserCheck className="w-6 h-6 text-zinc-300 dark:text-zinc-600 mx-auto mb-2" />
            <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              {t('noRefereesYet')}
            </p>
            <p className="mt-1 text-[11px] text-zinc-400 dark:text-zinc-500">
              {t('noRefereesHint')}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
