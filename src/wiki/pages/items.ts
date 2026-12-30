// The wiki's Items page (HOR-3885): every rule about items a player meets. Rarities and the item box, no requirements
// but the mercenary's, what drops items and at what item level, how a drop's rarity is rolled, Magic Find and its
// diminishing returns, uniques, set items and runewords, charms and the Charms window, quivers (HOR-715), sockets and jewels (HOR-4663), the floor, the inventory, the stash
// and its Uniques tab, the LOOT FILTER, Cain's quest items and the mercenary's gear. What each store sells is the camp's page.
// Every number is the game's own: its constants, or what its functions make of a drop.
import { ACTS, ACT_LENGTH } from '../../game/acts/index.ts';
import { RENEW_LEFT, SWAP_REST } from '../../game/autoSwap.ts';
import { CLASS_TREES } from '../../game/classes/trees.ts';
import { cowKingTreasure, FARM_NAME } from '../../game/acts/cows.ts';
import { CHARM_IDLE, TAP_TO_COMPARE } from '../../game/character.ts';
import { COW_TIER_MAGIC_FIND, COW_TIER_SOJ, FORTUNE_MAGIC_FIND } from '../../game/config.ts';
import { CRAFT_PICKS } from '../../game/craft.ts';
import { smithDropChance, WAVE_DROPS } from '../../game/craftRun.ts';
import { DROPS, ELITE_ITEM_SHARE, TERROR_ELITE_SHARE } from '../../game/combat.ts';
import { ELITE_LEVELS } from '../../game/experience.ts';
import { MERC_TYPE_NAMES } from '../../game/hire.ts';
import { INVENTORY_HINT } from '../../game/inventoryHint.ts';
import { CHARMS, SHARED_TABS } from '../../game/itemGrid.ts';
import {
  ACT_BOSS_ITEM_LEVELS,
  affixLevel,
  baseList,
  CARRY_ONE,
  CHARM_LINE,
  CHARM_WEIGHT,
  charmAffixList,
  DESTRUCTION_ESSENCE,
  ESSENCE,
  essenceChance,
  JEWEL,
  JEWEL_WEIGHT,
  ARROWS,
  BOLTS,
  QUIVER_WEIGHT,
  diminishedMagicFind,
  dropItemLevel,
  HATRED_ESSENCE,
  ETHEREAL_LINE,
  INVENTORY_COLS,
  MAX_STAFF_MODS,
  INVENTORY_ROWS,
  isEthereal,
  itemSize,
  MF_FACTOR,
  priceLevel,
  qualityChances,
  RUNEWORD_SHARE,
  sellPrice,
  setPickOdds,
  SKILLER_WEIGHT,
  STAFF_MOST,
  STASH_COLS,
  STASH_ROWS,
  TERROR_ESSENCE,
  TERROR_PRICE_TOP,
  uniqueList,
  uniquePickOdds,
  WIRTS_LEG,
  WIRTS_LEG_HINT,
  type Difficulty,
  type Item,
  type ItemRarity,
} from '../../game/items.ts';
import { ACTION_NAMES, CHASED_JEWELS_NAME, ETH_ONLY_NAMES, ETH_ONLY_STATES, LOOT_PRESETS, RULE_NAMES } from '../../game/lootFilter.ts';
import { ENDGAME_UNIQUE, FLOOR_CAPS, MAX_ITEM_LEVEL } from '../../game/pickups.ts';
import { QUEST_ITEMS } from '../../game/questItems.ts';
import { D2R_RUNEWORD_NAMES, RUNEWORDS } from '../../game/runewordList.ts';
import { SET_ITEMS } from '../../game/setList.ts';
import { D2R_SET_ITEMS, D2R_SHARED_UNIQUES, SUNDER_CHARMS } from '../../game/d2rItems.ts';
import { SUNDERED } from '../../game/combat.ts';
import { INFERNAL_SHARE, PAY_PAST_RAMP, PAY_PER_TIER, RAMP_TIER, SIEGE_ELITE_SHARE, tierPay } from '../../game/terrorAffixes.ts';
import { THIEF_ITEMS, THIEF_MAGIC_FIND } from '../../game/thief.ts';
import { EMPTY_SET_NOTE } from '../../game/weaponSwap.ts';
import { IN_COLLECTION, KEPT_COPY, NOT_IN_COLLECTION, UNIQUE_CATEGORIES, UNIQUE_SLOTS, UNIQUES_SEARCH_HINT } from '../../game/uniquesTab.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, WrittenPage } from './types.ts';

