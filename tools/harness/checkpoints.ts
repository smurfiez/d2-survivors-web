/**
 * The harness's act-start checkpoints on disk (HOR-216): matrix.ts and kite.ts save each act start a full run reaches
 * (the page's window.__checkpoints, src/game/checkpoint.ts) as
 *   tools/harness/reports/checkpoints/<commit>/<class>-<build>-<mode>-<difficulty>-act<N>-run<i>.json
 * (gitignored), and with --from-act N load the matching one to start a run at Act N with the hero restored.
 *
 * Each file records the commit and two hashes of the source it came from: the hero side (the classes, skills, cards,
 * life, gear and the harness's builds, picker and driver), which made the hero the checkpoint holds, and the world
 * side (everything else under src/game: monsters, acts, spawning). A checkpoint whose hero side has changed since is
 * stale for a class change (its hero was built by the old code); one whose world side alone has changed still serves
 * a monster or act change from its act on. Both are said when it's loaded; --fresh plays full runs again and saves new
 * ones.
 */
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, relative } from 'node:path';

export interface CheckpointKey {
  cls: string;
  build: string;
  mode: 'kite' | 'god';
  difficulty: string;
  /**
   * The act it begins, 2-5, or 'baal': the hero as Hell's Baal fell, who starts the Terror tiers (TerrorHero, HOR-836);
   * or a career's save (difficulty 'career', HOR-2215): 'hell' as Hell first starts, 'terror' as Hell's Baal fell.
   */
  act: number | 'baal' | 'hell' | 'terror';
  run: number;
}

/** The code a checkpoint came from. */
export interface SourceStamp {
  commit: string;
  hero: string;
  world: string;
}

export interface CheckpointFile {
  meta: CheckpointKey & SourceStamp & { savedAt: string; from: string };
  /** The page's checkpoint (src/game/checkpoint.ts Checkpoint), as it gave it. */
  checkpoint: any;
}

export const checkpointName = (k: CheckpointKey) => `${k.cls}-${k.build}-${k.mode}-${k.difficulty}-act${k.act}-run${k.run}.json`;

/** Hero-side source: what makes the hero a checkpoint holds. Paths under the checkout; a directory takes all of it. */
const HERO = [
  'src/game/classes',
  'src/game/skills.ts',
  'src/game/upgrades.ts',
  'src/game/life.ts',
  'src/game/player.ts',
  'src/game/experience.ts',
  'src/game/items.ts',
  'src/game/itemStats.ts',
  'src/game/gearSkills.ts',
  'src/game/gearHooks.ts',
  'src/game/strikes.ts',
  'src/game/minions.ts',
  'src/game/companions.ts',
  'src/game/meta.ts',
  'src/game/resume.ts',
  'tools/harness/builds.ts',
  'tools/harness/picker.ts',
  'tools/harness/driver.ts',
  'tools/harness/gear.ts',
];

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []));
}

function hashOf(root: string, list: string[]) {
  const hash = createHash('sha256');
  for (const file of [...list].sort()) hash.update(`${relative(root, file)}\0`).update(readFileSync(file)).update('\0');
  return hash.digest('hex').slice(0, 12);
}

/** The commit checked out and the hashes of the hero and world sides of the source as it is now. */
export function sourceStamp(root: string): SourceStamp {
  let commit = 'unknown';
  try {
    commit = execSync('git rev-parse --short HEAD', { cwd: root, encoding: 'utf8' }).trim();
  } catch {
    // Not a checkout.
  }
  const hero = HERO.flatMap((p) => {
    const path = join(root, p);
    if (!existsSync(path)) return [];
    return statSync(path).isDirectory() ? files(path) : [path];
  });
  const heroSet = new Set(hero);
  const world = files(join(root, 'src/game')).filter((f) => !heroSet.has(f));
  return { commit, hero: hashOf(root, hero), world: hashOf(root, world) };
}

/**
 * Where checkpoints are looked for: this checkout's reports/checkpoints, then the main checkout's when this is a
 * worktree of it (where agents leave theirs for the next), or `explicit` alone.
 */
export function checkpointRoots(root: string, explicit?: string): string[] {
  if (explicit) return [explicit];
  const roots = [join(root, 'tools/harness/reports/checkpoints')];
  try {
    const common = execSync('git rev-parse --path-format=absolute --git-common-dir', { cwd: root, encoding: 'utf8' }).trim();
    const main = join(dirname(common), 'tools/harness/reports/checkpoints');
    if (!roots.includes(main)) roots.push(main);
  } catch {
    // Not a checkout.
  }
  return roots;
}

/** What has changed since the checkpoint's source: nothing ([]), the world side, or the hero side. */
export function staleness(meta: SourceStamp, now: SourceStamp): string[] {
  const notes: string[] = [];
  if (meta.hero !== now.hero) {
    notes.push(
      `STALE for class changes: the hero side (classes, skills, cards, gear, the harness's builds) changed since ${meta.commit}; its hero was built by the old code. Fine for monster/act-side checks; --fresh rebuilds`,
    );
  }
  if (meta.world !== now.world) notes.push(`the monster/act side changed since ${meta.commit}: the acts before were played on older code (fine for checks from this act on)`);
  return notes;
}

/**
 * The checkpoint for `key`: in the commit's own folder first, then any other's (the newest); run `key.run`'s, or failing
 * that another run's of the same class, build, mode and difficulty (said in `notes`). Null when there's none. A root
 * may also be one commit's folder itself (reports/checkpoints/<commit>), which pins every run to that commit's heroes
 * (HOR-1145's paired batch gate).
 */
