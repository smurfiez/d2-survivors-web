// HOR-9065: Larzuk's Essence lifted off its count beside the keys (HOR-8315's `liftEssence`) mid-run went through no
// command door: on the page and the server it came into her hand and socketed the item it was put down on, while the
// replay, never told, had nothing in hand, put nothing down, and kept the item without its socket. A player's honest
// Siege clear (3 Dec, rExampleRun000108, HOR-8849) socketed Eschuta's Temper so, put a Searing Jewel in it and wore it;
// her replay's Orb had no socket, the jewel swapped places with it instead, her pick-up of it found nothing, and the run
// was refused at act 4's end ("the world's checksum differs from batch 16's", every field of her gear). Lifted through the
// door, the command names the stack in the count (`save.essences`), which the door's item index finds again.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import type { CharacterActions } from '../src/game/character.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { SCREEN_CALLS, type Command } from '../src/game/commands.ts';
import { essenceCount, intoCount } from '../src/game/essences.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { ESSENCE, makeEssence, rollBase, type Item } from '../src/game/items.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { readAction } from '../src/game/online/actionCheck.ts';
import { commit, type ActionBody } from '../src/game/saveActions.ts';
import { stableJson } from '../online/src/saveHash.ts';
import { seedRandom } from './random.ts';

const TABLES = existsSync('public/d2/itemstats.json') ? (JSON.parse(readFileSync('public/d2/itemstats.json', 'utf8')) as ItemStatData) : null;
const CLS: ClassName = 'sorceress';

type Bare = Record<string, unknown> & {
  gearActions: (cls: ClassName, refresh: () => void, stash?: boolean) => CharacterActions & { liftEssence: (stack: Item) => void };
  logged: <T extends object>(screen: 'gear', actions: T) => T;
  replayCommand: (c: Command) => unknown;
};
let Game: { prototype: object };

beforeAll(async () => {
  (globalThis as Record<string, unknown>).window ??= globalThis;
  ({ Game } = await import('../src/game/Game.ts'));
  useItemStats(TABLES);
});
afterAll(() => useItemStats(null));

/** A save action as the server applied it (replays.ts noteAction): its key, seed and time, for a replay's Game.replaySeeds. */
interface Applied {
  key: string;
  seed: number;
  stamp: number;
}

/**
 * A bare Game in a run at an act's smith (Fara's), the gear screen's actions through the command door. The player's
 * page commits each save action as the server does (online/src/account.ts act: the next seed, the call's time) and notes
 * it in `applied`; `replaying` is a replay's page instead (tools/replay/play.ts), its actions applied with those seeds
 * (Game.replaySeeds) as it presses the logged commands.
 */
function atSmith(save: Save, replaying: Applied[] | null) {
  const commands: Command[] = [];
  const game = Object.create(Game.prototype) as Bare;
  const say = () => {};
  Object.assign(game, {
    save,
    camp: null,
    stateNow: 'town',
    trade: { cls: CLS, smith: 'fara', back: () => {} },
    forgeUp: false,
    anvil: null,
    // Another class's hero in the field, so no world is re-dressed (gearCommands.test.ts).
    world: { player: { cls: 'barbarian' }, pickups: [], time: 0 },
    inputLog: replaying ? null : { command: (c: Command) => void commands.push(c) },
    replaySeeds: replaying ? [...replaying] : null,
    passOver: { at: -1, commands: [] },
    loggedInReplay: null,
    hud: { banner: say, note: say, refuse: say, charLine: say, revealCharms: () => true },
    refilter: () => {},
  });
  const applied: Applied[] = [];
  if (!replaying) {
    let seed = 100;
    let stamp = 1_796_317_136_596;
    game.act = (body: ActionBody) => {
      const read = readAction(body)!;
      const result = commit(save, { ...read, seed: ++seed, stamp: (stamp += 350) });
      if (result.ok) applied.push({ key: stableJson(read), seed, stamp });
      return result;
    };
  }
  const actions = game.logged('gear', game.gearActions(CLS, () => {}, true));
  return { game, actions, commands, applied };
}

