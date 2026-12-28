/**
 * The display lost and given back, as a browser can do to a page left for another app (HOR-694). A run in play is paused,
 * its frame read, then the page hidden, the display taken away one of the ways below, the page shown again and the
 * display given back. The run must still be paused, and the same paused frame drawn again from real textures: read
 * back and compared with the one before, pixel by pixel. Then the run is taken up again (the tap on RETURN TO GAME)
 * and must play and draw.
 *
 *   node tools/harness/context-loss.ts [--modes lose,wipe,gpu-crash,blank,no-event,gone,gc] [--cycles 1]
 *     [--play 8] [--url http://localhost:5364/] [--port 9343] [--shots dir] [--log]
 *
 * The modes:
 *   lose       WEBGL_lose_context's loseContext, then restoreContext.
 *   wipe       as lose, and meanwhile every bitmap and canvas the textures hold is emptied (closed, cleared), as a
 *              browser that lost its GPU process can lose them: the game must make them again from their files.
 *   gpu-crash  Chrome's GPU process crashed (the browser's Browser.crashGpuProcess); Chrome gives the context back.
 *   blank      no event and the context up, but every texture gone from the GPU behind Pixi's back: coming back to
 *              the page must notice and upload everything again.
 *   no-event   the context lost, the page shown with it still gone, then given back, with neither event reaching the
 *              game (or Pixi): the game must hold the run, notice it back and take the context afresh.
 *   gone       the context lost with no event and never given back: the run must hold and the reload notice show,
 *              rather than a black screen.
 *   gc         no loss: Pixi's texture GC takes back every other texture the frame draws, as it does one a minute unseen,
 *              and the frame draws them again (HOR-1455), a closed bitmap (HOR-1249) made again from its file, and
 *              none of the textures beside them may come out blank: ?texturecheck reads
 *              back each image file's texture drawn (textureCheck.ts checkBlank) and the mode fails on any. The page
 *              stays shown, so its paused frame draws on (flames, lights): it's measured, not compared.
 *
 * A page loaded afresh while it was hidden (a new document: the token set before hiding gone) fails as such, with its
 * navigation type, whether Chrome discarded it and what Vite logged, not as a run that isn't paused (HOR-1494).
 *
 * Starts Vite on --url if nothing answers there. One muted headless Chrome (SwiftShader).
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { ChildProcess } from 'node:child_process';
import { Cdp, launch, sleep } from '../video/browser.ts';
import { ensureVite } from './vite.ts';
import { untilPlaying, waitFor } from './page.ts';

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string, fallback: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const MODES = ['lose', 'wipe', 'gpu-crash', 'blank', 'no-event', 'gone', 'gc'] as const;
type Mode = (typeof MODES)[number];

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const url = opt('url', 'http://localhost:5364/');
const port = Number(opt('port', '9343'));
const cycles = Number(opt('cycles', '1'));
const play = Number(opt('play', '8'));
const modes = opt('modes', MODES.join(',')).split(',') as Mode[];
for (const mode of modes) if (!MODES.includes(mode)) throw new Error(`no mode ${mode}: ${MODES.join(', ')}`);
const shots = flag('shots') ? resolve(opt('shots', '.')) : null;
if (shots) mkdirSync(shots, { recursive: true });

/** The largest mean difference (0-255 a channel) a frame drawn again may have from the one before. */
const SAME = 3;

/**
 * The stage drawn now and read back, as REPORT's screenshot is (renderer.extract; reading the canvas itself after
 * Chrome's GPU process crashed gives nothing): the share that isn't black, and the mean difference from the last look
 * (kept in the page as `__look`).
 */
const LOOK = `(() => {
  const r = game.app.renderer;
  const { pixels } = r.extract.pixels({ target: game.app.stage, frame: game.app.screen, resolution: 0.25 });
  let lit = 0;
  for (let i = 0; i < pixels.length; i += 4) if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 24) lit++;
  const before = window.__look;
  let diff = null;
  if (before && before.length === pixels.length) {
    let sum = 0;
    for (let i = 0; i < pixels.length; i++) if (i % 4 !== 3) sum += Math.abs(pixels[i] - before[i]);
    diff = sum / (pixels.length * 0.75);
  }
  window.__look = pixels;
  return { lit: lit / (pixels.length / 4), diff };
})()`;
interface Look {
  lit: number;
  diff: number | null;
}

