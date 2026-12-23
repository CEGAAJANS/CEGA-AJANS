import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Bell,
  BellRing,
  Check,
  Download,
  Globe,
  Moon,
  RotateCcw,
  Settings,
  Smartphone,
  Sun,
  X,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_COLOR,
  type ThemeMode,
} from '../utils/themeSettings';
import { useLanguage } from '../lib/i18n';
import { useBodyScrollLock } from '../utils/scrollLock';

interface ThemeSettingsModalProps {
  open: boolean;
  currentColor: string;
  themeMode: ThemeMode;
  allMatchNotificationsEnabled?: boolean;
  activeReminderCount?: number;
  totalTrackableMatchesCount?: number;
  onSelectColor: (hex: string) => void;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onToggleAllMatchNotifications?: () => void;
  showInstallSection?: boolean;
  onInstallApp?: () => void;
  onClose: () => void;
}

export const ThemeSettingsModal: React.FC<ThemeSettingsModalProps> = ({
  open,
  currentColor,
  themeMode,
  allMatchNotificationsEnabled = false,
  activeReminderCount = 0,
  totalTrackableMatchesCount = 0,
  onSelectColor,
  onChangeThemeMode,
  onToggleAllMatchNotifications,
  showInstallSection = false,
  onInstallApp,
  onClose,
}) => {
  const { lang, setLang, t } = useLanguage();

  useBodyScrollLock(open);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isDark = themeMode === 'dark';

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('settingsTitle')}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-3 sm:p-4 overflow-hidden overscroll-none touch-none"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[calc(100dvh-24px)] sm:max-h-[90dvh] flex flex-col rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden touch-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--border-subtle)] flex items-center justify-between gap-3 bg-[var(--bg-category-bar)] shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[var(--accent-soft)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--accent)] shrink-0">
              <Settings className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[var(--text-main)] truncate">
                {t('settingsTitle')}
              </h3>
              <p className="text-[11px] text-[var(--text-muted)] truncate">
                {t('settingsSubtitle')}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('close')}
            className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-700/70 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 sm:p-5 space-y-5 flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y">
          {/* 0. Install Mobile/Web App (Top of Settings) */}
          {showInstallSection && onInstallApp && (
            <div className="pb-4 border-b border-zinc-200 dark:border-zinc-700/75 space-y-2.5">
              <div className="flex items-center gap-1.5">
                <Smartphone className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">
                  {lang === 'en' ? 'CegaAjans App' : 'CegaAjans Uygulaması'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onInstallApp();
                }}
                className="w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-accent/45 bg-accent/10 hover:bg-accent/18 transition-colors text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-zinc-950 dark:text-white">
                    {t('navInstallApp')}
                  </p>
                  <p className="text-[10.5px] text-zinc-600 dark:text-zinc-300 leading-snug">
                    {lang === 'en'
                      ? 'Add to your home screen for quick one-tap access'
                      : 'Ana ekranınızdan tek dokunuşla hızlı erişim için yükleyin'}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-[11px] font-bold shrink-0">
                  <Download className="w-3.5 h-3.5" />
                  <span>{lang === 'en' ? 'Install' : 'Yükle'}</span>
                </span>
              </button>
            </div>
          )}

          {/* 1. Appearance & Theme (Dark / Light Toggle + Accent Color Swatches) */}
          <div className="space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">
                {t('settingsAppearanceTitle')}
              </span>
              <span className="text-[11px] font-semibold text-accent">
                {isDark ? t('settingsDarkMode') : t('settingsLightMode')}
              </span>
            </div>

            {/* Single-tap Dark / Light Mode Toggle */}
            <div
              role="group"
              aria-label={t('settingsAppearanceTitle')}
              className="grid grid-cols-2 gap-[10px] p-1.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-category-bar)]"
            >
              <button
                type="button"
                aria-pressed={isDark}
                onClick={() => onChangeThemeMode('dark')}
                className={`flex items-center justify-center gap-2 px-[14px] py-[8px] rounded-lg text-xs font-bold transition-colors duration-150 touch-manipulation select-none cursor-pointer ${
                  isDark
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                <Moon className={`w-3.5 h-3.5 ${isDark ? 'text-[var(--accent)]' : ''}`} />
                <span>{t('settingsDarkMode')}</span>
              </button>

              <button
                type="button"
                aria-pressed={!isDark}
                onClick={() => onChangeThemeMode('light')}
                className={`flex items-center justify-center gap-2 px-[14px] py-[8px] rounded-lg text-xs font-bold transition-colors duration-150 touch-manipulation select-none cursor-pointer ${
                  !isDark
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                <Sun className={`w-3.5 h-3.5 ${!isDark ? 'text-[var(--accent)]' : ''}`} />
                <span>{t('settingsLightMode')}</span>
              </button>
            </div>

            {/* Compact Accent Color Swatches */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[11px] font-semibold text-zinc-600 dark:text-zinc-300">
                  {t('settingsAccentColor')}
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] font-semibold text-zinc-500 dark:text-zinc-300">
                    {currentColor}
                  </span>
                  {currentColor.toUpperCase() !== DEFAULT_ACCENT_COLOR && (
                    <button
                      type="button"
                      onClick={() => onSelectColor(DEFAULT_ACCENT_COLOR)}
                      className="inline-flex items-center gap-1 text-[10px] font-semibold text-accent hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>{t('settingsReset')}</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-4 sm:grid-cols-8 gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const isSelected = currentColor.toUpperCase() === preset.hex.toUpperCase();
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      title={preset.name}
                      aria-label={preset.name}
                      aria-pressed={isSelected}
                      onClick={() => onSelectColor(preset.hex)}
                      className={`h-9 rounded-xl flex items-center justify-center border transition-colors duration-150 touch-manipulation cursor-pointer ${
                        isSelected
                          ? 'ring-2 ring-offset-2 ring-accent ring-offset-white dark:ring-offset-[#191B22] border-black/20 dark:border-white/30'
                          : 'border-black/15 dark:border-white/20'
                      }`}
                      style={{ backgroundColor: preset.hex }}
                    >
                      {isSelected && (
                        <Check
                          className="w-4 h-4"
                          style={{ color: preset.fgHex }}
                          strokeWidth={3}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 2. Language Selection (TR | EN) */}
          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-700/75 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-accent shrink-0" />
                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100">
                  {t('settingsLanguageTitle')}
                </span>
              </div>
              <span className="text-[11px] text-zinc-500 dark:text-zinc-300">
                {t('settingsLanguageDesc')}
              </span>
            </div>

            <div
              role="group"
              aria-label={t('settingsLanguageTitle')}
              className="grid grid-cols-2 gap-[10px] p-1.5 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-category-bar)]"
            >
              <button
                type="button"
                aria-pressed={lang === 'tr'}
                onClick={() => setLang('tr')}
                className={`flex items-center justify-center gap-2 px-[14px] py-[8px] rounded-lg text-xs font-bold transition-colors duration-150 touch-manipulation select-none cursor-pointer ${
                  lang === 'tr'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                <span className="font-mono text-[11px] font-extrabold">TR</span>
                <span>Türkçe</span>
              </button>

              <button
                type="button"
                aria-pressed={lang === 'en'}
                onClick={() => setLang('en')}
                className={`flex items-center justify-center gap-2 px-[14px] py-[8px] rounded-lg text-xs font-bold transition-colors duration-150 touch-manipulation select-none cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)]'
                    : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                <span className="font-mono text-[11px] font-extrabold">EN</span>
                <span>English</span>
              </button>
            </div>
          </div>

          {/* 3. All Match Notifications Toggle */}
          {onToggleAllMatchNotifications && (
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-700/75 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  {allMatchNotificationsEnabled ? (
                    <BellRing className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <Bell className="w-3.5 h-3.5 text-red-500 shrink-0" />
                  )}
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100 truncate">
                    {t('settingsNotificationsTitle')}
                  </span>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-bold shrink-0 ${
                    allMatchNotificationsEnabled
                      ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/40'
                      : 'bg-zinc-200/80 dark:bg-zinc-700/80 text-zinc-600 dark:text-zinc-200'
                  }`}
                >
                  {allMatchNotificationsEnabled
                    ? `${t('settingsAllNotifActiveBadge')}${
                        activeReminderCount > 0 ? ` · ${activeReminderCount}` : ''
                      }`
                    : t('settingsAllNotifPassiveBadge')}
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={allMatchNotificationsEnabled}
                onClick={onToggleAllMatchNotifications}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border text-left transition-colors duration-150 touch-manipulation select-none cursor-pointer ${
                  allMatchNotificationsEnabled
                    ? 'border-emerald-500/60 bg-emerald-500/10 dark:bg-emerald-500/15'
                    : 'border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] hover:border-red-500/50'
                }`}
              >
                <div className="min-w-0 flex-1">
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
                  <p className="mt-0.5 text-[11px] text-zinc-500 dark:text-zinc-300 leading-snug">
                    {t('settingsNotificationsDesc')}
                    {totalTrackableMatchesCount > 0
                      ? ` (${totalTrackableMatchesCount})`
                      : ''}
                  </p>
                </div>

                {/* Pill switch */}
                <span
                  aria-hidden="true"
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-150 ${
                    allMatchNotificationsEnabled
                      ? 'bg-emerald-600'
                      : 'bg-zinc-300 dark:bg-zinc-600'
                  }`}
                >
                  <span
                    className={`inline-block h-4.5 w-4.5 rounded-full bg-white ${
                      allMatchNotificationsEnabled ? 'translate-x-5.5' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
          )}

        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-category-bar)] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
          >
            {t('settingsDone')}
          </button>
        </div>
      </div>
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};
