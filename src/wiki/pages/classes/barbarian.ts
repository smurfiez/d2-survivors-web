// The Barbarian's written notes (HOR-3884): his class page's overview, and "In this game" on each of his skills' and
// passives' pages, for what their generated lines can't say: how each scales, what it does differently from Diablo II
// and its exceptions. Every number is the game's own, imported or worked out by its functions.
import { barbarian, FRENZY_STACKS, GEAR_WARCRY_TIME, gearTaunt, inTrouble, ironSkinDefense } from '../../../game/classes/barbarian.ts';
import { FIRST_CARD_EXCEPTIONS, REQ_LEVELS } from '../../../game/classes/reqLevels.ts';
import { BLUNT_FLOOR } from '../../../game/afflictions.ts';
import type { Player, World } from '../../../game/types.ts';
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
const I: [string, string] = ['이', '가'];
/** The percents in a game line, in order: "+50% movement speed, up to +43%" → [50, 43]. */
const percentsIn = (line: string) => [...line.matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
const pct = (x: number) => Math.round(x * 100);
/** An item's warcry's length (HOR-5845): its seconds at level 1 and what each level adds, as "<b>30</b> seconds and <b>10</b>". */
const itemTime = (time: (d2: number) => number) => ({ first: time(1), per: Math.round((time(2) - time(1)) * 10) / 10 });

/** The physical damage his Strength gives at character level `level` (his class's setUp keeps it), as a share. */
function strengthAt(level: number) {
  const player = { cls: 'barbarian', level, mastery: { physical: 0 }, strDamage: 0 } as unknown as Player;
  barbarian.setUp!({ player } as unknown as World);
  return player.strDamage ?? 0;
}

/** Howl's trouble (barbarian.ts inTrouble): the share of his life under which he's in it, and the share lost lately that puts him in it. */
function trouble() {
  const at = (life: number, hurt: number) => inTrouble({ player: { life, maxLife: 1000 } } as unknown as World, { hurt });
  let low = 0;
  while (low < 1000 && at(low, 0)) low++;
  let lost = 0;
  while (lost < 1000 && !at(1000, lost)) lost++;
  return { low: low / 1000, lost: lost / 1000 };
}

// literal: src/game/classes/barbarian.ts frenzy cooldown (line 2235): each stack makes his swings come 10% more often.
const FRENZY_QUICKEN = 0.1;
// literal: src/game/classes/barbarian.ts MAX_POTIONS (line 308): Find Potion leaves none while 4 potions lie in view.
const MAX_POTIONS = 4;

export const notes: ClassNotes = {
  covers: [
    'src/game/classes/barbarian.ts',
    'src/game/classes/kit.ts',
    'src/game/classes/reqLevels.ts',
    'src/game/strikes.ts',
    'src/game/combat.ts',
    'src/game/afflictions.ts',
    'src/game/items.ts',
    'src/game/life.ts',
    'src/game/skills.ts',
    'src/game/upgrades.ts',
    'src/game/terror.ts',
    'src/game/enemies.ts',
    'src/game/frw.ts',
    'src/game/pickups.ts',
    'src/game/classes/upkeep.ts',
  ],
  checked: '4c87bb0ad',

  overview(d: WikiData): Section[] {
    const c = d.classes.find((x) => x.id === 'barbarian')!;
    const tree = (i: number) => ({ en: c.trees[i].en, ko: c.trees[i].ko ?? c.trees[i].en });
    const [combat, masteries, warcries] = [tree(0), tree(1), tree(2)];
    const first = FIRST_CARD_EXCEPTIONS.barbarian;
    const firstName = first ? c.skills.find((x) => x.id === first)!.name.en : '';
    const strength1 = pct(strengthAt(1));
    const strengthStep = pct(strengthAt(2) - strengthAt(1));
    return [
      {
        id: 'how-you-play',
        title: L('How you play', '플레이 방식'),
        rules: [
          L(
            `Your skills cast on their own. Your ${combat.en} are blows at what’s in reach, thrown axes, and Leap and Whirlwind, which carry you into the horde.`,
            `기술은 저절로 시전됩니다. ${josa(combat.ko, EUN)} 닿는 괴물을 치는 공격, 던지는 도끼, 그리고 무리 속으로 뛰어드는 ${josa(ko('Leap'), WA)} ${ko('Whirlwind')}입니다.`,
          ),
          L(
            `Your ${masteries.en} are passives. Your ${warcries.en} scare, stun and curse the monsters around you, guard you and raise your life, and hold Find Potion and Find Item.`,
            `${josa(masteries.ko, EUN)} 지속 효과입니다. ${josa(warcries.ko, EUN)} 주위 괴물을 겁주고, 기절시키고, 저주하며, 영웅을 보호하고 생명력을 올립니다. ${josa(ko('Find Potion'), WA)} ${ko('Find Item')}도 여기에 있습니다.`,
          ),
          L(
            `Your single blows go for the toughest monster in reach: an act boss, then a unique, then a champion, then the nearest. They pass over monsters that would take none of their damage, and cast only when one they can hurt is in reach.`,
            `단일 공격은 닿는 거리에서 가장 강한 괴물을 노립니다. 막 우두머리, 고유 괴물, 정예 괴물, 가장 가까운 괴물 순입니다. 피해를 전혀 받지 않을 괴물은 건너뛰며, 피해를 줄 수 있는 괴물이 닿는 거리에 있을 때만 시전됩니다.`,
          ),
          L(
            `Your physical damage rises with your level: <b>+${strength1}%</b> at level 1 and <b>${strengthStep}%</b> more each level. It stands for the Strength Diablo II’s Barbarian puts points in, and counts with your weapon as Strength does.`,
            `물리 피해가 레벨에 따라 오릅니다. 1레벨에 <b>+${strength1}%</b>, 레벨마다 <b>${strengthStep}%</b>씩 더 오릅니다. 디아블로 II의 야만용사가 능력치를 투자하는 힘을 대신하며, 힘처럼 무기에 따라 적용됩니다.`,
          ),
          L(
            `As in Diablo II you can hold a second one-handed weapon in your shield’s place, and each hand strikes with its own weapon’s damage, elements, leech, Crushing Blow, Deadly Strike and the rest. Double Swing and Frenzy swing right then left, Double Throw and Lacerator throw from both hands, and each of Whirlwind’s hits strikes with both. Your other blows are the right hand’s.`,
            `디아블로 II처럼 방패 대신 두 번째 한손 무기를 들 수 있으며, 각 손은 그 무기의 피해, 원소 피해, 생명력 훔치기, 강타, 치명적 공격 등으로 공격합니다. ${josa(ko('Double Swing'), WA)} ${josa(ko('Frenzy'), EUN)} 오른손, 왼손 순으로 휘두르고, ${josa(ko('Double Throw'), WA)} ${josa(ko('Lacerator'), EUN)} 양손으로 던지며, ${ko('Whirlwind')}의 공격은 매번 양손으로 합니다. 다른 공격은 오른손 무기로 합니다.`,
          ),
          L(
            `Unlike Diablo II, Double Swing, Frenzy and Double Throw work with one weapon or none: then every blow is the right hand’s.`,
            `디아블로 II와 달리 ${ko('Double Swing')}, ${josa(ko('Frenzy'), WA)} ${josa(ko('Double Throw'), EUN)} 무기가 하나거나 없어도 작동합니다. 이때 모든 공격은 오른손으로 합니다.`,
          ),
          L(
            `Leap, Leap Attack and Whirlwind go where you steer, never back into the horde you’re leaving. Standing, Leap comes down in the thickest pack near you, and Leap Attack and Whirlwind go at a unique or an act boss near you, else into the thickest pack. Steering off lets go of you at once. With two of them held, each takes its turn.`,
            `${ko('Leap')}, ${josa(ko('Leap Attack'), WA)} ${josa(ko('Whirlwind'), EUN)} 조종하는 방향으로 가며, 떠나는 무리 쪽으로 되돌아가지 않습니다. 서 있으면 ${josa(ko('Leap'), EUN)} 근처에서 가장 빽빽한 무리에 내려앉고, ${josa(ko('Leap Attack'), WA)} ${josa(ko('Whirlwind'), EUN)} 근처의 고유 괴물이나 막 우두머리에게, 없으면 가장 빽빽한 무리로 갑니다. 다른 방향으로 조종하면 곧바로 멈춥니다. 둘 이상을 가지면 차례로 번갈아 씁니다.`,
          ),
          L(
            `Gear’s +skills raise what your damage skills deal, not their reach, length or recharge. Your warcries that deal no damage of their own are cast at the raised level: +skills make them last longer, reach farther and hit harder.`,
            `장비의 +기술은 피해 기술의 피해를 올리며, 범위, 지속 시간, 재사용 대기 시간은 올리지 않습니다. 자체 피해가 없는 함성은 올라간 레벨로 시전되므로, +기술로 더 오래, 더 멀리, 더 강하게 작용합니다.`,
          ),
          L(
            `As in Diablo II, Double Swing, Stun and Double Throw add no +% damage of their own: their physical damage is your weapon’s at every level, and gear’s +skills don’t raise it.`,
            `디아블로 II처럼 ${ko('Double Swing')}, ${ko('Stun')}, ${josa(ko('Double Throw'), EUN)} 자체 +% 피해가 없습니다. 물리 피해는 모든 레벨에서 무기의 피해이며, 장비의 +기술로 오르지 않습니다.`,
          ),
          ...(first
            ? [
                L(
                  `${firstName} opens from level 1 as your first card, where Diablo II’s required level is <b>${REQ_LEVELS[first]}</b>.`,
                  `${josa(ko(firstName), EUN)} 첫 카드로 1레벨부터 열립니다. 디아블로 II의 요구 레벨은 <b>${REQ_LEVELS[first]}</b>입니다.`,
                ),
              ]
            : []),
        ],
      },
      {
        id: 'masteries',
        title: L('Weapon masteries', '무기 숙련'),
        rules: [
          L(
            `Axe, Sword, Mace, Pole Arm and Spear Mastery each count only while you strike with its kind of weapon, as in Diablo II. With no weapon, your blows count as your starting Hand Axe’s. Their damage, and Throwing Mastery’s, is Diablo II’s: +28% and 5% more a Diablo II level, a card level worth 4 and each +skill 2.5.`,
            `${ko('Axe Mastery')}, ${ko('Sword Mastery')}, ${ko('Mace Mastery')}, ${josa(ko('Pole Arm Mastery'), WA)} ${josa(ko('Spear Mastery'), EUN)} 디아블로 II처럼 그 종류의 무기로 공격할 때만 적용됩니다. 무기가 없으면 시작 무기인 ${ko('Hand Axe')}로 칩니다. 이들과 ${ko('Throwing Mastery')}의 피해는 디아블로 II와 같습니다. +28%에 디아블로 II 레벨마다 5%가 더해지며, 카드 1레벨은 4레벨, +기술 하나는 2.5레벨에 해당합니다.`,
          ),
          L(
            `A run’s first cards offer the mastery of the weapon you start with. When you hold a weapon none of your masteries is for, a level-up can offer its mastery in place of your highest one, at that one’s level.`,
            `판의 첫 카드는 시작 무기의 숙련을 제안합니다. 가진 숙련에 맞지 않는 무기를 들면, 레벨 업에서 가장 높은 숙련 대신 그 무기의 숙련을 같은 레벨로 제안할 수 있습니다.`,
          ),
        ],
      },
      {
        id: 'warcries',
        title: L('Warcries', ko('Warcries')),
        rules: [
          L(
            `A frightened monster runs from what scared it and doesn’t attack. Champions and uniques flee less long. Act bosses, Uber Tristram’s Prime Evils and the Diablo Clone never flee, as in Diablo II.`,
            `겁먹은 괴물은 겁준 것에게서 달아나며 공격하지 않습니다. 정예 괴물과 고유 괴물은 더 짧게 달아납니다. 막 우두머리, 우버 트리스트럼의 대악마, 디아블로 클론은 디아블로 II처럼 달아나지 않습니다.`,
          ),
          L(
            `A stunned monster stands where it was struck and doesn’t attack. Champions, uniques and act bosses stay stunned less long.`,
            `기절한 괴물은 맞은 자리에 서서 공격하지 않습니다. 정예 괴물, 고유 괴물, 막 우두머리는 더 짧게 기절합니다.`,
          ),
          L(
            `Shout and Battle Orders (or Battle Command) each hold a place of their own, so both stand at once: Shout’s Defense and Battle Orders’ life and mana.`,
            `${josa(ko('Shout'), WA)} ${ko('Battle Orders')}(또는 ${ko('Battle Command')})는 각자 자리를 가지므로 함께 유지됩니다. ${ko('Shout')}의 방어력과 ${ko('Battle Orders')}의 생명력과 마나입니다.`,
          ),
          L(
            `Shout’s Defense makes monsters’ blows and arrows miss more (see <a href="@wiki/stats/#defense">Stats</a>). Battle Orders gives no Defense, as in Diablo II.`,
            `${ko('Shout')}의 방어력은 괴물의 공격과 화살을 더 자주 빗나가게 합니다(<a href="@wiki/stats/#defense">수치</a> 참고). ${ko('Battle Orders')}는 디아블로 II처럼 방어력을 주지 않습니다.`,
          ),
        ],
      },
    ];
  },

  notes(): Record<string, Line[]> {
    const { low, lost } = trouble();
    const masteryCrit = percentsIn(barbarian.passives.axeMastery.at!(1000))[1];
    const throwPierce = percentsIn(barbarian.passives.throwingMastery.at!(1000))[1];
    const staminaMost = percentsIn(barbarian.passives.increasedStamina.at!(1000))[0];
    const resistMost = percentsIn(barbarian.passives.naturalResistance.at!(1000))[0];
    const speedMost = percentsIn(barbarian.passives.increasedSpeed.at!(1000))[0];
    const [skin1, skin5] = [ironSkinDefense(1), ironSkinDefense(5)].map((x) => Math.round(x));
    /** The life an item's "+N to Battle Orders" line gives at its level `l`, as its line reads it. */
    const ordersLife = (l: number) => percentsIn(barbarian.skills.battleOrders.lineDescribe!(l))[0];
    const mastery = [
      L(
        `It counts only while you strike with its kind of weapon. Then its damage raises all of your physical damage, Leap’s too.`,
        `그 종류의 무기로 공격할 때만 적용됩니다. 그때 피해 증가는 ${ko('Leap')}를 포함한 모든 물리 피해를 올립니다.`,
      ),
      L(
        `Gear’s +skills raise it past level 5: its damage by as much each +skill, with no top, its critical strike chance levelling off by <b>${masteryCrit}%</b>.`,
        `장비의 +기술로 5레벨을 넘어 오릅니다. 피해는 +기술마다 같은 만큼 한도 없이 오르고, 치명타 확률은 <b>${masteryCrit}%</b>에서 멈춥니다.`,
      ),
    ];
    const toughest = L(
      `It goes for the toughest monster in reach. It passes over one immune to physical damage, unless your weapon adds an element it takes.`,
      `닿는 거리에서 가장 강한 괴물을 노립니다. 물리 면역 괴물은 건너뛰지만, 무기가 그 괴물이 받는 원소를 더하면 건너뛰지 않습니다.`,
    );
    const knock = L(
      `It knocks its monster back. Bosses barely budge, act bosses not at all.`,
      `괴물을 밀쳐냅니다. 우두머리는 거의 밀리지 않고 막 우두머리는 전혀 밀리지 않습니다.`,
    );
    const raised = L(
      `It deals no damage of its own, so gear’s +skills raise its reach, length and strength.`,
      `자체 피해가 없으므로 장비의 +기술이 범위, 지속 시간, 효과를 올립니다.`,
    );
    const slain = L(
      `It works on every monster slain, whoever slays it, but not on Baal’s summons nor a monster laid to rest by items.`,
      `누가 처치하든 처치된 모든 괴물에게 적용되지만, 바알이 소환한 괴물과 아이템으로 안식에 든 괴물은 제외됩니다.`,
    );
    return {
      doubleSwing: [
        L(
          `Its first blow strikes the toughest monster in reach, its second another one, or the same again if it’s a unique or an act boss.`,
          `첫 공격은 닿는 거리에서 가장 강한 괴물을, 두 번째 공격은 다른 괴물을 칩니다. 고유 괴물이나 막 우두머리면 같은 괴물을 다시 칩니다.`,
        ),
        L(
          `Unlike Diablo II, each blow also cuts the other monsters in reach on that side of you for a share of it. It throws nothing back.`,
          `디아블로 II와 달리 공격마다 그쪽의 닿는 다른 괴물도 일부 피해로 벱니다. 밀쳐내지는 않습니다.`,
        ),
      ],
      bash: [toughest, knock],
      stun: [
        L(
          `It goes for the toughest monster in reach, and among those as tough, one not stunned yet, so it works through a pack. It passes over one immune to physical damage, unless your weapon adds an element it takes.`,
          `닿는 거리에서 가장 강한 괴물을 노리며, 강한 정도가 같으면 아직 기절하지 않은 괴물을 노리므로 무리를 차례로 기절시킵니다. 물리 면역 괴물은 건너뛰지만, 무기가 그 괴물이 받는 원소를 더하면 건너뛰지 않습니다.`,
        ),
        L(`Its length is the level you learned. Gear’s +skills raise its damage only.`, `기절 시간은 배운 레벨의 것입니다. 장비의 +기술은 피해만 올립니다.`),
      ],
      leap: [
        L(
          `Standing, you leap into the middle of the thickest pack near you. Running, you leap along your way, just short of the first monster in it. You leap only with monsters near: it isn’t a way to travel.`,
          `서 있으면 근처에서 가장 빽빽한 무리 한가운데로 뜁니다. 달리면 가는 길을 따라 첫 괴물 바로 앞까지 뜁니다. 근처에 괴물이 있을 때만 뛰므로 이동 수단이 아닙니다.`,
        ),
        L(`A leap never goes past where a click walks you, nor past a chest or an item in your way.`, `도약은 클릭한 곳이나 길 위의 상자, 아이템을 지나쳐 가지 않습니다.`),
        L(
          `Its landing isn’t a weapon blow: your Attack Damage doesn’t multiply it. It can be a critical strike, and each level widens it.`,
          `착지는 무기 공격이 아니므로 공격 피해가 곱해지지 않습니다. 치명타가 될 수 있으며, 레벨마다 범위가 넓어집니다.`,
        ),
      ],
      doubleThrow: [
        L(
          `Its axes go at the toughest monster near you first, then the next ones. You need no throwing weapon.`,
          `도끼는 가장 강한 괴물에게 먼저, 그다음 다른 괴물에게 날아갑니다. 투척 무기가 필요 없습니다.`,
        ),
        L(
          `Throwing Mastery adds its damage and its chance to fly on past the axes’ own pierce.`,
          `${josa(ko('Throwing Mastery'), I)} 피해와, 도끼 자체의 관통을 넘어 계속 날아갈 확률을 더합니다.`,
        ),
      ],
      whirlwind: [
        L(
          `Standing, you whirl onto a unique or an act boss near you and spin on it a moment, else into the middle of the thickest pack near you. Walking or running, you whirl along where you steer, at your own pace, and only with monsters in your way.`,
          `서 있으면 근처의 고유 괴물이나 막 우두머리에게 회전해 들어가 잠시 그 자리에서 돌고, 없으면 근처에서 가장 빽빽한 무리 한가운데로 들어갑니다. 걷거나 달리면 조종하는 방향으로 자기 속도로 회전하며 나아가며, 길에 괴물이 있을 때만 시전됩니다.`,
        ),
        L(
          `Each hit is your weapon blow at Diablo II’s Whirlwind percent for the level, as your weapon swings in Diablo II.`,
          `각 공격은 디아블로 II처럼 레벨에 맞는 ${ko('Whirlwind')} 비율을 적용한 무기 공격입니다.`,
        ),
        L(
          `A skill that sets the hero somewhere at once lets go of a whirl, as steering off does: an item’s Teleport, or Dragon Flight while Chaos’s Whirlwind spins an Assassin.`,
          `영웅을 곧바로 다른 곳으로 옮기는 기술도 다른 방향으로 조종할 때처럼 회전을 멈춥니다. 아이템의 ${ko('Teleport')}, 또는 ${ko('Chaos')}의 ${josa(ko('Whirlwind'), I)} ${ko('Assassin')}를 회전시키는 동안의 ${ko('Dragon Flight')}입니다.`,
        ),
      ],
      howl: [
        L(
          `It waits until a crowd presses round you and you’re in trouble: under <b>${pct(low)}%</b> of your life, or having lost <b>${pct(lost)}%</b> of it in the last few seconds.`,
          `무리에 둘러싸이고 위험할 때까지 기다립니다. 생명력이 <b>${pct(low)}%</b> 미만이거나, 최근 몇 초 사이에 <b>${pct(lost)}%</b>를 잃었을 때입니다.`,
        ),
        L(
          `While your Grim Ward’s Lure stands, the frightened run to its totem, into the pile, instead of away from you.`,
          `${ko('Grim Ward')}의 유인이 서 있으면, 겁먹은 괴물은 영웅에게서 멀어지는 대신 그 토템 쪽 무리로 달아납니다.`,
        ),
        L(
          `An item’s (Myth’s) howls whenever it is set off, as Diablo II’s does, crowded or not, hurt or not.`,
          `아이템(${ko('Myth')})의 것은 디아블로 II처럼 발동될 때마다, 둘러싸였든 아니든, 위험하든 아니든 울부짖습니다.`,
        ),
        L(
          `In a Terror tier’s last wave, champions and uniques aren’t put to flight, by Howl or Grim Ward: they keep coming at you.`,
          `공포 영역 단계의 마지막 웨이브에서는 정예 괴물과 고유 괴물이 ${ko('Howl')}이나 ${ko('Grim Ward')}에 달아나지 않고 계속 다가옵니다.`,
        ),
        raised,
      ],
      taunt: [
        L(
          `It calls out the toughest monster near you, and among those as tough, one not taunted yet. It deals no damage, so it calls out a monster immune to physical damage too.`,
          `근처에서 가장 강한 괴물을 부르며, 강한 정도가 같으면 아직 도발되지 않은 괴물을 부릅니다. 피해를 주지 않으므로 물리 면역 괴물도 부릅니다.`,
        ),
        L(
          `The monster walks at you and holds its skills: a shooter walks up and holds its fire until it’s in reach.`,
          `그 괴물은 야만용사에게 걸어오며 기술을 쓰지 않습니다. 원거리 괴물도 걸어와서 닿을 때까지 공격하지 않습니다.`,
        ),
        L(
          `An act boss isn’t drawn, nor a monster that never walks, but their blows are weakened all the same.`,
          `막 우두머리와 걷지 않는 괴물은 끌려오지 않지만 공격은 똑같이 약해집니다.`,
        ),
        L(
          `Its cut multiplies with other cuts to a monster’s blows, which always keep <b>${pct(BLUNT_FLOOR)}%</b> of their damage.`,
          `약화는 괴물 공격의 다른 약화와 곱해지며, 공격은 항상 피해의 <b>${pct(BLUNT_FLOOR)}%</b>를 유지합니다.`,
        ),
        L(
          `Cast by an item (Myth, on striking), it calls out the monster struck, and is Diablo II’s at the item’s level: its blows and its Attack Rating each lose <b>${pct(gearTaunt(1))}%</b> at level 1 and <b>${pct(gearTaunt(2) - gearTaunt(1))}%</b> more a level.`,
          `아이템(${ko('Myth')}, 타격 시)이 시전하면 맞은 괴물을 부르며, 아이템 레벨의 디아블로 II 기술입니다. 그 괴물의 공격 피해와 공격 등급이 1레벨에서 각각 <b>${pct(gearTaunt(1))}%</b>, 레벨마다 <b>${pct(gearTaunt(2) - gearTaunt(1))}%</b>씩 더 줄어듭니다.`,
        ),
        raised,
      ],
      shout: [
        L(`It casts only with a monster within range.`, `범위 안에 괴물이 있을 때만 시전됩니다.`),
        L(`It stands beside Battle Orders, each with its own: Shout’s Defense, Battle Orders’ life and mana.`, `${ko('Battle Orders')}와 함께 유지되며, 각자 효과를 줍니다. ${ko('Shout')}는 방어력, ${ko('Battle Orders')}는 생명력과 마나입니다.`),
        raised,
      ],
      battleCry: [
        L(
          `It works on bosses and Possessed champions too. It adds to other curses that make a monster take more, and never breaks an immunity.`,
          `우두머리와 ${ko('Possessed')} 정예 괴물에게도 적용됩니다. 괴물이 피해를 더 받게 하는 다른 저주와 합산되며, 면역을 깨지 않습니다.`,
        ),
        raised,
        L(
          `Cast by an item (Call to Arms), its curse lasts Diablo II’s <b>${itemTime(GEAR_WARCRY_TIME.battleCry).first}</b> seconds and <b>${itemTime(GEAR_WARCRY_TIME.battleCry).per}</b> more a level.`,
          `아이템(${ko('Call to Arms')})이 시전하면 저주가 디아블로 II처럼 <b>${itemTime(GEAR_WARCRY_TIME.battleCry).first}</b>초에 레벨마다 <b>${itemTime(GEAR_WARCRY_TIME.battleCry).per}</b>초씩 더 지속됩니다.`,
        ),
      ],
      warCry: [
        L(
          `Unlike Diablo II’s, its hit is a share of your weapon’s damage, as your other weapon skills’: +50% and 5% more a Diablo II level, in one bonus with Strength, the masteries and its synergies. It can be a critical strike.`,
          `디아블로 II와 달리 다른 무기 기술처럼 무기 피해의 일부로 공격합니다. 디아블로 II 레벨마다 +50%에 5%씩 더해지며, 힘, 숙련, 시너지와 하나의 보너스로 합쳐집니다. 치명타가 될 수 있습니다.`,
        ),
        L(
          `Its stun is shorter on champions, uniques and act bosses, and its length is the level you learned.`,
          `정예 괴물, 고유 괴물, 막 우두머리는 더 짧게 기절하며, 기절 시간은 배운 레벨의 것입니다.`,
        ),
      ],
      grimWard: [
        L(
          `Its totem rises in the middle of the nearest pack: it needs no corpse, where Diablo II’s raises it from one. Raising it also scares the monsters close to you.`,
          `토템은 가장 가까운 무리의 한가운데에 섭니다. 디아블로 II와 달리 시체가 필요 없습니다. 세울 때 영웅 가까이의 괴물도 겁줍니다.`,
        ),
        L(
          `The totem scares what comes near it twice a second while it stands. Act bosses never flee.`,
          `토템은 서 있는 동안 1초에 두 번 근처의 괴물을 겁줍니다. 막 우두머리는 달아나지 않습니다.`,
        ),
        L(
          `Totems standing at once don’t stack their fear. A monster fleeing one isn’t turned another way by the others till its flight ends.`,
          `동시에 서 있는 토템들의 공포는 겹치지 않습니다. 한 토템에게서 달아나는 괴물은 달아남이 끝날 때까지 다른 토템 때문에 방향을 바꾸지 않습니다.`,
        ),
        raised,
      ],
      frenzy: [
        L(
          `Each swing that lands adds a stack, up to <b>${FRENZY_STACKS.max}</b>. They all go <b>${FRENZY_STACKS.time}</b> seconds after the last swing that landed. Each stack makes your Frenzy swings come <b>${pct(FRENZY_QUICKEN)}%</b> more often and quickens your run.`,
          `맞힌 휘두르기마다 중첩이 하나씩 쌓이며 최대 <b>${FRENZY_STACKS.max}</b>개입니다. 마지막으로 맞힌 뒤 <b>${FRENZY_STACKS.time}</b>초가 지나면 모두 사라집니다. 중첩마다 ${ko('Frenzy')} 공격이 <b>${pct(FRENZY_QUICKEN)}%</b> 더 자주 나오고 달리기도 빨라집니다.`,
        ),
        L(
          `It reaches farther than your other swings, and each blow cuts the monsters beside its mark, as Double Swing’s do.`,
          `다른 휘두르기보다 더 멀리 닿으며, ${ko('Double Swing')}처럼 공격마다 대상 옆의 괴물도 벱니다.`,
        ),
      ],
      concentrate: [toughest, L(`Its splash strikes every monster right beside its mark.`, `튀는 피해는 대상 바로 옆의 모든 괴물을 칩니다.`)],
      berserk: [
        L(
          `It deals your weapon’s damage as magic, as Diablo II’s: its +% adds into your weapon blows’ bonus with Strength and the masteries, and a monster immune to physical damage takes it.`,
          `디아블로 II처럼 무기의 피해를 마법 피해로 줍니다. 기술의 +%는 힘, 숙련과 함께 무기 공격의 보너스에 더해지며, 물리 면역 괴물도 피해를 받습니다.`,
        ),
        L(`It goes for the toughest monster in reach, passing over one immune to magic.`, `닿는 거리에서 가장 강한 괴물을 노리며, 마법 면역 괴물은 건너뜁니다.`),
        L(`Its exposure is to physical hits only, and each blow renews it rather than adding to it.`, `노출은 물리 공격에만 적용되며, 공격마다 더해지지 않고 갱신됩니다.`),
      ],
      leapAttack: [
        L(
          `Standing, you leap at a unique or an act boss near you, else at the monster with the most others around it. Running, you leap along your way.`,
          `서 있으면 근처의 고유 괴물이나 막 우두머리에게, 없으면 주위에 다른 괴물이 가장 많은 괴물에게 뜁니다. 달리면 가는 길을 따라 뜁니다.`,
        ),
        L(
          `As you land, every monster around takes the whole strike, thrown back by none.`,
          `착지할 때 주위의 모든 괴물이 온전한 강타를 받습니다(밀쳐내지 않음).`,
        ),
      ],
      whirlingAxes: [
        L(
          `D2 has nothing above Double Throw: this one takes the name of Lacerator, D2’s unique throwing axe.`,
          `디아블로 II에는 ${ko('Double Throw')} 위의 기술이 없어, 이 기술은 디아블로 II의 고유 투척 도끼 ${ko('Lacerator')}의 이름을 씁니다.`,
        ),
        L(
          `Its axes go at the toughest monster near you first, then the next ones, from both hands with a weapon in each. Throwing Mastery raises them.`,
          `도끼는 가장 강한 괴물에게 먼저, 그다음 다른 괴물에게 날아가며, 양손에 무기를 들면 양손으로 던집니다. ${josa(ko('Throwing Mastery'), I)} 피해를 올립니다.`,
        ),
      ],
      battleOrders: [
        L(
          `It casts with no monster near too, and lasts a little longer than its recharge, so it stays up. The life it adds comes filled.`,
          `근처에 괴물이 없어도 시전되며, 재사용 대기 시간보다 조금 더 오래 지속되어 계속 유지됩니다. 늘어난 생명력은 채워진 채로 옵니다.`,
        ),
        L(
          `It raises maximum mana by the same share as life, as in Diablo II: the blue globe shows it, and a Sorceress’s Energy Shield has that much more mana to spend. It goes when Battle Orders ends.`,
          `디아블로 II처럼 최대 마나도 생명력과 같은 비율로 올립니다. 마나 구슬에 표시되며, 원소술사의 ${ko('Energy Shield')}은 그만큼 더 많은 마나를 씁니다. ${ko('Battle Orders')}가 끝나면 사라집니다.`,
        ),
        L(
          `It deals no damage of its own, so gear’s +skills raise its life. It gives no Defense, as in Diablo II.`,
          `자체 피해가 없으므로 장비의 +기술이 생명력을 올립니다. 디아블로 II처럼 방어력은 주지 않습니다.`,
        ),
        L(
          `Cast by an item (Call to Arms), it gives its life and mana alone, as much as the Barbarian’s own gives at the level the item gives: <b>+${ordersLife(1)}%</b> at level 1 and <b>+${ordersLife(5)}%</b> at level 5.`,
          `아이템(${ko('Call to Arms')})이 시전하면 생명력과 마나만 주며, 아이템이 주는 레벨에서 야만용사 자신의 것만큼입니다. 1레벨에서 <b>+${ordersLife(1)}%</b>, 5레벨에서 <b>+${ordersLife(5)}%</b>입니다.`,
        ),
        L(
          `An item’s lasts Diablo II’s <b>${itemTime(GEAR_WARCRY_TIME.battleOrders).first}</b> seconds and <b>${itemTime(GEAR_WARCRY_TIME.battleOrders).per}</b> more a level, so it stays up after you swap back to your other weapons.`,
          `아이템이 시전한 것은 디아블로 II처럼 <b>${itemTime(GEAR_WARCRY_TIME.battleOrders).first}</b>초에 레벨마다 <b>${itemTime(GEAR_WARCRY_TIME.battleOrders).per}</b>초씩 더 지속되어, 다른 무기로 다시 바꾼 뒤에도 유지됩니다.`,
        ),
        L(
          `As a Barbarian, Call to Arms’ +Battle Orders raises your own Battle Orders or Battle Command instead, and your own cast while you wear it lasts as long as the item’s would.`,
          `야만용사에게는 ${ko('Call to Arms')}의 +${ko('Battle Orders')}가 자신의 ${ko('Battle Orders')}나 ${ko('Battle Command')}를 대신 올리며, 그 아이템을 착용한 동안 시전한 자신의 것도 아이템이 시전한 것만큼 지속됩니다.`,
        ),
      ],
      battleCommand: [
        L(
          `Its +1 to all skills comes with its first cast and stays to the run’s end. It raises your passives too, and Battle Command itself.`,
          `모든 기술 +1은 처음 시전할 때 생겨 그 판이 끝날 때까지 유지됩니다. 지속 효과와 ${ko('Battle Command')} 자신도 올립니다.`,
        ),
        L(
          `Its life and mana are Battle Orders’, and gear’s +skills raise them as they do Battle Orders’.`,
          `생명력과 마나는 ${ko('Battle Orders')}의 것이며, 장비의 +기술이 ${ko('Battle Orders')}처럼 올립니다.`,
        ),
        L(
          `Cast by an item (Call to Arms), it gives the +1 to all skills alone, with no life or mana, for Diablo II’s <b>${itemTime(GEAR_WARCRY_TIME.battleCommand).first}</b> seconds and <b>${itemTime(GEAR_WARCRY_TIME.battleCommand).per}</b> more a level.`,
          `아이템(${ko('Call to Arms')})이 시전하면 모든 기술 +1만 주고 생명력과 마나는 주지 않으며, 디아블로 II처럼 <b>${itemTime(GEAR_WARCRY_TIME.battleCommand).first}</b>초에 레벨마다 <b>${itemTime(GEAR_WARCRY_TIME.battleCommand).per}</b>초씩 더 지속됩니다.`,
        ),
      ],

      axeMastery: mastery,
      swordMastery: mastery,
      maceMastery: mastery,
      poleArmMastery: mastery,
      spearMastery: mastery,
      throwingMastery: [
        L(
          `Its damage is on your thrown axes alone: Double Throw’s and Lacerator’s. You need no throwing weapon for it.`,
          `피해 증가는 던지는 도끼에만 적용됩니다. ${josa(ko('Double Throw'), WA)} ${ko('Lacerator')}입니다. 투척 무기가 필요 없습니다.`,
        ),
        L(
          `Its chance to fly on comes after the axe’s own pierce, rolled again at each monster. Gear’s +skills level it off by <b>${throwPierce}%</b>.`,
          `계속 날아갈 확률은 도끼 자체의 관통 뒤에 괴물마다 다시 굴려집니다. 장비의 +기술로 <b>${throwPierce}%</b>에서 멈춥니다.`,
        ),
      ],
      ironSkin: [
        L(
          `It gives <b>+${skin1}%</b> Defense at level 1 and <b>+${skin5}%</b> at level 5, Diablo II’s, which makes monsters’ blows and arrows miss more (see <a href="@wiki/stats/#defense">Stats</a>).`,
          `디아블로 II처럼 방어력을 1레벨에 <b>+${skin1}%</b>, 5레벨에 <b>+${skin5}%</b> 올려, 괴물의 공격과 화살이 더 자주 빗나가게 합니다(<a href="@wiki/stats/#defense">수치</a> 참고).`,
        ),
      ],
      increasedStamina: [
        L(
          `D2 raises your stamina, which this game doesn’t have: here, your life regeneration. Its share is of your maximum life as it is now, Battle Orders’ and an Oak Sage’s included.`,
          `디아블로 II에서는 이 게임에 없는 지구력을 올립니다. 여기서는 생명력 재생을 올립니다. 비율은 ${ko('Battle Orders')}나 ${josa(ko('Oak Sage'), I)} 빌려주는 생명력을 포함한 현재 최대 생명력에 대한 것입니다.`,
        ),
        L(
          `Gear’s +skills level it off at <b>${staminaMost}%</b> of your maximum life a second. Gear’s Heal Stamina Plus raises it, as it raises all your life regeneration.`,
          `장비의 +기술로 초당 최대 생명력의 <b>${staminaMost}%</b>에서 멈춥니다. 아이템의 ${ko('Heal Stamina Plus')}는 모든 생명력 재생처럼 이것도 올립니다.`,
        ),
      ],
      naturalResistance: [
        L(
          `Its resistances add to yours, under your caps. Gear’s +skills level it off by <b>+${resistMost}%</b>.`,
          `저항은 상한 안에서 기존 저항에 더해집니다. 장비의 +기술로 <b>+${resistMost}%</b>에서 멈춥니다.`,
        ),
      ],
      increasedSpeed: [
        L(
          `Its speed adds into one pool with Faster Run/Walk and Frenzy’s. Gear’s +skills level it off by <b>+${speedMost}%</b>.`,
          `이동 속도는 ${josa(ko('Faster Run/Walk'), WA)} ${ko('Frenzy')}의 속도와 하나로 합산됩니다. 장비의 +기술로 <b>+${speedMost}%</b>에서 멈춥니다.`,
        ),
      ],
      findPotion: [
        L(
          `In Diablo II the Barbarian uses it on a corpse. Here every monster slain has the chance, and none is left while <b>${MAX_POTIONS}</b> healing potions lie in view.`,
          `디아블로 II에서는 시체에 사용합니다. 여기서는 처치된 모든 괴물에게 확률이 있으며, 화면에 치유 물약이 <b>${MAX_POTIONS}</b>개 놓여 있으면 나오지 않습니다.`,
        ),
        slain,
      ],
      findItem: [
        L(
          `In Diablo II the Barbarian uses it on a corpse. Here every normal monster and champion slain has the chance. Uniques and act bosses leave nothing more: they drop their own.`,
          `디아블로 II에서는 시체에 사용합니다. 여기서는 처치된 모든 일반 괴물과 정예 괴물에게 확률이 있습니다. 고유 괴물과 막 우두머리는 자기 드롭이 있으므로 더 남기지 않습니다.`,
        ),
        L(
          `In a Terror tier it finds nothing, as the tier’s monsters drop no gold or item before its act boss (see <a href="@wiki/terror/#pit">Terror</a>). Find Potion still works there. The Cow tier, the Pandemonium levels, Uber Tristram and The Siege aren’t such tiers: it finds there as anywhere.`,
          `공포 영역 단계에서는 아무것도 찾지 못합니다. 단계의 괴물은 막 우두머리 전에는 골드도 아이템도 떨어뜨리지 않기 때문입니다(<a href="@wiki/terror/#pit">공포 영역</a> 참고). ${josa(ko('Find Potion'), EUN)} 그곳에서도 작동합니다. 젖소 단계, 판데모니움 지역, 우버 트리스트럼, 공성전은 그런 단계가 아니어서 어디서나처럼 찾습니다.`,
        ),
        slain,
      ],
    };
  },
};
