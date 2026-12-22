import rawVenues from '../data/ktffVenues.json';
import type { KtffMatchDetail, KtffMatchItem } from '../types';

export interface KtffVenueEntry {
  name: string;
  city: string;
  capacity?: string;
  season?: string;
  clubs?: string[];
  lat?: number;
  lng?: number;
}

export interface ResolvedKtffVenue {
  stadium: string;
  city?: string;
  capacity?: string;
  lat?: number;
  lng?: number;
  googleMapsUrl: string;
  isConfirmedFixtureVenue: boolean;
  sourceLabel: 'ktff-fixture' | 'ktff-club-registry' | 'recent-home-fixture';
}

type MatchCompetitionTier = 'a2' | 'u17' | 'women' | 'senior';

const KTFF_VENUES = rawVenues as KtffVenueEntry[];

/**
 * Known Northern Cyprus A2 vs U17 vs Senior stadium splits for clubs that use
 * different grounds per age group / competition tier.
 */
const A2_CLUB_STADIUM_OVERRIDES: Record<string, string> = {
  'magusa turk gucu': 'Gazimağusa Canbulat Stadı',
  dumlupinar: 'Maraş Necip Halil Kartal Stadı',
  'china bazaar genclik gucu': 'Lefkoşa Ortaköy İrsen Küçük Stadı',
  'genclik gucu': 'Lefkoşa Ortaköy İrsen Küçük Stadı',
  cetinkaya: 'Lefkoşa Attila Topaloğlu Sahası',
  yenicami: 'Lefkoşa Attila Topaloğlu Sahası',
  cihangir: 'Cihangir Antrenman Sahası',
  'dogan turk birligi': 'Ağırdağ Boğaz Ahmet Dayı Stadı',
  'turk ocagi limasol': 'Arkın Bellapais Stadı',
  mesarya: 'Turunçlu Hasan Bardakko Stadı',
  karaoglanoglu: 'Karaoğlanoğlu Orhan Dural Stadı',
  'baf ulku yurdu': 'Güzelyurt Baf Ülkü Yurdu Alpay Volkan Sahası',
  'dnd l gencler birligi': 'Civisil Zehra Çırakoğlu Stadı',
  'gencler birligi': 'Civisil Zehra Çırakoğlu Stadı',
  aslankoy: 'Türkmenköy Suma Zafer Stadı',
  gocmenkoy: 'Göçmenköy Sentetik Sahası',
};

const U17_CLUB_STADIUM_OVERRIDES: Record<string, string> = {
  'magusa turk gucu': 'Gazimağusa Canbulat Stadı',
  dumlupinar: 'Maraş Necip Halil Kartal Stadı',
  'china bazaar genclik gucu': 'Lefkoşa Attila Topaloğlu Sahası',
  'genclik gucu': 'Lefkoşa Attila Topaloğlu Sahası',
  cetinkaya: 'Ağırdağ Boğaz Ahmet Dayı Stadı',
  yenicami: 'Lefkoşa Attila Topaloğlu Sahası',
  cihangir: 'Cihangir Antrenman Sahası',
  'turk ocagi limasol': 'Arkın Bellapais Stadı',
  'baf ulku yurdu': 'Güzelyurt Baf Ülkü Yurdu Alpay Volkan Sahası',
  binatli: 'Güzelyurt Binatlı Erhan Şendur Sahası',
  gocmenkoy: 'Göçmenköy Sentetik Sahası',
};

