/**
 * Texture churn through a long session (HOR-8147, HOR-8044): how often the art is uploaded to the GPU again, made again
 * from its file, and freed while Pixi still binds it, act by act. A headless Chrome (a 1280×720 desktop) plays a god-mode Sorceress with Fire Bolt from --from through
 * act changes (each act boss left at 1 life once he's been up --fight seconds) and, with --terror N, Terror tiers N, N+1, ... one
 * after another (NEXT TIER as each clears), until --minutes of wall time have gone. Every 5 s it reads:
 *
 *   uploads   texImage2D calls with pixels (a texture's whole upload), their MB and the ms they took on the main thread
 *   gc        textures Pixi's GC unloaded from the GPU (60 s undrawn), by what they are (monsters, floor, items, ...)
 *   remade    textures made again from their file (textureOrigins.ts remade: a closed bitmap drawn again)
 *   closed    bitmaps closed once uploaded and their MB (textureOrigins.ts closedOnUpload)
 *   bound     PixiJS's "a 'textureSource' was destroyed while still bound to a shader" warnings, with who destroyed it
 *   stalls    the game's own stalls line (frameStats.ts), and its frames line
 *
 * and at the end, per act or tier, those counts' deltas. SwiftShader draws on the CPU, so stalls and frame rates are
 * the VM's, not a device's: compare the counts, and the upload ms between runs on one machine.
 *
 *   node tools/harness/texture-churn.ts [--from 0] [--speed 2] [--fight 20] [--minutes 20] [--terror 1]
 *     [--cow] [--class sorceress] [--first fireBolt] [--query k=v] [--url http://localhost:5376/] [--port 9355] [--json out.json]
 *
 * --cow plays the Cow tier (?terror=N&farm) for --minutes instead, as HOR-8044's Cow Level. Starts Vite on --url if
 * nothing answers there.
 */
import { writeFileSync } from 'node:fs';
import type { ChildProcess } from 'node:child_process';
import { launch, sleep } from '../video/browser.ts';
import { ensureVite } from './vite.ts';
import { press, stateOf, waitFor } from './page.ts';

const argv = process.argv.slice(2);
const flag = (name: string) => argv.includes(`--${name}`);
const opt = (name: string, fallback: string) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : fallback;
};

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const url = opt('url', 'http://localhost:5376/');
const port = Number(opt('port', '9355'));
const from = Number(opt('from', '0'));
const speed = Number(opt('speed', '2'));
const fight = Number(opt('fight', '20'));
const minutes = Number(opt('minutes', '20'));
const terror = Number(opt('terror', '0'));
const cow = flag('cow');
const query = opt('query', '');
const cls = opt('class', 'sorceress');
const firstSkill = opt('first', cls === 'sorceress' ? 'fireBolt' : '');

/** Counts the uploads and the bound-texture warnings from the page's first script. */
const PROBE = `(() => {
  const churn = (window.__churn = { uploads: 0, uploadBytes: 0, uploadMs: 0, maxUploadMs: 0, bound: 0, boundBy: {}, gc: 0, gcBy: {}, gcFiles: {} });
  for (const proto of [window.WebGLRenderingContext?.prototype, window.WebGL2RenderingContext?.prototype]) {
    if (!proto) continue;
    const tex = proto.texImage2D;
    proto.texImage2D = function (...args) {
      // (target, level, internalformat, format, type, source) or (target, level, internalformat, width, height, border,
      // format, type, pixels): an empty allocation (null pixels) is no upload.
      const source = args.length === 6 ? args[5] : args[8];
      const t = performance.now();
      const result = tex.apply(this, args);
      if (source) {
        const ms = performance.now() - t;
        const w = args.length === 6 ? source.width ?? 0 : args[3];
        const h = args.length === 6 ? source.height ?? 0 : args[4];
        churn.uploads++;
        churn.uploadBytes += w * h * 4;
        churn.uploadMs += ms;
        churn.maxUploadMs = Math.max(churn.maxUploadMs, ms);
      }
      return result;
    };
  }
  // Every fetch of a monster page (sprites/monsters/*.png|webp): the same page fetched again is its art let go and
  // decoded and uploaded again; with when, to tell a look swapped out for good from one asked for again at once.
  churn.pages = {};
  churn.refetch = 0;
  churn.soon = 0;
  const f = window.fetch;
  window.fetch = function (input, ...rest) {
    const u = String(input?.url ?? input);
    if (u.includes("sprites/monsters/") && /[.](png|webp)/.test(u)) {
      const now = performance.now();
      const seen = churn.pages[u];
      if (seen) {
        churn.refetch++;
        if (now - seen.at < 60000) churn.soon++;
        seen.n++;
        seen.at = now;
      } else churn.pages[u] = { n: 1, at: now };
    }
    return f.call(this, input, ...rest);
  };
  const warn = console.warn;
  console.warn = function (...args) {
    const text = args.map(String).join(' ');
    if (text.includes('destroyed while still bound')) {
      churn.bound++;
      // Who destroyed it: the first frames of the game's own code.
      const stack = (new Error().stack ?? '').split('\\n').filter((l) => l.includes('/src/')).slice(0, 3).map((l) => l.trim().replace(/^at /, '').replace(/\\(?https?:\\/\\/[^/]+/, '(').replace(/\\?[^:)]*/, ''));
      const key = stack.join(' < ') || 'unknown';
      churn.boundBy[key] = (churn.boundBy[key] ?? 0) + 1;
    }
    return warn.apply(this, args);
  };
})();`;

