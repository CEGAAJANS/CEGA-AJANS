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
    descTr: 'Gerçekçi futbol hakem düdüğü, ağ sesi, tribün davulu ve gol coşkusu',
    descEn: 'Authentic football whistle, net swish, terrace drum & crowd roar',
  },
  {
    id: 'referee-classic',
    nameTr: 'Saha Hakem Düdüğü',
    nameEn: 'Pitch Referee Whistle',
    descTr: 'Yalnızca gerçekçi futbol maçı tekli, ikili ve üçlü hakem düdükleri',
    descEn: 'Pure realistic football single, double & triple referee whistles',
  },
  {
    id: 'broadcast-chime',
    nameTr: 'Canlı Yayın Stüdyosu',
    nameEn: 'Live Broadcast Studio',
    descTr: 'Avrupa futbol yayını ve canlı skor uygulaması kristal bildirim tonları',
    descEn: 'European football TV & live-score crystal chime alerts',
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

function createNoiseBuffer(
  ctx: AudioContext,
  durationSec: number,
  color: 'pink' | 'white' = 'pink'
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(1, length, sampleRate);
  const data = buffer.getChannelData(0);

  if (color === 'white') {
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * 0.55;
    }
    return buffer;
  }

  // Warm pink-weighted noise for stadium crowd voices & breath air
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    b0 = 0.99765 * b0 + white * 0.099046;
    b1 = 0.963 * b1 + white * 0.2965164;
    b2 = 0.57 * b2 + white * 1.0526913;
    data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.12;
  }
  return buffer;
}

/**
 * Authentic European football referee whistle (Molten / Acme pea-rattle character):
 * - Natural breath scoop on attack & drop on release
 * - Dual resonant chambers (~2780 Hz + ~3560 Hz) instead of synthetic buzzing
 * - Amplitude-modulated pea flutter (~41 Hz) + subtle breath air hiss + open-air stadium echo
 */
