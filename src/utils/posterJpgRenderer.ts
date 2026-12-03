import { findKtffTeamLogo } from '../data/ktffStaticData';
import { getCupMatchDisplayMeta } from '../data/supabaseMatches';
import type { KtffMatchItem, KtffStandingRow } from '../types';

export type PosterTemplateId = 'D1_DARK' | 'D1_LIGHT';
export type PosterContentMode =
  | 'both_week'
  | 'both_day'
  | 'standings'
  | 'weekly'
  | 'daily'
  | 'upcoming_week';

export interface PosterTemplateOption {
  id: PosterTemplateId;
  name: string;
  subtitle: string;
  aspectLabel: string;
  width: number;
  height: number;
}

export interface PosterCanvasSpec {
  width: number;
  height: number;
  aspectLabel: string;
}

export const POSTER_TEMPLATES: PosterTemplateOption[] = [
  {
    id: 'D1_DARK',
    name: 'D1 · Koyu Tema (Sarı-Siyah Broadcast)',
    subtitle: 'Siyah zemin üzerinde altın skor kapsülleri ve sarı başlıklı gece yayını',
    aspectLabel: 'Koyu Mod · Facebook',
    width: 1080,
    height: 1350,
  },
  {
    id: 'D1_LIGHT',
    name: 'D1 · Aydınlık Tema (Beyaz-Sarı Broadcast)',
    subtitle: 'Ferah beyaz zemin üzerinde sarı-siyah vurgulu yüksek okunabilir gündüz yayını',
    aspectLabel: 'Aydınlık Mod · Facebook',
    width: 1080,
    height: 1350,
  },
];

export function getPosterCanvasSpec(
  mode: PosterContentMode,
  matchCount: number,
  standingsCount: number
): PosterCanvasSpec {
  if (mode === 'weekly' || mode === 'daily' || mode === 'upcoming_week') {
    const count = Math.min(12, Math.max(0, matchCount));
    if (count <= 3) {
      return {
        width: 1200,
        height: 675,
        aspectLabel: 'Facebook 16:9 Yatay (1200×675)',
      };
    }
    if (count <= 6) {
      return {
        width: 1200,
        height: 900,
        aspectLabel: 'Facebook 4:3 Yatay (1200×900)',
      };
    }
    return {
      width: 1080,
      height: 1080,
      aspectLabel: 'Facebook 1:1 Kare (1080×1080)',
    };
  }

  if (mode === 'standings') {
    if (standingsCount > 0 && standingsCount <= 6) {
      return {
        width: 1200,
        height: 900,
        aspectLabel: 'Facebook 4:3 Yatay (1200×900)',
      };
    }
    if (standingsCount >= 7 && standingsCount <= 10) {
      return {
        width: 1080,
        height: 1080,
        aspectLabel: 'Facebook 1:1 Kare (1080×1080)',
      };
    }
    return {
      width: 1080,
      height: 1350,
      aspectLabel: 'Facebook 4:5 Dikey (1080×1350)',
    };
  }

  return {
    width: 1080,
    height: 1350,
    aspectLabel: 'Facebook 4:5 Dikey (1080×1350)',
  };
}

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
  const localLogo = findKtffTeamLogo(teamName);
  if (localLogo && localLogo.startsWith('/')) {
    const img = await loadSafeImage(localLogo, false);
    if (img) return img;
  }
  if (fallbackUrl && fallbackUrl.startsWith('/')) {
    const img = await loadSafeImage(fallbackUrl, false);
    if (img) return img;
  }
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

function wrapTeamLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';

  for (let i = 0; i < words.length; i += 1) {
    const word = words[i];
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) {
        lines.push(current);
        current = word;
      } else {
        lines.push(truncateText(ctx, word, maxWidth));
        current = '';
      }
      if (lines.length === maxLines - 1 && current) {
        const rest = words.slice(i).join(' ');
        lines.push(truncateText(ctx, rest, maxWidth));
        return lines;
      }
    }
  }
  if (current) {
    lines.push(truncateText(ctx, current, maxWidth));
  }
  return lines.slice(0, maxLines);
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
  ringColor: string
): void {
  const r = size / 2;
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();
  ctx.lineWidth = size >= 44 ? 2 : 1.5;
  ctx.strokeStyle = ringColor;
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
  headerLeftBg: string;
  headerRightTop: string;
  headerRightMid: string;
  headerRightBot: string;
  headerTitleColor: string;
  headerSubtitleColor: string;
  cardBg: string;
  cardBorder: string;
  metaBg: string;
  metaBorder: string;
  tableStripeBg: string;
  rowDivider: string;
  leaderRowBg: string;
  leaderTextColor: string;
  textPrimary: string;
  textStat: string;
  textMuted: string;
  accent: string;
  accentText: string;
  accentFg: string;
  scoreFg: string;
  unplayedBg: string;
  divider: string;
  crestRing: string;
  summaryBg: string;
  summaryBorder: string;
}

function getD1ThemeTokens(template: PosterTemplateId): ThemeTokens {
  if (template === 'D1_LIGHT') {
    return {
      isLight: true,
      bgTop: '#F8FAFC',
      bgBottom: '#EAEFF6',
      headerLeftBg: '#FFFFFF',
      headerRightTop: '#F1F5F9',
      headerRightMid: '#E9EEF5',
      headerRightBot: '#E2E8F0',
      headerTitleColor: '#0F172A',
      headerSubtitleColor: '#B45309',
      cardBg: '#FFFFFF',
      cardBorder: 'rgba(202, 138, 4, 0.44)',
      metaBg: '#F1F5F9',
      metaBorder: 'rgba(15, 23, 42, 0.08)',
      tableStripeBg: '#F8FAFC',
      rowDivider: 'rgba(15, 23, 42, 0.06)',
      leaderRowBg: 'rgba(242, 183, 5, 0.16)',
      leaderTextColor: '#92400E',
      textPrimary: '#0F172A',
      textStat: '#334155',
      textMuted: '#475569',
      accent: '#EAB308',
      accentText: '#B45309',
      accentFg: '#08090C',
      scoreFg: '#08090C',
      unplayedBg: '#E2E8F0',
      divider: 'rgba(15, 23, 42, 0.14)',
      crestRing: 'rgba(15, 23, 42, 0.16)',
      summaryBg: 'rgba(242, 183, 5, 0.16)',
      summaryBorder: 'rgba(202, 138, 4, 0.45)',
    };
  }

  return {
    isLight: false,
    bgTop: '#0A0C10',
    bgBottom: '#040507',
    headerLeftBg: '#07080B',
    headerRightTop: '#161A23',
    headerRightMid: '#10131B',
    headerRightBot: '#090B10',
    headerTitleColor: '#FFFFFF',
    headerSubtitleColor: '#FACC15',
    cardBg: 'rgba(16, 19, 27, 0.94)',
    cardBorder: 'rgba(242, 183, 5, 0.42)',
    metaBg: 'rgba(255, 255, 255, 0.035)',
    metaBorder: 'rgba(242, 183, 5, 0.16)',
    tableStripeBg: 'rgba(255, 255, 255, 0.032)',
    rowDivider: 'rgba(255, 255, 255, 0.05)',
    leaderRowBg: 'rgba(242, 183, 5, 0.14)',
    leaderTextColor: '#FACC15',
    textPrimary: '#F8FAFC',
    textStat: '#CBD5E1',
    textMuted: '#94A3B8',
    accent: '#F2B705',
    accentText: '#FACC15',
    accentFg: '#08090C',
    scoreFg: '#08090C',
    unplayedBg: 'rgba(255, 255, 255, 0.1)',
    divider: 'rgba(242, 183, 5, 0.25)',
    crestRing: 'rgba(242, 183, 5, 0.38)',
    summaryBg: 'rgba(242, 183, 5, 0.08)',
    summaryBorder: 'rgba(242, 183, 5, 0.32)',
  };
}

function drawBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  tokens: ThemeTokens
): void {
  const grad = ctx.createLinearGradient(0, 0, 0, height);
  grad.addColorStop(0, tokens.bgTop);
  grad.addColorStop(1, tokens.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  const glow = ctx.createRadialGradient(width * 0.5, height * 0.14, 20, width * 0.5, height * 0.14, width * 0.72);
  glow.addColorStop(0, tokens.isLight ? 'rgba(242, 183, 5, 0.1)' : 'rgba(242, 183, 5, 0.14)');
  glow.addColorStop(1, 'rgba(242, 183, 5, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const topRightGlow = ctx.createRadialGradient(width * 0.88, height * 0.28, 10, width * 0.88, height * 0.28, width * 0.62);
  topRightGlow.addColorStop(0, tokens.isLight ? 'rgba(242, 183, 5, 0.09)' : 'rgba(242, 183, 5, 0.16)');
  topRightGlow.addColorStop(1, 'rgba(242, 183, 5, 0)');
  ctx.fillStyle = topRightGlow;
  ctx.fillRect(0, 0, width, height);

  const lowerLeftGlow = ctx.createRadialGradient(width * 0.12, height * 0.86, 10, width * 0.12, height * 0.86, width * 0.52);
  lowerLeftGlow.addColorStop(0, tokens.isLight ? 'rgba(242, 183, 5, 0.06)' : 'rgba(242, 183, 5, 0.1)');
  lowerLeftGlow.addColorStop(1, 'rgba(242, 183, 5, 0)');
  ctx.fillStyle = lowerLeftGlow;
  ctx.fillRect(0, 0, width, height);

  ctx.save();
  const beamGrad = ctx.createLinearGradient(width * 0.58, 130, width, height * 0.55);
  beamGrad.addColorStop(0, 'rgba(242, 183, 5, 0)');
  beamGrad.addColorStop(0.5, tokens.isLight ? 'rgba(242, 183, 5, 0.06)' : 'rgba(242, 183, 5, 0.08)');
  beamGrad.addColorStop(1, 'rgba(242, 183, 5, 0)');
  ctx.fillStyle = beamGrad;
  ctx.beginPath();
  ctx.moveTo(width * 0.68, 110);
  ctx.lineTo(width, 250);
  ctx.lineTo(width, 390);
  ctx.lineTo(width * 0.56, 180);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function getSectionLabelForMode(mode: PosterContentMode): string {
  switch (mode) {
    case 'daily':
    case 'both_day':
      return 'GÜNÜN SONUÇLARI';
    case 'upcoming_week':
      return 'OYNANACAK HAFTANIN MAÇLARI';
    case 'weekly':
    case 'both_week':
    default:
      return 'HAFTANIN SONUÇLARI';
  }
}

function formatUpcomingMetaDate(m: KtffMatchItem): string {
  if (m.kickoffIso) {
    const dt = new Date(m.kickoffIso);
    if (!Number.isNaN(dt.getTime())) {
      const formatted = new Intl.DateTimeFormat('tr-TR', {
        day: 'numeric',
        month: 'long',
        weekday: 'long',
        timeZone: 'Europe/Nicosia',
      }).format(dt);
      return formatted.toLocaleUpperCase('tr-TR');
    }
  }
  if (m.dateLabel) {
    return m.dateLabel.toLocaleUpperCase('tr-TR');
  }
  if (m.shortDate) {
    return m.shortDate.toLocaleUpperCase('tr-TR');
  }
  return 'HAFTANIN MAÇI';
}

function drawCenteredSectionTitle(
  ctx: CanvasRenderingContext2D,
  title: string,
  centerX: number,
  y: number,
  tokens: ThemeTokens,
  fontSize = 25
): void {
  ctx.save();
  ctx.fillStyle = tokens.textPrimary;
  ctx.font = `800 ${fontSize}px ${FONT_DISPLAY}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(title, centerX, y);
  const titleW = Math.min(280, ctx.measureText(title).width + 44);
  const barGrad = ctx.createLinearGradient(centerX - titleW / 2, 0, centerX + titleW / 2, 0);
  barGrad.addColorStop(0, 'rgba(242, 183, 5, 0)');
  barGrad.addColorStop(0.5, tokens.accent);
  barGrad.addColorStop(1, 'rgba(242, 183, 5, 0)');
  ctx.fillStyle = barGrad;
  ctx.fillRect(centerX - titleW / 2, y + fontSize + 4, titleW, 2.5);
  ctx.restore();
}

interface MatchScoreBadgeInfo {
  text: string;
  isPlayedOrLive: boolean;
  sub: string;
  statusText: string;
  isPenalty: boolean;
  isExtraTime: boolean;
  penaltyLabel?: string;
  winnerSide: 'home' | 'away' | null;
}

function drawWinnerCheckBadge(
  ctx: CanvasRenderingContext2D,
  crestX: number,
  crestY: number,
  crestSize: number,
  ringBg: string
): void {
  const r = Math.max(7, Math.round(crestSize * 0.22));
  const bx = crestX + crestSize * 0.38;
  const by = crestY - crestSize * 0.38;

  ctx.save();
  ctx.beginPath();
  ctx.arc(bx, by, r + 1.5, 0, Math.PI * 2);
  ctx.fillStyle = ringBg;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(bx, by, r, 0, Math.PI * 2);
  ctx.fillStyle = '#FACC15';
  ctx.fill();

  ctx.strokeStyle = '#111827';
  ctx.lineWidth = Math.max(1.8, r * 0.26);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(bx - r * 0.42, by + r * 0.05);
  ctx.lineTo(bx - r * 0.1, by + r * 0.36);
  ctx.lineTo(bx + r * 0.44, by - r * 0.32);
  ctx.stroke();
  ctx.restore();
}

function drawExtraTimeCornerBadge(
  ctx: CanvasRenderingContext2D,
  scoreX: number,
  scoreY: number,
  scoreW: number,
  isLight: boolean
): void {
  const tagW = 36;
  const tagH = 17;
  const tagX = scoreX + scoreW - tagW + 6;
  const tagY = scoreY - 7;

  ctx.save();
  drawRoundedRect(ctx, tagX, tagY, tagW, tagH, 5);
  ctx.fillStyle = isLight ? '#18181B' : '#0B0E16';
  ctx.fill();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  ctx.fillStyle = '#FACC15';
  ctx.font = `800 10px ${FONT_MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('UZT', tagX + tagW / 2, tagY + tagH / 2 + 0.5);
  ctx.restore();
}

function drawPenaltyAttachedPill(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  pillY: number,
  minWidth: number,
  pillH: number,
  label: string,
  fontSize: number,
  isLight: boolean
): void {
  ctx.save();
  ctx.font = `800 ${fontSize}px ${FONT_MONO}`;
  const textW = ctx.measureText(label).width;
  const pillW = Math.max(minWidth, Math.ceil(textW) + 22);
  const pillX = centerX - pillW / 2;

  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 6);
  ctx.fillStyle = isLight ? '#18181B' : '#0B0E16';
  ctx.fill();
  ctx.strokeStyle = '#FACC15';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = '#FACC15';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, centerX, pillY + pillH / 2 + 0.5);
  ctx.restore();
}

function drawFittedSubText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  maxWidth: number,
  color: string,
  preferredSize = 12.5
): void {
  if (!text) return;
  ctx.save();
  let fontSize = preferredSize;
  ctx.font = `700 ${fontSize}px ${FONT_BODY}`;
  while (fontSize > 10 && ctx.measureText(text).width > maxWidth) {
    fontSize -= 0.5;
    ctx.font = `700 ${fontSize}px ${FONT_BODY}`;
  }
  ctx.fillStyle = color;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, text, maxWidth), centerX, y);
  ctx.restore();
}

