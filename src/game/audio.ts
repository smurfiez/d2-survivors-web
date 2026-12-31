import { areaKey, areaTrack } from './areas.ts';
import type { HitClass } from './hitClass.ts';
import type { Item } from './items.ts';
import { Voice, voiceKey, type VoiceMoment } from './voice.ts';
import { d2Url } from './d2url.ts';
import { cosmeticRandom } from './cosmeticRandom.ts';
import { describe, diagnostics } from './diagnostics.ts';
import { outranks, placeSound, rankOf, weakest, type Ranked, type Spot } from './soundSpace.ts';

/**
 * D2's sound effects, each area's ambience and music over Web Audio, from public/d2/audio.json
 * (tools/extract-audio.ts). Browsers only start audio after a key or click, so it stays silent until then, and for
 * good without the files.
 */
export interface AudioManifest {
  /**
   * Game sound key → D2 files to pick from at random, with sounds.txt's volume, and its Falloff (0–4, how far it's
   * heard: soundSpace.ts FALLOFF) and Priority (0–255, which sounds keep their voices when all are in use), where an
   * extraction has them (HOR-4947); `loops` where sounds.txt loops it for as long as its source is there (an object's
   * fire, a monster's Init: holdLoops, HOR-4948).
   */
  sounds: Record<string, { volume: number; variants: Variant[]; falloff?: number; priority?: number; loops?: boolean }>;
  music: Record<string, { file: string; volume: number }>;
  /** Lowercased item name → the sound it lands with and the frame of its flip it lands on. */
  drops: Record<string, { sound: string; frame: number }>;
  /**
   * Lowercased weapon name → its weapons.txt hit class, which picks its blow's swing and impact (swing.<hit class>,
   * impact.<hit class>: hitClass.ts, HOR-768). Absent from an extraction before HOR-768, whose blows are silent.
   */
  weapons?: Record<string, HitClass>;
  /** Sound keys only one class uses (its skills', its hit and death), by class; they load with the class (loadSounds). */
  classes?: Record<string, string[]>;
  /** Sound keys every run plays whatever its class and act (level-up, pickups, drops, shrines): loaded as a run starts. */
  run?: string[];
  ambience?: {
    /** soundenviron.txt Handle without ESOUNDENVIRON_, lower case (wilderness, catacombs, diablo_lair) → its sounds. */
    environs: Record<string, Environ>;
    /** By act (levels.txt Act, 0–4): areaKey(D2 area name) → environ. */
    areas: Record<string, string>[];
    /** By act: the environ of a zone none of its areas match (the act's wilderness). */
    acts: string[];
  };
}

/** An area's D2 sound environment: what plays under the music there. */
export interface Environ {
  /** Sound key of its Day Ambience, which loops. */
  loop?: string;
  /** Sound key of its Day Event one-shots (birds, drips, screams), each variant at its own volume. */
  events?: string;
  /** Event Delay, in seconds: the next event comes at a random moment within it. */
  delay: number;
  /** Its Night Ambience and Night Event's keys (HOR-4949), where they differ from its day's: played from dusk to dawn. */
  night?: string;
  nightEvents?: string;
  /** Its Song's music key (HOR-4949): what plays there in place of the act's own track (areas.ts areaTrack). */
  song?: string;
  /** Its Material 1 (1-6): what its floor sounds of underfoot where a tile says nothing (footsteps.ts groundOf, HOR-4950). */
  material?: number;
}

interface Variant {
  file: string;
  /** D2's sustain loop, in seconds, for sounds that play as long as their missile flies (and ambience loops). */
  loop?: [number, number];
  /** sounds.txt's volume for this file, where a group's files differ (ambience events); else the sound's. */
  volume?: number;
}

export interface PlayOptions {
  volume?: number;
  /** Seconds from now. */
  delay?: number;
  /** Seconds to keep the sound going (looping its sustain if it has one), then fade it out. */
  duration?: number;
  /** Which of the sound's takes (its variants, in sounds.txt's order) plays, not one at random. */
  take?: number;
  /**
   * Where it's heard from (a monster, a missile, an object): panned and faded by its distance from the hero as D2 does,
   * and followed as it moves (soundSpace.ts, HOR-4947). Without it the sound is the hero's own, or the menus': centred,
   * at full volume, and ranked above the world's.
   */
  at?: Spot;
}

/** How often one sound key may play. Classes add their own with addSoundRules (ClassDef.soundRules). */
export interface Rule {
  /** Most copies playing at once. */
  max: number;
  /** Least time between two starts, in seconds. */
  gap: number;
  /** Random pitch spread, ± this fraction. */
  jitter: number;
  duration?: number;
}

const DEFAULT_RULE: Rule = { max: 3, gap: 0.04, jitter: 0.04 };

// Hundreds of monsters die at once, so each sound gets a few voices; past that, a crowd sounds the same.
// A key's rule merges 'prefix.*', then '*.suffix', then the key itself, each overriding the last.
const RULES: Record<string, Partial<Rule>> = {
  '*.hit': { max: 2, gap: 0.08, jitter: 0.08 },
  '*.death': { max: 4, gap: 0.05, jitter: 0.08 },
  '*.cast': { max: 2, gap: 0.08 },
  '*.travel': { max: 3, gap: 0.08 },
  // Each class adds its skills' rules (ClassDef.soundRules) and its hero's hit and death (heroSoundRules) when picked.
  'taunt.*': { max: 1, jitter: 0 },
  '*.attack1': { max: 3, gap: 0.08, jitter: 0.08 },
  '*.attack2': { max: 3, gap: 0.08, jitter: 0.08 },
  '*.weapon1': { max: 3, gap: 0.06, jitter: 0.08 },
  '*.weapon2': { max: 3, gap: 0.06, jitter: 0.08 },
  '*.neutral': { max: 2, gap: 0.5, jitter: 0.06 },
  // A monster's Init that plays once as it comes in (worldSounds.ts), and the Fallen's flee scream (HOR-4948).
  '*.init': { max: 1, gap: 0.5 },
  '*.flee': { max: 2, gap: 0.12 },
  // The hero's footsteps (footsteps.ts, HOR-4950): two a run cycle, never pitched off, as D2's.
  'step.*': { max: 2, gap: 0.05, jitter: 0 },
  // The hero's own lines (speak), never pitched off its voice.
  'voice.*': { max: 1, gap: 0, jitter: 0 },
  'curse.amplify': { max: 1, gap: 0.5, jitter: 0 },
  'curse.decrepify': { max: 1, gap: 0.5, jitter: 0 },
  'diablo.yell': { max: 1, jitter: 0 },
  boss: { max: 1, jitter: 0 },
  levelUp: { max: 1, gap: 0.3, jitter: 0 },
  // Charsi speaks one line at a time, and so does each act's smith by its portal (HOR-489, smith.ts).
  'charsi.*': { max: 1, jitter: 0 },
  'forge.*': { max: 1, jitter: 0 },
  'fara.*': { max: 1, jitter: 0 },
  'hratli.*': { max: 1, jitter: 0 },
  'halbu.*': { max: 1, jitter: 0 },
  'larzuk.*': { max: 1, jitter: 0 },
  click: { max: 2, jitter: 0 },
  'pickup.*': { gap: 0.06 },
  'drop.*': { gap: 0.06 },
  // The hero's weapon blows (blowSounds.ts, HOR-768): a Frenzy or a Fury swings several times a second.
  'swing.*': { max: 2, gap: 0.06, jitter: 0.06 },
  'impact.*': { max: 2, gap: 0.06, jitter: 0.08 },
};

const MAX_VOICES = 48;
/** Seconds past its end a sound the browser never said ended still holds its voice. */
const VOICE_GRACE = 1;
/** Milliseconds a rebuilt sound bus's old chain stays connected, for the sounds still going through it to finish. */
const OLD_EFFECTS_LINGER = 5000;
const FADE = 0.15;
const CROSSFADE = 2.5;
/**
 * D2 places an ambience event somewhere around you and lets distance soften it: each plays panned to a random side
 * (up to EVENT_PAN), at its sounds.txt volume times a random level from EVENT_FARTHEST (far off) to 1 (close by).
 */
const EVENT_FARTHEST = 0.4;
const EVENT_PAN = 0.8;
/** How often the ambience checks for its next event and its loop's arrival, in ms. */
const AMBIENCE_TICK = 200;
/**
 * Every event a browser may take as the gesture that lets sound start again: iOS counts a touch only as it ends
 * (touchend, pointerup, click), never as it lands, so a pointerdown alone never woke an iPhone's context (HOR-3565).
 */
