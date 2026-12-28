// Cain's rewards in the harness (HOR-1638, tools/harness/cain.ts): the record matrix.ts --cain writes, every gift used;
// the rewarded twins and the pairs they're measured against; and the quest rates and clocks the pacing check reports.
import { describe, expect, test } from 'vitest';
import { cainGifts, readCain, QUEST_GIFTS } from '../src/game/quests.ts';
import { AUTO_SPLIT } from '../src/game/upgrades.ts';
import type { Save } from '../src/game/meta.ts';
import { CLASS_TREES } from '../src/game/classes/trees.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { cainMarks, damageTreeOf, fightShare, NO_DAMAGE_ATTRIBUTE, oneTreeFights, oneTreeTable, quantile, questRates, questTable, tierPairs, twinKey, windowTable, windowTimes, WINDOWS } from '../tools/harness/cain.ts';
import { pairArm } from '../tools/harness/provenance.ts';
import type { RunRecord } from '../tools/harness/summary.ts';
import { ALL_ARMS, ARMS, armsNamed, CAIN_ARMS, CAIN_PAIRS, RETURNING_RANKS, TARGETS } from '../tools/harness/targets.ts';

const CLASS_NAMES = Object.keys(CLASS_TREES) as ClassName[];
const save = (marks: ReturnType<typeof cainMarks>) => ({ cain: { freed: 'sorceress', quests: { sorceress: marks } } }) as unknown as Save;

describe('--cain writes the class record, every gift used', () => {
  test("full: D2's three difficulties' and Terror's gifts, the Books on every tree, the Tomes on the damage stat", () => {
    const marks = cainMarks('full', 2, 'energy');
    // Rings, the Malus and the Token give no gift: they're left out.
    expect(Object.keys(marks).sort()).toEqual(['H3', 'H4', 'H5', 'H6', 'M3', 'M4', 'M5', 'M6', 'N3', 'N4', 'N5', 'N6', 'T3', 'T4', 'T5', 'T6']);
    // The first Book goes to the damage tree, then the others in order.
    expect([marks.N6, marks.M6, marks.H6]).toEqual(['2', '1', '3']);
    expect(cainGifts(save(marks), 'sorceress')).toEqual({ life: 4 * QUEST_GIFTS.potion, resist: 4 * QUEST_GIFTS.scroll, allSkills: QUEST_GIFTS.horadric, trees: [1, 1, 1], attributes: { strength: 0, dexterity: 0, vitality: 0, energy: 4 * QUEST_GIFTS.tome } });
    // A save the game reads as it is: every mark one its reward can carry.
    expect(readCain(save(marks).cain, CLASS_NAMES)).toEqual(save(marks).cain);
  });
  test('the smaller sets are cumulative: Normal, then Nightmare, then Hell', () => {
    const gifts = (spec: 'normal' | 'nightmare' | 'hell') => cainGifts(save(cainMarks(spec, 3, 'strength')), 'sorceress');
    expect(gifts('normal')).toMatchObject({ life: QUEST_GIFTS.potion, resist: QUEST_GIFTS.scroll, allSkills: 0, trees: [0, 0, 1], attributes: { strength: QUEST_GIFTS.tome } });
    expect(gifts('nightmare')).toMatchObject({ life: 2 * QUEST_GIFTS.potion, trees: [1, 0, 1] });
    expect(gifts('hell')).toMatchObject({ life: 3 * QUEST_GIFTS.potion, resist: 3 * QUEST_GIFTS.scroll, allSkills: 0, trees: [1, 1, 1], attributes: { strength: 3 * QUEST_GIFTS.tome } });
  });
  test("the damage tree is the one most of the build's skills are in; none, tree 1", () => {
    expect(damageTreeOf([3, 1, 3])).toBe(3);
    expect(damageTreeOf([2, 1])).toBe(2);
    expect(damageTreeOf([])).toBe(1);
  });
  test("a hero who deals no damage yet takes AUTO STATS's own first stat (upgrades.ts AUTO_SPLIT)", () => {
    for (const cls of CLASS_NAMES) expect(NO_DAMAGE_ATTRIBUTE[cls]).toBe(AUTO_SPLIT[cls][0]);
  });
});

