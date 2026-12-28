// A chest's level-ups by act (HOR-416): an act boss's 1, 3 or 5 in every act; a champion pack's or a unique's one in
// Acts I and II, one in four in Act III and none in Acts IV and V (a full build's pick instead: attribute points or +1
// to a tree), so the build's last levels come from the character's own, as D2's skill points do.
import { afterEach, describe, expect, test, vi } from 'vitest';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS } from '../src/game/skills.ts';
import { kitFor, type SkillId } from '../src/game/classes/index.ts';
import { autoAssignChest, CHEST_POINTS_LINE, chestLevelUps, FIELD_CHEST_LEVEL_UPS, newBuild, openChest, type Build } from '../src/game/upgrades.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { newPlayer } from '../src/game/player.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { PassiveId, World } from '../src/game/types.ts';
import { drawFrom } from './random.ts';

const sorceress = kitFor('sorceress')!;

function build(level: number, skills: Partial<Record<SkillId, number>> = {}, passives: Partial<Record<PassiveId, number>> = {}): Build {
  const held = Object.entries(skills) as [SkillId, number][];
  return { ...newBuild(sorceress), level, skills: held.map(([id, l]) => ({ id, level: l, cooldown: 0 })), passives };
}

const world = (act: number) => ({ act, gold: 0, player: newPlayer('sorceress', {} as HeroView) }) as unknown as World;
const acts = [0, 1, 2, 3, 4];

describe("a chest's level-ups (HOR-416)", () => {
  test("a champion's or a unique's: one in Acts I and II, one in four in Act III, none in Acts IV and V", () => {
    expect(FIELD_CHEST_LEVEL_UPS).toEqual([1, 1, 0.25, 0, 0]);
    expect(acts.map((act) => chestLevelUps(act, false, 0))).toEqual([1, 1, 1, 0, 0]);
    expect(acts.map((act) => chestLevelUps(act, false, 0.24))).toEqual([1, 1, 1, 0, 0]);
    expect(acts.map((act) => chestLevelUps(act, false, 0.25))).toEqual([1, 1, 0, 0, 0]);
    expect(acts.map((act) => chestLevelUps(act, false, 0.999))).toEqual([1, 1, 0, 0, 0]);
  });

  test("an act boss's: 1, 3 or 5 in every act, the bigger hauls rare", () => {
    for (const act of acts) {
      expect(chestLevelUps(act, true, 0.01)).toBe(5);
      expect(chestLevelUps(act, true, 0.1)).toBe(3);
      expect(chestLevelUps(act, true, 0.5)).toBe(1);
    }
  });

  test("Act IV's field chest holds a full build's pick, not a level, and still evolves a ready skill", () => {
    const plain = build(40, { fireBolt: 3 }, { warmth: 1 });
    const before = Object.values(plain.attributes).reduce((a, b) => a + b, 0);
    const lines = openChest(plain, world(3), false);
    expect(lines).toHaveLength(2);
    expect(lines[0].text).not.toMatch(/ level \d+$/);
    expect(lines[1].text).toMatch(/^\d+ gold$/);
    expect(plain.skills[0]).toMatchObject({ id: 'fireBolt', level: 3 });
    expect(plain.passives).toEqual({ warmth: 1 });
    // Attribute points, banked (HOR-956), or +1 to the tree Fire Bolt is on.
    expect(Object.values(plain.attributes).reduce((a, b) => a + b, 0)).toBe(before);
    expect(plain.unspent === 5 || plain.trees.some((t) => t > 0)).toBe(true);

    const ready = build(40, { fireBolt: SKILLS.fireBolt.maxLevel }, { warmth: 1 });
    expect(openChest(ready, world(3), false)[0].text).toBe('Fire Bolt evolved into Fire Ball!');
  });

  test("Act I's field chest and Act IV's act boss's level the build", () => {
    const early = build(10, { fireBolt: 3 });
    expect(openChest(early, world(0), false)[0].text).toBe('Fire Bolt level 4');
    const late = build(40, { fireBolt: 3 });
    expect(openChest(late, world(3), true).length).toBeGreaterThanOrEqual(2);
    expect(late.skills[0].level).toBeGreaterThan(3);
  });

  test('never hands out a banished card (HOR-823)', () => {
    for (let i = 0; i < 50; i++) {
      // Act I: a level. Fire Bolt's next level banished leaves Warmth's.
      const early = build(10, { fireBolt: 3 }, { warmth: 1 });
      early.banished.add('skill:fireBolt');
      expect(openChest(early, world(0), false)[0].text).not.toMatch(/^Fire Bolt/);
      expect(early.skills[0].level).toBe(3);
      // Act IV: a full build's pick. Strength, Dexterity and Vitality banished leave Energy, whose points bank (HOR-956),
      // or +1 to Fire Bolt's tree.
      const late = build(40, { fireBolt: 3 }, { warmth: 1 });
      for (const a of ['strength', 'dexterity', 'vitality']) late.banished.add(`attribute:${a}`);
      openChest(late, world(3), false);
      expect([late.attributes.strength, late.attributes.dexterity, late.attributes.vitality]).toEqual([0, 0, 0]);
      expect((late.unspent ?? 0) > 0 || late.trees.some((t) => t > 0)).toBe(true);
    }
  });
});

