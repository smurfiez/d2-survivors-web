// The wiki's Glossary page (HOR-3887): every term a player meets, one line each, alphabetical, each linking the page
// that explains it. The table's rows are sorted in each language on its own: a row's English cell is the nth term in
// English order and its Korean cell the nth in Korean order, so each language reads alphabetically. The numbers in the
// lines are the game's own.
import { ACT_LENGTH, ACTS, CHAMPION_EVERY } from '../../game/acts/index.ts';
import { SYNERGY_SCALE } from '../../game/classes/kit.ts';
import { kitFor } from '../../game/classes/index.ts';
import { isImmune, resistance, type ResistWorld } from '../../game/combat.ts';
import { CONTINUED_BOSS, CONTINUED_PLAYERS, MAX_PLAYERS, NORMAL_MAX_PLAYERS } from '../../game/difficulty.ts';
import { ELITE_LEVELS } from '../../game/experience.ts';
import { MERC_BACK } from '../../game/merc.ts';
import { FCR_RATE_CAP, FCR_RATE_CEILING } from '../../game/fcr.ts';
import { CHARMS } from '../../game/itemGrid.ts';
import { CRAFT_PICKS, CRAFT_UNLOCK } from '../../game/craft.ts';
import { CRAFT_NAME } from '../../game/craftRun.ts';
import { DESTRUCTION_ESSENCE, ESSENCE, HATRED_ESSENCE, JEWEL, STACK_MOST, TERROR_ESSENCE } from '../../game/items.ts';
import { RUN_LEVEL_KILLS } from '../../game/siege/boons.ts';
import { SIEGE_PACE } from '../../game/siege/pace.ts';
import { INFERNAL_NAME, INFERNAL_UNLOCK, SIEGE_NAME, SIEGE_RULES } from '../../game/siege/siege.ts';
import { MAX_ITEM_LEVEL } from '../../game/pickups.ts';
import { QUESTS } from '../../game/quests.ts';
import { RUNEWORDS } from '../../game/runewordList.ts';
import { SHARD_COUNT } from '../../game/shards.ts';
import { MAX_MOD_POINTS } from '../../game/skillModSave.ts';
import { randomUniqueMods } from '../../game/randomUniques.ts';
import { CRIT_MULTIPLIER } from '../../game/skillDamage.ts';
import { tierLevel } from '../../game/terror.ts';
import { ATTRIBUTE_POINTS, difficultySlots, newBuild, rollChoices, TOME_POINTS } from '../../game/upgrades.ts';
import { TRAINING_LABEL } from '../../game/waypointStarts.ts';
import type { Enemy } from '../../game/types.ts';
import { both, type WikiData } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, WrittenPage } from './types.ts';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
/** A game name in Korean as ko.json has it, else the English. */
const ko = (en: string) => both(en).ko ?? en;

/** A term: its name and its line in both languages, and the page (and section) that explains it. */
interface Term {
  term: Line;
  line: Line;
  path: string;
}

const term = (en: string, koTerm: string, path: string, line: Line): Term => ({ term: { en, ko: koTerm }, line, path });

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

