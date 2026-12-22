import {
  supabase,
  SupabaseQuotaError,
  getSupabaseQuotaErrorMessage,
  isSupabaseQuotaCoolingDown,
  isSupabaseQuotaError,
  reportSupabaseQuotaExceeded,
  resetSupabaseQuotaCooldown,
} from '../lib/supabaseClient';
import { deleteR2Keys, extractR2KeyFromUrl } from '../lib/r2Client';
import { INITIAL_AD_SLOTS, INITIAL_WATERMARK } from './studioStore';
import type { AdSlot, Album, ContentStatus, NewsArticle, PhotoItem } from '../types';

export const MISSING_STATUS_COLUMN_PREFIX = 'MISSING_STATUS_COLUMN:';
export const MISSING_SITE_SETTINGS_PREFIX = 'MISSING_SITE_SETTINGS_TABLE:';

export function isMissingStatusColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const msg = (error.message || '').toLowerCase();
  const code = (error.code || '').toUpperCase();
  return (
    (code === 'PGRST204' || code === '42703' || msg.includes('column') || msg.includes('schema cache')) &&
    msg.includes('status')
  );
}

export interface SupabaseAlbumRow {
  id: string;
  title: string;
  league: string | null;
  match_date: string | null;
  home_team: string | null;
  away_team: string | null;
  home_logo: string | null;
  away_logo: string | null;
  home_score: number | null;
  away_score: number | null;
  cover_url: string | null;
  photo_count: number | null;
  price_per_photo: number | null;
  status?: string | null;
  view_count?: number | null;
  created_at: string;
}

export interface SupabasePhotoRow {
  id: string;
  album_id: string;
  seq_num: number;
  code: string;
  original_filename: string | null;
  url: string;
  sort_order: number | null;
  created_at: string;
}

export interface SupabaseNewsRow {
  id: string;
  title: string;
  category: string | null;
  summary: string | null;
  content: string | null;
  cover_url: string | null;
  published_at: string | null;
  status?: string | null;
  view_count?: number | null;
}

export const NEWS_CATEGORIES = ['Maç Raporu', 'Haber', 'Transfer', 'Duyuru', 'Özel Haber'] as const;

