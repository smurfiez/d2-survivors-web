// The tier boxes (HOR-8337, meta.ts boxTiers, terror.ts TIER_BOXES; the owner's of 27 Nov: "someone that did t2000 can't
// start a 1"): every ladder whose deepest tier cleared reaches T250 starts at its box's tier, the hero's and each retired
// copy's, in Softcore and Hardcore, on the device, in a save code and on the online server; a saved tier run past its box
// ends banked with no death's cost; the boxes run once a save ever, and a save this build makes is marked from the
// first; the furthest tier from before stays the item check's (climb.ts deepTier).
import { beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/index.ts';
import { climbRecord } from '../src/game/climb.ts';
import { bankHero, boxTiers, freshSave, heroOf, keepRun, keptHero, loadSave, readSaveCode, retiredOf, SAVE_VERSION, saveCode, savedRun, TIER_BOX_VERSION, upgradeSave, writeSave, type RetiredHero, type Save } from '../src/game/meta.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { tierBoxesOnce } from '../src/game/online/page.ts';
import type { SavedRun } from '../src/game/resume.ts';
import { sealedJson } from '../src/game/saveSeal.ts';
import { resetSaveTrouble, takeSaveNote } from '../src/game/saveTrouble.ts';
import { bestTier, freshTierHero, rollOffers, terrorOf, TIER_BOXES, tierBox, tierCleared, tierStart, type TerrorRecord } from '../src/game/terror.ts';
import { seedRandom } from './random.ts';

const KEY = 'd2-survivors/save/v1';
const stored = () => JSON.parse(localStorage.getItem(KEY)!) as Record<string, any>;

/** A save as the build before writes one: version 21, the waves' (no restart due), no boxes' mark. */
const before = (changes: Partial<Save> = {}): Save => ({
  version: 21,
  gold: 1234,
  ranks: {},
  bestTimes: { normal: 0, nightmare: 0, hell: 0 },
  unlocked: {},
  stashTabs: {},
  inventoryByClass: {},
  equippedByClass: {},
  stockByClass: {},
  gambleByClass: {},
  wavesRestart: { deep: 0 },
  ...changes,
});

/** A ladder whose deepest clear is `deepest`, the next tier open (or `open`). */
const ladder = (deepest: number, open = deepest + 1): TerrorRecord => ({ open, best: deepest, cleared: deepest, offers: rollOffers(open), waves: true });

/** `cls` at `level`, banked as Hell's Baal or a tier fell. */
function heroAt(cls: ClassName, level: number, xp = 1000): SavedRun {
  const h = freshTierHero(cls);
  return { ...h, time: level * 60, run: { ...h.run, level, xp, pendingLevelUps: 0 }, build: { ...h.build, level, history: Array(level - 1).fill('level') } };
}

/** `hero`'s tier run of `tier` at its act's start, further along (`level`), as CONTINUE keeps it. */
function tierRunOf(hero: SavedRun, tier: number, level: number): SavedRun {
  const run = tierStart(hero, { tier, act: 2, affixes: ['strong'] }, 0);
  return { ...run, time: hero.time + 300, run: { ...run.run, level, xp: hero.run.xp + 5000 }, build: { ...run.build, level, history: Array(level - 1).fill('level') } };
}

/** A retired copy with `terror` reached and a bank. */
const copyOf = (terror: TerrorRecord, kept: SavedRun): RetiredHero => ({ kept, reached: { unlocked: 'hell', baalSlain: 'hell', terror }, why: 'restart' });

/** A save whose sorceress (hero and one retired copy) cleared `deepest`, in `mode`, as the build before wrote it. */
function deepSave(deepest: number, hc = false): Save {
  const save = before({ unlocked: { sorceress: 'hell' }, baalSlain: { sorceress: 'hell' }, terror: { sorceress: ladder(deepest) }, ...(hc && { mode: 'hc' as const }) });
  bankHero(save, heroAt('sorceress', 95));
  save.retired = { sorceress: [copyOf(ladder(deepest), heroAt('sorceress', 90))] };
  return save;
}

/** The save brought up as the device and the server bring a stored one up (upgradeSave), JSON's way round. */
const upgraded = (save: Save, hc = false) => upgradeSave(JSON.parse(JSON.stringify(save)) as Record<string, unknown>, { lastClass: 'sorceress', hc }).save;

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
});

