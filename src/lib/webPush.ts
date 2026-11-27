import { supabase } from './supabaseClient';
import { getSupabaseConnectionConfig } from '../data/supabaseMatches';
import { LANGUAGE_STORAGE_KEY } from './i18n';
import { normalizeFavoriteTeamName } from '../utils/favoriteTeam';

interface SyncDesiredState {
  allMatchesEnabled: boolean;
  manualMatchIds: string[];
  favoriteTeam: string | null;
}

const VAPID_CACHE_KEY = 'cegaajans_vapid_public_key_v1';

let initPromise: Promise<boolean> | null = null;
let cachedVapidPublicKey: string | null = null;
let syncQueuePromise: Promise<boolean> = Promise.resolve(false);

const desiredState: SyncDesiredState = {
  allMatchesEnabled: false,
  manualMatchIds: [],
  favoriteTeam: null,
};

function hydrateDesiredStateFromStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const rawAll =
      window.localStorage.getItem('cegaajans_all_match_notifications') ??
      window.localStorage.getItem('cegaajans_all_match_notifications_v1');
    if (rawAll === '1' || rawAll === 'true') {
      desiredState.allMatchesEnabled = true;
    }
    const rawFav = window.localStorage.getItem('cegaajans_favorite_team_v1');
    if (rawFav && rawFav.trim()) {
      desiredState.favoriteTeam = rawFav.trim();
    }
    const rawRem = window.localStorage.getItem('cegaajans_match_reminders_v2');
    if (rawRem) {
      const parsed = JSON.parse(rawRem) as Array<{
        matchId?: string;
        source?: string;
        finishedNotified?: boolean;
      }>;
      if (Array.isArray(parsed)) {
        const manualIds = parsed
          .filter((r) => r && r.matchId && !r.finishedNotified && (!r.source || r.source === 'manual'))
          .map((r) => String(r.matchId));
        if (manualIds.length > 0) {
          desiredState.manualMatchIds = Array.from(new Set(manualIds)).slice(-200);
        }
      }
    }
  } catch {
    // Ignore storage read errors
  }
}

hydrateDesiredStateFromStorage();

function withTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = window.setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallback);
      }
    }, ms);

    promise
      .then((value) => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(value);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          window.clearTimeout(timer);
          resolve(fallback);
        }
      });
  });
}

function getCurrentLanguage(): 'tr' | 'en' {
  if (typeof window === 'undefined') return 'tr';
  try {
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY) === 'en' ? 'en' : 'tr';
  } catch {
    return 'tr';
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String.trim() + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) {
    bin += String.fromCharCode(bytes[i]);
  }
  return window.btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return (
    /iPad|iPhone|iPod/.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

export function isStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

async function fetchVapidPublicKey(forceRefresh = false): Promise<string | null> {
  if (typeof window === 'undefined') return null;
  if (!forceRefresh && cachedVapidPublicKey) {
    return cachedVapidPublicKey;
  }

  try {
    const { data, error } = await supabase
      .from('push_config')
      .select('vapid_public_key')
      .eq('id', 'default')
      .maybeSingle();

    if (!error && data && typeof data.vapid_public_key === 'string' && data.vapid_public_key.trim()) {
      cachedVapidPublicKey = data.vapid_public_key.trim();
      try {
        window.localStorage.setItem(VAPID_CACHE_KEY, cachedVapidPublicKey);
      } catch {
        // Ignore storage write errors
      }
      return cachedVapidPublicKey;
    }
  } catch {
    // Fall back to Edge Function bootstrap
  }

  const conn = getSupabaseConnectionConfig();
  if (conn) {
    try {
      const res = await withTimeout(
        fetch(`${conn.url}/functions/v1/ktff-sync?mode=vapid-key`, {
          method: 'GET',
          headers: {
            apikey: conn.anonKey,
            Authorization: `Bearer ${conn.anonKey}`,
          },
        }),
        7000,
        null
      );
      if (res && res.ok) {
        const json = (await res.json()) as { ok?: boolean; vapidPublicKey?: string };
        if (json?.ok && typeof json.vapidPublicKey === 'string' && json.vapidPublicKey.trim()) {
          cachedVapidPublicKey = json.vapidPublicKey.trim();
          try {
            window.localStorage.setItem(VAPID_CACHE_KEY, cachedVapidPublicKey);
          } catch {
            // Ignore storage write errors
          }
          return cachedVapidPublicKey;
        }
      }
    } catch {
      // Fall through to cache
    }
  }

  try {
    const stored = window.localStorage.getItem(VAPID_CACHE_KEY);
    if (stored && stored.trim()) {
      cachedVapidPublicKey = stored.trim();
      return cachedVapidPublicKey;
    }
  } catch {
    // Ignore storage read errors
  }

  return null;
}

async function getReadyServiceWorkerRegistration(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const existing = await navigator.serviceWorker.getRegistration('/');
    if (!existing) {
      await navigator.serviceWorker.register('/service-worker.js', { updateViaCache: 'none' });
    }
    const ready = await withTimeout(navigator.serviceWorker.ready, 7000, null);
    return ready;
  } catch {
    return null;
  }
}