function scheduleSoccerWhistle(
  ctx: AudioContext,
  dest: AudioNode,
  startAt: number,
  duration: number,
  options?: { baseFreq?: number; volume?: number; endDropHz?: number; echo?: boolean }
): void {
  const baseFreq = options?.baseFreq ?? 2780;
  const volume = options?.volume ?? 0.22;
  const endDropHz = options?.endDropHz ?? 150;
  const withEcho = options?.echo ?? true;

  // Envelope + open-stadium slapback bus
  const envGain = ctx.createGain();
  envGain.gain.setValueAtTime(0.0001, startAt);
  envGain.gain.linearRampToValueAtTime(volume, startAt + 0.016);
  envGain.gain.setValueAtTime(volume * 0.95, startAt + Math.max(0.03, duration - 0.045));
  envGain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  // Subtle AM pea-rattle stage (gives authentic football whistle "trrr-weet" texture)
  const amGain = ctx.createGain();
  amGain.gain.setValueAtTime(0.84, startAt);

  const peaLfo = ctx.createOscillator();
  const peaAmDepth = ctx.createGain();
  peaLfo.type = 'sine';
  peaLfo.frequency.setValueAtTime(41, startAt);
  peaLfo.frequency.linearRampToValueAtTime(36, startAt + duration);
  peaAmDepth.gain.setValueAtTime(0.22, startAt);
  peaLfo.connect(peaAmDepth);
  peaAmDepth.connect(amGain.gain);

  // Gentle frequency flutter coupled to the pea
  const peaFmDepth = ctx.createGain();
  peaFmDepth.gain.setValueAtTime(22, startAt);
  peaLfo.connect(peaFmDepth);

  // Primary & secondary resonant whistle chambers
  const oscMain = ctx.createOscillator();
  const oscUpper = ctx.createOscillator();
  oscMain.type = 'sine';
  oscUpper.type = 'sine';

  // Realistic breath pressure scoop at start + falloff at finish
  const attackEnd = startAt + Math.min(0.028, duration * 0.25);
  const tailStart = startAt + Math.max(0.04, duration - 0.05);

  oscMain.frequency.setValueAtTime(baseFreq - 125, startAt);
  oscMain.frequency.exponentialRampToValueAtTime(baseFreq, attackEnd);
  oscMain.frequency.setValueAtTime(baseFreq, tailStart);
  oscMain.frequency.exponentialRampToValueAtTime(Math.max(1200, baseFreq - endDropHz), startAt + duration);

  const upperFreq = baseFreq * 1.285; // Clean chamber overtone (~3570 Hz)
  oscUpper.frequency.setValueAtTime(upperFreq - 140, startAt);
  oscUpper.frequency.exponentialRampToValueAtTime(upperFreq, attackEnd);
  oscUpper.frequency.setValueAtTime(upperFreq, tailStart);
  oscUpper.frequency.exponentialRampToValueAtTime(
    Math.max(1600, upperFreq - endDropHz * 1.15),
    startAt + duration
  );

  peaFmDepth.connect(oscMain.frequency);
  peaFmDepth.connect(oscUpper.frequency);

  const upperGain = ctx.createGain();
  upperGain.gain.setValueAtTime(0.28, startAt);

  // Soft breath turbulence air hiss
  const airSrc = ctx.createBufferSource();
  airSrc.buffer = createNoiseBuffer(ctx, duration + 0.05, 'white');
  const airFilter = ctx.createBiquadFilter();
  airFilter.type = 'bandpass';
  airFilter.frequency.setValueAtTime(4350, startAt);
  airFilter.Q.setValueAtTime(3.2, startAt);
  const airGain = ctx.createGain();
  airGain.gain.setValueAtTime(0.16, startAt);

  oscMain.connect(amGain);
  oscUpper.connect(upperGain);
  upperGain.connect(amGain);
  airSrc.connect(airFilter);
  airFilter.connect(airGain);
  airGain.connect(amGain);

  amGain.connect(envGain);
  envGain.connect(dest);

  // Open-air football stadium slapback reflection
  if (withEcho) {
    const delay1 = ctx.createDelay(0.4);
    delay1.delayTime.setValueAtTime(0.115, startAt);
    const echoFilter = ctx.createBiquadFilter();
    echoFilter.type = 'lowpass';
    echoFilter.frequency.setValueAtTime(2300, startAt);
    const echoGain = ctx.createGain();
    echoGain.gain.setValueAtTime(0.16, startAt);

    envGain.connect(delay1);
    delay1.connect(echoFilter);
    echoFilter.connect(echoGain);
    echoGain.connect(dest);
  }

  oscMain.start(startAt);
  oscUpper.start(startAt);
  peaLfo.start(startAt);
  airSrc.start(startAt);

  const stopAt = startAt + duration + 0.03;
  oscMain.stop(stopAt);
  oscUpper.stop(stopAt);
  peaLfo.stop(stopAt);
  airSrc.stop(stopAt);
}

