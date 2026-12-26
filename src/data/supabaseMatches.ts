import type { RealtimePostgresChangesPayload } from '@supabase/supabase-js';
import {
  supabase,
  SupabaseQuotaError,
  getSupabaseQuotaErrorMessage,
  isSupabaseQuotaCoolingDown,
  isSupabaseQuotaError,
  reportSupabaseQuotaExceeded,
  resetSupabaseQuotaCooldown,
} from '../lib/supabaseClient';
import type {
  KtffLeagueOption,
  KtffLineupPlayer,
  KtffLivePayload,
  KtffMatchDetail,
  KtffMatchItem,
  KtffMatchOfficial,
  KtffMatchTimelineEvent,
  KtffStandingRow,
  KtffTeamLineup,
  KtffTopScorerRow,
} from '../types';
import { findKtffTeamLogo, KTFF_LEAGUES } from './ktffStaticData';

type RawRow = Record<string, unknown>;

const TR_MONTHS = [
  'Ocak',
  'Şubat',
  'Mart',
  'Nisan',
  'Mayıs',
  'Haziran',
  'Temmuz',
  'Ağustos',
  'Eylül',
  'Ekim',
  'Kasım',
  'Aralık',
];

const TR_SHORT_MONTHS = [
  'Oca',
  'Şub',
  'Mar',
  'Nis',
  'May',
  'Haz',
  'Tem',
  'Ağu',
  'Eyl',
  'Eki',
  'Kas',
  'Ara',
];

const TR_WEEKDAYS = [
  'Pazar',
  'Pazartesi',
  'Salı',
  'Çarşamba',
  'Perşembe',
  'Cuma',
  'Cumartesi',
];

const TR_MONTH_LOOKUP: Record<string, number> = {
  ocak: 0,
  subat: 1,
  mart: 2,
  nisan: 3,
  mayis: 4,
  haziran: 5,
  temmuz: 6,
  agustos: 7,
  eylul: 8,
  ekim: 9,
  kasim: 10,
  aralik: 11,
};

function normalizeText(value: string): string {
  return value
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

function readString(row: RawRow, keys: string[]): string | undefined {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'string' && val.trim() !== '') {
      return val.trim();
    }
    if (typeof val === 'number' && Number.isFinite(val)) {
      return String(val);
    }
  }
  return undefined;
}

function readNumber(row: RawRow, keys: string[]): number | undefined {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '') {
      const parsed = Number(val.trim());
      if (Number.isFinite(parsed)) return parsed;
    }
  }
  return undefined;
}

function readBoolean(row: RawRow, keys: string[]): boolean | undefined {
  for (const key of keys) {
    const val = row[key];
    if (typeof val === 'boolean') return val;
    if (typeof val === 'number') return val !== 0;
    if (typeof val === 'string') {
      const lower = val.trim().toLowerCase();
      if (lower === 'true' || lower === '1' || lower === 'yes') return true;
      if (lower === 'false' || lower === '0' || lower === 'no') return false;
    }
  }
  return undefined;
}

function parseJsonValue(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  if (!trimmed || (!trimmed.startsWith('[') && !trimmed.startsWith('{'))) return value;
  try {
    return JSON.parse(trimmed);
  } catch {
    return value;
  }
}

function resolveLeagueInfo(
  rawLeagueName?: string,
  rawLeagueSlug?: string
): { leagueName: string; leagueSlug: string } {
  const bySlug = rawLeagueSlug
    ? KTFF_LEAGUES.find(
        (lg) =>
          lg.slug.toLowerCase() === rawLeagueSlug.toLowerCase() ||
          normalizeText(lg.name) === normalizeText(rawLeagueSlug)
      )
    : undefined;

  if (bySlug) {
    return {
      leagueName: rawLeagueName || bySlug.name,
      leagueSlug: bySlug.slug,
    };
  }

  // Respect explicit league_slug from Supabase (auto-discovered KTFF leagues, U17 groups, cups, future leagues)
  if (rawLeagueSlug && rawLeagueSlug.trim() !== '') {
    return {
      leagueName: rawLeagueName || rawLeagueSlug.trim(),
      leagueSlug: rawLeagueSlug.trim(),
    };
  }

  if (rawLeagueName) {
    const norm = normalizeText(rawLeagueName);

    // Exact name match first
    const exactMatch = KTFF_LEAGUES.find(
      (lg) => normalizeText(lg.name) === norm || normalizeText(lg.shortName) === norm
    );
    if (exactMatch) {
      return {
        leagueName: exactMatch.name,
        leagueSlug: exactMatch.slug,
      };
    }

    // Specific league pattern matching (most specific first so U17 Bölgesel / U17 Elit / BTM / A2 never collide)
    if (
      (norm.includes('u17') || norm.includes('u-17') || norm.includes('u 17')) &&
      (norm.includes('bolgesel') || norm.includes('regional'))
    ) {
      return {
        leagueName: 'Digiturk Kıbrıs U17 Bölgesel Lig',
        leagueSlug: 'u17-bolgesel-lig-246',
      };
    }
    if (norm.includes('bolgesel') && !norm.includes('btm')) {
      return {
        leagueName: 'Digiturk Kıbrıs U17 Bölgesel Lig',
        leagueSlug: 'u17-bolgesel-lig-246',
      };
    }
    if (norm.includes('u17') || norm.includes('u-17') || norm.includes('u 17') || norm.includes('elit')) {
      return {
        leagueName: 'Digiturk Kıbrıs U17 Elit Lig',
        leagueSlug: 'u17-elit-lig-245',
      };
    }
    if (norm.includes('btm') && (norm.includes('kirmizi') || norm.includes('red'))) {
      return {
        leagueName: 'BTM 1. Lig Kırmızı Grup',
        leagueSlug: 'digiturk-kibris-btm-1lig-kirmizi-grup',
      };
    }
    if (norm.includes('btm') && (norm.includes('beyaz') || norm.includes('white'))) {
      return {
        leagueName: 'BTM 1. Lig Beyaz Grup',
        leagueSlug: 'digiturk-kibris-btm-1lig-beyaz-grup',
      };
    }
    if (norm.includes('a2') && norm.includes('super')) {
      return {
        leagueName: 'AKSA A2 Süper Lig',
        leagueSlug: 'aksa-a2-super-lig-165',
      };
    }
    if (
      norm.includes('a2') &&
      (norm.includes('1. lig') || norm.includes('1.lig') || norm.includes('1 lig') || norm.includes('birinci'))
    ) {
      return {
        leagueName: 'AKSA A2 1. Lig',
        leagueSlug: 'aksa-a2-1lig-166',
      };
    }
    if (norm.includes('super')) {
      return {
        leagueName: 'AKSA Süper Lig',
        leagueSlug: 'aksa-super-lig-163',
      };
    }
    if (
      norm.includes('1. lig') ||
      norm.includes('1.lig') ||
      norm.includes('1 lig') ||
      norm.includes('birinci')
    ) {
      return {
        leagueName: 'AKSA 1. Lig',
        leagueSlug: 'aksa-1lig-164',
      };
    }

    const generatedSlug = norm.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ktff';
    return {
      leagueName: rawLeagueName,
      leagueSlug: rawLeagueSlug || generatedSlug,
    };
  }

  return {
    leagueName: 'AKSA Süper Lig',
    leagueSlug: rawLeagueSlug || 'aksa-super-lig-163',
  };
}

function getLastSundayOfMonthUtcDay(year: number, month1Based: number): number {
  const lastDayDate = new Date(Date.UTC(year, month1Based, 0));
  return lastDayDate.getUTCDate() - lastDayDate.getUTCDay();
}

/**
 * KKTC (Kuzey Kıbrıs / Asia/Nicosia) resmi saat farkı:
 * - Kış saati (Ekim son Pazar 01:00 UTC → Mart son Pazar 01:00 UTC): UTC+2 (Türkiye'den 1 saat geri)
 * - Yaz saati (Mart son Pazar 01:00 UTC → Ekim son Pazar 01:00 UTC): UTC+3
 */
export function getCyprusUtcOffsetHours(utcMs: number): 2 | 3 {
  const year = new Date(utcMs).getUTCFullYear();
  const dstStartUtc = Date.UTC(year, 2, getLastSundayOfMonthUtcDay(year, 3), 1, 0, 0);
  const dstEndUtc = Date.UTC(year, 9, getLastSundayOfMonthUtcDay(year, 10), 1, 0, 0);
  return utcMs >= dstStartUtc && utcMs < dstEndUtc ? 3 : 2;
}

export function getCyprusOffsetStringForLocal(
  year: number,
  month1Based: number,
  day: number,
  hour = 14
): '+02:00' | '+03:00' {
  if (month1Based < 3 || month1Based > 10) return '+02:00';
  if (month1Based > 3 && month1Based < 10) return '+03:00';
  if (month1Based === 3) {
    const lastSun = getLastSundayOfMonthUtcDay(year, 3);
    return day > lastSun || (day === lastSun && hour >= 3) ? '+03:00' : '+02:00';
  }
  const lastSun = getLastSundayOfMonthUtcDay(year, 10);
  return day < lastSun || (day === lastSun && hour < 3) ? '+03:00' : '+02:00';
}

export function buildCyprusIsoFromLocalParts(
  year: number,
  month1Based: number,
  day: number,
  hh: number,
  mm: number
): string {
  const offset = getCyprusOffsetStringForLocal(year, month1Based, day, hh);
  const localIso = `${year}-${String(month1Based).padStart(2, '0')}-${String(day).padStart(
    2,
    '0'
  )}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00${offset}`;
  const parsed = new Date(localIso);
  return Number.isNaN(parsed.getTime()) ? localIso : parsed.toISOString();
}

