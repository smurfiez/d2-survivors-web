// The wiki's Runewords page (HOR-4450): how runewords drop and what they carry, their runes' levels, keeping them, and
// where they differ from Diablo II. The list of every runeword is drawn under these rules in the browser (render.ts
// runewordsList, items.ts startRunewords): its properties are Diablo II's own, from the player's files, never in the
// page, as the Uniques and Sets pages keep theirs. Every number is the game's own.
import { ESSENCE, ETHEREAL_LINE, RUNE_STEP, RUNEWORD_BASE_FLOOR, RUNEWORD_ETHEREAL, RUNEWORD_FLOOR_LEVELS, RUNEWORD_MIN_BASES, RUNEWORD_SHARE } from '../../game/items.ts';
import { ACTION_NAMES, RULE_NAMES } from '../../game/lootFilter.ts';
import { MARK_SECONDS, markMods } from '../../game/gearHooks.ts';
import { TEMPER_STEP } from '../../leaderboard/forge.ts';
import { D2R_RUNEWORD_NAMES, RUNES, RUNEWORDS, TERROR_RUNE_LEVEL, TOP_RUNES } from '../../game/runewordList.ts';
import { tierLevel } from '../../game/terror.ts';
import { both } from '../data.ts';
import type { Section, WrittenPage } from './types.ts';

/** A game name in Korean as ko.json has it, else the English. */
const ko = (en: string) => both(en).ko ?? en;
/** A runeword's name in Korean: ko.json's item entry, as the Uniques tab names it. */
const koItem = (en: string) => both(`item:${en}`).ko ?? ko(en);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const oneIn = (p: number) => Math.round(1 / p);
/** Mark of the Bear's Increased Attack Speed and Damage Reduced at a level (HOR-8992). */
const bear = (level: number) => markMods('markOfTheBear', level).map((mod) => mod.value);

