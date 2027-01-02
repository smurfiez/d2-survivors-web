// The game's rules for the online server's account object (HOR-7088, online/src/rules.ts): the same save actions
// offline play runs (saveActions.ts), the strict read of an action (actionCheck.ts), a fresh save (meta.ts freshSave)
// and the wings and glow carried over (the design, section 10). The Worker's entry (online/worker.ts) puts these in
// after its shim; nothing here touches the DOM or the device's storage.
import { layRows, warlockInstalled } from '../classes/warlockInstalled.ts';
import { CRAFT_UNLOCK } from '../craft.ts';
import { craftUnlocked, craftWonBy, type CraftRecord } from '../craftSave.ts';
import type { ClassName } from '../classes/kit.ts';
import type { Difficulty } from '../difficulty.ts';
import { useItemStats, type ItemStatData } from '../itemStats.ts';
import { canEquip, fitsSlot, handsFit, isEssence, makingIds, STACK_MOST, stackCount, type EquipSlot, type Item } from '../items.ts';
import { isCodex } from '../questItems.ts';
import { stableJson } from '../../../online/src/saveHash.ts';
import { itemsOf, ruleFault, type RunTaken } from './runPatch.ts';
import { bankSavedRun, buryHero, heroMagicFind, charmRefusal, freshSave, hasProgress, heroGear, heroOf, restock, retiredOf, saveSummary, unlockedDifficulties, upgradeSave, type Hero, type Save } from '../meta.ts';
import { deepTier } from '../climb.ts';
import { withAsides } from '../saveTrouble.ts';
import { CHARMS, INVENTORY, laysOut, STASH } from '../itemGrid.ts';
import { isSoj } from '../clone.ts';
import { activeMerc } from '../hire.ts';
import { mercOwner } from '../mercGear.ts';
import { QUEST_IDS, questDef } from '../quests.ts';
import { rollOffers, settleTiers, startRoll, terrorOf, type TerrorOffer } from '../terror.ts';
import { legacyRow, takeOffer } from '../cowLevel.ts';
import { apply, onlineId, type ActionBody, type ActionEnv } from '../saveActions.ts';
import { withOwnHirelings, type HirelingsManifest } from '../hirelingArt.ts';
import { redraftsAfter, type OpenRedrafts } from '../redraftSteps.ts';
import { hirelingDoll } from '../mercDollOn.ts';
import { HERO } from '../paperDoll.ts';
import { drawingFrom, SimRandom } from '../simRandom.ts';
import type { GameAction, GameSave, Grant, Rules } from '../../../online/src/rules.ts';
import { oddValues, readAction } from './actionCheck.ts';
import { readBoardRecord } from './boardRecord.ts';
import { savedSiegeFault, siegeFault, siegeMostTier, siegeRunOf } from './siegeCheck.ts';
import { siegeBestWritten, siegeDeathBest } from './siegeBoard.ts';
import { infernalOpen } from '../siege/siege.ts';
import { SIEGE_PACE } from '../siege/pace.ts';
import { PIT } from '../pit.ts';
import { addedItemFault, essencesMost, itemChangeFault, onlineItemFault, pitItemsMost, pitLoot } from './itemCheck.ts';
import { giveEssencesBack, takeEssences } from './refusedItems.ts';
import { giveCraftedItemBack, takeCraftedItem } from './craftTakeBack.ts';
import { MAX_LEVEL } from '../config.ts';
import { xpForLevel } from '../experience.ts';
import { heroProblem } from '../saveCheck.ts';

// The Warlock only in the graph that has D2R's (online/d2rRules.ts, HOR-4429): the classic game's rules start, roll
// and check the seven, as live's always have, so a classic account's start can't name the Warlock (Codex review 4).
const CLASS_LIST: readonly ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress', ...(warlockInstalled ? (['warlock'] as const) : [])];

/** The save version freshSave writes. */
const VERSION = (freshSave(false, 0) as { version: number }).version;

/**
 * The wings and glow into `save` (the design, section 10): Tyrael's wings as his grant leaves a save once all ten
 * Worldstone Shards are found (quests.ts LightRecord: ten shards, the wings granted, none worn yet), and the glow on
 * each class's hero as a restart from level 99 leaves it (meta.ts Hero.glow). Neither changes a number in the game.
 */
