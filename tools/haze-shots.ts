/**
 * HOR-7351's proof: a dense late Terror fight and single casts, shot from the dev build in one muted headless Chrome,
 * with a count of what the skills leave drawn over the scene each shot. The shots show Blizzard's art: they go to `--out`,
 * outside the repo, never into it (tests/noGameFiles.test.ts).
 *
 * Usage (a dev server of this checkout with public/d2 in place; it starts one on --url's port if nothing answers):
 *   node tools/haze-shots.ts --label before --out <dir> [--only terror,river,single,shroud] [--gear <file>] [--probe]
 *     [--url http://localhost:5417/play/]
 *
 * Scenes:
 *   terror  HOR-9324's Sorceress (her build, a "+3 to Static Field" line on her orb as HOR-9334's) at Terror 1011 in
 *           Act V, a horde about her; shot at 2, 5 and 8 seconds.
 *   single  The same hero at Terror 1, a few monsters: one Static Field, one Nova, one Meteor, each shot mid-cast.
 *   shroud  HOR-9332's Assassin: Cloak of Shadows with Shroud at Terror 465 in Act II, a horde about her.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { ensureVite } from './harness/vite.ts';
import { launch, sleep } from './video/browser.ts';
import { pageKit } from './video/pagekit.ts';
import { virtualTime } from './video/vtime.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = decodeURIComponent(new URL('..', import.meta.url).pathname);
const url = opt('url', 'http://localhost:5417/play/');
const port = Number(opt('port', '24717'));
const label = opt('label', 'shot');
const out = opt('out', '');
const only = opt('only', '').split(',').filter(Boolean);
/** --gear <file>: the Sorceress's dressed gear, written by the first run that dresses her and worn by every run after. */
const gearFile = opt('gear', '');
/** --probe: each shot drawn again with one kind of thing hidden, to weigh what makes its white. */
const probe = args.includes('--probe');
const PROBES = ['shown', 'noAdditive', 'noZones', 'noGlow', 'only:lightning'];
if (!out) throw new Error('--out <dir> outside the repo');
const FPS = 60;
const WIDTH = 1280;
const HEIGHT = 960;

/** HOR-9324's build: her skills, passives and evolutions at their levels. */
const BUILD = {
  level: 99,
  skills: { nova: 8, frozenArmor: 8, inferno: 8, lightning: 8, fireBolt: 8, chainLightning: 1, meteor: 1, fireBall: 1, blizzard: 1, glacialSpike: 1 },
  passives: { lightningMastery: 5, warmth: 5, fireMastery: 5, energyShield: 5, enchant: 5, vitality: 5, replenish: 5, coldMastery: 5, fcr: 5, frw: 5 },
};

interface Scene {
  name: string;
  query: string;
  seed: number;
  setup: (kit: any, build: typeof BUILD, worn?: Record<string, unknown> | null) => unknown;
  step: (kit: any, f: number) => void;
  lead: number;
  frames: number;
  shots: number[];
}

