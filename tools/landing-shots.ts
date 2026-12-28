/**
 * The landing's screenshots (HOR-730): real runs at their best, captured from the dev build in one muted headless
 * Chrome, into public/landing/ as WebP. They show Blizzard's art, so public/landing/ is git-ignored, like public/d2
 * (tests/noGameFiles.test.ts guards it), and this script makes them again from a checkout's own public/d2. Vite copies
 * public/ into dist/, so a deploy ships whatever is here (deploy/deploy.sh checks they're in place).
 *
 * Usage (a dev server of this checkout with public/d2 in place; it starts one on --url's port if nothing answers):
 *   node tools/landing-shots.ts [--only hero,horde] [--url http://localhost:5390/play/] [--port 24700] [--keep dir]
 *
 * Each scene is a scripted stretch of a run on the page's virtual clock (tools/video/capture.ts's way, with
 * pagekit.ts's helpers), shot at the frames it names, at 1920×1080:
 *   <name>.webp        the full shot, 1600 wide (the hero 1920), for the lightbox and the hero
 *   <name>-thumb.webp  720 wide, for the page
 * Sizes stay small for the site's bandwidth: the hero under about 300 KB, a thumb about 60-120 KB.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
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
const out = join(root, 'public', 'landing');
const url = opt('url', 'http://localhost:5390/play/');
const port = Number(opt('port', '24700'));
const only = opt('only', '').split(',').filter(Boolean);
const keep = opt('keep', '');
const FPS = 60;
const WIDTH = 1920;
const HEIGHT = 1080;

interface Shot {
  name: string;
  /** In the page, each frame: true on the frame to shoot (once). */
  when: (kit: any, f: number) => boolean;
  /** Width of the full shot (default 1600). */
  width?: number;
  /** WebP quality of the full shot and the thumb. */
  quality?: number;
  /** Hides the HTML HUD for this shot (the hero's background). */
  bare?: boolean;
}

interface Scene {
  name: string;
  /** The game page's query: every scene has one, so the own-files setup (ownFiles/gate.ts) never takes the page. */
  query: string;
  seed: number;
  ready: (kit: any) => boolean;
  setup?: (kit: any) => unknown;
  step?: (kit: any, f: number) => void;
  /** The most frames it runs, from -lead. */
  lead?: number;
  frames: number;
  shots: Shot[];
}

/** The run is up and its monsters' art is in. */
const playing = (kit: any) => kit.game.state === 'playing' && !!kit.game.world && kit.monstersIn();

/** In the page: the kinds a scene's packs are made of, `prefer` first where the field has them (v6.ts's packKinds). */
const packKinds = async (kit: any, prefer: string[] = []) => {
  const world = kit.game.world;
  let kinds: string[] = kit.meleeKinds();
  if (!kinds.length) kinds = kit.fieldKinds();
  if (!kinds.length) {
    const { 'acts/index': acts } = await kit.load('acts/index');
    const phase = acts.phaseAt(acts.ACTS[world.act], world.time - world.actStart);
    kinds = [...new Set<string>(phase.monsters.map((m: any) => (typeof m === 'string' ? m : m.id)))];
  }
  const wanted = prefer.filter((k) => kinds.includes(k));
  return wanted.length ? wanted : kinds;
};