export function sanitizeImageUrl(url: string | null | undefined): string {
  if (!url) return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

export function slugifyTr(input: string): string {
  const map: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  return input
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

export function formatPhotoCode(seqNum: number): string {
  const safe = Math.max(1, Math.floor(seqNum));
  return `#${String(safe).padStart(4, '0')}`;
}

export function formatAlbumDateTr(rawDate: string | null | undefined): string {
  if (!rawDate) return '';
  const trimmed = rawDate.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const dt = new Date(trimmed.length === 10 ? `${trimmed}T12:00:00Z` : trimmed);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('tr-TR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(dt);
    }
  }
  return trimmed;
}

export function mapAlbumRowToAlbum(row: SupabaseAlbumRow): Album {
  const title = (row.title || '').trim() ||
    [row.home_team, row.away_team].filter(Boolean).join(' - ') ||
    'Maç Albümü';
  const baseSlug = slugifyTr(title) || 'album';
  const shortId = row.id.slice(0, 6);
  const pricePerPhoto = typeof row.price_per_photo === 'number' && row.price_per_photo > 0
    ? row.price_per_photo
    : 100;

  return {
    id: row.id,
    slug: `${baseSlug}-${shortId}`,
    title,
    category: (row.league || '').trim() || 'AKSA Süper Lig',
    description: `${row.league || 'Kıbrıs Futbolu'} · ${formatAlbumDateTr(row.match_date)} karşılaşmasından CegaAjans Photography objektifine yansıyan kareler.`,
    shootDate: row.match_date || '',
    location: 'Kıbrıs',
    coverUrl: sanitizeImageUrl(row.cover_url),
    homeTeam: row.home_team?.trim() || undefined,
    awayTeam: row.away_team?.trim() || undefined,
    homeLogo: sanitizeImageUrl(row.home_logo) || undefined,
    awayLogo: sanitizeImageUrl(row.away_logo) || undefined,
    homeScore: row.home_score !== null && row.home_score !== undefined ? String(row.home_score) : undefined,
    awayScore: row.away_score !== null && row.away_score !== undefined ? String(row.away_score) : undefined,
    photoCount: typeof row.photo_count === 'number' ? row.photo_count : 0,
    pricePerPhoto,
    bundlePrice: Math.max(1000, pricePerPhoto * 10),
    defaultPhotoPrice: pricePerPhoto,
    visibility: 'public',
    status: row.status === 'draft' ? 'draft' : 'published',
    viewCount: typeof row.view_count === 'number' && row.view_count >= 0 ? row.view_count : 0,
    watermarkConfig: { ...INITIAL_WATERMARK },
    shareCount: 0,
    createdAt: row.created_at || new Date().toISOString(),
    isSupabase: true,
  };
}

export function mapPhotoRowToPhotoItem(row: SupabasePhotoRow, defaultPrice = 100): PhotoItem {
  const cleanUrl = sanitizeImageUrl(row.url);
  const cleanCode = (row.code || formatPhotoCode(row.seq_num)).trim();
  const numericCode = cleanCode.replace(/^#+/, '');
  const filename = (row.original_filename || `${numericCode}.jpg`).trim();

  return {
    id: row.id,
    albumId: row.album_id,
    seqNum: row.seq_num,
    code: cleanCode.startsWith('#') ? cleanCode : `#${cleanCode}`,
    photoNumber: numericCode,
    title: filename.replace(/\.[^.]+$/, ''),
    filename,
    thumbnailUrl: cleanUrl,
    previewUrl: cleanUrl,
    originalUrl: cleanUrl,
    isSeedAsset: false,
    isSupabase: true,
    width: 1400,
    height: 933,
    fileSizeLabel: 'HD JPEG',
    exif: {
      camera: 'CegaAjans Pro',
      lens: 'Telephoto',
      iso: 'Auto',
      aperture: 'f/2.8',
      shutter: '1/1600s',
    },
    price: defaultPrice,
    commercialPrice: Math.round(defaultPrice * 2.5),
    createdAt: row.created_at || new Date().toISOString(),
  };
}

export function mapNewsRowToArticle(row: SupabaseNewsRow): NewsArticle {
  const title = (row.title || '').trim() || 'CegaAjans Haber';
  const baseSlug = slugifyTr(title) || 'haber';
  const shortId = row.id.slice(0, 6);

  return {
    id: row.id,
    slug: `${baseSlug}-${shortId}`,
    title,
    category: (row.category || '').trim() || 'Maç Raporu',
    summary: (row.summary || '').trim(),
    content: (row.content || '').trim(),
    coverUrl: sanitizeImageUrl(row.cover_url),
    author: 'Cemil Garip & Tandoğan Garip',
    publishedAt: row.published_at || new Date().toISOString(),
    status: row.status === 'draft' ? 'draft' : 'published',
    viewCount: typeof row.view_count === 'number' && row.view_count >= 0 ? row.view_count : 0,
    shareCount: 0,
    isSeedAsset: false,
    isSupabase: true,
  };
}

// ============================================================================
// ALBUMS CRUD
// ============================================================================

export async function fetchAlbumsFromSupabase(options?: {
  includeDrafts?: boolean;
}): Promise<Album[]> {
  if (isSupabaseQuotaCoolingDown()) {
    throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
  }

  const { data, error } = await supabase
    .from('albums')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('albums');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase albums] Okuma uyarısı:', error.message);
    throw new Error(`Albümler yüklenemedi: ${error.message}`);
  }

  resetSupabaseQuotaCooldown();
  const mapped = ((data || []) as SupabaseAlbumRow[]).map(mapAlbumRowToAlbum);
  return options?.includeDrafts ? mapped : mapped.filter((alb) => alb.status !== 'draft');
}

export interface AlbumMutationPayload {
  title: string;
  league: string;
  matchDate: string;
  homeTeam: string;
  awayTeam: string;
  homeLogo: string;
  awayLogo: string;
  homeScore: string;
  awayScore: string;
  coverUrl?: string;
  photoCount?: number;
  pricePerPhoto?: number;
  status?: ContentStatus;
}

