import { pandemoniumItem, type PandemoniumCode } from './pandemonium.ts';
import { wholeNumber } from './numberText.ts';
import type { DebuffView } from './debuffs.ts';
import type { GearCastView } from './gearSkills.ts';
import type { BuffView } from './heroBuffs.ts';
import { letGo, renderCharacter, type CharacterActions, type CharacterView, type DollNodes, type GearSetButtons, type StashView } from './character.ts';
import type { HirelingsManifest } from './hirelingArt.ts';
import type { MercStatus } from './merc.ts';
import type { Summon } from './petPortraits.ts';
import type { MercPanelView } from './mercView.ts';
import { audioSettings, setMuted, setVolumes } from './audio.ts';
import { autoStats, setAutoStats } from './autoStats.ts';
import type { Belt, HealingPotion } from './belt.ts';
import type { Kit } from './classes/index.ts';
import type { ClassName } from './classes/kit.ts';
import { keyLabel, MAX_PASSIVES, MAX_SKILLS, TOUCH } from './config.ts';
import { CardGrace, clearsScreen, KeyRoute } from './keyRoute.ts';
import { cardKey, isKey, keyOf, pickOf } from './keys.ts';
import { D2Hud, paceClass, type MiniPanelActions, type ModHandlers } from './d2hud.ts';
import { TIER_TIME_LIMIT } from '../leaderboard/rules.ts';
import type { ForgeActions, StoreActions } from './d2screens.ts';
import type { CraftPrinter } from './craftView.ts';
import type { TextPart } from './ending.ts';
import { isPortrait } from './portrait.ts';
import { inventoryHint } from './inventoryHint.ts';
import type { FloorPickup, ItemIcon } from './itemArt.ts';
import type { StashPage } from './itemGrid.ts';
import { describeItem, type Item } from './items.ts';
import { collectionTone } from './uniquesTab.ts';
import { faultLine } from './saveCheck.ts';
import { lifeText } from './life.ts';
import { endlessLines, rankMaxed, rankText, REROLL_LINE } from './wareText.ts';
import type { MonsterBarView } from './monsterBar.ts';
import type { DpsView } from './dpsPanel.ts';
import type { TableLine } from './frontend/damageTable.ts';
import { Notices, type ClearOf, type NoticeLine, type NoticeOptions } from './notices.ts';
import type { HeroNumbers } from './heroStats.ts';
import type { ShownDamage } from './skillDamage.ts';
import type { PassiveId, SkillId } from './types.ts';
import type { TextColor, UiArt } from './ui.ts';
import { tr, trItem } from './lang/index.ts';
import type { Catalyst, ChestLine, ChoiceView, EvolutionLine, OfferStatus, Rarity } from './upgrades.ts';
import type { LadderArt } from './leaderboardPanel.ts';
import { drawWaypoint, type WaypointActions, type WaypointArt, type WaypointState } from './waypointPanel.ts';
import { drawNpcMenu, type NpcMenuRow } from './npcMenu.ts';
import { pressedHere } from './tapGuard.ts';
import type { QuestLogView } from './questLog.ts';
import { drawQuestLog, loadQuestLogArt, type QuestLogActions, type QuestLogArt } from './questLogPanel.ts';
import type { WaypointStart, WaypointView } from './waypointStarts.ts';
import { isChoiceWishlisted, loadWishlist } from './wishlist.ts';

export interface Line {
  text: string;
  rarity: Rarity;
}

/** A skill or passive in the run's build, for D2's skill buttons and icons; a skill's `evolution`, its next one's line. */
export type LoadoutSlot = {
  level: number;
  /** Levels from gear (+skills) on top of `level`. */
  bonus: number;
  /** Share of the cooldown still to wait: 1 just cast, 0 ready. */
  cooldown: number;
} & (
  | {
      kind: 'skill';
      id: SkillId;
      evolution?: EvolutionLine;
      /** The passive its evolution needs, and whether the build holds it: a badge on its icon (HOR-354). */
      catalyst?: Catalyst | null;
      /** Rested by the player (HOR-373): its icon dimmed, with the rest mark. */
      rested?: boolean;
    }
  /** `terror`: Terror's caps play in the run, so a capped passive's hover says Terror's top (HOR-8195). */
  | { kind: 'passive'; id: PassiveId; terror?: boolean }
);

/** The training ground's one-click immunity and reset bar (QoL suite #5). */
export interface TrainingBarState {
  /** What the dummies are immune to now: None, Lightning, Cold, Fire, Poison, Physical. */
  immunity: string;
  /** Cycle the dummies' immunity in one click (setDummies + resetMeter). */
  cycle: () => void;
  /** Reset the damage meter. */
  reset: () => void;
}

export interface HudState {
  /** The class playing, for icons that differ by class. */
  cls: ClassName;
  life: number;
  maxLife: number;
  /** In the Rogue Encampment: the run's rows stand aside for the camp's (style.css .in-camp). */
  camp?: boolean;
  /** A Hardcore run (QoL suite #2): the red tag and the life globe's crimson rim. */
  hardcore?: boolean;
  /** The training ground's one-click bar (QoL suite #5), shown only while in the training ground. */
  training?: TrainingBarState | null;
  /** Poisoned by a monster (playerAfflictions.ts): the life globe fills in D2's poisoned green (HOR-3832). */
  poisoned?: boolean;
  /** What monsters have left on her, the longest first (HOR-1722, debuffs.ts): the debuff row by the life globe. */
  debuffs?: DebuffView[];
  /** The good effects on her, in the row's order (HOR-9010, HOR-8235, heroBuffs.ts): the buff row over the debuff row. */
  buffs?: BuffView[];
  xp: number;
  xpToNext: number;
  /**
   * The Siege's run level (HOR-8155, siege/boons.ts boonBar): the thin bar under the experience bar, its kills toward
   * the next boon cards. Unset outside a run of The Siege, and the bar is hidden.
   */
  /** `held`: the boons held, each its D2 line at the total (HOR-8740: seen mid-run in the bar's hover). */
  runLevel?: { level: number; kills: number; need: number; held?: string[] };
  /** D2's maximum mana for the hero (mana.ts), which the blue globe prints, always full (HOR-540). */
  maxMana: number;
  /** The Faster Cast Rate her gear's mana makes here, in percent (items.ts gearMana): the globe's hover says it. */
  manaCastRate: number;
  /**
   * With ?mana (HOR-570), the mana in the overdrive pool; without it, Energy Shield's pool's share of maxMana (HOR-2255).
   * The globe drains and refills with it. Unset, it stays full.
   */
  mana?: number;
  level: number;
  time: number;
  /** A Terror tier's time limit (HOR-3409, tierClock.ts), shown beside the clock: "4:12 / 10:00". Unset elsewhere. */
  limit?: number;
  /** The clock in red: the limit's last minute. */
  late?: boolean;
  kills: number;
  gold: number;
  skills: Line[];
  passives: Line[];
  /** The build's skill and passive slots: 6/6, more in a continued run (HOR-375). */
  slots?: { skills: number; passives: number };
  /** D2's unspent stat points (HOR-389): the control panel's New Stats button shows while there are any. */
  statPoints?: number;
  /** Skills, then passives. */
  loadout: LoadoutSlot[];
  /** The skills her gear casts on its own (gearSkills.ts gearCasts, HOR-4539): the strip's last row, restable. */
  gearCasts?: GearCastView[];
  /** Her own class's skills her gear's lines give her (gearSkills.ts treeLines, HOR-9296): lit in the skill tree, the camp's too (HOR-9327). */
  treeLines?: GearCastView[];
  /** Her own class's passives her gear's lines give her (gearSkills.ts treePassives, HOR-9544): lit in the skill tree at their level, all of it gear's. */
  treePassives?: Extract<LoadoutSlot, { kind: 'passive' }>[];
  /** The cards the build has banished (upgrades.ts choiceKey's): the skill tree puts a red X on each (HOR-4139). */
  banished?: ReadonlySet<string>;
  /** D2's monster bar at the top centre: the act boss or an elite (monsterBar.ts), or null to hide it. */
  monster: MonsterBarView | null;
  /** The mercenary's portrait in the top-left corner (HOR-1681, mercPortrait.ts): the run's, or the camp's; null with none. */
  merc?: MercStatus | null;
  /** The summons she has out, for their portraits after his (HOR-3187, petPortraits.ts); none in the camp. */
  pets?: Summon[];
  /** The damage a second under the run's rows (HOR-2583, dpsPanel.ts), while Options' SHOW DAMAGE is on in play; null hides it. */
  damage?: DpsView | null;
  /** The area the hero is in, the top right's first row (HOR-1025), as D2's automap names it. */
  area: string;
  /** The act and the run's difficulty or Terror tier ("Act V · Hell", "Act II · Terror 5"), its second row. */
  act: string;
  /** That row's colour: white, or Hardcore's camp's red (HOR-3538: "Hardcore" under the Rogue Encampment). */
  actColor?: TextColor;
  /** A Terror tier's affixes (HOR-548, terrorAffixes.ts affixNames), a row each under the kills; empty for none. */
  affixes: string[];
  /**
   * The Siege's rows at the top right (HOR-8155), where a tier's affixes stand: "Terror 87" and "88 in 0:42", the first
   * in D2's gold as it rises, a fast act's "+6 tiers" in gold under them a while. Unset outside The Siege.
   */
  tierRows?: { text: string; color: 'white' | 'gold' }[];
  /** A Terror tier's wave (HOR-3067, terrorWaves.ts waveLine), a row under the kills: "Wave 3 of 9 · 212 left"; empty for none. */
  wave?: string;
  /** Charsi's Resurrects the run has left (HOR-2164, meta.ts revivesLine), a row under the kills; empty for none bought. */
  revives?: string;
  /** 0 at the start of the act, 1 when its boss arrives. */
  actProgress: number;
  nextBoss: string;
  /** Where the act's open portal leads ("Act II") while it waits (HOR-409): the bar is then its backstop's time left. */
  portalTo?: string;
  /** D2's potion belt on the control panel (HOR-142), or null without it. */
  belt: Belt | null;
  /** A Terror tier's No Potions in the Belt runs (HOR-1463): the belt is drawn shut. */
  beltShut?: boolean;
  /** The healing potion the belt's potions are where the hero is (HOR-894, belt.ts healingPotion). */
  healing?: HealingPotion;
  /** The healing potion Akara's Healing Potions in the belt are on the run's difficulty (HOR-3298, belt.ts boughtHealing). */
  bought?: HealingPotion;
  /** The mana potion found where she is (belt.ts manaPotion, HOR-5265), its mana by her class's share, for its column's hover. */
  manaPotion?: { name: string; mana: number };
  /**
   * What a skill deals as the hero would cast it now (HOR-222), for the skill hovers' "Damage: X-Y": a skill the build
   * holds at its level, another at its first. Null for one that deals no damage of its own.
   */
  skillDamage?: (id: SkillId) => ShownDamage | null;
  /** What a skill her gear casts deals as the gear casts it (HOR-8761, skillDamage.ts shownGearDamage), for its hover. */
  gearDamage?: (cast: GearCastView) => ShownDamage | null;
  /** Each skill's recharge in seconds as the hero casts it now (HOR-3423, skillDamage.ts shownRecharge), for its hover. */
  skillRecharge?: (id: SkillId) => number | null;
}

