// The wiki's Charsi's Forge page (HOR-6256, the owner, 4 Nov: "make sure players can understand how it works, not by
// over explaining in game, but by good ui ux. also good wiki"): the Burning Essence of Terror and where it drops, the
// anvil and how to use it, Temper and its falling chance, the item's cap (HOR-7782), Undo, Clean, the Hellforge,
// Upgrade, and who rolls a try offline and online (HOR-7493, HOR-7588). Every number is the game's own: the Forge's rules (leaderboard/forge.ts), its base chains
// and the drops.
import { BASE_CHAINS } from '../../leaderboard/baseChains.ts';
import {
  CLEAN_COST,
  HELLFORGE_COST,
  HELLFORGE_ODDS,
  TEMPER_COST,
  TEMPER_MOST,
  TEMPERS_A_LINE,
  TEMPER_STEP,
  UNDO_COST,
  UPGRADE_COSTS,
  temperCap,
  temperChance,
  temperRefund,
} from '../../leaderboard/forge.ts';
import { bossEssences, ESSENCE_TIERS, essenceChance, TERROR_ESSENCE, TERROR_ESSENCE_ODDS, thiefEssences } from '../../game/items.ts';
import { both } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

const line = (en: string, ko: string): Line => ({ en, ko });
/** A game name: ko.json's Korean, else the English. */
const name = (en: string): Line => ({ en, ko: both(en).ko ?? en });
const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)}%`;

/** The essences a temper costs on average to bring an item from none to `held` tempers: each try 1 in its chance. */
export const essencesFor = (held: number) => Array.from({ length: held }, (_, k) => TEMPER_COST / temperChance(k)).reduce((a, b) => a + b, 0);

/** A chain of three bases, normal first, by its normal base's name. */
const chainOf = (normal: string) => BASE_CHAINS.find(([first]) => first === normal)!;

function sections(): Section[] {
  const essence = name(TERROR_ESSENCE);
  const essences = name('Burning Essences of Terror');
  const charsi = name('Charsi');
  // Her menu's line for the Forge's window (HOR-7784), in the game's words.
  const forgeLine = name('Forge');
  const larzuk = name("Larzuk's Essence");
  const siege = name('The Siege');
  const craft = name('Tools of the Trade');
  const step = pct(TEMPER_STEP);
  const [toExceptional, toElite] = UPGRADE_COSTS;
  const cap = chainOf('Cap').map(name);
  const sword = chainOf('Long Sword').map(name);

  const how: Table = {
    head: [line('Step', '단계'), line('What you do', '할 일'), line('What you see', '보이는 것')],
    rows: [
      [
        '1',
        line(`Click ${charsi.en} in the camp, then ${forgeLine.en}`, `야영지에서 ${charsi.ko}를 클릭한 뒤 ${forgeLine.ko}를 고릅니다`),
        line('Diablo II’s anvil beside your inventory, empty each time the Forge opens, with a button under it for each service: Temper, Undo, Clean, Hellforge and Upgrade', '인벤토리 옆에 디아블로 II의 모루(대장간을 열 때마다 비어 있음), 그 아래 서비스마다 버튼 하나: 강화, 되돌리기, 초기화, 지옥 대장간, 업그레이드'),
      ],
      [
        '2',
        line('Pick up an item and click the anvil, or Shift-click it in your inventory', '아이템을 집어 모루를 클릭하거나, 인벤토리에서 Shift+클릭합니다'),
        line('The item on the anvil; where it lies it stays, faded', '모루 위의 아이템. 원래 자리에도 그대로 있으며 흐리게 보입니다'),
      ],
      [
        '3',
        line('Hover over the item on the anvil', '모루 위의 아이템에 마우스를 올립니다'),
        line('Its box: the lines already tempered in orange, with how many times (×3), as in every item box; the others a temper can raise in blue; the rest in grey; the line the last temper raised in white', '아이템 설명: 이미 강화된 줄은 모든 아이템 설명에서처럼 주황색에 횟수(×3), 강화할 수 있는 나머지 줄은 파란색, 그 밖의 줄은 회색, 마지막 강화가 올린 줄은 흰색'),
      ],
      [
        '4',
        line('Press a service’s button, or the check on the anvil to temper. The item stays on the anvil for every service; a greyed button doesn’t apply to it now, and its hover says why, what it does and its price', '서비스 버튼을 누르거나, 모루의 체크 표시를 눌러 강화합니다. 아이템은 모든 서비스 동안 모루 위에 그대로 있습니다. 회색 버튼은 지금 쓸 수 없으며, 마우스를 올리면 이유와 하는 일, 값이 나옵니다'),
        line('Charsi’s hammer, and over the anvil what it did', '찰시의 망치 소리, 모루 위에 결과'),
      ],
    ],
  };

  const chances: Table = {
    head: [line('Tempers the item holds', '아이템의 강화 수'), line('The next temper’s chance', '다음 강화 확률'), line('Essences to get here, on average', '여기까지 평균 정수')],
    rows: [
      ...[0, 1, 2, 4, 6, 8, 9].map((held) => [held, pct(temperChance(held)), n(Math.round(essencesFor(held)))]),
      [TEMPER_MOST, line('None: only the Hellforge', '없음: 지옥 대장간만'), n(Math.round(essencesFor(TEMPER_MOST)))],
    ],
    numeric: true,
  };

  const hellforge: Table = {
    head: [line('Chance', '확률'), line('What happens', '결과')],
    rows: [
      [pct(HELLFORGE_ODDS.brick), line('Every temper comes off: the item is as it rolled, its next temper 100% again', '모든 강화가 사라집니다. 아이템은 처음 나온 그대로이며 다음 강화는 다시 100%입니다')],
      [pct(HELLFORGE_ODDS.god), line('Every line’s tempers double: a line holding 3 holds 6', '모든 줄의 강화가 두 배가 됩니다. 강화 3인 줄은 6이 됩니다')],
    ],
  };

  const upgrade: Table = {
    head: [line('From', '시작'), line('To', '결과'), line('Cost', '비용')],
    rows: [
      [line('Normal', '일반'), line('Exceptional', '익셉셔널'), line(`${toExceptional} ${essences.en}`, `${essence.ko} ${toExceptional}개`)],
      [line('Exceptional', '익셉셔널'), line('Elite', '엘리트'), line(`${toElite} ${essences.en}`, `${essence.ko} ${toElite}개`)],
    ],
  };

  const caps: Table = {
    head: [line('Lines a temper can raise', '강화할 수 있는 줄'), line('Tempers the item holds at most', '아이템의 최대 강화 수'), line('After a god-tier Hellforge', '지옥 대장간 신급 뒤')],
    rows: [1, 2, 3, 4, 5].map((lines) => [lines === 5 ? line('5 or more', '5개 이상') : lines, temperCap(lines), 2 * temperCap(lines)]),
    numeric: true,
  };

  return [
    {
      id: 'glance',
      title: line('The Forge at a glance', '한눈에 보는 대장간'),
      intro: line(
        `${charsi.en} improves your items at her anvil, paid with the ${essence.en}, which the bosses of the Terror tiers and ${siege.en} and the treasure thief drop. Temper raises a random line of an item, with a lower chance the more tempers it holds, up to 2 tempers for each line it can raise. Undo takes back the temper that just landed. Clean removes every temper. The Hellforge doubles them all or loses them all: after a loss you can try again, after a double never. Upgrade gives an item a stronger base. Temper, Clean and the Hellforge work on anything you or your mercenary can wear except magic items, charms and jewels; Upgrade on magic, rare, runeword and crafted weapons and armour.`,
        `${charsi.ko}는 모루에서 아이템을 강화해 줍니다. 값은 공포 영역 단계와 ${siege.ko}의 우두머리, 보물 도둑이 떨어뜨리는 ${essence.ko}로 치릅니다. 강화는 아이템의 줄 하나를 무작위로 올리며, 강화가 많을수록 확률이 떨어지고, 올릴 수 있는 줄마다 강화 2개까지입니다. 되돌리기는 방금 성공한 강화를 되돌립니다. 초기화는 모든 강화를 없앱니다. 지옥 대장간은 강화를 모두 두 배로 만들거나 모두 잃게 합니다. 잃은 뒤에는 다시 시도할 수 있고, 두 배가 된 뒤에는 다시 쓸 수 없습니다. 업그레이드는 더 강한 베이스를 줍니다. 강화, 초기화, 지옥 대장간은 당신과 용병이 착용할 수 있는 모든 아이템에 쓸 수 있으며 마법 아이템, 부적, 주얼은 제외됩니다. 업그레이드는 마법, 희귀, 룬어, 제작 무기와 방어구에만 쓸 수 있습니다.`,
      ),
      tables: [how],
    },
    {
      id: 'essence',
      title: line(`The ${essence.en}`, essence.ko),
      rules: [
        line(
          `Every Terror tier’s boss drops one, and one more every <b>${ESSENCE_TIERS}</b> tiers: <b>${bossEssences(ESSENCE_TIERS)}</b> from tier ${ESSENCE_TIERS}, <b>${bossEssences(2 * ESSENCE_TIERS)}</b> from tier ${2 * ESSENCE_TIERS}, and one more in Acts III and IV, whose tiers drop no Pandemonium key. Then one more still at ${larzuk.en}’s chance: <b>${pct(essenceChance(0))}</b> with no Magic Find, <b>${pct(essenceChance(300))}</b> at 300%.`,
          `모든 공포 영역 단계의 우두머리가 하나를 떨어뜨리며, <b>${ESSENCE_TIERS}</b>단계마다 하나씩 더 떨어뜨립니다. ${ESSENCE_TIERS}단계부터 <b>${bossEssences(ESSENCE_TIERS)}</b>개, ${2 * ESSENCE_TIERS}단계부터 <b>${bossEssences(2 * ESSENCE_TIERS)}</b>개이며, 판데모니움 열쇠가 나오지 않는 3막과 4막에서는 하나 더입니다. 그리고 ${larzuk.ko}와 같은 확률로 하나를 더 떨어뜨립니다. 매직 아이템 발견 0%에서 <b>${pct(essenceChance(0))}</b>, 300%에서 <b>${pct(essenceChance(300))}</b>입니다.`,
        ),
        line(
          `${siege.en}’s act bosses drop them the same way, at the tier its clock has reached (<a href="@wiki/the-siege/#run">${siege.en}</a>).`,
          `${siege.ko}의 막 우두머리도 시계가 다다른 단계로 똑같이 떨어뜨립니다(<a href="@wiki/the-siege/#run">${siege.ko}</a>).`,
        ),
        line(
          `Any item a Terror tier or ${siege.en} drops can bring one beside it, rarely: about 1 item in <b>${n(Math.round(1 / TERROR_ESSENCE_ODDS))}</b>.`,
          `공포 영역 단계나 ${siege.ko}에서 떨어지는 아이템은 드물게 정수 하나를 함께 떨어뜨릴 수 있습니다. 대략 <b>${n(Math.round(1 / TERROR_ESSENCE_ODDS))}</b>개에 하나입니다.`,
        ),
        line(
          `The <a href="@wiki/a-run/#thief">treasure thief</a>, caught, drops a stack too: what a tier’s boss always drops at the tier he’s caught in, so in a Terror tier or <a href="@wiki/the-siege/#doors">${siege.en}</a> <b>${thiefEssences(1)}</b> below tier ${ESSENCE_TIERS}, <b>${thiefEssences(300)}</b> at tier 300 and <b>${thiefEssences(1000)}</b> at tier 1,000; in a Normal, Nightmare or Hell run <b>${thiefEssences(null)}</b>.`,
          `<a href="@wiki/a-run/#thief">보물 도둑</a>을 잡아도 한 묶음을 떨어뜨립니다. 잡은 단계에서 단계의 우두머리가 항상 떨어뜨리는 만큼이며, 공포 영역 단계나 <a href="@wiki/the-siege/#doors">${siege.ko}</a>에서는 ${ESSENCE_TIERS}단계 미만에서 <b>${thiefEssences(1)}</b>개, 300단계에서 <b>${thiefEssences(300)}</b>개, 1,000단계에서 <b>${thiefEssences(1000)}</b>개입니다. 보통, 악몽, 지옥 판에서는 <b>${thiefEssences(null)}</b>개입니다.`,
        ),
        line(
          `Nothing else drops them, <a href="@wiki/tools-of-the-trade/">${craft.en}</a>’s run included.`,
          `그 밖에는 아무것도 떨어뜨리지 않으며, <a href="@wiki/tools-of-the-trade/">${craft.ko}</a> 판도 마찬가지입니다.`,
        ),
        line(
          `It takes no cell: like the keys, every essence is kept in a count beside them, in the inventory’s corner right of the gold, for every hero. The Forge pays from that count, so there’s nothing to carry to her.`,
          `칸을 차지하지 않습니다. 열쇠처럼 모든 정수는 인벤토리의 골드 오른쪽 구석, 열쇠 옆에 개수로 모든 영웅을 위해 보관됩니다. 대장간은 그 개수에서 값을 치르므로 따로 들고 갈 것이 없습니다.`,
        ),
      ],
    },
    {
      id: 'temper',
      title: line('Temper', '강화'),
      intro: line(
        `${TEMPER_COST} essence a try. The anvil always shows the chance, and the blue and orange lines in the item’s box are the ones a temper can raise.`,
        `시도마다 정수 ${TEMPER_COST}개. 확률은 항상 모루 위에 적혀 있으며, 아이템 설명의 파란 줄과 주황 줄이 올릴 수 있는 줄입니다.`,
      ),
      rules: [
        line(
          'A skill, an aura or an item’s own skill rises 1 level: +2 to All Skills becomes +3, a Holy Shock aura level 15 becomes 16, a chance to cast or a charge rises a level.',
          '기술, 오라, 아이템의 기술은 1레벨 오릅니다. 모든 기술 +2는 +3이 되고, 레벨 15 신성한 충격 오라는 16이 되며, 시전 확률 기술이나 충전 기술도 한 레벨 오릅니다.',
        ),
        line(
          `Any other line rises by <b>${step}</b> of its rolled value (at least 1), not of its current value: 350% Enhanced Damage rises ${n(350 * TEMPER_STEP)} every time. A damage range rises at both ends. All Resistances and +to all Attributes rise as one line, all four together; a crafted item’s Fire, Lightning, Cold and Poison Resistance lines stay four lines, each rising on its own. A line a runeword’s runes add to rises as one line too, each part by ${step} of its own value: Chains of Honor’s All Resistances +65 (50 of its own, 15 from its Um rune) rises ${n(65 * TEMPER_STEP)} every time. So does a line a runeword’s base adds to with its own magic: Phoenix’s +352% Enhanced Damage and a Paladin shield’s +40% are one line, +392%, rising ${n(392 * TEMPER_STEP)} every time, and it counts once toward the cap.`,
          `다른 줄은 아이템이 처음 나온 값의 <b>${step}</b>만큼 오르며, 최소 1입니다. 지금 값이 기준이 아닙니다. 피해 증가 350%는 매번 ${n(350 * TEMPER_STEP)}씩 오릅니다. 피해 범위는 양 끝이 함께 오릅니다. 모든 저항과 모든 능력치는 한 줄로 네 가지가 함께 오릅니다. 제작 아이템의 화염, 번개, 냉기, 독 저항 줄은 네 줄 그대로이며 각각 따로 오릅니다. 룬어의 룬이 더해 주는 줄도 한 줄로 오르며, 각 부분이 자기 값의 ${step}만큼 오릅니다. 명예의 굴레의 모든 저항 +65(자체 50, 움 룬 15)는 매번 ${n(65 * TEMPER_STEP)}씩 오릅니다. 룬어의 바탕 아이템이 자체 마법으로 더해 주는 줄도 마찬가지입니다. 성기사 방패에 만든 불사조의 피해 증가 +352%와 방패의 +40%는 한 줄, +392%로 매번 ${n(392 * TEMPER_STEP)}씩 오르며, 한도에는 한 줄로 셉니다.`,
        ),
        line(
          'Each try picks one of the blue and orange lines at random, all equally likely, and the same line can rise again and again.',
          '파란 줄과 주황 줄 가운데 하나가 똑같은 확률로 무작위로 골라지며, 같은 줄이 계속 오를 수도 있습니다.',
        ),
        line(
          'Magic items can’t be tempered. A magic item tempered before was set back as it rolled, and every essence spent on it, but on Upgrade, went back to your inventory.',
          '마법 아이템은 강화할 수 없습니다. 이전에 강화한 마법 아이템은 처음 나온 상태로 돌아갔고, 업그레이드를 뺀 거기에 쓴 정수는 모두 인벤토리로 돌아왔습니다.',
        ),
        line(
          `Each line a temper can raise grants the item <b>${TEMPERS_A_LINE}</b> tempers, up to <b>${TEMPER_MOST}</b> for the item: ${temperCap(3)} on an item with 3 such lines, ${temperCap(4)} with 4, ${TEMPER_MOST} with 5 or more. It’s a cap on the item, not on a line: all of them can land on one line. Past it only the Hellforge raises it. Over the anvil, beside the chance, “Tempers: 3 / 6” counts the item’s tempers against its cap, and under it “Each line gives 2 tempers, up to 10 (this item: 3 lines)”; the item’s box says “Tempered (3/6)”. On a crafted item (Tools of the Trade) its sockets line, Cannot Be Frozen and Knockback each count as one more line toward the cap, though no temper raises them: 4 lines a temper can raise with two of them make ${temperCap(6)}, where they’d make ${temperCap(4)}.`,
          `강화할 수 있는 줄 하나마다 아이템에 강화 <b>${TEMPERS_A_LINE}</b>개가 주어지며, 아이템 하나에 <b>${TEMPER_MOST}</b>개까지입니다. 그런 줄이 3개인 아이템은 ${temperCap(3)}개, 4개면 ${temperCap(4)}개, 5개 이상이면 ${TEMPER_MOST}개입니다. 줄이 아니라 아이템의 한도라서, 모든 강화가 한 줄에 붙을 수도 있습니다. 그 이상은 지옥 대장간만 올릴 수 있습니다. 모루 위 확률 옆의 “강화: 3 / 6”이 아이템의 강화 수와 한도를 보여 주고, 그 아래에 “줄마다 강화 2개, 최대 10개 (이 아이템: 3줄)”이라고 적혀 있으며, 아이템 설명에는 “강화 (3/6)”으로 나옵니다. 제작 아이템(장인의 도구)에서는 홈 줄, 빙결되지 않음, 밀쳐내기가 강화로 오르지는 않지만 각각 한도에 줄 하나로 더 셉니다. 강화할 수 있는 줄 4개에 그중 둘이 있으면 ${temperCap(4)}개가 아니라 ${temperCap(6)}개입니다.`,
        ),
        line(
          `An item that held more than its cap before this rule was cut back to it once, each line keeping its share, or to twice its cap after a god-tier Hellforge. Each temper cut gave back what it cost on average at its count, 1 + n/4 essences for a temper on an item already holding n (an item cut from ${TEMPER_MOST} to ${temperCap(3)} got ${temperRefund(TEMPER_MOST, temperCap(3))}), paid into your inventory, then your stash, as the camp opens.`,
          `이 규칙 전에 한도보다 강화가 많았던 아이템은 한 번 한도까지 줄었으며, 줄마다 비율은 그대로이고, 지옥 대장간 신급 뒤라면 한도의 두 배까지 줄었습니다. 줄어든 강화마다 그 횟수에서 평균적으로 든 값, 이미 강화 n개를 가진 아이템의 강화는 정수 1 + n/4개로 쳐서 돌려받았으며(${TEMPER_MOST}개에서 ${temperCap(3)}개로 줄어든 아이템은 ${temperRefund(TEMPER_MOST, temperCap(3))}개), 야영지가 열릴 때 인벤토리, 그다음 보관함으로 들어옵니다.`,
        ),
        line(
          'Never raised: a yes-or-no line (Cannot Be Frozen), sockets, light radius, a set’s green bonuses, a socketed jewel’s lines, the base’s own damage or defense, or a line that does nothing in this game.',
          '올라가지 않는 줄: 예/아니오 줄(빙결되지 않음), 홈, 광원 반경, 세트의 초록 보너스, 홈에 박은 주얼의 줄, 베이스 자체의 피해나 방어력, 이 게임에서 효과가 없는 줄.',
        ),
        line(
          'A failed temper spends its essence and changes nothing else. The item’s box ends in “Tempered (3/6)”: the tempers it holds, against the most it can hold.',
          '실패한 강화는 정수만 쓰고 다른 것은 바꾸지 않습니다. 아이템 설명 끝의 “강화 (3/6)”은 가진 강화 수와 가질 수 있는 최대입니다.',
        ),
        line(
          'Caps still hold (resistances, Damage Reduced and the others): a temper can take a line past Diablo II’s highest roll, never past a cap.',
          '저항, 피해 감소 같은 상한은 그대로입니다. 강화는 디아블로 II의 최대 수치를 넘길 수 있지만 상한은 넘지 못합니다.',
        ),
      ],
      tables: [caps, chances],
    },
    {
      id: 'undo',
      title: line('Undo', '되돌리기'),
      rules: [
        line(
          `${UNDO_COST} essences: takes back the temper that just landed, and only that one. It rolls nothing.`,
          `정수 ${UNDO_COST}개: 방금 성공한 강화 하나만 되돌립니다. 아무것도 굴리지 않습니다.`,
        ),
        line(
          'It lights only right after a temper took. A failed temper, an Undo, a Clean, the Hellforge or an Upgrade puts it out until the next temper takes. Online, the server keeps which temper landed last, so it works the same on every device.',
          '강화가 성공한 직후에만 켜집니다. 실패한 강화, 되돌리기, 초기화, 지옥 대장간, 업그레이드 뒤에는 다음 강화가 성공할 때까지 꺼집니다. 온라인에서는 서버가 마지막에 성공한 강화를 기억하므로 어느 기기에서나 똑같이 작동합니다.',
        ),
        line(
          `The anvil says so as the temper lands: under the line it raised, "Undo takes it back for ${UNDO_COST} essences".`,
          `강화가 성공하면 모루 위에 그렇게 표시됩니다. 올라간 줄 아래에 "되돌리기로 되돌릴 수 있습니다 (정수 ${UNDO_COST}개)".`,
        ),
        line('It asks a second press within a few seconds: its button reads Confirm until then.', '몇 초 안에 한 번 더 눌러야 하며, 그때까지 버튼에 확인이 표시됩니다.'),
        line(
          'Use it to aim: temper, and undo a temper that landed on a line your build doesn’t use. It costs more than a temper, so aiming costs more than taking what comes.',
          '조준할 때 씁니다. 강화한 뒤 빌드에 쓰지 않는 줄에 붙었다면 되돌립니다. 강화보다 비싸므로, 조준하는 쪽이 나오는 대로 받는 쪽보다 더 듭니다.',
        ),
      ],
    },
    {
      id: 'clean',
      title: line('Clean', '초기화'),
      rules: [
        line(
          `${CLEAN_COST} essence: every temper comes off, and the next temper’s chance is 100% again. An upgraded base stays upgraded. Clean early when the first tempers land on lines your build doesn’t use.`,
          `정수 ${CLEAN_COST}개: 모든 강화가 사라지고 다음 강화 확률이 다시 100%가 됩니다. 업그레이드한 베이스는 그대로입니다. 처음 강화가 쓰지 않는 줄에 붙었다면 일찍 초기화하세요.`,
        ),
        line('It asks a second press within a few seconds, naming the tempers that come off.', '사라질 강화 수를 알려 주며 몇 초 안에 한 번 더 눌러야 합니다.'),
        line(
          'An item that doubled at the Hellforge loses its doubled tempers too, and can go to the Hellforge again once tempered back to its cap.',
          '지옥 대장간에서 두 배가 된 아이템은 두 배가 된 강화도 잃으며, 한도까지 다시 강화하면 지옥 대장간을 다시 쓸 수 있습니다.',
        ),
      ],
    },
    {
      id: 'hellforge',
      title: line('The Hellforge', '지옥 대장간'),
      intro: line(
        `${HELLFORGE_COST} essence, once an item holds its own cap of tempers (${TEMPER_MOST} on an item with 5 lines or more). An item holds <b>one</b> doubling at a time: after a god tier its Hellforge stays closed until you Clean it. It asks a second press, naming the tempers at stake.`,
        `정수 ${HELLFORGE_COST}개, 아이템이 자기 한도만큼 강화를 가졌을 때(줄이 5개 이상이면 ${TEMPER_MOST}개) 쓸 수 있습니다. 아이템은 두 배를 한 번에 <b>하나</b>만 가집니다. 신급이 나오면 초기화할 때까지 지옥 대장간이 닫힙니다. 걸린 강화 수를 알려 주며 한 번 더 눌러야 합니다.`,
      ),
      tables: [hellforge],
      rules: [
        line(
          `It is the only way past an item’s cap: twice the cap is the most it holds, <b>${TEMPER_MOST * 2}</b> on an item with 5 lines or more, ${2 * temperCap(3)} with 3.`,
          `아이템의 한도를 넘는 유일한 방법입니다. 한도의 두 배가 아이템이 가질 수 있는 최대이며, 줄이 5개 이상이면 <b>${TEMPER_MOST * 2}</b>개, 3개면 ${2 * temperCap(3)}개입니다.`,
        ),
        line(
          'A god tier closes the item’s Hellforge while it holds those doubled tempers: Upgrade doesn’t give it back, and Clean does. Clean takes every temper off, so the item starts again from none: temper it back up to its cap and the Hellforge opens again. Items Cleaned after a god tier before this rule got their Hellforge back. A brick doesn’t close it either: temper the item back up to its cap and the Hellforge opens again, as often as it bricks. Items bricked before that rule got their Hellforge back.',
          '신급이 나오면 두 배가 된 강화를 가진 동안 그 아이템의 지옥 대장간은 닫힙니다. 업그레이드로는 돌아오지 않고, 초기화로는 돌아옵니다. 초기화는 모든 강화를 지우므로 아이템은 처음부터 다시 시작합니다. 한도까지 다시 강화하면 지옥 대장간이 다시 열립니다. 이 규칙 전에 신급 뒤에 초기화한 아이템도 지옥 대장간을 되찾았습니다. 실패해도 닫히지 않습니다. 아이템을 한도까지 다시 강화하면 지옥 대장간이 다시 열리며, 실패할 때마다 그렇습니다. 그 규칙 전에 실패한 아이템도 지옥 대장간을 되찾았습니다.',
        ),
        line('Bricked never means destroyed: the item stays, as it rolled.', '실패해도 아이템이 부서지지는 않습니다. 처음 나온 그대로 남습니다.'),
        line(
          'A bricked item says nothing of it: its box shows its tempers alone, “Tempered (2/6)” once tempered again, and under its cap the Hellforge’s button says what any item’s does, “The Hellforge needs 6 tempers”.',
          '실패한 아이템은 따로 표시되지 않습니다. 설명에는 강화만 나오며, 다시 강화했다면 “강화 (2/6)”가 나옵니다. 한도 아래에서는 지옥 대장간 버튼이 다른 아이템과 똑같이 “지옥 대장간에는 강화 6개가 필요합니다”라고 알려 줍니다.',
        ),
      ],
    },
    {
      id: 'upgrade',
      title: line('Upgrade', '업그레이드'),
      intro: line(
        'A magic, rare, runeword or crafted weapon or armour goes up its base’s chain: normal to exceptional to elite. Uniques and set items keep their own base.',
        '마법, 희귀, 룬어, 제작 무기와 방어구가 베이스 단계를 올라갑니다. 일반에서 익셉셔널, 엘리트로. 고유 아이템과 세트 아이템은 고유한 베이스를 그대로 유지합니다.',
      ),
      tables: [upgrade],
      rules: [
        line(
          `Every line and temper stays; the item takes the new base’s damage or defense: ${cap[0].en} to ${cap[1].en} to ${cap[2].en}, ${sword[0].en} to ${sword[1].en} to ${sword[2].en}.`,
          `모든 줄과 강화가 유지되며, 베이스 자체의 피해나 방어력은 새 베이스의 것이 됩니다. ${cap[0].ko} → ${cap[1].ko} → ${cap[2].ko}, ${sword[0].ko} → ${sword[1].ko} → ${sword[2].ko}.`,
        ),
        line(
          'Hover over Upgrade to see the base it goes to. An elite item, a ring, an amulet, a charm or a jewel has none.',
          '업그레이드에 마우스를 올리면 바뀔 베이스가 나옵니다. 엘리트 아이템, 반지, 목걸이, 부적, 주얼은 업그레이드할 수 없습니다.',
        ),
        line('A mercenary asks the new base’s Strength and Dexterity.', '용병에게는 새 베이스의 힘과 민첩 요구치가 적용됩니다.'),
      ],
    },
    {
      id: 'online',
      title: line('Offline and online', '오프라인과 온라인'),
      rules: [
        line(
          'Offline, a try is rolled on your device at once, with no connection.',
          '오프라인에서는 시도가 기기에서 바로 굴려지며, 연결이 필요 없습니다.',
        ),
        line(
          'Online, the same services cost the same, and the server rolls each try. Until the server answers, the anvil holds the item still and its buttons are greyed, so a second click tempers nothing, and the anvil says why if the server can’t be reached.',
          '온라인에서도 같은 서비스를 같은 값에 쓰며, 서버가 시도를 굴립니다. 서버가 답할 때까지 모루가 아이템을 붙잡아 두고 버튼이 회색이 되어 다시 클릭해도 강화되지 않으며, 서버에 연결할 수 없으면 모루가 이유를 알려 줍니다.',
        ),
        line(
          'The Uniques tab and BETTER ONLY prefer an upgraded or tempered copy over a better-rolled twin.',
          '고유 탭과 더 좋은 것만은 더 잘 나온 같은 아이템보다 업그레이드하거나 강화한 아이템을 남깁니다.',
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'charsis-forge/',
  group: 'items',
  title: line('Charsi’s Forge', '찰시의 대장간'),
  sub: line(
    'Temper, Undo, Clean, the Hellforge and Upgrade: improving your items with the Burning Essence of Terror.',
    '강화, 되돌리기, 초기화, 지옥 대장간, 업그레이드: 불타는 공포의 정수로 아이템을 강화하는 법.',
  ),
  description: 'D2 Survivors’ Charsi’s Forge: the Burning Essence of Terror, tempering an item’s lines at a falling chance up to its cap, Undo, Clean, the Hellforge’s gamble and Upgrade to exceptional and elite bases.',
  covers: [
    'src/leaderboard/forge.ts',
    'src/leaderboard/baseChains.ts',
    'src/game/forge.ts',
    'src/game/forgeView.ts',
    'src/game/forgeAnvil.ts',
    'src/game/pickups.ts',
    'src/game/pit.ts',
    'src/game/saveActions.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
