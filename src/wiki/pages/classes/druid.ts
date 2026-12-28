// The Druid's written notes (HOR-3884): how he plays in this game, his forms, summons and passives, and his first card
// at the top of his class page, and on each skill's and passive's page what its generated lines can't
// say: how it scales, what it does differently from Diablo II, its exceptions. Every number comes from the game's code.
import { both, type WikiData } from '../../data.ts';
import { kitFor } from '../../../game/classes/index.ts';
import { ARMAGEDDON_PHYSICAL, BOULDER_PHYSICAL, CLEAVE, CYCLONE_REGROW, CYCLONE_SHARE, CYCLONE_WIND, formCrit, FURY_PACE, oakLife, RABIES_HOP_EVERY, VOLCANO_PHYSICAL } from '../../../game/classes/druid.ts';
import { CASTER_GEAR_D2_LEVELS, GEAR_D2_LEVELS } from '../../../game/classes/d2Damage.ts';
import { evolvedBoost } from '../../../game/classes/kit.ts';
import { ARMOR_HOLD, MARK_SECONDS } from '../../../game/gearHooks.ts';
import { SKILLS } from '../../../game/skills.ts';
import { firstCardSkills, HELL_OPENING_IMMUNE } from '../../../game/upgrades.ts';
import type { Line } from '../../text.ts';
import type { ClassNotes, Section } from '../types.ts';

const k = (en: string) => both(en).ko ?? en;
const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (x: number) => String(Number(x.toFixed(2)));
/** `word` with its Korean particle, by whether its last syllable ends in a consonant: ["은", "는"], ["과", "와"]... */
const josa = (word: string, [after, bare]: [string, string]) => {
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? after : bare);
};
const EUN: [string, string] = ['은', '는'];
const I: [string, string] = ['이', '가'];
const WA: [string, string] = ['과', '와'];
const EUL: [string, string] = ['을', '를'];

/** The first card's skills by tree, in the skill panel's order: "Raven or Poison Creeper", "Werewolf", "Firestorm". */
function firstCards(): Line[] {
  const kit = kitFor('druid')!;
  const ids = firstCardSkills(kit);
  return ([1, 2, 3] as const)
    .map((tree) => ids.filter((id) => SKILLS[id].tree === tree).map((id) => SKILLS[id].name))
    .filter((names) => names.length)
    .map((names) => ({ en: names.join(' or '), ko: names.map(k).join(' 또는 ') }));
}

