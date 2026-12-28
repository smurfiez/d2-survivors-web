// HOR-3532 (docs/design/2026-10-26-hardcore.md "Two saves"): Hardcore is a second save beside Softcore's, and nothing
// crosses. Each page plays one mode, fixed as it opens (modeSwitch.ts settleMode); a switch reloads. Here a "page" is a
// fresh settle after resetSaveMode, as a reload leaves it.
import { beforeEach, describe, expect, test } from 'vitest';
import { rememberClass, rememberedClass } from '../src/game/classSelect.ts';
import { exportDue } from '../src/game/keepSave.ts';
import { newPlayerId } from '../src/game/leaderboardId.ts';
import { holdRuns, runClimbs, runsHeld } from './oldBuild/leaderboardSend.ts';
import { bankHero, buyRank, hasProgress, heroOf, importSave, loadSave, readSaveCode, saveCode, shareIdentity, startOver, writeSave, type Save } from '../src/game/meta.ts';
import { freshTierHero } from '../src/game/terror.ts';
import { HARDCORE_CLOSED_LINE, hardcoreRefusal, hardcoreWarning, modeAsked, resetModeSwitch, SAFARI_HARDCORE_LINE, settleMode, storageHolds } from '../src/game/modeSwitch.ts';
import { fixMode, MODE_KEY, resetSaveMode, saveMode, storedMode } from '../src/game/saveMode.ts';
import { sealState, sealedJson } from '../src/game/saveSeal.ts';
import { resetSaveTrouble, takeSaveNote } from '../src/game/saveTrouble.ts';

const SOFTCORE = 'd2-survivors/save/v1';
const HARDCORE = 'd2-survivors/hc/v1';
const DEV = true;

/** A page opening in `mode` (asked for as ?mode= in a dev build), holding the play lock unless `locked` says not. */
function page(mode: 'softcore' | 'hardcore', locked = true) {
  resetSaveMode();
  resetModeSwitch();
  return settleMode(locked, `?mode=${mode}`, DEV);
}


/** A Softcore player's save, played: gold, Charsi's ranks, a name on the board and a LOOT FILTER. */
function softcorePlayed(): Save {
  page('softcore');
  const save = loadSave('sorceress');
  save.gold = 50_000;
  buyRank(save, 'strength');
  save.leaderboard = { id: newPlayerId(), name: 'Akara' };
  save.lootFilter = { magic: 'hide' };
  writeSave(save);
  rememberClass('sorceress');
  return save;
}

beforeEach(() => {
  resetSaveTrouble();
  resetModeSwitch();
});

