import { findKtffTeamLogo } from '../data/ktffStaticData';
import type { KtffMatchItem, KtffStandingRow } from '../types';

export type PosterTemplateId = 'G1' | 'G2' | 'G3' | 'G4' | 'G5';
export type PosterContentMode = 'both_week' | 'both_day' | 'standings' | 'weekly' | 'daily';

export interface PosterTemplateOption {
  id: PosterTemplateId;
  name: string;
  subtitle: string;
  aspectLabel: string;
  width: number;
  height: number;
}

export const POSTER_TEMPLATES: PosterTemplateOption[] = [
  {
    id: 'G1',
    name: 'G1 · Siyah-Altın Resmi Yayın',
    subtitle: 'Sosyal medya ve WhatsApp paylaşımı için yüksek kontrastlı koyu altın pano',
    aspectLabel: '3:4 Dikey (1080×1440)',
    width: 1080,
    height: 1440,
  },
  {
    id: 'G2',
    name: 'G2 · Aydınlık Spor Bülteni',
    subtitle: 'Temiz kırık beyaz zeminli editoryal spor gazetesi düzeni',
    aspectLabel: '3:4 Dikey (1080×1440)',
    width: 1080,
    height: 1440,
  },
  {
    id: 'G3',
    name: 'G3 · Gece Stadyumu TV Afişi',
    subtitle: 'Stadyum atmosferli gece yayını skor kartları ve cam puan tablosu',
    aspectLabel: '3:4 Dikey (1080×1440)',
    width: 1080,
    height: 1440,
  },
  {
    id: 'G4',
    name: 'G4 · Çift Sütun Geniş Bülten',
    subtitle: 'Solda sonuçlar sağda puan durumu yan yana yatay pano',
    aspectLabel: '4:3 Yatay (1440×1080)',
    width: 1440,
    height: 1080,
  },
  {
    id: 'G5',
    name: 'G5 · Hikaye & Durum Posteri',
    subtitle: 'Instagram Hikaye ve WhatsApp Durum için altın çerçeveli tam ekran format',
    aspectLabel: '9:16 Story (1080×1920)',
    width: 1080,
    height: 1920,
  },
];

export interface RenderPosterParams {
  template: PosterTemplateId;
  mode: PosterContentMode;
  leagueName: string;
  subtitleText: string;
  matches: KtffMatchItem[];
  standings: KtffStandingRow[];
}

const FONT_DISPLAY = '"Barlow Condensed", "Oswald", "Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
const FONT_BODY = '"Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace';

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

function loadSafeImage(url: string, allowCrossOrigin = false): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  const cacheKey = `${allowCrossOrigin ? 'cors:' : 'same:'}${url}`;
  const existing = imageCache.get(cacheKey);
  if (existing) return existing;

  const promise = new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    if (allowCrossOrigin) {
      img.crossOrigin = 'anonymous';
    }
    const timer = window.setTimeout(() => resolve(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        resolve(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });

  imageCache.set(cacheKey, promise);
  return promise;
}

