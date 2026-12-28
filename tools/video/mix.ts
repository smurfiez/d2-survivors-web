/**
 * The video's soundtrack, rebuilt offline from what the game asked to hear while each beat was captured (HOR-187).
 * audio.ts's dev tap logged every sound with the file it picked, its volume, delay, duration and loop and the rule
 * that limits it; music and ambience changes too. This plays them back as audio.ts would, in game time: each key's
 * rule (copies at once, least gap, pitch jitter), the 48-voice cap, sustain loops for as long as a missile flies,
 * the sound bus through a compressor like the game's, the music crossfading on its own bus and the area's ambience
 * (its loop and its random events) under it. Each cut's stretch is rendered on its own and they're joined with short
 * crossfades, then the whole fades in and out and goes through a limiter. ffmpeg decodes the files (public/d2).
 *
 * Writes `<out>/soundtrack.wav` (48 kHz stereo).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Captured } from './capture.ts';
import type { Cut } from './encode.ts';

const RATE = 48000;
const MAX_VOICES = 48;
const FADE = 0.15;
const CROSSFADE = 2.5;
const EVENT_FARTHEST = 0.4;
const EVENT_PAN = 0.8;
/** Between cuts: how long the sound of one gives way to the next's. */
const JOIN = 0.06;
/** Between cuts: how long one's music crossfades into the next's. */
const MUSIC_JOIN = 0.4;
const ROOT = 'public/d2';

interface Pcm {
  l: Float32Array;
  r: Float32Array;
  duration: number;
}

const decoded = new Map<string, Pcm>();

/** A file under public/d2 as 48 kHz stereo, the first `seconds` of it at most. */
function decode(file: string, seconds = Infinity): Pcm {
  const key = `${file}@${seconds}`;
  let pcm = decoded.get(key);
  if (pcm) return pcm;
  const raw = execFileSync('ffmpeg', ['-v', 'error', '-i', join(ROOT, file), ...(Number.isFinite(seconds) ? ['-t', String(seconds)] : []), '-f', 'f32le', '-ac', '2', '-ar', String(RATE), '-'], {
    maxBuffer: 1 << 30,
  });
  const all = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
  const n = all.length / 2;
  const l = new Float32Array(n);
  const r = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    l[i] = all[2 * i];
    r[i] = all[2 * i + 1];
  }
  pcm = { l, r, duration: n / RATE };
  decoded.set(key, pcm);
  return pcm;
}

function fileDuration(file: string) {
  return Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', join(ROOT, file)], { encoding: 'utf8' }).trim());
}

/** A seeded random, so the soundtrack comes out the same each time. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

interface Voice {
  file: string;
  /** Seconds from the beat's first frame. */
  start: number;
  volume: number;
  rate: number;
  /** Seconds it plays for (looping its sustain if it has one), fading out over FADE at the end; else the whole file. */
  duration?: number;
  loop?: [number, number];
  pan?: number;
}

/** How the sounds a beat asked for fared (admit): voices in use sampled each 0.1 s, the peak and the mean. */
export interface VoiceCount {
  asked: number;
  played: number;
  /** Past their Falloff's reach (HOR-4947): never started. */
  outOfReach: number;
  /** Kept out by their key's copies or gap, or the same file within 20 ms. */
  ruled: number;
  /** Kept out with every voice in use. */
  full: number;
  /** Voices a sound that outranked them took (positional only). */
  taken: number;
  /** The hero's own sounds (unplaced: her skills, blows, hit) kept out with every voice in use. */
  heroFull: number;
  peak: number;
  mean: number;
}

/** A sound admitted, with what ranks it and when it lets its voice go. */
interface Admitted {
  voice: Voice;
  key: string;
  end: number;
  priority: number;
  distance: number;
}

/** soundSpace.ts outranks: the higher Priority, then the nearer; a tie keeps the voice. */
const outranks = (a: { priority: number; distance: number }, b: { priority: number; distance: number }) => (a.priority !== b.priority ? a.priority > b.priority : a.distance < b.distance);
const weakest = (list: Admitted[]) => list.reduce<Admitted | undefined>((worst, v) => (!worst || outranks(worst, v) ? v : worst), undefined);

