import type {
  AdSlot,
  Album,
  KtffLeagueOption,
  KtffMatchItem,
  KtffStandingRow,
  KtffTopScorerRow,
  NewsArticle,
} from '../types';
import { findKtffTeamLogo } from '../data/ktffStaticData';

export const SWR_CACHE_KEYS = {
  matches: 'cegaajans_swr_matches_v1',
  albums: 'cegaajans_swr_albums_v1',
  news: 'cegaajans_swr_news_v1',
  leagues: 'cegaajans_swr_leagues_v1',
  standings: 'cegaajans_swr_standings_v1',
  topScorers: 'cegaajans_swr_top_scorers_v1',
  adSlots: 'cegaajans_swr_ad_slots_v1',
  summaryStats: 'cegaajans_swr_stats_v1',
} as const;

const MAX_CACHE_AGE_MS = 14 * 24 * 60 * 60 * 1000;

export interface TimestampedCacheEntry<T> {
  updatedAt: number;
  data: T;
}

export interface SummaryCacheStats {
  albumCount: number;
  photoCount: number;
  newsCount: number;
  liveMatchesCount: number;
}

const memorySwrCache = new Map<string, TimestampedCacheEntry<unknown>>();
const pendingWrites = new Map<string, { serialize: () => string; fallbackSerialize?: () => string }>();
let flushTimer: number | null = null;
let flushIdleId: number | null = null;
let flushListenersAttached = false;

function writeLocalStorageSafe(key: string, value: string, fallbackValue?: () => string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    if (fallbackValue) {
      try {
        window.localStorage.setItem(key, fallbackValue());
      } catch {
        // Ignore storage quota or private-mode errors
      }
    }
  }
}

function flushPendingSwrWrites(): void {
  if (typeof window === 'undefined' || pendingWrites.size === 0) return;
  if (flushTimer !== null) {
    window.clearTimeout(flushTimer);
    flushTimer = null;
  }
  const win = window as Window & { cancelIdleCallback?: (id: number) => void };
  if (flushIdleId !== null && typeof win.cancelIdleCallback === 'function') {
    win.cancelIdleCallback(flushIdleId);
    flushIdleId = null;
  }
  const entries = Array.from(pendingWrites.entries());
  pendingWrites.clear();
  for (const [key, item] of entries) {
    writeLocalStorageSafe(key, item.serialize(), item.fallbackSerialize);
  }
}

function scheduleSwrWrite(
  key: string,
  value: unknown,
  serialize: () => string,
  fallbackSerialize?: () => string,
  updatedAt = Date.now()
): void {
  memorySwrCache.set(key, { updatedAt, data: value });
  if (typeof window === 'undefined') return;
  pendingWrites.set(key, { serialize, fallbackSerialize });

  if (!flushListenersAttached) {
    flushListenersAttached = true;
    window.addEventListener('pagehide', flushPendingSwrWrites);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushPendingSwrWrites();
      }
    });
  }

  if (flushTimer !== null || flushIdleId !== null) return;
  const win = window as Window & {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
  };
  if (typeof win.requestIdleCallback === 'function') {
    flushIdleId = win.requestIdleCallback(
      () => {
        flushIdleId = null;
        flushPendingSwrWrites();
      },
      { timeout: 450 }
    );
  } else {
    flushTimer = window.setTimeout(() => {
      flushTimer = null;
      flushPendingSwrWrites();
    }, 120);
  }
}

function parseArrayEnvelope<T>(raw: string): TimestampedCacheEntry<T[]> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return { updatedAt: 0, data: parsed as T[] };
    }
    if (
      parsed &&
      typeof parsed === 'object' &&
      !Array.isArray(parsed) &&
      'data' in parsed &&
      Array.isArray((parsed as TimestampedCacheEntry<unknown>).data)
    ) {
      const entry = parsed as TimestampedCacheEntry<T[]>;
      const updatedAt = typeof entry.updatedAt === 'number' && Number.isFinite(entry.updatedAt) ? entry.updatedAt : 0;
      if (updatedAt > 0 && Date.now() - updatedAt > MAX_CACHE_AGE_MS) {
        return null;
      }
      return { updatedAt, data: entry.data };
    }
    return null;
  } catch {
    return null;
  }
}