/** Each box edge: the deepest tier cleared, and where the owner's table starts it (null: unchanged). */
const EDGES: [number, number | null][] = [
  [249, null],
  [250, 250],
  [499, 250],
  [500, 400],
  [799, 400],
  [800, 550],
  [1299, 550],
  [1300, 700],
  [1999, 700],
  [2000, 800],
  [2179, 800],
];

describe("the owner's table (TIER_BOXES)", () => {
  test('each edge lands in its box', () => {
    expect(TIER_BOXES).toEqual([
      { from: 2000, at: 800 },
      { from: 1300, at: 700 },
      { from: 800, at: 550 },
      { from: 500, at: 400 },
      { from: 250, at: 250 },
    ]);
    for (const [deepest, at] of EDGES) expect(tierBox(deepest), `T${deepest}`).toBe(at);
  });

  for (const hc of [false, true]) {
    test(`${hc ? 'Hardcore' : 'Softcore'}: the hero and a retired copy at each edge start where the table says`, () => {
      seedRandom(hc ? 82 : 81);
      for (const [deepest, at] of EDGES) {
        const save = upgraded(deepSave(deepest, hc), hc);
        const want = at === null ? { open: deepest + 1, best: deepest, cleared: deepest } : { open: at, best: at - 1, cleared: at - 1 };
        const hero = terrorOf(save, 'sorceress')!;
        const copy = retiredOf(save, 'sorceress')[0].reached.terror!;
        expect(hero, `T${deepest}`).toMatchObject(want);
        expect(copy, `T${deepest}'s copy`).toMatchObject(want);
        // Three new offers at the tier open, as a clear rolls them.
        for (const record of [hero, copy]) {
          expect(record.offers).toHaveLength(3);
          expect(record.offers.every((o) => o.tier === record.open)).toBe(true);
        }
        // The mark only where a box moved something: a save under T250 everywhere is as it was.
        expect(save.tierBoxes).toEqual(at === null ? undefined : { deep: deepest, moved: { sorceress: at } });
        expect(save.version).toBe(SAVE_VERSION);
        // Level, bank and the copy as they were.
        expect(keptHero(save, 'sorceress')!.run.level).toBe(95);
        expect(retiredOf(save, 'sorceress')[0].kept!.run.level).toBe(90);
      }
    });
  }

  test('a ladder open below its box (a restart or swap climbing again, or deaths) keeps its tier open: the box opens nothing', () => {
    seedRandom(83);
    const save = before({ unlocked: { amazon: 'hell' }, terror: { amazon: { open: 50, best: 2000, cleared: 49, offers: rollOffers(50), waves: true } } });
    bankHero(save, heroAt('amazon', 99));
    const offers = structuredClone(terrorOf(save, 'amazon')!.offers);
    expect(boxTiers(save)).toEqual({});
    expect(terrorOf(save, 'amazon')).toMatchObject({ open: 50, best: 799, cleared: 49, offers });
    expect(save.tierBoxes).toEqual({ deep: 2000 });
  });

  test('a Pandemonium or Uber Tristram offer taken (its keys or organs spent) stays through the new offers', () => {
    seedRandom(84);
    const spentKeys = { tier: 1500, act: 4, affixes: [], uber: 'matron' as const, keys: ['k1', 'k2', 'k3'] };
    const spentOrgans = { tier: 1500, act: 4, affixes: [], finale: true as const, organs: ['o1', 'o2', 'o3'] };
    const save = before({ unlocked: { druid: 'hell' }, terror: { druid: { open: 1500, best: 1499, cleared: 1499, offers: [spentKeys, spentOrgans, ...rollOffers(1500).slice(0, 1)], waves: true } } });
    bankHero(save, heroAt('druid', 99));
    expect(boxTiers(save)).toEqual({ druid: 700 });
    const offers = terrorOf(save, 'druid')!.offers;
    expect(offers.slice(0, 2)).toEqual([spentKeys, spentOrgans]);
    expect(offers.slice(2).every((offer) => offer.tier === 700 && !offer.keys && !offer.organs)).toBe(true);
    expect(offers).toHaveLength(3);
  });

  test("a best kept while the tiers are shut (Akara's restart) is the tier below its box; her next openTerror takes it", () => {
    seedRandom(84);
    const save = before({ unlocked: { paladin: 'normal' } });
    bankHero(save, heroAt('paladin', 30));
    heroOf(save, 'paladin')!.best = 1500;
    save.retired = { paladin: [{ ...copyOf(ladder(1500), heroAt('paladin', 99)), best: 1500 }] };
    boxTiers(save);
    expect(heroOf(save, 'paladin')!.best).toBe(699);
    expect(bestTier(save, 'paladin')).toBe(699);
    expect(retiredOf(save, 'paladin')[0]).toMatchObject({ best: 699, reached: { terror: { open: 700, best: 699 } } });
    expect(save.tierBoxes).toEqual({ deep: 1500 });
  });
});