describe('the two saves', () => {
  test("a Hardcore save made, played and written leaves Softcore's byte for byte", () => {
    softcorePlayed();
    const before = localStorage.getItem(SOFTCORE);
    expect(before).not.toBeNull();

    expect(page('hardcore')).toBe('hardcore');
    const hc = loadSave('barbarian');
    // A new player's: no gold, Charsi's ranks at 0, Cain in Tristram.
    expect(hc.mode).toBe('hc');
    expect(hc.gold).toBe(0);
    expect(hc.ranks).toEqual({});
    expect(hc.cain).toBeUndefined();
    expect(hasProgress(hc)).toBe(false);
    hc.gold = 900;
    buyRank(hc, 'goldFind');
    writeSave(hc, true);
    rememberClass('barbarian');
    const again = loadSave('barbarian');
    expect(again.gold).toBe(hc.gold);
    expect(again.leaderboard?.edited).toBeUndefined();
    startOver();
    expect(loadSave('barbarian').gold).toBe(0);

    expect(localStorage.getItem(SOFTCORE)).toBe(before);
    expect(JSON.parse(localStorage.getItem(HARDCORE)!).mode).toBe('hc');
    // Softcore's START OVER copy and import copy were never touched.
    expect(localStorage.getItem('d2-survivors/save/before-fresh-start')).toBeNull();
    expect(localStorage.getItem('d2-survivors/hc/before-fresh-start')).not.toBeNull();
  });

  test("a Softcore save played and written leaves Hardcore's byte for byte", () => {
    page('hardcore');
    const hc = loadSave('necromancer');
    hc.gold = 1234;
    writeSave(hc, true);
    rememberClass('necromancer');
    const before = localStorage.getItem(HARDCORE);
    const pick = localStorage.getItem('d2-survivors/hc/class/v1');

    expect(page('softcore')).toBe('softcore');
    const sc = loadSave('amazon');
    expect(sc.mode).toBeUndefined();
    expect(sc.gold).toBe(0);
    sc.gold = 77;
    writeSave(sc, true);
    rememberClass('amazon');
    startOver();
    expect(importSave(loadSave('amazon'))).toBe(true);

    expect(localStorage.getItem(HARDCORE)).toBe(before);
    expect(localStorage.getItem('d2-survivors/hc/class/v1')).toBe(pick);
    expect(localStorage.getItem('d2-survivors/hc/before-fresh-start')).toBeNull();
  });

  test('switching back and forth, each page writes only its own save', () => {
    const start = softcorePlayed().gold;
    for (let i = 0; i < 3; i++) {
      page('hardcore');
      const sc = localStorage.getItem(SOFTCORE);
      const hc = loadSave('paladin');
      hc.gold += 10;
      writeSave(hc);
      expect(localStorage.getItem(SOFTCORE)).toBe(sc);
      page('softcore');
      const hcText = localStorage.getItem(HARDCORE);
      const save = loadSave('sorceress');
      save.gold += 1;
      writeSave(save);
      expect(localStorage.getItem(HARDCORE)).toBe(hcText);
    }
    page('hardcore');
    expect(loadSave('paladin').gold).toBe(30);
    page('softcore');
    expect(loadSave('sorceress').gold).toBe(start + 3);
  });

  test("a save held from one mode is never written over the other's", () => {
    page('hardcore');
    const hc = loadSave('druid');
    hc.gold = 5;
    writeSave(hc);
    page('softcore');
    const sc = localStorage.getItem(SOFTCORE);
    // An in-memory Hardcore save on a Softcore page (no module does this; the write refuses it all the same).
    expect(writeSave(hc)).toBe(false);
    expect(localStorage.getItem(SOFTCORE)).toBe(sc);
    page('hardcore');
    const hcText = localStorage.getItem(HARDCORE);
    expect(writeSave({ ...hc, mode: undefined } as Save)).toBe(false);
    expect(localStorage.getItem(HARDCORE)).toBe(hcText);
  });

  test("the other mode's save copied into this one's place is marked edited, and still plays", () => {
    const played = softcorePlayed();
    const sc = localStorage.getItem(SOFTCORE)!;
    page('softcore');
    const withHero = loadSave('sorceress');
    bankHero(withHero, freshTierHero('sorceress'));
    writeSave(withHero);
    const scHero = localStorage.getItem(SOFTCORE)!;
    // Softcore's save, with no hero living in it, into Hardcore's place: it plays, and Hardcore has no one to mark.
    page('hardcore');
    localStorage.setItem(HARDCORE, sc);
    const save = loadSave('sorceress');
    expect(save.mode).toBe('hc');
    expect(save.gold).toBe(played.gold);
    // One with a hero living in it: Hardcore marks her, for good (HOR-3539), not the save.
    page('hardcore');
    localStorage.setItem(HARDCORE, scHero);
    const marked = loadSave('sorceress');
    expect(marked.leaderboard?.edited).toBeUndefined();
    expect(heroOf(marked, 'sorceress')?.unranked).toBe('edited');
    // Hardcore's save into Softcore's place: Softcore's own mark, on the save, as ever.
    page('softcore');
    localStorage.setItem(SOFTCORE, JSON.stringify({ ...JSON.parse(localStorage.getItem(HARDCORE)!) }));
    expect(loadSave('sorceress').leaderboard?.edited).toBe(true);
  });

  test("each mode keeps its last hero picked", () => {
    page('softcore');
    rememberClass('amazon');
    page('hardcore');
    expect(rememberedClass()).toBeNull();
    rememberClass('assassin');
    expect(rememberedClass()).toBe('assassin');
    page('softcore');
    expect(rememberedClass()).toBe('amazon');
    expect(localStorage.getItem('d2-survivors/class/v1')).toBe('amazon');
    expect(localStorage.getItem('d2-survivors/hc/class/v1')).toBe('assassin');
  });
});

