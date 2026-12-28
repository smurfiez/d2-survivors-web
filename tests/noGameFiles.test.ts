// The repo never holds Blizzard's files (HOR-225): nothing tracked under public/d2 (the extraction, or a cloud
// session's mirror of the site's d2/, tools/fetch-d2.ts), no MPQ, none of D2's own formats. Git ignores public/d2 and
// *.mpq; this catches a file added with --force, or one renamed past the ignore. CI runs it on every push.
import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));

/** The files git tracks (or has staged), or null outside a git checkout. */
function tracked(): string[] | null {
  try {
    return execFileSync('git', ['ls-files', '-z', '--cached'], { cwd: root, encoding: 'utf8', maxBuffer: 64 << 20 }).split('\0').filter(Boolean);
  } catch {
    return null;
  }
}

/** D2's archives and the formats inside them: sprites, palettes, tiles, maps, string tables, animdata.d2. */
const D2_FORMAT = /\.(mpq|dcc|dc6|cof|dt1|ds1|dat|tbl|d2|pl2)$/i;

describe("Blizzard's files stay out of the repo", () => {
  const files = tracked();

  test.skipIf(!files)('nothing tracked under public/d2', () => {
    expect(files!.filter((file) => /^public\/d2(\/|$)/i.test(file))).toEqual([]);
  });

  // The landing's screenshots show the game's art (tools/landing-shots.ts makes them, HOR-730).
  test.skipIf(!files)('nothing tracked under public/landing', () => {
    expect(files!.filter((file) => /^public\/landing(\/|$)/i.test(file))).toEqual([]);
  });

  // D2 1.14d's own code, kept in the main checkout as a reference only (docs/working.md).
  test.skipIf(!files)('nothing tracked under reference', () => {
    expect(files!.filter((file) => /^reference(\/|$)/i.test(file))).toEqual([]);
  });

  // The stage's fixtures are players' records (HOR-7871, tools/stage/fixtures.ts): its folder is never committed.
  test.skipIf(!files)('nothing tracked under .stage', () => {
    expect(files!.filter((file) => /^\.stage(\/|$)/.test(file))).toEqual([]);
  });

  test.skipIf(!files)("no MPQ or D2 format tracked", () => {
    expect(files!.filter((file) => D2_FORMAT.test(file))).toEqual([]);
  });
});
