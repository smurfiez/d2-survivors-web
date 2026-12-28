// HOR-5702: once the site serves no d2/ (site.json's hostedFiles false), a browser without whole own files gets the one
// page that says the hosted version has ended, whatever the device, and no game. The page offers Softcore's save, the
// same code SAVES exports, to download or copy; Hardcore's never (the owner's line, HOR-3532). Nothing writes a save.
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, test } from 'vitest';
import { rememberClass } from '../src/game/classSelect.ts';
import { buyRank, importSave, loadSave, readSaveCode, saveCode, writeSave } from '../src/game/meta.ts';
import { resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { endedExport, savesHeld } from '../src/game/ownFiles/endedSave.ts';
import { route } from '../src/game/ownFiles/gate.ts';
import { fixMode, MODE_KEY, resetSaveMode } from '../src/game/saveMode.ts';

const SOFTCORE = 'd2-survivors/save/v1';
const HARDCORE = 'd2-survivors/hc/v1';
const CHOICES = [null, 'hosted', 'own'] as const;

describe('the gate at the cut-off', () => {
  test('a browser that can’t import or a computer without own files gets the end page, whatever it picked', () => {
    for (const plainVisit of [true, false]) {
      for (const choice of CHOICES) expect(route(false, choice, false, plainVisit), `can’t import, ${choice}`).toBe('ended');
      expect(route(true, null, false, plainVisit)).toBe('ended');
      expect(route(true, 'hosted', false, plainVisit)).toBe('ended');
    }
  });

  test('nothing without own files plays: own files picked on a browser that can import are checked first', () => {
    for (const importable of [true, false]) {
      for (const choice of CHOICES) {
        for (const plainVisit of [true, false]) {
          const way = route(importable, choice, false, plainVisit);
          expect(way === 'ended' || (importable && choice === 'own' && way === 'own'), `${importable} ${choice} ${plainVisit}: ${way}`).toBe(true);
        }
      }
    }
  });

  test('while the site hosts its files, nothing changes', () => {
    expect(route(true, null, true, true)).toBe('setup');
    expect(route(true, null, true, false)).toBe('play');
    expect(route(true, 'hosted', true, true)).toBe('play');
    expect(route(true, 'own', true, true)).toBe('own');
    expect(route(false, 'own', true, true)).toBe('drop');
    expect(route(false, null, true, true)).toBe('play');
    expect(route(false, 'hosted', true, true)).toBe('play');
  });

  test('the end page reads Softcore’s save and leaves the stored mode as it was', () => {
    const main = readFileSync('src/main.ts', 'utf8');
    expect(main).toContain("if (!entry.play && entry.plain === 'ended') fixMode('softcore');\n  else settleMode(held);");
  });
});

/** A page opening in `mode`, as a reload leaves it (tests/hardcoreSaves.test.ts). */
function page(mode: 'softcore' | 'hardcore') {
  resetSaveMode();
  resetModeSwitch();
  return settleMode(true, `?mode=${mode}`, true);
}

/** A Softcore player's save and a Hardcore one beside it, then the stored mode left at Hardcore. */
function bothSaves() {
  page('softcore');
  const sc = loadSave('sorceress');
  sc.gold = 50_100;
  buyRank(sc, 'strength');
  writeSave(sc);
  rememberClass('sorceress');
  page('hardcore');
  const hc = loadSave('barbarian');
  hc.gold = 900;
  writeSave(hc);
}

/** The end page opening: main.ts fixes its mode as Softcore's. */
function endPage() {
  resetSaveMode();
  resetModeSwitch();
  fixMode('softcore');
}

describe('the end page’s save', () => {
  beforeEach(() => resetModeSwitch());

  test('Softcore’s comes out as the code SAVES makes, and imports into another browser', async () => {
    bothSaves();
    const before = { sc: localStorage.getItem(SOFTCORE), hc: localStorage.getItem(HARDCORE), mode: localStorage.getItem(MODE_KEY) };
    expect(before.mode).toBe('hardcore');
    endPage();
    expect(savesHeld()).toEqual({ softcore: true, hardcore: true });
    const made = await endedExport();
    expect(made).not.toBeNull();
    expect(made!.code).toBe(await saveCode(loadSave('sorceress')));
    // Nothing written: both saves and the stored mode as they were.
    expect(localStorage.getItem(SOFTCORE)).toBe(before.sc);
    expect(localStorage.getItem(HARDCORE)).toBe(before.hc);
    expect(localStorage.getItem(MODE_KEY)).toBe('hardcore');

    // The file holds the code and a line break (saveTransfer.ts downloadSaveFile): another browser's SAVES, or the
    // desktop app's, reads it as a pasted code and replaces its save with it.
    const file = `${made!.code}\n`;
    localStorage.clear();
    page('softcore');
    const read = await readSaveCode(file);
    expect('save' in read).toBe(true);
    if (!('save' in read)) return;
    expect(read.save.gold).toBe(50_000);
    expect(read.save.ranks.strength).toBe(1);
    expect(importSave(read.save)).toBe(true);
    expect(loadSave('sorceress').gold).toBe(50_000);
  });

  test('Hardcore’s is never offered: a browser with only a Hardcore save gets no code', async () => {
    page('hardcore');
    const hc = loadSave('barbarian');
    hc.gold = 900;
    writeSave(hc);
    const stored = localStorage.getItem(HARDCORE);
    endPage();
    expect(savesHeld()).toEqual({ softcore: false, hardcore: true });
    expect(await endedExport()).toBeNull();
    expect(localStorage.getItem(HARDCORE)).toBe(stored);
    expect(localStorage.getItem(SOFTCORE)).toBeNull();
  });

  test('a page whose mode is Hardcore’s makes no code, even with a Softcore save beside it', async () => {
    bothSaves();
    page('hardcore');
    expect(await endedExport()).toBeNull();
  });

  test('a browser with no save offers none', async () => {
    endPage();
    expect(savesHeld()).toEqual({ softcore: false, hardcore: false });
    expect(await endedExport()).toBeNull();
  });
});
