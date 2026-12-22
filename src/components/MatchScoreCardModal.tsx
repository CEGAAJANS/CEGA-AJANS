import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Image as ImageIcon, X } from 'lucide-react';
import type { KtffMatchItem } from '../types';
import { findKtffTeamLogo } from '../data/ktffStaticData';
import {
  adjustHexLuminance,
  mixHexColors,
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

const BRAND_LOGO_URL = '/assets/aistudio/LOGO_ORJ_G_LGEL__4e3e3a94.png';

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

/**
 * Strips any contiguous outer white canvas around a club crest via edge flood-fill
 * while preserving 100% of the club's true original colors and internal white stars/stripes.
 */
function buildOriginalWingCrestCanvas(crestImg: HTMLImageElement | null): HTMLCanvasElement | null {
  if (!crestImg || typeof document === 'undefined') return null;
  try {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;

    const pad = 6;
    const innerMax = size - pad * 2;
    const imgW = crestImg.naturalWidth || crestImg.width || innerMax;
    const imgH = crestImg.naturalHeight || crestImg.height || innerMax;
    const scale = Math.min(innerMax / imgW, innerMax / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    ctx.drawImage(crestImg, (size - drawW) / 2, (size - drawH) / 2, drawW, drawH);

    // Check if the original image has opaque white corners (e.g. square white box)
    // rather than an already-transparent PNG background.
    const imgData = ctx.getImageData(0, 0, size, size);
    const data = imgData.data;

    const checkOpaqueWhite = (x: number, y: number): boolean => {
      const p = (y * size + x) * 4;
      const a = data[p + 3];
      if (a < 200) return false;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      return Math.min(r, g, b) > 225 && Math.max(r, g, b) - Math.min(r, g, b) < 28;
    };

    const inset = pad + 2;
    const hasWhiteBoxBg =
      checkOpaqueWhite(inset, inset) ||
      checkOpaqueWhite(size - 1 - inset, inset) ||
      checkOpaqueWhite(inset, size - 1 - inset) ||
      checkOpaqueWhite(size - 1 - inset, size - 1 - inset);

    if (!hasWhiteBoxBg) {
      return canvas;
    }

    const total = size * size;
    const visited = new Uint8Array(total);
    const queue = new Int32Array(total);
    let head = 0;
    let tail = 0;

    const isOuterBgPixel = (idx: number): boolean => {
      const p = idx * 4;
      const a = data[p + 3];
      if (a < 24) return true;
      const r = data[p];
      const g = data[p + 1];
      const b = data[p + 2];
      const max = Math.max(r, g, b);
      const min = Math.min(r, g, b);
      return min > 228 && max - min < 26;
    };

    const enqueue = (idx: number) => {
      if (idx < 0 || idx >= total || visited[idx]) return;
      if (!isOuterBgPixel(idx)) return;
      visited[idx] = 1;
      queue[tail++] = idx;
    };

    for (let x = 0; x < size; x += 1) {
      enqueue(x);
      enqueue((size - 1) * size + x);
    }
    for (let y = 1; y < size - 1; y += 1) {
      enqueue(y * size);
      enqueue(y * size + (size - 1));
    }

    while (head < tail) {
      const curr = queue[head++];
      data[curr * 4 + 3] = 0;
      const cx = curr % size;
      const cy = (curr - cx) / size;
      if (cx > 0) enqueue(curr - 1);
      if (cx + 1 < size) enqueue(curr + 1);
      if (cy > 0) enqueue(curr - size);
      if (cy + 1 < size) enqueue(curr + size);
    }

    ctx.putImageData(imgData, 0, 0);
    return canvas;
  } catch {
    return null;
  }
}

function drawDiagonalWatermarkTextFallback(
  ctx: CanvasRenderingContext2D,
  teamName: string,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();
  ctx.globalAlpha = 0.18;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.30)';
  ctx.shadowBlur = 12;
  ctx.strokeStyle = '#F8FAFC';
  ctx.fillStyle = '#F8FAFC';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(cx, cy, radius * 0.86, 0, Math.PI * 2);
  ctx.stroke();
  ctx.font = `900 ${Math.round(radius * 0.65)}px "Plus Jakarta Sans", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(getTeamInitials(teamName), cx, cy + 6);
  ctx.restore();
}

/**
 * Draws a wide, soft shaded blend band centered right on the dividing seam line
 * so the two clubs' dual-color halves transition smoothly with depth instead of clashing.
 */
function drawFeatheredSeamBlend(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  bandWidth: number
) {
  const mx = (x1 + x2) / 2;
  const my = (y1 + y2) / 2;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  // Unit perpendicular normal to seam line
  const nx = -dy / len;
  const ny = dx / len;
  const half = bandWidth / 2;

  ctx.save();
  const seamShadowGrad = ctx.createLinearGradient(
    mx - nx * half,
    my - ny * half,
    mx + nx * half,
    my + ny * half
  );
  seamShadowGrad.addColorStop(0, 'rgba(6, 9, 15, 0)');
  seamShadowGrad.addColorStop(0.28, 'rgba(6, 9, 15, 0.24)');
  seamShadowGrad.addColorStop(0.5, 'rgba(6, 9, 15, 0.56)');
  seamShadowGrad.addColorStop(0.72, 'rgba(6, 9, 15, 0.24)');
  seamShadowGrad.addColorStop(1, 'rgba(6, 9, 15, 0)');

  ctx.strokeStyle = seamShadowGrad;
  ctx.lineWidth = bandWidth;
  ctx.lineCap = 'butt';
  ctx.beginPath();
  ctx.moveTo(x1 - (dx / len) * 240, y1 - (dy / len) * 240);
  ctx.lineTo(x2 + (dx / len) * 240, y2 + (dy / len) * 240);
  ctx.stroke();

  // Whisper-thin center glint
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.restore();
}

/**
 * Tiles the club's real original full-color crest in a staggered, gently angled
 * editorial sports pattern across that club's dual-color background half.
 */
function drawRepeatedCrestMosaic(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isStory: boolean,
  wingCrest: HTMLCanvasElement | null,
  teamName: string
) {
  const logoSize = isStory ? 112 : 104;
  const stepX = isStory ? 236 : 218;
  const stepY = isStory ? 210 : 196;
  const half = logoSize / 2;
  const margin = 360;

  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-10 * Math.PI) / 180);
  ctx.translate(-width / 2, -height / 2);

  if (wingCrest) {
    ctx.globalAlpha = 0.17;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.14)';
    ctx.shadowBlur = 8;
  } else {
    ctx.globalAlpha = 0.10;
    ctx.strokeStyle = '#FFFFFF';
    ctx.fillStyle = '#FFFFFF';
    ctx.lineWidth = 3.5;
    ctx.font = `900 ${Math.round(logoSize * 0.36)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
  }

  let row = 0;
  for (let y = -margin; y <= height + margin; y += stepY) {
    const rowOffset = row % 2 === 1 ? stepX * 0.5 : 0;
    for (let x = -margin + rowOffset; x <= width + margin; x += stepX) {
      if (wingCrest) {
        ctx.drawImage(wingCrest, x - half, y - half, logoSize, logoSize);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, logoSize * 0.42, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillText(getTeamInitials(teamName), x, y + 2);
      }
    }
    row += 1;
  }

  ctx.restore();
}

function drawDesign07Backdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isStory: boolean,
  colors: TeamDualColors,
  homeImg: HTMLImageElement | null,
  awayImg: HTMLImageElement | null,
  homeTeam: string,
  awayTeam: string
) {
  const { homePrimary, homeSecondary, awayPrimary, awaySecondary } = colors;
  const homeMid = mixHexColors(homePrimary, homeSecondary, 0.48);
  const awayMid = mixHexColors(awayPrimary, awaySecondary, 0.48);

  // Seam coordinates:
  // Story (1080x1920): gentle slanted horizontal split matching vertical Home-top / Away-bottom layout
  // Square (1080x1080): diagonal split matching horizontal Home-left / Away-right layout
  const sX1 = isStory ? 0 : width * 0.72;
  const sY1 = isStory ? height * 0.555 : 0;
  const sX2 = isStory ? width : width * 0.28;
  const sY2 = isStory ? height * 0.445 : height;

  // 1. Home Half (Dual-Color Shaded Gradient + Repeated Original Home Crests)
  ctx.save();
  ctx.beginPath();
  if (isStory) {
    ctx.moveTo(0, 0);
    ctx.lineTo(width, 0);
    ctx.lineTo(sX2, sY2);
    ctx.lineTo(sX1, sY1);
  } else {
    ctx.moveTo(0, 0);
    ctx.lineTo(sX1, sY1);
    ctx.lineTo(sX2, sY2);
    ctx.lineTo(0, height);
  }
  ctx.closePath();
  ctx.clip();

  const homeGrad = isStory
    ? ctx.createLinearGradient(width * 0.14, 0, width * 0.86, height * 0.56)
    : ctx.createLinearGradient(0, 0, width * 0.64, height * 0.86);
  homeGrad.addColorStop(0, homePrimary);
  homeGrad.addColorStop(0.52, homeMid);
  homeGrad.addColorStop(1, homeSecondary);
  ctx.fillStyle = homeGrad;
  ctx.fillRect(0, 0, width, height);

  const homeSpot = ctx.createRadialGradient(
    width * 0.24,
    isStory ? height * 0.21 : height * 0.25,
    24,
    width * 0.24,
    isStory ? height * 0.21 : height * 0.25,
    width * 0.72
  );
  homeSpot.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
  homeSpot.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = homeSpot;
  ctx.fillRect(0, 0, width, height);

  const homeWingCrest = buildOriginalWingCrestCanvas(homeImg);
  drawRepeatedCrestMosaic(ctx, width, height, isStory, homeWingCrest, homeTeam);
  ctx.restore();

  // 2. Away Half (Dual-Color Shaded Gradient + Repeated Original Away Crests)
  ctx.save();
  ctx.beginPath();
  if (isStory) {
    ctx.moveTo(sX1, sY1);
    ctx.lineTo(sX2, sY2);
    ctx.lineTo(width, height);
    ctx.lineTo(0, height);
  } else {
    ctx.moveTo(sX1, sY1);
    ctx.lineTo(width, 0);
    ctx.lineTo(width, height);
    ctx.lineTo(sX2, sY2);
  }
  ctx.closePath();
  ctx.clip();

  const awayGrad = isStory
    ? ctx.createLinearGradient(width * 0.14, height * 0.45, width * 0.88, height)
    : ctx.createLinearGradient(width * 0.34, height * 0.14, width, height);
  awayGrad.addColorStop(0, awaySecondary);
  awayGrad.addColorStop(0.48, awayMid);
  awayGrad.addColorStop(1, awayPrimary);
  ctx.fillStyle = awayGrad;
  ctx.fillRect(0, 0, width, height);

  const awaySpot = ctx.createRadialGradient(
    width * 0.76,
    isStory ? height * 0.77 : height * 0.75,
    24,
    width * 0.76,
    isStory ? height * 0.77 : height * 0.75,
    width * 0.72
  );
  awaySpot.addColorStop(0, 'rgba(255, 255, 255, 0.11)');
  awaySpot.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = awaySpot;
  ctx.fillRect(0, 0, width, height);

  const awayWingCrest = buildOriginalWingCrestCanvas(awayImg);
  drawRepeatedCrestMosaic(ctx, width, height, isStory, awayWingCrest, awayTeam);
  ctx.restore();

  // 3. Soft Shaded Seam Transition Between Home & Away Dual-Color Regions
  drawFeatheredSeamBlend(ctx, sX1, sY1, sX2, sY2, isStory ? 240 : 190);

  // 4. Smooth Top & Bottom Vignette Scrims for Header & Footer Legibility
  ctx.save();
  const topScrimH = isStory ? 400 : 270;
  const topScrim = ctx.createLinearGradient(0, 0, 0, topScrimH);
  topScrim.addColorStop(0, 'rgba(8, 12, 18, 0.48)');
  topScrim.addColorStop(0.55, 'rgba(8, 12, 18, 0.20)');
  topScrim.addColorStop(1, 'rgba(8, 12, 18, 0)');
  ctx.fillStyle = topScrim;
  ctx.fillRect(0, 0, width, topScrimH);

  const botScrimStart = height - (isStory ? 270 : 195);
  const botScrim = ctx.createLinearGradient(0, botScrimStart, 0, height);
  botScrim.addColorStop(0, 'rgba(8, 12, 18, 0)');
  botScrim.addColorStop(0.5, 'rgba(8, 12, 18, 0.22)');
  botScrim.addColorStop(1, 'rgba(8, 12, 18, 0.52)');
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
  match: KtffMatchItem
): HeaderLayoutMetrics {
  const topY = isStory ? 62 : 40;
  const processedBrand = buildProcessedBrandCanvas(brandImg);

  let brandDrawW = 0;
  let brandDrawH = 0;
  let textStartY = topY;

  if (processedBrand) {
    const maxW = isStory ? 470 : 390;
    const maxH = isStory ? 148 : 118;
    const scale = Math.min(maxW / processedBrand.width, maxH / processedBrand.height);
    brandDrawW = processedBrand.width * scale;
    brandDrawH = processedBrand.height * scale;
    textStartY = topY + brandDrawH + (isStory ? 26 : 16);
  } else {
    textStartY = topY + (isStory ? 60 : 50);
  }

  const leagueTitle = (match.leagueName || 'CEGAAJANS').toLocaleUpperCase('tr-TR');
  const dateText = match.dateLabel || match.shortDate || '';
  const metaSubtitle = dateText ? `MAÇ SONUCU  ·  ${dateText}` : 'MAÇ SONUCU';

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
  metrics: HeaderLayoutMetrics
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
  logoImg: HTMLImageElement | null
) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.48)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 6;

  ctx.beginPath();
  ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFFFF';
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;
  ctx.lineWidth = 5;
  const ringGrad = ctx.createLinearGradient(
    cx - radius,
    cy - radius,
    cx + radius,
    cy + radius
  );
  ringGrad.addColorStop(0, adjustHexLuminance(primaryColor, +0.18));
  ringGrad.addColorStop(1, adjustHexLuminance(secondaryColor, +0.18));
  ctx.strokeStyle = ringGrad;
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
}