export function getCyprusDateKey(date: Date): string {
  const offsetHours = getCyprusUtcOffsetHours(date.getTime());
  const shifted = new Date(date.getTime() + offsetHours * 60 * 60 * 1000);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateInCyprus(date: Date): {
  dateLabel: string;
  shortDate: string;
  time: string;
} {
  const offsetHours = getCyprusUtcOffsetHours(date.getTime());
  const shifted = new Date(date.getTime() + offsetHours * 60 * 60 * 1000);
  const day = shifted.getUTCDate();
  const monthIdx = shifted.getUTCMonth();
  const year = shifted.getUTCFullYear();
  const weekday = TR_WEEKDAYS[shifted.getUTCDay()] || '';
  const hh = String(shifted.getUTCHours()).padStart(2, '0');
  const mm = String(shifted.getUTCMinutes()).padStart(2, '0');
  const monthName = TR_MONTHS[monthIdx] || '';
  const shortMonthName = TR_SHORT_MONTHS[monthIdx] || monthName.slice(0, 3);

  return {
    dateLabel: `${day} ${monthName} ${year}${weekday ? `, ${weekday}` : ''}`,
    shortDate: `${day} ${shortMonthName}`,
    time: `${hh}:${mm}`,
  };
}

function formatDateFromLocalParts(
  year: number,
  monthIdx: number,
  day: number,
  hh: number,
  mm: number
): { dateLabel: string; shortDate: string; time: string; iso: string } {
  const d = new Date(Date.UTC(year, monthIdx, day, hh, mm));
  const weekday = TR_WEEKDAYS[d.getUTCDay()] || '';
  const hhStr = String(hh).padStart(2, '0');
  const mmStr = String(mm).padStart(2, '0');
  return {
    dateLabel: `${day} ${TR_MONTHS[monthIdx] || ''} ${year}${weekday ? `, ${weekday}` : ''}`,
    shortDate: `${day} ${TR_SHORT_MONTHS[monthIdx] || ''}`,
    time: `${hhStr}:${mmStr}`,
    iso: buildCyprusIsoFromLocalParts(year, monthIdx + 1, day, hh, mm),
  };
}

function isPlainTimeString(value?: string): boolean {
  if (!value) return false;
  return /^\d{1,2}:\d{2}(:\d{2})?$/.test(value.trim());
}

export function isUnknownMatchTime(time?: string): boolean {
  if (!time) return true;
  const trimmed = time.trim();
  return !trimmed || trimmed === '--:--' || trimmed === '00:00' || trimmed === '0:00';
}

function parseDateAndTime(row: RawRow): {
  dateLabel?: string;
  shortDate?: string;
  time: string;
  kickoffIso?: string;
} {
  const explicitDateLabel = readString(row, ['date_label', 'dateLabel', 'tarih_label']);

  // Separate plain "HH:MM" time values from full ISO/date strings (like match_time: "2026-11-22T12:00:00+00:00")
  const timeFieldCandidates = [
    readString(row, ['time', 'kickoff_time', 'saat']),
    readString(row, ['match_time', 'matchTime']),
  ].filter((v): v is string => Boolean(v));

  let explicitPlainTime = timeFieldCandidates.find((v) => isPlainTimeString(v)) || '';
  const isoFromTimeField = timeFieldCandidates.find((v) => !isPlainTimeString(v));

  const rawDateCandidate =
    readString(row, [
      'kickoff_at',
      'kickoffAt',
      'start_time',
      'startTime',
      'starts_at',
      'startsAt',
      'match_datetime',
      'matchDatetime',
      'match_date',
      'matchDate',
      'date',
      'tarih',
    ]) || isoFromTimeField;

  let dateLabel = explicitDateLabel;
  let shortDate: string | undefined;
  let time = explicitPlainTime;
  let kickoffIso: string | undefined;

  if (rawDateCandidate) {
    // Handle pure ISO date "2026-11-21" + optional separate time "14:00"
    const isoDateOnlyMatch = rawDateCandidate.match(
      /^(\d{4})-(\d{2})-(\d{2})(?:\s+(\d{1,2}):(\d{2}))?$/
    );
    // Handle Turkish date "21.11.2026" or "21/11/2026" (+ optional "14:00")
    const trDateMatch = rawDateCandidate.match(
      /^(\d{1,2})[./](\d{1,2})[./](\d{4})(?:[\s,]+(\d{1,2}):(\d{2}))?$/
    );

    if (isoDateOnlyMatch) {
      const year = Number(isoDateOnlyMatch[1]);
      const monthIdx = Number(isoDateOnlyMatch[2]) - 1;
      const day = Number(isoDateOnlyMatch[3]);
      const tm = time.match(/(\d{1,2}):(\d{2})/);
      const hh = isoDateOnlyMatch[4] ? Number(isoDateOnlyMatch[4]) : tm ? Number(tm[1]) : 14;
      const mm = isoDateOnlyMatch[5] ? Number(isoDateOnlyMatch[5]) : tm ? Number(tm[2]) : 0;
      const formatted = formatDateFromLocalParts(year, monthIdx, day, hh, mm);
      if (!dateLabel) dateLabel = formatted.dateLabel;
      shortDate = formatted.shortDate;
      if (!time) time = formatted.time;
      kickoffIso = formatted.iso;
    } else if (trDateMatch) {
      const day = Number(trDateMatch[1]);
      const monthIdx = Number(trDateMatch[2]) - 1;
      const year = Number(trDateMatch[3]);
      const tm = time.match(/(\d{1,2}):(\d{2})/);
      const hh = trDateMatch[4] ? Number(trDateMatch[4]) : tm ? Number(tm[1]) : 14;
      const mm = trDateMatch[5] ? Number(trDateMatch[5]) : tm ? Number(tm[2]) : 0;
      const formatted = formatDateFromLocalParts(year, monthIdx, day, hh, mm);
      if (!dateLabel) dateLabel = formatted.dateLabel;
      shortDate = formatted.shortDate;
      if (!time) time = formatted.time;
      kickoffIso = formatted.iso;
    } else {
      // Full ISO timestamp e.g. "2026-11-22T12:00:00+00:00" -> convert to Cyprus time (Asia/Nicosia)
      const parsed = new Date(rawDateCandidate);
      if (!Number.isNaN(parsed.getTime())) {
        const formatted = formatDateInCyprus(parsed);
        if (!dateLabel) dateLabel = formatted.dateLabel;
        shortDate = formatted.shortDate;
        if (!time) time = formatted.time;
        kickoffIso = parsed.toISOString();
      } else if (!dateLabel) {
        dateLabel = rawDateCandidate;
      }
    }
  }

  // Derive shortDate (e.g. "22 Kas") from dateLabel if not yet set
  if (!shortDate && dateLabel) {
    const clean = normalizeText(dateLabel);
    const m = clean.match(/(\d{1,2})\s+([a-z]+)/);
    if (m && TR_MONTH_LOOKUP[m[2]] !== undefined) {
      shortDate = `${Number.parseInt(m[1], 10)} ${TR_SHORT_MONTHS[TR_MONTH_LOOKUP[m[2]]]}`;
    }
  }

  // Normalize "14:00:00" -> "14:00"
  const hhmmMatch = time.match(/^(\d{1,2}):(\d{2})/);
  if (hhmmMatch) {
    time = `${hhmmMatch[1].padStart(2, '0')}:${hhmmMatch[2]}`;
  } else if (time && !/^\d{2}:\d{2}$/.test(time)) {
    // Safety net: never leak a raw ISO string into time
    const parsedFallback = new Date(time);
    if (!Number.isNaN(parsedFallback.getTime())) {
      const formatted = formatDateInCyprus(parsedFallback);
      time = formatted.time;
      if (!shortDate) shortDate = formatted.shortDate;
      if (!dateLabel) dateLabel = formatted.dateLabel;
    } else {
      time = '';
    }
  }

  // KTFF uses "00:00" as placeholder when a future match's kickoff hour is not scheduled yet
  if (time === '00:00' || time === '0:00') {
    time = '';
    kickoffIso = undefined;
  }

  return {
    dateLabel,
    shortDate,
    time: time || '--:--',
    kickoffIso,
  };
}

function formatMinuteDisplay(rawMinute?: string): string | undefined {
  if (!rawMinute) return undefined;
  const trimmed = rawMinute.trim();
  if (!trimmed) return undefined;
  const norm = normalizeText(trimmed);
  if (
    norm === 'uzt iy' ||
    norm === 'uzatma iy' ||
    norm.includes('uzatma devre arasi')
  ) {
    return 'Uzatma Devre Arası';
  }
  if (
    norm === 'ht' ||
    norm === 'iy' ||
    norm === 'da' ||
    norm === 'half_time' ||
    norm === 'halftime' ||
    norm === 'half-time' ||
    norm.includes('devre arasi') ||
    norm === 'devre'
  ) {
    return 'Devre Arası';
  }
  if (/^\d+\.\s*p\b/i.test(trimmed)) {
    return trimmed;
  }
  if (/^\d+(\+\d+)?$/.test(trimmed)) {
    return `${trimmed}'`;
  }
  return trimmed;
}

function resolveMatchPhase(row: RawRow): {
  isLive: boolean;
  isPlayed: boolean;
  isHalfTime: boolean;
  minute?: string;
  statusLabel: string;
} {
  const rawStatus = readString(row, [
    'status',
    'match_status',
    'matchStatus',
    'state',
    'durum',
  ]);
  const rawPeriod = readString(row, [
    'period',
    'half',
    'phase',
    'devre',
    'half_status',
    'halfStatus',
  ]);
  const rawMinute = readString(row, [
    'minute',
    'live_minute',
    'liveMinute',
    'current_minute',
    'currentMinute',
    'match_minute',
    'matchMinute',
    'dakika',
    'dk',
  ]);

  const flagLive = readBoolean(row, ['is_live', 'isLive', 'live', 'canli']);
  const flagPlayed = readBoolean(row, [
    'is_played',
    'isPlayed',
    'is_finished',
    'isFinished',
    'finished',
    'completed',
    'bitti',
  ]);
  const flagHalfTime = readBoolean(row, [
    'is_halftime',
    'is_half_time',
    'isHalfTime',
    'halftime',
    'devre_arasi',
  ]);

  const statusNorm = normalizeText(rawStatus || '');
  const periodNorm = normalizeText(rawPeriod || '');
  const minuteNorm = normalizeText(rawMinute || '');
  const combined = `${statusNorm} ${periodNorm} ${minuteNorm}`.trim();

  const isExtraTimeHalfTime =
    statusNorm.includes('uzatma devre arasi') ||
    statusNorm === 'uzt iy' ||
    periodNorm.includes('uzatma devre arasi') ||
    periodNorm === 'uzt iy' ||
    minuteNorm.includes('uzatma devre arasi') ||
    minuteNorm === 'uzt iy';

  const isHalfTime =
    isExtraTimeHalfTime ||
    flagHalfTime === true ||
    statusNorm === 'ht' ||
    statusNorm === 'iy' ||
    statusNorm === 'i.y.' ||
    statusNorm === 'da' ||
    statusNorm === 'd.a.' ||
    statusNorm === 'devre' ||
    statusNorm === 'halftime' ||
    statusNorm === 'half_time' ||
    statusNorm === 'half-time' ||
    statusNorm === 'break' ||
    statusNorm.includes('devre arasi') ||
    periodNorm === 'ht' ||
    periodNorm === 'iy' ||
    periodNorm === 'i.y.' ||
    periodNorm === 'halftime' ||
    periodNorm === 'half_time' ||
    periodNorm.includes('devre arasi') ||
    minuteNorm === 'ht' ||
    minuteNorm === 'iy' ||
    minuteNorm === 'i.y.' ||
    minuteNorm === 'd.a.' ||
    minuteNorm === 'devre' ||
    minuteNorm.includes('devre arasi');

  const isFinishedByStatus =
    !isExtraTimeHalfTime &&
    (statusNorm === 'ft' ||
      statusNorm === 'ms' ||
      statusNorm === 'finished' ||
      statusNorm === 'completed' ||
      statusNorm === 'ended' ||
      statusNorm === 'played' ||
      statusNorm === 'full_time' ||
      statusNorm === 'fulltime' ||
      statusNorm === 'full-time' ||
      statusNorm === 'aet' ||
      statusNorm === 'pen' ||
      statusNorm === 'bitti' ||
      statusNorm === 'tamamlandi' ||
      statusNorm === 'oynandi' ||
      statusNorm.includes('sona erdi') ||
      statusNorm.includes('mac bitti') ||
      statusNorm.includes('mac sonucu') ||
      statusNorm.includes('uzatma sonucu') ||
      statusNorm.includes('penaltilarla') ||
      (!statusNorm.startsWith('canli') && statusNorm.includes('pen.')) ||
      periodNorm === 'ft' ||
      periodNorm === 'ms' ||
      periodNorm === 'finished');

  const isLiveByStatus =
    isHalfTime ||
    (!isFinishedByStatus &&
      (statusNorm === 'live' ||
        statusNorm === 'in_play' ||
        statusNorm === 'inplay' ||
        statusNorm === 'in_progress' ||
        statusNorm === 'playing' ||
        statusNorm === 'started' ||
        statusNorm === 'active' ||
        statusNorm === 'canli' ||
        statusNorm === 'oynaniyor' ||
        statusNorm === '1h' ||
        statusNorm === '2h' ||
        statusNorm === '1st_half' ||
        statusNorm === '2nd_half' ||
        statusNorm === 'first_half' ||
        statusNorm === 'second_half' ||
        statusNorm === 'extra_time' ||
        statusNorm === 'et' ||
        statusNorm === 'penalties' ||
        statusNorm.includes('1. devre') ||
        statusNorm.includes('2. devre') ||
        statusNorm.includes('1. yari') ||
        statusNorm.includes('2. yari') ||
        statusNorm.includes('uzatma') ||
        statusNorm.includes('penalt') ||
        periodNorm === '1h' ||
        periodNorm === '2h' ||
        periodNorm === 'first_half' ||
        periodNorm === 'second_half' ||
        periodNorm.includes('1. devre') ||
        periodNorm.includes('2. devre') ||
        periodNorm.includes('uzatma') ||
        periodNorm.includes('penalt')));

  const isScheduledByStatus =
    statusNorm === 'programda' ||
    statusNorm === 'scheduled' ||
    statusNorm === 'upcoming' ||
    statusNorm === 'not_started' ||
    statusNorm === 'notstarted' ||
    statusNorm === 'ns' ||
    statusNorm === 'pending' ||
    statusNorm === 'fixture' ||
    statusNorm === 'tbd' ||
    statusNorm === 'baslamadi' ||
    statusNorm === 'bekliyor' ||
    statusNorm === 'postponed' ||
    statusNorm === 'ertelendi';

  let isPlayed = false;
  let isLive = false;

  if (isHalfTime) {
    isLive = true;
    isPlayed = false;
  } else if (flagPlayed === true || isFinishedByStatus) {
    isPlayed = true;
    isLive = false;
  } else if (flagLive === true || isLiveByStatus) {
    isLive = true;
    isPlayed = false;
  } else if (isScheduledByStatus) {
    isLive = false;
    isPlayed = false;
  } else if (rawMinute && /^\d+/.test(rawMinute)) {
    isLive = true;
    isPlayed = false;
  }

  let formattedMinute = formatMinuteDisplay(rawMinute);
  if (isExtraTimeHalfTime) {
    formattedMinute = 'Uzatma Devre Arası';
  } else if (isHalfTime) {
    formattedMinute = 'Devre Arası';
  }

  let statusLabel = 'Programda';
  if (isExtraTimeHalfTime) {
    statusLabel = 'Uzatma Devre Arası';
  } else if (isHalfTime) {
    statusLabel = 'Devre Arası';
  } else if (isPlayed) {
    if (statusNorm.includes('pen.') && rawStatus) {
      statusLabel = rawStatus;
    } else if (statusNorm === 'pen' || statusNorm.includes('penaltilarla')) {
      statusLabel = 'Penaltılarla Bitti';
    } else if (
      statusNorm === 'aet' ||
      statusNorm.includes('uzt') ||
      statusNorm.includes('uzatma')
    ) {
      statusLabel = 'Uzatma Sonucu';
    } else {
      statusLabel = 'Maç Sonucu';
    }
  } else if (isLive) {
    let periodLabel = '';
    if (
      combined.includes('1h') ||
      combined.includes('first_half') ||
      combined.includes('1st_half') ||
      combined.includes('1. devre') ||
      combined.includes('1. yari')
    ) {
      periodLabel = '1. Devre';
    } else if (
      combined.includes('2h') ||
      combined.includes('second_half') ||
      combined.includes('2nd_half') ||
      combined.includes('2. devre') ||
      combined.includes('2. yari')
    ) {
      periodLabel = '2. Devre';
    } else if (combined.includes('penalt')) {
      periodLabel = 'Penaltılar';
    } else if (combined.includes('extra') || combined.includes('uzatma') || statusNorm === 'et') {
      periodLabel = 'Uzatma';
    }

    if (periodLabel && formattedMinute && normalizeText(formattedMinute) !== normalizeText(periodLabel)) {
      statusLabel = `${periodLabel} · ${formattedMinute}`;
    } else if (formattedMinute) {
      statusLabel = `Canlı · ${formattedMinute}`;
    } else if (periodLabel) {
      statusLabel = `Canlı · ${periodLabel}`;
    } else {
      statusLabel = 'Canlı';
    }
  } else if (statusNorm === 'postponed' || statusNorm === 'ertelendi') {
    statusLabel = 'Ertelendi';
  } else if (statusNorm === 'cancelled' || statusNorm === 'canceled' || statusNorm === 'iptal') {
    statusLabel = 'İptal Edildi';
  } else if (statusNorm === 'baslamadi') {
    statusLabel = 'Başlamadı';
  }

  return {
    isLive,
    isPlayed,
    isHalfTime,
    minute: formattedMinute,
    statusLabel,
  };
}

function parseEventSide(
  ev: RawRow,
  homeTeam: string,
  awayTeam: string
): 'home' | 'away' | 'neutral' {
  const rawSide = readString(ev, [
    'side',
    'team_side',
    'teamSide',
    'team',
    'team_type',
    'teamType',
    'club',
    'taraf',
    'takim',
  ]);
  if (!rawSide) {
    // Infer side from player/detail string like "HÜSEYİN ARİFOĞLU / Yenicami AK"
    const textCandidate = readString(ev, ['player', 'player_name', 'oyuncu', 'detail']) || '';
    if (textCandidate) {
      const textNorm = normalizeText(textCandidate);
      const homeNorm = normalizeText(homeTeam);
      const awayNorm = normalizeText(awayTeam);
      if (homeNorm && homeNorm !== 'ev sahibi' && textNorm.includes(homeNorm)) {
        return 'home';
      }
      if (awayNorm && awayNorm !== 'deplasman' && textNorm.includes(awayNorm)) {
        return 'away';
      }
    }
    return 'neutral';
  }
  const norm = normalizeText(rawSide);
  if (
    norm === 'home' ||
    norm === 'h' ||
    norm === 'ev' ||
    norm === 'ev_sahibi' ||
    norm === 'ev sahibi' ||
    norm === '1'
  ) {
    return 'home';
  }
  if (
    norm === 'away' ||
    norm === 'a' ||
    norm === 'dep' ||
    norm === 'deplasman' ||
    norm === 'misafir' ||
    norm === '2'
  ) {
    return 'away';
  }
  if (norm === 'neutral' || norm === 'center' || norm === 'match') {
    return 'neutral';
  }

  const homeNorm = normalizeText(homeTeam);
  const awayNorm = normalizeText(awayTeam);
  if (homeNorm && (norm === homeNorm || homeNorm.includes(norm) || norm.includes(homeNorm))) {
    return 'home';
  }
  if (awayNorm && (norm === awayNorm || awayNorm.includes(norm) || norm.includes(awayNorm))) {
    return 'away';
  }
  return 'neutral';
}

function parseEventType(
  rawType?: string
): { type: KtffMatchTimelineEvent['type']; extraDetail?: string } {
  const norm = normalizeText(rawType || '');
  if (
    norm === 'yellow-red-card' ||
    norm === 'yellow_red_card' ||
    norm === 'yellow_red' ||
    norm === 'yellow-red' ||
    norm === 'second_yellow' ||
    norm === 'second-yellow' ||
    norm === '2nd_yellow' ||
    norm === 'sari_kirmizi' ||
    norm.includes('ikinci sari') ||
    norm.includes('2. sari') ||
    norm.includes('sari-kirmizi') ||
    norm.includes('sari kirmizi')
  ) {
    return { type: 'yellow-red-card', extraDetail: 'İkinci Sarıdan Kırmızı Kart' };
  }
  if (
    norm === 'red-card' ||
    norm === 'red_card' ||
    norm === 'red' ||
    norm === 'rc' ||
    norm === 'kirmizi' ||
    norm === 'kirmizi_kart' ||
    norm.includes('kirmizi')
  ) {
    return { type: 'red-card', extraDetail: 'Kırmızı Kart' };
  }
  if (
    norm === 'yellow-card' ||
    norm === 'yellow_card' ||
    norm === 'yellow' ||
    norm === 'yc' ||
    norm === 'sari' ||
    norm === 'sari_kart' ||
    norm.includes('sari')
  ) {
    return { type: 'yellow-card', extraDetail: 'Sarı Kart' };
  }
  if (
    norm === 'own_goal' ||
    norm === 'own-goal' ||
    norm === 'og' ||
    norm === 'kendi_kalesine' ||
    norm.includes('kendi kalesine')
  ) {
    return { type: 'goal', extraDetail: 'Kendi Kalesine' };
  }
  if (norm === 'penalty' || norm === 'penalty_goal' || norm === 'pen' || norm.includes('penalti')) {
    return { type: 'goal', extraDetail: 'Penaltı' };
  }
  if (norm === 'goal' || norm === 'gol' || norm.includes('gol') || norm.includes('goal')) {
    return { type: 'goal' };
  }
  if (
    norm === 'substitution' ||
    norm === 'sub' ||
    norm === 'degisiklik' ||
    norm.includes('degisiklik') ||
    norm.includes('sub')
  ) {
    return { type: 'substitution' };
  }
  return { type: 'status' };
}

export function isShootoutEvent(ev?: Partial<KtffMatchTimelineEvent> | null): boolean {
  if (!ev) return false;
  const min = String(ev.minute || '').trim();
  const detail = String(ev.detail || '').trim();
  return /^\d+\.\s*p\b/i.test(min) || /seri\s*penalt|shootout|ka[çc][ıi]rd[ıi]/i.test(detail);
}

export function isShootoutMissedEvent(
  ev?: Pick<KtffMatchTimelineEvent, 'detail'> | null
): boolean {
  const detail = String(ev?.detail || '');
  return /ka[çc][ıi]rd[ıi]|missed|saved|kurtar|direk/i.test(detail);
}

export function extractNumericMinute(minuteStr: string): number {
  const trimmed = (minuteStr || '').trim();
  const shootMatch = trimmed.match(/^(\d+)\.\s*p\b/i);
  if (shootMatch) return 20000 + Number.parseInt(shootMatch[1], 10) * 10;
  const norm = normalizeText(trimmed);
  if (norm === 'ms' || norm === 'ft' || norm.includes('sonucu')) return 99999;
  if (norm === 'uzt iy' || (norm.includes('uzatma') && norm.includes('devre'))) return 10550;
  if (norm === 'iy' || norm === 'ht' || norm.includes('devre')) return 4550;
  const m = trimmed.match(/(\d+)(?:\+(\d+))?/);
  if (!m) return 19990;
  const base = Number.parseInt(m[1], 10);
  const extra = m[2] ? Number.parseInt(m[2], 10) : 0;
  return base * 100 + extra;
}

export function isExtraTimeGoalMinute(minuteStr?: string): boolean {
  const clean = String(minuteStr || '').trim();
  if (!clean || /^\d+\.\s*p\b/i.test(clean)) return false;
  const hit = clean.match(/^(\d{1,3})/);
  if (!hit) return false;
  const base = Number.parseInt(hit[1], 10);
  return base >= 91 && base <= 135;
}

export interface CupShootoutKickSummary {
  scored: boolean;
  player?: string;
  label: string;
}

export interface CupMatchDisplayMeta {
  isExtraTime: boolean;
  isPenalty: boolean;
  isCupOrKnockout: boolean;
  isFinal: boolean;
  penaltyScoreText?: string;
  regularScoreText?: string;
  winnerSide: 'home' | 'away' | null;
  homeShootoutKicks: CupShootoutKickSummary[];
  awayShootoutKicks: CupShootoutKickSummary[];
  hasShootoutKicks: boolean;
}

export function isCupOrKnockoutCompetition(
  leagueSlug?: string | null,
  leagueName?: string | null
): boolean {
  const key = normalizeText(`${leagueName || ''} ${leagueSlug || ''}`);
  if (!key) return false;
  return /\bkupa\b|kupasi|\bcup\b|\beleme\b|play[- ]?off|\bbaraj\b|\bfinal\b|super\s*kupa/i.test(
    key
  );
}

/**
 * Identifies championship/final matches (Super Cup or explicit Final round,
 * excluding Semi-Finals and Quarter-Finals) so UI and alerts show "Şampiyon"
 * instead of "Tur Atladı".
 */
export function isFinalMatch(
  leagueSlug?: string | null,
  leagueName?: string | null,
  matchUrl?: string | null,
  status?: string | null
): boolean {
  const key = normalizeText(
    `${leagueName || ''} ${leagueSlug || ''} ${status || ''} ${matchUrl || ''}`
  );
  if (!key) return false;
  if (/super[\s_-]*kupa|super[\s_-]*cup/.test(key)) return true;
  const cleaned = key.replace(
    /(?:yari|ceyrek|semi|quarter|1\/2|1\/4)[\s_-]*finali?/g,
    ''
  );
  return /(?:^|[\s_/-])finali?(?:$|[\s_/-])/.test(cleaned);
}

export function getCupMatchDisplayMeta(
  match: Pick<
    KtffMatchItem,
    | 'homeScore'
    | 'awayScore'
    | 'regularScoreText'
    | 'penaltyScoreText'
    | 'status'
    | 'minute'
    | 'leagueName'
    | 'leagueSlug'
    | 'matchUrl'
    | 'isPlayed'
    | 'isLive'
    | 'isHalfTime'
    | 'events'
  >
): CupMatchDisplayMeta {
  // Regular league matches can never go to extra time, penalty shootouts, or "Tur Atladı"
  const isCupOrKnockout = isCupOrKnockoutCompetition(match.leagueSlug, match.leagueName);
  if (!isCupOrKnockout) {
    return {
      isExtraTime: false,
      isPenalty: false,
      isCupOrKnockout: false,
      isFinal: false,
      penaltyScoreText: undefined,
      regularScoreText: undefined,
      winnerSide: null,
      homeShootoutKicks: [],
      awayShootoutKicks: [],
      hasShootoutKicks: false,
    };
  }

  const isFinal = isFinalMatch(
    match.leagueSlug,
    match.leagueName,
    match.matchUrl,
    match.status
  );

  const events = match.events || [];
  const shootoutEvents = events.filter((ev) => isShootoutEvent(ev));
  const statusStr = String(match.status || '');
  const minuteStr = String(match.minute || '');
  const statusNorm = normalizeText(statusStr);
  const minuteNorm = normalizeText(minuteStr);

  const hasEtGoalEvent = events.some(
    (ev) => ev.type === 'goal' && !isShootoutEvent(ev) && isExtraTimeGoalMinute(ev.minute)
  );

  const penMatchFromStatus = statusStr.match(/pen\.?\s*(\d{1,2})\s*[-:]\s*(\d{1,2})/i);
  const rawPenScore =
    match.penaltyScoreText ||
    (penMatchFromStatus ? `${penMatchFromStatus[1]} - ${penMatchFromStatus[2]}` : undefined);
  const normalizedPenMatch = rawPenScore?.match(/(\d{1,2})\s*[-:]\s*(\d{1,2})/);

  const homeShootoutKicks: CupShootoutKickSummary[] = [];
  const awayShootoutKicks: CupShootoutKickSummary[] = [];
  for (const ev of shootoutEvents) {
    const scored = !isShootoutMissedEvent(ev);
    const entry: CupShootoutKickSummary = {
      scored,
      player: ev.player,
      label: ev.minute || 'P',
    };
    if (ev.side === 'home') homeShootoutKicks.push(entry);
    else if (ev.side === 'away') awayShootoutKicks.push(entry);
  }

  let penaltyScoreText = normalizedPenMatch
    ? `${normalizedPenMatch[1]} - ${normalizedPenMatch[2]}`
    : undefined;
  if (!penaltyScoreText && shootoutEvents.length > 0) {
    const hTally = homeShootoutKicks.filter((k) => k.scored).length;
    const aTally = awayShootoutKicks.filter((k) => k.scored).length;
    if (hTally > 0 || aTally > 0) {
      penaltyScoreText = `${hTally} - ${aTally}`;
    }
  }

  const isPenalty =
    Boolean(penaltyScoreText) ||
    shootoutEvents.length > 0 ||
    statusNorm.includes('pen.') ||
    statusNorm.includes('penalt') ||
    minuteNorm.includes('penalt');

  const isExtraTime =
    Boolean(match.regularScoreText) ||
    hasEtGoalEvent ||
    statusNorm.includes('uzatma') ||
    statusNorm.includes('uzt') ||
    statusNorm === 'aet' ||
    minuteNorm.includes('uzatma') ||
    isExtraTimeGoalMinute(minuteStr);

  const homeNum = Number.parseInt(match.homeScore || '', 10);
  const awayNum = Number.parseInt(match.awayScore || '', 10);

  let regularScoreText = match.regularScoreText;
  if (!regularScoreText && !Number.isNaN(homeNum) && !Number.isNaN(awayNum)) {
    if (isExtraTime && hasEtGoalEvent) {
      const etGoals = events.filter(
        (ev) => ev.type === 'goal' && !isShootoutEvent(ev) && isExtraTimeGoalMinute(ev.minute)
      );
      if (etGoals.every((ev) => ev.side === 'home' || ev.side === 'away')) {
        const etHome = etGoals.filter((ev) => ev.side === 'home').length;
        const etAway = etGoals.filter((ev) => ev.side === 'away').length;
        if (homeNum >= etHome && awayNum >= etAway) {
          regularScoreText = `${homeNum - etHome} - ${awayNum - etAway}`;
        }
      }
    } else if (isPenalty && homeNum === awayNum) {
      regularScoreText = `${homeNum} - ${awayNum}`;
    }
  }

  let winnerSide: 'home' | 'away' | null = null;
  const isFinished = Boolean(match.isPlayed) && !match.isLive && !match.isHalfTime;
  if (isFinished && isCupOrKnockout && !Number.isNaN(homeNum) && !Number.isNaN(awayNum)) {
    if (homeNum > awayNum) {
      winnerSide = 'home';
    } else if (awayNum > homeNum) {
      winnerSide = 'away';
    } else if (penaltyScoreText) {
      const pm = penaltyScoreText.match(/(\d{1,2})\s*[-:]\s*(\d{1,2})/);
      if (pm) {
        const ph = Number.parseInt(pm[1], 10);
        const pa = Number.parseInt(pm[2], 10);
        if (ph > pa) winnerSide = 'home';
        else if (pa > ph) winnerSide = 'away';
      }
    }
  }

  return {
    isExtraTime,
    isPenalty,
    isCupOrKnockout,
    isFinal,
    penaltyScoreText,
    regularScoreText,
    winnerSide,
    homeShootoutKicks,
    awayShootoutKicks,
    hasShootoutKicks: homeShootoutKicks.length > 0 || awayShootoutKicks.length > 0,
  };
}

function normalizeEventList(
  rawEvents: unknown,
  homeTeam: string,
  awayTeam: string,
  forcedType?: KtffMatchTimelineEvent['type']
): KtffMatchTimelineEvent[] {
  const parsed = parseJsonValue(rawEvents);
  if (!Array.isArray(parsed)) return [];

  const result: KtffMatchTimelineEvent[] = [];

  for (const item of parsed) {
    if (!item || typeof item !== 'object') continue;
    const ev = item as RawRow;
    const rawType = readString(ev, ['type', 'event_type', 'eventType', 'kind', 'action', 'olay']);
    const rawMin = readString(ev, ['minute', 'min', 'time', 'dk', 'dakika']);
    const minute = formatMinuteDisplay(rawMin) || '';
    const rawDetail = readString(ev, [
      'detail',
      'description',
      'note',
      'label',
      'text',
      'reason',
      'aciklama',
    ]);
    const isShootoutRaw =
      /^\d+\.\s*p\b/i.test(minute) ||
      /seri\s*penalt|shootout|ka[çc][ıi]rd[ıi]/i.test(rawDetail || '');
    const typeInfo = isShootoutRaw
      ? { type: 'status' as const }
      : forcedType
        ? { type: forcedType }
        : parseEventType(rawType);

    const side =
      typeInfo.type === 'status' && !isShootoutRaw
        ? 'neutral'
        : parseEventSide(ev, homeTeam, awayTeam);

    const player = readString(ev, [
      'player',
      'player_name',
      'playerName',
      'scorer',
      'oyuncu',
      'oyuncu_adi',
      'name',
    ]);
    const playerIn = readString(ev, [
      'player_in',
      'playerIn',
      'in_player',
      'inPlayer',
      'giren',
      'giren_oyuncu',
      'sub_in',
    ]);
    const playerOut = readString(ev, [
      'player_out',
      'playerOut',
      'out_player',
      'outPlayer',
      'cikan',
      'cikan_oyuncu',
      'sub_out',
    ]);
    const assist = readString(ev, ['assist', 'assist_player', 'assistPlayer', 'asist']);
    const scoreSnapshot = readString(ev, ['score_snapshot', 'scoreSnapshot', 'score', 'skor']);

    let detail = rawDetail;
    if (!detail && assist && typeInfo.type === 'goal') {
      detail = `Asist: ${assist}`;
    } else if (!detail && typeInfo.extraDetail) {
      detail = typeInfo.extraDetail;
    } else if (!detail && typeInfo.type === 'goal') {
      detail = 'Gol';
    } else if (!detail && typeInfo.type === 'substitution') {
      detail = 'Oyuncu Değişikliği';
    }

    let cleanPlayer = player;
    let cleanPlayerIn = playerIn;
    let cleanPlayerOut = playerOut;

    // Clean strings like "HÜSEYİN ARİFOĞLU / Yenicami AK" or "ORHAN KALAYCI / Dumlupınar TSKMERT GÜÇLÜCAN / Dumlupınar TSK"
    if (cleanPlayer && cleanPlayer.includes(' / ')) {
      const teamName = side === 'home' ? homeTeam : side === 'away' ? awayTeam : '';
      if (typeInfo.type === 'substitution' && !cleanPlayerIn && !cleanPlayerOut && teamName) {
        const escapedTeam = teamName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const parts = cleanPlayer
          .split(new RegExp(`\\s*/\\s*${escapedTeam}`, 'i'))
          .map((p) => p.trim())
          .filter(Boolean);
        if (parts.length >= 2) {
          cleanPlayerOut = parts[0];
          cleanPlayerIn = parts[1];
          cleanPlayer = parts[1];
        } else if (parts.length === 1) {
          cleanPlayer = parts[0];
        }
      } else {
        cleanPlayer = cleanPlayer.split(' / ')[0].trim();
      }
    }

    result.push({
      minute,
      side,
      type: typeInfo.type,
      player: cleanPlayer || (typeInfo.type === 'substitution' ? cleanPlayerIn : undefined),
      playerIn: cleanPlayerIn,
      playerOut: cleanPlayerOut,
      detail,
      scoreSnapshot,
    });
  }

  return result;
}

function isOwnGoalDetailText(detail?: string): boolean {
  if (!detail) return false;
  return /kendi\s*kalesi|\(k\.?k\.?\)|\bkk\b|\bog\b|own[\s_-]*goal/i.test(detail);
}

function parseScoreSnapPair(snap?: string): [number, number] | null {
  const m = String(snap || '').match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/);
  if (!m) return null;
  return [Number.parseInt(m[1], 10), Number.parseInt(m[2], 10)];
}

