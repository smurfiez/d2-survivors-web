// HOR-404: the game's text in Korean, found by its English in its table, as templates of its numbers and the code's
// template strings, and by D2's ways of joining words.
import { describe, expect, test } from 'vitest';
import ko from '../src/game/lang/ko.json';
import { langKey, templateOf, Translator } from '../src/game/lang/translate.ts';
// skills.ts first, as the game loads it: the class modules wait on it.
import '../src/game/skills.ts';
import { ROSTER } from '../src/game/classes/index.ts';
import { POWER_UPS } from '../src/game/meta.ts';

// A few strings of a table.
const TABLE = {
  'FROZEN ORB': '프로즌 오브',
  'TO MANA': '마나',
  'FIRE RESIST': '파이어 저항력',
  'ADDS #-# FIRE DAMAGE': '{0} - {1} 파이어 데미지 추가',
  'DURATION:': '지속시간:',
  MUTE: '음소거',
  ON: '켜기',
};

describe('translate', () => {
  const t = new Translator([TABLE, { '# blades thrown at the monsters around you, # damage each': '주변 몬스터에게 칼날 {0}개, 각각 {1} 데미지' }]);

  test('finds a string whatever its case and spacing, and keeps its outer spacing', () => {
    expect(t.translate('Frozen Orb')).toBe('프로즌 오브');
    expect(t.translate('FROZEN  ORB')).toBe('프로즌 오브');
    expect(t.translate(' Frozen Orb ')).toBe(' 프로즌 오브 ');
  });

  test('puts the numbers back into a template, in its order', () => {
    expect(t.translate('6 blades thrown at the monsters around you, 36 damage each')).toBe('주변 몬스터에게 칼날 6개, 각각 36 데미지');
    expect(t.translate('Adds 3-7 Fire Damage')).toBe('3 - 7 파이어 데미지 추가');
    // A short number and a number with commas are one number each (numberText.ts, HOR-9160), never "#B" or "#,#".
    expect(t.translate('12.64B blades thrown at the monsters around you, 1,670,606 damage each')).toBe('주변 몬스터에게 칼날 12.64B개, 각각 1,670,606 데미지');
    expect(templateOf('Damage: 4.16T, 12,74k gold, 3 Necromancers')).toEqual({ template: 'Damage: #, # gold, # Necromancers', numbers: ['4.16T', '12,74k', '3'] });
    // Its number can lead words of the code's ("1 blade", a plural it made), but never stand in for words alone.
    const counted = new Translator([{ '# at the nearest monsters, # damage': '가장 가까운 몬스터에게 {0}, {1} 데미지', '# bolts': '볼트 {0}개' }]);
    expect(counted.translate('3 bolts at the nearest monsters, 25 damage')).toBe('가장 가까운 몬스터에게 볼트 3개, 25 데미지');
    expect(counted.translate('Bolts at the nearest monsters, 25 damage')).toBe('Bolts at the nearest monsters, 25 damage');
  });

  test("words D2's way: an item stat's value, a label and its value", () => {
    expect(t.translate('+15 to Mana')).toBe('+15 마나');
    expect(t.translate('Fire Resist +30%')).toBe('파이어 저항력 +30%');
    expect(t.translate('MUTE: ON')).toBe('음소거: 켜기');
    expect(t.translate('Duration: 4')).toBe('지속시간: 4');
    // Words aren't put together on their own: "Mute On" isn't "Mute" and "On".
    expect(t.translate('Mute On')).toBe('Mute On');
  });

  test('leaves what it has no words for, numbers and the already translated alone', () => {
    expect(t.translate('Nothing like this')).toBe('Nothing like this');
    expect(t.translate('1,234')).toBe('1,234');
    expect(t.translate('프로즌 오브')).toBe('프로즌 오브');
    expect(t.missing.has('Nothing like this')).toBe(true);
  });

  test("fills a code template's slots with their own translations", () => {
    const wild = new Translator([TABLE, { '* approaches': '{0} 접근', 'Hold * to rest it': '{0}을(를) 길게 눌러 쉬게 함', '* · *': '아무거나' }]);
    expect(wild.translate('Frozen Orb approaches')).toBe('프로즌 오브 접근');
    expect(wild.translate('Corpsefire approaches')).toBe('Corpsefire 접근');
    expect(wild.translate('Hold Frozen Orb to rest it')).toBe('프로즌 오브을(를) 길게 눌러 쉬게 함');
    // The more specific template wins.
    const specific = new Translator([{ 'Level *': '레벨 {0}', 'Level * to *': '레벨 {0}에서 {1}' }]);
    expect(specific.translate('Level 1 to 2')).toBe('레벨 1에서 2');
    expect(specific.translate('Level 3')).toBe('레벨 3');
    // A slot never takes a list's parts: the list is read part by part instead.
    const act = new Translator([{ 'Act *': '{0}막', 'Level *': '레벨 {0}', 'Blood Moor': '핏빛 황무지' }]);
    expect(act.translate('Act 1 · Blood Moor · Level 3')).toBe('1막 · 핏빛 황무지 · 레벨 3');
    // Two slots side by side read as one, and a slot can be empty.
    const pair = new Translator([TABLE, { 'Saved in **': '{0}{1}에 저장됨', 'Frozen Orb, *damage': '{0}데미지' }]);
    expect(pair.translate('Saved in Frozen Orb')).toBe('프로즌 오브에 저장됨');
    expect(pair.translate('Frozen Orb, damage')).toBe('데미지');
    // A template with too few words of its own would match anything, so it's left out.
    expect(wild.translate('Frozen Orb · Mute')).toBe('프로즌 오브 · 음소거');
  });

  test("a later table's string wins", () => {
    expect(new Translator([TABLE, { 'Frozen Orb': '얼음 보주' }]).translate('Frozen Orb')).toBe('얼음 보주');
  });

  test('a template is the text with its numbers as #, not the numbers glued to words', () => {
    expect(templateOf('Level 12 / 20, D2 x2, 1.5s')).toEqual({ template: 'Level # / #, D2 x2, #s', numbers: ['12', '20', '1.5'] });
    expect(langKey('  Frozen\n Orb ')).toBe('FROZEN ORB');
  });
});

