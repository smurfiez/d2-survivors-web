// D2's audio as AAC in M4A (MP4) files: Safari on macOS, Chrome, Edge and Firefox all play and decode it, at a
// fraction of the PCM WAV size. macOS's own afconvert encodes it; elsewhere ffmpeg does. With neither, everything stays
// PCM WAV, which the game plays the same way, only bigger. D2_AUDIO=afconvert, ffmpeg or wav picks one.
//
// Measured in Chrome and WebKit: decodeAudioData drops the encoder's priming, so a decoded M4A starts on the same
// sample as the WAV, sustain-loop points stay where they were, and the ambience loops' seams are as clean as the WAV's.
// Decoding takes about as long as a WAV's, and only happens on load. afconvert's files also decode to the WAV's exact
// length; WebKit leaves up to 2048 samples of ffmpeg's end padding on, which the ambience loops skip (their manifest
// loop ends on the last real sample) and one-shots don't mind.
import { execFile, spawnSync, type ChildProcess } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import type { MessagePort } from 'node:worker_threads';
import { ENCODER, give, takeAsync, tryTake, waitingFor } from './budget.ts';
import { encodeWav, type Pcm } from './wav.ts';

/**
 * D2's audio is 22 kHz, so it carries nothing above 11 kHz: bits spent per sample, 72 kbps of stereo music there is
 * 144 kbps at 44.1 kHz, which is transparent. The nine tracks come to about 28 MB.
 */
const MUSIC_BITRATE = 72_000;
/** Sound effects get more per channel than music: short hits are where AAC would smear a transient. */
const SOUND_BITRATE_PER_CHANNEL = 64_000;

interface Encoder {
  name: string;
  ext: string;
  run(input: string, output: string, bitrate: number): [command: string, args: string[]];
  probe: [command: string, args: string[], output: RegExp];
}

const ENCODERS: Encoder[] = [
  // ABR AAC-LC in an "optimized" M4A: its index comes first, so an <audio> element starts a track as it downloads,
  // and it records the encoder's priming and padding for players to drop.
  {
    name: 'afconvert',
    ext: 'm4a',
    run: (input, output, bitrate) => ['afconvert', ['-f', 'm4af', '-d', 'aac', '-b', String(bitrate), '-s', '1', input, output]],
    probe: ['afconvert', ['-hf'], /'m4af'[^\n]*\n[^\n]*'aac '/],
  },
  {
    name: 'ffmpeg',
    ext: 'm4a',
    run: (input, output, bitrate) => [
      'ffmpeg',
      ['-v', 'error', '-y', '-i', input, '-c:a', 'aac', '-b:a', String(bitrate), '-movflags', '+faststart', output],
    ],
    probe: ['ffmpeg', ['-v', 'error', '-h', 'encoder=aac'], /Encoder aac/],
  },
];

let found: Encoder | null | undefined;

/** The encoder this machine has, or null when audio is written as WAV. */
export function audioEncoder() {
  if (found === undefined) {
    const wanted = process.env.D2_AUDIO;
    found = wanted === 'wav' ? null : (ENCODERS.find((e) => (!wanted || e.name === wanted) && installed(e)) ?? null);
    if (!found && wanted !== 'wav') {
      console.warn(`No AAC encoder (${wanted ?? 'afconvert or ffmpeg'}): audio is written as PCM WAV, about eight times larger.`);
    }
  }
  return found;
}

/**
 * Writes `pcm` as `base` plus the encoder's extension (.wav without one) and returns that extension. Loudness, sample
 * rate and channels are kept as they are. The encoder runs in the background, several files at once: the file is on
 * disk once audioWritten() resolves.
 */
export function writeAudio(pcm: Pcm, base: string, kind: 'music' | 'sound'): string {
  const wav = encodeWav(pcm);
  const encoder = audioEncoder();
  if (!encoder) {
    writeFileSync(`${base}.wav`, wav);
    return 'wav';
  }
  const input = `${base}.source.wav`;
  writeFileSync(input, wav);
  const bitrate = kind === 'music' ? MUSIC_BITRATE : SOUND_BITRATE_PER_CHANNEL * pcm.channels;
  const [command, args] = encoder.run(input, `${base}.${encoder.ext}`, bitrate);
  const job = { command, args, size: wav.length, input };
  encodes.push((server ? sent(job) : encode(job)).then((error) => (error ? new Error(`${encoder.name} failed on ${base}: ${error}`) : null)));
  return encoder.ext;
}

