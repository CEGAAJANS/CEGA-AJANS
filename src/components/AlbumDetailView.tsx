import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Calendar,
  Camera,
  CheckSquare,
  ChevronRight,
  Eye,
  Grid2X2,
  Grid3X3,
  Home,
  Loader2,
  Lock,
  Search,
  Share2,
  ShoppingBag,
  Square,
  Unlock,
  X,
} from 'lucide-react';
import type { Album, LicenseType, PhotoItem } from '../types';
import { verifyAlbumPinLocal } from '../data/studioStore';
import { findKtffTeamLogo } from '../data/ktffStaticData';
import { formatAlbumDateTr } from '../data/supabaseCms';
import { ProtectedPhoto } from './ProtectedPhoto';
import { TeamLogo } from './TeamLogo';
import { PlayerLinkedText, useKtffPlayersContext } from './PlayerLookupContext';
import { splitTextWithMatchedPlayers, type KtffPlayerRecord } from '../utils/ktffPlayers';
import { useLanguage } from '../lib/i18n';

interface AlbumDetailViewProps {
  album: Album;
  photos: PhotoItem[];
  loadingPhotos?: boolean;
  allAlbums?: Album[];
  onBack: () => void;
  onGoHome?: () => void;
  onSelectOtherAlbum?: (album: Album) => void;
  onShareAlbum: (album: Album) => void;
  onInspectPhoto: (photo: PhotoItem) => void;
  onAddPhotoToCart: (photo: PhotoItem, licenseType: LicenseType) => void;
  onAddManyPhotosToCart: (photos: PhotoItem[], licenseType: LicenseType) => void;
  onAddAlbumBundleToCart: (album: Album) => void;
}

const PHOTOS_PER_PAGE = 60;