const GESTURES = ['keydown', 'pointerdown', 'pointerup', 'touchend', 'click'];
/** How often a context that stopped while the page shows is tried again, in ms, until it runs. */
const RESUME_RETRY = 1000;
// D2 animates at 25 frames a second, item flips included.
const D2_FPS = 25;
/**
 * The Sound and Music sliders' positions (0–1), since HOR-415. v1 kept each as the bus's linear gain, read back as the
 * slider's position, so its low end was still loud: 0.05 was -26 dB.
 */
const SETTINGS_KEY = 'd2-survivors/audio/v2';
const OLD_SETTINGS_KEY = 'd2-survivors/audio/v1';

/**
 * A slider's position (0–1) as its bus's gain, squared: hearing is logarithmic, so the slider's low end has to fall
 * away fast to sound quiet. 1 is unity, 0.5 -12 dB, the lowest step (0.05) -52 dB, and 0 silent.
 */
export function sliderGain(position: number) {
  return level(position) ** 2;
}

/**
 * The whole mix's level, under the sliders. D2's sounds a hundred hits at a time ran a busy Act IV minute at -7.5 LUFS,
 * peaking above full scale, so HOR-415 put the master at -6 dB. With both sliders up (their default) that left a quiet
 * Act I minute at -20.4 LUFS and a busy Act IV one at -19.3, under web games' -14 to -16 (HOR-470,
 * docs/perf/2026-10-17-sound-levels.md). At -2 dB they measure -16.4 and -15.3, the limiter holding Act IV's peaks
 * at -3 dBFS.
 */
const MASTER_LEVEL = 10 ** (-2 / 20);
/**
 * The sound bus's compressor, which keeps a big fight dense without distorting, and the master's limiter after it,
 * which keeps the mix under full scale. Web Audio's compressor adds makeup gain as the spec's (the compression of a
 * full-scale signal, to the 0.6 power), so each is followed by a gain that takes it back off: below its threshold a
 * sound plays at its own level. Measured in Chrome with an OfflineAudioContext: +5.11 dB for the compressor, +1.71 for
 * the limiter (its hard knee: 0.6 × 3 dB × (1 - 1/20)).
 */
const GLUE = { threshold: -12, knee: 6, ratio: 8, attack: 0.003, release: 0.25 };
const GLUE_MAKEUP_DB = 5.11;
const LIMITER = { threshold: -3, knee: 0, ratio: 20, attack: 0.001, release: 0.1 };
const LIMITER_MAKEUP_DB = 1.71;

export interface Settings {
  sfx: number;
  music: number;
  muted: boolean;
  /** SOUND OPTIONS' OTHER MUSIC on an iPhone (HOR-6838): the game's sound mixes with another app's music (audioSessionType). */
  otherMusic: boolean;
}

interface Track {
  name: string;
  /** Its file, which areas whose songs share it keep playing (HOR-4949). */
  file: string;
  element: HTMLAudioElement;
  gain: GainNode;
}

interface Ambience {
  id: string;
  /** Whether it plays its night (setNight). */
  night: boolean;
  /** Fades the whole environment in and out; feeds the sound bus, so the Sound volume and mute cover it. */
  gain: GainNode;
  loop: AudioBufferSourceNode | null;
  /** AudioContext time of the next event. */
  nextEvent: number;
}

let manifest: AudioManifest | null = null;
/** A page with no sound at all (silence). */
let silent = false;
let settings: Settings = loadSettings();
let ctx: AudioContext | null = null;
/** Why the last key or click couldn't make the context, for the diagnostics (audioReport); the next one tries again. */
let startError: string | null = null;
let master: GainNode | null = null;
/** Where every sound and the ambience go in, before the compressor. */
let sfxBus: GainNode | null = null;
/** The Sound slider, after the compressor: the mix sounds the same at any volume, its low end as quiet as the curve. */
let sfxFader: GainNode | null = null;
let musicBus: GainNode | null = null;
/**
 * Each sound file's bytes, fetched once; decoded into `buffers` once audio is unlocked. Nothing is fetched just in
 * case: the menus fetch the click (and the hero select its own), a run its shared sounds (loadRunSounds) and its
 * class's (loadSounds), the MonsterBank what the act's next stretch needs (streamSounds), the ambience its area's.
 */
const fetched = new Map<string, Promise<ArrayBuffer | null>>();
/** The menus' own sound, fetched with the manifest. */
const UI_SOUNDS = ['click'];
/** Files loadSounds asked for (the menus', the run's, the class's), which streamed keys may share but never unload. */
const pinnedFiles = new Set<string>();
const buffers = new Map<string, AudioBuffer>();
const playing = new Map<string, { count: number; last: number }>();
const lastStart = new WeakMap<AudioBuffer, number>();
/** A sound playing: what ranks it for a voice (soundSpace.ts), and how it's let go. */
interface Sounding extends Ranked {
  key: string;
  /** The AudioContext time it's done by. */
  end: number;
  /** Lets its voice go: as it ends, or once `end` is well past. */
  release: () => void;
  /** Fades it out at once and lets its voice go, for a sound that outranks it. */
  cut: () => void;
  /** Where it's heard from, followed as it moves: its gain and pan, and its Falloff. None for the hero's own. */
  at?: { spot: Spot; falloff: number | undefined; gain: GainNode; pan: StereoPannerNode };
}

/**
 * The sounds playing. A sound lets its voice go as it ends, or once its end is well past where the browser never said
 * it ended: a voice held for good by a missing `ended` would, 48 of them in, keep every sound silent for good with the
 * music playing on (HOR-770).
 */
const sounding = new Set<Sounding>();
/** Where the hero hears from (listen): positioned sounds are panned and faded by their offset from it. */
let listener: Spot | null = null;
/** A sound heard where the hero stands, or with no hero to hear it from (the menus). */
const HERE = { gain: 1, pan: 0, distance: 0 };
/** Seconds a sound that loses its voice to one that outranks it takes to fade out, short enough not to click. */
const CUT_FADE = 0.03;
/** How quickly a moving sound's gain and pan follow it, a time constant in seconds. */
const PLACE_FOLLOW = 0.03;
let wantedTrack: string | null = null;
let track: Track | null = null;
let wantedAmbience: string | null = null;
let ambience: Ambience | null = null;
/** Whether the areas' night ambience plays (setNight, HOR-4949). */
let night = false;
/**
 * The environment whose song plays in place of the act's track (HOR-4949): the area's, from playAmbience; none from a
 * change of act's track until the new act's area is known, so the last act's area's song doesn't hold over.
 */
let songArea: string | null = null;
/** The track the tap last heard of (dev only): the one heardTrack picks. */
let tappedTrack: string | null = null;
/** The hero speaking: a line at a time, each not too often (voice.ts). */
const voice = new Voice();

/**
 * Dev only (tools/video, HOR-187): what the game asks to hear, as it asks, whether or not audio is unlocked, for a
 * frame-by-frame capture to rebuild the soundtrack offline in its own time. A sound comes with the file it would play
 * and the rule that limits it; the capture applies the rules itself.
 */
export type SoundTapEvent =
  | {
      kind: 'sound';
      key: string;
      file: string;
      volume: number;
      /** Where it's heard from (HOR-4947): its distance's gain and its pan, its distance (none past its reach) and rank. */
      gain: number;
      pan: number;
      distance?: number;
      priority: number;
      delay: number;
      duration?: number;
      loop?: [number, number];
      rule: Rule;
    }
  | { kind: 'voice'; key: string; file: string; volume: number }
  | { kind: 'music'; name: string | null; file?: string; volume?: number }
  | { kind: 'ambience'; id: string | null; loop?: { file: string; volume: number; loop?: [number, number] }; events?: { file: string; volume: number }[]; delay?: number };

/** Hands an event to the page's `__soundTap`, if a capture set one (dev builds only). */
function tap(event: SoundTapEvent) {
  if (!import.meta.env.DEV) return;
  (globalThis as { __soundTap?: (event: SoundTapEvent) => void }).__soundTap?.(event);
}

/** A variant of `key` for the tap, as startSound would pick one: `take`'s, else at random. */
function tapVariant(key: string, take?: number) {
  const def = manifest?.sounds[key];
  if (!def?.variants.length) return null;
  const variant = def.variants[pickTake(def.variants.length, take)];
  return { def, variant, volume: variant.volume ?? def.volume };
}

