import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  ChevronRight,
  RefreshCw,
  Volume2,
  X,
} from 'lucide-react';
import type { KtffLivePayload, KtffMatchItem, MatchReminder } from '../types';
import {
  isMatchWithinMinutesOfStarting,
  isReminderDisabledLeague,
  isReminderWithinMinutesOfStarting,
} from '../utils/matchReminders';
import { TeamLogo } from './TeamLogo';
import { requestNotificationPermissionNow } from '../lib/webPush';
import { useLanguage } from '../lib/i18n';
import {
  getCyprusUtcOffsetHours,
  getMatchSortTimestamp,
  isUnknownMatchTime,
} from '../data/supabaseMatches';

interface LiveScoreBarProps {
  liveData: KtffLivePayload | null;
  loading: boolean;
  reminders: MatchReminder[];
  allMatchNotificationsEnabled?: boolean;
  onToggleAllMatchNotifications?: () => void;
  onToggleReminder: (match: KtffMatchItem, minutesBefore?: number) => void;
  onRemoveReminder?: (matchId: string) => void;
  onClearAllReminders?: () => void;
  onTestNotification?: () => void;
  onRefresh: () => void;
  onSelectMatch: (match: KtffMatchItem) => void;
  onOpenKtffPage: (leagueSlug?: string) => void;
}

const getBarPhaseLabel = (
  match: KtffMatchItem,
  t: (k: 'extraTimeBreakShort' | 'halfTimeShort' | 'liveBadge' | 'fullTimeShort') => string
): string => {
  if (match.isHalfTime) {
    return /uzatma|uzt/i.test(`${match.status || ''} ${match.minute || ''}`)
      ? t('extraTimeBreakShort')
      : t('halfTimeShort');
  }
  if (match.isLive) {
    return match.minute || t('liveBadge');
  }
  if (match.isPlayed) {
    if (match.penaltyScoreText) {
      return `Pen. ${match.penaltyScoreText.replace(/\s+/g, '')}`;
    }
    if (/pen/i.test(match.status || '')) {
      return (match.status || '').replace(/^Maç Sonucu\s*·\s*/i, '');
    }
    if (/uzt|uzatma/i.test(match.status || '')) {
      return 'MS (Uzt.)';
    }
    return t('fullTimeShort');
  }
  return '';
};

