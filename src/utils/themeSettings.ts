export const THEME_ACCENT_STORAGE_KEY = 'cegaajans_accent_color';
export const DEFAULT_ACCENT_COLOR = '#F5B82E';

export const THEME_MODE_STORAGE_KEY = 'cegaajans_theme_mode';
export type ThemeMode = 'dark' | 'light';
export const DEFAULT_THEME_MODE: ThemeMode = 'dark';

export interface AccentPreset {
  id: string;
  name: string;
  hex: string;
  hoverHex: string;
  fgHex: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: 'gold',
    name: 'Cega Altını (Varsayılan)',
    hex: '#F5B82E',
    hoverHex: '#FAD05A',
    fgHex: '#141820',
  },
  {
    id: 'red',
    name: 'Stadyum Kırmızısı',
    hex: '#EF4444',
    hoverHex: '#F87171',
    fgHex: '#FFFFFF',
  },
  {
    id: 'emerald',
    name: 'Saha Yeşili',
    hex: '#10B981',
    hoverHex: '#34D399',
    fgHex: '#050505',
  },
  {
    id: 'blue',
    name: 'Elektrik Mavisi',
    hex: '#3B82F6',
    hoverHex: '#60A5FA',
    fgHex: '#FFFFFF',
  },
  {
    id: 'orange',
    name: 'Gün Batımı Turuncu',
    hex: '#F97316',
    hoverHex: '#FB923C',
    fgHex: '#050505',
  },
  {
    id: 'cyan',
    name: 'Buz Turkuazı',
    hex: '#06B6D4',
    hoverHex: '#22D3EE',
    fgHex: '#050505',
  },
  {
    id: 'purple',
    name: 'Kraliyet Moru',
    hex: '#A855F7',
    hoverHex: '#C084FC',
    fgHex: '#FFFFFF',
  },
  {
    id: 'rose',
    name: 'Fuşya Pembe',
    hex: '#EC4899',
    hoverHex: '#F472B6',
    fgHex: '#FFFFFF',
  },
];

export function normalizeThemeMode(input: string | null | undefined): ThemeMode {
  return input === 'light' ? 'light' : 'dark';
}

export function loadSavedThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return DEFAULT_THEME_MODE;
  try {
    const saved = localStorage.getItem(THEME_MODE_STORAGE_KEY);
    return saved ? normalizeThemeMode(saved) : DEFAULT_THEME_MODE;
  } catch {
    return DEFAULT_THEME_MODE;
  }
}

export function applyAndSaveThemeMode(mode: ThemeMode): ThemeMode {
  const normalized = normalizeThemeMode(mode);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.classList.toggle('dark', normalized === 'dark');
    root.setAttribute('data-theme', normalized);
    root.style.colorScheme = normalized;

    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute(
        'content',
        normalized === 'dark' ? '#141820' : '#EEF0F4'
      );
    }
  }

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(THEME_MODE_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors
    }
  }

  return normalized;
}

export function normalizeHexColor(input: string): string {
  const cleaned = (input || '').trim().toUpperCase();
  if (/^#[0-9A-F]{6}$/.test(cleaned)) {
    return cleaned;
  }
  if (/^[0-9A-F]{6}$/.test(cleaned)) {
    return `#${cleaned}`;
  }
  return DEFAULT_ACCENT_COLOR;
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const normalized = normalizeHexColor(hex).slice(1);
  const num = Number.parseInt(normalized, 16);
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return `#${[clamp(r), clamp(g), clamp(b)]
    .map((v) => v.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

export function computeHoverHex(hex: string): string {
  const preset = ACCENT_PRESETS.find((p) => p.hex.toUpperCase() === hex.toUpperCase());
  if (preset) return preset.hoverHex;
  const { r, g, b } = hexToRgb(hex);
  return rgbToHex(r + (255 - r) * 0.2, g + (255 - g) * 0.2, b + (255 - b) * 0.2);
}

export function computeForegroundHex(hex: string): string {
  const preset = ACCENT_PRESETS.find((p) => p.hex.toUpperCase() === hex.toUpperCase());
  if (preset) return preset.fgHex;
  const { r, g, b } = hexToRgb(hex);
  // Relative luminance perception formula
  const yiq = (r * 299 + g * 587 + b * 114) / 1000;
  return yiq >= 150 ? '#050505' : '#FFFFFF';
}

export function loadSavedAccentColor(): string {
  if (typeof window === 'undefined') return DEFAULT_ACCENT_COLOR;
  try {
    const saved = localStorage.getItem(THEME_ACCENT_STORAGE_KEY);
    if (!saved || saved.trim().toUpperCase() === '#FACC15') {
      return DEFAULT_ACCENT_COLOR;
    }
    return normalizeHexColor(saved);
  } catch {
    return DEFAULT_ACCENT_COLOR;
  }
}

export function applyAndSaveAccentColor(hex: string): string {
  const normalized = normalizeHexColor(hex);
  const isDefaultGold =
    normalized === DEFAULT_ACCENT_COLOR || normalized === '#FACC15' || normalized === '#C98A00';
  const hoverHex = computeHoverHex(normalized);
  const fgHex = computeForegroundHex(normalized);

  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (isDefaultGold) {
      root.style.removeProperty('--accent');
      root.style.removeProperty('--color-accent');
      root.style.removeProperty('--color-accent-hover');
      root.style.removeProperty('--color-accent-fg');
    } else {
      root.style.setProperty('--accent', normalized);
      root.style.setProperty('--color-accent', normalized);
      root.style.setProperty('--color-accent-hover', hoverHex);
      root.style.setProperty('--color-accent-fg', fgHex);
    }
  }

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(THEME_ACCENT_STORAGE_KEY, normalized);
    } catch {
      // Ignore storage errors
    }
  }

  return normalized;
}
