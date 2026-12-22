export interface ScrapedPlayerTransfer {
  season: string;
  date: string;
  fromClub: string;
  toClub: string;
  type: string;
}

export interface ScrapedPlayerSeasonStat {
  season: string;
  goals: number;
  yellowCards: number;
  redCards: number;
}

export interface ScrapedKtffPlayerRecord {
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
  transfers: ScrapedPlayerTransfer[];
  seasonStats: ScrapedPlayerSeasonStat[];
  ktffUrl?: string;
}

const KTFF_BASE = 'https://ktff.org';
const FETCH_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/135.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'tr-TR,tr;q=0.9,en-US;q=0.8,en;q=0.7',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

function resolveKtffUrl(raw: string): string {
  const decoded = decodeHtmlEntities(raw).trim();
  if (!decoded) return '';
  if (decoded.startsWith('//')) return `https:${decoded}`;
  if (/^https?:\/\//i.test(decoded)) {
    return decoded.replace(/^http:\/\/(www\.)?ktff\.org/i, 'https://$1ktff.org');
  }
  return `${KTFF_BASE}${decoded.startsWith('/') ? '' : '/'}${decoded}`;
}

function extractImageAttrUrl(attrs: string): string | undefined {
  const match =
    attrs.match(/\bsrc=["']([^"']+)["']/i) ||
    attrs.match(/\bdata-src=["']([^"']+)["']/i) ||
    attrs.match(/\bdata-original=["']([^"']+)["']/i);
  if (!match?.[1]) return undefined;
  const resolved = resolveKtffUrl(match[1]);
  return resolved || undefined;
}

