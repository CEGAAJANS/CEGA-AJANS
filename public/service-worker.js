const CACHE_NAME = 'cegaajans-pwa-v62';
const MEDIA_CACHE_NAME = 'cegaajans-media-cache-v1';
const SYNC_STATE_CACHE = 'cegaajans-notif-sync-v1';
const SYNC_STATE_URL = '/_cega_sync_state.json';
const CORE_ASSETS = [
  '/manifest.json',
  '/alaykoy-logo.jpg',
  '/assets/cegaajans-logo-2026.webp',
  '/assets/cegaajans-news-signature-2026.webp',
  '/assets/aistudio/China_Bazaar_Reklam_opt.webp',
  '/assets/aistudio/EMEL_REKLAM_INCE_OPT.webp',
  '/assets/aistudio/watermark_logo_2026.webp',
  '/assets/aistudio/web-cega-logo-v3.jpg',
  '/assets/aistudio/app-icon-192-v3.png',
  '/assets/aistudio/app-icon-512-v3.png',
  '/assets/aistudio/app-icon-maskable-512-v3.png',
  '/assets/aistudio/apple-touch-icon-v3.png',
  '/favicon.ico',
];

async function trimMediaCacheIfNeeded(cache, maxEntries = 180) {
  try {
    const keys = await cache.keys();
    if (keys.length <= maxEntries) return;
    const excess = keys.length - maxEntries;
    for (let i = 0; i < excess; i += 1) {
      await cache.delete(keys[i]);
    }
  } catch {
    // Ignore cache trim errors
  }
}

async function readSwSyncState() {
  try {
    const cache = await caches.open(SYNC_STATE_CACHE);
    const res = await cache.match(SYNC_STATE_URL);
    if (!res) return null;
    return await res.json();
  } catch {
    return null;
  }
}

async function writeSwSyncState(state) {
  try {
    const cache = await caches.open(SYNC_STATE_CACHE);
    await cache.put(
      SYNC_STATE_URL,
      new Response(JSON.stringify(state), {
        headers: { 'Content-Type': 'application/json' },
      })
    );
  } catch {
    // Ignore cache write errors
  }
}

function buildFiredKeySet(list) {
  const out = new Set();
  if (Array.isArray(list)) {
    for (const item of list) {
      if (typeof item === 'string' && item) out.add(item);
    }
  }
  return out;
}