export function findCheckpoint(roots: string[], key: CheckpointKey, now: SourceStamp): { file: string; data: CheckpointFile; notes: string[] } | null {
  const candidates: { file: string; mtime: number; own: boolean; sameRun: boolean }[] = [];
  const prefix = checkpointName({ ...key, run: 0 }).replace(/run0\.json$/, 'run');
  for (const root of roots) {
    if (!existsSync(root)) continue;
    const folders = readdirSync(root).map((commit) => ({ commit, dir: join(root, commit) }));
    // A commit's folder named itself: its own files are the candidates.
    if (readdirSync(root).some((name) => name.endsWith('.json'))) folders.unshift({ commit: basename(root), dir: root });
    for (const { commit, dir } of folders) {
      if (!statSync(dir).isDirectory()) continue;
      for (const name of readdirSync(dir)) {
        if (!name.startsWith(prefix) || !/^run\d+\.json$/.test(name.slice(prefix.length - 3))) continue;
        const file = join(dir, name);
        candidates.push({ file, mtime: statSync(file).mtimeMs, own: commit === now.commit, sameRun: name === checkpointName(key) });
      }
    }
  }
  if (!candidates.length) return null;
  candidates.sort((a, b) => Number(b.own) - Number(a.own) || Number(b.sameRun) - Number(a.sameRun) || b.mtime - a.mtime);
  const best = candidates[0];
  const data = JSON.parse(readFileSync(best.file, 'utf8')) as CheckpointFile;
  const notes = staleness(data.meta, now);
  if (!best.sameRun) notes.unshift(`run ${key.run} has none: run ${data.meta.run}'s`);
  return { file: best.file, data, notes };
}

/**
 * The hero the Terror tiers start as (HOR-836): the class's hero banked as Hell's Baal fell in a continued run
 * (meta.ts keptHero, HOR-2240; the spec's §5), with what the class wore, carried and had bought at Charsi's then. Kept as
 * <class>-<build>-<mode>-hell-actbaal-run<i>.json beside the act starts, and found as they are (findCheckpoint).
 */
export interface TerrorHero {
  /** The snapshot (resume.ts SavedRun): her level is `hero.run.level`. */
  hero: any;
  equipped: any;
  inventory: any[];
  ranks: Record<string, number>;
}

/** Writes the hero who killed Hell's Baal (TerrorHero) into `<root>/<commit>/`. Returns the file. */
export function writeTerrorHero(root: string, stamp: SourceStamp, key: Omit<CheckpointKey, 'act' | 'difficulty'>, hero: TerrorHero, from: string): string {
  const dir = join(root, stamp.commit);
  mkdirSync(dir, { recursive: true });
  const meta = { ...key, difficulty: 'hell', act: 'baal' as const, ...stamp, savedAt: new Date().toISOString(), from };
  const file = join(dir, checkpointName(meta));
  const data: CheckpointFile = { meta, checkpoint: hero };
  writeFileSync(file, JSON.stringify(data));
  return file;
}

/**
 * Writes a career's save (HOR-2215, driver.ts DriverOptions.career) into `<root>/<commit>/`, as
 * <class>-<build>-<mode>-career-act<point>-run<i>.json: the whole save as Hell first starts ('hell') or after the camp
 * that followed Hell's Baal ('terror'), which the arms from a career start as (job.ts startSaved). Returns the file.
 */
export function writeCareerSave(root: string, stamp: SourceStamp, key: Omit<CheckpointKey, 'act' | 'difficulty'>, point: 'hell' | 'terror', save: unknown, from: string): string {
  const dir = join(root, stamp.commit);
  mkdirSync(dir, { recursive: true });
  const meta = { ...key, difficulty: 'career', act: point, ...stamp, savedAt: new Date().toISOString(), from };
  const file = join(dir, checkpointName(meta));
  const data: CheckpointFile = { meta, checkpoint: save };
  writeFileSync(file, JSON.stringify(data));
  return file;
}

/** Writes a full run's act starts into `<root>/<commit>/`, one file per act. Returns the files written. */
export function writeCheckpoints(root: string, stamp: SourceStamp, key: Omit<CheckpointKey, 'act'>, checkpoints: any[], from: string): string[] {
  if (!checkpoints?.length) return [];
  const dir = join(root, stamp.commit);
  mkdirSync(dir, { recursive: true });
  return checkpoints.map((checkpoint) => {
    const meta = { ...key, act: checkpoint.act as number, ...stamp, savedAt: new Date().toISOString(), from };
    const file = join(dir, checkpointName(meta));
    const data: CheckpointFile = { meta, checkpoint };
    writeFileSync(file, JSON.stringify(data));
    return file;
  });
}

/**
 * In the page, once the game is up: restores `checkpoint` (window.__checkpoints.restore) and resolves with what it
 * says, the act in play and held for the driver. `evaluate` is the page's (a CDP Runtime.evaluate).
 */
export async function restoreInPage(evaluate: (expression: string) => Promise<any>, checkpoint: any) {
  for (let i = 0; !(await evaluate('!!window.__checkpoints').catch(() => false)); i++) {
    if (i > 200) throw new Error('the page has no window.__checkpoints (not a dev build?)');
    await new Promise((r) => setTimeout(r, 100));
  }
  await takeFirstCard(evaluate);
  return evaluate(`window.__checkpoints.restore(${JSON.stringify(checkpoint)}, { hold: true })`);
}

/**
 * A fresh run opens on its first card (HOR-420): it's taken, so its screen is closed and its keys let go before the run
 * starts over (the driver's 1-4 drink from the belt).
 */
export async function takeFirstCard(evaluate: (expression: string) => Promise<any>) {
  for (let i = 0; await evaluate(`window.game?.state === 'levelUp'`).catch(() => false); i++) {
    if (i > 100) throw new Error("the run's first card never closed");
    await evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1', bubbles: true, cancelable: true }))`);
    await new Promise((r) => setTimeout(r, 100));
  }
}