export interface LevelUpActions {
  pick: (index: number) => void;
  reroll: () => void;
  skip: () => void;
  banish: (index: number) => void;
  /** A screen that may end with no pick (a re-draft's last hand, HOR-2302): Skip's button is Done, free, and ends it. */
  done?: () => void;
  /**
   * Akara's re-draft (HOR-4139): its bans end with it, but an evolution's, which holds until her next re-draft (HOR-4849).
   * Banish's hint says so.
   */
  redraft?: boolean;
  /** Banish's hint where it holds otherwise: The Siege's boons, banished for the run (siege/boonsView.ts BOON_BANISH_HINT). */
  banishHint?: string;
  /**
   * The Siege's Auto-pick (HOR-8856): `best` the card it takes, `on` whether it takes it (after AUTO_PICK_MS, as though
   * pressed: the pick is logged as any), and `toggle` its button's press, absent where the button doesn't show. `best`
   * below 0 pauses it (Akara's re-draft with no starred card in the hand), and `delayMs` overrides AUTO_PICK_MS.
   */
  auto?: { on: boolean; best: number; toggle?: (on: boolean) => void; delayMs?: number };
  /**
   * The Siege's boon hand (HOR-8726): the boons the run holds, shown in the skill tree's place, since a boon is no skill
   * of the hero's own (siege/boonsView.ts heldBoons). Absent on the hero's own level-ups, which show the tree.
   */
  held?: HeldBoons;
}

/** The boons a run of The Siege holds, as its boon screen lists them (siege/boonsView.ts heldBoons). */
export interface HeldBoons {
  /** Run levels reached. */
  level: number;
  /** Each boon held, in the order it was first picked. */
  rows: HeldBoon[];
}

/** One boon held: its icon, its name in the best colour it was picked in, and its D2 line at the total. */
export interface HeldBoon {
  key: string;
  icon: string;
  title: string;
  line: string;
  rarity: Rarity;
  /** A skill's or passive's: what it does at the levels held, in its hover box (HOR-8937, d2hud.ts heldBoonLines). */
  lent?: ChoiceView['lent'];
}

export interface WareView {
  name: string;
  /** An upgrade's effect; on an item sold to her (HOR-261), whose it goes back to. */
  describe: string;
  /** An upgrade's note in grey under its effect (HOR-528: what Dexterity's critical strike chance reaches). */
  note?: string;
  /** An upgrade's rank bought and its most; gear for sale is 0 of 1. */
  rank: number;
  maxRank: number;
  /**
   * An upgrade at its maximum that sells ranks past it (HOR-380, meta.ts endlessView): how many are bought, the ware's
   * whole bonus and what those past the maximum give (both null before the first), and what the next gives.
   */
  endless?: { extra: number; whole: string | null; total: string | null; next: string };
  cost: number;
  canBuy: boolean;
  /** Why it can't be bought when gold isn't the reason ("You have no room for that"). */
  refusal?: string;
  /** The D2 item it lies in Charsi's store as (meta.ts `ware`, or the item's base), and its inventory art, or null. */
  base: string;
  icon: ItemIcon | null;
  /** Gear for sale (HOR-123): the item itself, and the class it's for (what it can't use reads in red). */
  item?: Item;
  cls?: ClassName;
  /** The level of the hero it's for, which its per-level lines read at (HOR-2151); unset, 1, as a new run's. */
  level?: number;
  /** The item is a white base Charsi imbues into a unique (HOR-380, HOR-5887), not one she sells as it is. */
  imbue?: boolean;
  /** Whether the stash's Uniques tab keeps one of a unique's name (uniquesTab.ts collectionLine, HOR-3143), on its box. */
  collection?: { text: string; kept: boolean };
  /**
   * One of Akara's potions (HOR-3298, akaraWares.ts), not a rank: how many are bought for the next run's belt, and the
   * CSS filter that tints the potion picture standing in for its own (an extraction from before its art).
   */
  potion?: { bought: number; filter?: string };
}

export interface TownActions {
  /** A try is out at Charsi's Forge (HOR-6256): the window stays open till it answers. */
  busy?: () => boolean;
  buy: (index: number) => void;
  leave: () => void;
  /** The plain town card's label for leave (D2's store has its own Cancel). */
  leaveLabel: string;
  /** Whose window it is: Charsi's, or the act's smith by its portal mid-run (HOR-489), on her store's tab and title. */
  vendor: string;
  /**
   * Opened from a run's death or victory screen (HOR-198): Enter or the New Run button starts another run with the
   * same hero and difficulty (`text` says so in its hover box), and Esc alone leaves.
   */
  again?: { start: () => void; text: string };
  /**
   * The character screen (I or C): the stats beside the inventory, back to Charsi's on closing. Missing when the window
   * is the main menu's, her upgrades alone with no hero's gear.
   */
  inventory?: () => void;
  /**
   * What was sold to her (HOR-261): a page of her store to buy it back from, the newest first, in every window of hers
   * (the menu's too, and the act's smith's mid-run, HOR-489).
   */
  sold: { wares: WareView[]; buy: (index: number) => void };
  /**
   * Resurrect (HOR-1687), while the class's mercenary is dead: in an act's smith's window by the portal, and Charsi's
   * after Baal or a tier. His name and price, greyed when the bank can't pay.
   */
  resurrect?: TownResurrect;
  /** What her store says while nothing else is said: the free Imbue a carried Horadric Malus pays for (HOR-2411). */
  note?: string;
  /** Charsi's Forge (HOR-6256): a page of her store, in her windows alone, with a hero. */
  forge?: ForgeActions;
}

/** A trade window's Resurrect line (TownActions.resurrect). */
export interface TownResurrect {
  name: string;
  price: number;
  canPay: boolean;
  run: () => void;
}

/** The hero Charsi's trade window is open for (HOR-129): its character view and gear actions. */
export interface TradeGear {
  view: CharacterView;
  actions: CharacterActions;
  /** Portrait's tab as the window opens; the store by default. */
  startOn?: 'store' | 'inventory';
  /** Her gamble for the hero (HOR-173): the bases on offer, and what the last one bought turned out to be. */
  gamble: { wares: WareView[]; buy: (index: number, all?: boolean) => void; revealed: Item | null; reroll?: () => void };
  /**
   * One panel beside the hero's, as the Rogue Encampment's people each keep theirs (HOR-1130): Charsi's store (and her
   * buy back), Gheed's gamble or the stash chest's stash, with no tabs to the others. Absent, all three, a tab each.
   */
  only?: TradePanel;
  /** The tab to show now, open or not: Charsi's anvil once an item went on it (HOR-6256), on a phone a tab away. */
  focus?: 'store';
  /** Akara's belt refill (QoL suite #7): her Potions page's Refill Belt and Auto-Refill toggle. */
  refill?: StoreActions['refill'];
}

/**
 * The panels a trade window keeps beside the hero's inventory: Akara's (HOR-3298) has her wares on the store's panel, and
 * Charsi's Forge (HOR-6256) D2's anvil on it, over the camp.
 */
export type TradePanel = 'store' | 'gamble' | 'stash' | 'akara' | 'forge';

/** Which of the character screen's panels is open: with the stash, the hint says how an item moves across. */
export type CharacterTab = 'stats' | 'merc' | 'inventory' | 'store' | 'gamble' | 'stash' | 'tree';

/** The mercenary's panel beside the inventory (HOR-1682): him as the panel draws him, and his paper doll. */
export interface MercScreen {
  panel: MercPanelView;
  doll: Omit<DollNodes, 'node'>;
  /** A leaderboard run's merc (HOR-2716): back to her screen, as O, C, his close and a phone's Character tab go. */
  back?: () => void;
}

/**
 * A run's end: its title, and its lines in D2's colours (frontend/), which the plain card shows one under another unless
 * the view gives it a `summary`, a paragraph of its own (Baal's screens). A death's has none (HOR-964): its lines say it.
 */
export interface GameOverView {
  title: string;
  summary?: string;
  /**
   * `parts`, when given, draws the line in several colours (the items taken, each in its rarity's); `gap` sets it a
   * little apart from the line above (a death's run from what killed her); `big` draws it in font30, a victory's result
   * (HOR-3126, endLines.ts).
   */
  lines: { text: string; color: TextColor; parts?: TextPart[]; gap?: boolean; big?: true }[];
  /** Baal's death rather than the hero's: D2's title keeps its own gold. */
  victory: boolean;
  /** The run's damage by source (HOR-2583, frontend/damageTable.ts), under its lines; none for a run that dealt none. */
  damage?: TableLine[];
  /** The run's peak DPS (HOR-9422, damageMeter.ts meterPeak), the table's last row; 0 or none for a run that dealt none. */
  peak?: number;
  /**
   * Ways on in place of the usual three (play again, Charsi's, the menu): Baal's, as the run may go on (HOR-375). `key`
   * says which T and Esc take, as they take Charsi's and the menu's, and R a Terror tier's replay (HOR-2527). Enter takes
   * the first.
   */
  ways?: EndingWay[];
  /** The keys' line under the menu, for `ways`. */
  hint?: string;
  /** The usual third line, where it leads elsewhere than the main menu: the Rogue Encampment's (HOR-1129). */
  menuLine?: string;
  /**
   * A one-time notice over the screen until its OK, in D2's popup (frontend/betaNote.ts withNote): the first kept hero's
   * over Baal's (HOR-532). The plain card goes without: its summary has the line.
   */
  note?: { title: string; text: string };
}

export interface EndingWay {
  label: string;
  run: () => void;
  key?: 'town' | 'menu' | 'again';
}

export interface GameOverActions {
  restart: () => void;
  town: () => void;
  menu: () => void;
  /** What Esc and the third button go back to: the main menu, or the class select without D2's front end. */
  menuLabel: string;
  /** R: a Terror tier's replay (HOR-2527), where its screen has one. */
  again?: () => void;
}

const el = (id: string) => document.getElementById(id)!;

// The character screen's hint on touch screens, in place of index.html's mouse and keyboard one (HOR-181): three lines
// of font6 in D2's hint box held sideways, where the longer wording ran out of it (HOR-1078). A hold uses a quest item
// too (HOR-2426).
const CHARACTER_TOUCH_HINT = 'Tap: pick up or put down · Hold: equip, take off, use';
// With the stash open (HOR-145), where Ctrl-click moves an item across.
const STASH_HINT = 'Click to pick up · Ctrl-click to move across · Right-click to equip';
const STASH_TOUCH_HINT = 'Tap to pick up an item, tap the stash or inventory to put it down';
/** Charsi's Forge's (HOR-6256): an item goes on her anvil, never sold. */
const FORGE_HINT = 'Click to pick up · Shift-click to put on the anvil · Esc to close';
const FORGE_TOUCH_HINT = 'Tap an item, then tap To the anvil';
/** A phone's Sell button at Charsi's Forge (HOR-6256): it puts the item in hand on her anvil. */
const FORGE_PUT = 'To the anvil';

/** The DOM overlay: HUD, plus the level-up, pause, death and shop screens. */
/** The level-up's hint under the cards: "Pick with 1–3 or click", or with the keys the cards are bound to. */
function pickHint() {
  const keys = [0, 1, 2].map(cardKey);
  if (keys.join() === '1,2,3') return 'Pick with 1–3 or click';
  return keys.every(Boolean) ? `Pick with ${keys.join(', ')} or click` : 'Pick with a click';
}


/**
 * The keys in the inventory's corner (HOR-6490, d2hud.ts inventoryKeys), and the essences' counts beside them (HOR-8315):
 * the save's, never an inspected hero's.
 */
function showKeys(d2: D2Hud | null | undefined, view: CharacterView, actions?: CharacterActions) {
  const row = view.inspect ? null : (view.keys ?? null);
  const essences = view.inspect ? null : (view.essences ?? null);
  d2?.inventoryKeys(row, (code) => view.icon(pandemoniumItem(code as PandemoniumCode, code)), essences, (item) => view.icon(item), actions?.liftEssence);
}