/**
 * No sound on this page, before its game is built (HOR-7535): a replay's page in Node, where nothing can play. It never
 * takes a manifest, so no sound is listed, fetched or kept, and the world's own sounds (worldSounds.ts) go unheard:
 * listing them was a twentieth of a short replay's time. What plays never reads a sound.
 */
export function silence() {
  silent = true;
  manifest = null;
}

/** Whether this page has no sound at all (silence). */
export const isSilent = () => silent;

/** Starts fetching the menus' click; sounds are decoded and music starts on the first key or click. */
export function initAudio(loaded: AudioManifest | null) {
  if (manifest || !loaded || silent) return;
  manifest = loaded;
  playThroughSilentSwitch();
  loadSounds((key) => UI_SOUNDS.includes(key));
  addEventListener('keydown', unlock, true);
  addEventListener('pointerdown', unlock, true);
  addEventListener('pointerup', unlock, true);
  addEventListener('touchend', unlock, true);
  addEventListener('click', (e) => {
    if (e.target instanceof Element && e.target.closest('button')) play('click');
  });
}

/**
 * Adds an older extraction's scenery.json sounds (the shrines', the lights', the red portal's) to audio.json's, loaded
 * as a run starts. Since HOR-310 audio.json has them itself and scenery.json none. Before, the scenery extractor wrote
 * copies of its own under scenery/sounds/, and a Sorceress run fetched the shrine's Fire Ball twice: a copy whose path
 * audio.json's sounds/ already has plays from that file instead.
 */
