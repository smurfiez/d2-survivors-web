// HOR-2527, the players' most-asked idea (21 votes on Discord, about 29 reports): Terror's ends replay the same tier in
// one press, and no loot is lost to the portal. A clear's red portal (HOR-8286: its screen's ways are portals by the
// boss now) and a death's screen offer REPLAY TERROR N, a replay's first, so replays chain without the waypoint. It starts exactly as the waypoint's replay row does (Game.ts
// startAt), so it shows only where that row would start the tier: never past the highest tier cleared, never for a
// hero Hardcore buried, never where a start is refused. And a Terror tier's portal waits for the hero for good, as D2's
// red portal does, where its 90 s backstop took players who stepped away past the boss's loot.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { PORTAL_BACKSTOP, portalStep } from '../src/game/actPortal.ts';
import { xpForLevel } from '../src/game/experience.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { bankHero, standingBank, type Save } from '../src/game/meta.ts';
import { beginReplay, beginTier, freshTierHero, openTerror, terrorOf, tierCleared, tierLost, underWay } from '../src/game/terror.ts';
import { nextTierRows, replayable, TIER_REDS, tierDeathWays, tierReds, type ReplayFacts } from '../src/game/tierWays.ts';
import { carriesLeg, offersShown, takeOffer } from '../src/game/cowLevel.ts';
import { wirtsLeg } from '../src/game/items.ts';
import { farmOf, rollOffers, TERROR_OFFERS } from '../src/game/terror.ts';
import { seedRandom } from './random.ts';

const korean = new Translator([ko as Record<string, string>]);
const game = readFileSync('src/game/Game.ts', 'utf8');
const ran: string[] = [];
const deathGo = { terror: () => void ran.push('terror'), replay: () => void ran.push('replay'), town: () => {}, menu: () => {} };
const labels = (view: { ways?: { label: string }[] }) => view.ways!.map((w) => w.label);

/** A Sorceress who climbed through tier `best` by the game's own calls, as terrorReplay.test.ts's. */
function climbed(best = 40) {
  seedRandom(2527);
  const save: Save = {
    version: 18,
    gold: 0,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: { sorceress: 'hell' },
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
  };
  const hero = freshTierHero('sorceress');
  hero.run.xp = xpForLevel(1) / 2;
  bankHero(save, hero);
  openTerror(save, 'sorceress');
  for (let tier = 1; tier <= best; tier++) {
    beginTier(save, 'sorceress', 0);
    tierCleared(save, 'sorceress', tier);
  }
  return save;
}

/** What Game.ts replayShown reads of a save, with no refusal. */
const factsOf = (save: Save): ReplayFacts => ({ cleared: terrorOf(save, 'sorceress')?.cleared ?? null, hero: !!standingBank(save, 'sorceress'), refused: null });

describe("a tier's red portals replay it (HOR-2527, HOR-8286)", () => {
  test('a climb: the tier it opened first, then the tier again', () => {
    expect(tierReds({ tier: 40, open: 41 }, true, [{ row: 0 }])).toEqual([
      { way: 'next', label: 'Terror 41', row: 0 },
      { way: 'replay', label: 'Replay Terror 40' },
    ]);
  });

  test('a replay: the same tier again first, so replays chain; the tier open second', () => {
    expect(tierReds({ tier: 35, open: 40, replay: true }, true, [{ row: 0 }]).map((r) => r.label)).toEqual(['Replay Terror 35', 'Terror 40']);
  });

  test('where a rule says no, no portal for it: the blue one home stands alone at worst', () => {
    expect(tierReds({ tier: 40, open: 41 }, false, [{ row: 0 }]).map((r) => r.way)).toEqual(['next']);
    expect(tierReds({ tier: 40, open: 41 }, true, []).map((r) => r.way)).toEqual(['replay']);
    expect(tierReds({ tier: 40, open: 41 }, false, [])).toEqual([]);
    expect(labels(tierDeathWays('TERROR 40', 40, { tier: 40, replay: false }, false, deathGo))).toEqual(['TERROR 40', "CHARSI'S WARES", 'MAIN MENU']);
  });
});