function parseNullableScore(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed === '') return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export async function createAlbumInSupabase(payload: AlbumMutationPayload): Promise<Album> {
  const desiredStatus: ContentStatus = payload.status === 'draft' ? 'draft' : 'published';
  const baseInsert = {
    title: payload.title.trim(),
    league: payload.league.trim() || 'AKSA Süper Lig',
    match_date: payload.matchDate.trim() || new Date().toISOString().slice(0, 10),
    home_team: payload.homeTeam.trim(),
    away_team: payload.awayTeam.trim(),
    home_logo: sanitizeImageUrl(payload.homeLogo),
    away_logo: sanitizeImageUrl(payload.awayLogo),
    home_score: parseNullableScore(payload.homeScore),
    away_score: parseNullableScore(payload.awayScore),
    cover_url: sanitizeImageUrl(payload.coverUrl),
    photo_count: payload.photoCount ?? 0,
    price_per_photo: payload.pricePerPhoto ?? 100,
  };

  let { data, error } = await supabase
    .from('albums')
    .insert({ ...baseInsert, status: desiredStatus })
    .select('*')
    .single();

  if (error && isMissingStatusColumnError(error)) {
    if (desiredStatus === 'draft') {
      throw new Error(
        `${MISSING_STATUS_COLUMN_PREFIX} Taslak olarak kaydetmek için Supabase 'albums' ve 'news' tablolarına 'status' sütunu eklenmelidir.`
      );
    }
    const retry = await supabase.from('albums').insert(baseInsert).select('*').single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('albums');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase albums] Oluşturma hatası:', error);
    throw new Error(`Albüm oluşturulamadı: ${error?.message || 'Bilinmeyen hata'}`);
  }

  return mapAlbumRowToAlbum(data as SupabaseAlbumRow);
}

export async function updateAlbumInSupabase(
  albumId: string,
  patch: Partial<AlbumMutationPayload>
): Promise<Album> {
  const updateBody: Record<string, unknown> = {};
  if (patch.title !== undefined) updateBody.title = patch.title.trim();
  if (patch.league !== undefined) updateBody.league = patch.league.trim();
  if (patch.matchDate !== undefined) updateBody.match_date = patch.matchDate.trim();
  if (patch.homeTeam !== undefined) updateBody.home_team = patch.homeTeam.trim();
  if (patch.awayTeam !== undefined) updateBody.away_team = patch.awayTeam.trim();
  if (patch.homeLogo !== undefined) updateBody.home_logo = sanitizeImageUrl(patch.homeLogo);
  if (patch.awayLogo !== undefined) updateBody.away_logo = sanitizeImageUrl(patch.awayLogo);
  if (patch.homeScore !== undefined) updateBody.home_score = parseNullableScore(patch.homeScore);
  if (patch.awayScore !== undefined) updateBody.away_score = parseNullableScore(patch.awayScore);
  if (patch.coverUrl !== undefined) updateBody.cover_url = sanitizeImageUrl(patch.coverUrl);
  if (patch.photoCount !== undefined) updateBody.photo_count = patch.photoCount;
  if (patch.pricePerPhoto !== undefined) updateBody.price_per_photo = patch.pricePerPhoto;
  if (patch.status !== undefined) {
    updateBody.status = patch.status === 'draft' ? 'draft' : 'published';
  }

  let { data, error } = await supabase
    .from('albums')
    .update(updateBody)
    .eq('id', albumId)
    .select('*')
    .single();

  if (error && isMissingStatusColumnError(error)) {
    if (patch.status === 'draft') {
      throw new Error(
        `${MISSING_STATUS_COLUMN_PREFIX} Taslak modunu kullanmak için Supabase 'albums' ve 'news' tablolarına 'status' sütunu eklenmelidir.`
      );
    }
    const { status: _ignoredStatus, ...withoutStatus } = updateBody;
    const retry = await supabase
      .from('albums')
      .update(withoutStatus)
      .eq('id', albumId)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('albums');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase albums] Güncelleme hatası:', error);
    throw new Error(`Albüm güncellenemedi: ${error?.message || 'Bilinmeyen hata'}`);
  }

  return mapAlbumRowToAlbum(data as SupabaseAlbumRow);
}

export async function updateAlbumStatusInSupabase(
  albumId: string,
  status: ContentStatus
): Promise<Album> {
  return updateAlbumInSupabase(albumId, { status });
}