async function ensureNativePushSubscription(): Promise<{
  endpoint: string;
  p256dh: string;
  auth: string;
} | null> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return null;
  if (Notification.permission !== 'granted') return null;

  const reg = await getReadyServiceWorkerRegistration();
  if (!reg || !('pushManager' in reg)) return null;

  const vapidPublicKey = await fetchVapidPublicKey();
  if (!vapidPublicKey) return null;

  try {
    let sub = await reg.pushManager.getSubscription();

    // If an old/mismatched subscription (e.g. legacy OneSignal key) exists, replace it cleanly
    if (sub) {
      const existingAppKey = arrayBufferToBase64Url(sub.options?.applicationServerKey ?? null);
      if (existingAppKey && existingAppKey !== vapidPublicKey) {
        await sub.unsubscribe().catch(() => false);
        sub = null;
      }
    }

    if (!sub) {
      const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
      try {
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey,
        });
      } catch (err) {
        const errName = err instanceof Error ? err.name : '';
        if (errName === 'InvalidStateError') {
          const stale = await reg.pushManager.getSubscription();
          if (stale) {
            await stale.unsubscribe().catch(() => false);
          }
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey,
          });
        } else {
          throw err;
        }
      }
    }

    const endpoint = sub?.endpoint?.trim() || '';
    const p256dh = arrayBufferToBase64Url(sub.getKey('p256dh'));
    const auth = arrayBufferToBase64Url(sub.getKey('auth'));
    if (!endpoint || !p256dh || !auth) return null;

    return { endpoint, p256dh, auth };
  } catch (err) {
    console.warn('[WebPush] Abonelik oluşturulamadı:', err);
    return null;
  }
}

