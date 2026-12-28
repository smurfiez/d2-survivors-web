// The Sorceress's written notes (HOR-3884): her class page's overview, and "In this game" on each of her skills' and
// passives' pages, for what their generated lines can't say: how each scales, what it does differently from Diablo II
// and its exceptions. Every number is the game's own, imported or worked out by its functions.
import {
  CHAIN_PACE,
  chainJumps,
  CHARGED_BOLT_LIFE,
  CHARGED_BOLT_SPEED,
  energyShieldCost,
  energyShieldShare,
  EVOLVED_ARMOR_MISS_MOST,
  evolvedArmorMiss,
  FIRE_BOLT_LIFE,
  FIRE_BOLT_SPEED,
  FREEZE,
  FROZEN_ORB_DELAY,
  GEAR_STATIC_SHARE,
  gearMeteorFire,
  HYDRA_DELAY,
  HYDRA_LIFE,
  HYDRA_SPIT,
  LIGHTNING_PACE,
  masteryDamage,
  masteryMore,
  MAX_HYDRAS,
  SHIELD_HIT_MOST,
  shieldHitMost,
  THUNDER_STRIKES,
} from '../../../game/classes/sorceress.ts';
import { DIFFICULTY } from '../../../game/difficulty.ts';
import { FCR_RATE_CAP, FCR_RATE_CEILING } from '../../../game/fcr.ts';
import { d2Level } from '../../../game/gearHooks.ts';
import { LIFE_SCALE, lifePerLevel, lifePerVitality } from '../../../game/life.ts';
import { MANA_REGEN } from '../../../game/overdrive.ts';
import { manaPotion, manaShare, POTION_MANA } from '../../../game/belt.ts';
import { PASSIVES } from '../../../game/upgrades.ts';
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
const I_: [string, string] = ['이', '가'];
const EUL_: [string, string] = ['을', '를'];
const pct = (x: number) => `${Math.round(x * 100)}%`;
const num = (x: number) => String(Number(x.toFixed(2)));

// literal: src/game/classes/sorceress.ts Blaze's cast: each fire it drops burns 2 s.
const BLAZE_FIRE = 2;
// literal: src/game/classes/sorceress.ts METEOR_FIRE_TIME: the ground each crash leaves burns 3 s.
const METEOR_GROUND = 3;
// literal: src/game/classes/sorceress.ts BOLT_REST: Chilling Armor fires at most one bolt every 0.2 s.
const CHILLING_BOLT_REST = 0.2;
// literal: src/game/classes/sorceress.ts attackers(): the cold armor answers at most 3 monsters' blows at once.
const ARMOR_ATTACKERS = 3;

/** Energy Shield's mana a point of her life, with Telekinesis learned to `level` (sorceress.ts shieldHit). */
const shieldPrice = (level: number) => energyShieldCost(d2Level(level, PASSIVES.telekinesis.maxLevel)) / LIFE_SCALE;

/** A mastery's notes: +% damage and -% to Enemy Resistance, how it differs from Diablo II's, the +skills that raise it. */
function mastery(element: Line, key: 'fire' | 'cold' | 'lightning', d2: Line, skills: Line): Line[] {
  return [
    L(
      `It adds <b>+${masteryDamage(key, 1)}%</b> ${element.en.toLowerCase()} damage at level 1 and <b>+${masteryDamage(key, 5)}%</b> at level 5, more with every level items’ +skills add. It joins items’ +% to ${element.en} Skill Damage in one bonus, which Energy’s bonus multiplies (see <a href="@wiki/damage/">Damage</a>).`,
      `1레벨에서 ${element.ko} 피해 <b>+${masteryDamage(key, 1)}%</b>, 5레벨에서 <b>+${masteryDamage(key, 5)}%</b>를 더하며, 아이템의 +기술이 올리는 레벨마다 더 커집니다. 아이템의 ${element.ko} 기술 피해 +%와 하나의 보너스로 합산되고, 에너지의 보너스가 그것을 곱합니다(<a href="@wiki/damage/">피해</a> 참고).`,
    ),
    L(
      `It is -% to Enemy ${element.en} Resistance, as items’ is, and adds to theirs. It lowers what curses and auras leave of a resistance.`,
      `아이템의 것과 같은 적 ${element.ko} 저항 감소이며, 아이템의 것에 더해집니다. 저주와 오라가 남긴 저항을 낮춥니다.`,
    ),
    L(
      `On a monster still immune it lowers the resistance by a fifth, which can break the immunity (see <a href="@wiki/damage/#resistances">Damage</a>).`,
      `여전히 면역인 괴물에게는 저항을 5분의 1만큼 낮추며, 이것으로 면역이 깨질 수 있습니다(<a href="@wiki/damage/#resistances">피해</a> 참고).`,
    ),
    // HOR-9182: Cold and Lightning Mastery multiply their tree as Enchant does fire.
    ...(key === 'fire'
      ? []
      : [
          L(
            `It also multiplies every ${element.en.toLowerCase()} skill of yours, as Enchant does your fire: <b>${masteryMore(1)}%</b> more at level 1 and <b>${masteryMore(5)}%</b> at level 5, more with every level items’ +skills add. Static Field takes a share of a monster’s life, which it doesn’t raise.`,
            `또한 ${josa(ko('Enchant'), I_)} 화염 기술을 올리듯 모든 ${element.ko} 기술을 곱해 올립니다. 1레벨에서 <b>${masteryMore(1)}%</b>, 5레벨에서 <b>${masteryMore(5)}%</b> 더 강해지며, 아이템의 +기술이 올리는 레벨마다 더 커집니다. ${josa(ko('Static Field'), EUN)} 괴물 생명력의 일정 비율을 빼앗으므로 올리지 않습니다.`,
          ),
        ]),
    d2,
    skills,
  ];
}

