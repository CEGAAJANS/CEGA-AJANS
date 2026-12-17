import { supabase } from './supabaseClient';

export interface R2SignedUrlEntry {
  key: string;
  uploadUrl: string;
  publicUrl: string;
}

interface R2SignResponse {
  urls?: R2SignedUrlEntry[];
  error?: string;
}

interface R2ProxyUploadResponse {
  ok?: boolean;
  key?: string;
  publicUrl?: string;
  urls?: R2SignedUrlEntry[];
  error?: string;
}

const SIGN_BATCH_SIZE = 50;
const MAX_PUT_RETRIES = 1;

// Doğrudan tarayıcı PUT isteği TLS/CORS nedeniyle başarısız olursa ve Edge Proxy başarılı
// olursa aynı oturumdaki kalan fotoğraflar gereksiz "Failed to fetch" beklemeden Proxy kullanır.
let useProxyFallbackForSession = false;

async function getAdminAuthHeaders(): Promise<Record<string, string>> {
  const { data, error } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (error || !accessToken) {
    throw new Error('Yönetici oturumunuz doğrulanamadı. Lütfen yönetim panelinden tekrar giriş yapın.');
  }
  return {
    Authorization: `Bearer ${accessToken}`,
  };
}

function isNetworkOrCorsFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return (
    err.name === 'TypeError' ||
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('load failed') ||
    msg.includes('cors') ||
    msg.includes('ssl')
  );
}

async function extractInvokeErrorMessage(error: unknown): Promise<string> {
  if (!error || typeof error !== 'object') return 'Bilinmeyen sunucu hatası';
  const errObj = error as { message?: string; context?: Response };
  if (errObj.context && typeof errObj.context.text === 'function') {
    try {
      const raw = await errObj.context.clone().text();
      if (raw) {
        try {
          const parsed = JSON.parse(raw) as { error?: string; message?: string };
          if (parsed?.error) return parsed.error;
          if (parsed?.message) return parsed.message;
        } catch {
          return raw.slice(0, 220);
        }
      }
    } catch {
      // ignore body read failure
    }
  }
  return errObj.message || 'Edge Function hatası';
}

export async function uploadViaEdgeProxy(
  key: string,
  blob: Blob,
  contentType = 'image/jpeg'
): Promise<string> {
  const authHeaders = await getAdminAuthHeaders();
  const formData = new FormData();
  formData.append('action', 'upload');
  formData.append('key', key);
  formData.append('contentType', contentType);
  const ext =
    contentType === 'image/webp'
      ? 'webp'
      : contentType === 'image/png'
        ? 'png'
        : 'jpg';
  const filename = key.split('/').pop() || `upload.${ext}`;
  formData.append('file', blob, filename);

  const { data, error } = await supabase.functions.invoke<R2ProxyUploadResponse>('r2-sign', {
    headers: authHeaders,
    body: formData,
  });

  if (error) {
    const detail = await extractInvokeErrorMessage(error);
    throw new Error(`R2 proxy yüklemesi başarısız: ${detail}`);
  }

  // Eski r2-sign sürümü deploy edilmişse formData'yı tanımaz ve { urls: [] } döner.
  if (data && Array.isArray(data.urls) && data.urls.length === 0 && !data.ok) {
    throw new Error(
      'R2 doğrudan bağlantı (TLS/CORS) engellendi ve Supabase "r2-sign" fonksiyonu henüz güncel sürümle yayınlanmamış. Lütfen supabase/functions/r2-sign/index.ts kodunu Supabase Edge Functions bölümünde deploy edin.'
    );
  }

  if (data?.error) {
    throw new Error(`R2 yükleme hatası: ${data.error}`);
  }

  if (!data?.ok || !data?.publicUrl) {
    throw new Error('R2 proxy yüklemesi geçersiz yanıt döndürdü.');
  }

  return data.publicUrl;
}

export function extractR2KeyFromUrl(url: string | undefined | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const isR2Host =
      host.endsWith('.r2.dev') ||
      host.endsWith('.r2.cloudflarestorage.com') ||
      host === 'media.cegaajansphoto.com' ||
      host === 'cdn.cegaajansphoto.com';
    if (!isR2Host) {
      return null;
    }
    const key = decodeURIComponent(parsed.pathname.replace(/^\/+/, ''));
    return key.length > 0 ? key : null;
  } catch {
    return null;
  }
}