function formatMatchScoreBadge(m: KtffMatchItem): MatchScoreBadgeInfo {
  const cupMeta = getCupMatchDisplayMeta(m);
  if (m.isPlayed || m.isLive || m.isHalfTime) {
    const hs = m.homeScore !== '' ? m.homeScore : '0';
    const as = m.awayScore !== '' ? m.awayScore : '0';
    const penaltyLabel = cupMeta.isPenalty
      ? cupMeta.penaltyScoreText
        ? `PEN. ${cupMeta.penaltyScoreText.replace(/\s*[-–:]\s*/, ' : ')}`
        : 'PENALTILAR'
      : undefined;

    const statusText = m.isHalfTime
      ? /uzatma|uzt/i.test(`${m.status || ''} ${m.minute || ''}`)
        ? 'UZATMA DEVRE ARASI'
        : 'DEVRE ARASI'
      : m.isLive
        ? `CANLI · ${m.minute || ''}`.trim()
        : cupMeta.isPenalty
          ? penaltyLabel || 'PENALTILAR'
          : cupMeta.isExtraTime
            ? 'UZATMA SONUCU'
            : 'MAÇ SONU';

    let sub = m.halfTimeScore ? `İY ${m.halfTimeScore}` : statusText;
    if (!m.isHalfTime && cupMeta.isPenalty) {
      sub = m.halfTimeScore ? `${penaltyLabel} · İY ${m.halfTimeScore}` : penaltyLabel || statusText;
    } else if (!m.isHalfTime && cupMeta.isExtraTime) {
      const regText = cupMeta.regularScoreText
        ? `90 DK: ${cupMeta.regularScoreText.replace(/\s*[-–:]\s*/, ' : ')}`
        : 'UZT';
      sub = m.halfTimeScore ? `${regText} · İY ${m.halfTimeScore}` : regText;
    }

    return {
      text: `${hs} - ${as}`,
      isPlayedOrLive: true,
      sub,
      statusText,
      isPenalty: !m.isHalfTime && cupMeta.isPenalty,
      isExtraTime: !m.isHalfTime && cupMeta.isExtraTime && !cupMeta.isPenalty,
      penaltyLabel,
      winnerSide: cupMeta.winnerSide,
    };
  }
  const timeText = m.time && m.time !== '00:00' ? m.time : 'VS';
  return {
    text: timeText,
    isPlayedOrLive: false,
    sub: timeText === 'VS' ? 'SAAT BEKLENİYOR' : 'MAÇ SAATİ',
    statusText: formatUpcomingMetaDate(m),
    isPenalty: false,
    isExtraTime: false,
    winnerSide: null,
  };
}

/**
 * Compact 2-col match grid used when combined with Standings (both_week / both_day)
 */
