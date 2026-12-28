/**
 * HOR-7092's built online screens shot beside the design's: each state (states.ts) in one muted headless Chrome, at
 * a desktop's size, some in Korean, into docs/design/online-screens-built/ (git-ignored: the shots show D2's
 * art), with index.html beside them, the contact sheet, each built shot next to the design pass's of the same name
 * (docs/design/online-screens-shots/, where the checkout has them). A dev server of this checkout on --url's port,
 * started if nothing answers. Take tools/heavy-lock.sh first.
 *
 *   node tools/online-screens/shots.ts [--only id,id] [--url http://localhost:5393/play/] [--port 24713]
 */
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureVite } from '../harness/vite.ts';
import { launch, sleep, type Browser } from '../video/browser.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
};
const root = fileURLToPath(new URL('../..', import.meta.url));
const out = join(root, 'docs/design/online-screens-built');
const design = join(root, 'docs/design/online-screens-shots');
const url = opt('url', 'http://localhost:5393/play/');
const port = Number(opt('port', '24713'));
const only = opt('only', '').split(',').filter(Boolean);

type Scene = 'front' | 'camp' | 'run';
const FRONT = 'menu-offline offline offline-due options-game saves-start-over start-over-ask menu-online connecting sign-in sign-in-email sign-in-cancelled turnstile browser-wait code code-new code-wrong code-locked code-error name name-bad welcome account profile standing-note standing appeal appeal-sent copy copy-nothing copy-replace queue delete deleted unreachable unreachable-kept kept kept-hardcore kept-replace closed closed-signed-out closed-signed-in closed-copy-replace closed-update old-web banned note-unreachable note-signed-out note-full note-banned note-copied note-copied-closed note-copy-failed camp-starting'.split(' ');
const CAMP = 'camp-unreachable camp-start-refused camp-locked camp-locked-elsewhere camp-locked-rest camp-rest-ask camp-locked-cleared camp-locked-died camp-elsewhere camp-full camp-closed camp-old camp-reload-ended camp-reload-ended-hc camp-lost-ended camp-lost-ended-hc camp-server-ended camp-training camp-menu camp-menu-offline book-board book-you book-siege'.split(' ');
const RUN = 'run-lost run-lost-hc run-back run-pause run-pause-over run-pause-warn'.split(' ');
/** Korean, where the lines are longest. */
const KO = new Set(['menu-offline', 'offline', 'offline-due', 'options-game', 'saves-start-over', 'start-over-ask', 'camp-menu-offline', 'sign-in', 'sign-in-email', 'profile', 'code-wrong', 'welcome', 'account', 'queue', 'delete', 'banned', 'note-unreachable', 'camp-lost-ended-hc', 'camp-locked', 'camp-locked-elsewhere', 'camp-elsewhere', 'run-lost-hc', 'run-pause', 'book-board', 'book-siege']);

/** The page's size: a desktop window. */
const SIZE = { width: 1200, height: 800, scale: 1 };

const QUERY: Record<Scene, string> = { front: 'shots', camp: 'shots&camp', run: 'class=sorceress&god&first=fireBolt&shots' };
const READY: Record<Scene, string> = {
  front: '!!window.game?.frontend?.open',
  camp: "window.game?.state === 'camp' && !!window.game?.camp",
  run: "!!window.game?.world && (window.game.state === 'playing' || window.game.state === 'levelUp')",
};

interface Shot {
  file: string;
  id: string;
  lang: 'en' | 'ko';
}
const shots: Shot[] = [];

