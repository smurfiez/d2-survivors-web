// HOR-7951: the character screen's tab row (d2hud.ts buildCharacter) carries a Skill Tree tab for a leaderboard run's
// hero (HOR-2716). On a wide screen the row shows in a trade window
// (Charsi, Gamble, Stash), and the tab stood beside them on the hero's own screen and did nothing (also HOR-3546, at
// Hratli). It shows only on the inspected hero's screen, everywhere.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

const css = readFileSync(fileURLToPath(new URL('../src/style.css', import.meta.url)), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ selectors: m[1].split(',').map((s) => s.trim()), body: m[2] }));
const hides = (selector: string) => rules.some((r) => r.selectors.includes(selector) && /display:\s*none/.test(r.body));

test("the Skill Tree tab is hidden on the hero's own screen at any size, a trade window's tabs too", () => {
  expect(hides(".d2ui #character:not(.inspecting) .pt-tabs [data-tab='tree']")).toBe(true);
  // Nothing shows it again outside an inspected hero's screen.
  const tab = (s: string) => s.includes(".pt-tabs [data-tab='tree']");
  const shows = rules.filter((r) => /display:\s*(?!none)/.test(r.body)).flatMap((r) => r.selectors.filter(tab));
  expect(shows.filter((s) => !s.includes('.inspecting'))).toEqual([]);
});
