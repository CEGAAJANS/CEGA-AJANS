import type { Session, User } from '@supabase/supabase-js';
import { supabase } from './supabaseClient';

export interface AdminSession {
  userId: string;
  email: string;
  username: string;
  role: string;
  issuedAt: number;
  expiresAt: number;
}

type SessionListener = (session: AdminSession | null) => void;

let currentAdminSession: AdminSession | null = null;
const sessionListeners = new Set<SessionListener>();
let authListenerInitialized = false;

function notifySessionListeners(next: AdminSession | null): void {
  currentAdminSession = next;
  for (const cb of sessionListeners) {
    try {
      cb(next);
    } catch {
      // Ignore subscriber UI errors
    }
  }
}

function mapSupabaseSession(sbSession: Session, role = 'admin'): AdminSession {
  const email = (sbSession.user?.email || '').trim();
  const expiresAtMs =
    typeof sbSession.expires_at === 'number'
      ? sbSession.expires_at * 1000
      : Date.now() + 60 * 60 * 1000;

  return {
    userId: sbSession.user.id,
    email,
    username: email,
    role,
    issuedAt: Date.now(),
    expiresAt: expiresAtMs,
  };
}

function isMissingAdminUsersTableError(err: { code?: string; message?: string } | null | undefined): boolean {
  if (!err) return false;
  const code = (err.code || '').toUpperCase();
  const msg = (err.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    (msg.includes('admin_users') && (msg.includes('does not exist') || msg.includes('could not find')))
  );
}

async function verifyAdminAllowlist(user: User | null | undefined): Promise<{
  allowed: boolean;
  role: string;
  schemaMissing?: boolean;
}> {
  const email = (user?.email || '').trim().toLowerCase();
  if (!user?.id || !email) {
    return { allowed: false, role: 'guest' };
  }

  const { data, error } = await supabase
    .from('admin_users')
    .select('email, role')
    .ilike('email', email)
    .maybeSingle();

  if (error) {
    if (isMissingAdminUsersTableError(error)) {
      return { allowed: false, role: 'guest', schemaMissing: true };
    }
    return { allowed: false, role: 'guest' };
  }

  if (!data || !data.email) {
    return { allowed: false, role: 'guest' };
  }

  return {
    allowed: true,
    role: typeof data.role === 'string' && data.role.trim() ? data.role.trim() : 'admin',
  };
}

function translateAuthError(message: string): string {
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials')) {
    return 'E-posta adresi veya şifre hatalı.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Bu e-posta adresi henüz onaylanmamış. Supabase Auth panelinden kullanıcıyı onaylayın.';
  }
  if (lower.includes('too many requests') || lower.includes('rate limit')) {
    return 'Çok fazla deneme yapıldı. Lütfen birkaç dakika bekleyip tekrar deneyin.';
  }
  if (lower.includes('password should be at least') || lower.includes('weak password')) {
    return 'Şifre güvenlik kurallarına uymuyor (en az 8 karakter olmalı).';
  }
  if (lower.includes('same password')) {
    return 'Yeni şifre mevcut şifrenizle aynı olamaz.';
  }
  return message;
}

export function initAdminAuthListener(onRecoveryDetected?: () => void): () => void {
  if (authListenerInitialized) {
    return () => {};
  }
  authListenerInitialized = true;

  const { data } = supabase.auth.onAuthStateChange((event, sbSession) => {
    if (event === 'PASSWORD_RECOVERY') {
      onRecoveryDetected?.();
    }
    if (event === 'SIGNED_OUT' || !sbSession) {
      notifySessionListeners(null);
      return;
    }
    if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
      void verifyAdminAllowlist(sbSession.user).then((check) => {
        if (check.allowed) {
          notifySessionListeners(mapSupabaseSession(sbSession, check.role));
        } else {
          notifySessionListeners(null);
        }
      });
    }
  });

  return () => {
    authListenerInitialized = false;
    data.subscription.unsubscribe();
  };
}

export function subscribeAdminSession(listener: SessionListener): () => void {
  sessionListeners.add(listener);
  return () => {
    sessionListeners.delete(listener);
  };
}

export function getAdminSession(): AdminSession | null {
  if (currentAdminSession && currentAdminSession.expiresAt <= Date.now()) {
    currentAdminSession = null;
  }
  return currentAdminSession;
}