/**
 * The sounds of a beat that would have played, as audio.ts's rules let them: in order of asking, with each key's
 * copies and gap, the voice cap and the same file not twice within 20 ms. Voice lines one at a time. Placed (HOR-4947),
 * as the game plays them now, a sound past its reach never starts, each plays at its distance's gain and pan, and one a
 * full key or a full set of voices would keep out takes the voice of the lowest-ranked it outranks. `placed: false`
 * replays the rules before HOR-4947: every sound centred at full volume, the newest kept out. `count` gets the tally.
 */
function admit(sounds: any[], random: () => number, { placed = true, count }: { placed?: boolean; count?: VoiceCount } = {}): Voice[] {
  const voices: Voice[] = [];
  const playing = new Map<string, { last: number }>();
  const lastOfFile = new Map<string, number>();
  let all: Admitted[] = [];
  let lineUntil = -Infinity;
  const tally: VoiceCount = count ?? { asked: 0, played: 0, outOfReach: 0, ruled: 0, full: 0, taken: 0, heroFull: 0, peak: 0, mean: 0 };
  let samples = 0;
  let sampledTo = -Infinity;
  const length = (file: string) => {
    try {
      return decode(file).duration;
    } catch {
      return 0;
    }
  };
  /** Ends `a` now, its voice taken: a short fade, as audio.ts's cut. */
  const cut = (a: Admitted, now: number) => {
    a.voice.duration = Math.max(0.03, now + 0.03 - a.voice.start);
    a.end = now;
    tally.taken++;
  };
  for (const s of [...sounds].sort((a, b) => a.t - b.t)) {
    const now = s.t;
    all = all.filter((a) => a.end > now);
    for (sampledTo = Math.max(sampledTo, Math.floor(now * 10) / 10); sampledTo <= now; sampledTo += 0.1) {
      samples++;
      tally.mean += all.length;
    }
    tally.peak = Math.max(tally.peak, all.length);
    if (s.kind === 'voice') {
      if (now < lineUntil || !length(s.file)) continue;
      lineUntil = now + length(s.file) + 0.3;
      voices.push({ file: s.file, start: now, volume: s.volume, rate: 1 });
      continue;
    }
    if (s.kind !== 'sound') continue;
    tally.asked++;
    // An older log has no placement: every sound where the hero stands.
    const heard = !placed || s.gain === undefined || s.distance !== undefined;
    if (!heard) {
      tally.outOfReach++;
      continue;
    }
    const rank = { priority: placed ? (s.priority ?? 0) : 0, distance: placed ? (s.distance ?? 0) : 0 };
    const rule = s.rule;
    const state = playing.get(s.key) ?? { last: -Infinity };
    const copies = all.filter((a) => a.key === s.key);
    if (now - state.last < rule.gap || now - (lastOfFile.get(s.file) ?? -Infinity) < 0.02) {
      tally.ruled++;
      continue;
    }
    const copy = copies.length >= rule.max ? (placed ? weakest(copies) : undefined) : undefined;
    if (copies.length >= rule.max && (!copy || !outranks(rank, copy))) {
      tally.ruled++;
      continue;
    }
    const other = !copy && all.length >= MAX_VOICES ? (placed ? weakest(all) : undefined) : undefined;
    if (!copy && all.length >= MAX_VOICES && (!other || !outranks(rank, other))) {
      tally.full++;
      if (s.distance === 0 && s.pan === 0 && (s.priority ?? 0) >= 80) tally.heroFull++;
      continue;
    }
    const full = length(s.file);
    if (!full) continue;
    const taken = copy ?? other;
    if (taken) {
      cut(taken, now);
      all = all.filter((a) => a !== taken);
    }
    const rate = 1 + (random() * 2 - 1) * rule.jitter;
    const plays = s.duration ?? full / rate;
    const end = now + s.delay + plays;
    state.last = now;
    playing.set(s.key, state);
    lastOfFile.set(s.file, now);
    const volume = placed && s.gain !== undefined ? s.volume * s.gain : s.volume;
    const voice: Voice = { file: s.file, start: now + s.delay, volume, rate, duration: s.duration, loop: s.loop, pan: placed ? s.pan : undefined };
    all.push({ voice, key: s.key, end, ...rank });
    voices.push(voice);
    tally.played++;
  }
  tally.mean = samples ? tally.mean / samples : 0;
  return voices;
}

