// The licence notice and the build's marks (HOR-9404, docs/reference/provenance.md), on a small build of our own source:
// the plain site's leaderboard page, bundled and minified as tools/site/build.ts does.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { codeBanner } from '../tools/code-notice.ts';
import { markHtml, provenance, releaseMark, PROJECT_MARK } from '../tools/provenance/notice.ts';
import { TEMP_PREFIX } from '../tools/tempDir.ts';

const ROOT = join(import.meta.dirname, '..');
const RELEASE = releaseMark('0123456789abcdef0123456789abcdef01234567');
let dir: string;
let site: string;

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), TEMP_PREFIX));
  site = join(dir, 'site');
  mkdirSync(site, { recursive: true });
  await build({
    entryPoints: { leaderboard: join(ROOT, 'src/site/leaderboard.ts') },
    bundle: true,
    format: 'esm',
    minify: true,
    outdir: join(site, 'assets'),
    // As tools/site/build.ts: hashed names, so the notice is the same in every release and the release is in define.
    banner: { js: codeBanner(), css: codeBanner() },
    define: { __D2S_RELEASE__: JSON.stringify(RELEASE) },
    loader: { '.woff2': 'file' },
    logLevel: 'silent',
  });
  // A page as ours look, with a build label in a script as the game's has.
  writeFileSync(join(site, 'index.html'), markHtml('<!doctype html>\n<html>\n  <head>\n    <title>D2 Survivors</title>\n    <link rel="canonical" href="https://d2survivors.example/" />\n  </head>\n  <body><script type="module" src="./assets/leaderboard.js"></script></body>\n</html>\n', RELEASE));
  writeFileSync(join(site, 'assets', 'build.js'), 'export const BUILD="Build 20261213.1 ·0123456";\n');
}, 60_000);

afterAll(() => rmSync(dir, { recursive: true, force: true }));

describe('the notice and the marks', () => {
  it('heads the scripts and the page; the release is in the origin record and the page, never in a hashed file\'s notice', () => {
    const js = readFileSync(join(site, 'assets', 'leaderboard.js'), 'utf8');
    expect(js.startsWith(codeBanner())).toBe(true);
    expect(codeBanner()).toContain(PROJECT_MARK);
    expect(codeBanner()).not.toMatch(/d2s-r-/);
    expect(js).toContain(RELEASE); // the origin record, stamped by define before hashing
    expect(js).toContain('__D2S_ORIGIN__');
    const html = readFileSync(join(site, 'index.html'), 'utf8');
    expect(html).toContain(`<meta name="d2s-origin" content="${PROJECT_MARK} ${RELEASE}" />`);
    expect(markHtml(html, RELEASE)).toBe(html);
    expect(codeBanner(RELEASE)).toContain(RELEASE);
  });

  it("gives a commit the same release mark every time, and another commit another", () => {
    expect(releaseMark('abc')).toBe(releaseMark('abc'));
    expect(releaseMark('abc')).not.toBe(releaseMark('abd'));
    expect(RELEASE).toMatch(/^d2s-r-[0-9a-f]{12}$/);
  });

  it('adds the same bytes to a hashed file in every release, so a content hash still names its bytes (finding 9)', () => {
    const plugin = provenance(ROOT);
    const bundle: Record<string, { type: string; fileName: string; code?: string; source?: string; isEntry?: boolean }> = {
      'assets/a-HASH.js': { type: 'chunk', fileName: 'assets/a-HASH.js', code: 'console.log("x")', isEntry: false },
      'assets/i-HASH.js': { type: 'chunk', fileName: 'assets/i-HASH.js', code: 'import "./a-HASH.js"', isEntry: true },
      'assets/s-HASH.css': { type: 'asset', fileName: 'assets/s-HASH.css', source: 'body{}' },
    };
    const emitted: unknown[] = [];
    (plugin.generateBundle as (this: unknown, o: unknown, b: unknown) => void).call({ emitFile: (f: unknown) => emitted.push(f) }, {}, bundle);
    for (const f of Object.values(bundle)) expect(f.code ?? f.source).not.toMatch(/d2s-r-[0-9a-f]{12}/);
    // A chunk is left as it came: its notice is vite.config.ts postBanner's, on before it is named.
    expect(bundle['assets/a-HASH.js'].code).toBe('console.log("x")');
    expect(bundle['assets/s-HASH.css'].source!.startsWith(codeBanner())).toBe(true);
    expect(emitted).toHaveLength(1);
  });
});
