// Opens an install for the extractors, whichever kind it is (HOR-491): a classic one's MPQs through StormLib
// (mpq.ts), or D2R's CASC storage (tools/casc/archives.ts, HOR-492). Both come back as the same Archives, read by
// 1.14's MPQ paths, so the extractors never know which they read. The browser's extraction workers open the picked
// files this way; HOR-493 fills in what D2R's files need on top of the CASC reader.
import type { Archives } from './archives.ts';
import { isD2RFolder, openD2RArchives } from './casc/archives.ts';
import type { FileSource } from './casc/source.ts';
import { openArchives } from './mpq.ts';

export async function openInstall(source: FileSource): Promise<Archives> {
  if (isD2RFolder(source)) return openD2RArchives(source);
  return openArchives(source);
}
