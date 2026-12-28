/**
 * The Secret Cow Level's video (HOR-382), 16:9 like v5's (HOR-187), with nothing laid over the game. Version 2: it
 * opens cold on the farm's busiest two seconds (a Necromancer deep in a herd, on a moo), then the story. A War Cry
 * Barbarian carried on into Nightmare (8 skills and 8 passives, D2's levels) has Wirt's Leg in his inventory, its box
 * and hint punched in on (encode.ts Zoom) so they read on a small screen; Griswold comes on in view where he kites round
 * Tristram's horde and falls, and the red portal opens in his place under a gentle punch-in; he runs in, and the Moo
 * Moo Farm opens under the Chaos Sanctuary's music, its herds coming in mooing. A Javazon runs the herds round the farm;
 * a Necromancer meets the Cow King and his Lightning Enchanted pack, the King falls, the portal back opens and he runs
 * through it into Act I, its music lifted past the track's quiet opening. Black, and a Hell Bovine pops up on a moo
 * and holds (cow.html, as v5 ends).
 *
 * Each hero is a run continued past Baal (Game.continuedAt set, so the farm is D2's Nightmare farm, level 64, the herd
 * at all its life), with ?slots=8 for Nightmare's 8/8 build (each build's skills hold no base skill with its catalyst,
 * so no chest evolves one mid-scene). The King's farm is played as it is: the Director's field fills it, the Cow King
 * steps out of the herd as its event comes (the farm's clock brought on to just before his minute), his death clears
 * the farm and opens its portal back; only its other elites are taken off as they come, so the monster bar is his. The
 * Javazon's herd is the beat's own (the Director hushed). The beats add herds coming in from ahead and the sides of
 * where the hero runs (kit.pack), so they meet him and fall in behind, and the hero kites (pagekit.ts kit.kite) all
 * through; Griswold is brought on in view, so he's seen to fall.
 *
 * Same tooling as v5.ts: capture.ts frame by frame on the virtual clock, mix.ts's soundtrack from the game's own
 * sounds, encode.ts.
 *
 * Usage (start `npx vite --port 21800` in this checkout first, with public/d2 in place):
 *   node tools/video/cows.ts capture --out <dir> [--only cold,tristram,herd,king,cow] [--every 10] [--limit 120] [--probe file.js]
 *   node tools/video/cows.ts mix --out <dir>
 *   node tools/video/cows.ts encode --out <dir>
 *   node tools/video/cows.ts sheet --out <dir>
 * --out (default: d2s-cows in the system's temp folder) holds the frames (several GB), the sound logs,
 * soundtrack.wav, the videos (d2-survivors-cow-level-v2.mp4, and -small.mp4 under 30 MB), and the contact sheet
 * (-sheet.jpg, eight story frames): keep it outside the repo, and delete the frames once encoded. Also --url (default
 * http://localhost:21800/) and --port (Chrome's debugging port, default 21810).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
const out = opt('out', join(tmpdir(), 'd2s-cows'));
const base = opt('url', 'http://localhost:21800/');
const port = Number(opt('port', '21810'));
const VIDEO = 'd2-survivors-cow-level-v2.mp4';

/** The run is up and its monsters' art is in. */
const playing = (kit: any) => kit.game.state === 'playing' && !!kit.game.world && kit.monstersIn();

/**
 * In the page, in setup: the run is one continued past Baal into Nightmare (HOR-375), as CONTINUE TO NIGHTMARE leaves
 * it: the farm through its portal is D2's (cows.ts farmLevel), level 64. Then through the cow portal into the farm
 * (Game.travel, as the portal's own walk-in does), and the farm's art in.
 */
const intoFarm = async (kit: any) => {
  const game = kit.game;
  game.continuedAt = 0;
  game.world.pastBaal = 1;
  await game.travel('farm');
  for (let i = 0; i < 300 && !(game.state === 'playing' && game.world.farm && kit.monstersIn()); i++) await new Promise((r) => setTimeout(r, 100));
  for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
};

