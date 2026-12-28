// The browser's extraction (HOR-491) bundles tools/web/import-worker.ts and lane.ts with node:os, node:worker_threads,
// node:child_process, node:url and node:util mapped to tools/web/node/stubs.ts (tools/web/build.ts). A name a bundled
// module imports from one of them that the stubs lack fails the site's build, which tsc and the tests never run:
// HOR-1897's freemem and totalmem did, on batch/next of 29 Oct. Every such name the bundles reach must be in the stubs.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import { expect, test } from 'vitest';
import * as stubs from '../tools/web/node/stubs.ts';

const ENTRIES = ['tools/web/import-worker.ts', 'tools/web/lane.ts'];
const STUBBED = /import\s*\{([^}]*)\}\s*from\s*'node:(os|worker_threads|child_process|url|util)'/g;
const RELATIVE = /(?:import|export)\s[^'"]*?from\s*'(\.{1,2}\/[^']+)'|import\(\s*'(\.{1,2}\/[^']+)'\s*\)/g;

/** Every .ts module the entries reach by relative imports: what the bundle holds of this repo. */
function reached(): string[] {
  const seen = new Set<string>();
  const visit = (file: string) => {
    if (seen.has(file) || !existsSync(file)) return;
    seen.add(file);
    for (const [, a, b] of readFileSync(file, 'utf8').matchAll(RELATIVE)) {
      const spec = a ?? b;
      if (spec.endsWith('.ts')) visit(normalize(join(dirname(file), spec)));
    }
  };
  ENTRIES.forEach(visit);
  return [...seen];
}

test("every name the browser's extraction imports from a stubbed Node module is in its stubs", () => {
  const files = reached();
  expect(files).toContain(normalize('tools/lanes.ts'));
  const missing: string[] = [];
  for (const file of files) {
    for (const [, names, module] of readFileSync(file, 'utf8').matchAll(STUBBED)) {
      for (const raw of names.split(',')) {
        const name = raw.trim();
        if (!name || name.startsWith('type ')) continue;
        const local = name.split(/\s+as\s+/)[0].trim();
        if (!(local in stubs)) missing.push(`${file}: ${local} from node:${module}`);
      }
    }
  }
  expect(missing).toEqual([]);
});
