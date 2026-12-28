/**
 * A video of Akara's respec (HOR-2302), played as a player would in one headless Chrome on the dev build: a kept
 * Terror hero of `--class`, her build drafted in the page by the game's own modules (level-ups and chests, her
 * evolutions with them), in the camp; a click on Akara, Reset twice, then the re-draft: each hand's evolution card
 * taken (or, with `--pass`, that evolution passed over until the last hand), each other pick from her wanted list,
 * by real clicks on the cards; Done on a last hand left; the camp after, her skill tree open. The screen is recorded
 * as it plays (the DevTools screencast) and put together with ffmpeg; every hand, and the build before and after, are
 * printed, and checked: an evolution she holds after was a card she took.
 *
 * Usage (it starts its own Vite on --url's port if nothing answers there, and stops it after):
 *   node tools/harness/respec-video.ts [--class amazon|paladin] [--pass fend] [--lang en|ko] [--out dir]
 *     [--url http://localhost:5197/] [--port 9341]
 * Writes <out>/respec-<class>.mp4.
 */
import type { ChildProcess } from 'node:child_process';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch, sleep, type Cdp } from '../video/browser.ts';
import { press, waitFor } from './page.ts';
import { ensureVite } from './vite.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};

const root = decodeURIComponent(new URL('../..', import.meta.url).pathname);
const url = opt('url', 'http://localhost:5197/');
const port = Number(opt('port', '9341'));
const cls = opt('class', 'amazon');
const lang = opt('lang', 'en');
const pass = opt('pass', '');
const out = resolve(opt('out', 'tools/harness/reports/hor-2302'));
mkdirSync(out, { recursive: true });
const game = new URL('play/', url).href;

/** What each class's kept hero drafted toward (her level-ups' first want), and what her re-draft wants. */
const WANTS: Record<string, string[]> = {
  amazon: ['jab', 'evade', 'coldArrow', 'dodge', 'slowMissiles', 'multipleShot', 'criticalStrike', 'powerStrike', 'innerSight', 'penetrate', 'pierce', 'guidedArrow'],
  paladin: ['holyBolt', 'holyShock', 'blessedHammer', 'concentration', 'zeal', 'might', 'charge', 'vigor', 'conviction', 'holyFreeze', 'blessedAim'],
};
const wants = WANTS[cls] ?? [];

