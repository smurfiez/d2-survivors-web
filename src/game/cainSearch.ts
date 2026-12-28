// The Search for Cain (HOR-1634, Cain part 2; docs/design/2026-10-21-cain-challenges.md §1): D2's Act I quest, played
// across two runs with the camp between them. Its rules, pure for the tests; cainSearchView.ts draws it and Game.ts
// plays it.
//
// 1. Akara asks: the first time she's clicked (Save.searchAsked) for a class the quest is open to (searchOpen), she says
//    D2's A1Q4InitAkara.
// 2. The Tree of Inifuss: where Treehead WoodFist falls, the Tree stands with the Scroll of Inifuss at its foot, for a
//    hero who has neither the Scroll nor the Key (treeFor).
// 3. Akara translates: talked to with the Scroll hers (carried or in her personal tab, as the Quest Log reads it,
//    HOR-2327), she takes it and gives back the Key to the Cairn Stones in its place (translate).
// 4. The Cairn Stones: in a later Act I, Rakanishu's fall leaves five stones round a sixth for a hero with the Key,
//    carried or in her personal tab (stonesFor), in view where he fell off it (stonesAt, HOR-2326). Each lights as she walks into
//    it, in any order (CairnStones); the fifth opens the red portal to Tristram, which waits as the cow portal does.
//    They stand till the act ends, as D2's stand in the Stony Field.
// 5. Tristram (acts/tristram.ts): a side area on the farm's machinery, at most TRISTRAM_LENGTH.
// 6. The gibbet in its middle (Gibbet): walked into or clicked, it drops open, Cain steps out and walks into his own
//    portal; the quest completes (quests.ts QuestRun.cainFreed), the Key is used up (useKey), the portal back opens.
//    Until she leaves Tristram: its time run out, the gibbet still drops while the portal back waits (HOR-2329).
// 7. Back in the camp, Akara thanks her and gives D2's ring for each Search for Cain the class has done and not been paid
//    (giveRings), as the room allows; one with no room waits with her.
//
// Per class and difficulty, as D2's: a rescue on a harder difficulty completes the easier ones too (quests.ts countsOn).
// A Terror tier of Act I plays it as Hell's (HOR-2230: a tier runs on Hell), so a rescue there is N1, M1 and H1 at once,
// as on Hell; the Cow tier's farm never. Never in a run that doesn't count (quests.ts cleanPage), but under ?inifuss
// (config.ts), whose run credits nothing. A fail keeps the Key for the next Act I: the act ending with the stones unlit,
// leaving Tristram with Cain still in his gibbet, or a death. Rakanishu never backs off while the quest waits on him
// (SearchWatch, Enemy.questHeld).
//
// In the camp, D2's "!" over a quest giver's head (HOR-2027, questGivers): Akara's while she has a word of the quest,
// Deckard Cain's while he holds a reward.
import { craftCalls } from './craftSave.ts';
import { SimMath } from './simMath.ts';
import { owedRewards, takeMalus } from './cainRewards.ts';
import { CAIN } from './camp.ts';
import type { ClassName } from './classes/kit.ts';
import { DIFFICULTIES, type Difficulty } from './difficulty.ts';
import { INVENTORY, lift, put, roomFor, STASH } from './itemGrid.ts';
import { priceLevel, rollBase, type Item } from './items.ts';
import { unlockedDifficulties, type Save } from './meta.ts';
import { questItemKind, searchItem, type SearchItemKind } from './questItems.ts';
import { questDef, questMark, type QuestId } from './quests.ts';
import type { Enemy, World } from './types.ts';

/** Each difficulty's Search for Cain (quests.ts QUESTS): N1, M1, H1. */
export const SEARCH_FOR_CAIN: Record<Difficulty, QuestId> = { normal: 'N1', nightmare: 'M1', hell: 'H1' };

const rank = (d: Difficulty) => DIFFICULTIES.indexOf(d);

/**
 * Whether the Search for Cain is open to `cls` on `d`: she hasn't freed Cain there or on a harder difficulty (a harder
 * rescue marks the easier ones too, quests.ts QuestRun.cainFreed).
 */
export const searchOpen = (save: Save, cls: ClassName, d: Difficulty) => !questMark(save, cls, SEARCH_FOR_CAIN[d]);

