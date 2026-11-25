// Supabase Edge Function: r2-sign
// Cloudflare R2 için (Yalnızca doğrulanmış admin JWT'si ile çalışır):
// 1) Çoklu / tekli presigned PUT URL üretimi ({ keys, contentType }) — Path-Style & CRC32'siz
// 2) Sunucu tarafı doğrudan R2 proxy yüklemesi (multipart/form-data veya JSON action: 'upload')
// 3) Nesne silme ({ action: 'delete', key })

import { DeleteObjectCommand, PutObjectCommand, S3Client } from 'npm:@aws-sdk/client-s3@3.758.0';
import { getSignedUrl } from 'npm:@aws-sdk/s3-request-presigner@3.758.0';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const DEFAULT_BUCKET = 'cegaajans-media';
const DEFAULT_PUBLIC_URL = 'https://pub-96add18fdc2340f7bf300e1dcd7e8b2a.r2.dev';
const MAX_SIGN_KEYS = 200;
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024; // 20 MB
const ALLOWED_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png']);
const ALLOWED_KEY_PREFIXES = ['albums/', 'news/'];

const STATIC_ALLOWED_ORIGINS = new Set([
  'https://cegaajansphoto.com',
  'https://www.cegaajansphoto.com',
  'https://cegaajans.com',
  'https://www.cegaajans.com',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
]);

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (STATIC_ALLOWED_ORIGINS.has(normalized)) return true;

  // AI Studio Preview / Shared originleri
  if (/^https:\/\/ais-(?:dev|pre)-[a-z0-9-]+\.europe-west2\.run\.app$/i.test(normalized)) {
    return true;
  }

  // Opsiyonel özel domain listesi (virgülle ayrılmış)
  const extraRaw = (Deno.env.get('ALLOWED_ORIGINS') ?? '').trim();
  if (extraRaw) {
    for (const item of extraRaw.split(',')) {
      if (item.trim().replace(/\/+$/, '') === normalized) {
        return true;
      }
    }
  }
  return false;
}

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get('origin');
  const allowedOrigin = isAllowedOrigin(origin) ? origin!.trim() : 'https://cegaajansphoto.com';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function jsonResponse(req: Request, payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      'Content-Type': 'application/json; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

function sanitizeObjectKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^\/+/, '');
  if (
    !cleaned ||
    cleaned.includes('..') ||
    cleaned.includes('\\') ||
    cleaned.length > 512 ||
    !ALLOWED_KEY_PREFIXES.some((prefix) => cleaned.startsWith(prefix))
  ) {
    return null;
  }
  return cleaned;
}

function sanitizeContentType(raw: unknown): string | null {
  if (typeof raw !== 'string') return 'image/webp';
  const normalized = raw.trim().toLowerCase().split(';')[0].trim();
  if (!normalized) return 'image/webp';
  return ALLOWED_MIME_TYPES.has(normalized) ? normalized : null;
}

function normalizePublicBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return DEFAULT_PUBLIC_URL;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  return `https://${trimmed}`;
}

