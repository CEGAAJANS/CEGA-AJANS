import type { MatchReminder } from '../types';
import { getCyprusOffsetStringForLocal } from '../data/supabaseMatches';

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

  // KKTC resmi saat dilimi: Ekim son Pazar – Mart son Pazar UTC+2, yaz saati UTC+3
  const tzOffset = getCyprusOffsetStringForLocal(year, month, day, hour);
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

export type MatchAlertSoundKind =
  | 'reminder'
  | 'kickoff'
  | 'goal'
  | 'halftime'
  | 'fulltime'
  | 'test';

export type MatchSoundPackId = 'cega-stadium' | 'referee-classic' | 'broadcast-chime' | 'muted';

export interface MatchSoundPackOption {
  id: MatchSoundPackId;
  nameTr: string;
  nameEn: string;
  descTr: string;
  descEn: string;
}

export const MATCH_SOUND_PACKS: MatchSoundPackOption[] = [
  {
    id: 'cega-stadium',
    nameTr: 'CegaAjans Stadyum İmzası',
    nameEn: 'CegaAjans Stadium Signature',
    descTr: 'Özgün hakem düdüğü, tribün dalgası ve gol fanfarı',
    descEn: 'Custom referee whistle, crowd swell & goal fanfare',
  },
  {
    id: 'referee-classic',
    nameTr: 'Saha Hakem Düdüğü',
    nameEn: 'Pitch Referee Whistle',
    descTr: 'Yalnızca gerçekçi tekli, ikili ve üçlü maç düdükleri',
    descEn: 'Pure realistic single, double & triple whistle cues',
  },
  {
    id: 'broadcast-chime',
    nameTr: 'Canlı Yayın Stüdyosu',
    nameEn: 'Live Broadcast Studio',
    descTr: 'Modern TV skor stüdyosu armonik bildirim tonları',
    descEn: 'Crisp sports TV broadcast harmonic stings',
  },
  {
    id: 'muted',
    nameTr: 'Sessiz (Sadece Titreşim)',
    nameEn: 'Silent (Vibrate Only)',
    descTr: 'Ses çalmaz, yalnızca görsel kart ve titreşim verir',
    descEn: 'No audio; visual alert cards and vibration only',
  },
];

const SOUND_PACK_STORAGE_KEY = 'cegaajans_match_sound_pack_v1';

export function loadMatchSoundPack(): MatchSoundPackId {
  if (typeof window === 'undefined') return 'cega-stadium';
  try {
    const saved = localStorage.getItem(SOUND_PACK_STORAGE_KEY);
    if (
      saved === 'cega-stadium' ||
      saved === 'referee-classic' ||
      saved === 'broadcast-chime' ||
      saved === 'muted'
    ) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return 'cega-stadium';
}

export function saveMatchSoundPack(pack: MatchSoundPackId): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SOUND_PACK_STORAGE_KEY, pack);
  } catch {
    // Ignore storage errors
  }
}

let sharedAudioCtx: AudioContext | null = null;

function getSharedAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function createNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);
  // Pink-ish weighted noise for warmer stadium air & whistle breath
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.11;
  }
  return buffer;
}

