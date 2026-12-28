/**
 * The fifth video (HOR-187): v4's cut (the title; a Hammerdin in the Catacombs, Concentration, a chest evolving his
 * hammers, a Tarnhelm; a Javazon in the Chaos Sanctuary with Titan's Revenge; a War Cry Barbarian on the Arreat
 * Plateau; the Stone of Jordan; the red portal; black and a moo), played as survivors are played: the heroes run. Each
 * fight is kited (pagekit.ts kit.kite): round the horde's edge in arcs, threading its gaps, the monsters chasing in
 * trails and clumps behind, the way he circles turning now and then, the camera with him. The packs come in from
 * ahead and the sides of where he's running (kit.pack), so he meets them and drags them after him. He stops only where
 * the beat does: a level-up's cards, an inventory, the Stone of Jordan picked up. At the moo, a Hell Bovine pops up out
 * of the black's bottom-right corner (cow.html: the game's own sprite sheets, drawn as the game draws them).
 *
 * Same tooling as v4.ts: capture.ts frame by frame on the virtual clock, mix.ts's soundtrack, encode.ts.
 *
 * Usage (start `npx vite --port 19500` in this checkout first, with public/d2 in place):
 *   node tools/video/v5.ts capture --out <dir> [--only hammerdin,javazon,cow] [--every 10] [--limit 120] [--probe file.js]
 *   node tools/video/v5.ts mix --out <dir>
 *   node tools/video/v5.ts encode --out <dir>
 *   node tools/video/v5.ts stills --out <dir>
 * --out (default: d2s-v5 in the system's temp folder) holds the frames (several GB), the sound logs, soundtrack.wav,
 * the videos (d2-survivors-v5.mp4 and a small preview) and the stills (v5-still-*.jpg): keep it outside the
 * repo, and delete the frames once encoded. Also --url (default http://localhost:19500/) and --port (Chrome's
 * debugging port, default 19510).
 */
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type Browser, launch, sleep } from './browser.ts';
import { captureBeat, FPS, type Beat } from './capture.ts';
import { encode, type Cut } from './encode.ts';
import { mixSoundtrack } from './mix.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const out = opt('out', join(tmpdir(), 'd2s-v5'));
const base = opt('url', 'http://localhost:19500/');
const port = Number(opt('port', '19510'));

/** The run is up and its monsters' art is in. */
const playing = (kit: any) => kit.game.state === 'playing' && !!kit.game.world && kit.monstersIn();