/** In the page: the herd's moo (monsounds.txt hellbovine Neu, sounds/monster/moo), as a pack of them comes on. */
const MOO = 'mon.hellbovine.neutral';

const BEATS: Beat[] = [
  {
    // The cold open: the farm at its busiest, the Necromancer of the King's beat in the thick of a great herd, Corpse
    // Explosions bursting through the carcasses, Poison Novas and Bone Spirits, his golem and the revived, moos. The
    // busiest two seconds are marked 'cold'.
    name: 'cold',
    query: 'class=necromancer&difficulty=nightmare&god&t=40&slots=8&first=corpseExplosion',
    seed: 64,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({
        level: 69,
        skills: { corpseExplosion: 6, boneSpirit: 1, poisonNova: 1, decrepify: 1, revive: 1, fireGolem: 1, bonePrison: 4, lifeTap: 3 },
        passives: { boneArmor: 4, boneWall: 3, skeletonMastery: 4, golemMastery: 3, lowerResist: 4, summonResist: 3, fcr: 4, vitality: 3 },
        xp: 0.4,
        might: 7,
      });
      await kit.dress({ seed: 503, minute: 30, bank: 5120, worn: ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      kit.player().castSpeed *= 0.5;
      kit.tally({ kills: 3870, gold: 1900 });
      await (window as any).__intoFarm(kit);
      await kit.load('audio');
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const w = window as any;
      const world = kit.game.world;
      const p = kit.player();
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -150) kit.surround({ count: 70, kinds: ['hellbovine'], rings: 3, life: 0.6 });
      const sides = [0.2, -1.2, 1.1, -0.5, 2.1, -1.8, 0.7];
      if (f >= -130 && f % 30 === 0 && f < 300) {
        const n = Math.floor(f / 30) + 8;
        kit.pack({ count: 18, angle: heading + sides[n % sides.length], spread: 1.4, kinds: ['hellbovine'], life: 0.6 });
      }
      if (f >= 10 && f % 60 === 10) kit.mods.audio.play('mon.hellbovine.neutral');
      const { halfW, halfH } = world.view;
      const herd = world.enemies.filter((e: any) => !e.dead && Math.abs(e.x - p.x) < halfW && Math.abs(e.y - p.y) < halfH).length;
      if (f >= 0) (w.__busy ??= [])[f] = herd + 2 * ((world.missiles?.length ?? 0) + (world.projectiles?.length ?? 0));
      if (f === 279) {
        let best = 0;
        let top = -1;
        for (let s = 0; s <= 160; s += 5) {
          let sum = 0;
          for (let i = s; i < s + 120; i++) sum += w.__busy[i] ?? 0;
          if (sum > top) [best, top] = [s, sum];
        }
        kit.mark('cold', best);
      }
      kit.kite({ keep: 60, margin: 50, turn: f === -150 ? 1 : f === 120 ? -1 : undefined });
    },
    frames: 280,
  },
  {
    // Nightmare's Act I near Tristram's minute: a War Cry Barbarian kites the horde round, his cries ringing out of him
    // and his axes whirling (a build that reads on the Monastery Gate's dark floor); his inventory opens over the fight
    // (the run held), the cursor finds Wirt's Leg (its box and hint) and it closes; Griswold comes on in view, he cuts in
    // on him and Griswold falls; the red portal opens where he fell (its banner), he runs into it, the loading screen,
    // and the Moo Moo Farm opens round him, the herds coming in on a moo.
    name: 'tristram',
    query: 'class=barbarian&difficulty=nightmare&god&t=277&slots=8&first=warCry',
    seed: 61,
    ready: playing,
    setup: async (kit: any) => {
      const game = kit.game;
      kit.takeInput();
      await kit.grant({
        level: 68,
        skills: { warCry: 8, battleCry: 6, battleOrders: 1, whirlingAxes: 1, berserk: 1, frenzy: 1, leapAttack: 1, taunt: 4 },
        passives: { ironSkin: 4, naturalResistance: 3, increasedSpeed: 4, axeMastery: 4, vitality: 4, swordMastery: 3, throwingMastery: 3, increasedStamina: 3 },
        xp: 0.31,
        might: 9,
      });
      await kit.dress({ seed: 501, minute: 30, bank: 4210, worn: ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'], carried: 3 });
      const { items, itemGrid } = await kit.load('items', 'itemGrid', 'portal', 'audio');
      // Wirt's Leg, carried from Normal's Tristram (HOR-376): in his inventory as he comes to Griswold again.
      itemGrid.stow(game.save.inventoryByClass[kit.player().cls], [items.wirtsLeg()], itemGrid.INVENTORY);
      game.refreshGear();
      game.continuedAt = 0;
      game.world.pastBaal = 1;
      kit.player().castSpeed *= 0.5;
      kit.tally({ kills: 3420, gold: 1630 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      (window as any).__kinds = kit.meleeKinds();
      document.getElementById('act-card')?.classList.add('hidden');
      game.hud.clearNotices();
      kit.player().pickupRadius = 600;
    },
    lead: 120,
    step: (kit: any, f: number) => {
      const w = window as any;
      const game = kit.game;
      const world = game.world;
      const p = kit.player();
      const heading = kit.kiteState?.heading ?? 0;
      const live = game.state === 'playing';
      const farm = !!world.farm;
      if (f === -120) kit.surround({ count: 34, kinds: w.__kinds, rings: 2, life: 0.4 });
      // Tristram's horde, before the portal: packs from ahead and the sides of where she runs.
      const sides = [0.3, -1.1, 1.2, -0.4, 2.0, -1.9];
      if (live && !farm && kit.marks.griswold === undefined && f >= -100 && f % 60 === 0) {
        const n = Math.floor(f / 60) + 8;
        kit.pack({ count: 10, angle: heading + sides[n % sides.length], spread: 1.2, kinds: [w.__kinds[n % w.__kinds.length]], life: 0.4 });
      }
      // His inventory over the fight: the cursor comes onto the leg from the panel's left, its box and hint; closed. The
      // box's place on the screen is marked (boxX, boxY: its middle), for the cut's punch-in on it.
      const leg = () => [...document.querySelectorAll('#inventory .item.unique')].find((t: any) => t.getBoundingClientRect().width > 0);
      if (f === 30) {
        kit.key('KeyI');
        kit.mark('inventory', f);
      }
      if (f === 34) {
        const box = leg()?.getBoundingClientRect();
        // From the empty cells to its right: over no other item, whose box would show on the way.
        kit.pointer = box ? { x: box.right + 170, y: box.top + box.height * 0.45 } : { x: 1400, y: 600 };
        w.__from = { ...kit.pointer };
        kit.cursor(true);
      }
      if (f > 36 && f <= 54) kit.glide(w.__from, leg(), (f - 36) / 18);
      if (f === 55) {
        kit.mouse(leg());
        kit.mark('box', f);
      }
      if (f === 57) {
        // The smallest element that holds the leg's name and its hint: the item box.
        const holders = [...document.querySelectorAll('body *')].filter((el: any) => el.textContent?.includes("Wirt's Leg") && el.textContent.includes('Bring it back') && el.getBoundingClientRect().width > 0);
        const r = holders.map((el: any) => el.getBoundingClientRect()).sort((a: any, b: any) => a.width * a.height - b.width * b.height)[0];
        if (r) {
          kit.mark('boxX', Math.round(r.left + r.width / 2));
          kit.mark('boxY', Math.round(r.top + r.height / 2));
          kit.mark('boxW', Math.round(r.width));
        }
      }
      if (f === 55 + 110) {
        kit.key('KeyI');
        kit.cursor(false);
        kit.mark('closed', f);
      }
      // His minute brought to just after the inventory closes (the run starts a few seconds short of it, and how many
      // the page's setup takes in real time varies): the act's clock on to 4:44.9, so Griswold's event comes next.
      if (f === kit.marks.closed + 20) world.actStart -= 284.9 - (world.time - world.actStart);
      // Griswold, as his minute comes, on in view ahead of him (from the far side his War Cries would fell him unseen):
      // he cuts in on him, and Griswold falls to his cries after a couple of seconds' fight, not before.
      const boss = world.boss;
      if (!farm && boss?.kind === 'griswold' && !w.__gris) {
        w.__gris = boss;
        const a = kit.openWay([0.5, -0.5, 1.0, -1.0, 0].map((o) => heading + o), 300, 170);
        boss.x = p.x + Math.cos(a) * 300;
        boss.y = p.y + Math.sin(a) * 170;
        kit.mark('griswold', f);
      }
      const gris = w.__gris;
      if (gris && !gris.dead) {
        const since = f - kit.marks.griswold;
        // His bar drains steadily under the cries (a floor that falls over 110 frames; no one cry gets past it).
        if (since === 0) gris.life = gris.maxLife *= 200;
        gris.life = Math.max(gris.life, gris.maxLife * Math.max(0, 1 - since / 110) * 0.95);
        if (since > 120) gris.life = Math.min(gris.life, 1);
      }
      // Where he fell and where the portal opened, on the screen (the world's layer is scaled and follows the hero).
      const screen = (o: any) => world.layer.toGlobal({ x: o.x, y: o.y });
      if (gris?.dead && kit.marks.fell === undefined) {
        const at = screen(gris);
        kit.mark('fellX', Math.round(at.x));
        kit.mark('fellY', Math.round(at.y));
      }
      if (gris?.dead) kit.mark('fell', f);
      const cow = game.cowPortal?.portal;
      if (cow && kit.marks.portal === undefined) {
        const at = screen(cow);
        kit.mark('portalX', Math.round(at.x));
        kit.mark('portalY', Math.round(at.y));
      }
      if (cow) kit.mark('portal', f);
      if (game.state === 'travel') kit.mark('enter', f);
      if (farm && live) kit.mark('farm', f);
      let goal = null;
      if (!farm && gris && !gris.dead && Math.hypot(gris.x - p.x, gris.y - p.y) > 150) goal = gris;
      // The portal, a moment after it opens: he runs straight to it, and in.
      if (!farm && cow && f >= kit.marks.portal + 15) {
        if (live) kit.steer(cow.x - p.x, cow.y - p.y);
        return;
      }
      const into = kit.marks.farm;
      if (into !== undefined) {
        // The farm: herds from ahead and either side, mooing as they come on.
        const herd = [0.4, -1.2, 1.6, -0.3, 2.4, -2.0, 0.9];
        const at = f - into;
        // A herd round him as the farm fades in, and packs after it: his War Cries fell what reaches him, so they come
        // with their whole life and many, or the grass is bare.
        if (at === 2) kit.surround({ count: 46, kinds: ['hellbovine'], rings: 2, life: 1 });
        if (at >= 20 && at % 40 === 20 && at < 600) {
          const n = Math.floor(at / 40);
          kit.pack({ count: 22, angle: heading + herd[n % herd.length], spread: 1.4, kinds: ['hellbovine'], life: 1 });
        }
        if (at === 60 || at === 170 || at === 290 || at === 420) kit.mods.audio.play('mon.hellbovine.neutral');
      }
      kit.kite({ keep: 60, margin: 60, goal, goalPull: 2.6, turn: f === -120 ? 1 : f === 300 ? -1 : undefined });
    },
    frames: 1400,
  },
  {
    // The farm: a Javazon runs the herds round the grass, Lightning Fury forking over them and Lightning Strike chaining
    // through the ones she brushes, the herd chasing in a trail behind her.
    name: 'herd',
    query: 'class=amazon&difficulty=nightmare&god&t=40&slots=8&first=lightningFury',
    seed: 62,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({
        level: 67,
        skills: { lightningFury: 1, lightningStrike: 1, plagueJavelin: 1, valkyrie: 6, fend: 1, impale: 6 },
        passives: { penetrate: 4, innerSight: 4, avoid: 3, evade: 3, criticalStrike: 4, dodge: 3, pierce: 3, dopplezon: 3 },
        xp: 0.55,
        might: 7,
      });
      await kit.dress({ seed: 502, minute: 30, bank: 3880, worn: ['head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      const game = kit.game;
      game.save.equippedByClass.amazon.weapon = await kit.unique("Titan's Revenge", 28);
      game.refreshGear();
      kit.player().castSpeed *= 0.6;
      kit.tally({ kills: 3610, gold: 1720 });
      await (window as any).__intoFarm(kit);
      kit.hush({ clear: true });
      kit.player().pickupRadius = 600;
    },
    lead: 180,
    step: (kit: any, f: number) => {
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -180) kit.surround({ count: 54, kinds: ['hellbovine'], rings: 2, life: 0.5 });
      const sides = [0.3, -1.1, 1.0, -0.4, 1.8, -2.0, 0.7];
      if (f >= -150 && f % 42 === 0 && f < 900) {
        const n = Math.floor(f / 42) + 8;
        kit.pack({ count: 16, angle: heading + sides[n % sides.length], spread: 1.3, kinds: ['hellbovine'], life: 0.5 });
      }
      if (f === 60 || f === 260 || f === 470) kit.mods.audio.play('mon.hellbovine.neutral');
      const flips: Record<number, number> = { [-180]: 1, 300: -1 };
      kit.kite({ keep: 40, margin: 40, turnRate: 1.9, turn: flips[f] });
    },
    frames: 720,
  },
  {
    // The farm's minute: a Necromancer runs the herd round, its carcasses bursting under Corpse Explosion, Bone Spirits
    // and Poison Nova through the rest, a Fire Golem and the revived at his side; the Cow King steps out of the herd with
    // his Lightning Enchanted pack (his name over the field); he cuts in on the King, and the King falls; the farm
    // empties, the portal back opens (its banner), he runs into it, and Act I comes back round him under its own music.
    name: 'king',
    query: 'class=necromancer&difficulty=nightmare&god&t=40&slots=8&first=corpseExplosion',
    seed: 63,
    ready: playing,
    setup: async (kit: any) => {
      kit.takeInput();
      await kit.grant({
        level: 69,
        skills: { corpseExplosion: 6, boneSpirit: 1, poisonNova: 1, decrepify: 1, revive: 1, fireGolem: 1, bonePrison: 4, lifeTap: 3 },
        passives: { boneArmor: 4, boneWall: 3, skeletonMastery: 4, golemMastery: 3, lowerResist: 4, summonResist: 3, fcr: 4, vitality: 3 },
        xp: 0.12,
        might: 7,
      });
      await kit.dress({ seed: 503, minute: 30, bank: 5120, worn: ['weapon', 'head', 'body', 'gloves', 'belt', 'boots', 'amulet', 'ring1', 'ring2'] });
      kit.player().castSpeed *= 0.6;
      kit.tally({ kills: 3990, gold: 1940 });
      await (window as any).__intoFarm(kit);
      await kit.load('audio');
      // The farm's clock on to just before its minute, when the Cow King comes (cows.ts COW_KING_AT).
      kit.game.world.actStart -= 55.6;
      document.getElementById('act-card')?.classList.add('hidden');
      kit.game.hud.clearNotices();
      kit.player().pickupRadius = 600;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const w = window as any;
      const game = kit.game;
      const world = game.world;
      const p = kit.player();
      const heading = kit.kiteState?.heading ?? 0;
      const live = game.state === 'playing';
      const farm = !!world.farm;
      if (f === -150) kit.surround({ count: 44, kinds: ['hellbovine'], rings: 2, life: 0.5 });
      const sides = [0.2, -1.2, 1.1, -0.5, 2.1, -1.8];
      const king = world.cowKing;
      // The farm's other elites (Nightmare's random uniques, champion packs) go as they come, off the screen, so the
      // monster bar is the King's once he's out: the bar keeps to the elite it showed.
      const elites = world.enemies.filter((e: any) => !e.dead && (e.rank === 'boss' || e.rank === 'champion'));
      if (king && !w.__king) {
        w.__king = king;
        // His pack came with him: the elites not here a frame ago.
        w.__party = new Set(elites.filter((e: any) => !w.__seen?.has(e)));
        king.life = king.maxLife *= 0.5;
        kit.mark('king', f);
      }
      w.__seen = new Set(elites);
      if (live && farm) {
        for (const e of elites) {
          if (w.__party?.has(e)) continue;
          e.dead = true;
          e.sprite.destroy();
        }
      }
      const k = w.__king;
      if (live && farm && !k?.dead && f >= -130 && f % 45 === 0) {
        const n = Math.floor(f / 45) + 8;
        kit.pack({ count: 14, angle: heading + sides[n % sides.length], spread: 1.2, kinds: ['hellbovine'], life: 0.5 });
      }
      if (f === 10) kit.mods.audio.play('mon.hellbovine.neutral');
      if (k?.dead) kit.mark('fell', f);
      // The farm cleared, its portal a little sooner than the game's beat (Game.ts PORTAL_DELAY), the same portal.
      if (game.clearing && !w.__hurried) {
        w.__hurried = true;
        game.clearing.at -= 2.6;
        kit.mark('cleared', f);
      }
      const gate = game.clearing?.portal;
      if (gate) kit.mark('portal', f);
      if (game.state === 'travel') kit.mark('enter', f);
      if (kit.marks.enter !== undefined && live && !farm) kit.mark('back', f);
      // Onto the portal, straight, a moment after it opens.
      if (gate && f >= kit.marks.portal + 20) {
        if (live) kit.steer(gate.x - p.x, gate.y - p.y);
        return;
      }
      let goal = null;
      if (k && !k.dead && Math.hypot(k.x - p.x, k.y - p.y) > 260) goal = k;
      kit.kite({ keep: 90, margin: 60, goal, goalPull: 2.4, turn: f === -150 ? -1 : undefined });
    },
    frames: 1300,
  },
];

/**
 * The closing black, with the Hell Bovine (cow.html, as v5.ts ends): it pops up out of the bottom-right corner on the
 * moo, idles, swings its polearm once and is gone, the black holding on after. Captured on the page's own clock.
 */
const COW_FRAMES = 230;
const COW_POP = 0.55;
const MOO_AT = 0.6;
/** How long it idles once up, before its swing (cow.html's default is 0.42 s): held a second longer for v2. */
const COW_IDLE = 1.4;
/** The cold open's length: two seconds of the herd. */
const COLD = 120;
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

/** The cuts, hard, under a minute; each `still` is a frame for the contact sheet. */
type Shot = Cut & { still: number; title: string };

function placeCuts(): Shot[] {
  const marks = (beat: string) => JSON.parse(readFileSync(join(out, `${beat}.json`), 'utf8')).marks as Record<string, number>;
  const t = marks('tristram');
  const o = marks('cold');
  const k = marks('king');
  const c = marks('cow');
  return [
    // Cold open: the farm's busiest two seconds (the cold beat's, marked 'cold'), on a moo; then the story.
    { beat: 'cold', from: o.cold, to: o.cold + COLD, music: 1.5, still: o.cold + 60, title: 'cold-open' },
    // His run, the inventory over it, the leg's box punched in on (readable on a small screen), closed: about 2.3 s.
    { beat: 'tristram', from: t.inventory - 25, to: t.box, music: 1.4, musicFrom: 12, still: t.box - 5, title: 'inventory' },
    { beat: 'tristram', from: t.box, to: t.closed, music: 1.4, musicFrom: 12, zoom: { x: t.boxX, y: t.boxY, scale: 2.4 }, still: t.box + 60, title: 'wirts-leg' },
    // Griswold comes on and his bar drains; a gentle punch-in on where he falls, the red portal opening there, and the
    // run into it, out through the veil to black. The loading screen is left out.
    { beat: 'tristram', from: t.closed, to: t.fell - 40, music: 1.4, musicFrom: 12, still: t.griswold + 60, title: 'griswold' },
    { beat: 'tristram', from: t.fell - 40, to: t.enter + 20, music: 1.4, musicFrom: 12, zoom: { x: t.portalX, y: t.portalY, scale: 1.35, ramp: 45 }, still: t.portal + 20, title: 'cow-portal' },
    // The farm fading in round him, its banner and music, the herds on their moo.
    { beat: 'tristram', from: t.farm - 4, to: t.farm + 540, music: 1.5, still: t.farm + 200, title: 'moo-moo-farm' },
    { beat: 'herd', from: 40, to: 520, music: 1.5, musicContinues: true, still: 300, title: 'javazon-herd' },
    // The King steps out, falls, the portal back; Act I under its music, lifted past its quiet opening.
    { beat: 'king', from: Math.max(0, k.king - 150), to: k.enter + 20, music: 1.5, musicContinues: true, still: k.king + 90, title: 'cow-king' },
    { beat: 'king', from: k.back - 4, to: k.back + 300, music: 2.2, musicFrom: 15, musicFadeOut: 1.5, fadeOut: 24, still: k.back + 90, title: 'act-one' },
    { beat: 'cow', from: 0, to: COW_FRAMES, volume: 2, still: c.pop + 20, title: 'hell-bovine' },
  ];
}

/** About eight frames of the cut, evenly through it, in a 4×2 sheet (each 480×270), for a look over its pacing. */
function contactSheet(cuts: Shot[]) {
  const dir = join(out, 'sheet');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  // The story's moments, each at its frame of its beat, found in the cut (the video's frame it lands on).
  const marks = (beat: string) => JSON.parse(readFileSync(join(out, `${beat}.json`), 'utf8')).marks as Record<string, number>;
  const t = marks('tristram');
  const o = marks('cold');
  const k = marks('king');
  const c = marks('cow');
  const moments: [string, number][] = [
    ['cold', o.cold + 60],
    ['tristram', t.box + 60],
    ['tristram', t.portal + 20],
    ['tristram', t.farm + 150],
    ['king', k.king + 80],
    ['king', k.portal + 80],
    ['king', k.back + 120],
    ['cow', c.pop + 25],
  ];
  moments.forEach(([beat, frame], i) => {
    let at = 0;
    const cut = cuts.find((cut) => cut.beat === beat && frame >= cut.from && frame < cut.to) ?? cuts[0];
    for (const other of cuts) {
      if (other === cut) break;
      at += other.to - other.from;
    }
    at += Math.max(0, frame - cut.from);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', (at / FPS).toFixed(3), '-i', join(out, VIDEO), '-frames:v', '1', '-vf', 'scale=480:270', join(dir, `${i}.jpg`)]);
  });
  const file = join(out, VIDEO.replace('.mp4', '-sheet.jpg'));
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, '%d.jpg'), '-vf', 'tile=4x2:padding=4:color=black', '-frames:v', '1', file]);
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
      // The farm's way in, for the beats that start there (sent as source, as the beat's own functions are).
      const setup = beat.setup!;
      const into = `window.__intoFarm = ${intoFarm.toString()};`;
      await captureBeat(browser, { ...beat, setup: new Function('kit', `${into} return (${setup.toString()})(kit);`) as any }, base, out, {
        every: Number(opt('every', '1')),
        limit: Number(opt('limit', 'Infinity')),
        probe: opt('probe', '') ? readFileSync(opt('probe', ''), 'utf8') : '',
      });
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
} else {
  console.error('usage: node tools/video/cows.ts capture|mix|encode|sheet [options]');
  process.exit(1);
}
