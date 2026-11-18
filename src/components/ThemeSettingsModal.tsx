import React, { useEffect, useState } from 'react';
import { Check, Moon, Palette, RotateCcw, Sparkles, Sun, X } from 'lucide-react';
import {
  ACCENT_PRESETS,
  DEFAULT_ACCENT_COLOR,
  normalizeHexColor,
  type ThemeMode,
} from '../utils/themeSettings';

interface ThemeSettingsModalProps {
  open: boolean;
  currentColor: string;
  themeMode: ThemeMode;
  onSelectColor: (hex: string) => void;
  onChangeThemeMode: (mode: ThemeMode) => void;
  onClose: () => void;
}

export const ThemeSettingsModal: React.FC<ThemeSettingsModalProps> = ({
  open,
  currentColor,
  themeMode,
  onSelectColor,
  onChangeThemeMode,
  onClose,
}) => {
  const [customHexInput, setCustomHexInput] = useState(currentColor);

  useEffect(() => {
    setCustomHexInput(currentColor);
  }, [currentColor, open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleHexInputChange = (val: string) => {
    setCustomHexInput(val);
    const cleaned = val.trim();
    if (/^#?[0-9A-Fa-f]{6}$/.test(cleaned)) {
      onSelectColor(normalizeHexColor(cleaned));
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md max-h-[90vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#101014] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between gap-3 bg-zinc-50 dark:bg-[#09090C] shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-accent/15 border border-accent/40 flex items-center justify-center text-accent">
              <Palette className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-zinc-900 dark:text-white">
                Tema &amp; Vurgu Rengi Ayarları
              </h3>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Seçiminiz tarayıcınızda otomatik olarak kaydedilir
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="p-1.5 rounded-lg text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-zinc-800/70 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Görünüm Modu (Dark / Light) */}
          <div>
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Görünüm Modu
              </span>
              <span className="text-[11px] font-semibold text-accent">
                {themeMode === 'dark' ? 'Karanlık Mod' : 'Aydınlık Mod'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onChangeThemeMode('dark')}
                className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  themeMode === 'dark'
                    ? 'border-accent bg-accent/10 shadow-sm'
                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#15151A] hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center border shrink-0 ${
                    themeMode === 'dark'
                      ? 'bg-[#050505] border-accent text-accent'
                      : 'bg-zinc-900 border-zinc-700 text-zinc-200'
                  }`}
                >
                  <Moon className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                    Karanlık Mod
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    Koyu siyah tonlar
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onChangeThemeMode('light')}
                className={`flex items-center gap-2.5 p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  themeMode === 'light'
                    ? 'border-accent bg-accent/10 shadow-sm'
                    : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#15151A] hover:border-zinc-300 dark:hover:border-zinc-700'
                }`}
              >
                <span
                  className={`w-8 h-8 rounded-lg flex items-center justify-center border shrink-0 ${
                    themeMode === 'light'
                      ? 'bg-white border-accent text-accent'
                      : 'bg-[#F4F4F5] border-zinc-300 text-zinc-800'
                  }`}
                >
                  <Sun className="w-4 h-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                    Aydınlık Mod
                  </p>
                  <p className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate">
                    Temiz açık gri tonlar
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Preset Color Grid */}
          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/80">
            <div className="flex items-center justify-between mb-2.5">
              <span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">
                Hazır Renk Paletleri
              </span>
              <span className="font-mono text-[11px] text-accent font-semibold">
                {currentColor}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              {ACCENT_PRESETS.map((preset) => {
                const isSelected = currentColor.toUpperCase() === preset.hex.toUpperCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => onSelectColor(preset.hex)}
                    className={`flex items-center gap-2.5 p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-accent bg-accent/10 shadow-sm'
                        : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#15151A] hover:border-zinc-300 dark:hover:border-zinc-700'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-lg shrink-0 flex items-center justify-center border border-black/10 dark:border-white/15 shadow-inner"
                      style={{ backgroundColor: preset.hex }}
                    >
                      {isSelected && (
                        <Check
                          className="w-3.5 h-3.5"
                          style={{ color: preset.fgHex }}
                          strokeWidth={3}
                        />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                        {preset.name}
                      </p>
                      <p className="font-mono text-[10px] text-zinc-500 dark:text-zinc-400">
                        {preset.hex}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Custom Color Picker */}
          <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800/80">
            <label className="block text-xs font-bold text-zinc-700 dark:text-zinc-300 mb-2">
              Özel Renk Seçici (HEX)
            </label>
            <div className="flex items-center gap-2.5">
              <label className="relative w-11 h-10 rounded-xl border border-zinc-300 dark:border-zinc-700 overflow-hidden shrink-0 cursor-pointer">
                <input
                  type="color"
                  value={currentColor}
                  onChange={(e) => onSelectColor(e.target.value)}
                  aria-label="Özel vurgu rengi seçin"
                  className="absolute -inset-2 w-16 h-16 cursor-pointer"
                />
              </label>
              <input
                type="text"
                value={customHexInput}
                onChange={(e) => handleHexInputChange(e.target.value)}
                placeholder="#F2B705"
                maxLength={7}
                className="flex-1 px-3.5 py-2 rounded-xl bg-zinc-100 dark:bg-[#15151A] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
              />
              <button
                type="button"
                onClick={() => onSelectColor(DEFAULT_ACCENT_COLOR)}
                disabled={currentColor.toUpperCase() === DEFAULT_ACCENT_COLOR}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-800 bg-zinc-100 dark:bg-[#15151A] text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:border-zinc-400 dark:hover:border-zinc-700 disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Sıfırla</span>
              </button>
            </div>
          </div>

          {/* Live Preview Card */}
          <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-100 dark:bg-[#0A0A0D] p-3.5 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <Sparkles className="w-4 h-4 text-accent shrink-0" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                  Canlı Tema Önizlemesi
                </p>
                <p className="text-[11px] text-accent font-medium truncate">
                  Mod ve vurgular anında güncellenir
                </p>
              </div>
            </div>
            <span className="px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-xs font-bold shrink-0">
              Örnek Buton
            </span>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#09090C] flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
          >
            Tamam
          </button>
        </div>
      </div>
    </div>
  );
};