export function normalizeTrLookup(raw: string): string {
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

interface SearchCandidate {
  id: string;
  url: string;
  fullName: string;
  photoUrl?: string;
  licenseNo: string;
  nationality: string;
  currentClub: string;
}

function parseDirectoryCandidates(html: string): SearchCandidate[] {
  const candidates: SearchCandidate[] = [];
  const chunks = html.split(/<article[^>]*class=["'][^"']*players-directory__item[^"']*["'][^>]*>/i).slice(1);

  for (const chunk of chunks) {
    const cut = chunk.indexOf('</article>');
    const body = cut >= 0 ? chunk.slice(0, cut) : chunk;

    const urlMatch = body.match(/href=["'](https?:\/\/ktff\.org\/bilgi-bankasi\/futbolcular\/(\d+)|\/bilgi-bankasi\/futbolcular\/(\d+))["']/i);
    if (!urlMatch) continue;
    const id = urlMatch[2] || urlMatch[3] || '';
    if (!id) continue;
    const url = urlMatch[1].startsWith('http') ? urlMatch[1] : `${KTFF_BASE}${urlMatch[1]}`;

    const nameMatch = body.match(/<h2[^>]*class=["'][^"']*players-directory__name[^"']*["'][^>]*>([\s\S]*?)<\/h2>/i);
    const fullName = nameMatch ? stripTags(nameMatch[1]) : '';
    if (!fullName) continue;

    let photoUrl: string | undefined;
    const imgMatch = body.match(/<img([^>]*)>/i);
    if (imgMatch) {
      const attrs = imgMatch[1];
      const isFallback = /players-directory__photo--fallback|site-logo|placeholder/i.test(attrs);
      if (!isFallback) {
        photoUrl = extractImageAttrUrl(attrs);
      }
    }

    const factsMatch = body.match(/<div[^>]*class=["'][^"']*players-directory__facts[^"']*["'][^>]*>([\s\S]*?)<\/div>/i);
    let licenseNo = '';
    let nationality = '';
    let currentClub = '';
    if (factsMatch) {
      const spanMatches = Array.from(factsMatch[1].matchAll(/<span([^>]*)>([\s\S]*?)<\/span>/gi));
      for (const sp of spanMatches) {
        const cls = sp[1] || '';
        const text = stripTags(sp[2]);
        if (!text) continue;
        if (/players-directory__club/i.test(cls) || /fa-shield-alt/i.test(sp[2])) {
          currentClub = text;
        } else if (/fa-id-card/i.test(sp[2]) || /^\d{3,9}$/.test(text)) {
          licenseNo = text;
        } else if (/fa-globe/i.test(sp[2])) {
          nationality = text;
        }
      }
    }

    candidates.push({
      id,
      url,
      fullName,
      photoUrl,
      licenseNo,
      nationality,
      currentClub,
    });
  }

  return candidates;
}

function scoreCandidate(candidate: SearchCandidate, targetName: string, clubHint?: string): number {
  const candNorm = normalizeTrLookup(candidate.fullName);
  const nameNorm = normalizeTrLookup(targetName);
  let score = 0;

  if (candNorm === nameNorm) {
    score += 100;
  } else {
    const nameTokens = nameNorm.split(' ').filter(Boolean);
    const candTokens = candNorm.split(' ').filter(Boolean);
    const shared = nameTokens.filter((t) => candTokens.includes(t)).length;
    if (shared === 0) return -1;
    score += shared * 15;
    if (candNorm.includes(nameNorm) || nameNorm.includes(candNorm)) score += 30;
  }

  if (clubHint) {
    const hintNorm = normalizeTrLookup(clubHint);
    const clubNorm = normalizeTrLookup(candidate.currentClub);
    if (hintNorm && clubNorm) {
      if (clubNorm === hintNorm) {
        score += 45;
      } else if (clubNorm.includes(hintNorm) || hintNorm.includes(clubNorm)) {
        score += 30;
      } else {
        const hintWords = hintNorm.split(' ').filter((w) => w.length >= 3 && !/^(sk|tsk|gsk|ak|ask|fc)$/i.test(w));
        const clubOverlap = hintWords.filter((w) => clubNorm.includes(w)).length;
        score += clubOverlap * 12;
      }
    }
  }

  return score;
}

function parseProfileHtml(
  html: string,
  fallback: SearchCandidate
): Omit<ScrapedKtffPlayerRecord, 'transfers'> {
  const nameMatch = html.match(/<h1[^>]*class=["'][^"']*player-profile-name[^"']*["'][^>]*>([\s\S]*?)<\/h1>/i);
  const fullName = nameMatch ? stripTags(nameMatch[1]) : fallback.fullName;

  let photoUrl = fallback.photoUrl;
  const heroImgMatch = html.match(/<img[^>]*class=["'][^"']*player-profile-photo[^"']*["'][^>]*>/i);
  if (heroImgMatch) {
    const isFallback = /fallback|site-logo|placeholder/i.test(heroImgMatch[0]);
    if (isFallback) {
      photoUrl = undefined;
    } else {
      photoUrl = extractImageAttrUrl(heroImgMatch[0]) || photoUrl;
    }
  }

  const statusMatch = html.match(/<span[^>]*class=["'][^"']*player-profile-status[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
  const status = statusMatch ? stripTags(statusMatch[1]) : undefined;

  let licenseNo = fallback.licenseNo;
  let nationality = fallback.nationality;
  let currentClub = fallback.currentClub;
  let birthDate: string | undefined;
  let birthPlace: string | undefined;
  let gender: string | undefined;
  let positions: string | undefined;

  const metaRegex = /<div[^>]*class=["'][^"']*player-profile-meta__item[^"']*["'][^>]*>\s*<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>\s*<\/div>/gi;
  let metaM: RegExpExecArray | null;
  while ((metaM = metaRegex.exec(html)) !== null) {
    const label = stripTags(metaM[1]).toLocaleLowerCase('tr-TR');
    const val = stripTags(metaM[2]);
    if (!val || val === '-') continue;
    if (label.includes('lisans')) licenseNo = val;
    else if (label.includes('uyruk')) nationality = val;
    else if (label.includes('kulüp')) currentClub = val;
    else if (label.includes('doğum tarihi')) birthDate = val;
    else if (label.includes('doğum yeri')) birthPlace = val;
    else if (label.includes('cinsiyet')) gender = val;
    else if (label.includes('mevki')) positions = val;
  }

  // Parse Season Stats table
  const seasonStats: ScrapedPlayerSeasonStat[] = [];
  const statTableMatch = html.match(/<caption[^>]*>\s*Sezon İstatistikleri\s*<\/caption>[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i);
  if (statTableMatch) {
    const rowMatches = Array.from(statTableMatch[1].matchAll(/<tr>([\s\S]*?)<\/tr>/gi));
    for (const r of rowMatches) {
      const seasonM = r[1].match(/<th[^>]*>([\s\S]*?)<\/th>/i);
      const tdMatches = Array.from(r[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi));
      if (seasonM && tdMatches.length >= 3) {
        seasonStats.push({
          season: stripTags(seasonM[1]),
          goals: Number.parseInt(stripTags(tdMatches[0][1]), 10) || 0,
          yellowCards: Number.parseInt(stripTags(tdMatches[1][1]), 10) || 0,
          redCards: Number.parseInt(stripTags(tdMatches[2][1]), 10) || 0,
        });
      }
    }
  }

  return {
    id: fallback.id,
    fullName,
    licenseNo,
    currentClub,
    nationality: nationality || undefined,
    birthDate,
    birthPlace,
    gender,
    positions,
    status,
    photoUrl,
    seasonStats,
    ktffUrl: fallback.url,
  };
}

function parseMovementsHtml(html: string): ScrapedPlayerTransfer[] {
  const transfers: ScrapedPlayerTransfer[] = [];
  const chunks = html.split(/<article[^>]*class=["'][^"']*player-data-row--movement[^"']*["'][^>]*>/i).slice(1);

  for (const chunk of chunks) {
    const cut = chunk.indexOf('</article>');
    const body = cut >= 0 ? chunk.slice(0, cut) : chunk;

    const dateBlock = body.match(/<div[^>]*class=["'][^"']*player-data-date[^"']*["'][^>]*>\s*<strong[^>]*>([\s\S]*?)<\/strong>\s*<span[^>]*>([\s\S]*?)<\/span>/i);
    const date = dateBlock ? stripTags(dateBlock[1]) : '';
    const season = dateBlock ? stripTags(dateBlock[2]) : '';

    const primaryClubs = Array.from(
      body.matchAll(/<div[^>]*class=["'][^"']*player-data-primary[^"']*["'][^>]*>\s*<strong[^>]*>([\s\S]*?)<\/strong>/gi)
    ).map((m) => stripTags(m[1]));

    const badgeMatch = body.match(/<span[^>]*class=["'][^"']*player-data-badge[^"']*["'][^>]*>([\s\S]*?)<\/span>/i);
    const type = badgeMatch ? stripTags(badgeMatch[1]) : '';

    const fromClub = primaryClubs[0] || '';
    const toClub = primaryClubs[1] || '';

    if (season || fromClub || toClub) {
      transfers.push({ season, date, fromClub, toClub, type });
    }
  }

  // Fallback to annual license registration history table if movements list is empty
  if (transfers.length === 0) {
    const regMatch = html.match(/id=["']player-license-history["'][\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i);
    if (regMatch) {
      const trMatches = Array.from(regMatch[1].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi));
      for (const tr of trMatches) {
        const tds = Array.from(tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)).map((m) => stripTags(m[1]));
        if (tds.length >= 4 && tds[0] && tds[1]) {
          transfers.push({
            season: tds[0],
            date: tds[3] || '',
            fromClub: '',
            toClub: tds[1],
            type: tds[2] && tds[2] !== '-' ? tds[2] : 'Lisans Kaydı',
          });
        }
      }
    }
  }

  return transfers;
}

async function fetchKtffHtml(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: FETCH_HEADERS,
      signal: controller.signal,
    });
    if (!res.ok) return '';
    return await res.text();
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupKtffPlayerLive(
  playerName: string,
  clubHint?: string
): Promise<ScrapedKtffPlayerRecord | null> {
  const cleanedName = playerName.trim();
  if (!cleanedName) return null;

  const cleanedClub = clubHint?.trim() || '';
  let candidates: SearchCandidate[] = [];

  // First try exact name + clubHint when available (faster disambiguation)
  if (cleanedClub) {
    const qUrl = `${KTFF_BASE}/bilgi-bankasi/futbolcular?q=${encodeURIComponent(cleanedName)}&club=${encodeURIComponent(cleanedClub)}`;
    const html = await fetchKtffHtml(qUrl);
    candidates = parseDirectoryCandidates(html);
  }

  // Fallback to searching by player name across all clubs
  if (candidates.length === 0) {
    const qUrl = `${KTFF_BASE}/bilgi-bankasi/futbolcular?q=${encodeURIComponent(cleanedName)}`;
    const html = await fetchKtffHtml(qUrl);
    candidates = parseDirectoryCandidates(html);
  }

  if (candidates.length === 0) return null;

  const ranked = candidates
    .map((c) => ({ candidate: c, score: scoreCandidate(c, cleanedName, cleanedClub) }))
    .filter((item) => item.score >= 0)
    .sort((a, b) => b.score - a.score);

  const best = ranked[0]?.candidate || candidates[0];
  if (!best) return null;

  const [overviewHtml, movementsHtml] = await Promise.all([
    fetchKtffHtml(`${KTFF_BASE}/bilgi-bankasi/futbolcular/${best.id}`),
    fetchKtffHtml(`${KTFF_BASE}/bilgi-bankasi/futbolcular/${best.id}?tab=movements`),
  ]);

  const profile = overviewHtml
    ? parseProfileHtml(overviewHtml, best)
    : {
        id: best.id,
        fullName: best.fullName,
        licenseNo: best.licenseNo,
        currentClub: best.currentClub,
        nationality: best.nationality || undefined,
        photoUrl: best.photoUrl,
        seasonStats: [],
        ktffUrl: best.url,
      };

  const transfers = parseMovementsHtml(movementsHtml || overviewHtml);

  return {
    ...profile,
    transfers,
  };
}

function isAllowedKtffHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'ktff.org' || lower === 'www.ktff.org';
}

function inferImageContentType(headerType: string | null, urlPath: string): string | null {
  const cleanHeader = (headerType || '').split(';')[0].trim().toLowerCase();
  if (cleanHeader.startsWith('image/')) return cleanHeader;
  const lowerPath = urlPath.toLowerCase();
  if (lowerPath.endsWith('.webp')) return 'image/webp';
  if (lowerPath.endsWith('.png')) return 'image/png';
  if (lowerPath.endsWith('.gif')) return 'image/gif';
  if (lowerPath.endsWith('.jpg') || lowerPath.endsWith('.jpeg')) return 'image/jpeg';
  return null;
}

export async function fetchKtffPlayerPhoto(
  rawUrl: string
): Promise<{ bytes: ArrayBuffer; contentType: string } | null> {
  const resolved = resolveKtffUrl(rawUrl);
  if (!resolved) return null;

  let parsed: URL;
  try {
    parsed = new URL(resolved);
  } catch {
    return null;
  }

  if (
    (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
    !isAllowedKtffHost(parsed.hostname) ||
    parsed.username ||
    parsed.password ||
    parsed.port
  ) {
    return null;
  }
  parsed.protocol = 'https:';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(parsed.toString(), {
      headers: {
        'User-Agent': FETCH_HEADERS['User-Agent'],
        Accept: 'image/webp,image/apng,image/*,*/*;q=0.8',
        Referer: `${KTFF_BASE}/`,
      },
      redirect: 'follow',
      signal: controller.signal,
    });
    if (!res.ok) return null;

    if (res.url) {
      try {
        const finalUrl = new URL(res.url);
        if (!isAllowedKtffHost(finalUrl.hostname)) return null;
      } catch {
        return null;
      }
    }

    const contentType = inferImageContentType(res.headers.get('content-type'), parsed.pathname);
    if (!contentType) return null;

    const bytes = await res.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 6 * 1024 * 1024) return null;

    return { bytes, contentType };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
