/**
 * The sixth video (HOR-480), 16:9 like cows.ts's (HOR-382), with nothing laid over the game: into the dark, and what
 * shipped since the Cow Level. It opens cold on the busiest two seconds of a Sorceress's fire in the Chaos Sanctuary
 * (found as cows.ts finds its own). Then D2's lighting (20261016.14): Act IV is dark but for the hero's light, and her
 * Blaze, Fire Balls, Meteors and Hydras light the River of Flame round her as she kites its horde. Out in the Lost
 * City's sun, a Barbarian with a weapon in each hand (20261016.8), seen close as he swings both, whirlwinds through its
 * horde wherever he's steered (20261016.5).
 * In the Chaos Sanctuary an Assassin, a claw in each hand and her traps' fire lighting the dark, meets Diablo; he
 * falls and drops D2's golden chest, glowing among the monsters that come on again (20261016.14); the act's portal
 * opens and waits while she picks up the floor, his drops and the chest (20261016.27), then she walks in, and Act V's
 * daylight comes up round her. Black, and a Hell Bovine pops up on a moo and holds (cow.html, as v5 and cows.ts end).
 *
 * Every hero is a Nightmare run with its 8/8 build (?slots=8), god mode, and a build that holds no base skill with its
 * catalyst, but for the Assassin's Wake of Fire Sentry, which Diablo's chest evolves (its toast says so). The packs come
 * in from ahead and the sides of where the hero runs (kit.pack), and the heroes kite (pagekit.ts kit.kite) all through.
 *
 * Same tooling as cows.ts: capture.ts frame by frame on the virtual clock, mix.ts's soundtrack from the game's own
 * sounds, encode.ts.
 *
 * Usage (start `npx vite --port 23800` in this checkout first, with public/d2 in place):
 *   node tools/video/v6.ts capture --out <dir> [--only cold,light,barb,diablo,cow] [--every 10] [--limit 120] [--probe file.js]
 *   node tools/video/v6.ts mix --out <dir>
 *   node tools/video/v6.ts encode --out <dir>
 *   node tools/video/v6.ts sheet --out <dir>
 *   node tools/video/v6.ts deliver --out <dir> --to <dir>
 * --out (default: d2s-v6 in the system's temp folder) holds the frames (several GB), the sound logs, soundtrack.wav,
 * the videos (d2-survivors-v6.mp4, and -small.mp4 under 30 MB) and the contact sheet (-sheet.jpg): keep it outside the
 * repo, and delete the frames once encoded. `deliver` copies the two videos and the sheet to --to. Also --url (default
 * http://localhost:23800/) and --port (Chrome's debugging port, default 23810).
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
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
const out = opt('out', join(tmpdir(), 'd2s-v6'));
const base = opt('url', 'http://localhost:23800/');
const port = Number(opt('port', '23810'));
const VIDEO = 'd2-survivors-v6.mp4';

/** The run is up and its monsters' art is in. */
const playing = (kit: any) => kit.game.state === 'playing' && !!kit.game.world && kit.monstersIn();

/**
 * In the page, in setup: the kinds a beat's packs are made of. The field's that walk up to the hero (kit.meleeKinds),
 * else the field's, else the act's phase's own (their art is what's loaded), `prefer` first where they're among them.
 */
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

/**
 * In the page, each frame of a beat whose busiest two seconds may open the video: how busy the screen is (monsters on
 * it, and twice its missiles, projectiles and fires), and on frame `last` the busiest 120-frame window that starts by
 * `latest`, marked 'cold'.
 */
const busy = (kit: any, f: number, last: number, latest: number) => {
  const w = window as any;
  const world = kit.game.world;
  const p = kit.player();
  const { halfW, halfH } = world.view;
  const near = (o: any) => Math.abs(o.x - p.x) < halfW && Math.abs(o.y - p.y) < halfH;
  const herd = world.enemies.filter((e: any) => !e.dead && e.rank !== 'breakable' && near(e)).length;
  const lit = [...(world.missiles ?? []), ...(world.projectiles ?? []), ...(world.zones ?? [])].filter((m: any) => !m.dead && near(m)).length;
  if (f >= 0) (w.__busy ??= [])[f] = herd + 2 * lit;
  if (f !== last) return;
  let best = 0;
  let top = -1;
  for (let s = 0; s <= latest; s += 5) {
    let sum = 0;
    for (let i = s; i < s + 120; i++) sum += w.__busy[i] ?? 0;
    if (sum > top) [best, top] = [s, sum];
  }
  kit.mark('cold', best);
  kit.mark('coldScore', Math.round(top / 120));
};

