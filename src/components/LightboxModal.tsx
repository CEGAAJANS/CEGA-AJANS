import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ShieldCheck, ShoppingBag, X } from 'lucide-react';
import type { Album, LicenseType, PhotoItem } from '../types';
import { ProtectedPhoto } from './ProtectedPhoto';

interface LightboxModalProps {
  photo: PhotoItem | null;
  album?: Album;
  allPhotos: PhotoItem[];
  onClose: () => void;
  onNavigate: (photo: PhotoItem) => void;
  onAddToCart: (photo: PhotoItem, licenseType: LicenseType) => void;
}

export const LightboxModal: React.FC<LightboxModalProps> = ({
  photo,
  album,
  allPhotos,
  onClose,
  onNavigate,
  onAddToCart,
}) => {
  const [licenseType, setLicenseType] = useState<LicenseType>('web');

  useEffect(() => {
    if (!photo) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && allPhotos.length > 1) {
        const idx = allPhotos.findIndex((p) => p.id === photo.id);
        const next = allPhotos[(idx + 1) % allPhotos.length];
        if (next) onNavigate(next);
      }
      if (e.key === 'ArrowLeft' && allPhotos.length > 1) {
        const idx = allPhotos.findIndex((p) => p.id === photo.id);
        const prev = allPhotos[(idx - 1 + allPhotos.length) % allPhotos.length];
        if (prev) onNavigate(prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photo, allPhotos, onClose, onNavigate]);

  if (!photo) return null;

  const currentIdx = allPhotos.findIndex((p) => p.id === photo.id);
  const numCode = photo.photoNumber || String(Math.max(1, currentIdx + 1)).padStart(3, '0');
  const numLabel = `#${numCode}`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Fotoğraf ${numLabel}`}
      className="fixed inset-0 z-50 bg-black/92 backdrop-blur-md flex items-center justify-center p-3 sm:p-4 lg:p-8"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-6xl max-h-[92vh] rounded-2xl border border-zinc-800 bg-[#0D0D0F] overflow-y-auto lg:overflow-hidden grid grid-cols-1 lg:grid-cols-12"
      >
        {/* Left: Watermarked preview canvas */}
        <div className="lg:col-span-8 relative bg-[#050505] flex items-center justify-center min-h-[240px] sm:min-h-[320px] lg:min-h-[580px]">
          <ProtectedPhoto
            src={photo.previewUrl}
            alt={`Fotoğraf ${numLabel}`}
            watermarkConfig={album?.watermarkConfig}
            isPreWatermarked={!photo.isSeedAsset}
            maxEdge={1400}
            numeratorLabel={numLabel}
            className="w-full h-full max-h-[45vh] sm:max-h-[55vh] lg:max-h-[75vh]"
            imgClassName="object-contain"
          />

          {allPhotos.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Önceki fotoğraf"
                onClick={() => {
                  const prev = allPhotos[(currentIdx - 1 + allPhotos.length) % allPhotos.length];
                  if (prev) onNavigate(prev);
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 rounded-xl bg-black/80 border border-zinc-700 text-white hover:border-[#F2B705] hover:text-[#F2B705] cursor-pointer"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <button
                type="button"
                aria-label="Sonraki fotoğraf"
                onClick={() => {
                  const next = allPhotos[(currentIdx + 1) % allPhotos.length];
                  if (next) onNavigate(next);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 rounded-xl bg-black/80 border border-zinc-700 text-white hover:border-[#F2B705] hover:text-[#F2B705] cursor-pointer"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            </>
          )}
        </div>

        {/* Right: Metadata & Licensing */}
        <div className="lg:col-span-4 p-6 lg:p-7 border-t lg:border-t-0 lg:border-l border-zinc-800 flex flex-col justify-between overflow-y-auto">
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[#F2B705] font-mono tabular-nums">
                  {album?.title || 'CegaAjans Foto'} · {numLabel}
                </p>
                <h2 className="mt-1 font-display text-xl font-bold text-white">
                  Fotoğraf {numLabel}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Önizlemeyi kapat"
                className="p-2 rounded-lg border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-600 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-4 flex items-start gap-2 text-xs text-zinc-400">
              <ShieldCheck className="w-4 h-4 text-[#F2B705] shrink-0 mt-0.5" />
              <span>
                Tüm telif hakları <strong className="text-zinc-200">Cemil Garip &amp; Tandoğan Garip</strong>&apos;e
                aittir. Yapay zeka ile düzenleme veya filigran kaldırma yasaktır; temiz orijinal teslimat
                talep sonrası yapılır.
              </span>
            </div>

            {/* License selection */}
            <div className="mt-6 pt-5 border-t border-zinc-800">
              <p className="text-xs font-semibold text-zinc-300 mb-3">Lisans Türü Seçin</p>
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => setLicenseType('web')}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    licenseType === 'web'
                      ? 'border-[#F2B705] bg-[#F2B705]/10'
                      : 'border-zinc-800 bg-[#121214] hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">Web &amp; Sosyal Medya</span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    Dijital mecralar ve kurumsal web kullanımı için tam çözünürlüklü JPEG.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setLicenseType('commercial')}
                  className={`w-full text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                    licenseType === 'commercial'
                      ? 'border-[#F2B705] bg-[#F2B705]/10'
                      : 'border-zinc-800 bg-[#121214] hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold text-white">Ticari Baskı &amp; Reklam</span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">
                    Billboard, dergi, katalog baskısı ve global reklam kampanyaları.
                  </p>
                </button>
              </div>
            </div>
          </div>

          <div className="mt-6 pt-5 border-t border-zinc-800">
            <button
              type="button"
              onClick={() => {
                onAddToCart(photo, licenseType);
                onClose();
              }}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#F2B705] text-[#050505] text-sm font-bold hover:bg-[#FFD02F] transition-colors cursor-pointer"
            >
              <ShoppingBag className="w-4 h-4" strokeWidth={2.2} />
              <span>Sepete Ekle</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
