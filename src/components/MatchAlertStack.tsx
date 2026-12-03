import React from 'react';
import {
  BellRing,
  Clock,
  Radio,
  Trophy,
  X,
} from 'lucide-react';
import type { MatchAlertNotification } from '../types';
import { RefereeWhistleIcon } from './RefereeWhistleIcon';
import { TeamLogo } from './TeamLogo';

interface MatchAlertStackProps {
  alerts: MatchAlertNotification[];
  onDismiss: (id: string) => void;
  onInspectMatch?: (matchId: string) => void;
}

interface AlertVisualMeta {
  statusCode: string;
  statusLabel: string;
  accentBar: string;
  borderClass: string;
  iconBgClass: string;
  badgeClass: string;
  scorePillClass: string;
  leagueTextClass: string;
  Icon: React.ComponentType<{ className?: string }>;
  pulseDot?: boolean;
}

function getAlertVisualMeta(type: MatchAlertNotification['type']): AlertVisualMeta {
  switch (type) {
    case 'kickoff':
      return {
        statusCode: 'CANLI',
        statusLabel: 'CANLI YAYIN',
        accentBar: 'bg-red-600',
        borderClass:
          'border-red-500/60 shadow-[0_18px_44px_rgba(220,38,38,0.22)] dark:shadow-[0_18px_44px_rgba(220,38,38,0.32)]',
        iconBgClass: 'bg-red-600 text-white',
        badgeClass: 'bg-red-600 text-white',
        scorePillClass: 'bg-red-600 text-white shadow-[0_0_12px_rgba(220,38,38,0.35)]',
        leagueTextClass: 'text-red-600 dark:text-red-400',
        Icon: Radio,
        pulseDot: true,
      };
    case 'goal':
      return {
        statusCode: 'GOL · CANLI',
        statusLabel: 'GOL BİLDİRİMİ',
        accentBar: 'bg-emerald-600',
        borderClass:
          'border-emerald-500/65 shadow-[0_18px_44px_rgba(16,185,129,0.22)] dark:shadow-[0_18px_44px_rgba(16,185,129,0.3)]',
        iconBgClass: 'bg-emerald-600 text-white',
        badgeClass: 'bg-emerald-600 text-white',
        scorePillClass: 'bg-emerald-600 text-white shadow-[0_0_12px_rgba(16,185,129,0.35)]',
        leagueTextClass: 'text-emerald-700 dark:text-emerald-400',
        Icon: Trophy,
        pulseDot: true,
      };
    case 'halftime':
      return {
        statusCode: 'İY',
        statusLabel: 'DEVRE ARASI',
        accentBar: 'bg-amber-500',
        borderClass:
          'border-amber-500/65 shadow-[0_18px_44px_rgba(245,158,11,0.22)] dark:shadow-[0_18px_44px_rgba(245,158,11,0.28)]',
        iconBgClass: 'bg-amber-500 text-zinc-950',
        badgeClass: 'bg-amber-500 text-zinc-950',
        scorePillClass: 'bg-amber-500 text-zinc-950',
        leagueTextClass: 'text-amber-700 dark:text-amber-400',
        Icon: RefereeWhistleIcon,
      };
    case 'secondhalf':
      return {
        statusCode: '2. YARI',
        statusLabel: '2. YARI BAŞLADI',
        accentBar: 'bg-red-600',
        borderClass:
          'border-red-500/60 shadow-[0_18px_44px_rgba(220,38,38,0.22)] dark:shadow-[0_18px_44px_rgba(220,38,38,0.32)]',
        iconBgClass: 'bg-red-600 text-white',
        badgeClass: 'bg-red-600 text-white',
        scorePillClass: 'bg-red-600 text-white shadow-[0_0_12px_rgba(220,38,38,0.35)]',
        leagueTextClass: 'text-red-600 dark:text-red-400',
        Icon: Radio,
        pulseDot: true,
      };
    case 'extratime':
      return {
        statusCode: 'UZT',
        statusLabel: 'UZATMALAR',
        accentBar: 'bg-amber-500',
        borderClass:
          'border-amber-500/65 shadow-[0_18px_44px_rgba(245,158,11,0.22)] dark:shadow-[0_18px_44px_rgba(245,158,11,0.28)]',
        iconBgClass: 'bg-amber-500 text-zinc-950',
        badgeClass: 'bg-amber-500 text-zinc-950',
        scorePillClass: 'bg-amber-500 text-zinc-950',
        leagueTextClass: 'text-amber-700 dark:text-amber-400',
        Icon: RefereeWhistleIcon,
        pulseDot: true,
      };
    case 'extratimeht':
      return {
        statusCode: 'UZT İY',
        statusLabel: 'UZATMA DEVRE ARASI',
        accentBar: 'bg-amber-500',
        borderClass:
          'border-amber-500/65 shadow-[0_18px_44px_rgba(245,158,11,0.22)] dark:shadow-[0_18px_44px_rgba(245,158,11,0.28)]',
        iconBgClass: 'bg-amber-500 text-zinc-950',
        badgeClass: 'bg-amber-500 text-zinc-950',
        scorePillClass: 'bg-amber-500 text-zinc-950',
        leagueTextClass: 'text-amber-700 dark:text-amber-400',
        Icon: RefereeWhistleIcon,
      };
    case 'extratime2h':
      return {
        statusCode: 'UZT 2.D',
        statusLabel: 'UZATMA 2. DEVRE',
        accentBar: 'bg-red-600',
        borderClass:
          'border-red-500/60 shadow-[0_18px_44px_rgba(220,38,38,0.22)] dark:shadow-[0_18px_44px_rgba(220,38,38,0.32)]',
        iconBgClass: 'bg-red-600 text-white',
        badgeClass: 'bg-red-600 text-white',
        scorePillClass: 'bg-red-600 text-white shadow-[0_0_12px_rgba(220,38,38,0.35)]',
        leagueTextClass: 'text-red-600 dark:text-red-400',
        Icon: Radio,
        pulseDot: true,
      };
    case 'penalties':
      return {
        statusCode: 'PEN',
        statusLabel: 'SERİ PENALTILAR',
        accentBar: 'bg-rose-600',
        borderClass:
          'border-rose-500/65 shadow-[0_18px_44px_rgba(225,29,72,0.22)] dark:shadow-[0_18px_44px_rgba(225,29,72,0.32)]',
        iconBgClass: 'bg-rose-600 text-white',
        badgeClass: 'bg-rose-600 text-white',
        scorePillClass: 'bg-rose-600 text-white shadow-[0_0_12px_rgba(225,29,72,0.35)]',
        leagueTextClass: 'text-rose-700 dark:text-rose-400',
        Icon: Trophy,
        pulseDot: true,
      };
    case 'fulltime':
      return {
        statusCode: 'MS',
        statusLabel: 'MAÇ SONUCU',
        accentBar: 'bg-zinc-900 dark:bg-zinc-200',
        borderClass:
          'border-zinc-400/70 dark:border-zinc-600/80 shadow-[0_18px_44px_rgba(0,0,0,0.2)] dark:shadow-[0_18px_44px_rgba(0,0,0,0.45)]',
        iconBgClass: 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950',
        badgeClass: 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950',
        scorePillClass: 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950',
        leagueTextClass: 'text-zinc-700 dark:text-zinc-300',
        Icon: RefereeWhistleIcon,
      };
    case 'reminder':
      return {
        statusCode: 'YAKLAŞIYOR',
        statusLabel: 'HATIRLATICI',
        accentBar: 'bg-sky-600',
        borderClass:
          'border-sky-500/60 shadow-[0_18px_44px_rgba(2,132,199,0.2)] dark:shadow-[0_18px_44px_rgba(2,132,199,0.28)]',
        iconBgClass: 'bg-sky-600 text-white',
        badgeClass: 'bg-sky-600 text-white',
        scorePillClass: 'bg-sky-600 text-white',
        leagueTextClass: 'text-sky-700 dark:text-sky-400',
        Icon: Clock,
      };
    case 'test':
    default:
      return {
        statusCode: 'CANLI',
        statusLabel: 'BİLDİRİM TESTİ',
        accentBar: 'bg-red-600',
        borderClass:
          'border-red-500/60 shadow-[0_18px_44px_rgba(220,38,38,0.22)] dark:shadow-[0_18px_44px_rgba(220,38,38,0.3)]',
        iconBgClass: 'bg-red-600 text-white',
        badgeClass: 'bg-red-600 text-white',
        scorePillClass: 'bg-red-600 text-white',
        leagueTextClass: 'text-red-600 dark:text-red-400',
        Icon: BellRing,
        pulseDot: true,
      };
  }
}