function terms(d: WikiData): Term[] {
  const t = d.terror;
  const start = newBuild(kitFor('sorceress')!);
  const hand = rollChoices(start).length;
  const [normal, nightmare, hell] = (['normal', 'nightmare', 'hell'] as const).map(difficultySlots);
  const bosses = ['Andariel', 'Duriel', 'Mephisto', 'Diablo', 'Baal'];
  const sorceress = d.classes.find((c) => c.id === 'sorceress')!;
  const fireBolt = sorceress.skills.find((s) => s.name.en === 'Fire Bolt')!;
  const catalyst = sorceress.passives.find((p) => p.id === fireBolt.evolution!.passive)!;
  // The fifth a lowering reaches an immune by: -100% takes a 110% immune 20 points down.
  const fifth = Math.round(100 / (110 - lowered(110, 100)));
  const [three, two] = t.fastClears;
  const cowOneIn = Math.round(1 / SIEGE_RULES.cowChance);
  const [fcrHalf, fcrShorter] = [pct(1 - 100 / FCR_RATE_CAP), pct(1 - 100 / FCR_RATE_CEILING)];
  const [modsN, modsM, modsH] = (['normal', 'nightmare', 'hell'] as const).map((x) => randomUniqueMods(x).length);
  const options = [...new Set(d.classes.flatMap((c) => c.skills.map((s) => s.mods.length)).filter((k) => k > 0))].sort((a, c) => a - c);
  const optionsEn = options.length > 1 ? `${options.slice(0, -1).join(', ')} or ${options.at(-1)}` : `${options[0]}`;
  const optionsKo = options.length > 1 ? `${options[0]}~${options.at(-1)}` : `${options[0]}`;
  const flavours = ['Champion', 'Ghostly', 'Fanatic', 'Possessed', 'Berserker'];
  // ko.json's Champion is the monster's rank (정예 괴물); the flavour is 정예, as the Monsters page names it.
  const flavoursKo = flavours.map((f) => (f === 'Champion' ? '정예' : ko(f)));
  const immune = immuneFrom();
  const siege = { en: SIEGE_NAME, ko: ko(SIEGE_NAME) };
  return [
    term('Act', '막', 'a-run/#acts', {
      en: `One of a run’s <b>${ACTS.length}</b> parts, Act I to Act V. Each walks Diablo II’s areas for <b>${clock(ACT_LENGTH)}</b>, then its boss comes.`,
      ko: `판을 이루는 <b>${ACTS.length}</b>개의 부분(1막~5막)입니다. 막마다 디아블로 II의 지역을 <b>${clock(ACT_LENGTH)}</b> 동안 지난 뒤 우두머리가 나옵니다.`,
    }),
    term('Act boss', '막 우두머리', 'a-run/#boss', {
      en: `The boss who ends an act: ${bosses.join(', ')}. His fall opens a red portal: to the next act, or after Baal to Harrogath.`,
      ko: `막을 끝내는 우두머리입니다(${bosses.map(ko).join(', ')}). 그가 쓰러지면 붉은 차원문이 열립니다. 다음 막으로, 바알 뒤에는 ${ko('Harrogath')}로 갑니다.`,
    }),
    term('Affix (item)', '접사(아이템)', 'items/#rarities', {
      en: `A prefix or a suffix on a magic or rare item, as in Diablo II, such as +1 to Fire Skills.`,
      ko: `디아블로 II처럼 마법 아이템과 희귀 아이템에 붙는 접두사나 접미사입니다. 화염 기술 +1 등이 있습니다.`,
    }),
    term('Affix (Terror tier)', '속성(공포 영역 단계)', 'terror/#affixes', {
      en: `One of a Terror tier’s own modifiers, such as ${t.affixes[1].name.en} or Might Aura. Its elite packs carry them, and from tier ${t.hordeFrom} every monster. Each raises the tier’s gold; the rest of a tier’s pay goes by its number.`,
      ko: `공포 영역 단계의 고유한 속성(${t.affixes[1].name.ko ?? t.affixes[1].name.en}, ${ko('Might Aura')} 등)입니다. 단계의 정예 무리가 가지며, ${t.hordeFrom}단계부터는 모든 괴물이 가집니다. 속성마다 단계의 골드가 늘어나며, 나머지 보상은 단계 수에 따릅니다.`,
    }),
    term('AUTO STATS', '능력치 자동 배분', 'attributes/#spending', {
      en: `The option that spends your stat points for you as they come, on the attribute your damage grows with and on Vitality.`,
      ko: `능력치 포인트가 생기는 즉시 대신 써 주는 설정입니다. 피해가 따르는 능력치와 활력에 나눠 씁니다.`,
    }),
    term('Banish', ko('Banish'), 'skill-systems/#cards', {
      en: `Takes a card out of your level-ups and chests for the rest of the run, until it goes on past Baal. A run has <b>${start.banishes}</b>, more with Charsi’s ranks.`,
      ko: `카드를 레벨 업과 상자에서 빼며, 판이 끝나거나 바알을 지나 다음 난이도로 갈 때까지 유지됩니다. 한 판에 <b>${start.banishes}</b>번이며, 찰시의 단계로 늘어납니다.`,
    }),
    term('Banked gold', '보관한 골드', 'a-run/#gold', {
      en: `The gold you have between runs. A run’s gold goes into it as the run ends, and you spend it in the camp.`,
      ko: `판과 판 사이에 가진 골드입니다. 판의 골드는 판이 끝날 때 보관되며, 야영지에서 씁니다.`,
    }),
    term('Banked hero', '보관된 영웅', 'saves/#one-hero', {
      en: `Your hero as you stood the last time you killed Baal, cleared a Terror tier or ended a run of ${siege.en}, or as a new start ended your saved Terror tier or ${siege.en} run further along. A new run starts from it, and a Softcore death sends you back to it.`,
      ko: `마지막으로 바알을 처치하거나 공포 영역 단계를 클리어하거나 ${siege.ko} 판을 끝냈을 때, 또는 새 시작으로 끝낸 저장된 공포 영역 단계나 ${siege.ko} 판이 더 앞서 있었을 때의 영웅입니다. 새 판은 이 상태에서 시작하며, 소프트코어에서 죽으면 이 상태로 돌아갑니다.`,
    }),
    term('Breaking immunity', '면역 깨기', 'damage/#resistances', {
      en: `Lowering an immune monster’s resistance under ${immune}% so it takes some of that damage. On an immune monster each lowering counts at a ${fifth === 5 ? 'fifth' : `1/${fifth}`} of its value.`,
      ko: `면역인 괴물의 저항을 ${immune}% 아래로 낮춰 그 피해를 조금이라도 받게 하는 것입니다. 면역인 괴물에게는 저항 감소가 수치의 ${fifth}분의 1만 적용됩니다.`,
    }),
    term('Card', '카드', 'a-run/#level-ups', {
      en: `One of the <b>${hand}</b> picks a level-up offers: a new skill or passive, a level of one you hold, stat points or +1 to a tree.`,
      ko: `레벨 업이 보여 주는 <b>${hand}</b>가지 선택지 중 하나입니다. 새 기술이나 지속 효과, 가진 것의 레벨, 능력치 포인트, 트리 +1이 있습니다.`,
    }),
    term('Catalyst', '촉매', 'skill-systems/#evolutions', {
      en: `The passive a skill needs you to hold to evolve: ${catalyst.name.en} for ${fireBolt.name.en}.`,
      ko: `기술이 진화하려면 가지고 있어야 하는 지속 효과입니다. ${fireBolt.name.ko ?? fireBolt.name.en}의 촉매는 ${catalyst.name.ko ?? catalyst.name.en}입니다.`,
    }),
    term('Champion', '정예 괴물', 'monsters/#champions', {
      en: `A monster of a champion pack: ${flavours.slice(0, -1).join(', ')} or ${flavours.at(-1)}, <b>${ELITE_LEVELS.champion}</b> levels above its kind.`,
      ko: `정예 괴물 무리의 괴물입니다. ${flavoursKo.join(', ')} 중 하나이며, 같은 종류보다 <b>${ELITE_LEVELS.champion}</b>레벨 높습니다.`,
    }),
    term('Charms window', '부적 창', 'items/#charms', {
      en: `Your own <b>${CHARMS.columns}×${CHARMS.rows}</b> grid in the paper doll’s place (H). A charm counts only while it lies there.`,
      ko: `캐릭터 그림 자리에 열리는 나만의 <b>${CHARMS.columns}×${CHARMS.rows}</b> 칸(H)입니다. 부적은 여기에 있을 때만 효과가 있습니다.`,
    }),
    term('Charsi’s ranks', '찰시의 단계', 'camp/#ranks', {
      en: `Upgrades for good that Charsi sells for banked gold, such as <b>+${ATTRIBUTE_POINTS}</b> starting Strength a rank. They serve every hero of the save, from the next run, or the run you continue past Baal.`,
      ko: `찰시가 보관한 골드로 파는 영구 업그레이드입니다(단계마다 시작 힘 <b>+${ATTRIBUTE_POINTS}</b> 등). 저장 데이터의 모든 영웅에게 적용되며, 다음 판이나 바알을 지나 이어 가는 판부터 작동합니다.`,
    }),
    term('Chest', ko('Chest'), 'a-run/#chests', {
      en: `What act bosses, super uniques, quest uniques and the champion pack the act sends every <b>${CHAMPION_EVERY}</b> seconds drop. It gives level-ups taken at once, or evolves a skill that is ready, and gold. In a Terror tier an elite’s chest evolves a skill that is ready, or else holds two potions. The chests lying on the field are Diablo II’s own: kicked open as a barrel is, for gold, a potion or now and then an item.`,
      ko: `막 우두머리, 특수 고유 괴물, 퀘스트 고유 괴물, 막이 <b>${CHAMPION_EVERY}</b>초마다 보내는 정예 괴물 무리가 떨어뜨립니다. 즉시 적용되는 레벨 업을 주거나 준비된 기술을 진화시키며, 골드도 줍니다. 공포 영역 단계에서 정예의 상자는 준비된 기술을 진화시키고, 그렇지 않으면 물약 두 개를 줍니다. 필드에 놓인 상자는 디아블로 II의 상자로, 통처럼 차서 열면 골드나 물약, 가끔 아이템이 나옵니다.`,
    }),
    term('CONTINUE', ko('CONTINUE'), 'saves/#continue', {
      en: `The waypoint’s row for your saved run: it starts that act over, with the level and build you had as it began.`,
      ko: `웨이포인트의 저장된 판 줄입니다. 그 막을 처음부터 다시 시작하며, 막이 시작될 때의 레벨과 빌드를 가집니다.`,
    }),
    term('Continued run', '계속한 판', 'a-run/#baal', {
      en: `A run gone on past Baal into the next difficulty: /players <b>${CONTINUED_PLAYERS}</b>, and act bosses with <b>${CONTINUED_BOSS.life}×</b> their life. Every Nightmare and Hell run with your banked hero plays as one, from the waypoint too. A new hero at level 1 there doesn’t.`,
      ko: `바알을 지나 다음 난이도로 이어간 판입니다. /players <b>${CONTINUED_PLAYERS}</b>이며, 막 우두머리의 생명력이 <b>${CONTINUED_BOSS.life}배</b>입니다. 보관된 영웅으로 하는 악몽과 지옥의 모든 판은 웨이포인트에서 시작해도 이렇게 진행됩니다. 그곳의 레벨 1 새 영웅은 그렇지 않습니다.`,
    }),
    term('Cow tier', ko('The Cow Tier'), 'difficulties/#cow-tier', {
      en: `The Secret Cow Level played at a tier, behind a red portal of ${siege.en}: <b>1 in ${cowOneIn}</b> a portal, or, when none is, one of the three at random while you carry Wirt’s Leg in your inventory. The Terror tiers no longer offer it.`,
      ko: `${siege.ko}의 붉은 차원문 너머에서 단계로 플레이하는 ${ko('The Secret Cow Level')}입니다. 차원문마다 <b>${cowOneIn}분의 1</b> 확률이며, 그런 차원문이 없을 때 ${ko("Wirt's Leg")}을 인벤토리에 가지고 있으면 셋 중 무작위로 한 차원문이 됩니다. 공포 영역 단계에서는 더 이상 제안되지 않습니다.`,
    }),
    term('Critical strike', '치명타', 'damage/#your-damage', {
      en: `A hit for <b>${CRIT_MULTIPLIER}</b> times its physical damage, with a gold flash. Most weapon skills and a few other physical skills can critically strike.`,
      ko: `물리 피해를 <b>${CRIT_MULTIPLIER}</b>배로 주는 공격으로, 금색으로 번쩍입니다. 대부분의 무기 기술과 일부 다른 물리 기술만 치명타를 낼 수 있습니다.`,
    }),
    term('Dark Wanderer', ko('Dark Wanderer'), 'camp/#dark-wanderer', {
      en: `The figure by the camp’s bonfire who takes you between your Softcore and Hardcore saves.`,
      ko: `야영지 모닥불 옆에서 소프트코어와 하드코어 저장 데이터 사이를 오가게 해 주는 인물입니다.`,
    }),
    term('Difficulty', '난이도', 'difficulties/', {
      en: `Normal, Nightmare or Hell. A difficulty’s Baal opens the next for that class, and Hell’s Baal opens the Terror tiers and ${siege.en}.`,
      ko: `보통, 악몽, 지옥입니다. 한 난이도의 바알을 처치하면 그 직업의 다음 난이도가 열리고, 지옥의 바알은 공포 영역 단계와 ${siege.ko}을 엽니다.`,
    }),
    term('Elite pack', '정예 무리', 'a-run/#elites', {
      en: `A champion pack, or a unique with its minions. The act sends a champion pack every <b>${CHAMPION_EVERY}</b> seconds, and the field brings more as Diablo II’s areas place them.`,
      ko: `정예 괴물 무리, 또는 하수인을 거느린 고유 괴물입니다. 막은 <b>${CHAMPION_EVERY}</b>초마다 정예 무리를 보내며, 필드는 디아블로 II의 지역 배치대로 더 데려옵니다.`,
    }),
    term('Evolution', ko('Evolution'), 'skill-systems/#evolutions', {
      en: `A skill’s next form, given by a chest once the skill is at its max level, its catalyst held and your level high enough. It has one level.`,
      ko: `기술의 다음 형태입니다. 기술이 최대 레벨이고 촉매를 가지고 있으며 레벨이 충분하면 상자가 진화시킵니다. 레벨은 하나입니다.`,
    }),
    term('Experience gem', '경험치 보석', 'a-run/#experience', {
      en: `What each kill leaves. Come within your pickup radius and it flies to you with the kill’s experience.`,
      ko: `처치할 때마다 떨어지는 보석입니다. 줍기 범위 안에 들어가면 처치의 경험치를 가지고 날아옵니다.`,
    }),
    term('Fast clear', '빠른 클리어', 'terror/#climb', {
      en: `A Terror tier cleared under <b>${clock(three.under)}</b> opens the tier ${three.jump} up, and under <b>${clock(two.under)}</b> the tier ${two.jump} up.`,
      ko: `공포 영역 단계를 <b>${clock(three.under)}</b> 미만에 클리어하면 ${three.jump}단계 위, <b>${clock(two.under)}</b> 미만이면 ${two.jump}단계 위가 열립니다.`,
    }),
    term('Faster Cast Rate', '시전 속도 증가', 'stats/#skills-and-speed', {
      en: `Shortens every spell’s recharge, with diminishing returns, up to <b>${fcrHalf}</b> shorter; a Sorceress’s, a Necromancer’s, a Druid’s or an Assassin’s at half past it, up to <b>${fcrShorter}</b>. More with Charsi’s ranks. Items’ Faster Cast Rate doesn’t speed weapon attacks: Increased Attack Speed does.`,
      ko: `모든 주문의 재사용 대기 시간을 줄이며, 수확 체감이 있고 최대 <b>${fcrHalf}</b>까지 줄어듭니다. 원소술사, 강령술사, 드루이드, 암살자는 그 위로 절반만 적용되어 최대 <b>${fcrShorter}</b>까지 줄어듭니다. 찰시의 단계로 더 줄어듭니다. 아이템의 시전 속도는 무기 공격을 빠르게 하지 않으며, 공격 속도가 빠르게 합니다.`,
    }),
    term('Field', '필드', 'a-run/#field', {
      en: `The monsters round you in a run, kept topped up to a floor that climbs over each act.`,
      ko: `판에서 나를 둘러싼 괴물들입니다. 막이 진행될수록 올라가는 최소 수만큼 계속 채워집니다.`,
    }),
    term('Gamble', ko('Gamble'), 'camp/#gambling', {
      en: `Buying an unidentified base from Gheed, or a smith’s gamble tab. The bases are Diablo II 1.14’s gamble list, some turned exceptional or elite. It comes out magic, rare, set or unique.`,
      ko: `기드나 대장장이의 도박 탭에서 미확인 기본 아이템을 사는 것입니다. 기본 아이템은 디아블로 II 1.14의 도박 목록이며, 일부는 익셉셔널이나 엘리트가 됩니다. 마법, 희귀, 세트, 고유 아이템 중 하나가 나옵니다.`,
    }),
    term('Gamble level', '도박 레벨', 'camp/#gambling', {
      en: `The level your gambles and Imbues roll at: the item level drops have as far into a run as the save’s longest run on a difficulty your class has open, or its best Terror tier’s monster level, the highest of them, up to <b>${MAX_ITEM_LEVEL}</b>.`,
      ko: `도박과 마법 부여 아이템이 정해지는 레벨입니다. 내 직업이 연 난이도마다 저장 데이터의 가장 긴 판이 간 곳까지의 아이템 레벨, 또는 내 직업의 최고 공포 영역 단계의 괴물 레벨 중 가장 높은 것이며, 최대 <b>${MAX_ITEM_LEVEL}</b>입니다.`,
    }),
    term('Gheed’s Fortune', ko("Gheed's Fortune"), 'items/#charms', {
      en: `The one unique charm monsters drop, a Grand Charm. Its Reduces all Vendor Prices, added to the worn gear’s, takes that share off the camp’s gear, gambles and Imbues, but not off Charsi’s ranks or Akara’s potions.`,
      ko: `괴물이 떨어뜨리는 유일한 고유 부적으로, ${ko('Grand Charm')}입니다. 상점 물품 가격 하락이 착용한 장비의 것과 더해져 야영지의 장비, 도박, 마법 부여 가격을 그만큼 줄이며, 찰시의 단계와 아카라의 물약 가격은 줄이지 않습니다.`,
    }),
    term('Diablo Clone', '디아블로 클론', 'ubers/#diablo-clone', {
      en: `Diablo, called into your hero’s next Terror tier by a Stone of Jordan sold while the tiers are open. He comes in a super unique’s place and drops Annihilus.`,
      ko: `공포 영역 단계가 열린 상태에서 요르단의 반지를 팔면 영웅의 다음 단계에 불려 오는 디아블로입니다. 특수 고유 괴물 자리에 나오며 ${ko('Annihilus')}를 떨어뜨립니다.`,
    }),
    term('Hardcore', ko('Hardcore'), 'hardcore/', {
      en: `The save where a hero’s first death is for good. It is apart from Softcore’s save: nothing crosses between them.`,
      ko: `영웅이 한 번 죽으면 영원히 죽는 저장 데이터입니다. 소프트코어 저장 데이터와 따로이며, 둘 사이에 오가는 것은 없습니다.`,
    }),
    term('Horadric Codex', ko('Horadric Codex'), 'skill-systems/#modifiers', {
      en: `A rare drop that gives one skill modifier point, up to <b>${MAX_MOD_POINTS}</b> a class. A run never drops two. In a Terror tier only its boss drops one.`,
      ko: `기술 변형 포인트 하나를 주는 드문 드롭으로, 직업마다 최대 <b>${MAX_MOD_POINTS}</b>입니다. 한 판에 두 개는 나오지 않습니다. 공포 영역 단계에서는 우두머리만 떨어뜨립니다.`,
    }),
    term('Immunity', '면역', 'damage/#resistances', {
      en: `A monster’s resistance of ${immune}% or more to a type: it takes none of it, not even a chill.`,
      ko: `괴물의 한 피해 종류에 대한 저항이 ${immune}% 이상인 상태입니다. 그 피해를 전혀 받지 않으며, 냉기 감속도 걸리지 않습니다.`,
    }),
    term('Imbue', '마법 부여', 'camp/#imbue', {
      en: `Charsi makes the white base she shows one of that base’s uniques at your gamble level (a rare, if none is in reach yet), for a price that rises with each Imbue.`,
      ko: `찰시가 보여 주는 흰색 기본 아이템을 도박 레벨에서 그 기본 아이템의 고유 아이템으로 만들어 줍니다(아직 닿는 고유 아이템이 없으면 희귀 아이템). 가격은 마법 부여를 할 때마다 오릅니다.`,
    }),
    term('Item level', '아이템 레벨', 'items/#item-level', {
      en: `The level a drop rolls at: its area’s monster level on the difficulty you play, <b>${ELITE_LEVELS.champion}</b> more from a champion and <b>${ELITE_LEVELS.unique}</b> from a unique, an act boss’s own level, up to <b>${MAX_ITEM_LEVEL}</b>. It decides which uniques, set items and affixes the item can be.`,
      ko: `드롭이 정해지는 레벨입니다. 플레이하는 난이도의 지역 괴물 레벨이며, 정예 괴물의 드롭은 <b>${ELITE_LEVELS.champion}</b>, 고유 괴물의 드롭은 <b>${ELITE_LEVELS.unique}</b> 더 높고, 막 우두머리는 자기 레벨이며, 최대 <b>${MAX_ITEM_LEVEL}</b>입니다. 아이템이 될 수 있는 고유 아이템, 세트 아이템, 접사를 정합니다.`,
    }),
    term(JEWEL, ko(JEWEL), 'items/#sockets', {
      en: `Diablo II’s magic or rare item that fills a socket. Put down on an item with an empty one, it goes in, and its stats count while that item is worn. Another jewel put down on it takes its place.`,
      ko: `홈을 채우는 디아블로 II의 마법 또는 희귀 아이템입니다. 빈 홈이 있는 아이템 위에 내려놓으면 들어가며, 그 아이템을 착용하는 동안 효과가 적용됩니다. 다른 주얼을 그 위에 내려놓으면 자리를 바꿉니다.`,
    }),
    term(ESSENCE, ko(ESSENCE), 'items/#sockets', {
      en: `A drop of the Terror tiers’ and ${siege.en}’s act bosses, and ${CRAFT_NAME}’s, that gives an item sockets, as Diablo II’s Larzuk does. It stacks to <b>${STACK_MOST}</b>.`,
      ko: `공포 영역 단계와 ${siege.ko}의 막 우두머리, ${ko(CRAFT_NAME)}에서 떨어지며, 디아블로 II의 ${ko('Larzuk')}처럼 아이템에 홈을 냅니다. <b>${STACK_MOST}</b>개까지 쌓입니다.`,
    }),
    term(TERROR_ESSENCE, ko(TERROR_ESSENCE), 'charsis-forge/#essence', {
      en: `A drop of the Terror tiers’ and ${siege.en}’s bosses, now and then beside their items, and the treasure thief’s, that pays for Charsi’s Forge: Temper, Undo, Clean, the Hellforge and Upgrade. It stacks to <b>${STACK_MOST}</b>.`,
      ko: `공포 영역 단계와 ${siege.ko}의 우두머리, 보물 도둑이 떨어뜨리고 가끔 아이템 옆에도 놓이며, 찰시의 대장간(강화, 되돌리기, 초기화, 지옥 대장간, 업그레이드)의 값으로 씁니다. <b>${STACK_MOST}</b>개까지 쌓입니다.`,
    }),
    term(HATRED_ESSENCE, ko(HATRED_ESSENCE), 'tools-of-the-trade/#currencies', {
      en: `${CRAFT_NAME}’s drop that deals a pick’s cards again. It stacks to <b>${STACK_MOST}</b>.`,
      ko: `${ko(CRAFT_NAME)}에서 떨어지며, 선택의 카드를 다시 받는 데 씁니다. <b>${STACK_MOST}</b>개까지 쌓입니다.`,
    }),
    term(DESTRUCTION_ESSENCE, ko(DESTRUCTION_ESSENCE), 'tools-of-the-trade/#currencies', {
      en: `${CRAFT_NAME}’s drop that raises a card one tier, as far as unique. It stacks to <b>${STACK_MOST}</b>.`,
      ko: `${ko(CRAFT_NAME)}에서 떨어지며, 카드를 한 등급 올리는 데 씁니다(고유까지). <b>${STACK_MOST}</b>개까지 쌓입니다.`,
    }),
    term('Temper', '강화', 'charsis-forge/#temper', {
      en: `Charsi’s Forge raising one line of an item, up to the item’s own cap of tempers. A tempered line is orange, with how many times after it: ×3. The item’s box reads how many it holds against its cap: Tempered (3/6).`,
      ko: `찰시의 대장간에서 아이템의 줄 하나를 올리는 것이며, 아이템마다 정해진 강화 상한까지입니다. 강화된 줄은 주황색이며, 강화 횟수가 뒤에 붙습니다(×3). 아이템 설명에는 가진 강화 횟수와 상한이 표시됩니다(강화 (3/6)).`,
    }),
    term('Boards', '순위표', 'leaderboard-rules/', {
      en: `Online play’s boards: the fastest clears, one for each Terror tier, Softcore’s and Hardcore’s apart, ${siege.en} on none, in the book on its stand in the online camp and on the website’s boards page.`,
      ko: `온라인 플레이의 순위표입니다. 공포 영역 단계마다 가장 빠른 클리어가 오르며, 소프트코어와 하드코어가 따로 있고, ${siege.ko}에는 순위표가 없습니다. 온라인 야영지의 받침대 위 책과 웹사이트의 순위표 페이지에 있습니다.`,
    }),
    term('Lam Esen’s Tome', ko("Lam Esen's Tome"), 'quests/#rewards', {
      en: `Deckard Cain’s reward for some quests: read, it gives <b>+${TOME_POINTS}</b> to the attribute you choose, for good, in every run of your class.`,
      ko: `데커드 케인의 일부 퀘스트 보상입니다. 읽으면 고른 능력치가 <b>+${TOME_POINTS}</b> 영구히 오르며, 그 직업의 모든 판에 적용됩니다.`,
    }),
    term('Loot filter', ko('LOOT FILTER'), 'items/#loot-filter', {
      en: `Your setting for what happens to gear you walk onto: PICK UP, KEEP, HIDDEN or SELL, line by line.`,
      ko: `밟은 장비를 어떻게 할지 정하는 설정입니다. 줄마다 줍기, ${ko('KEEP')}, ${ko('HIDDEN')}, 판매 중 하나를 고릅니다.`,
    }),
    term('Magic Find', ko('Magic Find'), 'items/#magic-find', {
      en: `Raises the chance an item dropped is magic, rare, set or unique, less and less for the rarer ones, as in Diablo II.`,
      ko: `떨어진 아이템이 마법, 희귀, 세트, 고유 아이템일 확률을 올립니다. 디아블로 II처럼 드문 등급일수록 덜 적용됩니다.`,
    }),
    term('Mercenary', ko('Mercenary'), 'mercenaries/', {
      en: `Diablo II’s hireling, hired from Kashya: he fights at your side at your level, and can fall, getting up on his own after <b>${MERC_BACK}</b> seconds.`,
      ko: `카샤에게서 고용하는 디아블로 II의 용병입니다. 내 레벨로 옆에서 싸우며, 쓰러질 수 있고 <b>${MERC_BACK}</b>초 뒤 스스로 일어납니다.`,
    }),
    term('Mod (monster)', '속성(괴물)', 'monsters/#mods', {
      en: `A champion’s or a unique monster’s Diablo II modifier, such as Extra Strong or Fire Enchanted. A random unique has <b>${modsN}</b> on Normal, <b>${modsM}</b> on Nightmare and <b>${modsH}</b> in Hell.`,
      ko: `정예 괴물이나 고유 괴물의 디아블로 II 속성입니다(${ko('Extra Strong')}, ${ko('Fire Enchanted')} 등). 무작위 고유 괴물은 보통에서 <b>${modsN}</b>개, 악몽에서 <b>${modsM}</b>개, 지옥에서 <b>${modsH}</b>개를 가집니다.`,
    }),
    term('Monster level', '괴물 레벨', 'monsters/#level', {
      en: `A monster’s Diablo II level: its own on Normal, its area’s on Nightmare and Hell, <b>${ELITE_LEVELS.champion}</b> more for a champion, <b>${ELITE_LEVELS.unique}</b> for a unique, <b>${tierLevel(0)}</b> + the tier in a Terror tier and in ${siege.en}. Act bosses and super uniques can rise to meet your level. Its life, damage and experience go by it.`,
      ko: `괴물의 디아블로 II 레벨입니다. 보통에서는 괴물 자신의 레벨, 악몽과 지옥에서는 지역 레벨이며, 정예 괴물은 <b>${ELITE_LEVELS.champion}</b>, 고유 괴물은 <b>${ELITE_LEVELS.unique}</b> 더 높고, 공포 영역 단계와 ${siege.ko}에서는 <b>${tierLevel(0)}</b> + 단계입니다. 막 우두머리와 특수 고유 괴물은 내 레벨에 맞춰 오를 수 있습니다. 생명력, 피해, 경험치가 이 레벨을 따릅니다.`,
    }),
    term('/players', '/players', 'monsters/#players', {
      en: `Diablo II’s setting for more players in a game, which gives monsters more life and experience. Normal climbs from <b>1</b> to <b>${NORMAL_MAX_PLAYERS}</b> over each act, Nightmare and Hell play at <b>${CONTINUED_PLAYERS}</b> (a new hero at level 1 there climbs to <b>${MAX_PLAYERS}</b>), and a Terror tier at <b>${t.rows[0].players}</b>, one more each tier.`,
      ko: `게임의 플레이어 수를 늘리는 디아블로 II의 설정으로, 괴물의 생명력과 경험치를 올립니다. 보통은 막마다 <b>1</b>에서 <b>${NORMAL_MAX_PLAYERS}</b>까지 오르고, 악몽과 지옥은 <b>${CONTINUED_PLAYERS}</b>(그곳의 레벨 1 새 영웅은 <b>${MAX_PLAYERS}</b>까지 오름), 공포 영역 단계는 <b>${t.rows[0].players}</b>에서 단계마다 하나씩 오릅니다.`,
    }),
    term('Quest', '퀘스트', 'quests/', {
      en: `One of Deckard Cain’s <b>${QUESTS.length}</b> feats, done in a run. Each pays its reward once, to your class.`,
      ko: `데커드 케인의 업적 <b>${QUESTS.length}</b>개 중 하나로, 판 안에서 이룹니다. 직업마다 한 번 보상을 줍니다.`,
    }),
    term('Quest unique', '퀘스트 고유 괴물', 'monsters/#named', {
      en: `A named monster of a Diablo II quest, such as Blood Raven or Izual, who comes at a set time of its act. It drops a chest.`,
      ko: `디아블로 II 퀘스트의 이름 있는 괴물(${ko('Blood Raven')}, ${ko('Izual')} 등)로, 막의 정해진 시간에 나옵니다. 상자를 떨어뜨립니다.`,
    }),
    term('Recharge', '재사용 대기 시간', 'skill-systems/#casting', {
      en: `The time between a skill’s casts. Faster Cast Rate shortens a spell’s, Increased Attack Speed a weapon attack’s.`,
      ko: `기술이 다시 시전될 때까지의 시간입니다. 시전 속도 증가는 주문의, 공격 속도는 무기 공격의 재사용 대기 시간을 줄입니다.`,
    }),
    term('Re-draft', ko('Re-draft your skills'), 'camp/#re-draft', {
      en: `Akara gives back every pick your hero made, to draft again at the same level. A Token of Absolution does the same, free.`,
      ko: `아카라가 영웅이 고른 것을 모두 돌려주고, 현재 레벨에서 다시 고르게 합니다. ${ko('Token of Absolution')}도 같은 일을 무료로 합니다.`,
    }),
    term('Replay', ko('Replay a cleared tier'), 'terror/#climb', {
      en: `Playing a Terror tier your climb has cleared again, from the waypoint. It opens no tier, and a death there costs only the experience.`,
      ko: `등반에서 클리어한 공포 영역 단계를 웨이포인트에서 다시 플레이하는 것입니다. 새 단계는 열리지 않으며, 죽으면 경험치만 잃습니다.`,
    }),
    term('Reroll', ko('Reroll'), 'a-run/#level-ups', {
      en: `Draws new cards for a level-up. A run has <b>${start.rerolls}</b>, more with Charsi’s ranks.`,
      ko: `레벨 업 카드를 새로 뽑습니다. 한 판에 <b>${start.rerolls}</b>번이며, 찰시의 단계로 늘어납니다.`,
    }),
    term('Rest', '휴식', 'skill-systems/#casting', {
      en: `A right-click on a skill’s slot rests it: it keeps its level and slot but doesn’t cast until you take it up again.`,
      ko: `기술 칸을 마우스 오른쪽 버튼으로 클릭하면 휴식시킵니다. 레벨과 칸은 그대로이며, 다시 사용할 때까지 시전되지 않습니다.`,
    }),
    term('Resurrect', ko('Resurrect'), 'a-run/#death', {
      en: `Charsi’s rank that brings you back once a run, at half your life. Hardcore has none.`,
      ko: `판마다 한 번 생명력 절반으로 되살려 주는 찰시의 단계입니다. 하드코어에는 없습니다.`,
    }),
    term('Retired hero', '은퇴한 영웅', 'camp/#earlier-heroes', {
      en: `A hero Akara has started over, or swapped out for an earlier one. That hero is kept, never deleted, and in Softcore Akara can swap the hero back in.`,
      ko: `아카라가 다시 시작하게 했거나 이전 영웅과 교체한 영웅입니다. 지워지지 않고 남으며, 소프트코어에서는 아카라가 다시 바꿔 넣을 수 있습니다.`,
    }),
    term('Runeword', '룬어', 'items/runewords/', {
      en: `One of the <b>${RUNEWORDS.length}</b> runewords of Diablo II and D2R, in gold. It drops already made, its runes in its sockets, as a unique does.`,
      ko: `디아블로 II와 D2R의 룬어 <b>${RUNEWORDS.length}</b>개 중 하나로, 이름이 금색입니다. 고유 아이템처럼 홈에 룬이 박힌 완성된 채로 떨어집니다.`,
    }),
    term('Run', '판', 'a-run/', {
      en: `One game: from the waypoint, the ${ACTS.length} acts to Baal, one Terror tier or a run of ${siege.en}; from Charsi, a ${CRAFT_NAME} run. It ends with your death, or when you end it; past Baal it can go on into the next difficulty.`,
      ko: `한 번의 게임입니다. 웨이포인트에서 시작하는 바알까지의 ${ACTS.length}개 막, 공포 영역 단계 하나, ${siege.ko} 판, 또는 찰시에게서 시작하는 ${ko(CRAFT_NAME)} 판입니다. 내가 죽거나 내가 끝내면 끝납니다. 바알 뒤에는 다음 난이도로 이어 갈 수 있습니다.`,
    }),
    term('Saved run', '저장된 판', 'saves/#saving-a-run', {
      en: `Your run as its act began, saved as each act begins (but a new hero’s first Act I). CONTINUE plays it.`,
      ko: `막이 시작될 때의 판으로, 막이 시작될 때마다 저장됩니다(새 영웅의 첫 1막은 제외). 계속으로 이어서 합니다.`,
    }),
    term('Skill modifier', '기술 변형', 'skill-systems/#modifiers', {
      en: `One of a skill’s ${optionsEn} options, turned on with a point from a Horadric Codex. It works in every run that holds the skill.`,
      ko: `기술의 선택지 ${optionsKo}개 중 하나로, 호라드림의 고서에서 얻은 포인트로 켭니다. 그 기술을 가진 모든 판에서 작동합니다.`,
    }),
    term('Skill tree', '기술 트리', 'skills/', {
      en: `One of your class’s three groups of skills, as in Diablo II. +1 to a tree raises every skill and passive you hold on it.`,
      ko: `디아블로 II처럼 직업의 기술을 나눈 세 묶음 중 하나입니다. 트리 +1은 그 트리에서 가진 모든 기술과 지속 효과를 올립니다.`,
    }),
    term('Skip', ko('Skip'), 'skill-systems/#cards', {
      en: `Closes a level-up’s cards with no pick: that level’s pick is gone. A run has <b>${start.skips}</b>, more with Charsi’s ranks.`,
      ko: `레벨 업 카드를 고르지 않고 닫습니다. 그 레벨의 선택은 사라집니다. 한 판에 <b>${start.skips}</b>번이며, 찰시의 단계로 늘어납니다.`,
    }),
    term('Slot', '칸', 'skill-systems/#cards', {
      en: `A place for a skill or a passive in your build: <b>${normal}</b> of each on Normal, <b>${nightmare}</b> on Nightmare and <b>${hell}</b> in Hell.`,
      ko: `빌드에서 기술이나 지속 효과가 들어가는 자리입니다. 종류마다 보통 <b>${normal}</b>, 악몽 <b>${nightmare}</b>, 지옥 <b>${hell}</b>칸입니다.`,
    }),
    term('Softcore', ko('Softcore'), 'saves/#softcore-and-hardcore', {
      en: `The usual save: a death ends the run and sends your hero back to the bank.`,
      ko: `기본 저장 데이터입니다. 죽으면 판이 끝나고 영웅은 보관된 상태로 돌아갑니다.`,
    }),
    term('Stamina bar', '지구력 막대', 'a-run/#acts', {
      en: `The control panel’s bar that runs down over the act. When it runs out, the act boss comes.`,
      ko: `막이 진행되는 동안 줄어드는 조작판의 막대입니다. 다 줄면 막 우두머리가 나옵니다.`,
    }),
    term('Start over at level 1', ko('Start over at level 1'), 'camp/#start-over', {
      en: `Akara starts your hero again at level 1 on Normal, free, with your gear kept. The old hero is retired.`,
      ko: `아카라가 영웅을 보통의 레벨 1부터 무료로 다시 시작하게 합니다. 장비는 남으며, 이전 영웅은 은퇴합니다.`,
    }),
    term('Stat points', '능력치 포인트', 'attributes/#points', {
      en: `Points to put in Strength, Dexterity, Vitality or Energy: <b>${ATTRIBUTE_POINTS}</b> a card, up to Diablo II’s for your level.`,
      ko: `힘, 민첩, 활력, 에너지에 넣는 포인트입니다. 카드마다 <b>${ATTRIBUTE_POINTS}</b>이며, 내 레벨의 디아블로 II 한도까지입니다.`,
    }),
    term('Super unique', '특수 고유 괴물', 'monsters/#named', {
      en: `One of Diablo II’s named monsters, such as Corpsefire or Pindleskin, who comes at a set time of its act with its own mods and minions. It drops a chest.`,
      ko: `디아블로 II의 이름 있는 괴물(${ko('Corpsefire')}, ${ko('Pindleskin')} 등)로, 막의 정해진 시간에 고유한 속성과 하수인을 데리고 나옵니다. 상자를 떨어뜨립니다.`,
    }),
    term('Synergy', '시너지', 'skill-systems/#synergies', {
      en: `A skill or passive whose learned levels raise another skill’s damage, at <b>${pct(SYNERGY_SCALE)}</b> of Diablo II’s percent.`,
      ko: `배운 레벨이 다른 기술의 피해를 올리는 기술이나 지속 효과입니다. 디아블로 II 비율의 <b>${pct(SYNERGY_SCALE)}</b>입니다.`,
    }),
    term('Terror tier', '공포 영역 단계', 'terror/', {
      en: `Hell’s endgame climb, open once Hell’s Baal falls: one act in <b>${t.waves.count}</b> waves that drop loot all run, a boss on a <b>${clock(t.limit)}</b> clock, and a climb with no top.`,
      ko: `지옥의 바알을 쓰러뜨리면 열리는 최종 콘텐츠의 등반 모드입니다. 판 내내 전리품이 떨어지는 웨이브 <b>${t.waves.count}</b>개의 막 하나, <b>${clock(t.limit)}</b> 제한 시간 안의 우두머리, 끝없는 등반입니다.`,
    }),
    term('Token of Absolution', ko('Token of Absolution'), 'quests/#rewards', {
      en: `Deckard Cain’s reward for some quests: a free re-draft of your hero, in a run or the camp.`,
      ko: `데커드 케인의 일부 퀘스트 보상입니다. 판이나 야영지에서 영웅을 무료로 다시 뽑습니다.`,
    }),
    term(TRAINING_LABEL, ko(TRAINING_LABEL), 'camp/#training', {
      en: `The waypoint’s last row on Act V’s tab, open with the Terror tiers: target dummies that never attack, at your open tier or another Terror tier you set, to measure your damage. It is no run and ends none.`,
      ko: `웨이포인트 5막 탭의 마지막 줄로, 공포 영역 단계와 함께 열립니다. 공격하지 않는 허수아비를 열린 단계나 직접 고른 공포 영역 단계로 세워 피해량을 측정합니다. 판이 아니며 저장된 진행을 끝내지 않습니다.`,
    }),
    term('Treasure thief', ko('Treasure Thief'), 'a-run/#thief', {
      en: `Unlike Diablo II, a thief who now and then flees across the field with stolen loot, and pays gold, items and Burning Essences of Terror if you catch him. He can come in a Terror tier’s act too; in ${siege.en} he waits behind a red portal that says so.`,
      ko: `디아블로 II와 달리, 가끔 훔친 보물을 들고 필드를 가로질러 달아나는 도둑입니다. 잡으면 골드, 아이템, 불타는 공포의 정수를 줍니다. 공포 영역 단계의 막에도 나올 수 있으며, ${siege.ko}에서는 그렇게 표시된 붉은 차원문 너머에 있습니다.`,
    }),
    term('Tyrael’s Wings', ko("Tyrael's Wings"), 'quests/#shattered-light', {
      en: `Tyrael’s gift for all <b>${SHARD_COUNT}</b> Worldstone Shards: a look every hero of the save can wear. They give no stat.`,
      ko: `세계석 파편 <b>${SHARD_COUNT}</b>개를 모두 모으면 티리엘이 주는 선물입니다. 저장 데이터의 모든 영웅이 착용할 수 있는 외형이며, 능력치는 없습니다.`,
    }),
    term('Pandemonium level', '판데모니움 지역', 'ubers/#pandemonium', {
      en: `Matron’s Den, the Forgotten Sands or the Furnace of Pain: offered beside your three Terror offers while you hold one of each key. Its uber drops his organ.`,
      ko: `${ko("Matron's Den")}, ${ko('Forgotten Sands')}, ${ko('Furnace of Pain')}: 열쇠를 하나씩 가지고 있으면 공포 영역 제안 세 개 옆에 추가로 나오는 지역이며, 그곳의 우버 보스가 자신의 장기를 떨어뜨립니다.`,
    }),
    term('Uber Tristram', ko('Uber Tristram'), 'ubers/#uber-tristram', {
      en: `Offered beside your three Terror offers while you hold Mephisto’s Brain, Diablo’s Horn and Baal’s Eye: Mephisto, Diablo and Baal at once, who drop the Hellfire Torch.`,
      ko: `${ko("Mephisto's Brain")}, ${ko("Diablo's Horn")}, ${ko("Baal's Eye")}을 가지고 있으면 공포 영역 제안 세 개 옆에 추가로 나옵니다. ${ko('Mephisto')}, ${ko('Diablo')}, ${ko('Baal')}이 한꺼번에 나오며 ${ko('Hellfire Torch')}을 떨어뜨립니다.`,
    }),
    term('Unique (item)', '고유 아이템', 'items/#uniques-and-sets', {
      en: `One of Diablo II’s named gold items, with its own base and properties, each rolled within its range.`,
      ko: `디아블로 II의 이름 있는 금색 아이템입니다. 기본 아이템과 속성이 정해져 있으며, 각 속성은 범위 안에서 정해집니다.`,
    }),
    term('Unique (monster)', '고유 괴물', 'monsters/#ranks', {
      en: `A gold-named monster with mods and minions, <b>${ELITE_LEVELS.unique}</b> levels above its kind: a random unique, a super unique or a quest unique.`,
      ko: `속성과 하수인을 가진 금색 이름의 괴물로, 같은 종류보다 <b>${ELITE_LEVELS.unique}</b>레벨 높습니다. 무작위 고유 괴물, 특수 고유 괴물, 퀘스트 고유 괴물이 있습니다.`,
    }),
    term('Uniques tab', '고유 탭', 'items/#uniques-tab', {
      en: `The stash’s last tab: a place for one of each unique, set item and runeword, shared by every hero.`,
      ko: `보관함의 마지막 탭입니다. 고유 아이템, 세트 아이템, 룬어를 하나씩 보관하며, 모든 영웅이 함께 씁니다.`,
    }),
    term('Wave', '웨이브', 'terror/#waves', {
      en: `One of the <b>${t.waves.count}</b> parts a Terror tier’s monsters come in. The act boss comes after the last.`,
      ko: `공포 영역 단계의 괴물이 나뉘어 나오는 <b>${t.waves.count}</b>개의 부분 중 하나입니다. 마지막 웨이브 뒤에 막 우두머리가 나옵니다.`,
    }),
    term('Waypoint', ko('Waypoint'), 'camp/#waypoint', {
      en: `The camp’s way into a run. Each start is a row under the act it starts in, your saved run’s CONTINUE among them. Only ${CRAFT_NAME} starts from Charsi instead.`,
      ko: `야영지에서 판에 들어가는 길입니다. 시작마다 시작하는 막 아래에 줄이 있으며, 저장된 판의 계속도 그중 하나입니다. ${ko(CRAFT_NAME)}만은 찰시에게서 시작합니다.`,
    }),
    term('Weapon set', '무기 세트', 'items/#inventory', {
      en: `One of your hero’s two, I and II: a weapon and a shield or a second weapon. W swaps them, and only the set in your hands counts.`,
      ko: `영웅의 두 세트 I, II 중 하나로, 무기 하나와 방패 또는 두 번째 무기입니다. W로 바꾸며, 손에 든 세트만 적용됩니다.`,
    }),
    term('Weakens', '약해짐', 'a-run/#boss', {
      en: `A while after an act boss comes, he weakens: the damage he takes keeps doubling, and his life ebbs until he falls.`,
      ko: `막 우두머리는 나온 뒤 잠시 지나면 약해집니다. 받는 피해가 거듭 두 배가 되고, 생명력이 줄어들다가 쓰러집니다.`,
    }),
    term('Wirt’s Leg', ko("Wirt's Leg"), 'difficulties/#cow-level', {
      en: `Griswold’s drop in Act I, never in a Terror tier. Carried in your inventory, it opens the Secret Cow Level as he falls, or turns a red portal of ${siege.en} into one to the Secret Cow Level.`,
      ko: `1막에서 그리스월드가 떨어뜨리며, 공포 영역 단계에서는 떨어뜨리지 않습니다. 인벤토리에 가지고 있으면 그가 쓰러질 때 ${ko('The Secret Cow Level')}이 열리거나, ${siege.ko}의 붉은 차원문 하나가 ${ko('The Secret Cow Level')}으로 이어집니다.`,
    }),
    term(SIEGE_NAME, siege.ko, 'the-siege/', {
      en: `The endgame’s farm, open with the Terror tiers once Hell’s Baal falls: one long run from Terror 1 whose tier climbs with its clock. Loot, gold and keys drop all run, and each act boss opens a blue portal home and three red ones on.`,
      ko: `지옥의 바알을 쓰러뜨리면 공포 영역 단계와 함께 열리는 최종 콘텐츠의 파밍 모드입니다. 공포 영역 1단계에서 시작해 시계에 따라 단계가 오르는 긴 한 판입니다. 판 내내 전리품, 골드, 열쇠가 떨어지며, 막 우두머리마다 마을로 가는 파란 차원문과 다음 막으로 가는 붉은 차원문 세 개를 엽니다.`,
    }),
    term(INFERNAL_NAME, ko(INFERNAL_NAME), 'the-siege/#infernal', {
      en: `${siege.en} from Terror <b>${SIEGE_PACE.infernalTier}</b>, open once the class’s hero has cleared Terror <b>${INFERNAL_UNLOCK}</b>. Deeper at every minute, with more items from its elites and more keys.`,
      ko: `공포 영역 <b>${SIEGE_PACE.infernalTier}</b>단계부터 시작하는 ${siege.ko}으로, 직업의 영웅이 공포 영역 <b>${INFERNAL_UNLOCK}</b>단계를 완료하면 열립니다. 매 순간 더 깊으며, 정예의 아이템과 열쇠가 더 많이 나옵니다.`,
    }),
    term('Run level', '런 레벨', 'the-siege/#boons', {
      en: `${siege.en}’s own level, beside your hero’s: kills fill its bar under the experience bar, the first after <b>${RUN_LEVEL_KILLS}</b> kills, and each brings three boon cards. It ends with the run.`,
      ko: `영웅 레벨과 별개인 ${siege.ko}만의 레벨입니다. 처치하면 경험치 막대 아래의 막대가 차며, 첫 레벨은 <b>${RUN_LEVEL_KILLS}</b>번 처치이고, 레벨마다 은총 카드 세 장이 나옵니다. 판이 끝나면 사라집니다.`,
    }),
    term('Boon', ko('Boons'), 'the-siege/#boons', {
      en: `A power for one run of ${siege.en}, picked from three cards at each run level, or one card from a golden chest an elite now and then drops, in Diablo II’s item colours: +% damage of a type, Faster Cast Rate, or another class’s skill or passive.`,
      ko: `${siege.ko} 한 판 동안만 유지되는 힘으로, 런 레벨마다 디아블로 II 아이템 색의 카드 세 장 중에서 고르거나, 정예가 가끔 떨어뜨리는 황금 상자에서 카드 한 장으로 받습니다. 한 속성의 피해 +%, 시전 속도 증가, 또는 다른 직업의 기술이나 지속 효과입니다.`,
    }),
    term(CRAFT_NAME, ko(CRAFT_NAME), 'tools-of-the-trade/', {
      en: `Charsi’s crafting run, open once your hero clears Terror <b>${CRAFT_UNLOCK}</b>: up to <b>${CRAFT_PICKS}</b> waves, each a pick of the item’s base or one of its lines, then The Smith. Beat him and the item is yours.`,
      ko: `영웅이 공포 영역 <b>${CRAFT_UNLOCK}</b>단계를 완료하면 열리는 찰시의 제작 판입니다. 최대 <b>${CRAFT_PICKS}</b>개의 웨이브가 오고, 웨이브마다 아이템의 베이스나 줄 하나를 고른 뒤 ${ko('The Smith')}와 싸웁니다. 그를 쓰러뜨리면 아이템을 얻습니다.`,
    }),
    term('Worldstone Shards', '세계석 파편', 'quests/#shattered-light', {
      en: `<b>${SHARD_COUNT}</b> slivers of light, found one at a time off your way. With all ${SHARD_COUNT}, Tyrael comes as Baal falls and gives you his wings.`,
      ko: `길에서 벗어난 곳에서 하나씩 찾는 빛 조각 <b>${SHARD_COUNT}</b>개입니다. 모두 모으면 바알이 쓰러질 때 티리엘이 나타나 날개를 줍니다.`,
    }),
    term('The camp', '야영지', 'camp/', {
      en: `The Rogue Encampment between runs, with no monsters and no clock: its people, the stash and the waypoint.`,
      ko: `판과 판 사이의 ${ko('Rogue Encampment')}입니다. 괴물도 시계도 없으며, 사람들, 보관함, 웨이포인트가 있습니다.`,
    }),
  ];
}