describe('the rewarded twins', () => {
  const arm = (id: string) => ALL_ARMS.find((a) => a.id === id)!;
  test('nine twins, each its pair played again with --cain full, and RETURNING_RANKS from a checkpoint', () => {
    expect(CAIN_ARMS.map((a) => a.id).sort()).toEqual(['afk-1-cain', 'afk-2-cain', 'afk-5-cain', 'afk-hell-cain', 'afk-nightmare-cain', 'continued-cain', 'fresh-cain', 'terror-1-cain', 'terror-climb-cain']);
    for (const twin of CAIN_ARMS) {
      const pair = arm(CAIN_PAIRS[twin.id as keyof typeof CAIN_PAIRS]);
      expect(pair).toBeDefined();
      expect(twin.args.slice(-2)).toEqual(['--cain', 'full']);
      expect(twin.args.slice(0, -2)).toEqual(pair.args.includes('--from-act') && !pair.args.includes('--ranks') ? [...pair.args, '--ranks', RETURNING_RANKS] : pair.args);
      expect(twin.runs).toBe(pair.runs);
    }
    // The veteran's pairs are the returning player's arms: run by run, the difference is Cain's alone.
    expect(CAIN_PAIRS['continued-cain']).toBe('continued-returning');
    expect(CAIN_PAIRS['afk-hell-cain']).toBe('afk-hell-returning');
  });
  test("they're named by --arms but aren't in the full check", () => {
    expect(ARMS.some((a) => a.id.endsWith('-cain'))).toBe(false);
    expect(armsNamed(['fresh-cain', 'fresh']).map((a) => a.id)).toEqual(['fresh', 'fresh-cain']);
    expect(new Set(ALL_ARMS.map((a) => a.id)).size).toBe(ALL_ARMS.length);
  });
  test("their rows: the veteran's P/T at most 1.6, the climb's tiers 4-10, and the AFK gate", () => {
    const row = (id: string) => TARGETS.find((t) => t.id === id)!;
    expect(row('pt-hell-continued-cain').band).toEqual({ max: 1.6 });
    expect(row('climb-tier-cain').band).toEqual({ min: 4, max: 10 });
    expect(row('afk-cain').gate).toBe(true);
  });
  test('a twin and its pair are the same run: the --cain and --ranks suffixes come off', () => {
    expect(twinKey('sorceress-smart-normal-kite-1-from5-equip-cont2-ranks-str10-dex10-vit10p1-ene10p1-gol10p1-mag10p3-dam5p2-rep5p1-rer3-ski3-ban3-res2-cain-full')).toBe('sorceress-smart-normal-kite-1-from5-equip-cont2');
    expect(twinKey('amazon-smart-normal-kite-2-equip-cain-full')).toBe('amazon-smart-normal-kite-2-equip');
    expect(twinKey('amazon-smart-normal-kite-2-equip')).toBe('amazon-smart-normal-kite-2-equip');
  });
  test('pairArm pairs by the key it is given', () => {
    const run = (id: string, pt: number) => ({ id, cls: 'sorceress', build: 'smart', mode: 'kite', difficulty: 'normal', run: 1, minutes: 1, realSeconds: 1, error: null, end: { reason: 'victory', act: 5, time: 1, level: 1, kills: 1 }, probe: { acts: [], deaths: [], levels: [] }, pt }) as RunRecord & { pt: number };
    const base = [run('a-1-equip', 1), run('a-2-equip', 1)];
    const twin = [run('a-1-equip-cain-full', 1.5), run('a-2-equip-cain-full', 1.2)];
    expect(pairArm('x', base, twin, () => false, (r) => r.pt, [1]).pairs).toBe(0);
    const paired = pairArm('x', base, twin, () => false, (r) => r.pt, [1], undefined, twinKey);
    expect(paired.pairs).toBe(2);
    expect(paired.all!.higher).toBe(2);
  });
  test("a climb's tiers, pair against twin", () => {
    const r = (id: string, tier: number) => ({ id, end: { tier } });
    const t = tierPairs([r('a-1', 5), r('b-1', 7), r('c-1', 6)], [r('a-1-cain-full', 8), r('b-1-cain-full', 7), r('c-1-cain-full', 9)]);
    expect(t).toMatchObject({ pairs: 3, base: 6, twin: 8, higher: 2, lower: 0 });
    expect(t.best).toBeCloseTo(8.8);
  });
});

