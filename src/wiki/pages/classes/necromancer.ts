// The Necromancer's written notes (HOR-3884): how he plays in this game, his curses and summons, his life, his Terror
// share and first card at the top of his class page, and on each skill's and passive's page what its generated lines
// can't say: how it scales, what it does differently from Diablo II, its exceptions. Every number comes from the game's code.
import { TERROR_CAPS } from '../../../game/terrorCaps.ts';
import { both, type WikiData } from '../../data.ts';
import { BLUNT_FLOOR } from '../../../game/afflictions.ts';
import { kitFor } from '../../../game/classes/index.ts';
import { TURNED_CEILING_TIER } from '../../../game/summonBodies.ts';
import { amplifyRadius, amplifyTime, ARMY_SKELETONS, BONE_REGROW, boneArmor, CE_MAX, CE_MIN, boneArmorAbsorb, ceReach, gearDecrepifyTime, gearIronGolemThorns, lowerResistOf, necromancer, spellMastery, ownPoisonTime, REVIVE_LIFE, REVIVE_VELOCITY, REVIVES, reviveCap, reviveFold, armyCapWith, WEAKEN_MOST, weakenShare, NOVA_REACH } from '../../../game/classes/necromancer.ts';
import { ENERGY_DAMAGE } from '../../../game/config.ts';
import { DIFFICULTY } from '../../../game/difficulty.ts';
import { MAX_DAMAGE_REDUCTION } from '../../../game/items.ts';
import { ARMOR_HOLD, d2Level } from '../../../game/gearHooks.ts';
import { LIFE_SCALE, lifePerLevel, lifePerVitality } from '../../../game/life.ts';
import { SKILLS } from '../../../game/skills.ts';
import { firstCardSkills } from '../../../game/upgrades.ts';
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
/** Bone Armor's bone at its level `l`, Bone Wall at `wall`, in life (necromancer.ts boneHit). */
const bone = (l: number, synergy = 0) => Math.round(boneArmorAbsorb(d2Level(l, 5), synergy) * LIFE_SCALE);
/** One `n`th in words: "half", "a quarter". */
const part = (n: number): Line =>
  ({ 2: { en: 'half', ko: '절반' }, 3: { en: 'a third', ko: '3분의 1' }, 4: { en: 'a quarter', ko: '4분의 1' } })[n] ?? { en: `1/${n}`, ko: `${n}분의 1` };

/** The level Weaken reaches its most at, gear's +skills' levels counted. */
function weakenTop() {
  let l = 1;
  while (weakenShare(l) < WEAKEN_MOST && l < 100) l++;
  return l;
}