export function grantLooks(save: Save, grant: Grant) {
  if (grant.wings) save.light = { ...save.light, shards: 10, wings: true };
  for (const cls of grant.glow) {
    if (!CLASS_LIST.includes(cls as ClassName)) continue;
    const hero = save.heroes?.[cls as ClassName] ?? {};
    save.heroes = { ...save.heroes, [cls]: { ...hero, glow: true } };
  }
}

/**
 * Why what a run's batch wrote of its own hero's records is none play writes there, or null (HOR-7484, HOR-7598; the
 * places a run writes at all, and the plain rules of each, are runPatch.ts forbidden's and ruleFault's):
 * - **Skill Modifier points** (skillModSave.ts) rise one for each Horadric Codex read (Game.ts readCodex, which takes
 *   one off a stack or lifts the last book from her bag or the stash), so by no more than the Codex count the save
 *   no longer holds, or, over the whole run, those it started with and the one it found (`run`, runReadCodexes:
 *   HOR-7684); and no more options are on than she has points. A batch wrote all ten at once, ranked, and no replay
 *   compares them.
 * - **Her hirelings** (hire.ts): hiring and taking one back are Kashya's, the camp's save actions, so a run hires none,
 *   names none anew and changes none fighting for her. He falls in a run, and a window mid-run resurrects him (paid
 *   from the bank, a batch's gold), so his death comes and goes.
 * - **Cain's quests** (quests.ts QuestMark) only move on: owed, given, then used, and a used one never changes. Two
 *   ways back, the game's own: a Hardcore burial gives Cain back what she carried unread (cainRewards.ts giftsBack), and
 *   a Token of Absolution read gives back her Books' and Tomes' choices (returnChoices), to hand over again. A Token or
 *   a Malus flipped back from used had Cain hand over a new one.
 * - **The Clone** a Stone of Jordan sold calls (clone.ts sojSold) is called by a Stone.
 * - **Where her items lie** (`layoutFault`).
 */
export function runWriteFault(before: Save, after: Save, cls: ClassName, run?: RunCodexes): string | null {
  const plain = ruleFault(before, after, cls, runTaken(run?.start ?? null, cls, run?.take ?? null, run?.continued));
  if (plain) return plain;
  const raised = modPoints(after, cls) - modPoints(before, cls);
  if (raised > 0) {
    // Total Codex count, not per-id: splitting a stack into a new id is no read (2027-01-02).
    const read = Math.max(0, codexCountOf(before) - codexCountOf(after));
    if (raised > read && !runReadCodexes(after, cls, run)) return `skillMods.${cls}.points (${raised} more, ${read} Codex read)`;
  }
  const mods = after.skillMods?.[cls];
  if (mods && Object.keys(mods.on ?? {}).length > (mods.points ?? 0)) return `skillMods.${cls}.on (more options than points)`;
  const was = before.mercs?.[cls];
  const now = after.mercs?.[cls];
  if (stableJson({ k: was?.active }) !== stableJson({ k: now?.active })) return `mercs.${cls}.active`;
  const types = (m: typeof was) => Object.keys(m?.hired ?? {}).sort().join();
  if (types(was) !== types(now)) return `mercs.${cls}.hired`;
  for (const [type, record] of Object.entries(now?.hired ?? {})) {
    if (record?.name !== was?.hired?.[type as keyof NonNullable<typeof was>['hired']]?.name) return `mercs.${cls}.hired.${type}.name`;
  }
  const quests = questFault(before, after, cls);
  if (quests) return quests;
  // The Clone's Stone, a Stone of Jordan on Charsi's page, or one counted sold and pushed off it in the batch by the sales
  // after it (HOR-7710; runPatch.ts ruleFault holds it to a sale this batch, and its replay to the Stone).
  const soj = after.clones?.[cls]?.soj;
  const onPage = soj ? after.sold?.find((s) => s.item.id === soj) : undefined;
  const pushedOff = !!soj && !onPage && !!after.sojSold?.includes(soj) && !before.sojSold?.includes(soj);
  if (soj && soj !== before.clones?.[cls]?.soj && !(onPage ? isSoj(onPage.item) : pushedOff)) return `clones.${cls}`;
  return layoutFault(before, after, cls);
}

/**
 * What a run has of Horadric Codexes beside its batch (runWriteFault, HOR-7684): the save it started from, and the Codexes
 * it found (its batches' `codex` events, the run client's as one drops, codexDrop.ts rollCodex).
 */