/** Patches TextureSource.unload once the renderer is up, to count what Pixi's GC takes back. */
const HOOK_GC = `(async () => {
  const { originOf } = await import('/src/game/textureOrigins.ts');
  const churn = window.__churn;
  if (churn.hooked) return true;
  const sources = Object.values(game.app.renderer.texture._managedTextures.items).filter(Boolean);
  if (!sources.length) return false;
  let proto = Object.getPrototypeOf(sources[0]);
  while (proto && !Object.prototype.hasOwnProperty.call(proto, 'unload')) proto = Object.getPrototypeOf(proto);
  if (!proto) return false;
  const unload = proto.unload;
  proto.unload = function () {
    // Only what's on the GPU: a GC unload of something uploaded.
    if (this._gpuData && Object.keys(this._gpuData).length && !this.destroyed && window.__inGc) {
      churn.gc++;
      const origin = originOf(this);
      const label = String((origin && 'url' in origin ? origin.url : origin ? 'drawn' : '') || this.label || '');
      const kind = /monsters\\//.test(label) ? 'monsters' : /floor|tiles|ground|lvl|act\\d/i.test(label) ? 'floor' : /items?\\//i.test(label) ? 'items' : /missiles\\//.test(label) ? 'missiles' : /heroes|chars|classes\\//i.test(label) ? 'hero' : label ? 'other' : 'unlabelled';
      churn.gcBy[kind] = (churn.gcBy[kind] ?? 0) + 1;
      const name = label.split('/d2/').pop() || this.constructor.name + ' ' + this.pixelWidth + 'x' + this.pixelHeight;
      churn.gcFiles[name] = (churn.gcFiles[name] ?? 0) + 1;
    }
    return unload.call(this);
  };
  // Only unloads inside the GC's run count (a destroy unloads too).
  const gc = game.app.renderer.gc;
  const run = gc.run;
  gc.run = function (...args) { window.__inGc = true; try { return run.apply(this, args); } finally { window.__inGc = false; } };
  // Each source Pixi uploads afresh (its first bind, or its first after the GC took it back), by its file: the same file
  // uploaded again is its art let go and decoded again, or taken back by the GC and made again.
  churn.files = {};
  churn.again = 0;
  churn.againSoon = 0;
  const textures = game.app.renderer.texture;
  const init = textures._initSource;
  textures._initSource = function (source) {
    const origin = originOf(source);
    const file = origin && 'url' in origin ? origin.url.split('/d2/').pop() : null;
    // A body's still (sprites.ts cutOutFrame): a frame cut from its death's page, counted apart.
    if (file && origin.crop) churn.stills = (churn.stills ?? 0) + 1;
    else if (file) {
      const now = performance.now();
      const seen = churn.files[file];
      if (seen) {
        churn.again++;
        if (now - seen.at < 60000) churn.againSoon++;
        seen.n++;
        seen.at = now;
      } else churn.files[file] = { n: 1, at: now };
    }
    return init.call(this, source);
  };
  churn.hooked = true;
  return true;
})()`;

