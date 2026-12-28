// A Pandemonium key walked onto says where it went (HOR-6409): it never takes an inventory cell, the save counts it, so
// its banner names the count and where it shows, in English and in Korean. Players looked for it in the inventory and
// read it as lost; since HOR-6490 the inventory panel shows the keys, so the banner says the inventory.
import { describe, expect, test } from 'vitest';
import { pandemoniumItem, takePandemonium, takenLine } from '../src/game/pandemonium.ts';
import { loadSave } from '../src/game/meta.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const korean = new Translator([ko as Record<string, string>]);

describe('a key walked onto', () => {
  test("its banner gives the save's count and says it is in the inventory", () => {
    const save = loadSave('sorceress');
    takePandemonium(save, pandemoniumItem('pk2', 'key00001hate0001'));
    expect(takenLine(save, 'pk2')).toBe("Key of Hate: 1 · in your inventory");
    takePandemonium(save, pandemoniumItem('pk2', 'key00001hate0002'));
    expect(takenLine(save, 'pk2')).toBe("Key of Hate: 2 · in your inventory");
  });

  test('an organ says the same', () => {
    const save = loadSave('sorceress');
    takePandemonium(save, pandemoniumItem('bey', 'eye00001bey00001'));
    expect(takenLine(save, 'bey')).toBe("Baal's Eye: 1 · in your inventory");
  });

  test('in Korean, the name, the count and where, in D2R words', () => {
    const save = loadSave('sorceress');
    takePandemonium(save, pandemoniumItem('pk1', 'key00001terr0001'));
    expect(korean.translate(takenLine(save, 'pk1'))).toBe('공포의 열쇠: 1 · 인벤토리에 있습니다');
  });
});
