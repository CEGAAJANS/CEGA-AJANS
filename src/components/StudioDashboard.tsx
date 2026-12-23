import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  FolderPlus,
  ImagePlus,
  LayoutGrid,
  Lock,
  LogOut,
  MessageCircle,
  Newspaper,
  Receipt,
  Share2,
  Sliders,
  Trash2,
  Unlock,
  UploadCloud,
} from 'lucide-react';
import type {
  AdSlot,
  Album,
  ContactSettings,
  NewsArticle,
  Order,
  PhotoItem,
  WatermarkColor,
  WatermarkConfig,
  WatermarkPattern,
} from '../types';
import {
  addBulkPhotosLocal,
  createAlbumLocal,
  createNewsArticleLocal,
  deleteAlbumLocal,
  deleteNewsArticleLocal,
  deletePhotoLocal,
  patchAlbumLocal,
  updateAdSlotsLocal,
  updateContactSettingsLocal,
  updateWatermarkConfigLocal,
} from '../data/studioStore';
import { ALBUM_LEAGUE_CATEGORIES } from '../data/ktffStaticData';
import { getResponsiveSrcSet, pickBestSourceForWidth } from '../utils/responsiveImage';
import {
  compressImageToWebP,
  drawWatermarkOnCanvas,
  ensureWatermarkLogoLoaded,
  processImageWithWatermark,
} from '../utils/watermark';

type StudioTab = 'upload' | 'albums' | 'news' | 'watermark' | 'ads' | 'contact' | 'orders';

interface StagedUploadItem {
  localId: string;
  photoNumber: string;
  file: File;
  title: string;
  price: number;
  thumbnailDataUrl: string;
  previewDataUrl: string;
  originalDataUrl: string;
  width: number;
  height: number;
  fileSizeLabel: string;
}

interface StudioDashboardProps {
  albums: Album[];
  photos: PhotoItem[];
  orders: Order[];
  news: NewsArticle[];
  globalWatermark: WatermarkConfig;
  contactSettings: ContactSettings;
  adSlots: AdSlot[];
  adminToken: string;
  initialTab?: StudioTab;
  onStateRefresh: () => Promise<void>;
  onOpenAlbum: (album: Album) => void;
  onShareAlbum: (album: Album) => void;
  onShareNews: (article: NewsArticle) => void;
  onLogout: () => void;
  onSessionExpired: () => void;
}

