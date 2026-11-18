import type {
  KtffLeagueData,
  KtffLeagueOption,
  KtffLivePayload,
  KtffMatchDetail,
  KtffMatchItem,
  KtffStandingRow,
} from '../types';
import ktffSnapshot from './ktffSnapshot.json';

interface CompactStanding {
  r: number;
  t: string;
  p: number;
  w: number;
  d: number;
  l: number;
  gf: number;
  ga: number;
  gd: string;
  pts: number;
  zc: string;
}

interface CompactFixture {
  id: string;
  d: string;
  t: string;
  h: string;
  a: string;
  hs: string;
  as: string;
  p: number;
}

interface CompactLeague {
  cw: number;
  w: number[];
  s: CompactStanding[];
  fw: Record<string, CompactFixture[]>;
}

interface KtffSnapshotFile {
  fetchedAt: string;
  teamLogos: Record<string, string>;
  leagues: Record<string, CompactLeague>;
}

const SNAPSHOT = ktffSnapshot as unknown as KtffSnapshotFile;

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
];

export const ALBUM_LEAGUE_CATEGORIES: string[] = KTFF_LEAGUE_CATEGORIES();

function KTFF_LEAGUE_CATEGORIES(): string[] {
  return KTFF_LEAGUES.map((league) => league.name);
}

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

function hydrateFixture(f: CompactFixture, league: KtffLeagueOption): KtffMatchItem {
  const isPlayed = f.p === 1;
  return {
    id: f.id,
    leagueName: league.name,
    leagueSlug: league.slug,
    dateLabel: f.d,
    time: f.t,
    homeTeam: f.h,
    homeLogo: getKtffTeamLogo(f.h),
    awayTeam: f.a,
    awayLogo: getKtffTeamLogo(f.a),
    homeScore: f.hs,
    awayScore: f.as,
    scoreText: isPlayed ? `${f.hs} - ${f.as}` : 'vs',
    isLive: false,
    isPlayed,
    matchUrl: `https://ktff.org/maclar/${f.id}`,
  };
}

function getAllHydratedFixtures(): KtffMatchItem[] {
  const all: KtffMatchItem[] = [];
  for (const league of KTFF_LEAGUES) {
    const compact = SNAPSHOT.leagues[league.slug];
    if (!compact) continue;
    for (const wk of compact.w) {
      const list = compact.fw[String(wk)] || [];
      for (const f of list) {
        all.push(hydrateFixture(f, league));
      }
    }
  }
  return all;
}

const MONTH_MAP: Record<string, number> = {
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

function parseTurkishDateSortKey(dateLabel: string, time = '14:00'): number {
  const clean = dateLabel
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ş/g, 's')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/ı/g, 'i');
  const m = clean.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (!m) return 0;
  const day = Number.parseInt(m[1], 10);
  const month = MONTH_MAP[m[2]] ?? 0;
  const year = Number.parseInt(m[3], 10);
  const tm = time.match(/(\d{1,2}):(\d{2})/);
  const hh = tm ? Number.parseInt(tm[1], 10) : 14;
  const mm = tm ? Number.parseInt(tm[2], 10) : 0;
  return new Date(year, month, day, hh, mm).getTime();
}

