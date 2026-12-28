/**
 * The seventh video: weak to strong, about 35 s, nothing laid over the game but one title card. Three heroes at the
 * start of a run in Act I, a skill or two each, standing in a few monsters and taking several blows to drop each one
 * (no god mode in these: the blows land, the globe falls, the hero flinches): a Barbarian's Bash in the Cold Plains, a
 * Necromancer's Teeth and his one skeleton in the Stony Field, a Sorceress's Fire Bolt in the Blood Moor. Then black,
 * and "A Few Moments Later..." in D2's gold Exocet (font42, the act cards' and the menus' font), as the cartoon's card
 * has it, over a portal's whoosh. The build comes together: the run's own level-up screen, its cards beside the skill
 * tree, one picked after another, faster and faster, the slots filling, for
 * each hero in turn. Then the same three on Hell with all ten slots (?slots=10) and their builds' evolutions, each
 * tearing through a horde that closes in from every side (kit.surround, kit.pack) while they kite it (kit.kite), the
 * busiest 4.5 s of each (found as v6's cold open finds its own): the Barbarian whirlwinding through Act V's Bloody
 * Foothills, the Necromancer's army and Corpse Explosions in Act II's Lost City, and last, the strongest, the
 * Sorceress's storm in the Chaos Sanctuary. The game's title, its burning DIABLO II and SURVIVORS, closes it, the
 * strong half's music fading out under it.
 *
 * 1920×1080 (as v6), for X and YouTube.
 *
 * Same tooling as v6.ts: capture.ts frame by frame on the virtual clock, mix.ts's soundtrack from the game's own
 * sounds and music, encode.ts.
 *
 * Usage (start `npx vite --port 23900` in this checkout first, with public/d2 in place):
 *   node tools/video/v7.ts capture --out <dir> [--only weakSorc,card,...] [--every 10] [--limit 120] [--probe file.js]
 *   node tools/video/v7.ts mix --out <dir>
 *   node tools/video/v7.ts encode --out <dir>
 *   node tools/video/v7.ts sheet --out <dir>
 *   node tools/video/v7.ts deliver --out <dir> --to <dir>
 * --out (default: d2s-v7-wide in the system's temp folder) holds the frames (several
 * GB), the sound logs, soundtrack.wav, the videos (d2-survivors-v7-wide.mp4, and -small.mp4 under 30 MB) and the
 * contact sheet (-sheet.jpg): keep it outside the repo, and delete the frames once encoded. `deliver` copies the two
 * videos and the sheet to --to. Also --url (default http://localhost:23900/) and --port (Chrome's debugging port,
 * default 23910).
 */
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { launch } from "./browser.ts";
import { captureBeat, FPS, type Beat } from "./capture.ts";
import { encode, type Cut } from "./encode.ts";
import { mixSoundtrack } from "./mix.ts";

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--")
    ? args[i + 1]
    : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const out = opt("out", join(tmpdir(), "d2s-v7-wide"));
const base = opt("url", "http://localhost:23900/");
const port = Number(opt("port", "23910"));
const VIDEO = "d2-survivors-v7-wide.mp4";

/** The wide frame, 1920×1080 at one device pixel each. */
const VIEW = { width: 1920, height: 1080, scale: 1 };

/** The run is up and its monsters' art is in. */
const playing = (kit: any) =>
  kit.game.state === "playing" && !!kit.game.world && kit.monstersIn();

/**
 * In the page, in setup: the kinds a beat's monsters are made of. The field's that walk up to the hero (kit.meleeKinds),
 * else the field's, else the act's phase's own (their art is what's loaded), `prefer` first where they're among them.
 */
const packKinds = async (kit: any, prefer: string[] = []) => {
  const world = kit.game.world;
  let kinds: string[] = kit.meleeKinds();
  if (!kinds.length) kinds = kit.fieldKinds();
  if (!kinds.length) {
    const { "acts/index": acts } = await kit.load("acts/index");
    const phase = acts.phaseAt(
      acts.ACTS[world.act],
      world.time - world.actStart,
    );
    kinds = [
      ...new Set<string>(
        phase.monsters.map((m: any) => (typeof m === "string" ? m : m.id)),
      ),
    ];
  }
  const wanted = prefer.filter((k) => kinds.includes(k));
  return wanted.length ? wanted : kinds;
};

/**
 * In the page, each frame of a strong beat: how busy the screen is (monsters on it, and twice its missiles,
 * projectiles and fires), and on frame `last` the busiest `span`-frame window that starts by `latest`, marked 'peak'
 * (with its score, 'peakScore').
 */
