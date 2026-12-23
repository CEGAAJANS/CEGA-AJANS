import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Award,
  ChevronDown,
  ChevronRight,
  Home,
  Images,
  MapPin,
  MoreVertical,
  Newspaper,
  Search,
  Settings,
  Share,
  ShoppingBag,
  Smartphone,
  Star,
  X,
} from 'lucide-react';
import type { ContactSettings } from '../types';
import { findKtffTeamLogo } from '../data/ktffStaticData';
import {
  isFavoriteTeamMatchName,
  normalizeFavoriteTeamName,
  type FavoriteTeamOption,
} from '../utils/favoriteTeam';
import {
  applyAndSaveAccentColor,
  applyAndSaveThemeMode,
  loadSavedAccentColor,
  loadSavedThemeMode,
  type ThemeMode,
} from '../utils/themeSettings';
import { useBodyScrollLock } from '../utils/scrollLock';
import { useLanguage } from '../lib/i18n';
import { FavoriteTeamPickerModal } from './FavoriteTeamPickerModal';
import { LeagueLogoBadge } from './LeagueSelectDropdown';
import { TeamLogo } from './TeamLogo';
import { ThemeSettingsModal } from './ThemeSettingsModal';

export type ActiveSection = 'storefront' | 'albums' | 'ktff' | 'news' | 'kunye' | 'studio';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Window {
    __deferredPwaInstallPrompt?: BeforeInstallPromptEvent | null;
  }
}

interface NavbarProps {
  activeView: ActiveSection;
  onNavigateView: (view: ActiveSection, anchor?: string) => void;
  cartCount: number;
  onOpenCart: () => void;
  contactSettings?: ContactSettings;
  allMatchNotificationsEnabled?: boolean;
  activeReminderCount?: number;
  totalTrackableMatchesCount?: number;
  favoriteTeam?: string | null;
  availableFavoriteTeams?: FavoriteTeamOption[];
  onSelectFavoriteTeam?: (teamName: string | null) => void;
  onToggleAllMatchNotifications?: () => void;
  onOpenKtffLeague?: (
    leagueSlug?: string,
    tab?: 'standings' | 'fixtures' | 'scorers',
    searchQuery?: string
  ) => void;
  onOpenGlobalSearch?: () => void;
  onOpenTeamCompare?: () => void;
}

const MEGA_MENU_POPULAR_LEAGUES = [
  { slug: 'aksa-super-lig-163', name: 'AKSA Süper Lig', enName: 'AKSA Super League' },
  { slug: 'aksa-1lig-164', name: 'AKSA 1. Lig', enName: 'AKSA 1st League' },
  { slug: 'kibris-kupasi', name: 'Kıbrıs Kupası', enName: 'Cyprus Cup' },
  {
    slug: 'digiturk-kibris-btm-1lig-kirmizi-grup',
    name: 'BTM 1. Lig',
    enName: 'BTM 1st League',
  },
  { slug: 'aksa-a2-super-lig-165', name: 'AKSA A2 Süper Lig', enName: 'AKSA A2 Super League' },
  { slug: 'u17-elit-lig-245', name: 'U17 Elit Lig', enName: 'U17 Elite League' },
];

const FEATURED_CLUB_NAMES = [
  'Mağusa Türk Gücü',
  'Doğan Türk Birliği',
  'Çetinkaya TSK',
  'Lefke TSK',
  'Yenicami AK',
  'Göçmenköy İYSK',
  'Cihangir GSK',
  'Dumlupınar TSK',
];

export const WhatsAppLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.34.14 11.91c0 2.1.55 4.15 1.59 5.95L0 24l6.31-1.66a11.9 11.9 0 0 0 5.75 1.47h.01c6.57 0 11.92-5.34 11.92-11.91a11.83 11.83 0 0 0-3.47-8.42Zm-8.46 18.32h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.74.98 1-3.65-.24-.37a9.87 9.87 0 0 1-1.52-5.26c0-5.46 4.44-9.9 9.91-9.9 2.65 0 5.14 1.03 7.01 2.9a9.84 9.84 0 0 1 2.9 7c0 5.46-4.44 9.89-9.91 9.89Zm5.43-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.17-.17.2-.35.22-.65.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.77-1.66-2.07-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.07-.15-.67-1.61-.92-2.2-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.8.37-.27.3-1.04 1.02-1.04 2.49s1.07 2.89 1.22 3.09c.15.2 2.1 3.21 5.09 4.5.71.31 1.27.49 1.7.63.71.23 1.36.2 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.12-.27-.2-.57-.35Z" />
  </svg>
);

