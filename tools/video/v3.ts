/**
 * The third video (HOR-187): about 21 s at 1920×1080 and 60 fps in the desktop layout, v2's direction (one hero at the
 * centre, rings of monsters closing in from every side, hard cuts, each act's music carried across them) on what v1
 * and v2 left out. One Assassin's run in Act IV: a cold open on her traps, Blade Fury and Shadow Master carving the
 * circle on the Plains of Despair, with a level-up taken mid-horde; a chest evolving Lightning Sentry into Death
 * Sentry in the City of the Damned; a unique falling out of a fight, its D2 box, and her hand putting it on in the
 * inventory beside the world; and Diablo going down in the Chaos Sanctuary, out to black on the kill.
 *
 * Same tooling as showcase.ts: capture.ts frame by frame on the virtual clock, mix.ts's soundtrack, encode.ts.
 *
 * Usage (start `npx vite --port 5353` in this checkout first, with public/d2 in place):
 *   node tools/video/v3.ts capture --out <dir> [--only assassin,diablo] [--every 10] [--limit 120] [--probe file.js]
 *   node tools/video/v3.ts mix --out <dir>
 *   node tools/video/v3.ts encode --out <dir>
 *   node tools/video/v3.ts stills --out <dir>
 * --out (default: d2s-v3 in the system's temp folder) holds the frames (a few GB), the sound logs, soundtrack.wav, the
 * video and its stills (v3-still-*.jpg): keep it outside the repo, and delete the frames once encoded. Also --url
 * (default http://localhost:5353/) and --port (Chrome's debugging port, default 16300).
 */
import { copyFileSync, readFileSync } from 'node:fs';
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
const out = opt('out', join(tmpdir(), 'd2s-v3'));
const base = opt('url', 'http://localhost:5353/');
const port = Number(opt('port', '16300'));

/** The run is up and its monsters' art is in. */
const playing = (kit: any) => kit.game.state === 'playing' && !!kit.game.world && kit.monstersIn();

