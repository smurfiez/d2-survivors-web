// What the extractors read Diablo II's files through: the 1.14 MPQs (tools/mpq.ts) or a D2R install's CASC storage
// (tools/casc/archives.ts, HOR-492). Paths are 1.14's MPQ paths, e.g. `data\global\palette\ACT1\pal.dat`.
// Its own file, with no import, so the browser's worker can take the type without StormLib.
/**
 * A file an archive holds but can't give back (HOR-2702): StormLib's ERROR_FILE_CORRUPT (1004) or a checksum's (1005),
 * a sector that won't decompress, as a damaged disk or a botched copy leaves an MPQ. The other files read.
 */
export class DamagedFileError extends Error {
  readonly path: string;
  readonly archive: string;
  constructor(path: string, archive: string, detail: string) {
    super(`${path} in ${archive} is damaged (${detail})`);
    this.path = path;
    this.archive = archive;
  }
}

export interface Archives {
  read(path: string): Uint8Array | null;
  /** Whether any archive has `path`, without reading it. */
  has(path: string): boolean;
  close(): void;
  /**
   * A D2R install's file by its storage name (`data:data/hd/...`), as it is, with no 1.14 path or format in between:
   * the Warlock's HD art and D2R's full tables (tools/extract-warlock.ts, HOR-4429). Only D2R's archives have it.
   */
  raw?(name: string): Uint8Array | null;
}
