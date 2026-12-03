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
  const mobileViewportRef = useRef<HTMLDivElement>(null);
  const mobileTrackRef = useRef<HTMLDivElement>(null);
  const mobileFirstSetRef = useRef<HTMLDivElement>(null);
  const mobileSetWidthRef = useRef(0);
  const mobileOffsetRef = useRef(0);
  const mobileVelocityRef = useRef(0);
  const mobileInteractingRef = useRef(false);
  const mobileResumeAtRef = useRef(0);
  const mobileDidDragRef = useRef(false);
  const mobileMouseDragRef = useRef<{
    active: boolean;
    startX: number;
    lastX: number;
    lastTime: number;
    startOffset: number;
  }>({
    active: false,
    startX: 0,
    lastX: 0,
    lastTime: 0,
    startOffset: 0,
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
    baseItems.length > 0 && baseItems.length < 5 ? Math.ceil(5 / baseItems.length) : 1;
  const halfItems = Array.from({ length: repeatCount }, (_, repIdx) =>
    baseItems.map((match) => ({ match, repIdx }))
  ).flat();

  // Desktop ticker speed (smooth continuous right-to-left marquee)
  const desktopDurationSeconds = Math.max(28, halfItems.length * 4.5);
  const hasStartingSoonReminder =
    activeReminders.some((r) => isReminderWithinMinutesOfStarting(r, 30, nowTick)) ||
    baseItems.some(
      (m) =>
        activeReminders.some((r) => r.matchId === m.id) &&
        isMatchWithinMinutesOfStarting(m, 30, nowTick)
    );

  // Mobile-only 60/120fps GPU translate3d auto-scroll + bidirectional touch swipe with momentum
  useEffect(() => {
    const viewport = mobileViewportRef.current;
    const track = mobileTrackRef.current;
    const firstSet = mobileFirstSetRef.current;
    if (!viewport || !track || !firstSet || baseItems.length <= 1) return;

    mobileSetWidthRef.current = 0;

    const wrapOffset = (val: number, width: number) => {
      if (width <= 0) return 0;
      return ((val % width) + width) % width;
    };

    const applyTransform = () => {
      const width = mobileSetWidthRef.current;
      if (width > 0) {
        mobileOffsetRef.current = wrapOffset(mobileOffsetRef.current, width);
      }
      track.style.transform = `translate3d(${-mobileOffsetRef.current.toFixed(2)}px, 0, 0)`;
    };

    const measureWidth = () => {
      const w = firstSet.offsetWidth;
      if (w > 0) {
        mobileSetWidthRef.current = w;
        applyTransform();
      }
    };

    measureWidth();

    const ro =
      typeof ResizeObserver !== 'undefined'
        ? new ResizeObserver(() => measureWidth())
        : null;
    ro?.observe(firstSet);

    // Native touch listeners with direction-lock so horizontal swipes glide freely without breaking vertical scroll
    let touchLock: 'none' | 'horizontal' | 'vertical' = 'none';
    let touchStartX = 0;
    let touchStartY = 0;
    let touchLastX = 0;
    let touchLastTime = 0;
    let touchStartOffset = 0;

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      touchLock = 'none';
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      touchLastX = t.clientX;
      touchLastTime = performance.now();
      touchStartOffset = mobileOffsetRef.current;
      mobileDidDragRef.current = false;
      mobileVelocityRef.current = 0;
      mobileInteractingRef.current = true;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;

      if (touchLock === 'none') {
        if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
          touchLock = Math.abs(dx) >= Math.abs(dy) ? 'horizontal' : 'vertical';
        }
      }

      if (touchLock === 'vertical') {
        mobileInteractingRef.current = false;
        return;
      }

      if (touchLock === 'horizontal') {
        if (e.cancelable) e.preventDefault();
        mobileDidDragRef.current = true;
        const now = performance.now();
        const dt = Math.max(1, now - touchLastTime);
        const stepDx = t.clientX - touchLastX;
        // Positive velocity moves offset forward (cards move left)
        const instantVelocity = (-stepDx / dt) * 1000; // px/sec
        mobileVelocityRef.current = mobileVelocityRef.current * 0.35 + instantVelocity * 0.65;
        touchLastX = t.clientX;
        touchLastTime = now;

        mobileOffsetRef.current = touchStartOffset - dx;
        applyTransform();
      }
    };

    const onTouchEnd = () => {
      mobileInteractingRef.current = false;
      if (touchLock === 'horizontal') {
        if (performance.now() - touchLastTime > 80) {
          mobileVelocityRef.current = 0;
        } else {
          mobileVelocityRef.current = Math.max(-1400, Math.min(1400, mobileVelocityRef.current));
        }
        mobileResumeAtRef.current = performance.now() + 550;
      }
      touchLock = 'none';
    };

    viewport.addEventListener('touchstart', onTouchStart, { passive: true });
    viewport.addEventListener('touchmove', onTouchMove, { passive: false });
    viewport.addEventListener('touchend', onTouchEnd, { passive: true });
    viewport.addEventListener('touchcancel', onTouchEnd, { passive: true });

    let rafId = 0;
    let lastTime = performance.now();
    const autoSpeedPxPerSec = 58;
    const mq = typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)') : null;
    let isMobileViewport = mq ? mq.matches : true;
    let isBarVisible = true;

    const step = (now: number) => {
      rafId = 0;
      if (!isMobileViewport || !isBarVisible || document.visibilityState === 'hidden') {
        return;
      }

      const dtMs = Math.min(48, Math.max(0, now - lastTime));
      lastTime = now;

      if (mobileSetWidthRef.current === 0) {
        const w = firstSet.offsetWidth;
        if (w > 0) mobileSetWidthRef.current = w;
      }

      const setWidth = mobileSetWidthRef.current;
      if (setWidth > 0 && !mobileInteractingRef.current) {
        const dtSec = dtMs / 1000;

        if (Math.abs(mobileVelocityRef.current) > 8) {
          // Smooth inertia glide after finger flick
          mobileOffsetRef.current += mobileVelocityRef.current * dtSec;
          mobileVelocityRef.current *= Math.pow(0.92, dtMs / 16.67);
          applyTransform();
        } else {
          mobileVelocityRef.current = 0;
          if (now >= mobileResumeAtRef.current) {
            mobileOffsetRef.current += autoSpeedPxPerSec * dtSec;
            applyTransform();
          }
        }
      }

      rafId = requestAnimationFrame(step);
    };

    const syncLoopState = () => {
      const shouldRun =
        isMobileViewport && isBarVisible && document.visibilityState !== 'hidden';
      if (shouldRun && rafId === 0) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(step);
      } else if (!shouldRun && rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isBarVisible = entries.some((entry) => entry.isIntersecting);
              syncLoopState();
            },
            { rootMargin: '60px 0px' }
          )
        : null;
    io?.observe(viewport);

    const onMediaChange = (ev: MediaQueryListEvent) => {
      isMobileViewport = ev.matches;
      if (isMobileViewport) measureWidth();
      syncLoopState();
    };
    mq?.addEventListener?.('change', onMediaChange);
    document.addEventListener('visibilitychange', syncLoopState);

    syncLoopState();

    return () => {
      if (rafId !== 0) cancelAnimationFrame(rafId);
      io?.disconnect();
      mq?.removeEventListener?.('change', onMediaChange);
      document.removeEventListener('visibilitychange', syncLoopState);
      ro?.disconnect();
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [baseItems.length]);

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
      } rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#191B22] shadow-2xl overflow-hidden`}
    >
      <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-700/80 flex items-center justify-between gap-2 bg-zinc-50 dark:bg-[#14161D]">
        <div>
          <p className="text-xs font-bold text-zinc-950 dark:text-white">
            {t('liveNotifModalTitle')}
          </p>
          <p className="text-[11px] text-zinc-500 dark:text-zinc-300">
            {t('liveNotifModalSubtitle')}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReminderMenuOpen(false)}
          aria-label={t('close')}
          className="p-1 text-zinc-500 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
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
            className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl border text-left active:scale-[0.98] transition-all duration-100 touch-manipulation select-none cursor-pointer ${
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
                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform duration-150 ${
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
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 active:scale-95 transition-all duration-100 touch-manipulation select-none cursor-pointer ${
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
      <div className="sm:hidden bg-[#F5EFE4] dark:bg-[#12141B] border-b border-stone-200/90 dark:border-zinc-700/80 pt-[env(safe-area-inset-top)]">
        {/* Compact Top Mobile Control Row */}
        <div className="px-3 pt-2 pb-1.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenKtffPage()}
            className={`inline-flex items-center gap-1.5 font-display text-xs font-bold active:opacity-80 cursor-pointer ${
              liveMatches.length > 0
                ? 'text-red-600 dark:text-red-500'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                liveMatches.length > 0 ? 'bg-red-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
            <span>
              {liveMatches.length > 0 ? t('liveScoreTracker') : t('weeklyMatchesShort')}
            </span>
            {liveMatches.length > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-mono text-[9px] font-extrabold">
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
                className={`h-7 inline-flex items-center gap-1 px-2 rounded-lg border text-[11px] font-bold transition-colors cursor-pointer ${
                  activeReminders.length > 0
                    ? 'border-red-500/60 bg-red-500/15 text-red-600 dark:text-red-400'
                    : 'border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#1A1C24] text-zinc-800 dark:text-zinc-100'
                }`}
              >
                {activeReminders.length > 0 ? (
                  <BellRing
                    className={`w-3 h-3 ${
                      hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                    }`}
                  />
                ) : (
                  <Bell
                    className={`w-3 h-3 ${
                      hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                    }`}
                  />
                )}
                {unseenReminderCount > 0 && (
                  <span className="px-1 rounded-full bg-red-600 text-white font-mono text-[9px] font-extrabold">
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
              className="w-7 h-7 rounded-lg border border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#1A1C24] flex items-center justify-center text-zinc-700 dark:text-zinc-200 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => onOpenKtffPage()}
              className="h-7 px-2 rounded-lg border border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#1A1C24] text-[10px] font-bold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>{t('leagues')}</span>
              <ChevronRight className="w-3 h-3 text-red-600 dark:text-red-500" />
            </button>
          </div>
        </div>

        {/* Sleek Compact Mobile Marquee Cards */}
        <div className="relative pb-2 min-h-[92px]">
          {loading && baseItems.length === 0 ? (
            <div className="px-3">
              <div className="h-[84px] rounded-xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] animate-pulse" />
            </div>
          ) : baseItems.length === 0 ? (
            <div className="px-3">
              <button
                type="button"
                onClick={() => onOpenKtffPage()}
                className="w-full py-3 px-3 rounded-xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] text-[11px] font-medium text-zinc-600 dark:text-zinc-200 text-center"
              >
                {t('mobileEmptyScoresHint')}
              </button>
            </div>
          ) : (
            <div
              ref={mobileViewportRef}
              onPointerDown={(e) => {
                if (e.pointerType !== 'mouse') return;
                mobileInteractingRef.current = true;
                mobileDidDragRef.current = false;
                mobileVelocityRef.current = 0;
                mobileMouseDragRef.current = {
                  active: true,
                  startX: e.clientX,
                  lastX: e.clientX,
                  lastTime: performance.now(),
                  startOffset: mobileOffsetRef.current,
                };
              }}
              onPointerMove={(e) => {
                if (e.pointerType !== 'mouse' || !mobileMouseDragRef.current.active) return;
                const track = mobileTrackRef.current;
                if (!track) return;
                const dx = e.clientX - mobileMouseDragRef.current.startX;
                if (Math.abs(dx) > 6) {
                  mobileDidDragRef.current = true;
                }
                const now = performance.now();
                const dt = Math.max(1, now - mobileMouseDragRef.current.lastTime);
                const stepDx = e.clientX - mobileMouseDragRef.current.lastX;
                const instantVelocity = (-stepDx / dt) * 1000;
                mobileVelocityRef.current =
                  mobileVelocityRef.current * 0.35 + instantVelocity * 0.65;
                mobileMouseDragRef.current.lastX = e.clientX;
                mobileMouseDragRef.current.lastTime = now;

                const width = mobileSetWidthRef.current;
                const rawNext = mobileMouseDragRef.current.startOffset - dx;
                mobileOffsetRef.current =
                  width > 0 ? ((rawNext % width) + width) % width : rawNext;
                track.style.transform = `translate3d(${-mobileOffsetRef.current.toFixed(2)}px, 0, 0)`;
              }}
              onPointerUp={(e) => {
                if (e.pointerType !== 'mouse') return;
                mobileMouseDragRef.current.active = false;
                mobileInteractingRef.current = false;
                if (performance.now() - mobileMouseDragRef.current.lastTime > 80) {
                  mobileVelocityRef.current = 0;
                } else {
                  mobileVelocityRef.current = Math.max(
                    -1400,
                    Math.min(1400, mobileVelocityRef.current)
                  );
                }
                mobileResumeAtRef.current = performance.now() + 550;
              }}
              onPointerLeave={(e) => {
                if (e.pointerType !== 'mouse' || !mobileMouseDragRef.current.active) return;
                mobileMouseDragRef.current.active = false;
                mobileInteractingRef.current = false;
                mobileResumeAtRef.current = performance.now() + 550;
              }}
              className="overflow-hidden px-2 touch-pan-y cursor-grab active:cursor-grabbing select-none"
            >
              <div
                ref={mobileTrackRef}
                className={
                  baseItems.length === 1
                    ? 'flex items-center justify-center w-full'
                    : 'flex items-stretch w-max will-change-transform'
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
                          className={`w-[248px] shrink-0 rounded-xl border px-2.5 py-2 flex flex-col justify-between shadow-xs dark:shadow-[0_6px_16px_rgba(0,0,0,0.35)] cursor-pointer active:scale-[0.99] transition-transform ${
                            match.isLive
                              ? 'border-red-500/65 bg-red-50 dark:bg-[#261219]'
                              : 'border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22]'
                          }`}
                        >
                          {/* Compact Top Row: League · Status (Live/HT/FT only) + Tiny Bell if eligible */}
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="text-[10px] font-bold text-red-600 dark:text-red-400 truncate">
                              {match.leagueName || 'AKSA Süper Lig'}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              {showStatusPill && (
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-mono text-[9px] font-bold ${
                                    match.isHalfTime
                                      ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                      : match.isLive
                                        ? 'bg-red-500/15 text-red-600 dark:text-red-300'
                                        : 'bg-zinc-100 dark:bg-[#232630] text-zinc-600 dark:text-zinc-300'
                                  }`}
                                >
                                  {match.isLive && (
                                    <span
                                      className={`w-1.5 h-1.5 rounded-full animate-pulse ${
                                        match.isHalfTime ? 'bg-amber-500' : 'bg-red-500'
                                      }`}
                                    />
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
                                  className={`w-5 h-5 rounded flex items-center justify-center transition-colors cursor-pointer ${
                                    hasReminder
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-red-500/15 text-red-600 dark:text-red-400 border border-red-500/35'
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
                                imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                shieldWrapperClassName="w-5 h-5 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center shrink-0"
                                shieldClassName="w-3 h-3 text-zinc-400"
                              />
                              <span className="text-[11px] font-bold text-zinc-950 dark:text-white leading-tight truncate text-left">
                                {match.homeTeam}
                              </span>
                            </div>

                            {match.isPlayed || match.isLive ? (
                              <span
                                className={`px-2 py-0.5 rounded-lg font-mono text-xs font-extrabold tabular-nums whitespace-nowrap border ${
                                  match.isLive
                                    ? 'bg-red-600 text-white border-red-400'
                                    : 'bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 border-red-300 dark:border-red-500/40'
                                }`}
                              >
                                {`${match.homeScore} - ${match.awayScore}`}
                              </span>
                            ) : (
                              <div className="px-2 py-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700/80 bg-zinc-100 dark:bg-[#232630] flex flex-col items-center justify-center leading-none">
                                <span className="font-mono text-[11px] font-extrabold tabular-nums text-zinc-950 dark:text-white whitespace-nowrap">
                                  {match.time}
                                </span>
                                {shortDateLabel && (
                                  <span className="mt-0.5 text-[8px] font-semibold text-zinc-500 dark:text-zinc-300 whitespace-nowrap">
                                    {shortDateLabel}
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="flex items-center justify-end gap-1.5 min-w-0">
                              <span className="text-[11px] font-bold text-zinc-950 dark:text-white leading-tight truncate text-right">
                                {match.awayTeam}
                              </span>
                              <TeamLogo
                                src={match.awayLogo}
                                alt={match.awayTeam}
                                imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                                shieldWrapperClassName="w-5 h-5 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center shrink-0"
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

      {/* DESKTOP & TABLET LIVE SCORE BAR (>= 640px): ~20% larger on desktop (>= 768px) */}
      <div className="hidden sm:block bg-[#EEEEF1] dark:bg-[#111319] border-b border-zinc-200 dark:border-zinc-700/80 text-[13px] md:text-[15px]">
        <div className="max-w-7xl lg:max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-7 h-12 md:h-[58px] lg:h-[60px] flex items-center justify-between gap-4 md:gap-5">
          {/* Left Label */}
          <button
            type="button"
            onClick={() => onOpenKtffPage()}
            className={`inline-flex items-center gap-2 md:gap-2.5 font-display text-xs sm:text-[13px] md:text-[15px] font-bold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              liveMatches.length > 0
                ? 'text-red-600 dark:text-red-500 hover:text-red-500 dark:hover:text-red-400'
                : 'text-amber-700 dark:text-amber-400 hover:text-amber-600 dark:hover:text-amber-300'
            }`}
          >
            <span
              className={`w-2.5 h-2.5 md:w-3 md:h-3 rounded-full shrink-0 ${
                liveMatches.length > 0 ? 'bg-red-500 animate-pulse' : 'bg-amber-500'
              }`}
            />
            <span>
              {liveMatches.length > 0
                ? t('liveScoreTracker')
                : t('weeklyMatchesAndResults')}
            </span>
            {liveMatches.length > 0 && (
              <span className="px-2 md:px-2.5 py-0.5 rounded bg-red-600 text-white font-mono text-[10px] md:text-[11px] font-bold">
                {liveMatches.length} {t('liveBadge')}
              </span>
            )}
          </button>

          {/* T1: Centered static layout when <=2 matches; flowing marquee ticker when 3+ */}
          <div
            ref={desktopTickerViewportRef}
            className={`ticker-viewport flex-1 min-w-0 overflow-hidden relative ${
              desktopTickerPaused ? 'ticker-paused ' : ''
            }${
              baseItems.length <= 2
                ? ''
                : '[mask-image:linear-gradient(to_right,transparent,black_28px,black_calc(100%-28px),transparent)]'
            }`}
          >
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
                      className={`font-mono text-xs md:text-sm font-bold tabular-nums px-2 md:px-2.5 py-0.5 md:py-1 rounded-md ${
                        match.isLive
                          ? 'bg-red-600 text-white shadow-[0_0_8px_rgba(239,68,68,0.3)]'
                          : match.isPlayed
                            ? 'bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 border border-red-300 dark:border-red-500/30'
                            : 'bg-white dark:bg-[#222530] text-zinc-800 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700/80'
                      }`}
                    >
                      {match.isPlayed || match.isLive
                        ? `${match.homeScore}-${match.awayScore}`
                        : 'vs'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 md:gap-2">
                      <span className="font-semibold text-[13px] md:text-[15px] text-zinc-900 dark:text-zinc-100">
                        {match.awayTeam}
                      </span>
                      <TeamLogo
                        src={match.awayLogo}
                        alt={match.awayTeam}
                        imgClassName="w-5 h-5 md:w-6 md:h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                        shieldClassName="w-4 h-4 md:w-5 md:h-5 text-zinc-400 dark:text-zinc-500 shrink-0"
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
                    className="flex items-center gap-6 md:gap-8 pr-6 md:pr-8 shrink-0"
                  >
                    {halfItems.map(({ match, repIdx }) => (
                      <button
                        key={`${dupIndex}-${repIdx}-${match.leagueSlug || 'ktff'}-${match.id}`}
                        type="button"
                        tabIndex={dupIndex === 1 || repIdx > 0 ? -1 : 0}
                        onClick={() => onSelectMatch(match)}
                        className="inline-flex items-center gap-2.5 md:gap-3 py-1 text-zinc-800 dark:text-zinc-100 hover:text-zinc-950 dark:hover:text-white transition-colors shrink-0 cursor-pointer group"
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
                            {match.shortDate && (
                              <span className="text-[9px] md:text-[10.5px] font-semibold text-zinc-500 dark:text-zinc-300">
                                {match.shortDate}
                              </span>
                            )}
                          </span>
                        )}

                        {/* Home Team Logo + Name */}
                        <span className="inline-flex items-center gap-1.5 md:gap-2">
                          <TeamLogo
                            src={match.homeLogo}
                            alt={match.homeTeam}
                            imgClassName="w-5 h-5 md:w-6 md:h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                            shieldClassName="w-4 h-4 md:w-5 md:h-5 text-zinc-400 dark:text-zinc-500 shrink-0"
                          />
                          <span className="font-semibold text-[13px] md:text-[15.5px] text-zinc-900 dark:text-zinc-100 group-hover:text-zinc-950 dark:group-hover:text-white">
                            {match.homeTeam}
                          </span>
                        </span>

                        {/* Score / VS Box */}
                        <span
                          className={`font-mono text-xs md:text-sm font-bold tabular-nums px-2 md:px-2.5 py-0.5 md:py-1 rounded-md ${
                            match.isLive
                              ? 'bg-red-600 text-white shadow-[0_0_8px_rgba(239,68,68,0.3)]'
                              : match.isPlayed
                                ? 'bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 border border-red-300 dark:border-red-500/30'
                                : 'bg-white dark:bg-[#222530] text-zinc-800 dark:text-zinc-100 border border-zinc-300 dark:border-zinc-700/80'
                          }`}
                        >
                          {match.isPlayed || match.isLive
                            ? `${match.homeScore}-${match.awayScore}`
                            : 'vs'}
                        </span>

                        {/* Away Team Name + Logo */}
                        <span className="inline-flex items-center gap-1.5 md:gap-2">
                          <span className="font-semibold text-[13px] md:text-[15.5px] text-zinc-900 dark:text-zinc-100 group-hover:text-zinc-950 dark:group-hover:text-white">
                            {match.awayTeam}
                          </span>
                          <TeamLogo
                            src={match.awayLogo}
                            alt={match.awayTeam}
                            imgClassName="w-5 h-5 md:w-6 md:h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                            shieldClassName="w-4 h-4 md:w-5 md:h-5 text-zinc-400 dark:text-zinc-500 shrink-0"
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
          <div className="flex items-center gap-2.5 md:gap-3 shrink-0">
            <div ref={desktopMenuRef} className="relative">
              <button
                type="button"
                onClick={handleToggleReminderMenu}
                aria-label="Maç hatırlatıcıları"
                title="Maç başlangıcı ve gol bildirimleri"
                className={`inline-flex items-center gap-1.5 md:gap-2 px-3 md:px-3.5 py-1.5 md:py-2 rounded-lg border text-xs md:text-[13.5px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeReminders.length > 0
                    ? 'border-red-500/60 bg-red-500/15 text-red-600 dark:text-red-400'
                    : 'border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] text-zinc-800 dark:text-zinc-100 hover:border-red-500/50 hover:text-red-600 dark:hover:text-red-400'
                }`}
              >
                {activeReminders.length > 0 ? (
                  <BellRing
                    className={`w-3.5 h-3.5 md:w-4 md:h-4 ${
                      hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                    }`}
                  />
                ) : (
                  <Bell
                    className={`w-3.5 h-3.5 md:w-4 md:h-4 ${
                      hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                    }`}
                  />
                )}
                <span className="hidden md:inline">{t('addReminder')}</span>
                {unseenReminderCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-red-600 text-white font-mono text-[10px] font-bold">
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
              className="p-1.5 md:p-2 rounded-lg text-zinc-600 dark:text-zinc-300 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 md:w-[18px] md:h-[18px] ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onOpenKtffPage()}
              className="inline-flex items-center gap-1 text-xs md:text-sm font-semibold text-zinc-800 dark:text-zinc-200 hover:text-red-600 dark:hover:text-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t('standings')}</span>
              <ChevronRight className="w-4 h-4 md:w-[18px] md:h-[18px]" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
});