function parseRecordEnvelope<T>(raw: string): TimestampedCacheEntry<Record<string, T[]>> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    if (
      'data' in parsed &&
      'updatedAt' in parsed &&
      typeof (parsed as TimestampedCacheEntry<unknown>).updatedAt === 'number'
    ) {
      const entry = parsed as TimestampedCacheEntry<Record<string, T[]>>;
      if (!entry.data || typeof entry.data !== 'object' || Array.isArray(entry.data)) return null;
      if (entry.updatedAt > 0 && Date.now() - entry.updatedAt > MAX_CACHE_AGE_MS) {
        return null;
      }
      return { updatedAt: entry.updatedAt, data: entry.data };
    }
    return { updatedAt: 0, data: parsed as Record<string, T[]> };
  } catch {
    return null;
  }
}

export function readSwrCacheWithMeta<T>(key: string): TimestampedCacheEntry<T[]> | null {
  if (memorySwrCache.has(key)) {
    const cached = memorySwrCache.get(key);
    if (cached && Array.isArray(cached.data)) {
      return cached as TimestampedCacheEntry<T[]>;
    }
    return null;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const envelope = parseArrayEnvelope<T>(raw);
    if (!envelope) return null;
    memorySwrCache.set(key, envelope);
    return envelope;
  } catch {
    return null;
  }
}

export function readSwrCache<T>(key: string): T[] | null {
  return readSwrCacheWithMeta<T>(key)?.data ?? null;
}

export function writeSwrCache<T>(key: string, items: T[], fallbackItems?: T[]): void {
  const updatedAt = Date.now();
  scheduleSwrWrite(
    key,
    items,
    () => JSON.stringify({ updatedAt, data: items }),
    fallbackItems ? () => JSON.stringify({ updatedAt, data: fallbackItems }) : undefined,
    updatedAt
  );
}

export function readSwrRecordCache<T>(key: string): Record<string, T[]> | null {
  if (memorySwrCache.has(key)) {
    const cached = memorySwrCache.get(key);
    return cached && cached.data && typeof cached.data === 'object' && !Array.isArray(cached.data)
      ? (cached.data as Record<string, T[]>)
      : null;
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const envelope = parseRecordEnvelope<T>(raw);
    if (!envelope) return null;
    memorySwrCache.set(key, envelope);
    return envelope.data;
  } catch {
    return null;
  }
}

export function writeSwrRecordCache<T>(key: string, record: Record<string, T[]>): void {
  const updatedAt = Date.now();
  scheduleSwrWrite(key, record, () => JSON.stringify({ updatedAt, data: record }), undefined, updatedAt);
}

function slimMatchForStorage(match: KtffMatchItem): KtffMatchItem {
  const {
    lineups: _lineups,
    officials: _officials,
    referees: _referees,
    ...rest
  } = match;
  return {
    ...rest,
    homeLogo: findKtffTeamLogo(match.homeTeam) ? undefined : match.homeLogo,
    awayLogo: findKtffTeamLogo(match.awayTeam) ? undefined : match.awayLogo,
  };
}

function prioritizeMatchesForQuotaFallback(items: KtffMatchItem[]): KtffMatchItem[] {
  const liveOrHt = items.filter((m) => m.isLive || m.isHalfTime);
  const upcoming = items.filter((m) => !m.isPlayed && !m.isLive && !m.isHalfTime).slice(0, 180);
  const recent = items.filter((m) => m.isPlayed && !m.isLive && !m.isHalfTime).slice(0, 180);
  const seen = new Set<string>();
  const combined: KtffMatchItem[] = [];
  for (const m of [...liveOrHt, ...upcoming, ...recent]) {
    if (!seen.has(m.id)) {
      seen.add(m.id);
      combined.push(slimMatchForStorage(m));
    }
  }
  return combined;
}

