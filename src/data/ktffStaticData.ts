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
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(
      /\b(u17|u21|a2|sk|tsk|gsk|ak|ask|sd|dsk|gbsk|kosk|hosk|hsk|shsk|tcbsk|iysk|ysk|kskk|sgsk|biask|gsd|ksk|kvsd|sad|skd)\b/g,
      ''
    )
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const ALAYKOY_LOGO_URL = '/alaykoy-logo.jpg';
const MUTLUYAKA_LOGO_URL = '/assets/teams/mutluyaka-hsk.webp';
const TASKENT_LOGO_URL = '/assets/teams/taskent-tsk.webp';
const CIVISIL_LOGO_URL = '/assets/teams/civisil-sk.webp';
const ISKELE_TRABZON_LOGO_URL = '/assets/teams/1461-iskele-trabzonspor.webp';
const MEHMETCIK_LOGO_URL = '/assets/teams/mehmetcik.webp';
const SINDE_LOGO_URL = '/assets/teams/sinde-ask.webp';
const YENIKENT_PERCINCI_LOGO_URL = '/assets/teams/yenikent-percinci-sk.webp';
const AKDENIZ_SPOR_BIRLIGI_LOGO_URL = '/assets/teams/akdeniz-spor-birligi.webp';

const CUSTOM_TEAM_LOGOS: Record<string, string> = {
  Alayköy: ALAYKOY_LOGO_URL,
  'Alayköy Gençlik SK': ALAYKOY_LOGO_URL,
  'Alayköy Gençlik Spor Kulübü': ALAYKOY_LOGO_URL,
  'Alayköy GSK': ALAYKOY_LOGO_URL,
  'Alayköy SK': ALAYKOY_LOGO_URL,
  Mutluyaka: MUTLUYAKA_LOGO_URL,
  'Mutluyaka HSK': MUTLUYAKA_LOGO_URL,
  'Mutluyaka H.S.K.': MUTLUYAKA_LOGO_URL,
  'Mutluyaka Halk Spor Kulübü': MUTLUYAKA_LOGO_URL,
  Taşkent: TASKENT_LOGO_URL,
  'Taşkent TSK': TASKENT_LOGO_URL,
  'Taşkent T.S.K.': TASKENT_LOGO_URL,
  'Taşkent Türk Spor Kulübü': TASKENT_LOGO_URL,
  Civisil: CIVISIL_LOGO_URL,
  'Civisil SK': CIVISIL_LOGO_URL,
  'Civisil S.K.': CIVISIL_LOGO_URL,
  'Civisil Spor Kulübü': CIVISIL_LOGO_URL,
  '1461 İskele Trabzonspor': ISKELE_TRABZON_LOGO_URL,
  '1461 İskele Trabzonspor SK': ISKELE_TRABZON_LOGO_URL,
  '1461 İskele Trabzonspor KD': ISKELE_TRABZON_LOGO_URL,
  '1461 İskele Trabzonspor Kulübü': ISKELE_TRABZON_LOGO_URL,
  'İskele Trabzonspor': ISKELE_TRABZON_LOGO_URL,
  Mehmetçik: MEHMETCIK_LOGO_URL,
  'Mehmetçik TÇBSK': MEHMETCIK_LOGO_URL,
  'Mehmetçik T.Ç.B.S.K.': MEHMETCIK_LOGO_URL,
  'Mehmetçik TÇB': MEHMETCIK_LOGO_URL,
  'Mehmetçik TÇB Spor Kulübü': MEHMETCIK_LOGO_URL,
  Sinde: SINDE_LOGO_URL,
  'Sinde ASK': SINDE_LOGO_URL,
  'Sinde A.S.K.': SINDE_LOGO_URL,
  'Sinde Akın Spor': SINDE_LOGO_URL,
  'Sinde Akın Spor Kulübü': SINDE_LOGO_URL,
  'Yenikent Perçinci': YENIKENT_PERCINCI_LOGO_URL,
  'Yenikent Perçinci SK': YENIKENT_PERCINCI_LOGO_URL,
  'Yenikent Perçinci S.K.': YENIKENT_PERCINCI_LOGO_URL,
  'Yenikent Perçinci Spor Kulübü': YENIKENT_PERCINCI_LOGO_URL,
  'Akdeniz Spor Birliği': AKDENIZ_SPOR_BIRLIGI_LOGO_URL,
  'Akdeniz Spor Birliği SK': AKDENIZ_SPOR_BIRLIGI_LOGO_URL,
};

export const TEAM_LOGOS: Record<string, string> = {
  ...(SNAPSHOT.teamLogos || {}),
  ...CUSTOM_TEAM_LOGOS,
};

const EXACT_LOGO_BY_NAME: Record<string, string> = Object.entries(TEAM_LOGOS).reduce(
  (acc, [name, url]) => {
    acc[name.toLocaleLowerCase('tr-TR').trim()] = url;
    acc[name.toLowerCase().trim()] = url;
    return acc;
  },
  {} as Record<string, string>
);

const CUSTOM_NORMALIZED_ENTRIES: Array<[string, string]> = Object.entries(CUSTOM_TEAM_LOGOS).map(
  ([name, url]) => [normalizeTeamKey(name), url]
);