function druidOverview(): Section[] {
  const cards = firstCards();
  const opening = HELL_OPENING_IMMUNE.includes(SKILLS.firestorm.element);
  return [
    {
      id: 'play',
      title: { en: 'How you play', ko: '플레이 방식' },
      rules: [
        {
          en: `Every skill you hold casts on its own recharge: your spells, your summons and both wereforms’ blows alike.`,
          ko: `가진 기술은 모두 각자의 재사용 대기 시간에 따라 저절로 시전됩니다. 주문, 소환수, 두 변신 형태의 공격 모두 마찬가지입니다.`,
        },
        {
          en: `Unlike Diablo II, a form stops nothing: as a werewolf or a werebear you still cast your spells and raise your summons.`,
          ko: `디아블로 II와 달리 변신해도 막히는 것이 없습니다. 늑대인간이나 곰인간 상태에서도 주문을 시전하고 소환수를 불러냅니다.`,
        },
        {
          en: `Your Elemental Skills are spells: fire (Firestorm, Molten Boulder, Fissure, Volcano, Armageddon), cold (Arctic Blast, Hurricane) and physical whirlwinds that stun (Twister, Tornado).`,
          ko: `${josa(k('Elemental Skills'), EUN)} 주문입니다. 화염(${k('Firestorm')}, ${k('Molten Boulder')}, ${k('Fissure')}, ${k('Volcano')}, ${k('Armageddon')}), 냉기(${k('Arctic Blast')}, ${k('Hurricane')}), 그리고 기절시키는 물리 바람(${k('Twister')}, ${k('Tornado')})입니다.`,
        },
        {
          en: `Energy raises your fire and cold spells. Twister and Tornado are physical spells: Strength and Energy both raise them.`,
          ko: `에너지는 화염과 냉기 주문을 강화합니다. ${josa(k('Twister'), WA)} ${josa(k('Tornado'), EUN)} 물리 주문이어서 힘과 에너지가 모두 강화합니다.`,
        },
        {
          en: `Items’ +% to Fire and Cold Skill Damage multiply your fire and cold spells, apart from Energy’s bonus rather than added into it (see <a href="@wiki/damage/">Damage</a>).`,
          ko: `아이템의 화염 기술 피해 +%와 냉기 기술 피해 +%는 에너지의 보너스에 더해지지 않고 따로 화염과 냉기 주문을 곱합니다(<a href="@wiki/damage/">피해</a> 참고).`,
        },
        {
          en: `Your Shape Shifting Skills are weapon blows: your weapon’s damage, Strength and items’ +% Damage raise them, and they can critically strike.`,
          ko: `${josa(k('Shape Shifting Skills'), EUN)} 무기 공격입니다. 무기의 피해, 힘, 아이템의 +% 피해가 강화하며, 치명타를 낼 수 있습니다.`,
        },
        {
          en: `A wereform strikes only monsters within reach of where you stand, and never leaps at one.`,
          ko: `변신 형태는 내가 선 자리에서 닿는 괴물만 공격하며, 괴물에게 뛰어들지 않습니다.`,
        },
        {
          en: `Increased Attack Speed and your weapon’s speed quicken your wereform swings, as Diablo II’s; items’ Faster Cast Rate doesn’t.`,
          ko: `디아블로 II처럼 ${k('Increased Attack Speed')}와 무기의 속도가 변신 형태의 공격을 빠르게 하며, 아이템의 ${josa(k('Faster Cast Rate'), EUN)} 그렇지 않습니다.`,
        },
        {
          en: `Your Summoning Skills raise beasts that fight (ravens, wolves, the grizzly, poison creepers), and a spirit and vines that follow you, fight nothing and are never attacked.`,
          ko: `${josa(k('Summoning Skills'), EUN)} 싸우는 짐승(큰까마귀, 늑대, 회색곰, ${k('Poison Creeper')})과, 나를 따라다니며 싸우지 않고 공격받지도 않는 혼령과 덩굴을 불러냅니다.`,
        },
        {
          en: `Your spells and beasts grow with +skills along Diablo II’s curve where it gives more, each +1 worth <b>${num(CASTER_GEAR_D2_LEVELS)}</b> of Diablo II’s levels, where the Amazon’s and the Barbarian’s are worth <b>${num(GEAR_D2_LEVELS)}</b> (see <a href="@wiki/damage/#your-damage">Damage</a>).`,
          ko: `주문과 짐승은 디아블로 II의 곡선이 더 클 때 그 곡선을 따라 +기술로 커지며, +1은 디아블로 II의 <b>${num(CASTER_GEAR_D2_LEVELS)}</b>레벨에 해당합니다. 아마존과 야만용사는 <b>${num(GEAR_D2_LEVELS)}</b>레벨입니다(<a href="@wiki/damage/#your-damage">피해</a> 참고).`,
        },
      ],
    },
    {
      id: 'forms',
      title: { en: 'Wereforms', ko: '변신' },
      rules: [
        {
          en: `Unlike Diablo II, you hold every form’s bonuses at once. A Werewolf skill (Werewolf, Fury) and a Werebear skill (Werebear, Maul, Shock Wave) together give both forms’ life and critical strike chance, and the Werebear’s Defense.`,
          ko: `디아블로 II와 달리 모든 변신 형태의 보너스를 한꺼번에 받습니다. 늑대인간 기술(${k('Werewolf')}, ${k('Fury')})과 곰인간 기술(${k('Werebear')}, ${k('Maul')}, ${k('Shock Wave')})을 함께 가지면 두 형태의 생명력과 치명타 확률, 그리고 ${k('Werebear')}의 방어력을 모두 받습니다.`,
        },
        {
          en: `The critical strike chance a form skill adds is your own while you hold the skill: every hit of yours that can critically strike rolls it, Twister’s and Tornado’s too. Your fire, cold and other elemental spells never critically strike.`,
          ko: `변신 기술이 더하는 치명타 확률은 그 기술을 가진 동안 나 자신의 것입니다. 치명타를 낼 수 있는 내 모든 공격이 이 확률을 받으며, ${josa(k('Twister'), WA)} ${k('Tornado')}도 마찬가지입니다. 화염, 냉기 등 원소 주문은 치명타를 내지 않습니다.`,
        },
        {
          // literal: src/game/classes/druid.ts:88 FORM_HOLD = 2
          en: `A form is only how you’re drawn: the one whose blow landed last, kept at least <b>2</b> seconds before the other takes over.`,
          ko: `변신 형태는 겉모습일 뿐입니다. 마지막으로 공격이 들어간 형태로 보이며, 다른 형태로 바뀌기 전에 최소 <b>2</b>초 유지됩니다.`,
        },
        {
          en: `Unlike Diablo II, a form never runs out. The life it adds comes filled as you take its skill.`,
          ko: `디아블로 II와 달리 변신은 끝나지 않습니다. 변신이 더하는 생명력은 그 기술을 얻을 때 채워진 채로 들어옵니다.`,
        },
        {
          en: `A Werewolf or Werebear your items cast (Wolfhowl’s) counts as one you hold, for any class: it keeps you in its form, with its life, the Werebear’s Defense and critical strike chance. Taking the item off ends the form, its look and its bonuses.`,
          ko: `아이템이 시전하는 ${josa(k('Werewolf'), ['이나', '나'])} ${k('Werebear')}(${k('Wolfhowl')} 등)도 어느 직업이든 직접 가진 기술처럼 취급됩니다. 그 형태가 유지되며, 그 생명력, ${k('Werebear')}의 방어력, 치명타 확률을 받습니다. 아이템을 벗으면 그 형태도 끝나며, 겉모습과 보너스도 사라집니다.`,
        },
        {
          en: `Metamorphosis’s marks come with your strikes while you hold their form, your own or an item’s: the Mark of the Wolf with a Werewolf skill, the Mark of the Bear with a Werebear skill, each for <b>${num(MARK_SECONDS)}</b> seconds as in Diablo II. As you hold every form at once, both can be on you together.`,
          ko: `${k('Metamorphosis')}의 징표는 그 형태를 가진 동안(직접 배운 것이든 아이템의 것이든) 공격할 때 생깁니다. ${josa(k('Mark of the Wolf'), EUN)} 늑대인간 기술이, ${josa(k('Mark of the Bear'), EUN)} 곰인간 기술이 있을 때 생기며, 디아블로 II처럼 각각 <b>${num(MARK_SECONDS)}</b>초 동안 지속됩니다. 모든 형태를 한꺼번에 가지므로 두 징표가 함께 있을 수 있습니다.`,
        },
        {
          en: `The forms’ life and the Oak Sage’s add up rather than multiply: each is a share of your own life and your items’ +Life, as in Diablo II.`,
          ko: `변신 형태의 생명력과 ${k('Oak Sage')}의 생명력은 곱해지지 않고 더해집니다. 각각 디아블로 II처럼 내 생명력과 아이템의 +생명력을 합한 값의 일정 비율입니다.`,
        },
        {
          en: `The Werebear raises your Defense, as Diablo II’s does, which makes monsters’ blows and arrows miss more (see <a href="@wiki/stats/#defense">Stats</a>). The Werewolf gives none, as in Diablo II.`,
          ko: `${josa(k('Werebear'), EUN)} 디아블로 II처럼 방어력을 올려, 괴물의 공격과 화살이 더 자주 빗나가게 합니다(<a href="@wiki/stats/#defense">수치</a> 참고). ${josa(k('Werewolf'), EUN)} 디아블로 II처럼 방어력을 주지 않습니다.`,
        },
        {
          en: `Metamorphosis’s marks come with your strikes while you hold their form, for <b>${MARK_SECONDS}</b> seconds, a strike before the end only making one last longer: Mark of the Wolf with a Werewolf skill, Mark of the Bear with a Werebear skill. Holding both forms, you hold both marks.`,
          ko: `${k('Metamorphosis')}의 징표는 그 형태를 가진 동안 공격할 때 <b>${MARK_SECONDS}</b>초 동안 붙으며, 끝나기 전에 다시 공격하면 지속 시간만 늘어납니다. 늑대인간 기술이 있으면 ${josa(k('Mark of the Wolf'), I)}, 곰인간 기술이 있으면 ${josa(k('Mark of the Bear'), I)} 붙습니다. 두 형태를 모두 가지면 두 징표를 모두 받습니다.`,
        },
      ],
    },
    {
      id: 'summons',
      title: { en: 'Summons', ko: '소환수' },
      rules: [
        {
          en: `Each cast raises one more of each beast that has room, and brings those standing up to your levels without healing them.`,
          ko: `시전할 때마다 자리가 남은 짐승을 종류별로 하나씩 더 불러내고, 이미 있는 짐승은 회복시키지 않은 채 현재 레벨에 맞춥니다.`,
        },
        {
          en: `A beast stays until it dies. Only a raven leaves on its own, after its last peck.`,
          ko: `짐승은 죽을 때까지 남습니다. 큰까마귀만 마지막 쪼기를 마치면 스스로 떠납니다.`,
        },
        {
          en: `Your beasts’ life grows with your character level, or the monsters’ level where that is higher, as Diablo II’s summons stand at their caster’s level.`,
          ko: `디아블로 II의 소환수가 시전자의 레벨을 따르듯, 짐승의 생명력은 캐릭터 레벨에 따라 커집니다. 괴물의 레벨이 더 높으면 그 레벨을 따릅니다.`,
        },
        {
          en: `Gear’s +skills raise your beasts’ blows, never how many come or their life. The ravens a wolf pack keeps are the exception: gear’s +to Raven raises their pecks and life too.`,
          ko: `아이템의 +기술은 짐승의 공격을 강화하지만, 수나 생명력은 늘리지 않습니다. 늑대 무리와 함께 남는 큰까마귀는 예외로, 아이템의 +${josa(k('Raven'), I)} 쪼기와 생명력도 올립니다.`,
        },
        {
          en: `Unlike Diablo II’s, your beasts’ blows take your Strength and your Energy, as your spells and the Necromancer’s summons take Energy.`,
          ko: `디아블로 II와 달리 짐승의 공격은 힘과 에너지를 받습니다. 드루이드의 주문과 강령술사의 소환수가 에너지를 받는 것과 같습니다.`,
        },
        {
          en: `Your beasts pass by monsters immune to physical damage, the poison creepers too.`,
          ko: `짐승은 물리 면역 괴물을 지나칩니다. ${k('Poison Creeper')}도 마찬가지입니다.`,
        },
        {
          en: `Most monsters go for a beast nearer them than you as they go for you, and strike it, and their missiles hit it. An act boss never does, and pushes through them. A beast’s life grows in a Terror tier, as every summon’s.`,
          ko: `대부분의 괴물은 나보다 가까이 있는 짐승을 나처럼 노려 공격하며, 투사체도 짐승을 맞힙니다. 막 우두머리는 짐승을 노리지 않고 밀치고 지나갑니다. 공포 영역 단계에서는 모든 소환수처럼 짐승의 생명력이 늘어납니다.`,
        },
        {
          en: `A summon left off the screen appears at your side.`,
          ko: `화면 밖으로 벗어난 소환수는 내 옆에 나타납니다.`,
        },
        {
          en: `As in Diablo II, an aura from your side, your mercenary’s or your gear’s, reaches your summons within its radius as it reaches you: Defiance makes physical blows on them hurt less, Prayer heals them, Thorns strikes back at what hits them in melee and Fanaticism quickens their attacks (see <a href="@wiki/mercenaries/#desert">Mercenaries</a>).`,
          ko: `디아블로 II처럼 용병이나 장비의 오라는 범위 안의 소환수에게도 나와 똑같이 닿습니다. ${josa(k('Defiance'), EUN)} 소환수가 받는 물리 공격의 피해를 줄이고, ${josa(k('Prayer'), EUN)} 소환수를 회복시키며, ${josa(k('Thorns'), EUN)} 소환수를 근접 공격한 괴물에게 피해를 되돌리고, ${josa(k('Fanaticism'), EUN)} 소환수의 공격을 빠르게 합니다(<a href="@wiki/mercenaries/#desert">용병</a> 참고).`,
        },
        {
          en: `Changing a summon’s skill modifier sends back those raised under the old one; the next casts raise them anew.`,
          ko: `소환수의 기술 변형을 바꾸면 이전 변형으로 불러낸 소환수는 사라지고, 다음 시전부터 새로 불러냅니다.`,
        },
        {
          en: `Summon Spirit Wolf, Summon Dire Wolf or Summon Grizzly cast by your items raises only its own beasts, none of the rest of the pack or the ravens your own skill brings. A beast an item raises never takes the place of those your own skill raised, and your own cast sends it back.`,
          ko: `아이템이 시전하는 ${k('Summon Spirit Wolf')}, ${k('Summon Dire Wolf')}, ${josa(k('Summon Grizzly'), EUN)} 자기 짐승만 불러내며, 내 기술이 함께 데려오는 나머지 무리나 큰까마귀는 오지 않습니다. 아이템이 부른 짐승은 내 기술로 불러낸 짐승을 대신하지 않으며, 내 시전이 그 짐승을 돌려보냅니다.`,
        },
        {
          en: `What your summons kill doesn’t set off your items’ effects on a kill.`,
          ko: `소환수가 처치한 괴물은 아이템의 처치 시 효과를 일으키지 않습니다.`,
        },
      ],
    },
    {
      id: 'your-passives',
      title: { en: 'Your passives', ko: '드루이드의 지속 효과' },
      rules: [
        {
          en: `Lycanthropy, Rabies and Hunger work only while you hold a wereform skill, and Feral Rage’s run speed only with a Werewolf skill.`,
          ko: `${k('Lycanthropy')}, ${k('Rabies')}, ${josa(k('Hunger'), EUN)} 변신 기술을 가지고 있을 때만, ${k('Feral Rage')}의 달리기 속도는 늑대인간 기술이 있을 때만 적용됩니다.`,
        },
        {
          en: `Unlike Diablo II, Feral Rage, Rabies, Hunger, Fire Claws and Cyclone Armor are passives. Rabies and Hunger ride both forms’ blows.`,
          ko: `디아블로 II와 달리 ${k('Feral Rage')}, ${k('Rabies')}, ${k('Hunger')}, ${k('Fire Claws')}, ${josa(k('Cyclone Armor'), EUN)} 지속 효과입니다. ${josa(k('Rabies'), WA)} ${josa(k('Hunger'), EUN)} 두 형태의 공격 모두에 적용됩니다.`,
        },
        {
          en: `Ravenlore and Spirit Keeper are Diablo II pelts, not skills: gear’s +skills never raise them. Your other passives go past level 5 with +skills.`,
          ko: `${josa(k('Ravenlore'), WA)} ${josa(k('Spirit Keeper'), EUN)} 디아블로 II의 가죽 투구에 붙는 능력이지 기술이 아니어서, 아이템의 +기술이 올리지 않습니다. 다른 지속 효과는 +기술로 레벨 5를 넘어 오릅니다.`,
        },
      ],
    },
    {
      id: 'class-rules',
      title: { en: 'The first card', ko: '첫 카드' },
      rules: [
        {
          en: `A run’s first card offers one level-1 skill from each tree: ${cards.map((c) => c.en).join(', ')}. The Druid has no exception to it.`,
          ko: `한 판의 첫 카드는 트리마다 1레벨 기술 하나를 제시합니다. ${cards.map((c) => c.ko).join(', ')}입니다. 드루이드에게는 예외가 없습니다.`,
        },
        ...(opening
          ? [
              {
                en: `On Hell, a first pick of Firestorm brings a second first pick from your other trees, as Hell’s Act I opening is immune to fire.`,
                ko: `지옥에서 첫 선택으로 ${josa(k('Firestorm'), EUL)} 고르면 다른 트리에서 첫 선택을 한 번 더 합니다. 지옥 1막의 시작 지역 괴물이 화염 면역이기 때문입니다.`,
              },
            ]
          : []),
      ],
    },
  ];
}