export function readCachedMatchesWithMeta(): TimestampedCacheEntry<KtffMatchItem[]> | null {
  const entry = readSwrCacheWithMeta<KtffMatchItem>(SWR_CACHE_KEYS.matches);
  if (!entry) return null;
  return {
    updatedAt: entry.updatedAt,
    data: entry.data.map((m) => ({
      ...m,
      homeLogo: findKtffTeamLogo(m.homeTeam) || m.homeLogo,
      awayLogo: findKtffTeamLogo(m.awayTeam) || m.awayLogo,
    })),
  };
}

export function readCachedMatches(): KtffMatchItem[] | null {
  return readCachedMatchesWithMeta()?.data ?? null;
}

export function writeCachedMatches(items: KtffMatchItem[]): void {
  const updatedAt = Date.now();
  const slimAll = items.map(slimMatchForStorage);
  scheduleSwrWrite(
    SWR_CACHE_KEYS.matches,
    items,
    () => JSON.stringify({ updatedAt, data: slimAll }),
    () => JSON.stringify({ updatedAt, data: prioritizeMatchesForQuotaFallback(items) }),
    updatedAt
  );
}

export function readCachedLeagues(): KtffLeagueOption[] | null {
  return readSwrCache<KtffLeagueOption>(SWR_CACHE_KEYS.leagues);
}

export function writeCachedLeagues(items: KtffLeagueOption[]): void {
  writeSwrCache(SWR_CACHE_KEYS.leagues, items);
}

export function readCachedStandings(): Record<string, KtffStandingRow[]> | null {
  const cached = readSwrRecordCache<KtffStandingRow>(SWR_CACHE_KEYS.standings);
  if (!cached) return null;
  const next: Record<string, KtffStandingRow[]> = {};
  for (const [slug, rows] of Object.entries(cached)) {
    if (!Array.isArray(rows)) continue;
    next[slug] = rows.map((row) => ({
      ...row,
      logoUrl: findKtffTeamLogo(row.team) || row.logoUrl,
    }));
  }
  return next;
}

export function writeCachedStandings(record: Record<string, KtffStandingRow[]>): void {
  const slimRecord: Record<string, KtffStandingRow[]> = {};
  for (const [slug, rows] of Object.entries(record)) {
    slimRecord[slug] = rows.map((row) => ({
      ...row,
      logoUrl: findKtffTeamLogo(row.team) ? undefined : row.logoUrl,
    }));
  }
  writeSwrRecordCache(SWR_CACHE_KEYS.standings, slimRecord);
}

export function readCachedTopScorers(): Record<string, KtffTopScorerRow[]> | null {
  const cached = readSwrRecordCache<KtffTopScorerRow>(SWR_CACHE_KEYS.topScorers);
  if (!cached) return null;
  const next: Record<string, KtffTopScorerRow[]> = {};
  for (const [slug, rows] of Object.entries(cached)) {
    if (!Array.isArray(rows)) continue;
    next[slug] = rows.map((row) => ({
      ...row,
      teamLogo: findKtffTeamLogo(row.teamName) || row.teamLogo,
    }));
  }
  return next;
}

export function writeCachedTopScorers(record: Record<string, KtffTopScorerRow[]>): void {
  const slimRecord: Record<string, KtffTopScorerRow[]> = {};
  for (const [slug, rows] of Object.entries(record)) {
    slimRecord[slug] = rows.map((row) => ({
      ...row,
      teamLogo: findKtffTeamLogo(row.teamName) ? undefined : row.teamLogo,
    }));
  }
  writeSwrRecordCache(SWR_CACHE_KEYS.topScorers, slimRecord);
}