const NORMALIZED_LOGO_ENTRIES: Array<[string, string]> = Object.entries(TEAM_LOGOS).map(
  ([name, url]) => [normalizeTeamKey(name), url]
);

const ALIAS_LOGO_MAP: Record<string, string> = {
  alaykoy: ALAYKOY_LOGO_URL,
  'alaykoy genclik': ALAYKOY_LOGO_URL,
  mutluyaka: MUTLUYAKA_LOGO_URL,
  'mutluyaka hsk': MUTLUYAKA_LOGO_URL,
  taskent: TASKENT_LOGO_URL,
  'taskent tsk': TASKENT_LOGO_URL,
  civisil: CIVISIL_LOGO_URL,
  'civisil sk': CIVISIL_LOGO_URL,
  '1461 iskele trabzonspor': ISKELE_TRABZON_LOGO_URL,
  '1461 iskele trabzonspor kulubu': ISKELE_TRABZON_LOGO_URL,
  'iskele trabzonspor': ISKELE_TRABZON_LOGO_URL,
  mehmetcik: MEHMETCIK_LOGO_URL,
  'mehmetcik tcb': MEHMETCIK_LOGO_URL,
  'mehmetcik tcbsk': MEHMETCIK_LOGO_URL,
  sinde: SINDE_LOGO_URL,
  'sinde ask': SINDE_LOGO_URL,
  'sinde akin spor': SINDE_LOGO_URL,
  'yenikent percinci': YENIKENT_PERCINCI_LOGO_URL,
  'yenikent percinci sk': YENIKENT_PERCINCI_LOGO_URL,
  'akdeniz spor birligi': AKDENIZ_SPOR_BIRLIGI_LOGO_URL,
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
  const clean = teamName.trim() || 'Kulüp';
  const words = clean.split(/\s+/).filter(Boolean);
  const initials =
    words.length >= 2
      ? `${words[0][0]}${words[1][0]}`.toLocaleUpperCase('tr-TR')
      : clean.slice(0, 2).toLocaleUpperCase('tr-TR');
  let hash = 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = (hash * 31 + clean.charCodeAt(i)) >>> 0;
  }
  const [bg, fg] = CREST_PALETTE[hash % CREST_PALETTE.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><path d="M32 4 L56 12 V31 C56 46 44 56 32 60 C20 56 8 46 8 31 V12 Z" fill="${bg}" stroke="${fg}" stroke-width="3"/><text x="32" y="38" text-anchor="middle" font-family="Arial,sans-serif" font-weight="800" font-size="20" fill="${fg}">${initials}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

export function findCustomTeamLogo(teamName?: string): string | undefined {
  if (!teamName) return undefined;
  const key = normalizeTeamKey(teamName);
  if (!key) return undefined;
  for (const [normName, url] of CUSTOM_NORMALIZED_ENTRIES) {
    if (normName && (normName === key || (normName.length >= 4 && key.includes(normName)))) {
      return url;
    }
  }
  return undefined;
}

const LOGO_LOOKUP_CACHE = new Map<string, string | undefined>();

export function findKtffTeamLogo(teamName?: string): string | undefined {
  if (!teamName) return undefined;
  if (LOGO_LOOKUP_CACHE.has(teamName)) {
    return LOGO_LOOKUP_CACHE.get(teamName);
  }

  let resolved: string | undefined;

  const customOverride = findCustomTeamLogo(teamName);
  if (customOverride) {
    resolved = customOverride;
  } else {
    const trExact = EXACT_LOGO_BY_NAME[teamName.toLocaleLowerCase('tr-TR').trim()];
    if (trExact) {
      resolved = trExact;
    } else {
      const exact = EXACT_LOGO_BY_NAME[teamName.toLowerCase().trim()];
      if (exact) {
        resolved = exact;
      } else {
        const key = normalizeTeamKey(teamName);
        if (key) {
          if (ALIAS_LOGO_MAP[key]) {
            resolved = ALIAS_LOGO_MAP[key];
          } else {
            for (const [normName, url] of NORMALIZED_LOGO_ENTRIES) {
              if (normName === key) {
                resolved = url;
                break;
              }
            }
            if (!resolved) {
              for (const [normName, url] of NORMALIZED_LOGO_ENTRIES) {
                if (normName && (normName.includes(key) || key.includes(normName))) {
                  resolved = url;
                  break;
                }
              }
            }
            if (!resolved) {
              for (const [aliasKey, url] of Object.entries(ALIAS_LOGO_MAP)) {
                if (key.includes(aliasKey) || aliasKey.includes(key)) {
                  resolved = url;
                  break;
                }
              }
            }
          }
        }
      }
    }
  }

  if (LOGO_LOOKUP_CACHE.size > 1500) {
    LOGO_LOOKUP_CACHE.clear();
  }
  LOGO_LOOKUP_CACHE.set(teamName, resolved);
  return resolved;
}

export function getKtffTeamLogo(teamName: string): string {
  return findKtffTeamLogo(teamName) || buildFallbackCrestSvg(teamName);
}
