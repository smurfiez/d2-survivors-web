// A restored act start is the hero the run had (HOR-385), for every class: a harness checkpoint (checkpoint.ts) and
// Save and Exit → CONTINUE (resume.ts, runSave.ts) alike. The run here is played as the game plays one: each level
// gained (its life and its gear's per-level stats), its card picked, chests opened, and the class's own upkeep run
// frame by frame between them (Kit.update: the Barbarian's Strength is kept there). The hero wears gear (a weapon in
// each hand where the class can, per-level stats, +skills, attributes), has Charsi's ranks (whole ones and HOR-380's
// past the maximum), passives and masteries, attribute and tree picks, banked stat points spent and unspent (HOR-389),
// a rested skill (HOR-373) and, continued past
// Baal, HOR-375's extra slots. No skill is cast: what a skill's buff adds is the run's at that moment, not the build's,
// and comes back as the skill casts again (checkpoint.ts).
import { describe, expect, onTestFinished, test } from 'vitest';
import { castWorld, SKILLS } from './castWorld.ts';
import { kitFor, ROSTER, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import { runTimers } from '../src/game/effects.ts';
import { capture, diffStats, playerStats, restore, type Checkpoint, type CheckpointHost, type RunCounters } from '../src/game/checkpoint.ts';
import { MAX_SKILLS, SLOTS_PER_DIFFICULTY } from '../src/game/config.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { activeGear, applyGear, gearLevelUp, gearTotals, requiredLevel, setGearLevelRule, type Item } from '../src/game/items.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { applyPowerUps, applyRunPowerUps, loadSave, savedRun, writeSave, type Equipped, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { captureRun, readSavedRun, restoreRun } from '../src/game/resume.ts';
import { RunSaver } from '../src/game/runSave.ts';
import { updateSkills } from '../src/game/skills.ts';
import { strikeStats } from '../src/game/strikes.ts';
import type { PassiveId, SkillId, World } from '../src/game/types.ts';
import {
  applyChoice,
  ATTRIBUTE_POINTS,
  ATTRIBUTES,
  autoAssign,
  bankPoints,
  MAX_TREE_PICKS,
  newBuild,
  openChest,
  passiveSlots,
  rollChoices,
  settleBanked,
  spendPoints,
  syncPassives,
  type Build,
  type Choice,
} from '../src/game/upgrades.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

void SKILLS;
const DT = 1 / 60;

/** A save as this version writes it, with Charsi's ranks: whole ones, and Vitality's and Strength's past the maximum. */
const saveWith = (cls: ClassName, equipped: Equipped): Save => ({
  version: 8,
  gold: 0,
  ranks: { strength: 10, dexterity: 3, vitality: 10, energy: 2, goldFind: 2, magicFind: 1 },
  extraRanks: { strength: 3, vitality: 5 },
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: { [cls]: equipped },
  stockByClass: {},
  gambleByClass: {},
});

let ids = 0;
const item = (base: string, type: Item['type'], mods: Item['mods']): Item => ({ id: `i${++ids}`, base, type, rarity: 'rare', name: base, level: 30, mods });

/** What the class wears: a weapon in each hand for the Barbarian (two swords) and the Assassin (two claws). */
function gearFor(cls: ClassName): Equipped {
  const hand = cls === 'assassin' ? 'Katar' : 'Short Sword';
  const weapon = (attack: number) => item(hand, 'weapon', [{ stat: 'attackDamage', value: attack, implicit: true }, { stat: 'strength', value: 8 }, { stat: 'lifePerLevel', value: 12 }]);
  const dual = cls === 'barbarian' || cls === 'assassin';
  return {
    weapon: weapon(60),
    shield: dual ? weapon(35) : item('Buckler', 'shield', [{ stat: 'life', value: 25 }, { stat: 'fireResist', value: 20 }]),
    body: item('Breast Plate', 'body', [{ stat: 'vitality', value: 15 }, { stat: 'vitalityPerLevel', value: 4 }, { stat: 'damageReduction', value: 6 }, { stat: 'life', value: 40 }]),
    amulet: item('Amulet', 'amulet', [{ stat: 'allSkills', value: 1 }, { stat: 'dexterity', value: 10 }, { stat: 'energy', value: 10 }]),
    ring1: item('Ring', 'ring', [{ stat: 'fcr', value: 10 }, { stat: 'regen', value: 3 }, { stat: 'deadlyPerLevel', value: 6 }]),
    boots: item('Boots', 'boots', [{ stat: 'frw', value: 20 }]),
  };
}

/**
 * Game as a restore sees it, without Pixi: a new run is made as Game.reset makes it, with the save's ranks and gear, of
 * which only what works at her level gives anything (HOR-451): `refreshGear` swaps it as Game.refreshGear does, on a
 * level-up and as a restore settles.
 */
function fakeGame(cls: ClassName, save: () => Save) {
  const kit = kitFor(cls)!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  let gear: { equipped: Equipped; inventory: Item[] } = { equipped: save().equippedByClass[cls] ?? {}, inventory: [] };
  let gearOn: Equipped = {};
  const refreshGear = () => {
    const { player } = world;
    const now = activeGear(gear.equipped, player.level, cls);
    const slots = Object.keys({ ...now, ...gearOn }) as (keyof Equipped)[];
    if (slots.every((slot) => now[slot] === gearOn[slot])) return;
    const life = player.life;
    applyGear(player, gearTotals(gearOn), -1);
    applyGear(player, gearTotals(now), 1);
    syncPassives(player, build.passives);
    player.life = Math.min(life, player.maxLife);
    gearOn = now;
  };
  const host: CheckpointHost & { refreshGear: () => void; gearOn: () => Equipped } = {
    refreshGear,
    gearOn: () => gearOn,
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    state: 'playing',
    cls: () => cls,
    difficulty: () => 'normal',
    run: () => run,
    setRun: (r) => (run = r),
    gear: () => gear,
    setGear: (equipped, inventory) => (gear = { equipped, inventory }),
    gearTotals: () => gearTotals(gearOn),
    reset() {
      build = newBuild(kit);
      applyRunPowerUps(save(), build);
      const player = newPlayer(cls, {} as HeroView);
      applyPowerUps(save(), player);
      gearOn = activeGear(gear.equipped, player.level, cls);
      applyGear(player, gearTotals(gearOn), 1);
      player.life = player.maxLife;
      world = { ...castWorld(cls, [], player), belt: newBelt(2), events: [{ type: 'act', index: 0 }] } as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => refreshGear(),
    travel: async (_to, into) => {
      world.act = into ?? world.act + 1;
      world.actStart = world.time;
    },
    stopTicker: () => {},
    onActStart: () => {},
  };
  host.reset();
  return host;
}

/** A second of the class's upkeep, as Game.update runs it each frame (its timers, then Kit.update), with no skill cast. */
function upkeep(host: CheckpointHost, seconds = 1) {
  for (let t = 0; t < seconds; t += DT) {
    host.world.time += DT;
    runTimers(host.world);
    host.build.kit.update?.(host.world, DT);
  }
}

/** Five points of an attribute, the next in turn, as a full build's level-up gives them. */
function attributePick(build: Build): Choice {
  const attribute = ATTRIBUTES[(build.history ?? []).length % ATTRIBUTES.length];
  return { type: 'attribute', attribute, points: build.attributes[attribute] + ATTRIBUTE_POINTS };
}

/** +1 to the tree of the build's first skill, while it takes one. */
function treePick(build: Build): Choice | null {
  const held = build.skills[0];
  const tree = SKILLS[held.id].tree;
  if (!tree || build.trees[tree - 1] >= MAX_TREE_PICKS) return null;
  return { type: 'tree', tree, name: '', level: build.trees[tree - 1] + 1, icon: held.id };
}

/**
 * A level gained, as Game.gainXp gives it (worn gear its level reaches coming on, HOR-451), then its card: `pick` if
 * given, else one of the cards offered.
 */
function levelUp(host: ReturnType<typeof fakeGame>, pick?: Choice) {
  const { player } = host.world;
  const run = host.run();
  run.level++;
  host.build.level = player.level = run.level;
  (host.build.history ??= []).push('level');
  settleBanked(host.build);
  gainLevelLife(player);
  gearLevelUp(player, host.gearTotals(), run.level - 1);
  host.refreshGear();
  const offered = rollChoices(host.build);
  applyChoice(host.build, host.world, pick ?? (offered.length ? offered[Math.floor(simRandom() * offered.length)] : attributePick(host.build)));
  upkeep(host);
}

/** Passives taken early, three levels each: by default the class's first three own ones (its masteries and the like). */
function masteries(host: ReturnType<typeof fakeGame>, passives?: PassiveId[]) {
  const own = passives ?? (Object.keys(host.build.kit.passives).slice(0, 3) as PassiveId[]);
  for (const id of own) for (let level = 1; level <= 3; level++) levelUp(host, { type: 'passive', id, level });
}

/** A run of `cls` played to `levels` and into Act III, its stats as the act begins. */
function playToActIII(
  cls: ClassName,
  levels: number,
  { continued = false, passives, gear = gearFor(cls) }: { continued?: boolean; passives?: PassiveId[]; gear?: Equipped } = {},
) {
  let save = saveWith(cls, gear);
  const host = fakeGame(cls, () => save);
  // A run gone on past Baal into Nightmare (HOR-375): two more slots of each.
  if (continued) host.build.slots = MAX_SKILLS + SLOTS_PER_DIFFICULTY;
  upkeep(host);
  // The run's first card at once, as Game offers it (HOR-420): its first tree's skill.
  applyChoice(host.build, host.world, rollChoices(host.build, 3, 'first')[0]);
  masteries(host, passives);
  for (let i = 0; i < levels; i++) {
    levelUp(host);
    if (i % 5 === 4) openChest(host.build, host.world, i % 10 === 9);
    // Five points of an attribute and +1 to a tree now and then, as a full build's level-ups give them.
    if (i % 7 === 3) {
      applyChoice(host.build, host.world, attributePick(host.build));
      const tree = treePick(host.build);
      if (tree) applyChoice(host.build, host.world, tree);
    }
    // A level banked as D2's unspent stat points (HOR-389), some spent by hand and some by AUTO STATS.
    if (i % 7 === 5) {
      bankPoints(host.build);
      spendPoints(host.build, host.world.player, ATTRIBUTES[i % ATTRIBUTES.length], 3);
      if (i % 14 === 5) autoAssign(host.build, host.world.player);
    }
  }
  // And points still unspent as the act begins.
  bankPoints(host.build);
  spendPoints(host.build, host.world.player, 'vitality');
  // Rested from its slot (HOR-373).
  host.build.skills[0].rested = true;
  upkeep(host, 2);
  const { world } = host;
  world.act = 2;
  world.actStart = world.time;
  world.kills = 2500;
  return { host, save: () => save, replace: (s: Save) => (save = s) };
}

/** Everything the replay gives the hero, the strike stats with it. */
const numbers = (host: CheckpointHost) => ({ stats: playerStats(host.world.player), strikes: { ...strikeStats(host.world.player) } });
/** The same numbers, to a millionth (diffStats): sums taken in another order differ in their last bits. */
const expectSame = (now: ReturnType<typeof numbers>, was: ReturnType<typeof numbers>) => expect(diffStats(was, now)).toEqual([]);

const CASES = ROSTER.flatMap(({ id }) => [{ cls: id, continued: false }, ...(id === 'barbarian' || id === 'druid' ? [{ cls: id, continued: true }] : [])]);

describe('a restored act start is the hero the run had (HOR-385)', () => {
  test.each(CASES)('$cls (continued: $continued): through a harness checkpoint', async ({ cls, continued }) => {
    seedRandom(31);
    const { host: was, save } = playToActIII(cls, 36, { continued });
    expect(Object.keys(was.build.passives).length).toBe(passiveSlots(was.build));
    const before = numbers(was);
    const cp: Checkpoint = JSON.parse(JSON.stringify(capture(was)));
    const now = fakeGame(cls, save);
    const { diff } = await restore(now, cp);
    // Exactly the run's as it's restored, before a frame has run, and after one.
    expect(diff).toEqual([]);
    expect(now.build.unspent).toBe(was.build.unspent);
    expect(now.build.attributes).toEqual(was.build.attributes);
    expectSame(numbers(now), before);
    upkeep(now);
    upkeep(was);
    expectSame(numbers(now), numbers(was));
  });

  test.each(CASES)('$cls (continued: $continued): through Save and Exit → CONTINUE', async ({ cls, continued }) => {
    seedRandom(37);
    const { host: was, save } = playToActIII(cls, 36, { continued });
    writeSave(save());
    const saved = readSavedRun(JSON.parse(JSON.stringify(captureRun(was, 3))), cls);
    expect(saved).not.toBeNull();
    const before = numbers(was);
    const now = fakeGame(cls, save);
    await restoreRun(now, saved!);
    expectSame(numbers(now), before);
    // The unspent stat points too (HOR-389), still to spend.
    expect(was.build.unspent).toBeGreaterThan(0);
    expect(now.build.unspent).toBe(was.build.unspent);
    expect(now.build.attributes).toEqual(was.build.attributes);
    upkeep(now);
    upkeep(was);
    expectSame(numbers(now), numbers(was));
  });

  test('worn gear that came on mid-run is on again after CONTINUE, and gear still waiting for her level stays off (HOR-451)', async () => {
    // The rule is off in the game (HOR-490, items.ts gearLevelRule); this keeps its path checked.
    setGearLevelRule(true);
    onTestFinished(() => setGearLevelRule(false));
    seedRandom(39);
    // The sword's +8 Strength is of the Ox (magicsuffix.txt levelreq 37), the ring's 6% mana stolen of the Vampire (74).
    const gear: Equipped = { ...gearFor('sorceress'), ring2: item('Ring', 'ring', [{ stat: 'manaLeech', value: 6 }]) };
    const { host: was, save } = playToActIII('sorceress', 36, { gear });
    const level = was.world.player.level;
    const reqs = Object.values(gear).map((it) => requiredLevel(it as Item, 'sorceress'));
    expect(reqs.some((req) => req > 1 && req <= level)).toBe(true);
    expect(reqs.some((req) => req > level)).toBe(true);
    expect(was.gearOn().weapon).toBe(gear.weapon);
    expect(was.gearOn().ring2).toBeUndefined();
    writeSave(save());
    const saved = readSavedRun(JSON.parse(JSON.stringify(captureRun(was, 3))), 'sorceress');
    const before = numbers(was);
    const now = fakeGame('sorceress', save);
    // A new run starts at level 1: the sword gives nothing until the restore's level reaches it.
    expect(now.gearOn().weapon).toBeUndefined();
    await restoreRun(now, saved as NonNullable<typeof saved>);
    expect(Object.keys(now.gearOn()).sort()).toEqual(Object.keys(was.gearOn()).sort());
    expectSame(numbers(now), before);
  });

  test("a Barbarian saved mid-Act III and CONTINUEd: his life, damage taken and masteries as they were", async () => {
    seedRandom(41);
    // Increased Stamina, Iron Skin and Axe Mastery on him: a share of his life, less damage taken, more physical damage.
    const game = playToActIII('barbarian', 40, { passives: ['increasedStamina', 'ironSkin', 'axeMastery'] as PassiveId[] });
    const { host: was } = game;
    for (const id of ['increasedStamina', 'ironSkin', 'axeMastery'] as PassiveId[]) expect(was.build.passives[id], id).toBeGreaterThanOrEqual(3);
    writeSave(game.save());
    const runSaver = new RunSaver(game.save, was);
    // Act III begins, carrying a chest in; it's opened mid-act, and the saved run has it opened.
    was.run().pendingChests = [true];
    runSaver.actBegan(3, 1);
    upkeep(was, 30);
    openChest(was.build, was.world, was.run().pendingChests.shift()!);
    runSaver.chestOpened();
    upkeep(was);
    const before = numbers(was);
    // Save and Exit, then CONTINUE.
    const loaded = loadSave('barbarian');
    const now = fakeGame('barbarian', () => loaded);
    await restoreRun(now, savedRun(loaded, 'barbarian')!);
    const { player } = now.world;
    expectSame(numbers(now), before);
    const hero = (p: typeof player) => ({ maxLife: p.maxLife, damageTaken: p.damageTaken, damageReduced: p.damageReduced ?? 0, physical: p.mastery.physical });
    const [a, b] = [hero(player), hero(was.world.player)];
    expect(a.maxLife).toBe(b.maxLife);
    expect(a.damageTaken).toBeCloseTo(b.damageTaken, 12);
    expect(a.damageReduced).toBeCloseTo(b.damageReduced, 12);
    expect(a.physical).toBeCloseTo(b.physical, 12);
    // Into Act III (world.act counts from 0).
    expect(now.world.act).toBe(2);
  });

  test("Battle Orders up at a checkpoint is the run's moment, not his build: it's back as he casts it again", async () => {
    // What the harness read as lost life and masteries ("maxLife 533 → 366, damageTaken 0.40 → 0.65, mastery.physical
    // 2.16 → 1.43"): Battle Orders' life and guard, which the restored hero has once it's cast, and his Strength, which
    // he had only from his first frame.
    seedRandom(43);
    const { host: was, save } = playToActIII('barbarian', 30);
    was.build.skills[1] = { id: 'battleOrders' as SkillId, level: 1, cooldown: 0 };
    const cast = (host: CheckpointHost) => {
      updateSkills(host.world, host.build, DT);
      upkeep(host, DT);
    };
    cast(was);
    const cp: Checkpoint = JSON.parse(JSON.stringify(capture(was)));
    const now = fakeGame('barbarian', save);
    const { diff } = await restore(now, cp);
    // Its life alone: it gives no Defense, as D2's, nor Damage Reduced (HOR-5089).
    expect(diff.map((line) => line.split(':')[0]).sort()).toEqual(['maxLife']);
    // Cast again once it's ready (at once, as CONTINUE starts the cooldowns over), it gives what it gave the run.
    for (const skill of now.build.skills) skill.cooldown = 0;
    cast(now);
    expectSame(numbers(now), numbers(was));
  });
});