/** The kept Terror hero, drafted in the page: `levels` level-ups, each her first want on offer, a chest every five. */
const SAVE = `(async () => {
  const cls = ${JSON.stringify(cls)};
  const wants = ${JSON.stringify(wants)};
  await import('/src/game/skills.ts');
  const meta = await import('/src/game/meta.ts');
  const up = await import('/src/game/upgrades.ts');
  const res = await import('/src/game/resume.ts');
  const classes = await import('/src/game/classes/index.ts');
  const players = await import('/src/game/player.ts');
  const belts = await import('/src/game/belt.ts');
  const items = await import('/src/game/items.ts');
  const life = await import('/src/game/life.ts');
  const kit = classes.kitFor(cls);
  const build = up.newBuild(kit, 'normal');
  build.slots = 10;
  const player = players.newPlayer(cls, {});
  const world = { difficulty: 'hell', time: 0, kills: 0, gold: 0, act: 4, actStart: 0, player, events: [], belt: belts.newBelt(2), enemies: [], pickups: [] };
  let run = { xp: 0, level: 1, pendingLevelUps: 0, pendingChests: [], buildFullAt: null };
  const host = {
    get world() { return world; }, get build() { return build; }, cls: () => cls, difficulty: () => world.difficulty,
    run: () => run, setRun: (r) => { run = r; }, gearTotals: () => items.gearTotals({}),
    reset() {}, hold() {}, loadSkillArt: async () => {}, settle() {}, travel: async () => {},
  };
  for (let i = 0; i < 89; i++) {
    run.level++;
    build.level = player.level = run.level;
    (build.history ??= []).push('level');
    life.gainLevelLife(player);
    items.gearLevelUp(player, host.gearTotals(), run.level - 1);
    const choices = up.rollChoices(build);
    const rank = (c) => { const i = wants.indexOf(c.id ?? ''); return i < 0 ? 99 : i; };
    const choice = [...choices].sort((a, b) => rank(a) - rank(b))[0];
    up.applyChoice(build, world, choice);
    if (i % 5 === 4) up.openChest(build, world, i % 10 === 9);
  }
  world.time = 1800;
  const snapshot = JSON.parse(JSON.stringify(res.takeSnapshot(host)));
  const save = meta.loadSave(cls);
  save.waypointFound = true;
  // Akara has asked her after Cain already (HOR-1634): a click on her is her menu.
  save.searchAsked = { ...save.searchAsked, [cls]: 'hell' };
  save.unlocked = { ...save.unlocked, [cls]: 'hell' };
  // The class's one hero (HOR-2240), banked as her last tier fell.
  meta.bankHero(save, snapshot);
  // Her Terror tiers open, as Hell's Baal opened them (terror.ts openTerror).
  (await import('/src/game/terror.ts')).openTerror(save, cls);
  meta.writeSave(save, true);
  localStorage.setItem('d2-survivors/class/v1', cls);
  const read = res.readSavedRun(JSON.parse(JSON.stringify(snapshot)), cls);
  if (!res.readSnapshot(JSON.parse(JSON.stringify(snapshot)), cls, 'terror', true)) return 'REFUSED ' + JSON.stringify({ read: !!read, difficulty: read?.difficulty, act: read?.act, chests: read?.run.pendingChests.length, kills: read?.world.kills, revives: read?.hero.revives, terror: read?.run.terror, slots: read && up.skillSlots(read.build) });
  return snapshot.build.skills.map((s) => s.id + ' ' + s.level).join(', ');
})()`;

/** A world point's place in the page (CSS px). */
const pagePoint = (cdp: Cdp, at: string) =>
  cdp.evaluate<{ x: number; y: number }>(`(() => {
    const p = ${at};
    const rect = game.app.canvas.getBoundingClientRect();
    const k = rect.width / game.app.screen.width;
    return { x: rect.left + (game.layer.position.x + p.x * game.scale) * k, y: rect.top + (game.layer.position.y + p.y * game.scale) * k };
  })()`);

