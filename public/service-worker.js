const CACHE_NAME = 'cegaajans-pwa-v71';
const MEDIA_CACHE_NAME = 'cegaajans-media-cache-v2';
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

function normalizeSwEventKey(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return '';
  const goalMatch = trimmed.match(/^([^:]+):goal:(.+)$/i);
  if (goalMatch) {
    return `${goalMatch[1]}:goal:${goalMatch[2].replace(/\s+/g, '')}`;
  }
  return trimmed;
}

function buildFiredKeySet(list) {
  const out = new Set();
  if (Array.isArray(list)) {
    for (const item of list) {
      const normalized = normalizeSwEventKey(item);
      if (normalized) out.add(normalized);
    }
  }
  return out;
}

function slugifySwClubName(raw) {
  return String(raw || '')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'i')
    .toLowerCase()
    .replace(/ı/g, 'i')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

function buildSwLogoCandidates(explicitUrl, teamName) {
  const candidates = [];
  if (explicitUrl && typeof explicitUrl === 'string') {
    const clean = explicitUrl.trim();
    if (clean.startsWith('/')) {
      candidates.push(`${self.location.origin}${clean}`);
    } else if (/^https?:\/\//i.test(clean) && clean.startsWith(self.location.origin)) {
      candidates.push(clean);
    }
  }
  const slug = slugifySwClubName(teamName);
  if (slug) {
    candidates.push(`${self.location.origin}/assets/teams/${slug}.webp`);
  }
  if (explicitUrl && typeof explicitUrl === 'string' && /^https?:\/\//i.test(explicitUrl.trim())) {
    if (!candidates.includes(explicitUrl.trim())) {
      candidates.push(explicitUrl.trim());
    }
  }
  return candidates;
}

async function fetchBitmapWithFallback(urls) {
  if (typeof createImageBitmap !== 'function') return null;
  for (const url of urls) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      const res = await fetch(url, { mode: 'cors', signal: controller.signal });
      clearTimeout(timer);
      if (!res || !res.ok) continue;
      const blob = await res.blob();
      if (!blob || blob.size === 0) continue;
      return await createImageBitmap(blob);
    } catch {
      // Try next candidate
    }
  }
  return null;
}

