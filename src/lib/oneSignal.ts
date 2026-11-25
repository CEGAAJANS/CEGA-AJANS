import OneSignal from 'react-onesignal';

export const ONESIGNAL_APP_ID = '9108ee79-51c5-4806-831e-60f495242655';
export const ONESIGNAL_SAFARI_WEB_ID =
  'web.onesignal.auto.062df339-1bd4-46c8-a38c-e44e38d5b29c';
export const ONESIGNAL_SERVICE_WORKER_PATH = 'service-worker.js';
export const ONESIGNAL_SERVICE_WORKER_SCOPE = '/';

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
    PushSubscription?: {
      optedIn?: boolean;
      optIn?: () => Promise<void>;
    };
  };
}

declare global {
  interface Window {
    __cegaOneSignalReady?: boolean;
  }
}

let initPromise: Promise<boolean> | null = null;
let isInitialized = false;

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
  if (winSdk && typeof winSdk === 'object') {
    return winSdk;
  }
  return OneSignal as unknown as OneSignalLike;
}

const ONESIGNAL_SDK_URL = 'https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js';
let sdkScriptInjected = false;

function ensureOneSignalScriptInjected(): void {
  if (typeof document === 'undefined' || sdkScriptInjected) return;
  if (document.querySelector(`script[src="${ONESIGNAL_SDK_URL}"]`)) {
    sdkScriptInjected = true;
    return;
  }
  const win = window as unknown as {
    OneSignalDeferred?: Array<(os: OneSignalLike) => void | Promise<void>>;
  };
  win.OneSignalDeferred = win.OneSignalDeferred || [];
  const script = document.createElement('script');
  script.src = ONESIGNAL_SDK_URL;
  script.async = true;
  script.defer = true;
  document.head.appendChild(script);
  sdkScriptInjected = true;
}