/**
 * The difficulty the camp asks after for `cls`: the hardest she has open (meta.ts unlockedDifficulties), if the quest is
 * open there; else null, and Akara has nothing to ask.
 */
export function campSearch(save: Save, cls: ClassName): Difficulty | null {
  const hardest = unlockedDifficulties(save, cls).at(-1) ?? 'normal';
  return searchOpen(save, cls, hardest) ? hardest : null;
}

const kindIn = (items: readonly Item[] | undefined, kind: SearchItemKind) => items?.find((item) => questItemKind(item) === kind) ?? null;

/** `cls`'s Scroll or Key in her inventory, or null. */
export const carried = (save: Save, cls: ClassName, kind: SearchItemKind) => kindIn(save.inventoryByClass[cls], kind);

/** Hers anywhere: carried, or in her personal tab (the shared tabs refuse quest items: questItems.ts boundGrid). */
export const owned = (save: Save, cls: ClassName, kind: SearchItemKind) => carried(save, cls, kind) ?? kindIn(save.stashTabs[cls], kind);

/**
 * Whether Treehead's fall leaves `cls` the Tree of Inifuss and its Scroll on `d`: the quest open, and neither the Scroll
 * nor the Key hers anywhere, so no second piles up beside the first (as Griswold's leg, HOR-1271).
 */
export const treeFor = (save: Save, cls: ClassName, d: Difficulty) => searchOpen(save, cls, d) && !owned(save, cls, 'inifuss') && !owned(save, cls, 'key');

/**
 * Whether Rakanishu's fall raises the Cairn Stones for `cls` on `d`: the quest open there, and the Key hers, carried or
 * in her personal tab, where the Quest Log already sends her to the stones (quests.ts searchStep).
 */
export const stonesFor = (save: Save, cls: ClassName, d: Difficulty) => searchOpen(save, cls, d) && !!owned(save, cls, 'key');

// ——— Akara ———

/** Her Search for Cain voices (town.json, HOR-1632): A1Q4InitAkara, A1Q4InstructionsAkara, A1Q4QuestSuccessfulAkara. */
export const AKARA_VOICES = ['akara.q4Init', 'akara.q4Instructions', 'akara.q4Success'];
/** What she says over her head with each: the gist of her speech, for where it can't be heard. */
export const AKARA_ASKS = 'Treehead WoodFist guards the Tree of Inifuss. Bring me its scroll.';
export const AKARA_KEY = 'Take this to the Cairn Stones, where Rakanishu stands guard.';
export const AKARA_THANKS = 'Thank you for rescuing Deckard Cain. Take this ring.';

/**
 * What Akara has to say to `cls`, if anything, before her reset menu (HOR-1127), as D2's NPCs speak of their quest
 * first: `ring` her thanks and the ring she owes; `translate` the Scroll hers, which she makes the Key; `ask` the
 * quest, the first time on the camp's difficulty (campSearch, Save.searchAsked).
 */
export type AkaraWord = 'ring' | 'translate' | 'ask';

export function akaraWord(save: Save, cls: ClassName): AkaraWord | null {
  if (owedRings(save, cls).length) return 'ring';
  if (owned(save, cls, 'inifuss')) return 'translate';
  const d = campSearch(save, cls);
  const asked = save.searchAsked?.[cls];
  if (d && !owned(save, cls, 'key') && (!asked || rank(asked) < rank(d))) return 'ask';
  return null;
}

/** Akara has asked `cls` on the camp's difficulty: she won't again there. */
export function markAsked(save: Save, cls: ClassName) {
  const d = campSearch(save, cls);
  if (!d) return;
  const asked = save.searchAsked?.[cls];
  if (asked && rank(asked) >= rank(d)) return;
  (save.searchAsked ??= {})[cls] = d;
}

/**
 * Akara takes the Scroll of Inifuss from `cls`'s inventory, or her personal tab, and gives back the Key to the Cairn
 * Stones in its cell (both are 2×2). Null with no Scroll hers. She has asked, too.
 */
export function translate(save: Save, cls: ClassName): Item | null {
  const bag = [save.inventoryByClass[cls], save.stashTabs[cls]].find((items) => kindIn(items, 'inifuss'));
  const scroll = kindIn(bag, 'inifuss');
  if (!bag || !scroll) return null;
  const at = scroll.at;
  lift(bag, scroll);
  const key = searchItem('key');
  const cell = at ?? roomFor(bag, key, bag === save.stashTabs[cls] ? STASH : INVENTORY);
  if (cell) put(bag, key, cell);
  else bag.push(key);
  markAsked(save, cls);
  return key;
}