export const InstagramLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2Zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5Zm9.1 1.45a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4Z" />
  </svg>
);

export const FacebookLogo: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M22.675 0H1.325C.593 0 0 .593 0 1.325v21.351C0 23.407.593 24 1.325 24H12.82v-9.294H9.692v-3.622h3.128V8.413c0-3.1 1.893-4.788 4.659-4.788 1.325 0 2.463.099 2.795.143v3.24l-1.918.001c-1.504 0-1.795.715-1.795 1.763v2.313h3.587l-.467 3.622h-3.12V24h6.116C23.407 24 24 23.407 24 22.675V1.325C24 .593 23.407 0 22.675 0Z" />
  </svg>
);

export const Navbar: React.FC<NavbarProps> = React.memo(({
  activeView,
  onNavigateView,
  cartCount,
  onOpenCart,
  allMatchNotificationsEnabled = false,
  activeReminderCount = 0,
  totalTrackableMatchesCount = 0,
  favoriteTeam = null,
  availableFavoriteTeams = [],
  onSelectFavoriteTeam,
  onToggleAllMatchNotifications,
  onOpenKtffLeague,
  onOpenGlobalSearch,
  onOpenTeamCompare,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [megaMenuOpen, setMegaMenuOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 1024 : false
  );
  const megaMenuCloseTimerRef = useRef<number | null>(null);
  const headerRef = useRef<HTMLElement | null>(null);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__deferredPwaInstallPrompt ?? null : null
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [favoritePickerOpen, setFavoritePickerOpen] = useState(false);
  const [accentColor, setAccentColor] = useState<string>(() => loadSavedAccentColor());
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadSavedThemeMode());

  const isDark = themeMode === 'dark';
  const selectedFavoriteOption = favoriteTeam
    ? availableFavoriteTeams.find((item) => isFavoriteTeamMatchName(item.name, favoriteTeam))
    : undefined;

  const featuredTeams = useMemo<FavoriteTeamOption[]>(() => {
    const picked: FavoriteTeamOption[] = [];
    const seen = new Set<string>();

    for (const targetName of FEATURED_CLUB_NAMES) {
      const targetNorm = normalizeFavoriteTeamName(targetName);
      const found = availableFavoriteTeams.find(
        (item) => normalizeFavoriteTeamName(item.name) === targetNorm
      );
      if (found && !seen.has(targetNorm)) {
        seen.add(targetNorm);
        picked.push(found);
      } else if (!found && !seen.has(targetNorm) && availableFavoriteTeams.length === 0) {
        seen.add(targetNorm);
        picked.push({
          name: targetName,
          logoUrl: findKtffTeamLogo(targetName),
          leagueSlug: 'aksa-super-lig-163',
          leagueName: 'AKSA Süper Lig',
        });
      }
      if (picked.length >= 6) break;
    }

    if (picked.length < 6) {
      for (const item of availableFavoriteTeams) {
        const key = normalizeFavoriteTeamName(item.name);
        if (!key || seen.has(key)) continue;
        seen.add(key);
        picked.push(item);
        if (picked.length >= 6) break;
      }
    }

    return picked;
  }, [availableFavoriteTeams]);

  const openMegaMenuNow = () => {
    if (megaMenuCloseTimerRef.current !== null) {
      window.clearTimeout(megaMenuCloseTimerRef.current);
      megaMenuCloseTimerRef.current = null;
    }
    setMegaMenuOpen(true);
  };

  const scheduleCloseMegaMenu = () => {
    if (megaMenuCloseTimerRef.current !== null) {
      window.clearTimeout(megaMenuCloseTimerRef.current);
    }
    megaMenuCloseTimerRef.current = window.setTimeout(() => {
      setMegaMenuOpen(false);
      megaMenuCloseTimerRef.current = null;
    }, 160);
  };

  const closeMegaMenuNow = () => {
    if (megaMenuCloseTimerRef.current !== null) {
      window.clearTimeout(megaMenuCloseTimerRef.current);
      megaMenuCloseTimerRef.current = null;
    }
    setMegaMenuOpen(false);
  };

  useEffect(() => {
    if (!megaMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeMegaMenuNow();
    };
    const handlePointerDown = (e: MouseEvent) => {
      if (headerRef.current && !headerRef.current.contains(e.target as Node)) {
        closeMegaMenuNow();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handlePointerDown);
    };
  }, [megaMenuOpen]);

  useBodyScrollLock(megaMenuOpen && isMobileViewport);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(max-width: 1023px)');
    const syncViewport = () => setIsMobileViewport(mql.matches);
    syncViewport();
    mql.addEventListener('change', syncViewport);
    return () => mql.removeEventListener('change', syncViewport);
  }, []);

  useEffect(() => {
    return () => {
      if (megaMenuCloseTimerRef.current !== null) {
        window.clearTimeout(megaMenuCloseTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const savedMode = loadSavedThemeMode();
    setThemeMode(applyAndSaveThemeMode(savedMode));

    const saved = loadSavedAccentColor();
    setAccentColor(applyAndSaveAccentColor(saved));

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    const iosDevice =
      /iphone|ipad|ipod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    setIsIOS(iosDevice);
    setIsInAppBrowser(/instagram|fban|fbav|whatsapp|line\/|twitter|snapchat/.test(ua));

    if (window.__deferredPwaInstallPrompt) {
      setDeferredPrompt(window.__deferredPwaInstallPrompt);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      const promptEvent = e as BeforeInstallPromptEvent;
      window.__deferredPwaInstallPrompt = promptEvent;
      setDeferredPrompt(promptEvent);
    };

    const handleEarlyPromptReady = () => {
      if (window.__deferredPwaInstallPrompt) {
        setDeferredPrompt(window.__deferredPwaInstallPrompt);
      }
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
      setShowInstallGuide(false);
      window.__deferredPwaInstallPrompt = null;
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('cega:pwa-prompt-ready', handleEarlyPromptReady);
    window.addEventListener('appinstalled', handleAppInstalled);
    window.addEventListener('cega:pwa-installed', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('cega:pwa-prompt-ready', handleEarlyPromptReady);
      window.removeEventListener('appinstalled', handleAppInstalled);
      window.removeEventListener('cega:pwa-installed', handleAppInstalled);
    };
  }, []);

  const handleSelectAccentColor = (hex: string) => {
    const applied = applyAndSaveAccentColor(hex);
    setAccentColor(applied);
  };

  const handleChangeThemeMode = (mode: ThemeMode) => {
    const applied = applyAndSaveThemeMode(mode);
    setThemeMode(applied);
  };

  const handleInstallClick = async () => {
    closeMegaMenuNow();
    const activePrompt = deferredPrompt || window.__deferredPwaInstallPrompt || null;
    if (activePrompt) {
      try {
        await activePrompt.prompt();
        const { outcome } = await activePrompt.userChoice;
        if (outcome === 'accepted') {
          setIsInstalled(true);
          setDeferredPrompt(null);
          setShowInstallGuide(false);
          window.__deferredPwaInstallPrompt = null;
        }
        return;
      } catch {
        // Fall through to guided instructions modal if native prompt fails
      }
    }
    setShowInstallGuide(true);
  };

  const handleLink = (view: ActiveSection, anchor?: string) => {
    closeMegaMenuNow();
    onNavigateView(view, anchor);
  };

  const handleOpenLeagueTarget = (
    slug?: string,
    tab?: 'standings' | 'fixtures' | 'scorers',
    query?: string
  ) => {
    closeMegaMenuNow();
    if (onOpenKtffLeague) {
      onOpenKtffLeague(slug, tab, query);
    } else {
      onNavigateView('ktff');
    }
  };

  const lockMobileMenuHeader = megaMenuOpen && isMobileViewport;

  return (
    <>
      {lockMobileMenuHeader && (
        <>
          <div aria-hidden="true" className="lg:hidden h-[56px] sm:h-[64px] md:h-[72px]" />
          <div
            aria-hidden="true"
            onClick={closeMegaMenuNow}
            className="lg:hidden fixed inset-0 z-40 bg-black/65 backdrop-blur-xs overscroll-none touch-none"
          />
        </>
      )}
      <header
        ref={headerRef}
        className={`${
          lockMobileMenuHeader
            ? 'fixed top-[env(safe-area-inset-top)] sm:top-0 left-0 right-0 z-50'
            : 'sticky top-[env(safe-area-inset-top)] sm:top-0 z-40'
        } border-b border-[var(--border-subtle)] bg-[var(--bg-category-bar)] transition-colors`}
      >
        <div className="site-container h-[56px] sm:h-[64px] md:h-[72px] flex items-center justify-between gap-3 lg:gap-6">
          {/* Left Zone: Official brand logo only */}
          <div className="flex items-center shrink-0">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                handleLink('storefront', 'top');
              }}
              aria-label={`CegaAjans Photography ${t('navHome')}`}
              className="inline-flex items-center shrink-0 rounded-xl bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-accent"
            >
              <img
                src="/assets/cegaajans-logo-2026.webp"
                alt="CegaAjans Photography"
                width={512}
                height={172}
                loading="eager"
                fetchPriority="high"
                decoding="sync"
                className="relative z-10 block h-7 w-[76px] sm:w-auto sm:h-10 md:h-11 lg:h-12 object-contain transform-gpu"
              />
            </a>
          </div>

          {/* Right Zone: Hızlı Menü -> TR/EN -> Settings -> Search Bar -> Cart (away from Logo, near Search) */}
          <div className="flex flex-1 min-w-0 items-center justify-end gap-1.5 sm:gap-2">
            {/* Unified Hızlı Menü Trigger (Desktop + Mobile, text + chevron only — no left icon) */}
            <nav
              aria-label={lang === 'en' ? 'Quick menu navigation' : 'Hızlı menü'}
              className="flex items-center shrink-0"
            >
              <div
                onMouseEnter={() => {
                  if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                    openMegaMenuNow();
                  }
                }}
                onMouseLeave={() => {
                  if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                    scheduleCloseMegaMenu();
                  }
                }}
                className="relative flex items-center shrink-0"
              >
                <button
                  type="button"
                  aria-expanded={megaMenuOpen}
                  aria-haspopup="true"
                  onClick={() => setMegaMenuOpen((prev) => !prev)}
                  className={`inline-flex items-center justify-center gap-1.5 sm:gap-2 h-8 sm:h-9 lg:h-10 px-3 sm:px-3.5 lg:px-4 rounded-xl border text-xs lg:text-[13px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    megaMenuOpen || activeView !== 'storefront'
                      ? 'border-[var(--accent)]/50 bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:border-[var(--accent)]/60 hover:text-[var(--accent-text)]'
                  }`}
                >
                  <span className="lg:hidden">{lang === 'en' ? 'Menu' : 'Menü'}</span>
                  <span className="hidden lg:inline">{lang === 'en' ? 'Quick Menu' : 'Hızlı Menü'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[var(--text-muted)] shrink-0 transition-transform duration-150 ${
                      megaMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>
            </nav>

            {activeView !== 'storefront' && (
              <button
                type="button"
                onClick={() => handleLink('storefront', 'top')}
                className="hidden xl:inline-flex items-center gap-1.5 h-10 px-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-main)] whitespace-nowrap shrink-0 transition-colors hover:border-[var(--accent)]/60 hover:text-[var(--accent)] cursor-pointer"
              >
                <Home className="w-3.5 h-3.5 shrink-0" />
                <span>{t('navHome')}</span>
              </button>
            )}

            {onOpenGlobalSearch && (
              <>
                {/* Desktop Search Box */}
                <button
                  type="button"
                  onClick={() => {
                    closeMegaMenuNow();
                    onOpenGlobalSearch();
                  }}
                  aria-label={lang === 'en' ? 'Global search (Ctrl+K)' : 'Küresel arama (Ctrl+K)'}
                  title={lang === 'en' ? 'Search (Ctrl+K)' : 'Ara (Ctrl+K)'}
                  className="hidden lg:inline-flex w-60 xl:w-80 items-center justify-between gap-2.5 h-10 px-3.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60 text-[13px] text-[var(--text-muted)] hover:text-[var(--text-main)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Search className="w-4 h-4 shrink-0 text-[var(--accent)]" />
                    <span className="truncate">
                      {lang === 'en'
                        ? 'Search team, league, album...'
                        : 'Takım, lig, albüm veya haber ara...'}
                    </span>
                  </span>
                  <kbd className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-[var(--bg-category-bar)] border border-[var(--border-subtle)] text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                    Ctrl K
                  </kbd>
                </button>

                {/* Mobile Search Button */}
                <button
                  type="button"
                  onClick={() => {
                    closeMegaMenuNow();
                    onOpenGlobalSearch();
                  }}
                  aria-label={lang === 'en' ? 'Search' : 'Ara'}
                  title={lang === 'en' ? 'Search' : 'Ara'}
                  className="lg:hidden inline-flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)]/60 text-[var(--text-main)] transition-colors shrink-0 cursor-pointer"
                >
                  <Search className="w-4 h-4 shrink-0" />
                </button>
              </>
            )}

            {/* Desktop TR/EN toggle placed directly to the left of Settings (on mobile kept inside Settings) */}
            <div
              role="group"
              aria-label={t('settingsLanguageTitle')}
              className="hidden lg:inline-flex items-center gap-1 p-0.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] h-10 shrink-0"
            >
              <button
                type="button"
                onClick={() => setLang('tr')}
                aria-label="Türkçe"
                title="Türkçe"
                aria-pressed={lang === 'tr'}
                className={`px-2.5 h-full rounded-lg text-[11px] font-bold tracking-tight flex items-center justify-center transition-colors duration-150 touch-manipulation select-none cursor-pointer ${
                  lang === 'tr'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                TR
              </button>
              <button
                type="button"
                onClick={() => setLang('en')}
                aria-label="English"
                title="English"
                aria-pressed={lang === 'en'}
                className={`px-2.5 h-full rounded-lg text-[11px] font-bold tracking-tight flex items-center justify-center transition-colors duration-150 touch-manipulation select-none cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-text)]'
                    : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                EN
              </button>
            </div>

            {/* Settings Button (Desktop + Mobile; Light/Dark mode & language inside Settings) */}
            <button
              type="button"
              onClick={() => {
                closeMegaMenuNow();
                setSettingsModalOpen(true);
              }}
              aria-label={t('navSettings')}
              title={t('navSettings')}
              className="flex w-8 h-8 sm:w-9 sm:h-9 lg:w-10 lg:h-10 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] items-center justify-center text-[var(--text-main)] hover:border-[var(--accent)]/60 hover:text-[var(--accent)] transition-colors touch-manipulation select-none shrink-0 cursor-pointer"
            >
              <Settings className="w-4 h-4 shrink-0" />
            </button>

            <button
              type="button"
              onClick={onOpenCart}
              className="inline-flex items-center gap-1.5 sm:gap-2 h-8 sm:h-9 lg:h-10 px-2.5 sm:px-3.5 lg:px-4 rounded-xl bg-[var(--accent)] text-[#141820] text-[11px] sm:text-xs lg:text-[13px] font-bold tracking-tight hover:opacity-90 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <ShoppingBag className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
              <span className="tabular-nums">
                <span className="hidden sm:inline">{t('navMyCart')} </span>({cartCount})
              </span>
            </button>
          </div>
        </div>

        {/* Unified "Hızlı Menü" Panel for BOTH Desktop (hover/click) & Mobile (tap) */}
        {megaMenuOpen && (
          <div
            onMouseEnter={() => {
              if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                openMegaMenuNow();
              }
            }}
            onMouseLeave={() => {
              if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                scheduleCloseMegaMenu();
              }
            }}
            className="absolute left-0 right-0 top-full z-50 pt-1.5"
          >
            <div className="site-container">
              <div className="rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden max-h-[calc(100dvh-70px)] lg:max-h-[82vh] overflow-y-auto overscroll-contain touch-pan-y">
                {activeView !== 'storefront' && (
                  <div className="xl:hidden px-4 py-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-category-bar)]/70">
                    <button
                      type="button"
                      onClick={() => handleLink('storefront', 'top')}
                      className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-main)] hover:text-[var(--accent-text)] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-2">
                        <Home className="w-3.5 h-3.5 text-[var(--accent)]" />
                        <span>{t('navHome')}</span>
                      </span>
                      <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-subtle)]">
                  {/* Column 1: Ligler & Puan Durumu */}
                  <div className="lg:col-span-4 p-4 sm:p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2.5 sm:mb-3">
                      {lang === 'en' ? 'Leagues & Standings' : 'Ligler & Puan Durumu'}
                    </p>
                    <div className="grid grid-cols-2 lg:grid-cols-1 gap-1">
                      {MEGA_MENU_POPULAR_LEAGUES.map((league) => (
                        <button
                          key={league.slug}
                          type="button"
                          onClick={() => handleOpenLeagueTarget(league.slug, 'standings')}
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left text-xs sm:text-[13px] font-semibold text-[var(--text-main)] hover:bg-[var(--bg-category-bar)] hover:text-[var(--accent-text)] transition-colors group cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <LeagueLogoBadge
                              slug={league.slug}
                              name={league.name}
                              sizeClassName="w-5 h-5 sm:w-6 sm:h-6"
                            />
                            <span className="truncate">
                              {lang === 'en' ? league.enName : league.name}
                            </span>
                          </span>
                          <ChevronRight className="hidden lg:block w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Column 2: Öne Çıkan Takımlar */}
                  <div className="lg:col-span-4 p-4 sm:p-5">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2.5 sm:mb-3">
                      {lang === 'en' ? 'Featured Clubs' : 'Öne Çıkan Takımlar'}
                    </p>
                    <div className="grid grid-cols-2 lg:grid-cols-1 gap-1">
                      {featuredTeams.map((team) => (
                        <button
                          key={team.name}
                          type="button"
                          onClick={() =>
                            handleOpenLeagueTarget(
                              team.leagueSlug || 'aksa-super-lig-163',
                              'standings',
                              team.name
                            )
                          }
                          className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-left hover:bg-[var(--bg-category-bar)] transition-colors group cursor-pointer"
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <span className="w-5 h-5 sm:w-6 sm:h-6 rounded-full bg-white border border-[var(--border-subtle)] p-0.5 flex items-center justify-center shrink-0">
                              <TeamLogo
                                src={team.logoUrl}
                                alt={team.name}
                                imgClassName="w-full h-full object-contain rounded-full"
                                shieldClassName="w-3.5 h-3.5 text-zinc-400"
                              />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-xs sm:text-[13px] font-semibold text-[var(--text-main)] group-hover:text-[var(--accent-text)] truncate">
                                {team.name}
                              </span>
                              {team.leagueName && (
                                <span className="hidden sm:block text-[10.5px] text-[var(--text-muted)] truncate">
                                  {team.leagueName}
                                </span>
                              )}
                            </span>
                          </span>
                          <ChevronRight className="hidden lg:block w-3.5 h-3.5 text-[var(--text-muted)] opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Column 3: Albümler, Haberler, Araçlar + Favori Takımım */}
                  <div className="lg:col-span-4 p-4 sm:p-5 bg-[var(--bg-category-bar)]/45 flex flex-col justify-between">
                    <div>
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--text-muted)] mb-2.5 sm:mb-3">
                        {lang === 'en' ? 'Media, News & Tools' : 'Albümler, Haberler & Araçlar'}
                      </p>
                      <div className="space-y-1.5">
                        <button
                          type="button"
                          onClick={() => handleLink('albums')}
                          className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--bg-surface)] text-left transition-colors cursor-pointer"
                        >
                          <span className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--accent-text)] flex items-center justify-center shrink-0">
                            <Images className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-[var(--text-main)]">
                              {t('navAlbumsPage')}
                            </span>
                            <span className="block text-[11px] text-[var(--text-muted)] truncate">
                              {lang === 'en'
                                ? 'Match photo galleries & archive'
                                : 'Saha kenarından tüm maç albümleri'}
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleLink('news')}
                          className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--bg-surface)] text-left transition-colors cursor-pointer"
                        >
                          <span className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-emerald-500 flex items-center justify-center shrink-0">
                            <Newspaper className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-[var(--text-main)]">
                              {t('navNews')}
                            </span>
                            <span className="block text-[11px] text-[var(--text-muted)] truncate">
                              {lang === 'en'
                                ? 'Latest KKTC football coverage'
                                : 'Kıbrıs futbolundan güncel spor haberleri'}
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenLeagueTarget('aksa-super-lig-163', 'scorers')}
                          className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--bg-surface)] text-left transition-colors cursor-pointer"
                        >
                          <span className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-amber-500 flex items-center justify-center shrink-0">
                            <Award className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-[var(--text-main)]">
                              {lang === 'en' ? 'Top Scorers' : 'Gol Krallığı'}
                            </span>
                            <span className="block text-[11px] text-[var(--text-muted)] truncate">
                              {lang === 'en'
                                ? 'Season goal leaders across leagues'
                                : 'Liglerin güncel gol krallığı tablosu'}
                            </span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenLeagueTarget('aksa-super-lig-163', 'fixtures')}
                          className="w-full flex items-center gap-3 p-2 rounded-xl hover:bg-[var(--bg-surface)] text-left transition-colors cursor-pointer"
                        >
                          <span className="w-8 h-8 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-red-500 flex items-center justify-center shrink-0">
                            <MapPin className="w-4 h-4" />
                          </span>
                          <span className="min-w-0">
                            <span className="block text-[13px] font-semibold text-[var(--text-main)]">
                              {lang === 'en' ? 'Stadiums & Fixtures' : 'Saha Konumları & Fikstür'}
                            </span>
                            <span className="block text-[11px] text-[var(--text-muted)] truncate">
                              {lang === 'en'
                                ? 'Match schedule & pitch map links'
                                : 'Haftalık fikstür ve saha konumları'}
                            </span>
                          </span>
                        </button>

                        {onOpenTeamCompare && (
                          <button
                            type="button"
                            onClick={() => {
                              closeMegaMenuNow();
                              onOpenTeamCompare();
                            }}
                            className="mt-1 w-full flex items-center gap-3 p-2.5 rounded-xl border border-[var(--accent)]/40 bg-[var(--accent-soft)] hover:border-[var(--accent)] text-left transition-colors cursor-pointer"
                          >
                            <span className="w-8 h-8 rounded-lg bg-[var(--accent)] text-[#141820] flex items-center justify-center shrink-0">
                              <ArrowLeftRight className="w-4 h-4" />
                            </span>
                            <span className="min-w-0">
                              <span className="block text-[13px] font-bold text-[var(--accent-text)]">
                                {lang === 'en' ? 'Compare Two Teams' : 'Takım Karşılaştır'}
                              </span>
                              <span className="block text-[11px] text-[var(--text-muted)] truncate">
                                {lang === 'en'
                                  ? 'Form, rank & H2H history'
                                  : 'İstediğin iki takımı yan yana kıyasla'}
                              </span>
                            </span>
                          </button>
                        )}

                        {/* Compact Favorite Team button placed directly below Compare Teams on both Desktop & Mobile */}
                        {onSelectFavoriteTeam && availableFavoriteTeams.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              closeMegaMenuNow();
                              setFavoritePickerOpen(true);
                            }}
                            className="w-full flex items-center justify-between gap-2.5 p-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 hover:border-amber-400 text-left transition-colors cursor-pointer"
                          >
                            <span className="flex items-center gap-3 min-w-0">
                              {favoriteTeam ? (
                                <span className="w-8 h-8 rounded-lg bg-white border border-amber-400/50 p-1 flex items-center justify-center shrink-0">
                                  <TeamLogo
                                    src={selectedFavoriteOption?.logoUrl}
                                    alt={favoriteTeam}
                                    imgClassName="w-full h-full object-contain rounded-full"
                                    shieldClassName="w-4 h-4 text-amber-500"
                                  />
                                </span>
                              ) : (
                                <span className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
                                  <Star className="w-4 h-4 text-amber-500" />
                                </span>
                              )}
                              <span className="min-w-0">
                                <span className="block text-[13px] font-bold text-[var(--text-main)] truncate">
                                  {favoriteTeam || t('favoriteTeam')}
                                </span>
                                <span className="block text-[11px] text-[var(--text-muted)] truncate">
                                  {favoriteTeam
                                    ? lang === 'en'
                                      ? 'Your pinned club · Change'
                                      : 'Favori kulübünüz · Değiştir'
                                    : lang === 'en'
                                      ? 'Pin club scores & alerts'
                                      : 'Skorları ve bildirimleri öne al'}
                                </span>
                              </span>
                            </span>
                            <ChevronRight className="w-4 h-4 text-amber-500 shrink-0" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </header>

      <ThemeSettingsModal
        open={settingsModalOpen}
        currentColor={accentColor}
        themeMode={themeMode}
        allMatchNotificationsEnabled={allMatchNotificationsEnabled}
        activeReminderCount={activeReminderCount}
        totalTrackableMatchesCount={totalTrackableMatchesCount}
        onSelectColor={handleSelectAccentColor}
        onChangeThemeMode={handleChangeThemeMode}
        onToggleAllMatchNotifications={onToggleAllMatchNotifications}
        showInstallSection={!isInstalled}
        onInstallApp={handleInstallClick}
        onClose={() => setSettingsModalOpen(false)}
      />

      {onSelectFavoriteTeam && (
        <FavoriteTeamPickerModal
          open={favoritePickerOpen}
          favoriteTeam={favoriteTeam}
          teams={availableFavoriteTeams}
          onSelectTeam={onSelectFavoriteTeam}
          onClose={() => setFavoritePickerOpen(false)}
        />
      )}

      {showInstallGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto"
          onClick={() => setShowInstallGuide(false)}
        >
          <div
            className="w-full max-w-sm max-h-[90dvh] overflow-y-auto my-auto rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#191B22] p-5 sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src="/assets/aistudio/app-icon-192-v3.png"
                  alt="CegaAjans"
                  className="w-10 h-10 rounded-xl border border-zinc-200 dark:border-zinc-700 shrink-0"
                />
                <div>
                  <h3 className="text-base font-bold text-zinc-950 dark:text-white leading-tight">
                    {lang === 'en' ? 'Install CegaAjans App' : "CegaAjans Uygulamasını Yükle"}
                  </h3>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-300 mt-0.5">
                    {lang === 'en'
                      ? 'Fast access from your home screen'
                      : 'Ana ekranınızdan tek dokunuşla hızlı erişim'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                aria-label={t('close')}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 dark:text-zinc-300 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isInAppBrowser && (
              <div className="mt-4 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                {lang === 'en'
                  ? 'You are viewing inside an in-app browser. Open this link in Safari or Chrome from the top-right menu to install.'
                  : 'Uygulama içi tarayıcıdasınız. Yüklemek için sağ üst menüden sayfayı Chrome veya Safari tarayıcısında açın.'}
              </div>
            )}

            {isIOS ? (
              <ol className="mt-4 space-y-2.5 text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">
                <li className="flex items-start gap-2.5 rounded-xl bg-zinc-100/80 dark:bg-[#222530] border border-transparent dark:border-zinc-700/60 p-3">
                  <span className="w-5 h-5 rounded-full bg-accent text-accent-fg font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    {lang === 'en' ? (
                      <>
                        Tap the <Share className="inline w-3.5 h-3.5 text-accent mx-0.5 -mt-0.5" />{' '}
                        <strong>Share</strong> button in Safari&apos;s bottom bar.
                      </>
                    ) : (
                      <>
                        Safari alt çubuğundaki{' '}
                        <Share className="inline w-3.5 h-3.5 text-accent mx-0.5 -mt-0.5" />{' '}
                        <strong>Paylaş</strong> butonuna dokunun.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-zinc-100/80 dark:bg-[#222530] border border-transparent dark:border-zinc-700/60 p-3">
                  <span className="w-5 h-5 rounded-full bg-accent text-accent-fg font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    {lang === 'en' ? (
                      <>
                        Scroll down and tap <strong>Add to Home Screen</strong>, then{' '}
                        <strong>Add</strong>.
                      </>
                    ) : (
                      <>
                        Açılan menüden <strong>Ana Ekrana Ekle</strong> seçeneğine ve ardından{' '}
                        <strong>Ekle</strong> butonuna dokunun.
                      </>
                    )}
                  </span>
                </li>
              </ol>
            ) : (
              <ol className="mt-4 space-y-2.5 text-xs text-zinc-700 dark:text-zinc-200 leading-relaxed">
                <li className="flex items-start gap-2.5 rounded-xl bg-zinc-100/80 dark:bg-[#222530] border border-transparent dark:border-zinc-700/60 p-3">
                  <span className="w-5 h-5 rounded-full bg-accent text-accent-fg font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    {lang === 'en' ? (
                      <>
                        Tap the{' '}
                        <MoreVertical className="inline w-3.5 h-3.5 text-accent mx-0.5 -mt-0.5" />{' '}
                        menu icon at the top-right corner of your browser.
                      </>
                    ) : (
                      <>
                        Tarayıcınızın sağ üst köşesindeki{' '}
                        <MoreVertical className="inline w-3.5 h-3.5 text-accent mx-0.5 -mt-0.5" />{' '}
                        menü simgesine dokunun.
                      </>
                    )}
                  </span>
                </li>
                <li className="flex items-start gap-2.5 rounded-xl bg-zinc-100/80 dark:bg-[#222530] border border-transparent dark:border-zinc-700/60 p-3">
                  <span className="w-5 h-5 rounded-full bg-accent text-accent-fg font-bold text-[11px] flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    {lang === 'en' ? (
                      <>
                        Tap <strong>Install app</strong> or <strong>Add to Home screen</strong> and
                        confirm.
                      </>
                    ) : (
                      <>
                        <strong>Uygulamayı yükle</strong> veya <strong>Ana ekrana ekle</strong>{' '}
                        seçeneğine dokunup onaylayın.
                      </>
                    )}
                  </span>
                </li>
              </ol>
            )}

            <div className="mt-4 flex items-center gap-2">
              {deferredPrompt && (
                <button
                  type="button"
                  onClick={handleInstallClick}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl bg-accent py-2.5 text-xs font-bold text-accent-fg hover:bg-accent-hover cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>{t('navInstallApp')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowInstallGuide(false)}
                className={`${
                  deferredPrompt
                    ? 'px-4 bg-zinc-200 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-100'
                    : 'w-full bg-accent text-accent-fg'
                } rounded-xl py-2.5 text-xs font-bold cursor-pointer`}
              >
                {t('settingsDone')}
              </button>
            </div>
          </div>
        </div>
      )}

    </>
  );
});