/** Synthesizes an authentic Fox-40 / pea-trill football referee whistle blast */
function scheduleRefereeWhistle(
  ctx: AudioContext,
  dest: AudioNode,
  startAt: number,
  duration: number,
  options?: { baseFreq?: number; volume?: number; endDropHz?: number }
): void {
  const baseFreq = options?.baseFreq ?? 2840;
  const volume = options?.volume ?? 0.22;
  const endDropHz = options?.endDropHz ?? 90;

  const blastGain = ctx.createGain();
  blastGain.gain.setValueAtTime(0.0001, startAt);
  blastGain.gain.linearRampToValueAtTime(volume, startAt + 0.018);
  blastGain.gain.setValueAtTime(volume * 0.94, startAt + Math.max(0.025, duration - 0.045));
  blastGain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  blastGain.connect(dest);

  // Dual detuned tones create the unmistakable pealess stadium whistle resonance
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'sine';
  osc2.type = 'triangle';
  osc1.frequency.setValueAtTime(baseFreq, startAt);
  osc2.frequency.setValueAtTime(baseFreq + 138, startAt);
  osc1.frequency.linearRampToValueAtTime(baseFreq - endDropHz, startAt + duration);
  osc2.frequency.linearRampToValueAtTime(baseFreq + 138 - endDropHz, startAt + duration);

  // Pea trill LFO (29 Hz rapid pitch flutter)
  const trillLfo = ctx.createOscillator();
  const trillDepth = ctx.createGain();
  trillLfo.type = 'sine';
  trillLfo.frequency.setValueAtTime(29, startAt);
  trillDepth.gain.setValueAtTime(62, startAt);
  trillLfo.connect(trillDepth);
  trillDepth.connect(osc1.frequency);
  trillDepth.connect(osc2.frequency);

  const osc2Gain = ctx.createGain();
  osc2Gain.gain.setValueAtTime(0.45, startAt);

  // Crisp breath-air bandpass noise layered onto the whistle
  const noiseSrc = ctx.createBufferSource();
  noiseSrc.buffer = createNoiseBuffer(ctx, duration + 0.05);
  const noiseFilter = ctx.createBiquadFilter();
  noiseFilter.type = 'bandpass';
  noiseFilter.frequency.setValueAtTime(3250, startAt);
  noiseFilter.Q.setValueAtTime(2.6, startAt);
  const noiseGain = ctx.createGain();
  noiseGain.gain.setValueAtTime(0.28, startAt);
  noiseSrc.connect(noiseFilter);
  noiseFilter.connect(noiseGain);
  noiseGain.connect(blastGain);

  osc1.connect(blastGain);
  osc2.connect(osc2Gain);
  osc2Gain.connect(blastGain);

  osc1.start(startAt);
  osc2.start(startAt);
  trillLfo.start(startAt);
  noiseSrc.start(startAt);

  const stopAt = startAt + duration + 0.02;
  osc1.stop(stopAt);
  osc2.stop(stopAt);
  trillLfo.stop(stopAt);
  noiseSrc.stop(stopAt);
}

/** Synthesizes a tight leather-football kick thump */
function scheduleBallKickThump(
  ctx: AudioContext,
  dest: AudioNode,
  startAt: number,
  volume = 0.42
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(135, startAt);
  osc.frequency.exponentialRampToValueAtTime(44, startAt + 0.13);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.16);

  osc.connect(gain);
  gain.connect(dest);
  osc.start(startAt);
  osc.stop(startAt + 0.18);
}

/** Synthesizes a warm stadium crowd roar swell */
function scheduleCrowdSwell(
  ctx: AudioContext,
  dest: AudioNode,
  startAt: number,
  duration = 0.85,
  volume = 0.24
): void {
  const src = ctx.createBufferSource();
  src.buffer = createNoiseBuffer(ctx, duration + 0.1);

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(420, startAt);
  filter.frequency.exponentialRampToValueAtTime(1450, startAt + duration * 0.55);
  filter.frequency.exponentialRampToValueAtTime(680, startAt + duration);
  filter.Q.setValueAtTime(0.95, startAt);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + duration * 0.32);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  src.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  src.start(startAt);
  src.stop(startAt + duration + 0.04);
}