const ko = (en: string) => both(en).ko ?? en;
/** `word` with the Korean particle that follows it: `batchim` after a final consonant, `none` after a vowel (은/는, 이/가, 을/를, 과/와). */
const josa = (word: string, batchim: string, none: string) => {
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? batchim : none);
};
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({ en, ko: both(en).ko ?? fallback });
const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)}%`;
const oneIn = (p: number) => n(Math.round(1 / p));
const times = (x: number) => `${Number(x.toFixed(1))}×`;
/** A Terror tier's share of Hell's item chances (combat.ts terrorShare): TERROR_ELITE_SHARE, raised by the tier's items pay. */
const terrorItems = (tier: number) => TERROR_ELITE_SHARE * tierPay(tier, []).items;
/** The Siege's share of Hell's item chances at its tier `tier` (combat.ts terrorShare, HOR-8155): SIEGE_ELITE_SHARE, raised by the tier's items pay. */
const siegeItems = (tier: number) => SIEGE_ELITE_SHARE * tierPay(tier, []).items;
/** The tier whose item chances match Hell's: a Terror tier's (`share` TERROR_ELITE_SHARE) or The Siege's. */
const hellItemsTier = (share: number) => Math.round(((1 / share - 1) * 100) / PAY_PER_TIER.items);
const DIFFICULTIES: Difficulty[] = ['normal', 'nightmare', 'hell'];
const DIFFICULTY_NAME: Record<Difficulty, Line> = { normal: { en: 'Normal', ko: '보통' }, nightmare: { en: 'Nightmare', ko: '악몽' }, hell: { en: 'Hell', ko: '지옥' } };

// literal: src/game/combat.ts:68 ITEM_CHANCE: a champion's item 1/3, a unique's 0.5, a barrel's or container's 0.01,
// each before the elites' share; a plain monster's 0.03 before its level's boost.
const ITEM_CHANCE = { champion: 1 / 3, unique: 0.5, breakable: 0.01 };
// literal: src/game/combat.ts:74 NORMAL_ITEM_GAP (180): the horde drops at most one item this many seconds apart.
const HORDE_GAP = 180;
// literal: src/game/items.ts:1282-1292 GEAR_WEIGHTS (not exported): the gear's type weights beside CHARM_WEIGHT, JEWEL_WEIGHT and QUIVER_WEIGHT, 1 each
// for weapons, helms, body armor, shields, gloves, belts and boots, 0.6 rings, 0.4 amulets: 8 in all.
const GEAR_WEIGHT = 8;
// literal: src/game/items.ts:1328 OTHER_KIND_WEIGHT (0.5): another class's weapons and class items drop half as often.
const OTHER_KIND_WEIGHT = 0.5;
// literal: src/game/items.ts:1335-1336 OUTLEVELLED (25), OUTLEVELLED_WEIGHT (0.25).
const OUTLEVELLED = { levels: 25, weight: 0.25 };
// literal: src/game/items.ts:4134-4135 RARE_AFFIX_COUNTS (3 to 6) and RARE_SIDE (3).
const RARE_AFFIXES = { least: 3, most: 6, side: 3 };
// literal: src/game/items.ts:4115-4116 rolledOn: a magic item's prefix on a coin toss, then a suffix on another (or
// surely without a prefix): a prefix half the time, a suffix three times in four.
const MAGIC_PREFIX = 0.5;
const MAGIC_SUFFIX = 0.75;

/**
 * A charm base's size, how far below the item level its affixes roll (affixLevel, at item level 80), and the first item
 * level where that gap starts to close (none for a gap of 0).
 */
function charmInfo(name: string) {
  const base = baseList().find((b) => b.name === name)!;
  const [w, h] = itemSize({ base: name, type: 'charm' } as Item);
  const below = 80 - affixLevel(base, 80);
  const closes = Array.from({ length: MAX_ITEM_LEVEL }, (_, i) => i + 1).find((l) => l > 80 && l - affixLevel(base, l) < below);
  return { name, size: `${w}×${h}`, below, closes };
}

/** The share of Grand Charms rolled at affix level `alvl` that carry a skiller, as the game weighs their prefixes. */
function skillerShare(alvl: number) {
  const rows = charmAffixList().filter((r) => r.itype === 'lcha' && r.kind === 'prefix' && r.level <= alvl && (r.maxLevel === 0 || alvl <= r.maxLevel));
  const weight = (r: (typeof rows)[number]) => r.frequency * (r.group === 125 ? SKILLER_WEIGHT : 1);
  const skillers = rows.filter((r) => r.group === 125);
  const share = skillers.reduce((sum, r) => sum + weight(r), 0) / rows.reduce((sum, r) => sum + weight(r), 0);
  return { any: MAGIC_PREFIX * share, trees: skillers.length, level: Math.min(...skillers.map((r) => r.level)), req: Math.min(...skillers.map((r) => r.req)) };
}

/** Each act's item levels on `difficulty`: its areas' lowest and highest, second by second. */
function actLevels(act: number, difficulty: Difficulty) {
  const levels = Array.from({ length: ACT_LENGTH }, (_, t) => dropItemLevel(act, t, difficulty));
  return [Math.min(...levels), Math.max(...levels)];
}

/** The share of the class's own in a drop pool's odds: one minus what another class's keeps (uniquePickOdds). */
function ownShare() {
  const own = uniquePickOdds(85, 87, 'sorceress');
  const all = uniquePickOdds(85, 87);
  return 1 - Math.min(...own.map((o) => o.odds / all.find((a) => a.name === o.name)!.odds));
}

function sections(): Section[] {
  const uniques = uniqueList();
  const sets = new Set(SET_ITEMS.map((s) => s.set)).size;
  // HOR-9458: D2R's new drops on either install, beside 1.14's.
  const d2rSets = new Set(D2R_SET_ITEMS.map((s) => s.set)).size;
  const d2rUniques = D2R_SHARED_UNIQUES.filter((u) => !SUNDER_CHARMS.includes(u.name)).map((u) => u.name);
  const sunderLevel = D2R_SHARED_UNIQUES.find((u) => SUNDER_CHARMS.includes(u.name))!.lvl;
  // CARRY_ONE's charm that drops as any unique does: the ubers' two (HOR-6135) are past any drop's item level.
  const gheed = uniques.find((u) => CARRY_ONE.has(u.name) && u.lvl <= MAX_ITEM_LEVEL)!;
  const charms = ['Small Charm', 'Large Charm', 'Grand Charm'].map(charmInfo);
  const skiller = skillerShare(MAX_ITEM_LEVEL);
  const perClass = 1 / Object.keys(CLASS_TREES).length;
  const allWeights = GEAR_WEIGHT + CHARM_WEIGHT + JEWEL_WEIGHT + QUIVER_WEIGHT;
  const charmOneIn = Math.round(allWeights / CHARM_WEIGHT);
  const jewelOneIn = Math.round(allWeights / JEWEL_WEIGHT);
  const quiverOneIn = Math.round(allWeights / QUIVER_WEIGHT);
  const own = ownShare();
  const odds = uniquePickOdds(MAX_ITEM_LEVEL, MAX_ITEM_LEVEL);
  const nagel = odds.find((o) => o.name === 'Nagelring')!.odds / odds.find((o) => o.name === 'The Stone of Jordan')!.odds;
  const setOdds = setPickOdds(MAX_ITEM_LEVEL, MAX_ITEM_LEVEL);
  const civerb = setOdds.find((o) => o.name === "Civerb's Icon")!.odds / setOdds.find((o) => o.name === "Tal Rasha's Adjudication")!.odds;
  const ring = baseList().find((b) => b.name === 'Ring')!;
  const ringBest = qualityChances(ring, MAX_ITEM_LEVEL, 1e9).rare / 128;
  const price = (rarity: ItemRarity) => sellPrice({ rarity, level: 0, base: 'Ring', type: 'ring' } as Item);
  const priceOffset = (d: Difficulty) => priceLevel(d, 50) - 50;
  const terrorPrice = { from: priceLevel('hell', 0, 1) - (priceLevel('hell', 0, 2) - priceLevel('hell', 0, 1)), per: priceLevel('hell', 0, 2) - priceLevel('hell', 0, 1) };
  const cowKing = cowKingTreasure('hell').chance;
  const cowDrop = cowKingTreasure('hell').drop!;
  const farm = { en: FARM_NAME, ko: ko(FARM_NAME) };
  const ethereal = uniques.filter((u) => isEthereal({ rarity: 'unique', name: u.name })).map((u) => ({ en: u.name, ko: ko(u.name) }));
  const listOf = (names: Line[], and: Line) => ({
    en: `${names
      .slice(0, -1)
      .map((x) => x.en)
      .join(', ')} ${and.en} ${names[names.length - 1].en}`,
    ko: `${names
      .slice(0, -1)
      .map((x) => x.ko)
      .join(', ')}, ${names[names.length - 1].ko}`,
  });
  const etherealNames = listOf(ethereal, { en: 'and', ko: '' });
  const full = game('Your inventory is full (C to make room)', '인벤토리가 가득 찼습니다 (C: 공간 확보)');
  const mercs = MERC_TYPE_NAMES;
  const filterName = (rule: keyof typeof RULE_NAMES) => ({ en: RULE_NAMES[rule], ko: ko(RULE_NAMES[rule]) });
  const action = (a: keyof typeof ACTION_NAMES) => ({ en: ACTION_NAMES[a], ko: ko(ACTION_NAMES[a]) });
  const [pick, keep, hide, sell, hideSell, better] = (['pick', 'keep', 'hide', 'sell', 'hidesell', 'better'] as const).map(action);
  const [magicLine, rareLine, collected, runewordLine, other, charmLine, jewelLine, codexLine] = (['magic', 'rare', 'collected', 'runeword', 'other', 'charm', 'jewel', 'codex', 'quiver'] as const).map(filterName);
  const tempered = game('Tempered (3/6)', '강화 (3/6)');
  const pullLoot = { en: 'PULL LOOT', ko: ko('PULL LOOT') };
  const openChestsName = { en: 'AUTO OPEN CHESTS', ko: ko('AUTO OPEN CHESTS') };
  const autoSwapName = { en: 'AUTO SWAP', ko: ko('AUTO SWAP') };
  const mf = [50, 100, 200, 300, 500, 1000];
  const boosts = [
    { name: { en: 'A plain monster', ko: '일반 괴물' }, unique: 1, rare: DROPS.horde.rareBoost, least: { en: 'Magic', ko: '마법' } },
    { name: { en: 'A champion', ko: '정예 괴물' }, unique: DROPS.champion.uniqueBoost, rare: DROPS.champion.rareBoost, least: { en: 'Magic', ko: '마법' } },
    {
      name: { en: 'A unique or super unique', ko: '고유 괴물, 특수 고유 괴물' },
      unique: DROPS.superUnique.uniqueBoost,
      rare: DROPS.superUnique.rareBoost,
      least: { en: 'Magic', ko: '마법' },
    },
    { name: { en: 'An act boss, first item', ko: '막 우두머리, 첫 아이템' }, unique: DROPS.actBossQuest.uniqueBoost, rare: 1, least: { en: 'Rare', ko: '희귀' } },
    { name: { en: 'An act boss, second item', ko: '막 우두머리, 두 번째 아이템' }, unique: DROPS.actBoss.uniqueBoost, rare: 1, least: { en: 'Rare', ko: '희귀' } },
    { name: { en: 'The Cow King', ko: ko('The Cow King') }, unique: cowDrop.uniqueBoost ?? 1, rare: cowDrop.rareBoost ?? 1, least: { en: 'Magic', ko: '마법' } },
  ];
  const kept = game(IN_COLLECTION, '이미 하나를 보관했습니다');
  const keptCopy = game(KEPT_COPY, '수집품에 있음');
  const notKept = game(NOT_IN_COLLECTION, '수집품에 없음');
  const idle = game(CHARM_IDLE, '부적 창에 넣기 전에는 아무 효과도 없습니다');
  const charmLineText = game(CHARM_LINE, '부적 창에 보관 시 보너스 획득');
  const leg = game(WIRTS_LEG, '워트의 의족');
  const legHint = game(WIRTS_LEG_HINT, '더 어려운 세계에서 트리스트럼으로 돌려주세요.');
  const tap = game(TAP_TO_COMPARE, '터치하여 비교');
  const emptySet = game(EMPTY_SET_NOTE, '다른 무기 세트가 비어 있습니다. 캐릭터 화면에서 채우세요');
  const hint = game(INVENTORY_HINT, 'I: 인벤토리');
  const searchHint = game(UNIQUES_SEARCH_HINT, '이름이나 세트로 검색');
  const socketed = game('Socketed', '홈 있음');
  const siege = { en: 'The Siege', ko: ko('The Siege') };
  const infernal = { en: 'The Infernal Siege', ko: ko('The Infernal Siege') };
  const craft = { en: 'Tools of the Trade', ko: ko('Tools of the Trade') };
  const siegeLink = { en: `<a href="@wiki/the-siege/">${siege.en}</a>`, ko: `<a href="@wiki/the-siege/">${siege.ko}</a>` };
  const craftLink = { en: `<a href="@wiki/tools-of-the-trade/">${craft.en}</a>`, ko: `<a href="@wiki/tools-of-the-trade/">${craft.ko}</a>` };
  const siegeHell = hellItemsTier(SIEGE_ELITE_SHARE);
  // D2R's runewords (HOR-7670), beside 1.14's.
  const d2rRunewords = RUNEWORDS.filter((r) => D2R_RUNEWORD_NAMES.has(r.name)).length;
  const larzukWave = WAVE_DROPS[ESSENCE].flat;
  // The Smith's after all the waves (craftRun.ts smithDropChance: by the waves played, HOR-9023).
  const larzukSmith = smithDropChance(0, ESSENCE, CRAFT_PICKS);
  const etherealSocketed = { en: `${ETHEREAL_LINE}, ${socketed.en}`, ko: `${game(ETHEREAL_LINE, '무형 (수리 불가)').ko}, ${socketed.ko}` };

  return [
    {
      id: 'rarities',
      title: { en: 'Rarities', ko: '아이템 등급' },
      rules: [
        {
          en: `Items come in Diablo II’s rarities, each with its name’s colour: normal in white, magic in blue, rare in yellow, set in green, unique in gold, and crafted in orange, which only ${craftLink.en} makes.`,
          ko: `아이템은 디아블로 II의 등급으로 나뉘며, 등급마다 이름 색이 있습니다. 일반은 흰색, 마법은 파란색, 희귀는 노란색, 세트는 녹색, 고유는 금색, 제작은 주황색이며, 제작 아이템은 ${craftLink.ko}에서만 만들어집니다.`,
        },
        {
          en: `No drop is ever normal but the essences: ${ESSENCE}, the ${TERROR_ESSENCE} (<a href="@wiki/charsis-forge/#essence">Charsi’s Forge</a>), and the ${HATRED_ESSENCE} and ${DESTRUCTION_ESSENCE} of <a href="@wiki/tools-of-the-trade/#currencies">${craft.en}</a>. Every item that falls is magic or better.`,
          ko: `떨어지는 아이템은 정수를 빼면 일반 등급이 없습니다. 정수는 ${ko(ESSENCE)}, ${ko(TERROR_ESSENCE)}(<a href="@wiki/charsis-forge/#essence">찰시의 대장간</a>), 그리고 <a href="@wiki/tools-of-the-trade/#currencies">${craft.ko}</a>의 ${josa(ko(HATRED_ESSENCE), '과', '와')} ${ko(DESTRUCTION_ESSENCE)}입니다. 모든 드롭은 마법 이상입니다.`,
        },
        {
          en: `A magic item has a prefix, a suffix or both, as in Diablo II: a prefix <b>${pct(MAGIC_PREFIX)}</b> of the time, a suffix <b>${pct(MAGIC_SUFFIX)}</b>. Its name is its base’s with them.`,
          ko: `마법 아이템에는 디아블로 II처럼 접두사, 접미사 또는 둘 다 붙습니다. 접두사는 <b>${pct(MAGIC_PREFIX)}</b>, 접미사는 <b>${pct(MAGIC_SUFFIX)}</b> 확률입니다. 이름은 기본 아이템 이름에 그것들을 붙인 것입니다.`,
        },
        {
          en: `A rare item has <b>${RARE_AFFIXES.least}</b> to <b>${RARE_AFFIXES.most}</b> affixes, at most <b>${RARE_AFFIXES.side}</b> prefixes and ${RARE_AFFIXES.side} suffixes, as in Diablo II: fewer only where its item level opens too few. Its name is two words from Diablo II’s lists for its kind of item.`,
          ko: `희귀 아이템에는 디아블로 II처럼 접사가 <b>${RARE_AFFIXES.least}</b>~<b>${RARE_AFFIXES.most}</b>개 붙으며, 접두사와 접미사는 각각 최대 <b>${RARE_AFFIXES.side}</b>개입니다. 아이템 레벨로 붙을 수 있는 접사가 너무 적을 때만 더 적게 붙습니다. 이름은 그 종류의 아이템에 맞는 디아블로 II의 단어 목록에서 두 단어를 골라 붙입니다.`,
        },
        {
          en: `An affix of a class’s skills (+1 to Fire Skills, +2 to Sorceress Skill Levels) rolls only for the class playing, or on another class’s own items. Diablo II rolls every class’s on anything. A Grand Charm’s skiller is the exception: any class’s (<a href="#charms">below</a>).`,
          ko: `직업 기술 접사(화염 기술 +1, 원소술사 기술 레벨 +2 등)는 플레이 중인 직업용으로만, 또는 다른 직업 전용 아이템에만 붙습니다. 디아블로 II에서는 어느 아이템에나 모든 직업의 것이 붙습니다. ${ko('Grand Charm')}의 스킬러만 예외로, 모든 직업의 것이 붙습니다(<a href="#charms">아래</a>).`,
        },
        {
          en: `An item holds one +skills affix at most, as in Diablo II. An Amazon’s own bow, spear or javelin can have one more +skills line from its base, as in Diablo II.`,
          ko: `디아블로 II처럼 아이템 하나에는 기술 접사가 최대 하나만 붙습니다. 아마존 전용 활, 창, 투창에는 디아블로 II처럼 기본 아이템 자체의 기술 줄이 하나 더 붙을 수 있습니다.`,
        },
        {
          en: `Some bases come with Diablo II’s random +skills to one class’s single skills, as in Diablo II, on a magic or rare item or a runeword, never a unique or set item: a Paladin’s sceptre, a Necromancer’s wand or head, a Sorceress’s staff or orb, a Barbarian’s helm, a Druid’s pelt and some of the Assassin’s claws. Up to <b>${MAX_STAFF_MODS}</b> of that class’s skills, +1 to +${STAFF_MOST} each (“+3 to Battle Orders (Barbarian Only)”), and most such items have at least one. The higher the item level, the later the skills. They come from the base, beside its affixes and its one +skills affix. They raise that class’s skills as any line that gives one skill by name does (<a href="#requirements">below</a>), and do nothing for another class.`,
          ko: `일부 기본 아이템에는 디아블로 II처럼 한 직업의 개별 기술에 대한 무작위 기술 보너스가 붙습니다. 마법, 희귀 아이템과 룬어에 붙으며, 고유 아이템과 세트 아이템에는 붙지 않습니다. 성기사 셉터, 강령술사 원드와 머리, 원소술사 지팡이와 오브, 야만용사 투구, 드루이드 모피, 그리고 일부 암살자 발톱입니다. 그 직업의 기술 최대 <b>${MAX_STAFF_MODS}</b>개에 각각 +1~+${STAFF_MOST}가 붙으며(“${ko('+3 to Battle Orders (Barbarian Only)')}”), 이런 아이템은 대부분 하나 이상 있습니다. 아이템 레벨이 높을수록 더 늦게 배우는 기술이 붙습니다. 접사와 기술 접사 하나와는 별개로 기본 아이템에서 옵니다. 기술 하나를 이름으로 주는 줄처럼 그 직업의 기술을 올리며(<a href="#requirements">아래</a>), 다른 직업에게는 아무 효과가 없습니다.`,
        },
        {
          en: `A unique is one of Diablo II’s named items, with its own properties rolled in Diablo II’s ranges. A set item is one piece of one of Diablo II’s sets, with its own properties and green bonuses for wearing more of its set.`,
          ko: `고유 아이템은 디아블로 II의 이름 있는 아이템으로, 디아블로 II의 범위 안에서 고유한 속성이 정해집니다. 세트 아이템은 디아블로 II 세트의 한 부분이며, 고유한 속성과 함께 세트를 더 많이 착용하면 켜지는 녹색 보너스가 있습니다.`,
        },
        {
          en: `A runeword is one of Diablo II’s runewords, its name in gold as in Diablo II. It drops already made, its runes in its sockets (<a href="#runewords">below</a>).`,
          ko: `룬어는 디아블로 II의 룬어 중 하나이며, 디아블로 II처럼 이름이 금색입니다. 홈에 룬이 박힌 완성된 상태로 떨어집니다(<a href="#runewords">아래</a>).`,
        },
        {
          en: `Charms are magic or unique, never rare.`,
          ko: `부적은 마법 또는 고유 등급만 있으며, 희귀 등급은 없습니다.`,
        },
        {
          en: `A crafted item never drops: ${craftLink.en} makes it, one a run. No rune is ever an item: a rune is only ever part of a runeword. Sockets take jewels (<a href="#sockets">below</a>).`,
          ko: `제작 아이템은 떨어지지 않으며, ${craftLink.ko}에서 판마다 하나씩 만듭니다. 룬은 아이템으로 나오지 않습니다. 룬은 룬어의 일부로만 있습니다. 홈에는 주얼을 넣습니다(<a href="#sockets">아래</a>).`,
        },
        {
          en: `Items have no durability and never break.`,
          ko: `아이템에는 내구도가 없으며 부서지지 않습니다.`,
        },
      ],
    },
    {
      id: 'item-box',
      title: { en: 'Reading an item box', ko: '아이템 정보 읽기' },
      rules: [
        {
          en: `Hover an item, or tap it on a touch screen, to see its box: Diablo II’s own lines in Diablo II’s colours.`,
          ko: `아이템 위에 마우스를 올리거나 터치 화면에서 누르면 정보 창이 나옵니다. 디아블로 II의 문구가 디아블로 II의 색으로 표시됩니다.`,
        },
        {
          en: `The name is in its rarity’s colour. A rare, set, unique, crafted or runeword item shows its base under the name, a runeword’s in grey.`,
          ko: `이름은 등급의 색으로 표시됩니다. 희귀, 세트, 고유, 제작 아이템과 룬어는 이름 아래에 기본 아이템이 표시되며, 룬어의 기본 아이템은 회색입니다.`,
        },
        {
          en: `The base’s own lines (defense, damage, a shield’s Chance to Block) are white, or blue where a property raises them. Properties are blue.`,
          ko: `기본 아이템 자체의 줄(방어력, 피해, 방패의 막기 확률)은 흰색이며, 속성이 그 값을 올리면 파란색입니다. 속성은 파란색입니다.`,
        },
        {
          en: `A line Charsi’s Forge tempered is orange, with how many times after it, as “×3”, and the box ends on the item’s tempers against the most it can hold, as “${tempered.en}” (<a href="@wiki/charsis-forge/">Charsi’s Forge</a>).`,
          ko: `찰시의 대장간에서 강화한 줄은 주황색이며, 뒤에 강화 횟수가 “×3”처럼 붙고, 정보 창 끝에는 아이템의 강화 횟수와 최대 횟수가 “${tempered.ko}”처럼 표시됩니다(<a href="@wiki/charsis-forge/">찰시의 대장간</a>).`,
        },
        {
          en: `Red is what your class can’t use: another class’s own item (“(Sorceress Only)”) or a line of another class’s skills.`,
          ko: `빨간색은 내 직업이 쓸 수 없는 것입니다. 다른 직업 전용 아이템(“${ko('(Sorceress Only)')}”)이나 다른 직업의 기술 줄입니다.`,
        },
        {
          en: `Grey is a Diablo II property that does nothing in this game, such as one that repairs durability. An item that is indestructible in Diablo II says “Indestructible” in blue after its properties, as Diablo II’s box does, though nothing breaks here.`,
          ko: `회색은 이 게임에서 아무 효과가 없는 디아블로 II의 속성입니다. 내구도를 수리하는 속성 같은 것입니다. 디아블로 II에서 파괴되지 않는 아이템은 디아블로 II의 정보 창처럼 속성 뒤에 파란색 “${ko('Indestructible')}” 줄이 붙지만, 이 게임에서는 원래 아무것도 부서지지 않습니다.`,
        },
        {
          en: `A property that grows with your level (“Based on Character Level”) reads at your hero’s level. Between runs that is the level your next run starts at, in a store’s wares too.`,
          ko: `캐릭터 레벨에 따라 커지는 속성(“캐릭터 레벨에 비례”)은 영웅의 레벨 기준으로 표시됩니다. 판 사이에는 다음 판이 시작되는 레벨 기준이며, 상점의 물건도 마찬가지입니다.`,
        },
        {
          en: `Hold Alt over a box, or turn on STAT RANGES in the video options, to see after each rolled line in grey what it could have rolled, as “[10-30]”. The Shift compare’s boxes show them too.`,
          ko: `정보 창 위에서 Alt를 누르고 있거나 비디오 설정에서 ${ko('STAT RANGES')}를 켜면, 정해진 줄마다 뒤에 회색으로 나올 수 있는 범위가 “[10-30]”처럼 표시됩니다. Shift 비교 창에도 표시됩니다.`,
        },
        {
          en: `A set item lists its green bonuses, then its set’s name in gold, each piece of the set (green where you wear it, red where you don’t) and the set’s own bonuses. A bonus that is on shows in green or gold, one that is off in grey.`,
          ko: `세트 아이템에는 녹색 보너스, 금색 세트 이름, 세트의 각 부분(착용 중이면 녹색, 아니면 빨간색), 세트 자체의 보너스가 차례로 표시됩니다. 켜진 보너스는 녹색이나 금색, 꺼진 보너스는 회색입니다.`,
        },
        {
          en: `A runeword’s box spells its runes in gold under its base, as Diablo II’s does (“'JahIthBer'”), and ends on “${socketed.en} (3)”, or “${etherealSocketed.en} (3)” on an ethereal one.`,
          ko: `룬어의 정보 창에는 디아블로 II처럼 기본 아이템 아래에 룬이 금색으로 적히며(“'JahIthBer'”), 끝에 “${socketed.ko} (3)”, 무형이면 “${etherealSocketed.ko} (3)”이 붙습니다.`,
        },
        {
          en: `Beside Diablo II’s lines, a unique’s, a set item’s or a runeword’s box says under its name whether your stash’s Uniques tab holds one: “${notKept.en}” in purple, “${kept.en}” in grey.`,
          ko: `디아블로 II의 줄 외에, 고유 아이템, 세트 아이템, 룬어의 정보 창에는 이름 아래에 보관함의 고유 탭에 같은 것이 있는지 표시됩니다. 없으면 보라색 “${notKept.ko}”, 있으면 회색 “${kept.ko}”입니다.`,
        },
        {
          en: `The foot of the box says what Charsi pays for it. Wirt’s Leg and the quest items she won’t buy have no price.`,
          ko: `정보 창 맨 아래에는 ${josa(ko('Charsi'), '이', '가')} 사 주는 가격이 표시됩니다. ${josa(leg.ko, '과', '와')} 찰시가 사지 않는 퀘스트 아이템에는 가격이 없습니다.`,
        },
        {
          en: `An item that fails the game’s checks (a value it can’t roll, an edited save) has a red border and a red “Not legit” line saying why. Worn (in either weapon set), in your Charms window or on your mercenary, it keeps your runs off the online boards.`,
          ko: `게임의 검사를 통과하지 못한 아이템(나올 수 없는 값, 수정된 저장 데이터)은 빨간 테두리와 이유를 적은 빨간 “인정 안 됨” 줄이 붙습니다. 착용하거나(어느 무기 세트든) 부적 창에 두거나 용병이 착용하면 판이 온라인 순위표에 오르지 않습니다.`,
        },
      ],
    },
    {
      id: 'requirements',
      title: { en: 'No requirements', ko: '착용 조건 없음' },
      rules: [
        {
          en: `Unlike Diablo II, no item asks you a level, Strength or Dexterity. Every item you can wear works from level 1, since your level starts at 1 each run and your gear stays.`,
          ko: `디아블로 II와 달리 어떤 아이템도 레벨, 힘, 민첩을 요구하지 않습니다. 판마다 레벨은 1부터 시작하고 장비는 남기 때문에, 착용할 수 있는 모든 아이템이 1레벨부터 효과를 냅니다.`,
        },
        {
          en: `The box still shows Diablo II’s Required Level, in white.`,
          ko: `정보 창에는 디아블로 II의 ${ko('Required Level:').replace(/:$/, '')}이 흰색으로 계속 표시됩니다.`,
        },
        {
          en: `Only a class’s own items refuse other classes, as in Diablo II: an orb is the Sorceress’s alone. Another class’s skills on an item don’t stop you wearing it. A line of another class’s skill levels (+2 to Sorceress Skill Levels) does nothing for you.`,
          ko: `디아블로 II처럼 직업 전용 아이템만 다른 직업이 착용할 수 없습니다. 오브는 원소술사 전용입니다. 다른 직업의 기술이 붙은 아이템은 착용할 수 있습니다. 다른 직업의 기술 레벨 줄(원소술사 기술 레벨 +2 등)은 아무 효과가 없습니다.`,
        },
        {
          en: `A line that gives one skill by name (Enigma’s +1 to Teleport) works for any class, as in Diablo II, whether or not you have learned the skill. It gives that many levels on every class: +18 to Fire Ball is level 18 on a Necromancer, a Barbarian or a Sorceress. A line of your own class’s skill raises that skill once your hero holds it; until then your gear casts it at those levels. A skill it evolved into doesn’t stop it, as in Diablo II, where both stay learned: +3 to Glacial Spike casts Glacial Spike beside your Blizzard, and adds nothing to Blizzard. Another class’s skill your gear always casts. Either way a skill casts on its own recharge, a passive holds while you wear it, and your +all skills raise both. A spell from your gear grows with its levels as your own skills grow with +skills, faster for a Sorceress, Necromancer, Druid or Assassin, so the same line deals less on a Barbarian. Teleport cast this way carries you into the pack nearby, never away from the monsters you fight. In a run the skills your gear casts stand in a row under your passives, where a right-click rests one, as your own skills rest.`,
          ko: `기술 하나를 이름으로 주는 줄(${ko('Enigma')}의 순간이동 +1 등)은 디아블로 II처럼 기술을 배웠든 아니든 모든 직업에게 효과가 있습니다. 어느 직업이든 그만큼 레벨을 줍니다. 화염구 +18은 강령술사, 야만용사, 원소술사 모두에게 18레벨입니다. 내 직업의 기술 줄은 영웅이 그 기술을 가지면 그 기술을 올리고, 그 전까지는 장비가 그 레벨로 기술을 시전합니다. 그 기술에서 진화한 기술을 가져도 마찬가지입니다. 디아블로 II에서는 둘 다 배운 채로 남기 때문입니다. ${ko('Glacial Spike')} +3은 ${ko('Blizzard')} 옆에서 ${ko('Glacial Spike')}를 시전하고, ${ko('Blizzard')}에는 아무것도 더하지 않습니다. 다른 직업의 기술은 항상 장비가 시전합니다. 어느 쪽이든 기술은 자체 재사용 대기 시간마다 시전되고, 지속 효과는 착용하는 동안 유지되며, 모든 기술 +로 둘 다 레벨이 오릅니다. 장비가 시전하는 주문은 내 기술이 기술 +로 강해지듯 레벨에 따라 강해지며, 원소술사, 강령술사, 드루이드, 암살자에게서 더 빨리 강해지므로 같은 줄도 야만용사에게서는 피해가 적습니다. 이렇게 시전되는 순간이동은 싸우는 괴물에게서 멀어지지 않고 근처의 무리 속으로 데려갑니다. 판에서는 장비가 시전하는 기술이 지속 효과 아래 한 줄에 표시되며, 내 기술처럼 오른쪽 클릭으로 쉬게 할 수 있습니다.`,
        },
        {
          en: `The Barbarian can hold a second one-handed weapon in the shield’s place, and swings a two-handed sword in one hand. The Assassin can hold a second claw. Right-click puts it into the empty left hand. As in Diablo II, each hand strikes with its own weapon’s damage and attack properties: elements, poison, Attack Rating, life leech, Crushing Blow, Deadly Strike, Open Wounds and its chances to cast on striking. Both weapons’ Increased Attack Speed and mana leech count at half.`,
          ko: `야만용사는 방패 자리에 한손 무기를 하나 더 들 수 있으며, 양손 검을 한 손으로 휘두릅니다. 암살자는 발톱을 하나 더 들 수 있습니다. 오른쪽 클릭하면 비어 있는 왼손에 듭니다. 디아블로 II처럼 각 손은 그 무기의 피해와 공격 속성으로 공격합니다. 원소 피해, 독, 명중률, 생명력 흡수, 강타, 치명타, 상처 악화, 타격 시 시전 확률이 그렇습니다. 두 무기의 공격 속도 증가와 마나 흡수는 절반씩 적용됩니다.`,
        },
        {
          en: `The mercenary is the one exception: his gear asks Diablo II’s requirements of him (<a href="#mercenary">below</a>).`,
          ko: `용병만 예외입니다. 용병의 장비는 디아블로 II의 착용 조건을 요구합니다(<a href="#mercenary">아래</a>).`,
        },
      ],
    },
    {
      id: 'drops',
      title: { en: 'What drops items', ko: '아이템이 나오는 곳' },
      rules: [
        {
          en: `A plain monster drops an item now and then, likelier the higher its level, but at most one every <b>${HORDE_GAP / 60}</b> minutes, however fast you kill. In ${siegeLink.en} the wait is <b>${Number((HORDE_GAP / siegeItems(1) / 60).toFixed(1))}</b> minutes at tier 1 and shrinks each tier deeper: <b>${Number((HORDE_GAP / siegeItems(100) / 60).toFixed(1))}</b> at tier 100.`,
          ko: `일반 괴물은 가끔 아이템을 떨어뜨리며, 레벨이 높을수록 확률이 높습니다. 그러나 얼마나 빨리 처치하든 <b>${HORDE_GAP / 60}</b>분에 최대 하나입니다. ${siegeLink.ko}에서는 1단계에서 <b>${Number((HORDE_GAP / siegeItems(1) / 60).toFixed(1))}</b>분이며, 단계가 깊어질수록 짧아져 100단계에서는 <b>${Number((HORDE_GAP / siegeItems(100) / 60).toFixed(1))}</b>분입니다.`,
        },
        {
          en: `A champion drops an item <b>${pct(ITEM_CHANCE.champion)}</b> of the time and a unique monster <b>${pct(ITEM_CHANCE.unique)}</b>, times the share below: the field sends far more elite packs than a Diablo II area.`,
          ko: `정예 괴물은 <b>${pct(ITEM_CHANCE.champion)}</b>, 고유 괴물은 <b>${pct(ITEM_CHANCE.unique)}</b> 확률로 아이템을 떨어뜨리며, 여기에 아래 비율이 곱해집니다. 필드에는 디아블로 II의 지역보다 훨씬 많은 정예 무리가 나오기 때문입니다.`,
        },
        {
          en: `A super unique or a quest unique (Bishibosh, the Smith, Radament) drops an item <b>${pct(ITEM_CHANCE.unique)}</b> of the time on every difficulty, and <b>${pct(ITEM_CHANCE.unique * siegeItems(1))}</b> at ${siege.en}’s tier 1.`,
          ko: `특수 고유 괴물과 퀘스트 고유 괴물(${['Bishibosh', 'The Smith', 'Radament'].map(ko).join(', ')})은 모든 난이도에서 <b>${pct(ITEM_CHANCE.unique)}</b>, ${siege.ko} 1단계에서는 <b>${pct(ITEM_CHANCE.unique * siegeItems(1))}</b> 확률로 아이템을 떨어뜨립니다.`,
        },
        {
          en: `An act boss always drops two items, each rare or better.`,
          ko: `막 우두머리는 항상 아이템 두 개를 떨어뜨리며, 각각 희귀 이상입니다.`,
        },
        {
          en: `${cowKing === 1 ? 'The Cow King always drops an item' : 'The Cow King drops an item'}, magic or better, by his own Diablo II treasure class.`,
          ko: `${josa(ko('The Cow King'), '은', '는')}${cowKing === 1 ? ' 항상' : ''} 자신의 디아블로 II 보물 등급에 따라 마법 이상 아이템을 떨어뜨립니다.`,
        },
        {
          en: `In a Terror tier the ubers drop Diablo II’s own and no other item: the Diablo Clone drops Annihilus, a Pandemonium level’s uber his organ in place of an act boss’s two items, and Uber Tristram’s Prime Evils, as the last of them falls, the Hellfire Torch and a ${QUEST_ITEMS.standard.name}. The Countess, the Summoner and Nihlathak can drop a key beside their items (<a href="@wiki/ubers/">The ubers</a>).`,
          ko: `공포 영역 단계에서 우버 보스는 디아블로 II의 것만 떨어뜨리고 다른 아이템은 떨어뜨리지 않습니다. 디아블로 클론은 ${josa(ko('Annihilus'), '을', '를')}, 판데모니움 지역의 우버는 막 우두머리의 아이템 두 개 대신 자신의 장기를, ${ko('Uber Tristram')}의 대악마들은 마지막 하나가 쓰러질 때 ${josa(ko('Hellfire Torch'), '과', '와')} ${josa(ko(QUEST_ITEMS.standard.name), '을', '를')} 떨어뜨립니다. ${josa(['The Countess', 'The Summoner', 'Nihlathak'].map(ko).join(', '), '은', '는')} 아이템과 별도로 열쇠를 떨어뜨릴 수 있습니다(<a href="@wiki/ubers/">우버 보스</a>).`,
        },
        {
          en: `The <a href="@wiki/a-run/#thief">treasure thief</a>, caught, always drops <b>${THIEF_ITEMS}</b> items, each rolled as a champion’s, with <b>+${THIEF_MAGIC_FIND}%</b> Magic Find on top of yours, and a stack of the ${TERROR_ESSENCE} (<a href="@wiki/charsis-forge/#essence">Charsi’s Forge</a>).`,
          ko: `<a href="@wiki/a-run/#thief">보물 도둑</a>을 잡으면 항상 아이템 <b>${THIEF_ITEMS}</b>개를 떨어뜨립니다. 각각 정예 괴물의 드롭으로 정해지며, 내 마법 발견에 <b>+${THIEF_MAGIC_FIND}%</b>가 더해집니다. ${ko(TERROR_ESSENCE)} 한 묶음도 떨어뜨립니다(<a href="@wiki/charsis-forge/#essence">찰시의 대장간</a>).`,
        },
        {
          en: `A monster’s <a href="@wiki/a-run/#chests">chest</a> holds an item only when it has nothing else left to give: a champion’s drop, an act boss’s chest a unique’s.`,
          ko: `괴물이 남긴 <a href="@wiki/a-run/#chests">상자</a>는 줄 것이 아무것도 남지 않았을 때만 아이템을 줍니다. 정예 괴물의 드롭이며, 막 우두머리의 상자는 고유 괴물의 드롭입니다.`,
        },
        {
          en: `Barrels, urns, the chests on the field and the scenery you open (caskets, corpses, hidden stashes) hold an item, magic or better, <b>${pct(ITEM_CHANCE.breakable)}</b> of the time.`,
          ko: `통, 항아리, 들판의 상자, 열 수 있는 배경 물체(함, 시체, 숨겨진 보관함)는 <b>${pct(ITEM_CHANCE.breakable)}</b> 확률로 마법 이상 아이템을 줍니다.`,
        },
        {
          en: `Baal’s clone and his tentacles drop nothing, not even experience, nor do the Pit Lords Diablo brings out in Uber Tristram. The monsters that fall with an act boss leave their experience, but no item, gold or chest.`,
          ko: `${ko('Baal')}의 분신과 촉수, ${ko('Uber Tristram')}에서 디아블로가 내보내는 ${both('monster:Pit Lord').ko ?? '지옥군주'}는 경험치도 남기지 않고 아무것도 떨어뜨리지 않습니다. 막 우두머리와 함께 쓰러지는 괴물은 경험치는 남기지만 아이템, 골드, 상자는 떨어뜨리지 않습니다.`,
        },
        {
          en: `Each kind of weapon your class doesn’t use, and each class’s own items but yours, drops <b>${pct(OTHER_KIND_WEIGHT)}</b> as often as your class’s own. Staves are every class’s, and so are armour and jewellery.`,
          ko: `내 직업이 쓰지 않는 무기 종류와 다른 직업 전용 아이템은 내 직업의 것보다 <b>${pct(OTHER_KIND_WEIGHT)}</b>의 빈도로 나옵니다. 지팡이는 모든 직업의 것이며, 방어구와 장신구도 마찬가지입니다.`,
        },
        {
          en: `The Horadric Codex drops by a roll of its own (<a href="@wiki/skill-systems/#modifiers">Skill systems</a>).`,
          ko: `${ko('Horadric Codex')}는 따로 판정하여 떨어집니다(<a href="@wiki/skill-systems/#modifiers">기술 체계</a>).`,
        },
        {
          en: `A Terror tier drops all run, and so do the Cow tier, the Pandemonium levels and Uber Tristram. Their item chances (a plain monster’s, an elite’s, a super unique’s) start at <b>${pct(TERROR_ELITE_SHARE)}</b> of Hell’s and grow <b>${PAY_PER_TIER.items}%</b> a tier: tier 1 at <b>${pct(terrorItems(1))}</b>, tier 50 at <b>${pct(terrorItems(50))}</b>, tier ${hellItemsTier(TERROR_ELITE_SHARE)} at Hell’s own, and more past it (<a href="@wiki/terror/#pit">Terror tiers</a>).`,
          ko: `공포 영역 단계는 판 내내 아이템을 떨어뜨리며, 젖소 단계, 판데모니움 지역, ${ko('Uber Tristram')}도 마찬가지입니다. 아이템 확률(일반 괴물, 정예, 특수 고유 괴물)은 지옥의 <b>${pct(TERROR_ELITE_SHARE)}</b>에서 시작해 단계마다 <b>${PAY_PER_TIER.items}%</b>씩 오릅니다. 1단계는 <b>${pct(terrorItems(1))}</b>, 50단계는 <b>${pct(terrorItems(50))}</b>, ${hellItemsTier(TERROR_ELITE_SHARE)}단계는 지옥과 같고, 그 뒤로는 더 높습니다(<a href="@wiki/terror/#pit">공포 영역 단계</a>).`,
        },
        {
          en: `${siegeLink.en} drops all run. Its item chances (a plain monster’s, an elite’s, a super unique’s) start at <b>${pct(SIEGE_ELITE_SHARE)}</b> of Hell’s and grow <b>${PAY_PER_TIER.items}%</b> a tier: tier 1 at <b>${pct(siegeItems(1))}</b>, tier ${siegeHell} at Hell’s own, tier 100 at <b>${pct(siegeItems(100))}</b>. ${infernal.en}’s are <b>${times(INFERNAL_SHARE)}</b> those.`,
          ko: `${siegeLink.ko}은 판 내내 아이템을 떨어뜨립니다. 아이템 확률(일반 괴물, 정예, 특수 고유 괴물)은 지옥의 <b>${pct(SIEGE_ELITE_SHARE)}</b>에서 시작해 단계마다 <b>${PAY_PER_TIER.items}%</b>씩 오릅니다. 1단계는 <b>${pct(siegeItems(1))}</b>, ${siegeHell}단계는 지옥과 같고, 100단계는 <b>${pct(siegeItems(100))}</b>입니다. ${infernal.ko}은 그 <b>${INFERNAL_SHARE}배</b>입니다.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Where', ko: '장소' },
            { en: 'Elites’ share', ko: '정예 비율' },
            { en: 'Champion’s item', ko: '정예 괴물 아이템' },
            { en: 'Unique monster’s item', ko: '고유 괴물 아이템' },
          ],
          rows: [
            ...DIFFICULTIES.map((d) => [
              DIFFICULTY_NAME[d],
              pct(ELITE_ITEM_SHARE[d]),
              pct(ITEM_CHANCE.champion * ELITE_ITEM_SHARE[d]),
              pct(ITEM_CHANCE.unique * ELITE_ITEM_SHARE[d]),
            ]),
            [
              { en: `${siege.en}, tier 1`, ko: `${siege.ko} 1단계` },
              pct(ELITE_ITEM_SHARE.hell * siegeItems(1)),
              pct(ITEM_CHANCE.champion * ELITE_ITEM_SHARE.hell * siegeItems(1)),
              pct(ITEM_CHANCE.unique * ELITE_ITEM_SHARE.hell * siegeItems(1)),
            ],
            [
              { en: `${siege.en}, tier 100`, ko: `${siege.ko} 100단계` },
              pct(ELITE_ITEM_SHARE.hell * siegeItems(100)),
              pct(ITEM_CHANCE.champion * ELITE_ITEM_SHARE.hell * siegeItems(100)),
              pct(ITEM_CHANCE.unique * ELITE_ITEM_SHARE.hell * siegeItems(100)),
            ],
          ],
          numeric: true,
        },
      ],
    },
    {
      id: 'item-level',
      title: { en: 'Item level', ko: '아이템 레벨' },
      intro: {
        en: 'An item’s level decides which uniques, set items, runewords and affixes it can be. Here are each act’s item levels on each difficulty, its areas’ lowest to highest, then its boss’s.',
        ko: '아이템 레벨은 그 아이템이 될 수 있는 고유 아이템, 세트 아이템, 룬어, 접사를 정합니다. 아래는 난이도별 각 막의 아이템 레벨로, 지역의 최저~최고, 그리고 막 우두머리의 레벨입니다.',
      },
      rules: [
        {
          en: `As in Diablo II, a drop’s item level is the level of the monster that dropped it: its area’s monster level on the difficulty you play.`,
          ko: `디아블로 II처럼 드롭의 아이템 레벨은 그것을 떨어뜨린 괴물의 레벨, 즉 플레이 중인 난이도에서 그 지역의 괴물 레벨입니다.`,
        },
        {
          en: `A champion’s drop is <b>${ELITE_LEVELS.champion}</b> levels higher, a unique monster’s and its minions’ <b>${ELITE_LEVELS.unique}</b>, as in Diablo II.`,
          ko: `디아블로 II처럼 정예 괴물의 드롭은 <b>${ELITE_LEVELS.champion}</b>레벨, 고유 괴물과 그 하수인의 드롭은 <b>${ELITE_LEVELS.unique}</b>레벨 높습니다.`,
        },
        {
          en: `An act boss drops at his own monster level, so Baal’s drops can be uniques the act’s monsters never reach. A boss or super unique that rose to meet your level drops at the level it stood at.`,
          ko: `막 우두머리는 자신의 괴물 레벨로 드롭하므로, ${ko('Baal')}의 드롭은 막의 괴물이 닿지 못하는 고유 아이템일 수 있습니다. 내 레벨에 맞춰 올라온 우두머리나 특수 고유 괴물은 올라온 레벨로 드롭합니다.`,
        },
        {
          en: `A <a href="@wiki/terror/#monsters">Terror tier</a> drops at its monster level, ${siege.en} at its tier’s as the tier rises, and ${farm.en.replace(/^The /, 'the ')} at its own.`,
          ko: `<a href="@wiki/terror/#monsters">공포 영역 단계</a>는 그 단계의 괴물 레벨로, ${josa(siege.ko, '은', '는')} 오르는 단계에 따라 그 단계의 레벨로, ${josa(farm.ko, '은', '는')} 그 자체의 레벨로 드롭합니다.`,
        },
        {
          en: `No item level goes past <b>${MAX_ITEM_LEVEL}</b>.`,
          ko: `아이템 레벨은 최대 <b>${MAX_ITEM_LEVEL}</b>입니다.`,
        },
        {
          en: `Which bases a drop can be goes by its monster’s Diablo II treasure class: deeper areas drop exceptional and elite bases.`,
          ko: `드롭이 될 수 있는 기본 아이템은 괴물의 디아블로 II 보물 등급에 따릅니다. 깊은 지역일수록 확장, 정예 기본 아이템이 나옵니다.`,
        },
        {
          en: `What an item sells for goes by where it dropped, never by how long you have played: <b>${price('magic')}</b> gold for a magic item, <b>${price('rare')}</b> for a rare, <b>${price('set')}</b> for a set item and <b>${price('unique')}</b> for a unique or a runeword, plus twice its price level.`,
          ko: `아이템의 판매 가격은 플레이 시간이 아니라 떨어진 곳에 따라 정해집니다. 마법 아이템 <b>${price('magic')}</b>, 희귀 <b>${price('rare')}</b>, 세트 <b>${price('set')}</b>, 고유 아이템과 룬어 <b>${price('unique')}</b> 골드에 가격 레벨의 두 배를 더합니다.`,
        },
        {
          en: `Its price level is its item level <b>${priceOffset('normal')}</b> on Normal (never below 0), <b>+${priceOffset('nightmare')}</b> on Nightmare and <b>+${priceOffset('hell')}</b> in Hell. In a Terror tier or ${siege.en} it is <b>${terrorPrice.from}</b> plus <b>${terrorPrice.per}</b> a tier, up to tier ${TERROR_PRICE_TOP}’s <b>${priceLevel('hell', 0, TERROR_PRICE_TOP)}</b>. Deeper tiers drop more items, but each sells for no more than at tier ${TERROR_PRICE_TOP}.`,
          ko: `가격 레벨은 보통 난이도에서 아이템 레벨 <b>${priceOffset('normal')}</b>(0 미만이 되지 않음), 악몽에서 <b>+${priceOffset('nightmare')}</b>, 지옥에서 <b>+${priceOffset('hell')}</b>입니다. 공포 영역 단계와 ${siege.ko}에서는 <b>${terrorPrice.from}</b>에 단계마다 <b>${terrorPrice.per}</b>씩 더하며, ${TERROR_PRICE_TOP}단계의 <b>${priceLevel('hell', 0, TERROR_PRICE_TOP)}</b>까지 오릅니다. 더 깊은 단계는 아이템을 더 많이 떨어뜨리지만, 각 아이템은 ${TERROR_PRICE_TOP}단계보다 비싸게 팔리지 않습니다.`,
        },
      ],
      tables: [
        {
          head: [{ en: 'Act', ko: '막' }, ...DIFFICULTIES.map((d) => DIFFICULTY_NAME[d])],
          rows: ACTS.map((a, i) => [
            { en: `Act ${a.numeral}: ${a.boss.name}`, ko: `${i + 1}막: ${ko(a.boss.name)}` },
            ...DIFFICULTIES.map((d) => {
              const [low, high] = actLevels(i, d);
              return `${low}-${high} · ${ACT_BOSS_ITEM_LEVELS[d][i]}`;
            }),
          ]),
          numeric: true,
        },
      ],
    },
    {
      id: 'quality',
      title: { en: 'How a drop’s rarity is rolled', ko: '드롭의 등급 결정' },
      intro: {
        en: 'How much likelier each kind of drop makes a unique or a rare than Diablo II’s plain roll on the same base, before Magic Find and the Hell and Terror bonus, and the least it can be.',
        ko: '드롭 종류별로 같은 기본 아이템에 대한 디아블로 II의 기본 판정보다 고유, 희귀 아이템이 얼마나 더 잘 나오는지(마법 발견과 지옥, 공포 영역 보너스 적용 전)와 최저 등급입니다.',
      },
      rules: [
        {
          en: `As in Diablo II 1.14, a drop’s base is picked first, then its rarity is rolled on it: unique first, then set, then rare, then magic. The first roll that hits wins. Unlike Diablo II, a runeword roll comes between the unique and the set roll (<a href="#runewords">below</a>).`,
          ko: `디아블로 II 1.14처럼 드롭은 먼저 기본 아이템을 고른 뒤 그 위에서 등급을 굴립니다. 고유, 세트, 희귀, 마법 순서로 굴리며 처음 성공한 것이 등급이 됩니다. 디아블로 II와 달리 고유와 세트 판정 사이에 룬어 판정이 있습니다(<a href="#runewords">아래</a>).`,
        },
        {
          en: `Each roll is Diablo II’s: likelier the further the item level stands above the base’s own level. Exceptional and elite bases, and class items, have Diablo II’s own odds.`,
          ko: `각 판정은 디아블로 II와 같습니다. 아이템 레벨이 기본 아이템의 레벨보다 높을수록 잘 나옵니다. 확장, 정예 기본 아이템과 직업 전용 아이템은 디아블로 II의 고유 확률을 따릅니다.`,
        },
        {
          en: `Elites’ and act bosses’ drops are likelier unique and rare, as Diablo II’s treasure classes make them (table below).`,
          ko: `디아블로 II의 보물 등급처럼 정예와 막 우두머리의 드롭은 고유, 희귀 아이템이 더 잘 나옵니다(아래 표).`,
        },
        {
          en: `Every drop in Hell is about <b>${times(ENDGAME_UNIQUE.hell)}</b> as likely to be unique, a runeword or a set item, and in a Terror tier or ${siege.en} <b>${times(ENDGAME_UNIQUE.terror)}</b>. Normal and Nightmare have no such bonus.`,
          ko: `지옥의 모든 드롭은 고유 아이템, 룬어, 세트 아이템이 될 확률이 약 <b>${ENDGAME_UNIQUE.hell}배</b>, 공포 영역 단계와 ${siege.ko}에서는 <b>${ENDGAME_UNIQUE.terror}배</b>입니다. 보통과 악몽에는 이 보너스가 없습니다.`,
        },
        {
          // literal: the set items' rate against the uniques', measured, not computed (src/game/items.ts:6058-6068
          // SET_SHARE's comment, docs/balance/2026-10-25-set-rate.md): 0.4-0.6 set items a unique at every source, more at
          // high Magic Find. D2's own set roll is the likelier one (same comment).
          en: `Set items drop about half as often as uniques, from every source, a little more often with much Magic Find. Diablo II’s own odds make a set item likelier than a unique.`,
          ko: `세트 아이템은 모든 곳에서 고유 아이템의 절반 정도로 나오며, 마법 발견이 높으면 조금 더 자주 나옵니다. 디아블로 II의 확률로는 세트 아이템이 고유 아이템보다 잘 나옵니다.`,
        },
        {
          en: `A roll for a unique with none in reach yet (the first minutes of Normal) makes a rare instead. A set roll with none in reach makes a magic item (a rare from an act boss).`,
          ko: `아직 나올 수 있는 고유 아이템이 없으면(보통 난이도 초반) 고유 판정은 희귀 아이템이 됩니다. 나올 수 있는 세트 아이템이 없으면 세트 판정은 마법 아이템(막 우두머리는 희귀 아이템)이 됩니다.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Drop', ko: '드롭' },
            { en: 'Unique', ko: '고유' },
            { en: 'Rare', ko: '희귀' },
            { en: 'At least', ko: '최저 등급' },
          ],
          rows: boosts.map((b) => [b.name, times(b.unique), times(b.rare), b.least]),
          numeric: true,
        },
      ],
    },
    {
      id: 'magic-find',
      title: { en: 'Magic Find', ko: '마법 발견' },
      intro: {
        en: 'What Magic Find counts for on each roll, as Diablo II diminishes it. Magic items take all of it.',
        ko: '디아블로 II처럼 줄어든 마법 발견이 판정마다 적용되는 값입니다. 마법 아이템에는 전부 적용됩니다.',
      },
      rules: [
        {
          en: `Magic Find comes from your gear and charms, Charsi’s Magic Find ranks and the tier of a Terror tier or ${siege.en}: <b>+${PAY_PER_TIER.magicFind}%</b> a tier up to tier ${RAMP_TIER}, <b>+${PAY_PAST_RAMP.magicFind}%</b> a tier past it (<a href="@wiki/stats/#finding">Stats</a>). The Cow tier adds <b>+${COW_TIER_MAGIC_FIND}%</b> to the items that drop in it, its uniques The Stone of Jordan <b>${COW_TIER_SOJ} times</b> as often as elsewhere. A level 99 hero’s Experience Shrine gives <b>+${FORTUNE_MAGIC_FIND}%</b> Magic Find while it lasts, instead of experience.`,
          ko: `마법 발견은 장비와 부적, ${ko('Charsi')}의 마법 발견 단계, 공포 영역 단계나 ${siege.ko}의 단계(${RAMP_TIER}단계까지 단계마다 <b>+${PAY_PER_TIER.magicFind}%</b>, 그 뒤로는 단계마다 <b>+${PAY_PAST_RAMP.magicFind}%</b>)에서 얻습니다(<a href="@wiki/stats/#finding">수치</a>). 젖소 단계는 그곳에서 떨어지는 아이템에 <b>+${COW_TIER_MAGIC_FIND}%</b>를 더하고 그곳의 고유 아이템은 다른 곳보다 <b>${COW_TIER_SOJ}배</b> 자주 ${ko('The Stone of Jordan')}입니다. 레벨 99 영웅의 ${ko('Experience Shrine')}은 지속되는 동안 경험치 대신 마법 발견 <b>+${FORTUNE_MAGIC_FIND}%</b>를 줍니다.`,
        },
        {
          en: 'A monster you kill drops with your Magic Find alone: your mercenary’s does nothing for it. One he kills drops with his and yours added together, as in Diablo II, and either way your class’s items come likelier.',
          ko: '내가 처치한 괴물은 내 마법 발견만으로 아이템을 떨어뜨립니다. 용병의 마법 발견은 적용되지 않습니다. 용병이 처치한 괴물은 디아블로 II처럼 용병과 나의 마법 발견을 더해 떨어뜨리며, 어느 쪽이든 내 직업의 아이템이 더 잘 나옵니다.',
        },
        {
          en: `It counts whole on the magic roll. On the rare, set and unique rolls it counts less the more you have, as in Diablo II: Magic Find × k ÷ (Magic Find + k), with k <b>${MF_FACTOR.rare}</b> for rares, <b>${MF_FACTOR.set}</b> for set items and <b>${MF_FACTOR.unique}</b> for uniques. The runeword roll counts it as the unique roll does.`,
          ko: `마법 판정에는 전부 적용됩니다. 디아블로 II처럼 희귀, 세트, 고유 판정에는 많을수록 덜 적용됩니다. 마법 발견 × k ÷ (마법 발견 + k)이며, k는 희귀 <b>${MF_FACTOR.rare}</b>, 세트 <b>${MF_FACTOR.set}</b>, 고유 <b>${MF_FACTOR.unique}</b>입니다. 룬어 판정은 고유 판정과 같게 적용합니다.`,
        },
        {
          en: `Magic Find never makes a rarity likelier than Diablo II’s floor for it: with Magic Find alone, a ring is rare <b>1 in ${oneIn(1 / ringBest)}</b> at best.`,
          ko: `마법 발견은 디아블로 II의 등급별 한도를 넘어 확률을 올리지 않습니다. 마법 발견만으로는 반지가 희귀일 확률이 최대 <b>${oneIn(1 / ringBest)}분의 1</b>입니다.`,
        },
        {
          en: `The treasure thief’s <b>+${THIEF_MAGIC_FIND}%</b> is diminished the same way: <b>+${diminishedMagicFind(THIEF_MAGIC_FIND, MF_FACTOR.unique)}%</b> on the unique roll with no Magic Find of your own.`,
          ko: `보물 도둑의 <b>+${THIEF_MAGIC_FIND}%</b>도 같은 방식으로 줄어듭니다. 내 마법 발견이 없으면 고유 판정에는 <b>+${diminishedMagicFind(THIEF_MAGIC_FIND, MF_FACTOR.unique)}%</b>입니다.`,
        },
        {
          en: `Magic Find doesn’t touch a gamble’s odds, as in Diablo II.`,
          ko: `디아블로 II처럼 마법 발견은 도박 확률에 영향을 주지 않습니다.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Magic Find', ko: '마법 발견' },
            { en: 'Rare', ko: '희귀' },
            { en: 'Set', ko: '세트' },
            { en: 'Unique', ko: '고유' },
          ],
          rows: mf.map((m) => [`${m}%`, `${diminishedMagicFind(m, MF_FACTOR.rare)}%`, `${diminishedMagicFind(m, MF_FACTOR.set)}%`, `${diminishedMagicFind(m, MF_FACTOR.unique)}%`]),
          numeric: true,
        },
      ],
    },
    {
      id: 'uniques-and-sets',
      title: { en: 'Uniques and set items', ko: '고유 아이템과 세트 아이템' },
      rules: [
        {
          // Rainbow Facet has no name in ko.json, so it keeps its English one. The ubers' two (HOR-6135) are D2R's: its
          // Hellfire Torch is 지옥불 횃불, as its Infernal Torch is.
          en: `Every unique of Diablo II 1.14 but one is in the game, with Diablo II: Resurrected’s ${d2rUniques.join(', ')} and its Sunder Charms: <b>${uniques.length}</b> in all. The one left out is Rainbow Facet, a jewel. Annihilus and the Hellfire Torch are among them: the Diablo Clone drops Annihilus and Uber Tristram the Torch (<a href="@wiki/ubers/">The ubers</a>). Browse them in <a href="@wiki/items/uniques/">Uniques</a>.`,
          ko: `디아블로 II 1.14의 고유 아이템은 하나를 빼고 모두 게임에 있으며, 디아블로 II: 레저렉션의 ${d2rUniques.map(ko).join(', ')}, 파괴 부적까지 모두 <b>${uniques.length}</b>개입니다. 빠진 것은 주얼인 Rainbow Facet입니다. ${ko('Annihilus')}와 ${ko('Hellfire Torch')}도 그중에 있습니다. 디아블로 클론이 ${ko('Annihilus')}를, 우버 트리스트럼이 ${josa(ko('Hellfire Torch'), '을', '를')} 떨어뜨립니다(<a href="@wiki/ubers/">우버 보스</a>). <a href="@wiki/items/uniques/">고유 아이템</a>에서 볼 수 있습니다.`,
        },
        {
          en: `All <b>${SET_ITEMS.length - D2R_SET_ITEMS.length}</b> set items of Diablo II 1.14’s <b>${sets - d2rSets}</b> sets are in the game, and Diablo II: Resurrected’s ${[...new Set(D2R_SET_ITEMS.map((s) => s.set))].join(', ')}. Browse them in <a href="@wiki/items/sets/">Sets</a>.`,
          ko: `디아블로 II 1.14의 <b>${sets - d2rSets}</b>개 세트에 속한 세트 아이템 <b>${SET_ITEMS.length - D2R_SET_ITEMS.length}</b>개가 모두 게임에 있으며, 디아블로 II: 레저렉션의 ${[...new Set(D2R_SET_ITEMS.map((s) => s.set))].map(ko).join(', ')}도 있습니다. <a href="@wiki/items/sets/">세트</a>에서 볼 수 있습니다.`,
        },
        {
          en: `Unlike Diablo II, a unique drop can be any unique its item level reaches, on any base its treasure class reaches, not only one of the base that dropped.`,
          ko: `디아블로 II와 달리 고유 아이템 드롭은 떨어진 기본 아이템의 것만이 아니라, 아이템 레벨이 닿고 보물 등급이 닿는 기본 아이템의 모든 고유 아이템이 될 수 있습니다.`,
        },
        {
          en: `Each unique is weighed against the others on its base by the square root of Diablo II’s rarity: a Nagelring comes up <b>${nagel.toFixed(1)}</b> times for each Stone of Jordan, where Diablo II’s is ${Math.round(nagel * nagel)}.`,
          ko: `각 고유 아이템은 같은 기본 아이템의 다른 고유 아이템과 디아블로 II 희귀도의 제곱근으로 비교됩니다. ${ko('The Stone of Jordan')} 하나가 나올 때 ${josa(ko('Nagelring'), '은', '는')} <b>${nagel.toFixed(1)}</b>개 나오며, 디아블로 II에서는 ${Math.round(nagel * nagel)}개입니다.`,
        },
        {
          en: `Unlike Diablo II, a set item drop can be any set item in reach, on its own base, whatever base dropped. Set items on one base are weighed by Diablo II’s rarity: ${civerb.toFixed(0)} Civerb’s Icons come up for each Tal Rasha’s Adjudication.`,
          ko: `디아블로 II와 달리 세트 아이템 드롭은 떨어진 기본 아이템과 상관없이 나올 수 있는 모든 세트 아이템이 되며, 그 세트 아이템 자신의 기본 아이템으로 나옵니다. 같은 기본 아이템의 세트 아이템은 디아블로 II의 희귀도로 비교됩니다. ${ko("Tal Rasha's Adjudication")} 하나가 나올 때 ${ko("Civerb's Icon")} ${civerb.toFixed(0)}개가 나옵니다.`,
        },
        {
          en: `<b>${pct(own)}</b> of the time a unique drop is picked from your class’s own: its weapons and class items, and anyone’s armour and jewellery. A set item drop is any set item alike, whatever your class.`,
          ko: `고유 드롭은 <b>${pct(own)}</b> 확률로 내 직업의 것 중에서 고릅니다. 내 직업의 무기와 전용 아이템, 그리고 모든 직업의 방어구와 장신구입니다. 세트 아이템 드롭은 직업과 상관없이 모든 세트 아이템이 같습니다.`,
        },
        {
          en: `A unique more than <b>${OUTLEVELLED.levels}</b> levels below the drop’s item level comes up <b>${pct(OUTLEVELLED.weight)}</b> as often, so Hell mostly finds Hell’s. A set item comes as often at any item level, so every piece of a set is as easy to find.`,
          ko: `드롭의 아이템 레벨보다 <b>${OUTLEVELLED.levels}</b>레벨 넘게 낮은 고유 아이템은 <b>${pct(OUTLEVELLED.weight)}</b>의 빈도로 나오므로, 지옥에서는 주로 지옥의 것이 나옵니다. 세트 아이템은 아이템 레벨과 상관없이 같은 빈도로 나오므로, 한 세트의 모든 부위를 똑같이 찾을 수 있습니다.`,
        },
        {
          // literal: measured, not computed (docs/balance/2026-10-29-set-piece-odds.md, Hell's horde and Terror tier 1):
          // each base tier's median set item takes 0.6-2.7 times the drops of its median unique.
          en: `With set items half as common as uniques and fewer of them to find, a given set item comes about as often as a given unique of its base’s tier, an elite one up to three times as rarely, as measured in Hell and the Terror tiers.`,
          ko: `세트 아이템은 고유 아이템의 절반 정도로 나오지만 종류가 적어서, 특정 세트 아이템은 같은 등급 기본 아이템의 특정 고유 아이템과 비슷한 빈도로 나오며, 정예 아이템은 최대 세 배 드물게 나옵니다. 지옥과 공포 영역 단계에서 잰 값입니다.`,
        },
        {
          en: `${etherealNames.en} are always ethereal, as in Diablo II: their base damage is half again as high, and they ask a mercenary 10 less Strength and Dexterity. Their box ends on “${ETHEREAL_LINE}”, and their art is drawn see-through, on the floor, in the inventory and in a vendor’s Buy Back, as in Diablo II.`,
          ko: `디아블로 II처럼 ${josa(etherealNames.ko, '은', '는')} 항상 무형이며, 기본 피해가 1.5배이고 용병에게 요구하는 힘과 민첩이 10 낮습니다. 정보 창 끝에 “${game(ETHEREAL_LINE, '무형 (수리 불가)').ko}” 줄이 붙고, 디아블로 II처럼 바닥, 인벤토리, 상인의 되사기에서 반투명하게 그려집니다.`,
        },
        {
          en: `A set item’s green bonuses turn on as in Diablo II: its first with <b>2</b> of its set worn, the next with 3, and so on. Civerb’s Ward is the exception, as in Diablo II: each of its green bonuses goes with one particular other piece of its set. Trang-Oul’s Claws’ +25% to Poison Skill Damage and Civerb’s Cudgel’s Maximum Damage a level are always on, worn alone, as in Diablo II. The set’s own bonuses come with 2 pieces worn and more, and its full bonus with every piece.`,
          ko: `세트 아이템의 녹색 보너스는 디아블로 II처럼 켜집니다. 세트를 <b>2</b>개 착용하면 첫 번째, 3개면 다음 것이 켜지는 식입니다. 디아블로 II처럼 ${ko("Civerb's Ward")}만 예외로, 녹색 보너스마다 세트의 특정 부분 하나를 함께 착용해야 켜집니다. 디아블로 II처럼 ${ko("Trang-Oul's Claws")}의 독 기술 피해 +25%와 ${ko("Civerb's Cudgel")}의 레벨당 최대 피해는 혼자 착용해도 항상 켜집니다. 세트 자체의 보너스는 2개 이상 착용하면 나오고, 모두 착용하면 전체 세트 보너스가 나옵니다.`,
        },
        {
          en: `A piece counts once: two of the same ring are one piece. The mercenary’s pieces count for his own set, not yours, and only those he meets the requirements of.`,
          ko: `같은 부분은 한 번만 계산됩니다. 같은 반지 두 개는 하나입니다. 용병의 세트 아이템은 내 세트가 아니라 용병 자신의 세트로 계산되며, 용병이 착용 조건을 채운 것만 계산됩니다.`,
        },
      ],
    },
    {
      id: 'runewords',
      title: { en: 'Runewords', ko: '룬어' },
      rules: [
        {
          en: `All <b>${RUNEWORDS.length - d2rRunewords}</b> runewords of Diablo II 1.14 are in the game, the ladder’s among them, and <b>${d2rRunewords}</b> of Diablo II: Resurrected’s, such as Mist, Obsession, Plague, Mosaic and Metamorphosis: <b>${RUNEWORDS.length}</b> in all. Unlike Diablo II, each drops already made, as a unique does: no rune or white base is ever an item.`,
          ko: `디아블로 II 1.14의 룬어 <b>${RUNEWORDS.length - d2rRunewords}</b>개가 래더 전용을 포함해 모두 게임에 있으며, 디아블로 II: 레저렉션의 룬어 <b>${d2rRunewords}</b>개(${['Mist', 'Obsession', 'Plague', 'Mosaic', 'Metamorphosis'].map(ko).join(', ')} 등)도 있어 모두 <b>${RUNEWORDS.length}</b>개입니다. 디아블로 II와 달리 고유 아이템처럼 완성된 채로 떨어집니다. 룬과 일반 기본 아이템은 아이템으로 나오지 않습니다.`,
        },
        {
          // literal: measured, not computed (docs/balance/2026-10-28-runewords.md): 20,000 Hell drops at item level 85 gave
          // 532 uniques and 118 runewords, one runeword for every 4.5 uniques.
          en: `A drop rolls for a runeword right after its unique roll: the same roll with <b>${pct(RUNEWORD_SHARE)}</b> of the drop’s unique bonus (the table <a href="#quality">above</a>). Runewords come about once for every 4.5 uniques, as measured in Hell.`,
          ko: `드롭은 고유 판정 바로 뒤에 룬어 판정을 합니다. 같은 판정이지만 드롭의 고유 보너스(<a href="#quality">위</a>의 표)는 <b>${pct(RUNEWORD_SHARE)}</b>만 적용됩니다. 지옥에서 잰 값으로 룬어는 고유 아이템 약 4.5개마다 하나꼴로 나옵니다.`,
        },
        {
          en: `The <a href="@wiki/items/runewords/">Runewords</a> page has the rest: which runeword a drop can be and on which base, the runes’ levels, the ethereal ones, and every runeword with its runes and properties.`,
          ko: `나머지는 <a href="@wiki/items/runewords/">룬어</a> 페이지에 있습니다. 드롭이 어떤 룬어와 기본 아이템이 될 수 있는지, 룬의 레벨, 무형 룬어, 그리고 모든 룬어의 룬과 속성입니다.`,
        },
      ],
    },
    {
      id: 'charms',
      title: { en: 'Charms', ko: '부적' },
      intro: {
        en: 'Diablo II’s three charms: their size, and how far below the item level their affixes roll.',
        ko: '디아블로 II의 세 가지 부적: 크기와, 접사가 아이템 레벨보다 얼마나 낮게 정해지는지입니다.',
      },
      rules: [
        {
          en: `Charms are Diablo II’s Small, Large and Grand Charm, with every one of Diablo II’s charm affixes. A charm is magic (a prefix, a suffix or both) or unique, never rare.`,
          ko: `부적은 디아블로 II의 ${ko('Small Charm')}, ${ko('Large Charm')}, ${josa(ko('Grand Charm'), '이며', '며')}, 디아블로 II의 모든 부적 접사가 붙습니다. 부적은 마법(접두사, 접미사 또는 둘 다)이나 고유 등급이며, 희귀 등급은 없습니다.`,
        },
        {
          en: `Unlike Diablo II, a charm counts only while it lies in your Charms window, a <b>${CHARMS.columns}×${CHARMS.rows}</b> grid of your own, never anywhere else in the inventory. Your inventory stays free.`,
          ko: `디아블로 II와 달리 부적은 나만의 <b>${CHARMS.columns}×${CHARMS.rows}</b> 칸인 부적 창에 있을 때만 효과가 있으며, 인벤토리의 다른 곳에서는 효과가 없습니다. 그래서 인벤토리 공간은 그대로 남습니다.`,
        },
        {
          en: `The Charms window opens with H or its button on the inventory’s frame, in the paper doll’s place, though not beside the mercenary’s panel or in a trade window. Right-click a charm to move it between the inventory (or the open stash tab) and the window, which opens as one goes in. Beside the stash, where it can’t open, a line says where the charm went.`,
          ko: `부적 창은 H나 인벤토리 테두리의 버튼으로 열리며, 장비 칸 자리에 나옵니다. 용병 패널 옆이나 거래 창에서는 열리지 않습니다. 부적을 오른쪽 클릭하면 인벤토리(또는 열린 보관함 탭)와 부적 창 사이로 옮기며, 부적을 넣으면 창이 열립니다. 창이 열리지 않는 보관함 옆에서는 부적이 간 곳을 한 줄로 알려 줍니다.`,
        },
        {
          en: `Its box says “${charmLineText.en}”. Anywhere but the window it ends on “${idle.en}” in red. With a keyboard both lines end on the key that opens the window, “(H)”.`,
          ko: `정보 창에는 “${josa(charmLineText.ko, '”이라고', '”라고')} 표시됩니다. 부적 창이 아닌 곳에서는 끝에 빨간색으로 “${idle.ko}”라고 표시됩니다. 키보드를 쓸 때는 두 줄 끝에 창을 여는 키 “(H)”가 붙습니다.`,
        },
        {
          en: `Hover the window’s name to see everything its charms give, added up.`,
          ko: `부적 창의 이름 위에 마우스를 올리면 부적들이 주는 모든 효과의 합계가 보입니다.`,
        },
        {
          en: `Only charms go in the window. The stash never counts, and the mercenary gets nothing from charms.`,
          ko: `부적 창에는 부적만 넣을 수 있습니다. 보관함의 부적은 효과가 없으며, 용병은 부적의 효과를 받지 않습니다.`,
        },
        {
          en: `${gheed.name}, a Grand Charm of level <b>${gheed.lvl}</b>, drops as any unique of its level does, as the Sunder Charms do. Annihilus and the Hellfire Torch come from the ubers alone (<a href="@wiki/ubers/">The ubers</a>). Of each of the three, one counts at a time, as Diablo II lets a hero carry one, and the window refuses a second.`,
          ko: `${josa(ko(gheed.name), '은', '는')} 레벨 <b>${gheed.lvl}</b>의 ${ko('Grand Charm')}이며, 파괴 부적처럼 그 레벨의 다른 고유 아이템과 같이 떨어집니다. ${josa(ko('Annihilus'), '과', '와')} ${josa(ko('Hellfire Torch'), '은', '는')} 우버 보스에게서만 나옵니다(<a href="@wiki/ubers/">우버 보스</a>). 디아블로 II에서 하나만 지닐 수 있듯이 셋 모두 하나씩만 효과가 있으며, 부적 창은 두 번째를 받지 않습니다.`,
        },
        {
          en: `Diablo II: Resurrected’s Sunder Charms, ${SUNDER_CHARMS.join(', ')}, are Grand Charms of level <b>${sunderLevel}</b>, so they drop in Hell and the Terror tiers. Each breaks one element’s immunity while it lies in your Charms window: a monster immune to it is at <b>${SUNDERED}%</b> instead, and no longer immune. On physical, Amplify Damage and Decrepify then lower that in full. On an element, Conviction and Lower Resist still lower it by a fifth of their value, as in Diablo II: Resurrected. Your -% to Enemy Resistance comes last, in full (<a href="@wiki/damage/#resistances">Damage</a>). So the charm never leaves a monster more resistant than it would be without it. It costs you some of your own resistance to the same element. Your mercenary’s and summons’ hits break it too. A second of the same charm adds nothing.`,
          ko: `디아블로 II: 레저렉션의 파괴 부적 ${SUNDER_CHARMS.map(ko).join(', ')}은(는) 레벨 <b>${sunderLevel}</b>의 ${ko('Grand Charm')}이므로 지옥과 공포 영역 단계에서 떨어집니다. 부적 창에 있는 동안 한 속성의 면역을 깨뜨립니다. 그 속성에 면역인 괴물은 대신 <b>${SUNDERED}%</b>가 되어 더 이상 면역이 아닙니다. 물리라면 그 뒤에 ${ko('Amplify Damage')}과(와) ${ko('Decrepify')}이(가) 온전히 낮춥니다. 원소라면 디아블로 II: 레저렉션처럼 ${ko('Conviction')}과(와) ${ko('Lower Resist')}이(가) 여전히 그 수치의 5분의 1만큼 낮춥니다. 적 저항 감소는 마지막에 온전히 적용됩니다(<a href="@wiki/damage/#resistances">피해</a>). 그래서 부적이 괴물의 저항을 부적이 없을 때보다 높이지는 않습니다. 대신 같은 속성의 내 저항이 일부 깎입니다. 용병과 소환수의 공격도 면역을 깹니다. 같은 부적을 하나 더 넣어도 효과는 늘지 않습니다.`,
        },
        {
          en: `Its Reduces all Vendor Prices, added to the same line on the gear you wear (Edge’s, say; never your mercenary’s), takes that share off the gear, gambles, Imbue and Buy Back of Charsi and Gheed, and off Akara’s caster weapons. Not off Charsi’s ranks.`,
          ko: `그 아이템의 상점 가격 감소는 착용한 장비(예: ${ko('Edge')})의 같은 속성과 더해져(용병의 장비는 제외) ${ko('Charsi')}와 ${ko('Gheed')}의 장비, 도박, 마법 부여, 되사기와 ${ko('Akara')}의 시전 무기 가격에서 그만큼을 깎습니다. ${ko('Charsi')}의 단계 가격은 깎지 않습니다.`,
        },
        {
          en: `About one item in <b>${charmOneIn}</b> is a charm, each size a third of the time. Only drops give charms: no store sells one and no gamble offers one.`,
          ko: `아이템 약 <b>${charmOneIn}</b>개 중 하나가 부적이며, 크기마다 3분의 1입니다. 부적은 드롭으로만 얻습니다. 상점에서 팔지 않고 도박에도 나오지 않습니다.`,
        },
        {
          en: `A Grand Charm can roll a skiller: +1 to one of a class’s skill trees, any class’s, whoever finds it. Skillers roll from affix level <b>${skiller.level}</b> and ask Required Level ${skiller.req}, which you never need.`,
          ko: `${ko('Grand Charm')}에는 스킬러가 붙을 수 있습니다. 누가 찾든 모든 직업 중 한 직업의 기술 트리 하나에 +1입니다. 스킬러는 접사 레벨 <b>${skiller.level}</b>부터 붙으며, 필요 레벨은 ${skiller.req}이지만 표시만 될 뿐 요구되지 않습니다.`,
        },
        {
          en: `Unlike Diablo II, skillers roll <b>${SKILLER_WEIGHT}</b> times as often as Diablo II’s weight gives them: about <b>${pct(skiller.any)}</b> of Grand Charms that drop at item level ${skiller.level} or higher carry one, and about 1 in <b>${oneIn(skiller.any * perClass)}</b> one of your own class’s trees.`,
          ko: `디아블로 II와 달리 스킬러는 디아블로 II의 가중치보다 <b>${SKILLER_WEIGHT}</b>배 자주 붙습니다. 아이템 레벨 ${skiller.level} 이상에서 떨어진 ${ko('Grand Charm')}의 약 <b>${pct(skiller.any)}</b>에 스킬러가 붙으며, 약 <b>${oneIn(skiller.any * perClass)}</b>개 중 하나는 내 직업의 트리입니다.`,
        },
        {
          en: `Unlike Diablo II, a magic charm’s name on the floor is orange, so it stands out from the magic gear, and so is its tablet on the automap. Its box keeps Diablo II’s blue. A unique charm’s name is gold.`,
          ko: `디아블로 II와 달리 바닥에 떨어진 마법 부적의 이름은 마법 장비와 구별되도록 주황색이며, 자동 지도의 석판 표시도 주황색입니다. 정보 창은 디아블로 II의 파란색 그대로입니다. 고유 부적의 이름은 금색입니다.`,
        },
        {
          en: `The gap closes near the top: a Small Charm’s from item level <b>${charms[0].closes}</b>, a Large Charm’s from <b>${charms[1].closes}</b>, and at <b>${MAX_ITEM_LEVEL}</b> every charm rolls at ${MAX_ITEM_LEVEL}, as in Diablo II.`,
          ko: `최고 레벨 근처에서는 차이가 줄어듭니다. ${ko('Small Charm')}은 아이템 레벨 <b>${charms[0].closes}</b>, ${ko('Large Charm')}은 <b>${charms[1].closes}</b>부터 줄며, 디아블로 II처럼 <b>${MAX_ITEM_LEVEL}</b>에서는 모든 부적이 ${MAX_ITEM_LEVEL}로 정해집니다.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Charm', ko: '부적' },
            { en: 'Size', ko: '크기' },
            { en: 'Affixes roll below the item level by', ko: '접사가 아이템 레벨보다 낮게 정해지는 정도' },
          ],
          rows: charms.map((c) => [game(c.name, c.name), c.size, c.below]),
          numeric: true,
        },
      ],
    },
    {
      id: 'quivers',
      title: { en: 'Quivers', ko: '화살통' },
      intro: {
        en: `Diablo II’s ${ARROWS} and ${BOLTS}, worn in the shield’s hand beside a bow or a crossbow.`,
        ko: `방패 쪽 손에 활이나 석궁과 함께 착용하는 디아블로 II의 ${josa(ko(ARROWS), '과', '와')} ${ko(BOLTS)}입니다.`,
      },
      rules: [
        {
          en: `${ARROWS} go beside a bow and ${BOLTS} beside a crossbow, as in Diablo II. Putting one on beside any other weapon takes that weapon off. Anyone can wear one, and of the mercenaries the ${mercs.rogue} wears ${ARROWS}.`,
          ko: `디아블로 II처럼 ${josa(ko(ARROWS), '은', '는')} 활과, ${josa(ko(BOLTS), '은', '는')} 석궁과 함께 착용합니다. 다른 무기를 든 채 착용하면 그 무기를 벗습니다. 누구나 착용할 수 있으며, 용병 중에는 ${josa(ko(mercs.rogue), '이', '가')} ${josa(ko(ARROWS), '을', '를')} 착용합니다.`,
        },
        {
          en: `Unlike Diablo II, where a quiver is always plain, a quiver rolls magic and rare with the affixes Diablo II gives its weapon: a bow’s on ${ARROWS}, a crossbow’s on ${BOLTS}, +Bow and Crossbow Skills among them. There’s no arrow count, so a quiver never runs out.`,
          ko: `화살통이 항상 일반 등급인 디아블로 II와 달리, 화살통은 디아블로 II가 그 무기에 주는 접사로 마법, 희귀 등급이 나옵니다. ${ko(ARROWS)}에는 활의 접사가, ${ko(BOLTS)}에는 석궁의 접사가 붙으며, 활과 석궁 기술 +도 그중 하나입니다. 화살 개수는 없으므로 화살통은 바닥나지 않습니다.`,
        },
        {
          en: `About one item in <b>${quiverOneIn}</b> is a quiver, ${ARROWS} and ${BOLTS} alike. Charsi sells none, but Gheed’s gamble offers them to the Amazon, the one class that wields bows and crossbows, magic or rare at the gamble’s odds. A quiver blocks nothing and takes no socket.`,
          ko: `아이템 약 <b>${quiverOneIn}</b>개 중 하나가 화살통이며, ${josa(ko(ARROWS), '과', '와')} ${josa(ko(BOLTS), '이', '가')} 같은 비율입니다. 찰시는 팔지 않지만, ${ko('Gheed')}의 도박은 활과 석궁을 쓰는 유일한 직업인 아마존에게 화살통을 내놓으며, 도박의 확률로 마법이나 희귀 등급입니다. 화살통은 막기가 없고 홈도 낼 수 없습니다.`,
        },
      ],
    },
    {
      id: 'sockets',
      title: { en: 'Sockets and jewels', ko: '홈과 주얼' },
      intro: {
        en: `Sockets on magic, rare, set, unique and crafted items, Diablo II’s jewels to fill them, and ${ESSENCE}, which gives an item its sockets.`,
        ko: `마법, 희귀, 세트, 고유, 제작 아이템의 홈, 홈을 채우는 디아블로 II의 ${ko(JEWEL)}, 그리고 아이템에 홈을 내는 ${ko(ESSENCE)}입니다.`,
      },
      rules: [
        {
          en: `Weapons, shields, helms, circlets and body armor take sockets, as many as their base holds at their item level, as in Diablo II. Rings, amulets, charms, jewels and throwing weapons take none, and a runeword’s runes fill its own.`,
          ko: `디아블로 II처럼 무기, 방패, 투구, 서클릿, 갑옷에 홈이 생기며, 아이템 레벨에서 그 바탕이 가질 수 있는 만큼입니다. 반지, 목걸이, 부적, 주얼, 투척 무기에는 홈이 없으며, 룬어는 룬이 이미 홈을 채웁니다.`,
        },
        {
          en: `The uniques and set items that have sockets of their own in Diablo II drop with them: Rune Master <b>3-5</b>, Heaven’s Light, Tomb Reaver and Head Hunter’s Glory <b>1-3</b>, Hone Sundan, Black Hades and Griswold’s Honor <b>3</b>, and the rest. Those found before have them now.`,
          ko: `디아블로 II에서 자체 홈이 있는 고유 아이템과 세트 아이템은 홈이 있는 채로 떨어집니다. ${ko('Rune Master')} <b>3-5</b>, ${ko("Heaven's Light")}, ${ko('Tomb Reaver')}, ${ko("Head Hunter's Glory")} <b>1-3</b>, ${ko('Hone Sundan')}, ${ko('Black Hades')}, ${ko("Griswold's Honor")} <b>3</b> 등입니다. 전에 찾은 것에도 이제 홈이 있습니다.`,
        },
        {
          en: `Unlike Diablo II, sockets come from ${ESSENCE}. A Terror tier’s act boss drops one on its own roll, and so does an act boss of ${siege.en}: <b>${pct(essenceChance(0))}</b> at no Magic Find, about <b>${pct(essenceChance(300))}</b> at 300%. In ${craftLink.en} a wave’s end drops one <b>${pct(larzukWave)}</b> of the time and The Smith <b>${pct(larzukSmith)}</b> after all ${CRAFT_PICKS} waves, less the fewer waves you played before facing him. Nothing else drops it. Like every essence it takes no cell: it’s kept in a count beside the keys, in the inventory’s corner right of the gold, for every hero.`,
          ko: `디아블로 II와 달리 홈은 ${ko(ESSENCE)}로 냅니다. 공포 영역 단계의 막 우두머리와 ${siege.ko}의 막 우두머리가 따로 판정해 떨어뜨리며, 마법 발견이 없으면 <b>${pct(essenceChance(0))}</b>, 300%면 약 <b>${pct(essenceChance(300))}</b>입니다. ${craftLink.ko}에서는 웨이브가 끝날 때 <b>${pct(larzukWave)}</b>, ${ko('The Smith')}가 ${CRAFT_PICKS}개 웨이브를 모두 마친 뒤 <b>${pct(larzukSmith)}</b> 확률로 떨어뜨리며, 그와 맞서기 전에 플레이한 웨이브가 적을수록 낮아집니다. 그 밖에는 아무것도 떨어뜨리지 않습니다. 모든 정수처럼 칸을 차지하지 않으며, 인벤토리의 골드 오른쪽 구석, 열쇠 옆에 개수로 모든 영웅을 위해 보관됩니다.`,
        },
        {
          en: `Click it beside the keys, then click an item: it gives the item Larzuk’s sockets, as Diablo II’s Larzuk does, <b>1-2</b> on a magic item and <b>1</b> on a rare, set, unique or crafted one. It refuses an item that has sockets already, a runeword, and one that can’t hold any. Put down anywhere else, or with Esc or a right-click, it goes back into the count.`,
          ko: `열쇠 옆의 정수를 클릭한 뒤 아이템을 클릭하면, 디아블로 II의 ${ko('Larzuk')}처럼 홈을 냅니다. 마법 아이템에는 <b>1-2</b>개, 희귀, 세트, 고유, 제작 아이템에는 <b>1</b>개입니다. 이미 홈이 있는 아이템, 룬어, 홈을 낼 수 없는 아이템에는 쓸 수 없습니다. 다른 곳에 내려놓거나 Esc나 오른쪽 클릭을 하면 개수로 되돌아갑니다.`,
        },
        {
          en: `A jewel is magic or rare, with Diablo II’s jewel affixes. About one item in <b>${jewelOneIn}</b> is a jewel, a little more often than a charm. On the floor it has a blue gem on the automap. The strongest rows roll on magic jewels alone, as in Diablo II: a Ruby Jewel of Fervor at its best is about one jewel in tens of thousands.`,
          ko: `주얼은 마법이나 희귀 등급이며, 디아블로 II의 주얼 접사가 붙습니다. 아이템 약 <b>${jewelOneIn}</b>개 중 하나가 주얼로, 부적보다 조금 더 자주 나옵니다. 바닥에 떨어진 주얼은 자동 지도에 파란 보석으로 표시됩니다. 디아블로 II처럼 가장 강한 접사는 마법 주얼에만 붙습니다. 최고 수치의 열의의 루비색 주얼은 수만 개 중 하나 정도입니다.`,
        },
        {
          en: `Unlike Diablo II, jewels carry caster rows: +% to an element’s or magic’s Skill Damage (<b>20-25%</b>, and <b>40-50%</b> on a magic jewel from item level 66) and -% to an element’s Enemy Resistance (<b>2-4%</b>, and <b>5-8%</b> on a magic one).`,
          ko: `디아블로 II와 달리 주얼에는 시전자용 접사가 있습니다. 원소나 마법의 기술 피해 +% (<b>20-25%</b>, 아이템 레벨 66부터 마법 주얼은 <b>40-50%</b>)와 원소의 적 저항 -% (<b>2-4%</b>, 마법 주얼은 <b>5-8%</b>)입니다.`,
        },
        {
          en: `Put a jewel down on an item with an empty socket, in the inventory, the stash or worn, and it goes in. Its stats count while the item is worn, whatever the item is, and the item’s box adds them to its own lines. Unlike Diablo II, a jewel can replace another: put it down on the socket you want, the one under the pointer when the item has several, and the old jewel comes back to your hand.`,
          ko: `빈 홈이 있는 아이템 위에 주얼을 내려놓으면(인벤토리, 보관함, 착용 중 모두) 들어갑니다. 아이템을 착용하는 동안 그 종류와 관계없이 주얼의 효과가 적용되며, 아이템 정보 창의 해당 줄에 더해집니다. 디아블로 II와 달리 주얼을 다른 주얼로 바꿀 수 있습니다. 바꿀 홈 위에 내려놓으면(홈이 여럿이면 포인터 아래의 홈) 원래 주얼이 손으로 돌아옵니다.`,
        },
        {
          en: `The loot filter’s ${jewelLine.en} line starts at ${keep.en}, as ${charmLine.en} does, so no other line hides or sells a jewel unless you set it. ${ESSENCE} is always picked up.`,
          ko: `아이템 필터의 ${jewelLine.ko} 줄은 ${charmLine.ko}처럼 ${keep.ko}으로 시작하므로, 직접 바꾸지 않는 한 다른 줄이 주얼을 숨기거나 팔지 않습니다. ${ko(ESSENCE)}는 항상 줍습니다.`,
        },
      ],
      // Every jewel affix (HOR-6125), drawn in the browser from the game while the files are on (wiki/items.ts startJewels).
      list: 'jewels',
    },
    {
      id: 'floor',
      title: { en: 'On the floor', ko: '바닥의 아이템' },
      rules: [
        {
          en: `Walk over gear, or click it or its name, to pick it up into your inventory. It is yours at once and saved, so a death never takes it.`,
          ko: `장비 위로 걸어가거나 장비나 그 이름을 클릭하면 인벤토리에 줍습니다. 즉시 내 것이 되어 저장되므로, 죽어도 잃지 않습니다.`,
        },
        {
          en: `Gear, charms, jewels and essences are taken from a couple of steps away: walking up beside one is enough, without standing on it. Gold, potions and experience reach you as before, and Telekinesis still pulls those from farther.`,
          ko: `장비, 부적, 보석과 정수는 두어 걸음 떨어진 곳에서도 줍습니다. 그 위에 서지 않고 옆으로 걸어가기만 하면 됩니다. 금화, 물약과 경험치는 예전처럼 닿으며, 염력은 여전히 그것들을 더 멀리서 끌어옵니다.`,
        },
        {
          en: `A monster’s drops lie apart round its body, as in Diablo II: each at the first free spot from where it fell, never on scenery or another drop.`,
          ko: `디아블로 II처럼 괴물이 떨어뜨린 물건은 시체 주위에 서로 떨어져 놓입니다. 각각 쓰러진 자리에서 가장 가까운 빈 곳에 놓이며, 지형지물이나 다른 물건 위에는 놓이지 않습니다.`,
        },
        {
          en: `Rare, set, unique and runeword items show their names on the floor from afar. A magic item’s name shows only when you are near. Alt shows every name while held, and SHOW ITEMS in the video options keeps them on.`,
          ko: `희귀, 세트, 고유 아이템과 룬어는 멀리서도 바닥에 이름이 보입니다. 마법 아이템의 이름은 가까이 있을 때만 보입니다. Alt를 누르고 있으면 모든 이름이 보이며, 비디오 설정의 ${ko('SHOW ITEMS')}를 켜면 계속 보입니다.`,
        },
        {
          en: `A unique, set item or runeword your Uniques tab doesn’t hold yet has a small star after its name. It goes once you keep one of its name. On the automap it has a purple glint, and gear a loot filter line at ${keep.en} names a small blue one.`,
          ko: `고유 탭에 아직 없는 고유 아이템, 세트 아이템, 룬어는 이름 뒤에 작은 별이 붙습니다. 같은 이름의 아이템을 보관하면 사라집니다. 자동 지도에는 보라색 반짝임으로 표시되며, 아이템 필터의 ${keep.ko} 줄에 해당하는 장비는 작은 파란 반짝임으로 표시됩니다.`,
        },
        {
          en: `Past <b>${FLOOR_CAPS.magic}</b> magic items on the floor, counting what the loot filter hides, the oldest of them goes. A rare, set item, unique or runeword the filter shows, a jewel or charm it picks up, or what you dropped yourself, never does.`,
          ko: `바닥의 마법 아이템이 아이템 필터가 숨긴 것을 포함해 <b>${FLOOR_CAPS.magic}</b>개를 넘으면 그중 가장 오래된 것이 사라집니다. 필터가 보여 주는 희귀, 세트, 고유 아이템과 룬어, 필터가 줍는 주얼과 부적, 내가 떨어뜨린 아이템은 사라지지 않습니다.`,
        },
        {
          en: `With your inventory full, gear stays on the floor. As you step onto it or click it, your hero says so and a small line over the mana globe reads “${full.en}”, at most once every few seconds.`,
          ko: `인벤토리가 가득 차면 장비는 바닥에 남습니다. 그 위로 걸어가거나 클릭하면 영웅이 그렇게 말하고 마나 구체 위에 “${full.ko}”라는 작은 줄이 나오며, 몇 초에 한 번만 나옵니다.`,
        },
        {
          en: `In a run, an item put down outside the panels falls at your feet. On a touch screen the first tap asks first. Walking won’t pick it up again until you have walked away from it. A click will.`,
          ko: `판 도중 패널 밖에 내려놓은 아이템은 발밑에 떨어집니다. 터치 화면에서는 첫 번째 터치에서 먼저 묻습니다. 떨어뜨린 아이템은 한 번 멀리 걸어간 뒤에야 걸어서 다시 줍습니다. 클릭하면 바로 줍습니다.`,
        },
        {
          en: `Between runs there is no floor: an item put down outside the panels stays in your hand. ${leg.en} and a Horadric Codex are let go of for good.`,
          ko: `판 사이에는 바닥이 없으므로 패널 밖에 내려놓은 아이템은 손에 남습니다. ${josa(leg.ko, '과', '와')} ${josa(ko('Horadric Codex'), '는', '는')} 영원히 버려집니다.`,
        },
        {
          en: `When an act’s portal opens, its experience gems, keys, organs and essences fly to you as its gold does. By default its unopened chests open by themselves, and its gear on the floor flies to spots round you, still on the floor for you to pick up. Not what you dropped yourself, what the loot filter hides, or what lies near you already. A piece you pick up or the filter sells frees its spot for the next, and past the near spots more land further out. ${pullLoot.en} and ${openChestsName.en} in GAME OPTIONS turn the gear’s flight and the chests’ opening off.`,
          ko: `막의 차원문이 열리면 경험치 보석, 열쇠, 장기, 정수는 골드처럼 나에게 날아옵니다. 기본적으로 열지 않은 상자는 저절로 열리고, 바닥의 장비는 주변 자리로 날아오며 여전히 바닥에 있으므로 직접 주워야 합니다. 내가 떨어뜨린 것, 아이템 필터가 숨긴 것, 이미 가까이 있는 것은 그대로 남습니다. 주웠거나 필터가 판매한 물건의 자리는 다음 물건이 씁니다. 가까운 자리가 다 차면 더 먼 곳으로 날아옵니다. ${ko('GAME OPTIONS')}의 ${pullLoot.ko}와 ${openChestsName.ko}로 장비의 이동과 상자의 자동 열기를 끌 수 있습니다.`,
        },
        {
          en: `Gear left on the floor stays behind when you leave the act. A trip to Tristram or ${farm.en.replace(/^The /, 'the ')} and back finds Act I’s floor as you left it, but what you leave there stays there.`,
          ko: `바닥에 남은 장비는 막을 떠나면 그 막에 남습니다. ${ko('Tristram')}이나 ${farm.ko}에 다녀오면 1막의 바닥은 떠날 때 그대로이지만, 그곳에 남긴 것은 그곳에 남습니다.`,
        },
        {
          en: `The first time you pick up gear you could wear, a line says “${hint.en}” (on a touch screen the Character button pulses instead), once a save. It never shows once you have opened the inventory or any hero wears gear.`,
          ko: `착용할 수 있는 장비를 처음 주우면 “${hint.ko}” 줄이 나옵니다(터치 화면에서는 대신 캐릭터 버튼이 깜빡임). 저장 데이터마다 한 번입니다. 인벤토리를 연 적이 있거나 어느 영웅이든 장비를 착용하고 있으면 나오지 않습니다.`,
        },
      ],
    },
    {
      id: 'inventory',
      title: { en: 'The inventory and character screen', ko: '인벤토리와 캐릭터 화면' },
      rules: [
        {
          en: `C or I opens the character screen, in a run and in the camp. Its inventory is <b>${INVENTORY_COLS}×${INVENTORY_ROWS}</b>, as Diablo II’s.`,
          ko: `C나 I로 캐릭터 화면을 열며, 판 도중과 야영지 모두에서 됩니다. 인벤토리는 디아블로 II처럼 <b>${INVENTORY_COLS}×${INVENTORY_ROWS}</b>입니다.`,
        },
        {
          en: `The keys this page names (C, I, H, O, W, Alt) are the defaults: Options, KEYBOARD rebinds them, and the game’s hints name the keys you bound (<a href="@wiki/getting-started/#keyboard-and-mouse">Getting started</a>).`,
          ko: `이 문서의 키(C, I, H, O, W, Alt)는 기본값입니다. 설정, ${ko('KEYBOARD')}에서 바꿀 수 있으며, 게임의 안내는 지정한 키 이름으로 나옵니다(<a href="@wiki/getting-started/#keyboard-and-mouse">시작하기</a>).`,
        },
        {
          en: `Click an item to pick it up and click again to put it down. Right-click equips it or takes it off. Shift-click sells it to Charsi, its gold straight into your bank (not Wirt’s Leg or a quest item she won’t buy). Ctrl-click moves it to or from the stash where the stash is open.`,
          ko: `아이템을 클릭하면 집고, 다시 클릭하면 내려놓습니다. 오른쪽 클릭하면 착용하거나 벗습니다. Shift+클릭하면 ${ko('Charsi')}에게 팔며, 골드는 바로 보관한 골드로 들어갑니다(${josa(leg.ko, '과', '와')} 찰시가 사지 않는 퀘스트 아이템은 제외). 보관함이 열려 있으면 Ctrl+클릭으로 보관함과 주고받습니다.`,
        },
        {
          en: `On a touch screen, tap to pick up and put down, or drag. Hold to equip or take off.`,
          ko: `터치 화면에서는 눌러서 집고 내려놓거나 끌어서 옮깁니다. 길게 누르면 착용하거나 벗습니다.`,
        },
        {
          en: `Hovering an item you carry shows, beside your stats, what wearing it would change (<a href="@wiki/stats/#the-screen">Stats</a>).`,
          ko: `지니고 있는 아이템 위에 마우스를 올리면 능력치 옆에 착용 시 바뀌는 값이 표시됩니다(<a href="@wiki/stats/#the-screen">수치</a>).`,
        },
        {
          en: `Hold Shift over an item (LB on a gamepad) to see the gear it would replace beside it, each box headed “Equipped” in grey: both rings for a ring, the weapon in hand for a weapon. On a touch screen, tap its “${tap.en}” line.`,
          ko: `아이템 위에서 Shift를 누르고 있으면(게임패드는 LB) 바꿔 낄 장비가 옆에 표시되며, 각 창 위에 회색 “${ko('Equipped')}” 표시가 붙습니다. 반지는 착용한 반지 둘, 무기는 손에 든 무기입니다. 터치 화면에서는 “${tap.ko}” 줄을 누릅니다.`,
        },
        {
          en: `Each hero has two weapon sets, I and II, each a weapon and a shield or a second weapon, as Diablo II’s inventory tabs show. W swaps between them (E with MOVE WITH WASD on), as does a click on the other set’s tab, the left stick’s click on a gamepad, or the I / II button on a touch screen once set II holds something. With a mouse, once set II holds something, the same two tabs stand over the left skill button in a run, the set in your hands lit: hovering them names it and the key, and a click on them swaps, as W does. It works with the stash or a vendor open too, and over your mercenary’s panel and the waypoint. Set II starts empty: swap to it on your character screen and put on what it should hold. Anywhere else a swap that would leave your hands empty is refused, and a line says “${emptySet.en}”. W with an item in hand is refused, as in Diablo II, and your hero says “I can’t”. A click on the tab works with an item in hand: with the stash open, pick up a weapon, click II, and put it on.`,
          ko: `영웅마다 디아블로 II의 인벤토리 탭처럼 무기 세트가 I과 II 두 개 있으며, 각각 무기 하나와 방패 또는 두 번째 무기입니다. W로 서로 바꾸며(${josa(ko('MOVE WITH WASD'), '을', '를')} 켜면 E), 다른 세트의 탭을 클릭하거나 게임패드의 왼쪽 스틱을 누르거나, 세트 II에 무언가 있으면 터치 화면의 I / II 버튼을 눌러도 바뀝니다. 마우스를 쓸 때 세트 II에 무언가 있으면, 판 중에도 왼쪽 스킬 버튼 위에 같은 두 탭이 나와 손에 든 세트가 밝게 표시되며, 탭 위에 마우스를 올리면 세트와 키가 나오고, 클릭하면 W처럼 세트가 바뀝니다. 보관함이나 상인 창이 열려 있어도, 용병 창이나 웨이포인트 위에서도 바뀝니다. 세트 II는 처음에 비어 있습니다. 캐릭터 화면에서 세트 II로 바꾼 뒤 넣을 장비를 착용하세요. 다른 곳에서는 손이 비게 되는 교체는 거부되며, “${emptySet.ko}”라는 줄이 나옵니다. 디아블로 II처럼 아이템을 든 채로 W를 누르면 교체되지 않으며, 영웅이 할 수 없다고 말합니다. 탭 클릭은 아이템을 든 채로도 됩니다. 보관함을 연 상태에서 무기를 집고 II를 클릭한 뒤 착용하세요.`,
        },
        {
          en: `Only the set in your hands counts. The other gives no stats, resistances, skills, charges or auras, and its skills aren’t cast until you swap to it. Nothing is cast on a swap, and every skill keeps its own recharge. A buff already cast, such as Battle Orders from Call to Arms, runs out its own time after you swap back, as long as in Diablo II.`,
          ko: `손에 든 세트만 적용됩니다. 다른 세트는 능력치, 저항, 기술, 충전, 오라를 주지 않으며, 그 기술은 그 세트로 바꾸기 전까지 시전되지 않습니다. 바꾸는 순간 시전되는 것은 없고, 기술마다 재사용 대기시간이 그대로 이어집니다. 이미 시전한 버프(예: ${ko('Call to Arms')}의 ${ko('Battle Orders')})는 다시 바꾼 뒤에도 디아블로 II만큼 남은 시간 동안 유지됩니다.`,
        },
        {
          en: `${autoSwapName.en} in GAME OPTIONS, off at first, swaps for you. When your set II’s gear casts something that keeps working after you swap back, and that cast is ready, your hero swaps to set II, casts it and swaps back: a buff (such as Call to Arms’ Battle Orders, Holy Shield, an armor, Enchant or Fade) once it has under ${RENEW_LEFT} seconds left or isn’t on you, a curse (Battle Cry, a Necromancer’s curse) when a monster near you isn’t under it, and a summon (a golem, skeletons, a Valkyrie, wolves, ravens) until it raises no more, then again once one falls. After a swap back it waits at least ${SWAP_REST} second before it swaps again. What works only while worn (an aura, a passive, a chance to cast, a damage spell, a Druid’s spirit or form) never swaps. Never with an item in hand or a screen open, and never off a set II you swapped to yourself. If a run ends while it has you on set II, your next run swaps you back at once. A skill your hero learned is left to your hero.`,
          ko: `${ko('GAME OPTIONS')}의 ${autoSwapName.ko}(처음에는 꺼짐)는 대신 무기를 바꿔 줍니다. 세트 II 장비가 시전하는 것 중 다시 바꾼 뒤에도 계속 효과가 있는 것이 준비되어 있으면, 영웅이 세트 II로 바꿔 시전하고 다시 돌아옵니다. 버프(예: ${ko('Call to Arms')}의 ${ko('Battle Orders')})는 ${RENEW_LEFT}초 미만 남았거나 걸려 있지 않을 때, 저주(${ko('Battle Cry')}, 강령술사의 저주)는 가까운 괴물에게 걸려 있지 않을 때, 소환수(골렘, 해골, 발키리, 늑대, 까마귀)는 더 소환되지 않을 때까지, 그 뒤에는 하나가 쓰러지면 다시 시전합니다. 다시 돌아온 뒤에는 최소 ${SWAP_REST}초를 기다린 다음 다시 바꿉니다. 착용 중에만 효과가 있는 것(오라, 패시브, 시전 확률, 피해 주문, 드루이드의 정령이나 변신)은 바꾸지 않습니다. 아이템을 들고 있거나 창이 열려 있으면 바꾸지 않으며, 직접 바꾼 세트 II에서 되돌리지도 않습니다. 세트 II에 있는 동안 판이 끝나면, 다음 판에서 바로 되돌립니다. 영웅이 직접 배운 기술은 영웅에게 맡깁니다.`,
        },
        {
          en: `Your gear belongs to the save, not the run. Each hero has their own worn gear, inventory and Charms window (<a href="@wiki/saves/#the-save">Saves</a>).`,
          ko: `장비는 판이 아니라 저장 데이터에 속합니다. 영웅마다 착용 장비, 인벤토리, 부적 창이 따로 있습니다(<a href="@wiki/saves/#the-save">저장</a>).`,
        },
        {
          en: `What Charsi and the other people of the camp sell, buy back, gamble and imbue is on the camp’s page.`,
          ko: `${ko('Charsi')}와 야영지 사람들이 파는 것, 되사기, 도박, 마법 부여는 야영지 문서에 있습니다.`,
        },
      ],
    },
    {
      id: 'stash',
      title: { en: 'The stash', ko: '보관함' },
      rules: [
        {
          en: `The stash has Diablo II: Resurrected’s tabs, each two rows taller: a <b>${STASH_COLS}×${STASH_ROWS}</b> personal tab for each hero and <b>${SHARED_TABS.length}</b> shared tabs every hero reaches, then the Uniques tab.`,
          ko: `보관함은 디아블로 II: 레저렉션의 탭을 두 줄씩 늘린 것입니다. 영웅마다 <b>${STASH_COLS}×${STASH_ROWS}</b> 개인 탭 하나, 모든 영웅이 쓰는 공유 탭 <b>${SHARED_TABS.length}</b>개, 그리고 고유 탭이 있습니다.`,
        },
        {
          en: `It opens at the camp’s stash chest, in Charsi’s window after a run, after Baal and after a Terror tier, and at an act’s smith by its portal mid-run.`,
          ko: `야영지의 보관함 상자에서, 판이 끝난 뒤와 ${ko('Baal')} 처치 후, 공포 영역 단계 클리어 후 ${ko('Charsi')}의 창에서, 그리고 판 도중 막의 차원문 옆 대장장이에게서 열립니다.`,
        },
        {
          en: `A box under the grid searches your personal tab and the shared tabs (the Uniques tab has its own): it finds the items whose name, base or any line of their box has every word typed (“life stolen”, “+3 to”, “Shako”). On the open tab the rest dim, and a tab holding a match has a gold mark, the Uniques tab too when a unique it keeps matches.`,
          ko: `칸 아래의 입력 상자로 개인 탭과 공유 탭을 검색합니다(고유 탭에는 따로 검색 상자가 있음). 이름, 기본 아이템, 정보 창의 어느 줄에든 입력한 단어가 모두 들어 있는 아이템을 찾습니다(“생명력 훔침”, “+3”, “${ko('Shako')}”). 열린 탭에서는 나머지가 어두워지고, 찾은 아이템이 있는 탭에는 금색 표시가 붙습니다. 보관한 고유 아이템이 검색되면 고유 탭에도 붙습니다.`,
        },
        {
          en: `A rarity’s word finds every item of it: “unique”, “set”, “runeword”, “rare” or “magic”, in English or Korean.`,
          ko: `등급 이름으로 그 등급의 아이템을 모두 찾습니다. “고유”, “세트”, “룬어”, “희귀”, “마법”을 한국어나 영어로 입력합니다.`,
        },
        {
          en: `The <b>Collect</b> button under every tab puts every unique, set item and runeword your Uniques tab lacks into it at once, from your inventory. What lies on your stash tabs stays there, so a copy you set apart is never collected. Of two copies of a missing one the better roll goes in, and the Uniques tab opens on them. A copy Charsi’s Forge tempered or upgraded stays where it lies; put in by hand, it keeps its tempers there.`,
          ko: `모든 탭 아래의 <b>${ko('COLLECT')}</b> 버튼을 누르면 고유 탭에 없는 고유 아이템, 세트 아이템, 룬어를 인벤토리에서 한꺼번에 넣습니다. 보관함 탭에 있는 것은 그대로 두므로, 따로 둔 것은 넣지 않습니다. 없는 것이 두 개 있으면 더 잘 나온 것이 들어가고, 고유 탭이 열려 넣은 것을 보여 줍니다. 찰시의 대장간에서 강화했거나 업그레이드한 것은 있던 자리에 그대로 두며, 직접 넣으면 강화한 그대로 보관됩니다.`,
        },
        {
          en: `Three <b>gear sets</b>, the stones <b>1</b>, <b>2</b> and <b>3</b> left of Collect in the camp’s stash, keep what each hero wears: every slot, the weapon set put away and the charms in the Charms window. A click on an empty one saves what you wear in it; on a saved one it puts that set on, and a right-click saves what you wear over it.`,
          ko: `야영지 보관함의 ${ko('COLLECT')} 왼쪽에 있는 <b>1</b>, <b>2</b>, <b>3</b> 돌 버튼은 영웅마다 <b>장비 구성</b> 세 개를 저장합니다. 모든 착용 칸, 넣어 둔 무기 세트, 부적 창의 부적이 들어갑니다. 빈 구성을 클릭하면 지금 착용한 장비를 저장하고, 저장된 구성을 클릭하면 그 구성을 착용하며, 오른쪽 클릭하면 지금 착용한 장비로 덮어씁니다.`,
        },
        {
          en: `Putting a set on takes each item from wherever you could take it by hand: your inventory, your personal tab and the shared tabs, the Uniques tab, or another hero who wears it, who no longer does. What you wore and the set lacks goes back where Collect would put it, else into your stash. An item that’s gone is skipped and counted. A hireling’s gear is never touched.`,
          ko: `구성을 착용하면 각 아이템을 손으로 꺼낼 수 있는 곳에서 가져옵니다. 인벤토리, 개인 탭과 공유 탭, 고유 탭, 또는 그것을 착용한 다른 영웅에게서 가져오며, 그 영웅은 더 이상 착용하지 않습니다. 구성에 없는데 착용하던 장비는 ${ko('COLLECT')}가 넣을 곳으로, 아니면 보관함으로 돌아갑니다. 없어진 아이템은 건너뛰고 그 수를 알려 줍니다. 용병의 장비는 건드리지 않습니다.`,
        },
        {
          en: `The mouse wheel over the stash steps through its tabs: down to the next, up to the one before. Over the Uniques tab’s list it scrolls the list.`,
          ko: `보관함 위에서 마우스 휠을 굴리면 탭을 넘깁니다. 아래로 굴리면 다음 탭, 위로 굴리면 이전 탭입니다. 고유 탭의 목록 위에서는 목록을 스크롤합니다.`,
        },
        {
          en: `An item in hand stays in hand as another tab opens.`,
          ko: `다른 탭을 열어도 손에 든 아이템은 그대로 손에 있습니다.`,
        },
      ],
    },
    {
      id: 'uniques-tab',
      title: { en: 'The Uniques tab', ko: '고유 탭' },
      rules: [
        {
          en: `Unlike Diablo II, the stash has a Uniques tab, as Path of Exile’s collection: a place for one of each unique, set item and runeword, and one for the ${QUEST_ITEMS.standard.name}, <b>${n(UNIQUE_SLOTS.length)}</b> in all, shared by every hero.`,
          ko: `디아블로 II와 달리 보관함에는 패스 오브 엑자일의 수집품처럼 고유 탭이 있습니다. 모든 고유 아이템, 세트 아이템, 룬어를 하나씩 둘 자리와 ${ko(QUEST_ITEMS.standard.name)} 자리가 모두 <b>${n(UNIQUE_SLOTS.length)}</b>개 있으며, 모든 영웅이 함께 씁니다.`,
        },
        {
          en: `Its <b>${UNIQUE_CATEGORIES.length}</b> categories go by slot, head to foot, then the weapons kind by kind, then charms, then the runewords on a stone of their own with a Jah rune on it. A set item is in its slot’s category among the uniques.`,
          ko: `<b>${UNIQUE_CATEGORIES.length}</b>개 분류는 머리부터 발까지 착용 부위 순서, 그다음 무기 종류별, 그다음 부적, 마지막으로 Jah 룬이 그려진 룬어 전용 돌입니다. 세트 아이템은 착용 부위의 분류에 고유 아이템과 함께 있습니다.`,
        },
        {
          en: `A runeword keeps one copy on each kind of base it comes on: a one-hand weapon, a two-hand weapon, a shield, a helm or a body armour. Spirit on a sword and Spirit on a shield are both kept, Dream on a helm and on a shield too; a second Spirit sword is a second copy. Short gold bars along its card show the kinds kept. With the mouse on the card, a cell for each kind shows its copy, to look at, take out or wear, or says the kind isn’t in your collection (on a touch screen the cells stay). The runewords’ stone counts their bases beside them.`,
          ko: `룬어는 나오는 베이스 종류마다 하나씩 보관합니다: 한손 무기, 양손 무기, 방패, 투구, 갑옷. 검에 만든 영혼과 방패에 만든 영혼을 둘 다 보관하며, 투구와 방패에 만든 꿈도 마찬가지입니다. 영혼 검이 하나 더 있으면 두 번째 것입니다. 카드 아래의 짧은 금색 막대가 보관한 종류를 보여 줍니다. 카드에 마우스를 올리면 종류마다 칸이 나와 그 아이템을 보거나, 꺼내거나, 착용할 수 있고, 없는 종류는 수집품에 없다고 알려 줍니다(터치 화면에서는 칸이 계속 보입니다). 룬어 돌은 룬어 수와 함께 베이스 수도 셉니다.`,
        },
        {
          en: `A missing one shows dark, with its name and base, a runeword’s runes in gold in its base’s place. A kept one shows in colour with its own box. All, Kept and Missing filter the list, and Marked shows the cards set to <b>Keep</b> or <b>Sell</b>.`,
          ko: `없는 것은 이름과 기본 아이템만 어둡게 표시되며, 룬어는 기본 아이템 자리에 룬이 금색으로 표시됩니다. 보관한 것은 자신의 정보 창과 함께 색깔로 표시됩니다. ${ko('All')}, ${ko('Kept')}, ${ko('Missing')}으로 목록을 거르며, ${ko('Marked')}는 <b>${keep.ko}</b>이나 <b>${sell.ko}</b>로 둔 카드를 보여 줍니다.`,
        },
        {
          en: `Its search box (“${searchHint.en}”) finds them by name, base or set, and a kept one by any line of its box too. A set’s name finds every piece of it.`,
          ko: `검색 상자(“${searchHint.ko}”)로 이름, 기본 아이템, 세트로 찾으며, 보관한 것은 정보 창의 어느 줄로도 찾습니다. 세트 이름을 입력하면 그 세트의 모든 부분이 나옵니다.`,
        },
        {
          en: `Put a unique, set item or runeword down anywhere on the list and it goes to its own place. A second copy of one kept is refused (“You have kept one already”), and anything else too (“Only unique and set items go there”).`,
          ko: `고유 아이템, 세트 아이템, 룬어를 목록 어디에 내려놓아도 자기 자리로 갑니다. 이미 보관한 것의 두 번째는 받지 않으며(“${ko('You have kept one already')}”), 다른 아이템도 받지 않습니다(“${ko('Only unique and set items go there')}”).`,
        },
        {
          en: `A second copy Charsi’s Forge upgraded, or tempered more times, swaps in instead, whatever it rolled, and so does one that rolled higher on a ranged property, or on its defense, or an ethereal runeword that rolled the same as a plain kept one: the kept card shows a green <b>Swap</b> with both boxes side by side, and the old one goes where the new one was (or into your hand, put down on the list).`,
          ko: `찰시의 대장간에서 업그레이드했거나 더 많이 강화한 두 번째 것은 어떻게 나왔든 대신 교체되며, 범위가 있는 속성이나 방어력이 더 높게 나온 것, 보관한 일반 룬어와 똑같이 나온 무형 룬어도 마찬가지입니다. 보관한 카드에 녹색 <b>${ko('Swap')}</b>이 나와 두 정보 창을 나란히 보여 주며, 이전 것은 새것이 있던 자리로 갑니다(목록에 내려놓았으면 손으로).`,
        },
        {
          en: `Every kept card has a grey <b>Filter</b> in its corner: the loot filter’s ${collected.en} or ${runewordLine.en} line decides what becomes of its second copies. Click it for a white <b>Keep</b>: every copy of that item you find is picked up, whatever the line says, so you can gather copies to temper. Click it again to let the line decide. Right-click it for a red <b>Sell</b>: every copy you find after the one you kept is sold as you walk onto it, whatever the line says. It sells ethereal copies too, so with ${ETH_ONLY_NAMES.collected} on you can still sell an ethereal unique you never want. Click or right-click it again to let the line decide. On a touch screen, tap it once for FILTER, KEEP and SELL, and tap the one you want. Annihilus, the Hellfire Torch and Gheed’s Fortune have no <b>Sell</b>.`,
          ko: `보관한 카드 구석에는 회색 <b>${ko('Filter')}</b>가 있습니다. 그 아이템의 두 번째 것은 아이템 필터의 ${collected.ko} 줄이나 ${runewordLine.ko} 줄이 정합니다. 누르면 흰색 <b>${keep.ko}</b>이 되고, 그 줄과 상관없이 그 아이템은 찾는 대로 모두 줍습니다. 강화할 것을 모을 때 씁니다. 다시 누르면 그 줄에 맡깁니다. 우클릭하면 빨간 <b>${sell.ko}</b>가 되어, 보관한 것 이후에 찾는 것은 그 줄과 상관없이 밟는 대로 모두 팝니다. 무형인 것도 팔므로, ${ko(ETH_ONLY_NAMES.collected)}을 켜 두어도 필요 없는 무형 고유 아이템은 팔 수 있습니다. 누르거나 우클릭하면 다시 그 줄에 맡깁니다. 터치 화면에서는 한 번 탭하면 ${ko('FILTER')}, ${keep.ko}, ${sell.ko}가 나오며, 원하는 것을 탭합니다. ${['Annihilus', 'Hellfire Torch', "Gheed's Fortune"].map(ko).join(', ')}에는 <b>${sell.ko}</b>가 없습니다.`,
        },
        {
          en: `Ctrl-click moves one in from the inventory and back out. Right-click wears it.`,
          ko: `Ctrl+클릭하면 인벤토리에서 넣고 다시 꺼냅니다. 오른쪽 클릭하면 착용합니다.`,
        },
        {
          en: `With the stash open, a unique, set item or runeword whose name the tab holds shows the kept copy’s box beside its own, headed “${keptCopy.en}”, so you can weigh a second copy before selling it.`,
          ko: `보관함이 열려 있으면 고유 탭에 같은 이름이 있는 고유 아이템, 세트 아이템, 룬어는 옆에 보관된 것의 정보 창이 “${keptCopy.ko}” 제목으로 표시되어, 두 번째 것을 팔기 전에 비교할 수 있습니다.`,
        },
        {
          en: `${leg.en} is no unique of Diablo II’s: the tab doesn’t take it.`,
          ko: `${josa(leg.ko, '은', '는')} 디아블로 II의 고유 아이템이 아니므로 고유 탭에 넣을 수 없습니다.`,
        },
      ],
    },
    {
      id: 'loot-filter',
      title: { en: 'The loot filter', ko: '아이템 필터' },
      intro: {
        en: 'The filter’s ready-made settings. None of them touches charms or jewels.',
        ko: '필터의 미리 정해진 설정입니다. 어느 것도 부적과 주얼은 건드리지 않습니다.',
      },
      rules: [
        {
          en: `Unlike Diablo II, the game has a LOOT FILTER, in GAME OPTIONS and the Esc menu. It says what happens to the gear you walk onto, and is saved with your save.`,
          ko: `디아블로 II와 달리 이 게임에는 ${josa(ko('LOOT FILTER'), '이', '가')} 있으며, ${josa(ko('GAME OPTIONS'), '과', '와')} Esc 메뉴에서 설정합니다. 걸어서 지나가는 장비를 어떻게 할지 정하며, 저장 데이터에 함께 저장됩니다.`,
        },
        {
          en: `Each line says one of: ${pick.en}, as Diablo II does; ${keep.en}, picked up whatever another line says; ${hide.en}, left on the floor unnamed and never picked up, even by a click; ${sell.en}, sold to Charsi when you walk onto it or click it; or ${hideSell.en}, not shown at all and sold as ${sell.en} sells. Choose a line and all of its settings show, the one in use lit: click or tap one to use it.`,
          ko: `각 줄은 다음 중 하나입니다. 디아블로 II처럼 줍는 ${pick.ko}, 다른 줄과 상관없이 줍는 ${keep.ko}, 이름 없이 바닥에 두고 클릭해도 줍지 않는 ${hide.ko}, 걸어서 닿거나 클릭하면 ${ko('Charsi')}에게 파는 ${sell.ko}, 아예 보이지 않고 ${sell.ko}처럼 파는 ${hideSell.ko}입니다. 줄을 고르면 그 줄의 설정이 모두 나오고 지금 쓰는 것이 밝게 표시됩니다. 원하는 것을 클릭하거나 탭하세요.`,
        },
        {
          en: `Under the lines, one sentence says what the chosen line’s items really get, and which other line decides for some of them. It turns red when it takes what you likely meant to keep: magic charms sold by ${magicLine.en} with ${charmLine.en} at ${pick.en}, or another class’s quivers taken by ${other.en}.`,
          ko: `줄 아래의 한 문장이 고른 줄의 아이템이 실제로 어떻게 되는지, 그중 일부는 어느 줄이 정하는지 알려 줍니다. 지키려던 것을 가져갈 때는 빨간색이 됩니다. ${charmLine.ko} 줄이 ${pick.ko}일 때 ${magicLine.ko} 줄이 파는 마법 부적, 또는 ${other.ko} 줄이 가져가는 다른 직업의 ${ko(RULE_NAMES.quiver)}이 그렇습니다.`,
        },
        {
          en: `Where two lines name an item, ${keep.en} wins, then the strictest: ${hide.en}, ${hideSell.en}, ${sell.en}, ${pick.en}. So ${rareLine.en} at ${sell.en} with AMULETS at ${keep.en} sells every rare but the amulets. ${charmLine.en} and ${jewelLine.en} start at ${keep.en}, so no other line takes them until you set them. A magic or rare item a line at ${keep.en} names has a small blue mark on the automap.`,
          ko: `두 줄이 같은 아이템에 해당하면 ${keep.ko}이 우선이고, 그다음은 가장 엄격한 것입니다. ${hide.ko}, ${hideSell.ko}, ${sell.ko}, ${pick.ko} 순입니다. 그래서 ${rareLine.ko} 줄을 ${sell.ko}로, ${ko('AMULETS')} 줄을 ${keep.ko}으로 하면 목걸이를 뺀 모든 희귀 아이템을 팝니다. ${charmLine.ko}과 ${jewelLine.ko} 줄은 ${keep.ko}으로 시작하므로, 직접 바꾸기 전에는 다른 줄이 가져가지 않습니다. ${keep.ko} 줄에 해당하는 마법, 희귀 아이템은 자동 지도에 작은 파란색으로 표시됩니다.`,
        },
        {
          en: `The lines: ${magicLine.en} and ${rareLine.en}; ${collected.en} and ${runewordLine.en}; ${other.en}, what isn’t your class’s; ${charmLine.en}; ${jewelLine.en}; and ${codexLine.en}, to leave or sell the books once your heroes have read all ten. One line for each kind of gear, WEAPONS to AMULETS, is on a second page, BY KIND. PRESET picks a ready-made setting; from your own lines it asks first, as it replaces every one. No ready-made setting sets ${codexLine.en}.`,
          ko: `줄은 ${magicLine.ko}, ${rareLine.ko}, ${collected.ko}, ${runewordLine.ko}, 내 직업용이 아닌 것인 ${other.ko}, ${charmLine.ko}, ${jewelLine.ko}, 그리고 영웅들이 열 권을 다 읽은 뒤 고서를 두고 가거나 팔 때 쓰는 ${codexLine.ko}입니다. 장비 종류마다 하나씩인 ${ko('WEAPONS')}부터 ${ko('AMULETS')}까지의 줄은 두 번째 페이지인 ${ko('BY KIND')}에 있습니다. ${ko('PRESET')}은 미리 정해진 설정을 고르며, 직접 바꾼 줄이 있으면 모든 줄을 바꾸기 전에 먼저 묻습니다. 미리 정해진 설정은 ${codexLine.ko} 줄을 바꾸지 않습니다.`,
        },
        {
          en: `${collected.en} is the only line for uniques, set items and the ${QUEST_ITEMS.standard.name}, and ${runewordLine.en} for runewords, each only for one whose name your Uniques tab already holds (a runeword on its kind of base). One not yet kept is always picked up. A kept card set to <b>Keep</b> or <b>Sell</b> wins over its line (<a href="#uniques-tab">The Uniques tab</a>), and the PER ITEM line counts them. ${runewordLine.en} starts at ${pick.en}, as a second copy may come on a better base.`,
          ko: `${collected.ko}은 고유 아이템, 세트 아이템, ${ko(QUEST_ITEMS.standard.name)}에 대한 유일한 줄이고 ${runewordLine.ko} 줄은 룬어에 대한 줄이며, 둘 다 고유 탭에 같은 이름이 이미 있는 것에만 적용됩니다(룬어는 같은 베이스 종류일 때만). 아직 보관하지 않은 것은 항상 줍습니다. 보관한 카드를 <b>${keep.ko}</b>이나 <b>${sell.ko}</b>로 두면 그 줄보다 우선하며(<a href="#uniques-tab">고유 탭</a>), ${ko('PER ITEM')} 줄이 그 수를 셉니다. 룬어의 두 번째 것은 더 좋은 베이스로 나올 수 있으므로 ${runewordLine.ko} 줄은 ${pick.ko}로 시작합니다.`,
        },
        {
          en: `${collected.en} and ${runewordLine.en} alone have ${better.en}: a second copy that rolled higher than the kept one on a ranged property, a skill’s level or its defense, and lower on none, is picked up, and every other is sold. A kept one Charsi’s Forge upgraded or tempered beats any copy that drops.`,
          ko: `${collected.ko}과 ${runewordLine.ko} 줄에만 ${better.ko}이 있습니다. 범위가 있는 속성, 기술 레벨, 방어력 중 하나라도 보관한 것보다 높고 낮은 것은 없는 두 번째 것은 줍고, 나머지는 모두 팝니다. 찰시의 대장간에서 업그레이드했거나 강화한 보관품은 떨어지는 어떤 것보다도 좋은 것으로 봅니다.`,
        },
        {
          en: `${ETH_ONLY_NAMES.collected} and ${ETH_ONLY_NAMES.runeword}, ${ETH_ONLY_STATES.off} until you set them, always pick up an ethereal second copy, so the line acts on the rest. Ethereal today are a runeword that rolled ethereal and ${etherealNames.en}. ${CHASED_JEWELS_NAME}, ${ETH_ONLY_STATES.on} until you set it, always picks up a jewel with +% Skill Damage, -% Enemy Resistance, Increased Attack Speed or Enhanced Damage.`,
          ko: `${ko(ETH_ONLY_NAMES.collected)}과 ${ko(ETH_ONLY_NAMES.runeword)} 줄은 직접 바꾸기 전에는 ${ko(ETH_ONLY_STATES.off)}이며, 켜면 무형인 두 번째 것은 항상 줍고 그 줄은 나머지에만 적용됩니다. 지금 무형인 것은 무형으로 나온 룬어와 ${etherealNames.ko}입니다. ${ko(CHASED_JEWELS_NAME)} 줄은 직접 바꾸기 전에는 ${ko(ETH_ONLY_STATES.on)}이며, +% 기술 피해, -% 적 저항, 공격 속도, 피해 증가가 붙은 주얼은 항상 줍습니다.`,
        },
        {
          en: `The filter never touches a quest item but the Horadric Codex and the ${QUEST_ITEMS.standard.name}, ${leg.en} or gear you dropped yourself. The ubers’ keys and organs are quest items. Annihilus, Hellfire Torches and Gheed’s Fortunes are always picked up, a second copy included.`,
          ko: `필터는 ${ko('Horadric Codex')}와 ${ko(QUEST_ITEMS.standard.name)}을 뺀 퀘스트 아이템, ${leg.ko}, 내가 떨어뜨린 장비는 건드리지 않습니다. 우버 보스의 열쇠와 장기도 퀘스트 아이템입니다. ${ko('Annihilus')}, ${ko('Hellfire Torch')}, ${ko("Gheed's Fortune")}은 두 번째 것까지 항상 줍습니다.`,
        },
        {
          en: `A sale needs no room in your bag: Charsi pays her price, Sell Price ranks included, into the run’s gold, and the item goes onto her Buy Back page. A small line over the mana globe says it: “Sold Grim Jack for 120 gold”, then “Sold 3 items for 412 gold” while more sell close together.`,
          ko: `판매에는 인벤토리 공간이 필요 없습니다. ${ko('Charsi')}가 ${ko('Sell Price')} 단계를 포함한 가격을 판의 골드로 지불하고, 아이템은 ${ko('Buy Back')} 페이지로 갑니다. 마나 구체 위에 작은 줄로 알려 줍니다. “${ko('Grim Jack')} 판매: 120 골드”, 연달아 팔리면 “아이템 3개 판매: 412 골드”처럼 표시됩니다.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Setting', ko: '설정' },
            { en: 'What it does', ko: '효과' },
          ],
          rows: LOOT_PRESETS.map((p) => [game(p.name, p.name), game(p.hint, p.hint)]),
        },
      ],
    },
    {
      id: 'quest-items',
      title: { en: 'Quest items', ko: '퀘스트 아이템' },
      intro: {
        en: 'Deckard Cain’s rewards, the Search for Cain’s two items, the Horadric Codex, and the ubers’ keys, organs and Standard of Heroes, with their size and what their box says.',
        ko: '데커드 케인의 보상, 케인을 찾아서 퀘스트의 두 아이템, 호라드림의 고서, 그리고 우버 보스의 열쇠, 장기, 영웅들의 깃발의 크기와 정보 창의 문구입니다.',
      },
      rules: [
        {
          en: `Deckard Cain pays his quests’ rewards in Diablo II’s quest items. Right-click one (hold it on a touch screen) to use it.`,
          ko: `${josa(ko('Deckard Cain'), '은', '는')} 퀘스트 보상을 디아블로 II의 퀘스트 아이템으로 줍니다. 오른쪽 클릭하면(터치 화면에서는 길게 누르면) 사용합니다.`,
        },
        {
          en: `A Book of Skill or Lam Esen’s Tome is read only on your own character screen, in a run or the camp. The screen opens on what it needs.`,
          ko: `${josa(ko('Book of Skill'), '과', '와')} ${josa(ko("Lam Esen's Tome"), '은', '는')} 판 도중이나 야영지에서 내 캐릭터 화면에서만 읽을 수 있습니다. 화면이 필요한 곳으로 열립니다.`,
        },
        {
          en: `Cain’s quest items are bound to the hero who earned them: they lie only in that hero’s inventory or personal stash tab. Charsi won’t buy them and they never drop.`,
          ko: `케인의 퀘스트 아이템은 얻은 영웅에게 귀속됩니다. 그 영웅의 인벤토리나 개인 보관함 탭에만 둘 수 있습니다. ${ko('Charsi')}는 사지 않으며, 떨어뜨릴 수도 없습니다.`,
        },
        {
          en: `A copy whose gift is already yours does nothing, and its box says so in red. That one Charsi takes for nothing, and you can drop it or let it go.`,
          ko: `이미 보상을 받은 사본은 아무 효과가 없으며, 정보 창에 빨간색으로 그렇게 표시됩니다. 그런 사본은 ${ko('Charsi')}가 0 골드에 가져가며, 떨어뜨리거나 버릴 수 있습니다.`,
        },
        {
          en: `Every refusal says why, in a line under the screen and in your hero’s “I can’t”.`,
          ko: `사용할 수 없으면 화면 아래 줄과 영웅의 “할 수 없어”로 이유를 알려 줍니다.`,
        },
        {
          en: `The Horadric Codex drops and belongs to no hero: it lies in the shared tabs and Charsi buys it at a unique’s price. Its name is red on the floor (<a href="@wiki/skill-systems/#modifiers">Skill systems</a>).`,
          ko: `${ko('Horadric Codex')}는 떨어지며 어느 영웅에게도 귀속되지 않습니다. 공유 탭에 둘 수 있고 ${ko('Charsi')}가 고유 아이템 가격에 삽니다. 바닥에서 이름이 빨간색입니다(<a href="@wiki/skill-systems/#modifiers">기술 체계</a>).`,
        },
        {
          en: `The ${QUEST_ITEMS.standard.name}, which Uber Tristram’s Prime Evils drop, belongs to no hero either, and Charsi buys it at a unique’s price. It does nothing, and a right-click on it does nothing. It has a place on the Uniques tab among the charms, after the Hellfire Torch, so the loot filter’s ${collected.en} line can hide or sell the copies after the first.`,
          ko: `${ko('Uber Tristram')}의 대악마들이 떨어뜨리는 ${ko(QUEST_ITEMS.standard.name)}도 어느 영웅에게도 귀속되지 않으며, ${ko('Charsi')}가 고유 아이템 가격에 삽니다. 아무 효과가 없으며, 오른쪽 클릭해도 아무 일도 일어나지 않습니다. 고유 탭의 부적 분류에 ${ko('Hellfire Torch')} 다음 자리가 있으므로, 아이템 필터의 ${collected.ko} 줄로 첫 번째 이후의 것을 숨기거나 팔 수 있습니다.`,
        },
        {
          en: `The keys and organs take no cell: walk onto one to take it, as you take gold, and the save keeps it for every hero. Their names are red on the floor, as the Codex’s. Once your class’s Terror tiers are open, the inventory shows the three keys right of the gold, each with its count; hover them to see who drops each. The four essences are kept the same way, their counts beside the keys; hover one to see what it pays for. The loot filter never hides one (<a href="@wiki/ubers/">The ubers</a>).`,
          ko: `열쇠와 장기는 칸을 차지하지 않습니다. 골드처럼 밟으면 주워지며, 저장 데이터가 모든 영웅을 위해 보관합니다. 코덱스처럼 바닥에서 이름이 빨간색입니다. 직업의 공포 영역 단계가 열리면 인벤토리의 골드 오른쪽에 열쇠 세 개가 개수와 함께 표시되며, 마우스를 올리면 각 열쇠를 누가 떨어뜨리는지 나옵니다. 정수 네 가지도 같은 방식으로 보관되며, 개수가 열쇠 옆에 나옵니다. 마우스를 올리면 어디에 쓰는지 나옵니다. 아이템 필터는 이것들을 숨기지 않습니다(<a href="@wiki/ubers/">우버 보스</a>).`,
        },
        {
          en: `${leg.en} can’t be worn or sold. Its box says: “${legHint.en}” (<a href="@wiki/terror/#climb">Terror tiers</a>).`,
          ko: `${josa(leg.ko, '은', '는')} 착용하거나 팔 수 없습니다. 정보 창에는 “${legHint.ko}”라고 적혀 있습니다(<a href="@wiki/terror/#climb">공포 영역 단계</a>).`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Item', ko: '아이템' },
            { en: 'Size', ko: '크기' },
            { en: 'Its box', ko: '정보 창' },
          ],
          rows: Object.values(QUEST_ITEMS).map((q) => {
            const lines = q.lines.map((l) => game(l, l));
            return [
              game(q.name, q.name),
              `${q.size[0]}×${q.size[1]}`,
              lines.length ? { en: lines.map((l) => l.en).join(' · '), ko: lines.map((l) => l.ko).join(' · ') } : { en: 'Its name alone', ko: '이름뿐' },
            ];
          }),
        },
      ],
    },
    {
      id: 'mercenary',
      title: { en: 'The mercenary’s gear', ko: '용병의 장비' },
      rules: [
        {
          en: `O opens your mercenary’s panel beside the inventory, in a run and in the camp. He has Diablo II’s four slots, his weapon, helm, body armour and left hand, and an amulet and two rings beside them, which no Diablo II hireling wears.`,
          ko: `O로 용병 패널을 인벤토리 옆에 열며, 판 도중과 야영지 모두에서 됩니다. 용병에게는 디아블로 II의 네 칸인 무기, 투구, 갑옷, 왼손이 있고, 그 옆에 목걸이 하나와 반지 두 개 칸이 있습니다. 디아블로 II의 용병은 이것을 착용하지 않습니다.`,
        },
        {
          en: `The ${mercs.rogue} wields bows, the Amazon’s too, but no crossbows, and a quiver of Arrows in her left hand. The ${mercs.desert} wields polearms, spears and javelins. The ${mercs.ironWolf} wields one-handed swords and a shield. The ${mercs.barbarian} wields swords, and a second one-handed sword in his left hand. The ${mercs.frostGrump}, ours at Christmas, wields axes, maces and clubs, and a second one-handed one in his left hand.`,
          ko: `${josa(ko(mercs.rogue), '은', '는')} 활(아마존 전용 활 포함)을 쓰며, 석궁은 쓰지 않고, 왼손에 화살 화살통을 착용합니다. ${josa(ko(mercs.desert), '은', '는')} 미늘창, 창, 투창을 씁니다. ${josa(ko(mercs.ironWolf), '은', '는')} 한손 검과 방패를 씁니다. ${josa(ko(mercs.barbarian), '은', '는')} 검을 쓰며, 왼손에 한손 검을 하나 더 들 수 있습니다. 크리스마스에 고용하는 이 게임만의 ${josa(ko(mercs.frostGrump), '은', '는')} 도끼, 철퇴, 곤봉을 쓰며, 왼손에 한손 도끼, 철퇴, 곤봉을 하나 더 들 수 있습니다.`,
        },
        {
          en: `Only the ${mercs.rogue}, the ${mercs.ironWolf}, the ${mercs.barbarian} and the ${mercs.frostGrump} have a left hand. Any of them wears any helm, body armour, amulet and ring, but no class’s own item but the ${mercs.frostGrump}’s Druid pelts and the ${mercs.rogue}’s Amazon bows.`,
          ko: `왼손은 ${ko(mercs.rogue)}, ${ko(mercs.ironWolf)}, ${ko(mercs.barbarian)}, ${ko(mercs.frostGrump)}에게만 있습니다. 모든 용병은 어떤 투구, 갑옷, 목걸이, 반지든 착용하지만, ${ko(mercs.frostGrump)}의 드루이드 가죽 투구와 ${ko(mercs.rogue)}의 아마존 전용 활 말고는 직업 전용 아이템을 착용하지 않습니다.`,
        },
        {
          en: `Unlike you, he is asked Diablo II’s requirements: the Required Level and the base’s Strength and Dexterity, with Diablo II’s Requirements % and an ethereal item’s 10 less. His gear’s Strength and Dexterity count, but no item meets its own.`,
          ko: `나와 달리 용병에게는 디아블로 II의 착용 조건이 적용됩니다. 필요 레벨과 기본 아이템의 힘, 민첩이며, 디아블로 II의 요구 조건 % 속성과 무형 아이템의 10 감소가 적용됩니다. 장비의 힘과 민첩도 계산되지만, 아이템이 자기 자신의 조건을 채우지는 못합니다.`,
        },
        {
          en: `He can wear gear he doesn’t meet yet: it reads red and gives nothing until he does. While his panel is open, item boxes show the three requirements against him.`,
          ko: `조건을 채우지 못한 장비도 착용할 수 있지만, 빨간색으로 표시되며 조건을 채울 때까지 아무 효과가 없습니다. 용병 패널이 열려 있으면 정보 창에 세 가지 조건이 용병 기준으로 표시됩니다.`,
        },
        {
          en: `His set items count toward his own sets. Charms give him nothing.`,
          ko: `용병의 세트 아이템은 용병 자신의 세트로 계산됩니다. 부적은 용병에게 아무 효과가 없습니다.`,
        },
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'items/',
  group: 'items',
  title: { en: 'Items', ko: '아이템' },
  sub: {
    en: 'Rarities, drops and item levels, Magic Find, uniques, set items and runewords, charms, the stash and the loot filter.',
    ko: '아이템 등급, 드롭과 아이템 레벨, 마법 발견, 고유 아이템, 세트 아이템, 룬어, 부적, 보관함, 아이템 필터.',
  },
  description:
    'D2 Survivors items: rarities and item boxes, no requirements, what drops items and at what item level, Magic Find, uniques, set items and runewords, charms and the Charms window, the stash and its Uniques tab, the loot filter, quest items and the mercenary’s gear.',
  covers: [
    'src/game/items.ts',
    'src/game/itemStats.ts',
    'src/game/itemBoxLines.ts',
    'src/game/pickups.ts',
    'src/game/dropFind.ts',
    'src/game/dropGuard.ts',
    'src/game/lootFilter.ts',
    'src/game/autoSell.ts',
    'src/game/itemCompare.ts',
    'src/game/inventoryHint.ts',
    'src/game/itemGrid.ts',
    'src/game/stashSearch.ts',
    'src/game/uniquesTab.ts',
    'src/game/gearSets.ts',
    'src/game/setList.ts',
    'src/game/runewordList.ts',
    'src/game/questItems.ts',
    'src/game/cainRewards.ts',
    'src/game/mercGear.ts',
    'src/game/hire.ts',
    'src/game/combat.ts',
    'src/game/upgrades.ts',
    'src/game/thief.ts',
    'src/game/experience.ts',
    'src/game/terror.ts',
    'src/game/terrorAffixes.ts',
    'src/game/acts/index.ts',
    'src/game/acts/cows.ts',
    'src/game/character.ts',
    'src/game/meta.ts',
    'src/game/saveCheck.ts',
    'src/game/worldText.ts',
    'src/game/Game.ts',
    'src/game/statRanges.ts',
    'src/game/showItems.ts',
    'src/game/automap.ts',
    'src/game/enemies.ts',
    'src/game/merc.ts',
    'src/game/codexDrop.ts',
    'src/game/pit.ts',
    'src/game/craftRun.ts',
    'src/game/endPull.ts',
    'src/game/openChests.ts',
    'src/game/d2hud.ts',
    'src/game/frontend/optionRows.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