function deriveAllEventsFromLineups(lineups?: {
  home?: KtffTeamLineup;
  away?: KtffTeamLineup;
}): KtffMatchTimelineEvent[] {
  if (!lineups) return [];
  const derived: KtffMatchTimelineEvent[] = [];

  const collectSide = (team: KtffTeamLineup | undefined, side: 'home' | 'away') => {
    if (!team) return;
    const outsByMin = new Map<string, Array<{ minute: string; player: string }>>();
    const insByMin = new Map<string, Array<{ minute: string; player: string }>>();
    const players = [...(team.starting || []), ...(team.substitutes || [])];

    for (const p of players) {
      const pName = (p?.name || '').trim();
      if (!pName || !Array.isArray(p.badges)) continue;
      for (const rawBadge of p.badges) {
        const b = String(rawBadge || '').trim();
        const m = b.match(/^([^:]+)\s*:\s*(.+)$/);
        if (!m) continue;
        const labelNorm = normalizeText(m[1]);
        const rawMins = m[2]
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);

        for (const minRaw of rawMins) {
          if (!/\d/.test(minRaw)) continue;
          const minClean = minRaw.endsWith("'") ? minRaw : `${minRaw}'`;
          const minKey = String(extractNumericMinute(minClean));

          if (
            labelNorm === 'gol' ||
            labelNorm.startsWith('penalt') ||
            labelNorm === 'p' ||
            labelNorm === 'kk' ||
            labelNorm === 'k.k.' ||
            labelNorm.includes('kendi kalesi')
          ) {
            const isPen = labelNorm.startsWith('penalt') || labelNorm === 'p';
            const isOwn =
              labelNorm === 'kk' || labelNorm === 'k.k.' || labelNorm.includes('kendi kalesi');
            derived.push({
              minute: minClean,
              side: isOwn ? (side === 'home' ? 'away' : 'home') : side,
              type: 'goal',
              player: pName,
              detail: isOwn ? 'Kendi Kalesine (KK)' : isPen ? 'Penaltı (P)' : 'Gol',
            });
          } else if (
            labelNorm.includes('ikinci sari') ||
            labelNorm.includes('cift sari') ||
            labelNorm.includes('2. sari') ||
            labelNorm.includes('sari-kirmizi') ||
            labelNorm.includes('sari kirmizi')
          ) {
            derived.push({
              minute: minClean,
              side,
              type: 'yellow-red-card',
              player: pName,
              detail: 'İkinci Sarıdan Kırmızı Kart',
            });
          } else if (labelNorm.includes('kirmizi kart')) {
            derived.push({
              minute: minClean,
              side,
              type: 'red-card',
              player: pName,
              detail: 'Kırmızı Kart',
            });
          } else if (labelNorm.includes('sari kart')) {
            derived.push({
              minute: minClean,
              side,
              type: 'yellow-card',
              player: pName,
              detail: 'Sarı Kart',
            });
          } else if (labelNorm.includes('oyundan cik')) {
            const list = outsByMin.get(minKey) || [];
            list.push({ minute: minClean, player: pName });
            outsByMin.set(minKey, list);
          } else if (labelNorm.includes('oyuna gir')) {
            const list = insByMin.get(minKey) || [];
            list.push({ minute: minClean, player: pName });
            insByMin.set(minKey, list);
          }
        }
      }
    }

    const allSubKeys = new Set([...outsByMin.keys(), ...insByMin.keys()]);
    for (const minKey of allSubKeys) {
      const outs = outsByMin.get(minKey) || [];
      const ins = insByMin.get(minKey) || [];
      const pairCount = Math.max(outs.length, ins.length);
      for (let i = 0; i < pairCount; i += 1) {
        const outItem = outs[i];
        const inItem = ins[i];
        const minClean = inItem?.minute || outItem?.minute || '';
        if (!minClean) continue;
        derived.push({
          minute: minClean,
          side,
          type: 'substitution',
          player: inItem?.player || outItem?.player,
          playerIn: inItem?.player,
          playerOut: outItem?.player,
          detail: 'Oyuncu Değişikliği',
        });
      }
    }
  };

  collectSide(lineups.home, 'home');
  collectSide(lineups.away, 'away');
  return derived;
}

