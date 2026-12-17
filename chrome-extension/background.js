const DEFAULT_SUPABASE_URL = 'https://vgnwzczkskytuozuducz.supabase.co';
const ALARM_NAME = 'ktff-auto-sync';

function isCloudflareBlocked(html) {
  if (!html || html.length < 500) return true;
  return /cf-browser-verification|Just a moment\.\.\.|Attention Required! \| Cloudflare|challenges\.cloudflare\.com|Enable JavaScript and cookies to continue/i.test(
    html
  );
}

function stripUrlHash(url) {
  return String(url || '').split('#')[0].trim();
}

async function getConfig() {
  const data = await chrome.storage.local.get(['supabaseUrl', 'serviceRoleKey', 'autoSync']);
  return {
    supabaseUrl: (data.supabaseUrl || DEFAULT_SUPABASE_URL).trim().replace(/\/+$/, ''),
    serviceRoleKey: (data.serviceRoleKey || '').trim(),
    autoSync: Boolean(data.autoSync),
  };
}

async function setStatus(patch) {
  const prev = (await chrome.storage.local.get(['syncStatus'])).syncStatus || {};
  await chrome.storage.local.set({
    syncStatus: {
      ...prev,
      ...patch,
    },
  });
}

async function callKtffSync(supabaseUrl, serviceRoleKey, payload, query = '') {
  const resp = await fetch(`${supabaseUrl}/functions/v1/ktff-sync${query}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${serviceRoleKey}`,
      apikey: serviceRoleKey,
      'x-worker-secret': serviceRoleKey,
    },
    body: JSON.stringify(payload),
  });
  const text = await resp.text();
  if (!resp.ok) {
    throw new Error(`ktff-sync HTTP ${resp.status}: ${text.slice(0, 220)}`);
  }
  return text ? JSON.parse(text) : {};
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForTabReadyAndClearCf(tabId, maxWaitMs = 22000) {
  const deadline = Date.now() + maxWaitMs;
  while (Date.now() < deadline) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab && tab.status === 'complete') {
        const res = await chrome.scripting.executeScript({
          target: { tabId },
          func: () => document.documentElement?.outerHTML || '',
        });
        const html = res?.[0]?.result || '';
        if (html && !isCloudflareBlocked(html)) {
          return html;
        }
      }
    } catch {
      // Tab might still be navigating
    }
    await sleep(1200);
  }
  throw new Error('KTFF sayfası Cloudflare doğrulamasını zamanında geçemedi.');
}

async function fetchBatchInsideTab(tabId, urls) {
  const res = await chrome.scripting.executeScript({
    target: { tabId },
    args: [urls],
    func: async (targetUrls) => {
      const out = {};
      await Promise.all(
        targetUrls.map(async (u) => {
          try {
            const r = await fetch(u, { credentials: 'include', cache: 'no-store' });
            if (!r.ok) {
              out[u] = '';
              return;
            }
            out[u] = (await r.text()) || '';
          } catch {
            out[u] = '';
          }
        })
      );
      return out;
    },
  });
  return res?.[0]?.result || {};
}

async function configureAlarm() {
  const { autoSync, serviceRoleKey } = await getConfig();
  await chrome.alarms.clear(ALARM_NAME);
  if (autoSync && serviceRoleKey) {
    chrome.alarms.create(ALARM_NAME, { periodInMinutes: 3 });
  }
}

