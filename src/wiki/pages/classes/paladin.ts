// The Paladin's written notes (HOR-3884): his class page's overview, and "In this game" on each of his skills' and
// auras' pages, for what their generated lines can't say: how each scales, what it does differently from Diablo II
// and its exceptions. Every number is the game's own, imported or worked out by its functions.
import { TURNED_CEILING_TIER } from '../../../game/summonBodies.ts';
import { AURA_PULSE, blessedAim, cleansingKeeps, concentrationMore, convictionResist, D2_SANCTUARY_EVERY, defianceDefense, gearFist, HAMMER_BANE, holySynergy } from '../../../game/classes/paladin.ts';
import { FIRST_CARD_EXCEPTIONS, REQ_LEVELS } from '../../../game/classes/reqLevels.ts';
import { FCR_RATE_CEILING } from '../../../game/fcr.ts';
import type { Player } from '../../../game/types.ts';
import { both, type WikiData } from '../../data.ts';
import type { Line } from '../../text.ts';
import type { ClassNotes, Section } from '../types.ts';

const ko = (en: string) => both(en).ko ?? en;
const L = (en: string, ko: string): Line => ({ en, ko });
/** `word` with its Korean particle, by whether its last syllable ends in a consonant: ["은", "는"], ["과", "와"]... */
const josa = (word: string, [after, bare]: [string, string]) => {
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? after : bare);
};
const EUN: [string, string] = ['은', '는'];
const WA: [string, string] = ['과', '와'];
const EUL: [string, string] = ['을', '를'];
const I_: [string, string] = ['이', '가'];
const IMYEO: [string, string] = ['이며', '며'];
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** Names in both languages, as the game shows them: "Prayer or Resist Fire", "기도 또는 화염 저항". */
const names = (list: string[], or = false): Line => ({
  en: list.length > 1 ? `${list.slice(0, -1).join(', ')} ${or ? 'or' : 'and'} ${list.at(-1)}` : (list[0] ?? ''),
  ko: list.map(ko).join(or ? ' 또는 ' : ', '),
});

// literal: src/game/classes/paladin.ts SHIELD_SMITE: Smite bashes 1.3 times as hard under Holy Shield.
const SHIELD_SMITE = 1.3;
// literal: src/game/classes/paladin.ts CONVERT_REST: a monster that turned back can't be turned for 5 s.
const CONVERT_REST = 5;
// literal: src/game/classes/paladin.ts CLEANSE_EVERY: an item's Cleansing cuts what's left every 2 s, D2's aura period.
const CLEANSE_EVERY = 2;

/**
 * What one level of a resist aura (or Salvation) learned adds to a holy aura's damage (holySynergy): a hero with no
 * +skills, so the level is all hard points.
 */
const HERO = { allSkills: 0, treeSkills: [0, 0, 0], skillLevels: {} } as unknown as Player;
const holyPer = (id: 'holyFire' | 'holyFreeze' | 'holyShock', from: 'resistFire' | 'resistCold' | 'resistLightning' | 'salvation') => holySynergy(HERO, id, { [from]: 1 }) - 1;

/** A holy aura's notes: its pulse, what it adds to his blows, its synergies and its element's +skills. */
function holyAura(id: 'holyFire' | 'holyFreeze' | 'holyShock', resist: 'resistFire' | 'resistCold' | 'resistLightning', element: Line): Line[] {
  const per = pct(holyPer(id, resist));
  const salvation = pct(holyPer(id, 'salvation'));
  const r = ko(id === 'holyFire' ? 'Resist Fire' : id === 'holyFreeze' ? 'Resist Cold' : 'Resist Lightning');
  const enResist = id === 'holyFire' ? 'Resist Fire' : id === 'holyFreeze' ? 'Resist Cold' : 'Resist Lightning';
  return [
    L(
      `What it adds to your attacks joins your weapon’s damage, as an item’s added ${element.en} does: it raises every weapon skill, and that share of each weapon blow is dealt as ${element.en}.`,
      `공격에 더하는 피해는 아이템의 추가 ${element.ko} 피해처럼 무기의 피해에 합쳐집니다. 모든 무기 기술의 피해가 오르며, 무기 공격마다 그만큼은 ${element.ko} 피해로 들어갑니다.`,
    ),
    L(
      `Each level of ${enResist} you learned raises its damage <b>+${per}</b>, and each of Salvation <b>+${salvation}</b>: its pulse and what it adds to your attacks alike. Items’ +skills on them don’t count.`,
      `배운 ${r} 레벨마다 피해가 <b>+${per}</b>, ${ko('Salvation')} 레벨마다 <b>+${salvation}</b> 오르며, 주기적인 피해와 공격에 더하는 피해 모두에 적용됩니다. 아이템의 +기술은 계산되지 않습니다.`,
    ),
    L(
      `Its pulse is Diablo II’s, every <b>${AURA_PULSE}</b> seconds for its ${element.en} damage at its level: items’ +% to ${element.en === 'fire' ? 'Fire' : element.en === 'cold' ? 'Cold' : 'Lightning'} Skill Damage raise it, and Energy and items’ +% Damage don’t, as in Diablo II. It never critically strikes.`,
      `주기적인 피해는 디아블로 II와 같이 <b>${AURA_PULSE}</b>초마다 그 레벨의 ${element.ko} 피해를 줍니다. 아이템의 ${element.ko} 기술 피해 +%가 올려 주며, 디아블로 II처럼 에너지와 아이템의 +% 피해는 올려 주지 않습니다. 치명타는 내지 않습니다.`,
    ),
  ];
}