function mergeMissingEventsFromLineups(
  events: KtffMatchTimelineEvent[],
  lineups?: { home?: KtffTeamLineup; away?: KtffTeamLineup }
): KtffMatchTimelineEvent[] {
  const derived = deriveAllEventsFromLineups(lineups);
  if (derived.length === 0) return events;

  const merged = [...events];
  const playersMatch = (a?: string, b?: string) => {
    const na = normalizeText(a || '');
    const nb = normalizeText(b || '');
    if (!na || !nb) return false;
    return na === nb || na.includes(nb) || nb.includes(na);
  };

  for (const d of derived) {
    const dMin = Math.floor(extractNumericMinute(d.minute) / 100);
    if (d.type === 'substitution') {
      const alreadyHas = merged.some((ev) => {
        if (ev.type !== 'substitution' || ev.side !== d.side) return false;
        const eMin = Math.floor(extractNumericMinute(ev.minute) / 100);
        if (Math.abs(eMin - dMin) > 1) return false;
        return (
          (d.playerIn && (playersMatch(ev.playerIn, d.playerIn) || playersMatch(ev.player, d.playerIn))) ||
          (d.playerOut && playersMatch(ev.playerOut, d.playerOut))
        );
      });
      if (!alreadyHas) merged.push(d);
    } else {
      const alreadyHas = merged.some((ev) => {
        if (ev.type !== d.type) return false;
        const eMin = Math.floor(extractNumericMinute(ev.minute) / 100);
        if (Math.abs(eMin - dMin) > 1) return false;
        return playersMatch(ev.player, d.player);
      });
      if (!alreadyHas) merged.push(d);
    }
  }
  return merged;
}

function finalizeEvents(
  events: KtffMatchTimelineEvent[],
  context?: {
    expectedHomeScore?: number | null;
    expectedAwayScore?: number | null;
    lineups?: { home?: KtffTeamLineup; away?: KtffTeamLineup };
  }
): KtffMatchTimelineEvent[] {
  const enrichedInput = mergeMissingEventsFromLineups(events, context?.lineups);
  const regularEvents: KtffMatchTimelineEvent[] = [];
  const rawShootoutEvents: Array<{ ev: KtffMatchTimelineEvent; origIdx: number }> = [];

  enrichedInput.forEach((ev, origIdx) => {
    if (isShootoutEvent(ev)) {
      rawShootoutEvents.push({ ev: { ...ev, type: 'status' }, origIdx });
    } else {
      regularEvents.push({ ...ev });
    }
  });

  regularEvents.sort((a, b) => extractNumericMinute(a.minute) - extractNumericMinute(b.minute));

  const homeRoster = new Map<string, number>();
  const awayRoster = new Map<string, number>();
  const indexTeamLineup = (
    team: KtffTeamLineup | undefined,
    target: Map<string, number>
  ) => {
    if (!team) return;
    for (const p of [...(team.starting || []), ...(team.substitutes || [])]) {
      const key = normalizeText(p?.name || '');
      if (!key) continue;
      const num = Number.parseInt(String(p?.number || '').replace(/\D+/g, ''), 10);
      target.set(key, Number.isFinite(num) ? num : 99);
    }
  };
  indexTeamLineup(context?.lineups?.home, homeRoster);
  indexTeamLineup(context?.lineups?.away, awayRoster);

  // Step 1: If a goal carries an explicit scoreSnapshot (e.g. 1-0 -> 1-1), trust the
  // incremented team as the benefiting side. If side had to flip, mark as Own Goal (KK).
  let snapPrevH = 0;
  let snapPrevA = 0;
  for (const ev of regularEvents) {
    if (ev.type !== 'goal') continue;
    const snap = parseScoreSnapPair(ev.scoreSnapshot);
    if (snap) {
      const [sh, sa] = snap;
      if (sh > snapPrevH && sa === snapPrevA && ev.side === 'away') {
        ev.side = 'home';
        if (!isOwnGoalDetailText(ev.detail)) ev.detail = 'Kendi Kalesine (KK)';
      } else if (sa > snapPrevA && sh === snapPrevH && ev.side === 'home') {
        ev.side = 'away';
        if (!isOwnGoalDetailText(ev.detail)) ev.detail = 'Kendi Kalesine (KK)';
      }
      snapPrevH = sh;
      snapPrevA = sa;
    } else {
      // Step 2: Explicit own goal without scoreSnapshot whose player is in ev.side's own lineup
      if (isOwnGoalDetailText(ev.detail) && ev.player) {
        const pKey = normalizeText(ev.player);
        const inHome = homeRoster.has(pKey);
        const inAway = awayRoster.has(pKey);
        if (ev.side === 'home' && inHome && !inAway) {
          ev.side = 'away';
        } else if (ev.side === 'away' && inAway && !inHome) {
          ev.side = 'home';
        }
      }
      if (ev.side === 'home') snapPrevH += 1;
      else if (ev.side === 'away') snapPrevA += 1;
    }
  }

  // Step 3: Scoreline-parity Own Goal reconciliation for live/lineup-derived goals where
  // KTFF's lineup badge omits "(KK)" (e.g. score is 1-1 while 2 home players have Gol badges).
  const expH =
    typeof context?.expectedHomeScore === 'number' && Number.isFinite(context.expectedHomeScore)
      ? context.expectedHomeScore
      : null;
  const expA =
    typeof context?.expectedAwayScore === 'number' && Number.isFinite(context.expectedAwayScore)
      ? context.expectedAwayScore
      : null;

  if (expH !== null && expA !== null && expH >= 0 && expA >= 0) {
    const goalEvents = regularEvents.filter((e) => e.type === 'goal');
    if (goalEvents.length === expH + expA && goalEvents.length > 0) {
      const homeGoals = goalEvents.filter((e) => e.side === 'home');
      const awayGoals = goalEvents.filter((e) => e.side === 'away');
      const excessSide: 'home' | 'away' | null =
        homeGoals.length > expH && awayGoals.length < expA
          ? 'home'
          : awayGoals.length > expA && homeGoals.length < expH
            ? 'away'
            : null;

      if (excessSide) {
        const deficitSide: 'home' | 'away' = excessSide === 'home' ? 'away' : 'home';
        const excessCount =
          excessSide === 'home' ? homeGoals.length - expH : awayGoals.length - expA;
        const roster = excessSide === 'home' ? homeRoster : awayRoster;
        const candidates = (excessSide === 'home' ? homeGoals : awayGoals)
          .filter((g) => !parseScoreSnapPair(g.scoreSnapshot))
          .map((g, idx) => {
            const pKey = normalizeText(g.player || '');
            const jersey = roster.get(pKey) ?? 99;
            // Defenders/goalkeepers (1..6) and later goals are stronger own-goal candidates
            const defenderBonus = jersey >= 1 && jersey <= 6 ? 1000 : 0;
            const ownBonus = isOwnGoalDetailText(g.detail) ? 10000 : 0;
            const minScore = extractNumericMinute(g.minute);
            return { g, score: ownBonus + defenderBonus + minScore + idx };
          })
          .sort((a, b) => b.score - a.score);

        for (let i = 0; i < Math.min(excessCount, candidates.length); i += 1) {
          const target = candidates[i].g;
          target.side = deficitSide;
          target.detail = 'Kendi Kalesine (KK)';
        }
      }
    }
  }

  let h = 0;
  let a = 0;
  const finalizedRegular = regularEvents.map((ev) => {
    if (ev.type === 'goal') {
      if (ev.side === 'home') h += 1;
      else if (ev.side === 'away') a += 1;
      return {
        ...ev,
        scoreSnapshot: ev.scoreSnapshot || `${h}-${a}`,
      };
    }
    return ev;
  });

  if (rawShootoutEvents.length === 0) {
    return finalizedRegular;
  }

  const parseSnap = (snap?: string): { h: number; a: number; sum: number } | null => {
    const m = String(snap || '').match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/);
    if (!m) return null;
    const sh = Number.parseInt(m[1], 10);
    const sa = Number.parseInt(m[2], 10);
    return { h: sh, a: sa, sum: sh + sa };
  };

  const parseRound = (min?: string): number => {
    const m = String(min || '').match(/^(\d+)\.\s*p\b/i);
    return m ? Number.parseInt(m[1], 10) : 99;
  };

  rawShootoutEvents.sort((x, y) => {
    const rDiff = parseRound(x.ev.minute) - parseRound(y.ev.minute);
    if (rDiff !== 0) return rDiff;
    const sx = parseSnap(x.ev.scoreSnapshot)?.sum ?? 999;
    const sy = parseSnap(y.ev.scoreSnapshot)?.sum ?? 999;
    if (sx !== sy) return sx - sy;
    return x.origIdx - y.origIdx;
  });

  let prevH = 0;
  let prevA = 0;
  const finalizedShootout = rawShootoutEvents.map(({ ev }) => {
    const snap = parseSnap(ev.scoreSnapshot);
    const detailNorm = normalizeText(ev.detail || '');
    const needsOutcomeNormalization =
      !detailNorm ||
      detailNorm === 'penalti' ||
      detailNorm === 'penalti (p)' ||
      (!detailNorm.includes('gol') && !detailNorm.includes('kacirdi'));

    let nextDetail = ev.detail;
    if (needsOutcomeNormalization) {
      let scored = true;
      if (snap) {
        scored = snap.h > prevH || snap.a > prevA;
      }
      nextDetail = scored ? 'Seri Penaltı · Gol' : 'Seri Penaltı · Kaçırdı';
    }

    if (snap) {
      prevH = Math.max(prevH, snap.h);
      prevA = Math.max(prevA, snap.a);
    } else if (!isShootoutMissedEvent({ detail: nextDetail })) {
      if (ev.side === 'home') prevH += 1;
      else if (ev.side === 'away') prevA += 1;
    }

    return {
      ...ev,
      type: 'status' as const,
      detail: nextDetail,
    };
  });

  return [...finalizedRegular, ...finalizedShootout];
}

function parseEventsFromRow(
  row: RawRow,
  homeTeam: string,
  awayTeam: string,
  context?: {
    expectedHomeScore?: number | null;
    expectedAwayScore?: number | null;
    lineups?: { home?: KtffTeamLineup; away?: KtffTeamLineup };
  }
): KtffMatchTimelineEvent[] {
  const events: KtffMatchTimelineEvent[] = [];

  const primaryField =
    row.events ?? row.match_events ?? row.matchEvents ?? row.timeline ?? row.incidents ?? row.olaylar;
  if (primaryField) {
    events.push(...normalizeEventList(primaryField, homeTeam, awayTeam));
  }

  if (row.goals) {
    events.push(...normalizeEventList(row.goals, homeTeam, awayTeam, 'goal'));
  }
  if (row.yellow_cards || row.yellowCards) {
    events.push(
      ...normalizeEventList(row.yellow_cards ?? row.yellowCards, homeTeam, awayTeam, 'yellow-card')
    );
  }
  if (row.red_cards || row.redCards) {
    events.push(
      ...normalizeEventList(row.red_cards ?? row.redCards, homeTeam, awayTeam, 'red-card')
    );
  }
  if (row.cards) {
    events.push(...normalizeEventList(row.cards, homeTeam, awayTeam));
  }
  if (row.substitutions || row.subs || row.degisiklikler) {
    events.push(
      ...normalizeEventList(
        row.substitutions ?? row.subs ?? row.degisiklikler,
        homeTeam,
        awayTeam,
        'substitution'
      )
    );
  }

  return finalizeEvents(events, context);
}

const DEFAULT_OFFICIAL_ROLES = [
  'Hakem',
  '1. Yardımcı Hakem',
  '2. Yardımcı Hakem',
  '4. Hakem',
  'Gözlemci',
  'Saha Komiseri',
];

const OFFICIAL_KEY_LABELS: Record<string, string> = {
  referee: 'Hakem',
  main_referee: 'Hakem',
  mainreferee: 'Hakem',
  orta_hakem: 'Hakem',
  hakem: 'Hakem',
  assistant1: '1. Yardımcı Hakem',
  assistant_1: '1. Yardımcı Hakem',
  first_assistant: '1. Yardımcı Hakem',
  yardimci1: '1. Yardımcı Hakem',
  yardimci_1: '1. Yardımcı Hakem',
  assistant2: '2. Yardımcı Hakem',
  assistant_2: '2. Yardımcı Hakem',
  second_assistant: '2. Yardımcı Hakem',
  yardimci2: '2. Yardımcı Hakem',
  yardimci_2: '2. Yardımcı Hakem',
  fourth: '4. Hakem',
  fourth_official: '4. Hakem',
  fourthofficial: '4. Hakem',
  fourth_referee: '4. Hakem',
  dorduncu_hakem: '4. Hakem',
  observer: 'Gözlemci',
  gozlemci: 'Gözlemci',
  delegate: 'Temsilci',
  temsilci: 'Temsilci',
  commissioner: 'Saha Komiseri',
  saha_komiseri: 'Saha Komiseri',
};

function parseOfficialString(text: string, index: number): KtffMatchOfficial | null {
  const cleaned = text.trim();
  if (!cleaned) return null;

  // Handle "Hakem: Ali Yılmaz" or "1. Yardımcı Hakem - Mehmet Kaya"
  const colonMatch = cleaned.match(/^([^:–—-]{2,36})\s*[:–—-]\s*(.+)$/);
  if (colonMatch) {
    const candidateRole = colonMatch[1].trim();
    const candidateName = colonMatch[2].trim();
    const roleNorm = normalizeText(candidateRole);
    if (
      candidateName &&
      (roleNorm.includes('hakem') ||
        roleNorm.includes('yardimci') ||
        roleNorm.includes('gozlemci') ||
        roleNorm.includes('temsilci') ||
        roleNorm.includes('komiser') ||
        roleNorm.includes('referee') ||
        roleNorm.includes('assistant') ||
        roleNorm.includes('fourth') ||
        roleNorm.includes('observer'))
    ) {
      return { role: candidateRole, name: candidateName };
    }
  }

  // Handle "Ali Yılmaz (1. Yardımcı Hakem)"
  const parenMatch = cleaned.match(/^(.+?)\s*\(([^()]{2,36})\)\s*$/);
  if (parenMatch) {
    return {
      role: parenMatch[2].trim(),
      name: parenMatch[1].trim(),
    };
  }

  return {
    role: DEFAULT_OFFICIAL_ROLES[index] || 'Görevli',
    name: cleaned,
  };
}

function parseOfficials(row: RawRow): KtffMatchOfficial[] | undefined {
  const raw = parseJsonValue(row.referees ?? row.officials ?? row.hakemler);
  const list: KtffMatchOfficial[] = [];

  if (Array.isArray(raw)) {
    raw.forEach((item, idx) => {
      if (typeof item === 'string') {
        const parsed = parseOfficialString(item, idx);
        if (parsed) list.push(parsed);
      } else if (item && typeof item === 'object') {
        const obj = item as RawRow;
        const name = readString(obj, [
          'name',
          'full_name',
          'fullName',
          'ad_soyad',
          'adSoyad',
          'ad',
          'isim',
          'hakem',
          'referee',
          'person',
          'value',
        ]);
        const role =
          readString(obj, ['role', 'title', 'gorev', 'gorevi', 'unvan', 'position', 'type', 'label']) ||
          DEFAULT_OFFICIAL_ROLES[idx] ||
          'Hakem';
        if (name) list.push({ role, name });
      }
    });
    return list.length > 0 ? list : undefined;
  }

  if (raw && typeof raw === 'object') {
    const obj = raw as RawRow;
    let idx = 0;
    for (const [key, val] of Object.entries(obj)) {
      if (typeof val === 'string' && val.trim()) {
        const normalizedKey = normalizeText(key).replace(/\s+/g, '_');
        const label = OFFICIAL_KEY_LABELS[normalizedKey] || key.trim() || DEFAULT_OFFICIAL_ROLES[idx] || 'Görevli';
        list.push({ role: label, name: val.trim() });
        idx += 1;
      } else if (Array.isArray(val)) {
        for (const sub of val) {
          if (typeof sub === 'string' && sub.trim()) {
            const normalizedKey = normalizeText(key).replace(/\s+/g, '_');
            const label = OFFICIAL_KEY_LABELS[normalizedKey] || key.trim() || 'Görevli';
            list.push({ role: label, name: sub.trim() });
            idx += 1;
          }
        }
      }
    }
    return list.length > 0 ? list : undefined;
  }

  if (typeof raw === 'string' && raw.trim()) {
    const parts = raw
      .split(/\r?\n|;|,/)
      .map((s) => s.trim())
      .filter(Boolean);
    parts.forEach((part, idx) => {
      const parsed = parseOfficialString(part, idx);
      if (parsed) list.push(parsed);
    });
    if (list.length > 0) return list;
  }

  const singleRef = readString(row, ['referee', 'hakem', 'main_referee']);
  if (singleRef) {
    return [{ role: 'Hakem', name: singleRef }];
  }
  return undefined;
}