/** Synthesizes a warm Mediterranean stadium brass note */
function scheduleStadiumBrassNote(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startAt: number,
  duration: number,
  volume = 0.16
): void {
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(2400, startAt);
  filter.frequency.exponentialRampToValueAtTime(980, startAt + duration);

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + 0.025);
  gain.gain.setValueAtTime(volume * 0.82, startAt + Math.max(0.04, duration * 0.65));
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  const oscMain = ctx.createOscillator();
  const oscDetune = ctx.createOscillator();
  const oscSub = ctx.createOscillator();
  oscMain.type = 'sawtooth';
  oscDetune.type = 'sawtooth';
  oscSub.type = 'triangle';

  oscMain.frequency.setValueAtTime(freq, startAt);
  oscDetune.frequency.setValueAtTime(freq * 1.0055, startAt);
  oscSub.frequency.setValueAtTime(freq * 0.5, startAt);

  const subGain = ctx.createGain();
  subGain.gain.setValueAtTime(0.45, startAt);

  oscMain.connect(filter);
  oscDetune.connect(filter);
  oscSub.connect(subGain);
  subGain.connect(filter);

  filter.connect(gain);
  gain.connect(dest);

  oscMain.start(startAt);
  oscDetune.start(startAt);
  oscSub.start(startAt);

  const stopAt = startAt + duration + 0.03;
  oscMain.stop(stopAt);
  oscDetune.stop(stopAt);
  oscSub.stop(stopAt);
}

/** Synthesizes a clean TV sports-broadcast harmonic chime note */
function scheduleBroadcastBell(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startAt: number,
  duration: number,
  volume = 0.18
): void {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  gain.connect(dest);

  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  osc1.type = 'triangle';
  osc2.type = 'sine';
  osc1.frequency.setValueAtTime(freq, startAt);
  osc2.frequency.setValueAtTime(freq * 2, startAt);

  const overtoneGain = ctx.createGain();
  overtoneGain.gain.setValueAtTime(0.28, startAt);

  osc1.connect(gain);
  osc2.connect(overtoneGain);
  overtoneGain.connect(gain);

  osc1.start(startAt);
  osc2.start(startAt);
  osc1.stop(startAt + duration + 0.03);
  osc2.stop(startAt + duration + 0.03);
}

