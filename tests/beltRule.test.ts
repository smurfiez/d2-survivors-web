// HOR-2510: a potion walked onto goes into the belt only at full life, and is drunk at once below it (pickups.ts
// beltTakes). Nothing said so, and players filed their potions "auto-consumed" as a bug (HOR-2501). The belt's hover says
// it, an empty column's too (a belt drunk dry is when they ask), and a finger's tap on an empty column shows it.
import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { BELT_RULE_LINE, beltLines, HEALING_POTIONS } from '../src/game/belt.ts';

const healing = HEALING_POTIONS[0];

test("a column's hover says where a picked-up potion goes, an empty one's too, but not while the belt is shut", () => {
  expect(beltLines(['potion'], healing, 1, false).at(-1)).toEqual({ text: BELT_RULE_LINE, color: 'grey' });
  expect(beltLines([], healing, 1, false)).toEqual([{ text: BELT_RULE_LINE, color: 'grey' }]);
  // No Potions in the Belt (HOR-1463): every potion walked onto is drunk, so the line would be wrong.
  expect(beltLines(['potion'], healing, 1, true).map((line) => line.text)).not.toContain(BELT_RULE_LINE);
  expect(beltLines([], healing, 1, true)).toEqual([]);
});

test('in English and Korean', () => {
  expect(BELT_RULE_LINE).toBe("A potion picked up at full life goes into the belt; below it, it's drunk at once");
  expect(new Translator([ko as Record<string, string>]).translate(BELT_RULE_LINE)).toBe('생명력이 가득할 때 주운 물약은 벨트에 들어가고, 그보다 낮을 때는 바로 마십니다');
});

test("a finger's tap on an empty column shows its box, where a tap on a full one drinks", () => {
  const hud = new TextDecoder().decode(readFileSync('src/game/d2hud.ts'));
  // On the finger's touch, not its click, so a second finger drinks while the first steers (HOR-3925).
  expect(hud).toContain("slot.addEventListener('pointerdown', (e) => {\n        if (e.pointerType !== 'touch') return;");
  expect(hud).toContain('if (this.last?.belt?.columns[i]?.length) return this.drinkFrom?.(i);');
  expect(hud).toContain('if (!this.touchPress) this.drinkFrom?.(i);');
});
