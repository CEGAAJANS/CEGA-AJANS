import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  Eye,
  EyeOff,
  FileText,
  FolderOpen,
  Globe,
  ImageDown,
  ImagePlus,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  LogOut,
  Megaphone,
  Minus,
  Newspaper,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Trophy,
  UploadCloud,
  User,
  X,
} from 'lucide-react';
import type {
  AdSlot,
  Album,
  ContentStatus,
  KtffLeagueOption,
  KtffMatchItem,
  KtffStandingRow,
  NewsArticle,
  PhotoItem,
} from '../types';
import {
  changeAdminPassword,
  clearAdminSession,
  getAdminSession,
  loginAdmin,
  restoreAdminSession,
  subscribeAdminSession,
  type AdminSession,
} from '../lib/adminAuth';
import {
  deleteR2Keys,
  extractR2KeyFromUrl,
  requestR2SignedUrls,
  runWithConcurrency,
  uploadBlobToR2,
  uploadSingleFileToR2,
} from '../lib/r2Client';
import {
  createAlbumInSupabase,
  createNewsInSupabase,
  deleteAlbumFromSupabase,
  deleteNewsFromSupabase,
  deletePhotoFromSupabase,
  fetchPhotosByAlbumFromSupabase,
  formatAlbumDateTr,
  formatPhotoCode,
  getNextPhotoSeqNum,
  insertPhotosBatchInSupabase,
  MISSING_STATUS_COLUMN_PREFIX,
  NEWS_CATEGORIES,
  slugifyTr,
  updateAlbumInSupabase,
  updateAlbumStatusInSupabase,
  updateNewsInSupabase,
  updateNewsStatusInSupabase,
  type NewPhotoInsertRow,
} from '../data/supabaseCms';
import { ALBUM_LEAGUE_CATEGORIES, findKtffTeamLogo } from '../data/ktffStaticData';
import {
  clearManualMatchOverrideInSupabase,
  getCyprusDateKey,
  MISSING_MANUAL_MATCH_RLS_PREFIX,
  saveManualMatchOverrideInSupabase,
  type AdminManualMatchPhase,
} from '../data/supabaseMatches';
import {
  createSocialShareOgJpeg,
  formatFileSize,
  processMatchPhotoForR2,
  processNewsCoverForR2,
  supportsWebpEncoding,
} from '../utils/watermark';
import { TeamLogo } from './TeamLogo';
import { AdminExportPosterTab } from './AdminExportPosterTab';
import { AdminAdsTab } from './AdminAdsTab';
import { AdminOrderFinderCard } from './AdminOrderFinderCard';
import { getPublicShareOrigin } from '../utils/shareUrl';

interface AdminPanelProps {
  albums: Album[];
  news: NewsArticle[];
  adSlots?: AdSlot[];
  supabaseMatches: KtffMatchItem[];
  supabaseLeagues?: KtffLeagueOption[];
  supabaseStandings?: Record<string, KtffStandingRow[]>;
  onRefreshCms: (showSpinner?: boolean, includeDrafts?: boolean) => Promise<void>;
  onAdSlotsUpdated?: (slots: AdSlot[]) => void;
  onOpenAlbum: (album: Album) => void;
  onOpenNews: (article: NewsArticle) => void;
  onBackHome: () => void;
  onNotify: (msg: string) => void;
}

type AdminTab = 'albums' | 'news' | 'matches' | 'ads' | 'exports';
type StatusFilter = 'all' | 'published' | 'draft';

const DRAFT_STATUS_MIGRATION_SQL = `ALTER TABLE public.albums ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published';
ALTER TABLE public.news ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published';`;

const MANUAL_MATCH_OVERRIDE_SQL = `ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS manual_override boolean NOT NULL DEFAULT false;
ALTER TABLE public.matches ADD COLUMN IF NOT EXISTS manual_override_at timestamptz;
GRANT UPDATE ON public.matches TO authenticated;
DROP POLICY IF EXISTS "Admin update matches" ON public.matches;
CREATE POLICY "Admin update matches" ON public.matches FOR UPDATE TO authenticated USING (public.is_admin()) WITH CHECK (public.is_admin());`;

interface UploadProgressState {
  active: boolean;
  phase: string;
  uploaded: number;
  total: number;
  failed: number;
  albumTitle: string;
}

function extractIsoDateFromMatch(match: KtffMatchItem): string {
  if (match.kickoffIso) {
    const dt = new Date(match.kickoffIso);
    if (!Number.isNaN(dt.getTime())) {
      return getCyprusDateKey(dt);
    }
  }
  const dateLabel = (match.dateLabel || '').trim();
  const dotMatch = dateLabel.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})/);
  if (dotMatch) {
    return `${dotMatch[3]}-${dotMatch[2].padStart(2, '0')}-${dotMatch[1].padStart(2, '0')}`;
  }
  const trMonths: Record<string, string> = {
    ocak: '01',
    subat: '02',
    şubat: '02',
    mart: '03',
    nisan: '04',
    mayis: '05',
    mayıs: '05',
    haziran: '06',
    temmuz: '07',
    agustos: '08',
    ağustos: '08',
    eylul: '09',
    eylül: '09',
    ekim: '10',
    kasim: '11',
    kasım: '11',
    aralik: '12',
    aralık: '12',
  };
  const trMatch = dateLabel.toLocaleLowerCase('tr-TR').match(/(\d{1,2})\s+([a-zçğıöşü]+)\s+(\d{4})/);
  if (trMatch && trMonths[trMatch[2]]) {
    return `${trMatch[3]}-${trMonths[trMatch[2]]}-${trMatch[1].padStart(2, '0')}`;
  }
  return getCyprusDateKey(new Date());
}

function getTodayIso(): string {
  return getCyprusDateKey(new Date());
}