async function loadTeamCrestImage(teamName: string, fallbackUrl?: string): Promise<HTMLImageElement | null> {
  // Prefer local same-origin /assets/teams/*.webp so canvas NEVER gets tainted by third-party CORS
  const localLogo = findKtffTeamLogo(teamName);
  if (localLogo && localLogo.startsWith('/')) {
    const img = await loadSafeImage(localLogo, false);
    if (img) return img;
  }
  if (fallbackUrl && fallbackUrl.startsWith('/')) {
    const img = await loadSafeImage(fallbackUrl, false);
    if (img) return img;
  }
  // Try CORS load for external URLs if same-origin wasn't available
  const candidate = fallbackUrl || localLogo;
  if (candidate && /^https?:\/\//i.test(candidate)) {
    return loadSafeImage(candidate, true);
  }
  return null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (!text) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 2 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut.trimEnd()}…`;
}

function getTeamMonogramColor(name: string): string {
  const palette = ['#D97706', '#2563EB', '#DC2626', '#059669', '#7C3AED', '#0891B2', '#DB2777'];
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

function drawCrest(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  teamName: string,
  cx: number,
  cy: number,
  size: number,
  isLightTheme: boolean
): void {
  const r = size / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = isLightTheme ? 'rgba(15, 23, 42, 0.14)' : 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();

  if (img) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
    ctx.clip();
    const pad = size * 0.12;
    const avail = size - pad * 2;
    const scale = Math.min(avail / img.naturalWidth, avail / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, cx - dw / 2, cy - dh / 2, dw, dh);
    ctx.restore();
  } else {
    const initials = teamName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p.charAt(0).toUpperCase())
      .join('');
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
    ctx.fillStyle = getTeamMonogramColor(teamName);
    ctx.fill();
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.max(10, Math.round(size * 0.36))}px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials || '?', cx, cy + 1);
  }
  ctx.restore();
}

interface ThemeTokens {
  isLight: boolean;
  bgTop: string;
  bgBottom: string;
  cardBg: string;
  cardBorder: string;
  tableHeaderBg: string;
  tableStripeBg: string;
  textPrimary: string;
  textMuted: string;
  accent: string;
  accentFg: string;
  scoreBg: string;
  scoreFg: string;
  divider: string;
}

function getThemeTokens(template: PosterTemplateId): ThemeTokens {
  if (template === 'G2') {
    return {
      isLight: true,
      bgTop: '#F8FAFC',
      bgBottom: '#EEF2F6',
      cardBg: '#FFFFFF',
      cardBorder: 'rgba(15, 23, 42, 0.12)',
      tableHeaderBg: '#E2E8F0',
      tableStripeBg: 'rgba(15, 23, 42, 0.03)',
      textPrimary: '#0F172A',
      textMuted: '#475569',
      accent: '#D99B00',
      accentFg: '#0F172A',
      scoreBg: '#0F172A',
      scoreFg: '#F8FAFC',
      divider: 'rgba(15, 23, 42, 0.1)',
    };
  }
  if (template === 'G3') {
    return {
      isLight: false,
      bgTop: '#081022',
      bgBottom: '#050811',
      cardBg: 'rgba(14, 22, 42, 0.84)',
      cardBorder: 'rgba(242, 183, 5, 0.32)',
      tableHeaderBg: 'rgba(22, 34, 62, 0.92)',
      tableStripeBg: 'rgba(255, 255, 255, 0.04)',
      textPrimary: '#F8FAFC',
      textMuted: '#94A3B8',
      accent: '#F2B705',
      accentFg: '#090D18',
      scoreBg: '#FFFFFF',
      scoreFg: '#090D18',
      divider: 'rgba(255, 255, 255, 0.1)',
    };
  }
  if (template === 'G4') {
    return {
      isLight: false,
      bgTop: '#0D111C',
      bgBottom: '#070A12',
      cardBg: '#131826',
      cardBorder: 'rgba(255, 255, 255, 0.1)',
      tableHeaderBg: '#1B2235',
      tableStripeBg: 'rgba(255, 255, 255, 0.03)',
      textPrimary: '#F8FAFC',
      textMuted: '#94A3B8',
      accent: '#F2B705',
      accentFg: '#0B0E16',
      scoreBg: '#F2B705',
      scoreFg: '#0B0E16',
      divider: 'rgba(255, 255, 255, 0.1)',
    };
  }
  if (template === 'G5') {
    return {
      isLight: false,
      bgTop: '#101420',
      bgBottom: '#06080E',
      cardBg: '#151A28',
      cardBorder: 'rgba(242, 183, 5, 0.25)',
      tableHeaderBg: '#1C2338',
      tableStripeBg: 'rgba(255, 255, 255, 0.03)',
      textPrimary: '#F8FAFC',
      textMuted: '#94A3B8',
      accent: '#F2B705',
      accentFg: '#0B0E16',
      scoreBg: '#F2B705',
      scoreFg: '#0B0E16',
      divider: 'rgba(255, 255, 255, 0.1)',
    };
  }
  // G1 Default: Obsidian Broadcast Gold
  return {
    isLight: false,
    bgTop: '#0B0E16',
    bgBottom: '#06080E',
    cardBg: '#131824',
    cardBorder: 'rgba(255, 255, 255, 0.1)',
    tableHeaderBg: '#1A2030',
    tableStripeBg: 'rgba(255, 255, 255, 0.03)',
    textPrimary: '#F8FAFC',
    textMuted: '#94A3B8',
    accent: '#F2B705',
    accentFg: '#0B0E16',
    scoreBg: '#F2B705',
    scoreFg: '#0B0E16',
    divider: 'rgba(255, 255, 255, 0.1)',
  };
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  template: PosterTemplateId,
  width: number,
  height: number,
  tokens: ThemeTokens
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, tokens.bgTop);
  grad.addColorStop(1, tokens.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  if (!tokens.isLight) {
    // Subtle stadium floodlight ambient glow
    const glow = ctx.createRadialGradient(width * 0.5, height * 0.14, 20, width * 0.5, height * 0.14, width * 0.72);
    glow.addColorStop(0, template === 'G3' ? 'rgba(242, 183, 5, 0.2)' : 'rgba(242, 183, 5, 0.12)');
    glow.addColorStop(1, 'rgba(242, 183, 5, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, height);
  }

  if (template === 'G3') {
    // Subtle stadium pitch floodlight beams & grass glow at bottom
    const pitchGlow = ctx.createRadialGradient(width * 0.5, height * 0.92, 40, width * 0.5, height * 0.92, width * 0.75);
    pitchGlow.addColorStop(0, 'rgba(16, 185, 129, 0.16)');
    pitchGlow.addColorStop(1, 'rgba(16, 185, 129, 0)');
    ctx.fillStyle = pitchGlow;
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.strokeStyle = 'rgba(242, 183, 5, 0.12)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.moveTo(0, 180 + i * 95);
      ctx.lineTo(width, 90 + i * 95);
      ctx.stroke();
    }
    ctx.restore();
  }

  if (template === 'G5') {
    ctx.save();
    drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 28);
    ctx.strokeStyle = 'rgba(242, 183, 5, 0.45)';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  if (template === 'G2') {
    ctx.save();
    drawRoundedRect(ctx, 24, 24, width - 48, height - 48, 18);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.12)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }
}

function getSectionLabelForMode(mode: PosterContentMode): string {
  switch (mode) {
    case 'daily':
    case 'both_day':
      return 'GÜNÜN SONUÇLARI';
    case 'weekly':
    case 'both_week':
    default:
      return 'HAFTANIN SONUÇLARI';
  }
}

function formatMatchScoreBadge(m: KtffMatchItem): { text: string; isPlayedOrLive: boolean; sub?: string } {
  if (m.isPlayed || m.isLive || m.isHalfTime) {
    const hs = m.homeScore !== '' ? m.homeScore : '0';
    const as = m.awayScore !== '' ? m.awayScore : '0';
    const sub = m.isHalfTime ? 'İY' : m.isLive ? (m.minute || 'CANLI') : m.halfTimeScore ? `İY ${m.halfTimeScore}` : undefined;
    return { text: `${hs} - ${as}`, isPlayedOrLive: true, sub };
  }
  return { text: m.time && m.time !== '00:00' ? m.time : 'VS', isPlayedOrLive: false, sub: m.shortDate };
}

function drawMatchRowsSection(
  ctx: CanvasRenderingContext2D,
  matches: KtffMatchItem[],
  crestMap: Map<string, HTMLImageElement | null>,
  tokens: ThemeTokens,
  x: number,
  y: number,
  w: number,
  maxH: number,
  sectionTitle: string,
  forceSingleColumn: boolean
): number {
  // Title
  ctx.save();
  ctx.fillStyle = tokens.accent;
  ctx.font = `800 22px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(sectionTitle, x, y);
  ctx.restore();

  const listY = y + 34;
  const availH = Math.max(80, maxH - 34);

  if (matches.length === 0) {
    ctx.save();
    drawRoundedRect(ctx, x, listY, w, Math.min(110, availH), 14);
    ctx.fillStyle = tokens.cardBg;
    ctx.fill();
    ctx.strokeStyle = tokens.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = tokens.textMuted;
    ctx.font = `600 18px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Seçili lig ve dönem için karşılaşma bulunamadı.', x + w / 2, listY + Math.min(110, availH) / 2);
    ctx.restore();
    return listY + Math.min(110, availH);
  }

  const useTwoCols = !forceSingleColumn && matches.length > 4 && w >= 860;
  const cols = useTwoCols ? 2 : 1;
  const gapX = useTwoCols ? 16 : 0;
  const maxVisible = useTwoCols ? 12 : 8;
  const visibleMatches = matches.slice(0, maxVisible);
  const rowCount = Math.ceil(visibleMatches.length / cols);
  const gapY = rowCount > 5 ? 8 : 12;
  const rowH = Math.max(48, Math.min(82, Math.floor((availH - (rowCount - 1) * gapY) / rowCount)));
  const cardW = (w - gapX * (cols - 1)) / cols;

  visibleMatches.forEach((m, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const rx = x + col * (cardW + gapX);
    const ry = listY + row * (rowH + gapY);

    ctx.save();
    drawRoundedRect(ctx, rx, ry, cardW, rowH, rowH >= 64 ? 14 : 11);
    ctx.fillStyle = tokens.cardBg;
    ctx.fill();
    ctx.strokeStyle = tokens.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const badge = formatMatchScoreBadge(m);
    const scoreW = useTwoCols ? 94 : 118;
    const scoreH = Math.min(44, Math.max(32, rowH - 18));
    const scoreX = rx + cardW / 2 - scoreW / 2;
    const scoreY = ry + (rowH - scoreH) / 2;

    drawRoundedRect(ctx, scoreX, scoreY, scoreW, scoreH, 10);
    ctx.fillStyle = badge.isPlayedOrLive
      ? tokens.scoreBg
      : tokens.isLight
        ? '#E2E8F0'
        : 'rgba(255,255,255,0.1)';
    ctx.fill();

    ctx.fillStyle = badge.isPlayedOrLive ? tokens.scoreFg : tokens.textPrimary;
    ctx.font = `800 ${useTwoCols ? 20 : 24}px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge.text, rx + cardW / 2, scoreY + scoreH / 2 + 1);

    const crestSize = Math.min(34, Math.max(24, rowH - 22));
    const padSide = 12;
    const homeCrestX = rx + padSide + crestSize / 2;
    const awayCrestX = rx + cardW - padSide - crestSize / 2;
    const centerY = ry + rowH / 2;

    drawCrest(ctx, crestMap.get(m.homeTeam) || null, m.homeTeam, homeCrestX, centerY, crestSize, tokens.isLight);
    drawCrest(ctx, crestMap.get(m.awayTeam) || null, m.awayTeam, awayCrestX, centerY, crestSize, tokens.isLight);

    const nameFontSize = useTwoCols ? 15 : rowH >= 66 ? 19 : 17;
    ctx.fillStyle = tokens.textPrimary;
    ctx.font = `700 ${nameFontSize}px ${FONT_BODY}`;
    ctx.textBaseline = 'middle';

    const homeMaxW = scoreX - (homeCrestX + crestSize / 2 + 10) - 10;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, m.homeTeam, homeMaxW), homeCrestX + crestSize / 2 + 10, centerY + 1);

    const awayMaxW = awayCrestX - crestSize / 2 - 10 - (scoreX + scoreW + 10);
    ctx.textAlign = 'right';
    ctx.fillText(truncateText(ctx, m.awayTeam, awayMaxW), awayCrestX - crestSize / 2 - 10, centerY + 1);

    ctx.restore();
  });

  return listY + rowCount * rowH + Math.max(0, rowCount - 1) * gapY;
}

