// Item files older than the game (HOR-975): inventory uniques shown by name, with their base's stat. Cloudflare gives
// .js files a four-hour max-age whatever the server says, so after a deploy a browser ran the last build's import
// worker and lanes, which stamped an extraction without HOR-866's uniques as current. The worker and lanes now load
// under the build's own query, and the game checks the item files against the catalog.
import { describe, expect, test, vi } from 'vitest';
import { diagnostics } from '../src/game/diagnostics.ts';
import { itemIcon, type ItemArt } from '../src/game/itemArt.ts';
import type { Item } from '../src/game/items.ts';
import { uniqueList } from '../src/game/items.ts';
import type { ItemStatData } from '../src/game/itemStats.ts';
import { importWorkerUrl } from '../src/game/ownFiles/importer.ts';
import { checkItemFiles, refreshDue, runewordsMissing, runewordsWithoutSockets, uniquesMissing } from '../src/game/ownFiles/staleItems.ts';
import { laneUrl } from '../tools/web/protocol.ts';

const icon = { url: 'x.png', width: 28, height: 28 };

/** Item files listing `uniques` only, and none of their bases. */
function files(uniques: string[]): { art: ItemArt; stats: ItemStatData } {
  const art = { icons: {}, uniqueIcons: Object.fromEntries(uniques.map((n) => [n, icon])), flippies: {}, uniqueFlippies: {}, pickups: {}, pickupIcons: {}, gems: [], objects: {} } as ItemArt;
  const stats = { uniques: Object.fromEntries(uniques.map((n) => [n, { level: 1, props: [] }])) } as unknown as ItemStatData;
  return { art, stats };
}

describe('an extraction older than the catalog', () => {
  const names = uniqueList().map((u) => u.name);
  // HOR-866's uniques came after the site's d2/items.json of 17 October, which listed 189 of them.
  const old = names.filter((n) => n !== 'Skull Splitter' && n !== 'Goreshovel');

  test('shows a unique it lacks by name, as the player saw', () => {
    const { art } = files(old);
    const axe = { id: 'a', base: 'Military Pick', type: 'axe', rarity: 'unique', name: 'Skull Splitter', level: 30, mods: [] } as unknown as Item;
    expect(itemIcon(art, axe)).toBeNull();
  });

  test('is found by the uniques it has neither art nor stats for', () => {
    const { art, stats } = files(old);
    expect(uniquesMissing(names, art, stats)).toEqual(['Skull Splitter', 'Goreshovel'].sort((a, b) => names.indexOf(a) - names.indexOf(b)));
    const whole = files(names);
    expect(uniquesMissing(names, whole.art, whole.stats)).toEqual([]);
  });

  test('a unique with stats but not art (an install that draws it otherwise) is not taken for an old extraction', () => {
    const { art, stats } = files(old);
    stats.uniques['Skull Splitter'] = { level: 1, props: [] };
    expect(uniquesMissing(names, art, stats)).toEqual(['Goreshovel']);
  });

  test('no item files at all is the placeholders’ game, not an old one', () => {
    expect(uniquesMissing(names, null, null)).toEqual([]);
  });

  // HOR-4274: a D2R extraction read every base's sockets as 0, and no runeword dropped.
  test('runewords with no base that takes a socket are found; tables before runewords or without them are not', () => {
    const tables = (sockets: [number, number, number]) => ({ runewords: { Spirit: {} }, bases: { Shako: { sockets }, Ring: {} } }) as unknown as ItemStatData;
    expect(runewordsWithoutSockets(tables([0, 0, 0]))).toBe(true);
    expect(runewordsWithoutSockets(tables([2, 2, 2]))).toBe(false);
    expect(runewordsWithoutSockets({ bases: { Shako: {} } } as unknown as ItemStatData)).toBe(false);
    expect(runewordsWithoutSockets(null)).toBe(false);
  });

  // HOR-4432: an install whose runes.txt read no runeword plays without them, and the report's log says why.
  test('tables extracted without runewords say why in the report, and are not sent round again', async () => {
    const note = vi.spyOn(diagnostics, 'note');
    const { art, stats } = files(uniqueList().map((u) => u.name));
    await checkItemFiles(art, { ...stats, runewordsOff: 'itemstats: no runeword read from runes.txt (runes.txt has 3 rows)' });
    expect(note).toHaveBeenCalledWith('warn', 'game files: no runewords, itemstats: no runeword read from runes.txt (runes.txt has 3 rows)');
    note.mockClear();
    await checkItemFiles(art, stats);
    expect(note).not.toHaveBeenCalled();
    note.mockRestore();
  });

  test('the own files are sent to be extracted again once a build, not round and round', () => {
    expect(refreshDue('20261019.2 ·508cfee2', localStorage)).toBe(true);
    expect(refreshDue('20261019.2 ·508cfee2', localStorage)).toBe(false);
    expect(refreshDue('20261019.3 ·61a3c0de', localStorage)).toBe(true);
    expect(refreshDue('x', null)).toBe(false);
  });
});

describe("an extraction older than D2R's runewords (HOR-7670)", () => {
  const row = { name: '', props: [{ stats: [{ stat: 'strength', func: 1 }], min: 1, max: 1 }] };
  const tables = (names: string[]) => ({ runewords: Object.fromEntries(names.map((n) => [n, { ...row, name: n }])) }) as unknown as ItemStatData;

  test('names the runewords its tables lack, which never drop from them', () => {
    expect(runewordsMissing(['Enigma', 'Mosaic', 'Hysteria'], tables(['Enigma']))).toEqual(['Mosaic', 'Hysteria']);
    expect(runewordsMissing(['Enigma', 'Mosaic'], tables(['Enigma', 'Mosaic']))).toEqual([]);
  });

  test("none from tables with no runewords at all: older than HOR-180's, or an install that read none", () => {
    expect(runewordsMissing(['Enigma'], tables([]))).toEqual([]);
    expect(runewordsMissing(['Enigma'], { runewordsOff: 'no row' } as unknown as ItemStatData)).toEqual([]);
    expect(runewordsMissing(['Enigma'], null)).toEqual([]);
  });
});

describe('the import worker and its lanes, always this build’s', () => {
  test('the worker loads under the build, so a deploy hands out a URL no cache has', () => {
    vi.stubGlobal('document', { baseURI: 'https://d2survivors.example/play/' });
    const a = importWorkerUrl('20261019.2 ·508cfee2');
    const b = importWorkerUrl('20261019.3 ·61a3c0de');
    expect(a.pathname).toBe('/import/worker.js');
    expect(a.href).not.toBe(b.href);
    expect(a.searchParams.get('b')).toBe('20261019.2 ·508cfee2');
  });

  test('a lane takes the worker’s query', () => {
    const lane = laneUrl('https://d2survivors.example/import/worker.js?b=20261019.2');
    expect(lane.href).toBe('https://d2survivors.example/import/lane.js?b=20261019.2');
    expect(laneUrl('https://d2survivors.example/next/import/worker.js').href).toBe('https://d2survivors.example/next/import/lane.js');
  });
});
