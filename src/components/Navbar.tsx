import React, { useEffect, useState } from 'react';
import {
  Download,
  Home,
  Images,
  Menu,
  Moon,
  Newspaper,
  Palette,
  ShoppingBag,
  Sun,
  Trophy,
  X,
} from 'lucide-react';
import type { ContactSettings } from '../types';
import {
  applyAndSaveAccentColor,
  applyAndSaveThemeMode,
  loadSavedAccentColor,
  loadSavedThemeMode,
  type ThemeMode,
} from '../utils/themeSettings';
import { ThemeSettingsModal } from './ThemeSettingsModal';

export type ActiveSection = 'storefront' | 'albums' | 'ktff' | 'news' | 'studio';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

interface NavbarProps {
  activeView: ActiveSection;
  onNavigateView: (view: ActiveSection, anchor?: string) => void;
  cartCount: number;
  onOpenCart: () => void;
  contactSettings?: ContactSettings;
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
}) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [accentColor, setAccentColor] = useState<string>(() => loadSavedAccentColor());
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => loadSavedThemeMode());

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
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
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
    handleChangeThemeMode(themeMode === 'dark' ? 'light' : 'dark');
  };

  const handleInstallClick = async () => {
    setMobileOpen(false);
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
    } else if (isIOS) {
      setShowIOSGuide(true);
    }
  };

  const handleLink = (view: ActiveSection, anchor?: string) => {
    setMobileOpen(false);
    onNavigateView(view, anchor);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-zinc-200 dark:border-zinc-800/90 bg-white/92 dark:bg-[#050505]/92 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 sm:h-[74px] flex items-center justify-between gap-3 sm:gap-6">
        {/* Zone 1: Official brand logo */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            handleLink('storefront', 'top');
          }}
          aria-label="CegaAjans Photography Ana Sayfa"
          className="inline-flex items-center shrink-0 rounded-xl bg-transparent p-0 focus-visible:outline-2 focus-visible:outline-accent"
        >
          <img
            src="/assets/aistudio/LOGO_KOPYA_G_LGEL__9f2929be.png"
            alt="CegaAjans Photography"
            loading="eager"
            decoding="async"
            className="h-9 sm:h-12 md:h-14 w-auto object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.22)] dark:drop-shadow-none"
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
            <span>Ana Sayfa</span>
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
            <span>Albümler</span>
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
            <span>Ligler &amp; Puan</span>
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
            <span>Haberler</span>
          </button>
        </nav>

        {/* Zone 3: Quick Light/Dark Toggle + Theme Customization + Primary CTA */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleToggleThemeMode}
            aria-label={themeMode === 'dark' ? 'Aydınlık moda geç' : 'Karanlık moda geç'}
            title={themeMode === 'dark' ? 'Aydınlık Moda Geç' : 'Karanlık Moda Geç'}
            className="inline-flex items-center justify-center p-2 rounded-lg border border-zinc-300 dark:border-zinc-800 bg-zinc-100 dark:bg-[#121216] text-zinc-700 dark:text-zinc-200 hover:border-accent/60 hover:text-accent transition-colors cursor-pointer"
          >
            {themeMode === 'dark' ? (
              <Sun className="w-4 h-4 text-accent" />
            ) : (
              <Moon className="w-4 h-4 text-zinc-800" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setThemeModalOpen(true)}
            aria-label="Tema ve vurgu rengini kişiselleştir"
            title="Tema & Vurgu Rengi Ayarları"
            className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-800 bg-zinc-100 dark:bg-[#121216] text-xs font-bold text-zinc-800 dark:text-zinc-200 hover:border-accent/60 hover:text-accent transition-colors cursor-pointer"
          >
            <Palette className="w-3.5 h-3.5 text-accent" />
            <span className="hidden lg:inline">Tema</span>
            <span
              className="w-2.5 h-2.5 rounded-full border border-black/20 dark:border-white/25 shrink-0"
              style={{ backgroundColor: accentColor }}
            />
          </button>

          {!isInstalled && deferredPrompt && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-800 bg-zinc-100 dark:bg-[#121216] text-xs font-bold text-zinc-800 dark:text-zinc-200 hover:border-accent/50 hover:text-accent transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5 text-accent" />
              <span>Uygulamayı Yükle</span>
            </button>
          )}

          <button
            type="button"
            onClick={onOpenCart}
            className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 rounded-lg bg-accent text-accent-fg text-xs font-bold tracking-tight hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <ShoppingBag className="w-3.5 h-3.5" strokeWidth={2.2} />
            <span className="tabular-nums">Sepetim ({cartCount})</span>
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Menüyü kapat' : 'Menüyü aç'}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-lg border border-zinc-300 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:border-zinc-400 dark:hover:border-zinc-700 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="md:hidden border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0A0A0B] px-6 py-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => handleLink('storefront', 'top')}
            className="py-2 inline-flex items-center gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
          >
            <Home className="w-4 h-4 text-accent" />
            <span>Ana Sayfa</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink('albums')}
            className="py-2 inline-flex items-center gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
          >
            <Images className="w-4 h-4 text-accent" />
            <span>Albümler Sayfası</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink('ktff')}
            className="py-2 inline-flex items-center gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
          >
            <Trophy className="w-4 h-4 text-accent" />
            <span>Ligler &amp; Puan Durumu</span>
          </button>
          <button
            type="button"
            onClick={() => handleLink('news')}
            className="py-2 inline-flex items-center gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
          >
            <Newspaper className="w-4 h-4 text-accent" />
            <span>Haberler</span>
          </button>

          <div className="my-1 border-t border-zinc-200 dark:border-zinc-800 pt-2 flex flex-col gap-1">
            <button
              type="button"
              onClick={handleToggleThemeMode}
              className="py-2 inline-flex items-center justify-between gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                {themeMode === 'dark' ? (
                  <Sun className="w-4 h-4 text-accent" />
                ) : (
                  <Moon className="w-4 h-4 text-zinc-700 dark:text-accent" />
                )}
                <span>Görünüm Modu</span>
              </span>
              <span className="px-2.5 py-0.5 rounded-md border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#15151A] text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                {themeMode === 'dark' ? 'Karanlık Mod' : 'Aydınlık Mod'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                setThemeModalOpen(true);
              }}
              className="py-2 inline-flex items-center justify-between gap-2.5 text-sm font-medium text-zinc-800 dark:text-zinc-200 hover:text-accent text-left cursor-pointer"
            >
              <span className="inline-flex items-center gap-2.5">
                <Palette className="w-4 h-4 text-accent" />
                <span>Tema &amp; Vurgu Rengi</span>
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-zinc-500 dark:text-zinc-400">
                <span
                  className="w-3 h-3 rounded-full border border-black/20 dark:border-white/25"
                  style={{ backgroundColor: accentColor }}
                />
                {accentColor}
              </span>
            </button>
          </div>

          {!isInstalled && (deferredPrompt || isIOS) && (
            <button
              type="button"
              onClick={handleInstallClick}
              className="mt-1 py-2.5 px-3 rounded-xl border border-accent/40 bg-accent/10 inline-flex items-center gap-2.5 text-sm font-bold text-accent text-left cursor-pointer"
            >
              <Download className="w-4 h-4 text-accent" />
              <span>CegaAjans Uygulamasını Yükle</span>
            </button>
          )}
        </div>
      )}

      <ThemeSettingsModal
        open={themeModalOpen}
        currentColor={accentColor}
        themeMode={themeMode}
        onSelectColor={handleSelectAccentColor}
        onChangeThemeMode={handleChangeThemeMode}
        onClose={() => setThemeModalOpen(false)}
      />

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121216] p-6 shadow-2xl">
            <h3 className="text-base font-bold text-zinc-900 dark:text-white">
              CegaAjans&apos;ı Ana Ekrana Ekle
            </h3>
            <p className="mt-2 text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
              1. Safari alt çubuğundaki <strong>Paylaş</strong> butonuna dokunun.
              <br />
              2. Açılan menüden <strong>Ana Ekrana Ekle</strong> seçeneğine dokunun.
            </p>
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="mt-4 w-full rounded-xl bg-accent py-2 text-xs font-bold text-accent-fg cursor-pointer"
            >
              Tamam
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
