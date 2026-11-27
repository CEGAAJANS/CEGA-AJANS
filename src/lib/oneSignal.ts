import OneSignal from 'react-onesignal';
import { normalizeFavoriteTeamName } from '../utils/favoriteTeam';

export const ONESIGNAL_APP_ID = '9108ee79-51c5-4806-831e-60f495242655';
export const ONESIGNAL_SAFARI_WEB_ID =
  'web.onesignal.auto.062df339-1bd4-46c8-a38c-e44e38d5b29c';
export const ONESIGNAL_SERVICE_WORKER_PATH = 'service-worker.js';
export const ONESIGNAL_SERVICE_WORKER_SCOPE = '/';

const ONESIGNAL_SDK_ID = 'onesignal-sdk';
const ONESIGNAL_SDK_URL = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
const LEGACY_TAG_CLEANUP_KEY = 'cegaajans_os_6tag_migrated_v1';

interface OneSignalPushSubscriptionLike {
  id?: string | null;
  token?: string | null;
  optedIn?: boolean;
  optIn?: () => Promise<void>;
  addEventListener?: (event: 'change', listener: () => void) => void;
}

interface OneSignalLike {
  init?: (options: Record<string, unknown>) => Promise<void>;
  Notifications?: {
    permission?: boolean;
    requestPermission?: () => Promise<void>;
  };
  User?: {
    addTag?: (key: string, value: string) => void | Promise<void>;
    addTags?: (tags: Record<string, string>) => void | Promise<void>;
    removeTag?: (key: string) => void | Promise<void>;
    removeTags?: (keys: string[]) => void | Promise<void>;
    PushSubscription?: OneSignalPushSubscriptionLike;
  };
}

interface SyncDesiredState {
  allMatchesEnabled: boolean;
  manualMatchIds: string[];
  favoriteTeam: string | null;
}

declare global {
  interface Window {
    __cegaOneSignalReady?: boolean;
  }
}

let initPromise: Promise<boolean> | null = null;
let isInitialized = false;
let sdkScriptInjected = false;
let subscriptionListenerAttached = false;
let syncQueuePromise: Promise<boolean> = Promise.resolve(false);

const desiredState: SyncDesiredState = {
  allMatchesEnabled: false,
  manualMatchIds: [],
  favoriteTeam: null,
};

