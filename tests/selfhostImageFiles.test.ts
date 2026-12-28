// The online server's image carries every file its entry point imports (deploy/selfhost.md). On 9 Dec, HOR-9299's
// online/selfhost/stalls.mjs reached deploy/selfhost/image.sh but not the box's own builds (tools/selfhost/box-image.sh,
// which update-live.sh uses, and box-beta.sh's image, staging's): staging's new image crashed at start on
// ERR_MODULE_NOT_FOUND, twice, and live's hold would have done the same. Every script line that copies serve.mjs into
// an image's stage must copy each of serve.mjs's local imports with it.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');

const localImports = [...read('online/selfhost/serve.mjs').matchAll(/from '\.\/([^']+)'/g)].map((m) => m[1]);
const scripts = ['tools/selfhost', 'deploy/selfhost'].flatMap((dir) =>
  readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.sh')).map((f) => `${dir}/${f}`),
);
const copies = scripts.flatMap((script) =>
  read(script).split('\n').filter((line) => /^\s*cp .*online\/selfhost\/serve\.mjs/.test(line)).map((line) => ({ script, line })),
);

describe("the server image's files", () => {
  it('serve.mjs has local imports, and the image scripts copy it', () => {
    expect(localImports).toContain('stalls.mjs');
    expect(copies.map((c) => c.script)).toEqual(expect.arrayContaining(['tools/selfhost/box-image.sh', 'tools/selfhost/box-beta.sh', 'deploy/selfhost/image.sh']));
  });
  for (const { script, line } of copies) {
    it(`${script} copies every file serve.mjs imports beside it`, () => {
      for (const file of localImports) expect(line, `${script} must copy online/selfhost/${file}`).toContain(`online/selfhost/${file}`);
    });
  }
});