describe('a tier run saved for CONTINUE', () => {
  test('past the box: ended with no death, the hero banked as the run stands', () => {
    seedRandom(85);
    const hero = heroAt('necromancer', 95);
    const save = before({ unlocked: { necromancer: 'hell' }, terror: { necromancer: { ...ladder(1400), playing: 0, left: true } } });
    bankHero(save, hero);
    keepRun(save, tierRunOf(hero, 1401, 96));
    const xp = savedRun(save, 'necromancer')!.run.xp;
    boxTiers(save);
    expect(savedRun(save, 'necromancer')).toBeNull();
    // Banked as the run stood, its level and experience whole: no tenth taken.
    expect(keptHero(save, 'necromancer')!.run).toMatchObject({ level: 96, xp });
    expect(keptHero(save, 'necromancer')!.run.terror).toBeUndefined();
    const record = terrorOf(save, 'necromancer')!;
    expect(record).toMatchObject({ open: 700, best: 699, cleared: 699 });
    expect(record.playing).toBeUndefined();
    expect(record.left).toBeUndefined();
  });

  test("a retired copy's past the box ends the same; a replay at or under the box plays on, one past it ends", () => {
    seedRandom(86);
    const a = heroAt('druid', 90);
    const b = heroAt('druid', 92);
    const save = before({ unlocked: { druid: 'hell' }, terror: { druid: { ...ladder(900), replay: { tier: 500, act: 1, affixes: [] }, left: true } } });
    bankHero(save, heroAt('druid', 97));
    keepRun(save, tierRunOf(keptHero(save, 'druid')!, 500, 97));
    save.retired = {
      druid: [
        { ...copyOf({ ...ladder(900), playing: 1 }, a), run: tierRunOf(a, 901, 91) },
        { ...copyOf({ ...ladder(900), replay: { tier: 600, act: 0, affixes: [] } }, b), run: tierRunOf(b, 600, 93) },
      ],
    };
    boxTiers(save);
    // The hero's replay of 500, under the box's 549: it plays on.
    expect(savedRun(save, 'druid')?.run.terror).toBe(500);
    expect(terrorOf(save, 'druid')).toMatchObject({ open: 550, cleared: 549, replay: { tier: 500 }, left: true });
    const [first, second] = retiredOf(save, 'druid');
    expect(first.run).toBeUndefined();
    expect(first.kept!.run.level).toBe(91);
    expect(first.reached.terror).toMatchObject({ open: 550, best: 549 });
    expect(first.reached.terror!.playing).toBeUndefined();
    // Her replay of 600, past 549: ended, banked.
    expect(second.run).toBeUndefined();
    expect(second.kept!.run.level).toBe(93);
    expect(second.reached.terror!.replay).toBeUndefined();
  });
});

