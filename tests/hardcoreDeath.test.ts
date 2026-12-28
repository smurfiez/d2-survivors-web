// HOR-3537 (docs/design/2026-10-26-hardcore.md "What dies, and what stays", "A death", "The fallen"): in Hardcore the
// first time her life reaches 0 she's dead for good, with all she wore and carried, written before anything shows.
// Her account's progress and the stash stay. Softcore's death is untouched.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { AGAIN_START, akaraLines, type AkaraFacts } from '../src/game/akaraMenu.ts';
import { climbRecord } from '../src/game/climb.ts';
import { FALLEN_GEAR, addFallen, readFallen, type FallenHero } from '../src/game/fallen.ts';
import { buryAll, deathSeams, endsForGood, fallenOf, hardcoreDeath, type DeathFacts } from '../src/game/hardcoreDeath.ts';
import { rollBase, type Item } from '../src/game/items.ts';
import {
  applyPowerUps,
  bankHero,
  buyRank,
  charsiRevives,
  heroOf,
  heroStart,
  keepRun,
  loadSave,
  nextRankCost,
  restartHero,
  retiredOf,
  savedRun,
  startOver,
  swapRetired,
  writeSave,
  type Save,
} from '../src/game/meta.ts';
import { resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { newPlayer } from '../src/game/player.ts';
import { questItem } from '../src/game/questItems.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { RunGold } from '../src/game/runSave.ts';
import { resetSaveMode } from '../src/game/saveMode.ts';
import { sealState } from '../src/game/saveSeal.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';
import { freshTierHero, openTerror, terrorOf, tierCleared } from '../src/game/terror.ts';
import { itemsFit } from '../src/leaderboard/chains.ts';
import type { RunRecord } from '../src/leaderboard/record.ts';
import { priceLevelMost } from '../src/leaderboard/rules.ts';

const HARDCORE = 'd2-survivors/hc/v1';

/** A page opening in `mode`, as a reload leaves it (hardcoreSaves.test.ts). */
function page(mode: 'softcore' | 'hardcore') {
  resetSaveMode();
  resetModeSwitch();
  return settleMode(true, `?mode=${mode}`, true);
}

const gear = (id: string, base = 'Ring', type = 'ring'): Item => ({ id, base, type, rarity: 'magic', name: `${base} of the Fox`, level: 7, mods: [] }) as Item;

/** A sorceress at `level`, banked as Baal fell on `difficulty`. */
function hero(level: number, difficulty: SavedRun['difficulty'] = 'hell'): SavedRun {
  const h = freshTierHero('sorceress');
  return { ...h, difficulty, run: { ...h.run, level, xp: 1000 * level, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}

/**
 * A Hardcore save whose sorceress has climbed to Terror 5 at level 90: worn gear, a bag, charms, a hireling in gear,
 * her ladder, Akara's resets, Cain's gifts, and the account's own progress beside her.
 */
function played(): Save {
  page('hardcore');
  const save = loadSave('sorceress');
  save.unlocked = { sorceress: 'hell', amazon: 'nightmare' };
  save.baalSlain = { sorceress: 'hell' };
  save.wavesRestart = { deep: 0 };
  bankHero(save, hero(90));
  openTerror(save, 'sorceress');
  for (let tier = 1; tier <= 4; tier++) tierCleared(save, 'sorceress', tier);
  save.equippedByClass = { sorceress: { ring1: gear('worn-ring'), weapon: gear('worn-staff', 'Short Staff', 'staff') }, amazon: { ring1: gear('amazon-ring') } };
  // Given, unread, in her bag (N3's Tome): back to Cain. Given, in her personal tab (M3's Tome): stays given.
  const carried = questItem('N3');
  const stashed = questItem('M3');
  save.inventoryByClass = { sorceress: [gear('bag-ring'), carried], amazon: [gear('amazon-bag')] };
  save.charmsByClass = { sorceress: [{ ...gear('charm'), base: 'Small Charm', type: 'charm' } as Item] };
  save.stashTabs = { sorceress: [stashed], shared1: [gear('shared-ring')] };
  save.uniques = [];
  save.mercs = {
    sorceress: { active: 'rogue', hired: { rogue: { name: 3, picks: [], worn: { weapon: gear('merc-bow', 'Short Bow', 'bow') } }, desert: { name: 1, picks: [], worn: { head: { ...rollBase('Cap', 'normal', 1, 1), id: 'waiting-cap' } } } } },
  };
  save.cain = { freed: 'sorceress', quests: { sorceress: { N1: 'g', N3: 'g', M3: 'g', N4: 'u', N6: '2' } }, terror: { sorceress: { row: 2, acts: 3 } as never } };
  save.resets = { sorceress: ['nightmare'], amazon: ['nightmare'] };
  save.paidResets = { sorceress: 2 };
  save.redraftsRepaired = true;
  save.redraftEvolutionsRepaired = true;
  save.gold = 200_000;
  buyRank(save, 'strength');
  save.gold = 123_456;
  save.imbues = 3;
  save.skillMods = { sorceress: { points: 4, on: {} } } as never;
  save.codexDry = 7;
  save.thiefDry = 5;
  save.hireOpen = 3 as never;
  save.lootFilter = { magic: 'hide' };
  save.sold = [];
  save.leaderboard = { name: 'Kashya' };
  writeSave(save, true);
  return save;
}

/** Her death as the run knows it (Game.ts dieForGood), in Hell's Act IV to a Venom Lord's Inferno. */
function facts(save: Save, at = 1_800_000_000_000): DeathFacts {
  return { cls: 'sorceress', level: 90, xp: 90_000, difficulty: 'hell', tier: 5, act: 3, side: null, time: 512.7, by: { who: 'Venom Lord', what: 'Inferno' }, worn: { ...save.equippedByClass.sorceress }, now: at };
}

beforeEach(() => {
  resetSaveTrouble();
  resetModeSwitch();
  deathSeams.grave = () => {};
  deathSeams.service = () => {};
});

describe('a Hardcore death', () => {
  test('everything on her dies with her; the account and the stash stay', () => {
    const save = played();
    hardcoreDeath(save, fallenOf(save, facts(save)));
    for (const after of [save, (page('hardcore'), loadSave('sorceress'))]) {
      // Dies: her hero record (level, build, bank), what she wore, carried and had in her charms.
      expect(heroOf(after, 'sorceress')).toBeNull();
      expect(after.equippedByClass.sorceress).toBeUndefined();
      expect(after.inventoryByClass.sorceress).toBeUndefined();
      expect(after.charmsByClass?.sorceress).toBeUndefined();
      // Her ladder: Nightmare, Hell and the tiers shut, Baal unslain, Akara's free resets and Cain's tallies gone.
      expect(after.unlocked.sorceress).toBeUndefined();
      expect(after.baalSlain?.sorceress).toBeUndefined();
      expect(terrorOf(after, 'sorceress')).toBeNull();
      expect(after.resets?.sorceress).toBeUndefined();
      expect(after.climbs?.sorceress).toBeUndefined();
      expect(after.cain?.terror?.sorceress).toBeUndefined();
      // Her fighting hireling's gear; he stays hired for the next hero. The one waiting at Kashya keeps his.
      expect(after.mercs?.sorceress?.active).toBe('rogue');
      expect(after.mercs?.sorceress?.hired.rogue?.worn).toBeUndefined();
      expect(after.mercs?.sorceress?.hired.desert?.worn?.head?.id).toBe('waiting-cap');
      // Stays: the bank, Charsi, the paid re-drafts, every stash tab, Cain, and the account's counts and filter.
      expect(after.gold).toBe(123_456);
      expect(after.ranks.strength).toBe(1);
      expect(after.imbues).toBe(3);
      expect(after.paidResets).toEqual({ sorceress: 2 });
      expect(after.stashTabs.shared1?.map((item) => item.id)).toEqual(['shared-ring']);
      expect(after.stashTabs.sorceress?.map((item) => item.quest)).toEqual(['M3']);
      expect(after.cain?.freed).toBe('sorceress');
      expect(after.codexDry).toBe(7);
      expect(after.thiefDry).toBe(5);
      expect(after.lootFilter).toEqual({ magic: 'hide' });
      // Another class's hero is untouched.
      expect(after.unlocked.amazon).toBe('nightmare');
      expect(after.resets?.amazon).toEqual(['nightmare']);
      expect(after.equippedByClass.amazon?.ring1?.id).toBe('amazon-ring');
      expect(after.inventoryByClass.amazon?.map((item) => item.id)).toEqual(['amazon-bag']);
      // Her life laid among the fallen.
      expect(after.fallen).toHaveLength(1);
      expect(after.fallen![0]).toMatchObject({ cls: 'sorceress', level: 90, xp: 90_000, difficulty: 'hell', tier: 5, act: 4, at: 1_800_000_000, time: 512, by: 'Venom Lord', skill: 'Inferno' });
      expect(Object.keys(after.fallen![0].gear ?? {}).sort()).toEqual(['ring1', 'weapon']);
      expect(after.leaderboard?.edited).toBeUndefined();
    }
  });

  test("Cain's gifts she carried unread go back to owed; one in the stash stays given; the used and Akara's ring stay", () => {
    const save = played();
    hardcoreDeath(save, fallenOf(save, facts(save)));
    expect(save.cain?.quests?.sorceress).toEqual({ N1: 'g', N3: 'o', M3: 'g', N4: 'u', N6: '2' });
  });

  test('the item in her hand: from her bag it dies, from the stash it goes back there', () => {
    const fromBag = played();
    fromBag.cursor = { item: gear('in-hand'), cls: 'sorceress', from: { grid: 'inventory', x: 0, y: 0 } };
    hardcoreDeath(fromBag, fallenOf(fromBag, facts(fromBag)));
    expect(fromBag.cursor).toBeUndefined();
    expect(JSON.stringify(fromBag)).not.toContain('in-hand');

    const fromStash = played();
    fromStash.cursor = { item: gear('from-stash'), cls: 'sorceress', from: { grid: 'shared2', x: 0, y: 0 } };
    hardcoreDeath(fromStash, fallenOf(fromStash, facts(fromStash)));
    expect(fromStash.cursor).toBeUndefined();
    expect(fromStash.stashTabs.shared2?.map((item) => item.id)).toEqual(['from-stash']);
  });

  test('written before anything shows: the grave first, then the save, then the service', () => {
    const save = played();
    const order: string[] = [];
    deathSeams.grave = (fallen) => {
      // The save isn't written yet: she still stands in it.
      expect(JSON.parse(localStorage.getItem(HARDCORE)!).heroes?.sorceress).toBeDefined();
      order.push(`grave ${fallen.cls}`);
    };
    deathSeams.service = (fallen) => {
      // Written, urgently, before the service hears of it.
      expect(JSON.parse(localStorage.getItem(HARDCORE)!).fallen?.[0]?.cls).toBe(fallen.cls);
      order.push(`service ${fallen.cls}`);
    };
    expect(hardcoreDeath(save, fallenOf(save, facts(save)))).toBe(true);
    expect(order).toEqual(['grave sorceress', 'service sorceress']);
  });

  test('a crash after the save write keeps her dead', () => {
    const save = played();
    // The page dies right after the write: the service's step throws, nothing after it runs.
    deathSeams.service = () => {
      throw new Error('the tab closed');
    };
    hardcoreDeath(save, fallenOf(save, facts(save)));
    page('hardcore');
    const reloaded = loadSave('sorceress');
    expect(heroOf(reloaded, 'sorceress')).toBeNull();
    expect(reloaded.equippedByClass.sorceress).toBeUndefined();
    expect(reloaded.fallen?.[0]?.cls).toBe('sorceress');
  });

  test('a grave that fails never keeps her alive', () => {
    const save = played();
    deathSeams.grave = () => {
      throw new Error('no store');
    };
    hardcoreDeath(save, fallenOf(save, facts(save)));
    page('hardcore');
    expect(heroOf(loadSave('sorceress'), 'sorceress')).toBeNull();
  });

  test("the run's unbanked gold dies with her; what was banked as the page hid stays", () => {
    const save = played();
    const purse = new RunGold();
    const world = { gold: 400 };
    purse.started();
    purse.hidden(save, world);
    world.gold = 250;
    expect(purse.lost(world)).toBe(400);
    expect(save.gold).toBe(123_456 + 400);
    expect(world.gold).toBe(0);
    expect(purse.running).toBe(false);
    // A run already ended loses nothing more.
    expect(purse.lost({ gold: 99 })).toBe(0);
  });
});

describe('what ends a Hardcore run for good', () => {
  test('a death in Hardcore; not a tier\'s time limit, not a test run, never in Softcore', () => {
    expect(endsForGood({ mode: 'hc' }, { timeUp: false, test: false })).toBe(true);
    // A Terror tier's time limit ends the run alive: the tier open costs as a Softcore tier death's.
    expect(endsForGood({ mode: 'hc' }, { timeUp: true, test: false })).toBe(false);
    expect(endsForGood({ mode: 'hc' }, { timeUp: false, test: true })).toBe(false);
    // Softcore's death is as it was.
    expect(endsForGood({}, { timeUp: false, test: false })).toBe(false);
    expect(endsForGood({}, { timeUp: true, test: false })).toBe(false);
  });
});

describe('no revives in Hardcore', () => {
  test("Charsi sells no Resurrect, and ranks a save holds give none", () => {
    const save = played();
    save.ranks.resurrect = 2;
    expect(nextRankCost(save, 'resurrect')).toBeNull();
    expect(buyRank(save, 'resurrect')).toBe(false);
    expect(charsiRevives(save)).toBe(0);
    const player = newPlayer('sorceress', {} as never);
    applyPowerUps(save, player);
    expect(player.revives).toBe(0);
    expect(heroStart(save, 'sorceress', 'hell')?.run.hero.revives).toBe(0);
  });

  test("Softcore's Resurrect is as it was", () => {
    page('softcore');
    const save = loadSave('sorceress');
    save.gold = 1_000_000;
    expect(nextRankCost(save, 'resurrect')).not.toBeNull();
    expect(buyRank(save, 'resurrect')).toBe(true);
    expect(charsiRevives(save)).toBe(1);
    const player = newPlayer('sorceress', {} as never);
    applyPowerUps(save, player);
    expect(player.revives).toBe(1);
  });
});

describe("Akara in Hardcore", () => {
  test('her restart retires the hero for good: no swap back', () => {
    const save = played();
    expect(restartHero(save, 'sorceress')).toBe(true);
    expect(retiredOf(save, 'sorceress')).toHaveLength(1);
    expect(swapRetired(save, 'sorceress', 0)).toBe(false);
    expect(retiredOf(save, 'sorceress')).toHaveLength(1);
  });

  test("her menu lists no earlier heroes, and the start over says she rests for good", () => {
    const facts: AkaraFacts = { name: 'Sorceress', level: 90, bank: { level: 90, redraft: 0, waiting: false }, free: true, price: 1000, affordable: true, saved: null, glows: false, retired: [{ level: 80, where: 'Hell' }], hardcore: true };
    const main = akaraLines(facts, 'main', null);
    expect(main.map((line) => line.key)).toEqual(['reset', 'restart']);
    const armed = akaraLines(facts, 'main', 'restart').find((line) => line.key === 'restart')!;
    expect(armed.notes.map((note) => note.text)).toContain('Your level-90 Sorceress rests for good. A new one starts at level 1.');
    expect(armed.notes.at(-1)?.text).toBe(AGAIN_START);
    // Softcore's lists them, as it did.
    expect(akaraLines({ ...facts, hardcore: false }, 'main', null).map((line) => line.key)).toEqual(['reset', 'restart', 'earlier']);
  });

  test("Softcore's swap is as it was", () => {
    page('softcore');
    const save = loadSave('sorceress');
    save.unlocked = { sorceress: 'hell' };
    bankHero(save, hero(90));
    restartHero(save, 'sorceress');
    expect(swapRetired(save, 'sorceress', 0)).toBe(true);
  });
});

describe('the fallen', () => {
  const one = (i: number): FallenHero => ({ cls: 'amazon', level: 10 + i, xp: i, difficulty: 'normal', act: 1, at: 1_700_000_000 + i, time: 60, gear: { ring1: { i: `r${i}`, b: 'Ring', t: 'ring', r: 'm', n: 'Ring', l: 1, m: [] } } });

  test(`the newest ${FALLEN_GEAR} keep their gear, the older ones the rest`, () => {
    let fallen: FallenHero[] = [];
    for (let i = 0; i < FALLEN_GEAR + 3; i++) fallen = addFallen(fallen, one(i));
    expect(fallen[0].level).toBe(10 + FALLEN_GEAR + 2);
    expect(fallen.slice(0, FALLEN_GEAR).every((h) => h.gear)).toBe(true);
    expect(fallen.slice(FALLEN_GEAR).some((h) => h.gear)).toBe(false);
    expect(fallen.at(-1)).toMatchObject({ level: 10, at: 1_700_000_000 });
  });

  test('read strictly: what makes no sense is dropped, never the save', () => {
    const good = one(1);
    const read = readFallen([good, { ...good, cls: 'paladin', level: 0 }, { ...good, difficulty: 'inferno' }, { ...good, by: 7 }, 'nope', { ...good, gear: { ring1: { nope: 1 } } }]);
    expect(read).toHaveLength(2);
    expect(read![0]).toEqual(good);
    expect(read![1].gear).toBeUndefined();
    expect(readFallen('nope')).toBeUndefined();
  });

  test('her record always reads back: a run past the strict read\'s bounds is held within them, never dropped', () => {
    const save = played();
    hardcoreDeath(save, fallenOf(save, { ...facts(save), time: 200_000, xp: 5e10 }));
    page('hardcore');
    const [her] = loadSave('sorceress').fallen ?? [];
    expect(her).toMatchObject({ cls: 'sorceress', time: 86_400, xp: 1e10 });
  });

  test('sealed with the save: one changed outside the game is told by its seal', () => {
    const save = played();
    hardcoreDeath(save, fallenOf(save, facts(save)));
    const raw = JSON.parse(localStorage.getItem(HARDCORE)!);
    expect(sealState(raw)).toBe('sealed');
    raw.fallen = [];
    // Hardcore marks the heroes living in it, not the save (HOR-3539, hardcoreGraves.test.ts): she lies in the graves
    // beside it all the same.
    expect(sealState(raw)).toBe('broken');
  });

  test("a Softcore save holds none", () => {
    page('softcore');
    const save = loadSave('sorceress');
    writeSave(save);
    const raw = JSON.parse(localStorage.getItem('d2-survivors/save/v1')!);
    localStorage.setItem('d2-survivors/save/v1', JSON.stringify({ ...raw, fallen: [one(1)] }));
    expect(loadSave('sorceress').fallen).toBeUndefined();
  });
});

describe("the ladder's item check after a death (HOR-4730)", () => {
  /** A run of `cls` wearing one ring of item level `level`, as the service reads it (chains.ts itemsFit). */
  const wearing = (level: number) => ({ endedAt: new Date().toISOString(), hero: { gear: [{ item: { i: 'worn-ring', l: level } }] } }) as unknown as RunRecord;

  test("the save's furthest tier keeps the dead hero's: the gear she found still fits another hero's runs", () => {
    const save = played();
    keepRun(save, { ...hero(30, 'normal'), cls: 'amazon', act: 2 });
    // Her finds from tier 5, the tier she fell in, passed on through the shared stash.
    const found = wearing(priceLevelMost(5));
    expect(itemsFit(found, climbRecord(save, 'amazon', 0)!)).toBe(true);
    hardcoreDeath(save, fallenOf(save, facts(save, Date.now() + 1000)));
    expect(save.fallen![0]).toMatchObject({ tier: 5, best: 4 });
    for (const after of [save, (page('hardcore'), loadSave('amazon'))]) {
      expect(after.fallen![0].best).toBe(4);
      const climb = climbRecord(after, 'amazon', 0)!;
      expect(climb.deep).toBe(5);
      expect(itemsFit(found, climb)).toBe(true);
    }
  });

  test('her best counts wherever she fell: in Hell, after the tiers', () => {
    const save = played();
    keepRun(save, { ...hero(30, 'normal'), cls: 'amazon', act: 2 });
    hardcoreDeath(save, fallenOf(save, { ...facts(save, Date.now() + 1000), tier: null }));
    expect(save.fallen![0].tier).toBeUndefined();
    expect(climbRecord(save, 'amazon', 0)!.deep).toBe(4);
  });

  test("a START OVER's dead aren't the new save's: it has no stash of theirs", () => {
    const save = played();
    expect(startOver(buryAll(save))).toBe(true);
    page('hardcore');
    const fresh = loadSave('amazon');
    expect(fresh.fallen?.[0]?.best).toBe(4);
    keepRun(fresh, { ...hero(30, 'normal'), cls: 'amazon', act: 2 });
    expect(climbRecord(fresh, 'amazon', 0)!.deep).toBe(0);
  });
});

describe('a Hardcore death with her run saved under way (HOR-7924)', () => {
  test('the run dies with her: CONTINUE has nothing to bring back, and the class starts a new hero', () => {
    const save = played();
    // Her run saved as it went (runSave.ts), Hell's Act IV: what CONTINUE would resume.
    keepRun(save, { ...hero(90), cls: 'sorceress', act: 3 });
    expect(savedRun(save, 'sorceress')).not.toBeNull();
    hardcoreDeath(save, fallenOf(save, facts(save)));
    for (const after of [save, (page('hardcore'), loadSave('sorceress'))]) {
      expect(savedRun(after, 'sorceress')).toBeNull();
      expect(heroOf(after, 'sorceress')).toBeNull();
      expect(heroStart(after, 'sorceress', 'hell')).toBeNull();
      expect(after.fallen?.map((h) => h.cls)).toEqual(['sorceress']);
    }
  });
});

describe("Hardcore's START OVER", () => {
  test('buries every living hero first, and the new save keeps the fallen', () => {
    const save = played();
    // A second hero, with a run under way.
    keepRun(save, { ...hero(30, 'normal'), cls: 'amazon', act: 2 });
    const graves: string[] = [];
    deathSeams.grave = (fallen) => void graves.push(fallen.cls);
    const fallen = buryAll(save, 1_800_000_000_000);
    expect(graves.sort()).toEqual(['amazon', 'sorceress']);
    expect(fallen.map((h) => [h.cls, h.level, h.end])).toEqual(
      expect.arrayContaining([
        ['sorceress', 90, 'startOver'],
        ['amazon', 30, 'startOver'],
      ]),
    );
    expect(startOver(fallen)).toBe(true);
    page('hardcore');
    const fresh = loadSave('sorceress');
    expect(fresh.gold).toBe(0);
    expect(fresh.heroes).toBeUndefined();
    expect(fresh.fallen?.map((h) => h.cls).sort()).toEqual(['amazon', 'sorceress']);
    // What it replaced, kept aside, holds them dead too.
    const aside = JSON.parse(localStorage.getItem('d2-survivors/hc/before-fresh-start')!);
    expect(aside.heroes).toBeUndefined();
  });

  test("Softcore's buries nobody", () => {
    page('softcore');
    const save = loadSave('sorceress');
    bankHero(save, hero(50));
    expect(buryAll(save)).toEqual([]);
    expect(heroOf(save, 'sorceress')).not.toBeNull();
  });
});