/** Realistic football leather boot strike + optional nylon goal-net swish */
function scheduleBallStrike(
  ctx: AudioContext,
  dest: AudioNode,
  startAt: number,
  options?: { volume?: number; withNetSwish?: boolean }
): void {
  const volume = options?.volume ?? 0.44;
  const withNetSwish = options?.withNetSwish ?? false;

  // Tight leather football thump
  const thumpOsc = ctx.createOscillator();
  const thumpGain = ctx.createGain();
  thumpOsc.type = 'sine';
  thumpOsc.frequency.setValueAtTime(148, startAt);
  thumpOsc.frequency.exponentialRampToValueAtTime(46, startAt + 0.095);

  thumpGain.gain.setValueAtTime(0.0001, startAt);
  thumpGain.gain.linearRampToValueAtTime(volume, startAt + 0.005);
  thumpGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.13);

  thumpOsc.connect(thumpGain);
  thumpGain.connect(dest);
  thumpOsc.start(startAt);
  thumpOsc.stop(startAt + 0.15);

  // Short crisp leather boot slap transient
  const slapSrc = ctx.createBufferSource();
  slapSrc.buffer = createNoiseBuffer(ctx, 0.05, 'white');
  const slapFilter = ctx.createBiquadFilter();
  slapFilter.type = 'bandpass';
  slapFilter.frequency.setValueAtTime(1050, startAt);
  slapFilter.Q.setValueAtTime(1.4, startAt);
  const slapGain = ctx.createGain();
  slapGain.gain.setValueAtTime(0.0001, startAt);
  slapGain.gain.linearRampToValueAtTime(volume * 0.45, startAt + 0.004);
  slapGain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.032);

  slapSrc.connect(slapFilter);
  slapFilter.connect(slapGain);
  slapGain.connect(dest);
  slapSrc.start(startAt);
  slapSrc.stop(startAt + 0.045);

  // Unmistakable football goal-net nylon swish right after the strike
  if (withNetSwish) {
    const swishAt = startAt + 0.085;
    const swishDur = 0.24;
    const swishSrc = ctx.createBufferSource();
    swishSrc.buffer = createNoiseBuffer(ctx, swishDur + 0.04, 'white');
    const swishFilter = ctx.createBiquadFilter();
    swishFilter.type = 'bandpass';
    swishFilter.frequency.setValueAtTime(2400, swishAt);
    swishFilter.frequency.exponentialRampToValueAtTime(880, swishAt + swishDur);
    swishFilter.Q.setValueAtTime(1.6, swishAt);

    const swishGain = ctx.createGain();
    swishGain.gain.setValueAtTime(0.0001, swishAt);
    swishGain.gain.linearRampToValueAtTime(volume * 0.42, swishAt + 0.035);
    swishGain.gain.exponentialRampToValueAtTime(0.0001, swishAt + swishDur);

    swishSrc.connect(swishFilter);
    swishFilter.connect(swishGain);
    swishGain.connect(dest);
    swishSrc.start(swishAt);
    swishSrc.stop(swishAt + swishDur + 0.03);
  }
}

/** Authentic Mediterranean / Turkish football tribune bass drum (davul) hit */
function scheduleTerraceDrum(
  ctx: AudioContext,
  dest: AudioNode,
  startAt: number,
  volume = 0.34,
  pitchHz = 86
): void {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(pitchHz * 1.35, startAt);
  osc.frequency.exponentialRampToValueAtTime(pitchHz * 0.62, startAt + 0.19);

  gain.gain.setValueAtTime(0.0001, startAt);
  gain.gain.linearRampToValueAtTime(volume, startAt + 0.007);
  gain.gain.exponentialRampToValueAtTime(0.0001, startAt + 0.26);

  const lpf = ctx.createBiquadFilter();
  lpf.type = 'lowpass';
  lpf.frequency.setValueAtTime(320, startAt);

  osc.connect(lpf);
  lpf.connect(gain);
  gain.connect(dest);
  osc.start(startAt);
  osc.stop(startAt + 0.28);
}

