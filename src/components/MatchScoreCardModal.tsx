import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Image as ImageIcon, Trophy, X } from 'lucide-react';
import type { KtffMatchItem } from '../types';
import { findKtffTeamLogo } from '../data/ktffStaticData';
import {
  type CupMatchDisplayMeta,
  getCupMatchDisplayMeta,
  isShootoutEvent,
} from '../data/supabaseMatches';
import {
  adjustHexLuminance,
  colorDistance,
  hexToRgb,
  resolveMatchSplitColors,
} from '../utils/teamColorExtractor';

interface MatchScoreCardModalProps {
  match: KtffMatchItem | null;
  onClose: () => void;
}

type CardAspectFormat = 'square' | 'story';

const FORMAT_DIMENSIONS: Record<CardAspectFormat, { width: number; height: number; label: string }> = {
  square: { width: 1080, height: 1080, label: '1080×1080 (Gönderi)' },
  story: { width: 1080, height: 1920, label: '1080×1920 (Hikâye)' },
};

const BRAND_LOGO_URL = '/assets/aistudio/CegaWeb_Logo_Yeni_cf1618aa.png';

interface TeamDualColors {
  homePrimary: string;
  homeSecondary: string;
  awayPrimary: string;
  awaySecondary: string;
}

function getTeamInitials(name: string): string {
  const words = name
    .replace(/[^a-zA-ZçğıöşüÇĞİÖŞÜ0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !/^(sk|tsk|gsk|ak|ask|sd)$/i.test(w));
  if (words.length >= 2) {
    return `${words[0].charAt(0)}${words[1].charAt(0)}`.toLocaleUpperCase('tr-TR');
  }
  if (words.length === 1) {
    return words[0].slice(0, 2).toLocaleUpperCase('tr-TR');
  }
  return name.slice(0, 2).toLocaleUpperCase('tr-TR') || 'CA';
}

function loadCorsSafeImage(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return Promise.resolve(null);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let settled = false;
    const done = (result: HTMLImageElement | null) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };
    const timer = window.setTimeout(() => done(null), 3500);
    img.onload = () => {
      window.clearTimeout(timer);
      if ((img.naturalWidth || img.width) > 0) {
        done(img);
      } else {
        done(null);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    img.src = url;
  });
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && words.join(' ') !== lines.join(' ')) {
    let last = lines[maxLines - 1];
    while (last.length > 3 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    if (last !== lines[maxLines - 1] || words.join(' ').length > lines.join(' ').length) {
      lines[maxLines - 1] = `${last.trimEnd()}…`;
    }
  }
  return lines;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
}

/**
 * Downscales the 6250×6250 transparent PNG safely onto an offscreen 1024px canvas
 * and trims all empty transparent padding around the Cyprus/wordmark artwork.
 */
