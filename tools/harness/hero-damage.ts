/**
 * The hero damage diff (HOR-6469): saved heroes rebuilt on two versions of the code, and each skill's damage as her
 * character screen reads it, side by side, in seconds and with no run played (heroDamage.ts). What a played test
 * (live-heroes.ts) would take an hour to show of a change to a formula, a skill or her speed, this shows first.
 *
 * Usage:
 *   node tools/harness/hero-damage.ts --heroes <dir> [--against <commit|checkout>] [--root <checkout>] [--only <regex>]
 *       [--out <file.md>] [--json <file.json>] [--keep] [--parity]
 *
 * --heroes is a live-heroes.ts folder's heroes/ (its heroes.json names them; picks.json beside it gives each hero's
 * live damage sources, which weigh her skills), or any folder of checkpoint saves (tools/harness/heroes/). Each hero is
 * read once: a wall test's steps and a DPS test's tiers are the same hero. --root's code (this checkout by default) is
 * read against --against's: a checkout's folder, or a commit (against.ts makes it a worktree, removed after unless
 * --keep). Without --against, --root's read alone. Each code is read in a process of its own, its modules loaded
 * through Vite from its own folder (headless/boot.ts loader), so any commit reads with its own code. --parity also reads
 * one hero a class through the game itself (her Terror run started, her character screen read, about 2 s a hero) and
 * says whether the two agree: the tool's rebuild copies Game.ts's steps, and this is what holds it to them.
 *
 * The read side: node tools/harness/hero-damage.ts --read --root <checkout> --heroes <dir> --json <file> [--only <regex>]
 */
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { against } from './against.ts';
import { compareHeroes, diffMarkdown, GAME_MODULES, heroKey, readHero, readMarkdown, useTables, type HeroRead, type Modules } from './heroDamage.ts';

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name: string) => args.includes(`--${name}`);
const here = fileURLToPath(new URL('../..', import.meta.url));

interface Listed {
  id: string;
  cls: string;
  archetype: string;
  file: string;
}

/** The folder's heroes, each once: heroes.json's (live-heroes.ts), else every checkpoint save in it. */
function listHeroes(dir: string, only: RegExp | null): Listed[] {
  const listed: Listed[] = [];
  const index = join(dir, 'heroes.json');
  const made = existsSync(index) ? (JSON.parse(readFileSync(index, 'utf8')) as { made?: { id: string; cls: string; archetype: string }[] }).made : undefined;
  if (Array.isArray(made)) {
    for (const h of made) listed.push({ id: h.id, cls: h.cls, archetype: h.archetype, file: join(dir, `${h.id}.json`) });
  } else {
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.json')).sort()) {
      const file = JSON.parse(readFileSync(join(dir, name), 'utf8'));
      if (file?.checkpoint && file.meta?.cls) listed.push({ id: name.slice(0, -5), cls: file.meta.cls, archetype: file.meta.build ?? '', file: join(dir, name) });
    }
  }
  const seen = new Set<string>();
  return listed.filter((h) => {
    const key = heroKey(h.id);
    if (seen.has(key) || (only && !only.test(h.id))) return false;
    seen.add(key);
    return true;
  });
}

/** A hero read both ways (--parity): the tool's skills against the game's own screen in her run, each damage a second. */
export interface Parity {
  id: string;
  /** Skills whose damage a second differs by more than a thousandth, or that one side has and the other not. */
  apart: { skill: string; tool: number | null; game: number | null }[];
  error?: string;
}

/**
 * The hero as the game itself has her (--parity): a page booted as the harness boots one (headless/boot.ts), her save
 * loaded whole and her Terror run started as the campfire starts it (job.ts startSaved), and her in-run character
 * screen's skills (Game.characterView): what the tool's rebuild must match. About 2 s a hero.
 */
