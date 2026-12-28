// Tools of the Trade's item and how its run ended (HOR-8624): once the picks were done or the craft left, its record read
// claimable however the run ended, so offline a death to The Smith (or SAVE AND EXIT) kept the item though the death
// screen said it was lost, and online Charsi's Collect said "waits until the run is proven" for a run that died, for
// ever. A craft opens not won (CraftRecord.won false), and only The Smith's fall marks it won (craftSave.ts craftWonBy):
// offline the page's at the fall, online the server's end of the won run (serverRules.ts endRun).
//
// HOR-8618: and a new craft never wipes a won item not yet collected. craftOpen replaced the record whatever it held, and
// online the item is made only once the replay proves the run, so every online "Again" (and Tools of the Trade picked at
// Charsi's in Collect's place) lost the item and its essences; offline too when the claim at the fall had no room.
import { existsSync, readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { CRAFT_PICKS, CRAFT_UNLOCK, resetCraftLines } from '../src/game/craft.ts';
import { claimable, craftCalls, craftRecord, craftStashTab, craftWonBy } from '../src/game/craftSave.ts';
import { INVENTORY, STASH } from '../src/game/itemGrid.ts';
import type { Item } from '../src/game/items.ts';
import { useItemStats, type ItemStatData } from '../src/game/itemStats.ts';
import { gridItems, loadSave, putBackLine, type Save } from '../src/game/meta.ts';
import { serverRules } from '../src/game/online/serverRules.ts';
import { commit, type ActionBody, type ActionResult } from '../src/game/saveActions.ts';

const TABLES = 'public/d2/itemstats.json';
const tables = existsSync(TABLES) ? (JSON.parse(new TextDecoder().decode(readFileSync(TABLES))) as ItemStatData) : null;
const CLS = 'sorceress';

let seed = 1000;
const act = (save: Save, body: ActionBody, stamp?: number): ActionResult => commit(save, { ...body, seed: seed++, ...(stamp !== undefined && { stamp }) });

/** A save whose Sorceress has cleared Terror 100, the class's craft opened (at `stamp`) and its picks all taken. */
function crafted(stamp?: number): Save {
  const save = loadSave(CLS) as Save;
  save.terror = { [CLS]: { open: CRAFT_UNLOCK + 1, best: CRAFT_UNLOCK, cleared: CRAFT_UNLOCK, offers: [], waves: true } } as Save['terror'];
  expect(act(save, { kind: 'craftOpen', cls: CLS }, stamp).ok).toBe(true);
  for (let i = 0; i < CRAFT_PICKS; i++) expect(act(save, { kind: 'craftStep', cls: CLS, step: { kind: 'pick', card: 0 } }).ok).toBe(true);
  return save;
}

describe('a craft is lost unless The Smith falls (HOR-8624)', () => {
  beforeAll(() => {
    useItemStats(tables);
    resetCraftLines();
  });
  afterAll(() => {
    useItemStats(null);
    resetCraftLines();
  });

  test.skipIf(!tables)('it opens not won: its picks done, no item, no Collect, till The Smith falls', () => {
    const save = crafted();
    expect(craftRecord(save, CLS)!.won).toBe(false);
    expect(claimable(CLS, craftRecord(save, CLS))).toBe(false);
    // A death to The Smith, SAVE AND EXIT, a closed tab: nothing marks it, and the claim is refused.
    expect(act(save, { kind: 'craftClaim', cls: CLS })).toMatchObject({ ok: false, error: 'craft:none' });
    // The Smith's fall (Game.ts craftWon, offline): won, and the item Charsi makes.
    expect(craftCalls(save, CLS)).toBe(false);
    expect(craftWonBy(save, CLS)).toBe(true);
    expect(claimable(CLS, craftRecord(save, CLS))).toBe(true);
    // Charsi calls while the item waits at her (HOR-8740), and no more once it's collected.
    expect(craftCalls(save, CLS)).toBe(true);
    const claimed = act(save, { kind: 'craftClaim', cls: CLS });
    expect(claimed.ok && claimed.done.item?.rarity).toBe('crafted');
    expect(claimable(CLS, craftRecord(save, CLS))).toBe(false);
    expect(craftCalls(save, CLS)).toBe(false);
  });

  test.skipIf(!tables)("online the server's end of the won craft run marks the record it opened, and no other end does", () => {
    const opened = 1_800_000_000_000;
    const save = crafted(opened);
    const end = (s: Save, run?: { kind: string; won: boolean; started: number }) => serverRules.endRun(s as never, CLS, 'hell', 5, 77, opened + 600_000, run) as unknown as Save;
    // Died, quit, left, silence: lost.
    expect(craftRecord(end(save, { kind: 'craft', won: false, started: opened - 1000 }), CLS)!.won).toBe(false);
    // Another kind's win (a tier's) marks nothing.
    expect(craftRecord(end(save, { kind: 'terror', won: true, started: opened - 1000 }), CLS)!.won).toBe(false);
    // A craft run that began after this record opened isn't its run: a refused open's ticket never played it.
    expect(craftRecord(end(save, { kind: 'craft', won: true, started: opened + 1 }), CLS)!.won).toBe(false);
    // Its own run won: claimable, the claim waiting on the replay's proof alone (saveActions.ts craftClaim).
    const won = end(save, { kind: 'craft', won: true, started: opened - 1000 });
    expect(craftRecord(won, CLS)!.won).toBe(true);
    expect(claimable(CLS, craftRecord(won, CLS))).toBe(true);
    // The save it was given is never changed.
    expect(craftRecord(save, CLS)!.won).toBe(false);
  });

  test('a record from before the mark reads as before', () => {
    const save = loadSave(CLS) as Save;
    save.crafts = { [CLS]: { seed: 1, magicFind: 0, steps: [] } };
    expect(craftWonBy(save, CLS)).toBe(false);
    expect(craftRecord(save, CLS)!.won).toBeUndefined();
  });

  test('offline, a claim with no room says so, not the online wait for a proof', () => {
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    const won = game.slice(game.indexOf('private craftWon()'), game.indexOf('private leaveCraft('));
    expect(won).toMatch(/craftWonBy\(this\.save, this\.kit\.id\)/);
    expect(won).toMatch(/else if \(claimed\) this\.hud\.banner\(tr\(CRAFT_NO_ROOM\)/);
  });
});

describe('a new craft never wipes a crafted item still waiting (HOR-8618)', () => {
  beforeAll(() => {
    useItemStats(tables);
    resetCraftLines();
  });
  afterAll(() => {
    useItemStats(null);
    resetCraftLines();
  });

  test.skipIf(!tables)('refused while the won item waits; open once it is claimed, or where the run was lost', () => {
    const save = crafted();
    // Lost (its run never won): nothing waits, and a new craft replaces it.
    const lost = structuredClone(save);
    expect(act(lost, { kind: 'craftOpen', cls: CLS }).ok).toBe(true);
    expect(craftRecord(lost, CLS)!.steps).toEqual([]);
    // Won and unclaimed: refused, the record as it was.
    craftWonBy(save, CLS);
    const before = JSON.stringify(save.crafts);
    expect(act(save, { kind: 'craftOpen', cls: CLS })).toMatchObject({ ok: false, error: 'craft:waiting' });
    expect(JSON.stringify(save.crafts)).toBe(before);
    // Claimed: the next craft opens.
    expect(act(save, { kind: 'craftClaim', cls: CLS }).ok).toBe(true);
    expect(act(save, { kind: 'craftOpen', cls: CLS }).ok).toBe(true);
    expect(craftRecord(save, CLS)).toMatchObject({ steps: [], won: false });
  });

  test.skipIf(!tables)("a record its run's refusal marked waits no more: a new craft opens, and offline's claim still tries it", () => {
    const save = crafted();
    craftWonBy(save, CLS);
    // Offline nothing says a run was refused (no account object): the mark is the page's after the server's word.
    expect(act(save, { kind: 'craftRefused', cls: CLS }).ok).toBe(true);
    expect(craftRecord(save, CLS)!.refused).toBe(true);
    expect(claimable(CLS, craftRecord(save, CLS))).toBe(false);
    // The page's probe of a claim passes it (the server asks the proof), so a refusal re-asked and proven gives it still.
    const again = structuredClone(save);
    expect(act(again, { kind: 'craftClaim', cls: CLS }).ok).toBe(true);
    // Marked twice: no.
    expect(act(save, { kind: 'craftRefused', cls: CLS })).toMatchObject({ ok: false, error: 'craft:none' });
    expect(act(save, { kind: 'craftOpen', cls: CLS }).ok).toBe(true);
  });

  test("Collect answered refused says so and marks it; Charsi's line stays, noted, Tools of the Trade beside it", () => {
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    const collect = game.slice(game.indexOf('private craftCollect()'), game.indexOf('private craftLost('));
    expect(collect).toMatch(/result\.error === 'craft:refused'/);
    expect(collect).toMatch(/tr\(CRAFT_REFUSED\)/);
    expect(collect).toMatch(/this\.act\(\{ kind: 'craftRefused', cls: this\.kit\.id \}\)/);
    expect(game).toMatch(/note: craftRefusedItem\(cls, craftRecord\(this\.save, cls\)\) \? \{ text: CRAFT_REFUSED_NOTE/);
  });

  test("the game never leads to a refused open: Collect in the new craft's place, \"Again\" only once the item is the hero's", () => {
    const game = new TextDecoder().decode(readFileSync('src/game/Game.ts'));
    const between = (from: string, to: string) => game.slice(game.indexOf(from), game.indexOf(to, game.indexOf(from)));
    // Charsi's menu: Tools of the Trade only while nothing waits.
    expect(between("{ label: 'Trade',", 'private ')).toMatch(/craftUnlocked\(this\.save, cls\) && !claimable\(cls, craftRecord\(this\.save, cls\)\)/);
    // The red "Again" where The Smith fell: only once the last item is claimed (offline at the fall; online never then).
    expect(between('private exitReds()', 'const won = this.won;')).toMatch(/if \(world\.craft\) return hardcoreRunRefusal\(\) \|\| !craftRecord\(this\.save, this\.kit\.id\)\?\.claimed \?/);
    // Offline, a craft's start claims a waiting item first, and a refusal says why.
    const start = between('private startCraft(', 'private updateCraft(');
    expect(start.indexOf('this.craftCollect()')).toBeLessThan(start.indexOf("kind: 'craftOpen'"));
    expect(start).toMatch(/'craft:waiting' \? tr\(CRAFT_WAITING\)/);
  });
});

describe("a crafted item's colour (HOR-8682)", () => {
  test("its name and base are D2's crafted orange in the hover box and on the page, as every rarity has its colour", async () => {
    const { TOOLTIP_COLORS } = await import('../src/game/d2hud.ts');
    const { RARITY_COLORS } = await import('../src/game/ui.ts');
    for (const [rarity, color] of Object.entries(RARITY_COLORS)) expect(TOOLTIP_COLORS[rarity], rarity).toBe(color);
    expect(TOOLTIP_COLORS.crafted).toBe('orange');
    const css = readFileSync('src/style.css', 'utf8');
    expect(css).toMatch(/\.crafted,\n\.tempered \{\n\s*color: var\(--crafted\);/);
  });
});

describe("Charsi's Collect line says what waits (HOR-8682)", () => {
  test("its note is the item's name and base in crafted orange, as Trade's and Forge's lines say what they hold", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toMatch(/label: CRAFT_COLLECT,[\s\S]{0,400}note: craftRefusedItem\(cls, craftRecord\(this\.save, cls\)\) \? \{ text: CRAFT_REFUSED_NOTE, color: 'red' as const \} : this\.craftWaitingNote\(\)/);
    expect(game).toMatch(/text: `\$\{craftedName\(base, state\.seed\)\} · \$\{trItem\(base\)\}`, color: 'orange'/);
  });
});

describe("Charsi's Collect never leaves the hero frozen (HOR-8759)", () => {
  // A player on the beta, 28 Nov: Collect hid her menu and left the game in 'town' with no window open, so no click
  // or key moved the hero till the game was closed; online nothing was said either, the claim waiting for the server's
  // seed with no handler to come back to. The sync's side is online/test/craft.test.ts's.
  test('its line goes back to the camp, and its press comes back once the seed is in, a refusal said by the reset', () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    expect(game).toMatch(/label: CRAFT_COLLECT,[\s\S]{0,900}this\.hud\.hideNpcMenu\(\);[\s\S]{0,300}if \(this\.camp\) this\.state = 'camp';\s*this\.craftCollect\(\);/);
    expect(game).toContain("const result = this.act({ kind: 'craftClaim', cls: this.kit.id }, () => void this.craftCollect());");
    expect(game).toContain('if (this.craftCollecting) this.craftCollectRefused(why);');
  });
});

describe('a crafted item that went to the stash says where (HOR-9199)', () => {
  // A Korean player, 6 Dec: a crafted item was lost with a full inventory. With no
  // room in her inventory it goes to the stash's first tab with room (saveActions.ts craftClaim), and the banner said
  // only "<item> is yours", so she looked in her inventory and didn't find it.
  beforeAll(() => {
    useItemStats(tables);
    resetCraftLines();
  });
  afterAll(() => {
    useItemStats(null);
    resetCraftLines();
  });
  let n = 0;
  const fill = (items: Item[], { columns, rows }: { columns: number; rows: number }) => {
    for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) items.push({ id: `filler${n++}`, base: 'filler', name: 'filler', rarity: 'normal', mods: [], at: { x, y } } as unknown as Item);
  };
  const claim = (save: Save) => {
    craftWonBy(save, CLS);
    const result = act(save, { kind: 'craftClaim', cls: CLS });
    expect(result.ok).toBe(true);
    return result.ok ? result.done.item!.id : '';
  };

  test.skipIf(!tables)('into the inventory: no tab; a full inventory: the personal tab; that full too: the first shared tab', () => {
    const roomy = crafted();
    expect(craftStashTab(roomy, CLS, claim(roomy))).toBeNull();
    const full = crafted();
    fill(gridItems(full, CLS, 'inventory'), INVENTORY);
    expect(craftStashTab(full, CLS, claim(full))).toBe('personal');
    const fuller = crafted();
    fill(gridItems(fuller, CLS, 'inventory'), INVENTORY);
    fill(gridItems(fuller, CLS, 'personal'), STASH);
    expect(craftStashTab(fuller, CLS, claim(fuller))).toBe('shared1');
    // Said as an item put back says where it went (meta.ts putBackLine), words the game already has in every language.
    expect(putBackLine('Storm Eye', 'personal')).toBe('Storm Eye went to your personal stash tab');
    expect(putBackLine('Storm Eye', 'shared1')).toBe('Storm Eye went to the stash, shared tab 1');
  });

  test("both banners say it: at The Smith's fall offline, and Charsi's Collect", () => {
    const game = readFileSync('src/game/Game.ts', 'utf8');
    const won = game.slice(game.indexOf('private craftWon()'), game.indexOf('private leaveCraft('));
    const collect = game.slice(game.indexOf('private craftCollect()'), game.indexOf('private craftLost('));
    for (const at of [won, collect]) expect(at).toMatch(/this\.craftClaimedLine\(/);
    expect(game).toMatch(/const tab = craftStashTab\(this\.save, this\.kit\.id, item\.id\);\s*return tab \? putBackLine\(name, tab\) : `\$\{name\} \$\{tr\('is yours'\)\}`;/);
  });
});
