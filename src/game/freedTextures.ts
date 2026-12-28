// Who freed the texture a failed frame drew (HOR-3621). Pixi fails a frame on a sprite whose texture was freed
// ("Cannot read properties of null (reading 'addressModeU')"), and a report said only that: three players' (HOR-3154,
// HOR-3442, HOR-3602), two of them never reproduced, even under ?texturecheck (textureCheck.ts), which the desktop app
// can't turn on. So every page keeps the last RING textures destroyed, each with its file and frame and the calls that
// destroyed it, taken as it's destroyed and read only if a report needs it. When a frame fails to draw (display.ts), the
// stage is walked once for what draws a freed texture, and REPORT's diagnostics say what it is, what in the world holds
// it and who freed it, with the latest frees beside it for what the walk can't see (a mask, a filter's input).
// Nothing runs per frame: a destroy costs an Error made and a WeakMap set (tests/freedTextures.test.ts measures it).
import { Texture, TextureSource, type Container } from 'pixi.js';
import { diagnostics } from './diagnostics.ts';
import { describeTexture, isFreed, nodeName, ownerOf } from './textureCheck.ts';
import { texturesOf } from './textureHolders.ts';

/** How many destroys are kept. */
export const RING = 32;
/** Calls of a freeing stack a report shows (past this hook's own and Pixi's destroy). */
const STACK_LINES = 8;
/** Failed frames explained in one page's life: each walks the stage once. */
const EXPLAIN_MOST = 4;
/** Freed sprites a block names, and the latest frees beside them. */
const DRAWN_MOST = 3;
const LATEST = 5;

export interface Freed {
  /** Its file (or label) and its frame's size, as it was destroyed. */
  what: string;
  /** performance.now() as it was. */
  at: number;
  /** Made where it was destroyed: its stack is read only when a report shows it. */
  where: Error;
}

const ring: (Freed | null)[] = new Array<Freed | null>(RING).fill(null);
let next = 0;
const freedBy = new WeakMap<object, Freed>();
let installed = false;
let world: () => object | null | undefined = () => null;
let explained = 0;
let block: string | null = null;

function remember(of: Texture | TextureSource, also: TextureSource | null) {
  if (of.destroyed || freedBy.has(of)) return;
  const freed: Freed = { what: of instanceof Texture ? describeTexture(of) : sourceName(of), at: performance.now(), where: new Error('freed') };
  freedBy.set(of, freed);
  if (also && !also.destroyed && !freedBy.has(also)) freedBy.set(also, freed);
  ring[next] = freed;
  next = (next + 1) % RING;
}

function sourceName(source: TextureSource) {
  return `${source.label || 'a texture source'} ${source.pixelWidth}x${source.pixelHeight}`;
}

/**
 * Keeps the last RING destroys from now on (main.ts, first thing after the renderer). `world` names what holds a freed
 * sprite in a report.
 */
export function watchFrees(worldNow: () => object | null | undefined = () => null) {
  world = worldNow;
  if (installed) return;
  installed = true;
  const texture = Texture.prototype.destroy;
  Texture.prototype.destroy = function (this: Texture, destroySource?: boolean) {
    remember(this, destroySource ? (this.source ?? null) : null);
    return texture.call(this, destroySource);
  };
  const source = TextureSource.prototype.destroy;
  TextureSource.prototype.destroy = function (this: TextureSource) {
    remember(this, null);
    return source.call(this);
  };
  diagnostics.fact('freed texture', () => block);
}

/** The destroys kept, newest first. */
export function latestFrees(): Freed[] {
  const out: Freed[] = [];
  for (let i = 1; i <= RING; i++) {
    const freed = ring[(next - i + RING) % RING];
    if (freed) out.push(freed);
  }
  return out;
}

/**
 * The calls that destroyed it, `lines` of them: past the Error's own line and this module's two frames (remember and
 * the hooked destroy), by place, as textureCheck.ts stackHere does: a built game is all one file.
 */
function calls(freed: Freed, lines = STACK_LINES) {
  return (freed.where.stack ?? '')
    .split('\n')
    .slice(3, 3 + lines)
    .map((line) => line.trim().replace(/^at /, ''))
    .join(' < ');
}

const seconds = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

/**
 * A frame failed to draw (display.ts): the stage is walked for what draws a freed texture, and the diagnostics say what
 * it is, its owner and who freed it, with the latest frees beside it. Once per failing stretch, EXPLAIN_MOST a page.
 * The block it made, or null when it walked nothing (no frees kept, or already explained enough).
 */
export function explainFreed(stage: Container): string | null {
  if (!installed || explained >= EXPLAIN_MOST) return null;
  explained++;
  const now = performance.now();
  const drawn: string[] = [];
  const walk = (node: Container, path: string) => {
    if (drawn.length >= DRAWN_MOST || !node.visible || !node.renderable || node.destroyed) return;
    // Every holder (textureHolders.ts): a Sprite's texture, a Graphics' fills and images, particles.
    for (const texture of texturesOf(node)) {
      if (!isFreed(texture) || drawn.length >= DRAWN_MOST) continue;
      const source = (texture as { _source?: TextureSource | null })._source ?? null;
      const freed = freedBy.get(texture) ?? (source ? freedBy.get(source) : undefined);
      const owner = ownerOf(node, world());
      drawn.push(
        `${path} (${owner || 'no owner'}) draws freed ${freed?.what ?? describeTexture(texture)}` +
          (freed ? `, freed ${seconds(now - freed.at)} before by ${calls(freed)}` : ', freed before this page kept frees'),
      );
    }
    node.children.forEach((child, i) => walk(child, `${path}/${i}:${nodeName(child)}`));
  };
  walk(stage, '');
  const latest = latestFrees()
    .slice(0, LATEST)
    .map((freed) => `${freed.what} ${seconds(now - freed.at)} before by ${calls(freed, 3)}`);
  const lines = [...(drawn.length ? drawn : ['nothing on the stage draws a freed texture (a mask, a filter or a render texture may)']), ...(latest.length ? ['latest frees:', ...latest] : [])];
  block = lines.join('\n  ');
  diagnostics.note('error', `render: ${drawn.length ? drawn[0].slice(0, 300) : 'no freed sprite on the stage'} (the freed texture fact has more)`);
  return block;
}