export interface RunCodexes {
  start: Save | null;
  found: number;
  /** Its Terror offer (HOR-8460), as Rules.uberRun takes it: the set it spends is the run's own (runTaken). */
  take?: { offer: number; seed: number; legacy?: boolean } | null;
  /** A CONTINUE of a saved tier run (HOR-8936): its offer is the one under way in its start save, its take the saved run's. */
  continued?: boolean;
}

/**
 * The key or organ set a Terror run's own start spends (HOR-8460, runPatch.ts RunTaken): its offer taken on its start
 * save as the game's start takes it (Game.ts startTerror; the same as uberRun), or none. A CONTINUE of a saved
 * Pandemonium level (`continued`) spends nothing, its set spent by the saved run's start, but plays that level: the
 * offer under way in its start save (terror.ts `playing`, as uberRun reads a CONTINUE), whose uber's fall marks it done
 * (HOR-8936: with none, release 20261204.1 refused a continued level's fall, 4 Dec).
 */
export function runTaken(start: Save | null, cls: ClassName, take: RunCodexes['take'], continued?: boolean): RunTaken | null {
  if (!start || !CLASS_LIST.includes(cls)) return null;
  if (continued) {
    const record = terrorOf(start, cls);
    const uber = record?.playing !== undefined ? record.offers[record.playing]?.uber : undefined;
    return uber ? { uber } : null;
  }
  if (!take) return null;
  const s = structuredClone(start);
  bankSavedRun(s, cls);
  const offer = takeOffer(s, cls, take.legacy ? legacyRow(s, cls, take.offer) : take.offer, startRoll(take.seed));
  return offer?.uber ? { keys: offer.keys, uber: offer.uber } : offer?.finale ? { organs: offer.organs } : null;
}

/** `cls`'s Skill Modifier points in `save` (skillModSave.ts). */
const modPoints = (save: Save | null, cls: ClassName) => save?.skillMods?.[cls]?.points ?? 0;

/** How many Horadric Codexes `save` holds in all, wherever they lie and in whatever stacks (items.ts stackCount). */
const codexCountOf = (save: Save | null) => {
  let n = 0;
  if (!save) return n;
  for (const [, { item }] of itemsOf(save)) {
    if (isCodex(item as unknown as Pick<Item, 'type' | 'base'>)) n += stackCount(item as unknown as Pick<Item, 'count'>);
  }
  return n;
};

/**
 * Whether the Skill Modifier points `cls` has gained since her run began are each a Codex read in it (HOR-7684): the
 * start save's total Codex count plus the one the run found, less what `after` still holds. Counted in total, not by
 * id, so splitting a stack into a new id is no read (2027-01-02). A Codex dropped, picked up and read between two batches
 * lies in no save the server holds, and a batch's own count (runWriteFault) saw a point with no Codex read: the run was
 * ended for it. A run finds one Codex at most (codexDrop.ts: never two in a run), so its events count no more than one;
 * a claimed find the run never had is the replay's to refuse (replayJob.ts judge).
 */
function runReadCodexes(after: Save, cls: ClassName, run: RunCodexes | undefined): boolean {
  if (!run?.start || run.found < 1) return false;
  const read = Math.max(0, codexCountOf(run.start) + Math.min(1, run.found) - codexCountOf(after));
  return modPoints(after, cls) - modPoints(run.start, cls) <= read;
}

/** Why `cls`'s quest marks moved other than play moves them (runWriteFault), or null. */
function questFault(before: Save, after: Save, cls: ClassName): string | null {
  const was = before.cain?.quests?.[cls] ?? {};
  const now = after.cain?.quests?.[cls] ?? {};
  const rank = (mark: string | undefined) => (mark === undefined ? 0 : mark === 'o' ? 1 : mark === 'g' ? 2 : 3);
  const buried = !!before.heroes?.[cls] && !after.heroes?.[cls];
  const tokenRead = QUEST_IDS.some((id) => questDef(id).reward === 'token' && now[id] === 'u' && was[id] !== 'u');
  for (const id of QUEST_IDS) {
    const [a, b] = [was[id], now[id]];
    if (a === b) continue;
    const reward = questDef(id).reward;
    if (buried && a === 'g' && b === 'o' && reward !== 'ring') continue;
    if (tokenRead && (reward === 'book' || reward === 'tome') && b !== undefined) continue;
    if (rank(b) > rank(a)) continue;
    return `cain.quests.${cls}.${id}`;
  }
  return null;
}