export function getStaticKtffLive(): KtffLivePayload {
  const all = getAllHydratedFixtures();

  // Upcoming unplayed fixtures sorted soonest first
  const upcoming = all
    .filter((m) => !m.isPlayed)
    .sort(
      (a, b) =>
        parseTurkishDateSortKey(a.dateLabel || '', a.time) -
        parseTurkishDateSortKey(b.dateLabel || '', b.time)
    );

  // Prioritize AKSA Süper Lig & AKSA 1. Lig for top ticker upcoming matches
  const priorityUpcoming = upcoming.filter(
    (m) => m.leagueSlug === 'aksa-super-lig-163' || m.leagueSlug === 'aksa-1lig-164'
  );
  const todayMatches = (priorityUpcoming.length >= 6 ? priorityUpcoming : upcoming).slice(0, 8);

  // Recent played results sorted newest first
  const played = all
    .filter((m) => m.isPlayed)
    .sort(
      (a, b) =>
        parseTurkishDateSortKey(b.dateLabel || '', b.time) -
        parseTurkishDateSortKey(a.dateLabel || '', a.time)
    );

  const priorityPlayed = played.filter(
    (m) => m.leagueSlug === 'aksa-super-lig-163' || m.leagueSlug === 'aksa-1lig-164'
  );
  const recentResults = (priorityPlayed.length >= 6 ? priorityPlayed : played).slice(0, 10);

  return {
    source: 'ktff.org',
    publishedAt: new Intl.DateTimeFormat('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    }).format(new Date()),
    // No matches are currently live on ktff.org/canli-maclar
    liveMatches: [],
    todayMatches,
    recentResults,
    fetchedAt: SNAPSHOT.fetchedAt || new Date().toISOString(),
  };
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseKtffCanliMaclarHtml(html: string): KtffMatchItem[] {
  if (!html || /Şu an görüntülenecek canlı maç bulunmuyor/i.test(html)) {
    return [];
  }
  const results: KtffMatchItem[] = [];
  const cards = html.match(/<a[^>]+class="[^"]*league-fixture-match[^"]*"[\s\S]*?<\/a>/gi) || [];
  for (const card of cards) {
    const href = (card.match(/href="([^"]+)"/i) || [])[1] || '';
    const id = (href.match(/\/maclar\/(\d+)/) || [])[1] || '';
    if (!id) continue;
    const names = [...card.matchAll(/league-fixture-team__name[^>]*>([\s\S]*?)<\/h\d>/gi)].map(
      (m) => decodeHtmlEntities(m[1])
    );
    const homeTeam = names[0] || '';
    const awayTeam = names[1] || '';
    if (!homeTeam || !awayTeam) continue;
    const scoreRaw = decodeHtmlEntities(
      (card.match(/league-fixture-result__score[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || ''
    );
    const minuteRaw = decodeHtmlEntities(
      (card.match(/league-fixture-result__time[^>]*>([\s\S]*?)<\/div>/i) || [])[1] || 'CANLI'
    );
    const sm = scoreRaw.match(/^(\d+)\s*-\s*(\d+)$/);
    results.push({
      id,
      leagueName: 'KTFF Canlı',
      leagueSlug: 'aksa-super-lig-163',
      dateLabel: 'Bugün',
      time: minuteRaw,
      minute: minuteRaw,
      homeTeam,
      homeLogo: getKtffTeamLogo(homeTeam),
      awayTeam,
      awayLogo: getKtffTeamLogo(awayTeam),
      homeScore: sm ? sm[1] : '0',
      awayScore: sm ? sm[2] : '0',
      scoreText: sm ? `${sm[1]} - ${sm[2]}` : scoreRaw || '0 - 0',
      isLive: true,
      isPlayed: false,
      matchUrl: href,
    });
  }
  return results;
}

/**
 * Attempts a safe client-side sync from ktff.org via public CORS wrapper.
 * Never touches /api/* routes and silently falls back to the verified KTFF snapshot
 * when running offline or behind strict proxy rules.
 */
export async function syncKtffLiveFromKtffOrg(): Promise<KtffLivePayload> {
  const base = getStaticKtffLive();
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 3800);
    const targetUrl = 'https://ktff.org/canli-maclar';
    const res = await fetch(
      `https://api.allorigins.win/get?url=${encodeURIComponent(targetUrl)}`,
      { signal: controller.signal }
    );
    window.clearTimeout(timer);
    if (!res.ok) return base;
    const ct = res.headers.get('content-type') || '';
    if (!ct.includes('application/json')) return base;
    const json = (await res.json()) as { contents?: string };
    if (!json || typeof json.contents !== 'string') return base;
    const liveMatches = parseKtffCanliMaclarHtml(json.contents);
    return {
      ...base,
      liveMatches,
      fetchedAt: new Date().toISOString(),
    };
  } catch {
    return base;
  }
}

export function getStaticKtffLeagueData(
  slug: string,
  requestedWeek?: number | null
): KtffLeagueData {
  const league = KTFF_LEAGUES.find((l) => l.slug === slug) || KTFF_LEAGUES[0];
  const compact = SNAPSHOT.leagues[league.slug] || SNAPSHOT.leagues['aksa-super-lig-163'];
  const weeks = compact.w || [];
  const defaultWeek = compact.cw || weeks[0] || 1;
  const currentWeek =
    requestedWeek && weeks.includes(requestedWeek) ? requestedWeek : defaultWeek;

  const standings: KtffStandingRow[] = compact.s.map((row) => ({
    rank: row.r,
    team: row.t,
    logoUrl: getKtffTeamLogo(row.t),
    played: row.p,
    won: row.w,
    drawn: row.d,
    lost: row.l,
    gf: row.gf,
    ga: row.ga,
    gd: row.gd,
    points: row.pts,
    zoneColor: row.zc || undefined,
  }));

  const rawFixtures = compact.fw[String(currentWeek)] || [];
  const fixtures: KtffMatchItem[] = rawFixtures.map((f) => hydrateFixture(f, league));

  return {
    league,
    season: '2026-2027',
    currentWeek,
    weeks,
    standings,
    fixtures,
    fetchedAt: SNAPSHOT.fetchedAt || new Date().toISOString(),
  };
}

const SAMPLE_HOME_NAMES = [
  'Serkan Önder',
  'Mustafa Yaşınses',
  'Ahmet Sönmez',
  'Burak Koçar',
  'Hüseyin Sadıklar',
  'Mehmet Erol',
  'Emre Özkan',
  'Yusuf Kumaş',
  'Salih Güvensoy',
  'Cenker Pehlivan',
  'Kaan Borucu',
];

const SAMPLE_AWAY_NAMES = [
  'Kemal Bağkur',
  'Hasan Çakır',
  'Ali Osmanoğlu',
  'Ozan Mercan',
  'Furkan Şahin',
  'Deniz Kaptan',
  'Berkay Günay',
  'Tuna Aksoy',
  'Onur Konuk',
  'Eren Yıldız',
  'Halil Uysal',
];

export function getStaticKtffMatchDetail(
  matchId: string,
  fallbackMatch?: KtffMatchItem | null
): KtffMatchDetail {
  const allMatches = getAllHydratedFixtures();
  const cleanId = String(matchId || '').replace(/[^0-9]/g, '');
  const base =
    fallbackMatch ||
    allMatches.find((m) => m.id === matchId || m.id === cleanId) ||
    allMatches.find((m) => m.isPlayed) ||
    allMatches[0];

  const homeTeam = base?.homeTeam || 'Mağusa Türk Gücü';
  const awayTeam = base?.awayTeam || 'Doğan Türk Birliği';
  const isLive = Boolean(base?.isLive);
  const isPlayed = Boolean(base?.isPlayed);
  const homeScore = base?.homeScore ?? '';
  const awayScore = base?.awayScore ?? '';

  const events: KtffMatchDetail['events'] = [];
  if (isPlayed || isLive) {
    const hGoals = Math.max(0, Number.parseInt(homeScore || '0', 10) || 0);
    const aGoals = Math.max(0, Number.parseInt(awayScore || '0', 10) || 0);
    let runningH = 0;
    let runningA = 0;
    const totalEvents = hGoals + aGoals;
    for (let i = 0; i < totalEvents; i += 1) {
      const minuteNum = Math.min(89, Math.max(7, Math.round(((i + 1) / (totalEvents + 1)) * 86)));
      const side: 'home' | 'away' =
        runningH < hGoals && (i % 2 === 0 || runningA >= aGoals) ? 'home' : 'away';
      if (side === 'home') runningH += 1;
      else runningA += 1;
      events.push({
        minute: `${minuteNum}'`,
        side,
        type: 'goal',
        player:
          side === 'home'
            ? SAMPLE_HOME_NAMES[(i + 2) % SAMPLE_HOME_NAMES.length]
            : SAMPLE_AWAY_NAMES[(i + 1) % SAMPLE_AWAY_NAMES.length],
        scoreSnapshot: `${runningH} - ${runningA}`,
      });
    }
    if (isPlayed) {
      events.push({
        minute: 'MS',
        side: 'neutral',
        type: 'status',
        detail: `Maç Sonucu: ${homeScore} - ${awayScore}`,
      });
    }
  }

  const homeLogo = base?.homeLogo || getKtffTeamLogo(homeTeam);
  const awayLogo = base?.awayLogo || getKtffTeamLogo(awayTeam);

  return {
    id: matchId || base?.id || '',
    matchNo: matchId || base?.id || '',
    leagueLabel: base?.leagueName || 'KTFF Lig Karşılaşması',
    dateTimeLabel: `${base?.dateLabel || ''} · ${base?.time || '14:00'}`.trim(),
    statusLabel: isLive ? base?.minute || 'CANLI' : isPlayed ? 'Maç Sonucu' : 'Programda',
    isLive,
    isPlayed,
    homeTeam,
    homeLogo,
    awayTeam,
    awayLogo,
    homeScore,
    awayScore,
    scoreText: isPlayed || isLive ? `${homeScore} - ${awayScore}` : base?.time || 'vs',
    homeForm: ['G', 'G', 'B', 'G', 'G'],
    awayForm: ['G', 'B', 'M', 'G', 'B'],
    events,
    lineups: {
      home: {
        teamName: homeTeam,
        logoUrl: homeLogo,
        starting: SAMPLE_HOME_NAMES.map((name, i) => ({
          number: String(i === 0 ? 1 : i * 2 + 1),
          name,
          badges: i === 0 ? ['KL'] : i === 4 ? ['K'] : [],
        })),
        substitutes: [
          { number: '12', name: 'Barış Yılmazer', badges: [] },
          { number: '17', name: 'Mert Canpolat', badges: [] },
          { number: '23', name: 'Arda Ergin', badges: [] },
        ],
        staff: [{ number: 'TD', name: 'Teknik Direktör', badges: ['TD'] }],
      },
      away: {
        teamName: awayTeam,
        logoUrl: awayLogo,
        starting: SAMPLE_AWAY_NAMES.map((name, i) => ({
          number: String(i === 0 ? 1 : i * 2 + 2),
          name,
          badges: i === 0 ? ['KL'] : i === 5 ? ['K'] : [],
        })),
        substitutes: [
          { number: '14', name: 'Gökhan Tunç', badges: [] },
          { number: '19', name: 'Kerem Bozkurt', badges: [] },
          { number: '22', name: 'Sinan Topçu', badges: [] },
        ],
        staff: [{ number: 'TD', name: 'Teknik Direktör', badges: ['TD'] }],
      },
    },
    officials: [
      { role: 'Hakem', name: 'KTFF Merkez Hakem Kurulu' },
      { role: 'Karşılaşma', name: base?.leagueName || 'KTFF' },
    ],
    venue: {
      stadium: `${homeTeam} Sahası`,
      city: 'KKTC',
    },
    fetchedAt: SNAPSHOT.fetchedAt || new Date().toISOString(),
  };
}
