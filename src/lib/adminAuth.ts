const ADMIN_CRED_KEY = 'cegaajans_admin_cred_v2';
const ADMIN_SESSION_KEY = 'cegaajans_admin_session_v2';

const DEFAULT_USERNAME = 'TANDO-CEGA';
const DEFAULT_PASSWORD_PARTS = ['Tan99', 'Cega66'];
const HASH_SALT = 'cegaajans-studio-auth-v2::';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export interface AdminSession {
  username: string;
  issuedAt: number;
  expiresAt: number;
}

interface StoredAdminCred {
  username: string;
  passwordHash: string;
  updatedAt: number;
}

function getDefaultPassword(): string {
  return DEFAULT_PASSWORD_PARTS.join('');
}

async function hashSecret(value: string): Promise<string> {
  const input = `${HASH_SALT}${value}`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoded = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Deterministic non-crypto fallback for restricted contexts
  let h1 = 0xdeadbeef ^ input.length;
  let h2 = 0x41c6ce57 ^ input.length;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

function loadStoredCred(): StoredAdminCred | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ADMIN_CRED_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAdminCred>;
    if (
      typeof parsed.username === 'string' &&
      parsed.username.trim().length > 0 &&
      typeof parsed.passwordHash === 'string' &&
      parsed.passwordHash.length > 0
    ) {
      return {
        username: parsed.username,
        passwordHash: parsed.passwordHash,
        updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
      };
    }
    return null;
  } catch {
    return null;
  }
}

export function getAdminSession(): AdminSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AdminSession>;
    if (
      typeof parsed.username === 'string' &&
      typeof parsed.expiresAt === 'number' &&
      parsed.expiresAt > Date.now()
    ) {
      return {
        username: parsed.username,
        issuedAt: typeof parsed.issuedAt === 'number' ? parsed.issuedAt : Date.now(),
        expiresAt: parsed.expiresAt,
      };
    }
    localStorage.removeItem(ADMIN_SESSION_KEY);
    return null;
  } catch {
    return null;
  }
}

export function clearAdminSession(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(ADMIN_SESSION_KEY);
  } catch {
    // Ignore storage failures
  }
}

export async function loginAdmin(
  usernameInput: string,
  passwordInput: string
): Promise<{ ok: boolean; session?: AdminSession; error?: string }> {
  const username = usernameInput.trim();
  const password = passwordInput.trim();

  if (!username || !password) {
    return { ok: false, error: 'Lütfen kullanıcı adı ve şifre alanlarını doldurun.' };
  }

  const stored = loadStoredCred();
  const expectedUsername = stored ? stored.username : DEFAULT_USERNAME;

  if (username.toUpperCase() !== expectedUsername.toUpperCase()) {
    return { ok: false, error: 'Kullanıcı adı veya şifre hatalı.' };
  }

  const candidateHash = await hashSecret(password);
  const expectedHash = stored ? stored.passwordHash : await hashSecret(getDefaultPassword());

  if (candidateHash !== expectedHash) {
    return { ok: false, error: 'Kullanıcı adı veya şifre hatalı.' };
  }

  const now = Date.now();
  const session: AdminSession = {
    username: expectedUsername,
    issuedAt: now,
    expiresAt: now + SESSION_TTL_MS,
  };

  try {
    localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Keep session in memory if storage fails
  }

  return { ok: true, session };
}

export async function changeAdminPassword(
  currentPasswordInput: string,
  newPasswordInput: string,
  confirmPasswordInput: string
): Promise<{ ok: boolean; error?: string }> {
  const currentPassword = currentPasswordInput.trim();
  const newPassword = newPasswordInput.trim();
  const confirmPassword = confirmPasswordInput.trim();

  if (!currentPassword || !newPassword) {
    return { ok: false, error: 'Mevcut şifre ve yeni şifre zorunludur.' };
  }

  if (newPassword.length < 6) {
    return { ok: false, error: 'Yeni şifre en az 6 karakter olmalıdır.' };
  }

  if (newPassword !== confirmPassword) {
    return { ok: false, error: 'Yeni şifre ve tekrar alanı eşleşmiyor.' };
  }

  const stored = loadStoredCred();
  const expectedUsername = stored ? stored.username : DEFAULT_USERNAME;
  const expectedHash = stored ? stored.passwordHash : await hashSecret(getDefaultPassword());
  const currentHash = await hashSecret(currentPassword);

  if (currentHash !== expectedHash) {
    return { ok: false, error: 'Mevcut şifre hatalı.' };
  }

  const nextHash = await hashSecret(newPassword);
  const nextCred: StoredAdminCred = {
    username: expectedUsername,
    passwordHash: nextHash,
    updatedAt: Date.now(),
  };

  try {
    localStorage.setItem(ADMIN_CRED_KEY, JSON.stringify(nextCred));
    return { ok: true };
  } catch {
    return { ok: false, error: 'Tarayıcı depolama alanına şifre kaydedilemedi.' };
  }
}
