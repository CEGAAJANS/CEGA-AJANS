import { createClient } from '@supabase/supabase-js';

const ref = 'vgnwzczkskytuozuducz';
export const supabase = createClient(
  'https://' + ref + '.supabase.co',
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InZnbnd6Y3prc2t5dHVvenVkdWN6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUyNDQ0MzgsImV4cCI6MjExMDgyMDQzOH0.oTa1ODNgDTfT2GBcZNgBR4Ep_d_N_BEQUq5RQws7QUo'
);

const SUPABASE_QUOTA_COOLDOWN_MS = 5 * 60 * 1000;
let quotaRestrictedUntilMs = 0;
let quotaWarnedForWindow = false;

export class SupabaseQuotaError extends Error {
  readonly isQuotaError = true;
  constructor(message = getSupabaseQuotaErrorMessage()) {
    super(message);
    this.name = 'SupabaseQuotaError';
  }
}

export function getSupabaseQuotaErrorMessage(): string {
  return 'Supabase proje egress (trafik) kotası aşıldı. Önbellekteki veriler gösteriliyor; canlı veritabanı erişimini açmak için Supabase Dashboard üzerinden harcama limitini kaldırın veya planı güncelleyin.';
}

function extractErrorText(error: unknown): string {
  if (!error) return '';
  if (typeof error === 'string') return error;
  if (error instanceof Error) return `${error.name} ${error.message}`;
  if (typeof error === 'object') {
    const obj = error as Record<string, unknown>;
    return [obj.code, obj.message, obj.details, obj.hint, obj.error_description]
      .filter((v): v is string => typeof v === 'string' && v.length > 0)
      .join(' ');
  }
  return String(error);
}

export function isSupabaseQuotaError(error: unknown): boolean {
  if (!error) return false;
  if (error instanceof SupabaseQuotaError) return true;
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { isQuotaError?: unknown }).isQuotaError === true
  ) {
    return true;
  }
  const text = extractErrorText(error).toLowerCase();
  return (
    text.includes('exceed_egress_quota') ||
    text.includes('exceed_cached_egress_quota') ||
    text.includes('restricted due to the following violations') ||
    text.includes('service for this project is restricted') ||
    text.includes('remove spend caps')
  );
}

export function reportSupabaseQuotaExceeded(context?: string): void {
  const now = Date.now();
  if (now >= quotaRestrictedUntilMs) {
    quotaWarnedForWindow = false;
  }
  quotaRestrictedUntilMs = now + SUPABASE_QUOTA_COOLDOWN_MS;
  if (!quotaWarnedForWindow) {
    quotaWarnedForWindow = true;
    const prefix = context ? `[Supabase ${context}]` : '[Supabase]';
    console.warn(`${prefix} ${getSupabaseQuotaErrorMessage()}`);
  }
}

export function isSupabaseQuotaCoolingDown(): boolean {
  return Date.now() < quotaRestrictedUntilMs;
}

export function resetSupabaseQuotaCooldown(): void {
  quotaRestrictedUntilMs = 0;
  quotaWarnedForWindow = false;
}

