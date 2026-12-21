import rawVenues from '../data/ktffVenues.json';
import type { KtffMatchDetail, KtffMatchItem } from '../types';

export interface KtffVenueEntry {
  name: string;
  city: string;
  capacity?: string;
  season?: string;
  clubs?: string[];
}

export interface ResolvedKtffVenue {
  stadium: string;
  city?: string;
  capacity?: string;
  googleMapsUrl: string;
  isConfirmedFixtureVenue: boolean;
  sourceLabel: 'ktff-fixture' | 'ktff-club-registry' | 'recent-home-fixture';
}

const KTFF_VENUES = rawVenues as KtffVenueEntry[];

function foldTr(raw?: string): string {
  if (!raw) return '';
  return raw
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeClubName(raw?: string): string {
  return foldTr(raw)
    .replace(/\b(a2|u17|u21|sk|tsk|gsk|ak|ask|sd|dsk|gbsk|kosk|hosk|hsk|shsk|tcbsk|iysk|ysk|kskk|sgsk|biask|gsd|ksk|kvsd|sad|skd|fk)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isInvalidStadiumPlaceholder(stadium?: string): boolean {
  if (!stadium) return true;
  const n = foldTr(stadium);
  if (!n || n.length < 3) return true;
  return (
    n === 'belirtilmedi' ||
    n === 'belirlenmedi' ||
    n === 'belirlenecek' ||
    n.includes('bos saha') ||
    /^bay\b/.test(n)
  );
}

export function formatCityDisplay(city?: string): string | undefined {
  if (!city) return undefined;
  const clean = city.trim();
  if (!clean) return undefined;
  return clean
    .split(/\s+/)
    .map((w) => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1).toLocaleLowerCase('tr-TR'))
    .join(' ');
}

export function buildGoogleMapsStadiumUrl(stadium: string, city?: string): string {
  const cleanStadium = stadium.trim();
  const cleanCity = formatCityDisplay(city);
  const foldedStadium = foldTr(cleanStadium);
  const foldedCity = foldTr(cleanCity);

  const parts = [cleanStadium];
  if (cleanCity && foldedCity && !foldedStadium.includes(foldedCity)) {
    parts.push(cleanCity);
  }
  parts.push('Kıbrıs');

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(', '))}`;
}

export function findKtffVenueByName(stadiumName?: string): KtffVenueEntry | undefined {
  if (isInvalidStadiumPlaceholder(stadiumName)) return undefined;
  const target = foldTr(stadiumName);
  const exact = KTFF_VENUES.find((v) => foldTr(v.name) === target);
  if (exact) return exact;

  const stripSuffix = (s: string) => s.replace(/\b(stadi|sahasi|stad|kompleksi)\b/g, '').trim();
  const targetCore = stripSuffix(target);
  if (!targetCore) return undefined;

  return KTFF_VENUES.find((v) => {
    const cand = foldTr(v.name);
    const candCore = stripSuffix(cand);
    return candCore === targetCore || cand.includes(targetCore) || target.includes(candCore);
  });
}

function findKtffVenuesForClub(clubName?: string): KtffVenueEntry[] {
  const fullTarget = foldTr(clubName);
  const coreTarget = normalizeClubName(clubName);
  if (!fullTarget && !coreTarget) return [];

  const matched = KTFF_VENUES.filter((v) => {
    if (!v.clubs || v.clubs.length === 0) return false;
    return v.clubs.some((c) => {
      const cFull = foldTr(c);
      const cCore = normalizeClubName(c);
      if (cFull === fullTarget) return true;
      if (coreTarget && cCore && (cCore === coreTarget || cCore.includes(coreTarget) || coreTarget.includes(cCore))) {
        return true;
      }
      return false;
    });
  });

  // Prefer match stadiums over training pitches ("Antrenman Sahası")
  const nonTraining = matched.filter((v) => !foldTr(v.name).includes('antrenman'));
  return nonTraining.length > 0 ? nonTraining : matched;
}

export function resolveMatchVenueInfo(
  match: KtffMatchItem | null | undefined,
  detail?: KtffMatchDetail | null,
  allMatches?: KtffMatchItem[]
): ResolvedKtffVenue | null {
  if (!match && !detail) return null;

  const explicitStadium =
    (!isInvalidStadiumPlaceholder(detail?.venue?.stadium) ? detail?.venue?.stadium?.trim() : undefined) ||
    (!isInvalidStadiumPlaceholder(match?.stadium) ? match?.stadium?.trim() : undefined);

  if (explicitStadium) {
    const entry = findKtffVenueByName(explicitStadium);
    const city = detail?.venue?.city || match?.city || entry?.city;
    return {
      stadium: explicitStadium,
      city,
      capacity: entry?.capacity,
      googleMapsUrl: buildGoogleMapsStadiumUrl(explicitStadium, city),
      isConfirmedFixtureVenue: true,
      sourceLabel: 'ktff-fixture',
    };
  }

  const homeTeam = detail?.homeTeam || match?.homeTeam;
  if (!homeTeam) return null;

  const clubVenues = findKtffVenuesForClub(homeTeam);
  if (clubVenues.length === 1) {
    const v = clubVenues[0];
    return {
      stadium: v.name,
      city: v.city,
      capacity: v.capacity,
      googleMapsUrl: buildGoogleMapsStadiumUrl(v.name, v.city),
      isConfirmedFixtureVenue: false,
      sourceLabel: 'ktff-club-registry',
    };
  }

  // Fallback / tie-breaker from recent played home matches in Supabase
  if (allMatches && allMatches.length > 0) {
    const targetCore = normalizeClubName(homeTeam);
    const recentHomeWithStadium = allMatches
      .filter((m) => {
        if (isInvalidStadiumPlaceholder(m.stadium)) return false;
        const mHomeCore = normalizeClubName(m.homeTeam);
        return mHomeCore === targetCore || foldTr(m.homeTeam) === foldTr(homeTeam);
      })
      .sort((a, b) => {
        const ta = a.kickoffIso ? Date.parse(a.kickoffIso) : 0;
        const tb = b.kickoffIso ? Date.parse(b.kickoffIso) : 0;
        return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
      })[0];

    if (recentHomeWithStadium?.stadium) {
      const entry = findKtffVenueByName(recentHomeWithStadium.stadium);
      const city = recentHomeWithStadium.city || entry?.city;
      return {
        stadium: recentHomeWithStadium.stadium.trim(),
        city,
        capacity: entry?.capacity,
        googleMapsUrl: buildGoogleMapsStadiumUrl(recentHomeWithStadium.stadium.trim(), city),
        isConfirmedFixtureVenue: false,
        sourceLabel: 'recent-home-fixture',
      };
    }
  }

  if (clubVenues.length > 0) {
    const v = clubVenues[0];
    return {
      stadium: v.name,
      city: v.city,
      capacity: v.capacity,
      googleMapsUrl: buildGoogleMapsStadiumUrl(v.name, v.city),
      isConfirmedFixtureVenue: false,
      sourceLabel: 'ktff-club-registry',
    };
  }

  return null;
}