function hydrateDesiredStateFromStorage(): void {
  if (typeof window === 'undefined') return;
  try {
    const rawAll = window.localStorage.getItem('cegaajans_all_match_notifications_v1');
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
          desiredState.manualMatchIds = Array.from(new Set(manualIds)).slice(-4);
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

function getActiveOneSignalSdk(): OneSignalLike | null {
  if (typeof window === 'undefined') return null;
  const winSdk = (window as unknown as { OneSignal?: OneSignalLike }).OneSignal;
  if (winSdk && typeof winSdk === 'object' && winSdk.User) {
    return winSdk;
  }
  return OneSignal as unknown as OneSignalLike;
}

function ensureOneSignalScriptInjected(): void {
  if (typeof document === 'undefined' || sdkScriptInjected) return;
  const existing =
    document.getElementById(ONESIGNAL_SDK_ID) ||
    document.querySelector(`script[src="${ONESIGNAL_SDK_URL}"]`);
  if (existing) {
    if (!existing.id) existing.id = ONESIGNAL_SDK_ID;
    sdkScriptInjected = true;
    return;
  }
  const win = window as unknown as {
    OneSignalDeferred?: Array<(os: OneSignalLike) => void | Promise<void>>;
  };
  win.OneSignalDeferred = win.OneSignalDeferred || [];
  const script = document.createElement('script');
  script.id = ONESIGNAL_SDK_ID;
  script.src = ONESIGNAL_SDK_URL;
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
  sdkScriptInjected = true;
}

async function waitForPushSubscriptionReady(
  sdk: OneSignalLike,
  maxWaitMs = 5500
): Promise<boolean> {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    const sub = sdk.User?.PushSubscription;
    if (sub?.id && sub?.optedIn) {
      return true;
    }
    await new Promise((r) => window.setTimeout(r, 200));
  }
  const sub = sdk.User?.PushSubscription;
  return Boolean(sub?.optedIn || sub?.id);
}

function attachPushSubscriptionListener(sdk: OneSignalLike): void {
  if (subscriptionListenerAttached) return;
  const sub = sdk.User?.PushSubscription;
  if (!sub?.addEventListener) return;
  subscriptionListenerAttached = true;
  try {
    sub.addEventListener('change', () => {
      if (sub.optedIn && (sub.id || sub.token)) {
        void flushDesiredTagsToOneSignal();
      }
    });
  } catch {
    // Ignore listener attachment errors on older shims
  }
}

export async function initOneSignal(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isInitialized || window.__cegaOneSignalReady) {
    isInitialized = true;
    const sdk = getActiveOneSignalSdk();
    if (sdk) attachPushSubscriptionListener(sdk);
    return true;
  }
  if (initPromise) return initPromise;

  ensureOneSignalScriptInjected();

  initPromise = withTimeout(
    (async () => {
      const deferredQueue = (
        window as unknown as {
          OneSignalDeferred?: {
            push?: (fn: (os: OneSignalLike) => void | Promise<void>) => unknown;
          };
        }
      ).OneSignalDeferred;

      if (deferredQueue && typeof deferredQueue.push === 'function') {
        const deferredReady = await withTimeout(
          new Promise<boolean>((resolve) => {
            try {
              deferredQueue.push!(async (os) => {
                if (window.__cegaOneSignalReady) {
                  attachPushSubscriptionListener(os);
                  resolve(true);
                  return;
                }
                try {
                  if (os.init) {
                    await os.init({
                      appId: ONESIGNAL_APP_ID,
                      safari_web_id: ONESIGNAL_SAFARI_WEB_ID,
                      serviceWorkerPath: ONESIGNAL_SERVICE_WORKER_PATH,
                      serviceWorkerParam: { scope: ONESIGNAL_SERVICE_WORKER_SCOPE },
                      allowLocalhostAsSecureOrigin: true,
                    });
                  }
                  window.__cegaOneSignalReady = true;
                  attachPushSubscriptionListener(os);
                  resolve(true);
                } catch (err) {
                  const msg = err instanceof Error ? err.message : String(err || '');
                  if (msg.toLowerCase().includes('already initialized')) {
                    window.__cegaOneSignalReady = true;
                    attachPushSubscriptionListener(os);
                    resolve(true);
                  } else {
                    resolve(false);
                  }
                }
              });
            } catch {
              resolve(false);
            }
          }),
          7000,
          false
        );

        if (deferredReady) {
          isInitialized = true;
          return true;
        }
      }

      try {
        await OneSignal.init({
          appId: ONESIGNAL_APP_ID,
          safari_web_id: ONESIGNAL_SAFARI_WEB_ID,
          serviceWorkerPath: ONESIGNAL_SERVICE_WORKER_PATH,
          serviceWorkerParam: { scope: ONESIGNAL_SERVICE_WORKER_SCOPE },
          allowLocalhostAsSecureOrigin: true,
        });
        isInitialized = true;
        window.__cegaOneSignalReady = true;
        const sdk = getActiveOneSignalSdk();
        if (sdk) attachPushSubscriptionListener(sdk);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err || '');
        if (msg.toLowerCase().includes('already initialized')) {
          isInitialized = true;
          window.__cegaOneSignalReady = true;
          const sdk = getActiveOneSignalSdk();
          if (sdk) attachPushSubscriptionListener(sdk);
          return true;
        }
        console.warn('[OneSignal] Başlatma atlandı veya SDK yüklenemedi:', err);
        initPromise = null;
        return false;
      }
    })(),
    8000,
    false
  ).then((ok) => {
    if (!ok) {
      initPromise = null;
    }
    return ok;
  });

  return initPromise;
}