/**
 * Why where `cls`'s items lie in `after` is nowhere the game puts them, or null (HOR-7598): what a save from outside the
 * game must hold to be read (meta.ts readImported), now for a run's batch too. Her worn gear and her weapon set put away
 * each in a slot of its kind she can wear (items.ts fitsSlot, canEquip), the two hands together (handsFit); her bag,
 * charms and the stash's tabs each on its own cells inside its grid (itemGrid.ts laysOut), the charms charms and one
 * Torch or Anni (meta.ts charmRefusal); her hireling's on his doll (mercDollOn.ts
 * hirelingDoll); and the essences' count essences alone (countFault, HOR-8315). Only what the batch changed, and only a fault it brings: a record that changes nothing, or was already so,
 * is let be.
 */
function layoutFault(before: Save, after: Save, cls: ClassName): string | null {
  // The record read on a copy of it alone: laying a grid out gives its loose items cells, and a hireling's doll its gear.
  const read = (save: Save, top: keyof Save, fault: (s: Save) => string | null) => fault({ ...save, [top]: structuredClone(save[top]) });
  const check = (name: string, pick: (s: Save) => unknown, fault: (s: Save) => string | null): string | null => {
    if (stableJson({ k: pick(before) }) === stableJson({ k: pick(after) })) return null;
    const top = name.split('.')[0] as keyof Save;
    const now = read(after, top, fault);
    return now && !read(before, top, fault) ? `${name} (${now})` : null;
  };
  const slots = (worn: Partial<Record<EquipSlot, Item>> | undefined, set: boolean): string | null => {
    for (const [slot, item] of Object.entries(worn ?? {}) as [EquipSlot, Item | undefined][]) {
      if (!item || (set && slot !== 'weapon' && slot !== 'shield')) continue;
      if (!fitsSlot(item, slot, cls) || !canEquip(item, cls)) return `${item.id} in ${slot}`;
    }
    return worn && !handsFit(worn, cls) ? 'both hands' : null;
  };
  const grid = (items: Item[] | undefined, size: typeof INVENTORY) => (items && !laysOut(items, size) ? 'cells' : null);
  return (
    check(`equippedByClass.${cls}`, (s) => s.equippedByClass?.[cls], (s) => slots(s.equippedByClass?.[cls], false)) ??
    check(`weaponSets.${cls}`, (s) => s.weaponSets?.[cls], (s) => {
      const sets = s.weaponSets?.[cls];
      return sets ? slots({ ...(sets.weapon && { weapon: sets.weapon }), ...(sets.shield && { shield: sets.shield }) }, true) : null;
    }) ??
    check(`inventoryByClass.${cls}`, (s) => s.inventoryByClass?.[cls], (s) => grid(s.inventoryByClass?.[cls], INVENTORY)) ??
    check(`charmsByClass.${cls}`, (s) => s.charmsByClass?.[cls], (s) => {
      const charms = s.charmsByClass?.[cls] ?? [];
      const refused = charms.find((item) => charmRefusal(s, cls, item));
      return refused ? `${refused.id}: ${charmRefusal(s, cls, refused)}` : grid(charms, CHARMS);
    }) ??
    (['shared1', 'shared2', 'shared3', cls] as const).reduce<string | null>(
      (fault, tab) => fault ?? check(`stashTabs.${tab}`, (s) => s.stashTabs?.[tab as keyof Save['stashTabs']], (s) => grid(s.stashTabs?.[tab as keyof Save['stashTabs']], STASH)),
      null,
    ) ??
    check('stashTabs.gems', (s) => s.stashTabs?.gems, (s) => {
      const items = s.stashTabs?.gems;
      return items && (items.some((it) => it.type !== 'jewel') || !laysOut(items, STASH)) ? 'cells' : null;
    }) ??
    check(`mercs.${cls}`, (s) => s.mercs?.[cls], (s) => {
      const merc = activeMerc(s, cls);
      const doll = merc && hirelingDoll(s, cls, mercOwner(merc.type), hirelings);
      if (!doll) return null;
      for (const [slot, item] of Object.entries(doll.worn) as [EquipSlot, Item | undefined][]) {
        if (item && (!doll.doll.fits(item, slot) || !doll.doll.canWear(item))) return `${item.id} in his ${slot}`;
      }
      return null;
    }) ??
    // The essences' count (HOR-8315, essences.ts): essences alone, each a stack of 99 at most, never gear kept there off
    // every grid for room no play gives.
    check('essences', (s) => s.essences, (s) => countFault(s.essences))
  );
}

