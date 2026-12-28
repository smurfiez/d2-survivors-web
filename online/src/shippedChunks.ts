// What a chunk of ours looked like as it shipped (HOR-9710), so a save's caller frames can be told apart from an edited
// copy's. A frame names a chunk by its file (`Game-DFolb0HZ.js:299:56`), and an app edited in place keeps the name: a
// function added to a Game chunk could equip gear with no press, and every frame read as ours.
//
// A chunk's shape is kept at the release (tools/replay/chunkPut.ts, live-release.sh gate 7) in the RUNS bucket as
// `chunks/<file>.json`, read off the very files the apps were packed with. By file, never by build: the name carries
// the content's hash, so one name is one content, and a page that says another build changes nothing. It holds:
// - `lines`: each line's length. No frame of the shipped file is past its line's end, or its last line.
// - `acts`: where the file calls a method `act`. The page's record starts at the direct caller of `Game.act`
//   (pageSession.ts stackFrames drops act's own frame), which our source only ever calls as `this.act(...)`: in Chrome's
//   and Electron's stacks the first frame is at one of these places, or it isn't the shipped file's.
//
// Proof only of what it names: a frame the shipped file can't make.
import { within } from './deadline.ts';
import type { Env } from './env.ts';

/** A chunk of a build (Vite's `[name]-[hash].js`, the hash 8 characters). */
export const OUR_CHUNK = /^[\w$.~-]+-[\w-]{8}\.m?js$/;

export interface ChunkShape {
  lines: number[];
  /** `line:column` of each `.act(` call, or null where the file isn't the one `Game.act` is in. */
  acts: string[] | null;
}
export type Shapes = ReadonlyMap<string, ChunkShape>;

export const chunkKey = (file: string) => `chunks/${file}.json`;

/** `source`'s shape. Lines as V8 counts them, U+2028 and U+2029 ending one too; columns in UTF-16 units from 1. */
export function shapeOf(source: string): ChunkShape {
  const lines = source.split(/\r\n|[\n\r\u2028\u2029]/);
  // The file with Game.act in it hands its action on by `<online>.sync.act(`, and names the act it takes them outside of.
  const game = source.includes('.sync.act(') && /\bError\(\)\.stack\b/.test(source);
  // V8 places a method's call at the method's name.
  const acts = lines.flatMap((line, i) => [...line.matchAll(/\.act\(/g)].map((m) => `${i + 1}:${m.index + 2}`));
  return { lines: lines.map((line) => line.length), acts: game ? acts : null };
}

/** A shape as kept, or null for what doesn't read as one. */
export function readShape(text: string): ChunkShape | null {
  try {
    const { lines, acts } = JSON.parse(text) as Partial<ChunkShape>;
    if (!Array.isArray(lines) || !lines.length || !lines.every((n) => Number.isInteger(n) && n >= 0)) return null;
    if (acts !== null && !(Array.isArray(acts) && acts.length && acts.every((a) => typeof a === 'string'))) return null;
    return { lines, acts };
  } catch {
    return null;
  }
}

/** What the page keeps of a frame (pageSession.ts UNPRESSED_FRAME_MOST). */
const FRAME_KEPT = 120;

/** A frame's chunk of ours, line and column, or null where it names none or was cut short before its place's end. */
export function chunkPlace(frame: string): { file: string; line: number; column: number } | null {
  const text = frame.trim();
  // The page keeps 120 characters of a frame: one cut short may have lost digits of its place.
  if (!text.endsWith(')') && (text.includes('(') || text.length >= FRAME_KEPT)) return null;
  const m = /(?:^|[\s(@/\\])([^\s(@/\\:?#]+)(?:[?#][^\s:]*)?:(\d+):(\d+)\)?$/.exec(text);
  return m && OUR_CHUNK.test(m[1]) ? { file: m[1], line: Number(m[2]), column: Number(m[3]) } : null;
}

/** The first of a record's caller frames that the shipped file it names can't have made, or null. */
export function editedFrame(frames: readonly string[], shapes: Shapes): string | null {
  // A record with `fn (place)` in it is Chrome's or Electron's: Firefox and Safari place a call at another column of it.
  const v8 = frames.some((f) => f.trim().endsWith(')'));
  for (const [i, frame] of frames.entries()) {
    const at = chunkPlace(frame);
    const shape = at && shapes.get(at.file);
    if (!shape) continue;
    const length = shape.lines[at.line - 1];
    if (length === undefined || at.column > length + 1) return frame;
    if (i === 0 && v8 && shape.acts && !shape.acts.includes(`${at.line}:${at.column}`)) return frame;
  }
  return null;
}

/** The most files a record is read against, the shapes an isolate keeps, how long a missing one is taken as missing, a read's limit. */
const FILES_MOST = 4;
const KEPT_MOST = 64;
const MISSING_MS = 5 * 60_000;
const READ_MS = 2_000;

const kept = new Map<string, { shape: ChunkShape | null; at: number }>();

/** The tests' fresh start: no shape kept. */
export const forgetShapes = () => kept.clear();

/** The shapes kept of the chunks these frames name. One that can't be read is left out: its frames are then taken by name. */
export async function shapesFor(env: Pick<Env, 'RUNS'>, frames: readonly string[], now: number): Promise<Shapes> {
  const files = [...new Set(frames.flatMap((f) => chunkPlace(f)?.file ?? []))].slice(0, FILES_MOST);
  const shapes = new Map<string, ChunkShape>();
  await Promise.all(
    files.map(async (file) => {
      let known = kept.get(file);
      if (!known || (!known.shape && now - known.at >= MISSING_MS)) {
        const shape = await within(`the shipped chunk ${file}`, READ_MS, async () => {
          const object = await env.RUNS?.get(chunkKey(file));
          return object ? readShape(await object.text()) : null;
        }).catch(() => null);
        known = { shape, at: now };
        // A page names what files it likes: the oldest read goes, never more than KEPT_MOST.
        kept.delete(file);
        if (kept.size >= KEPT_MOST) kept.delete(kept.keys().next().value!);
        kept.set(file, known);
      }
      if (known.shape) shapes.set(file, known.shape);
    }),
  );
  return shapes;
}
