// What a Diablo II install folder holds, by its files' paths alone (HOR-491, HOR-494): a classic 1.14 install's MPQs,
// with what's missing, or a Diablo II: Resurrected install's CASC storage. The website's own-files import checks a
// picked folder this way before extracting it, and words what's wrong itself. It imports only casc/locate.ts, which
// imports nothing, so the page can use it as well as the extraction's workers; Node finds an install on disk with
// tools/install.ts.
//
// The extraction opens the install itself through a FileSource (tools/casc/source.ts): open-install.ts picks the MPQ
// reader (mpq.ts) or D2R's (tools/casc/archives.ts) and hands the extractors their Archives either way.

import { STATIC_ARCHIVE } from './casc/locate.ts';

/** The MPQs a classic install has, by what they're for. */
export const CLASSIC_MPQS = {
  /** Diablo II itself: its tables, its characters' art, its sounds. */
  base: ['d2data.mpq', 'd2char.mpq', 'd2sfx.mpq'],
  /** Lord of Destruction. */
  expansion: ['d2exp.mpq'],
  /** Patch 1.14's own archive. */
  patch: ['patch_d2.mpq'],
  /** Music and speech: the game plays without them. */
  optional: ['d2music.mpq', 'd2xmusic.mpq', 'd2speech.mpq', 'd2xtalk.mpq'],
} as const;

/** Every MPQ the extraction reads, in the order they layer: later ones win, as the game layers them. */
export const MPQ_ORDER = ['d2music.mpq', 'd2xmusic.mpq', 'd2speech.mpq', 'd2xtalk.mpq', 'd2sfx.mpq', 'd2char.mpq', 'd2data.mpq', 'd2exp.mpq', 'patch_d2.mpq'];

/** The kinds of install: classic's MPQs, or D2R's CASC storage (tools/install.ts names them the same). */
export type InstallKind = 'classic' | 'd2r';

/** Whether D2R installs extract: they do since HOR-493 (its path map, FLAC decode and tables). */
export const RESURRECTED_EXTRACTS = true;

/**
 * What a folder holds. `problem` says why it won't do: no Diablo II in it, a base MPQ missing (`missing` names them),
 * no expansion, no 1.14 patch, or a D2R install while those don't extract yet. `optional` is what it can do without.
 */
export interface InstallCheck {
  kind: InstallKind | null;
  ok: boolean;
  problem: 'not-d2' | 'base' | 'expansion' | 'patch' | 'd2r' | null;
  /** The base MPQs missing, for `problem: 'base'`. */
  missing: string[];
  /** The optional MPQs missing: music or speech. */
  optional: string[];
}

/**
 * Looks at a folder by its files' paths, relative to it and `/` separated, in any case. The MPQs are its top level's
 * .mpq files; D2R is Battle.net's `.build.info` beside a `Data/data` folder of CASC storage, or Steam's static storage:
 * `Data/.build.config` beside its `Data/NN-XXXXXXXX.data` archives (HOR-916).
 */
export function detectInstall(paths: Iterable<string>): InstallCheck {
  const top = new Set<string>();
  let buildInfo = false;
  let casc = false;
  let staticConfig = false;
  let staticData = false;
  for (const path of paths) {
    const parts = path.replace(/\\/g, '/').toLowerCase().split('/').filter(Boolean);
    if (parts.length === 1) top.add(parts[0]);
    if (parts.length === 1 && parts[0] === '.build.info') buildInfo = true;
    if (parts.length >= 3 && parts[0] === 'data' && parts[1] === 'data') casc = true;
    if (parts.length === 2 && parts[0] === 'data' && parts[1] === '.build.config') staticConfig = true;
    if (parts.length === 2 && parts[0] === 'data' && STATIC_ARCHIVE.test(parts[1])) staticData = true;
  }
  const missing = (names: readonly string[]) => names.filter((name) => !top.has(name));
  const optional = missing(CLASSIC_MPQS.optional);
  const result = (problem: InstallCheck['problem'], extra: Partial<InstallCheck> = {}): InstallCheck => ({ kind: 'classic', ok: problem === null, problem, missing: [], optional, ...extra });
  if (!top.has('d2data.mpq')) {
    if ((buildInfo && casc) || (staticConfig && staticData)) return { kind: 'd2r', ok: RESURRECTED_EXTRACTS, problem: RESURRECTED_EXTRACTS ? null : 'd2r', missing: [], optional: [] };
    return result('not-d2', { kind: null, optional: [] });
  }
  const base = missing(CLASSIC_MPQS.base);
  if (base.length) return result('base', { missing: base });
  if (missing(CLASSIC_MPQS.expansion).length) return result('expansion');
  if (missing(CLASSIC_MPQS.patch).length) return result('patch');
  return result(null);
}

/** Whether the extraction reads the file at `path` (relative to the install): a top-level MPQ, or D2R's storage. */
export function installReads(path: string) {
  const lower = path.replace(/\\/g, '/').toLowerCase();
  if (/^[^/]+\.mpq$/.test(lower) || lower === '.build.info' || /^data\/(config|data)\//.test(lower)) return true;
  // Steam's static storage (HOR-916).
  return lower === 'data/.build.config' || (lower.startsWith('data/') && STATIC_ARCHIVE.test(lower.slice(5)));
}
