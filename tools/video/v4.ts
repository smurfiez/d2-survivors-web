/**
 * The fourth video (HOR-187): about a minute at 1920×1080 and 60 fps in the desktop layout, v2's direction (one hero a
 * scene at the centre of a horde closing in from every side, hard cuts, the acts' music) on three D2 builds and the
 * loot. A Hammerdin in the Catacombs, his level-up taking Concentration and a chest evolving Blessed Hammer, a unique
 * falling out of the carnage; a Javazon in the Chaos Sanctuary, Titan's Revenge in her hand (her inventory, its box),
 * Lightning Fury and Lightning Strike through the demons; a War Cry Barbarian on the Arreat Plateau holding the rings
 * round him at bay; then the Stone of Jordan dropping out of his fight, picked up, its box in the inventory, and put on
 * by hand. Last, a red portal opens in the snow and he walks in: black, and a Hell Bovine's moo (the Cow Level, which
 * the game hasn't got, hinted at as D2 fans know it). The cursor in the screens is D2's, drawn by kit.cursor.
 *
 * Same tooling as showcase.ts: capture.ts frame by frame on the virtual clock, mix.ts's soundtrack, encode.ts. The
 * closing black is made here (frames and a sound log with the moo), so mix.ts and encode.ts take it as a beat.
 *
 * Usage (start `npx vite --port 19500` in this checkout first, with public/d2 in place):
 *   node tools/video/v4.ts capture --out <dir> [--only hammerdin,javazon] [--every 10] [--limit 120] [--probe file.js]
 *   node tools/video/v4.ts mix --out <dir>
 *   node tools/video/v4.ts encode --out <dir>
 *   node tools/video/v4.ts stills --out <dir>
 * --out (default: d2s-v4 in the system's temp folder) holds the frames (several GB), the sound logs, soundtrack.wav,
 * the video and its stills (v4-still-*.jpg): keep it outside the repo, and delete the frames once encoded. Also --url
 * (default http://localhost:19500/) and --port (Chrome's debugging port, default 19510).
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch } from './browser.ts';
import { captureBeat, type Beat } from './capture.ts';
import { encode, type Cut } from './encode.ts';
import { mixSoundtrack } from './mix.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const out = opt('out', join(tmpdir(), 'd2s-v4'));
const base = opt('url', 'http://localhost:19500/');
const port = Number(opt('port', '19510'));

/** The run is up and its monsters' art is in. */
const playing = (kit: any) => kit.game.state === 'playing' && !!kit.game.world && kit.monstersIn();

