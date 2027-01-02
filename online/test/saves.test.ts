// The server owns the online save (HOR-7088): the account object holds it and changes it only through the game's own
// save actions, with seeds it picks, and the game's copy follows by applying the same actions with the same seeds. Run
// in Node on fakes.ts, the game's rules put in as the Worker's entry puts them.
import { describe, expect, it } from 'vitest';
import { saveHash, stableJson } from '../src/saveHash.ts';
import { signIn, testServer } from './fakes.ts';
import { hirelingsTable } from './bindings.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
interface Answer {
  version: number;
  applied: { seed: number; stamp: number }[];
  refused?: { at: number; error: string };
  hash: string;
  save?: Save;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why): offline play's commit, the fixtures
// and the random actions the save actions' tests play.
const game = {
  actions: '../../src/game/saveActions.ts',
  meta: '../../src/game/meta.ts',
  doll: '../../src/game/mercDollOn.ts',
  mercGear: '../../src/game/mercGear.ts',
  paperDoll: '../../src/game/paperDoll.ts',
  items: '../../src/game/items.ts',
  grid: '../../src/game/itemGrid.ts',
  picks: '../../tests/saveActionPicks.ts',
  scenarios: '../../tests/saveScenarios.ts',
  random: '../../tests/random.ts',
  questItems: '../../src/game/questItems.ts',
  upgrades: '../../src/game/upgrades.ts',
  resume: '../../src/game/resume.ts',
  skillModSave: '../../src/game/skillModSave.ts',
  player: '../../src/game/player.ts',
  simRandom: '../../src/game/simRandom.ts',
  skillMods: '../../src/game/skillMods.ts',
  classes: '../../src/game/classes/index.ts',
};
type Doll = { worn: Save; doll: { fits(item: Save, slot: string): boolean; canWear(item: Save): boolean; active(item: Save): boolean } };
type Env = { gear: (save: Save) => (cls: string, owner: string) => Doll | null; redrafts?: Record<string, Save> };
const { commit, onlineId } = (await import(game.actions)) as {
  commit(save: Save, action: Body & { seed: number; stamp?: number }, env?: Env): { ok: boolean; error?: string; done?: { redraft?: Save | null; count?: number } };
  onlineId(seed: number, stamp: number, n: number): string;
};
const { gridItems, heroGear, loadSave } = (await import(game.meta)) as { gridItems(save: Save, cls: string, grid: string): Save[]; heroGear(save: Save): (cls: string, owner: string) => Doll | null; loadSave(cls: string): Save };
const { hirelingDoll } = (await import(game.doll)) as { hirelingDoll(save: Save, cls: string, owner: string, hirelings: unknown, level?: number): Doll | null };
const { mercOwner } = (await import(game.mercGear)) as { mercOwner(type: string): string };
const { HERO } = (await import(game.paperDoll)) as { HERO: string };
const { itemNeeds, rollBase, rollItem } = (await import(game.items)) as {
  itemNeeds(item: Save): { level: number; str: number; dex: number };
  rollBase(base: string, rarity: string, level: number, ilvl: number, playing?: string): Save;
  rollItem(level: number, mf: number, opts: Record<string, unknown>): Save;
};
const { INVENTORY, STASH, stow } = (await import(game.grid)) as { INVENTORY: { columns: number; rows: number }; STASH: { columns: number; rows: number }; stow(grid: Save[], items: Save[], size: unknown): unknown };

/** The extraction's hirelings' table (HOR-7594): what the server reads for his doll, where this checkout has it. */
const HIRELINGS = hirelingsTable();
/**
 * The dolls offline play's commit reads, as the game builds them (Game.ts actionEnv): the hero's from the save, a
 * hireling's from his table at the level the save says, as the server's (serverRules.ts apply).
 */
const ENV: Env = { gear: (save) => (cls, owner) => (owner === HERO ? heroGear(save)(cls, owner) : hirelingDoll(save, cls, owner, HIRELINGS)) };
const { camp, forgeReady, nextAction, picker } = (await import(game.picks)) as {
  camp(save: Save, seed: number): Save;
  forgeReady(save: Save): Save;
  nextAction(save: Save, p: unknown, opts?: { forge?: boolean; merc?: boolean; camp?: boolean; redraft?: Save | null }): Body;
  picker(seed: number): unknown;
};
const { seedRandom } = (await import(game.random)) as { seedRandom(seed: number): void };
const { codexItem, questItem, searchItem } = (await import(game.questItems)) as { codexItem(): Save; questItem(id: string): Save; searchItem(kind: string): Save };
const { SKILL_MODS } = (await import(game.skillMods)) as { SKILL_MODS: Record<string, { id: string }[] | undefined> };
const { kitFor } = (await import(game.classes)) as { kitFor(cls: string): { skills: Record<string, unknown>; passives: Record<string, unknown> } | null };
/** The first Skill Modifier option of `skill`, where it's one of the hero's own (skillModSave.ts optionOf). */
const optionFor = (skill: string): string | undefined => {
  const kit = kitFor(CLS)!;
  return Object.hasOwn(kit.skills, skill) || Object.hasOwn(kit.passives, skill) ? SKILL_MODS[skill]?.[0]?.id : undefined;
};

/** The camp's own changes made actions (HOR-7599), as the fixtures' random actions count them. */
const CAMP_KINDS = new Set(['akaraSearch', 'swapWeapons', 'useQuest', 'useToken', 'readCodex', 'setSkillMod', 'wearWings', 'akaraReset', 'akaraStats', 'akaraRestart', 'akaraSwap', 'cainHandOver', 'mercPick', 'resurrectMerc', 'redraftOpen', 'redraftPick', 'redraftBanish', 'redraftReroll', 'redraftSkip', 'redraftDone']);

/**
 * `save` given quest items to use (HOR-7599): a Potion of Life, a Book of Skill, a Lam Esen's Tome and a Token of
 * Absolution handed over by Cain (their quests marked given), a Horadric Codex, and Tyrael's wings the save's.
 */
function withQuestItems(save: Save): Save {
  const marks = (((save.cain ??= {}).quests ??= {})[CLS] ??= {});
  const items = ['N4', 'N6', 'N3', 'M2'].map((id) => {
    marks[id] = 'g';
    return questItem(id);
  });
  stow(gridItems(save, CLS, 'inventory'), [...items, codexItem()], INVENTORY);
  save.light = { ...(save.light ?? {}), wings: true };
  return save;
}
const { CLS, SCENARIOS } = (await import(game.scenarios)) as { CLS: string; SCENARIOS: { name: string; save(): Save }[] };

/** A signed-in player on a test server, calling with a bearer token. */
async function player(server = testServer(), address = 'hero@example.com') {
  const { body } = await signIn(server, address, { session: 'bearer' });
  const auth = { authorization: `Bearer ${body.session.token}` };
  const load = async (mode = 'softcore') => (await (await server.call('GET', `/v1/save/${mode}`, { headers: auth })).json()) as { version: number; save: Save; hash: string };
  // `run`: the run the page plays, as the game names it on a call made inside one (HOR-7601).
  const act = async (base: number, actions: Body[], mode = 'softcore', run?: string) => {
    const answer = await server.call('POST', `/v1/save/${mode}/actions`, { headers: auth, body: { base, actions, ...(run && { run }) } });
    return { status: answer.status, body: (await answer.json()) as Answer & { error?: string } };
  };
  const gold = (amount: number, mode = 'softcore') => server.call('POST', `/v1/save/${mode}/smoke-gold`, { headers: { ...auth, 'x-d2s-smoke': 'test-smoke-key' }, body: { gold: amount } });
  return { server, account: body.account, auth, load, act, gold };
}

/** Every item a save holds, wherever it lies, by id. */
function items(save: Save): Map<string, number> {
  const ids = new Map<string, number>();
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk);
    if (!value || typeof value !== 'object') return;
    const record = value as Record<string, unknown>;
    if (typeof record.id === 'string' && typeof record.base === 'string' && Array.isArray(record.mods)) ids.set(record.id, (ids.get(record.id) ?? 0) + 1);
    for (const v of Object.values(record)) walk(v);
  };
  walk(save);
  return ids;
}

/** The save with every item id taken out: offline's ids are drawn and timed, the server's made from its seed. */
function withoutIds(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutIds);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).flatMap(([k, v]) => ((k === 'id' && typeof v === 'string') || v === undefined ? [] : [[k, withoutIds(v)]])));
}

describe("an online save's first load", () => {
  it('makes it empty, as a new offline save, Hardcore marked so, nothing written to the device', async () => {
    const p = await player();
    const soft = await p.load('softcore');
    const hard = await p.load('hardcore');
    expect(soft.version).toBe(0);
    expect(soft.save).toMatchObject({ gold: 0, ranks: {}, inventoryByClass: {}, freshStartOffered: true, born: Math.floor(p.server.now / 1000) });
    expect(soft.save.mode).toBeUndefined();
    expect(hard.save.mode).toBe('hc');
    expect(soft.hash).toBe(await saveHash(soft.save));
    // Loaded again, the same save.
    expect((await p.load('softcore')).save).toEqual(soft.save);
    expect(localStorage.getItem('d2-survivors/save/v1')).toBeNull();
  });
});

