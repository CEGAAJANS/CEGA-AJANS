import type { KtffLeagueOption } from '../types';
import ktffSnapshot from './ktffSnapshot.json';

interface KtffTeamLogoSnapshot {
  teamLogos?: Record<string, string>;
}

const SNAPSHOT = ktffSnapshot as unknown as KtffTeamLogoSnapshot;

export const KTFF_LEAGUES: KtffLeagueOption[] = [
  { slug: 'aksa-super-lig-163', name: 'AKSA Süper Lig', shortName: 'Süper Lig' },
  { slug: 'aksa-1lig-164', name: 'AKSA 1. Lig', shortName: '1. Lig' },
  { slug: 'aksa-a2-super-lig-165', name: 'AKSA A2 Süper Lig', shortName: 'A2 Süper Lig' },
  { slug: 'aksa-a2-1lig-166', name: 'AKSA A2 1. Lig', shortName: 'A2 1. Lig' },
  {
    slug: 'digiturk-kibris-btm-1lig-kirmizi-grup',
    name: 'BTM 1. Lig Kırmızı Grup',
    shortName: 'BTM Kırmızı',
  },
  {
    slug: 'digiturk-kibris-btm-1lig-beyaz-grup',
    name: 'BTM 1. Lig Beyaz Grup',
    shortName: 'BTM Beyaz',
  },
  { slug: 'u17-elit-lig-245', name: 'Digiturk Kıbrıs U17 Elit Lig', shortName: 'U17 Elit' },
  {
    slug: 'u17-bolgesel-lig-246',
    name: 'Digiturk Kıbrıs U17 Bölgesel Lig',
    shortName: 'U17 Bölgesel',
  },
];

export const ALBUM_LEAGUE_CATEGORIES: string[] = KTFF_LEAGUES.map((league) => league.name);

function normalizeTeamKey(raw: string): string {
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
    .replace(
      /\b(u17|u21|a2|sk|tsk|gsk|ak|ask|sd|dsk|gbsk|kosk|hosk|shsk|tcbsk|iysk|ysk|kskk|sgsk|biask|gsd|ksk|kvsd|sad|skd)\b/g,
      ''
    )
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const EXACT_LOGO_BY_NAME: Record<string, string> = Object.entries(SNAPSHOT.teamLogos || {}).reduce(
  (acc, [name, url]) => {
    acc[name.toLowerCase().trim()] = url;
    return acc;
  },
  {} as Record<string, string>
);

const NORMALIZED_LOGO_ENTRIES: Array<[string, string]> = Object.entries(
  SNAPSHOT.teamLogos || {}
).map(([name, url]) => [normalizeTeamKey(name), url]);

const ALIAS_LOGO_MAP: Record<string, string> = {
  lapta: '/assets/teams/lapta-turk-birligi-sk.webp',
  gecitkale: '/assets/teams/gecitkale-gsk.webp',
  dumlupinar: '/assets/teams/dumlupinar-tsk.webp',
  'genclik gucu': '/assets/teams/china-bazaar-genclik-gucu-tsk.webp',
  'gencler birligi': '/assets/teams/dnd-l-gencler-birligi-sk.webp',
  'dikmen gucu': '/assets/teams/cello-dikmen-gucu-sk.webp',
  yilmazkoy: '/assets/teams/m-haciali-yilmazkoy-sk.webp',
  tepebasi: '/assets/teams/t-ersalici-tepebasi-sk.webp',
  kozankoy: '/assets/teams/atoll-kozankoy-sk.webp',
  turkmenkoy: '/assets/teams/alacan-group-turkmenkoy-ask.webp',
  yarkoy: '/assets/teams/sun-republic-yarkoy-pgsk.webp',
  yesilyurt: '/assets/teams/poy-rent-a-car-yesilyurt-sd.webp',
  ozankoy: '/assets/teams/akacan-ozankoy-sk.webp',
  tatlisu: '/assets/teams/tatlisu-h-o-sk.webp',
  tatlusu: '/assets/teams/tatlisu-h-o-sk.webp',
  'girne halk evi': '/assets/teams/girne-halk-evi-sk.webp',
  denizli: '/assets/teams/denizli-sk.webp',
  bogazici: '/assets/teams/bogazici-sk.webp',
  tuzlaspor: '/assets/teams/tuzlaspor.webp',
};

const CREST_PALETTE = [
  ['#15803D', '#FACC15'],
  ['#B91C1C', '#F8FAFC'],
  ['#1D4ED8', '#FACC15'],
  ['#0F172A', '#F2B705'],
  ['#7C2D12', '#FDE047'],
  ['#047857', '#FFFFFF'],
];

function buildFallbackCrestSvg(teamName: string): string {
  const clean = teamName.trim() || 'KTFF';
  const words = clean.split(/\s+/).filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toUpperCase()
      : clean.slice(0, 2).toUpperCase();
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const [bg, fg] = CREST_PALETTE[hash % CREST_PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M32 4 L56 12 V31 C56 46 44 56 32 60 C20 56 8 46 8 31 V12 Z" fill="${bg}" stroke="${fg}" stroke-width="3"/><text x="32" y="38" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="20" fill="${fg}">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function findKtffTeamLogo(teamName?: string): string | undefined {
  if (!teamName) return undefined;
  const exact = EXACT_LOGO_BY_NAME[teamName.toLowerCase().trim()];
  if (exact) return exact;

  const key = normalizeTeamKey(teamName);
  if (!key) return undefined;

  if (ALIAS_LOGO_MAP[key]) return ALIAS_LOGO_MAP[key];

  for (const [normName, url] of NORMALIZED_LOGO_ENTRIES) {
    if (normName === key) return url;
  }
  for (const [normName, url] of NORMALIZED_LOGO_ENTRIES) {
    if (normName && (normName.includes(key) || key.includes(normName))) {
      return url;
    }
  }
  for (const [aliasKey, url] of Object.entries(ALIAS_LOGO_MAP)) {
    if (key.includes(aliasKey) || aliasKey.includes(key)) {
      return url;
    }
  }
  return undefined;
}

export function getKtffTeamLogo(teamName: string): string {
  return findKtffTeamLogo(teamName) || buildFallbackCrestSvg(teamName);
}