// One Assassin through Act IV. Each scene's level, life, experience, kills and gold are a run's there (the v2 pace:
// level 45 at 21:10); she wears the same gear in each (kit.dress, one seed), Magefist once she has put it on. Her
// build: Lightning Sentry (Death Sentry once the chest evolves it), Blade Fury, Shadow Master, Mind Blast, Dragon
// Talon and Cloak of Shadows, with the passives that brought them.
const BEATS: Beat[] = [
  {
    // The cold open, Act IV's Plains of Despair: rings of Venom Lords, Oblivion Knights and Vile Mothers close in from
    // every side and her sentries' lightning, Blade Fury's blades and the Shadow Master carve the circle round her; a
    // level-up mid-horde, its cards up for a moment and one picked.
    name: 'assassin',
    query: 'class=assassin&god&t=1150&first=lightningSentry',
    seed: 41,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 42, skills: { lightningSentry: 1, bladeFury: 1, shadowMaster: 1, mindBlast: 1, dragonTalon: 7, cloakOfShadows: 6 }, passives: { fcr: 3, quickness: 5, weaponBlock: 3, fade: 3, clawMastery: 2 }, xp: 0.9, might: 5 });
      await kit.dress({ seed: 187, minute: 20, bank: 2715, classWeapon: true, life: 0.8 });
      kit.tally({ kills: 2790, gold: 1760 });
      for (let i = 0; i < 100 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 170,
    step: (kit: any, f: number) => {
      const wanted = ['megademon3', 'doomknight1', 'vilemother1'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.2 });
      if (f === -170) kit.surround({ count: 110, kinds, rings: 3, life: 0.2 });
      if (f >= -90 && f % 60 === 0 && f < 360) ring(44, Math.floor(f / 60) + 3);
      if (f === 170) {
        kit.levelUp([
          { type: 'skill', id: 'dragonTalon', level: 8 },
          { type: 'passive', id: 'fade', level: 4 },
          { type: 'skill', id: 'cloakOfShadows', level: 7 },
        ]);
        kit.mark('cards', f);
      }
      if (f === 218) {
        kit.key('Digit1');
        kit.mark('picked', f);
      }
      kit.steer(0, 0);
    },
    frames: 360,
  },
  {
    // The City of the Damned: she steps onto a chest mid-horde and it evolves Lightning Sentry into Death Sentry, whose
    // lightning and corpse blasts take over at once.
    name: 'evolution',
    query: 'class=assassin&god&t=1225&first=lightningSentry',
    seed: 42,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 44, skills: { lightningSentry: 1, bladeFury: 1, shadowMaster: 1, mindBlast: 1, dragonTalon: 8, cloakOfShadows: 7 }, passives: { fcr: 4, quickness: 5, weaponBlock: 3, fade: 4, clawMastery: 3 }, xp: 0.7, might: 5 });
      await kit.dress({ seed: 187, minute: 20, bank: 2715, classWeapon: true, life: 0.8 });
      kit.tally({ kills: 2950, gold: 1835 });
      // Death Sentry's art too: the game loads an evolution's once it's ready, for the chest.
      for (let i = 0; i < 150 && !(kit.skillsReady() && kit.game.classArt.ready('deathSentry')); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const wanted = ['vilemother1', 'vilechild1', 'batdemon5'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.2 });
      if (f === -150) kit.surround({ count: 70, kinds, rings: 3, life: 0.2 });
      if (f >= -60 && f % 75 === 0 && f < 400) ring(28, Math.floor(f / 75) + 3);
      // The chest lies a step south of her; she walks onto it.
      if (f === -40) void kit.chest(0, 64);
      const chest = kit.game.world.pickups.find((p: any) => p.kind === 'chest');
      if (f >= 80 && chest && !chest.dead) kit.steer(chest.x - kit.player().x, chest.y - kit.player().y);
      else kit.steer(0, 0);
      if (f >= 0 && kit.game.build.skills.some((s: any) => s.id === 'deathSentry')) kit.mark('evolved', f);
    },
    frames: 400,
  },
  {
    // The Chaos Sanctuary: a unique falls out of the fight with its sound and gold name; she walks over it, the
    // inventory opens beside the world, the mouse finds it (its D2 box), picks it up and puts it on her empty gloves.
    name: 'unique',
    query: 'class=assassin&god&t=1330&first=deathSentry',
    seed: 43,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 45, skills: { deathSentry: 1, bladeFury: 1, shadowMaster: 1, mindBlast: 1, dragonTalon: 8, cloakOfShadows: 7 }, passives: { fcr: 4, quickness: 5, weaponBlock: 4, fade: 4, clawMastery: 3 }, xp: 0.45, might: 5 });
      await kit.dress({ seed: 187, minute: 20, bank: 2715, classWeapon: true, life: 0.85 });
      kit.tally({ kills: 3140, gold: 1930 });
      for (let i = 0; i < 100 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
      (window as any).__unique = await kit.unique('Magefist', 22);
    },
    lead: 200,
    step: (kit: any, f: number) => {
      const w = window as any;
      const kinds = kit.kinds;
      const p = kit.player();
      // The last of a pack going down as it drops.
      if (f === -200) kit.surround({ count: 70, kinds, rings: 2, life: 0.3 });
      if (f === 0) void kit.dropAs(70, 40, w.__unique).then((pickup: any) => (w.__drop = pickup));
      const item = w.__drop;
      if (f >= 36 && item && !item.dead) kit.steer(item.x - p.x, item.y - p.y);
      else kit.steer(0, 0);
      if (item?.dead) kit.mark('picked', f);
      const picked = kit.marks.picked;
      if (picked === undefined) return;
      if (f === picked + 14) {
        kit.key('KeyI');
        kit.mark('inventory', f);
      }
      const tile = () => [...document.querySelectorAll('#inventory .item.unique')].find((t: any) => t.getBoundingClientRect().width > 0);
      // The mouse comes onto it from the grid's empty corner (over nothing else, whose box would show): its box.
      if (f >= picked + 22 && f < picked + 34) kit.glide({ x: 1470, y: 740 }, tile(), (f - picked - 22) / 11);
      if (f === picked + 34) kit.mark('box', f);
      if (f === picked + 92) {
        w.__from = kit.mouse(tile(), { click: true });
        kit.mark('hand', f);
      }
      if (f > picked + 92 && f <= picked + 114) kit.glide(w.__from, '[data-slot="gloves"]', (f - picked - 92) / 22);
      if (f === picked + 118) {
        kit.mouse('[data-slot="gloves"]', { click: true });
        kit.mark('worn', f);
      }
    },
    frames: 340,
  },
  {
    // Diablo in the Chaos Sanctuary, his ring of demons round him and his own music; he goes down.
    name: 'diablo',
    query: 'class=assassin&god&t=1425&first=deathSentry',
    seed: 44,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 48, skills: { deathSentry: 1, bladeFury: 1, shadowMaster: 1, mindBlast: 1, dragonTalon: 8, cloakOfShadows: 8 }, passives: { fcr: 5, quickness: 5, weaponBlock: 4, fade: 4, clawMastery: 4 }, xp: 0.3, might: 6 });
      await kit.dress({ seed: 187, minute: 20, bank: 2715, classWeapon: true });
      // The Magefist she put on in the Sanctuary.
      kit.game.save.equippedByClass.assassin.gloves = await kit.unique('Magefist', 22);
      kit.game.refreshGear();
      kit.player().life = Math.round(kit.player().maxLife * 0.8);
      kit.tally({ kills: 3480, gold: 2065 });
      document.getElementById('act-card')?.classList.add('hidden');
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.game.hud.clearNotices();
      kit.game.world.time = kit.game.world.actStart + 357.5;
    },
    lead: 100,
    step: (kit: any, f: number) => {
      const world = kit.game.world;
      const boss = world.actBoss;
      const p = kit.player();
      // His ring's demons fall to the build rather than standing round him all fight.
      for (const e of world.enemies) if (!e.dead && e.rank === 'normal' && e.maxLife > 900) e.life = e.maxLife = 900;
      if (boss) kit.mark('boss', f);
      if (boss && !boss.dead) {
        const d = Math.hypot(boss.x - p.x, boss.y - p.y);
        if (d < 260) kit.mark('near', f);
        if (kit.marks.near !== undefined && f - kit.marks.near === 200) boss.life = Math.min(boss.life, boss.maxLife * 0.03);
        kit.steer(d > 200 ? boss.x - p.x : 0, d > 200 ? boss.y - p.y : 0);
      } else kit.steer(0, 0);
      if (boss?.dead) kit.mark('dead', f);
    },
    frames: 560,
  },
];