export function addScenerySounds(audio: AudioManifest, sounds: AudioManifest['sounds']) {
  const shared = new Set(Object.values(audio.sounds).flatMap((sound) => sound.variants.map((v) => v.file)));
  for (const [key, sound] of Object.entries(sounds)) {
    if (audio.sounds[key]) continue;
    const variants = sound.variants.map((v) => {
      const file = v.file.replace(/^scenery\//, '');
      return shared.has(file) ? { ...v, file } : v;
    });
    audio.sounds[key] = { ...sound, variants };
    audio.run = [...(audio.run ?? []), key];
  }
}

/**
 * Adds another manifest's sounds and music (the front end's hero-select sounds and title music); its sounds are
 * fetched when asked for (loadSounds). Works without audio.json too, and before or after audio is unlocked.
 */
export function addAudio(extra: Pick<AudioManifest, 'sounds' | 'music'>) {
  if (silent) return;
  if (!manifest) initAudio({ sounds: {}, music: {}, drops: {} });
  if (!manifest) return;
  Object.assign(manifest.sounds, extra.sounds);
  Object.assign(manifest.music, extra.music);
  if (ctx) switchTrack();
}

/** The saved slider positions (0–1, sliderGain makes them gains) and mute, for an options screen. */
export function audioSettings(): Readonly<Settings> {
  return { ...settings };
}

/** Turns all sound off or back on. Saved for next time. */
export function setMuted(muted: boolean) {
  settings.muted = muted;
  applySettings();
}

/** OTHER MUSIC on or off (HOR-6838): the audio session's type changes at once. Saved for next time. */
export function setOtherMusic(on: boolean) {
  settings.otherMusic = on;
  applySettings();
  if (!silent) playThroughSilentSwitch();
}

/** The audio.json keys starting with `prefix` (mon.fallen. → every sound of the Fallen's set). */
export function soundKeys(prefix: string) {
  return manifest ? Object.keys(manifest.sounds).filter((key) => key.startsWith(prefix)) : [];
}

/**
 * Drops the files of these streamed keys (monsters an act is done with, an area left behind); files loadSounds
 * asked for, or `keep` lists, stay.
 */
export function unloadSounds(keys: string[], keep?: ReadonlySet<string>) {
  for (const key of keys) {
    for (const { file } of manifest?.sounds[key]?.variants ?? []) {
      if (pinnedFiles.has(file) || keep?.has(file)) continue;
      fetched.delete(file);
      buffers.delete(file);
    }
  }
}

/**
 * Starts fetching the sounds `wanted` picks by key, for good (a class's skills' and hero's, when it's picked); safe
 * to call again.
 */
export function loadSounds(wanted: (key: string) => boolean) {
  if (!manifest) return;
  const keys = Object.keys(manifest.sounds).filter(wanted);
  for (const key of keys) for (const { file } of manifest.sounds[key].variants) pinnedFiles.add(file);
  fetchSounds(keys);
}

/** Starts fetching the sounds of keys starting with these prefixes, until unloadSounds lets them go (MonsterBank). */
export function streamSounds(prefixes: string[]) {
  if (manifest) fetchSounds(Object.keys(manifest.sounds).filter((key) => prefixes.some((prefix) => key.startsWith(prefix))));
}

/** Starts fetching the sounds every run plays, whatever its class and act (those `wanted` keeps); for the start of a run. */
export function loadRunSounds(wanted: (key: string) => boolean = () => true) {
  const run = new Set(manifest?.run);
  loadSounds((key) => run.has(key) && wanted(key));
}

/** Adds or overrides sound rules, keyed like RULES ('fireBolt.travel', 'bash.*'). */
export function addSoundRules(rules: Record<string, Partial<Rule>>) {
  Object.assign(RULES, rules);
}

/** The rules every hero's own hit and death sounds follow (sorceress.hit, sorceress.death). */
export function heroSoundRules(cls: string): Record<string, Partial<Rule>> {
  return { [`${cls}.hit`]: { max: 1, gap: 0.4, jitter: 0 }, [`${cls}.death`]: { max: 1, jitter: 0 } };
}

/** Plays a sound from audio.json by its game key, if it's loaded and its rule allows another copy. */
export function play(key: string, options: PlayOptions = {}) {
  try {
    startSound(key, options);
  } catch (e) {
    console.warn(`Couldn't play ${key}`, e); // sound never gets to stop the game
  }
}

/** Starts fetching a class's own lines (speak) for good: with the class, and for the hero Charsi trades with. */
export function loadVoice(cls: string) {
  loadSounds((key) => key.startsWith(`voice.${cls}.`));
}

/**
 * The hero's own D2 line for `moment` (voice.ts), in its class's voice: never over another line, and not again until
 * the moment's cooldown is past. Silent where D2 has no line for the class, or the install had no speech to extract.
 */
export function speak(cls: string, moment: VoiceMoment) {
  if (import.meta.env.DEV) {
    const line = tapVariant(voiceKey(cls, moment));
    if (line) tap({ kind: 'voice', key: voiceKey(cls, moment), file: line.variant.file, volume: line.volume });
  }
  if (!ctx || !voice.free(moment, ctx.currentTime)) return;
  try {
    const length = startSound(voiceKey(cls, moment), {});
    if (length !== null) voice.spoke(moment, ctx.currentTime, length);
  } catch (e) {
    console.warn(`Couldn't speak ${moment}`, e);
  }
}

/** How a sound at `spot` is heard from where the hero stands (soundSpace.ts): HERE with no hero to hear it from. */
function placed(spot: Spot, falloff: number | undefined) {
  return listener ? placeSound(spot.x - listener.x, spot.y - listener.y, falloff) : HERE;
}

/**
 * Starts a sound: how long it plays from now, in seconds, or null if it didn't start. A sound past its Falloff's reach
 * never starts. One its key's rule or the voices' limit would keep out takes the voice of the lowest-ranked sound it
 * outranks (soundSpace.ts outranks: the higher Priority, then the nearer; the hero's own at D2's +80), as D2 keeps its
 * channels for the sounds that matter: a key's copies go to the nearest.
 */
function startSound(key: string, options: PlayOptions): number | null {
  const def = manifest?.sounds[key];
  const place = options.at ? placed(options.at, def?.falloff) : HERE;
  if (import.meta.env.DEV) {
    const picked = tapVariant(key, options.take);
    if (picked) {
      const { variant, volume } = picked;
      const rule = ruleFor(key);
      // Where it's heard from, for the capture to place it as this does (out of reach: `gain` 0 and no distance).
      const space = { gain: place?.gain ?? 0, pan: place?.pan ?? 0, distance: place?.distance, priority: rankOf(def?.priority, !options.at) };
      tap({ kind: 'sound', key, file: variant.file, volume: volume * (options.volume ?? 1), ...space, delay: options.delay ?? 0, duration: options.duration ?? rule.duration, loop: variant.loop, rule });
    }
  }
  if (!ctx || !sfxBus || !def || !place || settings.muted) return null;
  const now = ctx.currentTime;
  for (const sound of sounding) if (now > sound.end + VOICE_GRACE) sound.release();
  const rank: Ranked = { priority: rankOf(def.priority, !options.at), distance: place.distance };
  const rule = ruleFor(key);
  const state = playing.get(key) ?? { count: 0, last: -Infinity };
  if (now - state.last < rule.gap) return null;
  // The voice it would take, if it has to take one: a farther copy of its own, else the lowest-ranked of all.
  const copy = state.count >= rule.max ? weakest([...sounding].filter((s) => s.key === key)) : undefined;
  if (state.count >= rule.max && (!copy || !outranks(rank, copy))) return null;
  const other = !copy && sounding.size >= MAX_VOICES ? weakest(sounding) : undefined;
  if (!copy && sounding.size >= MAX_VOICES && (!other || !outranks(rank, other))) return null;
  const variant = def.variants[pickTake(def.variants.length, options.take)];
  const buffer = buffers.get(variant.file);
  // Skills sharing a cast sound in the same frame would just stack the same file louder.
  if (!buffer || now - (lastStart.get(buffer) ?? -Infinity) < 0.02) return null;
  (copy ?? other)?.cut();

  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = 1 + (cosmeticRandom() * 2 - 1) * rule.jitter;
  const gain = ctx.createGain();
  const volume = (variant.volume ?? def.volume) * (options.volume ?? 1);
  gain.gain.value = volume;
  // A positioned sound goes through its own gain and pan, which follow it as it moves (listen).
  const at = options.at && {
    spot: options.at,
    falloff: def.falloff,
    gain: new GainNode(ctx, { gain: place.gain }),
    pan: new StereoPannerNode(ctx, { pan: place.pan }),
  };
  if (at) source.connect(gain).connect(at.gain).connect(at.pan).connect(sfxBus);
  else source.connect(gain).connect(sfxBus);

  const start = now + (options.delay ?? 0);
  const duration = options.duration ?? rule.duration;
  if (duration !== undefined && variant.loop && duration > buffer.duration) {
    source.loop = true;
    [source.loopStart, source.loopEnd] = variant.loop;
  }
  source.start(start);
  if (duration !== undefined) {
    const end = start + duration;
    gain.gain.setValueAtTime(volume, Math.max(start, end - FADE));
    gain.gain.linearRampToValueAtTime(0, end);
    source.stop(end);
  }

  state.count++;
  state.last = now;
  playing.set(key, state);
  lastStart.set(buffer, now);
  const length = (options.delay ?? 0) + (duration ?? buffer.duration / source.playbackRate.value);
  const output = at?.pan ?? gain;
  /** Frees its voice; true the first time. */
  const free = () => {
    if (!sounding.delete(voice)) return false;
    state.count--;
    return true;
  };
  const voice: Sounding = {
    ...rank,
    key,
    end: now + length,
    at,
    release: () => {
      if (free()) output.disconnect();
    },
    cut: () => {
      if (!free() || !ctx) return;
      const t = ctx.currentTime;
      gain.gain.cancelScheduledValues(t);
      gain.gain.setValueAtTime(gain.gain.value, t);
      gain.gain.linearRampToValueAtTime(0, t + CUT_FADE);
      source.onended = () => output.disconnect();
      source.stop(t + CUT_FADE);
    },
  };
  sounding.add(voice);
  source.onended = voice.release;
  return length;
}

/**
 * Where the hero hears from, each frame (Game.ts): every positioned sound playing is placed again, so one that moves,
 * or that the hero moves past, pans and fades with it, and one now past its Falloff's reach stops, as D2's does. Null
 * (the menus, the camp's screens) hears every sound as the hero's own.
 */
export function listen(at: Spot | null) {
  listener = at;
  if (!ctx) return;
  const now = ctx.currentTime;
  for (const voice of sounding) {
    if (!voice.at) continue;
    const place = placed(voice.at.spot, voice.at.falloff);
    if (!place) {
      voice.cut();
      continue;
    }
    voice.distance = place.distance;
    follow(voice.at.gain.gain, place.gain, now);
    follow(voice.at.pan.pan, place.pan, now);
  }
}

/** Eases a placement's param to `value`, if it moved enough to hear: a frame's step for each of 48 voices adds up. */
function follow(param: AudioParam, value: number, now: number) {
  if (Math.abs(param.value - value) > 0.01) param.setTargetAtTime(value, now, PLACE_FOLLOW);
}

/** A loop held at its nearest source (holdLoops): its source, gain, pan, and when it was last held. */
interface HeldLoop {
  source: AudioBufferSourceNode;
  gain: GainNode;
  place: GainNode;
  pan: StereoPannerNode;
  /** When it was last held, and on which call of holdLoops. */
  held: number;
  call: number;
}
const heldLoops = new Map<string, HeldLoop>();
let holdCall = 0;
/** Seconds a loop takes to fade in or out. */
const LOOP_FADE = 0.3;
/** Seconds a loop nothing holds any more plays on before it fades (the run paused, its menu up): D2 stops its sounds there. */
const LOOP_LETGO = 0.5;

/** Whether `key` loops for as long as its source is there (sounds.txt Loop: audio.json's `loops`, HOR-4948). */
export function isLoop(key: string) {
  return !!manifest?.sounds[key]?.loops;
}

/**
 * The loops the world holds this frame (worldSounds.ts, HOR-4948), each key with every source that has it: one voice a
 * key, placed at the nearest of them, as D2 plays one channel for all a loop's sources (a brazier's fire, a swarm's hum).
 * A key with no source within its Falloff's reach fades out; one not held for LOOP_LETGO fades too. Cheap each frame.
 */
export function holdLoops(wanted: ReadonlyMap<string, readonly Spot[]>) {
  if (!ctx || !sfxBus || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  const call = ++holdCall;
  for (const [key, spots] of wanted) {
    const def = manifest?.sounds[key];
    if (!def?.loops || settings.muted) continue;
    let place: ReturnType<typeof placed> = null;
    for (const spot of spots) {
      const at = placed(spot, def.falloff);
      if (at && (!place || at.distance < place.distance)) place = at;
    }
    let held = heldLoops.get(key);
    if (!place) continue;
    if (!held) {
      const variant = def.variants[0];
      const buffer = buffers.get(variant.file);
      if (!buffer) continue;
      const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
      if (variant.loop && (variant.loop[0] > 0 || variant.loop[1] < buffer.duration - 0.001)) [source.loopStart, source.loopEnd] = variant.loop;
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(variant.volume ?? def.volume, now + LOOP_FADE);
      const placeGain = new GainNode(ctx, { gain: place.gain });
      const pan = new StereoPannerNode(ctx, { pan: place.pan });
      source.connect(gain).connect(placeGain).connect(pan).connect(sfxBus);
      // Each loop starts at a random point of its file, so two of one kind never start in step.
      source.start(now, cosmeticRandom() * buffer.duration);
      held = { source, gain, place: placeGain, pan, held: now, call };
      heldLoops.set(key, held);
    }
    held.held = now;
    held.call = call;
    follow(held.place.gain, place.gain, now);
    follow(held.pan.pan, place.pan, now);
  }
  for (const [key, held] of heldLoops) if (held.call !== call) letGoLoop(key, held);
}

/** Fades a held loop out and lets it go. */
function letGoLoop(key: string, held: HeldLoop) {
  if (!ctx) return;
  heldLoops.delete(key);
  const now = ctx.currentTime;
  held.gain.gain.cancelScheduledValues(now);
  held.gain.gain.setValueAtTime(held.gain.gain.value, now);
  held.gain.gain.linearRampToValueAtTime(0, now + LOOP_FADE);
  held.source.onended = () => held.pan.disconnect();
  held.source.stop(now + LOOP_FADE);
}

/** Loops nothing has held for LOOP_LETGO (the run paused or over) fade out: from the ambience's tick. */
function tickLoops() {
  if (!ctx) return;
  for (const [key, held] of heldLoops) if (ctx.currentTime - held.held > LOOP_LETGO) letGoLoop(key, held);
}

/**
 * Crossfades to a track from audio.json (act1–act5, town, tristram, diablo) or frontend.json (title); null fades the
 * music out. The town brings the Rogue Encampment's ambience and the title none; in a run the Director picks it.
 */
export function playMusic(name: string | null) {
  if (name !== wantedTrack) songArea = null;
  wantedTrack = name;
  tapTrack();
  if (ctx) switchTrack();
  if (name === 'town') playAmbience('Rogue Encampment', 0);
  else if (!name || name === 'title') playAmbience(null);
}

/**
 * Crossfades to a D2 area's ambience under the music: its sound environment's loop, and its events at random within
 * D2's delay. `area` is a D2 area name (an act's zone, areas.ts) looked up in `act`'s areas first; one D2 doesn't have
 * gets the act's wilderness. Null fades it out. Cheap to call every frame.
 */
export function playAmbience(area: string | null, act = 0) {
  const sounds = manifest?.ambience;
  let id: string | null = null;
  if (area && sounds) {
    const key = areaKey(area);
    id = sounds.areas[act]?.[key] ?? sounds.areas.find((areas) => areas?.[key])?.[key] ?? sounds.acts[act] ?? null;
  }
  if (id !== songArea) {
    songArea = id;
    tapTrack();
    if (ctx) switchTrack();
  }
  if (id === wantedAmbience) return;
  wantedAmbience = id;
  if (import.meta.env.DEV) {
    const env = id ? manifest?.ambience?.environs[id] : undefined;
    const loop = env?.loop ? manifest?.sounds[env.loop] : undefined;
    const events = env?.events ? manifest?.sounds[env.events] : undefined;
    tap({
      kind: 'ambience',
      id,
      loop: loop?.variants[0] && { file: loop.variants[0].file, volume: loop.variants[0].volume ?? loop.volume, loop: loop.variants[0].loop },
      events: events?.variants.map((v) => ({ file: v.file, volume: v.volume ?? events.volume })),
      delay: env?.delay,
    });
  }
  // Fetched as soon as it's wanted, so it's in by the time audio unlocks.
  fetchSounds(ambienceKeys(id));
  if (ctx) switchAmbience();
}

/** The Material 1 of the area's sound environment playing now (HOR-4950, footsteps.ts groundOf), where it has one. */
export function areaMaterial() {
  return wantedAmbience ? manifest?.ambience?.environs[wantedAmbience]?.material : undefined;
}

/**
 * Whether the areas' ambience plays its night (HOR-4949: areas.ts nightSounds of the day's angle, each frame from
 * Game.ts): the loop crossfades where the night's differs, and the events follow. Cheap to call every frame.
 */
export function setNight(isNight: boolean) {
  if (isNight === night) return;
  night = isNight;
  if (ctx) switchAmbience();
}

/**
 * The track to play: the one asked for (playMusic), an act's giving way to its area's song (areas.ts areaTrack,
 * HOR-4949), where the extraction has it.
 */
function heardTrack() {
  const song = songArea ? manifest?.ambience?.environs[songArea]?.song : undefined;
  const track = areaTrack(wantedTrack, song);
  return track && manifest?.music[track] ? track : wantedTrack;
}

/** Hands the track now heard to the dev tap as it changes (tools/video's capture plays it back). */
function tapTrack() {
  if (!import.meta.env.DEV) return;
  const name = heardTrack();
  if (name === tappedTrack) return;
  tappedTrack = name;
  const def = name ? manifest?.music[name] : undefined;
  tap({ kind: 'music', name, file: def?.file, volume: def?.volume });
}

/** The rain's loop (weather.ts): weatherView.ts adds it from weather.json under this key. */
export const RAIN_SOUND = 'weather.rain';
/** How quickly the rain's loop follows the storm, a time constant in seconds. */
const RAIN_FOLLOW = 0.5;
/** The rain's loop as it plays, or null: its source, and the gain it's heading for. */
let rain: { source: AudioBufferSourceNode; gain: GainNode; level: number } | null = null;
let rainLevel = 0;

/**
 * D2's rain (HOR-4916): its loop at the storm's strength `level` (0 to 1, weather.ts strengthOf), on the sound bus beside
 * the ambience, so the Sound volume and mute cover it. 0 lets it fade out. Fetched the first time it's wanted; cheap to
 * call every frame.
 */
export function playRain(level: number) {
  rainLevel = Math.min(1, Math.max(0, level));
  if (rainLevel > 0) fetchSounds([RAIN_SOUND]);
  tickRain();
}

function tickRain() {
  if (!ctx || !sfxBus || ctx.state !== 'running') return;
  const def = manifest?.sounds[RAIN_SOUND];
  const variant = def?.variants[0];
  const target = (variant?.volume ?? def?.volume ?? 1) * rainLevel;
  if (!rain) {
    const buffer = variant && buffers.get(variant.file);
    if (!buffer || target <= 0) return;
    const source = new AudioBufferSourceNode(ctx, { buffer, loop: true });
    // Between its points, as the ambience's loops: past them is padding a browser left after a decoded M4A's end.
    if (variant.loop && variant.loop[1] < buffer.duration - 0.001) [source.loopStart, source.loopEnd] = variant.loop;
    const gain = new GainNode(ctx, { gain: 0 });
    source.connect(gain).connect(sfxBus);
    source.start();
    rain = { source, gain, level: 0 };
  }
  if (Math.abs(target - rain.level) < 0.005 && target > 0) return;
  rain.level = target;
  rain.gain.gain.setTargetAtTime(target, ctx.currentTime, RAIN_FOLLOW);
  if (target > 0) return;
  // Let go once it has faded: the next storm starts it again.
  const old = rain;
  rain = null;
  old.source.stop(ctx.currentTime + RAIN_FOLLOW * 6);
  old.source.onended = () => old.gain.disconnect();
}

/** Whether sound is off (M, or SOUND OPTIONS' MUTE): saved, so a page can open muted (HOR-5022). */
export const isMuted = () => settings.muted;

/**
 * What a muted page's first run says (HOR-5022, Game.ts tellMuted): the key that turns sound back on, or on a touch
 * screen (or with no key bound) SOUND OPTIONS, whose MUTE line does.
 */
export const mutedLine = (touch: boolean, key: string | null) => (touch || !key ? 'Sound is off. Turn it on in SOUND OPTIONS' : `Sound is off. Press ${key} to turn it on`);

/** Returns whether sound is now off. Saved for next time. */
export function toggleMute() {
  settings.muted = !settings.muted;
  applySettings();
  return settings.muted;
}

/** Slider positions, 0–1 each (sliderGain); saved for next time. */
export function setVolumes({ sfx = settings.sfx, music = settings.music }: { sfx?: number; music?: number }) {
  settings = { ...settings, sfx: level(sfx), music: level(music) };
  applySettings();
}

/**
 * The skills whose `.cast` is the class's own voice, skills.txt stsoundclass with no stsound (tools/extract-audio.ts):
 * the Barbarian's yells and grunts, the Amazon's Jab and Fend. D2 1.14d plays it only for a hero of the skill's class,
 * so an Amazon's Call to Arms casts Battle Orders without the Barbarian's cry (HOR-5041).
 */
export const CLASS_VOICED: ReadonlySet<string> = new Set([
  'jab', 'fend', 'bash', 'howl', 'findPotion', 'leap', 'taunt', 'shout', 'stun', 'findItem', 'leapAttack', 'concentrate',
  'battleCry', 'battleOrders', 'whirlwind', 'berserk', 'warCry', 'battleCommand',
]);

/**
 * A skill's D2 sounds as it fires: skills.txt stsound (`.cast`) and dosound (`.do`), then its missile's travel sound
 * (`.travel`) for as long as it flies. `key` is the skill's camelCased skills.txt name (fireBolt, boneSpear). `own`:
 * whether the caster is a hero of the skill's class; one who isn't (gear's skills) has no class voice (CLASS_VOICED).
 */
export function skillCast(key: string, own = true) {
  for (const sound of skillCastSounds(key, own)) play(sound);
}

/** The keys skillCast plays, in order. */
export const skillCastSounds = (key: string, own = true) =>
  [own || !CLASS_VOICED.has(key) ? `${key}.cast` : '', `${key}.do`, `${key}.travel`].filter(Boolean);

/** A rune's row in audio.json `drops` (misc.txt's runes all land with item_rune, on one frame): a runeword's (HOR-4893). */
const RUNE_DROP = 'el rune';

/**
 * What a drop plays as it lands, each key with its delay in seconds: the base item's landing sound on the frame D2 lands
 * it, a unique's, set item's (HOR-174) or runeword's chime with it, and a runeword's D2 rune drop sound on a rune's
 * frame (HOR-4893): it drops finished, with no runes of its own to make it (HOR-180).
 */
export function dropSounds(drops: AudioManifest['drops'], item: Pick<Item, 'base' | 'rarity'>) {
  const drop = drops[item.base.toLowerCase()];
  const delay = (drop?.frame ?? 12) / D2_FPS;
  const out: { key: string; delay: number }[] = drop ? [{ key: drop.sound, delay }] : [];
  if (item.rarity === 'unique' || item.rarity === 'runeword' || item.rarity === 'set') out.push({ key: 'item.unique', delay });
  const rune = item.rarity === 'runeword' ? drops[RUNE_DROP] : undefined;
  if (rune) out.push({ key: rune.sound, delay: rune.frame / D2_FPS });
  return out;
}

/** The flip, then what it plays as it lands (dropSounds), where it lands (`at`). */
export function itemDropped(item: Pick<Item, 'base' | 'rarity'>, at?: Spot) {
  play('item.flippy', { at });
  for (const { key, delay } of dropSounds(manifest?.drops ?? {}, item)) play(key, { delay, at });
}

/** A weapon's weapons.txt hit class by its base name (audio.json `weapons`), or undefined where the extraction has none. */
export function weaponHitClass(base: string): HitClass | undefined {
  return manifest?.weapons?.[base.toLowerCase()];
}

/**
 * Whether `key` is one of the items' sounds: a base's landing sound (audio.json `drops`, which itemSound plays), the
 * pickups' (gold, a potion, a scroll) and the flip and unique chime of itemDropped.
 */
export function isItemSound(key: string) {
  return key.startsWith('drop.') || key.startsWith('pickup.') || key.startsWith('item.') || Object.values(manifest?.drops ?? {}).some((d) => d.sound === key);
}

/**
 * Starts fetching the items' sounds for good (HOR-1671): the camp's stash, Charsi and the smiths play them as items are
 * picked up, put down, bought and sold, and before a run had loaded them (loadRunSounds) they were silent there.
 */
export function loadItemSounds() {
  loadSounds(isItemSound);
}

/** The base item's own D2 sound, at once: what D2 plays as an item lands in the inventory (a ware bought from an NPC, gold from a sale). */
export function itemSound(base: string) {
  const drop = manifest?.drops[base.toLowerCase()];
  if (drop) play(drop.sound);
}

/** A stinger, then the boss's own D2 taunt if it has one (Blood Raven, The Smith, Baal), and its music if it has its own (Baal). */
export function bossArrives(name: string) {
  const who = name.toLowerCase().replace(/^the /, '').replace(/[^a-z]/g, '');
  play('boss');
  play(tauntKey(name), { delay: 0.8 });
  if (manifest?.music[who]) playMusic(who);
}

/** The sound key of a boss's D2 taunt, by its name (taunt.bloodraven, taunt.smith), whether or not it has one. */
export function tauntKey(name: string) {
  return `taunt.${name.toLowerCase().replace(/^the /, '').replace(/[^a-z]/g, '')}`;
}

/** A take of `count`: `take`, held to those there are, else one at random. */
const pickTake = (count: number, take?: number) => (take === undefined ? Math.floor(cosmeticRandom() * count) : Math.min(Math.max(0, take), count - 1));

/**
 * Diablo's warning in Hardcore (HOR-3538, the owner, 27 Oct): D2's Act IV taunt, its first take (HARDCORE_TAUNT), "Not
 * even death can save you from me", as the Dark Wanderer takes a hero into Hardcore and as a Hardcore hero dies, `delay`
 * seconds from now. Its length in seconds from now, for the switch to wait out before it reloads; null where it didn't
 * play (muted, or not loaded yet).
 */
export const HARDCORE_TAUNT = 0;
export function diabloWarns(delay = 0): number | null {
  const key = 'taunt.diablo';
  try {
    return startSound(key, { take: HARDCORE_TAUNT, delay });
  } catch (e) {
    console.warn(`Couldn't play ${key}`, e); // sound never gets to stop the game
    return null;
  }
}

/** The keys diabloArrives plays, for loading ahead. */
export const DIABLO_SOUNDS = ['diablo.yell', 'taunt.diablo'];

export function diabloArrives() {
  play('diablo.yell');
  play('taunt.diablo', { delay: 1.2 });
  playMusic('diablo');
}

function ruleFor(key: string): Rule {
  const dot = key.indexOf('.');
  return {
    ...DEFAULT_RULE,
    ...(dot > 0 ? RULES[`${key.slice(0, dot)}.*`] : undefined),
    ...(dot > 0 ? RULES[`*${key.slice(dot)}`] : undefined),
    ...RULES[key],
  };
}

function unlock() {
  if (ctx || !manifest) return;
  try {
    ctx = new AudioContext();
  } catch (error) {
    // No Web Audio, or the browser wouldn't make a context (no output device just then): silent for now, and the next
    // key or click tries again. It used to give up for good, silent until the page was loaded again (HOR-4252).
    startError = describe(error);
    return;
  }
  startError = null;
  removeEventListener('keydown', unlock, true);
  removeEventListener('pointerdown', unlock, true);
  removeEventListener('pointerup', unlock, true);
  removeEventListener('touchend', unlock, true);
  const context = ctx;
  // A context the browser stops (suspended, interrupted) goes in the diagnostics' log, and its coming back.
  let stopped = false;
  context.onstatechange = () => {
    if (context.state === 'running' && !stopped) return;
    stopped = context.state !== 'running';
    diagnostics.note('note', `sound: the audio context is ${context.state}`);
    if (stopped) keepResuming();
  };
  void ctx.resume();
  // Dozens of D2 sounds overlapping clip: the sound bus goes through a compressor, and the whole mix a limiter.
  master = new GainNode(ctx);
  musicBus = new GainNode(ctx);
  buildEffects(ctx);
  musicBus.connect(master);
  master.connect(new DynamicsCompressorNode(ctx, LIMITER)).connect(makeupGain(ctx, LIMITER_MAKEUP_DB)).connect(ctx.destination);
  applySettings();
  for (const [file, bytes] of fetched) void decode(ctx, file, bytes);
  switchTrack();
  switchAmbience();
  setInterval(() => {
    tickAmbience();
    tickLoops();
  }, AMBIENCE_TICK);
  // A browser may suspend the context on its own (a backgrounded tab, an audio device that changed): the page coming
  // back, or the next key or click, starts it again. A hidden page or the Android shell's background mode also mutes
  // the game: the context suspends and the music pauses, and both come back once the page shows again.
  const onBackgroundChange = () => {
    if (!ctx || ctx.state === 'closed') return;
    if (backgrounded()) {
      const element = track?.element;
      if (element && !element.paused) element.pause();
      if (ctx.state === 'running') void ctx.suspend().catch(() => {});
    } else {
      wakeAudio();
    }
  };
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onBackgroundChange);
  }
  addEventListener('d2s-background-change', onBackgroundChange);
  for (const gesture of GESTURES) addEventListener(gesture, resumeContext, true);
}

