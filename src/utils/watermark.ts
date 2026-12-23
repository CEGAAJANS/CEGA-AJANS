import type { WatermarkConfig } from '../types';
import { computeResponsiveTargetWidths, pickBestSourceForWidth } from './responsiveImage';

export const OFFICIAL_LOGO_URL = '/assets/aistudio/watermark_logo_2026.webp';

export const DEFAULT_WATERMARK_CONFIG: WatermarkConfig = {
  text: 'CEGAAJANS',
  pattern: 'cegaajans',
  opacity: 0.42,
  fontSize: 30,
  color: 'yellow',
  angle: 0,
};

interface CachedWatermarkLogo {
  element: CanvasImageSource;
  width: number;
  height: number;
}

let cachedWatermarkLogo: CachedWatermarkLogo | null = null;
let watermarkLogoPromise: Promise<CachedWatermarkLogo | null> | null = null;

function createCroppedLogoSource(img: HTMLImageElement): CachedWatermarkLogo {
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  // Tightly crop transparent padding around the wordmark (6250x6250 -> 5667x1960 content bounds)
  let sx = 0;
  let sy = 0;
  let sw = natW;
  let sh = natH;
  if (natW === 6250 && natH === 6250) {
    sx = 291;
    sy = 2145;
    sw = 5667;
    sh = 1960;
  }

  const targetW = Math.min(480, sw);
  const targetH = Math.max(1, Math.round((targetW * sh) / sw));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { element: img, width: natW, height: natH };
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, targetW, targetH);
  return { element: canvas, width: targetW, height: targetH };
}

export function ensureWatermarkLogoLoaded(): Promise<CachedWatermarkLogo | null> {
  if (cachedWatermarkLogo) {
    return Promise.resolve(cachedWatermarkLogo);
  }
  if (watermarkLogoPromise) return watermarkLogoPromise;
  if (typeof window === 'undefined') return Promise.resolve(null);

  watermarkLogoPromise = new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      cachedWatermarkLogo = createCroppedLogoSource(img);
      resolve(cachedWatermarkLogo);
    };
    img.onerror = () => {
      resolve(null);
    };
    img.src = OFFICIAL_LOGO_URL;
  });
  return watermarkLogoPromise;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Görsel yüklenemedi.'));
    img.src = src;
  });
}

function encodeCanvasOptimal(canvas: HTMLCanvasElement, quality = 0.82): string {
  const webp = canvas.toDataURL('image/webp', quality);
  if (webp.startsWith('data:image/webp')) {
    return webp;
  }
  return canvas.toDataURL('image/jpeg', quality);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Dosya okunamadı.'));
    reader.readAsDataURL(file);
  });
}

function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const objectUrl = URL.createObjectURL(file);
    return loadImage(objectUrl)
      .catch(() => readFileAsDataUrl(file).then(loadImage))
      .finally(() => {
        URL.revokeObjectURL(objectUrl);
      });
  }
  return readFileAsDataUrl(file).then(loadImage);
}

function estimateDataUrlBytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function drawCegaAjansEmblemTile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  unit: number,
  primaryColor: string,
  outlineColor: string
) {
  const fs = Math.max(12, unit * 0.21);
  const iconR = fs * 0.44;
  const gap = iconR * 1.18;

  ctx.save();
  ctx.translate(cx, cy);

  ctx.font = `600 ${fs}px "Plus Jakarta Sans", "Bricolage Grotesque", sans-serif`;
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const drawPass = (isOutline: boolean) => {
    ctx.strokeStyle = isOutline ? outlineColor : primaryColor;
    ctx.fillStyle = isOutline ? outlineColor : primaryColor;
    ctx.lineWidth = isOutline ? Math.max(2, fs * 0.14) : Math.max(1.2, fs * 0.07);

    // Left "ceg"
    ctx.textAlign = 'right';
    if (isOutline) {
      ctx.strokeText('ceg', -gap, 0);
    } else {
      ctx.fillText('ceg', -gap, 0);
    }

    // Right "jans"
    ctx.textAlign = 'left';
    if (isOutline) {
      ctx.strokeText('jans', gap, 0);
    } else {
      ctx.fillText('jans', gap, 0);
    }

    // Stylized CegaAjans camera-aperture emblem in center (replacing 'a')
    ctx.beginPath();
    ctx.arc(0, 0, iconR, -Math.PI * 0.15, Math.PI * 1.72);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, iconR * 0.56, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, iconR * 0.24, 0, Math.PI * 2);
    ctx.fill();

    // Subtle upper shutter/wing ticks above emblem
    ctx.beginPath();
    ctx.moveTo(-iconR * 0.55, -iconR * 0.95);
    ctx.quadraticCurveTo(0, -iconR * 1.38, iconR * 0.72, -iconR * 1.05);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-iconR * 0.85, -iconR * 0.72);
    ctx.quadraticCurveTo(-iconR * 0.15, -iconR * 1.15, iconR * 0.45, -iconR * 0.88);
    ctx.stroke();

    // Bottom horizontal rules + "PHOTOGRAPHY"
    const subFs = Math.max(6, fs * 0.26);
    const subY = fs * 0.68;
    ctx.font = `700 ${subFs}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    const subText = 'P H O T O G R A P H Y';
    const subW = ctx.measureText(subText).width;

    if (isOutline) {
      ctx.strokeText(subText, 0, subY);
    } else {
      ctx.fillText(subText, 0, subY);
    }

    const linePad = subW * 0.5 + fs * 0.14;
    const lineEnd = unit * 0.38;
    if (lineEnd > linePad) {
      ctx.lineWidth = isOutline ? Math.max(1.5, subFs * 0.35) : Math.max(0.8, subFs * 0.18);
      ctx.beginPath();
      ctx.moveTo(-lineEnd, subY);
      ctx.lineTo(-linePad, subY);
      ctx.moveTo(linePad, subY);
      ctx.lineTo(lineEnd, subY);
      ctx.stroke();
    }

    // Restore main font for next pass
    ctx.font = `600 ${fs}px "Plus Jakarta Sans", "Bricolage Grotesque", sans-serif`;
  };

  drawPass(true);
  drawPass(false);
  ctx.restore();
}

export function drawWatermarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  config: WatermarkConfig,
  numeratorLabel?: string
) {
  const text = (config.text || 'CEGAAJANS').trim().toUpperCase();
  const baseUnit = Math.max(width, height);
  const computedFontSize = Math.max(14, Math.round((baseUnit / 1000) * config.fontSize * 1.15));
  const primaryColor =
    config.color === 'yellow'
      ? `rgba(242, 183, 5, ${config.opacity})`
      : `rgba(255, 255, 255, ${config.opacity})`;
  const secondaryStroke = `rgba(5, 5, 5, ${Math.min(0.68, config.opacity + 0.2)})`;

  ctx.save();

  // Layer 1: Anti-AI fine diagonal security guilloche lattice across the entire frame
  // Prevents clean contextual patch prediction by AI watermark-removal / inpainting tools
  const meshSpacing = Math.max(34, Math.round(baseUnit * 0.052));
  const diagSpan = width + height;
  ctx.save();
  ctx.lineWidth = Math.max(0.8, baseUnit * 0.0011);
  ctx.strokeStyle =
    config.color === 'yellow'
      ? `rgba(242, 183, 5, ${Math.min(0.18, config.opacity * 0.34)})`
      : `rgba(255, 255, 255, ${Math.min(0.16, config.opacity * 0.3)})`;
  ctx.beginPath();
  for (let d = -height; d <= diagSpan; d += meshSpacing) {
    ctx.moveTo(d, 0);
    ctx.lineTo(d - height, height);
  }
  ctx.stroke();

  ctx.strokeStyle = `rgba(5, 5, 5, ${Math.min(0.22, config.opacity * 0.42)})`;
  ctx.beginPath();
  for (let d = -height; d <= diagSpan; d += meshSpacing) {
    ctx.moveTo(d, height);
    ctx.lineTo(d - height, 0);
  }
  ctx.stroke();
  ctx.restore();

  ctx.font = `700 ${computedFontSize}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, Math.round(computedFontSize * 0.08));

  if (config.pattern === 'cegaajans') {
    const scaleFactor = Math.max(0.6, Math.min(1.75, (config.fontSize || 30) / 30));
    const tileW = Math.max(102, baseUnit * 0.125 * scaleFactor);
    const stepX = tileW * 0.96;
    const stepY = tileW * 0.44;
    const rad = ((config.angle || 0) * Math.PI) / 180;

    ctx.translate(width / 2, height / 2);
    if (rad !== 0) {
      ctx.rotate(rad);
    }

    const boundX = rad === 0 ? width * 0.56 : Math.hypot(width, height) * 0.65;
    const boundY = rad === 0 ? height * 0.56 : Math.hypot(width, height) * 0.65;

    const logoSource =
      cachedWatermarkLogo && cachedWatermarkLogo.width > 0 ? cachedWatermarkLogo : null;

    // Layer 3: Non-uniform multi-scale & micro-angled official logo matrix
    if (logoSource) {
      const aspect = logoSource.height / logoSource.width;
      ctx.globalAlpha = Math.max(0.38, config.opacity);
      ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
      ctx.shadowBlur = 3;
      if (config.color === 'white') {
        ctx.filter = 'brightness(0) invert(1)';
      }

      let row = 0;
      for (let y = -boundY; y <= boundY; y += stepY) {
        const offset = row % 2 === 0 ? 0 : stepX * 0.34;
        let col = 0;
        for (let x = -boundX; x <= boundX; x += stepX) {
          const jitterScale = (row + col) % 2 === 0 ? 1.06 : 0.92;
          const jitterAngle = ((row + col) % 3 === 0 ? -1 : 1) * 0.095;
          const drawW = tileW * jitterScale;
          const drawH = drawW * aspect;

          ctx.save();
          ctx.translate(x + offset, y);
          ctx.rotate(jitterAngle);
          ctx.drawImage(logoSource.element, -drawW / 2, -drawH / 2, drawW, drawH);
          ctx.restore();
          col += 1;
        }
        row += 1;
      }
    } else {
      let row = 0;
      for (let y = -boundY; y <= boundY; y += stepY) {
        const offset = row % 2 === 0 ? 0 : stepX * 0.25;
        for (let x = -boundX; x <= boundX; x += stepX) {
          drawCegaAjansEmblemTile(ctx, x + offset, y, tileW, primaryColor, secondaryStroke);
        }
        row += 1;
      }
    }
  } else if (config.pattern === 'diagonal') {
    const rad = (config.angle * Math.PI) / 180;
    const textMetrics = ctx.measureText(text);
    const stepX = Math.max(textMetrics.width + computedFontSize * 3.2, baseUnit * 0.28);
    const stepY = Math.max(computedFontSize * 4.4, baseUnit * 0.22);

    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad);

    const bound = Math.hypot(width, height);
    let row = 0;
    for (let y = -bound; y <= bound; y += stepY) {
      const offset = row % 2 === 0 ? 0 : stepX * 0.5;
      for (let x = -bound; x <= bound; x += stepX) {
        ctx.strokeStyle = secondaryStroke;
        ctx.strokeText(text, x + offset, y);
        ctx.fillStyle = primaryColor;
        ctx.fillText(text, x + offset, y);
      }
      row += 1;
    }
  } else if (config.pattern === 'center') {
    const rad = (config.angle * Math.PI) / 180;
    const largeFont = Math.round(computedFontSize * 1.7);
    ctx.font = `700 ${largeFont}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
    ctx.translate(width / 2, height / 2);
    ctx.rotate(rad);

    const boxW = Math.min(width * 0.68, ctx.measureText(text).width + largeFont * 1.4);
    const boxH = largeFont * 2.1;
    ctx.strokeStyle = primaryColor;
    ctx.lineWidth = Math.max(2, Math.round(largeFont * 0.06));
    ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);

    ctx.strokeStyle = secondaryStroke;
    ctx.lineWidth = Math.max(2, Math.round(largeFont * 0.08));
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = primaryColor;
    ctx.fillText(text, 0, 0);
  } else {
    // Corner signature bar
    const padX = Math.max(24, Math.round(width * 0.035));
    const padY = Math.max(20, Math.round(height * 0.035));
    const cornerFont = Math.max(14, Math.round(computedFontSize * 0.95));
    ctx.font = `700 ${cornerFont}px "Bricolage Grotesque", "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';

    const label = `© ${text}`;
    ctx.strokeStyle = secondaryStroke;
    ctx.lineWidth = Math.max(2, Math.round(cornerFont * 0.1));
    ctx.strokeText(label, width - padX, height - padY);
    ctx.fillStyle = primaryColor;
    ctx.fillText(label, width - padX, height - padY);
  }

  ctx.restore();

  // Optional bottom photo numerator bar inside a semi-transparent dark capsule
  if (numeratorLabel) {
    ctx.save();
    const bottomFs = Math.max(20, Math.round(baseUnit * 0.034));
    ctx.font = `800 ${bottomFs}px "JetBrains Mono", "Plus Jakarta Sans", sans-serif`;
    if ('letterSpacing' in ctx) {
      (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = '0.03em';
    }
    const textMetrics = ctx.measureText(numeratorLabel);
    const padX = Math.max(12, Math.round(bottomFs * 0.58));
    const padY = Math.max(6, Math.round(bottomFs * 0.28));
    const pillW = Math.ceil(textMetrics.width + padX * 2);
    const pillH = Math.ceil(bottomFs + padY * 2);
    const bottomMargin = Math.max(10, Math.round(height * 0.022));
    const pillX = Math.round((width - pillW) / 2);
    const pillY = Math.round(height - bottomMargin - pillH);
    const radius = Math.round(pillH / 2);

    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(pillX, pillY, pillW, pillH, radius);
    } else {
      ctx.moveTo(pillX + radius, pillY);
      ctx.lineTo(pillX + pillW - radius, pillY);
      ctx.quadraticCurveTo(pillX + pillW, pillY, pillX + pillW, pillY + radius);
      ctx.lineTo(pillX + pillW, pillY + pillH - radius);
      ctx.quadraticCurveTo(pillX + pillW, pillY + pillH, pillX + pillW - radius, pillY + pillH);
      ctx.lineTo(pillX + radius, pillY + pillH);
      ctx.quadraticCurveTo(pillX, pillY + pillH, pillX, pillY + pillH - radius);
      ctx.lineTo(pillX, pillY + radius);
      ctx.quadraticCurveTo(pillX, pillY, pillX + radius, pillY);
      ctx.closePath();
    }
    ctx.fillStyle = 'rgba(12, 16, 23, 0.72)';
    ctx.fill();
    ctx.lineWidth = Math.max(1, Math.round(bottomFs * 0.05));
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.98)';
    ctx.fillText(numeratorLabel, width / 2, pillY + pillH / 2 + Math.round(bottomFs * 0.03));
    ctx.restore();
  }
}