const busy = (
  kit: any,
  f: number,
  last: number,
  latest: number,
  span: number,
) => {
  const w = window as any;
  const world = kit.game.world;
  const p = kit.player();
  const { halfW, halfH } = world.view;
  const near = (o: any) =>
    Math.abs(o.x - p.x) < halfW && Math.abs(o.y - p.y) < halfH;
  const herd = world.enemies.filter(
    (e: any) => !e.dead && e.rank !== "breakable" && near(e),
  ).length;
  const lit = [
    ...(world.missiles ?? []),
    ...(world.projectiles ?? []),
    ...(world.zones ?? []),
  ].filter((m: any) => !m.dead && near(m)).length;
  if (f >= 0) (w.__busy ??= [])[f] = herd + 2 * lit;
  if (f !== last) return;
  let best = 0;
  let top = -1;
  for (let s = 0; s <= latest; s += 5) {
    let sum = 0;
    for (let i = s; i < s + span; i++) sum += w.__busy[i] ?? 0;
    if (sum > top) [best, top] = [s, sum];
  }
  kit.mark("peak", best);
  kit.mark("peakScore", Math.round(top / span));
};

/**
 * In the page, in a weak beat's setup: a hero at the very start of a run, `level` and `skills` alone, no gear but what
 * the run starts with, the field cleared for the beat's own few monsters; and god mode off (the query keeps ?god for
 * the page's tools' quiet), so the monsters' blows land: her globe falls, she flinches and cries out.
 */
const weakSetup = async (
  kit: any,
  level: number,
  skills: Record<string, number>,
  prefer: string[],
) => {
  const w = window as any;
  kit.takeInput();
  await kit.grant({ level, skills, xp: 0.35 });
  kit.tally({ kills: 3 + level, gold: 12 * level });
  for (let i = 0; i < 150 && !kit.skillsReady(); i++)
    await new Promise((r) => setTimeout(r, 100));
  w.__kinds = await w.__packKinds(kit, prefer);
  kit.hush({ clear: true });
  const { config } = await kit.load("config");
  config.DEBUG.god = false;
  kit.player().pickupRadius = 60;
};

/**
 * In the page, each frame of a weak beat: two small packs walking in close from either side at the first frame
 * (`life` times their own, so each takes several blows), a third later; the hero stands and fights (a melee hero
 * steps up to the nearest), her life kept from running out. Each kill is marked (kill1, kill2...).
 */
const weakStep = (
  kit: any,
  f: number,
  lead: number,
  life: number,
  melee: boolean,
) => {
  const w = window as any;
  const world = kit.game.world;
  const p = kit.player();
  if (f === -lead) {
    w.__kills0 = world.kills;
    kit.pack({
      count: 3,
      angle: -0.3,
      spread: 0.9,
      kinds: w.__kinds,
      from: 0.62,
      depth: 0.1,
      life,
    });
    kit.pack({
      count: 2,
      angle: Math.PI + 0.4,
      spread: 0.7,
      kinds: w.__kinds,
      from: 0.7,
      depth: 0.1,
      life,
    });
  }
  if (f === 90)
    kit.pack({
      count: 2,
      angle: 1.6,
      spread: 0.6,
      kinds: w.__kinds,
      from: 1.0,
      depth: 0.1,
      life,
    });
  const killed = world.kills - w.__kills0;
  if (killed > 0) kit.mark(`kill${killed}`, f);
  // God mode is off: hurt, never felled.
  if (p.life < p.maxLife * 0.4) p.life = p.maxLife * 0.4;
  const near = kit.nearest();
  if (melee && near && Math.hypot(near.x - p.x, near.y - p.y) > 55)
    kit.steer(near.x - p.x, near.y - p.y);
  else kit.steer(0, 0);
};

/**
 * In the page, each frame of a montage beat: a level gained at each of `at`'s frames, as the game gains one (its
 * level's life, its sound, the run's own level-up screen, real cards rolled for the build), and the gauntlet gliding
 * onto a card and clicking it `hold[i]` frames later; the card's tree comes up beside the cards as the cursor reaches
 * it. The card taken is a new skill where one's on offer, else one that readies an evolution, else a new passive, so the
 * slots fill. Marks open0.., pick0...
 */
