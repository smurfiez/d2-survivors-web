// HOR-4274: no runeword dropped from a D2R extraction. D2R's itemtypes.txt names 1.14's MaxSock1, MaxSock25 and
// MaxSock40 MaxSockets1-3, the extractor read 1.14's names alone, and every base took 0 sockets: the game's runeword pool
// was empty, and the Uniques tab pictured every runeword on its fallback base. The rows here are made up in the tables'
// shapes; no Blizzard file is involved.
import { expect, test } from 'vitest';
import { runesTableSample, runewordRow, runewordTablesProblem, typeMaxSockets } from '../tools/item-stats.ts';

test("a type's most sockets read from 1.14's columns and from D2R's", () => {
  expect(typeMaxSockets({ Code: 'helm', MaxSock1: '2', MaxSock25: '2', MaxSock40: '3' })).toEqual([2, 2, 3]);
  expect(
    typeMaxSockets({ Code: 'helm', MaxSockets1: '2', MaxSocketsLevelThreshold1: '25', MaxSockets2: '2', MaxSocketsLevelThreshold2: '40', MaxSockets3: '3' }),
  ).toEqual([2, 2, 3]);
  expect(typeMaxSockets({ Code: 'ring', MaxSockets1: '', MaxSockets2: '', MaxSockets3: '' })).toEqual([0, 0, 0]);
});

test('an extraction whose runewords could not drop names why', () => {
  const spirit = { Spirit: { name: 'Spirit', props: [] } };
  expect(runewordTablesProblem(spirit, { Shako: { sockets: [2, 2, 2] }, Ring: {} })).toBeNull();
  expect(runewordTablesProblem(spirit, { Shako: { sockets: [0, 0, 0] }, 'Dusk Shroud': { sockets: [0, 0, 0] } })).toMatch(/no base takes a socket/);
  expect(runewordTablesProblem({}, { Shako: { sockets: [2, 2, 2] } })).toMatch(/no runeword read/);
});

// HOR-4432: a Spanish classic copy's runes.txt had no row by the Names 1.14's give (Runeword1…), and its extraction
// stopped at Items. A row is found by its runes, which no two of 1.14's share, else by its Name; with none read, the
// tables are written without runewords and say why, with what runes.txt held.
test("a runeword's row is found by its runes, whatever its Name, else by its Name", () => {
  const rows: Record<string, string>[] = [
    { Name: 'Palabra1', Rune1: 'r08', Rune2: 'r09', Rune3: 'r07' },
    { Name: 'Runeword6', Rune1: 'r10', Rune2: 'r16', Rune3: 'r04' },
    { Name: 'Runeword157', Rune1: '', Rune2: '' },
  ];
  expect(runewordRow(rows, 'Runeword1', ['r08', 'r09', 'r07'])).toBe(rows[0]);
  expect(runewordRow(rows, 'Runeword6', ['r10', 'r16', 'r04'])).toBe(rows[1]);
  expect(runewordRow(rows, 'Runeword157', [])).toBe(rows[2]);
  expect(runewordRow(rows, 'Runeword2', ['r08', 'r09'])).toBeUndefined();
  expect(runesTableSample(rows)).toBe('runes.txt has 3 rows; columns Name, Rune1, Rune2, Rune3…; first Palabra1 [r08 r09 r07], Runeword6 [r10 r16 r04], Runeword157 []');
});
