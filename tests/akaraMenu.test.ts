// Akara's menu, as the user asked for it after its first build "looked complex and hard to understand" (HOR-2277,
// 22 Oct): three plain lines, each saying what it does, the earlier heroes on a list of their own, every second click
// saying what happens. In English and Korean.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { AFTER_BAAL, AGAIN_RESET, AGAIN_START, AGAIN_SWAP, AKARA_TRADE, akaraLines, type AkaraFacts } from '../src/game/akaraMenu.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';

const korean = new Translator([ko as Record<string, string>]);
const facts = (over: Partial<AkaraFacts> = {}): AkaraFacts => ({
  name: 'Sorceress',
  level: 99,
  bank: { level: 99, redraft: 0, waiting: false },
  free: true,
  price: 1000,
  affordable: true,
  saved: null,
  glows: false,
  retired: [
    { level: 71, where: 'Nightmare' },
    { level: 48, where: 'Normal' },
  ],
  ...over,
});
const texts = (lines: ReturnType<typeof akaraLines>) => lines.map((l) => [l.label, ...l.notes.map((n) => `${n.color}: ${n.text}`)]);

describe("Akara's menu", () => {
  test('at level 99 with two earlier heroes: re-draft, start over with the glow, the earlier heroes', () => {
    expect(texts(akaraLines(facts(), 'main', null))).toEqual([
      ['Re-draft your skills', 'grey: Keeps your level 99 and gear · free', "grey: Cain's Tomes and Books come back to read again"],
      ['Start over at level 1', "grey: Normal, Act I · keeps gear and Cain's gifts · free", 'gold: Earns the golden glow'],
      ['Earlier heroes (2)'],
    ]);
  });

  test('at level 60 with none: no list, and the glow waits for 99', () => {
    expect(texts(akaraLines(facts({ level: 60, bank: { level: 60, redraft: 0, waiting: false }, retired: [], free: false }), 'main', null))).toEqual([
      ['Re-draft your skills', 'grey: Keeps your level 60 and gear · 1,000 gold', "grey: Cain's Tomes and Books come back to read again"],
      ['Start over at level 1', "grey: Normal, Act I · keeps gear and Cain's gifts · free", 'grey: Reach level 99 first to earn the golden glow'],
    ]);
    // One who glows already keeps it.
    expect(akaraLines(facts({ level: 60, glows: true, retired: [] }), 'main', null)[1].notes[1]).toEqual({ text: 'Keeps the golden glow', color: 'gold' });
  });

  test("start over's second click says what happens", () => {
    expect(akaraLines(facts(), 'main', 'restart')[1].notes).toEqual([
      { text: 'Your level-99 Sorceress starts over and keeps the golden glow for good.', color: 'red' },
      { text: AGAIN_START, color: 'red' },
    ]);
    expect(akaraLines(facts({ level: 60 }), 'main', 'restart')[1].notes[0].text).toBe("Your level-60 Sorceress starts over at level 1. A copy is kept at Akara.");
  });

  test('the earlier heroes: a line each with where she stood, then Back; a swap says the hero now is kept', () => {
    expect(akaraLines(facts(), 'earlier', null).map((l) => l.label)).toEqual(['Level 71 · Nightmare · swap this hero in', 'Level 48 · Normal · swap this hero in', 'Back']);
    expect(akaraLines(facts(), 'earlier', 'retired:0')[0].notes).toEqual([
      { text: 'Your level-99 Sorceress is kept at Akara.', color: 'red' },
      { text: AGAIN_SWAP, color: 'red' },
    ]);
  });

  test('with a run of hers saved: the re-draft as ever, the start over saying it ends the run (HOR-2387)', () => {
    const saved = { act: 'Act III', where: 'Nightmare', back: 60 };
    const lines = akaraLines(facts({ level: 64, bank: { level: 64, redraft: 0, waiting: false }, free: false, price: 2000, saved }), 'main', null);
    expect(texts(lines)).toEqual([
      ['Re-draft your skills', 'grey: Keeps your level 64 and gear · 2,000 gold', "grey: Cain's Tomes and Books come back to read again"],
      ['Start over at level 1', 'grey: Ends your saved run (Act III, Nightmare) · free', 'grey: Reach level 99 first to earn the golden glow'],
      ['Earlier heroes (2)'],
    ]);
    expect(lines.every((l) => !l.disabled)).toBe(true);
    // The price greys it when the bank is short, as ever.
    expect(akaraLines(facts({ saved, free: false, affordable: false }), 'main', null)[0].disabled).toBe(true);
    // A tier run's.
    expect(akaraLines(facts({ saved: { act: 'Act V', where: 'Terror 7', back: 99 } }), 'main', null)[1].notes[0].text).toBe('Ends your saved run (Act V, Terror 7) · free');
    expect(akaraLines(facts({ saved }), 'earlier', null)[0]).toMatchObject({ disabled: false, notes: [{ text: 'Ends your saved run (Act III, Nightmare)', color: 'grey' }] });
    // Nowhere a line that waits on the run.
    const all = [...lines, ...akaraLines(facts({ saved }), 'earlier', null)].flatMap((l) => [l.label, ...l.notes.map((n) => n.text)]);
    expect(all.some((t) => /not while/i.test(t))).toBe(false);
  });

  test("the second click: the re-draft's as ever; the start over's and a swap's warn in red that it ends the run", () => {
    const saved = { act: 'Act III', where: 'Nightmare', back: 60 };
    const f = facts({ level: 64, bank: { level: 64, redraft: 0, waiting: false }, saved });
    const ends = { text: 'This ends your saved run in Act III.', color: 'red' };
    expect(akaraLines(f, 'main', 'reset')[0].notes).toEqual([{ text: AGAIN_RESET, color: 'red' }]);
    // The start over goes by her bank's level, as she'll stand once the run ends.
    expect(akaraLines(f, 'main', 'restart')[1].notes).toEqual([ends, { text: "Your level-60 Sorceress starts over at level 1. A copy is kept at Akara.", color: 'red' }, { text: AGAIN_START, color: 'red' }]);
    expect(akaraLines({ ...f, saved: { ...saved, back: 99 } }, 'main', 'restart')[1].notes[1].text).toBe('Your level-99 Sorceress starts over and keeps the golden glow for good.');
    expect(akaraLines(f, 'earlier', 'retired:1')[1].notes).toEqual([ends, { text: 'Your level-60 Sorceress is kept at Akara.', color: 'red' }, { text: AGAIN_SWAP, color: 'red' }]);
  });

  test('before her first Baal, a run or not: one plain grey line, neither offered (the user)', () => {
    const before = facts({ level: 30, bank: null, retired: [] });
    expect(akaraLines(before, 'main', null)).toEqual([{ key: 'wait', label: AFTER_BAAL, notes: [], disabled: true }]);
    expect(akaraLines({ ...before, saved: { act: 'Act III', where: 'Normal', back: 1 } }, 'main', null)).toEqual([{ key: 'wait', label: AFTER_BAAL, notes: [], disabled: true }]);
    // Restarted, at level 1 with her earlier self kept: the same till she kills Baal again.
    expect(akaraLines(facts({ level: null, bank: null, retired: [{ level: 60, where: 'Hell' }] }), 'main', null).map((l) => l.key)).toEqual(['wait', 'earlier']);
    expect(korean.translate(AFTER_BAAL)).toBe('기술 다시 뽑기와 처음부터 다시 시작: 첫 바알 처치 후');
  });

  test("start over's second click says what it shuts (HOR-2393), in Korean too", () => {
    const notes = (shuts: AkaraFacts['shuts']) => akaraLines(facts({ level: 60, shuts }), 'main', 'restart')[1].notes.map((n) => n.text);
    expect(notes('terror')).toEqual([
      "Your level-60 Sorceress starts over at level 1. A copy is kept at Akara.",
      'Nightmare, Hell and Terror close until your hero beats Baal on each again.',
      'Terror reopens at tier 1.',
      AGAIN_START,
    ]);
    expect(notes('hell')[1]).toBe('Nightmare and Hell close until your hero beats Baal on each again.');
    expect(notes('nightmare')[1]).toBe("Nightmare closes until your hero beats Normal's Baal again.");
    expect(notes(null)).toHaveLength(2);
    expect(notes('terror').slice(1, 3).map((t) => korean.translate(t))).toEqual([
      '악몽, 지옥, 공포 영역은 각 난이도의 바알을 다시 처치할 때까지 닫힙니다.',
      '공포 영역은 1단계부터 다시 열립니다.',
    ]);
    expect(korean.translate(notes('hell')[1])).toBe('악몽과 지옥은 각 난이도의 바알을 다시 처치할 때까지 닫힙니다.');
    expect(korean.translate(notes('nightmare')[1])).toBe('악몽은 보통 난이도의 바알을 다시 처치할 때까지 닫힙니다.');
  });

  test('a saved run in Korean', () => {
    const f = facts({ free: false, price: 2000, saved: { act: 'Act III', where: 'Nightmare', back: 60 } });
    const all = [...akaraLines(f, 'main', null), ...akaraLines(f, 'main', 'restart'), ...akaraLines(f, 'earlier', null)].flatMap((l) => l.notes.map((n) => n.text));
    const ko = all.map((t) => korean.translate(t));
    expect(ko).toContain('저장된 진행이 끝납니다 (3막, 악몽) · 무료');
    expect(ko).toContain('저장된 진행이 끝납니다 (3막, 악몽)');
    expect(ko).toContain('3막에서 저장된 진행이 끝납니다.');
    expect(korean.translate('Ends your saved run (Act V, Terror 7) · free')).toBe('저장된 진행이 끝납니다 (5막, 공포 영역 7) · 무료');
  });

  test('a re-draft under way goes on', () => {
    expect(texts(akaraLines(facts({ bank: { level: 99, redraft: 12, waiting: false } }), 'main', null))[0]).toEqual(['Re-draft your skills', 'gold: Level 99 · 12 levels to place']);
  });

  test('Game puts it over her and runs each line; the camp names a glowing hero', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain('const rows: NpcMenuRow[] = akaraLines(facts, page, armed).map((line) => ({');
    expect(game).toContain("if (key === 'earlier') return this.openAkara(null, 'earlier');");
    expect(game).toContain('...(glowing(this.save, kit.id) ? [RESTARTED_AT_99] : [])');
  });

  test('in Korean', () => {
    const lines = akaraLines(facts(), 'main', null).flatMap((l) => [l.label, ...l.notes.map((n) => n.text)]);
    expect(lines.map((t) => korean.translate(t))).toEqual([
      '기술 다시 뽑기',
      '레벨 99과(와) 장비는 그대로 · 무료',
      '케인의 고서와 기술 책을 돌려받아 다시 읽습니다',
      '레벨 1부터 다시 시작',
      '보통 1막 · 장비와 케인의 선물은 그대로 · 무료',
      '황금빛을 얻습니다',
      '이전 영웅 (2)',
    ]);
    expect(korean.translate(akaraLines(facts(), 'main', 'restart')[1].notes[0].text)).toBe('레벨 99 원소술사이(가) 처음부터 다시 시작하며 황금빛을 영원히 간직합니다.');
    expect(korean.translate('Level 71 · Nightmare · swap this hero in')).toBe('레벨 71 · 악몽 · 다시 데려오기');
    expect(korean.translate('Restarted at 99')).toBe('레벨 99에서 다시 시작함');
  });

  // HOR-3298: D2's Trade heads her menu, whatever else she has to offer: her potions for the next run's belt.
  test('Trade comes first on her menu, always, and opens her window', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toContain("if (page === 'main') rows.unshift({ label: AKARA_TRADE.label, note: { text: AKARA_TRADE.note, color: 'grey' }, run: () => this.openAkaraTrade() });");
    expect(game).toContain('if (!camp || !akara) return;');
    expect([AKARA_TRADE.label, AKARA_TRADE.note].map((t) => korean.translate(t))).toEqual(['거래', '다음 게임 벨트에 넣을 물약']);
  });
});