async function runSwBackgroundNotificationSync() {
  const state = await readSwSyncState();
  if (!state || !state.supabaseUrl || !state.supabaseAnonKey) return;
  const tracked = Array.isArray(state.trackedMatches) ? state.trackedMatches : [];
  if (!state.allMatchesEnabled && tracked.length === 0) return;

  const headers = {
    apikey: state.supabaseAnonKey,
    Authorization: `Bearer ${state.supabaseAnonKey}`,
  };

  try {
    const sinceIso = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const [logsRes, matchesRes] = await Promise.all([
      fetch(
        `${state.supabaseUrl}/rest/v1/match_notification_logs?select=event_key,match_id,event_type,sent_at&sent_at=gte.${encodeURIComponent(sinceIso)}&order=sent_at.desc&limit=120`,
        { headers }
      ).catch(() => null),
      tracked.length > 0 && tracked.length <= 40
        ? fetch(
            `${state.supabaseUrl}/rest/v1/matches?select=id,home_team,away_team,home_score,away_score,status,minute,is_half_time,match_time,league&id=in.(${tracked.map((t) => encodeURIComponent(t.matchId)).join(',')})`,
            { headers }
          ).catch(() => null)
        : Promise.resolve(null),
    ]);

    const firedSet = buildFiredKeySet(state.firedKeys);

    if (logsRes && logsRes.ok) {
      const logs = await logsRes.json();
      if (Array.isArray(logs)) {
        for (const row of logs) {
          if (row && typeof row.event_key === 'string') {
            firedSet.add(row.event_key);
          }
        }
      }
    }

    const updatedSnapshots = [...tracked];
    if (matchesRes && matchesRes.ok) {
      const rows = await matchesRes.json();
      if (Array.isArray(rows)) {
        const now = Date.now();
        for (const row of rows) {
          const id = String(row.id || '');
          const idx = updatedSnapshots.findIndex((t) => t.matchId === id);
          if (idx === -1) continue;
          const snap = updatedSnapshots[idx];

          const st = String(row.status || '').toLowerCase();
          const min = String(row.minute || '').toLowerCase();
          const isHT = Boolean(row.is_half_time) || st.includes('devre') || min === 'iy';
          const isPlayed =
            !isHT && (st.includes('sonucu') || st === 'ms' || st === 'ft' || st === 'bitti');
          const isLive = isHT || (!isPlayed && (st.includes('canlı') || st.includes('canli') || /^\d+/.test(min)));
          const scoreStr = `${row.home_score ?? 0} - ${row.away_score ?? 0}`;
          const kickoffMs = row.match_time ? Date.parse(row.match_time) : snap.kickoffAt || NaN;

          const pushLocalIfMissing = async (eventKey, title, body, tag) => {
            if (firedSet.has(eventKey)) return;
            firedSet.add(eventKey);
            if (self.registration && self.registration.showNotification) {
              await self.registration.showNotification(title, {
                body,
                icon: '/assets/aistudio/app-icon-192-v3.png',
                badge: '/assets/aistudio/app-icon-192-v3.png',
                tag,
              });
            }
          };

          const isUnscheduledMidnight = (() => {
            if (!Number.isFinite(kickoffMs)) return true;
            const d = new Date(kickoffMs);
            const parts = new Intl.DateTimeFormat('en-GB', {
              timeZone: 'Europe/Nicosia',
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            }).format(d);
            return parts === '00:00';
          })();
          const notifyBeforeMin =
            typeof snap.notifyBeforeMinutes === 'number' ? snap.notifyBeforeMinutes : 30;
          const minsUntilKickoff =
            !isUnscheduledMidnight && Number.isFinite(kickoffMs)
              ? (kickoffMs - now) / 60000
              : NaN;

          if (
            !isLive &&
            !isPlayed &&
            !snap.notified &&
            !snap.kickoffNotified &&
            notifyBeforeMin > 0 &&
            Number.isFinite(minsUntilKickoff) &&
            minsUntilKickoff > 1 &&
            minsUntilKickoff <= notifyBeforeMin + 0.5
          ) {
            const roundedLeft = Math.max(1, Math.round(minsUntilKickoff));
            const reminderBody =
              notifyBeforeMin >= 25 && roundedLeft >= 25
                ? `Maç 30 dakikaya başlayacak · ${row.league || 'KTFF'}`
                : `Maç ${roundedLeft} dakikaya başlayacak · ${row.league || 'KTFF'}`;
            await pushLocalIfMissing(
              `${id}:reminder`,
              `⏰ ${row.home_team} - ${row.away_team}`,
              reminderBody,
              `cegaajans-sync-${id}-reminder`
            );
            snap.notified = true;
          }

          if (isLive && !snap.kickoffNotified) {
            await pushLocalIfMissing(
              `${id}:kickoff`,
              `🔴 CANLI · Maç Başladı (${row.league || 'KTFF'})`,
              `${row.home_team} - ${row.away_team}`,
              `cegaajans-sync-${id}-kickoff`
            );
            snap.kickoffNotified = true;
          }

          if (isLive && snap.kickoffNotified && snap.lastScore && snap.lastScore !== 'vs' && scoreStr !== snap.lastScore) {
            const rawEvents = Array.isArray(row.events) ? row.events : [];
            const goals = rawEvents.filter((e) => e && e.type === 'goal');
            const parseMin = (m) => {
              const hit = String(m || '').match(/(\d+)(?:\+(\d+))?/);
              return hit ? Number.parseInt(hit[1], 10) * 100 + (hit[2] ? Number.parseInt(hit[2], 10) : 0) : -1;
            };
            const latestGoal =
              goals.length > 0
                ? [...goals].sort((a, b) => parseMin(b.minute) - parseMin(a.minute))[0]
                : null;
            const goalDetail =
              latestGoal && latestGoal.player
                ? `🔴 CANLI · ${latestGoal.minute || row.minute || ''} ${latestGoal.player}`
                : `🔴 CANLI · ${row.minute || 'CANLI'}`;
            await pushLocalIfMissing(
              `${id}:goal:${scoreStr}`,
              `⚽ GOL! (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}\n${goalDetail}`,
              `cegaajans-sync-${id}-goal-${scoreStr.replace(/\s+/g, '')}`
            );
          }

          if (isHT && !snap.halfTimeNotified) {
            await pushLocalIfMissing(
              `${id}:halftime`,
              `⏱️ İY · İlk Yarı Sona Erdi (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}`,
              `cegaajans-sync-${id}-ht`
            );
            snap.halfTimeNotified = true;
          }

          const elapsedMin = Number.isFinite(kickoffMs) ? (now - kickoffMs) / 60000 : NaN;
          if (
            isPlayed &&
            !isHT &&
            !snap.finishedNotified &&
            snap.kickoffNotified &&
            (!Number.isFinite(elapsedMin) || elapsedMin >= 96)
          ) {
            await pushLocalIfMissing(
              `${id}:fulltime`,
              `⏱️ MS · Maç Sonucu (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}`,
              `cegaajans-sync-${id}-ft`
            );
            snap.finishedNotified = true;
          }

          snap.lastScore = isLive || isPlayed ? scoreStr : snap.lastScore;
        }
      }
    }

    const prunedKeys = Array.from(firedSet).slice(-250);
    await writeSwSyncState({
      ...state,
      trackedMatches: updatedSnapshots,
      firedKeys: prunedKeys,
      lastBackgroundSyncAt: Date.now(),
    });

    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of clients) {
      client.postMessage({
        type: 'SW_MATCH_STATE_UPDATED',
        firedKeys: prunedKeys,
      });
    }
  } catch {
    // Non-blocking background sync
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(CORE_ASSETS).catch(() => {
        // Ignore individual asset failure during install
      });
    })
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME && key !== MEDIA_CACHE_NAME && key !== SYNC_STATE_CACHE) {
              return caches.delete(key);
            }
            return Promise.resolve();
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data.type === 'SYNC_MATCH_STATE' && event.data.payload) {
    event.waitUntil(
      (async () => {
        const existing = await readSwSyncState();
        const incoming = event.data.payload;
        const mergedFired = Array.from(
          new Set([
            ...(Array.isArray(existing?.firedKeys) ? existing.firedKeys : []),
            ...(Array.isArray(incoming.firedKeys) ? incoming.firedKeys : []),
          ])
        ).slice(-250);
        await writeSwSyncState({
          ...incoming,
          firedKeys: mergedFired,
        });
      })()
    );
    return;
  }
  if (event.data.type === 'RUN_BACKGROUND_SYNC') {
    event.waitUntil(runSwBackgroundNotificationSync());
  }
});

