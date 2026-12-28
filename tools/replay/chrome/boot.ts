// The replay's page in a real browser (HOR-8019, chrome/README in replay.md "A replay in Chrome"): what
// tools/harness/headless/boot.ts does for play.ts in Node, done in the page the game loads in. play.ts imports this in
// boot.ts's place (chrome/vite.config.ts's alias): its storage, the seed's hook and its `before` (the online page's save
// held in memory) go in, its query becomes this page's address, and the game is built by main.ts itself, drawn and timed
// by the browser. Nothing here plays: it hands play.ts the page.
import type { BootOptions, Booted, Loader } from '../../harness/headless/boot.ts';

export type { Booted, Loader };

export async function boot(l: Loader, { query, seed, storage = {}, before }: BootOptions): Promise<Booted> {
  const started = Date.now();
  // The page's address as the job's first act says (its view, field and lockstep): read by the game's modules as they load.
  // And `camp`: a page a tool drives opens on the title otherwise (camp.ts campChosen), where Node's harness page opens
  // the camp as a player's reload does.
  history.replaceState(null, '', `${location.pathname}${query}${query.includes('?') ? '&' : '?'}camp`);
  for (const [key, text] of Object.entries(storage)) {
    localStorage.setItem(key, text);
    sessionStorage.setItem(key, text);
  }
  const { seedRuns } = await l.load('/tools/harness/seed.ts');
  if (seed !== null) seedRuns(seed, 0, null, false);
  if (before) await before(l.load);
  // The game as a player's page builds it.
  await l.load('/src/main.ts');
  const g = globalThis as { game?: { state?: string } };
  return {
    page: {
      evaluate: async (expression: string) => (0, eval)(expression),
      driver: async () => {
        throw new Error('no bot drives a replay');
      },
      sleep: (ms: number) => new Promise<void>((done) => setTimeout(done, ms)),
    },
    // The browser's own clock plays it: nothing to pump.
    play: (work) => work(),
    bootSeconds: Math.round((Date.now() - started) / 100) / 10,
    step: () => `the game ${g.game ? `in '${g.game.state}'` : 'not built yet'}`,
  };
}

/** The game standing in its camp (boot.ts waitForCamp's, on the browser's clock): a minute at most. */
export async function waitForCamp(_l: Loader, booted: Booted, what: string) {
  const g = globalThis as { game?: { camp?: unknown; state?: string } };
  for (const since = Date.now(); Date.now() - since < 60_000; await booted.page.sleep(100)) if (g.game?.camp && g.game.state === 'camp') return;
  throw new Error(`${what} (${booted.step()})`);
}

/** boot.ts's BootError, for play.ts's imports. */
export class BootError extends Error {
  override name = 'BootError';
}