/** Why the essences' count `list` (HOR-8315) holds what the game never puts there, or null: anything but an essence, or a stack past STACK_MOST. */
export function countFault(list: unknown): string | null {
  if (list === undefined) return null;
  if (!Array.isArray(list)) return 'not a list';
  for (const item of list as Item[]) {
    if (!item || typeof item !== 'object' || !isEssence(item)) return `${String((item as Item | null)?.id)} is no essence`;
    const count = item.count ?? 1;
    if (!Number.isInteger(count) || count < 1 || count > STACK_MOST) return `${item.id}: a stack of ${String(item.count)}`;
  }
  return null;
}

/** `cls`'s hero and each of her retired copies (meta.ts Hero, RetiredHero), as a save holds them. */
function copiesOf(save: Save, cls: ClassName): Hero[] {
  const hero = heroOf(save, cls);
  const retired = Array.isArray(save.retired?.[cls]) ? retiredOf(save, cls) : [];
  return [...(hero && typeof hero === 'object' ? [hero] : []), ...retired.filter((r) => !!r && typeof r === 'object')];
}

/** The hirelings' table (hirelings.json's `types`, tables.ts), once it's in: null before, or where none was put. */
let hirelings: Pick<HirelingsManifest, 'types'> | null = null;

/**
 * The dolls a save action's step reads (saveActions.ts ActionEnv): the hero's from the save, a hireling's from the save
 * and his table (HOR-7594: mercDollOn.ts hirelingDoll, the game's own rule, at the level the save says), as the game's
 * online copy builds them, so the two saves hash the same.
 */
const actionEnv: ActionEnv = {
  gear: (save) => (cls, owner) => (owner === HERO ? heroGear(save)(cls, owner) : hirelingDoll(save, cls, owner, hirelings)),
};

