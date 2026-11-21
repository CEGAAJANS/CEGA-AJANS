/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ArrowUp, BellRing, Eye, EyeOff, Lock, ShieldAlert, Volume2, X } from 'lucide-react';
import { AdBanner } from './components/AdBanner';
import { AlbumDetailView } from './components/AlbumDetailView';
import { AlbumShowcase } from './components/AlbumShowcase';
import { CartDrawer } from './components/CartDrawer';
import { HeroSection } from './components/HeroSection';
import { HomeLiveScoresSection } from './components/HomeLiveScoresSection';
import { KtffCenterPage } from './components/KtffCenterPage';
import { KtffMatchDetailModal } from './components/KtffMatchDetailModal';
import { LightboxModal } from './components/LightboxModal';
import { LiveScoreBar } from './components/LiveScoreBar';
import {
  FacebookLogo,
  InstagramLogo,
  Navbar,
  WhatsAppLogo,
  type ActiveSection,
} from './components/Navbar';
import { NewsPage } from './components/NewsPage';
import { NewsSection } from './components/NewsSection';
import { NewsStripBar } from './components/NewsStripBar';
import { ShareAlbumModal } from './components/ShareAlbumModal';
import { ShareNewsModal } from './components/ShareNewsModal';
import { StudioDashboard } from './components/StudioDashboard';
import type {
  Album,
  CartItem,
  KtffLivePayload,
  KtffMatchItem,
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
  verifyAdminPassword,
  verifyAdminToken,
} from './data/studioStore';
import {
  applyRealtimeMatchChange,
  buildKtffLivePayloadFromMatches,
  fetchMatchesFromSupabase,
  subscribeToMatchesRealtime,
} from './data/supabaseMatches';
import {
  initOneSignal,
  subscribeToMatchPush,
  unsubscribeFromMatchPush,
} from './lib/oneSignal';
import {
  loadMatchReminders,
  parseTurkishMatchDateTime,
  playMatchAlertSound,
  requestBrowserNotificationPermission,
  saveMatchReminders,
  sendBrowserMatchNotification,
} from './utils/matchReminders';