describe('"Terror N+1" starts the next tier as the waypoint draws it, a portal by each offer, spending nothing (HOR-8286, HOR-9240)', () => {
  test("a portal by each of the three offers, in the waypoint's order, each its act and affixes the offers' own draw", () => {
    const save = climbed(40);
    const record = terrorOf(save, 'sorceress')!;
    const shown = offersShown(save, 'sorceress', record);
    const rows = nextTierRows(shown, TERROR_OFFERS);
    // Each offer's row once: three, never one (HOR-9240: one portal took the lowest act).
    expect(rows).toEqual([0, 1, 2]);
    expect(new Set(rows).size).toBe(rows.length);
    for (const row of rows) {
      const offer = takeOffer(structuredClone(save), 'sorceress', row)!;
      expect(offer).toMatchObject({ tier: 41, act: record.offers[row].act, affixes: record.offers[row].affixes });
    }
    // Each portal named by its act (HOR-8740), the replay after them on a climb.
    const reds = tierReds({ tier: 40, open: 41 }, true, rows.map((row) => ({ row, act: record.offers[row].act })));
    expect(reds.map((r) => r.way)).toEqual(['next', 'next', 'next', 'replay']);
    expect(reds.slice(0, 3).map((r) => r.label)).toEqual(record.offers.map((o) => `Terror 41 · Act ${['I', 'II', 'III', 'IV', 'V'][o.act]}`));
    expect(reds.map((r) => r.row)).toEqual([0, 1, 2, undefined]);
    expect(reds.length).toBeLessThanOrEqual(TIER_REDS);
  });

  test('Act IV and Act V are reachable by a portal: every act an offer holds has its own', () => {
    const reached = new Set<number>();
    const climb = climbed(1);
    for (let seed = 1; seed <= 40; seed++) {
      seedRandom(seed);
      const offers = rollOffers(41);
      const record = { ...terrorOf(climb, 'sorceress')!, offers };
      const rows = nextTierRows(offersShown(climb, 'sorceress', record), TERROR_OFFERS);
      expect(rows.map((row) => offers[row].act)).toEqual(offers.map((o) => o.act));
      for (const row of rows) reached.add(offers[row].act);
    }
    expect([...reached].sort()).toEqual([0, 1, 2, 3, 4]);
    // An offer of Act V's: its portal says so and starts it.
    const save = climbed(40);
    const record = terrorOf(save, 'sorceress')!;
    record.offers = rollOffers(41).map((offer, i) => ({ ...offer, act: 2 + i }));
    const rows = nextTierRows(offersShown(save, 'sorceress', record), TERROR_OFFERS);
    expect(tierReds({ tier: 40, open: 41 }, false, rows.map((row) => ({ row, act: record.offers[row].act }))).map((r) => r.label)).toEqual(['Terror 41 · Act III', 'Terror 41 · Act IV', 'Terror 41 · Act V']);
    expect(takeOffer(save, 'sorceress', rows[2])).toMatchObject({ tier: 41, act: 4 });
  });

  test('never a Moo Moo Farm offer the save still holds, a Pandemonium level or Uber Tristram: the leg stays hers', () => {
    const save = climbed(40);
    (save.inventoryByClass.sorceress ??= []).push(wirtsLeg());
    const record = terrorOf(save, 'sorceress')!;
    // The offers no longer roll the farm, nor does the leg turn one (HOR-8155): one an older save holds.
    record.offers[0] = farmOf(record.offers[0]);
    const shown = offersShown(save, 'sorceress', record);
    const farm = shown.find(({ offer }) => offer.cow)!;
    expect(farm).toBeDefined();
    const rows = nextTierRows(shown, TERROR_OFFERS);
    expect(rows).toEqual([1, 2]);
    expect(rows).not.toContain(farm.row);
    for (const row of rows) expect(takeOffer(structuredClone(save), 'sorceress', row)?.cow).toBeUndefined();
    expect(carriesLeg(save, 'sorceress')).toBe(true);
    expect(nextTierRows([{ row: 0, offer: { cow: true } }, { row: 3, offer: { uber: 'matron' } }, { row: 4, offer: { finale: true } }], TERROR_OFFERS)).toEqual([]);
    expect(nextTierRows([{ row: 0, offer: { cow: true } }, { row: 1, offer: {} }, { row: 2, offer: { uber: 'matron' } }, { row: 3, offer: {} }], TERROR_OFFERS)).toEqual([1]);
  });

  test('the game lays a portal by each row and starts the one taken, its own row', () => {
    expect(game).toMatch(/clearing\.rows = \[undefined, \.\.\.\(reds\.rows \?\? \[\]\)\];/);
    expect(game).toMatch(/this\.leaveTier\(way, clearing\.rows\?\.\[i\]\);/);
    expect(game).toMatch(/if \(way === 'next'\) return this\.follow\(\(\) => this\.nextTier\(row\)\);/);
    const next = game.slice(game.indexOf('private nextTier('), game.indexOf('private nextTier(') + 600);
    expect(next).toMatch(/if \(offer === undefined \|\| !rows\.includes\(offer\)\) return this\.backToTerror\(\);/);
    expect(next).toMatch(/this\.startAt\(this\.kit, \{ kind: 'terror', offer \}\)/);
  });
});

