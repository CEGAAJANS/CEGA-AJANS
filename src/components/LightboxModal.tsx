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
import { useKtffPlayersContext } from './PlayerLookupContext';
import { splitTextWithMatchedPlayers, type KtffPlayerRecord } from '../utils/ktffPlayers';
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
  const { players, openPlayerRecord } = useKtffPlayersContext();
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const isOpen = Boolean(photo);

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

  const matchedPhotoPlayers = useMemo<KtffPlayerRecord[]>(() => {
    if (!photo || players.length === 0) return [];
    const corpus = [photo.title, photo.filename, album?.title, album?.description]
      .filter(Boolean)
      .join(' ');
    if (!corpus) return [];
    const seen = new Set<string>();
    const out: KtffPlayerRecord[] = [];
    for (const seg of splitTextWithMatchedPlayers(corpus, players)) {
      if (seg.type === 'player' && !seen.has(seg.record.id)) {
        seen.add(seg.record.id);
        out.push(seg.record);
      }
    }
    return out;
  }, [photo, album?.title, album?.description, players]);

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

  // Lock background page scroll cleanly across mobile (iOS/Android) & desktop while lightbox is open
  useEffect(() => {
    if (!isOpen) return;
    const scrollY = window.scrollY;
    const html = document.documentElement;
    const body = document.body;

    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPosition = body.style.position;
    const prevBodyTop = body.style.top;
    const prevBodyLeft = body.style.left;
    const prevBodyRight = body.style.right;
    const prevBodyWidth = body.style.width;

    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.top = `-${scrollY}px`;
    body.style.left = '0';
    body.style.right = '0';
    body.style.width = '100%';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.position = prevBodyPosition;
      body.style.top = prevBodyTop;
      body.style.left = prevBodyLeft;
      body.style.right = prevBodyRight;
      body.style.width = prevBodyWidth;
      window.scrollTo({ top: scrollY, behavior: 'instant' as ScrollBehavior });
    };
  }, [isOpen]);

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
      className="fixed inset-0 z-50 overflow-hidden overscroll-none bg-black/92 flex items-center justify-center p-2.5 sm:p-4 lg:p-8"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-6xl max-h-[92dvh] my-auto rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] overflow-hidden"
      >
        {/* Top-right close button (pinned at top-right corner across mobile & desktop) */}
        <button
          type="button"
          onClick={onClose}
          aria-label="Önizlemeyi kapat"
          className="absolute top-3 right-3 sm:top-4 sm:right-4 lg:top-5 lg:right-5 z-40 w-10 h-10 rounded-xl bg-black/85 hover:bg-black border border-white/25 text-white lg:bg-zinc-50 lg:dark:bg-[#222530] lg:border-zinc-200 lg:dark:border-zinc-700/80 lg:text-zinc-600 lg:dark:text-zinc-300 lg:hover:bg-zinc-100 lg:dark:hover:bg-[#2A2E3B] lg:hover:text-zinc-950 lg:dark:hover:text-white lg:hover:border-zinc-400 lg:dark:hover:border-zinc-500 transition-colors flex items-center justify-center shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="max-h-[92dvh] overflow-y-auto overscroll-contain lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Left: Watermarked preview canvas */}
        <div
          onTouchStart={(e) => {
            const touch = e.touches[0];
            touchStartRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
          }}
          onTouchEnd={(e) => {
            const start = touchStartRef.current;
            touchStartRef.current = null;
            if (!start || allPhotos.length <= 1) return;
            const touch = e.changedTouches[0];
            if (!touch) return;
            const deltaX = touch.clientX - start.x;
            const deltaY = touch.clientY - start.y;
            if (Math.abs(deltaX) > 45 && Math.abs(deltaX) > Math.abs(deltaY) * 1.2) {
              if (deltaX < 0) goNext();
              else goPrev();
            }
          }}
          className="lg:col-span-8 relative bg-[#050505] flex items-center justify-center h-[42vh] sm:h-[52vh] lg:h-[76vh] min-h-[240px] select-none overflow-hidden touch-pan-y"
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

          <div className="absolute top-3 left-3 z-20 px-3 py-1 rounded-full bg-black/72 border border-white/25 font-mono text-xs font-extrabold tracking-tight text-white tabular-nums pointer-events-none">
            {numLabel}
          </div>

          {allPhotos.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Önceki fotoğraf"
                onClick={goPrev}
                className="absolute left-3 sm:left-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-xl bg-black/85 border border-white/20 text-white hover:bg-accent hover:text-accent-fg hover:border-accent transition-colors duration-150 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Sonraki fotoğraf"
                onClick={goNext}
                className="absolute right-3 sm:right-4 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-xl bg-black/85 border border-white/20 text-white hover:bg-accent hover:text-accent-fg hover:border-accent transition-colors duration-150 flex items-center justify-center cursor-pointer focus-visible:outline-2 focus-visible:outline-accent"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {/* Right: Innovative editorial studio inspection & cart panel */}
        <div className="lg:col-span-4 relative flex flex-col justify-between border-t lg:border-t-0 lg:border-l border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-[#181A22] lg:max-h-[92dvh] lg:overflow-y-auto overscroll-contain">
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
            <div className="min-w-0 lg:pr-12">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-300">
                <span className="font-semibold text-accent truncate max-w-[200px]">
                  {album?.category || 'CegaAjans'}
                </span>
                {album?.title && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="truncate max-w-[220px]">{album.title}</span>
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

              {matchedPhotoPlayers.length > 0 && (
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {matchedPhotoPlayers.map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => openPlayerRecord(pl)}
                      title="Oyuncu Lisans & Transfer Kartını Aç"
                      className="inline-flex items-center px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[11px] font-bold text-[var(--accent-text)] hover:border-[var(--accent)] cursor-pointer"
                    >
                      {pl.fullName}
                    </button>
                  ))}
                </div>
              )}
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
                          className={`relative aspect-[4/3] rounded-lg overflow-hidden cursor-pointer transition-colors duration-150 ${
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
              className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-accent text-accent-fg text-sm font-bold hover:bg-accent-hover transition-colors duration-150 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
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
    </div>
  );
};
