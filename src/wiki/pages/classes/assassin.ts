// The Assassin's written notes (HOR-3884): her class page's overview, and "In this game" on each of her skills' and
// passives' pages, for what their generated lines can't say: how each scales, what it does differently from Diablo II
// and its exceptions. Every number is the game's own, imported or worked out by its functions.
import { TERROR_CAPS } from '../../../game/terrorCaps.ts';
import { assassin, BLADE_PACE, BLADE_SYNERGY, FIRE_TRAP_BOOST, ELEMENT_WEAPON_SHARE, MASTER_SKILL_SHARE, WARRIOR_SKILL_SHARE, gearCloakDefense, gearCloakTime, INFERNO_EVERY, shadowLife, TRAP_BOOST, PHOENIX_FREEZE, PHOENIX_PACE, SENTRY_EVERY, TRAP_PACE, WAKE_EVERY } from '../../../game/classes/assassin.ts';
import { CASTER_GEAR_D2_LEVELS } from '../../../game/classes/d2Damage.ts';
import { SYNERGY_SCALE } from '../../../game/classes/kit.ts';
import { FIRST_CARD_EXCEPTIONS, REQ_LEVELS } from '../../../game/classes/reqLevels.ts';
import { d2Level, VENOM_SECONDS } from '../../../game/gearHooks.ts';
import { MAX_DAMAGE_REDUCTION } from '../../../game/items.ts';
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
/** The percents in a game line, in order: "+70% movement speed ... 30% shorter recharge" → [70, 30]. */
const percentsIn = (line: string) => [...line.matchAll(/(\d+)%/g)].map((m) => Number(m[1]));
const sec = (x: number) => String(Number(x.toFixed(2)));

// literal: src/game/classes/assassin.ts MAX_TRAPS (line 90): five traps stand at once, as D2's petmax.
const MAX_TRAPS = 5;
/** Shadow Warrior's life for a level-99 hero at its level `l` of 8, as its card gives it. */
const warriorLife99 = (l: number) => Math.round(shadowLife(99, d2Level(l, 8)));