/**
 * Triggers OneSignal or native browser Notification.requestPermission() inside the user gesture
 * AND ensures the iOS/Web PushSubscription is actually opted in and created before resolving.
 */
export function requestNotificationPermissionNow(): Promise<{
  permission: NotificationPermission | 'unsupported';
  granted: boolean;
}> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ permission: 'unsupported', granted: false });
  }

  const activeSdk = getActiveOneSignalSdk();
  const sdkAlreadyReady = Boolean(
    (isInitialized || window.__cegaOneSignalReady) && activeSdk?.Notifications?.requestPermission
  );

  // Call requestPermission synchronously inside user gesture (OneSignal if ready, else native Notification API)
  let gesturePromise: Promise<NotificationPermission | 'unsupported'>;
  if (typeof Notification === 'undefined') {
    gesturePromise = Promise.resolve('unsupported');
  } else if (Notification.permission === 'granted') {
    gesturePromise = Promise.resolve('granted');
  } else if (Notification.permission === 'denied') {
    gesturePromise = Promise.resolve('denied');
  } else if (sdkAlreadyReady && activeSdk?.Notifications?.requestPermission) {
    try {
      gesturePromise = Promise.resolve(activeSdk.Notifications.requestPermission())
        .then(() => Notification.permission)
        .catch(() => Notification.permission);
    } catch {
      gesturePromise = Promise.resolve(Notification.requestPermission()).catch(
        () => Notification.permission
      );
    }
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
    const nativeStatus = await withTimeout(gesturePromise, 15_000, 'default' as NotificationPermission);
    let granted = nativeStatus === 'granted';

    try {
      const ready = await initOneSignal();
      const sdk = getActiveOneSignalSdk();
      if (ready && sdk?.Notifications) {
        if (!sdk.Notifications.permission && sdk.Notifications.requestPermission) {
          await withTimeout(
            Promise.resolve(sdk.Notifications.requestPermission()),
            5000,
            undefined
          );
        }
        if (sdk.Notifications.permission || (typeof Notification !== 'undefined' && Notification.permission === 'granted')) {
          granted = true;
        }
        if (granted && sdk.User?.PushSubscription) {
          if (!sdk.User.PushSubscription.optedIn && sdk.User.PushSubscription.optIn) {
            await withTimeout(
              Promise.resolve(sdk.User.PushSubscription.optIn()),
              5000,
              undefined
            );
          }
          await waitForPushSubscriptionReady(sdk, 5500);
        }
      }
    } catch {
      // OneSignal unavailable; browser notification permission already handled
    }

    const finalPermission: NotificationPermission | 'unsupported' =
      granted
        ? 'granted'
        : typeof Notification !== 'undefined'
          ? Notification.permission
          : nativeStatus;

    return { permission: finalPermission, granted };
  })();
}

/**
 * Keeps OneSignal user tags strictly inside the 6-tag budget (`all_matches`, `fav_team`, `m1`..`m4`)
 * so OneSignal Free plan never drops or rejects match subscriptions.
 */
