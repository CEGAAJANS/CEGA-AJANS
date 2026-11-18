import React, { useMemo } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Album, PhotoItem, WatermarkConfig } from '../types';
import { ProtectedPhoto } from './ProtectedPhoto';

interface HeroSectionProps {
  albums: Album[];
  photos: PhotoItem[];
  albumCount: number;
  photoCount: number;
  watermarkConfig: WatermarkConfig;
  onExploreAlbums: () => void;
  onSelectAlbum: (album: Album) => void;
}

export const HeroSection: React.FC<HeroSectionProps> = ({
  albums,
  photos,
  albumCount,
  photoCount,
  watermarkConfig,
  onExploreAlbums,
  onSelectAlbum,
}) => {
  const collageTiles = useMemo(() => {
    return albums.slice(0, 4).map((album) => {
      const latestPhoto = photos.find((p) => p.albumId === album.id);
      return {
        album,
        src: latestPhoto ? latestPhoto.previewUrl : album.coverUrl,
        isPreWatermarked: latestPhoto ? !latestPhoto.isSeedAsset : false,
        watermark: album.watermarkConfig || watermarkConfig,
      };
    });
  }, [albums, photos, watermarkConfig]);

  return (
    <section id="top" className="border-b border-zinc-800/80 bg-[#050505]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-8 sm:pt-6 sm:pb-9 lg:pt-7 lg:pb-11">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-stretch">
          {/* Left editorial column */}
          <div className="lg:col-span-6 flex flex-col justify-center py-1 min-w-0">
            <div>
              <p className="text-sm font-medium text-[#F2B705] tracking-wide mb-2.5 sm:mb-3">
                CegaAjans
              </p>
              <h1
                className="font-display font-bold text-white tracking-tight text-balance leading-[1.1] break-words"
                style={{ fontSize: 'clamp(1.85rem, 3.8vw, 3.35rem)' }}
              >
                Sahadan Unutulmaz Kareler
              </h1>
              <p className="mt-3.5 sm:mt-5 text-sm sm:text-base text-zinc-300 leading-relaxed max-w-xl">
                Filigransız fotoğraflarınız için, istediğiniz fotoğrafı sepete ekleyip istediğiniz
                platform üzerinden bizimle iletişime geçebilirsiniz.
              </p>

              <div className="mt-5 sm:mt-7 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={onExploreAlbums}
                  className="inline-flex items-center gap-2.5 px-5 py-3 rounded-xl bg-[#F2B705] text-[#050505] text-sm font-bold hover:bg-[#FFD02F] transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F2B705]"
                >
                  <span>Albümleri Keşfet</span>
                  <ArrowRight className="w-4 h-4" strokeWidth={2.2} />
                </button>

                <div className="inline-flex items-center rounded-xl border border-zinc-800/90 bg-[#0D0D0F] divide-x divide-zinc-800">
                  <div className="flex items-center gap-2 px-3.5 py-2.5">
                    <span className="font-mono text-sm sm:text-base font-bold text-white tabular-nums">
                      {albumCount}
                    </span>
                    <span className="text-[11px] sm:text-xs text-zinc-400 whitespace-nowrap">
                      Toplam Albüm
                    </span>
                  </div>
                  <div className="flex items-center gap-2 px-3.5 py-2.5">
                    <span className="font-mono text-sm sm:text-base font-bold text-[#F2B705] tabular-nums">
                      {photoCount}
                    </span>
                    <span className="text-[11px] sm:text-xs text-zinc-400 whitespace-nowrap">
                      Toplam Fotoğraf
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right dynamic album collage column */}
          <div className="lg:col-span-6 flex min-w-0">
            <div className="w-full min-h-[220px] sm:min-h-[300px] lg:min-h-[360px] rounded-2xl border border-zinc-800 overflow-hidden bg-[#0A0A0B] p-1.5">
              {collageTiles.length === 0 ? (
                <ProtectedPhoto
                  src="/src/assets/images/hero_studio_camera_1794814741059.jpg"
                  alt="CegaAjans Foto"
                  watermarkConfig={watermarkConfig}
                  className="w-full h-full rounded-xl"
                  imgClassName="lg:h-full object-cover"
                />
              ) : collageTiles.length === 1 ? (
                <button
                  type="button"
                  onClick={() => onSelectAlbum(collageTiles[0].album)}
                  aria-label={collageTiles[0].album.title}
                  className="w-full h-full rounded-xl overflow-hidden block cursor-pointer group"
                >
                  <ProtectedPhoto
                    src={collageTiles[0].src}
                    alt={collageTiles[0].album.title}
                    watermarkConfig={collageTiles[0].watermark}
                    isPreWatermarked={collageTiles[0].isPreWatermarked}
                    className="w-full h-full"
                    imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                  />
                </button>
              ) : collageTiles.length === 2 ? (
                <div className="grid grid-cols-2 gap-1.5 w-full h-full">
                  {collageTiles.map((tile) => (
                    <button
                      key={tile.album.id}
                      type="button"
                      onClick={() => onSelectAlbum(tile.album)}
                      aria-label={tile.album.title}
                      className="w-full h-full rounded-xl overflow-hidden block cursor-pointer group"
                    >
                      <ProtectedPhoto
                        src={tile.src}
                        alt={tile.album.title}
                        watermarkConfig={tile.watermark}
                        isPreWatermarked={tile.isPreWatermarked}
                        className="w-full h-full"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    </button>
                  ))}
                </div>
              ) : collageTiles.length === 3 ? (
                <div className="grid grid-cols-2 grid-rows-2 gap-1.5 w-full h-full">
                  <button
                    type="button"
                    onClick={() => onSelectAlbum(collageTiles[0].album)}
                    aria-label={collageTiles[0].album.title}
                    className="row-span-2 w-full h-full rounded-xl overflow-hidden block cursor-pointer group"
                  >
                    <ProtectedPhoto
                      src={collageTiles[0].src}
                      alt={collageTiles[0].album.title}
                      watermarkConfig={collageTiles[0].watermark}
                      isPreWatermarked={collageTiles[0].isPreWatermarked}
                      className="w-full h-full"
                      imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                    />
                  </button>
                  {collageTiles.slice(1).map((tile) => (
                    <button
                      key={tile.album.id}
                      type="button"
                      onClick={() => onSelectAlbum(tile.album)}
                      aria-label={tile.album.title}
                      className="w-full h-full rounded-xl overflow-hidden block cursor-pointer group"
                    >
                      <ProtectedPhoto
                        src={tile.src}
                        alt={tile.album.title}
                        watermarkConfig={tile.watermark}
                        isPreWatermarked={tile.isPreWatermarked}
                        className="w-full h-full"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    </button>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 grid-rows-2 gap-1.5 w-full h-full">
                  {collageTiles.map((tile) => (
                    <button
                      key={tile.album.id}
                      type="button"
                      onClick={() => onSelectAlbum(tile.album)}
                      aria-label={tile.album.title}
                      className="w-full h-full rounded-xl overflow-hidden block cursor-pointer group"
                    >
                      <ProtectedPhoto
                        src={tile.src}
                        alt={tile.album.title}
                        watermarkConfig={tile.watermark}
                        isPreWatermarked={tile.isPreWatermarked}
                        className="w-full h-full"
                        imgClassName="transition-transform duration-300 group-hover:scale-[1.04]"
                      />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

      </div>
    </section>
  );
};