describe("a chest's attribute points bank (HOR-956)", () => {
  test('for the character screen\'s "+" (or AUTO STATS), never spent on an attribute the chest picks', () => {
    // No skill held, so no tree to raise: the pick is attribute points.
    const plain = build(40);
    const lines = openChest(plain, world(3), false);
    expect(plain.attributes).toEqual(newBuild(sorceress).attributes);
    expect(plain.unspent).toBe(5);
    expect(lines[0]).toEqual({ text: '+5 stat points to spend', rarity: 'normal' });
    openChest(plain, world(4), false);
    expect(plain.unspent).toBe(10);
    expect(plain.attributes).toEqual(newBuild(sorceress).attributes);
  });
});

describe("a chest's stat points AUTO STATS has spent say where they went (HOR-1298)", () => {
  afterEach(() => vi.restoreAllMocks());
  const korean = new Translator([ko as Record<string, string>]);
  const texts = (lines: { text: string }[]) => lines.map((line) => line.text);

  test('the split, the most first, in place of "to spend": the character screen\'s "+" has nothing left to show', () => {
    // No skill held: the pick is stat points, and AUTO STATS goes by the Sorceress's split, three of Energy to one of Vitality.
    const plain = build(40);
    const w = world(3);
    const lines = autoAssignChest(plain, w.player, openChest(plain, w, false));
    expect(plain.unspent).toBeUndefined();
    expect([plain.attributes.energy, plain.attributes.vitality]).toEqual([4, 1]);
    expect(texts(lines)).not.toContain(CHEST_POINTS_LINE);
    expect(lines[0]).toEqual({ text: '+5 stat points: Energy +4, Vitality +1', rarity: 'normal' });
    expect(korean.translate(lines[0].text)).toBe('능력치 포인트 +5: 에너지 +4, 활력 +1');
  });

  test('all in one stat: "+5 Energy"', () => {
    const plain = build(40);
    // Vitality well ahead of the split already, as points spent by hand leave it: all five go to Energy.
    plain.history = Array.from({ length: 10 }, () => 'point:vitality');
    const w = world(3);
    const lines = autoAssignChest(plain, w.player, openChest(plain, w, false));
    expect(lines[0]).toEqual({ text: '+5 Energy', rarity: 'normal' });
    expect(korean.translate(lines[0].text)).toBe('+5 에너지');
  });

  test("an act boss's chest of three picks: one line for its 15 points, its gold kept", () => {
    drawFrom(() => 0.1);
    const plain = build(40);
    const w = world(4);
    const opened = openChest(plain, w, true);
    expect(texts(opened).filter((text) => text === CHEST_POINTS_LINE)).toHaveLength(3);
    const lines = autoAssignChest(plain, w.player, opened);
    expect(texts(lines)).toEqual(['+15 stat points: Energy +12, Vitality +3', opened[opened.length - 1].text]);
  });

  test('with AUTO STATS off nothing is spent and the line still says to spend them; in Korean as HOR-1320 asked', () => {
    const plain = build(40);
    const lines = openChest(plain, world(3), false);
    expect(lines[0].text).toBe(CHEST_POINTS_LINE);
    expect(plain.unspent).toBe(5);
    expect(korean.translate(CHEST_POINTS_LINE)).toBe('쓸 수 있는 포인트 +5');
  });

  test('a chest with no stat points is left as it was', () => {
    const held = build(40, { fireBolt: 3 });
    const w = world(0);
    const opened = openChest(held, w, false);
    expect(autoAssignChest(held, w.player, opened)).toEqual(opened);
  });
});
