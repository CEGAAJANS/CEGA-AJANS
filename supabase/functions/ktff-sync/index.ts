// Supabase Edge Function: ktff-sync
// 1 dakikada bir https://ktff.org/ üzerinden canlı veri çeker:
// 1. https://ktff.org/sezon-ligleri ve https://ktff.org/kupalar sayfalarından
//    TÜM aktif ve gelecekte yeni eklenecek KTFF lig & kupalarını otomatik keşfeder (public.leagues)
// 2. https://ktff.org/canli-maclar + tüm liglerin /fikstur sayfalarından canlı skor, dakika,
//    devre arası (İY) ve maç sonucu durumlarını günceller (public.matches)
// 3. Canlı ve yeni biten maçların /maclar/<id> + ?tab=information sayfalarından
//    Goller (Penaltı / KK / skor), Sarı Kartlar, Kırmızı / Çift Sarı Kartlar,
//    Oyuncu Değişiklikleri (çıkan/giren), Stat ve Hakem bilgilerini çeker
// 4. Resmi Puan Durumu (/puan-durumu -> public.standings) ve
//    Resmi Gol Krallığı (/gol-kralligi -> public.top_scorers) tablolarını günceller
// 5. Maç Başlangıcı, Gol, Devre Arası (İY) ve Maç Sonu (MS) geçişlerinde
//    yerli W3C Web Push (VAPID + RFC 8291 aes128gcm) ile iOS APNs / Android FCM abonelerine bildirim gönderir.
//
// ÖNCELİK: Önce doğrudan native fetch() kullanır (0 Browserless kredisi!).
// Yalnızca Cloudflare/WAF engeli görülürse ve BROWSERLESS_API_KEY tanımlıysa aktif maç saatlerinde yedek kullanır.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const KTFF_BASE = 'https://ktff.org';
const VAPID_SUBJECT = 'mailto:info@cegaajansphoto.com';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-worker-secret',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
};

interface LeagueSeed {
  slug: string;
  name: string;
  short_name: string;
  category: 'league' | 'cup';
  ktff_id?: string;
  ktff_url: string;
  fixtures_url: string;
  standings_url: string;
  top_scorers_url: string;
  display_order: number;
}

interface ParsedMatchEvent {
  minute: string;
  side: 'home' | 'away' | 'neutral';
  type: 'goal' | 'yellow-card' | 'red-card' | 'yellow-red-card' | 'substitution' | 'status';
  player?: string;
  playerIn?: string;
  playerOut?: string;
  detail?: string;
  scoreSnapshot?: string;
}

interface MatchOfficial {
  role: string;
  name: string;
}

interface ParsedLineupPlayer {
  number: string;
  name: string;
  badges: string[];
}

interface ParsedTeamLineup {
  starting: ParsedLineupPlayer[];
  substitutes: ParsedLineupPlayer[];
  staff: ParsedLineupPlayer[];
}

interface ParsedLineups {
  home: ParsedTeamLineup;
  away: ParsedTeamLineup;
}

interface ScrapedMatch {
  id: string;
  league: string;
  league_slug: string;
  home_team: string;
  away_team: string;
  home_logo: string | null;
  away_logo: string | null;
  home_score: number;
  away_score: number;
  status: string;
  minute: string;
  is_half_time: boolean;
  half_time_score: string | null;
  match_time: string | null;
  stadium: string | null;
  match_url: string | null;
  events: ParsedMatchEvent[];
  referees: MatchOfficial[];
  lineups: ParsedLineups | null;
  updated_at: string;
  // Internal phase flags (stripped before DB upsert so only real public.matches columns are sent)
  _isLive: boolean;
  _isPlayed: boolean;
  _hasExplicitTime: boolean;
}

interface ScrapedStanding {
  id: string;
  league_slug: string;
  league_name: string;
  rank: number;
  team: string;
  logo_url: string | null;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  gf: number;
  ga: number;
  gd: string;
  points: number;
  zone_color: string | null;
  updated_at: string;
}

interface ScrapedTopScorer {
  id: string;
  league_slug: string;
  league_name: string;
  rank: number;
  player_name: string;
  team_name: string;
  team_logo: string | null;
  goals: number;
  penalties: number;
  matches_played: number | null;
  updated_at: string;
}

const FALLBACK_LEAGUES: LeagueSeed[] = [
  makeLeagueSeed('aksa-super-lig-163', 'AKSA Süper Lig', 'league', 1),
  makeLeagueSeed('aksa-1lig-164', 'AKSA 1. Lig', 'league', 2),
  makeLeagueSeed('aksa-a2-super-lig-165', 'AKSA A2 Süper Lig', 'league', 3),
  makeLeagueSeed('aksa-a2-1lig-166', 'AKSA A2 1. Lig', 'league', 4),
  makeLeagueSeed('digiturk-kibris-btm-1lig-kirmizi-grup', 'BTM 1. Lig Kırmızı Grup', 'league', 5),
  makeLeagueSeed('digiturk-kibris-btm-1lig-beyaz-grup', 'BTM 1. Lig Beyaz Grup', 'league', 6),
  makeLeagueSeed('u17-elit-lig-245', 'Digiturk Kıbrıs U17 Elit Lig', 'league', 7),
];

const TR_MONTHS_MAP: Record<string, number> = {
  ocak: 1,
  subat: 2,
  mart: 3,
  nisan: 4,
  mayis: 5,
  haziran: 6,
  temmuz: 7,
  agustos: 8,
  eylul: 9,
  ekim: 10,
  kasim: 11,
  aralik: 12,
};

function normalizeTr(raw: string): string {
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
    .trim();
}

/**
 * Canlı skor (20 saniyelik döngü) yalnızca şu 4 organizasyon için aktiftir:
 * 1) AKSA Süper Lig
 * 2) AKSA 1. Lig
 * 3) Kıbrıs Kupası
 * 4) KTFF Süper Kupa (Kadınlar Süper Kupa hariç)
 * Diğer ligler (A2, BTM, U17, Kadınlar vb.) canlı skor olarak takip edilmez; 15-30 dakikalık tam senkronla 48 saat güncellenir.
 */
function isLiveTrackedLeague(slug?: string | null, name?: string | null): boolean {
  const s = normalizeTr(slug || '');
  const n = normalizeTr(name || '');
  const combined = `${s} ${n}`.trim();
  if (!combined) return false;
  if (
    combined.includes('a2') ||
    combined.includes('btm') ||
    combined.includes('u17') ||
    combined.includes('u15') ||
    combined.includes('kadin')
  ) {
    return false;
  }
  const isSuperLig = combined.includes('super lig') || combined.includes('super-lig');
  const isBirinciLig =
    combined.includes('1. lig') ||
    combined.includes('1 lig') ||
    combined.includes('1lig') ||
    combined.includes('1-lig');
  const isKibrisKupasi =
    combined.includes('kibris kupasi') || combined.includes('kibris-kupasi');
  const isKtffSuperKupa =
    combined.includes('super kupa') || combined.includes('super-kupa');
  return isSuperLig || isBirinciLig || isKibrisKupasi || isKtffSuperKupa;
}

function slugifyTr(raw: string): string {
  return normalizeTr(raw)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/\s+/g, ' ')
    .trim();
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '));
}

