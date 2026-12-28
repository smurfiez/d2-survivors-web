// HOR-7956: on the beta, re-drafting at Akara froze the camp for heroes who had read Cain's Tomes or Books. Her reset
// gives them back to Cain (cainRewards.ts returnChoices), and his hand-over makes them new items, a roll online that
// waits for the server's seed. The re-draft's open, sent while it waited, was answered 'pending' and its handler never
// ran again (sync.ts act): Akara's menu gone, no hand shown, the camp held still till a reload. Akara's reset now opens
// the re-draft once the hand-over is in, as a Token's does (Game.ts handBackThenRedraft, useToken).
// Game's own methods on a stand-in for the rest of it (as tests/campRanksShown.test.ts), against the account object
// and the game's copy following it (as sync.test.ts), in Node on fakes.ts.
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { saveHash } from '../src/saveHash.ts';
import { signIn, testServer } from './fakes.ts';

type Save = Record<string, any>;
type Body = { kind: string } & Record<string, unknown>;
type Result = { ok: true; done: Record<string, any> } | { ok: false; error: string };
interface Sync {
  act(body: Body, env?: unknown, again?: () => void): Result;
  flush(): Promise<void>;
  redrafts: Record<string, unknown>;
  busy: boolean;
}
interface Row {
  label: string;
  disabled?: boolean;
  run: () => void;
}

// The game's own code, by names the type-check doesn't follow (fakes.ts says why).
const game = {
  sync: '../../src/game/online/sync.ts',
  api: '../../src/game/online/api.ts',
  scenarios: '../../tests/saveScenarios.ts',
  random: '../../tests/random.ts',
  classes: '../../src/game/classes/index.ts',
  Game: '../../src/game/Game.ts',
};
const { OnlineSync } = (await import(game.sync)) as { OnlineSync: new (client: unknown, mode: string, save: Save, version: number, hooks: unknown) => Sync };
const { OnlineClient } = (await import(game.api)) as {
  OnlineClient: new (transport: unknown) => { load(mode: string): Promise<{ body: { version: number; save: Save; hash: string } }> };
};
const { CLS, SCENARIOS } = (await import(game.scenarios)) as { CLS: string; SCENARIOS: { name: string; save(): Save }[] };
const { seedRandom } = (await import(game.random)) as { seedRandom(seed: number): void };
const { kitFor } = (await import(game.classes)) as { kitFor(cls: string): Save };

let Game: { prototype: object };

beforeAll(async () => {
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('location', new URL('https://d2survivors.example/play/'));
  const el = () => ({ style: {}, classList: { add() {}, remove() {}, toggle() {} }, appendChild() {}, addEventListener() {}, setAttribute() {} });
  vi.stubGlobal('document', { getElementById: () => null, createElement: el, body: el(), documentElement: el(), addEventListener() {}, querySelector: () => null, fonts: { add() {} } });
  ({ Game } = (await import(game.Game)) as { Game: { prototype: object } });
});

/**
 * A player whose online save is a hero banked at Normal's Baal who read the Book of Skill (One Tree's, on her first
 * tree), with gold to pay Akara, and the game's copy following the server.
 */
async function reader() {
  seedRandom(7956);
  const save = SCENARIOS.find((s) => s.name === "a run banked as Normal's Baal fell")!.save();
  save.gold = 3_000_000;
  save.cain = { ...save.cain, quests: { ...save.cain?.quests, [CLS]: { ...save.cain?.quests?.[CLS], N6: '1' } } };
  const server = testServer();
  const { body } = await signIn(server, 'drafter@example.com', { session: 'bearer' });
  const token = body.session.token!;
  const transport = {
    async call(method: string, path: string, payload?: unknown) {
      const answer = await server.call(method, path, { headers: { authorization: `Bearer ${token}`, 'x-d2s-build': 'dev' }, ...(payload !== undefined && { body: payload }) });
      return { status: answer.status, body: (await answer.json()) as Record<string, any> };
    },
  };
  const client = new OnlineClient(transport);
  await client.load('softcore');
  server.accounts.objects.get(`${body.account.id}:softcore`)!.storage.db.prepare('UPDATE save SET data = ?, version = 0 WHERE one = 1').run(JSON.stringify(save));
  const loaded = await client.load('softcore');
  const hooks = { reset: vi.fn(), changed: vi.fn(), trouble: vi.fn() };
  const sync = new OnlineSync(client, 'softcore', loaded.body.save, loaded.body.version, hooks);
  return { sync, save: loaded.body.save, client, hooks };
}

/**
 * Akara's menu on a stand-in for the camp's Game, each action through the game's copy as Game.act sends it online, the
 * re-draft's open counted where redraftKept would send it (redraftOnline).
 */
function campOf(save: Save, sync: Sync) {
  let rows: Row[] = [];
  const opened: Result[] = [];
  const stand = Object.create(Game.prototype) as Record<string, any>;
  const openRedraft = () => {
    const r = sync.act({ kind: 'redraftOpen', cls: CLS, onRun: true, bound: null }, {}, openRedraft);
    opened.push(r);
  };
  Object.assign(stand, {
    save,
    kit: kitFor(CLS),
    camp: { view: { npc: () => ({}) } },
    hud: { hideNpcMenu() {}, banner() {} },
    showCampMenu: (_id: string, shown: Row[]) => (rows = shown),
    act: (body: Body, again?: () => void) => sync.act(body, {}, again),
    redraftKept: () => openRedraft(),
  });
  stand.openAkara();
  return { rows: () => rows, opened };
}

describe("Akara's reset online, for a hero who read Cain's Book (HOR-7956)", () => {
  it('opens the re-draft once the Book is handed back, and the server holds the same hero with it open', async () => {
    const { sync, save, client, hooks } = await reader();
    const camp = campOf(save, sync);
    const reset = () => camp.rows().find((row) => row.label === 'Re-draft your skills' && !row.disabled)!;
    // Armed, then taken (the second click).
    reset().run();
    reset().run();
    for (let i = 0; i < 8 && sync.busy; i++) await sync.flush();
    // The re-draft opened, its first hand drawn from the server's seed: no open was left 'pending' with nobody to run it.
    expect(camp.opened.at(-1)?.ok).toBe(true);
    expect(sync.redrafts[CLS]).toBeTruthy();
    // The Book is back in her bag, on the server too, and the copy is the server's save.
    expect(save.inventoryByClass[CLS].some((item: { quest?: string }) => item.quest === 'N6')).toBe(true);
    const held = await client.load('softcore');
    expect(held.body.save.inventoryByClass[CLS]).toEqual(save.inventoryByClass[CLS]);
    expect(await saveHash(save)).toBe(held.body.hash);
    expect(hooks.reset).not.toHaveBeenCalled();
  });

  it('offline, the same reset hands the Book back and opens the re-draft at once: nothing waits there', async () => {
    const { save } = await reader();
    let redrafts = 0;
    const stand = Object.create(Game.prototype) as Record<string, any>;
    let rows: Row[] = [];
    Object.assign(stand, {
      save,
      kit: kitFor(CLS),
      camp: { view: { npc: () => ({}) } },
      hud: { hideNpcMenu() {}, banner() {} },
      showCampMenu: (_id: string, shown: Row[]) => (rows = shown),
      afterGear() {},
      redraftKept: () => redrafts++,
    });
    stand.openAkara();
    const reset = () => rows.find((row) => row.label === 'Re-draft your skills' && !row.disabled)!;
    reset().run();
    reset().run();
    expect(redrafts).toBe(1);
    expect(save.inventoryByClass[CLS].some((item: { quest?: string }) => item.quest === 'N6')).toBe(true);
  });
});
