import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Camera, ChevronRight, Eye, Home, Lock, Search, Share2, ShoppingBag, X } from 'lucide-react';
import type { Album, LicenseType, PhotoItem } from '../types';
import { ProtectedPhoto } from './ProtectedPhoto';

interface AlbumShowcaseProps {
  albums: Album[];
  photos: PhotoItem[];
  isDedicatedPage?: boolean;
  onGoHome?: () => void;
  onOpenAlbumsPage?: () => void;
  onSelectAlbum: (album: Album) => void;
  onShareAlbum: (album: Album) => void;
  onInspectPhoto: (photo: PhotoItem) => void;
  onAddPhotoToCart: (photo: PhotoItem, licenseType: LicenseType) => void;
}

interface MatchedPhotoEntry {
  photo: PhotoItem;
  album: Album;
  numCode: string;
  rank: number;
}

function getPhotoMatchRank(photo: PhotoItem, numCode: string, rawQuery: string): number | null {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return null;

  const clean = q.replace(/^#/, '').trim();
  const isDigits = /^\d+$/.test(clean);
  const codeLower = numCode.toLowerCase();

  if (clean && (codeLower === clean || (isDigits && Number(numCode) === Number(clean)))) {
    return 0;
  }
  if (clean && codeLower.includes(clean)) {
    return 1;
  }
  if (
    photo.title.toLowerCase().includes(q) ||
    photo.filename.toLowerCase().includes(q)
  ) {
    return 2;
  }
  return null;
}

export const AlbumShowcase: React.FC<AlbumShowcaseProps> = ({
  albums,
  photos,
  isDedicatedPage = false,
  onGoHome,
  onOpenAlbumsPage,
  onSelectAlbum,
  onShareAlbum,
  onInspectPhoto,
  onAddPhotoToCart,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('Tümü');
  const [searchQuery, setSearchQuery] = useState('');
  const [showAllMatchedPhotos, setShowAllMatchedPhotos] = useState(false);

  const categories = ['Tümü', '2026 Yılı'];

  const { photoCountByAlbum, photoNumById } = useMemo(() => {
    const countMap = new Map<string, number>();
    const numMap = new Map<string, string>();
    for (const p of photos) {
      const nextCount = (countMap.get(p.albumId) || 0) + 1;
      countMap.set(p.albumId, nextCount);
      numMap.set(p.id, p.photoNumber || String(nextCount).padStart(3, '0'));
    }
    return { photoCountByAlbum: countMap, photoNumById: numMap };
  }, [photos]);

  const albumById = useMemo(() => {
    const map = new Map<string, Album>();
    for (const alb of albums) {
      map.set(alb.id, alb);
    }
    return map;
  }, [albums]);

  const matchesCategory = (album: Album) =>
    selectedCategory === 'Tümü' ||
    (selectedCategory === '2026 Yılı' &&
      (album.shootDate.includes('2026') || album.createdAt.startsWith('2026')));

  const matchedPhotoAlbumIds = useMemo(() => {
    const q = searchQuery.trim();
    const ids = new Set<string>();
    if (!q) return ids;
    for (const photo of photos) {
      const numCode = photoNumById.get(photo.id) || '';
      if (getPhotoMatchRank(photo, numCode, q) !== null) {
        ids.add(photo.albumId);
      }
    }
    return ids;
  }, [photos, photoNumById, searchQuery]);

  const matchedPhotos = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [] as MatchedPhotoEntry[];

    const results: MatchedPhotoEntry[] = [];
    for (const photo of photos) {
      const album = albumById.get(photo.albumId);
      if (!album || !matchesCategory(album) || album.visibility === 'pin') continue;
      const numCode = photoNumById.get(photo.id) || '';
      const rank = getPhotoMatchRank(photo, numCode, q);
      if (rank !== null) {
        results.push({ photo, album, numCode, rank });
      }
    }

    return results.sort((a, b) => a.rank - b.rank);
  }, [photos, albumById, photoNumById, searchQuery, selectedCategory]);

  const filteredAlbums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return albums.filter((album) => {
      const catMatch = matchesCategory(album);
      const searchMatch =
        !q ||
        album.title.toLowerCase().includes(q) ||
        album.description.toLowerCase().includes(q) ||
        album.location.toLowerCase().includes(q) ||
        album.category.toLowerCase().includes(q) ||
        (album.homeTeam || '').toLowerCase().includes(q) ||
        (album.awayTeam || '').toLowerCase().includes(q) ||
        matchedPhotoAlbumIds.has(album.id);
      return catMatch && searchMatch;
    });
  }, [albums, selectedCategory, searchQuery, matchedPhotoAlbumIds]);

  const isSearching = searchQuery.trim().length > 0;

  return (
    <section id="albumler" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 lg:py-16">
      {isDedicatedPage && onGoHome && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-zinc-800/80">
          <nav aria-label="Sayfa konumu" className="flex items-center gap-1.5 text-xs sm:text-sm text-zinc-400">
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1 text-zinc-400 hover:text-white transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5 text-[#F2B705]" />
              <span>Ana Sayfa</span>
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-600" />
            <span className="text-[#F2B705] font-semibold">Albümler</span>
          </nav>

          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-800 bg-[#121214] text-xs font-semibold text-zinc-200 hover:border-[#F2B705] hover:text-[#F2B705] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Ana Sayfaya Dön</span>
          </button>
        </div>
      )}

      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 sm:pb-8 border-b border-zinc-800/80">
        <div>
          <h2 className="font-display text-2xl sm:text-3xl lg:text-4xl font-bold text-white tracking-tight text-balance">
            {isDedicatedPage ? 'Tüm Fotoğraf Albümleri' : 'Albümler'}
          </h2>
          <p className="mt-1 text-xs sm:text-sm text-zinc-400">
            Albüm adı, takım veya fotoğraf numeratörü (<span className="font-mono text-[#F2B705]">#001</span>) ile arayın; bir albüme tıkladığınızda özel albüm sayfasında açılır.
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full lg:w-auto">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setShowAllMatchedPhotos(false);
              }}
              placeholder="Albüm ve fotoğraf ara (#001)"
              aria-label="Albüm ve fotoğraf ara"
              className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-[#121214] border border-zinc-800 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[#F2B705] transition-colors"
            />
            {isSearching && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setShowAllMatchedPhotos(false);
                }}
                aria-label="Aramayı temizle"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-400 hover:text-white transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!isDedicatedPage && onOpenAlbumsPage && (
            <button
              type="button"
              onClick={onOpenAlbumsPage}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#F2B705]/50 bg-[#F2B705]/10 text-xs font-bold text-[#F2B705] hover:bg-[#F2B705]/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Albümler Sayfasında Aç</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Category segmented filter bar */}
      <div className="mt-5 sm:mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-[#121214] border border-zinc-800 w-fit max-w-full">
          {categories.map((category) => {
            const active = selectedCategory === category;
            return (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#F2B705] text-[#050505]'
                    : 'text-zinc-400 hover:text-white'
                }`}
              >
                {category}
              </button>
            );
          })}
        </div>

        {isSearching && (
          <div className="text-xs text-zinc-400">
            <span className="font-mono font-bold text-[#F2B705]">{matchedPhotos.length}</span> fotoğraf ·{' '}
            <span className="font-mono font-bold text-white">{filteredAlbums.length}</span> albüm bulundu
          </div>
        )}
      </div>

      {/* Matched Photos by Numerator / Filename */}
      {isSearching && matchedPhotos.length > 0 && (
        <div className="mt-8">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#F2B705]" />
              <h3 className="font-display text-lg font-bold text-white">
                Bulunan Fotoğraflar
              </h3>
              <span className="px-2 py-0.5 rounded-md bg-zinc-900 border border-zinc-800 font-mono text-[11px] font-bold text-[#F2B705] tabular-nums">
                {matchedPhotos.length}
              </span>
            </div>
            {matchedPhotos.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllMatchedPhotos((prev) => !prev)}
                className="text-xs font-semibold text-[#F2B705] hover:underline cursor-pointer"
              >
                {showAllMatchedPhotos
                  ? 'Daha Az Göster'
                  : `Tümünü Göster (${matchedPhotos.length})`}
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 min-[440px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {(showAllMatchedPhotos ? matchedPhotos : matchedPhotos.slice(0, 12)).map(
              ({ photo, album, numCode }) => {
              const numLabel = `#${numCode}`;
              return (
                <article
                  key={`match-${photo.id}`}
                  className="group rounded-2xl border border-zinc-800 bg-[#121214] overflow-hidden flex flex-col hover:border-[#F2B705]/60 transition-colors"
                >
                  <div
                    onClick={() => onInspectPhoto(photo)}
                    className="relative aspect-[4/3] w-full overflow-hidden cursor-pointer bg-zinc-950"
                  >
                    <ProtectedPhoto
                      src={photo.previewUrl}
                      alt={`${album.title} · Fotoğraf ${numLabel}`}
                      watermarkConfig={album.watermarkConfig}
                      isPreWatermarked={!photo.isSeedAsset}
                      maxEdge={460}
                      numeratorLabel={numLabel}
                      className="w-full h-full"
                      imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                    />
                    <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/85 backdrop-blur-sm border border-[#F2B705]/50 font-mono text-[11px] font-bold text-[#F2B705] tabular-nums pointer-events-none">
                      {numLabel}
                    </div>
                  </div>

                  <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onSelectAlbum(album)}
                        className="text-xs font-bold text-white hover:text-[#F2B705] transition-colors truncate block w-full text-left cursor-pointer"
                      >
                        {album.title}
                      </button>
                      {(album.homeTeam || album.awayTeam) && (
                        <p className="mt-0.5 text-[11px] text-zinc-400 truncate">
                          {album.homeTeam || ''} {album.homeScore || '-'}-{album.awayScore || '-'} {album.awayTeam || ''}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-zinc-800/80">
                      <button
                        type="button"
                        onClick={() => onInspectPhoto(photo)}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-300 hover:text-white cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Önizle</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onAddPhotoToCart(photo, 'web')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F2B705] text-[#050505] text-xs font-bold hover:bg-[#FFD02F] transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>Sepete Ekle</span>
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* Album grid */}
      {filteredAlbums.length === 0 ? (
        <div className="mt-10 p-12 rounded-2xl border border-zinc-800 bg-[#121214] text-center">
          <p className="text-base font-semibold text-white">Eşleşen albüm veya fotoğraf bulunamadı</p>
          <p className="mt-2 text-sm text-zinc-400">
            Arama terimini temizleyerek mevcut albümleri yeniden görüntüleyebilirsiniz.
          </p>
          {isSearching && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="mt-4 px-4 py-2 rounded-xl bg-[#F2B705] text-[#050505] text-xs font-bold hover:bg-[#FFD02F] transition-colors cursor-pointer"
            >
              Aramayı Temizle
            </button>
          )}
        </div>
      ) : (
        <div className="mt-8">
          {isSearching && matchedPhotos.length > 0 && (
            <h3 className="font-display text-lg font-bold text-white mb-4">
              Eşleşen Albümler
            </h3>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filteredAlbums.map((album) => {
              const count = photoCountByAlbum.get(album.id) || 0;
              const firstPhoto = photos.find((p) => p.albumId === album.id);
              const coverSrc = firstPhoto ? firstPhoto.previewUrl : album.coverUrl;
              const isPreWatermarked = firstPhoto ? !firstPhoto.isSeedAsset : false;

              return (
                <article
                  key={album.id}
                  className="group rounded-2xl border border-zinc-800 bg-[#121214] overflow-hidden flex flex-col transition-colors hover:border-zinc-700"
                >
                  <div
                    onClick={() => onSelectAlbum(album)}
                    className="relative aspect-[4/3] w-full overflow-hidden cursor-pointer bg-zinc-950"
                  >
                    <ProtectedPhoto
                      src={coverSrc}
                      alt={album.title}
                      watermarkConfig={album.watermarkConfig}
                      isPreWatermarked={isPreWatermarked}
                      maxEdge={520}
                      className="w-full h-full"
                      imgClassName="transition-transform duration-300 group-hover:scale-[1.03]"
                    />

                    {/* Top bar: PIN lock (left) & photo count (top-right) */}
                    <div className="absolute top-3 inset-x-3 flex items-center justify-between gap-2 pointer-events-none">
                      <div>
                        {album.visibility === 'pin' && (
                          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/80 backdrop-blur-sm border border-zinc-700 text-xs font-medium text-[#F2B705]">
                            <Lock className="w-3.5 h-3.5" />
                            <span>Şifreli Albüm</span>
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-black/85 backdrop-blur-sm border border-zinc-700/80 text-xs font-semibold text-white">
                        <Camera className="w-3.5 h-3.5 text-[#F2B705]" />
                        <span className="tabular-nums">{count} Fotoğraf</span>
                      </div>
                    </div>

                    {/* Bottom scoreboard reserved area: Home Team | Score | Away Team */}
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/75 to-transparent pt-8 pb-2.5 px-3 pointer-events-none">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 rounded-lg border border-zinc-700/70 bg-black/75 backdrop-blur-sm px-3 py-1.5">
                        <span
                          className={`text-xs font-bold uppercase tracking-wide truncate ${
                            album.homeTeam ? 'text-white' : 'text-zinc-400'
                          }`}
                        >
                          {album.homeTeam || 'Takım 1'}
                        </span>
                        <span className="px-2.5 py-0.5 rounded bg-[#F2B705]/15 border border-[#F2B705]/45 font-mono text-xs font-bold text-[#F2B705] tabular-nums whitespace-nowrap">
                          {album.homeScore || '-'}-{album.awayScore || '-'}
                        </span>
                        <span
                          className={`text-xs font-bold uppercase tracking-wide truncate text-right ${
                            album.awayTeam ? 'text-white' : 'text-zinc-400'
                          }`}
                        >
                          {album.awayTeam || 'Takım 2'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400">
                      <span className="text-[#F2B705] font-medium">Futbol</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{count} Fotoğraf</span>
                    </div>

                    <div className="mt-4 pt-4 border-t border-zinc-800/80 flex items-center justify-between gap-4">
                      <button
                        type="button"
                        onClick={() => onShareAlbum(album)}
                        aria-label={`${album.title} albümünü paylaş`}
                        title="Albüm bağlantısını paylaş"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-700 text-xs font-medium text-zinc-300 hover:text-[#F2B705] hover:border-[#F2B705] transition-colors cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Paylaş</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectAlbum(album)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#F2B705] text-[#050505] text-xs font-bold hover:bg-[#FFD02F] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Albümü Aç</span>
                        <ArrowUpRight className="w-3.5 h-3.5" strokeWidth={2.2} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
