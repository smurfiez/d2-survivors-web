// HOR-965: Baal's death opens a portal as every act boss's does, and his screen comes only through it; a Terror tier's
// boss the same. The win is the save's as he falls (win.ts winAtFall): the run's clock and best time stop there, the
// difficulty is slain and opened (or the tier cleared), and nothing before the portal (a death, a closed tab, Save and
// Exit) takes it back. Walking in sweeps what's still on the floor once and keeps the hero again as she stands.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { lastBoss, PORTAL_DELAY, PORTAL_OPENING, portalStep, portalTo, TOWNS } from '../src/game/actPortal.ts';
import { gatherFloor } from '../src/game/ending.ts';
import type { Item } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { loadSave, recordBestTime, keptHero, type Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { openTerror, settleTiers, terrorOf, tierLost } from '../src/game/terror.ts';
import { runClock, winAtFall, winAtPortal, type WinRun } from '../src/game/win.ts';
import type { Difficulty } from '../src/game/difficulty.ts';

const NUMERALS = ['I', 'II', 'III', 'IV', 'V'];
const game = readFileSync('src/game/Game.ts', 'utf8');

/** A fresh save, nothing opened. */
const fresh = (): Save => ({ ...loadSave('sorceress'), unlocked: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 } });
/** The hero as she stands: all a snapshot these read. */
const hero = (difficulty: Difficulty, level: number, xp = 0) => ({ cls: 'sorceress', difficulty, act: 5, run: { level, xp, pendingChests: [] } }) as unknown as SavedRun;
const run = (over: Partial<WinRun> & { level?: number } = {}): WinRun => {
  const { level = 40, ...rest } = over;
  const difficulty = rest.difficulty ?? 'normal';
  return { cls: 'sorceress', difficulty, time: 1800, continuedAt: null, tier: null, counts: true, snapshot: () => hero(rest.tier ? 'hell' : difficulty, level), ...rest };
};