const BEATS: Beat[] = [
  {
    // The title, as v2 opened: the burning DIABLO II logo and SURVIVORS fading in from black over its music. With no
    // words laid over the video, the game's own title is what names it.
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
    // The Catacombs at the end of Act I: rings of Goatmen and Ghouls close in and Blessed Hammers spiral out through
    // them; a level-up offers Concentration ("Ready: a chest evolves Blessed Hammer into Zakarum's Hand") and he takes
    // it; a chest a step away evolves the hammers, and a unique falls out of the carnage with its gold name. (The
    // Catacombs' Dark Stalkers and Lancers die in tall teal wisps that bury the hammers, so they stay out.)
    name: 'hammerdin',
    query: 'class=paladin&god&t=322&first=blessedHammer',
    seed: 51,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 27, skills: { blessedHammer: 8, holyShield: 4, smite: 3 }, passives: { blessedAim: 3, vigor: 3, prayer: 2, might: 1 }, xp: 0.86, might: 5 });
      await kit.dress({ seed: 401, minute: 6, bank: 940, life: 0.88 });
      // Hammers as thick as a Hammerdin's in D2, where he casts nothing else.
      kit.player().castSpeed *= 0.35;
      kit.tally({ kills: 1180, gold: 455 });
      kit.game.classArt.want(['hammerOfZakarum']);
      for (let i = 0; i < 150 && !(kit.skillsReady() && kit.game.classArt.ready('hammerOfZakarum')); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
      (window as any).__unique = await kit.unique('Tarnhelm', 6);
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const w = window as any;
      const wanted = ['goatman5', 'zombie3'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.3 });
      if (f === -150) kit.surround({ count: 100, kinds, rings: 3, life: 0.3 });
      if (f >= -60 && f % 60 === 0 && f < 760) ring(40, Math.floor(f / 60) + 3);
      kit.pickCard(f, 170, 70, 0, [
        { type: 'passive', id: 'concentration', level: 1, evolves: 'blessedHammer' },
        { type: 'skill', id: 'holyShield', level: 6 },
        { type: 'passive', id: 'vigor', level: 5 },
      ]);
      const p = kit.player();
      // The chest lies a step south of him once he's picked; he walks onto it.
      if (f === 270) void kit.chest(10, 70);
      const chest = kit.game.world.pickups.find((c: any) => c.kind === 'chest');
      const evolved = kit.game.build.skills.some((s: any) => s.id === 'hammerOfZakarum');
      if (f >= 300 && chest && !chest.dead && !evolved) kit.steer(chest.x - p.x, chest.y - p.y);
      else kit.steer(0, 0);
      if (f >= 0 && evolved) kit.mark('evolved', f);
      const e = kit.marks.evolved;
      if (e !== undefined && f === e + 200) {
        void kit.dropAs(-90, -30, w.__unique);
        kit.mark('unique', f);
      }
    },
    frames: 860,
  },
  {
    // The Chaos Sanctuary: she's in the thick of the demons when her inventory opens over the fight, the cursor finds
    // Titan's Revenge in her hand (its box), and it closes; Lightning Fury's javelins burst into forks and Lightning
    // Strike's thrusts chain through the rings, her Valkyrie with her; a level-up taken. Lightning only (no Plague
    // Javelin), white on the Sanctuary's black floor.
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
      // Javelins thick in the air, as her gear's faster attacks would have them.
      kit.player().castSpeed *= 0.6;
      kit.tally({ kills: 3010, gold: 1290 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 170,
    step: (kit: any, f: number) => {
      const w = window as any;
      const kinds = ['megademon3', 'doomknight3'].filter((k) => kit.kinds.includes(k));
      const field = kinds.length ? kinds : kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [field[n % field.length]], rings: 1, life: 0.08 });
      if (f === -170) kit.surround({ count: 66, kinds: field, rings: 3, life: 0.08 });
      if (f >= -110 && f % 60 === 0 && f < 900) ring(24, Math.floor(f / 60) + 3);
      kit.steer(0, 0);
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
      if (f === 300) {
        kit.key('KeyI');
        kit.cursor(false);
        kit.mark('closed', f);
      }
      kit.pickCard(f, 560, 70, 1, [
        { type: 'skill', id: 'valkyrie', level: 7 },
        { type: 'passive', id: 'penetrate', level: 5 },
        { type: 'passive', id: 'criticalStrike', level: 5 },
      ]);
    },
    frames: 860,
  },
  {
    // The Arreat Plateau: rings of Minions close on the Barbarian and his War Cries ring out of him about once a second
    // (his cries as quick as a warcry build's gear makes them): each ring stops at their reach, stunned, and the next
    // cry cuts it down, Battle Orders and Battle Cry with them, the snow round him clear; a level-up takes War Cry on.
    name: 'barbarian',
    query: 'class=barbarian&god&t=1500&first=warCry',
    seed: 53,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 52, skills: { warCry: 7, battleCry: 6, battleOrders: 1, taunt: 4 }, passives: { ironSkin: 4, increasedSpeed: 3, naturalResistance: 3, vitality: 4, axeMastery: 3 }, xp: 0.7, might: 9 });
      await kit.dress({ seed: 403, minute: 25, bank: 3120, worn: ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1'], life: 0.84 });
      kit.player().castSpeed *= 0.28;
      kit.tally({ kills: 3870, gold: 1710 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
      // Out of the fir tree his run starts beside, onto open snow.
      kit.player().x += 520;
      kit.player().y -= 160;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const wanted = ['minion2', 'siegebeast3', 'minion1'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.1 });
      if (f === -150) kit.surround({ count: 90, kinds, rings: 3, life: 0.1 });
      if (f >= -90 && f % 75 === 0 && f < 700) ring(34, Math.floor(f / 55) + 3);
      kit.pickCard(f, 230, 70, 0, [
        { type: 'skill', id: 'warCry', level: 8 },
        { type: 'passive', id: 'ironSkin', level: 5 },
        { type: 'skill', id: 'battleCry', level: 7 },
      ]);
      kit.steer(0, 0);
    },
    frames: 720,
  },
  {
    // The same fight's end: the Stone of Jordan drops with its gold name, he walks onto it, his inventory opens and the
    // cursor finds it (its box), picks it up and puts it on his free ring finger. The inventory closes, a red portal
    // opens in the snow beside him, and he walks in.
    name: 'jordan',
    query: 'class=barbarian&god&t=1512&first=warCry',
    seed: 54,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 53, skills: { warCry: 8, battleCry: 6, battleOrders: 1, taunt: 4 }, passives: { ironSkin: 4, increasedSpeed: 3, naturalResistance: 3, vitality: 4, axeMastery: 3 }, xp: 0.18, might: 9 });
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
      // The fight's last rings go down to his War Cries; then a Siege Beast comes on alone, and where it falls the
      // Stone of Jordan drops, on open snow.
      if (f === -240) kit.surround({ count: 44, kinds, rings: 1, life: 0.1 });
      if (f === -130) kit.surround({ count: 30, kinds: [kinds[0]], rings: 1, life: 0.1 });
      if (f === -20) {
        const kind = kit.kinds.includes('siegebeast3') ? 'siegebeast3' : kinds[0];
        const e = kit.mods.enemies.spawnEnemy(kit.game.world, kind, p.x + 400, p.y + 40);
        // It lumbers in, and the first War Cry it walks into fells it out on the snow.
        e.life = e.maxLife *= 0.05;
        e.speed *= 0.45;
        w.__beast = e;
      }
      const beast = w.__beast;
      if (beast?.dead && kit.marks.drop === undefined) {
        void kit.dropAs(beast.x - p.x - 10, beast.y - p.y + 14, w.__unique).then((pickup: any) => (w.__drop = pickup));
        kit.mark('drop', f);
      }
      const item = w.__drop;
      const picked = kit.marks.picked;
      if (kit.marks.drop !== undefined && f >= kit.marks.drop + 50 && item && !item.dead) kit.steer(item.x - p.x, item.y - p.y);
      else if (!w.__portal) kit.steer(0, 0);
      if (item?.dead) kit.mark('picked', f);
      if (picked === undefined) return;
      // The inventory: the cursor comes onto the ring from the stats panel to its left (over no other item, whose
      // box would show), its box; it's picked up, carried to his free ring finger and put on, and its box shows there.
      const tile = () => [...document.querySelectorAll('#inventory .item.unique')].find((t: any) => t.getBoundingClientRect().width > 0);
      const slot = '[data-slot="ring2"]';
      if (f === picked + 16) {
        kit.key('KeyI');
        kit.mark('inventory', f);
      }
      if (f === picked + 24) {
        const box = tile()?.getBoundingClientRect();
        kit.pointer = box ? { x: box.left - 150, y: box.top + box.height / 2 + 6 } : { x: 860, y: 750 };
        w.__from = { ...kit.pointer };
        kit.cursor(true);
      }
      if (f > picked + 24 && f <= picked + 54) kit.glide(w.__from, tile(), (f - picked - 24) / 30);
      if (f === picked + 55) {
        kit.mouse(tile());
        kit.mark('box', f);
      }
      if (f === picked + 180) {
        w.__from = kit.mouse(tile(), { click: true });
        kit.mark('hand', f);
      }
      if (f > picked + 180 && f <= picked + 212) kit.glide(w.__from, slot, (f - picked - 180) / 32);
      if (f === picked + 216) {
        kit.mouse(slot, { click: true });
        kit.mark('worn', f);
      }
      // Worn: its box over the ring finger, a breath, and the inventory closes.
      if (f === picked + 222) kit.mouse(slot, { dy: 1 });
      if (f === picked + 286) {
        kit.key('KeyI');
        kit.cursor(false);
        kit.mark('closed', f);
      }
      const closed = kit.marks.closed;
      if (closed === undefined) return;
      // The red portal: it opens a few steps off, and he walks into it.
      if (f === closed + 40) {
        const { portal, audio } = kit.mods;
        w.__portal = new portal.Portal(kit.game.world, p.x + 190, p.y - 70);
        audio.play('portal.open');
        kit.mark('portal', f);
      }
      const gate = w.__portal;
      // The fight is over: no more cries out of him from here.
      if (gate) for (const s of kit.game.build.skills) s.cooldown = 99;
      if (gate && f >= kit.marks.portal + 75) {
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

/** The closing black: frames of it, and a sound log with one Hell Bovine's moo in the silence. */
const BLACK_FRAMES = 170;
const MOO_AT = 0.85;
function makeBlack() {
  const dir = join(out, 'black');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=black:s=1920x1080:r=60', '-frames:v', String(BLACK_FRAMES), '-start_number', '0', '-q:v', '2', join(dir, '%06d.jpg')]);
  const moo = { kind: 'sound', key: 'mon.hellbovine.neutral', file: 'sounds/monster/moo/neutral4.m4a', volume: 0.78, delay: 0, rule: { max: 1, gap: 0, jitter: 0 }, t: MOO_AT };
  writeFileSync(join(out, 'black.json'), JSON.stringify({ name: 'black', frames: BLACK_FRAMES, fps: 60, marks: {}, sounds: [moo] }));
}

/**
 * The cuts, hard, about a minute. The music: each act's own (Act III, IV, V), the Barbarian's Act V carried on into
 * the Stone of Jordan, fading out as he walks into the portal. Each cut's `still` is the frame its still is.
 */
type Shot = Cut & { still: number; title: string };

/** The cuts as the beats' marks place them (capture first): see the comments for what each holds. */
function placeCuts(): Shot[] {
  const marks = (beat: string) => JSON.parse(readFileSync(join(out, `${beat}.json`), 'utf8')).marks as Record<string, number>;
  const h = marks('hammerdin');
  const j = marks('javazon');
  const b = marks('barbarian');
  const s = marks('jordan');
  return [
    // The title fading in from black over its music (a quiet bar of it skipped), hard into the fight.
    { beat: 'title', from: 24, to: 190, musicFrom: 6, music: 2.5, still: 150, title: 'title' },
    // Cold open on the hammers already spiralling through the horde; the level-up and its pick; the chest and the
    // evolved hammers; the unique's gold name in the carnage.
    { beat: 'hammerdin', from: 20, to: h.unique + 110, musicFrom: 9, music: 1.5, still: h.evolved + 90, title: 'hammerdin-catacombs' },
    // A second of her fight, the inventory over it and Titan's Revenge's box, then the fight on and her level-up.
    { beat: 'javazon', from: j.inventory - 70, to: j.picked + 220, musicFrom: 10, music: 1.5, still: j.box + 60, title: 'javazon-titans-revenge' },
    // War Cry after War Cry through the rings, the level-up between them.
    { beat: 'barbarian', from: 30, to: b.picked + 290, musicFrom: 27, music: 1.5, still: b.picked + 120, title: 'warcry-barbarian-arreat-plateau' },
    // The Stone of Jordan: the drop, his step onto it, the inventory, its box, the hand, the ring finger; then the
    // portal and his walk into it, the music going with him, out to black.
    { beat: 'jordan', from: s.drop - 30, to: s.closed + 4, musicContinues: true, music: 2, still: s.box + 50, title: 'stone-of-jordan' },
    { beat: 'jordan', from: s.closed + 4, to: s.reached + 12, musicContinues: true, music: 2, musicFadeOut: 2.2, fadeOut: 26, still: s.portal + 60, title: 'red-portal' },
    { beat: 'black', from: 0, to: BLACK_FRAMES, volume: 2, still: 0, title: 'black' },
  ];
}

const command = args[0];
if (command === 'capture') {
  const only = opt('only', '').split(',').filter(Boolean);
  const browser = await launch({ port, width: 1920, height: 1080, scale: 1, gpu: !flag('swiftshader') });
  try {
    for (const beat of BEATS) {
      if (only.length && !only.includes(beat.name)) continue;
      // --query tries the beat somewhere else (another class, act or time) for a quick look.
      if (opt('query', '')) beat.query = opt('query', '');
      const started = Date.now();
      await captureBeat(browser, beat, base, out, { every: Number(opt('every', '1')), limit: Number(opt('limit', 'Infinity')), probe: opt('probe', '') ? readFileSync(opt('probe', ''), 'utf8') : '' });
      console.error(`[${beat.name}] captured in ${Math.round((Date.now() - started) / 1000)} s`);
    }
  } finally {
    await browser.close();
  }
} else if (command === 'mix') {
  makeBlack();
  await mixSoundtrack(out, placeCuts(), { fadeOut: 0.3 });
} else if (command === 'encode') {
  // 7 Mbit/s keeps the minute near 50 MB, within X's limits.
  await encode(out, placeCuts(), [{ file: 'd2-survivors-v4.mp4', maxrate: 7 }]);
} else if (command === 'stills') {
  placeCuts()
    .filter((cut) => cut.beat !== 'black')
    .forEach((cut, i) => {
      const file = join(out, `v4-still-${i + 1}-${cut.title}.jpg`);
      copyFileSync(join(out, cut.beat, `${String(cut.still).padStart(6, '0')}.jpg`), file);
      console.error(file);
    });
} else {
  console.error('usage: node tools/video/v4.ts capture|mix|encode|stills [options]');
  process.exit(1);
}