describe('what crosses', () => {
  test("the player id, name and LOOT FILTER are copied as Hardcore's save is made, and nothing else", () => {
    const sc = softcorePlayed();
    page('hardcore');
    const hc = loadSave('sorceress');
    expect(hc.leaderboard).toEqual({ id: sc.leaderboard!.id, name: 'Akara' });
    expect(hc.lootFilter).toEqual({ magic: 'hide' });
    expect(hc.gold).toBe(0);
    expect(hc.ranks).toEqual({});
    // Copied once: Hardcore's filter is its own from then on.
    hc.lootFilter = { rare: 'sell' };
    writeSave(hc);
    page('softcore');
    expect(loadSave('sorceress').lootFilter).toEqual({ magic: 'hide' });
    page('hardcore');
    expect(loadSave('sorceress').lootFilter).toEqual({ rare: 'sell' });
  });

  test("Hardcore's START OVER keeps the shared player id and name: one player on the board still", () => {
    const sc = softcorePlayed();
    const before = localStorage.getItem(SOFTCORE);
    page('hardcore');
    const hc = loadSave('sorceress');
    hc.gold = 500;
    writeSave(hc);
    expect(startOver()).toBe(true);
    const fresh = loadSave('sorceress');
    expect(fresh.gold).toBe(0);
    expect(fresh.mode).toBe('hc');
    expect(fresh.leaderboard).toEqual({ id: sc.leaderboard!.id, name: 'Akara' });
    expect(localStorage.getItem(SOFTCORE)).toBe(before);
    // Softcore's START OVER is as it was: an empty save.
    page('softcore');
    expect(startOver()).toBe(true);
    expect(loadSave('sorceress').leaderboard).toBeUndefined();
  });

  test("an edited Softcore save's mark isn't copied, nor SEND MY RUNS off", () => {
    page('softcore');
    const sc = loadSave('sorceress');
    sc.leaderboard = { id: newPlayerId(), edited: true, off: true, imported: true };
    writeSave(sc);
    page('hardcore');
    expect(loadSave('sorceress').leaderboard).toEqual({ id: sc.leaderboard.id });
  });

  test('a rename renames both, and the other save keeps everything else', () => {
    const sc = softcorePlayed();
    page('hardcore');
    const hc = loadSave('sorceress');
    writeSave(hc);
    hc.leaderboard = { ...hc.leaderboard, name: 'Kashya' };
    writeSave(hc);
    expect(shareIdentity(hc)).toBe(true);
    const raw = JSON.parse(localStorage.getItem(SOFTCORE)!);
    expect(sealState(raw)).toBe('sealed');
    expect(raw.leaderboard).toEqual({ id: sc.leaderboard!.id, name: 'Kashya' });
    expect(raw.gold).toBe(sc.gold);
    // Nothing more to change: nothing written.
    const text = localStorage.getItem(SOFTCORE);
    expect(shareIdentity(hc)).toBe(false);
    expect(localStorage.getItem(SOFTCORE)).toBe(text);
    page('softcore');
    const back = loadSave('sorceress');
    expect(back.leaderboard).toEqual({ id: sc.leaderboard!.id, name: 'Kashya' });
    expect(back.leaderboard?.edited).toBeUndefined();
    // And back the other way: the name cleared in Softcore clears Hardcore's.
    delete back.leaderboard!.name;
    writeSave(back);
    expect(shareIdentity(back)).toBe(true);
    page('hardcore');
    expect(loadSave('sorceress').leaderboard).toEqual({ id: sc.leaderboard!.id });
  });

  test("an id made in one save goes to the other where it has none, never over one it has", () => {
    page('softcore');
    writeSave(loadSave('amazon'));
    page('hardcore');
    const hc = loadSave('amazon');
    expect(hc.leaderboard).toBeUndefined();
    hc.leaderboard = { id: newPlayerId() };
    writeSave(hc);
    expect(shareIdentity(hc)).toBe(true);
    page('softcore');
    const sc = loadSave('amazon');
    expect(sc.leaderboard?.id).toBe(hc.leaderboard.id);
    sc.leaderboard = { id: newPlayerId() };
    writeSave(sc);
    expect(shareIdentity(sc)).toBe(false);
    page('hardcore');
    expect(loadSave('amazon').leaderboard?.id).toBe(hc.leaderboard.id);
  });

  test('a save edited outside the game is never sealed by a rename', () => {
    softcorePlayed();
    const raw = JSON.parse(localStorage.getItem(SOFTCORE)!);
    raw.gold = 999_999;
    const edited = JSON.stringify(raw);
    localStorage.setItem(SOFTCORE, edited);
    page('hardcore');
    const hc = loadSave('sorceress');
    hc.leaderboard = { ...hc.leaderboard, name: 'Gheed' };
    expect(shareIdentity(hc)).toBe(false);
    expect(localStorage.getItem(SOFTCORE)).toBe(edited);
  });

  test("Softcore's SEND MY RUNS off still holds its waiting runs from a Hardcore page", () => {
    page('softcore');
    holdRuns(true);
    expect(runsHeld()).toBe(true);
    // Hardcore's save says nothing of SEND MY RUNS: the game's start (Game.ts) and the board's panel leave the hold as it is.
    page('hardcore');
    holdRuns(false);
    expect(runsHeld()).toBe(true);
    page('softcore');
    holdRuns(false);
    expect(runsHeld()).toBe(false);
  });

  test("Hardcore's runs go to its own boards (HOR-3540), never a Softcore one", () => {
    const run = { counts: true, tainted: false, harness: false };
    const clean = { search: '', dev: false, webdriver: false };
    page('softcore');
    expect(runClimbs(run, clean)).toBe(true);
    // Its clears are sent and climb as Softcore's do, as version 7 records to POST /hc/runs (the old service, retired 19 Dec 2026),
    // which the service puts on `hc-*` boards alone and refuses at POST /runs.
    page('hardcore');
    expect(runClimbs(run, clean)).toBe(true);
  });
});