/** Multi-formant European football stadium crowd eruption (warm terrace cheer, not wind whoosh) */
function scheduleFootballCrowdRoar(
  ctx: AudioContext,
  dest: AudioNode,
  startAt: number,
  duration = 1.15,
  volume = 0.26
): void {
  const noiseBuf = createNoiseBuffer(ctx, duration + 0.12, 'pink');

  // Formant 1: Deep stadium terrace roar ("OOOOH!")
  const lowSrc = ctx.createBufferSource();
  lowSrc.buffer = noiseBuf;
  const lowFilter = ctx.createBiquadFilter();
  lowFilter.type = 'bandpass';
  lowFilter.frequency.setValueAtTime(340, startAt);
  lowFilter.frequency.exponentialRampToValueAtTime(520, startAt + duration * 0.35);
  lowFilter.frequency.exponentialRampToValueAtTime(360, startAt + duration);
  lowFilter.Q.setValueAtTime(1.3, startAt);

  // Formant 2: Upper vocal stadium cheer ("GOOOOL!")
  const midSrc = ctx.createBufferSource();
  midSrc.buffer = noiseBuf;
  const midFilter = ctx.createBiquadFilter();
  midFilter.type = 'bandpass';
  midFilter.frequency.setValueAtTime(980, startAt);
  midFilter.frequency.exponentialRampToValueAtTime(1480, startAt + duration * 0.3);
  midFilter.frequency.exponentialRampToValueAtTime(920, startAt + duration);
  midFilter.Q.setValueAtTime(1.5, startAt);

  // Formant 3: Stadium applause / terrace hand-claps sparkle
  const clapSrc = ctx.createBufferSource();
  clapSrc.buffer = createNoiseBuffer(ctx, duration + 0.12, 'white');
  const clapFilter = ctx.createBiquadFilter();
  clapFilter.type = 'bandpass';
  clapFilter.frequency.setValueAtTime(2600, startAt);
  clapFilter.Q.setValueAtTime(1.1, startAt);
  const clapGain = ctx.createGain();
  clapGain.gain.setValueAtTime(0.28, startAt);

  const busGain = ctx.createGain();
  busGain.gain.setValueAtTime(0.0001, startAt);
  busGain.gain.linearRampToValueAtTime(volume, startAt + Math.min(0.22, duration * 0.22));
  busGain.gain.setValueAtTime(volume * 0.88, startAt + duration * 0.58);
  busGain.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);

  lowSrc.connect(lowFilter);
  lowFilter.connect(busGain);
  midSrc.connect(midFilter);
  midFilter.connect(busGain);
  clapSrc.connect(clapFilter);
  clapFilter.connect(clapGain);
  clapGain.connect(busGain);

  busGain.connect(dest);

  lowSrc.start(startAt);
  midSrc.start(startAt);
  clapSrc.start(startAt);

  const stopAt = startAt + duration + 0.05;
  lowSrc.stop(stopAt);
  midSrc.stop(stopAt);
  clapSrc.stop(stopAt);
}