export class Hud {
  private clock = el('clock');
  private clockPace = el('clock-pace');
  private paceFill = this.clockPace.querySelector<HTMLElement>('.pace-fill');
  private paceShown = '';
  private area = el('area');
  private act = el('act');
  private hcTag = el('hc-tag');
  private trainingBar = el('training-bar');
  private trainingKey = '';
  private affixes = el('tier-affixes');
  private wave = el('tier-wave');
  private revives = el('revives');
  private hudRoot = el('hud');
  private kills = el('kills');
  private gold = el('gold');
  private skills = el('skills');
  private build = el('build');
  private runInfo = el('run-info');
  private passives = el('passives');
  private boss = el('boss');
  private bossName = el('boss-name');
  private bossFill = el('boss-fill');
  private bossMods = el('boss-mods');
  /** Banners, a chest's haul and overhead messages, in one column so they never overlap (HOR-156). */
  private notices = new Notices(el('notices'), (line, compact) => tag('div', `line ${line.tone}${line.small || compact ? ' small' : ''}`, line.text));
  /**
   * The run's bookkeeping (HOR-7131): what was sold, and a full inventory. Small, in the corner over the mana globe, so
   * the centre column keeps to what the fight needs (elites, finds, the portal).
   */
  private asides = new Notices(el('asides'), (line) => tag('div', `line ${line.tone} small`, line.text));
  private lifeFill = el('life-fill');
  private lifeText = el('life-text');
  private xpFill = el('xp-fill');
  private levelUp = el('level-up');
  private levelUpHint = el('level-up-hint');
  private levelUpSlots = el('level-up-slots');
  private levelUpWhy = el('level-up-why');
  private choices = el('choices');
  private rerollButton = el('reroll') as HTMLButtonElement;
  private skipButton = el('skip') as HTMLButtonElement;
  private banishButton = el('banish') as HTMLButtonElement;
  /** The Siege's Auto-pick (HOR-8856): on the run's first boon hand, and every hand while it's on. */
  private autoPickButton = el('autopick') as HTMLButtonElement;
  /** Each level-up screen shown counts one, so a pending Auto-pick never presses a later screen's card. */
  private levelUpShown = 0;
  private paused = el('paused');
  private gameOver = el('game-over');
  private gameOverTitle = el('game-over-title');
  private gameOverText = el('game-over-text');
  private restart = el('restart');
  private toTown = el('to-town');
  private toMenu = el('to-menu');
  private town = el('town');
  private townTitle = this.town.querySelector('h2');
  private townGold = el('town-gold');
  private wares = el('wares');
  private townClose = el('town-close');
  private townInventory = el('town-inventory');
  private townGamble = el('town-gamble');
  private townSold = el('town-sold');
  private townAgain = el('town-again');
  /** The plain town card's page: Charsi's wares, with a hero her gamble (HOR-173), or what was sold to her (HOR-261). */
  private townPage: 'store' | 'gamble' | 'sold' = 'store';
  private character = el('character');
  /** The camp's waypoint panel (HOR-1131, waypointPanel.ts). */
  private waypoint = el('waypoint');
  /** The camp's leaderboard (HOR-2716, leaderboardPanel.ts): D2's ladder window in the middle of the screen. */
  private leaderboard = el('leaderboard');
  private charStats = el('char-stats');
  private storePanel = el('store-panel');
  private gamblePanel = el('gamble-panel');
  private stashPanel = el('stash-panel');
  private stash = el('stash');
  private stashTabs = el('stash-tabs');
  private paperdoll = el('paperdoll');
  /** The mercenary's panel and his slots in it (HOR-1682). */
  private mercPanel = el('merc-panel');
  /** A leaderboard run's hero and her mercenary (HOR-2716): what her screen's tabs swap to, set as each is drawn. */
  private inspectSwap: { merc: (() => void) | null; back: (() => void) | null } | null = null;
  private mercDoll = el('merc-doll');
  /**
   * Each hero's Charms window (HOR-1367) and its grid: in the paper doll's place over the inventory's grid while it's
   * open, which this session remembers from one opening of the character screen to the next. `charmsHere` while the
   * screen shows the hero's own inventory (not his panel's, nor a trade window's), where the window and its buttons go.
   */
  private charmGrid = el('charms');
  private charmsOpen = false;
  private charmsHere = false;
  /** Whose Charms window the grid was last drawn with (showCharacter): a hero switch leaves it the hero left's (HOR-5451). */
  private charmsHero: ClassName | null = null;
  private inventory = el('inventory');
  private tooltip = el('tooltip');
  private charClose = el('char-close');
  private dropHeld = el('drop-held');
  private sellHeld = el('sell-held');
  private moveHeld = el('move-held');
  private touchPause = el('touch-pause');
  private touchCharacter = el('touch-character');
  /** The Quest Log's touch button (HOR-1637): D2's interface only, as the log is. */
  private touchQuests = el('touch-quests');
  /** Weapon swap's I / II on a touch screen (HOR-5670): shown once set II holds something. */
  private touchSwap = el('touch-swap');
  /** D2's Quest Log (HOR-1637, questLogPanel.ts). */
  private questLog = el('quest-log');
  private charHint = this.character.querySelector<HTMLElement>('.hint');
  private charHintText = TOUCH ? CHARACTER_TOUCH_HINT : (this.charHint?.textContent ?? '');
  /** The hint for equipping, for when the stash closes again. */
  private equipHint = this.charHintText;
  private charHintTimer = 0;

  /** Keys go to whichever screen is open, from the moment it opened (HOR-1399). */
  private keys = new KeyRoute();
  private lineCache = new Map<HTMLElement, string>();
  /** D2's own interface, once useD2Ui() has the extracted art. */
  private d2: D2Hud | null = null;
  /** The level-up's grace: nothing picks a card for its first 1.2 s (HOR-3652, keyRoute.ts). */
  private grace = new CardGrace();

  constructor() {
    // Before useD2Ui prints it in D2's font.
    if (this.charHint) this.charHint.textContent = this.charHintText;
    addEventListener('keydown', (e) => this.keys.key(e));
    // Capture phase, ahead of the canvas taking the pointer to walk.
    addEventListener('pointerdown', () => this.grace.press(), true);
  }

  /** The cards just drawn take nothing for the grace, and fade in over it (CardGrace). */
  private guardClicks() {
    this.grace.open();
    this.levelUp.classList.remove('grace');
    // Again from the start on a redraw: a reflow between restarts the animation.
    void this.levelUp.offsetWidth;
    this.levelUp.classList.add('grace');
  }

  /** `action` as a click handler that ignores clicks from presses that began in the grace. */
  private onFreshClick<A extends unknown[]>(action: (...args: A) => void) {
    return (...args: A) => {
      if (this.grace.click()) action(...args);
    };
  }

  /** Switches to D2's control panel, panels and fonts (public/d2/ui); without it the CSS interface stays. */
  useD2Ui(ui: UiArt) {
    const d2 = new D2Hud(ui);
    this.d2 = d2;
    this.touchQuests.classList.remove('hidden');
    this.notices.setDraw((line, compact) => d2.noticeLine(line, compact));
    this.asides.setDraw((line) => d2.asideLine(line));
    // The hint says what a click does, and with the stash open how an item moves across.
    // The Charms window (HOR-1367) on the Quest Log's panel art once the Town part is read; its buttons.
    void loadQuestLogArt().then((art) => art && d2.useCharmsPanel(art.background));
    d2.onCharms = (open) => this.showCharms(open);
    this.d2.onCharacterTab = (tab) => {
      // A phone's Mercenary and Character tabs on a leaderboard run's hero (HOR-2716): his panel and hers.
      if (tab === 'merc') this.inspectSwap?.merc?.();
      if (tab === 'stats') this.inspectSwap?.back?.();
      // No hint in the inventory's corner on the hero's own screen (HOR-1367, the owner's), only a refusal's line; but
      // upright on a phone, where it's under the panel, and in a trade window (Shift-click to sell, Ctrl-click to move
      // across).
      const own = !this.character.classList.contains('trading') && !isPortrait();
      const forging = this.character.classList.contains('forging');
      this.charHintText = tab === 'stash' ? (TOUCH ? STASH_TOUCH_HINT : STASH_HINT) : forging ? (TOUCH ? FORGE_TOUCH_HINT : FORGE_HINT) : own ? '' : this.equipHint;
      clearTimeout(this.charHintTimer);
      this.setCharHint(this.charHintText, false);
    };
  }

  /** D2's skill tree for `kit`'s class, read-only, and the build's slots beside it (HOR-1091); again to close. */
  toggleSkills(kit: Kit) {
    this.d2?.togglePopup(kit);
  }

  /**
   * A Book of Skill read (HOR-1636): D2's skill tree on `kit`'s tabs, a tab clicked twice taken (d2hud.ts chooseTree);
   * `refuse` for a tree another Book has.
   */
  chooseTree(kit: Kit, taken: number[], pick: (page: number) => void, refuse: () => void) {
    this.d2?.chooseTree(kit, taken, pick, refuse);
  }

  /** The Book's line on its tree (d2hud.ts treeLine, HOR-2578): what to do, or `refused` why a tab wasn't taken. */
  treeLine(text: string, refused = false) {
    this.d2?.treeLine(text, refused);
  }

  /** The character screen's stats in view (a Tome's "+", HOR-2578): portrait's Character tab; a wide screen shows them anyway. */
  showStats() {
    this.d2?.character('stats');
  }

  /** Whether D2's skill tree panel can be shown: only on D2's own interface. */
  get hasSkillTree() {
    return !!this.d2;
  }

  /** Closes the character screen as its close button does (a Book of Skill opens the skill tree in its place). */
  closeCharacter() {
    if (!this.character.classList.contains('hidden')) this.charClose.click();
  }

  /**
   * Shuts the character screen, the hireling's panel and any trade window as their own close buttons do (HOR-8710): one
   * shut back into a trade window (the inventory opened from it) shuts that too. A run starts with none of the camp's.
   */
  closeScreens() {
    for (let i = 0; i < 3; i++) {
      if (!this.character.classList.contains('hidden')) this.charClose.click();
      else if (!this.town.classList.contains('hidden')) this.townClose.click();
      else return;
    }
  }

  /** Whether the skill tree is open; the run holds while it is. */
  get skillsOpen() {
    return this.d2?.skillsOpen ?? false;
  }