describe('actions through the account object', () => {
  it("buys at Charsi's, stashes it, and answers what the game's copy needs to follow", async () => {
    const p = await player();
    expect((await p.gold(50_000)).status).toBe(200);
    let { version, save } = await p.load();
    const shown = await p.act(version, [{ kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: true, akara: false }]);
    expect(shown.status).toBe(200);
    expect(shown.body.refused).toBeUndefined();
    ({ version, save } = await p.load());
    const stock = save.stockByClass[CLS] as { id: string; at?: unknown }[];
    expect(stock.length).toBeGreaterThan(0);
    // Every item it rolled has an id made from the action's seed and stamp.
    const [{ seed, stamp }] = shown.body.applied;
    const made = onlineId(seed, stamp, 0);
    for (const item of stock) expect([item.id.slice(0, 6), item.id.slice(-8)]).toEqual([made.slice(0, 6), made.slice(-8)]);
    const cheapest = stock[0];
    const bought = await p.act(version, [{ kind: 'buyStock', cls: CLS, item: cheapest.id }]);
    expect(bought.body.refused).toBeUndefined();
    ({ version, save } = await p.load());
    expect(save.gold).toBeLessThan(50_000);
    const carried = save.inventoryByClass[CLS] as { id: string }[];
    expect(carried.map((item) => item.id)).toContain(cheapest.id);
    const stashed = await p.act(version, [{ kind: 'toStash', cls: CLS, item: cheapest.id, page: 'shared1' }]);
    expect(stashed.body.refused).toBeUndefined();
    ({ save } = await p.load());
    expect((save.stashTabs.shared1 as { id: string }[]).map((item) => item.id)).toEqual([cheapest.id]);
    expect(save.inventoryByClass[CLS]).toEqual([]);
    // No two items of the save share an id.
    expect([...items(save).values()].every((n) => n === 1)).toBe(true);
  });

  it('never gives one save the same seed twice', async () => {
    const p = await player();
    let { version } = await p.load();
    const seeds = new Set<number>();
    for (let i = 0; i < 30; i++) {
      const { body } = await p.act(version, [{ kind: 'lootFilter', filter: { magic: 'sell' } }, { kind: 'lootFilter', filter: {} }]);
      for (const { seed } of body.applied) seeds.add(seed);
      version = body.version;
    }
    expect(seeds.size).toBe(60);
  });

  it('refuses an action the game never sends, whole, before applying any', async () => {
    const p = await player();
    const { version } = await p.load();
    for (const bad of [
      { kind: 'giveGold', gold: 1e9 },
      { kind: 'putDown', cls: CLS, grid: '__proto__', cell: { x: 0, y: 0 } },
      { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: -1, y: 0 } },
      { kind: 'pickUp', cls: 'cow', item: 'a', from: { grid: 'inventory', x: 0, y: 0 } },
      { kind: 'sell', cls: CLS, item: { id: 'x' } },
    ]) {
      const { status, body } = await p.act(version, [{ kind: 'lootFilter', filter: { magic: 'sell' } }, bad as Body]);
      expect([status, body.error]).toEqual([400, 'bad_action']);
    }
    expect((await p.load()).version).toBe(version);
    const many = Array.from({ length: 65 }, () => ({ kind: 'putBack' }));
    expect((await p.act(version, many)).status).toBe(400);
  });

  it('stops at the first refusal and answers the save whole, the actions before it kept', async () => {
    const p = await player();
    const { version } = await p.load();
    const { body } = await p.act(version, [{ kind: 'lootFilter', filter: { magic: 'sell' } }, { kind: 'buyRank', id: 'strength' }, { kind: 'lootFilter', filter: {} }]);
    expect(body.applied).toHaveLength(1);
    expect(body.refused).toEqual({ at: 1, error: 'gold' });
    expect(body.version).toBe(version + 1);
    expect(body.save!.lootFilter).toEqual({ magic: 'sell' });
    expect(body.hash).toBe(await saveHash(body.save));
  });

  it("refuses an old build with a reload, and staging's smoke gold without its key", async () => {
    const server = testServer();
    const p = await player(server);
    server.env.MIN_BUILD = '20261107.2';
    const old = await server.call('GET', '/v1/save/softcore', { headers: { ...p.auth, 'x-d2s-build': '20261107.1' } });
    expect(old.status).toBe(426);
    expect(((await old.json()) as { error: string; minBuild: string }).minBuild).toBe('20261107.2');
    const oldAct = await server.call('POST', '/v1/save/softcore/actions', { headers: { ...p.auth, 'x-d2s-build': '20261106.9' }, body: { base: 0, actions: [{ kind: 'putBack' }] } });
    expect(oldAct.status).toBe(426);
    const newer = await server.call('GET', '/v1/save/softcore', { headers: { ...p.auth, 'x-d2s-build': '20261107.2' } });
    expect(newer.status).toBe(200);
    expect((await server.call('POST', '/v1/save/softcore/smoke-gold', { headers: { ...p.auth, 'x-d2s-build': '20261107.3' }, body: { gold: 5 } })).status).toBe(404);
    const live = testServer({ ENVIRONMENT: 'live' });
    const q = await player(live);
    expect((await q.gold(5)).status).toBe(404);
  });

  it("refuses actions with a 503 where the environment has no tables (live, until the owner's decision)", async () => {
    const { forgetTables } = await import('../src/tables.ts');
    forgetTables();
    const p = await player(testServer({ TABLES: undefined }));
    const { status, body } = await p.act(0, [{ kind: 'putBack' }]);
    expect([status, body.error]).toEqual([503, 'tables_missing']);
    forgetTables();
  });

  it('needs a session', async () => {
    const server = testServer();
    expect((await server.call('GET', '/v1/save/softcore')).status).toBe(401);
    expect((await server.call('POST', '/v1/save/hardcore/actions', { body: { base: 0, actions: [] } })).status).toBe(401);
  });
});

describe('two tabs on one account', () => {
  /** A player with an item in her inventory, and the version the save stands at. */
  async function withItem() {
    const p = await player();
    await p.gold(1_000_000);
    let { version, save } = await p.load();
    version = (await p.act(version, [{ kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: false, akara: false }])).body.version;
    ({ save } = await p.load());
    const item = (save.stockByClass[CLS] as { id: string }[])[0].id;
    version = (await p.act(version, [{ kind: 'buyStock', cls: CLS, item }])).body.version;
    return { p, version, item };
  }

  it("can't duplicate an item: the second tab, behind, is refused and handed the save", async () => {
    const { p, version, item } = await withItem();
    // Tab A stashes it; tab B, at the same version, sells it.
    const a = await p.act(version, [{ kind: 'toStash', cls: CLS, item, page: 'shared1' }]);
    const b = await p.act(version, [{ kind: 'sell', cls: CLS, item }]);
    expect(a.body.refused).toBeUndefined();
    expect(b.body.refused).toEqual({ at: 0, error: 'stale' });
    expect(b.body.applied).toEqual([]);
    const { save } = await p.load();
    expect(b.body.save).toEqual(save);
    expect(items(save).get(item)).toBe(1);
    expect(save.stashTabs.shared1.map((it: { id: string }) => it.id)).toEqual([item]);
  });

  it("can't duplicate or lose an item when both send at once", async () => {
    const { p, version, item } = await withItem();
    const before = (await p.load()).save.gold;
    // Each tab picks it up and puts it somewhere else, at the same moment.
    const [a, b] = await Promise.all([
      p.act(version, [{ kind: 'toStash', cls: CLS, item, page: 'shared1' }]),
      p.act(version, [{ kind: 'sell', cls: CLS, item }]),
    ]);
    const passed = [a, b].filter((r) => !r.body.refused);
    expect(passed).toHaveLength(1);
    const { save } = await p.load();
    const sold = passed[0] === b;
    expect(items(save).get(item)).toBe(1);
    expect(save.gold > before).toBe(sold);
    expect([...items(save).values()].every((n) => n === 1)).toBe(true);
  });

  it('in one batch, a second pick up of the item in hand is refused', async () => {
    const { p, version, item } = await withItem();
    const { save } = await p.load();
    const at = (save.inventoryByClass[CLS] as { id: string; at: { x: number; y: number } }[]).find((it) => it.id === item)!.at;
    const from = { grid: 'inventory', ...at };
    const { body } = await p.act(version, [
      { kind: 'pickUp', cls: CLS, item, from },
      { kind: 'pickUp', cls: CLS, item, from },
    ]);
    expect(body.refused).toEqual({ at: 1, error: 'busy' });
    expect(items(body.save!).get(item)).toBe(1);
  });
});

