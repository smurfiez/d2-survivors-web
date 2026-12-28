// The wiki's Tools of the Trade page (HOR-8111, docs/design/2026-11-16-tools-of-the-trade.md): how the mode opens, its
// waves on the River of Flame, the picks and their tiers, the two essences, the handicaps, the final fight with The Smith,
// a death, and the crafted item and the Forge. Every number is the game's own (craft.ts, craftRun.ts).
import {
  CARD_COUNT,
  CRAFT_COSTS,
  CRAFT_LINES,
  CRAFT_PICKS,
  CRAFT_UNLOCK,
  HANDICAPS,
  JEWELLERY_BASES,
  JEWELLERY_WEIGHT,
  QUIVER_BASES,
  socketsAt,
  TIER_NAMES,
  tierOdds,
  tierValue,
  type Tier,
} from '../../game/craft.ts';
import { CRAFT_ITEM, CRAFT_NAME, CRAFT_WAVE_MOST, craftWaveSize, ELITE_DROPS, smithDropChance, SMITHS, WAVE_DROPS, waveDropChance, WAVE_STEP, type CraftEssence } from '../../game/craftRun.ts';
import { DESTRUCTION_ESSENCE, ESSENCE, HATRED_ESSENCE, TERROR_ESSENCE } from '../../game/items.ts';
import { temperCap, UPGRADE_COSTS } from '../../leaderboard/forge.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

const line = (en: string, ko: string): Line => ({ en, ko });
/** A game name: ko.json's Korean, else the English. */
const name = (en: string): Line => ({ en, ko: both(en).ko ?? en });
const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
const TIERS: Tier[] = [0, 1, 2, 3];

/** Each handicap's name, by its id, as the table lists them. */
const HANDICAP_NAMES: Record<string, Line> = {
  damage: line('-% Fire, Cold, Lightning, Poison, Magic or Physical Damage (each its own)', '-% 화염, 냉기, 번개, 독, 마법 또는 물리 피해 (각각 따로)'),
  fcr: line('-Faster Cast Rate', '-시전 속도'),
  ias: line('-Increased Attack Speed', '-공격 속도'),
  resist: line('-All Resistances', '-모든 저항'),
  regen: line('-% Life Regeneration', '-% 생명력 재생'),
  healing: line('-% Healing (potions, Replenish Life)', '-% 치유 (물약, 생명력 회복)'),
  speed: line('-% Faster Run/Walk', '-% 이동 속도'),
  monsters: line('+% monsters in each wave', '+% 웨이브당 몬스터'),
  monsterDamage: line('+% monster damage', '+% 몬스터 피해'),
  monsterLife: line('+% monster life', '+% 몬스터 생명력'),
  eliteAffix: line('A Terror affix on the elites', '정예 몬스터에 공포 영역 속성'),
  packs: line('+% elite packs', '+% 정예 무리'),
  aura: line('A monster aura on every unique', '모든 고유 몬스터에 오라'),
  noBelt: line('No Potions in the Belt', '허리띠 물약 사용 불가'),
  smiths: line('Griswold Joins The Smith, then Hephasto too', '그리스월드가 대장장이와 합류, 그다음 헤파스토도'),
};