export const LiveScoreBar: React.FC<LiveScoreBarProps> = React.memo(({
  liveData,
  loading,
  reminders,
  allMatchNotificationsEnabled = false,
  onToggleAllMatchNotifications,
  onToggleReminder,
  onRemoveReminder,
  onClearAllReminders,
  onTestNotification,
  onRefresh,
  onSelectMatch,
  onOpenKtffPage,
}) => {
  const { t } = useLanguage();
  const [reminderMenuOpen, setReminderMenuOpen] = useState(false);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [seenReminderIds, setSeenReminderIds] = useState<string[]>(() => {
    try {
      const raw = sessionStorage.getItem('cegaajans_seen_reminder_ids');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const desktopMenuRef = useRef<HTMLDivElement>(null);
  const mobileMenuRef = useRef<HTMLDivElement>(null);
  const desktopTickerViewportRef = useRef<HTMLDivElement>(null);
  const [desktopTickerPaused, setDesktopTickerPaused] = useState(false);
  const [mobileTickerPaused, setMobileTickerPaused] = useState(false);
  const mobileViewportRef = useRef<HTMLDivElement>(null);
  const mobileTrackRef = useRef<HTMLDivElement>(null);
  const mobileFirstSetRef = useRef<HTMLDivElement>(null);
  const mobileDidDragRef = useRef(false);
  const mobileDragSessionRef = useRef<{
    active: boolean;
    anim: Animation | null;
    setWidth: number;
    durationMs: number;
    startTimeMs: number;
    startX: number;
    lastX: number;
    lastMoveAt: number;
    velocityPxPerSec: number;
    inertiaRafId: number;
    resumeTimerId: number;
  }>({
    active: false,
    anim: null,
    setWidth: 0,
    durationMs: 28000,
    startTimeMs: 0,
    startX: 0,
    lastX: 0,
    lastMoveAt: 0,
    velocityPxPerSec: 0,
    inertiaRafId: 0,
    resumeTimerId: 0,
  });

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (!reminderMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      const inDesktop = desktopMenuRef.current?.contains(target);
      const inMobile = mobileMenuRef.current?.contains(target);
      if (!inDesktop && !inMobile) {
        setReminderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [reminderMenuOpen]);

  const liveMatches = liveData?.liveMatches || [];
  const todayMatches = liveData?.todayMatches || [];
  const recentResults = liveData?.recentResults || [];

  const activeReminders = useMemo(() => {
    const activePool = [...liveMatches, ...todayMatches];
    return reminders.filter((r) => {
      if (!r || r.finishedNotified) return false;
      if (isReminderDisabledLeague(r.leagueSlug, r.leagueName)) return false;
      if (!liveData || activePool.length === 0) return true;
      const matched =
        activePool.find((m) => m.id === r.matchId) ||
        activePool.find(
          (m) =>
            (!r.leagueSlug || m.leagueSlug === r.leagueSlug) &&
            (!r.leagueName || m.leagueName === r.leagueName) &&
            m.homeTeam.toLowerCase() === r.homeTeam.toLowerCase() &&
            m.awayTeam.toLowerCase() === r.awayTeam.toLowerCase()
        );
      return Boolean(
        matched &&
          !matched.isPlayed &&
          !isReminderDisabledLeague(matched.leagueSlug, matched.leagueName)
      );
    });
  }, [reminders, liveData, liveMatches, todayMatches]);

  const unseenReminderCount = useMemo(
    () => activeReminders.filter((r) => !seenReminderIds.includes(r.matchId)).length,
    [activeReminders, seenReminderIds]
  );

  const handleToggleReminderMenu = () => {
    const next = !reminderMenuOpen;
    if (next) {
      // Trigger native W3C Push notification permission synchronously inside the click gesture
      void requestNotificationPermissionNow();
    }
    setReminderMenuOpen(next);
    if (next && activeReminders.length > 0) {
      const nextSeen = Array.from(
        new Set([...seenReminderIds, ...activeReminders.map((r) => r.matchId)])
      );
      setSeenReminderIds(nextSeen);
      try {
        sessionStorage.setItem('cegaajans_seen_reminder_ids', JSON.stringify(nextSeen));
      } catch {
        // Ignore storage error
      }
    }
  };

  // Rolling 1-week Cyprus calendar window (Mon 00:00 -> Sun 23:59), automatically rotating each week
  const baseItems = useMemo(() => {
    const offsetMs = getCyprusUtcOffsetHours(nowTick) * 3_600_000;
    const cyprusNow = new Date(nowTick + offsetMs);
    const dayOfWeek = cyprusNow.getUTCDay(); // 0=Sun..6=Sat
    const daysSinceMonday = (dayOfWeek + 6) % 7;
    const weekStartLocalMs = Date.UTC(
      cyprusNow.getUTCFullYear(),
      cyprusNow.getUTCMonth(),
      cyprusNow.getUTCDate() - daysSinceMonday,
      0,
      0,
      0,
      0
    );
    const weekStartMs = weekStartLocalMs - offsetMs;
    const weekEndMs = weekStartMs + 7 * 86_400_000 - 1;

    const isInCurrentWeek = (m: KtffMatchItem) => {
      const ts = getMatchSortTimestamp(m);
      return Number.isFinite(ts) && ts >= weekStartMs && ts <= weekEndMs;
    };

    const weekUpcoming = todayMatches.filter(isInCurrentWeek);
    const weekRecent = recentResults.filter(isInCurrentWeek);

    const hasWeekPool = weekUpcoming.length > 0 || weekRecent.length > 0;
    const poolUpcoming = hasWeekPool ? weekUpcoming : todayMatches.slice(0, 14);
    const poolRecent = hasWeekPool ? weekRecent : recentResults.slice(0, 8);

    const seen = new Set<string>();
    const list: KtffMatchItem[] = [];
    const sourcePool =
      liveMatches.length > 0 ? liveMatches : [...poolUpcoming, ...poolRecent];

    for (const m of sourcePool) {
      const key = `${m.leagueSlug || 'ktff'}-${m.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push(m);
        if (liveMatches.length === 0 && list.length >= 12) break;
      }
    }
    return list;
  }, [liveMatches, todayMatches, recentResults, nowTick]);

  const reminderCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: KtffMatchItem[] = [];
    for (const m of [...liveMatches, ...todayMatches.slice(0, 24)]) {
      if (m.isPlayed && !m.isLive && !m.isHalfTime) continue;
      if (isReminderDisabledLeague(m.leagueSlug, m.leagueName)) continue;
      if (!seen.has(m.id)) {
        seen.add(m.id);
        list.push(m);
      }
    }
    return list;
  }, [liveMatches, todayMatches]);

  const repeatCount =
    baseItems.length > 0 && baseItems.length < 4 ? Math.ceil(4 / baseItems.length) : 1;
  const halfItems = useMemo(
    () =>
      Array.from({ length: repeatCount }, (_, repIdx) =>
        baseItems.map((match) => ({ match, repIdx }))
      ).flat(),
    [baseItems, repeatCount]
  );

  // Desktop & mobile GPU-compositor ticker durations (constant calm px/s speed)
  const desktopDurationSeconds = Math.max(26, Number((halfItems.length * 4.5).toFixed(1)));
  const mobileDurationSeconds = Math.max(20, Number((halfItems.length * 4.85).toFixed(1)));
  const hasStartingSoonReminder =
    activeReminders.some((r) => isReminderWithinMinutesOfStarting(r, 30, nowTick)) ||
    baseItems.some(
      (m) =>
        activeReminders.some((r) => r.matchId === m.id) &&
        isMatchWithinMinutesOfStarting(m, 30, nowTick)
    );

  // Mobile GPU-compositor CSS marquee + WAAPI touch/mouse scrub on horizontal swipe
  // Zero requestAnimationFrame runs during idle playback or vertical scrolling.
  useEffect(() => {
    const viewport = mobileViewportRef.current;
    const track = mobileTrackRef.current;
    const firstSet = mobileFirstSetRef.current;
    if (!viewport || !track || !firstSet || baseItems.length <= 1) {
      setMobileTickerPaused(false);
      return;
    }

    const durationMs = mobileDurationSeconds * 1000;
    const session = mobileDragSessionRef.current;
    session.durationMs = durationMs;

    const wrapTimeMs = (val: number) => ((val % durationMs) + durationMs) % durationMs;

    const stopPendingResume = () => {
      if (session.inertiaRafId) {
        cancelAnimationFrame(session.inertiaRafId);
        session.inertiaRafId = 0;
      }
      if (session.resumeTimerId) {
        window.clearTimeout(session.resumeTimerId);
        session.resumeTimerId = 0;
      }
    };

    const getTrackAnim = (): Animation | null => {
      if (typeof track.getAnimations !== 'function') return null;
      return track.getAnimations()[0] ?? null;
    };

    const beginScrub = (clientX: number) => {
      stopPendingResume();
      const anim = getTrackAnim();
      const setWidth = firstSet.offsetWidth;
      session.anim = anim;
      session.setWidth = setWidth;
      session.startX = clientX;
      session.lastX = clientX;
      session.lastMoveAt = performance.now();
      session.velocityPxPerSec = 0;
      if (anim && setWidth > 0) {
        const rawTime = typeof anim.currentTime === 'number' ? anim.currentTime : 0;
        session.startTimeMs = wrapTimeMs(rawTime);
        anim.pause();
      } else {
        session.startTimeMs = 0;
      }
      session.active = true;
    };

    const moveScrub = (clientX: number) => {
      if (!session.active) return;
      const now = performance.now();
      const dt = Math.max(1, now - session.lastMoveAt);
      const stepDx = clientX - session.lastX;
      const instantVelocity = (-stepDx / dt) * 1000;
      session.velocityPxPerSec = session.velocityPxPerSec * 0.35 + instantVelocity * 0.65;
      session.lastX = clientX;
      session.lastMoveAt = now;

      if (session.anim && session.setWidth > 0) {
        const dx = clientX - session.startX;
        const nextMs = session.startTimeMs - (dx / session.setWidth) * durationMs;
        session.anim.currentTime = wrapTimeMs(nextMs);
      }
    };

    const endScrub = () => {
      if (!session.active) return;
      session.active = false;
      const anim = session.anim;
      const setWidth = session.setWidth;
      if (!anim || setWidth <= 0) return;

      const stale = performance.now() - session.lastMoveAt > 80;
      let vel = stale
        ? 0
        : Math.max(-1200, Math.min(1200, session.velocityPxPerSec));

      if (Math.abs(vel) > 45) {
        let prevTs = performance.now();
        let curTimeMs = wrapTimeMs(
          typeof anim.currentTime === 'number' ? anim.currentTime : 0
        );
        const glide = (ts: number) => {
          session.inertiaRafId = 0;
          const dtMs = Math.min(34, Math.max(0, ts - prevTs));
          prevTs = ts;
          const deltaPx = (vel * dtMs) / 1000;
          curTimeMs = wrapTimeMs(curTimeMs + (deltaPx / setWidth) * durationMs);
          anim.currentTime = curTimeMs;
          vel *= Math.pow(0.9, dtMs / 16.67);
          if (Math.abs(vel) > 20) {
            session.inertiaRafId = requestAnimationFrame(glide);
          } else {
            session.resumeTimerId = window.setTimeout(() => {
              session.resumeTimerId = 0;
              anim.play();
            }, 300);
          }
        };
        session.inertiaRafId = requestAnimationFrame(glide);
      } else {
        session.resumeTimerId = window.setTimeout(() => {
          session.resumeTimerId = 0;
          anim.play();
        }, 420);
      }
    };

    // Direction-locked passive touch handlers: never block vertical scroll compositor!
    let touchLock: 'none' | 'horizontal' | 'vertical' = 'none';
    let touchStartX = 0;
    let touchStartY = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      touchLock = 'none';
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      mobileDidDragRef.current = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;

      if (touchLock === 'none') {
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          touchLock = Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical';
          if (touchLock === 'horizontal') {
            mobileDidDragRef.current = true;
            beginScrub(t.clientX);
          }
        }
        return;
      }

      if (touchLock === 'horizontal') {
        mobileDidDragRef.current = true;
        moveScrub(t.clientX);
      }
    };

    const onTouchEnd = () => {
      if (touchLock === 'horizontal') {
        endScrub();
      }
      touchLock = 'none';
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: true });
    viewport.addEventListener('touchend', onTouchEnd, { passive: true });
    viewport.addEventListener('touchcancel', onTouchEnd, { passive: true });

    let inView = true;
    const syncPaused = () => {
      setMobileTickerPaused(!inView || document.visibilityState === 'hidden');
    };
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              inView = entries.some((entry) => entry.isIntersecting);
              syncPaused();
            },
            { rootMargin: '0px' }
          )
        : null;
    io?.observe(viewport);
    document.addEventListener('visibilitychange', syncPaused);

    return () => {
      stopPendingResume();
      io?.disconnect();
      document.removeEventListener('visibilitychange', syncPaused);
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [baseItems.length, mobileDurationSeconds]);

  // Pause desktop CSS ticker automatically when scrolled offscreen or tab hidden
  useEffect(() => {
    const el = desktopTickerViewportRef.current;
    if (!el || baseItems.length <= 2) {
      setDesktopTickerPaused(false);
      return;
    }
    let inView = true;
    const syncPaused = () => {
      setDesktopTickerPaused(!inView || document.visibilityState === 'hidden');
    };
    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              inView = entries.some((entry) => entry.isIntersecting);
              syncPaused();
            },
            { rootMargin: '60px 0px' }
          )
        : null;
    io?.observe(el);
    document.addEventListener('visibilitychange', syncPaused);
    return () => {
      io?.disconnect();
      document.removeEventListener('visibilitychange', syncPaused);
    };
  }, [baseItems.length]);

  const renderReminderDropdown = (isMobile: boolean) => (
    <div
      className={`${
        isMobile
          ? 'fixed left-3 right-3 top-14 z-50'
          : 'absolute right-0 top-full mt-2 z-50 w-90'
      } rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden`}
    >
      <div className="px-4 py-3 border-b border-[var(--border-subtle)] flex items-center justify-between gap-2 bg-[var(--bg-category-bar)]">
        <div>
          <p className="text-xs font-bold text-[var(--text-main)]">
            {t('liveNotifModalTitle')}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">
            {t('liveNotifModalSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReminderMenuOpen(false)}
          aria-label={t('close')}
          className="p-1 text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {onTestNotification && (
        <div className="px-4 py-2.5 bg-red-500/10 border-b border-red-500/25 flex items-center justify-between gap-2">
          <span className="text-[11px] text-red-700 dark:text-red-200 font-medium">
            {t('testNotifDesc')}
          </span>
          <button
            type="button"
            onClick={() => {
              onTestNotification();
              setReminderMenuOpen(false);
            }}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-600 text-white text-[11px] font-bold hover:bg-red-500 transition-colors shrink-0 cursor-pointer"
          >
            <Volume2 className="w-3.5 h-3.5" />
            <span>{t('sendTestNotif')}</span>
          </button>
        </div>
      )}

      {onToggleAllMatchNotifications && (
        <div className="px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/90 dark:bg-[#14161D]">
          <button
            type="button"
            role="switch"
            aria-checked={allMatchNotificationsEnabled}
            onClick={(e) => {
              e.stopPropagation();
              onToggleAllMatchNotifications();
            }}
            className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left transition-colors duration-150 touch-manipulation select-none cursor-pointer ${
              allMatchNotificationsEnabled
                ? 'border-emerald-500/60 bg-emerald-500/12 dark:bg-emerald-500/15'
                : 'border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#222530] hover:border-red-500/50'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  allMatchNotificationsEnabled
                    ? 'bg-emerald-600 text-white'
                    : 'bg-red-500/15 text-red-600 dark:text-red-400'
                }`}
              >
                {allMatchNotificationsEnabled ? (
                  <BellRing className="w-3.5 h-3.5" />
                ) : (
                  <Bell className="w-3.5 h-3.5" />
                )}
              </span>
              <div className="min-w-0">
                <p
                  className={`text-xs font-bold truncate ${
                    allMatchNotificationsEnabled
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-zinc-900 dark:text-white'
                  }`}
                >
                  {allMatchNotificationsEnabled
                    ? t('settingsAllNotifToggleOn')
                    : t('settingsAllNotifToggleOff')}
                </p>
                <p className="text-[10px] text-zinc-500 dark:text-zinc-300 truncate">
                  {t('allMatchesNotifBannerDesc')}
                </p>
              </div>
            </div>

            <span
              aria-hidden="true"
              className={`relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full transition-colors duration-150 ${
                allMatchNotificationsEnabled
                  ? 'bg-emerald-600'
                  : 'bg-zinc-300 dark:bg-zinc-600'
              }`}
            >
              <span
                className={`inline-block h-4 w-4 rounded-full bg-white ${
                  allMatchNotificationsEnabled ? 'translate-x-5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>
        </div>
      )}

      {activeReminders.length > 0 && (
        <div className="px-4 py-2.5 bg-zinc-100 dark:bg-[#1E212B] border-b border-zinc-200 dark:border-zinc-700/80">
          <div className="flex items-center justify-between gap-2 mb-2">
            <span className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
              {t('activeReminders')} ({activeReminders.length})
            </span>
            {onClearAllReminders && (
              <button
                type="button"
                onClick={() => {
                  onClearAllReminders();
                  setReminderMenuOpen(false);
                }}
                className="text-[11px] font-bold text-red-600 dark:text-red-400 hover:text-red-500 dark:hover:text-red-300 cursor-pointer"
              >
                {t('clearAll')}
              </button>
            )}
          </div>
          <div className="space-y-1.5 max-h-28 overflow-y-auto">
            {activeReminders.map((rem) => (
              <div
                key={`active-rem-${rem.matchId}`}
                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#14161D] border border-zinc-200 dark:border-zinc-700/80"
              >
                <span className="text-[11px] font-semibold text-zinc-800 dark:text-zinc-100 truncate">
                  {rem.homeTeam} - {rem.awayTeam}
                  {!isUnknownMatchTime(rem.time) ? ` (${rem.time})` : ''}
                </span>
                {onRemoveReminder && (
                  <button
                    type="button"
                    onClick={() => onRemoveReminder(rem.matchId)}
                    className="text-[10px] font-bold px-2 py-0.5 rounded bg-red-500/15 text-red-600 dark:text-red-300 border border-red-500/35 hover:bg-red-500/25 shrink-0 cursor-pointer"
                  >
                    {t('remove')}
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="max-h-72 overflow-y-auto divide-y divide-zinc-200 dark:divide-zinc-700/60">
        {reminderCandidates.length === 0 ? (
          <div className="p-5 text-center text-xs text-zinc-500 dark:text-zinc-300">
            {t('noMatchesListed')}
          </div>
        ) : (
          reminderCandidates.slice(0, 12).map((m) => {
            const active = activeReminders.some((r) => r.matchId === m.id);
            const canRemind =
              (!m.isPlayed || m.isLive || m.isHalfTime) &&
              !isReminderDisabledLeague(m.leagueSlug, m.leagueName);
            return (
              <div
                key={`rem-${m.id}`}
                className="px-4 py-3 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => {
                    setReminderMenuOpen(false);
                    onSelectMatch(m);
                  }}
                  className="min-w-0 text-left flex-1 cursor-pointer group"
                >
                  <p className="text-[11px] font-medium text-red-600 dark:text-red-400 truncate">
                    {m.leagueName} ·{' '}
                    {m.isHalfTime
                      ? /uzatma|uzt/i.test(`${m.status || ''} ${m.minute || ''}`)
                        ? t('extraTimeBreakShort')
                        : t('halfTime').toUpperCase()
                      : m.isLive
                        ? `${t('liveBadge')} (${m.minute || t('playing')})`
                        : m.isPlayed
                          ? `${getBarPhaseLabel(m, t)} (${m.scoreText})`
                          : `${m.dateLabel ? `${m.dateLabel.split(',')[0]} ` : ''}${isUnknownMatchTime(m.time) ? 'Saati belirsiz' : m.time}`}
                  </p>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors truncate">
                    {m.homeTeam} - {m.awayTeam}
                  </p>
                </button>

                {canRemind && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleReminder(m, 30);
                    }}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-colors duration-150 touch-manipulation select-none cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                        : 'bg-red-600 text-white hover:bg-red-500'
                    }`}
                  >
                    {active ? t('reminding') : t('remind')}
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* PHONE-ONLY COMPACT LIVE SCORE STRIP (< 640px) */}
      <div className="sm:hidden bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] pt-[env(safe-area-inset-top)]">
        {/* Compact Top Mobile Control Row */}
        <div className="px-3 pt-2 pb-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenKtffPage()}
            className={`inline-flex items-center gap-1.5 font-display text-xs font-bold active:opacity-80 cursor-pointer ${
              liveMatches.length > 0
                ? 'text-red-600 dark:text-red-400'
                : 'text-[var(--text-main)]'
            }`}
          >
            {liveMatches.length > 0 && (
              <span className="w-1.5 h-1.5 rounded-full bg-red-500 shrink-0" />
            )}
            <span>
              {liveMatches.length > 0 ? t('liveScoreTracker') : t('weeklyMatchesShort')}
            </span>
            {liveMatches.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white font-mono text-[9px] font-bold">
                {liveMatches.length} {t('liveBadge')}
              </span>
            )}
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <div ref={mobileMenuRef} className="relative">
              <button
                type="button"
                onClick={handleToggleReminderMenu}
                aria-label={t('reminders')}
                className={`h-7 inline-flex items-center gap-1 px-2 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  activeReminders.length > 0
                    ? 'border-red-500/40 bg-red-600/15 text-red-600 dark:text-red-300'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-main)]'
                }`}
              >
                {activeReminders.length > 0 ? (
                  <BellRing className="w-3 h-3" />
                ) : (
                  <Bell className="w-3 h-3" />
                )}
                {unseenReminderCount > 0 && (
                  <span className="px-1 rounded-full bg-red-600 text-white font-mono text-[9px] font-bold tabular-nums">
                    {unseenReminderCount}
                  </span>
                )}
              </button>
              {reminderMenuOpen && renderReminderDropdown(true)}
            </div>

            <button
              type="button"
              onClick={onRefresh}
              aria-label={t('refresh')}
              className="w-7 h-7 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] flex items-center justify-center text-[var(--text-main)] cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => onOpenKtffPage()}
              className="h-7 px-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-page)] text-[10px] font-semibold text-[var(--text-main)] inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>{t('leagues')}</span>
              <ChevronRight className="w-3 h-3 text-red-500 dark:text-red-400" />
            </button>
          </div>
        </div>

        {/* Sleek Compact Mobile Marquee Cards */}
        <div className="relative pb-2 min-h-[92px]">
          {loading && baseItems.length === 0 ? (
            <div className="px-3">
              <div className="h-[84px] rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-category-bar)]" />
            </div>
          ) : baseItems.length === 0 ? (
            <div className="px-3">
              <button
                type="button"
                onClick={() => onOpenKtffPage()}
                className="w-full py-3 px-3 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] text-[11px] font-medium text-[var(--text-muted)] text-center"
              >
                {t('mobileEmptyScoresHint')}
              </button>
            </div>
          ) : (
            <div
              ref={mobileViewportRef}
              onPointerDown={(e) => {
                if (e.pointerType !== 'mouse' || baseItems.length <= 1) return;
                const track = mobileTrackRef.current;
                const firstSet = mobileFirstSetRef.current;
                if (!track || !firstSet) return;
                const session = mobileDragSessionRef.current;
                if (session.inertiaRafId) {
                  cancelAnimationFrame(session.inertiaRafId);
                  session.inertiaRafId = 0;
                }
                if (session.resumeTimerId) {
                  window.clearTimeout(session.resumeTimerId);
                  session.resumeTimerId = 0;
                }
                const anim = typeof track.getAnimations === 'function' ? track.getAnimations()[0] ?? null : null;
                const setWidth = firstSet.offsetWidth;
                const durationMs = mobileDurationSeconds * 1000;
                session.anim = anim;
                session.setWidth = setWidth;
                session.durationMs = durationMs;
                session.startX = e.clientX;
                session.lastX = e.clientX;
                session.lastMoveAt = performance.now();
                session.velocityPxPerSec = 0;
                session.active = true;
                mobileDidDragRef.current = false;
                if (anim && setWidth > 0) {
                  const rawTime = typeof anim.currentTime === 'number' ? anim.currentTime : 0;
                  session.startTimeMs = ((rawTime % durationMs) + durationMs) % durationMs;
                  anim.pause();
                }
              }}
              onPointerMove={(e) => {
                const session = mobileDragSessionRef.current;
                if (e.pointerType !== 'mouse' || !session.active) return;
                const dx = e.clientX - session.startX;
                if (Math.abs(dx) > 6) {
                  mobileDidDragRef.current = true;
                }
                const now = performance.now();
                const dt = Math.max(1, now - session.lastMoveAt);
                const stepDx = e.clientX - session.lastX;
                const instantVelocity = (-stepDx / dt) * 1000;
                session.velocityPxPerSec = session.velocityPxPerSec * 0.35 + instantVelocity * 0.65;
                session.lastX = e.clientX;
                session.lastMoveAt = now;
                if (session.anim && session.setWidth > 0) {
                  const durationMs = session.durationMs;
                  const nextMs = session.startTimeMs - (dx / session.setWidth) * durationMs;
                  session.anim.currentTime = ((nextMs % durationMs) + durationMs) % durationMs;
                }
              }}
              onPointerUp={(e) => {
                const session = mobileDragSessionRef.current;
                if (e.pointerType !== 'mouse' || !session.active) return;
                session.active = false;
                const anim = session.anim;
                if (anim) {
                  session.resumeTimerId = window.setTimeout(() => {
                    session.resumeTimerId = 0;
                    anim.play();
                  }, 380);
                }
              }}
              onPointerLeave={(e) => {
                const session = mobileDragSessionRef.current;
                if (e.pointerType !== 'mouse' || !session.active) return;
                session.active = false;
                const anim = session.anim;
                if (anim) {
                  session.resumeTimerId = window.setTimeout(() => {
                    session.resumeTimerId = 0;
                    anim.play();
                  }, 380);
                }
              }}
              className={`ticker-viewport relative overflow-hidden px-2 touch-pan-y overscroll-x-contain cursor-grab active:cursor-grabbing select-none ${
                mobileTickerPaused ? 'ticker-paused' : ''
              }`}
            >
              {baseItems.length > 1 && (
                <>
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-4 z-10 bg-gradient-to-r from-[var(--bg-surface)] to-transparent"
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 right-0 w-4 z-10 bg-gradient-to-l from-[var(--bg-surface)] to-transparent"
                  />
                </>
              )}
              <div
                ref={mobileTrackRef}
                className={
                  baseItems.length === 1
                    ? 'flex items-center justify-center w-full'
                    : 'ticker-track items-stretch'
                }
                style={
                  baseItems.length === 1
                    ? undefined
                    : { animationDuration: `${mobileDurationSeconds}s` }
                }
              >
                {(baseItems.length === 1 ? [0] : [0, 1]).map((dupIndex) => (
                  <div
                    key={`mob-dup-${dupIndex}`}
                    ref={dupIndex === 0 ? mobileFirstSetRef : undefined}
                    aria-hidden={dupIndex === 1}
                    className={
                      baseItems.length === 1
                        ? 'flex items-center justify-center shrink-0'
                        : 'flex items-stretch gap-2 pr-2 shrink-0'
                    }
                  >
                    {(baseItems.length === 1
                      ? baseItems.map((match) => ({ match, repIdx: 0 }))
                      : halfItems
                    ).map(({ match, repIdx }) => {
                      const hasReminder = reminders.some((r) => r.matchId === match.id);
                      const reminderAllowed =
                        !match.isPlayed && !isReminderDisabledLeague(match.leagueSlug, match.leagueName);
                      const showStatusPill = match.isHalfTime || match.isLive || match.isPlayed;
                      const shortDateLabel =
                        match.shortDate ||
                        (match.dateLabel ? match.dateLabel.split(',')[0].trim() : '');
                      const statusText = getBarPhaseLabel(match, t) || t('fullTimeShort');

                      return (
                        <div
                          key={`mob-${dupIndex}-${repIdx}-${match.leagueSlug || 'lig'}-${match.id}`}
                          role="button"
                          tabIndex={dupIndex === 1 || repIdx > 0 ? -1 : 0}
                          onClick={() => {
                            if (mobileDidDragRef.current) {
                              mobileDidDragRef.current = false;
                              return;
                            }
                            onSelectMatch(match);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              onSelectMatch(match);
                            }
                          }}
                          className={`ticker-card w-[244px] shrink-0 rounded-[12px] border px-2.5 py-2 flex flex-col justify-between cursor-pointer ${
                            match.isLive
                              ? 'border-red-500/50 bg-red-500/[0.08] dark:bg-red-950/35'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-page)]'
                          }`}
                        >
                          {/* Compact Top Row: League · Status (Live/HT/FT only) + Tiny Bell if eligible */}
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-semibold text-zinc-500 dark:text-zinc-400 truncate">
                              {match.leagueName || 'AKSA Süper Lig'}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {showStatusPill && (
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full font-mono text-[9px] font-bold ${
                                    match.isHalfTime
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                                      : match.isLive
                                        ? 'bg-red-600 text-white'
                                        : 'bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-600 dark:text-zinc-300'
                                  }`}
                                >
                                  {match.isLive && !match.isHalfTime && (
                                    <span className="w-1 h-1 rounded-full bg-white" />
                                  )}
                                  <span>{statusText}</span>
                                </span>
                              )}
                              {reminderAllowed && (
                                <button
                                  type="button"
                                  aria-label={hasReminder ? t('reminding') : t('remind')}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleReminder(match, 30);
                                  }}
                                  className={`w-5 h-5 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                                    hasReminder
                                      ? 'bg-red-600 text-white'
                                      : 'bg-zinc-200/80 dark:bg-white/[0.08] text-zinc-500 dark:text-zinc-300'
                                  }`}
                                >
                                  {hasReminder ? (
                                    <BellRing className="w-2.5 h-2.5" />
                                  ) : (
                                    <Bell className="w-2.5 h-2.5" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Compact Single-Line Scoreboard Row */}
                          <div className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-1.5">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <TeamLogo
                                src={match.homeLogo}
                                alt={match.homeTeam}
                                loading="eager"
                                imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                shieldWrapperClassName="w-5 h-5 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0"
                                shieldClassName="w-3 h-3 text-zinc-400"
                              />
                              <span className="text-[11px] font-semibold text-zinc-950 dark:text-white leading-tight truncate text-left">
                                {match.homeTeam}
                              </span>
                            </div>

                            {match.isPlayed || match.isLive ? (
                              <span
                                className={`px-2 py-0.5 rounded-lg font-mono text-xs font-extrabold tabular-nums whitespace-nowrap border ${
                                  match.isLive
                                    ? 'bg-red-600 text-white border-red-500'
                                    : 'bg-white dark:bg-[#222530] text-zinc-950 dark:text-white border-zinc-200 dark:border-zinc-700'
                                }`}
                              >
                                {`${match.homeScore} - ${match.awayScore}`}
                              </span>
                            ) : (
                              <div className="px-2 py-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#222530] flex flex-col items-center justify-center leading-none">
                                <span className="font-mono text-[11px] font-bold tabular-nums text-zinc-950 dark:text-white whitespace-nowrap">
                                  {match.time}
                                </span>
                                {shortDateLabel && (
                                  <span className="mt-0.5 text-[8px] font-medium text-zinc-500 dark:text-zinc-400 whitespace-nowrap">
                                    {shortDateLabel}
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="flex items-center justify-end gap-1.5 min-w-0">
                              <span className="text-[11px] font-semibold text-zinc-950 dark:text-white leading-tight truncate text-right">
                                {match.awayTeam}
                              </span>
                              <TeamLogo
                                src={match.awayLogo}
                                alt={match.awayTeam}
                                loading="eager"
                                imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                shieldWrapperClassName="w-5 h-5 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0"
                                shieldClassName="w-3 h-3 text-zinc-400"
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* DESKTOP & TABLET LIVE SCORE BAR (>= 640px) */}
      <div className="hidden sm:block bg-[var(--bg-surface)] border-b border-[var(--border-subtle)] text-[13px]">
        <div className="site-container h-11 md:h-12 flex items-center justify-between gap-4 md:gap-5">
          {/* Left Label */}
          <button
            type="button"
            onClick={() => onOpenKtffPage()}
            className={`inline-flex items-center gap-2 font-display text-xs md:text-[13px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              liveMatches.length > 0
                ? 'text-red-600 dark:text-red-400 hover:text-red-500'
                : 'text-[var(--text-main)] hover:text-red-600 dark:hover:text-white'
            }`}
          >
            {liveMatches.length > 0 && (
              <span className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
            )}
            <span>
              {liveMatches.length > 0
                ? t('liveScoreTracker')
                : t('weeklyMatchesAndResults')}
            </span>
            {liveMatches.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-red-600 text-white font-mono text-[10px] font-bold tabular-nums">
                {liveMatches.length} {t('liveBadge')}
              </span>
            )}
          </button>

          {/* T1: Centered static layout when <=2 matches; flowing marquee ticker when 3+ */}
          <div
            ref={desktopTickerViewportRef}
            className={`ticker-viewport ticker-desktop-viewport flex-1 min-w-0 overflow-hidden relative ${
              desktopTickerPaused ? 'ticker-paused' : ''
            }`}
          >
            {baseItems.length > 2 && (
              <>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 left-0 w-7 z-10 bg-gradient-to-r from-[var(--bg-surface)] to-transparent"
                />
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-y-0 right-0 w-7 z-10 bg-gradient-to-l from-[var(--bg-surface)] to-transparent"
                />
              </>
            )}
            {loading && baseItems.length === 0 ? (
              <div className="flex items-center gap-4 text-zinc-500 dark:text-zinc-300 whitespace-nowrap">
                <span>{t('loadingScores')}</span>
              </div>
            ) : baseItems.length === 0 ? (
              <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-300 whitespace-nowrap">
                <span>{t('openLeagueCenterHint')}</span>
              </div>
            ) : baseItems.length <= 2 ? (
              <div className="flex items-center justify-center gap-6 md:gap-8 whitespace-nowrap">
                {baseItems.map((match, idx) => (
                  <button
                    key={`static-${match.leagueSlug || 'ktff'}-${match.id}`}
                    type="button"
                    onClick={() => onSelectMatch(match)}
                    className="inline-flex items-center gap-2.5 md:gap-3 py-1 px-3 rounded-lg bg-zinc-200/45 dark:bg-white/[0.04] border border-zinc-300/60 dark:border-white/[0.08] text-zinc-800 dark:text-zinc-100 hover:border-red-500/40 hover:text-zinc-950 dark:hover:text-white transition-colors shrink-0 cursor-pointer group"
                  >
                    {match.isHalfTime || match.isLive || match.isPlayed ? (
                      <span
                        className={`text-xs md:text-sm font-mono tabular-nums ${
                          match.isHalfTime
                            ? 'text-amber-600 dark:text-amber-400 font-bold'
                            : match.isLive
                              ? 'text-red-600 dark:text-red-400 font-bold'
                              : 'text-zinc-500 dark:text-zinc-300'
                        }`}
                      >
                        {getBarPhaseLabel(match, t) || t('fullTimeShort')}
                      </span>
                    ) : (
                      <span className="inline-flex flex-col items-center leading-tight px-1.5 md:px-2 py-0.5 rounded bg-zinc-200/70 dark:bg-[#222530] border border-zinc-300/70 dark:border-zinc-700/80">
                        <span className="font-mono text-[11px] md:text-[13px] font-bold tabular-nums text-zinc-900 dark:text-white">
                          {match.time}
                        </span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 md:gap-2">
                      <TeamLogo
                        src={match.homeLogo}
                        alt={match.homeTeam}
                        imgClassName="w-5 h-5 md:w-6 md:h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                        shieldClassName="w-4 h-4 md:w-5 md:h-5 text-zinc-400 dark:text-zinc-500 shrink-0"
                      />
                      <span className="font-semibold text-[13px] md:text-[15px] text-zinc-900 dark:text-zinc-100">
                        {match.homeTeam}
                      </span>
                    </span>
                    <span
                      className={`font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded-[3px] ${
                        match.isLive
                          ? 'bg-red-600 text-white'
                          : match.isPlayed
                            ? 'bg-zinc-200/80 dark:bg-[#1D2029] text-zinc-900 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700'
                            : 'bg-white dark:bg-[#1A1C24] text-zinc-800 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700'
                      }`}
                    >
                      {match.isPlayed || match.isLive
                        ? `${match.homeScore}-${match.awayScore}`
                        : 'vs'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 md:gap-2">
                      <span className="font-semibold text-[13px] md:text-[14px] text-zinc-900 dark:text-zinc-100">
                        {match.awayTeam}
                      </span>
                      <TeamLogo
                        src={match.awayLogo}
                        alt={match.awayTeam}
                        imgClassName="w-5 h-5 md:w-5 md:h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                        shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0"
                      />
                    </span>
                    {idx < baseItems.length - 1 ? null : null}
                  </button>
                ))}
              </div>
            ) : (
              <div
                className="ticker-track items-center whitespace-nowrap"
                style={{ animationDuration: `${desktopDurationSeconds}s` }}
              >
                {[0, 1].map((dupIndex) => (
                  <div
                    key={dupIndex}
                    aria-hidden={dupIndex === 1}
                    className="flex items-center gap-6 md:gap-7 pr-6 md:pr-7 shrink-0"
                  >
                    {halfItems.map(({ match, repIdx }) => (
                      <button
                        key={`${dupIndex}-${repIdx}-${match.leagueSlug || 'ktff'}-${match.id}`}
                        type="button"
                        tabIndex={dupIndex === 1 || repIdx > 0 ? -1 : 0}
                        onClick={() => onSelectMatch(match)}
                        className="ticker-card inline-flex items-center gap-2 md:gap-2.5 py-1 text-zinc-800 dark:text-zinc-100 hover:text-red-600 dark:hover:text-white shrink-0 cursor-pointer group"
                      >
                        {match.isHalfTime || match.isLive || match.isPlayed ? (
                          <span
                            className={`text-xs font-mono tabular-nums ${
                              match.isHalfTime
                                ? 'text-amber-600 dark:text-amber-300 font-bold'
                                : match.isLive
                                  ? 'text-red-600 dark:text-red-400 font-bold'
                                  : 'text-zinc-500 dark:text-zinc-300'
                            }`}
                          >
                            {getBarPhaseLabel(match, t) || t('fullTimeShort')}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 leading-tight px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-[#222530] border border-zinc-200 dark:border-zinc-700/80">
                            <span className="font-mono text-[11px] font-bold tabular-nums text-zinc-900 dark:text-white">
                              {match.time}
                            </span>
                            {match.shortDate && (
                              <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-300">
                                · {match.shortDate}
                              </span>
                            )}
                          </span>
                        )}

                        {/* Home Team Logo + Name */}
                        <span className="inline-flex items-center gap-1.5">
                          <TeamLogo
                            src={match.homeLogo}
                            alt={match.homeTeam}
                            loading="eager"
                            imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                            shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0"
                          />
                          <span className="font-semibold text-[13px] md:text-[14px] text-zinc-900 dark:text-zinc-100 group-hover:text-red-600 dark:group-hover:text-white">
                            {match.homeTeam}
                          </span>
                        </span>

                        {/* Score / VS Box */}
                        <span
                          className={`font-mono text-xs font-extrabold tabular-nums px-2 py-0.5 rounded-md ${
                            match.isLive
                              ? 'bg-red-600 text-white'
                              : match.isPlayed
                                ? 'bg-zinc-100 dark:bg-[#222530] text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-700'
                                : 'bg-zinc-100 dark:bg-[#222530] text-zinc-800 dark:text-white border border-zinc-200 dark:border-zinc-700'
                          }`}
                        >
                          {match.isPlayed || match.isLive
                            ? `${match.homeScore}-${match.awayScore}`
                            : 'vs'}
                        </span>

                        {/* Away Team Name + Logo */}
                        <span className="inline-flex items-center gap-1.5">
                          <span className="font-semibold text-[13px] md:text-[14px] text-zinc-900 dark:text-zinc-100 group-hover:text-red-600 dark:group-hover:text-white">
                            {match.awayTeam}
                          </span>
                          <TeamLogo
                            src={match.awayLogo}
                            alt={match.awayTeam}
                            loading="eager"
                            imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                            shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0"
                          />
                        </span>

                        <span className="text-zinc-300 dark:text-zinc-700 pl-2" aria-hidden="true">
                          ·
                        </span>
                      </button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <div ref={desktopMenuRef} className="relative">
              <button
                type="button"
                onClick={handleToggleReminderMenu}
                aria-label="Maç hatırlatıcıları"
                title="Maç başlangıcı ve gol bildirimleri"
                className={`inline-flex items-center gap-1.5 px-2.5 md:px-3 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeReminders.length > 0
                    ? 'border-red-500/40 bg-red-600/15 text-red-600 dark:text-red-300'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-page)] text-[var(--text-main)] hover:border-red-500/40 hover:text-red-600 dark:hover:text-white'
                }`}
              >
                {activeReminders.length > 0 ? (
                  <BellRing className="w-3.5 h-3.5" />
                ) : (
                  <Bell className="w-3.5 h-3.5" />
                )}
                <span className="hidden md:inline">{t('addReminder')}</span>
                {unseenReminderCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-red-600 text-white font-mono text-[10px] font-bold tabular-nums">
                    {unseenReminderCount}
                  </span>
                )}
              </button>

              {reminderMenuOpen && renderReminderDropdown(false)}
            </div>

            <button
              type="button"
              onClick={onRefresh}
              aria-label={t('refresh')}
              title={t('refresh')}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onOpenKtffPage()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-red-600 dark:text-red-400 hover:text-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t('standings')}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
});