export const serverRules: Rules = {
  version: VERSION,
  classes: CLASS_LIST,
  // Offline's own migration (HOR-7765) on a copy, its asides the account's. The class played last only places a
  // version 1 save's shared gear, which no online save holds: the first class with a hero, as good as any.
  upgrade(save, asides) {
    const raw = JSON.parse(JSON.stringify(save)) as Record<string, unknown>;
    const heroes = (raw.heroes ?? {}) as Record<string, unknown>;
    const lastClass = CLASS_LIST.find((cls) => heroes[cls] !== undefined) ?? CLASS_LIST[0];
    const { save: upgraded, recovered } = withAsides(asides, () => upgradeSave(raw, { lastClass, hc: raw.mode === 'hc' }));
    for (const name of recovered) asides.delete(name);
    return upgraded as unknown as GameSave;
  },
  freshSave: (hardcore, born) => freshSave(hardcore, born) as unknown as GameSave,
  readAction: (raw) => readAction(raw) as GameAction | null,
  oddValues,
  apply(save, action, seed, stamp, redrafts, craftProven, craftRefused, oldBuild) {
    const body = action as unknown as ActionBody;
    const open = (redrafts ?? {}) as OpenRedrafts;
    // Tools of the Trade's claim (HOR-8111): only after a run proven by its replay played the craft to its end. Without
    // the account object's answer, never.
    const proven = (cls: ClassName, record: CraftRecord) => !!craftProven?.(cls, record.at ?? 0);
    // And whether its replay refused that run (HOR-8618's follow-up): then the item waits no more, and a new craft opens.
    const refused = (cls: ClassName, record: CraftRecord) => !!craftRefused?.(cls, record.at ?? 0);
    const result = apply(save as unknown as Save, { ...body, seed, stamp }, { ...actionEnv, redrafts: open, craftProven: proven, craftRefused: refused, ...(oldBuild && { oldBuild: true }) });
    if (!result.ok) return { ok: false, error: result.error };
    // A re-draft's step (HOR-7599): the re-drafts open after it, its hero's as it left it.
    const after = result.done.redraft !== undefined && 'cls' in body ? redraftsAfter(open, body.cls, result.done.redraft) : undefined;
    // The camp's "+" (HOR-9343): how many points it placed, which its open run's note keeps (account.ts).
    return { ok: true, save: result.save as unknown as GameSave, ...(after && { redrafts: after }), ...(body.kind === 'spendPoints' && { placed: result.done.count ?? 0 }) };
  },
  grant: (save, grant) => grantLooks(save as unknown as Save, grant),
  useTables(itemStats, table, warlock) {
    // D2R's Warlock's rows (HOR-4429): laid over the item tables where this copy of the rules has him (online/d2rRules.ts),
    // as his game lays them (warlockInstalled.ts); the classic game's copy reads the tables as they are.
    const his = warlockInstalled && (warlock as { installed?: unknown; rows?: { itemstats?: unknown } } | null | undefined)?.installed === true ? (warlock as { rows: { itemstats?: unknown } }).rows.itemstats : null;
    useItemStats(((his && itemStats ? layRows(itemStats, his) : itemStats) as ItemStatData | null) ?? null);
    const types = (table as { types?: unknown } | null | undefined)?.types;
    hirelings = types && typeof types === 'object' ? withOwnHirelings({ types: types as HirelingsManifest['types'] }) : null;
  },
  endRun(save, cls, difficulty, minutes, seed, stamp, run) {
    const out = structuredClone(save) as unknown as Save;
    // Tools of the Trade's run won (HOR-8624): The Smith's fall marks the craft it opened won, so Charsi offers its item
    // (claimable) and the claim waits on the replay's proof alone; a craft run that ended any other way leaves its
    // record lost, as the page's death screen says. The page's copy becomes this save as the run ends.
    if (run?.kind === 'craft' && run.won && CLASS_LIST.includes(cls as ClassName)) craftWonBy(out, cls as ClassName, run.started);
    const random = new SimRandom(seed);
    let made = 0;
    makingIds(
      () => onlineId(seed, stamp, made++),
      () => drawingFrom(() => random.next(), () => restock(out, cls as ClassName, difficulty as Difficulty, minutes)),
    );
    // A tier run under way with nothing saved (a page closed or reloaded on its loading screen, before her act's run was
    // saved) is no longer under way, and costs nothing, as offline's next page settles it (terror.ts settleTiers,
    // HOR-2242). The page's own settling is its copy's alone, which the next ticket's `differs` put back, and that
    // start cost her a tier death (HOR-7702).
    settleTiers(out);
    return out as unknown as GameSave;
  },
  smokeTerror(save, cls, open) {
    const s = save as unknown as Save;
    s.terror = { ...s.terror, [cls as ClassName]: { open, best: 0, cleared: 0, offers: rollOffers(open), waves: true } };
  },
  // A save that can't be read counts as holding something, as offline's offlineHeld counts one (meta.ts).
  held(save) {
    try {
      const s = save as unknown as Save;
      if (!hasProgress(s)) return null;
      const { gold, upgrades, gear } = saveSummary(s);
      return { gold, upgrades, gear };
    } catch {
      return { gold: 0, upgrades: 0, gear: 0 };
    }
  },
  bury(save, cls) {
    const s = save as unknown as Save;
    if (!CLASS_LIST.includes(cls as ClassName) || !s.heroes?.[cls as ClassName]) return false;
    buryHero(s, cls as ClassName);
    return true;
  },
  magicFind(save, cls) {
    return CLASS_LIST.includes(cls as ClassName) ? heroMagicFind(save as unknown as Save, cls as ClassName) : 0;
  },
  mayStart(save, cls, kind, difficulty, tier) {
    const s = save as unknown as Save;
    if (!CLASS_LIST.includes(cls as ClassName)) return 'class';
    if (!unlockedDifficulties(s, cls as ClassName).includes(difficulty as Difficulty)) return 'difficulty';
    // The Siege (HOR-8155): on Hell, once Hell's Baal has opened it with the tiers, from Terror 1; The Infernal Siege
    // from its start tier once the class's hero has cleared Terror 300 (HOR-8728, infernalOpen).
    if (kind === 'siege') {
      if (difficulty !== 'hell' || !terrorOf(s, cls as ClassName)) return 'siege';
      if (tier === 1) return null;
      return tier === SIEGE_PACE.infernalTier && infernalOpen(s, cls as ClassName) ? null : 'tier';
    }
    // CONTINUE of a saved tier run names its tier (Game.ts onlineAsk), one a saved run of hers plays (HOR-7708: every
    // `continue` naming a tier was refused, and a tier run left by SAVE AND EXIT or a closed tab could never go on).
    if (kind === 'continue' && tier !== null) {
      const saved = [heroOf(s, cls as ClassName), ...(Array.isArray(s.retired?.[cls as ClassName]) ? retiredOf(s, cls as ClassName) : [])];
      return saved.some((hero) => hero?.run?.run.terror === tier) ? null : 'tier';
    }
    // Tools of the Trade (HOR-8111): at Terror 100, once her hero has cleared it.
    if (kind === 'craft') return tier === CRAFT_UNLOCK && craftUnlocked(s, cls as ClassName) ? null : 'tier';
    if (kind !== 'terror' && kind !== 'replay') return tier === null ? null : 'tier';
    const record = terrorOf(s, cls as ClassName);
    if (tier === null || !record) return 'tier';
    if (kind === 'terror' && tier > record.open) return 'tier';
    if (kind === 'replay' && tier > Math.max(record.cleared, record.best)) return 'tier';
    return null;
  },
  // The Siege's runs (HOR-8155, siegeCheck.ts): which, how deep, and what they write of its record.
  siegeRun: (start, cls, kind, tier) => siegeRunOf(start, cls, kind, tier),
  siegeMostTier: (run, seconds, acts) => siegeMostTier(run, seconds, acts),
  siegeFault: (before, after, cls, run, seconds, acts, buried) => siegeFault(before, after, cls, run, seconds, acts, buried),
  savedSiegeFault: (before, after, cls, run, seconds, acts) => savedSiegeFault(before, after, cls, run, seconds, acts),
  siegeBest: (before, after, cls) => siegeBestWritten(before, after, cls),
  siegeDeathBest: (before, after, events, cls, run, seconds, acts) => siegeDeathBest(before, after, events, cls, run, seconds, acts),
  // The game's whole item check and the Forge's (HOR-7090, itemCheck.ts), not the rolls alone.
  itemFault: (item) => onlineItemFault(item),
  // A batch moves an item, never changes it (HOR-7090, itemCheck.ts).
  itemChange: (before, after) => itemChangeFault(before, after),
  addedItemFault: (item) => addedItemFault(item),
  // A run's essences within what its bosses, drops and treasure thieves give (HOR-8171, HOR-8313, itemCheck.ts).
  essencesMost: (tier, acts, minutes, kind, siegeTier, strays) => essencesMost(tier, acts, minutes, kind, siegeTier, strays),
  // A refused run's essences taken back, and given back once it's cleared (HOR-8171, refusedItems.ts).
  takeEssences(save, cls, take) {
    const out = takeEssences(save as unknown as Save, cls as ClassName, take);
    return { save: out.save as unknown as GameSave, taken: out.taken, short: out.short };
  },
  giveEssencesBack(save, cls, taken) {
    const out = giveEssencesBack(save as unknown as Save, cls as ClassName, taken);
    return { save: out.save as unknown as GameSave, left: out.left };
  },
  // A crafted item handed over before its run was proven, taken back once its replay refuses it (HOR-8811, craftTakeBack.ts).
  takeCraftedItem(save, cls, id) {
    const out = takeCraftedItem(save as unknown as Save, cls as ClassName, id);
    return { save: out.save as unknown as GameSave, item: out.item, where: out.where, jewels: out.jewels, soldBy: out.soldBy };
  },
  giveCraftedItemBack(save, cls, item, soldBy) {
    const out = giveCraftedItemBack(save as unknown as Save, cls as ClassName, item, soldBy);
    return { save: out.save as unknown as GameSave, placed: out.placed };
  },
  heroStanding(save, cls) {
    const hero = heroOf(save as unknown as Save, cls as ClassName);
    if (!hero) return null;
    const self = hero.run ?? hero.kept;
    return self ? { level: self.run.level, xp: Math.max(0, Math.round(self.run.xp)) } : { level: 1, xp: 0 };
  },
  // Every copy of her (HOR-7598): her own and each retired copy's, a copy playing out its run among them, summed, so a
  // play-out's experience counts against the cap as hers does, and one made up would count all it holds.
  heroXp(save, cls) {
    let all = 0;
    for (const hero of copiesOf(save as unknown as Save, cls as ClassName)) {
      let most = 0;
      // The client's save: read as numbers or not at all, never thrown on.
      for (const self of [hero.run, hero.kept]) {
        const xp = self?.run?.xp;
        const at = self?.run?.level;
        if (typeof xp !== 'number' || typeof at !== 'number' || !Number.isFinite(xp) || !Number.isFinite(at)) continue;
        // A 99 counts at a full bar, as the game holds her (experience.ts gainExperience fills it at every gain, none
        // too): a Terror death's tenth taken from her bank (terror.ts tierLost) comes back at the next run's start with
        // nothing played, and counted as earned it was refused at a 0-tick batch, every retry the same (HOR-8930).
        let gained = at >= MAX_LEVEL ? xpForLevel(MAX_LEVEL) : Math.max(0, xp);
        for (let level = 1; level < Math.min(at, MAX_LEVEL); level++) gained += xpForLevel(level);
        most = Math.max(most, Math.round(gained));
      }
      all += most;
    }
    return all;
  },
  heroFault(save, cls) {
    for (const hero of copiesOf(save as unknown as Save, cls as ClassName)) {
      for (const self of [hero.run, hero.kept]) {
        // A saved run without a build to read is no build at all: the game's own reader (resume.ts) passes it by.
        const build = self?.build as { skills?: unknown; passives?: unknown; trees?: unknown; attributes?: unknown } | undefined;
        if (!build || !Array.isArray(build.skills) || !Array.isArray(build.trees) || !build.passives || !build.attributes) continue;
        let fault: string | null;
        try {
          fault = heroProblem(cls as ClassName, self!);
        } catch {
          fault = `${cls}: a build that doesn't read`;
        }
        if (fault) return fault;
      }
    }
    return null;
  },
  runWriteFault: (before, after, cls, run) => runWriteFault(before as unknown as Save, after as unknown as Save, cls as ClassName, run && { start: run.start as unknown as Save | null, found: run.found, take: run.take ?? null, continued: run.continued }),
  boardRecord(save, raw, run, now) {
    const read = readBoardRecord(save as unknown as Save, raw, run, now);
    return read && { record: read.record as unknown as Record<string, unknown>, fault: read.fault };
  },
  uberRun(start, cls, take) {
    const offer = offerTaken(start, cls, take);
    return !!(offer?.uber || offer?.finale);
  },
  pitRun(start, cls, take) {
    // The Pit's switch off (HOR-8852, pit.ts PIT): no tier plays as the Pit, every run held to the bounds every run has.
    if (!PIT.on) return false;
    const offer = offerTaken(start, cls, take);
    return !!offer && !offer.uber && !offer.finale && !offer.cow;
  },
  pitOn: () => PIT.on,
  pitLoot: (item) => pitLoot(item),
  pitItemsMost: (tier) => pitItemsMost(tier),
  // Without Hardcore's fallen: a run's batch writes them and nothing checks the tiers they name (runPatch.ts ACCOUNT), so
  // one forged there would lift the bound. Every other tier it reads is the camp's or held to a real clear (reachFault).
  deepTier: (save) => deepTier({ ...(save as unknown as Save), fallen: undefined }),
};

