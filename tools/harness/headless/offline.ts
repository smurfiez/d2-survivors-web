/**
 * PLAY OFFLINE calls no server (HOR-7493): an offline session played in Node (boot.ts) with every request the page
 * makes recorded, and refused unless it's one of the game's own files. The session plays as a player's page would:
 * no play parameter in its address and a dev build's sends turned on (leaderboardSend.ts DEV_FLAG), the conditions on
 * which the old leaderboard's calls went. On it:
 *
 * - D2's main menu, as the page opens, then PLAY OFFLINE's way into the camp (Game.enterCamp);
 * - the camp opens, with an item of hers Forge-tempered worn and a try's price held on it (what the old service synced);
 * - a Forge try at Charsi's anvil, and an item moved to the stash and back;
 * - a run left by SAVE AND EXIT, then CONTINUE;
 * - a run played till she dies (her life taken: the game's own death after it);
 * - in Hardcore (--mode hardcore), the same, with her life record's check-ins, acts and death (the old service's calls).
 * A Terror tier's checkpoints and its death's call aren't played: a tier needs a hero kept from Hell's Baal. Their code
 * is gone with the rest (Game.ts sendCheck, climbDeath).
 *
 *   node tools/harness/headless/offline.ts [--mode softcore|hardcore] [--class sorceress] [--json]
 *
 * Exits 1 on any request but the game's own: the page's own origin, under d2/ (D2's art and data) or the build's
 * static files (ownFile.ts STATIC). Prints each request made. Needs public/d2 (the extraction). Runs as
 * tests/offlineNoServer.test.ts in `npx vitest run`.
 */
import { fileURLToPath } from 'node:url';
import { boot, loader } from './boot.ts';
import { ownFile } from './ownFile.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const root = fileURLToPath(new URL('../../..', import.meta.url));
const mode = opt('mode', 'softcore') === 'hardcore' ? 'hardcore' : 'softcore';
const cls = opt('class', 'sorceress');

/** Every request the page made: what, how, and whether it's the game's own. */
const made: { how: string; url: string; own: boolean }[] = [];
const steps: string[] = [];

const g = globalThis as any;
const l = await loader(root);
const booted = await boot(l, {
  query: '',
  seed: 1,
  storage: {
    // A dev build sends only with this (leaderboardSend.ts DEV_FLAG): on, so the old leaderboard's calls would go.
    'd2s:leaderboard-dev': '1',
  },
  before: async (load) => {
    const { fixMode } = await load('/src/game/saveMode.ts');
    fixMode(mode);
    // Every way out of the page, recorded.
    const fetchNow = g.fetch;
    g.fetch = async (input: any, init?: RequestInit) => {
      const href = typeof input === 'string' ? input : (input?.href ?? input?.url);
      const url = new URL(href, g.location.href);
      made.push({ how: init?.method ?? 'GET', url: url.href, own: ownFile(url, g.location.origin) });
      return fetchNow(input, init);
    };
    g.navigator.sendBeacon = (url: string) => {
      made.push({ how: 'BEACON', url: String(url), own: false });
      return true;
    };
    g.XMLHttpRequest = class {
      open(how: string, url: string) {
        made.push({ how: `XHR ${how}`, url: String(url), own: false });
      }
      send() {}
      setRequestHeader() {}
      addEventListener() {}
    };
    g.WebSocket = class {
      constructor(url: string) {
        made.push({ how: 'WS', url: String(url), own: false });
      }
    };
  },
});

