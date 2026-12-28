/**
 * The gameplay showcase for social media (HOR-187): about 53 s of the game at 1920×1080 and 60 fps, with its own
 * music and sound and nothing laid over it. Each beat is a scripted stretch of the dev build captured frame by frame
 * (capture.ts); the soundtrack is rebuilt from what the game asked to hear (mix.ts); ffmpeg cuts it together (encode.ts).
 *
 * Version 2: the title and the campfire, then one hero a scene, each with a showpiece build in an act of its own, the
 * horde closing in from every side in rings while the build carves a circle round the hero (Vampire Survivors' moment);
 * four level-ups along the way, cards up for 0.8 s and one picked with its key; then Baal falls. The hero's level, life,
 * experience, kills and gold are set to what a run would have there (kit.grant, kit.tally).
 *
 * Usage (start `npx vite --port 5350` in this checkout first, with public/d2 in place):
 *   node tools/video/showcase.ts capture --out <dir> [--only title,campfire] [--every 10] [--limit 120] [--swiftshader]
 *     [--probe file.js]
 *   node tools/video/showcase.ts mix --out <dir> [--only title,campfire]
 *   node tools/video/showcase.ts encode --out <dir> [--square | --square-only]
 * --out (default: d2s-showcase in the system's temp folder) holds the frames (about 4 GB at full length), the sound
 * logs, soundtrack.wav and the videos: keep it outside the repo, and delete the frames once encoded. Also --url http://localhost:5350/ and --port 15300 (Chrome's debugging port).
 * --every and --limit capture a quick look (one frame in so many, the first so many); --probe prints a page expression
 * after each beat. Chrome renders on the GPU (Metal); --swiftshader falls back to software.
 */
import { readFileSync } from 'node:fs';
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
const out = opt('out', join(tmpdir(), 'd2s-showcase'));
const base = opt('url', 'http://localhost:5350/');
const port = Number(opt('port', '15300'));

/** The run is up and its monsters' art is in. */
const playing = (kit: any) => kit.game.state === 'playing' && !!kit.game.world && kit.monstersIn();