describe('the server against offline play, on the save fixtures', () => {
  /** Steps each fixture plays through the account object, Charsi's Forge's tries among them (HOR-7092). */
  const STEPS = 120;
  const fixtures = [{ name: 'a new player', save: () => loadSave(CLS) }, ...SCENARIOS];
  // Moves on a hireling's doll among them (HOR-7594), and the camp's own changes (HOR-7599): more steps, so the Forge's
  // tries still come up.
  fixtures.forEach((fixture, n) => {
    it(fixture.name, async () => {
      const p = await player();
      await p.load();
      // The fixture, dressed as a camp, put in the object as its save (no call does that: the server makes its own). A
      // helm and a body armor in her stash, which every hireling wears (HOR-7594): a fixture's own gear may hold none.
      let copy = withQuestItems(forgeReady(camp(fixture.save(), 300 + n)));
      stow(gridItems(copy, CLS, 'personal'), [rollBase('Cap', 'magic', 3, 3, CLS), rollBase('Quilted Armor', 'magic', 3, 3, CLS)], STASH);
      const storage = p.server.accounts.objects.get(`${p.account.id}:softcore`)!.storage;
      storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(copy));
      copy = JSON.parse(JSON.stringify(copy));
      const pick = picker(6000 + n);
      let version = 0;
      let passed = 0;
      let forged = 0;
      let onMerc = 0;
      let onCamp = 0;
      // Akara's re-draft open (HOR-7599): the server's, which the game's copy follows from each step's answer.
      let redraft: Save | null = null;
      for (let i = 0; i < STEPS; i++) {
        const body = nextAction(copy, pick, { forge: true, merc: true, camp: true, redraft });
        const { status, body: answer } = await p.act(version, [body]);
        expect(status).toBe(200);
        const env = { ...ENV, redrafts: redraft ? { [CLS]: redraft } : {} };
        // Offline play, the same action and seed on a copy: the same save, but for the ids it makes.
        const offline = structuredClone(copy);
        if (answer.applied.length) {
          const { seed, stamp } = answer.applied[0];
          const off = commit(offline, { ...body, seed }, env);
          // The game's copy, the same action with the server's seed and stamp: the same save to the byte.
          const followed = commit(copy, { ...body, seed, stamp }, env);
          expect([i, followed.ok, off.ok]).toEqual([i, true, true]);
          expect(stableJson(off.done?.redraft)).toBe(stableJson(followed.done?.redraft));
          if (followed.done?.redraft !== undefined) redraft = followed.done.redraft;
          if ((await saveHash(copy)) !== answer.hash) {
            const held = (await p.load()).save;
            const [x, y] = [stableJson(copy), stableJson(held)];
            let k = 0;
            while (x[k] === y[k]) k++;
            throw new Error(`step ${i} ${body.kind}: copy …${x.slice(k - 120, k + 120)}\n held …${y.slice(k - 120, k + 120)}`);
          }
          expect(stableJson(withoutIds(offline))).toBe(stableJson(withoutIds(copy)));
          passed++;
          if (body.kind === 'forge') forged++;
          if ('owner' in body && body.owner !== HERO) onMerc++;
          if (CAMP_KINDS.has(body.kind)) onCamp++;
        } else {
          // Refused: offline refuses it too, and the save handed back is the copy's.
          expect(commit(offline, { ...body, seed: 1 }, env).ok).toBe(false);
          expect(stableJson(answer.save)).toBe(stableJson(copy));
        }
        version = answer.version;
      }
      expect(passed).toBeGreaterThan(STEPS / 5);
      expect(forged).toBeGreaterThan(0);
      // Moves on his doll passed too (HOR-7594), where the checkout has his table.
      if (HIRELINGS) expect(onMerc).toBeGreaterThan(0);
      // And the camp's own (HOR-7599): Akara's, Cain's, Kashya's, the quest items, the swap, the points, the wings.
      expect(onCamp).toBeGreaterThan(0);
      // What the object holds is the copy, and the re-draft it holds open the one the copy followed.
      const held = (await p.load()) as Awaited<ReturnType<typeof p.load>> & { redrafts?: Record<string, Save> };
      expect(held.hash).toBe(await saveHash(copy));
      expect(stableJson(held.redrafts?.[CLS] ?? null)).toBe(stableJson(redraft));
      expect([...items(held.save).values()].every((count) => count === 1)).toBe(true);
    }, 60_000);
  });
});

describe.skipIf(!HIRELINGS)("a hireling's gear through the account object (HOR-7594)", () => {
  const TYPES = ['rogue', 'desert', 'ironWolf', 'barbarian'] as const;

  /** An item `type` wears in `slot`, rolled; `unmet`: one whose Strength or Dexterity he doesn't meet at his level. */
  function gearFor(save: Save, type: string, slot: string, unmet = false): Save {
    const doll = hirelingDoll(save, CLS, mercOwner(type), HIRELINGS)!;
    for (let i = 0; i < 4000; i++) {
      const item = rollItem(unmet ? 85 : 3, 0, { difficulty: unmet ? 'hell' : 'normal', itemLevel: unmet ? 85 : 3, cls: CLS });
      if (item.type === 'charm' || item.type === 'jewel' || !doll.doll.canWear(item) || !doll.doll.fits(item, slot)) continue;
      const needs = itemNeeds(item);
      if (!unmet || needs.str > 60 || needs.dex > 60) return item;
    }
    throw new Error(`no ${slot} for the ${type}`);
  }

  /**
   * A player whose online save is a new player's with every type for hire and gold to hire them, put in the object as
   * the fixtures' test puts it; the copy offline play follows with the server's seeds. `seed`: the rolls' (seedRandom).
   */
  async function campWith(seed: number) {
    const p = await player();
    await p.load();
    seedRandom(seed);
    const save = loadSave(CLS);
    save.gold = 3_000_000;
    save.hireOpen = 5;
    const storage = p.server.accounts.objects.get(`${p.account.id}:softcore`)!.storage;
    storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(save));
    const copy: Save = JSON.parse(JSON.stringify(save));
    let version = 0;
    /** `actions` through the object, and the copy following each applied one: their hashes the same. */
    const act = async (actions: Body[], run?: string) => {
      const { status, body } = await p.act(version, actions, 'softcore', run);
      expect(status).toBe(200);
      for (const [i, { seed: s, stamp }] of body.applied.entries()) expect(commit(copy, { ...actions[i], seed: s, stamp }, ENV).ok).toBe(true);
      expect(body.hash).toBe(await saveHash(copy));
      version = body.version;
      return body;
    };
    /** An item put into the copy's and the server's bags alike (written to the object as the fixture is). */
    const give = (item: Save) => {
      stow(gridItems(copy, CLS, 'inventory'), [item], INVENTORY);
      storage.db.prepare('UPDATE save SET data = ?, version = ? WHERE one = 1').run(JSON.stringify(copy), version);
    };
    return { p, copy, act, give };
  }

  const worn = (save: Save, type: string) => save.mercs[CLS].hired[type].worn ?? {};
  const carried = (save: Save) => (save.inventoryByClass[CLS] as Save[]).map((item) => item.id);

  for (const [n, type] of TYPES.entries())
    it(`the ${type}: an item put on him and taken off, as offline play does it`, async () => {
      const { p, copy, act, give } = await campWith(900 + n);
      expect((await act([{ kind: 'hire', cls: CLS, type, name: 0 }])).refused).toBeUndefined();
      const owner = mercOwner(type);
      const weapon = gearFor(copy, type, 'weapon');
      const helm = gearFor(copy, type, 'head');
      give(weapon);
      give(helm);
      // Put on him from her bag, his weapon and his helm.
      expect((await act([{ kind: 'equip', cls: CLS, owner, item: weapon.id, stash: false }, { kind: 'equip', cls: CLS, owner, item: helm.id, stash: false }])).refused).toBeUndefined();
      let { save } = await p.load();
      expect([worn(save, type).weapon?.id, worn(save, type).head?.id]).toEqual([weapon.id, helm.id]);
      expect(carried(save)).not.toContain(weapon.id);
      // Taken off into her bag again, and picked up off him into the hand, then worn back on him.
      expect((await act([{ kind: 'unequip', cls: CLS, owner, slot: 'weapon' }])).refused).toBeUndefined();
      ({ save } = await p.load());
      expect(worn(save, type).weapon).toBeUndefined();
      expect(carried(save)).toContain(weapon.id);
      expect((await act([{ kind: 'pickUp', cls: CLS, item: helm.id, from: { slot: 'head', owner } }, { kind: 'wear', cls: CLS, owner, slot: 'head' }])).refused).toBeUndefined();
      ({ save } = await p.load());
      expect(worn(save, type).head?.id).toBe(helm.id);
    });

  it('refuses what his type never wears, as offline does; wears what he doesn\'t meet yet, red and giving nothing, as offline does', async () => {
    const { p, copy, act, give } = await campWith(950);
    await act([{ kind: 'hire', cls: CLS, type: 'rogue', name: 3 }]);
    const owner = mercOwner('rogue');
    // Gloves: no hireling wears them (D2's four slots, an amulet and two rings since HOR-8679). Refused, here and offline
    // alike, the save as it was.
    const glove: Save = { ...rollItem(3, 0, { difficulty: 'normal', itemLevel: 3, cls: CLS, type: 'gloves' }) };
    const gloves = glove.type === 'gloves' ? glove : (() => {
      for (let i = 0; i < 4000; i++) {
        const item = rollItem(3, 0, { difficulty: 'normal', itemLevel: 3, cls: CLS });
        if (item.type === 'gloves') return item;
      }
      throw new Error('no gloves');
    })();
    give(gloves);
    const before = await saveHash(copy);
    const refused = await p.act((await p.load()).version, [{ kind: 'equip', cls: CLS, owner, item: gloves.id, stash: false }]);
    expect(refused.body.refused?.at).toBe(0);
    expect(commit(structuredClone(copy), { kind: 'equip', cls: CLS, owner, item: gloves.id, stash: false, seed: 1 }, ENV).ok).toBe(false);
    expect(refused.body.hash).toBe(before);
    // A helm whose Strength or Dexterity he doesn't meet at his level: worn, as offline wears it (HOR-451's rule for
    // him, mercGear.ts), and his doll reads it as giving nothing.
    const heavy = gearFor(copy, 'rogue', 'head', true);
    give(heavy);
    expect((await act([{ kind: 'equip', cls: CLS, owner, item: heavy.id, stash: false }])).refused).toBeUndefined();
    const { save } = await p.load();
    expect(worn(save, 'rogue').head?.id).toBe(heavy.id);
    expect(hirelingDoll(save, CLS, owner, HIRELINGS)!.doll.active(worn(save, 'rogue').head)).toBe(false);
  });

  it('changes his gear while a run is open, as the game does mid-run from the character screen', async () => {
    const { p, copy, act, give } = await campWith(960);
    await act([{ kind: 'hire', cls: CLS, type: 'desert', name: 1 }]);
    const owner = mercOwner('desert');
    const spear = gearFor(copy, 'desert', 'weapon');
    give(spear);
    const loaded = await p.load();
    const started = await p.server.call('POST', '/v1/run/softcore/start', { headers: { ...p.auth, 'x-d2s-build': 'dev' }, body: { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: loaded.version, hash: loaded.hash } });
    expect(started.status).toBe(200);
    // The run's page names its run (HOR-7601: another page's call is refused while it's open).
    const run = ((await started.json()) as { run: string }).run;
    expect((await act([{ kind: 'equip', cls: CLS, owner, item: spear.id, stash: false }], run)).refused).toBeUndefined();
    let { save } = await p.load();
    expect(worn(save, 'desert').weapon?.id).toBe(spear.id);
    expect((await act([{ kind: 'unequip', cls: CLS, owner, slot: 'weapon' }], run)).refused).toBeUndefined();
    ({ save } = await p.load());
    expect(worn(save, 'desert').weapon).toBeUndefined();
  });

  // HOR-7676: the hero's own weapon handed to him, from her set I and from her set II (W on her own screen first), and
  // back; a two-hander and an off-hand among them. Each type with a set of his kinds: I in her hands, II put away.
  const SETS: Record<(typeof TYPES)[number], { one: string; two: string; off?: string }> = {
    rogue: { one: 'Short Bow', two: 'Short Bow' },
    desert: { one: 'Spear', two: 'Pike' },
    ironWolf: { one: 'Short Sword', two: 'Scimitar', off: 'Buckler' },
    barbarian: { one: 'Short Sword', two: 'Two-Handed Sword' },
  };
  for (const [n, type] of TYPES.entries())
    it(`the ${type}: her set I's and set II's weapon handed to him and back, the swap and the moves in one call too`, async () => {
      const { p, copy, act } = await campWith(7676 + n);
      expect((await act([{ kind: 'hire', cls: CLS, type, name: 0 }])).refused).toBeUndefined();
      const owner = mercOwner(type);
      const kit = SETS[type];
      const one = rollBase(kit.one, 'magic', 3, 3, CLS);
      const two = rollBase(kit.two, 'magic', 3, 3, CLS);
      const off = kit.off ? rollBase(kit.off, 'magic', 3, 3, CLS) : null;
      // Her set I in her hands, her set II put away: written to the object as the fixture is.
      (copy.equippedByClass[CLS] ??= {}).weapon = one;
      copy.weaponSets = { [CLS]: { active: 1, weapon: two, ...(off && { shield: off }) } };
      const storage = p.server.accounts.objects.get(`${p.account.id}:softcore`)!.storage;
      const at = (await p.load()).version;
      storage.db.prepare('UPDATE save SET data = ?, version = ? WHERE one = 1').run(JSON.stringify(copy), at);
      const hers = (save: Save) => save.equippedByClass[CLS] ?? {};
      /** `item` off her `slot` onto his, then off his back onto hers, in the hand: each through the object. */
      const handOver = async (item: Save, slot: string) => {
        expect((await act([{ kind: 'pickUp', cls: CLS, item: item.id, from: { slot } }, { kind: 'wear', cls: CLS, owner, slot }])).refused).toBeUndefined();
        let { save } = await p.load();
        expect(worn(save, type)[slot]?.id).toBe(item.id);
        expect(hers(save)[slot]).toBeUndefined();
        expect(save.cursor).toBeUndefined();
        expect((await act([{ kind: 'pickUp', cls: CLS, item: item.id, from: { slot, owner } }, { kind: 'wear', cls: CLS, owner: HERO, slot }])).refused).toBeUndefined();
        ({ save } = await p.load());
        expect(hers(save)[slot]?.id).toBe(item.id);
        expect(worn(save, type)[slot]).toBeUndefined();
      };
      // Set I.
      await handOver(one, 'weapon');
      // Set II: swapped in on her own screen, then handed over, its off-hand too.
      expect((await act([{ kind: 'swapWeapons', cls: CLS, from: 'character' }])).refused).toBeUndefined();
      await handOver(two, 'weapon');
      if (off) await handOver(off, 'shield');
      // Into her bag and right-clicked onto him (his panel beside her inventory), set II's over set I's on him: what he
      // wore comes off into her bag.
      expect((await act([{ kind: 'unequip', cls: CLS, owner: HERO, slot: 'weapon' }, { kind: 'equip', cls: CLS, owner, item: two.id, stash: false }])).refused).toBeUndefined();
      expect((await act([{ kind: 'swapWeapons', cls: CLS, from: 'character' }, { kind: 'unequip', cls: CLS, owner: HERO, slot: 'weapon' }, { kind: 'equip', cls: CLS, owner, item: one.id, stash: false }])).refused).toBeUndefined();
      let { save } = await p.load();
      expect(worn(save, type).weapon?.id).toBe(one.id);
      expect(carried(save)).toContain(two.id);
      // A swap and a hand-over in one call, set II's weapon off her the moment it's in her hands.
      expect((await act([{ kind: 'equip', cls: CLS, owner: HERO, item: two.id, stash: false }, { kind: 'swapWeapons', cls: CLS, from: 'character' }, { kind: 'swapWeapons', cls: CLS, from: 'character' }, { kind: 'pickUp', cls: CLS, item: two.id, from: { slot: 'weapon' } }, { kind: 'wear', cls: CLS, owner, slot: 'weapon' }, { kind: 'putDown', cls: CLS, grid: 'inventory', cell: { x: 0, y: 0 } }])).refused).toBeUndefined();
      ({ save } = await p.load());
      expect(worn(save, type).weapon?.id).toBe(two.id);
      expect(carried(save)).toContain(one.id);
      expect(items(save).get(one.id)).toBe(1);
      expect(items(save).get(two.id)).toBe(1);
    });
});

