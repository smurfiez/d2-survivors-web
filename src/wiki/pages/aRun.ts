// The wiki's page on a run from start to end (HOR-3883): the acts and their areas, the act boss and the act's end,
// Baal and what follows, the field and its elites, the treasure thief, experience and level-ups, chests, shrines,
// potions, gold, the Worldstone Shards, and a death. Every number comes from the game's code: its constants, or its
// functions called here; the few `// literal:` ones mirror a line the code doesn't export.
import { ACT_LENGTH, ACTS, CHAMPION_EVERY } from '../../game/acts/index.ts';
import { COW_KING_AT, FARM_LENGTH } from '../../game/acts/cows.ts';
import { TRISTRAM_LENGTH } from '../../game/acts/tristram.ts';
import { CARD_GRACE_MS } from '../../game/keyRoute.ts';
import { PORTAL_BACKSTOP, PORTAL_COUNTDOWN, PORTAL_DELAY, PORTAL_DWELL, PORTAL_HINT, PORTAL_OPENING, WAVE_SECONDS } from '../../game/actPortal.ts';
import { BELT_COLUMNS, beltRows, boughtHealing, healingPotion, HIRELING_POTION_LIFE, POTION_LIFE } from '../../game/belt.ts';
import { BASE_SPEED, FORTUNE_MAGIC_FIND, MAX_GEMS, MAX_LEVEL, SLOTS_PER_DIFFICULTY } from '../../game/config.ts';
import { CONTINUED_BOSS, DIFFICULTY, FRESH_HARD_BOSS, type Difficulty } from '../../game/difficulty.ts';
import { AREA_MONSTERS, areaPacks, MON_U, pacePay } from '../../game/elitePacks.ts';
import { ABOVE_RATIO_FROM, ELITE_LEVELS, expRatio, killExperience, LATE_FROM, LATE_STEP, TERROR_ZONE, xpForLevel } from '../../game/experience.ts';
import { LIFE_SCALE } from '../../game/life.ts';
import { DUNGEON_FLOOR, NIGHT_FLOOR } from '../../game/lighting.ts';
import { CHARSI_POTIONS, POWER_UPS } from '../../game/meta.ts';
import { CONTINUED_FROM, FIRST_FLOOR, FIRST_RANGED, fieldMinimum, GENTLE, LEFT_BEHIND, OPENING, PEAK_MINUTE, RANGED_FLOOR, RANGED_FROM, RANGED_SHARE } from '../../game/field.ts';
import { CONTAINER_TC, GEM_TIERS, MONSTER_POTION } from '../../game/pickups.ts';
import { RESIST_POTIONS } from '../../game/potionStates.ts';
import { CHAMPION_CHANCE, RANDOM_UNIQUE_MINIONS, randomUniqueMods } from '../../game/randomUniques.ts';
import { SHARD_COUNT, SHARD_WINDOW, shardBand } from '../../game/shards.ts';
import { HARDCORE_DEATH_LINE } from '../../game/hardcoreDeath.ts';
import { CRAFT_NAME } from '../../game/acts/craft.ts';
import { SIEGE_DOORS, SIEGE_NAME } from '../../game/siege/siege.ts';
import { TIER_DEATH_XP } from '../../game/terror.ts';
import { TERROR_ESSENCE, thiefEssences } from '../../game/items.ts';
import { SMITHS } from '../../game/smith.ts';
import {
  THIEF_BIG_HIT,
  THIEF_CHANCE,
  THIEF_HIT_CAP,
  THIEF_ITEMS,
  THIEF_LIFE,
  THIEF_MAGIC_FIND,
  THIEF_PACE,
  THIEF_SPILL,
  THIEF_STUMBLE,
  THIEF_TIME,
  THIEF_TRIP,
  THIEF_WINDOW,
  thiefGold,
} from '../../game/thief.ts';
import { MAX_WELLS, REFILL, RESTORE, USES } from '../../game/wells.ts';
import { ATTRIBUTE_POINTS, chestLevelUps, d2StatPoints, difficultySlots, FIELD_CHEST_LEVEL_UPS, MAX_TREE_PICKS, newBuild } from '../../game/upgrades.ts';
import { kitFor } from '../../game/classes/index.ts';
import type { Enemy, World } from '../../game/types.ts';
import { both, type WikiData } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, WrittenPage } from './types.ts';