export default function App() {
  const [state, setState] = useState<StudioState>(() => loadStudioState());
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');

  const isStudioEditorMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const host = window.location.hostname;
    const params = new URLSearchParams(window.location.search);
    if (host.startsWith('ais-pre-')) {
      return params.get('admin') === '1';
    }
    return (
      host.startsWith('ais-dev-') ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      params.get('admin') === '1'
    );
  }, []);

  const [activeView, setActiveView] = useState<ActiveSection>('storefront');
  const [studioTab, setStudioTab] = useState<'upload' | 'albums' | 'news' | 'watermark' | 'ads' | 'contact' | 'orders'>('upload');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string | null>(null);
  const [selectedNewsSlug, setSelectedNewsSlug] = useState<string | null>(null);
  const [ktffLeagueSlug, setKtffLeagueSlug] = useState<string>('aksa-super-lig-163');

  // Real-time Supabase matches state
  const [supabaseMatches, setSupabaseMatches] = useState<KtffMatchItem[]>([]);
  const [supabaseMatchesLoaded, setSupabaseMatchesLoaded] = useState<boolean>(false);
  const [ktffLiveLoading, setKtffLiveLoading] = useState<boolean>(true);
  const [ktffLiveError, setKtffLiveError] = useState<string>('');

  const ktffLive = useMemo<KtffLivePayload | null>(
    () => (supabaseMatchesLoaded ? buildKtffLivePayloadFromMatches(supabaseMatches) : null),
    [supabaseMatches, supabaseMatchesLoaded]
  );

  // Admin password session state
  const [adminToken, setAdminToken] = useState<string>(() => {
    try {
      return sessionStorage.getItem('cegaajans_admin_token') || '';
    } catch {
      return '';
    }
  });
  const [adminPasswordInput, setAdminPasswordInput] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminAuthError, setAdminAuthError] = useState('');
  const [adminAuthLoading, setAdminAuthLoading] = useState(false);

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
  const [matchAlerts, setMatchAlerts] = useState<MatchAlertNotification[]>([]);
  const [screenshotShieldActive, setScreenshotShieldActive] = useState(false);
  const [showMobileScrollTop, setShowMobileScrollTop] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setShowMobileScrollTop(window.scrollY > 320);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    saveMatchReminders(matchReminders);
  }, [matchReminders]);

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

  useEffect(() => {
    if (!adminToken) return;
    if (!verifyAdminToken(adminToken)) {
      setAdminToken('');
      try {
        sessionStorage.removeItem('cegaajans_admin_token');
      } catch {
        // Ignore storage errors
      }
    }
  }, [adminToken]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((curr) => (curr === msg ? '' : curr));
    }, 4500);
  }, []);

  // Global Anti-Screenshot, Anti-Save & Anti-Download Protection
  useEffect(() => {
    let shieldTimer: number | undefined;

    const triggerScreenshotShield = () => {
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
      showToast('Telif Koruması: Ekran görüntüsü ve fotoğraf kaydetme engellenmiştir.');
      if (shieldTimer) window.clearTimeout(shieldTimer);
      shieldTimer = window.setTimeout(() => {
        setScreenshotShieldActive(false);
      }, 3200);
    };

    const handleContextMenu = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }
      e.preventDefault();
    };

    const handleDragStart = (e: DragEvent) => {
      e.preventDefault();
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      // Screenshot shortcuts: PrintScreen, Cmd/Ctrl+Shift+3/4/5/S, Win+Shift+S
      if (
        e.key === 'PrintScreen' ||
        e.code === 'PrintScreen' ||
        ((e.metaKey || e.ctrlKey) && e.shiftKey && ['3', '4', '5', 's'].includes(key))
      ) {
        e.preventDefault();
        triggerScreenshotShield();
        return;
      }

      // Block Save Page (Ctrl/Cmd+S), Print (Ctrl/Cmd+P), View Source (Ctrl/Cmd+U)
      if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'u'].includes(key)) {
        e.preventDefault();
        showToast('Bu sitedeki fotoğrafların kaydedilmesi ve yazdırılması engellenmiştir.');
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'PrintScreen' || e.code === 'PrintScreen') {
        e.preventDefault();
        triggerScreenshotShield();
      }
    };

    document.addEventListener('contextmenu', handleContextMenu);
    document.addEventListener('dragstart', handleDragStart);
    window.addEventListener('keydown', handleKeyDown, { capture: true });
    window.addEventListener('keyup', handleKeyUp, { capture: true });

    return () => {
      if (shieldTimer) window.clearTimeout(shieldTimer);
      document.removeEventListener('contextmenu', handleContextMenu);
      document.removeEventListener('dragstart', handleDragStart);
      window.removeEventListener('keydown', handleKeyDown, { capture: true });
      window.removeEventListener('keyup', handleKeyUp, { capture: true });
    };
  }, [showToast]);

  const pushMatchAlert = useCallback(
    (
      alertData: Omit<MatchAlertNotification, 'id' | 'createdAt'>,
      soundType: 'reminder' | 'kickoff' | 'goal' = 'reminder'
    ) => {
      const newAlert: MatchAlertNotification = {
        ...alertData,
        id: `alert-${alertData.matchId}-${Date.now()}`,
        createdAt: Date.now(),
      };
      playMatchAlertSound(soundType);
      sendBrowserMatchNotification(alertData.title, alertData.body, newAlert.id);
      setMatchAlerts((prev) => [newAlert, ...prev.slice(0, 4)]);
    },
    []
  );

  const handleTestMatchNotification = useCallback(() => {
    const sampleMatch =
      ktffLive?.liveMatches?.[0] ||
      ktffLive?.todayMatches?.[0] ||
      ktffLive?.recentResults?.[0];

    pushMatchAlert(
      {
        matchId: sampleMatch?.id || 'test-match',
        type: 'test',
        title: 'Canlı Skor & Maç Bildirimi Aktif!',
        body: sampleMatch
          ? `${sampleMatch.homeTeam} - ${sampleMatch.awayTeam} maçı başladığında ve gol olduğunda sesli + ekran içi bildirim alacaksınız.`
          : 'Takip ettiğiniz maçlar başladığında ve skor değiştiğinde sesli + ekran içi anlık bildirim alacaksınız.',
        homeTeam: sampleMatch?.homeTeam || 'CegaAjans',
        awayTeam: sampleMatch?.awayTeam || 'Canlı Skor',
        homeLogo: sampleMatch?.homeLogo,
        awayLogo: sampleMatch?.awayLogo,
        scoreText: sampleMatch?.scoreText || 'CANLI',
        leagueName: sampleMatch?.leagueName || 'KTFF Canlı Skor Merkezi',
      },
      'kickoff'
    );
  }, [ktffLive, pushMatchAlert]);

  const handleToggleMatchReminder = useCallback(
    async (match: KtffMatchItem, minutesBefore = 15) => {
      const exists = matchReminders.some((r) => r.matchId === match.id);
      if (exists) {
        setMatchReminders((prev) => {
          const next = prev.filter((r) => r.matchId !== match.id);
          saveMatchReminders(next);
          return next;
        });
        void unsubscribeFromMatchPush(match.id);
        showToast(`${match.homeTeam} - ${match.awayTeam} hatırlatıcısı kapatıldı.`);
        return;
      }

      // Immediately request browser Notification + OneSignal permission inside the click gesture
      const pushResult = await subscribeToMatchPush(match.id);
      const kickoffAt = parseTurkishMatchDateTime(match.dateLabel, match.time);
      const nextReminder: MatchReminder = {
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
        finishedNotified: match.isPlayed ? true : false,
        lastScore: match.scoreText,
        createdAt: new Date().toISOString(),
      };

      setMatchReminders((prev) => {
        if (prev.some((r) => r.matchId === match.id)) return prev;
        const next = [...prev, nextReminder];
        saveMatchReminders(next);
        return next;
      });

      if (pushResult.permissionGranted) {
        showToast(
          `✓ Hatırlatıcı açık: ${match.homeTeam} - ${match.awayTeam} için anlık bildirimler aktif edildi.`
        );
      } else if (pushResult.permission === 'denied') {
        showToast(
          `✓ Hatırlatıcı kaydedildi (tarayıcı bildirim izni kapalı; uygulama içi uyarılar aktif).`
        );
      } else {
        showToast(
          `✓ Hatırlatıcı açık: ${match.homeTeam} - ${match.awayTeam} takip listenize eklendi.`
        );
      }

      pushMatchAlert(
        {
          matchId: match.id,
          type: 'reminder',
          title: match.isLive ? 'Canlı Maç Bildirimi Açıldı' : 'Maç Hatırlatıcısı Açıldı',
          body: `${match.homeTeam} - ${match.awayTeam} (${match.time}) için anlık gol, kart ve skor bildirimleri aktif edildi.`,
          homeTeam: match.homeTeam,
          awayTeam: match.awayTeam,
          homeLogo: match.homeLogo,
          awayLogo: match.awayLogo,
          scoreText: match.scoreText || match.time,
          leagueName: match.leagueName,
        },
        'reminder'
      );
    },
    [matchReminders, pushMatchAlert, showToast]
  );

  const handleRemoveMatchReminder = useCallback(
    (matchId: string) => {
      setMatchReminders((prev) => prev.filter((r) => r.matchId !== matchId));
      void unsubscribeFromMatchPush(matchId);
      showToast('Maç hatırlatıcısı kaldırıldı.');
    },
    [showToast]
  );

  const handleClearAllMatchReminders = useCallback(() => {
    for (const rem of matchReminders) {
      void unsubscribeFromMatchPush(rem.matchId);
    }
    setMatchReminders([]);
    showToast('Tüm maç hatırlatıcıları temizlendi.');
  }, [matchReminders, showToast]);

  // Check active match reminders every 8 seconds and whenever live matches update
  useEffect(() => {
    if (matchReminders.length === 0) return;

    const checkReminders = () => {
      const now = Date.now();
      const activeAndUpcomingMatches: KtffMatchItem[] = [
        ...(ktffLive?.liveMatches || []),
        ...(ktffLive?.todayMatches || []),
      ];
      const allKnownMatches: KtffMatchItem[] = [
        ...activeAndUpcomingMatches,
        ...(ktffLive?.recentResults || []),
      ];

      let changed = false;
      const nextReminders: MatchReminder[] = [];

      for (const rem of matchReminders) {
        const matchedItem = allKnownMatches.find(
          (m) =>
            m.id === rem.matchId ||
            (m.homeTeam.toLowerCase() === rem.homeTeam.toLowerCase() &&
              m.awayTeam.toLowerCase() === rem.awayTeam.toLowerCase())
        );

        const isNowLive = Boolean(matchedItem?.isLive);
        const isNowPlayed = Boolean(matchedItem?.isPlayed && !matchedItem?.isLive);
        const currentScore = matchedItem?.scoreText || rem.lastScore;
        let nextRem: MatchReminder = {
          ...rem,
          homeLogo: matchedItem?.homeLogo || rem.homeLogo,
          awayLogo: matchedItem?.awayLogo || rem.awayLogo,
        };

        const kickoffAt =
          rem.kickoffAt || parseTurkishMatchDateTime(rem.dateLabel, rem.time);
        const triggerAt = kickoffAt
          ? kickoffAt - rem.notifyBeforeMinutes * 60_000
          : undefined;

        // Prune if match already finished and was notified, or if live data is loaded and match is played/expired
        if (rem.finishedNotified) {
          changed = true;
          continue;
        }
        if (typeof kickoffAt === 'number' && now > kickoffAt + 120 * 60_000 && !isNowLive) {
          changed = true;
          continue;
        }
        if (
          ktffLive &&
          activeAndUpcomingMatches.length > 0 &&
          !activeAndUpcomingMatches.some(
            (m) =>
              m.id === rem.matchId ||
              (m.homeTeam.toLowerCase() === rem.homeTeam.toLowerCase() &&
                m.awayTeam.toLowerCase() === rem.awayTeam.toLowerCase())
          ) &&
          !isNowLive
        ) {
          // Match is no longer in live or upcoming matches
          if (isNowPlayed && rem.kickoffNotified && !rem.finishedNotified) {
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'fulltime',
                title: 'Maç Sona Erdi (MS)',
                body: `${rem.homeTeam} ${currentScore || ''} ${rem.awayTeam} karşılaşması tamamlandı.`,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore,
                leagueName: rem.leagueName,
              },
              'reminder'
            );
          }
          changed = true;
          continue;
        }

        const isPreMatchDue =
          !rem.notified &&
          !isNowLive &&
          !isNowPlayed &&
          typeof triggerAt === 'number' &&
          now >= triggerAt &&
          now < (kickoffAt || triggerAt) + 15 * 60_000;

        const isKickoffTimeReached =
          typeof kickoffAt === 'number' &&
          now >= kickoffAt &&
          now <= kickoffAt + 115 * 60_000 &&
          !isNowPlayed;

        if (isPreMatchDue) {
          changed = true;
          pushMatchAlert(
            {
              matchId: rem.matchId,
              type: 'reminder',
              title: 'Maç Başlamak Üzere!',
              body: `${rem.homeTeam} - ${rem.awayTeam} (${rem.time}) karşılaşmasının başlamasına az kaldı.`,
              homeTeam: rem.homeTeam,
              awayTeam: rem.awayTeam,
              homeLogo: nextRem.homeLogo,
              awayLogo: nextRem.awayLogo,
              scoreText: rem.time,
              leagueName: rem.leagueName,
            },
            'reminder'
          );
          nextRem = { ...nextRem, notified: true };
        }

        if (!rem.kickoffNotified && (isNowLive || isKickoffTimeReached)) {
          changed = true;
          pushMatchAlert(
            {
              matchId: rem.matchId,
              type: 'kickoff',
              title: 'CANLI: Maç Başladı!',
              body: `${rem.homeTeam} - ${rem.awayTeam} karşılaşması şu an canlı olarak başladı!`,
              homeTeam: rem.homeTeam,
              awayTeam: rem.awayTeam,
              homeLogo: nextRem.homeLogo,
              awayLogo: nextRem.awayLogo,
              scoreText: currentScore && currentScore !== 'vs' ? currentScore : '0 - 0',
              leagueName: rem.leagueName,
            },
            'kickoff'
          );
          nextRem = {
            ...nextRem,
            notified: true,
            kickoffNotified: true,
            lastScore: currentScore && currentScore !== 'vs' ? currentScore : '0 - 0',
          };
        } else if (
          rem.kickoffNotified &&
          isNowLive &&
          currentScore &&
          currentScore !== 'vs' &&
          rem.lastScore &&
          currentScore !== rem.lastScore
        ) {
          changed = true;
          pushMatchAlert(
            {
              matchId: rem.matchId,
              type: 'goal',
              title: 'GOL / SKOR DEĞİŞTİ!',
              body: `${rem.homeTeam} ${currentScore} ${rem.awayTeam} — Canlı skor güncellendi!`,
              homeTeam: rem.homeTeam,
              awayTeam: rem.awayTeam,
              homeLogo: nextRem.homeLogo,
              awayLogo: nextRem.awayLogo,
              scoreText: currentScore,
              leagueName: rem.leagueName,
            },
            'goal'
          );
          nextRem = { ...nextRem, lastScore: currentScore };
        } else if (isNowPlayed) {
          if (!rem.finishedNotified && rem.kickoffNotified) {
            pushMatchAlert(
              {
                matchId: rem.matchId,
                type: 'fulltime',
                title: 'Maç Sona Erdi (MS)',
                body: `${rem.homeTeam} ${currentScore || ''} ${rem.awayTeam} karşılaşması tamamlandı.`,
                homeTeam: rem.homeTeam,
                awayTeam: rem.awayTeam,
                homeLogo: nextRem.homeLogo,
                awayLogo: nextRem.awayLogo,
                scoreText: currentScore,
                leagueName: rem.leagueName,
              },
              'reminder'
            );
          }
          changed = true;
          continue;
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
  }, [matchReminders, ktffLive, pushMatchAlert]);

  const handleAdminLogin = (e: FormEvent) => {
    e.preventDefault();
    if (!adminPasswordInput.trim()) return;
    setAdminAuthLoading(true);
    setAdminAuthError('');
    try {
      const result = verifyAdminPassword(adminPasswordInput);
      if (!result.ok || !result.token) {
        setAdminAuthError(result.error || 'Hatalı yönetici şifresi.');
        return;
      }
      setAdminToken(result.token);
      setAdminPasswordInput('');
      try {
        sessionStorage.setItem('cegaajans_admin_token', result.token);
      } catch {
        // Ignore storage errors
      }
      showToast('Admin paneli kilidi açıldı.');
    } finally {
      setAdminAuthLoading(false);
    }
  };

  const handleAdminLogout = () => {
    setAdminToken('');
    try {
      sessionStorage.removeItem('cegaajans_admin_token');
    } catch {
      // Ignore storage errors
    }
    showToast('Admin paneli kilitlendi.');
  };

  const handleSessionExpired = useCallback(() => {
    setAdminToken('');
    try {
      sessionStorage.removeItem('cegaajans_admin_token');
    } catch {
      // Ignore storage errors
    }
    setAdminAuthError('Oturum süresi doldu. Lütfen yönetici şifresini yeniden girin.');
  }, []);

  // Initialize OneSignal Web Push SDK on page load
  useEffect(() => {
    void initOneSignal();
  }, []);

  const fetchKtffLive = useCallback(async () => {
    setKtffLiveLoading(true);
    try {
      const rows = await fetchMatchesFromSupabase();
      setSupabaseMatches(rows);
      setSupabaseMatchesLoaded(true);
      setKtffLiveError('');
    } catch (err) {
      setKtffLiveError(
        err instanceof Error
          ? err.message
          : 'Supabase canlı maç verileri yüklenemedi.'
      );
    } finally {
      setKtffLiveLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchKtffLive();

    const unsubscribe = subscribeToMatchesRealtime((payload) => {
      setSupabaseMatches((prev) => applyRealtimeMatchChange(prev, payload));
      setSupabaseMatchesLoaded(true);
      setKtffLiveError('');
    });

    return () => {
      unsubscribe();
    };
  }, [fetchKtffLive]);

  // Keep open match modal synchronized with live Supabase updates
  const activeSelectedKtffMatch = useMemo(() => {
    if (!selectedKtffMatch) return null;
    return supabaseMatches.find((m) => m.id === selectedKtffMatch.id) || selectedKtffMatch;
  }, [selectedKtffMatch, supabaseMatches]);

  const syncRouteFromUrl = useCallback((albumsList: Album[]) => {
    const params = new URLSearchParams(window.location.search);
    const slug = params.get('album');
    const newsSlug = params.get('haber');
    const page = params.get('sayfa');

    if (params.get('admin') === '1') {
      setStudioTab('upload');
      setActiveView('studio');
      return;
    }

    if (slug) {
      const matched = albumsList.find((a) => a.slug === slug);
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
    } else {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      setActiveView('storefront');
    }
  }, []);

  const fetchState = useCallback(async () => {
    try {
      const data = loadStudioState();
      setState(data);
      setLoadError('');
      syncRouteFromUrl(data.albums);
    } finally {
      setLoading(false);
    }
  }, [syncRouteFromUrl]);

  useEffect(() => {
    const handlePopState = () => {
      syncRouteFromUrl(state.albums);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [state.albums, syncRouteFromUrl]);

  useEffect(() => {
    syncRouteFromUrl(state.albums);
  }, [syncRouteFromUrl]);

  const selectedAlbum = useMemo(
    () => state.albums.find((a) => a.id === selectedAlbumId) || null,
    [state.albums, selectedAlbumId]
  );

  const selectedAlbumPhotos = useMemo(
    () => state.photos.filter((p) => p.albumId === selectedAlbumId),
    [state.photos, selectedAlbumId]
  );

  const handleNavigateView = (view: ActiveSection, anchor?: string) => {
    setActiveView(view);
    if (view === 'storefront') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'storefront' }, '', window.location.pathname);
      if (anchor && anchor !== 'top') {
        setTimeout(() => {
          document.getElementById(anchor)?.scrollIntoView({ behavior: 'smooth' });
        }, 50);
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    } else if (view === 'albums') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'albums' }, '', '?sayfa=albumler');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (view === 'ktff') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'ktff' }, '', '?sayfa=ligler');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (view === 'news') {
      setSelectedAlbumId(null);
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'news' }, '', '?sayfa=haberler');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const handleOpenKtffPage = (leagueSlug?: string) => {
    if (leagueSlug) setKtffLeagueSlug(leagueSlug);
    setSelectedAlbumId(null);
    setSelectedNewsSlug(null);
    setActiveView('ktff');
    window.history.pushState({ view: 'ktff' }, '', '?sayfa=ligler');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenNewsArticle = (article: NewsArticle | null) => {
    setSelectedAlbumId(null);
    setActiveView('news');
    if (article) {
      setSelectedNewsSlug(article.slug);
      window.history.pushState({ view: 'news', slug: article.slug }, '', `?haber=${encodeURIComponent(article.slug)}`);
    } else {
      setSelectedNewsSlug(null);
      window.history.pushState({ view: 'news' }, '', '?sayfa=haberler');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSelectAlbum = (album: Album) => {
    setSelectedAlbumId(album.id);
    setSelectedNewsSlug(null);
    setActiveView('albums');
    window.history.pushState(
      { view: 'albums', albumSlug: album.slug },
      '',
      `?sayfa=albumler&album=${encodeURIComponent(album.slug)}`
    );
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleBackToAlbums = () => {
    setSelectedAlbumId(null);
    setActiveView('albums');
    window.history.pushState({ view: 'albums' }, '', '?sayfa=albumler');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddPhotoToCart = (photo: PhotoItem, licenseType: LicenseType) => {
    const album = state.albums.find((a) => a.id === photo.albumId);
    const price = licenseType === 'commercial' ? photo.commercialPrice : photo.price;
    const label =
      licenseType === 'commercial' ? 'Ticari Baskı & Reklam Lisansı' : 'Web & Sosyal Medya Lisansı';
    const displayTitle = photo.photoNumber ? `Fotoğraf #${photo.photoNumber}` : 'Fotoğraf';

    setCartItems((prev) => {
      const filtered = prev.filter((i) => !(i.type === 'photo' && i.photoId === photo.id));
      return [
        ...filtered,
        {
          id: `cart-ph-${photo.id}`,
          type: 'photo',
          photoId: photo.id,
          albumId: photo.albumId,
          title: displayTitle,
          subtitle: `${album?.title || 'Albüm'} · ${label}`,
          thumbnailUrl: photo.thumbnailUrl || photo.previewUrl,
          licenseType,
          price,
        },
      ];
    });
    showToast(`"${displayTitle}" sepete eklendi.`);
  };

  const handleAddManyPhotosToCart = (photos: PhotoItem[], licenseType: LicenseType) => {
    setCartItems((prev) => {
      const next = [...prev];
      for (const photo of photos) {
        const album = state.albums.find((a) => a.id === photo.albumId);
        const idx = next.findIndex((i) => i.type === 'photo' && i.photoId === photo.id);
        const displayTitle = photo.photoNumber ? `Fotoğraf #${photo.photoNumber}` : 'Fotoğraf';
        const item: CartItem = {
          id: `cart-ph-${photo.id}`,
          type: 'photo',
          photoId: photo.id,
          albumId: photo.albumId,
          title: displayTitle,
          subtitle: `${album?.title || 'Albüm'} · Web & Sosyal Medya Lisansı`,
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
  };

  const handleAddAlbumBundleToCart = (album: Album) => {
    const albumPhotos = state.photos.filter((p) => p.albumId === album.id);
    const thumb = albumPhotos[0]?.thumbnailUrl || albumPhotos[0]?.previewUrl || album.coverUrl;
    setCartItems((prev) => {
      const filtered = prev.filter((i) => i.albumId !== album.id);
      return [
        ...filtered,
        {
          id: `cart-alb-${album.id}`,
          type: 'album',
          albumId: album.id,
          title: `${album.title} (Tüm Albüm Paketi)`,
          subtitle: `${albumPhotos.length} adet filigransız orijinal kare`,
          thumbnailUrl: thumb,
          licenseType: 'album_bundle',
          price: album.bundlePrice,
        },
      ];
    });
    setCartOpen(true);
  };

  const handleTrackAlbumShare = (albumId: string) => {
    const shareCount = incrementAlbumShareLocal(albumId);
    setState((prev) => ({
      ...prev,
      albums: prev.albums.map((a) => (a.id === albumId ? { ...a, shareCount } : a)),
    }));
  };

  const handleTrackNewsShare = (articleId: string) => {
    const shareCount = incrementNewsShareLocal(articleId);
    setState((prev) => ({
      ...prev,
      news: prev.news.map((n) => (n.id === articleId ? { ...n, shareCount } : n)),
    }));
  };

  const lightboxAlbum = lightboxPhoto
    ? state.albums.find((a) => a.id === lightboxPhoto.albumId)
    : undefined;

  const lightboxPool = selectedAlbum
    ? selectedAlbumPhotos
    : state.photos.filter((p) => {
        const alb = state.albums.find((a) => a.id === p.albumId);
        return !alb || alb.visibility !== 'pin';
      });

  return (
    <div className="min-h-screen w-full max-w-full flex flex-col bg-[#F4F4F5] dark:bg-[#050505] text-[#09090B] dark:text-[#F4F4F5] overflow-x-clip select-none">
      <LiveScoreBar
        liveData={ktffLive}
        loading={ktffLiveLoading}
        reminders={matchReminders}
        onToggleReminder={handleToggleMatchReminder}
        onRemoveReminder={handleRemoveMatchReminder}
        onClearAllReminders={handleClearAllMatchReminders}
        onTestNotification={handleTestMatchNotification}
        onRefresh={fetchKtffLive}
        onSelectMatch={(match) => setSelectedKtffMatch(match)}
        onOpenKtffPage={handleOpenKtffPage}
      />

      <Navbar
        activeView={activeView}
        onNavigateView={handleNavigateView}
        cartCount={cartItems.length}
        onOpenCart={() => setCartOpen(true)}
        contactSettings={state.contactSettings}
      />

      {activeView !== 'studio' && (
        <NewsStripBar
          news={state.news || []}
          onReadArticle={handleOpenNewsArticle}
          onOpenAllNews={() => handleNavigateView('news')}
        />
      )}

      <main className="flex-1 w-full min-w-0 overflow-x-clip">
        {loading ? (
          <div className="max-w-7xl mx-auto px-6 lg:px-8 py-24 space-y-6">
            <div className="h-10 w-64 rounded-xl bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
            <div className="h-80 w-full rounded-2xl bg-zinc-200 dark:bg-zinc-900 animate-pulse" />
          </div>
        ) : loadError ? (
          <div className="max-w-xl mx-auto px-6 py-24 text-center">
            <p className="text-lg font-bold text-zinc-950 dark:text-white">Veriler yüklenemedi</p>
            <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">{loadError}</p>
            <button
              type="button"
              onClick={fetchState}
              className="mt-6 px-5 py-2.5 rounded-xl bg-red-600 text-white text-xs font-bold cursor-pointer"
            >
              Tekrar Dene
            </button>
          </div>
        ) : isStudioEditorMode && activeView === 'studio' ? (
          adminToken ? (
            <StudioDashboard
              albums={state.albums}
              photos={state.photos}
              orders={state.orders}
              news={state.news || []}
              globalWatermark={state.globalWatermark}
              contactSettings={state.contactSettings}
              adSlots={state.adSlots}
              adminToken={adminToken}
              initialTab={studioTab}
              onStateRefresh={fetchState}
              onOpenAlbum={handleSelectAlbum}
              onShareAlbum={(album) => setShareAlbum(album)}
              onShareNews={(article) => setShareNewsArticle(article)}
              onLogout={handleAdminLogout}
              onSessionExpired={handleSessionExpired}
            />
          ) : (
            <section className="max-w-md mx-auto px-6 py-20 lg:py-28">
              <form
                onSubmit={handleAdminLogin}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-7 space-y-5 shadow-2xl"
              >
                <div className="flex flex-col items-center text-center">
                  <div className="inline-flex items-center rounded-xl bg-transparent p-0 mb-4">
                    <img
                      src="/assets/cegaajans-logo.png"
                      alt="CegaAjans Photography"
                      loading="lazy"
                      decoding="async"
                      className="h-14 sm:h-18 w-auto object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)] dark:drop-shadow-none"
                    />
                  </div>
                  <div className="w-11 h-11 rounded-xl bg-accent/15 border border-accent/40 flex items-center justify-center text-accent">
                    <Lock className="w-5 h-5" />
                  </div>
                  <h1 className="mt-4 font-display text-2xl font-bold text-zinc-950 dark:text-white">
                    Admin Paneli Girişi
                  </h1>
                  <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                    Fotoğraf yükleme, albüm düzenleme ve reklam yönetimi için yönetici şifresini
                    girin.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                    Yönetici Şifresi
                  </label>
                  <div className="relative">
                    <input
                      type={showAdminPassword ? 'text' : 'password'}
                      autoFocus
                      required
                      value={adminPasswordInput}
                      onChange={(e) => setAdminPasswordInput(e.target.value)}
                      placeholder="Şifrenizi girin"
                      className="w-full pl-3.5 pr-10 py-2.5 rounded-xl bg-zinc-100 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                    />
                    <button
                      type="button"
                      aria-label={showAdminPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                      onClick={() => setShowAdminPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                    >
                      {showAdminPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                {adminAuthError && (
                  <p className="text-xs font-medium text-rose-500 dark:text-rose-400">
                    {adminAuthError}
                  </p>
                )}

                <div className="space-y-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={adminAuthLoading}
                    className="w-full py-3 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {adminAuthLoading ? 'Doğrulanıyor...' : 'Admin Paneline Giriş Yap'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleNavigateView('storefront', 'top')}
                    className="w-full py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Vitrine Geri Dön
                  </button>
                </div>
              </form>
            </section>
          )
        ) : activeView === 'ktff' ? (
          <KtffCenterPage
            initialLeagueSlug={ktffLeagueSlug}
            liveData={ktffLive}
            supabaseMatches={supabaseMatches}
            loading={ktffLiveLoading}
            error={ktffLiveError}
            onRefreshLive={fetchKtffLive}
            onSelectMatch={(match) => setSelectedKtffMatch(match)}
            onBackHome={() => handleNavigateView('storefront', 'top')}
          />
        ) : activeView === 'news' ? (
          <NewsPage
            news={state.news || []}
            albums={state.albums}
            selectedSlug={selectedNewsSlug}
            onSelectArticle={handleOpenNewsArticle}
            onShareArticle={(article) => setShareNewsArticle(article)}
            onOpenAlbum={handleSelectAlbum}
            onBackHome={() => handleNavigateView('storefront', 'top')}
          />
        ) : selectedAlbum ? (
          <AlbumDetailView
            album={selectedAlbum}
            photos={selectedAlbumPhotos}
            allAlbums={state.albums}
            onBack={handleBackToAlbums}
            onGoHome={() => handleNavigateView('storefront', 'top')}
            onSelectOtherAlbum={handleSelectAlbum}
            onInspectPhoto={(photo) => setLightboxPhoto(photo)}
            onAddPhotoToCart={handleAddPhotoToCart}
            onAddManyPhotosToCart={handleAddManyPhotosToCart}
            onAddAlbumBundleToCart={handleAddAlbumBundleToCart}
            onShareAlbum={(album) => setShareAlbum(album)}
          />
        ) : activeView === 'albums' ? (
          <AlbumShowcase
            albums={state.albums}
            photos={state.photos}
            isDedicatedPage
            onGoHome={() => handleNavigateView('storefront', 'top')}
            onSelectAlbum={handleSelectAlbum}
            onShareAlbum={(album) => setShareAlbum(album)}
            onInspectPhoto={(photo) => setLightboxPhoto(photo)}
            onAddPhotoToCart={handleAddPhotoToCart}
          />
        ) : (
          (() => {
            const heroTopAd = state.adSlots.find((s) => s.id === 'ad-hero-top');
            const topLeaderboardAd = state.adSlots.find((s) => s.id === 'ad-top-leaderboard');
            const midRect1Ad = state.adSlots.find((s) => s.id === 'ad-mid-rect-1');
            const midRect2Ad = state.adSlots.find((s) => s.id === 'ad-mid-rect-2');
            const billboardAd = state.adSlots.find((s) => s.id === 'ad-billboard');
            const bottomLeaderboardAd = state.adSlots.find((s) => s.id === 'ad-bottom-leaderboard');

            return (
              <>
                {/* Sayfa Başı Üst Reklam Alanı (Menü Altı / Hero Üstü) */}
                {heroTopAd && (
                  <div className="bg-[#F4F4F5] dark:bg-[#050505]">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 sm:pt-5">
                      <AdBanner
                        slot={heroTopAd}
                        contactSettings={state.contactSettings}
                        desktopWide
                      />
                    </div>
                  </div>
                )}

                <HeroSection
                  albums={state.albums}
                  photos={state.photos}
                  albumCount={state.albums.length}
                  photoCount={state.photos.length}
                  watermarkConfig={state.globalWatermark}
                  onExploreAlbums={() => handleNavigateView('albums')}
                  onSelectAlbum={handleSelectAlbum}
                />

                {/* Ana Sayfa Canlı Skorlar ve Maç Sonuçları */}
                <HomeLiveScoresSection
                  liveData={ktffLive}
                  loading={ktffLiveLoading}
                  error={ktffLiveError}
                  reminderIds={reminderIds}
                  onToggleReminder={handleToggleMatchReminder}
                  onRefresh={fetchKtffLive}
                  onSelectMatch={(match) => setSelectedKtffMatch(match)}
                  onOpenKtffPage={handleOpenKtffPage}
                />

                {/* Reklam Alanı 1: Standart 728 × 90 Üst Leaderboard */}
                {topLeaderboardAd && (
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 sm:pt-10">
                    <AdBanner slot={topLeaderboardAd} contactSettings={state.contactSettings} />
                  </div>
                )}

                <AlbumShowcase
                  albums={state.albums}
                  photos={state.photos}
                  onOpenAlbumsPage={() => handleNavigateView('albums')}
                  onSelectAlbum={handleSelectAlbum}
                  onShareAlbum={(album) => setShareAlbum(album)}
                  onInspectPhoto={(photo) => setLightboxPhoto(photo)}
                  onAddPhotoToCart={handleAddPhotoToCart}
                />

                {/* Ana Sayfa Paylaşılabilir Spor Haberleri */}
                <NewsSection
                  news={state.news || []}
                  onReadArticle={handleOpenNewsArticle}
                  onShareArticle={(article) => setShareNewsArticle(article)}
                  onOpenAllNews={() => handleNavigateView('news')}
                />

                {/* Reklam Alanları 2, 3 & 4: Standart 300 × 250 Çift Dikdörtgen + 970 × 250 Billboard */}
                <section
                  id="reklamlar"
                  className="border-t border-zinc-200 dark:border-zinc-800/80 bg-zinc-100 dark:bg-[#08080A]"
                >
                  <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12 space-y-8 sm:space-y-10">
                    {(midRect1Ad || midRect2Ad) && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-8 max-w-2xl mx-auto justify-items-center">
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

                {/* Reklam Alanı 5: Standart 728 × 90 Alt Leaderboard */}
                {bottomLeaderboardAd && (
                  <div className="border-t border-zinc-200 dark:border-zinc-800/80 bg-[#F4F4F5] dark:bg-[#050505]">
                    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
                      <AdBanner slot={bottomLeaderboardAd} contactSettings={state.contactSettings} />
                    </div>
                  </div>
                )}
              </>
            );
          })()
        )}
      </main>

      {/* Clean Editorial Footer */}
      <footer className="border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#050505]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 flex flex-col gap-6 text-xs text-zinc-600 dark:text-zinc-400">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="inline-flex items-center rounded-xl bg-transparent p-0">
              <img
                src="/assets/cegaajans-logo.png"
                alt="CegaAjans Photography"
                loading="lazy"
                decoding="async"
                className="h-11 sm:h-13 w-auto object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)] dark:drop-shadow-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-5 sm:gap-7 text-sm font-medium text-zinc-800 dark:text-zinc-200">
              <a
                href={`https://wa.me/${(state.contactSettings.whatsappPhone || '905338889018').replace(
                  /[^0-9]/g,
                  ''
                )}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 whitespace-nowrap hover:text-[#25D366] transition-colors"
              >
                <WhatsAppLogo className="w-4 h-4 text-[#25D366]" />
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
                className="inline-flex items-center gap-2 whitespace-nowrap hover:text-[#E4405F] transition-colors"
              >
                <InstagramLogo className="w-4 h-4 text-[#E4405F]" />
                <span>Instagram</span>
              </a>
              <a
                href="https://www.facebook.com/cegaajans/?locale=tr_TR"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 whitespace-nowrap hover:text-[#1877F2] transition-colors"
              >
                <FacebookLogo className="w-4 h-4 text-[#1877F2]" />
                <span>Facebook</span>
              </a>
            </div>
          </div>

          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] text-zinc-500">
            <p className="text-zinc-800 dark:text-zinc-300 font-medium">
              © {new Date().getFullYear()} Cemil Garip &amp; Tandoğan Garip — Tüm Hakları Saklıdır.
            </p>
            <p>
              Sitedeki tüm fotoğraf ve içerikler telif hakkı koruması altındadır; yapay zeka ile
              işlenemez, filigranları kaldırılamaz ve izinsiz kullanılamaz.
            </p>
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
          shareAlbum ? state.photos.filter((p) => p.albumId === shareAlbum.id).length : 0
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
        contactSettings={state.contactSettings}
        onClose={() => setCartOpen(false)}
        onRemoveItem={(id) => setCartItems((prev) => prev.filter((i) => i.id !== id))}
        onClearCart={() => setCartItems([])}
      />

      <KtffMatchDetailModal
        match={activeSelectedKtffMatch}
        hasReminder={activeSelectedKtffMatch ? reminderIds.has(activeSelectedKtffMatch.id) : false}
        onToggleReminder={handleToggleMatchReminder}
        onClose={() => setSelectedKtffMatch(null)}
        onOpenLeagueStandings={(slug) => handleOpenKtffPage(slug)}
      />

      {/* Persistent Multi-Channel Live Match Alert Banner Stack */}
      {matchAlerts.length > 0 && (
        <div
          aria-live="assertive"
          className="fixed bottom-5 left-4 right-4 sm:left-auto sm:right-6 sm:w-96 z-50 space-y-2.5 pointer-events-none"
        >
          {matchAlerts.map((alert) => (
            <div
              key={alert.id}
              className="pointer-events-auto rounded-2xl border border-red-500/60 bg-white/95 dark:bg-[#0D0D10]/95 backdrop-blur-md p-4 shadow-[0_20px_50px_rgba(220,38,38,0.22)] dark:shadow-[0_20px_50px_rgba(220,38,38,0.28)]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center justify-center w-7 h-7 rounded-lg bg-red-600 text-white shrink-0">
                    <BellRing className="w-4 h-4 animate-bounce" />
                  </span>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-red-600 dark:text-red-400">
                        {alert.leagueName || 'KTFF Canlı Skor'}
                      </span>
                      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-red-500/15 dark:bg-red-500/20 text-[9px] font-bold text-red-600 dark:text-red-400">
                        <Volume2 className="w-2.5 h-2.5" />
                        SESLİ UYARI
                      </span>
                    </div>
                    <p className="text-xs font-extrabold text-zinc-950 dark:text-white mt-0.5">
                      {alert.title}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setMatchAlerts((prev) => prev.filter((item) => item.id !== alert.id))
                  }
                  className="p-1 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/80 dark:hover:bg-zinc-800/80 cursor-pointer"
                  aria-label="Bildirimi kapat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="mt-3 flex items-center justify-between gap-2 rounded-xl bg-zinc-100 dark:bg-zinc-900/90 border border-zinc-200 dark:border-zinc-800 px-3 py-2">
                <span className="text-xs font-bold text-zinc-950 dark:text-white truncate">
                  {alert.homeTeam}
                </span>
                <span className="px-2.5 py-0.5 rounded-md bg-red-600 text-white font-mono text-xs font-extrabold shrink-0">
                  {alert.scoreText || 'CANLI'}
                </span>
                <span className="text-xs font-bold text-zinc-950 dark:text-white truncate text-right">
                  {alert.awayTeam}
                </span>
              </div>

              <p className="mt-2 text-[11px] text-zinc-600 dark:text-zinc-300 leading-relaxed">
                {alert.body}
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Subtle Toast Feedback */}
      {toastMsg && (
        <div
          role="status"
          className="fixed top-20 right-4 sm:right-6 z-50 px-4 py-3 rounded-xl border border-red-500/60 bg-white/95 dark:bg-[#121214]/95 text-xs sm:text-sm font-semibold text-zinc-950 dark:text-white shadow-2xl"
        >
          {toastMsg}
        </div>
      )}

      {/* Mobile-only compact scroll-to-top button */}
      {showMobileScrollTop &&
        !lightboxPhoto &&
        !cartOpen &&
        !shareAlbum &&
        !shareNewsArticle &&
        !selectedKtffMatch &&
        !screenshotShieldActive && (
          <button
            type="button"
            onClick={() => {
              const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
            }}
            aria-label="Yukarı çık"
            className="md:hidden fixed bottom-5 right-4 z-40 w-10 h-10 rounded-full bg-white/95 dark:bg-[#141417]/95 border border-zinc-300 dark:border-zinc-700 text-zinc-900 dark:text-zinc-100 hover:border-accent hover:text-accent shadow-lg backdrop-blur-md flex items-center justify-center transition-all duration-150 active:scale-95 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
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