export function playMatchAlertSound(
  kind: MatchAlertSoundKind = 'reminder',
  overridePack?: MatchSoundPackId
): void {
  if (typeof window === 'undefined') return;

  const pack = overridePack || loadMatchSoundPack();

  // Football-themed tactile vibration patterns per match phase
  try {
    if ('vibrate' in navigator) {
      const pattern =
        kind === 'goal' || kind === 'test'
          ? [140, 60, 140, 60, 260]
          : kind === 'fulltime'
            ? [100, 65, 100, 65, 290]
            : kind === 'halftime'
              ? [120, 75, 230]
              : kind === 'kickoff'
                ? [220]
                : [110, 60, 110];
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore vibration errors
  }

  if (pack === 'muted') return;

  try {
    const ctx = getSharedAudioContext();
    if (!ctx) return;

    const now = ctx.currentTime + 0.01;

    // Master dynamics compressor keeps mobile speakers clean and punchy with zero clipping
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.setValueAtTime(-16, now);
    compressor.knee.setValueAtTime(18, now);
    compressor.ratio.setValueAtTime(4, now);
    compressor.attack.setValueAtTime(0.005, now);
    compressor.release.setValueAtTime(0.18, now);

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.9, now);
    compressor.connect(master);
    master.connect(ctx.destination);

    const effectiveKind = kind === 'test' ? 'goal' : kind;

    if (pack === 'referee-classic') {
      if (effectiveKind === 'kickoff') {
        scheduleBallKickThump(ctx, compressor, now, 0.35);
        scheduleRefereeWhistle(ctx, compressor, now + 0.05, 0.54, { baseFreq: 2860, volume: 0.24 });
      } else if (effectiveKind === 'goal') {
        scheduleBallKickThump(ctx, compressor, now, 0.48);
        scheduleCrowdSwell(ctx, compressor, now + 0.04, 0.9, 0.28);
        scheduleRefereeWhistle(ctx, compressor, now + 0.08, 0.22, { baseFreq: 2920, volume: 0.22 });
        scheduleRefereeWhistle(ctx, compressor, now + 0.36, 0.42, { baseFreq: 3020, volume: 0.24 });
      } else if (effectiveKind === 'halftime') {
        scheduleRefereeWhistle(ctx, compressor, now, 0.18, { baseFreq: 2820, volume: 0.22 });
        scheduleRefereeWhistle(ctx, compressor, now + 0.26, 0.46, {
          baseFreq: 2790,
          volume: 0.23,
          endDropHz: 140,
        });
      } else if (effectiveKind === 'fulltime') {
        scheduleRefereeWhistle(ctx, compressor, now, 0.16, { baseFreq: 2840, volume: 0.22 });
        scheduleRefereeWhistle(ctx, compressor, now + 0.23, 0.16, { baseFreq: 2840, volume: 0.22 });
        scheduleRefereeWhistle(ctx, compressor, now + 0.47, 0.62, {
          baseFreq: 2810,
          volume: 0.25,
          endDropHz: 180,
        });
      } else {
        scheduleBallKickThump(ctx, compressor, now, 0.32);
        scheduleRefereeWhistle(ctx, compressor, now + 0.06, 0.22, { baseFreq: 2740, volume: 0.16 });
      }
      return;
    }

    if (pack === 'broadcast-chime') {
      if (effectiveKind === 'goal') {
        const notes = [392.0, 493.88, 587.33, 783.99, 987.77]; // G4 - B4 - D5 - G5 - B5
        notes.forEach((f, idx) => {
          scheduleBroadcastBell(ctx, compressor, f, now + idx * 0.085, 0.45, 0.2);
        });
        scheduleStadiumBrassNote(ctx, compressor, 783.99, now + 0.34, 0.55, 0.13);
      } else if (effectiveKind === 'kickoff') {
        [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
          scheduleBroadcastBell(ctx, compressor, f, now + idx * 0.09, 0.35, 0.18);
        });
      } else if (effectiveKind === 'halftime') {
        [659.25, 587.33, 493.88].forEach((f, idx) => {
          scheduleBroadcastBell(ctx, compressor, f, now + idx * 0.12, 0.36, 0.17);
        });
      } else if (effectiveKind === 'fulltime') {
        [587.33, 493.88, 392.0, 587.33].forEach((f, idx) => {
          scheduleBroadcastBell(ctx, compressor, f, now + idx * 0.11, 0.48, 0.19);
        });
      } else {
        [587.33, 739.99, 880.0].forEach((f, idx) => {
          scheduleBroadcastBell(ctx, compressor, f, now + idx * 0.11, 0.32, 0.16);
        });
      }
      return;
    }

    // Default: 'cega-stadium' — CegaAjans Özel KKTC Stadyum İmzası
    if (effectiveKind === 'goal') {
      // Ball strike + rising stadium crowd swell + bespoke 4-note brass victory fanfare
      scheduleBallKickThump(ctx, compressor, now, 0.5);
      scheduleCrowdSwell(ctx, compressor, now + 0.03, 0.98, 0.28);
      scheduleStadiumBrassNote(ctx, compressor, 392.0, now + 0.07, 0.17, 0.17); // G4
      scheduleStadiumBrassNote(ctx, compressor, 493.88, now + 0.21, 0.17, 0.18); // B4
      scheduleStadiumBrassNote(ctx, compressor, 587.33, now + 0.35, 0.2, 0.19); // D5
      scheduleStadiumBrassNote(ctx, compressor, 783.99, now + 0.51, 0.56, 0.21); // G5 triumphant hold
      scheduleBroadcastBell(ctx, compressor, 1567.98, now + 0.51, 0.45, 0.1); // G6 shimmer
    } else if (effectiveKind === 'kickoff') {
      // Crisp match-start referee whistle + opening kickoff ball strike + bright chime
      scheduleRefereeWhistle(ctx, compressor, now, 0.46, { baseFreq: 2880, volume: 0.21 });
      scheduleBallKickThump(ctx, compressor, now + 0.42, 0.42);
      scheduleBroadcastBell(ctx, compressor, 783.99, now + 0.46, 0.34, 0.15);
      scheduleBroadcastBell(ctx, compressor, 1046.5, now + 0.56, 0.38, 0.16);
    } else if (effectiveKind === 'halftime') {
      // Authentic double half-time whistle (short + long) + warm studio interval chime
      scheduleRefereeWhistle(ctx, compressor, now, 0.17, { baseFreq: 2800, volume: 0.2 });
      scheduleRefereeWhistle(ctx, compressor, now + 0.24, 0.42, {
        baseFreq: 2760,
        volume: 0.21,
        endDropHz: 130,
      });
      scheduleBroadcastBell(ctx, compressor, 659.25, now + 0.62, 0.26, 0.13);
      scheduleBroadcastBell(ctx, compressor, 493.88, now + 0.76, 0.36, 0.14);
    } else if (effectiveKind === 'fulltime') {
      // Classic 3-blast full-time whistle (short-short-long) + stadium applause swell
      scheduleRefereeWhistle(ctx, compressor, now, 0.15, { baseFreq: 2830, volume: 0.2 });
      scheduleRefereeWhistle(ctx, compressor, now + 0.22, 0.15, { baseFreq: 2830, volume: 0.2 });
      scheduleRefereeWhistle(ctx, compressor, now + 0.45, 0.56, {
        baseFreq: 2790,
        volume: 0.23,
        endDropHz: 170,
      });
      scheduleCrowdSwell(ctx, compressor, now + 0.48, 0.65, 0.18);
    } else {
      // Matchday reminder: gentle ball thump + warm stadium tunnel triad (D5 - F#5 - A5)
      scheduleBallKickThump(ctx, compressor, now, 0.32);
      scheduleBroadcastBell(ctx, compressor, 587.33, now + 0.05, 0.28, 0.16);
      scheduleBroadcastBell(ctx, compressor, 739.99, now + 0.17, 0.28, 0.17);
      scheduleBroadcastBell(ctx, compressor, 880.0, now + 0.29, 0.42, 0.18);
    }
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

const BROWSER_PHASE_PREFIX: Record<string, string> = {
  kickoff: '🔴 CANLI · ',
  goal: '⚽ GOL · ',
  halftime: '⏸️ İY · ',
  fulltime: '🏁 MS · ',
  reminder: '⏰ ',
  test: '🔴 CANLI · ',
};

export function sendBrowserMatchNotification(
  title: string,
  body: string,
  tag?: string,
  options?: { type?: string; icon?: string }
): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return false;
  }
  if (Notification.permission !== 'granted') {
    return false;
  }
  const resolvedTag = tag || `cegaajans-match-${Date.now()}`;
  const prefix = options?.type ? BROWSER_PHASE_PREFIX[options.type] || '' : '';
  const hasEmojiPrefix = /^[🔴⚽⏸️🏁⏰]/u.test(title.trim());
  const formattedTitle = prefix && !hasEmojiPrefix ? `${prefix}${title}` : title;
  const resolvedIcon =
    options?.icon && options.icon.startsWith('http')
      ? options.icon
      : '/assets/aistudio/LOGO_KOPYA_G_LGEL__9f2929be.png';
  const badgeIcon = '/assets/aistudio/LOGO_KOPYA_G_LGEL__9f2929be.png';

  try {
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(formattedTitle, {
            body,
            icon: resolvedIcon,
            badge: badgeIcon,
            tag: resolvedTag,
          })
        )
        .catch(() => {});
    }
  } catch {
    // Ignore SW notification fallback
  }

  try {
    new Notification(formattedTitle, {
      body,
      icon: resolvedIcon,
      badge: badgeIcon,
      tag: resolvedTag,
    });
    return true;
  } catch {
    return false;
  }
}