export async function initOneSignal(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isInitialized || window.__cegaOneSignalReady) {
    isInitialized = true;
    return true;
  }
  if (initPromise) return initPromise;

  ensureOneSignalScriptInjected();

  initPromise = withTimeout(
    (async () => {
      const deferredQueue = (
        window as unknown as {
          OneSignalDeferred?: Array<(os: OneSignalLike) => void | Promise<void>>;
        }
      ).OneSignalDeferred;

      if (Array.isArray(deferredQueue)) {
        const deferredReady = await withTimeout(
          new Promise<boolean>((resolve) => {
            try {
              deferredQueue.push(async (os) => {
                if (window.__cegaOneSignalReady) {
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
                  resolve(true);
                } catch (err) {
                  const msg = err instanceof Error ? err.message : String(err || '');
                  if (msg.toLowerCase().includes('already initialized')) {
                    window.__cegaOneSignalReady = true;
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
          6000,
          false
        );

        if (deferredReady) {
          isInitialized = true;
          return true;
        }
      }

      // Fallback to react-onesignal init with exact fixed credentials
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
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err || '');
        if (msg.toLowerCase().includes('already initialized')) {
          isInitialized = true;
          window.__cegaOneSignalReady = true;
          return true;
        }
        console.warn('[OneSignal] Başlatma atlandı veya SDK yüklenemedi:', err);
        initPromise = null;
        return false;
      }
    })(),
    7000,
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
 * Triggers native Notification.requestPermission() synchronously inside the user gesture
 * AND requests OneSignal.Notifications.requestPermission() when available.
 */
export function requestNotificationPermissionNow(): Promise<{
  permission: NotificationPermission | 'unsupported';
  granted: boolean;
}> {
  if (typeof window === 'undefined') {
    return Promise.resolve({ permission: 'unsupported', granted: false });
  }

  // 1. Trigger native browser Notification.requestPermission() SYNCHRONOUSLY inside click gesture
  let nativePromise: Promise<NotificationPermission | 'unsupported'>;
  if (typeof Notification === 'undefined') {
    nativePromise = Promise.resolve('unsupported');
  } else if (Notification.permission === 'granted') {
    nativePromise = Promise.resolve('granted');
  } else if (Notification.permission === 'denied') {
    nativePromise = Promise.resolve('denied');
  } else {
    try {
      nativePromise = Promise.resolve(Notification.requestPermission()).catch(
        () => Notification.permission
      );
    } catch {
      nativePromise = Promise.resolve(Notification.permission);
    }
  }

  // 2. Also request via OneSignal SDK without blocking or throwing if SDK is unavailable
  return (async () => {
    const nativeStatus = await withTimeout(nativePromise, 15_000, 'default' as NotificationPermission);
    let granted = nativeStatus === 'granted';

    try {
      const ready = await initOneSignal();
      const sdk = getActiveOneSignalSdk();
      if (ready && sdk?.Notifications) {
        if (!sdk.Notifications.permission && sdk.Notifications.requestPermission) {
          await withTimeout(
            Promise.resolve(sdk.Notifications.requestPermission()),
            4000,
            undefined
          );
        }
        if (sdk.Notifications.permission) {
          granted = true;
        }
        if (granted && sdk.User?.PushSubscription && !sdk.User.PushSubscription.optedIn) {
          await withTimeout(
            Promise.resolve(sdk.User.PushSubscription.optIn?.()),
            2500,
            undefined
          );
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

export async function subscribeToMatchPush(matchId: string): Promise<{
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

  // Request browser + OneSignal notification permissions immediately inside the click gesture
  const permResult = await requestNotificationPermissionNow();
  let oneSignalTagged = false;

  try {
    const ready = await initOneSignal();
    const sdk = getActiveOneSignalSdk();

    if (ready && sdk?.User && permResult.granted) {
      if (sdk.User.PushSubscription && !sdk.User.PushSubscription.optedIn) {
        await withTimeout(
          Promise.resolve(sdk.User.PushSubscription.optIn?.()),
          3000,
          undefined
        );
      }
      if (sdk.User.addTag) {
        await withTimeout(
          Promise.resolve(sdk.User.addTag(tagKey, 'true')),
          2500,
          undefined
        );
        oneSignalTagged = true;
      }
    }
  } catch (err) {
    console.warn('[OneSignal] Maç etiketi eklenemedi:', err);
  }

  return {
    ok: permResult.granted || oneSignalTagged,
    permissionGranted: permResult.granted,
    permission: permResult.permission,
    oneSignalTagged,
    tagKey,
  };
}

export async function unsubscribeFromMatchPush(matchId: string): Promise<void> {
  const tagKey = `match_${matchId}`;
  if (typeof window === 'undefined') return;

  try {
    const ready = await initOneSignal();
    const sdk = getActiveOneSignalSdk();
    if (!ready || !sdk?.User) return;

    if (sdk.User.removeTag) {
      await withTimeout(Promise.resolve(sdk.User.removeTag(tagKey)), 2500, undefined);
    } else if (sdk.User.addTag) {
      await withTimeout(Promise.resolve(sdk.User.addTag(tagKey, 'false')), 2500, undefined);
    }
  } catch (err) {
    // Fallback to setting tag to "false" if removeTag failed
    try {
      const sdk = getActiveOneSignalSdk();
      if (sdk?.User?.addTag) {
        await withTimeout(Promise.resolve(sdk.User.addTag(tagKey, 'false')), 2000, undefined);
      }
    } catch {
      console.warn('[OneSignal] Maç etiketi kaldırılamadı:', err);
    }
  }
}

export async function subscribeToAllMatchesPush(matchIds: string[]): Promise<{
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

  const permResult = await requestNotificationPermissionNow();
  let oneSignalTagged = false;

  try {
    const ready = await initOneSignal();
    const sdk = getActiveOneSignalSdk();

    if (ready && sdk?.User && permResult.granted) {
      if (sdk.User.PushSubscription && !sdk.User.PushSubscription.optedIn) {
        await withTimeout(
          Promise.resolve(sdk.User.PushSubscription.optIn?.()),
          3000,
          undefined
        );
      }
      const uniqueIds = Array.from(new Set(matchIds.filter(Boolean)));
      const tagMap: Record<string, string> = { all_matches: 'true' };
      for (const id of uniqueIds) {
        tagMap[`match_${id}`] = 'true';
      }

      if (sdk.User.addTag) {
        await withTimeout(
          Promise.resolve(sdk.User.addTag('all_matches', 'true')),
          2500,
          undefined
        );
      }

      if (sdk.User.addTags) {
        await withTimeout(Promise.resolve(sdk.User.addTags(tagMap)), 3500, undefined);
        oneSignalTagged = true;
      } else if (sdk.User.addTag) {
        const addTagFn = sdk.User.addTag;
        await withTimeout(
          Promise.allSettled(
            uniqueIds.map((id) => Promise.resolve(addTagFn(`match_${id}`, 'true')))
          ),
          3500,
          undefined
        );
        oneSignalTagged = true;
      }
    }
  } catch (err) {
    console.warn('[OneSignal] Tüm maç bildirim etiketleri eklenemedi:', err);
  }

  return {
    ok: permResult.granted || oneSignalTagged,
    permissionGranted: permResult.granted,
    permission: permResult.permission,
    oneSignalTagged,
  };
}

export async function unsubscribeFromAllMatchesPush(matchIds: string[]): Promise<void> {
  if (typeof window === 'undefined') return;

  try {
    const ready = await initOneSignal();
    const sdk = getActiveOneSignalSdk();
    if (!ready || !sdk?.User) return;

    const uniqueIds = Array.from(new Set(matchIds.filter(Boolean)));
    const keys = ['all_matches', ...uniqueIds.map((id) => `match_${id}`)];

    if (sdk.User.removeTag) {
      await withTimeout(Promise.resolve(sdk.User.removeTag('all_matches')), 2500, undefined);
    }

    if (sdk.User.removeTags) {
      await withTimeout(Promise.resolve(sdk.User.removeTags(keys)), 3500, undefined);
    } else if (sdk.User.removeTag) {
      const removeTagFn = sdk.User.removeTag;
      await withTimeout(
        Promise.allSettled(
          uniqueIds.map((id) => Promise.resolve(removeTagFn(`match_${id}`)))
        ),
        3500,
        undefined
      );
    } else if (sdk.User.addTag) {
      const addTagFn = sdk.User.addTag;
      await withTimeout(
        Promise.allSettled(keys.map((key) => Promise.resolve(addTagFn(key, 'false')))),
        3500,
        undefined
      );
    }
  } catch (err) {
    console.warn('[OneSignal] Tüm maç bildirim etiketleri kaldırılamadı:', err);
  }
}

export async function subscribeToFavoriteTeamPush(
  matchIds: string[],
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

  const permResult = await requestNotificationPermissionNow();
  let oneSignalTagged = false;

  try {
    const ready = await initOneSignal();
    const sdk = getActiveOneSignalSdk();

    if (ready && sdk?.User && permResult.granted) {
      if (sdk.User.PushSubscription && !sdk.User.PushSubscription.optedIn) {
        await withTimeout(
          Promise.resolve(sdk.User.PushSubscription.optIn?.()),
          3000,
          undefined
        );
      }

      const uniqueIds = Array.from(new Set(matchIds.filter(Boolean))).slice(0, 60);
      const tagMap: Record<string, string> = {
        favorite_team: teamName,
      };
      for (const id of uniqueIds) {
        tagMap[`match_${id}`] = 'true';
      }

      if (sdk.User.addTags) {
        await withTimeout(Promise.resolve(sdk.User.addTags(tagMap)), 3500, undefined);
        oneSignalTagged = true;
      } else if (sdk.User.addTag) {
        const addTagFn = sdk.User.addTag;
        await withTimeout(
          Promise.allSettled(
            Object.entries(tagMap).map(([k, v]) => Promise.resolve(addTagFn(k, v)))
          ),
          3500,
          undefined
        );
        oneSignalTagged = true;
      }
    }
  } catch (err) {
    console.warn('[OneSignal] Favori takım etiketleri eklenemedi:', err);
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

  try {
    const ready = await initOneSignal();
    const sdk = getActiveOneSignalSdk();
    if (!ready || !sdk?.User) return;

    const uniqueIds = Array.from(new Set(removedMatchIds.filter(Boolean)));
    const keys = [
      ...(clearFavoriteTag ? ['favorite_team'] : []),
      ...uniqueIds.map((id) => `match_${id}`),
    ];
    if (keys.length === 0) return;

    if (sdk.User.removeTags) {
      await withTimeout(Promise.resolve(sdk.User.removeTags(keys)), 3500, undefined);
    } else if (sdk.User.removeTag) {
      const removeTagFn = sdk.User.removeTag;
      await withTimeout(
        Promise.allSettled(keys.map((k) => Promise.resolve(removeTagFn(k)))),
        3500,
        undefined
      );
    } else if (sdk.User.addTag) {
      const addTagFn = sdk.User.addTag;
      await withTimeout(
        Promise.allSettled(keys.map((k) => Promise.resolve(addTagFn(k, '')))),
        3500,
        undefined
      );
    }
  } catch (err) {
    console.warn('[OneSignal] Favori takım etiketleri kaldırılamadı:', err);
  }
}

/**
 * Quietly ensures existing granted subscribers stay opted-in to the unified
 * service worker and have their match tags synced on OneSignal after app updates.
 */
export async function syncOneSignalTagsIfSubscribed(
  allMatchesEnabled: boolean,
  matchIds: string[],
  favoriteTeam?: string | null
): Promise<void> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return;
  if (Notification.permission !== 'granted') return;
  if (!allMatchesEnabled && matchIds.length === 0 && !favoriteTeam) return;

  try {
    const ready = await initOneSignal();
    const sdk = getActiveOneSignalSdk();
    if (!ready || !sdk?.User) return;

    if (sdk.User.PushSubscription && !sdk.User.PushSubscription.optedIn) {
      await withTimeout(Promise.resolve(sdk.User.PushSubscription.optIn?.()), 3000, undefined);
    }

    const uniqueIds = Array.from(new Set(matchIds.filter(Boolean))).slice(0, 60);
    const tagMap: Record<string, string> = {};
    if (allMatchesEnabled) {
      tagMap.all_matches = 'true';
    }
    if (favoriteTeam) {
      tagMap.favorite_team = favoriteTeam;
    }
    for (const id of uniqueIds) {
      tagMap[`match_${id}`] = 'true';
    }

    if (Object.keys(tagMap).length === 0) return;
    if (sdk.User.addTags) {
      await withTimeout(Promise.resolve(sdk.User.addTags(tagMap)), 3500, undefined);
    } else if (sdk.User.addTag) {
      const addTagFn = sdk.User.addTag;
      await withTimeout(
        Promise.allSettled(
          Object.entries(tagMap).map(([k, v]) => Promise.resolve(addTagFn(k, v)))
        ),
        3500,
        undefined
      );
    }
  } catch {
    // Non-blocking background sync
  }
}