/**
 * The cuts, hard, about 21 s. The music: Act IV's, carried across the cuts (it doesn't start over each scene), then
 * Diablo's own as he comes. Each cut's `still` is the frame its still is.
 */
const CUTS: (Cut & { still: number; title: string })[] = [
  { beat: 'assassin', from: 0, to: 300, music: 1.6, still: 60, title: 'assassin-plains-of-despair' },
  { beat: 'evolution', from: 0, to: 260, musicContinues: true, music: 1.6, still: 0, title: 'death-sentry-evolves' },
  { beat: 'unique', from: 0, to: 260, musicContinues: true, music: 1.6, still: 0, title: 'unique-magefist' },
  { beat: 'diablo', from: 0, to: 400, fadeOut: 30, music: 1.6, still: 0, title: 'diablo-falls' },
];

/** The cuts as the beats' marks place them (capture first): see the comments for what each holds. */
function placeCuts() {
  const marks = (beat: string) => JSON.parse(readFileSync(join(out, `${beat}.json`), 'utf8')).marks as Record<string, number>;
  const a = marks('assassin');
  // The ring already closing on the first frame; the cards up for most of a second, the pick, the carving resumed.
  CUTS[0].from = 10;
  CUTS[0].to = a.picked + 130;
  CUTS[0].still = 80;
  const e = marks('evolution');
  // A second of Lightning Sentry, the chest and its toast, then Death Sentry.
  CUTS[1].from = Math.max(0, e.evolved - 60);
  CUTS[1].to = e.evolved + 200;
  CUTS[1].still = e.evolved + 40;
  const u = marks('unique');
  // The drop, her step onto it, the inventory, its box, her hand, the slot; a breath on it worn.
  CUTS[2].from = 0;
  CUTS[2].to = u.worn + 36;
  CUTS[2].still = u.box + 30;
  const d = marks('diablo');
  // His music, "Diablo has come" over him, the fight, his fall and his spirit tearing out of him; out to black.
  CUTS[3].from = Math.max(0, d.dead - 250);
  CUTS[3].to = d.dead + 140;
  CUTS[3].still = d.dead + 60;
  return CUTS;
}

const command = args[0];
if (command === 'capture') {
  const only = opt('only', '').split(',').filter(Boolean);
  const browser = await launch({ port, width: 1920, height: 1080, scale: 1, gpu: !flag('swiftshader') });
  try {
    for (const beat of BEATS) {
      if (only.length && !only.includes(beat.name)) continue;
      const started = Date.now();
      await captureBeat(browser, beat, base, out, { every: Number(opt('every', '1')), limit: Number(opt('limit', 'Infinity')), probe: opt('probe', '') ? readFileSync(opt('probe', ''), 'utf8') : '' });
      console.error(`[${beat.name}] captured in ${Math.round((Date.now() - started) / 1000)} s`);
    }
  } finally {
    await browser.close();
  }
} else if (command === 'mix') {
  await mixSoundtrack(out, placeCuts(), { fadeOut: 0.5 });
} else if (command === 'encode') {
  // 9 Mbit/s keeps the 21 s cut under a 28 MB preview cap.
  await encode(out, placeCuts(), [{ file: 'd2-survivors-v3.mp4', maxrate: 9 }]);
} else if (command === 'stills') {
  placeCuts().forEach((cut, i) => {
    const file = join(out, `v3-still-${i + 1}-${cut.title}.jpg`);
    copyFileSync(join(out, cut.beat, `${String(cut.still).padStart(6, '0')}.jpg`), file);
    console.error(file);
  });
} else {
  console.error('usage: node tools/video/v3.ts capture|mix|encode|stills [options]');
  process.exit(1);
}