async function gameRead(l: any, file: string, cls: string): Promise<{ id: string; perSecond: number | null }[]> {
  const { boot } = await import('./headless/boot.ts');
  const { takeFirstCard } = await import('./checkpoints.ts');
  // A fresh page each time: the reads' modules and storage gone (boot resets a loader that has run before).
  l.runs = Math.max(l.runs, 1);
  const { page, play } = await boot(l, { query: `?${new URLSearchParams({ class: cls })}&probe&checkpoints&counts`, seed: 1, pinMath: true });
  const checkpoint = JSON.parse(readFileSync(file, 'utf8')).checkpoint;
  const until = async (expression: string, what: string) => {
    for (let i = 0; !(await page.evaluate(expression).catch(() => false)); i++) {
      if (i > 900) throw new Error(`the game never got to ${what}`);
      await page.sleep(100);
    }
  };
  return play(async () => {
    await until(`!!(window.game && window.game.world && ['playing', 'levelUp'].includes(window.game.state))`, 'its first run');
    await takeFirstCard((e) => page.evaluate(e));
    await until('!!window.__hand', 'the harness hand');
    await page.evaluate(`(() => { const g = window.game; window.__hand.counts(true); window.__hand.loadSave(${JSON.stringify(JSON.stringify(checkpoint))}); void g.startTerror(g.kit, 0); })()`);
    await until(`!!(window.game.world?.terror && ['playing', 'levelUp'].includes(window.game.state))`, 'her Terror run');
    return page.evaluate(`window.game.characterView(true).skills.map((s) => ({ id: s.id, perSecond: s.perSecond }))`);
  });
}

/** --read: this process's heroes on --root's code, into --json; with --parity, a hero a class through the game too. */
async function read() {
  const root = resolve(opt('root', here));
  const heroes = resolve(opt('heroes', ''));
  const only = opt('only', '') ? new RegExp(opt('only', '')) : null;
  // The page stood in for (env.ts) and Vite's loader at the checkout's own folder: its modules, its code.
  const { loader } = await import('./headless/boot.ts');
  const l = await loader(root);
  const m: Modules = {};
  for (const mod of GAME_MODULES) {
    // A module an older commit doesn't have yet is left out of its read (heroDamage.ts readHero reads around it).
    if (mod.optional && !existsSync(join(root, mod.path))) continue;
    const loaded: Record<string, unknown> = await l.load(mod.path);
    for (const name of mod.names) if (loaded[name] !== undefined) m[name] = loaded[name];
  }
  useTables(m, (file) => JSON.parse(readFileSync(join(root, 'public/d2', file), 'utf8')));
  const listed = listHeroes(heroes, only);
  const out: (HeroRead | { id: string; error: string })[] = [];
  for (const h of listed) {
    try {
      // As the game reads a save it finds in its storage (meta.ts loadSave), so an older save is upgraded as a player's is.
      const text = JSON.stringify(JSON.parse(readFileSync(h.file, 'utf8')).checkpoint);
      localStorage.setItem(m.saveKeys().save, text);
      out.push(readHero(m, m.loadSave(h.cls), h.cls, heroKey(h.id), h.archetype));
    } catch (e) {
      out.push({ id: heroKey(h.id), error: String((e as Error)?.message ?? e).split('\n')[0] });
    }
  }
  const parity: Parity[] = [];
  if (flag('parity')) {
    for (const cls of [...new Set(listed.map((h) => h.cls))]) {
      const h = listed.find((x) => x.cls === cls)!;
      const ours = out.find((x) => x.id === heroKey(h.id));
      try {
        const game = await gameRead(l, h.file, h.cls);
        const tool = ours && 'skills' in ours ? ours.skills : [];
        const apart = [...new Set([...tool, ...game].map((s) => s.id))].flatMap((skill) => {
          const [t, g] = [tool.find((s) => s.id === skill)?.perSecond ?? null, game.find((s) => s.id === skill)?.perSecond ?? null];
          const same = t === g || (t !== null && g !== null && Math.abs(t - g) <= Math.max(1, Math.abs(g)) / 1000);
          return same ? [] : [{ skill, tool: t, game: g }];
        });
        parity.push({ id: heroKey(h.id), apart });
      } catch (e) {
        parity.push({ id: heroKey(h.id), apart: [], error: String((e as Error)?.message ?? e).split('\n')[0] });
      }
    }
  }
  writeFileSync(resolve(opt('json', '')), JSON.stringify({ heroes: out, parity }));
  // Vite's server and the stood-in page's timers would hold the process open.
  process.exit(0);
}

interface Read {
  heroes: (HeroRead | { id: string; error: string })[];
  parity: Parity[];
}