const SAMPLE = `(async () => {
  const { diagnostics } = await import('/src/game/diagnostics.ts');
  const { remade, closedOnUpload } = await import('/src/game/textureOrigins.ts');
  const world = game.world;
  const c = window.__churn;
  const t = world ? world.time - world.actStart : 0;
  return {
    state: game.state,
    where: world ? (world.terror ? 'T' + world.terror.tier : 'Act ' + (world.act + 1)) + (world.terror?.farm || world.area?.id === 'farm' ? ' cow' : '') : 'none',
    clock: Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0'),
    boss: world?.actBoss ? (world.actBoss.dead ? 'dead' : 'up') : '',
    monsters: world ? world.enemies.filter((e) => !e.dead).length : 0,
    uploads: c.uploads, uploadMB: c.uploadBytes / 1e6, uploadMs: c.uploadMs, maxUploadMs: c.maxUploadMs,
    gc: c.gc, gcBy: { ...c.gcBy }, bound: c.bound, boundBy: { ...c.boundBy },
    pageFetches: Object.values(c.pages).reduce((n, p) => n + p.n, 0), pagesSeen: Object.keys(c.pages).length, refetch: c.refetch, soon: c.soon,
    stills: c.stills ?? 0,
    gcFiles: Object.entries(c.gcFiles).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([f, n]) => f + ' ×' + n),
    filesUp: Object.keys(c.files ?? {}).length, filesAgain: c.again ?? 0, filesAgainSoon: c.againSoon ?? 0,
    topAgain: Object.entries(c.files ?? {}).filter(([, f]) => f.n > 1).sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([file, f]) => file + ' ×' + f.n),
    remade: remade.sources, closed: closedOnUpload.bitmaps, closedMB: closedOnUpload.bytes / 1e6,
    bank: (world?.monsters.bytes ?? 0) / 1e6, bankPeak: (world?.monsters.peak ?? 0) / 1e6,
    stalls: diagnostics.facts.get('stalls')?.() ?? '', frames: diagnostics.facts.get('frames')?.() ?? '',
    display: diagnostics.facts.get('display')?.() ?? '',
  };
})()`;

type Sample = Record<string, any> & { wall: number };

