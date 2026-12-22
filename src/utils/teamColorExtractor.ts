export interface ExtractedClubPalette {
  primary: string;
  secondary: string;
  source: 'crest' | 'fallback';
}

const FALLBACK_FOOTBALL_COLORS: Array<[string, string]> = [
  ['#124E32', '#C5830B'], // Deep Forest Green / Amber Gold
  ['#16386B', '#C5830B'], // Royal Navy / Amber Gold
  ['#8F1D24', '#1E293B'], // Crimson / Dark Slate
  ['#18202C', '#4E5D73'], // Obsidian / Steel Silver
  ['#6D1E3B', '#B47608'], // Burgundy / Warm Gold
  ['#0F5156', '#94A3B8'], // Deep Teal / Silver Slate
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
 * Normalizes a sampled crest color into a rich, editorial poster background shade
 * so typography and dark frosted-glass cards maintain crisp contrast.
 */
function normalizePosterColor(r: number, g: number, b: number): string {
  const { h, s, l } = rgbToHsl(r, g, b);
  if (s < 0.14) {
    const targetL = clamp(l, 0.14, 0.34);
    const out = hslToRgb(218, 0.22, targetL);
    return rgbToHex(out.r, out.g, out.b);
  }

  const isWarmYellow = h >= 32 && h <= 64;
  const targetS = isWarmYellow ? clamp(s, 0.78, 0.92) : clamp(s, 0.52, 0.85);
  const targetH = isWarmYellow ? clamp(h, 36, 44) : h;
  const targetL = isWarmYellow ? clamp(l, 0.37, 0.44) : clamp(l, 0.24, 0.36);

  const out = hslToRgb(targetH, targetS, targetL);
  return rgbToHex(out.r, out.g, out.b);
}

export function adjustHexLuminance(hex: string, factor: number): string {
  const { r, g, b } = hexToRgb(hex);
  const { h, s, l } = rgbToHsl(r, g, b);
  const out = hslToRgb(h, s, clamp(l + factor, 0.06, 0.68));
  return rgbToHex(out.r, out.g, out.b);
}

export function colorDistance(hexA: string, hexB: string): number {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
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
      if (colorDistance(primaryHex, candHex) >= 58) {
        secondaryHex = candHex;
        break;
      }
    }

    // 2. If single chromatic hue + significant black/charcoal (e.g., Green & Black, Red & Black)
    if (!secondaryHex && darkNeutralPixels > shieldInteriorPixels * 0.18) {
      secondaryHex = '#141A24';
    }

    // 3. If single chromatic hue + significant interior white (e.g., Green & White, Red & White)
    if (!secondaryHex && lightInteriorNeutralPixels > shieldInteriorPixels * 0.18) {
      // Cool pearl-slate tinted gently toward primary so white text & frosted panels stay sharp
      secondaryHex = mixHexColors(primaryHex, '#64748B', 0.68);
    }

    // 4. Shaded tonal companion if monochrome single-color crest
    if (!secondaryHex) {
      secondaryHex = adjustHexLuminance(primaryHex, -0.11);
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
  const homeSecondary = homePalette.secondary;
  let awayPrimary = awayPalette.primary;
  let awaySecondary = awayPalette.secondary;

  // If both clubs share nearly identical primary shades (e.g. Green/Yellow vs Green/White),
  // lead the away half with its distinct secondary crest color so the two clubs never clash.
  if (colorDistance(homePrimary, awayPrimary) < 62) {
    if (colorDistance(homePrimary, awaySecondary) >= 62) {
      awayPrimary = awayPalette.secondary;
      awaySecondary = awayPalette.primary;
    } else if (colorDistance(homePrimary, '#C5830B') >= 75) {
      awayPrimary = '#C5830B';
    } else {
      awayPrimary = '#1E293B';
    }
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