export async function deleteAlbumFromSupabase(albumId: string): Promise<{
  r2Deleted: number;
  r2Failed: number;
}> {
  // 1. Collect all photo URLs + album cover URL to remove from Cloudflare R2
  const photos = await fetchPhotosByAlbumFromSupabase(albumId);
  const { data: albumRow } = await supabase
    .from('albums')
    .select('cover_url')
    .eq('id', albumId)
    .maybeSingle();

  const r2Keys: string[] = [];
  for (const ph of photos) {
    const key = extractR2KeyFromUrl(ph.previewUrl);
    if (key) r2Keys.push(key);
  }
  const coverKey = extractR2KeyFromUrl((albumRow as { cover_url?: string } | null)?.cover_url);
  if (coverKey) r2Keys.push(coverKey);
  r2Keys.push(`albums/${albumId}/og-share.jpg`);

  // 2. Attempt R2 deletion (best-effort; never block DB deletion if R2 fails or reports missing object)
  let r2Result = { deleted: 0, failed: 0 };
  try {
    r2Result = await deleteR2Keys(r2Keys, 5);
  } catch (err) {
    console.warn('[R2] Albüm görselleri silinirken hata oluştu, veritabanı kaydı yine siliniyor:', err);
  }

  // 3. Delete photos rows then album row in Supabase
  const { error: photosErr } = await supabase.from('photos').delete().eq('album_id', albumId);
  if (photosErr) {
    if (isSupabaseQuotaError(photosErr)) {
      reportSupabaseQuotaExceeded('photos');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase photos] Toplu silme hatası:', photosErr);
    throw new Error(`Albüm fotoğrafları silinemedi: ${photosErr.message}`);
  }

  const { error: albumErr } = await supabase.from('albums').delete().eq('id', albumId);
  if (albumErr) {
    if (isSupabaseQuotaError(albumErr)) {
      reportSupabaseQuotaExceeded('albums');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase albums] Silme hatası:', albumErr);
    throw new Error(`Albüm silinemedi: ${albumErr.message}`);
  }

  return { r2Deleted: r2Result.deleted, r2Failed: r2Result.failed };
}

// ============================================================================
// PHOTOS CRUD + PER-ALBUM SEQUENCE (#0001...)
// ============================================================================

export async function getNextPhotoSeqNum(albumId?: string | null): Promise<number> {
  if (!albumId) {
    return 1;
  }

  const { data, error } = await supabase
    .from('photos')
    .select('seq_num')
    .eq('album_id', albumId)
    .order('seq_num', { ascending: false })
    .limit(1);

  if (error) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('photos');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase photos] Albüm sıra numarası okuma hatası:', error);
    throw new Error(`Sıra numarası alınamadı: ${error.message}`);
  }

  const maxSeq =
    Array.isArray(data) && data.length > 0 && typeof data[0].seq_num === 'number'
      ? data[0].seq_num
      : 0;

  return maxSeq + 1;
}

export async function fetchPhotosByAlbumFromSupabase(
  albumId: string,
  defaultPrice = 100
): Promise<PhotoItem[]> {
  if (isSupabaseQuotaCoolingDown()) {
    throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
  }

  const allRows: SupabasePhotoRow[] = [];
  const pageSize = 1000;
  let from = 0;

  while (true) {
    const { data, error } = await supabase
      .from('photos')
      .select('*')
      .eq('album_id', albumId)
      .order('seq_num', { ascending: true })
      .range(from, from + pageSize - 1);

    if (error) {
      if (isSupabaseQuotaError(error)) {
        reportSupabaseQuotaExceeded('photos');
        throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
      }
      console.warn('[Supabase photos] Albüm fotoğrafları okuma uyarısı:', error.message);
      throw new Error(`Fotoğraflar yüklenemedi: ${error.message}`);
    }

    const batch = (data || []) as SupabasePhotoRow[];
    allRows.push(...batch);
    if (batch.length < pageSize) break;
    from += pageSize;
  }

  resetSupabaseQuotaCooldown();
  return allRows.map((row) => mapPhotoRowToPhotoItem(row, defaultPrice));
}

export async function searchPhotosAcrossSupabase(query: string): Promise<PhotoItem[]> {
  const cleaned = query.trim();
  if (!cleaned) return [];
  if (isSupabaseQuotaCoolingDown()) return [];

  const withoutHash = cleaned.replace(/^#+/, '').trim();
  const isPureNumber = /^\d+$/.test(withoutHash);

  let builder = supabase.from('photos').select('*').order('seq_num', { ascending: true }).limit(60);

  if (isPureNumber) {
    const seqNum = Number.parseInt(withoutHash, 10);
    const padded = formatPhotoCode(seqNum);
    builder = builder.or(
      `seq_num.eq.${seqNum},code.ilike.%${withoutHash}%,code.eq.${padded},original_filename.ilike.%${withoutHash}%`
    );
  } else {
    const safeTerm = cleaned.replace(/[,().%\\*]/g, '').slice(0, 64);
    if (!safeTerm) return [];
    builder = builder.or(`code.ilike.%${safeTerm}%,original_filename.ilike.%${safeTerm}%`);
  }

  const { data, error } = await builder;
  if (error) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('photos');
      return [];
    }
    console.warn('[Supabase photos] Arama uyarısı:', error.message);
    return [];
  }

  resetSupabaseQuotaCooldown();
  return ((data || []) as SupabasePhotoRow[]).map((row) => mapPhotoRowToPhotoItem(row));
}

