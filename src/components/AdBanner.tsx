import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { AdSlot, ContactSettings } from '../types';

interface AdBannerProps {
  slot: AdSlot;
  contactSettings: ContactSettings;
  desktopWide?: boolean;
  naturalFullWidth?: boolean;
  priority?: boolean;
}

export const AdBanner: React.FC<AdBannerProps> = ({
  slot,
  contactSettings,
  desktopWide = false,
  naturalFullWidth = false,
  priority = false,
}) => {
  const cleanPhone = (contactSettings.whatsappPhone || '905338889018').replace(/[^0-9]/g, '');
  const inquiryUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
    `Merhaba CegaAjans Foto, "${slot.name} (${slot.sizeLabel})" reklam alanı hakkında bilgi almak istiyorum.`
  )}`;

  const hasCreative = Boolean(slot.imageUrl);
  const cleanLinkUrl = slot.linkUrl?.trim() || '';
  const useNaturalFullWidth = naturalFullWidth && hasCreative;
  const useDesktopWide = !useNaturalFullWidth && desktopWide && hasCreative;
  const imageClassName = useNaturalFullWidth
    ? `w-full h-auto block${
        cleanLinkUrl ? ' transition-transform duration-300 group-hover:scale-[1.01]' : ''
      }`
    : `w-full h-full ${
        slot.objectFit === 'contain' ? 'object-contain object-center' : 'object-cover object-center'
      }${cleanLinkUrl ? ' transition-transform duration-300 group-hover:scale-[1.01]' : ''}`;

  const creativeContent = (
    <img
      src={slot.imageUrl}
      alt={slot.sponsorTitle || slot.name}
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding="async"
      referrerPolicy="no-referrer"
      className={imageClassName}
    />
  );

  return (
    <div className="w-full flex flex-col items-center">
      <div
        style={
          useNaturalFullWidth
            ? undefined
            : useDesktopWide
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
        className={`relative rounded-xl overflow-hidden transition-colors ${
          useNaturalFullWidth
            ? 'block w-full'
            : useDesktopWide
              ? `flex items-center justify-center w-full max-w-[728px] h-[78px] sm:h-[90px] md:max-w-none md:h-[156px] lg:h-[190px]${
                  slot.objectFit === 'contain' ? ' py-1 md:py-2' : ''
                }`
              : 'flex items-center justify-center'
        } ${
          hasCreative
            ? 'border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0B]'
            : 'border border-dashed border-accent/60 dark:border-accent/45 bg-white dark:bg-[#0C0C0E] hover:border-accent'
        }`}
      >
        {hasCreative ? (
          cleanLinkUrl ? (
            <a
              href={cleanLinkUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={slot.sponsorTitle || slot.name}
              className={
                useNaturalFullWidth
                  ? 'block w-full group'
                  : 'flex items-center justify-center w-full h-full group'
              }
            >
              {creativeContent}
            </a>
          ) : (
            <div
              role="img"
              aria-label={slot.sponsorTitle || slot.name}
              className={
                useNaturalFullWidth
                  ? 'block w-full'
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
    </div>
  );
};
