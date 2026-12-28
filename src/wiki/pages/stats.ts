// The wiki's Stats page (HOR-3883): every line of the character screen in plain words, what each does in this game,
// its cap and its exceptions, and the stats items give that the screen doesn't show. Every number is the game's own:
// its constants, or what its functions make of an item's stat on a plain hero.
import { TERROR_CAPS } from '../../game/terrorCaps.ts';
import { both, type WikiData } from '../data.ts';
import { TIER_LIFE_FROM, tierLifeCurve } from '../../leaderboard/rules.ts';
import type { HeroView } from '../../game/heroView.ts';
import { LIFE_PER_HP } from '../../game/bestiary.ts';
import { HARD_MAX_RESIST, hitRecovery, resistCap } from '../../game/combat.ts';
import { FORTUNE_MAGIC_FIND, MAX_LEVEL } from '../../game/config.ts';
import { DIFFICULTIES, DIFFICULTY, DIFFICULTY_NAMES } from '../../game/difficulty.ts';
import { castRateCap, castRateCeiling, castShare, FCR_RATE_CAP, FCR_RATE_CEILING, fcrAtCap, fcrSpeed } from '../../game/fcr.ts';
import { effectiveFrw, FRW_BASE } from '../../game/frw.ts';
import { AR_PER_POINT, MANA_CAST_RATE } from '../../game/itemStats.ts';
import { applyGear, gearTotals, MAX_DAMAGE_REDUCTION, type Item, type StatTotals } from '../../game/items.ts';
import { LIFE_SCALE } from '../../game/life.ts';
import { CHARSI_FCR, CHARSI_FRW, POWER_UPS } from '../../game/meta.ts';
import { newPlayer } from '../../game/player.ts';
import { QUEST_GIFTS } from '../../game/quests.ts';
import { strikeStats } from '../../game/strikes.ts';
import { SHIELD_HIT_MOST } from '../../game/classes/sorceress.ts';
import { CARD_FCR, CARD_LIFE_PERCENT, CARD_REGEN, CARD_REGEN_SHARE, PASSIVES } from '../../game/upgrades.ts';
import type { Player } from '../../game/types.ts';
import type { Line } from '../text.ts';
import type { Section, WrittenPage } from './types.ts';

const ko = (en: string) => both(en).ko ?? en;
/** A number as the page prints it: at most two decimals. */
const num = (x: number) => String(Number(x.toFixed(2)));
/** Crushing Blow past the tier curve's start (HOR-9162): the tier it starts at, and at a few deeper tiers what share of the quarter a blow keeps. */
const CRUSH_FROM = TIER_LIFE_FROM.toLocaleString('en-US');
const CRUSH_TIERS = [600, 1000, 1300].map((t) => [t.toLocaleString('en-US'), Math.round(tierLifeCurve(t))] as const);
const CRUSH_EN = CRUSH_TIERS.map(([t, x], i) => `${i === CRUSH_TIERS.length - 1 ? 'and ' : ''}1/${x} at tier ${t}`).join(', ');
const CRUSH_KO = CRUSH_TIERS.map(([t, x]) => `${t}단계에서 1/${x}`).join(', ');
const pct = (x: number) => `${Math.round(x * 100)}%`;
const DIFFICULTY_KO: Record<string, string> = { normal: '보통', nightmare: '악몽', hell: '지옥' };

/** What an amulet with `value` of `stat` comes to in the gear's totals, as the game adds a hero's gear up. */
function totalsOf(stat: string, value: number): StatTotals {
  const amulet = { id: 'wiki', base: 'Amulet', type: 'amulet', rarity: 'magic', name: 'Amulet', level: 1, mods: [{ stat, value }] } as unknown as Item;
  return gearTotals({ amulet });
}

/** A plain hero wearing that amulet. */
function wearing(stat: string, value: number) {
  const hero = newPlayer('sorceress', {} as HeroView);
  applyGear(hero, totalsOf(stat, value), 1);
  return hero;
}

/**
 * The share of her maximum life a hit must take to play her hit animation: the least hit hitRecovery starts it on, found
 * by halving, on a fresh hero each time (a started one holds her get-hit).
 */
function hitRecoveryShare() {
  const maxLife = 1200;
  const starts = (taken: number) => hitRecovery({ getHitFrames: 8, maxLife, fhr: 0 } as unknown as Player, taken);
  let [low, high] = [0, maxLife];
  for (let i = 0; i < 40; i++) {
    const mid = (low + high) / 2;
    if (starts(mid)) high = mid;
    else low = mid;
  }
  return high / maxLife;
}

/** A plain hero with one level of a shared passive. */
function withPassive(id: 'frw' | 'vitality') {
  const hero = newPlayer('sorceress', {} as HeroView);
  PASSIVES[id].apply(hero, 1, 0);
  return hero;
}