export interface PhotoCodeLookupQuery {
  albumId: string;
  seqNums: number[];
}

export async function lookupPhotosByCodesFromSupabase(
  queries: PhotoCodeLookupQuery[]
): Promise<PhotoItem[]> {
  if (queries.length === 0) return [];
  if (isSupabaseQuotaCoolingDown()) {
    throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
  }

  const collected: SupabasePhotoRow[] = [];

  for (const query of queries) {
    const seqs = Array.from(
      new Set(query.seqNums.filter((n) => Number.isFinite(n) && n > 0).map((n) => Math.floor(n)))
    );
    if (!query.albumId || seqs.length === 0) continue;

    const foundSeqs = new Set<number>();
    for (let i = 0; i < seqs.length; i += 150) {
      const chunk = seqs.slice(i, i + 150);
      const { data, error } = await supabase
        .from('photos')
        .select('*')
        .eq('album_id', query.albumId)
        .in('seq_num', chunk);

      if (error) {
        if (isSupabaseQuotaError(error)) {
          reportSupabaseQuotaExceeded('photos');
          throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
        }
        throw new Error(`Fotoğraf kodları sorgulanamadı: ${error.message}`);
      }

      for (const row of (data || []) as SupabasePhotoRow[]) {
        collected.push(row);
        foundSeqs.add(row.seq_num);
      }
    }

    const missingSeqs = seqs.filter((n) => !foundSeqs.has(n));
    if (missingSeqs.length > 0) {
      const codeVariants = Array.from(
        new Set(missingSeqs.flatMap((n) => [formatPhotoCode(n), String(n)]))
      );
      for (let i = 0; i < codeVariants.length; i += 150) {
        const chunk = codeVariants.slice(i, i + 150);
        const { data, error } = await supabase
          .from('photos')
          .select('*')
          .eq('album_id', query.albumId)
          .in('code', chunk);
        if (!error && data) {
          for (const row of data as SupabasePhotoRow[]) {
            if (!collected.some((existing) => existing.id === row.id)) {
              collected.push(row);
            }
          }
        }
      }
    }
  }

  resetSupabaseQuotaCooldown();
  return collected.map((row) => mapPhotoRowToPhotoItem(row));
}

export interface NewPhotoInsertRow {
  album_id: string;
  seq_num: number;
  code: string;
  original_filename: string;
  url: string;
  sort_order: number;
}

export async function insertPhotosBatchInSupabase(rows: NewPhotoInsertRow[]): Promise<void> {
  if (rows.length === 0) return;
  const chunkSize = 100;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const { error } = await supabase.from('photos').insert(chunk);
    if (error) {
      if (isSupabaseQuotaError(error)) {
        reportSupabaseQuotaExceeded('photos');
        throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
      }
      console.warn('[Supabase photos] Toplu kayıt hatası:', error);
      throw new Error(`Fotoğraf kaydı başarısız: ${error.message}`);
    }
  }
}

export async function deletePhotoFromSupabase(
  photoId: string,
  albumId: string,
  photoUrl?: string
): Promise<void> {
  const r2Key = extractR2KeyFromUrl(photoUrl);
  if (r2Key) {
    await deleteR2Keys([r2Key], 1);
  }

  const { error } = await supabase.from('photos').delete().eq('id', photoId);
  if (error) {
    throw new Error(`Fotoğraf silinemedi: ${error.message}`);
  }

  const { count } = await supabase
    .from('photos')
    .select('id', { count: 'exact', head: true })
    .eq('album_id', albumId);

  if (typeof count === 'number') {
    await supabase.from('albums').update({ photo_count: count }).eq('id', albumId);
  }
}

// ============================================================================
// NEWS CRUD
// ============================================================================

