// A replay kit for a build from before the kit (tools/replay/kitHooks.ts): the player's hooks put into that build's own
// replay are HOR-8447's own lines, each where the build's text stands exactly once. Held here against this checkout's
// files: taking each hook's lines back out of them and putting the hooks in again gives them back exactly, so a hook
// can't drift from what this build's replay does. kitParity.ts --box-root proves a hooked build's verdicts are its
// box's (23 Nov: 22 live jobs of 20261120.1 on the final kit, held or not, every verdict the same).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

// kitHooks.ts by a name the type-check doesn't follow (its Node file system calls are typed past vite-node.d.ts's).
type Hook = { file: string; find: string; put: string };
const { applyHook, carriesKit, HOOKS, KIT_FILES } = (await import('../tools/replay/kitHooks.ts' as string)) as {
  applyHook(source: string, hook: Hook): string;
  carriesKit(root: string): boolean;
  HOOKS: readonly Hook[];
  KIT_FILES: readonly string[];
};

const ROOT = join(import.meta.dirname, '..');

describe("the player's hooks for a build from before the kit (kitHooks.ts)", () => {
  test("are this checkout's own lines: out and back in, each file comes back exactly", () => {
    const files = [...new Set(HOOKS.map((h) => h.file))];
    for (const file of files) {
      const now = readFileSync(join(ROOT, file), 'utf8');
      const hooks = HOOKS.filter((h) => h.file === file);
      // Each hook's lines stand once in this checkout's file, its build's text in their place before HOR-8447.
      let before = now;
      for (const hook of [...hooks].reverse()) {
        expect(now.split(hook.put).length - 1, `${file}: ${hook.put.slice(0, 60)}`).toBe(1);
        before = before.replace(hook.put, hook.find);
      }
      expect(hooks.reduce((text, hook) => applyHook(text, hook), before)).toBe(now);
    }
  });

  test('a hook whose text is missing or doubled makes no kit', () => {
    const hook = { file: 'x.ts', find: 'let a = 1;', put: 'let a = 2;' };
    expect(applyHook('let a = 1;\nlet b;', hook)).toBe('let a = 2;\nlet b;');
    expect(() => applyHook('let b;', hook)).toThrow(/takes no kit/);
    expect(() => applyHook('let a = 1;\nlet a = 1;', hook)).toThrow(/twice/);
  });

  test('this checkout carries the kit itself, its worker and loader the ones a hooked build is given', () => {
    expect(carriesKit(ROOT)).toBe(true);
    expect(KIT_FILES).toEqual(['tools/replay/kitWorker.ts', 'tools/replay/kitLoader.ts']);
  });
});