await booted.play(async () => {
  const page = booted.page;
  const until = async (what: string, ok: () => boolean, most = 2400) => {
    for (let i = 0; !ok(); i++) {
      if (i > most) throw new Error(`${what} never came`);
      await page.sleep(250);
    }
  };
  // The page opens on D2's main menu: what it asks for there, then PLAY OFFLINE's way into the camp.
  await until('the main menu', () => g.game?.state === 'select' || g.game?.state === 'camp');
  const game = g.game;
  const menuState = game.state;
  await page.sleep(5_000);
  /**
   * `seconds` of a run played as the harness's driver plays it (driver.ts): its ticks stepped (Game.update), a level-up
   * taking its first card, a loading or a travel waited out on the clock. Stops early once `done` says so.
   */
  const playFor = async (seconds: number, done: () => boolean = () => false) => {
    const end = (game.world?.time ?? 0) + seconds;
    for (let waits = 0; !done() && (game.world?.time ?? 0) < end; ) {
      if (game.state === 'dead' || game.state === 'camp' || game.state === 'select') return;
      if (game.state === 'levelUp') {
        document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }));
        await page.sleep(5);
        continue;
      }
      if (game.state !== 'playing' || !game.world.monsters.settled || game.world.monsters.loading) {
        if (++waits > 6000) throw new Error(`the run never played (${game.state})`);
        await page.sleep(50);
        continue;
      }
      for (let i = 0; i < 15 && game.state === 'playing' && !done(); i++) game.update(1 / 30);
      await page.sleep(5);
    }
  };
  const { kitFor } = await l.load('/src/game/classes/index.ts');
  const kit = kitFor(cls)!;
  if (game.state !== 'camp') {
    await game.enterCamp(kit);
    await until('the camp', () => game.state === 'camp');
  }
  const items = await l.load('/src/game/items.ts');
  const { writeSave } = await l.load('/src/game/meta.ts');
  steps.push(`the main menu (${menuState}), then the camp, ${mode}`);

  // Her gear, a piece of it Forge-tempered and a try's price held on it; essences to pay a try.
  const hand = g.__hand;
  if (hand?.wearKit) hand.wearKit('typical');
  const save = game.save;
  const worn = Object.values(save.equippedByClass?.[cls] ?? {}).filter(Boolean) as any[];
  const anvil = worn.find((item) => item.rarity === 'rare' || item.rarity === 'unique' || item.rarity === 'set') ?? worn[0];
  if (anvil) {
    // One a temper takes (a magic item can't be tempered): so the try rolls, where the old service rolled it.
    if (anvil.rarity === 'magic' || anvil.rarity === 'normal') anvil.rarity = 'rare';
    anvil.forge = { ...(anvil.forge ?? {}), t: { ...(anvil.forge?.t ?? {}) } };
    anvil.forgeHeld = 1;
  }
  save.inventoryByClass[cls] = [...(save.inventoryByClass[cls] ?? []), { ...items.makeEssence(40, 20, items.TERROR_ESSENCE), at: { x: 0, y: 0 } }];
  writeSave(save);

  // The camp again: what an old page synced with the service as it opened.
  await game.enterCamp(kit);
  await until('the camp again', () => game.state === 'camp');
  steps.push('the camp opened again, its Forge settled');

  // A Forge try at the anvil, and an item to the stash and back.
  if (anvil && typeof game.forgeTry === 'function') {
    game.anvil = anvil.id;
    const said = await game.forgeTry(cls, 30, 'temper', () => {});
    steps.push(`a Forge try: ${said?.text ?? 'nothing said'}`);
  }
  const carried = (save.inventoryByClass[cls] ?? []).find((item: any) => item.type !== 'essence');
  if (carried) {
    game.act({ kind: 'toStash', cls, item: carried.id, page: cls });
    game.act({ kind: 'fromStash', cls, item: carried.id });
    steps.push('an item to the stash and back');
  }

  // A run left by SAVE AND EXIT, then CONTINUE.
  game.startAt(kit, { kind: 'new', difficulty: 'normal' });
  await until('a run', () => game.state === 'playing');
  await playFor(20);
  /** SAVE AND EXIT GAME from the Esc menu, and its popup's own way out (Game.ts saveAndExit pressed again). */
  const saveAndExit = () => {
    game.state = 'paused';
    game.saveAndExit();
    game.saveAndExit();
  };
  saveAndExit();
  await until('the run left by SAVE AND EXIT', () => game.state !== 'playing');
  steps.push(`a run of ${Math.round(game.world?.time ?? 0)} s left by SAVE AND EXIT (${game.state})`);
  if (typeof game.continueRun === 'function') {
    game.continueRun(kit);
    await until('the run continued', () => game.state === 'playing');
    await playFor(10);
    saveAndExit();
    await until('the continued run left', () => game.state !== 'playing');
    steps.push(`CONTINUE, and left again (${game.state})`);
  }

  // A run standing till she dies: a death (in Hardcore her life record's death, and her grave).
  if (game.state !== 'camp') {
    await game.enterCamp(kit);
    await until('the camp before the last run', () => game.state === 'camp');
  }
  game.startAt(kit, { kind: 'new', difficulty: 'normal' });
  await until('the last run', () => game.state === 'playing');
  await playFor(20);
  // Her life gone, as a blow takes it: the game's own death (Game.onLifeGone), each revive she has spent first.
  await playFor(60, () => {
    if (game.state === 'playing') game.world.player.life = 0;
    return game.state === 'dead';
  });
  await until('her death', () => game.state === 'dead', 40);
  await page.sleep(5_000);
  steps.push(`a run: she fell (${game.save.mode === 'hc' ? 'for good, ' + (game.save.fallen?.length ?? 0) + ' fallen' : 'softcore'})`);
});

const foreign = made.filter((m) => !m.own);
const out = { mode, cls, steps, requests: made.length, own: made.length - foreign.length, foreign };
if (args.includes('--json')) process.stdout.write(`${JSON.stringify(out)}\n`);
else {
  for (const step of steps) console.log(`  ${step}`);
  console.log(`${made.length} requests, ${foreign.length} not the game's own`);
  for (const f of foreign) console.log(`  ${f.how} ${f.url}`);
}
process.exit(foreign.length ? 1 : 0);
