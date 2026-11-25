import React, { useEffect, useState } from 'react';
import {
  Download,
  Home,
  Images,
  Menu,
  Moon,
  MoreVertical,
  Newspaper,
  Settings,
  Share,
  ShoppingBag,
  Smartphone,
  Star,
  Sun,
  Trophy,
  X,
} from 'lucide-react';
import type { ContactSettings } from '../types';
import {
  isFavoriteTeamMatchName,
  type FavoriteTeamOption,
} from '../utils/favoriteTeam';
import {
  applyAndSaveAccentColor,
  applyAndSaveThemeMode,
  loadSavedAccentColor,
  loadSavedThemeMode,
  type ThemeMode,
} from '../utils/themeSettings';
import { useLanguage } from '../lib/i18n';
import { FavoriteTeamPickerModal } from './FavoriteTeamPickerModal';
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
}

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

export const Navbar: React.FC<NavbarProps> = ({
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
}) => {
  const { lang, t } = useLanguage();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(() =>
    typeof window !== 'undefined' ? window.__deferredPwaInstallPrompt ?? null : null
  );
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const [showInstallGuide, setShowInstallGuide] = useState(false);
  const [mobileBarDismissed, setMobileBarDismissed] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);
  const [favoritePickerOpen, setFavoritePickerOpen] = useState(false);
  const [accentColor, setAccentColor] = useState<string>(() => loadSavedAccentColor());
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadSavedThemeMode());

  const isDark = themeMode === 'dark';
  const selectedFavoriteOption = favoriteTeam
    ? availableFavoriteTeams.find((item) => isFavoriteTeamMatchName(item.name, favoriteTeam))
    : undefined;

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

  const handleToggleThemeMode = () => {
    handleChangeThemeMode(isDark ? 'light' : 'dark');
  };

  const handleInstallClick = async () => {
    setMobileOpen(false);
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
    setMobileOpen(false);
    onNavigateView(view, anchor);
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-zinc-200 dark:border-zinc-800/90 bg-white/92 dark:bg-[#050505]/92 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 lg:px-8 h-16 sm:h-[74px] flex items-center justify-between gap-1.5 sm:gap-4 lg:gap-6">
        {/* Zone 1: Official brand logo */}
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
            decoding="async"
            className="h-8 sm:h-12 md:h-14 w-auto object-contain"
          />
        </a>

        {/* Zone 2: Single-line navigation links */}
        <nav
          aria-label="Ana gezinme"
          className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium text-zinc-700 dark:text-zinc-300"
        >
          <button
            type="button"
            onClick={() => handleLink('storefront', 'top')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-accent cursor-pointer ${
              activeView === 'storefront'
                ? 'text-zinc-950 dark:text-accent font-semibold underline decoration-accent decoration-2 underline-offset-4 dark:no-underline'
                : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Home className="w-4 h-4 text-accent" />
            <span>{t('navHome')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleLink('albums')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-accent cursor-pointer ${
              activeView === 'albums'
                ? 'text-zinc-950 dark:text-accent font-semibold underline decoration-accent decoration-2 underline-offset-4 dark:no-underline'
                : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Images className="w-4 h-4 text-accent" />
            <span>{t('navAlbums')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleLink('news')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-accent cursor-pointer ${
              activeView === 'news'
                ? 'text-zinc-950 dark:text-accent font-semibold underline decoration-accent decoration-2 underline-offset-4 dark:no-underline'
                : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Newspaper className="w-4 h-4 text-accent" />
            <span>{t('navNews')}</span>
          </button>

          <button
            type="button"
            onClick={() => handleLink('ktff')}
            className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors hover:text-accent cursor-pointer ${
              activeView === 'ktff'
                ? 'text-zinc-950 dark:text-accent font-semibold underline decoration-accent decoration-2 underline-offset-4 dark:no-underline'
                : 'text-zinc-700 dark:text-zinc-300'
            }`}
          >
            <Trophy className="w-4 h-4 text-accent" />
            <span>{t('navLeaguesStandings')}</span>
          </button>
        </nav>

        {/* Zone 3: Single-Tap Theme Icon + Favorite Team + Settings + Install App + Cart */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleThemeMode}
            aria-label={isDark ? t('settingsLightMode') : t('settingsDarkMode')}
            title={isDark ? t('settingsLightMode') : t('settingsDarkMode')}
            className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center active:scale-90 transition-all duration-150 touch-manipulation select-none shrink-0 cursor-pointer ${
              isDark
                ? 'border-amber-400/50 bg-[#1A1C24] text-amber-300 hover:border-amber-400 hover:bg-amber-400/15 shadow-[0_0_12px_rgba(242,183,5,0.14)]'
                : 'border-zinc-300 bg-zinc-100 text-zinc-800 hover:border-accent hover:bg-zinc-200/80'
            }`}
          >
            {isDark ? (
              <Sun className="w-4 h-4 transition-transform duration-200" />
            ) : (
              <Moon className="w-4 h-4 transition-transform duration-200" />
            )}
          </button>

          {onSelectFavoriteTeam && availableFavoriteTeams.length > 0 && (
            <button
              type="button"
              onClick={() => setFavoritePickerOpen(true)}
              aria-label={
                favoriteTeam ? `${t('favoriteTeam')}: ${favoriteTeam}` : t('selectFavoriteTeam')
              }
              title={
                favoriteTeam ? `${t('favoriteTeam')}: ${favoriteTeam}` : t('selectFavoriteTeam')
              }
              className={`inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2 sm:px-2.5 md:px-2 lg:px-3 rounded-lg border text-xs font-bold active:scale-95 transition-all duration-100 touch-manipulation select-none shrink-0 cursor-pointer ${
                favoriteTeam
                  ? 'border-amber-500/60 bg-amber-500/12 dark:bg-amber-500/15 text-zinc-950 dark:text-white hover:border-amber-400'
                  : 'border-amber-500/45 dark:border-amber-400/45 bg-amber-500/10 dark:bg-[#1A1C24] text-zinc-900 dark:text-zinc-100 hover:border-accent hover:text-accent'
              }`}
            >
              {favoriteTeam ? (
                <TeamLogo
                  src={selectedFavoriteOption?.logoUrl}
                  alt={favoriteTeam}
                  imgClassName="w-4 h-4 sm:w-5 sm:h-5 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                  shieldClassName="w-4 h-4 text-amber-500 shrink-0"
                />
              ) : (
                <Star className="w-4 h-4 text-amber-500 fill-amber-400 shrink-0" />
              )}
              <span className="hidden sm:inline md:hidden lg:inline max-w-[105px] xl:max-w-[135px] truncate">
                {favoriteTeam || t('favoriteTeam')}
              </span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setSettingsModalOpen(true)}
            aria-label={t('navSettings')}
            title={t('navSettings')}
            className="inline-flex items-center justify-center gap-1.5 h-8 sm:h-9 px-2 sm:px-2.5 md:px-2 lg:px-3 rounded-lg border border-zinc-300 dark:border-zinc-700/90 bg-zinc-100 dark:bg-[#1A1C24] text-xs font-bold text-zinc-800 dark:text-zinc-100 hover:border-accent/60 hover:text-accent active:scale-95 transition-all duration-100 touch-manipulation select-none shrink-0 cursor-pointer"
          >
            <Settings className="w-4 h-4 text-accent shrink-0" />
            <span className="hidden sm:inline md:hidden lg:inline">{t('navSettings')}</span>
          </button>

          {!isInstalled && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="hidden md:inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-zinc-300 dark:border-zinc-700/90 bg-zinc-100 dark:bg-[#1A1C24] text-xs font-bold text-zinc-800 dark:text-zinc-100 hover:border-accent/50 hover:text-accent active:scale-95 transition-all duration-100 touch-manipulation select-none whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-accent shrink-0" />
              <span>{t('navInstallApp')}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-1 sm:gap-2 h-8 sm:h-9 px-2.5 sm:px-4 rounded-lg bg-accent text-accent-fg text-[11px] sm:text-xs font-bold tracking-tight hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ShoppingBag className="w-3.5 h-3.5 shrink-0" strokeWidth={2.2} />
            <span className="tabular-nums">
              {t('navMyCart')} ({cartCount})
            </span>
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? t('navCloseMenu') : t('navOpenMenu')}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden w-8 h-8 sm:w-9 sm:h-9 flex items-center justify-center rounded-lg border border-zinc-300 dark:border-zinc-700/90 text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white hover:border-zinc-400 dark:hover:border-zinc-600 shrink-0 cursor-pointer"
          >
            {mobileOpen ? <X className="w-4 h-4 sm:w-5 sm:h-5" /> : <Menu className="w-4 h-4 sm:w-5 sm:h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#15171E] px-6 py-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => handleLink('storefront', 'top')}
            className="py-2 inline-flex items-center gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
          >
            <Home className="w-4 h-4 text-accent" />
            <span>{t('navHome')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink('albums')}
            className="py-2 inline-flex items-center gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
          >
            <Images className="w-4 h-4 text-accent" />
            <span>{t('navAlbumsPage')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink('news')}
            className="py-2 inline-flex items-center gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
          >
            <Newspaper className="w-4 h-4 text-accent" />
            <span>{t('navNews')}</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink('ktff')}
            className="py-2 inline-flex items-center gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-accent" />
            <span>{t('navLeaguesStandingsFull')}</span>
          </button>

          <div className="my-1 border-t border-zinc-200 dark:border-zinc-800 pt-2 space-y-1">
            {onSelectFavoriteTeam && availableFavoriteTeams.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setMobileOpen(false);
                  setFavoritePickerOpen(true);
                }}
                className="w-full py-2 inline-flex items-center justify-between gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
              >
                <span className="inline-flex items-center gap-2.5 min-w-0">
                  {favoriteTeam ? (
                    <TeamLogo
                      src={selectedFavoriteOption?.logoUrl}
                      alt={favoriteTeam}
                      imgClassName="w-4 h-4 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                      shieldClassName="w-4 h-4 text-amber-500 shrink-0"
                    />
                  ) : (
                    <Star className="w-4 h-4 text-amber-500 fill-amber-400 shrink-0" />
                  )}
                  <span className="truncate">{favoriteTeam || t('favoriteTeam')}</span>
                </span>
                <span className="text-[11px] font-semibold text-amber-500 shrink-0">
                  {favoriteTeam ? t('changeFavoriteTeam') : t('selectFavoriteTeam')}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setSettingsModalOpen(true);
              }}
              className="w-full py-2 inline-flex items-center justify-between gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Settings className="w-4 h-4 text-accent" />
                <span>{t('navSettings')}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="px-1.5 py-0.5 rounded bg-zinc-200/80 dark:bg-zinc-800 font-mono text-[10px] font-bold uppercase">
                  {lang}
                </span>
                <span
                  className="w-3 h-3 rounded-full border border-black/20 dark:border-white/25"
                  style={{ backgroundColor: accentColor }}
                />
              </span>
            </button>
          </div>

          {!isInstalled && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="mt-1 py-2.5 px-3 rounded-xl border border-accent/40 bg-accent/10 inline-flex items-center gap-2.5 text-sm font-bold text-accent text-left active:scale-95 transition-transform touch-manipulation cursor-pointer"
            >
              <Download className="w-4 h-4 text-accent shrink-0" />
              <span>{t('navInstallAppFull')}</span>
            </button>
          )}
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
        favoriteTeam={favoriteTeam}
        availableFavoriteTeams={availableFavoriteTeams}
        onSelectFavoriteTeam={onSelectFavoriteTeam}
        onSelectColor={handleSelectAccentColor}
        onChangeThemeMode={handleChangeThemeMode}
        onToggleAllMatchNotifications={onToggleAllMatchNotifications}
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 dark:bg-black/80 backdrop-blur-xs p-4 overflow-y-auto"
          onClick={() => setShowInstallGuide(false)}
        >
          <div
            className="w-full max-w-sm max-h-[90dvh] overflow-y-auto my-auto rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#191B22] p-5 sm:p-6 shadow-2xl"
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

      {/* Mobile dedicated install strip (non-sticky: scrolls away naturally so only the main navbar stays fixed) */}
      {!isInstalled && !mobileBarDismissed && (
        <div className="md:hidden border-b border-zinc-200/80 dark:border-zinc-700/80 bg-zinc-50/95 dark:bg-[#14161D]/95 px-3.5 py-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/assets/aistudio/app-icon-192-v3.png"
              alt="CegaAjans"
              className="w-6 h-6 rounded-md object-cover border border-zinc-300 dark:border-zinc-700 shrink-0"
            />
            <span className="text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 truncate">
              {lang === 'en' ? 'CegaAjans Mobile App' : 'CegaAjans Mobil Uygulama'}
            </span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleInstallClick}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-[11px] font-bold tracking-tight hover:bg-accent-hover active:scale-95 transition-all duration-100 touch-manipulation select-none whitespace-nowrap cursor-pointer shadow-xs"
            >
              <Download className="w-3.5 h-3.5 shrink-0" />
              <span>{t('navInstallApp')}</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileBarDismissed(true)}
              aria-label={t('close')}
              className="p-1 rounded-md text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
};
