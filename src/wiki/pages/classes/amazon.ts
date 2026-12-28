// The Amazon's written notes (HOR-3884): her class page's overview, and "In this game" on each of her skills' and
// passives' pages, for what their generated lines can't say: how each scales, what it does differently from Diablo II
// and its exceptions. Every number is the game's own, imported or worked out by its functions.
import { TERROR_CAPS } from '../../../game/terrorCaps.ts';
import { amazon, decoyLife, GEAR_SLOW, valkyrieLife, valkyrieResist } from '../../../game/classes/amazon.ts';
import { d2Level } from '../../../game/gearHooks.ts';
import { FIRST_CARD_EXCEPTIONS, REQ_LEVELS } from '../../../game/classes/reqLevels.ts';
import { HELL_OPENING_IMMUNE } from '../../../game/upgrades.ts';
import { both, type WikiData } from '../../data.ts';
import { ELEMENTS, type Line } from '../../text.ts';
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
const I: [string, string] = ['이', '가'];
const EUL: [string, string] = ['을', '를'];
/** The first percent in a game line: "Monsters' missiles fly 70% slower." → 70. */
const percentIn = (line: string) => Number(/(\d+)%/.exec(line)?.[1] ?? 0);

// literal: src/game/classes/amazon.ts decoyInterval and decoyDuration (lines 419-420): a Decoy every 12 s at level 1,
// 1.2 s sooner a level, never sooner than 4 s; it stands 4 s, 0.6 s longer a level.
const DECOY = { every1: 12, every5: 7.2, soonest: 4, lasts1: 4, lasts5: 6.4 };
/** The Valkyrie's life and resistances at her level `l` of 8, with no Decoy learned, and what a level of Decoy adds. */
const VALK = {
  life: (l: number) => Math.round(valkyrieLife(d2Level(l, 8))),
  lifeDecoy: Math.round(valkyrieLife(1, d2Level(1, 5)) - valkyrieLife(1)),
  resist: (l: number) => valkyrieResist(d2Level(l, 8)),
  resistDecoy: valkyrieResist(1, d2Level(1, 5)) - valkyrieResist(1),
};
/** The Decoy's life as a share of yours at its level `l` of 5. */
const decoyShare = (l: number) => Math.round(decoyLife(100, d2Level(l, 5)));

