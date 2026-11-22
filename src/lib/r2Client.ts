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

const SIGN_BATCH_SIZE = 50;
const MAX_PUT_RETRIES = 2;

export function extractR2KeyFromUrl(url: string | undefined | null): string | null {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (!host.endsWith('.r2.dev') && !host.endsWith('.r2.cloudflarestorage.com')) {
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

  for (let i = 0; i < keys.length; i += SIGN_BATCH_SIZE) {
    const chunk = keys.slice(i, i + SIGN_BATCH_SIZE);
    const { data, error } = await supabase.functions.invoke<R2SignResponse>('r2-sign', {
      body: {
        keys: chunk,
        contentType,
      },
    });

    if (error) {
      throw new Error(`R2 imzalı URL alınamadı: ${error.message}`);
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
  contentType = 'image/jpeg'
): Promise<void> {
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
    } catch (err) {
      lastError = err;
    }

    if (attempt < MAX_PUT_RETRIES) {
      await new Promise((resolve) => setTimeout(resolve, 450 * (attempt + 1)));
    }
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
  const signedMap = await requestR2SignedUrls([key], contentType);
  const signed = signedMap.get(key);
  if (!signed) {
    throw new Error('R2 yükleme adresi oluşturulamadı.');
  }
  await uploadBlobToR2(signed.uploadUrl, blob, contentType);
  return signed.publicUrl;
}

export async function deleteR2Keys(keys: string[], concurrency = 5): Promise<{
  deleted: number;
  failed: number;
}> {
  const uniqueKeys = Array.from(new Set(keys.map((k) => k.trim()).filter(Boolean)));
  if (uniqueKeys.length === 0) return { deleted: 0, failed: 0 };

  let deleted = 0;
  let failed = 0;
  let cursor = 0;

  const worker = async () => {
    while (cursor < uniqueKeys.length) {
      const idx = cursor++;
      const key = uniqueKeys[idx];
      try {
        const { error } = await supabase.functions.invoke('r2-sign', {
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