export async function fetchNewsFromSupabase(options?: {
  includeDrafts?: boolean;
}): Promise<NewsArticle[]> {
  if (isSupabaseQuotaCoolingDown()) {
    throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
  }

  const { data, error } = await supabase
    .from('news')
    .select('*')
    .order('published_at', { ascending: false });

  if (error) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('news');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase news] Okuma uyarısı:', error.message);
    throw new Error(`Haberler yüklenemedi: ${error.message}`);
  }

  resetSupabaseQuotaCooldown();
  const mapped = ((data || []) as SupabaseNewsRow[]).map(mapNewsRowToArticle);
  return options?.includeDrafts ? mapped : mapped.filter((item) => item.status !== 'draft');
}

export interface NewsMutationPayload {
  title: string;
  category: string;
  summary: string;
  content: string;
  coverUrl: string;
  publishedAt?: string;
  status?: ContentStatus;
}

export async function createNewsInSupabase(payload: NewsMutationPayload): Promise<NewsArticle> {
  const desiredStatus: ContentStatus = payload.status === 'draft' ? 'draft' : 'published';
  const baseInsert = {
    title: payload.title.trim(),
    category: payload.category.trim() || 'Maç Raporu',
    summary: payload.summary.trim(),
    content: payload.content.trim(),
    cover_url: sanitizeImageUrl(payload.coverUrl),
    published_at: payload.publishedAt?.trim() || new Date().toISOString(),
  };

  let { data, error } = await supabase
    .from('news')
    .insert({ ...baseInsert, status: desiredStatus })
    .select('*')
    .single();

  if (error && isMissingStatusColumnError(error)) {
    if (desiredStatus === 'draft') {
      throw new Error(
        `${MISSING_STATUS_COLUMN_PREFIX} Haberi taslak olarak kaydetmek için Supabase 'albums' ve 'news' tablolarına 'status' sütunu eklenmelidir.`
      );
    }
    const retry = await supabase.from('news').insert(baseInsert).select('*').single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('news');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase news] Oluşturma hatası:', error);
    throw new Error(`Haber kaydedilemedi: ${error?.message || 'Bilinmeyen hata'}`);
  }

  return mapNewsRowToArticle(data as SupabaseNewsRow);
}

export async function updateNewsInSupabase(
  newsId: string,
  payload: NewsMutationPayload
): Promise<NewsArticle> {
  const updateBody: Record<string, unknown> = {
    title: payload.title.trim(),
    category: payload.category.trim() || 'Maç Raporu',
    summary: payload.summary.trim(),
    content: payload.content.trim(),
    cover_url: sanitizeImageUrl(payload.coverUrl),
  };
  if (payload.publishedAt && payload.publishedAt.trim()) {
    updateBody.published_at = payload.publishedAt.trim();
  }
  if (payload.status !== undefined) {
    updateBody.status = payload.status === 'draft' ? 'draft' : 'published';
  }

  let { data, error } = await supabase
    .from('news')
    .update(updateBody)
    .eq('id', newsId)
    .select('*')
    .single();

  if (error && isMissingStatusColumnError(error)) {
    if (payload.status === 'draft') {
      throw new Error(
        `${MISSING_STATUS_COLUMN_PREFIX} Haberi taslağa almak için Supabase 'albums' ve 'news' tablolarına 'status' sütunu eklenmelidir.`
      );
    }
    const { status: _ignoredStatus, ...withoutStatus } = updateBody;
    const retry = await supabase
      .from('news')
      .update(withoutStatus)
      .eq('id', newsId)
      .select('*')
      .single();
    data = retry.data;
    error = retry.error;
  }

  if (error || !data) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('news');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase news] Güncelleme hatası:', error);
    throw new Error(`Haber güncellenemedi: ${error?.message || 'Bilinmeyen hata'}`);
  }

  return mapNewsRowToArticle(data as SupabaseNewsRow);
}

export async function updateNewsStatusInSupabase(
  newsId: string,
  status: ContentStatus
): Promise<NewsArticle> {
  const nextStatus: ContentStatus = status === 'draft' ? 'draft' : 'published';
  const { data, error } = await supabase
    .from('news')
    .update({ status: nextStatus })
    .eq('id', newsId)
    .select('*')
    .single();

  if (error) {
    if (isMissingStatusColumnError(error)) {
      throw new Error(
        `${MISSING_STATUS_COLUMN_PREFIX} Yayın durumunu değiştirmek için Supabase 'albums' ve 'news' tablolarına 'status' sütunu eklenmelidir.`
      );
    }
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('news');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase news] Durum güncelleme hatası:', error);
    throw new Error(`Haber yayın durumu güncellenemedi: ${error.message}`);
  }

  if (!data) {
    throw new Error('Haber bulunamadı.');
  }

  return mapNewsRowToArticle(data as SupabaseNewsRow);
}

