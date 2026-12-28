// HOR-8407: the stash's Collect takes from the inventory alone. It took from every stash tab the hero reaches too, so a
// copy a player set apart on a shared tab (a second base, a copy to temper) went into the Uniques tab with the rest
// (a suggestion on Discord, 26 Nov). The rule is the collectAll step's, which offline play commits, the account object applies online and a run's
// replay presses through the gear screen's logged collectAll: one step, so the three keep the same save.
import { describe, expect, test } from 'vitest';
import { SCREEN_CALLS } from '../src/game/commands.ts';
import { makeRuneword, makeUnique, uniqueList, type Item } from '../src/game/items.ts';
import ko from '../src/game/lang/ko.json';
import zh from '../src/game/lang/zh.json';
import zhTW from '../src/game/lang/zh-TW.json';
import { untranslated, untranslatedChinese } from '../src/game/lang/coverage.ts';
import { Translator } from '../src/game/lang/translate.ts';
import { loadSave, type Save } from '../src/game/meta.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { RUNEWORDS } from '../src/game/runewordList.ts';
import { commit, type ActionBody, type ActionResult } from '../src/game/saveActions.ts';
import { COLLECT_BUTTON, toCollect } from '../src/game/uniquesTab.ts';
import { saveHash } from '../online/src/saveHash.ts';

const CLS = 'sorceress' as const;
const KEY = 'd2-survivors/save/v1';
const at = (item: Item, x: number): Item => ({ ...item, at: { x, y: 0 } });
const unique = (name: string, x = 0) => at(makeUnique(uniqueList().find((u) => u.name === name)!, 60, 80), x);
const spirit = (x = 0) => at(makeRuneword(RUNEWORDS.find((d) => d.name === 'Spirit')!, 'Crystal Sword', false, 60, 80), x);
const ids = (items: readonly Item[] | undefined) => (items ?? []).map((item) => item.id);

function freshSave(): Save {
  localStorage.removeItem(KEY);
  return loadSave(CLS);
}

let seed = 1;
/** `body` as offline play commits it (Game.act), and as a replay's press of the gear screen's collectAll does. */
const offline = (save: Save, body: ActionBody): ActionResult => commit(save, { ...body, seed: seed++ });
/** `body` as the account object applies it online: read as sent, on the stored save's JSON. */
function online(save: Save, body: ActionBody): { ok: true; save: Save } | { ok: false; error: string } {
  const action = serverRules.readAction(JSON.parse(JSON.stringify(body)));
  expect(action).not.toBeNull();
  const r = serverRules.apply(JSON.parse(JSON.stringify(save)), action!, seed, seed++);
  return r.ok ? { ok: true, save: r.save as unknown as Save } : { ok: false, error: r.error };
}

/** A camp with a missing Harlequin Crest carried, and a missing Stone of Jordan and Spirit set apart on her tabs. */
function camp() {
  const save = freshSave();
  const [shako, soj, sword] = [unique('Harlequin Crest'), unique('The Stone of Jordan'), spirit()];
  save.inventoryByClass[CLS] = [shako];
  save.stashTabs = { shared1: [soj], [CLS]: [sword] };
  return { save, shako, soj, sword };
}

describe('Collect takes from the inventory alone (HOR-8407)', () => {
  test('the carried copy goes in, the ones set apart on her tabs stay where they lie, offline and on the server alike', async () => {
    const page = camp();
    const server = online(page.save, { kind: 'collectAll', cls: CLS });
    const r = offline(page.save, { kind: 'collectAll', cls: CLS });
    expect(r.ok && r.done.count).toBe(1);
    expect(ids(page.save.uniques)).toEqual([page.shako.id]);
    expect(page.save.inventoryByClass[CLS]).toEqual([]);
    expect(ids(page.save.stashTabs.shared1)).toEqual([page.soj.id]);
    expect(ids(page.save.stashTabs[CLS])).toEqual([page.sword.id]);
    expect(server.ok).toBe(true);
    if (server.ok) expect(await saveHash(server.save)).toBe(await saveHash(page.save));
  });

  test('with only copies on her tabs, nothing to put in, and nothing moves', () => {
    const { save, soj, sword } = camp();
    save.inventoryByClass[CLS] = [];
    expect(toCollect(save, save.inventoryByClass[CLS]!)).toEqual([]);
    const before = JSON.stringify(save);
    for (const r of [online(save, { kind: 'collectAll', cls: CLS }), offline(save, { kind: 'collectAll', cls: CLS })]) {
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.error).toBe('nothing');
    }
    expect(JSON.stringify(save)).toBe(before);
    expect(save.stashTabs.shared1).toEqual([soj]);
    expect(save.stashTabs[CLS]).toEqual([sword]);
  });

  test("a run's press of Collect is logged for its replay, which takes the same step", () => {
    expect(SCREEN_CALLS.gear).toContain('collectAll');
  });

  test('its box says where it takes from, in Korean and both Chinese', () => {
    expect(COLLECT_BUTTON).toBe('Put every missing one from your inventory in your collection');
    expect(untranslated(new Translator([ko as Record<string, string>]), COLLECT_BUTTON)).toBeNull();
    for (const table of [zh, zhTW]) expect(untranslatedChinese(new Translator([table as Record<string, string>]), COLLECT_BUTTON)).toBeNull();
  });
});
