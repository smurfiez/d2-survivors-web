import { installedClasses } from './classes/warlockInstalled.ts';
// Akara's trade in the camp (HOR-3298, the owner's call): her potions, 1,000 gold each, for the hero's next run's belt.
// Pure, for the tests; Game.ts openAkaraTrade shows them on her store panel and buys them.
//
//   Healing Potion     her own kind ('healing'), apart from the ones found: it heals by the run's difficulty's grade
//                      when it's drunk (belt.ts boughtHealing), named on her page by the hero's hardest difficulty
//   Antidote Potion    cures poison, +50% to Poison Resist and +10% to its maximum for 30 seconds (potionStates.ts)
//   Thawing Potion     cures freezing and chill, the same for cold
//   Mana Potion        the Sorceress's alone (HOR-5297, the owner's call), D2's: it fills her Energy Shield's pool,
//                      drunk as a found one is where she drinks it (belt.ts manaPotion), named by the grade the hero's
//                      hardest difficulty finds in its first act
//
// What's bought waits in the save (Save.beltBought) for the hero's next run, whose belt takes it as if it were picked
// up (takeBought): a fresh run's, and a run CONTINUE puts back too (HOR-5649, takeBoughtContinued). She sells no more
// than the worn belt holds, each kind a column of its own as a picked-up potion goes (belt.ts stow).
//
// Her second page is her gear (HOR-3298's part 2): magic caster weapons, wands, scepters, staves and orbs, as D2's Akara
// sells them, 6 for each class, most of its own kind, rolled when her window first shows them and again after each of
// its runs (Save.akaraByClass, rollAkaraStock), at Charsi's prices.
import { simRandom } from './simRandom.ts';
import { BELT_COLUMNS, newBelt, stow, type Belt, type HealingPotion, type ManaPotion } from './belt.ts';
import type { ClassName } from './classes/kit.ts';
import { DIFFICULTY } from './difficulty.ts';
import { rollKindItem, runItemLevel, type Difficulty, type Item, type WeaponKind } from './items.ts';
import type { Save } from './meta.ts';
import { RESIST_POTIONS } from './potionStates.ts';
import type { SavedRun } from './resume.ts';

export type AkaraPotion = 'healing' | 'antidote' | 'thawing' | 'mana';

/** Her potions, in her page's order: the mana potion the Sorceress's alone (akaraPotionsFor). */
export const AKARA_POTIONS: readonly AkaraPotion[] = ['healing', 'antidote', 'thawing', 'mana'];

/** The potions she sells `cls`: her mana potion to the Sorceress alone, the one class whose pool a potion's mana fills. */
export const akaraPotionsFor = (cls: ClassName): readonly AkaraPotion[] => (cls === 'sorceress' ? AKARA_POTIONS : AKARA_POTIONS.filter((kind) => kind !== 'mana'));

/** Each potion's price in gold (the owner's). */
export const POTION_PRICE = 1000;

/** The most a hero's list may hold: four columns of D2's deepest belt (belt.ts beltRows). */
const MOST_BOUGHT = BELT_COLUMNS * 4;

/** Her refusal when the worn belt has no room for another (D2's "You have no room for that" for the belt). */
export const NO_BELT_ROOM = 'No room in your belt for that';
/** What's bought, on her page and each potion's hover. */
export const BOUGHT_LABEL = 'In your belt next run';
/** Under her Healing Potion: the grade it heals by, the run's difficulty's. */
export const HEALING_GRADES = 'On Normal a Healing Potion, on Nightmare a Greater, on Hell and Terror a Super';
/** In grey, while one of the hero's Terror tiers on offer shuts the belt (terrorAffixes.ts beltShut). */
export const BELT_SHUT_NOTE = 'One of your Terror tiers has No Potions in the Belt: they wait for a run that can drink them';

/** What `cls` has bought for her next run, in the order bought. */
export function boughtOf(save: Pick<Save, 'beltBought'>, cls: ClassName): AkaraPotion[] {
  return save.beltBought?.[cls] ?? [];
}

/** Whether `bought` and one more `kind` all fit an empty belt `rows` deep, one kind a column, as a fresh run's takes them. */
export function beltFits(bought: readonly AkaraPotion[], kind: AkaraPotion, rows: number) {
  const belt = newBelt(rows);
  return [...bought, kind].every((potion) => stow(belt, potion));
}

/** Why `cls` can't buy `kind` with a belt `rows` deep: the gold, or the room; null when she can. */
export function potionRefusal(save: Pick<Save, 'gold' | 'beltBought'>, cls: ClassName, kind: AkaraPotion, rows: number): 'gold' | 'room' | null {
  if (!beltFits(boughtOf(save, cls), kind, rows)) return 'room';
  return save.gold < POTION_PRICE ? 'gold' : null;
}

/** Buys `kind` for `cls`'s next run: the gold off the bank and the potion on her list. False when it's refused. */
export function buyPotion(save: Pick<Save, 'gold' | 'beltBought'>, cls: ClassName, kind: AkaraPotion, rows: number): boolean {
  if (potionRefusal(save, cls, kind, rows)) return false;
  save.gold -= POTION_PRICE;
  save.beltBought = { ...save.beltBought, [cls]: [...boughtOf(save, cls), kind] };
  return true;
}

/**
 * A fresh run's belt takes what `cls` bought (HOR-3298), as if each were picked up, and her list keeps only what didn't
 * fit (a belt she's worn since that holds less, or a kept hero's belt that still has potions in). Returns how many went in.
 */
