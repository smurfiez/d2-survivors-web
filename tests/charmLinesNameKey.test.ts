// A charm's box names the key that opens the Charms window (HOR-6407): "Keep in the Charms Window to Gain Bonus (H)" and,
// in the bag, "Gives nothing until it lies in the Charms Window (H)". D2 has no Charms window, so players couldn't
// find it. On a touch screen there's no key, and the lines stay as they were. The label and the key translate apart.
import { describe, expect, test } from 'vitest';
import { CHARM_IDLE, charmsKeyed } from '../src/game/character.ts';
import { CHARM_LINE } from '../src/game/items.ts';
import { forgetKeys } from '../src/game/keys.ts';
import { Translator } from '../src/game/lang/translate.ts';
import ko from '../src/game/lang/ko.json';

const korean = new Translator([ko as Record<string, string>]);
const toKorean = (text: string) => korean.translate(text);

describe("a charm's Charms Window lines", () => {
  test('with a keyboard, both end on the Charms key', () => {
    forgetKeys();
    expect(charmsKeyed(CHARM_LINE, false)).toBe('Keep in the Charms Window to Gain Bonus (H)');
    expect(charmsKeyed(CHARM_IDLE, false)).toBe('Gives nothing until it lies in the Charms Window (H)');
  });

  test('in Korean, the line in D2R words and the key after it', () => {
    forgetKeys();
    expect(charmsKeyed(CHARM_LINE, false, toKorean)).toBe('부적 창에 보관 시 보너스 획득 (H)');
    expect(charmsKeyed(CHARM_IDLE, false, toKorean)).toBe('부적 창에 넣기 전에는 아무 효과도 없습니다 (H)');
  });

  test('on a touch screen, no key', () => {
    expect(charmsKeyed(CHARM_LINE, true)).toBe(CHARM_LINE);
    expect(charmsKeyed(CHARM_IDLE, true)).toBe(CHARM_IDLE);
  });
});
