// The wiki's Damage page (HOR-3883): how the hero's damage is worked out, its elements, monsters' resistances and
// immunities and how they break, what hits leave on monsters and on the hero, and how monsters' hits on her are cut.
// Every number is the game's own: its constants, or what its functions give.
import { both, type WikiData } from '../data.ts';
import { ACT_BOSS_THAW, BLUNT_FLOOR } from '../../game/afflictions.ts';
import { fireArrowShot } from '../../game/classes/amazon.ts';
import { BONE_REGROW } from '../../game/classes/necromancer.ts';
import { SHIELD_HIT_MOST } from '../../game/classes/sorceress.ts';
import { CASTER_GEAR_D2_LEVELS, GEAR_D2_LEVELS, weaponGearD2Levels } from '../../game/classes/d2Damage.ts';
import { evolvedBoost } from '../../game/classes/kit.ts';
import { blockChance, physicalTaken, reducedCap, resistance, type ResistWorld } from '../../game/combat.ts';
import { DIFFICULTY } from '../../game/difficulty.ts';
import { MAX_DAMAGE_REDUCTION } from '../../game/items.ts';
import { LIFE_SCALE } from '../../game/life.ts';
import { PERDELAY } from '../../game/monsterAuras.ts';
import { AMPLIFY_RESIST, chillSlow, DECREPIFY_RESIST } from '../../game/playerAfflictions.ts';
import { CRIT_MULTIPLIER } from '../../game/skillDamage.ts';
import { defenseBonus, strikeStats } from '../../game/strikes.ts';
import type { Enemy, Player, World } from '../../game/types.ts';
import { ELEMENTS, type Line } from '../text.ts';
import type { Section, WrittenPage } from './types.ts';

const ko = (en: string) => both(en).ko ?? en;
const num = (x: number) => String(Number(x.toFixed(2)));
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** Names in both languages, as the game shows them: "Dodge, Avoid and Evade". */
const names = (list: string[], and: Line = { en: 'and', ko: '' }): Line => ({
  en: list.length > 1 ? `${list.slice(0, -1).join(', ')} ${and.en} ${list.at(-1)}` : list[0],
  ko: list.map(ko).join(', '),
});
/** `word` with its Korean particle, by whether its last syllable ends in a consonant: ["은", "는"], ["과", "와"]... */
const josa = (word: string, [after, bare]: [string, string]) => {
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? after : bare);
};
const EUN: [string, string] = ['은', '는'];
const WA: [string, string] = ['과', '와'];
const I: [string, string] = ['이', '가'];
/** One `n`th in words: "half", "a quarter". */
const part = (n: number): Line =>
  ({ 2: { en: 'half', ko: '절반' }, 3: { en: 'a third', ko: '3분의 1' }, 4: { en: 'a quarter', ko: '4분의 1' }, 5: { en: 'a fifth', ko: '5분의 1' } })[n] ?? {
    en: `1/${n}`,
    ko: `${n}분의 1`,
  };

/**
 * What -% to Enemy Fire Resistance of `by` leaves of a fire resistance `base`, by the game's own rule (combat.ts
 * resistance); `sunder`, with a Flame Rift carried (HOR-9458).
 */
function lowered(base: number, by: number, sunder = false) {
  const world = { time: 0, player: { pierce: { fire: by }, ...(sunder && { sunder: { fire: 1 } }) } } as unknown as ResistWorld;
  const monster = { type: { resists: { fire: base }, immune: [] } } as unknown as Enemy;
  return resistance(world, monster, 'fire');
}

/** What a physical weapon blow deals with Ignore Target's Defense or -% Target Defense, on a plain monster (strikes.ts defenseBonus). */
function againstDefense(ignore: number, target: number) {
  const world = { difficulty: 'normal', time: 0, act: 0 } as unknown as World;
  const monster = { rank: 'normal', type: { level: 1 }, level: 1, mods: [] } as unknown as Enemy;
  return defenseBonus(world, monster, { ...strikeStats({} as Player), ignoreDefense: ignore, targetDefense: target });
}

/** The hero's shield block (combat.ts blockChance): `still` standing still, else moving. */
const block = (dexterity: number, still: boolean) => blockChance({ block: 1000, dexterity, level: 1, stillFor: still ? 1 : 0 } as Player);