async function applySixTagStateToOneSignal(legacyKeysToPurge: string[] = []): Promise<boolean> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return false;
  if (Notification.permission !== 'granted') return false;

  const ready = await initOneSignal();
  const sdk = getActiveOneSignalSdk();
  if (!ready || !sdk?.User) return false;

  if (sdk.User.PushSubscription) {
    if (!sdk.User.PushSubscription.optedIn && sdk.User.PushSubscription.optIn) {
      await withTimeout(Promise.resolve(sdk.User.PushSubscription.optIn()), 5000, undefined);
    }
    await waitForPushSubscriptionReady(sdk, 5000);
  }

  const tagsToSet: Record<string, string> = {};
  const keysToRemove: string[] = [];

  if (desiredState.allMatchesEnabled) {
    tagsToSet.all_matches = 'true';
  } else {
    keysToRemove.push('all_matches');
  }

  const normFav = desiredState.favoriteTeam
    ? normalizeFavoriteTeamName(desiredState.favoriteTeam)
    : '';
  if (normFav) {
    tagsToSet.fav_team = normFav;
  } else {
    keysToRemove.push('fav_team');
  }

  const slotIds = Array.from(new Set(desiredState.manualMatchIds.filter(Boolean))).slice(-4);
  for (let i = 0; i < 4; i += 1) {
    const key = `m${i + 1}`;
    if (slotIds[i]) {
      tagsToSet[key] = slotIds[i];
    } else {
      keysToRemove.push(key);
    }
  }

  // Purge legacy dynamic keys once so previously saturated OneSignal profiles regain all 6 slots
  let shouldMarkMigrated = false;
  try {
    if (!window.localStorage.getItem(LEGACY_TAG_CLEANUP_KEY)) {
      keysToRemove.push('favorite_team');
      for (const id of slotIds) {
        keysToRemove.push(`match_${id}`);
      }
      shouldMarkMigrated = true;
    }
  } catch {
    // Ignore storage access errors
  }

  for (const legacyKey of legacyKeysToPurge) {
    if (legacyKey && !keysToRemove.includes(legacyKey)) {
      keysToRemove.push(legacyKey);
    }
  }

  const uniqueRemove = Array.from(new Set(keysToRemove));
  if (uniqueRemove.length > 0) {
    if (sdk.User.removeTags) {
      await withTimeout(Promise.resolve(sdk.User.removeTags(uniqueRemove)), 4000, undefined);
    } else if (sdk.User.removeTag) {
      const rmFn = sdk.User.removeTag;
      await withTimeout(
        Promise.allSettled(uniqueRemove.map((k) => Promise.resolve(rmFn(k)))),
        4000,
        undefined
      );
    }
  }

  let tagged = false;
  if (Object.keys(tagsToSet).length > 0) {
    if (sdk.User.addTags) {
      await withTimeout(Promise.resolve(sdk.User.addTags(tagsToSet)), 4000, undefined);
      tagged = true;
    } else if (sdk.User.addTag) {
      const addFn = sdk.User.addTag;
      await withTimeout(
        Promise.allSettled(Object.entries(tagsToSet).map(([k, v]) => Promise.resolve(addFn(k, v)))),
        4000,
        undefined
      );
      tagged = true;
    }
  } else {
    tagged = true;
  }

  if (shouldMarkMigrated) {
    try {
      window.localStorage.setItem(LEGACY_TAG_CLEANUP_KEY, '1');
    } catch {
      // Ignore storage access errors
    }
  }

  return tagged;
}

function flushDesiredTagsToOneSignal(legacyKeysToPurge: string[] = []): Promise<boolean> {
  syncQueuePromise = syncQueuePromise
    .then(() => applySixTagStateToOneSignal(legacyKeysToPurge))
    .catch(() => false);
  return syncQueuePromise;
}

