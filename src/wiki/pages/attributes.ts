// The wiki's Attributes page (HOR-3883): Strength, Dexterity, Vitality and Energy, what a point of each does, where
// points come from and how they're spent, and each class's numbers. Every number is the game's own: its constants, or
// what its functions give a plain hero of the class.
import { both, type WikiData } from '../data.ts';
import { CTRL_POINTS } from '../../game/character.ts';
import { kitFor, type Kit } from '../../game/classes/index.ts';
import type { HeroView } from '../../game/heroView.ts';
import { ENERGY_DAMAGE, MAX_LEVEL } from '../../game/config.ts';
import { weaponBonus } from '../../game/items.ts';
import { LIFE_SCALE, lifePerLevel, lifePerVitality, startingLife } from '../../game/life.ts';
import { maxMana } from '../../game/mana.ts';
import { extraRankWorth, POWER_UPS } from '../../game/meta.ts';
import { newPlayer } from '../../game/player.ts';
import { QUEST_GIFTS, QUESTS } from '../../game/quests.ts';
import { strikeStats } from '../../game/strikes.ts';
import { TERROR_CAPS } from '../../game/terrorCaps.ts';
import { ATTRIBUTE_DEFS, ATTRIBUTE_POINTS, AUTO_SPLIT, autoAssign, CLASS_ATTRIBUTES, d2StatPoints, newBuild, TOME_POINTS, type Attribute } from '../../game/upgrades.ts';
import type { Line } from '../text.ts';
import type { Section, WrittenPage } from './types.ts';

const ko = (en: string) => both(en).ko ?? en;
/** A number as the page prints it: at most two decimals. */
const num = (x: number) => String(Number(x.toFixed(2)));
const ATTRIBUTE_NAMES: Record<Attribute, Line> = {
  strength: { en: 'Strength', ko: '힘' },
  dexterity: { en: 'Dexterity', ko: '민첩' },
  vitality: { en: 'Vitality', ko: '활력' },
  energy: { en: 'Energy', ko: '에너지' },
};

/** What one point of each attribute does, read off a plain hero given one pick (five points) of it. */
function perPoint() {
  const hero = () => newPlayer('sorceress', {} as HeroView);
  const strength = hero();
  ATTRIBUTE_DEFS.strength.apply(strength);
  const dexterity = hero();
  ATTRIBUTE_DEFS.dexterity.apply(dexterity);
  const energy = hero();
  ATTRIBUTE_DEFS.energy.apply(energy);
  const point = (x: number) => (x * 100) / ATTRIBUTE_POINTS;
  return {
    strength: point(strength.mastery.physical - 1),
    crit: point(strikeStats(dexterity).crit),
    dexDamage: point(dexterity.dexDamage ?? 0),
    energy: point(energy.mastery.fire - 1),
  };
}

/** AUTO STATS' split: points on the build's attribute for each on Vitality, read off autoAssign spending a plain hero's. */
function autoRatio() {
  const build = newBuild(kitFor('sorceress') as Kit);
  const before = { ...build.attributes };
  build.unspent = 8 * ATTRIBUTE_POINTS;
  autoAssign(build, newPlayer('sorceress', {} as HeroView), ['energy', 'vitality']);
  return (build.attributes.energy - before.energy) / (build.attributes.vitality - before.vitality);
}

/** Strength's and Dexterity's share on a weapon blow, by the kind of weapon (a base of each kind). */
const WEAPONS: { base: string; kind: Line }[] = [
  { base: 'Short Bow', kind: { en: 'Bows and crossbows', ko: '활과 석궁' } },
  { base: 'Katar', kind: { en: 'Claws, daggers, javelins and throwing weapons', ko: '손톱, 단검, 투창, 투척 무기' } },
  { base: 'Maiden Spear', kind: { en: 'The Amazon’s spears and javelins', ko: '아마존 전용 창과 투창' } },
  { base: 'War Hammer', kind: { en: 'Hammers', ko: '망치' } },
  {
    base: 'Hand Axe',
    kind: {
      en: 'Every other weapon: axes, swords, maces, clubs, scepters, polearms, spears, staves, wands, orbs',
      ko: '그 밖의 모든 무기: 도끼, 검, 철퇴, 곤봉, 홀, 미늘창, 창, 지팡이, 마법봉, 구슬',
    },
  },
];

