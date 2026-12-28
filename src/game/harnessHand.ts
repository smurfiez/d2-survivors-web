// The balance harness's hand between runs (HOR-2215): what a player does in the camp, done with the game's own
// functions, for the gate's kept hero (tools/harness/career.ts, docs/release.md "The gates"). Dev builds only: Game.ts
// imports this module behind import.meta.env.DEV, as it does checkpoint.ts, so production never carries it. The page
// keeps it on window.__hand.
//
// - Its runs count for Cain's quests (`counts`): a dev page's runs never do (quests.ts cleanPage), so without it the
//   Search for Cain never opens and no reward is ever earned.
// - Kashya (hire.ts): hire, take back, resurrect, at the camp's prices; and his picks, as his panel chooses them.
// - Charsi (meta.ts buyRank): a rank of a ware, with the bank's gold.
// - Akara (cainSearch.ts): her thanks and rings, or the Key for the Scroll; Deckard Cain (Game.cainHandOver): the
//   rewards he holds; and a quest item used as the character screen uses it (cainRewards.ts useQuestItem, its gifts on
//   the hero at once: Game.regift).
// - Skill modifiers (skillModSave.ts, HOR-2581): the class's points, a Horadric Codex read, an option on or off, as the
//   character screen and the skill window do them, on the hero at once.
// - The whole save as JSON, out and back in (`saveJson`, `loadSave`): the harness's kept heroes are the save itself, so
//   a system the game adds to the save comes with them.
// What to buy, whom to hire and which tree a Book goes to is the harness's to decide; nothing here chooses.
import { useQuestItem, type QuestUse } from './cainRewards.ts';
import { carriedGear, ENDGAME, MODEST } from './carryOver.ts';
import { giveRings, translate } from './cainSearch.ts';
import type { ClassName } from './classes/kit.ts';
import { activeMerc, hire, hireable, hirePrice, resurrect, resurrectPrice, takeBack, type MercType } from './hire.ts';
import type { Item } from './items.ts';
import { addModPoint, modPoints, setSkillMod, skillModsOf } from './skillModSave.ts';
import { SKILL_MODS } from './skillMods.ts';
import { SKILLS } from './skills.ts';
import { withPick } from './mercView.ts';
import { buyRank, keepGear, nextRankCost, POWER_UP_IDS, unlockedDifficulties, type PowerUpId, type Save } from './meta.ts';
import { isCodex, questItemKind } from './questItems.ts';
import { terrorOf } from './terror.ts';
import { PASSIVES, type Attribute } from './upgrades.ts';

export interface HandHost {
  save(): Save;
  cls(): ClassName;
  /** Runs started from now on count for Cain's quests (true), or as any dev page's (false). */
  setCounts(on: boolean): void;
  write(): void;
  /** Game.regift: `change` to Cain's record, the hero standing now given what it changed of her gifts. */
  regift<T>(cls: ClassName, change: () => T): T;
  /** Game.cainHandOver. */
  cainHandOver(cls: ClassName): { given: Item[]; waiting: string[] };
  /** The level a type fights at next for the class (Game.campMercLevel). */
  mercLevel(type: MercType): number;
  /** The save's skill modifiers changed: on the hero standing now (Player.skillMods), as the skill window puts them. */
  modsChanged(): void;
}