export async function compressImageToWebP(
  file: File,
  maxEdge = 1920,
  quality = 0.82
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImageFromFile(file);
  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  const scale = Math.min(1, maxEdge / Math.max(natW, natH));
  const targetW = Math.max(1, Math.round(natW * scale));
  const targetH = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas bağlamı başlatılamadı.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, targetW, targetH);

  return {
    dataUrl: encodeCanvasOptimal(canvas, quality),
    width: targetW,
    height: targetH,
  };
}

export async function processImageWithWatermark(
  file: File,
  config: WatermarkConfig,
  numeratorLabel?: string
): Promise<{
  thumbnailDataUrl: string;
  previewDataUrl: string;
  originalDataUrl: string;
  width: number;
  height: number;
  fileSizeLabel: string;
}> {
  const [img] = await Promise.all([
    loadImageFromFile(file),
    ensureWatermarkLogoLoaded(),
  ]);

  const natW = img.naturalWidth || img.width;
  const natH = img.naturalHeight || img.height;

  // 1. Resize longest edge to max 1920px while maintaining exact aspect ratio
  const maxMasterEdge = 1920;
  const scale1920 = Math.min(1, maxMasterEdge / Math.max(natW, natH));
  const targetW = Math.max(1, Math.round(natW * scale1920));
  const targetH = Math.max(1, Math.round(natH * scale1920));

  // Clean (unwatermarked) 1920px WebP @ 0.82 canvas
  const cleanCanvas = document.createElement('canvas');
  cleanCanvas.width = targetW;
  cleanCanvas.height = targetH;
  const cleanCtx = cleanCanvas.getContext('2d');
  if (!cleanCtx) {
    throw new Error('Canvas bağlamı başlatılamadı.');
  }
  cleanCtx.imageSmoothingEnabled = true;
  cleanCtx.imageSmoothingQuality = 'high';
  cleanCtx.drawImage(img, 0, 0, targetW, targetH);
  const originalDataUrl = encodeCanvasOptimal(cleanCanvas, 0.82);

  // 2. Apply permanent watermark + numerator directly on the resized 1920px canvas -> WebP @ 0.82
  const wmCanvas = document.createElement('canvas');
  wmCanvas.width = targetW;
  wmCanvas.height = targetH;
  const wmCtx = wmCanvas.getContext('2d');
  if (!wmCtx) {
    throw new Error('Canvas bağlamı başlatılamadı.');
  }
  wmCtx.imageSmoothingEnabled = true;
  wmCtx.imageSmoothingQuality = 'high';
  wmCtx.drawImage(cleanCanvas, 0, 0, targetW, targetH);
  drawWatermarkOnCanvas(wmCtx, targetW, targetH, config, numeratorLabel);
  const previewDataUrl = encodeCanvasOptimal(wmCanvas, 0.82);

  // 3. Downscale the already-watermarked 1920px canvas to a lightweight 600px wide WebP thumbnail
  // Guarantees zero shift, zero distortion, and zero cropping of watermarks or numerators
  const thumbScale = Math.min(1, 600 / targetW);
  const thumbW = Math.max(1, Math.round(targetW * thumbScale));
  const thumbH = Math.max(1, Math.round(targetH * thumbScale));

  let thumbnailDataUrl = previewDataUrl;
  if (thumbW < targetW) {
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = thumbW;
    thumbCanvas.height = thumbH;
    const thumbCtx = thumbCanvas.getContext('2d');
    if (thumbCtx) {
      thumbCtx.imageSmoothingEnabled = true;
      thumbCtx.imageSmoothingQuality = 'high';
      thumbCtx.drawImage(wmCanvas, 0, 0, thumbW, thumbH);
      thumbnailDataUrl = encodeCanvasOptimal(thumbCanvas, 0.82);
    }
  }

  const compressedBytes = estimateDataUrlBytes(previewDataUrl);

  return {
    thumbnailDataUrl,
    previewDataUrl,
    originalDataUrl,
    width: targetW,
    height: targetH,
    fileSizeLabel: formatFileSize(compressedBytes || file.size),
  };
}