function necroOverview(): Section[] {
  const cards = firstCardSkills(kitFor('necromancer')!).map((id) => SKILLS[id].name);
  const offer = necromancer.skills.amplifyDamage.offerWeight ?? 1;
  const nightmare = part(DIFFICULTY.nightmare.curseDivisor);
  const hell = part(DIFFICULTY.hell.curseDivisor);
  return [
    {
      id: 'play',
      title: { en: 'How you play', ko: '플레이 방식' },
      rules: [
        {
          en: `Your Poison and Bone Skills are spells: Energy raises them all but Poison Dagger’s stab, which is physical and Strength raises. Bone Wall raises the magic ones (Teeth, Bone Spear, Bone Spirit).`,
          ko: `${josa(k('Poison and Bone Skills'), EUN)} 주문입니다. 에너지가 모두 강화하지만, ${k('Poison Dagger')}의 찌르기는 물리 피해여서 힘이 강화합니다. ${josa(k('Bone Wall'), EUN)} 마법 기술(${k('Teeth')}, ${k('Bone Spear')}, ${k('Bone Spirit')})을 강화합니다.`,
        },
        {
          // HOR-9238: Bone Wall and Lower Resist are his spell trees' masteries, as Skeleton Mastery is his summons'.
          en: `Unlike in Diablo II, Bone Wall and Lower Resist are your spells’ masteries, as Skeleton Mastery is your summons’: Bone Wall multiplies Teeth, Bone Spear and Bone Spirit, and Lower Resist your poison, <b>${spellMastery(1)}%</b> more a level, more with every level items’ +skills add.`,
          ko: `디아블로 II와 달리 ${josa(k('Bone Wall'), WA)} ${josa(k('Lower Resist'), EUN)} ${josa(k('Skeleton Mastery'), I)} 소환수의 숙련이듯 주문의 숙련입니다. ${josa(k('Bone Wall'), I)} ${k('Teeth')}, ${k('Bone Spear')}, ${josa(k('Bone Spirit'), EUL)}, ${josa(k('Lower Resist'), I)} 독을 레벨마다 <b>${spellMastery(1)}%</b>씩 곱해 올리며, 아이템의 +기술이 올리는 레벨마다 더 커집니다.`,
        },
        {
          en: `Energy raises your spells more than other classes’: each point adds <b>${num(ENERGY_DAMAGE.necromancer * 100)}%</b> to your spells, your summons and Corpse Explosion, where it adds <b>${num(ENERGY_DAMAGE.sorceress * 100)}%</b> for every other class.`,
          ko: `에너지는 다른 직업보다 강령술사의 주문을 더 강화합니다. 1포인트마다 주문, 소환수, ${josa(k('Corpse Explosion'), I)} <b>${num(ENERGY_DAMAGE.necromancer * 100)}%</b> 강해지며, 다른 직업은 모두 <b>${num(ENERGY_DAMAGE.sorceress * 100)}%</b>입니다.`,
        },
        {
          en: `Items’ +% to Poison, Magic, Fire or Cold Skill Damage multiply your spells of that element, apart from Energy’s bonus rather than added into it (see <a href="@wiki/damage/">Damage</a>).`,
          ko: `아이템의 독, 마법, 화염, 냉기 기술 피해 +%는 에너지의 보너스에 더해지지 않고 따로 그 원소의 주문을 곱합니다(<a href="@wiki/damage/">피해</a> 참고).`,
        },
        {
          en: `Your Curses deal no damage: they weaken monsters, turn them or hold them. Each is offered on the level-up cards <b>${pct(offer)}</b> as often as your other skills.`,
          ko: `${josa(k('Curses'), EUN)} 피해를 주지 않습니다. 괴물을 약하게 하거나, 돌려세우거나, 붙잡아 둡니다. 저주는 레벨 업 카드에 다른 기술의 <b>${pct(offer)}</b>만큼만 나옵니다.`,
        },
        {
          en: `Your Summoning Skills raise skeletons, skeletal mages, a golem and revived monsters. They are spells: Energy raises every summon’s blow, and Strength the physical ones’ too.`,
          ko: `${josa(k('Summoning Skills'), EUN)} 해골, 해골 마법학자, 골렘, 부활시킨 괴물을 불러냅니다. 소환수는 주문이어서 에너지가 모든 소환수의 공격을 강화하고, 물리 공격을 하는 소환수는 힘도 강화합니다.`,
        },
        {
          en: `Unlike Diablo II, you gain <b>${num(lifePerLevel('necromancer'))}</b> life a level and <b>${num(lifePerVitality('necromancer'))}</b> a point of Vitality, the median class’s, where Diablo II gives the Necromancer less (see <a href="@wiki/attributes/">Attributes</a>).`,
          ko: `디아블로 II와 달리 생명력이 레벨마다 <b>${num(lifePerLevel('necromancer'))}</b>, 활력 1포인트마다 <b>${num(lifePerVitality('necromancer'))}</b> 오릅니다. 중간 직업의 수치이며, 디아블로 II에서는 더 적습니다(<a href="@wiki/attributes/">능력치</a> 참고).`,
        },
      ],
    },
    {
      id: 'curses',
      title: { en: 'Curses', ko: '저주' },
      rules: [
        {
          en: `Unlike Diablo II, each of your different curses holds on a monster at once: a new curse doesn’t replace the last.`,
          ko: `디아블로 II와 달리 서로 다른 저주가 한 괴물에게 동시에 걸립니다. 새 저주가 이전 저주를 대신하지 않습니다.`,
        },
        {
          en: `Each curse a monster holds shows its own Diablo II overlay over its head in turn, one play of it at a time, the newest first. Curses from gear, yours or your mercenary’s, show the same way.`,
          ko: `괴물에게 걸린 저주는 저마다 디아블로 II의 표시가 머리 위에 차례로 한 번씩 나타나며, 가장 최근 저주가 먼저 나옵니다. 당신이나 ${k('Mercenary')}의 장비에서 나온 저주도 같은 방식으로 보입니다.`,
        },
        {
          en: `Amplify Damage and Decrepify are one line: either replaces the other on a monster.`,
          ko: `${josa(k('Amplify Damage'), WA)} ${josa(k('Decrepify'), EUN)} 한 계열이어서, 한 괴물에게는 둘 중 하나만 걸리고 서로를 대신합니다.`,
        },
        {
          en: `The same curse again renews it, keeping the stronger effect and the longer time.`,
          ko: `같은 저주를 다시 걸면 갱신되며, 더 강한 효과와 더 긴 시간이 남습니다.`,
        },
        {
          en: `Each curse goes for the nearest pack that doesn’t have it yet, so casting it again spreads it rather than renewing the same monsters. Amplify Damage, Weaken and Decrepify go for an act boss or a super unique in reach first.`,
          ko: `저주는 아직 그 저주가 없는 가장 가까운 무리에 걸리므로, 다시 시전하면 같은 괴물을 갱신하지 않고 퍼져 나갑니다. ${k('Amplify Damage')}, ${k('Weaken')}, ${josa(k('Decrepify'), EUN)} 닿는 거리 안의 막 우두머리나 특수 고유 괴물에게 먼저 걸립니다.`,
        },
        {
          en: `A curse deals no damage, so gear’s +skills raise whatever its levels raise. Its recharge stays its own level’s.`,
          ko: `저주는 피해를 주지 않으므로, 아이템의 +기술이 레벨이 올리는 것을 모두 올립니다. 재사용 대기 시간은 기술 자체 레벨의 것 그대로입니다.`,
        },
        {
          en: `Terror, Dim Vision, Confuse and Attract take over where a monster goes. As in Diablo II they last ${nightmare.en} as long on Nightmare and ${hell.en} as long in Hell and the Terror tiers. Your other curses last in full.`,
          ko: `${k('Terror')}, ${k('Dim Vision')}, ${k('Confuse')}, ${josa(k('Attract'), EUN)} 괴물이 가는 방향을 바꿉니다. 디아블로 II처럼 악몽에서는 ${nightmare.ko}, 지옥과 공포 영역 단계에서는 ${hell.ko}만큼만 지속됩니다. 다른 저주는 온전히 지속됩니다.`,
        },
        {
          en: `Only one of those four steers a monster at a time: Terror first, then Dim Vision, then Attract, then Confuse.`,
          ko: `넷 중 하나만 괴물의 방향을 정합니다. ${k('Terror')}, ${k('Dim Vision')}, ${k('Attract')}, ${k('Confuse')} 순서입니다.`,
        },
        {
          en: `Terror, Dim Vision and Confuse never take an act boss, Uber Tristram’s Prime Evils or the Diablo Clone, as in Diablo II, and hold champions and uniques for less time. The others hold every rank alike.`,
          ko: `${k('Terror')}, ${k('Dim Vision')}, ${josa(k('Confuse'), EUN)} 막 우두머리, 우버 트리스트럼의 대악마, 디아블로 클론에게는 디아블로 II처럼 걸리지 않으며, 정예 괴물과 고유 괴물에게는 더 짧게 걸립니다. 나머지 저주는 모든 등급에 똑같이 걸립니다.`,
        },
        {
          en: `In a Terror tier’s last wave, Terror, Dim Vision and Confuse don’t steer champions and uniques: they still walk up to you. The curse’s other effects hold.`,
          ko: `공포 영역 단계의 마지막 웨이브에서는 ${k('Terror')}, ${k('Dim Vision')}, ${josa(k('Confuse'), I)} 정예 괴물과 고유 괴물의 방향을 바꾸지 못합니다. 이들은 그래도 나에게 걸어옵니다. 저주의 다른 효과는 그대로 남습니다.`,
        },
        {
          en: `A Possessed champion takes them as any champion does.`,
          ko: `빙의된 정예 괴물에게도 다른 정예 괴물처럼 저주가 걸립니다.`,
        },
      ],
    },
    {
      id: 'summons',
      title: { en: 'Summons and corpses', ko: '소환수와 시체' },
      rules: [
        {
          en: `Skeletons and skeletal mages rise from a fresh corpse within your skills’ reach when there is one, as far as Diablo II’s cursor reaches, else from the ground. Golems need no corpse. Revive raises the corpses themselves, anywhere in that reach.`,
          ko: `해골과 해골 마법학자는 기술이 닿는 곳에 새 시체가 있으면 거기서(디아블로 II의 커서가 닿는 만큼), 없으면 땅에서 일어납니다. 골렘은 시체가 필요 없습니다. ${josa(k('Revive'), EUN)} 그 범위 어디서든 시체 자체를 되살립니다.`,
        },
        {
          en: `A corpse stays fresh for a few seconds after its monster falls. A skill that uses one takes it: no other skill and no Fallen Shaman can use it after. A monster your items lay to rest (Slain Monsters Rest in Peace) leaves none. One that shatters into ice leaves no body you can see, but its corpse is there all the same.`,
          ko: `시체는 괴물이 쓰러진 뒤 몇 초 동안 새 시체로 남습니다. 기술이 시체를 쓰면 사라져서, 다른 기술도 몰락자 영매도 쓸 수 없습니다. 아이템으로 안식에 든 괴물(${k('Slain Monsters Rest in Peace')})은 시체를 남기지 않습니다. 얼음으로 산산조각 난 괴물은 몸이 보이지 않지만, 시체는 그대로 남아 있습니다.`,
        },
        {
          en: `Your skeletons, mages and golems go for the act boss whenever he is near you.`,
          ko: `해골, 해골 마법학자, 골렘은 막 우두머리가 가까이 있으면 언제나 그를 먼저 공격합니다.`,
        },
        {
          en: `Gear’s +skills raise your summons’ blows. Raise Skeleton and Raise Skeletal Mage also raise more of them on Diablo II’s curve, one more every three levels with no top: <b>${armyCapWith(8, 0)}</b> each on a maxed skill alone, <b>${armyCapWith(8, 30)}</b> at +30, <b>${armyCapWith(8, 120)}</b> at +120. Each one keeps its whole life, and the army’s damage stays the same, spread over more of them. Skeleton Mastery and Golem Mastery raise their life, and +skills raise those past level 5.`,
          ko: `아이템의 +기술은 소환수의 공격을 강화합니다. ${josa(k('Raise Skeleton'), WA)} ${k('Raise Skeletal Mage')}는 디아블로 II의 곡선대로 세 레벨마다 하나씩, 한도 없이 더 소환합니다. 기술만 최대일 때 각각 <b>${armyCapWith(8, 0)}</b>, +30에서 <b>${armyCapWith(8, 30)}</b>, +120에서 <b>${armyCapWith(8, 120)}</b>입니다. 각각 생명력은 그대로이며, 군대 전체의 피해는 그대로 더 많은 수에 나뉩니다. ${josa(k('Skeleton Mastery'), WA)} ${josa(k('Golem Mastery'), I)} 생명력을 올리며, 이 둘은 +기술로 레벨 5를 넘어 오릅니다.`,
        },
        {
          en: `As in Diablo II, your summons have more life on Nightmare and more again in Hell. A Terror tier counts as Hell, and raises their life again as much as its monsters hit harder than tier 1’s (see <a href="@wiki/skill-systems/#summons">Skill systems</a>). Revived monsters have their tier’s life already.`,
          ko: `디아블로 II처럼 소환수는 악몽에서 생명력이 더 많고, 지옥에서는 더욱 많습니다. 공포 영역 단계는 지옥으로 치며, 그 단계의 괴물이 1단계보다 세게 때리는 만큼 생명력이 더 오릅니다(<a href="@wiki/skill-systems/#summons">기술 체계</a> 참고). 되살린 괴물은 이미 그 단계의 생명력을 가집니다.`,
        },
        {
          en: `Each cast tops a group up, and brings those standing up to your levels without healing them. Changing a summon’s skill modifier sends back those raised under the old one.`,
          ko: `시전할 때마다 무리를 채우고, 이미 있는 소환수는 회복시키지 않은 채 현재 레벨에 맞춥니다. 소환수의 기술 변형을 바꾸면 이전 변형으로 불러낸 소환수는 사라집니다.`,
        },
        {
          en: `Summons pass by monsters immune to what they deal.`,
          ko: `소환수는 자신이 주는 피해에 면역인 괴물을 지나칩니다.`,
        },
        {
          en: `As in Diablo II, monsters go for whichever of you and your summons is nearest and strike it with their own blows, and their missiles hit the first summon they meet (see <a href="@wiki/skill-systems/#summons">Skill systems</a>). An act boss pushes through them. A summon left far behind appears at your side.`,
          ko: `디아블로 II처럼 괴물은 나와 소환수 중 가장 가까운 쪽을 노려 자신의 공격으로 치며, 투사체는 처음 만나는 소환수에 맞습니다(<a href="@wiki/skill-systems/#summons">기술 체계</a> 참고). 막 우두머리는 소환수를 밀치고 지나갑니다. 멀리 뒤처진 소환수는 내 옆에 나타납니다.`,
        },
        {
          en: `As in Diablo II, auras from your side lift your summons standing within their reach: Prayer heals them, Defiance cuts the physical blows they take, Thorns strikes back at the monsters that hit them, and Fanaticism quickens their attacks. They come from your items or a <a href="@wiki/mercenaries/#desert">Desert Mercenary</a>.`,
          ko: `디아블로 II처럼 내 편의 오라는 그 범위 안에 선 소환수도 강화합니다. ${josa(k('Prayer'), EUN)} 소환수를 회복시키고, ${josa(k('Defiance'), EUN)} 소환수가 받는 물리 공격의 피해를 줄이며, ${josa(k('Thorns'), EUN)} 소환수를 때린 괴물에게 피해를 되돌리고, ${josa(k('Fanaticism'), EUN)} 공격을 빠르게 합니다. 이 오라는 아이템이나 <a href="@wiki/mercenaries/#desert">${k('Desert Mercenary')}</a>에게서 옵니다.`,
        },
        {
          en: `As in Diablo II, Spirit of Barbs from your items also reaches your summons: a monster whose melee blow lands on one takes its share back.`,
          ko: `디아블로 II처럼 아이템의 ${josa(k('Spirit of Barbs'), EUN)} 소환수에게도 닿습니다. 소환수에게 근접 공격을 맞힌 괴물은 그 비율만큼 피해를 돌려받습니다.`,
        },
        {
          en: `As in Diablo II, Heart of Wolverine from your items (Wisp Projector’s) adds its damage to every physical hit your summons land. Their fire, cold, lightning, poison and magic take none of it.`,
          ko: `디아블로 II처럼 아이템(${k('Wisp Projector')})의 ${josa(k('Heart of Wolverine'), EUN)} 소환수가 맞히는 모든 물리 공격에 피해 보너스를 더합니다. 소환수의 화염, 냉기, 번개, 독, 마법 피해에는 더하지 않습니다.`,
        },
        {
          en: `What your summons kill doesn’t set off your items’ effects on a kill.`,
          ko: `소환수가 처치한 괴물은 아이템의 처치 시 효과를 일으키지 않습니다.`,
        },
      ],
    },
    {
      id: 'class-rules',
      title: { en: 'The first card', ko: '첫 카드' },
      rules: [
        {
          en: `A run’s first card offers one level-1 skill from each tree: ${cards.join(', ')}. The Necromancer has no exception to it.`,
          ko: `한 판의 첫 카드는 트리마다 1레벨 기술 하나를 제시합니다. ${cards.map(k).join(', ')}입니다. 강령술사에게는 예외가 없습니다.`,
        },
      ],
    },
  ];
}