  update(s: HudState) {
    setText(this.clock, s.limit ? `${formatTime(s.time)} / ${formatTime(s.limit)}` : formatTime(s.time));
    // With its limit it's twice as wide: a phone held upright draws it smaller (style.css #clock.limited, HOR-8682).
    this.clock.classList.toggle('limited', !!s.limit);
    this.clock.classList.toggle('late', !!s.late);
    this.updateClockPace(s);
    document.body.classList.toggle('hardcore-run', !!s.hardcore && !s.camp);
    // D2's HUD prints the top right's rows in its own font (d2hud.ts).
    if (!this.d2) {
      setText(this.area, s.area);
      setText(this.act, s.act);
      const hardcore = !!s.hardcore && !s.camp;
      this.hcTag.classList.toggle('hidden', !hardcore);
      setText(this.hcTag, hardcore ? tr('HARDCORE') : '');
      setText(this.affixes, [...(s.tierRows ?? []).map((r) => r.text), ...s.affixes].join('\n'));
      setText(this.kills, `${wholeNumber(s.kills)} kills`);
      setText(this.wave, s.wave ?? '');
      setText(this.revives, s.revives ?? '');
      setText(this.gold, `${wholeNumber(s.gold)} gold`);
    }
    this.hudRoot.classList.toggle('has-affixes', s.affixes.length > 0 || !!s.tierRows?.length);
    setText(this.lifeText, lifeText(s.life, s.maxLife));
    this.lifeFill.style.height = `${(100 * Math.max(0, s.life)) / s.maxLife}%`;
    this.lifeFill.classList.toggle('poisoned', !!s.poisoned);
    this.xpFill.style.width = `${(100 * s.xp) / s.xpToNext}%`;
    // Each list under its slots taken (HOR-352), as the level-up screen counts them.
    this.setLines(this.skills, [{ text: `Skills ${s.skills.length}/${s.slots?.skills ?? MAX_SKILLS}`, rarity: 'normal' }, ...s.skills]);
    this.setLines(this.passives, [{ text: `Passives ${s.passives.length}/${s.slots?.passives ?? MAX_PASSIVES}`, rarity: 'normal' }, ...s.passives]);

    this.boss.classList.toggle('hidden', !s.monster);
    if (s.monster) {
      setText(this.bossName, s.monster.name);
      this.boss.classList.toggle('champion', s.monster.rank === 'champion');
      // The D2 look draws its own lines there (d2hud.ts monsterLines).
      if (!this.d2) setText(this.bossMods, [s.monster.traits, s.monster.immunities.map((line) => line.text).join(' ')].filter(Boolean).join('\n'));
      this.bossFill.style.width = `${100 * s.monster.fraction}%`;
    }
    if (!this.d2) this.updatePlainTrainingBar(s);
    this.d2?.update(s);
  }

  /** The Terror clock's pace bar (QoL suite #3), under the clock while a tier's 10:00 limit runs. */
  private updateClockPace(s: HudState) {
    const show = s.limit === TIER_TIME_LIMIT;
    this.clockPace.classList.toggle('hidden', !show);
    if (s.limit !== TIER_TIME_LIMIT) return;
    if (this.paceFill) this.paceFill.style.width = `${Math.min(100, (s.time / s.limit) * 100)}%`;
    const pace = paceClass(s.time);
    if (this.paceShown !== pace) {
      this.paceShown = pace;
      for (const name of ['pace-3', 'pace-2', 'pace-1', 'pace-late']) this.clockPace.classList.toggle(name, name === pace);
    }
  }

  /** The plain HUD's training bar: the same two D2-styled stone buttons, without the extracted art. */
  private updatePlainTrainingBar(s: HudState) {
    const training = s.training ?? null;
    this.trainingBar.classList.toggle('hidden', !training);
    if (!training) {
      if (this.trainingKey) {
        this.trainingKey = '';
        this.trainingBar.replaceChildren();
      }
      return;
    }
    if (this.trainingKey === training.immunity) return;
    this.trainingKey = training.immunity;
    const button = (label: string, action: () => void) => {
      const node = document.createElement('button');
      node.type = 'button';
      node.className = 'training-button';
      node.textContent = tr(label);
      node.onclick = action;
      return node;
    };
    const immunity = button(`${tr('Immunity')}: ${tr(training.immunity)}`, () => training.cycle());
    const reset = button('Reset DPS', () => training.reset());
    this.trainingBar.replaceChildren(immunity, reset);
  }

  /** The run's gold arriving in the bank's gold box on the inventory panel, `total` with it (HOR-411, goldDeposit.ts). */
  goldArrives(amount: number, total: number) {
    this.d2?.goldArrives(amount, total);
  }

  banner(text: string, rarity: Rarity = 'unique', options: NoticeOptions = {}) {
    this.notices.push([{ text, tone: rarity }], options);
  }

  /** A line of the run's bookkeeping (a sale, a full inventory): small, in the corner over the mana globe (HOR-7131). */
  note(text: string, options: NoticeOptions = {}) {
    this.asides.push([{ text, tone: 'normal', small: true }], options);
  }

  /** A banner of several lines at once (online play's lost connection and what it means in Hardcore, HOR-7092). */
  bannerLines(texts: string[], rarity: Rarity = 'unique', options: NoticeOptions = {}) {
    this.notices.push(
      texts.map((text) => ({ text, tone: rarity })),
      options,
    );
  }

  /** A banner of several lines, each in its own colour (the Christmas tree's line and the item it gives, HOR-9090). */
  bannerTones(lines: { text: string; rarity: Rarity; small?: boolean }[], options: NoticeOptions = {}) {
    this.notices.push(
      lines.map(({ text, rarity, small }) => ({ text, tone: rarity, ...(small && { small }) })),
      options,
    );
  }

  /**
   * Points a new player to the inventory (HOR-413, inventoryHint.ts): one line naming its key, or on a touch screen, with
   * no key, a few gold pulses of the Character button. Nothing stops or covers the run.
   */
  hintInventory() {
    if (TOUCH) this.touchCharacter.classList.add('hinted');
    else this.notices.push([{ text: inventoryHint(tr), tone: 'normal' }], { key: 'inventory-hint', ms: 6000 });
  }

  /** The inventory is open: the Character button stops pulsing. */
  inventoryFound() {
    this.touchCharacter.classList.remove('hinted');
  }

  /** What D2 prints over the hero's head (a shrine's message), at the foot of the column just above it. */
  overhead(text: string) {
    this.notices.push([{ text, tone: 'overhead' }], { ms: 3000 });
  }

  /**
   * Takes the banners and a chest's haul down early: the act's title card is coming up where they show (HOR-132), and
   * what they said is from the act before.
   */
  clearNotices() {
    this.notices.clear();
    this.asides.clear();
  }

  /**
   * The HUD's panels over the field's top (HOR-9240): the build's skill grid, the clock, the run's rows at the top right
   * and a boss's bar, each as it stands on the page (client pixels), none hidden or empty. What a name in the world
   * keeps clear of: an endgame level's portals' names (exitPortals.ts clearOf).
   */
  topPanels(): { left: number; top: number; right: number; bottom: number }[] {
    return [this.build, this.clock, this.runInfo, this.boss]
      .map((panel) => panel.getBoundingClientRect())
      .filter((box) => box.width > 0 && box.height > 0)
      .map(({ left, top, right, bottom }) => ({ left, top, right, bottom }));
  }

  /** Once the act boss is down, the column keeps clear of its portal and loot by the hero (notices.ts); null after. */
  noticesClearOf(side: ClearOf | null) {
    this.notices.clearOf(side);
  }

  /** The act's title card owns the centre while it shows: the column stands under it (HOR-156). */
  actCardUp(card: HTMLElement) {
    this.notices.cardUp(card);
  }

  actCardDown() {
    this.notices.cardDown();
  }

  /** The level-up screen closed with no pick (a re-draft whose banishes left it nothing to offer, HOR-2301). */
  closeLevelUp() {
    this.close(this.levelUp);
  }

  /**
   * The level-up screen: `views` the cards, `status` the build's slots over them and why attributes are on offer when
   * they are (HOR-352).
   */
  showLevelUp(views: ChoiceView[], counts: { kit: Kit; rerolls: number; skips: number; banishes: number }, actions: LevelUpActions, status?: OfferStatus) {
    let banishing = false;
    const setBanishing = (on: boolean) => {
      banishing = on;
      this.levelUp.classList.toggle('banishing', on);
      const banishHint = actions.banishHint ?? (actions.redraft ? 'Pick a card to banish it: an evolution until your next re-draft, any other for this re-draft' : 'Pick a card to banish it until this run ends or goes on past Baal');
      this.levelUpHint.textContent = on ? banishHint : TOUCH ? 'Tap a card to pick it' : pickHint();
    };
    const choose = (i: number) => {
      if (banishing) return actions.banish(i);
      this.close(this.levelUp);
      actions.pick(i);
    };
    const reroll = () => {
      if (counts.rerolls > 0) actions.reroll();
    };
    const skip = () => {
      if (actions.done) {
        this.close(this.levelUp);
        return actions.done();
      }
      if (counts.skips === 0) return;
      this.close(this.levelUp);
      actions.skip();
    };
    const toggleBanish = () => {
      if (counts.banishes > 0) setBanishing(!banishing);
    };
    // A reroll or banish redraws the choices: those get their own grace too.
    this.guardClicks();
    const click = <A extends unknown[]>(action: (...args: A) => void) => this.onFreshClick(action);

    const wish = loadWishlist(counts.kit.id);
    this.choices.replaceChildren(
      ...views.map((view, i) => {
        const button = document.createElement('button');
        button.className = 'choice';
        button.append(
          tag('span', 'key', cardKey(i)),
          tag('strong', view.rarity, view.title),
          tag('em', '', view.subtitle),
          tag('span', '', view.text),
        );
        if (view.caveat) button.append(tag('span', 'caveat', view.caveat));
        if (view.synergy?.length) button.append(tag('span', 'synergy', view.synergy[0]));
        for (const line of [view.evolution, ...(view.alsoEvolves ?? [])]) if (line) button.append(evolutionTag(line));
        if (view.hint) button.append(tag('span', 'evolves', view.hint));
        const badges = plainChoiceBadges(view, wish);
        if (badges) {
          button.append(badges);
          button.classList.add('has-badges');
        }
        // One that readies an evolution wears gold, as the evolutions do (HOR-352).
        button.classList.toggle('evolves', [view.evolution, ...(view.alsoEvolves ?? [])].some((line) => line?.ready));
        button.onclick = click(() => choose(i));
        return button;
      }),
    );
    this.levelUpSlots.replaceChildren(...(status ? [slotPips('skill', status.skills.length, status.slots.skills), slotPips('passive', status.passives.length, status.slots.passives)] : []));
    this.levelUpSlots.classList.toggle('complete', !!status?.complete);
    this.levelUpWhy.classList.toggle('hidden', !status?.why.length);
    this.levelUpWhy.classList.toggle('complete', !!status?.complete && !status.capped);
    this.levelUpWhy.textContent = status?.why[0] ?? '';
    this.d2?.levelUp(this.choices, views, click(choose), counts.kit, status, actions.held);
    // No keys on a touch screen (HOR-1082), and a portrait phone has room for the three side by side only without them.
    const keyless = TOUCH || isPortrait();
    // Each names its key on Options' KEYBOARD (HOR-5672), or none while it has none.
    const named = (label: string, action: 'reroll' | 'skip' | 'banish') => (keyOf(action) ? keyLabel(label, keyOf(action)!, keyless) : label);
    setButton(this.rerollButton, `${named('Reroll', 'reroll')} · ${counts.rerolls}`, counts.rerolls > 0, click(reroll));
    if (actions.done) setButton(this.skipButton, named('Done', 'skip'), true, click(skip));
    else setButton(this.skipButton, `${named('Skip', 'skip')} · ${counts.skips}`, counts.skips > 0, click(skip));
    setButton(this.banishButton, `${named('Banish', 'banish')} · ${counts.banishes}`, counts.banishes > 0, click(toggleBanish));
    setBanishing(false);
    // The Siege's Auto-pick (HOR-8856): on, its card is taken after a moment, as though pressed (the pick logged as any),
    // never on a screen shown after this one or closed since.
    const shown = ++this.levelUpShown;
    const auto = actions.auto;
    let autoOn = !!auto?.on;
    let autoTimer = 0;
    const clearAuto = () => {
      if (autoTimer) {
        window.clearTimeout(autoTimer);
        autoTimer = 0;
      }
    };
    const arm = () => {
      clearAuto();
      if (!auto || !autoOn || auto.best < 0) return;
      autoTimer = window.setTimeout(() => {
        autoTimer = 0;
        if (!autoOn || shown !== this.levelUpShown || this.levelUp.classList.contains('hidden')) return;
        if (auto.best < 0) return;
        this.close(this.levelUp);
        actions.pick(auto.best);
      }, auto.delayMs ?? AUTO_PICK_MS);
    };
    const autoLabel = () => (autoOn ? AUTO_PICK_ON : AUTO_PICK_OFF);
    this.autoPickButton.classList.toggle('hidden', !auto?.toggle);
    setButton(this.autoPickButton, autoLabel(), !!auto?.toggle, click(() => {
      if (!auto?.toggle) return;
      autoOn = !autoOn;
      auto.toggle(autoOn);
      this.autoPickButton.textContent = autoLabel();
      if (autoOn) arm();
      else clearAuto();
    }));
    if (autoOn) arm();

    this.open(this.levelUp, (e) => {
      if (!this.grace.key()) return;
      const index = pickOf(e);
      if (index >= 0 && index < views.length) choose(index);
      else if (isKey(e, 'reroll')) reroll();
      else if (isKey(e, 'skip')) skip();
      else if (isKey(e, 'banish')) toggleBanish();
      else return;
      e.preventDefault();
    });
    // The D2 cards in as much detail as fits their column, now that it shows (HOR-188).
    this.d2?.fitChoices();
  }

