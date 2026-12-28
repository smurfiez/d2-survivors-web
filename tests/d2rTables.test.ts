// D2R's tables back in 1.14's shape (tools/casc/tables.ts, HOR-493), on small hand-made tables in D2R's layout: the
// real ones are compared with 1.14's by the parity run (docs/design/2026-10-18-d2r-tables.md), not here.
import { describe, expect, test, vi } from 'vitest';
import type { Archives } from '../tools/archives.ts';
import { firstDc6Frames } from '../tools/casc/archives.ts';
import { adaptTable, applyPins, parseTable, serializeTable, type Table } from '../tools/casc/tables.ts';
import { decodeDc6 } from '../src/d2/dc6.ts';

const tsv = (rows: string[][]) => new TextEncoder().encode(rows.map((r) => r.join('\t')).join('\r\n') + '\r\n');
/** The table as Context.readTable reads it. */
const read = (bytes: Uint8Array) => {
  const [header, ...lines] = new TextDecoder().decode(bytes).split(/\r?\n/);
  const columns = header.split('\t');
  return lines.filter(Boolean).map((line) => Object.fromEntries(line.split('\t').map((value, i) => [columns[i], value])));
};
const none: Archives = { read: () => null, has: () => false, close() {} };
// These small tables lack most rows pins.ts pins, which adaptTable says.
vi.spyOn(console, 'warn').mockImplementation(() => {});

describe('the table adapter', () => {
  test("cuts D2R's appended rows, renames its columns and respells its rows", () => {
    const rows = [['skill', '*Id', 'charclass', 'srvmissile', 'passivestate'], ['Blade Mastery', '127', 'bar', 'nihlathakcontrol', 'blademastery']];
    for (let i = 0; i < 400; i++) rows.push([`Skill ${i}`, String(i), i > 356 ? 'war' : 'sor', '', '']);
    const skills = read(adaptTable('skills', tsv(rows), none));
    expect(skills).toHaveLength(357);
    expect(skills[0]).toEqual({ skill: 'Sword Mastery', Id: '127', charclass: 'bar', srvmissile: 'nehlithakcontrol', passivestate: 'swordmastery' });
    expect(skills.some((s) => s.charclass === 'war')).toBe(false);
  });

  test("turns uniqueitems' disabled back into enabled, and keeps 1.14's three left out", () => {
    const rows = [['index', '*ID', 'disabled', 'code'], ['Expansion', '', '', ''], ['The Gnasher', '0', '', 'hax'], ['Azurewrath', '1', '', 'crs'], ['Ladder', '2', '1', 'rin']];
    expect(read(adaptTable('uniqueitems', tsv(rows), none)).map((r) => [r.index, r.enabled])).toEqual([
      ['Expansion', ''],
      ['The Gnasher', '1'],
      ['Azurewrath', '0'],
      ['Ladder', '0'],
    ]);
  });

  test("gives soundenviron 1.14's sounds.txt indices for D2R's sound names", () => {
    const sounds: Archives = {
      ...none,
      read: (path) => (path.endsWith('sounds.txt') ? tsv([['Sound', 'Index'], ['music_town_1', '4673'], ['scene_cave', '54']]) : null),
    };
    const rows = [['Handle', 'Index', 'Song', 'Day Ambience', 'Day Event', 'Event Delay'], ['ESOUNDENVIRON_NONE', '0', '', '', '', '0'], ['ESOUNDENVIRON_CAVE', '4', 'music_town_1', 'scene_cave', 'event_hd_only', '100']];
    expect(read(adaptTable('soundenviron', tsv(rows), sounds))).toEqual([
      { Handle: 'ESOUNDENVIRON_NONE', Index: '0', Song: '0', 'Day Ambience': '0', 'Day Event': '0', 'Event Delay': '0' },
      // Event Delay is 1.14's 200 (pins.ts), the HD-only event none.
      { Handle: 'ESOUNDENVIRON_CAVE', Index: '4', Song: '4673', 'Day Ambience': '54', 'Day Event': '0', 'Event Delay': '200' },
    ]);
  });

  test("reads a missile's formula range as 1.14's number and spells Emax as 1.14 does", () => {
    const rows = [['Missile', '*ID', 'Range', 'EMax'], ['blaze', '67', '90 +  (lvl *  25)', '4'], ['necromage1', '208', '10', '12']];
    expect(read(adaptTable('missiles', tsv(rows), none))).toEqual([
      { Missile: 'blaze', Id: '67', Range: '90', Emax: '4' },
      { Missile: 'necromage1', Id: '208', Range: '10', Emax: '6', ELen: '500', EMin: '6', MaxELev1: '1', MinELev1: '1' },
    ]);
  });

  test("gives sounds 1.14's WAV names, spaces and all", () => {
    const rows = [['Sound', '*Index', 'FileName', 'Volume Min', 'Volume Max', 'Group Size'], ['cursor_amazon_select', '9', 'cursor\\intro\\amazon_select.flac', '200', '255', '1'], ['ama_help', '10', 'common\\amazon\\ama_help.flac', '100', '120', '0']];
    expect(read(adaptTable('sounds', tsv(rows), none))).toEqual([
      { Sound: 'cursor_amazon_select', Index: '9', FileName: 'cursor\\intro\\amazon select.wav', 'Volume Min': '200', Volume: '255', 'Group Size': '1' },
      { Sound: 'ama_help', Index: '10', FileName: 'common\\amazon\\ama_help.wav', 'Volume Min': '100', Volume: '120', 'Group Size': '0' },
    ]);
  });

  test('a pin names its row and column, and says which rows it could not find', () => {
    const table: Table = { columns: ['Id', 'Exp(H)'], rows: [['minion9', '80']] };
    expect(applyPins(table, { key: 'Id', rows: { minion9: { 'Exp(H)': '75', Act: '1' } } })).toEqual([]);
    expect(table).toEqual({ columns: ['Id', 'Exp(H)', 'Act'], rows: [['minion9', '75', '1']] });
    expect(applyPins(table, { key: 'Id', rows: { minion99: { 'Exp(H)': '75' } } })).toEqual(['minion99']);
    expect(parseTable(serializeTable(table))).toEqual(table);
  });

  test('leaves a table it has no rule for as it is', () => {
    const bytes = tsv([['Code'], ['whit']]);
    expect(adaptTable('colors', bytes, none)).toBe(bytes);
  });
});