/**
 * Sprites drawn now with a dead bitmap (closed, or 0 wide), after the wipe. One under a hidden parent isn't drawn, nor
 * made again until it is. A bitmap closed once its pixels are on the GPU (HOR-1249, textureOrigins.ts heldOnGpu)
 * still draws.
 */
const DEAD = `import('/src/game/textureOrigins.ts').then(({ heldOnGpu }) => {
  let dead = 0;
  const walk = (c) => {
    if (!c.visible || !c.renderable) return;
    const s = c.texture?.source;
    const r = s?.resource;
    if (r instanceof ImageBitmap && !r.width && !heldOnGpu(s)) dead++;
    for (const child of c.children ?? []) walk(child);
  };
  walk(game.app.stage);
  return dead;
})`;

/** Every texture source the renderer holds and the stage draws: what a lost GPU process can take with it. */
const SOURCES = `(() => {
  const r = game.app.renderer;
  const sources = new Set(Object.values(r.texture._managedTextures.items).filter(Boolean));
  const walk = (c) => {
    if (c.texture?.source) sources.add(c.texture.source);
    for (const child of c.children ?? []) walk(child);
  };
  walk(game.app.stage);
  return [...sources];
})()`;

/**
 * Empties every bitmap and canvas the textures hold, with the context away; and names those the game can't make again
 * (textureOrigins.ts, loaded as `__origins`, has no origin for them).
 */
const WIPE = `(({ originOf }) => {
  let bitmaps = 0, canvases = 0;
  const orphans = [];
  for (const s of ${SOURCES}) {
    const r = s.resource;
    const bitmap = r instanceof ImageBitmap && r.width > 0;
    const canvas = r instanceof HTMLCanvasElement;
    if ((bitmap || canvas) && !originOf(s)) orphans.push(\`\${s.label || 'unlabelled'} \${s.width}x\${s.height}\`);
    if (bitmap) { r.close(); bitmaps++; }
    else if (canvas) { r.getContext('2d')?.clearRect(0, 0, r.width, r.height); canvases++; }
  }
  return { bitmaps, canvases, orphans };
})(window.__origins)`;

/** Deletes every texture on the GPU behind Pixi's back, the context left up and no event sent. */
const BLANK = `(() => {
  const r = game.app.renderer;
  let deleted = 0;
  for (const s of Object.values(r.texture._managedTextures.items)) {
    const t = s?._gpuData?.[r.uid]?.texture;
    if (t) { r.gl.deleteTexture(t); deleted++; }
  }
  return deleted;
})()`;

/**
 * Pixi's texture GC on every other source the stage draws (TextureSource.unload, as GCSystem.run calls it on a texture
 * unused for gcMaxUnusedTime): they're uploaded again as they're next drawn.
 */
const GC = `(() => {
  const r = game.app.renderer;
  const drawn = new Set();
  const walk = (c) => {
    if (!c.visible || !c.renderable) return;
    const s = c.texture?.source;
    if (s && s._gpuData?.[r.uid]) drawn.add(s);
    for (const child of c.children ?? []) walk(child);
  };
  walk(game.app.stage);
  let unloaded = 0, i = 0;
  for (const s of drawn) if (i++ % 2 === 0) { s.unload(); unloaded++; }
  return { drawn: drawn.size, unloaded };
})()`;

/** Keeps the context's events from the game (and Pixi), as a browser that sends none. */
const SILENCE = `(() => {
  const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  window.__silence = stop;
  document.addEventListener('webglcontextlost', stop, true);
  document.addEventListener('webglcontextrestored', stop, true);
})()`;

/**
 * Pauses the run as the page hiding would, from play: a level-up card that comes between untilPlaying and the pause
 * (one every few seconds at ?speed=4) would keep `game.pause()` from pausing, and the cycle would measure the card.
 */
