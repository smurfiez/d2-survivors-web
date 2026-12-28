// The desktop app's setup screen, bundled as desktop/build.ts bundles it (desktop/setupBuild.ts), reads no global a
// bundler stamps in that its build leaves undefined (HOR-9151): since HOR-9107 it reached src/game/build.ts through
// diagnostics.ts, and its top-level `__BUILD__`, which only Vite defined, threw as the screen loaded, so a first install
// couldn't get past it. Any `__NAME__` left in the bundle is one such global (esbuild's `/* @__PURE__ */` notes aside).
import { join } from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { setupBuild } from '../desktop/setupBuild.ts';
import { buildLabel } from '../tools/page-stamps.ts';

const root = join(import.meta.dirname, '..');

describe("the setup screen's bundle", () => {
  it('leaves no stamped global undefined', async () => {
    const result = await build({ ...setupBuild(root, join(root, 'desktop', 'dist-test')), write: false, logLevel: 'silent' });
    const js = result.outputFiles.filter((file) => file.path.endsWith('.js'));
    expect(js).toHaveLength(1);
    const globals = new Set([...js[0].text.matchAll(/\b__[A-Z][A-Z0-9_]*__\b/g)].map((match) => match[0])
      // __D2S_ORIGIN__ is the origin record's property on globalThis (src/provenance.ts, HOR-9404), never a stamp.
      .filter((name) => name !== '__PURE__' && name !== '__D2S_ORIGIN__'));
    expect([...globals]).toEqual([]);
  }, 120_000);

  it("stamps the game page's build", () => {
    expect(setupBuild(root).define?.__BUILD__).toBe(JSON.stringify(buildLabel(root)));
  });
});