function sections(): Section[] {
  const level = (rune: string) => RUNES.find((r) => r.name === rune)!.level;
  const index = (rune: string) => RUNES.findIndex((r) => r.name === rune);
  const runeLevels = RUNES.map((r) => `${r.name} <b>${r.level}</b>`).join(', ');
  const lowest = Math.min(...RUNEWORDS.map((r) => r.lvl));
  const lowestNames = RUNEWORDS.filter((r) => r.lvl === lowest).map((r) => r.name);
  const top = [...TOP_RUNES];
  const jahPerSol = Math.pow(RUNE_STEP, index('Jah') - index('Sol'));
  const ladder = ['Enigma', 'Grief', 'Infinity'].filter((name) => RUNEWORDS.some((r) => r.name === name));
  const names = (list: string[], and: string) => `${list.slice(0, -1).join(', ')} ${and} ${list[list.length - 1]}`;
  const runewordLine = { en: RULE_NAMES.runeword, ko: ko(RULE_NAMES.runeword) };
  const pick = { en: ACTION_NAMES.pick, ko: ko(ACTION_NAMES.pick) };
  const ethereal = { en: ETHEREAL_LINE, ko: both(ETHEREAL_LINE).ko ?? '무형 (수리 불가)' };
  const runewordsTab = { en: 'Runewords', ko: both('Runewords').ko ?? '룬어' };
  const siege = { en: 'The Siege', ko: ko('The Siege') };
  // D2R's (HOR-7670), beside 1.14's.
  const d2r = RUNEWORDS.filter((r) => D2R_RUNEWORD_NAMES.has(r.name)).map((r) => r.name);
  const classic = RUNEWORDS.length - d2r.length;
  const [lowFloor, highFloor] = RUNEWORD_FLOOR_LEVELS.map((lvl) => RUNES.find((r) => r.level === lvl)!);
  return [
    {
      id: 'drops',
      title: { en: 'How they drop', ko: '떨어지는 방식' },
      rules: [
        {
          en: `A runeword drops already made, its runes in its sockets, as a unique does. No rune or white base is ever an item, so a runeword is never made from runes, and no jewel or ${ESSENCE} goes in one. It lands with a unique’s chime and Diablo II’s rune drop sound.`,
          ko: `룬어는 고유 아이템처럼 홈에 룬이 박힌 완성된 상태로 떨어집니다. 룬과 일반 기본 아이템은 아이템으로 나오지 않으므로, 룬으로 룬어를 만들 일은 없고, 룬어에는 주얼이나 ${ko(ESSENCE)}를 넣을 수 없습니다. 떨어질 때 고유 아이템의 효과음과 디아블로 II의 룬 떨어지는 소리가 함께 납니다.`,
        },
        {
          en: `A drop rolls for a runeword right after its unique roll: the same roll, with <b>${pct(RUNEWORD_SHARE)}</b> of the drop’s unique bonus (<a href="@wiki/items/#quality">Items</a>). Magic Find counts as it does on the unique roll.`,
          ko: `드롭은 고유 판정 바로 뒤에 룬어 판정을 합니다. 같은 판정이지만 드롭의 고유 보너스는 <b>${pct(RUNEWORD_SHARE)}</b>만 적용됩니다(<a href="@wiki/items/#quality">아이템</a>). 마법 아이템 발견은 고유 판정에서처럼 계산됩니다.`,
        },
        {
          // literal: measured, not computed (docs/balance/2026-10-28-runewords.md): 20,000 Hell drops at item level 85 gave
          // 532 uniques and 118 runewords, and Hell gives 5 or so uniques a run.
          en: `Runewords come about once for every <b>4.5</b> uniques: about one a Hell run, as measured.`,
          ko: `룬어는 고유 아이템 약 <b>4.5</b>개마다 하나꼴로 나옵니다. 잰 값으로 지옥 한 판에 하나 정도입니다.`,
        },
        {
          en: `A runeword drop can be any runeword its item level reaches. A runeword’s level is its highest rune’s (<a href="#runes">below</a>), from <b>${lowest}</b> (${lowestNames.join(', ')}). With none in reach, the drop is a rare instead.`,
          ko: `룬어 드롭은 아이템 레벨이 닿는 모든 룬어가 될 수 있습니다. 룬어의 레벨은 가장 높은 룬의 레벨이며(<a href="#runes">아래</a>), 가장 낮은 것은 <b>${lowest}</b>입니다(${lowestNames.map(koItem).join(', ')}). 나올 수 있는 것이 없으면 희귀 아이템이 됩니다.`,
        },
        {
          en: `The runewords of the six top runes (${top.join(', ')}), ${names(ladder, 'and')} among them, drop only from item level <b>${TERROR_RUNE_LEVEL}</b>. Every Terror tier’s drop reaches it, from tier 1’s <b>${tierLevel(1)}</b>, and so does every drop in <a href="@wiki/the-siege/">${siege.en}</a>. In Hell only the act bosses past Act I and the deepest areas and their elites do (<a href="@wiki/items/#item-level">Items</a>).`,
          ko: `최상급 룬 여섯 개(${top.join(', ')})의 룬어(${ladder.map(koItem).join(', ')} 포함)는 아이템 레벨 <b>${TERROR_RUNE_LEVEL}</b>부터만 떨어집니다. 공포 영역 단계의 드롭은 1단계의 <b>${tierLevel(1)}</b>부터 모두 이 레벨에 닿으며, <a href="@wiki/the-siege/">${siege.ko}</a>의 모든 드롭도 마찬가지입니다. 지옥에서는 1막 이후의 막 우두머리와 가장 깊은 지역, 그곳의 정예 괴물만 닿습니다(<a href="@wiki/items/#item-level">아이템</a>).`,
        },
        {
          en: `Which one goes by its rarest rune, each rune <b>${pct(RUNE_STEP - 1)}</b> rarer than the one before: a Jah runeword comes up once for each <b>${jahPerSol.toFixed(1)}</b> Sol ones.`,
          ko: `어느 룬어가 나올지는 가장 희귀한 룬으로 정해지며, 룬마다 앞의 룬보다 <b>${pct(RUNE_STEP - 1)}</b>씩 희귀합니다. Sol 룬어 <b>${jahPerSol.toFixed(1)}</b>개마다 Jah 룬어가 하나 나옵니다.`,
        },
        {
          en: `It comes on a base it fits: one of the item types it takes (<a href="#list">below</a>), with the sockets its runes need at its item level, that the drop’s treasure class reaches.`,
          ko: `룬어는 들어갈 수 있는 기본 아이템으로 나옵니다. 그 룬어가 받는 아이템 종류(<a href="#list">아래</a>) 중, 아이템 레벨에서 룬 수만큼 홈이 있고 드롭의 보물 등급이 닿는 기본 아이템입니다.`,
        },
        {
          en: `Its bases are of the highest tier among them (normal, exceptional or elite), and of the tier below too where the top has fewer than <b>${RUNEWORD_MIN_BASES}</b>. Where any fit, only bases your class can use: never another class’s shield or claw.`,
          ko: `기본 아이템은 그중 가장 높은 등급(일반, 확장, 정예)이며, 가장 높은 등급이 <b>${RUNEWORD_MIN_BASES}</b>개 미만이면 한 단계 아래 등급도 나옵니다. 맞는 것이 있으면 내 직업이 쓸 수 있는 기본 아이템만 나오며, 다른 직업의 방패나 클러는 나오지 않습니다.`,
        },
        {
          en: `A low runeword, up to ${lowFloor.name}’s level (<b>${lowFloor.level}</b>), comes on any of those. A rarer one comes only on bases near the best of their kind, the same item type and hands (a one-handed axe beside the one-handed axes): their damage or defense, less for the Strength they ask, near the best’s. The bar rises with the runeword’s level, to <b>${pct(RUNEWORD_BASE_FLOOR)}</b> of the best from ${highFloor.name}’s (<b>${highFloor.level}</b>), and at least <b>${RUNEWORD_MIN_BASES}</b> bases always stay.`,
          ko: `${lowFloor.name}의 레벨(<b>${lowFloor.level}</b>)까지의 하위 룬어는 그중 아무 기본 아이템으로나 나옵니다. 더 희귀한 룬어는 같은 종류 중 최상급에 가까운 기본 아이템으로만 나옵니다. 같은 아이템 종류, 같은 한손·양손 구분끼리 비교하며(한손 도끼는 한손 도끼끼리), 요구 힘을 감안한 피해나 방어력이 가장 좋은 것에 가까워야 합니다. 이 기준은 룬어의 레벨에 따라 올라가며, ${highFloor.name}의 레벨(<b>${highFloor.level}</b>)부터는 가장 좋은 것의 <b>${pct(RUNEWORD_BASE_FLOOR)}</b>입니다. 기본 아이템은 언제나 <b>${RUNEWORD_MIN_BASES}</b>개 이상 남습니다.`,
        },
        {
          en: `Each of its item types among the bases that stay is as likely as the next, and each base as likely as the others of its type: Fortitude is half body armour and half weapons, Spirit half shields and half swords.`,
          ko: `남은 기본 아이템 중 그 룬어의 아이템 종류마다 같은 확률로 나오고, 같은 종류 안에서는 기본 아이템마다 같은 확률입니다. ${koItem('Fortitude')}은(는) 절반이 갑옷, 절반이 무기이고, ${koItem('Spirit')}은(는) 절반이 방패, 절반이 검입니다.`,
        },
        {
          en: `One in <b>${oneIn(RUNEWORD_ETHEREAL)}</b> is ethereal: its base damage or defense is half again as high, and it asks a mercenary 10 less Strength and Dexterity. Its box says “${ethereal.en}” before its sockets. As in Diablo II, a bow, a crossbow or a Phase Blade, which have no durability, is never ethereal.`,
          ko: `<b>${oneIn(RUNEWORD_ETHEREAL)}</b>개 중 하나는 무형입니다. 기본 피해나 방어력이 1.5배이고, 용병에게 요구하는 힘과 민첩이 10 낮습니다. 정보 창의 홈 앞에 “${ethereal.ko}” 줄이 있습니다. 디아블로 II처럼 내구도가 없는 활, 석궁, 페이즈 블레이드는 무형이 되지 않습니다.`,
        },
      ],
    },
    {
      id: 'runes',
      title: { en: 'Runes and levels', ko: '룬과 레벨' },
      rules: [
        {
          en: `Each of Diablo II’s <b>${RUNES.length}</b> runes, with its level: ${runeLevels}.`,
          ko: `디아블로 II의 룬 <b>${RUNES.length}</b>개와 각 룬의 레벨입니다. ${runeLevels}.`,
        },
      ],
    },
    {
      id: 'properties',
      title: { en: 'What they carry', ko: '속성' },
      rules: [
        {
          en: `A runeword carries its own properties and each of its runes’: what the rune adds in a weapon, in a shield, or in a helm for any other armour. Spirit in a sword and Spirit in a shield differ.`,
          ko: `룬어에는 자체 속성과 함께 룬마다의 속성이 붙습니다. 룬이 무기, 방패, 그 밖의 방어구(투구와 같음)에 박혔을 때 더하는 속성입니다. 검과 방패의 ${koItem('Spirit')} 속성은 서로 다릅니다.`,
        },
        {
          en: `On a class’s own base it keeps that base’s own property, as in Diablo II: a Paladin shield’s resistances or Attack Rating and Enhanced Damage, a Necromancer head’s poison, an Amazon bow’s or spear’s +skills, a Sorceress orb’s life or mana. So does a class base’s random +skills to its class’s single skills (a Barbarian helm’s +3 to Battle Orders), which it keeps as the base rolled them. One you already owned without them gains them as your save loads.`,
          ko: `디아블로 II처럼 직업 전용 기본 아이템에 붙은 룬어는 그 기본 아이템 고유의 속성을 유지합니다. 성기사 방패의 저항 또는 명중률과 피해 증가, 강령술사 머리의 독, 아마존 활이나 창의 기술 보너스, 원소술사 오브의 생명력이나 마나입니다. 직업 기본 아이템의 개별 기술 보너스(야만용사 투구의 전투 지시 +3 등)도 기본 아이템에 붙은 그대로 유지합니다. 이 속성 없이 이미 가지고 있던 룬어는 저장 데이터를 불러올 때 그 속성을 얻습니다.`,
        },
        {
          en: `Each property with a range rolls within it when the runeword drops. A line based on character level grows with your level.`,
          ko: `범위가 있는 속성은 룬어가 떨어질 때 그 범위 안에서 정해집니다. 캐릭터 레벨에 따르는 줄은 레벨이 오를수록 커집니다.`,
        },
        {
          en: `Its auras, chances to cast, charges and skills work as any item’s.`,
          ko: `오라, 시전 확률, 충전, 기술은 다른 아이템과 똑같이 작동합니다.`,
        },
        {
          en: `D2R’s own properties work as in D2R. Mosaic gives the Assassin’s finishing moves a chance to keep their charges. With Metamorphosis, a Druid with Werewolf gets Mark of the Wolf on each strike, and one with Werebear Mark of the Bear, each for <b>${MARK_SECONDS}</b> seconds. Another hero has no form, and gets neither mark.`,
          ko: `D2R 고유의 속성은 D2R처럼 작동합니다. ${koItem('Mosaic')}은(는) 암살자의 마무리 기술이 충전을 소모하지 않을 확률을 줍니다. ${koItem('Metamorphosis')}을(를) 착용한 드루이드가 공격하면, ${ko('Werewolf')}가 있을 때 ${ko('Mark of the Wolf')}, ${ko('Werebear')}가 있을 때 ${ko('Mark of the Bear')}를 각각 <b>${MARK_SECONDS}</b>초 동안 얻습니다. 다른 영웅은 변신하지 않으므로 어느 징표도 얻지 못합니다.`,
        },
        {
          en: `A temper at Charsi’s Forge on a mark’s line raises its level, and each level past the first adds <b>${pct(TEMPER_STEP)}</b> of the mark’s numbers: Mark of the Bear’s +<b>${bear(1)[0]}%</b> Increased Attack Speed and <b>${bear(1)[1]}%</b> Damage Reduced become +<b>${bear(2)[0]}%</b> and <b>${bear(2)[1]}%</b>.`,
          ko: `${ko('Charsi')}의 대장간에서 징표 줄을 강화하면 그 레벨이 오르며, 첫 레벨을 넘는 레벨마다 징표 수치의 <b>${pct(TEMPER_STEP)}</b>가 더해집니다. ${ko('Mark of the Bear')}의 공격 속도 +<b>${bear(1)[0]}%</b>와 피해 감소 <b>${bear(1)[1]}%</b>는 +<b>${bear(2)[0]}%</b>와 <b>${bear(2)[1]}%</b>가 됩니다.`,
        },
        {
          en: `Its box’s Required Level is its highest rune’s, or its base’s where that is higher: Enigma’s is Jah’s <b>${level('Jah')}</b>. You never need it.`,
          ko: `정보 창의 필요 레벨은 가장 높은 룬의 것이며, 기본 아이템의 것이 더 높으면 그것입니다. ${koItem('Enigma')}의 필요 레벨은 Jah의 <b>${level('Jah')}</b>입니다. 이 레벨은 요구되지 않습니다.`,
        },
      ],
    },
    {
      id: 'keeping',
      title: { en: 'Keeping them', ko: '보관' },
      rules: [
        {
          en: `The stash’s Uniques tab keeps one of each runeword on its ${runewordsTab.en} stone, the one with a Jah rune on it, on each kind of base it comes on: Spirit on a sword and on a shield, Dream on a helm and on a shield. Every hero of your save shares it (<a href="@wiki/items/#uniques-tab">Items</a>).`,
          ko: `보관함의 고유 탭은 Jah 룬이 그려진 ${runewordsTab.ko} 돌에 룬어를 나오는 베이스 종류마다 하나씩 보관합니다: 검과 방패의 영혼, 투구와 방패의 꿈. 저장 데이터의 모든 영웅이 함께 씁니다(<a href="@wiki/items/#uniques-tab">아이템</a>).`,
        },
        {
          en: `A missing one shows its runes in gold. A kept one shows its box, and a second copy that rolled higher swaps in for it.`,
          ko: `없는 것은 룬이 금색으로 표시됩니다. 보관한 것은 정보 창이 표시되며, 더 높게 나온 두 번째 것은 그것과 교체됩니다.`,
        },
        {
          en: `Charsi’s Forge can temper a runeword and upgrade its base to the exceptional, then the elite one, keeping every line (<a href="@wiki/charsis-forge/">Charsi’s Forge</a>). On the tab an upgraded copy, then one with more tempers, counts as the higher one, whatever it rolled.`,
          ko: `찰시의 대장간에서 룬어를 강화하고, 모든 줄을 그대로 둔 채 베이스를 익셉셔널, 그다음 엘리트로 업그레이드할 수 있습니다(<a href="@wiki/charsis-forge/">찰시의 대장간</a>). 고유 탭에서는 무엇이 나왔든 업그레이드한 것, 그다음 강화가 더 많은 것이 더 높은 것으로 칩니다.`,
        },
        {
          en: `The loot filter always picks up a runeword you haven’t kept. One you have goes by its own ${runewordLine.en} line, at ${pick.en} until you set it, as a second copy may come on a better base. Set its kept card to <b>Keep</b> and every copy is picked up, whatever the line says, or to <b>Sell</b> and every second copy is sold (<a href="@wiki/items/#uniques-tab">Items</a>).`,
          ko: `아이템 필터는 보관하지 않은 룬어를 항상 줍습니다. 보관한 룬어는 따로 있는 ${runewordLine.ko} 줄을 따르며, 두 번째 것이 더 좋은 베이스로 나올 수 있으므로 직접 바꾸기 전까지 ${pick.ko}입니다. 보관한 카드를 <b>${ko(ACTION_NAMES.keep)}</b>으로 두면 그 줄과 상관없이 모두 줍고, <b>${ko(ACTION_NAMES.sell)}</b>로 두면 두 번째 것은 모두 팝니다(<a href="@wiki/items/#uniques-tab">아이템</a>).`,
        },
        {
          en: `A runeword sells as a unique does.`,
          ko: `룬어는 고유 아이템과 같은 값에 팔립니다.`,
        },
        {
          en: `On the online boards it counts as any item does: a run’s gear must be within the rolls the game gives, a runeword’s within its own and its runes’ ranges (<a href="@wiki/leaderboard-rules/#ranks">The boards</a>).`,
          ko: `온라인 순위표에서는 다른 아이템과 똑같이 계산됩니다. 판의 장비는 게임이 주는 범위 안이어야 하며, 룬어는 자체 범위와 룬의 범위 안이어야 합니다(<a href="@wiki/leaderboard-rules/#ranks">순위표</a>).`,
        },
      ],
    },
    {
      id: 'diablo-ii',
      title: { en: 'Where they differ from Diablo II', ko: '디아블로 II와 다른 점' },
      intro: {
        en: `As in Diablo II: the ${classic} runewords of 1.14 and the ${d2r.length} of Diablo II: Resurrected, ${RUNEWORDS.length} in all, their runes in order, the item types each takes, and every property with its range. These differ:`,
        ko: `디아블로 II와 같은 점은 1.14의 룬어 ${classic}개와 디아블로 II: 레저렉션의 룬어 ${d2r.length}개, 모두 ${RUNEWORDS.length}개, 룬의 순서, 룬어마다 받는 아이템 종류, 모든 속성과 그 범위입니다. 다른 점은 다음과 같습니다.`,
      },
      rules: [
        {
          en: `Runewords only drop, already made. Diablo II’s are made by putting their runes in order into a white base with the sockets.`,
          ko: `룬어는 완성된 채로 떨어지기만 합니다. 디아블로 II에서는 홈이 있는 일반 기본 아이템에 룬을 순서대로 박아 만듭니다.`,
        },
        {
          en: `A drop has a runeword roll of its own, between the unique and the set roll. Diablo II has none.`,
          ko: `드롭에는 고유와 세트 판정 사이에 룬어 판정이 따로 있습니다. 디아블로 II에는 없습니다.`,
        },
        {
          en: `A top rune’s runeword waits for item level <b>${TERROR_RUNE_LEVEL}</b>, and each rune is only <b>${pct(RUNE_STEP - 1)}</b> rarer than the one before. Diablo II’s rune drops make each high rune much rarer than the one before.`,
          ko: `최상급 룬의 룬어는 아이템 레벨 <b>${TERROR_RUNE_LEVEL}</b>부터 나오며, 룬마다 앞의 룬보다 <b>${pct(RUNE_STEP - 1)}</b>만 희귀합니다. 디아블로 II에서는 높은 룬일수록 앞의 룬보다 훨씬 희귀합니다.`,
        },
        {
          en: `The ladder’s runewords drop offline too, as in Diablo II: Resurrected 2.4, and so do the ones Resurrected added in 2.4 and 2.6: ${d2r.join(', ')}. Reign of the Warlock’s five come with the Warlock, in a game extracted from a Diablo II: Resurrected install that has the Warlock (<a href="@wiki/skills/warlock/#warlock-items">Warlock</a>).`,
          ko: `래더 전용 룬어도 디아블로 II: 레저렉션 2.4처럼 오프라인에서 떨어지며, 레저렉션이 2.4와 2.6에서 추가한 룬어도 떨어집니다. ${d2r.map(koItem).join(', ')}. 확장팩의 룬어 다섯 개는 악마술사와 함께, 악마술사가 있는 디아블로 II: 레저렉션에서 추출한 게임에 들어옵니다(<a href="@wiki/skills/warlock/#warlock-items">악마술사</a>).`,
        },
        {
          en: `A runeword asks no level to wear, as no item here does, and the stash’s Uniques tab keeps one of each on each kind of base.`,
          ko: `이 게임의 다른 아이템처럼 룬어도 착용 레벨을 요구하지 않으며, 보관함의 고유 탭이 베이스 종류마다 하나씩 보관합니다.`,
        },
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'items/runewords/',
  group: 'items',
  title: { en: 'Runewords', ko: '룬어' },
  sub: { en: 'How runewords drop, and every runeword with its runes and properties.', ko: '룬어가 떨어지는 방식과, 모든 룬어의 룬과 속성.' },
  description: 'How runewords drop in D2 Survivors, already made: how often, from which item level, on which bases. Every runeword with its runes, item types and properties.',
  covers: ['src/game/items.ts', 'src/game/lootFilter.ts', 'src/game/runewordList.ts', 'src/game/terror.ts', 'src/game/uniquesTab.ts', 'src/leaderboard/rolls.ts'],
  checked: '4c87bb0ad',
  list: 'runewords',
  sections,
};