const montageStep = (kit: any, f: number, at: number[], hold: number[]) => {
  const w = window as any;
  const game = kit.game;
  const { life, audio } = kit.mods;
  const i = at.findIndex((a, k) => f >= a && f <= a + hold[k] + 1);
  if (f === at[0] - 1) {
    kit.pointer = { x: window.innerWidth * 0.62, y: window.innerHeight * 0.62 };
    kit.cursor(true);
  }
  if (f === at.at(-1)! + hold.at(-1)! + 8) kit.cursor(false);
  if (i < 0) return;
  const a = at[i];
  const cards = () =>
    [...document.querySelectorAll(".d2-choice")].filter(
      (c: any) => c.getBoundingClientRect().width > 0,
    ) as HTMLElement[];
  if (
    f === a ||
    (f < a + 4 && game.state === "playing" && !game.pendingLevelUps)
  ) {
    // A level, as the game's gainXp gives one; the run's own update offers its screen next frame.
    const player = game.world.player;
    game.level = game.build.level = player.level = game.level + 1;
    (game.build.history ??= []).push("level");
    life.gainLevelLife(player);
    game.pendingLevelUps++;
    audio.play("levelUp");
  }
  if (game.state !== "levelUp") return;
  kit.mark(`open${i}`, f);
  const opened = kit.marks[`open${i}`];
  if (f === opened + 1) {
    // Which card: a new skill, else one that readies an evolution, else a new passive, else the first.
    const score = (c: HTMLElement) => {
      const text = c.textContent ?? "";
      if (/new skill/i.test(text)) return 4;
      if (c.classList.contains("evolves")) return 3;
      if (/new passive/i.test(text)) return 2;
      return 1;
    };
    const list = cards();
    w.__pick = list.reduce(
      (best, c, k) => (score(c) > score(list[best]) ? k : best),
      0,
    );
    w.__from = { ...kit.pointer };
  }
  const card = cards()[w.__pick ?? 0];
  const glide = Math.max(6, hold[i] - 8);
  const t = (f - opened - 2) / glide;
  if (card && t > 0 && t < 1) kit.glide(w.__from, card, t);
  if (card && t >= 1 && !w[`__entered${i}`]) {
    w[`__entered${i}`] = true;
    // The tree turns to the card's page as the pointer comes onto it (d2hud.ts levelUp's mouseenter).
    card.dispatchEvent(new MouseEvent("mouseenter"));
    kit.mouse(card);
  }
  if (f === opened + 2 + glide + 2) {
    kit.mouse(card, { click: true });
    // The click counts once the screen's grace is up; its key is the sure way.
    if (game.state === "levelUp") kit.key(`Digit${(w.__pick ?? 0) + 1}`);
    kit.mark(`pick${i}`, f);
  }
};

/**
 * The montage's picks: a level every so many frames, the gap closing (0.7 s down to 0.4 s), the cursor on its card for
 * all but the last few frames of each.
 */
const MONTAGE_AT = [0, 42, 78, 108, 134];
const MONTAGE_HOLD = [34, 28, 24, 20, 18];

/** The strong half's horde: the busiest 4.5 s of each strong beat. */
const STRONG_SPAN = 270;

/**
 * In the page, in a strong beat's setup: the build at its level, dressed as a late run is, the field cleared for the
 * beat's own horde.
 */
const strongSetup = async (
  kit: any,
  build: any,
  dress: any,
  prefer: string[],
) => {
  const w = window as any;
  kit.takeInput();
  await kit.grant(build);
  await kit.dress(dress);
  kit.tally({ kills: 6240, gold: 3810 });
  for (let i = 0; i < 150 && !kit.skillsReady(); i++)
    await new Promise((r) => setTimeout(r, 100));
  w.__kinds = await w.__packKinds(kit, prefer);
  kit.hush({ clear: true });
  kit.player().pickupRadius = 300;
};

