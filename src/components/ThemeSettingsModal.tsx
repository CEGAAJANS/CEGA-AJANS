import React, { useEffect, useState } from 'react';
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
  Star,
  Sun,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_COLOR,
  type ThemeMode,
} from '../utils/themeSettings';
import {
  loadMatchSoundPack,
  MATCH_SOUND_PACKS,
  playMatchAlertSound,
  preloadMatchSoundPack,
  saveMatchSoundPack,
  type MatchAlertSoundKind,
  type MatchSoundPackId,
} from '../utils/matchReminders';
import { useLanguage } from '../lib/i18n';
import {
  isFavoriteTeamMatchName,
  type FavoriteTeamOption,
} from '../utils/favoriteTeam';
import { FavoriteTeamPickerModal } from './FavoriteTeamPickerModal';
import { RefereeWhistleIcon } from './RefereeWhistleIcon';
import { SoccerBallIcon } from './SoccerBallIcon';
import { TeamLogo } from './TeamLogo';

interface ThemeSettingsModalProps {
  open: boolean;
  currentColor: string;
  themeMode: ThemeMode;
  allMatchNotificationsEnabled?: boolean;
  activeReminderCount?: number;
  totalTrackableMatchesCount?: number;
  favoriteTeam?: string | null;
  availableFavoriteTeams?: FavoriteTeamOption[];
  onSelectFavoriteTeam?: (teamName: string | null) => void;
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
  favoriteTeam = null,
  availableFavoriteTeams = [],
  onSelectFavoriteTeam,
  onSelectColor,
  onChangeThemeMode,
  onToggleAllMatchNotifications,
  showInstallSection = false,
  onInstallApp,
  onClose,
}) => {
  const { lang, setLang, t } = useLanguage();
  const [soundPack, setSoundPack] = useState<MatchSoundPackId>(() => loadMatchSoundPack());
  const [favoritePickerOpen, setFavoritePickerOpen] = useState(false);

  const selectedFavoriteOption = favoriteTeam
    ? availableFavoriteTeams.find((item) => isFavoriteTeamMatchName(item.name, favoriteTeam))
    : undefined;

  const handleSelectSoundPack = (nextPack: MatchSoundPackId) => {
    setSoundPack(nextPack);
    saveMatchSoundPack(nextPack);
    if (nextPack !== 'muted') {
      preloadMatchSoundPack(nextPack);
      playMatchAlertSound('goal', nextPack);
    }
  };

  const handlePreviewSound = (kind: MatchAlertSoundKind) => {
    playMatchAlertSound(kind, soundPack === 'muted' ? 'premier-goal' : soundPack);
  };

  useEffect(() => {
    if (!open) return;
    preloadMatchSoundPack(soundPack);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose, soundPack]);

  if (!open) return null;

  const isDark = themeMode === 'dark';

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t('settingsTitle')}
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/70 dark:bg-black/80 backdrop-blur-sm p-3 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90dvh] my-auto flex flex-col rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl overflow-hidden"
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
        <div className="p-4 sm:p-5 space-y-5 overflow-y-auto overscroll-contain">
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
                className={`flex items-center justify-center gap-2 px-[14px] py-[8px] rounded-lg text-xs font-bold active:scale-[0.98] transition-all duration-100 touch-manipulation select-none cursor-pointer ${
                  isDark
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] shadow-xs'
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
                className={`flex items-center justify-center gap-2 px-[14px] py-[8px] rounded-lg text-xs font-bold active:scale-[0.98] transition-all duration-100 touch-manipulation select-none cursor-pointer ${
                  !isDark
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] shadow-xs'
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
                      className={`h-9 rounded-xl flex items-center justify-center border active:scale-95 transition-all duration-100 touch-manipulation cursor-pointer ${
                        isSelected
                          ? 'ring-2 ring-offset-2 ring-accent ring-offset-white dark:ring-offset-[#191B22] border-black/20 dark:border-white/30 scale-[1.03]'
                          : 'border-black/15 dark:border-white/20 hover:scale-105'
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
                className={`flex items-center justify-center gap-2 px-[14px] py-[8px] rounded-lg text-xs font-bold active:scale-[0.98] transition-all duration-100 touch-manipulation select-none cursor-pointer ${
                  lang === 'tr'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] shadow-xs'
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
                className={`flex items-center justify-center gap-2 px-[14px] py-[8px] rounded-lg text-xs font-bold active:scale-[0.98] transition-all duration-100 touch-manipulation select-none cursor-pointer ${
                  lang === 'en'
                    ? 'bg-[var(--accent-soft)] text-[var(--accent)] shadow-xs'
                    : 'bg-transparent text-[var(--text-muted)] hover:text-[var(--text-main)]'
                }`}
              >
                <span className="font-mono text-[11px] font-extrabold">EN</span>
                <span>English</span>
              </button>
            </div>
          </div>

          {/* 2b. Favorite Team (Login-Free) */}
          {onSelectFavoriteTeam && availableFavoriteTeams.length > 0 && (
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-700/75 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                  <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100 truncate">
                    {t('favoriteTeam')}
                  </span>
                </div>
                {favoriteTeam && (
                  <button
                    type="button"
                    onClick={() => onSelectFavoriteTeam(null)}
                    className="text-[11px] font-semibold text-red-500 hover:underline cursor-pointer shrink-0"
                  >
                    {t('clearFavoriteTeam')}
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setFavoritePickerOpen(true)}
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                  favoriteTeam
                    ? 'border-amber-500/60 bg-amber-500/10 dark:bg-amber-500/15'
                    : 'border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] hover:border-amber-500/50'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  {favoriteTeam ? (
                    <TeamLogo
                      src={selectedFavoriteOption?.logoUrl}
                      alt={favoriteTeam}
                      imgClassName="w-7 h-7 rounded-full object-contain bg-white border border-zinc-200 dark:border-transparent p-0.5 shrink-0"
                      shieldClassName="w-5 h-5 text-amber-500 shrink-0"
                    />
                  ) : (
                    <div className="w-7 h-7 rounded-full bg-amber-500/15 border border-amber-500/35 flex items-center justify-center text-amber-500 shrink-0">
                      <Star className="w-3.5 h-3.5" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-zinc-950 dark:text-white truncate">
                      {favoriteTeam || t('selectFavoriteTeam')}
                    </p>
                    <p className="text-[10.5px] text-zinc-500 dark:text-zinc-300 truncate">
                      {favoriteTeam
                        ? t('favoriteTeamActiveHint')
                        : t('favoriteTeamPickerDesc')}
                    </p>
                  </div>
                </div>
                <span className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#14161D] border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold text-zinc-800 dark:text-zinc-100 shrink-0">
                  {favoriteTeam ? t('changeFavoriteTeam') : t('selectFavoriteTeam')}
                </span>
              </button>
            </div>
          )}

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
                className={`w-full flex items-center justify-between gap-3 px-3.5 py-3 rounded-xl border text-left active:scale-[0.98] transition-all duration-100 touch-manipulation select-none cursor-pointer ${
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
                    className={`inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform duration-150 ${
                      allMatchNotificationsEnabled ? 'translate-x-5.5' : 'translate-x-1'
                    }`}
                  />
                </span>
              </button>
            </div>
          )}

          {/* 4. Custom Football Match Sound Pack Selector & Live Preview */}
          <div className="pt-4 border-t border-zinc-200 dark:border-zinc-700/75 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {soundPack === 'muted' ? (
                  <VolumeX className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300 shrink-0" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5 text-accent shrink-0" />
                )}
                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-100 truncate">
                  {lang === 'en' ? 'Football Sound Pack' : 'Futbol Bildirim Ses Paketi'}
                </span>
              </div>
              <span className="text-[10px] font-mono font-semibold text-zinc-500 dark:text-zinc-300 shrink-0">
                {lang === 'en' ? 'Exclusive Audio' : 'Özel Ses'}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {MATCH_SOUND_PACKS.map((opt) => {
                const active = soundPack === opt.id;
                const badgeText = lang === 'en' ? opt.badgeEn : opt.badgeTr;
                const descText = lang === 'en' ? opt.descEn : opt.descTr;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleSelectSoundPack(opt.id)}
                    className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      active
                        ? 'border-accent bg-accent/10 dark:bg-accent/18'
                        : 'border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] hover:border-zinc-300 dark:hover:border-zinc-600'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p
                          className={`text-xs font-bold truncate ${
                            active ? 'text-zinc-950 dark:text-white' : 'text-zinc-800 dark:text-zinc-100'
                          }`}
                        >
                          {lang === 'en' ? opt.nameEn : opt.nameTr}
                        </p>
                        {badgeText && (
                          <span className="px-1.5 py-0.5 rounded bg-accent/15 text-accent text-[9.5px] font-bold shrink-0">
                            {badgeText}
                          </span>
                        )}
                      </div>
                      {descText && (
                        <p className="text-[10.5px] text-zinc-500 dark:text-zinc-300 leading-snug mt-0.5">
                          {descText}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {opt.id !== 'muted' && (
                        <span className="px-2 py-0.5 rounded-md border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#191C24] text-[10px] font-bold text-zinc-700 dark:text-zinc-200">
                          {lang === 'en' ? '▶ Try' : '▶ Dene'}
                        </span>
                      )}
                      {active && (
                        <span className="w-5 h-5 rounded-full bg-accent text-accent-fg flex items-center justify-center shrink-0">
                          <Check className="w-3 h-3" strokeWidth={3} />
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {soundPack !== 'muted' && (
              <div className="pt-1">
                <p className="text-[10.5px] font-semibold text-zinc-500 dark:text-zinc-300 mb-1.5">
                  {lang === 'en' ? 'Tap to preview sounds:' : 'Sesleri dinlemek için dokunun:'}
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {(
                    [
                      { kind: 'kickoff', labelTr: '🔴 Başla', labelEn: '🔴 Live' },
                      { kind: 'goal', labelTr: 'Gol', labelEn: 'Goal' },
                      { kind: 'halftime', labelTr: 'İY', labelEn: 'HT' },
                      { kind: 'fulltime', labelTr: 'MS', labelEn: 'FT' },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.kind}
                      type="button"
                      onClick={() => handlePreviewSound(btn.kind)}
                      className="inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#191C24] hover:border-accent/60 hover:text-accent text-[11px] font-bold text-zinc-800 dark:text-zinc-100 active:scale-95 transition-all cursor-pointer whitespace-nowrap"
                    >
                      {btn.kind === 'goal' && <SoccerBallIcon className="w-3.5 h-3.5" />}
                      {(btn.kind === 'halftime' || btn.kind === 'fulltime') && (
                        <RefereeWhistleIcon className="w-3.5 h-3.5" />
                      )}
                      <span>{lang === 'en' ? btn.labelEn : btn.labelTr}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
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

      {onSelectFavoriteTeam && (
        <FavoriteTeamPickerModal
          open={favoritePickerOpen}
          favoriteTeam={favoriteTeam}
          teams={availableFavoriteTeams}
          onSelectTeam={onSelectFavoriteTeam}
          onClose={() => setFavoritePickerOpen(false)}
        />
      )}
    </div>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
};
