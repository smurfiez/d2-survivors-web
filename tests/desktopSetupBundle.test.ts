// The setup screen, bundled as tools/setup-build.ts sets it up, reads no global a
// bundler stamps in that its build leaves undefined (HOR-9151): since HOR-9107 it reached src/game/build.ts through
// diagnostics.ts, and its top-level `__BUILD__`, which only Vite defined, threw as the screen loaded, so a first install
// couldn't get past it. Any `__NAME__` left in the bundle is one such global (esbuild's `/* @__PURE__ */` notes aside).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { setupBuild } from '../tools/setup-build.ts';
import { buildLabel } from '../tools/page-stamps.ts';
import { extractingView, shouldAutoFocus } from '../src/setup/page.ts';

const root = join(import.meta.dirname, '..');

describe("the setup screen's bundle", () => {
  it('leaves no stamped global undefined', async () => {
    const result = await build({ ...setupBuild(root, join(root, 'work', 'dist-test')), write: false, logLevel: 'silent' });
    const js = result.outputFiles.filter((file) => file.path.endsWith('.js'));
    expect(js).toHaveLength(1);
    const globals = new Set([...js[0].text.matchAll(/\b__[A-Z][A-Z0-9_]*__\b/g)].map((match) => match[0])
      // __D2S_ORIGIN__ is the origin record's property on globalThis (src/provenance.ts, HOR-9404), never a stamp.
      .filter((name) => name !== '__PURE__' && name !== '__D2S_ORIGIN__'));
    expect([...globals]).toEqual([]);
  }, 120_000);

  it('never loads Diablo II look or audio code', async () => {
    const result = await build({ ...setupBuild(root, join(root, 'work', 'dist-test')), write: false, logLevel: 'silent' });
    const js = result.outputFiles.filter((file) => file.path.endsWith('.js'));
    expect(js).toHaveLength(1);
    expect(js[0].text).not.toMatch(/frontend\.json|loadD2Look|wearD2/);
    const source = readFileSync(join(root, 'src', 'setup', 'setup.ts'), 'utf8');
    expect(source).not.toMatch(/loadD2Look|wearD2|addAudio|d2look/);
    expect(source).toContain('EmberLook');
  }, 120_000);

  it("stamps the game page's build", () => {
    expect(setupBuild(root).define?.__BUILD__).toBe(JSON.stringify(buildLabel(root)));
  });
});

describe('setup finalizing view, focus safety and translations', () => {
  it('shouldAutoFocus respects autoFocus: false and empty action lists', () => {
    const action = (autoFocus?: boolean) => ({
      label: 'Cancel',
      run: () => {},
      ...(autoFocus === undefined ? {} : { autoFocus }),
    });
    expect(shouldAutoFocus([action(false)])).toBe(false);
    expect(shouldAutoFocus([action()])).toBe(true);
    expect(shouldAutoFocus([{ label: 'Play', run: () => {} }])).toBe(true);
    expect(shouldAutoFocus([])).toBe(false);
  });

  it('extractingView shows Verifying files and hides cancel while finalizing or all done', () => {
    expect(extractingView([{ state: 'running' }], true, 'Extracting')).toEqual({
      caption: 'Verifying files…',
      canCancel: false,
    });
    expect(extractingView([{ state: 'done' }, { state: 'done' }], false, 'Extracting')).toEqual({
      caption: 'Verifying files…',
      canCancel: false,
    });
    expect(extractingView([], false, '')).toEqual({ caption: 'Opening the archives', canCancel: true });
    expect(extractingView([{ state: 'waiting' }], false, '', 'Getting ready')).toEqual({
      caption: 'Getting ready',
      canCancel: true,
    });
    expect(extractingView([{ state: 'running' }], false, 'Reading archives')).toEqual({
      caption: 'Reading archives',
      canCancel: true,
    });
    expect(extractingView([{ state: 'done' }, { state: 'running' }], false, 'Reading')).toEqual({
      caption: 'Reading',
      canCancel: true,
    });
  });

  it('setup.ts wires finalizing progress, extractingView and a non-auto-focused Cancel', () => {
    const source = readFileSync(join(root, 'src', 'setup', 'setup.ts'), 'utf8');
    expect(source).toContain("progress.type === 'finalizing'");
    expect(source).toContain('extractingView');
    expect(source).toMatch(/\{\s*label: 'Cancel',[^}]*autoFocus: false\s*\}/);
    const types = readFileSync(join(root, 'src', 'setup', 'types.ts'), 'utf8');
    expect(types).toContain("type: 'finalizing'");
    const ember = readFileSync(join(root, 'src', 'setup', 'ember.ts'), 'utf8');
    expect(ember).toContain('shouldAutoFocus(page.actions)');
  });

  it('translates Verifying files into ko, zh and zh-TW', () => {
    for (const lang of ['ko', 'zh', 'zh-TW']) {
      const data = JSON.parse(readFileSync(join(root, 'src', 'game', 'lang', `${lang}.json`), 'utf8'));
      expect(typeof data['Verifying files…'], lang).toBe('string');
      expect(data['Verifying files…'].trim().length, lang).toBeGreaterThan(0);
    }
  });
});
