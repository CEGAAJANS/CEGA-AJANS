import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Image as ImageIcon, X } from 'lucide-react';
import type { KtffMatchItem } from '../types';
import { findKtffTeamLogo } from '../data/ktffStaticData';

interface MatchScoreCardModalProps {
  match: KtffMatchItem | null;
  onClose: () => void;
}

type CardAspectFormat = 'square' | 'story';

const FORMAT_DIMENSIONS: Record<CardAspectFormat, { width: number; height: number; label: string }> = {
  square: { width: 1080, height: 1080, label: '1080×1080 (Gönderi)' },
  story: { width: 1080, height: 1920, label: '1080×1920 (Hikâye)' },
};

const BRAND_LOGO_URL = '/assets/cegaajans-logo-2026.webp';

// Bright CegaAjans Gold & Warm Platinum Editorial Palette
const SITE_COLORS = {
  bgPage: '#F4F6FA',
  bgSurface: '#FFFFFF',
  bgElevated: '#1C2129',
  borderSubtle: '#CFD5E0',
  textMain: '#1C2129',
  textMuted: '#475569',
  accent: '#C98A00',
  accentBright: '#F5B82E',
  accentText: '#9E6800',
};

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
  return name.slice(0, 2).toLocaleUpperCase('tr-TR') || 'KT';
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