async function pauseInPlay(cdp: Cdp): Promise<boolean> {
  for (let tries = 0; tries < 5; tries++) {
    if (!(await untilPlaying(cdp, 60_000))) return false;
    if ((await cdp.evaluate<string>('(game.pause(), game.state)')) === 'paused') return true;
  }
  return false;
}

/**
 * What the page says of its own load, to tell the page shown again from one loaded afresh meanwhile (HOR-1494): the
 * token set before hiding is gone from a new document, and its navigation and wasDiscarded say how it came.
 */
const SAME_PAGE = (token: number) => `({ same: window.__contextLossPage === ${token}, nav: performance.getEntriesByType('navigation')[0]?.type ?? '?', discarded: document.wasDiscarded === true, state: typeof game === 'undefined' ? 'no game' : game.state })`;

/** Hides or shows the page as switching apps does: a real visibilitychange, from the page's lifecycle. */
async function setHidden(cdp: Cdp, hidden: boolean) {
  await cdp.send('Emulation.setFocusEmulationEnabled', { enabled: !hidden });
  await cdp.send('Page.setWebLifecycleState', { state: hidden ? 'frozen' : 'active' });
}

const pct = (n: number) => `${(n * 100).toFixed(0)}%`;

async function cycle(cdp: Cdp, top: Cdp, mode: Mode, n: number, snap: (label: string) => Promise<void>, vite: string[]): Promise<string[]> {
  const failures: string[] = [];
  const fail = (what: string) => failures.push(`${mode} ${n}: ${what}`);
  // A level-up card that came meanwhile is taken first, then the run paused as the page hiding pauses it.
  if (!(await pauseInPlay(cdp))) return [`${mode} ${n}: the run isn't in play to pause (${await cdp.evaluate<string>('game.state')})`];
  await sleep(500);
  const before = await cdp.evaluate<Look>(LOOK);
  await snap(`${mode}-${n}-before`);
  if (mode === 'gc') return [...failures, ...(await collected(cdp, n, before, snap))];
  if (mode === 'no-event' || mode === 'gone') await cdp.evaluate(SILENCE);
  // Loaded now: a hidden page is frozen, and loads nothing.
  if (mode === 'wipe') await cdp.evaluate("import('/src/game/textureOrigins.ts').then((m) => void (window.__origins = m))");
  const token = Date.now();
  await cdp.evaluate(`window.__contextLossPage = ${token}, window.__lose = game.app.renderer.gl.getExtension('WEBGL_lose_context'), true`);
  vite.length = 0;
  await setHidden(cdp, true);
  const hidden = await cdp.evaluate<boolean>('document.hidden');
  if (!hidden) fail('the page never hid');
  if (mode === 'gpu-crash') await top.send('Browser.crashGpuProcess');
  else if (mode === 'blank') console.log(`  ${await cdp.evaluate<number>(BLANK)} textures deleted on the GPU`);
  else await cdp.evaluate('window.__lose?.loseContext()');
  if (mode === 'wipe') {
    const wiped = await cdp.evaluate<{ bitmaps: number; canvases: number; orphans: string[] }>(WIPE);
    console.log(`  wiped ${wiped.bitmaps} bitmaps and ${wiped.canvases} canvases`);
    if (wiped.orphans.length) fail(`${wiped.orphans.length} textures with no origin to make them again from: ${wiped.orphans.slice(0, 5).join(', ')}`);
  }
  await sleep(1500);
  await setHidden(cdp, false);
  // Back on the page a moment with the context still gone: the game's frames find it so.
  if (mode === 'no-event') await sleep(1000);
  if (mode === 'lose' || mode === 'wipe' || mode === 'no-event') await cdp.evaluate('window.__lose?.restoreContext()');
  // The textures made again come in over the next frames: the files from the cache, decoded.
  // Gone, the notice waits RESTORE_WAIT (4 s) for the context to come back.
  await sleep(mode === 'gone' ? 6000 : 3000);
  // A page loaded again while it was hidden (HOR-1494: a run 'loading' or 'playing' afresh, `__lose` gone) holds a new
  // run: nothing of this cycle to compare. Said as such, with how it came, rather than as the run not paused.
  const page = await cdp.evaluate<{ same: boolean; nav: string; discarded: boolean; state: string }>(SAME_PAGE(token));
  if (!page.same) {
    const why = [`navigation ${page.nav}`, page.discarded && 'discarded by Chrome', vite.length && `Vite said: ${vite.slice(0, 3).join(' | ')}`].filter(Boolean).join(', ');
    console.log(`  back: a new page (${why}), ${page.state}`);
    fail(`the page was loaded again while hidden (${why}): its run is a new one, ${page.state}`);
    return failures;
  }
  const state = page.state;
  const notice = await cdp.evaluate<boolean>("!!document.getElementById('display-lost')");
  if (flag('log')) {
    const report = await cdp.evaluate<string>("import('/src/game/diagnostics.ts').then((d) => d.diagnosticsReport())");
    console.log(report.split('\n').filter((line) => /display|WebGL|blank|texture|render/i.test(line)).map((line) => `  | ${line}`).join('\n'));
  }
  await snap(`${mode}-${n}-back`);
  if (state !== 'paused') fail(`the run is ${state}, not paused`);
  if (mode === 'gone') {
    console.log(`  back: ${state}${notice ? ', the reload notice up' : ''}`);
    if (!notice) fail('no reload notice for a display lost without a word');
    return failures;
  }
  const after = await cdp.evaluate<Look>(LOOK);
  const dead = await cdp.evaluate<number>(DEAD);
  console.log(`  back: ${state}, ${pct(after.lit)} lit (before ${pct(before.lit)}), differs by ${after.diff?.toFixed(2)}${dead ? `, ${dead} sprites drawing dead bitmaps` : ''}${notice ? ', NOTICE UP' : ''}`);
  if (notice) fail('the display-lost notice is up');
  if (after.diff === null || after.diff > SAME) fail(`the paused frame isn't drawn again as it was (differs by ${after.diff?.toFixed(2)}, ${pct(after.lit)} lit against ${pct(before.lit)})`);
  if (dead) fail(`${dead} sprites still draw dead bitmaps`);
  // RETURN TO GAME: the tap that takes the run back up.
  await cdp.evaluate('game.resume()');
  await sleep(500);
  if (!(await untilPlaying(cdp, 30_000))) fail(`the run didn't resume (${await cdp.evaluate<string>('game.state')})`);
  await sleep(1500);
  const playing = await cdp.evaluate<Look>(LOOK);
  console.log(`  resumed: ${await cdp.evaluate<string>('game.state')}, ${pct(playing.lit)} lit`);
  await snap(`${mode}-${n}-resumed`);
  if (playing.lit < before.lit * 0.5) fail(`drawn black in play after it (${pct(playing.lit)} lit)`);
  return failures;
}