/**
 * Waits for every file writeAudio() has started. A sound the encoder fails on is left out with a warning, as one
 * missing sound shouldn't cost a player their whole extraction.
 */
export async function audioWritten() {
  const waiting = encodes;
  encodes = [];
  for (const error of await waitingFor(Promise.all(waiting))) if (error) console.warn(error.message);
}

/**
 * Runs the encodes other threads send through `port` (useEncoderThread()) alongside this one's. This thread's event
 * loop stays free (lanes.ts), so each encode starts as soon as there's room, however busy the thread that wrote it.
 */
export function serveEncodes(port: MessagePort) {
  port.on('message', (job: Job & { id: number }) => void encode(job).then((error) => port.postMessage({ id: job.id, error })));
}

/** Sends this thread's encodes to the thread that serves `port` (serveEncodes()). */
export function useEncoderThread(port: MessagePort) {
  server = port;
  port.on('message', ({ id, error }: { id: number; error: string | null }) => {
    replies.get(id)?.(error);
    replies.delete(id);
  });
}

/** Stops every encode on this thread, cancelling the extraction: the running encoders are killed, the waiting dropped. */
export function stopEncodes() {
  waitingToRun.length = 0;
  for (const child of children) child.kill('SIGKILL');
}

/** One file to encode: the command and its arguments, its input's size, and the input, removed once encoded. */
interface Job {
  command: string;
  args: string[];
  size: number;
  input: string;
}

/**
 * Encoders running at once: each takes a core, so half of them, leaving the rest to the extraction going on meanwhile
 * and the player's other apps. Keeping to a budget (budget.ts), each takes a token as well.
 */
const PARALLEL = Math.max(1, Math.floor(availableParallelism() / 2));
/** The encodes writeAudio() started, each settling with null or its error (never rejecting, so none goes unhandled). */
let encodes: Promise<Error | null>[] = [];
let running = 0;
const waitingToRun: (Job & { done: (error: string | null) => void })[] = [];
const children = new Set<ChildProcess>();
/** Tokens pump() has asked the budget for and not yet had, each to start an encode with. */
let asked = 0;
/** The thread this one's encodes go to (useEncoderThread()), and who hears back from it. */
let server: MessagePort | null = null;
const replies = new Map<number, (error: string | null) => void>();
let sentCount = 0;

/** Encodes `job` here once there's room (pump()); settles with null, or what went wrong. */
function encode(job: Job) {
  return new Promise<string | null>((done) => {
    waitingToRun.push({ ...job, done });
    pump();
  }).finally(() => rmSync(job.input, { force: true }));
}

function sent(job: Job) {
  const id = sentCount++;
  server!.postMessage({ ...job, id });
  return new Promise<string | null>((resolve) => replies.set(id, resolve));
}

/**
 * Starts encodes while fewer than PARALLEL run, each with a token from the budget, or once one comes: encoders rank
 * last (budget.ts), so they run on what the steps and PNG workers leave, and nothing waits on them till the end.
 */
function pump() {
  while (waitingToRun.length > asked && running + asked < PARALLEL) {
    if (tryTake(ENCODER)) {
      start();
      continue;
    }
    asked++;
    void takeAsync(ENCODER).then(() => {
      asked--;
      if (waitingToRun.length && running < PARALLEL) start();
      else give();
      pump();
    });
  }
}

/** Starts the longest file waiting, so the music (written last) isn't left to finish on its own at the end. */
function start() {
  let longest = 0;
  for (let i = 1; i < waitingToRun.length; i++) if (waitingToRun[i].size > waitingToRun[longest].size) longest = i;
  const { command, args, done } = waitingToRun.splice(longest, 1)[0];
  running++;
  const child = execFile(command, args, (error, _stdout, stderr) => {
    running--;
    children.delete(child);
    give();
    pump();
    done(error ? stderr || error.message : null);
  });
  children.add(child);
}

/** Whether this encoder is installed and can write AAC (not every ffmpeg build has its aac encoder). */
function installed({ probe: [command, args, output] }: Encoder) {
  const run = spawnSync(command, args, { encoding: 'utf8' });
  return !run.error && output.test(`${run.stdout}${run.stderr}`);
}
