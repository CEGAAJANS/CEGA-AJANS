import React, { useEffect, useMemo, useState } from 'react';
import { findKtffTeamLogo } from '../data/ktffStaticData';

interface TeamLogoProps {
  src?: string;
  alt: string;
  imgClassName?: string;
  shieldClassName?: string;
  shieldWrapperClassName?: string;
  loading?: 'lazy' | 'eager';
}

const BADGE_PALETTE = [
  'from-emerald-600 to-emerald-800 text-white ring-emerald-400/40',
  'from-red-600 to-rose-800 text-white ring-red-400/40',
  'from-blue-600 to-indigo-800 text-white ring-blue-400/40',
  'from-amber-500 to-amber-700 text-zinc-950 ring-amber-300/50',
  'from-teal-600 to-cyan-800 text-white ring-teal-400/40',
  'from-violet-600 to-purple-800 text-white ring-violet-400/40',
  'from-orange-600 to-red-700 text-white ring-orange-400/40',
  'from-slate-700 to-zinc-900 text-amber-300 ring-amber-400/35',
] as const;

const CLUB_SUFFIXES = new Set([
  'SK',
  'GSK',
  'TSK',
  'ASK',
  'SD',
  'DSK',
  'GBSK',
  'KOSK',
  'HOSK',
  'SHSK',
  'TCBSK',
  'IYSK',
  'YSK',
  'KSKK',
  'SGSK',
  'BIASK',
  'GSD',
  'KSK',
  'KVSD',
  'SAD',
  'SKD',
  'AK',
  'FC',
  'SPOR',
  'KULÜBÜ',
  'KULUBU',
  'A2',
  'U17',
  'U21',
]);

function getTeamInitials(name: string): string {
  const cleaned = (name || '')
    .replace(/[()[\].,/\\-]+/g, ' ')
    .trim();
  if (!cleaned) return 'SK';

  const rawWords = cleaned.split(/\s+/).filter(Boolean);
  const meaningful = rawWords.filter((w) => {
    const upper = w.toLocaleUpperCase('tr-TR');
    return !CLUB_SUFFIXES.has(upper) && /[A-Za-zÇĞİÖŞÜçğıöşü]/.test(w);
  });

  const source = meaningful.length > 0 ? meaningful : rawWords;
  if (source.length >= 2) {
    const first = Array.from(source[0])[0] || '';
    const second = Array.from(source[1])[0] || '';
    return `${first}${second}`.toLocaleUpperCase('tr-TR');
  }

  const single = Array.from(source[0] || cleaned).filter((ch) =>
    /[A-Za-zÇĞİÖŞÜçğıöşü0-9]/.test(ch)
  );
  if (single.length >= 2) {
    return `${single[0]}${single[1]}`.toLocaleUpperCase('tr-TR');
  }
  return (single[0] || 'S').toLocaleUpperCase('tr-TR');
}

function getBadgePaletteClass(name: string): string {
  const key = (name || 'club').trim().toLocaleLowerCase('tr-TR');
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return BADGE_PALETTE[hash % BADGE_PALETTE.length];
}

function extractSizeTokens(className?: string): string {
  if (!className) return 'w-6 h-6';
  const tokens = className.split(/\s+/).filter((token) =>
    /^(?:[a-z]+:)?(?:w|h|min-w|min-h|size)-/.test(token)
  );
  return tokens.length > 0 ? tokens.join(' ') : 'w-6 h-6';
}

function pickInitialsTextClass(sizeTokens: string): string {
  if (/\b(?:sm:|md:)?w-(?:14|16)\b/.test(sizeTokens)) return 'text-sm sm:text-base';
  if (/\b(?:sm:|md:)?w-(?:11|12)\b/.test(sizeTokens)) return 'text-xs sm:text-sm';
  if (/\b(?:sm:|md:)?w-(?:9|10)\b/.test(sizeTokens)) return 'text-[11px] sm:text-xs';
  if (/\b(?:sm:|md:)?w-(?:7|8)\b/.test(sizeTokens)) return 'text-[10px]';
  if (/\b(?:sm:|md:)?w-6\b/.test(sizeTokens)) return 'text-[9px]';
  return 'text-[8px]';
}

/**
 * Displays a real team logo URL if available; if empty or if loading fails,
 * attempts the mapped TEAM_LOGOS crest once and otherwise renders a crisp
 * circular club-initials badge instead of a broken image icon.
 */
export const TeamLogo: React.FC<TeamLogoProps> = React.memo(({
  src,
  alt,
  imgClassName = 'w-6 h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0',
  shieldWrapperClassName,
  loading = 'lazy',
}) => {
  const candidates = useMemo(() => {
    const list: string[] = [];
    const mapped = findKtffTeamLogo(alt)?.trim();
    if (mapped) list.push(mapped);
    const primary = typeof src === 'string' ? src.trim() : '';
    if (primary && !list.includes(primary)) {
      list.push(primary);
    }
    return list;
  }, [src, alt]);

  const [candidateIndex, setCandidateIndex] = useState(0);

  useEffect(() => {
    setCandidateIndex(0);
  }, [src, alt]);

  const activeSrc = candidates[candidateIndex];

  if (activeSrc) {
    return (
      <img
        src={activeSrc}
        alt={alt}
        width={48}
        height={48}
        loading={loading}
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setCandidateIndex((prev) => prev + 1)}
        className={imgClassName}
      />
    );
  }

  const initials = getTeamInitials(alt);
  const paletteCls = getBadgePaletteClass(alt);
  const sizeTokens = extractSizeTokens(shieldWrapperClassName || imgClassName);
  const textCls = pickInitialsTextClass(sizeTokens);

  return (
    <span
      role="img"
      aria-label={alt}
      title={alt}
      className={`${sizeTokens} rounded-full bg-gradient-to-br ${paletteCls} ring-1 ring-inset inline-flex items-center justify-center font-display font-extrabold leading-none tracking-tight select-none shrink-0 ${textCls}`}
    >
      {initials}
    </span>
  );
});

