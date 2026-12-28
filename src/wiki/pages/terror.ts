// The wiki's written rules for the Terror tiers (HOR-3881), in sections. Every number comes from the game's code
// through data.ts. `covers` is the code these rules explain, `checked` the commit they were last checked against,
// claim by claim: a change to that code since then makes the page stale (HOR-3882).
import { both, payAt, type WikiData, type WikiTerror } from '../data.ts';
import { DEEP_FROM, tierMonsters, WAVE_REFUSED } from '../../game/terrorWaves.ts';
import { BOSS_PLAYERS_FROM, BOSS_PLAYERS_PAST, playersLife, tierBossPlayers, tierPlayersTop } from '../../game/difficulty.ts';
import { HIT_LEVEL_CAP, HIT_PLAYERS_CAP } from '../../game/defense.ts';
import { tierDamageClimb, TURNED_CEILING_TIER } from '../../game/summonBodies.ts';
import { TERROR_CAPS } from '../../game/terrorCaps.ts';
import { HARD_MAX_RESIST, resistance, type ResistWorld } from '../../game/combat.ts';
import { bossEssences, ESSENCE_TIERS, MAX_DAMAGE_REDUCTION, TERROR_ESSENCE_ODDS } from '../../game/items.ts';
import { TIER_LIFE_FROM, TIER_LIFE_STEP, tierLifeCurve } from '../../leaderboard/rules.ts';
import { TIER_BOXES } from '../../game/terror.ts';
import { keyChance, KEY_CODES, KEY_COUNT_ODDS } from '../../game/pandemonium.ts';
import { modResists } from '../../game/randomUniques.ts';
import { AMPLIFY_RESIST, DECREPIFY_RESIST } from '../../game/playerAfflictions.ts';
import type { Element, Enemy } from '../../game/types.ts';
import { ELEMENTS, WIKI, type Line } from '../text.ts';
import type { Section } from './types.ts';

export const covers = [
  'src/game/terror.ts',
  'src/game/terrorWaves.ts',
  'src/game/terrorAffixes.ts',
  'src/game/tierClock.ts',
  'src/game/stage.ts',
  'src/game/difficulty.ts',
  'src/game/cowTier.ts',
  'src/game/cowLevel.ts',
  'src/game/clone.ts',
  'src/game/pandemonium.ts',
  'src/game/acts/pandemonium.ts',
  'src/game/uberTristram.ts',
  'src/leaderboard/rules.ts',
  'src/game/defense.ts',
  'src/game/summonBodies.ts',
  'src/game/terrorCaps.ts',
  'src/game/pit.ts',
  'src/game/tierWays.ts',
  'src/game/exitPortals.ts',
  'src/leaderboard/find.ts',
  'src/game/terrorBalance.ts',
  'src/game/randomUniques.ts',
  'src/game/afflictions.ts',
];
export const checked = '4c87bb0ad';

export interface RuleSection {
  id: string;
  title: Line;
  rules: Line[];
}

