// Which Diablo II a folder holds, and its files as the extractors' `Archives` (HOR-493): a classic Diablo II + Lord
// of Destruction install (the 1.14 MPQs, tools/mpq.ts) or a Diablo II: Resurrected one (CASC storage under `Data/`:
// Battle.net's beside `.build.info`, or Steam's static storage, tools/casc/). Node only; the browser's worker opens D2R
// with tools/casc/archives.ts directly.
import { closeSync, openSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { Archives } from './archives.ts';
import { isD2RFolder } from './casc/archives.ts';
import { STATIC_ARCHIVE } from './casc/locate.ts';
import { CLASSIC_MPQS } from './install-check.ts';
import { nodeFileSource, openD2RFolder } from './casc/node.ts';
export { findInstallDir } from './casc/node.ts';
import { withTables } from './game-tables.ts';
import { openArchives } from './mpq.ts';

export type InstallKind = 'classic' | 'd2r';

export const INSTALL_NAMES: Record<InstallKind, string> = {
  classic: 'Diablo II + Lord of Destruction (1.14 MPQs)',
  d2r: 'Diablo II: Resurrected (CASC)',
};

/** What `dir` holds: the MPQs (d2data.mpq) first, then a D2R storage; null for neither. */
export function installKind(dir: string): InstallKind | null {
  let names: string[] = [];
  try {
    names = readdirSync(dir).map((name) => name.toLowerCase());
  } catch {
    return null;
  }
  if (names.includes('d2data.mpq')) return 'classic';
  // D2R's storage: Battle.net's, or Steam's static storage (HOR-916).
  const source = nodeFileSource(dir);
  try {
    return isD2RFolder(source) ? 'd2r' : null;
  } finally {
    source.close();
  }
}

/**
 * What the install at `dir` is, for COPY DIAGNOSTICS and REPORT (HOR-5682), with no path in it: D2R, or classic with
 * the size of each MPQ the heroes come from (d2char.mpq and d2data.mpq Diablo II's own five, d2exp.mpq the Assassin
 * and the Druid), so a copy whose base files are short of the classic heroes shows in the report. `size` is fs's.
 */
export function describeInstall(dir: string, size = (path: string) => statSync(path).size): string {
  let kind: InstallKind | null;
  try {
    kind = installKind(dir);
  } catch {
    kind = null;
  }
  if (kind === 'd2r') return 'D2R';
  if (kind !== 'classic') return 'none there now';
  const names = new Map(readdirSync(dir).map((name) => [name.toLowerCase(), name]));
  const mpqs = [...CLASSIC_MPQS.base.filter((name) => name !== 'd2sfx.mpq'), ...CLASSIC_MPQS.expansion].map((name) => {
    const file = names.get(name);
    if (!file) return `${name} missing`;
    try {
      return `${name} ${Math.round(size(join(dir, file)) / 1e6)} MB`;
    } catch {
      return `${name} unreadable`;
    }
  });
  return `classic (${mpqs.join(', ')})`;
}

/**
 * The first of a D2R folder's archives the system won't open, with its code (HOR-2822): a Windows drive mounted on
 * Linux gave EINVAL on data.006 part way into the extraction (HOR-2721). The setup opens each before it starts
 * (Battle.net's Data/data/data.###, Steam's static archives in Data/), milliseconds for a few dozen; null when every
 * one opens. `open` opens and closes a file, throwing as fs does.
 */
export function unopenedArchive(dir: string, open = (path: string) => closeSync(openSync(path, 'r'))): { file: string; code: string } | null {
  const list = (path: string) => {
    try {
      return readdirSync(path);
    } catch {
      return [];
    }
  };
  // The folders as they're spelled on disk: a Linux drive's names keep their case.
  const child = (path: string, name: string) => list(path).find((entry) => entry.toLowerCase() === name);
  const data = child(dir, 'data');
  if (!data) return null;
  const store = child(join(dir, data), 'data');
  const files = [
    ...(store ? list(join(dir, data, store)).filter((name) => /^data\.\d{3}$/i.test(name)).map((name) => join(data, store, name)) : []),
    ...list(join(dir, data)).filter((name) => STATIC_ARCHIVE.test(name)).map((name) => join(data, name)),
  ];
  for (const file of files) {
    try {
      open(join(dir, file));
    } catch (error) {
      return { file: file.replace(/\\/g, '/'), code: (error as { code?: string }).code ?? 'unknown' };
    }
  }
  return null;
}

/**
 * Opens `dir` as `kind`, or as what it's found to hold. Its tables are checked as it opens, and a table it lacks fails
 * the read for it, naming the table and `dir` (game-tables.ts, HOR-845).
 */
export async function openInstall(dir: string, kind: InstallKind | null = installKind(dir)): Promise<Archives> {
  if (kind === 'd2r') {
    const archives = openD2RFolder(dir);
    const checked = withTables(archives, dir);
    // The checks keep 1.14's paths; D2R's own files by name pass round them (Archives.raw, HOR-4429).
    return archives.raw ? { ...checked, raw: archives.raw } : checked;
  }
  if (kind === 'classic') {
    // StormLib reads the MPQs through the same source as D2R's storage, so a read the disk fails for a moment is tried
    // again there too, and one that lasts names its file (HOR-820).
    const source = nodeFileSource(dir);
    let archives: Archives;
    try {
      archives = await openArchives(source, dir);
    } catch (error) {
      source.close();
      throw error;
    }
    return { ...archives, close: () => (archives.close(), source.close()) };
  }
  throw new Error(`${dir} is neither a Diablo II install (no d2data.mpq) nor a Diablo II: Resurrected one (no .build.info and Data/data, nor Data/.build.config)`);
}