async function buildSwDualTeamBadgeDataUrl(homeLogo, awayLogo, homeTeam, awayTeam) {
  if (typeof OffscreenCanvas === 'undefined') return null;
  const homeUrls = buildSwLogoCandidates(homeLogo, homeTeam);
  const awayUrls = buildSwLogoCandidates(awayLogo, awayTeam);
  if (homeUrls.length === 0 && awayUrls.length === 0) return null;

  try {
    const [bmpHome, bmpAway] = await Promise.all([
      fetchBitmapWithFallback(homeUrls),
      fetchBitmapWithFallback(awayUrls),
    ]);
    if (!bmpHome && !bmpAway) return null;

    const size = 192;
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    const radius = 36;
    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.moveTo(radius, 0);
    ctx.lineTo(size - radius, 0);
    ctx.quadraticCurveTo(size, 0, size, radius);
    ctx.lineTo(size, size - radius);
    ctx.quadraticCurveTo(size, size, size - radius, size);
    ctx.lineTo(radius, size);
    ctx.quadraticCurveTo(0, size, 0, size - radius);
    ctx.lineTo(0, radius);
    ctx.quadraticCurveTo(0, 0, radius, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = '#E4E4E7';
    ctx.lineWidth = 3;
    ctx.stroke();

    const drawFit = (bmp, x, y, w, h) => {
      const scale = Math.min(w / (bmp.width || 1), h / (bmp.height || 1));
      const dw = (bmp.width || 1) * scale;
      const dh = (bmp.height || 1) * scale;
      ctx.drawImage(bmp, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
    };

    if (bmpHome && bmpAway) {
      drawFit(bmpHome, 14, 52, 76, 88);
      drawFit(bmpAway, 102, 52, 76, 88);
    } else if (bmpHome) {
      drawFit(bmpHome, 36, 36, 120, 120);
    } else if (bmpAway) {
      drawFit(bmpAway, 36, 36, 120, 120);
    }

    if (typeof bmpHome?.close === 'function') bmpHome.close();
    if (typeof bmpAway?.close === 'function') bmpAway.close();

    const pngBlob = await canvas.convertToBlob({ type: 'image/png' });
    const bytes = new Uint8Array(await pngBlob.arrayBuffer());
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    }
    return `data:image/png;base64,${btoa(binary)}`;
  } catch {
    return null;
  }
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
            `${state.supabaseUrl}/rest/v1/matches?select=id,home_team,away_team,home_logo,away_logo,home_score,away_score,status,minute,is_half_time,half_time_score,match_time,league,events&id=in.(${tracked.map((t) => encodeURIComponent(t.matchId)).join(',')})`,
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

          const normSw = (v) =>
            String(v || '')
              .replace(/İ/g, 'i')
              .replace(/I/g, 'i')
              .toLowerCase()
              .replace(/ı/g, 'i')
              .replace(/ğ/g, 'g')
              .replace(/ü/g, 'u')
              .replace(/ş/g, 's')
              .replace(/ö/g, 'o')
              .replace(/ç/g, 'c')
              .trim();
          const st = normSw(row.status);
          const min = normSw(row.minute);
          const combinedSw = `${st} ${min}`.trim();
          const isETHT =
            Boolean(row.is_half_time) &&
            (st.includes('uzatma') || min.includes('uzatma') || st === 'uzt iy' || min === 'uzt iy');
          const isHT =
            Boolean(row.is_half_time) ||
            st.includes('devre arasi') ||
            st === 'devre' ||
            st === 'iy' ||
            st === 'i.y.' ||
            st === 'ht' ||
            st === 'da' ||
            min === 'iy' ||
            min === 'i.y.' ||
            min === 'ht' ||
            min === 'da' ||
            min === 'devre' ||
            min.includes('devre arasi');
          const isRegularHT = isHT && !isETHT;
          const isPlayed =
            !isHT &&
            (st.includes('sonucu') ||
              st.includes('penaltilarla') ||
              (!st.startsWith('canli') && st.includes('pen.')) ||
              st === 'ms' ||
              st === 'ft' ||
              st === 'bitti' ||
              st === 'aet' ||
              st === 'pen');
          const isLive =
            isHT ||
            (!isPlayed &&
              (st.includes('canli') ||
                st.includes('uzatma') ||
                st.includes('penalt') ||
                /^\d+/.test(min)));
          const isShootoutSw = (ev) =>
            Boolean(ev) &&
            (/^\d+\.\s*p\b/i.test(String(ev.minute || '').trim()) ||
              /seri\s*penalt|shootout|ka[çc][ıi]rd[ıi]/i.test(String(ev.detail || '')));
          const evListSw = Array.isArray(row.events) ? row.events : [];
          const minDigitHit = String(row.minute || row.status || '').match(/^(\d{1,3})/);
          const clockMinNum = minDigitHit ? Number.parseInt(minDigitHit[1], 10) : 0;
          const isKnockoutSw = /\bkupa\b|kupasi|\bcup\b|\beleme\b|play[- ]?off|\bbaraj\b|\bfinal\b|super\s*kupa/i.test(
            normSw(row.league || '')
          );
          const isPenLive =
            isKnockoutSw &&
            isLive &&
            !isPlayed &&
            (combinedSw.includes('penalt') || evListSw.some((ev) => isShootoutSw(ev)));
          const isET2HLive =
            isKnockoutSw &&
            isLive &&
            !isHT &&
            !isPlayed &&
            !isPenLive &&
            (clockMinNum >= 106 || combinedSw.includes('uzatma 2'));
          const isETLive =
            isKnockoutSw &&
            isLive &&
            !isPlayed &&
            (isETHT ||
              isET2HLive ||
              isPenLive ||
              clockMinNum >= 91 ||
              combinedSw.includes('uzatma') ||
              combinedSw.includes('uzt') ||
              st === 'et');
          const scoreStr = `${row.home_score ?? 0} - ${row.away_score ?? 0}`;
          const kickoffMs = row.match_time ? Date.parse(row.match_time) : snap.kickoffAt || NaN;

          let hasActiveWebPushSub = false;
          try {
            if (self.registration && self.registration.pushManager) {
              hasActiveWebPushSub = Boolean(await self.registration.pushManager.getSubscription());
            }
          } catch {
            hasActiveWebPushSub = false;
          }

          const pushLocalIfMissing = async (eventKey, title, body, tag) => {
            const canonicalKey = normalizeSwEventKey(eventKey);
            if (!canonicalKey || firedSet.has(canonicalKey)) return;
            firedSet.add(canonicalKey);
            if (hasActiveWebPushSub) return;
            if (self.registration && self.registration.showNotification) {
              const dualIcon = await buildSwDualTeamBadgeDataUrl(
                snap.homeLogo || row.home_logo,
                snap.awayLogo || row.away_logo,
                row.home_team,
                row.away_team
              );
              await self.registration.showNotification(title, {
                body,
                icon: dualIcon || '/assets/aistudio/app-icon-192-v3.png',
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
                ? `Maç 30 dakikaya başlayacak\n${row.league || 'KTFF'}`
                : `Maç ${roundedLeft} dakikaya başlayacak\n${row.league || 'KTFF'}`;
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
              `${row.home_team} - ${row.away_team}\nKarşılaşma başladı`,
              `cegaajans-sync-${id}-kickoff`
            );
            snap.kickoffNotified = true;
          }

          const parseSwScorePair = (raw) => {
            const m = String(raw || '').match(/^\s*(\d{1,2})\s*[-–:]\s*(\d{1,2})\s*$/);
            return m ? [Number.parseInt(m[1], 10), Number.parseInt(m[2], 10)] : null;
          };
          const prevSwScore = parseSwScorePair(snap.lastScore);
          const nextSwScore = parseSwScorePair(scoreStr);
          const isValidSwGoalIncrease =
            nextSwScore !== null &&
            nextSwScore[0] + nextSwScore[1] > 0 &&
            prevSwScore !== null &&
            (nextSwScore[0] > prevSwScore[0] || nextSwScore[1] > prevSwScore[1]);

          if (
            isLive &&
            !isPenLive &&
            snap.kickoffNotified &&
            isValidSwGoalIncrease
          ) {
            const goals = evListSw.filter((e) => e && e.type === 'goal' && !isShootoutSw(e));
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
                ? `${latestGoal.minute || row.minute || ''} ${latestGoal.player} · Canlı`
                : `${row.minute ? `${row.minute} · ` : ''}Canlı`;
            await pushLocalIfMissing(
              `${id}:goal:${scoreStr.replace(/\s+/g, '')}`,
              `⚽ GOL! (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}\n${goalDetail}`,
              `cegaajans-sync-${id}-goal-${scoreStr.replace(/\s+/g, '')}`
            );
          }

          if (isRegularHT && !snap.halfTimeNotified && !isETLive && !snap.extraTimeNotified) {
            await pushLocalIfMissing(
              `${id}:halftime`,
              `⏱️ İY · İlk Yarı Sona Erdi (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}\nDevre Arası`,
              `cegaajans-sync-${id}-ht`
            );
            snap.halfTimeNotified = true;
          }

          const parseSwMin = (raw) => {
            const trimmed = String(raw || '').trim();
            const apo = trimmed.match(/\b(\d{1,3})(?:\+\d{1,2})?\s*['’]/);
            if (apo) return Number.parseInt(apo[1], 10);
            const bare = trimmed.match(/^(\d{1,3})(?:\+\d{1,2})?$/);
            return bare ? Number.parseInt(bare[1], 10) : null;
          };
          const elapsedMin = Number.isFinite(kickoffMs) ? (now - kickoffMs) / 60000 : NaN;
          const isPlausibleSecondHalfSw = (() => {
            if (!isLive || isHT || isPlayed) return false;
            const combined = `${st} ${min}`.trim();
            if (
              combined.includes('1. devre') ||
              combined.includes('1. yari') ||
              combined.includes('ilk yari') ||
              combined.includes('devre arasi')
            ) {
              return false;
            }
            const explicitMin = parseSwMin(row.minute) ?? parseSwMin(row.status);
            if (explicitMin !== null) {
              if (explicitMin <= 45) return false;
              if (explicitMin >= 46 && explicitMin <= 130) return true;
            }
            if (
              combined.includes('2. devre') ||
              combined.includes('2. yari') ||
              combined.includes('ikinci devre') ||
              combined.includes('ikinci yari') ||
              combined.includes('uzatma')
            ) {
              return true;
            }
            for (const ev of evListSw) {
              if (isShootoutSw(ev)) continue;
              const evMin = parseSwMin(ev && ev.minute);
              if (evMin !== null && evMin >= 46 && evMin <= 130) return true;
            }
            return Number.isFinite(elapsedMin) && elapsedMin >= 59;
          })();

          if (
            snap.halfTimeNotified &&
            isLive &&
            !isHT &&
            !isPlayed &&
            !snap.secondHalfNotified &&
            !isETLive &&
            !snap.extraTimeNotified &&
            isPlausibleSecondHalfSw
          ) {
            await pushLocalIfMissing(
              `${id}:secondhalf`,
              `🔴 CANLI · 2. Yarı Başladı (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}\nİkinci yarı başladı`,
              `cegaajans-sync-${id}-2h`
            );
            snap.secondHalfNotified = true;
          }

          if (isETLive && !isPenLive && !snap.extraTimeNotified) {
            await pushLocalIfMissing(
              `${id}:extratime`,
              `⏱️ UZT · Uzatmalara Gidildi (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}\nNormal süre berabere · Uzatmalar başlıyor`,
              `cegaajans-sync-${id}-et`
            );
            snap.halfTimeNotified = true;
            snap.secondHalfNotified = true;
            snap.extraTimeNotified = true;
          }

          if (snap.extraTimeNotified && isETHT && !snap.extraTimeHtNotified) {
            await pushLocalIfMissing(
              `${id}:extratimeht`,
              `⏱️ UZT İY · Uzatma Devre Arası (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}\nUzatma ilk devresi sona erdi`,
              `cegaajans-sync-${id}-etht`
            );
            snap.extraTimeHtNotified = true;
          }

          if ((snap.extraTimeHtNotified || snap.extraTimeNotified) && isET2HLive && !snap.extraTime2hNotified) {
            await pushLocalIfMissing(
              `${id}:extratime2h`,
              `🔴 UZT · Uzatma 2. Devre (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}\nUzatma ikinci devresi başladı`,
              `cegaajans-sync-${id}-et2h`
            );
            snap.extraTime2hNotified = true;
          }

          if (isPenLive && !snap.penaltiesNotified) {
            await pushLocalIfMissing(
              `${id}:penalties`,
              `🥅 PEN · Penaltılara Gidildi (${row.league || 'KTFF'})`,
              `${row.home_team} ${scoreStr} ${row.away_team}\nSeri penaltı atışları başladı`,
              `cegaajans-sync-${id}-pen`
            );
            snap.halfTimeNotified = true;
            snap.secondHalfNotified = true;
            snap.extraTimeNotified = true;
            snap.penaltiesNotified = true;
          }

          if (
            isPlayed &&
            !isHT &&
            !snap.finishedNotified &&
            snap.kickoffNotified &&
            (!Number.isFinite(elapsedMin) || elapsedMin >= 96 || st.includes('pen.') || st.includes('penalt') || st.includes('uzt') || st.includes('uzatma'))
          ) {
            const penMatchSw = String(row.status || '').match(/pen\.\s*(\d{1,2})\s*[-:]\s*(\d{1,2})/i);
            const isPenDone = Boolean(penMatchSw) || st.includes('penalt') || st.includes('pen.');
            const isEtDone = !isPenDone && (st.includes('uzatma') || st.includes('uzt') || st === 'aet');
            let ftTitle = `⏱️ MS · Maç Sonucu (${row.league || 'KTFF'})`;
            let ftSub = row.half_time_score ? `İY: ${row.half_time_score}` : 'Maç Sonucu';

            if (isPenDone) {
              let penWinner = '';
              if (penMatchSw) {
                const ph = Number.parseInt(penMatchSw[1], 10);
                const pa = Number.parseInt(penMatchSw[2], 10);
                if (ph > pa) penWinner = row.home_team;
                else if (pa > ph) penWinner = row.away_team;
              }
              ftTitle = `🥅 PEN · Penaltılarla Bitti (${row.league || 'KTFF'})`;
              ftSub = [
                penMatchSw ? `Pen: ${penMatchSw[1]} - ${penMatchSw[2]}` : 'Penaltılarla Bitti',
                penWinner ? `Tur Atlayan: ${penWinner}` : '',
              ]
                .filter(Boolean)
                .join(' · ');
            } else if (isEtDone) {
              const hs = Number.parseInt(String(row.home_score ?? '0'), 10);
              const as = Number.parseInt(String(row.away_score ?? '0'), 10);
              const etWinner = hs > as ? row.home_team : as > hs ? row.away_team : '';
              ftTitle = `⏱️ UZT · Uzatma Sonucu (${row.league || 'KTFF'})`;
              ftSub = etWinner ? `Tur Atlayan: ${etWinner}` : 'Uzatma Sonucu';
            }

            await pushLocalIfMissing(
              `${id}:fulltime`,
              ftTitle,
              `${row.home_team} ${scoreStr} ${row.away_team}\n${ftSub}`,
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
        const mergedSet = buildFiredKeySet([
          ...(Array.isArray(existing?.firedKeys) ? existing.firedKeys : []),
          ...(Array.isArray(incoming.firedKeys) ? incoming.firedKeys : []),
        ]);
        const mergedFired = Array.from(mergedSet).slice(-350);
        await writeSwSyncState({
          ...incoming,
          firedKeys: mergedFired,
        });
        const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        for (const client of clients) {
          client.postMessage({
            type: 'SW_MATCH_STATE_UPDATED',
            firedKeys: mergedFired,
          });
        }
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
      let title = 'Canlı Skor Bildirimi';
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

      let trackedMatchSnapshot = null;
      try {
        const matchId = customData.matchId ? String(customData.matchId) : '';
        const phase = customData.statusPhase ? String(customData.statusPhase) : '';
        const scoreText = customData.scoreText ? String(customData.scoreText) : '';
        const state = await readSwSyncState();
        if (state && Array.isArray(state.trackedMatches) && matchId) {
          trackedMatchSnapshot =
            state.trackedMatches.find((m) => m.matchId === matchId) || null;
        }
        if (matchId && phase && phase !== 'test') {
          const eventKey = normalizeSwEventKey(
            phase === 'goal' && scoreText
              ? `${matchId}:goal:${scoreText.replace(/\s+/g, '')}`
              : `${matchId}:${phase}`
          );

          const baseState =
            state && typeof state === 'object' ? state : { trackedMatches: [], firedKeys: [] };
          const fired = buildFiredKeySet(baseState.firedKeys);
          fired.add(eventKey);
          const firedKeys = Array.from(fired).slice(-350);
          await writeSwSyncState({ ...baseState, firedKeys, lastPushAt: Date.now() });

          const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
          for (const client of clients) {
            client.postMessage({
              type: 'PUSH_STATE_SYNCED',
              eventKey,
              matchId,
              phase,
              scoreText,
            });
          }
        }
      } catch {
        // Non-blocking sync state update
      }

      const pushHomeLogo =
        (typeof customData.homeLogo === 'string' && customData.homeLogo) ||
        trackedMatchSnapshot?.homeLogo ||
        '';
      const pushAwayLogo =
        (typeof customData.awayLogo === 'string' && customData.awayLogo) ||
        trackedMatchSnapshot?.awayLogo ||
        '';
      const pushHomeTeam =
        (typeof customData.homeTeam === 'string' && customData.homeTeam) ||
        trackedMatchSnapshot?.homeTeam ||
        '';
      const pushAwayTeam =
        (typeof customData.awayTeam === 'string' && customData.awayTeam) ||
        trackedMatchSnapshot?.awayTeam ||
        '';
      const dualBadgeIcon = await buildSwDualTeamBadgeDataUrl(
        pushHomeLogo,
        pushAwayLogo,
        pushHomeTeam,
        pushAwayTeam
      );

      await self.registration.showNotification(title, {
        body,
        icon: dualBadgeIcon || icon,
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

  // Never intercept Vite dev modules, HMR scripts, or live API / photo proxy endpoints
  if (
    url.origin === self.location.origin &&
    (url.pathname.startsWith('/@') ||
      url.pathname.startsWith('/api/') ||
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
      (url.hostname.endsWith('.r2.dev') ||
        (url.hostname.endsWith('.supabase.co') &&
          url.pathname.includes('/storage/v1/object/public/'))) &&
      !url.hostname.includes('onesignal') &&
      !url.hostname.includes('ktff.org');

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
