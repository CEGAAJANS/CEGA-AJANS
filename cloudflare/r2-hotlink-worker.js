// ============================================================================
// CEGAAJANS — CLOUDFLARE R2 HOTLINK & AI BOT KORUMA WORKER'I
// Kullanım:
// 1. Cloudflare Dashboard -> R2 -> Bucket -> Settings -> Custom Domains altından
//    bir özel alan adı bağlayın (ör. media.cegaajansphoto.com).
// 2. Workers & Pages -> Create Worker ile bu kodu yapıştırın,
//    R2 bucket binding adını MEDIA_BUCKET olarak tanımlayın ve Worker Route'unu
//    media.cegaajansphoto.com/* olarak bağlayın.
// ============================================================================

const ALLOWED_REFERER_HOSTS = new Set([
  'cegaajansphoto.com',
  'www.cegaajansphoto.com',
  'cegaajans.com',
  'www.cegaajans.com',
  'localhost',
  '127.0.0.1',
]);

function isAllowedOriginOrReferer(rawUrl) {
  if (!rawUrl) return false;
  try {
    const parsed = new URL(rawUrl);
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_REFERER_HOSTS.has(host)) return true;
    if (/^ais-(?:dev|pre)-[a-z0-9-]+\.europe-west2\.run\.app$/i.test(host)) return true;
    return false;
  } catch {
    return false;
  }
}

const SOCIAL_PREVIEW_UA_RE =
  /(facebookexternalhit|Facebot|meta-externalagent|MetaInspector|WhatsApp|Instagram|Threads|Twitterbot|TelegramBot|LinkedInBot|Slackbot|Discordbot|Pinterest|Embedly|SkypeUriPreview|Applebot|vkShare)/i;

const PUBLIC_OG_KEY_RE = /(?:^|\/)(?:og-share\.jpg|[^/]+-og\.jpg)$/i;

export default {
  async fetch(request, env) {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405 });
    }

    const url = new URL(request.url);
    const key = decodeURIComponent(url.pathname.replace(/^\/+/, ''));
    if (!key || key.includes('..')) {
      return new Response('Not Found', { status: 404 });
    }

    const referer = request.headers.get('Referer') || '';
    const origin = request.headers.get('Origin') || '';
    const userAgent = request.headers.get('User-Agent') || '';
    const fetchSite = (request.headers.get('Sec-Fetch-Site') || '').toLowerCase();
    const fetchDest = (request.headers.get('Sec-Fetch-Dest') || '').toLowerCase();

    const isSocialCrawler = SOCIAL_PREVIEW_UA_RE.test(userAgent);
    const isPublicOgAsset = PUBLIC_OG_KEY_RE.test(key);

    // Başka sitelerin <img src="..."> ile albüm fotoğraflarını doğrudan gömmesini (Hotlink) engelle,
    // ancak sosyal medya önizleme botlarına ve OG kapaklarına izin ver
    const hasThirdPartyReferer = referer && !isAllowedOriginOrReferer(referer);
    const hasThirdPartyOrigin = origin && !isAllowedOriginOrReferer(origin);
    const isCrossSiteImageEmbed = fetchSite === 'cross-site' && fetchDest === 'image' && hasThirdPartyReferer;
    const isDirectTabOpen =
      fetchDest === 'document' || fetchDest === 'iframe' || fetchDest === 'object';
    const isAutomatedScraper =
      /(curl\/|wget\/|python-requests|python-urllib|httpx|aiohttp|scrapy|go-http-client|headlesschrome|phantomjs|puppeteer|playwright)/i.test(
        userAgent
      );

    if (
      !isSocialCrawler &&
      !isPublicOgAsset &&
      (hasThirdPartyReferer ||
        hasThirdPartyOrigin ||
        isCrossSiteImageEmbed ||
        isDirectTabOpen ||
        isAutomatedScraper)
    ) {
      return new Response('Hotlink koruması: Bu medya dosyası yalnızca cegaajansphoto.com üzerinden görüntülenebilir.', {
        status: 403,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    const object = await env.MEDIA_BUCKET.get(key);
    if (!object) {
      return new Response('Not Found', { status: 404 });
    }

    const headers = new Headers();
    object.writeHttpMetadata(headers);
    headers.set('etag', object.httpEtag);
    headers.set('Cache-Control', 'public, max-age=31536000, immutable');
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Robots-Tag', 'noai, noimageai');
    headers.set('Cross-Origin-Resource-Policy', isSocialCrawler || isPublicOgAsset ? 'cross-origin' : 'same-site');
    headers.set('Vary', 'Origin, Referer, User-Agent');

    if (isSocialCrawler || isPublicOgAsset) {
      headers.set('Access-Control-Allow-Origin', '*');
    } else if (origin && isAllowedOriginOrReferer(origin)) {
      headers.set('Access-Control-Allow-Origin', origin);
      headers.set('Cross-Origin-Resource-Policy', 'cross-origin');
    }

    return new Response(request.method === 'HEAD' ? null : object.body, { headers });
  },
};
