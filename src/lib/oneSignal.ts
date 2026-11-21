import OneSignal from 'react-onesignal';

export const ONESIGNAL_APP_ID =
  (import.meta.env.VITE_ONESIGNAL_APP_ID as string | undefined)?.trim() ||
  '9108ee79-51c5-4806-831e-60f495242655';

export const ONESIGNAL_SAFARI_WEB_ID =
  (import.meta.env.VITE_ONESIGNAL_SAFARI_WEB_ID as string | undefined)?.trim() ||
  'web.onesignal.auto.062df339-1bd4-46c8-a38c-e44e38d5b29c';

let initPromise: Promise<boolean> | null = null;
let isInitialized = false;

export async function initOneSignal(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (isInitialized) return true;
  if (initPromise) return initPromise;

  initPromise = (async () => {
    try {
      await OneSignal.init({
        appId: ONESIGNAL_APP_ID,
        safari_web_id: ONESIGNAL_SAFARI_WEB_ID,
        allowLocalhostAsSecureOrigin: true,
        serviceWorkerPath: 'OneSignalSDKWorker.js',
      });
      isInitialized = true;
      return true;
    } catch (err) {
      // OneSignal throws if already initialized (e.g. React StrictMode) or on unsupported origins
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('already initialized')) {
        isInitialized = true;
        return true;
      }
      console.warn('[OneSignal] Initialization skipped or failed:', err);
      initPromise = null;
      return false;
    }
  })();

  return initPromise;
}

export async function subscribeToMatchPush(
  matchId: string
): Promise<{ ok: boolean; permissionGranted: boolean; tagKey: string }> {
  const tagKey = `match_${matchId}`;
  if (typeof window === 'undefined') {
    return { ok: false, permissionGranted: false, tagKey };
  }

  let permissionGranted = false;

  try {
    const ready = await initOneSignal();

    if (ready) {
      try {
        if (!OneSignal.Notifications.permission) {
          await OneSignal.Notifications.requestPermission();
        }
        permissionGranted = Boolean(OneSignal.Notifications.permission);
      } catch {
        // Fallback to native Notification API if OneSignal prompt is blocked
        if (typeof Notification !== 'undefined') {
          const result = await Notification.requestPermission();
          permissionGranted = result === 'granted';
        }
      }

      try {
        if (permissionGranted && !OneSignal.User.PushSubscription.optedIn) {
          await OneSignal.User.PushSubscription.optIn();
        }
      } catch {
        // Ignore push opt-in errors on unsupported browsers
      }

      try {
        OneSignal.User.addTag(tagKey, 'true');
        return { ok: true, permissionGranted, tagKey };
      } catch (tagErr) {
        console.warn('[OneSignal] Failed to assign match tag:', tagErr);
      }
    }
  } catch (err) {
    console.warn('[OneSignal] Push subscription error:', err);
  }

  return { ok: false, permissionGranted, tagKey };
}

export async function unsubscribeFromMatchPush(matchId: string): Promise<void> {
  const tagKey = `match_${matchId}`;
  if (typeof window === 'undefined') return;

  try {
    const ready = await initOneSignal();
    if (!ready) return;
    OneSignal.User.removeTag(tagKey);
  } catch (err) {
    console.warn('[OneSignal] Failed to remove match tag:', err);
  }
}