const BEATS: Beat[] = [
  {
    // The title: the burning DIABLO II logo and SURVIVORS, fading in from black over its music.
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
    // The campfire: the Sorceress lit, then stepping out into the firelight.
    name: 'campfire',
    query: '',
    seed: 2,
    ready: (kit: any) => !!kit.game.frontend?.open,
    setup: async (kit: any) => {
      localStorage.setItem('d2-survivors/class/v1', 'sorceress');
      kit.game.frontend.context.nav.heroSelect();
      await new Promise((r) => setTimeout(r, 3000));
    },
    lead: 20,
    step: (kit: any, f: number) => {
      // Space picks the lit hero; Enter (START's key) waits for a pick (HOR-507).
      if (f === 45) kit.key('Space');
    },
    frames: 240,
  },
  {
    // The Sorceress in Act I's Tamoe Highland: rings of Dark Ones, Goatmen and Dark Stalkers closing in from every
    // side, Fire Ball, Nova, Charged Bolt, Static Field and Lightning carving a clear circle round her; a level-up
    // (Nova 5 with its Thunder Storm line, Enchant's "Evolves Fire Ball into Meteor") taken mid-horde.
    name: 'sorceress',
    query: 'class=sorceress&god&t=262&first=fireBall',
    seed: 11,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 17, skills: { fireBall: 1, nova: 4, chargedBolt: 6, staticField: 3, lightning: 1 }, passives: { warmth: 3, fireMastery: 2, fcr: 1 }, life: 0.9, xp: 0.55, might: 3 });
      kit.tally({ kills: 486, gold: 212 });
      for (let i = 0; i < 100 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const wanted = ['fallen4', 'goatman3', 'corruptrogue3'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.4 });
      if (f === -150) kit.surround({ count: 90, kinds, rings: 3, life: 0.4 });
      if (f >= 0 && f % 75 === 0 && f < 480) ring(40, f / 75);
      if (f === 200) {
        kit.levelUp([
          { type: 'skill', id: 'nova', level: 5 },
          { type: 'passive', id: 'enchant', level: 1, evolves: 'fireBall' },
          { type: 'passive', id: 'warmth', level: 4 },
        ]);
        kit.mark('cards', f);
      }
      if (f === 248) {
        kit.key('Digit1');
        kit.mark('picked', f);
      }
      kit.steer(0, 0);
    },
    frames: 540,
  },
  {
    // The Necromancer in Act II's Lost City: Revive's army (skeletons, and the slain rising pale), Skeletal Mages, Bone
    // Spear and Corpse Explosion through rings of Plague Bearers and Marauders; a level-up whose Bone Armor card reads
    // "Ready: a chest evolves Bone Spear into Bone Spirit".
    name: 'necromancer',
    query: 'class=necromancer&god&t=562&first=revive',
    seed: 12,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 31, skills: { revive: 1, corpseExplosion: 6, boneSpear: 1, amplifyDamage: 4, raiseSkeletalMage: 6, clayGolem: 4 }, passives: { skeletonMastery: 5, boneWall: 3, boneArmor: 2 }, life: 0.85, xp: 0.5, might: 6 });
      kit.tally({ kills: 1310, gold: 512 });
      for (let i = 0; i < 100 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 420,
    step: (kit: any, f: number) => {
      const wanted = ['zombie5', 'sandraider2'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.4 });
      if (f === -420) kit.surround({ count: 70, kinds, rings: 2, life: 0.4 });
      if (f >= -300 && f % 75 === 0 && f < 480) ring(30, Math.floor(f / 75) + 8);
      if (f === 220) {
        kit.levelUp([
          { type: 'skill', id: 'corpseExplosion', level: 7 },
          { type: 'passive', id: 'boneArmor', level: 3, evolves: 'boneSpear' },
          { type: 'skill', id: 'raiseSkeletalMage', level: 7 },
        ]);
        kit.mark('cards', f);
      }
      if (f === 268) {
        kit.key('Digit1');
        kit.mark('picked', f);
      }
      kit.steer(0, 0);
    },
    frames: 540,
  },
  {
    // The Paladin in Act III's Kurast Bazaar: Blessed Hammers spiralling out under Concentration and Holy Shock, Zeal
    // and Holy Shield, through rings of Zealots.
    name: 'paladin',
    query: 'class=paladin&god&t=932&first=blessedHammer',
    seed: 13,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 38, skills: { blessedHammer: 8, zeal: 6, holyShield: 4, smite: 3, sacrifice: 3 }, passives: { concentration: 4, holyShock: 3, vigor: 3, might: 2 }, life: 0.9, xp: 0.3, might: 9 });
      kit.tally({ kills: 2240, gold: 860 });
      for (let i = 0; i < 100 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const wanted = ['zealot1', 'zealot2'].filter((k) => kit.kinds.includes(k));
      const kinds = wanted.length ? wanted : kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.3 });
      if (f === -150) kit.surround({ count: 90, kinds, rings: 3, life: 0.3 });
      if (f >= 0 && f % 75 === 0 && f < 440) ring(40, f / 75);
      kit.steer(0, 0);
    },
    frames: 480,
  },
  {
    // The Amazon on Act IV's River of Flame: Lightning Fury, Strafe and Guided Arrow; a level-up whose card says
    // Guided Arrow is ready to evolve into Widowmaker.
    name: 'amazon',
    query: 'class=amazon&god&t=1272&first=lightningFury',
    seed: 14,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 45, skills: { lightningFury: 1, strafe: 1, guidedArrow: 7, immolationArrow: 1, valkyrie: 4, chargedStrike: 1 }, passives: { pierce: 3, penetrate: 4, criticalStrike: 5, dopplezon: 3, dodge: 2 }, life: 0.85, xp: 0.75, might: 4 });
      kit.player().castSpeed *= 0.75;
      kit.tally({ kills: 2960, gold: 1240 });
      for (let i = 0; i < 100 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const kinds = kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.3 });
      if (f === -150) kit.surround({ count: 60, kinds, rings: 3, life: 0.3 });
      if (f >= 0 && f % 75 === 0 && f < 440) ring(32, f / 75);
      if (f === 230) {
        kit.levelUp([
          { type: 'passive', id: 'pierce', level: 4 },
          { type: 'skill', id: 'guidedArrow', level: 8 },
          { type: 'skill', id: 'valkyrie', level: 5 },
        ]);
        kit.mark('cards', f);
      }
      if (f === 278) {
        kit.key('Digit2');
        kit.mark('picked', f);
      }
      kit.steer(0, 0);
    },
    frames: 480,
  },
  {
    // The Barbarian in Act V's Bloody Foothills: Whirlwind, Frenzy, Lacerator's axes and War Cry through rings of the
    // Enslaved.
    name: 'barbarian',
    query: 'class=barbarian&god&t=1456&first=whirlwind',
    seed: 15,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 52, skills: { whirlwind: 8, frenzy: 1, warCry: 7, battleOrders: 1, leapAttack: 1, whirlingAxes: 1 }, passives: { increasedSpeed: 5, ironSkin: 4, axeMastery: 4, vitality: 3, throwingMastery: 3 }, life: 0.8, xp: 0.6, might: 6 });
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
        kit.mark('cards', f);
      }
      if (f === 228) {
        kit.key('Digit2');
        kit.mark('picked', f);
      }
      kit.steer(0, 0);
    },
    frames: 480,
  },
  {
    // The Druid on Act V's Glacial Trail: Armageddon's fire raining and Hurricane's winds round him, his Grizzly and
    // Ravens, through the Reanimated Horde.
    name: 'druid',
    query: 'class=druid&god&t=1602&first=armageddon',
    seed: 16,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({ level: 57, skills: { armageddon: 1, hurricane: 1, summonGrizzly: 1, moltenBoulder: 1, raven: 6, oakSage: 5 }, passives: { cycloneArmor: 5, fireClaws: 4, ravenlore: 4, fcr: 3, spiritKeeper: 2 }, life: 0.85, xp: 0.4, might: 4 });
      kit.tally({ kills: 4410, gold: 1930 });
      for (let i = 0; i < 100 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 200,
    step: (kit: any, f: number) => {
      const kinds = kit.kinds;
      const ring = (count: number, n: number) => kit.surround({ count, kinds: [kinds[n % kinds.length]], rings: 1, life: 0.3 });
      if (f === -200) kit.surround({ count: 100, kinds, rings: 3, life: 0.3 });
      if (f >= -100 && f % 60 === 0 && f < 300) ring(44, Math.floor(f / 60) + 4);
      kit.steer(0, 0);
    },
    frames: 330,
  },
  {
    // Baal on his throne, going down; then "Baal has been slain" with its pentagrams.
    name: 'baal',
    query: 'class=sorceress&god&t=1790&first=meteor',
    seed: 6,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      // A late Sorceress: her evolutions that hit hardest, maxed masteries; a full run's tallies.
      await kit.grant({ level: 63, skills: { meteor: 1, blizzard: 1, chainLightning: 1, hydra: 8, thunderStorm: 1, fireWall: 1 }, passives: { fireMastery: 5, coldMastery: 5, lightningMastery: 5, warmth: 5, enchant: 5, energyShield: 5 }, life: 0.8, xp: 0.35, might: 6 });
      kit.player().treeSkills = [4, 4, 4];
      kit.tally({ kills: 4720, gold: 2260 });
      // The act's title card from the page's start, which names the act's first area, not the Throne.
      document.getElementById('act-card')?.classList.add('hidden');
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      kit.game.world.time = kit.game.world.actStart + 357;
      // His last wave's minions (22,000 life each) would stand round him all fight: a few, that fall to the build.
      let kept = 0;
      for (const e of kit.game.world.enemies) {
        if (e.dead || e.rank !== 'normal') continue;
        if (kept++ < 24) e.life = e.maxLife = 700;
        else {
          e.dead = true;
          e.sprite.destroy();
        }
      }
    },
    step: (kit: any, f: number) => {
      const boss = kit.game.world.actBoss;
      const p = kit.player();
      for (const e of kit.game.world.enemies) if (!e.dead && e.rank === 'normal' && e.maxLife > 700) e.life = e.maxLife = 700;
      if (boss) kit.mark('boss', f);
      if (boss && !boss.dead) {
        const d = Math.hypot(boss.x - p.x, boss.y - p.y);
        if (d < 260) kit.mark('near', f);
        // Once he's in the thick of it, the build finishes him.
        if (kit.marks.near !== undefined && f - kit.marks.near === 90) boss.life = Math.min(boss.life, boss.maxLife * 0.04);
        kit.steer(d > 220 ? boss.x - p.x : 0, d > 220 ? boss.y - p.y : 0);
      } else kit.steer(0, 0);
      if (boss?.dead) kit.mark('dead', f);
      if (kit.game.state === 'dead') kit.mark('victory', f);
    },
    frames: 760,
  },
];