describe('a magic item name (HOR-1069)', () => {
  const t = new Translator([
    { Sturdy: '튼튼한', 'affix:Sturdy': '공고한', 'affix:of Guarding': '방어의', 'Kite Shield': '카이트 쉴드', Ring: '반지', 'affix:of the Fox': '여우의' },
  ]);

  test("in D2R's order: the suffix's possessive, the prefix, the base; affixes by their \"affix:\" Korean", () => {
    expect(t.translateMagic('Sturdy Kite Shield of Guarding', 'Kite Shield')).toBe('방어의 공고한 카이트 쉴드');
    expect(t.translateMagic('Sturdy Kite Shield', 'Kite Shield')).toBe('공고한 카이트 쉴드');
    expect(t.translateMagic('Ring of the Fox', 'Ring')).toBe('여우의 반지');
  });

  test('a name not built on the base is translated whole', () => {
    expect(t.translateMagic('Sturdy', 'Kite Shield')).toBe('튼튼한');
  });
});

describe('our Korean table', () => {
  const entries = Object.entries(ko as Record<string, string>);

  test('every template has a place for each of its numbers, and nothing else', () => {
    for (const [english, korean] of entries) {
      const count = (english.match(/[#*]/g) ?? []).length;
      const places = [...korean.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1])).sort((a, b) => a - b);
      expect(places, english).toEqual(Array.from({ length: count }, (_, i) => i));
    }
  });

  test("uses Diablo II: Resurrected's words, not the 2000 client's transliterations", () => {
    const original = ['소서리스', '바바리안', '네크로맨서', '팔라딘', '어쌔신', '데미지', '라이프', '프로즌 오브', '커프스', '오오라', '액트', '포탈'];
    for (const [english, korean] of entries) for (const word of original) expect(korean.includes(word), `${english}: ${korean}`).toBe(false);
  });
});

describe('the game\'s text through our Korean table (HOR-3974)', () => {
  const t = new Translator([ko as Record<string, string>]);
  /** Whether any English word is left, D2's own short marks aside. */
  const english = (text: string) => /[A-Za-z]{3,}/.test(text);

  test("Charsi's four attribute boxes, each line of them, Dexterity's three too", () => {
    for (const id of ['strength', 'dexterity', 'vitality', 'energy'] as const) {
      const box = t.translate(POWER_UPS[id].describe);
      expect(english(box), box).toBe(false);
      expect(box.split('\n')).toHaveLength(POWER_UPS[id].describe.split('\n').length);
    }
    expect(t.translate(POWER_UPS.dexterity.describe)).toBe('단계당 시작 민첩 +5\n치명타 확률 +1%\n활이나 손톱 피해 +3%');
  });

  test("Buy Back's lines take a class's name, never a number", () => {
    for (const { name } of ROSTER) {
      for (const line of [`Sold by the ${name}`, `Back to the ${name}`, `No room for that with the ${name} or in the stash`]) {
        expect(english(t.translate(line)), line).toBe(false);
      }
    }
    expect(t.translate('Sold by the Sorceress')).toBe('판매한 영웅: 원소술사');
  });

  test("one name each: the wiki's 비밀의 젖소방 for the Secret Cow Level, 단계 for Charsi's ranks", () => {
    const values = Object.values(ko as Record<string, string>);
    for (const old of ['비밀 젖소 레벨', '음메음메 농장', '찰시의 등급', '찰시의 활력 등급', '찰시의 능력치 등급', '찰시의 다른 등급']) {
      expect(values.filter((v) => v.includes(old)), old).toEqual([]);
    }
    expect(t.translate('Slay the Cow King in the Moo Moo Farm.')).toBe('비밀의 젖소방에서 카우킹을 처치하십시오.');
  });
});