let activeCanvasJobs = 0;
const canvasJobQueue: Array<() => void> = [];

function withCanvasSlot<T>(task: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const run = () => {
      activeCanvasJobs += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeCanvasJobs -= 1;
          const next = canvasJobQueue.shift();
          if (next) next();
        });
    };
    if (activeCanvasJobs < 6) {
      run();
    } else {
      canvasJobQueue.push(run);
    }
  });
}

async function loadOptimalSourceImage(src: string, maxEdge: number): Promise<HTMLImageElement> {
  const optimalSrc = pickBestSourceForWidth(src, maxEdge);
  try {
    return await loadImage(optimalSrc);
  } catch {
    if (optimalSrc !== src) {
      return loadImage(src);
    }
    throw new Error('Görsel yüklenemedi.');
  }
}

export async function renderResponsiveWatermarkedSetFromUrl(
  src: string,
  config: WatermarkConfig,
  maxEdge = 600,
  numeratorLabel?: string
): Promise<{ src: string; srcSet?: string }> {
  return withCanvasSlot(async () => {
    const [img] = await Promise.all([
      loadOptimalSourceImage(src, maxEdge),
      ensureWatermarkLogoLoaded(),
    ]);
    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    const scale = Math.min(1, maxEdge / Math.max(natW, natH));
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas bağlamı oluşturulamadı.');

    ctx.drawImage(img, 0, 0, w, h);
    drawWatermarkOnCanvas(ctx, w, h, config, numeratorLabel);
    const primaryDataUrl = encodeCanvasOptimal(canvas, 0.82);

    const targetWidths = computeResponsiveTargetWidths(maxEdge);
    if (targetWidths.length <= 1) {
      return { src: primaryDataUrl };
    }

    const entries: string[] = [];
    for (const targetW of targetWidths) {
      if (targetW >= maxEdge || targetW >= w) {
        entries.push(`${primaryDataUrl} ${w}w`);
        continue;
      }
      const ratio = targetW / Math.max(w, h);
      const sw = Math.max(1, Math.round(w * ratio));
      const sh = Math.max(1, Math.round(h * ratio));
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = sw;
      thumbCanvas.height = sh;
      const tCtx = thumbCanvas.getContext('2d');
      if (tCtx) {
        tCtx.imageSmoothingEnabled = true;
        tCtx.imageSmoothingQuality = 'high';
        tCtx.drawImage(canvas, 0, 0, sw, sh);
        entries.push(`${encodeCanvasOptimal(thumbCanvas, 0.78)} ${sw}w`);
      }
    }

    return {
      src: primaryDataUrl,
      srcSet: entries.length > 1 ? entries.join(', ') : undefined,
    };
  });
}

