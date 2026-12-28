// HOR-9511: the leaderboard window's class tabs (HOR-3520) hold the Warlock where his D2R is installed, as the server
// ranks his runs and the site lists him (HOR-4429); a classic install's seven, as before. ROSTER is built as its module
// loads (warlockInstalled.ts), so each case loads the window's module afresh with its install.
import { afterEach, describe, expect, test, vi } from 'vitest';

const CLASSIC = ['amazon', 'necromancer', 'barbarian', 'sorceress', 'paladin', 'assassin', 'druid'];

async function tabsWith(warlock: boolean) {
  vi.resetModules();
  if (warlock) process.env.D2S_WARLOCK = '1';
  else delete process.env.D2S_WARLOCK;
  const view = await import('../src/game/leaderboardView.ts');
  return { classes: view.LB_CLASSES, picks: view.classPicks(null).map((p) => p.name) };
}

afterEach(() => {
  delete process.env.D2S_WARLOCK;
  vi.resetModules();
});

describe('the leaderboard window’s class tabs (HOR-9511)', () => {
  test('with the Warlock installed: All, the seven, then the Warlock', async () => {
    const { classes, picks } = await tabsWith(true);
    expect(classes[0]).toBeNull();
    expect(classes).toContain('warlock');
    expect(new Set(classes.slice(1))).toEqual(new Set([...CLASSIC, 'warlock']));
    expect(classes.at(-1)).toBe('warlock');
    expect(picks).toContain('Warlock');
  });

  test('a classic install: All and the seven, no Warlock', async () => {
    const { classes, picks } = await tabsWith(false);
    expect(classes[0]).toBeNull();
    expect(new Set(classes.slice(1))).toEqual(new Set(CLASSIC));
    expect(picks).not.toContain('Warlock');
  });
});