export function readCachedAlbumsWithMeta(): TimestampedCacheEntry<Album[]> | null {
  const entry = readSwrCacheWithMeta<Album>(SWR_CACHE_KEYS.albums);
  if (!entry) return null;
  return {
    updatedAt: entry.updatedAt,
    data: entry.data.map((a) => ({
      ...a,
      homeLogo: (a.homeTeam ? findKtffTeamLogo(a.homeTeam) : undefined) || a.homeLogo,
      awayLogo: (a.awayTeam ? findKtffTeamLogo(a.awayTeam) : undefined) || a.awayLogo,
    })),
  };
}

export function readCachedAlbums(): Album[] | null {
  return readCachedAlbumsWithMeta()?.data ?? null;
}

export function writeCachedAlbums(items: Album[]): void {
  const slim = items.map((a) => ({
    ...a,
    homeLogo: a.homeTeam && findKtffTeamLogo(a.homeTeam) ? undefined : a.homeLogo,
    awayLogo: a.awayTeam && findKtffTeamLogo(a.awayTeam) ? undefined : a.awayLogo,
  }));
  writeSwrCache(SWR_CACHE_KEYS.albums, slim, slim.slice(0, 60));
}

export function readCachedNews(): NewsArticle[] | null {
  return readSwrCache<NewsArticle>(SWR_CACHE_KEYS.news);
}

export function writeCachedNews(items: NewsArticle[]): void {
  writeSwrCache(SWR_CACHE_KEYS.news, items, items.slice(0, 40));
}

export function readCachedAdSlots(): AdSlot[] | null {
  return readSwrCache<AdSlot>(SWR_CACHE_KEYS.adSlots);
}

export function writeCachedAdSlots(items: AdSlot[]): void {
  writeSwrCache(SWR_CACHE_KEYS.adSlots, items);
}

export function readCachedSummaryStats(): TimestampedCacheEntry<SummaryCacheStats> | null {
  const key = SWR_CACHE_KEYS.summaryStats;
  if (memorySwrCache.has(key)) {
    const cached = memorySwrCache.get(key);
    if (cached && cached.data && typeof cached.data === 'object') {
      return cached as TimestampedCacheEntry<SummaryCacheStats>;
    }
  }
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as TimestampedCacheEntry<SummaryCacheStats>;
    if (!parsed || typeof parsed !== 'object' || !parsed.data) return null;
    if (parsed.updatedAt > 0 && Date.now() - parsed.updatedAt > MAX_CACHE_AGE_MS) {
      return null;
    }
    const entry: TimestampedCacheEntry<SummaryCacheStats> = {
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
      data: {
        albumCount: Number(parsed.data.albumCount) || 0,
        photoCount: Number(parsed.data.photoCount) || 0,
        newsCount: Number(parsed.data.newsCount) || 0,
        liveMatchesCount: Number(parsed.data.liveMatchesCount) || 0,
      },
    };
    memorySwrCache.set(key, entry);
    return entry;
  } catch {
    return null;
  }
}

export function writeCachedSummaryStats(partial: Partial<SummaryCacheStats>): void {
  const prev = readCachedSummaryStats()?.data;
  const next: SummaryCacheStats = {
    albumCount: partial.albumCount ?? prev?.albumCount ?? 0,
    photoCount: partial.photoCount ?? prev?.photoCount ?? 0,
    newsCount: partial.newsCount ?? prev?.newsCount ?? 0,
    liveMatchesCount: partial.liveMatchesCount ?? prev?.liveMatchesCount ?? 0,
  };
  const updatedAt = Date.now();
  const entry: TimestampedCacheEntry<SummaryCacheStats> = { updatedAt, data: next };
  memorySwrCache.set(SWR_CACHE_KEYS.summaryStats, entry);
  writeLocalStorageSafe(SWR_CACHE_KEYS.summaryStats, JSON.stringify(entry));
}