export async function deleteNewsFromSupabase(newsId: string, coverUrl?: string): Promise<void> {
  const key = extractR2KeyFromUrl(coverUrl);
  if (key) {
    const ogKey = key.replace(/\.(webp|jpe?g|png)$/i, '-og.jpg');
    const keysToDelete = ogKey !== key ? [key, ogKey] : [key];
    try {
      await deleteR2Keys(keysToDelete, 2);
    } catch (err) {
      console.warn('[R2] Haber kapak görseli silinemedi, veritabanı kaydı yine siliniyor:', err);
    }
  }

  const { error } = await supabase.from('news').delete().eq('id', newsId);
  if (error) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('news');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    console.warn('[Supabase news] Silme hatası:', error);
    throw new Error(`Haber silinemedi: ${error.message}`);
  }
}

// ============================================================================
// VISITOR VIEW COUNT TRACKING (DEDUPLICATED PER VISITOR, ADMIN-ONLY DISPLAY)
// ============================================================================

const VIEWED_ITEMS_STORAGE_KEY = 'cegaajans_viewed_items_v1';
const VIEW_COOLDOWN_MS = 24 * 60 * 60 * 1000; // 24 saat içinde aynı tarayıcıdan tekrar sayma
const inFlightViewKeys = new Set<string>();

function readViewedItemsMap(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(VIEWED_ITEMS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as Record<string, number>;
  } catch {
    return {};
  }
}

