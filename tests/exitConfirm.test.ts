// HOR-2313: SAVE AND EXIT GAME left at once whenever it had nothing to warn of (HOR-591's popup came only for a save
// the browser refused, an unsaved Act I or levels lost), so a misclick on the Esc menu ended the run. Now it always asks
// in D2's popup, and the desktop app's main menu EXIT (the website has none: HOR-7616, HOR-7714) asks before it quits.
// Enter and Esc (the pad's A and B press them) take the safe way; leaving is the other stone.
import { readFileSync } from 'node:fs';
import { expect, test, vi } from 'vitest';
import { desktopQuit, QUIT_NOTE } from '../src/game/frontend/exit.ts';
import { exitNote, exitWarning, leaveNote } from '../src/game/runSave.ts';

test("with nothing to warn of, the popup asks with the Esc menu's own line", () => {
  expect(exitWarning(true, 2)).toBeNull();
  const kept = exitNote({ act: 'II', level: 12 });
  expect(leaveNote(kept)).toEqual({ title: 'Save and Exit Game?', text: kept });
});

test('SAVE AND EXIT GAME always shows its popup, and never leaves straight from the menu', () => {
  const game = readFileSync('src/game/Game.ts', 'utf8');
  const body = game.slice(game.indexOf('  private saveAndExit() {'), game.indexOf('  private exitAsked = false;'));
  expect(body).toMatch(/this\.frontend\.exitNote\(note \?\? leaveNote\(this\.saveNote\(\)\), actions, note \? 'EXIT ANYWAY' : 'SAVE AND EXIT'\)/);
  expect(body).toMatch(/else this\.hud\.confirmExit\(actions\)/);
  // Only a second press while the popup is up leaves (the popup's own EXIT, or a tool's second call).
  expect(body.match(/this\.leaveRun\(\)/g)).toHaveLength(2);
  expect(body).toMatch(/if \(this\.exitAsked\) return this\.leaveRun\(\);/);
});

test("the desktop app's main menu EXIT asks first, and the website has no EXIT (HOR-7714)", () => {
  const front = readFileSync('src/game/frontend/index.ts', 'utf8');
  expect(front).toMatch(/\.\.\.\(quit && \{\s*exit:/);
  expect(front).toMatch(/withNote\(this\.context, menu, QUIT_NOTE, leave, \{ label: 'CANCEL'/);
  expect(QUIT_NOTE.title).toBe('Exit the game?');
  expect(desktopQuit()).toBeNull();
  const quit = vi.fn(() => Promise.resolve());
  (globalThis as { d2app?: unknown }).d2app = { quit };
  try {
    void desktopQuit()?.();
    expect(quit).toHaveBeenCalledOnce();
  } finally {
    delete (globalThis as { d2app?: unknown }).d2app;
  }
});

test('Enter and Esc take the safe way in a choice popup', () => {
  const note = readFileSync('src/game/frontend/betaNote.ts', 'utf8');
  expect(note).toMatch(/if \(choice\) \{\s*open = false;\s*link!\.press\(\);/);
});