function sections(d: WikiData): Section[] {
  const p = perPoint();
  const pts = ATTRIBUTE_POINTS;
  const tomes = QUESTS.filter((q) => q.reward === 'tome');
  const tomeNames = { en: tomes.map((q) => q.name).join(', '), ko: tomes.map((q) => ko(q.name)).join(', ') };
  const ranks = POWER_UPS.strength.maxRank;
  const extra = extraRankWorth(1);
  const top = d2StatPoints(MAX_LEVEL, 'hell', 4, true);
  const tome = ko("Lam Esen's Tome");
  const sorc = d.classes.find((c) => c.id === 'sorceress')!.name;
  const necro = d.classes.find((c) => c.id === 'necromancer')!.name;
  const druid = d.classes.find((c) => c.id === 'druid')!.name;
  const amazon = d.classes.find((c) => c.id === 'amazon')!.name;
  const assassin = d.classes.find((c) => c.id === 'assassin')!.name;
  const share = (x: number) => `${Math.round(x * 100)}%`;
  const ratio = autoRatio();
  return [
    {
      id: 'attributes',
      title: { en: 'What each attribute does', ko: '능력치별 효과' },
      intro: {
        en: `Your class starts with its own Strength, Dexterity, Vitality and Energy (the table below). Only the points you add past them raise your damage and life: your class’s starting life already counts its Vitality.`,
        ko: `직업마다 시작 힘, 민첩, 활력, 에너지가 정해져 있습니다(아래 표). 그보다 더한 포인트만 피해와 생명력을 올립니다. 직업의 시작 생명력에는 이미 시작 활력이 들어 있습니다.`,
      },
      rules: [
        {
          en: `<b>Strength</b>: each point adds <b>+${num(p.strength)}%</b> physical damage. On a weapon blow it counts by the weapon, as in Diablo II: none with a bow (the table below).`,
          ko: `<b>힘</b>: 포인트마다 물리 피해 <b>+${num(p.strength)}%</b>. 무기 공격에서는 디아블로 II처럼 무기에 따라 다르게 적용되며, 활에는 적용되지 않습니다(아래 표).`,
        },
        {
          en: `Strength also raises your summons’ physical blows and your physical spells, such as the Druid’s Twister and Tornado.`,
          ko: `힘은 소환수의 물리 공격과 드루이드의 ${ko('Twister')}, ${ko('Tornado')} 같은 물리 주문도 강화합니다.`,
        },
        {
          en: `Unlike Diablo II, the ${assassin.en}’s traps take Strength and Dexterity too, by the weapon’s share (the table below), as the charges the ${assassin.en}’s charge-up skills release do.`,
          ko: `디아블로 II와 달리 ${assassin.ko ?? assassin.en}의 함정도 충전 기술이 해방하는 충전처럼 무기에 따른 비율로 힘과 민첩을 받습니다(아래 표).`,
        },
        {
          en: `<b>Dexterity</b>: each point adds <b>+${num(p.crit)}%</b> chance of a critical strike, and <b>+${num(p.dexDamage)}%</b> damage to weapon blows by the weapon: all of it with a bow, none with an axe, a sword or a mace.`,
          ko: `<b>민첩</b>: 포인트마다 치명타 확률 <b>+${num(p.crit)}%</b>, 그리고 무기에 따라 무기 공격 피해 <b>+${num(p.dexDamage)}%</b>. 활은 전부, 도끼, 검, 철퇴는 전혀 받지 않습니다.`,
        },
        {
          en: `Only weapon skills and the few physical spells and summons that can critically strike use that chance, on a hit’s physical damage (see <a href="@wiki/damage/#your-damage">Damage</a>).`,
          ko: `그 확률은 무기 기술, 그리고 치명타를 낼 수 있는 일부 물리 주문과 소환수만 공격의 물리 피해에 씁니다(<a href="@wiki/damage/#your-damage">피해</a> 참고).`,
        },
        {
          en: `Dexterity also sets your chance to block with a shield. Blocking counts your class’s starting Dexterity, your points, Charsi’s ranks, Lam Esen’s Tomes and items’ +Dexterity (see <a href="@wiki/damage/#your-defenses">Damage</a>).`,
          ko: `민첩은 방패 막기 확률도 정합니다. 막기에는 직업의 시작 민첩, 포인트, ${ko('Charsi')}의 단계, ${tome}, 아이템의 +민첩이 계산됩니다(<a href="@wiki/damage/#your-defenses">피해</a> 참고).`,
        },
        {
          en: `A quarter of your Dexterity adds to your Defense, as in Diablo II, so monsters’ blows and arrows miss you more often (see <a href="@wiki/stats/#defense">Stats</a>).`,
          ko: `민첩의 4분의 1은 디아블로 II처럼 방어력에 더해지므로, 괴물의 공격과 화살이 더 자주 빗나갑니다(<a href="@wiki/stats/#defense">수치</a> 참고).`,
        },
        {
          en: `<b>Vitality</b>: each point adds maximum life, by class (the table below). In a Terror tier each point gives <b>${TERROR_CAPS.vitality}</b> times as much (<a href="@wiki/terror/#defenses">Terror</a>).`,
          ko: `<b>활력</b>: 포인트마다 최대 생명력이 늘며, 양은 직업마다 다릅니다(아래 표). 공포 영역 단계에서는 포인트마다 그 <b>${TERROR_CAPS.vitality}</b>배를 줍니다(<a href="@wiki/terror/#defenses">공포 영역</a>).`,
        },
        {
          en: `<b>Energy</b>: each point adds <b>+${num(p.energy)}%</b> fire, cold, lightning, poison and magic damage, the Necromancer’s <b>+${num(ENERGY_DAMAGE.necromancer * 100)}%</b>: as Diablo II gives each class its own life and mana a point, here its own spell damage. Your physical spells take it too, and the Necromancer’s and the Druid’s summons strike harder with it.`,
          ko: `<b>에너지</b>: 포인트마다 화염, 냉기, 번개, 독, 마법 피해 <b>+${num(p.energy)}%</b>, 강령술사는 <b>+${num(ENERGY_DAMAGE.necromancer * 100)}%</b>입니다. 디아블로 II가 직업마다 포인트당 생명력과 마나를 따로 주듯, 여기서는 주문 피해를 직업마다 따로 줍니다. 물리 주문도 에너지의 효과를 받으며, 강령술사와 드루이드의 소환수도 더 강하게 공격합니다.`,
        },
        {
          en: `Unlike Diablo II, Energy doesn’t power your skills with mana: no skill uses mana here. It still raises your maximum mana, as Diablo II’s does (see <a href="@wiki/stats/#life-and-mana">Stats</a>).`,
          ko: `디아블로 II와 달리 에너지는 마나로 기술을 쓰게 하지 않습니다. 이 게임의 기술은 마나를 쓰지 않습니다. 그래도 디아블로 II처럼 최대 마나는 늘어납니다(<a href="@wiki/stats/#life-and-mana">수치</a> 참고).`,
        },
        {
          en: `Unlike Diablo II, no item asks you for Strength or Dexterity: you can wear anything your class can use.`,
          ko: `디아블로 II와 달리 어떤 아이템도 영웅에게 힘이나 민첩을 요구하지 않습니다. 직업이 쓸 수 있는 아이템은 모두 착용할 수 있습니다.`,
        },
        {
          en: `Your mercenary’s gear still asks for his Strength and Dexterity, as in Diablo II.`,
          ko: `용병의 장비는 디아블로 II처럼 용병의 힘과 민첩을 요구합니다.`,
        },
        {
          en: `There is no stamina: you run without tiring. Stamina on an item is life regeneration instead: each point of Maximum Stamina regenerates a ninth of a life a second, and Heal Stamina Plus raises all your life regeneration by its percent.`,
          ko: `지구력은 없습니다. 지치지 않고 달립니다. 아이템의 지구력은 대신 생명력 재생입니다. 최대 지구력 1포인트마다 초당 생명력 1/9을 회복하고, 지구력 회복 속도 증가는 모든 생명력 재생을 그 비율만큼 올립니다.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Weapon', ko: '무기' },
            { en: 'Strength’s share', ko: '힘 적용 비율' },
            { en: 'Dexterity’s share', ko: '민첩 적용 비율' },
          ],
          rows: WEAPONS.map(({ base, kind }) => {
            const b = weaponBonus(base);
            return [kind, share(b.str), share(b.dex)];
          }),
          numeric: true,
        },
      ],
    },
    {
      id: 'points',
      title: { en: 'Where points come from', ko: '능력치 포인트를 얻는 곳' },
      rules: [
        {
          en: `Level-ups: when fewer than three skills or passives can be offered (mostly once your slots are full and at their maximum), the rest of the hand is drawn from attribute cards (<b>+${pts}</b> points each) and +1 to a skill tree.`,
          ko: `레벨 업: 제시할 기술이나 지속 효과가 세 개보다 적으면(대개 칸이 모두 차고 최대 레벨일 때) 나머지 카드는 능력치 카드(카드마다 <b>+${pts}</b>)와 기술 트리 +1입니다.`,
        },
        {
          en: `A level-up whose cards are all attributes doesn’t stop the run: it banks <b>${pts}</b> stat points for you to spend.`,
          ko: `카드가 모두 능력치 카드인 레벨 업은 게임을 멈추지 않고, 쓸 수 있는 능력치 포인트 <b>${pts}</b>를 쌓아 둡니다.`,
        },
        {
          en: `Chests: a chest’s pick that has no skill or passive to level can be <b>${pts}</b> stat points to spend, or +1 to a skill tree.`,
          ko: `상자: 올릴 기술이나 지속 효과가 없는 상자의 선택은 쓸 수 있는 능력치 포인트 <b>${pts}</b>나 기술 트리 +1이 될 수 있습니다.`,
        },
        {
          en: `Points from level-ups and chests stop at Diablo II’s for your level: <b>${pts}</b> a level past the first, and <b>${TOME_POINTS}</b> for each difficulty whose Act III your class has reached (all three in the Terror tiers), as Diablo II’s Lam Esen’s Tome quest gives. That is <b>${top}</b> at level ${MAX_LEVEL} in Hell.`,
          ko: `레벨 업과 상자의 포인트는 레벨에 맞는 디아블로 II의 양에서 멈춥니다. 첫 레벨 이후 레벨마다 <b>${pts}</b>, 그리고 그 직업이 3막에 도달한 난이도마다(공포 영역 단계에서는 세 난이도 모두) 디아블로 II의 ${tome} 퀘스트처럼 <b>${TOME_POINTS}</b>입니다. 지옥 ${MAX_LEVEL}레벨에서 <b>${top}</b>입니다.`,
        },
        {
          en: `Past that, a level-up offers +1 to a skill tree instead, else a potion and gold. A chest gives +1 to a skill tree, else an item, and says the stat points are at the cap for your level.`,
          ko: `그 이상이면 레벨 업은 대신 기술 트리 +1을, 그것도 없으면 물약과 골드를 줍니다. 상자는 기술 트리 +1을, 그것도 없으면 아이템을 주며, 레벨의 능력치 포인트 한도에 도달했다고 표시합니다.`,
        },
        {
          en: `Charsi sells each attribute: <b>+${pts}</b> starting points a rank, up to <b>${ranks}</b> ranks. Past the ${ranks}th, each rank adds less of its effect (the first <b>${share(extra)}</b> of a rank, then less), and the character screen’s number stays the same.`,
          ko: `${ko('Charsi')}가 능력치를 판매합니다. 단계마다 시작 포인트 <b>+${pts}</b>, 최대 <b>${ranks}</b>단계입니다. ${ranks}단계를 넘으면 단계마다 효과가 줄어들고(첫 단계는 한 단계의 <b>${share(extra)}</b>, 이후 더 적게), 캐릭터 화면의 수치는 그대로입니다.`,
        },
        {
          en: `Lam Esen’s Tome: Deckard Cain gives one for each of ${tomes.length} quests (${tomeNames.en}). Read, it gives <b>+${QUEST_GIFTS.tome}</b> to the attribute you choose, for good, to every run of that class.`,
          ko: `${tome}: ${ko('Deckard Cain')}이 퀘스트 ${tomes.length}개(${tomeNames.ko})마다 하나씩 줍니다. 읽으면 고른 능력치에 <b>+${QUEST_GIFTS.tome}</b>를 그 직업의 모든 판에 영구히 줍니다.`,
        },
        {
          en: `In Hardcore, a Tome your hero dies carrying unread goes back to Deckard Cain, for the class’s next hero.`,
          ko: `하드코어에서 영웅이 읽지 않은 고서를 가진 채 죽으면, 고서는 그 직업의 다음 영웅을 위해 ${ko('Deckard Cain')}에게 돌아갑니다.`,
        },
        {
          en: `Neither Charsi’s ranks nor a Tome count toward the cap on level-up and chest points.`,
          ko: `${ko('Charsi')}의 단계와 고서는 레벨 업과 상자 포인트의 상한에 포함되지 않습니다.`,
        },
        {
          en: `Items: +Strength, +Dexterity, +Vitality and +Energy do what the same points do.`,
          ko: `아이템: +힘, +민첩, +활력, +에너지는 같은 포인트와 같은 효과를 줍니다.`,
        },
      ],
    },
    {
      id: 'spending',
      title: { en: 'Spending points', ko: '포인트 쓰기' },
      rules: [
        {
          en: `An attribute card you pick puts its <b>${pts}</b> points in at once.`,
          ko: `고른 능력치 카드의 <b>${pts}</b> 포인트는 즉시 들어갑니다.`,
        },
        {
          en: `Banked points wait on the character screen (C), counted under Energy as Stat Points Remaining, with a “+” by each attribute. A click puts one point in, and Ctrl-click <b>${CTRL_POINTS}</b>. Shift-click, or holding a finger on it, puts in every point you have. With a controller, X on a “+” puts in <b>${CTRL_POINTS}</b> and Y every point.`,
          ko: `쌓아 둔 포인트는 캐릭터 화면(C)에서 기다리며, 에너지 아래에 남은 능력치 포인트로 표시되고 능력치마다 “+”가 있습니다. 한 번 누르면 1포인트, Ctrl+클릭하면 <b>${CTRL_POINTS}</b>포인트가 들어갑니다. Shift를 누른 채 클릭하거나 손가락으로 길게 누르면 모든 포인트가 들어갑니다. 컨트롤러로는 “+”에서 X를 누르면 <b>${CTRL_POINTS}</b>포인트, Y를 누르면 모든 포인트가 들어갑니다.`,
        },
        {
          en: `A Tome you read lights the four “+”: one click puts all <b>${QUEST_GIFTS.tome}</b> of its points there.`,
          ko: `고서를 읽으면 네 개의 “+”가 켜지며, 한 번 누르면 <b>${QUEST_GIFTS.tome}</b>포인트가 모두 그 능력치에 들어갑니다.`,
        },
        {
          en: `With AUTO STATS on (Options, off at first), banked points are spent at once: <b>${ratio}</b> on the attribute your build’s damage takes for each <b>1</b> on Vitality.`,
          ko: `능력치 자동 배분(설정, 처음에는 꺼짐)을 켜면 쌓인 포인트가 즉시 쓰입니다. 빌드의 피해가 따르는 능력치에 <b>${ratio}</b>, 활력에 <b>1</b>의 비율입니다.`,
        },
        {
          en: `When weapon skills deal at least half your damage, AUTO STATS picks Dexterity for the ${amazon.en} and Strength for every other class.`,
          ko: `무기 기술이 피해의 절반 이상을 주면, 능력치 자동 배분은 ${amazon.ko ?? amazon.en}이면 민첩, 다른 직업이면 힘을 고릅니다.`,
        },
        {
          en: `Otherwise it picks Strength or Energy, by which one more of your damage grows with: Energy for spells, and for the ${necro.en}’s and the ${druid.en}’s summons, which take both; Strength for the ${assassin.en}’s traps.`,
          ko: `그렇지 않으면 피해가 더 많이 따르는 쪽으로 힘이나 에너지를 고릅니다. 주문은 에너지이며, 둘 다 받는 ${necro.ko ?? necro.en}와 ${druid.ko ?? druid.en}의 소환수도 에너지입니다. ${assassin.ko ?? assassin.en}의 함정은 힘입니다.`,
        },
        {
          en: `While your build deals no damage yet, AUTO STATS uses your class’s usual attribute (the table below).`,
          ko: `빌드가 아직 피해를 주지 않으면 능력치 자동 배분은 직업의 기본 능력치를 씁니다(아래 표).`,
        },
      ],
    },
    {
      id: 'classes',
      title: { en: 'By class', ko: '직업별 수치' },
      intro: {
        en: `Life is <b>${LIFE_SCALE}</b> times Diablo II’s numbers: every class’s start, its life a level and a point of Vitality, and items’ +Life. Mana is Diablo II’s.`,
        ko: `생명력은 디아블로 II 수치의 <b>${LIFE_SCALE}</b>배입니다. 직업의 시작 생명력, 레벨당과 활력 포인트당 생명력, 아이템의 +생명력 모두 그렇습니다. 마나는 디아블로 II와 같습니다.`,
      },
      rules: [
        {
          en: `Unlike Diablo II, the ${sorc.en} and the ${necro.en} gain as much life a level and a point of Vitality as the Amazon, the Assassin and the Paladin. In Diablo II they gain less. Their starting life is Diablo II’s, as every class’s is.`,
          ko: `디아블로 II와 달리 ${sorc.ko ?? sorc.en}와 ${necro.ko ?? necro.en}는 레벨당과 활력 포인트당 생명력을 아마존, 암살자, 성기사만큼 얻습니다. 디아블로 II에서는 더 적게 얻습니다. 시작 생명력은 다른 직업처럼 디아블로 II를 따릅니다.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Class', ko: '직업' },
            ATTRIBUTE_NAMES.strength,
            ATTRIBUTE_NAMES.dexterity,
            ATTRIBUTE_NAMES.vitality,
            ATTRIBUTE_NAMES.energy,
            { en: 'AUTO STATS at first', ko: '자동 배분 기본' },
          ],
          rows: d.classes.map((c) => {
            const a = CLASS_ATTRIBUTES[c.id];
            return [{ en: c.name.en, ko: c.name.ko ?? c.name.en }, a.strength, a.dexterity, a.vitality, a.energy, ATTRIBUTE_NAMES[AUTO_SPLIT[c.id][0]]];
          }),
          numeric: true,
        },
        {
          head: [
            { en: 'Class', ko: '직업' },
            { en: 'Life at level 1', ko: '1레벨 생명력' },
            { en: 'Life a level', ko: '레벨당 생명력' },
            { en: 'Life a point of Vitality', ko: '활력 포인트당 생명력' },
            { en: 'Mana at level 1', ko: '1레벨 마나' },
            { en: 'Mana a level', ko: '레벨당 마나' },
            { en: 'Mana a point of Energy', ko: '에너지 포인트당 마나' },
          ],
          rows: d.classes.map((c) => {
            const energy = CLASS_ATTRIBUTES[c.id].energy;
            // Four levels and four points: whole numbers of D2's fourths, so no rounding of the mana shown creeps in.
            const manaLevel = (maxMana(c.id, 5, energy) - maxMana(c.id, 1, energy)) / 4;
            const manaPoint = (maxMana(c.id, 1, energy + 4) - maxMana(c.id, 1, energy)) / 4;
            return [
              { en: c.name.en, ko: c.name.ko ?? c.name.en },
              startingLife(c.id),
              num(lifePerLevel(c.id)),
              num(lifePerVitality(c.id)),
              maxMana(c.id, 1, energy),
              num(manaLevel),
              num(manaPoint),
            ];
          }),
          numeric: true,
        },
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'attributes/',
  group: 'hero',
  title: { en: 'Attributes', ko: '능력치' },
  sub: {
    en: 'Strength, Dexterity, Vitality and Energy: what a point does, where points come from, each class’s numbers.',
    ko: '힘, 민첩, 활력, 에너지: 포인트의 효과, 얻는 곳, 직업별 수치.',
  },
  description: 'D2 Survivors attributes: what Strength, Dexterity, Vitality and Energy do, where stat points come from, how they are spent, and each class’s life and mana.',
  covers: [
    'src/game/upgrades.ts',
    'src/game/life.ts',
    'src/game/terrorCaps.ts',
    'src/game/mana.ts',
    'src/game/autoStats.ts',
    'src/game/player.ts',
    'src/game/heroStats.ts',
    'src/game/character.ts',
    'src/game/items.ts',
    'src/game/combat.ts',
    'src/game/meta.ts',
    'src/game/quests.ts',
    'src/game/cainRewards.ts',
    'src/game/Game.ts',
    'src/game/strikes.ts',
    'src/game/skillDamage.ts',
    'src/game/mercGear.ts',
    'src/game/d2hud.ts',
    'src/game/classes/necromancer.ts',
    'src/game/defense.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