const BEATS: Beat[] = [
  {
    // The title, as v2 opened: the burning DIABLO II logo and SURVIVORS fading in from black over its music.
    name: 'title',
    query: '',
    seed: 1,
    ready: (kit: any) => !!kit.game.frontend?.open,
    setup: async (kit: any) => {
      const { audio } = await kit.load('audio');
      audio.playMusic(null);
      await kit.game.frontend.title();
      audio.playMusic('title');
    },
    frames: 200,
  },
  {
    // The Catacombs: he runs the horde round in arcs, Blessed Hammers winding out round him into the Goatmen and Ghouls
    // that chase; a level-up offers Concentration and he takes it; a chest lies ahead and he cuts through to it, and
    // the hammers evolve; a Tarnhelm falls ahead of him with its gold name, he circles past it and comes back for it.
    name: 'hammerdin',
    query: 'class=paladin&god&t=322&first=blessedHammer',
    seed: 51,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 27, skills: { blessedHammer: 8, holyShield: 4, smite: 3 }, passives: { blessedAim: 3, vigor: 3, prayer: 2, might: 1 }, xp: 0.86, might: 5 });
      await kit.dress({ seed: 401, minute: 6, bank: 940, life: 0.88 });
      kit.player().castSpeed *= 0.35;
      kit.tally({ kills: 1180, gold: 455 });
      kit.game.classArt.want(['hammerOfZakarum']);
      for (let i = 0; i < 150 && !(kit.skillsReady() && kit.game.classArt.ready('hammerOfZakarum')); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
      await kit.load('pickups');
      (window as any).__unique = await kit.unique('Tarnhelm', 6);
    },
    lead: 180,
    step: (kit: any, f: number) => {
      const w = window as any;
      const wanted = ['goatman5', 'zombie3'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const p = kit.player();
      const heading = kit.kiteState?.heading ?? 0;
      const turn = kit.kiteState?.turn ?? 1;
      if (f === -180) kit.surround({ count: 60, kinds, rings: 2, life: 0.3 });
      // Packs from ahead and either side of where he's running: he meets them, and they fall in behind him.
      const sides = [0.2, 1.2, -1.0, 0.6, -0.5, 2.2, -1.6];
      if (f >= -150 && f % 40 === 0 && f < 1150) {
        const n = Math.floor(f / 40) + 8;
        kit.pack({ count: 18, angle: heading + sides[n % sides.length], spread: 1.3, kinds: [kinds[n % kinds.length]], life: 0.3 });
      }
      kit.pickCard(f, 170, 70, 0, [
        { type: 'passive', id: 'concentration', level: 1, evolves: 'blessedHammer' },
        { type: 'skill', id: 'holyShield', level: 6 },
        { type: 'passive', id: 'vigor', level: 5 },
      ]);
      // A chest a few strides ahead of him once he's picked: he cuts through the horde to it.
      if (f === 262) void kit.chest(Math.cos(heading + 0.35 * turn) * 230, Math.sin(heading + 0.35 * turn) * 230);
      const chest = kit.game.world.pickups.find((c: any) => c.kind === 'chest' && !c.dead);
      const evolved = kit.game.build.skills.some((s: any) => s.id === 'hammerOfZakarum');
      if (f >= 0 && evolved) kit.mark('evolved', f);
      const e = kit.marks.evolved;
      // The way he circles turns, now and then.
      const flips: Record<number, number> = { 120: -1, 520: 1, 820: -1 };
      // The Tarnhelm falls ahead of him; he runs on past it (its gold name in the carnage), then comes round for it.
      if (e !== undefined && f === e + 150) {
        const a = heading - 0.55 * turn;
        void kit.dropAs(Math.cos(a) * 160, Math.sin(a) * 120, w.__unique).then((pickup: any) => (w.__drop = pickup));
        kit.mark('unique', f);
      }
      const drop = w.__drop;
      if (drop?.dead) kit.mark('grabbed', f);
      let goal = null;
      let avoid: any[] = [];
      if (f >= 262 && chest && !evolved) goal = chest;
      else if (drop && !drop.dead) {
        if (f < kit.marks.unique + 130) avoid = [drop];
        else goal = drop;
      }
      kit.kite({ keep: 80, goal, avoid, turn: flips[f] });
    },
    frames: 1200,
  },
  {
    // The Chaos Sanctuary: she skirts the demons' edge, Lightning Fury bursting into forks over them and Lightning
    // Strike's thrusts chaining through the ones she brushes; her inventory opens over the fight (the run held), the
    // cursor finds Titan's Revenge in her hand (its box), and it closes; she runs on; a level-up taken.
    name: 'javazon',
    query: 'class=amazon&god&t=1335&first=lightningFury',
    seed: 52,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 44, skills: { lightningFury: 1, lightningStrike: 1, valkyrie: 6, fend: 1 }, passives: { penetrate: 4, innerSight: 3, avoid: 3, evade: 3, criticalStrike: 4 }, xp: 0.62, might: 8 });
      await kit.dress({ seed: 402, minute: 21, bank: 2240, worn: ['head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      const game = kit.game;
      const titan = await kit.unique("Titan's Revenge", 21);
      game.save.equippedByClass.amazon.weapon = titan;
      game.refreshGear();
      kit.player().life = Math.round(kit.player().maxLife * 0.86);
      kit.player().castSpeed *= 0.6;
      kit.tally({ kills: 3010, gold: 1290 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 200,
    step: (kit: any, f: number) => {
      const w = window as any;
      const kinds = ['megademon3', 'doomknight3'].filter((k) => kit.kinds.includes(k));
      const field = kinds.length ? kinds : kit.kinds;
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -200) kit.surround({ count: 50, kinds: field, rings: 2, life: 0.08 });
      const sides = [0.3, -1.1, 1.0, -0.4, 1.8, -2.0];
      if (f >= -170 && f % 45 === 0 && f < 1000) {
        const n = Math.floor(f / 45) + 8;
        kit.pack({ count: 15, angle: heading + sides[n % sides.length], spread: 1.2, kinds: [field[n % field.length]], life: 0.08 });
      }
      const flips: Record<number, number> = { [-200]: 1, 380: -1, 700: 1 };
      kit.kite({ keep: 20, margin: 32, turnRate: 2, turn: flips[f] });
      // Her inventory over the fight: the cursor comes onto the weapon in her hand from the stats panel to its left (over
      // no other gear, whose box would show), its box, then closed.
      const weapon = () => document.querySelector('[data-slot="weapon"] .item') ?? document.querySelector('[data-slot="weapon"]');
      if (f === 100) {
        kit.key('KeyI');
        kit.mark('inventory', f);
      }
      if (f === 104) {
        const box = weapon()?.getBoundingClientRect();
        kit.pointer = box ? { x: box.left - 170, y: box.top + box.height * 0.6 } : { x: 820, y: 330 };
        kit.cursor(true);
      }
      if (f === 112) w.__from = { ...kit.pointer };
      if (f > 112 && f <= 140) kit.glide(w.__from, weapon(), (f - 112) / 28);
      if (f === 141) {
        kit.mouse(weapon());
        kit.mark('box', f);
      }
      if (f === 280) {
        kit.key('KeyI');
        kit.cursor(false);
        kit.mark('closed', f);
      }
      kit.pickCard(f, 640, 70, 1, [
        { type: 'skill', id: 'valkyrie', level: 7 },
        { type: 'passive', id: 'penetrate', level: 5 },
        { type: 'passive', id: 'criticalStrike', level: 5 },
      ]);
    },
    frames: 960,
  },
  {
    // The Arreat Plateau: he runs the Minions round the snow, War Cries ringing out of him about once a second, each
    // stunning the ones at his heels and the next cutting them down, Battle Orders and Battle Cry with them; a level-up
    // takes War Cry on.
    name: 'barbarian',
    query: 'class=barbarian&god&t=1500&first=warCry',
    seed: 53,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 33, skills: { warCry: 7, battleCry: 6, battleOrders: 1, taunt: 4 }, passives: { ironSkin: 4, increasedSpeed: 3, naturalResistance: 3, vitality: 4, axeMastery: 3 }, xp: 0.7, might: 9 });
      await kit.dress({ seed: 403, minute: 25, bank: 3120, worn: ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1'], life: 0.84 });
      kit.player().castSpeed *= 0.28;
      kit.tally({ kills: 3870, gold: 1710 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
      kit.player().x += 520;
      kit.player().y -= 160;
    },
    lead: 180,
    step: (kit: any, f: number) => {
      const wanted = ['minion2', 'siegebeast3', 'minion1'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const heading = kit.kiteState?.heading ?? 0;
      // Packs come at him from two sides to start, not a ring: he has a way out from the first frame.
      if (f === -180) kit.pack({ count: 22, angle: heading - 1.2, spread: 1.6, kinds, life: 0.07 });
      if (f === -170) kit.pack({ count: 22, angle: heading + 2.2, spread: 1.6, kinds, life: 0.07 });
      const sides = [0.1, 1.1, -1.2, 0.5, -0.6, 2.3];
      if (f >= -150 && f % 50 === 0 && f < 800) {
        const n = Math.floor(f / 50) + 8;
        kit.pack({ count: 15, angle: heading + sides[n % sides.length], spread: 1.3, kinds: [kinds[n % kinds.length]], life: 0.07 });
      }
      kit.pickCard(f, 260, 70, 0, [
        { type: 'skill', id: 'warCry', level: 8 },
        { type: 'passive', id: 'ironSkin', level: 5 },
        { type: 'skill', id: 'battleCry', level: 7 },
      ]);
      const flips: Record<number, number> = { [-180]: -1, 180: 1, 470: -1 };
      kit.kite({ keep: 90, margin: 80, turn: flips[f] });
    },
    frames: 780,
  },
  {
    // The same fight's end: he runs the last of it round, a Siege Beast comes on and falls to a cry, the Stone of
    // Jordan drops with its gold name and he runs onto it; his inventory opens (the run held), the cursor finds it (its
    // box), picks it up and puts it on his free ring finger. The inventory closes, a red portal opens in the snow ahead
    // of him, and he runs into it.
    name: 'jordan',
    query: 'class=barbarian&god&t=1512&first=warCry',
    seed: 54,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 34, skills: { warCry: 8, battleCry: 6, battleOrders: 1, taunt: 4 }, passives: { ironSkin: 4, increasedSpeed: 3, naturalResistance: 3, vitality: 4, axeMastery: 3 }, xp: 0.18, might: 9 });
      await kit.dress({ seed: 403, minute: 25, bank: 3120, worn: ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1'], life: 0.9 });
      kit.player().castSpeed *= 0.28;
      kit.tally({ kills: 4130, gold: 1825 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
      (window as any).__unique = await kit.unique('The Stone of Jordan', 25);
      kit.player().x += 520;
      kit.player().y -= 160;
      await kit.load('portal', 'audio');
    },
    lead: 240,
    step: (kit: any, f: number) => {
      const w = window as any;
      const wanted = ['minion2', 'siegebeast3', 'minion1'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const p = kit.player();
      const heading = kit.kiteState?.heading ?? 0;
      // The fight's last packs go down to his War Cries as he runs; then a Siege Beast comes on alone, ahead of him,
      // and where it falls the Stone of Jordan drops, on open snow.
      if (f === -240) kit.surround({ count: 40, kinds, rings: 1, life: 0.1 });
      if (f === -150) kit.pack({ count: 18, angle: heading + 0.8, spread: 1.4, kinds: [kinds[0]], life: 0.1 });
      if (f === -90) kit.pack({ count: 14, angle: heading - 0.9, spread: 1.2, kinds: [kinds[0]], life: 0.1 });
      if (f === 50) {
        const kind = kit.kinds.includes('siegebeast3') ? 'siegebeast3' : kinds[0];
        // On open snow, clear of the trees, so nothing stands over the drop.
        const a = kit.openWay([-1.3, -0.9, -0.5, -0.2, 0.2, 0.5, 0.9, 1.3].map((o) => heading + o), 420, 260);
        const e = kit.mods.enemies.spawnEnemy(kit.game.world, kind, p.x + Math.cos(a) * 420, p.y + Math.sin(a) * 260);
        // It lumbers: he comes to it, and it falls where it stood.
        e.life = e.maxLife *= 0.05;
        e.speed *= 0.15;
        w.__beast = e;
      }
      const beast = w.__beast;
      if (beast?.dead && kit.marks.drop === undefined) {
        // It falls clear of the trees (one standing over it would hide its name).
        const at = kit.openSpot(beast.x - 10, beast.y + 14);
        void kit.dropAs(at.x - p.x, at.y - p.y, w.__unique).then((pickup: any) => (w.__drop = pickup));
        kit.mark('drop', f);
      }
      const item = w.__drop;
      const picked = kit.marks.picked;
      const gate = w.__portal;
      if (item?.dead) kit.mark('picked', f);
      if (picked === undefined) {
        // Round the last of them, onto the beast; once the ring is down, a turn round it and onto it.
        let goal = null;
        let avoid: any[] = [];
        if (beast && !beast.dead && f >= 80) goal = beast;
        if (item && !item.dead) {
          if (f < kit.marks.drop + 45) avoid = [item];
          else goal = item;
        }
        kit.kite({ keep: 55, goal, avoid, goalPull: 2.6, turn: f === -240 ? 1 : undefined });
      } else if (!gate) kit.steer(0, 0);
      if (picked === undefined) return;
      // The inventory: the cursor comes onto the ring from the stats panel to its left (over no other item, whose
      // box would show), its box; it's picked up, carried to his free ring finger and put on, and its box shows there.
      const tile = () => [...document.querySelectorAll('#inventory .item.unique')].find((t: any) => t.getBoundingClientRect().width > 0);
      const slot = '[data-slot="ring2"]';
      if (f === picked + 12) {
        kit.key('KeyI');
        kit.mark('inventory', f);
      }
      if (f === picked + 20) {
        const box = tile()?.getBoundingClientRect();
        kit.pointer = box ? { x: box.left - 150, y: box.top + box.height / 2 + 6 } : { x: 860, y: 750 };
        w.__from = { ...kit.pointer };
        kit.cursor(true);
      }
      if (f > picked + 20 && f <= picked + 50) kit.glide(w.__from, tile(), (f - picked - 20) / 30);
      if (f === picked + 51) {
        kit.mouse(tile());
        kit.mark('box', f);
      }
      if (f === picked + 170) {
        w.__from = kit.mouse(tile(), { click: true });
        kit.mark('hand', f);
      }
      if (f > picked + 170 && f <= picked + 202) kit.glide(w.__from, slot, (f - picked - 170) / 32);
      if (f === picked + 206) {
        kit.mouse(slot, { click: true });
        kit.mark('worn', f);
      }
      if (f === picked + 212) kit.mouse(slot, { dy: 1 });
      if (f === picked + 272) {
        kit.key('KeyI');
        kit.cursor(false);
        kit.mark('closed', f);
      }
      const closed = kit.marks.closed;
      if (closed === undefined) return;
      // The fight's last cry, as the inventory closes: it fells the ones at his heels, and the stragglers farther out
      // give up the chase (they back off out of sight, as the game's monsters do when their area is left behind).
      if (f === closed + 1) {
        for (const s of kit.game.build.skills) if (s.id === 'warCry' || s.id === 'battleCry') s.cooldown = 0;
        for (const e of kit.game.world.enemies) if (!e.dead && Math.hypot(e.x - p.x, e.y - p.y) > 240) e.retiring = true;
      }
      // The red portal opens a few strides ahead of him, and he runs into it.
      if (f === closed + 16) {
        const { portal, audio } = kit.mods;
        const a = kit.openWay([0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, Math.PI].map((o) => heading + o), 230, 150);
        w.__portal = new portal.Portal(kit.game.world, p.x + Math.cos(a) * 230, p.y + Math.sin(a) * 150 - 30);
        audio.play('portal.open');
        kit.mark('portal', f);
      }
      if (gate && f >= kit.marks.portal + 30) for (const s of kit.game.build.skills) s.cooldown = 99;
      if (gate && f >= kit.marks.portal + 40) {
        const d = Math.hypot(gate.x - p.x, gate.y - p.y);
        if (d > 14) kit.steer(gate.x - p.x, gate.y - p.y);
        else {
          kit.steer(0, 0);
          if (kit.marks.reached === undefined) kit.mods.audio.play('portal.enter');
          kit.mark('reached', f);
        }
      }
    },
    frames: 1000,
  },
];

/**
 * The closing black, with the Hell Bovine (cow.html): it pops up out of the bottom-right corner on the moo, idles
 * through it, swings its polearm once and is gone, the black holding on after. Captured on the page's own clock (no
 * game in it), with a sound log of the one moo.
 */
const COW_FRAMES = 180;
const COW_POP = 0.75;
const MOO_AT = 0.8;
async function captureCow(browser: Browser) {
  const { cdp } = browser;
  const dir = join(out, 'cow');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  await cdp.send('Page.navigate', { url: `${base}tools/video/cow.html?pop=${COW_POP}` });
  for (let i = 0; !(await cdp.evaluate(`!!window.__cow?.ready`).catch(() => false)); i++) {
    if (i > 300) throw new Error('cow: never ready');
    await sleep(100);
  }
  const limit = Number(opt('limit', 'Infinity'));
  const every = Number(opt('every', '1'));
  const count = Math.min(COW_FRAMES, limit);
  for (let f = 0; f < count; f++) {
    if (f % every !== 0) continue;
    await cdp.evaluate(`window.__cow.draw(${f / FPS})`);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: true });
    writeFileSync(join(dir, `${String(f / every).padStart(6, '0')}.jpg`), Buffer.from(shot.data, 'base64'));
  }
  const gone = await cdp.evaluate<number>(`window.__cow.gone`);
  const moo = { kind: 'sound', key: 'mon.hellbovine.neutral', file: 'sounds/monster/moo/neutral4.m4a', volume: 0.78, delay: 0, rule: { max: 1, gap: 0, jitter: 0 }, t: MOO_AT };
  const marks = { pop: Math.round(COW_POP * FPS), gone: Math.round(gone * FPS) };
  writeFileSync(join(out, 'cow.json'), JSON.stringify({ name: 'cow', frames: Math.ceil(count / every), fps: FPS / every, marks, sounds: [moo] }));
  console.error(`[cow] captured, marks ${JSON.stringify(marks)}`);
}

/**
 * The cuts, hard, about a minute. The music: each act's own (Act III, IV, V), the Barbarian's Act V carried on into
 * the Stone of Jordan, fading out as he runs into the portal. Each cut's `still` is the frame its still is.
 */
type Shot = Cut & { still: number; title: string };

function placeCuts(): Shot[] {
  const marks = (beat: string) => JSON.parse(readFileSync(join(out, `${beat}.json`), 'utf8')).marks as Record<string, number>;
  const h = marks('hammerdin');
  const j = marks('javazon');
  const b = marks('barbarian');
  const s = marks('jordan');
  const c = marks('cow');
  return [
    { beat: 'title', from: 24, to: 190, musicFrom: 6, music: 2.5, still: 150, title: 'title' },
    // Running from the first frame; the level-up and its pick; the cut through to the chest and the evolved hammers;
    // the Tarnhelm's gold name as he circles past it, and his turn back for it.
    { beat: 'hammerdin', from: 20, to: h.grabbed + 24, musicFrom: 9, music: 1.5, still: h.evolved + 90, title: 'hammerdin-catacombs' },
    // A second of her run, the inventory over it and Titan's Revenge's box, then the run on and her level-up.
    { beat: 'javazon', from: j.inventory - 75, to: j.picked + 230, musicFrom: 10, music: 1.5, still: j.closed + 150, title: 'javazon-titans-revenge' },
    // War Cry after War Cry into the Minions at his heels, the level-up between them.
    { beat: 'barbarian', from: 30, to: b.picked + 300, musicFrom: 27, music: 1.5, still: b.picked + 150, title: 'warcry-barbarian-arreat-plateau' },
    // The Stone of Jordan: the beast's fall and the drop, his run onto it, the inventory, its box, the hand, the ring
    // finger; then the portal and his run into it, the music going with him, out to black.
    { beat: 'jordan', from: Math.max(0, s.drop - 110), to: s.closed + 4, musicContinues: true, music: 2, still: s.box + 50, title: 'stone-of-jordan' },
    { beat: 'jordan', from: s.closed + 4, to: s.reached + 12, musicContinues: true, music: 2, musicFadeOut: 2.2, fadeOut: 26, still: s.portal + 40, title: 'red-portal' },
    // Black, and the cow on the moo.
    { beat: 'cow', from: 0, to: COW_FRAMES, volume: 2, still: c.pop + 20, title: 'hell-bovine' },
  ];
}

const command = args[0];
if (command === 'capture') {
  const only = opt('only', '').split(',').filter(Boolean);
  const browser = await launch({ port, width: 1920, height: 1080, scale: 1, gpu: !flag('swiftshader') });
  try {
    for (const beat of BEATS) {
      if (only.length && !only.includes(beat.name)) continue;
      if (opt('query', '')) beat.query = opt('query', '');
      const started = Date.now();
      await captureBeat(browser, beat, base, out, { every: Number(opt('every', '1')), limit: Number(opt('limit', 'Infinity')), probe: opt('probe', '') ? readFileSync(opt('probe', ''), 'utf8') : '' });
      console.error(`[${beat.name}] captured in ${Math.round((Date.now() - started) / 1000)} s`);
    }
    if (!only.length || only.includes('cow')) await captureCow(browser);
  } finally {
    await browser.close();
  }
} else if (command === 'mix') {
  await mixSoundtrack(out, placeCuts(), { fadeOut: 0.3 });
} else if (command === 'encode') {
  // 7 Mbit/s keeps the minute near 50 MB; the preview stays under 25 MB.
  await encode(out, placeCuts(), [
    { file: 'd2-survivors-v5.mp4', maxrate: 7 },
    { file: 'd2-survivors-v5-preview.mp4', maxrate: 3.5, crf: 26, audioKbps: 128 },
  ]);
} else if (command === 'stills') {
  placeCuts().forEach((cut, i) => {
    const file = join(out, `v5-still-${i + 1}-${cut.title}.jpg`);
    copyFileSync(join(out, cut.beat, `${String(cut.still).padStart(6, '0')}.jpg`), file);
    console.error(file);
  });
} else {
  console.error('usage: node tools/video/v5.ts capture|mix|encode|stills [options]');
  process.exit(1);
}