describe('once a save, ever', () => {
  test('a second run moves nothing: T800 stays T800, never the T550 box', () => {
    seedRandom(87);
    const save = upgraded(deepSave(2179));
    expect(terrorOf(save, 'sorceress')!.open).toBe(800);
    expect(boxTiers(save)).toBeNull();
    const again = upgraded(save);
    expect(terrorOf(again, 'sorceress')).toMatchObject({ open: 800, best: 799 });
    expect(again.tierBoxes).toEqual({ deep: 2179, moved: { sorceress: 800 } });
  });

  test('a rollback writes it back at 21 with the mark kept (a field it doesn\'t know), and the roll forward boxes nothing', () => {
    seedRandom(88);
    localStorage.setItem(KEY, sealedJson(deepSave(1600)));
    expect(terrorOf(loadSave('sorceress'), 'sorceress')!.open).toBe(700);
    expect(takeSaveNote()).toMatchObject({ title: 'Terror tiers rebalanced' });
    // The build before plays it at 21 and climbs to 705; its loadSave keeps `tierBoxes` as it is.
    const raw = stored();
    delete raw.seal;
    raw.version = 21;
    raw.terror.sorceress = { ...raw.terror.sorceress, open: 706, best: 705, cleared: 705, offers: rollOffers(706) };
    localStorage.setItem(KEY, sealedJson(raw));
    const forward = loadSave('sorceress');
    expect(terrorOf(forward, 'sorceress')).toMatchObject({ open: 706, best: 705 });
    expect(takeSaveNote()).toBeNull();
  });

  test('a save this build makes is at TIER_BOX_VERSION from the first, and climbs past T250 with no box at its next load', () => {
    seedRandom(89);
    const save = loadSave('sorceress');
    expect(TIER_BOX_VERSION).toBe(22);
    expect(save.version).toBeGreaterThanOrEqual(TIER_BOX_VERSION);
    expect(freshSave(false, 1_800_000_000).version).toBeGreaterThanOrEqual(TIER_BOX_VERSION);
    expect(freshSave(true, 1_800_000_000).version).toBeGreaterThanOrEqual(TIER_BOX_VERSION);
    bankHero(save, heroAt('sorceress', 95));
    save.unlocked = { sorceress: 'hell' };
    save.terror = { sorceress: ladder(1) };
    for (let tier = 2; tier <= 300; tier++) tierCleared(save, 'sorceress', tier);
    writeSave(save);
    expect(terrorOf(loadSave('sorceress'), 'sorceress')).toMatchObject({ open: 301, best: 300 });
    expect(takeSaveNote()).toBeNull();
    // On the online server too: a save it made now, climbed past T250, is never brought up through the boxes.
    const online = { ...freshSave(false, 1_800_000_000), ...JSON.parse(JSON.stringify({ heroes: save.heroes, unlocked: save.unlocked, terror: save.terror })) };
    const up = serverRules.upgrade(online as never, new Map()) as unknown as Save;
    expect(terrorOf(up, 'sorceress')).toMatchObject({ open: 301, best: 300 });
    expect(up.tierBoxes).toBeUndefined();
  });
});

describe('on the device', () => {
  test('loadSave boxes it, says it once in plain words, and writes it back marked at this version', () => {
    seedRandom(90);
    const save = deepSave(850);
    bankHero(save, heroAt('amazon', 92));
    save.unlocked.amazon = 'hell';
    save.terror!.amazon = ladder(120);
    localStorage.setItem(KEY, sealedJson(save));
    const loaded = loadSave('sorceress');
    expect(takeSaveNote()).toEqual({ title: 'Terror tiers rebalanced', text: 'Deep Terror tiers are much harder now, so your Sorceress starts again at Terror 550. Your hero keeps level, build and gear.' });
    // The Amazon, under every box, has no note and no move.
    expect(takeSaveNote()).toBeNull();
    expect(terrorOf(loaded, 'amazon')).toMatchObject({ open: 121, best: 120 });
    expect(stored()).toMatchObject({ version: SAVE_VERSION, tierBoxes: { deep: 850, moved: { sorceress: 550 } }, terror: { sorceress: { open: 550 } } });
    expect(loaded.leaderboard?.edited).toBeFalsy();
  });

  test("her climb record keeps its hero id, and the item check's deepest stays the tier from before", () => {
    seedRandom(91);
    localStorage.setItem(KEY, sealedJson(deepSave(2179)));
    const first = loadSave('sorceress');
    const id = first.climbs?.sorceress?.hero;
    expect(id).toBeTruthy();
    expect(terrorOf(first, 'sorceress')!.open).toBe(800);
    expect(climbRecord(first, 'sorceress', 600)!.deep).toBe(2179);
    writeSave(first);
    expect(loadSave('sorceress').climbs?.sorceress?.hero).toBe(id);
  });

  test("a save code from before the boxes is boxed as it's read; one from this build carries the mark and isn't", async () => {
    seedRandom(92);
    const old = (await readSaveCode(await saveCode(deepSave(1300)))) as { save: Save };
    expect(terrorOf(old.save, 'sorceress')).toMatchObject({ open: 700, best: 699 });
    expect(old.save.tierBoxes).toEqual({ deep: 1300, moved: { sorceress: 700 } });
    expect(takeSaveNote()?.text).toContain('Terror 700');
    // A code made now: its ladder at 705 stays.
    old.save.terror!.sorceress = { ...ladder(705) };
    const read = (await readSaveCode(await saveCode(old.save))) as { save: Save };
    expect(terrorOf(read.save, 'sorceress')).toMatchObject({ open: 706, best: 705 });
    expect(read.save.tierBoxes).toEqual({ deep: 1300, moved: { sorceress: 700 } });
    expect(takeSaveNote()).toBeNull();
  });
});

