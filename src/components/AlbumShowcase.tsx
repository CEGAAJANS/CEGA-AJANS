import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Home,
  Lock,
  Search,
  Share2,
  ShoppingBag,
  X,
} from 'lucide-react';
import type { Album, LicenseType, PhotoItem } from '../types';
import { ALBUM_LEAGUE_CATEGORIES, KTFF_LEAGUES, findKtffTeamLogo } from '../data/ktffStaticData';
import { formatAlbumDateTr, searchPhotosAcrossSupabase } from '../data/supabaseCms';
import { ProtectedPhoto } from './ProtectedPhoto';
import { TeamLogo } from './TeamLogo';
import { LeagueLogoBadge } from './LeagueSelectDropdown';
import { useLanguage } from '../lib/i18n';

interface AlbumShowcaseProps {
  albums: Album[];
  photos: PhotoItem[];
  loading?: boolean;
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
}

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

function isAlbumWithinLastMonth(album: Album, nowMs = Date.now()): boolean {
  const candidates = [album.createdAt, album.shootDate];
  for (const raw of candidates) {
    if (!raw) continue;
    const ts = Date.parse(raw);
    if (Number.isFinite(ts)) {
      return ts >= nowMs - THIRTY_DAYS_MS;
    }
  }
  return false;
}

