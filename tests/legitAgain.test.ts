// A hero made legit again (HOR-2926, the owner: "a re-draft + removing not legit items, makes the char legit"):
// Akara's re-draft gives back exactly what a legit hero of hers holds (resume.ts resetSnapshot, meta.ts legitMost),
// each item no play gives is told by its kind and its red line (saveCheck.ts itemFault), an edited save is legit again
// once nothing worn and no build fails (meta.ts legitAgain) and is sealed afresh, her standing says why her runs don't
// count, and a pre-cap hero and an edited save, re-drafted and stripped, send runs the leaderboard's own rules take.
import { readFileSync } from 'node:fs';
import { afterAll, beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { kitFor, type ClassName } from '../src/game/classes/index.ts';
import { newBelt } from '../src/game/belt.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { gearLevelUp, gearTotals, makeUnique, rollBase, type EquipSlot, type Item } from '../src/game/items.ts';
import { useItemStats } from '../src/game/itemStats.ts';
import { makeRecord, type RecordInput } from '../src/game/leaderboard.ts';
import { runSends } from './oldBuild/leaderboardSend.ts';
import { standingMarks, standingText } from '../src/game/leaderboardView.ts';
import { gainLevelLife } from '../src/game/life.ts';
import { bankHero, keepRedraft, keptHero, legitAgain, legitMost, loadSave, readSaveCode, redraftBuild, resetHero, saveCode, writeSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { cainGifts } from '../src/game/quests.ts';
import { redraftWritten, takeSnapshot, type RunCounters, type RunHost, type SavedRun } from '../src/game/resume.ts';
import { editedBlockers, FAULT_LINES, faultLine, heroProblem, itemFault, standing } from '../src/game/saveCheck.ts';
import { sealState } from '../src/game/saveSeal.ts';
import { openTerror } from '../src/game/terror.ts';
import type { World } from '../src/game/types.ts';
import { applyChoice, applyRedraft, d2StatPoints, heldPicks, newBuild, openChest, redraftChoices, redraftRoom, rollChoices, statPoints, type Build } from '../src/game/upgrades.ts';
import { breaches, type LegitContext } from '../src/leaderboard/legit.ts';
import { packItem } from '../src/leaderboard/pack.ts';
import { rollProblem } from '../src/leaderboard/rolls.ts';
import { CLASS_PASSIVES, CLASS_SKILLS, d2StatPointsAtClear, SHARED_PASSIVES } from '../src/leaderboard/rules.ts';
import { ITEM_STATS } from './fixtures.ts';
import { seedRandom } from './random.ts';
import { simRandom } from '../src/game/simRandom.ts';

const CLS = 'sorceress';
const KEY = 'd2-survivors/save/v1';

afterAll(() => useItemStats(null));
beforeEach(() => {
  localStorage.clear();
  // The game's rolls, each from a seed of its own (tests/setup.ts turns them off for every other test).
  (globalThis as { d2sItemSeeds?: boolean }).d2sItemSeeds = true;
});

/** A run's host without Pixi, as tests/resetWithRun.test.ts has it. */
function fakeHost(cls: ClassName) {
  const kit = kitFor(cls)!;
  let world!: World;
  let build!: Build;
  let run!: RunCounters;
  const host: RunHost = {
    get world() {
      return world;
    },
    get build() {
      return build;
    },
    cls: () => cls,
    difficulty: () => world.difficulty,
    run: () => run,
    setRun: (r) => {
      run = r;
    },
    gearTotals: () => gearTotals({}),
    reset() {
      build = newBuild(kit, 'normal');
      const player = newPlayer(cls, {} as HeroView);
      world = { difficulty: 'normal', time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: newBelt(2), enemies: [], pickups: [] } as unknown as World;
      run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
    },
    hold: () => {},
    loadSkillArt: async () => {},
    settle: () => {},
    travel: async () => {},
  };
  host.reset();
  return host;
}

/** Her bank at level 60, Normal's Baal fallen: a card at random each level, a chest now and then. */
function bankAt60(): SavedRun {
  seedRandom(11);
  const host = fakeHost(CLS);
  const { world, build } = host;
  for (let i = 0; i < 59; i++) {
    const run = host.run();
    run.level++;
    build.level = world.player.level = run.level;
    (build.history ??= []).push('level');
    gainLevelLife(world.player);
    gearLevelUp(world.player, host.gearTotals(), run.level - 1);
    const choices = rollChoices(build);
    applyChoice(build, world, choices[Math.floor(simRandom() * choices.length)]);
    if (i % 5 === 4) openChest(build, world, i % 10 === 9);
  }
  host.world.time = 1800;
  return JSON.parse(JSON.stringify(takeSnapshot(host)));
}

/** A save holding `hero` as her bank, Nightmare open. */
function saveWith(hero: SavedRun): Save {
  const save: Save = { ...loadSave(CLS), unlocked: { [CLS]: 'nightmare' } };
  bankHero(save, hero);
  return save;
}

/** A hero from before the chest cap (HOR-1487): `banks` chests' five points more than she should hold. */
function preCap(hero: SavedRun, banks: number): SavedRun {
  const copy: SavedRun = JSON.parse(JSON.stringify(hero));
  copy.build.history.push(...Array(banks).fill('bank'));
  copy.build.unspent = (copy.build.unspent ?? 0) + 5 * banks;
  return copy;
}

/** Her bank re-drafted at Akara's (resetHero, then Game.redraftKept's cards, the first of each hand), written back. */
function redraft(save: Save): SavedRun {
  expect(resetHero(save, CLS)).not.toBeNull();
  const hero = keptHero(save, CLS)!;
  const build = redraftBuild(save, kitFor(CLS)!, hero, 'nightmare');
  const world = fakeHost(CLS).world;
  let owed = hero.run.redraft ?? 0;
  for (let hand = 0; owed > 0 && redraftRoom(build) > 0 && hand < 400; hand++) {
    const choices = redraftChoices(build, owed, 'nightmare');
    if (choices.length === 0) break;
    owed -= applyRedraft(build, world, choices[0].choice, choices[0].levels).placed;
  }
  const drafted = redraftWritten(hero, build, owed);
  keepRedraft(save, CLS, drafted);
  return drafted;
}

/** Each of her skills and passives within its maximum and her slots, as the service holds them. */
function withinCaps(hero: SavedRun) {
  const passives = { ...SHARED_PASSIVES, ...CLASS_PASSIVES[CLS] };
  const slots = hero.build.slots ?? 6;
  return (
    hero.build.skills.length <= slots &&
    hero.build.skills.every((s) => s.level <= CLASS_SKILLS[CLS][s.id]) &&
    Object.entries(hero.build.passives).every(([id, level]) => (level ?? 0) <= passives[id]) &&
    Object.values(hero.build.passives).filter(Boolean).length <= slots
  );
}

describe("Akara's re-draft gives back a legit hero's points and picks", () => {
  test('levels: a hero within D2 keeps every point she earned', () => {
    const bank = bankAt60();
    const before = statPoints(bank.build);
    expect(before).toBeLessThanOrEqual(d2StatPoints(60, 'normal', 4));
    const save = saveWith(bank);
    redraft(save);
    expect(statPoints(keptHero(save, CLS)!.build)).toBe(before);
  });

  test("the capped chests: a pre-cap hero with 4,000 points comes out with D2's for her level, never more", () => {
    const hero = preCap(bankAt60(), 800);
    expect(statPoints(hero.build)).toBeGreaterThan(4000);
    const save = saveWith(hero);
    const kept = redraft(save);
    // Five a level past the first and Normal's Tome: what the chests' cap lets a legit hero hold.
    expect(statPoints(kept.build)).toBe(5 * 59 + 5);
    expect(kept.build.unspent).toBe(5 * 59 + 5);
    // Her levels stay where they were.
    expect(kept.build.history.filter((s) => s === 'level')).toHaveLength(59);
  });

  test("Lam Esen's Tome for each difficulty she reached: where she is, or the furthest she opened", () => {
    const bank = bankAt60();
    const kit = kitFor(CLS)!;
    const save = saveWith(bank);
    const base = 5 * 59;
    // Kept at Normal's Baal, Nightmare open: Normal's Tome.
    expect(legitMost(save, kit, bank).points).toBe(base + 5);
    // Nightmare's Baal fallen too (Hell open): two.
    save.unlocked = { [CLS]: 'hell' };
    expect(legitMost(save, kit, bank).points).toBe(base + 10);
    // Hell's Baal (the tiers open), replaying Normal: all three, as the service allows on every board.
    openTerror(save, CLS);
    expect(legitMost(save, kit, bank).points).toBe(base + 15);
    expect(legitMost(save, kit, bank).points).toBe(d2StatPointsAtClear(60));
    // Where she stands counts as well: in Hell's Act III with nothing opened past Normal.
    const fresh = saveWith(bank);
    expect(legitMost(fresh, kit, { ...bank, difficulty: 'hell', act: 3 }).points).toBe(base + 15);
    expect(legitMost(fresh, kit, { ...bank, difficulty: 'nightmare', act: 2 }).points).toBe(base + 5);
  });

  test("Charsi's ranks and Cain's gifts are outside her build: the re-draft keeps Charsi's, and gives the Tome back to read again (HOR-3213)", () => {
    const bank = bankAt60();
    // Charsi's ten ranks of Strength: fifty points the run started with (meta.ts applyRunPowerUps).
    bank.build.attributes.strength += 50;
    const save = saveWith(preCap(bank, 100));
    save.cain = { quests: { [CLS]: { N3: 's' } } } as Save['cain'];
    const gifts = cainGifts(save, CLS);
    expect(gifts.attributes.strength).toBe(5);
    expect(resetHero(save, CLS)).toBe('free');
    // Her Strength as the reset leaves it: Charsi's fifty, none of her own.
    expect(keptHero(save, CLS)!.build.attributes.strength).toBe(50);
    // The Tome is Cain's to hand over again, its five to place where she likes; never in her build.
    expect(save.cain!.quests![CLS]!.N3).toBe('o');
    expect(cainGifts(save, CLS).attributes.strength).toBe(0);
  });

  test('skills and passives fall to their caps and slots: an edited 50-level skill gives back no more than a build holds', () => {
    const bank = bankAt60();
    bank.build.skills[0].level = 50;
    expect(heroProblem(CLS, bank)).toMatch(/at level 50/);
    const save = saveWith(bank);
    const kit = kitFor(CLS)!;
    const most = legitMost(save, kit, bank).picks;
    // Hell's ten slots at level 99, each at its max: more than any legit hero holds, far less than an editor's.
    expect(most).toBeGreaterThan(100);
    expect(most).toBeLessThan(200);
    save.gold = 10_000;
    resetHero(save, CLS);
    expect(keptHero(save, CLS)!.run.redraft).toBeLessThanOrEqual(Math.min(most, heldPicks(kit, newBuildOf(bank))));
    const kept = redraft(save);
    expect(withinCaps(kept)).toBe(true);
    expect(heroProblem(CLS, kept)).toBeNull();
  });
});

/** A saved build as a Build, for heldPicks. */
function newBuildOf(hero: SavedRun): Build {
  return { ...newBuild(kitFor(CLS)!, 'normal'), ...hero.build, banished: new Set() } as unknown as Build;
}

describe('an item no play gives is marked, and says why', () => {
  const rare = (mods: Item['mods'], base = 'Ring'): Item => ({ id: 'x', base, type: base === 'Ring' ? 'ring' : 'weapon', rarity: 'rare', name: 'Bone Band', level: 40, mods });
  const fault = (item: Item) => itemFault(item)?.fault ?? null;

  test('a legit drop has none', () => {
    seedRandom(3);
    expect(itemFault(rollBase('Long Sword', 'rare', 30, 60, 'barbarian'))).toBeNull();
    expect(faultLine(rollBase('Ring', 'magic', 30, 60))).toBeNull();
  });

  test('two +skills prefixes, a rare from before HOR-1020 (the owner\'s Blood Talisman): marked, and refused by the service', () => {
    // +3 to Passive and Magic Skills and +2 to Amazon Skill Levels, both D2's group 125, on one amulet.
    const talisman: Item = { id: 'bt', base: 'Amulet', type: 'amulet', rarity: 'rare', name: 'Blood Talisman', level: 900, mods: [{ stat: 'skilltab1', value: 3 }, { stat: 'classskills0', value: 2 }, { stat: 'lifeLeech', value: 4 }, { stat: 'life', value: 33 }] };
    expect(itemFault(talisman)).toMatchObject({ fault: 'rule', why: 'two +skills prefixes, where an item takes one' });
    expect(faultLine(talisman)).toBe(FAULT_LINES.rule);
    expect(rollProblem(packItem(JSON.parse(JSON.stringify(talisman)))!, null)).toBe('two +skills prefixes, where an item takes one');
    // One of them is a drop's.
    const one = { ...talisman, mods: talisman.mods.filter((mod) => mod.stat !== 'classskills0') };
    expect(itemFault(one)).toBeNull();
    expect(rollProblem(packItem(JSON.parse(JSON.stringify(one)))!, null)).toBeNull();
  });

  test("each kind, with its red line: a stat its base can't roll, a value past its range, too many affixes", () => {
    expect(fault(rare([{ stat: 'life', value: 10 }], 'Short Bow'))).toBe('stat');
    expect(fault(rare([{ stat: 'allSkills' as never, value: 2 }]))).toBe('stat');
    expect(fault(rare([{ stat: 'strength', value: 999 }]))).toBe('range');
    expect(fault({ ...rare([{ stat: 'strength', value: 5 }]), rarity: 'normal', base: 'Cap', type: 'head', name: 'Cap' })).toBe('affixes');
    expect(faultLine(rare([{ stat: 'strength', value: 999 }]))).toBe(FAULT_LINES.range);
    expect(FAULT_LINES.stat).toBe("Not legit: a stat its base can't roll");
  });

  test("a unique outside its row, an item not what its seed rolled, and an old one a later rule doesn't allow", () => {
    useItemStats(ITEM_STATS);
    const soj = makeUnique({ name: 'The Stone of Jordan', base: 'Ring' }, 40, 60);
    expect(fault(soj)).toBeNull();
    const outside: Item = JSON.parse(JSON.stringify(soj));
    outside.stats![0].value = 20;
    expect(fault({ ...outside, roll: undefined })).toBe('unique');
    seedRandom(5);
    const sword = rollBase('Long Sword', 'rare', 30, 60, 'barbarian');
    const edited: Item = JSON.parse(JSON.stringify(sword));
    const mod = edited.mods.find((m) => !m.implicit && !m.auto)!;
    // One more, which always edits it (one less left a 1 as it was) and stays within ROLL_MARGIN.
    mod.value += 1;
    expect(fault(edited)).toBe('seed');
    // A level past any clock is held to the most as it's read, never marked (HOR-2879).
    expect(fault({ ...JSON.parse(JSON.stringify(sword)), level: 1_000_001, roll: undefined })).toBeNull();
    for (const kind of Object.keys(FAULT_LINES)) expect(FAULT_LINES[kind as keyof typeof FAULT_LINES]).toMatch(/^Not legit: /);
  });

  test('worked out once an item as it stands: an edit after is seen', () => {
    seedRandom(9);
    const ring = rollBase('Ring', 'magic', 30, 60);
    expect(itemFault(ring)).toBeNull();
    ring.mods[0].value = 999;
    expect(itemFault(ring)).not.toBeNull();
  });
});

/** A ring no play gives, a save editor's: Strength 999. */
const editedRing = (): Item => ({ id: 'edited-ring', base: 'Ring', type: 'ring', rarity: 'magic', name: 'Ring of Strength', level: 7, mods: [{ stat: 'strength', value: 999 }] });

/** `save` written, then changed outside the game (its gold), and read back: its seal broken. */
function editedOutside(save: Save): Save {
  writeSave(save);
  const raw = JSON.parse(localStorage.getItem(KEY)!);
  raw.gold = 123_456;
  localStorage.setItem(KEY, JSON.stringify(raw));
  return loadSave(CLS);
}

describe('becoming legit again', () => {
  test('a broken seal: marked, then legit once nothing she wears fails; sealed afresh; her runs are sent', () => {
    const save = saveWith(bankAt60());
    save.equippedByClass = { [CLS]: { ring1: editedRing() } };
    save.stashTabs = { personal: [{ ...editedRing(), id: 'stash-ring' }] } as Save['stashTabs'];
    const read = editedOutside(save);
    expect(read.leaderboard?.edited).toBe(true);
    // The worn ring keeps the mark; the stash's doesn't.
    expect(editedBlockers(read)).toEqual([`${CLS}: Ring of Strength, worn`]);
    expect(legitAgain(read)).toBe(false);
    expect(standing(read, CLS, null)).toMatchObject({ counts: false, why: 'gear' });
    // Taken off into her inventory.
    read.inventoryByClass = { [CLS]: [read.equippedByClass[CLS]!.ring1!] };
    delete read.equippedByClass[CLS]!.ring1;
    expect(legitAgain(read)).toBe(true);
    writeSave(read);
    expect(sealState(JSON.parse(localStorage.getItem(KEY)!))).toBe('sealed');
    const again = loadSave(CLS);
    expect(again.leaderboard?.edited).toBeUndefined();
    expect(runSends({ counts: true, tainted: false, harness: false }, again, { search: '', dev: false, webdriver: false })).toBe(true);
    // The items she carries keep their red border.
    expect(itemFault(again.inventoryByClass[CLS]![0])).not.toBeNull();
    expect(standing(again, CLS, keptHero(again, CLS)!.build)).toEqual({ counts: true });
  });

  test("another hero's build no play gives keeps the mark, and her standing names whose", () => {
    const save = saveWith(bankAt60());
    const other = bankAt60();
    other.cls = 'amazon';
    other.build.skills = [{ id: 'magicArrow', level: 40, cooldown: 0 }] as never;
    save.heroes = { ...save.heroes, amazon: { kept: other } };
    save.leaderboard = { edited: true };
    expect(legitAgain(save)).toBe(false);
    expect(standing(save, CLS, null)).toEqual({ counts: false, why: 'other', cls: 'amazon', retired: false });
    expect(standing(save, 'amazon', null)).toEqual({ counts: false, why: 'build' });
  });

  test('with nothing to block it, a marked save is legit at the next check', () => {
    const save = saveWith(bankAt60());
    save.leaderboard = { edited: true };
    expect(standing(save, CLS, null)).toEqual({ counts: false, why: 'edited' });
    expect(legitAgain(save)).toBe(true);
    expect(legitAgain(save)).toBe(false);
  });

  test("a sealed code is as the game wrote it: one made legit again isn't marked again over its stash", async () => {
    const save = saveWith(bankAt60());
    save.inventoryByClass = { [CLS]: [editedRing()] };
    const read = await readSaveCode(await saveCode(save));
    expect('save' in read && read.save.leaderboard?.edited).toBeFalsy();
    // One from before the seal still gets the rule checks.
    const { seal: _, ...bare } = JSON.parse(JSON.stringify({ ...save, version: 10 }));
    const old = await readSaveCode(await codeFrom(JSON.stringify(bare)));
    expect('save' in old && old.save.leaderboard?.edited).toBe(true);
  });
});

/** A code of `text` as saveCode packs one. */
async function codeFrom(text: string) {
  const deflated = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('deflate'))).arrayBuffer();
  let binary = '';
  for (const byte of new Uint8Array(deflated)) binary += String.fromCharCode(byte);
  return `D2S1:${btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
}

describe('her standing, in a line', () => {
  test('the You tab says whether her runs count, why not and how to fix it; the character screen only when they don\'t', () => {
    const counts = standingText({ counts: true }, 'sorceress');
    expect(counts).toMatchObject({ counts: true, why: "Your Sorceress's clears go to the leaderboard" });
    expect(standingMarks({ counts: true }, 'sorceress')).toEqual([]);
    const points = standingText({ counts: false, why: 'points', points: 4300, most: 315, level: 60 }, 'sorceress');
    expect(points.why).toBe('4300 stat points, where D2 gives 315 at level 60');
    expect(points.fix).toMatch(/re-draft/);
    expect(standingText({ counts: false, why: 'gear', item: editedRing(), merc: true }, 'sorceress').why).toBe("Your mercenary's Ring of Strength is not legit");
    expect(standingMarks({ counts: false, why: 'edited' }, 'sorceress')).toEqual([
      { text: "This hero's runs don't rank", color: 'red' },
      { text: 'Save edited outside the game', color: 'red' },
    ]);
    expect(standingText({ counts: false, why: 'build' }, 'sorceress')).toMatchObject({ counts: false, why: 'More skill and passive levels than play gives' });
  });

  test("the character screen says it online alone: offline play has no leaderboard (HOR-8743, a player on the beta)", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toMatch(/runs: onlinePage\(\) \? standingMarks\(this\.standing\(p\.cls, live\), p\.cls\) : \[\]/);
  });

  test("a pre-cap hero's standing is her points", () => {
    const hero = preCap(bankAt60(), 800);
    const save = saveWith(hero);
    expect(standing(save, CLS, hero.build)).toMatchObject({ counts: false, why: 'points', most: d2StatPointsAtClear(60), level: 60 });
  });
});

/** A clear of Nightmare's Baal by her bank as `save` keeps her, as the game makes its record (leaderboard.ts makeRecord). */
function clearOf(save: Save): ReturnType<typeof makeRecord> {
  const hero = keptHero(save, CLS)!;
  const input: RecordInput = {
    runId: 'r_legit_again_000001',
    player: 'p_legit_again_000001',
    name: null,
    build: '20261024.1 · abcdef0',
    platform: 'web',
    lang: 'en',
    endedAt: '2026-10-25T00:00:00.000Z',
    board: { kind: 'difficulty', difficulty: 'nightmare' },
    time: 1900,
    continued: true,
    cls: CLS,
    level: hero.run.level,
    xp: 0,
    glow: false,
    hero: { ...hero.build, slots: hero.build.slots ?? 6 } as unknown as RecordInput['hero'],
    equipped: (save.equippedByClass[CLS] ?? {}) as Partial<Record<EquipSlot, Item>>,
    ranks: save.ranks,
    tomes: { strength: 0, dexterity: 0, vitality: 0, energy: 0 },
    stats: [],
    numbers: { life: 500, strength: 40, dexterity: 40, vitality: 40, energy: 40, fireResist: 0, coldResist: 0, lightningResist: 0, poisonResist: 0, magicFind: 0 },
    imported: false,
    edited: !!save.leaderboard?.edited,
  };
  return makeRecord(input);
}

/** The service's own rules (src/leaderboard/legit.ts), as the VPS holds every run: a dev's build and no tables. */
const service: LegitContext = { releases: null, tables: null, now: Date.parse('2026-10-25T00:00:00Z'), acceptDev: false };
const refused = (save: Save) => [...new Set(breaches(clearOf(save), service).map((b) => b.reason))];

describe('end to end: re-drafted and stripped, her runs are ones the leaderboard takes', () => {
  test('a hero from before the chest cap', () => {
    const save = saveWith(preCap(bankAt60(), 800));
    expect(refused(save)).toEqual(['points']);
    redraft(save);
    expect(refused(save)).toEqual([]);
  });

  test('an edited save: a broken seal, a worn ring no play gives, and an amulet its seed never rolled', () => {
    const save = saveWith(preCap(bankAt60(), 200));
    seedRandom(5);
    const amulet = rollBase('Amulet', 'rare', 30, 60);
    const forged: Item = JSON.parse(JSON.stringify(amulet));
    const mod = forged.mods.find((m) => !m.implicit && !m.auto)!;
    // One more, which always edits it (one less left a 1 as it was) and stays within ROLL_MARGIN.
    mod.value += 1;
    save.equippedByClass = { [CLS]: { ring1: editedRing(), amulet: forged } };
    const read = editedOutside(save);
    expect(read.leaderboard?.edited).toBe(true);
    expect(refused(read)).toEqual(expect.arrayContaining(['edited', 'points', 'gear']));
    // Re-drafted: her points a legit hero's; the mark stays while the ring and the amulet are on.
    read.gold = 10_000;
    redraft(read);
    expect(legitAgain(read)).toBe(false);
    expect(refused(read)).toEqual(expect.arrayContaining(['edited', 'gear']));
    // The ring off: the amulet the service can't tell (its rolls are legal) still fails her seed's roll, in the game.
    read.inventoryByClass = { [CLS]: [read.equippedByClass[CLS]!.ring1!] };
    delete read.equippedByClass[CLS]!.ring1;
    expect(legitAgain(read)).toBe(false);
    expect(clearOf(read).flags).toContain('gear');
    // Both off: legit again, sealed afresh, and her next clear is taken.
    read.inventoryByClass[CLS]!.push(read.equippedByClass[CLS]!.amulet!);
    delete read.equippedByClass[CLS]!.amulet;
    expect(legitAgain(read)).toBe(true);
    writeSave(read);
    const again = loadSave(CLS);
    expect(again.leaderboard?.edited).toBeUndefined();
    expect(refused(again)).toEqual([]);
  });
});