function parseStadiumInfo(row: RawRow): { stadium?: string; city?: string } {
  const rawVenue = parseJsonValue(row.stadium ?? row.venue ?? row.saha ?? row.stadyum);
  let stadium: string | undefined;
  let city = readString(row, ['city', 'sehir', 'region', 'bolge']);

  if (typeof rawVenue === 'string' && rawVenue.trim()) {
    stadium = rawVenue.trim();
  } else if (rawVenue && typeof rawVenue === 'object' && !Array.isArray(rawVenue)) {
    const obj = rawVenue as RawRow;
    stadium = readString(obj, ['name', 'stadium', 'saha', 'stadyum', 'title', 'label']);
    city = city || readString(obj, ['city', 'sehir', 'region', 'bolge']);
  }

  return { stadium, city };
}

type LineupBucket = 'starting' | 'sub' | 'staff';

interface ParsedLineupEntry {
  player: KtffLineupPlayer;
  bucket: LineupBucket;
}

function parseSingleLineupEntry(
  item: unknown,
  defaultBucket: LineupBucket = 'starting'
): ParsedLineupEntry | null {
  if (typeof item === 'string') {
    let text = item.trim();
    if (!text) return null;

    let bucket: LineupBucket = defaultBucket;
    const badges: string[] = [];

    if (/\(\s*(yedek|sub|bench)\s*\)/i.test(text)) {
      bucket = 'sub';
      text = text.replace(/\(\s*(yedek|sub|bench)\s*\)/gi, '').trim();
    }
    if (/\(\s*(kl|gk|kaleci)\s*\)/i.test(text)) {
      badges.push('KL');
      text = text.replace(/\(\s*(kl|gk|kaleci)\s*\)/gi, '').trim();
    }
    if (/\(\s*(k|c|kaptan|captain)\s*\)/i.test(text)) {
      badges.push('Kaptan');
      text = text.replace(/\(\s*(k|c|kaptan|captain)\s*\)/gi, '').trim();
    }

    let number = '';
    const numMatch = text.match(/^#?(\d{1,3})\s*[.\-–—):]?\s+(.+)$/);
    if (numMatch) {
      number = numMatch[1];
      text = numMatch[2].trim();
    }

    if (!text) return null;
    return {
      player: { number, name: text, badges },
      bucket,
    };
  }

  if (item && typeof item === 'object') {
    const obj = item as RawRow;
    const rawName = readString(obj, [
      'name',
      'player',
      'player_name',
      'playerName',
      'full_name',
      'fullName',
      'ad_soyad',
      'adSoyad',
      'ad',
      'oyuncu',
      'oyuncu_adi',
    ]);
    if (!rawName) return null;

    const number =
      readString(obj, [
        'number',
        'jersey',
        'jersey_number',
        'jerseyNumber',
        'shirt_number',
        'shirtNumber',
        'no',
        'forma_no',
        'formaNo',
      ]) || '';

    const rawBadges = parseJsonValue(obj.badges ?? obj.tags ?? obj.events);
    const badges: string[] = Array.isArray(rawBadges)
      ? rawBadges
          .map((b) => (typeof b === 'string' ? b.trim() : ''))
          .filter(Boolean)
      : [];

    const roleOrPos = readString(obj, ['position', 'pos', 'role', 'mevki', 'gorev']) || '';
    const typeOrGroup =
      readString(obj, ['type', 'group', 'category', 'status', 'lineup_type', 'kind']) || '';
    const roleNorm = normalizeText(roleOrPos);
    const groupNorm = normalizeText(typeOrGroup);

    const isGk =
      readBoolean(obj, ['is_gk', 'isGk', 'goalkeeper', 'kaleci']) ||
      roleNorm === 'kl' ||
      roleNorm === 'gk' ||
      roleNorm.includes('kaleci') ||
      roleNorm.includes('goalkeeper');
    if (isGk && !badges.some((b) => /^kaleci$/i.test(b) || /^kl$/i.test(b))) {
      badges.push('KL');
    }

    const isCaptain =
      readBoolean(obj, ['is_captain', 'isCaptain', 'captain', 'kaptan']) ||
      roleNorm === 'k' ||
      roleNorm.includes('kaptan') ||
      roleNorm.includes('captain');
    if (isCaptain && !badges.some((b) => /^kaptan$/i.test(b))) {
      badges.push('Kaptan');
    }

    if (
      roleOrPos &&
      !isGk &&
      !isCaptain &&
      !['starting', 'starter', 'sub', 'substitute', 'bench', 'yedek', 'ilk11', 'ilk 11'].includes(
        roleNorm
      ) &&
      !badges.includes(roleOrPos)
    ) {
      badges.push(roleOrPos);
    }

    let bucket: LineupBucket = defaultBucket;
    const isSubFlag = readBoolean(obj, [
      'is_sub',
      'isSub',
      'substitute',
      'is_substitute',
      'isSubstitute',
      'yedek',
      'bench',
    ]);
    const isStarterFlag = readBoolean(obj, ['is_starter', 'isStarter', 'starting', 'starter', 'ilk11']);
    const isStaffFlag = readBoolean(obj, ['is_staff', 'isStaff', 'staff', 'coach']);

    if (
      isStaffFlag === true ||
      groupNorm.includes('staff') ||
      groupNorm.includes('teknik') ||
      groupNorm.includes('coach') ||
      groupNorm.includes('manager') ||
      roleNorm.includes('teknik direktor') ||
      roleNorm.includes('antrenor') ||
      roleNorm === 'td'
    ) {
      bucket = 'staff';
    } else if (
      isSubFlag === true ||
      isStarterFlag === false ||
      groupNorm.includes('sub') ||
      groupNorm.includes('bench') ||
      groupNorm.includes('yedek') ||
      groupNorm.includes('reserve') ||
      roleNorm === 'yedek' ||
      roleNorm === 'sub'
    ) {
      bucket = 'sub';
    } else if (isStarterFlag === true) {
      bucket = 'starting';
    }

    return {
      player: {
        number: bucket === 'staff' && !number ? roleOrPos : number,
        name: rawName,
        badges,
      },
      bucket,
    };
  }

  return null;
}

function parseLineupPlayers(
  rawList: unknown,
  defaultBucket: LineupBucket = 'starting'
): KtffLineupPlayer[] {
  const parsed = parseJsonValue(rawList);
  if (!Array.isArray(parsed)) return [];
  const players: KtffLineupPlayer[] = [];
  for (const item of parsed) {
    const entry = parseSingleLineupEntry(item, defaultBucket);
    if (entry) players.push(entry.player);
  }
  return players;
}

function parseTeamLineupSide(
  rawSide: unknown,
  teamName: string,
  logoUrl?: string
): KtffTeamLineup {
  const parsed = parseJsonValue(rawSide);
  const starting: KtffLineupPlayer[] = [];
  const substitutes: KtffLineupPlayer[] = [];
  const staff: KtffLineupPlayer[] = [];

  if (Array.isArray(parsed)) {
    for (const item of parsed) {
      const entry = parseSingleLineupEntry(item, 'starting');
      if (!entry) continue;
      if (entry.bucket === 'staff') {
        staff.push(entry.player);
      } else if (entry.bucket === 'sub') {
        substitutes.push(entry.player);
      } else {
        starting.push(entry.player);
      }
    }
  } else if (parsed && typeof parsed === 'object') {
    const sideObj = parsed as RawRow;
    const rawStarting =
      sideObj.starting ??
      sideObj.starters ??
      sideObj.xi ??
      sideObj.ilk11 ??
      sideObj.ilk_11 ??
      sideObj.first11 ??
      sideObj.first_eleven ??
      sideObj.main;
    const rawSubs =
      sideObj.substitutes ??
      sideObj.subs ??
      sideObj.bench ??
      sideObj.yedekler ??
      sideObj.reserves;
    const rawStaff =
      sideObj.staff ??
      sideObj.coaches ??
      sideObj.coach ??
      sideObj.teknik_heyet ??
      sideObj.teknik_ekip;

    starting.push(...parseLineupPlayers(rawStarting, 'starting'));
    substitutes.push(...parseLineupPlayers(rawSubs, 'sub'));
    staff.push(...parseLineupPlayers(rawStaff, 'staff'));

    // Also support { players: [...] } / { squad: [...] } / { kadro: [...] }
    const flatPlayers = parseJsonValue(sideObj.players ?? sideObj.squad ?? sideObj.kadro ?? sideObj.list);
    if (starting.length === 0 && substitutes.length === 0 && Array.isArray(flatPlayers)) {
      for (const item of flatPlayers) {
        const entry = parseSingleLineupEntry(item, 'starting');
        if (!entry) continue;
        if (entry.bucket === 'staff') {
          staff.push(entry.player);
        } else if (entry.bucket === 'sub') {
          substitutes.push(entry.player);
        } else {
          starting.push(entry.player);
        }
      }
    }
  }

  return {
    teamName,
    logoUrl,
    starting,
    substitutes,
    staff,
  };
}

function hasAnyLineupData(team: KtffTeamLineup): boolean {
  return team.starting.length > 0 || team.substitutes.length > 0 || team.staff.length > 0;
}

function parseLineups(
  row: RawRow,
  homeTeam: string,
  awayTeam: string,
  homeLogo?: string,
  awayLogo?: string
): { home: KtffTeamLineup; away: KtffTeamLineup } | undefined {
  const raw = parseJsonValue(row.lineups ?? row.kadrolar);
  let rawHome: unknown;
  let rawAway: unknown;

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as RawRow;
    rawHome = obj.home ?? obj.home_team ?? obj.homeTeam ?? obj.ev_sahibi ?? obj.ev;
    rawAway = obj.away ?? obj.away_team ?? obj.awayTeam ?? obj.deplasman ?? obj.dep;
  }

  if (rawHome === undefined) {
    rawHome = row.home_lineup ?? row.homeLineup;
  }
  if (rawAway === undefined) {
    rawAway = row.away_lineup ?? row.awayLineup;
  }

  const home = parseTeamLineupSide(rawHome, homeTeam, homeLogo);
  const away = parseTeamLineupSide(rawAway, awayTeam, awayLogo);

  if (!hasAnyLineupData(home) && !hasAnyLineupData(away)) {
    return undefined;
  }

  return { home, away };
}

