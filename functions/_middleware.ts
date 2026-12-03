const SUPABASE_URL = 'https://vgnwzczkskytuozuducz.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnbnd6Y3prc2t5dHVvenVkdWN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyNDQ0MzgsImV4cCI6MjExMDgyMDQzOH0.oTa1ODNgDTfT2GBcZNgBR4Ep_d_N_BEQUq5RQws7QUo';

const CANONICAL_ORIGIN = 'https://cegaajansphoto.com';
const DEFAULT_DESC =
  "KKTC spor haberlerinden canlı skorlara, maç sonuçlarından güncel puan durumlarına kadar her şey CeGa Ajans'ta. Liglere özel maç fotoğraf albümleriyle heyecanı yakalayın.";
const DEFAULT_IMAGE = `${CANONICAL_ORIGIN}/assets/aistudio/web-cega-logo-v3.jpg`;

interface NewsRow {
  id: string;
  title: string;
  category?: string | null;
  summary?: string | null;
  content?: string | null;
  cover_url?: string | null;
  status?: string | null;
}

interface AlbumRow {
  id: string;
  title: string;
  league?: string | null;
  match_date?: string | null;
  home_team?: string | null;
  away_team?: string | null;
  home_score?: number | null;
  away_score?: number | null;
  cover_url?: string | null;
  status?: string | null;
}