test('cuts a DC6 to its first frames', () => {
  /** A one-direction DC6 of `count` 1×1 frames, each one pixel of its index. */
  const dc6 = (count: number) => {
    const frame = (i: number) => {
      const f = new Uint8Array(32 + 2 + 3);
      const v = new DataView(f.buffer);
      v.setUint32(4, 1, true);
      v.setUint32(8, 1, true);
      v.setUint32(28, 2, true);
      f.set([1, i + 1], 32);
      return f;
    };
    const frames = Array.from({ length: count }, (_, i) => frame(i));
    const out = new Uint8Array(24 + count * 4 + frames.length * 37);
    const v = new DataView(out.buffer);
    v.setInt32(0, 6, true);
    v.setUint32(16, 1, true);
    v.setUint32(20, count, true);
    frames.forEach((f, i) => {
      v.setUint32(24 + i * 4, 24 + count * 4 + i * 37, true);
      out.set(f, 24 + count * 4 + i * 37);
    });
    return out;
  };
  const cut = decodeDc6(firstDc6Frames(dc6(25), 23));
  expect(cut.framesPerDirection).toBe(23);
  expect(cut.frames[0].map((f) => f.pixels[0])).toEqual(Array.from({ length: 23 }, (_, i) => i + 1));
  expect(decodeDc6(firstDc6Frames(dc6(23), 23)).framesPerDirection).toBe(23);
});
