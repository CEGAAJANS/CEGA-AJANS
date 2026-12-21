import type { KtffMatchItem } from '../types';
import { getCyprusDateKey, getMatchSortTimestamp, isUnknownMatchTime } from '../data/supabaseMatches';
import { resolveMatchVenueInfo } from './ktffVenues';

export interface CyprusRegionCoords {
  key: 'lefkosa' | 'magusa' | 'girne' | 'guzelyurt' | 'iskele' | 'lefke';
  name: string;
  lat: number;
  lon: number;
}

export interface MatchWeatherSummary {
  temperatureC: number;
  windKmh: number;
  precipitationPct: number;
  regionName: string;
}

interface DayHourlyWeatherEntry {
  cachedAt: number;
  hours: Record<
    string,
    {
      temp: number;
      wind: number;
      precip: number;
    }
  >;
}

const CACHE_PREFIX = 'cega_match_weather_v1';
const CACHE_TTL_MS = 3 * 60 * 60 * 1000; // 3 hours
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const CYPRUS_REGIONS: Record<CyprusRegionCoords['key'], CyprusRegionCoords> = {
  lefkosa: { key: 'lefkosa', name: 'Lefkoşa', lat: 35.1856, lon: 33.3823 },
  magusa: { key: 'magusa', name: 'Mağusa', lat: 35.125, lon: 33.9417 },
  girne: { key: 'girne', name: 'Girne', lat: 35.3364, lon: 33.3192 },
  guzelyurt: { key: 'guzelyurt', name: 'Güzelyurt', lat: 35.1987, lon: 32.9934 },
  iskele: { key: 'iskele', name: 'İskele', lat: 35.2875, lon: 33.8917 },
  lefke: { key: 'lefke', name: 'Lefke', lat: 35.1119, lon: 32.8497 },
};

const REGION_KEYWORDS: Array<{ key: CyprusRegionCoords['key']; keywords: string[] }> = [
  {
    key: 'lefke',
    keywords: [
      'lefke',
      'gemikonagi',
      'gaziveren',
      'denizli',
      'camlikoy',
      'yedidalga',
      'baglikoy',
      'cengizkoy',
      'bademlikoy',
      'doganci',
    ],
  },
  {
    key: 'guzelyurt',
    keywords: [
      'guzelyurt',
      'baf ulku',
      'binatli',
      'bostanci',
      'kalkanli',
      'akcay',
      'zumrutkoy',
      'gayretkoy',
      'yayla',
      'serhatkoy',
      'mevlevi',
      'yalova',
    ],
  },
  {
    key: 'iskele',
    keywords: [
      'iskele',
      'mehmetcik',
      'yeni erenkoy',
      'erenkoy',
      'dipkarpaz',
      'karpaz',
      'tatlisu',
      'buyukkonuk',
      'kalecik',
      'kaplica',
      'karadeniz 61',
      'bogazici',
      'boğaziçi',
      'ziyamet',
      'yesilkoy',
      'ergazi',
      'tuzluca',
      'ardahan',
      'kumyali',
    ],
  },
  {
    key: 'magusa',
    keywords: [
      'magusa',
      'gazimagusa',
      'famagusta',
      'dumlupinar',
      'tuzla',
      'tuzlaspor',
      'maras',
      'canakkale',
      'sakarya',
      'dortyol',
      'vadili',
      'akdogan',
      'incirli',
      'yenibogazici',
      'mutluyaka',
      'guvercinlik',
      'korkuteli',
      'akova',
      'yildirim',
      'mormenekse',
      'alaniçi',
      'alanici',
      'pile',
      'beyarmudu',
      'cayonu',
      'pasakoy',
      'serdarli',
      'gonendere',
      'aslankoy',
      'larnaka',
    ],
  },
  {
    key: 'girne',
    keywords: [
      'girne',
      'kyrenia',
      'alsancak',
      'lapta',
      'karaoglanoglu',
      'ozankoy',
      'catalkoy',
      'esentepe',
      'turk ocagi',
      'dogan turk',
      'duzkaya',
      'dikmen',
      'taskent',
      'karaman',
      'agirdag',
      'tepebasi',
      'karsiyaka',
      'sadrazamkoy',
      'camlibel',
      'zeytinlik',
      'karakum',
      'bellapais',
      'beylerbeyi',
      'dogankoy',
      'akdeniz',
      'kormakiti',
      'gecitkoy',
      'kayalar',
      'ozhan',
    ],
  },
  {
    key: 'lefkosa',
    keywords: [
      'lefkosa',
      'nicosia',
      'cetinkaya',
      'kucuk kaymakli',
      'kaymakli',
      'genclik gucu',
      'yenicami',
      'gonyeli',
      'hamitkoy',
      'ortakoy',
      'degirmenlik',
      'alaykoy',
      'meric',
      'yilmazkoy',
      'kermiya',
      'metehan',
      'haspolat',
      'demirhan',
      'cihangir',
      'mesarya',
      'akincilar',
      'dilekkaya',
      'balikesir',
      'minarelikoy',
      'pinarbasi',
      'gokhan',
    ],
  },
];