/** The Key is used up in the gibbet (HOR-1634): out of `cls`'s inventory, or her personal tab. False with none. */
export function useKey(save: Save, cls: ClassName): boolean {
  for (const bag of [save.inventoryByClass[cls], save.stashTabs[cls]]) {
    const key = kindIn(bag, 'key');
    if (bag && key) return lift(bag, key);
  }
  return false;
}

/** The Searches for Cain `cls` has done whose ring Akara still owes ('o'), Normal's first. */
export const owedRings = (save: Save, cls: ClassName): QuestId[] => Object.values(SEARCH_FOR_CAIN).filter((id) => save.cain?.quests?.[cls]?.[id] === 'o');

/** The difficulty a Search for Cain is on. */
const difficultyOf = (id: QuestId) => (Object.keys(SEARCH_FOR_CAIN) as Difficulty[]).find((d) => SEARCH_FOR_CAIN[d] === id)!;

/**
 * D2's reward for quest `id`, Akara's ring: magic at item level 7 on Normal, rare at 28 on Nightmare and 49 on Hell
 * (quests.ts ringLevel), its affixes `cls`'s, priced as a drop of that item level.
 */
export function akaraRing(id: QuestId, cls: ClassName): Item {
  const ilvl = questDef(id).ringLevel ?? 7;
  const d = difficultyOf(id);
  return rollBase('Ring', d === 'normal' ? 'magic' : 'rare', priceLevel(d, ilvl), ilvl, cls);
}

/** What Akara gave, and which Searches' rings wait with her for want of room. */
export interface RingHandover {
  given: Item[];
  waiting: QuestId[];
}

/**
 * Akara gives `cls` each ring she owes (owedRings) that fits her inventory, its quest marked given ('g'); one that
 * doesn't wait with her, still owed, as part 5's room rule (cainRewards.ts handOver). The caller writes the save, and
 * with any waiting the hero says D2R's "I can't carry anymore."
 */
export function giveRings(save: Save, cls: ClassName, ring: (id: QuestId, cls: ClassName) => Item = akaraRing): RingHandover {
  const handover: RingHandover = { given: [], waiting: [] };
  const marks = save.cain?.quests?.[cls];
  if (!marks) return handover;
  const bag = (save.inventoryByClass[cls] ??= []);
  for (const id of owedRings(save, cls)) {
    const item = ring(id, cls);
    const cell = roomFor(bag, item, INVENTORY);
    if (!cell) {
      handover.waiting.push(id);
      continue;
    }
    put(bag, item, cell);
    marks[id] = 'g';
    handover.given.push(item);
  }
  return handover;
}

/**
 * Whether Akara's menu follows her word of the rings on the same click (HOR-2391): when none could be handed over (a
 * full inventory), else every click was her thanks and "I can't carry anymore." and her menu (the re-draft, the start
 * over, the earlier heroes) never came up. The ring stays owed, her "!" on. A ring handed over is the click's.
 */
export const menuAfterRings = (handover: RingHandover) => handover.given.length === 0;

/**
 * Who in the camp wears D2's "!" over her head for `cls` (HOR-2027, overlay.txt npcalert), by her id: as D2 shows it
 * over an NPC with new quest talk, till the talk that clears it. Akara while she has a word of the Search for Cain
 * (akaraWord): her ask still to be heard on the camp's difficulty, the Scroll of Inifuss hers, or her thanks and the
 * ring owed; Deckard Cain while he holds a reward (cainRewards.ts owedRewards); Charsi while the hero carries a
 * Horadric Malus she'd take for an Imbue (cainRewards.ts takeMalus, HOR-2411), as D2's Charsi has hers once it's found.
 * One that waits for room keeps it on.
 */
export function questGivers(save: Save, cls: ClassName): string[] {
  const out: string[] = [];
  if (akaraWord(save, cls)) out.push('akara');
  // And while Tools of the Trade is open to her and never played (HOR-8111, craftSave.ts craftCalls).
  if (takeMalus(save, cls, false) || craftCalls(save, cls)) out.push('charsi');
  if (owedRewards(save, cls).length) out.push(CAIN.id);
  return out;
}

