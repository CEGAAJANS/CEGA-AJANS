import type {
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
} as const;

export function readSwrCache<T>(key: string): T[] | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed as T[];
  } catch {
    return null;
  }
}

export function writeSwrCache<T>(key: string, items: T[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(items));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function readSwrRecordCache<T>(key: string): Record<string, T[]> | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, T[]>;
  } catch {
    return null;
  }
}

export function writeSwrRecordCache<T>(key: string, record: Record<string, T[]>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(record));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function readCachedMatches(): KtffMatchItem[] | null {
  const cached = readSwrCache<KtffMatchItem>(SWR_CACHE_KEYS.matches);
  if (!cached) return null;
  return cached.map((m) => ({
    ...m,
    homeLogo: findKtffTeamLogo(m.homeTeam) || m.homeLogo,
    awayLogo: findKtffTeamLogo(m.awayTeam) || m.awayLogo,
  }));
}

export function writeCachedMatches(items: KtffMatchItem[]): void {
  writeSwrCache(SWR_CACHE_KEYS.matches, items);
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
  writeSwrRecordCache(SWR_CACHE_KEYS.standings, record);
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
  writeSwrRecordCache(SWR_CACHE_KEYS.topScorers, record);
}

export function readCachedAlbums(): Album[] | null {
  const cached = readSwrCache<Album>(SWR_CACHE_KEYS.albums);
  if (!cached) return null;
  return cached.map((a) => ({
    ...a,
    homeLogo: (a.homeTeam ? findKtffTeamLogo(a.homeTeam) : undefined) || a.homeLogo,
    awayLogo: (a.awayTeam ? findKtffTeamLogo(a.awayTeam) : undefined) || a.awayLogo,
  }));
}

export function writeCachedAlbums(items: Album[]): void {
  writeSwrCache(SWR_CACHE_KEYS.albums, items);
}

export function readCachedNews(): NewsArticle[] | null {
  return readSwrCache<NewsArticle>(SWR_CACHE_KEYS.news);
}

export function writeCachedNews(items: NewsArticle[]): void {
  writeSwrCache(SWR_CACHE_KEYS.news, items);
}