describe("the camp's own changes through the account object (HOR-7599)", () => {
  /**
   * A player whose online save is `save`, put in the object as the fixtures' test puts it, and the copy offline play
   * follows with the server's seeds: each applied action committed to it, the two saves' hashes the same.
   */
  async function withSave(save: Save, server = testServer()) {
    const p = await player(server);
    await p.load();
    const storage = p.server.accounts.objects.get(`${p.account.id}:softcore`)!.storage;
    storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(save));
    const copy: Save = JSON.parse(JSON.stringify(save));
    let version = 0;
    const act = async (actions: Body[]) => {
      const { status, body } = await p.act(version, actions);
      expect(status).toBe(200);
      for (const [i, { seed, stamp }] of body.applied.entries()) expect(commit(copy, { ...actions[i], seed, stamp }, ENV).ok).toBe(true);
      expect(body.hash).toBe(await saveHash(copy));
      version = body.version;
      return body;
    };
    /** `action` refused by the object, the save as it was, and offline's commit refusing it too. */
    const refused = async (action: Body, error: string) => {
      const before = await saveHash(copy);
      const { body } = await p.act(version, [action]);
      expect(body.refused).toEqual({ at: 0, error });
      expect(body.hash).toBe(before);
      expect(commit(structuredClone(copy), { ...action, seed: 1 }, ENV).ok).toBe(false);
    };
    /** A body the game never sends: refused whole before any step (actionCheck.ts). */
    const malformed = async (action: Record<string, unknown>) => {
      const { status, body } = await p.act(version, [action as Body]);
      expect([status, body.error]).toEqual([400, 'bad_action']);
    };
    return { p, copy, act, refused, malformed };
  }

  const fresh = () => {
    seedRandom(7599);
    const save = loadSave(CLS);
    save.gold = 3_000_000;
    return save;
  };
  const bag = (save: Save) => gridItems(save, CLS, 'inventory');

  it("Akara's word of the Search for Cain: asked, the Scroll for the Key, the ring she owes from the server's seed", async () => {
    const { copy, act, refused } = await withSave(fresh());
    // Asked: her word marks it.
    expect((await act([{ kind: 'akaraSearch', cls: CLS }])).refused).toBeUndefined();
    expect(copy.searchAsked?.[CLS]).toBe('normal');
    // With nothing to say, refused.
    await refused({ kind: 'akaraSearch', cls: CLS }, 'nothing');
  });

  it("Akara takes the Scroll of Inifuss and gives back the Key; hands over the ring a Search owes", async () => {
    const save = fresh();
    stow(bag(save), [searchItem('inifuss')], INVENTORY);
    const { p, copy, act } = await withSave(save);
    await act([{ kind: 'akaraSearch', cls: CLS }]);
    const kinds = bag(copy).map((item: Save) => item.base);
    expect(kinds).toContain(searchItem('key').base);
    expect(kinds).not.toContain(searchItem('inifuss').base);
    // The ring her Search owes ('o'): rolled from the server's seed, given, the quest marked given.
    (((copy.cain ??= {}).quests ??= {})[CLS] ??= {}).N1 = 'o';
    const storage = p.server.accounts.objects.get(`${p.account.id}:softcore`)!.storage;
    const at = (storage.db.prepare('SELECT version FROM save').get() as { version: number }).version;
    storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(copy));
    expect(at).toBeGreaterThan(0);
    const answer = await act([{ kind: 'akaraSearch', cls: CLS }]);
    expect(answer.applied).toHaveLength(1);
    expect(copy.cain.quests[CLS].N1).toBe('g');
    expect(bag(copy).some((item: Save) => item.base === 'Ring')).toBe(true);
  });

  it('the weapon sets swapped in the camp; refused with the hand full, or to empty hands from the camp', async () => {
    const save = fresh();
    const worn = (save.equippedByClass[CLS] ??= {});
    worn.weapon = rollBase('Short Sword', 'magic', 3, 3, CLS);
    save.weaponSets = { [CLS]: { active: 1, weapon: rollBase('Long Sword', 'magic', 3, 3, CLS) } };
    const { copy, act, refused, malformed } = await withSave(save);
    const before = copy.equippedByClass[CLS].weapon.id;
    await act([{ kind: 'swapWeapons', cls: CLS, from: 'world' }]);
    expect(copy.equippedByClass[CLS].weapon.base).toBe('Long Sword');
    expect(copy.weaponSets[CLS].active).toBe(2);
    await act([{ kind: 'swapWeapons', cls: CLS, from: 'character' }]);
    expect(copy.equippedByClass[CLS].weapon.id).toBe(before);
    // With the hand full, refused.
    await act([{ kind: 'pickUp', cls: CLS, item: before, from: { slot: 'weapon' } }]);
    await refused({ kind: 'swapWeapons', cls: CLS, from: 'world' }, 'busy');
    await malformed({ kind: 'swapWeapons', cls: CLS, from: 'everywhere' });
    // Set II empty: from the camp a swap would leave her hands empty (HOR-6025); from her character screen it's let be.
    const lone = fresh();
    (lone.equippedByClass[CLS] ??= {}).weapon = rollBase('Short Sword', 'magic', 3, 3, CLS);
    const other = await withSave(lone);
    await other.refused({ kind: 'swapWeapons', cls: CLS, from: 'world' }, 'rule');
    await other.act([{ kind: 'swapWeapons', cls: CLS, from: 'character' }]);
    expect(other.copy.equippedByClass[CLS].weapon).toBeUndefined();
  });

  it('a quest item used: a potion, a Book for its tree, a Tome for its attribute; one not hers, or not there, refused', async () => {
    const { copy, act, refused, malformed } = await withSave(withQuestItems(fresh()));
    const potion = bag(copy).find((it: Save) => it.quest === 'N4')!;
    await act([{ kind: 'useQuest', cls: CLS, item: potion.id }]);
    expect(copy.cain.quests[CLS].N4).toBe('u');
    expect(bag(copy).some((it: Save) => it.id === potion.id)).toBe(false);
    // A Book of Skill without its tree asks for one: the save as it was. With its tree, read.
    const book = bag(copy).find((it: Save) => it.quest === 'N6')!;
    const asked = await act([{ kind: 'useQuest', cls: CLS, item: book.id }]);
    expect(asked.applied).toHaveLength(1);
    await act([{ kind: 'useQuest', cls: CLS, item: book.id, choice: 2 }]);
    expect(copy.cain.quests[CLS].N6).toBe('2');
    const tome = bag(copy).find((it: Save) => it.quest === 'N3')!;
    await act([{ kind: 'useQuest', cls: CLS, item: tome.id, choice: 'strength' }]);
    expect(copy.cain.quests[CLS].N3).not.toBe('g');
    await refused({ kind: 'useQuest', cls: CLS, item: 'nosuchitem00000x' }, 'gone');
    const codex = bag(copy).find((it: Save) => it.base === codexItem().base)!;
    await refused({ kind: 'useQuest', cls: CLS, item: codex.id }, 'rule');
    await malformed({ kind: 'useQuest', cls: CLS, item: tome.id, choice: 9 });
  });

  it('a Horadric Codex read: a Skill Modifier Point, the Codex gone; refused at the most points, the Codex kept', async () => {
    const { copy, act } = await withSave(withQuestItems(fresh()));
    const codex = bag(copy).find((it: Save) => it.base === codexItem().base)!;
    await act([{ kind: 'readCodex', cls: CLS, item: codex.id }]);
    expect(copy.skillMods[CLS].points).toBe(1);
    expect(bag(copy).some((it: Save) => it.id === codex.id)).toBe(false);
    const full = withQuestItems(fresh());
    full.skillMods = { [CLS]: { points: 10, on: {} } };
    const { copy: kept, refused } = await withSave(full);
    const another = bag(kept).find((it: Save) => it.base === codexItem().base)!;
    await refused({ kind: 'readCodex', cls: CLS, item: another.id }, 'rule');
    expect(bag(kept).some((it: Save) => it.id === another.id)).toBe(true);
  });

  it('a stacked Horadric Codex is read one book at a time, and kept whole at the most points', async () => {
    const save = fresh();
    const codex = { ...codexItem(), id: 'codexstack000001', count: 3, at: { x: 0, y: 0 } };
    save.inventoryByClass[CLS] = [codex];
    const { copy, act } = await withSave(save);
    await act([{ kind: 'readCodex', cls: CLS, item: codex.id }]);
    expect(copy.skillMods[CLS].points).toBe(1);
    expect(bag(copy).find((it: Save) => it.id === codex.id)?.count).toBe(2);
    await act([{ kind: 'readCodex', cls: CLS, item: codex.id }]);
    expect(copy.skillMods[CLS].points).toBe(2);
    expect(bag(copy).some((it: Save) => it.id === codex.id)).toBe(true);
    await act([{ kind: 'readCodex', cls: CLS, item: codex.id }]);
    expect(copy.skillMods[CLS].points).toBe(3);
    expect(bag(copy).some((it: Save) => it.id === codex.id)).toBe(false);
    const full = fresh();
    const kept = { ...codexItem(), id: 'codexstack000002', count: 4, at: { x: 0, y: 0 } };
    full.inventoryByClass[CLS] = [kept];
    full.skillMods = { [CLS]: { points: 10, on: {} } };
    const { copy: keptCopy, refused: refusedFull } = await withSave(full);
    await refusedFull({ kind: 'readCodex', cls: CLS, item: kept.id }, 'rule');
    expect(bag(keptCopy).find((it: Save) => it.id === kept.id)?.count).toBe(4);
  });

  it('a Skill Modifier option put on with a point free, taken off; none free, or an option not the skill\'s, refused', async () => {
    const save = fresh();
    save.skillMods = { [CLS]: { points: 1, on: {} } };
    const { copy, act, refused, malformed } = await withSave(save);
    const skill = Object.keys(SKILL_MODS).find((id) => optionFor(id))!;
    const option = optionFor(skill)!;
    await act([{ kind: 'setSkillMod', cls: CLS, skill, option }]);
    expect(copy.skillMods[CLS].on[skill]).toBe(option);
    const other = Object.keys(SKILL_MODS).find((id) => id !== skill && optionFor(id))!;
    await refused({ kind: 'setSkillMod', cls: CLS, skill: other, option: optionFor(other)! }, 'rule');
    await refused({ kind: 'setSkillMod', cls: CLS, skill, option: 'not-an-option' }, 'rule');
    await act([{ kind: 'setSkillMod', cls: CLS, skill, option: null }]);
    expect(copy.skillMods[CLS].on[skill]).toBeUndefined();
    await malformed({ kind: 'setSkillMod', cls: CLS, skill, option: 7 });
  });

  it("Tyrael's wings worn and put away once they're the save's; refused before", async () => {
    const { refused } = await withSave(fresh());
    await refused({ kind: 'wearWings', cls: CLS, on: true }, 'rule');
    const { act, copy: winged } = await withSave(withQuestItems(fresh()));
    await act([{ kind: 'wearWings', cls: CLS, on: true }]);
    expect(winged.light.worn[CLS]).toBe(true);
    await act([{ kind: 'wearWings', cls: CLS, on: false }]);
    expect(winged.light.worn).toBeUndefined();
  });

  it("Krampus's Horns: given at the tree for all twelve presents into her inventory, once; refused before, and with no room (HOR-9089)", async () => {
    const short = fresh();
    short.christmas = { presents: 11 };
    const { refused: early } = await withSave(short);
    await early({ kind: 'christmasTree', cls: CLS }, 'rule');
    const full = fresh();
    full.christmas = { presents: 12 };
    stow(bag(full), Array.from({ length: INVENTORY.columns * INVENTORY.rows }, () => rollBase('Ring', 'magic', 30, 30, CLS)), INVENTORY);
    const { refused: noRoom } = await withSave(full);
    await noRoom({ kind: 'christmasTree', cls: CLS }, 'room');
    const all = fresh();
    all.christmas = { presents: 12 };
    const { act, copy, refused } = await withSave(all);
    await act([{ kind: 'christmasTree', cls: CLS }]);
    expect(copy.christmas).toEqual({ presents: 12, given: true });
    expect(bag(copy).filter((it: Save) => it.name === "Krampus's Horns")).toMatchObject([{ base: 'Grim Helm', rarity: 'unique' }]);
    await refused({ kind: 'christmasTree', cls: CLS }, 'rule');
  });

  it("Krampus's Mask: given at the tree for twelve more presents once the Horns are, into her inventory, once; refused with fewer (HOR-9177)", async () => {
    const short = fresh();
    short.christmas = { presents: 12, given: true, mask: 11 };
    const { refused: early } = await withSave(short);
    await early({ kind: 'christmasTree', cls: CLS }, 'rule');
    const all = fresh();
    all.christmas = { presents: 12, given: true, mask: 12 };
    const { act, copy, refused } = await withSave(all);
    await act([{ kind: 'christmasTree', cls: CLS }]);
    expect(copy.christmas).toEqual({ presents: 12, given: true, mask: 12, maskGiven: true });
    expect(bag(copy).filter((it: Save) => it.name === "Krampus's Mask")).toMatchObject([{ base: 'Death Mask', rarity: 'unique' }]);
    await refused({ kind: 'christmasTree', cls: CLS }, 'rule');
    // Both owed: the Horns first, then the Mask.
    const both = fresh();
    both.christmas = { presents: 12, mask: 12 };
    const { act: give, copy: given } = await withSave(both);
    await give([{ kind: 'christmasTree', cls: CLS }]);
    expect(given.christmas).toEqual({ presents: 12, given: true, mask: 12 });
    await give([{ kind: 'christmasTree', cls: CLS }]);
    expect(bag(given).map((it: Save) => it.name).filter((n: string) => n.startsWith('Krampus'))).toEqual(["Krampus's Horns", "Krampus's Mask"]);
  });

  it("Krampus's Lash: given at the tree for twelve more presents past the Mask's once the Mask is, into her inventory, once; refused with fewer (HOR-9184)", async () => {
    const mask = { presents: 12, given: true as const, mask: 12, maskGiven: true as const };
    const short = fresh();
    short.christmas = { ...mask, lash: 11 };
    const { refused: early } = await withSave(short);
    await early({ kind: 'christmasTree', cls: CLS }, 'rule');
    const all = fresh();
    all.christmas = { ...mask, lash: 12 };
    const { act, copy, refused } = await withSave(all);
    await act([{ kind: 'christmasTree', cls: CLS }]);
    expect(copy.christmas).toEqual({ ...mask, lash: 12, lashGiven: true });
    expect(bag(copy).filter((it: Save) => it.name === "Krampus's Lash")).toMatchObject([{ base: 'Knout', rarity: 'unique', type: 'weapon' }]);
    await refused({ kind: 'christmasTree', cls: CLS }, 'rule');
    // All three owed: the Horns, then the Mask, then the Lash.
    const three = fresh();
    three.christmas = { presents: 12, mask: 12, lash: 12 };
    const { act: give, copy: given } = await withSave(three);
    for (let i = 0; i < 3; i++) await give([{ kind: 'christmasTree', cls: CLS }]);
    expect(given.christmas).toEqual({ ...mask, lash: 12, lashGiven: true });
    expect(bag(given).map((it: Save) => it.name).filter((n: string) => n.startsWith('Krampus'))).toEqual(["Krampus's Horns", "Krampus's Mask", "Krampus's Lash"]);
  });

  it("Krampus's Hide: given at the tree for twelve more presents past the Lash's once the Lash is, into her inventory, once; refused with fewer (HOR-9188)", async () => {
    const lash = { presents: 12, given: true as const, mask: 12, maskGiven: true as const, lash: 12, lashGiven: true as const };
    const short = fresh();
    short.christmas = { ...lash, hide: 11 };
    const { refused: early } = await withSave(short);
    await early({ kind: 'christmasTree', cls: CLS }, 'rule');
    const all = fresh();
    all.christmas = { ...lash, hide: 12 };
    const { act, copy, refused } = await withSave(all);
    await act([{ kind: 'christmasTree', cls: CLS }]);
    expect(copy.christmas).toEqual({ ...lash, hide: 12, hideGiven: true });
    expect(bag(copy).filter((it: Save) => it.name === "Krampus's Hide")).toMatchObject([{ base: 'Demonhide Armor', rarity: 'unique', type: 'body' }]);
    await refused({ kind: 'christmasTree', cls: CLS }, 'rule');
    // All four owed: the Horns, then the Mask, then the Lash, then the Hide.
    const four = fresh();
    four.christmas = { presents: 12, mask: 12, lash: 12, hide: 12 };
    const { act: give, copy: given } = await withSave(four);
    for (let i = 0; i < 4; i++) await give([{ kind: 'christmasTree', cls: CLS }]);
    expect(given.christmas).toEqual({ ...lash, hide: 12, hideGiven: true });
    expect(bag(given).map((it: Save) => it.name).filter((n: string) => n.startsWith('Krampus'))).toEqual(["Krampus's Horns", "Krampus's Mask", "Krampus's Lash", "Krampus's Hide"]);
  });

  it("the Christmas tree's present a day: refused outside the event by the server's day, once a day in it, into her inventory or her essences' count (HOR-9090)", async () => {
    // 7 Nov, the test server's day: no event, whatever the device says.
    const { p: early } = await withSave(fresh());
    expect((await early.act(0, [{ kind: 'christmasGift', cls: CLS }])).body.refused).toEqual({ at: 0, error: 'rule' });
    const server = testServer();
    server.advance(Date.UTC(2026, 11, 24, 12) - server.now);
    const { p, copy, act } = await withSave(fresh(), server);
    // A present is an item in her bag, or Burning Essences in the count off the grid (HOR-8315).
    const held = () => bag(copy).length + (copy.essences ?? []).reduce((n: number, it: Save) => n + (it.count ?? 1), 0);
    const given = (before: number) => {
      const now = held();
      expect(now === before + 1 || now - before >= 10).toBe(true);
      return now;
    };
    let had = held();
    await act([{ kind: 'christmasGift', cls: CLS }]);
    had = given(had);
    expect(copy.christmasGift).toBe(Math.floor(Date.UTC(2026, 11, 24) / 86_400_000));
    // The same day again: the server refuses it (offline the step reads the device's day, which isn't the test's).
    const again = await p.act(1, [{ kind: 'christmasGift', cls: CLS }]);
    expect(again.body.refused).toEqual({ at: 0, error: 'rule' });
    p.server.advance(86_400_000);
    await act([{ kind: 'christmasGift', cls: CLS }]);
    given(had);
  });

  it('the letter to Diablo: an honest one taken once by the server inside the event, a second or a forged one refused (HOR-9204)', async () => {
    const allBack = { presents: 12, given: true, mask: 12, maskGiven: true, lash: 12, lashGiven: true, hide: 12, hideGiven: true };
    const ready = () => Object.assign(fresh(), { christmas: { ...allBack } });
    // 7 Nov, the test server's day: no letter, whatever the device says.
    const { p: early } = await withSave(ready());
    expect((await early.act(0, [{ kind: 'christmasLetter', cls: CLS, wish: 'keys' }])).body.refused).toEqual({ at: 0, error: 'rule' });
    const inEvent = () => {
      const server = testServer();
      server.advance(Date.UTC(2026, 11, 20, 12) - server.now);
      return server;
    };
    // The Hide not given yet: refused.
    const short = fresh();
    short.christmas = { ...allBack, hideGiven: undefined };
    const { refused: notYet } = await withSave(short, inEvent());
    await notYet({ kind: 'christmasLetter', cls: CLS, wish: 'keys' }, 'rule');
    // An honest letter: a skiller of the tree picked, rolled from the server's seed, the copy the same.
    const { copy, act, refused, malformed } = await withSave(ready(), inEvent());
    // Forged bodies, refused whole before any step: a wish not on the list, a skiller with no tree or one past the
    // three, a temper with no line or a line no item has, an extra key on a wish that picks nothing.
    await malformed({ kind: 'christmasLetter', cls: CLS, wish: 'hellforge' });
    await malformed({ kind: 'christmasLetter', cls: CLS, wish: 'skiller' });
    await malformed({ kind: 'christmasLetter', cls: CLS, wish: 'skiller', page: 4 });
    await malformed({ kind: 'christmasLetter', cls: CLS, wish: 'temper', item: 'abc123' });
    await malformed({ kind: 'christmasLetter', cls: CLS, wish: 'temper', item: 'abc123', line: '__proto__' });
    await malformed({ kind: 'christmasLetter', cls: CLS, wish: 'soj', count: 9 });
    // A temper on an item she doesn't have: refused, the letter still unwritten.
    await refused({ kind: 'christmasLetter', cls: CLS, wish: 'temper', item: 'nosuchitem00000x', line: 'm0' }, 'gone');
    const before = bag(copy).length;
    await act([{ kind: 'christmasLetter', cls: CLS, wish: 'skiller', page: 2 }]);
    expect(copy.christmas).toEqual({ ...allBack, letter: 'skiller' });
    expect(bag(copy)).toHaveLength(before + 1);
    expect(bag(copy).at(-1)).toMatchObject({ base: 'Grand Charm', rarity: 'magic' });
    // A second letter, any wish: refused.
    await refused({ kind: 'christmasLetter', cls: CLS, wish: 'soj' }, 'rule');
    await refused({ kind: 'christmasLetter', cls: CLS, wish: 'keys' }, 'rule');
    await refused({ kind: 'christmasLetter', cls: CLS, wish: 'skiller', page: 1 }, 'rule');
  });

  it('a Token of Absolution: refused with no bank, as the screen refuses it', async () => {
    const { copy, refused } = await withSave(withQuestItems(fresh()));
    const token = bag(copy).find((it: Save) => it.quest === 'M2')!;
    await refused({ kind: 'useToken', cls: CLS, item: token.id }, 'rule');
  });

  it('a Stone of Jordan sold with her Terror tiers open: counted, and the Clone called, in the sale itself', async () => {
    const save = fresh();
    save.unlocked = { ...(save.unlocked ?? {}), [CLS]: 'hell' };
    save.terror = { [CLS]: { open: 1, best: 0, cleared: 0, offers: [], waves: true } };
    const soj: Save = { ...rollBase('Ring', 'magic', 30, 30, CLS), rarity: 'unique', name: 'The Stone of Jordan' };
    stow(bag(save), [soj], INVENTORY);
    const { copy, act } = await withSave(save);
    await act([{ kind: 'sell', cls: CLS, item: soj.id }]);
    expect(copy.sojSold).toEqual([soj.id]);
    expect(copy.clones[CLS]).toEqual({ soj: soj.id });
  });

  // HOR-9205 (the owner, 7 Dec: "you should not be able to rebuy it"): the Stone that counted is spent.
  const stone = (): Save => ({ ...rollBase('Ring', 'magic', 30, 30, CLS), rarity: 'unique', name: 'The Stone of Jordan' });

  it('a Stone of Jordan whose sale counted: a buyBack of it refused, on the object and offline alike (HOR-9205)', async () => {
    const save = fresh();
    save.unlocked = { ...(save.unlocked ?? {}), [CLS]: 'hell' };
    save.terror = { [CLS]: { open: 1, best: 0, cleared: 0, offers: [], waves: true } };
    const soj = stone();
    stow(bag(save), [soj], INVENTORY);
    const { copy, act, refused } = await withSave(save);
    await act([{ kind: 'sell', cls: CLS, item: soj.id }]);
    expect(copy.sojSold).toEqual([soj.id]);
    await refused({ kind: 'buyBack', buyer: CLS, item: soj.id }, 'gone');
    await refused({ kind: 'buyBack', buyer: null, item: soj.id }, 'gone');
  });

  it('a counted Stone still on her page in the save (an AUTO SELL in a run, a save from before HOR-9205): its buyBack refused', async () => {
    const save = fresh();
    const soj = stone();
    save.sold = [{ item: soj, cls: CLS }];
    save.sojSold = [soj.id];
    const { refused } = await withSave(save);
    await refused({ kind: 'buyBack', buyer: CLS, item: soj.id }, 'gone');
  });

  it('a Stone of Jordan sold with no Terror tiers open counts nothing, and is bought back (HOR-9205)', async () => {
    const save = fresh();
    const soj = stone();
    stow(bag(save), [soj], INVENTORY);
    const { copy, act } = await withSave(save);
    await act([{ kind: 'sell', cls: CLS, item: soj.id }]);
    expect(copy.sojSold).toBeUndefined();
    await act([{ kind: 'buyBack', buyer: CLS, item: soj.id }]);
    expect(bag(copy).some((it: Save) => it.id === soj.id)).toBe(true);
  });
});