function buildPublicUrl(baseUrl: string, key: string): string {
  const cleanBase = normalizePublicBaseUrl(baseUrl);
  const encodedKey = key
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${cleanBase}/${encodedKey}`;
}

function decodeBase64ToBytes(rawBase64: string): Uint8Array {
  const pure = rawBase64.includes(',') ? rawBase64.split(',').pop() || '' : rawBase64;
  const binary = atob(pure.trim());
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function requireAuthenticatedAdmin(req: Request): Promise<
  | { ok: true; email: string }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.get('authorization') ?? '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const jwt = match?.[1]?.trim();

  if (!jwt) {
    return {
      ok: false,
      status: 401,
      error: 'Yetkisiz istek: Yönetici oturum anahtarı eksik.',
    };
  }

  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim();
  const serviceRoleKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  const anonKey = (Deno.env.get('SUPABASE_ANON_KEY') ?? '').trim();
  const apiKey = serviceRoleKey || anonKey;

  if (!supabaseUrl || !apiKey) {
    return {
      ok: false,
      status: 500,
      error: 'Sunucu Supabase kimlik doğrulama yapılandırması eksik.',
    };
  }

  const supabaseClient = createClient(supabaseUrl, apiKey, {
    global: {
      headers: {
        Authorization: `Bearer ${jwt}`,
      },
    },
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: userData, error: userErr } = await supabaseClient.auth.getUser(jwt);
  const email = (userData?.user?.email || '').trim().toLowerCase();

  if (userErr || !userData?.user || !email) {
    return {
      ok: false,
      status: 401,
      error: 'Yönetici oturumu geçersiz veya süresi dolmuş. Lütfen yeniden giriş yapın.',
    };
  }

  const { data: adminRow, error: adminErr } = await supabaseClient
    .from('admin_users')
    .select('email')
    .ilike('email', email)
    .maybeSingle();

  if (adminErr || !adminRow?.email) {
    return {
      ok: false,
      status: 403,
      error: 'Bu işlem için yönetici yetkisi gerekiyor.',
    };
  }

  return { ok: true, email };
}

function createR2Context() {
  const accountId = (Deno.env.get('R2_ACCOUNT_ID') ?? '').trim();
  const accessKeyId = (Deno.env.get('R2_ACCESS_KEY_ID') ?? '').trim();
  const secretAccessKey = (Deno.env.get('R2_SECRET_ACCESS_KEY') ?? '').trim();
  const bucket =
    (Deno.env.get('R2_BUCKET_NAME') ?? Deno.env.get('R2_BUCKET') ?? '').trim() || DEFAULT_BUCKET;
  const publicBaseUrl = normalizePublicBaseUrl(
    Deno.env.get('R2_PUBLIC_URL') ??
      Deno.env.get('R2_PUBLIC_BASE_URL') ??
      Deno.env.get('R2_PUBLIC_DOMAIN') ??
      DEFAULT_PUBLIC_URL
  );
  const rawEndpoint = (Deno.env.get('R2_ENDPOINT') ?? Deno.env.get('R2_S3_ENDPOINT') ?? '')
    .trim()
    .replace(/\/+$/, '');
  const endpoint = rawEndpoint || (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : '');

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error(
      'R2 ortam değişkenleri eksik. Supabase Edge Function Secrets bölümünde R2_ACCOUNT_ID, R2_ACCESS_KEY_ID ve R2_SECRET_ACCESS_KEY tanımlı olmalıdır.'
    );
  }

  const s3 = new S3Client({
    region: 'auto',
    endpoint,
    forcePathStyle: true,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });

  return { s3, bucket, publicBaseUrl, endpoint };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get('origin');
  if (origin && !isAllowedOrigin(origin)) {
    return new Response(JSON.stringify({ error: 'İzin verilmeyen kaynak (Origin).' }), {
      status: 403,
      headers: { 'Content-Type': 'application/json; charset=utf-8', Vary: 'Origin' },
    });
  }

  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: buildCorsHeaders(req) });
  }

  if (req.method !== 'POST') {
    return jsonResponse(req, { error: 'Yalnızca POST istekleri desteklenir.' }, 405);
  }

  // Zorunlu sunucu tarafı yönetici JWT doğrulaması
  const authResult = await requireAuthenticatedAdmin(req);
  if (!authResult.ok) {
    return jsonResponse(req, { error: authResult.error }, authResult.status);
  }

  try {
    const { s3, bucket, publicBaseUrl, endpoint } = createR2Context();
    const contentTypeHeader = (req.headers.get('content-type') ?? '').toLowerCase();

    // 1. Multipart form-data ile sunucu tarafı doğrudan yükleme (Proxy Upload)
    if (contentTypeHeader.includes('multipart/form-data')) {
      const formData = await req.formData();
      const action = String(formData.get('action') ?? 'upload').trim();
      if (action !== 'upload') {
        return jsonResponse(req, { error: `Desteklenmeyen form işlemi: ${action}` }, 400);
      }

      const key = sanitizeObjectKey(formData.get('key'));
      const fileEntry = formData.get('file');
      if (!key || !(fileEntry instanceof Blob)) {
        return jsonResponse(req, { error: 'Geçerli "key" (albums/ veya news/) ve "file" alanları zorunludur.' }, 400);
      }

      if (fileEntry.size > MAX_UPLOAD_BYTES) {
        return jsonResponse(req, { error: 'Dosya boyutu 20 MB sınırını aşamaz.' }, 413);
      }

      const resolvedContentType = sanitizeContentType(
        String(formData.get('contentType') ?? '').trim() || fileEntry.type || 'image/webp'
      );
      if (!resolvedContentType) {
        return jsonResponse(req, { error: 'Yalnızca WebP, JPEG veya PNG görseller yüklenebilir.' }, 400);
      }

      const bytes = new Uint8Array(await fileEntry.arrayBuffer());

      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: bytes,
          ContentType: resolvedContentType,
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );

      return jsonResponse(req, {
        ok: true,
        key,
        publicUrl: buildPublicUrl(publicBaseUrl, key),
        via: 'proxy',
      });
    }

    // 2. JSON gövdeli işlemler: upload (base64), delete veya presign (keys)
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return jsonResponse(req, { error: 'Geçersiz JSON gövdesi.' }, 400);
    }

    if (body.action === 'upload') {
      const key = sanitizeObjectKey(body.key);
      const base64 = typeof body.base64 === 'string' ? body.base64 : '';
      if (!key || !base64) {
        return jsonResponse(req, { error: 'Proxy yükleme için geçerli "key" ve "base64" zorunludur.' }, 400);
      }

      const resolvedContentType = sanitizeContentType(body.contentType);
      if (!resolvedContentType) {
        return jsonResponse(req, { error: 'Yalnızca WebP, JPEG veya PNG görseller yüklenebilir.' }, 400);
      }

      const bytes = decodeBase64ToBytes(base64);
      if (bytes.byteLength > MAX_UPLOAD_BYTES) {
        return jsonResponse(req, { error: 'Dosya boyutu 20 MB sınırını aşamaz.' }, 413);
      }

      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: bytes,
          ContentType: resolvedContentType,
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );

      return jsonResponse(req, {
        ok: true,
        key,
        publicUrl: buildPublicUrl(publicBaseUrl, key),
        via: 'proxy-json',
      });
    }

    if (body.action === 'delete') {
      const key = sanitizeObjectKey(body.key);
      if (!key) {
        return jsonResponse(req, { error: 'Silme işlemi için geçerli "key" zorunludur.' }, 400);
      }

      await s3.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );

      return jsonResponse(req, { ok: true, key });
    }

    // 3. Varsayılan: Toplu Presigned PUT URL üretimi
    const rawKeys = Array.isArray(body.keys) ? body.keys : [];
    const cleanKeys = rawKeys
      .map((item) => sanitizeObjectKey(item))
      .filter((item): item is string => Boolean(item));

    if (cleanKeys.length === 0) {
      return jsonResponse(req, { urls: [], bucket, endpoint });
    }

    if (cleanKeys.length > MAX_SIGN_KEYS) {
      return jsonResponse(
        req,
        { error: `Tek istekte en fazla ${MAX_SIGN_KEYS} dosya imzalanabilir.` },
        400
      );
    }

    const resolvedContentType = sanitizeContentType(body.contentType);
    if (!resolvedContentType) {
      return jsonResponse(req, { error: 'Yalnızca WebP, JPEG veya PNG MIME türü imzalanabilir.' }, 400);
    }

    const urls = await Promise.all(
      cleanKeys.map(async (key) => {
        const command = new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          ContentType: resolvedContentType,
        });
        const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 3600 });
        return {
          key,
          uploadUrl,
          publicUrl: buildPublicUrl(publicBaseUrl, key),
        };
      })
    );

    return jsonResponse(req, { urls });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bilinmeyen R2 hatası';
    console.error('[r2-sign] error:', err);
    return jsonResponse(req, { error: message }, 500);
  }
});
