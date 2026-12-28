// HOR-1463: a Terror tier's No Potions in the Belt shut the belt (Game.drinkFrom, pickups.ts), but the belt drew its
// potions as ever, so players read the affix as broken (two reports on Discord). While it runs the belt is drawn shut, its
// potions greyed as D2 greys what can't be used, its hover says why in red, and a press says so too.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { BELT_RULE_LINE, BELT_SHUT_LINE, beltLines, HEALING_POTIONS } from '../src/game/belt.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const source = (file: string) => new TextDecoder().decode(readFileSync(file));
const healing = HEALING_POTIONS[0];

describe('the belt under No Potions in the Belt (HOR-1463)', () => {
  test("a column's hover: what it holds and how to drink it, or, shut, why it can't be drunk", () => {
    expect(beltLines(['potion', 'potion'], healing, 0, false)).toEqual([
      { text: `${healing.name} (2)`, color: 'white' },
      { text: `Heals ${healing.life} Life`, color: 'white' },
      { text: 'Press 1 or click to drink', color: 'grey' },
      { text: BELT_RULE_LINE, color: 'grey' },
    ]);
    expect(beltLines(['rejuvenation'], healing, 2, true)).toEqual([
      { text: 'Full Rejuvenation Potion', color: 'white' },
      { text: 'Restores all Life and Mana', color: 'white' },
      { text: BELT_SHUT_LINE, color: 'red' },
    ]);
    expect(beltLines([], healing, 0, true)).toEqual([]);
  });

  test('in English and Korean', () => {
    expect(BELT_SHUT_LINE).toBe('No Potions in the Belt: none can be drunk in this tier');
    expect(new Translator([ko as Record<string, string>]).translate(BELT_SHUT_LINE)).toBe('벨트 물약 사용 불가: 이 단계에서는 물약을 마실 수 없습니다');
  });

  test('the HUD is told, draws the slots shut and greyed, and a refused press says why', () => {
    const game = source('src/game/Game.ts');
    expect(game).toContain('beltShut: !!this.world.terror && beltShut(this.world.terror.affixes),');
    expect(game).toContain("this.hud.banner(BELT_SHUT_LINE, 'normal', { key: 'belt-shut' });");
    const hud = source('src/game/d2hud.ts');
    expect(hud).toContain("slot.classList.toggle('shut', shut);");
    expect(source('src/style.css')).toContain('#ctrlpnl .belt-slot.shut .belt-icon {');
  });
});