async function applyDesiredStateToServer(): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  const subKeys = await ensureNativePushSubscription();
  if (!subKeys) return false;

  const normFav = desiredState.favoriteTeam
    ? normalizeFavoriteTeamName(desiredState.favoriteTeam)
    : '';
  const matchIds = Array.from(new Set(desiredState.manualMatchIds.filter(Boolean))).slice(-200);

  try {
    const { error } = await supabase.rpc('upsert_web_push_subscription', {
      p_endpoint: subKeys.endpoint,
      p_p256dh: subKeys.p256dh,
      p_auth: subKeys.auth,
      p_all_matches: desiredState.allMatchesEnabled,
      p_favorite_team: normFav || null,
      p_match_ids: matchIds,
      p_lang: getCurrentLanguage(),
    });
    if (error) {
      console.warn('[WebPush] Supabase abonelik kaydı hatası:', error.message);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function flushDesiredPushState(): Promise<boolean> {
  syncQueuePromise = syncQueuePromise
    .then(() => applyDesiredStateToServer())
    .catch(() => false);
  return syncQueuePromise;
}

export async function initWebPush(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (initPromise) return initPromise;

  initPromise = withTimeout(
    (async () => {
      const reg = await getReadyServiceWorkerRegistration();
      if (!reg) return false;
      await fetchVapidPublicKey();
      return true;
    })(),
    7000,
    false
  ).then((ok) => {
    if (!ok) initPromise = null;
    return ok;
  });

  return initPromise;
}

/**
 * Triggers native Notification.requestPermission() synchronously inside the user gesture
 * (required by iOS Safari Home Screen PWAs) and creates the W3C PushSubscription immediately.
 */
export function requestNotificationPermissionNow(): Promise<{
  permission: NotificationPermission | 'unsupported';
  granted: boolean;
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return Promise.resolve({ permission: 'unsupported', granted: false });
  }

  let gesturePromise: Promise<NotificationPermission>;
  if (Notification.permission === 'granted') {
    gesturePromise = Promise.resolve('granted');
  } else if (Notification.permission === 'denied') {
    gesturePromise = Promise.resolve('denied');
  } else {
    try {
      gesturePromise = Promise.resolve(Notification.requestPermission()).catch(
        () => Notification.permission
      );
    } catch {
      gesturePromise = Promise.resolve(Notification.permission);
    }
  }

  return (async () => {
    const status = await withTimeout(gesturePromise, 15_000, 'default' as NotificationPermission);
    const granted = status === 'granted' || Notification.permission === 'granted';
    if (granted) {
      await ensureNativePushSubscription();
    }
    return {
      permission: granted ? 'granted' : Notification.permission,
      granted,
    };
  })();
}

export async function subscribeToMatchPush(
  matchId: string,
  manualMatchIds?: string[]
): Promise<{
  ok: boolean;
  permissionGranted: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}> {
  if (typeof window === 'undefined') {
    return {
      ok: false,
      permissionGranted: false,
      permission: 'unsupported',
      subscribed: false,
    };
  }

  const nextManual = manualMatchIds
    ? Array.from(new Set([...manualMatchIds, matchId].filter(Boolean)))
    : Array.from(new Set([...desiredState.manualMatchIds, matchId].filter(Boolean)));
  desiredState.manualMatchIds = nextManual.slice(-200);

  const permResult = await requestNotificationPermissionNow();
  let subscribed = false;
  if (permResult.granted) {
    subscribed = await flushDesiredPushState();
  }

  return {
    ok: permResult.granted || subscribed,
    permissionGranted: permResult.granted,
    permission: permResult.permission,
    subscribed,
  };
}

export async function unsubscribeFromMatchPush(
  matchId: string,
  manualMatchIds?: string[]
): Promise<void> {
  if (typeof window === 'undefined') return;
  desiredState.manualMatchIds = (
    manualMatchIds ?? desiredState.manualMatchIds.filter((id) => id !== matchId)
  )
    .filter((id) => id && id !== matchId)
    .slice(-200);
  await flushDesiredPushState();
}

export async function subscribeToAllMatchesPush(_matchIds: string[]): Promise<{
  ok: boolean;
  permissionGranted: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}> {
  if (typeof window === 'undefined') {
    return {
      ok: false,
      permissionGranted: false,
      permission: 'unsupported',
      subscribed: false,
    };
  }

  desiredState.allMatchesEnabled = true;

  const permResult = await requestNotificationPermissionNow();
  let subscribed = false;
  if (permResult.granted) {
    subscribed = await flushDesiredPushState();
  }

  return {
    ok: permResult.granted || subscribed,
    permissionGranted: permResult.granted,
    permission: permResult.permission,
    subscribed,
  };
}

export async function unsubscribeFromAllMatchesPush(
  _matchIds: string[],
  manualMatchIds: string[] = []
): Promise<void> {
  if (typeof window === 'undefined') return;
  desiredState.allMatchesEnabled = false;
  desiredState.manualMatchIds = Array.from(new Set(manualMatchIds.filter(Boolean))).slice(-200);
  await flushDesiredPushState();
}

export async function subscribeToFavoriteTeamPush(
  _matchIds: string[],
  teamName: string
): Promise<{
  ok: boolean;
  permissionGranted: boolean;
  permission: NotificationPermission | 'unsupported';
  subscribed: boolean;
}> {
  if (typeof window === 'undefined') {
    return {
      ok: false,
      permissionGranted: false,
      permission: 'unsupported',
      subscribed: false,
    };
  }

  desiredState.favoriteTeam = teamName.trim() || null;

  const permResult = await requestNotificationPermissionNow();
  let subscribed = false;
  if (permResult.granted) {
    subscribed = await flushDesiredPushState();
  }

  return {
    ok: permResult.granted || subscribed,
    permissionGranted: permResult.granted,
    permission: permResult.permission,
    subscribed,
  };
}

export async function unsubscribeFromFavoriteTeamPush(
  _removedMatchIds: string[],
  clearFavoriteTag = true
): Promise<void> {
  if (typeof window === 'undefined') return;
  if (clearFavoriteTag) {
    desiredState.favoriteTeam = null;
  }
  await flushDesiredPushState();
}

export async function syncWebPushIfSubscribed(
  allMatchesEnabled: boolean,
  manualMatchIds: string[],
  favoriteTeam?: string | null
): Promise<void> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  desiredState.allMatchesEnabled = Boolean(allMatchesEnabled);
  desiredState.manualMatchIds = Array.from(new Set(manualMatchIds.filter(Boolean))).slice(-200);
  desiredState.favoriteTeam = favoriteTeam ? favoriteTeam.trim() : null;

  if (Notification.permission !== 'granted') return;
  await flushDesiredPushState();
}