function sections(): Section[] {
  const charsi = name('Charsi');
  const [ring, amulet] = JEWELLERY_BASES.map(name);
  const [arrows, bolts] = QUIVER_BASES.map(name);
  const mode = name(CRAFT_NAME);
  const hatred = name(HATRED_ESSENCE);
  const destruction = name(DESTRUCTION_ESSENCE);
  const larzuk = name(ESSENCE);
  const terror = name(TERROR_ESSENCE);
  const river = name('River of Flame');
  const [smith, griswold, hephasto] = SMITHS.map((s) => name(s.name));
  const last = CRAFT_UNLOCK + (CRAFT_PICKS - 1) * WAVE_STEP;
  const odds0 = tierOdds(0);
  const odds300 = tierOdds(300);
  const odds1000 = tierOdds(1000);
  const raise = CRAFT_COSTS.raise;

  const tiers: Table = {
    head: [line('Tier', '등급'), line('Its number', '수치'), line('At 0% MF', 'MF 0%'), line('At 300% MF', 'MF 300%'), line('At 1,000% MF', 'MF 1,000%')],
    rows: TIERS.map((t) => [
      name(TIER_NAMES[t]),
      [line('The line’s least', '줄의 최솟값'), line('A third of the way', '3분의 1 지점'), line('Two thirds of the way', '3분의 2 지점'), line('The line’s most', '줄의 최댓값')][t],
      pct(odds0[t]),
      pct(odds300[t]),
      pct(odds1000[t]),
    ]),
  };

  const life = TIERS.map((t) => tierValue(1, 60, t));
  const sockets: Table = {
    head: [line('The base’s elite holds', '베이스의 엘리트 등급 최대 홈'), ...TIERS.map((t) => name(TIER_NAMES[t]))],
    rows: [6, 4, 3, 2].map((most) => [String(most), ...TIERS.map((t) => (socketsAt(most, t) === null ? '–' : String(socketsAt(most, t))))]),
    numeric: true,
  };

  const handicaps: Table = {
    head: [line('Handicap', '핸디캡'), ...TIERS.map((t) => name(TIER_NAMES[t])), line('Most', '최대')],
    rows: HANDICAPS.map((h) => [HANDICAP_NAMES[h.id], ...h.values.map((v) => (v === null ? '–' : String(v))), String(h.ceiling)]),
  };

  // The run's essences: a wave's end's by its number, each smith's as he falls by the waves played (craftRun.ts
  // WAVE_DROPS, SMITH_DROPS, smithDropChance: HOR-9023).
  const essences = [DESTRUCTION_ESSENCE, HATRED_ESSENCE, ESSENCE] as CraftEssence[];
  const wave = (base: CraftEssence): Line | string => {
    const { perWave, flat } = WAVE_DROPS[base];
    if (!perWave) return pct(flat);
    return line(`its number × ${pct(perWave)} (the ${CRAFT_PICKS}th: ${pct(waveDropChance(base, CRAFT_PICKS))})`, `웨이브 번호 × ${pct(perWave)} (${CRAFT_PICKS}번째: ${pct(waveDropChance(base, CRAFT_PICKS))})`);
  };
  const chance = (x: number) => (x <= 0 ? '–' : x >= 1 ? line('Always', '항상') : pct(x));
  const drops: Table = {
    head: [line('Who drops it', '드롭'), ...essences.map(name)],
    rows: [
      [line('Each wave’s end', '웨이브가 끝날 때마다'), ...essences.map(wave)],
      [line(`${smith.en}, after all ${CRAFT_PICKS} waves`, `${smith.ko}, ${CRAFT_PICKS}개 웨이브를 모두 마친 뒤`), ...essences.map((b) => chance(smithDropChance(0, b, CRAFT_PICKS)))],
      [line(`${smith.en}, after 1 wave`, `${smith.ko}, 웨이브 1개 뒤`), ...essences.map((b) => chance(smithDropChance(0, b, 1)))],
      [line(`${griswold.en}, ${hephasto.en}, after all ${CRAFT_PICKS} waves`, `${griswold.ko}, ${hephasto.ko}, ${CRAFT_PICKS}개 웨이브를 모두 마친 뒤`), ...essences.map((b) => chance(smithDropChance(1, b, CRAFT_PICKS)))],
    ],
  };
  const items: Table = {
    head: [line('Drop', '드롭'), line('A kill in 1', '처치당 확률'), line('An elite’s', '정예 몬스터')],
    rows: [[line('An item', '아이템'), `1 / ${n(Math.round(1 / CRAFT_ITEM))}`, `1 / ${n(Math.round(1 / (CRAFT_ITEM * ELITE_DROPS)))}`]],
  };

  return [
    {
      id: 'open',
      title: line('How it opens', '여는 방법'),
      rules: [
        line(
          `A class's hero who clears Terror <b>${CRAFT_UNLOCK}</b> opens ${mode.en}: ${charsi.en} wears Diablo II's <b>!</b> in the camp until its first run, and again while a crafted item waits with her, and her menu gains a ${mode.en} line beside Trade and the Forge.`,
          `한 직업의 영웅이 공포 영역 <b>${CRAFT_UNLOCK}</b>단계를 완료하면 ${mode.ko}이(가) 열립니다. 첫 런 전까지, 그리고 제작한 아이템이 그녀에게 맡겨져 있는 동안 야영지의 ${charsi.ko} 머리 위에 디아블로 II의 <b>!</b>가 뜨고, 그녀의 메뉴에 거래와 대장간 옆으로 ${mode.ko} 줄이 생깁니다.`,
        ),
        line(
          'It’s free to enter, played with the class’s banked hero and the hero’s mercenary, and places on no board.',
          '입장은 무료이며, 직업의 보관된 영웅과 용병으로 플레이하고, 어떤 순위표에도 오르지 않습니다.',
        ),
      ],
    },
    {
      id: 'run',
      title: line('The run', '런'),
      rules: [
        line(
          `Up to <b>${CRAFT_PICKS}</b> waves on the ${river.en}'s floor, each of about <b>${n(craftWaveSize(0))}</b> monsters, the first at Terror <b>${CRAFT_UNLOCK}</b>'s strength and each after <b>${WAVE_STEP}</b> tiers deeper: the last at Terror <b>${last}</b>.`,
          `${river.ko} 바닥에서 최대 <b>${CRAFT_PICKS}</b>개의 웨이브가 오며, 각각 몬스터 약 <b>${n(craftWaveSize(0))}</b>마리입니다. 첫 웨이브는 공포 영역 <b>${CRAFT_UNLOCK}</b>단계의 강함이고, 이후 웨이브마다 <b>${WAVE_STEP}</b>단계씩 깊어져 마지막은 공포 영역 <b>${last}</b>단계입니다.`,
        ),
        line(
          `A wave ends once most of it has fallen, or <b>${CRAFT_WAVE_MOST}</b> seconds in, its stragglers staying. Then the run pauses on a pick.`,
          `웨이브는 대부분이 쓰러지면, 또는 <b>${CRAFT_WAVE_MOST}</b>초가 지나면 끝나며 남은 몬스터는 그대로 남습니다. 그러면 런이 멈추고 선택 화면이 나옵니다.`,
        ),
        line(
          'Pools of lava lie on the floor: nothing steps into one. You, your mercenary and the monsters go round; missiles fly over.',
          '바닥에 용암 웅덩이가 있으며 아무도 그 안에 들어갈 수 없습니다. 영웅, 용병, 몬스터 모두 돌아가고 투사체는 그 위로 날아갑니다.',
        ),
        line(
          `No experience and no gold. Monsters drop potions, and very rarely an item. No ${terror.en}: only Terror tiers and The Siege pay those.`,
          `경험치와 골드는 없습니다. 몬스터는 물약과 아주 드물게 아이템을 떨어뜨립니다. ${terror.ko}는 나오지 않으며 공포 영역 단계와 공성전에서만 얻습니다.`,
        ),
        line(
          `The mode's two essences and ${larzuk.en} drop at your feet as a wave ends, more often the deeper the wave, and from ${smith.en} and the smiths with him as they fall. Magic Find raises the cards' tiers, never these drops.`,
          `이 모드의 두 정수와 ${larzuk.ko}는 웨이브가 끝날 때 발밑에 떨어지며, 깊은 웨이브일수록 자주 나옵니다. ${smith.ko}와 함께 온 대장장이들도 쓰러질 때 떨어뜨립니다. 마법 발견은 카드 등급만 올리고 이 드롭은 올리지 않습니다.`,
        ),
        // HOR-9023, the owner's call of 3 Dec ("yes, make waves pay off more"): the smiths' drops grow with the waves played,
        // so the seven waves pay more than leaving after one for The Smith's Festering.
        line(
          `${smith.en} and the smiths with him drop by the waves you played before facing them: the table gives their chances after all ${CRAFT_PICKS} waves, and each wave played gives a ${CRAFT_PICKS}th of them. Face ${smith.en} after one wave and his ${destruction.en} comes 1 time in ${CRAFT_PICKS}.`,
          `${smith.ko}와 함께 온 대장장이들은 맞서기 전에 플레이한 웨이브 수에 따라 떨어뜨립니다. 표의 대장장이 확률은 ${CRAFT_PICKS}개 웨이브를 모두 마쳤을 때이며, 플레이한 웨이브 하나마다 그 ${CRAFT_PICKS}분의 1입니다. 웨이브 하나 뒤에 ${smith.ko}와 맞서면 ${destruction.ko}는 ${CRAFT_PICKS}번에 1번 나옵니다.`,
        ),
        // The owner's call, 18 Nov (HOR-8111): rerolls kept within reach for a player who spends as they go; since HOR-9023 a
        // wave's end drops the two alike.
        line(
          `A wave's end drops the ${hatred.en} as often as the ${destruction.en}, and a reroll costs <b>${CRAFT_COSTS.reroll}</b> where a raise costs up to <b>${raise[2]}</b>, so a pick with no card you want can usually be rerolled. The raises are the scarce part.`,
          `웨이브가 끝날 때 ${hatred.ko}는 ${destruction.ko}만큼 자주 떨어지고, 리롤은 <b>${CRAFT_COSTS.reroll}</b>개지만 등급 올리기는 최대 <b>${raise[2]}</b>개가 들므로, 원하는 카드가 없는 선택은 대개 다시 뽑을 수 있습니다. 부족한 것은 등급 올리기입니다.`,
        ),
      ],
      tables: [drops, items],
    },
    {
      id: 'picks',
      title: line('The picks', '선택'),
      rules: [
        line(
          `Each pick deals <b>${CARD_COUNT}</b> cards; press 1-${CARD_COUNT} or click one. The first is the item's base: one of Diablo II's exceptional armour or class items, a weapon of a kind your class wields, as your drops favour (a Sorceress gets orbs and staves, never a sword), a ${ring.en} or an ${amulet.en}, or, if your class wields a bow or a crossbow, its quiver: ${arrows.en} or ${bolts.en}. The ${ring.en} and the ${amulet.en} come <b>${JEWELLERY_WEIGHT}</b> times as often as any other base, so a class with many weapon kinds still sees them.`,
          `선택마다 카드 <b>${CARD_COUNT}</b>장이 나옵니다. 1-${CARD_COUNT}를 누르거나 클릭하세요. 첫 선택은 아이템의 베이스로, 디아블로 II의 확장 방어구나 직업 아이템, 드롭이 그렇듯 직업이 쓰는 종류의 무기(소서리스는 오브와 지팡이를 받고 검은 받지 않습니다), ${ring.ko}나 ${amulet.ko}, 또는 직업이 활이나 석궁을 쓴다면 그 화살통(${arrows.ko}, ${bolts.ko}) 중 하나입니다. ${ring.ko}와 ${amulet.ko}는 다른 베이스보다 <b>${JEWELLERY_WEIGHT}</b>배 자주 나오므로, 무기 종류가 많은 직업도 이들을 봅니다.`,
        ),
        line(
          `Each pick after is one line, <b>${CRAFT_LINES}</b> at most: a Diablo II magic affix the base can take, a line Diablo II's uniques carry on that kind of item (+skills, Faster Cast Rate up to 40%, an aura, a chance to cast, -% to enemy resistance, Cannot Be Frozen, Crushing Blow...), a line Diablo II's own crafting recipes give (Knockback on gloves, as its Hit Power Gloves have), or sockets. An item never gets the same line twice. Different lines can all come together, even two of one kind such as +2 Blizzard and +3 Glacial Spike or two skill trees, except the rows marked * in Every line, which block each other: All Resistances and a single resistance, and Enhanced Damage or Attack Rating and the affix giving both. A line that does nothing for your class never comes either: a Sorceress, whose spells land no physical hit, isn't dealt Crushing Blow, Life Stolen or Ignore Target's Defense. The weakest lines never come either: Light Radius, Attacker Takes Damage, Poison Length Reduced, Magic Damage Reduced, Replenish Life, a chance to cast when struck or on a kill, and flat damage on armour. A quiver's lines are the magic affixes of the weapon it goes with, as a dropped quiver rolls them, its damage affixes among them.`,
          `이후 선택은 각각 한 줄이며 최대 <b>${CRAFT_LINES}</b>줄입니다. 베이스에 붙을 수 있는 디아블로 II 마법 접사, 같은 종류 아이템의 디아블로 II 고유 아이템에 있는 줄(+스킬, 최대 40%의 시전 속도 증가, 오라, 시전 확률, -% 적 저항, 빙결되지 않음, 강타 등), 디아블로 II 제작 공식이 주는 줄(장갑의 밀쳐내기), 또는 홈입니다. 한 아이템에 같은 줄은 두 번 붙지 않습니다. 서로 다른 줄은 같은 종류라도 모두 함께 붙을 수 있습니다. +2 눈보라와 +3 빙하 가시, 두 가지 기술 계열도 함께 붙습니다. 다만 모든 줄 목록에서 *로 표시된 줄은 서로 막습니다: 모든 저항과 단일 저항, 그리고 피해 증가나 공격 등급과 그 둘을 함께 주는 접사입니다. 직업에 아무 효과가 없는 줄도 나오지 않습니다. 물리 타격을 하지 않는 소서리스에게는 강타, 생명력 훔치기, 대상 방어 무시가 나오지 않습니다. 가장 약한 속성도 나오지 않습니다: 빛의 반경, 공격자가 피해를 입음, 중독 시간 감소, 마법 피해 감소, 생명력 재생, 피격 시나 처치 시 시전 확률, 방어구의 고정 피해. 화살통의 줄은 떨어진 화살통처럼 함께 쓰는 무기의 마법 접사이며, 피해 접사도 포함됩니다.`,
        ),
        line(
          `A card's tier is Normal, Magic, Rare or Unique, as Diablo II's item qualities, in their colours: white, blue, yellow and gold. A tier sets the line's number, with no roll: +Life runs from <b>${life[0]}</b> at Normal to <b>${life[3]}</b> at Unique (<b>${life[1]}</b> Magic, <b>${life[2]}</b> Rare). No two tiers give the same number: a short line starts at Magic or Rare, a yes/no line is Unique only. Each line climbs from Normal to Unique, but one stat can come as two lines, the magic affix and the uniques' line, each with its own numbers, so a Magic or Rare card of one can give more than a Unique card of the other: on gloves, Life Stolen is the magic affix's 3% (Diablo II's magic gloves roll no more) or the uniques' line, up to Dracul's Grasp's 10%. The list below says which line is which.`,
          `카드의 등급은 디아블로 II의 아이템 등급처럼 보통, 마법, 희귀, 고유이며, 그 색(흰색, 파란색, 노란색, 금색)으로 나옵니다. 등급이 줄의 수치를 정하며 무작위 굴림은 없습니다. +생명력은 보통 <b>${life[0]}</b>부터 고유 <b>${life[3]}</b>까지입니다(마법 <b>${life[1]}</b>, 희귀 <b>${life[2]}</b>). 두 등급이 같은 수치를 주는 일은 없어서, 짧은 줄은 마법이나 희귀부터, 예/아니요 줄은 고유만 있습니다. 줄마다 보통에서 고유로 수치가 오르지만, 한 능력치가 마법 접사 줄과 고유 아이템 줄 두 가지로 나올 수 있고 각각 수치가 따로라서, 한 줄의 마법이나 희귀 카드가 다른 줄의 고유 카드보다 높을 수 있습니다. 장갑의 생명력 훔치기는 마법 접사로는 3%(디아블로 II의 마법 장갑도 그 이상은 없습니다), 고유 아이템 줄로는 ${name("Dracul's Grasp").ko}의 10%까지입니다. 아래 목록에 어느 줄인지 나옵니다.`,
        ),
        line(
          `Magic Find raises Rare and Unique cards and makes Normal ones rarer, as it raises a unique's chance; it never takes Normal away.`,
          `마법 발견은 고유 아이템 확률을 올리듯 희귀와 고유 카드를 늘리고 보통을 줄입니다. 보통이 완전히 사라지지는 않습니다.`,
        ),
        line(
          'The socket line counts the base’s elite, so the item upgraded at the Forge can hold them all.',
          '홈 줄은 베이스의 엘리트 등급을 기준으로 하므로, 대장간에서 업그레이드한 아이템이 모든 홈을 가질 수 있습니다.',
        ),
        line(
          'Under the item, the pick names the lines that can’t come any more, each as its Unique card says it: those your item’s lines block, such as All Resistances once a single resistance is taken, or the uniques’ Faster Cast Rate once the affix’s is.',
          '아이템 아래에 더 이상 나올 수 없는 줄이 고유 카드에 쓰인 대로 표시됩니다. 아이템의 줄이 막은 줄로, 단일 저항을 고른 뒤의 모든 저항, 접사의 시전 속도를 고른 뒤 고유 아이템 줄의 시전 속도 등입니다.',
        ),
      ],
      tables: [tiers, sockets],
    },
    {
      id: 'lines',
      title: line('Every line', '모든 줄'),
      list: 'craftLines',
    },
    {
      id: 'currencies',
      title: line('The two essences', '두 정수'),
      rules: [
        line(
          `${hatred.en}: Reroll, or R, deals the pick's ${CARD_COUNT} cards again for <b>${CRAFT_COSTS.reroll}</b>.`,
          `${hatred.ko}: 리롤 또는 R을 누르면 <b>${CRAFT_COSTS.reroll}</b>개를 써서 카드 ${CARD_COUNT}장을 다시 받습니다.`,
        ),
        line(
          `${destruction.en}: press Raise, or E, then pick a card to take it one tier up, as far as unique, its handicap rising with it: <b>${raise[0]}</b> Normal to Magic, <b>${raise[1]}</b> Magic to Rare, <b>${raise[2]}</b> Rare to Unique.`,
          `${destruction.ko}: 올리기 또는 E를 누른 뒤 카드를 고르면 한 등급 올리며 고유까지 오릅니다. 핸디캡도 함께 오릅니다. 보통에서 마법은 <b>${raise[0]}</b>개, 마법에서 희귀는 <b>${raise[1]}</b>개, 희귀에서 고유는 <b>${raise[2]}</b>개입니다.`,
        ),
        line(
          `They take no inventory space; the count beside the keys is shared by every hero. They drop only in this mode, and are spent from that count.`,
          `둘 다 인벤토리 칸을 차지하지 않으며, 열쇠 옆의 개수는 모든 영웅이 함께 씁니다. 이 모드에서만 떨어지며, 그 개수에서 소모됩니다.`,
        ),
      ],
    },
    {
      id: 'handicaps',
      title: line('The handicaps', '핸디캡'),
      intro: line(
        'Every line’s card shows its handicap before you pick it. It lasts the rest of the run, and the same one twice adds up to its most. The base’s card carries none.',
        '모든 줄 카드는 고르기 전에 핸디캡을 보여 줍니다. 핸디캡은 런이 끝날 때까지 이어지고, 같은 것이 두 번이면 최대치까지 더해집니다. 베이스 카드에는 없습니다.',
      ),
      tables: [handicaps],
    },
    {
      id: 'smith',
      title: line('The final fight', '마지막 전투'),
      rules: [
        line(
          `After the ${CRAFT_PICKS}th pick, or after any pick you choose to Face ${smith.en}, ${smith.en} comes, at a Terror boss's strength for the tier the waves reached; ${griswold.en} and ${hephasto.en} come with him where a handicap brought them.`,
          `${CRAFT_PICKS}번째 선택 후, 또는 원하는 선택에서 ${smith.ko}와 맞서기를 고르면 ${smith.ko}이(가) 웨이브가 도달한 단계의 공포 영역 보스만큼 강하게 나타납니다. 핸디캡이 불러온 경우 ${griswold.ko}와 ${hephasto.ko}도 함께 옵니다.`,
        ),
        line(
          'Leaving early means fewer lines and fewer handicaps, so a weaker fight. Like a tier boss, they weaken the longer the fight lasts.',
          '일찍 떠나면 줄과 핸디캡이 적어 전투도 약해집니다. 공포 영역 보스처럼 싸움이 길어질수록 약해집니다.',
        ),
        line(
          'With the last of them down, the item is yours: into your inventory, else your stash; with no room in either, Charsi keeps it. Online, it’s yours a moment after The Smith falls, once the server has the run’s end; if it can’t be handed over then, Charsi keeps it and hands it over in the camp, from Collect on her menu. While an item waits with her, Collect takes the place of a new craft.',
          '마지막 대장장이가 쓰러지면 아이템은 당신의 것입니다. 인벤토리에, 자리가 없으면 보관함에 들어가며, 둘 다 자리가 없으면 찰시가 맡아 둡니다. 온라인에서는 대장장이가 쓰러지고 서버가 런의 끝을 받으면 잠시 후 당신의 것이 됩니다. 그때 건네받지 못하면 찰시가 맡아 두었다가 야영지에서 메뉴의 받기로 건네줍니다. 아이템이 그녀에게 맡겨져 있는 동안에는 새 제작 대신 받기가 나옵니다.',
        ),
        line(
          'Then portals open where The Smith fell, as every endgame mode leaves a level: the blue Town Portal to the camp and, once the item is in your hands, a red “Craft Again” into another run of Tools of the Trade, as Charsi’s menu starts one. Click or tap one, then again within a few seconds (“Click again to enter”), or use the pad’s interact, to go through. The gear lying on the floor as The Smith falls goes into your bag at once, as much as fits. Nothing is picked up after, so what your bag has no room for stays behind, and nothing drops after either: a monster dying under the portals, a Barbarian’s Find Item, or a gem shrine touched then, leaves no loot.',
          '그다음 모든 엔드게임 모드가 레벨을 떠나는 방식대로, 대장장이가 쓰러진 곳에 차원문이 열립니다. 파란 마을 차원문은 야영지로 가고, 아이템을 손에 넣었다면 붉은 “다시 제작”이 찰시의 메뉴에서처럼 장인의 도구를 새로 시작합니다. 클릭하거나 탭한 뒤 몇 초 안에 한 번 더 누르거나(“다시 클릭하면 들어갑니다”), 패드의 상호작용으로 들어갑니다. 대장장이가 쓰러지는 순간 바닥에 있던 장비는 들어갈 만큼 곧바로 가방에 들어갑니다. 그 뒤에는 아무것도 줍지 않으므로 가방에 자리가 없는 것은 그대로 남습니다. 떨어지는 것도 없습니다. 차원문 아래에서 죽는 몬스터도, 야만용사의 아이템 찾기도, 그때 건드린 보석의 신단도 전리품을 남기지 않습니다.',
        ),
        line(
          'A death loses the item, and the essences spent on it; in Hardcore the hero too. Leaving the run before its end loses the item.',
          '죽으면 아이템과 그 아이템에 쓴 정수를 잃습니다. 하드코어에서는 영웅도 잃습니다. 런을 끝내기 전에 나가도 아이템을 잃습니다.',
        ),
      ],
    },
    {
      id: 'item',
      title: line('The crafted item', '제작 아이템'),
      rules: [
        line(
          'Crafted quality, Diablo II’s orange, named from Diablo II’s rare words. Its box shows its base, then its lines, then its sockets.',
          '디아블로 II의 주황색 제작 등급이며, 이름은 디아블로 II의 레어 단어로 지어집니다. 설명 상자에는 베이스, 줄, 홈 순으로 나옵니다.',
        ),
        line(
          `Charsi’s Forge takes it as any item: Temper and Clean on its lines, the Hellforge, and Upgrade from exceptional to elite for <b>${UPGRADE_COSTS[1]}</b> ${terror.en}s, every line kept (a ${ring.en}, an ${amulet.en} or a quiver has no stronger base). ${larzuk.en} gives it a socket only if it has none and its base takes one: never a ${ring.en}, an ${amulet.en} or a quiver. Its sockets line, Cannot Be Frozen and Knockback each count as a line toward its cap of tempers, though no temper raises them: 4 lines a temper can raise with two of them make ${temperCap(6)} tempers, where any other item’s 4 make ${temperCap(4)}.`,
          `찰시의 대장간은 다른 아이템처럼 받습니다. 줄 강화와 초기화, 지옥 대장간, 그리고 ${terror.ko} <b>${UPGRADE_COSTS[1]}</b>개로 확장에서 엘리트로 업그레이드하며 모든 줄이 유지됩니다(${ring.ko}, ${amulet.ko}, 화살통은 더 강한 베이스가 없습니다). ${larzuk.ko}는 홈이 없고 베이스가 홈을 받을 때만 홈을 줍니다. ${ring.ko}, ${amulet.ko}, 화살통에는 주지 않습니다. 홈 줄, 빙결되지 않음, 밀쳐내기는 강화로 오르지는 않지만 각각 강화 한도에 줄 하나로 셉니다. 강화할 수 있는 줄 4개에 그중 둘이 있으면 강화 ${temperCap(6)}개이며, 다른 아이템은 4줄이면 ${temperCap(4)}개입니다.`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'tools-of-the-trade/',
  group: 'endgame',
  title: line(CRAFT_NAME, '장인의 도구'),
  sub: line(
    'Charsi’s run: craft one item by surviving waves on the River of Flame, a line a pick, each with its handicap.',
    '찰시의 런: 불길의 강에서 웨이브를 버티며 아이템 하나를 만듭니다. 선택마다 한 줄, 그리고 핸디캡.',
  ),
  description: 'D2 Survivors’ Tools of the Trade: craft an item in waves, its base and lines picked from cards in Diablo II’s colours, each with a handicap, then The Smith.',
  covers: ['src/game/craft.ts', 'src/game/craftRun.ts', 'src/game/craftSave.ts', 'src/game/saveActions.ts', 'src/game/Game.ts', 'src/game/exitPortals.ts', 'src/leaderboard/forge.ts'],
  checked: '4c87bb0ad',
  sections,
};