export const StudioDashboard: React.FC<StudioDashboardProps> = ({
  albums,
  photos,
  orders,
  news,
  globalWatermark,
  contactSettings,
  adSlots,
  initialTab = 'upload',
  onStateRefresh,
  onOpenAlbum,
  onShareAlbum,
  onShareNews,
  onLogout,
}) => {
  const [activeTab, setActiveTab] = useState<StudioTab>(initialTab);

  // Bulk Upload state
  const [targetAlbumId, setTargetAlbumId] = useState<string>(albums[0]?.id || '');
  const [batchPrice, setBatchPrice] = useState<number>(350);
  const [cameraModel, setCameraModel] = useState<string>('Fujifilm GFX 100S');
  const [lensModel, setLensModel] = useState<string>('GF 45mm f/2.8');
  const [stagedItems, setStagedItems] = useState<StagedUploadItem[]>([]);
  const [processingFiles, setProcessingFiles] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Create Album state
  const [newTitle, setNewTitle] = useState('');
  const [newCategory, setNewCategory] = useState<string>(ALBUM_LEAGUE_CATEGORIES[0]);
  const [customNewCategory, setCustomNewCategory] = useState('');
  const [albumFilterCategory, setAlbumFilterCategory] = useState<string>('Tümü');
  const [newLocation, setNewLocation] = useState('Lefkoşa');
  const [newShootDate, setNewShootDate] = useState('Kasım 2026');
  const [newHomeTeam, setNewHomeTeam] = useState('');
  const [newAwayTeam, setNewAwayTeam] = useState('');
  const [newHomeScore, setNewHomeScore] = useState('');
  const [newAwayScore, setNewAwayScore] = useState('');
  const [newDescription, setNewDescription] = useState('');
  const [newBundlePrice, setNewBundlePrice] = useState(1600);
  const [newPhotoPrice, setNewPhotoPrice] = useState(350);
  const [newVisibility, setNewVisibility] = useState<'public' | 'pin'>('public');
  const [newPin, setNewPin] = useState('2026');
  const [creatingAlbum, setCreatingAlbum] = useState(false);
  const [expandedAlbumId, setExpandedAlbumId] = useState<string | null>(null);
  const [editingScoreAlbumId, setEditingScoreAlbumId] = useState<string | null>(null);
  const [editHomeTeam, setEditHomeTeam] = useState('');
  const [editAwayTeam, setEditAwayTeam] = useState('');
  const [editHomeScore, setEditHomeScore] = useState('');
  const [editAwayScore, setEditAwayScore] = useState('');
  const [savingScore, setSavingScore] = useState(false);

  // Watermark Studio state
  const [wmConfig, setWmConfig] = useState<WatermarkConfig>(globalWatermark);
  const [savingWm, setSavingWm] = useState(false);
  const [wmSavedMsg, setWmSavedMsg] = useState('');
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);

  // Contact Settings state
  const [waPhone, setWaPhone] = useState(contactSettings.whatsappPhone);
  const [igHandle, setIgHandle] = useState(contactSettings.instagramHandle);
  const [contactNote, setContactNote] = useState(contactSettings.contactNote);
  const [savingContact, setSavingContact] = useState(false);
  const [contactSavedMsg, setContactSavedMsg] = useState('');

  // Ad Slots state
  const [editableAds, setEditableAds] = useState<AdSlot[]>(adSlots);
  const [savingAds, setSavingAds] = useState(false);
  const [adsSavedMsg, setAdsSavedMsg] = useState('');

  // News state
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCategory, setNewsCategory] = useState('Maç Raporu');
  const [newsSummary, setNewsSummary] = useState('');
  const [newsContent, setNewsContent] = useState('');
  const [newsAuthor, setNewsAuthor] = useState('Cemil Garip & Tandoğan Garip');
  const [newsCoverUrl, setNewsCoverUrl] = useState('/assets/aistudio/TAN_3847_85834d6f.JPG');
  const [newsAlbumId, setNewsAlbumId] = useState(albums[0]?.id || '');
  const [savingNews, setSavingNews] = useState(false);
  const [newsSavedMsg, setNewsSavedMsg] = useState('');

  useEffect(() => {
    if (!targetAlbumId && albums.length > 0) {
      setTargetAlbumId(albums[0].id);
    }
  }, [albums, targetAlbumId]);

  useEffect(() => {
    setWmConfig(globalWatermark);
  }, [globalWatermark]);

  useEffect(() => {
    setWaPhone(contactSettings.whatsappPhone);
    setIgHandle(contactSettings.instagramHandle);
    setContactNote(contactSettings.contactNote);
  }, [contactSettings]);

  useEffect(() => {
    setEditableAds(adSlots);
  }, [adSlots]);

  // Render live canvas preview for Watermark Designer tab
  useEffect(() => {
    if (activeTab !== 'watermark') return;
    const canvas = previewCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let cancelled = false;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = async () => {
      await ensureWatermarkLogoLoaded();
      if (cancelled) return;
      canvas.width = 960;
      canvas.height = 640;
      ctx.drawImage(img, 0, 0, 960, 640);
      drawWatermarkOnCanvas(ctx, 960, 640, wmConfig);
    };
    img.src = photos[0]?.previewUrl || '/assets/aistudio/TAN_3847_85834d6f.JPG';
    return () => {
      cancelled = true;
    };
  }, [activeTab, wmConfig]);

  const photoCountByAlbum = useMemo(() => {
    const map = new Map<string, number>();
    for (const p of photos) {
      map.set(p.albumId, (map.get(p.albumId) || 0) + 1);
    }
    return map;
  }, [photos]);

  const studioAlbumCategories = useMemo(() => {
    const set = new Set<string>(['Tümü', ...ALBUM_LEAGUE_CATEGORIES]);
    for (const alb of albums) {
      const cat = (alb.category || '').trim();
      if (cat && !Array.from(set).some((item) => item.toLowerCase() === cat.toLowerCase())) {
        set.add(cat);
      }
    }
    return Array.from(set);
  }, [albums]);

  const filteredStudioAlbums = useMemo(() => {
    if (albumFilterCategory === 'Tümü') return albums;
    return albums.filter(
      (alb) => (alb.category || '').trim().toLowerCase() === albumFilterCategory.trim().toLowerCase()
    );
  }, [albums, albumFilterCategory]);

  const totalRevenue = useMemo(
    () => orders.reduce((acc, o) => acc + o.total, 0),
    [orders]
  );

  const selectedAlbum = albums.find((a) => a.id === targetAlbumId);

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setUploadError('');
    setUploadSuccess('');
    setProcessingFiles(true);

    try {
      const files = Array.from(fileList).filter((f) => f.type.startsWith('image/'));
      if (files.length === 0) {
        setUploadError('Lütfen yalnızca JPG, PNG veya WebP görsel dosyaları seçin.');
        return;
      }

      const activeWatermark = selectedAlbum?.watermarkConfig || wmConfig;
      const defaultPrice = selectedAlbum?.defaultPhotoPrice || batchPrice;

      const existingNums = [
        ...photos.filter((p) => p.albumId === targetAlbumId).map((p) => Number.parseInt(p.photoNumber || '0', 10)),
        ...stagedItems.map((s) => Number.parseInt(s.photoNumber || '0', 10)),
      ].filter((n) => Number.isFinite(n));
      let nextSeq = existingNums.length > 0 ? Math.max(...existingNums) + 1 : 1;

      const results: StagedUploadItem[] = [];
      for (const file of files) {
        const photoNumber = String(nextSeq).padStart(3, '0');
        nextSeq += 1;
        const processed = await processImageWithWatermark(file, activeWatermark, `#${photoNumber}`);
        results.push({
          localId: `${file.name}-${Math.random().toString(36).slice(2, 8)}`,
          photoNumber,
          file,
          title: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
          price: defaultPrice,
          thumbnailDataUrl: processed.thumbnailDataUrl,
          previewDataUrl: processed.previewDataUrl,
          originalDataUrl: processed.originalDataUrl,
          width: processed.width,
          height: processed.height,
          fileSizeLabel: processed.fileSizeLabel,
        });
      }

      setStagedItems((prev) => [...prev, ...results]);
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Görseller işlenirken hata oluştu.');
    } finally {
      setProcessingFiles(false);
    }
  };

  const applyBatchPriceToStaged = () => {
    setStagedItems((prev) => prev.map((item) => ({ ...item, price: batchPrice })));
  };

  const handleBulkUploadSubmit = async () => {
    if (!targetAlbumId || stagedItems.length === 0) return;
    setUploading(true);
    setUploadError('');
    setUploadSuccess('');

    try {
      addBulkPhotosLocal(
        targetAlbumId,
        stagedItems.map((item) => ({
          photoNumber: item.photoNumber,
          title: item.title,
          filename: item.file.name,
          thumbnailDataUrl: item.thumbnailDataUrl,
          previewDataUrl: item.previewDataUrl,
          originalDataUrl: item.originalDataUrl,
          width: item.width,
          height: item.height,
          fileSizeLabel: item.fileSizeLabel,
          price: item.price,
          commercialPrice: Math.round(item.price * 2.5),
          exif: {
            camera: cameraModel,
            lens: lensModel,
            iso: 'ISO 200',
            aperture: 'f/2.8',
            shutter: '1/250s',
          },
        }))
      );

      const uploadedCount = stagedItems.length;
      setStagedItems([]);
      await onStateRefresh();
      setUploadSuccess(
        `${uploadedCount} adet fotoğraf filigranlandı ve "${
          selectedAlbum?.title || 'Albüm'
        }" içine kaydedildi.`
      );
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Yükleme hatası.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const resolvedCategory =
      newCategory === '__custom__'
        ? customNewCategory.trim() || ALBUM_LEAGUE_CATEGORIES[0]
        : newCategory;
    setCreatingAlbum(true);
    try {
      const { created } = createAlbumLocal({
        title: newTitle,
        category: resolvedCategory,
        location: newLocation,
        shootDate: newShootDate,
        homeTeam: newHomeTeam,
        awayTeam: newAwayTeam,
        homeScore: newHomeScore,
        awayScore: newAwayScore,
        description: newDescription,
        bundlePrice: newBundlePrice,
        defaultPhotoPrice: newPhotoPrice,
        visibility: newVisibility,
        accessPin: newVisibility === 'pin' ? newPin : undefined,
        watermarkConfig: wmConfig,
      });
      setNewTitle('');
      setNewHomeTeam('');
      setNewAwayTeam('');
      setNewHomeScore('');
      setNewAwayScore('');
      setNewDescription('');
      if (newCategory === '__custom__') {
        setCustomNewCategory('');
      }
      setAlbumFilterCategory(resolvedCategory);
      await onStateRefresh();
      setTargetAlbumId(created.id);
    } finally {
      setCreatingAlbum(false);
    }
  };

  const handleChangeAlbumCategory = async (albumId: string, category: string) => {
    patchAlbumLocal(albumId, { category });
    await onStateRefresh();
  };

  const handleOpenScoreEditor = (album: Album) => {
    if (editingScoreAlbumId === album.id) {
      setEditingScoreAlbumId(null);
      return;
    }
    setEditingScoreAlbumId(album.id);
    setEditHomeTeam(album.homeTeam || '');
    setEditAwayTeam(album.awayTeam || '');
    setEditHomeScore(album.homeScore || '');
    setEditAwayScore(album.awayScore || '');
  };

  const handleSaveAlbumScore = async (albumId: string) => {
    setSavingScore(true);
    try {
      patchAlbumLocal(albumId, {
        homeTeam: editHomeTeam,
        awayTeam: editAwayTeam,
        homeScore: editHomeScore,
        awayScore: editAwayScore,
      });
      setEditingScoreAlbumId(null);
      await onStateRefresh();
    } finally {
      setSavingScore(false);
    }
  };

  const handleToggleAlbumVisibility = async (album: Album) => {
    const nextVis = album.visibility === 'pin' ? 'public' : 'pin';
    patchAlbumLocal(album.id, {
      visibility: nextVis,
      accessPin: nextVis === 'pin' ? '2026' : undefined,
    });
    await onStateRefresh();
  };

  const handleDeleteAlbum = async (albumId: string) => {
    deleteAlbumLocal(albumId);
    await onStateRefresh();
  };

  const handleDeletePhoto = async (photoId: string) => {
    deletePhotoLocal(photoId);
    await onStateRefresh();
  };

  const handleSaveWatermark = async (applyAll: boolean) => {
    setSavingWm(true);
    setWmSavedMsg('');
    try {
      updateWatermarkConfigLocal(wmConfig, applyAll);
      await onStateRefresh();
      setWmSavedMsg(
        applyAll
          ? 'Filigran ayarları kaydedildi ve tüm albümlere uygulandı.'
          : 'Varsayılan filigran profili güncellendi.'
      );
    } finally {
      setSavingWm(false);
    }
  };

  const handleSaveContact = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingContact(true);
    setContactSavedMsg('');
    try {
      updateContactSettingsLocal({
        whatsappPhone: waPhone,
        instagramHandle: igHandle,
        contactNote,
      });
      await onStateRefresh();
      setContactSavedMsg('WhatsApp ve Instagram iletişim bilgileri kaydedildi.');
    } finally {
      setSavingContact(false);
    }
  };

  const handleAdImageUpload = (slotId: string, file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setEditableAds((prev) =>
        prev.map((slot) => (slot.id === slotId ? { ...slot, imageUrl: dataUrl } : slot))
      );
    };
    reader.readAsDataURL(file);
  };

  const handleSaveAds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAds(true);
    setAdsSavedMsg('');
    try {
      updateAdSlotsLocal(editableAds);
      await onStateRefresh();
      setAdsSavedMsg('Standart reklam alanları kaydedildi.');
    } finally {
      setSavingAds(false);
    }
  };

  const handleNewsCoverUpload = async (file: File | undefined) => {
    if (!file) return;
    try {
      const compressed = await compressImageToWebP(file, 1920, 0.82);
      setNewsCoverUrl(compressed.dataUrl);
    } catch {
      const reader = new FileReader();
      reader.onload = () => {
        setNewsCoverUrl(String(reader.result || ''));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleCreateNews = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newsTitle.trim() || !newsContent.trim()) return;
    setSavingNews(true);
    setNewsSavedMsg('');
    try {
      createNewsArticleLocal({
        title: newsTitle,
        category: newsCategory,
        summary: newsSummary,
        content: newsContent,
        author: newsAuthor,
        coverUrl: newsCoverUrl,
        albumId: newsAlbumId || undefined,
      });
      setNewsTitle('');
      setNewsSummary('');
      setNewsContent('');
      setNewsSavedMsg('Haber yayınlandı. Paylaş butonuyla sosyal medyada paylaşabilirsiniz.');
      await onStateRefresh();
    } finally {
      setSavingNews(false);
    }
  };

  const handleDeleteNews = async (id: string) => {
    deleteNewsArticleLocal(id);
    await onStateRefresh();
  };

  return (
    <section className="max-w-7xl mx-auto px-6 lg:px-8 py-12 lg:py-16">
      {/* Studio Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <p className="text-sm font-medium text-accent">CegaAjans Fotoğrafçı Çalışma Alanı</p>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#121214] text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:border-rose-500/60 hover:text-rose-500 dark:hover:text-rose-400 transition-colors cursor-pointer"
            >
              <LogOut className="w-3 h-3" />
              <span>Kilitle / Çıkış</span>
            </button>
          </div>
          <h1 className="mt-2 font-display text-3xl lg:text-4xl font-bold text-zinc-950 dark:text-white tracking-tight">
            Stüdyo Yönetim Paneli
          </h1>
          <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
            Fotoğraflarınızı toplu yükleyin, filigran stilini özelleştirin ve albüm bağlantılarını
            müşterilerinizle paylaşın.
          </p>
        </div>

        {/* Segmented Workspace Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#121214] border border-zinc-200 dark:border-zinc-800 shadow-xs dark:shadow-none">
          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <UploadCloud className="w-3.5 h-3.5" />
            <span>Toplu Yükleme</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('albums')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'albums'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <FolderPlus className="w-3.5 h-3.5" />
            <span>Albümler ({albums.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('news')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'news'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Newspaper className="w-3.5 h-3.5" />
            <span>Haberler ({news.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('watermark')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'watermark'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Filigran Tasarımcısı</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ads')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'ads'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" />
            <span>Reklam Alanları ({editableAds.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('contact')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'contact'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <MessageCircle className="w-3.5 h-3.5" />
            <span>İletişim Kanalları</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('orders')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Receipt className="w-3.5 h-3.5" />
            <span>Siparişler ({orders.length})</span>
          </button>
        </div>
      </div>

      {/* TAB 1: BULK PHOTO UPLOAD */}
      {activeTab === 'upload' && (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-4 space-y-6">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 space-y-5 shadow-xs dark:shadow-none">
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                01. Hedef Albüm &amp; Fiyat Ayarı
              </h2>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-2">
                  Yüklenecek Albüm
                </label>
                <select
                  value={targetAlbumId}
                  onChange={(e) => setTargetAlbumId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                >
                  {albums.map((album) => (
                    <option key={album.id} value={album.id}>
                      [{album.category}] {album.title} ({photoCountByAlbum.get(album.id) || 0} kare)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-2">
                  Toplu Kare Lisans Fiyatı (₺)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={50}
                    step={10}
                    value={batchPrice}
                    onChange={(e) => setBatchPrice(Number(e.target.value))}
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 font-mono text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  />
                  {stagedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={applyBatchPriceToStaged}
                      className="px-3.5 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-accent hover:border-accent cursor-pointer"
                    >
                      Tümüne Uygula
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 pt-2 border-t border-zinc-200 dark:border-zinc-800">
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Kamera Gövdesi
                  </label>
                  <input
                    type="text"
                    value={cameraModel}
                    onChange={(e) => setCameraModel(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Objektif Bilgisi
                  </label>
                  <input
                    type="text"
                    value={lensModel}
                    onChange={(e) => setLensModel(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Yüklenen her fotoğraf seçili albümün filigran ayarıyla (
                <strong className="text-accent">{wmConfig.text}</strong>) otomatik damgalanır;
                orijinal dosya yalnızca satış sonrası açılır.
              </div>
            </div>
          </div>

          <div className="lg:col-span-8 space-y-6">
            {/* Drag & Drop Zone */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFilesSelected(e.dataTransfer.files);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`rounded-2xl border-2 border-dashed p-10 text-center transition-colors cursor-pointer ${
                dragOver
                  ? 'border-accent bg-accent/10'
                  : 'border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#121214] hover:border-accent/70'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*"
                onChange={(e) => handleFilesSelected(e.target.files)}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-xl bg-accent/15 border border-accent/40 flex items-center justify-center text-accent mx-auto">
                <ImagePlus className="w-6 h-6" />
              </div>
              <h3 className="mt-4 font-display text-xl font-bold text-zinc-950 dark:text-white">
                {processingFiles
                  ? 'Fotoğraflar Filigranlanıyor...'
                  : 'Toplu Fotoğraf Seçin veya Buraya Sürükleyin'}
              </h3>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-md mx-auto">
                Aynı anda 10, 20 veya daha fazla JPEG / PNG / WebP fotoğraf seçebilirsiniz. Her kare
                anında kanvas üzerinde filigranlanır.
              </p>
            </div>

            {uploadSuccess && (
              <div className="p-4 rounded-xl border border-accent/50 bg-accent/10 flex items-center justify-between gap-4">
                <div className="flex items-center gap-2.5 text-sm text-zinc-950 dark:text-white">
                  <Check className="w-4 h-4 text-accent shrink-0" />
                  <span>{uploadSuccess}</span>
                </div>
                {selectedAlbum && (
                  <button
                    type="button"
                    onClick={() => onOpenAlbum(selectedAlbum)}
                    className="text-xs font-bold text-accent hover:underline shrink-0 cursor-pointer"
                  >
                    Albümü Görüntüle
                  </button>
                )}
              </div>
            )}

            {uploadError && (
              <div className="p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-sm text-rose-600 dark:text-rose-300">
                {uploadError}
              </div>
            )}

            {/* Staged previews */}
            {stagedItems.length > 0 && (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 shadow-xs dark:shadow-none">
                <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
                  <div>
                    <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                      Filigranlı Yükleme Kuyruğu ({stagedItems.length} Kare)
                    </h3>
                    <p className="text-xs text-zinc-600 dark:text-zinc-400">
                      Başlık ve tekil fiyatları kontrol edip yayına alabilirsiniz.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => setStagedItems([])}
                      className="text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                    >
                      Listeyi Temizle
                    </button>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={handleBulkUploadSubmit}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors disabled:opacity-60 cursor-pointer"
                    >
                      <UploadCloud className="w-4 h-4" />
                      <span>
                        {uploading
                          ? 'Kaydediliyor...'
                          : `${stagedItems.length} Fotoğrafı Albüme Yayınla`}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {stagedItems.map((item) => (
                    <div
                      key={item.localId}
                      className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0A0A0B] p-3.5 flex gap-3.5"
                    >
                      <img
                        src={item.thumbnailDataUrl || item.previewDataUrl}
                        alt={item.title}
                        loading="lazy"
                        decoding="async"
                        className="w-24 h-20 rounded-lg object-cover shrink-0 border border-zinc-200 dark:border-zinc-800"
                      />
                      <div className="flex-1 min-w-0 space-y-2">
                        <input
                          type="text"
                          value={item.title}
                          onChange={(e) =>
                            setStagedItems((prev) =>
                              prev.map((p) =>
                                p.localId === item.localId ? { ...p, title: e.target.value } : p
                              )
                            )
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg bg-white dark:bg-[#121214] border border-zinc-300 dark:border-zinc-800 text-xs font-medium text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400 tabular-nums">
                            {item.width}×{item.height} · {item.fileSizeLabel}
                          </span>
                          <div className="flex items-center gap-1.5">
                            <input
                              type="number"
                              min={50}
                              value={item.price}
                              onChange={(e) =>
                                setStagedItems((prev) =>
                                  prev.map((p) =>
                                    p.localId === item.localId
                                      ? { ...p, price: Number(e.target.value) }
                                      : p
                                  )
                                )
                              }
                              className="w-20 px-2 py-1 rounded-lg bg-white dark:bg-[#121214] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-accent text-right focus:outline-none focus:border-accent"
                            />
                            <span className="text-xs text-zinc-500 dark:text-zinc-400">₺</span>
                            <button
                              type="button"
                              aria-label="Kaldır"
                              onClick={() =>
                                setStagedItems((prev) =>
                                  prev.filter((p) => p.localId !== item.localId)
                                )
                              }
                              className="p-1 text-zinc-500 hover:text-rose-500 dark:hover:text-rose-400 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: ALBUMS & BULK SHARE MANAGEMENT */}
      {activeTab === 'albums' && (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* New Album Form */}
          <form
            onSubmit={handleCreateAlbum}
            className="lg:col-span-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 space-y-4 h-fit shadow-xs dark:shadow-none"
          >
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              Yeni Albüm Oluştur
            </h2>

            <div>
              <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">Albüm Adı *</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="Örn: Kapadokya Balon & Gün Doğumu"
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Lig / Kategori *
                </label>
                <select
                  value={newCategory}
                  onChange={(e) => setNewCategory(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                >
                  {ALBUM_LEAGUE_CATEGORIES.map((league) => (
                    <option key={league} value={league}>
                      {league}
                    </option>
                  ))}
                  <option value="__custom__">Diğer (Özel Kategori)</option>
                </select>
                {newCategory === '__custom__' && (
                  <input
                    type="text"
                    required
                    value={customNewCategory}
                    onChange={(e) => setCustomNewCategory(e.target.value)}
                    placeholder="Özel kategori adı"
                    className="mt-2 w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  />
                )}
              </div>
              <div>
                <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">Çekim Yeri</label>
                <input
                  type="text"
                  value={newLocation}
                  onChange={(e) => setNewLocation(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#0A0A0B] p-3.5 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                Kapak Takım İsimleri &amp; Skor
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                    Ev Sahibi Takım
                  </label>
                  <input
                    type="text"
                    value={newHomeTeam}
                    onChange={(e) => setNewHomeTeam(e.target.value)}
                    placeholder="Örn: Lapta"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                    Deplasman Takım
                  </label>
                  <input
                    type="text"
                    value={newAwayTeam}
                    onChange={(e) => setNewAwayTeam(e.target.value)}
                    placeholder="Örn: Geçitkale"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                    Ev Sahibi Skor
                  </label>
                  <input
                    type="text"
                    value={newHomeScore}
                    onChange={(e) => setNewHomeScore(e.target.value)}
                    placeholder="Örn: 2"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                    Deplasman Skor
                  </label>
                  <input
                    type="text"
                    value={newAwayScore}
                    onChange={(e) => setNewAwayScore(e.target.value)}
                    placeholder="Örn: 1"
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">Tek Kare (₺)</label>
                <input
                  type="number"
                  min={50}
                  value={newPhotoPrice}
                  onChange={(e) => setNewPhotoPrice(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Tam Albüm Paketi (₺)
                </label>
                <input
                  type="number"
                  min={100}
                  value={newBundlePrice}
                  onChange={(e) => setNewBundlePrice(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">Çekim Tarihi</label>
              <input
                type="text"
                value={newShootDate}
                onChange={(e) => setNewShootDate(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">Açıklama</label>
              <textarea
                rows={2}
                value={newDescription}
                onChange={(e) => setNewDescription(e.target.value)}
                placeholder="Albüm konsepti ve lisans kapsamı..."
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent resize-none"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">Paylaşım Gizliliği</label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewVisibility('public')}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                    newVisibility === 'public'
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-zinc-300 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Herkese Açık
                </button>
                <button
                  type="button"
                  onClick={() => setNewVisibility('pin')}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                    newVisibility === 'pin'
                      ? 'border-accent bg-accent/15 text-accent'
                      : 'border-zinc-300 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400'
                  }`}
                >
                  Şifreli (PIN)
                </button>
              </div>
              {newVisibility === 'pin' && (
                <input
                  type="text"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Erişim PIN kodu"
                  className="mt-2 w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                />
              )}
            </div>

            <button
              type="submit"
              disabled={creatingAlbum}
              className="w-full py-3 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
            >
              {creatingAlbum ? 'Oluşturuluyor...' : 'Albümü Oluştur'}
            </button>
          </form>

          {/* Existing Albums List */}
          <div className="lg:col-span-8 space-y-4">
            {/* League Filter Bar */}
            <div className="overflow-x-auto pb-1">
              <div className="inline-flex items-center gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#121214] border border-zinc-200 dark:border-zinc-800 shadow-xs dark:shadow-none min-w-max">
                {studioAlbumCategories.map((cat) => {
                  const active = albumFilterCategory === cat;
                  const count =
                    cat === 'Tümü'
                      ? albums.length
                      : albums.filter(
                          (a) => (a.category || '').trim().toLowerCase() === cat.toLowerCase()
                        ).length;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => {
                        setAlbumFilterCategory(cat);
                        if (cat !== 'Tümü') {
                          setNewCategory(
                            ALBUM_LEAGUE_CATEGORIES.includes(cat) ? cat : '__custom__'
                          );
                          if (!ALBUM_LEAGUE_CATEGORIES.includes(cat)) {
                            setCustomNewCategory(cat);
                          }
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-accent text-accent-fg'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      <span>{cat}</span>
                      <span
                        className={`font-mono text-[10px] px-1.5 py-0.5 rounded-md tabular-nums ${
                          active
                            ? 'bg-black/15 text-accent-fg'
                            : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400'
                        }`}
                      >
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {filteredStudioAlbums.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-10 text-center">
                <p className="text-sm font-semibold text-zinc-950 dark:text-white">
                  {albumFilterCategory} kategorisinde henüz albüm yok
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Sol taraftaki formdan bu lige yeni bir maç albümü oluşturabilirsiniz.
                </p>
              </div>
            ) : (
              filteredStudioAlbums.map((album) => {
                const albumPhotos = photos.filter((p) => p.albumId === album.id);
                const expanded = expandedAlbumId === album.id;

                return (
                  <div
                    key={album.id}
                    className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-5 shadow-xs dark:shadow-none"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex items-center gap-4 min-w-0">
                        <img
                          src={pickBestSourceForWidth(
                            albumPhotos[0]?.thumbnailUrl || albumPhotos[0]?.previewUrl || album.coverUrl,
                            400
                          )}
                          srcSet={getResponsiveSrcSet(
                            albumPhotos[0]?.thumbnailUrl || albumPhotos[0]?.previewUrl || album.coverUrl,
                            800
                          )}
                          sizes="80px"
                          alt={album.title}
                          loading="lazy"
                          decoding="async"
                          className="w-20 h-16 rounded-xl object-cover shrink-0 border border-zinc-200 dark:border-zinc-800"
                        />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                            <select
                              aria-label={`${album.title} lig kategorisi`}
                              value={album.category}
                              onChange={(e) => handleChangeAlbumCategory(album.id, e.target.value)}
                              className="px-2 py-0.5 rounded-lg bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-accent focus:outline-none focus:border-accent cursor-pointer"
                            >
                              {ALBUM_LEAGUE_CATEGORIES.map((league) => (
                                <option key={league} value={league}>
                                  {league}
                                </option>
                              ))}
                              {!ALBUM_LEAGUE_CATEGORIES.includes(album.category) && (
                                <option value={album.category}>{album.category}</option>
                              )}
                            </select>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{albumPhotos.length} kare</span>
                            <span aria-hidden="true">·</span>
                            <span className="tabular-nums">{album.shareCount} paylaşım</span>
                          </div>
                          <h3 className="mt-1 font-display text-lg font-bold text-zinc-950 dark:text-white truncate">
                            {album.title}
                          </h3>
                          <p className="font-mono text-xs text-zinc-600 dark:text-zinc-400 tabular-nums mt-0.5">
                            Tek kare {album.defaultPhotoPrice} ₺ · Paket {album.bundlePrice} ₺
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleAlbumVisibility(album)}
                        title="Gizliliği değiştir"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent cursor-pointer"
                      >
                        {album.visibility === 'pin' ? (
                          <>
                            <Lock className="w-3.5 h-3.5 text-accent" />
                            <span>Şifreli</span>
                          </>
                        ) : (
                          <>
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Açık</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => onShareAlbum(album)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-accent hover:text-accent cursor-pointer"
                      >
                        <Share2 className="w-3.5 h-3.5" />
                        <span>Paylaş</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setTargetAlbumId(album.id);
                          setActiveTab('upload');
                        }}
                        className="px-3 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover cursor-pointer"
                      >
                        Fotoğraf Ekle
                      </button>

                      <button
                        type="button"
                        onClick={() => handleOpenScoreEditor(album)}
                        className={`px-3 py-2 rounded-xl border text-xs font-medium cursor-pointer ${
                          editingScoreAlbumId === album.id
                            ? 'border-accent text-accent bg-accent/10'
                            : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:border-accent hover:text-accent'
                        }`}
                      >
                        Takım &amp; Skor
                      </button>

                      <button
                        type="button"
                        onClick={() => setExpandedAlbumId(expanded ? null : album.id)}
                        className="px-3 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white cursor-pointer"
                      >
                        {expanded ? 'Gizle' : 'Kareler'}
                      </button>

                      <button
                        type="button"
                        aria-label={`${album.title} albümünü sil`}
                        onClick={() => handleDeleteAlbum(album.id)}
                        className="p-2 rounded-xl border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-rose-500 dark:hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {editingScoreAlbumId === album.id && (
                    <div className="mt-4 pt-4 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
                      <div>
                        <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                          Ev Sahibi Takım
                        </label>
                        <input
                          type="text"
                          value={editHomeTeam}
                          onChange={(e) => setEditHomeTeam(e.target.value)}
                          placeholder="Takım 1"
                          className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                          Ev Sahibi Skor
                        </label>
                        <input
                          type="text"
                          value={editHomeScore}
                          onChange={(e) => setEditHomeScore(e.target.value)}
                          placeholder="0"
                          className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                          Deplasman Skor
                        </label>
                        <input
                          type="text"
                          value={editAwayScore}
                          onChange={(e) => setEditAwayScore(e.target.value)}
                          placeholder="0"
                          className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 font-mono text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] text-zinc-600 dark:text-zinc-400 mb-1">
                          Deplasman Takım
                        </label>
                        <input
                          type="text"
                          value={editAwayTeam}
                          onChange={(e) => setEditAwayTeam(e.target.value)}
                          placeholder="Takım 2"
                          className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                        />
                      </div>
                      <button
                        type="button"
                        disabled={savingScore}
                        onClick={() => handleSaveAlbumScore(album.id)}
                        className="px-4 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover cursor-pointer"
                      >
                        {savingScore ? 'Kaydediliyor...' : 'Kaydet'}
                      </button>
                    </div>
                  )}

                  {expanded && (
                    <div className="mt-5 pt-4 border-t border-zinc-200 dark:border-zinc-800 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {albumPhotos.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-[#050505] overflow-hidden"
                        >
                          <img
                            src={pickBestSourceForWidth(p.thumbnailUrl || p.previewUrl, 400)}
                            srcSet={getResponsiveSrcSet(p.thumbnailUrl || p.previewUrl, 800)}
                            sizes="(max-width: 640px) 50vw, 25vw"
                            alt={p.title}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-24 object-cover"
                          />
                          <div className="p-2 flex items-center justify-between gap-2">
                            <span className="text-[11px] text-zinc-700 dark:text-zinc-300 truncate">
                              {p.photoNumber ? `#${p.photoNumber} · ` : ''}
                              {p.title}
                            </span>
                            <button
                              type="button"
                              aria-label="Fotoğrafı sil"
                              onClick={() => handleDeletePhoto(p.id)}
                              className="text-zinc-500 hover:text-rose-500 dark:hover:text-rose-400 cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* TAB 3: WATERMARK DESIGNER */}
      {activeTab === 'watermark' && (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 space-y-5 shadow-xs dark:shadow-none">
            <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              Filigran Görünüm Ayarları
            </h2>

            <div>
              <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                Filigran Metni
              </label>
              <input
                type="text"
                value={wmConfig.text}
                onChange={(e) => setWmConfig((prev) => ({ ...prev, text: e.target.value }))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-2">
                Yerleşim Deseni
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'cegaajans', label: 'CegaAjans Logo Izgara' },
                    { id: 'diagonal', label: 'Çapraz Tekrar' },
                    { id: 'center', label: 'Merkez Amblem' },
                    { id: 'corner', label: 'Alt Köşe' },
                  ] as Array<{ id: WatermarkPattern; label: string }>
                ).map((pat) => (
                  <button
                    key={pat.id}
                    type="button"
                    onClick={() => setWmConfig((prev) => ({ ...prev, pattern: pat.id }))}
                    className={`py-2 px-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                      wmConfig.pattern === pat.id
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-zinc-300 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    {pat.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-2">
                Filigran Rengi
              </label>
              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'yellow', label: 'CegaAjans Sarısı' },
                    { id: 'white', label: 'Saf Beyaz' },
                  ] as Array<{ id: WatermarkColor; label: string }>
                ).map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    onClick={() => setWmConfig((prev) => ({ ...prev, color: col.id }))}
                    className={`py-2 px-3 rounded-xl border text-xs font-semibold cursor-pointer ${
                      wmConfig.color === col.id
                        ? 'border-accent bg-accent/15 text-accent'
                        : 'border-zinc-300 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    {col.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <span className="text-zinc-600 dark:text-zinc-400">Opaklık</span>
                <span className="font-mono text-accent tabular-nums">
                  %{Math.round(wmConfig.opacity * 100)}
                </span>
              </div>
              <input
                type="range"
                min={0.15}
                max={0.75}
                step={0.02}
                value={wmConfig.opacity}
                onChange={(e) =>
                  setWmConfig((prev) => ({ ...prev, opacity: Number(e.target.value) }))
                }
                className="w-full accent-accent"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-zinc-600 dark:text-zinc-400">Yazı Boyutu</span>
                  <span className="font-mono text-zinc-950 dark:text-white tabular-nums">
                    {wmConfig.fontSize}px
                  </span>
                </div>
                <input
                  type="range"
                  min={18}
                  max={52}
                  step={2}
                  value={wmConfig.fontSize}
                  onChange={(e) =>
                    setWmConfig((prev) => ({ ...prev, fontSize: Number(e.target.value) }))
                  }
                  className="w-full accent-accent"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1.5">
                  <span className="text-zinc-600 dark:text-zinc-400">Açı</span>
                  <span className="font-mono text-zinc-950 dark:text-white tabular-nums">
                    {wmConfig.angle}°
                  </span>
                </div>
                <input
                  type="range"
                  min={-45}
                  max={45}
                  step={1}
                  value={wmConfig.angle}
                  onChange={(e) =>
                    setWmConfig((prev) => ({ ...prev, angle: Number(e.target.value) }))
                  }
                  className="w-full accent-accent"
                />
              </div>
            </div>

            {wmSavedMsg && (
              <p className="text-xs text-accent font-medium">{wmSavedMsg}</p>
            )}

            <div className="pt-2 flex flex-col gap-2.5">
              <button
                type="button"
                disabled={savingWm}
                onClick={() => handleSaveWatermark(true)}
                className="w-full py-3 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
              >
                {savingWm ? 'Kaydediliyor...' : 'Kaydet ve Tüm Albümlere Uygula'}
              </button>
              <button
                type="button"
                disabled={savingWm}
                onClick={() => handleSaveWatermark(false)}
                className="w-full py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent cursor-pointer"
              >
                Yalnızca Yeni Yüklemeler İçin Kaydet
              </button>
            </div>
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 shadow-xs dark:shadow-none">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                Canlı Kanvas Filigran Önizlemesi
              </h3>
              <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">960×640 önizleme</span>
            </div>
            <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 bg-zinc-950">
              <canvas
                ref={previewCanvasRef}
                className="w-full h-auto block"
              />
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: STANDARD AD SLOTS */}
      {activeTab === 'ads' && (
        <form onSubmit={handleSaveAds} className="mt-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                Standart Web Reklam Alanları ({editableAds.length} Yerleşim)
              </h2>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                Her alan için sponsor görseli yükleyebilir veya harici görsel URL&apos;si ve hedef
                bağlantı girebilirsiniz. Boş reklam alanları siz bilgi girene kadar sitede gizlenir.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingAds}
              className="px-5 py-2.5 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors shrink-0 cursor-pointer"
            >
              {savingAds ? 'Kaydediliyor...' : 'Reklam Alanlarını Kaydet'}
            </button>
          </div>

          {adsSavedMsg && <p className="text-xs font-medium text-accent">{adsSavedMsg}</p>}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {editableAds.map((slot) => (
              <div
                key={slot.id}
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-5 space-y-4 shadow-xs dark:shadow-none"
              >
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <h3 className="font-display text-base font-bold text-zinc-950 dark:text-white">
                      {slot.name}
                    </h3>
                    <p className="font-mono text-xs text-accent tabular-nums">
                      Standart Boyut: {slot.sizeLabel} px
                    </p>
                  </div>
                  {slot.imageUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setEditableAds((prev) =>
                          prev.map((s) => (s.id === slot.id ? { ...s, imageUrl: '' } : s))
                        )
                      }
                      className="text-xs text-rose-500 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Görseli Kaldır
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Sponsor Görseli Yükle veya URL Gir
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={slot.imageUrl || ''}
                      onChange={(e) =>
                        setEditableAds((prev) =>
                          prev.map((s) =>
                            s.id === slot.id ? { ...s, imageUrl: e.target.value } : s
                          )
                        )
                      }
                      placeholder="https://... veya sağdan dosya seçin"
                      className="flex-1 px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                    />
                    <label className="px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#0A0A0B] text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-accent hover:text-accent cursor-pointer shrink-0">
                      Görsel Seç
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => handleAdImageUpload(slot.id, e.target.files?.[0])}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Sponsor Başlığı
                    </label>
                    <input
                      type="text"
                      value={slot.sponsorTitle || ''}
                      onChange={(e) =>
                        setEditableAds((prev) =>
                          prev.map((s) =>
                            s.id === slot.id ? { ...s, sponsorTitle: e.target.value } : s
                          )
                        )
                      }
                      placeholder="Örn: X Spor Mağazası"
                      className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                      Tıklama Linki (URL)
                    </label>
                    <input
                      type="url"
                      value={slot.linkUrl || ''}
                      onChange={(e) =>
                        setEditableAds((prev) =>
                          prev.map((s) =>
                            s.id === slot.id ? { ...s, linkUrl: e.target.value } : s
                          )
                        )
                      }
                      placeholder="https://..."
                      className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </form>
      )}

      {/* TAB 5: CONTACT CHANNELS (WHATSAPP & INSTAGRAM) */}
      {activeTab === 'contact' && (
        <div className="mt-8 max-w-2xl">
          <form
            onSubmit={handleSaveContact}
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 lg:p-7 space-y-5 shadow-xs dark:shadow-none"
          >
            <div>
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                WhatsApp &amp; Instagram Yönlendirme Ayarları
              </h2>
              <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed">
                Müşterileriniz sepet üzerinden &quot;İletişime Geç&quot; butonlarına tıkladığında
                aşağıdaki hesaplara yönlendirilir.
              </p>
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                WhatsApp Telefon Numarası (Başında ülke kodu ile, boşluksuz)
              </label>
              <input
                type="text"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                placeholder="Örn: 905338889018"
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 font-mono text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Instagram Kullanıcı Adı
              </label>
              <input
                type="text"
                value={igHandle}
                onChange={(e) => setIgHandle(e.target.value)}
                placeholder="Örn: cegaajans"
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1.5">
                Sepet İletişim Mesajı
              </label>
              <textarea
                rows={3}
                value={contactNote}
                onChange={(e) => setContactNote(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent resize-none"
              />
            </div>

            {contactSavedMsg && (
              <p className="text-xs font-medium text-accent">{contactSavedMsg}</p>
            )}

            <button
              type="submit"
              disabled={savingContact}
              className="px-6 py-3 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
            >
              {savingContact ? 'Kaydediliyor...' : 'İletişim Bilgilerini Kaydet'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 6: ORDERS & REVENUE */}
      {activeTab === 'orders' && (
        <div className="mt-8 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 shadow-xs dark:shadow-none">
              <p className="text-xs text-zinc-600 dark:text-zinc-400">Tamamlanan Siparişler</p>
              <p className="mt-2 font-mono text-3xl font-bold text-zinc-950 dark:text-white tabular-nums">
                {orders.length}
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 shadow-xs dark:shadow-none">
              <p className="text-xs text-zinc-600 dark:text-zinc-400">Toplam Lisans Geliri</p>
              <p className="mt-2 font-mono text-3xl font-bold text-accent tabular-nums">
                {totalRevenue.toLocaleString('tr-TR')} ₺
              </p>
            </div>
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 shadow-xs dark:shadow-none">
              <p className="text-xs text-zinc-600 dark:text-zinc-400">Teslim Edilen Kalemler</p>
              <p className="mt-2 font-mono text-3xl font-bold text-zinc-950 dark:text-white tabular-nums">
                {orders.reduce((acc, o) => acc + o.items.length, 0)}
              </p>
            </div>
          </div>

          {orders.length === 0 ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-12 text-center shadow-xs dark:shadow-none">
              <p className="text-base font-semibold text-zinc-950 dark:text-white">
                Henüz tamamlanmış sipariş yok
              </p>
              <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
                Müşterileriniz sepet üzerinden fotoğraf veya albüm lisansı satın aldığında burada
                listelenecektir.
              </p>
            </div>
          ) : (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] overflow-x-auto shadow-xs dark:shadow-none">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-zinc-200 dark:border-zinc-800 text-xs text-zinc-500 dark:text-zinc-400">
                    <th className="py-3.5 px-5 font-medium">Sipariş No</th>
                    <th className="py-3.5 px-5 font-medium">Müşteri</th>
                    <th className="py-3.5 px-5 font-medium">Lisans İçeriği</th>
                    <th className="py-3.5 px-5 font-medium text-right">Tutar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800/70 text-sm">
                  {orders.map((order) => (
                    <tr key={order.id}>
                      <td className="py-4 px-5 font-mono text-xs text-accent">{order.id}</td>
                      <td className="py-4 px-5">
                        <p className="font-medium text-zinc-950 dark:text-white">{order.customerName}</p>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400">{order.customerEmail}</p>
                      </td>
                      <td className="py-4 px-5 text-xs text-zinc-700 dark:text-zinc-300">
                        {order.items.map((i) => i.title).join(', ')}
                      </td>
                      <td className="py-4 px-5 font-mono text-sm font-semibold text-zinc-950 dark:text-white text-right tabular-nums">
                        {order.total.toLocaleString('tr-TR')} ₺
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB: NEWS MANAGEMENT */}
      {activeTab === 'news' && (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5">
            <form
              onSubmit={handleCreateNews}
              className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-6 space-y-4 shadow-xs dark:shadow-none"
            >
              <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white flex items-center gap-2">
                <Newspaper className="w-4 h-4 text-accent" />
                <span>Yeni Haber Yayınla</span>
              </h2>

              <div>
                <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Haber Başlığı
                </label>
                <input
                  type="text"
                  required
                  value={newsTitle}
                  onChange={(e) => setNewsTitle(e.target.value)}
                  placeholder="Örn: Lapta - Geçitkale Karşılaşmasından Kareler"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Kategori
                  </label>
                  <select
                    value={newsCategory}
                    onChange={(e) => setNewsCategory(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  >
                    <option value="Maç Raporu">Maç Raporu</option>
                    <option value="Haber">Haber</option>
                    <option value="Duyuru">Duyuru</option>
                    <option value="Özel Haber">Özel Haber</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                    Yazar / Telif
                  </label>
                  <input
                    type="text"
                    value={newsAuthor}
                    onChange={(e) => setNewsAuthor(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                  İlgili Albüm (Opsiyonel)
                </label>
                <select
                  value={newsAlbumId}
                  onChange={(e) => setNewsAlbumId(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                >
                  <option value="">Albüm bağlantısı yok</option>
                  {albums.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Kapak Görseli
                </label>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-[#050505] text-xs font-medium text-zinc-800 dark:text-zinc-200 hover:border-accent cursor-pointer">
                    <ImagePlus className="w-3.5 h-3.5 text-accent" />
                    <span>Bilgisayardan Seç</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleNewsCoverUpload(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                  <select
                    value={newsCoverUrl.startsWith('data:') ? '' : newsCoverUrl}
                    onChange={(e) => e.target.value && setNewsCoverUrl(e.target.value)}
                    className="flex-1 min-w-0 px-3 py-2 rounded-lg bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300"
                  >
                    <option value="">Galeriden fotoğraf seç...</option>
                    {photos.map((p) => (
                      <option key={p.id} value={p.originalUrl || p.previewUrl}>
                        #{p.photoNumber || '---'} ({p.title})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">Kısa Özet</label>
                <input
                  type="text"
                  value={newsSummary}
                  onChange={(e) => setNewsSummary(e.target.value)}
                  placeholder="Ana sayfada görünecek kısa özet..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Haber İçeriği
                </label>
                <textarea
                  rows={5}
                  required
                  value={newsContent}
                  onChange={(e) => setNewsContent(e.target.value)}
                  placeholder="Haber detaylarını yazın..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#050505] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-900 dark:text-white focus:outline-none focus:border-accent resize-none"
                />
              </div>

              {newsSavedMsg && (
                <p className="text-xs font-medium text-accent">{newsSavedMsg}</p>
              )}

              <button
                type="submit"
                disabled={savingNews}
                className="w-full py-3 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors cursor-pointer"
              >
                {savingNews ? 'Yayınlanıyor...' : 'Haberi Yayınla'}
              </button>
            </form>
          </div>

          <div className="lg:col-span-7 space-y-4">
            {news.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-10 text-center text-sm text-zinc-500 dark:text-zinc-400 shadow-xs dark:shadow-none">
                Henüz haber eklenmemiş.
              </div>
            ) : (
              news.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#121214] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs dark:shadow-none"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-accent">
                      {item.category} · {item.shareCount} paylaşım
                    </p>
                    <h3 className="mt-1 font-display text-base font-bold text-zinc-950 dark:text-white truncate">
                      {item.title}
                    </h3>
                    <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                      {item.summary}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onShareNews(item)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:border-accent hover:text-accent cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>Paylaş</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteNews(item.id)}
                      aria-label={`${item.title} haberini sil`}
                      className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:text-rose-500 dark:hover:text-rose-400 hover:border-rose-500/50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
};
