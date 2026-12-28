/**
 * Which game data a local replay plays on (HOR-8134). A job names the data its run was played on (`job.data`, the
 * game data's hash, dataHash.ts), and the box plays it on the sim pack of that hash alone (service.ts publicFor). A
 * local replay played it on whatever this checkout had extracted: on 16 Nov every one of a night's replays ran on the
 * main checkout's extraction (3fc8786123beafe5) while the beta's runs were played on 7196fe865935ef00, and a run the
 * box proved parted locally at its tenth batch, the data's doing and not the code's. So bench.ts and chrome/run.ts stop
 * before a job whose data isn't the pack's, naming both, and `D2S_SIM_PACK` plays on a sim pack file (the box's own,
 * `sim/<hash>.pack.gz` in the tables bucket, fetched read-only) in place of this checkout's extraction.
 */
import { readFileSync } from 'node:fs';
import { decodeBundle, type Bundle } from './format.ts';

/**
 * The sim pack a local replay plays on: `D2S_SIM_PACK`'s file where it's set, else `here()`, this checkout's
 * extraction's (bench.ts hands in bundle.ts makePack: this module imports nothing of bundle.ts's, so a test reaches it
 * alone).
 */
export function localPack(here: () => Bundle, env: NodeJS.ProcessEnv = process.env): Bundle {
  if (!env.D2S_SIM_PACK) return here();
  const pack = decodeBundle(readFileSync(env.D2S_SIM_PACK));
  if (pack.kind !== 'pack') throw new Error(`D2S_SIM_PACK ${env.D2S_SIM_PACK} is a ${pack.kind}, not a sim pack`);
  return pack;
}

/** Why `jobs` can't be replayed on the game data `data` (a pack's hash): each job on other data, by run, or null. */
export function wrongData(jobs: readonly { run: string; data: string }[], data: string, from: string): string | null {
  const other = jobs.filter((job) => job.data !== data);
  if (!other.length) return null;
  const runs = other.map((job) => `${job.run} was played on ${job.data}`).join('; ');
  return `${runs}, and this replay's game data is ${data} (${from}): a replay on other data parts by the data, not the code. Play it on its own: D2S_SIM_PACK=<its sim pack> (the box's sim/<hash>.pack.gz) for bench.ts, or a public/d2 of that extraction for chrome/run.ts; --any-data plays it anyway.`;
}

/** Where a pack came from, for wrongData's message. */
export const packFrom = (env: NodeJS.ProcessEnv = process.env) => (env.D2S_SIM_PACK ? `D2S_SIM_PACK ${env.D2S_SIM_PACK}` : "this checkout's extraction");