function slugifyTr(input: string): string {
  const map: Record<string, string> = {
    ç: 'c',
    ğ: 'g',
    ı: 'i',
    İ: 'i',
    ö: 'o',
    ş: 's',
    ü: 'u',
    Ç: 'c',
    Ğ: 'g',
    Ö: 'o',
    Ş: 's',
    Ü: 'u',
  };
  return input
    .split('')
    .map((ch) => map[ch] ?? ch)
    .join('')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeAbsoluteImageUrl(raw: string | null | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (trimmed.startsWith('/')) {
    return `${CANONICAL_ORIGIN}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
}

function formatAlbumDateTr(rawDate: string | null | undefined): string {
  if (!rawDate) return '';
  const trimmed = rawDate.trim();
  if (!trimmed) return '';
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    const dt = new Date(trimmed.length === 10 ? `${trimmed}T12:00:00Z` : trimmed);
    if (!Number.isNaN(dt.getTime())) {
      return new Intl.DateTimeFormat('tr-TR', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      }).format(dt);
    }
  }
  return trimmed;
}

function matchBySlug<T extends { id: string; title: string }>(rows: T[], slug: string): T | null {
  const cleanSlug = slug.trim().toLowerCase();
  if (!cleanSlug) return null;

  const exact = rows.find((row) => {
    const base = slugifyTr(row.title || '') || 'item';
    const shortId = row.id.slice(0, 6).toLowerCase();
    return `${base}-${shortId}` === cleanSlug || row.id.toLowerCase() === cleanSlug;
  });
  if (exact) return exact;

  const lastDash = cleanSlug.lastIndexOf('-');
  const suffix = lastDash >= 0 ? cleanSlug.slice(lastDash + 1) : cleanSlug;
  if (suffix.length >= 6) {
    return rows.find((row) => row.id.toLowerCase().startsWith(suffix)) ?? null;
  }
  return null;
}

async function fetchPublishedNewsBySlug(slug: string): Promise<NewsRow | null> {
  const url = `${SUPABASE_URL}/rest/v1/news?select=id,title,category,summary,cover_url,status&status=neq.draft&order=published_at.desc&limit=1000`;
  const res = await fetch(url, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as NewsRow[];
  const published = Array.isArray(rows) ? rows.filter((r) => r.status !== 'draft') : [];
  const matched = matchBySlug(published, slug);
  if (!matched) return null;

  if (!matched.summary?.trim()) {
    try {
      const detailRes = await fetch(
        `${SUPABASE_URL}/rest/v1/news?select=content&id=eq.${encodeURIComponent(matched.id)}&limit=1`,
        {
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          },
        }
      );
      if (detailRes.ok) {
        const details = (await detailRes.json()) as Array<{ content?: string | null }>;
        if (Array.isArray(details) && details[0]?.content) {
          matched.content = details[0].content;
        }
      }
    } catch {
      // Ignore optional content excerpt fallback error
    }
  }
  return matched;
}

async function fetchPublishedAlbumBySlug(slug: string): Promise<AlbumRow | null> {
  const url = `${SUPABASE_URL}/rest/v1/albums?select=id,title,league,match_date,home_team,away_team,home_score,away_score,cover_url,status&status=neq.draft&order=created_at.desc&limit=1000`;
  const res = await fetch(url, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
    },
  });
  if (!res.ok) return null;
  const rows = (await res.json()) as AlbumRow[];
  const published = Array.isArray(rows) ? rows.filter((r) => r.status !== 'draft') : [];
  const matched = matchBySlug(published, slug);
  if (!matched) return null;

  if (!sanitizeAbsoluteImageUrl(matched.cover_url)) {
    try {
      const photoRes = await fetch(
        `${SUPABASE_URL}/rest/v1/photos?select=url&album_id=eq.${encodeURIComponent(matched.id)}&order=sort_order.asc,seq_num.asc&limit=1`,
        {
          headers: {
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          },
        }
      );
      if (photoRes.ok) {
        const photos = (await photoRes.json()) as Array<{ url?: string | null }>;
        if (Array.isArray(photos) && photos[0]?.url) {
          matched.cover_url = photos[0].url;
        }
      }
    } catch {
      // Ignore fallback photo error
    }
  }
  return matched;
}

interface ResolvedOgImage {
  url: string;
  width: string;
  height: string;
  type: string;
}

function inferImageMimeType(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.png')) return 'image/png';
  return 'image/jpeg';
}

function buildSocialShareCandidateUrl(
  coverUrl: string,
  kind: 'album' | 'news',
  albumId?: string
): string {
  if (!coverUrl) return '';
  try {
    const parsed = new URL(coverUrl);
    const host = parsed.hostname.toLowerCase();
    const isR2OrCdn =
      host.endsWith('.r2.dev') ||
      host.endsWith('.r2.cloudflarestorage.com') ||
      host === 'media.cegaajansphoto.com' ||
      host === 'cdn.cegaajansphoto.com';
    if (!isR2OrCdn) return '';

    if (kind === 'album' && albumId) {
      return `${parsed.origin}/albums/${encodeURIComponent(albumId)}/og-share.jpg`;
    }
    if (kind === 'news') {
      const upgradedPath = parsed.pathname.replace(/\.(webp|jpe?g|png)$/i, '-og.jpg');
      if (upgradedPath !== parsed.pathname) {
        return `${parsed.origin}${upgradedPath}`;
      }
    }
  } catch {
    // Ignore invalid URL
  }
  return '';
}

async function resolveSocialShareImage(
  rawCoverUrl: string | null | undefined,
  kind: 'album' | 'news',
  albumId?: string
): Promise<ResolvedOgImage> {
  const cleanCover = sanitizeAbsoluteImageUrl(rawCoverUrl);
  if (!cleanCover) {
    return {
      url: DEFAULT_IMAGE,
      width: '512',
      height: '512',
      type: 'image/jpeg',
    };
  }

  const candidateUrl = buildSocialShareCandidateUrl(cleanCover, kind, albumId);
  if (candidateUrl) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 900);
      const headRes = await fetch(candidateUrl, {
        method: 'HEAD',
        signal: controller.signal,
      });
      clearTimeout(timer);
      const ctype = (headRes.headers.get('content-type') || '').toLowerCase();
      if (headRes.ok && (!ctype || ctype.startsWith('image/'))) {
        return {
          url: candidateUrl,
          width: '1600',
          height: '840',
          type: 'image/jpeg',
        };
      }
    } catch {
      // Fallback cleanly to stored cover URL
    }
  }

  return {
    url: cleanCover,
    width: '',
    height: '',
    type: inferImageMimeType(cleanCover),
  };
}

function replaceTag(html: string, pattern: RegExp, replacement: string): string {
  return pattern.test(html) ? html.replace(pattern, replacement) : html;
}

function injectOpenGraphHtml(
  html: string,
  meta: {
    docTitle: string;
    ogTitle: string;
    description: string;
    image: string;
    imageWidth: string;
    imageHeight: string;
    imageType: string;
    url: string;
    type: 'article' | 'website';
    imageAlt: string;
  }
): string {
  const safeDocTitle = escapeHtml(meta.docTitle);
  const safeOgTitle = escapeHtml(meta.ogTitle);
  const safeDesc = escapeHtml(meta.description);
  const safeImg = escapeHtml(meta.image);
  const safeUrl = escapeHtml(meta.url);
  const safeAlt = escapeHtml(meta.imageAlt);
  const safeType = escapeHtml(meta.imageType || 'image/jpeg');

  let out = html;
  out = replaceTag(out, /<title>[\s\S]*?<\/title>/i, `<title>${safeDocTitle}</title>`);
  out = replaceTag(
    out,
    /<link\s+rel=["']canonical["'][^>]*>/i,
    `<link rel="canonical" href="${safeUrl}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+name=["']description["'][^>]*>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+property=["']og:url["'][^>]*>/i,
    `<meta property="og:url" content="${safeUrl}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+property=["']og:type["'][^>]*>/i,
    `<meta property="og:type" content="${meta.type}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+property=["']og:title["'][^>]*>/i,
    `<meta property="og:title" content="${safeOgTitle}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+property=["']og:description["'][^>]*>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+property=["']og:image["'][^>]*>/i,
    `<meta property="og:image" content="${safeImg}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+property=["']og:image:type["'][^>]*>/i,
    `<meta property="og:image:type" content="${safeType}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+property=["']og:image:alt["'][^>]*>/i,
    `<meta property="og:image:alt" content="${safeAlt}" />`
  );
  if (meta.imageWidth && meta.imageHeight) {
    out = replaceTag(
      out,
      /<meta\s+property=["']og:image:width["'][^>]*>/i,
      `<meta property="og:image:width" content="${escapeHtml(meta.imageWidth)}" />`
    );
    out = replaceTag(
      out,
      /<meta\s+property=["']og:image:height["'][^>]*>/i,
      `<meta property="og:image:height" content="${escapeHtml(meta.imageHeight)}" />`
    );
  } else {
    out = out.replace(/<meta\s+property=["']og:image:(?:width|height)["'][^>]*>\s*/gi, '');
  }
  out = replaceTag(
    out,
    /<meta\s+name=["']twitter:title["'][^>]*>/i,
    `<meta name="twitter:title" content="${safeOgTitle}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+name=["']twitter:description["'][^>]*>/i,
    `<meta name="twitter:description" content="${safeDesc}" />`
  );
  out = replaceTag(
    out,
    /<meta\s+name=["']twitter:image["'][^>]*>/i,
    `<meta name="twitter:image" content="${safeImg}" />`
  );
  return out;
}