/**
 * Sends a real W3C Web Push via Supabase Edge Function -> Apple APNs / Google FCM
 * with a 5-second delay so the user can lock their phone screen and verify background delivery.
 */
export async function triggerLockScreenTestPush(delaySeconds = 5): Promise<{
  ok: boolean;
  reason?: 'unsupported' | 'denied' | 'ios-not-installed' | 'not-configured' | 'network-error';
  error?: string;
}> {
  if (typeof window === 'undefined') {
    return { ok: false, reason: 'unsupported' };
  }

  if (isIosDevice() && !isStandalonePwa()) {
    return { ok: false, reason: 'ios-not-installed' };
  }

  if (typeof Notification === 'undefined' || !('serviceWorker' in navigator)) {
    return { ok: false, reason: 'unsupported' };
  }

  const permResult = await requestNotificationPermissionNow();
  if (!permResult.granted) {
    return { ok: false, reason: 'denied' };
  }

  const subKeys = await ensureNativePushSubscription();
  if (!subKeys) {
    return { ok: false, reason: 'not-configured' };
  }

  const saved = await flushDesiredPushState();
  if (!saved) {
    return { ok: false, reason: 'not-configured' };
  }

  const conn = getSupabaseConnectionConfig();
  if (!conn) {
    return { ok: false, reason: 'not-configured' };
  }

  try {
    const res = await fetch(`${conn.url}/functions/v1/ktff-sync?mode=push-test`, {
      method: 'POST',
      keepalive: true,
      headers: {
        'Content-Type': 'application/json',
        apikey: conn.anonKey,
        Authorization: `Bearer ${conn.anonKey}`,
      },
      body: JSON.stringify({
        endpoint: subKeys.endpoint,
        delaySeconds,
        lang: getCurrentLanguage(),
      }),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      error?: string;
      status?: number;
    };

    if (!res.ok || !data.ok) {
      return {
        ok: false,
        reason: res.status === 404 || res.status === 500 ? 'not-configured' : 'network-error',
        error: data.error || `HTTP ${res.status}`,
      };
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: 'network-error',
      error: err instanceof Error ? err.message : 'Network error',
    };
  }
}