function drawStandingsSection(
  ctx: CanvasRenderingContext2D,
  standings: KtffStandingRow[],
  crestMap: Map<string, HTMLImageElement | null>,
  tokens: ThemeTokens,
  x: number,
  y: number,
  w: number,
  maxH: number,
  detailedColumns: boolean
): void {
  ctx.save();
  ctx.fillStyle = tokens.accent;
  ctx.font = `800 22px ${FONT_DISPLAY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('PUAN DURUMU', x, y);
  ctx.restore();

  const boxY = y + 34;
  const boxH = Math.max(120, maxH - 34);

  ctx.save();
  drawRoundedRect(ctx, x, boxY, w, boxH, 16);
  ctx.fillStyle = tokens.cardBg;
  ctx.fill();
  ctx.strokeStyle = tokens.cardBorder;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (standings.length === 0) {
    ctx.fillStyle = tokens.textMuted;
    ctx.font = `600 18px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('Bu lig için puan durumu verisi henüz bulunmuyor.', x + w / 2, boxY + boxH / 2);
    ctx.restore();
    return;
  }

  const headerH = 40;
  ctx.save();
  drawRoundedRect(ctx, x + 2, boxY + 2, w - 4, headerH, 14);
  ctx.fillStyle = tokens.tableHeaderBg;
  ctx.fill();
  ctx.restore();

  const rows = standings.slice(0, 18);
  const bodyPadY = 6;
  const availRowsH = boxH - headerH - bodyPadY * 2;
  const rowH = Math.max(28, Math.min(54, Math.floor(availRowsH / rows.length)));

  // Column x positions relative to x+w
  const colP = x + w - 34;
  const colAV = detailedColumns ? colP - 66 : colP - 64;
  const colM = colAV - 64;
  const colB = colM - 56;
  const colG = colB - 56;
  const colO = detailedColumns ? colG - 56 : colAV - 64;
  const colRank = x + 30;
  const colCrest = x + 66;
  const colTeam = x + 94;
  const teamMaxW = (detailedColumns ? colO : colO) - colTeam - 24;

  // Draw column headers
  ctx.fillStyle = tokens.textMuted;
  ctx.font = `800 14px ${FONT_BODY}`;
  ctx.textBaseline = 'middle';
  const hdrMidY = boxY + 2 + headerH / 2;

  ctx.textAlign = 'center';
  ctx.fillText('#', colRank, hdrMidY);
  ctx.textAlign = 'left';
  ctx.fillText('TAKIM', colTeam, hdrMidY);

  ctx.textAlign = 'center';
  ctx.fillText('O', colO, hdrMidY);
  if (detailedColumns) {
    ctx.fillText('G', colG, hdrMidY);
    ctx.fillText('B', colB, hdrMidY);
    ctx.fillText('M', colM, hdrMidY);
  }
  ctx.fillText('AV', colAV, hdrMidY);
  ctx.fillStyle = tokens.accent;
  ctx.fillText('P', colP, hdrMidY);

  rows.forEach((row, idx) => {
    const ry = boxY + headerH + bodyPadY + idx * rowH;
    const midY = ry + rowH / 2;
    const isLeader = row.rank === 1;

    if (isLeader) {
      drawRoundedRect(ctx, x + 8, ry + 2, w - 16, rowH - 4, 10);
      ctx.fillStyle = tokens.isLight ? 'rgba(16, 185, 129, 0.16)' : tokens.accent;
      ctx.fill();
    } else if (idx % 2 === 1) {
      drawRoundedRect(ctx, x + 8, ry + 1, w - 16, rowH - 2, 8);
      ctx.fillStyle = tokens.tableStripeBg;
      ctx.fill();
    }

    // Subtle left zone marker
    if (row.zoneColor) {
      ctx.fillStyle = row.zoneColor;
      drawRoundedRect(ctx, x + 10, ry + 6, 4, rowH - 12, 2);
      ctx.fill();
    }

    const rowFg = isLeader && !tokens.isLight ? tokens.accentFg : tokens.textPrimary;
    const ptsFg = isLeader ? (tokens.isLight ? '#047857' : tokens.accentFg) : tokens.accent;
    const fontSz = rowH >= 42 ? 17 : rowH >= 34 ? 15 : 13.5;

    ctx.fillStyle = rowFg;
    ctx.font = `800 ${fontSz}px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(row.rank), colRank, midY + 1);

    const crestSz = Math.min(28, Math.max(18, rowH - 10));
    drawCrest(ctx, crestMap.get(row.team) || null, row.team, colCrest, midY, crestSz, tokens.isLight);

    ctx.fillStyle = rowFg;
    ctx.font = `${isLeader ? 800 : 700} ${fontSz}px ${FONT_BODY}`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, row.team, teamMaxW), colTeam, midY + 1);

    ctx.font = `600 ${fontSz}px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(row.played), colO, midY + 1);
    if (detailedColumns) {
      ctx.fillText(String(row.won), colG, midY + 1);
      ctx.fillText(String(row.drawn), colB, midY + 1);
      ctx.fillText(String(row.lost), colM, midY + 1);
    }
    ctx.fillText(String(row.gd), colAV, midY + 1);

    ctx.fillStyle = ptsFg;
    ctx.font = `800 ${fontSz + 1.5}px ${FONT_MONO}`;
    ctx.fillText(String(row.points), colP, midY + 1);
  });

  ctx.restore();
}