/** Her save with three of Larzuk's Essences in the count and a rare Mage Plate (no sockets) in her bag at (3,0). */
function withPlate(): Save {
  seedRandom(9065);
  const save = loadSave(CLS);
  intoCount(save, { ...makeEssence(60, 3, ESSENCE), id: 'larzuk0essence01' });
  const plate: Item = { ...rollBase('Mage Plate', 'rare', 60, 90), id: 'mage0plate000001', at: { x: 3, y: 0 } };
  delete plate.sockets;
  save.inventoryByClass[CLS] = [plate];
  return save;
}

const plateOf = (save: Save) => save.inventoryByClass[CLS]!.find((item) => item.id === 'mage0plate000001')!;

describe("Larzuk's Essence lifted off its count mid-run is the run's, and its replay sockets the item too (HOR-9065)", () => {
  test('the gear screen logs the lift beside its pick-ups and put-downs', () => {
    expect(SCREEN_CALLS.gear).toContain('liftEssence');
  });

  test.skipIf(!TABLES)("lifted, then put down on her plate: socketed on the page and in its replay alike, one essence spent", () => {
    const page = withPlate();
    const replay = JSON.parse(JSON.stringify(page)) as Save;
    const player = atSmith(page, null);
    const stack = page.essences![0];
    player.actions.liftEssence(stack);
    expect(page.cursor).toMatchObject({ from: { essences: true }, use: true });
    player.actions.putDown('inventory', { x: 3, y: 0 });
    expect(plateOf(page).sockets).toBeGreaterThan(0);
    expect(essenceCount(page, ESSENCE)).toBe(2);
    expect(player.commands.map((c) => ('screen' in c ? `${c.screen}.${c.call}` : c.game))).toEqual(['gear.liftEssence', 'gear.putDown']);

    // The replay presses the log on its own page from the same start: the stack named again in the count, lifted, and
    // the plate socketed as on the page (unlogged, its hand was empty and the plate kept no socket).
    const again = atSmith(replay, player.applied);
    for (const c of player.commands) again.game.replayCommand(JSON.parse(JSON.stringify(c)) as Command);
    expect(plateOf(replay).sockets).toBe(plateOf(page).sockets);
    expect(essenceCount(replay, ESSENCE)).toBe(2);
    expect(replay.cursor).toBeUndefined();
  });

  // The two such runs a sample of live's refusals since 30 Nov held (HOR-8849)
  // socketed worn gear instead, a helm and a shield: the lift, then `wear` onto its slot.
  test.skipIf(!TABLES)('lifted, then put on her worn plate: socketed on the page and in its replay alike', () => {
    const page = withPlate();
    const worn = plateOf(page);
    delete worn.at;
    page.inventoryByClass[CLS] = [];
    page.equippedByClass[CLS] = { body: worn };
    const replay = JSON.parse(JSON.stringify(page)) as Save;
    const player = atSmith(page, null);
    player.actions.liftEssence(page.essences![0]);
    player.actions.wear('body');
    expect(page.equippedByClass[CLS]!.body!.sockets).toBeGreaterThan(0);
    expect(essenceCount(page, ESSENCE)).toBe(2);
    expect(player.commands.map((c) => ('screen' in c ? `${c.screen}.${c.call}` : c.game))).toEqual(['gear.liftEssence', 'gear.wear']);

    const again = atSmith(replay, player.applied);
    for (const c of player.commands) again.game.replayCommand(JSON.parse(JSON.stringify(c)) as Command);
    expect(replay.equippedByClass[CLS]!.body!.sockets).toBe(page.equippedByClass[CLS]!.body!.sockets);
    expect(essenceCount(replay, ESSENCE)).toBe(2);
    expect(replay.cursor).toBeUndefined();
  });
});
