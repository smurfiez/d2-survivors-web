// Other builds' replay kits, fetched and kept by the app (online/src/playerKits.ts): a lease for a run of another build
// than the app's names that build's kit (its build, SHA-256 and size), which the app carries none of. It's fetched
// from the online server (GET /v1/replays/kit/<build>, the app's own session), checked against the lease's SHA-256 and
// size before anything of it is written, unpacked into a folder of its own in the app's data (tools/replay/kitPack.ts:
// regular files alone, every path inside that folder), and replayed with as the app's own kit is (replays.ts).
//
// - **Bounded** (`KITS_KEPT`): the kits used last are kept, the rest removed as a new one comes. About 11 MB each.
// - **Removed with care** (`removeKit`): a kit's folder is the app's own, made here, and holds regular files and folders
//   alone. Its removal goes file by file and never through a link: a folder holding anything else (a link, a junction)
//   is left as it is (HOR-8447's review: a recursive removal went through a junction and deleted the player's
//   extraction). The player's extraction is never in it: a replay reads it where it lies (env.ts publicFile).
// - **One fetch a kit** at once: leases arriving together for the same new kit wait on the one fetch.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { kitSha, readKit, unpackKit } from '../tools/replay/kitPack.ts';

/** What a lease names of another build's kit (online/src/playerKits.ts LeaseKit). */
export interface LeaseKit {
  build: string;
  sha256: string;
  bytes: number;
}

/** Other builds' kits kept: a new one past them removes the one used longest ago. */
export const KITS_KEPT = 2;
/** The most a kit's file may be (the server's KIT_BYTES_MOST). */
export const KIT_BYTES_MOST = 64 * 1024 * 1024;
/** The mark a kit's folder is complete and checked: written last, holding its SHA-256. */
const DONE = 'kit.sha256';

/** A kit's folder name: its build and the start of its SHA-256 (a kit put again has another). */
export const kitFolder = (kit: LeaseKit) => `${kit.build}-${kit.sha256.slice(0, 16)}`;
const FOLDER = /^(\d{8}\.\d{1,4}|dev)-[0-9a-f]{16}$/;
const PARTIAL = /^\.partial-[0-9a-z]+$/;

/** Whether a lease's `kit` reads as one: a build, a SHA-256, a size within reason. */
export function readLeaseKit(kit: unknown): LeaseKit | null {
  const k = kit as Partial<LeaseKit> | null;
  if (!k || typeof k.build !== 'string' || !/^(\d{8}\.\d{1,4}|dev)$/.test(k.build)) return null;
  if (typeof k.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(k.sha256)) return null;
  if (typeof k.bytes !== 'number' || !Number.isInteger(k.bytes) || k.bytes <= 0 || k.bytes > KIT_BYTES_MOST) return null;
  return { build: k.build, sha256: k.sha256, bytes: k.bytes };
}

/**
 * A folder of the app's own removed file by file, never through a link: false, and left as it is, where it holds
 * anything but regular files and folders (a link, a junction), which it never does as made here.
 */
export function removeKit(dir: string): boolean {
  const walk = (at: string): boolean => {
    for (const e of readdirSync(at, { withFileTypes: true })) {
      const full = join(at, e.name);
      const st = lstatSync(full);
      if (st.isSymbolicLink() || (!st.isFile() && !st.isDirectory())) return false;
      if (st.isDirectory() && !walk(full)) return false;
    }
    return true;
  };
  try {
    if (!lstatSync(dir).isDirectory() || !walk(dir)) return false;
    const remove = (at: string) => {
      for (const e of readdirSync(at, { withFileTypes: true })) {
        const full = join(at, e.name);
        if (lstatSync(full).isDirectory()) remove(full);
        else unlinkSync(full);
      }
      rmdirSync(at);
    };
    remove(dir);
    return true;
  } catch {
    return false;
  }
}

/**
 * The app's other builds' kits in `dir` (its data's replay-kits/), each fetched by `fetchKit` (the bytes the server
 * answered for a build, or null). `inUse`: the kit folders a replay is playing now, never removed.
 */
export function kitCache({ dir, fetchKit, inUse = () => new Set<string>(), log = () => {} }: { dir: string; fetchKit: (build: string) => Promise<Uint8Array | null>; inUse?: () => Set<string>; log?: (line: string) => void }) {
  const fetching = new Map<string, Promise<string>>();

  /** The kits kept past KITS_KEPT removed, the ones used longest ago first; half-made folders too. */
  const trim = (keep: string) => {
    let names: string[];
    try {
      names = readdirSync(dir);
    } catch {
      return;
    }
    const busy = inUse();
    for (const name of names.filter((n) => PARTIAL.test(n))) if (!fetching.size) removeKit(join(dir, name));
    const kits = names
      .filter((n) => FOLDER.test(n) && n !== keep && !busy.has(join(dir, n)))
      .map((n) => ({ n, used: (() => {
        try {
          return statSync(join(dir, n, DONE)).mtimeMs;
        } catch {
          return 0;
        }
      })() }))
      .sort((a, b) => b.used - a.used);
    for (const { n } of kits.slice(Math.max(0, KITS_KEPT - 1))) if (!removeKit(join(dir, n))) log(`kept ${n}: it isn't a kit folder as made here`);
  };

  /** The kit's folder, fetched, checked and unpacked where it isn't kept yet. Throws where it can't be had. */
  const fetchAndKeep = async (kit: LeaseKit): Promise<string> => {
    const bytes = await fetchKit(kit.build);
    if (!bytes) throw new Error(`the server gave no kit of build ${kit.build}`);
    if (bytes.length !== kit.bytes || kitSha(bytes) !== kit.sha256) throw new Error(`build ${kit.build}'s kit isn't the one the lease named`);
    const packed = readKit(bytes);
    if (packed.build !== kit.build) throw new Error(`the kit is build ${packed.build}'s, not ${kit.build}'s`);
    mkdirSync(dir, { recursive: true });
    const partial = join(dir, `.partial-${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`);
    mkdirSync(partial);
    try {
      unpackKit(packed, partial);
      writeFileSync(join(partial, DONE), kit.sha256);
      // A folder of that name not marked done (a fetch cut short as it was moved in) makes way.
      const at = join(dir, kitFolder(kit));
      if (existsSync(at)) removeKit(at);
      renameSync(partial, at);
    } catch (error) {
      removeKit(partial);
      throw error;
    }
    log(`fetched build ${kit.build}'s replay kit (${(bytes.length / 1048576).toFixed(1)} MB)`);
    return join(dir, kitFolder(kit));
  };

  return {
    /** The folder of the kit a lease named, ready to replay with: kept, or fetched now. */
    async kitFor(kit: LeaseKit): Promise<string> {
      const at = join(dir, kitFolder(kit));
      let ready = false;
      try {
        ready = readFileSync(join(at, DONE), 'utf8') === kit.sha256;
      } catch {
        // Not kept.
      }
      if (!ready) {
        const key = kitFolder(kit);
        let pending = fetching.get(key);
        if (!pending) {
          pending = fetchAndKeep(kit).finally(() => fetching.delete(key));
          fetching.set(key, pending);
        }
        await pending;
      }
      // Used now: its mark's time is when, so the kits used longest ago go first.
      const now = new Date();
      try {
        utimesSync(join(at, DONE), now, now);
      } catch {
        // Kept all the same.
      }
      trim(kitFolder(kit));
      return at;
    },
  };
}