// Native W3C Web Push listener: always shows OS/lock-screen notification (required by iOS APNs)
// and records event key into sync state so open tabs never duplicate alerts.
self.addEventListener('push', (event) => {
  event.waitUntil(
    (async () => {
      let title = 'CegaAjans Canlı Skor';
      let body = 'Takip ettiğiniz karşılaşmada yeni bir gelişme var.';
      let icon = '/assets/aistudio/app-icon-192-v3.png';
      let badge = '/assets/aistudio/app-icon-192-v3.png';
      let tag = `cega-push-${Date.now()}`;
      let targetUrl = '/?sayfa=ligler';
      let customData = {};

      if (event.data) {
        try {
          const raw = event.data.json();
          if (raw && typeof raw === 'object') {
            if (typeof raw.title === 'string' && raw.title.trim()) title = raw.title.trim();
            if (typeof raw.body === 'string' && raw.body.trim()) body = raw.body.trim();
            if (typeof raw.icon === 'string' && raw.icon.trim()) icon = raw.icon.trim();
            if (typeof raw.badge === 'string' && raw.badge.trim()) badge = raw.badge.trim();
            if (typeof raw.tag === 'string' && raw.tag.trim()) tag = raw.tag.trim();
            if (typeof raw.url === 'string' && raw.url.trim()) targetUrl = raw.url.trim();
            customData = raw.data || raw.additionalData || raw?.custom?.a || {};
          }
        } catch {
          try {
            const text = event.data.text();
            if (text && text.trim()) body = text.trim();
          } catch {
            // Keep default title/body
          }
        }
      }

      try {
        const matchId = customData.matchId ? String(customData.matchId) : '';
        const phase = customData.statusPhase ? String(customData.statusPhase) : '';
        const scoreText = customData.scoreText ? String(customData.scoreText) : '';
        if (matchId && phase && phase !== 'test') {
          const eventKey =
            phase === 'goal' && scoreText
              ? `${matchId}:goal:${scoreText}`
              : `${matchId}:${phase}`;

          const state = await readSwSyncState();
          if (state) {
            const fired = buildFiredKeySet(state.firedKeys);
            fired.add(eventKey);
            const firedKeys = Array.from(fired).slice(-250);
            await writeSwSyncState({ ...state, firedKeys, lastPushAt: Date.now() });
          }

          const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          for (const client of clients) {
            client.postMessage({ type: 'PUSH_STATE_SYNCED', eventKey });
          }
        }
      } catch {
        // Non-blocking sync state update
      }

      await self.registration.showNotification(title, {
        body,
        icon,
        badge,
        tag,
        renotify: true,
        data: {
          url: targetUrl,
          ...customData,
        },
      });
    })()
  );
});

