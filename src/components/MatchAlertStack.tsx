import React from 'react';
import {
  BellRing,
  Clock,
  Radio,
  Trophy,
  Volume2,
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
      className="fixed bottom-3 left-3 right-3 sm:bottom-5 sm:left-auto sm:right-6 sm:w-[410px] z-50 space-y-2.5 pointer-events-none"
    >
      {visibleAlerts.map((alert) => {
        const meta = getAlertVisualMeta(alert.type);
        const StatusIcon = meta.Icon;
        const canInspect = Boolean(onInspectMatch && alert.matchId && alert.matchId !== 'test-match');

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
            className={`pointer-events-auto relative overflow-hidden rounded-2xl border bg-white dark:bg-[#191B24] ${meta.borderClass} ${
              canInspect ? 'cursor-pointer active:scale-[0.99] transition-transform' : ''
            }`}
          >
            {/* Color-coded status accent bar at top */}
            <div aria-hidden="true" className={`h-1 w-full ${meta.accentBar}`} />

            <div className="p-3.5 sm:p-4">
              {/* Top Header Row: Status Icon + Status Badge + League + Close */}
              <div className="flex items-start justify-between gap-2.5">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`inline-flex items-center justify-center w-9 h-9 rounded-xl shrink-0 shadow-xs ${meta.iconBgClass}`}
                  >
                    <StatusIcon className="w-4.5 h-4.5" />
                  </span>

                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md font-mono text-[10.5px] font-extrabold tracking-wide ${meta.badgeClass}`}
                      >
                        {meta.pulseDot && (
                          <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                        )}
                        <span>{meta.statusCode}</span>
                      </span>

                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-800/90 text-[10px] font-semibold text-zinc-600 dark:text-zinc-300">
                        <Volume2 className="w-2.5 h-2.5 shrink-0" />
                        <span>SESLİ</span>
                      </span>
                    </div>

                    <p
                      className={`mt-1 text-[11px] sm:text-xs font-bold truncate ${meta.leagueTextClass}`}
                    >
                      {alert.leagueName || 'KTFF Canlı Skor'}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDismiss(alert.id);
                  }}
                  className="inline-flex items-center justify-center w-8 h-8 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors shrink-0 cursor-pointer touch-manipulation"
                  aria-label="Bildirimi kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Bold, Mobile-Legible Alert Title */}
              <p className="mt-2 text-[13.5px] sm:text-sm font-extrabold text-zinc-950 dark:text-white leading-snug">
                {alert.title}
              </p>

              {/* High-Contrast Mobile Scoreboard Strip with Team Logos & Wrapping Names */}
              <div className="mt-2.5 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-xl bg-zinc-100/95 dark:bg-[#232632] border border-zinc-200 dark:border-zinc-700/80 px-2.5 py-2.5 sm:px-3">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <TeamLogo
                    src={alert.homeLogo}
                    alt={alert.homeTeam}
                    imgClassName="w-6 h-6 sm:w-7 sm:h-7 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0"
                    shieldClassName="w-5 h-5 text-zinc-400 dark:text-zinc-500 shrink-0"
                  />
                  <span className="text-xs sm:text-[13px] font-bold text-zinc-950 dark:text-white leading-tight line-clamp-2 break-words">
                    {alert.homeTeam}
                  </span>
                </div>

                <span
                  className={`px-2.5 py-1 rounded-lg font-mono text-xs sm:text-sm font-black tabular-nums whitespace-nowrap shrink-0 ${meta.scorePillClass}`}
                >
                  {alert.scoreText || meta.statusCode}
                </span>

                <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0">
                  <span className="text-xs sm:text-[13px] font-bold text-zinc-950 dark:text-white text-right leading-tight line-clamp-2 break-words">
                    {alert.awayTeam}
                  </span>
                  <TeamLogo
                    src={alert.awayLogo}
                    alt={alert.awayTeam}
                    imgClassName="w-6 h-6 sm:w-7 sm:h-7 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0"
                    shieldClassName="w-5 h-5 text-zinc-400 dark:text-zinc-500 shrink-0"
                  />
                </div>
              </div>

              {/* Clean, High-Contrast Mobile Body Copy */}
              <p className="mt-2 text-xs sm:text-[12.5px] text-zinc-700 dark:text-zinc-200 leading-relaxed">
                {alert.body}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};