function necroNotes(): Record<string, Line[]> {
  const twice: Line = {
    en: `Bone Wall raises it three ways: its +magic damage, its synergy and, unlike in Diablo II, its mastery (<b>${spellMastery(1)}%</b> more a level, <b>${spellMastery(5)}%</b> at level 5) all multiply.`,
    ko: `${josa(k('Bone Wall'), EUN)} 이 기술을 세 가지로 강화합니다. 마법 피해 증가, 시너지, 그리고 디아블로 II와 달리 숙련(레벨마다 <b>${spellMastery(1)}%</b>, 5레벨에서 <b>${spellMastery(5)}%</b>)이 모두 곱해집니다.`,
  };
  // HOR-9238: Lower Resist multiplies his poison as Skeleton Mastery his summons.
  const poisonMastery: Line = {
    en: `Unlike in Diablo II, Lower Resist multiplies its poison: <b>${spellMastery(1)}%</b> more a level, <b>${spellMastery(5)}%</b> at level 5, more with every level items’ +skills add.`,
    ko: `디아블로 II와 달리 ${josa(k('Lower Resist'), I)} 독을 곱해 올립니다. 레벨마다 <b>${spellMastery(1)}%</b>, 5레벨에서 <b>${spellMastery(5)}%</b> 더 강해지며, 아이템의 +기술이 올리는 레벨마다 더 커집니다.`,
  };
  const oneMark: Line = {
    en: `It holds on act bosses and every rank alike.`,
    ko: `막 우두머리를 포함해 모든 등급에 똑같이 걸립니다.`,
  };
  const physicalGolem: Line = {
    en: `Strength and Energy raise its blow.`,
    ko: `힘과 에너지가 공격을 강화합니다.`,
  };
  const top = weakenTop();
  const step = pct(weakenShare(2) - weakenShare(1));
  const daggerTop = necromancer.skills.poisonDagger.maxLevel;
  /** Poison Dagger's poison length at card level `l` with `more` of gear's +skills (necromancer.ts ownPoisonTime). */
  const daggerTime = (l: number, more = 0) => ownPoisonTime(l, l + more, daggerTop);
  return {
    teeth: [
      {
        en: `Each tooth stops at the first monster it touches. The fan widens as the teeth grow in number.`,
        ko: `이빨은 처음 닿은 괴물에서 멈춥니다. 이빨 수가 늘수록 부채꼴이 넓어집니다.`,
      },
      twice,
    ],
    corpseExplosion: [
      {
        en: `Each cast blows up one fresh corpse in reach of you: the one with the most monsters around it.`,
        ko: `시전할 때마다 닿는 거리 안의 새 시체 하나를 터뜨립니다. 주위에 괴물이 가장 많은 시체입니다.`,
      },
      {
        en: `It deals <b>${CE_MIN * 100}%</b> to <b>${CE_MAX * 100}%</b> of the slain monster’s own Diablo II life at its level, as Diablo II’s does: none of a champion’s or unique’s extra life, nor what the game gives the horde as the acts go on. A corpse higher in level than you blows up for your level over its own, as in Diablo II.`,
        ko: `디아블로 II처럼 쓰러진 괴물 자신의 그 레벨 디아블로 II 생명력의 <b>${CE_MIN * 100}%</b>~<b>${CE_MAX * 100}%</b> 피해를 줍니다. 정예나 고유 괴물의 추가 생명력과, 막이 진행되며 게임이 괴물 무리에 더하는 생명력은 빼고 계산합니다. 나보다 레벨이 높은 시체는 디아블로 II처럼 내 레벨을 시체 레벨로 나눈 만큼만 폭발합니다.`,
      },
      {
        en: `Its reach is Diablo II’s: <b>${ceReach(8)}</b> at its 8th level, as at Diablo II’s 20 points. Its levels and gear’s +skills raise its reach; its share is Diablo II’s at every level. Its recharge stays its own level’s.`,
        ko: `범위는 디아블로 II의 것입니다. 8레벨에서 디아블로 II의 20포인트와 같은 <b>${ceReach(8)}</b>입니다. 레벨과 아이템의 +기술은 범위를 올리며, 비율은 모든 레벨에서 디아블로 II의 것입니다. 재사용 대기 시간은 기술 자체 레벨의 것 그대로입니다.`,
      },
      {
        en: `Energy raises the whole blast. A fire immune takes its physical half, and Amplify Damage raises that half.`,
        ko: `에너지가 폭발 전체를 강화합니다. 화염 면역 괴물도 물리 절반은 받으며, ${josa(k('Amplify Damage'), I)} 그 절반을 강화합니다.`,
      },
      {
        en: `Monsters its blast kills leave corpses the next cast can blow up, as in Diablo II. Its Chain skill modifier blows up the most crowded of them at once, for half the damage.`,
        ko: `디아블로 II처럼 폭발로 죽은 괴물도 다음 시전이 터뜨릴 시체를 남깁니다. 연쇄 기술 변형은 그중 주위에 괴물이 가장 많은 시체를 즉시 터뜨리며, 피해는 절반입니다.`,
      },
    ],
    poisonDagger: [
      {
        en: `It stabs the nearest monsters within a short reach of you.`,
        ko: `가까운 거리 안에서 가장 가까운 괴물들을 찌릅니다.`,
      },
      {
        en: `The stab is physical and Strength raises it. Energy raises its poison.`,
        ko: `찌르기는 물리 피해여서 힘이 강화합니다. 독은 에너지가 강화합니다.`,
      },
      poisonMastery,
      {
        en: `A monster carries one poison at a time: a stronger one replaces it, a weaker one only makes it last longer.`,
        ko: `괴물은 한 번에 독을 하나만 지닙니다. 더 강한 독은 기존 독을 대신하고, 더 약한 독은 지속 시간만 늘립니다.`,
      },
      {
        en: `Its poison lasts as long as Diablo II’s at the level your points stand for: <b>${num(daggerTime(1))}</b> seconds at level 1, <b>${num(daggerTime(daggerTop))}</b> at level ${daggerTop}, and <b>${num(daggerTime(daggerTop, 1) - daggerTime(daggerTop))}</b> more for each level gear’s +skills add.`,
        ko: `독 지속 시간은 투자한 레벨에 해당하는 디아블로 II의 지속 시간과 같습니다. 레벨 1에서 <b>${num(daggerTime(1))}</b>초, 레벨 ${daggerTop}에서 <b>${num(daggerTime(daggerTop))}</b>초이며, 아이템의 +기술 레벨마다 <b>${num(daggerTime(daggerTop, 1) - daggerTime(daggerTop))}</b>초씩 늘어납니다.`,
      },
    ],
    bonePrison: [
      {
        en: `It cages the monsters with the most life near you that aren’t caged yet, elites and uniques too.`,
        ko: `아직 갇히지 않은 가까운 괴물 중 생명력이 가장 많은 괴물을 가둡니다. 정예와 고유 괴물도 가둡니다.`,
      },
      {
        en: `A caged monster can’t walk, swing, shoot or cast, as Diablo II’s bone walls catch its missiles. A caged act boss can’t walk or swing, but still shoots and casts.`,
        ko: `갇힌 괴물은 걷거나 휘두르거나 쏘거나 시전하지 못합니다. 디아블로 II처럼 뼈 벽이 투사체를 막습니다. 갇힌 막 우두머리는 걷거나 휘두르지 못하지만 여전히 쏘고 시전합니다.`,
      },
      {
        en: `It deals no damage, so gear’s +skills raise how many it cages and for how long.`,
        ko: `피해를 주지 않는 기술이어서, 아이템의 +기술이 가두는 수와 시간을 늘립니다.`,
      },
    ],
    amplifyDamage: [
      {
        en: `On a monster that resists no physical damage, it doubles what physical damage deals: your summons’ blows and Corpse Explosion’s physical half too.`,
        ko: `물리 저항이 없는 괴물에게는 물리 피해가 두 배가 됩니다. 소환수의 공격과 ${k('Corpse Explosion')}의 물리 절반도 마찬가지입니다.`,
      },
      {
        en: `On a physical immune it takes off a fifth as much, which can break the immunity (see <a href="@wiki/damage/">Damage</a>).`,
        ko: `물리 면역 괴물에게는 5분의 1만큼 낮추며, 이것으로 면역이 깨질 수 있습니다(<a href="@wiki/damage/">피해</a> 참고).`,
      },
      {
        // literal: skills.txt Amplify Damage, aurarangecalc ln12 and auralencalc ln34 (necromancer.ts amplifyRadius, HOR-8038)
        en: `It reaches and lasts as Diablo II’s at your level: <b>${Math.round(amplifyRadius(d2Level(1, 8)))}</b> and <b>${Math.round(amplifyTime(d2Level(1, 8)))}</b> seconds at level 1, <b>${Math.round(amplifyRadius(20))}</b> and <b>${Math.round(amplifyTime(20))}</b> seconds at level 8, each of gear’s +skills as 4 of Diablo II’s levels.`,
        ko: `닿는 거리와 지속 시간이 내 레벨의 디아블로 II와 같습니다. 1레벨에서 <b>${Math.round(amplifyRadius(d2Level(1, 8)))}</b>, <b>${Math.round(amplifyTime(d2Level(1, 8)))}</b>초, 8레벨에서 <b>${Math.round(amplifyRadius(20))}</b>, <b>${Math.round(amplifyTime(20))}</b>초이며, 아이템의 +기술 하나는 디아블로 II의 4레벨로 칩니다.`,
      },
      oneMark,
    ],
    weaken: [
      {
        // literal: src/game/classes/necromancer.ts:164 (D2's own Weaken, a flat 33%)
        en: `Unlike Diablo II’s flat 33%, it grows <b>${step}</b> a level, gear’s +skills too, up to <b>${pct(WEAKEN_MOST)}</b> from level <b>${top}</b>.`,
        ko: `고정 33%인 디아블로 II와 달리 레벨마다 <b>${step}</b>씩 커지며, 아이템의 +기술 레벨도 포함됩니다. 레벨 <b>${top}</b>부터 최대 <b>${pct(WEAKEN_MOST)}</b>입니다.`,
      },
      {
        en: `It cuts their blows on your summons too, and their missiles.`,
        ko: `소환수에게 주는 공격과 투사체의 피해도 줄입니다.`,
      },
      {
        en: `Its cut and Decrepify’s multiply, and a monster always keeps <b>${pct(BLUNT_FLOOR)}</b> of its blows.`,
        ko: `${k('Decrepify')}의 감소와 곱해지며, 괴물의 공격은 언제나 <b>${pct(BLUNT_FLOOR)}</b>는 남습니다.`,
      },
    ],
    dimVision: [
      {
        en: `A cursed monster sees you only when you’re beside it. Farther off it mills about where it was cursed, a few steps now and then, as in Diablo II, and holds its blows and shots.`,
        ko: `저주받은 괴물은 내가 바로 옆에 있을 때만 나를 봅니다. 그보다 멀면 디아블로 II처럼 저주받은 자리 근처를 서성이며 가끔 몇 걸음 움직일 뿐, 공격하지도 쏘지도 않습니다.`,
      },
    ],
    ironMaiden: [
      {
        en: `Only a melee blow comes back, unless you choose Spite: then their missiles and spells do too.`,
        ko: `근접 공격만 되돌아갑니다. ${k('Spite')} 변형을 고르면 투사체와 주문도 되돌아갑니다.`,
      },
      {
        en: `What comes back is physical damage, the blow’s share as in Diablo II: your magic damage bonuses (Energy, Bone Wall) don’t raise it.`,
        ko: `되돌아가는 피해는 물리 피해이며, 디아블로 II처럼 공격의 몫 그대로입니다. 마법 피해 보너스(에너지, ${k('Bone Wall')})는 강화하지 않습니다.`,
      },
      {
        en: `Melee blows on your summons come back too, but never their missiles or spells, Spite or not. It holds on act bosses and every rank alike.`,
        ko: `소환수에게 한 근접 공격도 되돌아가지만, ${k('Spite')} 변형이어도 소환수에게 날아온 투사체와 주문은 되돌아가지 않습니다. 막 우두머리를 포함해 모든 등급에 똑같이 걸립니다.`,
      },
    ],
    terror: [
      {
        en: `Cursed monsters run from you and don’t attack, archers and casters included. While your Attract’s Lure stands they run to it instead, into the pile.`,
        ko: `저주받은 괴물은 나에게서 도망치며 공격하지 않습니다. 궁수와 시전자도 마찬가지입니다. ${k('Attract')}의 유인이 서 있으면 대신 그쪽 무리로 달아납니다.`,
      },
    ],
    lifeTap: [
      {
        en: `Whatever hurts a cursed monster heals you: your skills, your summons, poison, even monsters Confuse turns on it.`,
        ko: `저주받은 괴물이 입는 모든 피해가 나를 회복시킵니다. 기술, 소환수, 독, ${k('Confuse')} 저주로 돌아선 괴물의 공격까지 포함됩니다.`,
      },
      oneMark,
    ],
    raiseSkeleton: [
      {
        en: `A cast can raise more than one, so a larger army fills as fast as a smaller one would.`,
        ko: `한 번 시전에 둘 이상 일어날 수 있어서, 큰 군대도 작은 군대만큼 빨리 채워집니다.`,
      },
      {
        en: `Skeletons pass by monsters immune to physical damage, Burning Dead’s too.`,
        ko: `해골은 물리 면역 괴물을 지나칩니다. ${k('Burning Dead')} 변형도 마찬가지입니다.`,
      },
      physicalGolem,
    ],
    raiseSkeletalMage: [
      {
        en: `Each mage rises with one element at random, fire, cold, lightning or poison, and keeps it. A cold bolt chills; a poison bolt poisons.`,
        ko: `마법학자는 화염, 냉기, 번개, 독 중 원소 하나를 무작위로 가지고 일어나며, 그 원소를 유지합니다. 냉기 화살은 냉각시키고, 독 화살은 중독시킵니다.`,
      },
      {
        en: `A mage passes by monsters immune to its element. Energy raises its bolts.`,
        ko: `마법학자는 자신의 원소에 면역인 괴물을 지나칩니다. 에너지가 화살을 강화합니다.`,
      },
    ],
    clayGolem: [
      {
        en: `One golem stands at a time, two with Twins; a golem of another kind replaces it.`,
        ko: `골렘은 한 번에 하나만 있으며(${k('Twins')} 변형은 둘), 다른 종류의 골렘이 그 자리를 대신합니다.`,
      },
      {
        // literal: src/game/classes/necromancer.ts GOLEM_DAMAGE, monstats' (H) columns over Normal's, rounded
        en: `On Nightmare and Hell, and in the Terror tiers, a golem strikes as Diablo II’s does there, as it stands with its life there: Hell’s blows are 1.43 times Normal’s for a Clay Golem, 1.68 for a Blood Golem, 1.73 for an Iron Golem and 1.76 for a Fire Golem.`,
        ko: `악몽과 지옥, 그리고 공포 영역 단계에서 골렘은 생명력처럼 공격도 디아블로 II의 그곳 수치를 따릅니다. 지옥의 공격은 보통의 ${k('Clay Golem')} 1.43배, ${k('Blood Golem')} 1.68배, ${k('Iron Golem')} 1.73배, ${k('Fire Golem')} 1.76배입니다.`,
      },
      {
        // literal: src/game/classes/necromancer.ts smash() splash 0.6
        en: `Every golem’s blow also strikes the monsters around its target, for <b>60%</b> of it.`,
        ko: `모든 골렘의 공격은 대상 주위의 괴물에게도 그 피해의 <b>60%</b>를 줍니다.`,
      },
      {
        en: `Gear’s +skills raise its blow along Diablo II’s curve, as they raise the Fire Golem’s. The Blood and Iron Golem’s grow as the Clay Golem’s does.`,
        ko: `아이템의 +기술은 ${k('Fire Golem')}처럼 디아블로 II의 곡선을 따라 공격을 강화합니다. ${josa(k('Blood Golem'), WA)} ${k('Iron Golem')}의 공격도 ${k('Clay Golem')}처럼 커집니다.`,
      },
      physicalGolem,
    ],
    bloodGolem: [
      {
        en: `Its healing is a share of its whole blow on its target, whatever the monster resists.`,
        ko: `회복량은 대상에게 한 공격 전체의 일정 비율이며, 괴물의 저항과 상관없습니다.`,
      },
      {
        en: `Strength and Energy raise its blow, and so its healing.`,
        ko: `힘과 에너지가 공격을 강화하므로 회복량도 늘어납니다.`,
      },
    ],
    ironGolem: [
      {
        // literal: src/game/classes/necromancer.ts IRON_GOLEM.thorns 4.35 (skills.txt 150% +15% a level at D2's 20)
        en: `Its Thorns sends <b>435%</b> of each melee blow on it back at the monster that struck, as physical damage, as Diablo II’s does at its 20th level. Missiles and spells don’t come back.`,
        ko: `${josa(k('Thorns'), EUN)} 골렘을 근접 공격한 괴물에게 그 공격의 <b>435%</b>를 물리 피해로 되돌려 줍니다. 디아블로 II의 20레벨과 같습니다. 투사체와 주문은 되돌리지 않습니다.`,
      },
      {
        en: `Strength and Energy raise its blow and its Thorns.`,
        ko: `힘과 에너지가 공격과 ${josa(k('Thorns'), EUL)} 강화합니다.`,
      },
      {
        en: `One an item’s charges raise (Metalgrid’s, Oath’s) sends back Diablo II’s share at the item’s level: <b>${pct(gearIronGolemThorns(1))}</b> and <b>${pct(gearIronGolemThorns(2) - gearIronGolemThorns(1))}</b> more a level.`,
        ko: `아이템의 충전(${k('Metalgrid')}, ${k('Oath')})으로 부른 골렘은 아이템 레벨의 디아블로 II 비율을 되돌려 줍니다. <b>${pct(gearIronGolemThorns(1))}</b>에 레벨마다 <b>${pct(gearIronGolemThorns(2) - gearIronGolemThorns(1))}</b>씩 더해집니다.`,
      },
    ],
    fireGolem: [
      {
        en: `Its blow and its Holy Fire are fire: it passes by fire immunes.`,
        ko: `공격과 ${josa(k('Holy Fire'), EUN)} 화염 피해여서, 화염 면역 괴물은 지나칩니다.`,
      },
      {
        // literal: src/game/classes/necromancer.ts holyFire() half a blow
        en: `Holy Fire burns every monster around it about once a second, for half its blow. Energy raises both.`,
        ko: `${josa(k('Holy Fire'), EUN)} 약 1초마다 주위의 모든 괴물에게 공격의 절반만큼 피해를 줍니다. 에너지가 둘 다 강화합니다.`,
      },
    ],
    boneSpear: [
      {
        en: `Each spear flies at one of the nearest monsters and pierces everything on its line; with fewer monsters, more spears go at the same one.`,
        ko: `창은 가장 가까운 괴물 중 하나를 향해 날아가며 그 선 위의 모든 괴물을 관통합니다. 괴물이 적으면 여러 창이 같은 괴물로 갑니다.`,
      },
      twice,
    ],
    boneSpirit: [
      {
        en: `Each spirit hits only the first monster it touches, never piercing or splashing. On a lone monster every spirit goes for it.`,
        ko: `영혼은 처음 닿은 괴물만 공격하며, 관통하거나 주위에 피해를 주지 않습니다. 괴물이 하나뿐이면 모든 영혼이 그 괴물로 갑니다.`,
      },
      {
        en: `A spirit whose monster dies first flies straight on without looking for another, unless you choose Restless; it still hits the first monster it touches.`,
        ko: `대상이 먼저 죽으면 영혼은 다른 괴물을 찾지 않고 그대로 날아가며(${k('Restless')} 변형은 다름), 처음 닿는 괴물은 여전히 공격합니다.`,
      },
      twice,
    ],
    poisonExplosion: [
      {
        en: `It bursts the fresh corpse nearest a monster in reach, the nearest monster first. With no such corpse it doesn’t cast, unless you choose Fester.`,
        ko: `닿는 괴물 옆의 새 시체를 터뜨리며, 가장 가까운 괴물부터 찾습니다. 그런 시체가 없으면 ${k('Fester')} 변형을 고르지 않는 한 시전되지 않습니다.`,
      },
      {
        en: `It poisons the monsters in its cloud once, as it bursts, and uses up the corpse.`,
        ko: `터질 때 구름 안의 괴물을 한 번 중독시키며, 시체는 사라집니다.`,
      },
      {
        en: `Its poison lasts Diablo II’s <b>${num(ownPoisonTime(1, 1, 1))}</b> seconds, and <b>${num(ownPoisonTime(1, 2, 1) - ownPoisonTime(1, 1, 1))}</b> more for each level gear’s +skills add.`,
        ko: `독은 디아블로 II처럼 <b>${num(ownPoisonTime(1, 1, 1))}</b>초 동안 지속되며, 아이템의 +기술 레벨마다 <b>${num(ownPoisonTime(1, 2, 1) - ownPoisonTime(1, 1, 1))}</b>초씩 늘어납니다.`,
      },
      poisonMastery,
    ],
    poisonNova: [
      {
        en: `It casts only with a monster in its reach, and poisons each monster once as the ring reaches it.`,
        ko: `닿는 거리 안에 괴물이 있을 때만 시전되며, 고리가 닿는 괴물을 각각 한 번 중독시킵니다.`,
      },
      {
        en: `Its ring spreads as far as Diablo II’s, <b>${NOVA_REACH}</b> around you, in a little over a second.`,
        ko: `고리는 디아블로 II처럼 주위 <b>${NOVA_REACH}</b>까지 1초 남짓에 걸쳐 퍼집니다.`,
      },
      {
        en: `Energy raises it. A stronger poison already on a monster stays.`,
        ko: `에너지가 강화합니다. 괴물에게 이미 더 강한 독이 있으면 그 독이 남습니다.`,
      },
      poisonMastery,
    ],
    decrepify: [
      {
        // literal: skills.txt Decrepify, auralencalc ln34 and Param5 -50 (necromancer.ts gearDecrepifyTime, HOR-8038)
        en: `As Diablo II’s, it halves their blows and lasts <b>${num(gearDecrepifyTime(20))}</b> seconds, Diablo II’s at 20 points, and longer with gear’s +skills (each as 4 of Diablo II’s levels). Its reach stays the same.`,
        ko: `디아블로 II처럼 괴물의 공격을 절반으로 줄이고, 디아블로 II의 20포인트와 같은 <b>${num(gearDecrepifyTime(20))}</b>초 동안 지속되며, 아이템의 +기술(하나당 디아블로 II의 4레벨)로 더 길어집니다. 닿는 거리는 그대로입니다.`,
      },
      {
        en: `It holds on act bosses too, slowing them by half. It goes for an act boss or a super unique in reach first.`,
        ko: `막 우두머리에게도 걸려 절반으로 느리게 합니다. 닿는 거리 안의 막 우두머리나 특수 고유 괴물에게 먼저 걸립니다.`,
      },
      {
        en: `Cast by an item (The Reaper’s Toll, Lawbringer), it lands on the monster you hit and lasts Diablo II’s <b>${num(gearDecrepifyTime(1))}</b> seconds and <b>${num(gearDecrepifyTime(2) - gearDecrepifyTime(1))}</b> more a level.`,
        ko: `아이템(${k("The Reaper's Toll")}, ${k('Lawbringer')})이 시전하면 내가 때린 괴물에게 걸리며, 디아블로 II처럼 <b>${num(gearDecrepifyTime(1))}</b>초에 레벨마다 <b>${num(gearDecrepifyTime(2) - gearDecrepifyTime(1))}</b>초씩 더 지속됩니다.`,
      },
    ],
    confuse: [
      {
        en: `Cursed monsters strike the monster nearest them with their own blows, archers and casters with their own missiles. Their blows are their own: your Strength and damage bonuses don’t add to them.`,
        ko: `저주받은 괴물은 가장 가까운 괴물을 자신의 공격으로 칩니다. 궁수와 시전자는 자신의 투사체를 쏩니다. 그 공격은 괴물 자신의 것이어서, 나의 힘과 피해 보너스는 더해지지 않습니다.`,
      },
      {
        en: `Gear’s +skills lengthen it, as Diablo II’s levels do.`,
        ko: `디아블로 II의 레벨처럼 아이템의 +기술이 지속 시간을 늘립니다.`,
      },
    ],
    attract: [
      {
        en: `It marks the monster with the most life in the nearest pack that has no mark yet, never an act boss unless you choose Regicide.`,
        ko: `아직 표식이 없는 가장 가까운 무리에서 생명력이 가장 많은 괴물에게 표식을 남깁니다. 막 우두머리는 ${k('Regicide')} 변형을 고를 때만 고릅니다.`,
      },
      {
        en: `Every monster around the mark turns on it, uniques too, but not act bosses, nor monsters another of your curses is steering.`,
        ko: `표식 주위의 모든 괴물이 표식을 공격합니다. 고유 괴물도 그렇지만, 막 우두머리와 다른 저주가 방향을 정하고 있는 괴물은 아닙니다.`,
      },
      {
        en: `When the mark dies, the curse passes to the monster with the most life around it, for the time it had left. Gear’s +skills lengthen it.`,
        ko: `표식이 죽으면 저주는 남은 시간 동안 그 주위에서 최대 생명력이 가장 많은 괴물로 넘어갑니다. 아이템의 +기술이 지속 시간을 늘립니다.`,
      },
      {
        en: `Lure’s totem draws every monster in reach, uniques and their minions too, as Grim Ward’s Lure does, act bosses aside. Gear’s +skills draw from farther and for longer too.`,
        ko: `${k('Lure')}의 토템은 ${k('Grim Ward')}의 유인처럼 범위 안의 모든 괴물을 끌어당기며, 고유 괴물과 그 부하도 포함됩니다. 막 우두머리는 예외입니다. 아이템의 +기술로도 더 멀리서 더 오래 끌어당깁니다.`,
      },
    ],
    revive: [
      {
        en: `It raises normal monsters and champions only: never uniques, act bosses, or monsters that can’t walk.`,
        ko: `일반 괴물과 정예 괴물만 되살립니다. 고유 괴물, 막 우두머리, 걷지 못하는 괴물은 되살리지 않습니다.`,
      },
      {
        en: `A revived monster strikes with its own blow, as hard as it hit you at its level and tier, and has <b>${REVIVE_LIFE}</b> times its own life, as in Diablo II. Past Terror tier <b>${TURNED_CEILING_TIER}</b> both stay at that tier’s, its life still growing as your other summons’ does: its blow grows with your skill, never the tier. Strength and Energy raise its blow.`,
        ko: `되살린 괴물은 디아블로 II처럼 자신의 공격으로, 그 레벨과 단계에서 나를 때리던 만큼 세게 싸우며 생명력이 원래의 <b>${REVIVE_LIFE}</b>배입니다. 공포 영역 <b>${TURNED_CEILING_TIER}</b>단계를 넘으면 둘 다 그 단계의 것에 머물며, 생명력은 다른 소환수처럼 계속 늘어납니다. 공격은 단계가 아니라 기술로 강해집니다. 힘과 에너지가 공격을 강화합니다.`,
      },
      {
        en: `As in Diablo II, it walks <b>${pct(REVIVE_VELOCITY - 1)}</b> faster than it did alive.`,
        ko: `디아블로 II처럼 살아 있을 때보다 <b>${pct(REVIVE_VELOCITY - 1)}</b> 빠르게 걷습니다.`,
      },
      {
        en: `Each cast also keeps up to <b>${ARMY_SKELETONS}</b> skeletons, a stronger Raise Skeleton’s, under Raise Skeleton’s skill modifier.`,
        ko: `시전할 때마다 해골도 최대 <b>${ARMY_SKELETONS}</b>마리까지 유지합니다. 더 강한 ${k('Raise Skeleton')}의 해골이며, ${k('Raise Skeleton')}의 기술 변형을 따릅니다.`,
      },
      {
        en: `Gear’s +skills raise its army’s blows at least as much as they raise Raise Skeleton’s.`,
        ko: `아이템의 +기술은 군대의 공격을 적어도 ${k('Raise Skeleton')}만큼 강화합니다.`,
      },
      {
        en: `Gear’s +skills raise more of them at Raise Skeleton’s pace, one more every three levels: <b>${REVIVES}</b> on its own, <b>${reviveCap(REVIVES, 30)}</b> at +30, <b>${reviveCap(REVIVES, 120)}</b> at +120. Each one carries the rest in its blow and life: at +120 each has <b>${num(reviveFold(REVIVES, 120))}</b> times its own. Legion’s and Champion’s counts grow in the same share.`,
        ko: `아이템의 +기술은 ${k('Raise Skeleton')}과 같은 속도로, 세 레벨마다 하나씩 더 되살립니다. 기술만으로는 <b>${REVIVES}</b>마리, +30에서 <b>${reviveCap(REVIVES, 30)}</b>마리, +120에서 <b>${reviveCap(REVIVES, 120)}</b>마리입니다. 나머지는 각각의 공격과 생명력에 실립니다. +120이면 각각 <b>${num(reviveFold(REVIVES, 120))}</b>배입니다. ${josa(k('Legion'), WA)} ${k('Champion')}의 수도 같은 비율로 늘어납니다.`,
      },
      {
        en: `Cast from an item (Eternity, Harmony, Blood Raven’s Charge), it is Diablo II’s Revive and nothing more: the slain monsters rise, up to as many as the item’s level, with no skeletons and none of your skill modifiers.`,
        ko: `아이템(${k('Eternity')}, ${k('Harmony')}, ${k("Blood Raven's Charge")})이 시전하면 디아블로 II의 ${k('Revive')} 그대로입니다. 쓰러진 괴물만 아이템 레벨만큼까지 되살아나고, 해골은 나오지 않으며 기술 변형도 적용되지 않습니다.`,
      },
    ],
    boneArmor: [
      {
        en: `It takes <b>${boneArmor(1)}%</b> off every physical blow at level 1 and <b>${boneArmor(5)}%</b> at level 5, more with gear’s +skills.`,
        ko: `모든 물리 공격의 피해를 1레벨에서 <b>${boneArmor(1)}%</b>, 5레벨에서 <b>${boneArmor(5)}%</b> 줄이며, 아이템의 +기술로 더 줄입니다.`,
      },
      {
        en: `Unlike Diablo II, it is a passive, always on. It is Damage Reduced: it adds to your items’, up to the cap of <b>${MAX_DAMAGE_REDUCTION}%</b>, <b>${TERROR_CAPS.damageReduced}%</b> in Terror.`,
        ko: `디아블로 II와 달리 언제나 켜진 지속 효과입니다. 피해 감소 수치여서 아이템의 피해 감소와 더해지며, 최대 <b>${MAX_DAMAGE_REDUCTION}%</b>(공포 영역에서는 <b>${TERROR_CAPS.damageReduced}%</b>)입니다.`,
      },
      {
        en: `Its bone also takes all of every physical hit before your life, as Diablo II’s, until it has taken <b>${bone(1)}</b> at level 1 and <b>${bone(5)}</b> at level 5, and <b>${bone(1, 1) - bone(1)}</b> more a Diablo II level of Bone Wall and of Bone Prison you learned: <b>${bone(5, 20)}</b> with Bone Wall at level 5, <b>${bone(5, 40)}</b> with Bone Prison at level 8 too (items’ +skills on them don’t count). Fire, cold, lightning, poison and magic pass it by. It grows back whole in <b>${BONE_REGROW}</b> seconds, where Diablo II’s comes back as you cast it again.`,
        ko: `뼈가 생명력보다 먼저 물리 공격의 피해를 디아블로 II처럼 모두 받아 내며, 1레벨에서 <b>${bone(1)}</b>, 5레벨에서 <b>${bone(5)}</b>까지 받습니다. 배운 ${josa(k('Bone Wall'), WA)} ${k('Bone Prison')}의 디아블로 II 레벨마다 <b>${bone(1, 1) - bone(1)}</b>씩 늘어나, ${k('Bone Wall')} 5레벨이면 <b>${bone(5, 20)}</b>, ${k('Bone Prison')} 8레벨까지 더하면 <b>${bone(5, 40)}</b>입니다(이 기술들에 대한 아이템의 +기술은 계산되지 않습니다). 화염, 냉기, 번개, 독, 마법 피해는 받지 않습니다. <b>${BONE_REGROW}</b>초 만에 다시 다 자라나며, 디아블로 II의 뼈 갑옷은 다시 시전해야 돌아옵니다.`,
      },
      {
        en: `An item that casts Bone Armor gives it to any class, its bone too, for <b>${ARMOR_HOLD}</b> seconds, at the item’s level or yours where yours is higher.`,
        ko: `${josa(k('Bone Armor'), EUL)} 시전하는 아이템은 어느 직업에게나 뼈까지 포함한 이 효과를 <b>${ARMOR_HOLD}</b>초 동안 주며, 아이템 레벨과 내 레벨 중 높은 쪽이 적용됩니다.`,
      },
    ],
    boneWall: [
      {
        en: `Unlike Diablo II, it is a passive: no wall rises. Its +magic damage counts for all your magic damage beside its synergies, but not Iron Maiden’s returned blows.`,
        ko: `디아블로 II와 달리 지속 효과여서 벽이 솟아오르지 않습니다. 마법 피해 증가는 시너지와 따로 모든 마법 피해에 적용되지만, ${k('Iron Maiden')}의 되돌리는 피해에는 적용되지 않습니다.`,
      },
      {
        en: `It is also the bone spells’ mastery, as Skeleton Mastery is your summons’: Teeth, Bone Spear and Bone Spirit deal <b>${spellMastery(1)}%</b> more a level of it, <b>${spellMastery(5)}%</b> at level 5, more with every level items’ +skills add.`,
        ko: `${josa(k('Skeleton Mastery'), I)} 소환수의 숙련이듯 뼈 주문의 숙련이기도 합니다. ${k('Teeth')}, ${k('Bone Spear')}, ${josa(k('Bone Spirit'), I)} 레벨마다 <b>${spellMastery(1)}%</b>, 5레벨에서 <b>${spellMastery(5)}%</b> 더 큰 피해를 주며, 아이템의 +기술이 올리는 레벨마다 더 커집니다.`,
      },
    ],
    lowerResist: [
      {
        en: `Unlike Diablo II’s curse, it is a passive: on every monster at once, act bosses too, all the time, beside your curses.`,
        ko: `디아블로 II의 저주와 달리 지속 효과입니다. 막 우두머리를 포함한 모든 괴물에게 언제나 적용되며, 다른 저주와 함께 걸립니다.`,
      },
      {
        en: `Gear’s +skills raise it past level 5: <b>${lowerResistOf(6)}%</b> at level 6.`,
        ko: `아이템의 +기술로 레벨 5를 넘어 오릅니다. 레벨 6에서 <b>${lowerResistOf(6)}%</b>입니다.`,
      },
      {
        en: `It is also your poison spells’ mastery, as Skeleton Mastery is your summons’: Poison Dagger’s poison, Poison Explosion and Poison Nova deal <b>${spellMastery(1)}%</b> more a level of it, <b>${spellMastery(5)}%</b> at level 5, more with every level items’ +skills add.`,
        ko: `${josa(k('Skeleton Mastery'), I)} 소환수의 숙련이듯 독 주문의 숙련이기도 합니다. ${k('Poison Dagger')}의 독, ${k('Poison Explosion')}, ${josa(k('Poison Nova'), I)} 레벨마다 <b>${spellMastery(1)}%</b>, 5레벨에서 <b>${spellMastery(5)}%</b> 더 큰 피해를 주며, 아이템의 +기술이 올리는 레벨마다 더 커집니다.`,
      },
    ],
    skeletonMastery: [
      {
        en: `It raises Revive’s skeletons and revived monsters too, but not golems. Gear’s +skills raise it past level 5.`,
        ko: `${k('Revive')}의 해골과 되살린 괴물도 강화하지만, 골렘은 강화하지 않습니다. 아이템의 +기술로 레벨 5를 넘어 오릅니다.`,
      },
    ],
    golemMastery: [
      {
        en: `It raises every golem, both of Twins’ too. Its speed is their walk, on Diablo II’s curve: each level adds less.`,
        ko: `모든 골렘을 강화하며, ${k('Twins')} 변형의 두 골렘도 마찬가지입니다. 속도는 걷는 속도이며, 디아블로 II의 곡선을 따라 레벨마다 덜 늘어납니다.`,
      },
    ],
    summonResist: [
      {
        en: `It cuts the fire, cold, lightning and poison damage that lands on your summons, from any monster, as Diablo II’s does.`,
        ko: `디아블로 II처럼 어느 괴물에게서든 소환수가 받는 화염, 냉기, 번개, 독 피해를 줄입니다.`,
      },
      {
        en: `Physical and magic damage it leaves alone.`,
        ko: `물리 피해와 마법 피해는 줄이지 않습니다.`,
      },
    ],
  };
}

export const notes: ClassNotes = {
  covers: [
    'src/game/terrorCaps.ts',
    'src/game/classes/necromancer.ts',
    'src/game/classes/kit.ts',
    'src/game/config.ts',
    'src/game/classes/reqLevels.ts',
    'src/game/skills.ts',
    'src/game/upgrades.ts',
    'src/game/minions.ts',
    'src/game/combat.ts',
    'src/game/afflictions.ts',
    'src/game/difficulty.ts',
    'src/game/life.ts',
    'src/game/terror.ts',
    'src/game/items.ts',
    'src/game/enemies.ts',
    'src/game/effects.ts',
    'src/game/gearHooks.ts',
    'src/game/skillModTable.ts',
  ],
  checked: '4c87bb0ad',
  overview: (_d: WikiData) => necroOverview(),
  notes: (_d: WikiData) => necroNotes(),
};