/** The Hell builds, ten skills and ten passives each, their evolutions in. */
const SORCERESS = {
  level: 84,
  skills: {
    meteor: 1,
    fireWall: 1,
    hydra: 8,
    inferno: 8,
    frozenOrb: 1,
    blizzard: 1,
    chainLightning: 1,
    thunderStorm: 1,
    nova: 6,
    glacialSpike: 1,
  },
  passives: {
    fireMastery: 6,
    warmth: 4,
    enchant: 4,
    lightningMastery: 4,
    coldMastery: 4,
    energyShield: 3,
    fcr: 5,
    frw: 3,
    vitality: 3,
    replenish: 3,
  },
  xp: 0.38,
  might: 9,
};
const BARBARIAN = {
  level: 83,
  skills: {
    whirlwind: 10,
    frenzy: 1,
    concentrate: 1,
    berserk: 1,
    leapAttack: 1,
    whirlingAxes: 1,
    battleOrders: 1,
    battleCommand: 1,
    warCry: 6,
    bash: 6,
  },
  passives: {
    swordMastery: 6,
    axeMastery: 6,
    ironSkin: 5,
    naturalResistance: 4,
    increasedStamina: 3,
    increasedSpeed: 5,
    throwingMastery: 3,
    findItem: 2,
    vitality: 4,
    frw: 3,
  },
  xp: 0.52,
  might: 9,
};
const NECROMANCER = {
  level: 85,
  skills: {
    revive: 1,
    corpseExplosion: 10,
    boneSpirit: 1,
    poisonNova: 1,
    raiseSkeletalMage: 8,
    ironGolem: 1,
    amplifyDamage: 6,
    bonePrison: 4,
    terror: 3,
    lifeTap: 4,
  },
  passives: {
    skeletonMastery: 6,
    boneArmor: 4,
    boneWall: 4,
    lowerResist: 4,
    golemMastery: 4,
    summonResist: 4,
    fcr: 4,
    frw: 3,
    vitality: 3,
    telekinesis: 2,
  },
  xp: 0.27,
  might: 9,
};

/** The page helpers the beats share, sent as source ahead of a beat's setup. */
const HELPERS = [
  `window.__packKinds = ${packKinds.toString()};`,
  `window.__busyFrame = ${busy.toString()};`,
  `window.__weakSetup = ${weakSetup.toString()};`,
  `window.__weakStep = ${weakStep.toString()};`,
  `window.__montageStep = ${montageStep.toString()};`,
  `window.__strongSetup = ${strongSetup.toString()};`,
  `window.__MONTAGE = ${JSON.stringify({ at: MONTAGE_AT, hold: MONTAGE_HOLD })};`,
  `window.__BUILDS = ${JSON.stringify({ sorceress: SORCERESS, barbarian: BARBARIAN, necromancer: NECROMANCER })};`,
  `window.__STRONG_SPAN = ${STRONG_SPAN};`,
].join("\n");

/** The strong beats' queries: Hell, ten slots, god mode (the kiting keeps the hero out of most of it anyway). */
const STRONG_QUERY = {
  sorceress: "class=sorceress&difficulty=hell&god&t=1370&slots=10&first=meteor",
  barbarian:
    "class=barbarian&difficulty=hell&god&t=1462&slots=10&first=whirlwind",
  necromancer:
    "class=necromancer&difficulty=hell&god&t=560&slots=10&first=revive",
};
/** The montage's: where each hero is headed, a few skills in, the slots mostly empty. */
const MONTAGE_START = {
  sorceress: {
    level: 31,
    skills: { fireBall: 6, chargedBolt: 4, hydra: 2 },
    passives: { warmth: 2, fireMastery: 2 },
  },
  barbarian: {
    level: 30,
    skills: { whirlwind: 4, doubleSwing: 5, bash: 3 },
    passives: { swordMastery: 3, ironSkin: 2 },
  },
  necromancer: {
    level: 32,
    skills: { raiseSkeleton: 6, teeth: 5, corpseExplosion: 3 },
    passives: { skeletonMastery: 3, boneArmor: 1 },
  },
};

const montageBeat = (
  cls: "sorceress" | "barbarian" | "necromancer",
  seed: number,
): Beat => ({
  // The build coming together: level after level, the run's own screen and its cards, one taken each time.
  name: `build${cls[0].toUpperCase()}${cls.slice(1, 4)}`,
  query: STRONG_QUERY[cls],
  seed,
  ready: playing,
  setup: new Function(
    "kit",
    `return (async () => {
      const start = ${JSON.stringify(MONTAGE_START[cls])};
      kit.takeInput();
      await kit.grant({ ...start, xp: 0.5, might: 4 });
      await kit.dress({ seed: ${seed}, minute: 18, bank: 1900 });
      kit.tally({ kills: 2140, gold: 1260 });
      for (let i = 0; i < 150 && !kit.skillsReady(); i++) await new Promise((r) => setTimeout(r, 100));
      window.__kinds = await window.__packKinds(kit);
      kit.hush({ clear: true });
      kit.player().pickupRadius = 300;
    })();`,
  ) as any,
  lead: 60,
  step: (kit: any, f: number) => {
    const w = window as any;
    if (f === -60)
      kit.surround({ count: 24, kinds: w.__kinds, rings: 2, life: 0.3 });
    if (f === 60)
      kit.surround({ count: 16, kinds: w.__kinds, rings: 1, life: 0.3 });
    w.__montageStep(kit, f, w.__MONTAGE.at, w.__MONTAGE.hold);
    kit.kite({ keep: 90, margin: 70 });
  },
  frames: MONTAGE_AT.at(-1)! + MONTAGE_HOLD.at(-1)! + 30,
});