describe("a tier's death screen replays it (HOR-2527)", () => {
  test("a replay's death leads with it; a climb's has it after TERROR where its tier may be replayed", () => {
    const replay = tierDeathWays('TERROR 40', 40, { tier: 35, replay: true }, true, deathGo);
    expect(replay.ways!.map((w) => [w.label, w.key ?? null])).toEqual([
      ['REPLAY TERROR 35', 'again'],
      ['TERROR 40', null],
      ["CHARSI'S WARES", 'town'],
      ['MAIN MENU', 'menu'],
    ]);
    expect(replay.hint).toBe("Enter: replay Terror 35 - T: Charsi's wares - Esc: main menu");
    const climb = tierDeathWays('TERROR 39', 39, { tier: 38, replay: false }, true, deathGo);
    expect(labels(climb)).toEqual(['TERROR 39', 'REPLAY TERROR 38', "CHARSI'S WARES", 'MAIN MENU']);
    expect(climb.hint).toBe("Enter: Terror 39 - R: replay Terror 38 - T: Charsi's wares - Esc: main menu");
  });

  test('the time limit ends a tier on the same screen, and a Hardcore death on its own, with no way back in', () => {
    // die(timeUp) is a death's screen (tierClock.ts, HOR-3409), its ways tierDeathWays'.
    expect(game).toMatch(/private die\(timeUp = false\) \{[\s\S]*?\.\.\.\(tier && this\.tierDeathWays\(\)\)/);
    // dieForGood: the Rogue Encampment alone (HOR-3537), never a replay.
    const forGood = game.slice(game.indexOf('private dieForGood()'), game.indexOf('private dieForGood()') + 6000);
    expect(forGood).not.toMatch(/tierDeathWays|replayTier/);
  });
});

describe('it shows only where the waypoint would start it (HOR-2527)', () => {
  test('a tier just cleared, or any below it, with her hero banked', () => {
    const save = climbed(40);
    expect(replayable(40, factsOf(save))).toBe(true);
    expect(replayable(1, factsOf(save))).toBe(true);
  });

  test('never a tier past the highest cleared: a climb that died at the tier open', () => {
    const save = climbed(40);
    beginTier(save, 'sorceress', 0);
    tierLost(save, 'sorceress');
    const record = terrorOf(save, 'sorceress')!;
    // The death drops the tier open; Terror 41 was never cleared, so no replay of it, as the waypoint offers none.
    expect(record.cleared).toBe(40);
    expect(replayable(41, factsOf(save))).toBe(false);
    expect(beginReplay(structuredClone(save), 'sorceress', 41)).toBeNull();
    expect(replayable(0, factsOf(save))).toBe(false);
  });

  test('no hero for it (Hardcore buried her), no record, or a page that may start no run: none', () => {
    const facts = factsOf(climbed(40));
    expect(replayable(35, { ...facts, hero: false })).toBe(false);
    expect(replayable(35, { ...facts, cleared: null })).toBe(false);
    expect(replayable(35, { ...facts, refused: 'Hardcore runs are played on the game’s own page.' })).toBe(false);
  });

  test('the game asks what the waypoint asks: the record, her standing bank, the refusal and the Hardcore warning', () => {
    const shown = game.slice(game.indexOf('private replayShown('), game.indexOf('private replayShown(') + 900);
    expect(shown).toMatch(/if \(this\.training\) return false;/);
    expect(shown).toMatch(/cleared: record\?\.cleared \?\? null/);
    expect(shown).toMatch(/hero: !!standingBank\(this\.save, kit\.id\)/);
    expect(shown).toMatch(/refused: hardcoreRunRefusal\(\) \?\? \(hardcore\(\) \? this\.unrankedWarning\(kit\) : null\)/);
    expect(game).toMatch(/const next = this\.nextRows\(\)\.map[^\n]*\n\s*const reds = tierReds\(\{ tier: won\.tier, open: won\.open[^\n]*\}, this\.replayShown\(won\.tier\), next\)/);
    expect(game).toMatch(/if \(way === 'replay'\) return this\.follow\(\(\) => this\.replayTier\(done\.tier\)\);/);
    expect(game).toMatch(/tierDeathWays\([^\n]*!!run && this\.replayShown\(run\.tier\)/);
  });
});

describe('it starts as the waypoint starts a replay, so the run counts as that one would (HOR-2527)', () => {
  test("the waypoint and the button take the same start: the refusal, the bank, Akara's re-draft, startReplay", () => {
    expect(game).toMatch(/start: \(start\) => this\.startAt\(kit, start\),/);
    const replay = game.slice(game.indexOf('private replayTier('), game.indexOf('private replayTier(') + 400);
    expect(replay).toMatch(/this\.startAt\(kit, \{ kind: 'replay', tier \}\)/);
    const at = game.slice(game.indexOf('private startAt('), game.indexOf('private startAt(') + 4500);
    expect(at).toMatch(/hardcoreRunRefusal\(\)/);
    expect(at).toMatch(/bankSavedRun\(this\.save, kit\.id\)/);
    expect(at).toMatch(/run\.redraft\) return this\.redraftKept\(go, false/);
    expect(at).toMatch(/start\.kind === 'replay'\) void this\.startReplay\(kit, start\.tier\)/);
    // startReplay is the one way a replay starts, its tier run (enterTier) with its own leaderboard run id (HOR-5971).
    expect(game).toMatch(/async startReplay\(kit: Kit, tier: number\) \{[\s\S]*?beginReplay\(this\.save, kit\.id, tier, this\.startRandom\(\)\)[\s\S]*?this\.startClass\(kit, 'hell', tierStart\(hero, replay/);
  });

  test("the replay it starts is the waypoint's: the same tier, under way, the climb untouched", () => {
    const save = climbed(40);
    const before = structuredClone(terrorOf(save, 'sorceress')!);
    const replay = beginReplay(save, 'sorceress', 40)!;
    const record = terrorOf(save, 'sorceress')!;
    expect(replay.tier).toBe(40);
    expect(record.replay).toEqual(replay);
    expect(record.pick).toBe(40);
    expect(underWay(record)).toBe(true);
    expect(record).toMatchObject({ best: before.best, open: before.open, cleared: before.cleared, offers: before.offers });
  });
});

describe('its lines in Korean (HOR-2527)', () => {
  test('every way and hint', () => {
    const lines = [
      ...tierReds({ tier: 40, open: 41 }, true, [{ row: 0, act: 4 }]).map((r) => r.label),
      tierDeathWays('TERROR 40', 40, { tier: 35, replay: true }, true, deathGo).hint!,
      tierDeathWays('TERROR 39', 39, { tier: 38, replay: false }, true, deathGo).hint!,
    ];
    for (const line of lines) expect(korean.translate(line), line).toMatch(/[가-힣]/);
    expect(korean.translate('REPLAY TERROR 35')).toBe('공포 영역 35 다시 하기');
    expect(korean.translate('Replay Terror 35')).toBe('공포 영역 35 다시 하기');
    expect(korean.translate("Enter: Terror 39 - R: replay Terror 38 - T: Charsi's wares - Esc: main menu")).toMatch(/R: .*38 다시 하기/);
  });
});

describe("a Terror tier's portal waits for her (HOR-2527)", () => {
  test('no backstop: still waiting long past 90 s, its bar full; an act portal still takes her at 90 s', () => {
    expect(portalStep(1000, 10 * PORTAL_BACKSTOP, false, false)).toEqual({ kind: 'wait', left: Infinity, bar: 1 });
    expect(portalStep(1000, PORTAL_BACKSTOP, false)).toEqual({ kind: 'travel', walked: false });
    // Called or stood in, she goes through as before.
    expect(portalStep(1000, 10 * PORTAL_BACKSTOP, true, false)).toEqual({ kind: 'travel', walked: true });
  });

  test('the game asks a tier for none, and the HUD with it; the clear and its clock were the save\'s as he fell', () => {
    expect(game).toMatch(/portalStep\(since, opened, [^\n]*, !world\.terror\)/);
    expect(game).toMatch(/portalStep\(this\.world\.time - clearing\.at, this\.world\.time - clearing\.portalAt, false, !this\.world\.terror\)/);
    // The tier's time limit stops with the win (bossFell), so waiting by the portal never times the tier out.
    expect(game).toMatch(/const limit = world\.terror && !world\.craft && !world\.siege && !this\.won \? this\.tierClock\.step/);
  });
});