async function scene(browser: Browser, s: Scene, ids: string[], lang: 'en' | 'ko') {
  const { cdp } = browser;
  const todo = ids.filter((id) => !only.length || only.includes(id));
  if (!todo.length) return;
  const { identifier } = await cdp.send('Page.addScriptToEvaluateOnNewDocument', {
    source: `localStorage.setItem('d2-survivors/audio/v2', '{"muted":true}'); localStorage.setItem('d2s:lang', '${lang}'); localStorage.setItem('d2-survivors/class/v1', 'sorceress');`,
  });
  await cdp.send('Page.navigate', { url: `${url}?${QUERY[s]}` });
  await sleep(1500);
  for (let i = 0; !(await cdp.evaluate(`!!(${READY[s]})`).catch(() => false)); i++) {
    if (i === 40 && s === 'front') await cdp.evaluate('window.game?.frontend?.context.nav.menu()').catch(() => {});
    if (i === 40 && s === 'camp') await cdp.evaluate('window.game?.enterCamp?.()').catch(() => {});
    if (i > 900) throw new Error(`${s} ${lang}: never ready`);
    await sleep(200);
  }
  if (s === 'front') await cdp.evaluate('window.game.frontend.context.nav.menu()');
  await sleep(s === 'run' ? 6000 : 2500);
  // The run's first card, if it's up, taken as a player would (pagekit.ts firstCard).
  if (s === 'run') await cdp.evaluate("if (window.game.state === 'levelUp') window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', code: 'Digit1' }))");
  await cdp.evaluate(`import('/tools/online-screens/states.ts').then((m) => (window.__built = m))`);
  for (const id of todo) {
    const name = `${id}${lang === 'ko' ? '-ko' : ''}`;
    // What the last state left: the front end's screen (back to the menu, or off the world), banners, the book.
    await cdp.evaluate(`(() => {
      const g = window.game;
      g.hud.clearNotices();
      if (g.leaderboard?.close) g.leaderboard.close();
      if (${s !== 'front'}) g.frontend.hide();
      if (g.state === 'town' || g.state === 'paused') g.state = ${s === 'run' ? "'playing'" : "'camp'"};
    })()`);
    await cdp.evaluate(`window.__built.show(${JSON.stringify(id)})`);
    await sleep(id.startsWith('book') ? 2500 : 1100);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(join(out, `${name}.png`), Buffer.from(data, 'base64'));
    shots.push({ file: `${name}.png`, id, lang });
    console.log(`  ${name}`);
  }
  await cdp.send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
}

mkdirSync(out, { recursive: true });
const vite = await ensureVite(root, url);
try {
  const browser = await launch({ port, ...SIZE, gpu: process.platform === 'darwin', name: 'online-built' });
  try {
    for (const lang of ['en', 'ko'] as const) {
      const want = (id: string) => lang === 'en' || KO.has(id);
      await scene(browser, 'front', FRONT.filter(want), lang);
      await scene(browser, 'camp', CAMP.filter(want), lang);
      await scene(browser, 'run', RUN.filter(want), lang);
    }
  } finally {
    await browser.close();
  }
} finally {
  vite?.kill('SIGTERM');
}

// The contact sheet: every built shot in the folder (a partial run's too) under its state's name, the design's of the
// same name beside it.
const all: Shot[] = readdirSync(out)
  .filter((file) => file.endsWith('.png'))
  .map((file) => {
    const name = file.slice(0, -4);
    const lang = name.endsWith('-ko') ? 'ko' : 'en';
    return { file, id: lang === 'ko' ? name.slice(0, -3) : name, lang };
  });
const ids = [...new Set(all.map((s) => s.id))];
const order = [...FRONT, ...CAMP, ...RUN].filter((id) => ids.includes(id));
const sorted = (a: Shot, b: Shot) => (a.lang === b.lang ? 0 : a.lang === 'en' ? -1 : 1);
all.sort(sorted);
const designed = (file: string) => (existsSync(join(design, file)) ? `../online-screens-shots/${file}` : null);
const cell = (s: Shot) => {
  const was = designed(s.file);
  return `<div class="pair"><figure><a href="${s.file}"><img src="${s.file}" loading="lazy" alt="${s.id} built"></a><figcaption>built: ${s.file}</figcaption></figure>${
    was ? `<figure class="was"><a href="${was}"><img src="${was}" loading="lazy" alt="${s.id} designed"></a><figcaption>design: ${s.file}</figcaption></figure>` : ''
  }</div>`;
};
const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Online screens built</title>
<style>
body{margin:0;padding:16px;background:#0b0b0b;color:#c7b377;font:15px/1.4 Georgia,serif}
h1{font-size:22px;margin:0 0 4px}p{margin:0 0 16px;color:#999}
section{border-top:1px solid #333;padding:14px 0}
h2{font-size:17px;margin:0 0 8px;color:#e8dcae}
.row{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start}
.pair{display:flex;gap:8px;align-items:flex-start}
figure{margin:0}figure img{display:block;border:1px solid #333;background:#000}
.was img{opacity:.85;border-color:#5a4a2a}
.pair img{width:min(480px,44vw)}
figcaption{font:12px monospace;color:#888;margin-top:4px}
</style></head><body>
<h1>Online screens: built (HOR-7092)</h1>
<p>Each moment as the game's own code draws it (tools/online-screens/states.ts), the design pass's shot of the same name beside it where there is one. The words and the decisions: docs/design/2026-11-08-online-screens.md. Click a shot for its full size.</p>
${order.map((id) => `<section id="${id}"><h2>${id}</h2><div class="row">${all.filter((s) => s.id === id).map(cell).join('')}</div></section>`).join('\n')}
</body></html>`;
writeFileSync(join(out, 'index.html'), html);
console.log(`${shots.length} shots in ${out}`);