const BEATS: Beat[] = [
  {
    // Weak: a level-2 Sorceress in the Blood Moor, Fire Bolt alone, a few Fallen and Zombies walking in on her; a bolt
    // at a time, two or three to drop each.
    name: "weakSorc",
    query: `class=sorceress&god&t=35&first=fireBolt`,
    seed: 81,
    ready: playing,
    setup: (kit: any) =>
      (window as any).__weakSetup(kit, 2, { fireBolt: 1 }, [
        "fallen1",
        "zombie1",
        "quillrat1",
      ]),
    lead: 40,
    step: (kit: any, f: number) =>
      (window as any).__weakStep(kit, f, 40, 3, false),
    frames: 300,
  },
  {
    // Weak: a level-2 Barbarian in the Cold Plains, Bash alone, stepping up to each monster and clubbing it again and
    // again.
    name: "weakBarb",
    query: `class=barbarian&god&t=95&first=bash`,
    seed: 82,
    ready: playing,
    setup: (kit: any) =>
      (window as any).__weakSetup(kit, 2, { bash: 1 }, [
        "fallen1",
        "zombie1",
        "quillrat1",
        "fallenshaman1",
      ]),
    lead: 40,
    step: (kit: any, f: number) =>
      (window as any).__weakStep(kit, f, 40, 3, true),
    frames: 300,
  },
  {
    // Weak: a level-3 Necromancer in the Stony Field, Teeth and a single skeleton, picking at a few monsters.
    name: "weakNecro",
    query: `class=necromancer&god&t=150&first=teeth`,
    seed: 83,
    ready: playing,
    setup: (kit: any) =>
      (window as any).__weakSetup(kit, 3, { teeth: 1, raiseSkeleton: 1 }, [
        "fallen1",
        "zombie1",
        "quillrat1",
      ]),
    lead: 70,
    step: (kit: any, f: number) =>
      (window as any).__weakStep(kit, f, 70, 3, false),
    frames: 300,
  },
  {
    // "A few moments later...": black, the line in D2's gold Exocet (font42, unsmoothed at a few times its pixels), as
    // the cartoon's card; a portal's whoosh under it. On the run's page for its fonts; the run is hushed beneath it.
    name: "card",
    query: `class=necromancer&god&t=150&first=teeth`,
    seed: 84,
    ready: playing,
    setup: async (kit: any) => {
      const { audio } = await kit.load("audio");
      kit.takeInput();
      kit.hush({ clear: true });
      audio.playMusic(null);
      audio.playAmbience(null);
      const font = kit.game.ui.fonts.font42;
      const lines = ["A Few Moments Later..."];
      const canvases = lines.map((line) => font.canvas(line, { shadow: true }));
      const widest = Math.max(
        ...canvases.map((c: HTMLCanvasElement) => c.width),
      );
      const scale = Math.min(3, (innerWidth * 0.7) / widest);
      const card = document.createElement("div");
      card.id = "v7-card";
      Object.assign(card.style, {
        position: "fixed",
        inset: "0",
        zIndex: "2147483646",
        background: "#000",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: `${Math.round(scale * 6)}px`,
      });
      for (const c of canvases) {
        Object.assign(c.style, {
          width: `${Math.round(c.width * scale)}px`,
          height: `${Math.round(c.height * scale)}px`,
          imageRendering: "pixelated",
        });
        card.append(c);
      }
      document.body.append(card);
    },
    lead: 10,
    step: (kit: any, f: number) => {
      kit.steer(0, 0);
      if (f === 4) kit.mods.audio.play("portal.enter");
    },
    frames: 120,
  },
  montageBeat("sorceress", 85),
  montageBeat("barbarian", 86),
  montageBeat("necromancer", 87),
  {
    // Strong: the Sorceress on Hell in the Chaos Sanctuary, ten skills: Meteors, Fire Walls, Hydras and Infernos, a
    // Blizzard, Frozen Orbs, Chain Lightning and the Thunder Storm through Venom Lords and Doom Knights closing in.
    name: "strongSorc",
    query: STRONG_QUERY.sorceress,
    seed: 91,
    ready: playing,
    setup: async (kit: any) => {
      const w = window as any;
      await w.__strongSetup(
        kit,
        w.__BUILDS.sorceress,
        {
          seed: 701,
          minute: 30,
          bank: 5480,
          worn: [
            "weapon",
            "shield",
            "head",
            "body",
            "gloves",
            "belt",
            "boots",
            "amulet",
            "ring1",
            "ring2",
          ],
        },
        ["megademon3", "doomknight1", "doomknight3"],
      );
      kit.player().castSpeed *= 0.55;
    },
    lead: 150,
    step: (kit: any, f: number) => {
      const w = window as any;
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -150)
        kit.surround({ count: 56, kinds: w.__kinds, rings: 3, life: 0.4 });
      const sides = [0.2, -1.2, 1.1, -0.5, 2.1, -1.8, 0.7];
      if (f >= -130 && f % 26 === 0 && f < 420) {
        const n = Math.floor(f / 26) + 8;
        kit.pack({
          count: 15,
          angle: heading + sides[n % sides.length],
          spread: 1.4,
          kinds: [w.__kinds[n % w.__kinds.length]],
          life: 0.4,
        });
      }
      w.__busyFrame(kit, f, 419, 150, w.__STRONG_SPAN);
      kit.kite({
        keep: 70,
        margin: 60,
        turn: f === -150 ? 1 : f === 200 ? -1 : undefined,
      });
    },
    frames: 420,
  },
  {
    // Strong: the Barbarian on Hell in Act V's Bloody Foothills, Rakescar and Griswold's Edge in his hands,
    // whirlwinding through the horde wherever he's steered, his shouts round him.
    name: "strongBarb",
    query: STRONG_QUERY.barbarian,
    seed: 92,
    ready: playing,
    setup: async (kit: any) => {
      const w = window as any;
      const game = kit.game;
      await w.__strongSetup(
        kit,
        w.__BUILDS.barbarian,
        {
          seed: 702,
          minute: 30,
          bank: 4960,
          worn: [
            "head",
            "body",
            "gloves",
            "belt",
            "boots",
            "amulet",
            "ring1",
            "ring2",
          ],
        },
        [],
      );
      const gear = game.save.equippedByClass.barbarian;
      gear.weapon = await kit.unique("Rakescar", 30);
      gear.shield = await kit.unique("Griswold's Edge", 30);
      game.refreshGear();
      kit.player().castSpeed *= 0.7;
    },
    lead: 120,
    step: (kit: any, f: number) => {
      const w = window as any;
      const world = kit.game.world;
      const p = kit.player();
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -120)
        kit.surround({ count: 40, kinds: w.__kinds, rings: 2, life: 0.8 });
      const sides = [0.25, -0.6, 0.7, -0.3, 1.0, -0.9];
      if (f >= -100 && f % 30 === 0 && f < 420) {
        const n = Math.floor(f / 30) + 8;
        kit.pack({
          count: 18,
          angle: heading + sides[n % sides.length],
          spread: 0.9,
          kinds: [w.__kinds[n % w.__kinds.length]],
          life: 0.8,
        });
      }
      w.__busyFrame(kit, f, 419, 150, w.__STRONG_SPAN);
      // Into the thick of them: the middle of the nearest pack ahead of him (not behind).
      let goal = null;
      let bestScore = -Infinity;
      for (const e of world.enemies) {
        if (e.dead || e.rank === "breakable") continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 90 || d > 420) continue;
        const ahead = Math.cos(Math.atan2(dy, dx) - heading);
        if (ahead < 0.1) continue;
        let crowd = 0;
        for (const o of world.enemies)
          if (!o.dead && Math.hypot(o.x - e.x, o.y - e.y) < 90) crowd++;
        const score = crowd + 3 * ahead - d / 120;
        if (score > bestScore) [goal, bestScore] = [e, score];
      }
      const hide = (kit.game.scenery?.tall ?? [])
        .filter((o: any) => Math.hypot(o.x - p.x, o.y - p.y) < 500)
        .flatMap((o: any) => [
          { x: o.x, y: o.y - 50 },
          { x: o.x, y: o.y - 110 },
        ]);
      kit.kite({
        keep: 20,
        margin: 30,
        goal: goal && { x: goal.x, y: goal.y },
        goalPull: 3.2,
        turnRate: 2.2,
        avoid: hide,
        turn: f === -120 ? 1 : f === 240 ? -1 : undefined,
      });
    },
    frames: 420,
  },
  {
    // Strong: the Necromancer on Hell in the Lost City, Revive's army and his Skeletal Mages round him, Corpse
    // Explosion going off through the horde in chains, Bone Spirits and Poison Nova, an Iron Golem.
    name: "strongNecro",
    query: STRONG_QUERY.necromancer,
    seed: 93,
    ready: playing,
    setup: async (kit: any) => {
      const w = window as any;
      await w.__strongSetup(
        kit,
        w.__BUILDS.necromancer,
        {
          seed: 703,
          minute: 30,
          bank: 5120,
          worn: [
            "weapon",
            "shield",
            "head",
            "body",
            "gloves",
            "belt",
            "boots",
            "amulet",
            "ring1",
            "ring2",
          ],
        },
        ["zombie5", "sandraider2", "sandleaper3"],
      );
      kit.player().castSpeed *= 0.6;
    },
    lead: 300,
    step: (kit: any, f: number) => {
      const w = window as any;
      const heading = kit.kiteState?.heading ?? 0;
      if (f === -300)
        kit.surround({ count: 50, kinds: w.__kinds, rings: 2, life: 0.4 });
      const sides = [0.3, -1.1, 1.2, -0.4, 2.0, -1.9, 0.8];
      if (f >= -260 && f % 26 === 0 && f < 420) {
        const n = Math.floor(f / 26) + 8;
        kit.pack({
          count: 16,
          angle: heading + sides[n % sides.length],
          spread: 1.4,
          kinds: [w.__kinds[n % w.__kinds.length]],
          life: 0.4,
        });
      }
      w.__busyFrame(kit, f, 419, 150, w.__STRONG_SPAN);
      kit.kite({
        keep: 90,
        margin: 70,
        turn: f === -300 ? 1 : f === 200 ? -1 : undefined,
      });
    },
    frames: 420,
  },
  {
    // The close: the title, its burning DIABLO II and SURVIVORS fading in from black over its music.
    name: "title",
    query: "",
    seed: 99,
    ready: (kit: any) => !!kit.game.frontend?.open,
    setup: async (kit: any) => {
      const { audio } = await kit.load("audio");
      audio.playMusic(null);
      await kit.game.frontend.title();
      audio.playMusic("title");
    },
    frames: 260,
  },
];