export async function renderWatermarkedPreviewFromUrl(
  src: string,
  config: WatermarkConfig,
  maxEdge = 600,
  numeratorLabel?: string
): Promise<string> {
  const result = await renderResponsiveWatermarkedSetFromUrl(
    src,
    config,
    maxEdge,
    numeratorLabel
  );
  return result.src;
}

function drawRoundedPill(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, h / 2, w / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

let webpEncodingSupportCache: Promise<boolean> | null = null;

export function supportsWebpEncoding(): Promise<boolean> {
  if (webpEncodingSupportCache) {
    return webpEncodingSupportCache;
  }
  webpEncodingSupportCache = new Promise<boolean>((resolve) => {
    try {
      const testCanvas = document.createElement('canvas');
      testCanvas.width = 2;
      testCanvas.height = 2;
      if (typeof testCanvas.toBlob !== 'function') {
        resolve(false);
        return;
      }
      testCanvas.toBlob(
        (blob) => {
          resolve(Boolean(blob && blob.type === 'image/webp'));
        },
        'image/webp',
        0.8
      );
    } catch {
      resolve(false);
    }
  });
  return webpEncodingSupportCache;
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: 'image/webp' | 'image/jpeg' | 'image/png',
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function canvasToOptimalBlob(
  canvas: HTMLCanvasElement,
  quality: number,
  preferredMimeType: 'image/webp' | 'image/jpeg' = 'image/webp'
): Promise<{ blob: Blob; mimeType: 'image/webp' | 'image/jpeg' }> {
  if (preferredMimeType === 'image/webp') {
    const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
    if (webpBlob && webpBlob.type === 'image/webp') {
      return { blob: webpBlob, mimeType: 'image/webp' };
    }
  }

  const jpegQuality = preferredMimeType === 'image/webp' ? Math.min(0.92, quality + 0.02) : quality;
  const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', jpegQuality);
  if (!jpegBlob) {
    throw new Error('Fotoğraf optimize edilmiş formata dönüştürülemedi.');
  }
  return { blob: jpegBlob, mimeType: 'image/jpeg' };
}

/**
 * Progressive 2x stepped downscale helper so 4000px-6000px DSLR sources stay razor-sharp
 * instead of suffering single-pass bilinear softness or moire.
 */
function drawProgressiveDownscale(
  source: ImageBitmap | HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetCtx: CanvasRenderingContext2D,
  targetW: number,
  targetH: number
): void {
  targetCtx.imageSmoothingEnabled = true;
  targetCtx.imageSmoothingQuality = 'high';

  // Single pass if shrink ratio is <= 2x
  if (sw <= targetW * 2 && sh <= targetH * 2) {
    targetCtx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);
    return;
  }

  let curW = Math.max(targetW, Math.round(sw * 0.5));
  let curH = Math.max(targetH, Math.round(sh * 0.5));

  let workCanvas = document.createElement('canvas');
  workCanvas.width = curW;
  workCanvas.height = curH;
  let workCtx = workCanvas.getContext('2d');
  if (!workCtx) {
    targetCtx.drawImage(source, sx, sy, sw, sh, 0, 0, targetW, targetH);
    return;
  }
  workCtx.imageSmoothingEnabled = true;
  workCtx.imageSmoothingQuality = 'high';
  workCtx.drawImage(source, sx, sy, sw, sh, 0, 0, curW, curH);

  while (curW * 0.5 > targetW * 1.15 && curH * 0.5 > targetH * 1.15) {
    const nextW = Math.max(targetW, Math.round(curW * 0.5));
    const nextH = Math.max(targetH, Math.round(curH * 0.5));
    const nextCanvas = document.createElement('canvas');
    nextCanvas.width = nextW;
    nextCanvas.height = nextH;
    const nextCtx = nextCanvas.getContext('2d');
    if (!nextCtx) break;
    nextCtx.imageSmoothingEnabled = true;
    nextCtx.imageSmoothingQuality = 'high';
    nextCtx.drawImage(workCanvas, 0, 0, curW, curH, 0, 0, nextW, nextH);
    workCanvas.width = 0;
    workCanvas.height = 0;
    workCanvas = nextCanvas;
    workCtx = nextCtx;
    curW = nextW;
    curH = nextH;
  }

  targetCtx.drawImage(workCanvas, 0, 0, curW, curH, 0, 0, targetW, targetH);
  workCanvas.width = 0;
  workCanvas.height = 0;
}

/**
 * Memory-safe Canvas preprocessing for bulk R2 match album uploads:
 * 1) Scales width down to max 1200px (maintaining aspect ratio)
 * 2) Renders a horizontal+vertical tiled watermark across the entire surface at 28% opacity
 *    using CegaAjans Photography logo (falling back to "CEGAAJANS PHOTOGRAPHY" text if unavailable)
 * 3) Renders continuous global sequence code (#0001, #0002...) inside a dark translucent pill badge at bottom-center
 * 4) Exports optimized WebP (0.80 quality, with automatic JPEG fallback) and releases canvas/bitmap memory immediately
 */
export async function processMatchPhotoForR2(
  file: File,
  codeLabel: string,
  maxWidth = 1200,
  quality = 0.8,
  preferredMimeType: 'image/webp' | 'image/jpeg' = 'image/webp'
): Promise<{ blob: Blob; width: number; height: number; mimeType: 'image/webp' | 'image/jpeg' }> {
  const logoSource = await ensureWatermarkLogoLoaded();

  let bitmap: ImageBitmap | null = null;
  let fallbackImg: HTMLImageElement | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
    } else {
      fallbackImg = await loadImageFromFile(file);
    }
  } catch {
    fallbackImg = await loadImageFromFile(file);
  }

  const natW = bitmap ? bitmap.width : fallbackImg ? fallbackImg.naturalWidth || fallbackImg.width : 0;
  const natH = bitmap ? bitmap.height : fallbackImg ? fallbackImg.naturalHeight || fallbackImg.height : 0;

  if (!natW || !natH) {
    bitmap?.close();
    throw new Error(`Geçersiz görsel dosyası: ${file.name}`);
  }

  const scale = natW > maxWidth ? maxWidth / natW : 1;
  const targetW = Math.max(1, Math.round(natW * scale));
  const targetH = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap?.close();
    throw new Error('Canvas 2D bağlamı oluşturulamadı.');
  }

  try {
    const sourceEl = bitmap ?? fallbackImg;
    if (sourceEl) {
      drawProgressiveDownscale(sourceEl, 0, 0, natW, natH, ctx, targetW, targetH);
    }

    // Release decoded source bitmap early to keep RAM flat during large batch uploads
    bitmap?.close();
    bitmap = null;
    fallbackImg = null;

    // 2) Full-surface dense horizontal + vertical staggered logo matrix at 28% opacity
    ctx.save();
    ctx.globalAlpha = 0.28;
    const baseUnit = Math.max(targetW, targetH);

    if (logoSource && logoSource.width > 0 && logoSource.height > 0) {
      const tileW = Math.max(106, Math.round(baseUnit * 0.14));
      const tileH = Math.max(34, Math.round((tileW * logoSource.height) / logoSource.width));
      const stepX = Math.round(tileW * 1.22);
      const stepY = Math.round(tileH * 1.62);

      ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
      ctx.shadowBlur = 2;

      let row = 0;
      for (let y = Math.round(tileH * 0.52); y < targetH + tileH; y += stepY) {
        const offsetX = row % 2 === 0 ? 0 : Math.round(stepX * 0.5);
        for (let x = -stepX + offsetX; x < targetW + tileW; x += stepX) {
          ctx.drawImage(logoSource.element, x, y - tileH / 2, tileW, tileH);
        }
        row += 1;
      }
    } else {
      const fontSize = Math.max(15, Math.round(baseUnit * 0.021));
      ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", "Bricolage Grotesque", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#FFFFFF';
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
      ctx.lineWidth = Math.max(1.5, fontSize * 0.08);

      const brandText = 'CEGAAJANS PHOTOGRAPHY';
      const measured = ctx.measureText(brandText).width;
      const stepX = Math.round(measured + fontSize * 2.2);
      const stepY = Math.round(fontSize * 3.4);

      let row = 0;
      for (let y = Math.round(stepY * 0.4); y < targetH + stepY; y += stepY) {
        const offsetX = row % 2 === 0 ? 0 : Math.round(stepX * 0.5);
        for (let x = -stepX + offsetX; x < targetW + stepX; x += stepX) {
          ctx.strokeText(brandText, x, y);
          ctx.fillText(brandText, x, y);
        }
        row += 1;
      }
    }
    ctx.restore();

    // 3) Bottom-center dark translucent pill badge with continuous global sequence code (#0001)
    if (codeLabel) {
      ctx.save();
      const pillFontSize = Math.max(18, Math.round(Math.min(targetW, targetH) * 0.032));
      ctx.font = `800 ${pillFontSize}px "JetBrains Mono", "Plus Jakarta Sans", monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const textWidth = ctx.measureText(codeLabel).width;
      const padX = Math.round(pillFontSize * 0.85);
      const padY = Math.round(pillFontSize * 0.42);
      const pillW = Math.round(textWidth + padX * 2);
      const pillH = Math.round(pillFontSize + padY * 2);
      const bottomMargin = Math.max(16, Math.round(targetH * 0.026));
      const pillX = Math.round((targetW - pillW) / 2);
      const pillY = Math.round(targetH - pillH - bottomMargin);

      drawRoundedPill(ctx, pillX, pillY, pillW, pillH, pillH / 2);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
      ctx.fill();
      ctx.lineWidth = Math.max(1.2, pillFontSize * 0.06);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(codeLabel, targetW / 2, pillY + pillH / 2 + 1);
      ctx.restore();
    }

    const { blob, mimeType } = await canvasToOptimalBlob(canvas, quality, preferredMimeType);
    return { blob, width: targetW, height: targetH, mimeType };
  } finally {
    bitmap?.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function processNewsCoverForR2(
  file: File,
  maxWidth = 1600,
  quality = 0.9,
  preferredMimeType: 'image/webp' | 'image/jpeg' = 'image/webp'
): Promise<{ blob: Blob; width: number; height: number; mimeType: 'image/webp' | 'image/jpeg' }> {
  let bitmap: ImageBitmap | null = null;
  let fallbackImg: HTMLImageElement | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
    } else {
      fallbackImg = await loadImageFromFile(file);
    }
  } catch {
    fallbackImg = await loadImageFromFile(file);
  }

  const natW = bitmap ? bitmap.width : fallbackImg ? fallbackImg.naturalWidth || fallbackImg.width : 0;
  const natH = bitmap ? bitmap.height : fallbackImg ? fallbackImg.naturalHeight || fallbackImg.height : 0;
  if (!natW || !natH) {
    bitmap?.close();
    throw new Error('Kapak fotoğrafı okunamadı.');
  }

  const scale = natW > maxWidth ? maxWidth / natW : 1;
  const targetW = Math.max(1, Math.round(natW * scale));
  const targetH = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap?.close();
    throw new Error('Canvas 2D bağlamı oluşturulamadı.');
  }

  try {
    const sourceEl = bitmap ?? fallbackImg;
    if (sourceEl) {
      drawProgressiveDownscale(sourceEl, 0, 0, natW, natH, ctx, targetW, targetH);
    }
    bitmap?.close();
    bitmap = null;
    fallbackImg = null;
    const { blob, mimeType } = await canvasToOptimalBlob(canvas, quality, preferredMimeType);
    return { blob, width: targetW, height: targetH, mimeType };
  } finally {
    bitmap?.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Dedicated 1200x630 (1.905:1) Facebook-native JPEG generator for link previews.
 * - Matches Facebook's exact canonical 1200x630 OpenGraph size so Facebook does not downscale or crush bitrate.
 * - Uses stepped 2x progressive downscaling for DSLR clarity and upper-weighted sports framing (yBias=0.22).
 * - Preserves watermark for albums (`watermarked: true`) and leaves news covers clean (`watermarked: false`).
 */
export async function createSocialShareOgJpeg(
  file: File,
  options: {
    watermarked: boolean;
    watermarkCode?: string;
    targetW?: number;
    targetH?: number;
    quality?: number;
  }
): Promise<{ blob: Blob; width: number; height: number; mimeType: 'image/jpeg' }> {
  const targetW = options.targetW ?? 1200;
  const targetH = options.targetH ?? 630;
  const quality = options.quality ?? 0.9;

  const logoSource = options.watermarked ? await ensureWatermarkLogoLoaded() : null;

  let bitmap: ImageBitmap | null = null;
  let fallbackImg: HTMLImageElement | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
    } else {
      fallbackImg = await loadImageFromFile(file);
    }
  } catch {
    fallbackImg = await loadImageFromFile(file);
  }

  const natW = bitmap ? bitmap.width : fallbackImg ? fallbackImg.naturalWidth || fallbackImg.width : 0;
  const natH = bitmap ? bitmap.height : fallbackImg ? fallbackImg.naturalHeight || fallbackImg.height : 0;
  if (!natW || !natH) {
    bitmap?.close();
    throw new Error(`Sosyal medya kapağı okunamadı: ${file.name}`);
  }

  // Cover-fit crop to exact 1600x840 with upper-third bias for sports photography
  const srcRatio = natW / natH;
  const targetRatio = targetW / targetH;
  let cropX = 0;
  let cropY = 0;
  let cropW = natW;
  let cropH = natH;

  if (srcRatio > targetRatio) {
    cropW = Math.round(natH * targetRatio);
    cropX = Math.max(0, Math.round((natW - cropW) / 2));
  } else if (srcRatio < targetRatio) {
    cropH = Math.round(natW / targetRatio);
    cropY = Math.max(0, Math.round((natH - cropH) * 0.22));
  }

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap?.close();
    throw new Error('Canvas 2D bağlamı oluşturulamadı.');
  }

  try {
    const sourceEl = bitmap ?? fallbackImg;
    if (sourceEl) {
      drawProgressiveDownscale(sourceEl, cropX, cropY, cropW, cropH, ctx, targetW, targetH);
    }

    bitmap?.close();
    bitmap = null;
    fallbackImg = null;

    if (options.watermarked) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      const baseUnit = Math.max(targetW, targetH);

      if (logoSource && logoSource.width > 0 && logoSource.height > 0) {
        const tileW = Math.max(110, Math.round(baseUnit * 0.13));
        const tileH = Math.max(44, Math.round((tileW * logoSource.height) / logoSource.width));
        const stepX = Math.round(tileW * 1.32);
        const stepY = Math.round(tileH * 1.75);

        ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
        ctx.shadowBlur = 2;

        let row = 0;
        for (let y = Math.round(tileH * 0.55); y < targetH + tileH; y += stepY) {
          const offsetX = row % 2 === 0 ? 0 : Math.round(stepX * 0.5);
          for (let x = -stepX + offsetX; x < targetW + tileW; x += stepX) {
            ctx.drawImage(logoSource.element, x, y - tileH / 2, tileW, tileH);
          }
          row += 1;
        }
      } else {
        const fontSize = Math.max(20, Math.round(baseUnit * 0.02));
        ctx.font = `700 ${fontSize}px "Plus Jakarta Sans", "Bricolage Grotesque", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.55)';
        ctx.lineWidth = Math.max(1.5, fontSize * 0.08);

        const brandText = 'CEGAAJANS PHOTOGRAPHY';
        const measured = ctx.measureText(brandText).width;
        const stepX = Math.round(measured + fontSize * 2.4);
        const stepY = Math.round(fontSize * 3.6);

        let row = 0;
        for (let y = Math.round(stepY * 0.4); y < targetH + stepY; y += stepY) {
          const offsetX = row % 2 === 0 ? 0 : Math.round(stepX * 0.5);
          for (let x = -stepX + offsetX; x < targetW + stepX; x += stepX) {
            ctx.strokeText(brandText, x, y);
            ctx.fillText(brandText, x, y);
          }
          row += 1;
        }
      }
      ctx.restore();

      if (options.watermarkCode) {
        ctx.save();
        const pillFontSize = Math.max(22, Math.round(targetH * 0.03));
        ctx.font = `800 ${pillFontSize}px "JetBrains Mono", "Plus Jakarta Sans", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const textWidth = ctx.measureText(options.watermarkCode).width;
        const padX = Math.round(pillFontSize * 0.85);
        const padY = Math.round(pillFontSize * 0.42);
        const pillW = Math.round(textWidth + padX * 2);
        const pillH = Math.round(pillFontSize + padY * 2);
        const pillX = Math.round((targetW - pillW) / 2);
        const pillY = Math.round(targetH - pillH - Math.round(targetH * 0.032));

        drawRoundedPill(ctx, pillX, pillY, pillW, pillH, pillH / 2);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
        ctx.fill();
        ctx.lineWidth = Math.max(1.4, pillFontSize * 0.06);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.fillText(options.watermarkCode, targetW / 2, pillY + pillH / 2 + 1);
        ctx.restore();
      }
    }

    const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    if (!blob) {
      throw new Error('HD JPEG sosyal medya kapağı oluşturulamadı.');
    }
    return { blob, width: targetW, height: targetH, mimeType: 'image/jpeg' };
  } finally {
    bitmap?.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Prepares sponsor banner creatives for Cloudflare R2 without applying watermarks.
 * Preserves transparent PNGs and passes through properly sized WebP/PNG/JPEG banners intact.
 */
export async function processAdBannerForR2(
  file: File,
  maxWidth = 1920
): Promise<{
  blob: Blob;
  width: number;
  height: number;
  mimeType: 'image/webp' | 'image/png' | 'image/jpeg';
}> {
  let bitmap: ImageBitmap | null = null;
  let fallbackImg: HTMLImageElement | null = null;

  try {
    if (typeof createImageBitmap === 'function') {
      bitmap = await createImageBitmap(file);
    } else {
      fallbackImg = await loadImageFromFile(file);
    }
  } catch {
    fallbackImg = await loadImageFromFile(file);
  }

  const natW = bitmap ? bitmap.width : fallbackImg ? fallbackImg.naturalWidth || fallbackImg.width : 0;
  const natH = bitmap ? bitmap.height : fallbackImg ? fallbackImg.naturalHeight || fallbackImg.height : 0;
  if (!natW || !natH) {
    bitmap?.close();
    throw new Error('Reklam görseli okunamadı.');
  }

  const lowerType = (file.type || '').toLowerCase();
  const isDirectSupportedMime =
    lowerType === 'image/png' || lowerType === 'image/webp' || lowerType === 'image/jpeg';

  if (isDirectSupportedMime && natW <= maxWidth && file.size <= 2 * 1024 * 1024) {
    bitmap?.close();
    return {
      blob: file,
      width: natW,
      height: natH,
      mimeType: lowerType as 'image/webp' | 'image/png' | 'image/jpeg',
    };
  }

  const scale = natW > maxWidth ? maxWidth / natW : 1;
  const targetW = Math.max(1, Math.round(natW * scale));
  const targetH = Math.max(1, Math.round(natH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap?.close();
    throw new Error('Canvas 2D bağlamı oluşturulamadı.');
  }

  try {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    if (bitmap) {
      ctx.drawImage(bitmap, 0, 0, targetW, targetH);
    } else if (fallbackImg) {
      ctx.drawImage(fallbackImg, 0, 0, targetW, targetH);
    }

    if (lowerType === 'image/png') {
      const pngBlob = await canvasToBlob(canvas, 'image/png', 1);
      if (pngBlob) {
        return { blob: pngBlob, width: targetW, height: targetH, mimeType: 'image/png' };
      }
    }

    const canWebp = await supportsWebpEncoding();
    const { blob, mimeType } = await canvasToOptimalBlob(
      canvas,
      0.92,
      canWebp ? 'image/webp' : 'image/jpeg'
    );
    return { blob, width: targetW, height: targetH, mimeType };
  } finally {
    bitmap?.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}