  /** A chest's haul, listed in the column for a few seconds while the run goes on. */
  chestToast(lines: ChestLine[]) {
    this.notices.push(
      lines.map((line): NoticeLine => ({ text: line.text, tone: line.rarity, small: true })),
      { ms: 4000 },
    );
  }

  /**
   * What opens the run's screens without a key: on touch screens the Pause and Character buttons, Esc's and C's, and
   * with D2's interface its mini panel (HOR-198), whose Skill Tree is T's skill list.
   */
  bindPanels(actions: MiniPanelActions) {
    this.touchPause.onclick = actions.menu;
    this.touchCharacter.onclick = actions.character;
    this.touchQuests.onclick = actions.quests;
    this.d2?.bindMiniPanel(actions);
  }

  /** What a right-click or a long press on a held skill's slot does: rests it, or takes it up again (HOR-373). */
  bindRest(toggle: (id: SkillId, gear: boolean) => void) {
    this.d2?.bindRest(toggle);
  }

  /** Skill modifiers in the skill window (HOR-2581, d2hud.ts ModHandlers). */
  bindMods(handlers: ModHandlers) {
    this.d2?.bindMods(handlers);
  }

  /** The held skill the pad has picked to rest (HOR-511), framed on the strip; null for none. */
  pickSkill(id: SkillId | null) {
    this.d2?.pickSlot(id);
  }

  /** What a click or tap on a belt slot does (drink from that column), and the potions' inventory art for the slots. */
  bindBelt(drink: (column: number) => void, icons: Partial<Record<FloorPickup, ItemIcon>>) {
    this.d2?.bindBelt(drink, icons);
  }

  /**
   * The plain pause card, as D2's Esc menu without its art (frontend/ draws D2's own): Options with the volumes and
   * mute, Save and exit game, Return to game. Esc goes back from Options, then returns to the game. `saved` says what
   * Save and Exit keeps (HOR-529, Game.saveNote).
   */
  /**
   * The plain pause card's Save and exit game asks too (HOR-2313), without D2's popup: its button says to press it again,
   * and the second press leaves. Return to game, Esc or P go back as ever.
   */
  confirmExit(actions: { exit: () => void; resume: () => void }) {
    const button = el('pause-exit');
    setText(button, 'Press again to exit');
    button.onclick = actions.exit;
  }

  showPause(actions: { exit: () => void; resume: () => void }, saved: string | null = null) {
    const menu = this.paused.querySelector<HTMLElement>('.pause-menu');
    const options = this.paused.querySelector<HTMLElement>('.pause-options');
    const sfx = el('option-sfx') as HTMLInputElement;
    const music = el('option-music') as HTMLInputElement;
    const mute = el('option-mute') as HTMLInputElement;
    const auto = el('option-auto-stats') as HTMLInputElement;
    const showOptions = (on: boolean) => {
      menu?.classList.toggle('hidden', on);
      options?.classList.toggle('hidden', !on);
      const settings = audioSettings();
      sfx.value = String(settings.sfx);
      music.value = String(settings.music);
      mute.checked = settings.muted;
      auto.checked = autoStats();
    };
    el('pause-options').onclick = () => showOptions(true);
    el('options-back').onclick = () => showOptions(false);
    // Save and Exit asks first (HOR-2313, Game.saveAndExit): the second press leaves (confirmExit).
    setText(el('pause-exit'), 'Save and exit game');
    el('pause-exit').onclick = actions.exit;
    el('pause-resume').onclick = actions.resume;
    const note = el('pause-saved');
    note.textContent = saved ?? '';
    note.classList.toggle('hidden', !saved);
    sfx.oninput = () => setVolumes({ sfx: Number(sfx.value) });
    music.oninput = () => setVolumes({ music: Number(music.value) });
    mute.onchange = () => setMuted(mute.checked);
    auto.onchange = () => setAutoStats(auto.checked);
    showOptions(false);
    this.open(this.paused, (e) => {
      if (e.code !== 'Escape' && !isKey(e, 'menu')) return;
      e.preventDefault();
      if (!options || options.classList.contains('hidden')) actions.resume();
      else showOptions(false);
    });
  }

  /** The plain cards' REPORT buttons (HOR-510), on the pause card and the death and victory card. */
  /** On a touch screen, a tap on the run's clock (HOR-2583): the HUD's damage a second, stepped as L steps it. */
  /**
   * Weapon swap (HOR-5670): the touch screen's I / II toggle and the inventory's I / II tabs put on the other set
   * (`swap`); the control panel's I / II in a run (HOR-9423) is pressed as W is (`press`).
   */
  bindSwap(swap: () => void, press: () => void) {
    this.touchSwap.onclick = swap;
    if (this.d2) {
      this.d2.onWeaponSwap = swap;
      this.d2.onHudSwap = press;
    }
  }

  /**
   * The hero's weapon set (HOR-5670): `set` lit on the inventory's tabs, the touch toggle and, with a mouse, the control
   * panel's I / II (HOR-8794); those two show only while set II holds something (`two`), so a player who never uses it
   * sees nothing new.
   */
  weaponSet(set: 1 | 2, two: boolean) {
    this.touchSwap.classList.toggle('hidden', !two);
    this.touchSwap.classList.toggle('second', set === 2);
    this.touchSwap.textContent = set === 2 ? 'II' : 'I';
    this.touchSwap.setAttribute('aria-label', set === 2 ? 'Weapon set II' : 'Weapon set I');
    this.d2?.weaponTabs(set);
    this.d2?.hudWeaponSet(set, two);
  }

  bindClockTap(tap: () => void) {
    if (!TOUCH) return;
    this.clock.classList.add('tap');
    this.clock.addEventListener('click', tap);
  }

  /**
   * D2's bitmap fonts for a screen of its own over the run (craftView.ts, HOR-8682: Tools of the Trade's pick was in the
   * browser's serif); null without D2's interface, where it's plain text.
   */
  d2Printer(): CraftPrinter | null {
    const d2 = this.d2;
    return d2 ? (text, font, color, maxWidth) => d2.canvas(text, font, color, { maxWidth, balance: true }) : null;
  }

  bindReport(open: () => void) {
    el('pause-report').onclick = open;
    el('game-over-report').onclick = open;
  }

  hidePause() {
    if (!this.paused.classList.contains('hidden')) this.close(this.paused);
  }

  showGameOver(view: GameOverView, actions: GameOverActions) {
    // Baal's ways on (HOR-375) on the plain card's three buttons: the first, Charsi's, and the last.
    if (view.ways) {
      const way = (key?: EndingWay['key']) => view.ways!.find((w) => w.key === key);
      const first = view.ways[0];
      actions = { ...actions, restart: first.run, town: way('town')?.run ?? actions.town, menu: way('menu')?.run ?? actions.menu, again: way('again')?.run, menuLabel: way('menu')?.label ?? actions.menuLabel };
      this.restart.textContent = first.label;
    }
    this.gameOverTitle.textContent = view.title;
    if (view.summary !== undefined) this.gameOverText.textContent = view.summary;
    // Each line on its own, read in order (a screen reader's too).
    else
      this.gameOverText.replaceChildren(
        ...view.lines.map((line) => {
          const node = tag('span', 'line', line.text);
          node.classList.toggle('gap', !!line.gap);
          node.classList.toggle('big', !!line.big);
          return node;
        }),
      );
    this.toMenu.textContent = `${actions.menuLabel} (Esc)`;
    const go = (action: () => void) => () => {
      this.close(this.gameOver);
      action();
    };
    this.restart.onclick = go(actions.restart);
    this.toTown.onclick = go(actions.town);
    this.toMenu.onclick = go(actions.menu);
    this.open(this.gameOver, (e) => {
      if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') go(actions.restart)();
      else if (e.code === 'KeyT') go(actions.town)();
      else if (e.code === 'KeyR' && actions.again) go(actions.again)();
      else if (e.code === 'Escape') go(actions.menu)();
      else return;
      e.preventDefault();
    });
  }