/** The cuts, hard; each `still` is a frame for the contact sheet. */
type Shot = Cut & { still: number; title: string };

const marksOf = (beat: string) =>
  JSON.parse(readFileSync(join(out, `${beat}.json`), "utf8")).marks as Record<
    string,
    number
  >;

/** The strong half's order: the strongest last. */
const STRONG = ["strongBarb", "strongNecro", "strongSorc"];
/** The montage in the same order as the strong half. */
const BUILD_OF: Record<string, string> = {
  strongSorc: "buildSorc",
  strongBarb: "buildBarb",
  strongNecro: "buildNecr",
};

function placeCuts(): Shot[] {
  const weak = (beat: string, title: string): Shot => {
    const m = marksOf(beat);
    // Three and a half seconds that hold a kill or two: from a little before the first.
    const first = m.kill1 ?? 90;
    const from = Math.max(0, Math.min(300 - 210, first - 100));
    // Act I's track past its quiet opening, carried across the three.
    const opens = beat === "weakBarb";
    return {
      beat,
      from,
      to: from + 210,
      music: 1.3,
      musicContinues: !opens,
      musicFrom: opens ? 10 : undefined,
      still: Math.min(from + 200, first + 4),
      title,
    };
  };
  const build = (beat: string): Shot => {
    const m = marksOf(beat);
    const last = MONTAGE_AT.length - 1;
    return {
      beat,
      from: m.open0 - 1,
      to: m[`pick${last}`] + 9,
      music: 1.2,
      musicContinues: true,
      still: m.open2 + 10,
      title: beat,
    };
  };
  const strong = (beat: string, i: number): Shot => {
    const m = marksOf(beat);
    // Each carries on the montage's track: the music runs on from the card to the title.
    return {
      beat,
      from: m.peak,
      to: m.peak + STRONG_SPAN,
      music: 0.6,
      musicContinues: true,
      still: m.peak + 150,
      title: `${beat}-${i}`,
    };
  };
  const [b0] = STRONG.map((s) => BUILD_OF[s]);
  return [
    // The weak half in the strong half's order, so the same three come back.
    weak("weakBarb", "weak-barbarian"),
    weak("weakNecro", "weak-necromancer"),
    weak("weakSorc", "weak-sorceress"),
    {
      beat: "card",
      from: 0,
      to: 105,
      volume: 1.4,
      music: 0,
      still: 50,
      title: "card",
    },
    // The montage opens the strong half's track (past its quiet opening), and the rest carry it on.
    ...STRONG.map((s) => ({
      ...build(BUILD_OF[s]),
      musicContinues: BUILD_OF[s] !== b0,
      musicFrom: BUILD_OF[s] === b0 ? 12 : undefined,
    })),
    ...STRONG.map(strong),
    // The title over the strong half's track, carried on and fading out with the picture (the title's own music opens
    // too quietly for two seconds).
    {
      beat: "title",
      from: 40,
      to: 150,
      music: 1,
      musicContinues: true,
      musicFadeOut: 1.6,
      fadeOut: 20,
      still: 100,
      title: "title",
    },
  ];
}