describe('online: the server brings every save up (serverRules.ts upgrade)', () => {
  for (const hc of [false, true]) {
    test(`${hc ? 'Hardcore' : 'Softcore'}: boxed at version 22, the mark kept, and a second upgrade the same save`, () => {
      seedRandom(hc ? 94 : 93);
      const up = serverRules.upgrade(JSON.parse(JSON.stringify(deepSave(2000, hc))) as never, new Map()) as unknown as Save;
      expect(up.version).toBe(SAVE_VERSION);
      expect(SAVE_VERSION).toBe(26);
      expect(terrorOf(up, 'sorceress')).toMatchObject({ open: 800, best: 799, cleared: 799 });
      expect(retiredOf(up, 'sorceress')[0].reached.terror).toMatchObject({ open: 800, best: 799 });
      expect(up.tierBoxes).toEqual({ deep: 2000, moved: { sorceress: 800 } });
      // No menu on the server: nothing told there.
      expect(takeSaveNote()).toBeNull();
      const again = serverRules.upgrade(JSON.parse(JSON.stringify(up)) as never, new Map()) as unknown as Save;
      expect(terrorOf(again, 'sorceress')).toEqual(terrorOf(up, 'sorceress'));
    });
  }

  test('the online page says it once on this device, from the mark the server left', () => {
    const save = { tierBoxes: { deep: 2000, moved: { sorceress: 800, amazon: 250 } } } as Pick<Save, 'tierBoxes'>;
    tierBoxesOnce('acc1', 'softcore', save);
    expect(takeSaveNote()?.text).toContain('your Amazon starts again at Terror 250');
    expect(takeSaveNote()?.text).toContain('your Sorceress starts again at Terror 800');
    expect(takeSaveNote()).toBeNull();
    tierBoxesOnce('acc1', 'softcore', save);
    expect(takeSaveNote()).toBeNull();
    // Nothing moved, nothing said.
    tierBoxesOnce('acc2', 'softcore', { tierBoxes: { deep: 0 } });
    expect(takeSaveNote()).toBeNull();
  });
});

describe("the note's Korean and Chinese", () => {
  test('each language says it whole, the class and the tier in it', async () => {
    const { Translator } = await import('../src/game/lang/translate.ts');
    const { tierBoxNote } = await import('../src/game/saveTrouble.ts');
    const note = tierBoxNote('Sorceress', 550);
    for (const [lang, title, words] of [
      ['ko', '공포 영역 단계 재조정', ['원소술사', '550']],
      ['zh', '恐惧层已重新平衡', ['550']],
      ['zh-TW', '恐懼層已重新平衡', ['550']],
    ] as const) {
      const table = (await import(`../src/game/lang/${lang}.json`)).default as Record<string, string>;
      const t = new Translator([table]);
      expect(t.translate(note.title)).toBe(title);
      const text = t.translate(note.text);
      expect(text, lang).not.toMatch(/[A-Za-z]{3,}/);
      for (const word of words) expect(text).toContain(word);
    }
  });
});
