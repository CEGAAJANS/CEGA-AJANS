import { useEffect, useState } from 'react';

export interface KtffPlayerTransfer {
  season: string;
  date?: string;
  fromClub: string;
  toClub: string;
  type: string;
}

export interface KtffPlayerSeasonStat {
  season: string;
  goals: number;
  yellowCards: number;
  redCards: number;
}

export interface KtffPlayerRecord {
  id: string;
  fullName: string;
  licenseNo: string;
  currentClub: string;
  nationality?: string;
  birthDate?: string;
  birthPlace?: string;
  gender?: string;
  positions?: string;
  status?: string;
  photoUrl?: string;
  seasonStats?: KtffPlayerSeasonStat[];
  transfers: KtffPlayerTransfer[];
  ktffUrl?: string;
}

export interface PlayerCardSelection {
  playerName: string;
  clubHint?: string;
  record: KtffPlayerRecord | null;
  loading?: boolean;
}

const PLAYERS_JSON_URL = '/data/ktff-players.json';
const PLAYERS_CACHE_KEY = 'cega_ktff_players_cache_v1';
const PLAYER_LIVE_CACHE_KEY = 'cega_ktff_player_live_v1';
const PLAYER_LIVE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

let memoryPlayers: KtffPlayerRecord[] | null = null;
let loadPromise: Promise<KtffPlayerRecord[]> | null = null;
const livePlayerMemory = new Map<string, KtffPlayerRecord | null>();
const livePlayerInFlight = new Map<string, Promise<KtffPlayerRecord | null>>();

export function normalizePlayerLookupName(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizeKtffPhotoUrl(raw?: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.replace(/&amp;/gi, '&').trim();
  if (!trimmed) return undefined;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\/(www\.)?ktff\.org/i, 'https://$1ktff.org');
  }
  if (trimmed.startsWith('/')) {
    return `https://ktff.org${trimmed}`;
  }
  return `https://ktff.org/${trimmed}`;
}

export function buildPlayerPhotoCandidates(rawUrl?: string): string[] {
  const normalized = normalizeKtffPhotoUrl(rawUrl);
  if (!normalized) return [];
  try {
    const parsed = new URL(normalized);
    const host = parsed.hostname.toLowerCase();
    if (host === 'ktff.org' || host === 'www.ktff.org') {
      return [
        `/api/ktff-player-photo?url=${encodeURIComponent(normalized)}`,
        normalized,
      ];
    }
  } catch {
    // Ignore invalid URL parse
  }
  return [normalized];
}

function sanitizePlayerItem(item: unknown): KtffPlayerRecord | null {
  if (!item || typeof item !== 'object') return null;
  const obj = item as Record<string, unknown>;
  const fullName = typeof obj.fullName === 'string' ? obj.fullName.trim() : '';
  if (!fullName) return null;

  const rawTransfers = Array.isArray(obj.transfers) ? obj.transfers : [];
  const transfers: KtffPlayerTransfer[] = rawTransfers
    .filter((t): t is Record<string, unknown> => Boolean(t && typeof t === 'object'))
    .map((t) => ({
      season: typeof t.season === 'string' ? t.season.trim() : '',
      date: typeof t.date === 'string' ? t.date.trim() : undefined,
      fromClub: typeof t.fromClub === 'string' ? t.fromClub.trim() : '',
      toClub: typeof t.toClub === 'string' ? t.toClub.trim() : '',
      type: typeof t.type === 'string' ? t.type.trim() : '',
    }))
    .filter((t) => Boolean(t.season || t.fromClub || t.toClub));

  const rawStats = Array.isArray(obj.seasonStats) ? obj.seasonStats : [];
  const seasonStats: KtffPlayerSeasonStat[] = rawStats
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object'))
    .map((s) => ({
      season: typeof s.season === 'string' ? s.season.trim() : '',
      goals: Number(s.goals) || 0,
      yellowCards: Number(s.yellowCards) || 0,
      redCards: Number(s.redCards) || 0,
    }))
    .filter((s) => Boolean(s.season));

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : fullName,
    fullName,
    licenseNo: typeof obj.licenseNo === 'string' ? obj.licenseNo.trim() : '',
    currentClub: typeof obj.currentClub === 'string' ? obj.currentClub.trim() : '',
    nationality: typeof obj.nationality === 'string' ? obj.nationality.trim() : undefined,
    birthDate: typeof obj.birthDate === 'string' ? obj.birthDate.trim() : undefined,
    birthPlace: typeof obj.birthPlace === 'string' ? obj.birthPlace.trim() : undefined,
    gender: typeof obj.gender === 'string' ? obj.gender.trim() : undefined,
    positions: typeof obj.positions === 'string' ? obj.positions.trim() : undefined,
    status: typeof obj.status === 'string' ? obj.status.trim() : undefined,
    photoUrl: normalizeKtffPhotoUrl(obj.photoUrl),
    seasonStats: seasonStats.length > 0 ? seasonStats : undefined,
    transfers,
    ktffUrl: typeof obj.ktffUrl === 'string' ? obj.ktffUrl.trim() : undefined,
  };
}