/** Whether the page is hidden or the Android shell's background render skip is on. */
function backgrounded() {
  return (typeof document !== 'undefined' && document.hidden) || (globalThis as { __d2sBackgroundRenderSkip?: boolean }).__d2sBackgroundRenderSkip === true;
}

const audioSession = () => (globalThis.navigator as { audioSession?: { type: string } } | undefined)?.audioSession;

/**
 * Whether this browser has an audio session to choose on a touch screen (Safari 16.4 on, on an iPhone or an iPad), so
 * SOUND OPTIONS offers OTHER MUSIC (HOR-6838). A Mac's Safari has the session too, but no silent switch, and plays
 * beside other apps' music either way.
 */
export const canMixMusic = () => !!audioSession() && (globalThis.navigator?.maxTouchPoints ?? 0) > 0;

/**
 * The audio session's type iOS is asked for. 'playback' by default: iOS plays a page's Web Audio as it rings, silent
 * with the ring/silent switch on silent, unless the page says it's media (Safari 16.4's audioSession), and a game's
 * sound then plays through the switch as a video's does, stopping other apps' music. With OTHER MUSIC on, 'ambient': the
 * game's sound mixes with the other app's music and follows the silent switch (HOR-6838). Either is a fixed type, never
 * 'auto', which keeps iOS from switching the session's kind as each music track's <audio> element starts and stopping
 * the context mid-run (entering Tristram, an act's waypoint) (HOR-3565).
 */
