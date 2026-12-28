// HOR-6663: "Nightmare Act III's High Council always ends one short, so the quest can't be finished" (zh-TW).
// A Council member was a plain super unique: past its first minute, unhurt or out of the field, or with the act two
// areas on (Travincal's three by the Durance's second level), it backed off for good, and with it The High Council
// (M2), which wants all six slain in one Act III. D2's Council holds Travincal and the Durance till it's slain. Now
// each holds its ground while M2 still waits on it, as the Search for Cain's Treehead and Rakanishu do (HOR-2094).
import { describe, expect, test } from 'vitest';
import { ACTS } from '../src/game/acts/index.ts';
import type { Difficulty } from '../src/game/difficulty.ts';
import { QuestRun } from '../src/game/quests.ts';
import type { Save } from '../src/game/meta.ts';
import { staying } from '../src/game/stage.ts';
import type { Enemy, World } from '../src/game/types.ts';

const ACT_III = ACTS[2];
const COUNCIL = ACT_III.events.filter((e): e is Extract<typeof e, { type: 'superUnique' }> => e.type === 'superUnique' && e.monster.startsWith('councilmember'));

/** Act III on `difficulty`, its clock at act time `at`, the hero at the origin. */
const actIII = (difficulty: Difficulty, at: number, farm = false) =>
  ({ act: 2, actStart: 0, time: at, difficulty, farm, player: { x: 0, y: 0 }, view: { halfW: 640, halfH: 360 } }) as unknown as World;

/** The quests of a counted run, Cain free, with the save's marks `marks`. */
const questsOf = (marks: Record<string, string> = {}, freed = true) =>
  new QuestRun({ save: (freed ? { cain: { freed: 'amazon', quests: { amazon: marks } } } : {}) as unknown as Save, cls: () => 'amazon', counts: () => true, build: () => ({ evolutions: 0 }), treeOf: () => null, write: () => {} });

/** Council member `name` come at act time `born`, unhurt and out of view, as one the hero walked past. */
const member = (name: string, born: number) => ({ name, rank: 'boss', superUnique: true, born, life: 1000, maxLife: 1000, x: 5000, y: 0 }) as unknown as Enemy;

describe("the High Council holds its ground while The High Council waits on it (HOR-6663)", () => {
  test('six of them, three in Travincal and three on the Durance', () => {
    expect(COUNCIL).toHaveLength(6);
  });

  test("on Nightmare, every one left unhurt behind her stays till Mephisto's fight, two areas on", () => {
    const quests = questsOf();
    for (const event of COUNCIL) {
      const w = actIII('nightmare', event.at);
      const e = member(event.name, event.at);
      quests.namedArrived(w, e);
      // Two minutes on: past the act's last area for Travincal's, unhurt and out of the field for all.
      w.time = event.at + 120;
      expect(staying(w, e, false), event.name).toBe(true);
    }
  });

  test('once M2 is done for her class, on Normal where it counts for nothing, on the farm, or before Cain is free, they are the field\'s as any super unique', () => {
    const toorc = COUNCIL[0];
    for (const [w, quests] of [
      [actIII('nightmare', toorc.at), questsOf({ M2: 'o' })],
      [actIII('normal', toorc.at), questsOf()],
      [actIII('nightmare', toorc.at, true), questsOf()],
      [actIII('nightmare', toorc.at), questsOf({}, false)],
    ] as const) {
      const e = member(toorc.name, toorc.at);
      quests.namedArrived(w, e);
      w.time = toorc.at + 120;
      expect(staying(w, e, false)).toBe(false);
    }
  });

  test('another super unique of Act III still backs off', () => {
    const w = actIII('nightmare', 212);
    const stormtree = member('Stormtree', 212);
    questsOf().namedArrived(w, stormtree);
    w.time = 212 + 120;
    expect(staying(w, stormtree, false)).toBe(false);
  });
});