export function mapSupabaseRowToMatch(row: RawRow): KtffMatchItem | null {
  const homeTeam =
    readString(row, [
      'home_team',
      'homeTeam',
      'home_name',
      'homeName',
      'home',
      'ev_sahibi',
      'home_team_name',
    ]) || '';

  const awayTeam =
    readString(row, [
      'away_team',
      'awayTeam',
      'away_name',
      'awayName',
      'away',
      'deplasman',
      'away_team_name',
    ]) || '';

  const rawId = readString(row, ['id', 'match_id', 'matchId', 'match_no', 'matchNo']);
  if (!rawId && !homeTeam && !awayTeam) return null;
  const resolvedHomeTeam = homeTeam || 'Ev Sahibi';
  const resolvedAwayTeam = awayTeam || 'Deplasman';
  const id =
    rawId ||
    `${normalizeText(resolvedHomeTeam)}-${normalizeText(resolvedAwayTeam)}-${readString(row, ['match_date', 'date', 'kickoff_at']) || 'match'}`;

  // Prioritize real home_logo / away_logo URLs from Supabase; otherwise use local real crest if available (or undefined -> Shield icon)
  const rawHomeLogo = readString(row, [
    'home_logo',
    'homeLogo',
    'home_team_logo',
    'homeTeamLogo',
  ]);
  const rawAwayLogo = readString(row, [
    'away_logo',
    'awayLogo',
    'away_team_logo',
    'awayTeamLogo',
  ]);
  const homeLogo =
    (homeTeam ? findKtffTeamLogo(homeTeam) : undefined) || rawHomeLogo || undefined;
  const awayLogo =
    (awayTeam ? findKtffTeamLogo(awayTeam) : undefined) || rawAwayLogo || undefined;

  const rawLeagueName = readString(row, [
    'league_name',
    'leagueName',
    'league',
    'competition',
    'lig',
    'category',
  ]);
  const rawLeagueSlug = readString(row, ['league_slug', 'leagueSlug']);
  const { leagueName, leagueSlug } = resolveLeagueInfo(rawLeagueName, rawLeagueSlug);

  const phase = resolveMatchPhase(row);

  let homeScore = readString(row, [
    'home_score',
    'homeScore',
    'score_home',
    'scoreHome',
    'ev_skor',
  ]);
  let awayScore = readString(row, [
    'away_score',
    'awayScore',
    'score_away',
    'scoreAway',
    'dep_skor',
  ]);

  const rawScoreText = readString(row, ['score_text', 'scoreText', 'score', 'skor']);
  if ((homeScore === undefined || awayScore === undefined) && rawScoreText) {
    const scoreParts = rawScoreText.match(/(\d+)\s*[-:]\s*(\d+)/);
    if (scoreParts) {
      homeScore = homeScore ?? scoreParts[1];
      awayScore = awayScore ?? scoreParts[2];
    }
  }

  let normalizedHomeScore =
    homeScore !== undefined ? homeScore : phase.isLive || phase.isPlayed ? '0' : '';
  let normalizedAwayScore =
    awayScore !== undefined ? awayScore : phase.isLive || phase.isPlayed ? '0' : '';

  const { dateLabel, shortDate, time, kickoffIso } = parseDateAndTime(row);
  const lineups = parseLineups(row, resolvedHomeTeam, resolvedAwayTeam, homeLogo, awayLogo);
  const expectedHomeNum =
    phase.isLive || phase.isPlayed
      ? Number.parseInt(normalizedHomeScore || '0', 10)
      : null;
  const expectedAwayNum =
    phase.isLive || phase.isPlayed
      ? Number.parseInt(normalizedAwayScore || '0', 10)
      : null;
  const events = parseEventsFromRow(row, resolvedHomeTeam, resolvedAwayTeam, {
    expectedHomeScore: expectedHomeNum !== null && Number.isFinite(expectedHomeNum) ? expectedHomeNum : null,
    expectedAwayScore: expectedAwayNum !== null && Number.isFinite(expectedAwayNum) ? expectedAwayNum : null,
    lineups,
  });
  const manualOverride = Boolean(row.manual_override ?? row.manualOverride);

  const getEventBaseMinute = (minuteStr?: string): number => {
    const m = String(minuteStr || '').trim().match(/^(\d{1,3})/);
    return m ? Number.parseInt(m[1], 10) : 0;
  };

  // Defense-in-depth for cup Extra Time matches: if events already include >=91' goal(s)
  // (e.g. 104' 4-5) while stored score is still on the 90-minute score (e.g. 4-4), reconcile cleanly.
  const hasExtraTimeGoal = events.some((ev) => {
    if (ev.type !== 'goal' || isShootoutEvent(ev)) return false;
    const baseMin = getEventBaseMinute(ev.minute);
    return baseMin >= 91 && baseMin <= 135;
  });

  if (!manualOverride && hasExtraTimeGoal && (phase.isLive || phase.isPlayed)) {
    const goalEvents = events.filter((ev) => ev.type === 'goal' && !isShootoutEvent(ev));
    const goalHome = goalEvents.filter((ev) => ev.side === 'home').length;
    const goalAway = goalEvents.filter((ev) => ev.side === 'away').length;
    const curHome = Number.parseInt(normalizedHomeScore || '0', 10) || 0;
    const curAway = Number.parseInt(normalizedAwayScore || '0', 10) || 0;
    if (
      goalHome + goalAway === goalEvents.length &&
      goalHome >= curHome &&
      goalAway >= curAway &&
      (goalHome > curHome || goalAway > curAway)
    ) {
      normalizedHomeScore = String(goalHome);
      normalizedAwayScore = String(goalAway);
    } else {
      const latestEtSnap = [...goalEvents]
        .reverse()
        .find((ev) => {
          const baseHit = String(ev.minute || '').trim().match(/^(\d{1,3})/);
          const baseMin = baseHit ? Number.parseInt(baseHit[1], 10) : 0;
          return baseMin >= 91 && Boolean(ev.scoreSnapshot);
        })?.scoreSnapshot;
      const snapMatch = latestEtSnap?.match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/);
      if (snapMatch) {
        const snapHome = Number.parseInt(snapMatch[1], 10);
        const snapAway = Number.parseInt(snapMatch[2], 10);
        if (
          snapHome >= curHome &&
          snapAway >= curAway &&
          (snapHome > curHome || snapAway > curAway)
        ) {
          normalizedHomeScore = String(snapHome);
          normalizedAwayScore = String(snapAway);
        }
      }
    }
  }

  const shootoutEvents = events.filter((ev) => isShootoutEvent(ev));
  const rawStatusLower = normalizeText(
    readString(row, ['status', 'match_status', 'matchStatus', 'state', 'durum']) || ''
  );

  const explicitPenRaw =
    readString(row, ['penalty_score', 'penaltyScore', 'pen_score']) ||
    phase.statusLabel.match(/pen\.\s*(\d{1,2}\s*[-:]\s*\d{1,2})/i)?.[1];
  const explicitPenMatch = explicitPenRaw?.match(/(\d{1,2})\s*[-:]\s*(\d{1,2})/);

  const inferredPenScore = (() => {
    if (explicitPenMatch) return `${explicitPenMatch[1]} - ${explicitPenMatch[2]}`;
    if (shootoutEvents.length === 0) return undefined;
    let maxH = 0;
    let maxA = 0;
    let hasSnap = false;
    for (const ev of shootoutEvents) {
      const sm = String(ev.scoreSnapshot || '').match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/);
      if (sm) {
        hasSnap = true;
        maxH = Math.max(maxH, Number.parseInt(sm[1], 10));
        maxA = Math.max(maxA, Number.parseInt(sm[2], 10));
      }
    }
    if (hasSnap && (maxH > 0 || maxA > 0)) {
      return `${maxH} - ${maxA}`;
    }
    const tallyH = shootoutEvents.filter(
      (ev) => ev.side === 'home' && !isShootoutMissedEvent(ev)
    ).length;
    const tallyA = shootoutEvents.filter(
      (ev) => ev.side === 'away' && !isShootoutMissedEvent(ev)
    ).length;
    if (tallyH > 0 || tallyA > 0) {
      return `${tallyH} - ${tallyA}`;
    }
    return undefined;
  })();

  const isKnockoutComp = isCupOrKnockoutCompetition(leagueSlug, leagueName);
  const penaltyScoreText = isKnockoutComp ? inferredPenScore : undefined;

  const normalizedPhaseStatus = !isKnockoutComp
    ? phase.isPlayed && /uzt|uzatma|pen\.|penalt/i.test(phase.statusLabel)
      ? 'Maç Sonucu'
      : phase.isHalfTime && /uzt|uzatma/i.test(phase.statusLabel)
        ? 'Devre Arası'
        : phase.isLive && /uzt|uzatma|penalt/i.test(phase.statusLabel)
          ? 'Canlı'
          : phase.statusLabel
    : phase.statusLabel;

  const resolvedStatus = isKnockoutComp
    ? phase.isPlayed && penaltyScoreText && !normalizedPhaseStatus.toLowerCase().includes('pen.')
      ? `Maç Sonucu · Pen. ${penaltyScoreText.replace(/\s+/g, '')}`
      : phase.isPlayed && hasExtraTimeGoal && normalizedPhaseStatus === 'Maç Sonucu'
        ? 'Uzatma Sonucu'
        : normalizedPhaseStatus
    : normalizedPhaseStatus;

  const statusLower = normalizeText(resolvedStatus);
  const hasExtraTimeStatus =
    isKnockoutComp &&
    (hasExtraTimeGoal ||
      statusLower.includes('uzatma') ||
      statusLower.includes('uzt') ||
      statusLower === 'aet' ||
      rawStatusLower.includes('uzatma') ||
      rawStatusLower.includes('uzt') ||
      rawStatusLower === 'aet' ||
      rawStatusLower === 'extra_time');
  const hasPenalties =
    isKnockoutComp &&
    (Boolean(penaltyScoreText) ||
      shootoutEvents.length > 0 ||
      statusLower.includes('pen.') ||
      statusLower.includes('penalt') ||
      rawStatusLower.includes('pen.') ||
      rawStatusLower.includes('penalt'));

  const explicitRegularRaw = isKnockoutComp
    ? readString(row, [
        'regular_score',
        'regularScore',
        'normal_score',
        'normalScore',
        'score_90',
      ])
    : undefined;
  const explicitRegMatch = explicitRegularRaw?.match(/(\d{1,2})\s*[-:]\s*(\d{1,2})/);

  let regularScoreText: string | undefined;
  if (explicitRegMatch) {
    regularScoreText = `${explicitRegMatch[1]} - ${explicitRegMatch[2]}`;
  } else if (isKnockoutComp && (phase.isLive || phase.isPlayed) && (hasExtraTimeStatus || hasPenalties)) {
    const finalHomeNum = Number.parseInt(normalizedHomeScore || '0', 10);
    const finalAwayNum = Number.parseInt(normalizedAwayScore || '0', 10);
    if (!Number.isNaN(finalHomeNum) && !Number.isNaN(finalAwayNum)) {
      const goalEvents = events.filter((ev) => ev.type === 'goal' && !isShootoutEvent(ev));
      const etGoals = goalEvents.filter((ev) => {
        const bm = getEventBaseMinute(ev.minute);
        return bm >= 91 && bm <= 135;
      });
      const regGoals = goalEvents.filter((ev) => {
        const bm = getEventBaseMinute(ev.minute);
        return bm > 0 && bm <= 90;
      });

      if (etGoals.length > 0) {
        const allEtHaveSide = etGoals.every((ev) => ev.side === 'home' || ev.side === 'away');
        const etHome = etGoals.filter((ev) => ev.side === 'home').length;
        const etAway = etGoals.filter((ev) => ev.side === 'away').length;
        if (allEtHaveSide && finalHomeNum >= etHome && finalAwayNum >= etAway) {
          regularScoreText = `${finalHomeNum - etHome} - ${finalAwayNum - etAway}`;
        } else {
          const lastRegSnap = [...regGoals]
            .reverse()
            .map((ev) => ev.scoreSnapshot?.match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/))
            .find((m) => Boolean(m));
          if (lastRegSnap) {
            regularScoreText = `${lastRegSnap[1]} - ${lastRegSnap[2]}`;
          } else if (regGoals.length > 0 && regGoals.every((ev) => ev.side === 'home' || ev.side === 'away')) {
            const rHome = regGoals.filter((ev) => ev.side === 'home').length;
            const rAway = regGoals.filter((ev) => ev.side === 'away').length;
            regularScoreText = `${rHome} - ${rAway}`;
          }
        }
      } else if (finalHomeNum === finalAwayNum) {
        // Tied after 90' & ET (e.g. decided by Penalties)
        regularScoreText = `${finalHomeNum} - ${finalAwayNum}`;
      } else if (regGoals.length > 0 && regGoals.every((ev) => ev.side === 'home' || ev.side === 'away')) {
        const rHome = regGoals.filter((ev) => ev.side === 'home').length;
        const rAway = regGoals.filter((ev) => ev.side === 'away').length;
        if (rHome !== finalHomeNum || rAway !== finalAwayNum) {
          regularScoreText = `${rHome} - ${rAway}`;
        }
      }
    }
  }

  const scoreText =
    phase.isLive || phase.isPlayed
      ? `${normalizedHomeScore} - ${normalizedAwayScore}`
      : rawScoreText || 'vs';

  const officials = parseOfficials(row);
  const halfTimeScore = readString(row, [
    'half_time_score',
    'halfTimeScore',
    'ht_score',
    'htScore',
    'iy_skor',
  ]);
  const { stadium, city } = parseStadiumInfo(row);
  const rawMatchUrl = readString(row, ['match_url', 'matchUrl']);
  const hashWeekMatch = rawMatchUrl?.match(/#(?:hafta|tur)=(\d+)/i);
  const weekFromUrl = hashWeekMatch ? Number.parseInt(hashWeekMatch[1], 10) : undefined;
  const cleanMatchUrl = rawMatchUrl ? rawMatchUrl.split('#')[0] : undefined;
  const week = readNumber(row, ['week', 'round', 'matchday', 'hafta']) ?? weekFromUrl;
  const updatedAt = readString(row, ['updated_at', 'updatedAt']);

  const rawHomeForm = parseJsonValue(row.home_form ?? row.homeForm);
  const rawAwayForm = parseJsonValue(row.away_form ?? row.awayForm);

  // Temporarily hide KTFF Süper Kupa match 25777 while KTFF leaves it stuck as unplayed on 2026-09-03
  if (
    id === '25777' &&
    !phase.isLive &&
    !phase.isPlayed &&
    typeof kickoffIso === 'string' &&
    kickoffIso.startsWith('2026-09-03')
  ) {
    return null;
  }

  return {
    id,
    leagueName,
    leagueSlug,
    dateLabel,
    shortDate,
    time,
    minute: phase.minute,
    status: resolvedStatus,
    isHalfTime: phase.isHalfTime,
    halfTimeScore,
    homeTeam: resolvedHomeTeam,
    homeLogo,
    awayTeam: resolvedAwayTeam,
    awayLogo,
    homeScore: normalizedHomeScore,
    awayScore: normalizedAwayScore,
    scoreText,
    regularScoreText,
    penaltyScoreText,
    isLive: phase.isLive,
    isPlayed: phase.isPlayed,
    matchUrl: cleanMatchUrl,
    week,
    stadium,
    city,
    events,
    referees: officials,
    officials,
    lineups,
    homeForm: Array.isArray(rawHomeForm)
      ? rawHomeForm.filter((x): x is string => typeof x === 'string')
      : undefined,
    awayForm: Array.isArray(rawAwayForm)
      ? rawAwayForm.filter((x): x is string => typeof x === 'string')
      : undefined,
    kickoffIso,
    updatedAt,
    manualOverride: Boolean(row.manual_override ?? row.manualOverride),
  };
}

export function getMatchSortTimestamp(m: KtffMatchItem): number {
  if (m.kickoffIso) {
    const ts = Date.parse(m.kickoffIso);
    if (!Number.isNaN(ts)) return ts;
  }
  if (m.dateLabel) {
    const clean = normalizeText(m.dateLabel);
    const match = clean.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (match) {
      const day = Number.parseInt(match[1], 10);
      const month = TR_MONTH_LOOKUP[match[2]] ?? 0;
      const year = Number.parseInt(match[3], 10);
      const tm = m.time.match(/(\d{1,2}):(\d{2})/);
      const hh = tm ? Number.parseInt(tm[1], 10) : 14;
      const mm = tm ? Number.parseInt(tm[2], 10) : 0;
      return Date.parse(buildCyprusIsoFromLocalParts(year, month + 1, day, hh, mm)) || 0;
    }
    const dotMatch = m.dateLabel.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
    if (dotMatch) {
      const day = Number.parseInt(dotMatch[1], 10);
      const month = Number.parseInt(dotMatch[2], 10) - 1;
      const year = Number.parseInt(dotMatch[3], 10);
      const tm = m.time.match(/(\d{1,2}):(\d{2})/);
      const hh = tm ? Number.parseInt(tm[1], 10) : 14;
      const mm = tm ? Number.parseInt(tm[2], 10) : 0;
      return Date.parse(buildCyprusIsoFromLocalParts(year, month + 1, day, hh, mm)) || 0;
    }
  }
  return 0;
}

export function buildKtffLivePayloadFromMatches(matches: KtffMatchItem[]): KtffLivePayload {
  const liveMatches = matches
    .filter((m) => m.isLive)
    .sort((a, b) => getMatchSortTimestamp(a) - getMatchSortTimestamp(b));

  const staleCutoffMs = Date.now() - 12 * 60 * 60 * 1000;
  const todayMatches = matches
    .filter((m) => {
      if (m.isLive || m.isPlayed) return false;
      const ts = getMatchSortTimestamp(m);
      return ts <= 0 || ts >= staleCutoffMs;
    })
    .sort((a, b) => getMatchSortTimestamp(a) - getMatchSortTimestamp(b));

  const recentResults = matches
    .filter((m) => !m.isLive && m.isPlayed)
    .sort((a, b) => getMatchSortTimestamp(b) - getMatchSortTimestamp(a));

  const nowIso = new Date().toISOString();
  return {
    source: 'supabase',
    publishedAt: nowIso,
    liveMatches,
    todayMatches,
    recentResults,
    fetchedAt: nowIso,
  };
}

export function buildMatchDetailFromMatch(match: KtffMatchItem): KtffMatchDetail {
  const events: KtffMatchTimelineEvent[] = [...(match.events || [])];

  // Add a half-time marker in timeline if match is currently at half-time and no explicit status marker exists
  if (
    match.isHalfTime &&
    !events.some(
      (ev) =>
        ev.type === 'status' &&
        normalizeText(ev.detail || '').includes('devre')
    )
  ) {
    events.push({
      minute: 'İY',
      side: 'neutral',
      type: 'status',
      detail: match.halfTimeScore ? `Devre Arası (${match.halfTimeScore})` : 'Devre Arası',
    });
  }

  const normalizedLineups = (() => {
    const rawLineups = match.lineups as unknown;
    if (rawLineups && typeof rawLineups === 'object') {
      const obj = rawLineups as Record<string, unknown>;
      const home = parseTeamLineupSide(obj.home, match.homeTeam, match.homeLogo);
      const away = parseTeamLineupSide(obj.away, match.awayTeam, match.awayLogo);
      return { home, away };
    }
    return {
      home: {
        teamName: match.homeTeam,
        logoUrl: match.homeLogo,
        starting: [],
        substitutes: [],
        staff: [],
      },
      away: {
        teamName: match.awayTeam,
        logoUrl: match.awayLogo,
        starting: [],
        substitutes: [],
        staff: [],
      },
    };
  })();

  const normalizedOfficials =
    parseOfficials({
      referees: match.referees,
      officials: match.officials,
    } as RawRow) || [];

  const normalizedVenue = parseStadiumInfo({
    stadium: match.stadium,
    city: match.city,
  } as RawRow);

  return {
    id: match.id,
    matchNo: match.id,
    leagueLabel: match.leagueName || 'AKSA Süper Lig',
    dateTimeLabel: [
      match.dateLabel || '',
      isUnknownMatchTime(match.time) ? 'Saati Belirlenecek' : match.time,
    ]
      .filter(Boolean)
      .join(' · '),
    statusLabel:
      match.status ||
      (match.isHalfTime
        ? 'Devre Arası (İY)'
        : match.isLive
          ? match.minute || 'CANLI'
          : match.isPlayed
            ? 'Maç Sonucu'
            : 'Başlamadı'),
    isLive: match.isLive,
    isPlayed: match.isPlayed,
    homeTeam: match.homeTeam,
    homeLogo: match.homeLogo,
    awayTeam: match.awayTeam,
    awayLogo: match.awayLogo,
    homeScore: match.homeScore || (match.isLive || match.isPlayed ? '0' : ''),
    awayScore: match.awayScore || (match.isLive || match.isPlayed ? '0' : ''),
    scoreText: match.scoreText,
    regularScoreText: match.regularScoreText,
    penaltyScoreText: match.penaltyScoreText,
    homeForm: match.homeForm || [],
    awayForm: match.awayForm || [],
    events,
    lineups: normalizedLineups,
    officials: normalizedOfficials,
    venue: normalizedVenue.stadium
      ? {
          stadium: normalizedVenue.stadium,
          city: normalizedVenue.city,
        }
      : undefined,
    fetchedAt: match.updatedAt || new Date().toISOString(),
  };
}