export const notes: ClassNotes = {
  covers: [
    'src/game/classes/amazon.ts',
    'src/game/terrorCaps.ts',
    'src/game/classes/kit.ts',
    'src/game/classes/reqLevels.ts',
    'src/game/companions.ts',
    'src/game/strikes.ts',
    'src/game/combat.ts',
    'src/game/afflictions.ts',
    'src/game/effects.ts',
    'src/game/skills.ts',
    'src/game/upgrades.ts',
    'src/game/terror.ts',
    'src/game/enemies.ts',
    'src/game/bestiary.ts',
    'src/game/monsterMissiles.ts',
    'src/game/difficulty.ts',
    'src/game/items.ts',
    'src/game/mercs/rogue.ts',
  ],
  checked: '4c87bb0ad',

  overview(d: WikiData): Section[] {
    const c = d.classes.find((x) => x.id === 'amazon')!;
    const tree = (i: number) => ({ en: c.trees[i].en, ko: c.trees[i].ko ?? c.trees[i].en });
    const [bow, magic, spear] = [tree(0), tree(1), tree(2)];
    const passives = c.passives.length;
    const first = FIRST_CARD_EXCEPTIONS.amazon;
    return [
      {
        id: 'how-you-play',
        title: L('How you play', '플레이 방식'),
        rules: [
          L(
            `Your skills cast on their own. Your ${bow.en} shoot arrows at the nearest monsters from afar: fire, cold, magic and physical.`,
            `기술은 저절로 시전됩니다. ${josa(bow.ko, EUN)} 멀리서 가장 가까운 괴물에게 화염, 냉기, 마법, 물리 화살을 쏩니다.`,
          ),
          L(
            `Your ${spear.en} thrust at the monsters in your spear’s reach, or throw javelins of lightning and poison. A thrust casts only when a monster is in reach.`,
            `${josa(spear.ko, EUN)} 창이 닿는 괴물을 찌르거나 번개와 독의 투창을 던집니다. 찌르기 기술은 닿는 거리에 괴물이 있을 때만 시전됩니다.`,
          ),
          L(
            `Your ${magic.en} are the Valkyrie and <b>${passives}</b> passives. Critical Strike, Penetrate and Pierce raise your damage. Dodge, Avoid, Evade, Decoy and Slow Missiles keep you alive. Inner Sight makes the monsters near you take more.`,
            `${josa(magic.ko, EUN)} ${josa(ko('Valkyrie'), WA)} 지속 효과 <b>${passives}</b>개입니다. ${ko('Critical Strike')}, ${ko('Penetrate')}, ${josa(ko('Pierce'), EUN)} 피해를 올립니다. ${ko('Dodge')}, ${ko('Avoid')}, ${ko('Evade')}, ${ko('Decoy')}, ${josa(ko('Slow Missiles'), EUN)} 생존을 돕습니다. ${josa(ko('Inner Sight'), EUN)} 주위 괴물이 피해를 더 받게 합니다.`,
          ),
          L(
            `Inner Sight, Slow Missiles and Decoy are passives here: they work on their own, with no cast.`,
            `${ko('Inner Sight')}, ${ko('Slow Missiles')}, ${josa(ko('Decoy'), EUN)} 이 게임에서 지속 효과입니다. 시전 없이 저절로 작동합니다.`,
          ),
          L(
            `A volley aims one arrow or javelin at each of the nearest monsters. With fewer monsters than shots, the rest go at them again, so a lone boss takes the whole volley. Multiple Shot’s fan is the exception.`,
            `일제 사격은 가장 가까운 괴물들에게 화살이나 투창을 하나씩 겨눕니다. 괴물이 발사 수보다 적으면 남은 것이 그 괴물들에게 다시 가므로, 홀로 있는 우두머리는 일제 사격을 모두 맞습니다. ${ko('Multiple Shot')}의 부채꼴 사격은 예외입니다.`,
          ),
          L(
            `Your arrows, javelins and thrusts aim past the monsters that would take none of their damage. A thrust casts only when a monster it can hurt is in reach.`,
            `화살, 투창, 찌르기는 피해를 전혀 받지 않을 괴물을 지나쳐 겨눕니다. 찌르기는 피해를 줄 수 있는 괴물이 닿는 거리에 있을 때만 시전됩니다.`,
          ),
          L(
            `Your arrows fly as long as Diablo II’s, and Cold Arrow’s longer.`,
            `화살은 디아블로 II의 화살만큼 오래 날아가며, ${ko('Cold Arrow')}의 화살은 그보다 더 오래 날아갑니다.`,
          ),
          L(
            `Every arrow and javelin you loose can be a critical strike and can fly on with Pierce, Widowmaker’s excepted. Your poison, burning ground and Charged Strike’s bolts never critically strike.`,
            `모든 화살과 투창은 치명타가 될 수 있고 ${josa(ko('Pierce'), ['으로', '로'])} 계속 날아갈 수 있습니다(${ko('Widowmaker')} 제외). 독, 불타는 땅, ${ko('Charged Strike')}의 번개 줄기는 치명타를 내지 않습니다.`,
          ),
          L(
            `Gear’s +skills raise what your damage skills deal. How many arrows, javelins and thrusts they loose, how far they reach, how long they chill or freeze and their recharge stay those of the level you learned.`,
            `장비의 +기술은 피해 기술이 주는 피해를 올립니다. 화살, 투창, 찌르기의 수, 닿는 거리, 냉각과 빙결 시간, 재사용 대기 시간은 배운 레벨의 것 그대로입니다.`,
          ),
          L(
            `As in Diablo II, Multiple Shot’s arrows, Poison Javelin’s and Plague Javelin’s javelins, and the weapon blow of Power Strike, Charged Strike and Lightning Strike add no +% damage of their own: that physical damage is your weapon’s at every level, and gear’s +skills don’t raise it.`,
            `디아블로 II처럼 ${ko('Multiple Shot')}의 화살, ${josa(ko('Poison Javelin'), WA)} ${ko('Plague Javelin')}의 투창, ${ko('Power Strike')}, ${ko('Charged Strike')}, ${ko('Lightning Strike')}의 무기 공격은 자체 +% 피해가 없습니다. 그 물리 피해는 모든 레벨에서 무기의 피해이며, 장비의 +기술로 오르지 않습니다.`,
          ),
          L(
            `Gear’s +skills raise your passives past level 5 too. Critical Strike, Pierce, Dodge, Avoid and Evade level off as they rise. Penetrate and Inner Sight keep adding as much a level.`,
            `장비의 +기술은 지속 효과도 5레벨 너머로 올립니다. ${ko('Critical Strike')}, ${ko('Pierce')}, ${ko('Dodge')}, ${josa(ko('Avoid'), WA)} ${josa(ko('Evade'), EUN)} 오를수록 증가 폭이 줄어듭니다. ${josa(ko('Penetrate'), WA)} ${josa(ko('Inner Sight'), EUN)} 레벨마다 같은 만큼 계속 오릅니다.`,
          ),
          ...(first
            ? [
                L(
                  `${c.skills.find((x) => x.id === first)!.name.en} opens from level 1 as your first card, where Diablo II’s required level is <b>${REQ_LEVELS[first]}</b>.`,
                  `${josa(ko(c.skills.find((x) => x.id === first)!.name.en), EUN)} 첫 카드로 1레벨부터 열립니다. 디아블로 II의 요구 레벨은 <b>${REQ_LEVELS[first]}</b>입니다.`,
                ),
              ]
            : []),
        ],
      },
      {
        id: 'summons',
        title: L('The Valkyrie and the Decoy', `${ko('Valkyrie')}와 ${ko('Decoy')}`),
        rules: [
          L(
            `Monsters go for the Valkyrie as for you and strike her. She has Diablo II’s life: <b>${VALK.life(1)}</b> at level 1 and <b>${VALK.life(8)}</b> at level 8, <b>${VALK.lifeDecoy}</b> more for each level of Decoy you learned, and more in a Terror tier, as every summon’s. Gear’s +skills don’t raise it. When she falls, the skill’s next cast brings her back. With Shieldmaidens, each of the three that falls comes back on that cast while the others fight on.`,
            `괴물은 영웅처럼 ${josa(ko('Valkyrie'), EUL)} 노려 공격합니다. 발키리는 디아블로 II의 생명력을 지니며, 1레벨에서 <b>${VALK.life(1)}</b>, 8레벨에서 <b>${VALK.life(8)}</b>이고, 배운 ${ko('Decoy')} 레벨마다 <b>${VALK.lifeDecoy}</b> 더 많으며, 공포 영역 단계에서는 모든 소환수처럼 늘어납니다. 장비의 +기술은 생명력을 올리지 않습니다. 쓰러지면 기술을 다시 시전할 때 돌아옵니다. ${ko('Shieldmaidens')}에서는 셋 가운데 쓰러진 발키리가 그 시전에 돌아오고, 나머지는 계속 싸웁니다.`,
          ),
          L(`She fights near you, and appears at your side once you leave her off the screen.`, `발키리는 영웅 근처에서 싸우며, 화면 밖으로 벗어나면 영웅 옆에 나타납니다.`),
          L(
            `Her thrusts take Critical Strike’s chance, none of your other critical strike chance, Deadly Strike or Attack Rating, and Penetrate, but not your Attack Damage. Faster Cast Rate quickens them.`,
            `발키리의 찌르기는 ${ko('Critical Strike')}의 확률만 받고 다른 치명타 확률, 치명적 공격, 공격 등급은 받지 않으며, ${josa(ko('Penetrate'), EUL)} 받지만 공격 피해는 받지 않습니다. ${josa(ko('Faster Cast Rate'), I)} 찌르기를 빠르게 합니다.`,
          ),
          L(
            `Decoy’s double wears the gear you wear and appears toward the nearest monster. Normal monsters and champions that only walk up and swing, and swooping birds, turn to it while they walk at you. Like your summons, it is struck by the monsters it stands nearest to. It has half your life, 10% more of it a Diablo II level, as Diablo II’s, and is gone when that is spent.`,
            `${ko('Decoy')}의 분신은 영웅이 착용한 장비를 그대로 입고 가장 가까운 괴물 쪽에 나타납니다. 걸어와 휘두르기만 하는 일반 괴물과 정예 괴물, 그리고 덮쳐 오는 새는 영웅에게 걸어오는 동안 분신에게 갑니다. 소환수처럼 분신은 가장 가까이 있는 괴물에게 공격받습니다. 디아블로 II처럼 내 생명력의 절반에 디아블로 II 레벨마다 그 10%를 더한 생명력을 지니며, 그것이 다하면 사라집니다.`,
          ),
          L(
            `As in Diablo II, an aura from your side, your mercenary’s or your gear’s, reaches the Valkyrie and the Decoy within its radius as it reaches you: Defiance makes physical blows on them hurt less, Prayer heals them, Thorns strikes back at what hits them in melee, and Fanaticism quickens the Valkyrie’s thrusts (see <a href="@wiki/mercenaries/#desert">Mercenaries</a>). Your gear’s Heart of Wolverine raises the physical damage of the Valkyrie’s thrusts too, as Diablo II’s Wolverine Aura lifts every ally.`,
            `디아블로 II처럼 용병이나 장비의 오라는 범위 안의 ${josa(ko('Valkyrie'), WA)} 분신에게도 영웅과 똑같이 닿습니다. ${josa(ko('Defiance'), EUN)} 둘이 받는 물리 공격의 피해를 줄이고, ${josa(ko('Prayer'), EUN)} 둘을 회복시키며, ${josa(ko('Thorns'), EUN)} 둘을 근접 공격한 괴물에게 피해를 되돌리고, ${josa(ko('Fanaticism'), EUN)} ${ko('Valkyrie')}의 찌르기를 빠르게 합니다(<a href="@wiki/mercenaries/#desert">용병</a> 참고). 장비의 ${josa(ko('Heart of Wolverine'), EUN)} 디아블로 II의 울버린 오라가 모든 아군을 강화하듯 발키리 찌르기의 물리 피해를 올립니다.`,
          ),
          L(
            `As every summon’s physical blows, the Valkyrie’s thrusts take Heart of Wolverine’s damage from your gear.`,
            `모든 소환수의 물리 공격처럼, ${ko('Valkyrie')}의 찌르기도 장비에서 오는 ${ko('Heart of Wolverine')}의 피해 보너스를 받습니다.`,
          ),
        ],
      },
    ];
  },

  notes(): Record<string, Line[]> {
    const fireImmune = HELL_OPENING_IMMUNE.map((e) => ELEMENTS[e]);
    const slowMost = percentIn(amazon.passives.slowMissiles.at!(1000));
    // Each passive's chance at its top, where gear's +skills stop raising it.
    const most = (id: 'dodge' | 'avoid' | 'evade') => percentIn(amazon.passives[id].at!(1000));
    return {
      magicArrow: [
        L(`Its arrows are magic damage, multiplied by your Attack Damage.`, `화살은 마법 피해이며, 공격 피해가 곱해집니다.`),
        L(
          `Items’ Fires Magic Arrows never reach this skill or any other. As in Diablo II, they turn only your plain Attack’s arrow into a Magic Arrow at the item’s level. You shoot that arrow before your first skill, and while none of your skills is at work.`,
          `아이템의 마법 화살 발사는 이 기술에도, 다른 어떤 기술에도 적용되지 않습니다. 디아블로 II처럼 기본 공격의 화살만 아이템 레벨의 ${ko('Magic Arrow')}로 바꿉니다. 그 화살은 첫 기술을 얻기 전과, 기술이 하나도 작동하지 않는 동안에 쏩니다.`,
        ),
      ],
      fireArrow: [
        L(
          `Its burst of flame is only a sight: each arrow hits one monster, as in Diablo II. Only Pierce carries it on.`,
          `불꽃이 터지는 것은 보이기만 할 뿐입니다. 디아블로 II처럼 화살마다 괴물 하나만 맞힙니다. ${ko('Pierce')}만이 화살을 계속 날아가게 합니다.`,
        ),
        L(
          `Part of each hit is the bow’s physical shot, so a monster immune to fire still takes that part (see <a href="@wiki/damage/#elements">Damage</a>).`,
          `각 공격의 일부는 활의 물리 사격이므로, 화염 면역 괴물도 그 부분은 받습니다(<a href="@wiki/damage/#elements">피해</a> 참고).`,
        ),
        L(
          `In Hell your bow tree’s first card is Magic Arrow, not this: Hell’s first area is mostly immune to ${fireImmune.map((e) => e.en.toLowerCase()).join(' and ')}. If it is your run’s first skill all the same, a second first pick follows from your other trees.`,
          `지옥에서 활 트리의 첫 카드는 이 기술이 아니라 ${ko('Magic Arrow')}입니다. 지옥의 첫 지역은 대부분 ${fireImmune.map((e) => e.ko).join(', ')} 면역이기 때문입니다. 그래도 이 기술이 그 판의 첫 기술이면 다른 트리에서 첫 선택을 한 번 더 합니다.`,
        ),
      ],
      coldArrow: [
        L(
          `Part of each hit is the bow’s physical shot: a monster immune to cold still takes that part, but isn’t chilled.`,
          `각 공격의 일부는 활의 물리 사격입니다. 냉기 면역 괴물도 그 부분은 받지만 냉각되지는 않습니다.`,
        ),
        L(`Each arrow chills only the monster it hits.`, `화살은 맞힌 괴물만 냉각시킵니다.`),
      ],
      explodingArrow: [
        L(
          `The arrow itself deals a little fire. Its blast deals the damage, to every monster in it, and never critically strikes.`,
          `화살 자체는 약간의 화염 피해만 줍니다. 피해는 폭발이 주며, 폭발 안의 모든 괴물이 받고 치명타가 되지 않습니다.`,
        ),
        L(`Each level you learn also widens the blast.`, `배운 레벨마다 폭발 범위도 넓어집니다.`),
        L(
          `Items’ Fires Explosive Arrows never reach this skill or any other. As in Diablo II, they turn only your plain Attack’s arrow into an Exploding Arrow at the item’s level. With Fires Magic Arrows too, the Magic Arrow wins.`,
          `아이템의 폭발 화살 발사는 이 기술에도, 다른 어떤 기술에도 적용되지 않습니다. 디아블로 II처럼 기본 공격의 화살만 아이템 레벨의 ${ko('Exploding Arrow')}로 바꿉니다. 마법 화살 발사도 있으면 ${ko('Magic Arrow')}가 우선합니다.`,
        ),
      ],
      multipleShot: [
        L(
          `Its fan is aimed at the nearest monster and spreads wider the more arrows it has, so a lone monster takes only the arrows in its path.`,
          `부채꼴은 가장 가까운 괴물을 향하고 화살이 많을수록 넓게 퍼지므로, 홀로 있는 괴물은 그 앞으로 날아가는 화살만 맞습니다.`,
        ),
        L(`Each arrow stops at the first monster it hits, unless Pierce carries it on.`, `화살은 처음 맞힌 괴물에서 멈추며, ${josa(ko('Pierce'), I)} 터지면 계속 날아갑니다.`),
      ],
      guidedArrow: [
        L(
          `Each arrow turns toward its mark. If its mark dies first, it hunts the nearest other monster.`,
          `화살은 목표를 향해 방향을 틉니다. 목표가 먼저 죽으면 가장 가까운 다른 괴물을 쫓습니다.`,
        ),
        L(
          `Its arrows fly far longer than your other arrows, as Diablo II’s do. After a hit, Pierce sends one on to hunt the next monster.`,
          `디아블로 II처럼 다른 화살보다 훨씬 오래 날아갑니다. 맞힌 뒤 ${josa(ko('Pierce'), I)} 터지면 다음 괴물을 쫓아갑니다.`,
        ),
      ],
      jab: [
        L(
          `It casts only with a monster in your spear’s reach. The nearest one it can hurt takes every thrust.`,
          `창이 닿는 거리에 괴물이 있을 때만 시전됩니다. 피해를 줄 수 있는 가장 가까운 괴물이 모든 찌르기를 받습니다.`,
        ),
        L(
          `Its thrusts land within one thrust of your spear, sooner with Increased Attack Speed and a faster weapon. A thrust whose monster has died is lost.`,
          `찌르기는 창을 한 번 찌르는 동안 모두 들어가며, ${josa(ko('Increased Attack Speed'), I)} 높고 무기가 빠를수록 빨라집니다. 대상이 이미 죽은 찌르기는 사라집니다.`,
        ),
        L(
          `It passes over a monster immune to physical damage, unless your weapon adds an element it takes.`,
          `물리 면역 괴물은 건너뛰지만, 무기가 그 괴물이 받는 원소를 더하면 건너뛰지 않습니다.`,
        ),
      ],
      powerStrike: [
        L(
          `It goes for the toughest monster in reach: an act boss, then a unique, then a champion, then the nearest.`,
          `닿는 거리에서 가장 강한 괴물을 노립니다. 막 우두머리, 고유 괴물, 정예 괴물, 가장 가까운 괴물 순입니다.`,
        ),
        L(
          `As in Diablo II, the thrust is your weapon’s physical blow with the skill’s lightning added. A monster immune to lightning still takes the blow, and a critical strike doubles the blow alone.`,
          `디아블로 II처럼 찌르기는 무기의 물리 공격에 기술의 번개 피해를 더한 것입니다. 번개 면역 괴물도 무기 공격 부분은 받으며, 치명타는 그 부분만 2배로 만듭니다.`,
        ),
      ],
      poisonJavelin: [
        L(
          `The javelin’s hit is physical, its poison poison. The clouds along its flight and where it strikes poison every monster that walks in.`,
          `투창의 공격은 물리, 독은 독 피해입니다. 날아간 길과 맞힌 곳에 남는 구름은 들어오는 모든 괴물을 중독시킵니다.`,
        ),
        L(
          `Poison doesn’t add up: a new dose renews the last one, the stronger staying. Poison never critically strikes.`,
          `독은 합산되지 않습니다. 새 독이 이전 독을 갱신하며 더 강한 쪽이 남습니다. 독은 치명타를 내지 않습니다.`,
        ),
      ],
      impale: [
        L(
          `It goes for the toughest monster in reach. Its harder hit lands on uniques, super uniques and act bosses, not on champions.`,
          `닿는 거리에서 가장 강한 괴물을 노립니다. 더 강한 피해는 고유 괴물, 특수 고유 괴물, 막 우두머리에게 들어가며 정예 괴물에게는 아닙니다.`,
        ),
        L(
          `It passes over a monster immune to physical damage, unless your weapon adds an element it takes.`,
          `물리 면역 괴물은 건너뛰지만, 무기가 그 괴물이 받는 원소를 더하면 건너뛰지 않습니다.`,
        ),
        L(`As in Diablo II, it never critically strikes.`, `디아블로 II처럼 치명타를 내지 않습니다.`),
      ],
      lightningBolt: [
        L(
          `Each javelin is all lightning and passes through every monster in its line, but flies a shorter way than your arrows.`,
          `투창은 모두 번개 피해이며 일직선 위의 모든 괴물을 뚫고 지나가지만, 화살보다 짧게 날아갑니다.`,
        ),
      ],
      valkyrie: [
        L(
          `Each level you learn also quickens her thrusts. Gear’s +skills raise her damage, her resistances and her Lure’s reach, not her speed.`,
          `배운 레벨마다 발키리의 찌르기도 빨라집니다. 장비의 +기술은 피해, 저항, ${ko('Lure')}의 범위만 올리고, 속도는 올리지 않습니다.`,
        ),
        L(`Her Lure never moves an act boss.`, `${josa(ko('Lure'), EUN)} 막 우두머리를 끌어당기지 않습니다.`),
        L(
          `She has Diablo II’s Valkyrie’s resistances: <b>+${VALK.resist(1)}%</b> at level 1 and <b>+${VALK.resist(8)}%</b> at level 8, <b>+${VALK.resistDecoy}%</b> more for each level of Decoy you learned, at most <b>+${valkyrieResist(99)}%</b>. Unlike Diablo II, she lends them to you too while you hold her, to fire, cold, lightning and poison.`,
          `${josa(ko('Valkyrie'), EUN)} 디아블로 II 발키리의 저항을 지니며, 1레벨에서 <b>+${VALK.resist(1)}%</b>, 8레벨에서 <b>+${VALK.resist(8)}%</b>이고, 배운 ${ko('Decoy')} 레벨마다 <b>+${VALK.resistDecoy}%</b> 더 오르며, 최대 <b>+${valkyrieResist(99)}%</b>입니다. 디아블로 II와 달리 발키리를 가진 동안 이 화염, 냉기, 번개, 독 저항을 영웅에게도 빌려줍니다.`,
        ),
        L(
          `An item’s Valkyrie (Peace) brings one back only when none of yours stands, so it never sends yours away.`,
          `아이템의 ${ko('Valkyrie')}(${ko('Peace')})는 영웅의 발키리가 하나도 없을 때만 불러오므로, 영웅의 발키리를 돌려보내지 않습니다.`,
        ),
        L(
          `This skill’s tree has no early skill, so when a level-up offers the Valkyrie in place of a skill you hold, she can take the place of an early skill of any tree.`,
          `이 트리에는 초반 기술이 없으므로, 레벨 업에서 가진 기술 대신 ${josa(ko('Valkyrie'), EUL)} 제안할 때 어느 트리의 초반 기술과도 바꿀 수 있습니다.`,
        ),
      ],
      iceArrow: [
        L(
          `What it freezes stands where it was struck and can’t attack. Champions, uniques and act bosses stay frozen less long, and a monster immune to cold not at all.`,
          `빙결된 괴물은 맞은 자리에 서서 공격하지 못합니다. 정예 괴물, 고유 괴물, 막 우두머리는 더 짧게 빙결되고, 냉기 면역 괴물은 빙결되지 않습니다.`,
        ),
        L(
          `Like every other freeze, it can’t freeze an act boss again until he has stood free a while (see <a href="@wiki/damage/#on-monsters">Damage</a>). As the freeze ends, a chill follows.`,
          `다른 모든 빙결처럼, 막 우두머리는 잠시 풀려 있어야 다시 빙결시킬 수 있습니다(<a href="@wiki/damage/#on-monsters">피해</a> 참고). 빙결이 풀리면 냉각이 이어집니다.`,
        ),
      ],
      strafe: [
        L(
          `Its arrows leave one after another, each at one of the monsters around you, so a lone boss takes them all.`,
          `화살이 하나씩 차례로 주위 괴물에게 날아가므로, 홀로 있는 우두머리는 모두 맞습니다.`,
        ),
      ],
      fend: [
        L(
          `It reaches a little farther than your other thrusts. A thrust whose monster has fallen or left goes to one in reach not yet struck.`,
          `다른 찌르기보다 조금 더 멀리 닿습니다. 대상이 쓰러지거나 벗어난 찌르기는 아직 맞지 않은 닿는 거리의 괴물에게 갑니다.`,
        ),
      ],
      chargedStrike: [
        L(
          `It goes for the toughest monster in reach. Its bolts crackle out of that monster and strike it too, then each flies on into one more.`,
          `닿는 거리에서 가장 강한 괴물을 노립니다. 번개 줄기는 그 괴물에게서 터져 나와 그 괴물도 맞히고, 각각 괴물 하나를 더 맞힙니다.`,
        ),
        L(
          `The thrust is your weapon’s physical blow with lightning added, as Power Strike’s. Its bolts are lightning alone, so a monster immune to lightning takes only the blow.`,
          `찌르기는 ${ko('Power Strike')}처럼 무기의 물리 공격에 번개 피해를 더한 것입니다. 번개 줄기는 번개 피해뿐이므로 번개 면역 괴물은 무기 공격 부분만 받습니다.`,
        ),
        L(
          `Only the thrust’s weapon blow can be a critical strike. Pierce doesn’t carry its bolts.`,
          `치명타는 찌르기의 무기 공격 부분만 낼 수 있습니다. 번개 줄기에는 ${josa(ko('Pierce'), I)} 적용되지 않습니다.`,
        ),
      ],
      lightningStrike: [
        L(
          `Its lightning jumps from the monster struck to the nearest one it hasn’t struck, then back and forth among those it has. A monster alone takes only the thrust.`,
          `번개는 맞은 괴물에서 아직 맞지 않은 가장 가까운 괴물로 뛰고, 그다음 이미 맞힌 괴물들 사이를 오갑니다. 홀로 있는 괴물은 찌르기만 받습니다.`,
        ),
        L(
          `The thrust is your weapon’s physical blow with lightning added, as Power Strike’s. Its chain is lightning alone, so a monster immune to lightning takes only the blow.`,
          `찌르기는 ${ko('Power Strike')}처럼 무기의 물리 공격에 번개 피해를 더한 것입니다. 연쇄 번개는 번개 피해뿐이므로 번개 면역 괴물은 무기 공격 부분만 받습니다.`,
        ),
      ],
      plagueJavelin: [
        L(
          `Where a javelin strikes, or comes down, poison spreads out in a ring, reaching each monster as it passes, and a smaller cloud stays a moment.`,
          `투창이 맞거나 떨어진 곳에서 독이 고리처럼 퍼져 지나가는 괴물마다 닿고, 더 작은 구름이 잠시 남습니다.`,
        ),
        L(`The javelin’s own hit is physical. Its poison doesn’t add up with another dose.`, `투창 자체의 공격은 물리 피해입니다. 독은 다른 독과 합산되지 않습니다.`),
      ],
      lightningFury: [
        L(
          `Where a javelin hits, it splits into lightning on the monsters around; only the javelin can be a critical strike. With Pierce it flies on and splits again at the next.`,
          `투창이 맞힌 곳에서 주위 괴물에게 번개로 갈라지며, 투창만 치명타가 될 수 있습니다. ${josa(ko('Pierce'), I)} 터지면 계속 날아가 다음 괴물에서 다시 갈라집니다.`,
        ),
      ],
      freezingArrow: [
        L(
          `Its burst chills every monster in it: it doesn’t freeze them solid. Champions and bosses are chilled as long, a monster immune to cold not at all.`,
          `폭발은 안의 모든 괴물을 냉각시키며 빙결시키지는 않습니다. 정예 괴물과 우두머리도 같은 시간 냉각되고, 냉기 면역 괴물은 냉각되지 않습니다.`,
        ),
      ],
      immolationArrow: [
        L(
          `Its blast is as wide as a maxed Exploding Arrow’s. The ground it leaves burning hurts every monster in it and never critically strikes.`,
          `폭발 범위는 최대 레벨 ${ko('Exploding Arrow')}만큼 넓습니다. 남기는 불타는 땅은 그 위의 모든 괴물에게 피해를 주며 치명타를 내지 않습니다.`,
        ),
      ],
      seekerArrow: [
        L(
          `Unlike Guided Arrow’s, its arrows never fly on with Pierce: each stops at the last monster it hunts through, as Diablo II’s guided arrow never pierces.`,
          `${josa(ko('Guided Arrow'), WA)} 달리, 디아블로 II의 유도 화살처럼 ${josa(ko('Pierce'), I)} 적용되지 않아 화살은 쫓아가는 마지막 괴물에서 멈춥니다.`,
        ),
        L(
          `D2 has no skill above Guided Arrow: this one takes the name of Widowmaker, the unique bow that grants it.`,
          `디아블로 II에는 ${ko('Guided Arrow')} 위의 기술이 없어, 이 기술은 그 기술을 주는 고유 활 ${ko('Widowmaker')}의 이름을 씁니다.`,
        ),
      ],

      criticalStrike: [
        L(
          `Its chance adds to what Dexterity and Attack Rating give (see <a href="@wiki/damage/#your-damage">Damage</a>). It works on every hit of yours that can critically strike, whatever its element.`,
          `확률은 민첩과 공격 등급이 주는 확률에 더해집니다(<a href="@wiki/damage/#your-damage">피해</a> 참고). 치명타를 낼 수 있는 모든 공격에 원소와 상관없이 적용됩니다.`,
        ),
        L(
          `As in Diablo II, a critical strike doubles a hit’s physical damage alone. Your arrows and javelins count as your weapon’s physical damage whatever their element, but Fire Arrow’s and Cold Arrow’s, whose bow shot alone doubles, and Power Strike’s, Charged Strike’s and Lightning Strike’s thrusts, whose weapon blow alone doubles; what spreads from them doesn’t. It is the Valkyrie’s only critical strike chance.`,
          `디아블로 II처럼 치명타는 공격의 물리 피해만 2배로 만듭니다. 화살과 투창 자체는 원소와 관계없이 무기의 물리 피해로 계산되지만, ${josa(ko('Fire Arrow'), WA)} ${ko('Cold Arrow')}는 활 사격 부분만, ${ko('Power Strike')}, ${ko('Charged Strike')}, ${ko('Lightning Strike')}의 찌르기는 무기 공격 부분만 2배가 되고, 거기서 퍼지는 피해는 계산되지 않습니다. ${josa(ko('Valkyrie'), EUN)} 이 확률만 씁니다.`,
        ),
      ],
      penetrate: [
        L(
          `It raises every element you deal, poison and burning ground too, and the Valkyrie’s thrusts.`,
          `독과 불타는 땅을 포함해 아마존이 주는 모든 원소의 피해와 ${ko('Valkyrie')}의 찌르기를 올립니다.`,
        ),
        L(
          `On physical damage it adds into one bonus with Strength, Dexterity and items’ +% Damage. On your other elements it multiplies them.`,
          `물리 피해에서는 힘, 민첩, 아이템의 +% 피해와 하나의 보너스로 합산됩니다. 다른 원소에서는 곱해집니다.`,
        ),
      ],
      pierce: [
        L(
          `Each time an arrow or javelin would stop at a monster, it rolls the chance again, so a lucky one passes through several.`,
          `화살이나 투창이 괴물에서 멈출 때마다 확률을 다시 굴리므로, 운이 좋으면 여러 괴물을 뚫습니다.`,
        ),
        L(`It never carries Widowmaker’s arrows, nor Charged Strike’s bolts.`, `${ko('Widowmaker')}의 화살과 ${ko('Charged Strike')}의 번개 줄기에는 적용되지 않습니다.`),
      ],
      dodge: [
        L(
          `You attack on the run: while your attack or cast plays you count as attacking, so Dodge rolls against blows. Between attacks it rolls while you stand still, and Evade rolls instead while you move.`,
          `아마존은 달리면서 공격합니다. 공격이나 시전 동작 중에는 공격 중으로 치므로 ${josa(ko('Dodge'), I)} 근접 공격에 굴려집니다. 공격 사이에는 가만히 서 있을 때 굴려지고, 움직이는 동안에는 대신 ${josa(ko('Evade'), I)} 굴려집니다.`,
        ),
        L(
          `Only one of Dodge, Avoid and Evade rolls for a hit, as in Diablo II: their chances never add up.`,
          `디아블로 II처럼 한 공격에는 ${ko('Dodge')}, ${ko('Avoid')}, ${ko('Evade')} 중 하나만 굴려지며, 확률은 합산되지 않습니다.`,
        ),
        L(`Never more than <b>${most('dodge')}%</b>, however high gear’s +skills take it, and <b>${TERROR_CAPS.dodge}%</b> in Terror.`, `장비의 +기술로 아무리 올려도 <b>${most('dodge')}%</b>를 넘지 않으며, 공포 영역에서는 <b>${TERROR_CAPS.dodge}%</b>입니다.`),
      ],
      avoid: [
        L(
          `It rolls once for each missile as it reaches you, while your attack or cast plays or you stand still. A missile you avoid flies on past you.`,
          `공격이나 시전 동작 중이거나 가만히 서 있을 때, 투사체가 닿을 때마다 한 번 굴립니다. 피한 투사체는 그대로 지나갑니다.`,
        ),
        L(`Never more than <b>${most('avoid')}%</b>, however high gear’s +skills take it, and <b>${TERROR_CAPS.avoid}%</b> in Terror.`, `장비의 +기술로 아무리 올려도 <b>${most('avoid')}%</b>를 넘지 않으며, 공포 영역에서는 <b>${TERROR_CAPS.avoid}%</b>입니다.`),
      ],
      evade: [
        L(
          `It rolls while you move between attacks, against blows and missiles alike. While your attack or cast plays, Dodge and Avoid roll instead.`,
          `공격 사이에 움직이는 동안 근접 공격과 투사체 모두에 굴립니다. 공격이나 시전 동작 중에는 대신 ${josa(ko('Dodge'), WA)} ${josa(ko('Avoid'), I)} 굴려집니다.`,
        ),
        L(`Never more than <b>${most('evade')}%</b>, however high gear’s +skills take it, and <b>${TERROR_CAPS.dodge}%</b> in Terror.`, `장비의 +기술로 아무리 올려도 <b>${most('evade')}%</b>를 넘지 않으며, 공포 영역에서는 <b>${TERROR_CAPS.dodge}%</b>입니다.`),
      ],
      dopplezon: [
        L(
          `A double appears every <b>${DECOY.every1}</b> seconds at level 1 and every <b>${DECOY.every5}</b> at level 5, never sooner than every <b>${DECOY.soonest}</b>. It stands <b>${DECOY.lasts1}</b> seconds at level 1, <b>${DECOY.lasts5}</b> at level 5.`,
          `분신은 1레벨에서 <b>${DECOY.every1}</b>초마다, 5레벨에서 <b>${DECOY.every5}</b>초마다 나타나며, <b>${DECOY.soonest}</b>초보다 자주 나타나지 않습니다. 1레벨에서 <b>${DECOY.lasts1}</b>초, 5레벨에서 <b>${DECOY.lasts5}</b>초 동안 서 있습니다.`,
        ),
        L(
          `As Diablo II’s, the double is a copy of you as you’re drawn, in the gear you wear, and changes with it if you swap while it stands.`,
          `디아블로 II처럼 분신은 착용한 장비까지 그려진 영웅의 모습 그대로이며, 서 있는 동안 장비를 바꾸면 분신도 바뀝니다.`,
        ),
        L(
          `Only normal monsters and champions that just walk up and swing, and swooping birds, are drawn to it, never uniques, act bosses or monsters that shoot, cast, charge, leap or breathe.`,
          `걸어와 휘두르기만 하는 일반 괴물과 정예 괴물, 그리고 덮쳐 오는 새만 분신에게 끌려가며, 고유 괴물, 막 우두머리, 쏘거나 시전하거나 돌진하거나 도약하거나 숨을 내뿜는 괴물은 끌려가지 않습니다.`,
        ),
        L(
          `Monsters strike it: the ones drawn to it, and most others that stand nearer to it than to you, never an act boss. Their missiles strike it too. It has <b>${decoyShare(1)}%</b> of your life at level 1 and <b>${decoyShare(5)}%</b> at level 5, and is gone when that is spent.`,
          `괴물은 분신을 공격합니다. 끌려간 괴물과, 영웅보다 분신에 더 가까이 있는 대부분의 괴물이 공격하며, 막 우두머리는 공격하지 않습니다. 그 투사체도 분신을 맞힙니다. 분신의 생명력은 1레벨에서 내 생명력의 <b>${decoyShare(1)}%</b>, 5레벨에서 <b>${decoyShare(5)}%</b>이며, 그것이 다하면 사라집니다.`,
        ),
      ],
      innerSight: [
        L(
          `It works on every monster near you, as far as Diablo II’s, the same at every level as Conviction’s, bosses and Possessed champions too. It adds to other curses that make a monster take more.`,
          `우두머리를 포함한 주위 모든 괴물에게 적용되며, 범위는 디아블로 II처럼 모든 레벨에서 ${ko('Conviction')}과 같습니다. ${ko('Possessed')} 정예 괴물에게도 적용됩니다. 괴물이 피해를 더 받게 하는 다른 저주와 합산됩니다.`,
        ),
        L(
          `A Rogue Scout mercenary’s Inner Sight and yours don’t add up: the stronger holds.`,
          `${ko('Rogue Scout')} 용병의 ${josa(ko('Inner Sight'), WA)} 아마존의 것은 합산되지 않고 더 강한 쪽이 적용됩니다.`,
        ),
      ],
      slowMissiles: [
        L(
          `Each monster missile slows once, as it’s fired, and keeps its range. A lightning bolt drawn whole the moment it’s fired, as a monster’s Lightning is, isn’t slowed.`,
          `괴물의 투사체는 발사될 때 한 번 느려지며 사거리는 유지됩니다. 괴물의 번개처럼 발사되는 순간 한 번에 그려지는 번개 줄기는 느려지지 않습니다.`,
        ),
        L(`Gear’s +skills take it past level 5, up to <b>${slowMost}%</b> slower.`, `장비의 +기술로 5레벨을 넘어 최대 <b>${slowMost}%</b>까지 느려집니다.`),
        L(
          `From an item (Peace, Sanctuary) at a level above yours, they fly Diablo II’s <b>${Math.round(GEAR_SLOW * 100)}%</b> slower whatever its level, or as slow as yours makes them where that is slower. When the item comes off, the monsters it already reached keep their missiles slowed to its end.`,
          `아이템(${ko('Peace')}, ${ko('Sanctuary')})이 내 레벨보다 높은 레벨로 주면 레벨과 관계없이 디아블로 II처럼 <b>${Math.round(GEAR_SLOW * 100)}%</b> 느려지며, 내 것이 더 느리게 하면 내 것만큼 느려집니다. 아이템을 벗으면, 이미 걸린 괴물은 그 효과가 끝날 때까지 투사체가 느린 채로 남습니다.`,
        ),
      ],
    };
  },
};
