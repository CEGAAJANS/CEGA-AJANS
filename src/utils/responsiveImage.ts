export interface ResponsiveVariant {
  width: number;
  url: string;
}

const STATIC_RESPONSIVE_MAP: Record<string, ResponsiveVariant[]> = {
  '/assets/aistudio/TAN_3847_85834d6f.JPG': [
    { width: 400, url: '/assets/responsive/TAN_3847_85834d6f-400w.webp' },
    { width: 800, url: '/assets/responsive/TAN_3847_85834d6f-800w.webp' },
    { width: 1200, url: '/assets/responsive/TAN_3847_85834d6f-1200w.webp' },
    { width: 1600, url: '/assets/responsive/TAN_3847_85834d6f-1600w.webp' },
  ],
  '/assets/aistudio/TAN_3319_49dc2081.JPG': [
    { width: 400, url: '/assets/responsive/TAN_3319_49dc2081-400w.webp' },
    { width: 800, url: '/assets/responsive/TAN_3319_49dc2081-800w.webp' },
    { width: 1200, url: '/assets/responsive/TAN_3319_49dc2081-1200w.webp' },
    { width: 1600, url: '/assets/responsive/TAN_3319_49dc2081-1600w.webp' },
  ],
  '/assets/aistudio/TAN_3852_4f0e8161.JPG': [
    { width: 400, url: '/assets/responsive/TAN_3852_4f0e8161-400w.webp' },
    { width: 800, url: '/assets/responsive/TAN_3852_4f0e8161-800w.webp' },
    { width: 1200, url: '/assets/responsive/TAN_3852_4f0e8161-1200w.webp' },
    { width: 1600, url: '/assets/responsive/TAN_3852_4f0e8161-1600w.webp' },
  ],
  '/assets/aistudio/TAN_3523_000e7731.JPG': [
    { width: 400, url: '/assets/responsive/TAN_3523_000e7731-400w.webp' },
    { width: 800, url: '/assets/responsive/TAN_3523_000e7731-800w.webp' },
    { width: 1200, url: '/assets/responsive/TAN_3523_000e7731-1200w.webp' },
    { width: 1600, url: '/assets/responsive/TAN_3523_000e7731-1600w.webp' },
  ],
  '/assets/aistudio/TAN_3475_52c02d44.JPG': [
    { width: 400, url: '/assets/responsive/TAN_3475_52c02d44-400w.webp' },
    { width: 800, url: '/assets/responsive/TAN_3475_52c02d44-800w.webp' },
    { width: 1200, url: '/assets/responsive/TAN_3475_52c02d44-1200w.webp' },
    { width: 1600, url: '/assets/responsive/TAN_3475_52c02d44-1600w.webp' },
  ],
  '/assets/aistudio/TAN_3537_def34e60.JPG': [
    { width: 400, url: '/assets/responsive/TAN_3537_def34e60-400w.webp' },
    { width: 800, url: '/assets/responsive/TAN_3537_def34e60-800w.webp' },
    { width: 1200, url: '/assets/responsive/TAN_3537_def34e60-1200w.webp' },
    { width: 1600, url: '/assets/responsive/TAN_3537_def34e60-1600w.webp' },
  ],
  '/assets/aistudio/TAN_3397_8c1a6129.JPG': [
    { width: 400, url: '/assets/responsive/TAN_3397_8c1a6129-400w.webp' },
    { width: 800, url: '/assets/responsive/TAN_3397_8c1a6129-800w.webp' },
    { width: 1200, url: '/assets/responsive/TAN_3397_8c1a6129-1200w.webp' },
    { width: 1600, url: '/assets/responsive/TAN_3397_8c1a6129-1600w.webp' },
  ],
  '/src/assets/images/hero_studio_camera_1794814741059.jpg': [
    { width: 400, url: '/assets/responsive/hero_studio_camera_1794814741059-400w.webp' },
    { width: 800, url: '/assets/responsive/hero_studio_camera_1794814741059-800w.webp' },
    { width: 1200, url: '/assets/responsive/hero_studio_camera_1794814741059-1200w.webp' },
  ],
};

function normalizeAssetPath(src: string): string {
  if (!src) return '';
  if (src.startsWith('data:') || src.startsWith('blob:')) return src;
  try {
    if (src.startsWith('http://') || src.startsWith('https://')) {
      return new URL(src).pathname;
    }
  } catch {
    // Ignore invalid URL parse
  }
  return src;
}

export function getResponsiveVariants(src: string): ResponsiveVariant[] | null {
  const path = normalizeAssetPath(src);
  return STATIC_RESPONSIVE_MAP[path] || null;
}

export function getResponsiveSrcSet(src: string, maxWidthLimit?: number): string | undefined {
  const variants = getResponsiveVariants(src);
  if (!variants || variants.length === 0) return undefined;

  const filtered =
    typeof maxWidthLimit === 'number'
      ? variants.filter((v, idx) => idx === 0 || v.width <= maxWidthLimit)
      : variants;

  const list = filtered.length > 0 ? filtered : [variants[0]];
  return list.map((v) => `${v.url} ${v.width}w`).join(', ');
}

export function pickBestSourceForWidth(src: string, targetWidth: number): string {
  const variants = getResponsiveVariants(src);
  if (!variants || variants.length === 0) return src;

  for (const variant of variants) {
    if (variant.width >= targetWidth) {
      return variant.url;
    }
  }
  return variants[variants.length - 1].url;
}

export function computeResponsiveTargetWidths(maxEdge: number): number[] {
  const clampedMax = Math.max(200, Math.round(maxEdge));
  const candidates = [360, 640, 960, 1280].filter((w) => w < clampedMax * 0.88);
  if (candidates.length === 0) {
    return [clampedMax];
  }
  return [...candidates.slice(-1), clampedMax];
}