const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)}%`;
/** The three keys' chances a kill at tier `tier`, the Countess's, the Summoner's and Nihlathak's: "10%, 13%, 12%". */
const keys = (tier: number) => KEY_CODES.map((key) => pct(keyChance(key, tier))).join(', ');
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** The tiers with each count of affixes: "1 at tiers 1-2, 2 at 3-4, …, 5 from 12". */
function affixSteps(t: WikiTerror) {
  const steps: { count: number; from: number; to: number }[] = [];
  for (const r of t.rows.filter((r) => r.tier <= 100)) {
    const last = steps.at(-1);
    if (last && last.count === r.affixes) last.to = r.tier;
    else steps.push({ count: r.affixes, from: r.tier, to: r.tier });
  }
  return steps;
}

export function terrorRules(t: WikiTerror): RuleSection[] {
  const first = t.rows[0];
  const w = t.waves;
  const [three, two] = t.fastClears;
  const steps = affixSteps(t);
  const stepsEn = steps.map((s, i) => (i === steps.length - 1 ? `<b>${s.count}</b> from tier ${s.from}` : `<b>${s.count}</b> at tiers ${s.from}-${s.to}`)).join(', ');
  const stepsKo = steps.map((s, i) => (i === steps.length - 1 ? `${s.from}단계부터 <b>${s.count}</b>개` : `${s.from}-${s.to}단계 <b>${s.count}</b>개`)).join(', ');
  const bossOver = first.bossLevel - first.monsterLevel;
  const pay = t.tierPay;
  const [at12, at72] = [payAt(pay, 12), payAt(pay, 72)];
  // Magic Find's and gold's climb past the ramp, said as one while they're the same (HOR-5627, HOR-5676).
  const samePast = pay.pastRamp.magicFind === pay.pastRamp.gold;
  const pastEn = samePast ? `<b>+${pay.pastRamp.magicFind}%</b> of each` : `<b>+${pay.pastRamp.magicFind}%</b> Magic Find and <b>+${pay.pastRamp.gold}%</b> gold`;
  const pastKo = samePast ? `마법 발견과 골드 각각 <b>+${pay.pastRamp.magicFind}%</b>` : `마법 발견 <b>+${pay.pastRamp.magicFind}%</b>, 골드 <b>+${pay.pastRamp.gold}%</b>`;
  const climb = (tier: number) => Math.round(tierDamageClimb(tier));
  // The act boss's life over what the tier's /players alone gives him (HOR-8136).
  const bossTimes = (tier: number) => Math.round((10 * playersLife(tierBossPlayers(tier))) / playersLife(tierPlayersTop(tier))) / 10;
  // The tier curve's step and its life over D2's tables (HOR-8337).
  const lifeStep = Math.round((TIER_LIFE_STEP - 1) * 10000) / 100;
  const lifeOver = (tier: number) => Math.round(tierLifeCurve(tier) * 10) / 10;
  // The tier boxes (HOR-8337, terror.ts TIER_BOXES), shallowest first: "tier 250 from 250, 400 from 500, …".
  const boxes = [...TIER_BOXES].reverse();
  const boxEn = boxes.map((b, i) => `${i ? '' : 'tier '}<b>${n(b.at)}</b> from ${n(b.from)}`);
  const boxesEn = `${boxEn.slice(0, -1).join(', ')} and ${boxEn.at(-1)}`;
  const boxesKo = boxes.map((b) => `${n(b.from)}단계 이상은 <b>${n(b.at)}</b>단계`).join(', ');
  return [
    {
      id: 'waves',
      title: { en: 'The waves', ko: '웨이브' },
      rules: [
        {
          en: `A tier holds a set number of monsters (<b>${n(first.monsters)}</b> at tier 1), split into <b>${w.count}</b> equal waves. The act boss comes as the tenth.`,
          ko: `단계마다 정해진 수의 괴물이 있으며(1단계 <b>${n(first.monsters)}</b>마리), <b>${w.count}</b>개의 같은 크기 웨이브로 나뉩니다. 막 우두머리는 열 번째로 나옵니다.`,
        },
        {
          en: `A wave arrives a little at a time, a batch every second, in Diablo II’s packs at the edge of the screen.`,
          ko: `웨이브는 매초 조금씩, 디아블로 II의 무리 단위로 화면 가장자리에서 들어옵니다.`,
        },
        {
          en: `It waits while the field is full: <b>${w.field[0]}</b> monsters standing in the first wave, rising to <b>${w.field.at(-1)}</b> in the last.`,
          ko: `필드가 가득 차 있으면 기다립니다. 첫 웨이브는 <b>${w.field[0]}</b>마리, 마지막 웨이브는 <b>${w.field.at(-1)}</b>마리까지 서 있을 수 있습니다.`,
        },
        {
          en: `Past tier <b>${n(w.grows.tierFrom)}</b> the field grows with the waves, to <b>${w.grows.cap}</b> times as many by tier <b>${n(w.grows.fullAt)}</b>.`,
          ko: `<b>${n(w.grows.tierFrom)}</b>단계를 넘으면 웨이브와 함께 필드도 커져, <b>${n(w.grows.fullAt)}</b>단계에서는 <b>${w.grows.cap}</b>배가 됩니다.`,
        },
        {
          en: `A hero who kills fast meets more at once: past <b>${n(w.grows.from)}</b> kills a minute the field grows again, up to <b>${w.grows.most}</b> times as many at <b>${n(w.grows.top)}</b>, and at most <b>${w.grows.cap}</b> times with the tier's. It follows the last minute or so of kills, so a burst doesn't open it, and it thins again for a hero who falls behind.`,
          ko: `빠르게 처치하는 영웅은 한 번에 더 많은 괴물을 만납니다. 분당 처치 <b>${n(w.grows.from)}</b>을 넘으면 필드가 다시 커지며, <b>${n(w.grows.top)}</b>에서 최대 <b>${w.grows.most}</b>배, 단계의 증가와 합쳐 최대 <b>${w.grows.cap}</b>배가 됩니다. 최근 1분 정도의 처치를 따르므로 한순간의 연속 처치로는 커지지 않으며, 뒤처지는 영웅에게는 다시 줄어듭니다.`,
        },
        {
          en: `The next wave starts once the current one has fully arrived and no more than <b>${pct(w.next)}</b> of a wave is left standing. Each wave lasts at least <b>${w.seconds}</b> seconds, so the ${w.count} waves take <b>${clock(w.fastest)}</b> at the fastest.`,
          ko: `현재 웨이브가 모두 들어오고 남은 괴물이 웨이브의 <b>${pct(w.next)}</b> 이하가 되면 다음 웨이브가 시작됩니다. 웨이브마다 최소 <b>${w.seconds}</b>초가 걸리므로 ${w.count}개 웨이브는 가장 빨라도 <b>${clock(w.fastest)}</b>가 걸립니다.`,
        },
        {
          en: `Waves 1 to ${w.count - 1} move on after <b>${w.most}</b> seconds at most, whatever still stands. What hadn’t arrived yet comes with the next wave.`,
          ko: `1-${w.count - 1}번째 웨이브는 남은 괴물과 상관없이 최대 <b>${w.most}</b>초 뒤에 넘어갑니다. 아직 들어오지 않은 괴물은 다음 웨이브와 함께 옵니다.`,
        },
        {
          en: `A champion left standing counts as <b>${w.weights.champion}</b> monsters of a wave, and a unique as <b>${w.weights.unique}</b>. The treasure thief and the Diablo Clone count as none.`,
          ko: `남아 있는 정예 괴물은 웨이브 괴물 <b>${w.weights.champion}</b>마리, 고유 괴물은 <b>${w.weights.unique}</b>마리로 계산됩니다. 보물 도둑과 디아블로 클론은 계산되지 않습니다.`,
        },
        {
          en: `Only the waves’ own monsters count. Elite packs and the act’s events don’t add to what’s left or hold back the next wave.`,
          ko: `웨이브의 괴물만 계산됩니다. 정예 무리와 막의 이벤트는 남은 수에 더해지지 않으며 다음 웨이브를 막지 않습니다.`,
        },
        {
          en: `Once the last wave has fully arrived, no new elite packs come, and the stragglers come back to you instead of wandering off.`,
          ko: `마지막 웨이브가 모두 들어오면 새 정예 무리가 나오지 않고, 남은 괴물이 흩어지지 않고 다시 다가옵니다.`,
        },
        {
          en: `The boss comes once every monster has arrived, no more than <b>${pct(w.left)}</b> of a wave stands besides the elites, and no champion or unique you can hurt is left. One immune to everything you deal doesn’t hold him back.`,
          ko: `모든 괴물이 들어오고, 정예를 뺀 남은 괴물이 웨이브의 <b>${pct(w.left)}</b> 이하이며, 피해를 줄 수 있는 정예 괴물과 고유 괴물이 남지 않으면 우두머리가 나옵니다. 내가 주는 모든 피해에 면역인 괴물은 우두머리를 막지 않습니다.`,
        },
        {
          en: `The last wave never waits for good on monsters that can’t come in. Once it has run <b>${w.most}</b> seconds, and the field, with room for them, couldn’t bring them in for <b>${WAVE_REFUSED}</b> seconds in a row (their art never loaded), the rest of the wave counts as arrived.`,
          ko: `마지막 웨이브는 들어오지 못하는 괴물을 끝없이 기다리지 않습니다. 웨이브가 <b>${w.most}</b>초 넘게 진행되고, 필드에 자리가 있는데도 <b>${WAVE_REFUSED}</b>초 연속으로 괴물을 들여오지 못하면(그래픽을 불러오지 못한 경우) 남은 웨이브는 모두 들어온 것으로 칩니다.`,
        },
        {
          en: `Monsters that fight from afar come in only up to a cap. In the last wave the cap rises while it holds them back, so they come to be fought.`,
          ko: `멀리서 싸우는 괴물은 정해진 수까지만 들어옵니다. 마지막 웨이브에서는 그 한도가 괴물을 막고 있는 동안 올라가므로, 그 괴물들도 들어와 싸우게 됩니다.`,
        },
        {
          en: `In the last wave, a monster the boss waits on that stays out of sight for a while is brought into view.`,
          ko: `마지막 웨이브에서 우두머리가 기다리는 괴물이 한동안 시야 밖에 있으면 시야 안으로 데려옵니다.`,
        },
        {
          en: `In the last wave, fear, blindness and confusion don’t hold back or scatter champions and uniques: they still walk up to you. The curse or the cloak keeps its other effects.`,
          ko: `마지막 웨이브에서는 공포, 실명, 혼란이 정예 괴물과 고유 괴물을 붙잡아 두거나 흩어 놓지 못합니다. 이들은 그래도 나에게 걸어옵니다. 저주나 망토의 다른 효과는 그대로 남습니다.`,
        },
        {
          en: `Every act plays this way, the Throne of Destruction too. The act’s areas, events and super uniques move along with the waves: each wave is a ninth of the act.`,
          ko: `파괴의 왕좌를 포함해 모든 막이 이렇게 진행됩니다. 막의 지역, 이벤트, 특수 고유 괴물은 웨이브에 맞춰 진행되며, 웨이브 하나가 막의 9분의 1입니다.`,
        },
        {
          en: `The HUD shows your progress under the kills, as “Wave 3 of 9 · 212 left”. The count only goes down. In the last wave it names the elites the boss waits for.`,
          ko: `처치 수 아래에 진행 상황이 “웨이브 3/9 · 212 남음”처럼 표시됩니다. 남은 수는 줄어들기만 합니다. 마지막 웨이브에서는 우두머리가 기다리는 정예를 보여 줍니다.`,
        },
      ],
    },
    {
      id: 'clock',
      title: { en: 'The clock', ko: '제한 시간' },
      rules: [
        {
          en: `The boss must fall within <b>${clock(t.limit)}</b> of the tier’s start, or the tier is lost as if you died.`,
          ko: `단계 시작 후 <b>${clock(t.limit)}</b> 안에 우두머리를 쓰러뜨려야 합니다. 그렇지 않으면 죽은 것처럼 단계를 잃습니다.`,
        },
        {
          en: `The clock shows the limit beside it, “4:12 / ${clock(t.limit)}”, and turns red in the last ${t.warning === 60 ? 'minute' : `${t.warning} seconds`}, when a notice warns you.`,
          ko: `시계 옆에 “4:12 / ${clock(t.limit)}”처럼 제한 시간이 표시되며, 마지막 ${t.warning === 60 ? '1분' : `${t.warning}초`}에는 빨간색으로 바뀌고 알림이 나옵니다.`,
        },
        {
          en: `The clock stops under the menus and the level-up cards. A boss that falls at ${clock(t.limit - 1)} clears the tier.`,
          ko: `메뉴와 레벨 업 카드가 열려 있으면 시계가 멈춥니다. ${clock(t.limit - 1)}에 우두머리를 쓰러뜨려도 단계를 클리어합니다.`,
        },
      ],
    },
    {
      id: 'climb',
      title: { en: 'The climb', ko: '등반' },
      rules: [
        {
          en: `Killing Baal on Hell opens tier 1 for that class. The camp’s waypoint offers <b>${t.firstTier.offers}</b> tiers at once, each under a different act with its own affixes, and opens on the first of them when no run is saved.`,
          ko: `지옥에서 바알을 처치하면 그 직업의 1단계가 열립니다. 야영지의 웨이포인트에서 한 번에 <b>${t.firstTier.offers}</b>개의 단계를 고를 수 있으며, 각각 다른 막 아래에 고유한 속성을 가집니다. 저장된 진행이 없으면 웨이포인트는 그중 첫 막에서 열립니다.`,
        },
        {
          en: `The offers are always acts. The Secret Cow Level, a farm, is no longer one of them: it waits behind The Siege’s red portals, where Wirt’s Leg opens it too (<a href="@wiki/difficulties/#cow-tier">Difficulties</a>). An offer that is already the Secret Cow Level stays until you take it or a death rolls the offers again.`,
          ko: `제안은 언제나 막입니다. 농장인 비밀의 젖소방은 더 이상 제안에 나오지 않습니다. 공성전의 붉은 차원문 너머에 있으며, 워트의 의족으로도 그곳에서 열립니다(<a href="@wiki/difficulties/#cow-tier">난이도</a>). 이미 비밀의 젖소방인 제안은 고르거나 죽어서 제안이 다시 정해질 때까지 남습니다.`,
        },
        {
          en: `A clear opens the next tier. A fast clear opens more: under <b>${clock(three.under)}</b> the tier ${three.jump} up, under <b>${clock(two.under)}</b> the tier ${two.jump} up. The tiers skipped count as cleared. Uber Tristram, with no waves, opens only the next tier.`,
          ko: `클리어하면 다음 단계가 열립니다. 빠르게 클리어하면 더 열립니다. <b>${clock(three.under)}</b> 미만이면 ${three.jump}단계 위, <b>${clock(two.under)}</b> 미만이면 ${two.jump}단계 위가 열립니다. 건너뛴 단계는 클리어한 것으로 칩니다. 웨이브가 없는 우버 트리스트럼은 다음 단계만 엽니다.`,
        },
        {
          en: `A death, or the clock running out, moves the open tier back one, never below tier 1, and costs <b>${pct(t.deathXp)}</b> of your level’s experience. Your best tier never goes down.`,
          ko: `죽거나 제한 시간이 끝나면 열린 단계가 하나 내려가며(1단계 아래로는 내려가지 않음), 현재 레벨 경험치의 <b>${pct(t.deathXp)}</b>를 잃습니다. 최고 단계는 내려가지 않습니다.`,
        },
        {
          // HOR-8337: once, on a save from before the tier curve (meta.ts boxTiers).
          en: `When every tier past ${n(TIER_LIFE_FROM)} grew harder (below), heroes who had cleared tier <b>${n(boxes[0].from)}</b> or deeper started again once, by their deepest tier: ${boxesEn}. They kept their level, build and gear, and their best tier came down to the tier below their new start.`,
          ko: `${n(TIER_LIFE_FROM)}단계를 넘는 모든 단계가 더 어려워지면서(아래), <b>${n(boxes[0].from)}</b>단계 이상을 클리어했던 영웅은 가장 깊이 클리어한 단계에 따라 한 번 다시 시작했습니다: ${boxesKo}. 레벨, 빌드, 장비는 그대로이며, 최고 단계는 새로 시작하는 단계의 바로 아래로 내려갔습니다.`,
        },
        {
          en: `You can replay any tier your climb has cleared, from the waypoint. A replay opens no new tiers, and a death there costs only the experience.`,
          ko: `등반에서 클리어한 단계는 웨이포인트에서 다시 플레이할 수 있습니다. 다시 플레이해도 새 단계는 열리지 않으며, 죽으면 경험치만 잃습니다.`,
        },
        {
          en: `When a tier’s boss falls, portals open by him in a row, each named over it, with the tier’s smith beside them. A click or a tap on one asks “Click again to enter”, and a second goes through; the pad’s interact takes the nearest at once, and walking into one does nothing. A click on loot by a portal picks the loot up. The blue <b>Town Portal</b>, always the nearest, takes you to the camp with everything you carry. A red <b>Terror N+1</b> portal stands for each offer the waypoint shows that plays a plain act, each named with its act (“Terror 104 · Act V”), and starts the next tier at once under that offer, so its act and affixes are that offer’s. None takes the Secret Cow Level, a Pandemonium level or Uber Tristram, so no Wirt’s Leg, key or organ is spent by a portal.`,
          ko: `단계의 우두머리가 쓰러지면 그 곁에 차원문들이 한 줄로 열리고, 각 차원문 위에 이름이 표시되며, 그 단계의 대장장이가 곁에 섭니다. 차원문을 클릭하거나 탭하면 “다시 클릭하면 들어갑니다”가 나오고, 한 번 더 누르면 들어갑니다. 패드의 상호작용은 가장 가까운 차원문으로 바로 들어가며, 걸어 들어가는 것으로는 아무 일도 일어나지 않습니다. 차원문 옆의 전리품을 클릭하면 전리품을 줍습니다. 언제나 가장 가까운 파란 <b>마을 차원문</b>은 가진 것을 모두 가지고 야영지로 데려갑니다. 붉은 <b>공포 영역 N+1</b> 차원문은 웨이포인트가 보여 주는 제안 중 일반 막을 플레이하는 제안마다 하나씩 서며, 각각 그 막의 이름이 붙습니다(“공포 영역 104 · 5막”). 차원문은 그 제안으로 다음 단계를 바로 시작하므로 막과 속성은 그 제안의 것입니다. 비밀의 젖소방, 판데모니움 레벨, 우버 트리스트럼으로는 들어가지 않으므로 차원문 때문에 워트의 의족, 열쇠, 장기가 쓰이는 일은 없습니다.`,
        },
        {
          en: `The red <b>Replay Terror N</b> portal starts this tier again as the waypoint would, with new affixes. After a replay it comes first, so replays chain. It stands only for a tier your climb has cleared. A death still ends on its screen, which offers the replay too, never for a Hardcore hero who died.`,
          ko: `붉은 <b>공포 영역 N 다시 하기</b> 차원문은 웨이포인트에서처럼 새 속성으로 이 단계를 다시 시작합니다. 다시 플레이한 뒤에는 이 차원문이 먼저 서 있어 계속 이어서 할 수 있습니다. 등반에서 클리어한 단계에만 섭니다. 죽으면 여전히 종료 화면이 나오며, 그 화면에서도 다시 하기를 고를 수 있습니다. 죽은 하드코어 영웅에게는 나오지 않습니다.`,
        },
        {
          en: `The portals wait for you however long you are away, so the boss’s loot is never left unseen. The tier was cleared as he fell; a gold line says how fast, and what it opened.`,
          ko: `차원문들은 아무리 오래 자리를 비워도 기다리므로 우두머리의 전리품을 보지 못하고 지나치는 일이 없습니다. 단계는 우두머리가 쓰러질 때 이미 클리어되었습니다. 금색 줄이 얼마나 빨리 클리어했는지와 무엇이 열렸는지 알려 줍니다.`,
        },
      ],
    },
    {
      // HOR-8179's Pit is behind its switch, off since HOR-8852 (pit.ts PIT): a tier drops loot all run again. The id
      // stays 'pit', the anchor other pages link to.
      id: 'pit',
      title: { en: 'Loot', ko: '전리품' },
      rules: [
        {
          en: `A tier drops loot all run. Its monsters drop items, gold and potions, and the Countess, the Summoner and Nihlathak their keys. A champion pack’s or a unique’s chest gives its level-up, gold or item as anywhere, barrels and containers their gold, and a gem shrine its jewel. The Horadric Codex drops by its own roll, and the treasure thief can come in a tier’s act.`,
          ko: `단계는 판 내내 전리품을 떨어뜨립니다. 괴물은 아이템, 골드, 물약을 떨어뜨리고, 백작, 소환사, 니흘라탁은 각자의 열쇠를 떨어뜨립니다. 정예 무리나 고유 괴물의 상자는 어디서나처럼 레벨 업, 골드, 아이템을 주고, 통과 보관함은 골드를, 보석 성소는 주얼을 줍니다. 호라드림 사본은 따로 판정하여 떨어지며, 보물 도둑이 단계의 막에 나올 수 있습니다.`,
        },
        {
          en: `The act boss drops as he does outside Terror: his quest drop, rare or better as Diablo II’s on a quest kill, and his ordinary drop; a pile of gold; his chest; and his Burning Essences (below). Magic Find and the tier’s pay count on his drops.`,
          ko: `막 우두머리는 공포 영역 밖에서와 같이 떨어뜨립니다. 퀘스트 처치 때처럼 희귀 이상인 퀘스트 드롭과 일반 드롭, 골드 한 더미, 그의 상자, 그리고 불타는 공포의 정수(아래)입니다. 마법 발견과 단계의 보상이 그의 드롭에 적용됩니다.`,
        },
        {
          en: `A deeper tier pays more, a replay of a cleared one included. The Pandemonium levels, Uber Tristram and the Cow tier drop the same way, with their own bosses’ drops.`,
          ko: `더 깊은 단계일수록 더 많이 주며, 클리어한 단계를 다시 할 때도 마찬가지입니다. 판데모니움 지역, 우버 트리스트럼, 젖소 단계도 같은 방식으로 떨어뜨리며, 각자의 우두머리 드롭이 더해집니다.`,
        },
      ],
    },
    {
      id: 'monsters',
      title: { en: 'Monsters and drops', ko: '괴물과 드롭' },
      rules: [
        {
          en: `Three things rise with the tier: the monster level (<b>${first.monsterLevel - 1}</b> + the tier), Diablo II’s /players setting (<b>${first.players}</b> at tier 1, one more each tier) and the number of monsters. Life rises fastest.`,
          ko: `단계가 오를수록 세 가지가 증가합니다. 괴물 레벨(<b>${first.monsterLevel - 1}</b> + 단계), 디아블로 II의 /players 설정(1단계 <b>${first.players}</b>, 단계마다 1씩 증가), 괴물 수입니다. 생명력이 가장 빠르게 증가합니다.`,
        },
        {
          // HOR-8136: past tier 100 the count climbs faster (terrorWaves.ts DEEP_MONSTERS).
          en: `Past tier <b>${DEEP_FROM}</b> the number of monsters climbs faster: <b>${n(tierMonsters(DEEP_FROM))}</b> at tier ${DEEP_FROM}, <b>${n(tierMonsters(300))}</b> at tier 300 and <b>${n(tierMonsters(700))}</b> at tier 700. More of them stand at once too (above).`,
          ko: `<b>${DEEP_FROM}</b>단계를 넘으면 괴물 수가 더 빠르게 늘어납니다. ${DEEP_FROM}단계 <b>${n(tierMonsters(DEEP_FROM))}</b>마리, 300단계 <b>${n(tierMonsters(300))}</b>마리, 700단계 <b>${n(tierMonsters(700))}</b>마리입니다. 한 번에 서 있는 괴물 수도 늘어납니다(위).`,
        },
        {
          // HOR-8320: each act's monsters at the same mean life and damage, then by what play measured (terrorBalance.ts).
          en: `Every act of a tier is about as hard as the next: each act’s monsters are made as tough and as dangerous as the others’, as measured in play, so Act I at a tier asks as much of you as Act V.`,
          ko: `한 단계의 모든 막은 서로 비슷하게 어렵습니다. 각 막의 괴물은 실제 플레이로 측정해 다른 막만큼 강인하고 위험하게 맞춰지므로, 같은 단계에서 1막은 5막만큼 어렵습니다.`,
        },
        {
          en: `The act boss stands <b>${bossOver}</b> levels over the tier’s monsters, in every act.`,
          ko: `모든 막에서 막 우두머리는 단계의 괴물보다 <b>${bossOver}</b>레벨 높습니다.`,
        },
        {
          // HOR-8136: past tier 100 the act boss's life counts players of his own (difficulty.ts tierBossPlayers).
          en: `Past tier <b>${BOSS_PLAYERS_FROM}</b> the act boss’s life counts <b>${BOSS_PLAYERS_PAST}</b> more players each tier than his monsters’, about <b>${bossTimes(300)}</b> times the life at tier 300 and <b>${bossTimes(700)}</b> times at tier 700. His damage stays the tier’s.`,
          ko: `<b>${BOSS_PLAYERS_FROM}</b>단계를 넘으면 막 우두머리의 생명력은 단계마다 괴물보다 /players를 <b>${BOSS_PLAYERS_PAST}</b>만큼 더 셉니다. 300단계에서 약 <b>${bossTimes(300)}</b>배, 700단계에서 <b>${bossTimes(700)}</b>배의 생명력입니다. 피해는 단계 그대로입니다.`,
        },
        {
          // HOR-8337: past TIER_LIFE_FROM a tier's monsters climb by a fixed step (rules.ts tierLifeScale).
          en: `Past tier <b>${n(TIER_LIFE_FROM)}</b> each tier’s monsters, their act boss too, have <b>${lifeStep}%</b> more life than the tier before’s, so every tier is as much harder as the last: about <b>${lifeOver(700)}</b> times Diablo II’s tables at tier 700 and <b>${lifeOver(1000)}</b> times at tier 1,000. Their damage stays the tables’.`,
          ko: `<b>${n(TIER_LIFE_FROM)}</b>단계를 넘으면 각 단계의 괴물(막 우두머리 포함)은 이전 단계보다 생명력이 <b>${lifeStep}%</b> 많아, 단계마다 똑같이 어려워집니다. 700단계에서 디아블로 II 표의 약 <b>${lifeOver(700)}</b>배, 1,000단계에서 <b>${lifeOver(1000)}</b>배입니다. 피해는 표 그대로입니다.`,
        },
        {
          en: `Past /players ${first.players} each tier adds life and damage, but no more experience: the tier’s pay adds experience instead (below).`,
          ko: `/players ${first.players}을 넘는 단계는 생명력과 피해만 늘고 경험치는 늘지 않습니다. 대신 단계의 보상이 경험치를 더합니다(아래).`,
        },
        {
          en: `Monsters’ aim stops where Diablo II’s tables end: they roll to hit against your Defense as at most a level-<b>${HIT_LEVEL_CAP}</b> monster at /players <b>${HIT_PLAYERS_CAP}</b>. Deeper tiers raise their life and damage, not how often they hit you (<a href="@wiki/stats/#defense">Stats</a>).`,
          ko: `괴물의 조준은 디아블로 II의 표가 끝나는 곳에서 멈춥니다. 내 방어력에 대해 적중을 굴릴 때 최대 레벨 <b>${HIT_LEVEL_CAP}</b>, /players <b>${HIT_PLAYERS_CAP}</b>의 괴물로 굴립니다. 더 깊은 단계는 괴물의 생명력과 피해를 올리지만 적중 빈도는 올리지 않습니다(<a href="@wiki/stats/#defense">수치</a>).`,
        },
        {
          en: `Your mercenary’s and your summons’ life grows with the tier as its monsters’ blows do, so they take about as many blows to fall as on tier 1: about <b>${climb(30)}</b> times at tier 30 and <b>${climb(100)}</b> times at tier 100. A monster you revived or converted keeps the tier’s own life and blow, up to tier <b>${TURNED_CEILING_TIER}</b>’s: past it, its blow stays at that tier’s and its life grows as your other summons’ does.`,
          ko: `용병과 소환수의 생명력은 단계의 괴물 공격이 강해지는 만큼 늘어나므로, 1단계와 비슷한 수의 공격을 받아야 쓰러집니다. 30단계에서 약 <b>${climb(30)}</b>배, 100단계에서 약 <b>${climb(100)}</b>배입니다. 되살리거나 개종시킨 괴물은 <b>${TURNED_CEILING_TIER}</b>단계까지 단계 자체의 생명력과 공격을 가집니다. 그 너머에서는 공격이 그 단계의 것에 머물고, 생명력은 다른 소환수처럼 늘어납니다.`,
        },
        {
          // The ubers (HOR-2136): their own page, ubers.ts.
          en: `The tiers hold Diablo II’s ubers. Sell a Stone of Jordan and the Diablo Clone comes in your next tier, and drops Annihilus. The Countess, the Summoner and Nihlathak drop their keys (<b>${keys(1)}</b> of their kills at tier 1, <b>${keys(50)}</b> at tier 50), two at once <b>${pct(KEY_COUNT_ODDS.two)}</b> of the time and three <b>${pct(KEY_COUNT_ODDS.three)}</b>; one of each adds a Pandemonium level beside your three offers, whose uber drops his organ, and the three organs add Uber Tristram, who drops the Hellfire Torch. How it all goes, step by step: <a href="@wiki/ubers/">The ubers</a>.`,
          ko: `공포 영역 단계에는 디아블로 II의 우버 보스가 있습니다. 요르단의 반지를 팔면 다음 단계에 디아블로 클론이 나와 어나이얼러스를 떨어뜨립니다. 백작, 소환사, 니흘라탁은 각자의 열쇠를 떨어뜨리며(1단계에서 처치의 <b>${keys(1)}</b>, 50단계에서 <b>${keys(50)}</b>), <b>${pct(KEY_COUNT_ODDS.two)}</b> 확률로 두 개, <b>${pct(KEY_COUNT_ODDS.three)}</b> 확률로 세 개가 한 번에 나옵니다. 열쇠를 하나씩 모으면 제안 세 개 옆에 판데모니움 지역이 추가되고 그곳의 우버 보스가 장기를 떨어뜨립니다. 장기 세 개를 모으면 우버 트리스트럼이 추가되며, 그곳에서 지옥불 횃불이 떨어집니다. 자세한 단계별 설명: <a href="@wiki/ubers/">우버 보스</a>.`,
        },
        {
          // HOR-7071: one always since HOR-6667, a second now and then; HOR-7024: one more always every ESSENCE_TIERS tiers
          // (items.ts bossEssences, pickups.ts dropTerrorEssences).
          en: `A tier’s boss always drops a Burning Essence of Terror, one more every <b>${ESSENCE_TIERS}</b> tiers (<b>${bossEssences(2 * ESSENCE_TIERS)}</b> at tier ${2 * ESSENCE_TIERS}), one more in Acts III and IV, whose tiers drop no Pandemonium key, and now and then another, more often with Magic Find. Now and then one lies beside an item a tier drops too, about one item in <b>${n(Math.round(1 / TERROR_ESSENCE_ODDS))}</b>. The Siege’s act bosses drop them as a tier’s boss does, at the tier its clock has reached. They pay for Charsi’s Forge in the camp (<a href="@wiki/charsis-forge/">Charsi’s Forge</a>).`,
          ko: `단계의 우두머리는 불타는 공포의 정수를 항상 하나 떨어뜨리며, <b>${ESSENCE_TIERS}</b>단계마다 하나씩 더 떨어뜨립니다(${2 * ESSENCE_TIERS}단계에서 <b>${bossEssences(2 * ESSENCE_TIERS)}</b>개). 판데모니움 열쇠가 나오지 않는 3막과 4막에서는 하나를 더 떨어뜨립니다. 가끔 하나를 더 떨어뜨리며, 마법 발견이 높을수록 더 자주 나옵니다. 단계에서 떨어지는 아이템 옆에도 가끔 하나가 놓이며, 대략 아이템 <b>${n(Math.round(1 / TERROR_ESSENCE_ODDS))}</b>개에 하나입니다. 공성전의 막 우두머리도 시계가 다다른 단계에서 단계의 우두머리처럼 떨어뜨립니다. 야영지에서 찰시의 대장간 값으로 씁니다(<a href="@wiki/charsis-forge/">찰시의 대장간</a>).`,
        },
        {
          en: `Items drop at the tier’s monster level, up to 99. From tier <b>${t.itemLevel99}</b> every drop rolls at item level 99.`,
          ko: `아이템은 단계의 괴물 레벨로 떨어지며 최대 99입니다. <b>${t.itemLevel99}</b>단계부터 모든 드롭은 아이템 레벨 99입니다.`,
        },
      ],
    },
    {
      id: 'defenses',
      title: { en: 'Your defenses in Terror', ko: '공포 영역에서의 방어' },
      rules: [
        {
          en: `Your hero is the same at every tier: nothing of your damage or defense grows with the tier, while the monsters keep hitting harder.`,
          ko: `영웅은 모든 단계에서 같습니다. 괴물은 계속 더 세게 때리지만, 내 피해와 방어는 단계에 따라 늘어나지 않습니다.`,
        },
        {
          en: `Diablo II’s defensive caps are higher in every Terror tier, so more of what you hold counts. Damage Reduced goes up to <b>${TERROR_CAPS.damageReduced}%</b> (${MAX_DAMAGE_REDUCTION}% elsewhere), resistances up to <b>${TERROR_CAPS.maxResist}%</b> and <b>${TERROR_CAPS.hardMaxResist}%</b> at most with +% to Maximum Resist (75% and ${HARD_MAX_RESIST}% elsewhere).`,
          ko: `모든 공포 영역 단계에서 디아블로 II의 방어 상한이 높아져, 가진 수치가 더 많이 적용됩니다. 피해 감소는 최대 <b>${TERROR_CAPS.damageReduced}%</b>(그 밖에서는 ${MAX_DAMAGE_REDUCTION}%), 저항은 최대 <b>${TERROR_CAPS.maxResist}%</b>, +% 최대 저항으로 최대 <b>${TERROR_CAPS.hardMaxResist}%</b>(그 밖에서는 75%와 ${HARD_MAX_RESIST}%)입니다.`,
        },
        {
          en: `Each point of Vitality gives <b>${TERROR_CAPS.vitality}</b> times its life in Terror. Life from items’ +Life and from Battle Orders is not doubled.`,
          ko: `공포 영역에서 활력 1포인트는 생명력을 <b>${TERROR_CAPS.vitality}</b>배로 줍니다. 아이템의 +생명력과 전투 지시의 생명력은 두 배가 되지 않습니다.`,
        },
        {
          en: `The Amazon’s Dodge and Evade reach <b>${TERROR_CAPS.dodge}%</b> and Avoid <b>${TERROR_CAPS.avoid}%</b> at the top of their curves (65% and 75% elsewhere). Energy Shield takes up to <b>${TERROR_CAPS.energyShield}%</b> of a hit (95% elsewhere).`,
          ko: `아마존의 흘리기와 피하기는 곡선 끝에서 <b>${TERROR_CAPS.dodge}%</b>, 회피는 <b>${TERROR_CAPS.avoid}%</b>까지 오릅니다(그 밖에서는 65%와 75%). 마력 보호막은 공격의 최대 <b>${TERROR_CAPS.energyShield}%</b>를 받아냅니다(그 밖에서는 95%).`,
        },
        {
          en: `Defense and block stay as in Diablo II: monsters’ aim already stops at level ${HIT_LEVEL_CAP}, so your chance to be hit is the same at every tier.`,
          ko: `방어력과 막기는 디아블로 II와 같습니다. 괴물의 조준이 이미 레벨 ${HIT_LEVEL_CAP}에서 멈추므로, 맞을 확률은 모든 단계에서 같습니다.`,
        },
      ],
    },
    {
      id: 'affixes',
      title: { en: 'Affixes', ko: '속성' },
      rules: [
        { en: `A tier has ${stepsEn}.`, ko: `단계의 속성 수: ${stepsKo}.` },
        {
          en: `A tier pays by its number, with no end: <b>+${pay.perTier.magicFind}%</b> Magic Find and <b>+${pay.perTier.gold}%</b> gold a tier up to tier ${pay.rampTier}, ${pastEn} a tier after it, and <b>+${pay.perTier.experience}%</b> experience and <b>+${pay.perTier.items}%</b> items a tier. Tier 12 pays <b>+${at12.magicFind}%</b> Magic Find, tier 72 <b>+${at72.magicFind}%</b>. Its affixes add more gold drops.`,
          ko: `단계는 단계 수만큼 끝없이 보상을 줍니다: ${pay.rampTier}단계까지 단계마다 마법 발견 <b>+${pay.perTier.magicFind}%</b>, 골드 <b>+${pay.perTier.gold}%</b>, 그 뒤로는 단계마다 ${pastKo}, 그리고 단계마다 경험치 <b>+${pay.perTier.experience}%</b>, 아이템 <b>+${pay.perTier.items}%</b>. 12단계는 마법 발견 <b>+${at12.magicFind}%</b>, 72단계는 <b>+${at72.magicFind}%</b>입니다. 속성은 골드 드롭을 늘립니다.`,
        },
        {
          en: `Every elite pack carries the tier’s affixes, its champions and its unique alike. From tier <b>${t.hordeFrom}</b> the rest of the monsters carry them too, as a unique’s minions do.`,
          ko: `모든 정예 무리가 단계의 속성을 가집니다. <b>${t.hordeFrom}</b>단계부터는 나머지 괴물도 고유 괴물의 하수인처럼 속성을 가집니다.`,
        },
        {
          en: `A tier rolls no affix twice, at most one Enchanted and at most one aura. Act bosses take none.`,
          ko: `한 단계에 같은 속성은 두 번 나오지 않으며, 마법 부여와 오라는 각각 최대 하나입니다. 막 우두머리에게는 속성이 붙지 않습니다.`,
        },
        {
          en: `Possessed Champions makes every champion pack Possessed. More Elite Packs brings <b>${t.morePacks}×</b> as many. An aura is borne by every unique.`,
          ko: `빙의된 정예 괴물은 모든 정예 괴물 무리를 빙의 상태로 만듭니다. 정예 무리 증가는 정예 무리를 <b>${t.morePacks}배</b>로 늘립니다. 오라는 모든 고유 괴물이 가집니다.`,
        },
        {
          en: `Healing -${pct(1 - t.lessHealing)} cuts what Replenish Life and potions heal. With No Potions in the Belt, potions are drunk as you walk onto them. The two count, and pay, as one affix.`,
          ko: `치유량 -${pct(1 - t.lessHealing)}은 생명력 회복과 물약의 회복량을 줄입니다. 벨트 물약 사용 불가가 붙으면 물약을 밟는 즉시 마십니다. 이 둘은 함께 속성 하나로 계산되고 보상도 하나입니다.`,
        },
      ],
    },
  ];
}

// ——— Which affix cuts what you deal (HOR-8751) ———

/** The resistance `mod` adds to `element` on a monster with `own` resistances (randomUniques.ts modResists), 0 where it adds none. */
function adds(mod: string, element: Element, own: Partial<Record<Element, number>> = {}) {
  const after = modResists(own, [mod]);
  return after ? (after[element] ?? 0) - (own[element] ?? 0) : 0;
}

/** The lowest resistance Spectral Hit adds nothing to: modResists' own cut-off for it, read off by trying each. */
function spectralCap() {
  for (let r = 0; r <= 100; r++) if (!adds('spectralhit', 'fire', { fire: r })) return r;
  return 100;
}

/** What a monster's resistance of `base` falls to under -% Enemy Resistance of `by`: combat.ts resistance(). */
function lowered(base: number, by: number) {
  const world = { time: 0, player: { pierce: { fire: by } } } as unknown as ResistWorld;
  const monster = { type: { resists: { fire: base }, immune: [] } } as unknown as Enemy;
  return resistance(world, monster, 'fire');
}

/** The part of a cut an immunity takes: -100% takes a 110% immune down 20 points, a fifth (combat.ts resistance). */
const immuneShare = () => Math.round(100 / (110 - lowered(110, 100)));

/** How many immunities stop a mod adding anything (modResists): the fewest at which Stone Skin adds nothing. */
function immunitiesThatStop() {
  const immune: Element[] = ['fire', 'cold', 'lightning', 'poison', 'magic'];
  for (let n = 0; n <= immune.length; n++) {
    const own: Partial<Record<Element, number>> = {};
    for (const e of immune.slice(0, n)) own[e] = 100;
    if (!adds('stoneskin', 'physical', own)) return n;
  }
  return immune.length;
}

/** The monster resistance at which an element is an immunity: the lowest a Fire Enchanted monster is left alone at. */
function immuneFrom() {
  for (let r = 0; r <= 200; r++) if (!adds('fire', 'fire', { fire: r })) return r;
  return 200;
}

const WORDS = ['no', 'one', 'two', 'three', 'four', 'five'];
const FIFTH_KO: Record<number, string> = { 2: '절반', 3: '3분의 1', 4: '4분의 1', 5: '5분의 1' };
const FIFTH_EN: Record<number, string> = { 2: 'half', 3: 'a third', 4: 'a quarter', 5: 'a fifth' };

/**
 * The Terror page's table of what each affix does to each kind of damage: one row per damage type, from the affix
 * pool (terrorAffixes.ts AFFIXES, through the wiki's data) and what a mod adds (randomUniques.ts modResists), with the
 * two rules under it that decide whether the addition lands (combat.ts: an immunity, and what breaks it).
 */
export function terrorWalls(d: WikiData): Section {
  const af = (id: string) => {
    const a = d.terror.affixes.find((x) => x.id === id)!;
    return { name: { en: a.name.en, ko: a.name.ko ?? a.name.en } as Line, from: a.from };
  };
  const name = (en: string): Line => ({ en, ko: both(en).ko ?? en });
  const el = (e: Element) => ELEMENTS[e];
  const [lowerResist, conviction, amplify, decrepify] = ['Lower Resist', 'Conviction', 'Amplify Damage', 'Decrepify'].map(name);
  const gear = (e: Element): Line => ({ en: `-% to Enemy ${el(e).en} Resistance from gear`, ko: `장비의 적 ${el(e).ko} 저항 -%` });
  const plus = (mod: string, e: Element): Line => ({ en: `+${adds(mod, e)}% ${el(e).en.toLowerCase()} resistance`, ko: `${el(e).ko} 저항 +${adds(mod, e)}%` });
  const cell = (id: string): Line => ({ en: af(id).name.en, ko: af(id).name.ko });
  const row = (e: Element, mod: string): (Line | string | number)[] => {
    const elemental = e === 'fire' || e === 'cold' || e === 'lightning';
    return [
      el(e),
      cell(mod),
      af(mod).from,
      plus(mod, e),
      elemental
        ? { en: `${lowerResist.en} or ${conviction.en}, or ${gear(e).en}`, ko: `${lowerResist.ko}, ${conviction.ko} 또는 ${gear(e).ko}` }
        : e === 'physical'
          ? { en: `${decrepify.en} (-${DECREPIFY_RESIST}%) or ${amplify.en} (-${AMPLIFY_RESIST}%), or ${gear(e).en}`, ko: `${decrepify.ko}(-${DECREPIFY_RESIST}%), ${amplify.ko}(-${AMPLIFY_RESIST}%) 또는 ${gear(e).ko}` }
          : { en: gear(e).en, ko: gear(e).ko },
    ];
  };
  const possessed = af('possessed');
  const fifth = immuneShare();
  const stop = immunitiesThatStop();
  const cap = spectralCap();
  return {
    id: 'walls',
    title: { en: 'Which affix cuts what you deal', ko: '내 피해를 깎는 속성' },
    tables: [
      {
        head: [WIKI.damage, WIKI.affix, WIKI.fromTier, { en: 'What it adds', ko: '더하는 수치' }, { en: 'What to do', ko: '대응' }],
        rows: [
          row('physical', 'stoneskin'),
          row('fire', 'fire'),
          row('cold', 'cold'),
          row('lightning', 'lightning'),
          [
            el('poison'),
            cell('possessed'),
            possessed.from,
            { en: 'No resistance, but its champions take no curse', ko: '저항은 없지만 정예 괴물이 저주에 걸리지 않음' },
            {
              en: `${lowerResist.en} fails on them: use ${gear('poison').en}`,
              ko: `${lowerResist.ko}: 통하지 않음. ${gear('poison').ko} 사용`,
            },
          ],
          row('magic', 'manahit'),
        ],
      },
    ],
    rules: [
      {
        en: `${af('spectralhit').name.en} (tier ${af('spectralhit').from}) adds <b>+${adds('spectralhit', 'fire')}%</b> to fire, cold and lightning at once, each one still under <b>${cap}%</b>. ${af('conviction').name.en} (tier ${af('conviction').from}) is the other way round: it cuts your fire, cold and lightning resistance while you stand in its radius, so it calls for resistance, not a curse.`,
        ko: `${af('spectralhit').name.ko}(${af('spectralhit').from}단계): 화염, 냉기, 번개 저항을 한꺼번에 <b>+${adds('spectralhit', 'fire')}%</b>씩 올리며, <b>${cap}%</b> 미만인 저항에만 더합니다. ${af('conviction').name.ko}(${af('conviction').from}단계): 반대로 오라 범위 안에 있는 동안 내 화염, 냉기, 번개 저항을 깎으므로, 저주가 아니라 저항이 필요합니다.`,
      },
      {
        en: `An affix adds nothing to an element a monster is already immune to (<b>${immuneFrom()}%</b> or more), and nothing at all to a monster that already holds <b>${WORDS[stop]}</b> immunities. An immunity still breaks: each curse, aura or -% to Enemy Resistance takes <b>${FIFTH_EN[fifth] ?? `1/${fifth}`}</b> of its value off it.`,
        ko: `이미 면역인 원소(저항 <b>${immuneFrom()}%</b> 이상)에는 속성이 저항을 더하지 않으며, 면역이 이미 <b>${stop}</b>개인 괴물에게는 아무것도 더하지 않습니다. 면역도 깨질 수 있습니다. 저주, 오라, 적 저항 -% 각각이 수치의 <b>${FIFTH_KO[fifth] ?? `${fifth}분의 1`}</b>만큼 낮춥니다.`,
      },
    ],
  };
}