/** The gc mode, from the paused frame `before`: half its textures taken back by Pixi's GC, then drawn again. */
async function collected(cdp: Cdp, n: number, before: Look, snap: (label: string) => Promise<void>): Promise<string[]> {
  const failures: string[] = [];
  const fail = (what: string) => failures.push(`gc ${n}: ${what}`);
  // A page left showing (not hidden, as the other modes' is) draws on while paused: the flames, the lights, the act's
  // title fading. So the frame isn't compared pixel for pixel; what fails is a texture drawn blank on the GPU.
  await sleep(3000);
  before = await cdp.evaluate<Look>(LOOK);
  const { drawn, unloaded } = await cdp.evaluate<{ drawn: number; unloaded: number }>(GC);
  console.log(`  ${unloaded} of the ${drawn} textures drawn taken back`);
  // Drawn again next frame: those made again from their files land over the next frames.
  await sleep(3000);
  const after = await cdp.evaluate<Look>(LOOK);
  await snap(`gc-${n}-back`);
  const blank = await cdp.evaluate<{ texture: string; why: string; path: string }[]>('textureCheck.checkBlank().then(() => textureCheck.blank)');
  const display = await cdp.evaluate<string>("import('/src/game/diagnostics.ts').then(({ diagnostics }) => diagnostics.facts.get('display')?.() ?? '')");
  console.log(`  back: ${pct(after.lit)} lit (before ${pct(before.lit)}), differs by ${after.diff?.toFixed(2)}, ${blank.length} drawn blank; display ${display}`);
  for (const b of blank.slice(0, 8)) console.log(`    blank: ${b.texture} (${b.why})`);
  if (blank.length) fail(`${blank.length} textures drawn blank: ${blank.slice(0, 3).map((b) => b.texture).join(', ')}`);
  if (after.lit < before.lit * 0.5) fail(`drawn black after it (${pct(after.lit)} lit against ${pct(before.lit)})`);
  await cdp.evaluate('game.resume()');
  await sleep(500);
  if (!(await untilPlaying(cdp, 30_000))) fail(`the run didn't resume (${await cdp.evaluate<string>('game.state')})`);
  await sleep(1500);
  const playing = await cdp.evaluate<Look>(LOOK);
  console.log(`  resumed: ${await cdp.evaluate<string>('game.state')}, ${pct(playing.lit)} lit`);
  await snap(`gc-${n}-resumed`);
  if (playing.lit < before.lit * 0.5) fail(`drawn black in play after it (${pct(playing.lit)} lit)`);
  return failures;
}

