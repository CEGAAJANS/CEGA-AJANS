import type { Album, KtffMatchItem, NewsArticle } from '../types';

export const SWR_CACHE_KEYS = {
  matches: 'cegaajans_swr_matches_v1',
  albums: 'cegaajans_swr_albums_v1',
  news: 'cegaajans_swr_news_v1',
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

export function readCachedMatches(): KtffMatchItem[] | null {
  return readSwrCache<KtffMatchItem>(SWR_CACHE_KEYS.matches);
}

export function writeCachedMatches(items: KtffMatchItem[]): void {
  writeSwrCache(SWR_CACHE_KEYS.matches, items);
}

export function readCachedAlbums(): Album[] | null {
  return readSwrCache<Album>(SWR_CACHE_KEYS.albums);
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
