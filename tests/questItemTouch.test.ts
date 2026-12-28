// HOR-2426: touch screen players read a quest item's "Right Click to Read" and never found that a hold uses it. On a touch
// screen its box says "Hold" instead, and the character screen's hint names using.
import { expect, test } from 'vitest';
import type { Item } from '../src/game/items.ts';
import { describeQuestItem, QUEST_ITEMS, type QuestItemKind } from '../src/game/questItems.ts';

const kinds = Object.keys(QUEST_ITEMS) as QuestItemKind[];
const makeQuestItem = (kind: QuestItemKind) => ({ type: 'quest', base: QUEST_ITEMS[kind].code, name: QUEST_ITEMS[kind].name }) as unknown as Item;

test('on touch no quest item says right click or names a key, and every line that said right click says hold', () => {
  for (const kind of kinds) {
    const item = makeQuestItem(kind);
    const mouse = describeQuestItem(item, false).lines.map((l) => l.text);
    const touch = describeQuestItem(item, true).lines.map((l) => l.text);
    expect(touch.length).toBe(mouse.length);
    for (const [i, line] of mouse.entries()) {
      if (/right.click/i.test(line)) expect(touch[i]).toMatch(/^Hold/);
      // A touch screen has no keys: the Codex's "(T)" gives way to the skill button its tree opens from (HOR-2581).
      else if (/ \(T\)$/.test(line)) expect(touch[i]).toBe(`Tap a skill button to ${line.replace(/ \(T\)$/, '').replace(/^Spend/, 'spend')}`);
      else expect(touch[i]).toBe(line);
    }
    expect(touch.some((l) => /right.click|\([A-Z]\)$/i.test(l))).toBe(false);
  }
});

test('the hold lines read in Korean', async () => {
  const { Translator } = await import('../src/game/lang/translate.ts');
  const ko = (await import('../src/game/lang/ko.json')).default as Record<string, string>;
  const t = new Translator([ko]);
  for (const kind of kinds) for (const { text } of describeQuestItem(makeQuestItem(kind), true).lines) expect(t.translate(text)).not.toBe(text);
});