function foldTrAscii(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/İ/g, 'I')
    .replace(/I/g, 'i')
    .replace(/ı/g, 'i')
    .replace(/Ğ/g, 'g')
    .replace(/ğ/g, 'g')
    .replace(/Ü/g, 'u')
    .replace(/ü/g, 'u')
    .replace(/Ş/g, 's')
    .replace(/ş/g, 's')
    .replace(/Ö/g, 'o')
    .replace(/ö/g, 'o')
    .replace(/Ç/g, 'c')
    .replace(/ç/g, 'c')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolveCyprusRegionCoords(
  stadium?: string,
  city?: string,
  homeTeam?: string
): CyprusRegionCoords {
  // Check explicit venue/city first, then home club name
  const candidates = [foldTrAscii(city), foldTrAscii(stadium), foldTrAscii(homeTeam)].filter(Boolean);
  for (const text of candidates) {
    for (const entry of REGION_KEYWORDS) {
      if (entry.keywords.some((kw) => text.includes(kw))) {
        return CYPRUS_REGIONS[entry.key];
      }
    }
  }
  return CYPRUS_REGIONS.lefkosa;
}

function getCyprusDateTimeParts(ts: number): { dateKey: string; hour: number; minute: number } {
  const dateKey = getCyprusDateKey(new Date(ts));
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Europe/Nicosia',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).formatToParts(new Date(ts));
    const hhRaw = Number.parseInt(parts.find((p) => p.type === 'hour')?.value || '14', 10);
    const mmRaw = Number.parseInt(parts.find((p) => p.type === 'minute')?.value || '0', 10);
    return {
      dateKey,
      hour: Number.isFinite(hhRaw) ? hhRaw % 24 : 14,
      minute: Number.isFinite(mmRaw) ? mmRaw : 0,
    };
  } catch {
    const d = new Date(ts);
    return { dateKey, hour: d.getHours(), minute: d.getMinutes() };
  }
}

function buildDayCacheKey(coords: CyprusRegionCoords, dateKey: string): string {
  return `${CACHE_PREFIX}:${coords.lat.toFixed(4)}_${coords.lon.toFixed(4)}:${dateKey}`;
}