/** The middle of the first element `selector` finds that shows, or null. */
const middle = (cdp: Cdp, selector: string) =>
  cdp.evaluate<{ x: number; y: number } | null>(`(() => {
    const node = [...document.querySelectorAll(${JSON.stringify(selector)})].find((n) => n.getBoundingClientRect().width > 0);
    if (!node) return null;
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);

/** The pointer glides to `to`, as a hand moves it, so the video shows where it goes. */
let pointer = { x: 640, y: 360 };
async function glide(cdp: Cdp, to: { x: number; y: number }) {
  for (let i = 1; i <= 12; i++) {
    const x = pointer.x + ((to.x - pointer.x) * i) / 12;
    const y = pointer.y + ((to.y - pointer.y) * i) / 12;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await sleep(25);
  }
  pointer = to;
}

async function click(cdp: Cdp, at: { x: number; y: number }) {
  await glide(cdp, at);
  await sleep(250);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: at.x, y: at.y, button: 'left', clickCount: 1 });
  await sleep(80);
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: at.x, y: at.y, button: 'left', clickCount: 1 });
}

/** The page drawn as it changes, each frame with its time, for ffmpeg after. */
async function record(cdp: Cdp, dir: string) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const frames: { file: string; t: number }[] = [];
  const listener = (p: any) => {
    const file = join(dir, `${String(frames.length).padStart(6, '0')}.jpg`);
    writeFileSync(file, Buffer.from(p.data, 'base64'));
    frames.push({ file, t: p.metadata.timestamp });
    void cdp.send('Page.screencastFrameAck', { sessionId: p.sessionId }).catch(() => {});
  };
  cdp.on('Page.screencastFrame', listener);
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 85, maxWidth: 1280, maxHeight: 720, everyNthFrame: 1 });
  return async (file: string) => {
    await cdp.send('Page.stopScreencast');
    cdp.off('Page.screencastFrame', listener);
    // Each frame held until the next came; the last for a second.
    const lines = ['ffconcat version 1.0'];
    frames.forEach((f, i) => {
      lines.push(`file '${f.file}'`, `duration ${((frames[i + 1]?.t ?? f.t + 1) - f.t).toFixed(3)}`);
    });
    lines.push(`file '${frames.at(-1)!.file}'`);
    const list = join(dir, 'frames.txt');
    writeFileSync(list, lines.join('\n'));
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-vf', 'fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '20', '-movflags', '+faststart', file]);
    rmSync(dir, { recursive: true, force: true });
    return frames.length;
  };
}

/** The build the HUD shows: the re-draft's while it runs, the camp's hero's after. */
const buildNow = (cdp: Cdp) =>
  cdp.evaluate<string>(`(async () => {
    const up = await import('/src/game/upgrades.ts');
    const b = game.build;
    const kept = game.save.heroes?.[${JSON.stringify(cls)}]?.kept;
    const slots = b.skills.length + '/' + up.skillSlots(b) + ' skills, ' + Object.keys(b.passives).length + '/' + up.passiveSlots(b) + ' passives';
    return b.skills.map((s) => s.id + ' ' + s.level).join(', ') + ' | ' + Object.entries(b.passives).map(([id, l]) => id + ' ' + l).join(', ') + ' | trees ' + b.trees.join('/')
      + ' || ' + slots + ', picks held ' + up.heldPicks(b.kit, b) + ', owed ' + (kept?.run.redraft ?? 0) + ', unspent stat points ' + (b.unspent ?? 0);
  })()`);

/** The cards up, as the D2 HUD holds them: each one's key, title and subtitle. */
const cards = (cdp: Cdp) =>
  cdp.evaluate<{ key: string; title: string; subtitle: string }[]>(`(game.hud.d2?.offer?.views ?? []).map((v) => ({ key: v.key, title: v.title, subtitle: v.subtitle }))`);

let vite: ChildProcess | null = null;
const browser = await launch({ port, width: 1280, height: 720, scale: 1, gpu: true, name: 'respec-video' });
const { cdp } = browser;
let failed = false;
const taken = new Set<string>();
try {
  vite = await ensureVite(root, url);
  await cdp.send('Page.navigate', { url: `${game}?home` });
  await sleep(2000);
  await cdp.evaluate(`(localStorage.clear(), localStorage.setItem('d2s:lang', ${JSON.stringify(lang)}), localStorage.setItem('d2s:files', 'hosted'), 1)`);
  // Written on the landing, where no game holds the save to write it back over.
  console.log(`kept hero: ${await cdp.evaluate<string>(SAVE)}`);
  await cdp.send('Page.navigate', { url: `${game}?camp` });
  if (!(await waitFor(cdp, 'window.game && game.frontend?.open', 120_000))) throw new Error('the title never came');
  if (!(await cdp.evaluate<boolean>(`!!game.save.heroes?.[${JSON.stringify(cls)}]?.kept`))) throw new Error('the save refused the kept hero');
  await cdp.evaluate('game.frontend.context.nav.heroSelect()');
  if (!(await waitFor(cdp, `game.state === 'camp' && game.camp && game.camp.heroes.length >= 0 && game.kit.id === ${JSON.stringify(cls)}`, 120_000))) throw new Error('PLAY never led into the camp');
  await sleep(3000);
  console.log(`before: ${await buildNow(cdp)}`);

  const finish = await record(cdp, join(out, `frames-${cls}`));
  // Her skill tree first, as she stands: her evolutions.
  await press(cdp, 'T', 2500);
  await press(cdp, 'T', 600);
  // Beside Akara, then a click on her.
  await cdp.evaluate(`(() => { const s = game.camp.view.spots().find((s) => s.id === 'akara'); game.world.player.x = s.x + 110; game.world.player.y = s.y + 70; game.walkTarget = null; })()`);
  await sleep(1200);
  await click(cdp, await pagePoint(cdp, `(() => { const s = game.camp.view.spots().find((s) => s.id === 'akara'); return { x: s.x, y: s.y - 40 }; })()`));
  if (!(await waitFor(cdp, "!document.getElementById('npc-menu').classList.contains('hidden')", 15_000))) throw new Error(`Akara's menu never opened (${await cdp.evaluate('game.state + " " + game.camp?.talkTo')})`);
  await sleep(1500);
  // Reset, then again to take it.
  for (let i = 0; i < 2; i++) {
    const line = await middle(cdp, '.npc-line');
    if (!line) throw new Error("Akara's menu has no line");
    await click(cdp, line);
    await sleep(1500);
  }
  if (!(await waitFor(cdp, "game.state === 'levelUp'", 10_000))) throw new Error('the re-draft never opened');

  // The re-draft, hand by hand.
  for (let hand = 1; hand < 60; hand++) {
    if (!(await waitFor(cdp, "game.state === 'levelUp' && (game.hud.d2?.offer?.views?.length ?? 0) > 0", 8_000))) break;
    await sleep(900);
    const up = await cards(cdp);
    const done = await cdp.evaluate<string>("document.getElementById('skip').textContent");
    console.log(`hand ${hand}: ${up.map((c) => `${c.title} [${c.subtitle}]`).join(' · ')}${done.startsWith('Done') ? '  (Done)' : ''}`);
    // Each evolution taken, but the one she passes over (--pass), which comes back on her last hand for Done.
    let i = up.findIndex((c) => c.subtitle.startsWith('Evolve ') && c.key !== `skill:${pass}`);
    if (i < 0) {
      const rank = (key: string) => {
        const at = wants.indexOf(key.split(':')[1] ?? '');
        return at < 0 ? 99 : at;
      };
      i = up.map((c, j) => [rank(c.key), j] as const).filter(([, j]) => !up[j].subtitle.startsWith('Evolve ')).sort((a, b) => a[0] - b[0])[0]?.[1] ?? -1;
    }
    if (i < 0) {
      // Nothing she wants: Done, on a last hand of evolutions alone.
      await sleep(2000);
      const button = await middle(cdp, '#skip');
      if (button) await click(cdp, button);
      break;
    }
    const evolving = up[i].subtitle.startsWith('Evolve ');
    if (evolving) taken.add(up[i].key.split(':')[1]);
    // Time to read an evolution's card before it's taken.
    await sleep(evolving ? 2200 : 800);
    const at = await middle(cdp, `#choices > :nth-child(${i + 1})`);
    if (!at) throw new Error(`card ${i + 1} isn't on screen`);
    await click(cdp, at);
    await sleep(700);
  }
  if (!(await waitFor(cdp, "game.state === 'camp'", 15_000))) throw new Error('the re-draft never gave back the camp');
  await sleep(3000);
  // The camp's hero as she now is: her skill tree.
  await press(cdp, 'T', 3500);
  await press(cdp, 'T', 1500);
  const file = join(out, `respec-${cls}${pass ? `-pass-${pass}` : ''}${lang === 'en' ? '' : `-${lang}`}.mp4`);
  const frames = await finish(file);
  const after = await buildNow(cdp);
  console.log(`after: ${after}`);
  console.log(`evolutions taken: ${[...taken].join(', ') || 'none'}`);
  const evolved = await cdp.evaluate<string[]>(`(async () => { const c = await import('/src/game/classes/index.ts'); return game.build.skills.filter((s) => c.ALL_SKILLS[s.id].evolved).map((s) => s.id); })()`);
  const unpicked = evolved.filter((id) => !taken.has(id));
  if (unpicked.length) throw new Error(`evolutions she never picked: ${unpicked.join(', ')}`);
  console.log(`${file} (${frames} frames)`);
} catch (e) {
  failed = true;
  console.error(e);
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' }).catch(() => ({ data: '' }));
  if (data) writeFileSync(join(out, `failed-${cls}.png`), Buffer.from(data, 'base64'));
} finally {
  await browser.close();
  vite?.kill('SIGTERM');
}
process.exit(failed ? 1 : 0);