function isMatchEligibleForStandings(m: KtffMatchItem): boolean {
  const statusNorm = normalizeText(m.status || '');
  // Explicitly exclude scheduled / unplayed ("Programda", "Başlamadı", etc.)
  if (
    statusNorm === 'programda' ||
    statusNorm === 'baslamadi' ||
    statusNorm === 'bekliyor' ||
    statusNorm === 'ertelendi' ||
    statusNorm === 'iptal edildi'
  ) {
    return false;
  }

  // Only count "Maç Sonucu", "Canlı", or "Devre Arası" matches
  const eligiblePhase =
    m.isPlayed ||
    m.isLive ||
    Boolean(m.isHalfTime) ||
    statusNorm.includes('mac sonucu') ||
    statusNorm.includes('canli') ||
    statusNorm.includes('devre arasi');

  if (!eligiblePhase) return false;

  // Exclude rows with missing/placeholder team names
  const homeNorm = normalizeText(m.homeTeam || '');
  const awayNorm = normalizeText(m.awayTeam || '');
  if (!homeNorm || !awayNorm || homeNorm === 'ev sahibi' || awayNorm === 'deplasman') {
    return false;
  }

  return true;
}

export function computeStandingsFromMatches(matches: KtffMatchItem[]): KtffStandingRow[] {
  const table = new Map<
    string,
    {
      team: string;
      logoUrl?: string;
      played: number;
      won: number;
      drawn: number;
      lost: number;
      gf: number;
      ga: number;
      points: number;
    }
  >();

  const ensureTeam = (name: string, logoUrl?: string) => {
    const key = normalizeText(name);
    let entry = table.get(key);
    if (!entry) {
      entry = {
        team: name,
        logoUrl: findKtffTeamLogo(name) || logoUrl,
        played: 0,
        won: 0,
        drawn: 0,
        lost: 0,
        gf: 0,
        ga: 0,
        points: 0,
      };
      table.set(key, entry);
    } else if (!entry.logoUrl && logoUrl) {
      entry.logoUrl = logoUrl;
    }
    return entry;
  };

  for (const m of matches) {
    // Only include "Maç Sonucu", "Canlı", or "Devre Arası" matches — exclude "Programda"
    if (!isMatchEligibleForStandings(m)) continue;

    const hs = Number.parseInt(m.homeScore, 10);
    const as = Number.parseInt(m.awayScore, 10);
    if (Number.isNaN(hs) || Number.isNaN(as)) continue;

    const home = ensureTeam(m.homeTeam, m.homeLogo);
    const away = ensureTeam(m.awayTeam, m.awayLogo);

    home.played += 1;
    away.played += 1;
    home.gf += hs;
    home.ga += as;
    away.gf += as;
    away.ga += hs;

    if (hs > as) {
      home.won += 1;
      home.points += 3;
      away.lost += 1;
    } else if (hs < as) {
      away.won += 1;
      away.points += 3;
      home.lost += 1;
    } else {
      home.drawn += 1;
      home.points += 1;
      away.drawn += 1;
      away.points += 1;
    }
  }

  return Array.from(table.values())
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      const gdDiff = b.gf - b.ga - (a.gf - a.ga);
      if (gdDiff !== 0) return gdDiff;
      if (b.gf !== a.gf) return b.gf - a.gf;
      return a.team.localeCompare(b.team, 'tr');
    })
    .map((entry, idx) => {
      const diff = entry.gf - entry.ga;
      return {
        rank: idx + 1,
        team: entry.team,
        logoUrl: entry.logoUrl,
        played: entry.played,
        won: entry.won,
        drawn: entry.drawn,
        lost: entry.lost,
        gf: entry.gf,
        ga: entry.ga,
        gd: diff > 0 ? `+${diff}` : String(diff),
        points: entry.points,
      };
    });
}

// Omit heavy JSON blobs (`lineups`, `referees`) from list & live poll queries;
// `KtffMatchDetailModal` fetches them on demand via `fetchMatchByIdFromSupabase(id)`.
const MATCH_LIST_SELECT_COLUMNS =
  'id,league,league_slug,home_team,away_team,home_logo,away_logo,home_score,away_score,status,minute,is_half_time,half_time_score,match_time,stadium,match_url,events,manual_override,updated_at';
const MATCH_LIST_SELECT_COLUMNS_LEGACY =
  'id,league,league_slug,home_team,away_team,home_logo,away_logo,home_score,away_score,status,minute,is_half_time,half_time_score,match_time,stadium,match_url,events,updated_at';

function isUnknownColumnError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = (error.code || '').toUpperCase();
  const msg = (error.message || '').toLowerCase();
  return code === '42703' || code === 'PGRST204' || msg.includes('column') || msg.includes('schema cache');
}

function getFixtureDedupeDateKey(m: KtffMatchItem): string {
  if (m.kickoffIso) {
    const ms = Date.parse(m.kickoffIso);
    if (Number.isFinite(ms)) {
      const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Nicosia',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(ms));
      if (/^\d{4}-\d{2}-\d{2}$/.test(parts)) return parts;
    }
  }
  if (m.dateLabel) {
    const clean = normalizeText(m.dateLabel);
    const trHit = clean.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
    if (trHit) {
      const month = TR_MONTH_LOOKUP[trHit[2]];
      if (month !== undefined) {
        return `${trHit[3]}-${String(month + 1).padStart(2, '0')}-${trHit[1].padStart(2, '0')}`;
      }
    }
    const dotHit = m.dateLabel.match(/(\d{1,2})[./](\d{1,2})[./](\d{4})/);
    if (dotHit) {
      return `${dotHit[3]}-${dotHit[2].padStart(2, '0')}-${dotHit[1].padStart(2, '0')}`;
    }
  }
  return '';
}

function scoreMatchRichness(m: KtffMatchItem): number {
  let score = 0;
  if (/^\d+$/.test(String(m.id || '').trim())) score += 1000;
  if (m.matchUrl) score += 200;
  if (m.events && m.events.length > 0) score += 20 + Math.min(m.events.length * 5, 120);
  if (m.lineups && ((m.lineups.home?.starting?.length || 0) + (m.lineups.away?.starting?.length || 0) > 0)) {
    score += 80;
  }
  if (m.referees && m.referees.length > 0) score += 30;
  if (m.stadium && !/^belirtilmedi$/i.test(m.stadium.trim())) score += 15;
  if (m.isPlayed) score += 40;
  else if (m.isLive) score += 35;
  if (m.halfTimeScore) score += 10;
  return score;
}

/**
 * Deduplicates duplicate fixture rows that represent the exact same match on the same Cyprus date
 * (for example, when KTFF URL structure changes and a synthetic slug row coexists with the canonical numeric match ID row).
 * Always keeps the canonical numeric ID / richer row while merging fresher score/status updates if needed.
 */
export function deduplicateMatchesByFixture(matches: KtffMatchItem[]): KtffMatchItem[] {
  if (matches.length <= 1) return matches;
  const byFixtureKey = new Map<string, KtffMatchItem>();
  const order: string[] = [];

  for (const item of matches) {
    const dateKey = getFixtureDedupeDateKey(item);
    const leagueKey = normalizeText(item.leagueSlug || item.leagueName || '');
    const homeKey = normalizeText(item.homeTeam || '');
    const awayKey = normalizeText(item.awayTeam || '');
    if (!dateKey || !leagueKey || !homeKey || !awayKey) {
      const uniqueKey = `__id__:${item.id}`;
      byFixtureKey.set(uniqueKey, item);
      order.push(uniqueKey);
      continue;
    }

    const fixtureKey = `${leagueKey}|${homeKey}|${awayKey}|${dateKey}`;
    const existing = byFixtureKey.get(fixtureKey);
    if (!existing) {
      byFixtureKey.set(fixtureKey, item);
      order.push(fixtureKey);
      continue;
    }

    const existingScore = scoreMatchRichness(existing);
    const itemScore = scoreMatchRichness(item);
    const primary = existingScore >= itemScore ? existing : item;
    const secondary = existingScore >= itemScore ? item : existing;

    // If the secondary row has a newer played/live result (e.g. primary numeric row stayed 'Programda' while slug duplicate got final score),
    // carry over the fresher score/status while keeping the canonical numeric ID & rich metadata.
    const secondaryHasFresherResult =
      (!primary.isPlayed && secondary.isPlayed) ||
      (!primary.isPlayed && !primary.isLive && secondary.isLive);

    const merged: KtffMatchItem = {
      ...primary,
      ...(secondaryHasFresherResult
        ? {
            homeScore: secondary.homeScore,
            awayScore: secondary.awayScore,
            scoreText: secondary.scoreText,
            status: secondary.status,
            minute: secondary.minute,
            isLive: secondary.isLive,
            isPlayed: secondary.isPlayed,
            isHalfTime: secondary.isHalfTime,
            halfTimeScore: primary.halfTimeScore || secondary.halfTimeScore,
            updatedAt: secondary.updatedAt || primary.updatedAt,
          }
        : {}),
      events:
        (primary.events?.length || 0) >= (secondary.events?.length || 0)
          ? primary.events
          : secondary.events,
      lineups: primary.lineups ?? secondary.lineups,
      referees:
        (primary.referees?.length || 0) >= (secondary.referees?.length || 0)
          ? primary.referees
          : secondary.referees,
      officials:
        (primary.officials?.length || 0) >= (secondary.officials?.length || 0)
          ? primary.officials
          : secondary.officials,
      stadium: primary.stadium || secondary.stadium,
      matchUrl: primary.matchUrl || secondary.matchUrl,
      week: primary.week ?? secondary.week,
    };
    byFixtureKey.set(fixtureKey, merged);
  }

  return order.map((k) => byFixtureKey.get(k)!).filter(Boolean);
}

export async function fetchMatchesFromSupabase(): Promise<KtffMatchItem[]> {
  if (isSupabaseQuotaCoolingDown()) {
    throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
  }

  const PAGE_SIZE = 1000;
  const allRows: RawRow[] = [];
  let selectCols = MATCH_LIST_SELECT_COLUMNS;

  for (let from = 0; from < 10000; from += PAGE_SIZE) {
    let { data, error } = await supabase
      .from('matches')
      .select(selectCols)
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);

    if (error && selectCols !== '*' && isUnknownColumnError(error)) {
      selectCols =
        selectCols === MATCH_LIST_SELECT_COLUMNS && /manual_override/i.test(error.message || '')
          ? MATCH_LIST_SELECT_COLUMNS_LEGACY
          : '*';
      const retry = await supabase
        .from('matches')
        .select(selectCols)
        .order('id', { ascending: true })
        .range(from, from + PAGE_SIZE - 1);
      data = retry.data;
      error = retry.error;
    }

    if (error) {
      if (isSupabaseQuotaError(error)) {
        reportSupabaseQuotaExceeded('matches');
        throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
      }
      console.warn('[Supabase matches] Okuma hatası:', error);
      if (error.code === '42501') {
        throw new Error(
          'Supabase "matches" tablosu için anonim okuma izni (SELECT / RLS) gerekiyor. Supabase SQL Editor üzerinden "GRANT SELECT ON public.matches TO anon;" komutunu çalıştırın.'
        );
      }
      throw new Error(error.message || 'Supabase matches verisi okunamadı.');
    }
    if (!Array.isArray(data) || data.length === 0) break;

    for (const row of data) {
      if (row && typeof row === 'object') {
        allRows.push(row as RawRow);
      }
    }
    if (data.length < PAGE_SIZE) break;
  }

  resetSupabaseQuotaCooldown();
  const mapped: KtffMatchItem[] = [];
  for (const row of allRows) {
    const item = mapSupabaseRowToMatch(row);
    if (item) mapped.push(item);
  }

  return deduplicateMatchesByFixture(mapped);
}

/**
 * Lightweight active-window poll: downloads only matches updated recently, currently live,
 * or within a +/- 18-hour kickoff window (~10-40 slim rows instead of ~2,000 full-season rows).
 */
export async function fetchActiveWindowMatchesFromSupabase(): Promise<KtffMatchItem[]> {
  if (isSupabaseQuotaCoolingDown()) {
    throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
  }

  const now = Date.now();
  const updatedSinceIso = new Date(now - 6 * 60 * 60 * 1000).toISOString();
  const windowStartIso = new Date(now - 18 * 60 * 60 * 1000).toISOString();
  const windowEndIso = new Date(now + 18 * 60 * 60 * 1000).toISOString();
  const filterExpr = `updated_at.gte.${updatedSinceIso},and(match_time.gte.${windowStartIso},match_time.lte.${windowEndIso}),status.eq.Canlı,status.eq.Devre Arası`;

  let selectCols = MATCH_LIST_SELECT_COLUMNS;
  let { data, error } = await supabase
    .from('matches')
    .select(selectCols)
    .or(filterExpr)
    .order('id', { ascending: true })
    .limit(400);

  if (error && selectCols !== '*' && isUnknownColumnError(error)) {
    selectCols =
      selectCols === MATCH_LIST_SELECT_COLUMNS && /manual_override/i.test(error.message || '')
        ? MATCH_LIST_SELECT_COLUMNS_LEGACY
        : '*';
    const retry = await supabase
      .from('matches')
      .select(selectCols)
      .or(filterExpr)
      .order('id', { ascending: true })
      .limit(400);
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('matches');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    throw new Error(error.message || 'Aktif maç verisi okunamadı.');
  }

  resetSupabaseQuotaCooldown();
  const mapped: KtffMatchItem[] = [];
  for (const row of data || []) {
    if (row && typeof row === 'object') {
      const item = mapSupabaseRowToMatch(row as RawRow);
      if (item) mapped.push(item);
    }
  }
  return deduplicateMatchesByFixture(mapped);
}

export function mergeMatchesById(
  current: KtffMatchItem[],
  updates: KtffMatchItem[]
): KtffMatchItem[] {
  if (updates.length === 0) return current;
  const next = [...current];
  const indexById = new Map<string, number>();
  for (let i = 0; i < next.length; i += 1) {
    indexById.set(next[i].id, i);
  }
  for (const item of updates) {
    const idx = indexById.get(item.id);
    if (idx !== undefined) {
      const prev = next[idx];
      next[idx] = {
        ...item,
        // Preserve already-fetched detail blobs in memory if present
        lineups: item.lineups ?? prev.lineups,
        referees: item.referees ?? prev.referees,
        officials: item.officials ?? prev.officials,
      };
    } else {
      indexById.set(item.id, next.length);
      next.push(item);
    }
  }
  return deduplicateMatchesByFixture(next);
}

export async function fetchMatchByIdFromSupabase(matchId: string): Promise<KtffMatchItem | null> {
  if (isSupabaseQuotaCoolingDown()) return null;
  try {
    const { data, error } = await supabase
      .from('matches')
      .select('*')
      .eq('id', matchId)
      .maybeSingle();

    if (error) {
      if (isSupabaseQuotaError(error)) {
        reportSupabaseQuotaExceeded('matches');
        return null;
      }
      console.warn(`[Supabase matches] Maç #${matchId} okuma hatası:`, error);
      return null;
    }
    if (!data || typeof data !== 'object') {
      return null;
    }
    resetSupabaseQuotaCooldown();
    return mapSupabaseRowToMatch(data as RawRow);
  } catch (err) {
    if (isSupabaseQuotaError(err)) {
      reportSupabaseQuotaExceeded('matches');
      return null;
    }
    console.warn(`[Supabase matches] Maç #${matchId} beklenmeyen hata:`, err);
    return null;
  }
}

export function applyRealtimeMatchChange(
  current: KtffMatchItem[],
  payload: RealtimePostgresChangesPayload<RawRow>
): KtffMatchItem[] {
  if (payload.eventType === 'DELETE') {
    const oldRow = payload.old as RawRow | null;
    const removedId = oldRow
      ? readString(oldRow, ['id', 'match_id', 'matchId', 'match_no'])
      : undefined;
    if (!removedId) return current;
    return current.filter((m) => m.id !== removedId);
  }

  const nextRow = payload.new as RawRow | null;
  if (!nextRow) return current;
  const mapped = mapSupabaseRowToMatch(nextRow);
  if (!mapped) return current;

  const idx = current.findIndex((m) => m.id === mapped.id);
  if (idx >= 0) {
    const copy = [...current];
    copy[idx] = mapped;
    return copy;
  }
  return [mapped, ...current];
}

