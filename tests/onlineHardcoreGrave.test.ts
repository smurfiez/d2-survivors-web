// HOR-9049: an online Hardcore Assassin died on 3 Dec (HOR-9048, desktop 20261130.3) and left no grave: "hardcore: the
// assassin fell with no hero id, so no grave". A grave is keyed by her permanent id, Save.climbs[cls].hero (graves.ts
// layGrave, HOR-3539), and online nothing made it: the page's save is the server's as it is (page.ts, no loadSave and
// so no syncClimbs), its writes go to the sync with no heroIds (meta.ts writeSave), the life record's check-in that
// makes it offline is offline's alone (Game.ts hcFollows, HOR-7493), and every run's end loads the server's save again
// (sync.ts replace), which holds only what a run's batches sent. A hero made online who never cleared or lost a Terror
// tier had none. The server's reload keeps the id where a run sent one (below): it isn't what loses it.
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import '../src/game/skills.ts';
import type { ClassName } from '../src/game/classes/kit.ts';
import { GRAVES_KEY, layGrave, readGraves, useGraveStores } from '../src/game/graves.ts';
import { deathSeams, fallenOf, hardcoreDeath } from '../src/game/hardcoreDeath.ts';
import { bankHero, useSaveStore, writeSave, type Save } from '../src/game/meta.ts';
import { resetModeSwitch, settleMode } from '../src/game/modeSwitch.ts';
import { applyPatch, diffSave } from '../src/game/online/runPatch.ts';
import { resetSaveMode } from '../src/game/saveMode.ts';
import { resetSaveTrouble } from '../src/game/saveTrouble.ts';
import { freshTierHero } from '../src/game/terror.ts';
import { heroIdFor } from '../src/game/climb.ts';

/** An online Hardcore page's save, held in memory as page.ts holds the server's: writes go nowhere on the device. */
function onlinePage(save: Save) {
  resetSaveMode();
  resetModeSwitch();
  settleMode(true, '?mode=hardcore', true);
  useSaveStore({ load: () => save, write: () => {} });
  return save;
}

/** A Hardcore save as the server holds one whose Assassin was made online: banked, never in the tiers. */
function serverSave(cls: ClassName): Save {
  const save = { version: 24, mode: 'hc', gold: 1000, ranks: {}, bestTimes: { normal: 0, nightmare: 0, hell: 0 }, unlocked: {}, stashTabs: {}, inventoryByClass: {}, equippedByClass: {} } as unknown as Save;
  bankHero(save, freshTierHero(cls));
  return JSON.parse(JSON.stringify(save)) as Save;
}

/** The run's end: the server's save after its batches (the copy's changes against it, applied), loaded again in place. */
function reloadAfterRun(copy: Save, server: Save, cls: ClassName): Save {
  const applied = applyPatch(server, diffSave(server, copy, cls));
  if (!applied.ok) throw new Error(applied.why);
  const theirs = JSON.parse(JSON.stringify(applied.save)) as Record<string, unknown>;
  const held = copy as unknown as Record<string, unknown>;
  for (const key of Object.keys(held)) if (!(key in theirs)) delete held[key];
  Object.assign(held, theirs);
  return applied.save;
}

/** `cls` dies, as Game.dieForGood writes it. */
function dies(save: Save, cls: ClassName) {
  hardcoreDeath(save, fallenOf(save, { cls, level: 40, xp: 500_000, difficulty: 'hell', tier: null, act: 1, side: null, time: 300, by: { who: 'Fallen', what: null }, worn: { ...save.equippedByClass[cls] }, now: Date.UTC(2026, 11, 3) }));
}

const graves = () => readGraves(localStorage.getItem(GRAVES_KEY))?.graves ?? [];

beforeEach(() => {
  localStorage.clear();
  resetSaveTrouble();
  useGraveStores({ desktop: null, far: null, now: () => 0 });
  deathSeams.grave = layGrave;
  deathSeams.service = () => {};
});

afterEach(() => {
  useSaveStore(null);
  useGraveStores({});
});

describe('an online Hardcore hero leaves a grave (HOR-9049)', () => {
  test('an Assassin made online, who dies after the server loaded her save again, has a grave by her id', () => {
    const server = serverSave('assassin');
    const save = onlinePage(structuredClone(server));
    // The camp's writes go to the sync, as they did: nothing on the device, and no id made there.
    writeSave(save);
    expect(save.climbs?.assassin).toBeUndefined();
    // A run plays and ends: the save loaded again from the server (sync.ts replace, "run").
    save.gold += 250;
    reloadAfterRun(save, server, 'assassin');
    expect(save.gold).toBe(1250);
    dies(save, 'assassin');
    const laid = graves();
    expect(laid).toHaveLength(1);
    expect(laid[0]).toMatchObject({ cls: 'assassin', level: 40 });
    expect(laid[0].hero).toMatch(/\S/);
    // Her record in Save.fallen carries the same id.
    expect(save.fallen?.at(-1)?.hero).toBe(laid[0].hero);
  });

  test("the server's reload keeps an id a run sent: it isn't what loses it", () => {
    const server = serverSave('assassin');
    const save = onlinePage(structuredClone(server));
    // Her record made in the run, as a Terror tier's clear or loss makes it (climb.ts syncClimb).
    const hero = heroIdFor(save, 'assassin');
    reloadAfterRun(save, server, 'assassin');
    expect(save.climbs?.assassin?.hero).toBe(hero);
    dies(save, 'assassin');
    expect(graves().map((g) => g.hero)).toEqual([hero]);
  });

  test("a hero made after one who fell is laid by her own id, never the fallen one's", () => {
    const server = serverSave('assassin');
    const save = onlinePage(structuredClone(server));
    dies(save, 'assassin');
    const first = graves()[0].hero;
    bankHero(save, freshTierHero('assassin'));
    dies(save, 'assassin');
    const both = graves().map((g) => g.hero);
    expect(both).toHaveLength(2);
    expect(both[1]).not.toBe(first);
  });
});