export const notes: ClassNotes = {
  covers: [
    'src/game/classes/sorceress.ts',
    'src/game/classes/kit.ts',
    'src/game/combat.ts',
    'src/game/difficulty.ts',
    'src/game/effects.ts',
    'src/game/fcr.ts',
    'src/game/Game.ts',
    'src/game/gearHooks.ts',
    'src/game/items.ts',
    'src/game/life.ts',
    'src/game/overdrive.ts',
    'src/game/skills.ts',
    'src/game/stage.ts',
    'src/game/terror.ts',
    'src/game/upgrades.ts',
  ],
  checked: '4c87bb0ad',

  overview(d: WikiData): Section[] {
    const c = d.classes.find((x) => x.id === 'sorceress')!;
    const lightning: Line = { en: c.trees[1].en, ko: c.trees[1].ko ?? c.trees[1].en };
    const level = lifePerLevel('sorceress');
    const vitality = lifePerVitality('sorceress');
    const asAmazon = level === lifePerLevel('amazon') && vitality === lifePerVitality('amazon');
    return [
      {
        id: 'how-you-play',
        title: L('How you play', '플레이 방식'),
        rules: [
          L(
            `Every skill casts itself on its own recharge. A skill aims past a monster immune to its element.`,
            `모든 기술은 각자의 재사용 대기 시간에 맞춰 저절로 시전됩니다. 기술은 그 원소에 면역인 괴물을 겨냥하지 않습니다.`,
          ),
          L(
            `A skill that fires several bolts at the nearest monsters sends the spare ones at the same monsters when there are fewer monsters than bolts: a lone boss takes every bolt of a cast. Meteor is the exception: its meteors fall on different packs, the one with the most monsters first.`,
            `가장 가까운 괴물에게 여러 발을 쏘는 기술은 괴물이 발 수보다 적으면 남는 발도 같은 괴물에게 보냅니다. 혼자 있는 우두머리는 한 번 시전의 모든 발을 맞습니다. 단, ${ko('Meteor')}의 운석은 괴물이 가장 많은 무리부터 서로 다른 무리에 떨어집니다.`,
          ),
          L(
            `Items’ +skills raise a skill’s damage: its bolts, its reach, its length and its recharge stay its card level’s (see <a href="@wiki/damage/#your-damage">Damage</a>). Frozen Armor and Static Field deal no damage of their own, so they are cast at their raised level. Shiver Armor’s and Chilling Armor’s miss chance rises with +skills too.`,
            `아이템의 +기술은 기술의 피해를 올립니다. 발 수, 범위, 지속 시간, 재사용 대기 시간은 카드 레벨 그대로입니다(<a href="@wiki/damage/#your-damage">피해</a> 참고). ${josa(ko('Frozen Armor'), WA)} ${josa(ko('Static Field'), EUN)} 자체 피해가 없어 올라간 레벨로 시전됩니다. ${josa(ko('Shiver Armor'), WA)} ${ko('Chilling Armor')}의 빗나갈 확률도 +기술로 오릅니다.`,
          ),
          L(
            `Unlike Diablo II, Faster Cast Rate and Warmth shorten every recharge: Blizzard’s, Meteor’s, Frozen Orb’s and the Hydra’s too, which are fixed delays in Diablo II.`,
            `디아블로 II와 달리 시전 속도와 ${josa(ko('Warmth'), EUN)} 모든 재사용 대기 시간을 줄입니다. 디아블로 II에서 고정된 지연 시간인 ${ko('Blizzard')}, ${ko('Meteor')}, ${ko('Frozen Orb')}, ${ko('Hydra')}의 것도 줄어듭니다.`,
          ),
          L(
            `Past the cast rate cap, where a recharge takes <b>${pct(100 / FCR_RATE_CAP)}</b> of its time, Faster Cast Rate and Warmth count at half, down to <b>${pct(100 / FCR_RATE_CEILING)}</b> of its time. The Paladin’s, the Barbarian’s and the Amazon’s spells stop at the cap, and every class’s weapon attacks go on past it at half (see <a href="@wiki/stats/#skills-and-speed">Stats</a>).`,
            `재사용 대기 시간이 원래의 <b>${pct(100 / FCR_RATE_CAP)}</b>가 되는 시전 속도 상한을 넘으면, 시전 속도와 ${josa(ko('Warmth'), EUN)} 절반만 적용되어 원래의 <b>${pct(100 / FCR_RATE_CEILING)}</b>까지 줄어듭니다. ${ko('Paladin')}, ${ko('Barbarian')}, ${ko('Amazon')}의 주문은 상한에서 멈추고, 모든 직업의 무기 공격은 상한을 넘어 절반만 적용됩니다(<a href="@wiki/stats/#skills-and-speed">수치</a> 참고).`,
          ),
          L(
            `Your only summon is the <a href="@wiki/skills/sorceress/hydra/">Hydra</a>: up to <b>${MAX_HYDRAS}</b> stand at once, and a new one sinks the oldest.`,
            `소환수는 <a href="@wiki/skills/sorceress/hydra/">${ko('Hydra')}</a>뿐입니다. 한 번에 최대 <b>${MAX_HYDRAS}</b>마리가 서 있고, 새로 부르면 가장 오래된 것이 가라앉습니다.`,
          ),
        ],
      },
      {
        id: 'passives',
        title: L('Your passives', '지속 효과'),
        rules: [
          L(
            `Items’ +skills raise each of your own passives past level 5: +All Skills, +Sorceress Skill Levels, its tree’s +skills (Sorceress Only) and its own.`,
            `아이템의 +기술은 고유 지속 효과를 각각 5레벨 넘어서까지 올립니다. 모든 기술, 원소술사 기술 레벨, 그 트리의 +기술(원소술사 전용), 그 기술 자체의 +기술입니다.`,
          ),
          L(
            `An item’s +Fire Skills for any class also raise Warmth, Enchant and Fire Mastery. +Cold Skills and +Lightning Skills for any class raise none of yours: not Cold Mastery, Lightning Mastery or Energy Shield.`,
            `직업 제한이 없는 아이템의 +화염 기술도 ${ko('Warmth')}, ${ko('Enchant')}, ${josa(ko('Fire Mastery'), EUL_)} 올려 줍니다. 직업 제한이 없는 +냉기 기술과 +번개 기술은 당신의 지속 효과를 올리지 않습니다. ${ko('Cold Mastery')}, ${ko('Lightning Mastery')}, ${ko('Energy Shield')} 모두 마찬가지입니다.`,
          ),
          L(
            `Your Fire, Cold and Lightning Mastery each raise your damage of their element and lower monsters’ resistance to it, as items’ -% to Enemy Resistance does, which can break an immunity. In Diablo II, Fire and Lightning Mastery only raise damage, and Cold Mastery only lowers resistance.`,
            `${ko('Fire Mastery')}, ${ko('Cold Mastery')}, ${josa(ko('Lightning Mastery'), EUN)} 각각 그 원소의 피해를 올리고, 아이템의 적 저항 감소처럼 그 원소에 대한 괴물의 저항을 낮추며, 면역을 깰 수 있습니다. 디아블로 II에서는 ${josa(ko('Fire Mastery'), WA)} ${josa(ko('Lightning Mastery'), EUN)} 피해만 올리고, ${josa(ko('Cold Mastery'), EUN)} 저항만 낮춥니다.`,
          ),
          L(
            `For the Sorceress, Telekinesis is on the ${lightning.en}, so your +skills reach it, and the levels you learned make Energy Shield cheaper.`,
            `원소술사의 ${josa(ko('Telekinesis'), EUN)} ${lightning.ko}에 있어 +기술이 적용되며, 배운 레벨이 ${ko('Energy Shield')}의 비용을 줄입니다.`,
          ),
        ],
      },
      {
        id: 'freezes',
        title: L('Your freezes', '빙결'),
        rules: [
          L(
            `Ice Blast, Glacial Spike and Frozen Armor freeze: the monster stands still and can’t attack, though a swing already under way finishes, then thaws into a chill.`,
            `${ko('Ice Blast')}, ${ko('Glacial Spike')}, ${josa(ko('Frozen Armor'), EUN)} 괴물을 빙결시킵니다. 괴물은 멈춰 서서 공격하지 못하며(이미 시작한 공격은 끝냅니다), 풀리면 냉각 상태가 됩니다.`,
          ),
          L(
            `A freeze holds a champion <b>${pct(FREEZE.champion)}</b> as long, a unique <b>${pct(FREEZE.boss)}</b> and an act boss <b>${pct(FREEZE.actBoss)}</b>, then less again on Nightmare and Hell and by the monster’s cold resistance (see <a href="@wiki/damage/#on-monsters">Damage</a>). A cold immune is never frozen.`,
            `빙결은 정예 괴물을 <b>${pct(FREEZE.champion)}</b>, 고유 괴물을 <b>${pct(FREEZE.boss)}</b>, 막 우두머리를 <b>${pct(FREEZE.actBoss)}</b>만큼만 붙잡으며, 악몽과 지옥, 괴물의 냉기 저항에 따라 더 짧아집니다(<a href="@wiki/damage/#on-monsters">피해</a> 참고). 냉기 면역 괴물은 빙결되지 않습니다.`,
          ),
        ],
      },
      {
        id: 'exceptions',
        title: L('Exceptions', '예외'),
        rules: [
          asAmazon
            ? L(
                `Unlike Diablo II, where the Sorceress gains the least life of the seven classes, you gain as much as the Amazon: <b>${level}</b> life a level and <b>${vitality}</b> a point of Vitality (see <a href="@wiki/attributes/#classes">Attributes</a>).`,
                `일곱 직업 중 생명력을 가장 적게 얻는 디아블로 II와 달리, 아마존만큼 얻습니다. 레벨당 <b>${level}</b>, 활력 1포인트당 <b>${vitality}</b>입니다(<a href="@wiki/attributes/#classes">능력치</a> 참고).`,
              )
            : L(
                `You gain <b>${level}</b> life a level and <b>${vitality}</b> a point of Vitality (see <a href="@wiki/attributes/#classes">Attributes</a>).`,
                `레벨당 생명력 <b>${level}</b>, 활력 1포인트당 <b>${vitality}</b>를 얻습니다(<a href="@wiki/attributes/#classes">능력치</a> 참고).`,
              ),
        ],
      },
    ];
  },

  notes(): Record<string, Line[]> {
    const nightmare = DIFFICULTY.nightmare.staticFieldMin;
    const hell = DIFFICULTY.hell.staticFieldMin;
    const telekinesis = PASSIVES.telekinesis.maxLevel;
    return {
      fireBolt: [
        L(`Each bolt bursts on the first monster it hits.`, `화염탄은 처음 맞은 괴물에게서 터집니다.`),
        L(`Its fire is raised by Energy, items’ +% Damage and Enchant.`, `화염 피해는 에너지, 아이템의 +% 피해, ${josa(ko('Enchant'), I_)} 올려 줍니다.`),
      ],
      iceBolt: [
        L(
          `Each bolt passes through the monsters it pierces, hitting and chilling each once, and stops at the next.`,
          `얼음살은 관통하는 괴물을 한 번씩 맞히고 냉각시키며 지나간 뒤, 그다음 괴물에서 멈춥니다.`,
        ),
      ],
      chargedBolt: [
        L(
          `Its sparks fan out toward the nearest monster and wander as they fly. It casts only with a monster in reach.`,
          `불꽃은 가장 가까운 괴물 쪽으로 부채꼴로 퍼지며 이리저리 날아갑니다. 범위 안에 괴물이 있을 때만 시전됩니다.`,
        ),
        L(
          `Each spark stops at the first monster it hits, so a monster in front of you can take several sparks of one cast.`,
          `불꽃은 처음 맞은 괴물에서 멈추므로, 앞에 있는 괴물은 한 번 시전의 불꽃을 여러 개 맞을 수 있습니다.`,
        ),
        L(
          `A spark flies at <b>${pct(CHARGED_BOLT_SPEED / FIRE_BOLT_SPEED)}</b> of a Fire Bolt’s speed, for <b>${num(CHARGED_BOLT_LIFE / FIRE_BOLT_LIFE)}</b> times as long, as Diablo II’s does.`,
          `불꽃은 디아블로 II처럼 ${ko('Fire Bolt')} 속도의 <b>${pct(CHARGED_BOLT_SPEED / FIRE_BOLT_SPEED)}</b>로, <b>${num(CHARGED_BOLT_LIFE / FIRE_BOLT_LIFE)}</b>배 오래 날아갑니다.`,
        ),
      ],
      nova: [
        L(
          `It casts only when a monster is within its ring. The ring hits every monster it reaches once as it spreads.`,
          `고리 안에 괴물이 있을 때만 시전됩니다. 고리는 퍼지면서 닿는 모든 괴물을 한 번씩 칩니다.`,
        ),
      ],
      blaze: [
        L(
          `Fire drops only where you have moved: standing still lays no fire. Each fire burns for <b>${BLAZE_FIRE}</b> seconds.`,
          `불은 당신이 움직인 자리에만 떨어집니다. 가만히 서 있으면 불을 남기지 않습니다. 불은 각각 <b>${BLAZE_FIRE}</b>초 동안 탑니다.`,
        ),
        L(`It casts whether or not monsters are near.`, `주위에 괴물이 있든 없든 시전됩니다.`),
      ],
      staticField: [
        L(
          `It deals no damage of its own, so items’ +skills raise its reach and its share. Its recharge stays its card level’s.`,
          `자체 피해가 없으므로 아이템의 +기술이 범위와 비율을 올립니다. 재사용 대기 시간은 카드 레벨 그대로입니다.`,
        ),
        L(
          `Its share is lightning damage: a monster’s lightning resistance cuts it, and a lightning immune takes none. Above the floor below, it takes at least a little life each cast.`,
          `빼앗는 생명력은 번개 피해입니다. 괴물의 번개 저항만큼 줄고, 번개 면역 괴물은 받지 않습니다. 아래의 하한보다 위에서는 시전마다 최소한 약간의 생명력은 빼앗습니다.`,
        ),
        L(
          `As in Diablo II, it never kills: it takes a monster no lower than 1 life on Normal, <b>${pct(nightmare)}</b> of its life on Nightmare, and <b>${pct(hell)}</b> in Hell and the Terror tiers.`,
          `디아블로 II처럼 괴물을 죽이지 못합니다. 보통에서는 생명력 1, 악몽에서는 생명력의 <b>${pct(nightmare)}</b>, 지옥과 공포 영역 단계에서는 <b>${pct(hell)}</b> 아래로 낮추지 못합니다.`,
        ),
        L(`A Terror tier’s class multiplier doesn’t raise it.`, `공포 영역 단계의 직업별 배율은 적용되지 않습니다.`),
        L(
          `Cast by an item’s chance to cast (Schaefer’s Hammer’s, Stormlash’s), it is Diablo II’s at every level: it takes <b>${pct(GEAR_STATIC_SHARE)}</b> of every monster’s life, elites and bosses too, within Diablo II’s reach at the item’s level, with no least. The floor above holds for it too.`,
          `아이템의 시전 확률(${ko("Schaefer's Hammer")}, ${ko('Stormlash')})이 시전하면 모든 레벨에서 디아블로 II의 것입니다. 정예와 우두머리를 포함한 모든 괴물의 생명력을 <b>${pct(GEAR_STATIC_SHARE)}</b> 빼앗으며, 범위는 아이템 레벨의 디아블로 II 범위이고, 최소량은 없습니다. 위의 하한은 이때도 적용됩니다.`,
        ),
      ],
      inferno: [
        L(
          `Its jet follows the monster it’s aimed at while that lives. Each flame burns every monster in its path once.`,
          `불줄기는 겨냥한 괴물이 살아 있는 동안 그 괴물을 따라갑니다. 불꽃은 지나가는 길의 모든 괴물을 한 번씩 태웁니다.`,
        ),
        L(`It casts only with a monster within its reach.`, `범위 안에 괴물이 있을 때만 시전됩니다.`),
      ],
      hydra: [
        L(
          `Each cast raises a hydra of three heads most of the way to the nearest pack, apart from those already standing. It casts only with a monster in reach.`,
          `시전할 때마다 머리 셋 달린 히드라가 가장 가까운 무리 쪽으로 대부분의 거리만큼 떨어진 곳에, 이미 서 있는 히드라와 떨어져 솟아오릅니다. 범위 안에 괴물이 있을 때만 시전됩니다.`,
        ),
        L(
          `Its heads spit in turn, each at the nearest monster in its reach: one spit every <b>${HYDRA_SPIT}</b> seconds a hydra.`,
          `머리가 차례로 각자 범위 안의 가장 가까운 괴물에게 화염탄을 뱉습니다. 히드라 하나가 <b>${HYDRA_SPIT}</b>초마다 한 번 뱉습니다.`,
        ),
        L(
          `Its timers are Diablo II’s at every level: each hydra stands <b>${num(HYDRA_LIFE)}</b> seconds and it recharges in <b>${num(HYDRA_DELAY)}</b>. Up to <b>${MAX_HYDRAS}</b> stand at once, as many as those timers let stand. A hydra sinks early once you go far from it.`,
          `타이머는 모든 레벨에서 디아블로 II의 것입니다: 히드라는 <b>${num(HYDRA_LIFE)}</b>초 동안 서 있고, <b>${num(HYDRA_DELAY)}</b>초 만에 다시 쓸 수 있습니다. 그 타이머가 허락하는 만큼인 최대 <b>${MAX_HYDRAS}</b>마리가 동시에 서 있습니다. 히드라에게서 멀리 떨어지면 히드라는 일찍 가라앉습니다.`,
        ),
        L(
          `Enchant raises its bolts twice as much as your other fire skills. Its kills are its own: they don’t set off your items’ effects on a kill.`,
          `${josa(ko('Enchant'), EUN)} 다른 화염 기술의 두 배만큼 히드라의 화염탄을 올립니다. 히드라가 처치한 괴물은 히드라의 처치이므로, 아이템의 처치 시 효과가 발동하지 않습니다.`,
        ),
      ],
      lightning: [
        L(
          `Its bolt runs from you through the monster it’s aimed at and on to its full length, hitting every monster in a narrow line.`,
          `번개는 당신에게서 겨냥한 괴물을 지나 끝까지 뻗으며, 좁은 직선 위의 모든 괴물을 칩니다.`,
        ),
        L(
          `Unlike Diablo II, its bolt deals <b>${pct(LIGHTNING_PACE - 1)}</b> more than Diablo II’s, against your other skills.`,
          `디아블로 II와 달리 번개는 다른 기술에 견주어 디아블로 II보다 <b>${pct(LIGHTNING_PACE - 1)}</b> 더 많은 피해를 줍니다.`,
        ),
      ],
      teleport: [
        L(
          `It waits until several monsters, or one elite, close in on you, then blinks you to the spot round you where monsters are fewest.`,
          `괴물 여럿이나 정예 하나가 가까이 다가올 때까지 기다렸다가, 주위에서 괴물이 가장 적은 곳으로 순간이동합니다.`,
        ),
        L(
          `While you run, it prefers spots ahead of you, so it doesn’t send you back toward what you’re leaving.`,
          `달리는 중에는 앞쪽을 골라, 떠나온 쪽으로 되돌려 보내지 않습니다.`,
        ),
        L(`Items’ +skills don’t shorten its recharge.`, `아이템의 +기술은 재사용 대기 시간을 줄이지 않습니다.`),
        L(
          `Cast from an item (Enigma’s) by another class, it blinks you only with no monster beside you, to your side of the thickest pack nearby, and while you run only to a pack ahead.`,
          `다른 직업이 아이템(${ko('Enigma')})으로 시전하면 곁에 괴물이 없을 때만 근처에서 가장 빽빽한 무리의 내 쪽 옆으로 순간이동하며, 달리는 중에는 앞쪽의 무리로만 갑니다.`,
        ),
      ],
      frostNova: [
        L(
          `It casts only when a monster is within its ring. Its chill lasts less on Nightmare and Hell and by the monster’s cold resistance.`,
          `고리 안에 괴물이 있을 때만 시전됩니다. 냉각은 악몽과 지옥, 괴물의 냉기 저항에 따라 짧아집니다.`,
        ),
      ],
      iceBlast: [
        L(`Its bolts are cold and never critically strike, as none of your spells do.`, `얼음 작렬의 화살은 냉기이며, 당신의 다른 주문처럼 치명타를 내지 않습니다.`),
        L(
          `Its freeze holds elites and act bosses for less (see <a href="@wiki/skills/sorceress/#freezes">your freezes</a>).`,
          `빙결은 정예와 막 우두머리에게 더 짧습니다(<a href="@wiki/skills/sorceress/#freezes">빙결</a> 참고).`,
        ),
      ],
      frozenArmor: [
        L(
          `It deals no damage of its own, so items’ +skills raise its length, its freeze and its miss chance. Its recharge stays its card level’s.`,
          `자체 피해가 없으므로 아이템의 +기술이 지속 시간, 빙결 시간, 빗나갈 확률을 올립니다. 재사용 대기 시간은 카드 레벨 그대로입니다.`,
        ),
        L(
          `A melee blow it doesn’t turn aside freezes the monsters swinging at you beside you, up to <b>${ARMOR_ATTACKERS}</b> at once.`,
          `갑옷이 빗나가게 하지 못한 근접 공격은 옆에서 공격하던 괴물을 한 번에 최대 <b>${ARMOR_ATTACKERS}</b>마리까지 빙결시킵니다.`,
        ),
      ],
      fireBall: [
        L(
          `Each ball bursts on the first monster it touches, hitting all round it. A ball that flies out of reach fades without bursting.`,
          `화염구는 처음 닿은 괴물에게서 터져 주위를 모두 칩니다. 범위 밖으로 날아간 화염구는 터지지 않고 사라집니다.`,
        ),
      ],
      meteor: [
        L(
          `Its meteors fall on the packs within reach, the one with the most monsters first, then the most outside its crash, and crash a moment after their mark shows. With fewer packs than meteors the rest fall on other monsters, one each; with fewer monsters than meteors, only that many fall: a lone boss takes one.`,
          `운석은 범위 안의 무리에 떨어집니다. 괴물이 가장 많은 무리부터, 그다음은 앞의 충돌 범위 밖에서 가장 많은 무리 순이며, 표시가 나타나고 잠시 뒤에 충돌합니다. 무리가 운석보다 적으면 나머지는 다른 괴물에게 하나씩 떨어지고, 괴물이 운석보다 적으면 그 수만큼만 떨어집니다. 혼자 있는 우두머리는 하나만 맞습니다.`,
        ),
        L(`The ground each crash leaves burns for <b>${METEOR_GROUND}</b> seconds.`, `충돌한 자리는 <b>${METEOR_GROUND}</b>초 동안 불탑니다.`),
        L(
          `Cast by an item (Moonfall, Skystrike), its ground burns as long as Diablo II’s at the item’s level: <b>${num(gearMeteorFire(1).time)}</b> seconds and <b>${num(gearMeteorFire(2).time - gearMeteorFire(1).time)}</b> more a level.`,
          `아이템(${ko('Moonfall')}, ${ko('Skystrike')})이 시전하면 땅은 아이템 레벨의 디아블로 II만큼 불탑니다. <b>${num(gearMeteorFire(1).time)}</b>초에 레벨마다 <b>${num(gearMeteorFire(2).time - gearMeteorFire(1).time)}</b>초씩 더 탑니다.`,
        ),
      ],
      frozenOrb: [
        L(
          `It flies at the nearest monster, spraying shards all round as it goes, and ends in a last ring of shards. It waits while no monster is in reach.`,
          `가장 가까운 괴물에게 날아가며 사방으로 파편을 뿌리고, 마지막에 파편 고리를 남깁니다. 범위 안에 괴물이 없으면 기다립니다.`,
        ),
        L(`Each shard flies as far as Diablo II’s, stops at the first monster it hits, as in Diablo II, and chills it.`, `파편은 디아블로 II의 것만큼 멀리 날아가며, 디아블로 II처럼 처음 맞은 괴물에서 멈추고 그 괴물을 냉각시킵니다.`),
        L(
          `It can be cast every <b>${num(FROZEN_ORB_DELAY)}</b> second, as in Diablo II, sooner than Blizzard.`,
          `디아블로 II처럼 <b>${num(FROZEN_ORB_DELAY)}</b>초마다 다시 쓸 수 있어 ${ko('Blizzard')}보다 빠릅니다.`,
        ),
      ],
      chainLightning: [
        L(
          `Each bolt jumps to the nearest monster it hasn’t struck. With none left, it goes back to one it has.`,
          `번개는 아직 치지 않은 가장 가까운 괴물로 튑니다. 남은 괴물이 없으면 이미 친 괴물로 돌아갑니다.`,
        ),
        L(`A monster alone takes one strike from each bolt.`, `혼자 있는 괴물은 번개마다 한 번씩 맞습니다.`),
        // HOR-9192: her own cast's jumps grow with gear's +skills, as Diablo II's hits do.
        L(
          `Each bolt jumps <b>${chainJumps(0)}</b> times, and once more for every 5 levels items’ +skills add, as Diablo II’s hits grow with the level: <b>${chainJumps(100)}</b> at +100, <b>${chainJumps(200)}</b> at +200.`,
          `번개는 각각 <b>${chainJumps(0)}</b>번 튀며, 디아블로 II의 타격 수가 레벨과 함께 늘듯 아이템의 +기술이 5레벨 올릴 때마다 한 번 더 튑니다. +100에서 <b>${chainJumps(100)}</b>번, +200에서 <b>${chainJumps(200)}</b>번입니다.`,
        ),
        L(
          `Unlike Diablo II, each hit deals <b>${pct(LIGHTNING_PACE * CHAIN_PACE - 1)}</b> more than Diablo II’s, against your other skills.`,
          `디아블로 II와 달리 매 타격이 다른 기술에 견주어 디아블로 II보다 <b>${pct(LIGHTNING_PACE * CHAIN_PACE - 1)}</b> 더 많은 피해를 줍니다.`,
        ),
      ],
      thunderStorm: [
        L(
          `Its <b>${THUNDER_STRIKES}</b> strikes fall on monsters chosen at random in reach, each bursting round where it lands. A monster alone takes every strike.`,
          `<b>${THUNDER_STRIKES}</b>번의 번개는 범위 안에서 무작위로 고른 괴물에게 떨어지며, 떨어진 자리 주위로 터집니다. 혼자 있는 괴물은 모든 번개를 맞습니다.`,
        ),
      ],
      fireWall: [
        L(
          `It goes across the monster whose wall would stand in the most monsters, square to your line to it.`,
          `벽이 가장 많은 괴물에 걸치는 괴물을 골라, 당신에게서 그 괴물로 향하는 선과 수직으로 세웁니다.`,
        ),
      ],
      glacialSpike: [
        L(
          `Each spike bursts on the first monster it touches. A spike that flies out of reach fades without bursting.`,
          `빙하 가시는 처음 닿은 괴물에게서 터집니다. 범위 밖으로 날아간 가시는 터지지 않고 사라집니다.`,
        ),
      ],
      blizzard: [
        L(
          `It falls on the middle of the nearest pack, where that stood as you cast: it doesn’t follow the pack. Each shard hits round where it lands, and chills.`,
          `가장 가까운 무리의 한가운데, 시전할 때 무리가 있던 자리에 내리며 무리를 따라가지 않습니다. 파편은 떨어진 자리 주위를 치고 냉각시킵니다.`,
        ),
        L(
          `Its recharge is Diablo II’s own delay between Blizzards, which Faster Cast Rate and Warmth shorten here.`,
          `재사용 대기 시간은 디아블로 II의 ${ko('Blizzard')} 지연 시간과 같으며, 여기서는 시전 속도와 ${josa(ko('Warmth'), I_)} 줄여 줍니다.`,
        ),
        L(
          `Vortex’s draw reaches farther and lasts longer with items’ +skills too. A new storm draws nothing while the last one’s draw lasts, and it never moves an act boss.`,
          `${ko('Vortex')}의 끌어당김은 아이템의 +기술로도 더 멀리 닿고 더 오래 갑니다. 앞선 폭풍의 끌어당김이 이어지는 동안 새 폭풍은 끌어당기지 않으며, 막 우두머리는 끌어당기지 않습니다.`,
        ),
      ],
      shiverArmor: [
        L(`A monster whose melee blow lands on you takes its cold back and its chill.`, `근접 공격을 적중시킨 괴물은 냉기 피해를 돌려받고 냉각됩니다.`),
        L(
          `Items’ +skills raise its cold and its miss chance, which is <b>${pct(evolvedArmorMiss('shiverArmor', 1))}</b> with none, and at most <b>${pct(EVOLVED_ARMOR_MISS_MOST)}</b>.`,
          `아이템의 +기술은 냉기 피해와 빗나갈 확률을 올립니다. +기술이 없으면 빗나갈 확률은 <b>${pct(evolvedArmorMiss('shiverArmor', 1))}</b>이고, 최대 <b>${pct(EVOLVED_ARMOR_MISS_MOST)}</b>입니다.`,
        ),
      ],
      chillingArmor: [
        L(
          `Unlike Diablo II’s, which answers only missiles, it also hurts and chills the monsters whose melee blows land on you.`,
          `투사체에만 반응하는 디아블로 II와 달리, 근접 공격을 적중시킨 괴물도 해치고 냉각시킵니다.`,
        ),
        L(
          `A missile that reaches you sends an ice bolt back at the nearest monster the way it came, at most one every <b>${CHILLING_BOLT_REST}</b> seconds.`,
          `투사체가 닿으면 그 투사체가 온 방향의 가장 가까운 괴물에게 얼음살을 되쏘며, 최대 <b>${CHILLING_BOLT_REST}</b>초에 한 번입니다.`,
        ),
        L(
          `Items’ +skills raise its cold, its bolts and its miss chance, which is <b>${pct(evolvedArmorMiss('chillingArmor', 1))}</b> with none, and at most <b>${pct(EVOLVED_ARMOR_MISS_MOST)}</b>.`,
          `아이템의 +기술은 냉기 피해, 얼음살, 빗나갈 확률을 올립니다. +기술이 없으면 빗나갈 확률은 <b>${pct(evolvedArmorMiss('chillingArmor', 1))}</b>이고, 최대 <b>${pct(EVOLVED_ARMOR_MISS_MOST)}</b>입니다.`,
        ),
        L(
          `Cast by an item (Fortitude, Snowclash), it is Diablo II’s: it answers missiles alone, never melee blows. An item’s chance to cast it (Fortitude’s) lasts Diablo II’s length at the item’s level.`,
          `아이템(${ko('Fortitude')}, ${ko('Snowclash')})이 시전하면 디아블로 II의 것입니다. 투사체에만 반응하고 근접 공격에는 반응하지 않습니다. 아이템의 시전 확률(${ko('Fortitude')})로 걸린 것은 아이템 레벨의 디아블로 II 지속 시간만큼 유지됩니다.`,
        ),
      ],
      energyShield: [
        L(
          `It takes its share of a hit after your resistances, Absorb and Damage Reduced, from the mana in your globe. Once the mana runs dry, hits reach your life until it refills. Poison goes past it.`,
          `저항, 흡수, 피해 감소가 적용된 뒤 남은 피해의 일부를 마나 구슬의 마나로 받습니다. 마나가 바닥나면 다시 찰 때까지 피해가 생명력으로 들어옵니다. 독은 보호막을 지나칩니다.`,
        ),
        L(`As in Diablo II, an orb floats over your head while you hold it.`, `디아블로 II처럼 보호막을 지닌 동안 머리 위에 구슬이 떠 있습니다.`),
        L(
          `As in Diablo II, its orb floats over your head while you have it.`,
          `디아블로 II처럼 이 기술이 있는 동안 머리 위에 구체가 떠 있습니다.`,
        ),
        L(
          `Your skills spend no mana, so the shield has all of it, items’ +Mana included. It refills whole in <b>${MANA_REGEN}</b> seconds, faster with Warmth and items’ Regenerate Mana. A Refilling Shrine or a Full Rejuvenation Potion fills it at once.`,
          `기술은 마나를 쓰지 않으므로 보호막이 아이템의 +마나를 포함한 마나 전부를 씁니다. 마나는 <b>${MANA_REGEN}</b>초에 가득 차며, ${ko('Warmth')}와 아이템의 ${ko('Regenerate Mana')}로 더 빨리 찹니다. ${ko('Refilling Shrine')}이나 ${ko('Full Rejuvenation Potion')}은 곧바로 가득 채웁니다.`,
        ),
        L(
          `Items’ Mana Stolen Per Hit and Mana after each Kill refill it too, as in Diablo II.`,
          `아이템의 타격당 마나 훔치기와 처치 시 마나도 디아블로 II처럼 보호막의 마나를 채웁니다.`,
        ),
        L(
          `Diablo II’s mana potions are the Sorceress’s alone. Monsters, barrels and urns leave them beside the healing potions, as Diablo II’s potions drop, and Akara sells them: <b>${Math.round(manaShare('hell', 0) * 100)}</b> to every 100 healing potions in Nightmare, Hell and the Terror tiers, where each is a ${manaPotion('hell', 0).name}. One fills the shield by its mana, <b>${POTION_MANA.sorceress}</b> times it for you as in Diablo II: <b>${manaPotion('hell', 0).mana * POTION_MANA.sorceress}</b> for a ${manaPotion('hell', 0).name}. Walked onto with the shield full, it goes into the belt; drink it with 1-4.`,
          `디아블로 II의 마나 물약은 원소술사만 얻습니다. 괴물, 통, 항아리가 디아블로 II의 물약처럼 치유 물약과 함께 남기고 아카라도 팝니다. 악몽, 지옥, 공포 영역 단계에서는 치유 물약 100개마다 <b>${Math.round(manaShare('hell', 0) * 100)}</b>개이고 모두 ${ko(manaPotion('hell', 0).name)}입니다. 물약은 디아블로 II처럼 당신에게는 마나의 <b>${POTION_MANA.sorceress}</b>배로 보호막을 채웁니다: ${ko(manaPotion('hell', 0).name)} 하나에 <b>${manaPotion('hell', 0).mana * POTION_MANA.sorceress}</b>입니다. 보호막이 가득할 때 주우면 벨트에 들어가며, 1~4 키로 마십니다.`,
        ),
        L(
          `Each point of life it saves costs <b>${num(shieldPrice(0))}</b> mana, and <b>${num(shieldPrice(telekinesis))}</b> with Telekinesis learned to level ${telekinesis}. Items’ +skills on Telekinesis don’t count.`,
          `생명력 1을 지킬 때마다 마나가 <b>${num(shieldPrice(0))}</b> 들며, ${josa(ko('Telekinesis'), EUL_)} ${telekinesis}레벨까지 배우면 <b>${num(shieldPrice(telekinesis))}</b> 듭니다. ${ko('Telekinesis')}에 대한 아이템의 +기술은 계산되지 않습니다.`,
        ),
        L(
          `No hit costs it more than <b>${SHIELD_HIT_MOST}</b> mana, <b>${num(shieldHitMost(d2Level(telekinesis, PASSIVES.telekinesis.maxLevel)))}</b> with Telekinesis at level ${telekinesis}, however hard it lands, so it takes its share of the biggest hits for as long as your mana lasts, more mana lasting longer. Diablo II’s has no such cap.`,
          `아무리 강한 공격이어도 한 번에 마나를 <b>${SHIELD_HIT_MOST}</b>보다 많이 쓰지 않으며, ${josa(ko('Telekinesis'), EUL_)} ${telekinesis}레벨까지 배우면 <b>${num(shieldHitMost(d2Level(telekinesis, PASSIVES.telekinesis.maxLevel)))}</b>입니다. 그래서 마나가 남아 있는 동안 가장 강한 공격도 제 몫만큼 받아 내며, 마나가 많을수록 오래 버팁니다. 디아블로 II의 보호막에는 이런 상한이 없습니다.`,
        ),
        L(
          `Items’ +skills raise it past level 5, but +Lightning Skills for any class don’t: only the Sorceress’s own. However high its level, it takes no more than <b>${pct(energyShieldShare(99))}</b> of a hit, <b>${Math.round(energyShieldShare(99, true) * 1000) / 10}%</b> in Terror.`,
          `아이템의 +기술로 5레벨을 넘어 오르지만, 직업 제한이 없는 +번개 기술은 올려 주지 않습니다. 원소술사 전용만 올려 줍니다. 레벨이 아무리 높아도 피해의 <b>${pct(energyShieldShare(99))}</b>보다 많이 받지는 않으며, 공포 영역에서는 <b>${Math.round(energyShieldShare(99, true) * 1000) / 10}%</b>입니다.`,
        ),
      ],
      fireMastery: mastery(
        L('Fire', '화염'),
        'fire',
        L(`Diablo II’s raises fire damage alone, by more, and lowers no resistance.`, `디아블로 II의 것은 화염 피해만 더 많이 올리며, 저항은 낮추지 않습니다.`),
        L(`Items’ +skills raise it past level 5, +Fire Skills for any class too.`, `아이템의 +기술로 5레벨을 넘어 오르며, 직업 제한이 없는 +화염 기술도 올려 줍니다.`),
      ),
      coldMastery: mastery(
        L('Cold', '냉기'),
        'cold',
        L(
          `Diablo II’s Cold Mastery lowers cold resistance alone, by more, and adds no damage: its +% damage here follows Fire Mastery’s.`,
          `디아블로 II의 ${josa(ko('Cold Mastery'), EUN)} 냉기 저항만 더 많이 낮추고 피해는 올리지 않습니다. 여기서의 피해 +%는 ${ko('Fire Mastery')}를 따릅니다.`,
        ),
        L(
          `Items’ +skills raise it past level 5, but +Cold Skills for any class don’t: only the Sorceress’s own.`,
          `아이템의 +기술로 5레벨을 넘어 오르지만, 직업 제한이 없는 +냉기 기술은 올려 주지 않습니다. 원소술사 전용만 올려 줍니다.`,
        ),
      ),
      lightningMastery: mastery(
        L('Lightning', '번개'),
        'lightning',
        L(`Diablo II’s raises lightning damage alone, by more, and lowers no resistance.`, `디아블로 II의 것은 번개 피해만 더 많이 올리며, 저항은 낮추지 않습니다.`),
        L(
          `Items’ +skills raise it past level 5, but +Lightning Skills for any class don’t: only the Sorceress’s own.`,
          `아이템의 +기술로 5레벨을 넘어 오르지만, 직업 제한이 없는 +번개 기술은 올려 주지 않습니다. 원소술사 전용만 올려 줍니다.`,
        ),
      ),
      warmth: [
        L(
          `Diablo II’s Warmth recovers mana. Here it shortens every skill’s recharge, and refills Energy Shield’s mana faster.`,
          `디아블로 II의 ${josa(ko('Warmth'), EUN)} 마나를 회복합니다. 여기서는 모든 기술의 재사용 대기 시간을 줄이고, ${ko('Energy Shield')}의 마나를 더 빨리 채웁니다.`,
        ),
        L(
          `Its haste multiplies with Faster Cast Rate under the same cap (see <a href="@wiki/stats/#skills-and-speed">Stats</a>). +Fire Skills raise it.`,
          `빨라지는 효과는 시전 속도와 곱해지며 같은 상한을 넘지 않습니다(<a href="@wiki/stats/#skills-and-speed">수치</a> 참고). +화염 기술이 올려 줍니다.`,
        ),
      ],
      enchant: [
        L(
          `It raises every fire skill of yours: Fire Bolt, Blaze, Inferno, the Hydra, Fire Ball, Meteor and Fire Wall.`,
          `${ko('Fire Bolt')}, ${ko('Blaze')}, ${ko('Inferno')}, ${ko('Hydra')}, ${ko('Fire Ball')}, ${ko('Meteor')}, ${ko('Fire Wall')} 등 모든 화염 기술을 올립니다.`,
        ),
        L(`+Fire Skills raise it, past level 5 too.`, `+화염 기술이 올려 주며, 5레벨을 넘어서도 오릅니다.`),
        L(
          `An item that casts it (Lava Gout, Demon Limb) gives Diablo II’s Enchant alone while it lasts, for any class: its fire on each of your attacks, and none of this passive’s fire skill damage (<a href="@wiki/skill-systems/#item-skills">Skill systems</a>).`,
          `이것을 시전하는 아이템(${ko('Lava Gout')}, ${ko('Demon Limb')})은 지속되는 동안 어느 직업에게나 디아블로 II의 ${ko('Enchant')}만 줍니다. 모든 공격에 그 화염 피해를 더하며, 이 지속 효과의 화염 기술 피해 증가는 주지 않습니다(<a href="@wiki/skill-systems/#item-skills">기술 체계</a>).`,
        ),
      ],
    };
  },
};