export const AlbumDetailView: React.FC<AlbumDetailViewProps> = ({
  album,
  photos,
  loadingPhotos = false,
  allAlbums = [],
  onBack,
  onGoHome,
  onSelectOtherAlbum,
  onShareAlbum,
  onInspectPhoto,
  onAddPhotoToCart,
  onAddManyPhotosToCart,
  onAddAlbumBundleToCart,
}) => {
  const { t } = useLanguage();
  const { players, openPlayerRecord } = useKtffPlayersContext();
  const [unlocked, setUnlocked] = useState(album.visibility !== 'pin');
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');
  const [verifying, setVerifying] = useState(false);

  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [photoQuery, setPhotoQuery] = useState('');
  const [compactGrid, setCompactGrid] = useState(true);
  const [visibleLimit, setVisibleLimit] = useState(PHOTOS_PER_PAGE);

  useEffect(() => {
    setVisibleLimit(PHOTOS_PER_PAGE);
    setSelectedIds([]);
    setSelectMode(false);
    setPhotoQuery('');
  }, [album.id]);

  const photoCodeById = useMemo(() => {
    const map = new Map<string, string>();
    photos.forEach((p, idx) => {
      const raw = p.code
        ? p.code.replace(/^#+/, '')
        : p.photoNumber || String(p.seqNum || idx + 1).padStart(4, '0');
      map.set(p.id, raw);
    });
    return map;
  }, [photos]);

  const filteredPhotos = useMemo(() => {
    const raw = photoQuery.trim().toLocaleLowerCase('tr-TR');
    if (!raw) return photos;
    const cleaned = raw.replace(/^#+/, '').trim();
    const numeric = /^\d+$/.test(cleaned) ? String(Number.parseInt(cleaned, 10)) : '';

    return photos.filter((p) => {
      const code = (photoCodeById.get(p.id) || '0001').toLocaleLowerCase('tr-TR');
      const codeNum = /^\d+$/.test(code) ? String(Number.parseInt(code, 10)) : '';
      const filename = (p.filename || '').toLocaleLowerCase('tr-TR');
      const title = (p.title || '').toLocaleLowerCase('tr-TR');
      return (
        code.includes(cleaned) ||
        (numeric !== '' && codeNum === numeric) ||
        filename.includes(raw) ||
        filename.includes(cleaned) ||
        title.includes(cleaned)
      );
    });
  }, [photos, photoQuery, photoCodeById]);

  const visiblePhotos = useMemo(
    () => filteredPhotos.slice(0, visibleLimit),
    [filteredPhotos, visibleLimit]
  );

  const otherAlbums = useMemo(
    () => allAlbums.filter((a) => a.id !== album.id).slice(0, 4),
    [allAlbums, album.id]
  );

  const matchedAlbumPlayers = useMemo<KtffPlayerRecord[]>(() => {
    if (players.length === 0) return [];
    const corpus = [
      album.title,
      album.description,
      ...photos.slice(0, 200).map((p) => `${p.title || ''} ${p.filename || ''}`),
    ]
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
  }, [players, album.title, album.description, photos]);

  const handlePinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setVerifying(true);
    setPinError('');
    try {
      if (verifyAlbumPinLocal(album.id, pinInput)) {
        setUnlocked(true);
      } else {
        setPinError('Hatalı albüm şifresi.');
      }
    } finally {
      setVerifying(false);
    }
  };

  const toggleSelectId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleSelectAll = () => {
    if (selectedIds.length === filteredPhotos.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredPhotos.map((p) => p.id));
    }
  };

  const handleBulkAdd = () => {
    const selectedPhotos = photos.filter((p) => selectedIds.includes(p.id));
    if (selectedPhotos.length === 0) return;
    onAddManyPhotosToCart(selectedPhotos, 'web');
    setSelectMode(false);
    setSelectedIds([]);
  };

  if (!unlocked) {
    return (
      <section className="max-w-lg mx-auto px-6 py-20">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-zinc-600 dark:text-zinc-300 hover:text-accent transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Albümler Sayfasına Dön</span>
        </button>

        <div className="mt-6 rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] p-8">
          <div className="w-11 h-11 rounded-xl bg-accent/15 border border-accent/30 flex items-center justify-center text-accent">
            <Lock className="w-5 h-5" />
          </div>
          <h1 className="mt-5 font-display text-2xl font-bold text-zinc-950 dark:text-white">
            {album.title}
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300 leading-relaxed">
            Bu albüm özel müşteri erişimi için şifre korumalıdır. Kareleri incelemek ve seçmek için
            tarafınıza iletilen PIN kodunu girin.
          </p>

          <form onSubmit={handlePinSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="album-pin-input"
                className="block text-xs font-medium text-zinc-700 dark:text-zinc-200 mb-2"
              >
                Albüm Erişim Şifresi (PIN)
              </label>
              <input
                id="album-pin-input"
                type="password"
                value={pinInput}
                onChange={(e) => setPinInput(e.target.value)}
                placeholder="Örn: 2026"
                required
                className="w-full px-4 py-3 rounded-xl bg-zinc-100 dark:bg-[#111319] border border-zinc-300 dark:border-zinc-700 text-zinc-950 dark:text-white font-mono text-sm focus:outline-none focus:border-accent"
              />
              {pinError && <p className="mt-2 text-xs text-rose-500 dark:text-rose-400">{pinError}</p>}
            </div>

            <button
              type="submit"
              disabled={verifying}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-accent text-accent-fg text-sm font-bold hover:bg-accent-hover transition-colors disabled:opacity-60 cursor-pointer"
            >
              <Unlock className="w-4 h-4" />
              <span>{verifying ? 'Kontrol Ediliyor...' : 'Albüm Kilidini Aç'}</span>
            </button>
          </form>
        </div>
      </section>
    );
  }

  const resolvedHomeLogo = findKtffTeamLogo(album.homeTeam) || album.homeLogo;
  const resolvedAwayLogo = findKtffTeamLogo(album.awayTeam) || album.awayLogo;
  const totalPhotoCount = photos.length > 0 ? photos.length : album.photoCount || 0;

  return (
    <section className="site-container py-6 sm:py-10">
      {/* Breadcrumb Navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800/80">
        <nav
          aria-label="Sayfa konumu"
          className="flex items-center gap-1.5 text-xs sm:text-sm text-zinc-500 dark:text-zinc-300 min-w-0"
        >
          {onGoHome && (
            <>
              <button
                type="button"
                onClick={onGoHome}
                className="inline-flex items-center gap-1 text-zinc-500 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white transition-colors shrink-0 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5 text-accent" />
                <span>Ana Sayfa</span>
              </button>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
            </>
          )}
          <button
            type="button"
            onClick={onBack}
            className="text-zinc-700 dark:text-zinc-200 hover:text-accent transition-colors shrink-0 cursor-pointer font-medium"
          >
            Albümler
          </button>
          <ChevronRight className="w-3.5 h-3.5 text-zinc-400 dark:text-zinc-500 shrink-0" />
          <span className="text-accent font-semibold truncate">{album.title}</span>
        </nav>

        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-accent hover:text-accent transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Tüm Albümlere Dön</span>
        </button>
      </div>

      {album.status === 'draft' && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-xs sm:text-sm font-semibold text-amber-800 dark:text-amber-300">
          <span>
            TASLAK ÖNİZLEME — Bu albüm şu an taslak modunda, normal ziyaretçilere görünmez.
          </span>
          <span className="text-[11px] font-medium opacity-80">
            Yayına almak için Yönetim Paneli &rarr; Yayınla butonunu kullanın.
          </span>
        </div>
      )}

      {/* Album header */}
      <div className="mt-5 pb-6 border-b border-zinc-200 dark:border-zinc-800 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
        <div className="max-w-2xl min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500 dark:text-zinc-300">
            <span className="text-accent font-semibold">{album.category}</span>
            {album.shootDate && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>{formatAlbumDateTr(album.shootDate)}</span>
                </span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums font-semibold text-zinc-950 dark:text-white">
              {totalPhotoCount} Fotoğraf
            </span>
          </div>

          <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight text-balance break-words">
            <PlayerLinkedText text={album.title} />
          </h1>

          {(album.homeTeam || album.awayTeam) && (
            <div className="mt-3 inline-flex max-w-full flex-wrap items-center gap-2.5 sm:gap-3.5 px-3.5 sm:px-4 py-2 rounded-xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22]">
              <span className="inline-flex items-center gap-2 min-w-0">
                <TeamLogo
                  src={resolvedHomeLogo}
                  alt={album.homeTeam || 'Ev Sahibi'}
                  imgClassName="w-6 h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0"
                  shieldWrapperClassName="w-6 h-6 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0"
                  shieldClassName="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300"
                />
                <span className="text-xs sm:text-sm font-bold uppercase tracking-wide text-zinc-950 dark:text-white truncate max-w-[130px] sm:max-w-none">
                  {album.homeTeam || 'Takım 1'}
                </span>
              </span>
              <span className="px-3 py-1 rounded-lg bg-accent/15 border border-accent/45 font-mono text-xs sm:text-sm font-extrabold text-accent tabular-nums">
                {album.homeScore ?? '-'} - {album.awayScore ?? '-'}
              </span>
              <span className="inline-flex items-center gap-2 min-w-0">
                <span className="text-xs sm:text-sm font-bold uppercase tracking-wide text-zinc-950 dark:text-white truncate max-w-[130px] sm:max-w-none">
                  {album.awayTeam || 'Takım 2'}
                </span>
                <TeamLogo
                  src={resolvedAwayLogo}
                  alt={album.awayTeam || 'Deplasman'}
                  imgClassName="w-6 h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0"
                  shieldWrapperClassName="w-6 h-6 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0"
                  shieldClassName="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-300"
                />
              </span>
            </div>
          )}

          {matchedAlbumPlayers.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {matchedAlbumPlayers.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => openPlayerRecord(pl)}
                  title="Oyuncu Lisans & Transfer Kartını Aç"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--accent-soft)] text-[11.5px] font-bold text-[var(--accent-text)] hover:border-[var(--accent)] cursor-pointer"
                >
                  <span>{pl.fullName}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 shrink-0 w-full lg:w-auto">
          <button
            type="button"
            onClick={() => onShareAlbum(album)}
            className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] text-xs font-semibold text-zinc-800 dark:text-zinc-100 hover:border-accent hover:text-accent transition-colors whitespace-nowrap cursor-pointer"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{t('shareAlbum')}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setSelectMode((prev) => !prev);
              setSelectedIds([]);
            }}
            className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              selectMode
                ? 'border-accent bg-accent/15 text-accent'
                : 'border-zinc-300 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] text-zinc-800 dark:text-zinc-100 hover:border-zinc-400 dark:hover:border-zinc-500'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" />
            <span>{selectMode ? t('closeSelect') : t('bulkSelect')}</span>
          </button>

          <button
            type="button"
            onClick={() => onAddAlbumBundleToCart(album)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors whitespace-nowrap cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" strokeWidth={2.2} />
            <span>{t('addFullAlbumToCart')}</span>
          </button>
        </div>
      </div>

      {/* Photo Code / Filename Search & Grid Toggle */}
      {photos.length > 0 && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-zinc-400 dark:text-zinc-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={photoQuery}
              onChange={(e) => {
                setPhotoQuery(e.target.value);
                setVisibleLimit(PHOTOS_PER_PAGE);
              }}
              placeholder="Kod (#0425) veya dosya adı ara..."
              aria-label="Albüm içinde fotoğraf kodu veya dosya adı ara"
              className="w-full pl-10 pr-9 py-2 rounded-xl bg-white dark:bg-[#181A22] border border-zinc-300 dark:border-zinc-700/85 text-xs sm:text-sm text-zinc-900 dark:text-white placeholder:text-zinc-400 dark:placeholder:text-zinc-400 focus:outline-none focus:border-accent transition-colors"
            />
            {photoQuery.trim().length > 0 && (
              <button
                type="button"
                onClick={() => setPhotoQuery('')}
                aria-label="Fotoğraf aramasını temizle"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md text-zinc-500 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 ml-auto">
            {photoQuery.trim().length > 0 && (
              <span className="text-xs text-zinc-600 dark:text-zinc-300 tabular-nums">
                <span className="font-mono font-bold text-accent">{filteredPhotos.length}</span> /{' '}
                {photos.length} kare
              </span>
            )}

            <div className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22]">
              <button
                type="button"
                onClick={() => setCompactGrid(true)}
                title="Küçük ve hızlı görünüm"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  compactGrid
                    ? 'bg-accent text-accent-fg'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                <span>Küçük</span>
              </button>
              <button
                type="button"
                onClick={() => setCompactGrid(false)}
                title="Standart görünüm"
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                  !compactGrid
                    ? 'bg-accent text-accent-fg'
                    : 'text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
                }`}
              >
                <Grid2X2 className="w-3.5 h-3.5" />
                <span>Standart</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Multi-select action bar */}
      {selectMode && (
        <div className="mt-4 p-4 rounded-xl border border-accent/40 bg-white dark:bg-[#181A22] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4 text-sm">
            <button
              type="button"
              onClick={handleSelectAll}
              className="font-semibold text-accent hover:underline cursor-pointer"
            >
              {selectedIds.length === filteredPhotos.length && filteredPhotos.length > 0
                ? 'Tüm Seçimi Temizle'
                : 'Tüm Kareleri Seç'}
            </button>
            <span className="text-zinc-600 dark:text-zinc-300 tabular-nums">
              {selectedIds.length} / {filteredPhotos.length} kare seçildi
            </span>
          </div>

          <button
            type="button"
            disabled={selectedIds.length === 0}
            onClick={handleBulkAdd}
            className="px-4 py-2 rounded-lg bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover disabled:opacity-40 cursor-pointer"
          >
            {t('addSelectedToCart')} ({selectedIds.length})
          </button>
        </div>
      )}

      {/* Loading / Empty / Photo Grid */}
      {loadingPhotos ? (
        <div className="mt-8 space-y-4">
          <div className="flex items-center justify-center gap-2 text-sm text-zinc-600 dark:text-zinc-300 py-4">
            <Loader2 className="w-4 h-4 text-accent animate-spin" />
            <span>Albüm fotoğrafları yükleniyor...</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
            {Array.from({ length: 12 }).map((_, i) => (
              <div
                key={i}
                className="aspect-[4/3] rounded-xl bg-zinc-200 dark:bg-zinc-800 animate-pulse"
              />
            ))}
          </div>
        </div>
      ) : photos.length === 0 ? (
        <div className="mt-8 p-10 rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] text-center">
          <p className="text-base font-semibold text-zinc-950 dark:text-white">
            Bu albümde henüz fotoğraf yok
          </p>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-300">
            Yönetim panelinden fotoğraf eklendiğinde bu alanda filigranlı ve numaralı olarak görüntülenecektir.
          </p>
        </div>
      ) : filteredPhotos.length === 0 ? (
        <div className="mt-8 p-10 rounded-2xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] text-center">
          <p className="text-sm font-semibold text-zinc-950 dark:text-white">
            &ldquo;{photoQuery}&rdquo; ile eşleşen fotoğraf bulunamadı
          </p>
          <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-300">
            Örnek olarak #0425, 0425 veya orijinal dosya adı (IMG_4021) ile arama yapabilirsiniz.
          </p>
          <button
            type="button"
            onClick={() => setPhotoQuery('')}
            className="mt-4 px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover cursor-pointer"
          >
            Tüm Kareleri Göster
          </button>
        </div>
      ) : (
        <>
          <div
            className={`mt-5 grid ${
              compactGrid
                ? 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3'
                : 'grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5 sm:gap-4'
            }`}
          >
            {visiblePhotos.map((photo) => {
              const isSelected = selectedIds.includes(photo.id);
              const numCode = photoCodeById.get(photo.id) || '0001';
              const numLabel = `#${numCode}`;
              return (
                <article
                  key={photo.id}
                  className={`group rounded-xl border overflow-hidden bg-white dark:bg-[#181A22] transition-colors shadow-xs dark:shadow-none ${
                    isSelected
                      ? 'border-accent'
                      : 'border-zinc-200 dark:border-zinc-700/85 hover:border-zinc-300 dark:hover:border-zinc-500'
                  }`}
                >
                  <div
                    onClick={() => {
                      if (selectMode) {
                        toggleSelectId(photo.id);
                      } else {
                        onInspectPhoto(photo);
                      }
                    }}
                    className="relative aspect-[4/3] w-full overflow-hidden cursor-pointer bg-zinc-200 dark:bg-zinc-900"
                  >
                    <ProtectedPhoto
                      src={photo.thumbnailUrl || photo.previewUrl}
                      alt={`Fotoğraf ${numLabel}`}
                      watermarkConfig={album.watermarkConfig}
                      isPreWatermarked={Boolean(photo.isSupabase || !photo.isSeedAsset)}
                      maxEdge={compactGrid ? 480 : 600}
                      sizes={
                        compactGrid
                          ? '(max-width: 640px) 50vw, (max-width: 768px) 33vw, (max-width: 1280px) 25vw, 17vw'
                          : '(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 25vw'
                      }
                      loading="lazy"
                      numeratorLabel={numLabel}
                      className="w-full h-full"
                    />

                    <div className="absolute top-2 left-2 px-2.5 py-0.5 rounded-full bg-black/72 border border-white/25 font-mono text-xs sm:text-sm font-extrabold tracking-tight text-white tabular-nums pointer-events-none z-20">
                      {numLabel}
                    </div>

                    {selectMode && (
                      <div className="absolute top-2 right-2 p-1 rounded-lg bg-black/80 text-accent z-20">
                        {isSelected ? (
                          <CheckSquare className="w-3.5 h-3.5" />
                        ) : (
                          <Square className="w-3.5 h-3.5 text-zinc-300" />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="p-2 sm:p-2.5 flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => onInspectPhoto(photo)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-700 dark:text-zinc-200 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      <span>{t('preview')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onAddPhotoToCart(photo, 'web')}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-accent text-accent-fg text-[11px] font-bold hover:bg-accent-hover transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <ShoppingBag className="w-3 h-3" />
                      <span>{t('addToCart')}</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {filteredPhotos.length > visibleLimit && (
            <div className="mt-8 flex flex-col items-center gap-2">
              <p className="text-xs text-zinc-500 dark:text-zinc-300 font-mono tabular-nums">
                {visiblePhotos.length} / {filteredPhotos.length} fotoğraf gösteriliyor
              </p>
              <button
                type="button"
                onClick={() => setVisibleLimit((prev) => prev + PHOTOS_PER_PAGE)}
                className="px-6 py-2.5 rounded-xl border border-accent/60 bg-accent/10 text-xs sm:text-sm font-bold text-accent hover:bg-accent/20 transition-colors cursor-pointer"
              >
                Daha Fazla Fotoğraf Göster (+
                {Math.min(PHOTOS_PER_PAGE, filteredPhotos.length - visibleLimit)})
              </button>
            </div>
          )}
        </>
      )}

      {/* Other Albums Quick Switcher */}
      {otherAlbums.length > 0 && onSelectOtherAlbum && (
        <div className="mt-12 pt-8 border-t border-zinc-200 dark:border-zinc-800/80">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Camera className="w-4 h-4 text-accent" />
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                Diğer Albümler
              </h2>
            </div>
            <button
              type="button"
              onClick={onBack}
              className="text-xs font-semibold text-accent hover:underline cursor-pointer"
            >
              Tüm Albümleri Gör →
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {otherAlbums.map((other) => (
              <button
                key={other.id}
                type="button"
                onClick={() => onSelectOtherAlbum(other)}
                className="text-left rounded-xl border border-zinc-200 dark:border-zinc-700/85 bg-white dark:bg-[#181A22] p-3.5 hover:border-accent/60 transition-colors flex items-center justify-between gap-3 cursor-pointer group shadow-xs dark:shadow-none"
              >
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-accent truncate">
                    {other.category}
                    {other.shootDate ? ` · ${formatAlbumDateTr(other.shootDate)}` : ''}
                  </p>
                  <p className="mt-0.5 text-xs font-bold text-zinc-950 dark:text-white group-hover:text-accent transition-colors truncate">
                    {other.title}
                  </p>
                </div>
                <ArrowUpRight className="w-4 h-4 text-zinc-400 group-hover:text-accent shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