// ——— In Act I ———

/** The super uniques whose falls the quest watches (acts/act1.ts), by their names. */
export const TREEHEAD = 'Treehead WoodFist';
export const RAKANISHU = 'Rakanishu';

/** What the run asks of the quest as each falls: whether her fall there leaves the Tree, and the stones. */
export interface SearchFinds {
  tree(): boolean;
  stones(): boolean;
}

/**
 * Treehead's and Rakanishu's falls in an Act I (HOR-1634), watched as cowLevel.ts Griswold watches his: each is the super
 * unique the Director spawned last while he's coming (world.boss), held once seen. Slain, he leaves what `finds` says;
 * gone unfought (`life` left), nothing, and the Key waits for the next Act I. While the quest waits on him he never backs
 * off (questHeld, stage.ts staying). Once each an Act I.
 */
export class SearchWatch {
  private watched = new Map<string, Enemy>();
  private done = new Set<string>();
  private readonly finds: SearchFinds;
  private readonly tree: (x: number, y: number) => void;
  private readonly stones: (x: number, y: number) => void;

  constructor(finds: SearchFinds, tree: (x: number, y: number) => void, stones: (x: number, y: number) => void) {
    this.finds = finds;
    this.tree = tree;
    this.stones = stones;
  }

  update(world: World) {
    // Act I's, a Terror tier's of Act I too (HOR-2230); never the farm, the Cow tier's included.
    if (world.act !== 0 || world.farm) return;
    const boss = world.boss;
    if (boss?.name && (boss.name === TREEHEAD || boss.name === RAKANISHU) && !this.done.has(boss.name)) {
      this.watched.set(boss.name, boss);
      // He holds his ground while the Search waits on him (HOR-2094): Treehead's 6,000 life in the 4:10 horde outlasted
      // the field's two minutes for a fought elite, and he walked off with the Scroll.
      if (!boss.dead && (boss.name === TREEHEAD ? this.finds.tree() : this.finds.stones())) boss.questHeld = true;
    }
    for (const [name, e] of this.watched) {
      if (!e.dead) continue;
      this.watched.delete(name);
      this.done.add(name);
      if (e.life > 0) continue;
      if (name === TREEHEAD && this.finds.tree()) this.tree(e.x, e.y);
      if (name === RAKANISHU && this.finds.stones()) this.stones(e.x, e.y);
    }
  }
}

/**
 * The five stones round the sixth, this far from it across the screen: the floor's circle, half as deep as it's wide,
 * as every distance here is (a world unit down is two across).
 */
export const STONE_RING = 150;
/** She lights a stone walking within this many of its feet (her own radius on top). */
export const STONE_TOUCH = 14;
/** How many stones light: StoneAlpha to StoneEpsilon, round StoneTheta. */
export const STONES = 5;
/** The ring stands this far inside the screen's edges at least, its stones' heads (46 high) clear of the top. */
const STONES_IN = { x: 30, top: 70, bottom: 20 };

/**
 * Where the stones rise for Rakanishu fallen at (x, y), the hero at `hero` and the screen `halfW` by `halfH` round her:
 * there, or the nearest middle that keeps the whole ring in view. A ranged hero fells him past the screen's edge, and an
 * upright phone saw past where the old leash ended (HOR-2326): stones she never saw were stones she never found.
 */
export function stonesAt(x: number, y: number, hero: { x: number; y: number }, halfW: number, halfH: number) {
  const across = Math.max(0, halfW - STONE_RING - STONES_IN.x);
  const up = Math.max(0, halfH - STONE_RING / 2 - STONES_IN.top);
  const down = Math.max(0, halfH - STONE_RING / 2 - STONES_IN.bottom);
  const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
  return { x: clamp(x, hero.x - across, hero.x + across), y: clamp(y, hero.y - up, hero.y + down) };
}

/** Where the stones stand round (x, y): the five on the floor's circle, the first to the north, and the sixth in the middle. */
export function stoneSpots(x: number, y: number): { x: number; y: number }[] {
  const ring = Array.from({ length: STONES }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / STONES;
    return { x: x + SimMath.cos(a) * STONE_RING, y: y + (SimMath.sin(a) * STONE_RING) / 2 };
  });
  return [...ring, { x, y }];
}

