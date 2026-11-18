import React from 'react';
import { ExternalLink } from 'lucide-react';
import type { AdSlot, ContactSettings } from '../types';

interface AdBannerProps {
  slot: AdSlot;
  contactSettings: ContactSettings;
}

export const AdBanner: React.FC<AdBannerProps> = ({ slot, contactSettings }) => {
  const cleanPhone = (contactSettings.whatsappPhone || '905338889018').replace(/[^0-9]/g, '');
  const inquiryUrl = `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
    `Merhaba CegaAjans Foto, "${slot.name} (${slot.sizeLabel})" reklam alanı hakkında bilgi almak istiyorum.`
  )}`;

  const hasCreative = Boolean(slot.imageUrl);

  return (
    <div className="w-full flex flex-col items-center">
      <div
        style={{
          width: `min(100%, ${slot.width}px)`,
          aspectRatio: `${slot.width} / ${slot.height}`,
          minHeight: `${Math.min(slot.height, 84)}px`,
        }}
        className={`relative rounded-xl overflow-hidden transition-colors ${
          hasCreative
            ? 'border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#0A0A0B]'
            : 'border border-dashed border-accent/60 dark:border-accent/45 bg-white dark:bg-[#0C0C0E] hover:border-accent'
        }`}
      >
        {hasCreative ? (
          <a
            href={slot.linkUrl || inquiryUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={slot.sponsorTitle || slot.name}
            className="block w-full h-full group"
          >
            <img
              src={slot.imageUrl}
              alt={slot.sponsorTitle || slot.name}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.01]"
            />
            <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-black/75 text-[10px] font-medium text-accent">
              Reklam
            </span>
          </a>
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