function formatB2Headline(alert: MatchAlertNotification): string {
  const title = (alert.title || '').trim();
  const hasLeadingEmoji = /^[🔴⚽⏱️⏰🔔🥅]/u.test(title);
  if (hasLeadingEmoji) return title;
  switch (alert.type) {
    case 'reminder':
      return `⏰ ${title}`;
    case 'kickoff':
      return title.toLowerCase().includes('canlı') ? `🔴 ${title}` : `🔴 CANLI · ${title}`;
    case 'secondhalf':
      return title.toLowerCase().includes('canlı') ? `🔴 ${title}` : `🔴 CANLI · ${title}`;
    case 'goal':
      return `⚽ ${title}`;
    case 'halftime':
      return title.includes('İY') ? `⏱️ ${title}` : `⏱️ İY · ${title}`;
    case 'extratime':
      return title.includes('UZT') ? `⏱️ ${title}` : `⏱️ UZT · ${title}`;
    case 'extratimeht':
      return title.includes('UZT') ? `⏱️ ${title}` : `⏱️ UZT İY · ${title}`;
    case 'extratime2h':
      return title.includes('UZT') || title.toLowerCase().includes('canlı')
        ? `🔴 ${title}`
        : `🔴 UZT · ${title}`;
    case 'penalties':
      return title.includes('PEN') ? `🥅 ${title}` : `🥅 PEN · ${title}`;
    case 'fulltime':
      return title.includes('PEN')
        ? `🥅 ${title}`
        : title.includes('UZT')
          ? `⏱️ ${title}`
          : title.includes('MS')
            ? `⏱️ ${title}`
            : `⏱️ MS · ${title}`;
    case 'test':
    default:
      return `⚽ ${title}`;
  }
}