const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)}%`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const line = (en: string, ko: string): Line => ({ en, ko });
/** A game name in both languages: its Korean as the game shows it (ko.json), else the English. */
const name = (en: string): Line => {
  const ko = both(en).ko;
  // A few of D2R's area strings carry a note of its own in brackets ("비전의 성역 (…)").
  return { en, ko: ko ? ko.replace(/\s*\(.*\)$/, '') : en };
};
const join = (lines: Line[], en = ', ', ko = ', '): Line => ({ en: lines.map((l) => l.en).join(en), ko: lines.map((l) => l.ko).join(ko) });

const DIFFS: Difficulty[] = ['normal', 'nightmare', 'hell'];
const DIFF_NAME: Record<Difficulty, Line> = { normal: line('Normal', '보통'), nightmare: line('Nightmare', '악몽'), hell: line('Hell', '지옥') };
const ACT_NAME = (i: number) => line(`Act ${ACTS[i].numeral}`, `${i + 1}막`);

/** Each act's areas in order, with the act-second each begins at (a run of phases in one area is one area). */
function areasOf(act: number) {
  const areas: { zone: string; from: number }[] = [];
  let from = 0;
  for (const phase of ACTS[act].phases) {
    const zone = phase.zone ?? ACTS[act].zone;
    if (areas.at(-1)?.zone !== zone) areas.push({ zone, from });
    from = phase.until * 60;
  }
  return areas;
}

/** The act's named monsters: its super uniques and quest uniques, at their seconds. */
const namedOf = (act: number) => ACTS[act].events.flatMap((e) => (e.type === 'superUnique' || e.type === 'unique' ? [{ at: e.at, name: e.name }] : []));

/** The share of an act boss's chests that hold `count` level-ups, probed through the game's own roll. */
function bossChestShare(count: number) {
  const steps = 1000;
  let hits = 0;
  for (let i = 0; i < steps; i++) if (chestLevelUps(0, true, (i + 0.5) / steps) === count) hits++;
  return hits / steps;
}

/** What share of a kill's experience a hero of `hero` keeps from a plain Normal monster of `monster`. */
function keeps(hero: number, monster: number) {
  const world = { difficulty: 'normal', player: { level: hero }, act: 0, time: 0 } as unknown as World;
  const e = { rank: 'normal', type: { level: monster }, xp: 1000 } as unknown as Enemy;
  return killExperience(world, e) / 1000;
}

/** Areas the acts walk with no elite packs of the field's (levels.txt MonUMin-MonUMax 0-0) on `on`, and not on `but`. */
function packless(on: Difficulty[], but: Difficulty[] = []) {
  const walked = new Set(ACTS.flatMap((_, i) => areasOf(i).map((a) => a.zone)));
  return Object.keys(MON_U).filter((zone) => walked.has(zone) && on.every((d) => areaPacks(zone, d) === 0) && (!but.length || but.some((d) => areaPacks(zone, d) > 0)));
}

// literal: src/game/stage.ts:628 Director.update, `1 + Math.floor(minute / 3)`: the monsters sent each second on top of
// the floor.
const BATCH = { first: 1, every: 3 };
// literal: src/game/stage.ts:138 DOOM_DOUBLING (10): the doomed act boss's damage taken doubles every this many seconds.
const DOOM_DOUBLING = 10;
// literal: src/game/Game.ts:681 AREA_CLOSE (60): the next area's border closes in on the hero within this many seconds.
const AREA_CLOSE = 60;
// literal: src/game/stage.ts:1220 championPack, `2 + Math.floor(simRandom() * 2)`: a champion pack is 2 or 3.
const CHAMPION_PACK = [2, 3];
// literal: src/game/upgrades.ts:1060 openChest, `25 + simRandom() * 25`: a chest's gold before Gold Find.
const CHEST_GOLD = [25, 50];
// literal: src/game/combat.ts:1415 and :1452 kill: an act boss's gold pile 200, any other unique's 50, before the
// difficulty's.
const BOSS_GOLD = { unique: 50, actBoss: 200 };
// literal: src/game/combat.ts:1485-1487 kill, `simRandom() < 0.02 * pay.drops` and `1 + Math.floor(simRandom() * 3)`: any
// other monster's few coins, before the difficulty's.
const COINS = [1, 3];
// literal: src/game/pickups.ts:738 dropGold, `5 + Math.floor(simRandom() * 11)`: a barrel's or container's gold.
const BARREL_GOLD = [5, 15];
// literal: src/game/stage.ts:43 PROPS (10): the barrels and urns kept scattered just off the screen.
const PROPS = 10;
// literal: src/game/shrines.ts:41-43 FIRST_SHRINE (20), SHRINE_EVERY ([55, 80]), MAX_SHRINES (2).
const SHRINE_TIMES = { first: 20, every: [55, 80], most: 2 };
// literal: src/game/shrines.ts:51 SHRINE_TIME (1/3) of shrines.txt's durations (96 s, the Experience Shrine's 144 s): 32
// and 48 seconds; :59 ARMOR_DEFENSE (+100% Defense, HOR-5089), :60 COMBAT (+2, +200%), shrines.txt's Skill Shrine Arg0
// (2) and Experience Shrine Arg0 (50). shrines.txt is the player's own (tools/extract-scenery.ts), so these can't be imported.
const SHRINE = { timed: 32, experienceTime: 48, armor: 100, combat: 200, skill: 2, experience: 50 };
// literal: src/game/shrines.ts:379 activate's Gem Shrine, `20 + 40 * (world.act + 1)`; :74 FIREBALLS (16); :78
// MONSTER_PACK (4); :389 explode's count from shrines.txt's Exploding Shrine Arg0 (5): 5 to 10.
const gemShrine = (act: number) => 20 + 40 * (act + 1);
const SHRINE_FIREBALLS = 16;
const SHRINE_CHAMPIONS = 4;
const SHRINE_POTIONS = [5, 10];
// literal: src/game/shrines.ts:324 rollType, weights max(1, 4 - rarity) over shrines.txt's rarity (Refilling 1; Armor,
// Combat, Skill and Fire 2; Experience, Gem, Monster and Exploding 3): 3, 2 and 1 of 15.
const SHRINE_WEIGHT = { common: 3, uncommon: 2, rare: 1, total: 15 };
// literal: src/game/Game.ts:547 ARRIVAL_HOLD (2.5): chests and level-ups carried into the next act wait this long.
const ARRIVAL_HOLD = 2.5;
// literal: src/game/upgrades.ts:979 rollLevelUp's rollChoices(build, 3, …): a level-up's hand.
const LEVEL_UP_CARDS = 3;
// literal: src/game/Game.ts:619 EXIT_CONFIRM_MS (5000): an endgame portal's second click goes through within this many
// seconds of the first; :621 EXIT_CONFIRM_CLICK, the words over it.
const EXIT_CONFIRM = 5;
const EXIT_CONFIRM_CLICK = 'Click again to enter';
/** Charsi's ranks (meta.ts POWER_UPS): Reroll, Skip and Banish alike, and Resurrect. */
const CHARSI = { cardRanks: POWER_UPS.rerolls.maxRank, resurrectRanks: POWER_UPS.resurrect.maxRank, potions: CHARSI_POTIONS };

/** The seconds of act `i` at which a champion pack comes: every CHAMPION_EVERY, unless another of its events is then. */
const championTimes = (i: number) => ACTS[i].events.filter((e) => e.type === 'champion').map((e) => e.at);
/** The CHAMPION_EVERY seconds of the acts that bring something else in a champion pack's place: Act I's 3:00. */
function championGaps() {
  const gaps: { act: number; at: number; who: string }[] = [];
  ACTS.forEach((act, i) => {
    for (let at = CHAMPION_EVERY; at < ACT_LENGTH; at += CHAMPION_EVERY) {
      if (championTimes(i).includes(at)) continue;
      const other = act.events.find((e) => e.at === at && (e.type === 'superUnique' || e.type === 'unique'));
      gaps.push({ act: i, at, who: other && 'name' in other ? other.name : '' });
    }
  });
  return gaps;
}

function sections(d: WikiData): Section[] {
  const normal = DIFFICULTY.normal;
  const nightmare = DIFFICULTY.nightmare;
  const hell = DIFFICULTY.hell;
  const minutes = ACT_LENGTH / 60;
  const throneWaves = ACTS[4].events.filter((e) => e.type === 'superUnique' && e.wave).length;
  const kit = kitFor('sorceress')!;
  const build = newBuild(kit);
  const className = (id: string) => {
    const c = d.classes.find((x) => x.id === id)!;
    return { en: c.name.en, ko: c.name.ko ?? c.name.en };
  };
  const byShare = (share: number) => Object.entries(POTION_LIFE).filter(([, s]) => s === share).map(([id]) => className(id));
  const packEvery = (diff: Difficulty) => Math.round(AREA_MONSTERS / areaPacks('Stony Field', diff));
  const packlessNormal = packless(['normal'], ['nightmare', 'hell']).map(name);
  const packlessAlways = packless(DIFFS).map(name);
  const champTimes = Array.from({ length: Math.ceil(ACT_LENGTH / CHAMPION_EVERY) - 1 }, (_, i) => clock((i + 1) * CHAMPION_EVERY));
  const andEn = (list: string[]) => list.join(', ').replace(/, ([^,]+)$/, ' and $1');
  const gaps = championGaps();
  const gapsEn = `at ${andEn(champTimes)}${gaps.map((g) => `, but ${ACT_NAME(g.act).en}’s ${clock(g.at)} brings ${name(g.who).en} instead`).join('')}`;
  const gapsKo = `${champTimes.join(', ')}에 나오며${gaps.map((g) => `, ${ACT_NAME(g.act).ko}의 ${clock(g.at)}에는 대신 ${name(g.who).ko}이(가) 나옵니다`).join('')}`;
  const uniqueMods = DIFFS.map((diff) => randomUniqueMods(diff).length);
  const [minMinions, maxMinions] = RANDOM_UNIQUE_MINIONS;
  const bossOdds = [1, 3, 5].map((count) => ({ count, share: bossChestShare(count) }));
  const containerChance = (CONTAINER_TC.gold + CONTAINER_TC.junk) / (CONTAINER_TC.noDrop + CONTAINER_TC.gold + CONTAINER_TC.junk);
  const antidote = RESIST_POTIONS.antidote;
  const shard1 = shardBand(1);
  const shard2 = shardBand(2);
  const shard6 = shardBand(6);
  const thiefHits = Math.ceil(1 / THIEF_HIT_CAP);
  const smithNames = Object.values(SMITHS)
    .sort((a, b) => a.act - b.act)
    .map((s) => name(s.name));
  const belts = ['Sash', 'Light Belt', 'Belt', 'Heavy Belt'];
  const minor = healingPotion('normal', 0);
  // The endgame's two other modes (HOR-8155, HOR-8111): each has its own page; this one points to them.
  const siege = name(SIEGE_NAME);
  const craft = name(CRAFT_NAME);
  // What the treasure thief pays in Charsi's essences (HOR-8313).
  const burning = name(TERROR_ESSENCE);
  const river = name('River of Flame');
  // An endgame portal's first click (HOR-8738).
  const enterAgain = line(EXIT_CONFIRM_CLICK, both(EXIT_CONFIRM_CLICK).ko ?? '다시 클릭하면 들어갑니다');

  return [
    {
      id: 'acts',
      title: line('The acts', '막'),
      rules: [
        line(
          `A run is five acts, from Act I to Act V. Each act runs <b>${minutes}</b> minutes of its own clock, then its boss comes.`,
          `한 판은 1막부터 5막까지 다섯 막입니다. 막마다 자체 시계로 <b>${minutes}</b>분이 흐른 뒤 막 우두머리가 나옵니다.`,
        ),
        line(
          `Each act walks Diablo II’s areas in order, about one a minute. Act V’s go by faster, and its last area, the Throne of Destruction, holds Baal’s <b>${throneWaves}</b> waves before him.`,
          `막마다 디아블로 II의 지역을 차례로 지나며, 대략 1분에 한 지역입니다. 5막의 지역은 더 빨리 지나가고, 마지막 지역인 파괴의 왕좌에서는 바알 앞에 그의 웨이브 <b>${throneWaves}</b>개가 나옵니다.`,
        ),
        line(
          `The act moves to its next area on its clock. The new area’s ground comes in beyond the screen’s edge all round. You are in it once you walk over its border, or once the border closes in on you, within <b>${AREA_CLOSE}</b> seconds at most.`,
          `막은 시계에 따라 다음 지역으로 넘어갑니다. 새 지역의 땅이 화면 가장자리 너머 사방에서 다가옵니다. 경계를 걸어서 넘거나, 경계가 다가와 나를 덮으면 그 지역에 들어선 것입니다. 경계는 최대 <b>${AREA_CLOSE}</b>초 안에 다가옵니다.`,
        ),
        line(
          `Until you are over the border, the area you are in keeps sending its own monsters.`,
          `경계를 넘기 전까지는 지금 있는 지역이 그 지역의 괴물을 계속 보냅니다.`,
        ),
        line(
          `Each area is lit as Diablo II lights it, and the light changes as you cross a border. Act IV dims from the Outer Steppes to the City of the Damned, and Act V is greyer than the acts before it. The dungeons, black past the lights in Diablo II, are lit at <b>${Math.round((DUNGEON_FLOOR / 255) * 100)}%</b>.`,
          `지역마다 디아블로 II처럼 빛이 다르며, 경계를 넘으면 빛도 바뀝니다. 4막은 평원 외곽에서 저주받은 자들의 도시로 갈수록 어두워지고, 5막은 앞의 막들보다 잿빛입니다. 디아블로 II에서는 빛이 닿지 않으면 캄캄한 던전도 <b>${Math.round((DUNGEON_FLOOR / 255) * 100)}%</b> 밝기로 보입니다.`,
        ),
        line(
          `Outdoors, the light turns through Diablo II's day: a white day, a mauve dusk, a blue night and an orange dawn, about <b>25</b> minutes a day, each run starting at its own time of day. Nights are lighter than Diablo II's, never below <b>${Math.round((NIGHT_FLOOR / 255) * 100)}%</b>, so a horde stays in sight. Dungeons and Act IV keep their own light.`,
          `야외의 빛은 디아블로 II의 하루를 따라 바뀝니다: 하얀 낮, 연보랏빛 해 질 녘, 푸른 밤, 주황빛 새벽이 하루 약 <b>25</b>분에 걸쳐 이어지며, 판마다 하루의 다른 때에서 시작합니다. 밤은 디아블로 II보다 밝아 <b>${Math.round((NIGHT_FLOOR / 255) * 100)}%</b> 아래로 어두워지지 않으므로 무리가 계속 보입니다. 던전과 4막은 원래 빛을 그대로 유지합니다.`,
        ),
        line(
          `Braziers and torches light the floor around them, a shrine lights up as you use it, and every unique monster carries a light, as do a few others like Fallen Shamans.`,
          `화로와 횃불이 주변 바닥을 밝히고, 신단은 사용할 때 빛나며, 모든 고유 괴물과 몰락자 영매 같은 몇몇 괴물이 빛을 지니고 다닙니다.`,
        ),
        line(
          `The field is heard from where each sound comes: monsters, missiles and objects from the left or the right, and fainter farther off. Braziers and torches crackle as you pass, swarms hum as they come near, and monsters call out now and then as they start to walk, as in Diablo II.`,
          `디아블로 II처럼 소리는 저마다 나는 자리에서 들립니다: 괴물, 투사체, 사물의 소리가 왼쪽이나 오른쪽에서 들리고 멀수록 작아집니다. 화로와 횃불 곁을 지나가면 불이 타닥거리고, 벌레 떼는 가까이 오면 윙윙거리며, 괴물은 걷기 시작할 때 이따금 소리를 냅니다.`,
        ),
        line(
          `Each area plays its own Diablo II music, as Diablo II does: the Catacombs the monastery’s, Kurast its own, the Durance of Hate the sewers’, Act V’s ice caves and the Worldstone Keep theirs. Outdoors, from dusk to dawn, the wind and birds give way to the night’s crickets and howls.`,
          `디아블로 II처럼 지역마다 고유 음악이 흐릅니다: 지하 묘지에서는 수도원 음악이, 쿠라스트에서는 쿠라스트 음악이, 증오의 억류지에서는 하수도 음악이, 5막의 얼음 동굴과 세계석 성채에서는 각자의 음악이 나옵니다. 야외에서는 해 질 녘부터 새벽까지 바람과 새 소리 대신 밤의 귀뚜라미 소리와 울부짖음이 들립니다.`,
        ),
        line(
          `Your footsteps sound of the ground under you, as in Diablo II: dirt, stone, sand, snow or wood, light for the Sorceress, Necromancer, Assassin and Druid, medium for the Amazon and Paladin, heavy for the Barbarian.`,
          `디아블로 II처럼 발소리는 발밑의 땅에 따라 흙, 돌, 모래, 눈, 나무 소리가 나며, 원소술사, 강령술사, 암살자, 드루이드는 가볍게, 아마존과 성기사는 보통으로, 야만용사는 묵직하게 들립니다.`,
        ),
        line(
          `Diablo II's camps, cottages, huts and ruins stand with their own objects: the Fallen's torches and flies, the burning cottage's fires, Kurast's torches and baskets, Act IV's braziers, and Act V's fires and swinging heads. Their fires light the floor, and their chests, urns and bodies open as any other.`,
          `디아블로 II의 야영지, 오두막, 움막, 폐허에는 그곳의 사물이 놓여 있습니다: 몰락자의 횃불과 파리 떼, 불타는 오두막의 불길, 쿠라스트의 횃불과 바구니, 4막의 화로, 5막의 불길과 흔들리는 머리. 그 불길은 바닥을 밝히고, 그 안의 상자, 항아리, 시체는 다른 것처럼 열립니다.`,
        ),
        line(
          `In the wilds of Acts I, II and V, the tree stands and stones block your way, as in Diablo II. The Dark Wood always leaves a way through.`,
          `1막, 2막, 5막의 야외에서는 디아블로 II처럼 나무숲과 돌이 길을 막습니다. 어둠숲에는 언제나 지나갈 길이 남습니다.`,
        ),
        line(
          `The act’s clock stands still while the level-up cards, a smith’s window or a menu is open.`,
          `레벨 업 카드, 대장장이 창, 메뉴가 열려 있는 동안에는 막의 시계가 멈춥니다.`,
        ),
        line(
          `The control panel’s stamina bar shows the act’s clock: it runs down over the act, and the boss comes when it runs out.`,
          `조작 패널의 지구력 게이지가 막의 시계를 보여 줍니다. 게이지는 막이 진행되며 줄어들고, 다 떨어지면 막 우두머리가 나옵니다.`,
        ),
        line(
          `Each act’s super uniques and quest uniques come at set times, about where Diablo II keeps them, each under a banner such as “Corpsefire approaches”. The table below lists them.`,
          `막마다 특수 고유 괴물과 퀘스트 고유 괴물이 디아블로 II에서 있던 곳과 비슷한 시점에 정해진 시간에 나오며, “불타는 시체 접근”처럼 알림이 뜹니다. 아래 표에 있습니다.`,
        ),
        line(
          `Each act also sends rings of monsters that close in from every side, and flocks that fly straight through, at set times.`,
          `막마다 정해진 시간에 사방에서 조여 오는 괴물의 원진과, 똑바로 가로질러 날아가는 떼도 나옵니다.`,
        ),
        line(
          `In Act I, Griswold drops Wirt’s Leg, but never in a Terror tier. If you carry the leg in your inventory, his fall opens a red portal to the Secret Cow Level instead, and the leg is used up as you walk in. A portal you leave unused costs nothing. With a leg in your stash, or lying on the floor, he drops nothing.`,
          `1막에서 그리스월드는 워트의 의족을 떨어뜨리지만, 공포 영역 단계에서는 떨어뜨리지 않습니다. 인벤토리에 의족을 가지고 있으면 그가 쓰러진 자리에 대신 비밀의 젖소방으로 가는 붉은 차원문이 열리고, 그 안으로 들어갈 때 의족이 사라집니다. 들어가지 않은 차원문은 의족을 소모하지 않습니다. 의족이 보관함에 있거나 바닥에 놓여 있으면 아무것도 떨어뜨리지 않습니다.`,
        ),
        line(
          `The Secret Cow Level lasts <b>${clock(FARM_LENGTH)}</b> at most. The Cow King steps out at <b>${clock(COW_KING_AT)}</b>, and his death opens the portal back. Act I’s clock stands still meanwhile, and the portal back leads to Act I where you left it.`,
          `비밀의 젖소방은 최대 <b>${clock(FARM_LENGTH)}</b> 동안 이어집니다. 카우킹은 <b>${clock(COW_KING_AT)}</b>에 나오며, 그가 죽으면 돌아가는 차원문이 열립니다. 그동안 1막의 시계는 멈추고, 돌아가는 차원문은 떠났던 자리의 1막으로 이어집니다.`,
        ),
        line(
          `Cain’s quest in Act I can open a portal to Tristram, a side area of <b>${clock(TRISTRAM_LENGTH)}</b> at most. Act I’s clock stands still there too.`,
          `1막의 케인 퀘스트로 트리스트럼으로 가는 차원문이 열릴 수 있습니다. 트리스트럼은 최대 <b>${clock(TRISTRAM_LENGTH)}</b> 동안 머무는 곁가지 지역이며, 그곳에서도 1막의 시계는 멈춥니다.`,
        ),
        line(
          `Gear you leave on Act I’s floor as you go into Tristram or the Secret Cow Level still lies where it fell when you come back.`,
          `트리스트럼이나 비밀의 젖소방으로 들어갈 때 1막 바닥에 남긴 장비는 돌아왔을 때도 떨어진 자리에 그대로 있습니다.`,
        ),
        line(
          `A Terror tier plays one act, and its clock follows the tier’s waves instead: see <a href="@wiki/terror/">Terror tiers</a>.`,
          `공포 영역 단계는 한 막을 플레이하며, 막의 시계는 대신 단계의 웨이브를 따릅니다. <a href="@wiki/terror/">공포 영역 단계</a>를 보십시오.`,
        ),
        line(
          `${siege.en} plays act after act, its tier climbing with its own clock (<a href="@wiki/the-siege/">${siege.en}</a>). ${craft.en}, Charsi’s run, plays waves on the ${river.en} (<a href="@wiki/tools-of-the-trade/">${craft.en}</a>).`,
          `${siege.ko}은 막을 차례로 이어 가며, 단계가 판의 시계에 따라 오릅니다(<a href="@wiki/the-siege/">${siege.ko}</a>). 찰시의 판인 ${craft.ko}는 ${river.ko}에서 웨이브를 치릅니다(<a href="@wiki/tools-of-the-trade/">${craft.ko}</a>).`,
        ),
      ],
      tables: [
        {
          head: [line('Act', '막'), line('Name', '이름'), line('Areas, from', '지역과 시작 시간'), line('Boss', '우두머리')],
          rows: ACTS.map((act, i) => [
            ACT_NAME(i),
            name(act.name),
            join(areasOf(i).map((a) => ({ en: `${name(a.zone).en} ${clock(a.from)}`, ko: `${name(a.zone).ko} ${clock(a.from)}` }))),
            name(act.boss.name),
          ]),
        },
        {
          head: [line('Act', '막'), line('Time', '시간'), line('Who comes', '등장')],
          rows: ACTS.flatMap((_, i) => namedOf(i).map((e) => [ACT_NAME(i), clock(e.at), name(e.name)])),
        },
      ],
    },
    {
      id: 'boss',
      title: line('The act boss and the act’s end', '막 우두머리와 막의 끝'),
      rules: [
        line(
          `At <b>${clock(ACT_LENGTH)}</b> the act boss comes, under a banner such as “Andariel has come”. While he stands, the field lulls: it is kept at <b>${OPENING}</b> monsters, with none more on top each second.`,
          `<b>${clock(ACT_LENGTH)}</b>에 “안다리엘 등장” 같은 알림과 함께 막 우두머리가 나옵니다. 그가 살아 있는 동안 필드가 잠잠해집니다. 괴물은 <b>${OPENING}</b>마리로 유지되고, 매초 더 나오는 괴물은 없습니다.`,
        ),
        line(
          `He fights at full strength for a while, then a banner says he weakens and he wears Amplify Damage’s mark. From then the damage he takes doubles every <b>${DOOM_DOUBLING}</b> seconds, and his life ebbs away on its own, slowly at first, until he falls. No build is stuck on him.`,
          `그는 한동안 온전한 힘으로 싸우다가, 약화되었다는 알림과 함께 피해 증폭의 표시를 띱니다. 그때부터 그가 받는 피해가 <b>${DOOM_DOUBLING}</b>초마다 두 배가 되고, 생명력이 처음엔 천천히, 저절로 줄어들어 결국 쓰러집니다. 어떤 빌드도 그에게 막히지 않습니다.`,
        ),
        line(
          `In a Terror tier’s Pandemonium level, its uber comes in the act boss’s place and never weakens (<a href="@wiki/ubers/#pandemonium">The ubers</a>).`,
          `공포 영역 단계의 판데모니움 지역에서는 막 우두머리 자리에 그 지역의 우버 보스가 나오며, 약화되지 않습니다(<a href="@wiki/ubers/#pandemonium">우버 보스</a>).`,
        ),
        line(
          `On Nightmare and Hell he weakens <b>${CONTINUED_BOSS.grace}</b> seconds later than the table says, and falls <b>${CONTINUED_BOSS.grace}</b> seconds later.`,
          `악몽과 지옥에서는 표보다 <b>${CONTINUED_BOSS.grace}</b>초 늦게 약화되고, <b>${CONTINUED_BOSS.grace}</b>초 늦게 쓰러집니다.`,
        ),
        line(
          `On Nightmare and Hell an act boss has <b>${CONTINUED_BOSS.life}×</b> his life. Every run there is your banked hero’s, gone on past Baal or started from the waypoint.`,
          `악몽과 지옥에서 막 우두머리의 생명력은 <b>${CONTINUED_BOSS.life}배</b>입니다. 그곳의 모든 판은 바알을 넘어 이어 하든 웨이포인트에서 시작하든 보관된 영웅의 판입니다.`,
        ),
        line(
          `Where your class has Nightmare or Hell open but no banked hero (an older save, say), a new hero at level 1 plays there: that hero’s act bosses have <b>${FRESH_HARD_BOSS.life}×</b> their life and keep the table’s times (<a href="@wiki/difficulties/#what-changes">Difficulties</a>).`,
          `직업이 악몽이나 지옥을 열었지만 보관된 영웅이 없으면(예전 저장 데이터 등) 그곳에서는 레벨 1 새 영웅으로 플레이합니다. 그 판의 막 우두머리는 생명력이 <b>${FRESH_HARD_BOSS.life}배</b>이고, 표의 시간대로 약화되고 쓰러집니다(<a href="@wiki/difficulties/#what-changes">난이도</a>).`,
        ),
        line(
          `On Nightmare and Hell, act bosses, super uniques and quest uniques rise to meet your level, as Diablo II: Resurrected’s Terror Zones do: your level + <b>${TERROR_ZONE.lead}</b>, up to <b>${TERROR_ZONE.cap.nightmare}</b> on Nightmare and <b>${TERROR_ZONE.cap.hell}</b> in Hell, never below their own. Their life, damage, experience and drops go by that level. Their Enchanted bursts stay at their own (<a href="@wiki/monsters/#mods">Monsters</a>).`,
          `악몽과 지옥에서는 막 우두머리, 특수 고유 괴물, 퀘스트 고유 괴물이 디아블로 II: 레저렉션의 공포의 영역처럼 내 레벨에 맞춰 올라옵니다. 내 레벨 + <b>${TERROR_ZONE.lead}</b>이며, 악몽에서 최대 <b>${TERROR_ZONE.cap.nightmare}</b>, 지옥에서 최대 <b>${TERROR_ZONE.cap.hell}</b>이고, 자기 레벨보다 낮아지지는 않습니다. 생명력, 피해, 경험치, 드롭이 그 레벨을 따릅니다. 원소 강화의 폭발은 자기 레벨을 따릅니다(<a href="@wiki/monsters/#mods">괴물</a>).`,
        ),
        line(
          `On Normal a super unique or quest unique rises only to your level, up to <b>${TERROR_ZONE.cap.normal}</b>, and an act boss keeps his own.`,
          `보통 난이도에서는 특수 고유 괴물과 퀘스트 고유 괴물이 내 레벨까지만, 최대 <b>${TERROR_ZONE.cap.normal}</b>까지 오르고, 막 우두머리는 자기 레벨을 유지합니다.`,
        ),
        line(
          `When he falls, the rest of the field falls with him, in a wave out from his body over about <b>${WAVE_SECONDS}</b> seconds. Each leaves its experience gem, but no item, gold or chest. Their missiles vanish, and nothing left on you (a poison, a burn) can kill you now.`,
          `그가 쓰러지면 남은 필드의 괴물도 그의 몸에서 퍼져 나가는 물결처럼 약 <b>${WAVE_SECONDS}</b>초에 걸쳐 함께 쓰러집니다. 저마다 경험치 보석을 남기지만 아이템, 골드, 상자는 남기지 않습니다. 날아오던 투사체는 사라지며, 남아 있는 독이나 화상도 이제 나를 죽이지 못합니다.`,
        ),
        line(
          `Nothing more comes until the next act.`,
          `다음 막까지 더는 아무것도 나오지 않습니다.`,
        ),
        line(
          `D2’s red portal opens <b>${PORTAL_DELAY}</b> seconds after he falls, a few strides away on the side away from his loot. It takes no one for its first <b>${PORTAL_OPENING}</b> seconds.`,
          `그가 쓰러지고 <b>${PORTAL_DELAY}</b>초 뒤, 전리품 반대쪽으로 몇 걸음 떨어진 곳에 디아블로 II의 붉은 차원문이 열립니다. 열리고 처음 <b>${PORTAL_OPENING}</b>초 동안은 들어갈 수 없습니다.`,
        ),
        line(
          `As it opens, the act’s experience gems and gold fly to you from wherever they lie, and its uber keys, organs and essences with them. Each is picked up as if you walked onto it, into its count beside the keys, which always has room. One you dropped yourself stays.`,
          `차원문이 열리면 막의 경험치 보석과 골드가 어디에 있든 나에게 날아오고, 우버 열쇠, 장기, 정수도 함께 날아옵니다. 각각은 걸어가서 주운 것처럼 주워져 열쇠 옆의 개수로 들어가며, 그곳은 언제나 자리가 있습니다. 직접 버린 것은 그대로 남습니다.`,
        ),
        line(
          `The rest of the floor’s gear flies to the ground around you too, in rows clear of the portal, and lands there: walk onto what you want to pick it up. Unopened chests open by themselves instead of landing there. What you dropped yourself and what the loot filter hides stay where they lie; a piece you pick up or the filter sells frees its spot for the next, and past the near spots more land further out. With PULL LOOT off in Game Options the gear stays where it fell, and with AUTO OPEN CHESTS off the chests stay too.`,
          `바닥의 나머지 장비도 내 주변 땅으로 날아와, 차원문을 피해 줄지어 떨어집니다. 원하는 것 위로 걸어가면 줍습니다. 열지 않은 상자는 거기 떨어지는 대신 저절로 열립니다. 직접 버린 것과 전리품 필터가 숨긴 것은 그 자리에 남습니다. 주웠거나 필터가 판매한 물건의 자리는 다음 물건이 쓰며, 가까운 자리가 다 차면 더 먼 곳으로 떨어집니다. 게임 설정에서 아이템 끌어오기를 끄면 장비는 떨어진 자리에 남고, 상자 자동 열기를 끄면 상자도 그 자리에 남습니다.`,
        ),
        line(
          `The portal takes you through when you click or tap it, or press the pad’s interact button: you walk to it and go in. Standing still anywhere in it <b>${PORTAL_DWELL}</b> ${PORTAL_DWELL === 1 ? 'second' : 'seconds'} takes you too, its fill shown round its foot. Walking through it doesn’t, so a click for the loot beside it doesn’t end the act. The first time in a session you walk in and out again, the game says how: “${PORTAL_HINT.keys}”.`,
          `차원문을 클릭하거나 탭하거나 패드의 상호작용 버튼을 누르면 그쪽으로 걸어가 들어갑니다. 차원문 안 어디에든 <b>${PORTAL_DWELL}</b>초 가만히 서 있어도 들어가며, 그 시간이 차원문 아래에 차오르는 것으로 보입니다. 걸어서 지나가기만 해서는 들어가지 않으므로, 옆의 전리품을 클릭해도 막이 끝나지 않습니다. 한 세션에서 처음으로 걸어 들어갔다 나오면 게임이 방법을 알려 줍니다. “${both(PORTAL_HINT.keys).ko ?? PORTAL_HINT.keys}”.`,
        ),
        line(
          `The portal waits for you. After <b>${PORTAL_BACKSTOP}</b> seconds it takes you anyway: the stamina bar runs down meanwhile, and its last <b>${PORTAL_COUNTDOWN}</b> seconds are counted down.`,
          `차원문은 나를 기다립니다. <b>${PORTAL_BACKSTOP}</b>초가 지나면 그래도 나를 데려갑니다. 그동안 지구력 게이지가 줄어들고, 마지막 <b>${PORTAL_COUNTDOWN}</b>초는 숫자로 셉니다.`,
        ),
        line(
          `Every endgame mode ends a level the same way, with a row of portals in place of the red one: the blue Town Portal, always the nearest, home to the camp with everything you carry, and red ones on, each named over it. In ${siege.en} an act boss’s fall opens <b>${SIEGE_DOORS + 1}</b>, and no smith comes, but in Softcore a stash chest stands by them; a Terror tier’s boss opens the next tier’s and the replay’s, its smith beside them (<a href="@wiki/terror/#climb">Terror</a>); ${craft.en}’s Smith a “Craft Again”. Only a click, a tap or the pad’s interact takes one, never standing in it, and none takes you on its own (<a href="@wiki/the-siege/#doors">${siege.en}</a>). A first click puts “${enterAgain.en}” over the portal, and a second within <b>${EXIT_CONFIRM}</b> seconds goes through. The pad’s interact takes the nearest at once. A click on loot lying by a portal picks up the loot.`,
          `모든 엔드게임 모드는 붉은 차원문 대신 한 줄로 선 차원문들로 레벨을 똑같이 끝냅니다. 언제나 가장 가까운 파란 마을 차원문은 가진 것을 모두 가지고 야영지로, 붉은 차원문들은 각자 위에 이름이 붙은 채 다음으로 데려갑니다. ${siege.ko}에서는 막 우두머리가 쓰러지면 <b>${SIEGE_DOORS + 1}</b>개가 열리고 대장장이는 오지 않지만, 소프트코어에서는 그 곁에 보관함 상자가 섭니다. 공포 영역 단계의 우두머리는 다음 단계와 다시 하기 차원문을 열고 그 곁에 대장장이가 섭니다(<a href="@wiki/terror/#climb">공포 영역</a>). ${craft.ko}의 대장장이는 “다시 제작”을 엽니다. 차원문은 클릭, 탭, 패드의 상호작용으로만 타며, 안에 서 있어도 들어가지 않고, 저절로 나를 데려가지도 않습니다(<a href="@wiki/the-siege/#doors">${siege.ko}</a>). 첫 클릭에는 차원문 위에 “${enterAgain.ko}”가 나오고, <b>${EXIT_CONFIRM}</b>초 안에 한 번 더 클릭하면 들어갑니다. 패드의 상호작용은 가장 가까운 차원문을 바로 탑니다. 차원문 곁에 놓인 전리품을 클릭하면 그 전리품을 줍습니다.`,
        ),
        line(
          `Through it, the chests still on the floor come with you and open in the next act, <b>${ARRIVAL_HOLD}</b> seconds in, and any key, organ or essence not yet in your hands is picked up. Other gear left on the floor stays behind with the act.`,
          `차원문을 지나면 바닥에 남은 상자도 함께 가서 다음 막이 시작되고 <b>${ARRIVAL_HOLD}</b>초 뒤에 열리며, 아직 줍지 않은 열쇠, 장기, 정수도 주워집니다. 바닥에 남은 다른 장비는 막과 함께 남습니다.`,
        ),
        line(
          `The act’s blacksmith stands by the portal: ${join(smithNames, ', ', ', ').en.replace(/, ([^,]+)$/, ' or $1')}, one an act. Walk up to the smith, or click on the smith, to open the trade window: gear to buy, the gamble, selling and the stash. The run is held while it’s open. Closing it leaves you where you stand, even in the portal: it takes you once you have moved. Walking up while you hold Alt to show items (the left trigger on a controller) leaves it shut, so you can pick up the loot at the smith’s feet. A click on loot lying over the smith picks up the loot.`,
          `차원문 옆에는 막의 대장장이(${join(smithNames).ko})가 막마다 한 명씩 서 있습니다. 다가가거나 클릭하면 거래 창이 열립니다. 장비 구매, 도박, 판매, 보관함을 이용할 수 있으며, 창이 열려 있는 동안 판은 멈춥니다. 창을 닫으면 차원문 안이라도 선 자리에 그대로 있으며, 한 번 움직인 뒤에야 차원문이 나를 데려갑니다. 아이템을 보려고 Alt 키(컨트롤러에서는 왼쪽 트리거)를 누른 채 다가가면 창이 열리지 않아 대장장이 발밑의 전리품을 주울 수 있습니다. 대장장이 위에 놓인 전리품을 클릭하면 그 전리품을 줍습니다.`,
        ),
        line(
          `While your mercenary is dead, the trade window has a Resurrect line for him.`,
          `용병이 죽어 있으면 대장장이 창에 그를 되살리는 부활 항목이 있습니다.`,
        ),
      ],
      tables: [
        {
          head: [line('Difficulty', '난이도'), line('Weakens after he comes', '등장 후 약화'), line('Falls by, after he comes', '등장 후 쓰러지는 시점')],
          rows: DIFFS.map((diff) => [DIFF_NAME[diff], clock(DIFFICULTY[diff].doomGrace), clock(DIFFICULTY[diff].doomEnd)]),
        },
      ],
    },
    {
      id: 'baal',
      title: line('Baal, and on', '바알, 그리고 그 너머'),
      rules: [
        line(
          `Baal’s death counts as he falls: the next difficulty opens for your class, and your hero is banked as you stand. A death before you go into his portal loses none of it.`,
          `바알을 쓰러뜨리는 순간 승리가 기록됩니다. 그 직업의 다음 난이도가 열리고, 영웅은 그 자리의 모습 그대로 저장됩니다. 그의 차원문에 들어가기 전에 죽어도 아무것도 잃지 않습니다.`,
        ),
        line(
          `His portal leads to Harrogath. Loot at your own pace, then go in as through an act’s portal: the floor’s gold comes with you, its keys, organs and essences are picked up, and its unopened chests open into your haul. Other gear left on the floor stays there.`,
          `그의 차원문은 하로가스로 이어집니다. 원하는 만큼 전리품을 챙긴 뒤 막의 차원문처럼 들어가십시오. 바닥의 골드는 함께 가고, 열쇠, 장기, 정수는 주워지며, 열지 않은 상자는 전리품으로 열립니다. 바닥에 남은 다른 장비는 그 자리에 남습니다.`,
        ),
        line(
          `Larzuk stands by Baal’s portal, as each act’s smith stands by that act’s portal, so a full inventory can be sold or stashed before his screen.`,
          `막마다 대장장이가 차원문 옆에 있듯이 바알의 차원문 옆에는 라주크가 있어, 결과 화면 전에 가득 찬 인벤토리를 팔거나 보관할 수 있습니다.`,
        ),
        line(
          `His screen, “Baal has been slain”, offers CONTINUE TO NIGHTMARE (or HELL), CHARSI’S WARES and END THE RUN. After Hell’s Baal there is no CONTINUE. Charsi’s window holds the run, and the gold it has found so far is banked for you to spend.`,
          `결과 화면 “${(both('Baal has been slain').ko ?? 'Baal has been slain').replace(/\.$/, '')}”에서 악몽(또는 지옥)으로 계속, 찰시의 물품, 실행 종료를 고를 수 있습니다. 지옥의 바알 뒤에는 계속이 없습니다. 찰시의 창이 열려 있는 동안 판은 멈추며, 지금까지 얻은 골드가 보관되어 쓸 수 있습니다.`,
        ),
        line(
          `Continued, the same hero goes into the next difficulty’s Act I with the same level, build, gear, belt and inventory, and <b>${SLOTS_PER_DIFFICULTY}</b> more skill and <b>${SLOTS_PER_DIFFICULTY}</b> more passive slots, offered at once as cards of new skills and passives.`,
          `계속하면 같은 영웅이 레벨, 빌드, 장비, 벨트, 인벤토리를 그대로 가지고 다음 난이도의 1막으로 들어가며, 기술 칸 <b>${SLOTS_PER_DIFFICULTY}</b>개와 지속 효과 칸 <b>${SLOTS_PER_DIFFICULTY}</b>개가 늘어나 곧바로 새 기술과 지속 효과 카드로 제시됩니다.`,
        ),
        line(
          `The cards you banished come back on the new difficulty, all but an evolution banished in Akara’s re-draft, which waits for your next re-draft. The rerolls, skips and banishes you have left stay as they are.`,
          `제외했던 카드는 새 난이도에서 다시 나옵니다. 다만 아카라의 다시 뽑기에서 제외한 진화는 다음 다시 뽑기까지 나오지 않습니다. 남은 리롤, 스킵, 제외 횟수는 그대로입니다.`,
        ),
        line(
          `On Nightmare and Hell the run’s time and its best time count from its start on that difficulty.`,
          `악몽과 지옥에서 판의 시간과 최고 기록은 그 난이도에서 시작한 때부터 셉니다.`,
        ),
        line(
          `Hell’s Baal has no difficulty past him: his death opens the <a href="@wiki/terror/">Terror tiers</a> and <a href="@wiki/the-siege/">${siege.en}</a> for your class.`,
          `지옥의 바알 뒤에는 더 높은 난이도가 없습니다. 그를 처치하면 그 직업의 <a href="@wiki/terror/">공포 영역 단계</a>와 <a href="@wiki/the-siege/">${siege.ko}</a>이 열립니다.`,
        ),
      ],
    },
    {
      id: 'field',
      title: line('The field', '필드'),
      rules: [
        line(
          `Monsters come in just out of sight, each a pick of the area’s monsters with its Diablo II party: a Fallen Shaman brings his Fallen.`,
          `괴물은 시야 바로 밖에서 들어오며, 지역의 괴물 중 하나가 디아블로 II의 무리와 함께 나옵니다. 타락한 주술사는 타락자들을 데리고 옵니다.`,
        ),
        line(
          `The field is kept topped up to a floor of monsters, which climbs over each act. On top of it, about <b>${BATCH.first}</b> more monster comes each second, and <b>${BATCH.first + 1}</b> from <b>${clock(BATCH.every * 60)}</b> of the act.`,
          `필드는 막이 진행되며 늘어나는 최소 괴물 수까지 채워집니다. 그 위에 매초 약 <b>${BATCH.first}</b>마리가 더 나오며, 막의 <b>${clock(BATCH.every * 60)}</b>부터는 <b>${BATCH.first + 1}</b>마리입니다.`,
        ),
        line(
          `Each act opens thicker than the last. The table below gives each act’s floor as it opens and at <b>${clock(PEAK_MINUTE * 60)}</b>, where it stops climbing.`,
          `막마다 앞 막보다 더 많은 괴물로 시작합니다. 아래 표는 막마다 시작할 때와, 더 늘지 않는 <b>${clock(PEAK_MINUTE * 60)}</b>의 최소 괴물 수입니다.`,
        ),
        line(
          `Act I’s first minute on Normal is gentle: <b>${FIRST_FLOOR}</b> monsters, nothing more sent each second for <b>${GENTLE}</b> seconds, and nothing that fights from afar for <b>${RANGED_FROM}</b> seconds, then at most <b>${FIRST_RANGED}</b>. Both climb to the act’s own by <b>${clock(2 * GENTLE)}</b>.`,
          `보통 난이도 1막의 첫 1분은 순합니다. 괴물은 <b>${FIRST_FLOOR}</b>마리, <b>${GENTLE}</b>초 동안 매초 더 보내지 않으며, <b>${RANGED_FROM}</b>초 동안 멀리서 싸우는 괴물이 없고 그 뒤로 최대 <b>${FIRST_RANGED}</b>마리입니다. 둘 다 <b>${clock(2 * GENTLE)}</b>까지 막의 원래 수치로 늘어납니다.`,
        ),
        line(
          `Every Nightmare and Hell run skips that gentle minute, and its acts open no thinner than Act ${ACTS[CONTINUED_FROM].numeral}.`,
          `악몽과 지옥의 모든 판은 순한 첫 1분이 없으며, 막이 ${CONTINUED_FROM + 1}막보다 적은 괴물로 시작하지 않습니다.`,
        ),
        line(
          `Monsters that fight from afar may be at most <b>${pct(RANGED_SHARE)}</b> of the floor, or <b>${RANGED_FLOOR}</b> if that is more. Past that, the next pick walks up to you instead. Elites and the acts’ rings come all the same.`,
          `멀리서 싸우는 괴물은 최소 괴물 수의 <b>${pct(RANGED_SHARE)}</b>까지만, 그것이 <b>${RANGED_FLOOR}</b>마리보다 적으면 <b>${RANGED_FLOOR}</b>마리까지만 나올 수 있습니다. 그 이상이면 다음 괴물은 걸어서 다가오는 괴물로 나옵니다. 정예와 막의 원진은 상관없이 나옵니다.`,
        ),
        line(
          `Once the act boss has come, and while a Chaos Sanctuary seal boss stands, the field lulls: it is kept at <b>${OPENING}</b>, and nothing more is sent each second.`,
          `막 우두머리가 나온 뒤와 혼돈의 성역 봉인 우두머리가 살아 있는 동안 필드가 잠잠해집니다. 괴물은 <b>${OPENING}</b>마리로 유지되고, 매초 더 보내지 않습니다.`,
        ),
        line(
          `Monsters come in at the same distance on every screen, whatever its shape. A wider screen brings them in just past its own edge, so none appears in sight.`,
          `괴물은 화면 비율과 상관없이 같은 거리에서 들어옵니다. 더 넓은 화면에서는 그 화면 가장자리 바로 밖에서 들어오므로 눈앞에서 나타나지 않습니다.`,
        ),
        line(
          `A monster you leave <b>${LEFT_BEHIND}</b> field radii behind comes back in just out of sight at a random point round you. Barrels and urns and flocks left behind are dropped instead.`,
          `필드 반경의 <b>${LEFT_BEHIND}</b>배 뒤에 남겨진 괴물은 내 주위 무작위 지점의 시야 바로 밖에서 다시 들어옵니다. 남겨진 통과 항아리, 떼는 대신 사라집니다.`,
        ),
        line(
          `A Terror tier’s field comes in nine waves of a set count instead, with no floor: see <a href="@wiki/terror/">Terror tiers</a>.`,
          `공포 영역 단계의 필드는 최소 괴물 수 대신 정해진 수의 웨이브 아홉 개로 나옵니다. <a href="@wiki/terror/">공포 영역 단계</a>를 보십시오.`,
        ),
      ],
    },
    {
      id: 'weather',
      title: line('Rain and snow', '비와 눈'),
      rules: [
        line(
          `It rains where Diablo II rains: the camp, Act I’s wilderness from the Blood Moor to Tamoe Highland, Tristram, the Secret Cow Level, and Act III from the Spider Forest to Travincal.`,
          `디아블로 II에서 비가 오는 곳에 비가 옵니다: 야영지, 핏빛 황무지부터 타모 고원까지의 1막 야생, 트리스트럼, 비밀의 젖소방, 그리고 거미 숲부터 트라빈칼까지의 3막.`,
        ),
        line(
          `It snows over Act V’s Bloody Foothills, Frigid Highlands, Arreat Plateau and Frozen Tundra, and a blizzard never stops on the Arreat Summit and in Nihlathak’s Temple. One storm in four rains instead in the first three.`,
          `5막의 핏빛 언덕, 혹한의 고산지, 아리앗 고원, 얼어붙은 동토에는 눈이 오며, 아리앗 정상과 니흘라탁의 사원에는 눈보라가 그치지 않습니다. 앞의 세 곳에서는 폭풍 네 번 중 한 번은 대신 비가 옵니다.`,
        ),
        line(
          `Storms come and go as in Diablo II: clear for <b>5-10</b> minutes, then rain for <b>2-4</b> minutes, or <b>6-8</b> in Acts III and V. The first comes as you first reach a place where it rains, and a storm waits for you while you are somewhere dry.`,
          `폭풍은 디아블로 II처럼 오고 갑니다: <b>5-10</b>분 동안 맑다가 <b>2-4</b>분 동안 비가 오며, 3막과 5막에서는 <b>6-8</b>분입니다. 첫 폭풍은 비가 오는 곳에 처음 갔을 때 오며, 비가 오지 않는 곳에 있는 동안 폭풍은 기다립니다.`,
        ),
        line(
          `Rain is heard as it falls, louder as a storm builds. Snow is silent. VIDEO OPTIONS’ WEATHER turns them off. Weather only changes how the field looks.`,
          `비는 내리는 소리가 들리며 폭풍이 거세질수록 커집니다. 눈은 소리가 없습니다. 비디오 설정의 날씨로 끕니다. 날씨는 필드의 모습만 바꿉니다.`,
        ),
      ],
    },
    {
      id: 'elites',
      title: line('Elites', '정예'),
      rules: [
        line(
          `Every <b>${CHAMPION_EVERY}</b> seconds of an act, a champion pack of the area’s monsters comes: ${gapsEn}. The last of it to fall drops a chest.`,
          `막에서 <b>${CHAMPION_EVERY}</b>초마다 지역 괴물로 이루어진 정예 괴물 무리가 나옵니다. ${gapsKo}. 마지막으로 쓰러진 정예 괴물이 상자를 떨어뜨립니다.`,
        ),
        line(
          `A champion pack is <b>${CHAMPION_PACK[0]}</b> or <b>${CHAMPION_PACK[1]}</b> monsters of one kind, all of one Diablo II flavour, each one time in five: ${join(normal.champions.map(([c]) => name(c[0].toUpperCase() + c.slice(1)))).en}.`,
          `정예 괴물 무리는 같은 종류의 괴물 <b>${CHAMPION_PACK[0]}</b>~<b>${CHAMPION_PACK[1]}</b>마리이며, 모두 디아블로 II의 같은 유형입니다. 유형은 각각 5분의 1 확률입니다: ${join(normal.champions.map(([c]) => name(c[0].toUpperCase() + c.slice(1)))).ko}.`,
        ),
        line(
          `The field also brings Diablo II’s elite packs, as many as levels.txt places in the area you’re in: in the wilderness about one for every <b>${packEvery('normal')}</b> monsters on Normal, <b>${packEvery('nightmare')}</b> on Nightmare and <b>${packEvery('hell')}</b> in Hell.`,
          `필드는 디아블로 II의 정예 무리도 데려오며, 그 수는 levels.txt가 내가 있는 지역에 두는 만큼입니다. 야외 지역에서는 보통 난이도에서 괴물 약 <b>${packEvery('normal')}</b>마리마다, 악몽에서 <b>${packEvery('nightmare')}</b>마리마다, 지옥에서 <b>${packEvery('hell')}</b>마리마다 하나입니다.`,
        ),
        line(
          `On Normal, ${andEn(packlessNormal.map((l) => l.en))} bring none. ${andEn(packlessAlways.map((l) => l.en))} bring none on any difficulty. None come in Act I’s gentle first minute or while the field lulls.`,
          `보통 난이도에서는 ${join(packlessNormal).ko}에 정예 무리가 나오지 않습니다. ${join(packlessAlways).ko}에는 어느 난이도에서도 나오지 않습니다. 1막의 순한 첫 1분과 필드가 잠잠한 동안에도 나오지 않습니다.`,
        ),
        line(
          `Killing faster brings more of them, but by Diablo II’s farming curve: twice a usual player’s pace brings <b>${pacePay(2).toFixed(2)}×</b> the packs, four times <b>${pacePay(4).toFixed(1)}×</b>.`,
          `더 빨리 처치하면 정예 무리가 더 나오지만 디아블로 II의 파밍 곡선을 따릅니다. 보통 플레이어의 두 배 속도면 <b>${pacePay(2).toFixed(2)}배</b>, 네 배 속도면 <b>${pacePay(4).toFixed(1)}배</b>입니다.`,
        ),
        line(
          `<b>${Math.round((1 - CHAMPION_CHANCE) * 5)}</b> in 5 of these packs are random uniques: a gold-named monster such as “Gloom Fang the Hungry”, with <b>${uniqueMods[0]}</b> random mod on Normal, <b>${uniqueMods[1]}</b> on Nightmare and <b>${uniqueMods[2]}</b> in Hell, and <b>${minMinions}</b>-<b>${maxMinions}</b> minions. The rest are champion packs.`,
          `이 무리의 5분의 <b>${Math.round((1 - CHAMPION_CHANCE) * 5)}</b>는 무작위 고유 괴물입니다. “굶주린 자 음침한 송곳니”처럼 금색 이름을 가지며, 무작위 속성이 보통 난이도에서 <b>${uniqueMods[0]}</b>개, 악몽에서 <b>${uniqueMods[1]}</b>개, 지옥에서 <b>${uniqueMods[2]}</b>개이고, 하수인이 <b>${minMinions}</b>~<b>${maxMinions}</b>마리 있습니다. 나머지는 정예 괴물 무리입니다.`,
        ),
        line(
          `The field’s elite packs drop Diablo II’s items, but no chest.`,
          `필드의 정예 무리는 디아블로 II의 아이템을 떨어뜨리지만 상자는 떨어뜨리지 않습니다.`,
        ),
        line(
          `Super uniques and quest uniques come with Diablo II’s own mods and minions, plus <b>${nightmare.extraMods}</b> random mod on Nightmare and <b>${hell.extraMods}</b> in Hell. The Summoner has no mod at all, as Diablo II places him as his plain monster. Each super unique and quest unique drops a chest.`,
          `특수 고유 괴물과 퀘스트 고유 괴물은 디아블로 II의 고유한 속성과 하수인을 가지고 나오며, 악몽에서는 무작위 속성 <b>${nightmare.extraMods}</b>개, 지옥에서는 <b>${hell.extraMods}</b>개가 더 붙습니다. 소환사는 디아블로 II가 일반 괴물로 배치하므로 속성이 전혀 없습니다. 특수 고유 괴물과 퀘스트 고유 괴물은 모두 상자를 떨어뜨립니다.`,
        ),
        line(
          `As in Diablo II, a champion counts <b>${ELITE_LEVELS.champion}</b> levels above its monster, and a unique and its minions <b>${ELITE_LEVELS.unique}</b>. Their experience and drops go by that level.`,
          `디아블로 II처럼 정예 괴물은 원래 괴물보다 <b>${ELITE_LEVELS.champion}</b>레벨, 고유 괴물과 그 하수인은 <b>${ELITE_LEVELS.unique}</b>레벨 높게 칩니다. 경험치와 드롭이 그 레벨을 따릅니다.`,
        ),
        line(
          `An elite you don’t fight backs off out of sight once the act has moved on, as its kind does. One you are fighting stays. The Ancients hold the Arreat Summit while you are on it (<a href="@wiki/monsters/">Monsters</a>), and the High Council holds its ground while its quest waits on it.`,
          `싸우지 않은 정예는 막이 다음으로 넘어가면 그 종류의 괴물처럼 시야 밖으로 물러납니다. 싸우고 있는 정예는 남습니다. 고대인은 내가 아리앗 정상에 있는 동안 그곳을 지킵니다(<a href="@wiki/monsters/">괴물</a>). 대의회는 그 퀘스트가 기다리는 동안 자리를 지킵니다.`,
        ),
      ],
    },
    {
      id: 'thief',
      title: line('The treasure thief', '보물 도둑'),
      rules: [
        line(
          `Unlike Diablo II, a treasure thief now and then flees across the field with stolen loot. He pays on the spot if you catch him.`,
          `디아블로 II와 달리, 가끔 보물 도둑이 훔친 전리품을 들고 필드를 가로질러 달아납니다. 잡으면 그 자리에서 보상을 줍니다.`,
        ),
        line(
          `A run has a <b>${pct(THIEF_CHANCE.base)}</b> chance of one, and <b>${(THIEF_CHANCE.step * 100).toFixed(1)}%</b> more for each run before it without one, every hero’s runs counted together. One resets it. That’s about one run in ten.`,
          `한 판에 보물 도둑이 나올 확률은 <b>${pct(THIEF_CHANCE.base)}</b>이며, 도둑이 없었던 이전 판마다 <b>${(THIEF_CHANCE.step * 100).toFixed(1)}%</b>씩 오릅니다. 모든 영웅의 판을 함께 셉니다. 도둑이 나오면 처음으로 돌아갑니다. 대략 열 판에 한 번입니다.`,
        ),
        line(
          `He comes in one of the acts the run plays, at a random second from <b>${clock(THIEF_WINDOW[0])}</b> to <b>${clock(THIEF_WINDOW[1])}</b> of it, on every difficulty and Terror tier. He never comes in Tristram, the Secret Cow Level or ${craft.en}, and a ${craft.en} run doesn’t count toward the next one. Save and Exit can’t bring him again.`,
          `그는 판에서 플레이하는 막 중 하나의 <b>${clock(THIEF_WINDOW[0])}</b>~<b>${clock(THIEF_WINDOW[1])}</b> 사이 무작위 시점에 나오며, 모든 난이도와 공포 영역 단계에서 나옵니다. 트리스트럼, 비밀의 젖소방, ${craft.ko}에서는 나오지 않으며, ${craft.ko} 판은 다음 도둑의 확률에 세지 않습니다. 저장 후 나가기로 다시 불러낼 수 없습니다.`,
        ),
        line(
          `${siege.en} rolls no thief of its own and doesn’t count toward the next one: there he waits behind a red portal whose label names him (<a href="@wiki/the-siege/#doors">${siege.en}</a>).`,
          `${siege.ko}은 자체적으로 도둑을 굴리지 않으며 다음 도둑의 확률에도 세지 않습니다. 그곳에서 도둑은 이름표에 그가 적힌 붉은 차원문 너머에서 기다립니다(<a href="@wiki/the-siege/#doors">${siege.ko}</a>).`,
        ),
        line(
          `He comes in at the screen’s edge under “A thief flees with stolen treasure!”, and his escape portal opens far across the field on your other side.`,
          `“도둑이 훔친 보물을 들고 달아납니다!”라는 알림과 함께 화면 가장자리에서 나타나며, 탈출 차원문이 내 반대편 필드 멀리에 열립니다.`,
        ),
        line(
          `He runs <b>${(THIEF_PACE / BASE_SPEED).toFixed(1)}×</b> your base pace, weaving, and reaches his portal in <b>${THIEF_TRIP}</b> seconds. At <b>${THIEF_TIME}</b> seconds he is through it wherever he is: “The thief got away.”`,
          `그는 내 기본 속도의 <b>${(THIEF_PACE / BASE_SPEED).toFixed(1)}배</b>로 이리저리 달려 <b>${THIEF_TRIP}</b>초 만에 차원문에 닿습니다. <b>${THIEF_TIME}</b>초가 되면 어디에 있든 차원문을 통과합니다: “도둑이 달아났습니다.”`,
        ),
        line(
          `He strikes no one, and the horde parts for him.`,
          `그는 아무도 공격하지 않으며, 괴물 무리가 그에게 길을 비켜 줍니다.`,
        ),
        line(
          `His life is <b>${THIEF_LIFE}</b> of the field’s ordinary monsters’, and he has no resistances. No hit takes more than <b>${pct(THIEF_HIT_CAP)}</b> of it, nor a second of poison or bleeding: <b>${thiefHits}</b> hits at least, with any skill.`,
          `그의 생명력은 필드의 일반 괴물 <b>${THIEF_LIFE}</b>마리분이며, 저항이 없습니다. 한 번의 공격이나 1초 동안의 독, 출혈이 생명력의 <b>${pct(THIEF_HIT_CAP)}</b>를 넘게 깎지 못하므로, 어떤 기술로든 최소 <b>${thiefHits}</b>번은 맞혀야 합니다.`,
        ),
        line(
          `A hit of <b>${pct(THIEF_BIG_HIT)}</b> of his life or more, a stun, a freeze or a knockback makes him stumble for <b>${THIEF_STUMBLE.time}</b> seconds, at most once in <b>${THIEF_STUMBLE.rest}</b>, and spill <b>${pct(THIEF_SPILL.share)}</b> of his gold, up to <b>${THIEF_SPILL.most}</b> times. Slows and chills work on him at half strength.`,
          `생명력의 <b>${pct(THIEF_BIG_HIT)}</b> 이상인 공격, 기절, 빙결, 밀쳐내기를 맞으면 <b>${THIEF_STUMBLE.time}</b>초 동안 비틀거리며(<b>${THIEF_STUMBLE.rest}</b>초에 최대 한 번) 골드의 <b>${pct(THIEF_SPILL.share)}</b>를 흘립니다. 최대 <b>${THIEF_SPILL.most}</b>번입니다. 감속과 냉기는 절반만 통합니다.`,
        ),
        line(
          `While he is off the screen, a gold arrow at its edge points to him, and a red one to his portal. The automap marks both.`,
          `그가 화면 밖에 있으면 화면 가장자리의 금색 화살표가 그를, 붉은 화살표가 그의 차원문을 가리킵니다. 자동 지도에도 둘 다 표시됩니다.`,
        ),
        line(
          `Caught, he drops no chest, but a burst of gold (table below, times the difficulty’s gold and your Gold Find) and <b>${THIEF_ITEMS}</b> items at a champion’s draw, each with <b>+${THIEF_MAGIC_FIND}%</b> Magic Find on top of yours. A Terror tier’s thief pays as Act V’s. And a stack of <a href="@wiki/charsis-forge/#essence">${burning.en}</a>: <b>${thiefEssences(null)}</b> in a Normal, Nightmare or Hell run; in a Terror tier or ${siege.en} what a tier’s boss always drops at the tier he’s caught in.`,
          `잡으면 상자는 없지만, 골드 다발(아래 표, 난이도의 골드 배율과 골드 획득 적용)과 정예 괴물 수준의 아이템 <b>${THIEF_ITEMS}</b>개를 떨어뜨리며, 각 아이템은 내 마법 발견에 <b>+${THIEF_MAGIC_FIND}%</b>가 더해집니다. 공포 영역 단계의 도둑은 5막 기준으로 줍니다. 그리고 <a href="@wiki/charsis-forge/#essence">${burning.ko}</a> 한 묶음도 떨어뜨립니다. 보통, 악몽, 지옥 판에서는 <b>${thiefEssences(null)}</b>개, 공포 영역 단계나 ${siege.ko}에서는 잡은 단계에서 단계의 우두머리가 항상 떨어뜨리는 만큼입니다.`,
        ),
      ],
    },
    {
      id: 'experience',
      title: line('Experience', '경험치'),
      rules: [
        line(
          `Each kill leaves an experience gem, but for what Baal’s skills bring (his clone and tentacles) and the minions ${name('Uber Tristram').en}’s Prime Evils raise. A gem flies to you once you’re within your pickup radius. Its look shows the kill’s whole worth, before the cuts below: <b>${GEM_TIERS.length}</b> looks, from <b>${GEM_TIERS[0]}</b> experience up to <b>${n(GEM_TIERS.at(-1)!)}</b> and more.`,
          `처치할 때마다 경험치 보석이 남습니다. 단, 바알의 기술이 불러낸 것(분신과 촉수)과 ${name('Uber Tristram').ko}의 대악마들이 불러낸 하수인은 남기지 않습니다. 보석은 습득 반경 안에 들어가면 나에게 날아옵니다. 모양은 아래의 감소 전, 처치의 원래 가치를 보여 줍니다. 경험치 <b>${GEM_TIERS[0]}</b>부터 <b>${n(GEM_TIERS.at(-1)!)}</b> 이상까지 <b>${GEM_TIERS.length}</b>가지 모양이 있습니다.`,
        ),
        line(
          `Past <b>${MAX_GEMS}</b> gems on the floor, two lying side by side become one.`,
          `바닥의 보석이 <b>${MAX_GEMS}</b>개를 넘으면 나란히 놓인 두 보석이 하나로 합쳐집니다.`,
        ),
        line(
          `A kill’s experience is Diablo II’s. You get all of it up to 5 levels above the monster, then less, as the first table shows.`,
          `처치 경험치는 디아블로 II와 같습니다. 괴물보다 5레벨 높을 때까지는 전부 받고, 그보다 높으면 첫 번째 표처럼 줄어듭니다.`,
        ),
        line(
          `A monster above you gives less too. Under level <b>${ABOVE_RATIO_FROM}</b>, only past 5 levels below it (second table). From level <b>${ABOVE_RATIO_FROM}</b>, your level over its, however few levels below: at level 50 a level-55 monster gives <b>${pct(keeps(50, 55))}</b>.`,
          `나보다 높은 괴물도 경험치가 줄어듭니다. <b>${ABOVE_RATIO_FROM}</b>레벨 미만이면 괴물보다 5레벨 넘게 낮을 때만 줄어듭니다(두 번째 표). <b>${ABOVE_RATIO_FROM}</b>레벨부터는 몇 레벨 차이든 내 레벨을 괴물 레벨로 나눈 만큼만 받습니다. 50레벨이 55레벨 괴물을 처치하면 <b>${pct(keeps(50, 55))}</b>를 받습니다.`,
        ),
        line(
          `From level 70, as in Diablo II, every gain is cut further (third table).`,
          `디아블로 II처럼 70레벨부터는 모든 경험치가 더 줄어듭니다(세 번째 표).`,
        ),
        line(
          `Each level costs more than the last, as the fourth table shows. From level <b>${LATE_FROM}</b> each level costs <b>${pct(LATE_STEP - 1)}</b> more again, compounding.`,
          `레벨마다 앞 레벨보다 더 많은 경험치가 필요하며, 네 번째 표와 같습니다. <b>${LATE_FROM}</b>레벨부터는 레벨마다 <b>${pct(LATE_STEP - 1)}</b>씩 더 늘어나며, 누적됩니다.`,
        ),
        line(
          `Level <b>${MAX_LEVEL}</b> is the cap. At <b>${MAX_LEVEL}</b> monsters drop no experience gems.`,
          `<b>${MAX_LEVEL}</b>레벨이 최대입니다. <b>${MAX_LEVEL}</b>레벨에서는 괴물이 경험치 보석을 떨어뜨리지 않습니다.`,
        ),
        line(
          `The Experience Shrine’s <b>+${SHRINE.experience}%</b> and gear’s +% Experience Gained add up, as Diablo II’s are one stat.`,
          `경험의 신단의 <b>+${SHRINE.experience}%</b>와 장비의 경험치 획득 +%는 디아블로 II에서 하나의 능력치이므로 더해집니다.`,
        ),
      ],
      tables: [
        {
          head: [line('Levels above the monster', '괴물보다 높은 레벨'), line('Experience you get', '받는 경험치')],
          rows: [
            [line('0-5', '0-5'), pct(keeps(50, 50))],
            ...[6, 7, 8, 9].map((k) => [line(`${k}`, `${k}`), pct(keeps(50, 50 - k))]),
            [line('10 or more', '10 이상'), pct(keeps(50, 40))],
          ],
          numeric: true,
        },
        {
          head: [line(`Levels below the monster, under level ${ABOVE_RATIO_FROM}`, `${ABOVE_RATIO_FROM}레벨 미만일 때 괴물보다 낮은 레벨`), line('Experience you get', '받는 경험치')],
          rows: [
            [line('0-5', '0-5'), pct(keeps(10, 15))],
            ...[6, 7, 8, 9].map((k) => [line(`${k}`, `${k}`), pct(keeps(10, 10 + k))]),
            [line('10 or more', '10 이상'), pct(keeps(10, 20))],
          ],
          numeric: true,
        },
        {
          head: [line('Your level', '내 레벨'), line('Share of every gain', '얻는 경험치 비율')],
          rows: [70, 75, 80, 85, 90, 95, 99].map((level) => [level, `${(expRatio(level) * 100).toFixed(level >= 95 ? 1 : 0)}%`]),
          numeric: true,
        },
        {
          head: [line('From level', '레벨'), line('Experience to the next', '다음 레벨까지 경험치')],
          rows: [1, 10, 25, 40, 60, 80, 89, 90, 95, 98].map((level) => [level, n(xpForLevel(level))]),
          numeric: true,
        },
      ],
    },
    {
      id: 'level-ups',
      title: line('Level-ups and cards', '레벨 업과 카드'),
      rules: [
        line(
          `A new hero’s first run starts at level 1 with no skill, only Diablo II’s Attack with your class’s starting weapon, which takes no slot. Your first card comes at once: one first skill of each tree.`,
          `새 영웅의 첫 판은 1레벨에 기술 없이, 직업의 시작 무기로 하는 디아블로 II의 공격만 가지고 시작하며, 공격은 칸을 차지하지 않습니다. 첫 카드가 곧바로 나오며, 트리마다 첫 단계 기술 하나씩입니다.`,
        ),
        line(
          `Each level gained pauses the run on <b>${LEVEL_UP_CARDS}</b> cards. Pick one with 1-${LEVEL_UP_CARDS} or a click. For their first <b>${CARD_GRACE_MS / 1000}</b> seconds the cards fade in and take no pick, so a click or key meant for the run doesn’t take one.`,
          `레벨이 오를 때마다 판이 멈추고 카드 <b>${LEVEL_UP_CARDS}</b>장이 나옵니다. 1-${LEVEL_UP_CARDS} 키나 클릭으로 하나를 고르십시오. 카드는 처음 <b>${CARD_GRACE_MS / 1000}</b>초 동안 서서히 나타나며 선택을 받지 않으므로, 판을 위해 누른 클릭이나 키로 카드가 골라지지 않습니다.`,
        ),
        line(
          `R rerolls the cards, X skips them, and B banishes the card you pick next, so it isn’t offered again until the run ends or goes on past Baal. A run has <b>${build.rerolls}</b> of each, and one more a rank of Charsi’s Reroll, Skip and Banish, up to <b>${CHARSI.cardRanks}</b> ranks each.`,
          `R은 카드를 다시 뽑고, X는 건너뛰며, B를 누른 뒤 고른 카드는 판이 끝나거나 바알 이후로 이어질 때까지 다시 나오지 않도록 제외됩니다. 한 판에 각각 <b>${build.rerolls}</b>번이며, 찰시의 리롤, 스킵, 제외 단계마다 한 번씩 늘어납니다. 단계는 각각 최대 <b>${CHARSI.cardRanks}</b>입니다.`,
        ),
        line(
          `The cards offer a new skill or passive while a slot is free, or a level of one you hold. What leads to an evolution comes more often.`,
          `빈 칸이 있으면 새 기술이나 지속 효과, 아니면 가진 것의 레벨을 제시합니다. 진화로 이어지는 카드가 더 자주 나옵니다.`,
        ),
        line(
          `A run holds <b>${difficultySlots('normal')}</b> skills and <b>${difficultySlots('normal')}</b> passives on Normal, <b>${difficultySlots('nightmare')}</b> on Nightmare and <b>${difficultySlots('hell')}</b> in Hell. How skills level and evolve: see <a href="@wiki/skills/">Skills</a>.`,
          `한 판에 보통 난이도는 기술 <b>${difficultySlots('normal')}</b>개와 지속 효과 <b>${difficultySlots('normal')}</b>개, 악몽은 각각 <b>${difficultySlots('nightmare')}</b>개, 지옥은 <b>${difficultySlots('hell')}</b>개를 가집니다. 기술의 레벨과 진화는 <a href="@wiki/skills/">기술</a>을 보십시오.`,
        ),
        line(
          `Once the skill slots are full, a card can offer one of Diablo II’s late skills in place of an early skill of its tree. It keeps the old skill’s levels, as many as its required level allows now, the rest as you level.`,
          `기술 칸이 가득 차면 카드가 같은 트리의 초반 기술 대신 디아블로 II의 후반 기술을 제시할 수 있습니다. 새 기술은 이전 기술의 레벨을 이어받는데, 지금 요구 레벨이 허락하는 만큼 받고 나머지는 레벨이 오르면서 받습니다.`,
        ),
        line(
          `When fewer than ${LEVEL_UP_CARDS} are open, <b>+${ATTRIBUTE_POINTS}</b> stat points and +1 to a tree you hold a skill or passive on fill the hand, at most <b>${MAX_TREE_PICKS}</b> a tree.`,
          `고를 수 있는 것이 ${LEVEL_UP_CARDS}개보다 적으면 능력치 포인트 <b>+${ATTRIBUTE_POINTS}</b>와, 기술이나 지속 효과를 가진 트리의 +1로 채워집니다. 트리 +1은 트리마다 최대 <b>${MAX_TREE_PICKS}</b>입니다.`,
        ),
        line(
          `Stat points come only within Diablo II’s for your level: <b>${ATTRIBUTE_POINTS}</b> a level past the first, and Lam Esen’s Tome’s <b>${ATTRIBUTE_POINTS}</b> on each difficulty from its Act III, <b>${d2StatPoints(MAX_LEVEL, 'hell', 4)}</b> at level ${MAX_LEVEL} in Hell. Past that, the hand is +1 to a tree, else a potion and gold, and the screen says why.`,
          `능력치 포인트는 내 레벨에 맞는 디아블로 II의 한도 안에서만 나옵니다. 첫 레벨 이후 레벨마다 <b>${ATTRIBUTE_POINTS}</b>, 그리고 난이도마다 3막부터 람 에센의 고서의 <b>${ATTRIBUTE_POINTS}</b>이며, 지옥 ${MAX_LEVEL}레벨에서 <b>${d2StatPoints(MAX_LEVEL, 'hell', 4)}</b>입니다. 한도를 넘으면 트리 +1, 그것도 없으면 물약과 골드가 나오며, 화면에 이유가 표시됩니다.`,
        ),
        line(
          `A level-up whose cards are all stat points doesn’t pause the run. As in Diablo II, the points wait unspent: the character screen shows a “+” by each attribute. The AUTO STATS option spends them for you.`,
          `카드가 모두 능력치 포인트인 레벨 업은 판을 멈추지 않습니다. 디아블로 II처럼 포인트는 분배하지 않은 채 남으며, 캐릭터 화면의 능력치 옆에 “+”가 표시됩니다. 능력치 자동 배분 옵션을 켜면 자동으로 분배합니다.`,
        ),
        line(
          `A chest waiting opens before a level-up waiting.`,
          `기다리는 상자가 기다리는 레벨 업보다 먼저 열립니다.`,
        ),
      ],
    },
    {
      id: 'chests',
      title: line('Chests', '상자'),
      rules: [
        line(
          `A chest drops from the last to fall of each champion pack the act sends every <b>${CHAMPION_EVERY}</b> seconds, from each of a Monster Shrine’s champions, from every super unique and quest unique, and from every act boss. The field’s other elite packs and the shards’ guards drop none.`,
          `상자는 막이 <b>${CHAMPION_EVERY}</b>초마다 보내는 정예 괴물 무리 중 마지막으로 쓰러진 괴물, 괴물의 신단이 부른 정예 괴물 하나하나, 모든 특수 고유 괴물과 퀘스트 고유 괴물, 모든 막 우두머리에게서 떨어집니다. 필드의 다른 정예 무리와 파편을 지키는 무리는 상자를 떨어뜨리지 않습니다.`,
        ),
        line(
          `An act boss’s is Diablo II’s sparkly chest, gold-bound and lit.`,
          `막 우두머리의 상자는 금테를 두른 반짝이는 디아블로 II의 상자이며 빛이 납니다.`,
        ),
        line(
          `Walk onto a chest, or click it or its name, to open it. It opens without pausing the run, and what it gave is listed over the run.`,
          `상자를 밟거나, 상자나 그 이름을 클릭하면 열립니다. 판을 멈추지 않고 열리며, 얻은 것이 화면에 표시됩니다.`,
        ),
        line(
          `If a skill is ready to evolve (at its max level, its catalyst passive held, and you at the evolution’s required level), the chest evolves it and holds nothing more but gold.`,
          `진화할 준비가 된 기술(최대 레벨이고, 촉매 지속 효과를 가지고 있고, 진화 기술의 요구 레벨에 도달)이 있으면 상자가 그 기술을 진화시키며, 골드 외에는 아무것도 들어 있지 않습니다.`,
        ),
        line(
          `Else it holds level-ups, each a card drawn as a level-up’s and taken at once, never one you banished. An act boss’s holds ${bossOdds.map((o) => `<b>${o.count}</b> (${pct(o.share)})`).join(', ')}. A champion’s or unique’s holds one, by act (table below).`,
          `그렇지 않으면 레벨 업이 들어 있으며, 각각 레벨 업처럼 뽑힌 카드가 곧바로 적용됩니다. 제외한 카드는 나오지 않습니다. 막 우두머리의 상자에는 ${bossOdds.map((o) => `<b>${o.count}</b>개(${pct(o.share)})`).join(', ')}가 들어 있습니다. 정예 괴물과 고유 괴물의 상자에는 막에 따라 하나가 들어 있습니다(아래 표).`,
        ),
        line(
          `A chest with no level-up in it, or with nothing left to level, gives <b>${ATTRIBUTE_POINTS}</b> stat points to spend or +1 to a tree. The stat points come only within Diablo II’s for your level. Past them it’s +1 to a tree while one has room, else one item at your feet, and its first line says why.`,
          `레벨 업이 없거나 올릴 것이 없는 상자는 능력치 포인트 <b>${ATTRIBUTE_POINTS}</b>나 트리 +1을 줍니다. 능력치 포인트는 내 레벨에 맞는 디아블로 II의 한도 안에서만 나옵니다. 한도를 넘으면 여유가 있는 트리 +1, 그것도 없으면 발밑에 아이템 하나를 주며, 첫 줄에 이유가 표시됩니다.`,
        ),
        line(
          `Every chest also holds <b>${CHEST_GOLD[0]}</b>-<b>${CHEST_GOLD[1]}</b> gold, times your Gold Find.`,
          `모든 상자에는 골드 <b>${CHEST_GOLD[0]}</b>~<b>${CHEST_GOLD[1]}</b>도 들어 있으며, 골드 획득이 적용됩니다.`,
        ),
        line(
          `With AUTO STATS on, a chest’s stat points are spent at once, and its line says where they went.`,
          `능력치 자동 배분이 켜져 있으면 상자의 능력치 포인트가 곧바로 분배되고, 어디에 분배되었는지 표시됩니다.`,
        ),
      ],
    },
    {
      id: 'by-act',
      title: line('Act by act', '막별 수치'),
      intro: line(
        `The field’s floor is Normal’s. Every Nightmare and Hell run opens Acts I and II as Act ${ACTS[CONTINUED_FROM].numeral}. Healing potions are those found on Normal, with Diablo II’s points: Nightmare and Hell find the ${healingPotion('hell', 0).name} (${healingPotion('hell', 0).life}) in every act.`,
        `최소 괴물 수는 보통 난이도 기준입니다. 악몽과 지옥의 모든 판은 1막과 2막을 ${CONTINUED_FROM + 1}막처럼 시작합니다. 치유 물약은 보통 난이도에서 찾는 것이며 디아블로 II의 회복량이 함께 나옵니다. 악몽과 지옥에서는 모든 막에서 ${name(healingPotion('hell', 0).name).ko}(${healingPotion('hell', 0).life})을 찾습니다.`,
      ),
      tables: [
        {
          head: [
            line('Act', '막'),
            line('Field as it opens', '시작 시 괴물 수'),
            line(`Field at ${clock(PEAK_MINUTE * 60)}`, `${clock(PEAK_MINUTE * 60)} 괴물 수`),
            line('Level-up in a field chest', '필드 상자의 레벨 업'),
            line('Healing potion found (Diablo II’s points)', '찾는 치유 물약 (디아블로 II 회복량)'),
            line('Thief’s gold', '도둑의 골드'),
            line('Gem Shrine’s experience', '보석의 신단 경험치'),
          ],
          rows: ACTS.map((_, i) => {
            const potion = healingPotion('normal', i);
            return [
              ACT_NAME(i),
              i === 0 ? FIRST_FLOOR : fieldMinimum(0, { act: i }),
              fieldMinimum(PEAK_MINUTE, { act: i }),
              pct(FIELD_CHEST_LEVEL_UPS[i] ?? 0),
              { en: `${potion.name} (${potion.life})`, ko: `${name(potion.name).ko} (${potion.life})` },
              n(thiefGold(i)),
              gemShrine(i),
            ];
          }),
        },
      ],
    },
    {
      id: 'shrines',
      title: line('Shrines, barrels and containers', '신단, 통, 보관함'),
      rules: [
        line(
          `Diablo II’s shrines stand on the way: the first of each act <b>${SHRINE_TIMES.first}</b> seconds in, then one every <b>${SHRINE_TIMES.every[0]}</b>-<b>${SHRINE_TIMES.every[1]}</b> seconds while fewer than <b>${SHRINE_TIMES.most}</b> stand unused. Each comes just past the screen’s edge ahead of where you’re heading, its name over it, and the automap marks it.`,
          `디아블로 II의 신단이 길목에 나타납니다. 막마다 첫 신단은 <b>${SHRINE_TIMES.first}</b>초에, 그 뒤로 사용하지 않은 신단이 <b>${SHRINE_TIMES.most}</b>개보다 적으면 <b>${SHRINE_TIMES.every[0]}</b>~<b>${SHRINE_TIMES.every[1]}</b>초마다 하나씩 나옵니다. 내가 향하는 쪽의 화면 가장자리 바로 너머에 이름과 함께 나타나며, 자동 지도에 표시됩니다.`,
        ),
        line(
          `Walk into one to use it, or click it or its name to walk there.`,
          `신단에 걸어 들어가면 사용됩니다. 신단이나 그 이름을 클릭하면 그곳으로 걸어갑니다.`,
        ),
        line(
          `The timed shrines last a third of Diablo II’s time. One works at a time, as in Diablo II: a new one replaces the last. Its icon shows over your head, and its countdown under your gold.`,
          `시간제 신단은 디아블로 II 지속 시간의 3분의 1 동안 유지됩니다. 디아블로 II처럼 한 번에 하나만 적용되며, 새 신단이 이전 것을 대신합니다. 아이콘이 머리 위에, 남은 시간이 골드 아래에 표시됩니다.`,
        ),
        line(
          `A new act clears the act’s shrines, but not a blessing you have. The run’s end takes them all.`,
          `새 막이 시작되면 막의 신단은 사라지지만, 받고 있는 축복은 사라지지 않습니다. 판이 끝나면 모두 사라집니다.`,
        ),
        line(
          `Diablo II’s wells stand in Act III’s jungle and Kurast and Act V’s wilds, at most <b>${MAX_WELLS}</b> an area, far apart. Walk into one to drink: <b>${pct(RESTORE)}</b> of your life and mana back, poison, chill, freezing and curses cured, and your mercenary and summons healed. A well holds <b>${USES}</b> drinks, each one back <b>${REFILL}</b> seconds after the last, and one that would do nothing isn’t spent.`,
          `디아블로 II의 우물이 3막의 정글과 쿠라스트, 5막의 야외에 서 있으며, 지역마다 최대 <b>${MAX_WELLS}</b>개가 멀리 떨어져 있습니다. 걸어 들어가면 마실 수 있습니다: 생명력과 마나의 <b>${pct(RESTORE)}</b>가 회복되고, 독, 냉기, 빙결, 저주가 풀리며, 용병과 소환수가 회복됩니다. 우물 하나는 <b>${USES}</b>번 마실 수 있고, 마지막으로 마신 뒤 <b>${REFILL}</b>초마다 한 번씩 다시 차며, 아무 효과가 없을 때는 줄지 않습니다.`,
        ),
        line(
          `<b>${PROPS}</b> barrels and urns are kept scattered just off the screen. Walk into one to kick it open: it leaves gold (<b>${BARREL_GOLD[0]}</b>-<b>${BARREL_GOLD[1]}</b> on Normal), often a healing potion, now and then a Full Rejuvenation Potion or a scroll that pulls every experience gem on the floor to you, and rarely a magic item. A Sorceress finds mana potions in them too (see <a href="@wiki/skills/sorceress/">the Sorceress</a>).`,
          `통과 항아리 <b>${PROPS}</b>개가 늘 화면 바로 밖에 흩어져 있습니다. 걸어 들어가면 발로 차서 열며, 골드(보통 난이도에서 <b>${BARREL_GOLD[0]}</b>~<b>${BARREL_GOLD[1]}</b>), 자주 치유 물약, 가끔 완전 회복 물약이나 바닥의 모든 경험치 보석을 끌어오는 두루마리, 드물게 마법 아이템을 남깁니다. 원소술사는 마나 물약도 찾습니다(<a href="@wiki/skills/sorceress/">원소술사</a> 참고).`,
        ),
        line(
          `The scenery Diablo II opens for loot opens the same way as you walk into it: caskets, sarcophagi, corpses, hidden stashes, logs, jars and the like. Each holds something <b>${pct(containerChance)}</b> of the time, as Diablo II’s chests do: gold, or a barrel’s potion or scroll. Now and then one holds a magic item too, as a barrel does.`,
          `디아블로 II에서 열 수 있는 배경 물체도 걸어 들어가면 똑같이 열립니다. 함, 석관, 시체, 숨겨진 보관함, 통나무, 단지 같은 것들입니다. 디아블로 II의 상자처럼 <b>${pct(containerChance)}</b> 확률로 무언가가 들어 있으며, 골드나 통에서 나오는 물약 또는 두루마리입니다. 통처럼 가끔 마법 아이템도 들어 있습니다.`,
        ),
        line(
          `Chests lie on the field as in Diablo II's wilds: about one room in three in the Blood Moor, rising to two in three in the Tamoe Highland, one in three in the desert, fewer in the jungle and Kurast, one in three or four in Act V, none in Act IV. Walk into one to kick it open, as any container.`,
          `디아블로 II의 야외처럼 들판에 상자가 놓여 있습니다: 핏빛 황무지에서는 방 세 개에 하나꼴, 타모 고원에서는 셋에 둘꼴, 사막에서는 셋에 하나꼴이고, 정글과 쿠라스트에는 더 적으며, 5막에서는 서너 개에 하나꼴, 4막에는 없습니다. 다른 보관함처럼 걸어 들어가면 차서 엽니다.`,
        ),
        line(
          `A cocoon or an evil urn lets <b>4</b> small spiders loose as it opens, as in Diablo II. They run from you and are gone: nothing hits them and they give nothing.`,
          `고치나 사악한 항아리를 열면 디아블로 II처럼 작은 거미 <b>4</b>마리가 기어 나옵니다. 거미는 나에게서 달아나 사라지며, 공격받지도 않고 아무것도 주지 않습니다.`,
        ),
      ],
      tables: [
        {
          head: [line('Shrine', '신단'), line('Chance', '확률'), line('What it does', '효과')],
          rows: [
            [name('Refilling Shrine'), pct(SHRINE_WEIGHT.common / SHRINE_WEIGHT.total), line('Your life and mana full.', '생명력과 마나를 모두 채웁니다.')],
            [name('Armor Shrine'), pct(SHRINE_WEIGHT.uncommon / SHRINE_WEIGHT.total), line(`+${SHRINE.armor}% Defense for ${SHRINE.timed} seconds.`, `${SHRINE.timed}초 동안 방어력 +${SHRINE.armor}%.`)],
            [name('Combat Shrine'), pct(SHRINE_WEIGHT.uncommon / SHRINE_WEIGHT.total), line(`+${SHRINE.combat}% damage for ${SHRINE.timed} seconds.`, `${SHRINE.timed}초 동안 피해 +${SHRINE.combat}%.`)],
            [name('Skill Shrine'), pct(SHRINE_WEIGHT.uncommon / SHRINE_WEIGHT.total), line(`+${SHRINE.skill} to all skills for ${SHRINE.timed} seconds.`, `${SHRINE.timed}초 동안 모든 기술 +${SHRINE.skill}.`)],
            [name('Experience Shrine'), pct(SHRINE_WEIGHT.rare / SHRINE_WEIGHT.total), line(`+${SHRINE.experience}% experience for ${SHRINE.experienceTime} seconds. At level 99, +${FORTUNE_MAGIC_FIND}% Magic Find instead.`, `${SHRINE.experienceTime}초 동안 경험치 +${SHRINE.experience}%. 레벨 99에서는 대신 마법 발견 +${FORTUNE_MAGIC_FIND}%.`)],
            [name('Gem Shrine'), pct(SHRINE_WEIGHT.rare / SHRINE_WEIGHT.total), line(`A perfect gem’s experience, more each act (table above), and a jewel for your sockets beside it, rare one time in four.`, `최상급 보석만큼의 경험치. 막마다 늘어납니다(위 표). 옆에 홈에 넣을 주얼도 하나 떨어지며, 네 번에 한 번은 희귀 주얼입니다.`)],
            [name('Fire Shrine'), pct(SHRINE_WEIGHT.uncommon / SHRINE_WEIGHT.total), line(`A ring of ${SHRINE_FIREBALLS} fireballs that burst on the first monster they meet, harder as the run goes on.`, `화염구 ${SHRINE_FIREBALLS}개가 원을 그리며 날아가 처음 만나는 괴물에게 터집니다. 판이 진행될수록 강해집니다.`)],
            [name('Exploding Shrine'), pct(SHRINE_WEIGHT.rare / SHRINE_WEIGHT.total), line(`${SHRINE_POTIONS[0]}-${SHRINE_POTIONS[1]} exploding potions burst round it, harder as the run goes on.`, `폭발 물약 ${SHRINE_POTIONS[0]}~${SHRINE_POTIONS[1]}개가 주위에서 터집니다. 판이 진행될수록 강해집니다.`)],
            [name('Monster Shrine'), pct(SHRINE_WEIGHT.rare / SHRINE_WEIGHT.total), line(`${SHRINE_CHAMPIONS} champions of the area’s monsters close in from off the screen, each dropping a chest.`, `지역 괴물의 정예 괴물 ${SHRINE_CHAMPIONS}마리가 화면 밖에서 다가오며, 각각 상자를 떨어뜨립니다.`)],
          ],
        },
      ],
    },
    {
      id: 'potions',
      title: line('Potions and the belt', '물약과 벨트'),
      rules: [
        line(
          `Monsters drop potions as in Diablo II, of Diablo II’s grades where you are, but far fewer: a quarter of Diablo II’s single-player share. A Sorceress finds one about every <b>${Math.round(1 / MONSTER_POTION)}</b> kills, some of them mana potions; every other class finds only the healing ones, so fewer. Act bosses drop their own.`,
          `괴물은 디아블로 II처럼 그곳 등급의 물약을 떨어뜨리지만 훨씬 적게, 디아블로 II 싱글 플레이의 4분의 1만큼 떨어뜨립니다. 원소술사는 약 <b>${Math.round(1 / MONSTER_POTION)}</b>마리마다 하나씩 얻으며 그중 일부는 마나 물약이고, 다른 직업은 치유 물약만 얻어 더 적습니다. 막 우두머리는 자기 것을 떨어뜨립니다.`,
        ),
        line(
          `A potion you walk onto below full life is drunk at once. Unlike Diablo II’s, a healing potion heals at once rather than over a few seconds. A Full Rejuvenation Potion restores all your life and mana.`,
          `생명력이 가득 차지 않았을 때 밟은 물약은 곧바로 마십니다. 디아블로 II와 달리 치유 물약은 몇 초에 걸치지 않고 즉시 회복합니다. 완전 회복 물약은 생명력과 마나를 모두 회복합니다.`,
        ),
        line(
          `A healing potion heals <b>${LIFE_SCALE}×</b> Diablo II’s points for it (the table above gives them), as every life number in the game is <b>${LIFE_SCALE}×</b> Diablo II’s: a ${minor.name} heals <b>${minor.life * LIFE_SCALE}</b> life.`,
          `치유 물약은 디아블로 II 회복량(위 표)의 <b>${LIFE_SCALE}배</b>를 회복합니다. 게임의 모든 생명력 수치가 디아블로 II의 <b>${LIFE_SCALE}배</b>이기 때문입니다. ${name(minor.name).ko}은 생명력을 <b>${minor.life * LIFE_SCALE}</b> 회복합니다.`,
        ),
        line(
          `As in Diablo II, a healing potion heals half again as much for the ${join(byShare(1.5)).en.replace(/, ([^,]+)$/, ' and $1')}, and twice as much for the ${join(byShare(2)).en}.`,
          `디아블로 II처럼 치유 물약은 ${join(byShare(1.5)).ko}에게 1.5배, ${join(byShare(2)).ko}에게 2배 회복합니다.`,
        ),
        line(
          `Each rank of Charsi’s Potion Healing makes healing potions heal <b>${CHARSI.potions}%</b> more.`,
          `찰시의 물약 회복 단계마다 치유 물약의 회복량이 <b>${CHARSI.potions}%</b> 늘어납니다.`,
        ),
        line(
          `Your mercenary heals from every healing potion you drink, <b>${HIRELING_POTION_LIFE}×</b> its points as Diablo II’s hirelings do, and all his life from a Full Rejuvenation Potion.`,
          `용병도 내가 마시는 모든 치유 물약으로 회복하며, 디아블로 II의 용병처럼 물약 회복량의 <b>${HIRELING_POTION_LIFE}배</b>를, 완전 회복 물약으로는 생명력 전부를 회복합니다.`,
        ),
        line(
          `At full life, a potion you walk onto goes into your belt instead, as Diablo II’s auto-belt does. With no room for it in the belt, it is drunk. The belt has <b>${BELT_COLUMNS}</b> columns on the control panel, one kind of potion each. Drink from one with 1-${BELT_COLUMNS}, or click or tap it.`,
          `생명력이 가득 찼을 때 밟은 물약은 디아블로 II의 자동 벨트처럼 대신 벨트에 들어갑니다. 벨트에 자리가 없으면 마십니다. 벨트는 조작 패널에 <b>${BELT_COLUMNS}</b>칸이 있으며, 칸마다 한 종류의 물약을 담습니다. 1-${BELT_COLUMNS} 키나 클릭, 탭으로 마십니다.`,
        ),
        line(
          `A column is <b>${beltRows(undefined)}</b> potion deep without a belt, <b>${beltRows('Sash')}</b> with a ${join(belts.slice(0, 2).map(name), ' or ', ' 또는 ').en}, <b>${beltRows('Belt')}</b> with a ${join(belts.slice(2).map(name), ' or ', ' 또는 ').en}, and <b>${beltRows('War Belt')}</b> with any other.`,
          `칸의 깊이는 벨트가 없으면 <b>${beltRows(undefined)}</b>, ${join(belts.slice(0, 2).map(name), ' or ', ' 또는 ').ko}는 <b>${beltRows('Sash')}</b>, ${join(belts.slice(2).map(name), ' or ', ' 또는 ').ko}는 <b>${beltRows('Belt')}</b>, 그 밖의 벨트는 <b>${beltRows('War Belt')}</b>입니다.`,
        ),
        line(
          `A new hero’s first run starts with an empty belt. A run that takes your banked hero starts with the belt your hero had when banked, and CONTINUE with the belt the act began with. Every run, CONTINUE’s too, also takes the potions you bought from Akara in the camp, as many as fit.`,
          `새 영웅의 첫 판은 빈 벨트로 시작합니다. 보관된 영웅으로 시작하는 판은 보관될 때의 벨트로, 계속은 그 막이 시작될 때의 벨트로 시작합니다. 계속하기를 포함한 모든 판에는 야영지에서 아카라에게 산 물약도 들어갈 수 있는 만큼 들어갑니다.`,
        ),
        line(
          `Akara’s Healing Potion heals as the grade she sells on the run’s difficulty, whatever the act: ${DIFFS.map((diff) => `${boughtHealing(diff).name} (${boughtHealing(diff).life}) ${diff === 'hell' ? 'in' : 'on'} ${DIFF_NAME[diff].en}`).join(', ')}.`,
          `아카라의 치유 물약은 막과 상관없이 그 판의 난이도에서 그녀가 파는 등급만큼 회복합니다: ${DIFFS.map((diff) => `${DIFF_NAME[diff].ko} ${name(boughtHealing(diff).name).ko}(${boughtHealing(diff).life})`).join(', ')}.`,
        ),
        line(
          `Her Antidote Potion cures poison, and her Thawing Potion freezing and chill. Each then gives <b>+${antidote.resist}%</b> to its resistance and <b>+${antidote.maxResist}%</b> to its maximum for <b>${antidote.seconds}</b> seconds. Another drunk meanwhile starts the ${antidote.seconds} seconds again and adds nothing.`,
          `그녀의 해독 물약은 중독을, 해동 물약은 빙결과 냉기를 치료합니다. 그 뒤 <b>${antidote.seconds}</b>초 동안 해당 저항 <b>+${antidote.resist}%</b>, 최대 저항 <b>+${antidote.maxResist}%</b>를 줍니다. 그동안 하나 더 마시면 ${antidote.seconds}초가 다시 시작될 뿐 더해지지 않습니다.`,
        ),
        line(
          `To a Sorceress Akara also sells a mana potion, which fills the Energy Shield. A mana potion walked onto with the shield full goes into the belt (see <a href="@wiki/skills/sorceress/">the Sorceress</a>).`,
          `아카라는 원소술사에게 마나 물약도 팝니다. 마나 물약은 마력 보호막을 채웁니다. 보호막이 가득 찼을 때 밟은 마나 물약은 벨트에 들어갑니다(<a href="@wiki/skills/sorceress/">원소술사</a> 참고).`,
        ),
      ],
    },
    {
      id: 'gold',
      title: line('Gold', '골드'),
      rules: [
        line(
          `Every unique, super uniques, quest uniques and random uniques alike, drops a pile of <b>${BOSS_GOLD.unique}</b> gold, and each act boss <b>${BOSS_GOLD.actBoss}</b>. Any other monster now and then drops <b>${COINS[0]}</b>-<b>${COINS[1]}</b> gold.`,
          `특수 고유 괴물, 퀘스트 고유 괴물, 무작위 고유 괴물을 포함한 모든 고유 괴물은 골드 <b>${BOSS_GOLD.unique}</b> 더미를, 막 우두머리는 <b>${BOSS_GOLD.actBoss}</b> 더미를 떨어뜨립니다. 다른 괴물은 가끔 골드 <b>${COINS[0]}</b>~<b>${COINS[1]}</b>개를 떨어뜨립니다.`,
        ),
        line(
          `Gold piles are <b>${nightmare.gold}×</b> as big on Nightmare and <b>${hell.gold}×</b> in Hell. A chest’s gold is the same on every difficulty. Your Gold Find raises the gold you pick up, and a chest’s.`,
          `골드 더미는 악몽에서 <b>${nightmare.gold}배</b>, 지옥에서 <b>${hell.gold}배</b> 큽니다. 상자의 골드는 모든 난이도에서 같습니다. 골드 획득은 줍는 골드와 상자의 골드를 늘립니다.`,
        ),
        line(
          `The run’s gold is banked as the run ends, and whenever the page is hidden or closed. You spend banked gold at Charsi’s.`,
          `판의 골드는 판이 끝날 때, 그리고 페이지가 가려지거나 닫힐 때마다 보관됩니다. 보관한 골드는 찰시에게서 씁니다.`,
        ),
        line(
          `In a run, the inventory’s gold box counts your banked gold and the run’s gold not yet banked, so a pile you pick up or the loot filter’s sale shows there at once. Between runs it is your banked gold.`,
          `판 중에는 인벤토리의 골드 칸이 보관한 골드에 아직 보관되지 않은 판의 골드를 더해 보여 주므로, 주운 골드 더미나 아이템 필터의 판매 금액이 바로 나타납니다. 판 사이에는 보관한 골드를 보여 줍니다.`,
        ),
        line(
          `In Hardcore, a death loses the gold the run carried. What was banked as the page was hidden stays banked.`,
          `하드코어에서는 죽으면 판에서 가지고 있던 골드를 잃습니다. 페이지가 가려질 때 보관된 골드는 남습니다.`,
        ),
      ],
    },
    {
      id: 'shards',
      title: line('The Worldstone Shards', '세계석 파편'),
      rules: [
        line(
          `Unlike Diablo II, ${SHARD_COUNT} Worldstone Shards lie to be found, one at a time: only the next one lies on any map. Each is a sliver of pale light off your way, which hums within a screen of it. Walk onto it to take it.`,
          `디아블로 II와 달리, 세계석 파편 ${SHARD_COUNT}개를 하나씩 찾을 수 있습니다. 어느 지도에든 다음 파편 하나만 놓입니다. 각 파편은 길에서 벗어난 곳의 희미한 빛 조각이며, 한 화면 안에 들어가면 울리는 소리가 납니다. 밟으면 얻습니다.`,
        ),
        line(
          `Shard 1 lies in Act I on any difficulty, <b>${shard1.min}</b>-<b>${shard1.max}</b> screens off. Shards 2 to 5 lie in Acts II to V in turn on any difficulty, <b>${shard2.min}</b>-<b>${shard2.max}</b> screens off. Shards 6 to ${SHARD_COUNT} lie in any act on Nightmare or Hell, <b>${shard6.min}</b>-<b>${shard6.max}</b> screens off, each guarded by a champion pack that drops no chest. Any Terror tier or run of ${siege.en} can hold the next one, whichever it is.`,
          `파편 1은 모든 난이도의 1막에 <b>${shard1.min}</b>~<b>${shard1.max}</b>화면 떨어진 곳에 있습니다. 파편 2~5는 모든 난이도의 2~5막에 차례로 <b>${shard2.min}</b>~<b>${shard2.max}</b>화면 떨어진 곳에 있습니다. 파편 6~${SHARD_COUNT}은 악몽이나 지옥의 아무 막에 <b>${shard6.min}</b>~<b>${shard6.max}</b>화면 떨어진 곳에 있으며, 상자를 떨어뜨리지 않는 정예 괴물 무리가 지킵니다. 공포 영역 단계나 ${siege.ko}에는 다음 파편이 무엇이든 놓일 수 있습니다.`,
        ),
        line(
          `A shard lies from a moment between <b>${clock(SHARD_WINDOW[0])}</b> and <b>${clock(SHARD_WINDOW[1])}</b> of its act, by the run’s seed: Save and Exit lays the same one the same way.`,
          `파편은 판의 시드에 따라 막의 <b>${clock(SHARD_WINDOW[0])}</b>~<b>${clock(SHARD_WINDOW[1])}</b> 사이 한 시점부터 놓입니다. 저장 후 나가기를 해도 같은 파편이 같은 방식으로 놓입니다.`,
        ),
        line(
          `With all ${SHARD_COUNT} found, Tyrael stands by Baal’s portal and grants you his wings, a look worn hero by hero. They give no stat.`,
          `${SHARD_COUNT}개를 모두 찾으면 티리엘이 바알의 차원문 옆에 서서 그의 날개를 줍니다. 영웅마다 착용하는 외형이며, 능력치는 없습니다.`,
        ),
      ],
    },
    {
      id: 'death',
      title: line('Death', '죽음'),
      rules: [
        line(
          `Your death ends the run when your life reaches 0 with no Resurrect left.`,
          `남은 부활 없이 생명력이 0이 되면 죽고 판이 끝납니다.`,
        ),
        line(
          `Each rank of Charsi’s Resurrect brings you back once a run, at half your life, free of any poison, curse, chill or freeze, with the monsters near you pushed away (not an act boss) and their missiles in flight gone. She sells up to <b>${CHARSI.resurrectRanks}</b> ranks. The HUD shows the Resurrects left.`,
          `찰시의 부활 단계마다 한 판에 한 번, 생명력 절반으로 되살아나며, 걸려 있던 중독, 저주, 냉기, 빙결이 풀리고 가까운 괴물이 밀려나며(막 우두머리는 제외) 날아오던 괴물의 투사체가 사라집니다. 단계는 최대 <b>${CHARSI.resurrectRanks}</b>까지 살 수 있습니다. 남은 부활 횟수가 화면에 표시됩니다.`,
        ),
        line(
          `In Hardcore there is no Resurrect: the first death is for good. See <a href="@wiki/saves/">Saves</a>.`,
          `하드코어에는 부활이 없습니다. 첫 죽음이 영원한 죽음입니다. <a href="@wiki/saves/">저장</a>을 보십시오.`,
        ),
        line(
          `In Softcore a death sends your hero back to the bank: as you stood when you last killed Baal, or to level 1 with none. The death screen says what it cost: “Lost: what you gained since Baal last fell.”`,
          `소프트코어에서는 죽으면 영웅이 저장된 모습으로 돌아갑니다. 마지막으로 바알을 처치했을 때의 모습이며, 처치한 적이 없으면 레벨 1입니다. 사망 화면에 잃은 것이 표시됩니다: “잃은 것: 마지막으로 바알이 쓰러진 뒤 얻은 것.”`,
        ),
        line(
          `A death in a Terror tier costs the tier instead: see <a href="@wiki/terror/">Terror tiers</a>.`,
          `공포 영역 단계에서 죽으면 대신 단계를 잃습니다. <a href="@wiki/terror/">공포 영역 단계</a>를 보십시오.`,
        ),
        line(
          `In Softcore a death in ${siege.en} ends that run with your hero banked as you fell, everything kept but <b>${pct(TIER_DEATH_XP)}</b> of a level’s experience, and its PLAY AGAIN starts ${siege.en} again (<a href="@wiki/the-siege/#end">${siege.en}</a>). A death in ${craft.en} loses the item you were crafting (<a href="@wiki/tools-of-the-trade/">${craft.en}</a>).`,
          `소프트코어에서 ${siege.ko}에서 죽으면 쓰러진 모습 그대로 영웅이 보관되며 판이 끝납니다. 레벨 경험치의 <b>${pct(TIER_DEATH_XP)}</b> 말고는 모두 남고, 다시 플레이는 ${siege.ko}을 다시 시작합니다(<a href="@wiki/the-siege/#end">${siege.ko}</a>). ${craft.ko}에서 죽으면 만들던 아이템을 잃습니다(<a href="@wiki/tools-of-the-trade/">${craft.ko}</a>).`,
        ),
        line(
          `The death screen, “You have died”, names the blow that killed you, then what the death cost, where and when you fell and at what level, the monsters you slew and the gold you found, and a new best time if you set one.`,
          `사망 화면 “사망했습니다”에는 나를 죽인 공격, 죽음으로 잃은 것, 쓰러진 곳과 시간, 레벨, 처치한 괴물 수와 얻은 골드, 그리고 새 최고 기록을 세웠다면 그 기록이 표시됩니다.`,
        ),
        line(
          `It offers PLAY AGAIN, CHARSI’S WARES and the main menu (the Rogue Encampment with the camp). PLAY AGAIN starts another run on the same difficulty, with your hero as it stands after the death.`,
          `다시 플레이, 찰시의 물품, 메인 메뉴(야영지가 있으면 도적 야영지)를 고를 수 있습니다. 다시 플레이는 같은 난이도에서 죽음 뒤의 영웅으로 새 판을 시작합니다.`,
        ),
        line(
          `After a Terror tier death it offers the tier open, CHARSI’S WARES and MAIN MENU. After a Hardcore death it offers only MAIN MENU, and says Diablo II’s “${HARDCORE_DEATH_LINE}” in place of what the death cost.`,
          `공포 영역 단계에서 죽으면 열린 단계, 찰시의 물품, 메인 메뉴를 고를 수 있습니다. 하드코어에서 죽으면 메인 메뉴만 있으며, 잃은 것 대신 디아블로 II의 “${both(HARDCORE_DEATH_LINE).ko ?? HARDCORE_DEATH_LINE}”가 나옵니다.`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'a-run/',
  group: 'start',
  title: { en: 'A run', ko: '한 판의 흐름' },
  sub: { en: 'Five acts to Baal: the field, elites, experience, level-ups, chests, shrines, potions and death.', ko: '바알까지 다섯 막: 필드, 정예, 경험치, 레벨 업, 상자, 신단, 물약, 죽음.' },
  description: 'How a D2 Survivors run plays from Act I to Baal: the acts and their bosses, the field and its elites, the treasure thief, experience, level-ups, chests, shrines, potions, gold and death.',
  covers: [
    'src/game/acts/index.ts',
    'src/game/acts/act1.ts',
    'src/game/acts/act2.ts',
    'src/game/acts/act3.ts',
    'src/game/acts/act4.ts',
    'src/game/acts/act5.ts',
    'src/game/acts/cows.ts',
    'src/game/acts/tristram.ts',
    'src/game/stage.ts',
    'src/game/field.ts',
    'src/game/reach.ts',
    'src/game/elitePacks.ts',
    'src/game/randomUniques.ts',
    'src/game/enemies.ts',
    'src/game/combat.ts',
    'src/game/difficulty.ts',
    'src/game/actPortal.ts',
    'src/game/portal.ts',
    'src/game/exitPortals.ts',
    'src/game/smith.ts',
    'src/game/win.ts',
    'src/game/resume.ts',
    'src/game/thief.ts',
    'src/game/weather.ts',
    'src/game/weatherOption.ts',
    'src/game/experience.ts',
    'src/game/upgrades.ts',
    'src/game/keyRoute.ts',
    'src/game/meta.ts',
    'src/game/shrines.ts',
    'src/game/lighting.ts',
    'tools/extract-scenery.ts',
    'src/game/pickups.ts',
    'src/game/belt.ts',
    'src/game/life.ts',
    'src/game/potionStates.ts',
    'src/game/runSave.ts',
    'src/game/goldDeposit.ts',
    'src/game/shards.ts',
    'src/game/tyrael.ts',
    'src/game/wings.ts',
    'src/game/deathScreen.ts',
    'src/game/hardcoreDeath.ts',
    'src/game/pit.ts',
    'src/game/ending.ts',
    'src/game/cowLevel.ts',
    'src/game/config.ts',
    'src/game/Game.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
