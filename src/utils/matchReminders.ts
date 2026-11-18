import type { MatchReminder } from '../types';

const LEGACY_STORAGE_KEY = 'cegaajans_match_reminders';
const STORAGE_KEY = 'cegaajans_match_reminders_v2';

export function pruneStaleMatchReminders(
  reminders: MatchReminder[],
  now = Date.now()
): MatchReminder[] {
  return reminders.filter((r) => {
    if (!r || !r.matchId || r.finishedNotified) return false;
    const kickoffAt = r.kickoffAt || parseTurkishMatchDateTime(r.dateLabel, r.time);
    if (typeof kickoffAt === 'number' && now > kickoffAt + 120 * 60_000) {
      return false;
    }
    return true;
  });
}


const TR_MONTHS: Record<string, number> = {
  ocak: 1,
  şubat: 2,
  subat: 2,
  mart: 3,
  nisan: 4,
  mayıs: 5,
  mayis: 5,
  haziran: 6,
  temmuz: 7,
  ağustos: 8,
  agustos: 8,
  eylül: 9,
  eylul: 9,
  ekim: 10,
  kasım: 11,
  kasim: 11,
  aralık: 12,
  aralik: 12,
};

export function parseTurkishMatchDateTime(
  dateLabel?: string,
  time?: string
): number | undefined {
  const combined = `${dateLabel || ''} ${time || ''}`.trim();
  if (!combined) return undefined;

  const dateMatch = combined.match(/(\d{1,2})\s+([A-Za-zÇĞİÖŞÜçğıöşü]+)\s+(20\d{2})/);
  const timeMatch = (time || combined).match(/(\d{1,2})[:.](\d{2})/);

  if (!dateMatch) return undefined;

  const day = Number.parseInt(dateMatch[1], 10);
  const monthKey = dateMatch[2].toLocaleLowerCase('tr-TR');
  const year = Number.parseInt(dateMatch[3], 10);
  const month = TR_MONTHS[monthKey];

  if (!month || !Number.isFinite(day) || !Number.isFinite(year)) {
    return undefined;
  }

  const hour = timeMatch ? Number.parseInt(timeMatch[1], 10) : 14;
  const minute = timeMatch ? Number.parseInt(timeMatch[2], 10) : 0;

  // Cyprus timezone: EEST (+03:00) Apr-Oct, EET (+02:00) Nov-Mar
  const tzOffset = month >= 4 && month <= 10 ? '+03:00' : '+02:00';
  const iso = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}T${String(
    hour
  ).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00${tzOffset}`;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : undefined;
}

export function isMatchWithinMinutesOfStarting(
  match: {
    dateLabel?: string;
    time?: string;
    isLive?: boolean;
    isPlayed?: boolean;
  },
  minutes = 30,
  now = Date.now()
): boolean {
  if (match.isPlayed || match.isLive) return false;
  const kickoffAt = parseTurkishMatchDateTime(match.dateLabel, match.time);
  if (typeof kickoffAt !== 'number') return false;
  const diffMs = kickoffAt - now;
  return diffMs > 0 && diffMs <= minutes * 60_000;
}

export function isReminderWithinMinutesOfStarting(
  reminder: MatchReminder,
  minutes = 30,
  now = Date.now()
): boolean {
  if (reminder.kickoffNotified || reminder.finishedNotified) return false;
  const kickoffAt =
    reminder.kickoffAt || parseTurkishMatchDateTime(reminder.dateLabel, reminder.time);
  if (typeof kickoffAt !== 'number') return false;
  const diffMs = kickoffAt - now;
  return diffMs > 0 && diffMs <= minutes * 60_000;
}

export function loadMatchReminders(): MatchReminder[] {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return pruneStaleMatchReminders(parsed as MatchReminder[]);
  } catch {
    return [];
  }
}

export function saveMatchReminders(reminders: MatchReminder[]): void {
  try {
    localStorage.removeItem(LEGACY_STORAGE_KEY);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(pruneStaleMatchReminders(reminders)));
  } catch {
    // Ignore storage errors
  }
}

export function playMatchAlertSound(
  kind: 'reminder' | 'kickoff' | 'goal' | 'fulltime' | 'test' = 'reminder'
): void {
  if (typeof window === 'undefined') return;

  try {
    if ('vibrate' in navigator) {
      navigator.vibrate(kind === 'goal' ? [220, 90, 220, 90, 300] : [180, 80, 180]);
    }
  } catch {
    // Ignore vibration errors
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes =
      kind === 'goal'
        ? [587.33, 783.99, 1046.5, 1318.5] // D5 - G5 - C6 - E6 stadium goal fanfare
        : kind === 'kickoff'
          ? [659.25, 880, 1174.66] // E5 - A5 - D6 kickoff whistle chime
          : [523.25, 659.25, 783.99]; // C5 - E5 - G5 pleasant reminder chime

    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = kind === 'goal' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.13);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.13);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.13 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.13 + 0.28);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.13);
      osc.stop(now + idx * 0.13 + 0.3);
    });

    setTimeout(() => {
      ctx.close().catch(() => {});
    }, 1500);
  } catch {
    // Ignore Web Audio API restrictions if not yet interacted
  }
}

export async function requestBrowserNotificationPermission(): Promise<
  'granted' | 'denied' | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  if (Notification.permission === 'granted') {
    return 'granted';
  }
  if (Notification.permission === 'denied') {
    return 'denied';
  }
  try {
    const result = await Notification.requestPermission();
    return result === 'granted' ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export function sendBrowserMatchNotification(title: string, body: string, tag?: string): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  const resolvedTag = tag || `cegaajans-match-${Date.now()}`;
  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            icon: '/assets/aistudio/LOGO_KOPYA_G_LGEL__9f2929be.png',
            tag: resolvedTag,
          })
        )
        .catch(() => {});
    }
  } catch {
    // Ignore SW notification fallback
  }

  try {
    new Notification(title, {
      body,
      icon: '/assets/aistudio/LOGO_KOPYA_G_LGEL__9f2929be.png',
      tag: resolvedTag,
    });
    return true;
  } catch {
    return false;
  }
}