/** Puts the hand on window.__hand. */
export function installHand(host: HandHost) {
  const save = () => host.save();
  const done = <T>(result: T) => {
    host.write();
    return result;
  };
  const hand = {
    counts: (on: boolean) => host.setCounts(on),
    gold: () => save().gold,
    unlocked: () => unlockedDifficulties(save(), host.cls()),
    terrorOpen: () => !!terrorOf(save(), host.cls()),
    // Kashya.
    merc: () => activeMerc(save(), host.cls()),
    hireable: (type: MercType) => hireable(save(), type),
    hirePrice: (type: MercType) => hirePrice(save(), host.cls(), type),
    hire: (type: MercType, name = 0) => done(hire(save(), host.cls(), type, name, (gear) => keepGear(save(), host.cls(), gear))),
    takeBack: (type: MercType) => done(takeBack(save(), host.cls(), type)),
    // His two picks, as his panel's chooser takes them (mercView.ts withPick): false where it wouldn't.
    pick: (slot: number, id: string) => {
      const merc = activeMerc(save(), host.cls());
      const picks = merc && withPick(merc.type, merc.record.picks as Parameters<typeof withPick>[1], slot, id as Parameters<typeof withPick>[3]);
      if (!merc || !picks) return false;
      merc.record.picks = picks;
      return done(true);
    },
    resurrectPrice: () => {
      const merc = activeMerc(save(), host.cls());
      return merc ? resurrectPrice(host.mercLevel(merc.type)) : null;
    },
    resurrect: () => {
      const merc = activeMerc(save(), host.cls());
      return done(!!merc && resurrect(save(), host.cls(), host.mercLevel(merc.type)));
    },
    // Charsi.
    wares: () => POWER_UP_IDS.map((id) => ({ id, cost: nextRankCost(save(), id) })),
    buyRank: (id: PowerUpId) => done(buyRank(save(), id)),
    ranks: () => ({ whole: { ...save().ranks }, extra: { ...save().extraRanks } }),
    // Akara: her rings, else the Key for the Scroll. What she gave.
    akara: () => {
      const cls = host.cls();
      const rings = giveRings(save(), cls);
      const key = translate(save(), cls);
      return done({ rings: rings.given.length, key: !!key });
    },
    // Deckard Cain, and the quest items in her inventory, each with its kind.
    cain: () => host.cainHandOver(host.cls()).given.length,
    questItems: () => (save().inventoryByClass[host.cls()] ?? []).flatMap((item) => (questItemKind(item) ? [{ item, kind: questItemKind(item)! }] : [])),
    use: (item: Item, choice?: number | Attribute): QuestUse['kind'] => {
      const cls = host.cls();
      return done(host.regift(cls, () => useQuestItem(save(), cls, item, choice)).kind);
    },
    marks: () => ({ ...save().cain?.quests?.[host.cls()] }),
    // Skill modifiers: a skill's name and its options (skillMods.ts SKILL_MODS), the class's points and those on.
    modOptions: (skill: string) => ({
      name: (SKILLS as Record<string, { name: string }>)[skill]?.name ?? (PASSIVES as Record<string, { name: string }>)[skill]?.name ?? skill,
      options: (SKILL_MODS[skill] ?? []).map((o) => ({ id: o.id, name: o.name })),
    }),
    mods: () => ({ ...modPoints(save(), host.cls()), on: skillModsOf(save(), host.cls()) }),
    // Each Horadric Codex in her inventory read, as the character screen reads one (Game.readCodex): the points it gave.
    readCodex: () => {
      const bag = save().inventoryByClass[host.cls()] ?? [];
      let read = 0;
      for (let i = bag.length - 1; i >= 0; i--) {
        if (!isCodex(bag[i]) || !addModPoint(save(), host.cls())) continue;
        bag.splice(i, 1);
        read++;
      }
      return done(read);
    },
    // Points up to `total`, as books would give them (matrix.ts --mod-points): the points given.
    grantModPoints: (total: number) => {
      let given = 0;
      while (modPoints(save(), host.cls()).total < total && addModPoint(save(), host.cls())) given++;
      return done(given);
    },
    // An option on, or off with null, as the skill window sets it (skillModSave.ts setSkillMod).
    setMod: (skill: string, option: string | null) => {
      const set = setSkillMod(save(), host.cls(), skill, option);
      if (set) host.modsChanged();
      return done(set);
    },
    // The gear axis's fixed kits (HOR-2215, tools/harness/axis.ts gear): what she wears, in place of her own, as
    // carryOver.ts rolls a kit. Poor is a typical player's Normal magic (MODEST into Nightmare), typical the same slots
    // of Hell's magic, best ENDGAME's (Hell's rare or better in every slot). What she carries stays. What she wears now.
    wearKit: (kit: 'poor' | 'typical' | 'best') => {
      const cls = host.cls();
      const gear =
        kit === 'poor' ? carriedGear(cls, MODEST.nightmare.from, MODEST.nightmare.gear) : kit === 'typical' ? carriedGear(cls, 'hell', MODEST.hell.gear) : carriedGear(cls, ENDGAME.from, ENDGAME.gear);
      save().equippedByClass[cls] = gear;
      return done(Object.fromEntries(Object.entries(gear).map(([slot, item]) => [slot, `${item.rarity} ${item.name}`])));
    },
    // The whole save, out and back in (in place: the game keeps its own reference to it).
    saveJson: () => JSON.stringify(save()),
    loadSave: (json: string) => {
      const s = save() as unknown as Record<string, unknown>;
      for (const key of Object.keys(s)) delete s[key];
      Object.assign(s, JSON.parse(json));
      host.write();
    },
  };
  Object.assign(window, { __hand: hand });
  return hand;
}

export type Hand = ReturnType<typeof installHand>;