export const notes: ClassNotes = {
  covers: [
    'src/game/classes/paladin.ts',
    'src/game/classes/kit.ts',
    'src/game/classes/reqLevels.ts',
    'src/game/classes/upkeep.ts',
    'src/game/combat.ts',
    'src/game/effects.ts',
    'src/game/enemies.ts',
    'src/game/fcr.ts',
    'src/game/items.ts',
    'src/game/mercs/desert.ts',
    'src/game/minions.ts',
    'src/game/overdrive.ts',
    'src/game/skills.ts',
    'src/game/stage.ts',
    'src/game/terror.ts',
    'src/game/upgrades.ts',
  ],
  checked: '4c87bb0ad',

  overview(d: WikiData): Section[] {
    const c = d.classes.find((x) => x.id === 'paladin')!;
    const tree = (i: number): Line => ({ en: c.trees[i].en, ko: c.trees[i].ko ?? c.trees[i].en });
    const [combat, offensive, defensive] = [tree(0), tree(1), tree(2)];
    const first = FIRST_CARD_EXCEPTIONS.paladin!;
    const firstName = c.skills.find((s) => s.id === first)!.name.en;
    const tierOne = names(
      c.skills.filter((s) => s.tree === 1 && !s.evolved && s.reqD2 === 1).map((s) => s.name.en),
      true,
    );
    const auraCards = (t: number) =>
      names(
        c.passives.filter((p) => p.tree === t && p.req === 1).map((p) => p.name.en),
        true,
      );
    return [
      {
        id: 'how-you-play',
        title: L('How you play', '플레이 방식'),
        rules: [
          L(
            `Every skill casts itself on its own recharge. Your ${combat.en} hold every skill you cast: Blessed Hammer, Holy Bolt, Holy Shield, Conversion and your melee blows.`,
            `모든 기술은 각자의 재사용 대기 시간에 맞춰 저절로 시전됩니다. 당신이 시전하는 기술은 모두 ${combat.ko}에 있습니다. ${ko('Blessed Hammer')}, ${ko('Holy Bolt')}, ${ko('Holy Shield')}, ${ko('Conversion')}, 그리고 근접 공격입니다.`,
          ),
          L(
            `Smite, Sacrifice and Zeal wait for a monster within your reach, then strike the toughest one there: an act boss first, then a unique, then a champion.`,
            `${ko('Smite')}, ${ko('Sacrifice')}, ${josa(ko('Zeal'), EUN)} 범위 안에 괴물이 들어올 때까지 기다렸다가, 그중 가장 강한 괴물을 칩니다. 막 우두머리가 먼저, 그다음 고유 괴물, 그다음 정예 괴물입니다.`,
          ),
          L(
            `Vengeance and Rusthandle strike an act boss or a unique in reach first, else the monster with the most others around it, where their bursts reach the most.`,
            `${josa(ko('Vengeance'), WA)} ${josa(ko('Rusthandle'), EUN)} 범위 안의 막 우두머리나 고유 괴물을 먼저 치고, 없으면 주위에 다른 괴물이 가장 많은 괴물을 쳐서 폭발이 가장 많이 닿게 합니다.`,
          ),
          L(
            `Your weapon blows can critically strike, but not the fire, cold and lightning they add. As in Diablo II, Smite, Sacrifice and Vengeance never do, nor Alma Negra, Bloodrise and Rusthandle. Your hammers, bolts, auras and Holy Shield’s smite never do.`,
            `무기 공격은 치명타를 낼 수 있지만, 공격에 더해지는 화염, 냉기, 번개 피해는 아닙니다. 디아블로 II처럼 ${ko('Smite')}, ${ko('Sacrifice')}, ${josa(ko('Vengeance'), WA)} ${ko('Alma Negra')}, ${ko('Bloodrise')}, ${josa(ko('Rusthandle'), EUN)} 치명타를 내지 않습니다. 망치, 빛줄기, 오라, ${ko('Holy Shield')}의 반격도 치명타를 내지 않습니다.`,
          ),
          L(
            `A critical strike doubles a blow’s physical damage alone: the fire, cold and lightning your items and holy auras add to it stay as they are.`,
            `치명타는 공격의 물리 피해만 2배로 합니다. 아이템과 신성 오라가 더하는 화염, 냉기, 번개 피해는 그대로입니다.`,
          ),
          L(
            `Your melee skills strike with your weapon’s damage, as in Diablo II, and swing at your weapon’s speed: Increased Attack Speed quickens them, items’ Faster Cast Rate doesn’t (see <a href="@wiki/damage/#your-damage">Damage</a>). Smite and Alma Negra keep their own bash.`,
            `근접 기술은 디아블로 II처럼 무기의 피해로 치고, 무기의 속도로 휘두릅니다. 공격 속도가 빠르게 하며, 아이템의 시전 속도는 그렇지 않습니다(<a href="@wiki/damage/#your-damage">피해</a> 참고). ${josa(ko('Smite'), WA)} ${josa(ko('Alma Negra'), EUN)} 자체 가격을 그대로 씁니다.`,
          ),
          L(
            `Items’ +skills raise a skill’s damage only: its hammers, bolts and blows, its reach and its recharge stay its card level’s (see <a href="@wiki/damage/#your-damage">Damage</a>). Conversion deals no damage of its own, so it is cast at its raised level.`,
            `아이템의 +기술은 기술의 피해만 올립니다. 망치, 빛줄기, 공격의 수, 범위, 재사용 대기 시간은 카드 레벨 그대로입니다(<a href="@wiki/damage/#your-damage">피해</a> 참고). ${josa(ko('Conversion'), EUN)} 자체 피해가 없어 올라간 레벨로 시전됩니다.`,
          ),
          L(
            `You raise no summons. The monsters <a href="@wiki/skills/paladin/conversion/">Conversion</a> turns fight for you for a while, then turn on you again.`,
            `당신은 소환수를 부르지 않습니다. <a href="@wiki/skills/paladin/conversion/">${ko('Conversion')}</a>으로 돌아선 괴물이 잠시 당신을 위해 싸운 뒤 다시 당신에게 덤빕니다.`,
          ),
        ],
      },
      {
        id: 'auras',
        title: L('Auras', '오라'),
        rules: [
          L(
            `Your ${offensive.en} and ${defensive.en} are auras, drafted as passives. Unlike Diablo II, where you run one at a time, every aura you draft works at once, from the moment you draft it.`,
            `${josa(offensive.ko, WA)} ${josa(defensive.ko, EUN)} 지속 효과로 고르는 오라입니다. 한 번에 하나만 켜는 디아블로 II와 달리, 고른 오라는 고른 순간부터 모두 동시에 작동합니다.`,
          ),
          L(
            `An aura’s level is what you learned plus your items’ +skills: to all skills, to Paladin skills, to its tree and to the aura itself, past level 5 too. Holy Fire, Holy Freeze and Holy Shock also take +Fire, +Cold and +Lightning Skills.`,
            `오라의 레벨은 배운 레벨에 아이템의 +기술(모든 기술, 성기사 기술, 그 트리, 그 오라)을 더한 것이며, 5레벨을 넘을 수도 있습니다. ${ko('Holy Fire')}, ${ko('Holy Freeze')}, ${josa(ko('Holy Shock'), EUN)} 각각 +화염, +냉기, +번개 기술도 받습니다.`,
          ),
          L(
            `Holy Fire, Holy Freeze and Holy Shock strike every monster in their reach every <b>${AURA_PULSE}</b> seconds (a mercenary’s once a second), and Sanctuary the undead twice a second (an item’s every <b>${D2_SANCTUARY_EVERY}</b> seconds). Their reach and Conviction’s are Diablo II’s. A monster in two auras of the same kind takes the stronger one alone.`,
            `${ko('Holy Fire')}, ${ko('Holy Freeze')}, ${josa(ko('Holy Shock'), EUN)} <b>${AURA_PULSE}</b>초마다(용병의 것은 매초) 범위 안의 모든 괴물을 치고, ${josa(ko('Sanctuary'), EUN)} 언데드를 초당 두 번 칩니다(아이템의 것은 <b>${D2_SANCTUARY_EVERY}</b>초마다). 이 세 오라와 ${ko('Conviction')}의 범위는 디아블로 II와 같습니다. 같은 오라 두 개 안에 있는 괴물은 더 강한 쪽만 받습니다.`,
          ),
          L(
            `The strongest aura is drawn under you, the next faintly beneath it. Sanctuary is always drawn first.`,
            `가장 강한 오라가 발밑에 그려지고, 그다음 오라가 그 아래에 흐리게 그려집니다. ${josa(ko('Sanctuary'), EUN)} 언제나 먼저 그려집니다.`,
          ),
          L(
            `Auras from items and from a Desert Mercenary work the same way, on any class. An item’s aura that strikes reaches as far as Diablo II’s does at the item’s own level. An aura never stacks with itself: of yours, your items’ and your mercenary’s, the highest level counts.`,
            `아이템과 ${ko('Desert Mercenary')}의 오라도 어느 직업에서나 같은 방식으로 작동합니다. 아이템의 공격하는 오라는 디아블로 II에서 그 아이템의 레벨로 닿는 만큼 닿습니다. 같은 오라는 겹치지 않습니다. 내 것, 아이템의 것, 용병의 것 중 가장 높은 레벨만 적용됩니다.`,
          ),
          L(
            `Your mercenary’s aura works round him: one that strikes hits the monsters near him, and one that helps you reaches you only while you stand within its range, which grows with its level. An aura from an item or a mercenary raises no Maximum Resist, nor takes away what your own levels give, and your mercenary’s Redemption doesn’t heal you.`,
            `용병의 오라는 용병을 중심으로 작동합니다. 공격하는 오라는 용병 주위의 괴물을 치고, 당신을 돕는 오라는 그 범위 안에 서 있을 때만 적용되며, 범위는 오라 레벨에 따라 넓어집니다. 아이템이나 용병의 오라는 최대 저항을 올리지 않고 내 레벨이 주는 최대 저항을 없애지도 않으며, 용병의 ${josa(ko('Redemption'), EUN)} 당신을 치유하지 않습니다.`,
          ),
          L(
            `As in Diablo II, Prayer, Defiance, Thorns and Fanaticism, yours, your items’ or your mercenary’s, also lift your summons within their reach: Prayer heals them, Defiance cuts the physical blows they take, Thorns strikes back at the monsters that hit them, and Fanaticism quickens their attacks.`,
            `디아블로 II처럼 ${ko('Prayer')}, ${ko('Defiance')}, ${ko('Thorns')}, ${josa(ko('Fanaticism'), EUN)} 내 것이든 아이템이나 용병의 것이든 범위 안의 소환수도 강화합니다. ${josa(ko('Prayer'), EUN)} 소환수를 회복시키고, ${josa(ko('Defiance'), EUN)} 소환수가 받는 물리 공격의 피해를 줄이며, ${josa(ko('Thorns'), EUN)} 소환수를 때린 괴물에게 피해를 되돌리고, ${josa(ko('Fanaticism'), EUN)} 공격을 빠르게 합니다.`,
          ),
          L(`Your skill modifiers change only your own auras, never your mercenary’s.`, `기술 변형은 내 오라에만 적용되며, 용병의 오라에는 적용되지 않습니다.`),
          L(
            `The share of each hit that the Absorb modifier of Resist Fire, Resist Cold, Resist Lightning or Salvation heals shows on the character screen’s Defense page, as Fire, Cold or Lightning Absorb from Auras.`,
            `${ko('Resist Fire')}, ${ko('Resist Cold')}, ${ko('Resist Lightning')}, ${ko('Salvation')}의 흡수 기술 변형이 회복시키는 공격의 몫은 캐릭터 화면의 방어 페이지에 ${ko('Fire Absorb from Auras')}, ${ko('Cold Absorb from Auras')}, ${ko('Lightning Absorb from Auras')}로 표시됩니다.`,
          ),
        ],
      },
      {
        id: 'exceptions',
        title: L('Exceptions', '예외'),
        rules: [
          L(
            `The run’s first card on a tree is a skill Diablo II opens at level 1, as Diablo II’s first skill point is. Your ${combat.en} are the exception: their card is ${firstName}, open from level 1 here, where Diablo II requires level ${REQ_LEVELS[first]} and the first point can go only in ${tierOne.en}.`,
            `한 판의 첫 카드는 트리마다 디아블로 II에서 1레벨에 열리는 기술이며, 디아블로 II의 첫 기술 포인트와 같습니다. 예외는 ${combat.ko}입니다. 그 카드는 ${josa(ko(firstName), IMYEO)} 여기서는 1레벨부터 열립니다. 디아블로 II에서는 ${REQ_LEVELS[first]}레벨이 필요하며, 첫 포인트는 ${tierOne.ko}에만 쓸 수 있습니다.`,
          ),
          L(
            `Your aura trees’ first cards are auras: ${auraCards(2).en} on the ${offensive.en}, ${auraCards(3).en} on the ${defensive.en}.`,
            `오라 트리의 첫 카드는 오라입니다. ${offensive.ko}에서는 ${auraCards(2).ko}, ${defensive.ko}에서는 ${auraCards(3).ko}입니다.`,
          ),
          L(
            `Unlike a Sorceress’s, a Necromancer’s, a Druid’s or an Assassin’s, your spells’ Faster Cast Rate, Fanaticism and Meditation stop at the cast rate cap: past it, more adds nothing. Your weapon attacks go on past it at half, up to <b>${FCR_RATE_CEILING / 100}</b> times, as every class’s do (see <a href="@wiki/stats/#skills-and-speed">Stats</a>).`,
            `${ko('Sorceress')}, ${ko('Necromancer')}, ${ko('Druid')}, ${ko('Assassin')}와 달리 당신의 주문에 대한 시전 속도, ${ko('Fanaticism')}, ${josa(ko('Meditation'), EUN)} 시전 속도 상한에서 멈춥니다. 상한을 넘으면 더 올려도 효과가 없습니다. 무기 공격은 모든 직업처럼 상한을 넘어 절반만 적용되며, 최대 <b>${FCR_RATE_CEILING / 100}</b>배까지입니다(<a href="@wiki/stats/#skills-and-speed">수치</a> 참고).`,
          ),
          L(
            `Conviction lowers an immune monster’s resistance by a fifth, as in Diablo II, which can break the immunity. Unlike Diablo II, so does your items’ -% to Enemy Resistance (see <a href="@wiki/damage/#resistances">Damage</a>).`,
            `${josa(ko('Conviction'), EUN)} 디아블로 II처럼 면역 괴물의 저항을 5분의 1만큼 낮추며, 이것으로 면역이 깨질 수 있습니다. 디아블로 II와 달리 아이템의 적 저항 감소도 그렇습니다(<a href="@wiki/damage/#resistances">피해</a> 참고).`,
          ),
        ],
      },
    ];
  },

  notes(d: WikiData): Record<string, Line[]> {
    const shieldTop = d.classes.find((x) => x.id === 'paladin')!.skills.find((s) => s.id === 'holyShield')!.maxLevel;
    const fire = L('fire', '화염');
    const cold = L('cold', '냉기');
    const lightning = L('lightning', '번개');
    // HOR-9203: Concentration multiplies his hammers and Fist of the Heavens, as the Sorceress's masteries her trees.
    const concentrationMultiplies = L(
      `Unlike in Diablo II, Concentration also multiplies it: <b>${concentrationMore(1)}%</b> more a level of it, <b>${concentrationMore(5)}%</b> at level 5, more with every level items’ +skills add.`,
      `디아블로 II와 달리 ${josa(ko('Concentration'), I_)} 이 기술을 곱해 올리기도 합니다. 레벨마다 <b>${concentrationMore(1)}%</b>, 5레벨에서 <b>${concentrationMore(5)}%</b> 더 강해지며, 아이템의 +기술이 올리는 레벨마다 더 커집니다.`,
    );
    return {
      blessedHammer: [
        L(`The hammers spiral round you and move with you as you walk.`, `망치는 당신을 중심으로 돌며 당신이 걸으면 함께 움직입니다.`),
        L(
          `Each hammer hits each monster it passes once. A unique or an act boss is struck again and again while a hammer winds through its body.`,
          `망치는 지나가는 괴물을 한 번씩 칩니다. 고유 괴물이나 막 우두머리는 망치가 몸을 지나는 동안 여러 번 맞습니다.`,
        ),
        L(
          `A hammer deals <b>+${pct(HAMMER_BANE)}</b> to the undead and <b>+${pct(HAMMER_BANE)}</b> to demons, as in Diablo II.`,
          `망치는 디아블로 II처럼 언데드에게 <b>+${pct(HAMMER_BANE)}</b>, 악마에게 <b>+${pct(HAMMER_BANE)}</b>의 피해를 더 줍니다.`,
        ),
        L(
          `Its damage is magic. Energy and items’ +% Damage raise it, and half of Concentration’s bonus multiplies it, as in Diablo II. Strength doesn’t.`,
          `피해는 마법 피해입니다. 에너지와 아이템의 +% 피해가 올려 주며, ${ko('Concentration')} 보너스의 절반이 디아블로 II처럼 곱해집니다. 힘은 올려 주지 않습니다.`,
        ),
        concentrationMultiplies,
      ],
      holyBolt: [
        L(
          `Each bolt goes at one of the nearest monsters. With fewer monsters than bolts, the spare bolts go at the same ones: a lone boss takes them all.`,
          `빛줄기는 각각 가장 가까운 괴물 중 하나에게 날아갑니다. 괴물이 빛줄기보다 적으면 남는 빛줄기도 같은 괴물에게 갑니다. 혼자 있는 우두머리는 전부 맞습니다.`,
        ),
        L(
          `Its damage is magic: Energy and items’ +% Damage raise it. Concentration doesn’t, as in Diablo II.`,
          `피해는 마법 피해입니다. 에너지와 아이템의 +% 피해가 올려 줍니다. ${josa(ko('Concentration'), EUN)} 디아블로 II처럼 올려 주지 않습니다.`,
        ),
        L(
          `Cast by an item’s chance to cast or charges (Principle’s, Boneslayer Blade’s), it is Diablo II’s: one bolt at an undead monster, which passes through the living and hurts the first undead it meets, never double. It casts only with an undead in reach.`,
          `아이템의 시전 확률이나 충전(${ko('Principle')}, ${ko('Boneslayer Blade')})이 시전하면 디아블로 II의 기술입니다. 언데드 괴물에게 빛줄기 하나를 쏘며, 빛줄기는 살아 있는 괴물을 지나쳐 처음 만나는 언데드만 해치고, 두 배 피해는 주지 않습니다. 범위 안에 언데드가 있을 때만 시전됩니다.`,
        ),
      ],
      zeal: [
        L(
          `Its blows go round the monsters in reach, the toughest first, each blow finding them again: a monster alone takes every blow, and one that falls is passed by.`,
          `공격은 범위 안의 괴물을 가장 강한 괴물부터 돌아가며 치고, 매번 다시 찾습니다. 혼자 있는 괴물은 모든 공격을 받고, 쓰러진 괴물은 건너뜁니다.`,
        ),
        L(
          `When the toughest is a unique or an act boss, every blow goes into it, and the pack round you is left to your hammers and auras.`,
          `가장 강한 괴물이 고유 괴물이나 막 우두머리면 모든 공격이 그에게 들어가고, 주위의 무리는 망치와 오라에 맡깁니다.`,
        ),
        // literal: src/game/classes/paladin.ts zealHits and zealDamage (D2's 2 + a point, at most 5; +6% a point past the 4th)
        L(
          `As in Diablo II, it swings <b>4</b> blows at level 1 and <b>5</b> from level 2. Each strikes with your weapon’s damage, as Diablo II’s Zeal does, <b>+6%</b> a point past the fourth.`,
          `디아블로 II처럼 1레벨에서 <b>4</b>번, 2레벨부터 <b>5</b>번 공격합니다. 공격마다 디아블로 II의 ${ko('Zeal')}처럼 무기의 피해로 치며, 네 번째 포인트부터 포인트마다 <b>+6%</b>입니다.`,
        ),
        L(`Its blows knock no monster back.`, `공격이 괴물을 밀쳐내지 않습니다.`),
        L(
          `Each blow is a weapon blow: it takes your weapon’s damage and the elements your items and holy auras add, and can critically strike, which doubles its physical damage alone. Increased Attack Speed and a faster weapon play the blows faster.`,
          `공격은 모두 무기 공격입니다. 무기의 피해와 아이템, 신성 오라가 더하는 원소 피해가 실리며 치명타를 낼 수 있고, 치명타는 물리 피해만 2배로 합니다. 공격 속도와 빠른 무기가 공격을 빠르게 합니다.`,
        ),
      ],
      charge: [
        L(
          `While you run, it charges only along your way, never back into the monsters behind you, and on through the pack to a boss ahead. It stops short of a chest or an item in your way.`,
          `달리는 중에는 가는 방향으로만 돌진하며, 뒤의 괴물에게 돌아가지 않고 무리를 뚫고 앞의 우두머리까지 갑니다. 길 위의 상자나 아이템 앞에서는 멈춥니다.`,
        ),
        L(
          `Standing, it charges at a boss in view first, else at the biggest pack in reach, then carries you back to where you stood, striking what’s in the way again.`,
          `서 있을 때는 보이는 우두머리에게 먼저, 없으면 범위 안의 가장 큰 무리에게 돌진한 뒤, 원래 자리로 돌아오며 길 위의 괴물을 다시 칩니다.`,
        ),
        // literal: src/game/classes/paladin.ts CHARGE_BLOW: the end blow is 1.5 times a hit on the way.
        L(
          `Each monster in the way is struck once and thrown aside. The blow at the end strikes the toughest in reach for <b>1.5</b> times as much. Steering off its way stops the charge where you are, and you swing.`,
          `길 위의 괴물은 한 번씩 맞고 옆으로 밀려납니다. 끝의 일격은 범위 안의 가장 강한 괴물에게 <b>1.5</b>배를 줍니다. 돌진 방향에서 벗어나게 조종하면 그 자리에서 멈추고 공격합니다.`,
        ),
        L(
          `Its blow strikes with your weapon’s damage, raised by Diablo II’s Charge bonus at its level, and can critically strike.`,
          `일격은 무기의 피해로 치며, 그 레벨의 디아블로 II ${ko('Charge')} 보너스가 더해지고, 치명타를 낼 수 있습니다.`,
        ),
        L(
          `Its reach is your run speed’s: Faster Run/Walk and Vigor carry it further.`,
          `돌진 거리는 달리기 속도를 따릅니다. ${josa(ko('Faster Run/Walk'), WA)} ${josa(ko('Vigor'), I_)} 더 멀리 가게 합니다.`,
        ),
      ],
      holyShield: [
        L(
          `Items’ +skills raise only its smite: its length, its Chance to Block and its Defense stay its card level’s.`,
          `아이템의 +기술은 반격 피해만 올립니다. 지속 시간, 막기 확률, 방어력은 카드 레벨 그대로입니다.`,
        ),
        L(
          `Its Chance to Block adds to your shield’s, with no shield worn too, and the total is held to Diablo II’s cap (see <a href="@wiki/damage/#your-defenses">Damage</a>). While it’s up, your block plays twice as fast, as in Diablo II.`,
          `막기 확률은 방패의 확률에 더해지며, 방패가 없어도 적용되고, 합계는 디아블로 II의 상한을 넘지 않습니다(<a href="@wiki/damage/#your-defenses">피해</a> 참고). 켜져 있는 동안 막기 동작이 디아블로 II처럼 두 배 빨라집니다.`,
        ),
        L(
          `Each blow or missile it blocks, its smite strikes the nearest monster beside you. The smite is magic and never critically strikes.`,
          `근접 공격이나 투사체를 막을 때마다 옆의 가장 가까운 괴물에게 반격합니다. 반격은 마법 피해이며 치명타를 내지 않습니다.`,
        ),
        L(
          `Its Defense makes monsters’ blows and arrows miss more, and each level of Defiance raises it. Smite bashes <b>${SHIELD_SMITE}</b> times as hard while it’s up.`,
          `방어력은 괴물의 공격과 화살을 더 자주 빗나가게 하며, ${ko('Defiance')} 레벨마다 늘어납니다. 켜져 있는 동안 ${josa(ko('Smite'), EUN)} <b>${SHIELD_SMITE}</b>배 강하게 칩니다.`,
        ),
      ],
      smite: [
        L(
          `Every level recharges the same, the length of your shield bash: a level raises only its damage. Increased Attack Speed and a faster weapon shorten it.`,
          `모든 레벨의 재사용 대기 시간은 방패 가격 동작의 길이로 같습니다. 레벨은 피해만 올립니다. 공격 속도와 빠른 무기가 이를 줄입니다.`,
        ),
        L(`It bashes <b>${SHIELD_SMITE}</b> times as hard while Holy Shield is up.`, `${josa(ko('Holy Shield'), I_)} 켜져 있으면 <b>${SHIELD_SMITE}</b>배 강하게 칩니다.`),
        L(
          `Its stun is shorter on a champion, shorter still on a unique and briefest on an act boss. A unique barely moves back, and an act boss not at all.`,
          `기절은 정예 괴물에게 더 짧고, 고유 괴물에게 더 짧으며, 막 우두머리에게 가장 짧습니다. 고유 괴물은 거의 밀려나지 않고, 막 우두머리는 전혀 밀려나지 않습니다.`,
        ),
        L(
          `Its bash is Diablo II’s Smite with the Short Sword and Buckler every Paladin starts with, growing each level. Your weapon’s Attack Damage multiplies it. As in Diablo II, it never critically strikes.`,
          `가격은 모든 성기사가 처음 드는 ${ko('Short Sword')}와 ${ko('Buckler')}로 쓰는 디아블로 II의 ${josa(ko('Smite'), EUL)} 따르며 레벨마다 커집니다. 무기의 공격 피해가 곱해집니다. 디아블로 II처럼 치명타를 내지 않습니다.`,
        ),
      ],
      sacrifice: [
        L(
          `Unlike Diablo II, where each blow costs you a share of the damage it deals, it costs a share of your life. No block, resistance or Damage Reduced lessens the cost.`,
          `공격마다 준 피해의 일부를 잃는 디아블로 II와 달리, 생명력의 일부를 잃습니다. 막기, 저항, 피해 감소로 이 대가를 줄일 수 없습니다.`,
        ),
        L(
          `Its blow strikes with your weapon’s damage, raised by Diablo II’s Sacrifice bonus at its level. As in Diablo II, it never critically strikes.`,
          `일격은 무기의 피해로 치며, 그 레벨의 디아블로 II ${ko('Sacrifice')} 보너스가 더해집니다. 디아블로 II처럼 치명타를 내지 않습니다.`,
        ),
        // literal: src/game/classes/paladin.ts SACRIFICE_RECHARGE, 15 frames at 25 a second
        L(
          `As in Diablo II, it swings as often as your Attack: every level recharges the same, <b>0.6</b> seconds with the Short Sword. Increased Attack Speed and a faster weapon shorten it.`,
          `디아블로 II처럼 기본 공격만큼 자주 휘두릅니다. 모든 레벨의 재사용 대기 시간이 ${ko('Short Sword')}로 <b>0.6</b>초로 같습니다. 공격 속도와 빠른 무기가 이를 줄입니다.`,
        ),
      ],
      vengeance: [
        L(
          `As in Diablo II, it strikes with your weapon’s damage and adds its fire, cold and lightning to it, each <b>70%</b> of the blow of the Short Sword every Paladin starts with and <b>+6%</b> a point, <b>184%</b> at its eighth level. Only the monster struck takes the weapon’s blow.`,
          `디아블로 II처럼 무기의 피해로 치고 화염, 냉기, 번개 피해를 더하며, 각각 모든 성기사가 처음 드는 ${ko('Short Sword')} 공격의 <b>70%</b>에 포인트마다 <b>+6%</b>, 8레벨에서 <b>184%</b>입니다. 무기의 공격은 맞은 괴물만 받습니다.`,
        ),
        L(
          `Its fire, cold and lightning are each dealt and resisted on their own: a fire immune still takes the cold and the lightning. The cold chills.`,
          `화염, 냉기, 번개 피해는 각각 따로 들어가고 따로 저항을 받습니다. 화염 면역 괴물도 냉기와 번개 피해는 받습니다. 냉기는 냉각시킵니다.`,
        ),
        L(
          `Your fire, cold and lightning bonuses (Energy, items’ +% Damage) and your weapon’s damage raise its elements. Strength, Might, Concentration and Fanaticism raise its weapon’s blow alone: theirs is physical.`,
          `화염, 냉기, 번개 보너스(에너지, 아이템의 +% 피해)와 무기의 피해가 원소 피해를 올려 줍니다. 힘, ${ko('Might')}, ${ko('Concentration')}, ${josa(ko('Fanaticism'), EUN)} 물리 피해만 올리므로 무기의 공격만 올려 줍니다.`,
        ),
        L(
          `It counts as a fire skill, where Diablo II’s counts as cold: items’ +Fire Skills raise it, not +Cold or +Lightning Skills. As in Diablo II, it never critically strikes.`,
          `디아블로 II에서는 냉기 기술이지만 여기서는 화염 기술로 칩니다. 아이템의 +화염 기술은 올려 주지만 +냉기, +번개 기술은 올려 주지 않습니다. 디아블로 II처럼 치명타를 내지 않습니다.`,
        ),
      ],
      conversion: [
        L(
          `It turns the ordinary monster with the most life near you. It never turns a nest, an egg, a summoned monster, Diablo’s Bone Prison or Baal’s tentacles.`,
          `주위에서 생명력이 가장 많은 일반 괴물을 돌아서게 합니다. 둥지, 알, 소환된 괴물, 디아블로의 뼈 감옥, 바알의 촉수는 돌아서게 하지 못합니다.`,
        ),
        L(
          `A converted monster keeps its look and its attack, its missiles too, and fights with twice its life. Its blow is twice its own plus Conversion’s, raised by your magic damage (Energy, items’ +% Damage). Past Terror tier ${TURNED_CEILING_TIER} its own part stays at that tier’s.`,
          `전향된 괴물은 모습과 공격(투사체 포함)을 그대로 가지고, 두 배의 생명력으로 싸웁니다. 공격은 원래의 두 배에 ${ko('Conversion')}의 피해를 더한 것이며, 마법 피해 보너스(에너지, 아이템의 +% 피해)가 올려 줍니다. 공포 영역 ${TURNED_CEILING_TIER}단계를 넘으면 원래 공격 부분은 그 단계의 것에 머뭅니다.`,
        ),
        L(
          `When its time is up it turns on you again with its share of the life it has left, and can’t be turned again for <b>${CONVERT_REST}</b> seconds. One that falls while converted dies as itself: you get its experience. A new act lets them go.`,
          `시간이 끝나면 남은 생명력의 비율만큼을 가지고 다시 당신에게 덤비며, <b>${CONVERT_REST}</b>초 동안 다시 돌아서게 할 수 없습니다. 전향된 채 쓰러진 괴물은 원래 괴물로 죽으며 경험치를 줍니다. 새 막으로 가면 사라집니다.`,
        ),
        L(
          `It deals no damage of its own, so items’ +skills raise its length, how many it holds, their damage and Beacon’s draw. Its recharge stays its card level’s.`,
          `자체 피해가 없으므로 아이템의 +기술이 지속 시간, 최대 수, 피해, ${ko('Beacon')}의 끌어당김을 올립니다. 재사용 대기 시간은 카드 레벨 그대로입니다.`,
        ),
        L(
          `Beacon never moves an act boss.`,
          `${josa(ko('Beacon'), EUN)} 막 우두머리를 끌어당기지 않습니다.`,
        ),
      ],
      hammerOfZakarum: [
        L(
          `Its hammers spiral round you as Blessed Hammer’s do, with the same <b>+${pct(HAMMER_BANE)}</b> against the undead and against demons, and half of Concentration’s bonus.`,
          `망치는 ${ko('Blessed Hammer')}처럼 당신 주위를 돌며, 언데드와 악마에게 같은 <b>+${pct(HAMMER_BANE)}</b>를 주고 ${ko('Concentration')}의 보너스 절반을 받습니다.`,
        ),
        concentrationMultiplies,
      ],
      fistOfTheHeavens: [
        L(
          `Its lightning strikes the toughest monster in reach (an act boss, then a unique, then a champion) and one other at random, bursting round each.`,
          `번개는 범위 안의 가장 강한 괴물(막 우두머리, 고유 괴물, 정예 괴물 순)과 무작위 괴물 하나를 치고, 각각 주위로 터집니다.`,
        ),
        L(
          `The strike is lightning, the holy bolts magic: Holy Bolt’s synergy raises only the bolts, Holy Shock’s only the strike.`,
          `번개는 번개 피해, 신성한 빛줄기는 마법 피해입니다. ${ko('Holy Bolt')}의 시너지는 빛줄기만, ${ko('Holy Shock')}의 시너지는 번개만 올립니다.`,
        ),
        L(
          `Unlike Holy Bolt’s, its holy bolts deal the same to every monster: none double on the undead.`,
          `${ko('Holy Bolt')}와 달리 빛줄기는 모든 괴물에게 같은 피해를 주며, 언데드에게 두 배를 주지 않습니다.`,
        ),
        L(
          `Cast by an item’s chance to cast (Goldstrike Arch’s, Cloudcrack’s), its holy bolts are Diablo II’s at the item’s level: <b>${gearFist(7).bolts}</b> from each strike at level 7, and they hurt the undead alone.`,
          `아이템의 시전 확률(${ko('Goldstrike Arch')}, ${ko('Cloudcrack')})이 시전하면 빛줄기는 아이템 레벨의 디아블로 II 것입니다. 7레벨에서 번개마다 <b>${gearFist(7).bolts}</b>개가 나오며, 언데드만 해칩니다.`,
        ),
        concentrationMultiplies,
      ],
      fanaticZeal: [
        L(
          `Each blow and each sweep is a weapon blow: it takes your weapon’s damage and can critically strike. Like Zeal, it knocks no monster back.`,
          `공격과 휩쓸기는 모두 무기 공격입니다. 무기의 피해가 실리며 치명타를 낼 수 있습니다. ${ko('Zeal')}처럼 괴물을 밀쳐내지 않습니다.`,
        ),
      ],
      holyCharge: [
        L(
          `Each charge goes as Charge does: along your way while you run, else at a boss or the biggest pack in reach.`,
          `각 돌진은 ${ko('Charge')}처럼 갑니다. 달리는 중에는 가는 방향으로, 아니면 우두머리나 범위 안의 가장 큰 무리에게 갑니다.`,
        ),
        L(
          `A charge never goes back at a monster an earlier one struck, except a unique or an act boss. Standing, the last charge brings you back to where you stood.`,
          `앞선 돌진이 친 괴물에게는 다시 돌진하지 않으며, 고유 괴물과 막 우두머리만 예외입니다. 서 있을 때는 마지막 돌진이 원래 자리로 데려옵니다.`,
        ),
        L(
          `The holy burst at each stop is magic damage to every monster round you. The blows are weapon blows and can critically strike.`,
          `멈출 때마다 일어나는 신성한 폭발은 주위의 모든 괴물에게 마법 피해를 줍니다. 공격은 무기 공격이며 치명타를 낼 수 있습니다.`,
        ),
      ],
      exile: [
        L(
          `It holds Holy Shield up for good, at Holy Shield’s level-${shieldTop} Chance to Block and Defense, whatever your +skills.`,
          `${josa(ko('Holy Shield'), EUL)} ${shieldTop}레벨의 막기 확률과 방어력으로 영구히 유지하며, +기술과 상관없이 그대로입니다.`,
        ),
        L(
          `Its blast hits every monster round you each time it recharges, as magic damage. Its blessed shield smites what you block, as Holy Shield’s does.`,
          `재사용 대기 시간마다 폭발이 주위의 모든 괴물에게 마법 피해를 줍니다. 축복받은 방패는 ${ko('Holy Shield')}처럼 막아낸 공격에 반격합니다.`,
        ),
        L(
          `Holy Shield’s skill modifiers wait while Exile holds your shield; Exile’s own apply.`,
          `${josa(ko('Exile'), I_)} 방패를 유지하는 동안 ${ko('Holy Shield')}의 기술 변형은 적용되지 않고, ${ko('Exile')}의 기술 변형이 적용됩니다.`,
        ),
      ],
      rusthandle: [
        L(
          `Each monster in reach takes one blow a cast, so a unique or an act boss alone takes one, as from Vengeance.`,
          `범위 안의 괴물은 한 번 시전에 한 번씩 맞습니다. 그래서 혼자 있는 고유 괴물이나 막 우두머리는 ${ko('Vengeance')}처럼 한 번만 맞습니다.`,
        ),
        L(
          `As with Vengeance, each monster struck takes your weapon’s blow, each element is resisted on its own, Strength and Might raise the weapon’s blow alone, and of the elemental +skills only +Fire Skills raise it.`,
          `${ko('Vengeance')}처럼 맞은 괴물마다 무기의 공격을 받고, 원소마다 따로 저항을 받으며, 힘과 ${josa(ko('Might'), EUN)} 무기의 공격만 올려 주고, 원소 +기술 중에서는 +화염 기술만 올려 줍니다.`,
        ),
      ],
      almaNegra: [
        L(
          `Its bash is Smite’s at level 8, and items’ +skills raise it along Smite’s own curve. It recharges as Smite does.`,
          `가격은 8레벨 ${ko('Smite')}의 것이며, 아이템의 +기술은 ${ko('Smite')}의 곡선을 따라 올려 줍니다. 재사용 대기 시간도 ${ko('Smite')}와 같습니다.`,
        ),
        L(
          `It bashes <b>${SHIELD_SMITE}</b> times as hard while Holy Shield is up. A unique or an act boss alone takes the bash alone.`,
          `${josa(ko('Holy Shield'), I_)} 켜져 있으면 <b>${SHIELD_SMITE}</b>배 강하게 칩니다. 혼자 있는 고유 괴물이나 막 우두머리는 가격만 받습니다.`,
        ),
      ],
      bloodrise: [
        L(
          `Its bonus is Sacrifice’s at level 8, and items’ +skills raise it along Sacrifice’s own curve. It recharges as a maxed Sacrifice does, so a boss alone takes what Sacrifice gave it.`,
          `보너스는 8레벨 ${ko('Sacrifice')}의 것이며, 아이템의 +기술은 ${ko('Sacrifice')}의 곡선을 따라 올려 줍니다. 재사용 대기 시간도 최대 레벨 ${ko('Sacrifice')}와 같아서, 혼자 있는 우두머리는 ${ko('Sacrifice')}만큼 받습니다.`,
        ),
        L(`Its blow and its sweep strike with your weapon’s damage, as Sacrifice’s do, and never critically strike.`, `일격과 휩쓸기는 ${ko('Sacrifice')}처럼 무기의 피해로 치며, 치명타를 내지 않습니다.`),
      ],
      might: [
        L(
          `It adds to your physical damage bonus beside Strength: every physical hit of yours takes it, Sacrifice, Thorns and Attack too.`,
          `힘과 함께 물리 피해 보너스에 더해집니다. ${ko('Sacrifice')}, ${ko('Thorns')}, 기본 공격을 포함해 모든 물리 공격에 적용됩니다.`,
        ),
        L(`It gives Diablo II’s whole bonus, as Concentration and Fanaticism do.`, `${ko('Concentration')}, ${ko('Fanaticism')}처럼 디아블로 II 보너스 전부를 줍니다.`),
        L(`It doesn’t raise Vengeance’s fire, cold and lightning, nor your hammers and bolts.`, `${ko('Vengeance')}의 화염, 냉기, 번개 피해와 망치, 빛줄기는 올려 주지 않습니다.`),
      ],
      holyFire: [L(`Each level raises its burn and its reach.`, `레벨마다 불태우는 피해와 범위가 늘어납니다.`), ...holyAura('holyFire', 'resistFire', fire)],
      holyFreeze: [
        L(
          `Monsters in its reach are slowed by half while they stay in it. As with a chill, a monster immune to cold isn’t slowed, and the few monsters Diablo II’s cold leaves alone (Hell’s wraiths and wisps among them) take neither its slow nor its damage. A monster’s cold resistance shortens how long the slow lingers once it steps out. Unlike a chill, it isn’t shortened on Nightmare and Hell. Each level raises its damage and its reach.`,
          `범위 안의 괴물은 그 안에 있는 동안 절반 느려집니다. 냉각처럼 냉기 면역 괴물은 느려지지 않으며, 디아블로 II의 냉기가 통하지 않는 몇몇 괴물(지옥의 망령과 위습 등)은 둔화도 피해도 받지 않습니다. 괴물의 냉기 저항만큼 범위를 벗어난 뒤 둔화가 남는 시간이 짧아집니다. 냉각과 달리 악몽과 지옥에서는 짧아지지 않습니다. 레벨마다 피해와 범위가 늘어납니다.`,
        ),
        ...holyAura('holyFreeze', 'resistCold', cold),
      ],
      holyShock: [L(`Each level raises its jolt and its reach.`, `레벨마다 충격 피해와 범위가 늘어납니다.`), ...holyAura('holyShock', 'resistLightning', lightning)],
      concentration: [
        L(
          `It adds to your physical damage bonus as Might does, and half its bonus multiplies Blessed Hammer’s and Zakarum’s Hand’s magic damage, as in Diablo II.`,
          `${ko('Might')}처럼 물리 피해 보너스에 더해지며, ${ko('Blessed Hammer')}와 ${ko("Zakarum's Hand")}의 마법 피해에는 디아블로 II처럼 보너스의 절반이 곱해집니다.`,
        ),
        L(
          `Unlike in Diablo II, it multiplies Blessed Hammer, Zakarum’s Hand and Fist of the Heavens, as the Sorceress’s masteries multiply her skills: <b>${concentrationMore(1)}%</b> more a level, <b>${concentrationMore(5)}%</b> at level 5, more with every level items’ +skills add.`,
          `디아블로 II와 달리 원소술사의 숙련이 기술을 곱해 올리듯 ${ko('Blessed Hammer')}, ${ko("Zakarum's Hand")}, ${josa(ko('Fist of the Heavens'), EUL)} 곱해 올립니다. 레벨마다 <b>${concentrationMore(1)}%</b>, 5레벨에서 <b>${concentrationMore(5)}%</b> 더 강해지며, 아이템의 +기술이 올리는 레벨마다 더 커집니다.`,
        ),
        L(
          `It doesn’t raise Holy Bolt or the holy auras’ pulses, as in Diablo II. It gives Diablo II’s whole bonus.`,
          `디아블로 II처럼 ${ko('Holy Bolt')}와 신성 오라의 주기적인 피해는 올려 주지 않습니다. 디아블로 II 보너스 전부를 줍니다.`,
        ),
      ],
      fanaticism: [
        L(
          `Unlike Diablo II’s attack speed, its haste shortens every skill’s recharge, spells and hammers too. It multiplies with Faster Cast Rate for your spells and with your attack speed for your weapon attacks, each under its own cap (see <a href="@wiki/stats/#skills-and-speed">Stats</a>).`,
          `디아블로 II의 공격 속도와 달리, 주문과 망치를 포함한 모든 기술의 재사용 대기 시간을 줄입니다. 주문에는 시전 속도와, 무기 공격에는 공격 속도와 곱해지며, 각각의 상한을 넘지 않습니다(<a href="@wiki/stats/#skills-and-speed">수치</a> 참고).`,
        ),
        L(`Its damage joins your physical damage bonus, at Diablo II’s.`, `피해 보너스는 물리 피해 보너스에 더해지며, 디아블로 II와 같습니다.`),
      ],
      conviction: [
        L(
          `It lowers the resistances of every monster in its reach, the same at every level as in Diablo II, and holds a moment after a monster steps out.`,
          `범위 안의 모든 괴물의 저항을 낮추며, 범위는 디아블로 II처럼 모든 레벨에서 같습니다. 괴물이 범위를 벗어나도 잠시 유지됩니다.`,
        ),
        L(
          `On a monster immune to an element it lowers that resistance by a fifth, as in Diablo II, which can break the immunity. It never lowers a resistance by more than <b>${convictionResist(99)}%</b>.`,
          `원소에 면역인 괴물에게는 디아블로 II처럼 그 저항을 5분의 1만큼 낮추며, 이것으로 면역이 깨질 수 있습니다. 저항을 <b>${convictionResist(99)}%</b>보다 더 낮추지는 않습니다.`,
        ),
        L(
          `Diablo II’s Conviction also lowers Defense. Here your blows always land, so there is none to lower.`,
          `디아블로 II의 ${josa(ko('Conviction'), EUN)} 방어력도 낮춥니다. 여기서는 내 공격이 항상 적중하므로 낮출 방어력이 없습니다.`,
        ),
        L(
          `Of several Convictions on a monster (yours, your items’, your mercenary’s), the strongest alone counts.`,
          `괴물에게 여러 ${ko('Conviction')}(내 것, 아이템의 것, 용병의 것)이 닿으면 가장 강한 것만 적용됩니다.`,
        ),
      ],
      thorns: [
        L(
          `Only melee blows that land are given back: not missiles, and not blows you block or avoid.`,
          `적중한 근접 공격만 되돌려 줍니다. 투사체와 막거나 피한 공격은 되돌려 주지 않습니다.`,
        ),
        L(
          `It gives back its share of the blow as the monster swung it, before your Defense and Damage Reduced cut it.`,
          `방어력과 피해 감소로 줄어들기 전, 괴물이 휘두른 그대로의 피해에서 비율만큼 되돌려 줍니다.`,
        ),
        L(
          `Your physical damage bonus raises it: Strength, Might, Concentration and Fanaticism. It never critically strikes.`,
          `물리 피해 보너스(힘, ${ko('Might')}, ${ko('Concentration')}, ${ko('Fanaticism')})가 올려 줍니다. 치명타는 내지 않습니다.`,
        ),
      ],
      blessedAim: [
        L(
          `Unlike Diablo II, where it raises Attack Rating, your blows always land here, so it gives critical strike chance instead.`,
          `공격 등급을 올리는 디아블로 II와 달리, 여기서는 내 공격이 항상 적중하므로 대신 치명타 확률을 줍니다.`,
        ),
        L(`Its chance stops at <b>${pct(blessedAim(99))}</b> however high its level.`, `레벨이 아무리 높아도 확률은 <b>${pct(blessedAim(99))}</b>에서 멈춥니다.`),
        L(
          `It works on every weapon blow, never on spells, hammers, bolts or Holy Shield’s smite. A critical strike doubles a blow’s physical damage alone.`,
          `모든 무기 공격에 적용되며, 주문, 망치, 빛줄기, ${ko('Holy Shield')}의 반격에는 적용되지 않습니다. 치명타는 공격의 물리 피해만 2배로 합니다.`,
        ),
      ],
      vigor: [L(`Its speed joins Faster Run/Walk’s in one total.`, `이동 속도는 ${ko('Faster Run/Walk')}와 하나로 합산됩니다.`)],
      defiance: [
        L(
          `It gives <b>+${Math.round(defianceDefense(1))}%</b> Defense at level 1 and <b>+${Math.round(defianceDefense(5))}%</b> at level 5, Diablo II’s, which makes monsters’ blows and arrows miss more (see <a href="@wiki/stats/#defense">Stats</a>).`,
          `디아블로 II처럼 방어력을 1레벨에 <b>+${Math.round(defianceDefense(1))}%</b>, 5레벨에 <b>+${Math.round(defianceDefense(5))}%</b> 올려, 괴물의 공격과 화살이 더 자주 빗나가게 합니다(<a href="@wiki/stats/#defense">수치</a> 참고).`,
        ),
        L(`Each level also raises Holy Shield’s Defense.`, `레벨마다 ${ko('Holy Shield')}의 방어력도 늘어납니다.`),
      ],
      prayer: [
        L(
          `Its heal is Diablo II’s, given steadily: Diablo II’s heals in steps. Items’ +skills raise it past level 5.`,
          `회복량은 디아블로 II와 같지만 꾸준히 회복합니다. 디아블로 II에서는 몇 초마다 한 번에 회복합니다. 아이템의 +기술로 5레벨을 넘어 오릅니다.`,
        ),
      ],
      resistFire: [
        L(
          `Items’ +skills raise the resistance it gives, but only the levels you learned raise your Maximum Resist. An item’s or your mercenary’s aura of it, even a higher one, keeps that Maximum Resist.`,
          `아이템의 +기술은 주는 저항을 올리지만, 최대 저항은 배운 레벨만 올립니다. 아이템이나 용병의 같은 오라가 더 높아도 그 최대 저항은 유지됩니다.`,
        ),
        L(`Each level you learned also raises Holy Fire’s damage and Vengeance’s fire.`, `배운 레벨마다 ${ko('Holy Fire')}의 피해와 ${ko('Vengeance')}의 화염 피해도 오릅니다.`),
      ],
      resistCold: [
        L(
          `Items’ +skills raise the resistance it gives, but only the levels you learned raise your Maximum Resist. An item’s or your mercenary’s aura of it, even a higher one, keeps that Maximum Resist.`,
          `아이템의 +기술은 주는 저항을 올리지만, 최대 저항은 배운 레벨만 올립니다. 아이템이나 용병의 같은 오라가 더 높아도 그 최대 저항은 유지됩니다.`,
        ),
        L(
          `Each level you learned also raises Holy Freeze’s damage and Vengeance’s cold.`,
          `배운 레벨마다 ${ko('Holy Freeze')}의 피해와 ${ko('Vengeance')}의 냉기 피해도 오릅니다.`,
        ),
      ],
      resistLightning: [
        L(
          `Items’ +skills raise the resistance it gives, but only the levels you learned raise your Maximum Resist. An item’s or your mercenary’s aura of it, even a higher one, keeps that Maximum Resist.`,
          `아이템의 +기술은 주는 저항을 올리지만, 최대 저항은 배운 레벨만 올립니다. 아이템이나 용병의 같은 오라가 더 높아도 그 최대 저항은 유지됩니다.`,
        ),
        L(
          `Each level you learned also raises Holy Shock’s damage and Vengeance’s lightning.`,
          `배운 레벨마다 ${ko('Holy Shock')}의 피해와 ${ko('Vengeance')}의 번개 피해도 오릅니다.`,
        ),
      ],
      salvation: [
        L(`Unlike the three resist auras, it raises no Maximum Resist.`, `세 저항 오라와 달리 최대 저항은 올리지 않습니다.`),
        L(
          `Each level you learned also raises Holy Fire’s, Holy Freeze’s, Holy Shock’s and Vengeance’s damage.`,
          `배운 레벨마다 ${ko('Holy Fire')}, ${ko('Holy Freeze')}, ${ko('Holy Shock')}, ${ko('Vengeance')}의 피해도 오릅니다.`,
        ),
      ],
      cleansing: [
        L(`It doesn’t shorten a curse on you: only its Purge modifier clears one.`, `몸에 걸린 저주는 줄이지 않습니다. 저주를 없애는 것은 ${ko('Purge')} 기술 변형뿐입니다.`),
        L(
          `An item’s Cleansing (Cure’s, Plague’s) is Diablo II’s at the item’s level: every <b>${CLEANSE_EVERY}</b> seconds it cuts what is left of the poison, Amplify Damage and Decrepify on you to <b>${pct(cleansingKeeps(1))}</b> at level 1, less at higher levels.`,
          `아이템(${ko('Cure')}, ${ko('Plague')})의 ${josa(ko('Cleansing'), EUN)} 아이템 레벨의 디아블로 II 효과입니다. <b>${CLEANSE_EVERY}</b>초마다 몸에 남은 독, ${ko('Amplify Damage')}, ${josa(ko('Decrepify'), EUL)} 레벨 1에서 <b>${pct(cleansingKeeps(1))}</b>로 줄이며, 레벨이 높을수록 더 많이 줄입니다.`,
        ),
      ],
      meditation: [
        L(
          `Diablo II’s Meditation recovers mana. Here your skills cost no mana, so its mana regeneration becomes Faster Cast Rate.`,
          `디아블로 II의 ${josa(ko('Meditation'), EUN)} 마나를 회복합니다. 여기서는 기술에 마나가 들지 않으므로, 마나 재생이 시전 속도가 됩니다.`,
        ),
        L(
          `That Faster Cast Rate joins your total and stops at the same cap (see <a href="@wiki/stats/#skills-and-speed">Stats</a>).`,
          `이 시전 속도는 전체 시전 속도에 더해지며 같은 상한에서 멈춥니다(<a href="@wiki/stats/#skills-and-speed">수치</a> 참고).`,
        ),
      ],
      redemption: [
        L(
          `Any monster slain near you counts, whoever killed it. A barrel or an urn doesn’t, nor a monster your items lay to rest.`,
          `누가 죽였든 주위에서 죽은 괴물은 모두 계산됩니다. 통이나 항아리, 아이템으로 안식에 든 괴물은 계산되지 않습니다.`,
        ),
      ],
      sanctuary: [
        L(
          `It hurts and throws back only the undead. The living walk onto it, into your blows.`,
          `언데드만 해치고 밀쳐냅니다. 살아 있는 괴물은 그 위로 걸어 들어와 당신의 공격을 받습니다.`,
        ),
        L(
          `Each level raises its reach. Its damage is magic: Energy and items’ +% Damage raise it.`,
          `레벨마다 범위가 늘어납니다. 피해는 마법 피해이며, 에너지와 아이템의 +% 피해가 올려 줍니다.`,
        ),
        L(
          `An item’s (Azurewrath’s, Lawbringer’s) is Diablo II’s: it reaches as far as Diablo II’s at the item’s level, strikes every <b>${D2_SANCTUARY_EVERY}</b> seconds for those seconds’ damage, and knocks each undead back a step rather than out past its edge.`,
          `아이템의 것(${ko('Azurewrath')}, ${ko('Lawbringer')})은 디아블로 II의 것입니다. 디아블로 II에서 그 아이템의 레벨로 닿는 만큼 닿고, <b>${D2_SANCTUARY_EVERY}</b>초마다 그 시간만큼의 피해로 치며, 언데드를 범위 밖으로 밀어내지 않고 한 걸음 밀쳐냅니다.`,
        ),
      ],
    };
  },
};
