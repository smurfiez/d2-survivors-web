// HOR-2244 (HOR-2240's one death rule): the death screen says what the death cost the class's hero, in gold under the
// run's lines, in HOR-2133's "Lost: ..." words. Normal to Hell she's back to her bank (the last Baal she killed), or to
// level 1 with none; in the Terror tiers the tier drops back one, with D2's tenth of a level.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { deathCost, deathScreenLines, type DeathFacts } from '../src/game/deathScreen.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';

const korean = new Translator([ko as Record<string, string>]);
const facts = (over: Partial<DeathFacts> = {}): DeathFacts => ({ where: 'Act IV', difficulty: 'Nightmare', time: 1880, level: 70, kills: 900, earned: 0, bestBefore: null, cause: [], ...over });

describe('what a death cost her', () => {
  test('Normal to Hell: back to her bank, as Baal last fell; with no bank, level 1', () => {
    expect(deathCost('Sorceress', 48, null)).toBe('Lost: what you gained since Baal last fell. Your Sorceress is level 48 again.');
    expect(deathCost('Barbarian', null, null)).toBe('Lost: this climb. Your Barbarian starts again at level 1.');
  });

  test('the Terror tiers: the tier back one, and a tenth of a level; tier 1 stays open', () => {
    expect(deathCost('Sorceress', 95, { tier: 7, open: 6 })).toBe("Lost: Terror 7 and 10% of a level's experience. Terror 6 is open.");
    expect(deathCost('Sorceress', 95, { tier: 1, open: 1 })).toBe("Lost: 10% of a level's experience. Terror 1 stays open.");
  });

  test('in gold, under what killed her and above the run (HOR-3126)', () => {
    const lines = deathScreenLines(facts({ lost: deathCost('Sorceress', 48, null), bestBefore: 0 }));
    const at = lines.findIndex((l) => l.text.startsWith('Lost:'));
    expect(lines[at]).toEqual({ text: 'Lost: what you gained since Baal last fell. Your Sorceress is level 48 again.', color: 'gold' });
    expect(lines[at + 1].text).toMatch(/Level/);
    expect(lines.at(-1)?.text).toBe('New best time: 31:20');
  });

  test('Game puts it on the death screen, from her bank as it stood before the run ended', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    const die = game.slice(game.indexOf('  private die('), game.indexOf('\n  }\n', game.indexOf('  private die(')));
    expect(die.indexOf('const keptLevel = keptHero(this.save, this.kit.id, this.whose)')).toBeLessThan(die.indexOf('this.runSaver.ended(this.kit.id);'));
    expect(die).toContain('lost: deathCost(this.kit.name, keptLevel,');
  });

  test('in Korean', () => {
    expect(korean.translate(deathCost('Sorceress', 48, null))).toBe('잃은 것: 마지막으로 바알이 쓰러진 뒤 얻은 것. 원소술사은(는) 다시 레벨 48입니다.');
    expect(korean.translate(deathCost('Sorceress', null, null))).toBe('잃은 것: 이번 등반. 원소술사은(는) 레벨 1에서 다시 시작합니다.');
    expect(korean.translate(deathCost('Sorceress', 95, { tier: 7, open: 6 }))).toBe('잃은 것: 공포 영역 7과 레벨 경험치의 10%. 공포 영역 6이 열려 있습니다.');
    expect(korean.translate(deathCost('Sorceress', 95, { tier: 1, open: 1 }))).toBe('잃은 것: 레벨 경험치의 10%. 공포 영역 1은 계속 열려 있습니다.');
  });
});