export function applyRealtimeMatchBatch(
  current: KtffMatchItem[],
  payloads: Array<RealtimePostgresChangesPayload<RawRow>>
): KtffMatchItem[] {
  if (payloads.length === 0) return current;
  if (payloads.length === 1) return applyRealtimeMatchChange(current, payloads[0]);

  const indexById = new Map<string, number>();
  const next = [...current];
  for (let i = 0; i < next.length; i += 1) {
    indexById.set(next[i].id, i);
  }

  let mutated = false;
  const removedIds = new Set<string>();

  for (const payload of payloads) {
    if (payload.eventType === 'DELETE') {
      const oldRow = payload.old as RawRow | null;
      const removedId = oldRow
        ? readString(oldRow, ['id', 'match_id', 'matchId', 'match_no'])
        : undefined;
      if (removedId) {
        removedIds.add(removedId);
        mutated = true;
      }
      continue;
    }

    const nextRow = payload.new as RawRow | null;
    if (!nextRow) continue;
    const mapped = mapSupabaseRowToMatch(nextRow);
    if (!mapped) continue;

    removedIds.delete(mapped.id);
    const existingIdx = indexById.get(mapped.id);
    if (existingIdx !== undefined) {
      next[existingIdx] = mapped;
      mutated = true;
    } else {
      indexById.set(mapped.id, next.length);
      next.unshift(mapped);
      // Rebuild index positions after unshift if further inserts occur
      for (let i = 0; i < next.length; i += 1) {
        indexById.set(next[i].id, i);
      }
      mutated = true;
    }
  }

  if (!mutated) return current;
  return removedIds.size > 0 ? next.filter((m) => !removedIds.has(m.id)) : next;
}

export function subscribeToMatchesRealtime(
  onChange: (payload: RealtimePostgresChangesPayload<RawRow>) => void
): () => void {
  const channel = supabase
    .channel('matches')
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'matches',
      },
      (payload) => {
        onChange(payload as RealtimePostgresChangesPayload<RawRow>);
      }
    )
    .subscribe((status, err) => {
      if (err) {
        console.warn('[Supabase realtime matches] Kanal durumu:', status, err);
      }
    });

  return () => {
    void supabase.removeChannel(channel);
  };
}

function isMissingTableError(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  const code = error.code || '';
  const msg = (error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    code === 'PGRST204' ||
    msg.includes('does not exist') ||
    msg.includes('could not find the table')
  );
}

export async function fetchLeaguesFromSupabase(): Promise<KtffLeagueOption[]> {
  if (isSupabaseQuotaCoolingDown()) return [];
  try {
    const { data, error } = await supabase
      .from('leagues')
      .select('*')
      .order('display_order', { ascending: true });

    if (error) {
      if (isSupabaseQuotaError(error)) {
        reportSupabaseQuotaExceeded('leagues');
        return [];
      }
      if (!isMissingTableError(error)) {
        console.warn('[Supabase leagues] Okuma hatası:', error);
      }
      return [];
    }
    if (!Array.isArray(data)) return [];
    resetSupabaseQuotaCooldown();

    const result: KtffLeagueOption[] = [];
    for (const raw of data) {
      if (!raw || typeof raw !== 'object') continue;
      const row = raw as RawRow;
      const isActive = readBoolean(row, ['is_active', 'isActive']);
      if (isActive === false) continue;

      const slug = readString(row, ['slug', 'league_slug', 'id']);
      const name = readString(row, ['name', 'league_name', 'title']);
      if (!slug || !name) continue;
      const shortName = readString(row, ['short_name', 'shortName']) || name;
      result.push({ slug, name, shortName });
    }
    return result;
  } catch (err) {
    if (isSupabaseQuotaError(err)) {
      reportSupabaseQuotaExceeded('leagues');
      return [];
    }
    console.warn('[Supabase leagues] Beklenmeyen hata:', err);
    return [];
  }
}

export async function fetchStandingsFromSupabase(): Promise<Record<string, KtffStandingRow[]>> {
  if (isSupabaseQuotaCoolingDown()) return {};
  try {
    const { data, error } = await supabase
      .from('standings')
      .select('*')
      .order('rank', { ascending: true });

    if (error) {
      if (isSupabaseQuotaError(error)) {
        reportSupabaseQuotaExceeded('standings');
        return {};
      }
      if (!isMissingTableError(error)) {
        console.warn('[Supabase standings] Okuma hatası:', error);
      }
      return {};
    }
    if (!Array.isArray(data)) return {};
    resetSupabaseQuotaCooldown();

    const grouped: Record<string, KtffStandingRow[]> = {};
    for (const raw of data) {
      if (!raw || typeof raw !== 'object') continue;
      const row = raw as RawRow;
      const rawLeagueSlug = readString(row, ['league_slug', 'leagueSlug']);
      const rawLeagueName = readString(row, ['league_name', 'leagueName']);
      const { leagueSlug } = resolveLeagueInfo(rawLeagueName, rawLeagueSlug);

      const team = readString(row, ['team', 'team_name', 'teamName', 'club']);
      if (!team) continue;

      const played = readNumber(row, ['played', 'o']) ?? 0;
      const won = readNumber(row, ['won', 'g']) ?? 0;
      const drawn = readNumber(row, ['drawn', 'b']) ?? 0;
      const lost = readNumber(row, ['lost', 'm']) ?? 0;
      const gf = readNumber(row, ['gf', 'a', 'goals_for']) ?? 0;
      const ga = readNumber(row, ['ga', 'y', 'goals_against']) ?? 0;
      const diff = gf - ga;
      const gd = readString(row, ['gd', 'av']) || (diff > 0 ? `+${diff}` : String(diff));
      const points = readNumber(row, ['points', 'p', 'pts']) ?? 0;
      const rank = readNumber(row, ['rank', 'pos', 'sira']) ?? 0;
      const rawLogo = readString(row, ['logo_url', 'logoUrl']);

      if (!grouped[leagueSlug]) grouped[leagueSlug] = [];
      grouped[leagueSlug].push({
        rank,
        team,
        logoUrl: findKtffTeamLogo(team) || rawLogo,
        played,
        won,
        drawn,
        lost,
        gf,
        ga,
        gd,
        points,
        zoneColor: readString(row, ['zone_color', 'zoneColor']),
      });
    }

    for (const slug of Object.keys(grouped)) {
      grouped[slug] = grouped[slug]
        .sort((a, b) => {
          if (a.rank && b.rank && a.rank !== b.rank) return a.rank - b.rank;
          if (b.points !== a.points) return b.points - a.points;
          return b.gf - b.ga - (a.gf - a.ga);
        })
        .map((r, idx) => ({ ...r, rank: r.rank || idx + 1 }));
    }

    return grouped;
  } catch (err) {
    if (isSupabaseQuotaError(err)) {
      reportSupabaseQuotaExceeded('standings');
      return {};
    }
    console.warn('[Supabase standings] Beklenmeyen hata:', err);
    return {};
  }
}

export async function fetchTopScorersFromSupabase(): Promise<Record<string, KtffTopScorerRow[]>> {
  if (isSupabaseQuotaCoolingDown()) return {};
  try {
    const { data, error } = await supabase
      .from('top_scorers')
      .select('*')
      .order('goals', { ascending: false })
      .order('rank', { ascending: true });

    if (error) {
      if (isSupabaseQuotaError(error)) {
        reportSupabaseQuotaExceeded('top_scorers');
        return {};
      }
      if (!isMissingTableError(error)) {
        console.warn('[Supabase top_scorers] Okuma hatası:', error);
      }
      return {};
    }
    if (!Array.isArray(data)) return {};
    resetSupabaseQuotaCooldown();

    const grouped: Record<string, KtffTopScorerRow[]> = {};
    for (const raw of data) {
      if (!raw || typeof raw !== 'object') continue;
      const row = raw as RawRow;
      const rawLeagueSlug = readString(row, ['league_slug', 'leagueSlug']);
      const rawLeagueName = readString(row, ['league_name', 'leagueName']);
      const { leagueSlug, leagueName } = resolveLeagueInfo(rawLeagueName, rawLeagueSlug);

      const playerName = readString(row, ['player_name', 'playerName', 'player', 'oyuncu']);
      const teamName = readString(row, ['team_name', 'teamName', 'team', 'club', 'takim']) || '';
      if (!playerName) continue;

      const goals = readNumber(row, ['goals', 'gol']) ?? 0;
      const penalties = readNumber(row, ['penalties', 'pen', 'penalti']);
      const matchesPlayed = readNumber(row, ['matches_played', 'matchesPlayed', 'played']);
      const rank = readNumber(row, ['rank', 'sira']) ?? 0;
      const rawLogo = readString(row, ['team_logo', 'teamLogo', 'logo_url']);
      const id =
        readString(row, ['id']) ||
        `${leagueSlug}_${normalizeText(playerName)}_${normalizeText(teamName)}`;

      if (!grouped[leagueSlug]) grouped[leagueSlug] = [];
      grouped[leagueSlug].push({
        id,
        leagueSlug,
        leagueName,
        rank,
        playerName,
        teamName,
        teamLogo: (teamName ? findKtffTeamLogo(teamName) : undefined) || rawLogo,
        goals,
        penalties,
        matchesPlayed,
      });
    }

    for (const slug of Object.keys(grouped)) {
      grouped[slug] = grouped[slug]
        .sort((a, b) => {
          if (b.goals !== a.goals) return b.goals - a.goals;
          if (a.rank && b.rank && a.rank !== b.rank) return a.rank - b.rank;
          return a.playerName.localeCompare(b.playerName, 'tr');
        })
        .map((row, idx) => ({ ...row, rank: idx + 1 }));
    }

    return grouped;
  } catch (err) {
    if (isSupabaseQuotaError(err)) {
      reportSupabaseQuotaExceeded('top_scorers');
      return {};
    }
    console.warn('[Supabase top_scorers] Beklenmeyen hata:', err);
    return {};
  }
}

export function subscribeToKtffExtraTablesRealtime(onRefreshTables: () => void): () => void {
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  const triggerDebounced = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      onRefreshTables();
    }, 600);
  };

  const channel = supabase
    .channel('ktff-extra-tables')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'leagues' }, triggerDebounced)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'standings' }, triggerDebounced)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'top_scorers' }, triggerDebounced)
    .subscribe((status, err) => {
      if (err) {
        console.warn('[Supabase realtime ktff-extra-tables] Kanal durumu:', status, err);
      }
    });

  return () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    void supabase.removeChannel(channel);
  };
}

export interface ServerMatchNotificationLog {
  eventKey: string;
  matchId: string;
  eventType: string;
  sentAt: string;
}

export function getSupabaseConnectionConfig(): { url: string; anonKey: string } | null {
  const clientAny = supabase as unknown as {
    supabaseUrl?: string;
    supabaseKey?: string;
  };
  if (
    typeof clientAny.supabaseUrl === 'string' &&
    clientAny.supabaseUrl &&
    typeof clientAny.supabaseKey === 'string' &&
    clientAny.supabaseKey
  ) {
    return { url: clientAny.supabaseUrl, anonKey: clientAny.supabaseKey };
  }
  return null;
}

export async function fetchRecentNotificationLogsFromSupabase(
  matchIds?: string[]
): Promise<ServerMatchNotificationLog[]> {
  if (isSupabaseQuotaCoolingDown()) return [];
  try {
    const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const cleanIds = Array.from(new Set((matchIds || []).filter(Boolean)));

    const mapRows = (data: unknown): ServerMatchNotificationLog[] => {
      if (!Array.isArray(data)) return [];
      return data
        .map((row) => {
          const r = row as RawRow;
          const eventKey = readString(r, ['event_key', 'eventKey']);
          const matchId = readString(r, ['match_id', 'matchId']);
          const eventType = readString(r, ['event_type', 'eventType']) || '';
          const sentAt = readString(r, ['sent_at', 'sentAt']) || '';
          if (!eventKey || !matchId) return null;
          return { eventKey, matchId, eventType, sentAt };
        })
        .filter((x): x is ServerMatchNotificationLog => x !== null);
    };

    if (cleanIds.length > 0 && cleanIds.length <= 160) {
      const chunks: string[][] = [];
      for (let i = 0; i < cleanIds.length; i += 40) {
        chunks.push(cleanIds.slice(i, i + 40));
      }
      const results = await Promise.all(
        chunks.map(async (chunk) => {
          const { data, error } = await supabase
            .from('match_notification_logs')
            .select('event_key, match_id, event_type, sent_at')
            .gte('sent_at', sinceIso)
            .in('match_id', chunk)
            .order('sent_at', { ascending: false })
            .limit(200);
          return error ? [] : mapRows(data);
        })
      );
      return results.flat();
    }

    const { data, error } = await supabase
      .from('match_notification_logs')
      .select('event_key, match_id, event_type, sent_at')
      .gte('sent_at', sinceIso)
      .order('sent_at', { ascending: false })
      .limit(500);

    if (error) {
      return [];
    }

    return mapRows(data);
  } catch {
    return [];
  }
}

export function subscribeToNotificationLogsRealtime(
  onLog: (log: ServerMatchNotificationLog) => void
): () => void {
  const channel = supabase
    .channel('ktff-match-notification-logs')
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'match_notification_logs' },
      (payload) => {
        const row = payload.new as RawRow | null;
        if (!row) return;
        const eventKey = readString(row, ['event_key', 'eventKey']);
        const matchId = readString(row, ['match_id', 'matchId']);
        const eventType = readString(row, ['event_type', 'eventType']) || '';
        const sentAt = readString(row, ['sent_at', 'sentAt']) || new Date().toISOString();
        if (eventKey && matchId) {
          onLog({ eventKey, matchId, eventType, sentAt });
        }
      }
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}

export type AdminManualMatchPhase = 'Programda' | 'Canlı' | 'Devre Arası' | 'Maç Sonucu';

export const MISSING_MANUAL_MATCH_RLS_PREFIX = 'MISSING_MANUAL_MATCH_RLS:';

export async function saveManualMatchOverrideInSupabase(params: {
  matchId: string;
  homeScore: number | null;
  awayScore: number | null;
  phase: AdminManualMatchPhase;
  minute?: string;
  halfTimeScore?: string;
}): Promise<void> {
  const { matchId, homeScore, awayScore, phase, minute, halfTimeScore } = params;
  const nowIso = new Date().toISOString();
  const isHalfTime = phase === 'Devre Arası';
  const resolvedMinute =
    phase === 'Devre Arası'
      ? 'İY'
      : phase === 'Maç Sonucu'
        ? 'MS'
        : phase === 'Programda'
          ? null
          : minute?.trim() || 'CANLI';

  const basePayload: Record<string, unknown> = {
    home_score: homeScore,
    away_score: awayScore,
    status: phase,
    minute: resolvedMinute,
    is_half_time: isHalfTime,
    half_time_score: halfTimeScore?.trim() ? halfTimeScore.trim() : null,
    updated_at: nowIso,
  };

  const fullPayload = {
    ...basePayload,
    manual_override: true,
    manual_override_at: nowIso,
  };

  let { error } = await supabase.from('matches').update(fullPayload).eq('id', matchId);
  if (error && /manual_override/i.test(error.message || '')) {
    const retry = await supabase.from('matches').update(basePayload).eq('id', matchId);
    error = retry.error;
  }

  if (error) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('matches');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    const msg = error.message || '';
    if (/permission|policy|rls|denied|42501/i.test(msg)) {
      throw new Error(
        `${MISSING_MANUAL_MATCH_RLS_PREFIX} Maç düzenleme yetkisi (admin RLS) henüz SQL Editor'de tanımlanmamış.`
      );
    }
    throw new Error(msg || 'Maç durumu güncellenemedi.');
  }
}

export async function clearManualMatchOverrideInSupabase(matchId: string): Promise<void> {
  const nowIso = new Date().toISOString();
  const { error } = await supabase
    .from('matches')
    .update({
      manual_override: false,
      manual_override_at: null,
      updated_at: nowIso,
    })
    .eq('id', matchId);

  if (error && !/manual_override/i.test(error.message || '')) {
    if (isSupabaseQuotaError(error)) {
      reportSupabaseQuotaExceeded('matches');
      throw new SupabaseQuotaError(getSupabaseQuotaErrorMessage());
    }
    const msg = error.message || '';
    if (/permission|policy|rls|denied|42501/i.test(msg)) {
      throw new Error(
        `${MISSING_MANUAL_MATCH_RLS_PREFIX} Maç düzenleme yetkisi (admin RLS) henüz SQL Editor'de tanımlanmamış.`
      );
    }
    throw new Error(msg || 'Manuel kilit kaldırılamadı.');
  }
}