export const audioSessionType = (otherMusic: boolean) => (otherMusic ? 'ambient' : 'playback');

function playThroughSilentSwitch() {
  const session = audioSession();
  if (!session) return;
  const type = audioSessionType(settings.otherMusic);
  if (session.type === type) return;
  try {
    session.type = type;
  } catch {
    // An older Safari that has the object but not this type: it rings as before.
  }
}

/**
 * A context the browser stopped (iOS "interrupted" by a call, Siri or a change of audio route, or "suspended") is tried
 * again each second while the page shows, until it runs: once a gesture has started it, a browser lets it start again
 * without one, and a controller's presses, which no browser counts as a gesture, may be all the player gives it.
 */
let resumeTimer: ReturnType<typeof setInterval> | null = null;
function keepResuming() {
  if (resumeTimer) return;
  resumeTimer = setInterval(() => {
    if (!ctx || ctx.state === 'running' || ctx.state === 'closed') {
      clearInterval(resumeTimer!);
      resumeTimer = null;
    } else if (!backgrounded()) {
      resumeContext();
    }
  }, RESUME_RETRY);
}

/** A gain that takes a compressor's own makeup gain (in dB) back off. */
function makeupGain(context: AudioContext, db: number) {
  return new GainNode(context, { gain: 10 ** (-db / 20) });
}

