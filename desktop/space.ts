// Whether the disk the extraction writes to has room for it, before it starts (HOR-2656): a player's C: filled up
// midway through the Gear step, writing to the app's data folder there while the game and the app sat on D:, and the
// setup said only that something went wrong. The extraction is written whole beside the one it replaces (main.ts
// STAGING), so a re-extraction needs as much room as the first.
import { statfsSync } from 'node:fs';
import type { InstallKind } from '../tools/install.ts';
import type { ErrorDetail } from '../src/setup/types.ts';

const MB = 1024 * 1024;

/**
 * What a whole extraction writes, with a fifth more for its temporary files and for builds that grow. Measured 24 Oct
 * on the owner's installs: classic 760 MB with AAC audio (a Mac's) and 1.1 GB with PCM WAV (main.ts D2_AUDIO, off a
 * Mac); D2R, whose audio is 44.1 kHz where 1.14's is 22, about 820 MB and 1.5 GB. Each 140 MB more since HOR-6470,
 * whose Gear grew 115 MB (every class holds every weapon class), its fifth with it.
 */
const EXTRACTION_MB: Record<InstallKind, { aac: number; wav: number }> = {
  classic: { aac: 1060, wav: 1490 },
  d2r: { aac: 1140, wav: 1990 },
};

/** Bytes a whole extraction of `kind` needs free, as the app on `platform` writes it. */
export function extractionBytes(kind: InstallKind, platform: NodeJS.Platform = process.platform): number {
  const sizes = EXTRACTION_MB[kind];
  return (platform === 'darwin' ? sizes.aac : sizes.wav) * MB;
}

/** The disk `dir` is on, as a player knows it: its drive letter on Windows ("C:"), else its folder. */
export function diskName(dir: string, platform: NodeJS.Platform = process.platform): string {
  const drive = platform === 'win32' && /^([A-Za-z]:)[\\/]/.exec(dir);
  return drive ? drive[1].toUpperCase() : dir;
}

/** A size in GB to one decimal, or in MB below one GB. */
export function sizeText(bytes: number): string {
  return bytes >= 1024 * MB ? `${(bytes / (1024 * MB)).toFixed(1)} GB` : `${Math.max(0, Math.round(bytes / MB))} MB`;
}

/** A size in whole MB, with a thousands comma ("1,850 MB"): for two sizes that round alike in GB (HOR-6600). */
export function mbText(bytes: number): string {
  return `${Math.max(0, Math.round(bytes / MB)).toLocaleString('en-US')} MB`;
}

/** The words of the failure when there's no room: how much is needed, where, how much is there, and how much to free. */
export const NO_ROOM = 'D2 Survivors needs about * free on * to copy the game files, and it has *: free * more.';

/**
 * Null when `dir`'s disk has `need` bytes free; else the failure the setup shows (failure.ts FULL), an ENOSPC as a
 * write that ran out would be, naming the disk. A disk whose free space can't be read is let through: the write's own
 * ENOSPC still says so.
 */
export function roomFor(dir: string, need: number, { platform = process.platform, statfs = statfsSync }: { platform?: NodeJS.Platform; statfs?: (path: string) => { bavail: number | bigint; bsize: number | bigint } } = {}): ErrorDetail | null {
  let free: number;
  try {
    const stats = statfs(dir);
    free = Number(stats.bavail) * Number(stats.bsize);
  } catch {
    return null;
  }
  if (free >= need) return null;
  const disk = diskName(dir, platform);
  // Sizes that print alike in GB ("needs 1.8 GB, it has 1.8 GB") read as a bug, so they're said in MB (HOR-6600).
  const alike = sizeText(need) === sizeText(free);
  const size = alike ? mbText : sizeText;
  const words = [size(need), disk, size(free), sizeText(need - free)];
  let i = 0;
  return { message: NO_ROOM.replace(/\*/g, () => words[i++]), code: 'ENOSPC', path: dir };
}
