// HOR-2277 (the user, 22 Oct): Akara's paid re-draft costs more each time. The free ones stay one a difficulty beaten;
// then 1,000 gold, 2,000, 3,000 … and, since the user's word of 25 Oct (HOR-3213), up to 20,000 and that from then on
// (it stopped at 5,000). The count is the class's: a save, its code and a
// restart keep it.
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import { akaraLines, type AkaraFacts } from '../src/game/akaraMenu.ts';
import ko from '../src/game/lang/ko.json';
import { Translator } from '../src/game/lang/translate.ts';
import { bankHero, freeReset, loadSave, readSaveCode, resetHero, resetPrice, RESET_PRICE_CAP, RESET_PRICE_STEP, restartHero, saveCode, swapRetired, writeSave, type Save } from '../src/game/meta.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { freshTierHero } from '../src/game/terror.ts';

/** A sorceress at `level`, banked as Hell's Baal fell. */
function hero(level: number): SavedRun {
  const h = freshTierHero('sorceress');
  return { ...h, difficulty: 'hell', run: { ...h.run, level, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}

/** A save whose sorceress has beaten Normal's and Nightmare's Baal at level 80, her free re-drafts all taken. */
function banked(gold = 100_000): Save {
  const save = { ...loadSave('sorceress'), unlocked: { sorceress: 'hell' as const }, baalSlain: { sorceress: 'nightmare' as const }, gold };
  bankHero(save, hero(80));
  save.resets = { sorceress: ['nightmare', 'hell'] };
  return save;
}

beforeEach(() => localStorage.clear());

describe("Akara's re-draft price", () => {
  test('free ones first, then 1,000 gold rising 1,000 a time to 20,000, and 20,000 from then on (HOR-3213)', () => {
    const save = banked(1_000_000);
    save.resets = undefined;
    // The free ones, one a difficulty beaten (Nightmare and Hell open), cost nothing and count nothing.
    expect(resetHero(save, 'sorceress')).toBe('free');
    expect(resetHero(save, 'sorceress')).toBe('free');
    expect(freeReset(save, 'sorceress')).toBeNull();
    expect(save.gold).toBe(1_000_000);
    const paid: number[] = [];
    for (let i = 0; i < 24; i++) {
      const before = save.gold;
      const price = resetPrice(save, 'sorceress');
      expect(resetHero(save, 'sorceress')).toBe('paid');
      expect(before - save.gold).toBe(price);
      paid.push(price);
    }
    expect(paid).toEqual([...Array.from({ length: 20 }, (_, i) => 1000 * (i + 1)), 20_000, 20_000, 20_000, 20_000]);
    expect(RESET_PRICE_CAP).toBe(20_000);
    expect(save.paidResets).toEqual({ sorceress: 24 });
    // Past the old cap of 5,000: the sixth paid one costs 6,000.
    expect(paid[5]).toBe(6000);
    // Another class's count is its own.
    expect(resetPrice(save, 'amazon')).toBe(1000);
  });

  test('short of the price, nothing is taken', () => {
    const save = banked(2500);
    save.paidResets = { sorceress: 2 };
    expect(resetPrice(save, 'sorceress')).toBe(3000);
    expect(resetHero(save, 'sorceress')).toBeNull();
    expect(save.gold).toBe(2500);
    expect(save.paidResets).toEqual({ sorceress: 2 });
  });

  test('a save, its code, a restart and a swap keep the count', async () => {
    const save = banked();
    save.paidResets = { sorceress: 3 };
    writeSave(save);
    const loaded = loadSave('sorceress');
    expect(resetPrice(loaded, 'sorceress')).toBe(4000);
    const read = await readSaveCode(await saveCode(loaded));
    expect('save' in read && resetPrice(read.save, 'sorceress')).toBe(4000);
    expect(restartHero(loaded, 'sorceress')).toBe(true);
    expect(resetPrice(loaded, 'sorceress')).toBe(4000);
    expect(swapRetired(loaded, 'sorceress', 0)).toBe(true);
    expect(resetPrice(loaded, 'sorceress')).toBe(4000);
    // What makes no sense of it is dropped, never the save.
    writeSave({ ...loaded, paidResets: { sorceress: -2, amazon: 1.5, nobody: 4 } as never });
    expect(loadSave('sorceress').paidResets).toBeUndefined();
  });

  test('the menu names the next price with thousands commas, greyed when the bank is short; in Korean too', () => {
    const facts: AkaraFacts = {
      name: 'Sorceress',
      level: 99,
      bank: { level: 99, redraft: 0, waiting: false },
      free: false,
      price: 3000,
      affordable: false,
      saved: null,
      glows: false,
      retired: [],
    };
    const [line] = akaraLines({ ...facts, rise: { step: RESET_PRICE_STEP, cap: RESET_PRICE_CAP } }, 'main', null);
    // What it gives back past her picks, and what a paid one rises to (HOR-3213).
    expect(line.notes).toEqual([
      { text: 'Keeps your level 99 and gear · 3,000 gold', color: 'grey' },
      { text: "Cain's Tomes and Books come back to read again", color: 'grey' },
      { text: 'Each paid re-draft costs 1,000 more, up to 20,000 gold', color: 'grey' },
    ]);
    expect(line.disabled).toBe(true);
    const korean = new Translator([ko as Record<string, string>]);
    expect(korean.translate(line.notes[0].text)).toBe('레벨 99과(와) 장비는 그대로 · 3,000 골드');
    expect(korean.translate(line.notes[1].text)).toBe('케인의 고서와 기술 책을 돌려받아 다시 읽습니다');
    expect(korean.translate(line.notes[2].text)).toBe('유료 다시 뽑기는 할 때마다 1,000 골드씩 올라 최대 20,000 골드입니다');
    // A free one says nothing of the price.
    expect(akaraLines({ ...facts, free: true, affordable: true, rise: { step: RESET_PRICE_STEP, cap: RESET_PRICE_CAP } }, 'main', null)[0].notes.map((n) => n.text)).toEqual(['Keeps your level 99 and gear · free', "Cain's Tomes and Books come back to read again"]);
    const waiting = akaraLines({ ...facts, bank: { level: 99, redraft: 4, waiting: true } }, 'main', null)[0].notes[0].text;
    expect(waiting).toBe('Level 99 · 4 levels waiting · 3,000 gold');
    expect(korean.translate(waiting)).toBe('레벨 99 · 대기 중인 레벨 4 · 3,000 골드');
  });
});
