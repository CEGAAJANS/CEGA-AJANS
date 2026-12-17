const DEFAULT_SUPABASE_URL = 'https://vgnwzczkskytuozuducz.supabase.co';

const urlInput = document.getElementById('supabaseUrl');
const keyInput = document.getElementById('serviceRoleKey');
const autoToggle = document.getElementById('autoSyncToggle');
const saveBtn = document.getElementById('saveBtn');
const syncNowBtn = document.getElementById('syncNowBtn');
const saveNotice = document.getElementById('saveNotice');
const statusMessage = document.getElementById('statusMessage');
const statusMeta = document.getElementById('statusMeta');

function renderStatus(status) {
  if (!status) {
    statusMessage.textContent = 'Henüz çalıştırılmadı.';
    statusMessage.className = 'status-box';
    statusMeta.textContent = '';
    syncNowBtn.disabled = false;
    syncNowBtn.textContent = 'Eksik Maçları Şimdi Doldur';
    return;
  }

  statusMessage.textContent = status.message || 'Hazır.';
  statusMessage.className = status.error ? 'status-box status-err' : 'status-box';

  const parts = [];
  if (status.lastRunAt) {
    const dt = new Date(status.lastRunAt);
    parts.push(`Son çalışma: ${dt.toLocaleTimeString('tr-TR')}`);
  }
  if (typeof status.updatedCount === 'number') {
    parts.push(`Güncellenen: ${status.updatedCount}`);
  }
  if (typeof status.pendingCount === 'number') {
    parts.push(`Kalan eksik: ${status.pendingCount}`);
  }
  statusMeta.textContent = parts.join(' • ');

  syncNowBtn.disabled = Boolean(status.running);
  syncNowBtn.textContent = status.running ? 'Çekiliyor...' : 'Eksik Maçları Şimdi Doldur';
}

async function loadInitial() {
  const data = await chrome.storage.local.get([
    'supabaseUrl',
    'serviceRoleKey',
    'autoSync',
    'syncStatus',
  ]);
  urlInput.value = data.supabaseUrl || DEFAULT_SUPABASE_URL;
  keyInput.value = data.serviceRoleKey || '';
  autoToggle.checked = Boolean(data.autoSync);
  renderStatus(data.syncStatus);
}

function detectWrongSupabaseKey(rawKey) {
  const k = String(rawKey || '').trim();
  if (!k) return 'Lütfen Supabase Service Role Key girin.';
  if (k.startsWith('sb_publishable_')) {
    return 'Yanlışlıkla "Publishable" anahtarını girdiniz. API Keys (Legacy) sekmesindeki "service_role" (Reveal ile açılan) anahtarı kopyalayın.';
  }
  const parts = k.split('.');
  if (parts.length === 3) {
    try {
      const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const payload = JSON.parse(atob(b64));
      if (payload && payload.role === 'anon') {
        return 'Yanlışlıkla üstteki "anon (public)" anahtarını yapıştırdınız! API Keys (Legacy) sayfasında alttaki "service_role" yanındaki Reveal butonuna basıp onu kopyalayın.';
      }
    } catch {
      // Ignore malformed base64
    }
  }
  return '';
}

saveBtn.addEventListener('click', async () => {
  const supabaseUrl = urlInput.value.trim() || DEFAULT_SUPABASE_URL;
  const serviceRoleKey = keyInput.value.trim();
  const keyWarning = detectWrongSupabaseKey(serviceRoleKey);
  if (keyWarning) {
    statusMessage.textContent = keyWarning;
    statusMessage.className = 'status-box status-err';
    return;
  }
  const autoSync = Boolean(autoToggle.checked);
  await chrome.storage.local.set({ supabaseUrl, serviceRoleKey, autoSync });
  await chrome.runtime.sendMessage({ type: 'UPDATE_ALARM' });
  saveNotice.textContent = 'Kaydedildi!';
  setTimeout(() => {
    saveNotice.textContent = 'Yalnızca bu tarayıcıda saklanır.';
  }, 2000);
});

autoToggle.addEventListener('change', async () => {
  await chrome.storage.local.set({ autoSync: Boolean(autoToggle.checked) });
  await chrome.runtime.sendMessage({ type: 'UPDATE_ALARM' });
});

syncNowBtn.addEventListener('click', async () => {
  const supabaseUrl = urlInput.value.trim() || DEFAULT_SUPABASE_URL;
  const serviceRoleKey = keyInput.value.trim();
  const keyWarning = detectWrongSupabaseKey(serviceRoleKey);
  if (keyWarning) {
    statusMessage.textContent = keyWarning;
    statusMessage.className = 'status-box status-err';
    return;
  }
  await chrome.storage.local.set({
    supabaseUrl,
    serviceRoleKey,
    autoSync: Boolean(autoToggle.checked),
  });
  await chrome.runtime.sendMessage({ type: 'UPDATE_ALARM' });
  syncNowBtn.disabled = true;
  syncNowBtn.textContent = 'Çekiliyor...';
  chrome.runtime.sendMessage({ type: 'RUN_SYNC_NOW' }, () => {
    loadInitial();
  });
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes.syncStatus) {
    renderStatus(changes.syncStatus.newValue);
  }
});

loadInitial();