export const notes: ClassNotes = {
  covers: [
    'src/game/terrorCaps.ts',
    'src/game/classes/assassin.ts',
    'src/game/classes/kit.ts',
    'src/game/classes/reqLevels.ts',
    'src/game/minions.ts',
    'src/game/strikes.ts',
    'src/game/combat.ts',
    'src/game/afflictions.ts',
    'src/game/effects.ts',
    'src/game/enemies.ts',
    'src/game/fcr.ts',
    'src/game/skills.ts',
    'src/game/upgrades.ts',
    'src/game/terror.ts',
    'src/game/classes/sorceress.ts',
    'src/game/difficulty.ts',
    'src/game/items.ts',
    'src/game/gearHooks.ts',
    'src/game/frw.ts',
    'src/game/monsterMissiles.ts',
  ],
  checked: '4c87bb0ad',

  overview(d: WikiData): Section[] {
    const c = d.classes.find((x) => x.id === 'assassin')!;
    const tree = (i: number) => ({ en: c.trees[i].en, ko: c.trees[i].ko ?? c.trees[i].en });
    const [traps, shadow, martial] = [tree(0), tree(1), tree(2)];
    const first = FIRST_CARD_EXCEPTIONS.assassin;
    const firstName = first ? c.skills.find((x) => x.id === first)!.name.en : '';
    const pace = Math.round((TRAP_PACE - 1) * 100);
    return [
      {
        id: 'how-you-play',
        title: L('How you play', '플레이 방식'),
        rules: [
          L(
            `Your skills cast on their own. Your ${traps.en} set down traps in the thickest pack nearby that fire on their own, and throw fire bombs, webs of sparks and blades.`,
            `기술은 저절로 시전됩니다. ${josa(traps.ko, EUN)} 근처에서 가장 빽빽한 무리 한가운데에 스스로 공격하는 함정을 설치하고, 화염 폭탄, 감전 그물, 칼날을 던집니다.`,
          ),
          L(
            `Your ${martial.en} are claw blows and kicks at the toughest monster in reach: an act boss, then a unique, then a champion, then the nearest. They cast only when a monster is in reach, but Dragon Flight first flies to one.`,
            `${josa(martial.ko, EUN)} 닿는 거리에서 가장 강한 괴물을 노리는 손톱 공격과 발차기입니다. 막 우두머리, 고유 괴물, 정예 괴물, 가장 가까운 괴물 순입니다. 닿는 거리에 괴물이 있을 때만 시전되지만, ${josa(ko('Dragon Flight'), EUN)} 먼저 괴물에게 날아갑니다.`,
          ),
          L(
            `Your ${shadow.en} are blows of the mind, Cloak of Shadows, your shadow that fights beside you, and your passives.`,
            `${josa(shadow.ko, EUN)} 정신 공격, ${ko('Cloak of Shadows')}, 곁에서 싸우는 그림자, 그리고 지속 효과입니다.`,
          ),
          L(
            `Burst of Speed, Fade, Venom, Claw Mastery and Weapon Block are passives here: they work all the time, with no cast.`,
            `${ko('Burst of Speed')}, ${ko('Fade')}, ${ko('Venom')}, ${josa(ko('Claw Mastery'), WA)} ${josa(ko('Weapon Block'), EUN)} 이 게임에서 지속 효과입니다. 시전 없이 항상 작동합니다.`,
          ),
          L(
            `Gear’s +skills raise what your damage skills deal. How many bombs, webs, shots and kicks they have, how long they last and their recharge stay those of the level you learned.`,
            `장비의 +기술은 피해 기술이 주는 피해를 올립니다. 폭탄, 그물, 사격, 발차기의 수, 지속 시간, 재사용 대기 시간은 배운 레벨의 것 그대로입니다.`,
          ),
          L(
            `Your traps, blades, Psychic Hammer and Mind Blast grow with +skills along Diablo II’s curve where it gives more, each +1 worth <b>${CASTER_GEAR_D2_LEVELS}</b> of Diablo II’s levels, more than for the Amazon or the Barbarian (see <a href="@wiki/damage/#your-damage">Damage</a>).`,
            `덫, 칼날, ${ko('Psychic Hammer')}, ${josa(ko('Mind Blast'), EUN)} 디아블로 II의 곡선이 더 클 때 그 곡선을 따라 +기술로 커지며, +1은 디아블로 II의 <b>${CASTER_GEAR_D2_LEVELS}</b>레벨에 해당해 아마존이나 야만용사보다 많습니다(<a href="@wiki/damage/#your-damage">피해</a> 참고).`,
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
        id: 'martial-arts',
        title: L('Charges and finishers', '충전과 마무리 기술'),
        rules: [
          L(
            `Tiger Strike, Cobra Strike, Fists of Fire and their evolutions are charge-ups: each blow adds a charge, up to three. Unlike Diablo II, a charge-up’s own fourth blow releases its three charges.`,
            `${ko('Tiger Strike')}, ${ko('Cobra Strike')}, ${josa(ko('Fists of Fire'), WA)} 그 진화 기술은 충전 기술입니다. 공격마다 충전이 하나씩 쌓이며 최대 세 개입니다. 디아블로 II와 달리 충전 기술의 네 번째 공격이 스스로 세 충전을 해방합니다.`,
          ),
          L(
            `The finishers, Dragon Talon, Dragon Claw, Dragon Tail and Dragon Flight, release every charge you hold, of every skill, onto what they hit, as in Diablo II. Each release deals its own skill’s damage, of its own element.`,
            `마무리 기술인 ${ko('Dragon Talon')}, ${ko('Dragon Claw')}, ${josa(ko('Dragon Tail'), WA)} ${josa(ko('Dragon Flight'), EUN)} 디아블로 II처럼 쌓인 모든 기술의 충전을 맞힌 괴물에게 해방합니다. 각 해방은 자기 기술의 원소로 자기 기술의 피해를 줍니다.`,
          ),
          L(
            `Charges stay until they’re released. An item’s chance for finishing moves to not consume charges (Mosaic) rolls for each skill’s charges a release lets go: the ones it keeps are released again by your next blow that releases.`,
            `충전은 해방될 때까지 남아 있습니다. 마무리 기술이 충전을 소모하지 않을 확률을 주는 아이템(${ko('Mosaic')})은 해방하는 기술의 충전마다 굴려지며, 남은 충전은 다음 해방 공격이 다시 해방합니다.`,
          ),
          L(
            `An item’s chance for finishing moves to not consume charges (Mosaic’s) rolls for each skill’s charges a finisher lets go, and for a charge-up’s own fourth blow too: charges kept are let go again by the next.`,
            `아이템의 마무리 기술이 충전을 소모하지 않을 확률(${ko('Mosaic')})은 마무리 기술이 해방하는 기술별 충전마다, 그리고 충전 기술 자신의 네 번째 공격에도 굴려집니다. 남은 충전은 다음 공격에 다시 해방됩니다.`,
          ),
          L(
            `Your claw blows and kicks are physical weapon blows, whatever the skill: their fire, lightning or cold is in what they release. You aim them past monsters they can’t hurt: one immune to physical damage, unless your weapon adds an element it takes, or what the blow releases does: a charge-up’s own charges, or every charge a finisher lets go.`,
            `손톱 공격과 발차기는 기술과 상관없이 물리 무기 공격입니다. 화염, 번개, 냉기는 해방하는 효과에 있습니다. 피해를 줄 수 없는 괴물은 지나쳐 조준합니다. 물리 면역 괴물이 그렇지만, 무기가 그 괴물이 받는 원소를 더하거나 그 공격이 해방하는 충전(충전 기술 자신의 충전, 마무리 기술이 해방하는 모든 충전)이 피해를 줄 수 있으면 지나치지 않습니다.`,
          ),
          L(
            `What your charges release in fire, lightning or cold takes your Strength, Dexterity, physical masteries and items’ +% Damage as well as that element’s own bonuses.`,
            `충전이 해방하는 화염, 번개, 냉기 피해는 그 원소의 보너스에 더해 힘, 민첩, 물리 숙련, 아이템의 +% 피해도 받습니다.`,
          ),
          L(
            `Unlike Diablo II, your weapon’s Attack Damage multiplies it too: <b>${Math.round(ELEMENT_WEAPON_SHARE * 100)}%</b> of what your weapon and its Enhanced Damage add past its base, so tempering your weapon raises your charges as it raises your blows.`,
            `디아블로 II와 달리 무기의 공격 피해도 이 피해를 곱합니다. 무기와 그 피해 증가가 기본을 넘어 더하는 것의 <b>${Math.round(ELEMENT_WEAPON_SHARE * 100)}%</b>이므로, 무기를 담금질하면 공격처럼 충전도 강해집니다.`,
          ),
          L(
            `Gear’s +skills raise what Fists of Fire, Claws of Thunder, Blades of Ice and Phoenix Strike release along Diablo II’s own damage curve for it, as they raise your traps: it is skill damage in Diablo II. As in Diablo II, a charge-up’s claw blow adds no +% damage of its own: its physical damage is your claw’s at every level.`,
            `아이템의 +기술은 화염의 주먹, 천둥의 손톱, 얼음 칼날, 불사조 일격이 해방하는 피해를 함정처럼 디아블로 II 자체의 피해 곡선대로 올립니다. 디아블로 II에서 기술 피해이기 때문입니다. 디아블로 II처럼 충전 기술의 손톱 공격은 자체 +% 피해가 없어, 물리 피해는 모든 레벨에서 손톱 무기의 피해입니다.`,
          ),
          L(
            `With a claw in each hand, each strikes with its own damage, elements, leech, Crushing Blow, Deadly Strike and the rest. Fists of Fire, Claws of Thunder and Blades of Ice strike with each in turn, and Dragon Claw’s second blow is the left claw’s. Your other blows are the right claw’s.`,
            `양손에 손톱 무기를 들면 각 손톱은 그 무기의 피해, 원소 피해, 생명력 훔치기, 강타, 치명적 공격 등으로 공격합니다. ${ko('Fists of Fire')}, ${josa(ko('Claws of Thunder'), WA)} ${josa(ko('Blades of Ice'), EUN)} 양손으로 번갈아 공격하고, ${ko('Dragon Claw')}의 두 번째 공격은 왼손 무기로 합니다. 다른 공격은 오른손 무기로 합니다.`,
          ),
        ],
      },
      {
        id: 'traps',
        title: L('Traps', ko('Traps')),
        rules: [
          L(
            `A trap is thrown into the middle of the thickest pack within its throw, the pile a Compel drew or the densest knot nearby. It fires at monsters within its own range, passing by those immune to it, and waits while none is there.`,
            `함정은 던질 수 있는 거리 안에서 가장 빽빽한 무리, 곧 ${ko('Compel')}이 모은 무리나 근처의 가장 촘촘한 곳의 한가운데로 던져집니다. 자기 사거리 안의 괴물을 공격하며 면역인 괴물은 지나치고, 괴물이 없으면 기다립니다.`,
          ),
          L(
            `<b>${MAX_TRAPS}</b> traps stand at once, and one more for each other kind standing. With every place taken, a trap of a deeper evolution takes the place of the shallowest one, and one no deeper waits. The last trap of a kind keeps its kind’s place, and Lightning Sentry counts as deep as Death Sentry, so each fires all its shots.`,
            `함정은 동시에 <b>${MAX_TRAPS}</b>개까지 설치되며, 서 있는 다른 종류마다 하나씩 더 설치됩니다. 자리가 모두 차면 더 깊이 진화한 함정이 가장 얕은 함정의 자리를 차지하고, 더 깊지 않은 함정은 기다립니다. 한 종류의 마지막 함정은 그 종류의 자리를 지키고, ${josa(ko('Lightning Sentry'), EUN)} ${ko('Death Sentry')}만큼 깊이 진화한 것으로 치므로, 둘 다 사격을 모두 마칩니다.`,
          ),
          L(
            `A trap falls once its shots are spent, after a while, or when you run far from it. Blade Sentinel’s blade takes a trap’s place too.`,
            `함정은 사격을 다 쓰거나, 시간이 지나거나, 멀리 떨어지면 사라집니다. ${ko('Blade Sentinel')}의 칼날도 함정 자리를 하나 차지합니다.`,
          ),
          L(
            `A trap your items lay takes only a free place, and yours takes its place first.`,
            `아이템이 설치하는 함정은 빈 자리만 차지하며, 내 함정이 그 자리를 먼저 차지합니다.`,
          ),
          L(
            `Faster Cast Rate sets traps down sooner, but a standing trap fires at its own pace.`,
            `${josa(ko('Faster Cast Rate'), EUN)} 함정을 더 자주 설치하게 하지만, 서 있는 함정은 자기 속도로 공격합니다.`,
          ),
          L(
            `Unlike Diablo II, your traps’ fire and lightning take what your charges’ do: Energy and that element’s bonuses, your Strength, Dexterity, physical masteries and items’ +% Damage, and <b>${Math.round(ELEMENT_WEAPON_SHARE * 100)}%</b> of your weapon’s Attack Damage past its base, multiplying them.`,
            `디아블로 II와 달리 함정의 화염과 번개는 충전과 같은 것을 받습니다. 에너지와 그 원소의 보너스, 힘, 민첩, 물리 숙련, 아이템의 +% 피해, 그리고 기본을 넘는 무기 공격 피해의 <b>${Math.round(ELEMENT_WEAPON_SHARE * 100)}%</b>가 곱해집니다.`,
          ),
          L(
            `What a trap kills is its own kill: your items’ effects on a kill come only from your own.`,
            `함정이 처치한 괴물은 함정의 처치입니다. 아이템의 처치 시 효과는 직접 처치했을 때만 일어납니다.`,
          ),
          L(
            `As in Diablo II, a trap fires more with your other traps learned: Death Sentry 1 more shot for every 3 of Fire Blast’s Diablo II points, Charged Bolt Sentry 1 more burst for every 4 of Lightning Sentry’s and 1 more bolt for every 3 of Shock Web’s, and Wake of Inferno breathes longer and further with Wake of Fire. A maxed skill is Diablo II’s 20 points, an evolution’s base too.`,
            `디아블로 II처럼 다른 덫을 배우면 덫이 더 많이 쏩니다. ${josa(ko('Death Sentry'), EUN)} ${ko('Fire Blast')}의 디아블로 II 포인트 3마다 1회, ${josa(ko('Charged Bolt Sentry'), EUN)} ${ko('Lightning Sentry')} 4마다 1회 더, ${ko('Shock Web')} 3마다 번개 줄기 1개 더 쏘며, ${josa(ko('Wake of Inferno'), EUN)} ${ko('Wake of Fire')}로 더 길고 멀리 뿜습니다. 최대 레벨 기술은 디아블로 II의 20포인트이고, 진화한 기술의 이전 기술도 마찬가지입니다.`,
          ),
          L(
            `Unlike Diablo II, every trap, fire bomb and web deals <b>${Math.round((TRAP_BOOST - 1) * 100)}%</b> more than Diablo II’s, against your other skills.`,
            `디아블로 II와 달리 모든 덫, 화염 폭탄, 그물이 다른 기술에 견주어 디아블로 II보다 <b>${Math.round((TRAP_BOOST - 1) * 100)}%</b> 더 많은 피해를 줍니다.`,
          ),
          L(
            `Wake of Fire, Wake of Inferno, Lightning Sentry and Death Sentry deal a further <b>${pace}%</b> more on top.`,
            `${ko('Wake of Fire')}, ${ko('Wake of Inferno')}, ${josa(ko('Lightning Sentry'), WA)} ${josa(ko('Death Sentry'), EUN)} 그 위에 <b>${pace}%</b> 더 많은 피해를 줍니다.`,
          ),
          L(
            `Your fire traps, Fire Blast, Wake of Fire and Wake of Inferno, deal a further <b>${Math.round((FIRE_TRAP_BOOST - 1) * 100)}%</b> more than your other traps.`,
            `화염 덫인 ${ko('Fire Blast')}, ${josa(ko('Wake of Fire'), WA)} ${josa(ko('Wake of Inferno'), EUN)} 다른 덫보다 <b>${Math.round((FIRE_TRAP_BOOST - 1) * 100)}%</b> 더 많은 피해를 줍니다.`,
          ),
        ],
      },
      {
        id: 'shadows',
        title: L('Your shadows', '그림자'),
        rules: [
          L(
            `One shadow stands at a time: the Shadow Warrior, or the Shadow Master in its place. Most monsters go for it as for you when it stands nearer them, and strike it, and their missiles hit it. Its life grows in a Terror tier, as every summon’s. When it falls, the next cast raises a new one.`,
            `그림자는 한 번에 하나만 섭니다. ${ko('Shadow Warrior')}, 또는 그 자리를 대신하는 ${ko('Shadow Master')}입니다. 대부분의 괴물은 그림자가 더 가까이 있으면 영웅처럼 그림자를 노려 공격하며, 투사체도 그림자를 맞힙니다. 공포 영역 단계에서는 모든 소환수처럼 생명력이 늘어납니다. 쓰러지면 다음 시전에 새로 나타납니다.`,
          ),
          L(
            `As in Diablo II, it fights with the skills of the shadows’ list that you use: Fists of Fire, Claws of Thunder, Blades of Ice, Dragon Claw, Dragon Flight and Blade Fury. Three claw blows charge up, then Dragon Claw’s two blows or Dragon Flight’s leap and fiery kick (its fourth blow, with neither) let the charges go as one of your charge-ups does, each in turn, then it throws a volley of Blade Fury’s blades. Each deals what your own last cast of it dealt: the Shadow Warrior <b>${Math.round(WARRIOR_SKILL_SHARE * 100)}%</b>, the Shadow Master <b>${Math.round(MASTER_SKILL_SHARE * 100)}%</b>. Unlike Diablo II, the Shadow Master uses yours too, rather than picking its own.`,
            `디아블로 II처럼 그림자는 그림자 목록 중 당신이 쓰는 기술로 싸웁니다. ${ko('Fists of Fire')}, ${ko('Claws of Thunder')}, ${ko('Blades of Ice')}, ${ko('Dragon Claw')}, ${josa(ko('Dragon Flight'), WA)} ${ko('Blade Fury')}입니다. 손톱 공격 세 번으로 충전한 뒤 ${ko('Dragon Claw')}의 두 번 공격이나 ${ko('Dragon Flight')}의 도약과 불타는 발차기(둘 다 없으면 네 번째 공격)로 충전을 당신의 충전 기술처럼 번갈아 해방하고, 이어서 ${ko('Blade Fury')}의 칼날을 한 번 던집니다. 각각 당신이 마지막으로 시전했을 때의 피해를 줍니다. ${josa(ko('Shadow Warrior'), EUN)} <b>${Math.round(WARRIOR_SKILL_SHARE * 100)}%</b>, ${josa(ko('Shadow Master'), EUN)} <b>${Math.round(MASTER_SKILL_SHARE * 100)}%</b>입니다. 디아블로 II와 달리 ${ko('Shadow Master')}도 스스로 고르지 않고 당신의 기술을 씁니다.`,
          ),
          L(
            `With none of them, it strikes with its claw and every third blow kicks. Its blows take your weapon’s Attack Damage, as Diablo II arms it with your weapon (see <a href="@wiki/damage/#your-damage">Damage</a>).`,
            `그 기술을 하나도 쓰지 않으면 그림자는 손톱으로 공격하고 세 번째 공격마다 발차기를 합니다. 디아블로 II처럼 영웅의 무기를 들고 있어, 그림자의 공격은 무기의 공격 피해를 받습니다(<a href="@wiki/damage/#your-damage">피해</a> 참고).`,
          ),
          L(
            `Unlike Diablo II, it walks through you rather than stopping at your back. It fights near you and appears at your side once you leave it off the screen.`,
            `디아블로 II와 달리 영웅 뒤에서 멈추지 않고 영웅을 통과해 걷습니다. 영웅 근처에서 싸우며, 화면 밖으로 벗어나면 영웅 옆에 나타납니다.`,
          ),
          L(
            `As in Diablo II, an aura from your side, your mercenary’s or your gear’s, reaches it within its radius as it reaches you: Defiance makes physical blows on it hurt less, Prayer heals it, Thorns strikes back at what hits it in melee and Fanaticism quickens its attacks (see <a href="@wiki/mercenaries/#desert">Mercenaries</a>). Your gear’s Heart of Wolverine raises the physical damage of its blows, as Diablo II’s Wolverine Aura lifts every ally.`,
            `디아블로 II처럼 용병이나 장비의 오라는 범위 안의 그림자에게도 영웅과 똑같이 닿습니다. ${josa(ko('Defiance'), EUN)} 그림자가 받는 물리 공격의 피해를 줄이고, ${josa(ko('Prayer'), EUN)} 그림자를 회복시키며, ${josa(ko('Thorns'), EUN)} 그림자를 근접 공격한 괴물에게 피해를 되돌리고, ${josa(ko('Fanaticism'), EUN)} 그림자의 공격을 빠르게 합니다(<a href="@wiki/mercenaries/#desert">용병</a> 참고). 장비의 ${josa(ko('Heart of Wolverine'), EUN)} 디아블로 II의 울버린 오라가 모든 아군을 강화하듯 그림자 공격의 물리 피해를 올립니다.`,
          ),
          L(
            `As every summon’s physical blows, its blows take Heart of Wolverine’s damage from your gear.`,
            `모든 소환수의 물리 공격처럼, 그림자의 공격도 장비에서 오는 ${ko('Heart of Wolverine')}의 피해 보너스를 받습니다.`,
          ),
        ],
      },
    ];
  },

  notes(): Record<string, Line[]> {
    const fireImmune = HELL_OPENING_IMMUNE.map((e) => ELEMENTS[e]);
    const blockMost = percentsIn(assassin.passives.weaponBlock.at!(1000))[0];
    const quick = percentsIn(assassin.passives.quickness.at!(1000));
    const [speedMost, rechargeMost] = [quick[0], quick.at(-1)];
    /** Fade's shorter curses at level `l`: its line's third percent. */
    const fadeCurse = (l: number) => percentsIn(assassin.passives.fade.at!(l))[2];
    /** Claw Mastery's +% damage at level `l`: its line's first percent. */
    const clawDamage = (l: number) => percentsIn(assassin.passives.clawMastery.at!(l))[0];
    const hellSecond = L(
      `In Hell, when it’s your run’s first skill, a second first pick follows from your other trees: Hell’s first area is mostly immune to ${fireImmune.map((e) => e.en.toLowerCase()).join(' and ')}.`,
      `지옥에서 이 기술이 그 판의 첫 기술이면 다른 트리에서 첫 선택을 한 번 더 합니다. 지옥의 첫 지역은 대부분 ${fireImmune.map((e) => e.ko).join(', ')} 면역이기 때문입니다.`,
    );
    const toughest = L(
      `It goes for the toughest monster in reach that its blow can hurt: one immune to physical damage is passed by, unless your weapon adds an element it takes or the charges it releases hurt it.`,
      `닿는 거리에서 공격이 피해를 줄 수 있는 가장 강한 괴물을 노립니다. 물리 면역 괴물은 지나치지만, 무기가 그 괴물이 받는 원소를 더하거나 해방하는 충전이 피해를 줄 수 있으면 지나치지 않습니다.`,
    );
    const finisher = L(`Its last blow releases every charge you hold.`, `마지막 공격이 쌓인 모든 충전을 해방합니다.`);
    return {
      fireTrauma: [
        L(
          `The bomb bursts where it lands, beside the nearest monster. Its burst is as wide at every level, and never critically strikes.`,
          `폭탄은 가장 가까운 괴물 옆에 떨어져 터집니다. 폭발 범위는 모든 레벨에서 같으며 치명타를 내지 않습니다.`,
        ),
        hellSecond,
      ],
      shockField: [
        L(
          `Its webs land in a spread over the thickest pack nearby and stay where they land. Every monster standing in a web is shocked. They never critically strike.`,
          `그물은 근처에서 가장 빽빽한 무리 위에 흩어져 떨어지고 그 자리에 남습니다. 그물 위에 선 모든 괴물이 감전됩니다. 치명타를 내지 않습니다.`,
        ),
      ],
      chargedBoltSentry: [
        L(
          `A sentry fires a burst every <b>${sec(SENTRY_EVERY)}</b> seconds while a monster is within its range. Its bolts wander as they fly, and never critically strike.`,
          `파수기는 사거리 안에 괴물이 있는 동안 <b>${sec(SENTRY_EVERY)}</b>초마다 한 번 발사합니다. 번개 줄기는 이리저리 흔들리며 날아가고 치명타를 내지 않습니다.`,
        ),
      ],
      bladeSentinel: [
        L(
          `Its blade flies out to the nearest pack and back to you, over and over, cutting what it passes. It cuts a monster again only after a moment.`,
          `칼날은 가장 가까운 무리까지 날아갔다 돌아오기를 반복하며 지나가는 괴물을 벱니다. 한 괴물은 잠시 뒤에야 다시 벱니다.`,
        ),
        L(
          `A cut is physical: its own damage, plus a share of your weapon’s Attack Damage, as Diablo II’s. It can be a critical strike, and Venom poisons it.`,
          `베기는 물리 피해입니다. 디아블로 II처럼 자체 피해에 무기 공격 피해의 일부가 더해집니다. 치명타가 될 수 있으며 ${josa(ko('Venom'), I)} 독을 입힙니다.`,
        ),
      ],
      tigerStrike: [
        toughest,
        L(
          `Its release strikes the same monster again for what its charges add, and knocks it back. Bosses barely budge, act bosses not at all.`,
          `해방은 충전이 더하는 만큼 같은 괴물을 다시 치고 밀쳐냅니다. 우두머리는 거의 밀리지 않고 막 우두머리는 전혀 밀리지 않습니다.`,
        ),
        L(
          `Gear’s +skills raise what each charge adds, as Diablo II’s points from items do.`,
          `디아블로 II에서 아이템으로 얻은 포인트처럼, 장비의 +기술은 충전마다 더하는 피해도 올립니다.`,
        ),
      ],
      cobraStrike: [
        toughest,
        L(
          `Its fourth blow drains more, and heals you a share of all that blow and its drain dealt. Unlike Life Stolen, the monster and the difficulty don’t cut it.`,
          `네 번째 공격은 더 흡수하며, 그 공격과 흡수가 준 피해의 일부만큼 생명력을 회복합니다. 생명력 훔치기와 달리 괴물과 난이도에 따라 줄지 않습니다.`,
        ),
        L(
          `What a blow can’t deal heals nothing: a monster immune to it, or life it hasn’t got. A finisher releasing fewer than three charges heals by the charges it releases.`,
          `공격이 주지 못한 피해는 회복하지 않습니다. 면역 괴물이나 남은 생명력을 넘는 피해입니다. 마무리 기술이 충전 세 개 미만을 해방하면 해방한 충전만큼 회복합니다.`,
        ),
      ],
      fistsOfFire: [
        toughest,
        L(
          `Its release bursts in fire around the monster, and with three charges sets the ground under it burning. The fire never critically strikes.`,
          `해방은 괴물 주위에서 화염으로 터지고, 충전이 세 개면 그 아래 땅을 불태웁니다. 화염은 치명타를 내지 않습니다.`,
        ),
      ],
      dragonTalon: [
        toughest,
        L(
          `Each kick knocks its monster back a little. If it dies mid-flurry, the next kick goes to the toughest one in reach.`,
          `발차기마다 괴물을 조금 밀쳐냅니다. 연속 발차기 중 괴물이 죽으면 다음 발차기는 닿는 거리에서 가장 강한 괴물에게 갑니다.`,
        ),
        L(`Its last kick releases every charge you hold, of every skill.`, `마지막 발차기가 모든 기술의 쌓인 충전을 해방합니다.`),
        L(`As in Diablo II, its kicks never critically strike.`, `디아블로 II처럼 발차기는 치명타를 내지 않습니다.`),
      ],
      psychicHammer: [
        L(
          `It’s magic damage: Energy and magic bonuses raise it, not your Attack Damage. It never critically strikes.`,
          `마법 피해입니다. 에너지와 마법 보너스가 올리며, 공격 피해는 곱해지지 않습니다. 치명타를 내지 않습니다.`,
        ),
        L(
          `It aims at the nearest monsters. With fewer monsters than blows, the rest strike them again. Bosses barely budge, act bosses not at all.`,
          `가장 가까운 괴물들을 노립니다. 괴물이 공격 수보다 적으면 남은 공격이 그 괴물들을 다시 칩니다. 우두머리는 거의 밀리지 않고 막 우두머리는 전혀 밀리지 않습니다.`,
        ),
      ],
      cloakOfShadows: [
        L(
          `Blinded monsters lose you: they mill about where they were blinded, a few steps now and then, as in Diablo II, and don’t attack. Champions and uniques stay blinded less long. Act bosses aren’t blinded, but take more damage all the same.`,
          `실명한 괴물은 영웅을 놓쳐 디아블로 II처럼 실명한 자리 근처를 서성이며 가끔 몇 걸음 움직일 뿐, 공격하지 않습니다. 정예 괴물과 고유 괴물은 더 짧게 실명합니다. 막 우두머리는 실명하지 않지만 피해는 똑같이 더 받습니다.`,
        ),
        L(
          `In a Terror tier’s last wave, blinded champions and uniques still walk up to you, taking more damage or losing Defense all the same.`,
          `공포 영역 단계의 마지막 웨이브에서는 실명한 정예 괴물과 고유 괴물도 그대로 다가오며, 추가 피해나 방어력 감소는 똑같이 받습니다.`,
        ),
        L(
          `It deals no damage of its own, so gear’s +skills raise its reach, its length and how much more they take.`,
          `자체 피해가 없으므로 장비의 +기술은 범위, 지속 시간, 추가 피해를 모두 올립니다.`,
        ),
        L(
          `Cast by an item’s charges (Darksight Helm’s, Nadir’s), it is Diablo II’s at the item’s level. It reaches as far at every level and blinds for <b>${sec(gearCloakTime(5))}</b> seconds at level 5, <b>${sec(gearCloakTime(13))}</b> at level 13. It makes no monster take more: it lowers the Defense of all it covers, act bosses’ too, as -% Target Defense does (see <a href="@wiki/damage/#your-damage">Damage</a>), by <b>${Math.round(gearCloakDefense(5) * 100)}%</b> at level 5 and <b>${Math.round(gearCloakDefense(13) * 100)}%</b> at level 13.`,
          `아이템의 충전(${ko('Darksight Helm')}, ${ko('Nadir')})이 시전하면 아이템 레벨의 디아블로 II 기술입니다. 범위는 모든 레벨에서 같고, 5레벨에서 <b>${sec(gearCloakTime(5))}</b>초, 13레벨에서 <b>${sec(gearCloakTime(13))}</b>초 동안 실명시킵니다. 괴물이 피해를 더 받게 하지는 않습니다. 대신 막 우두머리를 포함해 범위 안 모든 괴물의 방어력을 -% 대상 방어력처럼 5레벨에서 <b>${Math.round(gearCloakDefense(5) * 100)}%</b>, 13레벨에서 <b>${Math.round(gearCloakDefense(13) * 100)}%</b> 낮춥니다(<a href="@wiki/damage/#your-damage">피해</a> 참고).`,
        ),
      ],
      shadowWarrior: [
        L(
          `Its life is Diablo II’s and grows with your level, or the area’s monster level when that is higher. A level-99 hero’s has <b>${warriorLife99(1)}</b> life at level 1 and <b>${warriorLife99(8)}</b> at level 8. Gear’s +skills raise its damage only.`,
          `생명력은 디아블로 II의 것이며 영웅의 레벨, 또는 그보다 높으면 지역의 괴물 레벨에 따라 늘어납니다. 99레벨 영웅의 그림자는 1레벨에서 <b>${warriorLife99(1)}</b>, 8레벨에서 <b>${warriorLife99(8)}</b>의 생명력을 지닙니다. 장비의 +기술은 피해만 올립니다.`,
        ),
        L(
          `Its blows can be critical strikes, and use your items’ Crushing Blow, Open Wounds and Life Stolen as yours do.`,
          `그림자의 공격은 치명타가 될 수 있으며, 영웅처럼 아이템의 강타, 상처 악화, 생명력 훔치기를 씁니다.`,
        ),
        L(
          `Its blows strike with your weapon’s damage and your physical damage bonuses, and take your Energy as your spells do.`,
          `그림자의 공격은 무기 피해와 물리 피해 보너스로 싸우며, 주문처럼 에너지를 받습니다.`,
        ),
      ],
      wakeOfFireSentry: [
        L(
          `Each wave is one wall of flames: a monster burns once a wave, as in Diablo II. It fires a wave every <b>${sec(WAKE_EVERY)}</b> seconds, at monsters as far as its fire reaches.`,
          `파동 하나는 불꽃 벽 하나입니다. 디아블로 II처럼 괴물은 파동마다 한 번만 탑니다. <b>${sec(WAKE_EVERY)}</b>초마다 불이 닿는 거리의 괴물에게 파동을 보냅니다.`,
        ),
        L(`Its flames never critically strike.`, `불꽃은 치명타를 내지 않습니다.`),
      ],
      infernoSentry: [
        L(
          `Each shot is a stream of flames every <b>${sec(INFERNO_EVERY)}</b> seconds. Every flame burns each monster it passes, so one in the stream takes them all.`,
          `<b>${sec(INFERNO_EVERY)}</b>초마다 불줄기를 뿜습니다. 불꽃 하나하나가 지나가는 모든 괴물을 태우므로, 불줄기 안의 괴물은 불꽃을 모두 맞습니다.`,
        ),
        L(`It fires at monsters as far as its flames reach. They never critically strike.`, `불꽃이 닿는 거리의 괴물에게 발사합니다. 치명타를 내지 않습니다.`),
      ],
      lightningSentry: [
        L(
          `Each shot, every <b>${sec(SENTRY_EVERY)}</b> seconds, is a line of lightning through every monster in line toward its mark. It never critically strikes.`,
          `<b>${sec(SENTRY_EVERY)}</b>초마다 쏘는 사격은 목표를 향한 일직선 위의 모든 괴물을 꿰뚫는 번개입니다. 치명타를 내지 않습니다.`,
        ),
      ],
      deathSentry: [
        L(
          `Each shot also blows up a corpse near it, of the monsters slain in the last few seconds: the one with the most monsters around it.`,
          `사격마다 근처의 시체 하나도 폭발시킵니다. 몇 초 안에 처치된 괴물의 시체 중 주위에 괴물이 가장 많은 것입니다.`,
        ),
        L(
          `The blast is fire, a share of the dead monster’s own life without the run’s toughening, and never critically strikes. A corpse it blows up can’t be raised.`,
          `폭발은 화염 피해이며, 판이 진행되며 강해진 만큼을 뺀 죽은 괴물 자신의 생명력에 비례하고, 치명타를 내지 않습니다. 폭발시킨 시체는 되살아나지 않습니다.`,
        ),
        L(
          `The blast’s fixed part grows with Death Sentry’s synergies and gear’s +skills, as its shots do, and takes what your traps’ fire takes. Its share of the corpse’s life takes neither, as in Diablo II, and only your fire bonuses: not your Strength, Dexterity or weapon.`,
          `폭발의 고정 피해는 사격처럼 ${ko('Death Sentry')}의 시너지와 장비의 +기술로 커지며, 함정의 화염이 받는 것을 받습니다. 시체 생명력에 비례하는 부분은 디아블로 II처럼 둘 다 받지 않으며, 화염 보너스만 받고 힘, 민첩, 무기는 받지 않습니다.`,
        ),
      ],
      bladeFury: [
        L(
          `Its blades go one at each of the monsters around you, and each passes through three, where Diablo II’s stops at the first.`,
          `칼날은 주위 괴물에게 하나씩 날아가며, 디아블로 II에서는 첫 괴물에서 멈추지만 이 게임에서는 각각 셋을 뚫습니다.`,
        ),
        L(
          `A blade strikes as a weapon blow: it can be a critical strike and uses your items’ on-hit effects. Venom doesn’t poison it.`,
          `칼날은 무기 공격처럼 맞힙니다. 치명타가 될 수 있고 아이템의 적중 효과를 씁니다. ${josa(ko('Venom'), EUN)} 독을 입히지 않습니다.`,
        ),
        L(
          `Unlike Diablo II, its blades deal <b>${Math.round((BLADE_PACE - 1) * 100)}%</b> more than Diablo II’s, their own damage and their share of your weapon’s alike, and so do Blade Shield’s.`,
          `디아블로 II와 달리 칼날은 자체 피해와 무기 피해 몫 모두 디아블로 II보다 <b>${Math.round((BLADE_PACE - 1) * 100)}%</b> 더 많은 피해를 주며, ${ko('Blade Shield')}도 마찬가지입니다.`,
        ),
        L(
          `Unlike Diablo II, where blades have no synergies, Blade Sentinel, Blade Fury and Blade Shield each grow with the other two: <b>${BLADE_SYNERGY}%</b> a Diablo II point, at half as every synergy here, so <b>${Math.round(BLADE_SYNERGY * SYNERGY_SCALE * 2.5)}%</b> a level of Blade Sentinel and <b>${BLADE_SYNERGY * SYNERGY_SCALE * 20}%</b> for Blade Fury or Blade Shield learned.`,
          `칼날에 시너지가 없는 디아블로 II와 달리 ${ko('Blade Sentinel')}, ${ko('Blade Fury')}, ${josa(ko('Blade Shield'), EUN)} 각각 나머지 둘로 강해집니다. 디아블로 II 포인트마다 <b>${BLADE_SYNERGY}%</b>이며, 이 게임의 모든 시너지처럼 절반이므로 ${ko('Blade Sentinel')} 레벨마다 <b>${Math.round(BLADE_SYNERGY * SYNERGY_SCALE * 2.5)}%</b>, ${ko('Blade Fury')}나 ${ko('Blade Shield')}를 배우면 <b>${BLADE_SYNERGY * SYNERGY_SCALE * 20}%</b>입니다.`,
        ),
      ],
      bladeShield: [
        L(
          `Each cast spins it a little longer than its recharge, so it stays up. Its spin cuts every monster beside you, and Venom poisons those cuts.`,
          `시전할 때마다 재사용 대기 시간보다 조금 더 길게 돌아 계속 유지됩니다. 회전은 곁의 모든 괴물을 베며, ${josa(ko('Venom'), I)} 그 베기에 독을 입힙니다.`,
        ),
        L(
          `Unlike Diablo II’s, it takes Blade Fury’s share of your weapon’s Attack Damage, as its evolution. Its thrown blades pass through three, and Venom doesn’t poison them.`,
          `디아블로 II와 달리 진화 기술로서 ${ko('Blade Fury')}만큼의 무기 공격 피해를 받습니다. 던지는 칼날은 셋을 뚫으며 ${josa(ko('Venom'), EUN)} 독을 입히지 않습니다.`,
        ),
      ],
      royalStrike: [
        L(
          `Each charging blow lets its charge go at once: the first a meteor, the second chain lightning, the third chaos ice. The fourth blow lets the ice go again. A finisher lets go only the last charge’s, as in Diablo II.`,
          `충전하는 공격마다 곧바로 그 충전을 해방합니다. 첫 번째는 유성, 두 번째는 연쇄 번개, 세 번째는 혼돈의 얼음입니다. 네 번째 공격은 얼음을 다시 해방합니다. 마무리 기술은 디아블로 II처럼 마지막 충전의 효과만 해방합니다.`,
        ),
        L(
          `Its meteor, lightning and ice take the highest of your fire, lightning and cold bonuses.`,
          `유성, 번개, 얼음은 화염, 번개, 냉기 보너스 중 가장 높은 것을 받습니다.`,
        ),
        L(
          `As in Diablo II, each takes its own synergy: the meteor Fists of Fire’s, the chain lightning Claws of Thunder’s, the chaos ice Blades of Ice’s. Its claw blow takes none.`,
          `디아블로 II처럼 각각 자신의 시너지를 받습니다. 유성은 화염의 주먹, 연쇄 번개는 천둥의 손톱, 혼돈의 얼음은 얼음 칼날의 시너지입니다. 손톱 공격은 시너지를 받지 않습니다.`,
        ),
        L(
          `Unlike Diablo II, its blow and its meteor, lightning and ice deal <b>${Math.round((PHOENIX_PACE - 1) * 100)}%</b> more than Diablo II’s, and so do Fists of Fire’s, Claws of Thunder’s and Blades of Ice’s blows and releases: the four stand to each other as in Diablo II.`,
          `디아블로 II와 달리 공격과 유성, 번개, 얼음이 디아블로 II보다 <b>${Math.round((PHOENIX_PACE - 1) * 100)}%</b> 더 많은 피해를 주며, ${ko('Fists of Fire')}, ${ko('Claws of Thunder')}, ${ko('Blades of Ice')}의 공격과 해방도 마찬가지입니다. 네 기술 사이의 비율은 디아블로 II와 같습니다.`,
        ),
        L(
          `The chaos ice freezes a normal monster for <b>${sec(PHOENIX_FREEZE)}</b> seconds on Normal. The freeze is shorter on Nightmare and in Hell, on champions, uniques and act bosses, and by the monster’s cold resistance.`,
          `혼돈의 얼음은 보통 난이도에서 일반 괴물을 <b>${sec(PHOENIX_FREEZE)}</b>초 빙결시킵니다. 빙결 시간은 악몽과 지옥에서, 정예 괴물, 고유 괴물, 막 우두머리에게, 그리고 괴물의 냉기 저항만큼 더 짧습니다.`,
        ),
        L(`Its lightning, ice and meteor’s fire never critically strike.`, `번개, 얼음, 유성의 화염은 치명타를 내지 않습니다.`),
      ],
      clawsOfThunder: [
        L(
          `Its release strikes the monster with lightning. With two charges or more it also bursts in a nova from it, and with three it sends charged bolts out of it. The monster struck takes the nova but none of the bolts.`,
          `해방은 괴물에게 번개를 내리칩니다. 충전이 두 개 이상이면 괴물에게서 파장도 터지고, 세 개면 번개 줄기도 내보냅니다. 맞은 괴물은 파장은 받지만 번개 줄기는 받지 않습니다.`,
        ),
        L(`None of what it releases critically strikes.`, `해방하는 효과는 치명타를 내지 않습니다.`),
      ],
      bladesOfIce: [
        L(
          `Its release strikes the monster with cold. With two charges or more it also shatters in ice on all around it, and with three it scatters ice cubes that freeze what touches them. The cubes deal no damage.`,
          `해방은 괴물에게 냉기를 줍니다. 충전이 두 개 이상이면 주위 모두에게 얼음 파편도 터지고, 세 개면 닿는 괴물을 빙결시키는 얼음 조각도 흩뿌립니다. 얼음 조각은 피해를 주지 않습니다.`,
        ),
      ],
      dragonClaw: [
        toughest,
        L(
          `Unlike Diablo II, it needs no second claw: with one, both blows are its. With a claw in each hand, the second blow is the left claw’s.`,
          `디아블로 II와 달리 두 번째 손톱 무기가 필요 없습니다. 하나만 들면 두 공격 모두 그 무기로 합니다. 양손에 들면 두 번째 공격은 왼손 무기로 합니다.`,
        ),
        finisher,
      ],
      dragonTail: [
        toughest,
        L(
          `Its fire around the kicked monster is a share of the kick and takes the kick’s bonuses. As in Diablo II, neither the kick nor its fire critically strikes.`,
          `발차기 맞은 괴물 주위의 화염은 발차기의 일부이며 발차기의 보너스를 받습니다. 디아블로 II처럼 발차기와 화염 모두 치명타를 내지 않습니다.`,
        ),
        L(`The kick releases every charge you hold.`, `발차기가 쌓인 모든 충전을 해방합니다.`),
      ],
      dragonFlight: [
        L(
          `You fly to a unique or an act boss nearby, else to the monster with the most others around it. Already in reach, you just kick.`,
          `근처의 고유 괴물이나 막 우두머리에게, 없으면 주위에 다른 괴물이 가장 많은 괴물에게 날아갑니다. 이미 닿는 거리면 그냥 발차기를 합니다.`,
        ),
        L(
          `While you run, you fly only to a monster ahead of you, never back into the horde, nor past where a click walks you or a chest or an item in your way.`,
          `달리는 동안에는 앞쪽 괴물에게만 날아가며, 무리 쪽으로 되돌아가거나 클릭한 곳, 길 위의 상자나 아이템을 지나쳐 가지 않습니다.`,
        ),
        L(
          `Its kick explodes in Dragon Tail’s fire around the kicked monster, which Diablo II’s doesn’t. The fire takes the kick’s bonuses. As in Diablo II, neither the kick nor its fire critically strikes.`,
          `발차기가 맞은 괴물 주위에서 ${ko('Dragon Tail')}의 화염으로 폭발합니다(디아블로 II에는 없습니다). 화염은 발차기의 보너스를 받으며, 디아블로 II처럼 발차기와 화염 모두 치명타를 내지 않습니다.`,
        ),
        L(
          `While Chaos’s Whirlwind spins you, you still fly to your target: the flight lets go of the whirl.`,
          `${ko('Chaos')}의 ${josa(ko('Whirlwind'), I)} 회전시키는 동안에도 목표에게 날아갑니다. ${josa(ko('Dragon Flight'), I)} 회전을 멈춥니다.`,
        ),
        L(`The kick releases every charge you hold.`, `발차기가 쌓인 모든 충전을 해방합니다.`),
      ],
      mindBlast: [
        L(
          `Stunned monsters stand where they were struck and can’t attack. Champions, uniques and act bosses stay stunned less long.`,
          `기절한 괴물은 맞은 자리에 서서 공격하지 못합니다. 정예 괴물, 고유 괴물, 막 우두머리는 더 짧게 기절합니다.`,
        ),
        L(
          `It’s magic damage and never critically strikes. Diablo II’s chance to turn monsters to your side is left out.`,
          `마법 피해이며 치명타를 내지 않습니다. 디아블로 II의 괴물을 아군으로 바꾸는 확률은 빠졌습니다.`,
        ),
        L(
          `Compel draws the monsters around you in to you wherever the blast lands, and follows you as you move. Its draw reaches farther and lasts longer with gear’s +skills too. A new blast draws nothing while the last one’s draw lasts, and it never moves an act boss.`,
          `폭발이 어디에 떨어지든 ${ko('Compel')}의 끌어당김은 주위의 괴물을 당신에게 끌어모으며, 당신이 움직이면 따라옵니다. 그 끌어당김은 장비의 +기술로도 더 멀리 닿고 더 오래 갑니다. 앞선 폭발의 끌어당김이 이어지는 동안 새 폭발은 끌어당기지 않으며, 막 우두머리는 끌어당기지 않습니다.`,
        ),
      ],
      shadowMaster: [
        L(
          `Its life is a maxed Shadow Warrior’s at your level, and stays the same with gear’s +skills, which raise its damage only.`,
          `생명력은 당신의 레벨에서 최대 레벨 ${ko('Shadow Warrior')}의 것이며, 장비의 +기술로 바뀌지 않습니다. +기술은 피해만 올립니다.`,
        ),
        L(
          `When you use none of the shadows’ skills, its kicks burst as Fists of Fire’s, Claws of Thunder’s and Blades of Ice’s releases in turn, its own. Your skill modifiers on those skills never reach what it does.`,
          `그림자 기술을 하나도 쓰지 않으면 발차기가 ${ko('Fists of Fire')}, ${ko('Claws of Thunder')}, ${ko('Blades of Ice')}의 해방처럼 번갈아 터지며, 그림자 자신의 것입니다. 그 기술들의 기술 변형은 그림자에게 적용되지 않습니다.`,
        ),
      ],

      clawMastery: [
        L(
          `It works with any weapon, or none. Its damage raises all of your physical damage: claws, kicks, blades and your shadow’s blows, and the fire, lightning and cold your charges release.`,
          `어떤 무기를 들든, 들지 않든 작동합니다. 피해 증가는 손톱, 발차기, 칼날, 그림자의 공격, 그리고 충전이 해방하는 화염, 번개, 냉기까지 모든 물리 피해를 올립니다.`,
        ),
        L(
          `Its damage is Diablo II’s: <b>+${clawDamage(1)}%</b> at level 1 and <b>+${clawDamage(5)}%</b> at level 5. Gear’s +skills keep adding as much a level past 5.`,
          `피해 증가는 디아블로 II의 것입니다. 1레벨에서 <b>+${clawDamage(1)}%</b>, 5레벨에서 <b>+${clawDamage(5)}%</b>이며, 장비의 +기술은 5레벨을 넘어서도 레벨마다 같은 만큼 계속 올립니다.`,
        ),
        L(`Its critical strike chance adds to the one Dexterity and Attack Rating give.`, `치명타 확률은 민첩과 공격 등급이 주는 확률에 더해집니다.`),
      ],
      weaponBlock: [
        L(
          `It works with any weapon, or none, against blows and missiles alike. A shield’s block can still stop a blow it lets through.`,
          `어떤 무기를 들든, 들지 않든 근접 공격과 투사체 모두에 작동합니다. 무기 막기가 놓친 근접 공격은 방패가 막을 수 있습니다.`,
        ),
        L(`Gear’s +skills raise it past level 5, never past <b>${blockMost}%</b>.`, `장비의 +기술로 5레벨을 넘어 오르지만 <b>${blockMost}%</b>를 넘지 않습니다.`),
      ],
      quickness: [
        L(
          `Its speed adds into one pool with Faster Run/Walk. Its shorter recharge counts with Faster Cast Rate, under the same cap, past which it counts at half (see <a href="@wiki/stats/#skills-and-speed">Stats</a>).`,
          `이동 속도는 ${josa(ko('Faster Run/Walk'), WA)} 하나로 합산됩니다. 재사용 대기 시간 감소는 ${josa(ko('Faster Cast Rate'), WA)} 함께 같은 상한 안에서 계산되며, 상한을 넘으면 절반만 적용됩니다(<a href="@wiki/stats/#skills-and-speed">수치</a> 참고).`,
        ),
        L(
          `Gear’s +skills raise it past level 5, levelling off by <b>+${speedMost}%</b> speed and <b>${rechargeMost}%</b> shorter recharge.`,
          `장비의 +기술로 5레벨을 넘어 오르며, 이동 속도 <b>+${speedMost}%</b>, 재사용 대기 시간 <b>${rechargeMost}%</b> 감소에서 멈춥니다.`,
        ),
      ],
      fade: [
        L(
          `Its resistances add to yours, under your caps. Its Damage Reduced is physical, and stops at <b>${MAX_DAMAGE_REDUCTION}%</b> with all your others, <b>${TERROR_CAPS.damageReduced}%</b> in Terror.`,
          `저항은 상한 안에서 기존 저항에 더해집니다. 피해 감소는 물리 피해에만 적용되며 다른 피해 감소와 합쳐 <b>${MAX_DAMAGE_REDUCTION}%</b>에서 멈추며, 공포 영역에서는 <b>${TERROR_CAPS.damageReduced}%</b>입니다.`,
        ),
        L(
          `As Diablo II’s curse resistance, the curses monsters lay on you last <b>${fadeCurse(1)}%</b> shorter at level 1 and <b>${fadeCurse(5)}%</b> at level 5, never more than <b>${fadeCurse(1000)}%</b>.`,
          `디아블로 II의 저주 저항처럼 괴물이 거는 저주가 1레벨에서 <b>${fadeCurse(1)}%</b>, 5레벨에서 <b>${fadeCurse(5)}%</b> 짧게 지속되며, <b>${fadeCurse(1000)}%</b>를 넘지 않습니다.`,
        ),
      ],
      venom: [
        L(
          `It poisons on your claw blows and kicks, Blade Sentinel’s cuts and Blade Shield’s spin. Not on thrown blades, your other traps, Psychic Hammer or your shadow.`,
          `손톱 공격과 발차기, ${ko('Blade Sentinel')}의 베기, ${ko('Blade Shield')}의 회전에 독을 입힙니다. 던지는 칼날, 다른 함정, ${ko('Psychic Hammer')}, 그림자에는 입히지 않습니다.`,
        ),
        L(
          `Its poison is Diablo II’s dose for the level, dealt over <b>${sec(VENOM_SECONDS)}</b> seconds as Diablo II’s is. Neither your poison bonuses nor your Attack Damage raise it.`,
          `독은 레벨에 맞는 디아블로 II의 독 피해이며, 디아블로 II처럼 <b>${sec(VENOM_SECONDS)}</b>초 동안 들어갑니다. 독 보너스와 공격 피해는 이를 올리지 않습니다.`,
        ),
        L(
          `It doesn’t add up: a new dose renews the last, the stronger staying.`,
          `합산되지 않고, 새 독이 이전 독을 갱신하며 더 강한 쪽이 남습니다.`,
        ),
        L(
          `An item that casts it also adds Diablo II’s Venom poison to each of your weapon blows while it lasts, for any class (<a href="@wiki/skill-systems/#item-skills">Skill systems</a>).`,
          `이것을 시전하는 아이템은 지속되는 동안 어느 직업이든 모든 무기 타격에 디아블로 II의 ${ko('Venom')} 독 피해도 더합니다(<a href="@wiki/skill-systems/#item-skills">기술 체계</a>).`,
        ),
      ],
    };
  },
};
