// The wiki's Camp page (HOR-3886): the Rogue Encampment between runs and everyone in it. Getting there and out, walking
// it, the heroes round the bonfire, the animals; each person and every service with its price or rule (Warriv, Kashya's
// hiring, Akara's word, menu and wares, Charsi's ranks, gear, Imbue and Buy Back, Gheed's gamble, Deckard Cain's
// rewards, the stash, the waypoint's rows); the Dark Wanderer, Hardcore's camp and its graves, Tyrael's wings. The
// mercenaries themselves and Cain's quests are their own pages. Every number is the game's own: its constants, or what
// its functions make of a price.
import { AKARA_LIST, AKARA_TRADE, AFTER_BAAL, akaraLines, SHUTS, TOMES_BACK } from '../../game/akaraMenu.ts';
import { RESTORE_LABEL } from '../../game/buildKept.ts';
import { AKARA_OWN, AKARA_STOCK, BELT_SHUT_NOTE, NO_BELT_ROOM, OWN_CASTER_KINDS, POTION_PRICE } from '../../game/akaraWares.ts';
import { FARM_NAME } from '../../game/acts/cows.ts';
import { CRAFT_NAME } from '../../game/acts/craft.ts';
import { CRAFT_UNLOCK } from '../../game/craft.ts';
import { FINALE_NAME } from '../../game/acts/pandemonium.ts';
import { FINALE_COST, KEY_HOLDERS, UBER_COST } from '../../game/pandemonium.ts';
import { boughtHealing, manaPotion, POTION_MANA } from '../../game/belt.ts';
import { REFUSALS } from '../../game/cainRewards.ts';
import { QUEST_ITEMS } from '../../game/questItems.ts';
import { akaraRing } from '../../game/cainSearch.ts';
import { GRAVE_COUNT } from '../../game/camp.ts';
import { MOO_EVERY } from '../../game/campAnimals.ts';
import { graveDate, graveLines } from '../../game/campGraves.ts';
import { CAMP_HINT, CAMP_HINT_AGAIN_MS, CAMP_HINT_MS, WANDERER_HINT } from '../../game/campHint.ts';
import { ROSTER } from '../../game/classes/index.ts';
import type { ClassName } from '../../game/classes/kit.ts';
import { MAX_LEVEL } from '../../game/config.ts';
import { HARDCORE_WARNING, MODE_NAMES } from '../../game/darkWanderer.ts';
import { DIFFICULTY_NAMES, type Difficulty } from '../../game/difficulty.ts';
import { RESTARTED_AT_99 } from '../../game/glow.ts';
import { HIRE_LEVEL, HIRE_PRICE, MERC_TYPE_NAMES, MERC_TYPES, OPENS_IN, resurrectPrice, SENT_BY } from '../../game/hire.ts';
import {
  GAMBLE_ABOVE,
  GAMBLE_BELOW,
  GAMBLE_MIN_ILVL,
  GAMBLE_RARE,
  GAMBLE_SET,
  GAMBLE_UBER,
  GAMBLE_ULTRA,
  GAMBLE_UNIQUE,
  gambleOffer,
  rollBase,
  sellPrice,
} from '../../game/items.ts';
import { LIFE_SCALE } from '../../game/life.ts';
import {
  buyPrice,
  CHARSI_SELL,
  ENDLESS_IDS,
  extraRankCost,
  extraRankWorth,
  extraWorth,
  gambleLevel,
  gamblePrice,
  imbueCost,
  MAX_EXTRA_RANKS,
  MAX_RETIRED,
  NOT_IN_HARDCORE,
  POWER_UP_IDS,
  POWER_UPS,
  powerUpCost,
  RESET_PRICE_CAP,
  RESET_PRICE_FIRST,
  RESET_PRICE_STEP,
  rollStock,
  type PowerUpId,
  type Save,
} from '../../game/meta.ts';
import { MAX_ITEM_LEVEL } from '../../game/pickups.ts';
import { RESIST_POTIONS } from '../../game/potionStates.ts';
import { QUEST_GIFTS, QUESTS, type QuestReward } from '../../game/quests.ts';
import { SHARD_COUNT } from '../../game/shards.ts';
import { terrorButton, type TerrorRecord } from '../../game/terror.ts';
import { titleFor } from '../../game/titles.ts';
import { INFERNAL_LABEL, INFERNAL_ROW_OPENS, REPLAY_GROUP, REPLAY_LABEL, REPLAY_TABS, OPENS, SIEGE_LABEL, SIEGE_OPENS, TRAINING_LABEL, TRAINING_OPENS, waypointStarts } from '../../game/waypointStarts.ts';
import { DUMMY_RISE, FIRST_COUNT, TRAINING_TIERS, UNKILLABLE_ON } from '../../game/trainingGround.ts';
import { ENDS_SAVED_RUN, endsRunLine } from '../../game/waypointPanel.ts';
import { REROLL_LINE } from '../../game/wareText.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

/** How many items Charsi's gear for sale holds: a stock as her rollStock rolls it (its size; the items are random). */
const stockSize = () => rollStock('barbarian', 5, 'normal').length;
// literal: src/game/meta.ts:537 STOCK_RARES (2): how many of her stock are rolled rare at least.
const STOCK_RARES = 2;
// literal: src/game/meta.ts:651 GAMBLE_SIZE (12): the bases on her gamble.
const GAMBLE_SIZE = 12;
// literal: src/game/Game.ts CRAFT_OPENS (HOR-8740): Tools of the Trade's greyed line at Charsi before it opens.
const CRAFT_OPENS_LINE = 'Clear Terror 100 to open';

/**
 * A save with nothing in it (no ranks, no charms, no Imbue bought), for imbueCost to price the kth Imbue against a
 * gamble on the same base: the share imbueCost's own IMBUE_GAMBLES and IMBUE_GROWTH make of it.
 */
function imbueGambles(k: number): number {
  const fresh = {
    version: 9,
    gold: 0,
    ranks: {},
    bestTimes: { normal: 0, nightmare: 0, hell: 0 },
    unlocked: {},
    stashTabs: {},
    inventoryByClass: {},
    equippedByClass: {},
    stockByClass: {},
    gambleByClass: {},
    imbues: k - 1,
  } as unknown as Save;
  const base = rollBase('Long Sword', 'normal', 1, 1, 'barbarian');
  return imbueCost(fresh, 'barbarian', base) / gamblePrice(base, gambleLevel(fresh, 'barbarian').clvl);
}

const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** 20 → 20th, 21 → 21st. */
const ordinal = (k: number) => `${k}${k % 100 >= 11 && k % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][k % 10] ?? 'th')}`;
const oneIn = (p: number) => n(Math.round(1 / p));
const line = (en: string, ko: string): Line => ({ en, ko });
/** A game name in Korean as ko.json has it, else the English. */
const ko = (en: string) => both(en).ko ?? en;
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({
  en,
  ko: both(en).ko ?? fallback,
});
const NUMERALS = ['I', 'II', 'III', 'IV', 'V'];
const DIFFS: Difficulty[] = ['normal', 'nightmare', 'hell'];
const DIFF: Record<Difficulty, Line> = {
  normal: line('Normal', '보통'),
  nightmare: line('Nightmare', '악몽'),
  hell: line('Hell', '지옥'),
};
const YES = line('Yes', '예');
const NO = line('No', '아니요');

/** A rank's box lines (what it gives, then what it reaches), in both languages. */
function rankLines(id: PowerUpId): Line {
  const def = POWER_UPS[id];
  const whole = both(def.describe).ko;
  const lines = def.describe.split('\n');
  const enText = [lines.reduce((a, l) => (/^[a-z]/.test(l) ? `${a} ${l}` : `${a}. ${l}`)), ...(def.note ? [def.note] : [])].join('. ');
  const koLines = whole && !/[A-Za-z]{3}/.test(whole) ? whole.split('\n') : lines.map((l) => both(l).ko ?? l);
  const koText = [...koLines, ...(def.note ? [ko(def.note)] : [])].join('. ');
  return line(enText, koText);
}

function charsiRanks(): Table {
  return {
    head: [
      line('Rank', ko('Ranks')),
      line('Each rank', '단계마다'),
      line('Ranks', '최대 단계'),
      line('Price of each rank (gold)', '단계별 가격(골드)'),
      line('Past the maximum', '최대 초과'),
    ],
    rows: POWER_UP_IDS.map((id) => {
      const def = POWER_UPS[id];
      const prices = Array.from({ length: def.maxRank }, (_, r) => n(powerUpCost(id, r))).join(', ');
      return [line(def.name, ko(def.name)), rankLines(id), def.maxRank, prices, ENDLESS_IDS.includes(id) ? YES : NO];
    }),
  };
}

/** The ranks past the maximum: what the kth is worth, and its price for one ware. */
function extraRanksTable(example: PowerUpId): Table {
  const ks = [1, 2, 5, 10, 50, 100, MAX_EXTRA_RANKS];
  return {
    head: [
      line('Rank past the maximum', '최대 초과 단계'),
      line('Worth, in ranks', '가치(단계)'),
      line(`${POWER_UPS[example].name}’s price`, `${ko(POWER_UPS[example].name)} 가격`),
    ],
    rows: ks.map((k) => [n(k), String(Number(extraRankWorth(k).toFixed(3))), n(extraRankCost(example, k))]),
    numeric: true,
  };
}

/** The ring's and the amulet's gamble price at each gamble level: the two bases always on offer. */
function gamblePrices(): Table {
  const [ring, amulet] = gambleOffer(1, 1, 'sorceress', 2);
  const levels = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, MAX_ITEM_LEVEL];
  return {
    head: [line('Gamble level', '도박 레벨'), line(ring.name, ko(ring.name)), line(amulet.name, ko(amulet.name))],
    rows: levels.map((l) => [l, n(gamblePrice(ring, l)), n(gamblePrice(amulet, l))]),
    numeric: true,
  };
}

/** Akara's ring for each difficulty's Search for Cain. */
function rings(): Table {
  const search = QUESTS.filter((q) => q.reward === 'ring');
  return {
    head: [line('Difficulty', '난이도'), line('Ring', '반지'), line('Item level', '아이템 레벨')],
    rows: search.map((q) => {
      const d = q.tier as Difficulty;
      const ring = akaraRing(q.id, 'sorceress');
      return [DIFF[d], ring.rarity === 'rare' ? line('Rare', '희귀') : line('Magic', '마법'), ring.roll?.[2] ?? q.ringLevel ?? ''];
    }),
  };
}

/** Cain's rewards: what each gives, and the quests that pay it. */
function cainRewards(): Table {
  const gives: [QuestReward, Line][] = [
    ['potion', line(`+${QUEST_GIFTS.potion * LIFE_SCALE} to maximum life`, `최대 생명력 +${QUEST_GIFTS.potion * LIFE_SCALE}`)],
    ['scroll', line(`+${QUEST_GIFTS.scroll} to all four resistances`, `네 가지 저항 모두 +${QUEST_GIFTS.scroll}`)],
    ['tome', line(`+${QUEST_GIFTS.tome} to the attribute you read it for`, `읽을 때 고른 능력치 +${QUEST_GIFTS.tome}`)],
    [
      'book',
      line(
        `+${QUEST_GIFTS.book} to all skills of the tree you read it for. Each tree takes one Book.`,
        `읽을 때 고른 트리의 모든 기술 +${QUEST_GIFTS.book}. 트리마다 책 하나만 읽을 수 있습니다.`,
      ),
    ],
    ['horadric', line(`+${QUEST_GIFTS.horadric} to all skills`, `모든 기술 +${QUEST_GIFTS.horadric}`)],
    [
      'token',
      line(
        'A free re-draft, in the camp or in your hero’s own run, after the hero’s first Baal',
        '야영지나 영웅 자신의 판에서 쓰는 무료 다시 뽑기. 첫 바알 처치 후에 쓸 수 있습니다',
      ),
    ],
    ['malus', line('Pays for one of Charsi’s Imbues', `${ko('Charsi')}의 마법 부여 1회 값을 치름`)],
  ];
  return {
    head: [line('Reward', '보상'), line('What it gives', '효과'), line('Quests that pay it', '주는 퀘스트')],
    rows: gives.map(([reward, what]) => {
      const name = QUEST_ITEMS[reward as Exclude<QuestReward, 'ring'>].name;
      const quests = QUESTS.filter((q) => q.reward === reward);
      return [line(name, ko(name)), what, line(quests.map((q) => q.name).join(', '), quests.map((q) => ko(q.name)).join(', '))];
    }),
  };
}

function kashyaTable(): Table {
  return {
    head: [
      line('Mercenary', '용병'),
      line('Sent by', '보낸 이'),
      line('Open once any hero reaches', '어느 영웅이든 도달하면 열림'),
      line('Level at least', '최소 레벨'),
      line('Price (gold)', '가격(골드)'),
    ],
    rows: MERC_TYPES.map((type) => {
      const by = SENT_BY[type] ?? 'Kashya';
      const act = NUMERALS[OPENS_IN[type] - 1];
      return [line(MERC_TYPE_NAMES[type], ko(MERC_TYPE_NAMES[type])), line(by, ko(by)), line(`Act ${act}`, `${OPENS_IN[type]}막`), HIRE_LEVEL[type], n(HIRE_PRICE[type])];
    }),
  };
}

function resurrectTable(): Table {
  const top = resurrectPrice(MAX_LEVEL);
  const capAt = Array.from({ length: MAX_LEVEL }, (_, i) => i + 1).find((l) => resurrectPrice(l) === top) ?? MAX_LEVEL;
  const levels = [...new Set([5, 10, 20, 30, 40, 50, 60, 70, capAt])].sort((a, b) => a - b);
  return {
    head: [line('His level', '용병 레벨'), line('Resurrect (gold)', '부활(골드)')],
    rows: levels.map((l) => [l === capAt ? `${l}+` : l, n(resurrectPrice(l))]),
    numeric: true,
  };
}

function titles(): Table {
  return {
    head: [line('Baal slain on', '바알을 처치한 난이도'), line('Softcore title', '소프트코어 칭호'), line('Hardcore title', '하드코어 칭호')],
    rows: DIFFS.map((d) => {
      const man = titleFor('barbarian', d);
      const woman = titleFor('sorceress', d);
      const soft = man === woman ? line(man, title(man)) : line(`${man} (men), ${woman} (women)`, `${title(man)}(남성), ${title(woman)}(여성)`);
      const hard = titleFor('barbarian', d, true);
      return [DIFF[d], soft, line(hard, title(hard))];
    }),
  };
}

/** A title in Korean as the game shows it: ko.json's "title:" entry (its plain "Champion" is the monster's, 정예 괴물). */
const title = (en: string) => both(`title:${en}`).ko ?? en;