describe('no codes', () => {
  /** `raw` as a save code, sealed as the game seals one. */
  async function codeOf(raw: object) {
    const deflated = new Blob([sealedJson(raw)]).stream().pipeThrough(new CompressionStream('deflate'));
    const bytes = new Uint8Array(await new Response(deflated).arrayBuffer());
    return `D2S1:${btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
  }

  test('no code is made of a Hardcore save', async () => {
    page('hardcore');
    const hc = loadSave('sorceress');
    await expect(saveCode(hc)).rejects.toThrow();
    expect(importSave(hc)).toBe(false);
    expect(localStorage.getItem('d2-survivors/hc/before-import')).toBeNull();
  });

  test('a code that says it is Hardcore is refused', async () => {
    page('hardcore');
    const hc = loadSave('sorceress');
    hc.gold = 10;
    page('softcore');
    const read = await readSaveCode(await codeOf({ ...JSON.parse(JSON.stringify(hc)) }));
    expect('error' in read && read.error).toContain('Hardcore');
    // A Softcore code still reads as ever.
    const sc = loadSave('sorceress');
    sc.gold = 10;
    const ok = await readSaveCode(await saveCode(sc));
    expect('save' in ok && ok.save.gold).toBe(10);
  });

  test("Hardcore's save is never due an export", () => {
    const browser = { userAgent: 'Chrome/130', standalone: false, desktop: false };
    page('hardcore');
    const hc = loadSave('sorceress');
    hc.gold = 100;
    expect(exportDue(hc, browser)).toBe(false);
    page('softcore');
    const sc = loadSave('sorceress');
    sc.gold = 100;
    expect(exportDue(sc, browser)).toBe(true);
  });
});

describe('a save that holds', () => {
  test('Hardcore stays closed without Web Locks: Softcore opens, the menu says why, and the stored mode goes back', () => {
    localStorage.setItem(MODE_KEY, 'hardcore');
    resetSaveMode();
    expect(settleMode(false, '', DEV)).toBe('softcore');
    expect(storedMode()).toBe('softcore');
    expect(takeSaveNote()?.title).toBe(HARDCORE_CLOSED_LINE.replace(/\.$/, ''));
    expect(hardcoreRefusal(false)).toBe(HARDCORE_CLOSED_LINE);
    expect(hardcoreRefusal(true)).toBeNull();
  });

  test("Hardcore stays closed where storage refuses the save", () => {
    const real = localStorage.setItem;
    localStorage.setItem = () => {
      throw new DOMException('QuotaExceededError');
    };
    try {
      expect(storageHolds()).toBe(false);
      expect(hardcoreRefusal(true)).toBe(HARDCORE_CLOSED_LINE);
      resetSaveMode();
      expect(settleMode(true, '?mode=hardcore', DEV)).toBe('softcore');
    } finally {
      localStorage.setItem = real;
    }
  });

  test("Safari outside an installed web app warns before Hardcore; elsewhere it doesn't", () => {
    const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15';
    expect(hardcoreWarning({ userAgent: safari, standalone: false, desktop: false })).toBe(SAFARI_HARDCORE_LINE);
    expect(hardcoreWarning({ userAgent: safari, standalone: true, desktop: false })).toBeNull();
    expect(hardcoreWarning({ userAgent: 'Chrome/130', standalone: false, desktop: false })).toBeNull();
  });

  test('?mode= works only in a dev build or the preview', () => {
    expect(modeAsked('?mode=hardcore', true)).toBe('hardcore');
    expect(modeAsked('?mode=hardcore', false)).toBeNull();
    expect(modeAsked('?mode=hc', true)).toBeNull();
    resetSaveMode();
    expect(settleMode(true, '?mode=hardcore', false)).toBe('softcore');
  });

  test('a page whose mode was read before it settled stays Softcore', () => {
    localStorage.setItem(MODE_KEY, 'hardcore');
    resetSaveMode();
    expect(saveMode()).toBe('softcore');
    expect(settleMode(true, '', DEV)).toBe('softcore');
    expect(fixMode('hardcore')).toBe(false);
  });
});