/** The terms' order in `lang`: English by its letters (a leading "The" and "/" aside), Korean by its own. */
function sorted(list: Term[], lang: 'en' | 'ko') {
  const key = (x: Term) => (lang === 'en' ? x.term.en.replace(/^The /, '').replace(/^\//, '') : x.term.ko);
  return [...list].sort((a, c) => key(a).localeCompare(key(c), lang, { sensitivity: 'base' }));
}

const link = (x: Term, lang: 'en' | 'ko') => `<a href="@wiki/${x.path}">${x.term[lang]}</a>`;

function sections(d: WikiData): Section[] {
  const list = terms(d);
  const en = sorted(list, 'en');
  const ko = sorted(list, 'ko');
  return [
    {
      id: 'terms',
      title: { en: 'Terms', ko: '용어' },
      intro: {
        en: 'Every term the game uses, in a line, with the page that explains it in full.',
        ko: '게임에서 쓰는 용어를 한 줄씩 설명합니다. 용어를 누르면 자세히 설명하는 문서로 이동합니다.',
      },
      tables: [
        {
          head: [
            { en: 'Term', ko: '용어' },
            { en: 'What it means', ko: '뜻' },
          ],
          rows: en.map((x, i) => [
            { en: link(x, 'en'), ko: link(ko[i], 'ko') },
            { en: x.line.en, ko: ko[i].line.ko },
          ]),
        },
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'glossary/',
  group: 'reference',
  title: { en: 'Glossary', ko: '용어집' },
  sub: { en: 'Every term the game uses, in a line, alphabetical.', ko: '게임의 모든 용어를 한 줄씩, 가나다순으로.' },
  description: 'The D2 Survivors glossary: every term the game uses, from act and catalyst to Terror tier and wave, each in a line with the page that explains it.',
  covers: [
    'src/game/acts/index.ts',
    'src/game/camp.ts',
    'src/game/classes/kit.ts',
    'src/game/codexDrop.ts',
    'src/game/combat.ts',
    'src/game/cowLevel.ts',
    'src/game/difficulty.ts',
    'src/game/enemies.ts',
    'src/game/experience.ts',
    'src/game/fcr.ts',
    'src/game/hire.ts',
    'src/game/merc.ts',
    'src/game/itemGrid.ts',
    'src/game/items.ts',
    'src/game/lootFilter.ts',
    'src/game/meta.ts',
    'src/game/pickups.ts',
    'src/game/quests.ts',
    'src/game/randomUniques.ts',
    'src/game/resume.ts',
    'src/game/runewordList.ts',
    'src/game/shards.ts',
    'src/game/skillDamage.ts',
    'src/game/skillModSave.ts',
    'src/game/skillMods.ts',
    'src/game/stage.ts',
    'src/game/terror.ts',
    'src/game/terrorAffixes.ts',
    'src/game/terrorWaves.ts',
    'src/game/thief.ts',
    'src/game/trainingGround.ts',
    'src/game/upgrades.ts',
    'src/game/waypointStarts.ts',
    'src/game/weaponSwap.ts',
    'src/leaderboard/rules.ts',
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
