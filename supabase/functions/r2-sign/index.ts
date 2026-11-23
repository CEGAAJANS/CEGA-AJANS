// Supabase Edge Function: r2-sign
// Cloudflare R2 için:
// 1) Çoklu / tekli presigned PUT URL üretimi ({ keys, contentType }) — Path-Style & CRC32'siz
// 2) Sunucu tarafı doğrudan R2 proxy yüklemesi (multipart/form-data veya JSON action: 'upload')
//    — Tarayıcıdan R2'ye doğrudan PUT sırasında CORS / SSL / ISP engeli olursa kesintisiz yedek yükleme
// 3) Nesne silme ({ action: 'delete', key })

import { DeleteObjectCommand, PutObjectCommand, S3Client } from 'npm:@aws-sdk/client-s3@3.758.0';
import { getSignedUrl } from 'npm:@aws-sdk/s3-request-presigner@3.758.0';

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const DEFAULT_BUCKET = 'cegaajans-media';
const DEFAULT_PUBLIC_URL = 'https://pub-96add18fdc2340f7bf300e1dcd7e8b2a.r2.dev';
const MAX_SIGN_KEYS = 200;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
}

function sanitizeObjectKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/^\/+/, '');
  if (!cleaned || cleaned.includes('..') || cleaned.includes('\\') || cleaned.length > 512) {
    return null;
  }
  return cleaned;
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

  // forcePathStyle: true -> https://<accountId>.r2.cloudflarestorage.com/<bucket>/<key>
  // Bu sayede wildcard *.r2.cloudflarestorage.com SSL sertifikası ile uyumlu URL üretilir.
  // requestChecksumCalculation: 'WHEN_REQUIRED' -> imzalı URL'ye fazladan crc32 query eklenmesini önler.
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
  if (req.method === 'OPTIONS') {
    return new Response('ok', { status: 200, headers: CORS_HEADERS });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Yalnızca POST istekleri desteklenir.' }, 405);
  }

  try {
    const { s3, bucket, publicBaseUrl, endpoint } = createR2Context();
    const contentTypeHeader = (req.headers.get('content-type') ?? '').toLowerCase();

    // 1. Multipart form-data ile sunucu tarafı doğrudan yükleme (Proxy Upload)
    if (contentTypeHeader.includes('multipart/form-data')) {
      const formData = await req.formData();
      const action = String(formData.get('action') ?? 'upload').trim();
      if (action !== 'upload') {
        return jsonResponse({ error: `Desteklenmeyen form işlemi: ${action}` }, 400);
      }

      const key = sanitizeObjectKey(formData.get('key'));
      const fileEntry = formData.get('file');
      if (!key || !(fileEntry instanceof Blob)) {
        return jsonResponse({ error: 'Geçerli "key" ve "file" alanları zorunludur.' }, 400);
      }

      const resolvedContentType =
        String(formData.get('contentType') ?? '').trim() ||
        fileEntry.type ||
        'application/octet-stream';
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

      return jsonResponse({
        ok: true,
        key,
        publicUrl: buildPublicUrl(publicBaseUrl, key),
        via: 'proxy',
      });
    }

    // 2. JSON gövdeli işlemler: upload (base64), delete veya presign (keys)
    const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') {
      return jsonResponse({ error: 'Geçersiz JSON gövdesi.' }, 400);
    }

    if (body.action === 'upload') {
      const key = sanitizeObjectKey(body.key);
      const base64 = typeof body.base64 === 'string' ? body.base64 : '';
      if (!key || !base64) {
        return jsonResponse({ error: 'Proxy yükleme için "key" ve "base64" zorunludur.' }, 400);
      }

      const resolvedContentType =
        typeof body.contentType === 'string' && body.contentType.trim()
          ? body.contentType.trim()
          : 'application/octet-stream';
      const bytes = decodeBase64ToBytes(base64);

      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: bytes,
          ContentType: resolvedContentType,
          CacheControl: 'public, max-age=31536000, immutable',
        })
      );

      return jsonResponse({
        ok: true,
        key,
        publicUrl: buildPublicUrl(publicBaseUrl, key),
        via: 'proxy-json',
      });
    }

    if (body.action === 'delete') {
      const key = sanitizeObjectKey(body.key);
      if (!key) {
        return jsonResponse({ error: 'Silme işlemi için geçerli "key" zorunludur.' }, 400);
      }

      await s3.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );

      return jsonResponse({ ok: true, key });
    }

    // 3. Varsayılan: Toplu Presigned PUT URL üretimi
    const rawKeys = Array.isArray(body.keys) ? body.keys : [];
    const cleanKeys = rawKeys
      .map((item) => sanitizeObjectKey(item))
      .filter((item): item is string => Boolean(item));

    if (cleanKeys.length === 0) {
      return jsonResponse({ urls: [], bucket, endpoint });
    }

    if (cleanKeys.length > MAX_SIGN_KEYS) {
      return jsonResponse(
        { error: `Tek istekte en fazla ${MAX_SIGN_KEYS} dosya imzalanabilir.` },
        400
      );
    }

    const resolvedContentType =
      typeof body.contentType === 'string' && body.contentType.trim()
        ? body.contentType.trim()
        : 'image/webp';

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

    return jsonResponse({ urls });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Bilinmeyen R2 hatası';
    console.error('[r2-sign] error:', err);
    return jsonResponse(
      {
        error: message,
      },
      500
    );
  }
});