export const AlbumShowcase: React.FC<AlbumShowcaseProps> = React.memo(({
  albums,
  photos,
  loading = false,
  isDedicatedPage = false,
  onGoHome,
  onOpenAlbumsPage,
  onSelectAlbum,
  onShareAlbum,
  onInspectPhoto,
  onAddPhotoToCart,
}) => {
  const { lang, t } = useLanguage();
  const [selectedCategory, setSelectedCategory] = useState<string>('Tümü');
  const [leagueMenuOpen, setLeagueMenuOpen] = useState(false);
  const leagueMenuRef = useRef<HTMLDivElement>(null);
  const carouselRef = useRef<HTMLDivElement>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [remoteMatchedPhotos, setRemoteMatchedPhotos] = useState<PhotoItem[]>([]);
  const [searchingRemote, setSearchingRemote] = useState(false);
  const [showAllMatchedPhotos, setShowAllMatchedPhotos] = useState(false);

  const isSearching = searchQuery.trim().length > 0;
  const showRecentOnly = !isDedicatedPage && !isSearching;

  const scopedAlbums = useMemo(() => {
    if (!showRecentOnly) return albums;
    const nowMs = Date.now();
    return albums.filter((alb) => isAlbumWithinLastMonth(alb, nowMs));
  }, [albums, showRecentOnly]);

  const scrollCarousel = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 380, behavior: 'smooth' });
  };

  useEffect(() => {
    if (!leagueMenuOpen) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (leagueMenuRef.current && !leagueMenuRef.current.contains(event.target as Node)) {
        setLeagueMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setLeagueMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [leagueMenuOpen]);

  const categories = useMemo(() => {
    const set = new Set<string>(['Tümü', ...ALBUM_LEAGUE_CATEGORIES]);
    for (const alb of scopedAlbums) {
      const cat = (alb.category || '').trim();
      if (cat && !Array.from(set).some((item) => item.toLowerCase() === cat.toLowerCase())) {
        set.add(cat);
      }
    }
    return Array.from(set);
  }, [scopedAlbums]);

  const resolveLeagueSlug = (categoryName: string): string | undefined => {
    const trimmed = categoryName.trim();
    if (!trimmed || trimmed.toLowerCase() === 'tümü') return 'all';
    return KTFF_LEAGUES.find(
      (league) => league.name.toLowerCase() === trimmed.toLowerCase()
    )?.slug;
  };

  const albumCountByCategory = useMemo(() => {
    const map = new Map<string, number>();
    map.set('tümü', scopedAlbums.length);
    for (const alb of scopedAlbums) {
      const key = (alb.category || '').trim().toLowerCase();
      if (key) {
        map.set(key, (map.get(key) || 0) + 1);
      }
    }
    return map;
  }, [scopedAlbums]);

  const photoCountByAlbum = useMemo(() => {
    const countMap = new Map<string, number>();
    for (const alb of albums) {
      if (typeof alb.photoCount === 'number' && alb.photoCount > 0) {
        countMap.set(alb.id, alb.photoCount);
      }
    }
    for (const p of photos) {
      const current = countMap.get(p.albumId) || 0;
      const loaded = photos.filter((item) => item.albumId === p.albumId).length;
      if (loaded > current) {
        countMap.set(p.albumId, loaded);
      }
    }
    return countMap;
  }, [albums, photos]);

  const albumById = useMemo(() => {
    const map = new Map<string, Album>();
    for (const alb of albums) {
      map.set(alb.id, alb);
    }
    return map;
  }, [albums]);

  // Live Supabase photo search by code (#0425) or original_filename
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setRemoteMatchedPhotos([]);
      setSearchingRemote(false);
      return;
    }

    let cancelled = false;
    setSearchingRemote(true);
    const timer = window.setTimeout(async () => {
      try {
        const found = await searchPhotosAcrossSupabase(q);
        if (!cancelled) {
          setRemoteMatchedPhotos(found);
        }
      } finally {
        if (!cancelled) setSearchingRemote(false);
      }
    }, 240);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery]);

  const matchesCategory = (album: Album) => {
    if (selectedCategory === 'Tümü') return true;
    return (album.category || '').trim().toLowerCase() === selectedCategory.trim().toLowerCase();
  };

  const matchedPhotos = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return [] as MatchedPhotoEntry[];

    const results: MatchedPhotoEntry[] = [];
    const seen = new Set<string>();
    const clean = q.toLowerCase().replace(/^#+/, '').trim();

    for (const photo of [...remoteMatchedPhotos, ...photos]) {
      if (seen.has(photo.id)) continue;
      const album = albumById.get(photo.albumId);
      if (!album || album.status === 'draft' || !matchesCategory(album) || album.visibility === 'pin') {
        continue;
      }

      const rawCode = (photo.code || photo.photoNumber || '').replace(/^#+/, '');
      const codeLower = rawCode.toLowerCase();
      const fileLower = (photo.filename || '').toLowerCase();
      const titleLower = (photo.title || '').toLowerCase();

      const matched =
        remoteMatchedPhotos.some((r) => r.id === photo.id) ||
        codeLower.includes(clean) ||
        (clean && /^\d+$/.test(clean) && /^\d+$/.test(rawCode) && Number(rawCode) === Number(clean)) ||
        fileLower.includes(q.toLowerCase()) ||
        titleLower.includes(q.toLowerCase());

      if (matched) {
        seen.add(photo.id);
        results.push({
          photo,
          album,
          numCode: rawCode || '0001',
        });
      }
    }

    return results;
  }, [remoteMatchedPhotos, photos, albumById, searchQuery, selectedCategory]);

  const matchedPhotoAlbumIds = useMemo(
    () => new Set(matchedPhotos.map((m) => m.album.id)),
    [matchedPhotos]
  );

  const filteredAlbums = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedAlbums.filter((album) => {
      const catMatch = matchesCategory(album);
      const searchMatch =
        !q ||
        album.title.toLowerCase().includes(q) ||
        album.description.toLowerCase().includes(q) ||
        album.category.toLowerCase().includes(q) ||
        (album.homeTeam || '').toLowerCase().includes(q) ||
        (album.awayTeam || '').toLowerCase().includes(q) ||
        matchedPhotoAlbumIds.has(album.id);
      return catMatch && searchMatch;
    });
  }, [scopedAlbums, selectedCategory, searchQuery, matchedPhotoAlbumIds]);

  return (
    <section
      id="albumler"
      className={
        isDedicatedPage
          ? 'site-container py-6 sm:py-8'
          : 'site-container perf-offscreen-section'
      }
    >
      {isDedicatedPage && onGoHome && (
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-5 border-b border-zinc-200 dark:border-zinc-700/80">
          <nav
            aria-label="Sayfa konumu"
            className="flex items-center gap-1.5 text-xs sm:text-sm text-zinc-500 dark:text-zinc-300"
          >
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-300 hover:text-accent transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              <span>{t('navHome')}</span>
            </button>
            <ChevronRight className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500" />
            <span className="text-zinc-950 dark:text-white font-semibold">{t('navAlbums')}</span>
          </nav>

          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#191B22] text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-accent/60 hover:text-accent transition-colors duration-150 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{t('navBackHome')}</span>
          </button>
        </div>
      )}

      <div className="rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-category-bar)] px-3 sm:px-4 py-3 grid grid-cols-[auto_minmax(0,1fr)] lg:flex lg:flex-nowrap items-center gap-2 lg:gap-2.5">
        <h2 className="order-1 h-9 lg:h-[42px] inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 rounded-[9px] bg-[var(--accent)] text-[#090B10] font-display text-[13px] sm:text-[1.02rem] xl:text-[1.08rem] font-extrabold uppercase tracking-[0.04em] shadow-xs shrink-0">
          <Camera className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
          <span className="sm:hidden">
            {t('navAlbums').toLocaleUpperCase(lang === 'en' ? 'en-US' : 'tr-TR')}
          </span>
          <span className="hidden sm:inline">
            {(isDedicatedPage ? t('allPhotoAlbums') : t('matchAlbums')).toLocaleUpperCase(
              lang === 'en' ? 'en-US' : 'tr-TR'
            )}
          </span>
        </h2>

        <div className="order-2 relative w-full min-w-0 lg:w-56 xl:w-72 lg:ml-auto">
          <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[var(--text-muted)] absolute left-2.5 sm:left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setShowAllMatchedPhotos(false);
            }}
            placeholder={t('albumSearchPlaceholder')}
            aria-label={t('albumSearchPlaceholder')}
            className="w-full h-9 lg:h-[42px] py-0 pl-8 sm:pl-10 pr-7 sm:pr-9 rounded-[9px] sm:rounded-[12px] bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-sm placeholder:text-[12.5px] sm:placeholder:text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[var(--accent)] transition-colors"
          />
          {isSearching && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setShowAllMatchedPhotos(false);
              }}
              aria-label={t('close')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--text-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="col-span-2 flex items-center gap-2 lg:contents">
          {/* League category dropdown */}
          <div
            ref={leagueMenuRef}
            className="order-3 relative flex-1 min-w-0 lg:flex-none lg:w-[230px] xl:w-[255px] shrink-0"
          >
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={leagueMenuOpen}
              onClick={() => setLeagueMenuOpen((prev) => !prev)}
              className={`w-full h-9 lg:h-[42px] overflow-hidden flex items-center justify-between gap-2 px-2.5 sm:px-3.5 rounded-[9px] sm:rounded-[12px] bg-[var(--bg-surface)] border text-left transition-colors duration-150 cursor-pointer ${
                leagueMenuOpen
                  ? 'border-[var(--accent)] ring-2 ring-accent/15'
                  : 'border-[var(--border-subtle)] hover:border-[var(--accent)]'
              }`}
            >
              <span className="flex items-center gap-2 min-w-0">
                <LeagueLogoBadge
                  slug={resolveLeagueSlug(selectedCategory)}
                  name={selectedCategory}
                  sizeClassName="w-5 h-5 sm:w-6 sm:h-6"
                />
                <span className="text-xs font-medium text-[var(--text-muted)] shrink-0">
                  Lig:
                </span>
                <span className="text-xs sm:text-sm font-bold text-[var(--text-main)] truncate">
                  {selectedCategory}
                </span>
                <span className="font-mono text-[10.5px] sm:text-[11px] font-bold px-1.5 sm:px-2 py-0.5 rounded-full bg-[var(--bg-category-bar)] text-[var(--text-main)] tabular-nums shrink-0">
                  {albumCountByCategory.get(selectedCategory.toLowerCase()) || 0}
                </span>
              </span>
              <span className="flex items-center gap-1 shrink-0">
                <span className="hidden xl:inline text-[11px] font-medium text-[var(--text-muted)]">
                  {leagueMenuOpen ? 'Kapat' : 'Tüm Ligler'}
                </span>
                <ChevronDown
                  className={`w-4 h-4 text-[var(--text-muted)] transition-transform duration-200 ${
                    leagueMenuOpen ? 'rotate-180 text-[var(--accent)]' : ''
                  }`}
                />
              </span>
            </button>

            {leagueMenuOpen && (
              <div
                role="listbox"
                aria-label="Lig seçimi"
                className="absolute left-0 top-full mt-2 w-[min(92vw,340px)] sm:w-[340px] max-h-80 overflow-y-auto z-40 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 flex flex-col gap-[10px] shadow-xl"
              >
                {categories.map((category) => {
                  const active = selectedCategory === category;
                  const catCount = albumCountByCategory.get(category.toLowerCase()) || 0;
                  return (
                    <button
                      key={category}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setSelectedCategory(category);
                        setLeagueMenuOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-[14px] py-[8px] rounded-lg text-left text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--accent-text)] font-bold'
                          : 'bg-transparent text-[var(--text-main)] hover:bg-[var(--bg-category-bar)]'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0 flex-1">
                        <LeagueLogoBadge
                          slug={resolveLeagueSlug(category)}
                          name={category}
                          sizeClassName="w-6 h-6"
                        />
                        <span className="truncate">{category}</span>
                      </span>
                      <span className="flex items-center gap-2 shrink-0">
                        <span
                          className={`font-mono text-[11px] px-2 py-0.5 rounded-full tabular-nums ${
                            active
                              ? 'bg-[var(--bg-surface)]/80 text-[var(--accent-text)]'
                              : 'bg-[var(--bg-category-bar)] text-[var(--text-muted)]'
                          }`}
                        >
                          {catCount}
                        </span>
                        {active && <Check className="w-3.5 h-3.5 shrink-0" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {!isDedicatedPage && onOpenAlbumsPage && (
            <button
              type="button"
              onClick={onOpenAlbumsPage}
              className="order-4 h-9 lg:h-[42px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-[14px] rounded-[9px] sm:rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent)] transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{t('allAlbums')}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {(selectedCategory !== 'Tümü' || isSearching) && (
        <div className="mt-3 flex flex-wrap items-center gap-2.5">
          {selectedCategory !== 'Tümü' && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('Tümü');
                setLeagueMenuOpen(false);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-xs font-semibold text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors duration-150 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Tüm Ligleri Göster</span>
            </button>
          )}
          {isSearching && (
            <div className="text-xs text-zinc-600 dark:text-zinc-300">
              {searchingRemote ? (
                <span>Aranıyor...</span>
              ) : (
                <>
                  <span className="font-mono font-bold text-amber-700 dark:text-accent">
                    {matchedPhotos.length}
                  </span>{' '}
                  fotoğraf ·{' '}
                  <span className="font-mono font-bold text-zinc-950 dark:text-white">
                    {filteredAlbums.length}
                  </span>{' '}
                  albüm bulundu
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Matched Photos by Global Code / Filename */}
      {isSearching && matchedPhotos.length > 0 && (
        <div className="mt-8">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-accent" />
              <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                Bulunan Fotoğraflar
              </h3>
              <span className="px-2 py-0.5 rounded-full bg-accent/15 border border-accent/35 font-mono text-[11px] font-bold text-amber-700 dark:text-accent tabular-nums">
                {matchedPhotos.length}
              </span>
            </div>
            {matchedPhotos.length > 12 && (
              <button
                type="button"
                onClick={() => setShowAllMatchedPhotos((prev) => !prev)}
                className="text-xs font-semibold text-amber-700 dark:text-accent hover:underline cursor-pointer"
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
                    className="group rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden flex flex-col hover:border-[var(--accent)]"
                  >
                    <div
                      onClick={() => onInspectPhoto(photo)}
                      className="relative aspect-[4/3] w-full overflow-hidden cursor-pointer bg-[var(--bg-category-bar)]"
                    >
                      <ProtectedPhoto
                        src={photo.thumbnailUrl || photo.previewUrl}
                        alt={`${album.title} · Fotoğraf ${numLabel}`}
                        watermarkConfig={album.watermarkConfig}
                        isPreWatermarked={Boolean(photo.isSupabase || !photo.isSeedAsset)}
                        maxEdge={600}
                        sizes="(max-width: 440px) 100vw, (max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw"
                        loading="lazy"
                        decoding="async"
                        numeratorLabel={numLabel}
                        className="w-full h-full"
                      />
                      <div className="absolute top-2.5 left-2.5 z-20 px-2.5 py-0.5 rounded-full bg-black/72 border border-white/25 font-mono text-xs font-extrabold tracking-tight text-white tabular-nums pointer-events-none">
                        {numLabel}
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[12.5px] font-medium text-[var(--accent-text)] truncate">
                          {album.category}
                          {album.shootDate ? ` · ${formatAlbumDateTr(album.shootDate)}` : ''}
                        </p>
                        <button
                          type="button"
                          onClick={() => onSelectAlbum(album)}
                          className="mt-0.5 text-xs font-bold text-zinc-950 dark:text-white hover:text-accent transition-colors truncate block w-full text-left cursor-pointer"
                        >
                          {album.title}
                        </button>
                        <p className="mt-0.5 text-[11px] font-mono text-zinc-500 dark:text-zinc-400 truncate">
                          {photo.filename}
                        </p>
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-zinc-200 dark:border-zinc-700/75">
                        <button
                          type="button"
                          onClick={() => onInspectPhoto(photo)}
                          className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:text-accent cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{t('preview')}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onAddPhotoToCart(photo, 'web')}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <ShoppingBag className="w-3.5 h-3.5" />
                          <span>{t('addToCart')}</span>
                        </button>
                      </div>
                    </div>
                  </article>
                );
              }
            )}
          </div>
        </div>
      )}

      {/* Horizontal Swipe Carousel on Home / Grid on Dedicated Albums Page */}
      {loading && albums.length === 0 ? (
        <div
          className={
            isDedicatedPage
              ? 'mt-7 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6'
              : 'mt-7 flex items-stretch gap-4 sm:gap-5 overflow-x-auto pb-3 no-scrollbar'
          }
        >
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className={`${
                isDedicatedPage
                  ? ''
                  : 'w-[82vw] max-w-[330px] sm:w-[340px] lg:w-[376px] shrink-0'
              } rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden`}
            >
              <div className="aspect-[16/10] bg-[var(--bg-category-bar)]" />
              <div className="p-4 sm:p-5 space-y-3">
                <div className="h-12 rounded-xl bg-[var(--bg-category-bar)]" />
                <div className="h-4 w-2/3 rounded bg-[var(--bg-category-bar)]" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredAlbums.length === 0 ? (
        <div className="mt-8 p-10 sm:p-12 rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-center">
          <Camera className="w-9 h-9 text-[var(--text-muted)] mx-auto mb-3" />
          <p className="text-base font-semibold text-[var(--text-main)]">
            {isSearching
              ? 'Eşleşen albüm veya fotoğraf bulunamadı'
              : selectedCategory !== 'Tümü'
                ? `${selectedCategory} kategorisinde henüz albüm yok`
                : !isDedicatedPage && albums.length > 0
                  ? t('noRecentAlbumsTitle')
                  : 'Henüz yayınlanmış maç albümü bulunmuyor'}
          </p>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
            {isSearching
              ? 'Arama terimini temizleyerek veya başka bir lig seçerek mevcut albümleri görüntüleyebilirsiniz.'
              : !isDedicatedPage && albums.length > 0
                ? t('noRecentAlbumsHint')
                : 'Yönetim panelinden (/admin) yeni maç albümü yüklendiğinde burada anında listelenecektir.'}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
            {isSearching && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
              >
                Aramayı Temizle
              </button>
            )}
            {selectedCategory !== 'Tümü' && (
              <button
                type="button"
                onClick={() => setSelectedCategory('Tümü')}
                className="px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700/85 bg-zinc-100 dark:bg-[#222530] text-xs font-bold text-zinc-800 dark:text-zinc-100 hover:border-accent/55 hover:text-accent transition-colors duration-150 cursor-pointer"
              >
                Tüm Ligleri Göster
              </button>
            )}
            {!isDedicatedPage && albums.length > 0 && onOpenAlbumsPage && (
              <button
                type="button"
                onClick={onOpenAlbumsPage}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
              >
                <span>{t('viewAllAlbums')}</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-6 sm:mt-7">
          {isSearching && matchedPhotos.length > 0 && (
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white mb-4">
              Eşleşen Albümler
            </h3>
          )}

          {!isDedicatedPage && isSearching && (
            <div className="mb-4 flex items-center gap-2 text-[12.5px] sm:text-[13px] text-[var(--text-muted)]">
              <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)] shrink-0" />
              <span>{`${filteredAlbums.length} albüm eşleşti`}</span>
            </div>
          )}

          <div className={isDedicatedPage ? undefined : 'relative'}>
            {!isDedicatedPage && filteredAlbums.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() => scrollCarousel(-1)}
                  aria-label="Önceki albümler"
                  className="flex items-center justify-center absolute left-2 sm:left-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 backdrop-blur-md border border-white/20 text-white shadow-lg transition-all duration-150 hover:scale-105 hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollCarousel(1)}
                  aria-label="Sonraki albümler"
                  className="flex items-center justify-center absolute right-2 sm:right-3 top-1/2 -translate-y-1/2 z-30 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 backdrop-blur-md border border-white/20 text-white shadow-lg transition-all duration-150 hover:scale-105 hover:border-[var(--accent)] hover:text-[var(--accent)] cursor-pointer"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              </>
            )}

            <div
              ref={carouselRef}
              className={
                isDedicatedPage
                  ? 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 sm:gap-6'
                  : 'flex items-stretch gap-4 sm:gap-5 overflow-x-auto snap-x snap-mandatory scroll-smooth pb-3 no-scrollbar'
              }
            >
            {filteredAlbums.map((album) => {
              const count = photoCountByAlbum.get(album.id) ?? album.photoCount ?? 0;
              const firstPhoto = photos.find((p) => p.albumId === album.id);
              const coverSrc = album.coverUrl || firstPhoto?.thumbnailUrl || firstPhoto?.previewUrl || '';
              const isPreWatermarked = Boolean(album.isSupabase || (firstPhoto && !firstPhoto.isSeedAsset));
              const resolvedHomeLogo = findKtffTeamLogo(album.homeTeam) || album.homeLogo;
              const resolvedAwayLogo = findKtffTeamLogo(album.awayTeam) || album.awayLogo;
              const hasTeams = Boolean(album.homeTeam || album.awayTeam);
              const scoreLabel =
                album.homeScore !== undefined && album.awayScore !== undefined
                  ? `${album.homeScore} - ${album.awayScore}`
                  : 'vs';

              return (
                <article
                  key={album.id}
                  className={`group rounded-[12px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent)] overflow-hidden flex flex-col ${
                    isDedicatedPage
                      ? ''
                      : 'w-[82vw] max-w-[330px] sm:w-[340px] lg:w-[376px] shrink-0 snap-start'
                  }`}
                >
                  {/* Top: Cover photo with top-right photo count pill */}
                  <div
                    onClick={() => onSelectAlbum(album)}
                    className="relative aspect-[16/10] w-full overflow-hidden cursor-pointer bg-[var(--bg-category-bar)]"
                  >
                    {coverSrc ? (
                      <ProtectedPhoto
                        src={coverSrc}
                        alt={album.title}
                        watermarkConfig={album.watermarkConfig}
                        isPreWatermarked={isPreWatermarked}
                        maxEdge={700}
                        sizes="(max-width: 768px) 100vw, (max-width: 1024px) 50vw, 33vw"
                        loading="lazy"
                        decoding="async"
                        className="w-full h-full"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-[var(--bg-category-bar)] text-[var(--text-muted)]">
                        <Camera className="w-8 h-8 text-accent/70 mb-1.5" />
                        <span className="text-xs font-medium">{album.title}</span>
                      </div>
                    )}

                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/80 to-transparent z-10"
                    />

                    {/* Top bar: PIN lock (left) & single compact photo count pill (top-right) */}
                    <div className="absolute top-2.5 inset-x-2.5 flex items-center justify-between gap-2 pointer-events-none z-20">
                      <div>
                        {album.visibility === 'pin' && (
                          <div className="flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/85 border border-white/15 text-[10px] font-medium text-white">
                            <Lock className="w-3 h-3 text-accent" />
                            <span>Şifreli</span>
                          </div>
                        )}
                      </div>
                      <div className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/85 border border-white/15 text-[10px] font-semibold text-white">
                        <Camera className="w-3 h-3 text-accent" />
                        <span>{count} Fotoğraf</span>
                      </div>
                    </div>
                  </div>

                  {/* Details & Matchup */}
                  <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between gap-4">
                    <div
                      onClick={() => onSelectAlbum(album)}
                      className="cursor-pointer space-y-3.5"
                    >
                      {hasTeams ? (
                        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] px-3 py-3">
                          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2.5">
                            {/* Home team */}
                            <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
                              <TeamLogo
                                src={resolvedHomeLogo}
                                alt={album.homeTeam || 'Ev Sahibi'}
                                imgClassName="w-10 h-10 rounded-full object-contain bg-white p-1 border border-[var(--border-subtle)] shrink-0"
                                shieldWrapperClassName="w-10 h-10 rounded-full bg-[var(--bg-category-bar)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0"
                                shieldClassName="w-5 h-5 text-[var(--text-muted)]"
                              />
                              <span className="text-[11px] sm:text-xs font-bold text-[var(--text-main)] leading-tight line-clamp-2">
                                {album.homeTeam || 'Ev Sahibi'}
                              </span>
                            </div>

                            {/* Center score box */}
                            <div className="px-3 py-1.5 rounded-lg bg-[var(--bg-category-bar)] border border-[var(--border-subtle)]">
                              <span className="font-mono text-base font-extrabold text-[var(--text-main)] tabular-nums whitespace-nowrap tracking-tight">
                                {scoreLabel}
                              </span>
                            </div>

                            {/* Away team */}
                            <div className="flex flex-col items-center text-center gap-1.5 min-w-0">
                              <TeamLogo
                                src={resolvedAwayLogo}
                                alt={album.awayTeam || 'Deplasman'}
                                imgClassName="w-10 h-10 rounded-full object-contain bg-white p-1 border border-[var(--border-subtle)] shrink-0"
                                shieldWrapperClassName="w-10 h-10 rounded-full bg-[var(--bg-category-bar)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0"
                                shieldClassName="w-5 h-5 text-[var(--text-muted)]"
                              />
                              <span className="text-[11px] sm:text-xs font-bold text-[var(--text-main)] leading-tight line-clamp-2">
                                {album.awayTeam || 'Deplasman'}
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <h3 className="font-display text-lg font-bold text-[var(--text-main)] group-hover:text-[var(--accent-text)] transition-colors line-clamp-2">
                          {album.title}
                        </h3>
                      )}

                      {/* League pill & match date */}
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
                        <span className="px-2.5 py-0.5 rounded-full bg-[var(--accent-soft)] border border-[var(--border-subtle)] font-semibold text-[var(--accent-text)] truncate">
                          {album.category || 'AKSA Süper Lig'}
                        </span>
                        {album.shootDate && (
                          <span className="inline-flex items-center gap-1 text-[var(--text-muted)] shrink-0">
                            <Calendar className="w-3.5 h-3.5 text-[var(--accent-text)]" />
                            <span>{formatAlbumDateTr(album.shootDate)}</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="pt-3.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onShareAlbum(album)}
                        aria-label={`${album.title} albümünü paylaş`}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-page)] text-xs font-semibold text-[var(--text-main)] hover:border-[var(--accent)] hover:text-[var(--accent-text)] transition-colors duration-150 cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Paylaş</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectAlbum(album)}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>Albümü Aç</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
            </div>
          </div>
        </div>
      )}
    </section>
  );
});

