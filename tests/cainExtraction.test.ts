// What the extraction takes from D2's files for Cain's rescue and quests (HOR-1632), nothing in the game using it yet:
// Cain's look, his and Akara's lines, the quest objects, the quest items, the Quest Log panel, the quest sounds and the
// heroes' lines, and Tristram. Each key here was checked against a real 1.14 install as it was added; a change to one
// changes what players extract (tests/partsPins.test.ts).
import { expect, test } from 'vitest';
import { QUEST_NAMED, QUEST_VOICE_LINES } from '../tools/extract-audio.ts';
import { QUEST_ITEMS } from '../tools/extract-items.ts';
import { QUEST_OBJECTS, TRISTRAM_ROOM } from '../tools/extract-scenery.ts';
import { QUEST_LOG, VOICES } from '../tools/extract-town.ts';
import { CAIN } from '../tools/extract-units.ts';

test('Cain is monstats.txt’s cain2, in his idle and his walk', () => {
  expect(CAIN).toEqual({ id: 'cain2', palette: 'act1', modes: ['NU', 'WL'] });
});

test('Cain’s and Akara’s Search for Cain lines are the camp’s voices, the people’s before them as they were', () => {
  expect(VOICES).toEqual({
    'gheed.greeting': 'gheed_greeting_1',
    'gheed.farewell': 'gheed_greeting_time_2',
    'kashya.greeting': 'kashya_greeting_1',
    'akara.greeting': 'akara_greeting_1',
    'warriv.greeting': 'warriv_greeting_inactive_1',
    'cain.greeting': 'cain_greeting_1',
    'cain.listen': 'cain_greeting_inactive_2',
    'cain.rescued': 'cain_act1_q4_rescued_hero',
    'cain.success': 'cain_act1_q4_success',
    'akara.q4Init': 'akara_act1_q4_init',
    'akara.q4Instructions': 'akara_act1_q4_instructions',
    'akara.q4Success': 'akara_act1_q4_success',
  });
});

test('the quest objects are objects.txt’s Cairn Stones, Gibbet, Tree of Inifuss and cain portal', () => {
  expect(QUEST_OBJECTS).toEqual({
    cairnStone1: 17,
    cairnStone2: 18,
    cairnStone3: 19,
    cairnStone4: 20,
    cairnStone5: 21,
    cairnStone6: 22,
    gibbet: 26,
    inifuss: 30,
    cainPortal: 189,
  });
});

test('the quest items are misc.txt’s and the Malus weapons.txt’s', () => {
  expect(QUEST_ITEMS).toEqual({
    scrollOfInifuss: 'bks',
    keyToTheCairnStones: 'bkd',
    bookOfSkill: 'ass',
    lamEsensTome: 'bbb',
    potionOfLife: 'xyz',
    scrollOfResistance: 'tr2',
    tokenOfAbsolution: 'toa',
    horadricScroll: 'tr1',
    horadricMalus: 'hdm',
    // HOR-6135: Uber Tristram's trophy, no quest's.
    standardOfHeroes: 'std',
    // HOR-6157: the Pandemonium Event's keys and organs.
    keyOfTerror: 'pk1',
    keyOfHate: 'pk2',
    keyOfDestruction: 'pk3',
    mephistosBrain: 'mbr',
    diablosHorn: 'dhn',
    baalsEye: 'bey',
  });
});

test('the Quest Log panel is ui\\MENU’s quest art, with every quest’s icon: six an act, three in Act IV', () => {
  expect(QUEST_LOG.background).toBe('questbackground');
  expect(QUEST_LOG.tabs).toBe('expquesttabs');
  expect(QUEST_LOG.sockets).toBe('questsockets');
  expect(QUEST_LOG.icons).toHaveLength(27);
  expect(QUEST_LOG.icons.slice(0, 6)).toEqual(['a1q1', 'a1q2', 'a1q3', 'a1q4', 'a1q5', 'a1q6']);
  expect(QUEST_LOG.icons.filter((name) => name.startsWith('a4'))).toEqual(['a4q1', 'a4q2', 'a4q3']);
  expect(QUEST_LOG.icons.at(-1)).toBe('a5q6');
});

test('the quest sounds are sounds.txt’s, and each class has its four Search for Cain lines', () => {
  expect(QUEST_NAMED).toEqual({
    'quest.done': 'cursor_questdone',
    'cairn.stone1': 'cairn_stone_1',
    'cairn.stone2': 'cairn_stone_2',
    'cairn.stone3': 'cairn_stone_3',
    'cairn.stone4': 'cairn_stone_4',
    'cairn.stone5': 'cairn_stone_5',
    'cairn.success': 'cairn_success',
    'gibbet.drop': 'object_gibbet_drop',
    'gibbet.impact': 'object_gibbet_impact',
  });
  expect(Object.fromEntries(Object.entries(QUEST_VOICE_LINES).map(([moment, lines]) => [moment, lines('druid')]))).toEqual({
    act1FindTree: ['druid_act1_find_tree'],
    act1FindCairn: ['druid_act1_find_cairn'],
    act1FindTristram: ['druid_act1_find_tristram'],
    act1RescueCain: ['druid_act1_rescue_cain'],
  });
});

test('Tristram’s scenery set is D2’s Tristram map', () => {
  expect(TRISTRAM_ROOM).toBe('Act1/Tristram/Tri_Town4.ds1');
});
