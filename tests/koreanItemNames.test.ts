// HOR-882: ko.json is keyed by the English alone, so a name with two meanings had one Korean. An item's name reads by
// its D2R item name first (ko.json's "item:" entries, lang/index.ts trItem): Maul the base, not the Druid's skill.
import { expect, test } from 'vitest';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';

const t = new Translator([ko as Record<string, string>]);

test.each([
  ['Maul', '마울', '후려치기'],
  ['Scythe', '싸이드', '낫'],
  ['Grim Scythe', '그림 싸이드', '냉혹 낫'],
  ['Bone Visage', '본 비지즈', '뼈 얼굴'],
  ['Skull Splitter', '두개골 절단기', '해골 쪼개는자'],
  ['Wraith Flight', '망령의 비행', '망령 비행'],
  ['Lacerator', '난도질 도끼', '열상자'],
  ['Widowmaker', '과부제조기', '과부 제조자'],
])('%s: the item %s, the other meaning %s', (english, item, other) => {
  expect(t.translateAs('item', english)).toBe(item);
  expect(t.translate(english)).toBe(other);
});

test('a name with no item entry of its own reads as the plain table has it', () => {
  expect(t.translateAs('item', 'Harlequin Crest')).toBe(t.translate('Harlequin Crest'));
  expect(t.translateAs('item', 'Harlequin Crest')).not.toBe('Harlequin Crest');
});
