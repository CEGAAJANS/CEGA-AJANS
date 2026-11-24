import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  ShoppingBag,
  Sparkles,
  X,
} from 'lucide-react';
import type { Album, LicenseType, PhotoItem } from '../types';
import { ProtectedPhoto, warmProtectedPhotoPreview } from './ProtectedPhoto';
import { useLanguage } from '../lib/i18n';

interface LightboxModalProps {
  photo: PhotoItem | null;
  album?: Album;
  allPhotos: PhotoItem[];
  onClose: () => void;
  onNavigate: (photo: PhotoItem) => void;
  onAddToCart: (photo: PhotoItem, licenseType: LicenseType) => void;
}

const LIGHTBOX_MAX_EDGE = 1920;

export const LightboxModal: React.FC<LightboxModalProps> = ({
  photo,
  album,
  allPhotos,
  onClose,
  onNavigate,
  onAddToCart,
}) => {
  const { t } = useLanguage();
  const touchStartX = useRef<number | null>(null);

  const currentIdx = photo ? allPhotos.findIndex((p) => p.id === photo.id) : -1;
  const safeIdx = currentIdx >= 0 ? currentIdx : 0;

  const getNumLabel = useCallback((item: PhotoItem, idx: number) => {
    if (item.code) return item.code.startsWith('#') ? item.code : `#${item.code}`;
    const code = item.photoNumber || String(Math.max(1, idx + 1)).padStart(4, '0');
    return `#${code}`;
  }, []);

  const goPrev = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (allPhotos.length <= 1) return;
      const prevIdx = (safeIdx - 1 + allPhotos.length) % allPhotos.length;
      const prev = allPhotos[prevIdx];
      if (prev) onNavigate(prev);
    },
    [allPhotos, safeIdx, onNavigate]
  );

  const goNext = useCallback(
    (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (allPhotos.length <= 1) return;
      const nextIdx = (safeIdx + 1) % allPhotos.length;
      const next = allPhotos[nextIdx];
      if (next) onNavigate(next);
    },
    [allPhotos, safeIdx, onNavigate]
  );

  // Build up to 5 nearby thumbnails around the active frame for instant comparison/switching
  const quickStrip = useMemo(() => {
    if (allPhotos.length <= 1) return [] as Array<{ item: PhotoItem; idx: number }>;
    const total = allPhotos.length;
    const count = Math.min(5, total);
    const half = Math.floor(count / 2);
    const items: Array<{ item: PhotoItem; idx: number }> = [];
    for (let offset = -half; offset < count - half; offset++) {
      const idx = (safeIdx + offset + total) % total;
      const item = allPhotos[idx];
      if (item && !items.some((entry) => entry.item.id === item.id)) {
        items.push({ item, idx });
      }
    }
    return items;
  }, [allPhotos, safeIdx]);

  // Pre-warm previous and next photos in cache for instant arrow navigation
  useEffect(() => {
    if (!photo || allPhotos.length <= 1) return;
    const prevIdx = (safeIdx - 1 + allPhotos.length) % allPhotos.length;
    const nextIdx = (safeIdx + 1) % allPhotos.length;
    for (const idx of [nextIdx, prevIdx]) {
      const target = allPhotos[idx];
      if (target && target.isSeedAsset) {
        warmProtectedPhotoPreview(
          target.previewUrl,
          album?.watermarkConfig,
          LIGHTBOX_MAX_EDGE,
          getNumLabel(target, idx)
        );
      }
    }
  }, [photo, allPhotos, safeIdx, album?.watermarkConfig, getNumLabel]);

  useEffect(() => {
    if (!photo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        goNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goPrev();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photo, onClose, goNext, goPrev]);

  if (!photo) return null;

  const numLabel = getNumLabel(photo, safeIdx);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Fotoğraf ${numLabel}`}
      className="fixed inset-0 z-50 overflow-y-auto bg-black/92 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 lg:p-8"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[92dvh] my-auto rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12 shadow-2xl dark:shadow-none"
      >
        {/* Left: Watermarked preview canvas */}
        <div
          onTouchStart={(e) => {
            touchStartX.current = e.touches[0]?.clientX ?? null;
          }}
          onTouchEnd={(e) => {
            if (touchStartX.current === null || allPhotos.length <= 1) return;
            const deltaX =
              (e.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
            touchStartX.current = null;
            if (Math.abs(deltaX) > 45) {
              if (deltaX < 0) goNext();
              else goPrev();
            }
          }}
          className="lg:col-span-8 relative bg-[#050505] flex items-center justify-center h-[42vh] sm:h-[52vh] lg:h-[76vh] min-h-[240px] select-none overflow-hidden"
        >
          <ProtectedPhoto
            key={photo.id}
            src={photo.previewUrl}
            alt={`Fotoğraf ${numLabel}`}
            watermarkConfig={album?.watermarkConfig}
            isPreWatermarked={!photo.isSeedAsset}
            maxEdge={LIGHTBOX_MAX_EDGE}
            sizes="(max-width: 1024px) 100vw, 66vw"
            numeratorLabel={numLabel}
            priority
            className="w-full h-full"
            imgClassName="object-contain"
          />

          {allPhotos.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Önceki fotoğraf"
                onClick={goPrev}
                className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-xl bg-black/75 backdrop-blur-md border border-white/20 text-white hover:bg-accent hover:text-accent-fg hover:border-accent shadow-lg transition-all active:scale-95 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Sonraki fotoğraf"
                onClick={goNext}
                className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-xl bg-black/75 backdrop-blur-md border border-white/20 text-white hover:bg-accent hover:text-accent-fg hover:border-accent shadow-lg transition-all active:scale-95 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {/* Right: Innovative editorial studio inspection & cart panel */}
        <div className="lg:col-span-4 relative flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#181A22] overflow-y-auto">
          {/* Subtle accent wash */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-28 opacity-[0.10] dark:opacity-[0.14]"
            style={{
              background:
                'radial-gradient(ellipse 85% 90% at 20% 0%, var(--color-accent), transparent 75%)',
            }}
          />

          <div className="relative p-5 sm:p-6 lg:p-7 space-y-5">
            {/* Editorial header */}
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-300">
                  <span className="font-semibold text-accent truncate max-w-[200px]">
                    {album?.category || 'CegaAjans'}
                  </span>
                  {album?.title && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="truncate max-w-[180px]">{album.title}</span>
                    </>
                  )}
                </div>

                <div className="mt-1.5 flex items-baseline gap-2.5">
                  <h2 className="font-display text-2xl sm:text-[26px] font-extrabold tracking-tight text-zinc-950 dark:text-white tabular-nums">
                    Fotoğraf {numLabel}
                  </h2>
                  {allPhotos.length > 1 && (
                    <span className="font-mono text-xs font-medium text-zinc-500 dark:text-zinc-300 tabular-nums">
                      {safeIdx + 1} / {allPhotos.length}
                    </span>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={onClose}
                aria-label="Önizlemeyi kapat"
                className="w-10 h-10 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white hover:border-zinc-400 dark:hover:border-zinc-500 transition-colors flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Interactive filmstrip & quick frame switcher */}
            {allPhotos.length > 1 && (
              <div className="pt-4 border-t border-zinc-200 dark:border-zinc-700/80 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-600 dark:text-zinc-300">
                    Kare Geçişi
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={goPrev}
                      aria-label="Önceki kareye git"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 hover:border-accent hover:text-accent transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      <span>Önceki</span>
                    </button>
                    <button
                      type="button"
                      onClick={goNext}
                      aria-label="Sonraki kareye git"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-[#222530] text-[11px] font-semibold text-zinc-700 dark:text-zinc-200 hover:border-accent hover:text-accent transition-colors cursor-pointer"
                    >
                      <span>Sonraki</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {quickStrip.length > 1 && (
                  <div className="grid grid-cols-5 gap-1.5">
                    {quickStrip.map(({ item, idx }) => {
                      const active = item.id === photo.id;
                      const itemNum = getNumLabel(item, idx);
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => onNavigate(item)}
                          aria-label={`Fotoğraf ${itemNum}`}
                          className={`relative aspect-[4/3] rounded-lg overflow-hidden cursor-pointer transition-all ${
                            active
                              ? 'ring-2 ring-accent opacity-100'
                              : 'opacity-55 hover:opacity-95'
                          }`}
                        >
                          <ProtectedPhoto
                            src={item.thumbnailUrl || item.previewUrl}
                            alt={`Kare ${itemNum}`}
                            watermarkConfig={album?.watermarkConfig}
                            isPreWatermarked={!item.isSeedAsset}
                            maxEdge={240}
                            sizes="90px"
                            loading="lazy"
                            className="w-full h-full"
                          />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Unwatermarked delivery workflow & copyright protection */}
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-700/80 space-y-3">
              <div className="flex items-start gap-2.5 text-xs text-zinc-600 dark:text-zinc-200 leading-relaxed">
                <Sparkles className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <span>
                  <strong className="text-zinc-950 dark:text-white">Filigransız Teslimat:</strong>{' '}
                  Fotoğrafı sepete ekleyip tercih ettiğiniz iletişim kanalı üzerinden bize ilettiğinizde
                  orijinal yüksek çözünürlüklü dosya paylaşılır.
                </span>
              </div>

              <div className="flex items-start gap-2.5 text-xs text-zinc-500 dark:text-zinc-300 leading-relaxed">
                <ShieldCheck className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                <span>
                  Telif hakları{' '}
                  <strong className="text-zinc-800 dark:text-zinc-100">
                    Cemil Garip &amp; Tandoğan Garip
                  </strong>
                  &apos;e aittir. Yapay zeka ile düzenleme veya filigran kaldırma yasaktır.
                </span>
              </div>
            </div>
          </div>

          {/* Primary action dock */}
          <div className="p-5 sm:p-6 lg:p-7 pt-4 border-t border-zinc-200 dark:border-zinc-700/80 bg-zinc-50/80 dark:bg-[#14161D]">
            <button
              type="button"
              onClick={() => {
                onAddToCart(photo, 'web');
                onClose();
              }}
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-accent text-accent-fg text-sm font-bold hover:bg-accent-hover transition-all active:scale-[0.99] shadow-sm cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <ShoppingBag className="w-4 h-4" strokeWidth={2.2} />
              <span>
                {t('addToCart')} · {numLabel}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
