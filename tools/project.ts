/**
 * The project's own settings: its domain, its accounts' ids, who runs it. project.json holds them once, and every file
 * that needs one carries the value itself (the code, online/*.toml, the Caddyfiles, the pages, the docs, the tests), so
 * nothing has to load settings at run time. This writes a new value everywhere the old one stands.
 *
 *   node tools/project.ts                      each setting, how many files hold it, and which are still placeholders
 *   node tools/project.ts set domain=my.site   writes it in project.json and in every file that held the old value
 *   node tools/project.ts check                exits 1 while a setting everyone needs is still the placeholder it came with
 *
 * No secret goes here: keys and tokens live in .env.deploy and on the servers (docs/setup/README.md).
 */
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Settings = Record<string, string>;

/** Values the repository came with: example names, the zeroed ids, and names in capitals. */
export const isPlaceholder = (value: string) => /\.example\b|^example\.|^your-|YOUR|OPERATOR|TEAMID|^0{8}-/.test(value);

const escaped = (value: string) => value.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');

/** What stands for a value in a file: itself, and its form inside a regular expression (tests, Caddy). */
const forms = (value: string): string[] => [...new Set([value, value.replace(/\./g, '\\.'), escaped(value)])];

/**
 * `text` with every changed setting's old value replaced by its new one: whole values only, never letters inside a
 * word (the n of a string's \n and a %2F are no letters of it), and longest first so no value cuts another. A setting that stays (a page's address with the author's name in
 * it) is matched too and put back as it was, so the files keep saying what project.json says.
 */
export function rewrite(text: string, old: Settings, next: Settings): string {
  const pairs = Object.keys(next)
    .filter((key) => old[key])
    .flatMap((key) => forms(old[key]).map((from, i) => [from, forms(next[key])[i] ?? next[key]] as const))
    .sort((a, b) => b[0].length - a[0].length);
  if (!pairs.some(([from, to]) => from !== to)) return text;
  const to = new Map(pairs);
  return text.replace(new RegExp(`(?<=^|[^A-Za-z0-9_]|\\\\[nrt]|%[0-9A-F]{2})(?:${pairs.map(([from]) => escaped(from)).join('|')})(?![A-Za-z0-9_])`, 'g'), (found) => to.get(found)!);
}

/**
 * The changed settings whose old value is an ordinary word ("sam", "Spain"): once written, its places can't be told
 * from the same word anywhere else in the text, so it isn't replaced again.
 */
export const tooPlain = (old: Settings, next: Settings): string[] =>
  Object.keys(next).filter((key) => old[key] !== next[key] && !isPlaceholder(old[key]) && /^\p{L}+$/u.test(old[key]));

/** Settings the game, the site and the server do without: `check` names them and passes. */
export const isOptional = (key: string) => /^(discordInvite|tipsPage|socialPage|authorSite|analytics.*|mac.*|linear.*)$/.test(key);

/** The settings with `key=value` arguments applied; throws on a key project.json lacks, or a value that isn't one line. */
export function withChanges(settings: Settings, args: string[]): Settings {
  const next = { ...settings };
  for (const arg of args) {
    const at = arg.indexOf('=');
    const [key, value] = [arg.slice(0, at), arg.slice(at + 1).trim()];
    if (at < 1 || !(key in settings)) throw new Error(`Not a setting of project.json: ${arg}`);
    if (!value || /[\r\n"'`<>\\]/.test(value)) throw new Error(`${key}: a value on one line, with no quotes, brackets or backslashes`);
    if (key === 'domain' && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(value)) throw new Error('domain: a bare host such as my-game.org');
    next[key] = value;
  }
  return next;
}

function main(root: string, [command, ...args]: string[]): void {
  const file = join(root, 'project.json');
  const settings = JSON.parse(readFileSync(file, 'utf8')) as Settings;
  // This tool and its test name placeholders as examples: they stay as they are.
  const skip = new Set(['project.json', 'tools/project.ts', 'tests/project.test.ts', 'package-lock.json']);
  const files = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter((f) => f && !skip.has(f));
  const texts = function* (): Generator<[string, string]> {
    for (const f of files) {
      const text = readFileSync(join(root, f), 'utf8');
      if (!text.slice(0, 8000).includes('\0')) yield [f, text];
    }
  };
  const left = Object.entries(settings).filter(([, value]) => isPlaceholder(value));
  if (command === 'check') {
    const [optional, needed] = [true, false].map((yes) => left.map(([key]) => key).filter((key) => isOptional(key) === yes));
    if (optional.length) console.log(`Optional, still placeholders (docs/setup/README.md says what to remove without them): ${optional.join(', ')}`);
    if (!needed.length) return console.log('Every setting everyone needs is set.');
    console.error(`Still placeholders in project.json: ${needed.join(', ')}`);
    process.exitCode = 1;
  } else if (command === 'set') {
    const next = withChanges(settings, args);
    const plain = tooPlain(settings, next);
    if (plain.length)
      throw new Error(`${plain.map((key) => `${key} is "${settings[key]}"`).join(', ')}: an ordinary word, which can't be told from the same word elsewhere. Go back to before it was set (git checkout or git revert), or change it by hand.`);
    let changed = 0;
    for (const [f, text] of texts()) {
      const now = rewrite(text, settings, next);
      if (now === text) continue;
      writeFileSync(join(root, f), now);
      changed++;
    }
    writeFileSync(file, `${JSON.stringify(next, null, 2)}\n`);
    console.log(`project.json and ${changed} files written. Look over git diff, then run the checks.`);
  } else if (!command) {
    const held = new Map(Object.keys(settings).map((key) => [key, 0]));
    for (const [, text] of texts()) for (const [key, value] of Object.entries(settings)) if (text.includes(value)) held.set(key, held.get(key)! + 1);
    for (const [key, value] of Object.entries(settings)) console.log(`${isPlaceholder(value) ? 'to set' : 'set   '}  ${key.padEnd(20)} ${value}  (${held.get(key)} files)`);
  } else throw new Error(`Unknown command: ${command}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(fileURLToPath(new URL('..', import.meta.url)), process.argv.slice(2));