function drawMiniTiledCrest(
  ctx: CanvasRenderingContext2D,
  source: HTMLImageElement | null,
  teamName: string,
  cx: number,
  cy: number,
  radius: number
) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  if (source) {
    const innerSize = radius * 1.82;
    const imgW = source.naturalWidth || source.width || innerSize;
    const imgH = source.naturalHeight || source.height || innerSize;
    const scale = Math.min(innerSize / imgW, innerSize / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    ctx.drawImage(source, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  } else {
    ctx.fillStyle = SITE_COLORS.textMain;
    ctx.font = `800 ${Math.round(radius * 0.72)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getTeamInitials(teamName), cx, cy + 1);
  }
  ctx.restore();
}

function drawMiniTiledBrand(
  ctx: CanvasRenderingContext2D,
  brandImg: HTMLImageElement | null,
  cx: number,
  cy: number
) {
  ctx.save();
  ctx.globalCompositeOperation = 'multiply';
  if (brandImg) {
    const maxW = 104;
    const maxH = 44;
    const imgW = brandImg.naturalWidth || brandImg.width || maxW;
    const imgH = brandImg.naturalHeight || brandImg.height || maxH;
    const scale = Math.min(maxW / imgW, maxH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    ctx.drawImage(brandImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  } else {
    ctx.fillStyle = SITE_COLORS.accentText;
    ctx.font = '800 18px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('CEGAAJANS', cx, cy);
  }
  ctx.restore();
}

function drawSitePatternBackdrop(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  homeImg: HTMLImageElement | null,
  awayImg: HTMLImageElement | null,
  brandImg: HTMLImageElement | null,
  homeTeam: string,
  awayTeam: string
) {
  // 1. Bright Warm Pearl-Ivory -> Soft Platinum Base Gradient
  const baseGrad = ctx.createLinearGradient(0, 0, width, height);
  baseGrad.addColorStop(0, '#FFFFFF');
  baseGrad.addColorStop(0.48, '#F2F4F8');
  baseGrad.addColorStop(1, '#E5EAF2');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. Warm CegaAjans Golden-Amber Lighting Sweeps
  ctx.save();
  const topGoldGlow = ctx.createRadialGradient(width * 0.16, height * 0.08, 30, width * 0.16, height * 0.08, width * 0.85);
  topGoldGlow.addColorStop(0, 'rgba(245, 184, 46, 0.24)');
  topGoldGlow.addColorStop(0.55, 'rgba(245, 184, 46, 0.08)');
  topGoldGlow.addColorStop(1, 'rgba(245, 184, 46, 0)');
  ctx.fillStyle = topGoldGlow;
  ctx.fillRect(0, 0, width, height);

  const botGoldGlow = ctx.createRadialGradient(width * 0.86, height * 0.90, 20, width * 0.86, height * 0.90, width * 0.78);
  botGoldGlow.addColorStop(0, 'rgba(201, 138, 0, 0.18)');
  botGoldGlow.addColorStop(0.6, 'rgba(245, 184, 46, 0.06)');
  botGoldGlow.addColorStop(1, 'rgba(245, 184, 46, 0)');
  ctx.fillStyle = botGoldGlow;
  ctx.fillRect(0, 0, width, height);

  // Subtle diagonal gold sash ribbon
  ctx.fillStyle = 'rgba(245, 184, 46, 0.07)';
  ctx.beginPath();
  ctx.moveTo(width * 0.35, 0);
  ctx.lineTo(width * 0.56, 0);
  ctx.lineTo(width * 0.24, height);
  ctx.lineTo(width * 0.03, height);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // 3. Repeating Small Team Crests + CegaAjans Logo Wallpaper Pattern
  ctx.save();
  ctx.translate(width / 2, height / 2);
  ctx.rotate((-14 * Math.PI) / 180);

  const diagSpan = Math.ceil(Math.hypot(width, height) * 0.65);
  const stepX = 162;
  const stepY = 128;
  const miniRadius = 31;

  ctx.globalAlpha = 0.125;
  let rowIdx = 0;
  for (let y = -diagSpan; y <= diagSpan; y += stepY) {
    const xShift = rowIdx % 2 === 1 ? stepX / 2 : 0;
    let colIdx = 0;
    for (let x = -diagSpan; x <= diagSpan; x += stepX) {
      const slot = (((rowIdx + colIdx) % 3) + 3) % 3;
      if (slot === 0) {
        drawMiniTiledCrest(ctx, homeImg, homeTeam, x + xShift, y, miniRadius);
      } else if (slot === 1) {
        drawMiniTiledBrand(ctx, brandImg, x + xShift, y);
      } else {
        drawMiniTiledCrest(ctx, awayImg, awayTeam, x + xShift, y, miniRadius);
      }
      colIdx += 1;
    }
    rowIdx += 1;
  }
  ctx.restore();

  // 4. Crisp Editorial Frame Border + Top/Bottom Gold Accent Bars
  ctx.save();
  drawRoundedRect(ctx, 24, 24, width - 48, height - 48, 22);
  ctx.lineWidth = 2;
  ctx.strokeStyle = SITE_COLORS.borderSubtle;
  ctx.stroke();

  const goldRibbon = ctx.createLinearGradient(62, 24, width - 62, 24);
  goldRibbon.addColorStop(0, SITE_COLORS.accent);
  goldRibbon.addColorStop(0.5, SITE_COLORS.accentBright);
  goldRibbon.addColorStop(1, SITE_COLORS.accent);
  ctx.strokeStyle = goldRibbon;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(62, 24);
  ctx.lineTo(width - 62, 24);
  ctx.stroke();
  ctx.restore();
}

function drawUnifiedHeader(
  ctx: CanvasRenderingContext2D,
  width: number,
  isStory: boolean,
  brandImg: HTMLImageElement | null,
  match: KtffMatchItem
): number {
  const padX = isStory ? 62 : 58;
  const topY = isStory ? 54 : 46;
  const rowH = isStory ? 116 : 98;

  // Integrated Header: CegaAjans Logo Left (multiply-blended seamlessly) + League & Date Right
  ctx.save();
  const logoMaxW = isStory ? 265 : 230;
  const logoMaxH = isStory ? 96 : 82;
  const logoCenterY = topY + rowH / 2;

  if (brandImg) {
    const imgW = brandImg.naturalWidth || brandImg.width || logoMaxW;
    const imgH = brandImg.naturalHeight || brandImg.height || logoMaxH;
    const scale = Math.min(logoMaxW / imgW, logoMaxH / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    const drawX = padX;
    const drawY = logoCenterY - drawH / 2;

    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(brandImg, drawX, drawY, drawW, drawH);
    ctx.globalCompositeOperation = 'source-over';
  } else {
    ctx.fillStyle = SITE_COLORS.accentText;
    ctx.font = `900 ${isStory ? 34 : 30}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('CEGAAJANS', padX, logoCenterY);
  }
  ctx.restore();

  ctx.save();
  const rightX = width - padX;
  const textMaxW = width - padX * 2 - logoMaxW - 28;
  const leagueTitle = (match.leagueName || 'KTFF').toLocaleUpperCase('tr-TR');
  const dateText = match.dateLabel || match.shortDate || '';
  const metaSubtitle = dateText ? `MAÇ SONUCU  ·  ${dateText}` : 'MAÇ SONUCU';

  ctx.font = `800 ${isStory ? 31 : 27}px "Plus Jakarta Sans", sans-serif`;
  const leagueLines = wrapTextLines(ctx, leagueTitle, textMaxW, 2);
  const lineStep = isStory ? 37 : 32;
  const totalTextH = leagueLines.length * lineStep + (isStory ? 30 : 26);
  let textY = topY + (rowH - totalTextH) / 2 + 2;

  ctx.fillStyle = SITE_COLORS.accentText;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  for (const line of leagueLines) {
    ctx.fillText(line, rightX, textY);
    textY += lineStep;
  }

  ctx.fillStyle = SITE_COLORS.textMuted;
  ctx.font = `600 ${isStory ? 22 : 19}px "Inter", sans-serif`;
  ctx.fillText(metaSubtitle, rightX, textY + 6);
  ctx.restore();

  const dividerY = topY + rowH + (isStory ? 22 : 18);
  ctx.save();
  const lineGrad = ctx.createLinearGradient(padX, dividerY, width - padX, dividerY);
  lineGrad.addColorStop(0, SITE_COLORS.accent);
  lineGrad.addColorStop(0.55, SITE_COLORS.accentBright);
  lineGrad.addColorStop(1, SITE_COLORS.borderSubtle);
  ctx.strokeStyle = lineGrad;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(padX, dividerY);
  ctx.lineTo(width - padX, dividerY);
  ctx.stroke();
  ctx.restore();

  return dividerY;
}

function drawTeamCrestOrLogo(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  teamName: string,
  logoImg: HTMLImageElement | null
) {
  ctx.save();
  ctx.shadowColor = 'rgba(28, 33, 41, 0.16)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;

  ctx.beginPath();
  ctx.arc(cx, cy, radius + 6, 0, Math.PI * 2);
  ctx.fillStyle = SITE_COLORS.bgSurface;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.lineWidth = 4;
  ctx.strokeStyle = SITE_COLORS.accent;
  ctx.stroke();

  if (logoImg) {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.clip();

    const innerSize = radius * 1.48;
    const imgW = logoImg.naturalWidth || logoImg.width || innerSize;
    const imgH = logoImg.naturalHeight || logoImg.height || innerSize;
    const scale = Math.min(innerSize / imgW, innerSize / imgH);
    const drawW = imgW * scale;
    const drawH = imgH * scale;
    ctx.drawImage(logoImg, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = SITE_COLORS.bgElevated;
    ctx.fill();

    ctx.fillStyle = SITE_COLORS.accentBright;
    ctx.font = `800 ${Math.round(radius * 0.65)}px "Plus Jakarta Sans", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(getTeamInitials(teamName), cx, cy + 2);
  }
  ctx.restore();
}

function drawScoreTile(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  value: string,
  fontScale = 1
) {
  ctx.save();
  ctx.shadowColor = 'rgba(28, 33, 41, 0.22)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 8;

  drawRoundedRect(ctx, x, y, w, h, 24);
  const tileGrad = ctx.createLinearGradient(x, y, x, y + h);
  tileGrad.addColorStop(0, '#262E3D');
  tileGrad.addColorStop(1, '#141820');
  ctx.fillStyle = tileGrad;
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.shadowOffsetY = 0;

  ctx.lineWidth = 3.5;
  ctx.strokeStyle = SITE_COLORS.accentBright;
  ctx.stroke();

  const trimmed = value.trim() || '0';
  const baseFont = trimmed.length >= 2 ? 72 : 88;
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `800 ${Math.round(baseFont * fontScale)}px "JetBrains Mono", "Plus Jakarta Sans", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(trimmed, x + w / 2, y + h / 2 + 4);
  ctx.restore();
}

function renderStoryBalancedLayout(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  headerBottomY: number,
  match: KtffMatchItem,
  homeImg: HTMLImageElement | null,
  awayImg: HTMLImageElement | null
) {
  const footerTopY = height - 134;
  const stageTop = headerBottomY + 26;
  const stageBottom = footerTopY - 22;
  const midY = (stageTop + stageBottom) / 2;

  const subInfo = match.penaltyScoreText
    ? `PENALTILAR: ${match.penaltyScoreText}`
    : match.halfTimeScore
      ? `İLK YARI: ${match.halfTimeScore}`
      : '';

  const tileW = 166;
  const tileH = 178;
  const tileGap = 54;
  const totalScoreW = tileW * 2 + tileGap;
  const scoreStartX = width / 2 - totalScoreW / 2;
  const scoreY = midY - tileH / 2 - (subInfo ? 14 : 0);
  const scoreZoneHalfH = subInfo ? 136 : 112;

  // Flanking gold lines framing center score block
  ctx.save();
  const wingGap = 32;
  const leftLineGrad = ctx.createLinearGradient(64, midY, scoreStartX - wingGap, midY);
  leftLineGrad.addColorStop(0, 'rgba(245, 184, 46, 0)');
  leftLineGrad.addColorStop(1, SITE_COLORS.accent);
  ctx.strokeStyle = leftLineGrad;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(64, scoreY + tileH / 2);
  ctx.lineTo(scoreStartX - wingGap, scoreY + tileH / 2);
  ctx.stroke();

  const rightLineStart = scoreStartX + totalScoreW + wingGap;
  const rightLineGrad = ctx.createLinearGradient(rightLineStart, midY, width - 64, midY);
  rightLineGrad.addColorStop(0, SITE_COLORS.accent);
  rightLineGrad.addColorStop(1, 'rgba(245, 184, 46, 0)');
  ctx.strokeStyle = rightLineGrad;
  ctx.beginPath();
  ctx.moveTo(rightLineStart, scoreY + tileH / 2);
  ctx.lineTo(width - 64, scoreY + tileH / 2);
  ctx.stroke();
  ctx.restore();

  drawScoreTile(ctx, scoreStartX, scoreY, tileW, tileH, `${match.homeScore ?? '-'}`, 1.08);
  drawScoreTile(
    ctx,
    scoreStartX + tileW + tileGap,
    scoreY,
    tileW,
    tileH,
    `${match.awayScore ?? '-'}`,
    1.08
  );

  ctx.save();
  ctx.fillStyle = SITE_COLORS.accent;
  const colonY = scoreY + tileH / 2;
  ctx.beginPath();
  ctx.arc(width / 2, colonY - 18, 6.5, 0, Math.PI * 2);
  ctx.arc(width / 2, colonY + 18, 6.5, 0, Math.PI * 2);
  ctx.fill();

  if (subInfo) {
    ctx.fillStyle = SITE_COLORS.accentText;
    ctx.font = '700 22px "JetBrains Mono", "Inter", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subInfo, width / 2, scoreY + tileH + 34);
  }
  ctx.restore();

  const topZoneStart = stageTop;
  const topZoneEnd = midY - scoreZoneHalfH;
  const botZoneStart = midY + scoreZoneHalfH;
  const botZoneEnd = stageBottom;

  const goalEvents = (match.events || []).filter((e) => e.type === 'goal');
  const homeGoals = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
  const awayGoals = goalEvents.filter((e) => e.side === 'away').slice(0, 4);

  const renderTeamZone = (
    zoneTop: number,
    zoneBot: number,
    teamName: string,
    logoImg: HTMLImageElement | null,
    goals: typeof homeGoals
  ) => {
    const zoneH = zoneBot - zoneTop;
    const crestRadius = 114;
    const crestY = zoneTop + zoneH * 0.34;
    drawTeamCrestOrLogo(ctx, width / 2, crestY, crestRadius, teamName, logoImg);

    ctx.save();
    ctx.fillStyle = SITE_COLORS.textMain;
    ctx.font = '800 42px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    const nameLines = wrapTextLines(ctx, teamName, 860, 2);
    let ny = crestY + crestRadius + 28;
    for (const line of nameLines) {
      ctx.fillText(line, width / 2, ny);
      ny += 50;
    }

    if (goals.length > 0) {
      ctx.font = '600 26px "Inter", sans-serif';
      ctx.fillStyle = SITE_COLORS.textMuted;
      let gy = ny + 14;
      for (const g of goals) {
        if (gy + 32 > zoneBot - 8) break;
        const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
        ctx.fillText(wrapTextLines(ctx, label, 840, 1)[0], width / 2, gy);
        gy += 35;
      }
    }
    ctx.restore();
  };

  renderTeamZone(topZoneStart, topZoneEnd, match.homeTeam, homeImg, homeGoals);
  renderTeamZone(botZoneStart, botZoneEnd, match.awayTeam, awayImg, awayGoals);

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (match.stadium) {
    ctx.fillStyle = SITE_COLORS.textMuted;
    ctx.font = '600 24px "Inter", sans-serif';
    ctx.fillText(match.stadium, width / 2, height - 102);
  }
  ctx.fillStyle = SITE_COLORS.textMain;
  ctx.font = '700 24px "Inter", sans-serif';
  ctx.fillText('cegaajansphoto.com', width / 2, height - 58);
  ctx.restore();
}

function renderSquareBalancedLayout(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  headerBottomY: number,
  match: KtffMatchItem,
  homeImg: HTMLImageElement | null,
  awayImg: HTMLImageElement | null
) {
  const crestsY = Math.max(430, headerBottomY + 250);
  const crestRadius = 98;
  const leftX = width * 0.20;
  const rightX = width * 0.80;

  drawTeamCrestOrLogo(ctx, leftX, crestsY, crestRadius, match.homeTeam, homeImg);
  drawTeamCrestOrLogo(ctx, rightX, crestsY, crestRadius, match.awayTeam, awayImg);

  const tileW = 128;
  const tileH = 142;
  const tileGap = 44;
  const totalScoreW = tileW * 2 + tileGap;
  const scoreStartX = width / 2 - totalScoreW / 2;
  const scoreY = crestsY - tileH / 2;

  drawScoreTile(ctx, scoreStartX, scoreY, tileW, tileH, `${match.homeScore ?? '-'}`, 1);
  drawScoreTile(
    ctx,
    scoreStartX + tileW + tileGap,
    scoreY,
    tileW,
    tileH,
    `${match.awayScore ?? '-'}`,
    1
  );

  ctx.save();
  ctx.fillStyle = SITE_COLORS.accent;
  ctx.beginPath();
  ctx.arc(width / 2, crestsY - 15, 5.5, 0, Math.PI * 2);
  ctx.arc(width / 2, crestsY + 15, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const subInfo = match.penaltyScoreText
    ? `PENALTILAR: ${match.penaltyScoreText}`
    : match.halfTimeScore
      ? `İLK YARI: ${match.halfTimeScore}`
      : '';
  if (subInfo) {
    ctx.save();
    ctx.font = '700 20px "JetBrains Mono", "Inter", monospace';
    ctx.fillStyle = SITE_COLORS.accentText;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(subInfo, width / 2, scoreY + tileH + 34);
    ctx.restore();
  }

  ctx.save();
  ctx.fillStyle = SITE_COLORS.textMain;
  ctx.font = '800 30px "Plus Jakarta Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const nameMaxWidth = 320;
  const namesTopY = crestsY + crestRadius + 32;

  const homeNameLines = wrapTextLines(ctx, match.homeTeam, nameMaxWidth, 3);
  let hy = namesTopY;
  for (const line of homeNameLines) {
    ctx.fillText(line, leftX, hy);
    hy += 37;
  }

  const awayNameLines = wrapTextLines(ctx, match.awayTeam, nameMaxWidth, 3);
  let ay = namesTopY;
  for (const line of awayNameLines) {
    ctx.fillText(line, rightX, ay);
    ay += 37;
  }
  ctx.restore();

  const goalEvents = (match.events || []).filter((e) => e.type === 'goal');
  if (goalEvents.length > 0) {
    const homeGoalList = goalEvents.filter((e) => e.side === 'home').slice(0, 4);
    const awayGoalList = goalEvents.filter((e) => e.side === 'away').slice(0, 4);
    const goalsStartY = Math.max(hy, ay) + 28;
    const maxBottomY = height - 108;

    if (goalsStartY + 30 < maxBottomY) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(86, goalsStartY - 14);
      ctx.lineTo(width - 86, goalsStartY - 14);
      ctx.strokeStyle = SITE_COLORS.borderSubtle;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.font = '600 21px "Inter", sans-serif';
      ctx.fillStyle = SITE_COLORS.textMuted;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';

      let hgy = goalsStartY;
      for (const g of homeGoalList) {
        if (hgy + 26 > maxBottomY) break;
        const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
        ctx.fillText(wrapTextLines(ctx, label, 380, 1)[0], leftX + 20, hgy);
        hgy += 27;
      }

      let agy = goalsStartY;
      for (const g of awayGoalList) {
        if (agy + 26 > maxBottomY) break;
        const label = `${g.minute ? `${g.minute} ` : ''}${g.player || 'Gol'}`;
        ctx.fillText(wrapTextLines(ctx, label, 380, 1)[0], rightX - 20, agy);
        agy += 27;
      }
      ctx.restore();
    }
  }

  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (match.stadium) {
    ctx.fillStyle = SITE_COLORS.textMuted;
    ctx.font = '600 20px "Inter", sans-serif';
    ctx.fillText(match.stadium, width / 2, height - 90);
  }
  ctx.fillStyle = SITE_COLORS.textMain;
  ctx.font = '700 23px "Inter", sans-serif';
  ctx.fillText('cegaajansphoto.com', width / 2, height - 54);
  ctx.restore();
}

function renderScoreCardCanvas(
  canvas: HTMLCanvasElement,
  match: KtffMatchItem,
  format: CardAspectFormat,
  homeImg: HTMLImageElement | null,
  awayImg: HTMLImageElement | null,
  brandImg: HTMLImageElement | null
) {
  const { width, height } = FORMAT_DIMENSIONS[format];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isStory = format === 'story';

  // 1. Bright CegaAjans Gold & Ivory Backdrop with Repeating Team Crests & CegaAjans Logo
  drawSitePatternBackdrop(
    ctx,
    width,
    height,
    homeImg,
    awayImg,
    brandImg,
    match.homeTeam,
    match.awayTeam
  );

  // 2. Unified Brand Logo + League & Date Header
  const headerBottomY = drawUnifiedHeader(ctx, width, isStory, brandImg, match);

  // 3. Responsive Balanced Layout
  if (isStory) {
    renderStoryBalancedLayout(ctx, width, height, headerBottomY, match, homeImg, awayImg);
  } else {
    renderSquareBalancedLayout(ctx, width, height, headerBottomY, match, homeImg, awayImg);
  }
}

export const MatchScoreCardModal: React.FC<MatchScoreCardModalProps> = ({
  match,
  onClose,
}) => {
  const [format, setFormat] = useState<CardAspectFormat>('square');
  const [rendering, setRendering] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);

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

  const drawPreview = useCallback(async () => {
    if (!match || !canvasRef.current) return;
    setRendering(true);
    try {
      const homeUrl = findKtffTeamLogo(match.homeTeam) || match.homeLogo;
      const awayUrl = findKtffTeamLogo(match.awayTeam) || match.awayLogo;
      const [homeImg, awayImg, brandImg] = await Promise.all([
        loadCorsSafeImage(homeUrl),
        loadCorsSafeImage(awayUrl),
        loadCorsSafeImage(BRAND_LOGO_URL),
      ]);
      if (!canvasRef.current) return;
      renderScoreCardCanvas(canvasRef.current, match, format, homeImg, awayImg, brandImg);
    } finally {
      setRendering(false);
    }
  }, [match, format]);

  useEffect(() => {
    void drawPreview();
  }, [drawPreview]);

  if (!match) return null;

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let dataUrl = '';
    try {
      dataUrl = canvas.toDataURL('image/png');
    } catch {
      renderScoreCardCanvas(canvas, match, format, null, null, null);
      dataUrl = canvas.toDataURL('image/png');
    }
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = 'cegaajansphotoskor.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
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
          <div className="flex flex-wrap items-center justify-center gap-[10px]">
            {(['square', 'story'] as const).map((fmt) => {
              const active = format === fmt;
              return (
                <button
                  key={fmt}
                  type="button"
                  onClick={() => setFormat(fmt)}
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
        <div className="px-4 sm:px-5 py-3.5 bg-[var(--bg-category-bar)] border-t border-[var(--border-subtle)] flex items-center justify-end gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-main)] cursor-pointer"
            >
              Kapat
            </button>
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Skor Kartı İndir</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
};
