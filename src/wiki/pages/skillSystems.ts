// The wiki's Skill systems page (HOR-3884): the rules every class's skills share, in depth. The level-up cards past
// what A Run says, required levels and level caps, evolutions, synergies, +skills, skills on items, recharge and
// casting, skill modifiers and the Horadric Codex, summons. Every number is the game's own: its constants, or what its
// functions give.
import { both, type WikiData } from '../data.ts';
import { d2LevelScale } from '../../game/classes/d2Damage.ts';
import { AT_WORK, classOfSkill, D2_POINT_CLASSES, SKILLS, synergiesOf } from '../../game/skills.ts';
import { baseSkills, classPassives, kitFor, type Kit, type PassiveId, type SkillId } from '../../game/classes/index.ts';
import { SHARED_PASSIVE_IDS, SYNERGY_SCALE, type ClassName } from '../../game/classes/kit.ts';
import { FIRST_CARD_EXCEPTIONS, REQ_LEVELS } from '../../game/classes/reqLevels.ts';
import { GEAR_STATIC_SHARE, SHIELD_HIT_MOST } from '../../game/classes/sorceress.ts';
import { tierDamageClimb, TURNED_CEILING_TIER } from '../../game/summonBodies.ts';
import { CODEX_CHANCE, CODEX_LUCK_MOST, CODEX_LUCK_STEP, codexLuck, codexMagicFind } from '../../game/codexDrop.ts';
import { SLOTS_PER_DIFFICULTY } from '../../game/config.ts';
import { FCR_RATE_CAP, FCR_RATE_CEILING } from '../../game/fcr.ts';
import { ARMOR_HOLD, D2_LEVELS, GEAR_PASSIVES, GEAR_REST, gearLevel, PROC_REST, RESTED, RESTED_CHARGES } from '../../game/gearHooks.ts';
import { cleansingKeeps } from '../../game/classes/paladin.ts';
import { QUEST_GIFTS, QUESTS } from '../../game/quests.ts';
import { MOD_CARRIED, SKILL_MODS } from '../../game/skillMods.ts';
import { MAX_MOD_POINTS } from '../../game/skillModSave.ts';
import { HELL_OPENING_IMMUNE, MAX_TREE_PICKS, newBuild, PASSIVES, requiredLevel, skillSlots, waitingOn, waitingWordings } from '../../game/upgrades.ts';
import { ELEMENTS, type Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

const ko = (en: string) => both(en).ko ?? en;
const line = (en: string, ko: string): Line => ({ en, ko });
/** A number as the page prints it: at most two decimals. */
const num = (x: number) => String(Number(x.toFixed(2)));
const pct = (x: number) => `${num(x * 100)}%`;

const skill = (id: string) => SKILLS[id as SkillId];
const passive = (id: string) => PASSIVES[id as PassiveId];
/** A skill's or passive's name in both languages. */
const nameOf = (id: string): Line => {
  const en = Object.hasOwn(SKILLS, id) ? skill(id).name : passive(id).name;
  return { en, ko: ko(en) };
};
/** `word` with its Korean particle, by whether its last syllable ends in a consonant: ["은", "는"], ["이", "가"]. */
const josa = (word: string, [after, bare]: [string, string]) => {
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? after : bare);
};
const EUN: [string, string] = ['은', '는'];
const I: [string, string] = ['이', '가'];
/** "A, B and C" in both languages. */
function list(names: Line[]): Line {
  const join = (xs: string[], and: string) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')}${and}${xs.at(-1)}`);
  return {
    en: join(
      names.map((n) => n.en),
      ' and ',
    ),
    ko: join(
      names.map((n) => n.ko),
      ', ',
    ),
  };
}

const kitOf = (cls: ClassName) => kitFor(cls) as Kit;
const ALL = Object.keys(SKILLS) as SkillId[];
const BASES = ALL.filter((id) => !skill(id).evolved);
const EVOLUTIONS = ALL.filter((id) => skill(id).evolved);

/** The levels of `values` that occur, "8" or "3 or 5". */
const levels = (values: number[]) => [...new Set(values)].sort((a, b) => a - b).join(' or ');

/**
 * The character level at which `id` (a base skill of `cls`'s) can reach `level`, as the level-up screen says it
 * ("next level at character level 14"): upgrades.ts waitingOn on a build holding it alone, everything else banished.
 */
function levelAt(cls: ClassName, id: SkillId, level: number): number {
  const kit = kitOf(cls);
  const build = newBuild(kit);
  if (level <= 1) return requiredLevel(build, id);
  build.skills = [{ id, level: level - 1, cooldown: 0 }];
  for (const other of Object.keys(kit.skills)) if (other !== id) build.banished.add(`skill:${other}`);
  for (const p of [...SHARED_PASSIVE_IDS, ...classPassives(kit)]) build.banished.add(`passive:${p}`);
  return waitingOn(build)?.at ?? requiredLevel(build, id) + level - 1;
}

/**
 * The lowest required level of the late skills a full build is offered in place of an early one (upgrades.ts LATE_TIER,
 * not exported): a Sorceress with her skill slots full of maxed early skills, everything else banished but one, waits
 * on that one to learn (waitingOn's respec branch) only when it's a late skill.
 */
function lateTier(): number {
  const kit = kitOf('sorceress');
  const bases = [...baseSkills(kit)].sort((a, b) => REQ_LEVELS[a] - REQ_LEVELS[b]);
  const held = bases.slice(0, skillSlots(newBuild(kit)));
  for (const id of bases.slice(held.length)) {
    const build = newBuild(kit);
    build.skills = held.map((h) => ({ id: h, level: skill(h).maxLevel, cooldown: 0 }));
    for (const other of bases) if (other !== id && !held.includes(other)) build.banished.add(`skill:${other}`);
    for (const p of [...SHARED_PASSIVE_IDS, ...classPassives(kit)]) build.banished.add(`passive:${p}`);
    const wait = waitingOn(build);
    if (wait?.id === id && wait.learn) return REQ_LEVELS[id];
  }
  throw new Error('skillSystems: no late skill found');
}

/** One Sorceress base skill of each required level, for the table of when a skill's levels open. */
function levelRows(): Table['rows'] {
  const kit = kitOf('sorceress');
  const bases = baseSkills(kit);
  const tiers = [...new Set(bases.map((id) => REQ_LEVELS[id]))].sort((a, b) => a - b);
  return tiers.flatMap((tier) => {
    const id = bases.find((b) => REQ_LEVELS[b] === tier);
    if (!id) return [];
    const max = skill(id).maxLevel;
    return [[nameOf(id), levelAt('sorceress', id, 1), levelAt('sorceress', id, 2), levelAt('sorceress', id, Math.ceil(max / 2)), levelAt('sorceress', id, max)]];
  });
}

/** When evolution `from` → its `into` opens: the later of the two required levels (upgrades.ts evolutionState). */
function opensAt(cls: ClassName, from: SkillId) {
  const build = newBuild(kitOf(cls));
  const evo = skill(from).evolution!;
  return Math.max(requiredLevel(build, evo.into as SkillId), requiredLevel(build, evo.passive as PassiveId));
}

/** A synergy's percent a level of `from` on `id`, as the game counts it, and D2's own figure. */
function synergy(id: string, from: string) {
  const ours = synergiesOf(id as SkillId).find((s) => s.from === from)?.perLevel ?? 0;
  const d2 = skill(id).synergies?.find((s) => s.from === from)?.perLevel ?? 0;
  return { ours, d2 };
}