/** One code's read, in a process of its own. */
function readOn(root: string, heroes: string, file: string): Promise<Read> {
  const pass = [...(opt('only', '') ? ['--only', opt('only', '')] : []), ...(flag('parity') ? ['--parity'] : [])];
  return new Promise((done, fail) => {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--read', '--root', root, '--heroes', heroes, '--json', file, ...pass], { stdio: ['ignore', 'inherit', 'inherit'] });
    child.on('exit', (code) => (code === 0 && existsSync(file) ? done(JSON.parse(readFileSync(file, 'utf8'))) : fail(new Error(`the read on ${root} failed (exit ${code})`))));
  });
}

/** --parity's line for one code: each hero read through the game, and where the tool's read parts from it. */
function parityLine(label: string, parity: Parity[]) {
  if (!parity.length) return '';
  const bad = parity.filter((p) => p.error || p.apart.length);
  if (!bad.length) return `Parity on ${label}: ${parity.map((p) => p.id).join(', ')} read through the game itself (her Terror run's character screen) match the tool's read, skill by skill.`;
  return `**Parity on ${label} FAILS:** ${bad.map((p) => (p.error ? `${p.id}: ${p.error}` : `${p.id}: ${p.apart.map((x) => `${x.skill} tool ${x.tool === null ? 'none' : Math.round(x.tool)}, game ${x.game === null ? 'none' : Math.round(x.game)}`).join('; ')}`)).join(' · ')}. The tool's rebuild (heroDamage.ts readHero) no longer builds the hero as Game.ts does: fix it before reading its numbers.`;
}

/** A checkout's short sha, `+` after it where its tracked files have changes: `--against HEAD` reads your edits against it. */
const commitOf = (root: string) => {
  try {
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    return execFileSync('git', ['status', '--porcelain', '--untracked-files=no'], { cwd: root, encoding: 'utf8' }).trim() ? `${sha}+` : sha;
  } catch {
    return basename(root);
  }
};

/** Each hero's live damage sources (picks.json beside heroes/), by heroKey. */
function liveSources(heroes: string) {
  const picks = join(dirname(heroes), 'picks.json');
  const live = new Map<string, [string, number][]>();
  if (!existsSync(picks)) return live;
  for (const p of JSON.parse(readFileSync(picks, 'utf8')) as { id: string; sources?: [string, number][] }[]) if (p.sources?.length && !live.has(heroKey(p.id))) live.set(heroKey(p.id), p.sources);
  return live;
}

async function main() {
  const heroes = resolve(opt('heroes', ''));
  if (!opt('heroes', '') || !existsSync(heroes)) throw new Error('--heroes <dir> is needed: a live-heroes folder\'s heroes/, or a folder of checkpoint saves');
  const root = resolve(opt('root', here));
  const work = mkdtempSync(join(tmpdir(), 'd2s-hero-damage-'));
  const started = Date.now();
  const base = opt('against', '') ? against(opt('against', ''), root) : null;
  try {
    const [readA, readB] = await Promise.all([base ? readOn(base.root, heroes, join(work, 'a.json')) : Promise.resolve(null), readOn(root, heroes, join(work, 'b.json'))]);
    const [a, b] = [readA?.heroes ?? null, readB.heroes];
    const labels = { a: base ? commitOf(base.root) : '', b: commitOf(root) };
    const diff = a ? compareHeroes(a, b, liveSources(heroes)) : null;
    const parity = [readA ? parityLine(labels.a, readA.parity) : '', parityLine(labels.b, readB.parity)].filter(Boolean).join(' ');
    const md = diff ? diffMarkdown(diff, labels, `${labels.a} is ${opt('against', '')}, ${labels.b} ${opt('root', '') ? root : 'this checkout'}.${parity ? `\n\n${parity}` : ''}`) : readMarkdown(b, labels.b, parity);
    const outFile = opt('out', '');
    if (outFile) {
      mkdirSync(dirname(resolve(outFile)), { recursive: true });
      writeFileSync(resolve(outFile), md);
    }
    if (opt('json', '')) writeFileSync(resolve(opt('json', '')), JSON.stringify(diff ? { labels, a, b, diff, parity: { a: readA?.parity, b: readB.parity } } : { label: labels.b, heroes: b, parity: readB.parity }));
    console.log(md);
    console.error(`[hero-damage] ${b.length} heroes in ${Math.round((Date.now() - started) / 1000)} s${outFile ? `: ${resolve(outFile)}` : ''}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
    if (base?.made && !flag('keep')) base.remove();
  }
}

if (flag('read')) await read();
else await main();