/**
 * Whether a stone at (x, y) lights for a hero of radius `r` who can stand at `at`, the nearest spot to it she can walk
 * to (Scenery.reachableSpot): within her touch of it (CairnStones.touch).
 */
export const stoneReachable = (at: { x: number; y: number }, x: number, y: number, r: number) => SimMath.hypot(at.x - x, (at.y - y) * 2) <= STONE_TOUCH + r;

/** How far stonesClear looks from where the stones were asked to rise, and in what steps (world units across the floor). */
const STONES_LOOK = 320;
const STONES_STEP = 16;

/**
 * Where the stones rise, `at` or the nearest spot to it from which every one of the five she lights (`offsets` from the
 * middle, CairnStones' spots) stands where she can walk up to it (`reach`, Game's: Scenery.reachableSpot), so no bush or
 * rock walls one off and the fifth never lights (HOR-8402: only the middle was moved out of the props, the ring's
 * stones 150 out of it landed in a bush). `at` itself where nothing near is clear.
 */
export function stonesClear(at: { x: number; y: number }, offsets: readonly { x: number; y: number }[], reach: (x: number, y: number) => boolean) {
  const lit = offsets.slice(0, STONES);
  const clear = (c: { x: number; y: number }) => lit.every((o) => reach(c.x + o.x, c.y + o.y));
  if (clear(at)) return at;
  for (let r = STONES_STEP; r <= STONES_LOOK; r += STONES_STEP) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const p = { x: at.x + SimMath.cos(a) * r, y: at.y + (SimMath.sin(a) * r) / 2 };
      if (clear(p)) return p;
    }
  }
  return at;
}

/**
 * The Cairn Stones (objects.txt StoneAlpha-StoneEpsilon round StoneTheta): each of the five lights as she walks into
 * it, in any order, and the fifth opens the portal to Tristram. They stand till the act ends (SearchScene.leaveAct).
 * With D2's own room under them (HOR-4956, Scenery.questRoom), they stand where it has them, `layout` from (x, y); else
 * on the ring of stoneSpots.
 */
export class CairnStones {
  readonly spots: { x: number; y: number }[];
  readonly lit: boolean[] = Array.from({ length: STONES }, () => false);
  readonly x: number;
  readonly y: number;

  constructor(x: number, y: number, layout?: readonly { x: number; y: number }[]) {
    this.x = x;
    this.y = y;
    this.spots = layout && layout.length > STONES ? layout.map((s) => ({ x: x + s.x, y: y + s.y })) : stoneSpots(x, y);
  }

  /** How many are lit. */
  get count() {
    return this.lit.filter(Boolean).length;
  }

  get done() {
    return this.count === STONES;
  }

  /** The stone she lights standing at (px, py) with radius `r`, by its index (0-4), or null: none unlit in reach. */
  touch(px: number, py: number, r: number): number | null {
    for (let i = 0; i < STONES; i++) {
      if (this.lit[i]) continue;
      const s = this.spots[i];
      if (SimMath.hypot(px - s.x, (py - s.y) * 2) <= STONE_TOUCH + r) {
        this.lit[i] = true;
        return i;
      }
    }
    return null;
  }
}

// ——— In Tristram ———

/** Where the gibbet hangs: this far north of where she comes into Tristram, in view. */
export const GIBBET_AHEAD = 150;
/** She drops it open walking within this many world units of its feet, her radius on top. */
export const GIBBET_TOUCH = 22;

/**
 * Cain's gibbet (objects.txt Gibbet, "Cain's Been Captured"), in Tristram's middle: walked into (or clicked, which walks
 * her to it), it drops open once. While she's in Tristram: once its time has run out, it still drops while the portal
 * back waits (HOR-2329), as D2's Tristram has no clock and a player who found it late saw a cage that never opened.
 */
export class Gibbet {
  readonly x: number;
  readonly y: number;
  opened = false;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  /** Whether she drops it open now, standing at (px, py) with radius `r`. Once. */
  touch(px: number, py: number, r: number): boolean {
    if (this.opened || SimMath.hypot(px - this.x, (py - this.y) * 2) > GIBBET_TOUCH + r) return false;
    this.opened = true;
    return true;
  }

  /** Whether a click at (x, y) is on it: its body, over its feet. */
  under(x: number, y: number) {
    return Math.abs(x - this.x) <= 40 && y <= this.y + 12 && y >= this.y - 150;
  }
}
