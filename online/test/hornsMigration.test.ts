// HOR-9177's release blocker (7 Dec): online saves are read as they come, so a Krampus's Horns made on live before its
// Blizzard and Holy Freeze kept the old row online. SAVE_VERSION 24 brings each online save through the server's upgrade,
// which reads its items as a device's save is read (items.ts upgradeOwnUnique): on the account's next load the Horns on
// the hero and on her Frost Grump carry the new row, their tempers on the lines they raised, legit, once.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { itemStats } from './bindings.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Item = Record<string, any>;

const game = {
  items: '../../src/game/items.ts',
  itemStats: '../../src/game/itemStats.ts',
  ownUniques: '../../src/game/ownUniques.ts',
  saveCheck: '../../src/game/saveCheck.ts',
  meta: '../../src/game/meta.ts',
};
const { KRAMPUS_HORNS, makeKrampusHorns } = (await import(game.items)) as { KRAMPUS_HORNS: string; makeKrampusHorns(): Item };
const { useItemStats, withUniqueRow } = (await import(game.itemStats)) as {
  useItemStats(tables: unknown): void;
  withUniqueRow<T>(name: string, row: unknown, run: () => T): T | undefined;
};
const { OWN_PAST } = (await import(game.ownUniques)) as { OWN_PAST: Record<string, unknown[]> };
const { itemFault } = (await import(game.saveCheck)) as { itemFault(item: Item): unknown };
const { SAVE_VERSION } = (await import(game.meta)) as { SAVE_VERSION: number };

const CLS = 'sorceress';
const TABLES = existsSync(join(import.meta.dirname, '../../public/d2/itemstats.json'));
const statOf = (item: Item, id: string) => item.stats.find((s: Item) => s.stat === id);

describe.skipIf(!TABLES)("an online save's Krampus's Horns made on live, as the server brings the save to version 24", () => {
  const seeds = globalThis as { d2sItemSeeds?: boolean };
  beforeAll(() => {
    useItemStats(itemStats());
    seeds.d2sItemSeeds = true;
  });
  afterAll(() => {
    seeds.d2sItemSeeds = false;
    useItemStats(null);
  });

  it('carries the new row on the hero and on the Frost Grump, tempers kept, legit; brought up once', async () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(24);
    // Live's Horns (20261205.3's row, OWN_PAST's first), tempered on its All Skills and its proc.
    const live = withUniqueRow(KRAMPUS_HORNS, OWN_PAST[KRAMPUS_HORNS][0], () => makeKrampusHorns())!;
    expect(statOf(live, 'item_skillonkill')).toMatchObject({ param: 59 });
    live.forge = { t: { s0: 2, s6: 2 } };
    const server = testServer();
    const { body } = await signIn(server, 'horns@example.com', { session: 'bearer' });
    const auth = { authorization: `Bearer ${body.session.token!}` };
    const load = async () => (await (await server.call('GET', '/v1/save/softcore', { headers: auth })).json()) as { version: number; save: Save };
    const save = (await load()).save;
    // As live's server holds it: version 23, the old row on her and on her Frost Grump.
    save.version = 23;
    save.equippedByClass = { ...save.equippedByClass, [CLS]: { ...(save.equippedByClass?.[CLS] ?? {}), head: structuredClone(live) } };
    save.mercs = { [CLS]: { active: 'frostGrump', hired: { frostGrump: { name: 0, picks: [], worn: { head: { ...structuredClone(live), id: `${live.id as string}m` } } } } } };
    server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(save));
    const first = await load();
    expect(first.save.version).toBe(SAVE_VERSION);
    const worn = [first.save.equippedByClass[CLS].head, first.save.mercs[CLS].hired.frostGrump.worn.head];
    for (const horns of worn) {
      expect(statOf(horns, 'item_skillonkill')).toBeUndefined();
      expect(statOf(horns, 'item_nonclassskill')).toMatchObject({ value: 3, param: 59 });
      expect(statOf(horns, 'item_aura')).toMatchObject({ value: 12 });
      expect(horns.forge).toEqual({ t: { s0: 2, s6: 2 } });
      expect(itemFault(horns)).toBeNull();
    }
    // Loaded again: as it was, no second migration.
    const again = await load();
    expect(again.version).toBe(first.version);
    expect(again.save).toEqual(first.save);
  });
});