/**
 * The sound bus, its compressor and the Sound slider's fader, into the master. Built anew by wakeAudio: a compressor
 * whose state went bad (a non-finite sample sticks in Web Audio's compressor) would keep every sound silent for good
 * while the music, on its own bus, plays on (HOR-770). The old chain lets what's still sounding through it finish.
 */
function buildEffects(context: AudioContext) {
  const old = sfxBus && sfxFader ? { bus: sfxBus, fader: sfxFader } : null;
  sfxBus = new GainNode(context);
  sfxFader = new GainNode(context, { gain: sliderGain(settings.sfx) });
  sfxBus.connect(new DynamicsCompressorNode(context, GLUE)).connect(makeupGain(context, GLUE_MAKEUP_DB)).connect(sfxFader).connect(master!);
  if (ambience) {
    ambience.gain.disconnect();
    ambience.gain.connect(sfxBus);
  }
  if (rain) {
    rain.gain.disconnect();
    rain.gain.connect(sfxBus);
  }
  if (old) {
    setTimeout(() => {
      old.bus.disconnect();
      old.fader.disconnect();
    }, OLD_EFFECTS_LINGER);
  }
}

/** Starts the context again if the browser suspended it, and the music if it paused it; cheap enough for every key and click. */
function resumeContext() {
  if (!ctx || backgrounded()) return;
  if (ctx.state !== 'running' && ctx.state !== 'closed') void ctx.resume().catch(() => {});
  // iOS pauses a media element for an interruption and never plays it again: the music stayed silent after (HOR-3565).
  // A track fading out has left `track` already, so the one here is meant to play.
  const element = track?.element;
  if (element?.paused && !element.error) void element.play().catch(() => {});
}

/**
 * A controller's press (padControl): browsers don't count it as a gesture, but a context a gesture started before may
 * start again on it, and a controller player may never touch the screen again in the run (HOR-3565).
 */
export function padPressed() {
  resumeContext();
}

/**
 * The run coming back from a pause (the Esc menu, a lost display's hold, a hidden page): the sound effects come back
 * with it, whatever silenced them while it waited (HOR-770). The context starts again if it was suspended, voices whose
 * sounds are long done are let go, and the effects get a fresh bus. The music, on its own bus, goes on as it was.
 */
export function wakeAudio() {
  if (!ctx || !master) return;
  try {
    resumeContext();
    const now = ctx.currentTime;
    for (const sound of sounding) if (now > sound.end + VOICE_GRACE) sound.release();
    buildEffects(ctx);
  } catch (e) {
    console.warn("Couldn't wake the sound", e); // sound never gets to stop the game
  }
}

/** Fetches the files behind these keys that aren't fetched yet; once audio is unlocked, decodes them as they arrive. */
function fetchSounds(keys: string[]) {
  for (const key of keys) {
    for (const { file } of manifest?.sounds[key]?.variants ?? []) {
      if (fetched.has(file)) continue;
      const bytes = fetch(d2Url(file))
        .then((response) => (response.ok ? response.arrayBuffer() : null))
        .catch(() => null); // a missing file just stays silent
      fetched.set(file, bytes);
      if (ctx) void decode(ctx, file, bytes);
    }
  }
}

async function decode(context: AudioContext, file: string, bytes: Promise<ArrayBuffer | null>) {
  const data = await bytes;
  if (!data) return;
  try {
    // decodeAudioData takes the bytes it's given: a copy, so a failed decode can be tried again.
    buffers.set(file, await context.decodeAudioData(data.slice(0)));
  } catch {
    retryDecode(context, file, data);
  }
}

/**
 * Decodes that failed, tried again one at a time (HOR-768). Firefox on Android failed dozens of sounds at once as an
 * act's monsters' came in together, every file its sound set or a weapon's, as if it ran out of decoders in the burst:
 * one at a time, a moment apart, they get another chance. A file that fails DECODE_TRIES times stays silent.
 */
const retrying: { file: string; data: ArrayBuffer; tries: number }[] = [];
let retryingNow = false;
const DECODE_TRIES = 3;
const DECODE_RETRY_WAIT = 250;

function retryDecode(context: AudioContext, file: string, data: ArrayBuffer) {
  retrying.push({ file, data, tries: 1 });
  if (!retryingNow) void retryDecodes(context);
}

async function retryDecodes(context: AudioContext) {
  retryingNow = true;
  while (retrying.length) {
    await new Promise((resolve) => setTimeout(resolve, DECODE_RETRY_WAIT));
    const job = retrying.shift()!;
    try {
      buffers.set(job.file, await context.decodeAudioData(job.data.slice(0)));
    } catch {
      if (++job.tries < DECODE_TRIES) retrying.push(job);
      else console.warn(`Couldn't decode ${job.file}`);
    }
  }
  retryingNow = false;
}

/** Whether music can be heard: sound on and the Music slider above 0. Silent, no track streams (HOR-706). */
const musicHeard = () => !settings.muted && settings.music > 0;

/**
 * The music's playback rate, its pitch with it (the Cow tier's wobble, HOR-551, cowTier.ts): 1 is the track as it is.
 * Kept for the next track too, until it's set back.
 */
let musicRateNow = 1;
export function setMusicRate(rate: number) {
  musicRateNow = rate;
  if (track) applyRate(track.element);
}
function applyRate(element: HTMLAudioElement) {
  element.preservesPitch = musicRateNow === 1;
  element.playbackRate = musicRateNow;
}

function switchTrack() {
  // Silent, the track playing goes, as one would that's faded out; the wanted one starts once music is heard again.
  const wanted = musicHeard() ? heardTrack() : null;
  if (!ctx || !musicBus || (track?.name ?? null) === wanted) return;
  const def = wanted ? manifest?.music[wanted] : undefined;
  // Areas whose songs are one file (the act's wilderness and its own song, the Catacombs' and the monastery's) keep it
  // playing on (HOR-4949).
  if (track && wanted && def && track.file === def.file) {
    track.name = wanted;
    return;
  }
  if (track) fadeOut(track);
  track = null;
  if (!wanted || !def) return;

  // Streamed through an <audio> element: decoding a whole 8-minute track up front would take hundreds of MB.
  const element = new Audio(d2Url(def.file));
  element.loop = true;
  if (musicRateNow !== 1) applyRate(element);
  const gain = new GainNode(ctx, { gain: 0 });
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(def.volume, ctx.currentTime + CROSSFADE);
  try {
    new MediaElementAudioSourceNode(ctx, { mediaElement: element }).connect(gain).connect(musicBus);
  } catch (error) {
    // The browser wouldn't route it (Chrome threw that the new element was "already connected" after hours of play):
    // the music stays silent, and the menu or act that asked for it comes up all the same (HOR-873). The next change
    // of track tries again.
    console.warn(`Couldn't play ${def.file}: ${error}`);
    gain.disconnect();
    return;
  }
  // A track that won't load or play says so in the diagnostics' log; one stopped by the next change of track doesn't.
  element.onerror = () => {
    if (track?.element === element) console.warn(`Couldn't play ${def.file}: media error ${element.error?.code ?? '?'}`);
  };
  element.play().catch((error) => {
    if (track?.element === element && !(error instanceof DOMException && error.name === 'AbortError')) console.warn(`Couldn't play ${def.file}: ${describe(error)}`);
  });
  track = { name: wanted, file: def.file, element, gain };
}