function sanitizePlayersPayload(raw: unknown): KtffPlayerRecord[] {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { players?: unknown }).players)
      ? (raw as { players: unknown[] }).players
      : [];

  const out: KtffPlayerRecord[] = [];
  for (const item of list) {
    const parsed = sanitizePlayerItem(item);
    if (parsed) out.push(parsed);
  }
  return out;
}

function readCachedPlayers(): KtffPlayerRecord[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(PLAYERS_CACHE_KEY);
    if (!raw) return [];
    return sanitizePlayersPayload(JSON.parse(raw));
  } catch {
    return [];
  }
}

export async function loadKtffPlayers(): Promise<KtffPlayerRecord[]> {
  if (memoryPlayers !== null) return memoryPlayers;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const res = await fetch(PLAYERS_JSON_URL, { cache: 'no-cache' });
      if (!res.ok) {
        const cached = readCachedPlayers();
        memoryPlayers = cached;
        return cached;
      }
      const parsed = sanitizePlayersPayload(await res.json());
      memoryPlayers = parsed;
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.setItem(PLAYERS_CACHE_KEY, JSON.stringify(parsed));
        } catch {
          // Ignore quota errors
        }
      }
      return parsed;
    } catch {
      const cached = readCachedPlayers();
      memoryPlayers = cached;
      return cached;
    } finally {
      loadPromise = null;
    }
  })();

  return loadPromise;
}