function computeStoryCardBox(
  height: number,
  headerBottomY: number,
  match: KtffMatchItem
): { cardY: number; cardH: number } {
  const goalEvents = (match.events || []).filter((e) => e.type === 'goal');
  const homeGoals = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
  const awayGoals = goalEvents.filter((e) => e.side === 'away').slice(0, 4);
  const hasGoals = homeGoals.length > 0 || awayGoals.length > 0;
  const maxGoalRows = Math.max(homeGoals.length, awayGoals.length);

  const footerReserve = 158;
  const stageTop = headerBottomY + 26;
  const stageBottom = height - footerReserve;
  const availableH = stageBottom - stageTop;

  const scorersCardH = hasGoals ? 44 + maxGoalRows * 38 : 0;
  const scorersGap = hasGoals ? 28 : 0;

  const maxCardH = availableH - scorersCardH - scorersGap;
  const cardH = Math.min(890, Math.max(760, maxCardH));
  const combinedH = cardH + scorersGap + scorersCardH;
  const cardY = Math.max(stageTop, stageTop + (availableH - combinedH) * 0.45);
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
  colors: TeamDualColors
) {
  const goalEvents = (match.events || []).filter((e) => e.type === 'goal');
  const homeGoals = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
  const awayGoals = goalEvents.filter((e) => e.side === 'away').slice(0, 4);
  const hasGoals = homeGoals.length > 0 || awayGoals.length > 0;
  const maxGoalRows = Math.max(homeGoals.length, awayGoals.length);

  const subInfo = match.penaltyScoreText
    ? `PENALTILAR: ${match.penaltyScoreText}`
    : match.halfTimeScore
      ? `İLK YARI: ${match.halfTimeScore}`
      : '';

  const scorersCardH = hasGoals ? 44 + maxGoalRows * 38 : 0;
  const scorersGap = hasGoals ? 28 : 0;

  const cardW = 810;
  const cardX = (width - cardW) / 2;
  const { cardY, cardH } = computeStoryCardBox(height, headerBottomY, match);

  // 1. Tall Vertical Translucent Frosted Dark-Glass Card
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
  // Subtle top glass sheen
  const topSheen = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH * 0.3);
  topSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  topSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topSheen;
  ctx.fillRect(cardX, cardY, cardW, cardH * 0.3);

  // Dual-color top bar accent for Home & bottom bar accent for Away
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
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.20)';
  ctx.stroke();
  ctx.restore();

  // Vertical Layout Centers inside card (dynamically balanced top / middle / bottom spacing)
  const cx = width / 2;
  const crestRadius = 84;
  const crestDia = crestRadius * 2;
  const nameGap = 20;
  const lineStep = 36;

  ctx.save();
  ctx.font = '800 31px "Plus Jakarta Sans", sans-serif';
  const homeLines = wrapTextLines(ctx, match.homeTeam, cardW - 120, 2);
  const awayLines = wrapTextLines(ctx, match.awayTeam, cardW - 120, 2);
  ctx.restore();

  const homeTextH = homeLines.length * lineStep;
  const awayTextH = awayLines.length * lineStep;
  const homeBlockH = crestDia + nameGap + homeTextH;
  const awayBlockH = crestDia + nameGap + awayTextH;

  const homeScoreText = `${match.homeScore ?? '-'}`.trim();
  const awayScoreText = `${match.awayScore ?? '-'}`.trim();
  const scoreDisplay = `${homeScoreText} : ${awayScoreText}`;
  const isWideScore = homeScoreText.length >= 2 || awayScoreText.length >= 2;
  const scoreFontPx = isWideScore ? 102 : 122;
  const scoreVisualH = isWideScore ? 88 : 104;
  const scoreBlockH = subInfo ? scoreVisualH + 46 : scoreVisualH;

  const totalSlack = Math.max(88, cardH - homeBlockH - awayBlockH - scoreBlockH);
  const outerPad = Math.round(totalSlack * 0.27);
  const innerGap = Math.max(22, Math.round((totalSlack - outerPad * 2) / 2));

  // Top: Home Crest + Name
  const homeCrestCy = cardY + outerPad + crestRadius;
  drawBadgeCrestInCard(
    ctx,
    cx,
    homeCrestCy,
    crestRadius,
    match.homeTeam,
    colors.homePrimary,
    colors.homeSecondary,
    homeImg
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

  // Center: Horizontal Divider Wings + Crisp Score + SubInfo
  const homeBlockBottom = cardY + outerPad + homeBlockH;
  const scoreCy = homeBlockBottom + innerGap + scoreVisualH / 2;

  // Subtle fading horizontal lines flanking the score
  ctx.save();
  const leftLine = ctx.createLinearGradient(cardX + 76, scoreCy, cx - 145, scoreCy);
  leftLine.addColorStop(0, 'rgba(255, 255, 255, 0)');
  leftLine.addColorStop(1, 'rgba(255, 255, 255, 0.24)');
  ctx.strokeStyle = leftLine;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX + 76, scoreCy);
  ctx.lineTo(cx - 145, scoreCy);
  ctx.stroke();

  const rightLine = ctx.createLinearGradient(cx + 145, scoreCy, cardX + cardW - 76, scoreCy);
  rightLine.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
  rightLine.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.strokeStyle = rightLine;
  ctx.beginPath();
  ctx.moveTo(cx + 145, scoreCy);
  ctx.lineTo(cardX + cardW - 76, scoreCy);
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${scoreFontPx}px "Plus Jakarta Sans", "JetBrains Mono", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.4)';
  ctx.shadowBlur = 16;
  ctx.fillText(scoreDisplay, cx, scoreCy);
  ctx.restore();

  if (subInfo) {
    ctx.save();
    ctx.fillStyle = '#FCD34D';
    ctx.font = '700 22px "JetBrains Mono", "Inter", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subInfo, cx, scoreCy + scoreVisualH / 2 + 28);
    ctx.restore();
  }

  // Bottom: Away Crest + Name (symmetric bottom padding)
  const awayCrestCy = cardY + cardH - outerPad - awayTextH - nameGap - crestRadius;
  drawBadgeCrestInCard(
    ctx,
    cx,
    awayCrestCy,
    crestRadius,
    match.awayTeam,
    colors.awayPrimary,
    colors.awaySecondary,
    awayImg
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

  // 2. Translucent Goal Scorers Strip Below Vertical Card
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
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';

    const rowStep = 38;
    let gy = scorersY + 22;
    for (const g of homeGoals) {
      const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
      ctx.fillText(wrapTextLines(ctx, label, cardW / 2 - 52, 1)[0], cardX + cardW * 0.25, gy);
      gy += rowStep;
    }

    gy = scorersY + 22;
    for (const g of awayGoals) {
      const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
      ctx.fillText(wrapTextLines(ctx, label, cardW / 2 - 52, 1)[0], cardX + cardW * 0.75, gy);
      gy += rowStep;
    }
    ctx.restore();
  }

  // 3. Bottom Stadium & Website Footer
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 10;

  if (match.stadium) {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.font = '600 24px "Inter", sans-serif';
    ctx.fillText(match.stadium, cx, height - 102);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 25px "Inter", sans-serif';
  ctx.fillText('www.cegaajansphoto.com', cx, height - 56);
  ctx.restore();
}

