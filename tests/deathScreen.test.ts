// HOR-964: the death screen in D2's restraint: the blow that killed her, then the run in two lines, the best time only
// when it's new, and no line said twice. HOR-3126 left out the last seconds' burst, the best tier and a close best time.
import { describe, expect, test } from 'vitest';
import { deathScreenLines, type DeathFacts } from '../src/game/deathScreen.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const facts = (over: Partial<DeathFacts> = {}): DeathFacts => ({
  where: 'Act II',
  difficulty: 'Nightmare',
  time: 754,
  level: 23,
  kills: 412,
  earned: 1234,
  bestBefore: 1500,
  cause: ["Slain by Lord De Seis's Bone Spirit: 452 magic damage", 'One blow took more than half your life'],
  ...over,
});

const korean = new Translator([ko as Record<string, string>]);

describe('the death screen', () => {
  test('the blow alone, then where and when, then kills and gold; no best time far from it', () => {
    const lines = deathScreenLines(facts());
    expect(lines.map((l) => l.text)).toEqual(["Slain by Lord De Seis's Bone Spirit: 452 magic damage", 'Act II · Nightmare · 12:34 · Level 23', '412 monsters slain · +1,234 gold']);
    // The run is set a little apart from what killed her; its gold in gold.
    expect(lines[1].gap).toBe(true);
    expect(lines[2].parts?.map((p) => p.color)).toEqual(['white', 'white', 'gold']);
    // Each line once.
    expect(new Set(lines.map((l) => l.text)).size).toBe(lines.length);
  });

  test('a new best time in gold, a close one unsaid; Normal and no gold go unsaid', () => {
    expect(deathScreenLines(facts({ time: 1600 })).at(-1)).toEqual({ text: 'New best time: 26:40', color: 'gold' });
    expect(deathScreenLines(facts({ time: 1400 })).at(-1)?.text).toBe('412 monsters slain · +1,234 gold');
    // A first run sets the first best; a ?t= start sets none.
    expect(deathScreenLines(facts({ bestBefore: 0 })).at(-1)?.text).toBe('New best time: 12:34');
    expect(deathScreenLines(facts({ bestBefore: null })).at(-1)?.text).toBe('412 monsters slain · +1,234 gold');
    const plain = deathScreenLines(facts({ difficulty: null, earned: 0, cause: [] }));
    expect(plain.map((l) => l.text)).toEqual(['Act II · 12:34 · Level 23', '412 monsters slain']);
    expect(plain[0].gap).toBeUndefined();
  });

  test("a tier run says no best tier and no best time", () => {
    const lines = deathScreenLines(facts({ difficulty: 'Terror tier 7', bestBefore: 0, tierLine: 'Best tier: 9' }));
    expect(lines.at(-1)?.text).toBe('412 monsters slain · +1,234 gold');
  });

  test('in Korean, every line', () => {
    const lines = deathScreenLines(facts({ time: 1600 })).map((l) => korean.translate(l.text));
    expect(lines).toEqual([
      '군주 사이스의 뼈 영혼에 쓰러졌습니다: 마법 피해 452',
      '2막 · 악몽 · 26:40 · 레벨 23',
      '처치한 괴물 412 · +1,234 골드',
      '새 최고 기록: 26:40',
    ]);
  });
});
