/**
 * The render side of a bow Amazon's arrows (HOR-527): the scene of headless/arrows.ts, played in headless Chrome
 * (muted, WebGL on SwiftShader) on this checkout's Vite. Per frame it reports the gap between frames, the game's steps,
 * its scene prep (Game.render: lights, shadows, culling, the HUD), Pixi's render and the WebGL draw calls, averaged
 * over 15 s. SwiftShader fills on the CPU, so the gap is far longer than a GPU's; the JavaScript columns compare.
 *
 * Usage: node tools/harness/arrows-chrome.ts [0,50,100,200] ['&nolights&noshadows']
 * (the arrow counts to play, one Chrome each, and flags added to the page's query). Vite on 5391, Chrome's DevTools on 9431.
 */
import { launch, sleep } from '../video/browser.ts';
import { ensureVite } from './vite.ts';
const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const port = 5391;
const url = `http://localhost:${port}/`;
const vite = await ensureVite(root, url);
const counts = (process.argv[2] ?? '0,50,100,200').split(',').map(Number);
const extra = process.argv[3] ?? '';
const results: any[] = [];
for (const n of counts) {
  const browser = await launch({ port: 9431, width: 1280, height: 720, scale: 1, gpu: false, name: 'hor527', args: ['--mute-audio'] });
  const { cdp } = browser;
  try {
    await cdp.send('Runtime.enable');
    await cdp.send('Page.navigate', { url: `${url}?class=amazon&difficulty=hell&god&carry=endgame&t=1080&slots=10&seed=1${extra}` });
    for (let i = 0; i < 240; i++) {
      if (await cdp.evaluate<boolean>(`!!(window.game && window.game.world && ['playing','levelUp'].includes(window.game.state))`).catch(() => false)) break;
      await sleep(500);
    }
    const r = await cdp.evaluate(`(async () => {
      const N = ${n};
      const { fire } = await import('/src/game/strikes.ts');
      const { nearestEnemies } = await import('/src/game/combat.ts');
      const { syncPassives } = await import('/src/game/upgrades.ts');
      const g = window.game; const world = g.world;
      g.build.skills = [['magicArrow',8],['fireArrow',8],['freezingArrow',1],['immolationArrow',1],['strafe',1],['seekerArrow',1]].map(([id, level]) => ({ id, level, cooldown: 0 }));
      Object.assign(g.build.passives, { criticalStrike: 5, pierce: 5, slowMissiles: 2, dodge: 5, penetrate: 3, innerSight: 2 });
      syncPassives(world.player, g.build.passives);
      const gl = g.app.renderer.gl; let draws = 0;
      for (const fn of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced']) { const o = gl[fn] && gl[fn].bind(gl); if (o) gl[fn] = (...a) => { draws++; return o(...a); }; }
      let i = 0;
      const loose = () => {
        const p = world.player; const near = nearestEnemies(world, 8, 600);
        const t = near.length ? near[(Math.random() * near.length) | 0] : null;
        const a = t ? Math.atan2(t.y - p.y, t.x - p.x) + (Math.random() - 0.5) * 0.3 : Math.random() * 6.283;
        const k = i++ % 3;
        world.element = k === 2 ? 'magic' : 'physical';
        if (k === 0) fire(world, 'strafe', p.x, p.y, a, 680, { damage: 400, life: 0.9, radius: 5, missile: 'strafearrow' });
        else if (k === 1) fire(world, 'seekerArrow', p.x, p.y, a, 460, { damage: 600, life: 2.2, radius: 6, pierce: 5, missile: 'guidedarrow' });
        else fire(world, 'magicArrow', p.x, p.y, a, 520, { damage: 300, life: 1.1, radius: 6, missile: 'magicarrow' });
        world.element = null;
      };
      const time = (obj, name, into) => { const o = obj[name]; obj[name] = function (...a) { const t0 = performance.now(); try { return o.apply(this, a); } finally { into.ms += performance.now() - t0; } }; return () => (obj[name] = o); };
      const step = { ms: 0 }, prep = { ms: 0 }, pixi = { ms: 0 };
      const undo = [time(g, 'update', step), time(g, 'render', prep), time(g.app.renderer, 'render', pixi)];
      const frames = [];
      let last = 0;
      const tick = () => {
        g.pendingLevelUps = 0; g.slotPicks = []; if (g.state === 'levelUp') g.state = 'playing';
        let live = 0; for (const p of world.projectiles) if (!p.dead) live++;
        for (let k = live; k < N; k++) loose();
      };
      g.app.ticker.add(tick, null, 100);
      const sample = () => { const now = performance.now(); if (last) frames.push({ gap: now - last, step: step.ms, prep: prep.ms, pixi: pixi.ms, draws, flying: world.projectiles.length, sprites: g.layer.children.length }); last = now; step.ms = prep.ms = pixi.ms = 0; draws = 0; };
      g.app.ticker.add(sample, null, -100);
      await new Promise((r) => setTimeout(r, 4000));
      frames.length = 0;
      await new Promise((r) => setTimeout(r, 15000));
      g.app.ticker.remove(tick); g.app.ticker.remove(sample); undo.forEach((u) => u());
      const avg = (k) => Math.round(frames.reduce((s, f) => s + f[k], 0) / frames.length * 100) / 100;
      const p95 = (k) => { const s = frames.map((f) => f[k]).sort((a, b) => a - b); return Math.round(s[Math.floor(s.length * 0.95)] * 100) / 100; };
      return { arrows: N, frames: frames.length, gapMs: avg('gap'), gapP95: p95('gap'), stepMs: avg('step'), prepMs: avg('prep'), pixiMs: avg('pixi'), pixiP95: p95('pixi'), draws: avg('draws'), flying: avg('flying'), layerChildren: avg('sprites'), monsters: world.enemies.length };
    })()`);
    console.log(JSON.stringify(r));
    results.push(r);
  } finally {
    await browser.close();
  }
}
vite?.kill('SIGTERM');
process.exit(0);
