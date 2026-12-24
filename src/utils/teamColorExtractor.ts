export interface ExtractedClubPalette {
  primary: string;
  secondary: string;
  source: 'crest' | 'fallback';
}

const FALLBACK_FOOTBALL_COLORS: Array<[string, string]> = [
  ['#16653E', '#D9910D'], // Vibrant Forest Green / Radiant Gold
  ['#1B4D9B', '#D9910D'], // Royal Blue / Radiant Gold
  ['#B8202B', '#1E293B'], // Vivid Crimson / Deep Slate
  ['#253247', '#64748B'], // Graphite Navy / Cool Silver
  ['#881D4B', '#D9910D'], // Rich Burgundy / Warm Gold
  ['#0E6B74', '#94A3B8'], // Bright Teal / Silver Slate
];

const ANTI_CLASH_ACCENT_POOL: string[] = [
  '#1D4ED8', // Electric Royal Blue
  '#D97706', // Luminous Amber Gold
  '#059669', // Vibrant Emerald
  '#DC2626', // Bright Crimson
  '#0891B2', // Radiant Cyan-Teal
  '#7C3AED', // Deep Indigo-Violet
  '#334155', // Cool Metallic Slate
];

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 3) {
    return {
      r: parseInt(clean[0] + clean[0], 16) || 0,
      g: parseInt(clean[1] + clean[1], 16) || 0,
      b: parseInt(clean[2] + clean[2], 16) || 0,
    };
  }
  const num = parseInt(clean.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 24, g: 32, b: 44 };
  return {
    r: (num >> 16) & 255,
    g: (num >> 8) & 255,
    b: num & 255,
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

export function mixHexColors(hexA: string, hexB: string, ratioB = 0.5): string {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const t = clamp(ratioB, 0, 1);
  return rgbToHex(
    a.r + (b.r - a.r) * t,
    a.g + (b.g - a.g) * t,
    a.b + (b.b - a.b) * t
  );
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn:
        h = (gn - bn) / d + (gn < bn ? 6 : 0);
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
  }

  return { h, s, l };
}

function hslToRgb(h: number, s: number, l: number): { r: number; g: number; b: number } {
  const hn = ((h % 360) + 360) % 360;
  if (s === 0) {
    const v = Math.round(l * 255);
    return { r: v, g: v, b: v };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const hueToRgb = (t: number) => {
    let tn = t;
    if (tn < 0) tn += 1;
    if (tn > 1) tn -= 1;
    if (tn < 1 / 6) return p + (q - p) * 6 * tn;
    if (tn < 1 / 2) return q;
    if (tn < 2 / 3) return p + (q - p) * (2 / 3 - tn) * 6;
    return p;
  };
  return {
    r: Math.round(hueToRgb(hn / 360 + 1 / 3) * 255),
    g: Math.round(hueToRgb(hn / 360) * 255),
    b: Math.round(hueToRgb(hn / 360 - 1 / 3) * 255),
  };
}

/**
 * Normalizes a sampled crest color into a luminous, vivid editorial sports poster shade
 * while avoiding muddy brownish compression and preserving crisp white-text contrast.
 */
function normalizePosterColor(r: number, g: number, b: number): string {
  const { h, s, l } = rgbToHsl(r, g, b);
  if (s < 0.14) {
    const targetL = clamp(l, 0.18, 0.38);
    const out = hslToRgb(218, 0.24, targetL);
    return rgbToHex(out.r, out.g, out.b);
  }

  const isWarmYellow = h >= 32 && h <= 64;
  const targetS = isWarmYellow ? clamp(s, 0.82, 0.94) : clamp(s, 0.62, 0.90);
  const targetH = isWarmYellow ? clamp(h, 38, 46) : h;
  const targetL = isWarmYellow ? clamp(l, 0.43, 0.50) : clamp(l, 0.32, 0.44);

  const out = hslToRgb(targetH, targetS, targetL);
  return rgbToHex(out.r, out.g, out.b);
}

export function adjustHexLuminance(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  const out = hslToRgb(h, s, clamp(l + factor, 0.08, 0.78));
  return rgbToHex(out.r, out.g, out.b);
}

/**
 * Perceptual "redmean" weighted RGB distance for accurate visual separation checks.
 */
export function colorDistance(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  const rMean = (a.r + b.r) / 2;
  const dr = a.r - b.r;
  const dg = a.g - b.g;
  const db = a.b - b.b;
  return Math.sqrt(
    (2 + rMean / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rMean) / 256) * db * db
  );
}

function getHueAngleDiff(h1: number, h2: number): number {
  const diff = Math.abs(h1 - h2) % 360;
  return diff > 180 ? 360 - diff : diff;
}