function readCachedDayWeather(
  coords: CyprusRegionCoords,
  dateKey: string,
  nowMs = Date.now()
): DayHourlyWeatherEntry | null {
  if (typeof window === 'undefined' || !window.localStorage) return null;
  try {
    const raw = window.localStorage.getItem(buildDayCacheKey(coords, dateKey));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as DayHourlyWeatherEntry;
    if (
      !parsed ||
      typeof parsed.cachedAt !== 'number' ||
      nowMs - parsed.cachedAt > CACHE_TTL_MS ||
      !parsed.hours
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeCachedDaysFromForecast(
  coords: CyprusRegionCoords,
  hourlyTimes: string[],
  temps: number[],
  precipProbs: number[],
  windSpeeds: number[],
  nowMs = Date.now()
): Map<string, DayHourlyWeatherEntry> {
  const byDay = new Map<string, DayHourlyWeatherEntry>();
  for (let i = 0; i < hourlyTimes.length; i++) {
    const iso = hourlyTimes[i];
    if (typeof iso !== 'string' || iso.length < 13) continue;
    const dateKey = iso.slice(0, 10);
    const hourKey = iso.slice(11, 13);
    const temp = Number(temps[i]);
    const precip = Number(precipProbs[i]);
    const wind = Number(windSpeeds[i]);
    if (!Number.isFinite(temp) || !Number.isFinite(wind)) continue;

    let entry = byDay.get(dateKey);
    if (!entry) {
      entry = { cachedAt: nowMs, hours: {} };
      byDay.set(dateKey, entry);
    }
    entry.hours[hourKey] = {
      temp,
      wind,
      precip: Number.isFinite(precip) ? precip : 0,
    };
  }

  if (typeof window !== 'undefined' && window.localStorage) {
    for (const [dateKey, entry] of byDay.entries()) {
      try {
        window.localStorage.setItem(buildDayCacheKey(coords, dateKey), JSON.stringify(entry));
      } catch {
        // Ignore storage quota issues
      }
    }
  }

  return byDay;
}

const inFlightByCoord = new Map<string, Promise<Map<string, DayHourlyWeatherEntry> | null>>();

async function fetchRegionForecastDays(
  coords: CyprusRegionCoords
): Promise<Map<string, DayHourlyWeatherEntry> | null> {
  const coordKey = `${coords.lat.toFixed(4)}_${coords.lon.toFixed(4)}`;
  const existing = inFlightByCoord.get(coordKey);
  if (existing) return existing;

  const task = (async () => {
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${coords.lat}&longitude=${coords.lon}&hourly=temperature_2m,precipitation_probability,wind_speed_10m&timezone=Europe%2FNicosia`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = (await res.json()) as {
        hourly?: {
          time?: string[];
          temperature_2m?: number[];
          precipitation_probability?: number[];
          wind_speed_10m?: number[];
        };
      };
      const times = json?.hourly?.time;
      const temps = json?.hourly?.temperature_2m;
      const precips = json?.hourly?.precipitation_probability;
      const winds = json?.hourly?.wind_speed_10m;
      if (!Array.isArray(times) || !Array.isArray(temps) || !Array.isArray(winds)) {
        return null;
      }
      return writeCachedDaysFromForecast(coords, times, temps, precips || [], winds);
    } catch {
      return null;
    } finally {
      inFlightByCoord.delete(coordKey);
    }
  })();

  inFlightByCoord.set(coordKey, task);
  return task;
}

export function getMatchWeatherTarget(
  match: KtffMatchItem,
  nowMs = Date.now()
): { coords: CyprusRegionCoords; dateKey: string; closestHourKey: string } | null {
  if (match.isPlayed || match.isLive || match.isHalfTime) return null;
  if (!match.kickoffIso && isUnknownMatchTime(match.time)) return null;

  const kickoffTs = getMatchSortTimestamp(match);
  if (!kickoffTs || !Number.isFinite(kickoffTs)) return null;

  // Only upcoming matches within the next 7 days (allow slight overlap if starting right now)
  if (kickoffTs < nowMs - 60 * 60 * 1000 || kickoffTs > nowMs + SEVEN_DAYS_MS) {
    return null;
  }

  const resolvedVenue = resolveMatchVenueInfo(match);
  const coords = resolveCyprusRegionCoords(
    resolvedVenue?.stadium || match.stadium,
    resolvedVenue?.city || match.city,
    match.homeTeam
  );
  const { dateKey, hour, minute } = getCyprusDateTimeParts(kickoffTs);
  // Nearest hour (round up if minute >= 30, clamp to 23)
  const nearestHour = Math.min(23, minute >= 30 ? hour + 1 : hour);
  const closestHourKey = String(nearestHour).padStart(2, '0');
  return { coords, dateKey, closestHourKey };
}

export function extractWeatherSummaryFromDay(
  dayEntry: DayHourlyWeatherEntry | null | undefined,
  hourKey: string,
  regionName: string
): MatchWeatherSummary | null {
  if (!dayEntry?.hours) return null;
  const direct = dayEntry.hours[hourKey];
  if (direct) {
    return {
      temperatureC: Math.round(direct.temp),
      windKmh: Math.round(direct.wind),
      precipitationPct: Math.round(direct.precip),
      regionName,
    };
  }
  // Find nearest hour available in that day
  const targetNum = Number.parseInt(hourKey, 10);
  let bestKey = '';
  let bestDiff = 999;
  for (const key of Object.keys(dayEntry.hours)) {
    const diff = Math.abs(Number.parseInt(key, 10) - targetNum);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestKey = key;
    }
  }
  if (!bestKey) return null;
  const fallback = dayEntry.hours[bestKey];
  return {
    temperatureC: Math.round(fallback.temp),
    windKmh: Math.round(fallback.wind),
    precipitationPct: Math.round(fallback.precip),
    regionName,
  };
}

export async function loadUpcomingMatchesWeather(
  matches: KtffMatchItem[],
  nowMs = Date.now()
): Promise<Record<string, MatchWeatherSummary>> {
  const result: Record<string, MatchWeatherSummary> = {};
  const missingByCoord = new Map<
    string,
    {
      coords: CyprusRegionCoords;
      items: Array<{ matchId: string; dateKey: string; hourKey: string }>;
    }
  >();

  for (const m of matches) {
    const target = getMatchWeatherTarget(m, nowMs);
    if (!target) continue;

    const cached = readCachedDayWeather(target.coords, target.dateKey, nowMs);
    if (cached) {
      const summary = extractWeatherSummaryFromDay(
        cached,
        target.closestHourKey,
        target.coords.name
      );
      if (summary) {
        result[m.id] = summary;
      }
      continue;
    }

    const coordKey = `${target.coords.lat.toFixed(4)}_${target.coords.lon.toFixed(4)}`;
    let bucket = missingByCoord.get(coordKey);
    if (!bucket) {
      bucket = { coords: target.coords, items: [] };
      missingByCoord.set(coordKey, bucket);
    }
    bucket.items.push({
      matchId: m.id,
      dateKey: target.dateKey,
      hourKey: target.closestHourKey,
    });
  }

  if (missingByCoord.size === 0) return result;

  await Promise.all(
    Array.from(missingByCoord.values()).map(async ({ coords, items }) => {
      const fetchedDays = await fetchRegionForecastDays(coords);
      if (!fetchedDays) return;
      for (const item of items) {
        const dayEntry = fetchedDays.get(item.dateKey);
        const summary = extractWeatherSummaryFromDay(dayEntry, item.hourKey, coords.name);
        if (summary) {
          result[item.matchId] = summary;
        }
      }
    })
  );

  return result;
}
