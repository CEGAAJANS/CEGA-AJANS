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
  isReminderWithinMinutesOfStarting,
} from '../utils/matchReminders';
import { TeamLogo } from './TeamLogo';
import { requestNotificationPermissionNow } from '../lib/oneSignal';
import { translateMatchStatus, useLanguage } from '../lib/i18n';
import { isUnknownMatchTime } from '../data/supabaseMatches';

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

export const LiveScoreBar: React.FC<LiveScoreBarProps> = ({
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
  const { lang, t } = useLanguage();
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
      if (!liveData || activePool.length === 0) return true;
      return activePool.some(
        (m) =>
          !m.isPlayed &&
          (m.id === r.matchId ||
            (m.homeTeam.toLowerCase() === r.homeTeam.toLowerCase() &&
              m.awayTeam.toLowerCase() === r.awayTeam.toLowerCase()))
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
      // Trigger browser + OneSignal notification permission synchronously inside the click gesture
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

  // Always combine liveMatches FIRST, then upcoming todayMatches, then newest recentResults so no match ever disappears when it starts live
  const baseItems = useMemo(() => {
    const seen = new Set<string>();
    const list: KtffMatchItem[] = [];
    for (const m of [...liveMatches, ...todayMatches, ...recentResults]) {
      const key = `${m.leagueSlug || 'ktff'}-${m.id}`;
      if (!seen.has(key)) {
        seen.add(key);
        list.push(m);
      }
    }
    return list;
  }, [liveMatches, todayMatches, recentResults]);

  const reminderCandidates = useMemo(() => {
    const seen = new Set<string>();
    const list: KtffMatchItem[] = [];
    for (const m of [...liveMatches, ...todayMatches, ...recentResults.slice(0, 6)]) {
      if (!seen.has(m.id)) {
        seen.add(m.id);
        list.push(m);
      }
    }
    return list;
  }, [liveMatches, todayMatches, recentResults]);

  const repeatCount =
    baseItems.length > 0 ? Math.max(1, Math.ceil(8 / baseItems.length)) : 1;
  const halfItems = Array.from({ length: repeatCount }, (_, repIdx) =>
    baseItems.map((match) => ({ match, repIdx }))
  ).flat();

  // Desktop ticker speed (smooth continuous right-to-left marquee)
  const desktopDurationSeconds = Math.max(28, halfItems.length * 5.5);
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
    if (!viewport || !track || !firstSet || baseItems.length === 0) return;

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

    const step = (now: number) => {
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

    rafId = requestAnimationFrame(step);

    return () => {
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      viewport.removeEventListener('touchstart', onTouchStart);
      viewport.removeEventListener('touchmove', onTouchMove);
      viewport.removeEventListener('touchend', onTouchEnd);
      viewport.removeEventListener('touchcancel', onTouchEnd);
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
          reminderCandidates.slice(0, 10).map((m) => {
            const active = activeReminders.some((r) => r.matchId === m.id);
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
                      ? t('halfTime').toUpperCase()
                      : m.isLive
                        ? `${t('liveBadge')} (${m.minute || t('playing')})`
                        : m.isPlayed
                          ? `${t('fullTimeShort')} (${m.scoreText})`
                          : `${m.dateLabel ? `${m.dateLabel.split(',')[0]} ` : ''}${isUnknownMatchTime(m.time) ? 'Saati belirsiz' : m.time}`}
                  </p>
                  <p className="text-xs font-semibold text-zinc-900 dark:text-white group-hover:text-red-600 dark:group-hover:text-red-400 transition-colors truncate">
                    {m.homeTeam} - {m.awayTeam}
                  </p>
                </button>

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
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <>
      {/* PHONE-ONLY LIVE SCORE VIEW (< 640px): Slow-moving marquee strip of scoreboard cards */}
      <div className="sm:hidden bg-[#EEEEF1] dark:bg-[#12141B] border-b border-zinc-200 dark:border-zinc-700/80">
        {/* Top Mobile Control Strip */}
        <div className="px-3.5 pt-2.5 pb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenKtffPage()}
            className="inline-flex items-center gap-2 font-display text-sm font-bold text-red-600 dark:text-red-500 active:opacity-80 cursor-pointer"
          >
            <span
              className={`w-2.5 h-2.5 rounded-full shrink-0 bg-red-500 ${
                liveMatches.length > 0 ? 'animate-pulse' : ''
              }`}
            />
            <span>{t('liveScoreTracker')}</span>
            {liveMatches.length > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-red-600 text-white font-mono text-[10px] font-extrabold">
                {liveMatches.length} {t('liveBadge')}
              </span>
            )}
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <div ref={mobileMenuRef} className="relative">
              <button
                type="button"
                onClick={handleToggleReminderMenu}
                aria-label={t('reminders')}
                className={`h-8 inline-flex items-center gap-1.5 px-2.5 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                  activeReminders.length > 0
                    ? 'border-red-500/60 bg-red-500/15 text-red-600 dark:text-red-400'
                    : 'border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#1A1C24] text-zinc-800 dark:text-zinc-100'
                }`}
              >
                {activeReminders.length > 0 ? (
                  <BellRing
                    className={`w-3.5 h-3.5 ${
                      hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                    }`}
                  />
                ) : (
                  <Bell
                    className={`w-3.5 h-3.5 ${
                      hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                    }`}
                  />
                )}
                {unseenReminderCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-red-600 text-white font-mono text-[10px] font-extrabold">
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
              className="w-8 h-8 rounded-lg border border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#1A1C24] flex items-center justify-center text-zinc-700 dark:text-zinc-200 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => onOpenKtffPage()}
              className="h-8 px-2.5 rounded-lg border border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#1A1C24] text-[11px] font-bold text-zinc-800 dark:text-zinc-100 inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{t('leagues')}</span>
              <ChevronRight className="w-3.5 h-3.5 text-red-600 dark:text-red-500" />
            </button>
          </div>
        </div>

        {/* Mobile Slowly Moving Marquee Scoreboard Cards */}
        <div className="relative pb-3 min-h-[148px]">
          {loading && baseItems.length === 0 ? (
            <div className="px-3.5">
              <div className="h-[136px] rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] animate-pulse" />
            </div>
          ) : baseItems.length === 0 ? (
            <div className="px-3.5">
              <button
                type="button"
                onClick={() => onOpenKtffPage()}
                className="w-full py-4 px-4 rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] text-xs font-medium text-zinc-600 dark:text-zinc-200 text-center"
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
              <div ref={mobileTrackRef} className="flex items-stretch w-max will-change-transform">
                {[0, 1].map((dupIndex) => (
                  <div
                    key={`mob-dup-${dupIndex}`}
                    ref={dupIndex === 0 ? mobileFirstSetRef : undefined}
                    aria-hidden={dupIndex === 1}
                    className="flex items-stretch gap-3 pr-3 shrink-0"
                  >
                    {halfItems.map(({ match, repIdx }) => {
                      const hasReminder = reminders.some((r) => r.matchId === match.id);
                      const shortDateLabel =
                        match.shortDate ||
                        (match.dateLabel ? match.dateLabel.split(',')[0].trim() : '');
                      const statusText = match.isHalfTime
                        ? t('halfTime').toUpperCase()
                        : match.isLive
                          ? match.minute || t('liveBadge')
                          : match.isPlayed
                            ? t('fullTimeShort')
                            : translateMatchStatus(match.status, lang).toUpperCase();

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
                          className={`w-[308px] shrink-0 rounded-2xl border p-3.5 flex flex-col justify-between shadow-sm dark:shadow-[0_12px_28px_rgba(0,0,0,0.45)] cursor-pointer active:scale-[0.99] transition-transform ${
                            match.isLive
                              ? 'border-red-500/65 bg-red-50 dark:bg-[#261219]'
                              : 'border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22]'
                          }`}
                        >
                          {/* League & Status Top Row */}
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-bold text-red-600 dark:text-red-400 truncate">
                              {match.leagueName || 'AKSA Süper Lig'}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md font-mono text-[10px] font-bold shrink-0 ${
                                match.isHalfTime
                                  ? 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/45'
                                  : match.isLive
                                    ? 'bg-red-500/15 dark:bg-red-500/20 text-red-600 dark:text-red-300 border border-red-500/40'
                                    : match.isPlayed
                                      ? 'bg-zinc-100 dark:bg-[#232630] text-zinc-700 dark:text-zinc-200 border border-zinc-200 dark:border-zinc-700/80'
                                      : 'bg-zinc-100 dark:bg-[#232630] text-red-600 dark:text-red-400 border border-zinc-200 dark:border-zinc-700/80'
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
                          </div>

                          {/* Main Scoreboard Row */}
                          <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                            {/* Home Team */}
                            <div className="flex items-center gap-2 min-w-0">
                              <TeamLogo
                                src={match.homeLogo}
                                alt={match.homeTeam}
                                imgClassName="w-7 h-7 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0 shadow"
                                shieldWrapperClassName="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0"
                                shieldClassName="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-400"
                              />
                              <span className="text-xs font-bold text-zinc-950 dark:text-white leading-snug line-clamp-2 text-left">
                                {match.homeTeam}
                              </span>
                            </div>

                            {/* Score / Time Badge */}
                            {match.isPlayed || match.isLive ? (
                              <span
                                className={`px-3 py-1.5 rounded-xl font-mono text-base font-extrabold tabular-nums whitespace-nowrap border ${
                                  match.isLive
                                    ? 'bg-red-600 text-white border-red-400 shadow-[0_0_12px_rgba(239,68,68,0.35)]'
                                    : 'bg-red-50 dark:bg-red-500/15 text-red-600 dark:text-red-400 border-red-300 dark:border-red-500/40'
                                }`}
                              >
                                {`${match.homeScore} - ${match.awayScore}`}
                              </span>
                            ) : (
                              <div className="px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-100 dark:bg-[#232630] flex flex-col items-center justify-center leading-none">
                                <span className="font-mono text-sm font-extrabold tabular-nums text-zinc-950 dark:text-white whitespace-nowrap">
                                  {match.time}
                                </span>
                                {shortDateLabel && (
                                  <span className="mt-0.5 text-[10px] font-semibold text-zinc-500 dark:text-zinc-300 whitespace-nowrap">
                                    {shortDateLabel}
                                  </span>
                                )}
                              </div>
                            )}

                            {/* Away Team */}
                            <div className="flex items-center justify-end gap-2 min-w-0">
                              <span className="text-xs font-bold text-zinc-950 dark:text-white leading-snug line-clamp-2 text-right">
                                {match.awayTeam}
                              </span>
                              <TeamLogo
                                src={match.awayLogo}
                                alt={match.awayTeam}
                                imgClassName="w-7 h-7 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0 shadow"
                                shieldWrapperClassName="w-7 h-7 rounded-full bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0"
                                shieldClassName="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-400"
                              />
                            </div>
                          </div>

                          {/* Bottom Footer Row */}
                          <div className="mt-2.5 pt-2 border-t border-zinc-200 dark:border-zinc-700/70 flex items-center justify-between gap-2 text-[11px]">
                            <span className="text-zinc-500 dark:text-zinc-300 truncate">
                              {match.dateLabel ? `${match.dateLabel.split(',')[0]} · ` : ''}
                              {t('tapForDetails')}
                            </span>
                            {!match.isPlayed ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleReminder(match, 30);
                                }}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg font-bold shrink-0 active:scale-95 transition-all duration-100 touch-manipulation select-none cursor-pointer ${
                                  hasReminder
                                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                                    : 'bg-red-600 text-white hover:bg-red-500'
                                }`}
                              >
                                {hasReminder ? (
                                  <>
                                    <BellRing
                                      className={`w-3 h-3 ${
                                        isMatchWithinMinutesOfStarting(match, 30, nowTick)
                                          ? 'animate-reminder-pulse'
                                          : ''
                                      }`}
                                    />
                                    <span>{t('reminding')}</span>
                                  </>
                                ) : (
                                  <>
                                    <Bell
                                      className={`w-3 h-3 ${
                                        isMatchWithinMinutesOfStarting(match, 30, nowTick)
                                          ? 'animate-reminder-pulse'
                                          : ''
                                      }`}
                                    />
                                    <span>{t('remind')}</span>
                                  </>
                                )}
                              </button>
                            ) : (
                              <span className="font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-0.5 shrink-0">
                                <span>{t('matchCenter')}</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            )}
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

      {/* DESKTOP & TABLET LIVE SCORE BAR (>= 640px): Slightly larger flowing marquee ticker with Team Logos */}
      <div className="hidden sm:block bg-[#EEEEF1] dark:bg-[#111319] border-b border-zinc-200 dark:border-zinc-700/80 text-[13px]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between gap-4">
          {/* Left Label */}
          <button
            type="button"
            onClick={() => onOpenKtffPage()}
            className="inline-flex items-center gap-2 font-display text-xs sm:text-[13px] font-bold text-red-600 dark:text-red-500 hover:text-red-500 dark:hover:text-red-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span
              className={`w-2.5 h-2.5 rounded-full bg-red-500 shrink-0 ${
                liveMatches.length > 0 ? 'animate-pulse' : ''
              }`}
            />
            <span>{t('liveScoreTracker')}</span>
            {liveMatches.length > 0 && (
              <span className="px-2 py-0.5 rounded bg-red-600 text-white font-mono text-[10px] font-bold">
                {liveMatches.length} {t('liveBadge')}
              </span>
            )}
          </button>

          {/* Flowing marquee match ticker with team logos */}
          <div className="ticker-viewport flex-1 min-w-0 overflow-hidden relative [mask-image:linear-gradient(to_right,transparent,black_28px,black_calc(100%-28px),transparent)]">
            {loading && baseItems.length === 0 ? (
              <div className="flex items-center gap-4 text-zinc-500 dark:text-zinc-300 whitespace-nowrap">
                <span>{t('loadingScores')}</span>
              </div>
            ) : baseItems.length === 0 ? (
              <div className="flex items-center gap-2 text-zinc-500 dark:text-zinc-300 whitespace-nowrap">
                <span>{t('openLeagueCenterHint')}</span>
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
                    className="flex items-center gap-6 pr-6 shrink-0"
                  >
                    {halfItems.map(({ match, repIdx }) => (
                      <button
                        key={`${dupIndex}-${repIdx}-${match.leagueSlug || 'ktff'}-${match.id}`}
                        type="button"
                        tabIndex={dupIndex === 1 || repIdx > 0 ? -1 : 0}
                        onClick={() => onSelectMatch(match)}
                        className="inline-flex items-center gap-2.5 py-1 text-zinc-800 dark:text-zinc-100 hover:text-zinc-950 dark:hover:text-white transition-colors shrink-0 cursor-pointer group"
                      >
                        {match.isHalfTime || match.isLive || match.isPlayed ? (
                          <span
                            className={`text-xs font-mono tabular-nums ${
                              match.isHalfTime
                                ? 'text-amber-600 dark:text-amber-400 font-bold'
                                : match.isLive
                                  ? 'text-red-600 dark:text-red-400 font-bold'
                                  : 'text-zinc-500 dark:text-zinc-300'
                            }`}
                          >
                            {match.isHalfTime
                              ? t('halfTimeShort')
                              : match.isLive
                                ? match.minute || t('liveBadge')
                                : t('fullTimeShort')}
                          </span>
                        ) : (
                          <span className="inline-flex flex-col items-center leading-tight px-1.5 py-0.5 rounded bg-zinc-200/70 dark:bg-[#222530] border border-zinc-300/70 dark:border-zinc-700/80">
                            <span className="font-mono text-[11px] font-bold tabular-nums text-zinc-900 dark:text-white">
                              {match.time}
                            </span>
                            {match.shortDate && (
                              <span className="text-[9px] font-semibold text-zinc-500 dark:text-zinc-300">
                                {match.shortDate}
                              </span>
                            )}
                          </span>
                        )}

                        {/* Home Team Logo + Name */}
                        <span className="inline-flex items-center gap-1.5">
                          <TeamLogo
                            src={match.homeLogo}
                            alt={match.homeTeam}
                            imgClassName="w-5 h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                            shieldClassName="w-4 h-4 text-zinc-400 dark:text-zinc-500 shrink-0"
                          />
                          <span className="font-semibold text-[13px] text-zinc-900 dark:text-zinc-100 group-hover:text-zinc-950 dark:group-hover:text-white">
                            {match.homeTeam}
                          </span>
                        </span>

                        {/* Score / VS Box */}
                        <span
                          className={`font-mono text-xs font-bold tabular-nums px-2 py-0.5 rounded-md ${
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
                        <span className="inline-flex items-center gap-1.5">
                          <span className="font-semibold text-[13px] text-zinc-900 dark:text-zinc-100 group-hover:text-zinc-950 dark:group-hover:text-white">
                            {match.awayTeam}
                          </span>
                          <TeamLogo
                            src={match.awayLogo}
                            alt={match.awayTeam}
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
          <div className="flex items-center gap-2.5 shrink-0">
            <div ref={desktopMenuRef} className="relative">
              <button
                type="button"
                onClick={handleToggleReminderMenu}
                aria-label="Maç hatırlatıcıları"
                title="Maç başlangıcı ve gol bildirimleri"
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeReminders.length > 0
                    ? 'border-red-500/60 bg-red-500/15 text-red-600 dark:text-red-400'
                    : 'border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] text-zinc-800 dark:text-zinc-100 hover:border-red-500/50 hover:text-red-600 dark:hover:text-red-400'
                }`}
              >
                {activeReminders.length > 0 ? (
                  <BellRing
                    className={`w-3.5 h-3.5 ${
                      hasStartingSoonReminder ? 'animate-reminder-pulse' : ''
                    }`}
                  />
                ) : (
                  <Bell
                    className={`w-3.5 h-3.5 ${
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
              className="p-1.5 rounded-lg text-zinc-600 dark:text-zinc-300 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={() => onOpenKtffPage()}
              className="inline-flex items-center gap-1 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:text-red-600 dark:hover:text-red-500 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t('standings')}</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
};