/** A frame of each shot, at its moment in the cut, in one sheet. */
function contactSheet(cuts: Shot[]) {
  const dir = join(out, "sheet");
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  cuts.forEach((cut, i) => {
    let at = 0;
    for (const other of cuts) {
      if (other === cut) break;
      at += other.to - other.from;
    }
    at += Math.max(0, Math.min(cut.to - cut.from - 1, cut.still - cut.from));
    execFileSync("ffmpeg", [
      "-v",
      "error",
      "-y",
      "-ss",
      (at / FPS).toFixed(3),
      "-i",
      join(out, VIDEO),
      "-frames:v",
      "1",
      "-vf",
      "scale=640:360",
      join(dir, `${i}.jpg`),
    ]);
  });
  const columns = 4;
  const rows = Math.ceil(cuts.length / columns);
  const file = join(out, VIDEO.replace(".mp4", "-sheet.jpg"));
  execFileSync("ffmpeg", [
    "-v",
    "error",
    "-y",
    "-i",
    join(dir, "%d.jpg"),
    "-vf",
    `tile=${columns}x${rows}:padding=4:color=black`,
    "-frames:v",
    "1",
    file,
  ]);
  rmSync(dir, { recursive: true, force: true });
  console.error(file);
}

const command = args[0];
if (command === "capture") {
  const only = opt("only", "").split(",").filter(Boolean);
  const browser = await launch({ port, gpu: !flag("swiftshader"), ...VIEW });
  try {
    for (const beat of BEATS) {
      if (only.length && !only.includes(beat.name)) continue;
      const started = Date.now();
      const setup = beat.setup ?? (() => {});
      await captureBeat(
        browser,
        {
          ...beat,
          setup: new Function(
            "kit",
            `${HELPERS} return (${setup.toString()})(kit);`,
          ) as any,
        },
        base,
        out,
        {
          every: Number(opt("every", "1")),
          limit: Number(opt("limit", "Infinity")),
          probe: opt("probe", "") ? readFileSync(opt("probe", ""), "utf8") : "",
        },
      );
      console.error(
        `[${beat.name}] captured in ${Math.round((Date.now() - started) / 1000)} s`,
      );
    }
  } finally {
    await browser.close();
  }
} else if (command === "mix") {
  await mixSoundtrack(out, placeCuts(), { fadeOut: 0.4 });
} else if (command === "encode") {
  await encode(out, placeCuts(), [
    { file: VIDEO, maxrate: 12 },
    // Under 30 MB, for the feeds' upload caps.
    {
      file: VIDEO.replace(".mp4", "-small.mp4"),
      maxrate: 5,
      crf: 22,
      audioKbps: 160,
    },
  ]);
} else if (command === "sheet") {
  contactSheet(placeCuts());
} else if (command === "deliver") {
  const to = opt("to", "");
  if (!to) throw new Error("deliver: --to <dir>");
  mkdirSync(to, { recursive: true });
  for (const file of [
    VIDEO,
    VIDEO.replace(".mp4", "-small.mp4"),
    VIDEO.replace(".mp4", "-sheet.jpg"),
  ]) {
    copyFileSync(join(out, file), join(to, file));
    console.error(
      `${join(to, file)} (${(statSync(join(to, file)).size / 1e6).toFixed(1)} MB)`,
    );
  }
} else {
  console.error(
    "usage: node tools/video/v7.ts capture|mix|encode|sheet|deliver [options]",
  );
  process.exit(1);
}