function computeSquareCardBox(
  height: number,
  headerBottomY: number,
  match: KtffMatchItem
): { cardY: number; cardH: number } {
  const goalEvents = (match.events || []).filter((e) => e.type === 'goal');
  const homeGoals = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
  const awayGoals = goalEvents.filter((e) => e.side === 'away').slice(0, 4);
  const hasGoals = homeGoals.length > 0 || awayGoals.length > 0;
  const maxGoalRows = Math.max(homeGoals.length, awayGoals.length);

  const footerReserve = 128;
  const cardH = 374;
  const scorersCardH = hasGoals ? 34 + maxGoalRows * 31 : 0;
  const scorersGap = hasGoals ? 22 : 0;

  const stageTop = headerBottomY + 18;
  const stageBottom = height - footerReserve;
  const combinedH = cardH + scorersGap + scorersCardH;
  const cardY = Math.max(stageTop, stageTop + (stageBottom - stageTop - combinedH) * 0.46);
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
  colors: TeamDualColors
) {
  const goalEvents = (match.events || []).filter((e) => e.type === 'goal');
  const homeGoals = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
  const awayGoals = goalEvents.filter((e) => e.side === 'away').slice(0, 4);
  const hasGoals = homeGoals.length > 0 || awayGoals.length > 0;
  const maxGoalRows = Math.max(homeGoals.length, awayGoals.length);

  const subInfo = match.penaltyScoreText
    ? `PENALTILAR: ${match.penaltyScoreText}`
    : match.halfTimeScore
      ? `İLK YARI: ${match.halfTimeScore}`
      : '';

  const cardW = 832;
  const cardX = (width - cardW) / 2;
  const { cardY, cardH } = computeSquareCardBox(height, headerBottomY, match);

  const scorersCardH = hasGoals ? 34 + maxGoalRows * 31 : 0;
  const scorersGap = hasGoals ? 22 : 0;

  // 1. Hero Floating Dark Translucent Frosted-Glass Scoreboard Card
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
  const topSheen = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH * 0.45);
  topSheen.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  topSheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = topSheen;
  ctx.fillRect(cardX, cardY, cardW, cardH * 0.45);

  // Dual-color vertical accent bars on left & right card edges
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
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.stroke();
  ctx.restore();

  // Left Crest + Name | Center Big Score | Right Crest + Name (vertically centered inside card)
  const sideOffset = 158;
  const leftCx = cardX + sideOffset;
  const rightCx = cardX + cardW - sideOffset;
  const crestRadius = 66;
  const nameGap = 22;
  const nameStep = 31;
  const teamNameMaxW = 244;

  ctx.save();
  ctx.font = '800 27px "Plus Jakarta Sans", sans-serif';
  const homeLines = wrapTextLines(ctx, match.homeTeam, teamNameMaxW, 2);
  const awayLines = wrapTextLines(ctx, match.awayTeam, teamNameMaxW, 2);
  ctx.restore();

  const maxNameLines = Math.max(homeLines.length, awayLines.length);
  const teamBlockH = crestRadius * 2 + nameGap + maxNameLines * nameStep;
  const topPad = Math.max(36, Math.round((cardH - teamBlockH) / 2));
  const crestCy = cardY + topPad + crestRadius;

  drawBadgeCrestInCard(
    ctx,
    leftCx,
    crestCy,
    crestRadius,
    match.homeTeam,
    colors.homePrimary,
    colors.homeSecondary,
    homeImg
  );
  drawBadgeCrestInCard(
    ctx,
    rightCx,
    crestCy,
    crestRadius,
    match.awayTeam,
    colors.awayPrimary,
    colors.awaySecondary,
    awayImg
  );

  const homeScoreText = `${match.homeScore ?? '-'}`.trim();
  const awayScoreText = `${match.awayScore ?? '-'}`.trim();
  const scoreDisplay = `${homeScoreText} : ${awayScoreText}`;
  const isWideScore = homeScoreText.length >= 2 || awayScoreText.length >= 2;
  const scoreFontPx = isWideScore ? 88 : 114;
  const scoreCy = cardY + cardH * 0.5 - (subInfo ? 18 : 0);

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${scoreFontPx}px "Plus Jakarta Sans", "JetBrains Mono", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 16;
  ctx.fillText(scoreDisplay, width / 2, scoreCy);
  ctx.restore();

  if (subInfo) {
    ctx.save();
    ctx.fillStyle = '#FCD34D';
    ctx.font = '700 19px "JetBrains Mono", "Inter", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subInfo, width / 2, scoreCy + 72);
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 27px "Plus Jakarta Sans", sans-serif';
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

  // 2. Clean Translucent Goal Scorers Strip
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
    ctx.moveTo(width / 2, scorersY + 18);
    ctx.lineTo(width / 2, scorersY + scorersCardH - 18);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = 'rgba(241, 245, 249, 0.94)';
    ctx.font = '600 20px "Inter", sans-serif';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'center';

    const rowStep = 31;
    let gy = scorersY + 17;
    for (const g of homeGoals) {
      const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
      ctx.fillText(wrapTextLines(ctx, label, cardW / 2 - 56, 1)[0], cardX + cardW * 0.25, gy);
      gy += rowStep;
    }

    gy = scorersY + 17;
    for (const g of awayGoals) {
      const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
      ctx.fillText(wrapTextLines(ctx, label, cardW / 2 - 56, 1)[0], cardX + cardW * 0.75, gy);
      gy += rowStep;
    }
    ctx.restore();
  }

  // 3. Bottom Stadium & Website Footer
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
  ctx.shadowBlur = 10;

  if (match.stadium) {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.88)';
    ctx.font = '600 21px "Inter", sans-serif';
    ctx.fillText(match.stadium, width / 2, height - 92);
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '700 23px "Inter", sans-serif';
  ctx.fillText('www.cegaajansphoto.com', width / 2, height - 52);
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
  const headerMetrics = computeHeaderMetrics(ctx, width, isStory, brandImg, match);

  drawDesign07Backdrop(
    ctx,
    width,
    height,
    isStory,
    colors,
    homeImg,
    awayImg,
    match.homeTeam,
    match.awayTeam
  );

  drawDesign07Header(ctx, width, isStory, headerMetrics);

  if (isStory) {
    renderStoryVerticalBody(
      ctx,
      width,
      height,
      headerMetrics.headerBottomY,
      match,
      homeImg,
      awayImg,
      colors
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
      colors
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
    // let the native <a href={blobUrl} download="cegaajansphotoskor.png"> download run directly!
    // Only intercept via Web Share API in iOS third-party browsers, standalone PWAs, or WebViews where <a download> is ignored by the OS.
    const needsNativeShareBridge =
      isInAppWebView || isNonSafariIosBrowser || (isIOS && (isStandalone || isIosIframe));

    if (
      needsNativeShareBridge &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof File !== 'undefined'
    ) {
      const shareFile = new File([asset.blob], 'cegaajansphotoskor.png', {
        type: 'image/png',
      });
      const canShareFile =
        typeof navigator.canShare !== 'function' || navigator.canShare({ files: [shareFile] });

      if (canShareFile) {
        e.preventDefault();
        navigator
          .share({
            files: [shareFile],
            title: 'cegaajansphotoskor.png',
          })
          .catch(() => {
            // Fallback to direct anchor download if share was rejected
            const fallback = document.createElement('a');
            fallback.href = asset.blobUrl;
            fallback.download = 'cegaajansphotoskor.png';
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
      aria-label="Sosyal Medya Skor Kartı Oluşturucu"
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
            <ImageIcon className="w-4 h-4 text-[var(--accent-text)] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-[var(--text-main)] truncate">
                Skor Kartı Oluşturucu
              </p>
              <p className="text-[12px] text-[var(--text-muted)] truncate">
                {match.homeTeam} - {match.awayTeam}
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
              download="cegaajansphotoskor.png"
              rel="noopener"
              onClick={handleDownloadAnchorClick}
              aria-disabled={rendering}
              className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover cursor-pointer ${
                rendering ? 'pointer-events-none opacity-60' : ''
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Skor Kartı İndir</span>
            </a>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