describe("the last boss's portal", () => {
  test('Baal and every Terror tier boss are the last; the Cow King and the other act bosses lead on', () => {
    expect(lastBoss({ act: 4 })).toBe(true);
    expect(lastBoss({ act: 4, farm: true })).toBe(false);
    expect([0, 1, 2, 3].map((act) => lastBoss({ act }))).toEqual([false, false, false, false]);
    expect(lastBoss({ act: 1, terror: { tier: 3 } })).toBe(true);
    expect(lastBoss({ act: 0, farm: true, terror: { tier: 3, cow: true } })).toBe(true);
  });

  test("Baal's leads to Harrogath, a tier's to its act's town; the others to the next act, or back from the farm", () => {
    expect(portalTo({ act: 4 }, NUMERALS)).toBe('Harrogath');
    expect(portalTo({ act: 2, terror: {} }, NUMERALS)).toBe(TOWNS[2]);
    expect(portalTo({ act: 0, farm: true, terror: {} }, NUMERALS)).toBe('Rogue Encampment');
    expect(portalTo({ act: 0 }, NUMERALS)).toBe('Act II');
    expect(portalTo({ act: 0, farm: true }, NUMERALS)).toBe('Act I');
  });

  test('it opens after the beat and waits for her, as every act boss\'s', () => {
    expect(portalStep(PORTAL_DELAY - 0.1, null, false).kind).toBe('beat');
    expect(portalStep(PORTAL_DELAY, null, true).kind).toBe('open');
    expect(portalStep(PORTAL_DELAY + 30, 30, false).kind).toBe('wait');
    expect(portalStep(PORTAL_DELAY + 1, PORTAL_OPENING, true)).toEqual({ kind: 'travel', walked: true });
  });

  test("Game opens Baal's screen only through it, a tier's end only through its portals, the act's smith by them (HOR-3375, HOR-8286)", () => {
    // No more of the old beat straight into his screen.
    expect(game).not.toMatch(/VICTORY_BEAT/);
    expect(game.match(/this\.victory\(\)/g)).toHaveLength(1);
    expect(game).toMatch(/if \(step\.kind === 'travel'\) \{\n.*\n.*\n\s*if \(lastBoss\(world\)\) \{\n\s*play\('portal\.enter'\);\n\s*this\.victory\(\);/);
    // A tier's ends through a portal by its boss, taken by the logged command (takeExit), never a step.
    expect(game.match(/this\.tierVictory\(\)/g)).toHaveLength(1);
    expect(game).toMatch(/private leaveTier\(way: ExitWay, row\?: number\) \{\n\s*play\('portal\.enter'\);\n\s*this\.tierVictory\(\);/);
    expect(game).toMatch(/if \(this\.exitsHere\(\)\) return this\.waitAtExits\(dt\);/);
    // The fall is recorded as the act clears.
    expect(game).toMatch(/if \(lastBoss\(world\)\) this\.bossFell\(\);/);
    expect(game).toMatch(/return smithFor\(world\.act, world\.farm && !lastBoss\(world\)\);/);
  });

  test('its banner and the stamina bar read in Korean', () => {
    const korean = new Translator([ko as Record<string, string>]);
    expect(korean.translate('A portal to Harrogath has opened')).toBe('하로가스(으)로 가는 차원문이 열렸습니다');
    expect(korean.translate('Walk into the portal to Harrogath')).toBe('차원문으로 들어가면 하로가스(으)로 이동');
    for (const town of TOWNS) expect(korean.translate(town)).not.toBe(town);
  });
});

describe("Baal's fall", () => {
  test('slays the difficulty, opens the next, keeps the hero and sets the best time, as he falls', () => {
    const save = fresh();
    const won = winAtFall(save, run({ time: 1800, level: 40 }), () => true);
    expect(won).toEqual({ kind: 'baal', at: 1800, opened: 'nightmare', kept: { level: 40, next: 'nightmare', note: true }, terror: null });
    expect(save.unlocked.sorceress).toBe('nightmare');
    expect(save.baalSlain?.sorceress).toBe('normal');
    expect(save.bestTimes.normal).toBe(1800);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(40);
  });

  test("the best time is the fall's: the looting after it, and the portal, don't add to it", () => {
    const save = fresh();
    const won = winAtFall(save, run({ time: 1800 }));
    // Ninety seconds of looting later the clock still reads as he fell.
    expect(runClock(1890, won.at)).toBe(1800);
    expect(runClock(1890, null)).toBe(1890);
    // Game.recordBest, again at END THE RUN, goes by that clock.
    recordBestTime(save, 'normal', runClock(1890, won.at), null);
    winAtPortal(save, run({ time: runClock(1890, won.at) }), won);
    expect(save.bestTimes.normal).toBe(1800);
    // A continued difficulty's best is the time since it went on, apart.
    const continued = fresh();
    winAtFall(continued, run({ difficulty: 'nightmare', time: 3000, continuedAt: 1900 }));
    expect(continued.continuedBest?.nightmare).toBe(1100);
    expect(continued.bestTimes.nightmare).toBe(0);
    expect(game).toMatch(/recordBestTime\(this\.save, this\.difficulty, runClock\(this\.world\.time, this\.won\?\.at \?\? null\), this\.continuedAt\)/);
    expect(game).toMatch(/return timeOnDifficulty\(runClock\(this\.world\.time, this\.won\?\.at \?\? null\), this\.continuedAt\);/);
  });

  test('walking in keeps the hero again, with the levels she gained since; the win itself stays the fall\'s', () => {
    const save = fresh();
    const won = winAtFall(save, run({ level: 40 }));
    save.unlocked.sorceress = 'normal';
    winAtPortal(save, run({ level: 42 }), won);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(42);
    expect(won.kind === 'baal' && won.kept?.level).toBe(42);
    // Nothing of the fall's is done again: no unlock, no notice.
    expect(save.unlocked.sorceress).toBe('normal');
    expect(won.kind === 'baal' && won.kept?.note).toBe(false);
  });

  test("Hell's opens the Terror tiers once, its hero kept for them", () => {
    const save = fresh();
    const won = winAtFall(save, run({ difficulty: 'hell', level: 80 }));
    expect(won).toMatchObject({ kind: 'baal', opened: null, kept: null, terror: { level: 80, note: true } });
    expect(terrorOf(save, 'sorceress')?.open).toBe(1);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(80);
    winAtPortal(save, run({ difficulty: 'hell', level: 81 }), won);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(81);
  });

  test('a ?t= test start records nothing', () => {
    const save = fresh();
    const won = winAtFall(save, run({ counts: false }));
    winAtPortal(save, run({ counts: false }), won);
    expect(save.unlocked.sorceress).toBeUndefined();
    expect(save.bestTimes.normal).toBe(0);
    expect(keptHero(save, 'sorceress')).toBeNull();
  });

  test('Game records it once (bossFell), ends the saved run as he falls, and his screen takes what the fall left', () => {
    expect(game).toMatch(/private bossFell\(\): Won \{\n\s*if \(this\.won\) return this\.won;\n\s*this\.won = winAtFall\(/);
    // Her climb record's step (HOR-3060) and a Hardcore run's end on her life record (HOR-3540) go into the same write.
    expect(game).toMatch(/this\.won = winAtFall\([^\n]*\);\n\s*this\.runSaver\.ended\(this\.kit\.id\);\n\s*(this\.climbStep\(\);\n\s*)?(\/\/ A Hardcore run's end[^\n]*\n\s*if \(this\.hcFollows\(\)\) lifeEnd\([^\n]*\);\n\s*)?writeSave\(this\.save, true\);/);
    // And the next difficulty's clock starts again as the run goes on.
    expect(game).toMatch(/private continueRunTo\(\) \{[\s\S]*?this\.won = null;[\s\S]*?void this\.travel\('difficulty'\);/);
  });
});

describe("the floor at the last boss's portal (HOR-857/886)", () => {
  test('swept once: what was taken leaves the floor, so a second sweep finds nothing and nothing counts twice; the gear stays (HOR-1238)', () => {
    const ring = { id: 'r', base: 'Ring', name: 'Storm Coil', rarity: 'rare', type: 'ring', level: 1, mods: [] } as unknown as Item;
    const floor = [
      { item: ring, kind: 'item', value: 0, dead: false },
      { item: null, kind: 'gold', value: 300, dead: false },
      { item: null, kind: 'chest', value: 1, dead: false },
    ];
    const first = gatherFloor(floor);
    expect([first.gold, first.chests, first.gone]).toEqual([300, [true], [floor[1], floor[2]]]);
    // Game.collectFloorLoot marks what went dead.
    for (const p of first.gone) p.dead = true;
    const second = gatherFloor(floor);
    expect([second.gold, second.chests, second.gone]).toEqual([0, [], []]);
    expect(floor[0].dead).toBe(false);
  });

  test('Game sweeps it as she goes through or leaves by Save and Exit, after the fall, the portals gone with it', () => {
    expect(game).toMatch(/private takeLastPortal\(won: Won\) \{\n\s*this\.clearing\?\.portal\?\.remove\(\);\n\s*this\.clearing\?\.exits\?\.remove\(\);\n\s*this\.leaveSmith\(\);\n\s*this\.clearing = null;\n\s*this\.hud\.noticesClearOf\(null\);\n\s*const taken = gatheredParts\(this\.collectFloorLoot\(\)\);\n\s*winAtPortal\(/);
    expect(game).toMatch(/const won = this\.bossFell\(\);\n\s*const taken = this\.takeLastPortal\(won\);\n\s*if \(won\.kind !== 'baal'\) return;/);
    // A tier's, through any of its portals (HOR-8286): the floor swept before its gold is banked.
    expect(game).toMatch(/const won = this\.bossFell\(\);\n\s*this\.takeLastPortal\(won\);\n\s*if \(won\.kind !== 'tier'\) return;\n\s*this\.bankGold\(true, 'won'\);/);
    // Past an act boss instead (HOR-1340), his own portal's sweep, never both: through the logged `leave` call, so an
    // online run's replay does it too (HOR-7457), then her gold banked.
    expect(game).toMatch(/private leftBeforePortal\(\) \{\n\s*if \(this\.won\) this\.takeLastPortal\(this\.won\);\n\s*else if \(this\.clearing && this\.runSaver\.bossDown\) \{[^}]*\}\n\s*\}/);
    expect(game).toMatch(/if \(this\.won \|\| \(this\.clearing && this\.runSaver\.bossDown\)\) \{\n\s*this\.command\('leave'\);\n\s*this\.finishInputLog\(\);\n\s*\}\n\s*this\.bankGold\(false\);/);
    // Baal's screen's ways on (HOR-7488): CONTINUE, Charsi's wares and END THE RUN through the logged `afterBaal` call, so an
    // online run's last batch of Act V, which takes the world past it, has its replay go the same way.
    expect(game).toMatch(/const onward = \(\) => this\.command\('afterBaal', 'onward'\);\n\s*const end = \(\) => this\.command\('afterBaal', 'end'\);\n\s*this\.afterBaal = \{ next, continue: onward, end \};/);
    expect(game).toMatch(/run: onward \}\]/);
    expect(game).toMatch(/run: \(\) => this\.command\('afterBaal', 'town'\)/);
    expect(game).toMatch(/case 'afterBaal':\n\s*if \(!this\.afterBaal\) return;\n\s*if \(a === 'onward'\) return this\.continueRunTo\(\);\n\s*if \(a === 'town'\) return this\.visitAfterBaal\(\);\n\s*if \(a === 'end'\) return this\.endAfterBaal\(\);/);
  });
});

describe('between the fall and the portal', () => {
  test('a death keeps the win: the difficulty stays opened and slain, the best time the fall\'s', () => {
    const save = fresh();
    const won = winAtFall(save, run({ time: 1800 }));
    // What a death's screen does to the save (Game.die): its best time by the stopped clock, the tier rule a no-op.
    recordBestTime(save, 'normal', runClock(1850, won.at), null);
    tierLost(save, 'sorceress');
    expect(save.unlocked.sorceress).toBe('nightmare');
    expect(save.baalSlain?.sorceress).toBe('normal');
    expect(save.bestTimes.normal).toBe(1800);
    expect(keptHero(save, 'sorceress')).not.toBeNull();
    // And she keeps her last point of life while the act clears, as after every act boss (HOR-857).
    expect(game).toMatch(/if \(player\.life <= 0 && this\.clearing\) player\.life = Math\.max\(1, player\.life\);/);
  });

  test('a closed tab keeps it: the save was written as he fell, and the hero is kept again as the page hides', () => {
    expect(game).toMatch(/if \(this\.won\) attempt\('won: the kept hero', \(\) => winAtPortal\(this\.save, this\.winRun\(\), this\.won!\)\);/);
    // Save and Exit has nothing to warn of, and says what's kept.
    expect(game).toMatch(/exitWarning\(writeSave\(this\.save, true\), this\.won \? ACTS\.length : this\.savedAct\(\), this\.won \? null : this\.leaveCost\(\)\)/);
    // And the hero as she stands, banked (HOR-2240).
    expect(game).toContain('if (won?.kept) return keptLine(this.kit.name, this.level, won.kept.next);');
  });
});

describe("a Terror tier's boss", () => {
  const tierSave = () => {
    const save = fresh();
    openTerror(save, 'sorceress', () => 0.5);
    const record = terrorOf(save, 'sorceress')!;
    record.open = 7;
    record.best = 6;
    record.playing = 0;
    return save;
  };

  test('clears the tier as he falls: the next open, the hero kept, no best time', () => {
    const save = tierSave();
    const won = winAtFall(save, run({ difficulty: 'hell', tier: 7, level: 85 }));
    expect(won).toEqual({ kind: 'tier', at: 1800, tier: 7, best: 7, open: 8 });
    const record = terrorOf(save, 'sorceress')!;
    expect([record.best, record.open, record.playing]).toEqual([7, 8, undefined]);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(85);
    expect(save.bestTimes.hell).toBe(0);
  });

  test('a death or a closed tab before his portal costs nothing; walking in keeps her as she stands', () => {
    const save = tierSave();
    const won = winAtFall(save, run({ difficulty: 'hell', tier: 7, level: 85 }));
    const offers = JSON.stringify(terrorOf(save, 'sorceress')!.offers);
    tierLost(save, 'sorceress');
    expect(settleTiers(save)).toBe(false);
    expect(JSON.stringify(terrorOf(save, 'sorceress')!.offers)).toBe(offers);
    expect(keptHero(save, 'sorceress')?.run.xp).toBe(0);
    winAtPortal(save, run({ difficulty: 'hell', tier: 7, level: 86 }), won);
    expect(keptHero(save, 'sorceress')?.run.level).toBe(86);
    expect(terrorOf(save, 'sorceress')!.open).toBe(8);
  });

  test('a ?terror= test tier changes nothing of the ladder', () => {
    const save = tierSave();
    const won = winAtFall(save, run({ difficulty: 'hell', tier: 7, counts: false }));
    expect(won).toMatchObject({ kind: 'tier', tier: 7, best: 6, open: 8 });
    expect(terrorOf(save, 'sorceress')!.open).toBe(7);
  });
});