export const AdminPanel: React.FC<AdminPanelProps> = ({
  albums,
  news,
  adSlots = [],
  supabaseMatches,
  supabaseLeagues = [],
  supabaseStandings = {},
  onRefreshCms,
  onAdSlotsUpdated,
  onOpenAlbum,
  onOpenNews,
  onBackHome,
  onNotify,
}) => {
  const [session, setSession] = useState<AdminSession | null>(() => getAdminSession());
  const [checkingSession, setCheckingSession] = useState<boolean>(() => !getAdminSession());

  // Login Form State
  const [usernameInput, setUsernameInput] = useState('');
  const [passwordInput, setPasswordInput] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [loggingIn, setLoggingIn] = useState(false);
  const [authSchemaNotice, setAuthSchemaNotice] = useState(false);

  // Password Change / Recovery Modal State
  const [pwModalOpen, setPwModalOpen] = useState(false);
  const [currPw, setCurrPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [pwError, setPwError] = useState('');
  const [pwSuccess, setPwSuccess] = useState('');
  const [savingPw, setSavingPw] = useState(false);

  useEffect(() => {
    let mounted = true;
    const unsubscribe = subscribeAdminSession((nextSession) => {
      if (mounted) {
        setSession(nextSession);
      }
    });

    void restoreAdminSession().then((restored) => {
      if (!mounted) return;
      setSession(restored);
      setCheckingSession(false);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Workspace Navigation
  const [activeTab, setActiveTab] = useState<AdminTab>('albums');

  // Next Global Sequence Preview
  const [nextSeqPreview, setNextSeqPreview] = useState<number | null>(null);

  // Album Form State
  const [editingAlbumId, setEditingAlbumId] = useState<string | null>(null);
  const [selectedMatchId, setSelectedMatchId] = useState<string>('');
  const [albumTitle, setAlbumTitle] = useState('');
  const [league, setLeague] = useState<string>(ALBUM_LEAGUE_CATEGORIES[0] || 'AKSA Süper Lig');
  const [matchDate, setMatchDate] = useState<string>(getTodayIso());
  const [homeTeam, setHomeTeam] = useState('');
  const [homeLogo, setHomeLogo] = useState('');
  const [awayTeam, setAwayTeam] = useState('');
  const [awayLogo, setAwayLogo] = useState('');
  const [homeScore, setHomeScore] = useState('');
  const [awayScore, setAwayScore] = useState('');
  const [existingCoverUrl, setExistingCoverUrl] = useState('');
  const [albumStatus, setAlbumStatus] = useState<ContentStatus>('published');
  const [albumStatusFilter, setAlbumStatusFilter] = useState<StatusFilter>('all');
  const [togglingAlbumStatusId, setTogglingAlbumStatusId] = useState<string | null>(null);

  // Multi-file Queue State (500-800 photos)
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const albumOgInputRef = useRef<HTMLInputElement>(null);
  const [uploadingAlbumOg, setUploadingAlbumOg] = useState(false);
  const [albumFormError, setAlbumFormError] = useState('');
  const [albumFormSuccess, setAlbumFormSuccess] = useState('');
  const [uploadProgress, setUploadProgress] = useState<UploadProgressState>({
    active: false,
    phase: '',
    uploaded: 0,
    total: 0,
    failed: 0,
    albumTitle: '',
  });
  const [savingAlbumMeta, setSavingAlbumMeta] = useState(false);
  const [confirmDeleteAlbum, setConfirmDeleteAlbum] = useState<Album | null>(null);
  const [deletingAlbumId, setDeletingAlbumId] = useState<string | null>(null);

  // Existing Album Photos Management (Single Photo Delete & Set Cover)
  const [editingPhotos, setEditingPhotos] = useState<PhotoItem[]>([]);
  const [loadingEditingPhotos, setLoadingEditingPhotos] = useState(false);
  const [editingPhotosError, setEditingPhotosError] = useState('');
  const [editingPhotoSearch, setEditingPhotoSearch] = useState('');
  const [editingPhotoPage, setEditingPhotoPage] = useState(0);
  const [settingCoverPhotoId, setSettingCoverPhotoId] = useState<string | null>(null);
  const [confirmDeletePhoto, setConfirmDeletePhoto] = useState<PhotoItem | null>(null);
  const [deletingPhotoId, setDeletingPhotoId] = useState<string | null>(null);

  // News Form State
  const [editingNewsId, setEditingNewsId] = useState<string | null>(null);
  const [newsTitle, setNewsTitle] = useState('');
  const [newsCategory, setNewsCategory] = useState<string>(NEWS_CATEGORIES[0]);
  const [newsDate, setNewsDate] = useState<string>(getTodayIso());
  const [newsSummary, setNewsSummary] = useState('');
  const [newsContent, setNewsContent] = useState('');
  const [newsCoverUrl, setNewsCoverUrl] = useState('');
  const [newsOriginalCoverUrl, setNewsOriginalCoverUrl] = useState('');
  const [newsStatus, setNewsStatus] = useState<ContentStatus>('published');
  const [newsStatusFilter, setNewsStatusFilter] = useState<StatusFilter>('all');
  const [newsSearchQuery, setNewsSearchQuery] = useState('');
  const [togglingNewsStatusId, setTogglingNewsStatusId] = useState<string | null>(null);
  const [uploadingNewsCover, setUploadingNewsCover] = useState(false);
  const [savingNews, setSavingNews] = useState(false);
  const [newsError, setNewsError] = useState('');
  const [newsSuccess, setNewsSuccess] = useState('');
  const [confirmDeleteNews, setConfirmDeleteNews] = useState<NewsArticle | null>(null);
  const [deletingNewsId, setDeletingNewsId] = useState<string | null>(null);
  const [schemaSqlNotice, setSchemaSqlNotice] = useState(false);
  const [copiedSql, setCopiedSql] = useState(false);
  const newsCoverInputRef = useRef<HTMLInputElement>(null);
  const newsFormRef = useRef<HTMLFormElement>(null);
  const newsTitleInputRef = useRef<HTMLInputElement>(null);

  // M2 Manual Match Override State (only touches a match when admin clicks Kaydet)
  interface MatchDraftEdit {
    homeScore: number;
    awayScore: number;
    phase: AdminManualMatchPhase;
    minute: string;
    halfTimeScore: string;
  }
  const [matchSearchQuery, setMatchSearchQuery] = useState('');
  const [matchLeagueFilter, setMatchLeagueFilter] = useState<string>('all');
  const [matchQuickFilter, setMatchQuickFilter] = useState<'active' | 'all' | 'manual'>('active');
  const [matchDrafts, setMatchDrafts] = useState<Record<string, MatchDraftEdit>>({});
  const [savingMatchId, setSavingMatchId] = useState<string | null>(null);
  const [matchOverrideError, setMatchOverrideError] = useState('');
  const [matchRlsNotice, setMatchRlsNotice] = useState(false);
  const [copiedMatchSql, setCopiedMatchSql] = useState(false);
  const [copiedShareKey, setCopiedShareKey] = useState<string | null>(null);

  const handleCopyAlbumShareText = async (alb: Album) => {
    const shareUrl = `${getPublicShareOrigin()}/?album=${encodeURIComponent(alb.slug)}`;
    const hasScore =
      Boolean(alb.homeTeam && alb.awayTeam) &&
      alb.homeScore !== undefined &&
      alb.homeScore !== '' &&
      alb.awayScore !== undefined &&
      alb.awayScore !== '';
    const headline = hasScore
      ? `${alb.homeTeam} ${alb.homeScore} - ${alb.awayScore} ${alb.awayTeam}`
      : alb.title;
    const datePart = alb.shootDate ? formatAlbumDateTr(alb.shootDate) : '';
    const countPart = typeof alb.photoCount === 'number' && alb.photoCount > 0 ? `${alb.photoCount} kare` : '';
    const metaLine = [datePart, countPart].filter(Boolean).join(' · ');
    const pinNote = alb.visibility === 'pin' ? '\n🔒 Bu albüm şifre korumalıdır.' : '';

    const text = [
      `📸 [${alb.category}] ${headline}`,
      metaLine
        ? `${metaLine} CegaAjans objektifinden yayında!`
        : 'CegaAjans objektifinden yeni maç albümü yayında!',
      '',
      'Albümü incele ve fotoğraflarını seç:',
      shareUrl + pinNote,
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      const key = `album:${alb.id}`;
      setCopiedShareKey(key);
      onNotify('Albüm paylaşım metni panoya kopyalandı!');
      setTimeout(() => {
        setCopiedShareKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      onNotify('Paylaşım metni kopyalanamadı — tarayıcı iznini kontrol edin.');
    }
  };

  const handleCopyNewsShareText = async (article: NewsArticle) => {
    const shareUrl = `${getPublicShareOrigin()}/?haber=${encodeURIComponent(article.slug)}`;
    const lines = [`📰 [${article.category || 'Haber'}] ${article.title}`];
    if (article.summary?.trim()) {
      lines.push('', article.summary.trim());
    }
    lines.push('', 'Haberi oku:', shareUrl);

    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      const key = `news:${article.id}`;
      setCopiedShareKey(key);
      onNotify('Haber paylaşım metni panoya kopyalandı!');
      setTimeout(() => {
        setCopiedShareKey((prev) => (prev === key ? null : prev));
      }, 2200);
    } catch {
      onNotify('Paylaşım metni kopyalanamadı — tarayıcı iznini kontrol edin.');
    }
  };

  const loadNextSeq = useCallback(async () => {
    try {
      const next = await getNextPhotoSeqNum(editingAlbumId);
      setNextSeqPreview(next);
    } catch {
      setNextSeqPreview(editingAlbumId ? null : 1);
    }
  }, [editingAlbumId]);

  useEffect(() => {
    if (session) {
      void loadNextSeq();
    }
  }, [session, albums.length, editingAlbumId, loadNextSeq]);

  const loadEditingAlbumPhotos = useCallback(async (albumId: string) => {
    setLoadingEditingPhotos(true);
    setEditingPhotosError('');
    try {
      const photos = await fetchPhotosByAlbumFromSupabase(albumId, 100);
      setEditingPhotos(photos);
    } catch (err) {
      setEditingPhotosError(
        err instanceof Error ? err.message : 'Albüm fotoğrafları yüklenemedi.'
      );
    } finally {
      setLoadingEditingPhotos(false);
    }
  }, []);

  useEffect(() => {
    if (!session || !editingAlbumId) {
      setEditingPhotos([]);
      setEditingPhotosError('');
      setEditingPhotoSearch('');
      setEditingPhotoPage(0);
      return;
    }
    setEditingPhotoSearch('');
    setEditingPhotoPage(0);
    void loadEditingAlbumPhotos(editingAlbumId);
  }, [session, editingAlbumId, loadEditingAlbumPhotos]);

  const ADMIN_PHOTOS_PER_PAGE = 36;

  const filteredEditingPhotos = useMemo(() => {
    const q = editingPhotoSearch.trim().toLocaleLowerCase('tr-TR').replace(/^#+/, '');
    if (!q) return editingPhotos;
    return editingPhotos.filter((ph) => {
      const code = (ph.code || '').replace(/^#+/, '').toLocaleLowerCase('tr-TR');
      const fname = (ph.filename || '').toLocaleLowerCase('tr-TR');
      const num = ph.seqNum ? String(ph.seqNum) : '';
      return code.includes(q) || fname.includes(q) || num.includes(q);
    });
  }, [editingPhotos, editingPhotoSearch]);

  const totalEditingPhotoPages = Math.max(
    1,
    Math.ceil(filteredEditingPhotos.length / ADMIN_PHOTOS_PER_PAGE)
  );
  const safeEditingPhotoPage = Math.min(editingPhotoPage, totalEditingPhotoPages - 1);
  const pagedEditingPhotos = useMemo(() => {
    const start = safeEditingPhotoPage * ADMIN_PHOTOS_PER_PAGE;
    return filteredEditingPhotos.slice(start, start + ADMIN_PHOTOS_PER_PAGE);
  }, [filteredEditingPhotos, safeEditingPhotoPage]);

  const sortedMatchesForDropdown = useMemo(() => {
    return [...supabaseMatches].sort((a, b) => {
      const tA = a.kickoffIso ? new Date(a.kickoffIso).getTime() : 0;
      const tB = b.kickoffIso ? new Date(b.kickoffIso).getTime() : 0;
      return tB - tA;
    });
  }, [supabaseMatches]);

  const totalSelectedBytes = useMemo(
    () => selectedFiles.reduce((sum, f) => sum + f.size, 0),
    [selectedFiles]
  );

  const albumCounts = useMemo(() => {
    const draft = albums.filter((a) => a.status === 'draft').length;
    const published = albums.length - draft;
    const totalViews = albums.reduce((sum, a) => sum + (a.viewCount ?? 0), 0);
    return { all: albums.length, published, draft, totalViews };
  }, [albums]);

  const filteredAlbums = useMemo(() => {
    if (albumStatusFilter === 'published') return albums.filter((a) => a.status !== 'draft');
    if (albumStatusFilter === 'draft') return albums.filter((a) => a.status === 'draft');
    return albums;
  }, [albums, albumStatusFilter]);

  const newsCounts = useMemo(() => {
    const draft = news.filter((n) => n.status === 'draft').length;
    const published = news.length - draft;
    const totalViews = news.reduce((sum, n) => sum + (n.viewCount ?? 0), 0);
    return { all: news.length, published, draft, totalViews };
  }, [news]);

  const filteredNews = useMemo(() => {
    const q = newsSearchQuery.trim().toLocaleLowerCase('tr-TR');
    return news.filter((n) => {
      const matchesStatus =
        newsStatusFilter === 'published'
          ? n.status !== 'draft'
          : newsStatusFilter === 'draft'
            ? n.status === 'draft'
            : true;
      if (!matchesStatus) return false;
      if (!q) return true;
      return (
        n.title.toLocaleLowerCase('tr-TR').includes(q) ||
        (n.category || '').toLocaleLowerCase('tr-TR').includes(q) ||
        (n.summary || '').toLocaleLowerCase('tr-TR').includes(q)
      );
    });
  }, [news, newsStatusFilter, newsSearchQuery]);

  const matchLeagueOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of supabaseMatches) {
      const slug = m.leagueSlug || 'other';
      const label = m.leagueName || 'Diğer Lig';
      if (!map.has(slug)) map.set(slug, label);
    }
    return Array.from(map.entries()).map(([slug, name]) => ({ slug, name }));
  }, [supabaseMatches]);

  const filteredAdminMatches = useMemo(() => {
    const todayKey = getTodayIso();
    const q = matchSearchQuery.trim().toLocaleLowerCase('tr-TR');
    return sortedMatchesForDropdown
      .filter((m) => {
        if (matchLeagueFilter !== 'all' && (m.leagueSlug || 'other') !== matchLeagueFilter) {
          return false;
        }
        if (matchQuickFilter === 'manual') {
          if (!m.manualOverride) return false;
        } else if (matchQuickFilter === 'active') {
          const matchDay = extractIsoDateFromMatch(m);
          const isRecentWindow =
            m.isLive ||
            m.isHalfTime ||
            m.manualOverride ||
            matchDay === todayKey ||
            (m.kickoffIso ? Math.abs(Date.now() - Date.parse(m.kickoffIso)) <= 48 * 3600_000 : false);
          if (!isRecentWindow) return false;
        }
        if (!q) return true;
        return (
          m.homeTeam.toLocaleLowerCase('tr-TR').includes(q) ||
          m.awayTeam.toLocaleLowerCase('tr-TR').includes(q) ||
          (m.leagueName || '').toLocaleLowerCase('tr-TR').includes(q)
        );
      })
      .slice(0, 40);
  }, [sortedMatchesForDropdown, matchLeagueFilter, matchQuickFilter, matchSearchQuery]);

  const getMatchDraft = (m: KtffMatchItem): MatchDraftEdit => {
    const existing = matchDrafts[m.id];
    if (existing) return existing;
    const defaultPhase: AdminManualMatchPhase = m.isHalfTime
      ? 'Devre Arası'
      : m.isLive
        ? 'Canlı'
        : m.isPlayed
          ? 'Maç Sonucu'
          : 'Programda';
    const parsedHome = Number.parseInt(m.homeScore, 10);
    const parsedAway = Number.parseInt(m.awayScore, 10);
    return {
      homeScore: Number.isFinite(parsedHome) ? parsedHome : 0,
      awayScore: Number.isFinite(parsedAway) ? parsedAway : 0,
      phase: defaultPhase,
      minute: m.minute && m.minute !== 'İY' && m.minute !== 'MS' ? m.minute : '',
      halfTimeScore: m.halfTimeScore || '',
    };
  };

  const updateMatchDraft = (m: KtffMatchItem, patch: Partial<MatchDraftEdit>) => {
    const current = getMatchDraft(m);
    const next: MatchDraftEdit = { ...current, ...patch };
    if (patch.phase === 'Devre Arası' && !next.halfTimeScore.trim()) {
      next.halfTimeScore = `${next.homeScore} - ${next.awayScore}`;
    }
    setMatchDrafts((prev) => ({ ...prev, [m.id]: next }));
  };

  const handleSaveManualMatch = async (m: KtffMatchItem) => {
    const draft = getMatchDraft(m);
    setSavingMatchId(m.id);
    setMatchOverrideError('');
    try {
      await saveManualMatchOverrideInSupabase({
        matchId: m.id,
        homeScore: draft.phase === 'Programda' ? null : draft.homeScore,
        awayScore: draft.phase === 'Programda' ? null : draft.awayScore,
        phase: draft.phase,
        minute: draft.minute,
        halfTimeScore: draft.halfTimeScore,
      });
      onNotify(`${m.homeTeam} - ${m.awayTeam} (${draft.phase}) kaydedildi.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Maç güncellenemedi.';
      if (msg.startsWith(MISSING_MANUAL_MATCH_RLS_PREFIX)) {
        setMatchRlsNotice(true);
        setMatchOverrideError(msg.slice(MISSING_MANUAL_MATCH_RLS_PREFIX.length).trim());
      } else {
        setMatchOverrideError(msg);
      }
    } finally {
      setSavingMatchId(null);
    }
  };

  const handleClearManualMatch = async (m: KtffMatchItem) => {
    setSavingMatchId(m.id);
    setMatchOverrideError('');
    try {
      await clearManualMatchOverrideInSupabase(m.id);
      setMatchDrafts((prev) => {
        const copy = { ...prev };
        delete copy[m.id];
        return copy;
      });
      onNotify(`${m.homeTeam} - ${m.awayTeam} otomatik KTFF senkronizasyonuna döndü.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Kilit kaldırılamadı.';
      if (msg.startsWith(MISSING_MANUAL_MATCH_RLS_PREFIX)) {
        setMatchRlsNotice(true);
        setMatchOverrideError(msg.slice(MISSING_MANUAL_MATCH_RLS_PREFIX.length).trim());
      } else {
        setMatchOverrideError(msg);
      }
    } finally {
      setSavingMatchId(null);
    }
  };

  const formatCmsError = (err: unknown, fallback: string): string => {
    const msg = err instanceof Error ? err.message : fallback;
    if (msg.startsWith(MISSING_STATUS_COLUMN_PREFIX)) {
      setSchemaSqlNotice(true);
      return msg.slice(MISSING_STATUS_COLUMN_PREFIX.length).trim();
    }
    return msg;
  };

  // Auth handlers
  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setAuthSchemaNotice(false);
    setLoggingIn(true);
    try {
      const res = await loginAdmin(usernameInput, passwordInput);
      if (!res.ok || !res.session) {
        if (res.schemaMissing) {
          setAuthSchemaNotice(true);
        }
        setLoginError(res.error || 'Giriş başarısız.');
        return;
      }
      setSession(res.session);
      setUsernameInput('');
      setPasswordInput('');
      void onRefreshCms(false, true);
      onNotify('Yönetim paneli oturumu doğrulandı.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await clearAdminSession();
    setSession(null);
    setUsernameInput('');
    setPasswordInput('');
    void onRefreshCms(false, false);
    onNotify('Yönetim paneli oturumu kapatıldı.');
  };

  const handlePasswordChangeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    setPwSuccess('');
    setSavingPw(true);
    try {
      const res = await changeAdminPassword(currPw, newPw, confirmPw);
      if (!res.ok) {
        setPwError(res.error || 'Şifre güncellenemedi.');
        return;
      }
      setPwSuccess('Yönetici şifresi sunucuda başarıyla güncellendi.');
      setCurrPw('');
      setNewPw('');
      setConfirmPw('');
      setTimeout(() => {
        setPwModalOpen(false);
        setPwSuccess('');
      }, 1200);
    } finally {
      setSavingPw(false);
    }
  };

  // KTFF Match Auto-Fill handler
  const handleSelectKtffMatch = (matchId: string) => {
    setSelectedMatchId(matchId);
    if (!matchId) return;
    const found = supabaseMatches.find((m) => m.id === matchId);
    if (!found) return;

    const hTeam = found.homeTeam || '';
    const aTeam = found.awayTeam || '';
    const hLogo = found.homeLogo || findKtffTeamLogo(hTeam) || '';
    const aLogo = found.awayLogo || findKtffTeamLogo(aTeam) || '';
    const hScore = found.homeScore && found.homeScore !== '-' ? found.homeScore : '';
    const aScore = found.awayScore && found.awayScore !== '-' ? found.awayScore : '';

    setHomeTeam(hTeam);
    setHomeLogo(hLogo);
    setAwayTeam(aTeam);
    setAwayLogo(aLogo);
    setHomeScore(hScore);
    setAwayScore(aScore);
    setLeague(found.leagueName || ALBUM_LEAGUE_CATEGORIES[0]);
    setMatchDate(extractIsoDateFromMatch(found));
    setAlbumTitle(hTeam && aTeam ? `${hTeam} - ${aTeam}` : albumTitle);
  };

  const resetAlbumForm = () => {
    setEditingAlbumId(null);
    setSelectedMatchId('');
    setAlbumTitle('');
    setLeague(ALBUM_LEAGUE_CATEGORIES[0] || 'AKSA Süper Lig');
    setMatchDate(getTodayIso());
    setHomeTeam('');
    setHomeLogo('');
    setAwayTeam('');
    setAwayLogo('');
    setHomeScore('');
    setAwayScore('');
    setExistingCoverUrl('');
    setAlbumStatus('published');
    setSelectedFiles([]);
    setAlbumFormError('');
  };

  const handleStartEditAlbum = (album: Album) => {
    setEditingAlbumId(album.id);
    setSelectedMatchId('');
    setAlbumTitle(album.title);
    setLeague(album.category || ALBUM_LEAGUE_CATEGORIES[0]);
    setMatchDate(album.shootDate || getTodayIso());
    setHomeTeam(album.homeTeam || '');
    setHomeLogo(album.homeLogo || findKtffTeamLogo(album.homeTeam) || '');
    setAwayTeam(album.awayTeam || '');
    setAwayLogo(album.awayLogo || findKtffTeamLogo(album.awayTeam) || '');
    setHomeScore(album.homeScore ?? '');
    setAwayScore(album.awayScore ?? '');
    setExistingCoverUrl(album.coverUrl || '');
    setAlbumStatus(album.status === 'draft' ? 'draft' : 'published');
    setSelectedFiles([]);
    setAlbumFormError('');
    setAlbumFormSuccess('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUploadAlbumOgCover = async (file: File | undefined) => {
    if (!file || !editingAlbumId) return;
    setAlbumFormError('');
    setUploadingAlbumOg(true);
    try {
      const ogRes = await createSocialShareOgJpeg(file, {
        watermarked: true,
        targetW: 1600,
        targetH: 840,
        quality: 0.92,
      });
      await uploadSingleFileToR2(`albums/${editingAlbumId}/og-share.jpg`, ogRes.blob, ogRes.mimeType);
      const msg = 'Albüm için 1600×840 HD Filigranlı Facebook paylaşım kapağı güncellendi!';
      setAlbumFormSuccess(msg);
      onNotify(msg);
    } catch (err) {
      setAlbumFormError(
        err instanceof Error ? err.message : 'HD sosyal medya paylaşım kapağı yüklenemedi.'
      );
    } finally {
      setUploadingAlbumOg(false);
    }
  };

  const handleAddFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    setAlbumFormError('');
    const valid = Array.from(fileList).filter((f) => {
      const lower = f.name.toLowerCase();
      return (
        f.type.startsWith('image/') ||
        lower.endsWith('.jpg') ||
        lower.endsWith('.jpeg') ||
        lower.endsWith('.png') ||
        lower.endsWith('.webp')
      );
    });
    if (valid.length === 0) {
      setAlbumFormError('Lütfen yalnızca JPG, PNG veya WebP formatında fotoğraf seçin.');
      return;
    }
    // Sort naturally by filename so camera sequences (IMG_0001, IMG_0002...) preserve order
    valid.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    setSelectedFiles((prev) => [...prev, ...valid]);
  };

  const handleSubmitAlbumAndUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlbumFormError('');
    setAlbumFormSuccess('');

    const resolvedTitle =
      albumTitle.trim() || [homeTeam.trim(), awayTeam.trim()].filter(Boolean).join(' - ');

    if (!resolvedTitle) {
      setAlbumFormError('Lütfen albüm başlığı veya takım isimlerini girin.');
      return;
    }

    if (!editingAlbumId && selectedFiles.length === 0) {
      setAlbumFormError('Yeni maç albümü oluşturmak için en az 1 fotoğraf seçin.');
      return;
    }

    // Case A: Editing album metadata only (no new photos added)
    if (editingAlbumId && selectedFiles.length === 0) {
      setSavingAlbumMeta(true);
      try {
        await updateAlbumInSupabase(editingAlbumId, {
          title: resolvedTitle,
          league,
          matchDate,
          homeTeam,
          awayTeam,
          homeLogo,
          awayLogo,
          homeScore,
          awayScore,
          status: albumStatus,
        });
        await onRefreshCms(false, true);
        const statusMsg =
          albumStatus === 'draft'
            ? `"${resolvedTitle}" taslak olarak güncellendi.`
            : `"${resolvedTitle}" albüm bilgileri güncellendi.`;
        setAlbumFormSuccess(statusMsg);
        onNotify(statusMsg);
        resetAlbumForm();
      } catch (err) {
        setAlbumFormError(formatCmsError(err, 'Albüm güncellenemedi.'));
      } finally {
        setSavingAlbumMeta(false);
      }
      return;
    }

    // Case B: Create album (or update existing album) + 5-parallel R2 bulk photo upload
    const filesToUpload = [...selectedFiles];
    const totalCount = filesToUpload.length;
    setUploadProgress({
      active: true,
      phase: 'Albüm sıra numarası (#0001...) ve kayıt hazırlanıyor...',
      uploaded: 0,
      total: totalCount,
      failed: 0,
      albumTitle: resolvedTitle,
    });

    try {
      const startSeq = await getNextPhotoSeqNum(editingAlbumId);
      const existingAlbumRecord = editingAlbumId
        ? albums.find((a) => a.id === editingAlbumId)
        : undefined;
      const hadExistingCover = Boolean(
        existingCoverUrl.trim() || existingAlbumRecord?.coverUrl?.trim()
      );
      // Yeni veya henüz kapak fotoğrafı olmayan albümleri, tüm fotoğraflar R2'ye yüklenip
      // kapak görseli atanana kadar veritabanında 'draft' (gizli) tutuyoruz.
      const interimStatus: ContentStatus =
        !editingAlbumId || !hadExistingCover
          ? 'draft'
          : existingAlbumRecord?.status === 'draft' || albumStatus === 'draft'
            ? 'draft'
            : 'published';

      let targetAlbum: Album;
      if (editingAlbumId) {
        targetAlbum = await updateAlbumInSupabase(editingAlbumId, {
          title: resolvedTitle,
          league,
          matchDate,
          homeTeam,
          awayTeam,
          homeLogo,
          awayLogo,
          homeScore,
          awayScore,
          status: interimStatus,
        });
      } else {
        targetAlbum = await createAlbumInSupabase({
          title: resolvedTitle,
          league,
          matchDate,
          homeTeam,
          awayTeam,
          homeLogo,
          awayLogo,
          homeScore,
          awayScore,
          coverUrl: '',
          photoCount: 0,
          status: 'draft',
        });
      }

      const canEncodeWebp = await supportsWebpEncoding();
      const targetMime: 'image/webp' | 'image/jpeg' = canEncodeWebp ? 'image/webp' : 'image/jpeg';
      const targetExt = canEncodeWebp ? 'webp' : 'jpg';

      const folderSlug = slugifyTr(resolvedTitle) || targetAlbum.id.slice(0, 8);
      const jobs = filesToUpload.map((file, idx) => {
        const seqNum = startSeq + idx;
        const code = formatPhotoCode(seqNum);
        const key = `albums/${targetAlbum.id}/${folderSlug}-${String(seqNum).padStart(4, '0')}.${targetExt}`;
        return {
          file,
          idx,
          seqNum,
          code,
          key,
        };
      });

      setUploadProgress((prev) => ({
        ...prev,
        phase: `Cloudflare R2 imzalı yükleme bağlantıları alınıyor (${totalCount} fotoğraf)...`,
      }));

      const signedMap = await requestR2SignedUrls(
        jobs.map((j) => j.key),
        targetMime
      );

      setUploadProgress((prev) => ({
        ...prev,
        phase: '1200px WebP dönüştürme, filigranlama & 5’li paralel R2 yükleme devam ediyor...',
      }));

      let uploadedCount = 0;
      let failedCount = 0;
      let firstCoverUrl = existingCoverUrl || targetAlbum.coverUrl || '';
      const pendingDbRows: NewPhotoInsertRow[] = [];
      let flushingPromise: Promise<void> = Promise.resolve();
      const firstErrors: string[] = [];

      const flushPendingRows = async (forceAll = false) => {
        if (pendingDbRows.length === 0) return;
        if (!forceAll && pendingDbRows.length < 25) return;
        const batch = pendingDbRows.splice(0, pendingDbRows.length);
        await insertPhotosBatchInSupabase(batch);
      };

      const existingCount = editingAlbumId ? targetAlbum.photoCount || 0 : 0;

      await runWithConcurrency(jobs, 5, async (job) => {
        const signed = signedMap.get(job.key);
        if (!signed) {
          failedCount += 1;
          if (firstErrors.length < 3) {
            firstErrors.push(`${job.file.name}: R2 imzalı URL alınamadı.`);
          }
          setUploadProgress((prev) => ({ ...prev, failed: failedCount }));
          return;
        }

        try {
          const processed = await processMatchPhotoForR2(job.file, job.code, 1200, 0.8, targetMime);
          await uploadBlobToR2(signed.uploadUrl, processed.blob, processed.mimeType, job.key);

          if (!firstCoverUrl && job.idx === 0) {
            firstCoverUrl = signed.publicUrl;
          } else if (!firstCoverUrl) {
            firstCoverUrl = signed.publicUrl;
          }

          pendingDbRows.push({
            album_id: targetAlbum.id,
            seq_num: job.seqNum,
            code: job.code,
            original_filename: job.file.name,
            url: signed.publicUrl,
            sort_order: existingCount + job.idx,
          });

          uploadedCount += 1;
          setUploadProgress((prev) => ({
            ...prev,
            uploaded: uploadedCount,
            failed: failedCount,
          }));

          if (pendingDbRows.length >= 25) {
            flushingPromise = flushingPromise.then(() => flushPendingRows(false));
            await flushingPromise;
          }
        } catch (err) {
          failedCount += 1;
          const msg = err instanceof Error ? err.message : 'Yükleme hatası';
          if (firstErrors.length < 3) {
            firstErrors.push(`${job.file.name}: ${msg}`);
          }
          setUploadProgress((prev) => ({ ...prev, failed: failedCount }));
        }
      });

      await flushingPromise;
      await flushPendingRows(true);

      // Generate and upload dedicated 1600x840 HD watermarked JPEG social share cover (og-share.jpg)
      if (!hadExistingCover && filesToUpload[0]) {
        try {
          const ogRes = await createSocialShareOgJpeg(filesToUpload[0], {
            watermarked: true,
            watermarkCode: formatPhotoCode(startSeq),
            targetW: 1600,
            targetH: 840,
            quality: 0.92,
          });
          await uploadSingleFileToR2(`albums/${targetAlbum.id}/og-share.jpg`, ogRes.blob, ogRes.mimeType);
        } catch (ogErr) {
          console.warn('[OG] Albüm sosyal medya kapağı yüklenemedi:', ogErr);
        }
      }

      // Update album cover_url (first uploaded photo), total photo_count, and finalize status
      // only AFTER photos and cover are ready (never publish an empty/coverless album!)
      const finalPhotoCount = existingCount + uploadedCount;
      const resolvedFinalStatus: ContentStatus =
        uploadedCount > 0 || hadExistingCover ? albumStatus : 'draft';
      await updateAlbumInSupabase(targetAlbum.id, {
        coverUrl: firstCoverUrl || targetAlbum.coverUrl || '',
        photoCount: finalPhotoCount,
        status: resolvedFinalStatus,
      });

      await onRefreshCms(false, true);
      await loadNextSeq();

      if (uploadedCount > 0) {
        const codeRange = `${formatPhotoCode(startSeq)} - ${formatPhotoCode(
          startSeq + uploadedCount - 1
        )}`;
        const summaryMsg =
          failedCount > 0
            ? `"${resolvedTitle}" kaydedildi: ${uploadedCount} / ${totalCount} fotoğraf yüklendi (${codeRange}), ${failedCount} hata oluştu.`
            : albumStatus === 'draft'
              ? `"${resolvedTitle}" taslak olarak kaydedildi! ${uploadedCount} fotoğraf (${codeRange}) yüklendi; yayınlayana kadar ziyaretçilere gizli kalacak.`
              : `"${resolvedTitle}" yayında! ${uploadedCount} fotoğraf (${codeRange}) Cloudflare R2 ve Supabase'e kaydedildi.`;
        setAlbumFormSuccess(summaryMsg);
        onNotify(summaryMsg);
        if (firstErrors.length > 0) {
          setAlbumFormError(firstErrors.join(' · '));
        }
        resetAlbumForm();
      } else {
        setAlbumFormError(
          firstErrors[0] ||
            'Fotoğraflar Cloudflare R2’ye yüklenemedi. Lütfen r2-sign ayarlarını ve bağlantınızı kontrol edin.'
        );
      }
    } catch (err) {
      setAlbumFormError(formatCmsError(err, 'Toplu yükleme sırasında hata oluştu.'));
    } finally {
      setUploadProgress((prev) => ({ ...prev, active: false }));
    }
  };

  const handleToggleAlbumStatus = async (album: Album) => {
    const nextStatus: ContentStatus = album.status === 'draft' ? 'published' : 'draft';
    setTogglingAlbumStatusId(album.id);
    setAlbumFormError('');
    try {
      await updateAlbumStatusInSupabase(album.id, nextStatus);
      await onRefreshCms(false, true);
      if (editingAlbumId === album.id) {
        setAlbumStatus(nextStatus);
      }
      onNotify(
        nextStatus === 'published'
          ? `"${album.title}" albümü yayına alındı.`
          : `"${album.title}" albümü taslağa çekildi (ziyaretçilere gizlendi).`
      );
    } catch (err) {
      setAlbumFormError(formatCmsError(err, 'Albüm yayın durumu değiştirilemedi.'));
    } finally {
      setTogglingAlbumStatusId(null);
    }
  };

  const handleConfirmDeleteAlbum = async () => {
    if (!confirmDeleteAlbum) return;
    const target = confirmDeleteAlbum;
    setDeletingAlbumId(target.id);
    setAlbumFormError('');
    try {
      await deleteAlbumFromSupabase(target.id);
      if (editingAlbumId === target.id) {
        resetAlbumForm();
      }
      await onRefreshCms(false, true);
      await loadNextSeq();
      onNotify(`"${target.title}" albümü ve fotoğrafları silindi.`);
    } catch (err) {
      setAlbumFormError(err instanceof Error ? err.message : 'Albüm silinemedi.');
    } finally {
      setDeletingAlbumId(null);
      setConfirmDeleteAlbum(null);
    }
  };

  const handleSetPhotoAsCover = async (photo: PhotoItem) => {
    if (!editingAlbumId || !photo.previewUrl) return;
    setSettingCoverPhotoId(photo.id);
    setEditingPhotosError('');
    setAlbumFormError('');
    try {
      await updateAlbumInSupabase(editingAlbumId, { coverUrl: photo.previewUrl });
      setExistingCoverUrl(photo.previewUrl);
      await onRefreshCms(false, true);
      const label = photo.code || photo.filename || 'Seçili kare';
      onNotify(`${label} albüm kapağı olarak ayarlandı.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Albüm kapağı güncellenemedi.';
      setEditingPhotosError(msg);
    } finally {
      setSettingCoverPhotoId(null);
    }
  };

  const handleConfirmDeletePhoto = async () => {
    if (!confirmDeletePhoto || !editingAlbumId) return;
    const target = confirmDeletePhoto;
    setDeletingPhotoId(target.id);
    setEditingPhotosError('');
    setAlbumFormError('');
    try {
      await deletePhotoFromSupabase(target.id, target.albumId, target.previewUrl);
      const remaining = editingPhotos.filter((ph) => ph.id !== target.id);
      setEditingPhotos(remaining);

      if (existingCoverUrl && existingCoverUrl === target.previewUrl) {
        const fallbackCover = remaining[0]?.previewUrl || '';
        await updateAlbumInSupabase(editingAlbumId, { coverUrl: fallbackCover });
        setExistingCoverUrl(fallbackCover);
      }

      await onRefreshCms(false, true);
      await loadNextSeq();
      const label = target.code || target.filename || 'Fotoğraf';
      onNotify(`${label} kalıcı olarak silindi.`);
    } catch (err) {
      setEditingPhotosError(err instanceof Error ? err.message : 'Fotoğraf silinemedi.');
    } finally {
      setDeletingPhotoId(null);
      setConfirmDeletePhoto(null);
    }
  };

  // News handlers
  const resetNewsForm = () => {
    setEditingNewsId(null);
    setNewsTitle('');
    setNewsCategory(NEWS_CATEGORIES[0]);
    setNewsDate(getTodayIso());
    setNewsSummary('');
    setNewsContent('');
    setNewsCoverUrl('');
    setNewsOriginalCoverUrl('');
    setNewsStatus('published');
    setNewsError('');
  };

  const handleStartEditNews = (article: NewsArticle) => {
    setEditingNewsId(article.id);
    setNewsTitle(article.title);
    setNewsCategory(article.category || NEWS_CATEGORIES[0]);
    const existingDateIso =
      article.publishedAt && /^\d{4}-\d{2}-\d{2}/.test(article.publishedAt)
        ? article.publishedAt.slice(0, 10)
        : getTodayIso();
    setNewsDate(existingDateIso);
    setNewsSummary(article.summary || '');
    setNewsContent(article.content || '');
    setNewsCoverUrl(article.coverUrl || '');
    setNewsOriginalCoverUrl(article.coverUrl || '');
    setNewsStatus(article.status === 'draft' ? 'draft' : 'published');
    setNewsError('');
    setNewsSuccess('');
    if (newsFormRef.current) {
      newsFormRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    window.setTimeout(() => {
      newsTitleInputRef.current?.focus({ preventScroll: true });
    }, 250);
  };

  const handleUploadNewsCover = async (file: File | undefined) => {
    if (!file) return;
    setNewsError('');
    setUploadingNewsCover(true);
    try {
      const canEncodeWebp = await supportsWebpEncoding();
      const targetMime: 'image/webp' | 'image/jpeg' = canEncodeWebp ? 'image/webp' : 'image/jpeg';
      const ext = targetMime === 'image/webp' ? 'webp' : 'jpg';
      const baseSlug = slugifyTr(file.name.replace(/\.[^.]+$/, '')) || 'haber-kapak';
      const stamp = Date.now();
      const key = `news/${stamp}-${baseSlug}.${ext}`;
      const ogKey = `news/${stamp}-${baseSlug}-og.jpg`;

      const [siteCover, ogCover] = await Promise.all([
        processNewsCoverForR2(file, 1600, 0.9, targetMime),
        createSocialShareOgJpeg(file, {
          watermarked: false,
          targetW: 1600,
          targetH: 840,
          quality: 0.92,
        }),
      ]);

      const [publicUrl] = await Promise.all([
        uploadSingleFileToR2(key, siteCover.blob, siteCover.mimeType),
        uploadSingleFileToR2(ogKey, ogCover.blob, ogCover.mimeType).catch((ogErr) => {
          console.warn('[OG] Haber sosyal medya kapağı yüklenemedi:', ogErr);
          return '';
        }),
      ]);
      setNewsCoverUrl(publicUrl);
      onNotify('Haber kapak fotoğrafı ve 1600×840 HD Facebook paylaşım kapağı R2’ye yüklendi.');
    } catch (err) {
      setNewsError(
        err instanceof Error ? err.message : 'Kapak fotoğrafı R2’ye yüklenirken hata oluştu.'
      );
    } finally {
      setUploadingNewsCover(false);
    }
  };

  const handleSubmitNews = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewsError('');
    setNewsSuccess('');

    if (uploadingNewsCover) {
      setNewsError('Kapak fotoğrafı yükleniyor, lütfen tamamlanmasını bekleyin.');
      return;
    }

    if (!newsTitle.trim() || !newsContent.trim()) {
      setNewsError('Başlık ve detaylı içerik alanları zorunludur.');
      return;
    }

    setSavingNews(true);
    try {
      const existingArticle = editingNewsId
        ? news.find((n) => n.id === editingNewsId)
        : undefined;
      const existingDatePart = existingArticle?.publishedAt?.slice(0, 10);
      const resolvedPublishedAt =
        editingNewsId && existingArticle?.publishedAt && existingDatePart === newsDate
          ? existingArticle.publishedAt
          : newsDate
            ? newsDate === getTodayIso() && !editingNewsId
              ? new Date().toISOString()
              : `${newsDate}T12:00:00.000Z`
            : new Date().toISOString();

      const nextCoverUrl = newsCoverUrl.trim();
      const payload = {
        title: newsTitle.trim(),
        category: newsCategory,
        summary: newsSummary.trim() || newsContent.trim().slice(0, 180),
        content: newsContent.trim(),
        coverUrl: nextCoverUrl,
        publishedAt: resolvedPublishedAt,
        status: newsStatus,
      };

      if (editingNewsId) {
        await updateNewsInSupabase(editingNewsId, payload);
        if (newsOriginalCoverUrl && newsOriginalCoverUrl !== nextCoverUrl) {
          const oldKey = extractR2KeyFromUrl(newsOriginalCoverUrl);
          if (oldKey) {
            const oldOgKey = oldKey.replace(/\.(webp|jpe?g|png)$/i, '-og.jpg');
            const toDelete = oldOgKey !== oldKey ? [oldKey, oldOgKey] : [oldKey];
            void deleteR2Keys(toDelete, 2).catch(() => undefined);
          }
        }
        const msg =
          newsStatus === 'draft'
            ? 'Haber taslak olarak güncellendi.'
            : 'Haber başarıyla güncellendi.';
        setNewsSuccess(msg);
        onNotify(msg);
      } else {
        await createNewsInSupabase(payload);
        const msg =
          newsStatus === 'draft'
            ? 'Haber taslak olarak kaydedildi (yayınlayana kadar gizli).'
            : 'Haber Supabase üzerinde yayınlandı.';
        setNewsSuccess(msg);
        onNotify(newsStatus === 'draft' ? 'Haber taslağa kaydedildi.' : 'Yeni haber yayınlandı.');
      }

      await onRefreshCms(false, true);
      resetNewsForm();
    } catch (err) {
      setNewsError(formatCmsError(err, 'Haber kaydedilemedi.'));
    } finally {
      setSavingNews(false);
    }
  };

  const handleToggleNewsStatus = async (article: NewsArticle) => {
    const nextStatus: ContentStatus = article.status === 'draft' ? 'published' : 'draft';
    setTogglingNewsStatusId(article.id);
    setNewsError('');
    try {
      await updateNewsStatusInSupabase(article.id, nextStatus);
      await onRefreshCms(false, true);
      if (editingNewsId === article.id) {
        setNewsStatus(nextStatus);
      }
      onNotify(
        nextStatus === 'published'
          ? `"${article.title}" haberi yayına alındı.`
          : `"${article.title}" haberi taslağa çekildi.`
      );
    } catch (err) {
      setNewsError(formatCmsError(err, 'Haber yayın durumu güncellenemedi.'));
    } finally {
      setTogglingNewsStatusId(null);
    }
  };

  const handleConfirmDeleteNews = async () => {
    if (!confirmDeleteNews) return;
    const target = confirmDeleteNews;
    setDeletingNewsId(target.id);
    setNewsError('');
    try {
      await deleteNewsFromSupabase(target.id, target.coverUrl);
      if (editingNewsId === target.id) {
        resetNewsForm();
      }
      await onRefreshCms(false, true);
      onNotify(`"${target.title}" haberi silindi.`);
    } catch (err) {
      setNewsError(err instanceof Error ? err.message : 'Haber silinemedi.');
    } finally {
      setDeletingNewsId(null);
      setConfirmDeleteNews(null);
    }
  };

  // ============================================================================
  // VIEW 1: SERVER-AUTH PROTECTED LOGIN SCREEN (/admin)
  // ============================================================================
  if (checkingSession) {
    return (
      <section className="max-w-md mx-auto px-4 sm:px-6 py-20">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-8 shadow-2xl flex flex-col items-center text-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-accent" />
          <p className="text-sm font-semibold text-zinc-900 dark:text-white">
            Yönetici oturumu doğrulanıyor...
          </p>
        </div>
      </section>
    );
  }

  if (!session) {
    return (
      <section className="max-w-md mx-auto px-4 sm:px-6 py-16 sm:py-24">
        <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-7 sm:p-8 shadow-2xl">
          <div className="flex flex-col items-center text-center">
            <img
              src="/assets/cegaajans-logo-2026.webp"
              alt="CegaAjans Photography"
              width={512}
              height={172}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              className="h-14 w-auto object-contain mb-4"
            />
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Sunucu Doğrulamalı Güvenli Giriş</span>
            </div>
            <h1 className="mt-3.5 font-display text-2xl font-bold text-zinc-950 dark:text-white tracking-tight">
              Yönetim Paneli Girişi
            </h1>
            <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400">
              Yetkili yönetici e-posta adresiniz ve şifreniz ile güvenli oturum açın.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="admin-username"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Yönetici E-posta Adresi
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="admin-username"
                  type="email"
                  autoComplete="email"
                  autoFocus
                  required
                  value={usernameInput}
                  onChange={(e) => setUsernameInput(e.target.value)}
                  placeholder="ornek@cegaajansphoto.com"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5"
              >
                Şifre
              </label>
              <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="admin-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    required
                    value={passwordInput}
                    onChange={(e) => setPasswordInput(e.target.value)}
                    placeholder="Şifrenizi girin"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {loginError && (
                <div className="flex items-start gap-2 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-600 dark:text-rose-400">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{loginError}</span>
                </div>
              )}

              {authSchemaNotice && (
                <div className="p-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-[11px] text-amber-800 dark:text-amber-200 leading-relaxed">
                  Supabase SQL Editor&apos;de güvenlik yetkilendirme tablosu (<code>admin_users</code> ve RLS politikaları) henüz çalıştırılmamış görünüyor.
                </div>
              )}

              <button
                type="submit"
                disabled={loggingIn}
                className="w-full py-3 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover transition-colors disabled:opacity-60 cursor-pointer"
              >
                {loggingIn ? 'Sunucuda Doğrulanıyor...' : 'Yönetim Paneline Giriş Yap'}
              </button>

              <button
                type="button"
                onClick={onBackHome}
                className="w-full py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-800 text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors cursor-pointer"
              >
                Ana Sayfaya Dön
              </button>
            </form>
        </div>
      </section>
    );
  }

  // ============================================================================
  // VIEW 2: AUTHENTICATED ADMIN WORKSPACE (/admin)
  // ============================================================================
  const progressPct =
    uploadProgress.total > 0
      ? Math.min(100, Math.round(((uploadProgress.uploaded + uploadProgress.failed) / uploadProgress.total) * 100))
      : 0;

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12">
      {/* Top Workspace Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-5 pb-6 border-b border-zinc-200 dark:border-zinc-800">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-accent">
              <Sparkles className="w-3.5 h-3.5" />
              <span>CegaAjans Canlı CMS · Supabase &amp; R2</span>
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-emerald-500/10 border border-emerald-500/30 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="w-3 h-3" />
              <span>{session.email}</span>
            </span>
          </div>
          <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-zinc-950 dark:text-white tracking-tight">
            Yönetim Paneli
          </h1>
          <p className="mt-1 text-xs sm:text-sm text-zinc-600 dark:text-zinc-400">
            Maç albümlerini otomatik filigran &amp; global sıra numarasıyla Cloudflare R2’ye yükleyin ve spor haberlerini yönetin.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void onRefreshCms(false, true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#121216] text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent transition-colors cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Yenile</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPwError('');
              setPwSuccess('');
              setPwModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#121216] text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent transition-colors cursor-pointer"
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>Şifre Değiştir</span>
          </button>

          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-300 dark:border-zinc-800 bg-white dark:bg-[#121216] text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-zinc-500 transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Siteye Dön</span>
          </button>

          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-bold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Çıkış Yap</span>
          </button>
        </div>
      </div>

      {/* Supabase Draft Schema SQL Helper Banner (only shown if status column is missing in DB) */}
      {schemaSqlNotice && (
        <div className="mt-6 rounded-2xl border border-amber-500/45 bg-amber-500/10 p-4 sm:p-5 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <h3 className="text-sm font-bold text-zinc-950 dark:text-white">
                  Supabase Taslak Sütunu Gerekli (Tek Seferlik 5 Saniyelik Kurulum)
                </h3>
                <p className="mt-1 text-xs text-zinc-700 dark:text-zinc-300">
                  Taslak kayıtlarını veritabanında saklayabilmek için Supabase Dashboard &rarr; SQL Editor ekranında aşağıdaki 2 satırı bir kez çalıştırın:
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSchemaSqlNotice(false)}
              className="p-1 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              aria-label="Kapat"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <pre className="p-3 rounded-xl bg-zinc-950 text-amber-300 font-mono text-[11px] overflow-x-auto select-all border border-zinc-800">
            {DRAFT_STATUS_MIGRATION_SQL}
          </pre>
          <div className="flex items-center justify-end">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(DRAFT_STATUS_MIGRATION_SQL);
                setCopiedSql(true);
                onNotify('SQL kodu panoya kopyalandı.');
                setTimeout(() => setCopiedSql(false), 2000);
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-bold hover:bg-amber-400 transition-colors cursor-pointer"
            >
              {copiedSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedSql ? 'Kopyalandı' : 'SQL Kodunu Kopyala'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Primary Admin Tabs */}
      <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveTab('albums')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'albums'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Camera className="w-4 h-4" />
            <span>Maç Albümü Yükle &amp; Yönet ({albums.length})</span>
            {albumCounts.draft > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                  activeTab === 'albums'
                    ? 'bg-black/20 text-accent-fg'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                }`}
              >
                {albumCounts.draft} Taslak
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('news')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'news'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Newspaper className="w-4 h-4" />
            <span>Haber Ekle &amp; Yönet ({news.length})</span>
            {newsCounts.draft > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold tabular-nums ${
                  activeTab === 'news'
                    ? 'bg-black/20 text-accent-fg'
                    : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                }`}
              >
                {newsCounts.draft} Taslak
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('matches')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'matches'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Trophy className="w-4 h-4" />
            <span>Canlı Maçlar (İY / MS)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ads')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'ads'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <Megaphone className="w-4 h-4" />
            <span>Reklamlar</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('exports')}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs sm:text-sm font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === 'exports'
                ? 'bg-accent text-accent-fg'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
            }`}
          >
            <ImageDown className="w-4 h-4" />
            <span>Puan &amp; Sonuç JPG</span>
          </button>
        </div>

        {nextSeqPreview !== null && activeTab === 'albums' && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] text-xs">
            <Layers className="w-3.5 h-3.5 text-accent" />
            <span className="text-zinc-600 dark:text-zinc-400">
              {editingAlbumId ? 'Albümde Sıradaki No:' : 'Albüm Başlangıç No:'}
            </span>
            <span className="font-mono font-extrabold text-accent tabular-nums">
              {formatPhotoCode(nextSeqPreview)}
            </span>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* TAB 1: MAÇ ALBÜMÜ YÜKLE & YÖNET                                       */}
      {/* ===================================================================== */}
      {activeTab === 'albums' && (
        <div className="mt-8 space-y-10">
          <form
            onSubmit={handleSubmitAlbumAndUpload}
            className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5 sm:p-7 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-950 dark:text-white">
                  {editingAlbumId ? 'Albümü Düzenle / Yeni Fotoğraf Ekle' : 'Yeni Maç Albümü Yükle'}
                </h2>
                <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                  Her fotoğraf 1200px WebP formatına optimize edilir, sıklaştırılmış CegaAjans logosu basılır ve her yeni albümde #0001’den başlayan sıra numarası eklenir.
                </p>
              </div>
              {editingAlbumId && (
                <button
                  type="button"
                  onClick={resetAlbumForm}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Düzenlemeyi İptal Et</span>
                </button>
              )}
            </div>

            {/* Optional KTFF Match Auto-Fill Dropdown */}
            <div className="rounded-xl border border-accent/35 bg-accent/5 p-4 space-y-2">
              <label
                htmlFor="ktff-match-autofill"
                className="flex items-center gap-2 text-xs font-bold text-zinc-900 dark:text-white"
              >
                <Trophy className="w-4 h-4 text-accent" />
                <span>KTFF Maçından Otomatik Doldur (Opsiyonel)</span>
              </label>
              <select
                id="ktff-match-autofill"
                value={selectedMatchId}
                onChange={(e) => handleSelectKtffMatch(e.target.value)}
                disabled={uploadProgress.active}
                className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs sm:text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
              >
                <option value="">
                  — Supabase &apos;matches&apos; tablosundan maç seçin ({sortedMatchesForDropdown.length} maç) —
                </option>
                {sortedMatchesForDropdown.map((m) => (
                  <option key={m.id} value={m.id}>
                    [{m.leagueName || 'KTFF'}] {m.homeTeam}{' '}
                    {m.homeScore !== '-' && m.awayScore !== '-'
                      ? `${m.homeScore}-${m.awayScore}`
                      : 'vs'}{' '}
                    {m.awayTeam} ({m.dateLabel || m.shortDate || m.time})
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-zinc-600 dark:text-zinc-400">
                Seçildiğinde takım adları, logoları, skor, lig ve maç tarihi otomatik dolar; tüm kutuları elle de düzenleyebilirsiniz.
              </p>
            </div>

            {/* Album Metadata Fields */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Albüm Başlığı *
                </label>
                <input
                  type="text"
                  value={albumTitle}
                  onChange={(e) => setAlbumTitle(e.target.value)}
                  disabled={uploadProgress.active}
                  placeholder="Örn: Lapta - Geçitkale"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Lig *
                </label>
                <select
                  value={league}
                  onChange={(e) => setLeague(e.target.value)}
                  disabled={uploadProgress.active}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                >
                  {ALBUM_LEAGUE_CATEGORIES.map((lg) => (
                    <option key={lg} value={lg}>
                      {lg}
                    </option>
                  ))}
                  {!ALBUM_LEAGUE_CATEGORIES.includes(league) && league && (
                    <option value={league}>{league}</option>
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Maç Tarihi *
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={matchDate}
                    onChange={(e) => setMatchDate(e.target.value)}
                    disabled={uploadProgress.active}
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm font-mono text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            </div>

            {/* Teams, Logos & Score Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#0A0A0D] p-4">
              {/* Home Team */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <TeamLogo
                    src={homeLogo || findKtffTeamLogo(homeTeam)}
                    alt={homeTeam || 'Ev Sahibi'}
                    imgClassName="w-8 h-8 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0"
                    shieldWrapperClassName="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 flex items-center justify-center shrink-0"
                    shieldClassName="w-4 h-4 text-zinc-500 dark:text-zinc-400"
                  />
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                    Ev Sahibi Takım
                  </span>
                </div>
                <input
                  type="text"
                  value={homeTeam}
                  onChange={(e) => {
                    const val = e.target.value;
                    setHomeTeam(val);
                    if (!homeLogo) {
                      const autoLogo = findKtffTeamLogo(val);
                      if (autoLogo) setHomeLogo(autoLogo);
                    }
                  }}
                  disabled={uploadProgress.active}
                  placeholder="Örn: Lapta"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs sm:text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                />
                <input
                  type="text"
                  value={homeLogo}
                  onChange={(e) => setHomeLogo(e.target.value)}
                  disabled={uploadProgress.active}
                  placeholder="Ev Sahibi Logo (/assets/... veya https://...)"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-accent"
                />
              </div>

              {/* Score */}
              <div className="lg:col-span-2 flex flex-col justify-center items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wider text-accent">
                  Maç Skoru
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={homeScore}
                    onChange={(e) => setHomeScore(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
                    disabled={uploadProgress.active}
                    placeholder="5"
                    aria-label="Ev sahibi skoru"
                    className="w-12 h-11 text-center rounded-xl bg-white dark:bg-[#070709] border border-zinc-300 dark:border-zinc-700 font-mono text-lg font-extrabold text-zinc-950 dark:text-white focus:outline-none focus:border-accent tabular-nums"
                  />
                  <span className="font-mono text-lg font-bold text-zinc-500">-</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={awayScore}
                    onChange={(e) => setAwayScore(e.target.value.replace(/[^0-9]/g, '').slice(0, 2))}
                    disabled={uploadProgress.active}
                    placeholder="1"
                    aria-label="Deplasman skoru"
                    className="w-12 h-11 text-center rounded-xl bg-white dark:bg-[#070709] border border-zinc-300 dark:border-zinc-700 font-mono text-lg font-extrabold text-zinc-950 dark:text-white focus:outline-none focus:border-accent tabular-nums"
                  />
                </div>
              </div>

              {/* Away Team */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center gap-2.5">
                  <TeamLogo
                    src={awayLogo || findKtffTeamLogo(awayTeam)}
                    alt={awayTeam || 'Deplasman'}
                    imgClassName="w-8 h-8 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0"
                    shieldWrapperClassName="w-8 h-8 rounded-full bg-zinc-200 dark:bg-zinc-800 border border-zinc-300 dark:border-zinc-700 flex items-center justify-center shrink-0"
                    shieldClassName="w-4 h-4 text-zinc-500 dark:text-zinc-400"
                  />
                  <span className="text-xs font-bold uppercase tracking-wider text-zinc-700 dark:text-zinc-300">
                    Deplasman Takım
                  </span>
                </div>
                <input
                  type="text"
                  value={awayTeam}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAwayTeam(val);
                    if (!awayLogo) {
                      const autoLogo = findKtffTeamLogo(val);
                      if (autoLogo) setAwayLogo(autoLogo);
                    }
                  }}
                  disabled={uploadProgress.active}
                  placeholder="Örn: Geçitkale"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs sm:text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                />
                <input
                  type="text"
                  value={awayLogo}
                  onChange={(e) => setAwayLogo(e.target.value)}
                  disabled={uploadProgress.active}
                  placeholder="Deplasman Logo (/assets/... veya https://...)"
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-accent"
                />
              </div>
            </div>

            {/* Bulk Multi-File Drag & Drop Zone (500-800 Photos) */}
            <div
              onDragOver={(e) => {
                e.preventDefault();
                if (!uploadProgress.active) setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (!uploadProgress.active) handleAddFiles(e.dataTransfer.files);
              }}
              onClick={() => {
                if (!uploadProgress.active) fileInputRef.current?.click();
              }}
              className={`rounded-2xl border-2 border-dashed p-8 sm:p-10 text-center transition-colors ${
                uploadProgress.active
                  ? 'border-zinc-300 dark:border-zinc-800 opacity-60 cursor-not-allowed'
                  : dragOver
                    ? 'border-accent bg-accent/10 cursor-pointer'
                    : 'border-zinc-300 dark:border-zinc-700 bg-zinc-50/60 dark:bg-[#09090C] hover:border-accent/70 cursor-pointer'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                onChange={(e) => {
                  handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-xl bg-accent/15 border border-accent/40 flex items-center justify-center text-accent mx-auto">
                <ImagePlus className="w-6 h-6" />
              </div>
              <h3 className="mt-3 font-display text-lg font-bold text-zinc-950 dark:text-white">
                Maç Fotoğraflarını Seçin ve Buraya Sürükleyin
              </h3>
              <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400 max-w-xl mx-auto">
                JPG / PNG dosyalarını tek seferde seçebilirsiniz. Yükleme sırasında fotoğraflar otomatik 1200px WebP formatına optimize edilir ve tarayıcı belleğini koruyan 5’li paralel kuyrukla her kareye CegaAjans filigranı ile albüm sıra numarası (#0001...) basılır.
              </p>

              {selectedFiles.length > 0 && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="mt-5 inline-flex flex-wrap items-center justify-center gap-3 px-4 py-2.5 rounded-xl bg-white dark:bg-[#141418] border border-accent/50 text-xs"
                >
                  <span className="font-mono font-extrabold text-accent tabular-nums">
                    {selectedFiles.length} fotoğraf seçildi
                  </span>
                  <span className="text-zinc-400">·</span>
                  <span className="font-mono text-zinc-600 dark:text-zinc-300 tabular-nums">
                    {formatFileSize(totalSelectedBytes)}
                  </span>
                  {nextSeqPreview !== null && (
                    <>
                      <span className="text-zinc-400">·</span>
                      <span className="font-mono text-zinc-700 dark:text-zinc-200 tabular-nums">
                        {formatPhotoCode(nextSeqPreview)} →{' '}
                        {formatPhotoCode(nextSeqPreview + selectedFiles.length - 1)}
                      </span>
                    </>
                  )}
                  <button
                    type="button"
                    disabled={uploadProgress.active}
                    onClick={() => setSelectedFiles([])}
                    className="ml-1 text-rose-500 hover:underline font-semibold cursor-pointer"
                  >
                    Temizle
                  </button>
                </div>
              )}
            </div>

            {/* Live Bulk Upload Progress Bar */}
            {uploadProgress.active && (
              <div className="rounded-2xl border border-accent/50 bg-accent/10 p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs sm:text-sm font-bold text-zinc-950 dark:text-white">
                    <Loader2 className="w-4 h-4 text-accent animate-spin shrink-0" />
                    <span>{uploadProgress.phase}</span>
                  </div>
                  <span className="font-mono text-xs sm:text-sm font-extrabold text-accent tabular-nums">
                    {uploadProgress.uploaded} / {uploadProgress.total} fotoğraf yüklendi ({progressPct}%)
                  </span>
                </div>

                <div className="w-full h-3 rounded-full bg-zinc-200 dark:bg-zinc-900 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-accent transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                {uploadProgress.failed > 0 && (
                  <p className="text-xs font-semibold text-rose-500 dark:text-rose-400 tabular-nums">
                    {uploadProgress.failed} dosya yüklenemedi (kalanlar devam ediyor).
                  </p>
                )}
              </div>
            )}

            {albumFormError && (
              <div className="flex items-start gap-2.5 p-4 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs sm:text-sm text-rose-600 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{albumFormError}</span>
              </div>
            )}

            {albumFormSuccess && (
              <div className="flex items-start gap-2.5 p-4 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs sm:text-sm text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{albumFormSuccess}</span>
              </div>
            )}

            {/* Dedicated HD Social Share Cover Upgrade (for existing albums) */}
            {editingAlbumId && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#0A0A0D] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <p className="text-xs font-bold text-zinc-900 dark:text-white">
                    Sosyal Medya Paylaşım Kapağı (1600×840 HD JPEG · Filigranlı)
                  </p>
                  <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                    Mevcut albümün Facebook / WhatsApp önizleme kalitesini yükseltmek için kapak fotoğrafını buradan güncelleyebilirsiniz.
                  </p>
                </div>
                <div className="shrink-0">
                  <input
                    ref={albumOgInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => {
                      void handleUploadAlbumOgCover(e.target.files?.[0]);
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingAlbumOg || uploadProgress.active}
                    onClick={() => albumOgInputRef.current?.click()}
                    className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-accent/50 bg-accent/10 text-xs font-bold text-accent hover:bg-accent/20 transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {uploadingAlbumOg ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <UploadCloud className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {uploadingAlbumOg ? 'HD Kapak Yükleniyor...' : 'HD Paylaşım Kapağı Güncelle'}
                    </span>
                  </button>
                </div>
              </div>
            )}

            {/* Publication Status Toggle for Album */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#0A0A0D] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-zinc-900 dark:text-white">
                  Yayın Durumu
                </p>
                <p className="mt-0.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                  Taslak olarak kaydettiğiniz albümler yalnızca Yönetim Paneli’nde görünür; ziyaretçilere gizlenir.
                </p>
              </div>
              <div className="inline-flex items-center gap-1.5 p-1 rounded-xl bg-white dark:bg-[#141418] border border-zinc-200 dark:border-zinc-800 shrink-0">
                <button
                  type="button"
                  disabled={uploadProgress.active}
                  onClick={() => setAlbumStatus('published')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    albumStatus === 'published'
                      ? 'bg-emerald-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Yayında</span>
                </button>
                <button
                  type="button"
                  disabled={uploadProgress.active}
                  onClick={() => setAlbumStatus('draft')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    albumStatus === 'draft'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Taslak (Gizli)</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              {editingAlbumId && (
                <button
                  type="button"
                  onClick={resetAlbumForm}
                  disabled={uploadProgress.active || savingAlbumMeta}
                  className="px-4 py-2.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-zinc-500 cursor-pointer"
                >
                  İptal
                </button>
              )}

              <button
                type="submit"
                disabled={uploadProgress.active || savingAlbumMeta}
                className={`inline-flex items-center gap-2 px-6 py-3 rounded-xl text-xs sm:text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer ${
                  albumStatus === 'draft'
                    ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                    : 'bg-accent text-accent-fg hover:bg-accent-hover'
                }`}
              >
                {uploadProgress.active || savingAlbumMeta ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : selectedFiles.length > 0 ? (
                  <UploadCloud className="w-4 h-4" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>
                  {uploadProgress.active
                    ? `${uploadProgress.uploaded} / ${uploadProgress.total} Yükleniyor...`
                    : editingAlbumId
                      ? selectedFiles.length > 0
                        ? albumStatus === 'draft'
                          ? `Taslak Olarak Güncelle & ${selectedFiles.length} Fotoğraf Ekle`
                          : `Albümü Güncelle & ${selectedFiles.length} Fotoğraf Ekle`
                        : albumStatus === 'draft'
                          ? 'Taslak Olarak Kaydet'
                          : 'Albüm Bilgilerini Güncelle'
                      : selectedFiles.length > 0
                        ? albumStatus === 'draft'
                          ? `Taslak Oluştur & ${selectedFiles.length} Fotoğrafı Yükle`
                          : `Albümü Oluştur & ${selectedFiles.length} Fotoğrafı R2'ye Yükle`
                        : albumStatus === 'draft'
                          ? 'Taslak Olarak Kaydet'
                          : 'Albümü Oluştur & Yükle'}
                </span>
              </button>
            </div>
          </form>

          {/* Single-Photo Delete & "Kapak Yap" Manager (Only while editing an existing album) */}
          {editingAlbumId && (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5 sm:p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
                <div>
                  <h3 className="font-display text-base sm:text-lg font-bold text-zinc-950 dark:text-white">
                    Albümdeki Fotoğraflar ({editingPhotos.length} Kare)
                  </h3>
                  <p className="mt-0.5 text-xs text-zinc-600 dark:text-zinc-400">
                    İstediğiniz kareyi tek tıkla <strong>Kapak Yap</strong>abilir veya hatalı kareleri <strong>Sil</strong>ebilirsiniz.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={editingPhotoSearch}
                      onChange={(e) => {
                        setEditingPhotoSearch(e.target.value);
                        setEditingPhotoPage(0);
                      }}
                      placeholder="#0012 veya dosya adı..."
                      className="pl-8 pr-3 py-1.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-950 dark:text-white focus:outline-none focus:border-accent w-44 sm:w-52"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={loadingEditingPhotos}
                    onClick={() => void loadEditingAlbumPhotos(editingAlbumId)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${loadingEditingPhotos ? 'animate-spin' : ''}`}
                    />
                    <span>Yenile</span>
                  </button>
                </div>
              </div>

              {editingPhotosError && (
                <div className="flex items-start gap-2 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{editingPhotosError}</span>
                </div>
              )}

              {loadingEditingPhotos ? (
                <div className="py-10 flex items-center justify-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
                  <Loader2 className="w-4 h-4 animate-spin text-accent" />
                  <span>Albüm fotoğrafları yükleniyor...</span>
                </div>
              ) : filteredEditingPhotos.length === 0 ? (
                <div className="py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
                  {editingPhotos.length === 0
                    ? 'Bu albümde henüz fotoğraf bulunmuyor.'
                    : 'Arama kriterine uyan fotoğraf bulunamadı.'}
                </div>
              ) : (
                <>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                    {pagedEditingPhotos.map((ph) => {
                      const isCover = Boolean(existingCoverUrl && existingCoverUrl === ph.previewUrl);
                      const isSettingCover = settingCoverPhotoId === ph.id;
                      const isDeleting = deletingPhotoId === ph.id;
                      const codeLabel = ph.code || formatPhotoCode(ph.seqNum || 1);

                      return (
                        <div
                          key={ph.id}
                          className={`rounded-xl border overflow-hidden flex flex-col justify-between bg-zinc-50 dark:bg-[#09090C] transition-colors ${
                            isCover
                              ? 'border-emerald-500 ring-1 ring-emerald-500/40'
                              : 'border-zinc-200 dark:border-zinc-800'
                          }`}
                        >
                          <div className="relative aspect-[4/3] bg-zinc-200 dark:bg-zinc-950 overflow-hidden">
                            <img
                              src={ph.previewUrl}
                              alt={codeLabel}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/80 text-white font-mono text-[10px] font-bold tabular-nums">
                              {codeLabel}
                            </span>
                            {isCover && (
                              <span className="absolute top-1.5 right-1.5 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-bold">
                                <Star className="w-2.5 h-2.5 fill-current" />
                                <span>Kapak</span>
                              </span>
                            )}
                          </div>

                          <div className="p-2 space-y-1.5">
                            {ph.filename && (
                              <p
                                title={ph.filename}
                                className="text-[10px] text-zinc-500 dark:text-zinc-400 truncate"
                              >
                                {ph.filename}
                              </p>
                            )}
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={isCover || isSettingCover || isDeleting}
                                onClick={() => void handleSetPhotoAsCover(ph)}
                                className={`flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                                  isCover
                                    ? 'bg-emerald-600/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 cursor-default'
                                    : 'border border-zinc-300 dark:border-zinc-700 text-zinc-800 dark:text-zinc-200 hover:border-accent hover:text-accent cursor-pointer'
                                }`}
                              >
                                {isSettingCover ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Star className={`w-3 h-3 ${isCover ? 'fill-current' : ''}`} />
                                )}
                                <span>{isCover ? 'Aktif' : 'Kapak Yap'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={isDeleting || isSettingCover}
                                onClick={() => setConfirmDeletePhoto(ph)}
                                title={`${codeLabel} fotoğrafını sil`}
                                className="inline-flex items-center justify-center px-2 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {totalEditingPhotoPages > 1 && (
                    <div className="flex items-center justify-between pt-2 border-t border-zinc-200 dark:border-zinc-800 text-xs">
                      <span className="text-zinc-500 dark:text-zinc-400 tabular-nums">
                        Sayfa {safeEditingPhotoPage + 1} / {totalEditingPhotoPages} · Toplam{' '}
                        {filteredEditingPhotos.length} kare
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={safeEditingPhotoPage === 0}
                          onClick={() => setEditingPhotoPage((p) => Math.max(0, p - 1))}
                          className="px-3 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 font-semibold text-zinc-700 dark:text-zinc-300 disabled:opacity-40 cursor-pointer"
                        >
                          Önceki
                        </button>
                        <button
                          type="button"
                          disabled={safeEditingPhotoPage >= totalEditingPhotoPages - 1}
                          onClick={() =>
                            setEditingPhotoPage((p) => Math.min(totalEditingPhotoPages - 1, p + 1))
                          }
                          className="px-3 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 font-semibold text-zinc-700 dark:text-zinc-300 disabled:opacity-40 cursor-pointer"
                        >
                          Sonraki
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* Admin-only WhatsApp Order Code -> Original Camera Filename Finder */}
          <AdminOrderFinderCard albums={albums} onNotify={onNotify} />

          {/* Existing Albums Management List */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">
                  Maç Albümleri ({filteredAlbums.length})
                </h2>
                <span
                  title="Yalnızca yönetici panelinde görünür"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums"
                >
                  <Eye className="w-3.5 h-3.5 text-accent" />
                  <span>Toplam {albumCounts.totalViews.toLocaleString('tr-TR')} kişi baktı</span>
                </span>
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-xs">
                <button
                  type="button"
                  onClick={() => setAlbumStatusFilter('all')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    albumStatusFilter === 'all'
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  Tümü ({albumCounts.all})
                </button>
                <button
                  type="button"
                  onClick={() => setAlbumStatusFilter('published')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    albumStatusFilter === 'published'
                      ? 'bg-emerald-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  Yayında ({albumCounts.published})
                </button>
                <button
                  type="button"
                  onClick={() => setAlbumStatusFilter('draft')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    albumStatusFilter === 'draft'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  Taslaklar ({albumCounts.draft})
                </button>
              </div>
            </div>

            {filteredAlbums.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-10 text-center">
                <FolderOpen className="w-9 h-9 text-zinc-400 dark:text-zinc-600 mx-auto mb-3" />
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {albumStatusFilter === 'draft'
                    ? 'Henüz taslak albüm yok'
                    : albumStatusFilter === 'published'
                      ? 'Henüz yayında albüm yok'
                      : "Supabase 'albums' tablosunda henüz albüm yok"}
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  {albumStatusFilter === 'all'
                    ? 'Yukarıdaki formdan KTFF maçı seçip fotoğraflarınızı sürükleyerek ilk maç albümünüzü yayınlayabilir veya taslak kaydedebilirsiniz.'
                    : 'Diğer filtre sekmesine geçebilir veya yukarıdaki formdan yeni albüm ekleyebilirsiniz.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {filteredAlbums.map((alb) => {
                  const isDraft = alb.status === 'draft';
                  const isToggling = togglingAlbumStatusId === alb.id;
                  const isEditingThis = editingAlbumId === alb.id;
                  return (
                    <article
                      key={alb.id}
                      className={`rounded-2xl border bg-white dark:bg-[#111114] overflow-hidden flex flex-col justify-between transition-all ${
                        isEditingThis
                          ? 'border-accent ring-1 ring-accent/40'
                          : isDraft
                            ? 'border-amber-500/50 dark:border-amber-500/40'
                            : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div>
                        <div className="relative aspect-[16/10] bg-zinc-200 dark:bg-zinc-950 overflow-hidden">
                          {alb.coverUrl ? (
                            <img
                              src={alb.coverUrl}
                              alt={alb.title}
                              loading="lazy"
                              decoding="async"
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center text-zinc-500">
                              <Camera className="w-8 h-8" />
                            </div>
                          )}

                          <div
                            className={`absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg backdrop-blur-sm border text-[10px] font-extrabold tracking-wider uppercase ${
                              isDraft
                                ? 'bg-amber-500 text-zinc-950 border-amber-300/60'
                                : 'bg-emerald-600/90 text-white border-emerald-400/40'
                            }`}
                          >
                            {isDraft ? 'Taslak' : 'Yayında'}
                          </div>

                          <div className="absolute top-2.5 right-2.5 px-2.5 py-1 rounded-lg bg-black/80 backdrop-blur-sm border border-white/15 font-mono text-[11px] font-bold text-white tabular-nums">
                            {alb.photoCount ?? 0} Fotoğraf
                          </div>
                        </div>

                        <div className="p-4 space-y-2.5">
                          {(alb.homeTeam || alb.awayTeam) && (
                            <div className="flex items-center justify-center gap-3 py-1.5 px-2 rounded-xl bg-zinc-100 dark:bg-[#09090C] border border-zinc-200 dark:border-zinc-800">
                              <div className="flex items-center gap-1.5 min-w-0 flex-1 justify-end">
                                <span className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                                  {alb.homeTeam}
                                </span>
                                <TeamLogo
                                  src={alb.homeLogo || findKtffTeamLogo(alb.homeTeam)}
                                  alt={alb.homeTeam || 'Ev Sahibi'}
                                  imgClassName="w-6 h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0"
                                  shieldWrapperClassName="w-6 h-6 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0"
                                  shieldClassName="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400"
                                />
                              </div>
                              <span className="px-2.5 py-0.5 rounded-md bg-accent/15 border border-accent/40 font-mono text-xs font-extrabold text-accent tabular-nums shrink-0">
                                {alb.homeScore ?? '-'} - {alb.awayScore ?? '-'}
                              </span>
                              <div className="flex items-center gap-1.5 min-w-0 flex-1">
                                <TeamLogo
                                  src={alb.awayLogo || findKtffTeamLogo(alb.awayTeam)}
                                  alt={alb.awayTeam || 'Deplasman'}
                                  imgClassName="w-6 h-6 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/15 p-0.5 shrink-0"
                                  shieldWrapperClassName="w-6 h-6 rounded-full bg-zinc-200 dark:bg-zinc-800 flex items-center justify-center shrink-0"
                                  shieldClassName="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400"
                                />
                                <span className="text-xs font-bold text-zinc-900 dark:text-white truncate">
                                  {alb.awayTeam}
                                </span>
                              </div>
                            </div>
                          )}

                          <div>
                            <h3 className="font-display text-sm font-bold text-zinc-950 dark:text-white truncate">
                              {alb.title}
                            </h3>
                            <div className="mt-1 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                              <p className="truncate">
                                <span className="text-accent font-semibold">{alb.category}</span>
                                {alb.shootDate ? ` · ${formatAlbumDateTr(alb.shootDate)}` : ''}
                              </p>
                              <span
                                title="Bu albüme bakan kişi sayısı (sadece yöneticiler görür)"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-semibold text-zinc-700 dark:text-zinc-200 tabular-nums shrink-0"
                              >
                                <Eye className="w-3 h-3 text-accent" />
                                <span>{(alb.viewCount ?? 0).toLocaleString('tr-TR')} kişi baktı</span>
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="px-4 pb-4 pt-3 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onOpenAlbum(alb)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{isDraft ? 'Önizle' : 'Gör'}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => void handleCopyAlbumShareText(alb)}
                            title="WhatsApp / Instagram için hazır paylaşım metni ve linkini kopyala"
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                              copiedShareKey === `album:${alb.id}`
                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-emerald-500 hover:text-emerald-500'
                            }`}
                          >
                            {copiedShareKey === `album:${alb.id}` ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Share2 className="w-3.5 h-3.5" />
                            )}
                            <span>{copiedShareKey === `album:${alb.id}` ? 'Kopyalandı' : 'Paylaşım Metni'}</span>
                          </button>

                          <button
                            type="button"
                            disabled={isToggling}
                            onClick={() => void handleToggleAlbumStatus(alb)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer ${
                              isDraft
                                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                                : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                            }`}
                          >
                            {isToggling ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : isDraft ? (
                              <Send className="w-3.5 h-3.5" />
                            ) : (
                              <FileText className="w-3.5 h-3.5" />
                            )}
                            <span>{isDraft ? 'Yayınla' : 'Taslağa Al'}</span>
                          </button>
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleStartEditAlbum(alb)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-accent hover:text-accent cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>Düzenle</span>
                          </button>
                          <button
                            type="button"
                            disabled={deletingAlbumId === alb.id}
                            onClick={() => setConfirmDeleteAlbum(alb)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Sil</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: HABER EKLE & YÖNET                                             */}
      {/* ===================================================================== */}
      {activeTab === 'news' && (
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Create / Edit News Form */}
          <form
            ref={newsFormRef}
            onSubmit={handleSubmitNews}
            className={`lg:col-span-5 lg:sticky lg:top-24 rounded-2xl border bg-white dark:bg-[#111114] p-5 sm:p-6 space-y-4 h-fit transition-all ${
              editingNewsId
                ? 'border-accent ring-1 ring-accent/35'
                : 'border-zinc-200 dark:border-zinc-800'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h2 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                  {editingNewsId ? 'Haberi Düzenle' : 'Yeni Haber Yayınla'}
                </h2>
                {editingNewsId && (
                  <p className="mt-0.5 text-[11px] font-medium text-accent">
                    Düzenleme modu aktif — değişiklikleri kaydedip yayınlayabilirsiniz.
                  </p>
                )}
              </div>
              {editingNewsId && (
                <button
                  type="button"
                  onClick={resetNewsForm}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Düzenlemeyi İptal Et</span>
                </button>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Başlık *
              </label>
              <input
                ref={newsTitleInputRef}
                type="text"
                required
                value={newsTitle}
                onChange={(e) => setNewsTitle(e.target.value)}
                placeholder="Örn: Haftanın Derbisinde Nefes Kesen Mücadele"
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Kategori *
                </label>
                <select
                  value={newsCategory}
                  onChange={(e) => setNewsCategory(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                >
                  {NEWS_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                  {!NEWS_CATEGORIES.includes(newsCategory as (typeof NEWS_CATEGORIES)[number]) &&
                    newsCategory && <option value={newsCategory}>{newsCategory}</option>}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                  Yayın Tarihi
                </label>
                <div className="relative">
                  <Calendar className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="date"
                    value={newsDate}
                    onChange={(e) => setNewsDate(e.target.value)}
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm font-mono text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Özet
              </label>
              <textarea
                rows={2}
                value={newsSummary}
                onChange={(e) => setNewsSummary(e.target.value)}
                placeholder="Haber listesinde ve ana sayfada görünecek kısa özet..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Detaylı İçerik *
              </label>
              <textarea
                rows={6}
                required
                value={newsContent}
                onChange={(e) => setNewsContent(e.target.value)}
                placeholder="Haberin tam metnini buraya yazın..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
              />
            </div>

            {/* News Cover Photo Upload to Cloudflare R2 */}
            <div className="space-y-2.5">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                Kapak Fotoğrafı (Cloudflare R2)
              </label>

              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={newsCoverInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    void handleUploadNewsCover(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={uploadingNewsCover}
                  onClick={() => newsCoverInputRef.current?.click()}
                  className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-accent/50 bg-accent/10 text-xs font-bold text-accent hover:bg-accent/20 transition-colors disabled:opacity-60 cursor-pointer"
                >
                  {uploadingNewsCover ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <UploadCloud className="w-3.5 h-3.5" />
                  )}
                  <span>{uploadingNewsCover ? 'R2’ye Yükleniyor...' : 'Kapak Fotoğrafı Yükle'}</span>
                </button>

                {newsCoverUrl && (
                  <button
                    type="button"
                    onClick={() => setNewsCoverUrl('')}
                    className="text-xs font-medium text-rose-500 hover:underline cursor-pointer"
                  >
                    Kaldır
                  </button>
                )}
              </div>

              <input
                type="text"
                value={newsCoverUrl}
                onChange={(e) => setNewsCoverUrl(e.target.value)}
                placeholder="Veya kapak görseli yolu / URL yapıştırın (/assets/... veya https://...)"
                className="w-full px-3 py-2 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs text-zinc-700 dark:text-zinc-300 focus:outline-none focus:border-accent"
              />

              {newsCoverUrl && (
                <div className="rounded-xl overflow-hidden border border-zinc-200 dark:border-zinc-800 aspect-[16/9] bg-zinc-950">
                  <img
                    src={newsCoverUrl}
                    alt="Kapak önizleme"
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            {/* Publication Status Toggle for News */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-[#0A0A0D] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-zinc-900 dark:text-white">
                  Yayın Durumu
                </span>
                <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {newsStatus === 'draft' ? 'Yalnızca yönetici görür' : 'Sitede herkese açık'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setNewsStatus('published')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    newsStatus === 'published'
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : 'bg-white dark:bg-[#141418] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>Yayında</span>
                </button>
                <button
                  type="button"
                  onClick={() => setNewsStatus('draft')}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    newsStatus === 'draft'
                      ? 'bg-amber-500 text-zinc-950 border-amber-400'
                      : 'bg-white dark:bg-[#141418] text-zinc-600 dark:text-zinc-400 border-zinc-200 dark:border-zinc-800'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Taslak (Gizli)</span>
                </button>
              </div>
            </div>

            {newsError && (
              <div className="flex items-start gap-2 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-600 dark:text-rose-300">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{newsError}</span>
              </div>
            )}

            {newsSuccess && (
              <div className="flex items-start gap-2 p-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 text-xs text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{newsSuccess}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={savingNews || uploadingNewsCover}
              className={`w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl text-xs sm:text-sm font-bold transition-colors disabled:opacity-60 cursor-pointer ${
                newsStatus === 'draft'
                  ? 'bg-amber-500 text-zinc-950 hover:bg-amber-400'
                  : 'bg-accent text-accent-fg hover:bg-accent-hover'
              }`}
            >
              {savingNews ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : editingNewsId || newsStatus === 'draft' ? (
                <Save className="w-4 h-4" />
              ) : (
                <Plus className="w-4 h-4" />
              )}
              <span>
                {savingNews
                  ? 'Kaydediliyor...'
                  : editingNewsId
                    ? newsStatus === 'draft'
                      ? 'Taslak Değişikliklerini Kaydet'
                      : 'Haber Değişikliklerini Kaydet'
                    : newsStatus === 'draft'
                      ? 'Taslak Olarak Kaydet'
                      : 'Haberi Yayınla'}
              </span>
            </button>
          </form>

          {/* Existing News List */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="font-display text-xl font-bold text-zinc-950 dark:text-white">
                  Haberler ({filteredNews.length})
                </h2>
                <span
                  title="Yalnızca yönetici panelinde görünür"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 tabular-nums"
                >
                  <Eye className="w-3.5 h-3.5 text-accent" />
                  <span>Toplam {newsCounts.totalViews.toLocaleString('tr-TR')} kişi baktı</span>
                </span>
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-xs">
                <button
                  type="button"
                  onClick={() => setNewsStatusFilter('all')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    newsStatusFilter === 'all'
                      ? 'bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  Tümü ({newsCounts.all})
                </button>
                <button
                  type="button"
                  onClick={() => setNewsStatusFilter('published')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    newsStatusFilter === 'published'
                      ? 'bg-emerald-600 text-white'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  Yayında ({newsCounts.published})
                </button>
                <button
                  type="button"
                  onClick={() => setNewsStatusFilter('draft')}
                  className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                    newsStatusFilter === 'draft'
                      ? 'bg-amber-500 text-zinc-950'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                  }`}
                >
                  Taslaklar ({newsCounts.draft})
                </button>
              </div>
            </div>

            {/* Search bar for finding news quickly to edit/delete */}
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={newsSearchQuery}
                onChange={(e) => setNewsSearchQuery(e.target.value)}
                placeholder="Haber başlığı, kategori veya içerikte ara..."
                aria-label="Haberlerde ara"
                className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-white dark:bg-[#111114] border border-zinc-200 dark:border-zinc-800 text-xs sm:text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
              />
              {newsSearchQuery && (
                <button
                  type="button"
                  onClick={() => setNewsSearchQuery('')}
                  aria-label="Aramayı temizle"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {filteredNews.length === 0 ? (
              <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-10 text-center">
                <Newspaper className="w-9 h-9 text-zinc-400 dark:text-zinc-600 mx-auto mb-3" />
                <p className="text-sm font-semibold text-zinc-900 dark:text-white">
                  {newsSearchQuery
                    ? 'Aramanızla eşleşen haber bulunamadı'
                    : newsStatusFilter === 'draft'
                      ? 'Henüz taslak haber yok'
                      : newsStatusFilter === 'published'
                        ? 'Henüz yayında haber yok'
                        : 'Henüz yayınlanmış haber yok'}
                </p>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  {newsSearchQuery
                    ? 'Farklı bir anahtar kelime deneyebilir veya arama kutusunu temizleyebilirsiniz.'
                    : 'Sol taraftaki formdan yeni bir spor haberi ekleyebilir, dilerseniz taslak olarak kaydedip kontrol ettikten sonra yayınlayabilirsiniz.'}
                </p>
              </div>
            ) : (
              <div className="space-y-3.5">
                {filteredNews.map((article) => {
                  const isDraft = article.status === 'draft';
                  const isToggling = togglingNewsStatusId === article.id;
                  const isEditingThis = editingNewsId === article.id;
                  return (
                    <article
                      key={article.id}
                      className={`rounded-2xl border bg-white dark:bg-[#111114] p-4 flex flex-col sm:flex-row gap-4 transition-all ${
                        isEditingThis
                          ? 'border-accent ring-1 ring-accent/40'
                          : isDraft
                            ? 'border-amber-500/50 dark:border-amber-500/40'
                            : 'border-zinc-200 dark:border-zinc-800'
                      }`}
                    >
                      <div className="relative w-full sm:w-36 aspect-[16/10] sm:aspect-auto sm:h-24 rounded-xl overflow-hidden bg-zinc-200 dark:bg-zinc-950 shrink-0">
                        {article.coverUrl ? (
                          <img
                            src={article.coverUrl}
                            alt={article.title}
                            loading="lazy"
                            decoding="async"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-zinc-500">
                            <Newspaper className="w-6 h-6" />
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                            {isEditingThis && (
                              <span className="px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider bg-accent text-accent-fg">
                                Düzenleniyor
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider ${
                                isDraft
                                  ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/40'
                                  : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
                              }`}
                            >
                              {isDraft ? 'Taslak' : 'Yayında'}
                            </span>
                            <span className="font-bold text-accent">{article.category}</span>
                            <span>·</span>
                            <span>{formatAlbumDateTr(article.publishedAt)}</span>
                            <span>·</span>
                            <span
                              title="Bu habere bakan kişi sayısı (sadece yöneticiler görür)"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-zinc-100 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 font-semibold text-zinc-700 dark:text-zinc-200 tabular-nums"
                            >
                              <Eye className="w-3 h-3 text-accent" />
                              <span>{(article.viewCount ?? 0).toLocaleString('tr-TR')} kişi baktı</span>
                            </span>
                          </div>
                          <h3 className="mt-1 font-display text-sm sm:text-base font-bold text-zinc-950 dark:text-white line-clamp-2">
                            {article.title}
                          </h3>
                          {article.summary && (
                            <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400 line-clamp-2">
                              {article.summary}
                            </p>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200/80 dark:border-zinc-800/80">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => onOpenNews(article)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent hover:text-accent cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>{isDraft ? 'Önizle' : 'Gör'}</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleCopyNewsShareText(article)}
                              title="WhatsApp / Instagram için hazır paylaşım metni ve linkini kopyala"
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                                copiedShareKey === `news:${article.id}`
                                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-300 hover:border-emerald-500 hover:text-emerald-500'
                              }`}
                            >
                              {copiedShareKey === `news:${article.id}` ? (
                                <Check className="w-3.5 h-3.5" />
                              ) : (
                                <Share2 className="w-3.5 h-3.5" />
                              )}
                              <span>{copiedShareKey === `news:${article.id}` ? 'Kopyalandı' : 'Paylaşım Metni'}</span>
                            </button>

                            <button
                              type="button"
                              disabled={isToggling}
                              onClick={() => void handleToggleNewsStatus(article)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer ${
                                isDraft
                                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/25'
                                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
                              }`}
                            >
                              {isToggling ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : isDraft ? (
                                <Send className="w-3.5 h-3.5" />
                              ) : (
                                <FileText className="w-3.5 h-3.5" />
                              )}
                              <span>{isDraft ? 'Yayınla' : 'Taslağa Al'}</span>
                            </button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleStartEditNews(article)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-800 dark:text-zinc-200 hover:border-accent hover:text-accent cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              <span>Düzenle</span>
                            </button>
                            <button
                              type="button"
                              disabled={deletingNewsId === article.id}
                              onClick={() => setConfirmDeleteNews(article)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/20 disabled:opacity-50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Sil</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: M2 MANUEL İLK YARI (İY) & MAÇ SONUCU (MS) YÖNETİMİ              */}
      {/* ===================================================================== */}
      {activeTab === 'matches' && (
        <div className="mt-8 space-y-6">
          <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-5 sm:p-6 space-y-5">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-zinc-200 dark:border-zinc-800">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-zinc-950 dark:text-white">
                  Manuel Maç Durumu Yönetimi (İY / MS)
                </h2>
                <p className="mt-1 text-xs text-zinc-600 dark:text-zinc-400">
                  Aktif KTFF otomatik sistemi arka planda normal çalışmaya devam eder. Yalnızca manuel değiştirmek istediğiniz maçta skor veya İY / MS seçip <strong>Kaydet</strong>&apos;e basın.
                </p>
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-zinc-100 dark:bg-[#070709] border border-zinc-200 dark:border-zinc-800 shrink-0">
                {(
                  [
                    { id: 'active', label: 'Bugün & Canlı' },
                    { id: 'all', label: 'Tüm Maçlar' },
                    { id: 'manual', label: 'Manuel Kilitte' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setMatchQuickFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                      matchQuickFilter === tab.id
                        ? 'bg-accent text-accent-fg'
                        : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            {matchRlsNotice && (
              <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-4 space-y-2.5">
                <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                  Supabase SQL Editor&apos;de admin maç güncelleme iznini açmak için aşağıdaki kodu 1 kez çalıştırın:
                </p>
                <pre className="p-3 rounded-lg bg-zinc-950 text-amber-200 text-[11px] font-mono overflow-x-auto">
                  {MANUAL_MATCH_OVERRIDE_SQL}
                </pre>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(MANUAL_MATCH_OVERRIDE_SQL);
                    setCopiedMatchSql(true);
                    onNotify('Maç yetkilendirme SQL kodu kopyalandı.');
                    setTimeout(() => setCopiedMatchSql(false), 2000);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-zinc-950 text-xs font-bold hover:bg-amber-400 transition-colors cursor-pointer"
                >
                  {copiedMatchSql ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedMatchSql ? 'Kopyalandı' : 'SQL Kodunu Kopyala'}</span>
                </button>
              </div>
            )}

            {matchOverrideError && (
              <div className="flex items-start gap-2 p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs font-medium text-rose-600 dark:text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{matchOverrideError}</span>
              </div>
            )}

            {/* Search & League Select */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={matchSearchQuery}
                  onChange={(e) => setMatchSearchQuery(e.target.value)}
                  placeholder="Takım veya maç ara..."
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs sm:text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>

              <select
                value={matchLeagueFilter}
                onChange={(e) => setMatchLeagueFilter(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs sm:text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
              >
                <option value="all">Tüm Ligler</option>
                {matchLeagueOptions.map((lg) => (
                  <option key={lg.slug} value={lg.slug}>
                    {lg.name}
                  </option>
                ))}
              </select>
            </div>

            {/* M2 2-Column Match Control Cards */}
            {filteredAdminMatches.length === 0 ? (
              <div className="py-12 text-center text-xs sm:text-sm text-zinc-500 dark:text-zinc-400">
                Seçilen filtrede eşleşen karşılaşma bulunamadı. &quot;Tüm Maçlar&quot; sekmesini veya arama kutusunu kullanabilirsiniz.
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {filteredAdminMatches.map((m) => {
                  const draft = getMatchDraft(m);
                  const isSaving = savingMatchId === m.id;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-2xl border p-4 sm:p-5 space-y-4 transition-colors ${
                        m.manualOverride
                          ? 'border-amber-500/55 bg-amber-500/[0.04] dark:bg-[#171822]'
                          : 'border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-[#0D0F16]'
                      }`}
                    >
                      {/* Card Header */}
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-semibold text-zinc-600 dark:text-zinc-400 truncate">
                          {m.leagueName || 'KTFF'} · {m.shortDate || m.dateLabel} · {m.time}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {m.manualOverride && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/15 text-amber-600 dark:text-amber-300 font-bold">
                              <Lock className="w-3 h-3" />
                              <span>Manuel</span>
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded font-mono font-bold ${
                              draft.phase === 'Canlı'
                                ? 'bg-red-600 text-white'
                                : draft.phase === 'Devre Arası'
                                  ? 'bg-amber-500 text-zinc-950'
                                  : draft.phase === 'Maç Sonucu'
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            {draft.phase === 'Devre Arası'
                              ? 'İY'
                              : draft.phase === 'Maç Sonucu'
                                ? 'MS'
                                : draft.phase}
                          </span>
                        </div>
                      </div>

                      {/* Teams + Big +/- Score Steppers */}
                      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                        <div className="flex items-center gap-2 min-w-0">
                          <TeamLogo
                            src={m.homeLogo}
                            alt={m.homeTeam}
                            imgClassName="w-8 h-8 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/10 p-0.5 shrink-0"
                            shieldClassName="w-6 h-6 text-zinc-400 shrink-0"
                          />
                          <span className="text-xs sm:text-sm font-bold text-zinc-950 dark:text-white leading-tight line-clamp-2">
                            {m.homeTeam}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() =>
                              updateMatchDraft(m, {
                                homeScore: Math.max(0, draft.homeScore - 1),
                              })
                            }
                            aria-label="Ev sahibi skor azalt"
                            className="w-7 h-8 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#171A24] flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:border-accent cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center font-mono text-base font-black tabular-nums text-zinc-950 dark:text-white">
                            {draft.homeScore}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateMatchDraft(m, { homeScore: draft.homeScore + 1 })
                            }
                            aria-label="Ev sahibi skor artır"
                            className="w-7 h-8 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#171A24] flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:border-accent cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>

                          <span className="font-mono font-bold text-zinc-400 px-0.5">:</span>

                          <button
                            type="button"
                            onClick={() =>
                              updateMatchDraft(m, {
                                awayScore: Math.max(0, draft.awayScore - 1),
                              })
                            }
                            aria-label="Deplasman skor azalt"
                            className="w-7 h-8 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#171A24] flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:border-accent cursor-pointer"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center font-mono text-base font-black tabular-nums text-zinc-950 dark:text-white">
                            {draft.awayScore}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              updateMatchDraft(m, { awayScore: draft.awayScore + 1 })
                            }
                            aria-label="Deplasman skor artır"
                            className="w-7 h-8 rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-[#171A24] flex items-center justify-center text-zinc-700 dark:text-zinc-200 hover:border-accent cursor-pointer"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        <div className="flex items-center justify-end gap-2 min-w-0">
                          <span className="text-xs sm:text-sm font-bold text-zinc-950 dark:text-white leading-tight line-clamp-2 text-right">
                            {m.awayTeam}
                          </span>
                          <TeamLogo
                            src={m.awayLogo}
                            alt={m.awayTeam}
                            imgClassName="w-8 h-8 rounded-full object-contain bg-white border border-zinc-200 dark:border-white/10 p-0.5 shrink-0"
                            shieldClassName="w-6 h-6 text-zinc-400 shrink-0"
                          />
                        </div>
                      </div>

                      {/* Segmented Match Phase Buttons */}
                      <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-zinc-200/70 dark:bg-[#070709] border border-zinc-200 dark:border-zinc-800">
                        {(
                          [
                            { id: 'Programda', label: 'Program' },
                            { id: 'Canlı', label: 'Canlı' },
                            { id: 'Devre Arası', label: 'İlk Yarı İY' },
                            { id: 'Maç Sonucu', label: 'Maç Sonu MS' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => updateMatchDraft(m, { phase: opt.id })}
                            className={`py-1.5 px-1.5 rounded-lg text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                              draft.phase === opt.id
                                ? opt.id === 'Canlı'
                                  ? 'bg-red-600 text-white'
                                  : opt.id === 'Devre Arası'
                                    ? 'bg-amber-500 text-zinc-950'
                                    : opt.id === 'Maç Sonucu'
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-white dark:bg-[#1B1E29] text-zinc-950 dark:text-white shadow-xs'
                                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      {/* Half-Time Score + Minute + Save Controls */}
                      <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                        <div className="flex items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                            <span>İY:</span>
                            <input
                              type="text"
                              value={draft.halfTimeScore}
                              onChange={(e) =>
                                updateMatchDraft(m, { halfTimeScore: e.target.value })
                              }
                              placeholder="1 - 0"
                              className="w-16 px-2 py-1 rounded-lg bg-white dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs font-mono text-center text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                            />
                          </label>
                          {draft.phase === 'Canlı' && (
                            <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-zinc-600 dark:text-zinc-400">
                              <Radio className="w-3 h-3 text-red-500" />
                              <input
                                type="text"
                                value={draft.minute}
                                onChange={(e) => updateMatchDraft(m, { minute: e.target.value })}
                                placeholder="65'"
                                className="w-14 px-2 py-1 rounded-lg bg-white dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-xs font-mono text-center text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                              />
                            </label>
                          )}
                        </div>

                        <div className="flex items-center gap-2 ml-auto">
                          {m.manualOverride && (
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => void handleClearManualMatch(m)}
                              title="KTFF otomatik senkronizasyona geri dön"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-zinc-300 dark:border-zinc-700 text-[11px] font-semibold text-zinc-700 dark:text-zinc-300 hover:border-accent cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Otomatik</span>
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={isSaving}
                            onClick={() => void handleSaveManualMatch(m)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover disabled:opacity-60 transition-colors cursor-pointer"
                          >
                            {isSaving ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Save className="w-3.5 h-3.5" />
                            )}
                            <span>{isSaving ? 'Kaydediliyor...' : 'Kaydet'}</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: REKLAM ALANLARI YÖNETİMİ (YÖNETİCİ ÖZEL)                        */}
      {/* ===================================================================== */}
      {activeTab === 'ads' && (
        <AdminAdsTab
          adSlots={adSlots}
          onAdSlotsUpdated={(nextSlots) => {
            onAdSlotsUpdated?.(nextSlots);
          }}
          onNotify={onNotify}
        />
      )}

      {/* ===================================================================== */}
      {/* TAB 5: PUAN DURUMU & SONUÇLAR JPG İNDİR (YÖNETİCİ ÖZEL)               */}
      {/* ===================================================================== */}
      {activeTab === 'exports' && (
        <AdminExportPosterTab
          supabaseMatches={supabaseMatches}
          supabaseLeagues={supabaseLeagues}
          supabaseStandings={supabaseStandings}
          onNotify={onNotify}
        />
      )}

      {/* ===================================================================== */}
      {/* PASSWORD CHANGE MODAL                                                 */}
      {/* ===================================================================== */}
      {pwModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Şifre Değiştir"
          onClick={() => setPwModalOpen(false)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <KeyRound className="w-5 h-5 text-accent" />
                <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
                  Yönetici Şifresini Değiştir
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPwModalOpen(false)}
                className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePasswordChangeSubmit} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Mevcut Şifre
                </label>
                <input
                  type="password"
                  required
                  value={currPw}
                  onChange={(e) => setCurrPw(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Yeni Şifre (en az 8 karakter)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Yeni Şifre (Tekrar)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-50 dark:bg-[#070709] border border-zinc-300 dark:border-zinc-800 text-sm text-zinc-950 dark:text-white focus:outline-none focus:border-accent"
                />
              </div>

              {pwError && (
                <p className="text-xs font-medium text-rose-500 dark:text-rose-400">{pwError}</p>
              )}
              {pwSuccess && (
                <p className="text-xs font-medium text-emerald-600 dark:text-emerald-400">
                  {pwSuccess}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setPwModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer"
                >
                  Vazgeç
                </button>
                <button
                  type="submit"
                  disabled={savingPw}
                  className="px-5 py-2 rounded-xl bg-accent text-accent-fg text-xs font-bold hover:bg-accent-hover disabled:opacity-60 cursor-pointer"
                >
                  {savingPw ? 'Kaydediliyor...' : 'Şifreyi Güncelle'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DELETE ALBUM CONFIRMATION MODAL                                       */}
      {/* ===================================================================== */}
      {confirmDeleteAlbum && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Albümü Sil"
          onClick={() => !deletingAlbumId && setConfirmDeleteAlbum(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              Albümü Kalıcı Olarak Sil?
            </h3>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              <strong className="text-zinc-950 dark:text-white">{confirmDeleteAlbum.title}</strong>{' '}
              albümü, içindeki tüm fotoğraf kayıtları ve Cloudflare R2 dosyaları kalıcı olarak silinecektir.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={Boolean(deletingAlbumId)}
                onClick={() => setConfirmDeleteAlbum(null)}
                className="px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={Boolean(deletingAlbumId)}
                onClick={() => void handleConfirmDeleteAlbum()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {deletingAlbumId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{deletingAlbumId ? 'Siliniyor...' : 'Evet, Sil'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DELETE NEWS CONFIRMATION MODAL                                        */}
      {/* ===================================================================== */}
      {confirmDeleteNews && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Haberi Sil"
          onClick={() => !deletingNewsId && setConfirmDeleteNews(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              Haberi Sil?
            </h3>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              <strong className="text-zinc-950 dark:text-white">{confirmDeleteNews.title}</strong>{' '}
              haberi Supabase ve R2 kapak görseliyle birlikte silinecektir.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={Boolean(deletingNewsId)}
                onClick={() => setConfirmDeleteNews(null)}
                className="px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={Boolean(deletingNewsId)}
                onClick={() => void handleConfirmDeleteNews()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {deletingNewsId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{deletingNewsId ? 'Siliniyor...' : 'Evet, Sil'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* DELETE SINGLE PHOTO CONFIRMATION MODAL                                */}
      {/* ===================================================================== */}
      {confirmDeletePhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Fotoğrafı Sil"
          onClick={() => !deletingPhotoId && setConfirmDeletePhoto(null)}
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-[#111114] p-6 shadow-2xl space-y-4"
          >
            <h3 className="font-display text-lg font-bold text-zinc-950 dark:text-white">
              Fotoğrafı Kalıcı Olarak Sil?
            </h3>
            <div className="flex items-center gap-3 p-2.5 rounded-xl bg-zinc-50 dark:bg-[#09090C] border border-zinc-200 dark:border-zinc-800">
              <img
                src={confirmDeletePhoto.previewUrl}
                alt={confirmDeletePhoto.code || 'Fotoğraf'}
                className="w-16 h-12 rounded-lg object-cover shrink-0"
              />
              <div className="min-w-0 text-xs">
                <p className="font-mono font-bold text-zinc-950 dark:text-white">
                  {confirmDeletePhoto.code || formatPhotoCode(confirmDeletePhoto.seqNum || 1)}
                </p>
                {confirmDeletePhoto.filename && (
                  <p className="text-zinc-500 dark:text-zinc-400 truncate">
                    {confirmDeletePhoto.filename}
                  </p>
                )}
              </div>
            </div>
            <p className="text-xs sm:text-sm text-zinc-600 dark:text-zinc-400 leading-relaxed">
              Bu kare Supabase ve Cloudflare R2 üzerinden kalıcı olarak silinecektir.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={Boolean(deletingPhotoId)}
                onClick={() => setConfirmDeletePhoto(null)}
                className="px-4 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 text-xs font-semibold text-zinc-700 dark:text-zinc-300 cursor-pointer"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={Boolean(deletingPhotoId)}
                onClick={() => void handleConfirmDeletePhoto()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 disabled:opacity-60 cursor-pointer"
              >
                {deletingPhotoId && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>{deletingPhotoId ? 'Siliniyor...' : 'Evet, Sil'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