const FULL_GEAR = ['weapon', 'shield', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'];

const SCENES: Scene[] = [
  {
    // The hero and the big fight: a Nightmare Sorceress deep in the Chaos Sanctuary's Venom Lords and Doom Knights,
    // Meteors, Fire Walls, Hydras and Infernos lighting the dark (tools/video/v6.ts's cold open).
    name: 'chaos',
    query: 'class=sorceress&difficulty=nightmare&god&t=1370&slots=8&first=meteor',
    seed: 71,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({
        level: 66,
        skills: { meteor: 1, fireWall: 1, fireBall: 1, hydra: 6, inferno: 6, chainLightning: 1, frozenOrb: 1, nova: 4 },
        passives: { fireMastery: 4, warmth: 3, lightningMastery: 3, coldMastery: 3, fcr: 4, frw: 3, energyShield: 3, telekinesis: 2 },
        xp: 0.42,
        might: 6,
      });
      await kit.dress({ seed: 601, minute: 30, bank: 4480, worn: ['weapon', 'shield', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      kit.player().castSpeed *= 0.6;
      kit.tally({ kills: 3740, gold: 1820 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      (window as any).__kinds = await (window as any).__packKinds(kit, ['megademon3', 'doomknight1', 'doomknight3']);
      kit.hush({ clear: true });
      kit.player().pickupRadius = 300;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const w = window as any;
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -150) kit.surround({ count: 46, kinds: w.__kinds, rings: 3, life: 0.5 });
      const sides = [0.2, -1.2, 1.1, -0.5, 2.1, -1.8, 0.7];
      if (f >= -130 && f % 30 === 0) {
        const n = Math.floor(f / 30) + 8;
        kit.pack({ count: 14, angle: heading + sides[n % sides.length], spread: 1.4, kinds: [w.__kinds[n % w.__kinds.length]], life: 0.5 });
      }
      kit.kite({ keep: 70, margin: 60, turn: f === -150 ? 1 : f === 150 ? -1 : undefined });
    },
    frames: 260,
    shots: [
      { name: 'chaos', when: (_kit: any, f: number) => f === 240 },
    ],
  },
  {
    // The horde, and a level-up: the Barbarian whirlwinding in Act V's Bloody Foothills through rings of the Enslaved,
    // the cards coming up mid-horde (tools/video/showcase.ts's barbarian).
    name: 'horde',
    query: 'class=barbarian&god&t=1456&first=whirlwind',
    seed: 15,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 52, skills: { whirlwind: 8, frenzy: 1, warCry: 7, battleOrders: 1, leapAttack: 1, whirlingAxes: 1 }, passives: { increasedSpeed: 5, ironSkin: 4, axeMastery: 4, vitality: 3, throwingMastery: 3 }, life: 0.8, xp: 0.6, might: 6 });
      await kit.dress({ seed: 403, minute: 25, bank: 3120, worn: ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1'] });
      kit.player().castSpeed *= 0.7;
      kit.tally({ kills: 3820, gold: 1660 });
      for (let i = 0; i < 100 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const wanted = ['minion1', 'deathmauler1', 'imp1'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.3 });
      if (f === -150) kit.surround({ count: 120, kinds, rings: 3, life: 0.3 });
      if (f >= 0 && f % 60 === 0 && f < 440) ring(50, f / 60);
      if (f === 180) {
        kit.levelUp([
          { type: 'skill', id: 'warCry', level: 8 },
          { type: 'passive', id: 'findItem', level: 1, evolves: 'battleOrders' },
          { type: 'passive', id: 'ironSkin', level: 5 },
        ]);
      }
      kit.steer(0, 0);
    },
    frames: 230,
    shots: [
      { name: 'horde', when: (_kit: any, f: number) => f === 120 },
      { name: 'levelup', when: (_kit: any, f: number) => f === 220 },
    ],
  },
  {
    // A boss: Nightmare Diablo come into the Chaos Sanctuary's star, in view ahead of an Assassin (v6.ts's diablo).
    name: 'boss',
    query: 'class=assassin&difficulty=nightmare&god&t=1428&slots=8&first=wakeOfFireSentry',
    seed: 74,
    ready: playing,
    setup: async (kit: any) => {
      const game = kit.game;
      kit.takeInput();
      await kit.grant({
        level: 71,
        skills: { wakeOfFireSentry: 1, lightningSentry: 1, dragonClaw: 1, bladeFury: 1, fistsOfFire: 6, shadowWarrior: 4, mindBlast: 1, royalStrike: 1 },
        passives: { fade: 4, quickness: 3, venom: 4, weaponBlock: 3, frw: 3, replenish: 3, telekinesis: 2 },
        xp: 0.5,
        might: 6,
      });
      await kit.dress({ seed: 604, minute: 30, bank: 5260, worn: ['head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      const gear = game.save.equippedByClass.assassin;
      gear.weapon = await kit.unique("Bartuc's Cut-Throat", 30);
      gear.shield = await kit.unique('Jade Talon', 30);
      game.refreshGear();
      kit.player().castSpeed *= 0.5;
      kit.tally({ kills: 4210, gold: 2030 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      (window as any).__kinds = await (window as any).__packKinds(kit);
      document.getElementById('act-card')?.classList.add('hidden');
      game.hud.clearNotices();
      kit.player().pickupRadius = 160;
    },
    lead: 120,
    step: (kit: any, f: number) => {
      const w = window as any;
      const game = kit.game;
      const world = game.world;
      const p = kit.player();
      const heading = kit.kiteState?.heading ?? 0;
      game.pendingLevelUps = 0;
      if (f === -100) world.actStart -= 357.6 - (world.time - world.actStart);
      if (f === -120) kit.surround({ count: 26, kinds: w.__kinds, rings: 2, life: 0.4 });
      const sides = [0.3, -1.1, 1.2, -0.4, 2.0, -1.9];
      const boss = world.actBoss;
      if (!boss && f >= -100 && f % 45 === 0) {
        const n = Math.floor(f / 45) + 8;
        kit.pack({ count: 10, angle: heading + sides[n % sides.length], spread: 1.2, kinds: [w.__kinds[n % w.__kinds.length]], life: 0.4 });
      }
      if (boss && !w.__diablo) {
        w.__diablo = boss;
        const a = kit.openWay([0.6, -0.6, 1.1, -1.1, 0].map((o: number) => heading + o), 300, 170);
        boss.x = p.x + Math.cos(a) * 300;
        boss.y = p.y + Math.sin(a) * 170;
        boss.life = boss.maxLife *= 50;
        kit.mark('diablo', f);
      }
      const d = w.__diablo;
      if (d && !d.dead) d.life = Math.max(d.life, d.maxLife * 0.62);
      const goal = d && !d.dead && Math.hypot(d.x - p.x, d.y - p.y) > 150 ? d : null;
      kit.kite({ keep: 80, margin: 60, goal, goalPull: 2.4, turn: f === -120 ? 1 : undefined });
    },
    frames: 900,
    shots: [{ name: 'boss', when: (kit: any, f: number) => kit.marks.diablo !== undefined && f === kit.marks.diablo + 75 }],
  },
  {
    // Loot: a Paladin's floor after a pack falls, uniques among the rares, their names in gold, and his inventory
    // open on his gear with one item's box up (the character screen, D2's).
    name: 'loot',
    query: 'class=paladin&god&t=932&first=blessedHammer',
    seed: 13,
    ready: playing,
    setup: async (kit: any) => {
      const game = kit.game;
      kit.takeInput();
      await kit.grant({ level: 38, skills: { blessedHammer: 8, zeal: 6, holyShield: 4, smite: 3, sacrifice: 3 }, passives: { concentration: 4, holyShock: 3, vigor: 3, might: 2 }, life: 0.9, xp: 0.3, might: 9 });
      await kit.dress({ seed: 401, minute: 22, bank: 2410, worn: ['shield', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      game.save.equippedByClass.paladin.weapon = await kit.unique("Griswold's Edge", 30);
      game.refreshGear();
      kit.tally({ kills: 2240, gold: 860 });
      for (let i = 0; i < 100 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 0;
      const w = window as any;
      w.__loot = [await kit.unique('The Stone of Jordan', 25), await kit.unique('Tarnhelm', 6), await kit.unique("Titan's Revenge", 21)];
    },
    lead: 60,
    step: (kit: any, f: number) => {
      const w = window as any;
      if (f === -60) kit.surround({ count: 40, kinds: kit.kinds, rings: 2, life: 0.05 });
      if (f === -20) {
        void kit.dropAs(-120, -40, w.__loot[0]);
        void kit.dropAs(110, 30, w.__loot[1]);
        void kit.dropAs(-30, 90, w.__loot[2]);
        for (let i = 0; i < 6; i++) void kit.drop(Math.cos(i) * 170, Math.sin(i * 1.7) * 110, { minRarity: i % 2 ? 'rare' : 'magic' });
      }
      kit.steer(0, 0);
      if (f === 70) kit.key('KeyI', 'i');
      if (f === 100) {
        const slot = document.querySelector('#paperdoll [data-slot="weapon"], #paperdoll .slot-weapon, #paperdoll > *');
        if (slot) kit.mouse(slot);
      }
    },
    frames: 140,
    shots: [
      { name: 'loot', when: (_kit: any, f: number) => f === 40 },
      { name: 'items', when: (_kit: any, f: number) => f === 130 },
    ],
  },
  {
    // The climb after Hell (HOR-4052): an Amazon deep in a Terror tier on Act IV's River of Flame, its HUD mid-tier:
    // the clock against the tier's limit ("4:12 / 10:00"), the wave line ("Wave 4 of 9 · … left") and the affixes.
    name: 'terror',
    query: 'class=amazon&terror=42&act=4&affixes=fire,conviction,packs&god&first=lightningFury',
    seed: 23,
    ready: playing,
    setup: async (kit: any) => {
      const game = kit.game;
      kit.takeInput();
      await kit.grant({
        level: 88,
        skills: { lightningFury: 8, strafe: 6, guidedArrow: 4, immolationArrow: 3, valkyrie: 5, chargedStrike: 4, multipleShot: 3, freezingArrow: 2 },
        passives: { pierce: 4, penetrate: 5, criticalStrike: 5, dopplezon: 3, dodge: 3 },
        life: 0.8,
        xp: 0.35,
        might: 8,
      });
      await kit.dress({ seed: 607, minute: 30, bank: 6120, worn: ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      kit.player().castSpeed *= 0.7;
      kit.tally({ kills: 1840, gold: 2380 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      // The tier mid-climb: its clock at 4:12 of its limit (Game.difficultyTime) and its fourth wave coming.
      game.continuedAt = game.world.time - 252;
      game.director.waves.wave = 3;
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const kinds = kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.4 });
      if (f === -150) kit.surround({ count: 70, kinds, rings: 3, life: 0.4 });
      if (f >= 0 && f % 60 === 0) ring(36, f / 60);
      kit.steer(0, 0);
    },
    frames: 220,
    shots: [{ name: 'terror', when: (_kit: any, f: number) => f === 110 }],
  },
  {
    // The class select: the campfire, its heroes round the fire, the Sorceress lit.
    name: 'select',
    query: 'shots',
    seed: 2,
    ready: (kit: any) => !!kit.game.frontend?.open,
    setup: async (kit: any) => {
      localStorage.setItem('d2-survivors/class/v1', 'sorceress');
      kit.game.frontend.context.nav.heroSelect();
      await new Promise((r) => setTimeout(r, 3000));
    },
    lead: 20,
    frames: 120,
    shots: [{ name: 'select', when: (_kit: any, f: number) => f === 100 }],
  },
];

async function shoot(cdp: any, shot: Shot, dir: string) {
  const width = shot.width ?? 1600;
  if (shot.bare) await cdp.evaluate(`(() => { const s = document.createElement('style'); s.id = '__bare'; s.textContent = '#hud, #touch, #notices, .touch-only { visibility: hidden !important; }'; document.head.append(s); })()`);
  const capture = async (w: number, quality: number) => {
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: w / WIDTH } });
    const png = join(dir, `${shot.name}-${w}.png`);
    writeFileSync(png, Buffer.from(data, 'base64'));
    return png;
  };
  const encode = (png: string, file: string, quality: number) => {
    execFileSync('cwebp', ['-quiet', '-q', String(quality), '-m', '6', '-sharp_yuv', png, '-o', join(out, file)]);
    return statSync(join(out, file)).size;
  };
  const quality = shot.quality ?? 70;
  const full = encode(await capture(width, quality), `${shot.name}.webp`, quality);
  const thumb = encode(await capture(720, quality), `${shot.name}-thumb.webp`, quality + 4);
  if (shot.bare) await cdp.evaluate(`document.getElementById('__bare')?.remove()`);
  console.log(`  ${shot.name}: ${(full / 1024).toFixed(0)} KB full, ${(thumb / 1024).toFixed(0)} KB thumb`);
}

async function play(browser: any, scene: Scene, dir: string) {
  const { cdp } = browser;
  const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: `(${virtualTime.toString()})(${scene.seed})` });
  try {
    await cdp.send('Page.navigate', { url: `${url}?${scene.query}` });
    await sleep(1000);
    for (let i = 0; !(await cdp.evaluate(`!!window.game && !!window.__vt`).catch(() => false)); i++) {
      if (i > 600) throw new Error(`${scene.name}: the game never loaded`);
      await sleep(100);
    }
    await cdp.evaluate(`(${pageKit.toString()})()`);
    await cdp.evaluate(`window.__packKinds = (${packKinds.toString()})`);
    await cdp.evaluate(
      `window.__scene = { ready: (${scene.ready.toString()}), setup: (${(scene.setup ?? (() => {})).toString()}), step: (${(scene.step ?? (() => {})).toString()}), shots: [${scene.shots.map((s) => s.when.toString()).join(', ')}] }`,
    );
    for (let i = 0; ; i++) {
      await cdp.evaluate(`window.__kit.firstCard()`).catch(() => false);
      if (await cdp.evaluate(`!!window.__scene.ready(window.__kit)`).catch(() => false)) break;
      if (i > 1200) throw new Error(`${scene.name}: never ready`);
      await sleep(100);
    }
    await cdp.evaluate(`Promise.resolve(window.__scene.setup(window.__kit)).then(() => true)`);
    await cdp.evaluate(`window.__vt.manual(true)`);
    const taken = new Set<number>();
    for (let f = -(scene.lead ?? 0); f < scene.frames && taken.size < scene.shots.length; f++) {
      const due = await cdp.evaluate<number[]>(
        `(() => { const f = ${f}; window.__scene.step(window.__kit, f); window.__vt.frame(1000 / ${FPS}); return window.__scene.shots.map((when, i) => (when(window.__kit, f) ? i : -1)).filter((i) => i >= 0); })()`,
      );
      for (const i of due) {
        if (taken.has(i)) continue;
        taken.add(i);
        // A frame drawn after the step: the screenshot shows the state the step left.
        await sleep(50);
        await shoot(cdp, scene.shots[i], dir);
      }
      if (f % 300 === 0) await sleep(0);
    }
    for (const [i, shot] of scene.shots.entries()) if (!taken.has(i)) console.warn(`  ${shot.name}: never due in ${scene.name}'s ${scene.frames} frames`);
  } finally {
    await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  }
}

mkdirSync(out, { recursive: true });
const dir = keep || mkdtempSync(join(tmpdir(), 'd2s-landing-'));
mkdirSync(dir, { recursive: true });
const vite = await ensureVite(root, url);
const browser = await launch({ port, width: WIDTH, height: HEIGHT, scale: 1, gpu: process.platform === 'darwin', name: 'landing-shots' });
try {
  await browser.cdp.send('Page.enable');
  await browser.cdp.send('Runtime.enable');
  await browser.cdp.send('Emulation.setDeviceMetricsOverride', { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  for (const scene of SCENES) {
    if (only.length && !only.includes(scene.name)) continue;
    console.log(`${scene.name}:`);
    await play(browser, scene, dir);
  }
} finally {
  await browser.cdp.send('Page.navigate', { url: 'about:blank' }).catch(() => {});
  await browser.close();
  vite?.kill('SIGTERM');
  if (!keep) rmSync(dir, { recursive: true, force: true });
}
console.log(`Written to ${out}`);
