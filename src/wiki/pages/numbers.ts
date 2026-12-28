// The wiki's Key numbers page (HOR-3887): the game's main numbers in one place, as tables by topic, each row linking
// the page that explains it. Every number is the game's own: imported from its constants, or what its functions give
// (a fresh build, a hero of no gear, a price at a level). None is typed here.
import { TERROR_CAPS } from '../../game/terrorCaps.ts';
import { ACT_LENGTH, ACTS, CHAMPION_EVERY } from '../../game/acts/index.ts';
import { BELT_COLUMNS, beltRows, manaShare } from '../../game/belt.ts';
import { AKARA_STOCK, POTION_PRICE } from '../../game/akaraWares.ts';
import { GRAVE_COUNT } from '../../game/camp.ts';
import { kitFor } from '../../game/classes/index.ts';
import { CASTER_GEAR_D2_LEVELS, GEAR_D2_LEVELS, weaponGearD2Levels } from '../../game/classes/d2Damage.ts';
import { REQ_LEVELS } from '../../game/classes/reqLevels.ts';
import { SHIELD_HIT_MOST } from '../../game/classes/sorceress.ts';
import { RESTED_CHARGES } from '../../game/gearHooks.ts';
import { CODEX_CHANCE, CODEX_LUCK_MOST } from '../../game/codexDrop.ts';
import { blockChance, HARD_MAX_RESIST, heroResistance, isImmune, resistance, resistCap, type ResistWorld } from '../../game/combat.ts';
import { ENERGY_DAMAGE, MAX_GEMS, MAX_LEVEL, SLOTS_PER_DIFFICULTY } from '../../game/config.ts';
import { hitChance } from '../../game/defense.ts';
import { CARD_COUNT, CRAFT_COSTS, CRAFT_LINES, CRAFT_PICKS, CRAFT_UNLOCK } from '../../game/craft.ts';
import { CRAFT_NAME, WAVE_STEP } from '../../game/craftRun.ts';
import {
  BOSS_PLAYERS_FROM,
  BOSS_PLAYERS_PAST,
  CONTINUED_BOSS,
  CONTINUED_PLAYERS,
  DIFFICULTY,
  FRESH_HARD_BOSS,
  MAX_PLAYERS,
  NORMAL_MAX_PLAYERS,
  type Difficulty,
} from '../../game/difficulty.ts';
import { castRateCap, castRateCeiling, FCR_RATE_CAP, FCR_RATE_CEILING, fcrAtCap } from '../../game/fcr.ts';
import { FRW_BASE } from '../../game/frw.ts';
import { HIRE_LEVEL, HIRE_PRICE, MERC_TYPE_NAMES, MERC_TYPES, OPENS_IN, resurrectPrice } from '../../game/hire.ts';
import { CHARMS, SHARED_TABS } from '../../game/itemGrid.ts';
import {
  DESTRUCTION_ESSENCE,
  GAMBLE_RARE,
  GAMBLE_SET,
  GAMBLE_UNIQUE,
  HATRED_ESSENCE,
  INVENTORY_COLS,
  INVENTORY_ROWS,
  MAX_DAMAGE_REDUCTION,
  MF_FACTOR,
  STACK_MOST,
  STASH_COLS,
  STASH_ROWS,
  uniqueList,
} from '../../game/items.ts';
import { LIFE_SCALE } from '../../game/life.ts';
import { MAX_MERC_LEVEL, MERC_BACK, MERC_LIFE } from '../../game/merc.ts';
import { CHARSI_FCR, ENDLESS_IDS, MAX_EXTRA_RANKS, MAX_RETIRED, POWER_UP_IDS, POWER_UPS, RESET_PRICE_CAP, RESET_PRICE_FIRST, RESET_PRICE_STEP } from '../../game/meta.ts';
import { ENDGAME_UNIQUE, FLOOR_CAPS, MAX_ITEM_LEVEL, MONSTER_POTION } from '../../game/pickups.ts';
import { chillSlow } from '../../game/playerAfflictions.ts';
import { QUEST_GIFTS, QUESTS, type QuestReward } from '../../game/quests.ts';
import { randomUniqueMods } from '../../game/randomUniques.ts';
import { RUNEWORDS } from '../../game/runewordList.ts';
import { SET_ITEMS } from '../../game/setList.ts';
import { SHARD_COUNT } from '../../game/shards.ts';
import { CRIT_MULTIPLIER } from '../../game/skillDamage.ts';
import { MAX_MOD_POINTS } from '../../game/skillModSave.ts';
import { BOON_ALLOWANCE, RUN_LEVEL_GROWTH, RUN_LEVEL_KILLS } from '../../game/siege/boons.ts';
import { SIEGE_PACE, tierAt } from '../../game/siege/pace.ts';
import { INFERNAL_NAME, INFERNAL_UNLOCK, SIEGE_NAME, SIEGE_RULES } from '../../game/siege/siege.ts';
import { MAX_TIER, tierLevel } from '../../game/terror.ts';
import { tierMonsters } from '../../game/terrorWaves.ts';
import { THIEF_CHANCE } from '../../game/thief.ts';
import { UNIQUE_SLOTS } from '../../game/uniquesTab.ts';
import { ATTRIBUTE_POINTS, CARD_LIFE_PERCENT, d2StatPoints, difficultySlots, MAX_TREE_PICKS, newBuild, PASSIVES, rollChoices, TOME_POINTS } from '../../game/upgrades.ts';
import { MERC_PICKS } from '../../leaderboard/rules.ts';
import type { HeroView } from '../../game/heroView.ts';
import { newPlayer } from '../../game/player.ts';
import type { Enemy, Player, World } from '../../game/types.ts';
import { both, type WikiData } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Number((x * 100).toFixed(1))}%`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const oneIn = (p: number) => n(Math.round(1 / p));
const line = (en: string, ko: string): Line => ({ en, ko });
const b = (x: string | number) => `<b>${x}</b>`;
/** The same value in both languages, as a number in bold. */
const same = (x: string | number): Line => line(b(x), b(x));
/** A game name in Korean as ko.json has it, else the English. */
const ko = (en: string) => both(en).ko ?? en;
/** A row's first cell, linking the page that explains it. */
const at = (path: string, what: Line): Line => line(`<a href="@wiki/${path}">${what.en}</a>`, `<a href="@wiki/${path}">${what.ko}</a>`);

const HEAD = [line('What', '항목'), line('Number', '수치')];
const table = (rows: [string, Line, Line][]): Table => ({ head: HEAD, rows: rows.map(([path, what, value]) => [at(path, what), value]) });

const DIFFS: Difficulty[] = ['normal', 'nightmare', 'hell'];
const DIFF: Record<Difficulty, Line> = { normal: line('Normal', '보통'), nightmare: line('Nightmare', '악몽'), hell: line('Hell', '지옥') };
const YES = line('Yes', '예');
const NO = line('No', '아니요');
const NONE = line('None', '없음');

/** A fresh Normal hero's build, as a new run starts it. */
const build = () => newBuild(kitFor('sorceress')!);

/** The hero's shield block at `dexterity` (combat.ts blockChance), standing still or moving. */
const block = (still: boolean) => blockChance({ block: 1000, dexterity: 1000, level: 1, stillFor: still ? 1 : 0 } as Player);

/** What -% to Enemy Fire Resistance of `by` leaves of a fire resistance `base` (combat.ts resistance). */
function lowered(base: number, by: number) {
  const world = { time: 0, player: { pierce: { fire: by } } } as unknown as ResistWorld;
  const monster = { type: { resists: { fire: base }, immune: [] } } as unknown as Enemy;
  return resistance(world, monster, 'fire');
}

/** The fire resistance a monster is immune from (combat.ts isImmune). */
function immuneFrom() {
  const world = { time: 0, player: { pierce: {} } } as unknown as ResistWorld;
  let r = 0;
  while (!isImmune(world, { type: { resists: { fire: r }, immune: [] } } as unknown as Enemy, 'fire')) r++;
  return r;
}

/** What's left of the hero's pace under every slow at once, with no Faster Run/Walk (playerAfflictions.ts chillSlow). */
function slowFloor() {
  const slow = { frozen: 0, chill: 1, decrepify: 1, webbed: 1, holyFreezeLeft: 1, holyFreeze: 1000 };
  return chillSlow({ afflictions: slow, player: { frw: 0 } } as unknown as World);
}

/** How many quests pay `reward`. */
const paying = (reward: QuestReward) => QUESTS.filter((q) => q.reward === reward).length;

function sections(d: WikiData): Section[] {
  const t = d.terror;
  const first = t.rows[0];
  const start = build();
  const hand = rollChoices(start).length;
  const tiers = [...new Set(Object.values(REQ_LEVELS))].sort((a, b) => a - b);
  const skills = d.classes.flatMap((c) => c.skills);
  const skillMax = Math.max(...skills.filter((s) => !s.evolved).map((s) => s.maxLevel));
  const evolvedMax = Math.max(...skills.filter((s) => s.evolved).map((s) => s.maxLevel));
  const passives = [...d.classes.flatMap((c) => c.passives), ...d.shared];
  const passiveMax = Math.max(...passives.map((p) => p.maxLevel));
  const telekinesis = d.shared.find((p) => p.id === 'telekinesis')!;
  const plain = { fcr: 0, castSpeed: 1, castBase: 0, cls: 'paladin' as const };
  const charsiFcr = CHARSI_FCR * POWER_UPS.fcr.maxRank;
  const shorter = (cap: number) => 1 - 100 / cap;
  const vitality = (() => {
    const hero = newPlayer('sorceress', {} as HeroView);
    PASSIVES.vitality.apply(hero, 1, 0);
    return hero.gearLife ?? 0;
  })();
  const attribute = POWER_UPS.strength;
  const terrorPlayers = (tier: number) => t.rows.find((r) => r.tier === tier)?.players ?? 0;
  const steps = (() => {
    const out: { count: number; from: number }[] = [];
    for (const r of t.rows.filter((r) => r.tier <= 100)) if (out.at(-1)?.count !== r.affixes) out.push({ count: r.affixes, from: r.tier });
    return out;
  })();
  const byTier = (tier: string) => QUESTS.filter((q) => q.tier === tier).length;
  // The deepest belt column: Diablo II's light belts are 2 or 3 deep, every other belt 4 (belt.ts beltRows).
  const deepest = Math.max(...['Sash', 'Light Belt', 'Belt', 'Heavy Belt', 'Plated Belt'].map(beltRows));

  return [
    {
      id: 'run',
      title: line('A run', '판'),
      tables: [
        table([
          ['a-run/#acts', line('Acts in a run', '한 판의 막'), same(ACTS.length)],
          ['a-run/#acts', line('An act’s length, until its boss comes', '막의 길이(우두머리가 나올 때까지)'), same(clock(ACT_LENGTH))],
          ['a-run/#elites', line('A champion pack comes every', '정예 괴물 무리가 나오는 간격'), line(`${b(CHAMPION_EVERY)} seconds`, `${b(CHAMPION_EVERY)}초`)],
          ['a-run/#experience', line('Level cap', '최대 레벨'), same(MAX_LEVEL)],
          ['a-run/#experience', line('Experience gems on the floor before two become one', '두 개가 하나로 합쳐지기 전까지 바닥의 경험치 보석'), same(MAX_GEMS)],
          ['a-run/#level-ups', line('Cards in a level-up’s hand', '레벨 업 카드 수'), same(hand)],
          [
            'a-run/#level-ups',
            line('Rerolls, Skips and Banishes a run, each', '판당 리롤, 스킵, 제외(각각)'),
            line(
              `${b(start.rerolls)}, +1 a rank of Charsi’s, up to ${b(start.rerolls + POWER_UPS.rerolls.maxRank)}`,
              `${b(start.rerolls)}, 찰시의 단계마다 +1, 최대 ${b(start.rerolls + POWER_UPS.rerolls.maxRank)}`,
            ),
          ],
          [
            'a-run/#death',
            line('Resurrects a run (Charsi’s ranks)', '판당 부활(찰시의 단계)'),
            line(`up to ${b(POWER_UPS.resurrect.maxRank)}`, `최대 ${b(POWER_UPS.resurrect.maxRank)}`),
          ],
          [
            'a-run/#potions',
            line('Belt columns, and potions a column', '벨트 열 수와 열마다 물약 수'),
            line(`${b(BELT_COLUMNS)} columns, ${b(beltRows(undefined))} to ${b(deepest)} deep`, `${b(BELT_COLUMNS)}열, 열마다 ${b(beltRows(undefined))}~${b(deepest)}개`),
          ],
          [
            'a-run/#potions',
            line('A monster drops a potion', '괴물이 물약을 떨어뜨리는 빈도'),
            line(
              `a Sorceress’s about ${b(`1 kill in ${oneIn(MONSTER_POTION)}`)}, mana potions with the healing ones; every other class’s a healing potion alone, ${b(`1 in ${oneIn(MONSTER_POTION / (1 + manaShare('hell', 0)))}`)} in Hell`,
              `${ko('Sorceress')}는 처치 약 ${b(`${oneIn(MONSTER_POTION)}번에 1번`)}(치유 물약과 마나 물약), 다른 직업은 치유 물약만 지옥에서 ${b(`${oneIn(MONSTER_POTION / (1 + manaShare('hell', 0)))}번에 1번`)}`,
            ),
          ],
          [
            'a-run/#thief',
            line('A treasure thief in a Normal, Nightmare, Hell or Terror tier run', '보통, 악몽, 지옥, 공포 영역 단계 판에 보물 도둑이 나올 확률'),
            line(
              `${b(pct(THIEF_CHANCE.base))}, +${b(pct(THIEF_CHANCE.step))} for each run without one`,
              `${b(pct(THIEF_CHANCE.base))}, 나오지 않은 판마다 +${b(pct(THIEF_CHANCE.step))}`,
            ),
          ],
          ['a-run/#shards', line('Worldstone Shards to find', '찾을 세계석 파편'), same(SHARD_COUNT)],
        ]),
      ],
    },
    {
      id: 'skills',
      title: line('Skills and slots', '기술과 칸'),
      tables: [
        table([
          [
            'skill-systems/#cards',
            line('Skill slots, and passive slots, by difficulty', '난이도별 기술 칸과 지속 효과 칸'),
            line(DIFFS.map((x) => `${DIFF[x].en} ${b(difficultySlots(x))}`).join(', '), DIFFS.map((x) => `${DIFF[x].ko} ${b(difficultySlots(x))}`).join(', ')),
          ],
          ['a-run/#baal', line('Slots of each kind added past Baal', '바알 이후 늘어나는 칸(종류마다)'), line(`+${b(SLOTS_PER_DIFFICULTY)}`, `+${b(SLOTS_PER_DIFFICULTY)}`)],
          ['skill-systems/#levels', line('A skill’s max level', '기술의 최대 레벨'), same(skillMax)],
          ['skill-systems/#levels', line('An evolution’s level', '진화 기술의 레벨'), same(evolvedMax)],
          [
            'skill-systems/#levels',
            line('A passive’s max level', '지속 효과의 최대 레벨'),
            line(
              `${b(passiveMax)}, ${telekinesis.name.en} ${b(telekinesis.maxLevel)}`,
              `${b(passiveMax)}, ${telekinesis.name.ko ?? telekinesis.name.en} ${b(telekinesis.maxLevel)}`,
            ),
          ],
          ['skill-systems/#levels', line('Required levels, by tier', '단계별 요구 레벨'), line(tiers.map(b).join(', '), tiers.map(b).join(', '))],
          [
            'skill-systems/#cards',
            line('+1 to a tree from cards and chests, a tree, a run', '카드와 상자의 트리 +1(트리마다, 판당)'),
            line(`up to ${b(MAX_TREE_PICKS)}`, `최대 ${b(MAX_TREE_PICKS)}`),
          ],
          [
            'damage/#your-damage',
            line(
              'Diablo II levels each +skill is worth to a Sorceress’s, Necromancer’s, Druid’s or Assassin’s spell, trap or summon, or a Paladin’s spell',
              '원소술사, 강령술사, 드루이드, 암살자의 주문, 함정, 소환수나 성기사의 주문에서 +기술 하나에 해당하는 디아블로 II 레벨',
            ),
            same(CASTER_GEAR_D2_LEVELS),
          ],
          [
            'damage/#your-damage',
            line('Diablo II levels each +skill is worth to an Amazon’s or Barbarian’s spell, or a Paladin’s weapon skill', '아마존, 야만용사의 주문이나 성기사의 무기 기술에서 +기술 하나에 해당하는 디아블로 II 레벨'),
            same(GEAR_D2_LEVELS),
          ],
          [
            'damage/#your-damage',
            line('Diablo II levels each +skill is worth to a Barbarian’s, Amazon’s or Druid’s weapon skill', '야만용사, 아마존, 드루이드의 무기 기술에서 +기술 하나에 해당하는 디아블로 II 레벨'),
            line(
              `${b(weaponGearD2Levels('barbarian'))}, ${b(weaponGearD2Levels('amazon'))}, ${b(weaponGearD2Levels('druid'))}`,
              `${b(weaponGearD2Levels('barbarian'))}, ${b(weaponGearD2Levels('amazon'))}, ${b(weaponGearD2Levels('druid'))}`,
            ),
          ],
          ['damage/#your-damage', line('A critical strike’s damage', '치명타 피해'), line(`${b(`${CRIT_MULTIPLIER}×`)}`, `${b(`${CRIT_MULTIPLIER}배`)}`)],
          ['skill-systems/#modifiers', line('Skill modifier points a class', '직업당 기술 변형 포인트'), line(`up to ${b(MAX_MOD_POINTS)}`, `최대 ${b(MAX_MOD_POINTS)}`)],
          [
            'skill-systems/#modifiers',
            line('A Horadric Codex from an act boss', '막 우두머리의 호라드림의 고서'),
            line(
              `${b(pct(CODEX_CHANCE.actBoss!))}, up to ${b(`${CODEX_LUCK_MOST}×`)} after runs without one`,
              `${b(pct(CODEX_CHANCE.actBoss!))}, 얻지 못한 판이 이어지면 최대 ${b(`${CODEX_LUCK_MOST}배`)}`,
            ),
          ],
        ]),
      ],
    },
    {
      id: 'hero',
      title: line('Your hero', '영웅'),
      tables: [
        table([
          ['attributes/#points', line('Stat points an attribute card gives', '능력치 카드 하나의 능력치 포인트'), same(ATTRIBUTE_POINTS)],
          [
            'attributes/#points',
            line('Stat points from level-ups and chests at level 99 in Hell', '지옥 99레벨에서 레벨 업과 상자의 능력치 포인트'),
            line(`up to ${b(d2StatPoints(MAX_LEVEL, 'hell', 4))}`, `최대 ${b(d2StatPoints(MAX_LEVEL, 'hell', 4))}`),
          ],
          ['attributes/#points', line('A Lam Esen’s Tome', ko("Lam Esen's Tome")), line(`+${b(TOME_POINTS)} to one attribute`, `능력치 하나 +${b(TOME_POINTS)}`)],
          [
            'attributes/#points',
            line('Charsi’s Strength, Dexterity, Vitality and Energy', '찰시의 힘, 민첩, 활력, 에너지'),
            line(`+${b(ATTRIBUTE_POINTS)} a rank, ${b(attribute.maxRank)} ranks`, `단계마다 +${b(ATTRIBUTE_POINTS)}, ${b(attribute.maxRank)}단계`),
          ],
          [
            'attributes/#attributes',
            line('Spell damage a point of Energy gives', '에너지 1포인트의 주문 피해'),
            line(
              `+${b(pct(ENERGY_DAMAGE.sorceress))}, a Necromancer’s +${b(pct(ENERGY_DAMAGE.necromancer))}`,
              `+${b(pct(ENERGY_DAMAGE.sorceress))}, ${ko('Necromancer')}는 +${b(pct(ENERGY_DAMAGE.necromancer))}`,
            ),
          ],
          ['attributes/#classes', line('Life, against Diablo II’s numbers', '디아블로 II 수치 대비 생명력'), line(b(`${LIFE_SCALE}×`), b(`${LIFE_SCALE}배`))],
          ['stats/#life-and-mana', line('The Vitality passive, a level', '활력 지속 효과(레벨마다)'), line(`+${b(vitality)} life and +${b(`${CARD_LIFE_PERCENT}%`)} maximum life`, `생명력 +${b(vitality)}, 최대 생명력 +${b(`${CARD_LIFE_PERCENT}%`)}`)],
          [
            'quests/#rewards',
            line('Cain’s Potion of Life', `케인의 ${ko('Potion of Life')}`),
            line(`+${b(QUEST_GIFTS.potion * LIFE_SCALE)} life`, `생명력 +${b(QUEST_GIFTS.potion * LIFE_SCALE)}`),
          ],
          ['items/#inventory', line('Inventory', '인벤토리'), same(`${INVENTORY_COLS}×${INVENTORY_ROWS}`)],
          ['items/#charms', line('Charms window', '부적 창'), same(`${CHARMS.columns}×${CHARMS.rows}`)],
          [
            'items/#stash',
            line('Stash', '보관함'),
            line(
              `${b(`${STASH_COLS}×${STASH_ROWS}`)} a tab: a personal tab, ${b(SHARED_TABS.length)} shared tabs and the Uniques tab`,
              `탭마다 ${b(`${STASH_COLS}×${STASH_ROWS}`)}: 개인 탭, 공유 탭 ${b(SHARED_TABS.length)}개, 고유 탭`,
            ),
          ],
          [
            'saves/#one-hero',
            line('Retired heroes kept in the save, a class', '저장 데이터에 남는 은퇴한 영웅(직업마다)'),
            line(`up to ${b(MAX_RETIRED)}`, `최대 ${b(MAX_RETIRED)}`),
          ],
        ]),
      ],
    },
    {
      id: 'caps',
      title: line('Caps', '상한'),
      tables: [
        table([
          [
            'stats/#defense',
            line('Resistance', '저항'),
            line(
              `${b(`${heroResistance({ resist: { fire: -1000 } }, 'fire')}%`)} to ${b(`${resistCap({}, 'fire')}%`)}`,
              `${b(`${heroResistance({ resist: { fire: -1000 } }, 'fire')}%`)}~${b(`${resistCap({}, 'fire')}%`)}`,
            ),
          ],
          [
            'stats/#defense',
            line('Resistance with +% to Maximum Resist', '최대 저항 증가 포함 저항'),
            line(`up to ${b(`${HARD_MAX_RESIST}%`)}`, `최대 ${b(`${HARD_MAX_RESIST}%`)}`),
          ],
          ['stats/#defense', line('Damage Reduced', ko('Damage Reduced')), line(`up to ${b(`${MAX_DAMAGE_REDUCTION}%`)}`, `최대 ${b(`${MAX_DAMAGE_REDUCTION}%`)}`)],
          [
            'terror/#defenses',
            line('In Terror: resistance, with +% to Maximum Resist, and Damage Reduced', '공포 영역: 저항, 최대 저항 증가 포함, 피해 감소'),
            line(
              `up to ${b(`${TERROR_CAPS.maxResist}%`)}, ${b(`${TERROR_CAPS.hardMaxResist}%`)} and ${b(`${TERROR_CAPS.damageReduced}%`)}`,
              `최대 ${b(`${TERROR_CAPS.maxResist}%`)}, ${b(`${TERROR_CAPS.hardMaxResist}%`)}, ${b(`${TERROR_CAPS.damageReduced}%`)}`,
            ),
          ],
          [
            'stats/#defense',
            line('A monster’s chance to hit you, whatever your Defense', '방어력과 상관없이 괴물이 나를 맞힐 확률'),
            line(`${b(pct(hitChance(1, 1e9, 1, MAX_LEVEL)))} to ${b(pct(hitChance(1e9, 0, MAX_LEVEL, 1)))}`, `${b(pct(hitChance(1, 1e9, 1, MAX_LEVEL)))}~${b(pct(hitChance(1e9, 0, MAX_LEVEL, 1)))}`),
          ],
          [
            'skill-systems/#casting',
            line('Energy Shield’s mana a hit', `${ko('Energy Shield')}의 공격 하나당 마나`),
            line(`up to ${b(SHIELD_HIT_MOST)}`, `최대 ${b(SHIELD_HIT_MOST)}`),
          ],
          [
            'skill-systems/#item-skills',
            line('Charges a run spends of one skill whose charges run out, all items together', '충전이 떨어지는 기술 하나를 한 판에 쓰는 충전(모든 아이템 합쳐)'),
            line(`up to ${b(RESTED_CHARGES)}`, `최대 ${b(RESTED_CHARGES)}`),
          ],
          [
            'damage/#your-defenses',
            line('Chance to block', '막기 확률'),
            line(`up to ${b(pct(block(true)))}, ${b(pct(block(false)))} while you move`, `최대 ${b(pct(block(true)))}, 이동 중 ${b(pct(block(false)))}`),
          ],
          [
            'stats/#skills-and-speed',
            line('Faster Cast Rate: recharges shorter by', '시전 속도 증가: 재사용 대기 시간 감소'),
            line(
              `up to ${b(pct(shorter(FCR_RATE_CAP)))}, reached at ${b(`${Math.round(fcrAtCap(plain))}%`)}; a Sorceress, Necromancer, Druid or Assassin, and every class’s weapon attacks, at half past it, up to ${b(pct(shorter(FCR_RATE_CEILING)))}`,
              `최대 ${b(pct(shorter(FCR_RATE_CAP)))}, ${b(`${Math.round(fcrAtCap(plain))}%`)}에서 도달. ${ko('Sorceress')}, ${ko('Necromancer')}, ${ko('Druid')}, ${ko('Assassin')}와 모든 직업의 무기 공격은 그 위로 절반 적용, 최대 ${b(pct(shorter(FCR_RATE_CEILING)))}`,
            ),
          ],
          [
            'stats/#skills-and-speed',
            line('With all of Charsi’s Faster Cast Rate', '찰시의 시전 속도 증가를 모두 샀을 때'),
            line(
              `up to ${b(`${Math.round(100 * shorter(castRateCap({ castBase: charsiFcr })))}%`)}, a caster’s ${b(`${Math.round(100 * shorter(castRateCeiling({ castBase: charsiFcr, cls: 'sorceress' })))}%`)}`,
              `최대 ${b(`${Math.round(100 * shorter(castRateCap({ castBase: charsiFcr })))}%`)}, 시전 계열 직업은 ${b(`${Math.round(100 * shorter(castRateCeiling({ castBase: charsiFcr, cls: 'sorceress' })))}%`)}`,
            ),
          ],
          ['stats/#skills-and-speed', line('Faster Run/Walk', ko('Faster Run/Walk')), line(`under ${b(`${FRW_BASE}%`)} faster`, `${b(`${FRW_BASE}%`)} 미만`)],
          [
            'damage/#on-you',
            line('Your pace under every slow at once', '모든 감속이 겹쳤을 때 이동 속도'),
            line(`at least ${b(pct(slowFloor()))} of your base`, `기본 속도의 최소 ${b(pct(slowFloor()))}`),
          ],
          [
            'damage/#resistances',
            line('A monster’s resistance', '괴물의 저항'),
            line(`at least ${b(`${lowered(0, 1000)}%`)}, immune from ${b(`${immuneFrom()}%`)}`, `최소 ${b(`${lowered(0, 1000)}%`)}, ${b(`${immuneFrom()}%`)}부터 면역`),
          ],
          ['items/#item-level', line('Item level', '아이템 레벨'), line(`up to ${b(MAX_ITEM_LEVEL)}`, `최대 ${b(MAX_ITEM_LEVEL)}`)],
        ]),
      ],
    },
    {
      id: 'difficulties',
      title: line('By difficulty', '난이도별'),
      intro: line(
        `Nightmare’s and Hell’s numbers are those of a run with your banked hero, which is every run there. Where your class has the difficulty open but no banked hero (an older save, say), a new hero at level 1 climbs to /players ${b(MAX_PLAYERS)} over each act instead, and act bosses have ${b(`${FRESH_HARD_BOSS.life}×`)} their life.`,
        `악몽과 지옥의 수치는 보관된 영웅으로 하는 판의 수치이며, 그곳의 모든 판이 그렇습니다. 직업이 그 난이도를 열었지만 보관된 영웅이 없으면(예전 저장 데이터 등) 레벨 1 새 영웅은 대신 막마다 /players ${b(MAX_PLAYERS)}까지 오르고, 막 우두머리의 생명력은 ${b(`${FRESH_HARD_BOSS.life}배`)}입니다.`,
      ),
      tables: [
        {
          head: [line('What', '항목'), ...DIFFS.map((x) => DIFF[x])],
          rows: [
            [at('difficulties/#compare', line('Skill and passive slots', '기술 칸과 지속 효과 칸')), ...DIFFS.map((x) => difficultySlots(x))],
            [at('stats/#defense', line('Your resistance penalty', '내 저항 감소')), ...DIFFS.map((x) => DIFFICULTY[x].resistPenalty)],
            [
              at('monsters/#players', line('Diablo II’s /players', '디아블로 II의 /players')),
              line(`${b(1)} to ${b(NORMAL_MAX_PLAYERS)} over each act`, `막마다 ${b(1)}에서 ${b(NORMAL_MAX_PLAYERS)}까지`),
              same(CONTINUED_PLAYERS),
              same(CONTINUED_PLAYERS),
            ],
            [
              at('a-run/#boss', line('An act boss’s life', '막 우두머리의 생명력')),
              line(b('1×'), b('1배')),
              line(b(`${CONTINUED_BOSS.life}×`), b(`${CONTINUED_BOSS.life}배`)),
              line(b(`${CONTINUED_BOSS.life}×`), b(`${CONTINUED_BOSS.life}배`)),
            ],
            [at('a-run/#elites', line('A random unique’s mods', '무작위 고유 괴물의 속성')), ...DIFFS.map((x) => randomUniqueMods(x).length)],
            [
              at('a-run/#elites', line('Random mods on super uniques and quest uniques', '특수 고유 괴물과 퀘스트 고유 괴물의 무작위 속성')),
              ...DIFFS.map((x) => DIFFICULTY[x].extraMods),
            ],
            [at('a-run/#gold', line('Gold piles', '골드 더미')), ...DIFFS.map((x) => line(b(`${DIFFICULTY[x].gold}×`), b(`${DIFFICULTY[x].gold}배`)))],
            [
              at('damage/#on-monsters', line('Chills and freezes on monsters last', '괴물에게 걸린 냉기와 빙결의 지속 시간')),
              ...DIFFS.map((x) => {
                const k = DIFFICULTY[x].freezeDivisor;
                return k === 1 ? line('All of it', '전부') : line(`${b(`1/${k}`)}`, `${b(`${k}분의 1`)}`);
              }),
            ],
          ],
        },
      ],
    },
    {
      id: 'terror',
      title: line('Terror tiers', '공포 영역 단계'),
      tables: [
        table([
          ['terror/#monsters', line('Monster level', '괴물 레벨'), line(`${b(tierLevel(0))} + the tier`, `${b(tierLevel(0))} + 단계`)],
          [
            'terror/#monsters',
            line('The act boss’s level, over the tier’s monsters', '단계 괴물 대비 막 우두머리 레벨'),
            line(`+${b(first.bossLevel - first.monsterLevel)}`, `+${b(first.bossLevel - first.monsterLevel)}`),
          ],
          [
            'terror/#monsters',
            line('Diablo II’s /players', '디아블로 II의 /players'),
            line(`${b(first.players)} at tier 1, ${b(terrorPlayers(10))} at tier 10`, `1단계 ${b(first.players)}, 10단계 ${b(terrorPlayers(10))}`),
          ],
          [
            'monsters/#players',
            line('The act boss’s /players for his life, past the tier’s', '막 우두머리 생명력에만 더해지는 /players'),
            line(`+${b(BOSS_PLAYERS_PAST)} for each tier past ${b(BOSS_PLAYERS_FROM)}`, `${b(BOSS_PLAYERS_FROM)}단계를 넘은 단계마다 +${b(BOSS_PLAYERS_PAST)}`),
          ],
          ['terror/#monsters', line('Every drop at item level 99', '모든 드롭이 아이템 레벨 99'), line(`from tier ${b(t.itemLevel99)}`, `${b(t.itemLevel99)}단계부터`)],
          ['terror/#waves', line('Monsters at tier 1', '1단계의 괴물 수'), same(n(first.monsters))],
          [
            'terror/#monsters',
            line('Monsters at tiers 100, 300 and 700', '100, 300, 700단계의 괴물 수'),
            line([100, 300, 700].map((x) => b(n(tierMonsters(x)))).join(', '), [100, 300, 700].map((x) => b(n(tierMonsters(x)))).join(', ')),
          ],
          [
            'terror/#monsters',
            line(`Past tier ${BOSS_PLAYERS_FROM}, the act boss’s /players for his life`, `${BOSS_PLAYERS_FROM}단계 이후 막 우두머리 생명력의 /players`),
            line(`${b(`+${BOSS_PLAYERS_PAST}`)} a tier over the tier’s`, `단계마다 단계보다 ${b(`+${BOSS_PLAYERS_PAST}`)}`),
          ],
          ['terror/#waves', line('Waves', '웨이브'), line(`${b(t.waves.count)}, then the act boss`, `${b(t.waves.count)}개, 그다음 막 우두머리`)],
          [
            'terror/#waves',
            line('Monsters standing at once', '동시에 서 있는 괴물'),
            line(
              `${b(t.waves.field[0])} in the first wave to ${b(t.waves.field.at(-1)!)} in the last`,
              `첫 웨이브 ${b(t.waves.field[0])}에서 마지막 웨이브 ${b(t.waves.field.at(-1)!)}`,
            ),
          ],
          [
            'terror/#waves',
            line('The next wave starts with a wave left at', '다음 웨이브가 시작되는 남은 수'),
            line(`${b(pct(t.waves.next))} or less`, `${b(pct(t.waves.next))} 이하`),
          ],
          ['terror/#waves', line('The boss comes with a wave left at', '우두머리가 나오는 남은 수'), line(`${b(pct(t.waves.left))} or less`, `${b(pct(t.waves.left))} 이하`)],
          [
            'terror/#waves',
            line('A wave lasts', '웨이브 하나의 길이'),
            line(
              `at least ${b(t.waves.seconds)} seconds; waves 1 to ${t.waves.count - 1} at most ${b(t.waves.most)}`,
              `최소 ${b(t.waves.seconds)}초, 1~${t.waves.count - 1}번째 웨이브는 최대 ${b(t.waves.most)}초`,
            ),
          ],
          ['terror/#clock', line('Time limit', '제한 시간'), same(clock(t.limit))],
          [
            'terror/#climb',
            line('Fast clears', '빠른 클리어'),
            line(
              t.fastClears.map((f) => `under ${b(clock(f.under))}, ${f.jump} tiers up`).join('; '),
              t.fastClears.map((f) => `${b(clock(f.under))} 미만이면 ${f.jump}단계 위`).join(', '),
            ),
          ],
          [
            'terror/#climb',
            line('A death or the clock running out', '죽음 또는 제한 시간 초과'),
            line(`one tier back, and ${b(pct(t.deathXp))} of your level’s experience`, `한 단계 아래로, 현재 레벨 경험치의 ${b(pct(t.deathXp))}`),
          ],
          ['terror/#climb', line('Tiers offered at once', '한 번에 고르는 단계'), same(t.firstTier.offers)],
          ['terror/#climb', line('The highest tier a save holds', '저장 데이터가 가질 수 있는 최고 단계'), same(n(MAX_TIER))],
          [
            'terror/#affixes',
            line('Affixes a tier', '단계의 속성 수'),
            line(steps.map((s) => `${b(s.count)} from tier ${s.from}`).join(', '), steps.map((s) => `${s.from}단계부터 ${b(s.count)}개`).join(', ')),
          ],
          [
            'terror/#affixes',
            line('A tier pays, a tier', '단계마다 보상'),
            line(
              `+${b(`${t.tierPay.perTier.magicFind}%`)} Magic Find and gold to tier ${t.tierPay.rampTier}, ${t.tierPay.pastRamp.magicFind === t.tierPay.pastRamp.gold ? `+${b(`${t.tierPay.pastRamp.magicFind}%`)} after` : `+${b(`${t.tierPay.pastRamp.magicFind}%`)} Magic Find and +${b(`${t.tierPay.pastRamp.gold}%`)} gold after`}; +${b(`${t.tierPay.perTier.experience}%`)} experience, +${b(`${t.tierPay.perTier.items}%`)} items`,
              `${t.tierPay.rampTier}단계까지 마법 발견과 골드 +${b(`${t.tierPay.perTier.magicFind}%`)}, ${t.tierPay.pastRamp.magicFind === t.tierPay.pastRamp.gold ? `그 뒤 +${b(`${t.tierPay.pastRamp.magicFind}%`)}` : `그 뒤 마법 발견 +${b(`${t.tierPay.pastRamp.magicFind}%`)}, 골드 +${b(`${t.tierPay.pastRamp.gold}%`)}`}; 경험치 +${b(`${t.tierPay.perTier.experience}%`)}, 아이템 +${b(`${t.tierPay.perTier.items}%`)}`,
            ),
          ],
          ['terror/#affixes', line('Every monster carries the affixes', '모든 괴물이 속성을 가짐'), line(`from tier ${b(t.hordeFrom)}`, `${b(t.hordeFrom)}단계부터`)],
        ]),
      ],
    },
    {
      id: 'siege',
      title: line(SIEGE_NAME, ko(SIEGE_NAME)),
      tables: [
        table([
          [
            'the-siege/#run',
            line('A run starts at', '판이 시작되는 단계'),
            line(
              `Terror ${b(tierAt(0))}; ${INFERNAL_NAME} at Terror ${b(SIEGE_PACE.infernalTier)}`,
              `공포 영역 ${b(tierAt(0))}, ${ko(INFERNAL_NAME)}은 공포 영역 ${b(SIEGE_PACE.infernalTier)}`,
            ),
          ],
          [
            'the-siege/#run',
            line('The tier at 8, 16 and 24 minutes', '8분, 16분, 24분의 단계'),
            line([8, 16, 24].map((m) => b(n(tierAt(m * 60)))).join(', '), [8, 16, 24].map((m) => b(n(tierAt(m * 60)))).join(', ')),
          ],
          [
            'the-siege/#run',
            line('A fast act moves the clock on', '빠른 막이 시계를 앞당기는 시간'),
            line(
              SIEGE_PACE.jumps.map((j) => `under ${b(clock(j.under))}, ${b(j.minutes)} minutes`).join('; '),
              SIEGE_PACE.jumps.map((j) => `${b(clock(j.under))} 미만이면 ${b(j.minutes)}분`).join(', '),
            ),
          ],
          [
            'the-siege/#infernal',
            line(`The Terror tier cleared that opens ${INFERNAL_NAME}`, `${ko(INFERNAL_NAME)}이 열리는 완료 단계`),
            line(`Terror ${b(INFERNAL_UNLOCK)}`, `공포 영역 ${b(INFERNAL_UNLOCK)}`),
          ],
          [
            'the-siege/#end',
            line('The gate falls: the field full for', '성문이 무너짐: 전장이 가득 찬 시간'),
            line(`${b(SIEGE_RULES.gateFalls)} seconds in a row`, `${b(SIEGE_RULES.gateFalls)}초 연속`),
          ],
          [
            'the-siege/#run',
            line('Champions’ and uniques’ items, of Hell’s chances', '정예와 고유 괴물의 아이템(지옥 확률 대비)'),
            line(
              `${b(pct(SIEGE_RULES.eliteShare))}; ${INFERNAL_NAME} ${b(`${SIEGE_RULES.infernal.share}×`)} that`,
              `${b(pct(SIEGE_RULES.eliteShare))}, ${ko(INFERNAL_NAME)}은 그 ${b(`${SIEGE_RULES.infernal.share}배`)}`,
            ),
          ],
          [
            'the-siege/#run',
            line('Key holders’ chance, against a Terror tier’s', '열쇠를 가진 괴물의 확률(공포 영역 단계 대비)'),
            line(
              `the same; ${INFERNAL_NAME} ${b(`${SIEGE_RULES.infernal.keys}×`)} that`,
              `같음, ${ko(INFERNAL_NAME)}은 그 ${b(`${SIEGE_RULES.infernal.keys}배`)}`,
            ),
          ],
          [
            'the-siege/#doors',
            line('A red portal is the Secret Cow Level', `붉은 차원문이 ${ko('The Secret Cow Level')}일 확률`),
            line(`${b(`1 in ${oneIn(SIEGE_RULES.cowChance)}`)}`, `${b(`${oneIn(SIEGE_RULES.cowChance)}분의 1`)}`),
          ],
          [
            'the-siege/#doors',
            line('A treasure thief behind a red portal', '붉은 차원문 너머의 보물 도둑'),
            line(`${b(`1 hand in ${oneIn(SIEGE_RULES.thiefChance)}`)}`, `${b(`${oneIn(SIEGE_RULES.thiefChance)}번에 1번`)}`),
          ],
          [
            'the-siege/#boons',
            line('Kills to the first run level', '첫 런 레벨까지의 처치 수'),
            line(
              `${b(n(RUN_LEVEL_KILLS))}, each level after ${b(`${Math.round((RUN_LEVEL_GROWTH - 1) * 100)}%`)} more`,
              `${b(n(RUN_LEVEL_KILLS))}, 이후 레벨마다 ${b(`${Math.round((RUN_LEVEL_GROWTH - 1) * 100)}%`)} 더`,
            ),
          ],
          [
            'the-siege/#boons',
            line('Boon cards’ Rerolls, Skips and Banishes, each', '은총 카드의 리롤, 스킵, 제외(각각)'),
            line(
              `${b(BOON_ALLOWANCE)}, +1 a rank of Charsi’s, up to ${b(BOON_ALLOWANCE + POWER_UPS.rerolls.maxRank)}`,
              `${b(BOON_ALLOWANCE)}, 찰시의 단계마다 +1, 최대 ${b(BOON_ALLOWANCE + POWER_UPS.rerolls.maxRank)}`,
            ),
          ],
        ]),
      ],
    },
    {
      id: 'tools-of-the-trade',
      title: line(CRAFT_NAME, ko(CRAFT_NAME)),
      tables: [
        table([
          ['tools-of-the-trade/#open', line('Opens', '열리는 조건'), line(`clearing Terror ${b(CRAFT_UNLOCK)}`, `공포 영역 ${b(CRAFT_UNLOCK)}단계 완료`)],
          [
            'tools-of-the-trade/#run',
            line('Waves, each a pick', '웨이브(각각 선택 하나)'),
            line(`up to ${b(CRAFT_PICKS)}: the base, then up to ${b(CRAFT_LINES)} lines`, `최대 ${b(CRAFT_PICKS)}개: 베이스, 그다음 최대 ${b(CRAFT_LINES)}줄`),
          ],
          [
            'tools-of-the-trade/#run',
            line('Each wave deeper by', '웨이브마다 깊어지는 단계'),
            line(`${b(WAVE_STEP)} tiers, from Terror ${b(CRAFT_UNLOCK)}`, `공포 영역 ${b(CRAFT_UNLOCK)}단계부터 ${b(WAVE_STEP)}단계씩`),
          ],
          ['tools-of-the-trade/#picks', line('Cards a pick', '선택마다 카드 수'), same(CARD_COUNT)],
          [
            'tools-of-the-trade/#currencies',
            line(`${HATRED_ESSENCE}: a reroll costs`, `${ko(HATRED_ESSENCE)}: 리롤 비용`),
            same(CRAFT_COSTS.reroll),
          ],
          [
            'tools-of-the-trade/#currencies',
            line(`${DESTRUCTION_ESSENCE}: a card raised a tier costs`, `${ko(DESTRUCTION_ESSENCE)}: 카드 한 등급 올리기 비용`),
            line(
              `${CRAFT_COSTS.raise.map((x) => b(x)).join(', ')}: white to blue, blue to yellow, yellow to unique`,
              `${CRAFT_COSTS.raise.map((x) => b(x)).join(', ')}: 흰색에서 파란색, 파란색에서 노란색, 노란색에서 고유`,
            ),
          ],
        ]),
      ],
    },
    {
      id: 'charsi',
      title: line('Charsi’s ranks', '찰시의 단계'),
      intro: line(
        `Each rank costs more than the one before: the prices are on <a href="@wiki/camp/#ranks">The camp</a>. Past its maximum, a rank marked Yes sells on, up to <a href="@wiki/camp/#past-the-maximum">${b(n(MAX_EXTRA_RANKS))} more</a>, each worth less than the one before.`,
        `단계마다 가격이 앞 단계보다 높아집니다. 가격은 <a href="@wiki/camp/#ranks">야영지</a>에 있습니다. "예"로 표시된 단계는 최대를 넘어서도 계속 팔며(<a href="@wiki/camp/#past-the-maximum">최대 ${b(n(MAX_EXTRA_RANKS))}개</a>), 하나하나가 앞의 것보다 효과가 작습니다.`,
      ),
      tables: [
        {
          head: [line('Rank', ko('Ranks')), line('Ranks', '최대 단계'), line('Past the maximum', '최대 초과')],
          rows: POWER_UP_IDS.map((id) => [at('camp/#ranks', line(POWER_UPS[id].name, ko(POWER_UPS[id].name))), POWER_UPS[id].maxRank, ENDLESS_IDS.includes(id) ? YES : NO]),
        },
      ],
    },
    {
      id: 'camp',
      title: line('Prices and odds in the camp', '야영지의 가격과 확률'),
      tables: [
        table([
          ['camp/#akara-trade', line('Akara’s potions', '아카라의 물약'), line(`${b(n(POTION_PRICE))} gold each`, `개당 ${b(n(POTION_PRICE))}골드`)],
          ['camp/#akara-trade', line('Caster weapons Akara offers at a time', '아카라가 한 번에 파는 시전 무기'), same(AKARA_STOCK)],
          [
            'camp/#re-draft',
            line('Akara’s re-draft, past the free ones', '아카라의 다시 뽑기(무료 이후)'),
            line(
              `${b(n(RESET_PRICE_FIRST))} gold, ${b(n(RESET_PRICE_STEP))} more each time, up to ${b(n(RESET_PRICE_CAP))}`,
              `${b(n(RESET_PRICE_FIRST))}골드, 매번 ${b(n(RESET_PRICE_STEP))}씩 증가, 최대 ${b(n(RESET_PRICE_CAP))}`,
            ),
          ],
          ['camp/#start-over', line('Akara’s start over at level 1', '아카라의 레벨 1부터 다시 시작'), line('Free', '무료')],
          [
            'camp/#gambling',
            line('A gamble comes out unique, set or rare', '도박 결과가 고유, 세트, 희귀일 확률'),
            line(
              `${b(`1 in ${oneIn(GAMBLE_UNIQUE)}`)}, ${b(`1 in ${oneIn(GAMBLE_SET)}`)}, ${b(`1 in ${oneIn(GAMBLE_RARE)}`)}`,
              `${b(`${oneIn(GAMBLE_UNIQUE)}분의 1`)}, ${b(`${oneIn(GAMBLE_SET)}분의 1`)}, ${b(`${oneIn(GAMBLE_RARE)}분의 1`)}`,
            ),
          ],
          ['camp/#hardcore', line('Graves in Hardcore’s camp', '하드코어 야영지의 무덤'), line(`the newest ${b(GRAVE_COUNT)}`, `최근 ${b(GRAVE_COUNT)}개`)],
        ]),
      ],
    },
    {
      id: 'items',
      title: line('Items', '아이템'),
      tables: [
        table([
          ['items/#uniques-and-sets', line('Uniques in the game', '게임의 고유 아이템'), same(uniqueList().length)],
          ['items/#uniques-and-sets', line('Set items in the game', '게임의 세트 아이템'), same(SET_ITEMS.length)],
          ['items/#uniques-and-sets', line('Runewords in the game', `게임의 ${ko('Runewords')}`), same(RUNEWORDS.length)],
          ['items/#uniques-tab', line('Places on the Uniques tab', '고유 탭의 자리'), same(UNIQUE_SLOTS.length)],
          [
            'items/#magic-find',
            line('Magic Find on the unique and runeword, set and rare rolls', `고유와 ${ko('Runewords')}, 세트, 희귀 판정의 마법 발견`),
            line(
              `MF × k ÷ (MF + k), k ${b(MF_FACTOR.unique)}, ${b(MF_FACTOR.set)}, ${b(MF_FACTOR.rare)}`,
              `MF × k ÷ (MF + k), k ${b(MF_FACTOR.unique)}, ${b(MF_FACTOR.set)}, ${b(MF_FACTOR.rare)}`,
            ),
          ],
          [
            'items/#quality',
            line('Uniques and set items, in Hell and in a Terror tier', '지옥과 공포 영역 단계의 고유, 세트 아이템'),
            line(`${b(`${ENDGAME_UNIQUE.hell}×`)} and ${b(`${ENDGAME_UNIQUE.terror}×`)} as likely`, `${b(`${ENDGAME_UNIQUE.hell}배`)}, ${b(`${ENDGAME_UNIQUE.terror}배`)}`),
          ],
          ['items/#floor', line('Magic items on the floor', '바닥의 마법 아이템'), line(`up to ${b(FLOOR_CAPS.magic)}`, `최대 ${b(FLOOR_CAPS.magic)}`)],
          ['items/#sockets', line('Essences in a stack, every kind', '한 묶음의 정수(모든 종류)'), line(`up to ${b(STACK_MOST)}`, `최대 ${b(STACK_MOST)}`)],
        ]),
      ],
    },
    {
      id: 'mercenaries',
      title: line('Mercenaries', '용병'),
      intro: line(
        `A mercenary fights at your level, up to ${b(MAX_MERC_LEVEL)}, with ${b(MERC_PICKS)} picks. On Normal he has ${b(pct(MERC_LIFE.normal))} of his life. Fallen, he gets up on his own after ${b(MERC_BACK)} seconds of play, and resurrecting him sooner costs up to ${b(n(resurrectPrice(MAX_MERC_LEVEL)))} gold.`,
        `용병은 내 레벨로 싸우며(최대 ${b(MAX_MERC_LEVEL)}), 기술 ${b(MERC_PICKS)}개를 고릅니다. 보통에서는 생명력이 ${b(pct(MERC_LIFE.normal))}입니다. 쓰러지면 플레이 ${b(MERC_BACK)}초 뒤 스스로 일어나며, 그보다 먼저 부활시키는 비용은 최대 ${b(n(resurrectPrice(MAX_MERC_LEVEL)))}골드입니다.`,
      ),
      tables: [
        {
          head: [line('Mercenary', '용병'), line('Opens in', '열리는 막'), line('Joins at level', '합류 레벨'), line('Hire (gold)', '고용(골드)')],
          rows: MERC_TYPES.map((type) => [
            at('mercenaries/#hiring', line(MERC_TYPE_NAMES[type], ko(MERC_TYPE_NAMES[type]))),
            line(`Act ${ACTS[OPENS_IN[type] - 1].numeral}`, `${OPENS_IN[type]}막`),
            HIRE_LEVEL[type],
            n(HIRE_PRICE[type]),
          ]),
          numeric: true,
        },
      ],
    },
    {
      id: 'hardcore',
      title: line('Softcore and Hardcore', '소프트코어와 하드코어'),
      tables: [
        {
          head: [line('What', '항목'), line('Softcore', '소프트코어'), line('Hardcore', '하드코어')],
          rows: [
            [
              at('saves/#softcore-and-hardcore', line('A death', '죽음')),
              line('Your hero goes back to the bank', '영웅이 보관된 상태로 돌아감'),
              line('Your hero is dead for good', '영웅이 영원히 죽음'),
            ],
            [at('a-run/#death', line('Resurrects a run', '판당 부활')), line(`up to ${b(POWER_UPS.resurrect.maxRank)}`, `최대 ${b(POWER_UPS.resurrect.maxRank)}`), NONE],
            [at('saves/#moving-a-save', line('Export and import', '내보내기와 가져오기')), YES, NO],
            [at('camp/#earlier-heroes', line('Akara’s Earlier heroes and swap', '아카라의 이전 영웅과 교체')), YES, NO],
            [at('hardcore/#graveyard', line('Graves in the camp', '야영지의 무덤')), NONE, line(`the newest ${b(GRAVE_COUNT)}`, `최근 ${b(GRAVE_COUNT)}개`)],
            [
              at('terror/#clock', line('A Terror tier’s clock running out', '공포 영역 단계의 제한 시간 초과')),
              line('Costs the tier', '단계를 잃음'),
              line('Costs the tier, and the hero lives', '단계를 잃고, 영웅은 살아 있음'),
            ],
          ],
        },
      ],
    },
    {
      id: 'quests',
      title: line('Quests', '퀘스트'),
      tables: [
        table([
          [
            'quests/',
            line('Deckard Cain’s quests', '데커드 케인의 퀘스트'),
            line(
              `${b(QUESTS.length)}: ${b(byTier('normal'))} a difficulty and ${b(byTier('terror'))} for the Terror tiers`,
              `${b(QUESTS.length)}개: 난이도마다 ${b(byTier('normal'))}개, 공포 영역 단계 ${b(byTier('terror'))}개`,
            ),
          ],
          [
            'quests/#rewards',
            line('Life from every Potion of Life', `모든 ${ko('Potion of Life')}의 생명력`),
            line(`+${b(paying('potion') * QUEST_GIFTS.potion * LIFE_SCALE)}`, `+${b(paying('potion') * QUEST_GIFTS.potion * LIFE_SCALE)}`),
          ],
          [
            'quests/#rewards',
            line('Resistance from every Scroll of Resistance', `모든 ${ko('Scroll of Resistance')}의 저항`),
            line(`+${b(paying('scroll') * QUEST_GIFTS.scroll)} to all four`, `네 가지 모두 +${b(paying('scroll') * QUEST_GIFTS.scroll)}`),
          ],
          [
            'quests/#rewards',
            line('Attribute points from every Lam Esen’s Tome', `모든 ${ko("Lam Esen's Tome")}의 능력치`),
            line(`+${b(paying('tome') * QUEST_GIFTS.tome)}`, `+${b(paying('tome') * QUEST_GIFTS.tome)}`),
          ],
        ]),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'numbers/',
  group: 'reference',
  title: { en: 'Key numbers', ko: '주요 수치' },
  sub: {
    en: 'The game’s main numbers in one place, each with the page that explains it.',
    ko: '게임의 주요 수치를 한곳에 모았습니다. 각 수치에서 설명 문서로 이동할 수 있습니다.',
  },
  description:
    'The key numbers of D2 Survivors in one place: slots, the act, the level cap, attribute points, resistance and Faster Cast Rate caps, Charsi’s ranks, the Terror tiers, The Siege, Tools of the Trade, mercenaries, Hardcore and the quests.',
  covers: [
    'src/game/terrorCaps.ts',
    'src/game/acts/index.ts',
    'src/game/akaraWares.ts',
    'src/game/belt.ts',
    'src/game/camp.ts',
    'src/game/classes/d2Damage.ts',
    'src/game/classes/reqLevels.ts',
    'src/game/classes/sorceress.ts',
    'src/game/codexDrop.ts',
    'src/game/combat.ts',
    'src/game/config.ts',
    'src/game/defense.ts',
    'src/game/difficulty.ts',
    'src/game/enemies.ts',
    'src/game/fcr.ts',
    'src/game/frw.ts',
    'src/game/gearHooks.ts',
    'src/game/hire.ts',
    'src/game/itemGrid.ts',
    'src/game/items.ts',
    'src/game/life.ts',
    'src/game/merc.ts',
    'src/game/mercKinds.ts',
    'src/game/meta.ts',
    'src/game/pickups.ts',
    'src/game/playerAfflictions.ts',
    'src/game/quests.ts',
    'src/game/randomUniques.ts',
    'src/game/resume.ts',
    'src/game/runewordList.ts',
    'src/game/setList.ts',
    'src/game/shards.ts',
    'src/game/skillDamage.ts',
    'src/game/skillModSave.ts',
    'src/game/terror.ts',
    'src/game/terrorAffixes.ts',
    'src/game/terrorWaves.ts',
    'src/game/thief.ts',
    'src/game/uniquesTab.ts',
    'src/game/upgrades.ts',
    'src/leaderboard/integrity.ts',
    'src/leaderboard/rules.ts',
    'src/leaderboard/find.ts',
    'src/game/pit.ts',
    'src/game/siege/siege.ts',
    'src/game/siege/pace.ts',
    'src/game/siege/boons.ts',
    'src/game/craft.ts',
    'src/game/craftRun.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