/** How a beat's sounds fare, placed (as the game plays them now) or not (before HOR-4947): levels.ts's voices. */
export function countVoices(sounds: any[], placed: boolean): VoiceCount {
  const count: VoiceCount = { asked: 0, played: 0, outOfReach: 0, ruled: 0, full: 0, taken: 0, heroFull: 0, peak: 0, mean: 0 };
  admit(sounds, seeded(1), { placed, count });
  return count;
}

/** Adds `v` into the buffers covering beat time [from, from + l.length / RATE). */
function render(v: Voice, l: Float32Array, r: Float32Array, from: number) {
  const pcm = decode(v.file);
  const total = v.duration ?? pcm.duration / v.rate;
  const n = l.length;
  const first = Math.max(0, Math.ceil((v.start - from) * RATE));
  const last = Math.min(n, Math.floor((v.start + total - from) * RATE));
  const loop = v.duration !== undefined && v.loop && v.duration > pcm.duration ? v.loop : null;
  const [ls, le] = loop ?? [0, 0];
  const gl = v.pan === undefined ? 1 : Math.min(1, 1 - v.pan);
  const gr = v.pan === undefined ? 1 : Math.min(1, 1 + v.pan);
  for (let i = first; i < last; i++) {
    const t = from + i / RATE - v.start;
    let pos = t * v.rate;
    if (loop && pos >= le) pos = ls + ((pos - ls) % (le - ls));
    const x = pos * RATE;
    const k = Math.floor(x);
    if (k < 0) continue;
    if (k + 1 >= pcm.l.length) {
      if (!loop) break;
      continue;
    }
    const frac = x - k;
    let gain = v.volume;
    if (v.duration !== undefined && t > total - FADE) gain *= Math.max(0, (total - t) / FADE);
    l[i] += (pcm.l[k] + (pcm.l[k + 1] - pcm.l[k]) * frac) * gain * gl;
    r[i] += (pcm.r[k] + (pcm.r[k + 1] - pcm.r[k]) * frac) * gain * gr;
  }
}

/** The game's sound bus compressor (threshold -12 dB, knee 6, ratio 8, 3 ms attack, 250 ms release), in place. */
function compress(l: Float32Array, r: Float32Array, threshold = -12, knee = 6, ratio = 8) {
  const attack = Math.exp(-1 / (0.003 * RATE));
  const release = Math.exp(-1 / (0.25 * RATE));
  let env = 0;
  for (let i = 0; i < l.length; i++) {
    const peak = Math.max(Math.abs(l[i]), Math.abs(r[i]));
    env = peak > env ? attack * env + (1 - attack) * peak : release * env + (1 - release) * peak;
    const db = 20 * Math.log10(Math.max(env, 1e-9));
    const over = db - threshold;
    let cut = 0;
    if (over > knee / 2) cut = over - over / ratio;
    else if (over > -knee / 2) cut = ((1 / ratio - 1) * (over + knee / 2) ** 2) / (2 * knee) * -1;
    const g = 10 ** (-cut / 20);
    l[i] *= g;
    r[i] *= g;
  }
}

