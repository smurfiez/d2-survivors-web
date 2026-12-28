// HOR-8581: a replay kit made on Windows kept the machine's absolute paths, the builder's user name among them. kit.ts
// put a module's file and id under ${ROOT} only when they began with the checkout's root, and on Windows that root comes
// with backslashes (C:\Repos\x\) where Vite's paths have slashes (C:/Repos/x/), so none did. And each module's code
// ends on Vite's `//# sourceURL=` line, the module's absolute path, which no machine's kit put under ${ROOT}: a Mac's
// kit carried /Users/<the owner>/... in every module. The same build's kit now holds no path of the machine that made it,
// the same bytes on Windows and on a Mac.
import { describe, expect, test } from 'vitest';

type KitFetched = { code: string; file: string | null; id: string; url: string; invalidate?: boolean } | { externalize: string; type: string };
// Read untyped, as playerReplayApp.test.ts reads it: its vite/module-runner types are the desktop project's, not this one's.
const { kept, placed, ROOT_MARK } = (await import('../tools/replay/kitLoader.ts' as string)) as {
  kept(f: KitFetched, root: string): KitFetched;
  placed(f: KitFetched, root: string, pixi: string): KitFetched;
  ROOT_MARK: string;
};

/** A module as Vite's fetchModule answers it on a machine whose checkout's root, as Vite writes paths, is `at`. */
function fetched(at: string, path = 'src/game/cosmeticRandom.ts'): KitFetched {
  const id = `${at}${path}`;
  return {
    code: `function cosmeticRandom() {\n\treturn native();\n}\n//# sourceURL=${id.replace(/\s/g, encodeURIComponent)}\n//# sourceMappingSource=vite-generated\n//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozfQ==\n`,
    file: id,
    id,
    url: `/${path}`,
    invalidate: true,
  };
}

const machinePath = /[A-Za-z]:[\\/]|\/Users\/|\/home\//;

describe("the kit's modules hold no path of the machine that made them", () => {
  test('a Windows checkout, its root given with backslashes, as fileURLToPath gives it', () => {
    const module = kept(fetched('C:/Repos/d2s-x/'), 'C:\\Repos\\d2s-x\\');
    expect(JSON.stringify(module)).not.toMatch(machinePath);
    expect(module).toMatchObject({ file: `${ROOT_MARK}src/game/cosmeticRandom.ts`, id: `${ROOT_MARK}src/game/cosmeticRandom.ts` });
    expect((module as { code: string }).code).toContain(`//# sourceURL=${ROOT_MARK}src/game/cosmeticRandom.ts\n`);
  });

  test("a Mac's checkout, and a Windows user's name with a space (the hooked build's folder under Temp)", () => {
    expect(JSON.stringify(kept(fetched('/Users/owner/d2-survivors/'), '/Users/owner/d2-survivors'))).not.toMatch(machinePath);
    const temp = 'C:/Users/Jo Do/AppData/Local/Temp/d2s-replay-kit-build-20261120.1/';
    expect(JSON.stringify(kept(fetched(temp), 'C:\\Users\\Jo Do\\AppData\\Local\\Temp\\d2s-replay-kit-build-20261120.1'))).not.toMatch(machinePath);
  });

  test('the same module from a Mac and from Windows is the same bytes', () => {
    const mac = kept(fetched('/Users/owner/d2-survivors/'), '/Users/owner/d2-survivors/');
    const windows = kept(fetched('C:/Repos/d2-survivors/'), 'C:\\Repos\\d2-survivors\\');
    expect(JSON.stringify(windows)).toBe(JSON.stringify(mac));
  });

  test('a path outside the checkout is kept as it is, and an external untouched', () => {
    const outside = fetched('C:/elsewhere/');
    expect(kept(outside, 'C:\\Repos\\d2s-x\\')).toEqual(outside);
    const node = { externalize: 'node:fs', type: 'builtin' };
    expect(kept(node, 'C:\\Repos\\d2s-x\\')).toBe(node);
  });

  test("put on a player's kit, the module names its file there again, its sourceURL too", () => {
    const module = placed(kept(fetched('C:/Repos/d2s-x/'), 'C:\\Repos\\d2s-x\\'), '/kit/', 'file:///kit/pixi.mjs') as { code: string; file: string; id: string };
    expect(module.file).toBe('/kit/src/game/cosmeticRandom.ts');
    expect(module.id).toBe('/kit/src/game/cosmeticRandom.ts');
    expect(module.code).toContain('//# sourceURL=/kit/src/game/cosmeticRandom.ts\n');
  });
});