async function runDetailSync({ manual = false } = {}) {
  const state = (await chrome.storage.local.get(['syncStatus'])).syncStatus || {};
  if (state.running && state.startedAtMs && Date.now() - state.startedAtMs < 120000) {
    return { ok: false, message: 'Senkronizasyon zaten çalışıyor.' };
  }

  const { supabaseUrl, serviceRoleKey } = await getConfig();
  if (!serviceRoleKey) {
    const msg = 'Önce Supabase Service Role Key yapıştırıp kaydedin.';
    await setStatus({ running: false, error: msg, message: msg });
    return { ok: false, error: msg };
  }

  await setStatus({
    running: true,
    startedAtMs: Date.now(),
    error: '',
    message: 'Eksik maçlar kontrol ediliyor...',
  });

  let tempTabId = null;
  try {
    const pendingRes = await callKtffSync(supabaseUrl, serviceRoleKey, {
      mode: 'pending-details',
    });
    const pendingList = Array.isArray(pendingRes.pending) ? pendingRes.pending : [];

    if (pendingList.length === 0) {
      const doneMsg = 'Bekleyen eksik maç yok (tümü güncel).';
      await setStatus({
        running: false,
        lastRunAt: new Date().toISOString(),
        pendingCount: 0,
        updatedCount: 0,
        error: '',
        message: doneMsg,
      });
      return { ok: true, updatedCount: 0, message: doneMsg };
    }

    const batchMatches = pendingList.slice(0, manual ? 15 : 10);
    const urlJobs = [];
    for (const item of batchMatches) {
      const baseUrl = stripUrlHash(item.match_url);
      if (!baseUrl) continue;
      if (item.needSummary) urlJobs.push({ url: baseUrl, id: String(item.id), tab: 'summary' });
      if (item.needEvents)
        urlJobs.push({ url: `${baseUrl}?tab=events`, id: String(item.id), tab: 'events' });
      if (item.needInfo)
        urlJobs.push({ url: `${baseUrl}?tab=information`, id: String(item.id), tab: 'info' });
      if (item.needLineups)
        urlJobs.push({ url: `${baseUrl}?tab=lineups`, id: String(item.id), tab: 'lineups' });
    }

    if (urlJobs.length === 0) {
      const doneMsg = 'İşlenecek URL bulunamadı.';
      await setStatus({
        running: false,
        lastRunAt: new Date().toISOString(),
        pendingCount: pendingList.length,
        updatedCount: 0,
        error: '',
        message: doneMsg,
      });
      return { ok: true, updatedCount: 0, message: doneMsg };
    }

    await setStatus({
      running: true,
      pendingCount: pendingList.length,
      message: `${batchMatches.length} maç için KTFF verileri alınıyor...`,
    });

    // Open ONE quiet background tab to acquire/reuse residential cf_clearance cookie
    const createdTab = await chrome.tabs.create({
      url: urlJobs[0].url,
      active: false,
    });
    tempTabId = createdTab.id;

    const firstHtml = await waitForTabReadyAndClearCf(tempTabId);
    const fetchedByUrl = {};
    if (firstHtml && !isCloudflareBlocked(firstHtml)) {
      fetchedByUrl[urlJobs[0].url] = firstHtml;
    }

    const remainingUrls = Array.from(
      new Set(urlJobs.map((j) => j.url).filter((u) => !fetchedByUrl[u]))
    );

    for (let i = 0; i < remainingUrls.length; i += 6) {
      const chunk = remainingUrls.slice(i, i + 6);
      const chunkRes = await fetchBatchInsideTab(tempTabId, chunk);
      for (const [u, html] of Object.entries(chunkRes)) {
        if (typeof html === 'string' && !isCloudflareBlocked(html)) {
          fetchedByUrl[u] = html;
        }
      }
    }

    const perMatch = new Map();
    for (const job of urlJobs) {
      const html = fetchedByUrl[job.url];
      if (!html) continue;
      if (!perMatch.has(job.id)) perMatch.set(job.id, {});
      perMatch.get(job.id)[job.tab] = html;
    }

    let updatedCount = 0;
    let touchedLive = Boolean(pendingRes.hasLiveMatches);

    for (const [matchId, tabs] of perMatch.entries()) {
      await setStatus({
        running: true,
        message: `Supabase'e kaydediliyor (${updatedCount + 1}/${perMatch.size})...`,
      });
      const res = await callKtffSync(supabaseUrl, serviceRoleKey, {
        mode: 'ingest-detail',
        matchId,
        summaryHtml: tabs.summary || '',
        eventsHtml: tabs.events || '',
        infoHtml: tabs.info || '',
        lineupsHtml: tabs.lineups || '',
      });
      if (res && res.ok) {
        updatedCount += 1;
      }
    }

    if (updatedCount > 0 && touchedLive) {
      await callKtffSync(supabaseUrl, serviceRoleKey, { mode: 'live' }, '?mode=live').catch(
        () => {}
      );
    }

    const remainingEstimate = Math.max(0, pendingList.length - updatedCount);
    const doneMsg =
      updatedCount > 0
        ? `${updatedCount} maç detayı güncellendi! (Kalan tahmini: ${remainingEstimate})`
        : 'KTFF sayfalarından yeni veri alınamadı.';

    await setStatus({
      running: false,
      lastRunAt: new Date().toISOString(),
      pendingCount: remainingEstimate,
      updatedCount,
      error: '',
      message: doneMsg,
    });

    return { ok: true, updatedCount, remainingEstimate, message: doneMsg };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await setStatus({
      running: false,
      lastRunAt: new Date().toISOString(),
      error: errMsg,
      message: `Hata: ${errMsg}`,
    });
    return { ok: false, error: errMsg };
  } finally {
    if (tempTabId !== null) {
      await chrome.tabs.remove(tempTabId).catch(() => {});
    }
  }
}

chrome.runtime.onInstalled.addListener(() => {
  configureAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  configureAlarm();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    runDetailSync({ manual: false });
  }
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.type === 'RUN_SYNC_NOW') {
    runDetailSync({ manual: true }).then(sendResponse);
    return true;
  }
  if (msg?.type === 'UPDATE_ALARM') {
    configureAlarm().then(() => sendResponse({ ok: true }));
    return true;
  }
  return false;
});