export function takeBought(save: Pick<Save, 'beltBought'>, cls: ClassName, belt: Belt): number {
  const bought = boughtOf(save, cls);
  if (!bought.length) return 0;
  const left = bought.filter((potion) => !stow(belt, potion));
  if (left.length) save.beltBought = { ...save.beltBought, [cls]: left };
  else {
    const { [cls]: _, ...rest } = save.beltBought ?? {};
    if (Object.keys(rest).length) save.beltBought = rest;
    else delete save.beltBought;
  }
  return bought.length - left.length;
}

/**
 * A run CONTINUE puts back takes what `cls` bought too (HOR-5649, the owner's call of 1 Nov: what you buy is what you
 * get), into `belt`, its belt as the saved one filled it, by takeBought's rules: what doesn't fit stays on her list.
 * `saved`, the saved run in the save it continues, then holds the belt as it now stands, as the act's start will save
 * it, so the one write that takes them off her list holds them in the run: Save and Exit or a closed tab before the
 * act's start is saved neither loses them nor gives them again. Nothing else of the saved run changes. Returns how
 * many went in; with none, `saved` is left as it was.
 */
export function takeBoughtContinued(save: Pick<Save, 'beltBought'>, cls: ClassName, belt: Belt, saved: SavedRun | null): number {
  const taken = takeBought(save, cls, belt);
  if (taken && saved) saved.world = { ...saved.world, belt: { rows: belt.rows, columns: belt.columns.map((column) => [...column]) } };
  return taken;
}

/**
 * A potion's name on her page: her Healing Potion's by the grade the hero's next run will drink (`healing`), her mana
 * potion's by the grade her hardest difficulty finds (`mana`).
 */
export function potionName(kind: AkaraPotion, healing: HealingPotion, mana?: ManaPotion) {
  if (kind === 'mana') return mana?.name ?? 'Mana Potion';
  return kind === 'healing' ? healing.name : RESIST_POTIONS[kind].name;
}

/**
 * Her panel's info line once any are bought (HOR-3298): how many of the next run's belt they fill, out of the room the
 * worn belt gives (`room`). Each potion's picture carries its own count. Null with none.
 */
export function boughtLine(bought: readonly AkaraPotion[], room: number): string | null {
  return bought.length ? `In your belt next run: ${bought.length} of ${room}` : null;
}

/** Save.beltBought as it makes sense: a known class's list of Akara's potions, up to a deep belt's; the rest dropped. */
export function readBeltBought(raw: unknown, classes: readonly string[]): Save['beltBought'] | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const read: NonNullable<Save['beltBought']> = {};
  for (const [cls, list] of Object.entries(raw)) {
    if (!classes.includes(cls) || !Array.isArray(list)) continue;
    const potions = list.filter((potion): potion is AkaraPotion => AKARA_POTIONS.includes(potion)).slice(0, MOST_BOUGHT);
    if (potions.length) read[cls as ClassName] = potions;
  }
  return Object.keys(read).length ? read : undefined;
}

// ——— Her caster weapons (HOR-3298, part 2) ———

/** The weapons she sells: D2's caster kinds. */
export const CASTER_KINDS: readonly WeaponKind[] = ['wand', 'scepter', 'staff', 'orb'];

/**
 * Each class's own among them (the owner's): the Sorceress's orbs and staves, the Necromancer's wands, the Paladin's
 * scepters; a class with none of its own but the staff every class wields, staves.
 */
export const OWN_CASTER_KINDS = installedClasses<Record<ClassName, readonly WeaponKind[]>>({
  warlock: ['staff'],
  sorceress: ['orb', 'staff'],
  necromancer: ['wand'],
  paladin: ['scepter'],
  amazon: ['staff'],
  barbarian: ['staff'],
  assassin: ['staff'],
  druid: ['staff'],
});

/** Her stock's size, as Charsi's (meta.ts STOCK_SIZE), and how many of it are the class's own kinds. */
export const AKARA_STOCK = 6;
export const AKARA_OWN = 4;
/** Minutes into a run her stock is rolled at before the class has a best time, as Charsi's (meta.ts STOCK_FIRST_MINUTE). */
const AKARA_FIRST_MINUTE = 5;

const pickOf = <T>(list: readonly T[]) => list[Math.floor(simRandom() * list.length)];

/**
 * A fresh stock for `cls`: 6 magic caster weapons as `minute` minutes into a run on `difficulty` makes them, at the item
 * level a run is at then and on the two highest bases of their kind it reaches (items.ts rollKindItem), as Charsi's
 * stock (meta.ts rollStock); its price level hers too. The first 4 of the class's own kinds, the other 2 of the rest.
 */
export function rollAkaraStock(cls: ClassName, minute: number, difficulty: Difficulty): Item[] {
  const level = Math.floor(minute) + DIFFICULTY[difficulty].priceMinutes;
  const itemLevel = runItemLevel(Math.floor(minute), difficulty);
  const own = OWN_CASTER_KINDS[cls];
  const others = CASTER_KINDS.filter((kind) => !own.includes(kind));
  return Array.from({ length: AKARA_STOCK }, (_, i) => rollKindItem(pickOf(i < AKARA_OWN ? own : others), level, itemLevel, cls));
}

/**
 * Akara's stock for `cls`, rolled when first asked for at the hardest difficulty it has open and that difficulty's best
 * time, as Charsi's first is (meta.ts stockFor); a run's end clears it (meta.ts restock), so the next look rolls anew.
 * The caller writes the save.
 */
export function akaraStockFor(save: Pick<Save, 'akaraByClass' | 'unlocked' | 'bestTimes'>, cls: ClassName): Item[] {
  const kept = save.akaraByClass?.[cls];
  if (kept) return kept;
  const difficulty = save.unlocked[cls] ?? 'normal';
  const stock = rollAkaraStock(cls, Math.max(AKARA_FIRST_MINUTE, save.bestTimes[difficulty] / 60), difficulty);
  save.akaraByClass = { ...save.akaraByClass, [cls]: stock };
  return stock;
}
