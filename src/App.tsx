/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, ShieldAlert, ShieldCheck } from 'lucide-react';
import { AdBanner } from './components/AdBanner';
import { AdminPanel } from './components/AdminPanel';
import { AlbumDetailView } from './components/AlbumDetailView';
import { AlbumShowcase } from './components/AlbumShowcase';
import { CartDrawer } from './components/CartDrawer';
import { GlobalSearchModal } from './components/GlobalSearchModal';
import { HeroSection } from './components/HeroSection';
import { HomeLiveScoresSection } from './components/HomeLiveScoresSection';
import { KtffCenterPage, type CenterHubTab } from './components/KtffCenterPage';
import { KtffMatchDetailModal } from './components/KtffMatchDetailModal';
import { KunyePage } from './components/KunyePage';
import { LightboxModal } from './components/LightboxModal';
import { LiveScoreBar } from './components/LiveScoreBar';
import { MatchAlertStack } from './components/MatchAlertStack';
import { TeamCompareModal } from './components/TeamCompareModal';
import {
  TeamSeasonStatsModal,
  type SelectedTeamStatsTarget,
} from './components/TeamSeasonStatsModal';
import {
  FacebookLogo,
  InstagramLogo,
  Navbar,
  WhatsAppLogo,
  type ActiveSection,
} from './components/Navbar';
import { NewsHeroSection } from './components/NewsHeroSection';
import { NewsPage } from './components/NewsPage';
import { NewsSection } from './components/NewsSection';
import { SectionTransitionBand } from './components/SectionTransitionBand';
import { ShareAlbumModal } from './components/ShareAlbumModal';
import { ShareNewsModal } from './components/ShareNewsModal';
import type {
  AdSlot,
  Album,
  CartItem,
  KtffLeagueOption,
  KtffLivePayload,
  KtffMatchItem,
  KtffStandingRow,
  KtffTopScorerRow,
  LicenseType,
  MatchAlertNotification,
  MatchReminder,
  NewsArticle,
  PhotoItem,
  StudioState,
} from './types';
import {
  incrementAlbumShareLocal,
  incrementNewsShareLocal,
  loadStudioState,
} from './data/studioStore';
import {
  fetchAdSlotsFromSupabase,
  fetchAlbumsFromSupabase,
  fetchNewsFromSupabase,
  fetchPhotosByAlbumFromSupabase,
  mergeAdSlotsWithDefaults,
  recordAlbumViewInSupabase,
  recordNewsViewInSupabase,
} from './data/supabaseCms';
import {
  applyRealtimeMatchBatch,
  buildKtffLivePayloadFromMatches,
  fetchActiveWindowMatchesFromSupabase,
  fetchLeaguesFromSupabase,
  fetchMatchesFromSupabase,
  fetchRecentNotificationLogsFromSupabase,
  fetchStandingsFromSupabase,
  fetchTopScorersFromSupabase,
  getSupabaseConnectionConfig,
  isFinalMatch,
  isShootoutEvent,
  isUnknownMatchTime,
  mergeMatchesById,
  subscribeToKtffExtraTablesRealtime,
  subscribeToMatchesRealtime,
  subscribeToNotificationLogsRealtime,
} from './data/supabaseMatches';
import {
  getSupabaseQuotaErrorMessage,
  isSupabaseQuotaCoolingDown,
  isSupabaseQuotaError,
  reportSupabaseQuotaExceeded,
} from './lib/supabaseClient';
import { KTFF_LEAGUES, findKtffTeamLogo } from './data/ktffStaticData';
import {
  initWebPush,
  subscribeToAllMatchesPush,
  subscribeToFavoriteTeamPush,
  subscribeToMatchPush,
  syncWebPushIfSubscribed,
  triggerLockScreenTestPush,
  unsubscribeFromAllMatchesPush,
  unsubscribeFromFavoriteTeamPush,
  unsubscribeFromMatchPush,
} from './lib/webPush';
import { useLanguage } from './lib/i18n';
import {
  getAdminSession,
  initAdminAuthListener,
  restoreAdminSession,
  subscribeAdminSession,
  type AdminSession,
} from './lib/adminAuth';
import {
  readCachedAdSlots,
  readCachedAlbums,
  readCachedLeagues,
  readCachedMatches,
  readCachedNews,
  readCachedStandings,
  readCachedSummaryStats,
  readCachedTopScorers,
  writeCachedAdSlots,
  writeCachedAlbums,
  writeCachedLeagues,
  writeCachedMatches,
  writeCachedNews,
  writeCachedStandings,
  writeCachedSummaryStats,
  writeCachedTopScorers,
  type SummaryCacheStats,
} from './lib/swrCache';
import {
  buildMatchAlertEventKey,
  getFiredMatchAlertKeys,
  hasFiredMatchAlertKey,
  isPlausibleSecondHalfMatch,
  isReminderDisabledLeague,
  loadMatchReminders,
  markMatchAlertKeyFired,
  markMatchAlertKeysFired,
  normalizeMatchAlertEventKey,
  parseTurkishMatchDateTime,
  playMatchAlertSound,
  saveMatchReminders,
  sendBrowserMatchNotification,
  syncFiredKeysFromServiceWorkerCache,
  syncMatchStateToServiceWorker,
  type MatchAlertSoundKind,
} from './utils/matchReminders';
import { pickBestSourceForWidth } from './utils/responsiveImage';
import {
  isFavoriteTeamMatchName,
  loadFavoriteTeam,
  normalizeFavoriteTeamName,
  saveFavoriteTeam,
  type FavoriteTeamOption,
} from './utils/favoriteTeam';

const ALL_MATCH_NOTIF_STORAGE_KEY = 'cegaajans_all_match_notifications';

function loadAllMatchNotificationsFlag(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ALL_MATCH_NOTIF_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveAllMatchNotificationsFlag(enabled: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(ALL_MATCH_NOTIF_STORAGE_KEY, enabled ? 'true' : 'false');
  } catch {
    // Ignore storage errors
  }
}

function scrollPageToTopInstant(): void {
  if (typeof window === 'undefined') return;
  const htmlEl = document.documentElement;
  const bodyEl = document.body;
  const prevHtmlBehavior = htmlEl.style.scrollBehavior;
  const prevBodyBehavior = bodyEl.style.scrollBehavior;
  htmlEl.style.scrollBehavior = 'auto';
  bodyEl.style.scrollBehavior = 'auto';
  htmlEl.scrollTop = 0;
  bodyEl.scrollTop = 0;
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  window.requestAnimationFrame(() => {
    htmlEl.scrollTop = 0;
    bodyEl.scrollTop = 0;
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    htmlEl.style.scrollBehavior = prevHtmlBehavior;
    bodyEl.style.scrollBehavior = prevBodyBehavior;
  });
}