/**
 * The Sorceress (window.__SORCERESS in the page): the cold open's full storm (the fire line's evolutions, Hydra and
 * Inferno, Chain Lightning, Frozen Orb and Nova), and the River of Flame's fewer fires (`light`), so the dark between
 * them shows: Blaze's trail behind her as she runs, Fire Balls, Meteors, Hydras and a Frozen Orb's cold blue.
 */
const SORCERESS = {
  level: 66,
  skills: { meteor: 1, fireWall: 1, fireBall: 1, hydra: 6, inferno: 6, chainLightning: 1, frozenOrb: 1, nova: 4 },
  light: { blaze: 5, fireBall: 1, meteor: 1, hydra: 4, frozenOrb: 1 },
  passives: { fireMastery: 4, warmth: 3, lightningMastery: 3, coldMastery: 3, fcr: 4, frw: 3, energyShield: 3, telekinesis: 2 },
  xp: 0.42,
  might: 6,
};

const BEATS: Beat[] = [
  {
    // The cold open: the Chaos Sanctuary at its busiest, the Sorceress deep in its Venom Lords and Doom Knights, her
    // Meteors, Fire Walls, Hydras and Infernos burning through them and lighting the dark. The busiest two seconds are
    // marked 'cold'.
    name: 'cold',
    query: 'class=sorceress&difficulty=nightmare&god&t=1370&slots=8&first=meteor',
    seed: 71,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant((window as any).__SORCERESS);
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
      if (f >= -130 && f % 30 === 0 && f < 300) {
        const n = Math.floor(f / 30) + 8;
        kit.pack({ count: 14, angle: heading + sides[n % sides.length], spread: 1.4, kinds: [w.__kinds[n % w.__kinds.length]], life: 0.5 });
      }
      w.__busyFrame(kit, f, 299, 170);
      kit.kite({ keep: 70, margin: 60, turn: f === -150 ? 1 : f === 150 ? -1 : undefined });
    },
    frames: 300,
  },
  {
    // D2's lighting: the River of Flame, dark but for her own light, and her fires lighting it up round her as she
    // kites its Urdars, Pit Lords and Abyss Knights in arcs: Blaze burning behind her, Fire Balls bursting, Meteors
    // crashing and burning, Hydras, each a light on the floor, and a Frozen Orb's blue.
    name: 'light',
    query: 'class=sorceress&difficulty=nightmare&god&t=1275&slots=8&first=blaze',
    seed: 72,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      const sorceress = (window as any).__SORCERESS;
      await kit.grant({ ...sorceress, skills: sorceress.light, xp: 0.18 });
      await kit.dress({ seed: 601, minute: 30, bank: 4480, worn: ['weapon', 'shield', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      kit.tally({ kills: 3510, gold: 1690 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      (window as any).__kinds = await (window as any).__packKinds(kit, ['megademon2', 'blunderbore4', 'doomknight2']);
      kit.hush({ clear: true });
      // Her spells held for the first moments, so the cut opens on the dark and her light alone, then the fires come.
      kit.game.build.skills.forEach((s: any, i: number) => (s.cooldown = 1.6 + i * 0.22));
      kit.player().pickupRadius = 300;
    },
    lead: 60,
    step: (kit: any, f: number) => {
      const w = window as any;
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -60) kit.surround({ count: 30, kinds: w.__kinds, rings: 2, life: 0.6 });
      const sides = [0.3, -1.1, 1.2, -0.4, 2.0, -1.9, 0.8];
      if (f >= -40 && f % 40 === 0 && f < 600) {
        const n = Math.floor(f / 40) + 8;
        kit.pack({ count: 12, angle: heading + sides[n % sides.length], spread: 1.3, kinds: [w.__kinds[n % w.__kinds.length]], life: 0.6 });
      }
      kit.kite({ keep: 90, margin: 70, turn: f === -60 ? -1 : f === 280 ? 1 : undefined });
    },
    frames: 470,
  },
  {
    // A Barbarian with a weapon in each hand (Rakescar and Griswold's Edge), out of the dark into the Lost City's sun:
    // he whirlwinds through its Marauders, Plague Bearers and Night Tigers wherever he's steered, cutting through one
    // pack and on into the next, his blows alternating hands, Frenzy and Double Swing swinging both between whirls. His
    // place on the screen is marked (heroX, heroY) for the cut's punch-in on him.
    name: 'barb',
    query: 'class=barbarian&difficulty=nightmare&god&t=555&slots=8&first=whirlwind',
    seed: 73,
    ready: playing,
    setup: async (kit: any) => {
      const game = kit.game;
      kit.takeInput();
      await kit.grant({
        level: 64,
        skills: { whirlwind: 8, frenzy: 1, doubleSwing: 4, doubleThrow: 3, stun: 3, bash: 3 },
        passives: { swordMastery: 4, axeMastery: 4, ironSkin: 4, naturalResistance: 3, increasedStamina: 3, increasedSpeed: 4, vitality: 3, frw: 3 },
        xp: 0.36,
        might: 6,
      });
      await kit.dress({ seed: 602, minute: 30, bank: 3960, worn: ['head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      const gear = game.save.equippedByClass.barbarian;
      gear.weapon = await kit.unique('Rakescar', 30);
      gear.shield = await kit.unique("Griswold's Edge", 30);
      game.refreshGear();
      // Whirlwind again soon after the last ends, with a moment between for Frenzy and Double Swing to swing both hands.
      kit.player().castSpeed *= 0.7;
      kit.tally({ kills: 2950, gold: 1380 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      (window as any).__kinds = await (window as any).__packKinds(kit, ['sandraider2', 'zombie5', 'pantherwoman3', 'sandleaper3']);
      kit.hush({ clear: true });
      kit.player().pickupRadius = 300;
    },
    lead: 120,
    step: (kit: any, f: number) => {
      const w = window as any;
      const world = kit.game.world;
      const p = kit.player();
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -120) kit.surround({ count: 36, kinds: w.__kinds, rings: 2, life: 1.2 });
      // Packs from ahead and either side of his run, so he meets them and whirls through.
      const sides = [0.25, -0.6, 0.7, -0.3, 1.0, -0.9];
      if (f >= -100 && f % 36 === 0 && f < 700) {
        const n = Math.floor(f / 36) + 8;
        kit.pack({ count: 18, angle: heading + sides[n % sides.length], spread: 0.9, kinds: [w.__kinds[n % w.__kinds.length]], life: 1.2 });
      }
      // The cut opens on his hands, close: Whirlwind held for its first two seconds, so Frenzy and Double Swing swing
      // a weapon in each hand; then he whirls.
      if (f === -70) for (const s of kit.game.build.skills) if (s.id === 'whirlwind') s.cooldown = 3.1;
      if (f === 0) {
        const at = world.layer.toGlobal({ x: p.x, y: p.y - 30 });
        kit.mark('heroX', Math.round(at.x));
        kit.mark('heroY', Math.round(at.y));
      }
      // Steered into the thick of them: the middle of the nearest pack ahead of him (not behind), through the trees.
      let goal = null;
      let bestScore = -Infinity;
      for (const e of world.enemies) {
        if (e.dead || e.rank === 'breakable') continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 90 || d > 420) continue;
        const ahead = Math.cos(Math.atan2(dy, dx) - heading);
        if (ahead < 0.1) continue;
        let crowd = 0;
        for (const o of world.enemies) if (!o.dead && Math.hypot(o.x - e.x, o.y - e.y) < 90) crowd++;
        const score = crowd + 3 * ahead - d / 120;
        if (score > bestScore) [goal, bestScore] = [e, score];
      }
      // Clear of the ruins' tall statues and pillars, which would hide him behind them.
      const hide = (kit.game.scenery?.tall ?? []).filter((o: any) => Math.hypot(o.x - p.x, o.y - p.y) < 500).flatMap((o: any) => [{ x: o.x, y: o.y - 50 }, { x: o.x, y: o.y - 110 }]);
      kit.kite({ keep: 20, margin: 30, goal: goal && { x: goal.x, y: goal.y }, goalPull: 3.2, turnRate: 2.2, avoid: hide, turn: f === -120 ? 1 : f === 300 ? -1 : undefined });
    },
    frames: 530,
  },
  {
    // The Chaos Sanctuary's star: an Assassin, a claw in each hand, kites the Storm Casters and Oblivion Knights, her
    // Wake of Fire and Lightning Sentries lighting the dark; Diablo comes (his banner and his words), on in view ahead
    // of her; she cuts in on him and his bar drains, and he falls. D2's golden chest lands where he fell with his drops;
    // the act empties, the portal opens (its banner) and the field comes on again, the chest glowing among them; she
    // kites them round it, then picks up the floor, his drops and the chest (its haul: an evolution), and walks into
    // the portal. Act V's daylight comes up round her under its card.
    name: 'diablo',
    query: 'class=assassin&difficulty=nightmare&god&t=1428&slots=8&first=wakeOfFireSentry',
    seed: 74,
    ready: playing,
    setup: async (kit: any) => {
      const game = kit.game;
      kit.takeInput();
      await kit.grant({
        level: 71,
        // Wake of Fire Sentry is the only skill whose catalyst (Fade) she holds: Diablo's chest evolves it.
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
      await kit.load('upgrades', 'audio');
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      (window as any).__kinds = await (window as any).__packKinds(kit);
      document.getElementById('act-card')?.classList.add('hidden');
      game.hud.clearNotices();
      kit.player().pickupRadius = 160;
      kit.mark('ready', kit.mods.upgrades.evolutionState?.(game.build, 'wakeOfFireSentry')?.ready ? 1 : 0);
    },
    lead: 120,
    step: (kit: any, f: number) => {
      const w = window as any;
      const game = kit.game;
      const world = game.world;
      const p = kit.player();
      const heading = kit.kiteState?.heading ?? 0;
      const live = game.state === 'playing';
      const act5 = world.act === 4;
      // No level-up screen comes up mid-scene (a chest's haul applies at once; these would wait for a pick).
      game.pendingLevelUps = 0;
      if (game.slotPicks?.length) game.slotPicks.length = 0;
      // The act's clock to just short of Diablo's minute (how long the page's setup took in real time varies).
      if (f === -100) world.actStart -= 357.6 - (world.time - world.actStart);
      if (f === -120) kit.surround({ count: 26, kinds: w.__kinds, rings: 2, life: 0.4 });
      const sides = [0.3, -1.1, 1.2, -0.4, 2.0, -1.9];
      const boss = world.actBoss;
      if (!act5 && live && !boss && f >= -100 && f % 45 === 0) {
        const n = Math.floor(f / 45) + 8;
        kit.pack({ count: 10, angle: heading + sides[n % sides.length], spread: 1.2, kinds: [w.__kinds[n % w.__kinds.length]], life: 0.4 });
      }
      // Diablo, as he comes, on in view ahead of her (he walks in from off the screen); his bar drains over about 2.5 s.
      if (boss && !w.__diablo) {
        w.__diablo = boss;
        const a = kit.openWay([0.6, -0.6, 1.1, -1.1, 0].map((o) => heading + o), 330, 190);
        boss.x = p.x + Math.cos(a) * 330;
        boss.y = p.y + Math.sin(a) * 190;
        boss.life = boss.maxLife *= 50;
        kit.mark('diablo', f);
      }
      const d = w.__diablo;
      if (d && !d.dead) {
        const since = f - kit.marks.diablo;
        // Packs keep coming at her through the fight: his lair's lull would leave him alone with her.
        if (since % 50 === 25) kit.pack({ count: 8, angle: heading + sides[(since / 50) % sides.length | 0], spread: 1.2, kinds: w.__kinds, life: 0.3 });
        d.life = Math.max(d.life, d.maxLife * Math.max(0, 1 - since / 170) * 0.95);
        if (since > 180) d.life = Math.min(d.life, 1);
      }
      const screen = (o: any) => world.layer.toGlobal({ x: o.x, y: o.y });
      if (d?.dead && kit.marks.fell === undefined) {
        const at = screen(d);
        kit.mark('fellX', Math.round(at.x));
        kit.mark('fellY', Math.round(at.y));
        kit.mark('fell', f);
      }
      // The act emptying, a little sooner than the game's beat (actPortal.ts PORTAL_DELAY): the same portal.
      if (game.clearing && !w.__hurried) {
        w.__hurried = true;
        game.clearing.at -= 1.6;
      }
      const gate = game.clearing?.portal;
      if (gate) kit.mark('portal', f);
      // Brushing the portal while she picks up the floor doesn't take her through: only walking in once it's done.
      if (gate && !w.__held) {
        w.__held = gate.reached;
        gate.reached = (world: any) => kit.marks.floor !== undefined && w.__held.call(gate, world);
      }
      const chest = world.pickups.find((q: any) => q.kind === 'chest' && q.value > 0);
      if (chest && !w.__chest) {
        // His body is D2's biggest and lies over the chest dropped at his feet: it's set down a stride clear of him, to
        // the side away from his drops (left of him) and the portal (behind him), where its glow shows.
        w.__chest = chest;
        chest.x += 70;
        chest.y += 60;
        chest.sprite.position.set(chest.x, chest.y);
      }
      const box = w.__chest;
      if (box && kit.marks.chestX === undefined && kit.marks.portal !== undefined && f >= kit.marks.portal + 20) {
        const at = screen(box);
        kit.mark('chestX', Math.round(at.x));
        kit.mark('chestY', Math.round(at.y));
      }
      if (box?.dead) kit.mark('opened', f);
      if (game.state === 'travel') kit.mark('enter', f);
      if (act5 && live) kit.mark('act5', f);
      const opened = kit.marks.portal;
      // The field come on again round the chest: packs closing in on her from all round as the portal waits.
      if (opened !== undefined && !act5 && live && f - opened < 200 && (f - opened) % 35 === 5) {
        const n = Math.floor((f - opened) / 35);
        kit.pack({ count: 12, angle: heading + sides[(n + 2) % sides.length], spread: 1.5, kinds: w.__kinds, life: 0.5 });
      }
      if (act5) {
        const at = f - kit.marks.act5;
        if (at === 20) w.__kinds5 = kit.fieldKinds();
        if (at >= 30 && at % 50 === 30 && w.__kinds5?.length) kit.pack({ count: 8, angle: heading + sides[(at / 50) % sides.length | 0], spread: 1.2, kinds: w.__kinds5, life: 0.5 });
        kit.kite({ keep: 90, margin: 70 });
        if (at >= 240) kit.done = true;
        return;
      }
      if (!live) return;
      const items = world.pickups.filter((q: any) => !q.dead && q.item && !q.dropped);
      if (opened !== undefined) {
        const since = f - opened;
        // First the chest glowing in the crowd: she kites round it, near enough that it stays in view, and off it.
        if (since < 110) {
          const near = box && !box.dead && Math.hypot(box.x - p.x, box.y - p.y) > 170 ? box : null;
          kit.kite({ keep: 60, margin: 50, goal: near, goalPull: 2.4, avoid: [...(box && !box.dead ? [box] : []), ...items, gate] });
          return;
        }
        // Then the floor: his drops, nearest first, then the chest, and in.
        const left = [...items, ...(box && !box.dead ? [box] : [])];
        const next = left.sort((a: any, b: any) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))[0];
        if (next && since < 600) {
          kit.kite({ keep: 50, margin: 40, goal: next, goalPull: 3, avoid: [gate] });
          return;
        }
        kit.mark('floor', f);
        if (f >= kit.marks.floor + 10) {
          kit.steer(gate.x - p.x, gate.y - p.y);
          return;
        }
      }
      // Before the portal: round the horde; onto Diablo while he stands; once he's fallen, round his chest, off it.
      let goal = null;
      if (d && !d.dead && Math.hypot(d.x - p.x, d.y - p.y) > 130) goal = d;
      if (d?.dead && box && !box.dead && Math.hypot(box.x - p.x, box.y - p.y) > 170) goal = box;
      const avoid = box && !box.dead ? [box, ...items] : items;
      kit.kite({ keep: 80, margin: 60, goal, goalPull: 2.4, avoid, turn: f === -120 ? 1 : f === 200 ? -1 : undefined });
    },
    frames: 2400,
  },
];

/**
 * The closing black, with the Hell Bovine (cow.html, as v5.ts and cows.ts end): it pops up out of the bottom-right
 * corner on the moo, idles, swings its polearm once and is gone, the black holding on after. Captured on the page's
 * own clock.
 */
const COW_FRAMES = 230;
const COW_POP = 0.55;
const MOO_AT = 0.6;
const COW_IDLE = 1.4;
/** The cold open's length: two seconds. */
const COLD = 120;
const MOO = 'mon.hellbovine.neutral';
async function captureCow(browser: Browser) {
  const { cdp } = browser;
  const dir = join(out, 'cow');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  await cdp.send('Page.navigate', { url: `${base}tools/video/cow.html?pop=${COW_POP}&idle=${COW_IDLE}` });
  for (let i = 0; !(await cdp.evaluate(`!!window.__cow?.ready`).catch(() => false)); i++) {
    if (i > 300) throw new Error('cow: never ready');
    await sleep(100);
  }
  const every = Number(opt('every', '1'));
  for (let f = 0; f < COW_FRAMES; f++) {
    if (f % every !== 0) continue;
    await cdp.evaluate(`window.__cow.draw(${f / FPS})`);
    const shot = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 95, optimizeForSpeed: true });
    writeFileSync(join(dir, `${String(f / every).padStart(6, '0')}.jpg`), Buffer.from(shot.data, 'base64'));
  }
  const gone = await cdp.evaluate<number>(`window.__cow.gone`);
  const moo = { kind: 'sound', key: MOO, file: 'sounds/monster/moo/neutral4.m4a', volume: 0.78, delay: 0, rule: { max: 1, gap: 0, jitter: 0 }, t: MOO_AT };
  const marks = { pop: Math.round(COW_POP * FPS), gone: Math.round(gone * FPS) };
  writeFileSync(join(out, 'cow.json'), JSON.stringify({ name: 'cow', frames: Math.ceil(COW_FRAMES / every), fps: FPS / every, marks, sounds: [moo] }));
  console.error(`[cow] captured, marks ${JSON.stringify(marks)}`);
}

/** The cuts, hard; each `still` is a frame for the contact sheet. */
type Shot = Cut & { still: number; title: string };

const marksOf = (beat: string) => JSON.parse(readFileSync(join(out, `${beat}.json`), 'utf8')).marks as Record<string, number>;

function placeCuts(): Shot[] {
  const o = marksOf('cold');
  const b = marksOf('barb');
  const d = marksOf('diablo');
  const c = marksOf('cow');
  return [
    // Cold open: the Sanctuary's busiest two seconds of fire (the cold beat's, marked 'cold'); then the story.
    { beat: 'cold', from: o.cold, to: o.cold + COLD, music: 1.4, still: o.cold + 60, title: 'cold-open' },
    // The River of Flame in the dark, her light alone, then her fires lighting it up.
    { beat: 'light', from: 0, to: 465, music: 1.4, musicContinues: true, still: 300, title: 'lighting' },
    // The Barbarian, a weapon in each hand, close (a punch-in on him); then whirlwinding through the Lost City's
    // horde. Its music past the desert track's quiet opening.
    { beat: 'barb', from: 14, to: 112, music: 0.75, musicFrom: 25, zoom: { x: b.heroX, y: b.heroY, scale: 1.7 }, still: 60, title: 'two-weapons' },
    { beat: 'barb', from: 112, to: 520, music: 0.75, musicContinues: true, still: 300, title: 'whirlwind' },
    // Diablo comes, his bar drains and he falls: the golden chest lands with his drops.
    { beat: 'diablo', from: Math.max(0, d.diablo - 30), to: d.fell + 60, music: 1.4, still: d.fell + 8, title: 'diablo' },
    // The portal opens and the field comes on round the chest, glowing among them.
    { beat: 'diablo', from: d.portal - 15, to: d.portal + 110, music: 1.4, musicContinues: true, still: d.portal + 40, title: 'golden-chest' },
    // She picks up the floor, the chest last (its haul: Wake of Fire evolved), and walks in, out through the veil to
    // black. The loading screen is left out.
    { beat: 'diablo', from: d.opened - 75, to: d.enter + 20, music: 1.4, musicContinues: true, still: d.opened + 20, title: 'the-floor' },
    // Act V's daylight under its card, its music lifted past its quiet opening, fading to black.
    { beat: 'diablo', from: d.act5 - 4, to: d.act5 + 170, music: 1.6, musicFrom: 28, musicFadeOut: 1.4, fadeOut: 24, still: d.act5 + 80, title: 'act-five' },
    { beat: 'cow', from: 0, to: COW_FRAMES, volume: 2, still: c.pop + 20, title: 'hell-bovine' },
  ];
}

/** A frame of each shot of the story, at its moment in the cut, in a 3×3 sheet (each 640×360). */
function contactSheet(cuts: Shot[]) {
  const dir = join(out, 'sheet');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  cuts.forEach((cut, i) => {
    let at = 0;
    for (const other of cuts) {
      if (other === cut) break;
      at += other.to - other.from;
    }
    at += Math.max(0, Math.min(cut.to - cut.from - 1, cut.still - cut.from));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', (at / FPS).toFixed(3), '-i', join(out, VIDEO), '-frames:v', '1', '-vf', 'scale=640:360', join(dir, `${i}.jpg`)]);
  });
  const file = join(out, VIDEO.replace('.mp4', '-sheet.jpg'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, '%d.jpg'), '-vf', 'tile=3x3:padding=4:color=black', '-frames:v', '1', file]);
  rmSync(dir, { recursive: true, force: true });
  console.error(file);
}

const command = args[0];
if (command === 'capture') {
  const only = opt('only', '').split(',').filter(Boolean);
  const browser = await launch({ port, width: 1920, height: 1080, scale: 1, gpu: !flag('swiftshader') });
  try {
    for (const beat of BEATS) {
      if (only.length && !only.includes(beat.name)) continue;
      const started = Date.now();
      // The page helpers the beats share (sent as source, as the beat's own functions are).
      const setup = beat.setup!;
      const step = beat.step!;
      const helpers = `window.__packKinds = ${packKinds.toString()}; window.__busyFrame = ${busy.toString()}; window.__SORCERESS = ${JSON.stringify(SORCERESS)};`;
      await captureBeat(
        browser,
        { ...beat, setup: new Function('kit', `${helpers} return (${setup.toString()})(kit);`) as any, step },
        base,
        out,
        {
          every: Number(opt('every', '1')),
          limit: Number(opt('limit', 'Infinity')),
          probe: opt('probe', '') ? readFileSync(opt('probe', ''), 'utf8') : '',
        },
      );
      console.error(`[${beat.name}] captured in ${Math.round((Date.now() - started) / 1000)} s`);
    }
    if (!only.length || only.includes('cow')) await captureCow(browser);
  } finally {
    await browser.close();
  }
} else if (command === 'mix') {
  await mixSoundtrack(out, placeCuts(), { fadeOut: 0.3 });
} else if (command === 'encode') {
  await encode(out, placeCuts(), [
    { file: VIDEO, maxrate: 12 },
    // Under 30 MB, for a post with a size cap.
    { file: VIDEO.replace('.mp4', '-small.mp4'), maxrate: 4.6, crf: 23, audioKbps: 128 },
  ]);
} else if (command === 'sheet') {
  contactSheet(placeCuts());
} else if (command === 'deliver') {
  const to = opt('to', '');
  if (!to) throw new Error('deliver: --to <dir>');
  mkdirSync(to, { recursive: true });
  for (const file of [VIDEO, VIDEO.replace('.mp4', '-small.mp4'), VIDEO.replace('.mp4', '-sheet.jpg')]) {
    copyFileSync(join(out, file), join(to, file));
    console.error(`${join(to, file)} (${(statSync(join(to, file)).size / 1e6).toFixed(1)} MB)`);
  }
} else {
  console.error('usage: node tools/video/v6.ts capture|mix|encode|sheet|deliver [options]');
  process.exit(1);
}