function drawCompactMatchRowsSection(
  ctx: CanvasRenderingContext2D,
  matches: KtffMatchItem[],
  crestMap: Map<string, HTMLImageElement | null>,
  tokens: ThemeTokens,
  x: number,
  y: number,
  w: number,
  maxH: number,
  sectionTitle: string
): number {
  drawCenteredSectionTitle(ctx, sectionTitle, x + w / 2, y, tokens, 24);

  const headerOffset = 38;
  const listY = y + headerOffset;
  const availH = Math.max(80, maxH - headerOffset);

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

  const useTwoCols = matches.length >= 4 && w >= 860;
  const cols = useTwoCols ? 2 : 1;
  const gapX = useTwoCols ? 16 : 0;
  const maxVisible = useTwoCols ? 10 : 6;
  const visibleMatches = matches.slice(0, maxVisible);
  const rowCount = Math.ceil(visibleMatches.length / cols);
  const gapY = rowCount > 4 ? 8 : 11;
  const rowH = Math.max(48, Math.min(70, Math.floor((availH - (rowCount - 1) * gapY) / rowCount)));
  const cardW = (w - gapX * (cols - 1)) / cols;

  visibleMatches.forEach((m, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const isLastOdd = cols === 2 && visibleMatches.length % 2 === 1 && idx === visibleMatches.length - 1;
    const drawW = isLastOdd ? w : cardW;
    const rx = isLastOdd ? x : x + col * (cardW + gapX);
    const ry = listY + row * (rowH + gapY);

    ctx.save();
    drawRoundedRect(ctx, rx, ry, drawW, rowH, 12);
    ctx.fillStyle = tokens.cardBg;
    ctx.fill();
    ctx.strokeStyle = tokens.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (!tokens.isLight) {
      drawRoundedRect(ctx, rx + 1, ry + 1, drawW - 2, rowH * 0.45, 11);
      const sheen = ctx.createLinearGradient(rx, ry, rx, ry + rowH * 0.45);
      sheen.addColorStop(0, 'rgba(255, 255, 255, 0.05)');
      sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = sheen;
      ctx.fill();
    }

    const badge = formatMatchScoreBadge(m);
    const hasCompactSub = badge.isPlayedOrLive && (badge.isPenalty || badge.isExtraTime);
    const scoreW = isLastOdd || !useTwoCols ? 114 : 88;
    const scoreH = hasCompactSub
      ? Math.min(34, Math.max(24, rowH - 22))
      : Math.min(44, Math.max(30, rowH - 16));
    const scoreX = rx + drawW / 2 - scoreW / 2;
    const scoreY = ry + (rowH - scoreH) / 2 - (hasCompactSub ? 6 : 0);

    drawRoundedRect(ctx, scoreX, scoreY, scoreW, scoreH, 8);
    if (badge.isPlayedOrLive) {
      const scoreGrad = ctx.createLinearGradient(scoreX, scoreY, scoreX, scoreY + scoreH);
      scoreGrad.addColorStop(0, '#FACC15');
      scoreGrad.addColorStop(1, '#EAB308');
      ctx.fillStyle = scoreGrad;
    } else {
      ctx.fillStyle = tokens.unplayedBg;
    }
    ctx.fill();

    ctx.fillStyle = badge.isPlayedOrLive ? tokens.scoreFg : tokens.textPrimary;
    let compactScoreFont = isLastOdd || !useTwoCols ? 21 : 18;
    ctx.font = `800 ${compactScoreFont}px ${FONT_MONO}`;
    while (compactScoreFont > 13 && ctx.measureText(badge.text).width > scoreW - 14) {
      compactScoreFont -= 1;
      ctx.font = `800 ${compactScoreFont}px ${FONT_MONO}`;
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badge.text, rx + drawW / 2, scoreY + scoreH / 2 + 1);

    if (hasCompactSub) {
      ctx.fillStyle = tokens.accentText;
      ctx.font = `800 10px ${FONT_MONO}`;
      const compactTag = badge.isPenalty
        ? badge.penaltyLabel || 'PEN'
        : badge.sub.includes('90 DK:')
          ? `UZT · ${badge.sub.split('·')[0].replace('90 DK:', "90'").trim()}`
          : 'UZT';
      ctx.fillText(
        truncateText(ctx, compactTag, scoreW + 24),
        rx + drawW / 2,
        scoreY + scoreH + 10
      );
    }

    const crestSize = Math.min(34, Math.max(24, rowH - 20));
    const padSide = 12;
    const homeCrestX = rx + padSide + crestSize / 2;
    const awayCrestX = rx + drawW - padSide - crestSize / 2;
    const centerY = ry + rowH / 2;

    drawCrest(ctx, crestMap.get(m.homeTeam) || null, m.homeTeam, homeCrestX, centerY, crestSize, tokens.crestRing);
    drawCrest(ctx, crestMap.get(m.awayTeam) || null, m.awayTeam, awayCrestX, centerY, crestSize, tokens.crestRing);
    if (badge.winnerSide === 'home') {
      drawWinnerCheckBadge(ctx, homeCrestX, centerY, crestSize, tokens.cardBg);
    } else if (badge.winnerSide === 'away') {
      drawWinnerCheckBadge(ctx, awayCrestX, centerY, crestSize, tokens.cardBg);
    }

    const nameFontSize = isLastOdd || !useTwoCols ? 18 : 15;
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

/**
 * Full-canvas Showcase Match Cards for "Sadece Haftanın Sonuçları", "Sadece Günün Sonuçları" & "Oynanacak Haftanın Maçları"
 */
function drawShowcaseMatchesSection(
  ctx: CanvasRenderingContext2D,
  matches: KtffMatchItem[],
  crestMap: Map<string, HTMLImageElement | null>,
  tokens: ThemeTokens,
  x: number,
  y: number,
  w: number,
  maxH: number,
  sectionTitle: string,
  isUpcomingMode = false
): void {
  drawCenteredSectionTitle(ctx, sectionTitle, x + w / 2, y, tokens, 27);

  const titleOffset = 44;
  const summaryH = 50;
  const summaryGap = 16;
  const listY = y + titleOffset;
  const availH = Math.max(120, maxH - titleOffset - summaryH - summaryGap);

  if (matches.length === 0) {
    ctx.save();
    drawRoundedRect(ctx, x, listY, w, Math.min(220, availH), 16);
    ctx.fillStyle = tokens.cardBg;
    ctx.fill();
    ctx.strokeStyle = tokens.cardBorder;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = tokens.textMuted;
    ctx.font = `600 20px ${FONT_BODY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      isUpcomingMode
        ? 'Seçili lig ve hafta için oynanacak karşılaşma bulunamadı.'
        : 'Seçili lig ve dönem için karşılaşma bulunamadı.',
      x + w / 2,
      listY + Math.min(220, availH) / 2
    );
    ctx.restore();
    return;
  }

  const visibleMatches = matches.slice(0, 12);
  const useTwoCols = visibleMatches.length >= 4;
  const cols = useTwoCols ? 2 : 1;
  const gapX = useTwoCols ? 18 : 0;
  const rowCount = Math.ceil(visibleMatches.length / cols);
  const gapY = rowCount >= 5 ? 12 : 16;
  const rowH = Math.max(82, Math.floor((availH - (rowCount - 1) * gapY) / rowCount));
  const cardW = (w - gapX * (cols - 1)) / cols;

  visibleMatches.forEach((m, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const isLastOdd = cols === 2 && visibleMatches.length % 2 === 1 && idx === visibleMatches.length - 1;
    const drawW = isLastOdd ? w : cardW;
    const rx = isLastOdd ? x : x + col * (cardW + gapX);
    const ry = listY + row * (rowH + gapY);

    ctx.save();
    drawRoundedRect(ctx, rx, ry, drawW, rowH, 14);
    ctx.fillStyle = tokens.cardBg;
    ctx.fill();
    ctx.strokeStyle = tokens.cardBorder;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const metaH = Math.min(34, Math.max(24, Math.round(rowH * 0.2)));
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(rx + 14, ry + 1);
    ctx.lineTo(rx + drawW - 14, ry + 1);
    ctx.quadraticCurveTo(rx + drawW - 1, ry + 1, rx + drawW - 1, ry + 14);
    ctx.lineTo(rx + drawW - 1, ry + metaH);
    ctx.lineTo(rx + 1, ry + metaH);
    ctx.lineTo(rx + 1, ry + 14);
    ctx.quadraticCurveTo(rx + 1, ry + 1, rx + 14, ry + 1);
    ctx.closePath();
    ctx.fillStyle = tokens.metaBg;
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = tokens.metaBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rx + 12, ry + metaH);
    ctx.lineTo(rx + drawW - 12, ry + metaH);
    ctx.stroke();

    const badge = formatMatchScoreBadge(m);
    const bodyAreaY = ry + metaH;
    const bodyAreaH = rowH - metaH;
    const useHorizontalInside = drawW >= 780 || bodyAreaH < 105;
    const canShowPenaltyHtUnderPill = Boolean(
      badge.isPenalty && m.halfTimeScore && bodyAreaH >= (useHorizontalInside ? 114 : 116)
    );
    const metaMidY = ry + metaH / 2 + 1;

    ctx.fillStyle = m.isLive ? '#DC2626' : tokens.accentText;
    ctx.font = `800 12px ${FONT_BODY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const metaParts: string[] = [badge.statusText];
    if (badge.isPenalty && m.halfTimeScore && !canShowPenaltyHtUnderPill) {
      metaParts.push(`İY ${m.halfTimeScore}`);
    }
    if (m.shortDate && badge.isPlayedOrLive) {
      metaParts.push(m.shortDate);
    }
    const leftMeta = metaParts.join(' · ');
    ctx.fillText(truncateText(ctx, leftMeta, drawW * 0.52), rx + 16, metaMidY);

    const rightMeta = m.stadium || (m.city ? `${m.city} Sahası` : '');
    if (rightMeta) {
      ctx.fillStyle = tokens.textMuted;
      ctx.font = `600 12px ${FONT_BODY}`;
      ctx.textAlign = 'right';
      ctx.fillText(truncateText(ctx, rightMeta, drawW * 0.44), rx + drawW - 16, metaMidY);
    }

    if (useHorizontalInside) {
      const midY = bodyAreaY + bodyAreaH / 2;
      const scoreW = drawW >= 780 ? 156 : 118;
      const scoreH = Math.min(62, Math.max(38, bodyAreaH - 36));
      const scoreX = rx + drawW / 2 - scoreW / 2;
      const hasSub = badge.isPlayedOrLive
        ? Boolean(m.halfTimeScore || badge.isPenalty || badge.isExtraTime)
        : Boolean(isUpcomingMode && bodyAreaH >= 84);
      const scoreY = midY - scoreH / 2 - (hasSub ? (canShowPenaltyHtUnderPill ? 14 : 9) : 0);

      drawRoundedRect(ctx, scoreX, scoreY, scoreW, scoreH, 10);
      if (badge.isPlayedOrLive) {
        const scoreGrad = ctx.createLinearGradient(scoreX, scoreY, scoreX, scoreY + scoreH);
        scoreGrad.addColorStop(0, '#FACC15');
        scoreGrad.addColorStop(1, '#EAB308');
        ctx.fillStyle = scoreGrad;
        ctx.fill();
      } else {
        ctx.fillStyle = tokens.unplayedBg;
        ctx.fill();
        ctx.strokeStyle = tokens.cardBorder;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      ctx.fillStyle = badge.isPlayedOrLive ? tokens.scoreFg : tokens.textPrimary;
      let hScoreFont = drawW >= 780 ? 34 : 24;
      ctx.font = `800 ${hScoreFont}px ${FONT_MONO}`;
      while (hScoreFont > 16 && ctx.measureText(badge.text).width > scoreW - 18) {
        hScoreFont -= 1;
        ctx.font = `800 ${hScoreFont}px ${FONT_MONO}`;
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.text, rx + drawW / 2, scoreY + scoreH / 2 + 2);

      if (badge.isExtraTime) {
        drawExtraTimeCornerBadge(ctx, scoreX, scoreY, scoreW, tokens.isLight);
      }

      if (hasSub) {
        if (badge.isPenalty && badge.penaltyLabel) {
          const pillH = 21;
          const pillY = scoreY + scoreH + 4;
          drawPenaltyAttachedPill(
            ctx,
            rx + drawW / 2,
            pillY,
            scoreW,
            pillH,
            badge.penaltyLabel,
            11.5,
            tokens.isLight
          );
          if (canShowPenaltyHtUnderPill && m.halfTimeScore) {
            drawFittedSubText(
              ctx,
              `İY ${m.halfTimeScore}`,
              rx + drawW / 2,
              pillY + pillH + 10,
              scoreW + 24,
              tokens.textMuted,
              11.5
            );
          }
        } else {
          drawFittedSubText(
            ctx,
            badge.sub,
            rx + drawW / 2,
            scoreY + scoreH + 14,
            Math.max(scoreW + 28, 150),
            badge.isExtraTime ? tokens.accentText : tokens.textMuted,
            12
          );
        }
      }

      const crestSize = Math.min(66, Math.max(36, bodyAreaH - 32));
      const crestPad = drawW >= 780 ? 34 : 16;
      const homeCrestX = rx + crestPad + crestSize / 2;
      const awayCrestX = rx + drawW - crestPad - crestSize / 2;

      drawCrest(ctx, crestMap.get(m.homeTeam) || null, m.homeTeam, homeCrestX, midY, crestSize, tokens.crestRing);
      drawCrest(ctx, crestMap.get(m.awayTeam) || null, m.awayTeam, awayCrestX, midY, crestSize, tokens.crestRing);
      if (badge.winnerSide === 'home') {
        drawWinnerCheckBadge(ctx, homeCrestX, midY, crestSize, tokens.cardBg);
      } else if (badge.winnerSide === 'away') {
        drawWinnerCheckBadge(ctx, awayCrestX, midY, crestSize, tokens.cardBg);
      }

      const fontSize = drawW >= 780 ? 24 : 17;
      ctx.fillStyle = tokens.textPrimary;
      ctx.font = `800 ${fontSize}px ${FONT_BODY}`;
      ctx.textBaseline = 'middle';

      const homeMaxW = scoreX - (homeCrestX + crestSize / 2 + 18) - 14;
      ctx.textAlign = 'left';
      ctx.fillText(truncateText(ctx, m.homeTeam, homeMaxW), homeCrestX + crestSize / 2 + 18, midY + 1);

      const awayMaxW = awayCrestX - crestSize / 2 - 18 - (scoreX + scoreW + 14);
      ctx.textAlign = 'right';
      ctx.fillText(truncateText(ctx, m.awayTeam, awayMaxW), awayCrestX - crestSize / 2 - 18, midY + 1);
    } else {
      const centerX = rx + drawW / 2;
      const scoreW = 122;
      const scoreH = Math.min(62, Math.max(46, Math.round(bodyAreaH * 0.42)));
      const scoreX = centerX - scoreW / 2;
      const hasVerticalSub = Boolean(
        (badge.isPlayedOrLive && (m.halfTimeScore || badge.isPenalty || badge.isExtraTime)) ||
          !badge.isPlayedOrLive
      );
      const scoreY =
        bodyAreaY +
        (bodyAreaH - scoreH) / 2 -
        (hasVerticalSub ? (canShowPenaltyHtUnderPill ? 16 : 11) : 0);

      drawRoundedRect(ctx, scoreX, scoreY, scoreW, scoreH, 10);
      if (badge.isPlayedOrLive) {
        const scoreGrad = ctx.createLinearGradient(scoreX, scoreY, scoreX, scoreY + scoreH);
        scoreGrad.addColorStop(0, '#FACC15');
        scoreGrad.addColorStop(1, '#EAB308');
        ctx.fillStyle = scoreGrad;
        ctx.fill();
      } else {
        ctx.fillStyle = tokens.unplayedBg;
        ctx.fill();
        ctx.strokeStyle = tokens.cardBorder;
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      ctx.fillStyle = badge.isPlayedOrLive ? tokens.scoreFg : tokens.textPrimary;
      let vScoreFont = scoreH >= 54 ? 32 : 26;
      ctx.font = `800 ${vScoreFont}px ${FONT_MONO}`;
      while (vScoreFont > 18 && ctx.measureText(badge.text).width > scoreW - 20) {
        vScoreFont -= 1;
        ctx.font = `800 ${vScoreFont}px ${FONT_MONO}`;
      }
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge.text, centerX, scoreY + scoreH / 2 + 2);

      if (badge.isExtraTime) {
        drawExtraTimeCornerBadge(ctx, scoreX, scoreY, scoreW, tokens.isLight);
      }

      const sideW = (drawW - scoreW - 36) / 2;
      const centerGapMaxW = Math.max(scoreW + 12, drawW - sideW * 2 - 20);

      if (badge.isPlayedOrLive && (badge.isPenalty || badge.isExtraTime || m.halfTimeScore)) {
        if (badge.isPenalty && badge.penaltyLabel) {
          const pillH = 22;
          const pillY = scoreY + scoreH + 5;
          drawPenaltyAttachedPill(
            ctx,
            centerX,
            pillY,
            scoreW,
            pillH,
            badge.penaltyLabel,
            11.5,
            tokens.isLight
          );
          if (canShowPenaltyHtUnderPill && m.halfTimeScore) {
            drawFittedSubText(
              ctx,
              `İY ${m.halfTimeScore}`,
              centerX,
              pillY + pillH + 11,
              centerGapMaxW,
              tokens.textMuted,
              11.5
            );
          }
        } else {
          drawFittedSubText(
            ctx,
            badge.sub,
            centerX,
            scoreY + scoreH + 16,
            centerGapMaxW,
            badge.isExtraTime ? tokens.accentText : tokens.textMuted,
            12
          );
        }
      } else if (!badge.isPlayedOrLive) {
        drawFittedSubText(
          ctx,
          badge.sub,
          centerX,
          scoreY + scoreH + 16,
          centerGapMaxW,
          tokens.textMuted,
          12
        );
      }

      const homeCenterX = rx + 14 + sideW / 2;
      const awayCenterX = rx + drawW - 14 - sideW / 2;

      const crestSize = Math.min(60, Math.max(42, Math.round(bodyAreaH * 0.38)));
      const crestY = bodyAreaY + Math.round(bodyAreaH * 0.34);

      drawCrest(ctx, crestMap.get(m.homeTeam) || null, m.homeTeam, homeCenterX, crestY, crestSize, tokens.crestRing);
      drawCrest(ctx, crestMap.get(m.awayTeam) || null, m.awayTeam, awayCenterX, crestY, crestSize, tokens.crestRing);
      if (badge.winnerSide === 'home') {
        drawWinnerCheckBadge(ctx, homeCenterX, crestY, crestSize, tokens.cardBg);
      } else if (badge.winnerSide === 'away') {
        drawWinnerCheckBadge(ctx, awayCenterX, crestY, crestSize, tokens.cardBg);
      }

      const teamFontSz = bodyAreaH >= 145 ? 15.5 : 14;
      ctx.fillStyle = tokens.textPrimary;
      ctx.font = `700 ${teamFontSz}px ${FONT_BODY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      const nameTopY = crestY + crestSize / 2 + 10;
      const homeLines = wrapTeamLines(ctx, m.homeTeam, sideW - 8, 2);
      homeLines.forEach((line, lIdx) => {
        ctx.fillText(line, homeCenterX, nameTopY + lIdx * (teamFontSz + 4));
      });

      const awayLines = wrapTeamLines(ctx, m.awayTeam, sideW - 8, 2);
      awayLines.forEach((line, lIdx) => {
        ctx.fillText(line, awayCenterX, nameTopY + lIdx * (teamFontSz + 4));
      });
    }

    ctx.restore();
  });

  const playedMatches = matches.filter((m) => m.isPlayed || m.isLive || m.isHalfTime);
  const totalGoals = playedMatches.reduce((sum, m) => {
    const hs = Number.parseInt(m.homeScore || '0', 10) || 0;
    const as = Number.parseInt(m.awayScore || '0', 10) || 0;
    return sum + hs + as;
  }, 0);
  const avgGoals = playedMatches.length > 0 ? (totalGoals / playedMatches.length).toFixed(2) : '0.00';
  const uniqueMatchDays = new Set(
    matches.map((m) => m.shortDate || m.dateLabel || '').filter(Boolean)
  ).size;

  const summaryY = y + maxH - summaryH;
  ctx.save();
  drawRoundedRect(ctx, x, summaryY, w, summaryH, 12);
  ctx.fillStyle = tokens.summaryBg;
  ctx.fill();
  ctx.strokeStyle = tokens.summaryBorder;
  ctx.lineWidth = 1.25;
  ctx.stroke();

  const summaryMidY = summaryY + summaryH / 2 + 1;
  ctx.textBaseline = 'middle';
  ctx.font = `800 15px ${FONT_BODY}`;
  ctx.fillStyle = tokens.accentText;
  ctx.textAlign = 'left';
  ctx.fillText(
    isUpcomingMode ? `PROGRAM: ${matches.length} KARŞILAŞMA` : `ÖZET: ${matches.length} KARŞILAŞMA`,
    x + 20,
    summaryMidY
  );

  ctx.fillStyle = tokens.textPrimary;
  ctx.font = `700 15px ${FONT_MONO}`;
  ctx.textAlign = 'right';
  const statRight = !isUpcomingMode && playedMatches.length > 0
    ? `${playedMatches.length} MAÇ · TOPLAM ${totalGoals} GOL · MAÇ BAŞINA ${avgGoals} GOL`
    : uniqueMatchDays > 0
      ? `${matches.length} FİKSTÜR MAÇI · ${uniqueMatchDays} MAÇ GÜNÜ`
      : `${matches.length} FİKSTÜR MAÇI`;
  ctx.fillText(statRight, x + w - 20, summaryMidY);
  ctx.restore();
}

function drawStandingsKpiStrip(
  ctx: CanvasRenderingContext2D,
  standings: KtffStandingRow[],
  tokens: ThemeTokens,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  if (standings.length === 0) return;
  const leader = standings[0];
  const topScorer = standings.reduce((best, r) => (r.gf > best.gf ? r : best), standings[0]);
  const totalGoals = standings.reduce((sum, r) => sum + (Number.isFinite(r.gf) ? r.gf : 0), 0);

  const cards = [
    {
      label: 'LİG LİDERİ',
      value: leader.team,
      sub: `${leader.points} PUAN · ${leader.won}G ${leader.drawn}B ${leader.lost}M`,
    },
    {
      label: 'EN GOLCÜ TAKIM',
      value: topScorer.team,
      sub: `${topScorer.gf} GOL · AV ${topScorer.gd}`,
    },
    {
      label: 'LİG İSTATİSTİĞİ',
      value: `${standings.length} TAKIM`,
      sub: `TOPLAM ${totalGoals} GOL`,
    },
  ];

  const gap = 14;
  const cardW = (w - gap * 2) / 3;
  cards.forEach((c, idx) => {
    const cx = x + idx * (cardW + gap);
    ctx.save();
    drawRoundedRect(ctx, cx, y, cardW, h, 12);
    ctx.fillStyle = tokens.cardBg;
    ctx.fill();
    ctx.strokeStyle = tokens.cardBorder;
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = tokens.accentText;
    ctx.font = `800 12px ${FONT_BODY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(c.label, cx + 16, y + 12);

    ctx.fillStyle = tokens.textPrimary;
    ctx.font = `800 18px ${FONT_BODY}`;
    ctx.fillText(truncateText(ctx, c.value, cardW - 32), cx + 16, y + 32);

    ctx.fillStyle = tokens.textMuted;
    ctx.font = `700 12.5px ${FONT_MONO}`;
    ctx.fillText(truncateText(ctx, c.sub, cardW - 32), cx + 16, y + 58);
    ctx.restore();
  });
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
  isFullMode: boolean
): void {
  let cursorY = y;

  if (isFullMode && standings.length > 0) {
    const kpiH = 82;
    drawStandingsKpiStrip(ctx, standings, tokens, x, cursorY, w, kpiH);
    cursorY += kpiH + 18;
  }

  const remainingH = Math.max(180, y + maxH - cursorY);
  drawCenteredSectionTitle(ctx, 'PUAN DURUMU', x + w / 2, cursorY, tokens, isFullMode ? 26 : 24);

  const headerOffset = 38;
  const boxY = cursorY + headerOffset;
  const boxH = Math.max(140, remainingH - headerOffset);

  ctx.save();
  drawRoundedRect(ctx, x, boxY, w, boxH, 14);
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

  const headerH = isFullMode ? 44 : 40;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(x + 14, boxY + 1);
  ctx.lineTo(x + w - 14, boxY + 1);
  ctx.quadraticCurveTo(x + w - 1, boxY + 1, x + w - 1, boxY + 14);
  ctx.lineTo(x + w - 1, boxY + headerH);
  ctx.lineTo(x + 1, boxY + headerH);
  ctx.lineTo(x + 1, boxY + 14);
  ctx.quadraticCurveTo(x + 1, boxY + 1, x + 14, boxY + 1);
  ctx.closePath();
  const hdrGrad = ctx.createLinearGradient(x, boxY, x + w, boxY);
  hdrGrad.addColorStop(0, '#FACC15');
  hdrGrad.addColorStop(0.55, '#F2B705');
  hdrGrad.addColorStop(1, '#E5A400');
  ctx.fillStyle = hdrGrad;
  ctx.fill();
  ctx.restore();

  const legendBarH = isFullMode ? 36 : 0;
  const rows = standings.slice(0, 18);
  const bodyPadY = 6;
  const availRowsH = boxH - headerH - legendBarH - bodyPadY * 2;
  const maxRowH = isFullMode ? 105 : 68;
  const rowH = Math.max(28, Math.min(maxRowH, Math.floor(availRowsH / rows.length)));

  const showGoalsForAgainst = isFullMode;
  const colP = x + w - 34;
  const colAV = colP - 62;
  const colY = colAV - 54;
  const colA = colY - 50;
  const colM = showGoalsForAgainst ? colA - 52 : colAV - 60;
  const colB = colM - 52;
  const colG = colB - 52;
  const colO = colG - 52;
  const colRank = x + 30;
  const colCrest = x + 66;
  const colTeam = x + 98;
  const teamMaxW = colO - colTeam - 24;

  // Draw column headers
  ctx.fillStyle = tokens.accentFg;
  ctx.font = `800 14px ${FONT_BODY}`;
  ctx.textBaseline = 'middle';
  const hdrMidY = boxY + headerH / 2 + 1;

  ctx.textAlign = 'center';
  ctx.fillText('#', colRank, hdrMidY);
  ctx.textAlign = 'left';
  ctx.fillText('TAKIM', colTeam, hdrMidY);

  ctx.textAlign = 'center';
  ctx.fillText('O', colO, hdrMidY);
  ctx.fillText('G', colG, hdrMidY);
  ctx.fillText('B', colB, hdrMidY);
  ctx.fillText('M', colM, hdrMidY);
  if (showGoalsForAgainst) {
    ctx.fillText('A', colA, hdrMidY);
    ctx.fillText('Y', colY, hdrMidY);
  }
  ctx.fillText('AV', colAV, hdrMidY);
  ctx.fillText('P', colP, hdrMidY);

  rows.forEach((row, idx) => {
    const ry = boxY + headerH + bodyPadY + idx * rowH;
    const midY = ry + rowH / 2;
    const isLeader = row.rank === 1;

    if (isLeader) {
      drawRoundedRect(ctx, x + 6, ry + 1, w - 12, rowH - 2, 8);
      ctx.fillStyle = tokens.leaderRowBg;
      ctx.fill();
    } else if (idx % 2 === 1) {
      drawRoundedRect(ctx, x + 6, ry + 1, w - 12, rowH - 2, 6);
      ctx.fillStyle = tokens.tableStripeBg;
      ctx.fill();
    }

    if (idx > 0) {
      ctx.strokeStyle = tokens.rowDivider;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(x + 14, ry);
      ctx.lineTo(x + w - 14, ry);
      ctx.stroke();
    }

    if (row.zoneColor || isLeader) {
      ctx.fillStyle = isLeader ? tokens.accent : row.zoneColor!;
      drawRoundedRect(ctx, x + 10, ry + 6, 4, rowH - 12, 2);
      ctx.fill();
    }

    const fontSz = rowH >= 64 ? 20 : rowH >= 50 ? 18 : rowH >= 40 ? 16 : rowH >= 34 ? 14.5 : 13.5;

    ctx.fillStyle = isLeader ? tokens.leaderTextColor : tokens.textPrimary;
    ctx.font = `800 ${fontSz}px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(row.rank), colRank, midY + 1);

    const crestSz = Math.min(40, Math.max(18, rowH - 12));
    drawCrest(ctx, crestMap.get(row.team) || null, row.team, colCrest, midY, crestSz, tokens.crestRing);

    ctx.fillStyle = tokens.textPrimary;
    ctx.font = `${isLeader ? 800 : 700} ${fontSz}px ${FONT_BODY}`;
    ctx.textAlign = 'left';
    ctx.fillText(truncateText(ctx, row.team, teamMaxW), colTeam, midY + 1);

    ctx.fillStyle = tokens.textStat;
    ctx.font = `600 ${fontSz}px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.fillText(String(row.played), colO, midY + 1);
    ctx.fillText(String(row.won), colG, midY + 1);
    ctx.fillText(String(row.drawn), colB, midY + 1);
    ctx.fillText(String(row.lost), colM, midY + 1);
    if (showGoalsForAgainst) {
      ctx.fillText(String(row.gf), colA, midY + 1);
      ctx.fillText(String(row.ga), colY, midY + 1);
    }
    ctx.fillText(String(row.gd), colAV, midY + 1);

    ctx.fillStyle = tokens.accentText;
    ctx.font = `800 ${fontSz + 2}px ${FONT_MONO}`;
    ctx.fillText(String(row.points), colP, midY + 1);
  });

  if (isFullMode && legendBarH > 0) {
    const legY = boxY + boxH - legendBarH;
    ctx.strokeStyle = tokens.metaBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x + 12, legY);
    ctx.lineTo(x + w - 12, legY);
    ctx.stroke();

    const midLegY = legY + legendBarH / 2 + 1;
    ctx.textBaseline = 'middle';
    ctx.font = `700 12.5px ${FONT_BODY}`;
    ctx.fillStyle = tokens.textMuted;
    ctx.textAlign = 'left';
    ctx.fillText('O: Oynanan · G: Galibiyet · B: Beraberlik · M: Mağlubiyet · A/Y: Atılan/Yenilen · AV: Averaj · P: Puan', x + 18, midLegY);
  }

  ctx.restore();
}

export async function renderPosterToCanvas(
  canvas: HTMLCanvasElement,
  params: RenderPosterParams
): Promise<void> {
  const spec = getPosterCanvasSpec(params.mode, params.matches.length, params.standings.length);
  const { width, height } = spec;
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const tokens = getD1ThemeTokens(params.template);

  // Preload brand logo & unique team crests
  const uniqueTeams = new Map<string, string | undefined>();
  for (const m of params.matches) {
    if (!uniqueTeams.has(m.homeTeam)) uniqueTeams.set(m.homeTeam, m.homeLogo);
    if (!uniqueTeams.has(m.awayTeam)) uniqueTeams.set(m.awayTeam, m.awayLogo);
  }
  for (const r of params.standings) {
    if (!uniqueTeams.has(r.team)) uniqueTeams.set(r.team, r.logoUrl);
  }

  const [brandImg, ...crestEntries] = await Promise.all([
    loadSafeImage('/assets/aistudio/watermark_logo_2026.webp', false),
    ...Array.from(uniqueTeams.entries()).map(async ([name, url]) => {
      const img = await loadTeamCrestImage(name, url);
      return [name, img] as const;
    }),
  ]);
  const crestMap = new Map<string, HTMLImageElement | null>(crestEntries);

  // 1. Background
  drawBackground(ctx, width, height, tokens);

  // 2. Top Header (D1 Diagonal-Split Broadcast Top Banner)
  const padX = 44;
  const headerH = height <= 720 ? 102 : 112;
  const slashTopX = width >= 1150 ? 390 : 356;
  const slashBotX = width >= 1150 ? 334 : 302;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(slashTopX, 0);
  ctx.lineTo(slashBotX, headerH);
  ctx.lineTo(0, headerH);
  ctx.closePath();
  ctx.fillStyle = tokens.headerLeftBg;
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(slashTopX, 0);
  ctx.lineTo(width, 0);
  ctx.lineTo(width, headerH);
  ctx.lineTo(slashBotX, headerH);
  ctx.closePath();
  const rightHdrGrad = ctx.createLinearGradient(slashBotX, 0, width, headerH);
  rightHdrGrad.addColorStop(0, tokens.headerRightTop);
  rightHdrGrad.addColorStop(0.65, tokens.headerRightMid);
  rightHdrGrad.addColorStop(1, tokens.headerRightBot);
  ctx.fillStyle = rightHdrGrad;
  ctx.fill();

  const hdrGlow = ctx.createRadialGradient(width * 0.85, 16, 10, width * 0.85, 16, 340);
  hdrGlow.addColorStop(0, tokens.isLight ? 'rgba(242, 183, 5, 0.14)' : 'rgba(242, 183, 5, 0.16)');
  hdrGlow.addColorStop(1, 'rgba(242, 183, 5, 0)');
  ctx.fillStyle = hdrGlow;
  ctx.fill();

  ctx.shadowColor = tokens.isLight ? 'rgba(234, 179, 8, 0.45)' : 'rgba(242, 183, 5, 0.7)';
  ctx.shadowBlur = tokens.isLight ? 8 : 14;
  ctx.strokeStyle = tokens.isLight ? '#EAB308' : '#FACC15';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(slashTopX, -2);
  ctx.lineTo(slashBotX, headerH + 2);
  ctx.stroke();

  ctx.shadowBlur = tokens.isLight ? 3 : 6;
  ctx.strokeStyle = tokens.accent;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(0, headerH);
  ctx.lineTo(width, headerH);
  ctx.stroke();
  ctx.restore();

  if (brandImg) {
    const targetH = headerH <= 104 ? 66 : 70;
    const targetW = 240;
    const scale = Math.min(targetW / brandImg.naturalWidth, targetH / brandImg.naturalHeight);
    const dw = brandImg.naturalWidth * scale;
    const dh = brandImg.naturalHeight * scale;
    ctx.drawImage(brandImg, 38, (headerH - dh) / 2, dw, dh);
  } else {
    ctx.fillStyle = tokens.accentText;
    ctx.font = `800 32px ${FONT_DISPLAY}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CEGA AJANS', 40, headerH / 2);
  }

  const rightTextMaxW = width - padX - (slashTopX + 24);
  const leagueUpper = params.leagueName.toLocaleUpperCase('tr-TR');
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = tokens.headerTitleColor;
  let titleSize = headerH <= 104 ? 38 : 40;
  ctx.font = `800 ${titleSize}px ${FONT_DISPLAY}`;
  while (titleSize > 26 && ctx.measureText(leagueUpper).width > rightTextMaxW) {
    titleSize -= 2;
    ctx.font = `800 ${titleSize}px ${FONT_DISPLAY}`;
  }
  ctx.fillText(truncateText(ctx, leagueUpper, rightTextMaxW), width - padX, headerH <= 104 ? 18 : 20);

  ctx.fillStyle = tokens.headerSubtitleColor;
  ctx.font = `800 ${headerH <= 104 ? 20 : 21}px ${FONT_DISPLAY}`;
  ctx.fillText(
    truncateText(ctx, `- ${params.subtitleText.toLocaleUpperCase('tr-TR')}`, rightTextMaxW),
    width - padX,
    headerH <= 104 ? 64 : 68
  );
  ctx.restore();

  const bodyTop = headerH + 18;
  const footerH = 52;
  const bodyBottom = height - footerH;
  const bodyH = bodyBottom - bodyTop;
  const contentW = width - padX * 2;

  // 3. Body Layouts
  const showMatches = params.mode !== 'standings';
  const showStandings =
    params.mode !== 'weekly' && params.mode !== 'daily' && params.mode !== 'upcoming_week';
  const sectionLabel = getSectionLabelForMode(params.mode);

  if (showMatches && showStandings) {
    const matchCount = Math.min(params.matches.length, 10);
    const useTwoCols = matchCount >= 4 && contentW >= 860;
    const matchRowsNeeded = Math.max(1, Math.ceil(Math.max(1, matchCount) / (useTwoCols ? 2 : 1)));
    const targetMatchRatio = Math.min(0.42, Math.max(0.24, 0.1 + matchRowsNeeded * 0.075));
    const matchesH = Math.floor(bodyH * targetMatchRatio);

    const usedY = drawCompactMatchRowsSection(
      ctx,
      params.matches,
      crestMap,
      tokens,
      padX,
      bodyTop + 4,
      contentW,
      matchesH,
      sectionLabel
    );

    const standingsTop = usedY + 20;
    drawStandingsSection(
      ctx,
      params.standings,
      crestMap,
      tokens,
      padX,
      standingsTop,
      contentW,
      bodyBottom - standingsTop - 6,
      false
    );
  } else if (showStandings) {
    drawStandingsSection(
      ctx,
      params.standings,
      crestMap,
      tokens,
      padX,
      bodyTop + 4,
      contentW,
      bodyH - 10,
      true
    );
  } else {
    drawShowcaseMatchesSection(
      ctx,
      params.matches,
      crestMap,
      tokens,
      padX,
      bodyTop + 4,
      contentW,
      bodyH - 10,
      sectionLabel,
      params.mode === 'upcoming_week'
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
  ctx.fillStyle = tokens.accentText;
  ctx.font = `700 16px ${FONT_BODY}`;
  ctx.fillText('KKTC Futbolu - CEGA AJANS PHOTO', width - padX, footerCenterY);
  ctx.restore();
}