describe("the pacing check's quests", () => {
  test("each quest's completion rate is the share of the arm's runs the engine says would have completed it", () => {
    const rates = questRates([{ quests: ['N3', 'N4'] }, { quests: ['N4'] }, { quests: [] }, {}]);
    expect(rates.N4).toBe(0.5);
    expect(rates.N3).toBe(0.25);
    expect(rates.T6).toBe(0);
    expect(questTable({ fresh: rates }, { fresh: 4 })).toContain('| N4 Andariel at Full Strength | 50% |');
  });
  test("a windowed quest's clock: each run's fastest fight that counts, on its own act and tier up", () => {
    const boss = (act: number, difficulty: string, seconds: number, tier = 0) => ({ kind: 'boss' as const, act, difficulty, tier, seconds });
    const runs = [
      // Normal's Duriel doesn't count for M3; Nightmare's and Hell's do, the fastest kept.
      { questTimes: [boss(1, 'normal', 10), boss(1, 'nightmare', 40), boss(1, 'hell', 35)] },
      { questTimes: [boss(1, 'normal', 10)] },
      // A Terror tier is Hell or harder.
      { questTimes: [boss(4, 'hell', 50, 3)] },
    ];
    expect(windowTimes(runs, WINDOWS.duriel)).toEqual([35]);
    expect(windowTimes(runs, WINDOWS.baal)).toEqual([50]);
    expect(windowTable({ continued: runs })).toContain('| continued | M3 | 30 s | 1 of 3 runs |');
  });
  test("One Tree's fights (HOR-2543): each run's best share at Mephisto, any difficulty, and at Baal in Hell or harder", () => {
    const fight = (act: number, difficulty: string, damage: Record<string, [number | null, number]>, held = false, tier = 0) => ({ kind: 'boss' as const, act, difficulty, tier, seconds: 30, oneTree: { damage, held } });
    const runs = [
      { questTimes: [fight(2, 'normal', { iceBolt: [3, 60], fireBolt: [1, 40] }), fight(2, 'nightmare', { blizzard: [3, 80], merc: [null, 20] }, true)] },
      // Normal's Baal is no H4's; a Terror tier's is.
      { questTimes: [fight(4, 'normal', { meteor: [1, 100] }), fight(4, 'hell', { meteor: [1, 70], merc: [null, 30] }, false, 2)] },
      {},
    ];
    // What no tree deals counts against the share; read over the trees alone, it doesn't.
    expect(fightShare(runs[1].questTimes![1])).toBe(0.7);
    expect(fightShare(runs[1].questTimes![1], true)).toBe(1);
    expect(oneTreeFights(runs, 'N6')).toEqual([{ share: 0.8, held: true }]);
    expect(oneTreeFights(runs, 'H4')).toEqual([{ share: 0.7, held: false }]);
    const table = oneTreeTable({ career: runs });
    expect(table).toContain('| career | N6 | 1 of 3 runs | 80% | 80% | 80% | 33% | 33% |');
    expect(table).toContain('| career | H4 | 1 of 3 runs | 70% | 70% | 70% | 0% | 0% |');
  });
  test('quantile', () => {
    expect(quantile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(quantile([1, 2, 3, 4, 5], 0.2)).toBeCloseTo(1.8);
    expect(quantile([], 0.5)).toBeNaN();
  });
});