async function main(mode: Mode) {
  const failures: string[] = [];
  const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'context-loss' });
  const { cdp } = browser;
  // The browser's own endpoint, for what no page may do: crashing the GPU process.
  const version = (await (await fetch(`http://127.0.0.1:${port}/json/version`)).json()) as { webSocketDebuggerUrl: string };
  const top = await Cdp.connect(version.webSocketDebuggerUrl);
  const errors: string[] = [];
  cdp.on('Runtime.exceptionThrown', (p) => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text));
  // Vite's own lines (a lost socket, a reload it asks for): what may have loaded the page again (HOR-1494).
  const vite: string[] = [];
  cdp.on('Runtime.consoleAPICalled', ({ args }: { args: { value?: unknown }[] }) => {
    const text = args.map((a) => String(a.value ?? '')).join(' ');
    if (text.startsWith('[vite]') && !/^\[vite\] connect(ing|ed)/.test(text)) vite.push(text.slice(0, 120));
  });
  let shot = 0;
  const snap = async (label: string) => {
    if (!shots) return;
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(shots, `desktop-${++shot}-${label}.png`), Buffer.from(data, 'base64'));
  };
  try {
    await cdp.send('Page.navigate', { url: `${url}?class=sorceress&god&smoke&speed=4${mode === 'gc' ? '&texturecheck' : ''}` });
    if (!(await waitFor(cdp, "game.state === 'playing'", 180_000))) throw new Error('the run never started');
    // Some play first: monsters in, their art loaded and drawn, the odd label and cut-out body on the ground.
    await sleep(play * 1000);
    // And gear on the floor beside her, its drop animations cut as it fell and landed (itemArt.ts, HOR-1303).
    await cdp.evaluate(
      "import('/src/game/pickups.ts').then(({ dropItem }) => { const { player } = game.world; for (let i = 0; i < 6; i++) dropItem(game.world, player.x - 75 + i * 30, player.y + 40); })",
    );
    await sleep(2000);
    for (let n = 1; n <= cycles; n++) failures.push(...(await cycle(cdp, top, mode, n, snap, vite)));
  } catch (error) {
    failures.push(`${mode}: ${(error as Error).message}`);
  } finally {
    top.close();
    await browser.close();
  }
  for (const e of errors) failures.push(`${mode}: page error: ${e}`);
  return failures;
}

let vite: ChildProcess | null = null;
const failures: string[] = [];
try {
  vite = await ensureVite(root, url);
  for (const mode of modes) {
    console.log(mode);
    failures.push(...(await main(mode)));
  }
} finally {
  vite?.kill('SIGTERM');
}
for (const f of failures) console.log(`FAIL ${f}`);
console.log(failures.length ? `${failures.length} failed` : 'ok');
process.exit(failures.length ? 1 : 0);
