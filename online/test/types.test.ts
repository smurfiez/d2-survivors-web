// The online server type-checks (HOR-7087): the Worker against Cloudflare's runtime types (online/tsconfig.json), and
// its tests and smoke script with Node's beside them (online/test/tsconfig.json). The root `npx tsc` doesn't reach
// online/, so `npx vitest run` holds it here.
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '../..');
const tsc = (project: string) => {
  try {
    execFileSync(process.execPath, ['node_modules/typescript/bin/tsc', '-p', project], { cwd: root, encoding: 'utf8', stdio: 'pipe' });
    return '';
  } catch (error) {
    return String((error as { stdout?: string }).stdout || error);
  }
};

describe('the online server', () => {
  it('type-checks the Worker', () => expect(tsc('online')).toBe(''), 120_000);
  it('type-checks its tests and smoke script', () => expect(tsc('online/test')).toBe(''), 120_000);
});