export async function restoreAdminSession(): Promise<AdminSession | null> {
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error || !data.session?.user) {
      notifySessionListeners(null);
      return null;
    }

    const check = await verifyAdminAllowlist(data.session.user);
    if (!check.allowed) {
      await supabase.auth.signOut().catch(() => {});
      notifySessionListeners(null);
      return null;
    }

    const mapped = mapSupabaseSession(data.session, check.role);
    notifySessionListeners(mapped);
    return mapped;
  } catch {
    notifySessionListeners(null);
    return null;
  }
}

export async function clearAdminSession(): Promise<void> {
  try {
    await supabase.auth.signOut();
  } catch {
    // Ignore sign-out errors
  } finally {
    notifySessionListeners(null);
  }
}

export async function loginAdmin(
  emailInput: string,
  passwordInput: string
): Promise<{
  ok: boolean;
  session?: AdminSession;
  error?: string;
  schemaMissing?: boolean;
}> {
  const email = emailInput.trim().toLowerCase();
  const password = passwordInput;

  if (!email || !password) {
    return { ok: false, error: 'Lütfen yönetici e-posta adresi ve şifrenizi girin.' };
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Lütfen geçerli bir e-posta adresi girin.' };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.session || !data.user) {
    return {
      ok: false,
      error: translateAuthError(error?.message || 'Giriş doğrulanamadı.'),
    };
  }

  const check = await verifyAdminAllowlist(data.user);
  if (!check.allowed) {
    await supabase.auth.signOut().catch(() => {});
    notifySessionListeners(null);
    if (check.schemaMissing) {
      return {
        ok: false,
        schemaMissing: true,
        error:
          'Sunucu yetkilendirme tablosu (admin_users) henüz kurulmamış. Aşağıdaki güvenlik SQL kodunu Supabase SQL Editor’de çalıştırın.',
      };
    }
    return {
      ok: false,
      error: 'Bu e-posta adresinin yönetim paneli yetkisi bulunmuyor.',
    };
  }

  const mapped = mapSupabaseSession(data.session, check.role);
  notifySessionListeners(mapped);
  return { ok: true, session: mapped };
}

export async function changeAdminPassword(
  currentPasswordInput: string,
  newPasswordInput: string,
  confirmPasswordInput: string
): Promise<{ ok: boolean; error?: string }> {
  const active = getAdminSession();
  if (!active?.email) {
    return { ok: false, error: 'Aktif yönetici oturumu bulunamadı.' };
  }

  const currentPassword = currentPasswordInput;
  const newPassword = newPasswordInput;
  const confirmPassword = confirmPasswordInput;

  if (!currentPassword || !newPassword) {
    return { ok: false, error: 'Mevcut şifre ve yeni şifre zorunludur.' };
  }

  if (newPassword.length < 8) {
    return { ok: false, error: 'Yeni şifre en az 8 karakter olmalıdır.' };
  }

  if (newPassword !== confirmPassword) {
    return { ok: false, error: 'Yeni şifre ve tekrar alanı eşleşmiyor.' };
  }

  // Sunucu tarafında mevcut şifreyi yeniden doğrula
  const { error: verifyErr } = await supabase.auth.signInWithPassword({
    email: active.email,
    password: currentPassword,
  });

  if (verifyErr) {
    return { ok: false, error: 'Mevcut şifre hatalı.' };
  }

  const { error: updateErr } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (updateErr) {
    return { ok: false, error: translateAuthError(updateErr.message) };
  }

  return { ok: true };
}

export async function sendAdminPasswordReset(
  emailInput: string
): Promise<{ ok: boolean; error?: string }> {
  const email = emailInput.trim().toLowerCase();
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: 'Şifre sıfırlama bağlantısı için geçerli e-posta adresini girin.' };
  }

  const redirectTo =
    typeof window !== 'undefined' ? `${window.location.origin}/admin` : undefined;

  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) {
    return { ok: false, error: translateAuthError(error.message) };
  }

  return { ok: true };
}

export async function completePasswordRecovery(
  newPasswordInput: string,
  confirmPasswordInput: string
): Promise<{ ok: boolean; error?: string }> {
  if (newPasswordInput.length < 8) {
    return { ok: false, error: 'Yeni şifre en az 8 karakter olmalıdır.' };
  }
  if (newPasswordInput !== confirmPasswordInput) {
    return { ok: false, error: 'Yeni şifre ve tekrar alanı eşleşmiyor.' };
  }

  const { error } = await supabase.auth.updateUser({ password: newPasswordInput });
  if (error) {
    return { ok: false, error: translateAuthError(error.message) };
  }

  await restoreAdminSession();
  return { ok: true };
}