let vite: ChildProcess | null = null;
const samples: Sample[] = [];
try {
  vite = await ensureVite(root, url);
  const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: false, name: 'texture-churn' });
  const { cdp } = browser;
  const errors: string[] = [];
  cdp.on('Runtime.exceptionThrown', (p) => errors.push(p.exceptionDetails?.exception?.description ?? p.exceptionDetails?.text));
  await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: PROBE });
  try {
    const run = terror || cow ? `terror=${terror || 1}${cow ? '&farm' : ''}&act=1` : `t=${from}`;
    await cdp.send('Page.navigate', { url: `${url}?class=${cls}&god${firstSkill ? `&first=${firstSkill}` : ''}&${run}&speed=${speed}&smoke${query ? `&${query}` : ''}` });
    if (!(await waitFor(cdp, "game.state === 'playing' || game.state === 'levelUp'", 240_000))) throw new Error('the run never started');
    while (!(await cdp.evaluate<boolean>(HOOK_GC))) await sleep(500);
    const start = Date.now();
    let bossUp = 0;
    let next = Date.now();
    let lastWhere = '';
    for (;;) {
      const state = await stateOf(cdp);
      if (state === 'levelUp') await press(cdp, '1', 200);
      // A tier cleared: its red "Terror N+1" portal (HOR-8286; a test run's starts the next tier at once).
      if (state === 'playing' && (terror || cow)) await cdp.evaluate("game.clearing?.ways?.[1] === 'next' && game.command('exitPortal', 1)").catch(() => {});
      if (Date.now() >= next) {
        next += 5000;
        const s: Sample = { wall: (Date.now() - start) / 1000, ...(await cdp.evaluate<Record<string, any>>(SAMPLE)) };
        samples.push(s);
        if (s.where !== lastWhere) {
          lastWhere = s.where;
          bossUp = 0;
        }
        console.log(
          `${s.wall.toFixed(0).padStart(5)} s ${String(s.state).padEnd(8)} ${String(s.where).padEnd(8)} ${String(s.clock).padStart(5)} mon ${String(s.monsters).padStart(3)}  uploads ${s.uploads} (${s.uploadMB.toFixed(0)} MB, ${s.uploadMs.toFixed(0)} ms, max ${s.maxUploadMs.toFixed(0)})  gc ${s.gc}  remade ${s.remade}  closed ${s.closed} (${s.closedMB.toFixed(0)} MB)  bound ${s.bound}  stills ${s.stills}  files ${s.filesUp} (again ${s.filesAgain}, <60 s ${s.filesAgainSoon})  pages ${s.pageFetches}/${s.pagesSeen} (again ${s.refetch}, <60 s ${s.soon})  bank ${s.bank.toFixed(0)}/${s.bankPeak.toFixed(0)}${s.boss ? `  boss ${s.boss}` : ''}`,
        );
        if (s.boss === 'up' && !bossUp) bossUp = Date.now();
      }
      if (bossUp && Date.now() - bossUp > fight * 1000) await cdp.evaluate('game.world.actBoss && !game.world.actBoss.dead && (game.world.actBoss.life = 1)').catch(() => {});
      if (Date.now() - start > minutes * 60_000) break;
      await sleep(250);
    }
    const last = samples[samples.length - 1];
    // Per act or tier: the counts' deltas from its first sample to the next one's.
    console.log('\nper act or tier (deltas):');
    let first = samples[0];
    const rows: string[] = [];
    for (let i = 1; i <= samples.length; i++) {
      const s = samples[i];
      if (s && s.where === first.where) continue;
      const end = samples[i - 1];
      rows.push(
        `  ${String(first.where).padEnd(8)} ${((end.wall - first.wall) / 60).toFixed(1).padStart(5)} min  uploads ${end.uploads - first.uploads} (${(end.uploadMB - first.uploadMB).toFixed(0)} MB, ${(end.uploadMs - first.uploadMs).toFixed(0)} ms)  gc ${end.gc - first.gc}  remade ${end.remade - first.remade}  closed ${end.closed - first.closed}  bound ${end.bound - first.bound}  stills ${end.stills - first.stills}  files uploaded again ${end.filesAgain - first.filesAgain} (<60 s ${end.filesAgainSoon - first.filesAgainSoon})  page fetches ${end.pageFetches - first.pageFetches} (again ${end.refetch - first.refetch}, <60 s ${end.soon - first.soon})`,
      );
      if (s) first = s;
    }
    console.log(rows.join('\n'));
    console.log(`\nthe whole: ${((last.wall) / 60).toFixed(1)} min, uploads ${last.uploads} (${last.uploadMB.toFixed(0)} MB, ${last.uploadMs.toFixed(0)} ms, max ${last.maxUploadMs.toFixed(0)}), gc ${last.gc} ${JSON.stringify(last.gcBy)}, remade ${last.remade}, closed ${last.closed} (${last.closedMB.toFixed(0)} MB), bound ${last.bound}, page fetches ${last.pageFetches} of ${last.pagesSeen} pages (again ${last.refetch}, within 60 s ${last.soon})`);
    console.log(`stills cut: ${last.stills}; files uploaded: ${last.filesUp}, again ${last.filesAgain} (within 60 s of the last ${last.filesAgainSoon}); most: ${last.topAgain.join(', ')}`);
    console.log(`GC took back: ${last.gcFiles.join(', ')}`);
    for (const [who, n] of Object.entries(last.boundBy)) console.log(`  bound ×${n}: ${who}`);
    console.log(`stalls: ${last.stalls}\nframes: ${last.frames}\ndisplay: ${last.display}`);
  } finally {
    await browser.close();
    if (errors.length) console.log(`\npage errors:\n  ${[...new Set(errors)].slice(0, 10).join('\n  ')}`);
  }
} finally {
  vite?.kill('SIGTERM');
  const json = opt('json', '');
  if (json) writeFileSync(json, JSON.stringify(samples, null, 1));
}