// The music sits higher than the game's own mix (its sounds would bury it), more so over the quiet menus. Hard cuts
// between the heroes, each act's music crossfading into the next's; the Druid's Act V carries on the Barbarian's.
const CUTS: Cut[] = [
  { beat: 'title', from: 24, to: 190, musicFrom: 6, music: 2.5 },
  { beat: 'campfire', from: 45, to: 212, musicContinues: true, music: 2.5 },
  { beat: 'sorceress', from: 20, to: 500, music: 1.6 },
  { beat: 'necromancer', from: 20, to: 480, music: 3.2 },
  { beat: 'paladin', from: 30, to: 420, music: 1.6 },
  { beat: 'amazon', from: 40, to: 460, music: 1.6 },
  { beat: 'barbarian', from: 20, to: 440, music: 2 },
  { beat: 'druid', from: 30, to: 300, musicContinues: true, music: 3 },
  { beat: 'baal', from: 240, to: 700, fadeOut: 40, musicFrom: 30, music: 1.6 },
];

/**
 * The square crop's left edge, frame by frame: the hero centred (420), except while a level-up's cards are up, when
 * it moves left (240) so the cards are whole (the beats' `cards` and `picked` marks).
 */
function squareCrop() {
  const spans: string[] = [];
  let at = 0;
  for (const cut of CUTS) {
    const { marks } = JSON.parse(readFileSync(join(out, `${cut.beat}.json`), 'utf8'));
    if (marks.cards !== undefined && marks.picked !== undefined) spans.push(`between(n,${at + marks.cards - cut.from},${at + marks.picked - cut.from})`);
    at += cut.to - cut.from;
  }
  return `crop=1080:1080:'${spans.length ? `if(${spans.join('+')},240,420)` : '420'}':0`;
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
  await mixSoundtrack(out, CUTS.filter((c) => !opt('only', '') || opt('only', '').split(',').includes(c.beat)));
} else if (command === 'encode') {
  // 6 Mbit/s keeps the 53 s cut near 41 MB, under X's limits with room to spare.
  await encode(out, CUTS, [
    ...(flag('square-only') ? [] : [{ file: 'd2-survivors-showcase-v2.mp4', maxrate: 6 }]),
    // A square crop for feeds: the hero stays centred, the orbs go; the level-up cards stay whole.
    ...(flag('square') || flag('square-only') ? [{ file: 'd2-survivors-showcase-v2-square.mp4', filter: squareCrop(), maxrate: 5 }] : []),
  ]);
} else {
  console.error('usage: node tools/video/showcase.ts capture|mix|encode [options]');
  process.exit(1);
}