  /**
   * Charsi's wares. With D2's store art it's her trade window: the store panel beside the hero's inventory, where gear
   * is equipped and sold as on the character screen, or (no hero: the main menu's) the store panel alone. Otherwise
   * the plain card, the hero's inventory a button away and her gamble (HOR-173) a page away.
   */
  showTown(gold: number, wares: WareView[], actions: TownActions, gear: TradeGear | null) {
    const store = this.d2?.store;
    if (store) return this.showTrade(gold, wares, actions, gear, store);
    // Akara's (HOR-3298) is her potions, her caster weapons and Charsi's buy back: no gamble.
    const akara = gear?.only === 'akara';
    const gamble = akara ? null : (gear?.gamble ?? null);
    // Gheed's (HOR-1130) is his gamble alone.
    if (gear?.only === 'gamble') this.townPage = 'gamble';
    if (akara) this.townPage = 'store';
    if (this.townPage === 'gamble' && !gamble) this.townPage = 'store';
    const gambling = this.townPage === 'gamble' ? gamble : null;
    const selling = this.townPage === 'sold' ? actions.sold : null;
    const title = gambling ? 'Gamble' : selling ? 'Buy Back' : `${actions.vendor}'s Wares`;
    if (this.townTitle) this.townTitle.textContent = gear ? `${title} · ${gear.view.className}` : title;
    // What she keeps of what's sold, and for how long (meta.ts sellTo).
    this.townGold.textContent = selling
      ? `You have ${wholeNumber(gold)} gold · What a hero sells stays here until that hero's next run`
      : `You have ${wholeNumber(gold)} gold`;
    const page = gambling ?? selling;
    const buy = page?.buy ?? actions.buy;
    const shown = page?.wares ?? wares;
    // Resurrect (HOR-1687) heads her store's page while the mercenary is dead.
    const raise = !page && actions.resurrect;
    const note = !page && actions.note;
    this.wares.replaceChildren(
      ...(raise ? [resurrectRow(raise)] : []),
      // The free Imbue a carried Horadric Malus pays for (HOR-2411), over her wares.
      ...(note ? [tag('p', 'hint unique', note)] : []),
      // What the last gamble turned out to be: D2's trade window shows it in the inventory beside, a button away here.
      ...(gambling?.revealed ? [revealedRow(gambling.revealed, gear?.view.cls, gear?.view.level)] : []),
      // Its Reroll (HOR-2351), free, over the bases.
      ...(gambling?.reroll ? [rerollRow(gambling.reroll)] : []),
      ...(selling && shown.length === 0 ? [tag('p', 'hint', 'Nothing sold to buy back')] : []),
      ...shown.map((ware, i) => {
        const button = document.createElement('button');
        button.className = 'ware';
        if (ware.item) {
          // Gear for sale: D2's item box (name in its rarity's colour, the base under a rare, its mods) and the price;
          // an item sold to her, whose it goes back to (HOR-261).
          button.classList.add('ware-gear');
          button.append(
            ...itemBox(ware.item, ware.cls, ware.level, ware.collection),
            ...(ware.describe ? [tag('em', ware.imbue ? 'unique' : '', ware.describe)] : []),
            tag('span', ware.canBuy ? 'rare' : '', ware.refusal ?? `${wholeNumber(ware.cost)} gold`),
          );
        } else if (ware.potion) {
          // One of Akara's potions (HOR-3298): its name, what it does, and its price or why it can't be bought.
          button.append(
            tag('strong', '', ware.name),
            ...ware.describe.split('\n').map((line) => tag('span', '', line)),
            ...(ware.note ? ware.note.split('\n').map((line) => tag('em', '', line)) : []),
            tag('span', ware.canBuy ? 'rare' : '', ware.refusal ?? `${wholeNumber(ware.cost)} gold`),
          );
        } else {
          const maxed = rankMaxed(ware);
          const endless = endlessLines(ware);
          button.append(
            tag('strong', 'unique', ware.name),
            tag('em', '', `Rank ${rankText(ware)}`),
            ...(endless.whole.length ? [tag('em', '', 'In all'), ...endless.whole.map((line) => tag('span', '', line))] : []),
            ...ware.describe.split('\n').map((line) => tag('span', '', line)),
            ...(ware.note ? [tag('em', '', ware.note)] : []),
            ...(endless.total.length ? [tag('em', '', `Past rank ${ware.maxRank}`), ...endless.total.map((line) => tag('span', '', line))] : []),
            ...(endless.next.length ? [tag('em', '', 'Next rank'), ...endless.next.map((line) => tag('span', '', line))] : []),
            tag('span', ware.canBuy ? 'rare' : '', maxed ? 'Maxed' : (ware.refusal ?? `${wholeNumber(ware.cost)} gold`)),
          );
        }
        button.disabled = !ware.canBuy;
        // Not the tap that opened her card (HOR-2625, tapGuard.ts).
        const mine = pressedHere(button);
        // A gamble Shift- or Ctrl-clicked gambles till the bag is full (HOR-8452).
        button.onclick = (e) => mine(e) && buy(i, !!gambling && (e.shiftKey || e.ctrlKey || e.metaKey));
        return button;
      }),
    );
    const leave = () => {
      this.townPage = 'store';
      this.close(this.town);
      actions.leave();
    };
    const toInventory = actions.inventory;
    const inventory = () => {
      if (!toInventory) return;
      this.close(this.town);
      toInventory();
    };
    // Her gamble is a page of the card, as it's a tab of D2's trade window (only a hero can gamble), and so is what was
    // sold to her, as it's a page of her store (HOR-261).
    const turn = (to: 'gamble' | 'sold') => {
      this.townPage = this.townPage === to ? 'store' : to;
      this.showTown(gold, wares, actions, gear);
    };
    this.townClose.textContent = actions.leaveLabel;
    this.townClose.onclick = leave;
    this.townInventory.classList.toggle('hidden', !toInventory);
    this.townInventory.onclick = inventory;
    this.townGamble.classList.toggle('hidden', !gamble);
    this.townGamble.textContent = gambling ? `${actions.vendor}'s wares (G)` : 'Gamble (G)';
    this.townGamble.onclick = () => turn('gamble');
    this.townSold.textContent = selling ? `${actions.vendor}'s wares (B)` : 'Buy back (B)';
    this.townSold.onclick = () => turn('sold');
    const again = actions.again;
    const start = () => {
      if (!again) return;
      this.townPage = 'store';
      this.close(this.town);
      again.start();
    };
    this.townAgain.classList.toggle('hidden', !again);
    this.townAgain.onclick = start;
    this.open(this.town, (e) => {
      if ((e.code === 'Enter' || e.code === 'NumpadEnter') && again) start();
      else if (e.code === 'Enter' || e.code === 'Escape' || clearsScreen(e)) leave();
      else if ((isKey(e, 'inventory') || isKey(e, 'character')) && toInventory) inventory();
      else if (e.code === 'KeyG' && gamble) turn('gamble');
      else if (e.code === 'KeyB') turn('sold');
      else return;
      e.preventDefault();
    });
  }