export async function onRequest(context: {
  request: Request;
  next: () => Promise<Response>;
}): Promise<Response> {
  const { request } = context;
  const url = new URL(request.url);

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return context.next();
  }

  const isDocumentRoute = url.pathname === '/' || url.pathname === '/index.html';
  if (!isDocumentRoute) {
    return context.next();
  }

  const haberSlug = url.searchParams.get('haber')?.trim() || '';
  const albumSlug = url.searchParams.get('album')?.trim() || '';

  if (!haberSlug && !albumSlug) {
    return context.next();
  }

  const baseResponse = await context.next();
  const contentType = baseResponse.headers.get('content-type') || '';
  if (!contentType.includes('text/html')) {
    return baseResponse;
  }

  try {
    let meta: {
      docTitle: string;
      ogTitle: string;
      description: string;
      image: string;
      imageWidth: string;
      imageHeight: string;
      imageType: string;
      url: string;
      type: 'article' | 'website';
      imageAlt: string;
    } | null = null;

    if (haberSlug) {
      const article = await fetchPublishedNewsBySlug(haberSlug);
      if (article) {
        const summary = (article.summary || article.content || `${article.title} — CEGA AJANS`)
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 190);
        const resolvedImg = await resolveSocialShareImage(article.cover_url, 'news');
        meta = {
          docTitle: `${article.title} — CEGA AJANS`,
          ogTitle: article.title,
          description: summary || DEFAULT_DESC,
          image: resolvedImg.url,
          imageWidth: resolvedImg.width,
          imageHeight: resolvedImg.height,
          imageType: resolvedImg.type,
          url: `${CANONICAL_ORIGIN}/?haber=${encodeURIComponent(haberSlug)}`,
          type: 'article',
          imageAlt: article.title,
        };
      }
    } else if (albumSlug) {
      const album = await fetchPublishedAlbumBySlug(albumSlug);
      if (album) {
        const parts: string[] = [];
        if (
          album.home_team &&
          album.away_team &&
          album.home_score !== null &&
          album.home_score !== undefined &&
          album.away_score !== null &&
          album.away_score !== undefined
        ) {
          parts.push(`${album.home_team} ${album.home_score}-${album.away_score} ${album.away_team}`);
        }
        parts.push(album.league || 'KTFF');
        const formattedDate = formatAlbumDateTr(album.match_date);
        if (formattedDate) parts.push(formattedDate);
        const desc = `${parts.join(' · ')} — CegaAjans Photography maç fotoğraf albümü.`;
        const resolvedImg = await resolveSocialShareImage(album.cover_url, 'album', album.id);
        meta = {
          docTitle: `${album.title} — CEGA AJANS`,
          ogTitle: album.title,
          description: desc,
          image: resolvedImg.url,
          imageWidth: resolvedImg.width,
          imageHeight: resolvedImg.height,
          imageType: resolvedImg.type,
          url: `${CANONICAL_ORIGIN}/?album=${encodeURIComponent(albumSlug)}`,
          type: 'website',
          imageAlt: album.title,
        };
      }
    }

    if (!meta) {
      return baseResponse;
    }

    const html = await baseResponse.text();
    const updatedHtml = injectOpenGraphHtml(html, meta);
    const headers = new Headers(baseResponse.headers);
    headers.delete('content-length');
    headers.delete('etag');
    headers.set('Content-Type', 'text/html; charset=utf-8');
    headers.set('Cache-Control', 'public, max-age=60, s-maxage=120');
    headers.set('Vary', 'User-Agent');

    return new Response(request.method === 'HEAD' ? null : updatedHtml, {
      status: baseResponse.status,
      headers,
    });
  } catch {
    return baseResponse;
  }
}