function sections(d: WikiData): Section[] {
  const { normal, nightmare, hell } = DIFFICULTY;
  const evolved = evolvedBoost(2) - 1;
  const element = Object.values(ELEMENTS);
  const elementList: Line = { en: element.map((e) => e.en.toLowerCase()).join(', '), ko: element.map((e) => e.ko).join(', ') };
  const amazon = d.classes.find((c) => c.id === 'amazon')!.name;
  const assassin = d.classes.find((c) => c.id === 'assassin')!.name;
  const sorc = d.classes.find((c) => c.id === 'sorceress')!.name;
  const necro = d.classes.find((c) => c.id === 'necromancer')!.name;
  const druid = d.classes.find((c) => c.id === 'druid')!.name;
  const barb = d.classes.find((c) => c.id === 'barbarian')!.name;
  const paladin = d.classes.find((c) => c.id === 'paladin')!.name;
  const k = (l: { en: string; ko: string | null }) => l.ko ?? l.en;
  const dodge = names(['Dodge', 'Avoid', 'Evade']);
  const armors = names(['Frozen Armor', 'Shiver Armor', 'Chilling Armor']);
  const druidSpells = names(['Twister', 'Tornado']);
  const assassinSkills = names(['Blade Sentinel', 'Blade Fury', 'Blade Shield']);
  const blades = names(['Blade Sentinel', 'Blade Fury', 'Blade Shield']);
  const shadows = names(['Shadow Warrior', 'Shadow Master']);
  const mindCurses = names(['Terror', 'Dim Vision', 'Confuse']);
  const ignoreBonus = againstDefense(1, 0) - 1;
  const halfDefense = againstDefense(0, 0.5) - 1;
  // The fifth a lowering reaches an immune by: -100% takes a 110% immune 20 points down.
  const fifth = Math.round(100 / (110 - lowered(110, 100)));
  const maxBlock = block(1000, true);
  const movingBlock = block(1000, false);
  // The most Dexterity that never blocks.
  let noBlock = 0;
  while (block(noBlock + 1, true) <= 0) noBlock++;
  // Every slow at once, on a hero of no Faster Run/Walk: what's left of her pace (playerAfflictions.ts chillSlow).
  const slow = { frozen: 0, chill: 1, decrepify: 1, webbed: 1, holyFreezeLeft: 1, holyFreeze: 1000 };
  const slowFloor = chillSlow({ afflictions: slow, player: { frw: 0 } } as unknown as World);
  const amplified = physicalTaken({ damageReduced: MAX_DAMAGE_REDUCTION }, AMPLIFY_RESIST);
  const chillN = part(nightmare.coldDivisor);
  const chillH = part(hell.coldDivisor);
  const freezeN = part(nightmare.freezeDivisor);
  const freezeH = part(hell.freezeDivisor);
  const curseN = part(nightmare.curseDivisor);
  const curseH = part(hell.curseDivisor);
  return [
    {
      id: 'your-damage',
      title: { en: 'How your damage is worked out', ko: '피해 계산 방식' },
      rules: [
        {
          en: `Each skill deals what its level gives: its line on its page in <a href="@wiki/skills/">Skills</a>.`,
          ko: `각 기술은 레벨에 맞는 피해를 줍니다. <a href="@wiki/skills/">기술</a>의 각 기술 문서에 있는 설명을 따릅니다.`,
        },
        {
          en: `+skills (+to all skills, +Fire, Cold or Lightning Skills, +to a skill tree, +to one skill) raise the level a skill deals its damage at, past its maximum too. They don’t change its recharge, which stays its own level’s.`,
          ko: `+기술(모든 기술, 화염/냉기/번개 기술, 기술 트리, 단일 기술)은 기술이 피해를 주는 레벨을 올리며, 최대 레벨을 넘어서도 오릅니다. 재사용 대기 시간은 바뀌지 않고 기술 자체 레벨의 것이 유지됩니다.`,
        },
        {
          en: `A skill that deals no damage of its own (an aura, a buff, a curse) is cast at its raised level, all but its recharge.`,
          ko: `자체 피해가 없는 기술(오라, 강화 효과, 저주)은 올라간 레벨로 시전되며, 재사용 대기 시간만 그대로입니다.`,
        },
        {
          en: `+skills also raise a few parts of damaging skills that aren’t damage: Shiver Armor’s and Chilling Armor’s chance to make hits miss, the Carrion Vine’s healing, the Solar Creeper’s faster recharge, and how many skeletons, skeletal mages and revived monsters the ${necro.en} raises.`,
          ko: `+기술은 피해를 주는 기술의 피해가 아닌 일부 효과도 올립니다. ${josa(ko('Shiver Armor'), WA)} ${ko('Chilling Armor')}의 빗나감 확률, ${ko('Carrion Vine')}의 회복량, ${ko('Solar Creeper')}의 재사용 가속, ${k(necro)}가 일으키는 해골, 해골 마법학자, 되살린 괴물의 수입니다.`,
        },
        {
          en: `A spell, a trap or a summon grows with +skills by its own levels’ curve or by Diablo II’s, whichever gives more, each +1 worth <b>${num(CASTER_GEAR_D2_LEVELS)}</b> of Diablo II’s levels for the Sorceress, the Necromancer, the Druid and the Assassin, whose items multiply no weapon blow of theirs, and for the Paladin’s spells, and <b>${num(GEAR_D2_LEVELS)}</b> for the Amazon and the Barbarian. Diablo II’s curve never takes a skill past what the skill it evolves into would gain. A spell from your gear’s “+N to one skill” grows by your class’s rate too, so the same line deals less on a Barbarian than on a Sorceress.`,
          ko: `주문, 덫, 소환수는 +기술로 자체 레벨 곡선과 디아블로 II의 곡선 중 더 큰 쪽만큼 커지며, +1은 원소술사, 강령술사, 드루이드, 암살자와 성기사의 주문에는 디아블로 II의 <b>${num(CASTER_GEAR_D2_LEVELS)}</b>레벨, 아마존, 야만용사에게는 <b>${num(GEAR_D2_LEVELS)}</b>레벨에 해당합니다. 앞의 네 직업은 아이템이 무기 공격을 곱해 주지 않기 때문입니다. 디아블로 II의 곡선으로는 그 기술이 진화할 기술이 얻을 것보다 더 커지지 않습니다. 장비의 “단일 기술 +N”으로 얻은 주문도 직업의 비율로 커지므로, 같은 줄이라도 야만용사에게는 원소술사보다 피해가 적습니다.`,
        },
        {
          en: `An evolution has one level. +skills raise it as its base would grow past its maximum, by at least <b>+${pct(evolved)}</b> a level.`,
          ko: `진화 기술의 레벨은 1뿐입니다. +기술은 이전 기술이 최대 레벨을 넘어 커지듯 진화 기술을 올리며, 레벨마다 최소 <b>+${pct(evolved)}</b>입니다.`,
        },
        {
          en: `Synergies: each level you learned of the skills and passives a skill lists adds its percent to that skill’s damage, or to one part of it. +skills don’t count. A skill that has evolved counts at its maximum level.`,
          ko: `시너지: 기술에 적힌 기술과 지속 효과를 배운 레벨마다 그 비율만큼 그 기술의 피해, 또는 피해의 한 부분이 늘어납니다. +기술은 계산되지 않습니다. 진화한 기술은 최대 레벨로 계산됩니다.`,
        },
        {
          en: `Physical damage: Strength, the physical masteries, items’ and shrines’ +% Damage, and on a weapon blow Dexterity and +% Damage to Undead or Demons, all add into one bonus, as in Diablo II.`,
          ko: `물리 피해: 힘, 물리 숙련, 아이템과 신단의 +% 피해, 그리고 무기 공격에서는 민첩과 언데드나 악마에게 주는 피해 +%가 디아블로 II처럼 하나의 보너스로 합산됩니다.`,
        },
        {
          en: `Fire, cold, lightning, poison and magic damage: Energy’s bonus (with any other passive’s for that element), times that element’s own bonus (the ${sorc.en}’s Fire, Cold and Lightning Mastery and items’ +% to its Skill Damage, added, as in Diablo II), times items’ and shrines’ +% Damage. For the Amazon and Barbarian, whose items raise their weapons instead, Energy and the element’s bonus add up into one, as they do on the Paladin’s weapon blows; his spells (Blessed Hammer, Holy Bolt, Fist of the Heavens and their evolutions) multiply them as a caster’s do.`,
          ko: `화염, 냉기, 번개, 독, 마법 피해: 에너지의 보너스(그 원소의 다른 지속 효과 포함)에 그 원소 자체의 보너스(디아블로 II처럼 ${k(sorc)}의 ${ko('Fire Mastery')}, ${ko('Cold Mastery')}, ${josa(ko('Lightning Mastery'), WA)} 아이템의 기술 피해 +%를 합산)를 곱하고, 아이템과 신단의 +% 피해를 곱합니다. 아이템이 무기를 강화하는 아마존과 바바리안은 에너지와 원소의 보너스가 하나로 합산되며, 팔라딘의 무기 공격도 마찬가지입니다. 팔라딘의 주문(${ko('Blessed Hammer')}, ${ko('Holy Bolt')}, ${ko('Fist of the Heavens')}와 그 진화 기술)은 시전자의 주문처럼 둘을 곱합니다.`,
        },
        {
          en: `The Siege’s damage boons are item lines (see <a href="@wiki/the-siege/#boons">The Siege</a>): a fire, cold, lightning, poison or magic boon is +% to that element’s Skill Damage, a physical one Enhanced Damage, and each counts as on an item.`,
          ko: `${ko('The Siege')}의 피해 은총은 아이템의 줄입니다(<a href="@wiki/the-siege/#boons">${ko('The Siege')}</a> 참고). 화염, 냉기, 번개, 독, 마법 은총은 그 원소의 기술 피해 +%, 물리 은총은 피해 증가이며, 각각 아이템에 있을 때처럼 계산됩니다.`,
        },
        {
          en: `Weapon skills (arrows, javelins, blows, throws) strike with your weapon, as in Diablo II: its damage, raised by its own Enhanced Damage, times one bonus that adds up Strength, Dexterity, masteries, auras, the Enhanced Damage on your other items and the skill’s own +%. The fire, cold, lightning and magic your items add come on top as Diablo II’s: their average, by their element’s mastery, never multiplied by Strength, Enhanced Damage or the skill’s +%. What auras, Enchant and Fire Claws add comes on top multiplied by your Attack Damage (see <a href="@wiki/stats/#damage">Stats</a>). A weapon with more damage never shrinks it, so a better weapon always hits harder. Each +skill is worth <b>${num(weaponGearD2Levels('barbarian'))}</b> of Diablo II’s levels to a Barbarian’s weapon skill, <b>${num(weaponGearD2Levels('amazon'))}</b> to an Amazon’s and <b>${num(weaponGearD2Levels('druid'))}</b> to a Druid’s. Kicks and ${ko('Smite')}, which strike with your boots and your shield, take your Attack Damage too. Spells, auras and summons don’t, except the ${assassin.en}’s: unlike Diablo II, the charge-ups’ releases and the traps take your weapon’s Attack Damage past its base, and the ${blades.en} take a share. The ${shadows.en} fight with your own skills’ damage, or with all of your Attack Damage when you use none of their skills (see <a href="@wiki/skills/assassin/">${assassin.en}</a>).`,
          ko: `무기 기술(화살, 투창, 타격, 투척)은 디아블로 II처럼 무기로 공격합니다. 무기의 피해에 그 무기의 피해 증가가 더해지고, 힘, 민첩, 숙련, 오라, 다른 아이템의 피해 증가, 기술 자체의 +%를 합친 하나의 보너스가 곱해집니다. 아이템이 더하는 화염, 냉기, 번개, 마법 피해는 디아블로 II처럼 그 위에 더해집니다. 평균에 그 원소의 숙련이 곱해지며, 힘, 피해 증가, 기술의 +%는 곱해지지 않습니다. 오라, 인챈트, 화염 발톱이 더하는 피해는 공격 피해가 곱해져 더해집니다(<a href="@wiki/stats/#damage">수치</a> 참고). 피해가 더 높은 무기도 이 피해를 줄이지 않으므로, 더 좋은 무기가 항상 더 세게 공격합니다. +기술 하나는 야만용사의 무기 기술에 디아블로 II의 <b>${num(weaponGearD2Levels('barbarian'))}</b>레벨, 아마존에 <b>${num(weaponGearD2Levels('amazon'))}</b>레벨, 드루이드에 <b>${num(weaponGearD2Levels('druid'))}</b>레벨에 해당합니다. 장화와 방패로 공격하는 발차기와 ${ko('Smite')}에도 공격 피해가 곱해집니다. 주문, 오라, 소환수는 그렇지 않지만 ${josa(k(assassin), EUN)} 예외입니다. 디아블로 II와 달리 충전 기술의 해방과 함정은 기본을 넘는 무기 공격 피해를 받고, ${josa(blades.ko, EUN)} 일부를 받습니다. ${josa(shadows.ko, EUN)} 당신의 기술 피해로 싸우며, 그 기술을 하나도 쓰지 않으면 공격 피해를 전부 받습니다(<a href="@wiki/skills/assassin/">${k(assassin)}</a> 참고).`,
        },
        {
          en: `Unlike Diablo II, your blows always land. Ignore Target’s Defense adds damage instead: <b>+${pct(ignoreBonus)}</b> to a weapon blow, what Diablo II’s blows would have landed besides. -% Target Defense adds part of that by its percent: <b>+${pct(halfDefense)}</b> at 50%.`,
          ko: `디아블로 II와 달리 내 공격은 항상 적중합니다. 대신 대상의 방어력 무시는 무기 공격에 피해 <b>+${pct(ignoreBonus)}</b>를 더합니다. 디아블로 II에서 추가로 적중했을 공격만큼입니다. -% 대상 방어력은 비율에 따라 그 일부를 더하며, 50%면 <b>+${pct(halfDefense)}</b>입니다.`,
        },
        {
          en: `Ignore Target’s Defense works on normal monsters, minions and champions, never on a unique, a super unique or an act boss. -% Target Defense works at half on super uniques and act bosses.`,
          ko: `대상의 방어력 무시는 일반 괴물, 하수인, 정예 괴물에게 통하며, 고유 괴물, 특수 고유 괴물, 막 우두머리에게는 통하지 않습니다. -% 대상 방어력은 특수 고유 괴물과 막 우두머리에게 절반만 통합니다.`,
        },
        {
          en: `A critical strike deals <b>${CRIT_MULTIPLIER}</b> times a hit’s physical damage, as in Diablo II, with a gold flash on the monster. The elements your items add to a weapon blow, and the share a skill modifier turns to another element, aren’t doubled, though adding elements never lowers what is: it doubles at least the weapon blow’s physical damage without them. A hit with no physical damage never critically strikes. A weapon skill’s own blow, arrow or javelin counts as your weapon’s physical damage, whatever its element. A skill’s hover gives its chance.`,
          ko: `치명타는 디아블로 II처럼 공격의 물리 피해를 <b>${CRIT_MULTIPLIER}</b>배로 주며, 괴물이 금색으로 번쩍입니다. 아이템이 무기 공격에 더하는 원소 피해와 기술 변형이 다른 원소로 바꾼 몫은 2배가 되지 않지만, 원소 피해를 더해도 2배가 되는 몫은 줄지 않습니다. 원소 피해가 없을 때의 무기 공격 물리 피해는 언제나 2배가 됩니다. 물리 피해가 없는 공격은 치명타를 내지 않습니다. 무기 기술의 타격, 화살, 투창 자체는 원소와 관계없이 무기의 물리 피해로 계산됩니다. 확률은 기술에 마우스를 올리면 표시됩니다.`,
        },
        {
          en: `Weapon skills can critically strike, except those Diablo II deals apart, which never do: the ${amazon.en}’s Impale, the ${paladin.en}’s Smite, Sacrifice and Vengeance and the ${assassin.en}’s kicks. So can these other physical skills: the ${druid.en}’s ${druidSpells.en}, the ${assassin.en}’s ${assassinSkills.en}, and the ${barb.en}’s War Cry and Leap. Every other spell and aura never does.`,
          ko: `무기 기술은 치명타를 낼 수 있지만, 디아블로 II가 따로 계산하는 기술은 치명타를 내지 않습니다. ${k(amazon)}의 ${ko('Impale')}, ${k(paladin)}의 ${ko('Smite')}, ${ko('Sacrifice')}, ${ko('Vengeance')}, ${k(assassin)}의 발차기입니다. 다음 물리 기술은 치명타를 낼 수 있습니다. ${k(druid)}의 ${druidSpells.ko}, ${k(assassin)}의 ${assassinSkills.ko}, ${k(barb)}의 ${josa(ko('War Cry'), WA)} ${ko('Leap')}입니다. 그 밖의 주문과 오라는 치명타를 내지 않습니다.`,
        },
        {
          en: `Its chance comes from Dexterity, Attack Rating, Deadly Strike and some skills, such as the ${amazon.en}’s Critical Strike and the ${paladin.en}’s Blessed Aim (see <a href="@wiki/stats/#damage">Stats</a>). Attack Rating against Undead or Demons raises it against them.`,
          ko: `확률은 민첩, 공격 등급, 치명적 공격, 그리고 ${k(amazon)}의 ${ko('Critical Strike')}, ${k(paladin)}의 ${ko('Blessed Aim')} 같은 기술에서 나옵니다(<a href="@wiki/stats/#damage">수치</a> 참고). 언데드나 악마에 대한 공격 등급은 그들에게 확률을 높입니다.`,
        },
        {
          en: `Of the summons, only the ${amazon.en}’s Valkyrie and the ${assassin.en}’s ${shadows.en} critically strike. The Valkyrie’s chance is the ${amazon.en}’s Critical Strike alone: none of your other critical strike chance, Deadly Strike or Attack Rating, nor your items’ Crushing Blow, Open Wounds, Life Stolen or effects on hit.`,
          ko: `소환수 중에서는 ${k(amazon)}의 ${josa(ko('Valkyrie'), WA)} ${k(assassin)}의 ${shadows.ko}만 치명타를 냅니다. ${josa(ko('Valkyrie'), EUN)} ${k(amazon)}의 ${ko('Critical Strike')} 확률만 씁니다. 다른 치명타 확률, 치명적 공격, 공격 등급, 아이템의 강타, 상처 악화, 생명력 훔치기, 적중 효과는 쓰지 않습니다.`,
        },
        {
          en: `The ${assassin.en}’s ${shadows.en} strike as you do: their physical blows use your critical strike chance and your items’ Crushing Blow, Open Wounds, Life Stolen and effects on hit too.`,
          ko: `${k(assassin)}의 ${josa(shadows.ko, EUN)} 암살자처럼 공격합니다. 그들의 물리 공격은 치명타 확률과 아이템의 강타, 상처 악화, 생명력 훔치기, 적중 효과를 모두 씁니다.`,
        },
      ],
    },
    {
      id: 'elements',
      title: { en: 'Damage types', ko: '피해 유형' },
      rules: [
        {
          en: `Damage is of six types: ${elementList.en}. Each skill’s page names its element.`,
          ko: `피해 유형은 여섯 가지입니다: ${elementList.ko}. 각 기술 문서에 원소가 적혀 있습니다.`,
        },
        {
          en: `Some hits are of two types. Fire Arrow and Cold Arrow are the bow’s physical shot with fire or cold added, so a fire-immune monster still takes the shot: <b>${pct(fireArrowShot(1))}</b> of a level 1 Fire Arrow, <b>${pct(fireArrowShot(8))}</b> at level 8.`,
          ko: `두 가지 유형인 공격도 있습니다. ${josa(ko('Fire Arrow'), WA)} ${josa(ko('Cold Arrow'), EUN)} 활의 물리 사격에 화염이나 냉기가 더해진 것이어서, 화염 면역 괴물도 사격 피해는 받습니다. 1레벨 ${josa(ko('Fire Arrow'), EUN)} <b>${pct(fireArrowShot(1))}</b>, 8레벨은 <b>${pct(fireArrowShot(8))}</b>입니다.`,
        },
        {
          // literal: classes/necromancer.ts CE_PHYSICAL, 0.5.
          en: `The ${necro.en}’s Corpse Explosion is half physical, half fire, as in Diablo II. A skill modifier can turn a share of a skill’s hits to another element.`,
          ko: `${k(necro)}의 ${josa(ko('Corpse Explosion'), EUN)} 디아블로 II처럼 절반은 물리, 절반은 화염입니다. 기술 변형으로 기술 공격의 일부를 다른 원소로 바꿀 수 있습니다.`,
        },
        {
          en: `A weapon blow carries your items’ added fire, cold, lightning and magic damage, each resisted on its own: a physical immune still takes a weapon’s lightning. Adding them never lowers the blow’s physical damage, nor what a critical strike adds, on a monster that resists them, and never lowers the life and mana the blow steals. With a weapon in each hand, a weapon’s added damage goes only on its own hand’s blows.`,
          ko: `무기 공격에는 아이템의 추가 화염, 냉기, 번개, 마법 피해가 실리며, 각각 따로 저항을 받습니다. 물리 면역 괴물도 무기의 번개 피해는 받습니다. 이 피해를 더해도, 그 원소에 저항하는 괴물에게 주는 공격의 물리 피해와 치명타가 더하는 피해는 줄지 않으며, 공격이 훔치는 생명력과 마나도 줄지 않습니다. 양손에 무기를 들면 무기의 추가 피해는 그 손의 공격에만 실립니다.`,
        },
        {
          en: `Cold chills a monster, slowing it by its own kind’s share, as in Diablo II: half on Normal, a third or a quarter for most in Hell. A chill lasts ${chillN.en} as long on Nightmare and ${chillH.en} in Hell and the Terror tiers, shorter still by the monster’s cold resistance, and never takes on a monster immune to cold, nor on one Diablo II spares (Hell’s wraiths, wisps and bone fetishes, Andariel there).`,
          ko: `냉기는 디아블로 II처럼 괴물을 그 종류의 비율만큼 냉각시켜 느리게 합니다. 보통에서는 절반, 지옥에서는 대부분 3분의 1이나 4분의 1입니다. 냉각은 악몽에서 ${chillN.ko}, 지옥과 공포 영역 단계에서 ${chillH.ko}만큼 지속되고, 괴물의 냉기 저항만큼 더 짧아지며, 냉기 면역 괴물과 디아블로 II가 면하는 괴물(지옥의 망령, 도깨비불, 뼈 페티시, 그곳의 안다리엘)에게는 걸리지 않습니다.`,
        },
        {
          en: `Poison deals its damage over its seconds and turns the monster green. It doesn’t stack: the stronger dose and the longer time stay. The monster’s poison resistance cuts every second of it.`,
          ko: `독은 정해진 시간 동안 피해를 주며 괴물을 초록색으로 바꿉니다. 중첩되지 않으며, 더 강한 독과 더 긴 시간이 남습니다. 괴물의 독 저항이 매 순간의 피해를 줄입니다.`,
        },
      ],
    },
    {
      id: 'resistances',
      title: {
        en: 'Monsters’ resistances and immunities',
        ko: '괴물의 저항과 면역',
      },
      rules: [
        {
          en: `A monster resists each type by a percent, set by its kind and the difficulty, and takes that much less of it: at 50% it takes half.`,
          ko: `괴물은 유형마다 종류와 난이도에 따라 정해진 저항 %가 있으며, 그만큼 피해를 덜 받습니다. 50%면 절반을 받습니다.`,
        },
        {
          en: `A champion’s or a unique’s mods raise its own resistances, as in Diablo II: Fire Enchanted its fire, Magic Resistant its fire, cold and lightning, Stone Skin its physical. Its minions’ stay their kind’s.`,
          ko: `정예 괴물과 고유 괴물의 속성은 디아블로 II처럼 자신의 저항을 올립니다. ${josa(ko('Fire Enchanted'), EUN)} 화염, ${josa(ko('Magic Resistant'), EUN)} 화염, 냉기, 번개, ${josa(ko('Stone Skin'), EUN)} 물리입니다. 하수인의 저항은 종류의 것 그대로입니다.`,
        },
        {
          en: `Unlike Diablo II, no mod adds to a resistance already at 100% or more, so lowering it can still break the immunity.`,
          ko: `디아블로 II와 달리 속성은 이미 100% 이상인 저항에는 더하지 않으므로, 저항을 낮춰 면역을 깰 수 있습니다.`,
        },
        {
          en: `At 100% or more it is immune: it takes none of that type, not even a chill. Your skills aim past monsters they can’t hurt.`,
          ko: `100% 이상이면 면역입니다. 그 유형의 피해를 전혀 받지 않으며 냉각도 되지 않습니다. 기술은 피해를 줄 수 없는 괴물을 지나쳐 조준합니다.`,
        },
        {
          en: `A resistance never goes below -100%, where the monster takes double.`,
          ko: `저항은 -100% 아래로 내려가지 않으며, 이때 괴물은 2배 피해를 받습니다.`,
        },
        {
          en: `Four things lower a monster’s resistances: the ${necro.en}’s curses (Amplify Damage and Decrepify lower its physical resistance), an aura it stands in (Conviction: fire, cold and lightning), Lower Resist (fire, cold, lightning and poison: yours, or the curse your mercenary’s gear casts, the stronger alone), and your -% to Enemy Resistance (items, the ${sorc.en}’s Fire, Cold and Lightning Mastery, Charsi’s ranks; physical too).`,
          ko: `괴물의 저항을 낮추는 것은 네 가지입니다. ${k(necro)}의 저주(${josa(ko('Amplify Damage'), WA)} ${josa(ko('Decrepify'), EUN)} 물리 저항을 낮춤), 괴물이 서 있는 오라(${ko('Conviction')}: 화염, 냉기, 번개), ${ko('Lower Resist')}(화염, 냉기, 번개, 독. 내 것이나 용병 장비가 거는 저주 중 더 강한 쪽만), 그리고 적 저항 감소(아이템, ${k(sorc)}의 ${ko('Fire Mastery')}, ${ko('Cold Mastery')}, ${ko('Lightning Mastery')}, ${ko('Charsi')}의 단계, 물리 포함)입니다.`,
        },
        {
          en: `Each lowers a resistance under 100% in full. On an immune monster each lowers it by <b>${part(fifth).en}</b> of its value, rounded down, which can break the immunity.`,
          ko: `각각 100% 미만의 저항은 그대로 낮춥니다. 면역 괴물에게는 각각 수치의 <b>${part(fifth).ko}</b>(내림)만큼 낮추며, 이것으로 면역이 깨질 수 있습니다.`,
        },
        {
          en: `For example, a monster at 110% fire resistance under -50% to Enemy Fire Resistance sits at <b>${lowered(110, 50)}%</b>, still immune. Under -60% it sits at <b>${lowered(110, 60)}%</b> and takes ${100 - lowered(110, 60)}% of a fire hit.`,
          ko: `예를 들어 화염 저항 110%인 괴물은 적 화염 저항 -50%에서 <b>${lowered(110, 50)}%</b>로 여전히 면역입니다. -60%에서는 <b>${lowered(110, 60)}%</b>가 되어 화염 공격의 ${100 - lowered(110, 60)}%를 받습니다.`,
        },
        {
          en: `A Sunder Charm in your Charms window breaks its element’s immunity outright, as in Diablo II: Resurrected: a monster immune to it is at <b>${lowered(110, 0, true)}%</b> instead, whatever its resistance, and takes ${100 - lowered(110, 0, true)}% of a hit. No longer immune, it takes your -% to Enemy Resistance in full, and Amplify Damage and Decrepify too on physical; Conviction and Lower Resist still count ${part(fifth).en}. Under -60% to Enemy Fire Resistance a sundered 110% fire immune sits at <b>${lowered(110, 60, true)}%</b>.`,
          ko: `부적 창의 파괴 부적은 디아블로 II: 레저렉션처럼 그 속성의 면역을 바로 깨뜨립니다. 그 속성에 면역인 괴물은 저항과 상관없이 대신 <b>${lowered(110, 0, true)}%</b>가 되어 공격의 ${100 - lowered(110, 0, true)}%를 받습니다. 더 이상 면역이 아니므로 적 저항 감소는 온전히, 물리라면 ${ko('Amplify Damage')}과(와) ${ko('Decrepify')}도 온전히 적용되고, ${ko('Conviction')}과(와) ${ko('Lower Resist')}은(는) 여전히 ${part(fifth).ko}만 적용됩니다. 적 화염 저항 -60%에서 파괴된 110% 화염 면역 괴물은 <b>${lowered(110, 60, true)}%</b>가 됩니다.`,
        },
        {
          en: `Curses, auras and Lower Resist look at the monster’s own resistance. Your -% to Enemy Resistance comes last, on what they leave: in full if that is under 100%, ${part(fifth).en} if it is still 100% or more.`,
          ko: `저주, 오라, ${josa(ko('Lower Resist'), EUN)} 괴물 자신의 저항을 기준으로 합니다. 적 저항 감소는 마지막으로, 그것들이 남긴 값에 적용됩니다. 100% 미만이면 그대로, 여전히 100% 이상이면 ${part(fifth).ko}입니다.`,
        },
        {
          en: `Unlike Diablo II, your -% to Enemy Resistance breaks immunities too, the same way: Diablo II’s never lowers an immune monster’s resistance. And the ${sorc.en}’s Fire, Cold and Lightning Mastery lower Enemy Resistance as well as raising your damage, where Diablo II’s Fire and Lightning Mastery only raise it.`,
          ko: `디아블로 II와 달리 적 저항 감소도 같은 방식으로 면역을 깹니다. 디아블로 II에서는 면역 괴물의 저항을 낮추지 못합니다. 또한 ${k(sorc)}의 ${ko('Fire Mastery')}, ${ko('Cold Mastery')}, ${josa(ko('Lightning Mastery'), EUN)} 피해를 올리면서 적 저항도 낮추며, 디아블로 II에서는 ${josa(ko('Fire Mastery'), WA)} ${josa(ko('Lightning Mastery'), I)} 피해만 올립니다.`,
        },
        {
          en: `What makes a monster take more damage without lowering a resistance (Battle Cry, Inner Sight, Cloak of Shadows) never breaks an immunity. Several add up.`,
          ko: `저항을 낮추지 않고 받는 피해만 늘리는 것(${ko('Battle Cry')}, ${ko('Inner Sight')}, ${ko('Cloak of Shadows')})은 면역을 깨지 않습니다. 여러 개는 합산됩니다.`,
        },
        {
          en: `Unlike Diablo II, a monster holds every different curse at once. The same curse again renews it, the stronger and the longer winning. Amplify Damage and Decrepify replace each other.`,
          ko: `디아블로 II와 달리 괴물은 서로 다른 저주를 모두 동시에 받습니다. 같은 저주를 다시 걸면 갱신되며, 더 강하고 더 긴 쪽이 남습니다. ${josa(ko('Amplify Damage'), WA)} ${josa(ko('Decrepify'), EUN)} 서로를 대체합니다.`,
        },
        {
          en: `A Possessed champion takes curses, Battle Cry and Inner Sight as any champion does.`,
          ko: `${ko('Possessed')} 정예 괴물도 다른 정예 괴물처럼 저주, ${ko('Battle Cry')}, ${ko('Inner Sight')}에 걸립니다.`,
        },
      ],
    },
    {
      id: 'on-monsters',
      title: {
        en: 'What your hits leave on monsters',
        ko: '공격이 괴물에게 남기는 효과',
      },
      rules: [
        {
          en: `A frozen monster stands still and can’t attack. A freeze lasts ${freezeN.en} as long on Nightmare and ${freezeH.en} in Hell and the Terror tiers, and shorter by the monster’s cold resistance. A skill’s freeze holds a champion, a unique and an act boss for less time.`,
          ko: `빙결된 괴물은 멈춰 서서 공격하지 못합니다. 빙결은 악몽에서 ${freezeN.ko}, 지옥과 공포 영역 단계에서 ${freezeH.ko}만큼 지속되며, 괴물의 냉기 저항만큼 더 짧아집니다. 기술의 빙결은 정예 괴물, 고유 괴물, 막 우두머리를 더 짧게 붙잡습니다.`,
        },
        {
          en: `An act boss can’t be frozen again until it has stood free <b>${ACT_BOSS_THAW}</b> times as long as its last freeze held it.`,
          ko: `막 우두머리는 마지막 빙결 시간의 <b>${ACT_BOSS_THAW}</b>배만큼 풀려 있어야 다시 빙결됩니다.`,
        },
        {
          en: `Items’ Freezes Target freezes normal monsters and minions, and only chills champions, uniques and act bosses. A monster immune to cold takes neither, nor one Diablo II spares from cold.`,
          ko: `아이템의 ${josa(ko('Freezes target'), EUN)} 일반 괴물과 하수인을 빙결시키고, 정예 괴물, 고유 괴물, 막 우두머리는 냉각만 시킵니다. 냉기 면역 괴물과 디아블로 II가 냉기에서 면하는 괴물에게는 둘 다 통하지 않습니다.`,
        },
        {
          en: `Curses that take over a monster’s mind (Terror, Dim Vision, Confuse, Attract, and items’ Hit Blinds Target) last ${curseN.en} as long on Nightmare and ${curseH.en} in Hell and the Terror tiers. Other curses last their full length.`,
          ko: `괴물의 정신을 지배하는 저주(${ko('Terror')}, ${ko('Dim Vision')}, ${ko('Confuse')}, ${ko('Attract')}, 아이템의 적중 시 대상 실명)는 악몽에서 ${curseN.ko}, 지옥과 공포 영역 단계에서 ${curseH.ko}만큼 지속됩니다. 다른 저주는 정해진 시간만큼 지속됩니다.`,
        },
        {
          en: `${mindCurses.en} hold a champion and a unique for less time, and never take an act boss.`,
          ko: `${josa(mindCurses.ko, EUN)} 정예 괴물과 고유 괴물에게는 더 짧게 걸리고, 막 우두머리에게는 걸리지 않습니다.`,
        },
        {
          en: `Items’ Hit Blinds Target and Hit Causes Monster to Flee work on normal monsters and minions only: a blinded one loses you unless you’re close, a fleeing one runs from you.`,
          ko: `아이템의 적중 시 대상 실명과 적중 시 괴물 도주는 일반 괴물과 하수인에게만 통합니다. 실명한 괴물은 가까이 있지 않으면 영웅을 놓치고, 도주하는 괴물은 영웅에게서 달아납니다.`,
        },
        {
          // literal: afflictions.ts MAX_SLOW 0.9, MAX_SLOW_ELITE 0.5.
          en: `Items’ Slows Target slows a monster’s pace and attacks, by at most <b>90%</b> for a normal monster or a minion and <b>50%</b> for a champion, a unique or an act boss.`,
          ko: `아이템의 대상 감속은 괴물의 이동과 공격을 늦추며, 일반 괴물과 하수인은 최대 <b>90%</b>, 정예 괴물, 고유 괴물, 막 우두머리는 최대 <b>50%</b>입니다.`,
        },
        {
          // literal: bestiary.ts KNOCK_CHANCE (small 1, large 0.25, the rest 0.5), strikes.ts knockDistance, KNOCK_FADE 1.
          en: `Items’ Knockback shoves a monster back and stops what it was doing, farther sideways than up or down. A small monster is shoved on every hit, a large one a quarter of the time and the rest half the time, never an act boss, a frozen monster, or one Diablo II never knocks back, such as Izual, the Ancients or a nest. From an arrow, a bolt or a thrown weapon, each knock a monster took from one lately halves the next one’s push, one fewer counting each second, so a stream of arrows keeps it in reach.`,
          ko: `아이템의 밀쳐내기는 괴물을 뒤로 밀고 하던 행동을 끊으며, 위아래보다 옆으로 더 멀리 밉니다. 작은 괴물은 매번, 큰 괴물은 4번에 1번, 나머지는 2번에 1번 밀리며, 막 우두머리, 빙결된 괴물, 그리고 이주알, 고대인, 둥지처럼 디아블로 II에서 밀리지 않는 괴물은 밀리지 않습니다. 화살, 볼트, 투척 무기의 밀쳐내기는 괴물이 최근에 그런 공격으로 밀려난 횟수마다 다음 밀어내는 거리가 절반이 되고, 그 횟수는 1초마다 하나씩 줄어들어 연이은 화살에도 괴물이 사거리 안에 머뭅니다.`,
        },
        {
          en: `What cuts a monster’s blows (Weaken, Decrepify, Taunt) multiplies together, but its blows always keep at least <b>${pct(BLUNT_FLOOR)}</b> of their damage, as in Diablo II.`,
          ko: `괴물의 공격을 약하게 하는 효과(${ko('Weaken')}, ${ko('Decrepify')}, ${ko('Taunt')})는 서로 곱해지지만, 디아블로 II처럼 공격 피해는 최소 <b>${pct(BLUNT_FLOOR)}</b>는 남습니다.`,
        },
      ],
    },
    {
      id: 'your-defenses',
      title: { en: 'Monsters’ hits on you', ko: '괴물의 공격' },
      intro: {
        en: `A monster’s hit can be avoided or blocked whole. What lands is then cut, in the order below.`,
        ko: `괴물의 공격은 통째로 회피하거나 막을 수 있습니다. 적중한 공격은 아래 순서로 피해가 줄어듭니다.`,
      },
      rules: [
        {
          en: `A melee blow or a missile with physical damage first rolls to hit against your Defense, as in Diablo II (see <a href="@wiki/stats/#defense">Stats</a>). One that misses does nothing to you. Your mercenary and your summons don’t roll: every blow that reaches them lands.`,
          ko: `근접 공격이나 물리 피해가 있는 투사체는 먼저 디아블로 II처럼 내 방어력에 대해 적중을 굴립니다(<a href="@wiki/stats/#defense">수치</a> 참고). 빗나간 공격은 아무 효과도 주지 않습니다. 용병과 소환수는 굴리지 않으며, 닿은 공격은 모두 적중합니다.`,
        },
        {
          en: `Some skills avoid a hit whole: the ${amazon.en}’s ${dodge.en}, the ${assassin.en}’s Weapon Block, the ${sorc.en}’s ${armors.en}.`,
          ko: `일부 기술은 공격을 통째로 피합니다. ${k(amazon)}의 ${dodge.ko}, ${k(assassin)}의 ${ko('Weapon Block')}, ${k(sorc)}의 ${armors.ko}입니다.`,
        },
        {
          // literal: combat.ts blockChance, (Dexterity − 15) over (level × 2).
          en: `A shield blocks on Diablo II’s chance: its Chance to Block, with your class’s bonus and Increased Chance of Blocking, times (Dexterity − ${noBlock}), over twice your level. At most <b>${pct(maxBlock)}</b>, and ${part(Math.round(maxBlock / movingBlock)).en} of it while you move.`,
          ko: `방패는 디아블로 II의 확률로 막습니다. 방패의 막기 확률(직업 보너스와 막기 확률 증가 포함) × (민첩 − ${noBlock}) ÷ (레벨 × 2)입니다. 최대 <b>${pct(maxBlock)}</b>이며, 이동 중에는 ${part(Math.round(maxBlock / movingBlock)).ko}입니다.`,
        },
        {
          en: `It counts the Dexterity your class starts with, your points’, Charsi’s ranks’ and your items’.`,
          ko: `직업의 시작 민첩, 포인트, ${ko('Charsi')}의 단계, 아이템의 민첩이 계산됩니다.`,
        },
        {
          en: `Without a shield, or with ${noBlock} Dexterity or less, you never block. Holy Shield adds its Chance to Block to the shield’s, and lets a ${paladin.en} with no shield worn block too.`,
          ko: `방패가 없거나 민첩이 ${noBlock} 이하면 막지 못합니다. ${josa(ko('Holy Shield'), EUN)} 막기 확률을 방패의 확률에 더하며, 방패를 들지 않은 ${k(paladin)}도 막을 수 있게 합니다.`,
        },
        {
          en: `A block turns aside a melee blow or a missile with physical damage. A missile of pure fire, cold, lightning or magic is never blocked. While the block plays you can’t block again: Faster Block Rate shortens it.`,
          ko: `막기는 근접 공격이나 물리 피해가 있는 투사체를 막습니다. 순수한 화염, 냉기, 번개, 마법 투사체는 막을 수 없습니다. 막기 동작 중에는 다시 막을 수 없으며, 막기 속도가 이 동작을 줄입니다.`,
        },
        {
          en: `Items’ Melee Damage Reduced and Missile Damage Reduced (Diablo II’s Defense vs. Melee and vs. Missile) cut the physical damage of melee blows and of missiles, each by at most <b>${MAX_DAMAGE_REDUCTION}%</b>.`,
          ko: `아이템의 근접 피해 감소와 투사체 피해 감소(디아블로 II의 근접 공격 방어력과 원거리 공격 방어력)는 각각 근접 공격과 투사체의 물리 피해를 최대 <b>${MAX_DAMAGE_REDUCTION}%</b>까지 줄입니다.`,
        },
        {
          en: `A physical hit that lands is cut by your Damage Reduced, at most <b>${MAX_DAMAGE_REDUCTION}%</b> (<b>${reducedCap(true)}%</b> in the Terror tiers): items, Charsi’s ranks, the ${assassin.en}’s Fade and the ${necro.en}’s Bone Armor (see <a href="@wiki/stats/#defense">Stats</a>).`,
          ko: `적중한 물리 공격은 피해 감소로 최대 <b>${MAX_DAMAGE_REDUCTION}%</b>(공포 영역 단계에서는 <b>${reducedCap(true)}%</b>)까지 줄어듭니다. 아이템, ${ko('Charsi')}의 단계, ${k(assassin)}의 ${ko('Fade')}, ${k(necro)}의 ${ko('Bone Armor')}입니다(<a href="@wiki/stats/#defense">수치</a> 참고).`,
        },
        {
          en: `A fire, cold, lightning or magic hit first loses your Magic Damage Reduced, <b>${LIFE_SCALE}</b> life a point. Then your resistance takes its share (magic has none).`,
          ko: `화염, 냉기, 번개, 마법 공격은 먼저 마법 피해 감소만큼 줄어들며, 1포인트마다 생명력 <b>${LIFE_SCALE}</b>입니다. 그다음 저항이 비율만큼 줄입니다(마법은 저항 없음).`,
        },
        {
          // literal: combat.ts MAX_ABSORB, 40.
          en: `Then Absorb turns part of a fire, cold or lightning hit into life: its percent of the hit (at most <b>40%</b>), then its points of what’s left. Magic Absorb turns its points of a magic hit into life.`,
          ko: `그다음 흡수가 화염, 냉기, 번개 공격의 일부를 생명력으로 바꿉니다. 먼저 비율(최대 <b>40%</b>), 그다음 남은 피해에서 고정 수치만큼입니다. ${josa(ko('Magic Absorb'), EUN)} 마법 공격에서 고정 수치만큼을 생명력으로 바꿉니다.`,
        },
        {
          en: `Last, the ${sorc.en}’s Energy Shield takes its share of what’s left, of every type, the ${necro.en}’s Bone Armor all of a physical hit, and the Druid’s Cyclone Armor its share of fire, cold and lightning.`,
          ko: `마지막으로 ${k(sorc)}의 ${josa(ko('Energy Shield'), I)} 남은 피해에서 유형과 관계없이 자기 몫을 받고, ${k(necro)}의 ${josa(ko('Bone Armor'), I)} 물리 피해를 모두, 드루이드의 ${josa(ko('Cyclone Armor'), I)} 화염, 냉기, 번개 피해에서 자기 몫을 받습니다.`,
        },
        {
          en: `Bone Armor’s bone takes all of each physical hit until it is used up, as Diablo II’s, and grows back whole in <b>${BONE_REGROW}</b> seconds. Energy Shield takes its share from your mana, at most <b>${SHIELD_HIT_MOST}</b> mana a hit.`,
          ko: `${josa(ko('Bone Armor'), I)} 만든 뼈는 디아블로 II처럼 다 닳을 때까지 물리 공격을 모두 받고, <b>${BONE_REGROW}</b>초 만에 다시 가득 찹니다. ${josa(ko('Energy Shield'), EUN)} 자기 몫을 마나에서 받으며, 공격 하나에 최대 <b>${SHIELD_HIT_MOST}</b>의 마나를 씁니다.`,
        },
        {
          en: `Your resistances drop by <b>${-nightmare.resistPenalty}</b> on Nightmare and <b>${-hell.resistPenalty}</b> in Hell and the Terror tiers${normal.resistPenalty ? '' : ', none on Normal'} (see <a href="@wiki/stats/#defense">Stats</a>).`,
          ko: `저항은 악몽에서 <b>${-nightmare.resistPenalty}</b>, 지옥과 공포 영역 단계에서 <b>${-hell.resistPenalty}</b> 낮아지며${normal.resistPenalty ? '' : ', 보통에서는 낮아지지 않습니다'}(<a href="@wiki/stats/#defense">수치</a> 참고).`,
        },
      ],
    },
    {
      id: 'on-you',
      title: {
        en: 'What monsters leave on you',
        ko: '괴물이 영웅에게 남기는 효과',
      },
      rules: [
        {
          en: `The HUD’s row of debuffs shows each one on you, with its seconds left. Its hover names it and says what it does.`,
          ko: `HUD의 약화 효과 줄에 걸린 효과와 남은 시간이 표시됩니다. 마우스를 올리면 이름과 효과가 나옵니다.`,
        },
        {
          en: `Poison deals its damage over its seconds and fills your life globe green. A new poison replaces yours only if it deals at least as much in all. Your poison resistance cuts each second of it.`,
          ko: `독은 정해진 시간 동안 피해를 주며 생명력 구슬을 초록색으로 채웁니다. 새 독은 총 피해가 기존 독 이상일 때만 기존 독을 대체합니다. 독 저항이 매 순간의 피해를 줄입니다.`,
        },
        {
          en: `A poison lasts longer on Nightmare and Hell: the difficulty’s resistance penalty goes into your Poison Length Reduced. With none, it lasts twice as long in Hell.`,
          ko: `악몽과 지옥에서는 독이 더 오래 지속됩니다. 난이도의 저항 불이익이 독 지속시간 감소에 적용됩니다. 독 지속시간 감소가 없으면 지옥에서 2배로 지속됩니다.`,
        },
        {
          en: `Cold chills you, slowing you. Your cold resistance, after the difficulty’s penalty, sets how long: with none it lasts twice as long in Hell. Unlike a monster’s, a chill on you isn’t shortened on Nightmare or Hell.`,
          ko: `냉기는 영웅을 냉각시켜 느리게 합니다. 지속 시간은 난이도 불이익이 적용된 냉기 저항이 정합니다. 냉기 저항이 없으면 지옥에서 2배로 지속됩니다. 괴물과 달리 영웅의 냉각은 악몽과 지옥에서 짧아지지 않습니다.`,
        },
        {
          en: `A monster’s freeze never stops you, as in Diablo II: it chills you for the freeze’s length instead. Cannot Be Frozen keeps chills and freezes off you, and Half Freeze Duration halves them. A Holy Freeze aura still slows you through Cannot Be Frozen, as in Diablo II, without turning you blue.`,
          ko: `디아블로 II처럼 괴물의 빙결은 영웅을 멈춰 세우지 않고, 그 빙결 시간만큼 냉각시킵니다. 빙결되지 않음은 냉각과 빙결을 막고, 빙결 지속시간 절반으로 감소는 지속 시간을 절반으로 줄입니다. ${josa(ko('Holy Freeze'), EUN)} 디아블로 II처럼 빙결되지 않음이 있어도 느리게 하지만, 영웅이 파랗게 물들지는 않습니다.`,
        },
        {
          en: `Slows add up (a chill, Decrepify, a spider’s web, a monster’s Holy Freeze), but never take you under <b>${pct(slowFloor)}</b> of your base speed. The faster you run, the more of your pace you keep.`,
          ko: `감속은 합산되지만(냉각, ${ko('Decrepify')}, 거미줄, 괴물의 ${ko('Holy Freeze')}) 기본 속도의 <b>${pct(slowFloor)}</b> 아래로는 내려가지 않습니다. 빨리 달릴수록 더 많은 속도가 남습니다.`,
        },
        {
          en: `A monster’s Amplify Damage takes <b>${AMPLIFY_RESIST}</b> off your Damage Reduced, and its Decrepify <b>${DECREPIFY_RESIST}</b> and slows you. This comes off before the <b>${MAX_DAMAGE_REDUCTION}%</b> cap: with ${MAX_DAMAGE_REDUCTION}% Damage Reduced, an amplified physical hit deals <b>${pct(amplified)}</b>.`,
          ko: `괴물의 ${josa(ko('Amplify Damage'), EUN)} 피해 감소를 <b>${AMPLIFY_RESIST}</b>, ${josa(ko('Decrepify'), EUN)} <b>${DECREPIFY_RESIST}</b> 낮추고 느리게 합니다. 이는 <b>${MAX_DAMAGE_REDUCTION}%</b> 상한 전에 적용됩니다. 피해 감소가 ${MAX_DAMAGE_REDUCTION}%일 때 증폭된 물리 공격은 <b>${pct(amplified)}</b>의 피해를 줍니다.`,
        },
        {
          en: `You hold one curse at a time: a new one replaces the other. Monsters’ curses on you last their full length on every difficulty, shorter only under the ${assassin.en}’s Fade.`,
          ko: `영웅에게는 저주가 하나만 걸립니다. 새 저주가 기존 저주를 대체합니다. 괴물이 거는 저주는 모든 난이도에서 정해진 시간만큼 지속되며, ${k(assassin)}의 ${ko('Fade')}만 이를 줄입니다.`,
        },
        {
          en: `A unique’s aura reaches you while you stand in it: Conviction lowers your fire, cold and lightning resistance, and Holy Freeze slows you. Holy Fire, Holy Freeze and Holy Shock strike you every <b>${num(PERDELAY)}</b> seconds, and nothing avoids or blocks it.`,
          ko: `고유 괴물의 오라 안에 서 있으면 영향을 받습니다. ${josa(ko('Conviction'), EUN)} 화염, 냉기, 번개 저항을 낮추고, ${josa(ko('Holy Freeze'), EUN)} 느리게 합니다. ${ko('Holy Fire')}, ${ko('Holy Freeze')}, ${josa(ko('Holy Shock'), EUN)} <b>${num(PERDELAY)}</b>초마다 피해를 주며, 회피하거나 막을 수 없습니다.`,
        },
        {
          en: `Mana Burn sets your skills’ recharges back, as there is no mana to burn.`,
          ko: `태울 마나가 없으므로 ${josa(ko('Mana Burn'), EUN)} 기술의 재사용 대기 시간을 늘립니다.`,
        },
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'damage/',
  group: 'hero',
  title: { en: 'Damage', ko: '피해' },
  sub: {
    en: 'How your damage is worked out, monsters’ resistances and immunities, and how monsters’ hits on you are cut.',
    ko: '피해 계산, 괴물의 저항과 면역, 괴물의 공격이 줄어드는 방식.',
  },
  description:
    'D2 Survivors damage: skill damage, +skills, synergies, critical strikes, damage types, monster resistances and immunities and how to break them, afflictions, and how monsters’ hits are reduced.',
  covers: [
    'src/game/combat.ts',
    'src/game/terrorCaps.ts',
    'src/game/absorbs.ts',
    'src/game/strikes.ts',
    'src/game/skills.ts',
    'src/game/skillDamage.ts',
    'src/game/skillMods.ts',
    'src/game/classes/d2Damage.ts',
    'src/game/classes/kit.ts',
    'src/game/afflictions.ts',
    'src/game/playerAfflictions.ts',
    'src/game/monsterAuras.ts',
    'src/game/debuffs.ts',
    'src/game/monsterMissiles.ts',
    'src/game/difficulty.ts',
    'src/game/items.ts',
    'src/game/itemStats.ts',
    'src/game/enemies.ts',
    'src/game/randomUniques.ts',
    'src/game/minions.ts',
    'src/game/terror.ts',
    'src/game/Game.ts',
    'src/game/classes/amazon.ts',
    'src/game/classes/assassin.ts',
    'src/game/classes/barbarian.ts',
    'src/game/classes/druid.ts',
    'src/game/classes/necromancer.ts',
    'src/game/classes/paladin.ts',
    'src/game/classes/sorceress.ts',
    'src/game/defense.ts',
    'src/game/summonBodies.ts',
    'src/game/chill.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