function writeViewedItemsMap(map: Record<string, number>): void {
  if (typeof window === 'undefined') return;
  try {
    const now = Date.now();
    const pruned: Record<string, number> = {};
    for (const [k, ts] of Object.entries(map)) {
      if (typeof ts === 'number' && now - ts < VIEW_COOLDOWN_MS) {
        pruned[k] = ts;
      }
    }
    window.localStorage.setItem(VIEWED_ITEMS_STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Ignore storage quota or private mode errors
  }
}

function shouldCountVisitorView(cacheKey: string): boolean {
  if (typeof window === 'undefined') return false;
  if (inFlightViewKeys.has(cacheKey)) return false;
  const map = readViewedItemsMap();
  const prevTs = map[cacheKey];
  if (typeof prevTs === 'number' && Date.now() - prevTs < VIEW_COOLDOWN_MS) {
    return false;
  }
  return true;
}

function markVisitorViewRecorded(cacheKey: string): void {
  const map = readViewedItemsMap();
  map[cacheKey] = Date.now();
  writeViewedItemsMap(map);
}

export async function recordAlbumViewInSupabase(albumId: string): Promise<boolean> {
  if (!albumId) return false;
  const key = `album:${albumId}`;
  if (!shouldCountVisitorView(key)) return false;

  inFlightViewKeys.add(key);
  try {
    const { error } = await supabase.rpc('increment_album_view', { p_album_id: albumId });
    if (error) {
      return false;
    }
    markVisitorViewRecorded(key);
    return true;
  } catch {
    return false;
  } finally {
    inFlightViewKeys.delete(key);
  }
}

export async function recordNewsViewInSupabase(newsId: string): Promise<boolean> {
  if (!newsId) return false;
  const key = `news:${newsId}`;
  if (!shouldCountVisitorView(key)) return false;

  inFlightViewKeys.add(key);
  try {
    const { error } = await supabase.rpc('increment_news_view', { p_news_id: newsId });
    if (error) {
      return false;
    }
    markVisitorViewRecorded(key);
    return true;
  } catch {
    return false;
  } finally {
    inFlightViewKeys.delete(key);
  }
}

// ============================================================================
// SITE SETTINGS: AD BANNERS (PUBLIC READ, ADMIN-ONLY WRITE)
// ============================================================================

function normalizeAdLinkUrl(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return undefined;
}

function normalizeAdBgColor(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (/^#[0-9a-f]{3,8}$/i.test(trimmed)) return trimmed;
  return undefined;
}

export function mergeAdSlotsWithDefaults(rawSlots: unknown): AdSlot[] {
  const savedById = new Map<string, Record<string, unknown>>();
  if (Array.isArray(rawSlots)) {
    for (const item of rawSlots) {
      if (item && typeof item === 'object' && !Array.isArray(item)) {
        const rec = item as Record<string, unknown>;
        if (typeof rec.id === 'string' && rec.id.trim()) {
          savedById.set(rec.id.trim(), rec);
        }
      }
    }
  }

  return INITIAL_AD_SLOTS.map((baseSlot) => {
    const saved = savedById.get(baseSlot.id);
    if (!saved) {
      return { ...baseSlot };
    }

    const hasImageField = Object.prototype.hasOwnProperty.call(saved, 'imageUrl');
    const resolvedImage = hasImageField
      ? sanitizeImageUrl(typeof saved.imageUrl === 'string' ? saved.imageUrl : '') || undefined
      : baseSlot.imageUrl;

    const hasLinkField = Object.prototype.hasOwnProperty.call(saved, 'linkUrl');
    const resolvedLink = hasLinkField
      ? normalizeAdLinkUrl(saved.linkUrl)
      : baseSlot.linkUrl;

    const hasSponsorField = Object.prototype.hasOwnProperty.call(saved, 'sponsorTitle');
    const resolvedSponsor = hasSponsorField
      ? typeof saved.sponsorTitle === 'string' && saved.sponsorTitle.trim()
        ? saved.sponsorTitle.trim()
        : undefined
      : baseSlot.sponsorTitle;

    const hasBgField = Object.prototype.hasOwnProperty.call(saved, 'backgroundColor');
    const resolvedBg = hasBgField
      ? normalizeAdBgColor(saved.backgroundColor)
      : baseSlot.backgroundColor;

    const resolvedFit: 'cover' | 'contain' | undefined =
      saved.objectFit === 'cover' || saved.objectFit === 'contain'
        ? saved.objectFit
        : baseSlot.objectFit;

    return {
      ...baseSlot,
      imageUrl: resolvedImage,
      linkUrl: resolvedLink,
      sponsorTitle: resolvedSponsor,
      backgroundColor: resolvedBg,
      objectFit: resolvedFit,
    };
  });
}

function isMissingSiteSettingsError(error: { code?: string; message?: string; status?: number } | null | undefined): boolean {
  if (!error) return false;
  const code = (error.code || '').toUpperCase();
  const msg = (error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === '42501' ||
    error.status === 404 ||
    msg.includes('site_settings') ||
    msg.includes('permission denied') ||
    msg.includes('does not exist')
  );
}

export async function fetchAdSlotsFromSupabase(): Promise<AdSlot[] | null> {
  if (isSupabaseQuotaCoolingDown()) {
    return null;
  }
  try {
    const { data, error } = await supabase
      .from('site_settings')
      .select('value')
      .eq('id', 'ad_slots')
      .maybeSingle();

    if (error) {
      if (isSupabaseQuotaError(error)) {
        reportSupabaseQuotaExceeded('site_settings');
      }
      return null;
    }

    if (!data || !data.value || typeof data.value !== 'object') {
      return null;
    }

    const rawSlots = (data.value as { slots?: unknown }).slots;
    if (!Array.isArray(rawSlots)) {
      return null;
    }

    return mergeAdSlotsWithDefaults(rawSlots);
  } catch {
    return null;
  }
}

export async function saveAdSlotsInSupabase(slots: AdSlot[]): Promise<AdSlot[]> {
  const normalized = mergeAdSlotsWithDefaults(slots).map((slot) => ({
    id: slot.id,
    imageUrl: slot.imageUrl || '',
    linkUrl: slot.linkUrl || '',
    sponsorTitle: slot.sponsorTitle || '',
    backgroundColor: slot.backgroundColor || '',
    objectFit: slot.objectFit || 'contain',
  }));

  const { data, error } = await supabase
    .from('site_settings')
    .upsert(
      {
        id: 'ad_slots',
        value: { slots: normalized },
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'id' }
    )
    .select('value')
    .single();

  if (error) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('site_settings');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    if (isMissingSiteSettingsError(error)) {
      throw new Error(
        `${MISSING_SITE_SETTINGS_PREFIX} Reklamları tüm ziyaretçilere kaydetmek için Supabase SQL Editor'de site_settings tablosunu 1 kez oluşturmanız gerekir.`
      );
    }
    throw new Error(`Reklam ayarları kaydedilemedi: ${error.message}`);
  }

  const savedRaw = (data?.value as { slots?: unknown } | null)?.slots;
  return mergeAdSlotsWithDefaults(savedRaw ?? normalized);
}