function splitB2BodyLines(alert: MatchAlertNotification): { primaryLine: string; secondaryLine: string } {
  const rawLines = (alert.body || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (rawLines.length >= 2) {
    return {
      primaryLine: rawLines[0],
      secondaryLine: rawLines.slice(1).join(' · '),
    };
  }

  const single = rawLines[0] || '';
  if (alert.type === 'reminder') {
    return {
      primaryLine: single || `${alert.homeTeam} - ${alert.awayTeam}`,
      secondaryLine: alert.leagueName || 'KTFF Canlı Skor',
    };
  }

  if (single.includes(' · ')) {
    const idx = single.indexOf(' · ');
    return {
      primaryLine: single.slice(0, idx).trim(),
      secondaryLine: single.slice(idx + 3).trim(),
    };
  }

  const fallbackMatchLine =
    alert.scoreText && alert.scoreText !== 'vs' && alert.scoreText !== 'CANLI' && alert.scoreText !== 'İY'
      ? `${alert.homeTeam} ${alert.scoreText} ${alert.awayTeam}`
      : `${alert.homeTeam} - ${alert.awayTeam}`;

  const fallbackSubLine =
    alert.type === 'halftime'
      ? 'Devre Arası'
      : alert.type === 'secondhalf'
        ? 'İkinci yarı başladı'
        : alert.type === 'extratime'
          ? 'Uzatmalara gidildi'
          : alert.type === 'extratimeht'
            ? 'Uzatma Devre Arası'
            : alert.type === 'extratime2h'
              ? 'Uzatma 2. devresi başladı'
              : alert.type === 'penalties'
                ? 'Seri penaltı atışları başladı'
                : alert.type === 'kickoff'
                  ? 'Karşılaşma başladı'
                  : alert.type === 'goal'
                    ? 'Canlı'
                    : alert.type === 'fulltime'
                      ? 'Maç Sonucu'
                      : alert.leagueName || '';

  return {
    primaryLine: single || fallbackMatchLine,
    secondaryLine: fallbackSubLine,
  };
}

export const MatchAlertStack: React.FC<MatchAlertStackProps> = ({
  alerts,
  onDismiss,
  onInspectMatch,
}) => {
  if (alerts.length === 0) return null;

  // Show at most 3 stacked alerts on mobile so content stays unobstructed
  const visibleAlerts = alerts.slice(0, 3);

  return (
    <div
      aria-live="assertive"
      className="fixed bottom-3 left-3 right-3 sm:bottom-5 sm:left-auto sm:right-6 sm:w-[420px] z-50 space-y-2.5 pointer-events-none"
    >
      {visibleAlerts.map((alert) => {
        const meta = getAlertVisualMeta(alert.type);
        const canInspect = Boolean(onInspectMatch && alert.matchId && alert.matchId !== 'test-match');
        const headline = formatB2Headline(alert);
        const { primaryLine, secondaryLine } = splitB2BodyLines(alert);

        return (
          <div
            key={alert.id}
            role={canInspect ? 'button' : 'status'}
            tabIndex={canInspect ? 0 : undefined}
            onClick={canInspect ? () => onInspectMatch?.(alert.matchId) : undefined}
            onKeyDown={
              canInspect
                ? (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onInspectMatch?.(alert.matchId);
                    }
                  }
                : undefined
            }
            className={`pointer-events-auto relative overflow-hidden rounded-[22px] border bg-white/95 dark:bg-[#191B24]/95 backdrop-blur-md ${meta.borderClass} ${
              canInspect ? 'cursor-pointer active:scale-[0.99] transition-transform' : ''
            }`}
          >
            {/* Subtle top status accent bar */}
            <div aria-hidden="true" className={`h-[3px] w-full ${meta.accentBar}`} />

            <div className="px-3.5 py-3 flex items-center gap-3">
              {/* Left: Fixed Official CegaAjans App Logo */}
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-xl overflow-hidden shrink-0 border border-zinc-200/80 dark:border-white/15 bg-[#E5E7EB] shadow-xs">
                <img
                  src="/assets/aistudio/web-cega-logo-v3.jpg"
                  alt="CegaAjans"
                  className="w-full h-full object-cover"
                  loading="eager"
                  decoding="async"
                />
              </div>

              {/* Center: B2 Crisp 3-Line Notification Copy */}
              <div className="min-w-0 flex-1">
                <p className="text-[13px] sm:text-[13.5px] font-extrabold text-zinc-950 dark:text-white leading-snug line-clamp-1">
                  {headline}
                </p>
                <p className="mt-0.5 text-[12.5px] sm:text-[13px] font-semibold text-zinc-900 dark:text-zinc-100 leading-snug line-clamp-1">
                  {primaryLine}
                </p>
                {secondaryLine && (
                  <p className="mt-0.5 text-[11.5px] sm:text-xs font-medium text-zinc-600 dark:text-zinc-300 leading-snug line-clamp-1">
                    {secondaryLine}
                  </p>
                )}
              </div>

              {/* Right: Time/Dismiss + B2 White Dual-Club Crest Box */}
              <div className="shrink-0 flex flex-col items-end justify-between gap-1.5 self-stretch">
                <div className="flex items-center gap-1">
                  <span className="text-[10.5px] font-medium text-zinc-500 dark:text-zinc-400">
                    şimdi
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDismiss(alert.id);
                    }}
                    className="inline-flex items-center justify-center w-6 h-6 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer touch-manipulation"
                    aria-label="Bildirimi kapat"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* B2 Crisp White Rounded Square with Both Real Team Logos */}
                <div
                  className="rounded-xl bg-white border border-zinc-200/95 shadow-xs px-1.5 py-1.5 flex items-center justify-center gap-1"
                  aria-label={`${alert.homeTeam} - ${alert.awayTeam}`}
                >
                  <TeamLogo
                    src={alert.homeLogo}
                    alt={alert.homeTeam}
                    imgClassName="w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full object-contain shrink-0"
                    shieldClassName="w-5 h-5 text-zinc-400 shrink-0"
                  />
                  <TeamLogo
                    src={alert.awayLogo}
                    alt={alert.awayTeam}
                    imgClassName="w-6 h-6 sm:w-[26px] sm:h-[26px] rounded-full object-contain shrink-0"
                    shieldClassName="w-5 h-5 text-zinc-400 shrink-0"
                  />
                </div>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