/** The classes' own caster kinds at Akara's, as a sentence. */
function casterKinds(): Line {
  const KIND: Record<string, Line> = {
    orb: line('orbs', ko('Orbs')),
    staff: line('staves', ko('Staves')),
    wand: line('wands', ko('Wands')),
    scepter: line('scepters', ko('Scepters')),
  };
  const special = ROSTER.filter((c) => !(OWN_CASTER_KINDS[c.id as ClassName].length === 1 && OWN_CASTER_KINDS[c.id as ClassName][0] === 'staff'));
  const en = special.map((c) => `the ${c.name}’s ${OWN_CASTER_KINDS[c.id as ClassName].map((k) => KIND[k].en).join(' and ')}`).join(', ');
  const koText = special.map((c) => `${ko(c.name)}는 ${OWN_CASTER_KINDS[c.id as ClassName].map((k) => KIND[k].ko).join('와 ')}`).join(', ');
  return line(`${en}, and every other class’s staves`, `${koText}, 다른 직업은 모두 ${KIND.staff.ko}입니다`);
}

function sections(): Section[] {
  const charsi = ko('Charsi');
  const akara = ko('Akara');
  const gheed = ko('Gheed');
  const kashya = ko('Kashya');
  const cain = ko('Deckard Cain');
  const hint = game(CAMP_HINT, '웨이포인트를 클릭하면 진행을 시작하고, 모닥불 곁의 영웅을 클릭하면 그 영웅으로 플레이합니다');
  const wandererSoft = game(WANDERER_HINT.softcore, '모닥불 곁의 어둠의 방랑자가 하드코어로 안내합니다');
  const wandererHard = game(WANDERER_HINT.hardcore, '모닥불 곁의 어둠의 방랑자가 소프트코어로 돌아가는 길을 안내합니다');
  const notEndless = POWER_UP_IDS.filter((id) => !ENDLESS_IDS.includes(id)).map((id) => POWER_UPS[id].name);
  const strength: PowerUpId = 'strength';
  const markup = Math.round(buyPrice(akaraRing('N1', 'sorceress')) / sellPrice(akaraRing('N1', 'sorceress')));
  const free = DIFFS.filter((d) => d !== 'normal').map((d) => DIFFICULTY_NAMES[d]);
  const lastPaid = (RESET_PRICE_CAP - RESET_PRICE_FIRST) / RESET_PRICE_STEP + 1;
  const imbueTimes = (k: number) => Number((imbueGambles(k) / imbueGambles(1)).toFixed(1));
  const healing = {
    normal: boughtHealing('normal').name,
    nightmare: boughtHealing('nightmare').name,
    hell: boughtHealing('hell').name,
  };
  // Her mana potion's grade (belt.ts manaPotion): her name for it is the first act's of the hardest difficulty open.
  const mana = { normal: manaPotion('normal', 0), nightmare: manaPotion('nightmare', 0), hell: manaPotion('hell', 0) };
  const antidote = RESIST_POTIONS.antidote;
  const thawing = RESIST_POTIONS.thawing;
  const ownKinds = casterKinds();
  const beltShut = game(BELT_SHUT_NOTE, '공포 영역 단계 하나에 벨트 물약 사용 불가가 있습니다. 물약은 마실 수 있는 판까지 남습니다');
  const grave = {
    level: 48,
    cls: 'sorceress',
    difficulty: 'hell' as Difficulty,
    act: 4,
    by: 'Venom Lord',
    at: Date.UTC(2026, 9, 26, 12) / 1000,
  };
  const graveEn = graveLines(grave, 'en');
  // In Korean as the game shows them: its monster's D2R name, the rest by ko.json, the day as graveDate writes it.
  const graveKo = graveLines({ ...grave, by: ko(`monster:${grave.by}`) }, 'en').map((l, i, all) => (i === all.length - 1 ? graveDate(grave.at, 'ko') : ko(l)));
  const shuts = SHUTS.terror.map((s) => game(s, s));
  /** Akara's grey line under a start over with a run saved (akaraLines' own, for a saved run in Act III on Nightmare). */
  const endsSaved = akaraLines(
    {
      name: 'Sorceress',
      level: 60,
      bank: { level: 60, redraft: 0, waiting: false },
      free: true,
      price: 0,
      affordable: true,
      saved: { act: 'Act III', where: 'Nightmare', back: 60 },
      glows: false,
      retired: [],
    },
    'main',
    null,
  ).find((l) => l.key === 'restart')!.notes[0].text;
  /** The waypoint's lines under a row (waypointStarts' own words, for a level-48 Sorceress and a retired level-12 one). */
  const rows = waypointStarts({
    name: 'Sorceress',
    saved: null,
    others: [{ act: 0, difficulty: 'Normal', level: 12, whose: 0 }],
    open: ['normal', 'nightmare'],
    kept: () => 48,
    terror: null,
  }).tabs[0].rows;
  const yourHero = rows.find((r) => r.start.kind === 'new')!.line!.text;
  const otherHero = rows.find((r) => r.start.kind === 'continue')!.line!.text;
  /** The Siege's row's line (HOR-8155), as waypointStarts words it for a level-92 Sorceress with no best run yet. */
  const siegeLine = waypointStarts({
    name: 'Sorceress',
    saved: null,
    open: ['normal', 'nightmare', 'hell'],
    kept: () => 92,
    terror: null,
    siege: { level: 92, best: null, infernal: false },
  })
    .tabs[4].rows.find((r) => r.start.kind === 'siege' && !r.start.infernal)!.line!.text;
  /** Tools of the Trade (HOR-8111): Charsi's run to craft an item. */
  const craft = game(CRAFT_NAME, '장인의 도구');
  const siege = game(SIEGE_LABEL, '공성전');
  const infernal = game(INFERNAL_LABEL, '지옥의 공성전');
  /** A tier's button as the end screens name it, for the tier open (7 as the example). */
  const tierOpen = terrorButton({ open: 7 } as TerrorRecord);
  return [
    {
      id: 'getting-there',
      title: line('Getting there and out', '야영지 오가기'),
      rules: [
        line(
          `The Rogue Encampment is the camp between runs: Diablo II’s Act I town, with no monsters and no clock. START, on the screen after PLAY OFFLINE on the main menu, takes you there as the hero you played last. On PLAY ONLINE’s screen, once you’re signed in, SOFTCORE and HARDCORE take you to the online camp.`,
          `${ko('Rogue Encampment')}는 판과 판 사이의 야영지입니다. 디아블로 II의 1막 마을이며, 괴물도 제한 시간도 없습니다. 메인 메뉴의 ${ko('PLAY OFFLINE')} 다음 화면에서 ${ko('START')}를 누르면 마지막으로 플레이한 영웅으로 이곳에 들어옵니다. ${ko('PLAY ONLINE')} 화면에서 로그인한 뒤 소프트코어나 하드코어를 누르면 온라인 야영지로 들어갑니다.`,
        ),
        line(
          `Every run ends back in the camp: a death, a win or SAVE AND EXIT. On the end screens, the way back that would read MAIN MENU reads ROGUE ENCAMPMENT, and so does Esc in their hint. END THE RUN, after Baal, comes back to the camp too.`,
          `모든 판은 야영지로 돌아와 끝납니다. 죽음, 승리, ${ko('SAVE AND EXIT')} 모두 그렇습니다. 종료 화면에서 ${ko('MAIN MENU')} 자리의 버튼과 안내의 Esc에는 ${ko('ROGUE ENCAMPMENT')}라고 적혀 있습니다. 바알 처치 뒤의 ${ko('END THE RUN')}도 야영지로 돌아옵니다.`,
        ),
        line(
          `Back through an endgame level’s blue portal, the camp says the run’s result for a few seconds: the tier’s clear line again, or ${siege.en}’s “Terror 87 reached · 52:10 survived”.`,
          `엔드게임 레벨의 파란 차원문으로 돌아오면 야영지가 몇 초 동안 판의 결과를 알려 줍니다. 단계 클리어 문구를 다시 보여 주거나, ${siege.ko}이면 “공포 영역 87 도달 · 52:10 생존”처럼 나옵니다.`,
        ),
        line(
          `${tierOpen} on a tier’s death screen brings you back beside the waypoint with its panel open on the tiers’ offers.`,
          `단계 사망 화면의 ${ko(tierOpen)} 버튼은 웨이포인트 옆으로 돌아와, 단계 제안이 보이도록 웨이포인트 창을 엽니다.`,
        ),
        line(
          `The waypoint is the camp’s way into a run. The one other is Charsi’s ${craft.en}.`,
          `웨이포인트가 야영지에서 판으로 들어가는 길입니다. 그 밖의 길은 ${charsi}의 ${craft.ko} 하나뿐입니다.`,
        ),
        line(
          `Esc opens the menu over the camp. Its SAVE AND EXIT goes to the main menu: the camp itself has nothing to save.`,
          `Esc를 누르면 야영지 위에 메뉴가 열립니다. 메뉴의 ${ko('SAVE AND EXIT')}는 메인 메뉴로 갑니다. 야영지 자체에는 저장할 것이 없습니다.`,
        ),
        line(
          `A new save is shown the way out until it first takes the waypoint. A save that has played a run never sees it.`,
          `새 저장 데이터는 웨이포인트를 처음 이용할 때까지 나가는 길을 안내받습니다. 판을 한 번이라도 플레이한 저장 데이터에는 나오지 않습니다.`,
        ),
        line(
          `The waypoint’s glow pulses, an arrow bobs over it, and a trail on the ground leads to it from where you stand. While it is off the screen, an arrow at the screen’s edge points to it.`,
          `웨이포인트의 빛이 깜빡이고, 그 위에 화살표가 움직이며, 서 있는 곳에서 웨이포인트까지 땅에 길이 표시됩니다. 웨이포인트가 화면 밖에 있으면 화면 가장자리의 화살표가 그쪽을 가리킵니다.`,
        ),
        line(
          `Each time you come in, one line says “${hint.en}” for <b>${CAMP_HINT_MS / 1000}</b> seconds, and the waypoint’s name stays up over it.`,
          `들어올 때마다 “${hint.ko}”라는 줄이 <b>${CAMP_HINT_MS / 1000}</b>초 동안 나오고, 웨이포인트 이름이 그 위에 계속 표시됩니다.`,
        ),
        line(
          `While the waypoint is off the screen, the same line comes again <b>${CAMP_HINT_AGAIN_MS / 1000}</b> seconds after it went.`,
          `웨이포인트가 화면 밖에 있으면 같은 줄이 사라진 지 <b>${CAMP_HINT_AGAIN_MS / 1000}</b>초 뒤에 다시 나옵니다.`,
        ),
        line(
          `After that, the camp names the Dark Wanderer once a save, the same way: “${wandererSoft.en}”, or in Hardcore’s camp “${wandererHard.en}”.`,
          `그 뒤에는 저장 데이터마다 한 번, 같은 방식으로 ${ko('Dark Wanderer')}를 알려 줍니다. “${wandererSoft.ko}”, 하드코어 야영지에서는 “${wandererHard.ko}”.`,
        ),
      ],
    },
    {
      id: 'walking',
      title: line('Walking the camp', '야영지 걷기'),
      rules: [
        line(
          `You walk as in a run: a click or a held mouse button, the arrow keys (W, A, S and D too with MOVE WITH WASD on), a finger, or a gamepad’s stick.`,
          `판에서처럼 걷습니다. 클릭하거나 마우스 버튼을 누르고 있거나, 방향키(${ko('MOVE WITH WASD')}을 켜면 W, A, S, D도), 손가락, 게임패드 스틱을 씁니다.`,
        ),
        line(
          `Your life stays full. The HUD names the Rogue Encampment at the top right, with none of a run’s clock, kills or build.`,
          `생명력은 가득 찬 채로 유지됩니다. HUD 오른쪽 위에 ${ko('Rogue Encampment')}가 표시되며, 판의 시계, 처치 수, 빌드는 표시되지 않습니다.`,
        ),
        line(
          `Softcore’s camp is in daylight. The bonfire and the torches cast Diablo II’s light, and the town’s music plays.`,
          `소프트코어 야영지는 낮입니다. 모닥불과 횃불이 디아블로 II의 빛을 내고, 마을 음악이 나옵니다.`,
        ),
        line(
          `Now and then it rains over the camp, as over Diablo II’s Rogue Encampment (<a href="@wiki/a-run/#weather">A run</a>).`,
          `디아블로 II의 ${ko('Rogue Encampment')}처럼 야영지에도 이따금 비가 옵니다(<a href="@wiki/a-run/#weather">판</a>).`,
        ),
        line(
          `Walls, the camp’s people and the heroes round the bonfire stand in your way. Walking into a wall slides you along it.`,
          `벽, 야영지 사람들, 모닥불 주위의 영웅들은 길을 막습니다. 벽으로 걸어가면 벽을 따라 미끄러집니다.`,
        ),
        line(
          `A click walks you round whatever stands in the way to the spot you clicked, as in Diablo II. Sent somewhere you can’t reach, you stop.`,
          `클릭하면 디아블로 II처럼 길을 막는 것을 돌아서 클릭한 곳까지 걸어갑니다. 갈 수 없는 곳을 클릭하면 멈춥니다.`,
        ),
        line(`The roof of the tent you stand in isn’t drawn until you step out.`, `서 있는 천막의 지붕은 밖으로 나올 때까지 그려지지 않습니다.`),
        line(
          `The bridge past the east gate is closed: past it Diablo II has the Blood Moor, and this camp has nothing.`,
          `동쪽 문 너머의 다리는 막혀 있습니다. 디아블로 II에서는 그 너머가 ${ko('Blood Moor')}이지만, 이 야영지에는 아무것도 없습니다.`,
        ),
        line(
          `The camera follows you, and stops short near the map’s edges, so it never shows past the town.`,
          `카메라는 영웅을 따라가며, 지도 가장자리에서는 마을 바깥이 보이지 않도록 조금 덜 움직입니다.`,
        ),
        line(
          `I or C opens the inventory and the character screen, T the skill tree, and Esc the menu. Options, KEYBOARD rebinds every key but Esc (<a href="@wiki/getting-started/#keyboard-and-mouse">Getting started</a>).`,
          `I나 C는 인벤토리와 캐릭터 화면을, T는 기술 트리를, Esc는 메뉴를 엽니다. 설정, ${ko('KEYBOARD')}에서 Esc 말고 모든 키를 바꿀 수 있습니다(<a href="@wiki/getting-started/#keyboard-and-mouse">시작하기</a>).`,
        ),
        line(
          `On a gamepad, the interact button walks you to the nearest of the camp’s people, the stash chest, the boards’ book (online), the waypoint and the heroes round the bonfire. B closes a window.`,
          `게임패드에서는 상호작용 버튼을 누르면 야영지 사람들, 보관함 상자, 순위표 책(온라인), 웨이포인트, 모닥불 주위 영웅 가운데 가장 가까운 곳으로 걸어갑니다. B는 창을 닫습니다.`,
        ),
      ],
    },
    {
      id: 'people',
      title: line('Its people', '야영지 사람들'),
      tables: [
        {
          head: [line('Who', '누구'), line('What they do', '하는 일')],
          rows: [
            [line('Warriv', ko('Warriv')), line('Greets you, and nothing more', '인사만 합니다')],
            [line('Kashya', kashya), line('Hires out mercenaries, and resurrects a fallen one', '용병을 고용하고, 쓰러진 용병을 부활시킵니다')],
            [
              line('Akara', akara),
              line(
                'Sells potions and caster weapons, re-drafts or restarts your hero, keeps your earlier heroes, and asks for the Search for Cain',
                '물약과 시전 무기를 팔고, 영웅을 다시 뽑거나 처음부터 다시 시작하게 하며, 이전 영웅을 보관하고, 케인을 찾아서를 맡깁니다',
              ),
            ],
            [
              line('Charsi', charsi),
              line(
                `Sells her ranks and gear, imbues, buys what you sell and sells it back, tempers and upgrades at her Forge, and starts ${craft.en}`,
                `단계와 장비를 팔고, 마법을 부여하며, 판 아이템을 사고 되팔아 주고, 대장간에서 강화와 업그레이드를 해 주며, ${craft.ko}를 시작하게 합니다`,
              ),
            ],
            [line('Gheed', gheed), line('Gambling', '도박')],
            [
              line('Deckard Cain', cain),
              line('Hands over quest rewards and opens the Quest Log, once you have freed him', '구출한 뒤부터 퀘스트 보상을 건네고 퀘스트 기록을 엽니다'),
            ],
            [line('The stash chest', '보관함 상자'), line('The stash', '보관함')],
            [
              line('The book on its stand', '받침대 위의 책'),
              line('The boards, in online play alone: offline play has no boards and no book', '순위표. 온라인 플레이에만 있습니다. 오프라인 플레이에는 순위표도 책도 없습니다'),
            ],
            [line('The Dark Wanderer', ko('Dark Wanderer')), line('Takes you between Softcore and Hardcore', '소프트코어와 하드코어 사이를 오가게 합니다')],
          ],
        },
      ],
      rules: [
        line(
          `Click or tap one of them, or press a gamepad’s interact button, and you walk up to that person, who talks once you stand alongside. Walking past never opens anything, as in Diablo II.`,
          `사람을 클릭하거나 누르면, 또는 게임패드의 상호작용 버튼을 누르면 그 사람에게 걸어갑니다. 곁에 서면 말을 겁니다. 디아블로 II처럼 지나가기만 해서는 아무것도 열리지 않습니다.`,
        ),
        line(`The rogues on guard aren’t anyone’s to talk to.`, `보초를 서는 로그들과는 대화할 수 없습니다.`),
        line(
          `Each window opens beside your inventory over the camp. Back or Esc closes it, and you stay where you stood.`,
          `창은 모두 야영지 위, 인벤토리 옆에 열립니다. 뒤로나 Esc로 닫으면 서 있던 자리에 그대로 있습니다.`,
        ),
        line(
          `A person with something new for the hero you play wears Diablo II’s yellow “!” overhead: Akara while she has a word of the Search for Cain, Deckard Cain while he holds a reward, and Charsi while you carry a Horadric Malus, and while ${craft.en} is open to your class and never started, or a crafted item waits with her. It goes once that is done: the word said, the reward handed over, the Malus spent on an Imbue, ${craft.en} started, the item collected.`,
          `플레이 중인 영웅에게 새로 할 말이 있는 사람은 머리 위에 디아블로 II의 노란 “!”가 뜹니다. ${akara}는 케인을 찾아서에 대해 할 말이 있을 때, ${cain}은 보상을 맡고 있을 때, ${charsi}는 ${ko('Horadric Malus')}를 지니고 있을 때, 그리고 직업에 ${craft.ko}가 열렸지만 한 번도 시작하지 않았거나 제작한 아이템이 맡겨져 있을 때입니다. 그 일이 끝나면 사라집니다. 할 말을 하고, 보상을 건네고, 망치로 마법 부여를 하고, ${craft.ko}를 시작하고, 아이템을 받으면 사라집니다.`,
        ),
        line(`A reward that waits for room in your inventory keeps the “!” on.`, `인벤토리 공간을 기다리는 보상이 있으면 “!”가 계속 떠 있습니다.`),
        line(
          `Every window here spends your banked gold. A run’s gold goes into the bank as the run ends (<a href="@wiki/saves/#the-save">Saves</a>).`,
          `이곳의 창은 모두 보관한 골드를 씁니다. 판의 골드는 판이 끝날 때 보관됩니다(<a href="@wiki/saves/#the-save">저장</a>).`,
        ),
        line(
          `Click a ware to buy it. On a touch screen, the first tap shows it and the second buys it.`,
          `상품을 클릭하면 삽니다. 터치 화면에서는 처음 누르면 정보를 보여 주고, 다시 누르면 삽니다.`,
        ),
      ],
    },
    {
      id: 'kashya',
      title: line('Kashya: hiring', `${kashya}: 고용`),
      intro: line(
        `What a mercenary does in a run is on the <a href="@wiki/mercenaries/">Mercenaries</a> page.`,
        `용병이 판에서 하는 일은 <a href="@wiki/mercenaries/">용병</a> 문서에 있습니다.`,
      ),
      tables: [kashyaTable(), resurrectTable()],
      rules: [
        line(
          `Kashya’s menu has Hire, Resurrect while your class’s mercenary is dead, and Cancel.`,
          `${kashya}의 메뉴에는 ${ko('Hire')}, 직업의 용병이 죽어 있을 때의 ${ko('Resurrect')}, ${ko('Cancel')}가 있습니다.`,
        ),
        line(
          `Hire lists a new mercenary of each type that is open, by his Diablo II name, with his type, who sent him, his level and his price.`,
          `고용 목록에는 열린 종류마다 새 용병이 디아블로 II의 이름으로 나오며, 종류, 보낸 이, 레벨, 가격이 함께 표시됩니다.`,
        ),
        line(
          `A type opens for the whole save once any hero reaches its act. Act IV opens none.`,
          `종류는 어느 영웅이든 그 막에 도달하면 저장 데이터 전체에 열립니다. 4막에서는 새로 열리는 종류가 없습니다.`,
        ),
        line(
          `One mercenary fights for a class at a time. Hiring another sends the one fighting to wait with Kashya, with his name, skills and gear.`,
          `한 직업에는 한 번에 용병 하나만 함께 싸웁니다. 다른 용병을 고용하면 함께 싸우던 용병은 이름, 기술, 장비를 그대로 지닌 채 ${kashya}에게서 기다립니다.`,
        ),
        line(`A mercenary waiting with her is listed as yours, free to take back.`, `${kashya}에게서 기다리는 용병은 내 용병으로 표시되며, 무료로 다시 데려올 수 있습니다.`),
        line(
          `A class keeps one of each type. Hiring a new one of a type it keeps replaces that one, on a second click, and what he wore goes into your inventory or stash.`,
          `직업마다 종류별로 하나씩 둘 수 있습니다. 이미 둔 종류를 새로 고용하면 두 번째 클릭에 그 용병과 바뀌며, 그가 착용하던 장비는 인벤토리나 보관함으로 갑니다.`,
        ),
        line(
          `His level is your hero’s level for the next run, and never under his type’s level in the table.`,
          `용병의 레벨은 영웅이 다음 판을 시작하는 레벨이며, 표에 있는 종류별 최소 레벨보다 낮아지지 않습니다.`,
        ),
        line(
          `Her prices are a tenth of Diablo II’s, as gold comes at about a tenth of its pace.`,
          `가격은 디아블로 II의 10분의 1입니다. 골드도 디아블로 II의 약 10분의 1 속도로 모이기 때문입니다.`,
        ),
        line(
          `Your class’s first Rogue Scout is free once it has killed Blood Raven, if it has never hired one, as Diablo II gives one for the Sisters’ Burial Grounds.`,
          `직업이 ${ko('Blood Raven')}를 처치하면, 로그 정찰병을 고용한 적이 없을 때 첫 ${ko('Rogue Scout')}은 무료입니다. 디아블로 II에서 자매들의 매장지 보상으로 하나를 주는 것과 같습니다.`,
        ),
        line(
          `Resurrect brings a fallen mercenary back for a tenth of Diablo II’s price: <b>${resurrectPrice(20) / 400}</b> × his level² gold, up to <b>${n(resurrectPrice(MAX_LEVEL))}</b>.`,
          `${ko('Resurrect')}은 쓰러진 용병을 디아블로 II 가격의 10분의 1로 되살립니다. <b>${resurrectPrice(20) / 400}</b> × 용병 레벨² 골드이며, 최대 <b>${n(resurrectPrice(MAX_LEVEL))}</b> 골드입니다.`,
        ),
      ],
    },
    {
      id: 'akara',
      title: line('Akara', akara),
      rules: [
        line(
          `Akara’s menu has ${AKARA_TRADE.label}, Re-draft your skills, Reset your stats, Start over at level 1, Earlier heroes while she keeps any, and Cancel.`,
          `${akara}의 메뉴에는 ${ko(AKARA_TRADE.label)}, ${ko('Re-draft your skills')}, ${ko('Reset your stats')}, ${ko('Start over at level 1')}, 보관한 영웅이 있을 때의 이전 영웅, ${ko('Cancel')}가 있습니다.`,
        ),
        line(
          `Reset your stats gives back every stat point your hero placed on Strength, Dexterity, Vitality and Energy, to spend again on the character screen. Lam Esen’s Tomes come back to read again. Skills, passives, evolutions, level, gear and Books of Skill stay as they are.`,
          `${ko('Reset your stats')}는 영웅이 힘, 민첩, 활력, 에너지에 올린 능력치 포인트를 모두 돌려주어 캐릭터 화면에서 다시 분배하게 합니다. ${ko("Lam Esen's Tome")}도 돌려받아 다시 읽습니다. 기술, 패시브, 진화, 레벨, 장비, 기술 책은 그대로입니다.`,
        ),
        line(
          `It costs what the re-draft costs and counts with it: a free one while your hero has one left (one for each difficulty beaten), then ${n(RESET_PRICE_FIRST)} gold, rising by ${n(RESET_PRICE_STEP)} for each paid reset or re-draft up to ${n(RESET_PRICE_CAP)}. With no stat point placed it’s greyed.`,
          `다시 뽑기와 같은 값이며 같이 셉니다. 남은 무료 초기화가 있으면 무료(깬 난이도마다 하나), 그다음은 ${n(RESET_PRICE_FIRST)} 골드이고 유료 초기화나 다시 뽑기를 할 때마다 ${n(RESET_PRICE_STEP)} 골드씩 올라 최대 ${n(RESET_PRICE_CAP)} 골드입니다. 올린 능력치 포인트가 없으면 회색입니다.`,
        ),
        line(
          `The re-draft, the stats reset, the start over and a swap each ask for a second click. Only the re-draft and the stats reset can be undone, by Akara’s restore (<a href="#re-draft">below</a>). The start over’s and a swap’s say in red what happens.`,
          `다시 뽑기, 능력치 초기화, 처음부터 다시 시작, 교체는 모두 두 번째 클릭을 요구합니다. 되돌릴 수 있는 것은 다시 뽑기와 능력치 초기화뿐이며, ${akara}의 되돌리기로 되돌립니다(<a href="#re-draft">아래</a>). 처음부터 다시 시작과 교체는 그때 무슨 일이 일어나는지 빨간색으로 알려 줍니다.`,
        ),
        line(
          `The re-draft, the stats reset and the start over come once your hero has killed Baal for the first time. Before that, the menu says “${AFTER_BAAL}”, greyed.`,
          `다시 뽑기, 능력치 초기화, 처음부터 다시 시작은 영웅이 처음으로 바알을 처치한 뒤에 나옵니다. 그 전에는 메뉴에 “${ko(AFTER_BAAL)}”라고 회색으로 나옵니다.`,
        ),
      ],
    },
    {
      id: 'search-for-cain',
      title: line('Akara and the Search for Cain', `${akara}와 케인을 찾아서`),
      intro: line(`The quest itself is on the <a href="@wiki/quests/">Quests</a> page.`, `퀘스트 자체는 <a href="@wiki/quests/">퀘스트</a> 문서에 있습니다.`),
      tables: [rings()],
      rules: [
        line(
          `Akara speaks of the Search for Cain before her menu, as Diablo II’s people speak of their quest first. Her menu then waits for your next click.`,
          `디아블로 II의 사람들이 퀘스트 이야기를 먼저 하듯, ${akara}는 메뉴보다 케인을 찾아서 이야기를 먼저 합니다. 메뉴는 다음 클릭에 열립니다.`,
        ),
        line(
          `The first time you click her on the hardest difficulty your class has open, while the quest is open there, she asks you to bring her the Scroll of Inifuss. A class that opens a harder difficulty hears it again there.`,
          `직업이 연 가장 어려운 난이도에서 퀘스트가 열려 있으면, 처음 클릭했을 때 ${ko('Scroll of Inifuss')}를 가져오라고 합니다. 더 어려운 난이도를 열면 그 난이도에서 다시 듣습니다.`,
        ),
        line(
          `Bring her the Scroll, carried or in your personal stash tab, and she gives back the Key to the Cairn Stones in its place.`,
          `두루마리를 지니거나 개인 보관함 탭에 넣어 두고 말을 걸면, 그 자리에 ${ko('Key to the Cairn Stones')}를 돌려줍니다.`,
        ),
        line(
          `Once Cain is free, she thanks you with a ring for each Search for Cain your class has done and she hasn’t paid for.`,
          `케인을 구출하면, 직업이 끝냈지만 아직 받지 않은 케인을 찾아서마다 감사의 반지를 하나씩 줍니다.`,
        ),
        line(
          `A ring needs room in your inventory. Without it, your hero says “I can't carry anymore.”, Akara keeps the ring for you, and her menu opens on the same click.`,
          `반지를 받으려면 인벤토리에 공간이 있어야 합니다. 공간이 없으면 영웅이 “${ko("I can't carry anymore.")}”라고 말하고, ${akara}가 반지를 맡아 두며, 같은 클릭에 메뉴가 열립니다.`,
        ),
      ],
    },
    {
      id: 'akara-trade',
      title: line('Akara’s Trade', `${akara}의 거래`),
      rules: [
        line(
          `Trade opens her window beside your inventory, with three pages: Potions, Weapons and Buy Back.`,
          `${ko('Trade')}는 인벤토리 옆에 ${akara}의 창을 엽니다. 물약, 무기, 되사기의 세 페이지가 있습니다.`,
        ),
        line(
          `Potions sells a healing potion, an ${antidote.name} and a ${thawing.name}, for <b>${n(POTION_PRICE)}</b> gold each, and to a Sorceress a mana potion too, which fills your Energy Shield.`,
          `물약 페이지는 치유 물약, ${ko(antidote.name)}, ${ko(thawing.name)}을 하나에 <b>${n(POTION_PRICE)}</b> 골드에 팝니다. 원소술사에게는 마력 보호막을 채우는 마나 물약도 팝니다.`,
        ),
        line(
          `Her healing potion is named by the hardest difficulty your class has open: a ${healing.normal} on Normal, a ${healing.nightmare} once Nightmare is open, a ${healing.hell} once Hell is.`,
          `치유 물약의 이름은 직업이 연 가장 어려운 난이도를 따릅니다. 보통만 열려 있으면 ${ko(healing.normal)}, 악몽이 열리면 ${ko(healing.nightmare)}, 지옥이 열리면 ${ko(healing.hell)}입니다.`,
        ),
        line(
          `What you buy waits for your hero’s next run, a new one or one you CONTINUE, whose belt takes it as if you had picked it up. What doesn’t fit waits for the run after.`,
          `산 물약은 영웅의 다음 판을 기다립니다. 새 판이든 계속하기로 이어 가는 판이든, 그 판의 벨트에 주운 것처럼 들어갑니다. 들어가지 않은 물약은 그다음 판을 기다립니다.`,
        ),
        line(
          `Whatever its name, it heals by the run you drink it in: as a ${healing.normal} on Normal, a ${healing.nightmare} on Nightmare, a ${healing.hell} on Hell and the Terror tiers (<a href="@wiki/a-run/#potions">A run</a>).`,
          `이름과 상관없이 마시는 판에 따라 회복합니다. 보통에서는 ${ko(healing.normal)}, 악몽에서는 ${ko(healing.nightmare)}, 지옥과 공포 영역 단계에서는 ${ko(healing.hell)}만큼입니다(<a href="@wiki/a-run/#potions">판</a>).`,
        ),
        line(
          `Her mana potion is named by the grade the first act of your hardest difficulty finds: a ${mana.normal.name} on Normal, a ${mana.nightmare.name} once Nightmare is open. Whatever its name, it fills your Energy Shield as a mana potion found where you drink it does: a ${mana.hell.name}’s <b>${mana.hell.mana * POTION_MANA.sorceress}</b> mana in Hell and the Terror tiers.`,
          `마나 물약의 이름은 가장 어려운 난이도의 첫 막에서 나오는 등급을 따릅니다. 보통만 열려 있으면 ${ko(mana.normal.name)}, 악몽이 열리면 ${ko(mana.nightmare.name)}입니다. 이름과 상관없이 마시는 곳에서 찾은 마나 물약만큼 ${ko('Energy Shield')}을 채웁니다. 지옥과 공포 영역 단계에서는 ${ko(mana.hell.name)}의 마나 <b>${mana.hell.mana * POTION_MANA.sorceress}</b>입니다.`,
        ),
        line(
          `The ${antidote.name} cures poison and gives Poison Resist +${antidote.resist}% and +${antidote.maxResist}% to Maximum Poison Resist for ${antidote.seconds} seconds. The ${thawing.name} does the same for freezing, chill and cold.`,
          `${ko(antidote.name)}은 중독을 치료하고 ${antidote.seconds}초 동안 독 저항 +${antidote.resist}%, 최대 독 저항 +${antidote.maxResist}%를 줍니다. ${ko(thawing.name)}은 빙결, 냉기 둔화, 냉기에 대해 같은 효과를 냅니다.`,
        ),
        line(
          `She sells no more than the belt you wear holds, each kind in a column of its own. Past that she says “${NO_BELT_ROOM}”.`,
          `착용한 벨트에 들어가는 만큼만 팔며, 종류마다 한 칸 열을 따로 씁니다. 그 이상은 “${ko(NO_BELT_ROOM)}”라고 합니다.`,
        ),
        line(
          `A Terror tier with No Potions in the Belt leaves what you bought waiting for a run that can drink it. While one of your tier offers has it, each potion’s box says so in grey: “${BELT_SHUT_NOTE}”.`,
          `${ko('No Potions in the Belt')}가 붙은 공포 영역 단계에서는 산 물약이 마실 수 있는 판을 계속 기다립니다. 단계 제안 가운데 하나에 그것이 붙어 있으면 물약마다 정보 창에 회색으로 “${beltShut.ko}”라고 나옵니다.`,
        ),
        line(
          `Weapons has <b>${AKARA_STOCK}</b> magic caster weapons for your class: <b>${AKARA_OWN}</b> of its own kinds and the rest of the others. Its own kinds are ${ownKinds.en}.`,
          `무기 페이지에는 직업을 위한 마법 시전 무기 <b>${AKARA_STOCK}</b>개가 있습니다. <b>${AKARA_OWN}</b>개는 직업의 종류이고 나머지는 다른 종류입니다. ${ownKinds.ko}.`,
        ),
        line(
          `They are priced as Charsi’s gear, and are new after each run of the class. An orb is the Sorceress’s own, so it shows in red to every other class.`,
          `가격은 ${charsi}의 장비와 같이 매기며, 직업의 판이 끝날 때마다 새로 바뀝니다. 보주는 ${ko('Sorceress')} 전용이므로 다른 직업에게는 빨간색으로 표시됩니다.`,
        ),
        line(`Buy Back is Charsi’s list of what you sold, at the same prices.`, `${ko('Buy Back')}는 ${charsi}의 판매 목록과 같으며, 가격도 같습니다.`),
        line(`An item put down on her panel is sold, as at Charsi’s.`, `${akara}의 창에 아이템을 내려놓으면 ${charsi}에게서처럼 팔립니다.`),
      ],
    },
    {
      id: 're-draft',
      title: line('Re-draft your skills', ko('Re-draft your skills')),
      rules: [
        line(
          `Akara’s re-draft gives back every pick your hero made: your hero keeps level, experience, gear and Charsi’s ranks.`,
          `${akara}의 다시 뽑기는 영웅이 고른 것을 모두 돌려줍니다. 레벨, 경험치, 장비, ${charsi}의 단계는 그대로입니다.`,
        ),
        line(
          `Your attribute picks come back as stat points to place on the camp’s character screen. Your skill, passive and tree levels are drafted again there and then.`,
          `능력치 선택은 남은 능력치 포인트로 돌아오며, 야영지의 캐릭터 화면에서 배분합니다. 기술, 지속 효과, 트리 레벨은 그 자리에서 다시 뽑습니다.`,
        ),
        line(
          `The re-draft is the level-up screen with no attribute cards. Each card takes what it offers toward its maximum, as far as your level and the levels still to place allow.`,
          `다시 뽑기는 능력치 카드가 없는 레벨 업 화면입니다. 카드마다 레벨과 남은 레벨이 허락하는 만큼 최대치를 향해 올립니다.`,
        ),
        line(
          `A +1 to a skill tree you hold a skill or passive on is drawn here like any other card, not only once your build is full as in a run, so the tree levels your hero had can go back on the trees.`,
          `기술이나 지속 효과를 하나라도 가진 기술 트리의 +1은 판에서처럼 빌드가 다 찼을 때만이 아니라 여기서는 다른 카드처럼 뽑히므로, 영웅이 가졌던 트리 레벨을 다시 트리에 둘 수 있습니다.`,
        ),
        line(
          `Reroll works as in a run, and Skip draws a new hand. The cards keep enough levels back to fill every free slot that has a skill or passive left to take it.`,
          `${ko('Reroll')}은 판에서와 같고, ${ko('Skip')}은 새 카드를 뽑습니다. 카드는 남은 기술이나 지속 효과가 들어갈 수 있는 빈 칸을 모두 채울 만큼 레벨을 남겨 둡니다.`,
        ),
        line(
          `A card you banish here is gone for the rest of the re-draft. An evolution’s card banished stays gone until your next re-draft, past every Baal: no chest evolves that skill meanwhile, its hover says so, and the skill tree puts a red X on the evolution.`,
          `여기서 ${ko('Banish')}한 카드는 다시 뽑기가 끝날 때까지 나오지 않습니다. ${ko('Banish')}한 진화 카드는 바알을 지나도 다음 다시 뽑기까지 나오지 않으며, 그동안 어떤 상자도 그 기술을 진화시키지 않고, 기술 설명에도 그렇게 나오며, 기술 트리의 진화 기술에 빨간 X가 표시됩니다.`,
        ),
        line(
          `A skill ready to evolve comes as a card of its own (<a href="@wiki/skill-systems/#evolutions">Skill systems</a>).`,
          `진화할 준비가 된 기술은 따로 카드로 나옵니다(<a href="@wiki/skill-systems/#evolutions">기술 체계</a>).`,
        ),
        line(
          `The Lam Esen’s Tomes and Books of Skill you read go back to Cain, who hands them over again to read for any attribute or tree. The other gifts of his stay. Akara’s line says so: “${TOMES_BACK}”.`,
          `읽은 ${ko("Lam Esen's Tome")}와 ${ko('Book of Skill')}은 케인에게 돌아가며, 케인이 다시 건네주면 원하는 능력치나 트리에 다시 읽습니다. 케인의 다른 선물은 그대로입니다. ${akara}의 줄에도 “${ko(TOMES_BACK)}”라고 나옵니다.`,
        ),
        line(
          `It is free once for each of ${free.join(', ')} and the Terror tiers your class has opened.`,
          `직업이 연 ${free.map((d) => ko(d)).join(', ')}, 공포 영역 단계마다 한 번씩 무료입니다.`,
        ),
        line(
          `After those, it costs gold from the bank: <b>${n(RESET_PRICE_FIRST)}</b> for the first paid one, <b>${n(RESET_PRICE_STEP)}</b> more for each after, up to <b>${n(RESET_PRICE_CAP)}</b> from the ${ordinal(lastPaid)} on.`,
          `그 뒤에는 보관한 골드가 듭니다. 첫 유료 다시 뽑기는 <b>${n(RESET_PRICE_FIRST)}</b>, 그 뒤로 매번 <b>${n(RESET_PRICE_STEP)}</b>씩 오르며, ${lastPaid}번째부터는 <b>${n(RESET_PRICE_CAP)}</b>입니다.`,
        ),
        line(
          `The count of paid re-drafts is your class’s. A start over or a swap keeps it.`,
          `유료 다시 뽑기 횟수는 직업마다 셉니다. 처음부터 다시 시작하거나 교체해도 그대로 남습니다.`,
        ),
        line(
          `While your hero holds more stat points than Diablo II gives at that level, from an older version of the game, the re-draft is free and takes none of the free ones.`,
          `게임의 이전 버전 때문에 영웅이 레벨에 비해 디아블로 II보다 많은 능력치 포인트를 가지고 있으면, 다시 뽑기는 무료이며 무료 횟수도 쓰지 않습니다.`,
        ),
        line(
          `With a run of your hero’s saved, the re-draft takes the run too, charged once: you re-draft it where you stand, and CONTINUE plays the new build.`,
          `영웅의 판이 저장되어 있으면 다시 뽑기는 그 판에도 적용되며 값은 한 번만 냅니다. 그 자리에서 다시 뽑고, 계속하기는 새 빌드로 진행합니다.`,
        ),
        line(
          `A re-draft left half done goes on from where you stopped. Akara’s line then reads “Re-draft your skills” with the levels still to place.`,
          `중간에 멈춘 다시 뽑기는 멈춘 곳에서 이어집니다. 그때 ${akara}의 줄에는 “${ko('Re-draft your skills')}”와 남은 레벨이 표시됩니다.`,
        ),
        line(
          `Akara keeps the build your hero had before the last re-draft or stats-only reset, a Token’s re-draft too. Until your hero’s next Baal or Terror tier cleared, her line “${RESTORE_LABEL}” puts it back, free: your saved run’s too while it’s the run the reset touched. The reset’s price isn’t given back, and the build is restored once.`,
          `${akara}는 마지막 다시 뽑기나 능력치 초기화(${ko('Token of Absolution')} 포함) 전의 빌드를 보관합니다. 영웅이 다음 바알을 처치하거나 공포 영역 단계를 끝낼 때까지, “${ko(RESTORE_LABEL)}” 줄로 무료로 되돌립니다. 저장된 판이 초기화된 그 판이면 판의 빌드도 되돌립니다. 초기화에 낸 값은 돌려받지 않으며, 한 번만 되돌릴 수 있습니다.`,
        ),
        line(
          `A Token of Absolution is the same re-draft, free, and takes none of the free ones. Use it from your inventory on the character screen, in the camp or in your hero’s own run.`,
          `${ko('Token of Absolution')}는 같은 다시 뽑기를 무료로 하며, 무료 횟수도 쓰지 않습니다. 야영지나 영웅 자신의 판에서 캐릭터 화면의 인벤토리에서 사용합니다.`,
        ),
        line(
          `Before your hero’s first Baal there is nothing to re-draft: the Token stays, and says “${REFUSALS.tokenBank}”.`,
          `첫 바알 처치 전에는 다시 뽑을 것이 없으므로 징표가 그대로 남고, “${ko(REFUSALS.tokenBank)}”라고 나옵니다.`,
        ),
      ],
    },
    {
      id: 'start-over',
      title: line('Start over at level 1', ko('Start over at level 1')),
      rules: [
        line(
          `Akara starts your hero over at level 1, at Normal’s Act I, with no build. It is free.`,
          `${akara}는 영웅을 빌드 없이 보통 1막의 레벨 1부터 다시 시작하게 합니다. 무료입니다.`,
        ),
        line(
          `Your hero keeps the class’s gear, inventory, stash and mercenary, whose level follows your hero’s, and Cain’s gifts and quests, so no gift is paid twice.`,
          `직업의 장비, 인벤토리, 보관함, 용병(레벨은 영웅을 따름), 케인의 선물과 퀘스트는 그대로 남으므로 같은 선물을 두 번 받지는 않습니다.`,
        ),
        line(
          `Nightmare, Hell and the Terror tiers close until your hero beats Baal on each again. The second click says what closes: “${shuts.map((s) => s.en).join(' ')}”`,
          `악몽, 지옥, 공포 영역 단계는 각 난이도에서 다시 바알을 처치할 때까지 닫힙니다. 두 번째 클릭에 무엇이 닫히는지 알려 줍니다. “${shuts.map((s) => s.ko).join(' ')}”`,
        ),
        line(
          `The Terror tiers reopen at tier 1. The hero’s best tier stays the class’s record (<a href="@wiki/terror/">Terror tiers</a>).`,
          `공포 영역 단계는 1단계부터 다시 열립니다. 최고 단계는 직업의 기록으로 남습니다(<a href="@wiki/terror/">공포 영역 단계</a>).`,
        ),
        line(
          `${siege.en} and ${craft.en} close with the Terror tiers and open again with them. ${infernal.en}, once open, stays open for the class.`,
          `${siege.ko}과 ${craft.ko}도 공포 영역 단계와 함께 닫히고, 함께 다시 열립니다. 한 번 열린 ${infernal.ko}은 그 직업에 계속 열려 있습니다.`,
        ),
        line(`The old hero is retired, never deleted: Akara keeps that hero under Earlier heroes.`, `이전 영웅은 은퇴할 뿐 지워지지 않습니다. ${akara}가 이전 영웅 목록에 보관합니다.`),
        line(
          `Started over from level <b>${MAX_LEVEL}</b>, the hero wears the golden glow of a full set for good, through every later start over too. It gives no power. Round the bonfire that hero wears it too while another hero is played, and its hover says “${RESTARTED_AT_99}” in gold.`,
          `레벨 <b>${MAX_LEVEL}</b>에서 다시 시작한 영웅은 세트 아이템을 모두 갖춘 것 같은 황금빛을 영원히 두르며, 이후에 다시 시작해도 사라지지 않습니다. 능력은 주지 않습니다. 다른 영웅을 플레이하는 동안 모닥불 주위에 선 그 영웅도 황금빛을 두르며, 포인터를 올리면 금색으로 “${ko(RESTARTED_AT_99)}”이라고 나옵니다.`,
        ),
      ],
    },
    {
      id: 'earlier-heroes',
      title: line('Earlier heroes', '이전 영웅'),
      rules: [
        line(
          `While your class has retired heroes, Earlier heroes lists them, the furthest along first, up to <b>${AKARA_LIST}</b>: each with the level and where that hero stood.`,
          `직업에 은퇴한 영웅이 있으면 이전 영웅 목록에 가장 앞선 영웅부터 최대 <b>${AKARA_LIST}</b>명까지, 레벨과 도달했던 곳이 표시됩니다.`,
        ),
        line(
          `A swap brings one back as the class’s hero, with what that hero had reached: the difficulties open, Baal slain and Terror tiers. The hero replaced retires in turn.`,
          `교체하면 그 영웅이 도달했던 곳(열린 난이도, 처치한 바알, 공포 영역 단계)과 함께 직업의 영웅으로 돌아옵니다. 그 자리에 있던 영웅은 은퇴합니다.`,
        ),
        line(`The class’s best Terror tier stays its highest.`, `직업의 공포 영역 최고 단계는 가장 높은 기록이 남습니다.`),
        line(
          `Past <b>${MAX_RETIRED}</b> retired heroes in a class, the lowest is kept aside in this browser, never deleted (<a href="@wiki/saves/#one-hero">Saves</a>).`,
          `한 직업의 은퇴한 영웅이 <b>${MAX_RETIRED}</b>명을 넘으면 가장 낮은 영웅은 이 브라우저에 따로 보관되며, 지워지지 않습니다(<a href="@wiki/saves/#one-hero">저장</a>).`,
        ),
        line(
          `With a run of your hero’s saved, a start over or a swap ends it first, as a new start at the waypoint does: the line says “${endsSaved}”. A Terror tier run banks your hero as it stands first, so your hero retires at that level; a Normal, Nightmare or Hell run’s levels go, so your hero retires at the bank’s.`,
          `영웅의 판이 저장되어 있으면, 처음부터 다시 시작이나 교체는 웨이포인트의 새 시작처럼 그 판을 먼저 끝냅니다. 줄에 “${ko(endsSaved)}”처럼 표시됩니다. 공포 영역 단계 판은 영웅을 판의 상태 그대로 먼저 보관하므로 그 레벨로 은퇴합니다. 보통·악몽·지옥 판에서 얻은 레벨은 사라지므로 보관된 영웅의 레벨로 은퇴합니다.`,
        ),
        line(
          `In Hardcore, Akara has no Earlier heroes and no swap. The hero she starts over rests for good, and a new one starts at level 1.`,
          `하드코어에서는 이전 영웅과 교체가 없습니다. 처음부터 다시 시작한 영웅은 영원히 쉬고, 새 영웅이 레벨 1부터 시작합니다.`,
        ),
      ],
    },
    {
      id: 'charsi',
      title: line('Charsi', charsi),
      rules: [
        line(
          `Her menu has Trade, which opens her window, and Forge, which opens her anvil with a button for each service: Temper, Undo, Clean, Hellforge and Upgrade (<a href="@wiki/charsis-forge/">Charsi’s Forge</a>).`,
          `${charsi}의 메뉴에는 창을 여는 ${ko('Trade')}와, 모루를 여는 대장간이 있습니다. 모루 아래에는 서비스마다 버튼이 있습니다: 강화, 되돌리기, 초기화, 지옥 대장간, 업그레이드(<a href="@wiki/charsis-forge/">찰시의 대장간</a>).`,
        ),
        line(
          `Once your hero has cleared Terror <b>${CRAFT_UNLOCK}</b>, her menu also has ${craft.en}, her run to craft one item; before, once your hero has Terror tiers, the line is greyed with “${CRAFT_OPENS_LINE}”. While a crafted item waits for you, Collect your crafted item takes its place (<a href="@wiki/tools-of-the-trade/">${craft.en}</a>). Starting it ends a saved run, as a new start at the waypoint does.`,
          `영웅이 공포 영역 <b>${CRAFT_UNLOCK}</b>단계를 클리어하면 메뉴에 아이템 하나를 제작하는 ${charsi}의 판인 ${craft.ko}도 생깁니다. 그 전에는 공포 영역 단계가 열린 영웅에게 “${ko(CRAFT_OPENS_LINE)}”와 함께 회색으로 나옵니다. 받을 아이템이 있으면 그 자리에 “${ko('Collect your crafted item')}”가 나옵니다(<a href="@wiki/tools-of-the-trade/">${craft.ko}</a>). 시작하면 웨이포인트의 새 시작처럼 저장된 진행이 끝납니다.`,
        ),
        line(
          `Charsi’s window has a tab for each of her pages: Ranks, Buy and Buy Back. It opens on Ranks, or on Buy while you carry a Horadric Malus.`,
          `${charsi}의 창에는 단계, ${ko('Buy')}, ${ko('Buy Back')} 페이지가 탭으로 있습니다. ${ko('Horadric Malus')}를 지니고 있으면 구매 탭에서, 아니면 단계 탭에서 열립니다.`,
        ),
        line(`Put an item down on her panel, or Shift-click it, to sell it to her.`, `아이템을 ${charsi}의 창에 내려놓거나 Shift+클릭하면 ${charsi}에게 팝니다.`),
        line(
          `An item taken off your hero or your mercenary asks first: the first Sell, or the first put-down on her panel, asks “Sell Shako?”, with the item’s name, and a second click or tap sells it. From the inventory or the stash it sells at once.`,
          `영웅이나 용병이 착용하던 아이템은 먼저 확인합니다. 처음 판매를 누르거나 창에 내려놓으면 “${ko('Sell *?').replace('{0}', ko('Shako'))}”처럼 아이템 이름과 함께 묻고, 한 번 더 클릭하거나 탭하면 팝니다. 인벤토리나 보관함의 아이템은 바로 팔립니다.`,
        ),
        line(
          `She pays an item’s price, <b>+${CHARSI_SELL}%</b> for each Sell Price rank. She never pays more for an item you bought from a vendor (gambled, imbued, bought or bought back) than you paid for it.`,
          `아이템 가격에 ${ko('Sell Price')} 단계마다 <b>+${CHARSI_SELL}%</b>를 더해 지불합니다. 상인에게서 얻은 아이템(도박, 마법 부여, 구매, 되사기)은 산 값보다 더 쳐 주지 않습니다.`,
        ),
        line(
          `A Stone of Jordan sold to her or Gheed while your hero has the Terror tiers open calls the Diablo Clone into that hero’s next tier (<a href="@wiki/ubers/#diablo-clone">The ubers</a>).`,
          `영웅의 공포 영역 단계가 열린 상태에서 ${ko('The Stone of Jordan')}를 ${charsi}나 ${ko('Gheed')}에게 팔면 그 영웅의 다음 단계에 디아블로 클론이 나옵니다(<a href="@wiki/ubers/#diablo-clone">우버 보스</a>).`,
        ),
        line(
          `After a run, at Baal’s wares and after a Terror tier, her whole window also has the gamble and the stash (<a href="@wiki/a-run/">A run</a>).`,
          `판이 끝난 뒤, 바알 처치 후 상점, 공포 영역 단계 클리어 후에는 ${charsi}의 창에 도박과 보관함도 있습니다(<a href="@wiki/a-run/">판</a>).`,
        ),
      ],
    },
    {
      id: 'ranks',
      title: line('Charsi’s ranks', `${charsi}의 단계`),
      tables: [charsiRanks()],
      rules: [
        line(
          `Charsi’s ranks are upgrades for good, bought with gold between runs. They serve every hero of the save.`,
          `${charsi}의 단계는 판과 판 사이에 골드로 사는 영구 강화입니다. 저장 데이터의 모든 영웅에게 적용됩니다.`,
        ),
        line(`Each rank costs more than the one before.`, `단계마다 앞 단계보다 비쌉니다.`),
        line(
          `A rank works from your next run. Bought in the camp, it shows at once on the camp’s character screen.`,
          `단계는 다음 판부터 적용됩니다. 야영지에서 사면 야영지의 캐릭터 화면에 바로 반영됩니다.`,
        ),
        line(`Ranks bought at Baal’s wares count for the run you continue past him.`, `바알 처치 후 상점에서 산 단계는 바알 이후로 이어 가는 판에도 적용됩니다.`),
        line(`The acts’ smiths in a run sell no ranks.`, `판 도중 막의 대장장이는 단계를 팔지 않습니다.`),
        line(`Gheed’s Fortune takes nothing off a rank’s price.`, `${ko("Gheed's Fortune")}은 단계 가격을 깎지 않습니다.`),
        line(
          `In Hardcore she doesn’t sell Resurrect: its row says “${NOT_IN_HARDCORE}”, and ranks of it you hold give nothing there.`,
          `하드코어에서는 ${ko('Resurrect')}을 팔지 않습니다. 그 줄에 “${ko(NOT_IN_HARDCORE)}”라고 나오며, 가지고 있는 단계도 효과가 없습니다.`,
        ),
      ],
    },
    {
      id: 'past-the-maximum',
      title: line('Ranks past the maximum', '최대를 넘는 단계'),
      tables: [extraRanksTable(strength)],
      rules: [
        line(
          `Once a rank is at its maximum, Charsi sells further ranks of it without end, shown as “10 + 7”. Every rank has them but ${notEndless.slice(0, -1).join(', ')} and ${notEndless.at(-1)}.`,
          `단계가 최대가 되면 ${charsi}가 그 단계를 끝없이 더 팔며, “10 + 7”처럼 표시됩니다. ${notEndless.map((x) => ko(x)).join(', ')}을 뺀 모든 단계에 있습니다.`,
        ),
        line(
          `Each is worth less than the one before: the first past the maximum is worth <b>${pct(extraRankWorth(1))}</b> of a rank, and the kth that share divided by the square root of k.`,
          `하나하나가 앞의 것보다 가치가 낮습니다. 최대를 넘은 첫 단계는 단계 하나의 <b>${pct(extraRankWorth(1))}</b>이며, k번째는 그 비율을 k의 제곱근으로 나눈 만큼입니다.`,
        ),
        line(
          `A hundred of them are worth <b>${Number(extraWorth(100).toFixed(1))}</b> ranks together.`,
          `100개를 모두 합해도 단계 <b>${Number(extraWorth(100).toFixed(1))}</b>개만큼입니다.`,
        ),
        line(
          `Each costs more than the one before, starting from the last rank’s price. The table gives ${POWER_UPS[strength].name}’s.`,
          `하나하나가 앞의 것보다 비싸며, 마지막 단계의 가격에서 시작합니다. 표는 ${ko(POWER_UPS[strength].name)}의 가격입니다.`,
        ),
        line(`You can buy at most <b>${n(MAX_EXTRA_RANKS)}</b> past the maximum.`, `최대를 넘어 최대 <b>${n(MAX_EXTRA_RANKS)}</b>개까지 살 수 있습니다.`),
        line(
          `Her box for such a rank gives the whole bonus first, the maximum’s ranks and those past it together, then what those past it add, then what the next one adds.`,
          `그런 단계의 정보 창에는 먼저 최대 단계와 초과 단계를 합한 전체 보너스가, 그다음 초과 단계가 더하는 만큼이, 마지막으로 다음 단계가 더할 만큼이 나옵니다.`,
        ),
      ],
    },
    {
      id: 'charsi-gear',
      title: line('Charsi’s gear and Buy Back', `${charsi}의 장비와 되사기`),
      rules: [
        line(
          `Buy has <b>${stockSize()}</b> magic and rare items for your class, at least <b>${STOCK_RARES}</b> of them rare. She never sells a unique or a runeword: they only drop.`,
          `구매 페이지에는 직업을 위한 마법 및 희귀 아이템 <b>${stockSize()}</b>개가 있으며, 그중 <b>${STOCK_RARES}</b>개 이상은 희귀입니다. 고유 아이템과 룬어는 팔지 않으며, 떨어져야만 얻습니다.`,
        ),
        line(
          `Each is rolled on the best base of its kind that the item level reaches, at the item level drops have that far into a run.`,
          `각 아이템은 판의 그 시점에 떨어지는 아이템 레벨에서, 그 레벨이 닿는 종류별 최상급 기본 아이템으로 만들어집니다.`,
        ),
        line(
          `Her first stock for a class is rolled on its hardest difficulty open, as far into a run as the save’s longest run there.`,
          `직업의 첫 상품은 직업이 연 가장 어려운 난이도에서, 저장 데이터의 그 난이도 최장 판만큼 진행한 시점으로 만들어집니다.`,
        ),
        line(
          `After each run of the class she rolls it again on that run’s difficulty, at least as far along as that run got.`,
          `직업의 판이 끝날 때마다 그 판의 난이도에서, 적어도 그 판이 진행한 만큼으로 새로 만들어집니다.`,
        ),
        line(`She asks <b>${markup}</b> times what she pays for the same item.`, `같은 아이템을 살 때 지불하는 값의 <b>${markup}</b>배를 받습니다.`),
        line(
          `Buy Back lists what your heroes sold, the newest first, at her own price. Another hero’s item says whose it was.`,
          `${ko('Buy Back')}에는 영웅들이 판 아이템이 최신순으로 ${charsi}의 가격에 나옵니다. 다른 영웅의 아이템에는 누구의 것이었는지 표시됩니다.`,
        ),
        line(
          `An item stays there until the next run of the hero who sold it, as Diablo II keeps what you sell until you leave the game. She keeps as many as her page holds, the oldest going first.`,
          `디아블로 II가 게임을 나갈 때까지 판 아이템을 남겨 두듯, 판 영웅의 다음 판이 시작될 때까지 남습니다. 페이지에 들어가는 만큼만 남고, 오래된 것부터 사라집니다.`,
        ),
        line(`Bought back, it lands in the inventory of the hero you play.`, `되사면 플레이 중인 영웅의 인벤토리로 들어옵니다.`),
      ],
    },
    {
      id: 'imbue',
      title: line('Imbue and the Horadric Malus', `마법 부여와 ${ko('Horadric Malus')}`),
      rules: [
        line(
          `Charsi shows a white base of your class’s kinds, never a ring or an amulet. Imbue makes it one of that base’s uniques at your gamble level, into your inventory (a rare, if no unique of that base is in reach yet).`,
          `${charsi}는 직업에 맞는 종류의 흰색 기본 아이템을 보여 줍니다. 반지나 목걸이는 아닙니다. 마법 부여는 그것을 도박 레벨에서 그 기본 아이템의 고유 아이템으로 만들어 인벤토리에 넣습니다(그 기본 아이템의 고유 아이템이 아직 닿지 않으면 희귀 아이템).`,
        ),
        line(
          `Unlike Diablo II, where Charsi imbues once as her quest’s reward, you can buy it again and again.`,
          `${charsi}가 퀘스트 보상으로 한 번만 마법을 부여하는 디아블로 II와 달리, 몇 번이든 살 수 있습니다.`,
        ),
        line(
          `She shows another base after each Imbue, and a new one after each run of the class. It needs room in your inventory.`,
          `마법 부여를 할 때마다 다른 기본 아이템을 보여 주며, 직업의 판이 끝나면 새로 바꿉니다. 인벤토리에 공간이 있어야 합니다.`,
        ),
        line(
          `Your first Imbue costs <b>${n(imbueGambles(1))}</b> gambles on its base. Each after costs more: the second <b>${imbueTimes(2)}</b> times the first, the fifth <b>${imbueTimes(5)}</b> times, the tenth <b>${imbueTimes(10)}</b> times. The count is the save’s, every hero’s together.`,
          `첫 마법 부여는 그 기본 아이템 도박 <b>${n(imbueGambles(1))}</b>번 값입니다. 그 뒤로는 점점 비싸져서 두 번째는 첫 번째의 <b>${imbueTimes(2)}</b>배, 다섯 번째는 <b>${imbueTimes(5)}</b>배, 열 번째는 <b>${imbueTimes(10)}</b>배입니다. 횟수는 저장 데이터 전체의 영웅을 합해 셉니다.`,
        ),
        line(
          `Only Charsi imbues: in a run, by Act I’s portal too, never another act’s smith.`,
          `마법 부여는 ${charsi}만 합니다. 판 도중에는 1막 차원문 옆에서도 하지만, 다른 막의 대장장이는 하지 않습니다.`,
        ),
        line(
          `A Horadric Malus carried in your inventory pays for one Imbue in place of the gold. She takes it, and the price doesn’t rise for it. One in your stash doesn’t count.`,
          `인벤토리에 지닌 ${ko('Horadric Malus')}는 골드 대신 마법 부여 1회 값을 치릅니다. ${charsi}가 망치를 가져가며, 그 때문에 가격이 오르지는 않습니다. 보관함에 둔 망치는 쓰이지 않습니다.`,
        ),
        line(
          `While you carry one, Charsi wears the “!”, and her store says “The Malus pays for an Imbue” in gold.`,
          `망치를 지니고 있는 동안 ${charsi} 머리 위에 “!”가 뜨고, 상점에 금색으로 “${ko('The Malus pays for an Imbue')}”라고 나옵니다.`,
        ),
      ],
    },
    {
      id: 'gambling',
      title: line('Gheed and gambling', `${gheed}와 도박`),
      tables: [
        {
          head: [line('A gamble comes out', '도박 결과'), line('Chance', '확률')],
          rows: [
            [line('Unique', '고유'), `1 in ${oneIn(GAMBLE_UNIQUE)}`],
            [line('Set', '세트'), `1 in ${oneIn(GAMBLE_SET)}`],
            [line('Rare', '희귀'), `1 in ${oneIn(GAMBLE_RARE)}`],
            [line('Magic', '마법'), line('The rest', '나머지')],
          ],
        },
        gamblePrices(),
      ],
      rules: [
        line(
          `Gheed’s window is the gamble alone, in his name and voice. Charsi’s whole window and the acts’ smiths in a run have the same gamble as a tab.`,
          `${gheed}의 창은 도박만 있으며, 그의 이름과 목소리로 나옵니다. ${charsi}의 전체 창과 판 도중 막의 대장장이에게도 같은 도박이 탭으로 있습니다.`,
        ),
        line(
          `The gamble lays out <b>${GAMBLE_SIZE}</b> unidentified bases for your class. A ring and an amulet are always among them.`,
          `도박에는 직업을 위한 미확인 기본 아이템 <b>${GAMBLE_SIZE}</b>개가 놓입니다. 반지와 목걸이는 항상 있습니다.`,
        ),
        line(
          `The bases are Diablo II’s gamble list (normal weapons and armour, circlets and the Assassin’s claws), plus this game’s own: orbs, staves, wands and scepters, Arrows and Bolts, and the Barbarian’s helms and the Druid’s pelts. Each class sees only the weapons it wields: orbs for the Sorceress alone, wands for the Necromancer, scepters for the Paladin, Arrows and Bolts for the Amazon. Barbarian helms go to the Barbarian alone, and Druid pelts to the Druid. Other classes’ items are never gambled. Arrows and Bolts never become exceptional or elite.`,
          `기본 아이템은 디아블로 II의 도박 목록(노멀 무기와 방어구, 써클릿, 암살자의 클러)에 이 게임만의 보주, 지팡이, 마법봉, 홀, 화살과 볼트, 그리고 야만용사 투구와 드루이드 모피를 더한 것입니다. 직업마다 자신이 쓰는 무기만 나옵니다. 보주는 원소술사에게만, 마법봉은 강령술사에게, 홀은 성기사에게, 화살과 볼트는 아마존에게 나옵니다. 야만용사 투구는 야만용사에게만, 드루이드 모피는 드루이드에게만 나옵니다. 다른 직업 전용 아이템은 도박할 수 없습니다. 화살과 볼트는 익셉셔널이나 엘리트가 되지 않습니다.`,
        ),
        line(
          `Each one is picked alike from the bases a gamble’s item level reaches, so low and high bases come up at every level.`,
          `각 기본 아이템은 도박의 아이템 레벨이 닿는 기본 아이템 가운데 고르게 뽑히므로, 어느 레벨에서든 낮은 기본 아이템과 높은 기본 아이템이 모두 나옵니다.`,
        ),
        line(
          `As the offer is laid out, each base may become exceptional: <b>${GAMBLE_UBER / 100}%</b> for each level its item level is past the exceptional base’s level, plus <b>0.01%</b>. If not, elite at <b>${GAMBLE_ULTRA / 100}%</b> a level past the elite base’s, plus <b>0.01%</b>. Below a base’s level it has no chance.`,
          `도박 목록이 놓일 때 각 기본 아이템은 익셉셔널이 될 수 있습니다. 확률은 아이템 레벨이 익셉셔널 기본 아이템의 레벨을 넘은 레벨마다 <b>${GAMBLE_UBER / 100}%</b>에 <b>0.01%</b>를 더한 값입니다. 아니면 엘리트 기본 아이템의 레벨을 넘은 레벨마다 <b>${GAMBLE_ULTRA / 100}%</b>에 <b>0.01%</b>를 더한 확률로 엘리트가 됩니다. 그 레벨보다 낮으면 확률이 없습니다.`,
        ),
        line(
          `The window shows each base as it is, as in Diablo II: the base you see is the base you get, and its price is that base’s.`,
          `디아블로 II처럼 창에는 기본 아이템이 실제 그대로 보입니다. 보이는 기본 아이템이 그대로 나오고, 가격도 그 기본 아이템의 가격입니다.`,
        ),
        line(
          `Buy one and it lands in your inventory. Another of the same normal base takes its place, and may become exceptional or elite again, so a ring can be gambled again and again.`,
          `하나를 사면 인벤토리로 들어오고, 같은 노멀 기본 아이템이 그 자리를 채우며 다시 익셉셔널이나 엘리트가 될 수 있으므로 반지는 몇 번이든 도박할 수 있습니다.`,
        ),
        line(
          `Shift-click or Ctrl-click a base (hold it on a touch screen) to gamble it again and again, until the next one wouldn’t fit in your inventory or your gold runs out. Each gamble is rolled on its own, as one click’s is.`,
          `기본 아이템을 Shift+클릭이나 Ctrl+클릭하면(터치 화면에서는 길게 누르면) 다음 것이 인벤토리에 들어가지 않거나 골드가 떨어질 때까지 계속 도박합니다. 도박마다 한 번 클릭할 때처럼 따로 굴립니다.`,
        ),
        line(
          `Reroll lays out other bases: “${REROLL_LINE}”. It never changes a base’s price or a gamble’s odds.`,
          `${ko('Reroll')}은 다른 기본 아이템을 놓습니다. “${ko(REROLL_LINE)}”. 기본 아이템의 가격과 도박의 확률은 바뀌지 않습니다.`,
        ),
        line(`The offer is also new after each run of the class.`, `직업의 판이 끝날 때마다 도박 목록도 새로 바뀝니다.`),
        line(
          `A unique is one of the uniques, on the base it came out as, that the item level reaches; with none, it comes out rare. A set item is one of that base’s set items that the item level reaches; with none, it comes out magic.`,
          `고유 아이템은 나온 기본 아이템의 고유 아이템 가운데 아이템 레벨이 닿는 것이며, 없으면 희귀로 나옵니다. 세트 아이템도 아이템 레벨이 닿는 그 기본 아이템의 세트 아이템이며, 없으면 마법으로 나옵니다.`,
        ),
        line(
          `Magic Find doesn’t change a gamble’s odds (<a href="@wiki/items/#magic-find">Items</a>).`,
          `마법 발견은 도박 확률을 바꾸지 않습니다(<a href="@wiki/items/#magic-find">아이템</a>).`,
        ),
        line(
          `Your gamble level is the item level drops have as far into a run as the save’s longest run on each difficulty your class has open, or your class’s best Terror tier’s monster level, whichever is highest, up to <b>${MAX_ITEM_LEVEL}</b>.`,
          `도박 레벨은 직업이 연 난이도마다 저장 데이터의 최장 판만큼 진행한 시점의 드롭 아이템 레벨, 또는 직업의 공포 영역 최고 단계의 괴물 레벨 가운데 가장 높은 값이며, 최대 <b>${MAX_ITEM_LEVEL}</b>입니다.`,
        ),
        line(
          `Longer runs only raise it. A start over that closes Nightmare and Hell lowers it, until your class opens them again, unless its best Terror tier holds it up.`,
          `더 긴 판은 도박 레벨을 올리기만 합니다. 처음부터 다시 시작해 악몽과 지옥이 닫히면 다시 열 때까지 내려가며, 공포 영역 최고 단계가 받쳐 주면 내려가지 않습니다.`,
        ),
        line(
          `A gambled item’s item level is your gamble level, from <b>${GAMBLE_BELOW}</b> below it to <b>${GAMBLE_ABOVE}</b> above, never under <b>${GAMBLE_MIN_ILVL}</b>.`,
          `도박으로 얻은 아이템의 아이템 레벨은 도박 레벨보다 <b>${GAMBLE_BELOW}</b> 낮은 값부터 <b>${GAMBLE_ABOVE}</b> 높은 값 사이이며, <b>${GAMBLE_MIN_ILVL}</b> 아래로는 내려가지 않습니다.`,
        ),
        line(
          `The price is the base’s cost, raised with your gamble level. The table gives the ring’s and the amulet’s.`,
          `가격은 기본 아이템의 값이며, 도박 레벨에 따라 오릅니다. 표는 반지와 목걸이의 가격입니다.`,
        ),
        line(
          `Reduces all Vendor Prices, on the gear you wear or a Gheed’s Fortune in your Charms window, takes its share off a gamble, Charsi’s gear, her Imbue, Buy Back and Akara’s weapons. Your mercenary’s gives nothing. Not off Charsi’s ranks or Akara’s potions, and never off what Charsi pays you.`,
          `착용한 장비나 부적 창에 둔 ${ko("Gheed's Fortune")}의 상점 물품 가격 하락은 그만큼 도박, ${charsi}의 장비, 마법 부여, 되사기, ${akara}의 무기 가격을 깎습니다. 용병의 장비는 깎지 않습니다. ${charsi}의 단계와 ${akara}의 물약은 깎지 않으며, ${charsi}가 지불하는 값도 바꾸지 않습니다.`,
        ),
      ],
    },
    {
      id: 'cain',
      title: line('Deckard Cain', cain),
      intro: line(`His quests are on the <a href="@wiki/quests/">Quests</a> page.`, `케인의 퀘스트는 <a href="@wiki/quests/">퀘스트</a> 문서에 있습니다.`),
      tables: [cainRewards()],
      rules: [
        line(
          `Deckard Cain stands in the camp, east of the bonfire, once the Search for Cain has freed him, for every hero from then on.`,
          `케인을 찾아서로 구출한 뒤부터는 모든 영웅의 야영지에 ${cain}이 모닥불 동쪽에 서 있습니다.`,
        ),
        line(
          `Talk to him and he hands over every reward he holds for you that fits your inventory, each in its own place. Then he opens the Quest Log, on the tab of what he handed over.`,
          `말을 걸면 맡고 있던 보상 가운데 인벤토리에 들어가는 것을 모두 각자의 자리에 건넵니다. 그다음 건넨 보상의 탭으로 퀘스트 기록을 엽니다.`,
        ),
        line(
          `A reward that doesn’t fit waits with him, and your hero says “I can't carry anymore.”`,
          `들어가지 않는 보상은 케인이 계속 맡아 두며, 영웅이 “${ko("I can't carry anymore.")}”라고 말합니다.`,
        ),
        line(
          `His rewards are quest items bound to the hero who earned them (<a href="@wiki/items/#quest-items">Items</a>). A gift is your class’s once used.`,
          `케인의 보상은 얻은 영웅에게 귀속되는 퀘스트 아이템입니다(<a href="@wiki/items/#quest-items">아이템</a>). 사용한 선물은 직업의 것이 됩니다.`,
        ),
        line(
          `Right-click a Tome or a Book on the character screen, in a run or the camp, then pick the attribute’s “+” or click the tree’s tab twice.`,
          `캐릭터 화면에서 판이나 야영지에 있을 때 고서나 책을 오른쪽 클릭한 뒤, 능력치의 “+”를 고르거나 트리 탭을 두 번 클릭합니다.`,
        ),
        line(
          `Akara’s re-draft and a Token of Absolution send the Tomes and Books you read back to him, to hand over and read again.`,
          `${akara}의 다시 뽑기와 ${ko('Token of Absolution')}는 읽은 고서와 책을 케인에게 돌려보내며, 케인이 다시 건네면 다시 읽습니다.`,
        ),
        line(`Akara’s ring for the Search for Cain is ordinary gear, and she gives it, not Cain.`, `케인을 찾아서의 반지는 평범한 장비이며, 케인이 아니라 ${akara}가 줍니다.`),
      ],
    },
    {
      id: 'stash',
      title: line('The stash chest', '보관함 상자'),
      rules: [
        line(
          `The stash chest opens the stash beside your inventory: your hero’s personal tab, the shared tabs and the Uniques tab (<a href="@wiki/items/#stash">Items</a>).`,
          `보관함 상자를 열면 인벤토리 옆에 보관함이 열립니다. 영웅의 개인 탭, 공유 탭, 고유 아이템 탭이 있습니다(<a href="@wiki/items/#stash">아이템</a>).`,
        ),
        line(`The chest’s stash has no tabs to a store or the gamble.`, `보관함 상자에는 상점이나 도박 탭이 없습니다.`),
      ],
    },
    {
      id: 'waypoint',
      title: line('The waypoint', ko('Waypoint')),
      rules: [
        line(
          `Click the waypoint, or press a gamepad’s interact button, and you walk up and open it. Walking over it opens it only at its very middle, so crossing the camp doesn’t.`,
          `웨이포인트를 클릭하거나 게임패드의 상호작용 버튼을 누르면 걸어가서 엽니다. 위를 걸어 지나갈 때는 정중앙에서만 열리므로, 야영지를 가로질러도 열리지 않습니다.`,
        ),
        line(
          `Its panel is Diablo II’s, an act a tab. Each row is a start, under the act it starts in. A tab with nothing to start is dark.`,
          `웨이포인트 창은 디아블로 II의 것으로, 막마다 탭이 있습니다. 줄마다 시작할 수 있는 것이 그 막 아래에 있습니다. 시작할 것이 없는 탭은 어둡습니다.`,
        ),
        line(
          `Act I has a row for each of Normal, Nightmare and Hell. Each takes your class’s one hero and says so under it: “${yourHero}”, or “A new hero at level 1” (Normal’s says nothing for a new hero) (<a href="@wiki/saves/#one-hero">Saves</a>).`,
          `1막에는 보통, 악몽, 지옥마다 줄이 있습니다. 모두 직업의 영웅 하나를 데려가며, 아래에 “${ko(yourHero)}” 또는 “${ko('A new hero at level 1')}”처럼 표시됩니다. 새 영웅이면 보통 줄에는 아무것도 없습니다(<a href="@wiki/saves/#one-hero">저장</a>).`,
        ),
        line(
          `A difficulty your class hasn’t opened is greyed and crossed out, with what opens it: “${OPENS.nightmare}”, “${OPENS.hell}”.`,
          `직업이 열지 않은 난이도는 회색에 줄이 그어져 있고, 여는 방법이 표시됩니다. “${ko(OPENS.nightmare)}”, “${ko(OPENS.hell)}”.`,
        ),
        line(
          `A saved run’s Continue is under the act it was saved in, with its difficulty, tier or ${siege.en} and level in gold. The panel opens on that act.`,
          `저장된 진행의 ${ko('Continue')}은 저장된 막 아래에 있으며, 난이도나 단계 또는 ${siege.ko}, 레벨이 금색으로 표시됩니다. 창은 그 막에서 열립니다.`,
        ),
        line(
          `With no saved run and the Terror tiers open, the panel opens on the first act with a tier.`,
          `저장된 진행이 없고 공포 영역이 열려 있으면, 창은 단계가 있는 첫 막에서 열립니다.`,
        ),
        line(
          `A retired hero’s saved run that plays out once is a second Continue: “${otherHero}”.`,
          `한 번만 이어 할 수 있는 은퇴한 영웅의 저장된 진행은 두 번째 ${ko('Continue')}으로 나옵니다. “${ko(otherHero)}”.`,
        ),
        line(
          `Each Terror tier offer is under its act, its affixes in blue under it. An offer of ${FARM_NAME.replace(/^The /, 'the ')} an older save still holds is under Act I: the offers no longer roll it (<a href="@wiki/terror/">Terror tiers</a>).`,
          `공포 영역 단계 제안은 각자의 막 아래에 있으며, 속성이 그 아래 파란색으로 표시됩니다. 이전 저장 데이터에 남아 있는 ${ko(FARM_NAME)} 제안은 1막 아래에 있습니다. 이제 제안으로는 나오지 않습니다(<a href="@wiki/terror/">공포 영역 단계</a>).`,
        ),
        line(
          `On Acts I, II and V, a Terror tier offer’s hover box names who may drop that act’s key: “${KEY_HOLDERS['the-countess'].may}” on Act I.`,
          `1막, 2막, 5막에서는 공포 영역 단계 제안의 설명 상자에 그 막의 열쇠를 떨어뜨릴 수 있는 괴물이 나옵니다. 1막에서는 “${ko(KEY_HOLDERS['the-countess'].may)}”입니다.`,
        ),
        line(
          `One of each key adds a Pandemonium level beside the three offers, a row of its own under its uber’s act, named for the level, its hover box saying “${UBER_COST}”. Mephisto’s Brain, Diablo’s Horn and Baal’s Eye add ${FINALE_NAME}, under Act I, its box saying “${FINALE_COST}”. The three offers stay acts (<a href="@wiki/ubers/">The ubers</a>).`,
          `열쇠를 하나씩 가지고 있으면 제안 세 개 옆에 판데모니움 지역이 추가되어, 그 우버 보스의 막 아래에 지역 이름으로 따로 나오며, 설명 상자에 “${ko(UBER_COST)}”라고 나옵니다. ${ko("Mephisto's Brain")}, ${ko("Diablo's Horn")}, ${ko("Baal's Eye")}을 가지고 있으면 ${ko(FINALE_NAME)}이 1막 아래에 추가되며, 설명 상자에 “${ko(FINALE_COST)}”라고 나옵니다. 제안 세 개는 그대로 막으로 남습니다(<a href="@wiki/ubers/">우버 보스</a>).`,
        ),
        line(
          `Once your hero has cleared a tier, ${REPLAY_LABEL}, under the offers, opens a second panel: its tabs are the tiers ${REPLAY_GROUP} at a time, its rows the tiers. A click on a tier starts it.`,
          `영웅이 단계를 하나라도 클리어하면 제안 아래의 ${ko(REPLAY_LABEL)}가 두 번째 창을 엽니다. 탭은 단계 ${REPLAY_GROUP}개씩, 줄은 각 단계입니다. 단계를 클릭하면 시작합니다.`,
        ),
        line(
          `Past <b>${REPLAY_GROUP * REPLAY_TABS}</b> tiers, the arrows at its foot page through the tabs ${REPLAY_TABS} at a time. The tier you last replayed is lit, and the panel opens on its tab.`,
          `<b>${REPLAY_GROUP * REPLAY_TABS}</b>단계를 넘으면 아래쪽 화살표로 탭을 ${REPLAY_TABS}개씩 넘깁니다. 마지막으로 다시 한 단계가 밝게 표시되며, 창은 그 탭에서 열립니다.`,
        ),
        line(
          `Act V’s tab has ${siege.en}’s row, and ${infernal.en}’s under it (<a href="@wiki/the-siege/">${siege.en}</a>). ${siege.en}’s says your class’s best run in gold, “Best: Terror 87 · 52:10”, or before one “${siegeLine}”. ${infernal.en}’s is greyed with “${INFERNAL_ROW_OPENS}” until then. Before the Terror tiers open, both are greyed with “${SIEGE_OPENS}”.`,
          `5막 탭에 ${siege.ko} 줄이 있고, 그 아래에 ${infernal.ko} 줄이 있습니다(<a href="@wiki/the-siege/">${siege.ko}</a>). ${siege.ko} 줄에는 직업의 최고 기록이 금색으로 “최고 기록: 공포 영역 87 · 52:10”처럼, 기록이 없으면 “${ko(siegeLine)}”처럼 나옵니다. ${infernal.ko} 줄은 그때까지 “${ko(INFERNAL_ROW_OPENS)}”와 함께 회색입니다. 공포 영역 단계가 열리기 전에는 둘 다 “${ko(SIEGE_OPENS)}”와 함께 회색입니다.`,
        ),
        line(
          `With a run saved, every row but Continue and the ${TRAINING_LABEL} ends it, so it asks for a second click and says what in red: “${endsRunLine({ tier: true })}” for a saved Terror tier run, “${endsRunLine({ tier: true, spent: 'organs' })}” or “${endsRunLine({ tier: true, spent: 'keys' })}” for a saved Uber Tristram or Pandemonium run, whose organs or keys go with it, “${endsRunLine({ backTo: 66 })}” for a Normal, Nightmare or Hell run above your hero’s bank (level 1 before your hero’s first Baal), else “${ENDS_SAVED_RUN}”.`,
          `저장된 진행이 있으면 ${ko('Continue')}와 ${ko(TRAINING_LABEL)}을 뺀 모든 줄이 그 진행을 끝내므로, 두 번째 클릭을 요구하며 빨간색으로 알려 줍니다. 저장된 공포 영역 단계 진행은 “${ko(endsRunLine({ tier: true }))}”, 저장된 우버 트리스트럼이나 판데모니움 진행은 그 장기나 열쇠도 함께 사라지므로 “${ko(endsRunLine({ tier: true, spent: 'organs' }))}” 또는 “${ko(endsRunLine({ tier: true, spent: 'keys' }))}”, 보관된 영웅보다 앞선 보통·악몽·지옥 진행은 “${ko(endsRunLine({ backTo: 66 }))}”(첫 바알 처치 전에는 레벨 1), 그 밖에는 “${ko(ENDS_SAVED_RUN)}”입니다.`,
        ),
        line(
          `The end of a Terror tier run or a run of ${siege.en} keeps your hero’s level and build: a new start banks your hero as the run stands first. A Normal, Nightmare or Hell run’s levels go with it, as a death there takes them: your hero goes back to the bank.`,
          `공포 영역 단계나 ${siege.ko} 진행을 끝내면 영웅의 레벨과 빌드는 그대로입니다. 새로 시작하면 먼저 그 진행의 상태로 영웅을 보관합니다. 보통·악몽·지옥 진행을 끝내면 그 진행에서 얻은 레벨은 사라집니다. 그 난이도에서 죽었을 때처럼 영웅은 보관된 상태로 돌아갑니다.`,
        ),
        line(`Esc or its close button shuts it, leaving you by the waypoint.`, `Esc나 닫기 버튼으로 닫으면 웨이포인트 옆에 남습니다.`),
      ],
    },
    {
      id: 'training',
      title: line(`The ${TRAINING_LABEL}`, ko(TRAINING_LABEL)),
      rules: [
        line(
          `The ${TRAINING_LABEL} is the last row on the waypoint’s Act V tab, there to measure what your build deals. It opens with the Terror tiers; before, it is greyed with “${TRAINING_OPENS}”.`,
          `${ko(TRAINING_LABEL)}은 웨이포인트 5막 탭의 마지막 줄로, 빌드의 피해량을 측정하는 곳입니다. 공포 영역 단계와 함께 열리며, 그 전에는 “${ko(TRAINING_OPENS)}”와 함께 회색으로 표시됩니다(<a href="@wiki/terror/">공포 영역 단계</a>).`,
        ),
        line(
          `Your hero comes as is, and the saved run stays as it was. A hero whose re-draft (Akara’s or a Token of Absolution’s) still has levels to place drafts them first, as before any run. It is the Arreat Summit with <b>${FIRST_COUNT}</b> target dummies of your open Terror tier: its monster level, life, Defense and Hell’s resistances. They never move or attack.`,
          `영웅은 지금 모습 그대로 들어가며, 저장된 진행은 그대로 남습니다. 다시 뽑기(${akara}나 ${ko('Token of Absolution')})로 놓을 레벨이 남은 영웅은 다른 판을 시작할 때처럼 먼저 다시 뽑기를 합니다. 아리앗 정상에 열린 공포 영역 단계의 허수아비 <b>${FIRST_COUNT}</b>마리가 서 있습니다. 그 단계의 몬스터 레벨, 생명력, 방어력과 지옥의 저항을 가지며, 움직이거나 공격하지 않습니다.`,
        ),
        line(
          `A slain dummy leaves its corpse and stands up again <b>${DUMMY_RISE}</b> second later, so what a kill sets off counts. It leaves no experience, gold or items.`,
          `쓰러진 허수아비는 시체를 남기고 <b>${DUMMY_RISE}</b>초 뒤에 다시 일어서므로, 처치로 발동하는 효과도 그대로 셉니다. 경험치, 골드, 아이템은 남기지 않습니다.`,
        ),
        line(
          `Larzuk stands beside you. His menu sets 1, 5, 10, 20 or 50 dummies, or one with an act boss’s rank and Baal’s life, and what they are: the Hell Bovine, immune to nothing, or a kind immune to lightning, cold, fire, poison or physical damage. His Trade opens your stash and gear.`,
          `라주크가 곁에 서 있습니다. 그의 메뉴에서 허수아비를 1, 5, 10, 20, 50마리로, 또는 액트 보스 등급에 바알의 생명력을 가진 1마리로 정하고, 종류를 고릅니다. 아무 면역이 없는 지옥 젖소나 번개, 냉기, 화염, 독, 물리 면역 종류입니다. ${ko('Trade')}는 보관함과 장비를 엽니다.`,
        ),
        line(
          `His menu also sets the dummies’ Terror tier, from 1 to ${TRAINING_TIERS[TRAINING_TIERS.length - 1]}, your open tier first, so they stand as that tier’s monsters. Your own damage and Defense are the same at every tier.`,
          `그의 메뉴에서는 허수아비의 공포 영역 단계도 1부터 ${TRAINING_TIERS[TRAINING_TIERS.length - 1]}까지 정할 수 있으며, 처음에는 열린 단계입니다. 허수아비는 그 단계의 몬스터처럼 섭니다. 영웅의 피해와 방어력은 어느 단계에서나 같습니다.`,
        ),
        line(
          `With “${UNKILLABLE_ON}” on his menu, the dummies can’t be killed. Their life never runs out, so you can read your damage over a fight as long as you like. They leave no corpse.`,
          `“${ko(UNKILLABLE_ON)}”로 하면 허수아비가 죽지 않습니다. 생명력이 바닥나지 않으므로 원하는 만큼 긴 싸움에서 피해량을 읽을 수 있습니다. 시체는 남기지 않습니다.`,
        ),
        line(
          `The damage meter shows in full there: the last seconds’ DPS, “Since reset”, and your top skills. It counts only the life a hit took, every hit whole on unkillable dummies, and starts over with a reset, any change on Larzuk’s menu, or a change of gear.`,
          `그곳에서는 피해 측정이 모두 표시됩니다. 최근 몇 초의 초당 피해, “${ko('Since reset')}”, 가장 많이 입힌 기술들입니다. 공격이 실제로 깎은 생명력만 세며, 죽지 않는 허수아비에게는 모든 공격을 온전히 셉니다. 초기화하거나 라주크의 메뉴에서 무엇이든 바꾸거나 장비를 바꾸면 처음부터 다시 셉니다.`,
        ),
        line(
          `To compare gear, choose “Keep this result” on Larzuk’s menu after a few seconds. The meter starts over; change your gear, and under “Since reset” it shows the kept result and the new one over the same seconds, with the change in percent. Both leave out their first few seconds after the first hit, so a cold start and the old gear’s last missiles don’t tip it. With other dummies, or a kept result of no damage, it says why it can’t compare. Summons or effects that differed are named. Clear it on his menu; leaving drops it.`,
          `장비를 비교하려면 몇 초 싸운 뒤 라주크의 메뉴에서 “${ko('Keep this result')}”을 고르세요. 피해 측정이 처음부터 다시 셉니다. 장비를 바꾸면 “${ko('Since reset')}” 아래에 보관한 결과와 새 결과를 같은 시간 동안 보여 주고, 차이를 백분율로 보여 줍니다. 두 결과 모두 첫 공격 뒤 처음 몇 초는 빼고 세므로, 처음부터 싸운 결과나 이전 장비의 마지막 투사체가 비교를 기울이지 않습니다. 허수아비가 다르거나 보관한 결과의 피해가 없으면 비교할 수 없는 이유를 보여 줍니다. 소환수나 효과가 달랐으면 그것도 알려 줍니다. 그의 메뉴에서 지울 수 있고, 훈련장을 떠나면 사라집니다.`,
        ),
        line(
          `You can’t die there, and nothing there is saved but the gear you change, nor goes on a board. Larzuk’s Back to the camp, or Esc’s SAVE AND EXIT, takes you back to the camp.`,
          `그곳에서는 죽지 않으며, 바꾼 장비 말고는 아무것도 저장되지 않고 순위표에도 오르지 않습니다. 라주크의 ${ko('Back to the camp')}나 Esc의 저장 후 나가기로 야영지에 돌아갑니다.`,
        ),
      ],
    },
    {
      id: 'heroes',
      title: line('The heroes round the bonfire', '모닥불 주위의 영웅들'),
      tables: [titles()],
      rules: [
        line(
          `Every other class’s hero stands round the bonfire in that hero’s own gear, facing the fire, and turns to you as you come near.`,
          `다른 직업의 영웅들이 각자의 장비를 입고 모닥불을 바라보며 서 있고, 가까이 가면 돌아봅니다.`,
        ),
        line(
          `Under the pointer each shows the class’s name, then its Diablo II title once Baal has fallen to that class, and the level: the saved run’s, else the banked hero’s. A new hero shows no level.`,
          `포인터를 올리면 직업 이름, 그 직업이 바알을 처치했다면 디아블로 II 칭호, 그리고 레벨이 나옵니다. 레벨은 저장된 진행의 것, 없으면 보관된 영웅의 것입니다. 새 영웅에게는 레벨이 나오지 않습니다.`,
        ),
        line(`A class earns its title as Baal falls to it on a difficulty, and keeps it.`, `직업은 어느 난이도에서 바알을 처치하면 그 칭호를 얻고, 계속 지닙니다.`),
        line(
          `Click one to play as that hero. The camp fades through black while the art loads, and the hero stays on the spot, the HUD now that hero’s. The hero you played takes that place in the ring.`,
          `영웅을 클릭하면 그 영웅으로 플레이합니다. 그림을 불러오는 동안 화면이 검게 바뀌었다가, 그 영웅이 서 있던 자리에서 HUD와 함께 나타납니다. 플레이하던 영웅은 원 안의 자기 자리로 갑니다.`,
        ),
        line(
          `That is the hero you play from then on: the stash, the inventory, Charsi’s stock and the waypoint’s starts are that hero’s.`,
          `그 뒤로는 그 영웅을 플레이합니다. 보관함, 인벤토리, ${charsi}의 상품, 웨이포인트의 시작이 모두 그 영웅의 것입니다.`,
        ),
        line(`If the art fails to load, the swap is called off with a line saying so.`, `그림을 불러오지 못하면 교체가 취소되고, 그렇다는 줄이 나옵니다.`),
      ],
    },
    {
      id: 'animals',
      title: line('The animals', '동물'),
      rules: [
        line(
          `Chickens and cows stand where Diablo II’s camp map puts them, for show: in nobody’s way, never hurt, giving nothing.`,
          `닭과 소는 디아블로 II의 야영지 지도에 있는 자리에 서 있으며, 보기 위한 것입니다. 길을 막지 않고, 다치지 않으며, 아무것도 주지 않습니다.`,
        ),
        line(
          `A chicken pecks, takes a few steps now and then, and flaps off clucking from a hero who walks into it, never far from its spot.`,
          `닭은 모이를 쪼고, 가끔 몇 걸음 걸으며, 영웅이 다가오면 꼬꼬댁거리며 날개를 퍼덕이고 달아나지만 제자리에서 멀리 가지는 않습니다.`,
        ),
        line(
          `A cow stands facing the camera. Unlike Diablo II, where her moo plays at volume 0, she moos every <b>${MOO_EVERY[0]}</b> to <b>${MOO_EVERY[1]}</b> seconds and when clicked, as quietly as a chicken clucks.`,
          `소는 카메라를 향해 서 있습니다. 음매 소리가 음량 0으로 재생되는 디아블로 II와 달리, <b>${MOO_EVERY[0]}</b>~<b>${MOO_EVERY[1]}</b>초마다, 그리고 클릭하면 닭 울음만큼 조용히 웁니다.`,
        ),
      ],
    },
    {
      id: 'dark-wanderer',
      title: line('The Dark Wanderer', ko('Dark Wanderer')),
      rules: [
        line(
          `The Dark Wanderer stands south-west of the bonfire in both camps, facing the fire. He wanders a few steps now and then, and keeps still while you are near him.`,
          `${ko('Dark Wanderer')}는 두 야영지 모두 모닥불 남서쪽에서 불을 바라보고 서 있습니다. 가끔 몇 걸음 거닐며, 영웅이 가까이 있으면 가만히 있습니다.`,
        ),
        line(
          `His menu has one line: ${MODE_NAMES.hardcore} in Softcore’s camp, ${MODE_NAMES.softcore} in Hardcore’s.`,
          `메뉴에는 한 줄이 있습니다. 소프트코어 야영지에서는 ${ko(MODE_NAMES.hardcore)}, 하드코어 야영지에서는 ${ko(MODE_NAMES.softcore)}입니다.`,
        ),
        line(
          `The first time you go to Hardcore, while this browser holds no Hardcore save, the line asks for a second click under a warning in red: “${HARDCORE_WARNING.join(' ')}”`,
          `처음 하드코어로 갈 때, 즉 이 브라우저에 하드코어 저장 데이터가 없으면 빨간 경고 아래에서 두 번째 클릭을 요구합니다. “${HARDCORE_WARNING.map((l) => ko(l)).join(' ')}”`,
        ),
        line(
          `On Safari outside a Home Screen app, Safari’s own warning asks the second click every time.`,
          `홈 화면 앱이 아닌 Safari에서는 Safari 경고 때문에 매번 두 번째 클릭을 요구합니다.`,
        ),
        line(
          `Where the browser can’t keep a Hardcore save, the line is greyed with why.`,
          `브라우저가 하드코어 저장 데이터를 보존할 수 없으면 그 줄은 회색이 되고 이유가 표시됩니다.`,
        ),
        line(
          `Taken, he walks off up-left into the dark, the camp fades, and the page reloads into the other camp. Into Hardcore, Diablo’s voice goes with him.`,
          `줄을 고르면 방랑자가 화면 왼쪽 위의 어둠 속으로 걸어가고, 야영지가 어두워지며, 페이지가 다른 야영지로 다시 열립니다. 하드코어로 갈 때는 디아블로의 목소리가 함께 들립니다.`,
        ),
        line(
          `Softcore and Hardcore are two saves, each with its own heroes, gold and stash. Nothing crosses between them (<a href="@wiki/saves/#softcore-and-hardcore">Saves</a>).`,
          `소프트코어와 하드코어는 별개의 저장 데이터이며, 영웅, 골드, 보관함이 따로 있습니다. 둘 사이에는 아무것도 오가지 않습니다(<a href="@wiki/saves/#softcore-and-hardcore">저장</a>).`,
        ),
      ],
    },
    {
      id: 'hardcore',
      title: line('Hardcore’s camp', '하드코어 야영지'),
      rules: [
        line(
          `Hardcore’s camp is at night: dark between the lights, faintly red, and each fire and torch lights only its own ground.`,
          `하드코어 야영지는 밤입니다. 빛 사이는 어둡고 희미하게 붉으며, 불과 횃불은 자기 주변만 밝힙니다.`,
        ),
        line(`Tristram’s music plays in place of the town’s.`, `마을 음악 대신 ${ko('Tristram')} 음악이 나옵니다.`),
        line(
          `Charsi, Gheed, the stash, Kashya, Akara and Cain work as in Softcore’s camp, on Hardcore’s save. Charsi sells no Resurrect, and Akara has no swap.`,
          `${charsi}, ${gheed}, 보관함, ${kashya}, ${akara}, 케인은 하드코어 저장 데이터로 소프트코어 야영지와 똑같이 일합니다. 다만 ${charsi}는 ${ko('Resurrect')}을 팔지 않고, ${akara}는 교체를 하지 않습니다.`,
        ),
        line(
          `“Hardcore” shows in red under the Rogue Encampment at the top right, and the names of the heroes round the bonfire are red, with Diablo II’s Hardcore titles.`,
          `오른쪽 위 ${ko('Rogue Encampment')} 아래에 빨간색으로 “${ko('Hardcore')}”가 표시되고, 모닥불 주위 영웅들의 이름은 빨간색이며 디아블로 II의 하드코어 칭호가 붙습니다.`,
        ),
        line(
          `The newest <b>${GRAVE_COUNT}</b> fallen heroes stand as graves in a graveyard in the camp’s south corner, the newest first.`,
          `가장 최근에 쓰러진 영웅 <b>${GRAVE_COUNT}</b>명이 야영지 남쪽 구석의 묘지에 최신순으로 무덤으로 서 있습니다.`,
        ),
        line(
          `Under the pointer a grave gives the level and class, where the hero fell, what slew the hero (where a blow named its monster), and the day: ${graveEn.map((l) => `“${l}”`).join(', ')}.`,
          `포인터를 올리면 무덤에 레벨과 직업, 쓰러진 곳, 처치한 괴물(공격이 괴물을 밝힌 경우), 날짜가 나옵니다. ${graveKo.map((l) => `“${l}”`).join(', ')}.`,
        ),
        line(
          `START OVER in Hardcore’s SAVES buries every living hero first. Such a grave says “Laid to rest by START OVER” in place of where the hero fell.`,
          `하드코어 저장 데이터의 ${ko('START OVER')}은 살아 있는 영웅을 모두 먼저 묻습니다. 그런 무덤에는 쓰러진 곳 대신 “${ko('Laid to rest by START OVER')}”라고 나옵니다.`,
        ),
        line(
          `When a Hardcore hero dies, Cain’s rewards the hero carried unread go back to him, for the class’s next hero.`,
          `하드코어 영웅이 죽으면, 지니고만 있고 읽지 않은 케인의 보상은 케인에게 돌아가 직업의 다음 영웅에게 건네집니다.`,
        ),
      ],
    },
    {
      id: 'tyrael',
      title: line('Tyrael and the wings', `${ko('Tyrael')}과 날개`),
      rules: [
        line(
          `With all <b>${SHARD_COUNT}</b> Worldstone Shards found, Baal’s fall brings Tyrael beside his portal, on any difficulty or a Terror tier of Act V (<a href="@wiki/a-run/#shards">A run</a>).`,
          `세계석 파편 <b>${SHARD_COUNT}</b>개를 모두 찾으면, 어느 난이도든 5막 공포 영역 단계든 바알이 쓰러질 때 ${ko('Tyrael')}이 차원문 옆에 섭니다(<a href="@wiki/a-run/#shards">판</a>).`,
        ),
        line(
          `Talk to him and his wings are the save’s, worn at once by the hero who talked to him. He comes once only.`,
          `말을 걸면 날개가 저장 데이터의 것이 되며, 말을 건 영웅이 바로 착용합니다. ${ko('Tyrael')}은 한 번만 나옵니다.`,
        ),
        line(
          `Every hero of the save can wear them. A button by the body armour on the character screen puts them on or takes them off, hero by hero.`,
          `저장 데이터의 모든 영웅이 날개를 착용할 수 있습니다. 캐릭터 화면의 갑옷 옆 버튼으로 영웅마다 착용하거나 벗습니다.`,
        ),
        line(
          `They are for looks alone: no stat. They aren’t drawn on a Druid in a wereform, nor as a hero falls.`,
          `날개는 외형일 뿐이며 능력치가 없습니다. 변신한 ${ko('Druid')}와 쓰러지는 영웅에게는 그려지지 않습니다.`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'camp/',
  group: 'world',
  title: line('The camp', '야영지'),
  sub: line(
    'The Rogue Encampment between runs, and everyone in it: what each person sells or does, and at what price.',
    '판과 판 사이의 도적 야영지와 그곳 사람들: 각자 무엇을 팔고 하는지, 그리고 그 가격.',
  ),
  description:
    'The camp between runs in D2 Survivors: Charsi’s ranks and prices, gambling, Imbue, Akara’s re-draft and potions, Kashya’s hiring, Deckard Cain’s rewards, the waypoint and Hardcore’s camp.',
  covers: [
    'src/game/camp.ts',
    'src/game/campView.ts',
    'src/game/campHeroes.ts',
    'src/game/campAnimals.ts',
    'src/game/campGraves.ts',
    'src/game/campHint.ts',
    'src/game/campCue.ts',
    'src/game/npcMenu.ts',
    'src/game/akaraMenu.ts',
    'src/game/buildKept.ts',
    'src/game/akaraWares.ts',
    'src/game/smith.ts',
    'src/game/wareText.ts',
    'src/game/meta.ts',
    'src/game/cainRewards.ts',
    'src/game/cainSearch.ts',
    'src/game/craftSave.ts',
    'src/game/questItems.ts',
    'src/game/quests.ts',
    'src/game/waypointPanel.ts',
    'src/game/waypointStarts.ts',
    'src/game/trainingGround.ts',
    'src/game/hire.ts',
    'src/game/darkWanderer.ts',
    'src/game/tyrael.ts',
    'src/game/wings.ts',
    'src/game/titles.ts',
    'src/game/potionStates.ts',
    'src/game/belt.ts',
    'src/game/items.ts',
    'src/game/d2screens.ts',
    'src/game/character.ts',
    'src/game/upgrades.ts',
    'src/game/terror.ts',
    'src/game/glow.ts',
    'src/game/shards.ts',
    'src/game/modeSwitch.ts',
    'src/game/hardcoreDeath.ts',
    'src/game/lighting.ts',
    'src/game/life.ts',
    'src/game/Game.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