/** Crisp European football broadcast crystal chime (clean glassy bell/marimba, zero brass horn) */
function scheduleEuropeanChime(
  ctx: AudioContext,
  dest: AudioNode,
  freq: number,
  startAt: number,
  duration: number,
  volume = 0.18
): void {
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(volume, startAt + 0.008);
  env.gain.exponentialRampToValueAtTime(volume * 0.32, startAt + Math.min(0.11, duration * 0.35));
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + duration);
  env.connect(dest);

  // Pure crystalline fundamental + delicate 2nd & 3rd bell shimmer harmonics
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const osc3 = ctx.createOscillator();
  osc1.type = 'sine';
  osc2.type = 'sine';
  osc3.type = 'sine';

  osc1.frequency.setValueAtTime(freq, startAt);
  osc2.frequency.setValueAtTime(freq * 2, startAt);
  osc3.frequency.setValueAtTime(freq * 3, startAt);

  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.24, startAt);
  g2.gain.exponentialRampToValueAtTime(0.001, startAt + duration * 0.65);

  const g3 = ctx.createGain();
  g3.gain.setValueAtTime(0.09, startAt);
  g3.gain.exponentialRampToValueAtTime(0.001, startAt + Math.min(0.09, duration * 0.35));

  osc1.connect(env);
  osc2.connect(g2);
  g2.connect(env);
  osc3.connect(g3);
  g3.connect(env);

  osc1.start(startAt);
  osc2.start(startAt);
  osc3.start(startAt);

  const stopAt = startAt + duration + 0.03;
  osc1.stop(stopAt);
  osc2.stop(stopAt);
  osc3.stop(stopAt);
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
    master.gain.setValueAtTime(0.92, now);
    compressor.connect(master);
    master.connect(ctx.destination);

    const effectiveKind = kind === 'test' ? 'goal' : kind;

    // 1) Saha Hakem Düdüğü — Pure realistic European football referee whistles & ball strike
    if (pack === 'referee-classic') {
      if (effectiveKind === 'kickoff') {
        scheduleSoccerWhistle(ctx, compressor, now, 0.48, { baseFreq: 2810, volume: 0.24 });
        scheduleBallStrike(ctx, compressor, now + 0.44, { volume: 0.42 });
      } else if (effectiveKind === 'goal') {
        scheduleBallStrike(ctx, compressor, now, { volume: 0.5, withNetSwish: true });
        scheduleSoccerWhistle(ctx, compressor, now + 0.26, 0.16, { baseFreq: 2880, volume: 0.21 });
        scheduleSoccerWhistle(ctx, compressor, now + 0.48, 0.36, { baseFreq: 2940, volume: 0.23 });
      } else if (effectiveKind === 'halftime') {
        scheduleSoccerWhistle(ctx, compressor, now, 0.16, { baseFreq: 2780, volume: 0.22 });
        scheduleSoccerWhistle(ctx, compressor, now + 0.25, 0.46, {
          baseFreq: 2740,
          volume: 0.23,
          endDropHz: 185,
        });
      } else if (effectiveKind === 'fulltime') {
        scheduleSoccerWhistle(ctx, compressor, now, 0.15, { baseFreq: 2800, volume: 0.22 });
        scheduleSoccerWhistle(ctx, compressor, now + 0.23, 0.15, { baseFreq: 2800, volume: 0.22 });
        scheduleSoccerWhistle(ctx, compressor, now + 0.47, 0.62, {
          baseFreq: 2760,
          volume: 0.25,
          endDropHz: 210,
        });
      } else {
        scheduleSoccerWhistle(ctx, compressor, now, 0.22, { baseFreq: 2760, volume: 0.18 });
        scheduleBallStrike(ctx, compressor, now + 0.22, { volume: 0.32 });
      }
      return;
    }

    // 2) Canlı Yayın Stüdyosu — Crisp European football broadcast & live-score crystal tones
    if (pack === 'broadcast-chime') {
      if (effectiveKind === 'goal') {
        // Sparkling live-score "GOOOOL!" crystal ping + subtle net punch
        scheduleBallStrike(ctx, compressor, now, { volume: 0.32, withNetSwish: true });
        const notes = [587.33, 739.99, 880.0, 1174.66, 1479.98]; // D5 - F#5 - A5 - D6 - F#6
        notes.forEach((f, idx) => {
          scheduleEuropeanChime(ctx, compressor, f, now + 0.05 + idx * 0.075, 0.52, 0.19);
        });
      } else if (effectiveKind === 'kickoff') {
        // Clean European match-start score flash (D5 - A5 - D6)
        scheduleBallStrike(ctx, compressor, now, { volume: 0.28 });
        [587.33, 880.0, 1174.66].forEach((f, idx) => {
          scheduleEuropeanChime(ctx, compressor, f, now + 0.04 + idx * 0.09, 0.42, 0.18);
        });
      } else if (effectiveKind === 'halftime') {
        // Calm studio break 2-note interval chime (A5 -> E5)
        scheduleEuropeanChime(ctx, compressor, 880.0, now, 0.38, 0.17);
        scheduleEuropeanChime(ctx, compressor, 659.25, now + 0.15, 0.48, 0.18);
      } else if (effectiveKind === 'fulltime') {
        // Clean broadcast full-time closing cadence (A5 -> F#5 -> D5 + warm octave)
        scheduleEuropeanChime(ctx, compressor, 880.0, now, 0.32, 0.17);
        scheduleEuropeanChime(ctx, compressor, 739.99, now + 0.12, 0.32, 0.17);
        scheduleEuropeanChime(ctx, compressor, 587.33, now + 0.24, 0.58, 0.2);
        scheduleEuropeanChime(ctx, compressor, 1174.66, now + 0.24, 0.52, 0.11);
      } else {
        // Gentle match reminder ping (G5 -> B5)
        scheduleEuropeanChime(ctx, compressor, 783.99, now, 0.3, 0.16);
        scheduleEuropeanChime(ctx, compressor, 987.77, now + 0.12, 0.4, 0.17);
      }
      return;
    }

    // 3) Default: 'cega-stadium' — CegaAjans Stadyum İmzası (100% Authentic Football / Soccer)
    if (effectiveKind === 'goal') {
      // Ball strike + net swish -> stadium crowd eruption + tribune davul double beat + bright goal chime
      scheduleBallStrike(ctx, compressor, now, { volume: 0.52, withNetSwish: true });
      scheduleFootballCrowdRoar(ctx, compressor, now + 0.08, 1.25, 0.32);
      scheduleTerraceDrum(ctx, compressor, now + 0.16, 0.34, 88);
      scheduleTerraceDrum(ctx, compressor, now + 0.34, 0.38, 94);
      scheduleEuropeanChime(ctx, compressor, 659.25, now + 0.18, 0.34, 0.15); // E5
      scheduleEuropeanChime(ctx, compressor, 830.61, now + 0.28, 0.36, 0.16); // G#5
      scheduleEuropeanChime(ctx, compressor, 987.77, now + 0.38, 0.42, 0.17); // B5
      scheduleEuropeanChime(ctx, compressor, 1318.51, now + 0.49, 0.65, 0.19); // E6
    } else if (effectiveKind === 'kickoff') {
      // Authentic football kickoff whistle + center-circle ball strike + subtle stadium buzz
      scheduleSoccerWhistle(ctx, compressor, now, 0.44, { baseFreq: 2820, volume: 0.23 });
      scheduleBallStrike(ctx, compressor, now + 0.42, { volume: 0.44 });
      scheduleTerraceDrum(ctx, compressor, now + 0.46, 0.24, 84);
      scheduleEuropeanChime(ctx, compressor, 880.0, now + 0.48, 0.32, 0.13);
      scheduleEuropeanChime(ctx, compressor, 1174.66, now + 0.58, 0.4, 0.14);
    } else if (effectiveKind === 'halftime') {
      // Authentic half-time double referee whistle (short + long) + soft stadium applause fade
      scheduleSoccerWhistle(ctx, compressor, now, 0.16, { baseFreq: 2770, volume: 0.21 });
      scheduleSoccerWhistle(ctx, compressor, now + 0.24, 0.44, {
        baseFreq: 2730,
        volume: 0.22,
        endDropHz: 180,
      });
      scheduleFootballCrowdRoar(ctx, compressor, now + 0.35, 0.7, 0.16);
    } else if (effectiveKind === 'fulltime') {
      // Authentic full-time triple referee whistle (short - short - long) + terrace cheer & drum
      scheduleSoccerWhistle(ctx, compressor, now, 0.14, { baseFreq: 2790, volume: 0.21 });
      scheduleSoccerWhistle(ctx, compressor, now + 0.22, 0.14, { baseFreq: 2790, volume: 0.21 });
      scheduleSoccerWhistle(ctx, compressor, now + 0.45, 0.58, {
        baseFreq: 2750,
        volume: 0.24,
        endDropHz: 205,
      });
      scheduleFootballCrowdRoar(ctx, compressor, now + 0.5, 0.95, 0.26);
      scheduleTerraceDrum(ctx, compressor, now + 0.62, 0.3, 86);
    } else {
      // Matchday reminder: subtle football tap + crisp European 2-note stadium alert
      scheduleBallStrike(ctx, compressor, now, { volume: 0.32 });
      scheduleEuropeanChime(ctx, compressor, 880.0, now + 0.06, 0.3, 0.16);
      scheduleEuropeanChime(ctx, compressor, 1174.66, now + 0.18, 0.42, 0.18);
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