const SENIOR_CLUB_STADIUM_OVERRIDES: Record<string, string> = {
  'magusa turk gucu': 'Gazimağusa Dr. Fazıl Küçük Stadı',
  dumlupinar: 'Gazimağusa Dr. Fazıl Küçük Stadı',
  'china bazaar genclik gucu': 'Lefkoşa Atatürk Stadı',
  'genclik gucu': 'Lefkoşa Atatürk Stadı',
  cetinkaya: 'Lefkoşa Atatürk Stadı',
  yenicami: 'Lefkoşa Atatürk Stadı',
  cihangir: 'Cihangir Stadı',
  'dogan turk birligi': 'Girne 20 Temmuz Mete Adanır Stadı',
  'turk ocagi limasol': 'Girne 20 Temmuz Mete Adanır Stadı',
  mesarya: 'Paşaköy Hasan Onalt Stadı',
  karaoglanoglu: 'Alsancak Mustafa Hidayet Çağlar Stadı',
  'baf ulku yurdu': 'Güzelyurt Üner Berkalp Stadı',
  binatli: 'Güzelyurt Üner Berkalp Stadı',
  'dnd l gencler birligi': 'İskele Cumhuriyet Stadı',
  'gencler birligi': 'İskele Cumhuriyet Stadı',
  aslankoy: 'Gaziköy Şenol Stadı',
  gocmenkoy: 'Göçmenköy Stadı',
};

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
    .replace(
      /\b(a2|u17|u21|sk|tsk|gsk|ak|ask|sd|dsk|gbsk|kosk|hosk|hsk|shsk|tcbsk|iysk|ysk|kskk|sgsk|biask|gsd|ksk|kvsd|sad|skd|fk)\b/g,
      ' '
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidCyprusCoord(lat?: number, lng?: number): boolean {
  return (
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= 34.9 &&
    lat <= 35.85 &&
    lng >= 32.2 &&
    lng <= 34.7
  );
}

function isInvalidStadiumPlaceholder(stadium?: string): boolean {
  if (!stadium) return true;
  const n = foldTr(stadium);
  if (!n || n.length < 3) return true;
  return (
    n === 'belirtilmedi' ||
    n === 'belirlenmedi' ||
    n === 'belirlenecek' ||
    n.includes('sahasi belli degil') ||
    n.includes('saha belli degil') ||
    n.includes('sahasi belirlenecek') ||
    n.includes('bos saha') ||
    /^bay\b/.test(n)
  );
}

function getMatchCompetitionTier(
  leagueSlug?: string,
  leagueName?: string,
  teamName?: string
): MatchCompetitionTier {
  const combined = foldTr(`${leagueSlug || ''} ${leagueName || ''} ${teamName || ''}`);
  if (/\ba2\b/.test(combined)) return 'a2';
  if (/\bu\s*17\b|\bu17\b|elit lig/.test(combined)) return 'u17';
  if (/\bkadin\b/.test(combined)) return 'women';
  return 'senior';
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

export function buildGoogleMapsStadiumUrl(
  stadium: string,
  city?: string,
  lat?: number,
  lng?: number
): string {
  if (isValidCyprusCoord(lat, lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${lat!.toFixed(6)},${lng!.toFixed(6)}`;
  }

  const matchedEntry = findKtffVenueByName(stadium, city);
  if (matchedEntry && isValidCyprusCoord(matchedEntry.lat, matchedEntry.lng)) {
    return `https://www.google.com/maps/search/?api=1&query=${matchedEntry.lat!.toFixed(6)},${matchedEntry.lng!.toFixed(6)}`;
  }

  const cleanStadium = stadium.trim();
  const cleanCity = formatCityDisplay(city || matchedEntry?.city);
  const foldedStadium = foldTr(cleanStadium);
  const foldedCity = foldTr(cleanCity);

  const parts = [cleanStadium];
  if (cleanCity && foldedCity && !foldedStadium.includes(foldedCity)) {
    parts.push(cleanCity);
  }
  parts.push('Kuzey Kıbrıs', 'Cyprus');

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(parts.join(', '))}`;
}

export function findKtffVenueByName(
  stadiumName?: string,
  cityHint?: string
): KtffVenueEntry | undefined {
  if (isInvalidStadiumPlaceholder(stadiumName)) return undefined;
  const target = foldTr(stadiumName);
  const exact = KTFF_VENUES.find((v) => foldTr(v.name) === target);
  if (exact) return exact;

  const stripSuffix = (s: string) =>
    s
      .replace(/\b(stadi|sahasi|stad|kompleksi)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const targetCore = stripSuffix(target);
  if (!targetCore) return undefined;

  const targetIsAntrenman = target.includes('antrenman');
  const targetIsSentetik = target.includes('sentetik');
  const targetIsSalon = target.includes('salon') || target.includes('arena');
  const foldedCityHint = foldTr(cityHint);

  const candidates = KTFF_VENUES.filter((v) => {
    const cand = foldTr(v.name);
    const candCore = stripSuffix(cand);
    if (!candCore) return false;

    // Never map a main stadium name to a training/synthetic/indoor venue or vice versa
    if (cand.includes('antrenman') !== targetIsAntrenman) return false;
    if (cand.includes('sentetik') !== targetIsSentetik) return false;
    if ((cand.includes('salon') || cand.includes('arena')) !== targetIsSalon) return false;

    return (
      candCore === targetCore ||
      candCore.includes(targetCore) ||
      targetCore.includes(candCore)
    );
  });

  if (candidates.length === 0) return undefined;

  candidates.sort((a, b) => {
    const aCityMatch = foldedCityHint && foldTr(a.city) === foldedCityHint ? 1 : 0;
    const bCityMatch = foldedCityHint && foldTr(b.city) === foldedCityHint ? 1 : 0;
    if (aCityMatch !== bCityMatch) return bCityMatch - aCityMatch;

    const aCore = stripSuffix(foldTr(a.name));
    const bCore = stripSuffix(foldTr(b.name));
    const aExact = aCore === targetCore ? 1 : 0;
    const bExact = bCore === targetCore ? 1 : 0;
    if (aExact !== bExact) return bExact - aExact;

    // Prefer shortest extra suffix noise around exact core
    return Math.abs(aCore.length - targetCore.length) - Math.abs(bCore.length - targetCore.length);
  });

  return candidates[0];
}

function findKtffVenuesForClub(
  clubName?: string,
  tier: MatchCompetitionTier = 'senior'
): KtffVenueEntry[] {
  const fullTarget = foldTr(clubName);
  const coreTarget = normalizeClubName(clubName);
  if (!fullTarget && !coreTarget) return [];

  const matched = KTFF_VENUES.filter((v) => {
    if (!v.clubs || v.clubs.length === 0) return false;
    return v.clubs.some((c) => {
      const cFull = foldTr(c);
      const cCore = normalizeClubName(c);
      if (cFull === fullTarget) return true;
      if (
        coreTarget &&
        cCore &&
        (cCore === coreTarget || cCore.includes(coreTarget) || coreTarget.includes(cCore))
      ) {
        return true;
      }
      return false;
    });
  });

  if (tier === 'senior') {
    const mainGrounds = matched.filter((v) => {
      const f = foldTr(v.name);
      return !f.includes('antrenman') && !f.includes('sentetik') && !f.includes('salon');
    });
    if (mainGrounds.length > 0) return mainGrounds;
  }

  const nonTraining = matched.filter((v) => !foldTr(v.name).includes('antrenman'));
  return nonTraining.length > 0 ? nonTraining : matched;
}

function buildVenueResult(
  stadium: string,
  entry: KtffVenueEntry | undefined,
  cityFallback: string | undefined,
  isConfirmedFixtureVenue: boolean,
  sourceLabel: ResolvedKtffVenue['sourceLabel']
): ResolvedKtffVenue {
  const resolvedEntry = entry || findKtffVenueByName(stadium, cityFallback);
  const city = cityFallback || resolvedEntry?.city;
  const lat = isValidCyprusCoord(resolvedEntry?.lat, resolvedEntry?.lng)
    ? resolvedEntry?.lat
    : undefined;
  const lng = isValidCyprusCoord(resolvedEntry?.lat, resolvedEntry?.lng)
    ? resolvedEntry?.lng
    : undefined;

  return {
    stadium: stadium.trim(),
    city,
    capacity: resolvedEntry?.capacity,
    lat,
    lng,
    googleMapsUrl: buildGoogleMapsStadiumUrl(stadium, city, lat, lng),
    isConfirmedFixtureVenue,
    sourceLabel,
  };
}

export function resolveMatchVenueInfo(
  match: KtffMatchItem | null | undefined,
  detail?: KtffMatchDetail | null,
  allMatches?: KtffMatchItem[]
): ResolvedKtffVenue | null {
  if (!match && !detail) return null;

  // 1. Confirmed stadium directly published in match detail or fixture record
  const explicitStadium =
    (!isInvalidStadiumPlaceholder(detail?.venue?.stadium) ? detail?.venue?.stadium?.trim() : undefined) ||
    (!isInvalidStadiumPlaceholder(match?.stadium) ? match?.stadium?.trim() : undefined);

  if (explicitStadium) {
    const cityHint = detail?.venue?.city || match?.city;
    const entry = findKtffVenueByName(explicitStadium, cityHint);
    return buildVenueResult(
      entry?.name && foldTr(entry.name) === foldTr(explicitStadium) ? explicitStadium : explicitStadium,
      entry,
      cityHint || entry?.city,
      true,
      'ktff-fixture'
    );
  }

  const homeTeam = detail?.homeTeam || match?.homeTeam;
  if (!homeTeam) return null;

  const tier = getMatchCompetitionTier(
    match?.leagueSlug,
    detail?.leagueLabel || match?.leagueName,
    homeTeam
  );
  const targetCore = normalizeClubName(homeTeam);
  const fullTarget = foldTr(homeTeam);

  const findRecentHomeMatch = (sameTierOnly: boolean): KtffMatchItem | undefined => {
    if (!allMatches || allMatches.length === 0) return undefined;
    return allMatches
      .filter((m) => {
        if (isInvalidStadiumPlaceholder(m.stadium)) return false;
        const mHomeCore = normalizeClubName(m.homeTeam);
        const isSameClub =
          (targetCore && mHomeCore === targetCore) || foldTr(m.homeTeam) === fullTarget;
        if (!isSameClub) return false;
        if (!sameTierOnly) return true;
        const mTier = getMatchCompetitionTier(m.leagueSlug, m.leagueName, m.homeTeam);
        return mTier === tier;
      })
      .sort((a, b) => {
        const ta = a.kickoffIso ? Date.parse(a.kickoffIso) : 0;
        const tb = b.kickoffIso ? Date.parse(b.kickoffIso) : 0;
        return (Number.isFinite(tb) ? tb : 0) - (Number.isFinite(ta) ? ta : 0);
      })[0];
  };

  // 2. Same competition tier recent/upcoming home fixture (keeps A2 / U17 / Senior isolated)
  const sameTierHome = findRecentHomeMatch(true);
  if (sameTierHome?.stadium) {
    const entry = findKtffVenueByName(sameTierHome.stadium, sameTierHome.city);
    return buildVenueResult(
      sameTierHome.stadium,
      entry,
      sameTierHome.city || entry?.city,
      false,
      'recent-home-fixture'
    );
  }

  // 3. Explicit tier-specific stadium overrides for multi-venue clubs
  const tierOverrideName =
    tier === 'a2'
      ? A2_CLUB_STADIUM_OVERRIDES[targetCore]
      : tier === 'u17'
        ? U17_CLUB_STADIUM_OVERRIDES[targetCore]
        : tier === 'senior'
          ? SENIOR_CLUB_STADIUM_OVERRIDES[targetCore]
          : undefined;

  if (tierOverrideName) {
    const entry = findKtffVenueByName(tierOverrideName);
    return buildVenueResult(
      entry?.name || tierOverrideName,
      entry,
      entry?.city,
      false,
      'ktff-club-registry'
    );
  }

  // 4. KTFF club registry (filtered for competition tier)
  const clubVenues = findKtffVenuesForClub(homeTeam, tier);
  if (clubVenues.length === 1) {
    const v = clubVenues[0];
    return buildVenueResult(v.name, v, v.city, false, 'ktff-club-registry');
  }

  // 5. Cross-tier recent home match fallback only when tier-specific rules yielded nothing
  const anyTierHome = findRecentHomeMatch(false);
  if (anyTierHome?.stadium) {
    const entry = findKtffVenueByName(anyTierHome.stadium, anyTierHome.city);
    return buildVenueResult(
      anyTierHome.stadium,
      entry,
      anyTierHome.city || entry?.city,
      false,
      'recent-home-fixture'
    );
  }

  if (clubVenues.length > 0) {
    const v = clubVenues[0];
    return buildVenueResult(v.name, v, v.city, false, 'ktff-club-registry');
  }

  return null;
}