/** A look-ahead peak limiter at `ceiling`, in place: each sample's gain is the least any sample 5 ms on needs. */
function limit(l: Float32Array, r: Float32Array, ceiling = 0.89) {
  const ahead = Math.round(0.005 * RATE);
  const release = Math.exp(-1 / (0.08 * RATE));
  const n = l.length;
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const peak = Math.max(Math.abs(l[i]), Math.abs(r[i]));
    need[i] = peak > ceiling ? ceiling / peak : 1;
  }
  // The minimum over [i, i + ahead], with a monotonic queue.
  const window = new Float32Array(n);
  const queue: number[] = [];
  let head = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (queue.length > head && need[queue[queue.length - 1]] >= need[i]) queue.pop();
    queue.push(i);
    while (queue[head] > i + ahead) head++;
    window[i] = need[queue[head]];
  }
  let g = 1;
  for (let i = 0; i < n; i++) {
    g = window[i] < g ? window[i] : release * g + (1 - release) * window[i];
    l[i] *= g;
    r[i] *= g;
  }
}

/** The music bus over beat time [from, to): the tracks `changes` start, each fading in, crossfading out. */
function renderMusic(changes: any[], l: Float32Array, r: Float32Array, from: number, to: number) {
  changes.forEach((c, i) => {
    if (!c.file) return;
    const next = changes[i + 1];
    const stop = next ? next.t : Infinity;
    if (stop + CROSSFADE <= from || c.t >= to) return;
    const length = fileDuration(c.file);
    const pcm = decode(c.file, Math.min(length, to - c.t + 1));
    const first = Math.max(0, Math.ceil((c.t - from) * RATE));
    const last = Math.min(l.length, Math.floor((stop + CROSSFADE - from) * RATE));
    for (let k = first; k < last; k++) {
      const t = from + k / RATE;
      const pos = ((t - c.t) % length) * RATE;
      const j = Math.floor(pos);
      if (j < 0 || j >= pcm.l.length) continue;
      let gain = c.volume * Math.min(1, (t - c.t) / CROSSFADE);
      if (t > stop) gain *= Math.max(0, 1 - (t - stop) / CROSSFADE);
      l[k] += pcm.l[j] * gain;
      r[k] += pcm.r[j] * gain;
    }
  });
}

/** The area's ambience over [from, to): its loop, and its events at random within its delay, panned and distant. */
function ambienceVoices(log: any[], to: number, random: () => number): Voice[] {
  const changes = log.filter((s) => s.kind === 'ambience').sort((a, b) => a.t - b.t);
  const voices: Voice[] = [];
  changes.forEach((c, i) => {
    const stop = changes[i + 1]?.t ?? to;
    if (!c.id) return;
    if (c.loop) voices.push({ file: c.loop.file, start: c.t, volume: c.loop.volume, rate: 1, duration: stop - c.t + CROSSFADE, loop: c.loop.loop ?? [0, decode(c.loop.file).duration] });
    if (!c.events?.length) return;
    for (let t = c.t + random() * c.delay; t < stop; t += Math.max(1, random() * c.delay)) {
      const e = c.events[Math.floor(random() * c.events.length)];
      const distance = EVENT_FARTHEST + random() * (1 - EVENT_FARTHEST);
      voices.push({ file: e.file, start: t, volume: e.volume * distance, rate: 1, pan: (random() * 2 - 1) * EVENT_PAN });
    }
  });
  return voices;
}

/**
 * Renders the cuts' sound one after another into `<out>/<file>` (soundtrack.wav). `compressor: false` leaves out the
 * sound bus's compressor, as D2 has none (levels.ts's reference for D2's own balance).
 */