/**
 * The Terror offer a run of `cls` from `start` plays, as the game takes it (Game.ts startTerror, cowLevel.ts takeOffer;
 * rules.ts uberRun): `take`, the offer its act's header names and the ticket's run seed; none for CONTINUE of a saved
 * tier run, whose offer under way the start save holds. Null where there's none to tell.
 */
function offerTaken(start: GameSave, cls: string, take: { offer: number; seed: number; legacy?: boolean } | null): TerrorOffer | null {
  if (!CLASS_LIST.includes(cls as ClassName)) return null;
  const s = structuredClone(start) as unknown as Save;
  if (!take) {
    const record = terrorOf(s, cls as ClassName);
    return (record?.playing !== undefined ? record.offers[record.playing] : undefined) ?? null;
  }
  // As the game's start does (Game.ts startTerror): a saved tier run banked and lost first, then the row taken: an
  // Uber level's or Uber Tristram's where she carries its set (cowLevel.ts UBER_ROW, FINALE_ROW, HOR-8160), or, named
  // as a build before named it, the offer that build turned into one (legacyRow).
  bankSavedRun(s, cls as ClassName);
  const row = take.legacy ? legacyRow(s, cls as ClassName, take.offer) : take.offer;
  return takeOffer(s, cls as ClassName, row, startRoll(take.seed));
}
