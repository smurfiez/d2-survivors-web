// The ownership notice on what we ship (tools/code-notice.ts): the same words in LICENSE.txt, at the top of a built
// script and in the website's footer, and the app's package carries the file.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { build as viteBuild } from 'vite';
import { describe, expect, it } from 'vitest';
import { setupBuild } from '../desktop/setupBuild.ts';
import { footer } from '../src/site/pages.ts';
import { buildCommit, releaseMark } from '../tools/provenance/notice.ts';
import { CODE_BANNER, CODE_NOTICE, codeBanner } from '../tools/code-notice.ts';
import config from '../vite.config.ts';

const root = join(import.meta.dirname, '..');
const read = (file: string) => readFileSync(join(root, file), 'utf8');

describe('the ownership notice', () => {
  it('opens LICENSE.txt, with the licence whole after it, which the app packs beside its code and inside it', () => {
    expect(read('LICENSE.txt').startsWith(`${CODE_NOTICE.join('\n\n')}\n`)).toBe(true);
    expect(read('LICENSE.txt')).toContain('# D2 Survivors Community Licence 1.0');
    // Inside app.asar through desktop/dist (electron-builder leaves a file it copies to the resources out of the asar).
    expect(read('desktop/build.ts')).toContain("copyFileSync(join(root, 'LICENSE.txt'), join(out, 'LICENSE.txt'))");
    const packed = JSON.parse(read('desktop/electron-builder.json')) as { extraResources: { from: string; to: string }[] };
    expect(packed.extraResources).toContainEqual({ from: 'LICENSE.txt', to: 'LICENSE.txt' });
  });

  it("starts the setup screen's script, minified too", async () => {
    const result = await build({ ...setupBuild(root, join(root, 'desktop', 'dist-test')), minify: true, write: false, logLevel: 'silent' });
    expect(result.outputFiles.find((file) => file.path.endsWith('.js'))!.text.startsWith(codeBanner(releaseMark(buildCommit(root))))).toBe(true);
  }, 120_000);

  it("goes on every chunk of the game's page after minification, and into the chunk's name", async () => {
    const output = (config as { build: { rollupOptions: { output: { postBanner: string } } } }).build.rollupOptions.output;
    expect(output.postBanner).toBe(CODE_BANNER);
    // The bundler really does it: a renamed option would be ignored without a word.
    const chunk = async (postBanner?: string) => {
      const built = (await viteBuild({
        configFile: false,
        root: join(root, 'tests'),
        logLevel: 'silent',
        plugins: [{ name: 'one', resolveId: (id) => (id === 'virtual:one' ? '\0one' : null), load: (id) => (id === '\0one' ? 'console.log("one")' : null) }],
        build: { write: false, minify: true, rollupOptions: { input: 'virtual:one', output: { postBanner } } },
      })) as { output: { fileName: string; code: string }[] };
      return built.output[0];
    };
    const [plain, marked] = [await chunk(), await chunk(output.postBanner)];
    expect(marked.code.startsWith(CODE_BANNER)).toBe(true);
    expect(marked.fileName).not.toBe(plain.fileName);
  }, 60_000);

  it("is in the website's footer, on the front page and the others", () => {
    for (const html of [footer(), footer(true)]) {
      expect(html).toContain('© 2026 framara');
      expect(html).toContain('D2 Survivors Community Licence 1.0');
    }
  });
});