function buildProcessedBrandCanvas(brandImg: HTMLImageElement | null): HTMLCanvasElement | null {
  if (!brandImg || typeof document === 'undefined') return null;
  try {
    const srcW = brandImg.naturalWidth || brandImg.width;
    const srcH = brandImg.naturalHeight || brandImg.height;
    if (!srcW || !srcH) return null;

    const maxWorkSide = 1024;
    const workScale = Math.min(1, maxWorkSide / Math.max(srcW, srcH));
    const workW = Math.max(1, Math.round(srcW * workScale));
    const workH = Math.max(1, Math.round(srcH * workScale));

    const workCanvas = document.createElement('canvas');
    workCanvas.width = workW;
    workCanvas.height = workH;
    const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
    if (!workCtx) return null;

    workCtx.clearRect(0, 0, workW, workH);
    workCtx.drawImage(brandImg, 0, 0, workW, workH);

    const { data } = workCtx.getImageData(0, 0, workW, workH);
    let minX = workW;
    let minY = workH;
    let maxX = -1;
    let maxY = -1;

    for (let y = 0; y < workH; y += 1) {
      for (let x = 0; x < workW; x += 1) {
        const alpha = data[(y * workW + x) * 4 + 3];
        if (alpha > 14) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    if (maxX <= minX || maxY <= minY) {
      return workCanvas;
    }

    const pad = 8;
    const cropW = maxX - minX + 1;
    const cropH = maxY - minY + 1;
    const outCanvas = document.createElement('canvas');
    outCanvas.width = cropW + pad * 2;
    outCanvas.height = cropH + pad * 2;
    const outCtx = outCanvas.getContext('2d');
    if (!outCtx) return workCanvas;

    outCtx.drawImage(
      workCanvas,
      minX,
      minY,
      cropW,
      cropH,
      pad,
      pad,
      cropW,
      cropH
    );
    return outCanvas;
  } catch {
    return null;
  }
}

function hexToRgba(hex: string, alpha: number): string {
  const { r, g, b } = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Builds an offscreen silky Gaussian-blurred mist layer in club colors along opposite
 * flanks so the gradient transitions smoothly without hard circles or muddy clashing.
 */
function buildSilkyFlankMistLayer(
  width: number,
  height: number,
  isStory: boolean,
  colors: TeamDualColors
): HTMLCanvasElement | null {
  if (typeof document === 'undefined') return null;
  const { homePrimary, homeSecondary, awayPrimary, awaySecondary } = colors;

  const scale = 0.25;
  const mw = Math.max(120, Math.round(width * scale));
  const mh = Math.max(120, Math.round(height * scale));
  const mistCanvas = document.createElement('canvas');
  mistCanvas.width = mw;
  mistCanvas.height = mh;
  const mctx = mistCanvas.getContext('2d');
  if (!mctx) return null;

  const homeBright = adjustHexLuminance(homePrimary, +0.20);
  const awayBright = adjustHexLuminance(awayPrimary, +0.20);
  const useHomeSec =
    colorDistance(homeSecondary, awayPrimary) >= 145 &&
    colorDistance(homeSecondary, homePrimary) >= 75;
  const useAwaySec =
    colorDistance(awaySecondary, homePrimary) >= 145 &&
    colorDistance(awaySecondary, awayPrimary) >= 75;

  const drawLobe = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rotation: number,
    hex: string,
    alpha: number
  ) => {
    mctx.save();
    mctx.translate(cx * scale, cy * scale);
    mctx.rotate(rotation);
    mctx.scale(1, ry / Math.max(1, rx));
    const r = rx * scale;
    const g = mctx.createRadialGradient(0, 0, r * 0.04, 0, 0, r);
    g.addColorStop(0, hexToRgba(hex, alpha));
    g.addColorStop(0.5, hexToRgba(hex, alpha * 0.45));
    g.addColorStop(1, hexToRgba(hex, 0));
    mctx.fillStyle = g;
    mctx.beginPath();
    mctx.arc(0, 0, r, 0, Math.PI * 2);
    mctx.fill();
    mctx.restore();
  };

  mctx.save();
  if ('filter' in mctx) {
    mctx.filter = 'blur(26px)';
  }

  if (isStory) {
    // Upper flank mist (Home)
    drawLobe(width * 0.16, height * 0.25, width * 0.56, height * 0.24, -0.25, homePrimary, 0.78);
    drawLobe(width * 0.36, height * 0.32, width * 0.44, height * 0.18, 0.2, homeBright, 0.48);
    if (useHomeSec) {
      drawLobe(width * 0.78, height * 0.19, width * 0.42, height * 0.16, -0.18, homeSecondary, 0.46);
    }

    // Lower flank mist (Away)
    drawLobe(width * 0.84, height * 0.75, width * 0.56, height * 0.24, -0.25, awayPrimary, 0.78);
    drawLobe(width * 0.64, height * 0.68, width * 0.44, height * 0.18, 0.2, awayBright, 0.48);
    if (useAwaySec) {
      drawLobe(width * 0.22, height * 0.81, width * 0.42, height * 0.16, -0.18, awaySecondary, 0.46);
    }
  } else {
    // Left flank mist (Home)
    drawLobe(width * 0.08, height * 0.50, width * 0.44, height * 0.56, -0.18, homePrimary, 0.84);
    drawLobe(width * 0.24, height * 0.38, width * 0.34, height * 0.42, 0.24, homeBright, 0.50);
    if (useHomeSec) {
      drawLobe(width * 0.14, height * 0.82, width * 0.34, height * 0.34, -0.15, homeSecondary, 0.48);
    }

    // Right flank mist (Away)
    drawLobe(width * 0.92, height * 0.50, width * 0.44, height * 0.56, -0.18, awayPrimary, 0.84);
    drawLobe(width * 0.76, height * 0.62, width * 0.34, height * 0.42, 0.24, awayBright, 0.50);
    if (useAwaySec) {
      drawLobe(width * 0.86, height * 0.18, width * 0.34, height * 0.34, -0.15, awaySecondary, 0.48);
    }
  }
  mctx.restore();

  return mistCanvas;
}

/**
 * Renders crisp architectural tactical football pitch blueprint markings
 * (outer touchlines, halfway line, center circle, 18-yard & 6-yard penalty boxes,
 * penalty arcs, spots, and corner quarter-arcs) across the dark slate canvas.
 */
function drawTacticalPitchBlueprint(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isStory: boolean
) {
  const padX = isStory ? 56 : 52;
  const padY = isStory ? 66 : 62;
  const px = padX;
  const py = padY;
  const pw = width - padX * 2;
  const ph = height - padY * 2;
  const midX = px + pw / 2;
  const midY = py + ph / 2;

  // Faint geometric turf stripes aligned with the blueprint
  ctx.save();
  const stripeCount = isStory ? 10 : 8;
  for (let i = 0; i < stripeCount; i += 2) {
    ctx.fillStyle = 'rgba(226, 232, 240, 0.018)';
    if (isStory) {
      const sh = ph / stripeCount;
      ctx.fillRect(px, py + i * sh, pw, sh);
    } else {
      const sw = pw / stripeCount;
      ctx.fillRect(px + i * sw, py, sw, ph);
    }
  }
  ctx.restore();

  // Subtle translucent tactical guidelines
  ctx.save();
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.24)';
  ctx.fillStyle = 'rgba(226, 232, 240, 0.30)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.shadowColor = 'rgba(255, 255, 255, 0.22)';
  ctx.shadowBlur = 10;

  // Outer pitch touchlines & goal lines
  ctx.strokeRect(px, py, pw, ph);

  const cornerR = isStory ? 34 : 30;
  // 4 Corner quarter-arcs
  const corners: Array<[number, number, number, number]> = [
    [px, py, 0, Math.PI * 0.5],
    [px + pw, py, Math.PI * 0.5, Math.PI],
    [px + pw, py + ph, Math.PI, Math.PI * 1.5],
    [px, py + ph, Math.PI * 1.5, Math.PI * 2],
  ];
  for (const [cx, cy, a0, a1] of corners) {
    ctx.beginPath();
    ctx.arc(cx, cy, cornerR, a0, a1);
    ctx.stroke();
  }

  if (isStory) {
    // Horizontal halfway line + center circle + spot
    ctx.beginPath();
    ctx.moveTo(px, midY);
    ctx.lineTo(px + pw, midY);
    ctx.stroke();

    const centerR = 162;
    ctx.beginPath();
    ctx.arc(midX, midY, centerR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(midX, midY, 5, 0, Math.PI * 2);
    ctx.fill();

    // Penalty boxes top & bottom
    const boxW = pw * 0.54;
    const boxH = 228;
    const goalBoxW = pw * 0.26;
    const goalBoxH = 86;
    const penDist = 154;
    const arcR = 112;

    // Top penalty area
    ctx.strokeRect(midX - boxW / 2, py, boxW, boxH);
    ctx.strokeRect(midX - goalBoxW / 2, py, goalBoxW, goalBoxH);
    ctx.beginPath();
    ctx.arc(midX, py + penDist, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Clipped top penalty arc
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py + boxH, pw, ph - boxH);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(midX, py + penDist, arcR, 0, Math.PI);
    ctx.stroke();
    ctx.restore();

    // Bottom penalty area
    ctx.strokeRect(midX - boxW / 2, py + ph - boxH, boxW, boxH);
    ctx.strokeRect(midX - goalBoxW / 2, py + ph - goalBoxH, goalBoxW, goalBoxH);
    ctx.beginPath();
    ctx.arc(midX, py + ph - penDist, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Clipped bottom penalty arc
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py, pw, ph - boxH);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(midX, py + ph - penDist, arcR, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  } else {
    // Vertical halfway line + center circle + spot
    ctx.beginPath();
    ctx.moveTo(midX, py);
    ctx.lineTo(midX, py + ph);
    ctx.stroke();

    const centerR = 148;
    ctx.beginPath();
    ctx.arc(midX, midY, centerR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(midX, midY, 5, 0, Math.PI * 2);
    ctx.fill();

    // Penalty boxes left & right
    const boxW = 192;
    const boxH = ph * 0.48;
    const goalBoxW = 72;
    const goalBoxH = ph * 0.23;
    const penDist = 132;
    const arcR = 104;

    // Left penalty area
    ctx.strokeRect(px, midY - boxH / 2, boxW, boxH);
    ctx.strokeRect(px, midY - goalBoxH / 2, goalBoxW, goalBoxH);
    ctx.beginPath();
    ctx.arc(px + penDist, midY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Clipped left penalty arc
    ctx.save();
    ctx.beginPath();
    ctx.rect(px + boxW, py, pw - boxW, ph);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(px + penDist, midY, arcR, -Math.PI * 0.5, Math.PI * 0.5);
    ctx.stroke();
    ctx.restore();

    // Right penalty area
    ctx.strokeRect(px + pw - boxW, midY - boxH / 2, boxW, boxH);
    ctx.strokeRect(px + pw - goalBoxW, midY - goalBoxH / 2, goalBoxW, goalBoxH);
    ctx.beginPath();
    ctx.arc(px + pw - penDist, midY, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Clipped right penalty arc
    ctx.save();
    ctx.beginPath();
    ctx.rect(px, py, pw - boxW, ph);
    ctx.clip();
    ctx.beginPath();
    ctx.arc(px + pw - penDist, midY, arcR, Math.PI * 0.5, Math.PI * 1.5);
    ctx.stroke();
    ctx.restore();
  }

  ctx.restore();
}

interface ChampionshipRenderContext {
  isChampion: boolean;
  cupMeta: CupMatchDisplayMeta;
  winnerSide: 'home' | 'away' | null;
  winnerTeamName: string;
}

function resolveChampionshipContext(match: KtffMatchItem): ChampionshipRenderContext {
  const cupMeta = getCupMatchDisplayMeta(match);
  const isChampion = cupMeta.isFinal && cupMeta.winnerSide !== null;
  const winnerSide = isChampion ? cupMeta.winnerSide : null;
  const winnerTeamName =
    winnerSide === 'home' ? match.homeTeam : winnerSide === 'away' ? match.awayTeam : '';
  return {
    isChampion,
    cupMeta,
    winnerSide,
    winnerTeamName,
  };
}

const CHAMP_GOLD = '#F2C94C';
const CHAMP_GOLD_DEEP = '#D9A11E';

function drawFilledTrophyIcon(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  color: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  const s = size / 24;
  ctx.scale(s, s);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Handles
  ctx.beginPath();
  ctx.moveTo(-6, -8);
  ctx.bezierCurveTo(-11.2, -8, -11.2, -1.6, -5.4, -0.8);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(6, -8);
  ctx.bezierCurveTo(11.2, -8, 11.2, -1.6, 5.4, -0.8);
  ctx.stroke();

  // Bowl
  ctx.beginPath();
  ctx.moveTo(-6.4, -9.8);
  ctx.lineTo(6.4, -9.8);
  ctx.lineTo(5.5, -2.4);
  ctx.quadraticCurveTo(4.9, 2.8, 0, 3.6);
  ctx.quadraticCurveTo(-4.9, 2.8, -5.5, -2.4);
  ctx.closePath();
  ctx.fill();

  // Stem & base
  ctx.fillRect(-1.7, 3.2, 3.4, 4.4);
  ctx.beginPath();
  ctx.moveTo(-4.8, 7.6);
  ctx.lineTo(4.8, 7.6);
  ctx.lineTo(6, 10.4);
  ctx.lineTo(-6, 10.4);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawCelebrationConfetti(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isStory: boolean,
  winnerPrimary: string,
  winnerSecondary: string
) {
  ctx.save();
  const palette = [
    '#F2C94C',
    '#E5B832',
    '#FFF3C4',
    '#FFFFFF',
    adjustHexLuminance(winnerPrimary, +0.22),
    adjustHexLuminance(winnerSecondary, +0.24),
  ];

  const total = isStory ? 115 : 88;
  for (let i = 0; i < total; i += 1) {
    // Deterministic pseudo-random values so canvas stays identical between re-renders
    const r1 = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    const r2 = Math.sin(i * 269.5 + 183.3) * 43758.5453;
    const r3 = Math.sin(i * 419.2 + 71.9) * 43758.5453;
    const r4 = Math.sin(i * 91.7 + 523.1) * 43758.5453;
    const u = r1 - Math.floor(r1);
    const v = r2 - Math.floor(r2);
    const w = r3 - Math.floor(r3);
    const q = r4 - Math.floor(r4);

    // Concentrate naturally near the top & outer flanks; keep center clear for logo/score readability
    let px: number;
    let py: number;
    if (i < total * 0.44) {
      // Upper shower falling across top band & corners
      px = 18 + u * (width - 36);
      py = 14 + Math.pow(v, 1.35) * (isStory ? 560 : 340);
      const centerLogoClear = Math.abs(px - width * 0.5) < (isStory ? 230 : 190) && py > (isStory ? 95 : 65) && py < (isStory ? 355 : 265);
      if (centerLogoClear) {
        px = px < width * 0.5 ? 28 + u * (isStory ? 230 : 210) : width - 28 - u * (isStory ? 230 : 210);
      }
    } else if (i < total * 0.84) {
      // Left & right side cascades hugging outer margins
      const isLeft = i % 2 === 0;
      px = isLeft ? 16 + u * (width * 0.145) : width - 16 - u * (width * 0.145);
      py = 120 + v * (height - 230);
    } else {
      // Light trailing confetti near bottom corners
      const isLeft = i % 2 === 0;
      px = isLeft ? 28 + u * (width * 0.28) : width - 28 - u * (width * 0.28);
      py = height - 42 - Math.pow(v, 1.3) * (isStory ? 270 : 175);
    }

    const color =
      i % 5 === 0
        ? palette[4]
        : i % 7 === 0
          ? palette[5]
          : palette[i % 4];
    const alpha = 0.58 + q * 0.36;
    const angle = u * Math.PI * 2;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.strokeStyle = color;

    if (w < 0.52) {
      // Crisp paper rectangle confetti
      const cw = 8 + q * 11;
      const ch = 4 + (w * 6);
      ctx.fillRect(-cw / 2, -ch / 2, cw, ch);
    } else if (w < 0.78) {
      // Delicate curved streamer ribbon
      const len = 14 + q * 12;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-len / 2, -2);
      ctx.quadraticCurveTo(0, 4 + q * 4, len / 2, -2);
      ctx.stroke();
    } else if (w < 0.91) {
      // Tiny diamond foil piece
      const d = 4 + q * 4.5;
      ctx.beginPath();
      ctx.moveTo(0, -d);
      ctx.lineTo(d * 0.75, 0);
      ctx.lineTo(0, d);
      ctx.lineTo(-d * 0.75, 0);
      ctx.closePath();
      ctx.fill();
    } else {
      // Small round dot confetti
      ctx.beginPath();
      ctx.arc(0, 0, 2.5 + q * 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  ctx.restore();
}

function drawCenteredScore(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  homeScoreText: string,
  awayScoreText: string,
  fontPx: number,
  shadowBlur = 16
) {
  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${fontPx}px "Plus Jakarta Sans", "JetBrains Mono", sans-serif`;
  ctx.textBaseline = 'alphabetic';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.38)';
  ctx.shadowBlur = shadowBlur;

  // Measure actual glyph bounds of digits so vertical centering is optically exact
  const digitMetrics = ctx.measureText('0');
  const digitAscent = digitMetrics.actualBoundingBoxAscent || fontPx * 0.72;
  const digitDescent = digitMetrics.actualBoundingBoxDescent || 0;
  const digitBaselineY = cy + (digitAscent - digitDescent) / 2;

  // Measure colon glyph bounds so the colon sits optically centered between digit midline
  const colonMetrics = ctx.measureText(':');
  const colonW = colonMetrics.width || fontPx * 0.25;
  const colonAscent = colonMetrics.actualBoundingBoxAscent || fontPx * 0.56;
  const colonDescent = colonMetrics.actualBoundingBoxDescent || 0;
  const colonBaselineY = cy + (colonAscent - colonDescent) / 2;
  const halfGap = Math.round(colonW * 0.5 + fontPx * 0.24);

  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.fillText(':', cx, colonBaselineY);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'right';
  ctx.fillText(homeScoreText, cx - halfGap, digitBaselineY);

  ctx.textAlign = 'left';
  ctx.fillText(awayScoreText, cx + halfGap, digitBaselineY);
  ctx.restore();
}

function drawChampionTrophyPill(
  ctx: CanvasRenderingContext2D,
  cx: number,
  topY: number,
  isStory: boolean
) {
  ctx.save();
  const label = 'ŞAMPİYON';
  const fontPx = isStory ? 23 : 19;
  const iconSize = isStory ? 24 : 20;
  const gap = isStory ? 10 : 8;
  const padX = isStory ? 24 : 18;
  const pillH = isStory ? 44 : 38;
  const letterTrack = isStory ? 1.6 : 1.2;

  ctx.font = `900 ${fontPx}px "Plus Jakarta Sans", sans-serif`;
  const chars = Array.from(label);
  const charsWidth = chars.reduce((sum, ch) => sum + ctx.measureText(ch).width, 0);
  const textW = charsWidth + Math.max(0, chars.length - 1) * letterTrack;
  const pillW = padX * 2 + iconSize + gap + textW;
  const leftX = cx - pillW / 2;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.44)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;

  drawRoundedRect(ctx, leftX, topY, pillW, pillH, pillH / 2);
  const pillGrad = ctx.createLinearGradient(leftX, topY, leftX, topY + pillH);
  pillGrad.addColorStop(0, '#FFE382');
  pillGrad.addColorStop(0.55, '#F2C94C');
  pillGrad.addColorStop(1, '#DCAA1D');
  ctx.fillStyle = pillGrad;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  // Crisp subtle top bevel rim for standout finish
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(255, 248, 220, 0.65)';
  ctx.stroke();

  const contentCy = topY + pillH / 2;
  drawFilledTrophyIcon(
    ctx,
    leftX + padX + iconSize / 2,
    contentCy,
    iconSize,
    '#111827'
  );

  // Measure real cap-height for exact vertical centering inside the pill
  const m = ctx.measureText('Ş');
  const capAscent = m.actualBoundingBoxAscent || fontPx * 0.74;
  const textBaselineY = contentCy + capAscent / 2 - 1;

  ctx.fillStyle = '#0F172A';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  let cursorX = leftX + padX + iconSize + gap;
  for (const ch of chars) {
    ctx.fillText(ch, cursorX, textBaselineY);
    cursorX += ctx.measureText(ch).width + letterTrack;
  }
  ctx.restore();
}

function buildChampionSubInfo(
  match: KtffMatchItem,
  cupMeta: CupMatchDisplayMeta
): string {
  const formattedReg = cupMeta.regularScoreText
    ? cupMeta.regularScoreText.replace(/\s*[-–:]\s*/, ' : ')
    : '';
  const formattedPen = cupMeta.penaltyScoreText
    ? cupMeta.penaltyScoreText.replace(/\s*[-–:]\s*/, ' : ')
    : '';

  if (cupMeta.isPenalty) {
    const parts: string[] = [];
    parts.push(formattedPen ? `PEN: ${formattedPen}` : 'PENALTILAR');
    if (formattedReg) parts.push(`90 DK: ${formattedReg}`);
    return parts.join('  ·  ');
  }
  if (cupMeta.isExtraTime) {
    return formattedReg ? `UZT  ·  90 DK: ${formattedReg}` : 'UZATMA SONUCU';
  }
  if (match.halfTimeScore) {
    return `İLK YARI: ${match.halfTimeScore}`;
  }
  return '';
}

function drawTacticalSmokeBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isStory: boolean,
  colors: TeamDualColors
) {
  // 1. Deep charcoal-slate architectural stadium canvas
  const baseGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.44,
    width * 0.08,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.80
  );
  baseGrad.addColorStop(0, '#161E2E');
  baseGrad.addColorStop(0.55, '#0E131F');
  baseGrad.addColorStop(1, '#070A11');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Smooth Gaussian-blurred mist clouds hugging each team's flank
  const mistLayer = buildSilkyFlankMistLayer(width, height, isStory, colors);
  if (mistLayer) {
    ctx.save();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 0.90;
    ctx.drawImage(mistLayer, 0, 0, width, height);

    ctx.globalCompositeOperation = 'screen';
    ctx.globalAlpha = 0.28;
    ctx.drawImage(mistLayer, 0, 0, width, height);
    ctx.restore();
  }

  // 3. Soft center slate haze corridor keeping opposite club colors cleanly separated
  ctx.save();
  const centerBridge = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    width * 0.06,
    width * 0.5,
    height * 0.5,
    width * (isStory ? 0.58 : 0.42)
  );
  centerBridge.addColorStop(0, 'rgba(13, 18, 29, 0.52)');
  centerBridge.addColorStop(0.65, 'rgba(13, 18, 29, 0.20)');
  centerBridge.addColorStop(1, 'rgba(13, 18, 29, 0)');
  ctx.fillStyle = centerBridge;
  ctx.fillRect(0, 0, width, height);
  ctx.restore();

  // 4. Crisp luminous tactical soccer pitch blueprint geometry
  drawTacticalPitchBlueprint(ctx, width, height, isStory);

  // 5. Measured vignette & top/bottom scrims for header/footer contrast
  ctx.save();
  const edgeVignette = ctx.createRadialGradient(
    width * 0.5,
    height * 0.5,
    width * 0.34,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.78
  );
  edgeVignette.addColorStop(0, 'rgba(6, 9, 15, 0)');
  edgeVignette.addColorStop(1, 'rgba(6, 9, 15, 0.56)');
  ctx.fillStyle = edgeVignette;
  ctx.fillRect(0, 0, width, height);

  const topScrimH = isStory ? 380 : 255;
  const topScrim = ctx.createLinearGradient(0, 0, 0, topScrimH);
  topScrim.addColorStop(0, 'rgba(6, 9, 15, 0.54)');
  topScrim.addColorStop(0.6, 'rgba(6, 9, 15, 0.20)');
  topScrim.addColorStop(1, 'rgba(6, 9, 15, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, topScrimH);

  const botScrimStart = height - (isStory ? 265 : 190);
  const botScrim = ctx.createLinearGradient(0, botScrimStart, 0, height);
  botScrim.addColorStop(0, 'rgba(6, 9, 15, 0)');
  botScrim.addColorStop(0.5, 'rgba(6, 9, 15, 0.24)');
  botScrim.addColorStop(1, 'rgba(6, 9, 15, 0.58)');
  ctx.fillStyle = botScrim;
  ctx.fillRect(0, botScrimStart, width, height - botScrimStart);
  ctx.restore();
}

interface HeaderLayoutMetrics {
  processedBrand: HTMLCanvasElement | null;
  brandDrawW: number;
  brandDrawH: number;
  topY: number;
  textStartY: number;
  leagueLines: string[];
  lineStep: number;
  metaSubtitle: string;
  subtitleY: number;
  headerBottomY: number;
}

function computeHeaderMetrics(
  ctx: CanvasRenderingContext2D,
  width: number,
  isStory: boolean,
  brandImg: HTMLImageElement | null,
  match: KtffMatchItem,
  isChampionCard = false
): HeaderLayoutMetrics {
  const topY = isStory ? 120 : 84;
  const processedBrand = buildProcessedBrandCanvas(brandImg);

  let brandDrawW = 0;
  let brandDrawH = 0;
  let textStartY = topY;

  if (processedBrand) {
    const maxW = isStory ? 470 : 380;
    const maxH = isStory ? 148 : 110;
    const scale = Math.min(maxW / processedBrand.width, maxH / processedBrand.height);
    brandDrawW = processedBrand.width * scale;
    brandDrawH = processedBrand.height * scale;
    textStartY = topY + brandDrawH + (isStory ? 24 : 14);
  } else {
    textStartY = topY + (isStory ? 60 : 48);
  }

  const leagueTitle = (match.leagueName || 'CEGAAJANS').toLocaleUpperCase('tr-TR');
  const dateText = match.dateLabel || match.shortDate || '';
  const metaSubtitle = isChampionCard
    ? dateText
      ? `FİNAL  ·  ${dateText}`
      : 'FİNAL'
    : dateText
      ? `MAÇ SONUCU  ·  ${dateText}`
      : 'MAÇ SONUCU';

  ctx.save();
  ctx.font = `800 ${isStory ? 29 : 25}px "Plus Jakarta Sans", sans-serif`;
  const leagueLines = wrapTextLines(ctx, leagueTitle, width - 140, 2);
  ctx.restore();

  const lineStep = isStory ? 35 : 30;
  const subtitleY = textStartY + leagueLines.length * lineStep + 6;
  const headerBottomY = textStartY + leagueLines.length * lineStep + (isStory ? 40 : 32);

  return {
    processedBrand,
    brandDrawW,
    brandDrawH,
    topY,
    textStartY,
    leagueLines,
    lineStep,
    metaSubtitle,
    subtitleY,
    headerBottomY,
  };
}

function drawDesign07Header(
  ctx: CanvasRenderingContext2D,
  width: number,
  isStory: boolean,
  metrics: HeaderLayoutMetrics,
  isChampionCard = false
) {
  const {
    processedBrand,
    brandDrawW,
    brandDrawH,
    topY,
    textStartY,
    leagueLines,
    lineStep,
    metaSubtitle,
    subtitleY,
  } = metrics;

  ctx.save();
  if (processedBrand) {
    const drawX = width / 2 - brandDrawW / 2;
    ctx.drawImage(processedBrand, drawX, topY, brandDrawW, brandDrawH);
  } else {
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `900 ${isStory ? 44 : 36}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText('CegaAjans', width / 2, topY);
  }
  ctx.restore();

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#FDE68A';
  ctx.font = `800 ${isStory ? 29 : 25}px "Plus Jakarta Sans", sans-serif`;
  let ly = textStartY;
  for (const line of leagueLines) {
    ctx.fillText(line, width / 2, ly);
    ly += lineStep;
  }

  ctx.fillStyle = 'rgba(241, 245, 249, 0.90)';
  ctx.font = `600 ${isStory ? 21 : 19}px "Inter", sans-serif`;
  ctx.fillText(metaSubtitle, width / 2, subtitleY);
  ctx.restore();
}

function drawBadgeCrestInCard(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  teamName: string,
  primaryColor: string,
  secondaryColor: string,
  logoImg: HTMLImageElement | null,
  isChampionWinner = false
) {
  ctx.save();
  // Ambient team-colored glow halo behind each club badge
  const auraColor = adjustHexLuminance(primaryColor, +0.24);
  const auraGrad = ctx.createRadialGradient(cx, cy, radius * 0.4, cx, cy, radius * 1.85);
  auraGrad.addColorStop(0, hexToRgba(auraColor, 0.44));
  auraGrad.addColorStop(0.55, hexToRgba(primaryColor, 0.16));
  auraGrad.addColorStop(1, hexToRgba(primaryColor, 0));
  ctx.fillStyle = auraGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 1.85, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 6;

  ctx.beginPath();
  ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = isChampionWinner ? 5.5 : 5;
  if (isChampionWinner) {
    const goldRing = ctx.createLinearGradient(
      cx - radius,
      cy - radius,
      cx + radius,
      cy + radius
    );
    goldRing.addColorStop(0, '#F7DA73');
    goldRing.addColorStop(1, CHAMP_GOLD_DEEP);
    ctx.strokeStyle = goldRing;
  } else {
    const ringGrad = ctx.createLinearGradient(
      cx - radius,
      cy - radius,
      cx + radius,
      cy + radius
    );
    ringGrad.addColorStop(0, adjustHexLuminance(primaryColor, +0.18));
    ringGrad.addColorStop(1, adjustHexLuminance(secondaryColor, +0.18));
    ctx.strokeStyle = ringGrad;
  }
  ctx.stroke();

  if (logoImg) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();

    const innerSize = radius * 1.54;
    const imgW = logoImg.naturalWidth || logoImg.width || innerSize;
    const imgH = logoImg.naturalHeight || logoImg.height || innerSize;
    const scale = Math.min(innerSize / imgW, innerSize / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    ctx.drawImage(logoImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    const fillGrad = ctx.createLinearGradient(cx - radius, cy, cx + radius, cy);
    fillGrad.addColorStop(0, primaryColor);
    fillGrad.addColorStop(1, secondaryColor);
    ctx.fillStyle = fillGrad;
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(radius * 0.65)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getTeamInitials(teamName), cx, cy + 2);
  }
  ctx.restore();

  if (isChampionWinner) {
    // Clean circular gold trophy medal badge matching the match card
    const bx = cx + radius * 0.78;
    const by = cy - radius * 0.68;
    const br = Math.max(18, Math.round(radius * 0.28));
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.42)';
    ctx.shadowBlur = 10;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fillStyle = CHAMP_GOLD;
    ctx.fill();
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#111827';
    ctx.stroke();
    ctx.restore();
    drawFilledTrophyIcon(ctx, bx, by + 1, Math.round(br * 1.15), '#111827');
  }
}

function computeStoryCardBox(
  height: number,
  headerBottomY: number,
  match: KtffMatchItem,
  isChampionCard = false
): { cardY: number; cardH: number } {
  const goalEvents = (match.events || []).filter(
    (e) => e.type === 'goal' && (!isChampionCard || !isShootoutEvent(e))
  );
  const homeGoals = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
  const awayGoals = goalEvents.filter((e) => e.side === 'away').slice(0, 4);
  const hasGoals = homeGoals.length > 0 || awayGoals.length > 0;
  const maxGoalRows = Math.max(homeGoals.length, awayGoals.length);

  const footerReserve = 216;
  const stageTop = headerBottomY + 24;
  const stageBottom = height - footerReserve;
  const availableH = stageBottom - stageTop;

  const scorersCardH = hasGoals ? 44 + maxGoalRows * 38 : 0;
  const scorersGap = hasGoals ? 28 : 0;

  const maxCardH = availableH - scorersCardH - scorersGap;
  const minCardH = isChampionCard ? 856 : 750;
  const cardH = Math.min(isChampionCard ? 928 : 880, Math.max(minCardH, maxCardH));
  const combinedH = cardH + scorersGap + scorersCardH;
  const cardY = Math.max(stageTop, stageTop + (availableH - combinedH) * 0.48);
  return { cardY, cardH };
}

function renderStoryVerticalBody(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  headerBottomY: number,
  match: KtffMatchItem,
  homeImg: HTMLImageElement | null,
  awayImg: HTMLImageElement | null,
  colors: TeamDualColors,
  champ: ChampionshipRenderContext
) {
  const isChampionCard = champ.isChampion;
  const goalEvents = (match.events || []).filter(
    (e) => e.type === 'goal' && (!isChampionCard || !isShootoutEvent(e))
  );
  const homeGoals = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
  const awayGoals = goalEvents.filter((e) => e.side === 'away').slice(0, 4);
  const hasGoals = homeGoals.length > 0 || awayGoals.length > 0;
  const maxGoalRows = Math.max(homeGoals.length, awayGoals.length);

  const subInfo = isChampionCard
    ? buildChampionSubInfo(match, champ.cupMeta)
    : match.penaltyScoreText
      ? `PENALTILAR: ${match.penaltyScoreText}`
      : match.halfTimeScore
        ? `İLK YARI: ${match.halfTimeScore}`
        : '';

  const scorersCardH = hasGoals ? 44 + maxGoalRows * 38 : 0;
  const scorersGap = hasGoals ? 28 : 0;

  const cardW = 810;
  const cardX = (width - cardW) / 2;
  const { cardY, cardH } = computeStoryCardBox(height, headerBottomY, match, isChampionCard);

  // 1. Original Tall Vertical Translucent Frosted Dark-Glass Card
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.50)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 16;

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  const glassGrad = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
  glassGrad.addColorStop(0, 'rgba(13, 18, 28, 0.80)');
  glassGrad.addColorStop(0.5, 'rgba(17, 23, 35, 0.76)');
  glassGrad.addColorStop(1, 'rgba(11, 15, 24, 0.82)');
  ctx.fillStyle = glassGrad;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.save();
  ctx.clip();
  // Luminous top glass sheen
  const topSheen = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH * 0.34);
  topSheen.addColorStop(0, 'rgba(255, 255, 255, 0.13)');
  topSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topSheen;
  ctx.fillRect(cardX, cardY, cardW, cardH * 0.34);

  // Original dual-color top bar accent for Home & bottom bar accent for Away
  const topBarGrad = ctx.createLinearGradient(cardX + 90, 0, cardX + cardW - 90, 0);
  topBarGrad.addColorStop(0, adjustHexLuminance(colors.homePrimary, +0.16));
  topBarGrad.addColorStop(1, adjustHexLuminance(colors.homeSecondary, +0.16));
  ctx.fillStyle = topBarGrad;
  ctx.fillRect(cardX + 90, cardY, cardW - 180, 6);

  const botBarGrad = ctx.createLinearGradient(cardX + 90, 0, cardX + cardW - 90, 0);
  botBarGrad.addColorStop(0, adjustHexLuminance(colors.awaySecondary, +0.16));
  botBarGrad.addColorStop(1, adjustHexLuminance(colors.awayPrimary, +0.16));
  ctx.fillStyle = botBarGrad;
  ctx.fillRect(cardX + 90, cardY + cardH - 6, cardW - 180, 6);
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 36);
  ctx.lineWidth = 2;
  ctx.strokeStyle = isChampionCard
    ? 'rgba(242, 201, 76, 0.38)'
    : 'rgba(255, 255, 255, 0.20)';
  ctx.stroke();
  ctx.restore();

  // Vertical Layout Centers inside card: lock score group strictly to card middle,
  // and center each team block symmetrically inside its own half.
  const cx = width / 2;
  const cardMidY = cardY + cardH / 2;
  const crestRadius = isChampionCard ? 74 : 82;
  const crestDia = crestRadius * 2;
  const nameGap = isChampionCard ? 16 : 20;
  const lineStep = 36;
  const pillHeight = 44;
  const pillTopGap = 12;

  ctx.save();
  ctx.font = '800 31px "Plus Jakarta Sans", sans-serif';
  const homeLines = wrapTextLines(ctx, match.homeTeam, cardW - 120, 2);
  const awayLines = wrapTextLines(ctx, match.awayTeam, cardW - 120, 2);
  ctx.restore();

  const homeIsChamp = isChampionCard && champ.winnerSide === 'home';
  const awayIsChamp = isChampionCard && champ.winnerSide === 'away';
  const homePillExtra = homeIsChamp ? pillTopGap + pillHeight : 0;
  const awayPillExtra = awayIsChamp ? pillTopGap + pillHeight : 0;
  const homeTextH = homeLines.length * lineStep;
  const awayTextH = awayLines.length * lineStep;
  const homeBlockH = crestDia + nameGap + homeTextH + homePillExtra;
  const awayBlockH = crestDia + nameGap + awayTextH + awayPillExtra;

  const homeScoreText = `${match.homeScore ?? '-'}`.trim();
  const awayScoreText = `${match.awayScore ?? '-'}`.trim();
  const isWideScore = homeScoreText.length >= 2 || awayScoreText.length >= 2;
  const scoreFontPx = isWideScore ? 104 : 124;
  const scoreVisualH = isWideScore ? 78 : 92;
  const subGap = 32;
  const subH = subInfo ? 22 : 0;
  const scoreGroupH = subInfo ? scoreVisualH + subGap + subH : scoreVisualH;

  // Lock the combined [score + subInfo] group vertically at exact center of the card
  const scoreGroupTop = cardMidY - scoreGroupH / 2;
  const scoreCy = scoreGroupTop + scoreVisualH / 2;
  const scoreGroupBottom = scoreGroupTop + scoreGroupH;

  // Center Home block inside upper zone (cardY + pad -> scoreGroupTop - pad)
  const upperZoneTop = cardY + 26;
  const upperZoneBottom = scoreGroupTop - 24;
  const homeBlockTop =
    upperZoneTop + Math.max(0, (upperZoneBottom - upperZoneTop - homeBlockH) / 2);
  const homeCrestCy = homeBlockTop + crestRadius;

  // Top: Home Crest + Name (+ enlarged Champion pill if home won)
  drawBadgeCrestInCard(
    ctx,
    cx,
    homeCrestCy,
    crestRadius,
    match.homeTeam,
    colors.homePrimary,
    colors.homeSecondary,
    homeImg,
    homeIsChamp
  );

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 31px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let hy = homeCrestCy + crestRadius + nameGap;
  for (const line of homeLines) {
    ctx.fillText(line, cx, hy);
    hy += lineStep;
  }
  ctx.restore();

  if (homeIsChamp) {
    drawChampionTrophyPill(ctx, cx, hy + pillTopGap, true);
  }

  // Center: Horizontal Divider Wings + Optically Centered Score + SubInfo
  const wingGap = isWideScore ? 186 : 168;
  ctx.save();
  const leftLine = ctx.createLinearGradient(cardX + 76, scoreCy, cx - wingGap, scoreCy);
  leftLine.addColorStop(0, 'rgba(255, 255, 255, 0)');
  leftLine.addColorStop(1, 'rgba(255, 255, 255, 0.26)');
  ctx.strokeStyle = leftLine;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX + 76, scoreCy);
  ctx.lineTo(cx - wingGap, scoreCy);
  ctx.stroke();

  const rightLine = ctx.createLinearGradient(cx + wingGap, scoreCy, cardX + cardW - 76, scoreCy);
  rightLine.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
  rightLine.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.strokeStyle = rightLine;
  ctx.beginPath();
  ctx.moveTo(cx + wingGap, scoreCy);
  ctx.lineTo(cardX + cardW - 76, scoreCy);
  ctx.stroke();
  ctx.restore();

  drawCenteredScore(ctx, cx, scoreCy, homeScoreText, awayScoreText, scoreFontPx, 16);

  if (subInfo) {
    ctx.save();
    ctx.fillStyle = '#FCD34D';
    ctx.font = '700 22px "JetBrains Mono", "Inter", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subInfo, cx, scoreGroupTop + scoreVisualH + subGap + subH / 2 - 4);
    ctx.restore();
  }

  // Center Away block inside lower zone (scoreGroupBottom + pad -> cardY + cardH - pad)
  const lowerZoneTop = scoreGroupBottom + 24;
  const lowerZoneBottom = cardY + cardH - 26;
  const awayBlockTop =
    lowerZoneTop + Math.max(0, (lowerZoneBottom - lowerZoneTop - awayBlockH) / 2);
  const awayCrestCy = awayBlockTop + crestRadius;

  drawBadgeCrestInCard(
    ctx,
    cx,
    awayCrestCy,
    crestRadius,
    match.awayTeam,
    colors.awayPrimary,
    colors.awaySecondary,
    awayImg,
    awayIsChamp
  );

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 31px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  let ay = awayCrestCy + crestRadius + nameGap;
  for (const line of awayLines) {
    ctx.fillText(line, cx, ay);
    ay += lineStep;
  }
  ctx.restore();

  if (awayIsChamp) {
    drawChampionTrophyPill(ctx, cx, ay + pillTopGap, true);
  }

  // 2. Original Translucent Goal Scorers Strip Below Vertical Card (vertically centered rows)
  if (hasGoals) {
    const scorersY = cardY + cardH + scorersGap;
    ctx.save();
    drawRoundedRect(ctx, cardX, scorersY, cardW, scorersCardH, 24);
    ctx.fillStyle = 'rgba(11, 15, 22, 0.74)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx, scorersY + 18);
    ctx.lineTo(cx, scorersY + scorersCardH - 18);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
    ctx.font = '600 22px "Inter", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const rowStep = 38;
    const rowsBlockH = maxGoalRows * rowStep;
    const rowsStartY = scorersY + (scorersCardH - rowsBlockH) / 2;

    homeGoals.forEach((g, idx) => {
      const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
      const rowCy = rowsStartY + rowStep * (idx + 0.5);
      ctx.fillText(wrapTextLines(ctx, label, cardW / 2 - 52, 1)[0], cardX + cardW * 0.25, rowCy);
    });

    awayGoals.forEach((g, idx) => {
      const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
      const rowCy = rowsStartY + rowStep * (idx + 0.5);
      ctx.fillText(wrapTextLines(ctx, label, cardW / 2 - 52, 1)[0], cardX + cardW * 0.75, rowCy);
    });
    ctx.restore();
  }

  // 3. Original Bottom Stadium & Website Footer
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 10;

  if (match.stadium) {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.font = '600 24px "Inter", sans-serif';
    ctx.fillText(match.stadium, cx, height - 166);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 25px "Inter", sans-serif';
  ctx.fillText('www.cegaajansphoto.com', cx, height - 118);
  ctx.restore();
}

function computeSquareCardBox(
  height: number,
  headerBottomY: number,
  match: KtffMatchItem,
  isChampionCard = false
): { cardY: number; cardH: number } {
  const goalEvents = (match.events || []).filter(
    (e) => e.type === 'goal' && (!isChampionCard || !isShootoutEvent(e))
  );
  const homeGoals = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
  const awayGoals = goalEvents.filter((e) => e.side === 'away').slice(0, 4);
  const hasGoals = homeGoals.length > 0 || awayGoals.length > 0;
  const maxGoalRows = Math.max(homeGoals.length, awayGoals.length);

  const footerReserve = 160;
  const cardH = isChampionCard ? 412 : 362;
  const scorersCardH = hasGoals ? 32 + maxGoalRows * 30 : 0;
  const scorersGap = hasGoals ? 20 : 0;

  const stageTop = headerBottomY + 14;
  const stageBottom = height - footerReserve;
  const combinedH = cardH + scorersGap + scorersCardH;
  const cardY = Math.max(stageTop, stageTop + (stageBottom - stageTop - combinedH) * 0.48);
  return { cardY, cardH };
}

function renderSquareHorizontalBody(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  headerBottomY: number,
  match: KtffMatchItem,
  homeImg: HTMLImageElement | null,
  awayImg: HTMLImageElement | null,
  colors: TeamDualColors,
  champ: ChampionshipRenderContext
) {
  const isChampionCard = champ.isChampion;
  const goalEvents = (match.events || []).filter(
    (e) => e.type === 'goal' && (!isChampionCard || !isShootoutEvent(e))
  );
  const homeGoals = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
  const awayGoals = goalEvents.filter((e) => e.side === 'away').slice(0, 4);
  const hasGoals = homeGoals.length > 0 || awayGoals.length > 0;
  const maxGoalRows = Math.max(homeGoals.length, awayGoals.length);

  const subInfo = isChampionCard
    ? buildChampionSubInfo(match, champ.cupMeta)
    : match.penaltyScoreText
      ? `PENALTILAR: ${match.penaltyScoreText}`
      : match.halfTimeScore
        ? `İLK YARI: ${match.halfTimeScore}`
        : '';

  const cardW = 832;
  const cardX = (width - cardW) / 2;
  const { cardY, cardH } = computeSquareCardBox(height, headerBottomY, match, isChampionCard);

  const scorersCardH = hasGoals ? 32 + maxGoalRows * 30 : 0;
  const scorersGap = hasGoals ? 20 : 0;

  // 1. Original Hero Floating Dark Translucent Frosted-Glass Scoreboard Card
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.50)';
  ctx.shadowBlur = 46;
  ctx.shadowOffsetY = 16;

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  const glassGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY + cardH);
  glassGrad.addColorStop(0, 'rgba(13, 18, 28, 0.80)');
  glassGrad.addColorStop(0.5, 'rgba(17, 23, 35, 0.76)');
  glassGrad.addColorStop(1, 'rgba(11, 15, 24, 0.82)');
  ctx.fillStyle = glassGrad;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.save();
  ctx.clip();
  const topSheen = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH * 0.48);
  topSheen.addColorStop(0, 'rgba(255, 255, 255, 0.13)');
  topSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topSheen;
  ctx.fillRect(cardX, cardY, cardW, cardH * 0.48);

  // Original dual-color vertical accent bars on left & right card edges
  const leftBarGrad = ctx.createLinearGradient(0, cardY + 50, 0, cardY + cardH - 50);
  leftBarGrad.addColorStop(0, adjustHexLuminance(colors.homePrimary, +0.18));
  leftBarGrad.addColorStop(1, adjustHexLuminance(colors.homeSecondary, +0.18));
  ctx.fillStyle = leftBarGrad;
  ctx.fillRect(cardX, cardY + 50, 6, cardH - 100);

  const rightBarGrad = ctx.createLinearGradient(0, cardY + 50, 0, cardY + cardH - 50);
  rightBarGrad.addColorStop(0, adjustHexLuminance(colors.awaySecondary, +0.18));
  rightBarGrad.addColorStop(1, adjustHexLuminance(colors.awayPrimary, +0.18));
  ctx.fillStyle = rightBarGrad;
  ctx.fillRect(cardX + cardW - 6, cardY + 50, 6, cardH - 100);
  ctx.restore();

  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.lineWidth = 2;
  ctx.strokeStyle = isChampionCard
    ? 'rgba(242, 201, 76, 0.40)'
    : 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();
  ctx.restore();

  // Left Crest + Name | Center Optically Centered Score | Right Crest + Name
  const sideOffset = 152;
  const leftCx = cardX + sideOffset;
  const rightCx = cardX + cardW - sideOffset;
  const crestRadius = isChampionCard ? 62 : 66;
  const nameGap = isChampionCard ? 16 : 20;
  const nameStep = 30;
  const teamNameFontPx = isChampionCard ? 26 : 27;
  const teamNameMaxW = 240;
  const pillHeight = 38;
  const pillTopGap = 12;

  ctx.save();
  ctx.font = `800 ${teamNameFontPx}px "Plus Jakarta Sans", sans-serif`;
  const homeLines = wrapTextLines(ctx, match.homeTeam, teamNameMaxW, 2);
  const awayLines = wrapTextLines(ctx, match.awayTeam, teamNameMaxW, 2);
  ctx.restore();

  const homeIsChamp = isChampionCard && champ.winnerSide === 'home';
  const awayIsChamp = isChampionCard && champ.winnerSide === 'away';
  const homePillExtra = homeIsChamp ? pillTopGap + pillHeight : 0;
  const awayPillExtra = awayIsChamp ? pillTopGap + pillHeight : 0;
  const maxBlockBottomExtra = Math.max(
    homeLines.length * nameStep + homePillExtra,
    awayLines.length * nameStep + awayPillExtra
  );
  const teamBlockH = crestRadius * 2 + nameGap + maxBlockBottomExtra;
  const topPad = Math.max(28, Math.round((cardH - teamBlockH) / 2));
  const crestCy = cardY + topPad + crestRadius;

  drawBadgeCrestInCard(
    ctx,
    leftCx,
    crestCy,
    crestRadius,
    match.homeTeam,
    colors.homePrimary,
    colors.homeSecondary,
    homeImg,
    homeIsChamp
  );
  drawBadgeCrestInCard(
    ctx,
    rightCx,
    crestCy,
    crestRadius,
    match.awayTeam,
    colors.awayPrimary,
    colors.awaySecondary,
    awayImg,
    awayIsChamp
  );

  // Center score + subInfo strictly centered vertically inside the glass card
  const homeScoreText = `${match.homeScore ?? '-'}`.trim();
  const awayScoreText = `${match.awayScore ?? '-'}`.trim();
  const isWideScore = homeScoreText.length >= 2 || awayScoreText.length >= 2;
  const scoreFontPx = isWideScore ? 88 : 112;
  const scoreVisualH = isWideScore ? 66 : 84;
  const subGap = 24;
  const subH = subInfo ? 20 : 0;
  const scoreGroupH = subInfo ? scoreVisualH + subGap + subH : scoreVisualH;
  const scoreGroupTop = cardY + (cardH - scoreGroupH) / 2;
  const scoreCy = scoreGroupTop + scoreVisualH / 2;

  drawCenteredScore(ctx, width / 2, scoreCy, homeScoreText, awayScoreText, scoreFontPx, 16);

  if (subInfo) {
    ctx.save();
    ctx.fillStyle = '#FCD34D';
    ctx.font = `700 ${isChampionCard ? 16.5 : 19}px "JetBrains Mono", "Inter", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const maxSubW = Math.max(220, cardW - sideOffset * 2 - teamNameMaxW - 24);
    const fittedSub = wrapTextLines(ctx, subInfo, maxSubW, 1)[0];
    ctx.fillText(fittedSub, width / 2, scoreGroupTop + scoreVisualH + subGap + subH / 2 - 2);
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${teamNameFontPx}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  const nameStartY = crestCy + crestRadius + nameGap;

  let hy = nameStartY;
  for (const line of homeLines) {
    ctx.fillText(line, leftCx, hy);
    hy += nameStep;
  }

  let ay = nameStartY;
  for (const line of awayLines) {
    ctx.fillText(line, rightCx, ay);
    ay += nameStep;
  }
  ctx.restore();

  if (homeIsChamp) {
    drawChampionTrophyPill(ctx, leftCx, hy + pillTopGap, false);
  } else if (awayIsChamp) {
    drawChampionTrophyPill(ctx, rightCx, ay + pillTopGap, false);
  }

  // 2. Original Clean Translucent Goal Scorers Strip (vertically centered rows)
  if (hasGoals) {
    const scorersY = cardY + cardH + scorersGap;
    ctx.save();
    drawRoundedRect(ctx, cardX, scorersY, cardW, scorersCardH, 22);
    ctx.fillStyle = 'rgba(11, 15, 22, 0.72)';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(width / 2, scorersY + 14);
    ctx.lineTo(width / 2, scorersY + scorersCardH - 14);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
    ctx.font = '600 20px "Inter", sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';

    const rowStep = 30;
    const rowsBlockH = maxGoalRows * rowStep;
    const rowsStartY = scorersY + (scorersCardH - rowsBlockH) / 2;

    homeGoals.forEach((g, idx) => {
      const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
      const rowCy = rowsStartY + rowStep * (idx + 0.5);
      ctx.fillText(wrapTextLines(ctx, label, cardW / 2 - 56, 1)[0], cardX + cardW * 0.25, rowCy);
    });

    awayGoals.forEach((g, idx) => {
      const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
      const rowCy = rowsStartY + rowStep * (idx + 0.5);
      ctx.fillText(wrapTextLines(ctx, label, cardW / 2 - 56, 1)[0], cardX + cardW * 0.75, rowCy);
    });
    ctx.restore();
  }

  // 3. Original Bottom Stadium & Website Footer
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 10;

  if (match.stadium) {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.font = '600 21px "Inter", sans-serif';
    ctx.fillText(match.stadium, width / 2, height - 130);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 23px "Inter", sans-serif';
  ctx.fillText('www.cegaajansphoto.com', width / 2, height - 92);
  ctx.restore();
}

function renderScoreCardCanvas(
  canvas: HTMLCanvasElement,
  match: KtffMatchItem,
  format: CardAspectFormat,
  homeImg: HTMLImageElement | null,
  awayImg: HTMLImageElement | null,
  brandImg: HTMLImageElement | null,
  colors: TeamDualColors
) {
  const { width, height } = FORMAT_DIMENSIONS[format];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isStory = format === 'story';
  const champ = resolveChampionshipContext(match);
  const headerMetrics = computeHeaderMetrics(
    ctx,
    width,
    isStory,
    brandImg,
    match,
    champ.isChampion
  );

  drawTacticalSmokeBackdrop(ctx, width, height, isStory, colors);

  if (champ.isChampion) {
    const winPrimary = champ.winnerSide === 'away' ? colors.awayPrimary : colors.homePrimary;
    const winSecondary = champ.winnerSide === 'away' ? colors.awaySecondary : colors.homeSecondary;
    drawCelebrationConfetti(ctx, width, height, isStory, winPrimary, winSecondary);
  }

  drawDesign07Header(ctx, width, isStory, headerMetrics, champ.isChampion);

  if (isStory) {
    renderStoryVerticalBody(
      ctx,
      width,
      height,
      headerMetrics.headerBottomY,
      match,
      homeImg,
      awayImg,
      colors,
      champ
    );
  } else {
    renderSquareHorizontalBody(
      ctx,
      width,
      height,
      headerMetrics.headerBottomY,
      match,
      homeImg,
      awayImg,
      colors,
      champ
    );
  }
}

function dataUrlToPngBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',');
  const mimeMatch = header?.match(/:(.*?);/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const binary = atob(base64 || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export const MatchScoreCardModal: React.FC<MatchScoreCardModalProps> = ({
  match,
  onClose,
}) => {
  const [format, setFormat] = useState<CardAspectFormat>('square');
  const [rendering, setRendering] = useState(false);
  const [downloadUrl, setDownloadUrl] = useState<string>('');
  const [loadedAssets, setLoadedAssets] = useState<{
    matchId: string;
    homeImg: HTMLImageElement | null;
    awayImg: HTMLImageElement | null;
    brandImg: HTMLImageElement | null;
    colors: TeamDualColors;
  } | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const exportAssetRef = useRef<{ blob: Blob; blobUrl: string } | null>(null);
  const revokeTimersRef = useRef<number[]>([]);

  useEffect(() => {
    return () => {
      for (const timerId of revokeTimersRef.current) {
        window.clearTimeout(timerId);
      }
      if (exportAssetRef.current?.blobUrl) {
        URL.revokeObjectURL(exportAssetRef.current.blobUrl);
        exportAssetRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!match) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [match, onClose]);

  useEffect(() => {
    if (!match) {
      setLoadedAssets(null);
      exportAssetRef.current = null;
      setDownloadUrl('');
      return;
    }
    let cancelled = false;
    exportAssetRef.current = null;
    setDownloadUrl('');
    setRendering(true);

    const loadAll = async () => {
      const homeUrl = findKtffTeamLogo(match.homeTeam) || match.homeLogo;
      const awayUrl = findKtffTeamLogo(match.awayTeam) || match.awayLogo;
      const [homeImg, awayImg, brandImg] = await Promise.all([
        loadCorsSafeImage(homeUrl),
        loadCorsSafeImage(awayUrl),
        loadCorsSafeImage(BRAND_LOGO_URL),
      ]);
      if (cancelled) return;

      const { homePrimary, homeSecondary, awayPrimary, awaySecondary } = resolveMatchSplitColors(
        match.homeTeam,
        match.awayTeam,
        homeImg,
        awayImg
      );

      setLoadedAssets({
        matchId: match.id,
        homeImg,
        awayImg,
        brandImg,
        colors: {
          homePrimary,
          homeSecondary,
          awayPrimary,
          awaySecondary,
        },
      });
    };

    void loadAll();
    return () => {
      cancelled = true;
    };
  }, [match]);

  const activeColors: TeamDualColors = loadedAssets?.colors || {
    homePrimary: '#124E32',
    homeSecondary: '#0E3323',
    awayPrimary: '#C5830B',
    awaySecondary: '#1E293B',
  };

  const drawPreview = useCallback(() => {
    if (!match || !canvasRef.current || !loadedAssets) return;
    let cancelled = false;
    const canvas = canvasRef.current;

    renderScoreCardCanvas(
      canvas,
      match,
      format,
      loadedAssets.homeImg,
      loadedAssets.awayImg,
      loadedAssets.brandImg,
      loadedAssets.colors
    );

    const publishBlob = (blob: Blob | null) => {
      if (cancelled || !blob) {
        setRendering(false);
        return;
      }
      const nextUrl = URL.createObjectURL(blob);
      const prevUrl = exportAssetRef.current?.blobUrl;
      exportAssetRef.current = { blob, blobUrl: nextUrl };
      setDownloadUrl(nextUrl);
      setRendering(false);

      if (prevUrl && prevUrl !== nextUrl) {
        const timerId = window.setTimeout(() => {
          URL.revokeObjectURL(prevUrl);
        }, 15_000);
        revokeTimersRef.current.push(timerId);
      }
    };

    try {
      canvas.toBlob((blob) => {
        if (blob) {
          publishBlob(blob);
        } else {
          try {
            publishBlob(dataUrlToPngBlob(canvas.toDataURL('image/png')));
          } catch {
            setRendering(false);
          }
        }
      }, 'image/png');
    } catch {
      // SecurityError fallback if any remote club crest lacked CORS headers
      renderScoreCardCanvas(canvas, match, format, null, null, null, activeColors);
      try {
        canvas.toBlob((blob) => {
          publishBlob(blob);
        }, 'image/png');
      } catch {
        setRendering(false);
      }
    }

    return () => {
      cancelled = true;
    };
  }, [match, format, loadedAssets, activeColors]);

  useEffect(() => {
    const cleanup = drawPreview();
    return () => {
      if (typeof cleanup === 'function') cleanup();
    };
  }, [drawPreview]);

  if (!match) return null;

  const champCtx = resolveChampionshipContext(match);
  const isChampionCard = champCtx.isChampion;
  const downloadFileName = isChampionCard
    ? 'cegaajans-sampiyon-skor-karti.png'
    : 'cegaajansphotoskor.png';

  const ensureExportAssetSync = (): { blob: Blob; blobUrl: string } | null => {
    if (exportAssetRef.current) return exportAssetRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return null;
    let dataUrl = '';
    try {
      dataUrl = canvas.toDataURL('image/png');
    } catch {
      renderScoreCardCanvas(canvas, match, format, null, null, null, activeColors);
      dataUrl = canvas.toDataURL('image/png');
    }
    const blob = dataUrlToPngBlob(dataUrl);
    const blobUrl = URL.createObjectURL(blob);
    const asset = { blob, blobUrl };
    exportAssetRef.current = asset;
    setDownloadUrl(blobUrl);
    return asset;
  };

  const handleDownloadAnchorClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    const asset = ensureExportAssetSync();
    if (!asset) {
      e.preventDefault();
      return;
    }

    // Ensure the clicked <a> element carries the exact up-to-date Blob URL
    if (e.currentTarget.getAttribute('href') !== asset.blobUrl) {
      e.currentTarget.href = asset.blobUrl;
    }

    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const isIOS =
      /iPad|iPhone|iPod/.test(ua) ||
      (typeof navigator !== 'undefined' &&
        navigator.platform === 'MacIntel' &&
        navigator.maxTouchPoints > 1);
    const isStandalone = Boolean(window.matchMedia?.('(display-mode: standalone)')?.matches);
    const isInAppWebView = /FBAN|FBAV|Instagram|WhatsApp|Line\/|Twitter|; wv\)/i.test(ua);
    const isNonSafariIosBrowser = isIOS && /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
    const isIosIframe = isIOS && window.self !== window.top;

    // On normal iOS Safari, Android Chrome, Samsung Internet, and Desktop,
    // let the native <a href={blobUrl} download="..."> download run directly!
    // Only intercept via Web Share API in iOS third-party browsers, standalone PWAs, or WebViews where <a download> is ignored by the OS.
    const needsNativeShareBridge =
      isInAppWebView || isNonSafariIosBrowser || (isIOS && (isStandalone || isIosIframe));

    if (
      needsNativeShareBridge &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof File !== 'undefined'
    ) {
      const shareFile = new File([asset.blob], downloadFileName, {
        type: 'image/png',
      });
      const canShareFile =
        typeof navigator.canShare !== 'function' || navigator.canShare({ files: [shareFile] });

      if (canShareFile) {
        e.preventDefault();
        navigator
          .share({
            files: [shareFile],
            title: downloadFileName,
          })
          .catch(() => {
            // Fallback to direct anchor download if share was rejected
            const fallback = document.createElement('a');
            fallback.href = asset.blobUrl;
            fallback.download = downloadFileName;
            fallback.rel = 'noopener';
            document.body.appendChild(fallback);
            fallback.click();
            window.setTimeout(() => fallback.remove(), 1200);
          });
      }
    }
  };

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isChampionCard ? 'Şampiyonluk Skor Kartı Oluşturucu' : 'Sosyal Medya Skor Kartı Oluşturucu'}
      onClick={onClose}
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-3 sm:p-5 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] overflow-hidden my-auto"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 bg-[var(--bg-category-bar)] border-b border-[var(--border-subtle)]">
          <div className="flex items-center gap-2 min-w-0">
            {isChampionCard ? (
              <Trophy className="w-4 h-4 text-amber-400 shrink-0" />
            ) : (
              <ImageIcon className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            )}
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--text-main)] truncate">
                {isChampionCard ? 'Şampiyonluk Skor Kartı' : 'Skor Kartı Oluşturucu'}
              </p>
              <p className="text-[12px] text-[var(--text-muted)] truncate">
                {isChampionCard
                  ? `Şampiyon: ${champCtx.winnerTeamName}`
                  : `${match.homeTeam} - ${match.awayTeam}`}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Kapat"
            className="w-8 h-8 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Selector */}
        <div className="px-4 sm:px-5 pt-4">
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            {(['square', 'story'] as const).map((fmt) => {
              const active = format === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => {
                    if (fmt !== format) {
                      exportAssetRef.current = null;
                      setRendering(true);
                      setFormat(fmt);
                    }
                  }}
                  className={`px-[14px] py-[7px] rounded-xl border text-xs font-bold cursor-pointer transition-colors duration-150 ${
                    active
                      ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent-text)]'
                      : 'border-[var(--border-subtle)] bg-transparent text-[var(--text-main)] hover:border-[var(--accent)]'
                  }`}
                >
                  {FORMAT_DIMENSIONS[fmt].label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Canvas Preview */}
        <div className="p-4 sm:p-5 flex items-center justify-center">
          <div className="relative rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-page)] p-2 flex items-center justify-center max-h-[57dvh]">
            <canvas
              ref={canvasRef}
              className={`block rounded-lg max-w-full object-contain ${
                format === 'story' ? 'max-h-[53dvh] w-auto' : 'max-h-[51dvh] w-auto'
              }`}
            />
            {rendering && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/30 rounded-[12px] text-xs font-semibold text-white">
                Hazırlanıyor...
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 sm:px-5 py-3.5 bg-[var(--bg-category-bar)] border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
          <span className="text-[11px] text-[var(--text-muted)]">
            Bu görsel www.cegaajansphoto.com lisanslı görselidir.
          </span>
          <div className="flex items-center gap-2 shrink-0 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-main)] cursor-pointer"
            >
              Kapat
            </button>
            <a
              href={downloadUrl || '#'}
              download={downloadFileName}
              rel="noopener"
              onClick={handleDownloadAnchorClick}
              aria-disabled={rendering}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover cursor-pointer ${
                rendering ? 'pointer-events-none opacity-60' : ''
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isChampionCard ? 'Şampiyon Kartını İndir' : 'Skor Kartı İndir'}</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