function sections(d: WikiData): Section[] {
  const enhanced = totalsOf('enhancedDamage', 100).attackDamage / 100;
  const flat = totalsOf('minDamage', 10).flatDamage / 10;
  const attackSpeed = totalsOf('attackSpeed', 100).fcr / 100;
  const manaPoint = totalsOf('mana', 100).fcr / 100;
  const manaLeech = totalsOf('manaLeech', 100).fcr / 100;
  const critPerRating = strikeStats(wearing('attackRating', 100)).crit;
  const replenishPoint = totalsOf('replenishLife', 30).regen / 30;
  const damageReducedPoint = totalsOf('damageReduced', 30).damageReduction / 30;
  const frwCard = withPassive('frw').frw ?? 0;
  const vitalityCard = withPassive('vitality').gearLife ?? 0;
  const plain = { fcr: 0, castSpeed: 1, castBase: 0, cls: 'sorceress' as const };
  const charsiFcr = CHARSI_FCR * POWER_UPS.fcr.maxRank;
  const charsiCap = castRateCap({ castBase: charsiFcr });
  const charsiCeiling = castRateCeiling({ castBase: charsiFcr, cls: 'sorceress' });
  const leech = LIFE_SCALE / LIFE_PER_HP;
  const terror = d.terror;
  const cap = resistCap({}, 'fire');
  const fcrRows = [10, 25, 50, 100, 150, fcrAtCap(plain), 300, 500];
  const frwRows = [20, 40, 100, 200];
  const flinch = Math.round(1 / hitRecoveryShare());
  return [
    {
      id: 'the-screen',
      title: { en: 'The character screen', ko: '캐릭터 화면' },
      rules: [
        {
          en: `The character screen (C) shows your level, your experience and what the next level needs, your four attributes (see <a href="@wiki/attributes/">Attributes</a>), then every stat below.`,
          ko: `캐릭터 화면(C)에는 레벨, 경험치, 다음 레벨까지 필요한 경험치, 네 가지 능력치(<a href="@wiki/attributes/">능력치</a> 참고), 그리고 아래의 모든 수치가 표시됩니다.`,
        },
        {
          en: `Each line’s hover says what it does in this game, as many of Diablo II’s stats work differently here.`,
          ko: `디아블로 II의 수치 중 많은 것이 이 게임에서 다르게 작동하므로, 각 줄에 마우스를 올리면 이 게임에서의 효과가 표시됩니다.`,
        },
        {
          en: `Hovering an item you carry shows what wearing it would change: each stat and skill it moves shows its new number, green where it goes up and red where it goes down.`,
          ko: `가지고 있는 아이템에 마우스를 올리면 착용했을 때 바뀌는 것이 표시됩니다. 바뀌는 수치와 기술마다 새 값이 나오며, 오르면 초록색, 내리면 빨간색입니다.`,
        },
        {
          en: `The Damage line’s hover lists each skill you hold that deals damage, with its hit and its damage a second.`,
          ko: `피해 줄에 마우스를 올리면 피해를 주는 기술마다 한 번의 피해와 초당 피해가 표시됩니다.`,
        },
        {
          en: `The arrows at the stats’ bottom left turn to three more pages, as the PlugY mod adds to Diablo II’s: Offense (+skills, -% to enemy resistances, From your gear: each aura, skill, charge and chance to cast your gear gives at the level it works at, speeds, critical strike and what your hits do), Defense (Damage Reduced, block and the Assassin’s Weapon Block, each resistance with its cap and its total before the cap, absorbs, the Paladin’s resist auras’ and Salvation’s too, life) and Finds and Breakpoints. A page with more lines than its box holds goes on over another, “Offense 1/2” and “Offense 2/2”.`,
          ko: `수치 왼쪽 아래의 화살표로 디아블로 II의 PlugY 모드처럼 세 쪽을 더 넘겨 볼 수 있습니다: 공격(+기술, 적 저항 감소, 장비가 주는 오라, 기술, 충전, 시전 확률과 그 실제 레벨, 속도, 치명타, 적중 효과), 방어(피해 감소, 막기와 암살자의 ${ko('Weapon Block')}, 저항마다 상한과 상한 전 합계, 성기사의 저항 오라와 ${ko('Salvation')}의 흡수를 포함한 흡수, 생명력), 그리고 발견과 프레임 구간. 상자에 다 들어가지 않는 쪽은 “공격 1/2”, “공격 2/2”처럼 다음 쪽으로 이어집니다.`,
        },
        {
          en: `The breakpoints are the Faster Hit Recovery and Faster Block Rate where your hit recovery or block gets a frame shorter, for your class’s own animation, and the next one up in green. Faster Cast Rate has none here: every point of it shortens your cooldowns.`,
          ko: `프레임 구간은 직업의 동작에 따라 타격 회복이나 막기가 한 프레임 짧아지는 타격 회복 속도와 막기 속도이며, 다음 구간은 초록색으로 표시됩니다. 이 게임의 시전 속도에는 구간이 없습니다: 수치마다 재사용 대기시간이 줄어듭니다.`,
        },
      ],
    },
    {
      id: 'life-and-mana',
      title: { en: 'Life and mana', ko: '생명력과 마나' },
      rules: [
        {
          en: `<b>Life</b> shows your life now and its maximum. It rounds up, so it never reads 0 while you stand.`,
          ko: `<b>생명력</b>은 현재 생명력과 최대 생명력을 보여 줍니다. 올림으로 표시되므로 살아 있는 동안 0으로 표시되지 않습니다.`,
        },
        {
          en: `Maximum life comes from your class, your level and your Vitality (see <a href="@wiki/attributes/#classes">Attributes</a>), and adds items’ +Life at <b>${LIFE_SCALE}</b> times its number, <b>+${vitalityCard}</b> a level of the Vitality passive, and <b>+${QUEST_GIFTS.potion * LIFE_SCALE}</b> for Cain’s Potion of Life.`,
          ko: `최대 생명력은 직업, 레벨, 활력에서 나오며(<a href="@wiki/attributes/#classes">능력치</a> 참고), 아이템의 +생명력은 수치의 <b>${LIFE_SCALE}</b>배, 활력 지속 효과는 레벨마다 <b>+${vitalityCard}</b>, 케인의 ${ko('Potion of Life')}은 <b>+${QUEST_GIFTS.potion * LIFE_SCALE}</b>를 더합니다.`,
        },
        {
          en: `Increase Maximum Life on items, and skills that raise maximum life by a percent (such as Battle Orders, Oak Sage and the Druid’s forms), take their share of your own life and items’ +Life, as in Diablo II: your class’s, your levels’, your Vitality’s, Cain’s Potion of Life’s, items’ +Life and the Vitality passive’s. The Vitality passive also gives <b>${num(CARD_LIFE_PERCENT)}%</b> Increase Maximum Life a level, added to items’. Not of the life from items’ Vitality or Life per Level, as in Diablo II. They add together, and none takes a share of another’s.`,
          ko: `아이템의 ${ko('Increase Maximum Life')}와 최대 생명력을 비율로 올리는 기술(${ko('Battle Orders')}, ${ko('Oak Sage')}, 드루이드의 변신 등)은 디아블로 II처럼 자신의 생명력과 아이템의 +생명력(직업, 레벨, 활력, 케인의 ${ko('Potion of Life')}, 아이템의 +생명력, 활력 지속 효과에서 나온 것)에 비율을 적용합니다. 활력 지속 효과는 레벨마다 ${ko('Increase Maximum Life')} <b>${num(CARD_LIFE_PERCENT)}%</b>도 주며, 아이템의 것에 더해집니다. 디아블로 II처럼 아이템의 활력과 레벨당 생명력에서 나온 생명력에는 적용되지 않습니다. 서로 더해지며, 다른 효과에는 비율이 적용되지 않습니다.`,
        },
        {
          en: `<b>Replenish Life</b> is life regained every second. Each point of it on an item is <b>${num(replenishPoint)}</b> life a second, the Replenish Life passive <b>${num(CARD_REGEN)}</b> a level and <b>${num(CARD_REGEN_SHARE * 100)}%</b> of your maximum life a second a level.`,
          ko: `<b>생명력 회복</b>은 초당 회복하는 생명력입니다. 아이템의 생명력 회복 1포인트는 초당 <b>${num(replenishPoint)}</b>, 생명력 회복 지속 효과는 레벨마다 <b>${num(CARD_REGEN)}</b>와 최대 생명력의 <b>${num(CARD_REGEN_SHARE * 100)}%</b>입니다.`,
        },
        {
          en: `A Terror tier’s Healing affix cuts it by <b>${pct(1 - terror.lessHealing)}</b> (see <a href="@wiki/terror/">Terror tiers</a>).`,
          ko: `공포 영역 단계의 치유량 속성은 이를 <b>${pct(1 - terror.lessHealing)}</b> 줄입니다(<a href="@wiki/terror/">공포 영역 단계</a> 참고).`,
        },
        {
          en: `<b>Mana</b>: no skill uses mana here, so the globe stays full. Its number is the mana a Diablo II hero of your class, level, Energy and items would have.`,
          ko: `<b>마나</b>: 이 게임의 기술은 마나를 쓰지 않으므로 마나 구슬은 항상 가득 차 있습니다. 표시되는 수치는 같은 직업, 레벨, 에너지, 아이템을 가진 디아블로 II 영웅의 마나입니다.`,
        },
        {
          en: `Battle Orders, the Barbarian’s or an item’s (Call to Arms), raises maximum mana by the same share as maximum life while it lasts, as in Diablo II. Its share adds to items’ Increase Maximum Mana, and both are a share of your own mana, not of items’ +Mana.`,
          ko: `${ko('Battle Orders')}는 야만용사의 것이든 아이템(${ko('Call to Arms')})의 것이든, 지속되는 동안 디아블로 II처럼 최대 마나를 최대 생명력과 같은 비율로 올립니다. 이 비율은 아이템의 ${ko('Increase Maximum Mana')}와 더해지며, 둘 다 아이템의 +마나가 아닌 자신의 마나에 적용됩니다.`,
        },
        {
          en: `The exception: the Sorceress’s Energy Shield takes its share of each hit from your mana, at most <b>${SHIELD_HIT_MOST}</b> mana a hit, and the globe drains as it does. More mana holds it up for more hits. Items’ Regenerate Mana, Mana Stolen Per Hit and Mana after each Kill refill it.`,
          ko: `예외: 원소술사의 ${ko('Energy Shield')}은 공격마다 일부 피해를 마나로 받으며(공격 하나에 최대 <b>${SHIELD_HIT_MOST}</b>), 그동안 마나 구슬이 줄어듭니다. 마나가 많을수록 더 많은 공격을 받아 냅니다. 아이템의 ${ko('Regenerate Mana')}, 타격당 마나 훔치기, 처치 시 마나가 이 마나를 채웁니다.`,
        },
        {
          en: `Mana on items also gives Faster Cast Rate: <b>+${num(manaPoint)}%</b> a point of +Mana, <b>+${num(MANA_CAST_RATE.item_maxmana_percent)}%</b> a point of Increase Maximum Mana, <b>+${num(MANA_CAST_RATE.manarecoverybonus)}%</b> of Regenerate Mana, <b>+${num(MANA_CAST_RATE.item_damagetomana)}%</b> of Damage Taken Goes To Mana, <b>+${num(MANA_CAST_RATE.item_manaafterkill)}%</b> of Mana after each Kill and <b>+${num(manaLeech)}%</b> of Mana Stolen Per Hit.`,
          ko: `아이템의 마나는 시전 속도도 줍니다. +마나 1포인트마다 <b>+${num(manaPoint)}%</b>, ${ko('Increase Maximum Mana')}는 <b>+${num(MANA_CAST_RATE.item_maxmana_percent)}%</b>, ${ko('Regenerate Mana')}은 <b>+${num(MANA_CAST_RATE.manarecoverybonus)}%</b>, ${ko('Damage Taken Goes To Mana')}은 <b>+${num(MANA_CAST_RATE.item_damagetomana)}%</b>, 처치 시 마나는 <b>+${num(MANA_CAST_RATE.item_manaafterkill)}%</b>, 타격당 마나 훔치기는 <b>+${num(manaLeech)}%</b>입니다.`,
        },
      ],
    },
    {
      id: 'damage',
      title: { en: 'Damage', ko: '피해' },
      rules: [
        {
          en: `<b>Damage</b> is all your skills’ and damaging auras’ damage a second together, critical strikes counted at their chance, on a monster that doesn’t resist them. Your -% to Enemy Resistance counts in it, and so do your mercenary’s auras on you, in the camp too, as he stands by you in a run. It is one monster’s: in a run the damage meter counts more, every monster your hits reach at once, curses and auras on them (Battle Cry, Conviction), Static Field and Crushing Blow, which take a share of a monster’s life, and your items’ skills. How it is worked out: <a href="@wiki/damage/">Damage</a>.`,
          ko: `<b>피해</b>는 모든 기술과 피해를 주는 오라의 초당 피해를 합한 값으로, 치명타는 확률만큼 계산되며 저항이 없는 괴물 기준입니다. 적 저항 감소도 포함되며, 용병이 판에서 곁에 있을 때처럼 야영지에서도 용병의 오라가 반영됩니다. 괴물 하나 기준이므로 판에서 피해 측정기는 더 많이 셉니다: 한 번에 맞는 모든 괴물, 괴물에게 걸린 저주와 오라(${ko('Battle Cry')}, ${ko('Conviction')}), 괴물 생명력의 일부를 깎는 ${ko('Static Field')}와 강타, 그리고 아이템의 기술입니다. 계산 방식은 <a href="@wiki/damage/">피해</a>를 참고하세요.`,
        },
        {
          en: `<b>Weapon Damage</b>, for the Amazon, the Assassin, the Barbarian, the Druid and the Paladin, is your weapon’s damage as Diablo II’s screen shows it, in its points: the weapon’s own (half again if it’s ethereal) raised by its own Enhanced Damage, then Minimum and Maximum Damage added, times Strength’s and Dexterity’s bonus, the masteries, your +% Damage and the Enhanced Damage on your other items. Your weapon skills hit with it and their own +%. With a weapon in each hand it shows the right hand’s, then the left’s.`,
          ko: `<b>무기 피해</b>는 아마존, 암살자, 야만용사, 드루이드, 성기사에게 디아블로 II 화면처럼 보여 주는 무기의 피해이며, 디아블로 II의 수치입니다. 무기 자체의 피해(무형이면 1.5배)에 무기의 피해 증가를 적용하고, 최소 피해와 최대 피해를 더한 뒤, 힘과 민첩 보너스, 숙련, +% 피해, 다른 아이템의 피해 증가를 곱합니다. 무기 기술은 이 피해와 자체 +%로 공격합니다. 양손에 무기를 들면 오른손, 왼손 순서로 표시됩니다.`,
        },
        {
          en: `<b>Attack Damage</b> is how much more the fire, cold, lightning and magic on your weapon skills deal, and your kicks and ${ko('Smite')}: your weapon’s damage and items’ +% Attack Damage. A weapon skill’s physical damage is your weapon’s own, as in Diablo II (see <a href="@wiki/damage/">Damage</a>). Spells, auras and summons don’t use it, except the Assassin’s: unlike Diablo II, the charge-ups’ releases and the traps take its part past your weapon’s base, the blades a share, and the shadows all of it when you use none of their skills (see <a href="@wiki/damage/#your-damage">Damage</a>). Where Weapon Damage shows, Attack Damage is in its box’s hover, and it raises only the fire, cold, lightning and magic that auras, Enchant and Fire Claws add. As in Diablo II, it doesn’t raise your items’ own.`,
          ko: `<b>공격 피해</b>는 무기 기술의 화염, 냉기, 번개, 마법 피해와 발차기, ${ko('Smite')}가 더 주는 피해입니다. 무기의 피해와 아이템의 +% 공격 피해로 정해집니다. 무기 기술의 물리 피해는 디아블로 II처럼 무기 자체의 피해입니다(<a href="@wiki/damage/">피해</a> 참고). 주문, 오라, 소환수는 이를 쓰지 않지만, ${ko('Assassin')}의 경우는 예외입니다. 디아블로 II와 달리 충전 기술 해방과 함정은 무기의 기본을 넘는 공격 피해를, 칼날은 일부를, 그림자는 그 기술을 하나도 쓰지 않을 때 전부를 받습니다(<a href="@wiki/damage/#your-damage">피해</a> 참고). 무기 피해가 표시되면 공격 피해는 그 칸의 설명에 있으며, 오라, ${ko('Enchant')}, ${ko('Fire Claws')}가 더하는 화염, 냉기, 번개, 마법 피해만 올립니다. 아이템 자체의 원소 피해에는 디아블로 II처럼 곱해지지 않습니다.`,
        },
        {
          en: `With a weapon in each hand it shows the right hand’s, then the left’s: each weapon strikes with its own damage.`,
          ko: `양손에 무기를 들면 오른손, 왼손 순서로 표시됩니다. 각 무기는 자신의 피해로 공격합니다.`,
        },
        {
          en: `As in Diablo II, each weapon’s added damage, poison, Attack Rating, Life Stolen, Crushing Blow, Deadly Strike, Open Wounds and chances to cast on striking, on attack and on a kill count only for its own hand’s blows.`,
          ko: `디아블로 II처럼 각 무기의 추가 피해, 독, 공격 등급, 생명력 훔치기, 강타, 치명적 공격, 상처 악화, 타격, 공격, 처치 시 시전 확률은 그 손의 공격에만 적용됩니다.`,
        },
        {
          en: `Items’ weapon lines show under it, added up. <b>Enhanced Damage</b>: each 1% is <b>+${num(enhanced)}%</b> Attack Damage. On a weapon skill’s physical damage it is Diablo II’s: your weapon’s own raises the weapon’s damage, and the rest adds into the skill’s bonus.`,
          ko: `그 아래에는 아이템의 무기 속성이 합산되어 표시됩니다. <b>피해 증가</b>: 1%마다 공격 피해 <b>+${num(enhanced)}%</b>입니다. 무기 기술의 물리 피해에서는 디아블로 II와 같습니다. 무기 자체의 피해 증가는 무기의 피해를 올리고, 나머지는 기술의 보너스에 더해집니다.`,
        },
        {
          en: `<b>Minimum and Maximum Damage</b> on a weapon skill’s physical damage are Diablo II’s: added to your weapon’s least and most damage after its Enhanced Damage, as Weapon Damage shows. Added Fire, Cold, Lightning and Magic Damage add their average to a weapon skill’s hit as Diablo II’s, by their element’s mastery and never by Strength or Enhanced Damage. They, and Minimum and Maximum Damage, also add their average, <b>${num(flat)}</b> × (minimum + maximum), to your weapon’s average damage, which raises your Attack Damage. A weak weapon gains more Attack Damage from it than a strong one.`,
          ko: `<b>최소 피해와 최대 피해</b>는 무기 기술의 물리 피해에서 디아블로 II와 같습니다. 무기 피해에 보이듯 피해 증가 후 무기의 최소, 최대 피해에 더해집니다. 추가 화염, 냉기, 번개, 마법 피해는 디아블로 II처럼 그 평균이 원소의 숙련만큼 무기 기술의 타격에 더해지며, 힘이나 피해 증가는 곱해지지 않습니다. 이들과 최소, 최대 피해는 또한 평균, 곧 <b>${num(flat)}</b> × (최소 + 최대)를 무기의 평균 피해에 더해 공격 피해를 올립니다. 약한 무기일수록 강한 무기보다 공격 피해가 더 많이 오릅니다.`,
        },
        {
          en: `A weapon blow deals the added fire, cold, lightning and magic damage as its share of the blow, each resisted on its own. On a monster that resists them, they never lower the blow’s physical damage.`,
          ko: `무기 공격은 추가 화염, 냉기, 번개, 마법 피해를 공격의 일부로 주며, 원소마다 따로 저항을 받습니다. 그 원소에 저항하는 괴물에게도 공격의 물리 피해는 줄지 않습니다.`,
        },
        {
          en: `<b>Poison Damage</b> on items poisons the monster a weapon blow hits for its seconds. A second poison doesn’t add: the stronger dose and the longer time stay.`,
          ko: `아이템의 <b>독 피해</b>는 무기 공격에 맞은 괴물을 적힌 시간 동안 중독시킵니다. 두 번째 독은 더해지지 않고 더 강한 독과 더 긴 시간이 남습니다.`,
        },
        {
          en: `<b>Attack Rating</b>: unlike Diablo II, your blows always land. Attack Rating gives critical strike chance instead: each +1% Attack Rating is <b>+${num(critPerRating)}%</b>, and each point of +Attack Rating counts as <b>${num(AR_PER_POINT)}%</b> Attack Rating.`,
          ko: `<b>공격 등급</b>: 디아블로 II와 달리 내 공격은 항상 적중합니다. 대신 공격 등급은 치명타 확률이 됩니다. 공격 등급 +1%마다 <b>+${num(critPerRating)}%</b>, 공격 등급 +1포인트는 공격 등급 <b>${num(AR_PER_POINT)}%</b>로 계산됩니다.`,
        },
        {
          en: `<b>Increased Attack Speed</b> speeds your weapon attacks in full, as in Diablo II, beside your weapon’s own speed: a fast weapon swings more often, a slow one less. For your spells it adds half as much Faster Cast Rate (<b>${num(attackSpeed)}</b> a point). With a weapon in each hand, each weapon’s counts at half, and the two weapons’ speeds are averaged.`,
          ko: `<b>공격 속도</b>는 디아블로 II처럼 무기 공격을 그대로 빠르게 하며, 무기 자체의 속도와 함께 적용됩니다. 빠른 무기는 더 자주, 느린 무기는 덜 자주 휘두릅니다. 주문에는 그 절반만큼 시전 속도를 더합니다(포인트마다 <b>${num(attackSpeed)}</b>). 양손에 무기를 들면 각 무기의 공격 속도는 절반만 적용되고, 두 무기의 속도는 평균을 냅니다.`,
        },
        {
          en: `<b>Life Stolen Per Hit</b> heals you from the physical damage your blows deal: after the monster’s physical resistance, no more than the life it had left, and none from added elemental damage.`,
          ko: `<b>타격당 생명력 훔치기</b>는 공격의 물리 피해로 생명력을 회복합니다. 괴물의 물리 저항이 적용된 뒤의 피해로, 괴물에게 남은 생명력을 넘지 않으며, 추가된 원소 피해로는 회복하지 않습니다.`,
        },
        {
          // literal: strikes.ts:323 STEAL_DIVISOR, D2's LifeStealDivisor: 1, 2 and 3 (not exported).
          en: `Each monster gives up Diablo II’s share of it: none for a skeleton, and less for many monsters on Nightmare and Hell. Then it heals half as much on Nightmare and a third in Hell. Of what’s left it heals <b>${num(leech)}</b> times its percent: monsters have <b>${LIFE_PER_HP}</b> times Diablo II’s life and you <b>${LIFE_SCALE}</b> times, so it heals the share of your life Diablo II’s does.`,
          ko: `괴물마다 디아블로 II의 비율만큼만 흡수되며, 해골에게서는 전혀 흡수되지 않고, 많은 괴물이 악몽과 지옥에서 덜 흡수됩니다. 그다음 악몽에서는 절반, 지옥에서는 3분의 1만 회복합니다. 남은 양의 비율에 <b>${num(leech)}</b>를 곱해 회복합니다. 괴물의 생명력은 디아블로 II의 <b>${LIFE_PER_HP}</b>배, 영웅은 <b>${LIFE_SCALE}</b>배이므로 디아블로 II와 같은 비율로 회복합니다.`,
        },
        {
          en: `<b>Mana Stolen Per Hit</b> is Faster Cast Rate: <b>+${num(manaLeech)}%</b> a point. It also refills Energy Shield’s mana. With a weapon in each hand, each weapon’s counts at half.`,
          ko: `<b>타격당 마나 훔치기</b>는 시전 속도가 됩니다. 포인트마다 <b>+${num(manaLeech)}%</b>입니다. ${ko('Energy Shield')}의 마나도 채웁니다. 양손에 무기를 들면 각 무기의 마나 훔치기는 절반만 적용됩니다.`,
        },
        {
          // literal: strikes.ts:316-318 CRUSH 4, CRUSH_BOSS 8, CRUSH_MISSILE 2 (not exported).
          en: `<b>Crushing Blow</b>: the chance a weapon blow also takes <b>a quarter</b> of the monster’s life left, <b>an eighth</b> of an act boss’s or a super unique’s, and half that from a missile (an arrow, a thrown weapon, a flying blade).`,
          ko: `<b>강타</b>: 무기 공격이 괴물의 남은 생명력의 <b>4분의 1</b>, 막 우두머리나 특수 고유 괴물이면 <b>8분의 1</b>을 추가로 빼앗을 확률입니다. 투사체(화살, 투척 무기, 날아가는 칼날)는 그 절반입니다.`,
        },
        {
          en: `It takes that share of the monster’s own life: the extra life Diablo II’s /players gives monsters doesn’t raise it.`,
          ko: `괴물 자신의 생명력 기준입니다. 디아블로 II의 /players가 괴물에게 더하는 생명력으로 커지지 않습니다.`,
        },
        {
          // HOR-9162: past TIER_LIFE_FROM a tier's life over D2's tables divides the share too (strikes.ts crushPlayers,
          // enemies.ts lifeScale, rules.ts tierLifeCurve, HOR-8337).
          en: `Past Terror tier ${CRUSH_FROM}, a blow takes less, the deeper the tier: those tiers give their monsters more life than Diablo II’s tables (<a href="@wiki/terror/">Terror tiers</a>), and that extra life shrinks the share. A blow keeps about ${CRUSH_EN} of that share.`,
          ko: `공포 영역 ${CRUSH_FROM}단계를 넘으면 단계가 깊을수록 덜 빼앗습니다. 그 단계들은 괴물에게 디아블로 II의 표보다 많은 생명력을 주며(<a href="@wiki/terror/">공포 영역 단계</a>), 그 추가 생명력만큼 몫이 줄어듭니다. 그 몫의 약 ${CRUSH_KO}만 남습니다.`,
        },
        {
          en: `<b>Deadly Strike</b>: the chance of double physical damage, rolled when the critical strike didn’t land, as in Diablo II. With both, a hit’s physical damage doubles 1 − (1 − critical) × (1 − deadly) of the time.`,
          ko: `<b>치명적 공격</b>: 디아블로 II처럼 치명타가 터지지 않았을 때 굴리는 물리 피해 2배 확률입니다. 둘 다 있으면 공격의 물리 피해가 2배가 되는 확률은 1 − (1 − 치명타) × (1 − 치명적 공격)입니다.`,
        },
        {
          // literal: strikes.ts:336 BLEED_TIME, 8 seconds (not exported).
          en: `<b>Open Wounds</b>: the chance a weapon blow makes the monster bleed for <b>8</b> seconds. The bleed grows with your level, deals half to a champion or a unique and all of it to an act boss.`,
          ko: `<b>상처 악화</b>: 무기 공격이 괴물을 <b>8</b>초 동안 출혈시킬 확률입니다. 출혈 피해는 레벨에 따라 커지며, 정예 괴물과 고유 괴물에게는 절반, 막 우두머리에게는 전부 적용됩니다.`,
        },
        {
          en: `No resistance or immunity stops the bleed. A new one on a bleeding monster starts its <b>8</b> seconds again rather than adding.`,
          ko: `어떤 저항이나 면역도 출혈을 막지 못합니다. 출혈 중인 괴물에게 다시 걸리면 더해지지 않고 <b>8</b>초가 다시 시작됩니다.`,
        },
        {
          en: `Crushing Blow, Open Wounds, Life Stolen and items’ poison work on the blows of your weapon skills, those that add an element too (Fire Arrow’s arrow, Berserk’s swing, Vengeance’s blow), as in Diablo II, and on the physical hits of a few other skills that strike as blows, such as the Druid’s Twister and Tornado, the Assassin’s blade traps and shadows. Life Stolen heals only from a blow’s physical part: Fire Arrow’s bow shot, not its fire. Most spells and summons never use them.`,
          ko: `강타, 상처 악화, 생명력 훔치기, 아이템의 독은 디아블로 II처럼 무기 기술의 공격에 적용되며, 원소를 더하는 기술(${ko('Fire Arrow')}의 화살, ${ko('Berserk')}의 타격, ${ko('Vengeance')}의 공격)도 포함됩니다. 공격처럼 맞히는 몇몇 기술의 물리 공격에도 적용됩니다. 드루이드의 ${ko('Twister')}과 ${ko('Tornado')}, 암살자의 칼날 덫과 그림자 등입니다. 생명력 훔치기는 공격의 물리 부분으로만 회복합니다. ${ko('Fire Arrow')}의 경우 화염이 아닌 활의 사격입니다. 대부분의 주문과 소환수는 이를 쓰지 않습니다.`,
        },
      ],
    },
    {
      id: 'skills-and-speed',
      title: { en: 'Skill levels and speed', ko: '기술 레벨과 속도' },
      rules: [
        {
          en: `Each of your class’s three skill trees has its line: the levels items add to every skill and passive on it, +all skills and +that tree. Where an element’s +skills reach its skills too (+Fire Skills), the line shows the skills’ number beside it.`,
          ko: `직업의 세 기술 트리마다 한 줄이 있습니다. 아이템이 그 트리의 모든 기술과 지속 효과에 더하는 레벨(모든 기술 +, 해당 트리 +)입니다. 원소 기술 보너스(화염 기술 +)가 그 트리의 기술에도 적용되면 기술의 수치가 옆에 표시됩니다.`,
        },
        {
          en: `A level past a skill’s maximum still adds to it, as in Diablo II. The Druid’s pelts are items in Diablo II, not skills: +skills don’t raise them.`,
          ko: `디아블로 II처럼 기술의 최대 레벨을 넘은 레벨도 효과가 있습니다. 드루이드의 가죽은 디아블로 II에서 기술이 아닌 아이템이므로 +기술로 오르지 않습니다.`,
        },
        {
          en: `<b>Faster Cast Rate</b> shortens every skill’s recharge. It is one total: items (The Siege’s Faster Cast Rate boons among them), half their Increased Attack Speed, their mana lines, the Faster Cast Rate passive (<b>+${CARD_FCR}%</b> a level) and, for the Paladin, Meditation. A weapon attack’s (a swing, a shot, a throw, a kick) takes the same total with items’ own Faster Cast Rate left out and their Increased Attack Speed whole, as in Diablo II, plus or minus its weapon’s speed.`,
          ko: `<b>시전 속도</b>는 모든 기술의 재사용 대기 시간을 줄입니다. 하나의 합계로 계산됩니다. 아이템(${ko('The Siege')}의 시전 속도 은총 포함), 아이템 공격 속도의 절반, 아이템의 마나 속성, 시전 속도 지속 효과(레벨마다 <b>+${CARD_FCR}%</b>), 성기사는 ${ko('Meditation')}까지입니다. 무기 공격(휘두르기, 사격, 투척, 발차기)은 디아블로 II처럼 아이템 자체의 시전 속도를 빼고 아이템의 공격 속도를 그대로 넣은 같은 합계를 쓰며, 무기의 속도만큼 더하거나 뺍니다.`,
        },
        {
          en: `That total goes through diminishing returns, as in Diablo II, to a cap: no recharge gets more than <b>${pct(1 - 100 / FCR_RATE_CAP)}</b> shorter. For a Sorceress, a Necromancer, a Druid or an Assassin the cap is soft: past <b>${pct(1 - 100 / FCR_RATE_CAP)}</b> shorter, more counts at half, up to <b>${pct(1 - 100 / FCR_RATE_CEILING)}</b> shorter. The table below gives the curve. There are no breakpoints: every point counts.`,
          ko: `이 합계는 디아블로 II처럼 수확 체감을 거쳐 상한에 이릅니다. 재사용 대기 시간은 <b>${pct(1 - 100 / FCR_RATE_CAP)}</b>보다 더 줄지 않습니다. ${ko('Sorceress')}, ${ko('Necromancer')}, ${ko('Druid')}, ${ko('Assassin')}의 상한은 부드럽습니다. 재사용 대기 시간이 <b>${pct(1 - 100 / FCR_RATE_CAP)}</b>를 넘게 줄면 그 이상은 절반만 적용되어 최대 <b>${pct(1 - 100 / FCR_RATE_CEILING)}</b>까지 줄어듭니다. 곡선은 아래 표에 있습니다. 구간은 없으며 모든 포인트가 효과가 있습니다.`,
        },
        {
          // literal: Diablo II's cast rate cap of 175, named in fcr.ts:16-17 (FCR_RATE_CAP's comment), not a constant.
          en: `Unlike Diablo II, the cap is higher and the curve reaches it sooner: a skill casts at most <b>${num(FCR_RATE_CAP / 100)}</b> times as often as at 0%, where Diablo II’s cap is 1.75 times. A Sorceress, a Necromancer, a Druid or an Assassin casts in full up to it, then at half, up to <b>${num(FCR_RATE_CEILING / 100)}</b> times. Every class’s weapon attacks go on past it the same way, at half up to <b>${num(FCR_RATE_CEILING / 100)}</b> times.`,
          ko: `디아블로 II와 달리 상한이 더 높고 곡선이 더 빨리 상한에 이릅니다. 기술은 0%일 때보다 최대 <b>${num(FCR_RATE_CAP / 100)}</b>배 자주 시전되며, 디아블로 II의 상한은 1.75배입니다. ${ko('Sorceress')}, ${ko('Necromancer')}, ${ko('Druid')}, ${ko('Assassin')}는 거기까지 그대로 빨라지고, 그 위로는 절반만 적용되어 최대 <b>${num(FCR_RATE_CEILING / 100)}</b>배까지 빨라집니다. 모든 직업의 무기 공격도 같은 방식으로 그 위로 절반만 적용되어 최대 <b>${num(FCR_RATE_CEILING / 100)}</b>배까지 빨라집니다.`,
        },
        {
          en: `Your skills’ own hastes (Warmth, Fanaticism, Burst of Speed, the Druid’s Solar Creeper) multiply on top, under the same cap.`,
          ko: `기술 자체의 가속(${ko('Warmth')}, ${ko('Fanaticism')}, ${ko('Burst of Speed')}, 드루이드의 ${ko('Solar Creeper')})은 그 위에 곱해지며, 같은 상한을 받습니다.`,
        },
        {
          en: `Charsi’s Faster Cast Rate (<b>+${CHARSI_FCR}%</b> a rank, <b>${POWER_UPS.fcr.maxRank}</b> ranks) adds outside the curve and raises the cap by as much: with all <b>${POWER_UPS.fcr.maxRank}</b>, a recharge can be <b>${pct(1 - 100 / charsiCap)}</b> shorter, a Sorceress’s, a Necromancer’s, a Druid’s or an Assassin’s <b>${pct(1 - 100 / charsiCeiling)}</b>, and each rank past them adds a little more.`,
          ko: `${ko('Charsi')}의 시전 속도(단계마다 <b>+${CHARSI_FCR}%</b>, <b>${POWER_UPS.fcr.maxRank}</b>단계)는 곡선 밖에서 더해지고 상한도 그만큼 올립니다. <b>${POWER_UPS.fcr.maxRank}</b>단계 모두면 재사용 대기 시간이 <b>${pct(1 - 100 / charsiCap)}</b>까지, ${ko('Sorceress')}, ${ko('Necromancer')}, ${ko('Druid')}, ${ko('Assassin')}는 <b>${pct(1 - 100 / charsiCeiling)}</b>까지 줄 수 있고, 그 이상의 단계는 조금씩 더합니다.`,
        },
        {
          en: `The screen shows your total and how much shorter your recharges are. Its hover shows your cap and the total that reaches it, where half begins for a caster, and how much of yours counts at half or does nothing.`,
          ko: `화면에는 합계와 재사용 대기 시간이 얼마나 줄었는지가 표시됩니다. 마우스를 올리면 상한과 그에 이르는 합계, 시전 계열 직업은 절반만 적용되기 시작하는 지점, 그리고 절반만 적용되거나 효과가 없는 양이 표시됩니다.`,
        },
        {
          en: `<b>Faster Run/Walk</b> is one total: items, the Faster Run/Walk passive (<b>+${frwCard}%</b> a level) and Charsi’s (<b>+${CHARSI_FRW}%</b> a rank). It goes through Diablo II’s diminishing returns and never reaches <b>${FRW_BASE}%</b> faster (the table below).`,
          ko: `<b>달리기/걷기 속도</b>는 하나의 합계입니다. 아이템, 달리기/걷기 속도 지속 효과(레벨마다 <b>+${frwCard}%</b>), ${ko('Charsi')}(단계마다 <b>+${CHARSI_FRW}%</b>)입니다. 디아블로 II의 수확 체감을 거치며 <b>${FRW_BASE}%</b> 빨라지는 데 이르지 않습니다(아래 표).`,
        },
        {
          en: `Skills’ own speed (Increased Speed, Burst of Speed, Vigor, Frenzy, Feral Rage) adds in full on top. The screen shows how much faster than your base speed you run now.`,
          ko: `기술 자체의 속도(${ko('Increased Speed')}, ${ko('Burst of Speed')}, ${ko('Vigor')}, ${ko('Frenzy')}, ${ko('Feral Rage')})는 그 위에 그대로 더해집니다. 화면에는 지금 기본 속도보다 얼마나 빨리 달리는지가 표시됩니다.`,
        },
        {
          en: `<b>Faster Hit Recovery</b> (not on the screen): a hit that takes at least <b>1/${flinch}</b> of your maximum life plays your hit animation. Unlike Diablo II it never stops you: you keep running and your skills keep firing. Faster Hit Recovery shortens it, through Diablo II’s diminishing returns.`,
          ko: `<b>타격 회복 속도</b>(화면에 표시되지 않음): 최대 생명력의 <b>${flinch}분의 1</b> 이상을 빼앗는 공격은 피격 동작을 재생합니다. 디아블로 II와 달리 영웅을 멈추지 않습니다. 계속 달리고 기술도 계속 시전됩니다. 타격 회복 속도는 디아블로 II의 수확 체감을 거쳐 이 동작을 줄입니다.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Faster Cast Rate', ko: '시전 속도' },
            { en: 'Recharges shorter by: a Sorceress, Necromancer, Druid or Assassin', ko: `재사용 대기 감소: ${ko('Sorceress')}, ${ko('Necromancer')}, ${ko('Druid')}, ${ko('Assassin')}` },
            { en: 'A Paladin, Barbarian or Amazon', ko: `${ko('Paladin')}, ${ko('Barbarian')}, ${ko('Amazon')}` },
          ],
          rows: fcrRows.map((f) => [`${Math.round(f)}%`, ...(['sorceress', 'paladin'] as const).map((cls) => pct(1 - castShare({ castSpeed: fcrSpeed(f), castBase: 0, cls })))]),
          numeric: true,
        },
        {
          head: [
            { en: 'Faster Run/Walk', ko: '달리기/걷기 속도' },
            { en: 'You run faster by', ko: '실제 이동 속도 증가' },
          ],
          rows: frwRows.map((f) => [`${f}%`, `${effectiveFrw(f)}%`]),
          numeric: true,
        },
      ],
    },
    {
      id: 'defense',
      title: { en: 'Defense and resistances', ko: '방어와 저항' },
      rules: [
        {
          en: `<b>Defense</b> makes monsters’ blows and arrows miss you, as in Diablo II. Each melee blow or missile with physical damage hits by the monster’s Attack Rating against your Defense, times twice its level over its level and yours: at least <b>5%</b> of them and at most <b>95%</b>. A miss does nothing to you, its fire, cold, poison and curse with it.`,
          ko: `<b>방어력</b>은 디아블로 II처럼 괴물의 공격과 화살을 빗나가게 합니다. 근접 공격이나 물리 피해가 있는 투사체는 괴물의 공격 등급과 내 방어력, 그리고 괴물 레벨의 두 배를 괴물 레벨과 내 레벨의 합으로 나눈 값으로 적중합니다. 최소 <b>5%</b>, 최대 <b>95%</b>가 적중합니다. 빗나간 공격은 화염, 냉기, 독, 저주까지 아무 효과도 주지 않습니다.`,
        },
        {
          en: `Your Defense is your armour’s and charms’ (an armour’s base Defense raised by its Enhanced Defense, and +Defense), and a quarter of your Dexterity, raised by skills’ +% Defense: Iron Skin, Shout, Defiance, Holy Shield, the Werebear and the Armor Shrine. An armour’s box shows its Defense.`,
          ko: `방어력은 방어구와 부적의 방어력(방어구의 기본 방어력에 방어력 증가를 적용한 값과 +방어력)에 민첩의 4분의 1을 더하고, 기술의 방어력 +%(${ko('Iron Skin')}, ${ko('Shout')}, ${ko('Defiance')}, ${ko('Holy Shield')}, ${ko('Werebear')}, ${ko('Armor Shrine')})로 올린 값입니다. 방어구 설명에 방어력이 표시됩니다.`,
        },
        {
          en: `A monster rolls to hit as Diablo II’s does at most at level <b>99</b> and <b>8</b> players, where Diablo II’s tables end: its Attack Rating and its level’s share alike. Deeper Terror tiers raise monsters’ life and damage, not their aim.`,
          ko: `괴물의 적중 판정은 디아블로 II의 표가 끝나는 레벨 <b>99</b>, 플레이어 <b>8</b>명까지만 디아블로 II처럼 오릅니다. 공격 등급과 레벨 몫 모두 그렇습니다. 더 깊은 공포 영역 단계는 괴물의 생명력과 피해를 올리지만, 명중은 올리지 않습니다.`,
        },
        {
          en: `<b>Damage Reduced</b> is how much less physical damage you take, at most <b>${MAX_DAMAGE_REDUCTION}%</b>, as in Diablo II, and <b>${TERROR_CAPS.damageReduced}%</b> in a Terror tier (see <a href="@wiki/terror/">Terror tiers</a>). The screen shows the cap where you are, the camp’s ${MAX_DAMAGE_REDUCTION}%; past it, its hover and the stats’ second page say what you hold in all. It cuts physical hits alone: fire, cold, lightning and poison go by resistances, and magic only by Magic Damage Reduced.`,
          ko: `<b>피해 감소</b>는 받는 물리 피해가 얼마나 줄어드는지이며, 디아블로 II처럼 최대 <b>${MAX_DAMAGE_REDUCTION}%</b>이고 공포 영역 단계에서는 <b>${TERROR_CAPS.damageReduced}%</b>입니다(<a href="@wiki/terror/">공포 영역 단계</a> 참고). 화면은 지금 있는 곳의 상한(야영지에서는 ${MAX_DAMAGE_REDUCTION}%)을 보여 주며, 상한을 넘으면 마우스를 올렸을 때와 능력치 두 번째 페이지에 가진 수치 전체가 나옵니다. 물리 공격만 줄입니다. 화염, 냉기, 번개, 독은 저항을 따르고, 마법은 ${ko('Magic Damage Reduced by')}만 받습니다.`,
        },
        {
          en: `Its sources: items’ Damage Reduced by %, Damage Reduced by a number (each <b>${num(1 / damageReducedPoint)}</b> is 1%), Charsi’s ranks, the Assassin’s Fade and the Necromancer’s Bone Armor. Defense doesn’t add to it, nor do Battle Orders and the Werewolf, which give no Defense in Diablo II. On the character screen it is in Defense’s hover.`,
          ko: `출처: 아이템의 피해 감소 %, 수치 피해 감소(<b>${num(1 / damageReducedPoint)}</b>마다 1%), ${ko('Charsi')}의 단계, ${ko('Assassin')}의 ${ko('Fade')}, ${ko('Necromancer')}의 ${ko('Bone Armor')}입니다. 방어력은 더해지지 않으며, 디아블로 II에서 방어력을 주지 않는 ${ko('Battle Orders')}와 ${ko('Werewolf')}도 더하지 않습니다. 캐릭터 화면에서는 방어력 칸에 마우스를 올리면 보입니다.`,
        },
        {
          en: `<b>Damage Taken</b> shows only while something cuts every hit you take, whatever its type, such as the Werebear’s Thick Hide option: the share of each hit that still reaches you.`,
          ko: `<b>받는 피해</b>는 ${ko('Werebear')}의 ${ko('Thick Hide')} 기술 변형처럼 유형과 관계없이 모든 공격을 줄이는 효과가 있을 때만 표시됩니다. 각 공격 중 실제로 받는 비율입니다.`,
        },
        {
          en: `<b>Resistances</b> (fire, cold, lightning, poison) show after the difficulty’s penalty, as Diablo II’s screen does (the table below; a Terror tier’s is Hell’s), and red below 0. Each is at most <b>${cap}%</b>, raised by +% to Maximum Resist up to <b>${HARD_MAX_RESIST}%</b>, and at least -100%. Its hover says how far your resistance goes past the cap, and your Absorb of that element.`,
          ko: `<b>저항</b>(화염, 냉기, 번개, 독)은 디아블로 II의 화면처럼 난이도 불이익이 적용된 값으로 표시되며(아래 표, 공포 영역 단계는 지옥과 같음), 0 미만이면 빨간색입니다. 각각 최대 <b>${cap}%</b>, 최대 저항 +%로 <b>${HARD_MAX_RESIST}%</b>까지 오르며, 최소 -100%입니다. 마우스를 올리면 상한을 넘는 저항과 그 원소의 흡수가 표시됩니다.`,
        },
        {
          en: `A resistance takes its share off each hit of its element: at ${cap}%, ${100 - cap}% of the hit gets through. Cain’s Scroll of Resistance gives <b>+${QUEST_GIFTS.scroll}</b> to all four. There is no magic resistance.`,
          ko: `저항은 같은 원소의 공격마다 그 비율만큼 피해를 줄입니다. ${cap}%면 공격의 ${100 - cap}%만 받습니다. 케인의 ${ko('Scroll of Resistance')}는 네 저항 모두에 <b>+${QUEST_GIFTS.scroll}</b>를 줍니다. 마법 저항은 없습니다.`,
        },
        {
          en: `Every Terror tier raises these caps, the same at each tier: Damage Reduced to <b>${TERROR_CAPS.damageReduced}%</b>, resistances to <b>${TERROR_CAPS.maxResist}%</b> and <b>${TERROR_CAPS.hardMaxResist}%</b> at most, and each point of Vitality gives <b>${TERROR_CAPS.vitality}</b> times its life (<a href="@wiki/terror/#defenses">Terror</a>).`,
          ko: `모든 공포 영역 단계는 이 상한을 단계와 관계없이 똑같이 높입니다. 피해 감소는 <b>${TERROR_CAPS.damageReduced}%</b>, 저항은 <b>${TERROR_CAPS.maxResist}%</b>, 최대 <b>${TERROR_CAPS.hardMaxResist}%</b>까지이며, 활력 1포인트는 생명력을 <b>${TERROR_CAPS.vitality}</b>배로 줍니다(<a href="@wiki/terror/#defenses">공포 영역</a>).`,
        },
        {
          en: `A monster’s Conviction you stand in lowers your fire, cold and lightning resistance more. More on monsters’ hits: <a href="@wiki/damage/#your-defenses">Damage</a>.`,
          ko: `괴물의 ${ko('Conviction')} 안에 서 있으면 화염, 냉기, 번개 저항이 더 낮아집니다. 괴물의 공격은 <a href="@wiki/damage/#your-defenses">피해</a>를 참고하세요.`,
        },
      ],
      tables: [
        {
          head: [
            { en: 'Difficulty', ko: '난이도' },
            { en: 'Penalty to fire, cold, lightning and poison resistance', ko: '화염, 냉기, 번개, 독 저항 불이익' },
          ],
          rows: DIFFICULTIES.map((x): (Line | string)[] => [{ en: DIFFICULTY_NAMES[x], ko: DIFFICULTY_KO[x] }, `${DIFFICULTY[x].resistPenalty}`]),
          numeric: true,
        },
      ],
    },
    {
      id: 'finding',
      title: { en: 'Magic Find, gold and experience', ko: '마법 발견, 골드, 경험치' },
      rules: [
        {
          en: `<b>Magic Find</b> raises the chance an item dropped is magic, rare, set or unique, or a runeword. It counts less for rares, sets, runewords and uniques, as in Diablo II. A Terror tier adds <b>+${terror.tierPay.perTier.magicFind}%</b> a tier up to tier ${terror.tierPay.rampTier} and <b>+${terror.tierPay.pastRamp.magicFind}%</b> a tier after it.`,
          ko: `<b>마법 발견</b>은 떨어진 아이템이 마법, 희귀, 세트, ${ko('Runewords')}, 고유 아이템일 확률을 높입니다. 디아블로 II처럼 희귀, 세트, ${ko('Runewords')}, 고유 아이템에는 덜 적용됩니다. 공포 영역 단계는 ${terror.tierPay.rampTier}단계까지 단계마다 <b>+${terror.tierPay.perTier.magicFind}%</b>, 그 뒤로는 단계마다 <b>+${terror.tierPay.pastRamp.magicFind}%</b>를 더합니다.`,
        },
        {
          en: `At level ${MAX_LEVEL} an Experience Shrine gives <b>+${FORTUNE_MAGIC_FIND}%</b> Magic Find for its time in place of experience. It counts on the drops, not in the screen’s number.`,
          ko: `레벨 ${MAX_LEVEL}에서는 ${ko('Experience Shrine')}이 경험치 대신 지속되는 동안 마법 발견 <b>+${FORTUNE_MAGIC_FIND}%</b>를 줍니다. 떨어지는 아이템에 적용되며, 화면의 수치에는 포함되지 않습니다.`,
        },
        {
          en: `<b>Gold Find</b> is more gold from gold piles and chests. <b>Gold</b> is the gold you carry: your banked gold, and in a run the run’s gold not yet banked too. You spend banked gold at Charsi’s.`,
          ko: `<b>골드 획득</b>은 골드 더미와 상자에서 얻는 골드를 늘립니다. <b>골드</b>는 가지고 있는 골드입니다. 보관한 골드이며, 판 중에는 아직 보관되지 않은 판의 골드도 더합니다. 보관한 골드는 ${ko('Charsi')}에게서 씁니다.`,
        },
        {
          en: `Items’ +% to Experience Gained and Charsi’s Experience ranks (not on the screen) add to the Experience Shrine’s bonus: they are one sum, as in Diablo II.`,
          ko: `아이템의 ${ko('to Experience Gained')} +%와 ${ko('Charsi')}의 경험치 단계(화면에 표시되지 않음)는 ${ko('Experience Shrine')}의 보너스에 더해집니다. 디아블로 II처럼 모두 하나의 합입니다.`,
        },
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'stats/',
  group: 'hero',
  title: { en: 'Stats', ko: '수치' },
  sub: { en: 'Every line of the character screen: what it does here, its cap and its exceptions.', ko: '캐릭터 화면의 모든 줄: 이 게임에서의 효과, 상한, 예외.' },
  description: 'D2 Survivors character screen: life, mana, damage, Faster Cast Rate, Faster Run/Walk, Defense, Damage Reduced, resistances, Crushing Blow, Deadly Strike, Open Wounds, Magic Find, and what each does.',
  covers: [
    'src/game/terrorCaps.ts',
    'src/game/heroStats.ts',
    'src/game/character.ts',
    'src/game/d2hud.ts',
    'src/game/skillDamage.ts',
    'src/game/Game.ts',
    'src/game/items.ts',
    'src/game/itemStats.ts',
    'src/game/life.ts',
    'src/game/mana.ts',
    'src/game/fcr.ts',
    'src/game/frw.ts',
    'src/game/combat.ts',
    'src/game/strikes.ts',
    'src/game/bestiary.ts',
    'src/game/afflictions.ts',
    'src/game/terror.ts',
    'src/game/upgrades.ts',
    'src/game/meta.ts',
    'src/game/quests.ts',
    'src/game/cainRewards.ts',
    'src/game/difficulty.ts',
    'src/game/experience.ts',
    'src/game/terrorAffixes.ts',
    'src/game/skillModTable.ts',
    'src/game/classes/sorceress.ts',
    'src/game/classes/druid.ts',
    'src/game/classes/assassin.ts',
    'src/game/classes/barbarian.ts',
    'src/game/classes/paladin.ts',
    'src/game/defense.ts',
    'src/game/config.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