function areColorsTooClose(hexA: string, hexB: string): boolean {
  const rgbA = hexToRgb(hexA);
  const rgbB = hexToRgb(hexB);
  const hslA = rgbToHsl(rgbA.r, rgbA.g, rgbA.b);
  const hslB = rgbToHsl(rgbB.r, rgbB.g, rgbB.b);

  if (colorDistance(hexA, hexB) < 135) {
    return true;
  }

  // Two chromatic colors sharing the same hue family (e.g. bright red vs crimson, forest vs emerald)
  if (hslA.s >= 0.25 && hslB.s >= 0.25) {
    const hueDiff = getHueAngleDiff(hslA.h, hslB.h);
    if (hueDiff < 38 && Math.abs(hslA.l - hslB.l) < 0.20) {
      return true;
    }
  }

  // Two dark/neutral shades (e.g. obsidian vs dark charcoal navy)
  if (hslA.s < 0.25 && hslB.s < 0.25 && Math.abs(hslA.l - hslB.l) < 0.22) {
    return true;
  }

  return false;
}

function getFallbackPalette(teamName: string): ExtractedClubPalette {
  const clean = teamName.trim() || 'Club';
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const pair = FALLBACK_FOOTBALL_COLORS[hash % FALLBACK_FOOTBALL_COLORS.length];
  return { primary: pair[0], secondary: pair[1], source: 'fallback' };
}

interface HueBucket {
  weight: number;
  count: number;
  rSum: number;
  gSum: number;
  bSum: number;
  hueCenter: number;
}

/**
 * Extracts BOTH primary and secondary club colors directly from a club crest image.
 * Recognizes 2-color chromatic clubs (e.g. Yellow/Navy, Green/Yellow, Red/Yellow),
 * chromatic + white/black clubs (e.g. Green/White, Green/Black), and monochrome clubs.
 */
export function extractCrestColorsFromImage(
  img: HTMLImageElement | null,
  teamName: string
): ExtractedClubPalette {
  if (!img || typeof document === 'undefined') {
    return getFallbackPalette(teamName);
  }

  try {
    const size = 80;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return getFallbackPalette(teamName);

    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    const bucketCount = 18;
    const buckets: HueBucket[] = Array.from({ length: bucketCount }, (_, idx) => ({
      weight: 0,
      count: 0,
      rSum: 0,
      gSum: 0,
      bSum: 0,
      hueCenter: idx * 20 + 10,
    }));

    let shieldInteriorPixels = 0;
    let darkNeutralPixels = 0;
    let lightInteriorNeutralPixels = 0;
    let chromaticPixels = 0;

    // Sample crest pixels and also measure interior white/dark neutral area
    const center = size / 2;
    for (let idx = 0; idx < data.length; idx += 4) {
      const px = (idx / 4) % size;
      const py = Math.floor(idx / 4 / size);
      const distRatio = Math.hypot(px - center, py - center) / (size * 0.5);

      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];
      if (a < 135) continue;

      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      const isWhiteish = min > 218 && max - min < 28;

      if (isWhiteish) {
        // Count white only inside the inner shield radius (avoids outer square padding)
        if (distRatio < 0.62) {
          lightInteriorNeutralPixels += 1;
          shieldInteriorPixels += 1;
        }
        continue;
      }

      shieldInteriorPixels += 1;
      const { h, s, l } = rgbToHsl(r, g, b);

      if (s < 0.19 || l < 0.11 || l > 0.89) {
        if (l < 0.28 && s < 0.24) {
          darkNeutralPixels += 1;
        } else if (l > 0.72 && s < 0.22 && distRatio < 0.72) {
          lightInteriorNeutralPixels += 1;
        }
        continue;
      }

      chromaticPixels += 1;
      const bin = Math.min(bucketCount - 1, Math.floor(h / 20));
      const midLumaWeight = 1 - Math.abs(l - 0.48) * 0.85;
      const weight = s * Math.max(0.32, midLumaWeight);
      buckets[bin].weight += weight;
      buckets[bin].count += 1;
      buckets[bin].rSum += r * weight;
      buckets[bin].gSum += g * weight;
      buckets[bin].bSum += b * weight;
    }

    if (shieldInteriorPixels < 24) {
      return getFallbackPalette(teamName);
    }

    // Monochrome / Black & White clubs (e.g., Yenicami AK, Karşıyaka)
    if (chromaticPixels < shieldInteriorPixels * 0.09 && darkNeutralPixels > shieldInteriorPixels * 0.16) {
      return {
        primary: '#141923',
        secondary: '#526075',
        source: 'crest',
      };
    }

    const sorted = buckets
      .filter((b) => b.weight > 0 && b.count >= 4)
      .sort((a, b) => b.weight - a.weight);

    if (sorted.length === 0) {
      return getFallbackPalette(teamName);
    }

    // Many TRNC crests have a tiny red flag in one corner; prefer true club hue when dominant
    let topBucket = sorted[0];
    const isRedBin = (hue: number) => hue <= 20 || hue >= 340;
    if (
      isRedBin(topBucket.hueCenter) &&
      sorted.length > 1 &&
      topBucket.count < sorted[1].count * 1.45 &&
      topBucket.count < chromaticPixels * 0.42
    ) {
      const nonRed = sorted.find((b) => !isRedBin(b.hueCenter));
      if (nonRed) topBucket = nonRed;
    }

    const primaryHex = normalizePosterColor(
      topBucket.rSum / topBucket.weight,
      topBucket.gSum / topBucket.weight,
      topBucket.bSum / topBucket.weight
    );

    // 1. Look for a genuinely distinct second chromatic hue in the crest
    let secondaryHex = '';
    for (const candidate of sorted) {
      if (candidate === topBucket) continue;
      // Require meaningful pixel presence (ignores tiny 2% corner artifacts)
      if (candidate.count < Math.max(8, topBucket.count * 0.16)) continue;
      const candHex = normalizePosterColor(
        candidate.rSum / candidate.weight,
        candidate.gSum / candidate.weight,
        candidate.bSum / candidate.weight
      );
      if (!areColorsTooClose(primaryHex, candHex) && colorDistance(primaryHex, candHex) >= 135) {
        secondaryHex = candHex;
        break;
      }
    }

    // 2. If single chromatic hue + significant black/charcoal (e.g., Green & Black, Red & Black)
    if (!secondaryHex && darkNeutralPixels > shieldInteriorPixels * 0.18) {
      secondaryHex = '#1B2432';
    }

    // 3. If single chromatic hue + significant interior white (e.g., Green & White, Red & White)
    if (!secondaryHex && lightInteriorNeutralPixels > shieldInteriorPixels * 0.18) {
      // Bright cool silver-slate highlight companion instead of muddy mid-grey
      secondaryHex = adjustHexLuminance(mixHexColors(primaryHex, '#CBD5E1', 0.42), +0.10);
    }

    // 4. Luminous tonal companion if monochrome single-color crest
    if (!secondaryHex) {
      secondaryHex = adjustHexLuminance(primaryHex, +0.14);
    }

    return {
      primary: primaryHex,
      secondary: secondaryHex,
      source: 'crest',
    };
  } catch {
    return getFallbackPalette(teamName);
  }
}