export async function renderPosterToCanvas(
  canvas: HTMLCanvasElement,
  params: RenderPosterParams
): Promise<void> {
  const tplMeta = POSTER_TEMPLATES.find((t) => t.id === params.template) || POSTER_TEMPLATES[0];
  const { width, height } = tplMeta;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const tokens = getThemeTokens(params.template);

  // Preload brand logo & unique team crests
  const uniqueTeams = new Map<string, string | undefined>();
  for (const m of params.matches) {
    if (!uniqueTeams.has(m.homeTeam)) uniqueTeams.set(m.homeTeam, m.homeLogo);
    if (!uniqueTeams.has(m.awayTeam)) uniqueTeams.set(m.awayTeam, m.awayLogo);
  }
  for (const r of params.standings) {
    if (!uniqueTeams.has(r.team)) uniqueTeams.set(r.team, r.logoUrl);
  }

  const brandLogoPath = tokens.isLight
    ? '/assets/aistudio/web-cega-logo-v3.jpg'
    : '/assets/aistudio/watermark_logo_2026.webp';

  const [brandImg, ...crestEntries] = await Promise.all([
    loadSafeImage(brandLogoPath, false),
    ...Array.from(uniqueTeams.entries()).map(async ([name, url]) => {
      const img = await loadTeamCrestImage(name, url);
      return [name, img] as const;
    }),
  ]);
  const crestMap = new Map<string, HTMLImageElement | null>(crestEntries);

  // 1. Background
  drawBackground(ctx, params.template, width, height, tokens);

  // 2. Top Header
  const padX = params.template === 'G5' ? 60 : 48;
  const headerTop = params.template === 'G5' ? 56 : 42;
  const headerH = 88;

  if (brandImg) {
    const targetH = 74;
    const targetW = 240;
    const scale = Math.min(targetW / brandImg.naturalWidth, targetH / brandImg.naturalHeight);
    const dw = brandImg.naturalWidth * scale;
    const dh = brandImg.naturalHeight * scale;
    if (tokens.isLight) {
      drawRoundedRect(ctx, padX - 4, headerTop - 2, dw + 8, dh + 4, 10);
      ctx.fillStyle = '#FFFFFF';
      ctx.fill();
    }
    ctx.drawImage(brandImg, padX, headerTop + (targetH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = tokens.accent;
    ctx.font = `800 32px ${FONT_DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CEGA AJANS', padX, headerTop + 36);
  }

  // Right-aligned League + Subtitle
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = tokens.accent;
  ctx.font = `800 ${params.template === 'G4' ? 34 : 30}px ${FONT_DISPLAY}`;
  ctx.fillText(params.leagueName.toLocaleUpperCase('tr-TR'), width - padX, headerTop + 6);

  ctx.fillStyle = tokens.textPrimary;
  ctx.font = `700 18px ${FONT_BODY}`;
  ctx.fillText(params.subtitleText, width - padX, headerTop + 46);

  // Header divider
  const bodyTop = headerTop + headerH + 14;
  ctx.strokeStyle = tokens.divider;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, bodyTop - 10);
  ctx.lineTo(width - padX, bodyTop - 10);
  ctx.stroke();

  const footerH = params.template === 'G5' ? 76 : 56;
  const bodyBottom = height - footerH;
  const bodyH = bodyBottom - bodyTop;
  const contentW = width - padX * 2;

  // 3. Body Layouts
  const showMatches = params.mode !== 'standings';
  const showStandings = params.mode !== 'weekly' && params.mode !== 'daily';
  const sectionLabel = getSectionLabelForMode(params.mode);

  if (params.template === 'G4' && showMatches && showStandings) {
    // Side-by-side 2-column horizontal broadcast board
    const colGap = 28;
    const leftW = Math.floor((contentW - colGap) * 0.47);
    const rightW = contentW - colGap - leftW;
    drawMatchRowsSection(
      ctx,
      params.matches,
      crestMap,
      tokens,
      padX,
      bodyTop + 6,
      leftW,
      bodyH - 12,
      sectionLabel,
      true
    );
    drawStandingsSection(
      ctx,
      params.standings,
      crestMap,
      tokens,
      padX + leftW + colGap,
      bodyTop + 6,
      rightW,
      bodyH - 12,
      false
    );
  } else if (showMatches && showStandings) {
    // Vertical stacked (G1, G2, G3, G5)
    const matchCount = Math.min(params.matches.length, params.template === 'G5' ? 8 : 10);
    const useTwoCols = matchCount > 4 && contentW >= 860;
    const matchRowsNeeded = Math.max(1, Math.ceil(Math.max(1, matchCount) / (useTwoCols ? 2 : 1)));
    const targetMatchRatio = Math.min(0.42, Math.max(0.24, 0.1 + matchRowsNeeded * 0.075));
    const matchesH = Math.floor(bodyH * targetMatchRatio);

    const usedY = drawMatchRowsSection(
      ctx,
      params.matches,
      crestMap,
      tokens,
      padX,
      bodyTop + 6,
      contentW,
      matchesH,
      sectionLabel,
      false
    );

    const standingsTop = usedY + 22;
    drawStandingsSection(
      ctx,
      params.standings,
      crestMap,
      tokens,
      padX,
      standingsTop,
      contentW,
      bodyBottom - standingsTop - 8,
      true
    );
  } else if (showStandings) {
    // Standings-only full canvas
    drawStandingsSection(
      ctx,
      params.standings,
      crestMap,
      tokens,
      padX,
      bodyTop + 6,
      contentW,
      bodyH - 12,
      true
    );
  } else {
    // Matches-only full canvas
    drawMatchRowsSection(
      ctx,
      params.matches,
      crestMap,
      tokens,
      padX,
      bodyTop + 6,
      contentW,
      bodyH - 12,
      sectionLabel,
      false
    );
  }

  // 4. Footer
  ctx.save();
  ctx.strokeStyle = tokens.divider;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, bodyBottom + 4);
  ctx.lineTo(width - padX, bodyBottom + 4);
  ctx.stroke();

  const footerCenterY = bodyBottom + footerH / 2 + 2;
  ctx.fillStyle = tokens.textMuted;
  ctx.font = `700 17px ${FONT_BODY}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('www.cegaajansphoto.com', padX, footerCenterY);

  ctx.textAlign = 'right';
  ctx.fillStyle = tokens.accent;
  ctx.font = `700 16px ${FONT_BODY}`;
  ctx.fillText('KKTC Futbol & Spor Medyası · CeGa Ajans', width - padX, footerCenterY);
  ctx.restore();
}
