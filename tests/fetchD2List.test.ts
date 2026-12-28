import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { listDrift, listQuery, TOP } from '../tools/fetch-d2-list.ts';

// HOR-1302: fetch-d2 read a bare d2/files.json that Cloudflare had kept for three days, so it missed the camp's town/.

describe('fetch-d2 list', () => {
  it('walks every top-level manifest the game loads', () => {
    const found = new Set<string>();
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const file = join(dir, entry.name);
        if (entry.isDirectory()) walk(file);
        else if (/\.tsx?$/.test(entry.name)) for (const m of readFileSync(file, 'utf8').matchAll(/d2Url\('([a-z0-9-]+\.json)'/g)) found.add(m[1]);
      }
    };
    walk(join(__dirname, '../src/game'));
    expect(found.has('town.json')).toBe(true);
    expect([...found].filter((name) => !TOP.includes(name))).toEqual([]);
  });

  it('asks for the list under a key that changes with the folders and only then', () => {
    const live = { '': 'aaaaaaaaaa', town: 'bbbbbbbbbb', 'sprites/monsters': 'cccccccccc' };
    const [name, key] = listQuery(live);
    expect(name).toBe('h');
    expect(key).toMatch(/^[0-9a-f]{8}$/);
    expect(listQuery({ town: 'bbbbbbbbbb', 'sprites/monsters': 'cccccccccc', '': 'aaaaaaaaaa' })).toEqual([name, key]);
    expect(listQuery({ ...live, town: 'dddddddddd' })[1]).not.toBe(key);
    expect(listQuery({ ...live, automap: 'eeeeeeeeee' })[1]).not.toBe(key);
    // No hashes to key it by: a fresh time, never a cached copy.
    expect(listQuery({}, 1234)).toEqual(['t', '1234']);
  });

  it('calls a list stale when its folders are not the page\'s', () => {
    const hashes = { '': 'a', town: 'b', items: 'c', recolors: 'd' };
    const current: [string, number][] = [['units.json', 1], ['town/camp-0.png', 2], ['items/hax.png', 3]];
    expect(listDrift(current, hashes)).toEqual({ missing: [], extra: [] });
    // The 17 Oct list, from before the camp: no town/.
    expect(listDrift(current.filter(([p]) => !p.startsWith('town/')), hashes)).toEqual({ missing: ['town'], extra: [] });
    expect(listDrift([...current, ['old/x.png', 1]], hashes)).toEqual({ missing: [], extra: ['old'] });
    // A site without hashes can't be checked.
    expect(listDrift([], {})).toEqual({ missing: [], extra: [] });
  });
});