export async function subscribeToMatchPush(
  matchId: string,
  manualMatchIds?: string[]
): Promise<{
  ok: boolean;
  permissionGranted: boolean;
  permission: NotificationPermission | 'unsupported';
  oneSignalTagged: boolean;
  tagKey: string;
}> {
  const tagKey = `match_${matchId}`;
  if (typeof window === 'undefined') {
    return {
      ok: false,
      permissionGranted: false,
      permission: 'unsupported',
      oneSignalTagged: false,
      tagKey,
    };
  }

  const nextManual = manualMatchIds
    ? Array.from(new Set([...manualMatchIds, matchId].filter(Boolean)))
    : Array.from(new Set([...desiredState.manualMatchIds, matchId].filter(Boolean)));
  desiredState.manualMatchIds = nextManual.slice(-4);

  const permResult = await requestNotificationPermissionNow();
  let oneSignalTagged = false;

  if (permResult.granted) {
    oneSignalTagged = await flushDesiredTagsToOneSignal([tagKey]);
  }

  return {
    ok: permResult.granted || oneSignalTagged,
    permissionGranted: permResult.granted,
    permission: permResult.permission,
    oneSignalTagged,
    tagKey,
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
    .slice(-4);
  await flushDesiredTagsToOneSignal([`match_${matchId}`]);
}

export async function subscribeToAllMatchesPush(_matchIds: string[]): Promise<{
  ok: boolean;
  permissionGranted: boolean;
  permission: NotificationPermission | 'unsupported';
  oneSignalTagged: boolean;
}> {
  if (typeof window === 'undefined') {
    return {
      ok: false,
      permissionGranted: false,
      permission: 'unsupported',
      oneSignalTagged: false,
    };
  }

  desiredState.allMatchesEnabled = true;

  const permResult = await requestNotificationPermissionNow();
  let oneSignalTagged = false;

  if (permResult.granted) {
    oneSignalTagged = await flushDesiredTagsToOneSignal();
  }

  return {
    ok: permResult.granted || oneSignalTagged,
    permissionGranted: permResult.granted,
    permission: permResult.permission,
    oneSignalTagged,
  };
}

export async function unsubscribeFromAllMatchesPush(
  matchIds: string[],
  manualMatchIds: string[] = []
): Promise<void> {
  if (typeof window === 'undefined') return;
  desiredState.allMatchesEnabled = false;
  desiredState.manualMatchIds = Array.from(new Set(manualMatchIds.filter(Boolean))).slice(-4);
  const legacyKeys = matchIds.slice(0, 60).map((id) => `match_${id}`);
  await flushDesiredTagsToOneSignal(legacyKeys);
}

export async function subscribeToFavoriteTeamPush(
  _matchIds: string[],
  teamName: string
): Promise<{
  ok: boolean;
  permissionGranted: boolean;
  permission: NotificationPermission | 'unsupported';
  oneSignalTagged: boolean;
}> {
  if (typeof window === 'undefined') {
    return {
      ok: false,
      permissionGranted: false,
      permission: 'unsupported',
      oneSignalTagged: false,
    };
  }

  desiredState.favoriteTeam = teamName.trim() || null;

  const permResult = await requestNotificationPermissionNow();
  let oneSignalTagged = false;

  if (permResult.granted) {
    oneSignalTagged = await flushDesiredTagsToOneSignal(['favorite_team']);
  }

  return {
    ok: permResult.granted || oneSignalTagged,
    permissionGranted: permResult.granted,
    permission: permResult.permission,
    oneSignalTagged,
  };
}

export async function unsubscribeFromFavoriteTeamPush(
  removedMatchIds: string[],
  clearFavoriteTag = true
): Promise<void> {
  if (typeof window === 'undefined') return;
  if (clearFavoriteTag) {
    desiredState.favoriteTeam = null;
  }
  const legacyKeys = [
    ...(clearFavoriteTag ? ['favorite_team'] : []),
    ...removedMatchIds.slice(0, 40).map((id) => `match_${id}`),
  ];
  await flushDesiredTagsToOneSignal(legacyKeys);
}

/**
 * Quietly ensures existing granted subscribers stay opted-in to the unified
 * service worker and have their 6-slot OneSignal tags (`all_matches`, `fav_team`, `m1`..`m4`) synced.
 */
export async function syncOneSignalTagsIfSubscribed(
  allMatchesEnabled: boolean,
  manualMatchIds: string[],
  favoriteTeam?: string | null
): Promise<void> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  desiredState.allMatchesEnabled = Boolean(allMatchesEnabled);
  desiredState.manualMatchIds = Array.from(new Set(manualMatchIds.filter(Boolean))).slice(-4);
  desiredState.favoriteTeam = favoriteTeam ? favoriteTeam.trim() : null;

  if (Notification.permission !== 'granted') return;
  await flushDesiredTagsToOneSignal();
}
