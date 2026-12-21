import React, { useEffect, useState } from 'react';
import { ExternalLink, X } from 'lucide-react';
import type { AdSlot, ContactSettings } from '../types';

interface AdBannerProps {
  slot: AdSlot;
  contactSettings: ContactSettings;
  desktopWide?: boolean;
  naturalFullWidth?: boolean;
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
  contactSettings,
  desktopWide = false,
  naturalFullWidth = false,
  confirmBeforeRedirect = false,
  priority = false,
}) => {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [measuredRatio, setMeasuredRatio] = useState<string | null>(null);

  const cleanPhone = (contactSettings.whatsappPhone || '905338889018').replace(/[^0-9]/g, '');
  const inquiryUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
    `Merhaba CegaAjans Foto, "${slot.name} (${slot.sizeLabel})" reklam alanı hakkında bilgi almak istiyorum.`
  )}`;

  const hasCreative = Boolean(slot.imageUrl);
  const cleanLinkUrl = getSafeExternalUrl(slot.linkUrl);
  const displayHost = cleanLinkUrl ? getDisplayHost(cleanLinkUrl) : '';
  const useNaturalFullWidth = naturalFullWidth && hasCreative;
  const useDesktopWide = !useNaturalFullWidth && desktopWide && hasCreative;
  const isRadyoFutbolMobileFit =
    useNaturalFullWidth &&
    (slot.id === 'ad-radyo-futbol' ||
      Boolean(slot.imageUrl?.includes('ADA_NORTH_CYPRUS_KUZEY_KIBRIS_EHBER__8bbdc8d0')));
  const isAdaMobileFit =
    !useNaturalFullWidth &&
    !useDesktopWide &&
    hasCreative &&
    slot.id === 'ad-top-leaderboard' &&
    Boolean(slot.imageUrl?.includes('CEGAAJANS_REKLAM_d70f8e86'));
  const defaultNaturalRatio = slot.imageUrl?.includes('EMEL_REKLAM_INCE_OPT')
    ? '1440 / 253'
    : slot.imageUrl?.includes('ADA_NORTH_CYPRUS_KUZEY_KIBRIS_EHBER__8bbdc8d0')
      ? '2273 / 281'
      : `${slot.width || 728} / ${slot.height || 90}`;
  const reservedNaturalRatio = measuredRatio || defaultNaturalRatio;

  const imageClassName = useNaturalFullWidth
    ? isRadyoFutbolMobileFit
      ? `w-full h-full object-cover object-center block scale-[1.18] md:scale-100${
          cleanLinkUrl
            ? ' transition-transform duration-300 group-hover:scale-[1.2] md:group-hover:scale-[1.01]'
            : ''
        }`
      : `w-full h-auto block${
          cleanLinkUrl ? ' transition-transform duration-300 group-hover:scale-[1.01]' : ''
        }`
    : isAdaMobileFit
      ? `w-full h-full object-fill sm:object-cover object-center block${
          cleanLinkUrl ? ' transition-transform duration-300 group-hover:scale-[1.01]' : ''
        }`
      : `w-full h-full ${
          slot.objectFit === 'contain' ? 'object-contain object-center' : 'object-cover object-center'
        }${cleanLinkUrl ? ' transition-transform duration-300 group-hover:scale-[1.01]' : ''}`;

  useEffect(() => {
    setMeasuredRatio(null);
  }, [slot.imageUrl]);

  useEffect(() => {
    if (!confirmOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmOpen]);

  const creativeContent = (
    <img
      src={slot.imageUrl}
      alt={slot.sponsorTitle || slot.name}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'low'}
      decoding="async"
      referrerPolicy="no-referrer"
      style={
        useNaturalFullWidth && !isRadyoFutbolMobileFit
          ? { aspectRatio: reservedNaturalRatio }
          : undefined
      }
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

  return (
    <div className="w-full flex flex-col items-center">
      <div
        style={
          useNaturalFullWidth
            ? isRadyoFutbolMobileFit
              ? ({
                  ['--ad-ratio' as string]: reservedNaturalRatio,
                  backgroundColor: slot.backgroundColor || undefined,
                } as React.CSSProperties)
              : undefined
            : useDesktopWide
              ? {
                  backgroundColor: slot.backgroundColor || undefined,
                }
              : isAdaMobileFit
                ? {
                    backgroundColor: slot.backgroundColor || undefined,
                  }
                : {
                    width: `min(100%, ${slot.width}px)`,
                    aspectRatio: `${slot.width} / ${slot.height}`,
                    minHeight: hasCreative ? undefined : `${Math.min(slot.height, 84)}px`,
                    backgroundColor:
                      hasCreative && slot.backgroundColor ? slot.backgroundColor : undefined,
                  }
        }
        className={`relative overflow-hidden transition-all ${
          useNaturalFullWidth
            ? isRadyoFutbolMobileFit
              ? 'rounded-xl sm:rounded-2xl block w-full aspect-[1440/253] md:[aspect-ratio:var(--ad-ratio)]'
              : 'rounded-xl sm:rounded-2xl block w-full'
            : useDesktopWide
              ? `rounded-xl sm:rounded-2xl flex items-center justify-center w-full max-w-[728px] h-[72px] sm:h-[90px] md:max-w-none md:h-[120px] lg:h-[138px]${
                  slot.objectFit === 'contain' ? ' py-1.5 md:py-2' : ''
                }`
              : isAdaMobileFit
                ? 'rounded-xl sm:rounded-2xl flex items-center justify-center w-full aspect-[1440/210] sm:max-w-[728px] sm:[aspect-ratio:728/90]'
                : 'rounded-2xl flex items-center justify-center'
        } ${
          hasCreative
            ? 'border border-zinc-200/90 dark:border-zinc-700/80 bg-white dark:bg-[#181A22] shadow-md dark:shadow-[0_12px_36px_rgba(0,0,0,0.45)]'
            : 'border border-dashed border-accent/45 bg-accent/[0.06] hover:border-accent/75'
        }`}
      >
        {hasCreative ? (
          cleanLinkUrl ? (
            confirmBeforeRedirect ? (
              <button
                type="button"
                onClick={() => setConfirmOpen(true)}
                aria-label={`${slot.sponsorTitle || slot.name} — ${displayHost}`}
                className={`${
                  useNaturalFullWidth
                    ? isRadyoFutbolMobileFit
                      ? 'block w-full h-full'
                      : 'block w-full'
                    : 'flex items-center justify-center w-full h-full'
                } group cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
              >
                {creativeContent}
              </button>
            ) : (
              <a
                href={cleanLinkUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={slot.sponsorTitle || slot.name}
                className={
                  useNaturalFullWidth
                    ? isRadyoFutbolMobileFit
                      ? 'block w-full h-full group'
                      : 'block w-full group'
                    : 'flex items-center justify-center w-full h-full group'
                }
              >
                {creativeContent}
              </a>
            )
          ) : (
            <div
              role="img"
              aria-label={slot.sponsorTitle || slot.name}
              className={
                useNaturalFullWidth
                  ? isRadyoFutbolMobileFit
                    ? 'block w-full h-full'
                    : 'block w-full'
                  : 'flex items-center justify-center w-full h-full'
              }
            >
              {creativeContent}
            </div>
          )
        ) : (
          <a
            href={inquiryUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full h-full px-3 sm:px-4 py-2.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-center text-accent group"
          >
            <span className="font-mono text-xs sm:text-sm font-bold text-accent tabular-nums">
              {slot.sizeLabel} px
            </span>
            <span className="text-accent/50" aria-hidden="true">
              ·
            </span>
            <span className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-bold text-accent group-hover:text-accent-hover transition-colors">
              <span>Reklam Ver</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </span>
          </a>
        )}
      </div>

      {confirmOpen && cleanLinkUrl && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby={`ad-confirm-title-${slot.id}`}
          className="fixed inset-0 z-50 overflow-y-auto flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
          onClick={() => setConfirmOpen(false)}
        >
          <div
            className="w-full max-w-sm max-h-[90dvh] my-auto overflow-y-auto rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#191B22] shadow-2xl"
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

