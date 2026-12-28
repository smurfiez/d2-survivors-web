// HOR-9424 (the owner, 14 Dec, Discord #suggestion): Tools of the Trade lays Knockback on crafted gloves, as D2 1.14d's
// crafted gloves can carry it. In D2 it is the Hit Power Gloves recipe's fixed line (cubemain.txt: magic chain gloves +
// jewel + Ort + perfect sapphire, `knock` 1); its magic suffix is melee weapons' alone and no unique gloves have it, so
// a Barbarian wanting it had one pair of set gloves. Here it is a recipe line (craft.ts RECIPE_LINES) on every gloves
// base, a yes/no line, so Unique only. A craft open before it keeps its deal: the lines' edition it opened with is on its
// record (CraftRecord.edition), as every card is drawn from the base's lines by their place.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import { drawFrom } from './random.ts';
import { CRAFT_EDITION, CRAFT_UNLOCK, craftBases, craftedItem, craftFault, craftLines, craftMatches, deal, lineStats, lowestTier, newCraft, openLines, replayCraft, resetCraftLines, type CraftStep } from '../src/game/craft.ts';
import { craftOf, craftRecord, type CraftRecord } from '../src/game/craftSave.ts';
import { itemCapLines, itemTemperLines } from '../src/game/forge.ts';
import { applyGear, baseOf, describeItem, gearTotals } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { newPlayer } from '../src/game/player.ts';
import { commit, type ActionBody } from '../src/game/saveActions.ts';
import { strike, strikeStats } from '../src/game/strikes.ts';
import type { HeroView } from '../src/game/heroView.ts';
import type { Enemy, World } from '../src/game/types.ts';
import { packItem } from '../src/leaderboard/pack.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;

const KNOCK = 'c:item_knockback|';
const GLOVES = 'Heavy Bracers';
const glovesOf = (cls: 'barbarian' | 'sorceress') => craftBases(cls).filter((b) => baseOf(b)?.type === 'gloves');
const make = (lines: [string, number][], cls: 'barbarian' | 'sorceress' = 'barbarian') => craftedItem(GLOVES, cls, { lines, seed: 5 }, 'craftknockbackaa', 905);

