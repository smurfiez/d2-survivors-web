/**
 * The game's loudness, measured (HOR-470): a quiet Act I minute and a busy Act IV one, captured on the virtual clock
 * (capture.ts, one screenshot a second: only the sound log matters), then mixed offline (mix.ts) as the music alone, the
 * sound alone and both, and measured with ffmpeg's ebur128 (integrated LUFS, true peak).
 *
 * Two mixes of each:
 * - `game`: as audio.ts plays them at its default sliders (both up, which is also their loudest): the sound bus through
 *   its compressor, the master at MASTER_LEVEL, then a limiter at -3 dBFS (ffmpeg's alimiter, standing in for the
 *   master's 20:1 hard-knee DynamicsCompressorNode).
 * - `d2`: D2's own balance, the same sounds and music at their sounds.txt volumes with no compressor (D2 has none),
 *   18 dB down so a busy fight's peaks stay under full scale and no limiter touches them. Only the music against the
 *   sound means anything here.
 *
 * Each sound is placed as the game places it since HOR-4947 (panned and faded by its distance, out of reach never
 * started, full voices kept by rank: mix.ts admit); `--flat` replays the log as the game played before it, every sound
 * centred at full volume. `voices` counts, for both, the sounds asked for, played, kept out and the voices in use.
 *
 * Usage (start `npx vite --port 6691` in this checkout first, with public/d2 in place):
 *   node tools/video/levels.ts capture --out <dir> [--only act1,act4,hell] [--seconds 60] [--size 1280x720] [--url http://localhost:6691/] [--port 20600]
 *   node tools/video/levels.ts measure --out <dir> [--only act1,act4,hell] [--master 0.794] [--flat]
 *   node tools/video/levels.ts voices --out <dir> [--only act1,act4,hell]
 * --out defaults to d2s-levels in the system's temp folder; keep it outside the repo.
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './browser.ts';
import { captureBeat, FPS, type Beat } from './capture.ts';
import { countVoices, mixSoundtrack } from './mix.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const out = opt('out', join(tmpdir(), 'd2s-levels'));
const base = opt('url', 'http://localhost:6691/');
const port = Number(opt('port', '20600'));

/** audio.ts's MASTER_LEVEL (-2 dB; HOR-415's was 0.5, -6 dB) and its limiter's threshold. */
const MASTER = Number(opt('master', String(10 ** (-2 / 20))));
const LIMIT_DB = -3;
/** The `d2` mixes' level: low enough that the sounds of a busy Act IV minute, uncompressed, never reach full scale. */
const REFERENCE = 0.125;
/** Seconds of each scene (a minute; fewer for a quick look). */
const MINUTE = Number(opt('seconds', '60')) * FPS;

const playing = (kit: any) => kit.game.state === 'playing' && !!kit.game.world && kit.monstersIn();

const BEATS: Beat[] = [
  {
    // A quiet Act I minute: a Normal Sorceress two minutes into Act I (the Stony Field) with her starting skill, the director's
    // own few monsters coming at her as they would, kiting. God mode, and no level-up screen to stop the clock.
    name: 'act1',
    query: 'class=sorceress&god&t=120&first=fireBolt',
    seed: 81,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      const skills = Object.fromEntries(kit.game.build.skills.map((s: any) => [s.id, Math.max(3, s.level)]));
      await kit.grant({ level: 7, skills, xp: 0.3 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
    },
    lead: 60,
    step: (kit: any) => kit.kite({ keep: 90, margin: 70 }),
    frames: MINUTE,
  },
  {
    // A busy Act IV minute: a Nightmare Sorceress in the River of Flame with v6.ts's full storm (Meteor, Fire Wall,
    // Fire Ball, Hydra, Inferno, Chain Lightning, Frozen Orb, Nova), a pack of the act's monsters coming in every second.
    name: 'act4',
    query: 'class=sorceress&difficulty=nightmare&god&t=1275&slots=8&first=meteor',
    seed: 82,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({
        level: 66,
        skills: { meteor: 1, fireWall: 1, fireBall: 1, hydra: 6, inferno: 6, chainLightning: 1, frozenOrb: 1, nova: 4 },
        passives: { fireMastery: 4, warmth: 3, lightningMastery: 3, coldMastery: 3, fcr: 4, frw: 3, energyShield: 3, telekinesis: 2 },
        xp: 0.2,
        might: 6,
      });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      let kinds: string[] = kit.meleeKinds();
      if (!kinds.length) kinds = kit.fieldKinds();
      (window as any).__kinds = kinds;
      kit.hush({ clear: true });
      kit.player().pickupRadius = 300;
    },
    lead: 60,
    step: (kit: any, f: number) => {
      const w = window as any;
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -60) kit.surround({ count: 30, kinds: w.__kinds, rings: 2, life: 0.6 });
      const sides = [0.3, -1.1, 1.2, -0.4, 2.0, -1.9, 0.8];
      if (f >= -40 && f % 60 === 0) {
        const n = Math.floor(f / 60) + 8;
        kit.pack({ count: 12, angle: heading + sides[n % sides.length], spread: 1.3, kinds: [w.__kinds[n % w.__kinds.length]], life: 0.6 });
      }
      kit.kite({ keep: 90, margin: 70, turn: f % 900 === 0 ? (f % 1800 ? 1 : -1) : undefined });
    },
    frames: MINUTE,
  },
  {
    // A dense Hell fight (HOR-4947): the Act IV storm in Hell, 40 round her at the start and a pack of 20 every second.
    name: 'hell',
    query: 'class=sorceress&difficulty=hell&god&t=1275&slots=8&first=meteor',
    seed: 83,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({
        level: 85,
        skills: { meteor: 1, fireWall: 1, fireBall: 1, hydra: 6, inferno: 6, chainLightning: 1, frozenOrb: 1, nova: 4 },
        passives: { fireMastery: 4, warmth: 3, lightningMastery: 3, coldMastery: 3, fcr: 4, frw: 3, energyShield: 3, telekinesis: 2 },
        xp: 0.2,
        might: 6,
      });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      let kinds: string[] = kit.meleeKinds();
      if (!kinds.length) kinds = kit.fieldKinds();
      (window as any).__kinds = kinds;
      kit.hush({ clear: true });
      kit.player().pickupRadius = 300;
    },
    lead: 60,
    step: (kit: any, f: number) => {
      const w = window as any;
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -60) kit.surround({ count: 40, kinds: w.__kinds, rings: 2, life: 0.6 });
      const sides = [0.3, -1.1, 1.2, -0.4, 2.0, -1.9, 0.8];
      if (f >= -40 && f % 60 === 0) {
        const n = Math.floor(f / 60) + 8;
        kit.pack({ count: 20, angle: heading + sides[n % sides.length], spread: 1.3, kinds: [w.__kinds[n % w.__kinds.length]], life: 0.6 });
      }
      kit.kite({ keep: 90, margin: 70, turn: f % 900 === 0 ? (f % 1800 ? 1 : -1) : undefined });
    },
    frames: MINUTE,
  },
];

