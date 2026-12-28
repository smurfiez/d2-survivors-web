/**
 * The stage's regression cases (HOR-7871, deploy/stage.md "Red first"): each failure of 10-13 Nov the release plan's
 * part 1 is for, as the transition it happened on. `node tools/stage.ts --red` plays each and passes only where the stage
 * FAILS it with the reason recorded: a case the stage lets through has lost its teeth. Then the stage on batch/next must
 * pass (green).
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { extraction, ROOT } from './run.ts';
import type { Scenario, StageOptions } from '../stage.ts';

export interface RedCase {
  name: string;
  ticket: string;
  /** What happened, a line. */
  what: string;
  options: Omit<StageOptions, 'work'>;
  /** The check that must fail (its `what`, a piece of it) and a piece of its reason. */
  fails: { scenario: Scenario; check: RegExp; reason: RegExp }[];
}

/**
 * An extraction as live's d2/ was on 13 Nov (17 Oct's, HOR-7670's sixteen D2R runewords not in it): this checkout's
 * extraction with those runewords left out of itemstats.json, every other file the same (linked, in folders of its own). Its game data hashes
 * otherwise, so no sim pack the update put is of it, and an item of one of those runewords is "Not legit" by it.
 */
export function liveLikeD2(d2 = extraction(), dir = join(ROOT, '.stage', 'd2-live-like')): string {
  // Made whole: `made`, beside it (not a file of the extraction's), is written last. One made before it (HOR-7872)
  // linked the extraction's folders too, and the site's build reads a linked folder as a file (vite.config.ts d2Files:
  // a symlink's Dirent isn't a directory).
  const made = `${dir}.made`;
  if (existsSync(made) && existsSync(dir)) return dir;
  rmSync(made, { force: true });
  rmSync(dir, { recursive: true, force: true });
  // Its folders real ones, only its files linked (copied where a link can't be made, Windows without the right).
  const mirror = (from: string, to: string) => {
    mkdirSync(to, { recursive: true });
    for (const entry of readdirSync(from, { withFileTypes: true })) {
      const [source, target] = [join(from, entry.name), join(to, entry.name)];
      if (to === dir && entry.name === 'itemstats.json') continue;
      if (statSync(source).isDirectory()) mirror(source, target);
      else
        try {
          symlinkSync(source, target);
        } catch {
          copyFileSync(source, target);
        }
    }
  };
  mirror(d2, dir);
  const stats = JSON.parse(readFileSync(join(d2, 'itemstats.json'), 'utf8')) as { runewords: Record<string, unknown> };
  const names = Object.keys(stats.runewords);
  stats.runewords = Object.fromEntries(names.slice(0, Math.max(0, names.length - 16)).map((k) => [k, stats.runewords[k]]));
  writeFileSync(join(dir, 'itemstats.json'), JSON.stringify(stats));
  writeFileSync(made, '');
  return dir;
}

export const CASES: RedCase[] = [
  {
    name: 'hor-7841-code',
    ticket: 'HOR-7841',
    what: '13 Nov: an update to a server that replays every staging run on the latest simulation; runs from the pages before it held "being checked" for good, boards emptied',
    options: { from: '2477ad2fc', to: 'e03990233', only: ['across'] },
    fails: [{ scenario: 'across', check: /old pages' runs are proven on their own build/, reason: /checking|played on build/ }],
  },
  {
    name: 'hor-7841-puts',
    ticket: 'HOR-7841',
    what: "the same update with the commit sims' code (d786aa809) but the build before never kept in R2 (beta.sh gate 4's --commit-only missing)",
    options: { from: 'e03990233', to: 'd786aa809', only: ['across'], puts: { keepsBefore: false } },
    fails: [{ scenario: 'across', check: /old pages' runs are proven on their own build/, reason: /checking|played on build/ }],
  },
  {
    name: 'hor-7863-page-data',
    ticket: 'HOR-7857, HOR-7863',
    what: "13 Nov: /next/ published with live's d2/: its game data had no sim pack, every hosted-files player's run start answered 426 no_simulation (the \"new build\" loop), honest items \"Not legit\"",
    options: { from: 'd786aa809', to: '09e581b1a', only: ['across', 'history'], pageD2: 'live-like' },
    fails: [
      { scenario: 'across', check: /the new page's run is proven/, reason: /no run|426|no_simulation|build_old/ },
      { scenario: 'history', check: /every hero starts a run on the page's own game data/, reason: /426|no_simulation|build_old/ },
    ],
  },
  {
    name: 'hor-7856-7858-heavy',
    ticket: 'HOR-7856, HOR-7858',
    what: "13 Nov: a moderator's replay-again of a player's errored jobs held five players' fresh clears 40 minutes, and places stayed \"being checked\" with their chain whole after a settle past dead gaps (a player's 11)",
    options: { from: '90717bb2d', to: '90717bb2d', only: ['heavy'] },
    fails: [
      { scenario: 'heavy', check: /five fresh clears beside a bulk replay-again/, reason: /min/ },
      { scenario: 'heavy', check: /a chain with dead gaps settles/, reason: /checking/ },
    ],
  },
  {
    name: 'hor-7845-old-box',
    ticket: 'HOR-7845',
    what: "13 Nov: the update left the replay box on 12 Nov's service, with no spare room, and the background parked three hours",
    options: { from: '0a640307f', to: 'ca3b06612', only: ['heavy'] },
    fails: [{ scenario: 'heavy', check: /the box the update leaves proves the background/, reason: /unproven runs proven/ }],
  },
];

/** A case's options with its named extraction made. */
export function optionsOf(c: RedCase): Omit<StageOptions, 'work'> {
  return { ...c.options, ...(c.options.pageD2 === 'live-like' && { pageD2: liveLikeD2() }) };
}