function sections(d: WikiData): Section[] {
  const className = (cls: ClassName) => {
    const c = d.classes.find((x) => x.id === cls)!;
    return { en: c.name.en, ko: c.name.ko ?? c.name.en };
  };
  const charsi = ko('Charsi');
  const necro = className('necromancer');

  // Cards.
  const late = lateTier();
  const exceptions = (Object.entries(FIRST_CARD_EXCEPTIONS) as [ClassName, SkillId][]).map(([cls, id]) => ({ cls: className(cls), skill: nameOf(id), d2: REQ_LEVELS[id] }));
  const hellImmune = ELEMENTS[HELL_OPENING_IMMUNE[0]];

  // Levels.
  const tiers = [...new Set(Object.values(REQ_LEVELS))].sort((a, b) => a - b);
  const baseMax = levels(BASES.map((id) => skill(id).maxLevel));
  const evoMax = levels(EVOLUTIONS.map((id) => skill(id).maxLevel));
  const passiveIds = Object.keys(PASSIVES) as PassiveId[];
  const passiveCounts = new Map<number, number>();
  for (const id of passiveIds) passiveCounts.set(passive(id).maxLevel, (passiveCounts.get(passive(id).maxLevel) ?? 0) + 1);
  const passiveMax = [...passiveCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const oddPassives = passiveIds.filter((id) => passive(id).maxLevel !== passiveMax);
  const exampleSkill = baseSkills(kitOf('sorceress')).find((id) => REQ_LEVELS[id] === tiers[2])!;
  const exampleThird = levelAt('sorceress', exampleSkill, 3);
  const waitingEn = waitingWordings({ id: exampleSkill, kind: 'skill', learn: false, at: exampleThird })[0];
  const sharedOpen = levels(SHARED_PASSIVE_IDS.map((id) => REQ_LEVELS[id]));

  // Evolutions.
  const fireBolt = 'fireBolt';
  const fireBall = skill(fireBolt).evolution!.into;
  const meteor = skill(fireBall).evolution!.into;
  const chainEn = [fireBolt, fireBall, meteor].map((id) => nameOf(id).en).join(' → ');
  const chainKo = [fireBolt, fireBall, meteor].map((id) => nameOf(id).ko).join(' → ');
  const fireBallCat = nameOf(skill(fireBolt).evolution!.passive);
  const meteorCat = nameOf(skill(fireBall).evolution!.passive);
  const fireBallAt = opensAt('sorceress', fireBolt);
  const meteorAt = opensAt('sorceress', fireBall);
  const evolvesOn = EVOLUTIONS.filter((id) => skill(id).evolution).length;
  const keeps = list(ALL.filter((id) => skill(id).evolution?.keeps).map(nameOf));
  const sharedCat = 'weaponBlock';
  const sharedBases = ALL.filter((id) => skill(id).evolution?.passive === sharedCat);
  const sharedPairs = sharedBases.map((id) => ({
    en: `${nameOf(id).en} into ${nameOf(skill(id).evolution!.into).en}`,
    ko: `${nameOf(id).ko} → ${nameOf(skill(id).evolution!.into).ko}`,
  }));
  const fcrCatalyses = ALL.filter((id) => skill(id).evolution?.passive === 'fcr').length;
  const carriedBase = Object.keys(MOD_CARRIED)[0];
  const jab = 'jab';
  const fend = skill(jab).evolution!.into;
  const carriedInto = skill(carriedBase).evolution!.into;

  // Synergies.
  const fb = synergy(fireBall, fireBolt);
  const vigor = synergy('blessedHammer', 'vigor');
  const vigorPoints = D2_LEVELS / passive('vigor').maxLevel;
  const meteorFromBolt = synergy(meteor, fireBolt).ours;
  const meteorFromBall = synergy(meteor, fireBall).ours;
  const boltLevel = num(D2_LEVELS / skill(fireBolt).maxLevel);
  // The Amazon's and the Barbarian's skills that count their own sources at D2's points (the others count every source so).
  const pointSkills = list(ALL.filter((id) => skill(id).d2Synergies && !D2_POINT_CLASSES.includes(classOfSkill(id) ?? '')).map(nameOf));
  const frozenOrb = skill('iceBolt').evolution!.into;
  const kept = synergiesOf(frozenOrb as SkillId).filter((s) => !(skill(frozenOrb).synergies ?? []).some((own) => own.from === s.from));
  const keptNames = list(kept.map((s) => nameOf(s.from)));
  const ownEvolutions = list((skill(fireBolt).synergies ?? []).map((s) => nameOf(s.from)));
  const boltFromBall = synergy(fireBolt, fireBall).ours;
  const fist = 'fistOfTheHeavens';
  const fistParts = synergiesOf(fist as SkillId).filter((s) => s.part && (skill(fist).synergies ?? []).some((own) => own.from === s.from));

  // +skills.
  const books = QUESTS.filter((q) => q.reward === 'book').length;
  const pelts = list(
    classPassives(kitOf('druid'))
      .filter((id) => passive(id).item)
      .map(nameOf),
  );
  const sharedNames = list(SHARED_PASSIVE_IDS.filter((id) => id !== 'telekinesis').map(nameOf));
  const telekinesis = nameOf('telekinesis');
  // The passives whose level hastens every cast (Player.castSpeed: sorceress.ts warmth, assassin.ts quickness,
  // paladin.ts fanaticism), and with them the Druid's Solar Creeper, a skill.
  const hastes = list(['warmth', 'quickness', 'fanaticism'].map(nameOf));
  const allHastes = list(['warmth', 'fanaticism', 'quickness', 'vines'].map(nameOf));
  // A damage skill's parts that grow with gear's +skills all the same (skills.ts updateSkills, cast()'s `gear`, HOR-3915).
  const evolvedArmors = list(['shiverArmor', 'chillingArmor'].map(nameOf));

  // Items.
  const lightningLevel = gearLevel(16, skill('lightning').maxLevel);
  // The item level a base skill's level 1 stands for (gearSkills.ts castAt): under it, it casts at level 1 for less.
  const firstItemLevel = Math.ceil(D2_LEVELS / skill('lightning').maxLevel);
  const rested = list([...RESTED].filter((id) => Object.hasOwn(SKILLS, id)).map(nameOf));
  const timed = list(Object.keys(GEAR_PASSIVES).map(nameOf));

  // Modifiers.
  const optionCounts = Object.values(SKILL_MODS)
    .map((o) => o?.length ?? 0)
    .filter((n) => n > 0);
  const fewest = Math.min(...optionCounts);
  const most = Math.max(...optionCounts);
  const everySkill = ALL.every((id) => (SKILL_MODS[id]?.length ?? 0) > 0);
  const modPassives = passiveIds.filter((id) => (SKILL_MODS[id]?.length ?? 0) > 0);
  const auras = modPassives.length > 0 && modPassives.every((id) => Object.hasOwn(kitOf('paladin').passives, id));
  const paladin = className('paladin');
  let dryToMost = 0;
  while (codexLuck(dryToMost) < CODEX_LUCK_MOST) dryToMost++;
  const RANKS: { rank: keyof typeof CODEX_CHANCE; name: Line }[] = [
    { rank: 'champion', name: line('A champion', '정예 괴물') },
    { rank: 'boss', name: line('A unique or super unique', '고유 괴물 또는 특수 고유 괴물') },
    { rank: 'actBoss', name: line('An act boss', '막 우두머리') },
  ];

  const sorc = className('sorceress');
  const amazon = className('amazon');
  const valkyrie = nameOf('valkyrie');
  return [
    {
      id: 'cards',
      title: line('Slots and level-up cards', '칸과 레벨 업 카드'),
      intro: line(
        `How a level-up, its keys and its stat points work: see <a href="@wiki/a-run/#level-ups">A run</a>. These are the rules under the cards.`,
        `레벨 업과 그 키, 능력치 포인트의 기본은 <a href="@wiki/a-run/#level-ups">한 판</a>을 보십시오. 여기서는 카드 뒤의 규칙을 설명합니다.`,
      ),
      rules: [
        line(
          `A hand can hold the next level of a skill or passive you hold, as far as your character level allows, and a new skill or passive while a slot of its kind is free. An evolution never comes as a level-up card: a chest evolves it (below).`,
          `카드에는 가진 기술이나 지속 효과의 다음 레벨(캐릭터 레벨이 허락하는 만큼), 그리고 해당 칸이 비어 있으면 새 기술이나 지속 효과가 나옵니다. 진화 기술은 레벨 업 카드로 나오지 않으며, 상자가 진화시킵니다(아래 참고).`,
        ),
        line(
          `Cards that lead to an evolution come more often: the catalyst passive of a skill you hold, and each further level of a skill that can still evolve, more so once you hold its catalyst.`,
          `진화로 이어지는 카드가 더 자주 나옵니다. 가진 기술의 촉매 지속 효과, 그리고 아직 진화할 수 있는 기술의 다음 레벨이며, 촉매를 가지고 있으면 더 자주 나옵니다.`,
        ),
        line(`The ${necro.en}’s curses, which deal no damage of their own, come less often.`, `자체 피해가 없는 ${necro.ko}의 저주는 덜 자주 나옵니다.`),
        line(
          `Your last free passive slots are kept for the catalysts your skills still need, even before those open. A catalyst you pass over for a few character levels after it opens gives its slot back to every passive.`,
          `마지막 빈 지속 효과 칸은 가진 기술에 아직 필요한 촉매를 위해 남겨 두며, 촉매가 열리기 전에도 마찬가지입니다. 촉매가 열린 뒤 몇 캐릭터 레벨 동안 고르지 않으면 그 칸은 다시 모든 지속 효과에 열립니다.`,
        ),
        line(
          `Once your skill slots are full, a hand can hold one late skill (required level <b>${late}</b> or more) in place of an early skill of its tree: the one with the lowest required level, the least leveled among those, never an evolution or a skill whose catalyst you hold. A tree with no early skill trades for one of any tree.`,
          `기술 칸이 가득 차면 같은 트리의 초반 기술 대신 후반 기술(요구 레벨 <b>${late}</b> 이상) 하나가 카드로 나올 수 있습니다. 바뀌는 것은 요구 레벨이 가장 낮고 레벨이 가장 낮은 기술이며, 진화 기술이나 촉매를 가진 기술은 바뀌지 않습니다. 초반 기술이 없는 트리는 다른 트리의 기술과 바꿉니다.`,
        ),
        line(
          `The late skill keeps the old one’s levels, as many as its required level allows now. The rest come in as you level.`,
          `후반 기술은 이전 기술의 레벨을 지금 요구 레벨이 허락하는 만큼 이어받습니다. 나머지는 레벨이 오르면서 들어옵니다.`,
        ),
        line(`Skip closes the cards with no pick: that level’s pick is gone.`, `스킵은 아무것도 고르지 않고 카드를 닫습니다. 그 레벨의 선택은 사라집니다.`),
        line(
          `Banish works on any card: a skill, a passive, an attribute or a tree. The card never comes back in a level-up or a chest until the run goes on past Baal into the next difficulty. Your banishes left stay. The skill tree puts a red X on each skill and passive you banished.`,
          `제외는 기술, 지속 효과, 능력치, 트리 등 어떤 카드에도 쓸 수 있습니다. 제외한 카드는 판이 바알을 지나 다음 난이도로 넘어갈 때까지 레벨 업과 상자에서 다시 나오지 않습니다. 남은 제외 횟수는 그대로 남습니다. 기술 트리는 제외한 기술과 지속 효과마다 빨간 X를 표시합니다.`,
        ),
        line(
          `Banishing the next level of a skill or passive you hold ends all its level cards. A banished catalyst can’t be taken, so its skill can’t evolve until going on past Baal clears your banishes.`,
          `가진 기술이나 지속 효과의 다음 레벨을 제외하면 그 레벨 카드가 모두 나오지 않습니다. 제외한 촉매는 가질 수 없으므로, 바알을 지나 제외가 풀릴 때까지 그 기술은 진화할 수 없습니다.`,
        ),
        line(
          `Going on past Baal adds <b>${SLOTS_PER_DIFFICULTY}</b> skill and <b>${SLOTS_PER_DIFFICULTY}</b> passive slots, and their picks come at once, as extra cards: new skills first, then new passives. A fresh run on Nightmare or Hell starts with them.`,
          `바알을 지나 계속하면 기술 칸 <b>${SLOTS_PER_DIFFICULTY}</b>개와 지속 효과 칸 <b>${SLOTS_PER_DIFFICULTY}</b>개가 늘고, 그 선택이 추가 카드로 곧바로 나옵니다. 새 기술이 먼저, 그다음 새 지속 효과입니다. 악몽이나 지옥에서 새로 시작하는 판은 처음부터 그 칸을 가집니다.`,
        ),
        line(
          `When fewer than three cards are open (a full build, or one waiting on your level), the hand fills with stat points and +1 to a tree you hold a skill or passive on. Chests offer them too.`,
          `열린 카드가 셋보다 적으면(빌드가 가득 찼거나 캐릭터 레벨을 기다리는 중이면) 능력치 포인트와, 기술이나 지속 효과를 가진 트리의 +1이 나머지를 채웁니다. 상자에서도 나옵니다.`,
        ),
        line(
          `A +1 to a tree is +1 to that tree’s skills, as an item’s (see +skills below): it raises every skill and passive you hold on that tree, past their maximum too. At most <b>${MAX_TREE_PICKS}</b> a tree a run.`,
          `트리 +1은 아이템의 것처럼 그 트리의 기술 +1입니다(아래 +기술 참고). 그 트리에서 가진 모든 기술과 지속 효과를 최대 레벨을 넘어서도 올립니다. 한 판에 트리마다 최대 <b>${MAX_TREE_PICKS}</b>번입니다.`,
        ),
      ],
    },
    {
      id: 'first-card',
      title: line('The first card', '첫 카드'),
      rules: [
        line(
          `A new run starts with no skill, as a Diablo II character starts with no skill point spent. Its first card comes at once: one card for each of your class’s three trees.`,
          `새 판은 디아블로 II의 캐릭터가 기술 포인트 없이 시작하듯 기술 없이 시작합니다. 첫 카드는 곧바로 나오며, 직업의 세 트리마다 한 장씩입니다.`,
        ),
        line(
          `Each tree’s card is a skill of its first tier (required level <b>${tiers[0]}</b>) that deals damage, one of the two at random where there are two. Else it’s one that deals none, else one of the tree’s first-tier passives.`,
          `트리마다 카드는 첫 단계(요구 레벨 <b>${tiers[0]}</b>)의 피해를 주는 기술이며, 두 개면 그중 하나가 무작위로 나옵니다. 없으면 피해가 없는 기술, 그것도 없으면 그 트리의 첫 단계 지속 효과입니다.`,
        ),
        line(
          `Where that passive is a weapon mastery, it’s the one for the weapon you start with: the ${className('barbarian').en}’s is ${nameOf('axeMastery').en}.`,
          `그 지속 효과가 무기 숙련이면 시작 무기의 숙련입니다. ${className('barbarian').ko}는 ${nameOf('axeMastery').ko}입니다.`,
        ),
        ...exceptions.map((x) =>
          line(
            `The ${x.cls.en}’s ${x.skill.en} is its tree’s first card and opens at level <b>${tiers[0]}</b>, though Diablo II’s opens at <b>${x.d2}</b>.`,
            `${x.cls.ko}의 ${x.skill.ko}은(는) 그 트리의 첫 카드이며, 디아블로 II에서는 <b>${x.d2}</b>레벨에 열리지만 여기서는 <b>${tiers[0]}</b>레벨에 열립니다.`,
          ),
        ),
        line(
          `In Hell, a tree’s card avoids ${hellImmune.en.toLowerCase()} skills where it has another, as Hell’s Act I opening is immune to ${hellImmune.en.toLowerCase()}. If your first pick is a ${hellImmune.en.toLowerCase()} skill anyway, a second first card follows, from your other trees.`,
          `지옥에서는 지옥 1막 초반이 ${hellImmune.ko}에 면역이므로, 다른 기술이 있는 트리의 카드는 ${hellImmune.ko} 기술을 피합니다. 그래도 첫 선택이 ${hellImmune.ko} 기술이면 다른 트리에서 두 번째 첫 카드가 나옵니다.`,
        ),
      ],
    },
    {
      id: 'levels',
      title: line('Required levels and level caps', '요구 레벨과 레벨 상한'),
      rules: [
        line(
          `Every skill and passive has a required character level by its tier, ${tiers.map((t) => `<b>${t}</b>`).join(', ')}: Diablo II’s, where Diablo II has the skill (the first-card exceptions above aside). Nothing is offered before it. The passives every class shares open at <b>${sharedOpen}</b>.`,
          `모든 기술과 지속 효과에는 단계에 따라 요구 캐릭터 레벨(${tiers.map((t) => `<b>${t}</b>`).join(', ')})이 있으며, 디아블로 II에 있는 기술이면 디아블로 II의 요구 레벨입니다(위의 첫 카드 예외는 제외). 그 전에는 나오지 않습니다. 모든 직업이 공유하는 지속 효과는 <b>${sharedOpen}</b>레벨에 열립니다.`,
        ),
        line(`An evolution Diablo II doesn’t have sits one tier above the skill it evolves from.`, `디아블로 II에 없는 진화 기술은 이전 기술보다 한 단계 위에 있습니다.`),
        line(
          `As in Diablo II, a skill’s level can’t pass your character level minus its required level plus one. A skill that opens at ${tiers[2]} reaches level 3 at character level <b>${exampleThird}</b>.`,
          `디아블로 II처럼 기술 레벨은 캐릭터 레벨 − 요구 레벨 + 1을 넘을 수 없습니다. ${tiers[2]}레벨에 열리는 기술은 캐릭터 레벨 <b>${exampleThird}</b>에 기술 레벨 3이 됩니다.`,
        ),
        line(
          `Skills go to level <b>${baseMax}</b>, evolutions have <b>${evoMax}</b>, and passives go to <b>${passiveMax}</b>${oddPassives.length ? `, but ${list(oddPassives.map(nameOf)).en} to <b>${levels(oddPassives.map((id) => passive(id).maxLevel))}</b>` : ''}.`,
          `기술은 레벨 <b>${baseMax}</b>까지, 진화 기술은 <b>${evoMax}</b>레벨, 지속 효과는 <b>${passiveMax}</b>까지${oddPassives.length ? `이며 ${list(oddPassives.map(nameOf)).ko}은(는) <b>${levels(oddPassives.map((id) => passive(id).maxLevel))}</b>까지` : ''}입니다.`,
        ),
        line(
          `When a hand holds stat points or +1 to a tree because something waits on your level, the screen names it: “${waitingEn}”.`,
          `캐릭터 레벨을 기다리는 것이 있어 능력치 포인트나 트리 +1이 나오면, 화면에 “${nameOf(exampleSkill).ko}: 캐릭터 레벨 ${exampleThird}에 다음 레벨”처럼 그 이유가 표시됩니다.`,
        ),
      ],
      tables: [
        {
          head: [
            line(`A ${sorc.en} skill`, `${sorc.ko} 기술`),
            line('Learned from character level', '배울 수 있는 캐릭터 레벨'),
            line('Level 2 from', '레벨 2'),
            line(`Level ${Math.ceil(skill(fireBolt).maxLevel / 2)} from`, `레벨 ${Math.ceil(skill(fireBolt).maxLevel / 2)}`),
            line(`Level ${skill(fireBolt).maxLevel} (max) from`, `레벨 ${skill(fireBolt).maxLevel} (최대)`),
          ],
          rows: levelRows(),
          numeric: true,
        },
      ],
    },
    {
      id: 'evolutions',
      title: line('Evolutions', '진화'),
      rules: [
        line(
          `A skill is ready to evolve when it is at its max level, you hold its catalyst passive, and your character level has reached both the evolution’s required level and the catalyst’s.`,
          `기술이 최대 레벨이고, 촉매 지속 효과를 가지고 있고, 캐릭터 레벨이 진화 기술과 촉매의 요구 레벨에 모두 도달하면 진화할 준비가 됩니다.`,
        ),
        line(
          `The next chest you open evolves it, and holds nothing more but gold. One skill a chest: with two ready, the chest after evolves the other.`,
          `다음에 여는 상자가 그 기술을 진화시키며, 골드 외에는 아무것도 들어 있지 않습니다. 상자 하나에 기술 하나이며, 둘이 준비되면 그다음 상자가 나머지를 진화시킵니다.`,
        ),
        line(
          `The evolution takes its base’s slot, at its one level, ready to cast at once (a rested skill stays rested).`,
          `진화 기술은 이전 기술의 칸을 차지하며, 레벨 1로 곧바로 시전할 수 있습니다(쉬게 한 기술은 계속 쉽니다).`,
        ),
        line(
          `An evolution can evolve again (<b>${evolvesOn}</b> do): ${chainEn}. It is at its max as it comes, so it waits only on its own catalyst and level. ${nameOf(fireBolt).en} evolves into ${nameOf(fireBall).en} with ${fireBallCat.en}, from character level <b>${fireBallAt}</b>; ${nameOf(fireBall).en} into ${nameOf(meteor).en} with ${meteorCat.en}, from <b>${meteorAt}</b>.`,
          `진화 기술도 다시 진화할 수 있습니다(<b>${evolvesOn}</b>개). ${chainKo}. 진화 기술은 나올 때 이미 최대 레벨이므로 자신의 촉매와 레벨만 기다립니다. ${nameOf(fireBolt).ko}은(는) 캐릭터 레벨 <b>${fireBallAt}</b>부터 ${fireBallCat.ko}(으)로 ${nameOf(fireBall).ko}이(가) 되고, ${nameOf(fireBall).ko}은(는) <b>${meteorAt}</b>부터 ${meteorCat.ko}(으)로 ${nameOf(meteor).ko}이(가) 됩니다.`,
        ),
        line(
          `Once a skill has evolved, its base comes back to the cards, while a skill slot is free, as a new skill at level 1 in a slot of its own. ${nameOf(fireBolt).en}’s card then says “Learned again, beside ${nameOf(fireBall).en}”.`,
          `기술이 진화하면 기술 칸이 비어 있는 동안 이전 기술이 레벨 1의 새 기술로 카드에 다시 나오며, 별도의 칸을 차지합니다. 그때 ${nameOf(fireBolt).ko} 카드에 “${nameOf(fireBall).ko} 옆에서 다시 배우는 기술”이 표시됩니다.`,
        ),
        line(
          `The exception is a base whose evolution carries what it does (the pack it raised, its armor, its curse, the form it takes): it never comes back. These are ${keeps.en}.`,
          `예외는 진화가 이전 기술의 효과(불러낸 무리, 방어구, 저주, 변신 형태)를 이어받는 경우이며, 이전 기술이 다시 나오지 않습니다. ${keeps.ko}입니다.`,
        ),
        line(
          `A base held beside its evolution never evolves. Once that evolution has evolved on, the base can evolve into it again: ${nameOf(fireBolt).en} held beside ${nameOf(meteor).en} evolves into ${nameOf(fireBall).en}.`,
          `진화 기술 옆에 다시 가진 이전 기술은 진화하지 않습니다. 그 진화 기술이 다시 진화하면 이전 기술이 또 진화할 수 있습니다. ${nameOf(meteor).ko} 옆의 ${nameOf(fireBolt).ko}은(는) ${nameOf(fireBall).ko}(으)로 진화합니다.`,
        ),
        line(
          `One passive can be the catalyst of several skills. ${nameOf(sharedCat).en} evolves ${list(sharedPairs).en}, and ${nameOf('fcr').en} is the catalyst of <b>${fcrCatalyses}</b> evolutions across the classes. Held, it readies each skill it evolves, and each evolves in its own chest.`,
          `지속 효과 하나가 여러 기술의 촉매일 수 있습니다. ${nameOf(sharedCat).ko}은(는) ${list(sharedPairs).ko}의 촉매이고, ${nameOf('fcr').ko}은(는) 여러 직업에 걸쳐 진화 <b>${fcrCatalyses}</b>개의 촉매입니다. 가지고 있으면 그것으로 진화하는 기술마다 준비되며, 각각 자기 상자에서 진화합니다.`,
        ),
        line(
          `Once every passive slot is taken by others, a skill whose catalyst isn’t among them can’t evolve until going on past Baal adds slots. Its slot shows no catalyst meanwhile.`,
          `모든 지속 효과 칸이 다른 것으로 차면, 촉매가 그 안에 없는 기술은 바알을 지나 칸이 늘어날 때까지 진화할 수 없습니다. 그동안 그 칸에는 촉매가 표시되지 않습니다.`,
        ),
        line(
          `An evolution keeps its base’s synergies (see below). Where the base is one of its sources, the base counts at its max level.`,
          `진화 기술은 이전 기술의 시너지를 이어받습니다(아래 참고). 이전 기술이 그 원천 중 하나이면 이전 기술은 최대 레벨로 계산됩니다.`,
        ),
        line(
          `Skill modifiers are each skill’s own. A point on the base stays on the base, and does nothing while you hold only its evolution: move it to the evolution’s options.`,
          `기술 변형은 기술마다 따로입니다. 이전 기술에 쓴 포인트는 이전 기술에 남으며, 진화 기술만 가지고 있으면 아무 효과가 없습니다. 진화 기술의 선택지로 옮기십시오.`,
        ),
        line(
          `The one exception: ${nameOf(carriedInto).en} raises ${nameOf(carriedBase).en}’s skeletons, and they take ${nameOf(carriedBase).en}’s option.`,
          `유일한 예외: ${nameOf(carriedInto).ko}은(는) ${nameOf(carriedBase).ko}의 해골을 일으키며, 해골은 ${nameOf(carriedBase).ko}의 선택지를 받습니다.`,
        ),
        line(
          `In Akara’s re-draft, a skill ready to evolve comes as a card of its own, “Evolve ${nameOf(jab).en} into ${nameOf(fend).en}”, yours to take or pass over. Passed over, the next chest you open evolves it.`,
          `${ko('Akara')}의 다시 뽑기에서는 진화할 준비가 된 기술이 “${nameOf(jab).ko}을(를) ${nameOf(fend).ko}(으)로 진화”처럼 따로 카드로 나오며, 고를지 말지는 직접 정합니다. 고르지 않으면 다음에 여는 상자가 진화시킵니다.`,
        ),
        line(
          `Banished there, that evolution stays banished until your next re-draft, Akara’s or a Token of Absolution’s, however many Baals you pass meanwhile: no chest or card evolves the skill, and its catalyst counts as any other passive. Its slot’s hover says so, and the skill tree puts a red X on the evolution.`,
          `그곳에서 제외한 진화는 그사이 바알을 몇 번 지나든 다음 다시 뽑기(아카라의 것이든 면죄의 징표의 것이든)까지 제외된 채로 남습니다. 어떤 상자나 카드도 그 기술을 진화시키지 않으며, 그 촉매는 다른 지속 효과와 똑같이 취급됩니다. 기술 칸의 설명에 그렇게 표시되고, 기술 트리의 진화 기술에 빨간 X가 표시됩니다.`,
        ),
      ],
    },
    {
      id: 'synergies',
      title: line('Synergies', '시너지'),
      rules: [
        line(
          `A synergy gives <b>${pct(SYNERGY_SCALE)}</b> of Diablo II’s percent for each level of its source, rounded to a whole percent, at least <b>1%</b>. ${nameOf(fireBall).en} gains <b>+${fb.ours}%</b> a level of ${nameOf(fireBolt).en}, where Diablo II gives <b>${fb.d2}%</b> a point.`,
          `시너지는 원천의 레벨마다 디아블로 II 비율의 <b>${pct(SYNERGY_SCALE)}</b>를 주며, 정수 퍼센트로 반올림하고 최소 <b>1%</b>입니다. ${nameOf(fireBall).ko}은(는) ${nameOf(fireBolt).ko} 레벨마다 <b>+${fb.ours}%</b>를 얻으며, 디아블로 II는 포인트마다 <b>${fb.d2}%</b>입니다.`,
        ),
        line(
          `Only the levels you learned count, as Diablo II’s hard points: no +skills (from items, shrines, Cain’s gifts, ${nameOf('battleCommand').en} or a +1 to a tree).`,
          `디아블로 II의 하드 포인트처럼 직접 배운 레벨만 계산됩니다. 아이템, 신단, 케인의 선물, ${nameOf('battleCommand').ko}, 트리 +1의 +기술은 계산되지 않습니다.`,
        ),
        line(
          `A class passive among the sources counts each of its <b>${passive('vigor').maxLevel}</b> levels as <b>${num(vigorPoints)}</b> of Diablo II’s points: ${nameOf('blessedHammer').en} gains <b>+${vigor.ours}%</b> a level of ${nameOf('vigor').en} (Diablo II: <b>${vigor.d2}%</b> a point).`,
          `원천 중 직업 지속 효과는 <b>${passive('vigor').maxLevel}</b>레벨 각각을 디아블로 II의 <b>${num(vigorPoints)}</b>포인트로 계산합니다. ${nameOf('blessedHammer').ko}은(는) ${nameOf('vigor').ko} 레벨마다 <b>+${vigor.ours}%</b>를 얻습니다(디아블로 II: 포인트마다 <b>${vigor.d2}%</b>).`,
        ),
        line(
          `A skill that has evolved counts at its max level as a source, even when you have learned it again at a lower level.`,
          `진화한 기술은 원천으로서 최대 레벨로 계산되며, 더 낮은 레벨로 다시 배웠어도 마찬가지입니다.`,
        ),
        line(
          `Most classes’ skills count a skill among their sources in Diablo II’s points: each level of it as <b>${boltLevel}</b> of them, an evolution as <b>${D2_LEVELS}</b>, its base maxed. ${nameOf(meteor).en} gains <b>+${meteorFromBolt}%</b> a level of ${nameOf(fireBolt).en} and <b>+${meteorFromBall}%</b> for ${nameOf(fireBall).en}. The Amazon’s and the Barbarian’s skills count each level as one point, all but ${pointSkills.en}, which count their own sources in Diablo II’s points too. The sources a skill keeps from its base count a level each.`,
          `대부분 직업의 기술은 원천 기술을 디아블로 II의 포인트로 계산합니다. 원천 기술의 레벨마다 <b>${boltLevel}</b>포인트, 진화 기술은 이전 기술을 최대로 올린 <b>${D2_LEVELS}</b>포인트입니다. ${nameOf(meteor).ko}은(는) ${nameOf(fireBolt).ko} 레벨마다 <b>+${meteorFromBolt}%</b>, ${nameOf(fireBall).ko}에서 <b>+${meteorFromBall}%</b>를 얻습니다. 아마존과 야만용사의 기술은 레벨마다 1포인트로 계산하며, ${pointSkills.ko}만 자신의 원천을 디아블로 II의 포인트로 계산합니다. 이전 기술에서 이어받은 원천은 레벨마다 1포인트로 계산됩니다.`,
        ),
        line(
          `An evolution keeps its base’s synergies, and its base’s base’s, at its own rate: ${nameOf(frozenOrb).en} grows with ${keptNames.en}, as ${nameOf('iceBolt').en} did.`,
          `진화 기술은 이전 기술과 그 이전 기술의 시너지를 자신의 비율로 이어받습니다. ${nameOf(frozenOrb).ko}은(는) ${nameOf('iceBolt').ko}처럼 ${keptNames.ko}과(와) 함께 강해집니다.`,
        ),
        line(
          `A skill learned again beside its own evolutions counts them as synergies, as in Diablo II, each as its <b>${D2_LEVELS}</b> points: ${nameOf(fireBolt).en} gains <b>+${boltFromBall}%</b> from each of ${ownEvolutions.en}. The Amazon’s and the Barbarian’s skills never count their own evolutions.`,
          `다시 배운 기술은 디아블로 II처럼 자신의 진화 기술을 시너지로 계산하며, 각각 <b>${D2_LEVELS}</b>포인트로 계산합니다. ${nameOf(fireBolt).ko}은(는) ${ownEvolutions.ko}에서 각각 <b>+${boltFromBall}%</b>를 얻습니다. 아마존과 야만용사의 기술은 자신의 진화 기술을 계산하지 않습니다.`,
        ),
        line(
          `A weapon skill’s physical damage takes the synergies its card lists as Diablo II does, for every class but the ${className('necromancer').en} and the ${sorc.en}: each level of a source as Diablo II’s points, times Diablo II’s full percent a point, added to the skill’s own +% damage (<a href="@wiki/damage/#your-damage">Damage</a>). The rules above hold for its fire, cold, lightning and magic, and for spells.`,
          `무기 기술의 물리 피해는 ${className('necromancer').ko}와 ${sorc.ko}를 뺀 모든 직업에서 카드에 적힌 시너지를 디아블로 II처럼 받습니다. 원천의 레벨마다 디아블로 II의 포인트로 계산하고, 포인트마다 디아블로 II의 비율을 그대로 곱해 기술 자체의 +% 피해에 더합니다(<a href="@wiki/damage/#your-damage">피해</a>). 화염, 냉기, 번개, 마법 피해와 주문에는 위의 규칙이 적용됩니다.`,
        ),
        ...(fistParts.length
          ? [
              line(
                `A few synergies raise one part of a skill alone: on ${nameOf(fist).en}, ${list(fistParts.map((s) => ({ en: `${nameOf(s.from).en} its ${ELEMENTS[s.part!].en.toLowerCase()} damage`, ko: `${nameOf(s.from).ko}은(는) ${ELEMENTS[s.part!].ko} 피해` }))).en}.`,
                `몇몇 시너지는 기술의 한 부분만 올립니다. ${nameOf(fist).ko}에서 ${list(fistParts.map((s) => ({ en: '', ko: `${nameOf(s.from).ko}은(는) ${ELEMENTS[s.part!].ko} 피해만` }))).ko} 올립니다.`,
              ),
            ]
          : []),
      ],
    },
    {
      id: 'plus-skills',
      title: line('+skills', '+기술'),
      intro: line(
        `How +skills raise a skill’s damage: see <a href="@wiki/damage/#your-damage">Damage</a>. Your levels with them show in blue in the skill tree.`,
        `+기술이 기술의 피해를 올리는 방식은 <a href="@wiki/damage/#your-damage">피해</a>를 보십시오. 기술 트리에는 +기술을 더한 레벨이 파란색으로 표시됩니다.`,
      ),
      rules: [
        line(
          `+to All Skills raises every skill and passive of your class. It comes on items, from a Skill Shrine while it lasts, from Cain’s Horadric Scroll (<b>+${QUEST_GIFTS.horadric}</b>), and from the ${className('barbarian').en}’s ${nameOf('battleCommand').en} (from its first cast to the run’s end).`,
          `모든 기술 +는 직업의 모든 기술과 지속 효과를 올립니다. 아이템, 지속되는 동안의 ${ko('Skill Shrine')}, 케인의 ${ko('Horadric Scroll')}(<b>+${QUEST_GIFTS.horadric}</b>), ${className('barbarian').ko}의 ${nameOf('battleCommand').ko}(첫 시전부터 판이 끝날 때까지)에서 얻습니다.`,
        ),
        line(
          `+to your class’s skill levels raises all three of its trees. +to a tree raises that tree alone. Another class’s do nothing.`,
          `직업 기술 레벨 +는 세 트리를 모두 올립니다. 트리 +는 그 트리만 올립니다. 다른 직업의 것은 효과가 없습니다.`,
        ),
        line(
          `Cain’s <b>${books}</b> Books of Skill each give <b>+${QUEST_GIFTS.book}</b> to the tree you read it for, one Book a tree.`,
          `케인의 ${ko('Book of Skill')} <b>${books}</b>권은 각각 읽을 때 고른 트리에 <b>+${QUEST_GIFTS.book}</b>을(를) 주며, 트리마다 한 권입니다.`,
        ),
        line(
          `+Fire, +Cold and +Lightning Skills raise every skill and class passive of that element, whatever your class.`,
          `화염, 냉기, 번개 기술 +는 직업과 관계없이 그 원소의 모든 기술과 직업 지속 효과를 올립니다.`,
        ),
        line(
          `+N to one skill raises that skill, and gives it to you if you haven’t learned it, as in Diablo II: your items cast it at those levels until you learn it. A passive you haven’t learned you have at those levels while you wear the item. A line for any class (not “Only” one class’s) gives all its levels too, on your class’s skills and every other class’s.`,
          `단일 기술 +N은 그 기술을 올리며, 배우지 않았다면 디아블로 II처럼 그 기술을 줍니다. 배울 때까지 아이템이 그 레벨로 시전합니다. 배우지 않은 지속 효과는 아이템을 착용하는 동안 그 레벨로 가집니다. 한 직업 전용이 아닌 줄도 내 직업의 기술이든 다른 직업의 기술이든 그 레벨을 모두 줍니다.`,
        ),
        line(
          `The same line on another class’s skill gives you that skill, as in Diablo II: your items cast it at the line’s levels, all your items’ lines added up, on its own recharge, and it never runs out. A skill that deals damage casts as the same levels learned would: up to its maximum on its card, the rest raising its damage at your class’s rate (see <a href="@wiki/damage/#your-damage">Damage</a>).`,
          `다른 직업의 기술에 붙은 같은 줄은 디아블로 II처럼 그 기술을 줍니다. 아이템이 줄의 레벨로, 모든 아이템의 줄을 합쳐 그 기술의 재사용 대기 시간마다 시전하며, 줄어들지 않습니다. 피해를 주는 기술은 같은 레벨을 배운 것처럼 시전됩니다. 최대 레벨까지는 카드의 레벨이고, 나머지는 직업의 비율로 피해를 올립니다(<a href="@wiki/damage/#your-damage">피해</a> 참고).`,
        ),
        line(
          `On another class’s passive, you have that passive at the line’s level while you wear the item. +to All Skills raises both, as in Diablo II. +to your class’s skills and +to a tree don’t.`,
          `다른 직업의 지속 효과에 붙으면 아이템을 착용하는 동안 줄의 레벨로 그 지속 효과를 가집니다. 디아블로 II처럼 모든 기술 +는 둘 다 올립니다. 직업 기술 +와 트리 +는 올리지 않습니다.`,
        ),
        line(
          `The Siege’s skill and passive boons are such lines, another class’s skill or passive at the boon’s levels, for the run (<a href="@wiki/the-siege/#boons">The Siege</a>).`,
          `${ko('The Siege')}의 기술과 지속 효과 은총도 그런 줄이며, 다른 직업의 기술이나 지속 효과를 그 판 동안 은총의 레벨로 줍니다(<a href="@wiki/the-siege/#boons">${ko('The Siege')}</a>).`,
        ),
        line(`An evolution takes its base’s +N to one skill too, and that base’s base’s.`, `진화 기술은 이전 기술과 그 이전 기술의 단일 기술 +N도 받습니다.`),
        line(
          `+to your class’s skills, +to a tree and +Fire, Cold or Lightning Skills raise only what you hold: nothing for a skill or passive you haven’t learned. So does +to All Skills, but for a skill or passive a “+N to one skill” line gives you.`,
          `직업 기술 +, 트리 +, 화염·냉기·번개 기술 +는 가진 것만 올립니다. 배우지 않은 기술이나 지속 효과에는 효과가 없습니다. 모든 기술 +도 마찬가지이지만, “단일 기술 +N” 줄로 얻은 기술이나 지속 효과는 올립니다.`,
        ),
        line(
          `A skill that deals damage keeps its learned level for everything but its damage: its recharge, how many it fires, how far it reaches and how long it lasts. The exceptions: +skills raise ${evolvedArmors.en}’s miss chance, ${nameOf('cycleOfLife').en}’s healing, ${nameOf('vines').en}’s speed-up and how many skeletons, skeletal mages and revived monsters the ${necro.en} raises too.`,
          `피해를 주는 기술은 피해 외의 모든 것(재사용 대기 시간, 발사 수, 사거리, 지속 시간)이 배운 레벨을 따릅니다. 예외로, +기술은 ${evolvedArmors.ko}의 빗나갈 확률, ${nameOf('cycleOfLife').ko}의 회복량, ${nameOf('vines').ko}의 가속, ${necro.ko}가 일으키는 해골, 해골 마법학자, 되살린 괴물의 수도 올립니다.`,
        ),
        line(
          `A skill that deals no damage of its own (a curse, a buff) takes +skills in everything but its recharge.`,
          `자체 피해가 없는 기술(저주, 강화 효과)은 재사용 대기 시간 외의 모든 것에 +기술을 받습니다.`,
        ),
        line(
          `No +skill shortens a skill’s own recharge. It shortens them all only by raising a passive that hastens your casts (${hastes.en}).`,
          `+기술은 기술 자체의 재사용 대기 시간을 줄이지 않습니다. 시전을 빠르게 하는 지속 효과(${hastes.ko})를 올려서만 모든 재사용 대기 시간을 줄입니다.`,
        ),
        line(
          `Your class’s own passives take +skills, past their maximum too, as in Diablo II.`,
          `직업의 지속 효과는 디아블로 II처럼 +기술을 받으며, 최대 레벨을 넘어서도 오릅니다.`,
        ),
        line(
          `${sharedNames.en} are item stats in Diablo II, not skills: no +skills reach them. Nor ${telekinesis.en}, but for the ${sorc.en}, whose ${telekinesis.en} reaches no farther than its <b>${passive('telekinesis').maxLevel}</b> levels.`,
          `${sharedNames.ko}은(는) 디아블로 II에서 기술이 아닌 아이템 속성이므로 +기술을 받지 않습니다. ${telekinesis.ko}도 받지 않지만 ${sorc.ko}는 예외이며, 그래도 ${telekinesis.ko}의 거리는 <b>${passive('telekinesis').maxLevel}</b>레벨의 거리를 넘지 않습니다.`,
        ),
        line(
          `The ${className('druid').en}’s ${pelts.en} are items in Diablo II: no +skills reach them.`,
          `${className('druid').ko}의 ${pelts.ko}은(는) 디아블로 II에서 아이템이므로 +기술을 받지 않습니다.`,
        ),
      ],
    },
    {
      id: 'item-skills',
      title: line('Skills on items', '아이템의 기술'),
      rules: [
        line(`An item’s skill works for any class: a chance to cast it, charges of it, or an aura.`, `아이템의 기술은 어느 직업에서나 작동합니다. 시전 확률, 충전, 오라입니다.`),
        line(
          `Only the weapon set in your hands casts: the set put away gives no skill, charge or aura until you swap to it (<a href="@wiki/items/#inventory">Items</a>).`,
          `손에 든 무기 세트만 시전합니다. 넣어 둔 세트는 그 세트로 바꾸기 전까지 기술, 충전, 오라를 주지 않습니다(<a href="@wiki/items/#inventory">아이템</a>).`,
        ),
        line(
          `Its level is the item’s share of Diablo II’s <b>${D2_LEVELS}</b>, at least 1 and never past the skill’s max: a level 16 ${nameOf('lightning').en} casts at level <b>${lightningLevel}</b> of <b>${skill('lightning').maxLevel}</b>.`,
          `레벨은 디아블로 II의 <b>${D2_LEVELS}</b>에 대한 아이템 레벨의 비율이며, 최소 1이고 기술의 최대 레벨을 넘지 않습니다. 16레벨 ${nameOf('lightning').ko}은(는) <b>${skill('lightning').maxLevel}</b> 중 <b>${lightningLevel}</b>레벨로 시전됩니다.`,
        ),
        line(
          `Item skills take no +skills and no synergies. The exception is a skill or passive a “+N to one skill” line gives you (another class’s, or your own you haven’t learned), which +to All Skills raises. Your own class’s also takes the damage synergies of the points you’ve learned, as in Diablo II, never one that adds life, defense, absorb or a summon’s stats. A skill of your own class such a line gives you is yours: it lights up in your skill tree, your skill modifier on it works, and it casts on its own recharge, with no <b>${GEAR_REST}</b>-second rest.`,
          `아이템의 기술은 +기술과 시너지를 받지 않습니다. 예외는 “단일 기술 +N” 줄로 얻은 기술이나 지속 효과(다른 직업의 것, 또는 배우지 않은 내 직업의 것)이며, 모든 기술 +가 이를 올립니다. 내 직업의 것은 디아블로 II처럼 직접 배운 포인트의 피해 시너지도 받으며, 생명력, 방어력, 흡수, 소환수 능력치를 올리는 시너지는 받지 않습니다. 그런 줄로 얻은 내 직업의 기술은 내 기술입니다. 기술 나무에 밝게 표시되고, 그 기술의 기술 변형이 작동하며, <b>${GEAR_REST}</b>초 쉬지 않고 자체 재사용 대기 시간마다 시전됩니다.`,
        ),
        line(
          `Every skill an item gives is that skill alone, at the item’s level, as in Diablo II: none of your skill modifiers (but on your own class’s skill a “+N to one skill” line gives you, above), and none of what an evolution here carries from its base. Its conditions are Diablo II’s too: an item’s Feral Rage works only as a werewolf, its Lycanthropy only in a wereform.`,
          `아이템이 주는 기술은 모두 디아블로 II처럼 그 기술 하나만 아이템 레벨로 줍니다. 내 기술 변형도(위의 “단일 기술 +N” 줄로 얻은 내 직업의 기술은 예외), 이 게임의 진화 기술이 이전 기술에서 이어받는 효과도 받지 않습니다. 조건도 디아블로 II와 같습니다. 아이템의 ${nameOf('feralRage').ko}는 늑대인간일 때만, ${nameOf('shapeShifting').ko}은 변신했을 때만 작동합니다.`,
        ),
        line(
          `An evolution here has one level, a fully learned skill’s: an item’s chance to cast or charges of one deal Diablo II’s skill at the item’s level against level 20. A level 7 ${nameOf('chainLightning').en} deals <b>${pct(d2LevelScale('chainLightning', 7))}</b> of a level 20 one, a level 44 <b>${pct(d2LevelScale('chainLightning', 44))}</b>. A base skill an item casts past level 20 casts at its maximum and deals what Diablo II adds past 20. One under level <b>${firstItemLevel}</b> casts at level 1 and deals less, as Diablo II’s lower level does. Its curses, chills and freezes last as long as Diablo II’s at the item’s level, and Static Field takes <b>${pct(GEAR_STATIC_SHARE)}</b> at every level.`,
          `이 게임의 진화 기술은 레벨이 하나이며, 다 배운 기술의 것입니다. 아이템의 진화 기술 시전 확률과 충전은 아이템 레벨의 디아블로 II 기술이 20레벨에 비해 주는 만큼 피해를 줍니다. 7레벨 ${nameOf('chainLightning').ko}는 20레벨의 <b>${pct(d2LevelScale('chainLightning', 7))}</b>, 44레벨은 <b>${pct(d2LevelScale('chainLightning', 44))}</b>의 피해를 줍니다. 아이템이 20레벨을 넘겨 시전하는 기본 기술은 최대 레벨로 시전되고, 디아블로 II가 20레벨 위로 더하는 만큼 피해가 늡니다. <b>${firstItemLevel}</b>레벨 미만의 기본 기술은 1레벨로 시전되며, 디아블로 II의 낮은 레벨처럼 피해가 줄어듭니다. 저주, 오한, 빙결은 아이템 레벨의 디아블로 II만큼 지속되며, 전자기장은 모든 레벨에서 <b>${pct(GEAR_STATIC_SHARE)}</b>를 깎습니다.`,
        ),
        line(
          `So from an item ${nameOf('heartOfWolverine').en} and ${nameOf('spiritOfBarbs').en} add no ${nameOf('oakSage').en} life, ${nameOf('battleOrders').en} has no ${nameOf('shout').en}, ${nameOf('battleCommand').en} gives +1 to all skills alone, ${nameOf('revive').en} raises no skeletons, and a wolf or grizzly comes without the rest of the pack. From any item, ${nameOf('battleOrders').en}, ${nameOf('battleCommand').en} and ${nameOf('battleCry').en} last as long as Diablo II’s at the item’s level.`,
          `그래서 아이템의 ${nameOf('heartOfWolverine').ko}과 ${josa(nameOf('spiritOfBarbs').ko, EUN)} ${nameOf('oakSage').ko}의 생명력을 더하지 않고, ${nameOf('battleOrders').ko}에는 ${josa(nameOf('shout').ko, I)} 없으며, ${josa(nameOf('battleCommand').ko, EUN)} 모든 기술 +1만 주고, ${josa(nameOf('revive').ko, EUN)} 해골을 일으키지 않으며, 늑대나 회색곰은 나머지 무리 없이 옵니다. 어느 아이템에서든 ${nameOf('battleOrders').ko}, ${nameOf('battleCommand').ko}, ${nameOf('battleCry').ko}의 지속 시간은 아이템 레벨의 디아블로 II와 같습니다.`,
        ),
        line(
          `“On striking” and “on attack” are the same here, as your blows always land. They roll on each blow of yours: Attack’s, and a weapon skill’s blow, arrow or thrown weapon, of an element too (${nameOf('fireArrow').en}), as in Diablo II. What bursts or forks from it, your spells and your summons roll none.`,
          `내 공격은 항상 명중하므로 “적중 시”와 “공격 시”는 같습니다. 내 공격마다 굴립니다. ${ko('Attack')}과 무기 기술의 타격, 화살, 투척 무기이며, 디아블로 II처럼 원소 기술(${nameOf('fireArrow').ko})도 포함됩니다. 그 공격에서 터지거나 갈라지는 피해, 주문, 소환수는 굴리지 않습니다.`,
        ),
        line(
          `“When struck” rolls on each hit you take, and “when you kill an enemy” on each of your own kills, not your summons’. A curse cast on striking lands on the monster you hit, and one cast when struck on the monster that hit you, as in Diablo II.`,
          `“피격 시”는 맞을 때마다, “적 처치 시”는 직접 처치할 때마다 굴리며, 소환수의 처치는 해당하지 않습니다. 디아블로 II처럼 적중 시 거는 저주는 내가 때린 괴물에게, 피격 시 거는 저주는 나를 때린 괴물에게 걸립니다.`,
        ),
        line(
          `With a weapon in each hand, a weapon’s chances to cast on striking, on attack and when you kill an enemy roll only on its own hand’s blows, as in Diablo II.`,
          `양손에 무기를 들면 디아블로 II처럼 무기의 적중 시, 공격 시, 적 처치 시 시전 확률은 그 손의 공격에서만 굴립니다.`,
        ),
        line(
          `“When you level up” rolls on each level you gain in a run.`,
          `“레벨 업 시”는 판 중에 레벨이 오를 때마다 굴립니다.`,
        ),
        line(
          `“When you die” rolls as your life runs out, and its skill casts at once where you fell, before a Resurrect brings you back or the run ends.`,
          `“사망 시”는 생명력이 다할 때 굴리며, 그 기술은 ${ko('Resurrect')}로 되살아나거나 판이 끝나기 전에 쓰러진 자리에서 곧바로 시전됩니다.`,
        ),
        line(
          `What an item’s skill raised keeps fighting once you take the item off, as a Diablo II summon does, until it falls or its time is up.`,
          `아이템의 기술로 불러낸 소환수는 디아블로 II처럼 아이템을 벗어도 쓰러지거나 시간이 다할 때까지 계속 싸웁니다.`,
        ),
        line(`A skill this game doesn’t have does nothing here: its item line reads grey.`, `이 게임에 없는 기술은 효과가 없으며, 아이템 설명에 회색으로 표시됩니다.`),
        line(
          `Unlike Diablo II, each chance to cast rests after it casts: <b>${num(PROC_REST)}</b> seconds, or <b>${GEAR_REST}</b> seconds for ${rested.en}. Those don’t grow with your power, and their item line says “(${GEAR_REST}s cooldown)”.`,
          `디아블로 II와 달리 시전 확률은 시전한 뒤 쉽니다. <b>${num(PROC_REST)}</b>초이며, ${rested.ko}은(는) <b>${GEAR_REST}</b>초입니다. 이 기술들은 내 힘에 따라 강해지지 않으며, 아이템 설명에 “(재사용 대기시간 ${GEAR_REST}초)”가 표시됩니다.`,
        ),
        line(
          `Charges cast their skill on their own, as your skills do, on the skill’s recharge at that level, which your Faster Cast Rate shortens. Unlike Diablo II, they never run out.`,
          `충전은 내 기술처럼 저절로, 그 레벨의 재사용 대기 시간마다 시전되며, 시전 속도가 이를 줄입니다. 디아블로 II와 달리 충전은 줄지 않습니다.`,
        ),
        line(
          `The exception is those <b>${GEAR_REST}</b>-second skills: each cast spends a charge, at most one every <b>${GEAR_REST}</b> seconds, and an item’s charges run out for the run. The next run starts them full. CONTINUE keeps what was spent, and the item’s box shows what’s left.`,
          `예외는 그 <b>${GEAR_REST}</b>초 기술들입니다. 시전할 때마다 충전 하나를 쓰고, 최대 <b>${GEAR_REST}</b>초에 한 번이며, 아이템의 충전은 그 판 동안 다 떨어집니다. 다음 판은 가득 찬 채로 시작합니다. 계속은 쓴 충전을 그대로 두며, 아이템 설명에 남은 충전이 표시됩니다.`,
        ),
        line(
          `A run spends at most <b>${RESTED_CHARGES}</b> charges of one such skill, all your items’ together. An item with more reads them from there: <b>88</b> charges read “(${RESTED_CHARGES}/88 Charges)”.`,
          `한 판에서 그런 기술 하나의 충전은 모든 아이템을 합쳐 최대 <b>${RESTED_CHARGES}</b>개까지 씁니다. 그보다 많은 아이템은 그 수부터 표시합니다. 충전 <b>88</b>개는 “(${RESTED_CHARGES}/88 충전)”으로 표시됩니다.`,
        ),
        line(`A charge is spent only by a cast that found something to cast at.`, `충전은 시전할 대상이 있었던 시전에만 쓰입니다.`),
        line(
          `${timed.en} on an item give you that passive at the item’s level for Diablo II’s length, or keep yours where it’s higher. Charges of one cast it again as it ends.`,
          `아이템의 ${timed.ko}은(는) 디아블로 II의 지속 시간 동안 아이템 레벨로 그 지속 효과를 주며, 내 레벨이 더 높으면 내 것이 유지됩니다. 충전이면 끝날 때 다시 시전됩니다.`,
        ),
        line(
          `${nameOf('enchant').en} and ${nameOf('venom').en} from an item also do Diablo II’s for any class while they last, at the item’s level: ${nameOf('enchant').en} adds its fire to each of your attacks, ${nameOf('venom').en} its poison to each weapon blow. With an Iron Wolf’s ${nameOf('enchant').en} on you too, the stronger counts.`,
          `아이템의 ${nameOf('enchant').ko}와 ${nameOf('venom').ko}은 지속되는 동안 어느 직업에서나 아이템 레벨로 디아블로 II의 효과도 냅니다. ${nameOf('enchant').ko}는 모든 공격에 화염 피해를, ${nameOf('venom').ko}은 모든 무기 타격에 독 피해를 더합니다. ${ko('Iron Wolf')}의 ${nameOf('enchant').ko}도 걸려 있으면 더 강한 쪽이 적용됩니다.`,
        ),
        line(
          `${nameOf('lowerResist').en} and ${nameOf('slowMissiles').en} from an item go with the item: taken off, they’re gone from you, and the monsters on the field keep them to their end, as a Diablo II curse stays on the monsters it struck. Your mercenary’s ${nameOf('slowMissiles').en} lasts its length whatever you wear. The others last their length once the item is off, as a Diablo II buff does.`,
          `아이템의 ${nameOf('lowerResist').ko}와 ${nameOf('slowMissiles').ko}는 아이템과 함께 사라집니다. 벗으면 내게서 사라지고, 필드의 괴물에게는 디아블로 II의 저주처럼 끝날 때까지 남습니다. 용병의 ${nameOf('slowMissiles').ko}는 무엇을 착용하든 지속 시간 동안 남습니다. 나머지는 아이템을 벗어도 디아블로 II의 강화 효과처럼 지속 시간 동안 남습니다.`,
        ),
        line(
          `${nameOf('boneArmor').en} and ${nameOf('cycloneArmor').en} have no length in Diablo II: from an item they last <b>${ARMOR_HOLD}</b> seconds.`,
          `${nameOf('boneArmor').ko}과(와) ${nameOf('cycloneArmor').ko}은(는) 디아블로 II에서 지속 시간이 없으며, 아이템에서 얻으면 <b>${ARMOR_HOLD}</b>초 지속됩니다.`,
        ),
        line(
          `An aura on an item is the ${paladin.en}’s, on any class, at the item’s level or your own where yours is higher. The same aura on two items adds their levels, as in Diablo II.`,
          `아이템의 오라는 어느 직업에서나 ${paladin.ko}의 오라이며, 아이템 레벨과 내 레벨 중 높은 쪽이 적용됩니다. 두 아이템의 같은 오라는 디아블로 II처럼 레벨이 합쳐집니다.`,
        ),
        line(
          `An item’s ${nameOf('cleansing').en} is Diablo II’s at the item’s level: every <b>2</b> seconds it cuts what’s left of the poison and curses on you to <b>${pct(cleansingKeeps(1))}</b> at level 1, less at higher levels, and your chills wear off faster too.`,
          `아이템의 ${nameOf('cleansing').ko}는 아이템 레벨의 디아블로 II 효과입니다. <b>2</b>초마다 내게 걸린 독과 저주의 남은 시간을 1레벨에서 <b>${pct(cleansingKeeps(1))}</b>로 줄이고, 레벨이 높을수록 더 줄이며, 냉각도 더 빨리 풀립니다.`,
        ),
        line(
          `Your mercenary’s items cast too: his blows, the hits he takes and his kills roll their chances, on his own rests, and he casts them, with no skill modifier. His chances to cast ${timed.en} do what Diablo II’s do from a hireling (<a href="@wiki/mercenaries/#gear">Mercenaries</a>). His charges, and his items’ lines giving another class’s skill, cast nothing, as Diablo II gives a hireling none.`,
          `${ko('Mercenary')}의 아이템도 시전합니다. 용병의 공격, 받는 공격, 처치가 확률을 굴리며, 쉬는 시간도 따로이고 용병이 기술 변형 없이 시전합니다. 용병의 ${timed.ko} 시전 확률은 디아블로 II의 고용병에게서처럼 작동합니다(<a href="@wiki/mercenaries/#gear">용병</a>). 디아블로 II가 용병에게 주지 않듯 용병의 충전과 다른 직업의 기술을 주는 줄은 아무것도 시전하지 않습니다.`,
        ),
        line(`What he rolled as he fell is dropped, never cast once he is revived.`, `용병이 쓰러지면서 굴린 시전은 버려지며, 부활한 뒤에도 시전되지 않습니다.`),
      ],
    },
    {
      id: 'casting',
      title: line('Recharge and casting', '재사용 대기와 시전'),
      rules: [
        line(
          `Each skill casts on its own as soon as its recharge is over and it has something to cast at.`,
          `각 기술은 재사용 대기 시간이 끝나고 시전할 대상이 있으면 곧바로 저절로 시전됩니다.`,
        ),
        line(
          `If it finds nothing (nothing in its reach, only monsters immune to it, its summons all standing), it doesn’t cast, spends no recharge and tries again the next moment.`,
          `대상이 없으면(사거리 안에 없거나, 면역인 괴물뿐이거나, 소환수가 모두 서 있으면) 시전하지 않고 재사용 대기 시간도 쓰지 않으며 바로 다시 시도합니다.`,
        ),
        line(
          `Its recharge is its learned level’s, times your cast speed: Faster Cast Rate and your skills’ own hastes (${allHastes.en}). A weapon attack’s takes Increased Attack Speed and its weapon’s speed in place of items’ Faster Cast Rate, as in Diablo II.`,
          `재사용 대기 시간은 배운 레벨의 것에 시전 속도를 곱한 것입니다. 시전 속도 증가와 기술 자체의 가속(${allHastes.ko})입니다. 무기 공격은 디아블로 II처럼 아이템의 시전 속도 대신 공격 속도와 무기의 속도를 받습니다.`,
        ),
        line(
          `All of them together cast a skill at most <b>${num(FCR_RATE_CAP / 100)}</b> times as often as with none. A Sorceress’s, a Necromancer’s, a Druid’s or an Assassin’s count at half past that, up to <b>${num(FCR_RATE_CEILING / 100)}</b> times, and so do every class’s weapon attacks. Charsi’s Faster Cast Rate raises both. The curve: see <a href="@wiki/stats/#skills-and-speed">Stats</a>.`,
          `모두 합쳐도 기술은 아무것도 없을 때보다 최대 <b>${num(FCR_RATE_CAP / 100)}</b>배까지만 자주 시전됩니다. ${ko('Sorceress')}, ${ko('Necromancer')}, ${ko('Druid')}, ${ko('Assassin')}와 모든 직업의 무기 공격은 그 위로 절반만 적용되어 최대 <b>${num(FCR_RATE_CEILING / 100)}</b>배까지 자주 시전됩니다. ${charsi}의 시전 속도가 둘 다 올립니다. 곡선은 <a href="@wiki/stats/#skills-and-speed">수치</a>를 보십시오.`,
        ),
        line(`A skill modifier can make a skill recharge slower or faster, as its line says.`, `기술 변형은 설명대로 기술의 재사용 대기 시간을 늘리거나 줄일 수 있습니다.`),
        line(
          `A monster’s Mana Burn sets your recharges back, never by more than a whole recharge between two casts.`,
          `괴물의 ${ko('Mana Burn')}은(는) 재사용 대기 시간을 되돌리며, 두 시전 사이에 한 번의 재사용 대기 시간보다 더 되돌리지 않습니다.`,
        ),
        line(`Unlike Diablo II, no skill costs mana.`, `디아블로 II와 달리 마나를 쓰는 기술은 없습니다.`),
        line(
          `The exception is the ${sorc.en}’s Energy Shield: it takes its share of each hit from your mana, and once that runs dry the hits reach your life until it refills.`,
          `예외는 ${sorc.ko}의 ${ko('Energy Shield')}입니다. 공격마다 자기 몫을 생명력 대신 마나에서 받으며, 마나가 바닥나면 다시 찰 때까지 공격이 생명력에 닿습니다.`,
        ),
        line(
          `A hit costs Energy Shield at most <b>${SHIELD_HIT_MOST}</b> mana, less with ${nameOf('telekinesis').en}. A small hit costs Diablo II’s price.`,
          `${ko('Energy Shield')}의 마나 비용은 공격 하나에 최대 <b>${SHIELD_HIT_MOST}</b>이며, ${nameOf('telekinesis').ko}을(를) 가지면 더 적습니다. 작은 공격은 디아블로 II의 비용을 씁니다.`,
        ),
        line(
          `Right-click a skill’s slot in a run, or hold it on a touch screen, to rest it: it keeps its level and slot but doesn’t cast. Do it again to take it up. A saved run keeps it rested.`,
          `판 중에 기술 칸을 오른쪽 클릭하거나 터치 화면에서 길게 누르면 그 기술을 쉬게 합니다. 레벨과 칸은 그대로지만 시전하지 않습니다. 다시 하면 다시 사용합니다. 저장된 판도 쉬는 상태를 유지합니다.`,
        ),
        line(
          `The skills your items cast on their own (charges, and a skill a “+N to one skill” line gives you) show in a row under your passives, each once at its highest level: a charge’s is the level its item names, as the item’s box says (Nature’s Peace’s Oak Sage is level 5). Rest one the same way: it stays rested for that class, run after run, whichever item casts it. Its hover shows what it deals as your items cast it.`,
          `아이템이 저절로 시전하는 기술(충전, “단일 기술 +N” 줄로 얻은 기술)은 지속 효과 아래 줄에 표시되며, 기술마다 가장 높은 레벨로 한 번씩 나옵니다. 충전의 레벨은 아이템 설명에 적힌 그 아이템의 레벨입니다(자연의 평화의 참나무 현자는 레벨 5). 같은 방법으로 쉬게 할 수 있으며, 어느 아이템이 시전하든 그 직업에서 판이 바뀌어도 쉬는 상태가 유지됩니다. 마우스를 올리면 아이템이 시전하는 그대로의 피해가 표시됩니다.`,
        ),
        line(
          `Attack, the blow of your class’s starting weapon, swings only while none of your skills that deal damage has cast in the last <b>${num(AT_WORK)}</b> seconds: before your first pick, with only skills that deal none, with your skills rested, or between the casts of slow ones.`,
          `직업의 시작 무기로 치는 ${ko('Attack')}은(는) 피해를 주는 기술이 최근 <b>${num(AT_WORK)}</b>초 안에 시전되지 않았을 때만 휘두릅니다. 첫 선택 전, 피해가 없는 기술뿐일 때, 기술을 쉬게 했을 때, 느린 기술의 시전 사이입니다.`,
        ),
      ],
    },
    {
      id: 'modifiers',
      title: line('Skill modifiers and the Horadric Codex', '기술 변형과 호라드림의 고서'),
      rules: [
        line(
          `${everySkill ? 'Every' : 'Most'} skill and evolution${auras ? `, and each of the ${paladin.en}’s auras,` : ''} has <b>${fewest}</b> or <b>${most}</b> options. A skill modifier point turns one on.`,
          `${everySkill ? '모든' : '대부분의'} 기술과 진화 기술${auras ? `, 그리고 ${paladin.ko}의 오라 각각` : ''}에는 선택지가 <b>${fewest}</b>개 또는 <b>${most}</b>개 있습니다. ${ko('Skill Modifier Points')} 1점으로 하나를 켭니다.`,
        ),
        line(
          `Each class has its own points, up to <b>${MAX_MOD_POINTS}</b>. A Horadric Codex gives one.`,
          `포인트는 직업마다 따로이며 최대 <b>${MAX_MOD_POINTS}</b>점입니다. ${ko('Horadric Codex')} 하나가 1점을 줍니다.`,
        ),
        line(
          `Open the skill tree (T), in a run or in the camp, and click a skill, held or not, to see its options. Click one to turn it on with a free point.`,
          `판 중이나 야영지에서 기술 트리(T)를 열고, 가졌든 아니든 기술을 클릭하면 선택지가 보입니다. 하나를 클릭하면 빈 포인트로 켜집니다.`,
        ),
        line(
          `One option a skill. Another option of the same skill takes the same point. Click the one that’s on to turn it off and get its point back.`,
          `기술마다 선택지는 하나입니다. 같은 기술의 다른 선택지는 같은 포인트를 씁니다. 켜진 선택지를 클릭하면 꺼지고 포인트가 돌아옵니다.`,
        ),
        line(`A change works at once, and in every run that holds the skill, a new one too.`, `바꾸면 곧바로 적용되며, 그 기술을 가진 모든 판에, 새 판에도 적용됩니다.`),
        line(
          `A point on a skill you don’t hold stays used. When a re-draft ends (Akara’s, or a Token of Absolution’s), the points on skills your new build doesn’t hold come back free. ${nameOf(carriedBase).en}’s stays while it holds ${nameOf(carriedInto).en}, whose skeletons take it.`,
          `가지지 않은 기술에 쓴 포인트도 사용 중으로 남습니다. 다시 뽑기(${ko('Akara')}의 것이나 ${ko('Token of Absolution')})가 끝나면 새 빌드가 가지지 않은 기술의 포인트가 돌아옵니다. ${nameOf(carriedBase).ko}의 포인트는 새 빌드에 ${nameOf(carriedInto).ko} 기술이 있으면 남으며, 그 해골이 선택지를 받습니다.`,
        ),
        line(
          `A summon raised under another option than the one on now goes, and the skill’s next cast raises it anew. The ${paladin.en}’s converted monsters are the exception: they fight their time out.`,
          `지금 켜진 것과 다른 선택지로 불러낸 소환수는 사라지고, 기술의 다음 시전이 새로 불러냅니다. 예외는 ${paladin.ko}가 개종시킨 괴물이며, 자기 시간이 끝날 때까지 싸웁니다.`,
        ),
        line(
          `A Horadric Codex drops from Normal on, from champions, uniques and act bosses, never from a summoned monster. A run never drops two. In a Terror tier only its act boss drops one (The Siege, the Pandemonium levels, Uber Tristram and the Cow tier aside), and Tools of the Trade’s runs drop none.`,
          `${ko('Horadric Codex')}는 보통 난이도부터 정예 괴물, 고유 괴물, 막 우두머리에게서 떨어지며, 소환된 괴물에게서는 떨어지지 않습니다. 한 판에 두 개는 나오지 않습니다. 공포 영역 단계에서는 막 우두머리만 떨어뜨리며(${ko('The Siege')}, 판데모니움 지역, 우버 트리스트럼, 젖소 단계는 제외), ${ko('Tools of the Trade')}의 판에서는 나오지 않습니다.`,
        ),
        line(
          `Magic Find raises its chance as it raises a unique’s, with Diablo II’s diminishing returns (table below).`,
          `마법 발견은 고유 아이템처럼 디아블로 II의 수확 체감을 거쳐 확률을 높입니다(아래 표).`,
        ),
        line(
          `Each run that finds none raises the next run’s chance by <b>${pct(CODEX_LUCK_STEP)}</b> of its first chance, up to <b>${CODEX_LUCK_MOST}</b> times the chance after <b>${dryToMost}</b> runs. Once one drops, it starts over.`,
          `고서를 찾지 못한 판마다 다음 판의 확률이 처음 확률의 <b>${pct(CODEX_LUCK_STEP)}</b>씩 올라가며, <b>${dryToMost}</b>판 뒤에 최대 <b>${CODEX_LUCK_MOST}</b>배가 됩니다. 고서가 나오면 처음으로 돌아갑니다.`,
        ),
        line(
          `Use it from your inventory (right-click, or hold on a touch screen) to read it. With all <b>${MAX_MOD_POINTS}</b> points, your class can’t read it: keep it for a hero of another class.`,
          `인벤토리에서 사용하면(오른쪽 클릭, 터치 화면에서는 길게 누르기) 읽습니다. <b>${MAX_MOD_POINTS}</b>점을 모두 가지고 있으면 그 직업은 읽을 수 없으니 다른 직업의 영웅을 위해 보관하십시오.`,
        ),
      ],
      tables: [
        {
          head: [line('A kill of', '처치한 괴물'), line('Chance', '확률'), line(`After ${dryToMost} runs without one`, `고서 없이 ${dryToMost}판 뒤`)],
          rows: RANKS.map((r) => [r.name, pct(CODEX_CHANCE[r.rank] ?? 0), pct((CODEX_CHANCE[r.rank] ?? 0) * CODEX_LUCK_MOST)]),
          numeric: true,
        },
        {
          head: [line('Magic Find', '마법 발견'), line('Chance times', '확률 배수')],
          rows: [0, 100, 200, 300, 500, 1000].map((mf) => [`${mf}%`, `×${num(codexMagicFind(mf))}`]),
          numeric: true,
        },
      ],
    },
    {
      id: 'summons',
      title: line('Summons', '소환수'),
      intro: line(
        `Each class’s summons are on its page in <a href="@wiki/skills/">Skills</a>. These rules hold for all of them.`,
        `각 직업의 소환수는 <a href="@wiki/skills/">기술</a>의 직업 문서에 있습니다. 아래 규칙은 모두에 적용됩니다.`,
      ),
      rules: [
        line(
          `Summons pick fights near themselves, never straying far from you. They hurry when they fall behind, and appear at your side once you leave them off the screen, as Diablo II’s do.`,
          `소환수는 자기 근처의 괴물과 싸우며 나에게서 멀리 떨어지지 않습니다. 뒤처지면 서두르고, 화면 밖으로 벗어나면 디아블로 II처럼 내 곁에 나타납니다.`,
        ),
        line(
          `With nothing to fight, a summon stands still where it is while it’s near enough you, as Diablo II’s do, and walks back only once you leave it farther. The more summons you have, the wider they spread around you, and none stands on you.`,
          `싸울 상대가 없는 소환수는 나와 충분히 가까우면 디아블로 II처럼 그 자리에 가만히 서 있고, 내가 더 멀어져야 다시 걸어옵니다. 소환수가 많을수록 내 주위로 더 넓게 퍼지며, 내 위에 서는 소환수는 없습니다.`,
        ),
        line(
          `As in Diablo II, monsters go for the nearest of you, your mercenary and your summons, and strike it with their blows; their missiles strike whichever they meet. The plain fighters do, those that walk up and swing or keep off and shoot, and the casters whose skills are missiles (Zakarum priests, Fallen Shamans). Other monsters with skills of their own and act bosses keep to you.`,
          `디아블로 II처럼 괴물은 나, 용병, 소환수 중 가장 가까운 대상을 노려 공격하며, 괴물의 투사체는 닿는 대상을 맞힙니다. 다가와 휘두르거나 떨어져서 쏘는 단순한 전투 괴물과 투사체 기술을 쓰는 시전자(자카룸 사제, 몰락자 주술사)가 그렇습니다. 그 밖에 자기 기술이 있는 괴물과 막 우두머리는 나를 노립니다.`,
        ),
        line(
          `A summon’s resistances are its own: your difficulty’s penalty doesn’t lower them. In a Terror tier its life grows with how much harder the tier’s monsters hit than tier 1’s, as your mercenary’s does: <b>${tierDamageClimb(30).toFixed(1)}×</b> at tier 30, <b>${tierDamageClimb(100).toFixed(1)}×</b> at tier 100. Revived and converted monsters have their tier’s life and blow already, up to tier ${TURNED_CEILING_TIER}’s; past it they hold that tier’s blow, and their life grows as the other summons’ does.`,
          `소환수의 저항은 자기 것이며, 난이도의 저항 감소를 받지 않습니다. 공포 영역 단계에서는 용병처럼 단계의 괴물이 1단계보다 세게 치는 만큼 생명력이 늘어납니다. 30단계에서 <b>${tierDamageClimb(30).toFixed(1)}배</b>, 100단계에서 <b>${tierDamageClimb(100).toFixed(1)}배</b>입니다. 되살린 괴물과 개종한 괴물은 ${TURNED_CEILING_TIER}단계까지 이미 그 단계의 생명력과 공격을 지니며, 그 너머에서는 그 단계의 공격에 머물고 생명력은 다른 소환수처럼 늘어납니다.`,
        ),
        line(`They pass by monsters immune to what they deal.`, `소환수는 자신의 피해에 면역인 괴물을 지나칩니다.`),
        line(
          `As in Diablo II, the auras of your items, your mercenary’s and his items’ reach your summons standing in their reach. ${nameOf('defiance').en} cuts the physical blows they take, ${nameOf('prayer').en} heals them, ${nameOf('thorns').en} hurts back each monster that hits them, and ${nameOf('fanaticism').en} speeds their attacks. ${nameOf('meditation').en} and ${nameOf('redemption').en} don’t reach them.`,
          `디아블로 II처럼 내 아이템, ${ko('Mercenary')}, 용병 아이템의 오라는 범위 안에 서 있는 소환수에게도 닿습니다. ${nameOf('defiance').ko}은(는) 소환수가 받는 물리 공격의 피해를 줄이고, ${nameOf('prayer').ko}은(는) 소환수를 회복시키며, ${nameOf('thorns').ko}은(는) 소환수를 공격한 괴물마다 피해를 돌려주고, ${nameOf('fanaticism').ko}은(는) 소환수의 공격을 빠르게 합니다. ${nameOf('meditation').ko}과(와) ${nameOf('redemption').ko}은(는) 소환수에게 닿지 않습니다.`,
        ),
        line(
          `The ${amazon.en}’s ${nameOf('dopplezon').en} and ${valkyrie.en} take them too. ${nameOf('dopplezon').en} never attacks, so ${nameOf('fanaticism').en} does nothing for it.`,
          `${amazon.ko}의 ${nameOf('dopplezon').ko}와 ${valkyrie.ko}도 받습니다. ${josa(nameOf('dopplezon').ko, EUN)} 공격하지 않으므로 ${nameOf('fanaticism').ko}의 효과가 없습니다.`,
        ),
        line(
          `${nameOf('heartOfWolverine').en} from an item, on any class, adds its damage to the physical blows of every summon of yours, ${valkyrie.en} too, as Diablo II’s reaches your allies.`,
          `아이템의 ${josa(nameOf('heartOfWolverine').ko, EUN)} 어느 직업에서나 ${valkyrie.ko}를 포함한 모든 소환수의 물리 공격에 피해를 더합니다. 디아블로 II에서 아군에게 닿는 것과 같습니다.`,
        ),
        line(
          `${nameOf('spiritOfBarbs').en}, from items on any class or the ${className('druid').en}’s own, hurts back each monster that strikes one of your summons in melee, as it does for you.`,
          `${nameOf('spiritOfBarbs').ko}은(는) 어느 직업의 아이템에서 오든 ${className('druid').ko}의 것이든, 나에게처럼 소환수를 근접 공격한 괴물마다 피해를 돌려줍니다.`,
        ),
        line(
          `${nameOf('heartOfWolverine').en} from your items, on any class, raises the physical hits of every summon of yours and of the ${valkyrie.en} by its damage, as Diablo II’s reaches allied monsters. The ${className('druid').en}’s beasts count it once, in their own blow.`,
          `아이템의 ${nameOf('heartOfWolverine').ko}은(는) 어느 직업에서든 디아블로 II처럼 아군 괴물에게 닿아, 모든 소환수와 ${valkyrie.ko}의 물리 공격을 그 피해만큼 올립니다. ${className('druid').ko}의 짐승은 자기 공격에서 한 번만 계산합니다.`,
        ),
        line(
          `A level gained in their skill or mastery raises the life and damage of those already standing, by the skill’s next cast at the latest. They keep the share of their life they had lost: none is healed.`,
          `소환 기술이나 숙련의 레벨이 오르면 이미 서 있는 소환수의 생명력과 피해가 늦어도 기술의 다음 시전까지 오릅니다. 잃었던 생명력의 비율은 그대로이며 회복되지 않습니다.`,
        ),
        line(
          `Some last a set time or a set number of attacks. The rest stay until they are slain or the run ends.`,
          `일부는 정해진 시간이나 공격 횟수만큼 남습니다. 나머지는 쓰러지거나 판이 끝날 때까지 남습니다.`,
        ),
        line(
          `A summon an item raised keeps fighting for you after you take the item off, as Diablo II’s does, until it falls or its time runs out.`,
          `아이템이 불러낸 소환수는 디아블로 II처럼 아이템을 벗은 뒤에도 쓰러지거나 시간이 다할 때까지 나를 위해 싸웁니다.`,
        ),
        line(
          `The ${amazon.en}’s ${valkyrie.en} stays until she falls, and the skill’s next cast brings her back. Her damage follows the skill’s level at once.`,
          `${amazon.ko}의 ${valkyrie.ko}는 쓰러질 때까지 남으며, 기술을 다시 시전하면 돌아옵니다. 피해는 기술 레벨을 곧바로 따릅니다.`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'skill-systems/',
  group: 'skills',
  title: { en: 'Skill systems', ko: '기술 체계' },
  sub: {
    en: 'The rules every class’s skills share: cards, levels, evolutions, synergies, +skills, item skills, recharge, modifiers.',
    ko: '모든 직업의 기술에 공통인 규칙: 카드, 레벨, 진화, 시너지, +기술, 아이템의 기술, 재사용 대기, 기술 변형.',
  },
  description:
    'D2 Survivors skill rules: level-up cards, required levels, evolutions and catalysts, synergies, +skills, item charges and procs, recharge and Faster Cast Rate, skill modifiers and the Horadric Codex, summons.',
  covers: [
    'src/game/upgrades.ts',
    'src/game/skills.ts',
    'src/game/config.ts',
    'src/game/classes/kit.ts',
    'src/game/classes/reqLevels.ts',
    'src/game/classes/amazon.ts',
    'src/game/classes/assassin.ts',
    'src/game/classes/barbarian.ts',
    'src/game/classes/druid.ts',
    'src/game/classes/necromancer.ts',
    'src/game/classes/paladin.ts',
    'src/game/classes/sorceress.ts',
    'src/game/minions.ts',
    'src/game/summonAuras.ts',
    'src/game/companions.ts',
    'src/game/skillMods.ts',
    'src/game/skillModSave.ts',
    'src/game/skillModTable.ts',
    'src/game/codexDrop.ts',
    'src/game/stage.ts',
    'src/game/gearSkills.ts',
    'src/game/gearHooks.ts',
    'src/game/itemStats.ts',
    'src/game/itemBoxLines.ts',
    'src/game/strikes.ts',
    'src/game/effects.ts',
    'src/game/combat.ts',
    'src/game/attack.ts',
    'src/game/fcr.ts',
    'src/game/playerAfflictions.ts',
    'src/game/merc.ts',
    'src/game/meta.ts',
    'src/game/cainRewards.ts',
    'src/game/quests.ts',
    'src/game/items.ts',
    'src/game/shrines.ts',
    'src/game/resume.ts',
    'src/game/runSave.ts',
    'src/game/hud.ts',
    'src/game/d2hud.ts',
    'src/game/Game.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