/** Integrated loudness and true peak of a WAV, through `filter` first if given. */
function measure(file: string, filter = '') {
  const af = `${filter ? `${filter},` : ''}ebur128=peak=true`;
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', af, '-f', 'null', '-'], { encoding: 'utf8' });
  const summary = stderr.slice(stderr.lastIndexOf('Summary'));
  const lufs = Number(/I:\s+(-?[\d.]+|-inf) LUFS/.exec(summary)?.[1] ?? NaN);
  const peak = Number(/True peak:\s+Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(summary)?.[1] ?? NaN);
  return { lufs, peak };
}

const command = args[0];
const only = opt('only', '').split(',').filter(Boolean);
if (command === 'capture') {
  const [width, height] = opt('size', '1280x720').split('x').map(Number);
  const browser = await launch({ port, width, height, scale: 1, gpu: false, name: 'levels' });
  try {
    for (const beat of BEATS) {
      if (only.length && !only.includes(beat.name)) continue;
      const started = Date.now();
      await captureBeat(browser, beat, base, out, { every: FPS, quality: 50 });
      console.error(`[${beat.name}] captured in ${Math.round((Date.now() - started) / 1000)} s`);
    }
  } finally {
    await browser.close();
  }
} else if (command === 'measure') {
  const flat = args.includes('--flat');
  const rows: string[] = ['| Scene | Mix | Stem | LUFS | True peak (dBTP) |', '|---|---|---|---:|---:|'];
  for (const beat of BEATS) {
    if (only.length && !only.includes(beat.name)) continue;
    const log = JSON.parse(readFileSync(join(out, `${beat.name}.json`), 'utf8'));
    // The stems: the music alone, the sound alone (its ambience included: it plays on the sound bus), both.
    const stems = {
      music: log.sounds.filter((s: any) => s.kind === 'music'),
      sound: log.sounds.filter((s: any) => s.kind !== 'music'),
      both: log.sounds,
    };
    for (const [stem, sounds] of Object.entries(stems)) writeFileSync(join(out, `${beat.name}-${stem}.json`), JSON.stringify({ ...log, sounds }));
    for (const mix of ['game', 'd2'] as const) {
      for (const stem of Object.keys(stems)) {
        const name = `${beat.name}-${stem}`;
        const file = `${name}-${mix}${flat ? '-flat' : ''}.wav`;
        await mixSoundtrack(out, [{ beat: name, from: 0, to: log.frames * (FPS / log.fps), volume: mix === 'game' ? MASTER : REFERENCE }], { fadeIn: 0.05, fadeOut: 0.05, compressor: mix === 'game', placed: !flat, file });
        const limiter = mix === 'game' ? `alimiter=limit=${10 ** (LIMIT_DB / 20)}:attack=1:release=100:level=0` : '';
        const { lufs, peak } = measure(join(out, file), limiter);
        rows.push(`| ${beat.name} | ${mix} | ${stem} | ${lufs.toFixed(1)} | ${peak.toFixed(1)} |`);
        console.error(rows.at(-1));
      }
    }
  }
  console.log(rows.join('\n'));
} else if (command === 'voices') {
  const rows = ['| Scene | Placed | Asked | Played | Out of reach | Kept by its rule | Voices full (the hero\'s) | Taken | Voices in use (mean, peak) |', '|---|---|---:|---:|---:|---:|---:|---:|---:|'];
  for (const beat of BEATS) {
    if (only.length && !only.includes(beat.name)) continue;
    const log = JSON.parse(readFileSync(join(out, `${beat.name}.json`), 'utf8'));
    for (const placed of [false, true]) {
      const c = countVoices(log.sounds, placed);
      rows.push(`| ${beat.name} | ${placed ? 'yes' : 'no'} | ${c.asked} | ${c.played} | ${c.outOfReach} | ${c.ruled} | ${c.full} (${c.heroFull}) | ${c.taken} | ${c.mean.toFixed(1)}, ${c.peak} |`);
    }
  }
  console.log(rows.join('\n'));
} else {
  console.error('usage: node tools/video/levels.ts capture|measure|voices [options]');
  process.exit(1);
}