export function useKtffPlayers(): KtffPlayerRecord[] {
  const [players, setPlayers] = useState<KtffPlayerRecord[]>(() =>
    memoryPlayers !== null ? memoryPlayers : readCachedPlayers()
  );

  useEffect(() => {
    let cancelled = false;
    void loadKtffPlayers().then((loaded) => {
      if (!cancelled) {
        setPlayers(loaded);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return players;
}

function buildLiveCacheKey(playerName: string, clubHint?: string): string {
  const nameKey = normalizePlayerLookupName(playerName);
  const clubKey = normalizePlayerLookupName(clubHint);
  return clubKey ? `${nameKey}::${clubKey}` : nameKey;
}

function readLivePlayerCache(cacheKey: string): KtffPlayerRecord | undefined {
  if (livePlayerMemory.has(cacheKey)) {
    const hit = livePlayerMemory.get(cacheKey);
    return hit ?? undefined;
  }
  if (typeof window === 'undefined' || !window.localStorage) return undefined;
  try {
    const raw = window.localStorage.getItem(PLAYER_LIVE_CACHE_KEY);
    if (!raw) return undefined;
    const store = JSON.parse(raw) as Record<string, { ts?: number; record?: unknown }>;
    const entry = store?.[cacheKey];
    if (!entry || !entry.ts || !entry.record || Date.now() - entry.ts > PLAYER_LIVE_TTL_MS) {
      return undefined;
    }
    const parsed = sanitizePlayerItem(entry.record);
    if (!parsed) return undefined;
    livePlayerMemory.set(cacheKey, parsed);
    return parsed;
  } catch {
    return undefined;
  }
}

function writeLivePlayerCache(cacheKey: string, record: KtffPlayerRecord): void {
  livePlayerMemory.set(cacheKey, record);
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const raw = window.localStorage.getItem(PLAYER_LIVE_CACHE_KEY);
    const store = raw
      ? (JSON.parse(raw) as Record<string, { ts?: number; record?: KtffPlayerRecord | null }>)
      : {};
    store[cacheKey] = { ts: Date.now(), record };
    const entries = Object.entries(store);
    if (entries.length > 150) {
      entries.sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0));
      const trimmed = Object.fromEntries(entries.slice(0, 120));
      window.localStorage.setItem(PLAYER_LIVE_CACHE_KEY, JSON.stringify(trimmed));
      return;
    }
    window.localStorage.setItem(PLAYER_LIVE_CACHE_KEY, JSON.stringify(store));
  } catch {
    // Ignore storage errors
  }
}

export function peekCachedKtffPlayerLive(
  playerName: string,
  clubHint?: string
): KtffPlayerRecord | undefined {
  const exactKey = buildLiveCacheKey(playerName, clubHint);
  const exactHit = readLivePlayerCache(exactKey);
  if (exactHit !== undefined) return exactHit;
  if (clubHint) {
    return readLivePlayerCache(buildLiveCacheKey(playerName));
  }
  return undefined;
}

export async function fetchKtffPlayerLive(
  playerName: string,
  clubHint?: string
): Promise<KtffPlayerRecord | null> {
  const cleanedName = playerName.trim();
  if (!cleanedName) return null;

  const cacheKey = buildLiveCacheKey(cleanedName, clubHint);
  const cached = readLivePlayerCache(cacheKey);
  if (cached && cached.photoUrl) return cached;

  const existingInFlight = livePlayerInFlight.get(cacheKey);
  if (existingInFlight) return existingInFlight;

  const reqPromise = (async () => {
    try {
      const params = new URLSearchParams({ name: cleanedName });
      if (clubHint?.trim()) params.set('club', clubHint.trim());
      const res = await fetch(`/api/ktff-player?${params.toString()}`, {
        cache: 'no-store',
      });
      if (!res.ok) return cached || null;
      const payload = (await res.json()) as { found?: boolean; player?: unknown };
      const parsed = payload?.player ? sanitizePlayerItem(payload.player) : null;
      if (parsed) {
        writeLivePlayerCache(cacheKey, parsed);
        writeLivePlayerCache(buildLiveCacheKey(cleanedName), parsed);
        return parsed;
      }
      return cached || null;
    } catch {
      return cached || null;
    } finally {
      livePlayerInFlight.delete(cacheKey);
    }
  })();

  livePlayerInFlight.set(cacheKey, reqPromise);
  return reqPromise;
}

export function findKtffPlayerRecord(
  players: KtffPlayerRecord[],
  rawName?: string
): KtffPlayerRecord | null {
  const target = normalizePlayerLookupName(rawName);
  if (!target || players.length === 0) return null;
  for (const p of players) {
    if (normalizePlayerLookupName(p.fullName) === target) {
      return p;
    }
  }
  return null;
}

export type TextPlayerSegment =
  | { type: 'text'; text: string }
  | { type: 'player'; text: string; record: KtffPlayerRecord };

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function splitTextWithMatchedPlayers(
  text: string,
  players: KtffPlayerRecord[]
): TextPlayerSegment[] {
  if (!text || players.length === 0) {
    return [{ type: 'text', text }];
  }

  // Sort longer full names first so partial matches don't shadow longer names
  const sorted = [...players]
    .filter((p) => p.fullName.trim().length >= 5)
    .sort((a, b) => b.fullName.length - a.fullName.length);

  if (sorted.length === 0) {
    return [{ type: 'text', text }];
  }

  const byLower = new Map<string, KtffPlayerRecord>();
  for (const p of sorted) {
    const key = p.fullName.toLocaleLowerCase('tr-TR');
    if (!byLower.has(key)) byLower.set(key, p);
  }

  const pattern = sorted.map((p) => escapeRegExp(p.fullName)).join('|');
  const regex = new RegExp(`(?<![\\p{L}\\p{N}])(${pattern})(?![\\p{L}\\p{N}])`, 'giu');

  const segments: TextPlayerSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    const matchedText = match[0];
    const startIdx = match.index;
    if (startIdx > lastIndex) {
      segments.push({ type: 'text', text: text.slice(lastIndex, startIdx) });
    }
    const record = byLower.get(matchedText.toLocaleLowerCase('tr-TR'));
    if (record) {
      segments.push({ type: 'player', text: matchedText, record });
    } else {
      segments.push({ type: 'text', text: matchedText });
    }
    lastIndex = startIdx + matchedText.length;
  }

  if (lastIndex < text.length) {
    segments.push({ type: 'text', text: text.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', text }];
}