  /**
   * D2's trade window: the character screen with Charsi's store panel in place of the stats, titled with the hero's
   * class (HOR-129), her gamble (HOR-173) and the stash a tab away. Without a hero (the main menu's), her store panel
   * alone, with the gold on it.
   */
  private showTrade(gold: number, wares: WareView[], actions: TownActions, gear: TradeGear | null, store: NonNullable<D2Hud['store']>) {
    const opening = this.character.classList.contains('hidden');
    const only = gear?.only ?? null;
    // No Charms window here (its grid isn't drawn in a trade window): one left over from the hero's own screen
    // (charmsHere) opened on a right-clicked charm with that screen's grid and moves, which drew her screen over the
    // store and left its panel there for good (HOR-5560). A charm moved there says where it went instead.
    this.charmsHere = false;
    this.character.classList.remove('charms');
    this.character.classList.add('trading');
    this.character.classList.toggle('store-only', !gear);
    this.character.classList.toggle('stashing', !!gear?.view.stash);
    // The camp's stash chest (HOR-1130): the stash beside the inventory, without the store's and gamble's tabs.
    this.character.classList.toggle('stash-only', only === 'stash');
    // Charsi's Forge (HOR-6256): D2's anvil over the camp, no store panel behind it; a phone's Sell puts on the anvil.
    this.character.classList.toggle('forging', only === 'forge');
    if (this.sellHeld) this.sellHeld.textContent = only === 'forge' ? FORGE_PUT : 'Sell';
    this.storePanel.classList.remove('hidden');
    // Gheed's gamble takes the store panel's place (his window is his gamble alone, HOR-1130); Akara's has none (HOR-3298).
    this.gamblePanel.classList.toggle('hidden', !gear || only === 'gamble' || only === 'akara' || only === 'forge');
    this.stashPanel.classList.toggle('hidden', !gear?.view.stash);
    if (gear) {
      // An item in hand put down on her store or her gamble is sold (HOR-181), and in portrait by the Sell button (HOR-393).
      const sellTo = [this.storePanel, this.gamblePanel];
      // Its Drop only for what's let go of between runs, Wirt's Leg (HOR-1271, Game's gearActions).
      const nodes = { ...this.statsNodes(gear.view), ...this.stashNodes(), paperdoll: this.paperdoll, inventory: this.inventory, tooltip: this.tooltip, sellTo, sellButton: this.sellHeld, screen: this.character, dropButton: this.dropHeld };
      // With the stash beside it, a phone's Stash or Inventory button too (HOR-2256).
      renderCharacter({ ...nodes, moveButton: this.moveHeld }, gear.view, gear.actions);
      showKeys(this.d2, gear.view, gear.actions);
      this.d2?.character(opening ? (only === 'stash' ? 'stash' : (gear.startOn ?? 'store')) : gear.focus);
    } else this.d2?.storeOnly();
    this.d2?.tradeTitle(gear?.view.className ?? null);
    // Her name on her store's tab, here and on portrait's tab row (HOR-489).
    this.d2?.vendor(actions.vendor);
    const done = (action: () => void) => () => {
      // A try out at Charsi's Forge (HOR-6256) keeps the window open till it answers: its price comes back to where
      // it was taken from.
      if (actions.busy?.()) return;
      letGo();
      this.endTrade(store);
      this.tooltip.classList.add('hidden');
      this.stashPanel.classList.add('hidden');
      this.character.classList.remove('trading', 'stashing', 'stash-only');
      this.close(this.character);
      action();
    };
    const leave = done(actions.leave);
    // After a run, the way into the next: Enter, or the New Run button on her store's and her gamble's stone.
    const again = actions.again && { ...actions.again, start: done(actions.again.start) };
    // What was sold to her (HOR-261) is a page of her store, its tab on the store's strip.
    if (only === 'gamble') this.d2?.gamble?.render(this.storePanel, gear!.gamble.wares, { buy: gear!.gamble.buy, again, reroll: gear!.gamble.reroll }, null, gear!.gamble.revealed);
    // Akara's (HOR-3298): her potions and her caster weapons on the store's panel, a page each, and Charsi's buy back.
    else if (only === 'akara' && this.d2?.akara) this.d2.akara.render(this.storePanel, wares, { buy: actions.buy, sold: actions.sold, note: actions.note, refill: gear?.refill }, null);
    else store.render(this.storePanel, wares, { buy: actions.buy, again, sold: actions.sold, resurrect: actions.resurrect, note: actions.note, forge: actions.forge }, gear ? null : gold);
    if (gear && !only) this.d2?.gamble?.render(this.gamblePanel, gear.gamble.wares, { buy: gear.gamble.buy, again, reroll: gear.gamble.reroll }, null, gear.gamble.revealed);
    this.charClose.onclick = leave;
    // The D2 panels' close buttons, Charsi's last socket and the stash's corner among them, leave as Esc does.
    if (this.d2) this.d2.onPanelClose = leave;
    this.open(this.character, (e) => {
      // Esc with an item in hand puts it back where it came from (HOR-181); the next one leaves.
      if (e.code === 'Escape' && gear?.actions.release()) e.preventDefault();
      else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && again) again.start();
      // Space shuts it whatever is in hand, as D2's (HOR-3379): leaving puts the hand's item back.
      else if (e.code === 'Enter' || e.code === 'Escape' || e.code === 'NumpadEnter' || clearsScreen(e)) leave();
      else if ((isKey(e, 'inventory') || isKey(e, 'character')) && actions.inventory) done(actions.inventory)();
      else return;
      e.preventDefault();
    });
  }

  /**
   * Takes a trade window's store, gamble and Akara's panels and its title off the character screen: as it closes, or as
   * the hero's own screen is drawn over it (HOR-5560: the store stayed over her stats and his panel for good).
   */
  private endTrade(store = this.d2?.store) {
    store?.close();
    this.d2?.gamble?.close();
    this.d2?.akara?.close();
    this.storePanel.classList.add('hidden');
    this.gamblePanel.classList.add('hidden');
    this.character.classList.remove('store-only', 'forging');
    if (this.sellHeld) this.sellHeld.textContent = 'Sell';
    this.d2?.tradeTitle(null);
  }

  /**
   * His panel's boxes (HOR-1682): on D2's NpcInv when there's the art, else his rows as plain lines over his slots.
   */
  private mercStats(panel: MercPanelView) {
    if (this.d2) return this.d2.mercStats(panel);
    const { merc } = panel;
    const s = merc.stats;
    const lines = [
      `${merc.name} · ${merc.typeName}`,
      `Level ${merc.level}`,
      `Strength ${s.strength} · Dexterity ${s.dexterity}`,
      `Damage ${wholeNumber(s.damage[0])}-${wholeNumber(s.damage[1])} · Defense ${wholeNumber(s.defense)}`,
      `Life ${wholeNumber(s.life)} / ${wholeNumber(s.lifeMax)}`,
      `Fire Resist ${s.resist.fire}% · Cold Resist ${s.resist.cold}% · Lightning Resist ${s.resist.lightning}% · Poison Resist ${s.resist.poison}%`,
      ...(merc.auras ?? []).map((aura) => {
        const level = aura.d2Level ?? aura.level;
        const parts = [tr('Lv'), String(level), tr(aura.name)];
        if (aura.source === 'gear') parts.push(tr('(Gear)'));
        return parts.join(' ');
      }),
    ];
    this.mercPanel.replaceChildren(...lines.map((line) => tag('div', 'row', line)), this.mercDoll);
  }


  /** The Hirelings part's panel art (HOR-1682), once hirelings.json is read. */
  useHirelings(hirelings: HirelingsManifest) {
    this.d2?.useHirelings(hirelings);
  }

  /** The stats panel, and how it's drawn: on D2's panel art when there is one, with a preview of gear (HOR-222). */
  private statsNodes(view: CharacterView) {
    const d2 = this.d2;
    return { stats: this.charStats, ...(d2 && { stats$: (preview: HeroNumbers | null) => d2.characterStats(view, preview) }) };
  }

  /** The stash's grid and its tabs (HOR-405), drawn on D2's panel art when there is one. */
  private stashNodes() {
    const d2 = this.d2;
    return { stash: this.stash, stashTabs: this.stashTabs, ...(d2 && {
        stashTabs$: (stash: StashView, open: (tab: StashPage) => void, collect?: () => void, sets?: GearSetButtons, collectGems?: () => void) => d2.stashTabs(this.stashTabs, stash, open, collect, sets, collectGems),
        text$: (words: string, color: 'gold' | 'green' | 'grey' | 'white' | 'red', width: number) => d2.canvas(words, 'font8', color, { maxWidth: width }),
      }),
    };
  }

  /**
   * The camp's waypoint (HOR-1131): D2's waypoint panel with every start the campfire offers (waypointStarts.ts), the
   * camp to its right. False without D2's interface or the Town part's waypoint art, for the caller's other way out.
   */
  showWaypoint(view: WaypointView & { cls?: string; hasTraining?: boolean }, art: WaypointArt | null, actions: WaypointActions): boolean {
    const d2 = this.d2;
    if (!d2 || !art) return false;
    const panel = el('waypoint-panel');
    const state: WaypointState = { tab: view.first, armed: null };
    const close = () => {
      d2.hideHover();
      d2.onPanelClose = null;
      this.close(this.waypoint);
    };
    const shut = { ...actions, close: () => (close(), actions.close()), start: (start: WaypointStart) => (close(), actions.start(start)) };
    const redraw = () => drawWaypoint(d2, panel, art, view, state, shut, redraw);
    redraw();
    // The replay panel's close button and Esc go back to the first panel (HOR-1333); the first's shut it.
    const back = () => {
      if (!state.replay) return shut.close();
      d2.hideHover();
      state.replay = null;
      state.armed = null;
      redraw();
    };
    d2.onPanelClose = back;
    this.open(this.waypoint, (e) => {
      // Space shuts the whole panel, the replay's too (HOR-3379); Esc steps back from the replay first.
      if (clearsScreen(e)) shut.close();
      else if (e.code === 'Escape') back();
      else return;
      e.preventDefault();
    });
    return true;
  }

  /**
   * The camp's leaderboard (HOR-2716, leaderboardPanel.ts): D2's ladder window in the middle of the screen, its tabs
   * the boards. Its close button and Esc go back from the name being typed to the row, else shut it. Returns how to
   * draw it again (the data comes in after it opens), or null without D2's interface or the ladder art.
   */
  showLeaderboard(art: LadderArt | null, draw: (hud: D2Hud, panel: HTMLElement, close: () => void) => void, back: () => boolean, closed: () => void): { redraw: () => void; open: () => boolean; close: () => void } | null {
    const d2 = this.d2;
    if (!d2 || !art) return null;
    const panel = el('leaderboard-panel');
    const close = () => {
      d2.hideHover();
      d2.onPanelClose = null;
      this.close(this.leaderboard);
      closed();
    };
    const redraw = () => draw(d2, panel, close);
    redraw();
    const backOrClose = () => {
      d2.hideHover();
      if (!back()) close();
    };
    d2.onPanelClose = backOrClose;
    this.open(this.leaderboard, (e) => {
      // Space shuts the book (HOR-3379); Esc steps back from a run opened first.
      if (clearsScreen(e)) close();
      else if (e.code === 'Escape') backOrClose();
      else return;
      e.preventDefault();
    });
    return { redraw, open: () => !this.leaderboard.classList.contains('hidden'), close };
  }

  /**
   * D2's Quest Log (HOR-1637): Cain's quests, a tier a tab (questLog.ts), where the left panels go. Esc, Q or its close
   * button shuts it; C or I shuts it and goes on to the character screen. Drawn again on `view` while it's open. False
   * without D2's interface or the Town part's Quest Log art.
   */
  showQuestLog(view: QuestLogView, art: QuestLogArt | null, actions: QuestLogActions): boolean {
    const d2 = this.d2;
    if (!d2 || !art) return false;
    const panel = el('quest-log-panel');
    const state = { tab: view.tab, quest: view.quest };
    const close = () => {
      if (this.questLog.classList.contains('hidden')) return;
      d2.hideHover();
      d2.onPanelClose = null;
      this.close(this.questLog);
      actions.close();
    };
    const redraw = () => drawQuestLog(d2, panel, art, view, state, redraw);
    drawQuestLog(d2, panel, art, view, state, redraw, true);
    this.shutQuestLog = close;
    d2.onPanelClose = close;
    this.flashQuests(false);
    this.open(this.questLog, (e) => {
      if (e.code === 'Escape' || isKey(e, 'quests') || clearsScreen(e)) {
        e.preventDefault();
        close();
      }
      // On to the character screen, as C and I open it from the run or the camp.
      else if (isKey(e, 'character') || isKey(e, 'inventory')) close();
    });
    return true;
  }

  /** Shuts the Quest Log, as its close button does (the game's own: the run's menu, a swap). */
  closeQuestLog() {
    this.shutQuestLog?.();
  }

  private shutQuestLog: (() => void) | null = null;

  /** Whether the Quest Log is open; the run holds while it is, as for the skill tree. */
  get questLogOpen() {
    return !this.questLog.classList.contains('hidden');
  }

  /** Whether the camp's waypoint or a camp person's menu is open: panels D2's weapon swap works over (HOR-8180). */
  get campPanelOpen() {
    return !this.waypoint.classList.contains('hidden') || !el('npc-menu').classList.contains('hidden');
  }

  /**
   * A quest just completed in a run (HOR-1637): the mini panel's Quest Log button flashes, and its arrow while the panel
   * is shut, and so does the touch button, until the log is opened.
   */
  flashQuests(on: boolean) {
    this.d2?.flashQuests(on);
    this.touchQuests.classList.toggle('flashing', on);
  }

  /**
   * A person's menu in the camp (HOR-1127, npcMenu.ts) over her at the page point `at`: `rows` and Cancel. Esc or
   * Cancel closes it (`cancel`); a row's own action decides whether it closes. `heading`'s lines over the rows, to read
   * (the letter to Diablo's, HOR-9204); `spaced`, its lines further apart (the tree's). False without D2's interface.
   */
  showNpcMenu(at: { x: number; y: number }, rows: NpcMenuRow[], cancel: () => void, heading: { text: string; color: TextColor }[] = [], spaced = false): boolean {
    const d2 = this.d2;
    if (!d2) return false;
    const menu = el('npc-menu');
    const close = () => {
      d2.hideHover();
      this.close(menu);
      cancel();
    };
    drawNpcMenu(d2, menu, at, rows, close, heading);
    // The Christmas tree's menus (HOR-9204, the owner, 7 Dec: "these options need a bit of vertical spacing").
    menu.classList.toggle('spaced', spaced);
    this.open(menu, (e) => {
      if (e.code !== 'Escape' && !clearsScreen(e)) return;
      e.preventDefault();
      close();
    });
    // Kept on the screen on every layout: a phone's 44 px lines (sideways HOR-2269, upright HOR-2442) may stand taller
    // than the room over her or wider than the screen beside her, and so may Kashya's hire list with every type open on
    // a desktop window (HOR-4523, 1248×936).
    // Wider or taller than the screen (Akara's notes at the side panels' scale): drawn smaller till it fits.
    menu.style.removeProperty('--npc-fit');
    const whole = menu.getBoundingClientRect();
    const fit = Math.min((innerWidth - 8) / whole.width, (innerHeight - 8) / whole.height);
    if (fit < 1) menu.style.setProperty('--npc-fit', String(fit));
    const box = menu.getBoundingClientRect();
    if (box.top < 4) menu.style.top = `${Math.round(at.y + 4 - box.top)}px`;
    const shift = box.left < 4 ? 4 - box.left : box.right > innerWidth - 4 ? innerWidth - 4 - box.right : 0;
    if (shift) menu.style.left = `${Math.round(at.x + shift)}px`;
    return true;
  }

  /** The person's menu shut, by the game (a line taken). */
  hideNpcMenu() {
    this.close(el('npc-menu'));
  }

  /**
   * The Charms window open or shut (HOR-1367), by its button or H: in the paper doll's place over the inventory's grid,
   * the gear back as it shuts; upright on a phone too, on the Inventory tab.
   */
  private showCharms(open: boolean) {
    this.charmsOpen = open;
    this.d2?.hideHover();
    this.d2?.charmsOpen(open);
    this.character.classList.toggle('charms', open && this.charmsHere);
  }

  /**
   * A charm right-clicked into `cls`'s Charms window (HOR-3713, Game.ts moveCharm): the window opens, so the charm doesn't
   * seem to vanish into it shut. False beside the stash and in a trade window, where the window can't show, and unless
   * the screen up drew `cls`'s: the camp's stash chest after a hero switch opened the window as the hero left had it
   * on her screen, with her charms (HOR-5451).
   */
  revealCharms(cls: ClassName): boolean {
    if (!this.charmsHere || this.charmsHero !== cls || this.character.classList.contains('trading')) return false;
    this.showCharms(true);
    return true;
  }

  /** H with the character screen shut (Game.ts): it opens with the Charms window open (HOR-1367). */
  openCharms() {
    this.charmsOpen = true;
  }

  /** Re-render with a fresh view after every equip, unequip or sale. */
  showCharacter(view: CharacterView, actions: CharacterActions, merc?: MercScreen) {
    // Never a store here: one drawn over a trade window takes its panels off (HOR-5560).
    if (!this.storePanel.classList.contains('hidden') || !this.gamblePanel.classList.contains('hidden')) this.endTrade();
    // In a run, the item in hand put down on the screen around the panels drops to the ground (HOR-213).
    const dolls = merc ? [{ ...merc.doll, node: this.mercDoll }] : [];
    const nodes = { ...this.statsNodes(view), ...this.stashNodes(), paperdoll: this.paperdoll, inventory: this.inventory, charms: this.charmGrid, tooltip: this.tooltip, screen: this.character, dropButton: this.dropHeld, sellButton: this.sellHeld, moveButton: this.moveHeld, dolls };
    // The stash only between runs (the plain town card's inventory, I or C from Charsi's window): D2's is in town.
    this.stashPanel.classList.toggle('hidden', !view.stash);
    // On D2's panels the stash shows only as the trade window lays it out, so here it's laid out as the camp's stash
    // chest is (HOR-1130): the stash beside the inventory. Without it this screen hid the stash it held (HOR-1123).
    const opening = this.character.classList.contains('hidden');
    // His panel (HOR-1682) takes the stats' place beside the inventory, D2's NpcInv beside it as in D2.
    this.character.classList.toggle('merc', !!merc);
    // A leaderboard run's hero with her mercenary (HOR-2716): her screen and his swap, both tabs on a phone.
    const lbMerc = !!view.inspect && (!!view.inspect.merc || !!merc?.back);
    this.character.classList.toggle('lb-merc', lbMerc);
    this.inspectSwap = lbMerc ? { merc: merc ? null : (view.inspect?.merc ?? null), back: merc?.back ?? null } : null;
    if (merc) this.mercStats(merc.panel);
    const stashing = !!this.d2 && !!view.stash && !merc;
    this.character.classList.toggle('trading', stashing);
    this.character.classList.toggle('stashing', stashing);
    this.character.classList.toggle('stash-only', stashing);
    // The Charms window (HOR-1367) in the paper doll's place while it's open, never beside his panel or the stash.
    this.charmsHere = !!view.charms && !merc && !stashing;
    this.charmsHero = this.charmsHere ? view.cls : null;
    this.character.classList.toggle('charms', this.charmsOpen && this.charmsHere);
    this.character.classList.toggle('has-charms', !!view.charms);
    this.d2?.charmsOpen(this.charmsOpen);
    renderCharacter(nodes, view, actions);
    showKeys(this.d2, view, actions);
    this.d2?.charmsPanel(view);
    // A leaderboard run's hero (HOR-2716): her build on her skill tree, her marks on the stats panel.
    this.d2?.inspectBuild(this.charStats, view);
    this.character.classList.toggle('inspecting', !!view.inspect);
    // Her I / II tabs (HOR-9007): the set shown lit, II greyed where her run carries no set put away.
    const shownSet = view.inspect?.weaponSet;
    if (shownSet) this.d2?.weaponTabs(shownSet.set, !shownSet.two);
    this.d2?.character(opening ? (merc ? 'merc' : stashing ? 'stash' : undefined) : lbMerc ? (merc ? 'merc' : 'stats') : undefined);
    const close = () => {
      letGo();
      this.tooltip.classList.add('hidden');
      this.stashPanel.classList.add('hidden');
      this.d2?.closeMercPool();
      this.character.classList.remove('trading', 'stashing', 'stash-only', 'merc', 'charms', 'has-charms');
      this.character.classList.remove('inspecting', 'lb-merc');
      this.inspectSwap = null;
      // The Charms window shuts with the screen (HOR-3081): the next C or I opens on the paper doll, H on the Charms.
      this.charmsOpen = false;
      this.charmsHere = false;
      this.d2?.charmsOpen(false);
      this.close(this.character);
      actions.close();
    };
    this.charClose.onclick = close;
    // On a leaderboard run's merc (HOR-2716) a panel's close goes back to her screen, and hers to the board.
    if (this.d2) this.d2.onPanelClose = merc?.back ?? close;
    this.open(this.character, (e) => {
      // O closes his panel as it opened it (HOR-1682), C and I the character screen. As D2's left panels replace each
      // other (HOR-2113), C and I take his panel on to the hero's: it shuts, and the game's own C opens hers. Q and O
      // over the hero's go on to the game, which shuts it for the Quest Log or his panel (Game.ts shutLeft).
      // A leaderboard run's hero (HOR-2716): O opens her mercenary's panel, and O or C on his goes back to hers.
      const charKey = isKey(e, 'character') || isKey(e, 'inventory');
      const swap = view.inspect?.merc ?? (isKey(e, 'mercenary') || isKey(e, 'character') ? merc?.back : undefined);
      if (swap && (isKey(e, 'mercenary') || merc?.back)) {
        e.preventDefault();
        swap();
        return;
      }
      if (merc && charKey) {
        close();
        return;
      }
      // H shows or hides the Charms window (HOR-1367), as its button does. Over his panel it shuts it, and the game's own H
      // opens hers with the panel open, as C does.
      if (isKey(e, 'charms') && !e.repeat && view.charms && !stashing) {
        if (merc) {
          if (view.inspect) return;
          close();
          this.charmsOpen = true;
          return;
        }
        e.preventDefault();
        this.showCharms(!this.charmsOpen);
        return;
      }
      // T and I on a leaderboard run's hero (HOR-2716): her skill tree and her inventory, as D2's keys swap them.
      if (view.inspect && (isKey(e, 'skills') || isKey(e, 'inventory')) && this.d2?.inspectKey(isKey(e, 'skills') ? 'tree' : 'inventory')) {
        e.preventDefault();
        return;
      }
      if (e.code !== 'Escape' && !charKey && !(merc && isKey(e, 'mercenary')) && !clearsScreen(e)) return;
      e.preventDefault();
      // Esc with an item in hand puts it back where it came from (HOR-181); the next one closes. Space shuts it at once
      // (HOR-3379), the hand's item put back as the screen shuts.
      if (e.code === 'Escape' && actions.release()) return;
      close();
    });
  }

  /** D2's refusal of gear the class can't use, in red on the character screen's hint line for a few seconds. */
  refuse(text: string) {
    this.charLine(text, true);
  }

  /** `text` on the character screen's hint line for a few seconds: what a use did, or in red, why it was refused. */
  charLine(text: string, refused = false) {
    this.setCharHint(text, refused);
    clearTimeout(this.charHintTimer);
    this.charHintTimer = window.setTimeout(() => this.setCharHint(this.charHintText, false), 3500);
  }

  private setCharHint(text: string, refused: boolean) {
    if (!this.charHint) return;
    // The keys give the inventory's corner back to a line there (HOR-6490, style.css).
    this.character.classList.toggle('hinted', !!text);
    this.charHint.classList.toggle('refused', refused);
    if (this.d2) this.d2.characterHint(this.charHint, text, refused);
    else this.charHint.textContent = text;
  }

  private open(overlay: HTMLElement, onKey: (e: KeyboardEvent) => void) {
    overlay.classList.remove('hidden');
    this.keys.open(onKey);
    this.d2?.hideHover();
  }

  private close(overlay: HTMLElement) {
    overlay.classList.add('hidden');
    this.keys.close();
    this.d2?.hideHover();
  }

  // Rebuilds a list only when its contents change; update() runs every frame.
  private setLines(node: HTMLElement, lines: Line[]) {
    const key = lines.map((l) => `${l.rarity}:${l.text}`).join('|');
    if (this.lineCache.get(node) === key) return;
    this.lineCache.set(node, key);
    node.replaceChildren(...lines.map((l) => tag('div', l.rarity, l.text)));
  }
}

