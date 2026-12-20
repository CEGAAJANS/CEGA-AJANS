import type { MatchReminder } from '../types';
import { findKtffTeamLogo } from '../data/ktffStaticData';
import { getCyprusOffsetStringForLocal } from '../data/supabaseMatches';

const LEGACY_STORAGE_KEY = 'cegaajans_match_reminders';
const STORAGE_KEY = 'cegaajans_match_reminders_v2';

function normalizeLeagueText(raw?: string): string {
  return (raw || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Option B: Temporarily disable reminders / live score push alerts for the 6 leagues
 * where KTFF does not consistently report live events/scores:
 * - AKSA A2 Süper Lig
 * - AKSA A2 1. Lig
 * - BTM 1. Lig Kırmızı Grup
 * - BTM 1. Lig Beyaz Grup
 * - Digiturk Kıbrıs U17 Elit Lig
 * - Digiturk Kıbrıs U17 Bölgesel Lig (all regional groups)
 */
export function isReminderDisabledLeague(leagueSlug?: string, leagueName?: string): boolean {
  const slug = normalizeLeagueText(leagueSlug);
  const name = normalizeLeagueText(leagueName);

  if (
    slug === 'aksa-a2-super-lig-165' ||
    slug === 'aksa-a2-1lig-166' ||
    slug === 'digiturk-kibris-btm-1lig-kirmizi-grup' ||
    slug === 'digiturk-kibris-btm-1lig-beyaz-grup' ||
    slug === 'u17-elit-lig-245' ||
    slug.startsWith('u17-bolgesel-lig') ||
    slug.includes('u17-bolgesel') ||
    slug.includes('u17-elit') ||
    slug.includes('a2-super') ||
    slug.includes('a2-1lig') ||
    slug.includes('-a2-') ||
    slug.startsWith('a2-') ||
    slug.includes('btm-1lig-kirmizi') ||
    slug.includes('btm-1lig-beyaz')
  ) {
    return true;
  }

  if (
    name.startsWith('a2 ') ||
    name.includes(' a2 ') ||
    name.includes('a2 super') ||
    name.includes('a2 1.') ||
    name.includes('a2 1 ') ||
    name.includes('btm 1. lig kirmizi') ||
    name.includes('btm 1.lig kirmizi') ||
    name.includes('btm 1. lig beyaz') ||
    name.includes('btm 1.lig beyaz') ||
    name.includes('u17 elit') ||
    name.includes('u17 bolgesel')
  ) {
    return true;
  }

  return false;
}

export function pruneStaleMatchReminders(
  reminders: MatchReminder[],
  now = Date.now(),
  keepLiveIds?: Set<string>
): MatchReminder[] {
  return reminders.filter((r) => {
    if (!r || !r.matchId || r.finishedNotified) return false;
    if (isReminderDisabledLeague(r.leagueSlug, r.leagueName)) return false;
    if (keepLiveIds?.has(r.matchId)) return true;
    const kickoffAt = r.kickoffAt || parseTurkishMatchDateTime(r.dateLabel, r.time);
    if (typeof kickoffAt === 'number' && now > kickoffAt + 240 * 60_000) {
      return false;
    }
    return true;
  });
}


const TR_MONTHS: Record<string, number> = {
  ocak: 1,
  şubat: 2,
  subat: 2,
  mart: 3,
  nisan: 4,
  mayıs: 5,
  mayis: 5,
  haziran: 6,
  temmuz: 7,
  ağustos: 8,
  agustos: 8,
  eylül: 9,
  eylul: 9,
  ekim: 10,
  kasım: 11,
  kasim: 11,
  aralık: 12,
  aralik: 12,
};

export function parseTurkishMatchDateTime(
  dateLabel?: string,
  time?: string
): number | undefined {
  const combined = `${dateLabel || ''} ${time || ''}`.trim();
  if (!combined) return undefined;

  const dateMatch = combined.match(/(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(20\d{2})/);
  const timeMatch = (time || combined).match(/(\d{1,2})[:.](\d{2})/);

  if (!dateMatch) return undefined;

  const day = Number.parseInt(dateMatch[1], 10);
  const monthKey = dateMatch[2].toLocaleLowerCase('tr-TR');
  const year = Number.parseInt(dateMatch[3], 10);
  const month = TR_MONTHS[monthKey];

  if (!month || !Number.isFinite(day) || !Number.isFinite(year)) {
    return undefined;
  }

  const parsedHour = timeMatch ? Number.parseInt(timeMatch[1], 10) : 14;
  const parsedMinute = timeMatch ? Number.parseInt(timeMatch[2], 10) : 0;
  const isUnscheduledMidnight = parsedHour === 0 && parsedMinute === 0;
  const hour = isUnscheduledMidnight ? 14 : parsedHour;
  const minute = isUnscheduledMidnight ? 0 : parsedMinute;

  // KKTC resmi saat dilimi: Ekim son Pazar – Mart son Pazar UTC+2, yaz saati UTC+3
  const tzOffset = getCyprusOffsetStringForLocal(year, month, day, hour);
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(
    hour
  ).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00${tzOffset}`;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : undefined;
}

export function isMatchWithinMinutesOfStarting(
  match: {
    dateLabel?: string;
    time?: string;
    isLive?: boolean;
    isPlayed?: boolean;
  },
  minutes = 30,
  now = Date.now()
): boolean {
  if (match.isPlayed || match.isLive) return false;
  const kickoffAt = parseTurkishMatchDateTime(match.dateLabel, match.time);
  if (typeof kickoffAt !== 'number') return false;
  const diffMs = kickoffAt - now;
  return diffMs > 0 && diffMs <= minutes * 60_000;
}

export function isReminderWithinMinutesOfStarting(
  reminder: MatchReminder,
  minutes = 30,
  now = Date.now()
): boolean {
  if (reminder.kickoffNotified || reminder.finishedNotified) return false;
  const kickoffAt =
    reminder.kickoffAt || parseTurkishMatchDateTime(reminder.dateLabel, reminder.time);
  if (typeof kickoffAt !== 'number') return false;
  const diffMs = kickoffAt - now;
  return diffMs > 0 && diffMs <= minutes * 60_000;
}

const REMINDER_30MIN_MIGRATION_KEY = 'cegaajans_reminders_30min_v1';

export function loadMatchReminders(): MatchReminder[] {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    let list = pruneStaleMatchReminders(parsed as MatchReminder[]);
    if (!localStorage.getItem(REMINDER_30MIN_MIGRATION_KEY)) {
      let migrated = false;
      list = list.map((r) => {
        if (r.notifyBeforeMinutes === 15 && !r.notified && !r.kickoffNotified && !r.finishedNotified) {
          migrated = true;
          return { ...r, notifyBeforeMinutes: 30 };
        }
        return r;
      });
      if (migrated) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      }
      localStorage.setItem(REMINDER_30MIN_MIGRATION_KEY, '1');
    }
    return list;
  } catch {
    return [];
  }
}

export function saveMatchReminders(
  reminders: MatchReminder[],
  keepLiveIds?: Set<string>
): void {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify(pruneStaleMatchReminders(reminders, Date.now(), keepLiveIds))
    );
  } catch {
    // Ignore storage errors
  }
}

export type MatchAlertSoundKind =
  | 'reminder'
  | 'kickoff'
  | 'goal'
  | 'halftime'
  | 'secondhalf'
  | 'extratime'
  | 'extratimeht'
  | 'extratime2h'
  | 'penalties'
  | 'fulltime'
  | 'test';

export type MatchSoundPackId =
  | 'premier-goal'
  | 'mackolik-classic'
  | 'referee-classic'
  | 'muted';

export interface MatchSoundPackOption {
  id: MatchSoundPackId;
  badgeTr?: string;
  badgeEn?: string;
  nameTr: string;
  nameEn: string;
  descTr?: string;
  descEn?: string;
}

export const MATCH_SOUND_PACKS: MatchSoundPackOption[] = [
  {
    id: 'premier-goal',
    nameTr: 'CEGAAJANS BİLDİRİM PAKETİ 1',
    nameEn: 'CEGAAJANS NOTIFICATION PACK 1',
  },
  {
    id: 'mackolik-classic',
    nameTr: 'CEGAAJANS BİLDİRİM PAKETİ 2',
    nameEn: 'CEGAAJANS NOTIFICATION PACK 2',
  },
  {
    id: 'referee-classic',
    nameTr: 'CEGAAJANS BİLDİRİM PAKETİ 3',
    nameEn: 'CEGAAJANS NOTIFICATION PACK 3',
  },
  {
    id: 'muted',
    nameTr: 'Sessiz (Sadece Titreşim)',
    nameEn: 'Silent (Vibrate Only)',
    descTr: 'Ses çalmaz, yalnızca görsel kart ve titreşim verir',
    descEn: 'No audio; visual alert cards and vibration only',
  },
];

const SOUND_PACK_STORAGE_KEY = 'cegaajans_match_sound_pack_v1';

export function loadMatchSoundPack(): MatchSoundPackId {
  if (typeof window === 'undefined') return 'premier-goal';
  try {
    const saved = localStorage.getItem(SOUND_PACK_STORAGE_KEY);
    if (
      saved === 'premier-goal' ||
      saved === 'mackolik-classic' ||
      saved === 'referee-classic' ||
      saved === 'muted'
    ) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'premier-goal';
}

export function saveMatchSoundPack(pack: MatchSoundPackId): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SOUND_PACK_STORAGE_KEY, pack);
  } catch {
    // Ignore storage errors
  }
}

type ActiveSoundPackId = Exclude<MatchSoundPackId, 'muted'>;
type CanonicalSoundEvent = 'kickoff' | 'goal' | 'halftime' | 'fulltime' | 'reminder';

const SOUND_ASSET_MAP: Record<ActiveSoundPackId, Record<CanonicalSoundEvent, string>> = {
  'premier-goal': {
    kickoff: '/assets/sounds/premier-kickoff.mp3',
    goal: '/assets/sounds/premier-goal.mp3',
    halftime: '/assets/sounds/premier-halftime.mp3',
    fulltime: '/assets/sounds/premier-fulltime.mp3',
    reminder: '/assets/sounds/premier-reminder.mp3',
  },
  'mackolik-classic': {
    kickoff: '/assets/sounds/mackolik-kickoff.mp3',
    goal: '/assets/sounds/mackolik-goal.mp3',
    halftime: '/assets/sounds/mackolik-halftime.mp3',
    fulltime: '/assets/sounds/mackolik-fulltime.mp3',
    reminder: '/assets/sounds/mackolik-reminder.mp3',
  },
  'referee-classic': {
    kickoff: '/assets/sounds/whistle-kickoff.mp3',
    goal: '/assets/sounds/whistle-goal.mp3',
    halftime: '/assets/sounds/whistle-halftime.mp3',
    fulltime: '/assets/sounds/whistle-fulltime.mp3',
    reminder: '/assets/sounds/whistle-reminder.mp3',
  },
};

let sharedAudioCtx: AudioContext | null = null;
const decodedAudioCache = new Map<string, AudioBuffer>();
const pendingDecodeMap = new Map<string, Promise<AudioBuffer | null>>();
let activeBufferSource: AudioBufferSourceNode | null = null;
let activeHtmlAudio: HTMLAudioElement | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function stopCurrentPlayback(): void {
  if (activeBufferSource) {
    try {
      activeBufferSource.stop();
      activeBufferSource.disconnect();
    } catch {
      // Ignore already-stopped source
    }
    activeBufferSource = null;
  }
  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.currentTime = 0;
    } catch {
      // Ignore audio element pause errors
    }
    activeHtmlAudio = null;
  }
}

async function fetchAndDecodeSound(url: string, ctx: AudioContext): Promise<AudioBuffer | null> {
  const cached = decodedAudioCache.get(url);
  if (cached) return cached;

  const existing = pendingDecodeMap.get(url);
  if (existing) return existing;

  const promise = (async (): Promise<AudioBuffer | null> => {
    try {
      const response = await fetch(url, { cache: 'no-cache' });
      if (!response.ok) return null;
      const arrayBuf = await response.arrayBuffer();
      const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
      decodedAudioCache.set(url, decoded);
      return decoded;
    } catch {
      return null;
    } finally {
      pendingDecodeMap.delete(url);
    }
  })();

  pendingDecodeMap.set(url, promise);
  return promise;
}

export function preloadMatchSoundPack(pack?: MatchSoundPackId): void {
  if (typeof window === 'undefined') return;
  const target = pack || loadMatchSoundPack();
  if (target === 'muted') return;
  const ctx = getSharedAudioContext();
  if (!ctx) return;

  const urls = Object.values(SOUND_ASSET_MAP[target]);
  urls.forEach((url) => {
    void fetchAndDecodeSound(url, ctx);
  });
}

function playHtmlAudioFallback(url: string): void {
  try {
    stopCurrentPlayback();
    const audio = new Audio(url);
    audio.volume = 1.0;
    activeHtmlAudio = audio;
    audio.onended = () => {
      if (activeHtmlAudio === audio) {
        activeHtmlAudio = null;
      }
    };
    void audio.play().catch(() => {});
  } catch {
    // Ignore playback restrictions
  }
}

export function playMatchAlertSound(
  kind: MatchAlertSoundKind = 'reminder',
  overridePack?: MatchSoundPackId
): void {
  if (typeof window === 'undefined') return;

  const pack = overridePack || loadMatchSoundPack();

  // Tactile vibration feedback per match phase on mobile devices
  try {
    if ('vibrate' in navigator) {
      const pattern =
        kind === 'goal' || kind === 'test'
          ? [100, 45, 100, 45, 210]
          : kind === 'fulltime'
            ? [90, 55, 90, 55, 240]
            : kind === 'halftime' || kind === 'extratime' || kind === 'extratimeht'
              ? [100, 65, 180]
              : kind === 'penalties'
                ? [100, 50, 160]
                : kind === 'kickoff' || kind === 'secondhalf' || kind === 'extratime2h'
                  ? [170]
                  : [90, 50, 90];
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore vibration errors
  }

  if (pack === 'muted') return;

  const eventKey: CanonicalSoundEvent =
    kind === 'test'
      ? 'goal'
      : kind === 'secondhalf' || kind === 'extratime2h' || kind === 'penalties'
        ? 'kickoff'
        : kind === 'extratime' || kind === 'extratimeht'
          ? 'halftime'
          : kind;
  const soundUrl = SOUND_ASSET_MAP[pack][eventKey];

  try {
    const ctx = getSharedAudioContext();
    if (!ctx) {
      playHtmlAudioFallback(soundUrl);
      return;
    }

    const startBuffer = (buffer: AudioBuffer) => {
      stopCurrentPlayback();
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(1.15, ctx.currentTime);
      if (typeof ctx.createDynamicsCompressor === 'function') {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.setValueAtTime(-10, ctx.currentTime);
        comp.knee.setValueAtTime(4, ctx.currentTime);
        comp.ratio.setValueAtTime(6, ctx.currentTime);
        comp.attack.setValueAtTime(0.002, ctx.currentTime);
        comp.release.setValueAtTime(0.08, ctx.currentTime);
        source.connect(gain);
        gain.connect(comp);
        comp.connect(ctx.destination);
      } else {
        source.connect(gain);
        gain.connect(ctx.destination);
      }
      source.onended = () => {
        if (activeBufferSource === source) {
          activeBufferSource = null;
        }
      };
      activeBufferSource = source;
      source.start(0);
    };

    const cached = decodedAudioCache.get(soundUrl);
    if (cached) {
      startBuffer(cached);
      return;
    }

    // Play immediately or fall back to HTMLAudioElement if Web Audio decoding fails
    void fetchAndDecodeSound(soundUrl, ctx).then((decoded) => {
      if (decoded) {
        startBuffer(decoded);
      } else {
        playHtmlAudioFallback(soundUrl);
      }
    });
  } catch {
    playHtmlAudioFallback(soundUrl);
  }
}

export async function requestBrowserNotificationPermission(): Promise<
  'granted' | 'denied' | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  if (Notification.permission === 'denied') {
    return 'denied';
  }
  try {
    const result = await Notification.requestPermission();
    return result === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

const BROWSER_PHASE_PREFIX: Record<string, string> = {
  kickoff: '🔴 CANLI · ',
  secondhalf: '🔴 CANLI · ',
  goal: '⚽ ',
  halftime: '⏱️ İY · ',
  extratime: '⏱️ UZT · ',
  extratimeht: '⏱️ UZT İY · ',
  extratime2h: '🔴 UZT · ',
  penalties: '🥅 PEN · ',
  fulltime: '⏱️ MS · ',
  reminder: '⏰ ',
  test: '🔴 CANLI · ',
};

const FIRED_ALERTS_STORAGE_KEY = 'cegaajans_fired_match_alerts_v1';
const FIRED_ALERT_TTL_MS = 36 * 60 * 60 * 1000;
const SW_SYNC_STATE_CACHE_NAME = 'cegaajans-notif-sync-v1';
const SW_SYNC_STATE_CACHE_URL = '/_cega_sync_state.json';

export function normalizeMatchAlertEventKey(eventKey: string): string {
  const trimmed = (eventKey || '').trim();
  if (!trimmed) return '';
  const goalMatch = trimmed.match(/^([^:]+):goal:(.+)$/i);
  if (goalMatch) {
    const cleanScore = goalMatch[2].replace(/\s+/g, '');
    return `${goalMatch[1]}:goal:${cleanScore}`;
  }
  return trimmed;
}

export function buildMatchAlertEventKey(
  matchId: string,
  phase: string,
  scoreText?: string
): string {
  if (phase === 'goal' && scoreText) {
    return `${matchId}:goal:${scoreText.replace(/\s+/g, '')}`;
  }
  return `${matchId}:${phase}`;
}

function normalizeSecondHalfCheckText(value?: string): string {
  return (value || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .trim();
}

/**
 * Prevents premature "2. Yarı Başladı" alerts when KTFF momentarily displays
 * generic "Canlı", "45+2'", or "1. Devre" while a match is still at Half Time.
 */
export function isPlausibleSecondHalfMatch(
  match:
    | {
        isLive?: boolean;
        isHalfTime?: boolean;
        isPlayed?: boolean;
        status?: string;
        minute?: string;
        events?: Array<{ minute?: string }>;
      }
    | undefined,
  kickoffAtMs?: number,
  nowMs: number = Date.now()
): boolean {
  if (!match || !match.isLive || match.isHalfTime || match.isPlayed) {
    return false;
  }

  const statusNorm = normalizeSecondHalfCheckText(match.status);
  const minuteNorm = normalizeSecondHalfCheckText(match.minute);
  const combined = `${statusNorm} ${minuteNorm}`.trim();

  if (
    statusNorm.includes('devre arasi') ||
    minuteNorm.includes('devre arasi') ||
    statusNorm === 'iy' ||
    minuteNorm === 'iy' ||
    statusNorm === 'ht' ||
    minuteNorm === 'ht' ||
    statusNorm === 'da' ||
    minuteNorm === 'da' ||
    combined.includes('halftime') ||
    combined.includes('half_time') ||
    combined.includes('1. devre') ||
    combined.includes('1. yari') ||
    combined.includes('ilk yari') ||
    combined.includes('1st_half') ||
    combined.includes('first_half') ||
    /\b1h\b/.test(combined)
  ) {
    return false;
  }

  const parseClockMinute = (raw?: string): number | null => {
    if (!raw) return null;
    const trimmed = raw.trim();
    const apostropheMatch = trimmed.match(/\b(\d{1,3})(?:\+\d{1,2})?\s*['’]/);
    if (apostropheMatch) {
      return Number.parseInt(apostropheMatch[1], 10);
    }
    const bareMatch = trimmed.match(/^(\d{1,3})(?:\+\d{1,2})?$/);
    if (bareMatch) {
      return Number.parseInt(bareMatch[1], 10);
    }
    return null;
  };

  const explicitMin = parseClockMinute(match.minute) ?? parseClockMinute(match.status);
  if (explicitMin !== null) {
    if (explicitMin <= 45) return false;
    if (explicitMin >= 46 && explicitMin <= 130) return true;
  }

  if (
    combined.includes('2. devre') ||
    combined.includes('2. yari') ||
    combined.includes('ikinci devre') ||
    combined.includes('ikinci yari') ||
    combined.includes('2nd_half') ||
    combined.includes('second_half') ||
    /\b2h\b/.test(combined) ||
    combined.includes('uzatma') ||
    combined.includes('extra_time') ||
    combined.includes('penalt')
  ) {
    return true;
  }

  if (Array.isArray(match.events)) {
    for (const ev of match.events) {
      const evMin = parseClockMinute(ev?.minute);
      if (evMin !== null && evMin >= 46 && evMin <= 130) {
        return true;
      }
    }
  }

  // Generic "Canlı" without explicit minute/half: require >= 59m elapsed since kickoff
  // (45m 1st half + stoppage + ~13-15m half-time break)
  const elapsedMin =
    typeof kickoffAtMs === 'number' && Number.isFinite(kickoffAtMs)
      ? (nowMs - kickoffAtMs) / 60_000
      : Number.NaN;
  return Number.isFinite(elapsedMin) && elapsedMin >= 59;
}

let firedAlertMapCache: Record<string, number> | null = null;
let firedAlertsPersistTimer: number | null = null;
let firedAlertsUnloadAttached = false;

function flushFiredAlertMap(): void {
  if (typeof window === 'undefined' || !firedAlertMapCache) return;
  if (firedAlertsPersistTimer !== null) {
    window.clearTimeout(firedAlertsPersistTimer);
    firedAlertsPersistTimer = null;
  }
  try {
    window.localStorage.setItem(FIRED_ALERTS_STORAGE_KEY, JSON.stringify(firedAlertMapCache));
  } catch {
    // Ignore storage quota errors
  }
}

function scheduleFiredAlertPersist(): void {
  if (typeof window === 'undefined') return;
  if (!firedAlertsUnloadAttached) {
    firedAlertsUnloadAttached = true;
    window.addEventListener('pagehide', flushFiredAlertMap);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        flushFiredAlertMap();
      }
    });
  }
  if (firedAlertsPersistTimer !== null) return;
  firedAlertsPersistTimer = window.setTimeout(() => {
    firedAlertsPersistTimer = null;
    flushFiredAlertMap();
  }, 80);
}

function readFiredAlertMap(): Record<string, number> {
  if (firedAlertMapCache) return firedAlertMapCache;
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(FIRED_ALERTS_STORAGE_KEY);
    if (!raw) {
      firedAlertMapCache = {};
      return firedAlertMapCache;
    }
    const parsed = JSON.parse(raw) as Record<string, number>;
    if (!parsed || typeof parsed !== 'object') {
      firedAlertMapCache = {};
      return firedAlertMapCache;
    }
    const now = Date.now();
    const cleaned: Record<string, number> = {};
    for (const [k, ts] of Object.entries(parsed)) {
      if (typeof ts === 'number' && now - ts < FIRED_ALERT_TTL_MS) {
        const canonical = normalizeMatchAlertEventKey(k);
        if (canonical) {
          cleaned[canonical] = Math.max(cleaned[canonical] || 0, ts);
        }
      }
    }
    firedAlertMapCache = cleaned;
    return firedAlertMapCache;
  } catch {
    firedAlertMapCache = {};
    return firedAlertMapCache;
  }
}

export function hasFiredMatchAlertKey(eventKey: string): boolean {
  const canonical = normalizeMatchAlertEventKey(eventKey);
  if (!canonical) return false;
  const map = readFiredAlertMap();
  const ts = map[canonical];
  return typeof ts === 'number' && Date.now() - ts < FIRED_ALERT_TTL_MS;
}

export function markMatchAlertKeysFired(eventKeys: string[]): void {
  if (!eventKeys.length || typeof window === 'undefined') return;
  const map = readFiredAlertMap();
  const now = Date.now();
  let changed = false;
  for (const key of eventKeys) {
    const canonical = normalizeMatchAlertEventKey(key);
    if (!canonical) continue;
    if (map[canonical] === undefined) changed = true;
    map[canonical] = now;
  }
  if (changed) {
    scheduleFiredAlertPersist();
  }
}

export function markMatchAlertKeyFired(eventKey: string): void {
  const canonical = normalizeMatchAlertEventKey(eventKey);
  if (!canonical || typeof window === 'undefined') return;
  const map = readFiredAlertMap();
  map[canonical] = Date.now();
  scheduleFiredAlertPersist();
}

const dualBadgeCache = new Map<string, string>();

function loadBadgeImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = window.setTimeout(() => resolve(null), 2200);
    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      resolve(null);
    };
    img.src = src;
  });
}

async function buildDualTeamBadgeDataUrl(
  homeLogo?: string,
  awayLogo?: string,
  homeTeam?: string,
  awayTeam?: string
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const resolvedHome = (homeTeam ? findKtffTeamLogo(homeTeam) : undefined) || homeLogo || '';
  const resolvedAway = (awayTeam ? findKtffTeamLogo(awayTeam) : undefined) || awayLogo || '';
  if (!resolvedHome && !resolvedAway) return null;

  const cacheKey = `${resolvedHome}|${resolvedAway}`;
  const cached = dualBadgeCache.get(cacheKey);
  if (cached) return cached;

  try {
    const [imgHome, imgAway] = await Promise.all([
      loadBadgeImage(resolvedHome),
      loadBadgeImage(resolvedAway),
    ]);
    if (!imgHome && !imgAway) return null;

    const size = 192;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // B2 crisp white rounded square card
    const radius = 36;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(radius, 0);
    ctx.lineTo(size - radius, 0);
    ctx.quadraticCurveTo(size, 0, size, radius);
    ctx.lineTo(size, size - radius);
    ctx.quadraticCurveTo(size, size, size - radius, size);
    ctx.lineTo(radius, size);
    ctx.quadraticCurveTo(0, size, 0, size - radius);
    ctx.lineTo(0, radius);
    ctx.quadraticCurveTo(0, 0, radius, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#E4E4E7';
    ctx.lineWidth = 3;
    ctx.stroke();

    const drawCrestInBox = (img: HTMLImageElement, boxX: number, boxY: number, boxW: number, boxH: number) => {
      const iw = img.naturalWidth || img.width || 1;
      const ih = img.naturalHeight || img.height || 1;
      const scale = Math.min(boxW / iw, boxH / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.drawImage(img, boxX + (boxW - dw) / 2, boxY + (boxH - dh) / 2, dw, dh);
    };

    if (imgHome && imgAway) {
      drawCrestInBox(imgHome, 14, 52, 76, 88);
      drawCrestInBox(imgAway, 102, 52, 76, 88);
    } else if (imgHome) {
      drawCrestInBox(imgHome, 36, 36, 120, 120);
    } else if (imgAway) {
      drawCrestInBox(imgAway, 36, 36, 120, 120);
    }

    const dataUrl = canvas.toDataURL('image/png');
    if (dualBadgeCache.size > 40) dualBadgeCache.clear();
    dualBadgeCache.set(cacheKey, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

export function sendBrowserMatchNotification(
  title: string,
  body: string,
  tag?: string,
  options?: {
    type?: string;
    icon?: string;
    homeLogo?: string;
    awayLogo?: string;
    homeTeam?: string;
    awayTeam?: string;
  }
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  const resolvedTag = tag || `cegaajans-match-${Date.now()}`;
  const prefix = options?.type ? BROWSER_PHASE_PREFIX[options.type] || '' : '';
  const hasEmojiPrefix = /^[🔴⚽⏱️📣🏁⏸️⏰🥅]/u.test(title.trim());
  const formattedTitle = prefix && !hasEmojiPrefix ? `${prefix}${title}` : title;
  const fallbackIcon =
    options?.icon && (options.icon.startsWith('http') || options.icon.startsWith('/'))
      ? options.icon
      : '/assets/aistudio/app-icon-192-v3.png';
  const badgeIcon = '/assets/aistudio/app-icon-192-v3.png';

  const triggerWindowNotification = (iconUrl: string) => {
    try {
      new Notification(formattedTitle, {
        body,
        icon: iconUrl,
        badge: badgeIcon,
        tag: resolvedTag,
      });
    } catch {
      // iOS Safari standalone requires ServiceWorkerRegistration.showNotification
    }
  };

  void (async () => {
    // When this device has an active Web Push subscription, the server (ktff-sync) is the
    // single authoritative sender of OS/lock-screen banners (and waits for goal scorer names).
    // Skipping local OS showNotification prevents duplicate alerts (e.g. 6' client + 7' push).
    if (options?.type !== 'test' && 'serviceWorker' in navigator) {
      try {
        const reg = await navigator.serviceWorker.ready;
        if (reg.pushManager) {
          const sub = await reg.pushManager.getSubscription();
          if (sub) return;
        }
      } catch {
        // Fallback to local notification if pushManager check fails
      }
    }

    const dualBadge = await buildDualTeamBadgeDataUrl(
      options?.homeLogo,
      options?.awayLogo,
      options?.homeTeam,
      options?.awayTeam
    );
    const finalIcon = dualBadge || fallbackIcon;

    // Use ONLY ServiceWorker showNotification when SW controls the page so we never fire duplicate OS banners
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(formattedTitle, {
            body,
            icon: finalIcon,
            badge: badgeIcon,
            tag: resolvedTag,
          })
        )
        .catch(() => {
          triggerWindowNotification(finalIcon);
        });
      return;
    }

    triggerWindowNotification(finalIcon);
  })();

  return true;
}

export function getFiredMatchAlertKeys(): string[] {
  return Object.keys(readFiredAlertMap());
}

export async function syncFiredKeysFromServiceWorkerCache(): Promise<string[]> {
  if (typeof window === 'undefined' || !('caches' in window)) return [];
  try {
    const cache = await window.caches.open(SW_SYNC_STATE_CACHE_NAME);
    const res = await cache.match(SW_SYNC_STATE_CACHE_URL);
    if (!res) return [];
    const json = (await res.json()) as { firedKeys?: unknown };
    if (!json || !Array.isArray(json.firedKeys)) return [];
    const normalized = json.firedKeys
      .filter((k): k is string => typeof k === 'string' && Boolean(k.trim()))
      .map((k) => normalizeMatchAlertEventKey(k));
    if (normalized.length > 0) {
      markMatchAlertKeysFired(normalized);
    }
    return normalized;
  } catch {
    return [];
  }
}

export interface ServiceWorkerSyncPayload {
  supabaseUrl?: string;
  supabaseAnonKey?: string;
  allMatchesEnabled: boolean;
  trackedMatches: Array<{
    matchId: string;
    homeTeam: string;
    awayTeam: string;
    homeLogo?: string;
    awayLogo?: string;
    leagueName?: string;
    kickoffAt?: number;
    notifyBeforeMinutes?: number;
    notified?: boolean;
    kickoffNotified?: boolean;
    halfTimeNotified?: boolean;
    secondHalfNotified?: boolean;
    extraTimeNotified?: boolean;
    extraTimeHtNotified?: boolean;
    extraTime2hNotified?: boolean;
    penaltiesNotified?: boolean;
    finishedNotified?: boolean;
    lastScore?: string;
  }>;
  firedKeys: string[];
}

export async function syncMatchStateToServiceWorker(
  payload: ServiceWorkerSyncPayload
): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const message = {
      type: 'SYNC_MATCH_STATE',
      payload: {
        ...payload,
        updatedAt: Date.now(),
      },
    };
    if (navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage(message);
    }
    const reg = await navigator.serviceWorker.ready;
    reg.active?.postMessage(message);

    // Best-effort Periodic Background Sync (60s minimum interval request on supported browsers)
    const regWithSync = reg as ServiceWorkerRegistration & {
      periodicSync?: {
        register: (tag: string, opts?: { minInterval?: number }) => Promise<void>;
      };
    };
    if (
      (payload.allMatchesEnabled || payload.trackedMatches.length > 0) &&
      regWithSync.periodicSync?.register
    ) {
      await regWithSync.periodicSync
        .register('ktff-match-sync', { minInterval: 60_000 })
        .catch(() => {});
    }
  } catch {
    // Non-blocking background sync registration
  }
}

