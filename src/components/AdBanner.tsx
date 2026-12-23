import React, { useEffect, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { AdSlot, ContactSettings } from '../types';

interface AdBannerProps {
  slot: AdSlot;
  contactSettings?: ContactSettings;
  desktopWide?: boolean;
  naturalFullWidth?: boolean;
  matchRadyoSize?: boolean;
  confirmBeforeRedirect?: boolean;
  priority?: boolean;
}

function getSafeExternalUrl(raw?: string): string {
  const trimmed = raw?.trim() || '';
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }
  return '';
}

function getDisplayHost(safeUrl: string): string {
  try {
    return new URL(safeUrl).hostname.replace(/^www\./i, '');
  } catch {
    return safeUrl;
  }
}

export const AdBanner: React.FC<AdBannerProps> = React.memo(({
  slot,
  desktopWide = false,
  naturalFullWidth = false,
  matchRadyoSize = false,
  confirmBeforeRedirect = false,
}) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [measuredRatio, setMeasuredRatio] = useState<string | null>(null);

  const imageUrl = slot.imageUrl?.trim() || '';
  const hasCreative = Boolean(imageUrl);
  const cleanLinkUrl = getSafeExternalUrl(slot.linkUrl);
  const displayHost = cleanLinkUrl ? getDisplayHost(cleanLinkUrl) : '';
  const useMatchRadyoSize = matchRadyoSize && hasCreative;
  const useNaturalFullWidth = !useMatchRadyoSize && naturalFullWidth && hasCreative;
  const useDesktopWide = !useMatchRadyoSize && !useNaturalFullWidth && desktopWide && hasCreative;
  const isRadyoFutbolCreative =
    slot.id === 'ad-radyo-futbol' ||
    Boolean(imageUrl.includes('ADA_NORTH_CYPRUS_KUZEY_KIBRIS_EHBER__8bbdc8d0'));
  const isRadyoFutbolMobileFit = (useNaturalFullWidth || useMatchRadyoSize) && isRadyoFutbolCreative;
  const isAdaMobileFit =
    !useMatchRadyoSize &&
    !useNaturalFullWidth &&
    !useDesktopWide &&
    hasCreative &&
    slot.id === 'ad-top-leaderboard' &&
    Boolean(imageUrl.includes('CEGAAJANS_REKLAM_d70f8e86'));
  const resolvedBackgroundColor =
    slot.backgroundColor ||
    (imageUrl.includes('China_Bazaar')
      ? '#FAF005'
      : imageUrl.includes('EMEL_REKLAM')
        ? '#003263'
        : isRadyoFutbolCreative
          ? '#12080A'
          : 'var(--bg-category-bar)');
  const defaultNaturalRatio =
    imageUrl.includes('EMEL_REKLAM_INCE_OPT') ||
    imageUrl.includes('China_Bazaar_Reklam_opt') ||
    imageUrl.includes('ADA_NORTH_CYPRUS_KUZEY_KIBRIS_EHBER__8bbdc8d0')
      ? '2273 / 281'
      : `${slot.width || 728} / ${slot.height || 90}`;
  const reservedNaturalRatio = measuredRatio || defaultNaturalRatio;

  const imageClassName = useMatchRadyoSize
    ? isRadyoFutbolCreative
      ? 'w-full h-full object-cover object-center block scale-[1.18] md:scale-100'
      : 'w-full h-full object-cover object-center block'
    : useNaturalFullWidth
      ? isRadyoFutbolMobileFit
        ? 'w-full h-full object-cover object-center block scale-[1.18] md:scale-100'
        : 'w-full h-full object-cover block'
      : isAdaMobileFit
        ? 'w-full h-full object-fill sm:object-cover object-center block'
        : `w-full h-full ${
            slot.objectFit === 'contain' ? 'object-contain object-center' : 'object-cover object-center'
          }`;

  useEffect(() => {
    setMeasuredRatio(null);
  }, [imageUrl]);

  useEffect(() => {
    if (!confirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmOpen]);

  if (!hasCreative) {
    return null;
  }

  const creativeContent = (
    <img
      src={imageUrl}
      alt={slot.sponsorTitle || slot.name}
      width={slot.width}
      height={slot.height}
      loading="lazy"
      fetchPriority="low"
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={(e) => {
        if (!useNaturalFullWidth) return;
        const img = e.currentTarget;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          const next = `${img.naturalWidth} / ${img.naturalHeight}`;
          if (next !== defaultNaturalRatio) {
            setMeasuredRatio(next);
          }
        }
      }}
      className={imageClassName}
    />
  );

  const innerFrameClass = useMatchRadyoSize
    ? 'flex items-center justify-center w-full h-full'
    : useNaturalFullWidth
      ? isRadyoFutbolMobileFit
        ? 'block w-full h-full'
        : 'block w-full'
      : 'flex items-center justify-center w-full h-full';

  return (
    <div className="w-full flex flex-col items-center">
      <div
        style={
          useMatchRadyoSize
            ? {
                backgroundColor: resolvedBackgroundColor,
              }
            : useNaturalFullWidth
              ? isRadyoFutbolMobileFit
                ? ({
                    ['--ad-ratio' as string]: reservedNaturalRatio,
                    backgroundColor: resolvedBackgroundColor,
                  } as React.CSSProperties)
                : {
                    aspectRatio: reservedNaturalRatio,
                    backgroundColor: resolvedBackgroundColor,
                  }
              : useDesktopWide
                ? {
                    backgroundColor: resolvedBackgroundColor,
                  }
                : isAdaMobileFit
                  ? {
                      backgroundColor: resolvedBackgroundColor,
                    }
                  : {
                      width: `min(100%, ${slot.width}px)`,
                      aspectRatio: `${slot.width} / ${slot.height}`,
                      backgroundColor: resolvedBackgroundColor,
                    }
        }
        className={`relative overflow-hidden ${
          useMatchRadyoSize
            ? 'rounded-[12px] block w-full aspect-[1440/253] md:[aspect-ratio:2273/281]'
            : useNaturalFullWidth
              ? isRadyoFutbolMobileFit
                ? 'rounded-[12px] block w-full aspect-[1440/253] md:[aspect-ratio:var(--ad-ratio)]'
                : 'rounded-[12px] block w-full'
              : useDesktopWide
                ? `rounded-[12px] flex items-center justify-center w-full max-w-[728px] h-[72px] sm:h-[90px] md:max-w-none md:h-[120px] lg:h-[138px]${
                    slot.objectFit === 'contain' ? ' py-1.5 md:py-2' : ''
                  }`
                : isAdaMobileFit
                  ? 'rounded-[12px] flex items-center justify-center w-full aspect-[1440/210] sm:max-w-[728px] sm:[aspect-ratio:728/90]'
                  : 'rounded-[12px] flex items-center justify-center'
        } border border-[var(--border-subtle)] bg-[var(--bg-category-bar)]`}
      >
        {cleanLinkUrl ? (
          confirmBeforeRedirect ? (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              aria-label={`${slot.sponsorTitle || slot.name} — ${displayHost}`}
              className={`${innerFrameClass} group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
            >
              {creativeContent}
            </button>
          ) : (
            <a
              href={cleanLinkUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={slot.sponsorTitle || slot.name}
              className={`${innerFrameClass} group`}
            >
              {creativeContent}
            </a>
          )
        ) : (
          <div
            role="img"
            aria-label={slot.sponsorTitle || slot.name}
            className={innerFrameClass}
          >
            {creativeContent}
          </div>
        )}
      </div>

      {confirmOpen && cleanLinkUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`ad-confirm-title-${slot.id}`}
          className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-black/75"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm max-h-[90dvh] my-auto overflow-y-auto rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-5 pb-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 min-w-0">
                <div className="w-10 h-10 rounded-xl bg-accent/15 border border-accent/35 flex items-center justify-center text-accent shrink-0">
                  <ExternalLink className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3
                    id={`ad-confirm-title-${slot.id}`}
                    className="font-display text-base font-bold text-zinc-950 dark:text-white leading-snug"
                  >
                    {displayHost} adresine gitmek istiyor musunuz?
                  </h3>
                  <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-300 break-all">
                    {cleanLinkUrl}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                aria-label="Kapat"
                className="p-1.5 rounded-lg text-zinc-400 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3.5 border-t border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#14161D] flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-[#222530] text-xs font-semibold text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-700 transition-colors cursor-pointer"
              >
                Vazgeç
              </button>
              <a
                href={cleanLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setConfirmOpen(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
              >
                <span>Evet, Git</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