/** The plain screen's slot row (HOR-352): "Skills 3/6" in the skills' blue, then a pip a slot, filled or empty. */
function slotPips(kind: 'skill' | 'passive', held: number, max: number) {
  const node = tag('span', `slots ${kind === 'skill' ? 'magic' : 'rare'}`, `${kind === 'skill' ? 'Skills' : 'Passives'} ${held}/${max}`);
  for (let i = 0; i < max; i++) node.append(tag('span', i < held ? 'pip held' : 'pip', ''));
  return node;
}

/**
 * The level-up cards' sharp D2 badges (QoL suite #8/#9): EVOLVES in gold, CATALYST in blue with its held bases, and
 * the wishlist's pixel star. On the plain card they are spans; D2Hud draws its own in the card's font6.
 */
function plainChoiceBadges(view: ChoiceView, wish: ReadonlySet<string>): HTMLElement | null {
  const badges: HTMLElement[] = [];
  const badge = (kind: string, text?: string) => {
    const node = document.createElement('span');
    node.className = kind;
    node.classList.add('badge');
    if (text !== undefined) node.textContent = text;
    return node;
  };
  if (view.readyToEvolve) badges.push(badge('badge-evolves', tr('EVOLVES')));
  if (view.catalystForHeld?.length) {
    const node = badge('badge-catalyst', tr('CATALYST'));
    node.title = [tr('Catalyst'), ...view.catalystForHeld].join('\n');
    badges.push(node);
  }
  if (isChoiceWishlisted(view, wish)) badges.push(badge('badge-wish'));
  if (!badges.length) return null;
  const wrap = document.createElement('div');
  wrap.className = 'card-badges';
  wrap.append(...badges);
  return wrap;
}

/** A card's evolution line (HOR-167): its head, then each need, met or still missing. */
function evolutionTag(line: EvolutionLine) {
  const node = tag('span', 'evolves', line.head);
  line.needs.forEach((need, i) => node.append(' ', tag('span', need.met ? 'met' : 'missing', need.text + (i < line.needs.length - 1 ? ',' : ''))));
  return node;
}

export function formatTime(seconds: number) {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function setText(node: HTMLElement, text: string) {
  if (node.textContent !== text) node.textContent = text;
}


/** How long The Siege's Auto-pick shows a hand before it takes its card (HOR-8856): long enough to see what it took. */
export const AUTO_PICK_MS = 1200;
/** The Auto-pick button's two labels (HOR-8856). */
export const AUTO_PICK_ON = 'Auto-pick: On';
export const AUTO_PICK_OFF = 'Auto-pick: Off';

function setButton(button: HTMLButtonElement, label: string, enabled: boolean, onClick: () => void) {
  button.textContent = label;
  button.disabled = !enabled;
  button.onclick = onClick;
}

/**
 * D2's item box on the plain cards: the name in its rarity's colour, the base under a rare, set item or unique, its lines, those
 * a level read at the hero's `level` as the inventory's are (HOR-2151).
 */
export function itemBox(item: Item, cls?: ClassName, level = 1, collection?: WareView['collection']) {
  const info = describeItem(item, cls, level);
  return [
    tag('strong', item.rarity, trItem(info.name, item.rarity, item.base)),
    ...(info.base ? [tag('em', '', trItem(info.base))] : []),
    // Whether the Uniques tab keeps one already (HOR-3143).
    ...(collection ? [tag('span', collectionTone(collection).className, collection.text)] : []),
    ...info.lines.map((line) => tag('span', line.unusable ? 'refused' : line.inert ? 'inert' : line.tone === 'set' ? 'set' : line.tone === 'gold' ? 'unique' : line.implicit ? '' : 'mod', line.text)),
    // Why no play gives it (HOR-2926), in red last.
    ...[faultLine(item)].flatMap((line) => (line ? [tag('span', 'refused', line)] : [])),
  ];
}

/** The plain card's Resurrect row (HOR-1687): the word, his name, his price, greyed when the bank can't pay. */
function resurrectRow(raise: TownResurrect) {
  const button = document.createElement('button');
  button.className = 'ware';
  button.append(tag('strong', 'unique', 'Resurrect'), tag('em', '', raise.name), tag('span', raise.canPay ? 'rare' : '', `${wholeNumber(raise.price)} gold`));
  button.disabled = !raise.canPay;
  button.onclick = raise.run;
  return button;
}

/** The gamble's Reroll (HOR-2351) on the plain card: other bases, free. */
function rerollRow(reroll: () => void) {
  const button = document.createElement('button');
  button.className = 'ware';
  button.append(tag('strong', 'unique', 'Reroll'), tag('span', '', REROLL_LINE));
  button.onclick = reroll;
  return button;
}

/** What a gamble turned out to be, in its own row over the plain card's gamble. */
function revealedRow(item: Item, cls?: ClassName, level?: number) {
  const box = tag('div', 'ware ware-gear revealed', '');
  box.append(tag('em', '', 'You gambled'), ...itemBox(item, cls, level));
  const row = tag('div', 'revealed-row', '');
  row.append(box);
  return row;
}

function tag(name: string, className: string, text: string) {
  const node = document.createElement(name);
  if (className) node.className = className;
  node.textContent = text;
  return node;
}