export async function requestR2SignedUrls(
  keys: string[],
  contentType = 'image/jpeg'
): Promise<Map<string, R2SignedUrlEntry>> {
  const resultMap = new Map<string, R2SignedUrlEntry>();
  if (keys.length === 0) return resultMap;

  const authHeaders = await getAdminAuthHeaders();

  for (let i = 0; i < keys.length; i += SIGN_BATCH_SIZE) {
    const chunk = keys.slice(i, i + SIGN_BATCH_SIZE);
    const { data, error } = await supabase.functions.invoke<R2SignResponse>('r2-sign', {
      headers: authHeaders,
      body: {
        keys: chunk,
        contentType,
      },
    });

    if (error) {
      const detail = await extractInvokeErrorMessage(error);
      throw new Error(`R2 imzalı URL alınamadı: ${detail}`);
    }

    if (data?.error) {
      throw new Error(`R2 imzalama hatası: ${data.error}`);
    }

    const urls = Array.isArray(data?.urls) ? data.urls : [];
    for (const entry of urls) {
      if (entry && entry.key && entry.uploadUrl && entry.publicUrl) {
        resultMap.set(entry.key, entry);
      }
    }
  }

  return resultMap;
}

export async function uploadBlobToR2(
  uploadUrl: string,
  blob: Blob,
  contentType = 'image/jpeg',
  key?: string
): Promise<void> {
  if (useProxyFallbackForSession && key) {
    await uploadViaEdgeProxy(key, blob, contentType);
    return;
  }

  let lastError: unknown = null;

  for (let attempt = 0; attempt <= MAX_PUT_RETRIES; attempt++) {
    try {
      const res = await fetch(uploadUrl, {
        method: 'PUT',
        headers: {
          'Content-Type': contentType,
        },
        body: blob,
      });

      if (res.ok) {
        return;
      }

      const errBody = await res.text().catch(() => '');
      lastError = new Error(`R2 yükleme hatası (HTTP ${res.status}): ${errBody.slice(0, 160)}`);
      // Eski/imza uyumsuzluğu veya R2 preflight 403/400 durumunda varsa proxy dene
      if (key && (res.status === 400 || res.status === 403)) {
        break;
      }
    } catch (err) {
      lastError = err;
      // Ağ / CORS / SSL (Failed to fetch) hatasında beklemeden Edge Proxy yedeğine geç
      if (key && isNetworkOrCorsFetchError(err)) {
        break;
      }
    }

    if (attempt < MAX_PUT_RETRIES) {
      await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
    }
  }

  if (key && (isNetworkOrCorsFetchError(lastError) || lastError instanceof Error)) {
    await uploadViaEdgeProxy(key, blob, contentType);
    useProxyFallbackForSession = true;
    return;
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Cloudflare R2 yüklemesi sırasında ağ hatası oluştu.');
}

export async function uploadSingleFileToR2(
  key: string,
  blob: Blob,
  contentType = 'image/jpeg'
): Promise<string> {
  if (useProxyFallbackForSession) {
    return uploadViaEdgeProxy(key, blob, contentType);
  }

  const signedMap = await requestR2SignedUrls([key], contentType);
  const signed = signedMap.get(key);
  if (!signed) {
    return uploadViaEdgeProxy(key, blob, contentType);
  }
  await uploadBlobToR2(signed.uploadUrl, blob, contentType, key);
  return signed.publicUrl;
}

export async function deleteR2Keys(keys: string[], concurrency = 5): Promise<{
  deleted: number;
  failed: number;
}> {
  const uniqueKeys = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
  if (uniqueKeys.length === 0) return { deleted: 0, failed: 0 };

  const authHeaders = await getAdminAuthHeaders();
  let deleted = 0;
  let failed = 0;
  let cursor = 0;

  const worker = async () => {
    while (cursor < uniqueKeys.length) {
      const idx = cursor++;
      const key = uniqueKeys[idx];
      try {
        const { error } = await supabase.functions.invoke('r2-sign', {
          headers: authHeaders,
          body: { action: 'delete', key },
        });
        if (error) {
          failed += 1;
        } else {
          deleted += 1;
        }
      } catch {
        failed += 1;
      }
    }
  };

  const workers = Array.from({ length: Math.min(concurrency, uniqueKeys.length) }, () => worker());
  await Promise.all(workers);

  return { deleted, failed };
}

export async function runWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  handler: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;

  const worker = async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await handler(items[idx], idx);
    }
  };

  const workerCount = Math.max(1, Math.min(concurrency, items.length));
  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  return results;
}