function pickBestContrastColor(homePrimary: string, homeSecondary: string): string {
  let bestHex = ANTI_CLASH_ACCENT_POOL[0];
  let bestScore = -1;

  for (const candidate of ANTI_CLASH_ACCENT_POOL) {
    if (areColorsTooClose(homePrimary, candidate)) continue;
    const distPrimary = colorDistance(homePrimary, candidate);
    const distSecondary = colorDistance(homeSecondary, candidate);
    const score = distPrimary * 1.4 + distSecondary * 0.6;
    if (score > bestScore) {
      bestScore = score;
      bestHex = candidate;
    }
  }

  return bestHex;
}

export function resolveMatchSplitColors(
  homeName: string,
  awayName: string,
  homeImg: HTMLImageElement | null,
  awayImg: HTMLImageElement | null
): {
  homePrimary: string;
  homeSecondary: string;
  awayPrimary: string;
  awaySecondary: string;
  homePalette: ExtractedClubPalette;
  awayPalette: ExtractedClubPalette;
} {
  const homePalette = extractCrestColorsFromImage(homeImg, homeName);
  const awayPalette = extractCrestColorsFromImage(awayImg, awayName);

  const homePrimary = homePalette.primary;
  let homeSecondary = homePalette.secondary;
  let awayPrimary = awayPalette.primary;
  let awaySecondary = awayPalette.secondary;

  // Ensure away primary is visually distinct from home primary (hue + perceptual contrast)
  if (areColorsTooClose(homePrimary, awayPrimary)) {
    if (!areColorsTooClose(homePrimary, awaySecondary)) {
      awayPrimary = awayPalette.secondary;
      awaySecondary = awayPalette.primary;
    } else {
      awayPrimary = pickBestContrastColor(homePrimary, homeSecondary);
      awaySecondary = adjustHexLuminance(awayPrimary, +0.16);
    }
  }

  // Prevent secondary accent colors from bleeding into the opposing team's hue
  if (areColorsTooClose(homeSecondary, awayPrimary)) {
    homeSecondary = adjustHexLuminance(homePrimary, +0.16);
  }
  if (areColorsTooClose(awaySecondary, homePrimary)) {
    awaySecondary = adjustHexLuminance(awayPrimary, +0.16);
  }

  return {
    homePrimary,
    homeSecondary,
    awayPrimary,
    awaySecondary,
    homePalette,
    awayPalette,
  };
}