const SCENES: Scene[] = [
  {
    name: 'terror',
    query: 'class=sorceress&difficulty=hell&god&terror=1011&act=5&slots=10&first=nova',
    seed: 9324,
    setup: async (kit: any, build: typeof BUILD, worn?: Record<string, unknown> | null) => {
      kit.takeInput();
      await kit.grant({ level: build.level, skills: build.skills, passives: build.passives, xp: 0.5 });
      // The gear an earlier run dressed her in (--gear), so a before and an after wear the same; else dressed anew.
      if (worn) {
        const gear = kit.game.equippedOf('sorceress');
        for (const slot of Object.keys(gear)) delete gear[slot];
        Object.assign(gear, structuredClone(worn));
        kit.game.refreshGear();
      } else await kit.dress({ seed: 9324, minute: 30, worn: ['weapon', 'shield', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      (window as any).__worn = JSON.stringify(kit.game.equippedOf('sorceress'));
      // HOR-9334: Static Field on a crafted Sorceress orb, her class's line she hasn't learned (HOR-9296 casts it on its recharge).
      // A copy in the orb's place: refreshGear puts on only what changed (the same item is skipped).
      const gear = kit.game.equippedOf('sorceress');
      gear.weapon = { ...gear.weapon, mods: [...gear.weapon.mods, { stat: 'skill:staticField', value: 3 }] };
      kit.game.refreshGear();
      kit.player().castSpeed *= 0.5;
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      (window as any).__lineOn = JSON.stringify(kit.player().skillLevels ?? {});
      if (!kit.player().skillLevels?.staticField) throw new Error('the orb\'s +Static Field line never went on');
    },
    lead: 120,
    step: (kit: any, f: number) => {
      const kinds = kit.kinds;
      if (f === -120) kit.surround({ count: 160, kinds, rings: 4, life: 1 });
      if (f >= -90 && f % 30 === 0) kit.surround({ count: 30, kinds: [kinds[(f / 30 + 99) % kinds.length]], rings: 1, life: 1 });
      kit.steer(0, 0);
    },
    frames: 481,
    shots: [120, 300, 480],
  },
  {
    // HOR-9334: the same hero and orb at Terror 225 in Act IV, about a hundred monsters about her.
    name: 'river',
    query: 'class=sorceress&difficulty=hell&god&terror=225&act=4&slots=10&first=nova',
    seed: 9334,
    setup: null as any,
    lead: 120,
    step: (kit: any, f: number) => {
      if (f === -120) kit.surround({ count: 70, kinds: kit.kinds, rings: 3, life: 1 });
      if (f >= -90 && f % 60 === 0 && kit.world().enemies.filter((e: any) => !e.dead).length < 110) kit.surround({ count: 12, kinds: kit.kinds, rings: 1, life: 1 });
      kit.steer(0, 0);
    },
    frames: 481,
    shots: [120, 300, 480],
  },
  {
    // HOR-9334's fight as the players' screenshots show it: about 120 monsters over the whole screen, not crowded on her.
    name: 'spread',
    query: 'class=sorceress&difficulty=hell&god&terror=225&act=4&slots=10&first=nova',
    seed: 9335,
    setup: null as any,
    lead: 120,
    step: (kit: any, f: number) => {
      const w = kit.world();
      const scatter = () => {
        const before = new Set(w.enemies);
        kit.surround({ count: 20, kinds: kit.kinds, rings: 1, life: 1 });
        for (const e of w.enemies) {
          if (before.has(e)) continue;
          e.x = w.player.x + (Math.random() * 2 - 1) * 620;
          e.y = w.player.y + (Math.random() * 2 - 1) * 400;
        }
      };
      if (f >= -120 && f % 20 === 0 && w.enemies.filter((e: any) => !e.dead).length < 120) scatter();
      kit.steer(0, 0);
    },
    frames: 301,
    shots: [60, 180, 300],
  },
  {
    name: 'single',
    query: 'class=sorceress&difficulty=hell&god&terror=1&act=5&slots=10&first=nova',
    seed: 7351,
    setup: async (kit: any, build: typeof BUILD) => {
      kit.takeInput();
      await kit.grant({ level: build.level, skills: { staticField: 6, nova: 8, meteor: 1 }, passives: {}, xp: 0.5 });
      // Bare: no gear line casts beside the three (the terror scene dressed her, and the save keeps it).
      const worn = kit.game.equippedOf('sorceress');
      for (const slot of Object.keys(worn)) delete worn[slot];
      kit.game.refreshGear();
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      // Nothing casts on its own: each skill is cast once, on its frame (step).
      for (const s of kit.world().held) s.rested = true;
    },
    lead: 60,
    step: (kit: any, f: number) => {
      if (f === -60) kit.surround({ count: 14, kinds: kit.kinds, rings: 1, life: 1 });
      // Every held skill rests (it casts nothing) but the one cast on this frame, which casts once.
      // Held four frames: the run ticks 30 times a second, so one 60 fps frame may hold no tick.
      const order: Record<number, string> = { 0: 'staticField', 60: 'nova', 120: 'meteor' };
      const wake = f >= 0 && f % 60 < 4 ? order[f - (f % 60)] : undefined;
      for (const s of kit.world().held) {
        s.rested = s.id !== wake;
        if (s.id === wake && f % 60 === 0) s.cooldown = 0;
      }
      kit.steer(0, 0);
    },
    frames: 181,
    // Static Field and Nova a few frames into their cast; Meteor as it lands (0.6 s on).
    shots: [6, 70, 166],
  },
  {
    // HOR-9332: an Assassin's Cloak of Shadows with Shroud (수의) at Terror 465, Act II.
    name: 'shroud',
    query: 'class=assassin&difficulty=hell&god&terror=465&act=2&slots=10&first=cloakOfShadows',
    seed: 9332,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 99, skills: { cloakOfShadows: 8, dragonTalon: 8, fistsOfFire: 8, dragonClaw: 1, bladesOfIce: 1, clawsOfThunder: 1, royalStrike: 1, mindBlast: 1 }, passives: { fade: 5, clawMastery: 5, weaponBlock: 5, fcr: 5 }, xp: 0.5 });
      await kit.dress({ seed: 9332, minute: 30, classWeapon: true, worn: ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      (kit.player().skillMods ??= {}).cloakOfShadows = 'shroud';
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      (window as any).__lineOn = JSON.stringify(kit.player().skillMods ?? {});
    },
    lead: 120,
    step: (kit: any, f: number) => {
      const kinds = kit.kinds;
      if (f === -120) kit.surround({ count: 90, kinds, rings: 3, life: 1 });
      if (f >= -90 && f % 40 === 0) kit.surround({ count: 20, kinds: [kinds[(f / 40 + 99) % kinds.length]], rings: 1, life: 1 });
      kit.steer(0, 0);
    },
    frames: 361,
    shots: [60, 200, 360],
  },
];

// The river scene dresses her as the terror one does.
SCENES[1].setup = SCENES[0].setup;
SCENES[2].setup = SCENES[0].setup;

/** In the page: each flash and zone remembers the line that made it, for the census. */
const tagCallers = () => {
  const world = (window as any).game.world;
  const caller = () => world.source ?? '?';
  for (const list of [world.flashes, world.zones, world.missiles]) {
    const push = list.push.bind(list);
    list.push = (...items: any[]) => {
      for (const it of items) it.__from = caller();
      return push(...items);
    };
  }
};

/** In the page: what is drawn over the scene now, by kind (the haze's makings). */
const census = () => {
  const world = (window as any).game.world;
  const missiles: Record<string, number> = {};
  const key = (m: any) => String(m.anim?.pages?.[0] ?? m.anim?.sheets?.[0] ?? `${m.anim?.frames?.[0]?.[0]?.width}x${m.anim?.frames?.[0]?.[0]?.height}`).split('/').pop();
  const names = new Map<unknown, string>();
  for (const [name, anim] of Object.entries(world.art?.missiles ?? {})) names.set(anim, name);
  const live = world.missiles.filter((m: any) => !m.dead && m.time >= 0 && m.time < m.duration && m.sprite?.visible !== false);
  for (const m of live) {
    const k = `${names.get(m.anim) ?? key(m)} (${m.__from ?? '?'})`;
    missiles[k] = (missiles[k] ?? 0) + 1;
  }
  const additive = live.filter((m: any) => m.sprite?.blendMode === 'add').length;
  const flashes = world.flashes.filter((f: any) => !f.dead && f.life > 0 && f.gfx?.visible !== false);
  const by = (list: any[]) => Object.entries(list.reduce((a: Record<string, number>, f: any) => ((a[f.__from ?? '?'] = (a[f.__from ?? '?'] ?? 0) + 1), a), {})).sort((a: any, b: any) => b[1] - a[1]).slice(0, 6);
  const zones = world.zones.filter((z: any) => !z.dead && z.gfx?.visible !== false);
  return { time: +world.time.toFixed(2), monsters: world.enemies.filter((e: any) => !e.dead).length, additive, flashes: flashes.length, flashFrom: by(flashes), zones: zones.length, zoneFrom: by(zones), top: Object.entries(missiles).sort((a, b) => b[1] - a[1]).slice(0, 8) };
};

/** The shot's mean brightness (0-255) and share of near-white pixels, over the play area above the control panel. */
async function brightness(file: string) {
  const { data, info } = await sharp(file).extract({ left: 0, top: 0, width: WIDTH, height: HEIGHT - 170 }).greyscale().raw().toBuffer({ resolveWithObject: true });
  let sum = 0;
  let white = 0;
  for (const v of data) {
    sum += v;
    if (v > 215) white++;
  }
  const n = info.width * info.height;
  return { mean: +(sum / n).toFixed(1), white: +((white * 100) / n).toFixed(1) };
}

/** In the page: the same frame drawn again with `what` hidden (and everything shown again after). */
const hideAndDraw = (what: string) => {
  const game = (window as any).game;
  const world = game.world;
  const hidden: { o: any; v: boolean }[] = [];
  const hide = (o: any) => o && (hidden.push({ o, v: o.visible }), (o.visible = false));
  for (const m of world.missiles) {
    if (what.startsWith('only:') && m.anim === world.art.missiles[what.slice(5)]) hide(m.sprite);
    if ((what === 'noAdditive' || what === 'noAdditiveNoZones') && m.sprite?.blendMode === 'add') hide(m.sprite);
  }
  if (what === 'noZones' || what === 'noAdditiveNoZones' || what === 'only:meteorfire') for (const z of world.zones) hide(z.gfx);
  if (what === 'noGlow') hide(game.lighting.glow);
  game.app.render();
  (window as any).__restore = () => {
    for (const { o, v } of hidden) o.visible = v;
  };
};

async function play(browser: any, scene: Scene) {
  const { cdp } = browser;
  const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${virtualTime.toString()})(${scene.seed})` });
  const notes: unknown[] = [];
  try {
    await cdp.send('Page.navigate', { url: `${url}?${scene.query}` });
    await sleep(1000);
    for (let i = 0; !(await cdp.evaluate(`!!window.game && !!window.__vt`).catch(() => false)); i++) {
      if (i > 600) throw new Error(`${scene.name}: the game never loaded`);
      await sleep(100);
    }
    await cdp.evaluate(`(${pageKit.toString()})()`);
    await cdp.evaluate(`window.__scene = { setup: (${scene.setup.toString()}), step: (${scene.step.toString()}) }`);
    for (let i = 0; ; i++) {
      await cdp.evaluate(`window.__kit.firstCard()`).catch(() => false);
      if (await cdp.evaluate(`(() => { const g = window.game; return g.state === 'playing' && !!g.world && window.__kit.monstersIn(); })()`).catch(() => false)) break;
      if (i > 1200) throw new Error(`${scene.name}: never ready`);
      await sleep(100);
    }
    const worn = gearFile && existsSync(gearFile) ? readFileSync(gearFile, 'utf8') : 'null';
    await cdp.evaluate(`Promise.resolve(window.__scene.setup(window.__kit, ${JSON.stringify(BUILD)}, ${worn})).then(() => true)`);
    if (gearFile && worn === 'null') {
      const dressed = await cdp.evaluate(`window.__worn ?? null`);
      if (dressed) writeFileSync(gearFile, dressed);
    }
    console.log(`  line: ${await cdp.evaluate(`window.__lineOn ?? '-'`)}`);
    await cdp.evaluate(`(${tagCallers.toString()})()`);
    await cdp.evaluate(`window.__vt.manual(true)`);
    for (let f = -scene.lead; f < scene.frames; f++) {
      await cdp.evaluate(`(() => { window.__scene.step(window.__kit, ${f}); window.__vt.frame(1000 / ${FPS}); })()`);
      if (!scene.shots.includes(f)) continue;
      await sleep(80);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 } });
      const file = join(out, `hor-7351-${label}-${scene.name}-${f}.png`);
      writeFileSync(file, Buffer.from(data, 'base64'));
      const note = { shot: file, ...(await cdp.evaluate(`(${census.toString()})()`)), ...(await brightness(file)) };
      if (probe) {
        const weighed: Record<string, unknown> = {};
        for (const what of PROBES) {
          await cdp.evaluate(`(${hideAndDraw.toString()})(${JSON.stringify(what)})`);
          await sleep(80);
          const shot = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 } });
          const probeFile = join(out, `hor-7351-${label}-${scene.name}-${f}-${what}.png`);
          writeFileSync(probeFile, Buffer.from(shot.data, 'base64'));
          weighed[what] = await brightness(probeFile);
          await cdp.evaluate(`window.__restore()`);
        }
        Object.assign(note, { probes: weighed });
      }
      notes.push(note);
      console.log(`  ${JSON.stringify(note)}`);
    }
  } finally {
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
  return notes;
}

mkdirSync(out, { recursive: true });
const vite = await ensureVite(root, url);
const browser = await launch({ port, width: WIDTH, height: HEIGHT, scale: 1, gpu: process.platform === 'darwin', name: 'haze-shots' });
const all: Record<string, unknown[]> = {};
try {
  await browser.cdp.send('Page.enable');
  await browser.cdp.send('Runtime.enable');
  await browser.cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  for (const scene of SCENES) {
    if (only.length && !only.includes(scene.name)) continue;
    console.log(`${scene.name}:`);
    all[scene.name] = await play(browser, scene);
  }
} finally {
  await browser.cdp.send('Page.navigate', { url: 'about:blank' }).catch(() => {});
  await browser.close();
  vite?.kill('SIGTERM');
}
writeFileSync(join(out, `hor-7351-${label}.json`), JSON.stringify(all, null, 2));