function druidNotes(): Record<string, Line[]> {
  const cleave = pct(CLEAVE);
  const furyCrit = pct(formCrit('fury', 1));
  const maulCrit = pct(formCrit('maul', 1));
  const plus = pct(evolvedBoost(2) - 1);
  const physicalFire: Line = { en: 'a fire immune still takes that part', ko: '화염 면역 괴물도 그 부분의 피해는 받습니다' };
  const physicalSpell: Line = {
    en: `It is a physical spell: Strength and Energy raise it, and monsters immune to physical damage take none of it.`,
    ko: `물리 주문이어서 힘과 에너지가 강화하며, 물리 면역 괴물은 피해를 받지 않습니다.`,
  };
  const recast: Line = {
    en: `It recharges before it ends, so it goes on without a break while monsters are near.`,
    ko: `끝나기 전에 재사용 대기 시간이 끝나므로, 괴물이 가까이 있는 동안 끊기지 않고 이어집니다.`,
  };
  const d2Points: Line = {
    en: `a skill at its top level is 20 points, and so are an evolution and each skill it evolved from`,
    ko: `최고 레벨 기술은 20포인트이며, 진화한 기술과 그 이전 기술도 각각 20포인트입니다`,
  };
  const pelt: Line = {
    en: `It is a Diablo II pelt’s bonus, not a skill: gear’s +skills don’t raise it.`,
    ko: `디아블로 II 가죽 투구의 능력이지 기술이 아니어서, 아이템의 +기술이 올리지 않습니다.`,
  };
  return {
    firestorm: [
      {
        en: `It aims at the nearest monster within the trails’ reach, and the trails run their full length past it.`,
        ko: `불길이 닿는 거리 안의 가장 가까운 괴물을 겨냥하며, 불길은 그 괴물을 지나 끝까지 뻗어 나갑니다.`,
      },
      {
        en: `Its flames don’t merge: a monster standing in several burns from each.`,
        ko: `불꽃은 합쳐지지 않습니다. 여러 불꽃 위에 선 괴물은 각각에서 피해를 받습니다.`,
      },
      {
        en: `Fire Claws’ +fire damage raises it, beside Energy.`,
        ko: `에너지와 함께 ${k('Fire Claws')}의 화염 피해 증가도 이 기술을 강화합니다.`,
      },
    ],
    arcticBlast: [
      {
        en: `It casts only at a monster close to you. Every shard passes through all the monsters in its way.`,
        ko: `가까이 있는 괴물에게만 시전됩니다. 얼음 조각은 모두 길에 있는 모든 괴물을 관통합니다.`,
      },
      {
        en: `Cyclone Armor raises it twice: its +cold damage and its synergy multiply.`,
        ko: `${josa(k('Cyclone Armor'), EUN)} 이 기술을 두 번 강화합니다. 냉기 피해 증가와 시너지가 곱해집니다.`,
      },
    ],
    eruption: [
      {
        en: `It erupts under the thickest pack near you, an elite or a boss counting extra.`,
        ko: `가까이 있는 가장 빽빽한 무리 아래에서 분출하며, 정예나 우두머리가 있는 무리를 우선합니다.`,
      },
      {
        en: `Each burst strikes every monster it catches, and never critically strikes.`,
        ko: `분출마다 휘말린 모든 괴물을 공격하며, 치명타를 내지 않습니다.`,
      },
    ],
    twister: [
      {
        en: `Each twister passes through monsters, turning toward the toughest near it.`,
        ko: `돌개바람은 괴물을 관통하며, 가까이 있는 가장 강한 괴물 쪽으로 방향을 틉니다.`,
      },
      {
        en: `Its stun, like all your stuns, holds a champion, a unique and above all an act boss for less time.`,
        ko: `드루이드의 다른 기절과 마찬가지로, 기절 시간은 정예 괴물과 고유 괴물에게 더 짧고 막 우두머리에게 가장 짧습니다.`,
      },
      physicalSpell,
    ],
    raven: [
      {
        en: `Each cast raises one raven while there is room. Each raven flies at the nearest monster and leaves after its last peck.`,
        ko: `자리가 남아 있으면 시전할 때마다 큰까마귀를 하나 불러냅니다. 큰까마귀는 가장 가까운 괴물에게 날아가며, 마지막 쪼기를 마치면 떠납니다.`,
      },
      {
        en: `Its pecks never critically strike.`,
        ko: `쪼기는 치명타를 내지 않습니다.`,
      },
      {
        en: `Ravenlore raises its ravens’ life and pecks, and so does Heart of Wolverine’s damage while it is with you.`,
        ko: `${josa(k('Ravenlore'), I)} 큰까마귀의 생명력과 쪼기를 강화하며, ${josa(k('Heart of Wolverine'), I)} 함께 있으면 그 피해 보너스도 더해집니다.`,
      },
    ],
    plaguePoppy: [
      {
        en: `Its poison is most of what it deals: each bite is a small blow that renews the poison on the monster. A monster carries one poison at a time, the stronger one.`,
        ko: `이 기술의 피해는 대부분 독입니다. 무는 공격 자체는 약하며, 물 때마다 괴물의 독이 갱신됩니다. 괴물은 한 번에 독을 하나만 지니며, 더 강한 독이 남습니다.`,
      },
      {
        en: `Spirit Keeper raises its poison and Ravenlore its life.`,
        ko: `${josa(k('Spirit Keeper'), I)} 독을, ${josa(k('Ravenlore'), I)} 생명력을 강화합니다.`,
      },
      {
        en: `A creeper picks its fights as a physical summon: it passes by monsters immune to physical damage, and its poison does nothing to monsters immune to poison.`,
        ko: `덩굴은 물리 소환수처럼 싸울 상대를 고릅니다. 물리 면역 괴물은 지나치며, 독 면역 괴물에게는 독이 듣지 않습니다.`,
      },
    ],
    oakSage: [
      {
        en: `The spirit follows you; it fights nothing and nothing attacks it. One spirit of your own is with you at a time, and a lesser one never replaces a greater. One your items raise never replaces your own, and yours replaces it.`,
        ko: `혼령은 나를 따라다니며, 싸우지 않고 공격받지도 않습니다. 직접 부른 혼령은 한 번에 하나뿐이며, 더 약한 혼령이 더 강한 혼령을 대신하지 않습니다. 아이템이 부른 혼령은 내 혼령을 대신하지 않으며, 내 혼령이 그 혼령을 대신합니다.`,
      },
      {
        en: `It deals no damage, so gear’s +skills raise its life bonus past level 8, one Diablo II level each as in Diablo II: <b>+${pct(oakLife(9))}</b> at level 9. Lycanthropy’s life past its level 5 grows the same way.`,
        ko: `피해를 주지 않는 기술이어서, 아이템의 +기술이 생명력 보너스를 레벨 8 너머로 올리며, 디아블로 II처럼 +기술 하나가 디아블로 II의 한 레벨입니다. 레벨 9에서 <b>+${pct(oakLife(9))}</b>입니다. ${k('Lycanthropy')}의 생명력도 레벨 5 너머로 같은 방식으로 오릅니다.`,
      },
      {
        en: `Your own Heart of Wolverine and Spirit of Barbs keep a maxed Oak Sage’s life, raised by +skills the same way.`,
        ko: `직접 배운 ${josa(k('Heart of Wolverine'), WA)} ${josa(k('Spirit of Barbs'), EUN)} 최대 레벨 ${k('Oak Sage')}의 생명력을 유지하며, +기술로 같은 방식으로 오릅니다.`,
      },
      {
        en: `A spirit an item raises (Wisp Projector’s, Heart of the Oak’s, Nature’s Peace’s charges) is Diablo II’s at the charge’s level and nothing more: an Oak Sage <b>+30%</b> life and <b>5%</b> more a level (<b>+35%</b> at Wisp Projector’s level 2), Heart of Wolverine its damage and Attack Rating with no life, Spirit of Barbs its thorns alone.`,
        ko: `아이템이 부른 혼령(${k('Wisp Projector')}, ${k('Heart of the Oak')}, ${k("Nature's Peace")}의 충전)은 충전 레벨의 디아블로 II 혼령 그대로입니다. ${josa(k('Oak Sage'), EUN)} 생명력 <b>+30%</b>에 레벨마다 <b>5%</b>씩 더해지고(${k('Wisp Projector')}의 레벨 2에서 <b>+35%</b>), ${josa(k('Heart of Wolverine'), EUN)} 생명력 없이 피해와 공격 등급을, ${josa(k('Spirit of Barbs'), EUN)} 가시 피해만 줍니다.`,
      },
      {
        en: `Every spirit your items raise counts at once, beside your own: Wisp Projector gives its Oak Sage’s life, its Heart of Wolverine’s damage and Attack Rating and its Spirit of Barbs’ thorns together. Where two give the same bonus (your own Oak Sage and an item’s, or two items’ Oak Sage), only the stronger counts. One spirit is drawn at your heel: your own, else the greatest your items raised.`,
        ko: `아이템이 부른 혼령은 모두 함께, 내 혼령과 나란히 적용됩니다. ${josa(k('Wisp Projector'), EUN)} ${k('Oak Sage')}의 생명력, ${k('Heart of Wolverine')}의 피해와 공격 등급, ${k('Spirit of Barbs')}의 가시 피해를 한꺼번에 줍니다. 두 혼령이 같은 보너스를 주면(내 ${josa(k('Oak Sage'), WA)} 아이템의 것, 또는 두 아이템의 ${k('Oak Sage')}) 더 강한 쪽만 적용됩니다. 발치에 그려지는 혼령은 하나로, 내 혼령이 있으면 그것이, 없으면 아이템이 부른 가장 강한 혼령입니다.`,
      },
      {
        en: `With Heartwood your summons take its life bonus, so gear’s +skills raise their life too.`,
        ko: `${k('Heartwood')} 변형에서는 소환수가 생명력 보너스를 받으므로, 아이템의 +기술이 소환수의 생명력도 올립니다.`,
      },
    ],
    wearwolf: [
      {
        en: `Each claw strikes the toughest monster in reach and sweeps <b>${cleave}</b> of it through the others on that side of you.`,
        ko: `할퀼 때마다 닿는 괴물 중 가장 강한 괴물을 공격하고, 같은 쪽에 있는 다른 괴물에게 그 피해의 <b>${cleave}</b>를 줍니다.`,
      },
      {
        en: `Its critical strike chance is Diablo II’s Attack Rating bonus for the form, read as critical strike chance. While you hold the skill it counts for all your hits that can critically strike, Twister’s and Tornado’s too.`,
        ko: `치명타 확률은 디아블로 II에서 이 형태가 주는 공격 등급 보너스를 치명타 확률로 바꾼 것입니다. 이 기술을 가진 동안 치명타를 낼 수 있는 내 모든 공격에 적용되며, ${josa(k('Twister'), WA)} ${k('Tornado')}도 마찬가지입니다.`,
      },
      {
        en: `As in Diablo II, the werewolf adds no damage of its own: each claw’s physical damage is your weapon’s at every level. Gear’s +skills raise neither it, its speed nor its critical strike chance.`,
        ko: `디아블로 II처럼 늑대인간은 자체 피해를 더하지 않으므로, 할퀴기의 물리 피해는 모든 레벨에서 무기의 피해입니다. 아이템의 +기술은 그 피해, 속도, 치명타 확률을 올리지 않습니다.`,
      },
      {
        en: `Rabies, Hunger and Fire Claws ride every claw, the sweep included.`,
        ko: `${k('Rabies')}, ${k('Hunger')}, ${josa(k('Fire Claws'), EUN)} 휩쓸기를 포함한 모든 할퀴기에 적용됩니다.`,
      },
    ],
    wearbear: [
      {
        en: `Each paw strikes the toughest monster in reach, knocks it back, and splashes <b>${cleave}</b> of the blow on the monsters around it.`,
        ko: `앞발로 칠 때마다 닿는 괴물 중 가장 강한 괴물을 공격해 밀쳐내고, 그 주위 괴물에게 피해의 <b>${cleave}</b>를 줍니다.`,
      },
      {
        en: `Its swing stays the same at every level, as Diablo II’s werebear adds no attack speed. Increased Attack Speed and your weapon’s speed quicken it.`,
        ko: `디아블로 II의 곰인간처럼 공격 속도를 더하지 않으므로, 공격 속도는 모든 레벨에서 같습니다. ${k('Increased Attack Speed')}와 무기의 속도가 빠르게 합니다.`,
      },
      {
        en: `Gear’s +skills raise the paw’s damage, not its speed.`,
        ko: `아이템의 +기술은 앞발의 피해를 올리지만, 속도는 올리지 않습니다.`,
      },
    ],
    fury: [
      {
        en: `On a unique or an act boss, every blow goes into him. Otherwise the blows go round the monsters in reach, the toughest first.`,
        ko: `고유 괴물이나 막 우두머리에게는 모든 공격이 그에게 들어갑니다. 그 밖에는 닿는 괴물들을 가장 강한 괴물부터 돌아가며 공격합니다.`,
      },
      {
        en: `A blow whose monster has died moves on to the next in reach; with none in reach, that blow is lost.`,
        ko: `대상이 죽은 공격은 닿는 다음 괴물로 넘어가며, 닿는 괴물이 없으면 그 공격은 허공을 가릅니다.`,
      },
      {
        en: `While you hold it your critical strike chance is <b>+${furyCrit}</b>, a maxed werewolf’s and Fury’s own, for all your hits that can critically strike.`,
        ko: `이 기술을 가진 동안 치명타 확률이 <b>+${furyCrit}</b> 오릅니다. 최대 레벨 늑대인간의 것과 ${k('Fury')} 자신의 것이며, 치명타를 낼 수 있는 내 모든 공격에 적용됩니다.`,
      },
      {
        en: `Unlike Diablo II, its blows deal <b>${pct(FURY_PACE - 1)}</b> more than Diablo II’s, against your other skills.`,
        ko: `디아블로 II와 달리 공격이 다른 기술에 견주어 디아블로 II보다 <b>${pct(FURY_PACE - 1)}</b> 더 많은 피해를 줍니다.`,
      },
    ],
    maul: [
      {
        // literal: src/game/classes/druid.ts:187 MAUL_TIME = 500 / D2_FPS (20 s)
        en: `Each blow adds a charge, whatever it strikes. The charges fall away <b>20</b> seconds after your last Maul blow.`,
        ko: `무엇을 치든 공격마다 충전이 하나 쌓입니다. 마지막 ${k('Maul')} 공격 뒤 <b>20</b>초가 지나면 충전이 사라집니다.`,
      },
      {
        en: `While you hold it your critical strike chance is <b>+${maulCrit}</b>, for all your hits that can critically strike.`,
        ko: `이 기술을 가진 동안 치명타 확률이 <b>+${maulCrit}</b> 오르며, 치명타를 낼 수 있는 내 모든 공격에 적용됩니다.`,
      },
    ],
    shockWave: [
      {
        en: `The stomp carries that swing’s Maul blow, charges and all, to every monster in its reach, stunning each. It carries no Rabies and no Hunger.`,
        ko: `발 구르기는 그 공격의 ${k('Maul')} 피해를 충전까지 그대로 닿는 모든 괴물에게 전하며, 각각 기절시킵니다. ${josa(k('Rabies'), WA)} ${josa(k('Hunger'), EUN)} 전하지 않습니다.`,
      },
      {
        en: `With no monster in its reach, the swing is a plain Maul blow.`,
        ko: `닿는 괴물이 없으면 그 공격은 평범한 ${k('Maul')} 공격입니다.`,
      },
      {
        en: `While you hold it your critical strike chance is Maul’s <b>+${maulCrit}</b>, for all your hits that can critically strike.`,
        ko: `이 기술을 가진 동안 치명타 확률이 ${k('Maul')}의 <b>+${maulCrit}</b>만큼 오르며, 치명타를 낼 수 있는 내 모든 공격에 적용됩니다.`,
      },
    ],
    moltenBoulder: [
      {
        en: `The boulder’s hit adds a physical part of <b>${pct(BOULDER_PHYSICAL)}</b> of its fire, as Diablo II’s, so ${physicalFire.en}. The fire it leaves and its burst add none.`,
        ko: `디아블로 II처럼 바위가 칠 때 화염 피해의 <b>${pct(BOULDER_PHYSICAL)}</b>만큼 물리 피해가 더해지므로, ${physicalFire.ko}. 남기는 불길과 마지막 폭발에는 더해지지 않습니다.`,
      },
      {
        en: `It aims at the toughest monster near you, and still casts when every monster near is immune to fire.`,
        ko: `가까이 있는 가장 강한 괴물을 겨냥하며, 가까운 괴물이 모두 화염 면역이어도 시전됩니다.`,
      },
      {
        en: `Its knockback moves champions and uniques less, and act bosses not at all.`,
        ko: `밀쳐내기는 정예 괴물과 고유 괴물을 덜 밀어내며, 막 우두머리는 전혀 밀어내지 못합니다.`,
      },
    ],
    volcano: [
      {
        en: `Each rock adds a physical part of <b>${pct(VOLCANO_PHYSICAL)}</b> of its fire, as Diablo II’s, so ${physicalFire.en}.`,
        ko: `디아블로 II처럼 바위마다 화염 피해의 <b>${pct(VOLCANO_PHYSICAL)}</b>만큼 물리 피해가 더해지므로, ${physicalFire.ko}.`,
      },
      {
        // literal: src/game/classes/druid.ts:261 MAX_VOLCANOES = 2
        en: `At most <b>2</b> volcanoes stand at once. Its core also burns the monsters standing on it.`,
        ko: `화산은 한 번에 최대 <b>2</b>개입니다. 화산의 중심은 그 위에 선 괴물도 태웁니다.`,
      },
    ],
    armageddon: [
      {
        en: `Each rock adds a physical part of <b>${pct(ARMAGEDDON_PHYSICAL)}</b> of its fire, as Diablo II’s, so ${physicalFire.en}.`,
        ko: `디아블로 II처럼 바위마다 화염 피해의 <b>${pct(ARMAGEDDON_PHYSICAL)}</b>만큼 물리 피해가 더해지므로, ${physicalFire.ko}.`,
      },
      {
        // literal: src/game/classes/druid.ts:2336 toughShare 0.34
        en: `About a third of its rocks fall on the toughest monster near you, the rest on monsters at random.`,
        ko: `바위의 약 3분의 1은 가까이 있는 가장 강한 괴물에게, 나머지는 아무 괴물에게나 떨어집니다.`,
      },
      recast,
    ],
    tornado: [
      {
        en: `Each tornado wanders through the monsters toward the toughest near it, striking and stunning each it passes.`,
        ko: `회오리바람은 가까이 있는 가장 강한 괴물 쪽으로 괴물들 사이를 떠돌며, 지나가는 괴물을 모두 공격하고 기절시킵니다.`,
      },
      physicalSpell,
    ],
    hurricane: [
      {
        en: `The storm moves with you and strikes every monster in it each time.`,
        ko: `폭풍은 나와 함께 움직이며, 매번 그 안의 모든 괴물을 공격합니다.`,
      },
      {
        en: `Eye Wall’s draw reaches farther with gear’s +skills too, and never moves an act boss.`,
        ko: `${k('Eye Wall')}의 끌어당김은 장비의 +기술로도 더 멀리 닿으며, 막 우두머리는 끌어당기지 않습니다.`,
      },
      recast,
    ],
    summonSpiritWolf: [
      {
        en: `Each bite sweeps <b>${cleave}</b> of it through the monsters on that side of the wolf, as your werewolf’s claws do. Diablo II’s wolves bite one monster.`,
        ko: `물 때마다 늑대인간의 할퀴기처럼 늑대와 같은 쪽에 있는 괴물에게 그 피해의 <b>${cleave}</b>를 줍니다. 디아블로 II의 늑대는 괴물 하나만 뭅니다.`,
      },
      {
        en: `The ravens it keeps are a maxed Raven’s, and gear’s +to Raven raises their pecks and life as Raven’s levels would.`,
        ko: `함께 남는 큰까마귀는 최대 레벨 ${k('Raven')}의 것이며, 아이템의 +${josa(k('Raven'), I)} ${k('Raven')}의 레벨처럼 쪼기와 생명력을 올립니다.`,
      },
      {
        en: `With Summon Dire Wolf held too, its wolves take the Dire Wolf’s life bonus; with Summon Grizzly, the Grizzly’s damage bonus and the Dire Wolf’s life bonus.`,
        ko: `${josa(k('Summon Dire Wolf'), I)} 함께 있으면 이 늑대들도 광포한 늑대의 생명력 보너스를 받고, ${josa(k('Summon Grizzly'), I)} 함께 있으면 회색곰의 피해 보너스와 광포한 늑대의 생명력 보너스를 받습니다.`,
      },
    ],
    summonFenris: [
      {
        en: `Its life bonus is Diablo II’s, for the dire wolves, the spirit wolves and the grizzly alike.`,
        ko: `생명력 보너스는 디아블로 II의 것이며, 광포한 늑대, 영혼 늑대, 회색곰 모두에게 적용됩니다.`,
      },
      {
        en: `Each bite sweeps <b>${cleave}</b> of it through the monsters on that side of the wolf.`,
        ko: `물 때마다 늑대와 같은 쪽에 있는 괴물에게 그 피해의 <b>${cleave}</b>를 줍니다.`,
      },
    ],
    summonGrizzly: [
      {
        en: `Its swipe splashes <b>${cleave}</b> of it on the monsters around its target, as your werebear’s paw does. Diablo II’s strikes one monster.`,
        ko: `할퀴기는 곰인간의 앞발처럼 대상 주위 괴물에게 그 피해의 <b>${cleave}</b>를 줍니다. 디아블로 II의 회색곰은 괴물 하나만 칩니다.`,
      },
      {
        en: `Its damage bonus for the pack adds to Heart of Wolverine’s; the two don’t multiply.`,
        ko: `무리에 주는 피해 보너스는 ${k('Heart of Wolverine')}의 보너스와 더해지며, 곱해지지 않습니다.`,
      },
    ],
    cycleOfLife: [
      {
        en: `It creeps to the fresh corpses near you and eats one at a time. An eaten corpse is gone: no other skill and no Fallen Shaman can use it.`,
        ko: `가까이 있는 새 시체로 기어가 하나씩 먹습니다. 먹힌 시체는 사라져서, 다른 기술도 몰락자 영매도 쓸 수 없습니다.`,
      },
      {
        en: `Nothing attacks the vine, and it stays for the run.`,
        ko: `덩굴은 공격받지 않으며, 판이 끝날 때까지 남습니다.`,
      },
      {
        en: `Spirit Keeper raises each meal’s healing. Gear’s +skills raise both the healing and its creepers’ poison.`,
        ko: `${josa(k('Spirit Keeper'), I)} 시체마다의 회복량을 늘립니다. 아이템의 +기술은 회복량과 덩굴의 독을 모두 강화합니다.`,
      },
    ],
    vines: [
      {
        en: `It eats corpses beside the Carrion Vine; the two never go for the same one.`,
        ko: `${josa(k('Carrion Vine'), WA)} 함께 시체를 먹으며, 둘이 같은 시체로 가지 않습니다.`,
      },
      {
        en: `Unlike Diablo II’s, which gives mana, its meals speed your recharges, your wereform swings too. Spirit Keeper raises each meal’s share, and so the most it gives.`,
        ko: `마나를 주는 디아블로 II와 달리, 먹은 시체가 재사용 대기 시간을 빠르게 하며 변신 형태의 공격도 빨라집니다. ${josa(k('Spirit Keeper'), I)} 시체마다의 몫을 늘리므로 최대치도 늘어납니다.`,
      },
      {
        en: `Gear’s +skills raise both how much its meals speed you and its creepers’ poison.`,
        ko: `아이템의 +기술은 시체가 빠르게 하는 정도와 덩굴의 독을 모두 강화합니다.`,
      },
    ],
    heartOfWolverine: [
      {
        en: `Its damage is Enhanced Damage: it adds into your wereform blows’ bonus beside Strength and items’ +% Damage, and into your beasts’. Your spells take none.`,
        ko: `이 피해 보너스는 피해 증가입니다. 변신 형태 공격에서는 힘, 아이템의 +% 피해와 함께 더해지고, 짐승의 공격에도 더해집니다. 주문에는 적용되지 않습니다.`,
      },
      {
        en: `Its Attack Rating counts as critical strike chance only while you hold a Werewolf or Werebear skill, and then for all your hits that can critically strike, Twister’s and Tornado’s too.`,
        ko: `공격 등급은 늑대인간이나 곰인간 기술을 가진 동안에만 치명타 확률로 적용되며, 그때는 치명타를 낼 수 있는 내 모든 공격에 적용되고 ${josa(k('Twister'), WA)} ${k('Tornado')}도 마찬가지입니다.`,
      },
      {
        en: `Each level gear’s +skills add makes its damage and Attack Rating bonuses <b>${plus}</b> of their own bigger.`,
        ko: `아이템의 +기술 레벨마다 피해와 공격 등급 보너스가 원래 값의 <b>${plus}</b>만큼 커집니다.`,
      },
      {
        en: `Raised by your gear, for any class, its damage also raises every summon’s physical blows, as Diablo II’s Wolverine Aura lifts every ally: the Valkyrie’s, a shadow’s, the Necromancer’s summons’.`,
        ko: `장비가 부른 것은 어느 직업이든, 디아블로 II의 울버린 오라가 모든 아군을 강화하듯 그 피해 보너스가 모든 소환수의 물리 공격도 올립니다. 발키리, 그림자, 강령술사의 소환수 모두입니다.`,
      },
    ],
    spiritOfBarbs: [
      {
        // literal: src/game/classes/druid.ts:1600 three monsters in reach
        en: `Each hit you take sends its share back as physical damage on up to <b>3</b> monsters in reach of you, whoever struck: an arrow’s comes back on the monsters beside you, not the archer. With none beside you, nothing comes back.`,
        ko: `내가 맞을 때마다 그 몫이 내 주변에 닿는 괴물 최대 <b>3</b>마리에게 물리 피해로 돌아갑니다. 누가 쳤는지는 상관없어서, 화살의 피해는 궁수가 아니라 내 옆의 괴물에게 돌아갑니다. 옆에 괴물이 없으면 아무것도 돌아가지 않습니다.`,
      },
      {
        en: `A blow your shield blocks sends its share back too.`,
        ko: `방패로 막은 공격도 그 몫을 돌려보냅니다.`,
      },
      {
        en: `Spirit of Barbs from an item’s charges, such as Wisp Projector’s, works as in Diablo II: only a melee blow sends its share back, onto the monster that struck, <b>50%</b> and <b>10%</b> more a charge level (<b>110%</b> at level 7). Gear’s +skills don’t raise it.`,
        ko: `아이템 충전으로 부르는 ${k('Spirit of Barbs')}(${k('Wisp Projector')} 등)는 디아블로 II처럼 작동합니다. 근접 공격만 그 몫을 친 괴물에게 돌려보내며, <b>50%</b>에 충전 레벨마다 <b>10%</b>씩 더해집니다(레벨 7에서 <b>110%</b>). 아이템의 +기술은 이를 올리지 않습니다.`,
      },
      {
        en: `As in Diablo II, Spirit of Barbs, your own or an item’s, reaches your summons too: a monster that strikes one in melee takes its share back, the stronger of the two.`,
        ko: `디아블로 II처럼 직접 배운 ${k('Spirit of Barbs')}나 아이템의 것은 소환수에게도 닿습니다. 소환수를 근접 공격한 괴물은 그 몫을 돌려받으며, 둘 중 더 강한 쪽이 적용됩니다.`,
      },
      {
        en: `Each level gear’s +skills add makes your own Spirit of Barbs’ thorns and Heart of Wolverine’s damage and Attack Rating bonuses <b>${plus}</b> of their own bigger.`,
        ko: `아이템의 +기술 레벨마다 직접 배운 ${k('Spirit of Barbs')}의 가시 피해와 ${k('Heart of Wolverine')}의 피해와 공격 등급 보너스가 원래 값의 <b>${plus}</b>만큼 커집니다.`,
      },
    ],
    shapeShifting: [
      {
        en: `Its life counts only while you hold a Werewolf or Werebear skill, and once when you hold both.`,
        ko: `생명력은 늑대인간이나 곰인간 기술을 가지고 있을 때만 적용되며, 둘 다 있어도 한 번만 적용됩니다.`,
      },
      {
        en: `Unlike Diablo II, it doesn’t lengthen the forms: they never run out.`,
        ko: `디아블로 II와 달리 변신 시간을 늘리지 않습니다. 변신은 끝나지 않습니다.`,
      },
    ],
    feralRage: [
      {
        en: `Its +physical damage raises your wereform blows, your beasts’ blows, Twister and Tornado. It doesn’t raise the physical part of your fire spells, nor Spirit of Barbs’ thorns.`,
        ko: `물리 피해 증가는 변신 형태 공격, 짐승의 공격, ${k('Twister')}, ${josa(k('Tornado'), EUL)} 강화합니다. 화염 주문의 물리 피해 부분과 ${k('Spirit of Barbs')}의 가시 피해는 강화하지 않습니다.`,
      },
      {
        en: `Its run speed counts only while you hold a Werewolf skill.`,
        ko: `달리기 속도는 늑대인간 기술이 있을 때만 적용됩니다.`,
      },
      {
        en: `Unlike Diablo II’s, it steals no life: Hunger does.`,
        ko: `디아블로 II와 달리 생명력을 훔치지 않습니다. 그것은 ${k('Hunger')}의 몫입니다.`,
      },
      {
        en: `From an item while you haven’t learned it (Wolfhowl’s, Cerebus’ Bite’s), it works as Diablo II’s, only as a werewolf: its +physical damage too counts only while you hold a Werewolf skill.`,
        ko: `배우지 않은 채 아이템(${k('Wolfhowl')}, ${k("Cerebus' Bite")})에서 얻으면 디아블로 II처럼 늑대인간일 때만 작동합니다. 물리 피해 증가도 늑대인간 기술이 있을 때만 적용됩니다.`,
      },
    ],
    rabies: [
      {
        en: `Every wereform blow poisons, the sweeps and splashes too. Energy raises the poison.`,
        ko: `휩쓸기와 튀는 피해를 포함한 모든 변신 형태 공격이 중독시킵니다. 에너지가 독을 강화합니다.`,
      },
      {
        en: `While a bitten monster carries it, every <b>${num(RABIES_HOP_EVERY)}</b> seconds it throws the poison a short way in a random direction: the first monster in its path catches it for the time left, and spreads it in turn.`,
        ko: `물린 괴물은 독이 남아 있는 동안 <b>${num(RABIES_HOP_EVERY)}</b>초마다 무작위 방향으로 독을 짧게 던집니다. 그 길에 처음 닿은 괴물이 남은 시간만큼 독에 걸리며, 그 괴물도 다시 퍼뜨립니다.`,
      },
      {
        en: `A monster carries one poison at a time: a stronger one replaces Rabies, a weaker one only makes it last longer.`,
        ko: `괴물은 한 번에 독을 하나만 지닙니다. 더 강한 독은 ${josa(k('Rabies'), EUL)} 대신하고, 더 약한 독은 지속 시간만 늘립니다.`,
      },
    ],
    hunger: [
      {
        en: `It steals life as items’ Life Stolen does: from the physical damage the blow deals, never past the monster’s life, less from monsters Diablo II drains less, and less on Nightmare and Hell.`,
        ko: `아이템의 생명력 훔치기처럼 작동합니다. 공격이 준 물리 피해에서 훔치며, 괴물의 남은 생명력을 넘지 않고, 디아블로 II에서 덜 흡수되는 괴물에게서는 덜, 악몽과 지옥에서도 덜 훔칩니다.`,
      },
      {
        en: `Only wereform blows heal you: not your spells, nor your beasts.`,
        ko: `변신 형태 공격만 회복시키며, 주문과 짐승은 회복시키지 않습니다.`,
      },
    ],
    fireClaws: [
      {
        en: `Its +fire damage raises your fire spells too.`,
        ko: `화염 피해 증가는 화염 주문에도 적용됩니다.`,
      },
      {
        en: `As in Diablo II, each claw and paw blow takes its own fire, as gear’s added fire is: <b>254</b> at its fifth level. Each of Diablo II’s points you hold in Firestorm, Molten Boulder, Volcano and Fissure adds <b>11%</b> to it: ${d2Points.en}. It is resisted as fire, and a critical strike never doubles it.`,
        ko: `디아블로 II처럼 할퀴기와 앞발 공격마다 아이템의 추가 화염 피해처럼 자체 화염 피해를 더합니다. 5레벨에서 <b>254</b>입니다. ${k('Firestorm')}, ${k('Molten Boulder')}, ${k('Volcano')}, ${k('Fissure')}에 가진 디아블로 II 포인트마다 <b>11%</b> 늘어납니다. ${d2Points.ko}. 화염 저항으로 줄어들며, 치명타로 두 배가 되지 않습니다.`,
      },
      {
        en: `Unlike Diablo II’s, it is a passive, and its +fire damage is this game’s.`,
        ko: `디아블로 II와 달리 지속 효과이며, 화염 피해 증가는 이 게임만의 효과입니다.`,
      },
      {
        en: `Gear’s +Fire Skills raise it, beside +skills.`,
        ko: `+기술과 함께 아이템의 +화염 기술도 이 지속 효과를 올립니다.`,
      },
    ],
    cycloneArmor: [
      {
        en: `As in Diablo II, it absorbs fire, cold and lightning damage up to its amount, <b>+${Math.round(CYCLONE_WIND * 100)}%</b> for each of Diablo II’s points you hold in Twister, Tornado and Hurricane: ${d2Points.en}. Gear’s +skills don’t count for these points. Here it takes <b>${pct(CYCLONE_SHARE)}</b> of each such hit until it is used up, and grows back whole in <b>${CYCLONE_REGROW}</b> seconds.`,
        ko: `디아블로 II처럼 화염, 냉기, 번개 피해를 수치만큼 흡수하며, ${k('Twister')}, ${k('Tornado')}, ${k('Hurricane')}에 가진 디아블로 II 포인트마다 <b>+${Math.round(CYCLONE_WIND * 100)}%</b> 늘어납니다. ${d2Points.ko}. 아이템의 +기술은 이 포인트에 들어가지 않습니다. 이 게임에서는 다 닳을 때까지 그런 공격마다 <b>${pct(CYCLONE_SHARE)}</b>를 받고, <b>${CYCLONE_REGROW}</b>초 만에 다시 가득 찹니다.`,
      },
      {
        en: `Its +cold damage counts for all your cold damage, beside its synergies on Arctic Blast and Tornado.`,
        ko: `냉기 피해 증가는 모든 냉기 피해에 적용되며, ${josa(k('Arctic Blast'), WA)} ${k('Tornado')}에 대한 시너지와는 따로입니다.`,
      },
      {
        en: `An item that casts Cyclone Armor (Infinity’s charges, Rain’s) gives Diablo II’s absorb at the item’s level for <b>${ARMOR_HOLD}</b> seconds, with no +cold damage and none of your winds’ points. Your own counts while it absorbs more.`,
        ko: `${josa(k('Cyclone Armor'), EUL)} 시전하는 아이템(${k('Infinity')}의 충전, ${k('Rain')})은 아이템 레벨의 디아블로 II 흡수량을 <b>${ARMOR_HOLD}</b>초 동안 주며, 냉기 피해 증가도 바람 기술 포인트의 보너스도 없습니다. 내 것이 더 많이 흡수하면 내 것이 적용됩니다.`,
      },
    ],
    ravenlore: [
      pelt,
      {
        en: `It raises a creeper’s life, not its poison.`,
        ko: `덩굴의 생명력은 올리지만, 독은 올리지 않습니다.`,
      },
    ],
    spiritKeeper: [
      pelt,
      {
        en: `It raises the Oak Sage’s life, Heart of Wolverine’s damage and Attack Rating, Spirit of Barbs’ thorns, the vines’ healing and recharge, and every creeper’s poison.`,
        ko: `${k('Oak Sage')}의 생명력, ${k('Heart of Wolverine')}의 피해와 공격 등급, ${k('Spirit of Barbs')}의 가시 피해, 덩굴의 회복과 재사용 대기 시간 단축, 모든 덩굴의 독을 강화합니다.`,
      },
    ],
  };
}

export const notes: ClassNotes = {
  covers: [
    'src/game/classes/druid.ts',
    'src/game/classes/kit.ts',
    'src/game/classes/reqLevels.ts',
    'src/game/skills.ts',
    'src/game/upgrades.ts',
    'src/game/minions.ts',
    'src/game/combat.ts',
    'src/game/afflictions.ts',
    'src/game/strikes.ts',
    'src/game/life.ts',
    'src/game/terror.ts',
    'src/game/items.ts',
    'src/game/enemies.ts',
    'src/game/effects.ts',
    'src/game/fcr.ts',
    'src/game/gearHooks.ts',
    'src/game/skillModTable.ts',
  ],
  checked: '4c87bb0ad',
  overview: (_d: WikiData) => druidOverview(),
  notes: (_d: WikiData) => druidNotes(),
};