describe.skipIf(!tables)('Tools of the Trade lays Knockback on crafted gloves (HOR-9424)', () => {
  beforeAll(() => {
    useItemStats(tables);
    resetCraftLines();
  });
  afterAll(() => {
    useItemStats(null);
    resetCraftLines();
  });
  afterEach(() => vi.restoreAllMocks());

  test('every gloves base deals it to a Barbarian, as a D2 recipe line, Unique only; no other type, and never to a Sorceress', () => {
    const bases = glovesOf('barbarian');
    expect(bases.length).toBeGreaterThanOrEqual(5);
    for (const base of bases) {
      const line = craftLines(base, 'barbarian').find((l) => l.key === KNOCK);
      expect(line, base).toMatchObject({ kind: 'recipe', stats: [{ stat: 'item_knockback', min: 1, max: 1 }] });
      expect(lowestTier(line!, base)).toBe(3);
      expect([0, 1, 2].map((t) => lineStats(line!, t as 0 | 1 | 2))).toEqual([null, null, null]);
      expect(lineStats(line!, 3)).toEqual([{ stat: 'item_knockback', value: 1 }]);
      // One line of it: no affix or unique line of gloves gives Knockback beside it.
      expect(craftLines(base, 'barbarian').filter((l) => l.stats.some((s) => s.stat === 'item_knockback'))).toHaveLength(1);
    }
    // Not on a helm, a body armour or a weapon (D2's recipe is gloves'); a Sorceress lands no physical hit (idleFor).
    for (const base of craftBases('barbarian').filter((b) => baseOf(b)?.type !== 'gloves')) expect(craftLines(base, 'barbarian').some((l) => l.key === KNOCK), base).toBe(false);
    for (const base of glovesOf('sorceress')) expect(craftLines(base, 'sorceress').some((l) => l.key === KNOCK), base).toBe(false);
    // The lines before it (edition 0) haven't it, every other line as it was.
    const now = craftLines(GLOVES, 'barbarian');
    expect(craftLines(GLOVES, 'barbarian', false, 0).map((l) => l.key)).toEqual(now.filter((l) => l.key !== KNOCK).map((l) => l.key));
  });

  test('the item: Knockback in its box, legit by its recipe, packed or not; only at Unique', () => {
    const item = make([[KNOCK, 3]])!;
    expect(item.stats).toEqual([{ stat: 'item_knockback', value: 1 }]);
    expect(describeItem(item, 'barbarian', 90).lines.map((l) => l.text)).toContain('Knockback');
    expect(craftMatches(item, 'barbarian')).toBe(true);
    expect(craftFault(packItem(item)!)).toBeNull();
    expect(make([[KNOCK, 2]])).toBeNull();
    // A Sorceress's recipe can't hold it, and an item claiming it for her alone isn't hers: craftFault reads every class.
    expect(make([[KNOCK, 3]], 'sorceress')).toBeNull();
  });

  test('worn, it knocks back: the hero carries Knockback, and her blow pushes the monster', () => {
    const p = newPlayer('barbarian', {} as HeroView);
    applyGear(p, gearTotals({ gloves: make([[KNOCK, 3]])! }), 1);
    expect(strikeStats(p).knockback).toBe(1);
    const world = { player: p, element: 'physical', source: 'test', difficulty: 'normal', time: 0, timers: [], flashes: [], layer: { addChild: () => {} } } as unknown as World;
    const e = {
      ...{ dead: false, rank: 'normal', life: 1e6, maxLife: 1e6, resist: 1, mods: [], hitFlash: 0, chilledFor: 0, mode: 'walk', x: 40, y: 0, radius: 10 },
      type: { immune: [], size: 1, knockback: 1, art: 'zombie', undead: false, demon: false, drain: 100 },
    } as unknown as Enemy;
    p.x = 0;
    p.y = 0;
    drawFrom(Math.random).mockReturnValue(0);
    strike(world, e, 0);
    expect(e.x).toBeGreaterThan(40);
    // Without the gloves, the same blow leaves it where it stood.
    const bare = newPlayer('barbarian', {} as HeroView);
    const still = { ...e, x: 40, type: e.type } as Enemy;
    strike({ ...world, player: bare } as unknown as World, still, 0);
    expect(still.x).toBe(40);
  });

  test("the Forge: no temper raises it, and it counts as a line toward the cap, as Cannot Be Frozen does (HOR-9024)", () => {
    const affixes = craftLines(GLOVES, 'barbarian').filter((l) => l.kind === 'affix').slice(0, 4).map((l): [string, number] => [l.key, 3]);
    const plain = make(affixes)!;
    const knock = make([...affixes, [KNOCK, 3]])!;
    expect(itemTemperLines(knock)).toEqual(itemTemperLines(plain));
    expect(itemCapLines(knock)).toBe(itemCapLines(plain) + 1);
  });

  test("a craft keeps the lines' edition it opened with: one opened before deals as before, a new one from now's", () => {
    const save = loadSave('barbarian') as Save;
    save.terror = { barbarian: { open: CRAFT_UNLOCK + 1, best: CRAFT_UNLOCK, cleared: CRAFT_UNLOCK, offers: [], waves: true } } as Save['terror'];
    let seed = 9424;
    const act = (body: ActionBody) => commit(save, { ...body, seed: seed++ });
    expect(act({ kind: 'craftOpen', cls: 'barbarian' }).ok).toBe(true);
    expect(craftRecord(save, 'barbarian')!.edition).toBe(CRAFT_EDITION);
    expect(craftOf('barbarian', craftRecord(save, 'barbarian')!)!.edition).toBe(CRAFT_EDITION);

    // A gloves craft's next deal differs between the editions for some seeds: the line's place moves every draw.
    let differs = 0;
    for (let s = 0; s < 400; s++) {
      const first = newCraft('barbarian', s, 0);
      deal(first);
      const at = first.offer!.findIndex((c) => c.line === GLOVES);
      if (at < 0) continue;
      const pick: CraftStep[] = [{ kind: 'pick', card: at }];
      const [old, now] = [0, CRAFT_EDITION].map((edition) => replayCraft('barbarian', s, 0, pick, undefined, false, edition));
      if (!('state' in old) || !('state' in now)) throw new Error('refused');
      expect(openLines(old.state).some((l) => l.key === KNOCK)).toBe(false);
      expect(openLines(now.state).some((l) => l.key === KNOCK)).toBe(true);
      if (JSON.stringify(old.state.offer) !== JSON.stringify(now.state.offer)) differs++;
      // A record opened before HOR-9424 (no edition) is replayed as it was dealt then.
      const record: CraftRecord = { seed: s, magicFind: 0, steps: pick };
      expect(craftOf('barbarian', record)!.offer).toEqual(old.state.offer);
      expect(craftOf('barbarian', { ...record, edition: CRAFT_EDITION })!.offer).toEqual(now.state.offer);
    }
    expect(differs).toBeGreaterThan(0);
  });
});
