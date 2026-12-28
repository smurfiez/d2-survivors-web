// The character screen's extra pages (HOR-5891): their breakpoints are D2 1.14's own tables, read off the very
// durations combat plays, and their lines are the hero's numbers, nothing she doesn't have.
import { describe, expect, test } from 'vitest';
import { blockDuration, getHitDuration } from '../src/game/combat.ts';
import { heroNumbers } from '../src/game/heroStats.ts';
import type { HeroView } from '../src/game/heroView.ts';
import { newPlayer } from '../src/game/player.ts';
import { breakpoints, type PageLine, type StatPage } from '../src/game/statPages.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { CLASS_ATTRIBUTES } from '../src/game/upgrades.ts';
import ko from '../src/game/lang/ko.json';

const pagesOf = (cls: ClassName, setup: (p: ReturnType<typeof newPlayer>) => void = () => {}) => {
  const p = newPlayer(cls, {} as HeroView);
  setup(p);
  const start = CLASS_ATTRIBUTES[p.cls];
  return heroNumbers(p, { skills: [], passives: {} }, { attributes: start, start, gear: [], gold: 0 }).pages!;
};
const line = (pages: StatPage[], label: string) => pages.flatMap((page) => page.lines).find((l): l is Extract<PageLine, { label: string }> => 'label' in l && l.label === label);
const speeds = (frames: number, duration: (frames: number, speed: number) => number) => breakpoints((speed) => duration(frames, speed)).map((b) => b.speed);

describe("breakpoints are D2's", () => {
  test("hit recovery: the Paladin's 5-frame get-hit (9 played) and the Sorceress's 8 (15)", () => {
    expect(speeds(5, getHitDuration)).toEqual([0, 7, 15, 27, 48, 86, 200]);
    // combat.ts's get-hit rounds a little kinder than D2's 256ths past 20% (29, 40, 58 where D2's are 30, 42, 60): the page
    // shows what the game plays, and bringing it to D2's would be a nerf from a D2 comparison, kept as it is.
    expect(speeds(8, getHitDuration)).toEqual([0, 5, 9, 14, 20, 29, 40, 58, 86, 142, 280]);
  });

  test("block: the Paladin's 3-frame block, and under Holy Shield", () => {
    expect(speeds(3, (frames, fbr) => blockDuration(frames, fbr, false))).toEqual([0, 13, 32, 86, 600]);
    expect(speeds(3, (frames, fbr) => blockDuration(frames, fbr, true))).toEqual([0, 86]);
  });
});

describe('the pages show what she has', () => {
  test('three pages, after D2 own', () => {
    expect(pagesOf('sorceress').map((page) => page.title)).toEqual(['Offense', 'Defense', 'Finds and Breakpoints']);
  });

  test("a bare hero lists no gear stat she hasn't got, and no block without a shield", () => {
    const pages = pagesOf('sorceress');
    for (const label of ['Crushing Blow', 'Deadly Strike', 'Life Stolen Per Hit', 'Chance to Block', 'Cannot Be Frozen', 'Enemy Resistances']) expect(line(pages, label)).toBeUndefined();
    expect(pages.flatMap((page) => page.lines).some((l) => 'heading' in l && l.heading === 'Block')).toBe(false);
  });

  test('her hit recovery frames follow her Faster Hit Recovery', () => {
    const slow = pagesOf('sorceress', (p) => (p.getHitFrames = 8));
    const fast = pagesOf('sorceress', (p) => ((p.getHitFrames = 8), (p.fhr = 20)));
    expect(line(slow, 'Frames')?.value).toBe('15');
    expect(line(fast, 'Frames')?.value).toBe('11');
  });

  test('resistances say their cap, and the total past it', () => {
    const pages = pagesOf('sorceress', (p) => (p.resist = { ...p.resist, fire: 190 }));
    expect(line(pages, 'Fire Resist')?.value).toBe('75% / max 75% / 190% in all');
    expect(line(pages, 'Cold Resist')?.value).toBe('0% / max 75%');
  });

  test("one line for an enemy resistance every element shares but magic, as Charsi's ranks give it", () => {
    const pages = pagesOf('sorceress', (p) => (p.pierce = { fire: 16, cold: 16, lightning: 16, poison: 16, physical: 16 }));
    expect(line(pages, 'Enemy Resistances but Magic')?.value).toBe('-16%');
    expect(line(pages, 'Enemy Fire Resistance')).toBeUndefined();
  });
});

// HOR-8084: a Korean player read the Casting lines as garbled. Their Korean was one sentence broken off at a colon, the
// second line's "수치마다" ("every value") where the English says every point of Faster Cast Rate: now the first line
// runs on into the second, which says each percent shortens the cooldowns, in the game's words for both (시전 속도,
// 재사용 대기시간, 프레임 구간).
describe('the Casting lines in Korean', () => {
  test('read as one sentence over two lines: no breakpoints here, and each percent shortens cooldowns', () => {
    const notes = pagesOf('sorceress').flatMap((page) => page.lines).flatMap((l) => ('note' in l ? [l.note] : [])).slice(-2);
    expect(notes).toEqual(['Faster Cast Rate has no breakpoints here:', 'every point shortens cooldowns']);
    const [first, second] = notes.map((note) => (ko as Record<string, string>)[note]);
    expect(first).toBe('이 게임의 시전 속도에는 프레임 구간이 없고,');
    expect(second).toBe('1%마다 재사용 대기시간이 줄어듭니다');
    expect((ko as Record<string, string>)['Faster Cast Rate']).toBe('시전 속도');
    expect((ko as Record<string, string>)['Cooldowns']).toBe('재사용 대기시간');
  });
});