/**
 * The sound's state, for COPY DIAGNOSTICS and the REPORT form (HOR-4252): whether the context runs, the sliders and
 * mute, the music, the voices and the files decoded. Reports of silence came with no word on any of it, and nothing
 * told a saved mute from a stopped context.
 */
export function audioReport(): string {
  const percent = (position: number) => `${Math.round(position * 100)}%`;
  const mix = `sound ${percent(settings.sfx)}, music ${percent(settings.music)}, mute ${settings.muted ? 'on' : 'off'}`;
  if (!manifest) return `no audio.json; ${mix}`;
  if (!ctx) return `${startError ? `couldn't start (${startError})` : 'not started (no key or click yet)'}; ${mix}`;
  const music = track ? `${track.name} ${musicState(track.element)}` : wantedTrack ? `${wantedTrack} not playing` : 'none';
  return `${ctx.state} at ${ctx.sampleRate} Hz; ${mix}; music ${music}; ${sounding.size} of ${MAX_VOICES} voices, ${heldLoops.size} loops; ${buffers.size} of ${fetched.size} files decoded`;
}

function musicState(element: HTMLAudioElement) {
  if (element.error) return `error ${element.error.code}`;
  return element.paused ? 'paused' : 'playing';
}

function switchAmbience() {
  if (!ctx || !sfxBus || ((ambience?.id ?? null) === wantedAmbience && (!ambience || ambience.night === night))) return;
  // Areas sharing a loop (the River of Flame and the Chaos Sanctuary), or a day and night that do, keep it going and
  // only change their events.
  if (ambience && wantedAmbience && loopFile(ambience.id, ambience.night) && loopFile(ambience.id, ambience.night) === loopFile(wantedAmbience, night)) {
    if (ambience.id !== wantedAmbience) unloadSounds(ambienceKeys(ambience.id), ambienceFiles(wantedAmbience));
    ambience.id = wantedAmbience;
    ambience.night = night;
    return;
  }
  const old = ambience;
  ambience = null;
  if (old) {
    const now = ctx.currentTime;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.linearRampToValueAtTime(0, now + CROSSFADE);
    old.loop?.stop(now + CROSSFADE);
    setTimeout(() => {
      old.gain.disconnect();
      // Its files go, unless the environment wanted now shares them (the Catacombs' screams are the River of Flame's),
      // or it's the same one turned to its day or night.
      if (wantedAmbience !== old.id) unloadSounds(ambienceKeys(old.id), ambienceFiles(wantedAmbience));
    }, CROSSFADE * 1000 + 100);
  }
  if (!wantedAmbience) return;
  const gain = new GainNode(ctx, { gain: 0 });
  gain.gain.setValueAtTime(0, ctx.currentTime);
  gain.gain.linearRampToValueAtTime(1, ctx.currentTime + CROSSFADE);
  gain.connect(sfxBus);
  const delay = manifest?.ambience?.environs[wantedAmbience]?.delay ?? 0;
  ambience = { id: wantedAmbience, night, gain, loop: null, nextEvent: ctx.currentTime + cosmeticRandom() * delay };
  tickAmbience();
}

/** Starts the ambience's loop once its file is in, and plays its events when they're due. */
function tickAmbience() {
  if (!ctx || !ambience || ctx.state !== 'running') return;
  const env = manifest?.ambience?.environs[ambience.id];
  if (!env) return;
  const now = ctx.currentTime;
  const loopKey = ambienceLoop(env, ambience.night);
  const loop = loopKey ? manifest?.sounds[loopKey] : undefined;
  const loopBuffer = loop && buffers.get(loop.variants[0].file);
  if (loop && loopBuffer && !ambience.loop) {
    const variant = loop.variants[0];
    const source = new AudioBufferSourceNode(ctx, { buffer: loopBuffer, loop: true });
    // A loop spanning the whole file loops the whole buffer, to the sample, where it decoded to its exact length (a
    // sample's rounding aside); else it loops between its points, which skips any padding a browser left at the end.
    if (variant.loop && (variant.loop[0] > 0 || variant.loop[1] < loopBuffer.duration - 0.001)) {
      [source.loopStart, source.loopEnd] = variant.loop;
    }
    source.connect(new GainNode(ctx, { gain: variant.volume ?? loop.volume })).connect(ambience.gain);
    source.start();
    ambience.loop = source;
  }
  const eventsKey = ambienceEvents(env, ambience.night);
  const events = eventsKey ? manifest?.sounds[eventsKey] : undefined;
  if (!events || now < ambience.nextEvent) return;
  // D2 waits a random time within its Event Delay before the next one; at least a second, so two never pile up.
  ambience.nextEvent = now + Math.max(1, cosmeticRandom() * env.delay);
  const variant = events.variants[Math.floor(cosmeticRandom() * events.variants.length)];
  const buffer = buffers.get(variant.file);
  if (!buffer || settings.muted) return;
  const source = new AudioBufferSourceNode(ctx, { buffer });
  const distance = EVENT_FARTHEST + cosmeticRandom() * (1 - EVENT_FARTHEST);
  const gain = new GainNode(ctx, { gain: (variant.volume ?? events.volume) * distance });
  const pan = new StereoPannerNode(ctx, { pan: (cosmeticRandom() * 2 - 1) * EVENT_PAN });
  source.connect(gain).connect(pan).connect(ambience.gain);
  source.onended = () => pan.disconnect();
  source.start();
}

/** An environment's sound keys: its loop and its events, by day and by night. */
function ambienceKeys(id: string | null) {
  const env = id ? manifest?.ambience?.environs[id] : undefined;
  return env ? [env.loop, env.events, env.night, env.nightEvents].filter((key) => key !== undefined) : [];
}

/** An environment's loop and events by day or by night: its night's where it has its own (HOR-4949). */
const ambienceLoop = (env: Environ, atNight: boolean) => (atNight && env.night) || env.loop;
const ambienceEvents = (env: Environ, atNight: boolean) => (atNight && env.nightEvents) || env.events;

function loopFile(id: string, atNight: boolean) {
  const env = manifest?.ambience?.environs[id];
  const loop = env && ambienceLoop(env, atNight);
  return loop && manifest?.sounds[loop]?.variants[0]?.file;
}

function ambienceFiles(id: string | null) {
  return new Set(ambienceKeys(id).flatMap((key) => manifest?.sounds[key]?.variants.map((v) => v.file) ?? []));
}

function fadeOut({ element, gain }: Track) {
  const now = ctx!.currentTime;
  gain.gain.cancelScheduledValues(now);
  gain.gain.setValueAtTime(gain.gain.value, now);
  gain.gain.linearRampToValueAtTime(0, now + CROSSFADE);
  setTimeout(() => {
    element.pause();
    element.removeAttribute('src');
    element.load();
    gain.disconnect();
  }, CROSSFADE * 1000 + 100);
}

function applySettings() {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Private mode or storage off: settings last until reload.
  }
  if (!ctx || !master || !sfxFader || !musicBus) return;
  const now = ctx.currentTime;
  master.gain.setTargetAtTime(settings.muted ? 0 : MASTER_LEVEL, now, 0.02);
  sfxFader.gain.setTargetAtTime(sliderGain(settings.sfx), now, 0.02);
  musicBus.gain.setTargetAtTime(sliderGain(settings.music), now, 0.02);
  // Muted or turned all the way down, the music stops streaming; heard again, the wanted track starts (HOR-706).
  switchTrack();
}

/**
 * The saved settings, from v2; else v1's, its gains taken to the positions that give the same gain squared, so no
 * slider plays louder than before (and the master's -2 dB under it makes every one a little quieter). Both up for a first visit.
 */
export function loadSettings(): Settings {
  try {
    const saved = localStorage.getItem(SETTINGS_KEY);
    if (saved !== null) {
      const v2 = JSON.parse(saved);
      return { sfx: level(v2.sfx), music: level(v2.music), muted: v2.muted === true, otherMusic: v2.otherMusic === true };
    }
    const v1 = JSON.parse(localStorage.getItem(OLD_SETTINGS_KEY) ?? '{}');
    return { sfx: Math.sqrt(level(v1.sfx)), music: Math.sqrt(level(v1.music)), muted: v1.muted === true, otherMusic: false };
  } catch {
    return { sfx: 1, music: 1, muted: false, otherMusic: false };
  }
}

function level(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 1;
}