function toAbsoluteUrl(href: string): string {
  if (!href) return KTFF_BASE;
  if (/^https?:\/\//i.test(href)) return href;
  return `${KTFF_BASE}${href.startsWith('/') ? href : `/${href}`}`;
}

function formatShortLeagueName(name: string): string {
  return name
    .replace(/^DIGITURK\s+KIBRIS\s+/i, '')
    .replace(/^Digiturk\s+Kıbrıs\s+/i, '')
    .replace(/^AKSA\s+/i, '')
    .replace(/1\.Lig/g, '1. Lig')
    .replace(/(\d)\.Grup/g, '$1. Grup')
    .trim()
    .slice(0, 28);
}

function cleanLeagueDisplayName(name: string): string {
  return name
    .replace(/^DIGITURK\s+KIBRIS\s+/i, 'Digiturk Kıbrıs ')
    .replace(/1\.Lig/g, '1. Lig')
    .replace(/(\d)\.Grup/g, '$1. Grup')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeLeagueSeed(
  slug: string,
  rawName: string,
  category: 'league' | 'cup',
  displayOrder: number
): LeagueSeed {
  const baseSegment = category === 'cup' ? 'kupalar' : 'ligler';
  const baseUrl = `${KTFF_BASE}/${baseSegment}/${slug}`;
  const idMatch = slug.match(/-(\d+)$/);
  const name = cleanLeagueDisplayName(rawName);
  return {
    slug,
    name,
    short_name: formatShortLeagueName(name),
    category,
    ktff_id: idMatch ? idMatch[1] : undefined,
    ktff_url: `${baseUrl}/fikstur`,
    fixtures_url: `${baseUrl}/fikstur`,
    standings_url: `${baseUrl}/puan-durumu`,
    top_scorers_url: `${baseUrl}/gol-kralligi`,
    display_order: displayOrder,
  };
}

function getLastSundayOfMonthUtcDay(year: number, month1Based: number): number {
  const lastDayDate = new Date(Date.UTC(year, month1Based, 0));
  return lastDayDate.getUTCDate() - lastDayDate.getUTCDay();
}

function getCyprusUtcOffsetHours(utcMs: number): 2 | 3 {
  const year = new Date(utcMs).getUTCFullYear();
  const dstStartUtc = Date.UTC(year, 2, getLastSundayOfMonthUtcDay(year, 3), 1, 0, 0);
  const dstEndUtc = Date.UTC(year, 9, getLastSundayOfMonthUtcDay(year, 10), 1, 0, 0);
  return utcMs >= dstStartUtc && utcMs < dstEndUtc ? 3 : 2;
}

function getCyprusOffsetStringForLocal(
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

function isWithinCyprusMatchWindow(): boolean {
  const now = new Date();
  const offsetHours = getCyprusUtcOffsetHours(now.getTime());
  const cyprusHour = (now.getUTCHours() + offsetHours) % 24;
  return cyprusHour >= 8 && cyprusHour <= 23;
}

let browserlessUsedThisRun = 0;
let maxBrowserlessThisRun = 6;
let detailDirectBlockedCount = 0;
let solverDiag: { calls: number; ok: number; errors: string[] } = {
  calls: 0,
  ok: 0,
  errors: [],
};
let solverQuotaExhaustedThisRun = false;
let scrapeDoExhaustedThisRun = false;
let scraperApiExhaustedThisRun = false;
let solverMutex: Promise<void> = Promise.resolve();

function runSerializedSolver<T>(fn: () => Promise<T>): Promise<T> {
  const next = solverMutex.then(fn, fn);
  solverMutex = next.then(
    () => undefined,
    () => undefined
  );
  return next;
}

function recordSolverError(msg: string) {
  if (solverDiag.errors.length < 8) {
    solverDiag.errors.push(msg);
  }
}

function isCloudflareBlockedHtml(text: string): boolean {
  return (
    text.length < 400 ||
    /cf-browser-verification|Just a moment\.\.\.|Attention Required! \| Cloudflare|challenges\.cloudflare\.com/i.test(
      text
    )
  );
}

async function fetchViaCloudflareSolver(url: string): Promise<string> {
  return runSerializedSolver(async () => {
    solverDiag.calls += 1;
    const browserlessKey = Deno.env.get('BROWSERLESS_API_KEY')?.trim();
    if (browserlessKey && !solverQuotaExhaustedThisRun) {
      // 1. Browserless v2 /unblock (purpose-built for Cloudflare Managed Challenge)
      try {
        const unblockCtrl = new AbortController();
        const unblockTimer = setTimeout(() => unblockCtrl.abort(), 32000);
        const uRes = await fetch(
          `https://production-sfo.browserless.io/unblock?token=${encodeURIComponent(browserlessKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              url,
              content: true,
              cookies: false,
              screenshot: false,
              browserWSEndpoint: false,
              ttl: 0,
            }),
            signal: unblockCtrl.signal,
          }
        ).finally(() => clearTimeout(unblockTimer));

        if (uRes.ok) {
          const raw = await uRes.text();
          let html = raw;
          try {
            const parsed = JSON.parse(raw) as { content?: string };
            if (typeof parsed?.content === 'string') {
              html = parsed.content;
            }
          } catch {
            // Raw HTML response
          }
          if (html && !isCloudflareBlockedHtml(html)) {
            solverDiag.ok += 1;
            return html;
          }
          recordSolverError(`unblock:blocked(${html.length})`);
        } else {
          const errBody = await uRes.text().catch(() => '');
          recordSolverError(`unblock:${uRes.status}:${errBody.slice(0, 60)}`);
          if (
            uRes.status === 401 ||
            uRes.status === 402 ||
            /quota|limit|credit|payment/i.test(errBody)
          ) {
            solverQuotaExhaustedThisRun = true;
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'err';
        recordSolverError(`unblock:exc:${msg.slice(0, 50)}`);
        console.warn(`[ktff-sync] Browserless /unblock failed for ${url}:`, err);
      }

      // 2. Fallback: Browserless /content with stealth mode (only if quota not exhausted)
      if (!solverQuotaExhaustedThisRun) {
        try {
          const contentCtrl = new AbortController();
          const contentTimer = setTimeout(() => contentCtrl.abort(), 30000);
          const bRes = await fetch(
            `https://production-sfo.browserless.io/content?token=${encodeURIComponent(browserlessKey)}&stealth=true`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                url,
                gotoOptions: { waitUntil: 'networkidle2', timeout: 25000 },
              }),
              signal: contentCtrl.signal,
            }
          ).finally(() => clearTimeout(contentTimer));
          if (bRes.ok) {
            const html = await bRes.text();
            if (html && !isCloudflareBlockedHtml(html)) {
              solverDiag.ok += 1;
              return html;
            }
            recordSolverError(`content:blocked(${html.length})`);
          } else {
            const errBody = await bRes.text().catch(() => '');
            recordSolverError(`content:${bRes.status}:${errBody.slice(0, 60)}`);
            if (bRes.status === 401 || bRes.status === 402) {
              solverQuotaExhaustedThisRun = true;
            }
          }
        } catch (err) {
          const msg = err instanceof Error ? err.message : 'err';
          recordSolverError(`content:exc:${msg.slice(0, 50)}`);
          console.warn(`[ktff-sync] Browserless /content failed for ${url}:`, err);
        }
      }
    }

    // 3. Scrape.do fallback (SCRAPEDO_API_KEY)
    const scrapeDoKey = Deno.env.get('SCRAPEDO_API_KEY')?.trim();
    if (scrapeDoKey && !scrapeDoExhaustedThisRun) {
      try {
        const sdCtrl = new AbortController();
        const sdTimer = setTimeout(() => sdCtrl.abort(), 35000);
        const sdRes = await fetch(
          `https://api.scrape.do/?token=${encodeURIComponent(scrapeDoKey)}&url=${encodeURIComponent(url)}&super=true`,
          { signal: sdCtrl.signal }
        ).finally(() => clearTimeout(sdTimer));
        if (sdRes.ok) {
          const html = await sdRes.text();
          if (html && !isCloudflareBlockedHtml(html)) {
            solverDiag.ok += 1;
            return html;
          }
          recordSolverError(`scrapedo:blocked(${html.length})`);
        } else {
          const errBody = await sdRes.text().catch(() => '');
          recordSolverError(`scrapedo:${sdRes.status}:${errBody.slice(0, 50)}`);
          if (sdRes.status === 401 || sdRes.status === 402 || sdRes.status === 403) {
            scrapeDoExhaustedThisRun = true;
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'err';
        recordSolverError(`scrapedo:exc:${msg.slice(0, 50)}`);
        console.warn(`[ktff-sync] Scrape.do fallback failed for ${url}:`, err);
      }
    }

    // 4. ScraperAPI fallback (SCRAPERAPI_API_KEY)
    const scraperApiKey = Deno.env.get('SCRAPERAPI_API_KEY')?.trim();
    if (scraperApiKey && !scraperApiExhaustedThisRun) {
      try {
        const saCtrl = new AbortController();
        const saTimer = setTimeout(() => saCtrl.abort(), 35000);
        const saRes = await fetch(
          `https://api.scraperapi.com/?api_key=${encodeURIComponent(scraperApiKey)}&url=${encodeURIComponent(url)}`,
          { signal: saCtrl.signal }
        ).finally(() => clearTimeout(saTimer));
        if (saRes.ok) {
          const html = await saRes.text();
          if (html && !isCloudflareBlockedHtml(html)) {
            solverDiag.ok += 1;
            return html;
          }
          recordSolverError(`scraperapi:blocked(${html.length})`);
        } else {
          const errBody = await saRes.text().catch(() => '');
          recordSolverError(`scraperapi:${saRes.status}:${errBody.slice(0, 50)}`);
          if (saRes.status === 401 || saRes.status === 403 || saRes.status === 429) {
            scraperApiExhaustedThisRun = true;
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'err';
        recordSolverError(`scraperapi:exc:${msg.slice(0, 50)}`);
        console.warn(`[ktff-sync] ScraperAPI fallback failed for ${url}:`, err);
      }
    }

    return '';
  });
}

async function fetchHtml(
  url: string,
  allowBrowserless: boolean,
  bypassWindow = false
): Promise<{ html: string; via: 'direct' | 'browserless' | 'failed'; blocked?: boolean }> {
  let directWasBlocked = false;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(url, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
        'Cache-Control': 'no-cache',
        Referer: `${KTFF_BASE}/`,
      },
      redirect: 'follow',
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    if (res.ok) {
      const text = await res.text();
      if (!isCloudflareBlockedHtml(text)) {
        return { html: text, via: 'direct' };
      }
      directWasBlocked = true;
    } else if (res.status === 403 || res.status === 503 || res.status === 429) {
      directWasBlocked = true;
    }
  } catch (err) {
    console.warn(`[ktff-sync] Direct fetch failed for ${url}:`, err);
  }

  const hasActiveBrowserless = Boolean(Deno.env.get('BROWSERLESS_API_KEY')?.trim()) && !solverQuotaExhaustedThisRun;
  const hasActiveScrapeDo = Boolean(Deno.env.get('SCRAPEDO_API_KEY')?.trim()) && !scrapeDoExhaustedThisRun;
  const hasActiveScraperApi = Boolean(Deno.env.get('SCRAPERAPI_API_KEY')?.trim()) && !scraperApiExhaustedThisRun;
  const hasSolverKey = hasActiveBrowserless || hasActiveScrapeDo || hasActiveScraperApi;
  if (
    allowBrowserless &&
    hasSolverKey &&
    browserlessUsedThisRun < maxBrowserlessThisRun &&
    (bypassWindow || isWithinCyprusMatchWindow())
  ) {
    browserlessUsedThisRun += 1;
    const html = await fetchViaCloudflareSolver(url);
    if (html) {
      return { html, via: 'browserless' };
    }
  }

  return { html: '', via: 'failed', blocked: directWasBlocked };
}

/**
 * Controlled concurrency helper so 14+ leagues sync in ~4-8 seconds.
 */
async function runWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Auto-discovers ALL active KTFF leagues from /sezon-ligleri JSON-LD & links,
 * plus ALL active cups from /kupalar so any new league/cup added by KTFF is integrated automatically.
 */
function discoverLeaguesAndCups(sezonHtml: string, kupalarHtml: string): LeagueSeed[] {
  const bySlug = new Map<string, LeagueSeed>();
  let orderCounter = 1;

  // 1) Parse JSON-LD CollectionPage ItemList from https://ktff.org/sezon-ligleri
  const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(sezonHtml)) !== null) {
    try {
      const parsed = JSON.parse(ldMatch[1]);
      const items = parsed?.mainEntity?.itemListElement;
      if (Array.isArray(items)) {
        for (const item of items) {
          const itemUrl = typeof item?.url === 'string' ? item.url : '';
          const itemName = typeof item?.name === 'string' ? decodeHtmlEntities(item.name) : '';
          const slugMatch = itemUrl.match(/\/ligler\/([^/?#]+)/i);
          if (!slugMatch || !itemName) continue;
          const slug = slugMatch[1].trim();
          if (!bySlug.has(slug)) {
            const pos = typeof item?.position === 'number' ? item.position : orderCounter;
            bySlug.set(slug, makeLeagueSeed(slug, itemName, 'league', pos));
            orderCounter = Math.max(orderCounter + 1, pos + 1);
          }
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks
    }
  }

  // 2) Fallback link scan on /sezon-ligleri in case JSON-LD omits a league
  const leagueLinkRegex =
    /<a[^>]+href=["']https?:\/\/(?:www\.)?ktff\.org\/ligler\/([^/"'?#]+)(?:\/fikstur)?["'][^>]*>([\s\S]*?)<\/a>/gi;
  let lMatch: RegExpExecArray | null;
  while ((lMatch = leagueLinkRegex.exec(sezonHtml)) !== null) {
    const slug = lMatch[1].trim();
    const label = stripTags(lMatch[2]);
    if (!slug || bySlug.has(slug)) continue;
    if (!label || label.length < 4 || /^(fikstür|puan durumu|gol krallığı|haberler)$/i.test(label)) {
      continue;
    }
    bySlug.set(slug, makeLeagueSeed(slug, label, 'league', orderCounter++));
  }

  // 3) Auto-discover active cups from https://ktff.org/kupalar
  const cupSlugNames = new Map<string, string>();
  const cupLinkRegex =
    /<a[^>]+href=["']https?:\/\/(?:www\.)?ktff\.org\/kupalar\/([^/"'?#]+)(?:\/([^"'?#]+))?["'][^>]*>([\s\S]*?)<\/a>/gi;
  let cMatch: RegExpExecArray | null;
  while ((cMatch = cupLinkRegex.exec(kupalarHtml)) !== null) {
    const slug = cMatch[1].trim();
    const subPath = (cMatch[2] || '').trim().toLowerCase();
    const label = stripTags(cMatch[3]);
    if (!slug) continue;

    const isGenericTab =
      /^(kupa haberleri|puan durumu|fikstür|gol krallığı|tümü|detay)$/i.test(label) ||
      Boolean(subPath);
    if (!cupSlugNames.has(slug)) {
      const fallbackName = slug
        .replace(/-\d+$/, '')
        .split('-')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ')
        .replace(/\bKibris\b/gi, 'Kıbrıs')
        .replace(/\bKupasi\b/gi, 'Kupası')
        .replace(/\bSuper\b/gi, 'Süper')
        .replace(/\bKtff\b/gi, 'KTFF');
      cupSlugNames.set(slug, !isGenericTab && label.length >= 4 ? label : fallbackName);
    } else if (!isGenericTab && label.length >= 4) {
      cupSlugNames.set(slug, label);
    }
  }

  let cupOrder = 50;
  for (const [slug, name] of cupSlugNames.entries()) {
    if (!bySlug.has(slug)) {
      bySlug.set(slug, makeLeagueSeed(slug, name, 'cup', cupOrder++));
    }
  }

  // Fallback to core leagues only if ktff.org discovery returned nothing
  if (bySlug.size === 0) {
    for (const fb of FALLBACK_LEAGUES) {
      bySlug.set(fb.slug, fb);
    }
  }

  return Array.from(bySlug.values()).sort((a, b) => a.display_order - b.display_order);
}

/**
 * Converts Turkish fixture day heading ("20 Kasım 2026, Cuma") + "19:00"
 * into Cyprus ISO timestamptz ("2026-11-20T19:00:00+02:00").
 */
function isCyprusMidnightIso(iso?: string | null): boolean {
  if (!iso || typeof iso !== 'string') return false;
  const trimmed = iso.trim();
  if (!trimmed) return false;
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) return false;
  const offsetHours = getCyprusUtcOffsetHours(parsed.getTime());
  const localMs = parsed.getTime() + offsetHours * 60 * 60 * 1000;
  const d = new Date(localMs);
  return d.getUTCHours() === 0 && d.getUTCMinutes() === 0;
}

function parseTurkishDateToCyprusIso(
  dayHeading: string,
  timeStr: string
): { iso: string | null; hasExplicitTime: boolean } {
  const norm = normalizeTr(dayHeading);
  const dateMatch = norm.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (!dateMatch) return { iso: null, hasExplicitTime: false };

  const day = Number.parseInt(dateMatch[1], 10);
  const month = TR_MONTHS_MAP[dateMatch[2]];
  const year = Number.parseInt(dateMatch[3], 10);
  if (!day || !month || !year) return { iso: null, hasExplicitTime: false };

  const tm = timeStr.match(/\b([01]?\d|2[0-3]):([0-5]\d)\b/);
  const hh = tm ? tm[1].padStart(2, '0') : '00';
  const mm = tm ? tm[2].padStart(2, '0') : '00';
  // KTFF uses "00:00" when match hour is not yet scheduled
  const hasExplicitTime = Boolean(tm) && !(hh === '00' && mm === '00');

  // KKTC resmi saat dilimi: Ekim son Pazar – Mart son Pazar UTC+2 (TR'den 1 saat geri), yaz saati UTC+3
  const tzOffset = getCyprusOffsetStringForLocal(year, month, day, Number.parseInt(hh, 10));
  return {
    iso: `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${hh}:${mm}:00${tzOffset}`,
    hasExplicitTime,
  };
}

interface FixtureRoundLink {
  url: string;
  weekNumber: number;
  label: string;
  isActive: boolean;
}

/**
 * Extracts all ?hafta=N (leagues) or ?tur=ID (cups) round links from a KTFF /fikstur HTML page.
 */
function extractFixtureRounds(html: string): {
  rounds: FixtureRoundLink[];
  activeIndex: number;
} {
  const byUrl = new Map<string, FixtureRoundLink>();
  const regex =
    /<a[^>]*href=["']([^"']*\?(?:hafta|tur)=(\d+)[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let m: RegExpExecArray | null;
  let cupOrdinal = 0;

  while ((m = regex.exec(html)) !== null) {
    const absUrl = toAbsoluteUrl(m[1]);
    if (!absUrl || byUrl.has(absUrl)) continue;
    const isHafta = /[?&]hafta=/i.test(absUrl);
    const numRaw = Number.parseInt(m[2], 10);
    const label = stripTags(m[3]);
    const isActive =
      /\b(active|current|selected|is-active)\b|aria-current=["']page["']/i.test(m[0]);

    let weekNumber: number;
    if (isHafta && Number.isFinite(numRaw) && numRaw > 0 && numRaw < 100) {
      weekNumber = numRaw;
    } else {
      cupOrdinal += 1;
      weekNumber = cupOrdinal;
    }

    byUrl.set(absUrl, {
      url: absUrl,
      weekNumber,
      label: label || `${weekNumber}. Hafta`,
      isActive,
    });
  }

  const rounds = Array.from(byUrl.values());
  const activeIndex = rounds.findIndex((r) => r.isActive);
  return { rounds, activeIndex };
}

function stripUrlHash(rawUrl: string): string {
  return rawUrl.split('#')[0];
}

function attachWeekHash(rawUrl: string | null, weekNumber?: number): string | null {
  if (!rawUrl) return null;
  const base = stripUrlHash(rawUrl);
  if (!weekNumber || !Number.isFinite(weekNumber) || weekNumber <= 0) return base;
  return `${base}#hafta=${weekNumber}`;
}

/**
 * Parses fixtures/results from https://ktff.org/ligler/<slug>/fikstur (or /kupalar/<slug>/fikstur).
 */
/**
 * Strictly identifies cup / knockout / play-off / baraj competitions that can legally enter Extra Time or Penalties.
 * Regular season league competitions (AKSA Süper Lig, AKSA 1. Lig, A2, BTM, U17, etc.) return false.
 */
function isCupOrKnockoutCompetition(leagueSlug?: string | null, leagueName?: string | null): boolean {
  const key = normalizeTr(`${leagueName || ''} ${leagueSlug || ''}`);
  if (!key) return false;
  return /\bkupa\b|kupasi|\bcup\b|\beleme\b|play[- ]?off|\bbaraj\b|\bfinal\b|super\s*kupa/i.test(
    key
  );
}

/**
 * Identifies championship/final matches (Super Cup or explicit Final round,
 * excluding Semi-Finals and Quarter-Finals) so push notifications show
 * "Şampiyon" / "Champion" instead of "Tur Atlayan" / "Advanced".
 */
function isFinalMatchCompetition(
  leagueSlug?: string | null,
  leagueName?: string | null,
  matchUrl?: string | null,
  status?: string | null
): boolean {
  const key = normalizeTr(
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

/**
 * Extracts both legacy (/maclar/25420) and new SEO (/maclar/aksa-super-lig-14-...-25420/25420) KTFF match URLs + numeric IDs.
 */
function extractKtffMatchLinkFromHtml(
  fragment: string
): { matchUrl: string; matchId: string } | null {
  const hrefMatch = fragment.match(
    /href=["']((?:https?:\/\/(?:www\.)?ktff\.org)?\/maclar\/(?:[^"'/?#]+\/)?(\d+)(?:[?#][^"']*)?)["']/i
  );
  if (!hrefMatch) return null;
  const rawHref = hrefMatch[1];
  const matchId = hrefMatch[2];
  if (!matchId) return null;
  return {
    matchUrl: toAbsoluteUrl(rawHref),
    matchId,
  };
}

function isStrictExtraTimeClockMinute(raw?: string | null): boolean {
  if (!raw) return false;
  const trimmed = String(raw).trim();
  if (!trimmed || /^\d+\.\s*p\b/i.test(trimmed)) return false;
  // Guard against operator stoppage-time typos such as "99+3'" on regular league matches
  if (trimmed.includes('+')) {
    const plusHit = trimmed.match(/^(\d{1,3})\+(\d{1,2})/);
    if (!plusHit) return false;
    const base = Number.parseInt(plusHit[1], 10);
    return base === 105 || base === 120;
  }
  const base = parseClockMinuteBase(trimmed);
  return base !== null && base >= 91 && base <= 125;
}

function getCyprusDateKeyFromIso(iso?: string | null): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const offsetHours = getCyprusUtcOffsetHours(ms);
  const local = new Date(ms + offsetHours * 3_600_000);
  const y = local.getUTCFullYear();
  const m = String(local.getUTCMonth() + 1).padStart(2, '0');
  const d = String(local.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

interface LiveMatchSnapshot {
  id: string;
  minuteText: string;
  homeScore: number | null;
  awayScore: number | null;
}

function parseFixturesFromHtml(
  html: string,
  league: LeagueSeed,
  liveMatches: Map<string, LiveMatchSnapshot>,
  nowIso: string,
  weekNumber?: number
): ScrapedMatch[] {
  const matches: ScrapedMatch[] = [];
  const isKnockoutComp = isCupOrKnockoutCompetition(league.slug, league.name);
  const sectionParts = html.split(/<section[^>]*class=["'][^"']*league-fixture-day[^"']*["'][^>]*>/i).slice(1);

  for (const section of sectionParts) {
    const endIdx = section.indexOf('</section>');
    const sectionBody = endIdx >= 0 ? section.slice(0, endIdx) : section;

    const headingMatch = sectionBody.match(
      /<header[^>]*class=["'][^"']*league-fixture-day__heading[^"']*["'][^>]*>([\s\S]*?)<\/header>/i
    );
    const dayHeading = headingMatch ? stripTags(headingMatch[1]) : '';

    // Capture BOTH opening tag attributes and inner card HTML so attribute ordering (href before/after class) never drops match links
    const matchTagIter = sectionBody.matchAll(
      /<a([^>]*class=["'][^"']*league-fixture-match[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi
    );
    for (const matchTag of matchTagIter) {
      const aAttrs = matchTag[1] || '';
      const card = matchTag[2] || '';

      const linkInfo =
        extractKtffMatchLinkFromHtml(aAttrs) || extractKtffMatchLinkFromHtml(card);
      const matchNoMeta = card.match(/Maç\s*No\s*:\s*(\d+)/i);
      const matchId = linkInfo ? linkInfo.matchId : matchNoMeta ? matchNoMeta[1] : null;
      const baseMatchUrl = linkInfo
        ? linkInfo.matchUrl
        : matchId
          ? `${KTFF_BASE}/maclar/${matchId}`
          : null;
      const matchUrl = attachWeekHash(baseMatchUrl, weekNumber);

      // Extract home & away team blocks
      const teamNameMatches = Array.from(
        card.matchAll(/<h2[^>]*class=["'][^"']*league-fixture-team__name[^"']*["'][^>]*>([\s\S]*?)<\/h2>/gi)
      ).map((m) => stripTags(m[1]));
      if (teamNameMatches.length < 2) continue;

      const homeTeam = teamNameMatches[0];
      const awayTeam = teamNameMatches[1];
      if (!homeTeam || !awayTeam) continue;

      const logoMatches = Array.from(
        card.matchAll(/<span[^>]*class=["'][^"']*league-fixture-team__mark[^"']*["'][^>]*>[\s\S]*?<img[^>]+src=["']([^"']+)["']/gi)
      ).map((m) => toAbsoluteUrl(m[1]));
      const homeLogo = logoMatches[0] || null;
      const awayLogo = logoMatches[1] || null;

      const timeBlockMatch = card.match(
        /<div[^>]*class=["'][^"']*league-fixture-result__time[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
      );
      const scoreBlockMatch = card.match(
        /<div[^>]*class=["'][^"']*league-fixture-result__score[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
      );

      const timeText = timeBlockMatch ? stripTags(timeBlockMatch[1]) : '';
      const scoreText = scoreBlockMatch ? stripTags(scoreBlockMatch[1]) : '';
      const liveSnapshot = matchId ? liveMatches.get(matchId) : undefined;

      const extraTimeCardMatch = isKnockoutComp
        ? scoreText.match(/(?:uzt\.?|uzatma|aet)[^\d]{0,10}(\d{1,2})\s*[-–:]\s*(\d{1,2})/i)
        : null;
      const penaltyCardMatch = isKnockoutComp
        ? scoreText.match(/(?:pen\.?|penalt[ıi])[^\d]{0,10}(\d{1,2})\s*[-–:]\s*(\d{1,2})/i)
        : null;
      const scoreParts = extraTimeCardMatch || scoreText.match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/);
      const hasScore = Boolean(scoreParts) || Boolean(liveSnapshot && liveSnapshot.homeScore !== null);
      let homeScore = scoreParts ? Number.parseInt(scoreParts[1], 10) : 0;
      let awayScore = scoreParts ? Number.parseInt(scoreParts[2], 10) : 0;
      if (liveSnapshot && liveSnapshot.homeScore !== null && liveSnapshot.awayScore !== null) {
        homeScore = liveSnapshot.homeScore;
        awayScore = liveSnapshot.awayScore;
      }

      const combinedStatusHint = `${timeText} ${scoreText} ${liveSnapshot?.minuteText || ''}`;
      const combinedStatusNorm = normalizeTr(combinedStatusHint);
      const liveAllowed = isLiveTrackedLeague(league.slug, league.name);
      const rawHalfTime =
        /devre\s*arasi/.test(combinedStatusNorm) || /\b(?:iy|ht)\b/.test(combinedStatusNorm);
      const minuteMatch = combinedStatusHint.match(/\b(\d{1,3}(?:\+\d{1,2})?)\s*['’]/);
      const inPlayPeriodHint =
        /birinci\s*yari|ikinci\s*yari|1\.\s*yari|2\.\s*yari|1\.\s*devre|2\.\s*devre|uzatma\s*devre|seri\s*penalt|\bcanli\b|oynaniyor|basliyor|\blive\b/.test(
          combinedStatusNorm
        );
      const rawMarkedLive =
        Boolean(liveSnapshot) ||
        rawHalfTime ||
        Boolean(minuteMatch) ||
        inPlayPeriodHint ||
        (isKnockoutComp && /uzatma|penaltilar/.test(combinedStatusNorm)) ||
        /league-fixture-result__score--live|is-live/i.test(card);

      const isPostponed = /\b(?:ertelendi|iptal)\b/.test(combinedStatusNorm);
      const isHalfTime = liveAllowed && rawHalfTime;
      const isLive = liveAllowed && rawMarkedLive;
      // Non-live leagues must never mark an in-progress match as final while KTFF still shows live hints
      const isPlayed = !rawMarkedLive && !isPostponed && hasScore;

      const status = isHalfTime
        ? 'Devre Arası'
        : isLive
          ? isKnockoutComp && /penalt[ıi]/i.test(combinedStatusHint)
            ? 'Canlı · Penaltılar'
            : isKnockoutComp && /uzatma|uzt/i.test(combinedStatusHint)
              ? 'Canlı · Uzatma'
              : 'Canlı'
          : isPostponed
            ? 'Ertelendi'
            : isPlayed
              ? penaltyCardMatch
                ? `Maç Sonucu · Pen. ${penaltyCardMatch[1]}-${penaltyCardMatch[2]}`
                : extraTimeCardMatch
                  ? 'Maç Sonucu · Uzt.'
                  : 'Maç Sonucu'
              : 'Programda';

      const minute = isHalfTime
        ? 'İY'
        : minuteMatch
          ? `${minuteMatch[1]}'`
          : liveSnapshot?.minuteText || '';
      const parsedMatchTime = parseTurkishDateToCyprusIso(dayHeading, timeText);
      const finalId =
        matchId || `${league.slug}-${slugifyTr(homeTeam)}-${slugifyTr(awayTeam)}`;

      matches.push({
        id: finalId,
        league: league.name,
        league_slug: league.slug,
        home_team: homeTeam,
        away_team: awayTeam,
        home_logo: homeLogo,
        away_logo: awayLogo,
        home_score: homeScore,
        away_score: awayScore,
        status,
        minute,
        is_half_time: isHalfTime,
        half_time_score: isHalfTime && hasScore ? `${homeScore} - ${awayScore}` : null,
        match_time: parsedMatchTime.iso,
        stadium: null,
        match_url: matchUrl,
        events: [],
        referees: [],
        lineups: null,
        updated_at: nowIso,
        _isLive: isLive,
        _isPlayed: isPlayed,
        _hasExplicitTime: parsedMatchTime.hasExplicitTime,
      });
    }
  }

  return matches;
}

/**
 * Extracts live match IDs, exact live clock minutes, and live scores from https://ktff.org/canli-maclar
 * Note: strips <style>/<script> first because KTFF embeds `.live-matches-empty` in inline CSS.
 */
function parseLiveMatchesFromHtml(html: string): Map<string, LiveMatchSnapshot> {
  const byId = new Map<string, LiveMatchSnapshot>();
  if (!html) return byId;

  const mainMatch = html.match(/<main[\s\S]*?<\/main>/i);
  const rawScope = mainMatch ? mainMatch[0] : html;
  const scope = rawScope
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '');

  const cardRegex =
    /<a([^>]*class=["'][^"']*live-match-card[^"']*["'][^>]*)>([\s\S]*?)<\/a>/gi;
  let cardMatch: RegExpExecArray | null;
  while ((cardMatch = cardRegex.exec(scope)) !== null) {
    const attrs = cardMatch[1] || '';
    const body = cardMatch[2] || '';
    const link = extractKtffMatchLinkFromHtml(attrs) || extractKtffMatchLinkFromHtml(body);
    if (!link?.matchId) continue;

    const statusMatch = body.match(
      /<span[^>]*class=["'][^"']*live-match-card__status[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
    );
    const scoreMatch = body.match(
      /<strong[^>]*class=["'][^"']*live-match-card__score[^"']*["'][^>]*>([\s\S]*?)<\/strong>/i
    );
    const minuteText = statusMatch ? stripTags(statusMatch[1]) : '';
    const scorePair = scoreMatch
      ? stripTags(scoreMatch[1]).match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/)
      : null;

    byId.set(link.matchId, {
      id: link.matchId,
      minuteText,
      homeScore: scorePair ? Number.parseInt(scorePair[1], 10) : null,
      awayScore: scorePair ? Number.parseInt(scorePair[2], 10) : null,
    });
  }

  if (byId.size === 0) {
    const linkRegex =
      /href=["'](?:https?:\/\/(?:www\.)?ktff\.org)?\/maclar\/(?:[^"'/?#]+\/)?(\d+)(?:[?#][^"']*)?["']/gi;
    let m: RegExpExecArray | null;
    while ((m = linkRegex.exec(scope)) !== null) {
      if (!byId.has(m[1])) {
        byId.set(m[1], { id: m[1], minuteText: '', homeScore: null, awayScore: null });
      }
    }
  }

  return byId;
}

/**
 * Parses official standings from https://ktff.org/ligler/<slug>/puan-durumu
 * Targets specifically `table.table-standings--full` (ignores the 4-col sidebar table).
 */
function parseStandingsFromHtml(
  html: string,
  league: LeagueSeed,
  nowIso: string
): ScrapedStanding[] {
  const rows: ScrapedStanding[] = [];
  const fullTableMatch = html.match(
    /<table[^>]*class=["'][^"']*table-standings--full[^"']*["'][^>]*>([\s\S]*?)<\/table>/i
  );
  if (!fullTableMatch) return rows;

  const tbodyMatch = fullTableMatch[1].match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/i);
  const tbody = tbodyMatch ? tbodyMatch[1] : fullTableMatch[1];
  const trMatches = tbody.match(/<tr[\s\S]*?<\/tr>/gi) || [];

  const seenIds = new Set<string>();
  let fallbackRank = 0;

  for (const tr of trMatches) {
    if (/<th\b/i.test(tr)) continue;
    const cells = Array.from(tr.matchAll(/<td([^>]*)>([\s\S]*?)<\/td>/gi));
    if (cells.length < 9) continue;

    fallbackRank += 1;
    const rankAttrs = cells[0][1] || '';
    const rankHtml = cells[0][2] || '';
    const rankNum = Number.parseInt(stripTags(rankHtml), 10) || fallbackRank;
    const zoneColorMatch = rankAttrs.match(/--standing-position-color\s*:\s*(#[0-9a-f]{3,6})/i);
    const zoneColor = zoneColorMatch ? zoneColorMatch[1] : null;

    const teamHtml = cells[1][2] || '';
    const teamNameMatch = teamHtml.match(
      /<h6[^>]*class=["'][^"']*team-meta__name[^"']*["'][^>]*>([\s\S]*?)<\/h6>/i
    );
    const team = teamNameMatch ? stripTags(teamNameMatch[1]) : stripTags(teamHtml);
    if (!team) continue;

    const logoMatch = teamHtml.match(/<img[^>]+src=["']([^"']+)["']/i);
    const logoUrl = logoMatch ? toAbsoluteUrl(logoMatch[1]) : null;

    const parseIntCell = (idx: number) => {
      const raw = stripTags(cells[idx]?.[2] || '').replace(/[^\d-]/g, '');
      const n = Number.parseInt(raw, 10);
      return Number.isFinite(n) ? n : 0;
    };

    const played = parseIntCell(2);
    const won = parseIntCell(3);
    const drawn = parseIntCell(4);
    const lost = parseIntCell(5);
    const gf = parseIntCell(6);
    const ga = parseIntCell(7);
    const gdNum = parseIntCell(8);
    const points = cells.length >= 10 ? parseIntCell(9) : 0;

    const id = `${league.slug}__${slugifyTr(team)}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    rows.push({
      id,
      league_slug: league.slug,
      league_name: league.name,
      rank: rankNum,
      team,
      logo_url: logoUrl,
      played,
      won,
      drawn,
      lost,
      gf,
      ga,
      gd: gdNum > 0 ? `+${gdNum}` : String(gdNum),
      points,
      zone_color: zoneColor,
      updated_at: nowIso,
    });
  }

  return rows;
}

/**
 * Parses official top scorers from https://ktff.org/ligler/<slug>/gol-kralligi
 * Targets `<article class="top-scorer">` elements.
 */
function parseTopScorersFromHtml(
  html: string,
  league: LeagueSeed,
  nowIso: string
): ScrapedTopScorer[] {
  const scorers: ScrapedTopScorer[] = [];
  const articles = html.match(/<article[^>]*class=["'][^"']*top-scorer[^"']*["'][^>]*>[\s\S]*?<\/article>/gi) || [];
  const seenIds = new Set<string>();

  let rank = 0;
  for (const article of articles) {
    const nameMatch = article.match(
      /<[^>]*class=["'][^"']*top-scorer__name[^"']*["'][^>]*>([\s\S]*?)<\/(?:strong|div|h\d|span)>/i
    );
    const clubMatch = article.match(
      /<[^>]*class=["'][^"']*top-scorer__club[^"']*["'][^>]*>([\s\S]*?)<\/(?:span|div|p)>/i
    );
    const goalsMatch = article.match(
      /<[^>]*class=["'][^"']*top-scorer__goals[^"']*["'][^>]*>([\s\S]*?)<\/(?:strong|span|div)>/i
    );

    const playerName = nameMatch ? stripTags(nameMatch[1]) : '';
    const teamName = clubMatch ? stripTags(clubMatch[1]) : '';
    const goals = goalsMatch
      ? Number.parseInt(stripTags(goalsMatch[1]).replace(/[^\d]/g, ''), 10)
      : 0;

    if (!playerName || !Number.isFinite(goals) || goals <= 0) continue;

    const id = `${league.slug}__${slugifyTr(playerName)}__${slugifyTr(teamName || 'team')}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    rank += 1;
    scorers.push({
      id,
      league_slug: league.slug,
      league_name: league.name,
      rank,
      player_name: playerName,
      team_name: teamName,
      team_logo: null,
      goals,
      penalties: 0,
      matches_played: null,
      updated_at: nowIso,
    });

    if (scorers.length >= 30) break;
  }

  return scorers;
}

/**
 * Parses detailed match page https://ktff.org/maclar/<id>:
 * - SportsEvent JSON-LD (exact startDate, stadium, EventCompleted/EventScheduled)
 * - .match-hero__status (Maç Sonucu, Devre Arası, 65', etc.) & live score
 * - .match-timeline__row (Goals, Yellow Cards, Red Cards, Second Yellow, Substitutions)
 */
function parseMatchDetailHtml(html: string): {
  events: ParsedMatchEvent[];
  stadium: string | null;
  startDate: string | null;
  eventStatus: string | null;
  heroStatus: string | null;
  homeScore: number | null;
  awayScore: number | null;
  regularScore: string | null;
  extraTimeScore: string | null;
  penaltyScoreText: string | null;
  hasTimelineHalfTime: boolean;
  hasTimelineFullTime: boolean;
} {
  const events: ParsedMatchEvent[] = [];
  let stadium: string | null = null;
  let startDate: string | null = null;
  let eventStatus: string | null = null;
  let heroStatus: string | null = null;
  let homeScore: number | null = null;
  let awayScore: number | null = null;
  let regularHomeScore: number | null = null;
  let regularAwayScore: number | null = null;
  let etHomeScore: number | null = null;
  let etAwayScore: number | null = null;
  let penaltyScoreText: string | null = null;
  let finishHomeScore: number | null = null;
  let finishAwayScore: number | null = null;

  // 1) SportsEvent JSON-LD for stadium, exact startDate, and official eventStatus
  const ldRegex = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let ldMatch: RegExpExecArray | null;
  while ((ldMatch = ldRegex.exec(html)) !== null) {
    try {
      const j = JSON.parse(ldMatch[1]);
      if (j?.['@type'] === 'SportsEvent') {
        if (typeof j?.location?.name === 'string' && j.location.name.trim()) {
          stadium = decodeHtmlEntities(j.location.name);
        }
        if (typeof j?.startDate === 'string' && j.startDate.trim()) {
          startDate = j.startDate.trim();
        }
        if (typeof j?.eventStatus === 'string' && j.eventStatus.trim()) {
          eventStatus = j.eventStatus.trim();
        }
      }
    } catch {
      // Ignore invalid JSON-LD
    }
  }

  // 2) Hero status & score (including Extra Time "(Uzt. X-Y)" and Penalties "(Pen. X-Y)")
  const heroStatusMatch = html.match(
    /<(?:div|span|p)[^>]*class=["'][^"']*match-hero__status[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span|p)>/i
  );
  if (heroStatusMatch) {
    heroStatus = stripTags(heroStatusMatch[1]);
  }
  const heroResultBlockMatch = html.match(
    /<div[^>]*class=["'][^"']*match-hero__result[^"']*["'][^>]*>([\s\S]*?)<\/section>/i
  );
  const heroResultPlain = heroResultBlockMatch ? stripTags(heroResultBlockMatch[1]) : '';

  const heroScoreMatch = html.match(
    /<div[^>]*class=["'][^"']*match-hero__score[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
  );
  if (heroScoreMatch) {
    const scorePair = stripTags(heroScoreMatch[1]).match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/);
    if (scorePair) {
      regularHomeScore = Number.parseInt(scorePair[1], 10);
      regularAwayScore = Number.parseInt(scorePair[2], 10);
    }
  }

  const heroEtBlockMatch = html.match(
    /<[^>]*class=["'][^"']*match-hero__extra-time[^"']*["'][^>]*>([\s\S]*?)<\/(?:small|span|div)>/i
  );
  const etPair =
    (heroEtBlockMatch
      ? stripTags(heroEtBlockMatch[1]).match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/)
      : null) ||
    heroResultPlain.match(/(?:uzt\.?|uzatma|aet)[^\d]{0,10}(\d{1,2})\s*[-–:]\s*(\d{1,2})/i);
  if (etPair) {
    etHomeScore = Number.parseInt(etPair[1], 10);
    etAwayScore = Number.parseInt(etPair[2], 10);
  }

  const heroPenBlockMatch = html.match(
    /<[^>]*class=["'][^"']*match-hero__(?:shootout|penalt)[^"']*["'][^>]*>([\s\S]*?)<\/(?:small|span|div)>/i
  );
  const shootoutBannerMatch = html.match(
    /<div[^>]*class=["'][^"']*match-timeline__shootout[^"']*["'][^>]*>([\s\S]*?)<\/div>/i
  );
  const shootoutBannerPlain = shootoutBannerMatch ? stripTags(shootoutBannerMatch[1]) : '';
  const penPair =
    (heroPenBlockMatch
      ? stripTags(heroPenBlockMatch[1]).match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/)
      : null) ||
    heroResultPlain.match(/(?:pen\.?|penalt[ıi])[^\d]{0,10}(\d{1,2})\s*[-–:]\s*(\d{1,2})/i) ||
    shootoutBannerPlain.match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/);
  if (penPair) {
    penaltyScoreText = `${Number.parseInt(penPair[1], 10)}-${Number.parseInt(penPair[2], 10)}`;
  }

  // 2b) Timeline milestone markers (DEVRE ARASI / MAÇ SONUCU banners inside .match-timeline)
  const timelineBlockMatch = html.match(
    /<[^>]*class=["'][^"']*match-timeline[^"']*["'][^>]*>([\s\S]*?)(?:<\/section>|<footer|<script)/i
  );
  const timelinePlain = timelineBlockMatch ? normalizeTr(stripTags(timelineBlockMatch[1])) : '';
  const hasTimelineHalfTime = /\bdevre\s+arasi\b/.test(timelinePlain);
  const finishBannerMatch = html.match(
    /<footer[^>]*class=["'][^"']*match-timeline__finish[^"']*["'][^>]*>([\s\S]*?)<\/footer>/i
  );
  const finishPlain = finishBannerMatch ? stripTags(finishBannerMatch[1]) : '';
  const hasTimelineFullTime = /\bmac\s+sonucu\b/.test(timelinePlain) || Boolean(finishBannerMatch);
  if (finishPlain) {
    const finishPair = finishPlain.match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/);
    if (finishPair) {
      finishHomeScore = Number.parseInt(finishPair[1], 10);
      finishAwayScore = Number.parseInt(finishPair[2], 10);
    }
  }

  // 3) Parse .match-timeline__row blocks
  const rowChunks = html.split(/<(?:div|li|article)[^>]*class=["'][^"']*match-timeline__row[^"']*["'][^>]*>/i).slice(1);
  for (const chunk of rowChunks) {
    // Limit chunk to this timeline row (up to next section/footer/script)
    const cutIdx = chunk.search(/<\/section>|<footer|<script/i);
    const rowHtml = cutIdx >= 0 ? chunk.slice(0, cutIdx) : chunk;

    const minMatch = rowHtml.match(
      /<(?:div|span|time|p|strong|b)[^>]*class=["'][^"']*match-timeline__minute[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span|time|p|strong|b)>/i
    );
    if (!minMatch || minMatch.index === undefined) continue;

    const minute = stripTags(minMatch[1]);
    const homeBlock = rowHtml.slice(0, minMatch.index);
    const awayBlock = rowHtml.slice(minMatch.index + minMatch[0].length);

    const parseSideBlock = (block: string, side: 'home' | 'away') => {
      const explicitPersonLinks = Array.from(
        block.matchAll(/<a[^>]*class=["'][^"']*match-timeline__person-link[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)
      ).map((m) => stripTags(m[1]));
      const personLinks =
        explicitPersonLinks.length > 0
          ? explicitPersonLinks
          : Array.from(
              block.matchAll(/<a[^>]*href=["'][^"']*\/(?:futbolcular|oyuncular)\/[^"']*["'][^>]*>([\s\S]*?)<\/a>/gi)
            ).map((m) => stripTags(m[1]));

      const strongMatch = block.match(/<strong[^>]*>([\s\S]*?)<\/strong>/i);
      if (personLinks.length === 0 && !strongMatch) return;

      const smallMatch = block.match(/<small[^>]*>([\s\S]*?)<\/small>/i);
      const smallText = smallMatch ? stripTags(smallMatch[1]) : '';
      const lowerBlock = `${block} ${smallText}`.toLowerCase();
      const normBlock = normalizeTr(`${block} ${smallText}`);

      // A) Substitution
      if (
        /match-timeline__substitution|oyuncu\s*degisikligi|cikan\s*oyuncu|giren\s*oyuncu/i.test(
          normBlock
        )
      ) {
        const outLinkMatch = block.match(
          /match-timeline__substitution-out[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i
        );
        const inLinkMatch = block.match(
          /match-timeline__substitution-in[\s\S]*?<a[^>]*>([\s\S]*?)<\/a>/i
        );
        const playerOut = outLinkMatch ? stripTags(outLinkMatch[1]) : personLinks[0];
        const playerIn = inLinkMatch ? stripTags(inLinkMatch[1]) : personLinks[1] || personLinks[0];

        events.push({
          minute,
          side,
          type: 'substitution',
          player: playerIn || playerOut,
          playerIn: playerIn || undefined,
          playerOut: playerOut || undefined,
          detail: 'Oyuncu Değişikliği',
        });
        return;
      }

      const playerName =
        personLinks[0] ||
        (strongMatch
          ? stripTags(strongMatch[1])
              .replace(/\(\d+\s*-\s*\d+\)/g, '')
              .split(' / ')[0]
              .trim()
          : '');
      if (!playerName) return;

      // B) Second Yellow -> Red Card
      if (
        /cift\s*sari|ikinci\s*sari|2\.\s*sari|sari.?kirmizi|yellow.?red|card--second-yellow/i.test(
          normBlock
        )
      ) {
        events.push({
          minute,
          side,
          type: 'yellow-red-card',
          player: playerName,
          detail: 'İkinci Sarıdan Kırmızı Kart',
        });
        return;
      }

      // C) Red Card
      if (/kirmizi\s*kart|card--red|red-card/i.test(normBlock)) {
        events.push({
          minute,
          side,
          type: 'red-card',
          player: playerName,
          detail: 'Kırmızı Kart',
        });
        return;
      }

      // D) Yellow Card
      if (/sari\s*kart|card--yellow|yellow-card/i.test(normBlock)) {
        events.push({
          minute,
          side,
          type: 'yellow-card',
          player: playerName,
          detail: 'Sarı Kart',
        });
        return;
      }

      // E) Penalty Shootout Kick (1. P, 2. P ...) vs In-Play Goal
      const scoreSnapMatch =
        block.match(/<span>\s*\((\d{1,2}\s*-\s*\d{1,2})\)\s*<\/span>/i) ||
        block.match(/\((\d{1,2}\s*-\s*\d{1,2})\)/);
      const isShootoutKick =
        /^\d+\.\s*p\b/i.test(minute) ||
        /\d+\.\s*penalt[ıi]/i.test(smallText);
      if (isShootoutKick) {
        const isMissed = /ka[çc][ıi]rd[ıi]|missed|saved|kurtard[ıi]|direk|match-timeline__goal--own/i.test(
          lowerBlock
        );
        events.push({
          minute,
          side,
          type: 'status',
          player: playerName,
          detail: isMissed ? 'Seri Penaltı · Kaçırdı' : 'Seri Penaltı · Gol',
          scoreSnapshot: scoreSnapMatch ? scoreSnapMatch[1].replace(/\s+/g, '') : undefined,
        });
        return;
      }

      const isGoal =
        Boolean(scoreSnapMatch) ||
        /fa-futbol|match-timeline__goal|\bgol\b|penalt|kendi\s*kalesi/i.test(lowerBlock);
      if (isGoal) {
        let detail = 'Gol';
        if (/penalt/i.test(lowerBlock)) detail = 'Penaltı (P)';
        else if (
          /match-timeline__goal--own|own[-_]?goal|kendi\s*kalesi|\(k\.?k\.?\)|\bk\.k\./i.test(
            lowerBlock
          )
        ) {
          detail = 'Kendi Kalesine (KK)';
        }
        events.push({
          minute,
          side,
          type: 'goal',
          player: playerName,
          detail,
          scoreSnapshot: scoreSnapMatch ? scoreSnapMatch[1].replace(/\s+/g, '') : undefined,
        });
      }
    };

    parseSideBlock(homeBlock, 'home');
    parseSideBlock(awayBlock, 'away');
  }

  // Fallback shootout score from latest shootout kick snapshot or scored kick count
  if (!penaltyScoreText) {
    const shootoutRows = events.filter((e) => /^\d+\.\s*p\b/i.test(e.minute));
    if (shootoutRows.length > 0) {
      const lastSnap = [...shootoutRows]
        .reverse()
        .map((e) => e.scoreSnapshot?.match(/^(\d{1,2})\s*[-–:]\s*(\d{1,2})$/))
        .find((m) => Boolean(m));
      if (lastSnap) {
        penaltyScoreText = `${Number.parseInt(lastSnap[1], 10)}-${Number.parseInt(lastSnap[2], 10)}`;
      } else {
        const sh = shootoutRows.filter((e) => e.side === 'home' && !/ka[çc][ıi]rd[ıi]/i.test(e.detail || '')).length;
        const sa = shootoutRows.filter((e) => e.side === 'away' && !/ka[çc][ıi]rd[ıi]/i.test(e.detail || '')).length;
        if (sh > 0 || sa > 0) {
          penaltyScoreText = `${sh}-${sa}`;
        }
      }
    }
  }

  // Reconcile final score: Extra Time > Timeline Finish Banner > Extra-Time Goal Events > Hero Regular Score
  if (etHomeScore !== null && etAwayScore !== null) {
    homeScore = etHomeScore;
    awayScore = etAwayScore;
  } else if (hasTimelineFullTime && finishHomeScore !== null && finishAwayScore !== null) {
    homeScore = finishHomeScore;
    awayScore = finishAwayScore;
  } else if (regularHomeScore !== null && regularAwayScore !== null) {
    homeScore = regularHomeScore;
    awayScore = regularAwayScore;
    const goalEvents = events.filter((e) => e.type === 'goal' && !/^\d+\.\s*p\b/i.test(e.minute));
    const hasEtGoal = goalEvents.some((e) => {
      const base = parseClockMinuteBase(e.minute);
      return base !== null && base >= 91 && base <= 135;
    });
    if (hasEtGoal) {
      const gh = goalEvents.filter((e) => e.side === 'home').length;
      const ga = goalEvents.filter((e) => e.side === 'away').length;
      if (gh + ga === goalEvents.length && gh >= homeScore && ga >= awayScore && (gh > homeScore || ga > awayScore)) {
        homeScore = gh;
        awayScore = ga;
      }
    }
  } else if (finishHomeScore !== null && finishAwayScore !== null) {
    homeScore = finishHomeScore;
    awayScore = finishAwayScore;
  }

  return {
    events,
    stadium,
    startDate,
    eventStatus,
    heroStatus,
    homeScore,
    awayScore,
    regularScore:
      regularHomeScore !== null && regularAwayScore !== null
        ? `${regularHomeScore}-${regularAwayScore}`
        : null,
    extraTimeScore:
      etHomeScore !== null && etAwayScore !== null ? `${etHomeScore}-${etAwayScore}` : null,
    penaltyScoreText,
    hasTimelineHalfTime,
    hasTimelineFullTime,
  };
}

/**
 * Parses referees/officials from https://ktff.org/maclar/<id>?tab=information
 */
function parseMatchOfficialsHtml(html: string): {
  referees: MatchOfficial[];
  stadium: string | null;
} {
  const referees: MatchOfficial[] = [];
  let stadium: string | null = null;

  const rowRegex =
    /<div[^>]*class=["'][^"']*match-information__row[^"']*["'][^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>\s*<strong[^>]*>([\s\S]*?)<\/strong>\s*<\/div>/gi;
  let m: RegExpExecArray | null;
  while ((m = rowRegex.exec(html)) !== null) {
    const role = stripTags(m[1]);
    const name = stripTags(m[2]);
    if (!role || !name) continue;
    if (/stadyum|saha/i.test(role) && !/komiser/i.test(role)) {
      stadium = name;
    } else {
      referees.push({ role, name });
    }
  }

  return { referees, stadium };
}

function getLineupStats(raw: unknown): {
  homeStarting: number;
  awayStarting: number;
  total: number;
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { homeStarting: 0, awayStarting: 0, total: 0 };
  }
  const obj = raw as Record<string, unknown>;
  const home = obj.home as Record<string, unknown> | undefined;
  const away = obj.away as Record<string, unknown> | undefined;
  const homeStarting = Array.isArray(home?.starting) ? home.starting.length : 0;
  const awayStarting = Array.isArray(away?.starting) ? away.starting.length : 0;
  const homeSubs = Array.isArray(home?.substitutes) ? home.substitutes.length : 0;
  const awaySubs = Array.isArray(away?.substitutes) ? away.substitutes.length : 0;
  const homeStaff = Array.isArray(home?.staff) ? home.staff.length : 0;
  const awayStaff = Array.isArray(away?.staff) ? away.staff.length : 0;
  return {
    homeStarting,
    awayStarting,
    total: homeStarting + awayStarting + homeSubs + awaySubs + homeStaff + awayStaff,
  };
}

function hasAnyLineups(raw: unknown): boolean {
  return getLineupStats(raw).total > 0;
}

/**
 * Only consider lineups complete when BOTH teams have their full starting XI (11+11),
 * preventing partial pre-match entries (e.g. 7 home players, 0 away) from freezing forever.
 */
function hasCompleteLineups(raw: unknown): boolean {
  const stats = getLineupStats(raw);
  return stats.homeStarting >= 11 && stats.awayStarting >= 11;
}

function isShootoutParsedEvent(ev?: ParsedMatchEvent | null): boolean {
  if (!ev) return false;
  return (
    /^\d+\.\s*p\b/i.test(String(ev.minute || '').trim()) ||
    /seri\s*penalt|shootout|ka[çc][ıi]rd[ıi]/i.test(String(ev.detail || ''))
  );
}

function countGoalEvents(events: ParsedMatchEvent[]): number {
  return events.filter((e) => e.type === 'goal' && !isShootoutParsedEvent(e)).length;
}

function hasMissingGoalEvents(m: ScrapedMatch): boolean {
  const goalEvents = m.events.filter((e) => e.type === 'goal' && !isShootoutParsedEvent(e));
  const homeScore = Math.max(0, m.home_score);
  const awayScore = Math.max(0, m.away_score);
  const totalGoals = homeScore + awayScore;
  const homeGoalEvents = goalEvents.filter((e) => e.side === 'home').length;
  const awayGoalEvents = goalEvents.filter((e) => e.side === 'away').length;
  if (homeGoalEvents > homeScore || awayGoalEvents > awayScore) {
    return true;
  }
  return totalGoals > 0 && countGoalEvents(m.events) < totalGoals;
}

function parseEventSortMin(v: string): number {
  const m = String(v || '').match(/(\d{1,3})(?:\+(\d{1,2}))?/);
  return m ? Number(m[1]) * 100 + Number(m[2] || 0) : 0;
}

function deriveAllEventsFromLineups(
  lineups: ParsedLineups | null | undefined
): ParsedMatchEvent[] {
  if (!lineups) return [];
  const derived: ParsedMatchEvent[] = [];

  const collectSide = (team: ParsedTeamLineup | undefined, side: 'home' | 'away') => {
    if (!team) return;
    const outsByMin = new Map<string, Array<{ minute: string; player: string }>>();
    const insByMin = new Map<string, Array<{ minute: string; player: string }>>();
    const players = [...(team.starting || []), ...(team.substitutes || [])];

    for (const p of players) {
      const pName = (p?.name || '').trim();
      if (!pName || !Array.isArray(p.badges)) continue;
      for (const badge of p.badges) {
        const b = String(badge || '').trim();
        const m = b.match(/^([^:]+)\s*:\s*(.+)$/);
        if (!m) continue;
        const labelNorm = normalizeTr(m[1]);
        const rawMins = m[2]
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);

        for (const minRaw of rawMins) {
          if (!/\d/.test(minRaw)) continue;
          const minClean = minRaw.endsWith("'") ? minRaw : `${minRaw}'`;
          const minKey = String(parseEventSortMin(minClean));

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
  return derived.sort((a, b) => parseEventSortMin(a.minute) - parseEventSortMin(b.minute));
}

function mergeParsedEventLists(
  primary: ParsedMatchEvent[],
  secondary: ParsedMatchEvent[]
): ParsedMatchEvent[] {
  if (secondary.length === 0) return primary;
  if (primary.length === 0) return secondary;
  const merged = [...primary];
  const playersMatch = (a?: string, b?: string) => {
    const na = normalizeTr(a || '');
    const nb = normalizeTr(b || '');
    if (!na || !nb) return false;
    return na === nb || na.includes(nb) || nb.includes(na);
  };
  for (const cand of secondary) {
    const cMin = Math.floor(parseEventSortMin(cand.minute) / 100);
    if (cand.type === 'substitution') {
      const dup = merged.some((ev) => {
        if (ev.type !== 'substitution' || ev.side !== cand.side) return false;
        const eMin = Math.floor(parseEventSortMin(ev.minute) / 100);
        if (Math.abs(eMin - cMin) > 1) return false;
        return (
          (cand.playerIn && (playersMatch(ev.playerIn, cand.playerIn) || playersMatch(ev.player, cand.playerIn))) ||
          (cand.playerOut && playersMatch(ev.playerOut, cand.playerOut))
        );
      });
      if (!dup) merged.push(cand);
    } else {
      const dup = merged.some((ev) => {
        if (ev.type !== cand.type) return false;
        const eMin = Math.floor(parseEventSortMin(ev.minute) / 100);
        if (Math.abs(eMin - cMin) > 1) return false;
        return playersMatch(ev.player, cand.player);
      });
      if (!dup) merged.push(cand);
    }
  }
  return merged.sort((a, b) => parseEventSortMin(a.minute) - parseEventSortMin(b.minute));
}

function reconcileOwnGoalEvents(
  events: ParsedMatchEvent[],
  expH: number,
  expA: number
): void {
  if (events.length === 0) return;
  const inPlayGoals = events.filter((e) => e.type === 'goal' && !isShootoutParsedEvent(e));
  let shPrev = 0;
  let saPrev = 0;
  for (const g of inPlayGoals) {
    const sm = String(g.scoreSnapshot || '').match(/(\d{1,2})\s*[-–:]\s*(\d{1,2})/);
    if (sm) {
      const sh = Number.parseInt(sm[1], 10);
      const sa = Number.parseInt(sm[2], 10);
      if (sh > shPrev && sa === saPrev && g.side === 'away') {
        g.side = 'home';
        if (!/kendi|kk/i.test(g.detail || '')) g.detail = 'Kendi Kalesine (KK)';
      } else if (sa > saPrev && sh === shPrev && g.side === 'home') {
        g.side = 'away';
        if (!/kendi|kk/i.test(g.detail || '')) g.detail = 'Kendi Kalesine (KK)';
      }
      shPrev = sh;
      saPrev = sa;
    } else {
      if (g.side === 'home') shPrev += 1;
      else if (g.side === 'away') saPrev += 1;
    }
  }
  if (inPlayGoals.length === expH + expA && inPlayGoals.length > 0) {
    const hGoals = inPlayGoals.filter((g) => g.side === 'home');
    const aGoals = inPlayGoals.filter((g) => g.side === 'away');
    if (hGoals.length > expH && aGoals.length < expA) {
      const excess = hGoals.length - expH;
      const cands = hGoals.filter((g) => !g.scoreSnapshot).reverse();
      for (let i = 0; i < Math.min(excess, cands.length); i += 1) {
        cands[i].side = 'away';
        cands[i].detail = 'Kendi Kalesine (KK)';
      }
    } else if (aGoals.length > expA && hGoals.length < expH) {
      const excess = aGoals.length - expA;
      const cands = aGoals.filter((g) => !g.scoreSnapshot).reverse();
      for (let i = 0; i < Math.min(excess, cands.length); i += 1) {
        cands[i].side = 'home';
        cands[i].detail = 'Kendi Kalesine (KK)';
      }
    }
  }
}

function needsCupOrShootoutRefresh(m: ScrapedMatch, prev?: Record<string, unknown>): boolean {
  if (!m._isPlayed) return false;
  const isKnockout = isCupOrKnockoutCompetition(m.league_slug, m.league);
  if (!isKnockout) {
    // Also repair stale league rows previously marked 'Maç Sonucu · Uzt.' by operator minute typos
    const prevStatus = normalizeTr(String(prev?.status || m.status || ''));
    return prevStatus.includes('uzt') || prevStatus.includes('uzatma');
  }
  const hasLegacyShootoutGoal = m.events.some(
    (e) => e.type === 'goal' && isShootoutParsedEvent(e)
  );
  if (hasLegacyShootoutGoal) return true;
  const prevStatus = normalizeTr(String(prev?.status || m.status || ''));
  const hasShootout = m.events.some((e) => isShootoutParsedEvent(e));
  if (hasShootout && !prevStatus.includes('pen.')) return true;
  if (
    m.home_score === m.away_score &&
    !prevStatus.includes('pen.') &&
    !prevStatus.includes('penaltilarla')
  ) {
    return true;
  }
  return false;
}

/**
 * Parses official match lineups (İlk 11, Yedekler, Teknik Ekip, Forma No, Kaptan/KL rozetleri)
 * from https://ktff.org/maclar/<id>?tab=lineups
 */
function parseMatchLineupsHtml(html: string): ParsedLineups | null {
  const articles =
    html.match(/<article[^>]*class=["'][^"']*match-lineup[^"']*["'][^>]*>[\s\S]*?<\/article>/gi) ||
    [];
  if (articles.length < 2) return null;

  const parseTeamArticle = (articleHtml: string): ParsedTeamLineup => {
    const team: ParsedTeamLineup = {
      starting: [],
      substitutes: [],
      staff: [],
    };

    const groupRegex =
      /<details[^>]*data-lineup-group=["']([^"']+)["'][^>]*>([\s\S]*?)<\/details>/gi;
    let gMatch: RegExpExecArray | null;

    while ((gMatch = groupRegex.exec(articleHtml)) !== null) {
      const groupName = gMatch[1].trim().toLowerCase();
      const groupBody = gMatch[2];
      const rows = groupBody
        .split(/<div[^>]*class=["'][^"']*match-lineup__row[^"']*["'][^>]*>/i)
        .slice(1);

      for (const rowHtml of rows) {
        const numMatch = rowHtml.match(
          /<span[^>]*class=["'][^"']*match-lineup__number[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
        );
        const linkMatch = rowHtml.match(
          /<a[^>]*class=["'][^"']*match-lineup__person-link[^"']*["'][^>]*>([\s\S]*?)<\/a>/i
        );
        const strongMatch = rowHtml.match(/<strong[^>]*>([\s\S]*?)<\/strong>/i);

        const number = numMatch ? stripTags(numMatch[1]) : '';
        const name = linkMatch
          ? stripTags(linkMatch[1])
          : strongMatch
            ? stripTags(strongMatch[1])
            : '';
        if (!name) continue;

        const badges: string[] = [];

        // Extract badges (Kaptan, KL, Gol, Kendi Kalesine, etc.) from .match-lineup__event spans
        const eventSpans = Array.from(
          rowHtml.matchAll(/<span([^>]*class=["'][^"']*match-lineup__event[^"']*["'][^>]*)>([\s\S]*?)<\/span>/gi)
        );
        for (const sp of eventSpans) {
          const fullAttrs = sp[1] || '';
          const innerHtml = sp[2] || '';
          const text = stripTags(innerHtml);
          const titleM = fullAttrs.match(/title=["']([^"']+)["']/i);
          const titleVal = titleM ? decodeHtmlEntities(titleM[1]) : '';
          const combinedSpanHint = `${fullAttrs} ${innerHtml} ${titleVal}`.toLowerCase();
          const isOwnGoalSpan =
            /own[-_]?goal|--own|kendi\s*kalesi|\(k\.?k\.?\)|\bk\.k\./i.test(combinedSpanHint);
          const isPenaltySpan = /--pen|penalt/i.test(combinedSpanHint);

          if (/kaptan|captain/i.test(titleVal) || text === 'K') {
            if (!badges.includes('Kaptan')) badges.push('Kaptan');
          } else if (/kaleci|goalkeeper/i.test(titleVal) || text === 'KL') {
            if (!badges.includes('KL')) badges.push('KL');
          } else if (titleVal) {
            let finalBadge = titleVal;
            if (isOwnGoalSpan && /^gol\s*:/i.test(finalBadge)) {
              finalBadge = finalBadge.replace(/^gol\s*:/i, 'Kendi Kalesine:');
            } else if (isPenaltySpan && /^gol\s*:/i.test(finalBadge)) {
              finalBadge = finalBadge.replace(/^gol\s*:/i, 'Penaltı:');
            }
            if (!badges.includes(finalBadge)) badges.push(finalBadge);
          } else if (text) {
            if (!badges.includes(text)) badges.push(text);
          }
        }

        // For technical staff, capture role label from .match-lineup__license (e.g. "Teknik Direktör")
        if (groupName.includes('staff') || groupName.includes('technical')) {
          const roleMatch = rowHtml.match(
            /<span[^>]*class=["'][^"']*match-lineup__license[^"']*["'][^>]*>([\s\S]*?)<\/span>/i
          );
          const roleLabel = roleMatch ? stripTags(roleMatch[1]) : '';
          if (roleLabel && !/^lisans/i.test(roleLabel) && !badges.includes(roleLabel)) {
            badges.push(roleLabel);
          }
          team.staff.push({ number, name, badges });
        } else if (groupName.includes('sub')) {
          team.substitutes.push({ number, name, badges });
        } else {
          team.starting.push({ number, name, badges });
        }
      }
    }

    return team;
  };

  const home = parseTeamArticle(articles[0]);
  const away = parseTeamArticle(articles[1]);
  if (
    home.starting.length === 0 &&
    away.starting.length === 0 &&
    home.substitutes.length === 0 &&
    away.substitutes.length === 0
  ) {
    return null;
  }

  return { home, away };
}

function derivePrevPhase(prev: Record<string, unknown>): {
  wasLive: boolean;
  wasPlayed: boolean;
  wasHT: boolean;
  wasET: boolean;
  wasETHT: boolean;
  wasET2H: boolean;
  wasPens: boolean;
} {
  const status = normalizeTr(String(prev.status || ''));
  const minute = normalizeTr(String(prev.minute || ''));
  const prevMinBase = parseClockMinuteBase(String(prev.minute || ''));
  const prevEvents = Array.isArray(prev.events) ? (prev.events as ParsedMatchEvent[]) : [];
  const isKnockout = isCupOrKnockoutCompetition(
    String(prev.league_slug || ''),
    String(prev.league || '')
  );
  const hadEtEvent =
    isKnockout && prevEvents.some((e) => isStrictExtraTimeClockMinute(e?.minute));
  const hadShootoutEvent = isKnockout && prevEvents.some((e) => isShootoutParsedEvent(e));

  const wasPens =
    isKnockout &&
    (status.includes('pen.') ||
      status.includes('penalt') ||
      minute === 'pen' ||
      minute.includes('penalt') ||
      hadShootoutEvent);
  const wasET =
    isKnockout &&
    (wasPens ||
      hadEtEvent ||
      status.includes('uzatma') ||
      status.includes('uzt') ||
      minute.includes('uzt') ||
      (prevMinBase !== null && prevMinBase >= 91 && prevMinBase <= 125));
  const wasETHT =
    wasET &&
    (Boolean(prev.is_half_time) ||
      status.includes('uzatma devre arasi') ||
      minute === 'uzt iy');
  const wasET2H =
    wasET &&
    !wasETHT &&
    (status.includes('uzatma 2') ||
      status.includes('2. uzatma') ||
      (prevMinBase !== null && prevMinBase >= 106 && prevMinBase <= 125));
  const wasHT =
    !wasET &&
    (Boolean(prev.is_half_time) ||
      status.includes('devre arasi') ||
      status === 'devre' ||
      status === 'iy' ||
      status === 'i.y.' ||
      status === 'ht' ||
      status === 'da' ||
      minute === 'iy' ||
      minute === 'i.y.' ||
      minute === 'ht' ||
      minute === 'da' ||
      minute === 'devre' ||
      minute.includes('devre arasi'));
  const wasPlayed =
    !wasHT &&
    !wasETHT &&
    (status.includes('sonucu') ||
      status.includes('uzatma sonucu') ||
      status.includes('penaltilarla') ||
      status.includes('pen.') ||
      status === 'ms' ||
      status === 'ft' ||
      status === 'bitti' ||
      status === 'finished');
  const wasLive =
    wasHT ||
    wasETHT ||
    (!wasPlayed &&
      (status.includes('canli') ||
        status === 'live' ||
        wasET ||
        /^\d+/.test(minute)));
  return { wasLive, wasPlayed, wasHT, wasET, wasETHT, wasET2H, wasPens };
}

function parseClockMinuteBase(raw?: string | null): number | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (/^\d+\.\s*p\b/i.test(trimmed)) return null;
  const apo = trimmed.match(/\b(\d{1,3})(?:\+\d{1,2})?\s*['’]/);
  if (apo) return Number.parseInt(apo[1], 10);
  const bare = trimmed.match(/^(\d{1,3})(?:\+\d{1,2})?$/);
  return bare ? Number.parseInt(bare[1], 10) : null;
}

function hasSecondHalfSignal(
  statusText?: string | null,
  minuteText?: string | null,
  events?: ParsedMatchEvent[],
  elapsedMin: number = Number.NaN
): boolean {
  const stNorm = normalizeTr(statusText || '');
  const minNorm = normalizeTr(minuteText || '');
  const combined = `${stNorm} ${minNorm}`.trim();

  if (
    stNorm.includes('devre arasi') ||
    minNorm.includes('devre arasi') ||
    stNorm === 'iy' ||
    minNorm === 'iy' ||
    stNorm === 'i.y.' ||
    minNorm === 'i.y.' ||
    stNorm === 'ht' ||
    minNorm === 'ht' ||
    stNorm === 'da' ||
    minNorm === 'da' ||
    combined.includes('1. devre') ||
    combined.includes('1. yari') ||
    combined.includes('ilk yari') ||
    /\b1h\b/.test(combined)
  ) {
    return false;
  }

  const explicitMin = parseClockMinuteBase(minuteText) ?? parseClockMinuteBase(statusText);
  if (explicitMin !== null) {
    if (explicitMin <= 45) return false;
    if (explicitMin >= 46 && explicitMin <= 135) return true;
  }

  if (
    combined.includes('2. devre') ||
    combined.includes('2. yari') ||
    combined.includes('ikinci devre') ||
    combined.includes('ikinci yari') ||
    /\b2h\b/.test(combined) ||
    combined.includes('uzatma') ||
    combined.includes('uzt') ||
    combined.includes('penalt')
  ) {
    return true;
  }

  if (Array.isArray(events)) {
    for (const ev of events) {
      const evMin = parseClockMinuteBase(ev?.minute);
      if (evMin !== null && evMin >= 46 && evMin <= 135) {
        return true;
      }
    }
  }

  // Generic "Canlı" / "Oynanıyor" without explicit minute or 2nd-half label:
  // only allow exiting Half Time once >= 59m have elapsed since kickoff.
  return Number.isFinite(elapsedMin) && elapsedMin >= 59;
}

type PushMatchPhase =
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

const BRAND_PUSH_ICON = 'https://cegaajansphoto.com/assets/aistudio/app-icon-192-v3.png';

const PUSH_PHASE_STYLE: Record<
  PushMatchPhase,
  { symbol: string; badgeTr: string; badgeEn: string }
> = {
  reminder: { symbol: '⏰', badgeTr: '30 DK KALDI', badgeEn: '30 MIN LEFT' },
  kickoff: { symbol: '🔴', badgeTr: 'CANLI', badgeEn: 'LIVE' },
  goal: { symbol: '⚽', badgeTr: 'GOL · CANLI', badgeEn: 'GOAL · LIVE' },
  halftime: { symbol: '⏱️', badgeTr: 'İY', badgeEn: 'HT' },
  secondhalf: { symbol: '🔴', badgeTr: '2. YARI BAŞLADI', badgeEn: '2ND HALF' },
  extratime: { symbol: '⏱️', badgeTr: 'UZT', badgeEn: 'AET' },
  extratimeht: { symbol: '⏱️', badgeTr: 'UZT İY', badgeEn: 'ET HT' },
  extratime2h: { symbol: '🔴', badgeTr: 'UZT 2. DEVRE', badgeEn: 'ET 2ND HALF' },
  penalties: { symbol: '🥅', badgeTr: 'PENALTILAR', badgeEn: 'PENALTIES' },
  fulltime: { symbol: '⏱️', badgeTr: 'MS', badgeEn: 'FT' },
  test: { symbol: '🔔', badgeTr: 'TEST', badgeEn: 'TEST' },
};

interface VapidKeyBundle {
  publicKey: string;
  privateKey: CryptoKey;
}

interface PushSubscriptionRow {
  endpoint: string;
  p256dh: string;
  auth: string;
  all_matches: boolean;
  favorite_team: string | null;
  match_ids: string[] | null;
  lang: string | null;
}

function normalizeFavTeamTag(raw?: string | null): string {
  return (raw || '')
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
    .replace(/\s+/g, ' ')
    .trim();
}

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlDecode(str: string): Uint8Array {
  const clean = str.trim().replace(/-/g, '+').replace(/_/g, '/');
  const pad = clean.length % 4 === 0 ? '' : '='.repeat(4 - (clean.length % 4));
  const bin = atob(clean + pad);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

function concatUint8Arrays(...arrays: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const a of arrays) total += a.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

function isSafePushEndpointUrl(rawUrl: string): URL | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host.endsWith('.local') ||
      host === '0.0.0.0' ||
      host.startsWith('127.') ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host === '::1' ||
      host.startsWith('[fc') ||
      host.startsWith('[fd') ||
      host.startsWith('[fe80')
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

async function ensureVapidKeys(
  supabase: ReturnType<typeof createClient>
): Promise<VapidKeyBundle> {
  const { data: existing, error: readErr } = await supabase
    .from('private_push_keys')
    .select('vapid_public_key, vapid_private_jwk')
    .eq('id', 'default')
    .maybeSingle();

  if (readErr) {
    throw new Error(`private_push_keys okunamadı (${readErr.message}). Push SQL migrasyonunu çalıştırın.`);
  }

  if (existing?.vapid_private_jwk && existing?.vapid_public_key) {
    const privateKey = await crypto.subtle.importKey(
      'jwk',
      existing.vapid_private_jwk as JsonWebKey,
      { name: 'ECDSA', namedCurve: 'P-256' },
      false,
      ['sign']
    );
    // Ensure public.push_config is also populated
    await supabase
      .from('push_config')
      .upsert(
        {
          id: 'default',
          vapid_public_key: String(existing.vapid_public_key),
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'id' }
      );
    return {
      publicKey: String(existing.vapid_public_key),
      privateKey,
    };
  }

  const keyPair = await crypto.subtle.generateKey(
    { name: 'ECDSA', namedCurve: 'P-256' },
    true,
    ['sign', 'verify']
  );

  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const publicKey = base64UrlEncode(rawPub);
  const privateJwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  const nowIso = new Date().toISOString();

  const { error: privErr } = await supabase.from('private_push_keys').upsert(
    {
      id: 'default',
      vapid_public_key: publicKey,
      vapid_private_jwk: privateJwk,
      created_at: nowIso,
      updated_at: nowIso,
    },
    { onConflict: 'id' }
  );
  if (privErr) {
    throw new Error(`VAPID private key kaydedilemedi: ${privErr.message}`);
  }

  const { error: pubErr } = await supabase.from('push_config').upsert(
    {
      id: 'default',
      vapid_public_key: publicKey,
      updated_at: nowIso,
    },
    { onConflict: 'id' }
  );
  if (pubErr) {
    throw new Error(`VAPID public key kaydedilemedi: ${pubErr.message}`);
  }

  const signingKey = await crypto.subtle.importKey(
    'jwk',
    privateJwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign']
  );

  return { publicKey, privateKey: signingKey };
}

async function buildVapidAuthHeader(
  endpointOrigin: string,
  bundle: VapidKeyBundle
): Promise<string> {
  const enc = new TextEncoder();
  const headerB64 = base64UrlEncode(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payloadB64 = base64UrlEncode(
    enc.encode(
      JSON.stringify({
        aud: endpointOrigin,
        exp,
        sub: VAPID_SUBJECT,
      })
    )
  );
  const unsignedToken = `${headerB64}.${payloadB64}`;
  const sigBuf = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    bundle.privateKey,
    enc.encode(unsignedToken)
  );
  const sigB64 = base64UrlEncode(new Uint8Array(sigBuf));
  return `vapid t=${unsignedToken}.${sigB64}, k=${bundle.publicKey}`;
}

async function encryptWebPushPayload(
  plaintextJson: string,
  p256dhBase64Url: string,
  authBase64Url: string
): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const clientPublicBytes = base64UrlDecode(p256dhBase64Url);
  const authSecretBytes = base64UrlDecode(authBase64Url);
  if (clientPublicBytes.length !== 65 || clientPublicBytes[0] !== 0x04) {
    throw new Error('Invalid client p256dh public key');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const asKeyPair = await crypto.subtle.generateKey(
    { name: 'ECDH', namedCurve: 'P-256' },
    true,
    ['deriveBits']
  );
  const asPublicBytes = new Uint8Array(await crypto.subtle.exportKey('raw', asKeyPair.publicKey));

  const uaPublicKey = await crypto.subtle.importKey(
    'raw',
    clientPublicBytes,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    []
  );

  const ecdhSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: uaPublicKey },
      asKeyPair.privateKey,
      256
    )
  );

  const ecdhHkdfKey = await crypto.subtle.importKey('raw', ecdhSecret, 'HKDF', false, ['deriveBits']);
  const keyInfo = concatUint8Arrays(
    enc.encode('WebPush: info\0'),
    clientPublicBytes,
    asPublicBytes
  );
  const ikm = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt: authSecretBytes,
        info: keyInfo,
      },
      ecdhHkdfKey,
      256
    )
  );

  const prkHkdfKey = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const cek = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: enc.encode('Content-Encoding: aes128gcm\0'),
      },
      prkHkdfKey,
      128
    )
  );
  const nonce = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: 'HKDF',
        hash: 'SHA-256',
        salt,
        info: enc.encode('Content-Encoding: nonce\0'),
      },
      prkHkdfKey,
      96
    )
  );

  const plaintextBytes = enc.encode(plaintextJson);
  const paddedPlaintext = new Uint8Array(plaintextBytes.length + 1);
  paddedPlaintext.set(plaintextBytes, 0);
  paddedPlaintext[plaintextBytes.length] = 0x02; // RFC 8188 final record delimiter

  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: nonce, tagLength: 128 },
      aesKey,
      paddedPlaintext
    )
  );

  // RFC 8188 aes128gcm header: salt(16) || rs(4, 4096) || idlen(1, 65) || keyid(65)
  const header = new Uint8Array(16 + 4 + 1 + asPublicBytes.length);
  header.set(salt, 0);
  const view = new DataView(header.buffer);
  view.setUint32(16, 4096, false);
  header[20] = asPublicBytes.length;
  header.set(asPublicBytes, 21);

  return concatUint8Arrays(header, ciphertext);
}

async function sendSingleWebPush(
  sub: PushSubscriptionRow,
  payloadJson: string,
  bundle: VapidKeyBundle,
  options?: { topic?: string; ttl?: number }
): Promise<{ ok: boolean; status: number; expired: boolean; error?: string; host?: string }> {
  const endpointUrl = isSafePushEndpointUrl(sub.endpoint);
  if (!endpointUrl) {
    return { ok: false, status: 400, expired: true, error: 'Unsafe push endpoint URL', host: 'invalid' };
  }
  const host = endpointUrl.hostname.toLowerCase();

  try {
    const encryptedBody = await encryptWebPushPayload(payloadJson, sub.p256dh, sub.auth);
    const authorization = await buildVapidAuthHeader(endpointUrl.origin, bundle);

    const buildHeaders = (withTopic: boolean): Record<string, string> => {
      const h: Record<string, string> = {
        Authorization: authorization,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(options?.ttl ?? 3600),
        Urgency: 'high',
      };
      if (withTopic) {
        const rawTopic = (options?.topic || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
        if (rawTopic) {
          h.Topic = rawTopic;
        }
      }
      return h;
    };

    let res = await fetch(endpointUrl.toString(), {
      method: 'POST',
      headers: buildHeaders(Boolean(options?.topic)),
      body: encryptedBody,
    });

    if (res.status >= 200 && res.status < 300) {
      return { ok: true, status: res.status, expired: false, host };
    }

    let errText = await res.text().catch(() => '');

    // Apple APNs (web.push.apple.com) rejects certain Topic lengths (4k+1) with 400 BadWebPushTopic;
    // automatically retry once without the optional Topic header if rejected with 400.
    if (res.status === 400 && options?.topic) {
      res = await fetch(endpointUrl.toString(), {
        method: 'POST',
        headers: buildHeaders(false),
        body: encryptedBody,
      });
      if (res.status >= 200 && res.status < 300) {
        return { ok: true, status: res.status, expired: false, host };
      }
      errText = await res.text().catch(() => '');
    }

    const expired = res.status === 404 || res.status === 410;
    return {
      ok: false,
      status: res.status,
      expired,
      host,
      error: `Push ${res.status} (${host}): ${errText.slice(0, 140)}`,
    };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      expired: false,
      host,
      error: `${host}: ${err instanceof Error ? err.message : 'Push encrypt/fetch error'}`,
    };
  }
}

async function loadAllPushSubscriptions(
  supabase: ReturnType<typeof createClient>
): Promise<{ rows: PushSubscriptionRow[]; error?: string }> {
  const allRows: PushSubscriptionRow[] = [];
  for (let from = 0; from < 20000; from += 1000) {
    const { data, error } = await supabase
      .from('push_subscriptions')
      .select('endpoint, p256dh, auth, all_matches, favorite_team, match_ids, lang')
      .range(from, from + 999);
    if (error) {
      return { rows: [], error: error.message };
    }
    if (!data || data.length === 0) break;
    for (const r of data) {
      allRows.push(r as PushSubscriptionRow);
    }
    if (data.length < 1000) break;
  }
  return { rows: allRows };
}

async function sendNativeWebPushForMatchEvent(
  supabase: ReturnType<typeof createClient>,
  bundle: VapidKeyBundle,
  subscriptions: PushSubscriptionRow[],
  matchId: string,
  phase: PushMatchPhase,
  headingTr: string,
  contentTr: string,
  headingEn: string,
  contentEn: string,
  meta?: {
    iconUrl?: string | null;
    homeLogo?: string | null;
    awayLogo?: string | null;
    league?: string;
    scoreText?: string;
    homeTeam?: string;
    awayTeam?: string;
  }
): Promise<{
  ok: boolean;
  sentCount: number;
  matchedCount: number;
  error?: string;
  failedDetails?: Array<{ host: string; status: number; error: string }>;
}> {
  const homeNorm = normalizeFavTeamTag(meta?.homeTeam);
  const awayNorm = normalizeFavTeamTag(meta?.awayTeam);

  const matchedSubs = subscriptions.filter((sub) => {
    if (sub.all_matches) return true;
    const favNorm = normalizeFavTeamTag(sub.favorite_team);
    if (favNorm && (favNorm === homeNorm || favNorm === awayNorm)) return true;
    if (Array.isArray(sub.match_ids) && sub.match_ids.includes(matchId)) return true;
    return false;
  });

  if (matchedSubs.length === 0) {
    return { ok: true, sentCount: 0, matchedCount: 0 };
  }

  const style = PUSH_PHASE_STYLE[phase];
  const resolvedIcon =
    meta?.iconUrl && /^https?:\/\//i.test(meta.iconUrl) ? meta.iconUrl : BRAND_PUSH_ICON;
  const scoreSuffix =
    phase === 'goal' && meta?.scoreText
      ? `_${meta.scoreText.replace(/[^0-9a-zA-Z]+/g, '')}`
      : '';
  const phaseCodeMap: Record<PushMatchPhase, string> = {
    reminder: 'rem',
    kickoff: 'ko',
    goal: 'g',
    halftime: 'ht',
    secondhalf: '2h',
    extratime: 'et',
    extratimeht: 'eth',
    extratime2h: 'et2',
    penalties: 'pen',
    fulltime: 'ft',
    test: 'tst',
  };
  const compactMatchId = /^\d+$/.test(matchId)
    ? matchId
    : (() => {
        let h = 2166136261;
        for (let i = 0; i < matchId.length; i += 1) {
          h ^= matchId.charCodeAt(i);
          h = Math.imul(h, 16777619);
        }
        return (h >>> 0).toString(36);
      })();
  const tagSuffix = `${compactMatchId}_${phaseCodeMap[phase] || phase.slice(0, 3)}${scoreSuffix}`.slice(0, 32);

  const payloadTr = JSON.stringify({
    title: headingTr,
    body: contentTr,
    icon: resolvedIcon,
    badge: BRAND_PUSH_ICON,
    tag: `cega-m${tagSuffix}`,
    url: '/?sayfa=ligler',
    data: {
      matchId,
      statusPhase: phase,
      statusBadge: style.badgeTr,
      statusSymbol: style.symbol,
      league: meta?.league || '',
      scoreText: meta?.scoreText || '',
      homeTeam: meta?.homeTeam || '',
      awayTeam: meta?.awayTeam || '',
      homeLogo: meta?.homeLogo || '',
      awayLogo: meta?.awayLogo || '',
    },
  });

  const payloadEn = JSON.stringify({
    title: headingEn,
    body: contentEn,
    icon: resolvedIcon,
    badge: BRAND_PUSH_ICON,
    tag: `cega-m${tagSuffix}`,
    url: '/?sayfa=ligler',
    data: {
      matchId,
      statusPhase: phase,
      statusBadge: style.badgeEn,
      statusSymbol: style.symbol,
      league: meta?.league || '',
      scoreText: meta?.scoreText || '',
      homeTeam: meta?.homeTeam || '',
      awayTeam: meta?.awayTeam || '',
      homeLogo: meta?.homeLogo || '',
      awayLogo: meta?.awayLogo || '',
    },
  });

  let sentCount = 0;
  let lastError = '';
  const expiredEndpoints: string[] = [];
  const failedDetails: Array<{ host: string; status: number; error: string }> = [];

  // Do NOT send the optional HTTP `Topic` header here:
  // Apple APNs rejects 4k+1 Topic string lengths (e.g. m25425_ko, m25425_ht, m25425_ft = 9 chars)
  // with HTTP 400 BadWebPushTopic, and each phase is already distinct & deduplicated via payload.tag + DB logs.
  await runWithConcurrency(matchedSubs, 15, async (sub) => {
    const payload = sub.lang === 'en' ? payloadEn : payloadTr;
    const res = await sendSingleWebPush(sub, payload, bundle, { ttl: 3600 });
    if (res.ok) {
      sentCount += 1;
    } else {
      if (res.expired) {
        expiredEndpoints.push(sub.endpoint);
      }
      if (res.error) lastError = res.error;
      if (failedDetails.length < 5) {
        failedDetails.push({
          host: res.host || 'unknown',
          status: res.status,
          error: (res.error || 'failed').slice(0, 140),
        });
      }
    }
  });

  if (expiredEndpoints.length > 0) {
    await supabase.from('push_subscriptions').delete().in('endpoint', expiredEndpoints);
  }

  // If every single active (non-expired) subscriber failed with server/network error, return ok: false so caller knows
  const activeAttempted = matchedSubs.length - expiredEndpoints.length;
  if (activeAttempted > 0 && sentCount === 0 && lastError) {
    return {
      ok: false,
      sentCount: 0,
      matchedCount: matchedSubs.length,
      error: lastError,
      failedDetails,
    };
  }

  return {
    ok: true,
    sentCount,
    matchedCount: matchedSubs.length,
    error: lastError || undefined,
    failedDetails: failedDetails.length > 0 ? failedDetails : undefined,
  };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  const startedAt = Date.now();
  browserlessUsedThisRun = 0;
  detailDirectBlockedCount = 0;
  solverDiag = { calls: 0, ok: 0, errors: [] };
  solverQuotaExhaustedThisRun = false;
  scrapeDoExhaustedThisRun = false;
  scraperApiExhaustedThisRun = false;
  const dbErrors: string[] = [];

  try {
    const url = new URL(req.url);
    let bodyParams: Record<string, unknown> = {};
    if (req.method === 'POST') {
      try {
        const parsedBody = await req.clone().json();
        if (parsedBody && typeof parsedBody === 'object') {
          bodyParams = parsedBody as Record<string, unknown>;
        }
      } catch {
        // Ignore empty or non-JSON body
      }
    }
    const modeParam =
      url.searchParams.get('mode') ||
      (typeof bodyParams.mode === 'string' ? bodyParams.mode : '');
    const forceFull =
      url.searchParams.get('force') === 'true' ||
      bodyParams.force === true ||
      bodyParams.force === 'true';
    const liveOnlyMode = modeParam === 'live' && !forceFull;
    maxBrowserlessThisRun = forceFull ? 10 : liveOnlyMode ? 3 : 4;

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing.');
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // Public VAPID key bootstrap endpoint
    if (modeParam === 'vapid-key') {
      const bundle = await ensureVapidKeys(supabase);
      return new Response(
        JSON.stringify({ ok: true, vapidPublicKey: bundle.publicKey }),
        { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    // Authenticated worker auth check (GitHub Actions / Chrome Extension)
    let workerAuthDetail = 'missing_credentials';
    const isAuthorizedWorker = await (async () => {
      const rawAuth = (req.headers.get('authorization') || '').trim();
      const bearerToken = rawAuth.replace(/^Bearer\s+/i, '').trim();
      const apiKeyHeader = (req.headers.get('apikey') || '').trim();
      const workerSecret = (req.headers.get('x-worker-secret') || '').trim();
      const customSecret = Deno.env.get('KTFF_WORKER_SECRET')?.trim() || '';
      const trimmedServiceKey = serviceRoleKey.trim();

      if (
        (bearerToken && bearerToken === trimmedServiceKey) ||
        (apiKeyHeader && apiKeyHeader === trimmedServiceKey) ||
        (customSecret.length > 0 && workerSecret === customSecret)
      ) {
        return true;
      }

      // Check candidate key via Supabase Auth Admin API (supports rotated service_role JWT or sb_secret_ keys)
      const candidates = Array.from(
        new Set([bearerToken, apiKeyHeader, workerSecret].filter((k) => k.length > 10))
      );
      for (const candidate of candidates) {
        if (candidate.startsWith('sb_publishable_')) {
          workerAuthDetail = 'publishable_key_not_allowed';
          continue;
        }
        try {
          const authCheck = await fetch(`${supabaseUrl}/auth/v1/admin/users?per_page=1`, {
            headers: {
              apikey: candidate,
              Authorization: `Bearer ${candidate}`,
            },
          });
          if (authCheck.ok) {
            return true;
          }
          workerAuthDetail = `auth_admin_${authCheck.status}`;
        } catch {
          workerAuthDetail = 'auth_admin_network_error';
        }
      }
      return false;
    })();

    // Worker endpoint 1: list matches that currently need detail enrichment (0 credits!)
    if (modeParam === 'pending-details') {
      if (!isAuthorizedWorker) {
        return new Response(
          JSON.stringify({ ok: false, error: `Unauthorized worker (${workerAuthDetail})` }),
          { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      const nowCheckMs = Date.now();
      const sevenDaysAgoIso = new Date(nowCheckMs - 7 * 24 * 60 * 60 * 1000).toISOString();
      const sixHalfHoursAheadIso = new Date(nowCheckMs + 6.5 * 60 * 60 * 1000).toISOString();
      const { data: candidateRows, error: candErr } = await supabase
        .from('matches')
        .select(
          'id, league, league_slug, home_team, away_team, home_score, away_score, status, match_time, match_url, stadium, events, referees, lineups, updated_at'
        )
        .or(
          `and(match_time.gte.${sevenDaysAgoIso},match_time.lte.${sixHalfHoursAheadIso}),status.ilike.Canlı%,status.ilike.%Devre Arası%`
        )
        .order('match_time', { ascending: false })
        .limit(200);

      if (candErr) {
        return new Response(
          JSON.stringify({ ok: false, error: candErr.message }),
          { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      const pending: Array<{
        id: string;
        match_url: string;
        isLive: boolean;
        isStartingSoon: boolean;
        isLiveLeague: boolean;
        kickoffMs: number;
        homeScore: number;
        awayScore: number;
        goalEventsCount: number;
        needSummary: boolean;
        needEvents: boolean;
        needInfo: boolean;
        needLineups: boolean;
        priority: number;
      }> = [];

      let liveCount = 0;
      let startingSoonCount = 0;
      let urgentBacklogCount = 0;

      // Throttle 2h-6h pre-match referee checks to max 1x/hour per match (45m cooldown)
      const preMatchInfoCandidateIds: string[] = [];
      for (const row of candidateRows || []) {
        const matchUrl = typeof row.match_url === 'string' ? stripUrlHash(row.match_url) : '';
        if (!matchUrl) continue;
        const statusNorm = normalizeTr(String(row.status || ''));
        const isLive =
          statusNorm.startsWith('canli') || statusNorm.includes('devre arasi');
        const isPlayed =
          !isLive &&
          (statusNorm.includes('mac sonucu') || statusNorm === 'ms' || statusNorm === 'ft');
        const kickoffMs =
          typeof row.match_time === 'string' && !isCyprusMidnightIso(row.match_time)
            ? Date.parse(row.match_time)
            : Number.NaN;
        const isLiveLeague = isLiveTrackedLeague(
          String(row.league_slug || ''),
          String(row.league || '')
        );
        const referees = Array.isArray(row.referees) ? row.referees : [];
        if (
          !isLive &&
          !isPlayed &&
          isLiveLeague &&
          referees.length === 0 &&
          Number.isFinite(kickoffMs) &&
          kickoffMs - nowCheckMs > 2 * 60 * 60 * 1000 &&
          kickoffMs - nowCheckMs <= 6 * 60 * 60 * 1000
        ) {
          preMatchInfoCandidateIds.push(String(row.id));
        }
      }

      const recentRefCheckIds = new Set<string>();
      if (preMatchInfoCandidateIds.length > 0) {
        const refCheckSinceIso = new Date(nowCheckMs - 45 * 60 * 1000).toISOString();
        const { data: refCheckRows } = await supabase
          .from('match_notification_logs')
          .select('match_id')
          .in(
            'event_key',
            preMatchInfoCandidateIds.map((id) => `system:refcheck:${id}`)
          )
          .gte('sent_at', refCheckSinceIso);
        for (const rc of refCheckRows || []) {
          if (typeof rc.match_id === 'string' && rc.match_id) {
            recentRefCheckIds.add(rc.match_id);
          }
        }
      }

      for (const row of candidateRows || []) {
        const matchUrl = typeof row.match_url === 'string' ? stripUrlHash(row.match_url) : '';
        if (!matchUrl) continue;
        const statusStr = String(row.status || '');
        const statusNorm = normalizeTr(statusStr);
        const isLive =
          statusNorm.startsWith('canli') || statusNorm.includes('devre arasi');
        const isPlayed =
          !isLive &&
          (statusNorm.includes('mac sonucu') || statusNorm === 'ms' || statusNorm === 'ft');
        const kickoffMs =
          typeof row.match_time === 'string' && !isCyprusMidnightIso(row.match_time)
            ? Date.parse(row.match_time)
            : Number.NaN;
        const isLiveLeague = isLiveTrackedLeague(
          String(row.league_slug || ''),
          String(row.league || '')
        );
        const isStartingSoon =
          !isLive &&
          !isPlayed &&
          isLiveLeague &&
          Number.isFinite(kickoffMs) &&
          kickoffMs - nowCheckMs <= 25 * 60 * 1000 &&
          kickoffMs - nowCheckMs >= -150 * 60 * 1000;
        const isUpcomingSoon =
          !isLive &&
          !isPlayed &&
          Number.isFinite(kickoffMs) &&
          kickoffMs - nowCheckMs <= 2 * 60 * 60 * 1000 &&
          kickoffMs - nowCheckMs >= -30 * 60 * 1000;
        const isPreMatchRefereeWindow =
          !isLive &&
          !isPlayed &&
          isLiveLeague &&
          !isUpcomingSoon &&
          !isStartingSoon &&
          Number.isFinite(kickoffMs) &&
          kickoffMs - nowCheckMs > 2 * 60 * 60 * 1000 &&
          kickoffMs - nowCheckMs <= 6 * 60 * 60 * 1000;

        if (isLive) liveCount += 1;
        if (isStartingSoon) startingSoonCount += 1;
        if (!isLive && !isPlayed && !isUpcomingSoon && !isStartingSoon && !isPreMatchRefereeWindow) {
          continue;
        }

        const homeScore = Number(row.home_score ?? 0) || 0;
        const awayScore = Number(row.away_score ?? 0) || 0;
        const events = Array.isArray(row.events) ? (row.events as ParsedMatchEvent[]) : [];
        const referees = Array.isArray(row.referees) ? row.referees : [];
        if (isPreMatchRefereeWindow && (referees.length > 0 || recentRefCheckIds.has(String(row.id)))) {
          continue;
        }
        const stadium = typeof row.stadium === 'string' ? row.stadium : '';
        const goalEventsCount = countGoalEvents(events);
        const cardEventsCount = events.filter(
          (e) => e.type === 'yellow-card' || e.type === 'red-card' || e.type === 'yellow-red-card'
        ).length;
        const nonGoalEventsCount = events.filter((e) => e.type !== 'goal').length;
        const ageHours = Number.isFinite(kickoffMs)
          ? (nowCheckMs - kickoffMs) / 3_600_000
          : 999;
        const missingNonGoalEvents =
          ageHours >= 0.2 &&
          (isLiveLeague
            ? (ageHours <= 48 && nonGoalEventsCount === 0) ||
              (ageHours <= 12 && cardEventsCount === 0)
            : ageHours <= 24 && nonGoalEventsCount === 0);
        const needEvents = isPreMatchRefereeWindow
          ? false
          : (isLive && homeScore + awayScore > 0) ||
            (homeScore + awayScore > 0 && goalEventsCount < homeScore + awayScore) ||
            (isPlayed && events.length === 0) ||
            (isPlayed && missingNonGoalEvents);
        const needInfo = isPreMatchRefereeWindow
          ? referees.length === 0
          : referees.length === 0 || !stadium || /^belirtilmedi$/i.test(stadium.trim());
        const needLineups = isPreMatchRefereeWindow ? false : !hasCompleteLineups(row.lineups);
        const needSummary = isPreMatchRefereeWindow
          ? false
          : isLive || needEvents || needLineups || !stadium || /^belirtilmedi$/i.test(stadium.trim());

        if (!needEvents && !needInfo && !needLineups && !isLive && !isStartingSoon) continue;

        if (
          isPlayed &&
          ageHours >= 0 &&
          ((isLiveLeague &&
            ageHours <= 36 &&
            ((homeScore + awayScore > 0 && goalEventsCount < homeScore + awayScore) ||
              nonGoalEventsCount === 0)) ||
            (!isLiveLeague &&
              ageHours <= 18 &&
              homeScore + awayScore > 0 &&
              goalEventsCount < homeScore + awayScore))
        ) {
          urgentBacklogCount += 1;
        }

        // Prioritize live > startingSoon > recent (<48h) missing events > older missing events;
        // always rank Süper Lig / 1. Lig / Kıbrıs Kupası / KTFF Süper Kupa ahead of youth/BTM matches.
        const recentBoost = ageHours <= 48 ? 25 : 0;
        const basePriority = isLive ? 120 : isStartingSoon ? 105 : needEvents ? 80 : needLineups ? 55 : 35;
        const priority = basePriority + recentBoost + (isLiveLeague ? 40 : 0);
        pending.push({
          id: String(row.id),
          match_url: matchUrl,
          isLive,
          isStartingSoon,
          isLiveLeague,
          kickoffMs: Number.isFinite(kickoffMs) ? kickoffMs : 0,
          homeScore,
          awayScore,
          goalEventsCount,
          needSummary,
          needEvents,
          needInfo,
          needLineups,
          priority,
          missingNonGoalEvents,
        } as typeof pending[number]);
      }

      pending.sort((a, b) => {
        if (b.priority !== a.priority) return b.priority - a.priority;
        return b.kickoffMs - a.kickoffMs;
      });

      return new Response(
        JSON.stringify({
          ok: true,
          hasLiveMatches: liveCount > 0,
          hasStartingSoon: startingSoonCount > 0,
          liveCount,
          startingSoonCount,
          urgentBacklogCount,
          recommendedIntervalSec: liveCount > 0 || startingSoonCount > 0 ? 20 : 180,
          count: Math.min(80, pending.length),
          pending: pending.slice(0, 80),
        }),
        { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    // Worker endpoint 2: parse & ingest raw HTML fetched by the GitHub Actions browser worker
    if (modeParam === 'ingest-detail') {
      if (!isAuthorizedWorker) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Unauthorized worker' }),
          { status: 401, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      const matchId = typeof bodyParams.matchId === 'string' ? bodyParams.matchId.trim() : '';
      if (!matchId) {
        return new Response(
          JSON.stringify({ ok: false, error: 'matchId is required' }),
          { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      const { data: existingRow, error: rowErr } = await supabase
        .from('matches')
        .select('id, league, league_slug, status, home_score, away_score, stadium, events, referees, lineups, match_time')
        .eq('id', matchId)
        .maybeSingle();

      if (rowErr || !existingRow) {
        return new Response(
          JSON.stringify({ ok: false, error: rowErr?.message || 'Match not found' }),
          { status: rowErr ? 500 : 404, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      const summaryHtml = typeof bodyParams.summaryHtml === 'string' ? bodyParams.summaryHtml : '';
      const eventsHtml = typeof bodyParams.eventsHtml === 'string' ? bodyParams.eventsHtml : '';
      const infoHtml = typeof bodyParams.infoHtml === 'string' ? bodyParams.infoHtml : '';
      const lineupsHtml = typeof bodyParams.lineupsHtml === 'string' ? bodyParams.lineupsHtml : '';

      const parsedSummary = summaryHtml ? parseMatchDetailHtml(summaryHtml) : null;
      const parsedEvents = eventsHtml ? parseMatchDetailHtml(eventsHtml) : null;
      const parsedOfficials = infoHtml ? parseMatchOfficialsHtml(infoHtml) : null;
      const parsedLineups = lineupsHtml ? parseMatchLineupsHtml(lineupsHtml) : null;

      let nextEvents: ParsedMatchEvent[] = Array.isArray(existingRow.events)
        ? (existingRow.events as ParsedMatchEvent[])
        : [];
      const sumEvs = parsedSummary?.events || [];
      const tabEvs = parsedEvents?.events || [];
      // Combine summary + events tabs so neither tab drops cards/subs vs scoreSnapshots.
      const scoreRichness = (list: ParsedMatchEvent[]) =>
        list.length * 100 +
        list.filter((e) => e.type !== 'goal').length * 10 +
        (list.some((e) => Boolean(e.scoreSnapshot)) ? 5 : 0);
      const primaryTabEvents =
        scoreRichness(tabEvs) >= scoreRichness(sumEvs) ? tabEvs : sumEvs;
      const secondaryTabEvents = primaryTabEvents === tabEvs ? sumEvs : tabEvs;
      const candidateEvents = mergeParsedEventLists(primaryTabEvents, secondaryTabEvents);
      const existingRichness = scoreRichness(nextEvents);
      if (
        candidateEvents.length > 0 &&
        scoreRichness(candidateEvents) >= existingRichness
      ) {
        if (countGoalEvents(candidateEvents) < countGoalEvents(nextEvents)) {
          nextEvents = mergeParsedEventLists(candidateEvents, nextEvents.filter((e) => e.type === 'goal'));
        } else {
          nextEvents = candidateEvents;
        }
      }

      let nextLineups = (existingRow.lineups as ParsedLineups | null) || null;
      if (parsedLineups && hasAnyLineups(parsedLineups)) {
        if (!hasAnyLineups(nextLineups) || hasCompleteLineups(parsedLineups) || !hasCompleteLineups(nextLineups)) {
          nextLineups = parsedLineups;
        }
      }

      if (nextLineups) {
        const badgeEvents = deriveAllEventsFromLineups(nextLineups);
        if (badgeEvents.length > 0) {
          nextEvents = mergeParsedEventLists(nextEvents, badgeEvents);
        }
      }

      // Reconcile own-goal sides against scoreSnapshots and live scoreline so own goals
      // count for the benefiting team and carry the "Kendi Kalesine (KK)" label.
      reconcileOwnGoalEvents(
        nextEvents,
        Number(existingRow.home_score ?? 0) || 0,
        Number(existingRow.away_score ?? 0) || 0
      );

      let nextStadium = typeof existingRow.stadium === 'string' ? existingRow.stadium : 'Belirtilmedi';
      const parsedStadium = parsedSummary?.stadium || parsedEvents?.stadium || parsedOfficials?.stadium;
      if (parsedStadium && (!nextStadium || /^belirtilmedi$/i.test(nextStadium.trim()))) {
        nextStadium = parsedStadium;
      } else if (parsedOfficials?.stadium) {
        nextStadium = parsedOfficials.stadium;
      }

      let nextReferees = Array.isArray(existingRow.referees) ? existingRow.referees : [];
      if (parsedOfficials && parsedOfficials.referees.length > 0) {
        nextReferees = parsedOfficials.referees;
      }

      const updatePayload: Record<string, unknown> = {
        events: nextEvents,
        lineups: nextLineups,
        stadium: nextStadium,
        referees: nextReferees,
        updated_at: new Date().toISOString(),
      };

      const prevGoalEventsCount = countGoalEvents(
        Array.isArray(existingRow.events) ? (existingRow.events as ParsedMatchEvent[]) : []
      );
      const nextGoalEventsCount = countGoalEvents(nextEvents);
      const addedNewGoalEvents = nextGoalEventsCount > prevGoalEventsCount;

      const existingStatusNorm = normalizeTr(String(existingRow.status || ''));
      const isLiveRow =
        existingStatusNorm.startsWith('canli') || existingStatusNorm.includes('devre arasi');
      const isKnockoutRow = isCupOrKnockoutCompetition(
        String(existingRow.league_slug || ''),
        String(existingRow.league || '')
      );
      const parsedPenText = parsedSummary?.penaltyScoreText || parsedEvents?.penaltyScoreText || null;
      if (isKnockoutRow && existingStatusNorm.includes('mac sonucu') && parsedPenText) {
        updatePayload.status = `Maç Sonucu · Pen. ${parsedPenText}`;
      }

      const { error: updErr } = await supabase
        .from('matches')
        .update(updatePayload)
        .eq('id', matchId);

      if (updErr) {
        return new Response(
          JSON.stringify({ ok: false, error: updErr.message }),
          { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      const isPlayedRow =
        !isLiveRow &&
        (existingStatusNorm.includes('mac sonucu') ||
          existingStatusNorm === 'ms' ||
          existingStatusNorm === 'ft');
      if (infoHtml && !isLiveRow && !isPlayedRow) {
        if (nextReferees.length === 0) {
          await supabase.from('match_notification_logs').upsert({
            event_key: `system:refcheck:${matchId}`,
            match_id: matchId,
            event_type: 'referee_check',
            payload: { refereesCount: 0 },
            sent_at: new Date().toISOString(),
          });
        } else {
          await supabase
            .from('match_notification_logs')
            .delete()
            .eq('event_key', `system:refcheck:${matchId}`);
        }
      }

      return new Response(
        JSON.stringify({
          ok: true,
          matchId,
          eventsCount: nextEvents.length,
          goalEventsCount: nextGoalEventsCount,
          nonGoalEventsCount: nextEvents.filter((e) => e.type !== 'goal').length,
          addedNewGoalEvents,
          isLiveRow,
          refereesCount: nextReferees.length,
          hasLineups: hasAnyLineups(nextLineups),
          stadium: nextStadium,
        }),
        { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
      );
    }

    // Real delayed lock-screen Web Push test endpoint (only targets verified DB-subscribed endpoint)
    if (modeParam === 'push-test') {
      let bodyJson: { endpoint?: string; delaySeconds?: number; lang?: string } = {};
      try {
        bodyJson = (await req.json()) as { endpoint?: string; delaySeconds?: number; lang?: string };
      } catch {
        bodyJson = {};
      }
      const rawEndpoint = typeof bodyJson.endpoint === 'string' ? bodyJson.endpoint.trim() : '';
      const safeUrl = isSafePushEndpointUrl(rawEndpoint);
      if (!safeUrl) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Geçerli bir push endpoint gereklidir.' }),
          { status: 400, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      const { data: subRow, error: subErr } = await supabase
        .from('push_subscriptions')
        .select('endpoint, p256dh, auth, all_matches, favorite_team, match_ids, lang')
        .eq('endpoint', safeUrl.toString())
        .maybeSingle();

      if (subErr) {
        return new Response(
          JSON.stringify({ ok: false, error: `Push tablosu hatası: ${subErr.message}` }),
          { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      if (!subRow) {
        return new Response(
          JSON.stringify({ ok: false, error: 'Bu cihaz push aboneliğinde kayıtlı görünmüyor.' }),
          { status: 404, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      const delaySec = Math.max(0, Math.min(6, Number(bodyJson.delaySeconds ?? 5) || 0));
      if (delaySec > 0) {
        await new Promise((resolve) => setTimeout(resolve, delaySec * 1000));
      }

      const bundle = await ensureVapidKeys(supabase);
      const isEn = (bodyJson.lang || subRow.lang) === 'en';
      const testPayload = JSON.stringify({
        title: isEn
          ? '🎉 Lock Screen Test!'
          : '🎉 Kilit Ekranı Testi!',
        body: isEn
          ? 'Background Web Push works! Live goals, kickoff, HT and FT alerts will arrive even when locked.'
          : 'Arka plan Web Push çalışıyor! Telefon kilitliyken bile gol, başlangıç, İY ve MS bildirimleri gelecektir.',
        icon: BRAND_PUSH_ICON,
        badge: BRAND_PUSH_ICON,
        tag: `cega-test-${Date.now()}`,
        url: '/?sayfa=ligler',
        data: {
          matchId: 'test',
          statusPhase: 'test',
          statusBadge: 'TEST',
          statusSymbol: '🔔',
        },
      });

      const sendRes = await sendSingleWebPush(subRow as PushSubscriptionRow, testPayload, bundle, {
        ttl: 300,
      });

      if (sendRes.expired) {
        await supabase.from('push_subscriptions').delete().eq('endpoint', subRow.endpoint);
      }

      return new Response(
        JSON.stringify({
          ok: sendRes.ok,
          status: sendRes.status,
          expired: sendRes.expired,
          error: sendRes.error || null,
        }),
        {
          status: sendRes.ok ? 200 : 502,
          headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
        }
      );
    }

    // 1. Load existing matches for transition detection, cached details & synced weeks
    //    In ?mode=live (every 20s), fetch ONLY active-window / recent rows instead of all ~2,000 season rows
    //    to avoid unnecessary Supabase DB egress.
    const prevRows: Record<string, unknown>[] = [];
    let selectCols =
      'id, league, league_slug, home_team, away_team, home_score, away_score, status, minute, is_half_time, half_time_score, match_time, match_url, stadium, events, referees, lineups, manual_override, updated_at';
    const nowCheckMs = Date.now();
    const livePrevWindowStartIso = new Date(nowCheckMs - 36 * 60 * 60 * 1000).toISOString();
    const livePrevWindowEndIso = new Date(nowCheckMs + 24 * 60 * 60 * 1000).toISOString();
    const livePrevUpdatedSinceIso = new Date(nowCheckMs - 12 * 60 * 60 * 1000).toISOString();
    const livePrevFilter = `updated_at.gte.${livePrevUpdatedSinceIso},and(match_time.gte.${livePrevWindowStartIso},match_time.lte.${livePrevWindowEndIso}),status.ilike.Canlı%,status.ilike.%Devre Arası%`;

    for (let from = 0; from < 10000; from += 1000) {
      let query = supabase
        .from('matches')
        .select(selectCols)
        .order('id', { ascending: true })
        .range(from, from + 999);
      if (liveOnlyMode) {
        query = query.or(livePrevFilter);
      }
      let { data: chunk, error: prevErr } = await query;
      if (prevErr && /manual_override/i.test(prevErr.message || '')) {
        selectCols =
          'id, league, league_slug, home_team, away_team, home_score, away_score, status, minute, is_half_time, half_time_score, match_time, match_url, stadium, events, referees, lineups, updated_at';
        let retryQuery = supabase
          .from('matches')
          .select(selectCols)
          .order('id', { ascending: true })
          .range(from, from + 999);
        if (liveOnlyMode) {
          retryQuery = retryQuery.or(livePrevFilter);
        }
        const retry = await retryQuery;
        chunk = retry.data;
        prevErr = retry.error;
      }
      if (prevErr) {
        dbErrors.push(`select matches: ${prevErr.message}`);
        break;
      }
      if (!chunk || chunk.length === 0) break;
      for (const row of chunk) {
        prevRows.push(row as Record<string, unknown>);
      }
      if (chunk.length < 1000) break;
    }

    const prevById = new Map<string, Record<string, unknown>>();
    const storedWeeksByLeague = new Map<string, Set<number>>();
    const incompleteLeagueWeeks = new Set<string>();
    const activeWindowLeagueSlugs = new Set<string>();
    let latestUpdatedAtMs = 0;

    for (const row of prevRows) {
      prevById.set(String(row.id), row);
      const slug = typeof row.league_slug === 'string' ? row.league_slug : '';
      const rawUrl = typeof row.match_url === 'string' ? row.match_url : '';
      const wkMatch = rawUrl.match(/#(?:hafta|tur)=(\d+)/i);
      if (slug && wkMatch) {
        const wk = Number.parseInt(wkMatch[1], 10);
        if (!storedWeeksByLeague.has(slug)) storedWeeksByLeague.set(slug, new Set<number>());
        storedWeeksByLeague.get(slug)!.add(wk);
        const st = normalizeTr(String(row.status || ''));
        if (
          !st.includes('mac sonucu') &&
          !st.includes('uzatma sonucu') &&
          !st.includes('penaltilarla') &&
          st !== 'ms' &&
          st !== 'ft'
        ) {
          incompleteLeagueWeeks.add(`${slug}:${wk}`);
        }
      }

      const updMs = typeof row.updated_at === 'string' ? Date.parse(row.updated_at) : Number.NaN;
      if (Number.isFinite(updMs) && updMs > latestUpdatedAtMs) {
        latestUpdatedAtMs = updMs;
      }

      if (liveOnlyMode && slug && isLiveTrackedLeague(slug)) {
        const prevPhase = derivePrevPhase(row);
        if (prevPhase.wasLive || prevPhase.wasHT) {
          activeWindowLeagueSlugs.add(slug);
        } else if (
          typeof row.match_time === 'string' &&
          row.match_time.trim() &&
          !isCyprusMidnightIso(row.match_time)
        ) {
          const kickoffMs = Date.parse(row.match_time);
          if (Number.isFinite(kickoffMs)) {
            const diffMin = (nowCheckMs - kickoffMs) / 60_000;
            if (diffMin >= -35 && diffMin <= 190) {
              activeWindowLeagueSlugs.add(slug);
            }
          }
        }
      }
    }

    const nowIso = new Date().toISOString();
    let discoveredLeagues: LeagueSeed[] = [];
    let liveMatchMap = new Map<string, LiveMatchSnapshot>();
    let fetchModeLabel: 'direct' | 'browserless' | 'failed' = 'direct';

    if (liveOnlyMode) {
      const hasFreshIdleCache =
        activeWindowLeagueSlugs.size === 0 &&
        latestUpdatedAtMs > 0 &&
        nowCheckMs - latestUpdatedAtMs < 75_000;

      if (hasFreshIdleCache) {
        return new Response(
          JSON.stringify({
            ok: true,
            mode: 'live-idle-skip',
            skipped: true,
            elapsedMs: Date.now() - startedAt,
          }),
          { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }

      const liveRes = await fetchHtml(`${KTFF_BASE}/canli-maclar`, false);
      fetchModeLabel = liveRes.via;
      liveMatchMap = parseLiveMatchesFromHtml(liveRes.html);

      for (const liveId of liveMatchMap.keys()) {
        const existing = prevById.get(liveId);
        if (
          existing &&
          typeof existing.league_slug === 'string' &&
          existing.league_slug &&
          isLiveTrackedLeague(existing.league_slug)
        ) {
          activeWindowLeagueSlugs.add(existing.league_slug);
        }
      }

      const { data: cachedLeagues } = await supabase
        .from('leagues')
        .select('slug, name, short_name, category, ktff_id, ktff_url, fixtures_url, standings_url, top_scorers_url, display_order')
        .eq('is_active', true)
        .order('display_order', { ascending: true });

      const leaguePool: LeagueSeed[] =
        Array.isArray(cachedLeagues) && cachedLeagues.length > 0
          ? cachedLeagues.map((lg) => ({
              slug: String(lg.slug),
              name: String(lg.name),
              short_name: String(lg.short_name || lg.name),
              category: lg.category === 'cup' ? 'cup' : 'league',
              ktff_id: lg.ktff_id ? String(lg.ktff_id) : undefined,
              ktff_url: String(lg.ktff_url || `${KTFF_BASE}/ligler/${lg.slug}/fikstur`),
              fixtures_url: String(lg.fixtures_url || `${KTFF_BASE}/ligler/${lg.slug}/fikstur`),
              standings_url: String(lg.standings_url || `${KTFF_BASE}/ligler/${lg.slug}/puan-durumu`),
              top_scorers_url: String(lg.top_scorers_url || `${KTFF_BASE}/ligler/${lg.slug}/gol-kralligi`),
              display_order: Number(lg.display_order || 100),
            }))
          : FALLBACK_LEAGUES;

      // Strictly filter live polling to the 4 live competitions: AKSA Süper Lig, AKSA 1. Lig, Kıbrıs Kupası, KTFF Süper Kupa
      const liveEligiblePool = leaguePool.filter((lg) => isLiveTrackedLeague(lg.slug, lg.name));
      const hasUnmappedLiveId =
        liveMatchMap.size > 0 && Array.from(liveMatchMap.keys()).some((id) => !prevById.has(id));

      discoveredLeagues = hasUnmappedLiveId
        ? liveEligiblePool
        : liveEligiblePool.filter((lg) => activeWindowLeagueSlugs.has(lg.slug));

      if (discoveredLeagues.length === 0) {
        return new Response(
          JSON.stringify({
            ok: true,
            mode: 'live-idle-checked',
            skipped: true,
            liveNowCount: 0,
            elapsedMs: Date.now() - startedAt,
          }),
          { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
        );
      }
    } else {
      // 2. Full sync: Fetch /sezon-ligleri, /kupalar, and /canli-maclar in parallel
      const [sezonRes, kupalarRes, liveRes] = await Promise.all([
        fetchHtml(`${KTFF_BASE}/sezon-ligleri`, true),
        fetchHtml(`${KTFF_BASE}/kupalar`, false),
        fetchHtml(`${KTFF_BASE}/canli-maclar`, true),
      ]);

      fetchModeLabel = sezonRes.via;
      discoveredLeagues = discoverLeaguesAndCups(sezonRes.html, kupalarRes.html);
      liveMatchMap = parseLiveMatchesFromHtml(liveRes.html);

      // Upsert discovered leagues (deduped by slug)
      if (discoveredLeagues.length > 0) {
        const leaguePayload = discoveredLeagues.map((lg) => ({
          slug: lg.slug,
          name: lg.name,
          short_name: lg.short_name,
          category: lg.category,
          ktff_id: lg.ktff_id || null,
          ktff_url: lg.ktff_url,
          standings_url: lg.standings_url,
          top_scorers_url: lg.top_scorers_url,
          fixtures_url: lg.fixtures_url,
          display_order: lg.display_order,
          is_active: true,
          updated_at: nowIso,
        }));
        const { error: lgErr } = await supabase
          .from('leagues')
          .upsert(leaguePayload, { onConflict: 'slug' });
        if (lgErr) dbErrors.push(`upsert leagues: ${lgErr.message}`);
      }
    }

    // Full sync runs every 15-30 min (ktff-full-sync-20m): always refresh Standings & Top Scorers on full runs
    const minuteNow = new Date().getUTCMinutes();
    const shouldSyncTables = !liveOnlyMode;

    const matchesById = new Map<string, ScrapedMatch>();
    const standingsById = new Map<string, ScrapedStanding>();
    const topScorersById = new Map<string, ScrapedTopScorer>();

    // 3. Scrape active week + next upcoming week + all previous played weeks across selected leagues
    const extraRoundTasks: Array<{ league: LeagueSeed; round: FixtureRoundLink }> = [];

    await runWithConcurrency(discoveredLeagues, 6, async (league) => {
      const tasks: Promise<void>[] = [];

      // Default active week fixtures & discover all season rounds (?hafta=N / ?tur=ID)
      tasks.push(
        fetchHtml(league.fixtures_url, false).then((fixRes) => {
          if (!fixRes.html) return;
          const { rounds, activeIndex } = extractFixtureRounds(fixRes.html);
          const activeWeek = activeIndex >= 0 ? rounds[activeIndex]?.weekNumber : undefined;
          const parsed = parseFixturesFromHtml(
            fixRes.html,
            league,
            liveMatchMap,
            nowIso,
            activeWeek
          );
          for (const m of parsed) {
            matchesById.set(m.id, m);
          }

          if (!liveOnlyMode && rounds.length > 1) {
            const effActiveIdx = activeIndex >= 0 ? activeIndex : rounds.length - 1;
            const storedWeeks = storedWeeksByLeague.get(league.slug);

            // A) ALWAYS fetch next upcoming week (e.g. hafta=12) so AKSA Süper Lig / 1. Lig / A2 / BTM upcoming fixtures show on home screen
            if (effActiveIdx + 1 < rounds.length) {
              extraRoundTasks.push({ league, round: rounds[effActiveIdx + 1] });
            }

            // B) Fetch all previous played weeks (0 .. effActiveIdx - 1) if missing, incomplete, hourly sweep, or immediate previous week
            for (let idx = 0; idx < effActiveIdx; idx++) {
              const r = rounds[idx];
              const isImmediatePrev = idx === effActiveIdx - 1;
              const isMissingInDb = !storedWeeks || !storedWeeks.has(r.weekNumber);
              const isIncomplete = incompleteLeagueWeeks.has(`${league.slug}:${r.weekNumber}`);
              const isHourlySweep = minuteNow < 20;
              if (forceFull || isImmediatePrev || isMissingInDb || isIncomplete || isHourlySweep) {
                extraRoundTasks.push({ league, round: r });
              }
            }
          }
        })
      );

      // Official Standings
      if (shouldSyncTables) {
        tasks.push(
          fetchHtml(league.standings_url, false).then((stRes) => {
            if (!stRes.html) return;
            const stRows = parseStandingsFromHtml(stRes.html, league, nowIso);
            for (const row of stRows) {
              standingsById.set(row.id, row);
            }
          })
        );

        // Official Top Scorers
        tasks.push(
          fetchHtml(league.top_scorers_url, false).then((tsRes) => {
            if (!tsRes.html) return;
            const tsRows = parseTopScorersFromHtml(tsRes.html, league, nowIso);
            for (const row of tsRows) {
              topScorersById.set(row.id, row);
            }
          })
        );
      }

      await Promise.all(tasks);
    });

    // Fetch next upcoming week + missing previous played weeks in fast parallel batches
    if (extraRoundTasks.length > 0) {
      await runWithConcurrency(extraRoundTasks, 10, async ({ league, round }) => {
        const res = await fetchHtml(round.url, false);
        if (!res.html) return;
        const parsed = parseFixturesFromHtml(
          res.html,
          league,
          liveMatchMap,
          nowIso,
          round.weekNumber
        );
        for (const m of parsed) {
          if (!matchesById.has(m.id)) {
            matchesById.set(m.id, m);
          }
        }
      });
    }

    const allScrapedMatches = Array.from(matchesById.values());

    // Preserve cached events/referees/stadium/lineups & exact kickoff time from DB before enriching
    for (const match of allScrapedMatches) {
      const prev = prevById.get(match.id);
      if (prev) {
        // Never overwrite a real kickoff time (e.g. 19:00) with unscheduled 00:00 while match is live ("26'") or unannounced
        if (
          !match._hasExplicitTime &&
          typeof prev.match_time === 'string' &&
          prev.match_time.trim() &&
          !isCyprusMidnightIso(prev.match_time)
        ) {
          match.match_time = prev.match_time;
        }
        if (Array.isArray(prev.events) && prev.events.length > 0) {
          match.events = prev.events as ParsedMatchEvent[];
        }
        if (Array.isArray(prev.referees) && prev.referees.length > 0) {
          match.referees = prev.referees as MatchOfficial[];
        }
        if (typeof prev.stadium === 'string' && prev.stadium.trim()) {
          match.stadium = prev.stadium;
        }
        if (!match.half_time_score && typeof prev.half_time_score === 'string') {
          match.half_time_score = prev.half_time_score;
        }
        if (hasAnyLineups(prev.lineups)) {
          match.lineups = prev.lineups as ParsedLineups;
        }
      }
    }

    // 4. Enrich ALL active-window matches (live, previously live/HT, or within kickoff..+3h window),
    //    score/state transitions, upcoming matches kicking off within 2h, and played matches
    //    missing goals (events < score), complete 11v11 lineups, referees, or stadium.
    const nowMs = Date.now();
    const getElapsedMin = (m: ScrapedMatch): number => {
      if (!m.match_time || isCyprusMidnightIso(m.match_time)) return Number.NaN;
      const kickoffMs = Date.parse(m.match_time);
      return Number.isFinite(kickoffMs) ? (nowMs - kickoffMs) / 60_000 : Number.NaN;
    };

    const isPlaceholderStadium = (s: string | null) =>
      !s || /^belirtilmedi$/i.test(s.trim());

    const activeWindowTargets = allScrapedMatches.filter((m) => {
      if (!m.match_url) return false;
      const prev = prevById.get(m.id);
      const prevPhase = prev ? derivePrevPhase(prev) : null;
      const elapsedMin = getElapsedMin(m);
      if (m._isLive) return true;
      if (prevPhase?.wasLive || prevPhase?.wasHT) return true;
      if (
        Number.isFinite(elapsedMin) &&
        elapsedMin >= -15 &&
        elapsedMin <= 190 &&
        (!prevPhase?.wasPlayed || hasMissingGoalEvents(m) || !hasCompleteLineups(m.lineups))
      ) {
        return true;
      }
      return false;
    });

    const changedTargets = allScrapedMatches.filter((m) => {
      if (!m.match_url) return false;
      const prev = prevById.get(m.id);
      if (!prev) return false;
      const prevHome = prev.home_score !== null && prev.home_score !== undefined ? Number(prev.home_score) : 0;
      const prevAway = prev.away_score !== null && prev.away_score !== undefined ? Number(prev.away_score) : 0;
      const prevPhase = derivePrevPhase(prev);
      return (
        m.home_score !== prevHome ||
        m.away_score !== prevAway ||
        (!prevPhase.wasPlayed && m._isPlayed) ||
        needsCupOrShootoutRefresh(m, prev)
      );
    });

    const upcomingSoonTargets = allScrapedMatches.filter((m) => {
      if (
        !m.match_url ||
        m._isLive ||
        m._isPlayed ||
        hasCompleteLineups(m.lineups) ||
        !m.match_time ||
        isCyprusMidnightIso(m.match_time)
      ) {
        return false;
      }
      const kickoffMs = Date.parse(m.match_time);
      return (
        Number.isFinite(kickoffMs) &&
        kickoffMs - nowMs <= 2 * 60 * 60 * 1000 &&
        kickoffMs - nowMs >= -30 * 60 * 1000
      );
    });

    const TWO_DAYS_MS = 48 * 60 * 60 * 1000;

    const playedNeedingDetail = allScrapedMatches
      .filter((m) => {
        if (!m.match_url || !m._isPlayed) return false;
        const prev = prevById.get(m.id);
        return (
          hasMissingGoalEvents(m) ||
          needsCupOrShootoutRefresh(m, prev) ||
          !hasCompleteLineups(m.lineups) ||
          m.events.length === 0 ||
          m.referees.length === 0 ||
          isPlaceholderStadium(m.stadium)
        );
      })
      .sort((a, b) => {
        // Prioritize cup shootout refreshes & recent missing goal scorers first, then newest matches
        // (ignores >10 day old 3-0 walkover/forfeit rows without timeline goals)
        const tenDaysMs = 10 * 24 * 60 * 60 * 1000;
        const ta = a.match_time ? Date.parse(a.match_time) || 0 : 0;
        const tb = b.match_time ? Date.parse(b.match_time) || 0 : 0;
        const aMissingGoals =
          ((ta > 0 && nowMs - ta <= tenDaysMs && hasMissingGoalEvents(a)) ||
            needsCupOrShootoutRefresh(a, prevById.get(a.id)))
            ? 1
            : 0;
        const bMissingGoals =
          ((tb > 0 && nowMs - tb <= tenDaysMs && hasMissingGoalEvents(b)) ||
            needsCupOrShootoutRefresh(b, prevById.get(b.id)))
            ? 1
            : 0;
        if (aMissingGoals !== bMissingGoals) return bMissingGoals - aMissingGoals;
        return tb - ta;
      });

    // Recently played matches (<48h): KTFF officials often enter yellow/red cards,
    // substitutions, and late substitutes minutes or hours after final whistle.
    // Rotate through all <48h matches oldest-updated first so none ever stay incomplete.
    const recentPlayedAuditTargets = allScrapedMatches
      .filter((m) => {
        if (!m.match_url || !m._isPlayed || !m.match_time || isCyprusMidnightIso(m.match_time)) {
          return false;
        }
        const kickoffMs = Date.parse(m.match_time);
        return (
          Number.isFinite(kickoffMs) &&
          nowMs >= kickoffMs &&
          nowMs - kickoffMs <= TWO_DAYS_MS
        );
      })
      .sort((a, b) => {
        const prevA = prevById.get(a.id);
        const prevB = prevById.get(b.id);
        const updA = typeof prevA?.updated_at === 'string' ? Date.parse(prevA.updated_at) || 0 : 0;
        const updB = typeof prevB?.updated_at === 'string' ? Date.parse(prevB.updated_at) || 0 : 0;
        return updA - updB;
      })
      .slice(0, 15);

    const detailTargetsMap = new Map<string, ScrapedMatch>();
    const recentAuditIds = new Set(recentPlayedAuditTargets.map((m) => m.id));
    // Always enrich ALL active-window matches without truncation
    for (const item of activeWindowTargets) {
      if (!detailTargetsMap.has(item.id)) {
        detailTargetsMap.set(item.id, item);
      }
    }
    const detailBuckets = liveOnlyMode
      ? [changedTargets]
      : [
          changedTargets,
          upcomingSoonTargets,
          playedNeedingDetail,
          recentPlayedAuditTargets,
        ];
    const detailCap = forceFull ? 90 : 40;
    for (const bucket of detailBuckets) {
      for (const item of bucket) {
        if (!detailTargetsMap.has(item.id)) {
          detailTargetsMap.set(item.id, item);
        }
        if (detailTargetsMap.size >= detailCap) break;
      }
      if (detailTargetsMap.size >= detailCap) break;
    }
    const detailTargets = Array.from(detailTargetsMap.values());

    const hasSolverConfigured = Boolean(
      Deno.env.get('BROWSERLESS_API_KEY')?.trim() ||
        Deno.env.get('SCRAPEDO_API_KEY')?.trim() ||
        Deno.env.get('SCRAPERAPI_API_KEY')?.trim()
    );
    const changedTargetIds = new Set(changedTargets.map((m) => m.id));
    const FIVE_DAYS_MS = 5 * 24 * 60 * 60 * 1000;
    const THIRTY_SIX_HOURS_MS = 36 * 60 * 60 * 1000;
    const isHourlyFullRetryWindow = new Date(nowMs).getUTCMinutes() < 12;

    await runWithConcurrency(detailTargets, hasSolverConfigured ? 2 : 6, async (match) => {
      if (!match.match_url) return;
      const prev = prevById.get(match.id);
      const prevPhase = prev ? derivePrevPhase(prev) : null;
      const cleanMatchUrl = stripUrlHash(match.match_url);
      const isRecentAudit = recentAuditIds.has(match.id);
      const isChanged = changedTargetIds.has(match.id);
      const isLiveLeague = isLiveTrackedLeague(match.league_slug, match.league);
      const leagueNormKey = normalizeTr(`${match.league_slug || ''} ${match.league || ''}`);
      const isYouthWalkoverProneLeague = /\b(a2|u1[0-9]|u2[0-1])\b/i.test(leagueNormKey);
      const kickoffMs =
        match.match_time && !isCyprusMidnightIso(match.match_time)
          ? Date.parse(match.match_time)
          : Number.NaN;
      const isRecentMatch =
        Number.isFinite(kickoffMs) &&
        nowMs - kickoffMs <= FIVE_DAYS_MS &&
        kickoffMs - nowMs <= 2 * 60 * 60 * 1000;
      const isWithin36h =
        Number.isFinite(kickoffMs) &&
        nowMs - kickoffMs <= THIRTY_SIX_HOURS_MS &&
        kickoffMs - nowMs <= 2 * 60 * 60 * 1000;
      const missingGoalsOrLineups =
        hasMissingGoalEvents(match) ||
        !hasCompleteLineups(match.lineups) ||
        (match.events.length === 0 && match.home_score + match.away_score > 0);
      const isMissingCriticalDetail =
        match._isLive ||
        missingGoalsOrLineups ||
        (match._isPlayed && (match.referees.length === 0 || isPlaceholderStadium(match.stadium)));

      // Ultra credit-saver solver gate:
      // - When GitHub Actions or Chrome Extension has ALREADY ingested goals & lineups, spend 0 external solver credits!
      // - Run hourly backfill once per hour (:00 tick) for any non-youth league (Süper Lig, 1. Lig, Kupa, BTM, Kadınlar)
      //   within 36h that is still missing official goal scorers, plus lineups for live-tracked leagues.
      const isChangedStillMissingDetail =
        hasMissingGoalEvents(match) ||
        needsCupOrShootoutRefresh(match, prev) ||
        (!hasAnyLineups(match.lineups) && !match._isPlayed);
      const nowMinute = new Date(nowMs).getUTCMinutes();
      const nowSecond = new Date(nowMs).getUTCSeconds();
      const isLineupCheckSlot = nowMinute % 10 === 0 && nowSecond < 25;
      const isKickoffLineupWindow =
        isLiveLeague &&
        !hasAnyLineups(match.lineups) &&
        ((match._isLive && !prevPhase?.wasLive) ||
          (isLineupCheckSlot &&
            Number.isFinite(kickoffMs) &&
            kickoffMs - nowMs <= 20 * 60 * 1000 &&
            nowMs - kickoffMs <= 15 * 60 * 1000));
      const allowSolverForMatch = forceFull
        ? isMissingCriticalDetail && isRecentMatch
        : isChanged
          ? isChangedStillMissingDetail
          : isKickoffLineupWindow ||
            (!liveOnlyMode &&
              isWithin36h &&
              isHourlyFullRetryWindow &&
              ((hasMissingGoalEvents(match) && !isYouthWalkoverProneLeague) ||
                (isLiveLeague && !hasAnyLineups(match.lineups))));

      // KTFF live & finished match timelines (MAÇ DEVAM EDİYOR / MAÇ SONUCU) live on /maclar/<id>
      const preferEventsTabFirst = false;
      const primaryUrl = cleanMatchUrl;
      const detailRes = await fetchHtml(primaryUrl, allowSolverForMatch, forceFull);
      if (detailRes.blocked) {
        detailDirectBlockedCount += 1;
      }

      const skipSubTabsDueToBlock = detailRes.via === 'failed' && Boolean(detailRes.blocked);
      const parsedFromPrimary = detailRes.html ? parseMatchDetailHtml(detailRes.html) : null;
      const shouldCheckAltEventsTab =
        !skipSubTabsDueToBlock &&
        !preferEventsTabFirst &&
        (!parsedFromPrimary || parsedFromPrimary.events.length === 0) &&
        (match._isLive || match.home_score + match.away_score > 0);
      const needOfficials =
        !skipSubTabsDueToBlock &&
        (match.referees.length === 0 ||
          isPlaceholderStadium(match.stadium) ||
          (!liveOnlyMode && isRecentAudit && forceFull));
      const needLineups =
        !skipSubTabsDueToBlock &&
        (!hasCompleteLineups(match.lineups) || (!liveOnlyMode && isRecentAudit && forceFull));

      const [eventsTabRes, infoRes, lineupsRes] = await Promise.all([
        shouldCheckAltEventsTab
          ? fetchHtml(`${cleanMatchUrl}?tab=events`, allowSolverForMatch, forceFull)
          : Promise.resolve({ html: '', via: 'direct' as const, blocked: false }),
        needOfficials
          ? fetchHtml(
              `${cleanMatchUrl}?tab=information`,
              allowSolverForMatch &&
                (forceFull || !liveOnlyMode) &&
                (match.referees.length === 0 || isPlaceholderStadium(match.stadium)),
              forceFull
            )
          : Promise.resolve({ html: '', via: 'direct' as const, blocked: false }),
        needLineups
          ? fetchHtml(
              `${cleanMatchUrl}?tab=lineups`,
              allowSolverForMatch &&
                (forceFull || (!hasAnyLineups(match.lineups) && (!match._isLive || !prevPhase?.wasLive))),
              forceFull
            )
          : Promise.resolve({ html: '', via: 'direct' as const, blocked: false }),
      ]);

      const parsedEventsTab = eventsTabRes.html ? parseMatchDetailHtml(eventsTabRes.html) : null;
      const effectiveDetailHtml = detailRes.html || eventsTabRes.html;
      if (effectiveDetailHtml) {
        const parsed =
          parsedFromPrimary &&
          (parsedFromPrimary.events.length > 0 || !parsedEventsTab || parsedEventsTab.events.length === 0)
            ? parsedFromPrimary
            : parsedEventsTab || parseMatchDetailHtml(effectiveDetailHtml);
        if (parsedEventsTab && parsedEventsTab.events.length > parsed.events.length) {
          parsed.events = parsedEventsTab.events;
        }
        if (parsed.events.length > 0) {
          match.events = parsed.events;
        }
        if (parsed.stadium) match.stadium = parsed.stadium;
        // SportsEvent JSON-LD startDate is authoritative when non-midnight (prevents 00:00 fallback drift)
        if (
          parsed.startDate &&
          (!match._hasExplicitTime || !match.match_time || isCyprusMidnightIso(match.match_time)) &&
          (!isCyprusMidnightIso(parsed.startDate) || !match.match_time)
        ) {
          match.match_time = parsed.startDate;
        }
        if (parsed.homeScore !== null && parsed.awayScore !== null) {
          match.home_score = parsed.homeScore;
          match.away_score = parsed.awayScore;
        }

        const elapsedMin = getElapsedMin(match);
        const isKnockout = isCupOrKnockoutCompetition(match.league_slug, match.league);
        const hsNorm = parsed.heroStatus ? normalizeTr(parsed.heroStatus) : '';
        const minM = parsed.heroStatus
          ? parsed.heroStatus.match(/(\d{1,3}(?:\+\d{1,2})?)\s*['’]/)
          : null;
        const parsedClockBase = minM ? Number.parseInt(minM[1].split('+')[0], 10) : null;
        const hasExtraTime =
          isKnockout &&
          (Boolean(parsed.extraTimeScore) ||
            hsNorm.includes('uzatma') ||
            hsNorm.includes('uzt') ||
            (parsedClockBase !== null &&
              parsedClockBase >= 91 &&
              parsedClockBase <= 125 &&
              !String(minM?.[1] || '').includes('+')) ||
            match.events.some((e) => isStrictExtraTimeClockMinute(e.minute)));
        const hasShootoutRows =
          isKnockout && match.events.some((e) => isShootoutParsedEvent(e));
        const isHeroHalfTime =
          hsNorm.includes('devre arasi') ||
          hsNorm === 'devre' ||
          hsNorm === 'iy' ||
          hsNorm === 'i.y.' ||
          hsNorm === 'ht' ||
          hsNorm === 'da';
        const isExtraTimeBreak =
          isKnockout &&
          isHeroHalfTime &&
          (hsNorm.includes('uzatma') ||
            Boolean(prevPhase?.wasET) ||
            hasExtraTime ||
            (Number.isFinite(elapsedMin) && elapsedMin >= 112));
        const isPenaltyShootoutCompleted =
          isKnockout &&
          (hsNorm.includes('penaltilarla') ||
            Boolean(parsed.penaltyScoreText) ||
            (hasShootoutRows && parsed.hasTimelineFullTime && hsNorm.includes('sonucu')));
        const isPenaltyShootoutLive =
          isKnockout &&
          !isPenaltyShootoutCompleted &&
          !hsNorm.includes('sonucu') &&
          (hsNorm.includes('penalti') || hsNorm.includes('seri penalti'));
        const isHeroFullTime =
          hsNorm.includes('mac sonucu') ||
          hsNorm.includes('uzatma sonucu') ||
          isPenaltyShootoutCompleted ||
          hsNorm === 'ms' ||
          hsNorm === 'ft' ||
          hsNorm === 'bitti' ||
          hsNorm === 'tamamlandi';
        const isHeroLiveText =
          Boolean(minM) ||
          hsNorm.includes('canli') ||
          hsNorm.includes('oynaniyor') ||
          hsNorm.includes('birinci yari') ||
          hsNorm.includes('ikinci yari') ||
          hsNorm.includes('1. yari') ||
          hsNorm.includes('2. yari') ||
          hsNorm.includes('1. devre') ||
          hsNorm.includes('2. devre') ||
          (isKnockout && hsNorm.includes('uzatma') && !hsNorm.includes('sonucu')) ||
          isPenaltyShootoutLive;

        const liveAllowed = isLiveTrackedLeague(match.league_slug, match.league);
        if (isHeroHalfTime) {
          if (liveAllowed) {
            if (isExtraTimeBreak) {
              match.status = 'Uzatma Devre Arası';
              match.minute = 'UZT İY';
              match.is_half_time = true;
              if (typeof prev?.half_time_score === 'string' && prev.half_time_score.trim()) {
                match.half_time_score = prev.half_time_score;
              }
            } else {
              match.status = 'Devre Arası';
              match.minute = 'İY';
              match.is_half_time = true;
              match.half_time_score = `${match.home_score} - ${match.away_score}`;
            }
            match._isLive = true;
            match._isPlayed = false;
          } else {
            match.status = 'Programda';
            match.minute = '';
            match.is_half_time = false;
            match._isLive = false;
            match._isPlayed = false;
          }
        } else if (isHeroLiveText) {
          if (liveAllowed) {
            const wasAlreadyRegHT = Boolean(prevPhase?.wasHT) || (!hasExtraTime && parsed.hasTimelineHalfTime);
            const heroMinuteLabel = minM
              ? `${minM[1]}'`
              : isPenaltyShootoutLive
                ? 'PEN'
                : isKnockout && hsNorm.includes('uzatma')
                  ? 'UZT'
                  : match.minute || 'CANLI';
            const confirmedSecondHalf =
              !wasAlreadyRegHT ||
              hasSecondHalfSignal(parsed.heroStatus, heroMinuteLabel, match.events, elapsedMin);
            if (confirmedSecondHalf) {
              match.status = isPenaltyShootoutLive
                ? 'Canlı · Penaltılar'
                : hasExtraTime
                  ? 'Canlı · Uzatma'
                  : 'Canlı';
              match.minute = heroMinuteLabel;
              match.is_half_time = false;
              match._isLive = true;
              match._isPlayed = false;
            } else {
              match.status = 'Devre Arası';
              match.minute = 'İY';
              match.is_half_time = true;
              match.half_time_score =
                typeof prev?.half_time_score === 'string' && prev.half_time_score.trim()
                  ? prev.half_time_score
                  : `${match.home_score} - ${match.away_score}`;
              match._isLive = true;
              match._isPlayed = false;
            }
          } else {
            match.status = 'Programda';
            match.minute = '';
            match.is_half_time = false;
            match._isLive = false;
            match._isPlayed = false;
          }
        } else if (isHeroFullTime || parsed.hasTimelineFullTime) {
          // Guard against premature Full Time during Half Time or 2nd half (< 100 min elapsed without explicit timeline MS banner)
          const isTooEarlyForFullTime =
            liveAllowed &&
            !prevPhase?.wasPlayed &&
            !parsed.hasTimelineFullTime &&
            !isPenaltyShootoutCompleted &&
            Number.isFinite(elapsedMin) &&
            elapsedMin >= 20 &&
            elapsedMin < 100;
          if (isTooEarlyForFullTime) {
            const keepAsHT = elapsedMin < 64 && (prevPhase?.wasHT || parsed.hasTimelineHalfTime);
            match.status = keepAsHT ? 'Devre Arası' : 'Canlı';
            match.minute = keepAsHT ? 'İY' : (typeof prev?.minute === 'string' && prev.minute && prev.minute !== 'İY' ? prev.minute : 'CANLI');
            match.is_half_time = keepAsHT;
            if (keepAsHT) {
              match.half_time_score = `${match.home_score} - ${match.away_score}`;
            }
            match._isLive = true;
            match._isPlayed = false;
          } else {
            match.status =
              isKnockout && parsed.penaltyScoreText
                ? `Maç Sonucu · Pen. ${parsed.penaltyScoreText}`
                : hasExtraTime
                  ? 'Maç Sonucu · Uzt.'
                  : 'Maç Sonucu';
            match.minute = '';
            match.is_half_time = false;
            match._isLive = false;
            match._isPlayed = true;
          }
        } else if (
          liveAllowed &&
          (prevPhase?.wasLive || prevPhase?.wasHT || prevPhase?.wasETHT || parsed.hasTimelineHalfTime) &&
          Number.isFinite(elapsedMin) &&
          elapsedMin >= 0 &&
          elapsedMin < (hasExtraTime || prevPhase?.wasET ? 168 : 118)
        ) {
          // KTFF detail page had no FT/minute label yet while inside match window -> keep alive as HT/ET/2nd half, never fake MS!
          const keepAsRegHT =
            elapsedMin < 64 &&
            !hasExtraTime &&
            !prevPhase?.wasET &&
            (parsed.hasTimelineHalfTime || prevPhase?.wasHT || (elapsedMin >= 42 && elapsedMin <= 64));
          match.status = keepAsRegHT
            ? 'Devre Arası'
            : prevPhase?.wasPens
              ? 'Canlı · Penaltılar'
              : hasExtraTime || prevPhase?.wasET
                ? 'Canlı · Uzatma'
                : 'Canlı';
          match.minute = keepAsRegHT
            ? 'İY'
            : /\d/.test(match.minute)
              ? match.minute
              : typeof prev?.minute === 'string' && prev.minute && prev.minute !== 'İY'
                ? prev.minute
                : prevPhase?.wasPens
                  ? 'PEN'
                  : hasExtraTime || prevPhase?.wasET
                    ? 'UZT'
                    : 'CANLI';
          match.is_half_time = keepAsRegHT;
          if (keepAsRegHT) {
            match.half_time_score = `${match.home_score} - ${match.away_score}`;
          }
          match._isLive = true;
          match._isPlayed = false;
        }
      } else {
        // Detail page fetch failed temporarily: never flip an active live/HT match to Maç Sonucu prematurely
        const elapsedMin = getElapsedMin(match);
        const isKnockoutFallback = isCupOrKnockoutCompetition(match.league_slug, match.league);
        const hadExtraTimePrev =
          isKnockoutFallback &&
          (Boolean(prevPhase?.wasET) ||
            match.events.some((e) => isStrictExtraTimeClockMinute(e.minute)) ||
            /uzt|uzatma|pen/i.test(String(prev?.minute || prev?.status || '')));
        if (
          !match._isPlayed &&
          (match._isLive ||
            ((prevPhase?.wasLive || prevPhase?.wasHT || prevPhase?.wasETHT) &&
              Number.isFinite(elapsedMin) &&
              elapsedMin < (hadExtraTimePrev ? 168 : 120)))
        ) {
          const keepAsHT =
            match.is_half_time ||
            (Boolean(prevPhase?.wasHT) && !hadExtraTimePrev && elapsedMin < 64 && !/\d/.test(match.minute));
          match.status = keepAsHT
            ? 'Devre Arası'
            : prevPhase?.wasPens
              ? 'Canlı · Penaltılar'
              : hadExtraTimePrev
                ? 'Canlı · Uzatma'
                : match.status && /Canlı/i.test(match.status)
                  ? match.status
                  : 'Canlı';
          match.minute = keepAsHT
            ? 'İY'
            : /\d/.test(match.minute)
              ? match.minute
              : typeof prev?.minute === 'string' && prev.minute && prev.minute !== 'İY'
                ? prev.minute
                : 'CANLI';
          match.is_half_time = keepAsHT;
          match._isLive = true;
          match._isPlayed = false;
        }
      }

      if (infoRes.html) {
        const info = parseMatchOfficialsHtml(infoRes.html);
        if (info.referees.length > 0) match.referees = info.referees;
        if (info.stadium && isPlaceholderStadium(match.stadium)) match.stadium = info.stadium;
      }

      if (lineupsRes.html) {
        const parsedLineups = parseMatchLineupsHtml(lineupsRes.html);
        if (parsedLineups) {
          const prevStats = getLineupStats(match.lineups);
          const nextStats = getLineupStats(parsedLineups);
          if (nextStats.total >= prevStats.total) {
            match.lineups = parsedLineups;
          }
        }
      }

      if (match.lineups) {
        const badgeEvents = deriveAllEventsFromLineups(match.lineups);
        if (badgeEvents.length > 0) {
          match.events = mergeParsedEventLists(match.events, badgeEvents);
        }
      }
    });

    // 4b. Final Half-Time lock safeguard: never exit 1st Half Time on generic/1st-half flickers
    for (const match of allScrapedMatches) {
      const prev = prevById.get(match.id);
      if (!prev || prev.manual_override === true) continue;
      const prevPhase = derivePrevPhase(prev);
      if (
        prevPhase.wasHT &&
        !prevPhase.wasET &&
        match._isLive &&
        !match.is_half_time &&
        !match._isPlayed &&
        !hasSecondHalfSignal(match.status, match.minute, match.events, getElapsedMin(match))
      ) {
        match.status = 'Devre Arası';
        match.minute = 'İY';
        match.is_half_time = true;
        match.half_time_score =
          typeof prev.half_time_score === 'string' && prev.half_time_score.trim()
            ? prev.half_time_score
            : `${match.home_score} - ${match.away_score}`;
        match._isLive = true;
        match._isPlayed = false;
      }
    }

    // 5. Upsert into Supabase using EXACT verified columns of public.matches, standings, top_scorers
    if (allScrapedMatches.length > 0) {
      const dbMatchRows = allScrapedMatches.map((m) => {
        const prev = prevById.get(m.id);
        const isManualOverride = prev?.manual_override === true;
        if (isManualOverride && prev) {
          m.home_score =
            prev.home_score !== null && prev.home_score !== undefined
              ? Number(prev.home_score)
              : m.home_score;
          m.away_score =
            prev.away_score !== null && prev.away_score !== undefined
              ? Number(prev.away_score)
              : m.away_score;
          m.status = typeof prev.status === 'string' && prev.status ? prev.status : m.status;
          m.minute = typeof prev.minute === 'string' ? prev.minute : m.minute;
          m.is_half_time = Boolean(prev.is_half_time);
          m.half_time_score =
            typeof prev.half_time_score === 'string' ? prev.half_time_score : m.half_time_score;
          const manualStatusNorm = normalizeTr(m.status);
          m._isLive = m.is_half_time || manualStatusNorm === 'canli';
          m._isPlayed =
            !m._isLive &&
            (manualStatusNorm.includes('mac sonucu') ||
              manualStatusNorm === 'ms' ||
              manualStatusNorm === 'ft');
        }
        const effectiveLineups = m.lineups ?? ((prev?.lineups as ParsedLineups | null) ?? null);
        if (effectiveLineups) {
          const badgeEvents = deriveAllEventsFromLineups(effectiveLineups);
          if (badgeEvents.length > 0) {
            m.events = mergeParsedEventLists(m.events, badgeEvents);
          }
        }
        reconcileOwnGoalEvents(m.events, m.home_score, m.away_score);
        return {
          id: m.id,
          league: m.league,
          league_slug: m.league_slug,
          home_team: m.home_team,
          away_team: m.away_team,
          home_logo: m.home_logo,
          away_logo: m.away_logo,
          home_score: m.home_score,
          away_score: m.away_score,
          status: m.status,
          minute: m.minute,
          is_half_time: m.is_half_time,
          half_time_score: m.half_time_score,
          match_time: m.match_time,
          stadium: m.stadium,
          match_url: m.match_url,
          events: m.events,
          referees: m.referees,
          lineups: effectiveLineups,
          updated_at: m.updated_at,
        };
      });
      for (let i = 0; i < dbMatchRows.length; i += 200) {
        const batch = dbMatchRows.slice(i, i + 200);
        const { error: mErr } = await supabase
          .from('matches')
          .upsert(batch, { onConflict: 'id' });
        if (mErr) dbErrors.push(`upsert matches[${i}]: ${mErr.message}`);
      }

      // 5b. Auto-clean orphan synthetic-slug duplicate rows whenever a canonical numeric-ID match exists
      //     for the exact same (league_slug, home_team, away_team, cyprusDate).
      if (!liveOnlyMode) {
        const canonicalNumericFixtureKeys = new Set<string>();
        for (const m of allScrapedMatches) {
          if (!/^\d+$/.test(m.id)) continue;
          const dKey = getCyprusDateKeyFromIso(m.match_time);
          if (!dKey) continue;
          canonicalNumericFixtureKeys.add(
            `${normalizeTr(m.league_slug)}|${normalizeTr(m.home_team)}|${normalizeTr(m.away_team)}|${dKey}`
          );
        }
        const orphanSyntheticIds: string[] = [];
        for (const row of prevRows) {
          const rowId = String(row.id || '');
          if (!rowId || /^\d+$/.test(rowId)) continue;
          if (row.manual_override === true) continue;
          const dKey = getCyprusDateKeyFromIso(
            typeof row.match_time === 'string' ? row.match_time : null
          );
          if (!dKey) continue;
          const key = `${normalizeTr(String(row.league_slug || ''))}|${normalizeTr(String(row.home_team || ''))}|${normalizeTr(String(row.away_team || ''))}|${dKey}`;
          if (canonicalNumericFixtureKeys.has(key)) {
            orphanSyntheticIds.push(rowId);
          }
        }
        for (let i = 0; i < orphanSyntheticIds.length; i += 100) {
          const delBatch = orphanSyntheticIds.slice(i, i + 100);
          const { error: delErr } = await supabase.from('matches').delete().in('id', delBatch);
          if (delErr) dbErrors.push(`delete orphan duplicates[${i}]: ${delErr.message}`);
        }
      }
    }

    const allStandings = Array.from(standingsById.values());
    if (allStandings.length > 0) {
      const { error: stErr } = await supabase
        .from('standings')
        .upsert(allStandings, { onConflict: 'id' });
      if (stErr) dbErrors.push(`upsert standings: ${stErr.message}`);
    }

    const allTopScorers = Array.from(topScorersById.values());
    if (allTopScorers.length > 0) {
      const { error: tsErr } = await supabase
        .from('top_scorers')
        .upsert(allTopScorers, { onConflict: 'id' });
      if (tsErr) dbErrors.push(`upsert top_scorers: ${tsErr.message}`);
    }

    // 6. Detect Kickoff / Goal / Half Time / Full Time transitions & send deduplicated native Web Push
    const notificationsSent: string[] = [];
    const notificationErrors: string[] = [];
    let cachedVapidBundle: VapidKeyBundle | null = null;
    let cachedSubscriptions: PushSubscriptionRow[] | null = null;
    let pushInitError: string | null = null;

    const getPushContext = async (): Promise<{
      bundle: VapidKeyBundle;
      subscriptions: PushSubscriptionRow[];
    } | null> => {
      if (pushInitError) return null;
      if (cachedVapidBundle && cachedSubscriptions) {
        return { bundle: cachedVapidBundle, subscriptions: cachedSubscriptions };
      }
      try {
        const [bundle, subRes] = await Promise.all([
          ensureVapidKeys(supabase),
          loadAllPushSubscriptions(supabase),
        ]);
        if (subRes.error) {
          pushInitError = `push_subscriptions okunamadı: ${subRes.error}`;
          return null;
        }
        cachedVapidBundle = bundle;
        cachedSubscriptions = subRes.rows;
        return { bundle, subscriptions: subRes.rows };
      } catch (err) {
        pushInitError = err instanceof Error ? err.message : 'Native push init failed';
        return null;
      }
    };

    // Preload any active short-lived goal-scorer wait markers (last 10 min) so if ingest-detail
    // populates the goal scorer's name on the next tick, we immediately dispatch the goal push WITH the scorer name.
    const recentGoalWaitSinceIso = new Date(nowMs - 10 * 60 * 1000).toISOString();
    const { data: pendingGoalWaitRows } = await supabase
      .from('match_notification_logs')
      .select('event_key, match_id, sent_at')
      .like('event_key', '%:goal_wait:%')
      .gte('sent_at', recentGoalWaitSinceIso);
    const goalWaitByMatchScore = new Map<string, number>();
    for (const gw of pendingGoalWaitRows || []) {
      const ek = typeof gw.event_key === 'string' ? gw.event_key : '';
      const ts = typeof gw.sent_at === 'string' ? Date.parse(gw.sent_at) : Number.NaN;
      if (ek && Number.isFinite(ts)) {
        goalWaitByMatchScore.set(ek, ts);
      }
    }

    const dispatchOnce = async (
      eventKey: string,
      matchId: string,
      eventType: PushMatchPhase,
      headingTr: string,
      contentTr: string,
      headingEn: string,
      contentEn: string,
      meta?: {
        iconUrl?: string | null;
        homeLogo?: string | null;
        awayLogo?: string | null;
        league?: string;
        scoreText?: string;
        homeTeam?: string;
        awayTeam?: string;
      }
    ) => {
      const { error: claimErr } = await supabase.from('match_notification_logs').insert({
        event_key: eventKey,
        match_id: matchId,
        event_type: eventType,
        payload: {
          headingTr,
          contentTr,
          phase: eventType,
          status: 'sending',
        },
        sent_at: new Date().toISOString(),
      });
      if (claimErr) {
        if (claimErr.code === '23505' || /duplicate/i.test(claimErr.message || '')) {
          return;
        }
        const { data: existing } = await supabase
          .from('match_notification_logs')
          .select('event_key')
          .eq('event_key', eventKey)
          .maybeSingle();
        if (existing) return;
      }

      const ctx = await getPushContext();
      if (!ctx) {
        await supabase.from('match_notification_logs').delete().eq('event_key', eventKey);
        if (pushInitError && notificationErrors.length < 5) {
          notificationErrors.push(`${eventKey}: ${pushInitError}`);
        }
        return;
      }

      const sendRes = await sendNativeWebPushForMatchEvent(
        supabase,
        ctx.bundle,
        ctx.subscriptions,
        matchId,
        eventType,
        headingTr,
        contentTr,
        headingEn,
        contentEn,
        meta
      );
      if (sendRes.ok) {
        await supabase.from('match_notification_logs').upsert({
          event_key: eventKey,
          match_id: matchId,
          event_type: eventType,
          payload: {
            headingTr,
            contentTr,
            phase: eventType,
            sentCount: sendRes.sentCount,
            matchedCount: sendRes.matchedCount,
            ...(sendRes.failedDetails ? { failedDetails: sendRes.failedDetails } : {}),
          },
          sent_at: new Date().toISOString(),
        });
        notificationsSent.push(`${eventKey} (${sendRes.sentCount}/${sendRes.matchedCount})`);
        if (sendRes.sentCount < sendRes.matchedCount && sendRes.error && notificationErrors.length < 8) {
          notificationErrors.push(`${eventKey} partial (${sendRes.sentCount}/${sendRes.matchedCount}): ${sendRes.error}`);
        }
      } else {
        await supabase.from('match_notification_logs').delete().eq('event_key', eventKey);
        if (sendRes.error && notificationErrors.length < 8) {
          notificationErrors.push(`${eventKey}: ${sendRes.error}`);
        }
      }
    };

    const isPushExcludedLeague = (leagueSlug?: string | null, leagueName?: string | null): boolean => {
      const slug = (leagueSlug || '').toLowerCase().trim();
      const name = normalizeTr(leagueName || '');
      if (
        slug === 'aksa-a2-super-lig-165' ||
        slug === 'aksa-a2-1lig-166' ||
        slug === 'digiturk-kibris-btm-1lig-kirmizi-grup' ||
        slug === 'digiturk-kibris-btm-1lig-beyaz-grup' ||
        slug === 'u17-elit-lig-245' ||
        slug.startsWith('u17-bolgesel-lig') ||
        slug.includes('u17-bolgesel') ||
        slug.includes('u17-elit') ||
        slug.includes('-a2-') ||
        slug.startsWith('a2-') ||
        slug.includes('a2-super') ||
        slug.includes('a2-1lig') ||
        slug.includes('btm-1lig-kirmizi') ||
        slug.includes('btm-1lig-beyaz')
      ) {
        return true;
      }
      return (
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
      );
    };

    for (const next of allScrapedMatches) {
      if (isPushExcludedLeague(next.league_slug, next.league)) continue;
      const prev = prevById.get(next.id);
      const prevPhase = prev
        ? derivePrevPhase(prev)
        : {
            wasLive: false,
            wasPlayed: false,
            wasHT: false,
            wasET: false,
            wasETHT: false,
            wasET2H: false,
            wasPens: false,
          };
      const { wasLive, wasPlayed, wasHT, wasET, wasETHT, wasET2H, wasPens } = prevPhase;
      const scoreStr = `${next.home_score} - ${next.away_score}`;
      const matchIcon = next.home_logo || next.away_logo || null;
      const minuteLabel = next.minute ? `${next.minute}` : 'CANLI';

      const nextStatusNorm = normalizeTr(next.status || '');
      const nextMinuteNorm = normalizeTr(next.minute || '');
      const nextClockBase = parseClockMinuteBase(next.minute);
      const nextIsKnockout = isCupOrKnockoutCompetition(next.league_slug, next.league);
      const nextIsPenLive =
        nextIsKnockout &&
        !next._isPlayed &&
        next._isLive &&
        (nextStatusNorm.includes('penalt') ||
          nextMinuteNorm === 'pen' ||
          nextMinuteNorm.includes('penalt') ||
          next.events.some((e) => isShootoutParsedEvent(e)));
      const nextIsET =
        nextIsKnockout &&
        (nextStatusNorm.includes('uzatma') ||
          nextStatusNorm.includes('uzt') ||
          nextMinuteNorm.includes('uzt') ||
          (nextClockBase !== null && nextClockBase >= 91 && nextClockBase <= 125) ||
          next.events.some((e) => isStrictExtraTimeClockMinute(e.minute)));
      const nextIsETHT = nextIsET && next.is_half_time;
      const nextIsET2H =
        nextIsKnockout &&
        next._isLive &&
        !next._isPlayed &&
        !next.is_half_time &&
        !nextIsPenLive &&
        (wasETHT ||
          nextStatusNorm.includes('uzatma 2') ||
          nextStatusNorm.includes('2. uzatma') ||
          (nextClockBase !== null && nextClockBase >= 106 && nextClockBase <= 125));

      // R) 30-Minute Pre-Match Reminder (targets match slots m1..m4, fav_team, or all_matches subscribers)
      const hasKnownKickoffPre = Boolean(next.match_time) && !isCyprusMidnightIso(next.match_time);
      const kickoffMsPre =
        hasKnownKickoffPre && next.match_time ? Date.parse(next.match_time) : Number.NaN;
      const minutesUntilKickoff = Number.isFinite(kickoffMsPre)
        ? (kickoffMsPre - nowMs) / 60_000
        : Number.NaN;
      if (
        !wasLive &&
        !wasPlayed &&
        !next._isLive &&
        !next._isPlayed &&
        !next.is_half_time &&
        Number.isFinite(minutesUntilKickoff) &&
        minutesUntilKickoff > 1 &&
        minutesUntilKickoff <= 30.5
      ) {
        const minsLeft = Math.max(1, Math.round(minutesUntilKickoff));
        const offsetHours = getCyprusUtcOffsetHours(kickoffMsPre);
        const localDt = new Date(kickoffMsPre + offsetHours * 3_600_000);
        const hhmm = `${String(localDt.getUTCHours()).padStart(2, '0')}:${String(localDt.getUTCMinutes()).padStart(2, '0')}`;
        const msgTr =
          minsLeft >= 25
            ? `Maç 30 dakikaya başlayacak (${hhmm})\n${next.league}`
            : `Maç ${minsLeft} dakikaya başlayacak (${hhmm})\n${next.league}`;
        const msgEn =
          minsLeft >= 25
            ? `Match starts in 30 minutes (${hhmm})\n${next.league}`
            : `Match starts in ${minsLeft} minutes (${hhmm})\n${next.league}`;
        await dispatchOnce(
          `${next.id}:reminder`,
          next.id,
          'reminder',
          `⏰ ${next.home_team} - ${next.away_team}`,
          msgTr,
          `⏰ ${next.home_team} vs ${next.away_team}`,
          msgEn,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: hhmm,
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
      }

      if (!prev) continue;

      const prevHome = prev.home_score !== null && prev.home_score !== undefined ? Number(prev.home_score) : 0;
      const prevAway = prev.away_score !== null && prev.away_score !== undefined ? Number(prev.away_score) : 0;

      // A) Kickoff (CANLI)
      if (!wasLive && !wasPlayed && next._isLive) {
        await dispatchOnce(
          `${next.id}:kickoff`,
          next.id,
          'kickoff',
          `🔴 CANLI · Maç Başladı (${next.league})`,
          `${next.home_team} - ${next.away_team}\nKarşılaşma başladı`,
          `🔴 LIVE · Kickoff (${next.league})`,
          `${next.home_team} vs ${next.away_team}\nMatch underway`,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: '0 - 0',
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
      }

      // B) Goal / Score Change (GOL · CANLI) — exclude shootout kicks cleanly,
      //    and grant up to 50s for Cloudflare-protected ?tab=events (via Solver or Chrome Extension)
      //    to supply the goal scorer's name before falling back to minute-only alert.
      const compactScoreKey = `${next.home_score}-${next.away_score}`;
      const currentGoalWaitKey = `${next.id}:goal_wait:${compactScoreKey}`;
      const hasActiveGoalWait = goalWaitByMatchScore.has(currentGoalWaitKey);
      const scoreJustChangedForGoal =
        (next._isLive || (wasLive && next._isPlayed)) &&
        !nextIsPenLive &&
        next.home_score + next.away_score > 0 &&
        (next.home_score > prevHome || next.away_score > prevAway);
      const pendingGoalReadyToEvaluate =
        hasActiveGoalWait &&
        !nextIsPenLive &&
        next.home_score + next.away_score > 0 &&
        (next._isLive || next._isPlayed || next.is_half_time);

      if (scoreJustChangedForGoal || pendingGoalReadyToEvaluate) {
        const parseGoalMin = (rawMin?: string): number => {
          if (!rawMin || isShootoutParsedEvent({ minute: rawMin, side: 'neutral', type: 'status' })) {
            return -1;
          }
          const hit = String(rawMin || '').match(/(\d+)(?:\+(\d+))?/);
          if (!hit) return -1;
          return Number.parseInt(hit[1], 10) * 100 + (hit[2] ? Number.parseInt(hit[2], 10) : 0);
        };
        const nextGoals = (next.events || []).filter(
          (e) => e.type === 'goal' && !isShootoutParsedEvent(e)
        );
        const prevEventsList = Array.isArray(prev.events)
          ? (prev.events as ParsedMatchEvent[])
          : [];
        const prevGoalKeys = new Set(
          prevEventsList
            .filter((e) => e.type === 'goal' && !isShootoutParsedEvent(e))
            .map((e) => `${e.minute || ''}|${(e.player || '').trim().toLowerCase()}|${e.side}`)
        );
        const newlyAddedGoals = nextGoals.filter(
          (g) => !prevGoalKeys.has(`${g.minute || ''}|${(g.player || '').trim().toLowerCase()}|${g.side}`)
        );
        const expectedTotalGoals = Math.max(0, next.home_score) + Math.max(0, next.away_score);
        const liveClockMatch = String(next.minute || '').match(/(\d+)/);
        const liveClockMin = liveClockMatch ? Number.parseInt(liveClockMatch[1], 10) : -1;
        const isFreshGoalCandidate = (g: ParsedMatchEvent): boolean => {
          const snap = String(g.scoreSnapshot || '').replace(/\s+/g, '');
          if (snap) {
            return snap === compactScoreKey;
          }
          const gMinRaw = parseGoalMin(g.minute);
          const gMin = gMinRaw >= 0 ? Math.floor(gMinRaw / 100) : -1;
          // Never attach a 1st-half goal (e.g. 5', 17') to a 2nd-half goal notification (e.g. 55')
          if (liveClockMin >= 20 && gMin > 0 && liveClockMin - gMin > 15) {
            return false;
          }
          return true;
        };
        const exactSnapGoal = nextGoals.find(
          (g) => String(g.scoreSnapshot || '').replace(/\s+/g, '') === compactScoreKey
        );
        const rawCandidates =
          newlyAddedGoals.length > 0
            ? newlyAddedGoals
            : nextGoals.length >= expectedTotalGoals
              ? nextGoals
              : [];
        const candidateGoals = rawCandidates.filter(isFreshGoalCandidate);
        const latestGoal =
          exactSnapGoal ||
          (candidateGoals.length > 0
            ? [...candidateGoals].sort((a, b) => parseGoalMin(b.minute) - parseGoalMin(a.minute))[0]
            : undefined);
        const hasScorerName = Boolean(latestGoal?.player && latestGoal.player.trim());
        const waitStartedAtMs = goalWaitByMatchScore.get(currentGoalWaitKey);
        const waitElapsedMs =
          typeof waitStartedAtMs === 'number' ? nowMs - waitStartedAtMs : 0;

        // If score changed without scorer name while match is still live, pause up to 50s so
        // the worker can ingest /maclar/<id> timeline with the player name.
        const shouldWaitForScorer =
          !hasScorerName &&
          next._isLive &&
          !next._isPlayed &&
          !next.is_half_time &&
          (!hasActiveGoalWait || waitElapsedMs < 50_000);

        if (shouldWaitForScorer) {
          if (!hasActiveGoalWait) {
            await supabase.from('match_notification_logs').upsert({
              event_key: currentGoalWaitKey,
              match_id: next.id,
              event_type: 'goal_wait',
              payload: { score: compactScoreKey },
              sent_at: new Date().toISOString(),
            });
          }
        } else {
          const isEtGoal = nextIsET || (parseGoalMin(latestGoal?.minute) >= 9100);
          const isOwnGoalPush = /kendi\s*kalesi|\(k\.?k\.?\)|\bkk\b/i.test(latestGoal?.detail || '');
          const isPenGoalPush = /penalt|\(p\)/i.test(latestGoal?.detail || '');
          const pushGoalTagTr = isOwnGoalPush ? ' (KK)' : isPenGoalPush ? ' (P)' : '';
          const pushGoalTagEn = isOwnGoalPush ? ' (OG)' : isPenGoalPush ? ' (P)' : '';
          const goalDetailTr = latestGoal?.player
            ? `${latestGoal.minute || minuteLabel} ${latestGoal.player}${pushGoalTagTr} · ${isEtGoal ? 'Uzatma Canlı' : 'Canlı'}`
            : `${minuteLabel} · ${isEtGoal ? 'Uzatma Canlı' : 'Canlı'}`;
          const goalDetailEn = latestGoal?.player
            ? `${latestGoal.minute || minuteLabel} ${latestGoal.player}${pushGoalTagEn} · ${isEtGoal ? 'Extra Time Live' : 'Live'}`
            : `${minuteLabel} · ${isEtGoal ? 'Extra Time Live' : 'Live'}`;
          await dispatchOnce(
            `${next.id}:goal:${compactScoreKey}`,
            next.id,
            'goal',
            `⚽ GOL! (${next.league})`,
            `${next.home_team} ${scoreStr} ${next.away_team}\n${goalDetailTr}`,
            `⚽ GOAL! (${next.league})`,
            `${next.home_team} ${scoreStr} ${next.away_team}\n${goalDetailEn}`,
            {
              iconUrl: matchIcon,
              homeLogo: next.home_logo,
              awayLogo: next.away_logo,
              league: next.league,
              scoreText: scoreStr,
              homeTeam: next.home_team,
              awayTeam: next.away_team,
            }
          );
          if (hasActiveGoalWait) {
            await supabase
              .from('match_notification_logs')
              .delete()
              .eq('event_key', currentGoalWaitKey);
          }
        }
      }

      // Flush any earlier goal_wait key for this same match if score advanced before 50s elapsed
      for (const waitKey of Array.from(goalWaitByMatchScore.keys())) {
        if (!waitKey.startsWith(`${next.id}:goal_wait:`)) continue;
        if (waitKey === currentGoalWaitKey) continue;
        const oldScorePart = waitKey.slice(`${next.id}:goal_wait:`.length);
        const oldScorePretty = oldScorePart.replace('-', ' - ');
        await dispatchOnce(
          `${next.id}:goal:${oldScorePart}`,
          next.id,
          'goal',
          `⚽ GOL! (${next.league})`,
          `${next.home_team} ${oldScorePretty} ${next.away_team}\n${minuteLabel} · Canlı`,
          `⚽ GOAL! (${next.league})`,
          `${next.home_team} ${oldScorePretty} ${next.away_team}\n${minuteLabel} · Live`,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: oldScorePretty,
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
        await supabase.from('match_notification_logs').delete().eq('event_key', waitKey);
        goalWaitByMatchScore.delete(waitKey);
      }
      if (!wasHT && !wasET && !nextIsET && next.is_half_time) {
        await dispatchOnce(
          `${next.id}:halftime`,
          next.id,
          'halftime',
          `⏱️ İY · İlk Yarı Sona Erdi (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nDevre Arası`,
          `⏱️ HT · Half Time (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nHalf Time`,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: scoreStr,
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
      }

      // C2) Regular Second Half Kickoff (2. Yarı Başladı)
      const secondHalfAllowed = hasSecondHalfSignal(
        next.status,
        next.minute,
        next.events,
        getElapsedMin(next)
      );
      if (
        wasHT &&
        !wasET &&
        next._isLive &&
        !next.is_half_time &&
        !next._isPlayed &&
        secondHalfAllowed
      ) {
        await dispatchOnce(
          `${next.id}:secondhalf`,
          next.id,
          'secondhalf',
          `🔴 CANLI · 2. Yarı Başladı (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nİkinci yarı başladı`,
          `🔴 LIVE · 2nd Half Underway (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nSecond half has started`,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: scoreStr,
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
      }

      // Recency guard for all Cup & Full-Time alerts
      const hasKnownKickoff = Boolean(next.match_time) && !isCyprusMidnightIso(next.match_time);
      const matchKickoffMs = hasKnownKickoff && next.match_time ? Date.parse(next.match_time) : Number.NaN;
      const elapsedSinceKickoffMin = Number.isFinite(matchKickoffMs)
        ? (nowMs - matchKickoffMs) / 60_000
        : Number.NaN;
      const isRecentMatch =
        !Number.isFinite(matchKickoffMs) || nowMs - matchKickoffMs < 18 * 60 * 60 * 1000;

      // E1) Extra Time Started (UZT · Uzatmalar Başladı)
      if (
        !wasET &&
        !wasPlayed &&
        next._isLive &&
        !next._isPlayed &&
        nextIsET &&
        !nextIsPenLive &&
        isRecentMatch
      ) {
        await dispatchOnce(
          `${next.id}:extratime`,
          next.id,
          'extratime',
          `⏱️ UZT · Uzatmalar Başladı (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nNormal süre tamamlandı · Uzatmalar oynanıyor`,
          `⏱️ AET · Extra Time Started (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nRegular time ended · Extra time underway`,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: scoreStr,
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
      }

      // E2) Extra Time Half Time (Uzatma 1. Devre Sona Erdi)
      if (!wasETHT && !wasPlayed && next._isLive && !next._isPlayed && nextIsETHT && isRecentMatch) {
        await dispatchOnce(
          `${next.id}:extratimeht`,
          next.id,
          'extratimeht',
          `⏱️ UZT İY · Uzatma Devre Arası (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nUzatma ilk devresi sona erdi`,
          `⏱️ ET HT · Extra Time Break (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nFirst half of extra time ended`,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: scoreStr,
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
      }

      // E3) Extra Time 2nd Half Started (Uzatma 2. Devre Başladı)
      if (!wasET2H && !wasPlayed && (wasET || wasETHT) && nextIsET2H && isRecentMatch) {
        await dispatchOnce(
          `${next.id}:extratime2h`,
          next.id,
          'extratime2h',
          `🔴 UZT · Uzatma 2. Devre Başladı (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nUzatma ikinci devresi oynanıyor`,
          `🔴 AET · Extra Time 2nd Half (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nSecond half of extra time underway`,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: scoreStr,
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
      }

      // E4) Penalty Shootout Started (PEN · Penaltılara Gitti)
      if (!wasPens && !wasPlayed && nextIsPenLive && isRecentMatch) {
        await dispatchOnce(
          `${next.id}:penalties`,
          next.id,
          'penalties',
          `🥅 PEN · Penaltılara Gitti (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nSeri penaltı atışları başlıyor`,
          `🥅 PEN · Penalty Shootout (${next.league})`,
          `${next.home_team} ${scoreStr} ${next.away_team}\nPenalty shootout starting`,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: scoreStr,
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
      }

      // D) Full Time (MS / UZT / PEN) — skip historical matches >18h AND block premature <92m FT pushes
      const penScoreMatch = nextIsKnockout
        ? next.status.match(/pen\.\s*(\d+\s*[-:]\s*\d+)/i)
        : null;
      const penScoreRaw = penScoreMatch ? penScoreMatch[1].replace(/\s+/g, '') : '';
      const penScorePretty = penScoreRaw ? penScoreRaw.replace('-', ' - ') : '';
      const isPenFinish =
        nextIsKnockout && (Boolean(penScoreRaw) || nextStatusNorm.includes('penaltilarla'));
      const isEtFinish =
        nextIsKnockout &&
        !isPenFinish &&
        (nextStatusNorm.includes('uzatma') || nextStatusNorm.includes('uzt') || nextIsET);

      const isPlausibleFullTime =
        isPenFinish ||
        !Number.isFinite(elapsedSinceKickoffMin) ||
        elapsedSinceKickoffMin >= 92;
      if (!wasPlayed && next._isPlayed && !next.is_half_time && isRecentMatch && isPlausibleFullTime) {
        let winnerTeam = '';
        if (penScoreRaw) {
          const [ph, pa] = penScoreRaw.split('-').map((n) => Number.parseInt(n, 10));
          if (ph > pa) winnerTeam = next.home_team;
          else if (pa > ph) winnerTeam = next.away_team;
        } else if (next.home_score !== next.away_score) {
          winnerTeam = next.home_score > next.away_score ? next.home_team : next.away_team;
        }

        const inPlayGoals = (next.events || []).filter(
          (e) => e.type === 'goal' && !isShootoutParsedEvent(e)
        );
        const etGoals = inPlayGoals.filter((e) => {
          const bm = parseClockMinuteBase(e.minute);
          return bm !== null && bm >= 91 && bm <= 135;
        });
        const regScoreText =
          etGoals.length > 0 &&
          etGoals.every((e) => e.side === 'home' || e.side === 'away') &&
          next.home_score >= etGoals.filter((e) => e.side === 'home').length &&
          next.away_score >= etGoals.filter((e) => e.side === 'away').length
            ? `${next.home_score - etGoals.filter((e) => e.side === 'home').length} - ${
                next.away_score - etGoals.filter((e) => e.side === 'away').length
              }`
            : next.home_score === next.away_score
              ? scoreStr
              : '';

        const isFinalMatch = isFinalMatchCompetition(
          next.league_slug,
          next.league,
          next.match_url,
          next.status
        );
        const outcomeLabelTr = isFinalMatch ? 'Şampiyon' : 'Tur Atlayan';
        const outcomeLabelEn = isFinalMatch ? 'Champion' : 'Advanced';

        let titleTr = `⏱️ MS · Maç Sonucu (${next.league})`;
        let bodyTr =
          isFinalMatch && winnerTeam
            ? `${next.home_team} ${scoreStr} ${next.away_team}\nŞampiyon: ${winnerTeam}`
            : `${next.home_team} ${scoreStr} ${next.away_team}${
                next.half_time_score ? `\nİY: ${next.half_time_score}` : '\nMaç Sonucu'
              }`;
        let titleEn = `⏱️ FT · Full Time (${next.league})`;
        let bodyEn =
          isFinalMatch && winnerTeam
            ? `${next.home_team} ${scoreStr} ${next.away_team}\nChampion: ${winnerTeam}`
            : `${next.home_team} ${scoreStr} ${next.away_team}${
                next.half_time_score ? `\nHT: ${next.half_time_score}` : '\nFull Time'
              }`;

        if (isPenFinish) {
          titleTr = `🥅 PEN · Penaltılarla Bitti (${next.league})`;
          bodyTr = `${next.home_team} ${scoreStr} ${next.away_team}\n${
            penScorePretty ? `Pen: ${penScorePretty}` : 'Penaltılarla bitti'
          }${winnerTeam ? ` · ${outcomeLabelTr}: ${winnerTeam}` : ''}`;
          titleEn = `🥅 PEN · Decided on Penalties (${next.league})`;
          bodyEn = `${next.home_team} ${scoreStr} ${next.away_team}\n${
            penScorePretty ? `Pens: ${penScorePretty}` : 'Penalty shootout'
          }${winnerTeam ? ` · ${outcomeLabelEn}: ${winnerTeam}` : ''}`;
        } else if (isEtFinish) {
          titleTr = `⏱️ UZT · Uzatma Sonucu (${next.league})`;
          bodyTr = `${next.home_team} ${scoreStr} ${next.away_team}\n${
            winnerTeam ? `${outcomeLabelTr}: ${winnerTeam}` : 'Uzatmalarda bitti'
          }${regScoreText ? ` (90': ${regScoreText})` : ''}`;
          titleEn = `⏱️ AET · After Extra Time (${next.league})`;
          bodyEn = `${next.home_team} ${scoreStr} ${next.away_team}\n${
            winnerTeam ? `${outcomeLabelEn}: ${winnerTeam}` : 'Extra time finish'
          }${regScoreText ? ` (90': ${regScoreText})` : ''}`;
        }

        await dispatchOnce(
          `${next.id}:fulltime`,
          next.id,
          'fulltime',
          titleTr,
          bodyTr,
          titleEn,
          bodyEn,
          {
            iconUrl: matchIcon,
            homeLogo: next.home_logo,
            awayLogo: next.away_logo,
            league: next.league,
            scoreText: penScorePretty ? `${scoreStr} (P ${penScorePretty})` : scoreStr,
            homeTeam: next.home_team,
            awayTeam: next.away_team,
          }
        );
      }
    }

    // 7. Auto-wake GitHub Actions Detail Worker via repository_dispatch if configured
    //    so live matches & post-match cards/subs/lineups never depend on GitHub's congested schedule cron.
    const ghDispatchToken = (Deno.env.get('GITHUB_DISPATCH_TOKEN') || '').trim();
    const ghDispatchRepo = (Deno.env.get('GITHUB_DISPATCH_REPO') || 'CEGAAJANS/CEGA-AJANS').trim();
    if (ghDispatchToken && ghDispatchRepo) {
      let needsUrgentWake = false;
      let needsBacklogWake = false;
      for (const m of allScrapedMatches) {
        const isTopLiveLeague = isLiveTrackedLeague(m.league_slug, m.league);
        if (isTopLiveLeague && m._isLive) {
          const totalGoals = Math.max(0, m.home_score) + Math.max(0, m.away_score);
          const missingGoals = totalGoals > 0 && countGoalEvents(m.events) < totalGoals;
          const missingLineups = !hasCompleteLineups(m.lineups);
          if (missingGoals || missingLineups || (m.referees?.length || 0) === 0) {
            needsUrgentWake = true;
          }
          continue;
        }
        if (isTopLiveLeague && !m._isPlayed && m.match_time && !isCyprusMidnightIso(m.match_time)) {
          const kMs = Date.parse(m.match_time);
          if (Number.isFinite(kMs)) {
            const diffMin = (kMs - nowMs) / 60_000;
            if (diffMin <= 25 && diffMin >= -10) {
              needsUrgentWake = true;
            }
          }
          continue;
        }
        if (m._isPlayed && m.match_time && !isCyprusMidnightIso(m.match_time)) {
          const kMs = Date.parse(m.match_time);
          if (Number.isFinite(kMs)) {
            const ageHours = (nowMs - kMs) / 3_600_000;
            const totalGoals = Math.max(0, m.home_score) + Math.max(0, m.away_score);
            const missingGoals = totalGoals > 0 && countGoalEvents(m.events) < totalGoals;
            const missingCardsOrSubs = !m.events.some((e) => e.type !== 'goal');
            if (isTopLiveLeague) {
              if (ageHours >= 0 && ageHours <= 6 && (missingGoals || missingCardsOrSubs)) {
                needsUrgentWake = true;
              } else if (ageHours > 6 && ageHours <= 48 && (missingGoals || missingCardsOrSubs)) {
                needsBacklogWake = true;
              }
            } else if (ageHours >= 0 && ageHours <= 12 && (missingGoals || missingCardsOrSubs)) {
              needsBacklogWake = true;
            }
          }
        }
      }
      if (needsUrgentWake || needsBacklogWake) {
        try {
          const wakeLogKey = needsUrgentWake ? 'system:gh_worker_dispatch' : 'system:gh_backlog_dispatch';
          const cooldownMs = needsUrgentWake ? 10 * 60_000 : 90 * 60_000;
          const { data: lastWake } = await supabase
            .from('match_notification_logs')
            .select('sent_at')
            .eq('event_key', wakeLogKey)
            .maybeSingle();
          const lastWakeMs = lastWake?.sent_at ? Date.parse(String(lastWake.sent_at)) : 0;
          if (!Number.isFinite(lastWakeMs) || nowMs - lastWakeMs >= cooldownMs) {
            await supabase.from('match_notification_logs').upsert({
              event_key: wakeLogKey,
              match_id: 'system',
              event_type: 'worker_dispatch',
              payload: { liveCount: liveMatchMap.size, urgent: needsUrgentWake },
              sent_at: new Date().toISOString(),
            });
            await fetch(`https://api.github.com/repos/${ghDispatchRepo}/dispatches`, {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${ghDispatchToken}`,
                Accept: 'application/vnd.github+json',
                'User-Agent': 'cega-ajans-ktff-sync',
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ event_type: 'ktff-sync-details' }),
            });
          }
        } catch (wakeErr) {
          console.warn('[ktff-sync] GitHub worker wake-up warning:', wakeErr);
        }
      }
    }

    return new Response(
      JSON.stringify({
        ok: dbErrors.length === 0,
        mode: liveOnlyMode ? 'live' : 'full',
        elapsedMs: Date.now() - startedAt,
        fetchMode: browserlessUsedThisRun > 0 ? 'browserless' : fetchModeLabel,
        browserlessUnitsUsed: browserlessUsedThisRun,
        hasCloudflareSolverKey: Boolean(
          Deno.env.get('BROWSERLESS_API_KEY')?.trim() ||
            Deno.env.get('SCRAPEDO_API_KEY')?.trim() ||
            Deno.env.get('SCRAPERAPI_API_KEY')?.trim()
        ),
        detailDirectBlockedCount,
        solverDiag,
        leaguesCount: discoveredLeagues.length,
        liveNowCount: liveMatchMap.size,
        matchesSynced: allScrapedMatches.length,
        detailsEnriched: detailTargets.length,
        standingsSynced: allStandings.length,
        topScorersSynced: allTopScorers.length,
        notificationsSent,
        notificationErrors,
        dbErrors,
      }),
      { headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    console.error('[ktff-sync] Fatal error:', err);
    return new Response(
      JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : 'Unknown error',
        dbErrors,
      }),
      { status: 500, headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' } }
    );
  }
});
