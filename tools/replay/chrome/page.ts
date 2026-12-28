// A refused run's replay in a real browser (HOR-8019): play.ts's replayJob, unchanged, in the page the game loads in
// (chrome/boot.ts in boot.ts's place), its job fetched from `?job=` (a path the dev server serves). Its verdict goes on
// window.__verdict for the driver (chrome/run.ts), and so does an error.
const w = window as unknown as { process?: unknown; __verdict?: unknown; __replayError?: string; __replayInBrowser?: boolean };
// play.ts's word that its page is a browser's: the address isn't set to a plain one (that would navigate away).
w.__replayInBrowser = true;
// Node's `process` as play.ts reads it: its switches, its clock and its memory.
w.process = {
  env: { D2S_REPLAY_ANY_BUILD: '1' },
  hrtime: { bigint: () => BigInt(Math.round(performance.now() * 1e6)) },
  resourceUsage: () => ({ maxRSS: 0 }),
};
// And its Buffer, base64 alone (play.ts fromBase64: a batch's turns).
(window as unknown as { Buffer?: unknown }).Buffer = {
  from: (text: string, encoding: string) => {
    if (encoding !== 'base64') throw new Error(`no ${encoding} Buffer in the replay page`);
    return Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
  },
};
const url = new URL(location.href).searchParams.get('job');
try {
  if (!url) throw new Error('no ?job=');
  const job = await (await fetch(url)).json();
  const { replayJob } = await import('../play.ts');
  // The game's modules at the very URLs its own imports take: a dynamic import Vite rewrites gets `?import` on it, a
  // second copy of the module (the save's store set on one, the game reading the other).
  const load = new Function('path', 'return import(path)') as (path: string) => Promise<any>;
  w.__verdict = await replayJob({ load } as never, job);
} catch (e) {
  w.__replayError = String((e as Error)?.stack ?? e);
}