export async function mixSoundtrack(out: string, cuts: Cut[], { fadeIn = 0.4, fadeOut = 1.5, compressor = true, placed = true, file = 'soundtrack.wav' } = {}) {
  const fps = 60;
  const total = cuts.reduce((n, c) => n + (c.to - c.from), 0) / fps;
  const L = new Float32Array(Math.ceil(total * RATE) + 1);
  const R = new Float32Array(L.length);
  let at = 0;
  const beats = new Map<string, { log: Captured; voices: Voice[] }>();
  /** The track playing at the end of the last cut, and how far into it. */
  let playingTrack: { file: string; volume: number; position: number } | null = null;
  for (const cut of cuts) {
    let beat = beats.get(cut.beat);
    if (!beat) {
      const log: Captured = JSON.parse(readFileSync(join(out, `${cut.beat}.json`), 'utf8'));
      const random = seeded(cut.beat.length * 7919);
      beat = { log, voices: admit(log.sounds, random, { placed }) };
      beats.set(cut.beat, beat);
    }
    const from = cut.from / fps;
    const to = cut.to / fps;
    const start = (pad: number) => Math.round((at - pad) * RATE);
    /** Adds a cut's buffer padded `pad` either side into the soundtrack, fading over the pads so neighbours cross. */
    const add = (l: Float32Array, r: Float32Array, pad: number, gain: number) => {
      const first = start(pad);
      for (let i = 0; i < l.length; i++) {
        const k = first + i;
        if (k < 0 || k >= L.length) continue;
        const t = i / RATE;
        const edge = Math.min(1, t / (2 * pad), (l.length / RATE - t) / (2 * pad));
        L[k] += l[i] * gain * edge;
        R[k] += r[i] * gain * edge;
      }
    };
    // The sounds and ambience, through the bus compressor.
    const n = Math.ceil((to - from + 2 * JOIN) * RATE);
    const sl = new Float32Array(n);
    const sr = new Float32Array(n);
    const random = seeded(Math.round(from * 1000) + cut.beat.length);
    for (const v of [...beat.voices, ...ambienceVoices(beat.log.sounds, to + JOIN, random)]) render(v, sl, sr, from - JOIN);
    if (compressor) compress(sl, sr);
    add(sl, sr, JOIN, cut.volume ?? 1);
    // The music: the beat's own, or the last cut's track carrying on where it was.
    let changes = beat.log.sounds.filter((s: any) => s.kind === 'music').sort((a: any, b: any) => a.t - b.t);
    if (cut.musicContinues && playingTrack) changes = [{ ...playingTrack, t: from - playingTrack.position }];
    // Further into the track, already faded in.
    if (cut.musicFrom) changes = changes.map((c: any) => ({ ...c, t: c.t - cut.musicFrom! }));
    const m = Math.ceil((to - from + 2 * MUSIC_JOIN) * RATE);
    const ml = new Float32Array(m);
    const mr = new Float32Array(m);
    renderMusic(changes, ml, mr, from - MUSIC_JOIN, to + MUSIC_JOIN);
    if (cut.musicFadeOut) {
      for (let k = 0; k < m; k++) {
        const left = to - (from - MUSIC_JOIN + k / RATE);
        const g = Math.max(0, Math.min(1, left / cut.musicFadeOut));
        ml[k] *= g * g;
        mr[k] *= g * g;
      }
    }
    add(ml, mr, MUSIC_JOIN, (cut.volume ?? 1) * (cut.music ?? 1));
    const last = changes.filter((c: any) => c.t <= to).at(-1);
    playingTrack = last?.file ? { file: last.file, volume: last.volume, position: to - last.t } : null;
    at += to - from;
    console.error(`[mix] ${cut.beat} ${from.toFixed(2)}-${to.toFixed(2)} s: ${beat.voices.length} sounds; sound ${rms(sl).toFixed(1)} dB, music ${rms(ml).toFixed(1)} dB RMS`);
  }
  for (let i = 0; i < L.length; i++) {
    const t = i / RATE;
    const g = Math.min(1, t / fadeIn, (total - t) / fadeOut);
    L[i] *= Math.max(0, g);
    R[i] *= Math.max(0, g);
  }
  limit(L, R);
  writeWav(join(out, file), L, R);
}

/** A buffer's RMS level in dBFS. */
function rms(x: Float32Array) {
  let sum = 0;
  for (const v of x) sum += v * v;
  return 10 * Math.log10(sum / Math.max(1, x.length) + 1e-12);
}

function writeWav(path: string, l: Float32Array, r: Float32Array) {
  const n = l.length;
  const data = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) {
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, l[i])) * 32767), i * 4);
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, r[i])) * 32767), i * 4 + 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(2, 22);
  header.writeUInt32LE(RATE, 24);
  header.writeUInt32LE(RATE * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  writeFileSync(path, Buffer.concat([header, data]));
}