// Akara's re-draft's own rules (HOR-7599), offline's loop played in the test below.
const { applyRedraft, choiceKey, redraftChoices } = (await import(game.upgrades)) as {
  applyRedraft(build: Save, world: Save, choice: Save, levels: number): { placed: number };
  choiceKey(choice: Save): string;
  redraftChoices(build: Save, owed: number, playing: string, passed: Set<string>): { choice: Save; levels: number }[];
};
const { keepRedraft, keepRun, legitAgain, redraftBuild, redraftTarget } = (await import(game.meta)) as {
  keepRedraft(save: Save, cls: string, hero: Save): void;
  keepRun(save: Save, hero: Save): void;
  legitAgain(save: Save): boolean;
  redraftBuild(save: Save, kit: unknown, hero: Save, playing: string): Save;
  redraftTarget(save: Save, cls: string, onRun: boolean, bound?: string): { hero: Save; onRun: boolean; playing: string } | null;
};
const { placedPoints, redraftWritten } = (await import(game.resume)) as { placedPoints(hero: Save): number; redraftWritten(hero: Save, build: Save, owed: number): Save };
const { freeUnheldMods } = (await import(game.skillModSave)) as { freeUnheldMods(save: Save, cls: string, held: string[]): number };
const { newPlayer } = (await import(game.player)) as { newPlayer(cls: string, view: unknown): Save };
const { drawingFrom, SimRandom } = (await import(game.simRandom)) as { drawingFrom<T>(draw: () => number, roll: () => T): T; SimRandom: new (seed: number) => { next(): number } };