export default function App() {
  const { t, lang } = useLanguage();
  const [state, setState] = useState<StudioState>(() => loadStudioState());

  // Instant Stale-While-Revalidate hydration from localStorage (single read per key)
  const initialCachedAlbumsRef = useRef<Album[] | null | undefined>(undefined);
  if (initialCachedAlbumsRef.current === undefined) {
    initialCachedAlbumsRef.current = readCachedAlbums();
  }
  const initialCachedNewsRef = useRef<NewsArticle[] | null | undefined>(undefined);
  if (initialCachedNewsRef.current === undefined) {
    initialCachedNewsRef.current = readCachedNews();
  }
  const initialCachedMatchesRef = useRef<KtffMatchItem[] | null | undefined>(undefined);
  if (initialCachedMatchesRef.current === undefined) {
    initialCachedMatchesRef.current = readCachedMatches();
  }
  const initialCachedStatsRef = useRef<SummaryCacheStats | null | undefined>(undefined);
  if (initialCachedStatsRef.current === undefined) {
    initialCachedStatsRef.current = readCachedSummaryStats()?.data ?? null;
  }

  const [cmsAlbums, setCmsAlbums] = useState<Album[]>(() => initialCachedAlbumsRef.current ?? []);
  const [cmsNews, setCmsNews] = useState<NewsArticle[]>(() => initialCachedNewsRef.current ?? []);
  const [liveAdSlots, setLiveAdSlots] = useState<AdSlot[]>(() => {
    const cached = readCachedAdSlots();
    return cached && cached.length > 0 ? mergeAdSlotsWithDefaults(cached) : state.adSlots;
  });
  const [cmsLoading, setCmsLoading] = useState<boolean>(
    () =>
      (!initialCachedAlbumsRef.current || initialCachedAlbumsRef.current.length === 0) &&
      (!initialCachedNewsRef.current || initialCachedNewsRef.current.length === 0)
  );
  const [photosByAlbum, setPhotosByAlbum] = useState<Record<string, PhotoItem[]>>({});
  const [loadingAlbumPhotos, setLoadingAlbumPhotos] = useState<boolean>(false);

  const [activeView, setActiveView] = useState<ActiveSection>(() => {
    if (typeof window === 'undefined') return 'storefront';
    const path = window.location.pathname.replace(/\/+$/, '');
    const params = new URLSearchParams(window.location.search);
    if (path === '/admin' || params.get('admin') === '1') {
      return 'studio';
    }
    if (path === '/kunye' || params.get('sayfa') === 'kunye') {
      return 'kunye';
    }
    return 'storefront';
  });
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [selectedNewsSlug, setSelectedNewsSlug] = useState<string | null>(null);
  const [ktffLeagueSlug, setKtffLeagueSlug] = useState<string>('aksa-super-lig-163');
  const [ktffInitialTab, setKtffInitialTab] = useState<CenterHubTab>('standings');
  const [ktffInitialSearchQuery, setKtffInitialSearchQuery] = useState<string>('');
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [teamCompareOpen, setTeamCompareOpen] = useState(false);
  const [selectedTeamStats, setSelectedTeamStats] = useState<SelectedTeamStatsTarget | null>(null);
  const [teamCompareInitialTeam, setTeamCompareInitialTeam] = useState<string | null>(null);

  // Real-time Supabase matches, leagues, standings & top scorers (SWR hydrated)
  const [supabaseMatches, setSupabaseMatches] = useState<KtffMatchItem[]>(
    () => initialCachedMatchesRef.current ?? []
  );
  const [supabaseLeagues, setSupabaseLeagues] = useState<KtffLeagueOption[]>(
    () => readCachedLeagues() ?? []
  );
  const [supabaseStandings, setSupabaseStandings] = useState<Record<string, KtffStandingRow[]>>(
    () => readCachedStandings() ?? {}
  );
  const [supabaseTopScorers, setSupabaseTopScorers] = useState<Record<string, KtffTopScorerRow[]>>(
    () => readCachedTopScorers() ?? {}
  );
  const [supabaseMatchesLoaded, setSupabaseMatchesLoaded] = useState<boolean>(
    () => (initialCachedMatchesRef.current?.length ?? 0) > 0
  );
  const [hasFreshServerMatches, setHasFreshServerMatches] = useState<boolean>(false);
  const [ktffLiveLoading, setKtffLiveLoading] = useState<boolean>(
    () => (initialCachedMatchesRef.current?.length ?? 0) === 0
  );
  const [ktffLiveError, setKtffLiveError] = useState<string>('');

  const ktffLive = useMemo<KtffLivePayload | null>(
    () => (supabaseMatchesLoaded ? buildKtffLivePayloadFromMatches(supabaseMatches) : null),
    [supabaseMatches, supabaseMatchesLoaded]
  );

  const [lightboxPhoto, setLightboxPhoto] = useState<PhotoItem | null>(null);
  const [shareAlbum, setShareAlbum] = useState<Album | null>(null);
  const [shareNewsArticle, setShareNewsArticle] = useState<NewsArticle | null>(null);
  const [selectedKtffMatch, setSelectedKtffMatch] = useState<KtffMatchItem | null>(null);

  const [cartOpen, setCartOpen] = useState(false);
  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('cegaajans_cart');
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [toastMsg, setToastMsg] = useState('');
  const [matchReminders, setMatchReminders] = useState<MatchReminder[]>(() => loadMatchReminders());
  const [favoriteTeam, setFavoriteTeam] = useState<string | null>(() => loadFavoriteTeam());
  const [allMatchNotificationsEnabled, setAllMatchNotificationsEnabled] = useState<boolean>(() =>
    loadAllMatchNotificationsFlag()
  );
  const allNotifOpSeqRef = useRef<number>(0);
  const favoriteOpSeqRef = useRef<number>(0);
  const [adminSession, setAdminSession] = useState<AdminSession | null>(() => getAdminSession());
  const [matchAlerts, setMatchAlerts] = useState<MatchAlertNotification[]>([]);
  const [screenshotShieldActive, setScreenshotShieldActive] = useState(false);
  const [showMobileScrollTop, setShowMobileScrollTop] = useState(false);
  const skipNextAutoScrollTopRef = useRef<boolean>(false);

  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setGlobalSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onGlobalKeyDown);
    return () => window.removeEventListener('keydown', onGlobalKeyDown);
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    const stopAuth = initAdminAuthListener();
    const unsubscribe = subscribeAdminSession((next) => {
      setAdminSession(next);
    });
    void restoreAdminSession().then((restored) => {
      setAdminSession(restored);
    });
    return () => {
      unsubscribe();
      stopAuth();
    };
  }, []);

  useLayoutEffect(() => {
    if (skipNextAutoScrollTopRef.current) {
      skipNextAutoScrollTopRef.current = false;
      return;
    }
    scrollPageToTopInstant();
  }, [activeView, selectedNewsSlug, selectedAlbumId]);

  useEffect(() => {
    let rafId = 0;
    const updateScrollBtn = () => {
      rafId = 0;
      const next = window.scrollY > 320;
      setShowMobileScrollTop((prev) => (prev === next ? prev : next));
    };
    const onScroll = () => {
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(updateScrollBtn);
    };
    updateScrollBtn();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScroll);
    };
  }, []);

  useEffect(() => {
    const activeLiveIds = new Set(
      supabaseMatches
        .filter((m) => m.isLive || m.isHalfTime)
        .map((m) => m.id)
    );
    saveMatchReminders(matchReminders, activeLiveIds);
  }, [matchReminders, supabaseMatches]);

  // Synchronize tracked matches, reminder phases & fired keys to Service Worker for background sync
  useEffect(() => {
    const conn = getSupabaseConnectionConfig();
    void syncMatchStateToServiceWorker({
      supabaseUrl: conn?.url,
      supabaseAnonKey: conn?.anonKey,
      allMatchesEnabled: allMatchNotificationsEnabled,
      trackedMatches: matchReminders.map((r) => ({
        matchId: r.matchId,
        homeTeam: r.homeTeam,
        awayTeam: r.awayTeam,
        homeLogo: r.homeLogo,
        awayLogo: r.awayLogo,
        leagueName: r.leagueName,
        kickoffAt: r.kickoffAt,
        notifyBeforeMinutes: r.notifyBeforeMinutes,
        notified: r.notified,
        kickoffNotified: r.kickoffNotified,
        halfTimeNotified: r.halfTimeNotified,
        secondHalfNotified: r.secondHalfNotified,
        extraTimeNotified: r.extraTimeNotified,
        extraTimeHtNotified: r.extraTimeHtNotified,
        extraTime2hNotified: r.extraTime2hNotified,
        penaltiesNotified: r.penaltiesNotified,
        finishedNotified: r.finishedNotified,
        lastScore: r.lastScore,
      })),
      firedKeys: getFiredMatchAlertKeys(),
    });
  }, [matchReminders, allMatchNotificationsEnabled]);

  const reminderIds = useMemo(
    () => new Set(matchReminders.map((r) => r.matchId)),
    [matchReminders]
  );

  useEffect(() => {
    try {
      localStorage.setItem('cegaajans_cart', JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [cartItems]);

  const toastTimerRef = useRef<number | null>(null);
  const reminderOpSeqRef = useRef<Record<string, number>>({});
  const hasHydratedLiveSnapshotRef = useRef<boolean>(false);
  const resumeSyncPendingRef = useRef<boolean>(false);
  const hiddenAtRef = useRef<number | null>(null);
  const livePollInFlightRef = useRef<boolean>(false);
  const lastLivePollAtRef = useRef<number>(0);
  const supabaseMatchesRef = useRef<KtffMatchItem[]>(supabaseMatches);
  supabaseMatchesRef.current = supabaseMatches;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMsg('');
      toastTimerRef.current = null;
    }, 2800);
  }, []);

  const activeViewRef = useRef(activeView);
  activeViewRef.current = activeView;
  const isPhotoViewingRef = useRef(Boolean(lightboxPhoto || selectedAlbumId));
  isPhotoViewingRef.current = Boolean(lightboxPhoto || selectedAlbumId);
  const isLightboxOpenRef = useRef(Boolean(lightboxPhoto));
  isLightboxOpenRef.current = Boolean(lightboxPhoto);

  // Global Anti-Screenshot, Anti-Save, Anti-DevTools & Anti-Download Protection
  useEffect(() => {
    let shieldTimer: number | undefined;
    let focusRestoreTimer: number | undefined;
    let devToolsInterval: number | undefined;
    let shortcutLockedUntil = 0;

    const setCaptureShieldClass = (enabled: boolean) => {
      if (enabled) {
        document.documentElement.classList.add('cega-capture-shield');
      } else {
        document.documentElement.classList.remove('cega-capture-shield');
      }
    };

    const triggerScreenshotShield = (message?: string, durationMs = 3400) => {
      shortcutLockedUntil = Date.now() + durationMs;
      if (focusRestoreTimer) {
        window.clearTimeout(focusRestoreTimer);
        focusRestoreTimer = undefined;
      }
      setCaptureShieldClass(true);
      setScreenshotShieldActive(true);
      try {
        navigator.clipboard
          ?.writeText(
            '© CegaAjans Photography — Tüm fotoğraflar telif hakkı koruması altındadır. Ekran görüntüsü alınamaz ve indirilemez.'
          )
          .catch(() => {});
      } catch {
        // Ignore clipboard errors
      }
      if (message) {
        showToast(message);
      } else {
        showToast('Telif Koruması: Ekran görüntüsü ve fotoğraf kaydetme engellenmiştir.');
      }
      if (shieldTimer) window.clearTimeout(shieldTimer);
      shieldTimer = window.setTimeout(() => {
        shortcutLockedUntil = 0;
        if (!document.hidden) {
          setCaptureShieldClass(false);
          setScreenshotShieldActive(false);
        }
      }, durationMs);
    };

    const handleContextMenu = (e: MouseEvent) => {
      if (activeViewRef.current === 'studio') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      e.preventDefault();
    };

    const handleDragStart = (e: DragEvent) => {
      if (activeViewRef.current === 'studio') return;
      e.preventDefault();
    };

    const handleCopy = (e: ClipboardEvent) => {
      if (activeViewRef.current === 'studio') return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      e.preventDefault();
      try {
        e.clipboardData?.setData(
          'text/plain',
          '© CegaAjans Photography — Tüm fotoğraflar telif hakkı koruması altındadır.'
        );
      } catch {
        // Ignore clipboard write errors
      }
      showToast('Telif Koruması: İzinsiz kopyalama engellenmiştir.');
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = typeof e.key === 'string' ? e.key.toLowerCase() : '';
      const isStudio = activeViewRef.current === 'studio';

      // Pre-capture protection: macOS WindowServer intercepts Cmd+Shift+3/4/5 before key '4'/'5' reaches JS,
      // and Windows Snipping Tool intercepts Win+Shift+S. Lock synchronously the moment Meta+Shift or Ctrl+Shift is held!
      if (
        !isStudio &&
        ((e.metaKey && e.shiftKey) ||
          (e.ctrlKey && e.shiftKey && ['3', '4', '5', '6', 's', 'r', 'shift'].includes(key)))
      ) {
        triggerScreenshotShield(undefined, 2800);
        return;
      }

      // Screenshot & screen-record shortcuts: PrintScreen, Win+Alt+R
      if (
        key === 'printscreen' ||
        e.code === 'PrintScreen' ||
        ((e.metaKey || e.ctrlKey) && e.shiftKey && ['3', '4', '5', '6', 's', 'r'].includes(key)) ||
        (e.metaKey && e.altKey && key === 'r')
      ) {
        e.preventDefault();
        triggerScreenshotShield();
        return;
      }

      // Block DevTools inspection shortcuts on public views
      if (
        !isStudio &&
        (key === 'f12' ||
          e.code === 'F12' ||
          ((e.ctrlKey || e.metaKey) && e.shiftKey && ['i', 'j', 'c', 'k'].includes(key)) ||
          (e.metaKey && e.altKey && ['i', 'j', 'c', 'u'].includes(key)))
      ) {
        e.preventDefault();
        triggerScreenshotShield(
          'Telif Koruması: Geliştirici araçları ve görsel inceleme engellenmiştir.'
        );
        return;
      }

      // Block Save Page (Ctrl/Cmd+S), Print (Ctrl/Cmd+P), View Source (Ctrl/Cmd+U)
      if (!isStudio && (e.ctrlKey || e.metaKey) && ['s', 'p', 'u'].includes(key)) {
        e.preventDefault();
        triggerScreenshotShield(
          'Bu sitedeki fotoğrafların kaydedilmesi ve yazdırılması engellenmiştir.'
        );
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
        e.preventDefault();
        triggerScreenshotShield();
      }
    };

    const handleWindowBlurOrHide = () => {
      if (activeViewRef.current === 'studio') return;
      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'SELECT') return;

      if (focusRestoreTimer) {
        window.clearTimeout(focusRestoreTimer);
        focusRestoreTimer = undefined;
      }
      setCaptureShieldClass(true);
      if (isPhotoViewingRef.current) {
        setScreenshotShieldActive(true);
      }
    };

    const handleWindowFocusOrShow = () => {
      if (document.hidden) return;
      if (Date.now() < shortcutLockedUntil) return;
      if (focusRestoreTimer) window.clearTimeout(focusRestoreTimer);
      focusRestoreTimer = window.setTimeout(() => {
        if (!document.hidden && Date.now() >= shortcutLockedUntil) {
          setCaptureShieldClass(false);
          setScreenshotShieldActive(false);
        }
      }, 160);
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        handleWindowBlurOrHide();
      } else {
        handleWindowFocusOrShow();
      }
    };

    // Hide Lightbox photo immediately if cursor moves outside viewport toward browser capture/snip tools
    const handleMouseLeaveViewport = () => {
      if (activeViewRef.current === 'studio') return;
      if (!isLightboxOpenRef.current) return;
      setCaptureShieldClass(true);
    };

    const handleMouseEnterViewport = () => {
      if (document.hidden || Date.now() < shortcutLockedUntil) return;
      setCaptureShieldClass(false);
      if (!document.hidden) {
        setScreenshotShieldActive(false);
      }
    };

    // Docked DevTools heuristic on top-level public tabs
    const isTopLevelWindow = (() => {
      try {
        return window.self === window.top;
      } catch {
        return false;
      }
    })();

    if (isTopLevelWindow) {
      devToolsInterval = window.setInterval(() => {
        if (activeViewRef.current === 'studio') return;
        const widthDiff = window.outerWidth - window.innerWidth;
        const heightDiff = window.outerHeight - window.innerHeight;
        if ((widthDiff > 180 || heightDiff > 180) && isPhotoViewingRef.current) {
          setCaptureShieldClass(true);
          setScreenshotShieldActive(true);
        }
      }, 900);
    }

    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('dragstart', handleDragStart);
    document.addEventListener('copy', handleCopy);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    document.documentElement.addEventListener('mouseleave', handleMouseLeaveViewport);
    document.documentElement.addEventListener('mouseenter', handleMouseEnterViewport);
    window.addEventListener('blur', handleWindowBlurOrHide);
    window.addEventListener('focus', handleWindowFocusOrShow);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });

    return () => {
      if (shieldTimer) window.clearTimeout(shieldTimer);
      if (focusRestoreTimer) window.clearTimeout(focusRestoreTimer);
      if (devToolsInterval) window.clearInterval(devToolsInterval);
      setCaptureShieldClass(false);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('dragstart', handleDragStart);
      document.removeEventListener('copy', handleCopy);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      document.documentElement.removeEventListener('mouseleave', handleMouseLeaveViewport);
      document.documentElement.removeEventListener('mouseenter', handleMouseEnterViewport);
      window.removeEventListener('blur', handleWindowBlurOrHide);
      window.removeEventListener('focus', handleWindowFocusOrShow);
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
    };
  }, [showToast]);

  const pushMatchAlert = useCallback(
    (
      alertData: Omit<MatchAlertNotification, 'id' | 'createdAt'>,
      soundType: MatchAlertSoundKind = 'reminder',
      dedupeKey?: string
    ) => {
      const canonicalKey = dedupeKey ? normalizeMatchAlertEventKey(dedupeKey) : undefined;
      if (canonicalKey) {
        if (hasFiredMatchAlertKey(canonicalKey)) return;
        markMatchAlertKeyFired(canonicalKey);
      }
      const stableTag = canonicalKey
        ? `alert-${canonicalKey.replace(/[^a-zA-Z0-9_-]/g, '_')}`
        : `alert-${alertData.matchId}-${Date.now()}`;
      const newAlert: MatchAlertNotification = {
        ...alertData,
        id: stableTag,
        createdAt: Date.now(),
      };
      playMatchAlertSound(soundType);
      sendBrowserMatchNotification(alertData.title, alertData.body, stableTag, {
        type: alertData.type,
        icon: alertData.homeLogo || alertData.awayLogo,
        homeLogo: alertData.homeLogo,
        awayLogo: alertData.awayLogo,
        homeTeam: alertData.homeTeam,
        awayTeam: alertData.awayTeam,
      });
      setMatchAlerts((prev) => {
        if (prev.some((a) => a.id === stableTag)) return prev;
        return [newAlert, ...prev.slice(0, 4)];
      });
    },
    []
  );

  const handleTestMatchNotification = useCallback(() => {
    const sampleMatch =
      ktffLive?.liveMatches?.[0] ||
      ktffLive?.todayMatches?.[0] ||
      ktffLive?.recentResults?.[0];

    // Trigger real W3C Web Push (delayed 5s so user can lock iPhone/Android screen right away)
    void triggerLockScreenTestPush(5).then((res) => {
      if (res.ok) {
        showToast(
          lang === 'en'
            ? 'Lock-screen test push delivered!'
            : 'Kilit ekranı test bildirimi başarıyla gönderildi!'
        );
      } else if (res.reason === 'ios-not-installed') {
        showToast(
          lang === 'en'
            ? 'On iPhone, open from Home Screen (Share → Add to Home Screen) to receive lock-screen push.'
            : 'iPhone’da kilit ekranı bildirimi için Paylaş → Ana Ekrana Ekle üzerinden açmalısınız.'
        );
      } else if (res.reason === 'denied') {
        showToast(t('toastNotifDenied'));
      } else if (res.reason === 'not-configured') {
        showToast(
          lang === 'en'
            ? 'Background push keys are not yet initialized on the server.'
            : 'Arka plan bildirim sunucusu henüz kurulmadı (Supabase SQL + ktff-sync deploy gerekli).'
        );
      } else {
        showToast(
          lang === 'en'
            ? `Lock-screen test could not be sent: ${res.error || 'Connection error'}`
            : `Kilit ekranı testi gönderilemedi: ${res.error || 'Bağlantı hatası'}`
        );
      }
    });

    showToast(
      lang === 'en'
        ? 'Real test push will arrive in 5 seconds — you can lock your screen now!'
        : '5 saniye içinde kilit ekranına gerçek test bildirimi gelecek — şimdi ekranı kilitleyebilirsiniz!'
    );

    const testHomeTeam = sampleMatch?.homeTeam || 'Çetinkaya TSK';
    const testAwayTeam = sampleMatch?.awayTeam || 'Mağusa Türk Gücü';
    const testHomeLogo =
      sampleMatch?.homeLogo || '/assets/teams/cetinkaya-tsk.webp';
    const testAwayLogo =
      sampleMatch?.awayLogo || '/assets/teams/magusa-turk-gucu.webp';
    const testScore =
      sampleMatch?.scoreText && sampleMatch.scoreText !== 'vs'
        ? sampleMatch.scoreText
        : '2 - 1';
    const testLeague = sampleMatch?.leagueName || 'AKSA Süper Lig';

    pushMatchAlert(
      {
        matchId: sampleMatch?.id || 'test-match',
        type: 'goal',
        title: `GOL! (${testLeague})`,
        body: `${testHomeTeam} ${testScore} ${testAwayTeam}\n67' Örnek Bildirim · Canlı`,
        homeTeam: testHomeTeam,
        awayTeam: testAwayTeam,
        homeLogo: testHomeLogo,
        awayLogo: testAwayLogo,
        scoreText: testScore,
        leagueName: testLeague,
      },
      'goal'
    );
  }, [ktffLive, lang, pushMatchAlert, showToast, t]);

  const buildReminderFromMatch = useCallback(
    (
      match: KtffMatchItem,
      minutesBefore = 30,
      source: 'manual' | 'favorite' | 'all' = 'manual'
    ): MatchReminder => {
      const parsedKickoffIso = match.kickoffIso ? Date.parse(match.kickoffIso) : Number.NaN;
      const kickoffAt = Number.isFinite(parsedKickoffIso)
        ? parsedKickoffIso
        : parseTurkishMatchDateTime(match.dateLabel, match.time);
      const statusLower = (match.status || '').toLocaleLowerCase('tr-TR');
      const minLower = (match.minute || '').toLocaleLowerCase('tr-TR');
      const minNumMatch = String(match.minute || '').match(/^(\d{1,3})/);
      const minNum = minNumMatch ? Number.parseInt(minNumMatch[1], 10) : 0;
      const inPens =
        Boolean(match.isLive) &&
        (statusLower.includes('penalt') ||
          minLower.includes('penalt') ||
          (match.events || []).some((ev) => isShootoutEvent(ev)));
      const inETHT =
        Boolean(match.isHalfTime) &&
        (statusLower.includes('uzatma') || minLower.includes('uzatma') || statusLower === 'uzt iy');
      const inET2H =
        Boolean(match.isLive) &&
        !match.isHalfTime &&
        !inPens &&
        (minNum >= 106 || statusLower.includes('uzatma 2'));
      const inET =
        Boolean(match.isLive) &&
        (inETHT ||
          inET2H ||
          inPens ||
          minNum >= 91 ||
          Boolean(match.regularScoreText) ||
          statusLower.includes('uzatma') ||
          statusLower.includes('uzt'));
      return {
        matchId: match.id,
        leagueName: match.leagueName,
        leagueSlug: match.leagueSlug,
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        homeLogo: match.homeLogo,
        awayLogo: match.awayLogo,
        dateLabel: match.dateLabel,
        time: match.time,
        kickoffAt,
        notifyBeforeMinutes: minutesBefore,
        notified: false,
        kickoffNotified: match.isLive ? true : false,
        halfTimeNotified: Boolean(match.isHalfTime && !inETHT) || inET,
        secondHalfNotified: minNum >= 46 || inET,
        extraTimeNotified: inET,
        extraTimeHtNotified: inETHT || inET2H || inPens,
        extraTime2hNotified: inET2H || inPens,
        penaltiesNotified: inPens,
        finishedNotified: match.isPlayed ? true : false,
        lastScore: match.scoreText,
        source,
        createdAt: new Date().toISOString(),
      };
    },
    []
  );

  const availableFavoriteTeams = useMemo<FavoriteTeamOption[]>(() => {
    const teamMap = new Map<string, FavoriteTeamOption>();
    const leagueMeta = new Map<string, string>();
    for (const lg of KTFF_LEAGUES) {
      leagueMeta.set(lg.slug, lg.name);
    }
    for (const lg of supabaseLeagues) {
      if (lg.slug && lg.name) leagueMeta.set(lg.slug, lg.name);
    }

    const upsertTeam = (
      rawName?: string,
      logoUrl?: string,
      leagueSlug?: string,
      leagueName?: string,
      preferOverwrite = false
    ) => {
      const cleanName = (rawName || '').trim();
      if (!cleanName || cleanName.toLowerCase() === 'bay') return;
      const key = normalizeFavoriteTeamName(cleanName);
      if (!key) return;
      const resolvedLogo = logoUrl || findKtffTeamLogo(cleanName);
      const resolvedLeagueName = leagueName || (leagueSlug ? leagueMeta.get(leagueSlug) : undefined);
      const existing = teamMap.get(key);
      if (!existing) {
        teamMap.set(key, {
          name: cleanName,
          logoUrl: resolvedLogo,
          leagueSlug,
          leagueName: resolvedLeagueName,
        });
      } else {
        teamMap.set(key, {
          name: preferOverwrite ? cleanName : existing.name,
          logoUrl: existing.logoUrl || resolvedLogo,
          leagueSlug: preferOverwrite && leagueSlug ? leagueSlug : existing.leagueSlug || leagueSlug,
          leagueName:
            preferOverwrite && resolvedLeagueName
              ? resolvedLeagueName
              : existing.leagueName || resolvedLeagueName,
        });
      }
    };

    const seniorPriority = ['aksa-super-lig-163', 'aksa-1lig-164'];
    for (const slug of seniorPriority) {
      const rows = supabaseStandings[slug] || [];
      for (const r of rows) {
        upsertTeam(r.team, r.logoUrl, slug, leagueMeta.get(slug), true);
      }
    }
    for (const [slug, rows] of Object.entries(supabaseStandings)) {
      if (seniorPriority.includes(slug)) continue;
      for (const r of rows) {
        upsertTeam(r.team, r.logoUrl, slug, leagueMeta.get(slug), false);
      }
    }
    for (const m of supabaseMatches) {
      upsertTeam(m.homeTeam, m.homeLogo, m.leagueSlug, m.leagueName, false);
      upsertTeam(m.awayTeam, m.awayLogo, m.leagueSlug, m.leagueName, false);
    }

    return Array.from(teamMap.values()).sort((a, b) => a.name.localeCompare(b.name, 'tr'));
  }, [supabaseLeagues, supabaseStandings, supabaseMatches]);

  const trackableMatches = useMemo(() => {
    const eligible = supabaseMatches.filter(
      (m) => !isReminderDisabledLeague(m.leagueSlug, m.leagueName)
    );
    const active = eligible.filter((m) => !m.isPlayed);
    return active.length > 0 ? active : eligible;
  }, [supabaseMatches]);

  const handleSelectFavoriteTeam = useCallback(
    (teamName: string | null) => {
      const opSeq = favoriteOpSeqRef.current + 1;
      favoriteOpSeqRef.current = opSeq;

      const cleanTeam = teamName ? teamName.trim() : null;
      setFavoriteTeam(cleanTeam);
      saveFavoriteTeam(cleanTeam);

      if (!cleanTeam) {
        const removedFavoriteIds = matchReminders
          .filter((r) => r.source === 'favorite')
          .map((r) => r.matchId);
        if (!allMatchNotificationsEnabled && removedFavoriteIds.length > 0) {
          setMatchReminders((prev) => {
            const next = prev.filter((r) => r.source !== 'favorite');
            saveMatchReminders(next);
            return next;
          });
        }
        void unsubscribeFromFavoriteTeamPush(
          allMatchNotificationsEnabled ? [] : removedFavoriteIds,
          true
        );
        showToast(t('toastFavoriteTeamCleared'));
        return;
      }

      const matchingUpcoming = supabaseMatches.filter(
        (m) =>
          !m.isPlayed &&
          !isReminderDisabledLeague(m.leagueSlug, m.leagueName) &&
          (isFavoriteTeamMatchName(m.homeTeam, cleanTeam) ||
            isFavoriteTeamMatchName(m.awayTeam, cleanTeam))
      );

      const oldFavoriteIdsToRemove = allMatchNotificationsEnabled
        ? []
        : matchReminders
            .filter(
              (r) =>
                r.source === 'favorite' &&
                !isFavoriteTeamMatchName(r.homeTeam, cleanTeam) &&
                !isFavoriteTeamMatchName(r.awayTeam, cleanTeam)
            )
            .map((r) => r.matchId);

      setMatchReminders((prev) => {
        const kept = allMatchNotificationsEnabled
          ? prev
          : prev.filter(
              (r) =>
                r.source !== 'favorite' ||
                isFavoriteTeamMatchName(r.homeTeam, cleanTeam) ||
                isFavoriteTeamMatchName(r.awayTeam, cleanTeam)
            );
        const existingIds = new Set(kept.map((r) => r.matchId));
        const additions = matchingUpcoming
          .filter((m) => !existingIds.has(m.id))
          .map((m) => buildReminderFromMatch(m, 30, 'favorite'));
        const next = [...kept, ...additions];
        saveMatchReminders(next);
        return next;
      });

      if (oldFavoriteIdsToRemove.length > 0) {
        void unsubscribeFromFavoriteTeamPush(oldFavoriteIdsToRemove, false);
      }

      const targetIds = matchingUpcoming.map((m) => m.id);
      void subscribeToFavoriteTeamPush(targetIds, cleanTeam)
        .then((res) => {
          if (favoriteOpSeqRef.current !== opSeq) return;
          if (res.permission === 'denied' && !res.permissionGranted) {
            showToast(`${cleanTeam} ${t('toastFavoriteTeamVisualOnly')}`);
          } else {
            showToast(`★ ${cleanTeam} ${t('toastFavoriteTeamSelected')}`);
          }
        })
        .catch(() => {
          if (favoriteOpSeqRef.current === opSeq) {
            showToast(`★ ${cleanTeam} ${t('toastFavoriteTeamSelected')}`);
          }
        });
    },
    [
      allMatchNotificationsEnabled,
      buildReminderFromMatch,
      matchReminders,
      showToast,
      supabaseMatches,
      t,
    ]
  );

  // Keep newly synced eligible matches for Favorite Team automatically subscribed
  useEffect(() => {
    if (!favoriteTeam || supabaseMatches.length === 0) return;
    const eligibleFavMatches = supabaseMatches.filter(
      (m) =>
        !m.isPlayed &&
        !isReminderDisabledLeague(m.leagueSlug, m.leagueName) &&
        (isFavoriteTeamMatchName(m.homeTeam, favoriteTeam) ||
          isFavoriteTeamMatchName(m.awayTeam, favoriteTeam))
    );
    if (eligibleFavMatches.length === 0) return;

    let addedIds: string[] = [];
    let currentManualIds: string[] = [];
    setMatchReminders((prev) => {
      const existingIds = new Set(prev.map((r) => r.matchId));
      const missing = eligibleFavMatches.filter((m) => !existingIds.has(m.id));
      currentManualIds = prev
        .filter((r) => !r.finishedNotified && (!r.source || r.source === 'manual'))
        .map((r) => r.matchId);
      if (missing.length === 0) return prev;
      addedIds = missing.map((m) => m.id);
      const next = [...prev, ...missing.map((m) => buildReminderFromMatch(m, 30, 'favorite'))];
      saveMatchReminders(next);
      return next;
    });

    if (addedIds.length > 0) {
      void syncWebPushIfSubscribed(
        allMatchNotificationsEnabled,
        currentManualIds,
        favoriteTeam
      );
    }
  }, [
    favoriteTeam,
    supabaseMatches,
    buildReminderFromMatch,
    allMatchNotificationsEnabled,
  ]);

  // Keep newly loaded trackable matches automatically subscribed when All Match Notifications is ON
  useEffect(() => {
    if (!allMatchNotificationsEnabled || trackableMatches.length === 0) return;
    setMatchReminders((prev) => {
      const existingIds = new Set(prev.map((r) => r.matchId));
      const missing = trackableMatches.filter((m) => !existingIds.has(m.id));
      if (missing.length === 0) return prev;
      const next = [...prev, ...missing.map((m) => buildReminderFromMatch(m, 30, 'all'))];
      saveMatchReminders(next);
      return next;
    });
  }, [allMatchNotificationsEnabled, trackableMatches, buildReminderFromMatch]);

  const handleToggleAllMatchNotifications = useCallback(() => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try {
        navigator.vibrate(25);
      } catch {
        // Ignore vibration errors
      }
    }

    const opSeq = allNotifOpSeqRef.current + 1;
    allNotifOpSeqRef.current = opSeq;

    const turningOn = !allMatchNotificationsEnabled;
    const allKnownIds = Array.from(
      new Set([
        ...supabaseMatches.map((m) => m.id),
        ...matchReminders.map((r) => r.matchId),
      ])
    ).filter(Boolean);

    if (!turningOn) {
      // Optimistic instant turn-off for all matches
      setAllMatchNotificationsEnabled(false);
      saveAllMatchNotificationsFlag(false);
      setMatchReminders([]);
      saveMatchReminders([]);
      showToast(t('toastAllNotifDisabled'));
      void unsubscribeFromAllMatchesPush(allKnownIds, []);
      return;
    }

    // Optimistic instant turn-on for all listed matches
    const previousReminders = matchReminders;
    const targetMatches = trackableMatches;
    const nextReminders = (() => {
      const map = new Map<string, MatchReminder>();
      for (const r of previousReminders) {
        map.set(r.matchId, r);
      }
      for (const m of targetMatches) {
        if (!map.has(m.id)) {
          map.set(m.id, buildReminderFromMatch(m, 30));
        }
      }
      return Array.from(map.values());
    })();

    setAllMatchNotificationsEnabled(true);
    saveAllMatchNotificationsFlag(true);
    setMatchReminders(nextReminders);
    saveMatchReminders(nextReminders);
    showToast(t('toastAllNotifEnabled'));

    const targetIds = targetMatches.map((m) => m.id);
    void subscribeToAllMatchesPush(targetIds)
      .then((pushResult) => {
        if (allNotifOpSeqRef.current !== opSeq) return;
        if (pushResult.permission === 'denied' && !pushResult.permissionGranted) {
          setAllMatchNotificationsEnabled(false);
          saveAllMatchNotificationsFlag(false);
          setMatchReminders(previousReminders);
          saveMatchReminders(previousReminders);
          showToast(t('toastNotifDenied'));
        }
      })
      .catch(() => {
        // Keep optimistic local reminders active if OneSignal SDK is unreachable
      });
  }, [
    allMatchNotificationsEnabled,
    buildReminderFromMatch,
    matchReminders,
    showToast,
    supabaseMatches,
    t,
    trackableMatches,
  ]);

  const handleToggleMatchReminder = useCallback(
    (match: KtffMatchItem, minutesBefore = 30) => {
      if (isReminderDisabledLeague(match.leagueSlug, match.leagueName)) {
        return;
      }

      // Haptic tactile feedback on supported mobile devices
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
          navigator.vibrate(25);
        } catch {
          // Ignore vibration errors on restricted devices
        }
      }

      const opSeq = (reminderOpSeqRef.current[match.id] || 0) + 1;
      reminderOpSeqRef.current[match.id] = opSeq;

      const exists = matchReminders.some((r) => r.matchId === match.id);
      const manualMatchIds = matchReminders
        .filter((r) => !r.finishedNotified && (!r.source || r.source === 'manual'))
        .map((r) => r.matchId);
      if (exists) {
        // Optimistic instant turn-off
        setMatchReminders((prev) => {
          const next = prev.filter((r) => r.matchId !== match.id);
          saveMatchReminders(next);
          return next;
        });
        if (allMatchNotificationsEnabled) {
          setAllMatchNotificationsEnabled(false);
          saveAllMatchNotificationsFlag(false);
        }
        showToast(t('toastMatchNotifDisabled'));
        void unsubscribeFromMatchPush(
          match.id,
          manualMatchIds.filter((id) => id !== match.id)
        );
        return;
      }

      // Optimistic instant turn-on (0ms UI feedback before OneSignal resolves)
      const nextReminder = buildReminderFromMatch(match, minutesBefore);

      setMatchReminders((prev) => {
        if (prev.some((r) => r.matchId === match.id)) return prev;
        const next = [...prev, nextReminder];
        saveMatchReminders(next);
        return next;
      });
      showToast(t('toastMatchNotifEnabled'));

      // Run notification permission + OneSignal tag sync asynchronously in background;
      // only roll back if browser notification permission is explicitly denied.
      void subscribeToMatchPush(match.id, manualMatchIds)
        .then((pushResult) => {
          if (reminderOpSeqRef.current[match.id] !== opSeq) return;
          if (pushResult.permission === 'denied' && !pushResult.permissionGranted) {
            setMatchReminders((prev) => {
              const next = prev.filter((r) => r.matchId !== match.id);
              saveMatchReminders(next);
              return next;
            });
            showToast(t('toastNotifDenied'));
          }
        })
        .catch(() => {
          // Keep optimistic local reminder active if push SDK is unreachable
        });
    },
    [allMatchNotificationsEnabled, buildReminderFromMatch, matchReminders, showToast, t]
  );

  const handleRemoveMatchReminder = useCallback(
    (matchId: string) => {
      const remainingManualIds = matchReminders
        .filter(
          (r) =>
            r.matchId !== matchId &&
            !r.finishedNotified &&
            (!r.source || r.source === 'manual')
        )
        .map((r) => r.matchId);
      setMatchReminders((prev) => {
        const next = prev.filter((r) => r.matchId !== matchId);
        saveMatchReminders(next);
        return next;
      });
      if (allMatchNotificationsEnabled) {
        setAllMatchNotificationsEnabled(false);
        saveAllMatchNotificationsFlag(false);
      }
      void unsubscribeFromMatchPush(matchId, remainingManualIds);
      showToast(t('toastReminderRemoved'));
    },
    [allMatchNotificationsEnabled, matchReminders, showToast, t]
  );

  const handleClearAllMatchReminders = useCallback(() => {
    const ids = Array.from(
      new Set([...matchReminders.map((r) => r.matchId), ...supabaseMatches.map((m) => m.id)])
    );
    setAllMatchNotificationsEnabled(false);
    saveAllMatchNotificationsFlag(false);
    setMatchReminders([]);
    saveMatchReminders([]);
    void unsubscribeFromAllMatchesPush(ids, []);
    showToast(t('toastRemindersCleared'));
  }, [matchReminders, showToast, supabaseMatches, t]);

  // Check active match reminders every 8 seconds and whenever live matches update
  useEffect(() => {
    if (matchReminders.length === 0) return;
    if (!ktffLive || !supabaseMatchesLoaded || !hasFreshServerMatches) return;

    const checkReminders = () => {
      if (resumeSyncPendingRef.current) return;
      const now = Date.now();
      const activeAndUpcomingMatches: KtffMatchItem[] = [
        ...(ktffLive?.liveMatches || []),
        ...(ktffLive?.todayMatches || []),
      ];
      const allKnownMatches: KtffMatchItem[] = [
        ...activeAndUpcomingMatches,
        ...(ktffLive?.recentResults || []),
      ];

      if (allKnownMatches.length === 0) return;

      // On the very first fresh server load after cold app open, silently reconcile reminder
      // snapshots with current live state so old/background events do not flood the UI.
      const isInitialHydration = !hasHydratedLiveSnapshotRef.current;
      if (isInitialHydration) {
        hasHydratedLiveSnapshotRef.current = true;
      }

      let changed = false;
      const nextReminders: MatchReminder[] = [];

      for (const rem of matchReminders) {
        if (isReminderDisabledLeague(rem.leagueSlug, rem.leagueName)) {
          changed = true;
          continue;
        }

        const matchedItem =
          allKnownMatches.find((m) => m.id === rem.matchId) ||
          allKnownMatches.find(
            (m) =>
              (!rem.leagueSlug || !m.leagueSlug || m.leagueSlug === rem.leagueSlug) &&
              (!rem.leagueName || !m.leagueName || m.leagueName === rem.leagueName) &&
              m.homeTeam.toLowerCase() === rem.homeTeam.toLowerCase() &&
              m.awayTeam.toLowerCase() === rem.awayTeam.toLowerCase()
          );

        if (matchedItem && isReminderDisabledLeague(matchedItem.leagueSlug, matchedItem.leagueName)) {
          changed = true;
          continue;
        }

        const normCup = (v?: string) =>
          (v || '')
            .replace(/İ/g, 'i')
            .replace(/I/g, 'i')
            .toLowerCase()
            .replace(/ı/g, 'i')
            .replace(/ğ/g, 'g')
            .replace(/ü/g, 'u')
            .replace(/ş/g, 's')
            .replace(/ö/g, 'o')
            .replace(/ç/g, 'c')
            .trim();

        const isNowHalfTime = Boolean(matchedItem?.isHalfTime);
        const isNowLive = Boolean(matchedItem?.isLive);
        const isNowPlayed = Boolean(matchedItem?.isPlayed && !matchedItem?.isLive && !isNowHalfTime);
        const currentScore = matchedItem?.scoreText || rem.lastScore;
        const stNorm = normCup(matchedItem?.status);
        const minNorm = normCup(matchedItem?.minute);
        const combinedCup = `${stNorm} ${minNorm}`.trim();
        const minDigitsMatch = String(matchedItem?.minute || matchedItem?.status || '').match(
          /^(\d{1,3})/
        );
        const explicitClockMin = minDigitsMatch ? Number.parseInt(minDigitsMatch[1], 10) : 0;

        const isNowETHT =
          isNowHalfTime &&
          (stNorm.includes('uzatma') ||
            minNorm.includes('uzatma') ||
            stNorm === 'uzt iy' ||
            minNorm === 'uzt iy');
        const isNowRegularHT = isNowHalfTime && !isNowETHT;
        const isNowPenaltyLive =
          isNowLive &&
          !isNowPlayed &&
          (combinedCup.includes('penalt') ||
            (matchedItem?.events || []).some((ev) => isShootoutEvent(ev)));
        const isNowET2HLive =
          isNowLive &&
          !isNowHalfTime &&
          !isNowPlayed &&
          !isNowPenaltyLive &&
          (explicitClockMin >= 106 || combinedCup.includes('uzatma 2'));
        const isNowETLive =
          isNowLive &&
          !isNowPlayed &&
          (isNowETHT ||
            isNowET2HLive ||
            isNowPenaltyLive ||
            explicitClockMin >= 91 ||
            Boolean(matchedItem?.regularScoreText) ||
            combinedCup.includes('uzatma') ||
            combinedCup.includes('uzt') ||
            combinedCup.includes('extra_time') ||
            stNorm === 'et');

        const parsedMatchKickoff = matchedItem?.kickoffIso
          ? Date.parse(matchedItem.kickoffIso)
          : Number.NaN;
        const kickoffAt = Number.isFinite(parsedMatchKickoff)
          ? parsedMatchKickoff
          : rem.kickoffAt || parseTurkishMatchDateTime(rem.dateLabel, rem.time);

        let nextRem: MatchReminder = {
          ...rem,
          leagueName: matchedItem?.leagueName || rem.leagueName,
          leagueSlug: matchedItem?.leagueSlug || rem.leagueSlug,
          kickoffAt,
          time: !isUnknownMatchTime(matchedItem?.time)
            ? matchedItem!.time
            : isUnknownMatchTime(rem.time)
              ? '--:--'
              : rem.time,
          homeLogo: matchedItem?.homeLogo || rem.homeLogo,
          awayLogo: matchedItem?.awayLogo || rem.awayLogo,
        };

        if (
          nextRem.kickoffAt !== rem.kickoffAt ||
          nextRem.time !== rem.time ||
          nextRem.leagueName !== rem.leagueName ||
          nextRem.leagueSlug !== rem.leagueSlug
        ) {
          changed = true;
        }

        const triggerAt = kickoffAt
          ? kickoffAt - rem.notifyBeforeMinutes * 60_000
          : undefined;

        if (rem.finishedNotified) {
          changed = true;
          continue;
        }
        if (
          typeof kickoffAt === 'number' &&
          now > kickoffAt + 240 * 60_000 &&
          !isNowLive &&
          !isNowHalfTime
        ) {
          changed = true;
          continue;
        }

        // Initial cold-open hydration: align reminder state silently without flooding old alerts
        if (isInitialHydration && matchedItem) {
          if (isNowPlayed) {
            markMatchAlertKeyFired(`${rem.matchId}:fulltime`);
            changed = true;
            continue;
          }
          const syncedRem: MatchReminder = {
            ...nextRem,
            notified: isNowLive ? true : nextRem.notified,
            kickoffNotified: isNowLive ? true : nextRem.kickoffNotified,
            halfTimeNotified: isNowRegularHT || isNowETLive ? true : nextRem.halfTimeNotified,
            secondHalfNotified:
              isNowETLive ||
              (nextRem.halfTimeNotified &&
                isPlausibleSecondHalfMatch(matchedItem, kickoffAt, now))
                ? true
                : nextRem.secondHalfNotified,
            extraTimeNotified: isNowETLive ? true : nextRem.extraTimeNotified,
            extraTimeHtNotified:
              isNowETHT || isNowET2HLive || isNowPenaltyLive
                ? true
                : nextRem.extraTimeHtNotified,
            extraTime2hNotified:
              isNowET2HLive || isNowPenaltyLive ? true : nextRem.extraTime2hNotified,
            penaltiesNotified: isNowPenaltyLive ? true : nextRem.penaltiesNotified,
            lastScore:
              currentScore && currentScore !== 'vs' ? currentScore : nextRem.lastScore,
          };
          if (isNowLive) markMatchAlertKeyFired(`${rem.matchId}:kickoff`);
          if (isNowRegularHT || isNowETLive) markMatchAlertKeyFired(`${rem.matchId}:halftime`);
          if (syncedRem.secondHalfNotified) markMatchAlertKeyFired(`${rem.matchId}:secondhalf`);
          if (syncedRem.extraTimeNotified) markMatchAlertKeyFired(`${rem.matchId}:extratime`);
          if (syncedRem.extraTimeHtNotified) markMatchAlertKeyFired(`${rem.matchId}:extratimeht`);
          if (syncedRem.extraTime2hNotified) markMatchAlertKeyFired(`${rem.matchId}:extratime2h`);
          if (syncedRem.penaltiesNotified) markMatchAlertKeyFired(`${rem.matchId}:penalties`);
          if (isNowLive && currentScore && currentScore !== 'vs') {
            markMatchAlertKeyFired(buildMatchAlertEventKey(rem.matchId, 'goal', currentScore));
          }
          if (
            syncedRem.notified !== rem.notified ||
            syncedRem.kickoffNotified !== rem.kickoffNotified ||
            syncedRem.halfTimeNotified !== rem.halfTimeNotified ||
            syncedRem.secondHalfNotified !== rem.secondHalfNotified ||
            syncedRem.extraTimeNotified !== rem.extraTimeNotified ||
            syncedRem.extraTimeHtNotified !== rem.extraTimeHtNotified ||
            syncedRem.extraTime2hNotified !== rem.extraTime2hNotified ||
            syncedRem.penaltiesNotified !== rem.penaltiesNotified ||
            syncedRem.lastScore !== rem.lastScore ||
            syncedRem.kickoffAt !== rem.kickoffAt
          ) {
            changed = true;
          }
          nextReminders.push(syncedRem);
          continue;
        }

        const buildCupFullTimeCopy = () => {
          const league = rem.leagueName || 'Canlı Skor';
          const score = currentScore || '';
          const hNum = Number.parseInt(matchedItem?.homeScore || '', 10);
          const aNum = Number.parseInt(matchedItem?.awayScore || '', 10);
          const penText = matchedItem?.penaltyScoreText;
          const penMatch =
            penText?.match(/(\d+)\s*[-:]\s*(\d+)/) ||
            matchedItem?.status?.match(/pen\.\s*(\d+)\s*[-:]\s*(\d+)/i);
          const isPenFinish = Boolean(penMatch) || stNorm.includes('pen.') || stNorm.includes('penalt');
          const isEtFinish =
            !isPenFinish &&
            (Boolean(matchedItem?.regularScoreText) ||
              stNorm.includes('uzatma') ||
              stNorm.includes('uzt') ||
              stNorm === 'aet');

          let winnerName = '';
          if (penMatch) {
            const ph = Number.parseInt(penMatch[1], 10);
            const pa = Number.parseInt(penMatch[2], 10);
            if (ph > pa) winnerName = rem.homeTeam;
            else if (pa > ph) winnerName = rem.awayTeam;
          }
          if (!winnerName && !Number.isNaN(hNum) && !Number.isNaN(aNum)) {
            if (hNum > aNum) winnerName = rem.homeTeam;
            else if (aNum > hNum) winnerName = rem.awayTeam;
          }

          const isFinal = isFinalMatch(
            matchedItem?.leagueSlug,
            matchedItem?.leagueName || league,
            matchedItem?.matchUrl,
            matchedItem?.status
          );
          const outcomeLabel = isFinal ? 'Şampiyon' : 'Tur Atlayan';

          if (isPenFinish) {
            const penDisplay = penMatch ? `${penMatch[1]} - ${penMatch[2]}` : penText || '';
            const detailLine = [
              penDisplay ? `Pen: ${penDisplay}` : 'Penaltılarla Bitti',
              winnerName ? `${outcomeLabel}: ${winnerName}` : '',
            ]
              .filter(Boolean)
              .join(' · ');
            return {
              title: `🥅 PEN · Penaltılarla Bitti (${league})`,
              body: `${rem.homeTeam} ${score} ${rem.awayTeam}\n${detailLine}`,
            };
          }

          if (isEtFinish) {
            const regPart = matchedItem?.regularScoreText
              ? ` (90': ${matchedItem.regularScoreText})`
              : '';
            const detailLine = winnerName
              ? `${outcomeLabel}: ${winnerName}${regPart}`
              : `Uzatma Sonucu${regPart}`;
            return {
              title: `⏱️ UZT · Uzatma Sonucu (${league})`,
              body: `${rem.homeTeam} ${score} ${rem.awayTeam}\n${detailLine}`,
            };
          }

          const htLabel = matchedItem?.halfTimeScore ? `İY: ${matchedItem.halfTimeScore}` : 'Maç Sonucu';
          return {
            title: `⏱️ Maç Sonucu (${league})`,
            body:
              isFinal && winnerName
                ? `${rem.homeTeam} ${score} ${rem.awayTeam}\nŞampiyon: ${winnerName}`
                : `${rem.homeTeam} ${score} ${rem.awayTeam}\n${htLabel}`,
          };
        };

        const isPlausibleClientFullTime =
          Boolean(matchedItem) &&
          isNowPlayed &&
          !isNowLive &&
          !isNowHalfTime &&
          (typeof kickoffAt !== 'number' ||
            now - kickoffAt >= 98 * 60_000 ||
            /sonucu|uzatma|uzt\.|pen\.|penalt/i.test(matchedItem?.status || ''));

        if (
          matchedItem &&
          activeAndUpcomingMatches.length > 0 &&
          !activeAndUpcomingMatches.some(
            (m) =>
              m.id === rem.matchId ||
              ((!rem.leagueSlug || !m.leagueSlug || m.leagueSlug === rem.leagueSlug) &&
                (!rem.leagueName || !m.leagueName || m.leagueName === rem.leagueName) &&
                m.homeTeam.toLowerCase() === rem.homeTeam.toLowerCase() &&
                m.awayTeam.toLowerCase() === rem.awayTeam.toLowerCase())
          ) &&
          !isNowLive &&
          isPlausibleClientFullTime
        ) {
          if (rem.kickoffNotified && !rem.finishedNotified) {
            const ftCopy = buildCupFullTimeCopy();
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'fulltime',
                title: ftCopy.title,
                body: ftCopy.body,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore,
                leagueName: rem.leagueName,
              },
              'fulltime',
              `${rem.matchId}:fulltime`
            );
          }
          changed = true;
          continue;
        }

        const isPreMatchDue =
          !rem.notified &&
          !rem.kickoffNotified &&
          !isNowLive &&
          !isNowPlayed &&
          typeof triggerAt === 'number' &&
          now >= triggerAt &&
          (typeof kickoffAt === 'number' ? now < kickoffAt - 60_000 : now < triggerAt + 5 * 60_000);

        if (isPreMatchDue) {
          changed = true;
          const timeLabel = !isUnknownMatchTime(nextRem.time) ? ` (${nextRem.time})` : '';
          const minsLeft =
            typeof kickoffAt === 'number'
              ? Math.max(1, Math.round((kickoffAt - now) / 60_000))
              : nextRem.notifyBeforeMinutes;
          const isThirtyMinAlert = nextRem.notifyBeforeMinutes >= 25;
          const alertTitle = isThirtyMinAlert
            ? `⏰ ${rem.homeTeam} - ${rem.awayTeam}`
            : '⏰ Maç Başlamak Üzere!';
          const alertBody = isThirtyMinAlert
            ? minsLeft >= 25
              ? `Maç 30 dakikaya başlayacak${timeLabel}\n${rem.leagueName || 'Canlı Skor'}`
              : `Maç ${minsLeft} dakikaya başlayacak${timeLabel}\n${rem.leagueName || 'Canlı Skor'}`
            : `${rem.homeTeam} - ${rem.awayTeam}${timeLabel}\n${rem.leagueName || 'Canlı Skor'}`;
          pushMatchAlert(
            {
              matchId: rem.matchId,
              type: 'reminder',
              title: alertTitle,
              body: alertBody,
              homeTeam: rem.homeTeam,
              awayTeam: rem.awayTeam,
              homeLogo: nextRem.homeLogo,
              awayLogo: nextRem.awayLogo,
              scoreText: !isUnknownMatchTime(nextRem.time) ? nextRem.time : 'yakında',
              leagueName: rem.leagueName,
            },
            'reminder',
            `${rem.matchId}:reminder`
          );
          nextRem = { ...nextRem, notified: true };
        }

        // Trigger Kickoff ONLY when the match is actually LIVE in real KTFF data
        if (!rem.kickoffNotified && isNowLive) {
          changed = true;
          const liveScore = currentScore && currentScore !== 'vs' ? currentScore : '0 - 0';
          pushMatchAlert(
            {
              matchId: rem.matchId,
              type: 'kickoff',
              title: `🔴 Maç Başladı (${rem.leagueName || 'Canlı Skor'})`,
              body: `${rem.homeTeam} - ${rem.awayTeam}\nKarşılaşma başladı`,
              homeTeam: rem.homeTeam,
              awayTeam: rem.awayTeam,
              homeLogo: nextRem.homeLogo,
              awayLogo: nextRem.awayLogo,
              scoreText: liveScore,
              leagueName: rem.leagueName,
            },
            'kickoff',
            `${rem.matchId}:kickoff`
          );
          nextRem = {
            ...nextRem,
            notified: true,
            kickoffNotified: true,
            halfTimeNotified: isNowRegularHT || isNowETLive ? true : nextRem.halfTimeNotified,
            secondHalfNotified: isNowETLive ? true : nextRem.secondHalfNotified,
            extraTimeNotified: isNowETLive ? true : nextRem.extraTimeNotified,
            extraTimeHtNotified: isNowETHT || isNowET2HLive || isNowPenaltyLive ? true : nextRem.extraTimeHtNotified,
            extraTime2hNotified: isNowET2HLive || isNowPenaltyLive ? true : nextRem.extraTime2hNotified,
            penaltiesNotified: isNowPenaltyLive ? true : nextRem.penaltiesNotified,
            lastScore: liveScore,
          };
        } else if (isPlausibleClientFullTime) {
          if (!rem.finishedNotified && rem.kickoffNotified) {
            const ftCopy = buildCupFullTimeCopy();
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'fulltime',
                title: ftCopy.title,
                body: ftCopy.body,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore,
                leagueName: rem.leagueName,
              },
              'fulltime',
              `${rem.matchId}:fulltime`
            );
          }
          changed = true;
          continue;
        } else if (rem.kickoffNotified && isNowLive) {
          const parseScorePair = (raw?: string): [number, number] | null => {
            const m = String(raw || '').match(/^\s*(\d{1,2})\s*[-–:]\s*(\d{1,2})\s*$/);
            if (!m) return null;
            return [Number.parseInt(m[1], 10), Number.parseInt(m[2], 10)];
          };
          const prevPair = parseScorePair(rem.lastScore);
          const nextPair = parseScorePair(currentScore);
          const isValidGoalIncrease =
            nextPair !== null &&
            nextPair[0] + nextPair[1] > 0 &&
            prevPair !== null &&
            (nextPair[0] > prevPair[0] || nextPair[1] > prevPair[1]);

          if (nextPair && !prevPair) {
            changed = true;
            nextRem = { ...nextRem, lastScore: `${nextPair[0]} - ${nextPair[1]}` };
          } else if (
            !isNowPenaltyLive &&
            isValidGoalIncrease
          ) {
            const normalizedCurrentScore = `${nextPair[0]} - ${nextPair[1]}`;
            changed = true;
            const matchGoals = (matchedItem?.events || []).filter(
              (ev) => ev.type === 'goal' && !isShootoutEvent(ev)
            );
            const parseGoalMin = (m?: string) => {
              const hit = String(m || '').match(/(\d+)(?:\+(\d+))?/);
              if (!hit) return -1;
              return Number.parseInt(hit[1], 10) * 100 + (hit[2] ? Number.parseInt(hit[2], 10) : 0);
            };
            const expectedGoalsTotal = nextPair[0] + nextPair[1];
            const compactNextScore = `${nextPair[0]}-${nextPair[1]}`;
            const liveClockMatch = String(matchedItem?.minute || '').match(/(\d+)/);
            const liveClockMin = liveClockMatch ? Number.parseInt(liveClockMatch[1], 10) : -1;
            const exactSnapGoal = matchGoals.find(
              (g) => String(g.scoreSnapshot || '').replace(/\s+/g, '') === compactNextScore
            );
            const freshMatchGoals = matchGoals.filter((g) => {
              const snap = String(g.scoreSnapshot || '').replace(/\s+/g, '');
              if (snap) return snap === compactNextScore;
              const gMinRaw = parseGoalMin(g.minute);
              const gMin = gMinRaw >= 0 ? Math.floor(gMinRaw / 100) : -1;
              if (liveClockMin >= 20 && gMin > 0 && liveClockMin - gMin > 15) return false;
              return true;
            });
            const latestGoal =
              exactSnapGoal ||
              (matchGoals.length >= expectedGoalsTotal && freshMatchGoals.length > 0
                ? [...freshMatchGoals].sort((a, b) => parseGoalMin(b.minute) - parseGoalMin(a.minute))[0]
                : undefined);
            const latestTag = /kendi\s*kalesi|\(k\.?k\.?\)|\bkk\b/i.test(latestGoal?.detail || '')
              ? ' (KK)'
              : /penalt|\(p\)/i.test(latestGoal?.detail || '')
                ? ' (P)'
                : '';
            const scorerLine = latestGoal?.player
              ? `${latestGoal.minute ? `${latestGoal.minute} ` : ''}${latestGoal.player}${latestTag} · Canlı`
              : matchedItem?.minute
                ? `${matchedItem.minute} · Canlı`
                : 'Canlı';
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'goal',
                title: `⚽ GOL! (${rem.leagueName || 'Canlı Skor'})`,
                body: `${rem.homeTeam} ${normalizedCurrentScore} ${rem.awayTeam}\n${scorerLine}`,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: normalizedCurrentScore,
                leagueName: rem.leagueName,
              },
              'goal',
              buildMatchAlertEventKey(rem.matchId, 'goal', normalizedCurrentScore)
            );
            nextRem = { ...nextRem, lastScore: normalizedCurrentScore };
          } else if (nextPair && prevPair && (nextPair[0] !== prevPair[0] || nextPair[1] !== prevPair[1])) {
            changed = true;
            nextRem = { ...nextRem, lastScore: `${nextPair[0]} - ${nextPair[1]}` };
          }

          if (isNowRegularHT && !rem.halfTimeNotified && !isNowETLive && !rem.extraTimeNotified) {
            changed = true;
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'halftime',
                title: `⏱️ İlk Yarı Sona Erdi (${rem.leagueName || 'Canlı Skor'})`,
                body: `${rem.homeTeam} ${currentScore || ''} ${rem.awayTeam}\nDevre Arası`,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore || 'İY',
                leagueName: rem.leagueName,
              },
              'halftime',
              `${rem.matchId}:halftime`
            );
            nextRem = { ...nextRem, halfTimeNotified: true };
          }

          if (
            rem.halfTimeNotified &&
            !rem.secondHalfNotified &&
            !isNowETLive &&
            !rem.extraTimeNotified &&
            isPlausibleSecondHalfMatch(matchedItem, kickoffAt, now)
          ) {
            changed = true;
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'secondhalf',
                title: `🔴 2. Yarı Başladı (${rem.leagueName || 'Canlı Skor'})`,
                body: `${rem.homeTeam} ${currentScore || ''} ${rem.awayTeam}\nİkinci yarı başladı`,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore || 'CANLI',
                leagueName: rem.leagueName,
              },
              'secondhalf',
              `${rem.matchId}:secondhalf`
            );
            nextRem = { ...nextRem, secondHalfNotified: true };
          }

          if (isNowETLive && !isNowPenaltyLive && !rem.extraTimeNotified) {
            changed = true;
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'extratime',
                title: `⏱️ UZT · Uzatmalara Gidildi (${rem.leagueName || 'Canlı Skor'})`,
                body: `${rem.homeTeam} ${currentScore || ''} ${rem.awayTeam}\nNormal süre berabere · Uzatmalar başlıyor`,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore || 'UZT',
                leagueName: rem.leagueName,
              },
              'extratime',
              `${rem.matchId}:extratime`
            );
            nextRem = {
              ...nextRem,
              halfTimeNotified: true,
              secondHalfNotified: true,
              extraTimeNotified: true,
            };
          }

          if ((nextRem.extraTimeNotified || rem.extraTimeNotified) && isNowETHT && !rem.extraTimeHtNotified) {
            changed = true;
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'extratimeht',
                title: `⏱️ UZT İY · Uzatma Devre Arası (${rem.leagueName || 'Canlı Skor'})`,
                body: `${rem.homeTeam} ${currentScore || ''} ${rem.awayTeam}\nUzatma ilk devresi sona erdi`,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore || 'UZT İY',
                leagueName: rem.leagueName,
              },
              'extratimeht',
              `${rem.matchId}:extratimeht`
            );
            nextRem = { ...nextRem, extraTimeHtNotified: true };
          }

          if (
            (nextRem.extraTimeHtNotified || nextRem.extraTimeNotified || rem.extraTimeNotified) &&
            isNowET2HLive &&
            !rem.extraTime2hNotified
          ) {
            changed = true;
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'extratime2h',
                title: `🔴 UZT · Uzatma 2. Devre (${rem.leagueName || 'Canlı Skor'})`,
                body: `${rem.homeTeam} ${currentScore || ''} ${rem.awayTeam}\nUzatma ikinci devresi başladı`,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore || 'UZT',
                leagueName: rem.leagueName,
              },
              'extratime2h',
              `${rem.matchId}:extratime2h`
            );
            nextRem = { ...nextRem, extraTime2hNotified: true };
          }

          if (isNowPenaltyLive && !rem.penaltiesNotified) {
            changed = true;
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'penalties',
                title: `🥅 PEN · Penaltılara Gidildi (${rem.leagueName || 'Canlı Skor'})`,
                body: `${rem.homeTeam} ${currentScore || ''} ${rem.awayTeam}\nSeri penaltı atışları başladı`,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore || 'PEN',
                leagueName: rem.leagueName,
              },
              'penalties',
              `${rem.matchId}:penalties`
            );
            nextRem = {
              ...nextRem,
              halfTimeNotified: true,
              secondHalfNotified: true,
              extraTimeNotified: true,
              penaltiesNotified: true,
            };
          }
        }

        nextReminders.push(nextRem);
      }

      if (changed) {
        setMatchReminders(nextReminders);
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 8_000);
    return () => window.clearInterval(timer);
  }, [matchReminders, ktffLive, supabaseMatchesLoaded, hasFreshServerMatches, pushMatchAlert]);

  const publishedAlbums = useMemo(
    () => cmsAlbums.filter((a) => a.status !== 'draft'),
    [cmsAlbums]
  );
  const publishedNews = useMemo(
    () => cmsNews.filter((n) => n.status !== 'draft'),
    [cmsNews]
  );

  // Live Supabase CMS (albums & news) background revalidation + SWR cache sync
  const refreshSupabaseCms = useCallback(async (showSpinner = false, includeDrafts?: boolean) => {
    if (isSupabaseQuotaCoolingDown()) {
      setCmsLoading(false);
      return;
    }
    if (showSpinner) setCmsLoading(true);
    try {
      const shouldIncludeDrafts =
        typeof includeDrafts === 'boolean'
          ? includeDrafts
          : Boolean(getAdminSession());

      const [albumsRes, newsRes, adsRes] = await Promise.allSettled([
        fetchAlbumsFromSupabase({ includeDrafts: shouldIncludeDrafts }),
        fetchNewsFromSupabase({ includeDrafts: shouldIncludeDrafts }),
        fetchAdSlotsFromSupabase(),
      ]);

      if (albumsRes.status === 'fulfilled') {
        const fetchedAlbums = albumsRes.value;
        const publicAlbumsOnly = fetchedAlbums.filter((a) => a.status !== 'draft');
        setCmsAlbums(fetchedAlbums);
        writeCachedAlbums(publicAlbumsOnly);
        writeCachedSummaryStats({
          albumCount: publicAlbumsOnly.length,
          photoCount: publicAlbumsOnly.reduce((sum, alb) => sum + (alb.photoCount || 0), 0),
        });
        setPhotosByAlbum({});
      } else if (isSupabaseQuotaError(albumsRes.reason)) {
        reportSupabaseQuotaExceeded('albums');
      } else {
        console.warn('[Supabase CMS] Albümler yenilenemedi:', albumsRes.reason);
      }

      if (newsRes.status === 'fulfilled') {
        const fetchedNews = newsRes.value;
        const publicNewsOnly = fetchedNews.filter((n) => n.status !== 'draft');
        setCmsNews(fetchedNews);
        writeCachedNews(publicNewsOnly);
        writeCachedSummaryStats({
          newsCount: publicNewsOnly.length,
        });
      } else if (isSupabaseQuotaError(newsRes.reason)) {
        reportSupabaseQuotaExceeded('news');
      } else {
        console.warn('[Supabase CMS] Haberler yenilenemedi:', newsRes.reason);
      }

      if (adsRes.status === 'fulfilled' && adsRes.value) {
        setLiveAdSlots(adsRes.value);
        writeCachedAdSlots(adsRes.value);
      }
    } catch (err) {
      if (isSupabaseQuotaError(err)) {
        reportSupabaseQuotaExceeded('cms');
      } else {
        console.warn('[Supabase CMS] Veri yükleme uyarısı:', err);
      }
    } finally {
      setCmsLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSupabaseCms(false);
  }, [refreshSupabaseCms]);

  useEffect(() => {
    if (activeView === 'studio' && adminSession) {
      void refreshSupabaseCms(false, true);
    }
  }, [activeView, adminSession, refreshSupabaseCms]);

  // Quietly warm up top hero/news covers after first paint so carousel switches and scrolls feel instant
  // (Watermark 6250x6250 logo is loaded lazily on demand only for non-prewatermarked seed assets)
  useEffect(() => {
    const urlsToWarm = [
      ...publishedAlbums.slice(0, 4).map((a) => pickBestSourceForWidth(a.coverUrl, 1100)),
      ...publishedNews.slice(0, 4).map((n) => pickBestSourceForWidth(n.coverUrl, 1200)),
    ].filter((u): u is string => Boolean(u && !u.startsWith('data:')));

    const warmAssets = () => {
      for (const src of urlsToWarm.slice(0, 6)) {
        const img = new Image();
        img.decoding = 'async';
        img.fetchPriority = 'low';
        img.src = src;
      }
    };

    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const idleId = win.requestIdleCallback(warmAssets, { timeout: 1400 });
      return () => win.cancelIdleCallback?.(idleId);
    }
    const timer = window.setTimeout(warmAssets, 450);
    return () => window.clearTimeout(timer);
  }, [publishedAlbums, publishedNews]);

  // Initialize native W3C Web Push shortly after first paint so iOS PWA
  // PushSubscription & Supabase push_subscriptions stay synced
  useEffect(() => {
    const timer = window.setTimeout(() => {
      void initWebPush().then((ready) => {
        if (ready) {
          const savedAll = loadAllMatchNotificationsFlag();
          const savedManualIds = loadMatchReminders()
            .filter((r) => !r.finishedNotified && (!r.source || r.source === 'manual'))
            .map((r) => r.matchId);
          const savedFav = loadFavoriteTeam();
          void syncWebPushIfSubscribed(savedAll, savedManualIds, savedFav);
        }
      });
    }, 250);
    return () => window.clearTimeout(timer);
  }, []);

  // Keep native Web Push subscription continuously synchronized when reminders/favorites/language change
  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const manualIds = matchReminders
      .filter((r) => !r.finishedNotified && (!r.source || r.source === 'manual'))
      .map((r) => r.matchId);
    const timer = window.setTimeout(() => {
      void syncWebPushIfSubscribed(allMatchNotificationsEnabled, manualIds, favoriteTeam);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [allMatchNotificationsEnabled, favoriteTeam, matchReminders, lang]);

  const fetchKtffExtraTables = useCallback(async () => {
    try {
      const [leaguesList, standingsMap, topScorersMap] = await Promise.all([
        fetchLeaguesFromSupabase(),
        fetchStandingsFromSupabase(),
        fetchTopScorersFromSupabase(),
      ]);
      if (leaguesList.length > 0) {
        setSupabaseLeagues(leaguesList);
        writeCachedLeagues(leaguesList);
      }
      if (Object.keys(standingsMap).length > 0) {
        setSupabaseStandings(standingsMap);
        writeCachedStandings(standingsMap);
      }
      if (Object.keys(topScorersMap).length > 0) {
        setSupabaseTopScorers(topScorersMap);
        writeCachedTopScorers(topScorersMap);
      }
    } catch {
      // Extra tables degrade gracefully before migration
    }
  }, []);

  const syncServerNotificationLogs = useCallback(async (trackedIds?: string[]) => {
    const logs = await fetchRecentNotificationLogsFromSupabase(trackedIds);
    if (logs.length === 0) return;

    const matchStatusUpdates = new Map<
      string,
      {
        reminder?: boolean;
        kickoff?: boolean;
        halftime?: boolean;
        secondhalf?: boolean;
        extratime?: boolean;
        extratimeht?: boolean;
        extratime2h?: boolean;
        penalties?: boolean;
        fulltime?: boolean;
      }
    >();
    const firedBatchKeys: string[] = [];
    for (const log of logs) {
      if (log.eventKey) firedBatchKeys.push(log.eventKey);
      const entry = matchStatusUpdates.get(log.matchId) || {};
      if (log.eventType === 'reminder') entry.reminder = true;
      if (log.eventType === 'kickoff') entry.kickoff = true;
      if (log.eventType === 'halftime') entry.halftime = true;
      if (log.eventType === 'secondhalf') entry.secondhalf = true;
      if (log.eventType === 'extratime') entry.extratime = true;
      if (log.eventType === 'extratimeht') entry.extratimeht = true;
      if (log.eventType === 'extratime2h') entry.extratime2h = true;
      if (log.eventType === 'penalties') entry.penalties = true;
      if (log.eventType === 'fulltime') entry.fulltime = true;
      matchStatusUpdates.set(log.matchId, entry);
    }
    markMatchAlertKeysFired(firedBatchKeys);

    setMatchReminders((prev) => {
      let updated = false;
      const next = prev.map((rem) => {
        const flags = matchStatusUpdates.get(rem.matchId);
        if (!flags) return rem;
        const nextNotified = rem.notified || Boolean(flags.reminder) || Boolean(flags.kickoff);
        const nextKickoff = rem.kickoffNotified || Boolean(flags.kickoff);
        const nextHT = rem.halfTimeNotified || Boolean(flags.halftime);
        const next2H = rem.secondHalfNotified || Boolean(flags.secondhalf);
        const nextET = rem.extraTimeNotified || Boolean(flags.extratime);
        const nextETHT = rem.extraTimeHtNotified || Boolean(flags.extratimeht);
        const nextET2H = rem.extraTime2hNotified || Boolean(flags.extratime2h);
        const nextPens = rem.penaltiesNotified || Boolean(flags.penalties);
        const nextFT = rem.finishedNotified || Boolean(flags.fulltime);
        if (
          nextNotified !== rem.notified ||
          nextKickoff !== rem.kickoffNotified ||
          nextHT !== rem.halfTimeNotified ||
          next2H !== rem.secondHalfNotified ||
          nextET !== rem.extraTimeNotified ||
          nextETHT !== rem.extraTimeHtNotified ||
          nextET2H !== rem.extraTime2hNotified ||
          nextPens !== rem.penaltiesNotified ||
          nextFT !== rem.finishedNotified
        ) {
          updated = true;
          return {
            ...rem,
            notified: nextNotified,
            kickoffNotified: nextKickoff,
            halfTimeNotified: nextHT,
            secondHalfNotified: next2H,
            extraTimeNotified: nextET,
            extraTimeHtNotified: nextETHT,
            extraTime2hNotified: nextET2H,
            penaltiesNotified: nextPens,
            finishedNotified: nextFT,
          };
        }
        return rem;
      });
      return updated ? next : prev;
    });
  }, []);

  const fetchKtffLive = useCallback(async () => {
    const hasCached = (readCachedMatches()?.length || 0) > 0 || supabaseMatchesRef.current.length > 0;
    if (isSupabaseQuotaCoolingDown()) {
      resumeSyncPendingRef.current = false;
      setKtffLiveLoading(false);
      if (!hasCached) {
        setKtffLiveError(getSupabaseQuotaErrorMessage());
      }
      return;
    }
    if (!hasCached) setKtffLiveLoading(true);
    try {
      const trackedIds = loadMatchReminders().map((r) => r.matchId);
      const [rows] = await Promise.all([
        fetchMatchesFromSupabase(),
        fetchKtffExtraTables(),
        syncFiredKeysFromServiceWorkerCache(),
        trackedIds.length > 0 ? syncServerNotificationLogs(trackedIds) : Promise.resolve(),
      ]);
      lastLivePollAtRef.current = Date.now();
      resumeSyncPendingRef.current = false;
      setSupabaseMatches(rows);
      setSupabaseMatchesLoaded(true);
      setHasFreshServerMatches(true);
      setKtffLiveError('');
      writeCachedMatches(rows);
      writeCachedSummaryStats({
        liveMatchesCount: rows.filter((m) => m.isLive).length,
      });
    } catch (err) {
      resumeSyncPendingRef.current = false;
      if (isSupabaseQuotaError(err)) {
        reportSupabaseQuotaExceeded('matches');
      }
      if (!hasCached) {
        setKtffLiveError(
          isSupabaseQuotaError(err)
            ? getSupabaseQuotaErrorMessage()
            : err instanceof Error
              ? err.message
              : 'Supabase canlı maç verileri yüklenemedi.'
        );
      }
    } finally {
      setKtffLiveLoading(false);
    }
  }, [fetchKtffExtraTables, syncServerNotificationLogs]);

  // Lightweight live-only poll: fetches only active-window matches (~10-40 slim rows) when season cache exists
  const pollLiveMatchesLightweight = useCallback(async () => {
    if (livePollInFlightRef.current) return;
    if (isSupabaseQuotaCoolingDown()) {
      resumeSyncPendingRef.current = false;
      return;
    }
    livePollInFlightRef.current = true;
    try {
      const hasSeasonPool = supabaseMatchesRef.current.length > 0;
      const trackedIds = loadMatchReminders().map((r) => r.matchId);
      const [rows] = await Promise.all([
        hasSeasonPool ? fetchActiveWindowMatchesFromSupabase() : fetchMatchesFromSupabase(),
        syncFiredKeysFromServiceWorkerCache(),
        trackedIds.length > 0 ? syncServerNotificationLogs(trackedIds) : Promise.resolve(),
      ]);
      lastLivePollAtRef.current = Date.now();
      resumeSyncPendingRef.current = false;
      if (hasSeasonPool) {
        setSupabaseMatches((prev) => {
          const merged = mergeMatchesById(prev, rows);
          writeCachedMatches(merged);
          writeCachedSummaryStats({
            liveMatchesCount: merged.filter((m) => m.isLive).length,
          });
          return merged;
        });
      } else {
        setSupabaseMatches(rows);
        writeCachedMatches(rows);
        writeCachedSummaryStats({
          liveMatchesCount: rows.filter((m) => m.isLive).length,
        });
      }
      setSupabaseMatchesLoaded(true);
      setHasFreshServerMatches(true);
      setKtffLiveError('');
    } catch (err) {
      resumeSyncPendingRef.current = false;
      if (isSupabaseQuotaError(err)) {
        reportSupabaseQuotaExceeded('matches');
      }
      // Non-blocking background poll error; Realtime or next cycle retries
    } finally {
      livePollInFlightRef.current = false;
    }
  }, [syncServerNotificationLogs]);

  useEffect(() => {
    let initialFetchTimer: number | null = null;
    const rafId = window.requestAnimationFrame(() => {
      initialFetchTimer = window.setTimeout(() => {
        void fetchKtffLive();
      }, 0);
    });

    let realtimeQueue: Parameters<typeof applyRealtimeMatchBatch>[1] = [];
    let realtimeFlushTimer: number | null = null;

    const flushRealtimeQueue = () => {
      realtimeFlushTimer = null;
      if (realtimeQueue.length === 0) return;
      const batch = realtimeQueue;
      realtimeQueue = [];
      lastLivePollAtRef.current = Date.now();
      setSupabaseMatches((prev) => {
        const next = applyRealtimeMatchBatch(prev, batch);
        if (next !== prev) {
          writeCachedMatches(next);
        }
        return next;
      });
      setSupabaseMatchesLoaded(true);
      setKtffLiveError('');
    };

    const unsubscribeMatches = subscribeToMatchesRealtime((payload) => {
      realtimeQueue.push(payload);
      if (realtimeFlushTimer === null) {
        realtimeFlushTimer = window.setTimeout(flushRealtimeQueue, 320);
      }
    });

    const unsubscribeExtras = subscribeToKtffExtraTablesRealtime(() => {
      void fetchKtffExtraTables();
    });

    const unsubscribeNotifLogs = subscribeToNotificationLogsRealtime((log) => {
      markMatchAlertKeyFired(log.eventKey);
    });

    const handleSwMessage = (event: MessageEvent) => {
      const data = event.data as {
        eventKey?: string;
        firedKeys?: string[];
        type?: string;
        matchId?: string;
        phase?: string;
        scoreText?: string;
      } | null;
      if (!data) return;
      if (data.type === 'PUSH_STATE_SYNCED' && data.eventKey) {
        markMatchAlertKeyFired(data.eventKey);
        if (data.matchId && data.phase) {
          setMatchReminders((prev) => {
            let changed = false;
            const next = prev.map((rem) => {
              if (rem.matchId !== data.matchId) return rem;
              const nextNotified =
                rem.notified || data.phase === 'reminder' || data.phase === 'kickoff';
              const nextKickoff = rem.kickoffNotified || data.phase === 'kickoff';
              const nextHT = rem.halfTimeNotified || data.phase === 'halftime';
              const next2H = rem.secondHalfNotified || data.phase === 'secondhalf';
              const nextET = rem.extraTimeNotified || data.phase === 'extratime';
              const nextETHT = rem.extraTimeHtNotified || data.phase === 'extratimeht';
              const nextET2H = rem.extraTime2hNotified || data.phase === 'extratime2h';
              const nextPens = rem.penaltiesNotified || data.phase === 'penalties';
              const nextFT = rem.finishedNotified || data.phase === 'fulltime';
              const nextScore =
                data.phase === 'goal' && data.scoreText ? data.scoreText : rem.lastScore;
              if (
                nextNotified !== rem.notified ||
                nextKickoff !== rem.kickoffNotified ||
                nextHT !== rem.halfTimeNotified ||
                next2H !== rem.secondHalfNotified ||
                nextET !== rem.extraTimeNotified ||
                nextETHT !== rem.extraTimeHtNotified ||
                nextET2H !== rem.extraTime2hNotified ||
                nextPens !== rem.penaltiesNotified ||
                nextFT !== rem.finishedNotified ||
                nextScore !== rem.lastScore
              ) {
                changed = true;
                return {
                  ...rem,
                  notified: nextNotified,
                  kickoffNotified: nextKickoff,
                  halfTimeNotified: nextHT,
                  secondHalfNotified: next2H,
                  extraTimeNotified: nextET,
                  extraTimeHtNotified: nextETHT,
                  extraTime2hNotified: nextET2H,
                  penaltiesNotified: nextPens,
                  finishedNotified: nextFT,
                  lastScore: nextScore,
                };
              }
              return rem;
            });
            return changed ? next : prev;
          });
        }
      } else if (data.type === 'SW_MATCH_STATE_UPDATED' && Array.isArray(data.firedKeys)) {
        markMatchAlertKeysFired(data.firedKeys);
      }
    };
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      if (initialFetchTimer !== null) {
        window.clearTimeout(initialFetchTimer);
      }
      if (realtimeFlushTimer !== null) {
        window.clearTimeout(realtimeFlushTimer);
      }
      unsubscribeMatches();
      unsubscribeExtras();
      unsubscribeNotifLogs();
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, [fetchKtffLive, fetchKtffExtraTables]);

  // Server-load-optimized live polling: 15s during live matches or imminent kickoffs (<= 15m), 5m idle; paused on hidden tabs
  const hasActiveOrImminentMatch = useMemo(() => {
    const now = Date.now();
    return supabaseMatches.some((m) => {
      if (m.isLive) return true;
      if (m.isPlayed || !m.kickoffIso) return false;
      const kickoffMs = Date.parse(m.kickoffIso);
      return Number.isFinite(kickoffMs) && kickoffMs - now <= 15 * 60_000 && kickoffMs - now >= -15 * 60_000;
    });
  }, [supabaseMatches]);

  useEffect(() => {
    const intervalMs = hasActiveOrImminentMatch ? 15_000 : 300_000;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      void pollLiveMatchesLightweight();
    }, intervalMs);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAtRef.current = Date.now();
        return;
      }
      if (document.visibilityState === 'visible') {
        const hiddenMs = hiddenAtRef.current !== null ? Date.now() - hiddenAtRef.current : 0;
        hiddenAtRef.current = null;
        // 4s debounce on tab/app return so rapid switching never hammers Supabase
        if (hiddenMs >= 4_000 || Date.now() - lastLivePollAtRef.current >= 4_000) {
          resumeSyncPendingRef.current = true;
          void pollLiveMatchesLightweight();
        } else {
          void syncFiredKeysFromServiceWorkerCache();
        }
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted || Date.now() - lastLivePollAtRef.current >= 4_000) {
        resumeSyncPendingRef.current = true;
        void pollLiveMatchesLightweight();
      } else {
        void syncFiredKeysFromServiceWorkerCache();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pageshow', onPageShow);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [hasActiveOrImminentMatch, pollLiveMatchesLightweight]);

  // Keep open match modal synchronized with live Supabase updates
  const activeSelectedKtffMatch = useMemo(() => {
    if (!selectedKtffMatch) return null;
    return supabaseMatches.find((m) => m.id === selectedKtffMatch.id) || selectedKtffMatch;
  }, [selectedKtffMatch, supabaseMatches]);

  const syncRouteFromUrl = useCallback((albumsList: Album[]) => {
    const path = window.location.pathname.replace(/\/+$/, '');
    const params = new URLSearchParams(window.location.search);
    const slug = params.get('album');
    const newsSlug = params.get('haber');
    const page = params.get('sayfa');

    if (path === '/admin' || params.get('admin') === '1') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      setActiveView('studio');
      return;
    }

    if (slug) {
      const isAdmin = Boolean(adminSession);
      const pool = isAdmin ? albumsList : albumsList.filter((a) => a.status !== 'draft');
      const matched = pool.find((a) => a.slug === slug || a.id === slug);
      if (matched) {
        setSelectedAlbumId(matched.id);
        setSelectedNewsSlug(null);
        setActiveView('albums');
        return;
      }
    }

    if (page === 'albumler') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      setActiveView('albums');
    } else if (newsSlug) {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(newsSlug);
      setActiveView('news');
    } else if (page === 'ligler') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      setActiveView('ktff');
    } else if (page === 'haberler') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      setActiveView('news');
    } else if (page === 'kunye' || path === '/kunye') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      setActiveView('kunye');
    } else {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      setActiveView('storefront');
    }
  }, [adminSession]);

  useEffect(() => {
    const handlePopState = () => {
      syncRouteFromUrl(cmsAlbums);
      scrollPageToTopInstant();
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [cmsAlbums, syncRouteFromUrl]);

  useEffect(() => {
    syncRouteFromUrl(cmsAlbums);
  }, [cmsAlbums, syncRouteFromUrl]);

  const selectedAlbum = useMemo(() => {
    const pool = adminSession ? cmsAlbums : publishedAlbums;
    return pool.find((a) => a.id === selectedAlbumId) || null;
  }, [adminSession, cmsAlbums, publishedAlbums, selectedAlbumId]);

  const previewNewsArticle = useMemo(() => {
    if (!selectedNewsSlug || !adminSession) return null;
    return cmsNews.find((n) => n.slug === selectedNewsSlug && n.status === 'draft') || null;
  }, [adminSession, cmsNews, selectedNewsSlug]);

  // Track deduplicated visitor views for published albums (visible only in AdminPanel)
  useEffect(() => {
    if (!selectedAlbum || selectedAlbum.status === 'draft') return;
    let cancelled = false;
    void recordAlbumViewInSupabase(selectedAlbum.id).then((counted) => {
      if (!counted || cancelled) return;
      setCmsAlbums((prev) =>
        prev.map((a) =>
          a.id === selectedAlbum.id ? { ...a, viewCount: (a.viewCount ?? 0) + 1 } : a
        )
      );
    });
    return () => {
      cancelled = true;
    };
  }, [selectedAlbum?.id, selectedAlbum?.status]);

  // Track deduplicated visitor views for published news articles (visible only in AdminPanel)
  useEffect(() => {
    if (activeView !== 'news' || !selectedNewsSlug) return;
    const activeArticle = publishedNews.find((n) => n.slug === selectedNewsSlug);
    if (!activeArticle || activeArticle.status === 'draft') return;
    let cancelled = false;
    void recordNewsViewInSupabase(activeArticle.id).then((counted) => {
      if (!counted || cancelled) return;
      setCmsNews((prev) =>
        prev.map((n) =>
          n.id === activeArticle.id ? { ...n, viewCount: (n.viewCount ?? 0) + 1 } : n
        )
      );
    });
    return () => {
      cancelled = true;
    };
  }, [activeView, selectedNewsSlug, publishedNews]);

  // Dynamic Page Title, Meta Description & Social Share Metadata per active view
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const defaultTitle = 'CEGA AJANS — KKTC Futbol Canlı Skorları ve Maç Fotoğrafları';
    const defaultDesc =
      "KKTC spor haberlerinden canlı skorlara, maç sonuçlarından güncel puan durumlarına kadar her şey CeGa Ajans'ta. Liglere özel maç fotoğraf albümleriyle heyecanı yakalayın.";
    const defaultImage = 'https://cegaajansphoto.com/assets/og-cegaajans-1200x630.jpg';
    const defaultUrl = 'https://cegaajansphoto.com/';

    let pageTitle = defaultTitle;
    let ogTitle = defaultTitle;
    let pageDesc = defaultDesc;
    let pageImage = defaultImage;
    let pageUrl = defaultUrl;

    if (activeView === 'studio') {
      pageTitle = 'Yönetim Paneli — CEGA AJANS';
      ogTitle = pageTitle;
    } else if (activeView === 'kunye') {
      pageTitle = 'Künye — CEGA AJANS';
      ogTitle = pageTitle;
      pageDesc =
        'CegaAjans Photography resmi künye bilgileri: Sahibi Cemil Garip, Genel Yayın Yönetmeni Tandoğan Garip, Balıkesir / Lefkoşa.';
      pageUrl = 'https://cegaajansphoto.com/?sayfa=kunye';
    } else if (activeView === 'news') {
      if (selectedNewsSlug) {
        const article =
          publishedNews.find((n) => n.slug === selectedNewsSlug) || previewNewsArticle;
        if (article) {
          pageTitle = `${article.title} — CEGA AJANS`;
          ogTitle = article.title;
          pageDesc = (article.summary || article.content || defaultDesc).slice(0, 158).trim();
          if (article.coverUrl) pageImage = article.coverUrl;
          pageUrl = `https://cegaajansphoto.com/?haber=${encodeURIComponent(article.slug)}`;
        } else {
          pageTitle = 'Spor Haberleri — CEGA AJANS';
          ogTitle = pageTitle;
          pageUrl = 'https://cegaajansphoto.com/?sayfa=haberler';
        }
      } else {
        pageTitle = 'Spor Haberleri — CEGA AJANS';
        ogTitle = pageTitle;
        pageDesc =
          'KKTC futbol liglerinden güncel maç raporları, kulüp gelişmeleri ve CegaAjans spor haberleri.';
        pageUrl = 'https://cegaajansphoto.com/?sayfa=haberler';
      }
    } else if (activeView === 'ktff') {
      const leagueObj =
        supabaseLeagues.find((l) => l.slug === ktffLeagueSlug) ||
        KTFF_LEAGUES.find((l) => l.slug === ktffLeagueSlug);
      const leagueTitle = leagueObj?.name || 'Kıbrıs Ligleri';
      pageTitle = `${leagueTitle} Puan Durumu & Fikstür — CEGA AJANS`;
      ogTitle = pageTitle;
      pageDesc = `${leagueTitle} güncel puan durumu, haftalık fikstür, canlı maç skorları ve gol krallığı tablosu.`;
      pageUrl = 'https://cegaajansphoto.com/?sayfa=ligler';
    } else if (selectedAlbum) {
      pageTitle = `${selectedAlbum.title} — CEGA AJANS`;
      ogTitle = selectedAlbum.title;
      pageDesc = (
        selectedAlbum.description ||
        `${selectedAlbum.title} maç fotoğraf albümü · ${selectedAlbum.shootDate || ''} ${selectedAlbum.location || ''}`
      )
        .slice(0, 158)
        .trim();
      if (selectedAlbum.coverUrl) pageImage = selectedAlbum.coverUrl;
      pageUrl = `https://cegaajansphoto.com/?album=${encodeURIComponent(selectedAlbum.slug)}`;
    } else if (activeView === 'albums') {
      pageTitle = 'Maç Fotoğraf Albümleri — CEGA AJANS';
      ogTitle = pageTitle;
      pageDesc =
        'KKTC futbol sahalarından çekilmiş yüksek çözünürlüklü maç fotoğraf albümleri ve arşiv.';
      pageUrl = 'https://cegaajansphoto.com/?sayfa=albumler';
    }

    document.title = pageTitle;

    const setMetaContent = (selector: string, content: string) => {
      const el = document.querySelector<HTMLMetaElement>(selector);
      if (el) el.content = content;
    };
    const canonicalEl = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (canonicalEl) canonicalEl.href = pageUrl;

    setMetaContent('meta[name="description"]', pageDesc);
    setMetaContent('meta[property="og:url"]', pageUrl);
    setMetaContent('meta[property="og:title"]', ogTitle);
    setMetaContent('meta[property="og:description"]', pageDesc);
    setMetaContent('meta[property="og:image"]', pageImage);
    setMetaContent('meta[property="og:image:secure_url"]', pageImage);
    setMetaContent('meta[name="twitter:title"]', ogTitle);
    setMetaContent('meta[name="twitter:description"]', pageDesc);
    setMetaContent('meta[name="twitter:image"]', pageImage);
  }, [
    activeView,
    selectedAlbum,
    selectedNewsSlug,
    publishedNews,
    previewNewsArticle,
    ktffLeagueSlug,
    supabaseLeagues,
  ]);

  // Lazy-load photos from Supabase when an album is opened
  useEffect(() => {
    if (!selectedAlbumId) return;
    if (photosByAlbum[selectedAlbumId]) return;

    let cancelled = false;
    setLoadingAlbumPhotos(true);
    fetchPhotosByAlbumFromSupabase(selectedAlbumId, selectedAlbum?.pricePerPhoto || 100)
      .then((fetched) => {
        if (!cancelled) {
          setPhotosByAlbum((prev) => ({ ...prev, [selectedAlbumId]: fetched }));
        }
      })
      .catch((err) => {
        if (isSupabaseQuotaError(err)) {
          reportSupabaseQuotaExceeded('photos');
          if (!cancelled) showToast(getSupabaseQuotaErrorMessage());
        } else {
          console.warn('[Supabase photos] Albüm fotoğrafları yüklenemedi:', err);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingAlbumPhotos(false);
      });

    return () => {
      cancelled = true;
    };
  }, [selectedAlbumId, selectedAlbum?.pricePerPhoto, photosByAlbum]);

  const selectedAlbumPhotos = useMemo(
    () => (selectedAlbumId ? photosByAlbum[selectedAlbumId] || [] : []),
    [photosByAlbum, selectedAlbumId]
  );

  const allLoadedPhotos = useMemo(
    () => Object.values(photosByAlbum).flat(),
    [photosByAlbum]
  );

  const totalSupabasePhotoCount = useMemo(
    () => publishedAlbums.reduce((sum, alb) => sum + (alb.photoCount || 0), 0),
    [publishedAlbums]
  );

  const adminSecretClickRef = useRef<{ count: number; timer: number | null }>({
    count: 0,
    timer: null,
  });

  const handleOpenAdminPanel = () => {
    setSelectedAlbumId(null);
    setSelectedNewsSlug(null);
    setActiveView('studio');
    window.history.pushState({ view: 'studio' }, '', '/admin');
    scrollPageToTopInstant();
  };

  const handleSecretAdminClick = () => {
    const tracker = adminSecretClickRef.current;
    tracker.count += 1;
    if (tracker.timer !== null) {
      window.clearTimeout(tracker.timer);
    }
    if (tracker.count >= 5) {
      tracker.count = 0;
      tracker.timer = null;
      handleOpenAdminPanel();
      return;
    }
    tracker.timer = window.setTimeout(() => {
      adminSecretClickRef.current.count = 0;
      adminSecretClickRef.current.timer = null;
    }, 2400);
  };

  const handleOpenKunyePage = () => {
    setSelectedAlbumId(null);
    setSelectedNewsSlug(null);
    setActiveView('kunye');
    window.history.pushState({ view: 'kunye' }, '', '/?sayfa=kunye');
    scrollPageToTopInstant();
  };

  const handleNavigateView = useCallback((view: ActiveSection, anchor?: string) => {
    if (view === 'storefront' && anchor && anchor !== 'top') {
      skipNextAutoScrollTopRef.current = true;
    }
    setActiveView(view);
    if (view === 'studio') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'studio' }, '', '/admin');
      scrollPageToTopInstant();
      return;
    }
    if (view === 'storefront') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'storefront' }, '', '/');
      if (anchor && anchor !== 'top') {
        setTimeout(() => {
          document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
        }, 50);
      } else {
        scrollPageToTopInstant();
      }
    } else if (view === 'albums') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'albums' }, '', '/?sayfa=albumler');
      scrollPageToTopInstant();
    } else if (view === 'ktff') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'ktff' }, '', '/?sayfa=ligler');
      scrollPageToTopInstant();
    } else if (view === 'news') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'news' }, '', '/?sayfa=haberler');
      scrollPageToTopInstant();
    } else if (view === 'kunye') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'kunye' }, '', '/?sayfa=kunye');
      scrollPageToTopInstant();
    } else {
      scrollPageToTopInstant();
    }
  }, []);

  const handleOpenKtffPage = useCallback(
    (leagueSlug?: string, tab: CenterHubTab = 'standings', searchQuery = '') => {
      if (typeof leagueSlug === 'string' && leagueSlug.trim()) {
        setKtffLeagueSlug(leagueSlug.trim());
      }
      setKtffInitialTab(tab);
      setKtffInitialSearchQuery(searchQuery);
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      setActiveView('ktff');
      window.history.pushState({ view: 'ktff' }, '', '/?sayfa=ligler');
      scrollPageToTopInstant();
    },
    []
  );

  const handleOpenNewsArticle = useCallback((article: NewsArticle | null) => {
    setSelectedAlbumId(null);
    setActiveView('news');
    if (article) {
      setSelectedNewsSlug(article.slug);
      window.history.pushState({ view: 'news', slug: article.slug }, '', `/?haber=${encodeURIComponent(article.slug)}`);
    } else {
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'news' }, '', '/?sayfa=haberler');
    }
    scrollPageToTopInstant();
  }, []);

  const handleSelectAlbum = useCallback((album: Album) => {
    setSelectedAlbumId(album.id);
    setSelectedNewsSlug(null);
    setActiveView('albums');
    window.history.pushState(
      { view: 'albums', albumSlug: album.slug },
      '',
      `/?album=${encodeURIComponent(album.slug)}`
    );
    scrollPageToTopInstant();
  }, []);

  const handleBackToAlbums = useCallback(() => {
    setSelectedAlbumId(null);
    setActiveView('albums');
    window.history.pushState({ view: 'albums' }, '', '/?sayfa=albumler');
    scrollPageToTopInstant();
  }, []);

  const formatCartPhotoTitle = (photo: PhotoItem): string => {
    if (photo.code) {
      return `Fotoğraf ${photo.code.startsWith('#') ? photo.code : `#${photo.code}`}`;
    }
    if (photo.photoNumber) {
      return `Fotoğraf #${photo.photoNumber}`;
    }
    return 'Fotoğraf';
  };

  const cmsAlbumsRef = useRef<Album[]>(cmsAlbums);
  cmsAlbumsRef.current = cmsAlbums;

  const handleAddPhotoToCart = useCallback(
    (photo: PhotoItem, licenseType: LicenseType) => {
      const album = cmsAlbumsRef.current.find((a) => a.id === photo.albumId);
      const price = licenseType === 'commercial' ? photo.commercialPrice : photo.price;
      const label =
        licenseType === 'commercial' ? 'Ticari Baskı & Reklam Lisansı' : 'Web & Sosyal Medya Lisansı';
      const displayTitle = formatCartPhotoTitle(photo);

      setCartItems((prev) => {
        const filtered = prev.filter((i) => !(i.type === 'photo' && i.photoId === photo.id));
        return [
          ...filtered,
          {
            id: `cart-ph-${photo.id}`,
            type: 'photo',
            photoId: photo.id,
            albumId: photo.albumId,
            albumTitle: album?.title,
            league: album?.category,
            matchDate: album?.shootDate,
            photoLabel: displayTitle,
            title: `${displayTitle}${album?.title ? ` · ${album.title}` : ''}`,
            subtitle: `${photo.filename || ''} · ${label}`,
            thumbnailUrl: photo.thumbnailUrl || photo.previewUrl,
            licenseType,
            price,
          },
        ];
      });
      showToast(
        `"${displayTitle}"${album?.category ? ` (${album.category})` : ''} sepete eklendi.`
      );
    },
    [showToast]
  );

  const handleAddManyPhotosToCart = useCallback(
    (photos: PhotoItem[], licenseType: LicenseType) => {
      setCartItems((prev) => {
        const next = [...prev];
        for (const photo of photos) {
          const album = cmsAlbumsRef.current.find((a) => a.id === photo.albumId);
          const idx = next.findIndex((i) => i.type === 'photo' && i.photoId === photo.id);
          const displayTitle = formatCartPhotoTitle(photo);
          const item: CartItem = {
            id: `cart-ph-${photo.id}`,
            type: 'photo',
            photoId: photo.id,
            albumId: photo.albumId,
            albumTitle: album?.title,
            league: album?.category,
            matchDate: album?.shootDate,
            photoLabel: displayTitle,
            title: `${displayTitle}${album?.title ? ` · ${album.title}` : ''}`,
            subtitle: `${photo.filename || ''} · Web & Sosyal Medya Lisansı`,
            thumbnailUrl: photo.thumbnailUrl || photo.previewUrl,
            licenseType,
            price: photo.price,
          };
          if (idx >= 0) {
            next[idx] = item;
          } else {
            next.push(item);
          }
        }
        return next;
      });
      showToast(`${photos.length} kare sepetinize eklendi.`);
    },
    [showToast]
  );

  const handleAddAlbumBundleToCart = useCallback(
    (album: Album) => {
      const albumPhotos = photosByAlbum[album.id] || [];
      const totalCount = album.photoCount || albumPhotos.length;
      const thumb = album.coverUrl || albumPhotos[0]?.thumbnailUrl || albumPhotos[0]?.previewUrl || '';
      setCartItems((prev) => {
        const filtered = prev.filter((i) => i.albumId !== album.id);
        return [
          ...filtered,
          {
            id: `cart-alb-${album.id}`,
            type: 'album',
            albumId: album.id,
            albumTitle: album.title,
            league: album.category,
            matchDate: album.shootDate,
            title: `${album.title} (Tüm Albüm Paketi)`,
            subtitle: `${totalCount} adet filigransız orijinal kare`,
            thumbnailUrl: thumb,
            licenseType: 'album_bundle',
            price: album.bundlePrice,
          },
        ];
      });
      setCartOpen(true);
    },
    [photosByAlbum]
  );

  const handleTrackAlbumShare = useCallback((albumId: string) => {
    const shareCount = incrementAlbumShareLocal(albumId);
    setCmsAlbums((prev) => prev.map((a) => (a.id === albumId ? { ...a, shareCount } : a)));
    setState((prev) => ({
      ...prev,
      albums: prev.albums.map((a) => (a.id === albumId ? { ...a, shareCount } : a)),
    }));
  }, []);

  const handleTrackNewsShare = useCallback((articleId: string) => {
    const shareCount = incrementNewsShareLocal(articleId);
    setCmsNews((prev) => prev.map((n) => (n.id === articleId ? { ...n, shareCount } : n)));
    setState((prev) => ({
      ...prev,
      news: prev.news.map((n) => (n.id === articleId ? { ...n, shareCount } : n)),
    }));
  }, []);

  const handleSelectKtffMatch = useCallback((match: KtffMatchItem) => {
    setSelectedKtffMatch(match);
  }, []);
  const handleOpenCart = useCallback(() => setCartOpen(true), []);
  const handleOpenAlbumsView = useCallback(() => handleNavigateView('albums'), [handleNavigateView]);
  const handleOpenNewsView = useCallback(() => handleNavigateView('news'), [handleNavigateView]);
  const handleOpenHomeTop = useCallback(() => handleNavigateView('storefront', 'top'), [handleNavigateView]);
  const handleOpenShareAlbum = useCallback((album: Album) => setShareAlbum(album), []);
  const handleOpenShareNews = useCallback((article: NewsArticle) => setShareNewsArticle(article), []);
  const handleInspectPhoto = useCallback((photo: PhotoItem) => setLightboxPhoto(photo), []);

  const lightboxAlbum = lightboxPhoto
    ? cmsAlbums.find((a) => a.id === lightboxPhoto.albumId)
    : undefined;

  const lightboxPool = selectedAlbum
    ? selectedAlbumPhotos
    : lightboxPhoto
      ? [lightboxPhoto, ...allLoadedPhotos.filter((p) => p.id !== lightboxPhoto.id)]
      : allLoadedPhotos;

  return (
    <div className="relative min-h-screen w-full max-w-full flex flex-col bg-[var(--bg-page)] text-[var(--text-main)] overflow-x-clip select-none">
      <LiveScoreBar
        liveData={ktffLive}
        loading={ktffLiveLoading}
        reminders={matchReminders}
        allMatchNotificationsEnabled={allMatchNotificationsEnabled}
        onToggleAllMatchNotifications={handleToggleAllMatchNotifications}
        onToggleReminder={handleToggleMatchReminder}
        onRemoveReminder={handleRemoveMatchReminder}
        onClearAllReminders={handleClearAllMatchReminders}
        onTestNotification={handleTestMatchNotification}
        onRefresh={fetchKtffLive}
        onSelectMatch={handleSelectKtffMatch}
        onOpenKtffPage={handleOpenKtffPage}
      />

      <Navbar
        activeView={activeView}
        onNavigateView={handleNavigateView}
        cartCount={cartItems.length}
        onOpenCart={handleOpenCart}
        contactSettings={state.contactSettings}
        allMatchNotificationsEnabled={allMatchNotificationsEnabled}
        activeReminderCount={matchReminders.length}
        totalTrackableMatchesCount={trackableMatches.length}
        favoriteTeam={favoriteTeam}
        availableFavoriteTeams={availableFavoriteTeams}
        onSelectFavoriteTeam={handleSelectFavoriteTeam}
        onToggleAllMatchNotifications={handleToggleAllMatchNotifications}
        onOpenKtffLeague={handleOpenKtffPage}
        onOpenGlobalSearch={() => setGlobalSearchOpen(true)}
        onOpenTeamCompare={() => setTeamCompareOpen(true)}
      />

      <main className="relative z-10 flex-1 w-full min-w-0 overflow-x-clip">
        {activeView === 'studio' ? (
          <AdminPanel
            albums={cmsAlbums}
            news={cmsNews}
            adSlots={liveAdSlots}
            supabaseMatches={supabaseMatches}
            supabaseLeagues={supabaseLeagues}
            supabaseStandings={supabaseStandings}
            onRefreshCms={refreshSupabaseCms}
            onAdSlotsUpdated={(nextSlots) => {
              setLiveAdSlots(nextSlots);
              writeCachedAdSlots(nextSlots);
            }}
            onOpenAlbum={handleSelectAlbum}
            onOpenNews={handleOpenNewsArticle}
            onBackHome={handleOpenHomeTop}
            onNotify={showToast}
          />
        ) : activeView === 'ktff' ? (
          <KtffCenterPage
            initialLeagueSlug={ktffLeagueSlug}
            initialTab={ktffInitialTab}
            initialSearchQuery={ktffInitialSearchQuery}
            liveData={ktffLive}
            supabaseMatches={supabaseMatches}
            supabaseLeagues={supabaseLeagues}
            supabaseStandings={supabaseStandings}
            supabaseTopScorers={supabaseTopScorers}
            favoriteTeam={favoriteTeam}
            loading={ktffLiveLoading}
            error={ktffLiveError}
            onRefreshLive={fetchKtffLive}
            onSelectMatch={handleSelectKtffMatch}
            onSelectTeamStats={setSelectedTeamStats}
            onOpenTeamCompare={() => setTeamCompareOpen(true)}
            onBackHome={handleOpenHomeTop}
          />
        ) : activeView === 'news' ? (
          <NewsPage
            news={publishedNews}
            albums={publishedAlbums}
            loading={cmsLoading}
            selectedSlug={selectedNewsSlug}
            previewArticle={previewNewsArticle}
            onSelectArticle={handleOpenNewsArticle}
            onShareArticle={handleOpenShareNews}
            onOpenAlbum={handleSelectAlbum}
            onBackHome={handleOpenHomeTop}
          />
        ) : activeView === 'kunye' ? (
          <KunyePage onBackHome={handleOpenHomeTop} />
        ) : selectedAlbum ? (
          <AlbumDetailView
            album={selectedAlbum}
            photos={selectedAlbumPhotos}
            loadingPhotos={loadingAlbumPhotos}
            allAlbums={publishedAlbums}
            onBack={handleBackToAlbums}
            onGoHome={handleOpenHomeTop}
            onSelectOtherAlbum={handleSelectAlbum}
            onInspectPhoto={handleInspectPhoto}
            onAddPhotoToCart={handleAddPhotoToCart}
            onAddManyPhotosToCart={handleAddManyPhotosToCart}
            onAddAlbumBundleToCart={handleAddAlbumBundleToCart}
            onShareAlbum={handleOpenShareAlbum}
          />
        ) : activeView === 'albums' ? (
          <AlbumShowcase
            albums={publishedAlbums}
            photos={allLoadedPhotos}
            loading={cmsLoading}
            isDedicatedPage
            onGoHome={handleOpenHomeTop}
            onSelectAlbum={handleSelectAlbum}
            onShareAlbum={handleOpenShareAlbum}
            onInspectPhoto={handleInspectPhoto}
            onAddPhotoToCart={handleAddPhotoToCart}
          />
        ) : (
          (() => {
            const hasAdCreative = (slot?: { imageUrl?: string }) => Boolean(slot?.imageUrl?.trim());
            const heroTopAd = liveAdSlots.find((s) => s.id === 'ad-hero-top' && hasAdCreative(s));
            const heroBottomAd = liveAdSlots.find((s) => s.id === 'ad-hero-bottom' && hasAdCreative(s));
            const radyoFutbolAd = liveAdSlots.find((s) => s.id === 'ad-radyo-futbol' && hasAdCreative(s));
            const topLeaderboardAd = liveAdSlots.find((s) => s.id === 'ad-top-leaderboard' && hasAdCreative(s));
            const midRect1Ad = liveAdSlots.find((s) => s.id === 'ad-mid-rect-1' && hasAdCreative(s));
            const midRect2Ad = liveAdSlots.find((s) => s.id === 'ad-mid-rect-2' && hasAdCreative(s));
            const billboardAd = liveAdSlots.find((s) => s.id === 'ad-billboard' && hasAdCreative(s));
            const bottomLeaderboardAd = liveAdSlots.find((s) => s.id === 'ad-bottom-leaderboard' && hasAdCreative(s));

            return (
              <div className="flex flex-col gap-5 sm:gap-6 py-5 sm:py-6">
                {/* Sayfa Başı Üst Reklam Alanı (Menü Altı / Hero Üstü) */}
                {heroTopAd && (
                  <div className="site-container">
                    <AdBanner
                      slot={heroTopAd}
                      contactSettings={state.contactSettings}
                      matchRadyoSize
                      confirmBeforeRedirect
                    />
                  </div>
                )}

                {/* Büyük Ekran Görselli Albüm Vitrini */}
                <HeroSection
                  albums={publishedAlbums}
                  photos={allLoadedPhotos}
                  watermarkConfig={state.globalWatermark}
                  onExploreAlbums={handleOpenAlbumsView}
                  onSelectAlbum={handleSelectAlbum}
                />

                {/* Albümler ile Haberler Arası Reklam Alanı (EMEL Shipping & Radyo Futbol) */}
                {(heroBottomAd || radyoFutbolAd) && (
                  <div className="site-container flex flex-col gap-5 sm:gap-6">
                    {heroBottomAd && (
                      <AdBanner
                        slot={heroBottomAd}
                        contactSettings={state.contactSettings}
                        matchRadyoSize
                        confirmBeforeRedirect
                      />
                    )}
                    {radyoFutbolAd && (
                      <AdBanner
                        slot={radyoFutbolAd}
                        contactSettings={state.contactSettings}
                        matchRadyoSize
                        confirmBeforeRedirect
                      />
                    )}
                  </div>
                )}

                {/* Büyük Ekran Görselli Haber Vitrini */}
                <NewsHeroSection
                  news={publishedNews}
                  loading={cmsLoading}
                  onReadArticle={handleOpenNewsArticle}
                  onOpenAllNews={handleOpenNewsView}
                />

                {/* Ana Sayfa Canlı Skorlar ve Maç Sonuçları */}
                <HomeLiveScoresSection
                  liveData={ktffLive}
                  supabaseLeagues={supabaseLeagues}
                  supabaseStandings={supabaseStandings}
                  loading={ktffLiveLoading}
                  error={ktffLiveError}
                  reminderIds={reminderIds}
                  favoriteTeam={favoriteTeam}
                  availableFavoriteTeams={availableFavoriteTeams}
                  onSelectFavoriteTeam={handleSelectFavoriteTeam}
                  onToggleReminder={handleToggleMatchReminder}
                  onRefresh={fetchKtffLive}
                  onSelectMatch={handleSelectKtffMatch}
                  onSelectTeamStats={setSelectedTeamStats}
                  onOpenKtffPage={handleOpenKtffPage}
                  onOpenTeamCompare={() => setTeamCompareOpen(true)}
                />

                {/* Reklam Alanı 1: Standart 728 × 90 Üst Leaderboard */}
                {topLeaderboardAd && (
                  <div className="site-container">
                    <AdBanner
                      slot={topLeaderboardAd}
                      contactSettings={state.contactSettings}
                      confirmBeforeRedirect
                    />
                  </div>
                )}

                <AlbumShowcase
                  albums={publishedAlbums}
                  photos={allLoadedPhotos}
                  loading={cmsLoading}
                  onOpenAlbumsPage={handleOpenAlbumsView}
                  onSelectAlbum={handleSelectAlbum}
                  onShareAlbum={handleOpenShareAlbum}
                  onInspectPhoto={handleInspectPhoto}
                  onAddPhotoToCart={handleAddPhotoToCart}
                />

                {/* Ana Sayfa Paylaşılabilir Spor Haberleri */}
                <NewsSection
                  news={publishedNews}
                  loading={cmsLoading}
                  onReadArticle={handleOpenNewsArticle}
                  onShareArticle={handleOpenShareNews}
                  onOpenAllNews={handleOpenNewsView}
                />

                {/* Reklam Alanları 2, 3 & 4: Standart 300 × 250 Çift Dikdörtgen + 970 × 250 Billboard */}
                {(midRect1Ad || midRect2Ad || billboardAd) && (
                  <section
                    id="reklamlar"
                    className="perf-offscreen-section"
                  >
                    <div className="site-container space-y-5 sm:space-y-6">
                      {(midRect1Ad || midRect2Ad) && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5 sm:gap-6 max-w-2xl mx-auto justify-items-center">
                          {midRect1Ad && (
                            <AdBanner slot={midRect1Ad} contactSettings={state.contactSettings} />
                          )}
                          {midRect2Ad && (
                            <AdBanner slot={midRect2Ad} contactSettings={state.contactSettings} />
                          )}
                        </div>
                      )}

                      {billboardAd && (
                        <AdBanner slot={billboardAd} contactSettings={state.contactSettings} />
                      )}
                    </div>
                  </section>
                )}

                {/* Reklam Alanı 5: Standart 728 × 90 Alt Leaderboard */}
                {bottomLeaderboardAd && (
                  <div className="perf-offscreen-section">
                    <div className="site-container">
                      <AdBanner slot={bottomLeaderboardAd} contactSettings={state.contactSettings} />
                    </div>
                  </div>
                )}
              </div>
            );
          })()
        )}
      </main>

      {/* Clean Minimal Footer */}
      <footer className="relative z-10 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="site-container py-7 sm:py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-[var(--text-muted)]">
          <div
            onClick={handleSecretAdminClick}
            className="inline-flex items-center bg-transparent p-0 select-none"
          >
            <img
              src="/assets/cegaajans-logo-2026.webp"
              alt="CegaAjans Photography"
              width={512}
              height={172}
              loading="lazy"
              decoding="async"
              className="h-11 sm:h-12 w-auto object-contain"
            />
          </div>
          <div className="flex flex-wrap items-center gap-5 sm:gap-7 text-sm font-semibold text-[var(--text-main)]">
            <a
              href={`https://wa.me/${(state.contactSettings.whatsappPhone || '905338889018').replace(
                /[^0-9]/g,
                ''
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 whitespace-nowrap hover:text-[var(--accent-text)] transition-colors"
            >
              <WhatsAppLogo className="w-4 h-4 text-[var(--accent-text)]" />
              <span>WhatsApp</span>
            </a>
            <a
              href={`https://www.instagram.com/${encodeURIComponent(
                (state.contactSettings.instagramHandle || 'cegaajans')
                  .replace(/^https?:\/\/(www\.)?instagram\.com\//i, '')
                  .replace(/^@/, '')
                  .replace(/\/+$/, '')
              )}/`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 whitespace-nowrap hover:text-[var(--accent-text)] transition-colors"
            >
              <InstagramLogo className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Instagram</span>
            </a>
            <a
              href="https://www.facebook.com/cegaajans/?locale=tr_TR"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 whitespace-nowrap hover:text-[var(--accent-text)] transition-colors"
            >
              <FacebookLogo className="w-4 h-4 text-[var(--accent-text)]" />
              <span>Facebook</span>
            </a>
          </div>
        </div>

        <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-category-bar)] text-[var(--text-main)]">
          <div className="site-container py-4 sm:py-5 flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 text-[11px]">
            <div className="flex items-center justify-between gap-3 lg:contents">
              <p
                onClick={handleSecretAdminClick}
                className="text-[var(--text-main)] font-medium select-none leading-snug lg:shrink-0 lg:order-1"
              >
                © {new Date().getFullYear()} Cemil Garip &amp; Tandoğan Garip — Tüm Hakları Saklıdır.
              </p>

              <button
                type="button"
                onClick={handleOpenKunyePage}
                className="inline-flex items-center justify-center px-3.5 py-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-bold text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer lg:order-3"
              >
                Künye
              </button>
            </div>

            <div className="pt-3 border-t border-[var(--border-subtle)] lg:pt-0 lg:border-t-0 pr-12 lg:pr-0 flex items-start sm:items-center gap-2 text-[var(--text-muted)] leading-relaxed max-w-2xl lg:order-2">
              <ShieldCheck className="w-4 h-4 text-[var(--accent-text)] shrink-0 mt-0.5 sm:mt-0" />
              <p>
                Sitedeki tüm fotoğraf ve içerikler telif hakkı koruması altındadır; yapay zeka ile
                işlenemez, filigranları kaldırılamaz ve izinsiz kullanılamaz.
              </p>
            </div>
          </div>
        </div>
      </footer>

      {/* Modals & Drawers */}
      <LightboxModal
        photo={lightboxPhoto}
        album={lightboxAlbum}
        allPhotos={lightboxPool}
        onClose={() => setLightboxPhoto(null)}
        onNavigate={(next) => setLightboxPhoto(next)}
        onAddToCart={handleAddPhotoToCart}
      />

      <ShareAlbumModal
        album={shareAlbum}
        photoCount={
          shareAlbum ? shareAlbum.photoCount || (photosByAlbum[shareAlbum.id]?.length ?? 0) : 0
        }
        onClose={() => setShareAlbum(null)}
        onShared={handleTrackAlbumShare}
      />

      <ShareNewsModal
        article={shareNewsArticle}
        onClose={() => setShareNewsArticle(null)}
        onShared={handleTrackNewsShare}
      />

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        albums={cmsAlbums}
        contactSettings={state.contactSettings}
        onClose={() => setCartOpen(false)}
        onRemoveItem={(id) => setCartItems((prev) => prev.filter((i) => i.id !== id))}
        onClearCart={() => setCartItems([])}
      />

      <KtffMatchDetailModal
        match={activeSelectedKtffMatch}
        allMatches={supabaseMatches}
        standingsByLeague={supabaseStandings}
        hasReminder={activeSelectedKtffMatch ? reminderIds.has(activeSelectedKtffMatch.id) : false}
        onToggleReminder={handleToggleMatchReminder}
        onClose={() => setSelectedKtffMatch(null)}
        onOpenLeagueStandings={(slug) => handleOpenKtffPage(slug)}
        onSelectTeamStats={setSelectedTeamStats}
      />

      <GlobalSearchModal
        open={globalSearchOpen}
        allMatches={supabaseMatches}
        leagues={supabaseLeagues}
        standingsByLeague={supabaseStandings}
        albums={publishedAlbums}
        news={publishedNews}
        onClose={() => setGlobalSearchOpen(false)}
        onSelectMatch={handleSelectKtffMatch}
        onOpenLeagueStandings={(slug, tab, query) => handleOpenKtffPage(slug, tab, query)}
        onSelectAlbum={handleSelectAlbum}
        onSelectNews={handleOpenNewsArticle}
        onOpenTeamCompare={() => setTeamCompareOpen(true)}
      />

      <TeamCompareModal
        open={teamCompareOpen}
        teams={availableFavoriteTeams}
        allMatches={supabaseMatches}
        standingsByLeague={supabaseStandings}
        publishedAlbums={publishedAlbums}
        initialTeamA={teamCompareInitialTeam || favoriteTeam}
        onClose={() => {
          setTeamCompareOpen(false);
          setTeamCompareInitialTeam(null);
        }}
        onSelectMatch={handleSelectKtffMatch}
        onSelectAlbum={handleSelectAlbum}
      />

      <TeamSeasonStatsModal
        target={selectedTeamStats}
        allMatches={supabaseMatches}
        standingsByLeague={supabaseStandings}
        topScorersByLeague={supabaseTopScorers}
        leagues={supabaseLeagues}
        onClose={() => setSelectedTeamStats(null)}
        onSelectMatch={handleSelectKtffMatch}
        onCompareTeam={(name) => {
          setTeamCompareInitialTeam(name);
          setTeamCompareOpen(true);
        }}
      />

      {/* Persistent Multi-Channel Live Match Alert Banner Stack */}
      <MatchAlertStack
        alerts={matchAlerts}
        onDismiss={(alertId) =>
          setMatchAlerts((prev) => prev.filter((item) => item.id !== alertId))
        }
        onInspectMatch={(matchId) => {
          const allMatches = [
            ...(ktffLive?.liveMatches || []),
            ...(ktffLive?.todayMatches || []),
            ...(ktffLive?.recentResults || []),
          ];
          const found = allMatches.find((m) => m.id === matchId);
          if (found) {
            setSelectedKtffMatch(found);
          }
        }}
      />

      {/* Subtle Toast Feedback */}
      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 sm:bottom-auto sm:top-20 left-1/2 -translate-x-1/2 sm:left-auto sm:translate-x-0 sm:right-6 z-[60] max-w-[calc(100vw-2rem)] px-4 py-2.5 rounded-xl border border-zinc-300/80 dark:border-zinc-600/85 bg-zinc-950 dark:bg-[#1C1F2A] text-xs sm:text-sm font-semibold text-white pointer-events-none flex items-center gap-2"
        >
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              toastMsg.includes('açıldı')
                ? 'bg-emerald-400'
                : toastMsg.includes('reddedildi')
                  ? 'bg-amber-400'
                  : 'bg-rose-400'
            }`}
          />
          <span className="truncate">{toastMsg}</span>
        </div>
      )}

      {/* Mobile-only compact scroll-to-top button */}
      {showMobileScrollTop &&
        !lightboxPhoto &&
        !cartOpen &&
        !shareAlbum &&
        !shareNewsArticle &&
        !selectedKtffMatch &&
        !globalSearchOpen &&
        !teamCompareOpen &&
        !selectedTeamStats &&
        !screenshotShieldActive && (
          <button
            type="button"
            onClick={() => {
              const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
            }}
            aria-label="Yukarı çık"
            className="md:hidden fixed bottom-5 right-4 z-40 w-10 h-10 rounded-full bg-white dark:bg-[#1C1F2A] border border-zinc-300 dark:border-zinc-600/85 text-zinc-900 dark:text-zinc-100 hover:border-accent hover:text-accent flex items-center justify-center transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
          >
            <ArrowUp className="w-4 h-4" strokeWidth={2.3} />
          </button>
        )}

      {/* Anti-Screenshot Blackout Shield */}
      {screenshotShieldActive && (
        <div className="fixed inset-0 z-[9999] bg-black flex flex-col items-center justify-center p-6 text-center select-none">
          <div className="w-16 h-16 rounded-2xl bg-red-600/20 border border-red-500/50 flex items-center justify-center text-red-500 mb-4">
            <ShieldAlert className="w-9 h-9" />
          </div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-white">
            Telif Hakkı Koruması Aktif
          </h2>
          <p className="mt-2 max-w-md text-xs sm:text-sm text-zinc-400">
            CegaAjans Photography bünyesindeki tüm fotoğraflar telif hakkı ile korunmaktadır. Ekran
            görüntüsü alınması, kaydedilmesi ve indirilmesi engellenmiştir.
          </p>
        </div>
      )}
    </div>
  );
}