self.addEventListener('periodicsync', (event) => {
  if (event.tag === 'ktff-match-sync') {
    event.waitUntil(runSwBackgroundNotificationSync());
  }
});

self.addEventListener('sync', (event) => {
  if (event.tag === 'ktff-match-sync') {
    event.waitUntil(runSwBackgroundNotificationSync());
  }
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

  // Never intercept Vite dev modules or HMR scripts
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/@') ||
      url.pathname.startsWith('/src/') ||
      url.pathname.startsWith('/node_modules/') ||
      url.searchParams.has('t') ||
      url.searchParams.has('v'))
  ) {
    return;
  }

  // Network-first (bypassing HTTP cache) with offline index.html fallback for navigation requests
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request, { cache: 'no-store' })
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put('/index.html', copy));
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => cached || caches.match('/index.html'))
        )
    );
    return;
  }

  if (url.origin !== self.location.origin) {
    const isExternalPublicMedia =
      (request.destination === 'image' ||
        url.hostname.endsWith('.r2.dev') ||
        (url.hostname.endsWith('.supabase.co') &&
          url.pathname.includes('/storage/v1/object/public/'))) &&
      !url.hostname.includes('onesignal');

    if (!isExternalPublicMedia) return;

    event.respondWith(
      caches.open(MEDIA_CACHE_NAME).then((cache) =>
        cache.match(request).then((cached) => {
          const networkFetch = fetch(request)
            .then((response) => {
              if (response && (response.status === 200 || response.type === 'opaque')) {
                const copy = response.clone();
                cache.put(request, copy).then(() => trimMediaCacheIfNeeded(cache));
              }
              return response;
            })
            .catch(() => cached);

          return cached || networkFetch;
        })
      )
    );
    return;
  }

  // Network-first for JS/CSS bundles so UI updates appear immediately
  if (/\.(js|mjs|css|html|json)(\?.*)?$/i.test(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => caches.match(request))
    );
    return;
  }

  // Network-first with offline cache fallback for local static assets so logo updates never stick
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification?.data && typeof event.notification.data.url === 'string'
      ? event.notification.data.url
      : '/?sayfa=ligler') || '/?sayfa=ligler';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