describe("Akara's re-draft through the account object (HOR-7599)", () => {
  /**
   * Offline's re-draft (Game.redraftKept), step for step, each hand drawn from the seed the server gave the step that
   * drew it: the hero it writes is what the account object's must be.
   */
  function offlineRedraft(save: Save, cls: string, onRun: boolean, steps: Body[], seeds: number[]): Save {
    const target = redraftTarget(save, cls, onRun)!;
    const { hero, playing } = target;
    const build = redraftBuild(save, kitFor(cls), hero, playing);
    let owed: number = hero.run.redraft ?? 0;
    const world = { player: newPlayer(cls, {}), gold: 0 };
    const write = () => (target.onRun ? keepRun(save, redraftWritten(hero, build, owed)) : keepRedraft(save, cls, redraftWritten(hero, build, owed)));
    const done = () => {
      legitAgain(save);
      freeUnheldMods(save, cls, [...build.skills.map((s: Save) => s.id), ...Object.keys(build.passives)]);
      write();
      return save;
    };
    const passed = new Set<string>();
    const draw = (seed: number) => {
      const random = new SimRandom(seed);
      return drawingFrom(
        () => random.next(),
        () => redraftChoices(build, owed, playing, passed),
      );
    };
    let choices = draw(seeds[0]);
    if (!choices.length) return done();
    for (let i = 1; i < steps.length; i++) {
      const step = steps[i] as Body & { index: number };
      if (step.kind === 'redraftDone') return done();
      if (step.kind === 'redraftPick') {
        const { choice, levels } = choices[step.index];
        if (choice.type !== 'evolve') for (const other of choices) if (other.choice.type === 'evolve') passed.add(choiceKey(other.choice));
        owed -= applyRedraft(build, world, choice, levels).placed;
      } else if (step.kind === 'redraftReroll') build.rerolls--;
      else if (step.kind === 'redraftSkip') build.skips--;
      else {
        build.banishes--;
        build.banished.add(choiceKey(choices[step.index].choice));
      }
      write();
      choices = draw(seeds[i]);
      if (!choices.length) return done();
    }
    return save;
  }

  /**
   * A player whose online save is a hero banked at Normal's Baal, gold to pay Akara, and the copy the game follows the
   * server with: each applied action committed to it with the re-draft open as the last answer left it.
   */
  async function drafting() {
    seedRandom(7600);
    const save = SCENARIOS.find((s) => s.name === "a run banked as Normal's Baal fell")!.save();
    save.gold = 3_000_000;
    const p = await player();
    await p.load();
    const storage = p.server.accounts.objects.get(`${p.account.id}:softcore`)!.storage;
    storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(save));
    const copy: Save = JSON.parse(JSON.stringify(save));
    // The re-drafts open, by hero, as the game's copy follows them (sync.ts redrafts).
    const opens: Record<string, Save> = {};
    let version = 0;
    const act = async (actions: Body[]) => {
      const { status, body } = await p.act(version, actions);
      expect(status).toBe(200);
      for (const [i, { seed, stamp }] of body.applied.entries()) {
        const result = commit(copy, { ...actions[i], seed, stamp }, { ...ENV, redrafts: { ...opens } });
        expect(result.ok).toBe(true);
        const after = result.done?.redraft;
        if (after === null) delete opens[actions[i].cls as string];
        else if (after) opens[actions[i].cls as string] = after;
      }
      expect(body.hash).toBe(await saveHash(copy));
      version = body.version;
      return body;
    };
    /** `action` refused by the object with `error`, the save as it was, and the game's copy refusing it too. */
    const refused = async (action: Body, error: string) => {
      const before = await saveHash(copy);
      const { body } = await p.act(version, [action]);
      expect(body.refused).toEqual({ at: 0, error });
      expect(body.hash).toBe(before);
      expect(commit(structuredClone(copy), { ...action, seed: 1 }, { ...ENV, redrafts: { ...opens } }).ok).toBe(false);
    };
    const malformed = async (action: Record<string, unknown>) => {
      const { status, body } = await p.act(version, [action as Body]);
      expect([status, body.error]).toEqual([400, 'bad_action']);
    };
    const loaded = async () => (await p.load()) as { version: number; save: Save; hash: string; redrafts?: Record<string, Save> };
    return { p, copy, act, refused, malformed, loaded, open: (cls = CLS): Save | null => opens[cls] ?? null };
  }
  const evolutions = (hand: { choice: Save }[]) => hand.every(({ choice }) => choice.type === 'evolve');

  it("plays through from the server's seeds: the hero it leaves is offline's re-draft's, with the same seeds", async () => {
    const d = await drafting();
    await d.act([{ kind: 'akaraReset', cls: CLS }]);
    const before = structuredClone(d.copy);
    const steps: Body[] = [];
    const seeds: number[] = [];
    const take = async (body: Body) => {
      const answer = await d.act([body]);
      expect(answer.refused).toBeUndefined();
      steps.push(body);
      seeds.push(answer.applied[0].seed);
    };
    await take({ kind: 'redraftOpen', cls: CLS, onRun: true, bound: null });
    expect(d.open()?.hand.length).toBeGreaterThan(0);
    // A Reroll, a Skip and a Banish among its cards, then a card from each hand (or Done on a last one) till it's done.
    for (const kind of ['redraftReroll', 'redraftSkip', 'redraftBanish']) if (d.open()) await take({ kind, cls: CLS, ...(kind === 'redraftBanish' && { index: 0 }) });
    for (let n = 0; d.open() && n < 300; n++) {
      const hand = d.open()!.hand;
      await take(evolutions(hand) && n % 2 ? { kind: 'redraftDone', cls: CLS } : { kind: 'redraftPick', cls: CLS, index: n % hand.length });
    }
    expect(d.open()).toBeNull();
    expect(steps.length).toBeGreaterThan(5);
    expect(stableJson(offlineRedraft(before, CLS, true, steps, seeds))).toBe(stableJson(d.copy));
    // Nothing held open any more.
    expect((await d.loaded()).redrafts).toBeUndefined();
  });

  it("notes the hand it holds open with a run's ticket, so the run's replay starts her re-draft from it (HOR-9367)", async () => {
    const d = await drafting();
    await d.act([{ kind: 'akaraReset', cls: CLS }]);
    await d.act([{ kind: 'redraftOpen', cls: CLS, onRun: false, bound: null }]);
    const held = d.open();
    expect(held).toBeTruthy();
    // Her app closed on the cards; the next start takes a ticket with it still open.
    const loaded = await d.loaded();
    const started = await d.p.server.call('POST', '/v1/run/softcore/start', { headers: { ...d.p.auth, 'x-d2s-build': 'dev' }, body: { cls: CLS, kind: 'run', difficulty: 'normal', tier: null, data: 'abc123', version: loaded.version, hash: loaded.hash } });
    expect(started.status).toBe(200);
    const run = ((await started.json()) as { run: string }).run;
    const storage = d.p.server.accounts.objects.get(`${d.p.account.id}:softcore`)!.storage;
    const row = storage.db.prepare('SELECT redraft_held FROM runs WHERE id = ?').get(run) as { redraft_held: string | null };
    expect(JSON.parse(row.redraft_held!)).toEqual(held);
  });

  it("refuses a card not in the hand, a reroll past what's left, Done on a hand of cards, and anything else while it's open", async () => {
    const d = await drafting();
    await d.act([{ kind: 'akaraReset', cls: CLS }]);
    // None open: a card is refused.
    await d.refused({ kind: 'redraftPick', cls: CLS, index: 0 }, 'rule');
    await d.act([{ kind: 'redraftOpen', cls: CLS, onRun: true, bound: null }]);
    const hand = d.open()!.hand;
    await d.refused({ kind: 'redraftPick', cls: CLS, index: hand.length }, 'rule');
    await d.refused({ kind: 'redraftBanish', cls: CLS, index: 8 }, 'rule');
    if (!evolutions(hand)) await d.refused({ kind: 'redraftDone', cls: CLS }, 'rule');
    // Another hero's, and any other action while it's open: its screen is the game's whole screen.
    await d.refused({ kind: 'redraftPick', cls: 'necromancer', index: 0 }, 'rule');
    await d.refused({ kind: 'akaraSearch', cls: CLS }, 'busy');
    await d.refused({ kind: 'akaraReset', cls: CLS }, 'busy');
    // Its Rerolls spent, one more is refused; its Skips too.
    while (d.open() && d.open()!.rerolls > 0) await d.act([{ kind: 'redraftReroll', cls: CLS }]);
    expect(d.open()?.rerolls).toBe(0);
    await d.refused({ kind: 'redraftReroll', cls: CLS }, 'rule');
    while (d.open() && d.open()!.skips > 0) await d.act([{ kind: 'redraftSkip', cls: CLS }]);
    expect(d.open()?.skips).toBe(0);
    await d.refused({ kind: 'redraftSkip', cls: CLS }, 'rule');
    // Bodies the game never sends.
    await d.malformed({ kind: 'redraftPick', cls: CLS, index: -1 });
    await d.malformed({ kind: 'redraftPick', cls: CLS, index: 'first' });
    await d.malformed({ kind: 'redraftOpen', cls: CLS, onRun: true, bound: 'purgatory' });
    await d.malformed({ kind: 'redraftOpen', cls: CLS, onRun: 'yes', bound: null });
  });

  it('a reload mid re-draft resumes it: the load hands back the re-draft open, and a new copy goes on from its hand', async () => {
    const d = await drafting();
    await d.act([{ kind: 'akaraReset', cls: CLS }]);
    await d.act([{ kind: 'redraftOpen', cls: CLS, onRun: true, bound: null }]);
    await d.act([{ kind: 'redraftPick', cls: CLS, index: 0 }]);
    expect(d.open()).not.toBeNull();
    // The reloaded page: the server's save and the re-draft it holds open, the hand the same as before the reload.
    const loaded = await d.loaded();
    expect(stableJson(loaded.redrafts)).toBe(stableJson({ [CLS]: d.open() }));
    expect(loaded.hash).toBe(await saveHash(d.copy));
    // A new copy from the load goes on with the next card as the server does.
    const tab = { save: loaded.save, redrafts: loaded.redrafts };
    const answer = await d.act([{ kind: 'redraftPick', cls: CLS, index: 0 }]);
    const { seed, stamp } = answer.applied[0];
    const followed = commit(tab.save, { kind: 'redraftPick', cls: CLS, index: 0, seed, stamp }, { ...ENV, redrafts: tab.redrafts });
    expect(followed.ok).toBe(true);
    expect(await saveHash(tab.save)).toBe(answer.hash);
    expect(stableJson(followed.done?.redraft)).toBe(stableJson(d.open()));
    expect(stableJson((await d.loaded()).redrafts?.[CLS] ?? null)).toBe(stableJson(d.open()));
  });

  it('opened again over one open, it is that one: the same hand and the same Reroll, Skip and Banish left, nothing drawn', async () => {
    const d = await drafting();
    await d.act([{ kind: 'akaraReset', cls: CLS }]);
    await d.act([{ kind: 'redraftOpen', cls: CLS, onRun: true, bound: null }]);
    // A Reroll spent, so a fresh re-draft's counts would differ from these.
    await d.act([{ kind: 'redraftReroll', cls: CLS }]);
    const before = stableJson(d.open());
    const again = await d.act([{ kind: 'redraftOpen', cls: CLS, onRun: true, bound: null }]);
    expect(again.refused).toBeUndefined();
    expect(stableJson(d.open())).toBe(before);
    // The object holds the same: closing and opening again never draws a new hand, a free reroll online.
    expect(stableJson((await d.loaded()).redrafts?.[CLS])).toBe(before);
    for (let i = 0; i < 3; i++) await d.act([{ kind: 'redraftOpen', cls: CLS, onRun: false, bound: 'hell' }]);
    expect(stableJson(d.open())).toBe(before);
    expect(stableJson((await d.loaded()).redrafts?.[CLS])).toBe(before);
  });

  it("blocks its own hero alone: another class buys, moves and sells as ever while it's open", async () => {
    const d = await drafting();
    const other = 'necromancer';
    await d.act([{ kind: 'akaraReset', cls: CLS }]);
    await d.act([{ kind: 'redraftOpen', cls: CLS, onRun: true, bound: null }]);
    expect(d.open()).not.toBeNull();
    // Her own actions are held back.
    await d.refused({ kind: 'shopShown', cls: CLS, stock: true, imbue: false, gamble: false, akara: false }, 'busy');
    // The other hero's camp: Charsi's stock rolled, an item bought, stashed, taken back, sold.
    expect((await d.act([{ kind: 'shopShown', cls: other, stock: true, imbue: false, gamble: false, akara: false }])).refused).toBeUndefined();
    const ware = (d.copy.stockByClass[other] as Save[])[0];
    expect((await d.act([{ kind: 'buyStock', cls: other, item: ware.id }])).refused).toBeUndefined();
    expect(gridItems(d.copy, other, 'inventory').map((it: Save) => it.id)).toContain(ware.id);
    expect((await d.act([{ kind: 'toStash', cls: other, item: ware.id, page: 'personal' }])).refused).toBeUndefined();
    expect(gridItems(d.copy, other, 'personal').map((it: Save) => it.id)).toContain(ware.id);
    expect((await d.act([{ kind: 'fromStash', cls: other, item: ware.id }])).refused).toBeUndefined();
    expect(gridItems(d.copy, other, 'inventory').map((it: Save) => it.id)).toContain(ware.id);
    // In the hand, his: the hand's own actions on it go on.
    const carried = gridItems(d.copy, other, 'inventory').find((it: Save) => it.id === ware.id)!;
    expect((await d.act([{ kind: 'pickUp', cls: other, item: ware.id, from: { grid: 'inventory', ...carried.at } }])).refused).toBeUndefined();
    expect(d.copy.cursor?.cls).toBe(other);
    expect((await d.act([{ kind: 'putBack' }])).refused).toBeUndefined();
    const gold = d.copy.gold;
    expect((await d.act([{ kind: 'sell', cls: other, item: ware.id }])).refused).toBeUndefined();
    expect(d.copy.gold).toBeGreaterThan(gold);
    // Her re-draft is as it was, and goes on.
    expect((await d.act([{ kind: 'redraftPick', cls: CLS, index: 0 }])).refused).toBeUndefined();
  });

  it("Akara's stats-only reset (HOR-8314): an honest one accepted and followed to the byte; a forged one gives back no more than she placed", async () => {
    const d = await drafting();
    // Her bank given four attribute cards on Strength, twenty points placed: what the stats-only reset has to give.
    const bank = () => d.copy.heroes[CLS].kept as Save;
    bank().build.history.push(...Array.from({ length: 4 }, () => 'attribute:strength'));
    bank().build.attributes.strength += 20;
    const storage = d.p.server.accounts.objects.get(`${d.p.account.id}:softcore`)!.storage;
    storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(d.copy));
    expect(placedPoints(bank())).toBe(20);
    const strength = bank().build.attributes.strength as number;
    const unspent = (bank().build.unspent ?? 0) as number;
    const resets = stableJson(d.copy.resets ?? null);
    // The honest reset: the server's save and the game's copy the same, each hash checked (d.act), her points back,
    // a free reset of hers taken, as the re-draft takes one, and her skills and passives kept.
    const skills = stableJson([bank().build.skills, bank().build.passives]);
    const honest = await d.act([{ kind: 'akaraStats', cls: CLS }]);
    expect(honest.refused).toBeUndefined();
    expect(placedPoints(bank())).toBe(0);
    expect(bank().build.unspent).toBe(unspent + 20);
    expect(bank().build.attributes.strength).toBe(strength - 20);
    expect(stableJson([bank().build.skills, bank().build.passives])).toBe(skills);
    expect(stableJson(d.copy.resets ?? null)).not.toBe(resets);
    expect((await d.loaded()).hash).toBe(await saveHash(d.copy));
    // Forged: asking for more in the body changes nothing (the object reads its class alone), and with nothing placed
    // since, it's refused as having nothing to give back.
    await d.refused({ kind: 'akaraStats', cls: CLS, points: 9999, unspent: 9999 }, 'nothing');
    // More points than it gave back can't be placed: the camp's "+" stops at what's unspent, then is refused.
    const placed = await d.act([{ kind: 'spendPoints', cls: CLS, attribute: 'vitality', n: 1000 }]);
    expect(placed.refused).toBeUndefined();
    expect(bank().build.unspent).toBeUndefined();
    expect(placedPoints(bank())).toBe(unspent + 20);
    await d.refused({ kind: 'spendPoints', cls: CLS, attribute: 'vitality', n: 1 }, 'rule');
    // Bodies the game never sends.
    await d.malformed({ kind: 'akaraStats', cls: 'nobody' });
    await d.malformed({ kind: 'akaraStats' });
  });

  it("holds back the hand's own actions on an item her hero holds, as hers", async () => {
    const d = await drafting();
    const item = rollBase('Cap', 'magic', 3, 3, CLS);
    stow(gridItems(d.copy, CLS, 'inventory'), [item], INVENTORY);
    const storage = d.p.server.accounts.objects.get(`${d.p.account.id}:softcore`)!.storage;
    storage.db.prepare('UPDATE save SET data = ? WHERE one = 1').run(JSON.stringify(d.copy));
    await d.act([{ kind: 'akaraReset', cls: CLS }]);
    // Her item in the hand before her re-draft opens.
    await d.act([{ kind: 'pickUp', cls: CLS, item: item.id, from: { grid: 'inventory', ...item.at } }]);
    await d.act([{ kind: 'redraftOpen', cls: CLS, onRun: true, bound: null }]);
    expect(d.copy.cursor?.cls).toBe(CLS);
    await d.refused({ kind: 'putBack' }, 'busy');
    await d.refused({ kind: 'sellHeld' }, 'busy');
    await d.refused({ kind: 'discardHeld' }, 'busy');
  });
});
