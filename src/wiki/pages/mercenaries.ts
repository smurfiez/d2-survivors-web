// The wiki's Mercenaries page (HOR-3886): hiring at Kashya, the five types and their picks (D2's four, our Frost Grump), how a mercenary levels and
// scales with the hero, his life, his gear, his auras and procs, his death and revival, the portrait and his panel,
// what he keeps between runs, and Hardcore. Every number comes from the game's code: his hireling.txt rows read as the
// run reads them (merc.ts mercStats, mercPlayer, mercPicks), and the types' own constants.
import { BATTLE_CRY_SHARE } from '../../game/mercs/barbarian.ts';
import { AURA_OFFSET, DESERT_AURAS, desertAura } from '../../game/mercs/desert.ts';
import { ENCHANT_SHARE } from '../../game/mercs/ironWolf.ts';
import { CYCLONE_MOST, MAUL_CHARGE, MAUL_MOST, OWN_COLD, SHOCK_RADIUS, STORM_RADIUS, STORM_TIME, wolverineBoon } from '../../game/mercs/frostGrump.ts';
import { FROST_GRUMP_ROWS } from '../../game/mercs/frostGrumpInfo.ts';
import { SIGHT_SHARE } from '../../game/mercs/rogue.ts';
import { HIRELING_POTION_LIFE } from '../../game/belt.ts';
import { FRENZY_STACKS } from '../../game/classes/barbarian.ts';
import { REQ_LEVELS } from '../../game/classes/reqLevels.ts';
import { affixOf } from '../../game/terrorAffixes.ts';
import { resistCap } from '../../game/combat.ts';
import { gameLevel } from '../../game/gearHooks.ts';
import { EVENT_HIRE, EVENT_ONLY, HIRE_LEVEL, HIRE_PRICE, MERC_TYPE_NAMES, MERC_TYPES, OPENS_IN, resurrectPrice, SENT_BY, TEMPLATE, type MercType } from '../../game/hire.ts';
import { MERC_BACK } from '../../game/merc.ts';
import { MERC_LIFE, mercPicks, mercPlayer, mercStats, tierDamageClimb } from '../../game/merc.ts';
import { kindOf, MAX_MERC_LEVEL } from '../../game/mercKinds.ts';
import { MERC_POOL } from '../../game/mercView.ts';
import { CHARSI_MERC_DEFENSE, CHARSI_MERC_LIFE, CHARSI_MERC_RESIST, POWER_UPS } from '../../game/meta.ts';
import { both, type WikiData } from '../data.ts';
import type { Line } from '../text.ts';
import type { Section, Table, WrittenPage } from './types.ts';

/** The Frost Grump's Heart of Wolverine at row `at` of his table (its Maul level), in whole percents. */
function grumpWolverine(at: number) {
  const boon = wolverineBoon(FROST_GRUMP_ROWS[at].skills.find((k) => k.id === 'maul')!.level);
  return { damage: Math.round(boon.damage * 100), crit: (boon.crit * 100).toFixed(1) };
}

const line = (en: string, ko: string): Line => ({ en, ko });
const ko = (en: string) => both(en).ko ?? en;
/** A game line in both languages: ko.json's Korean, else `fallback`. */
const game = (en: string, fallback: string): Line => ({ en, ko: both(en).ko ?? fallback });
/** `word` with the Korean particle that follows it: `batchim` after a final consonant, `none` after a vowel. */
const josa = (word: string, batchim: string, none: string) => {
  const c = word.charCodeAt(word.length - 1);
  return word + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? batchim : none);
};
const n = (x: number) => x.toLocaleString('en-US');
const pct = (x: number) => `${Math.round(x * 100)}%`;
const join = (xs: (string | number)[]) => xs.join(' · ');

/** The levels the tables read him at. */
const LEVELS = [30, 60, 90];
const ACT = ['I', 'II', 'III', 'IV', 'V'];

const TYPE: Record<MercType, Line> = Object.fromEntries(MERC_TYPES.map((t) => [t, game(MERC_TYPE_NAMES[t], MERC_TYPE_NAMES[t])])) as Record<MercType, Line>;

/** Every skill and passive by id: its name and its page, for the picks. */
function skillIndex(d: WikiData) {
  const index = new Map<string, { name: Line; href: string; evolved: boolean }>();
  for (const c of d.classes) {
    for (const s of c.skills)
      if (!index.has(s.id)) index.set(s.id, { name: { en: s.name.en, ko: s.name.ko ?? s.name.en }, href: `@wiki/skills/${c.id}/${s.slug}/`, evolved: s.evolved });
    for (const p of c.passives)
      if (!index.has(p.id)) index.set(p.id, { name: { en: p.name.en, ko: p.name.ko ?? p.name.en }, href: `@wiki/skills/${c.id}/${p.slug}/`, evolved: false });
  }
  return index;
}

/** A row's level of an aura or a passive pick his kind bears rather than rolls (the Desert Mercenary's aura, Iron Skin). */
function bornLevel(type: MercType, id: string, level: number): number | null {
  const stats = mercStats(type, level);
  if (type === 'desert' && (DESERT_AURAS as readonly string[]).includes(id)) return desertAura({ picks: [id], stats })?.level ?? null;
  if (id === 'ironSkin') {
    const stun = stats.skills.find((s) => s.id === 'stun');
    // literal: src/game/mercs/barbarian.ts IRON_SKIN_MAX (5), Iron Skin's maximum here: a passive's.
    return stun && level >= REQ_LEVELS.ironSkin ? gameLevel(stun.d2Level, 5) : null;
  }
  // The Frost Grump's Cyclone Armor, on his body, by Arctic Blast's curve (mercs/frostGrump.ts resist).
  if (id === 'cycloneArmor') return mercPicks(type, ['arcticBlast'], stats)[0]?.level ?? null;
  return null;
}

/** A type's pool as a table: each pick in the order his AI rolls them, its level and Chance at LEVELS. */
function poolTable(type: MercType, skills: ReturnType<typeof skillIndex>): Table {
  const rolled = mercPicks(type, MERC_POOL[type], mercStats(type, LEVELS[0]));
  const order = [...rolled.map((p) => p.id as string), ...MERC_POOL[type].filter((id) => !rolled.some((p) => p.id === id))];
  return {
    head: [
      line('Pick', '선택 기술'),
      line('Opens at level', '열리는 레벨'),
      line(`His level of it at ${LEVELS.join(', ')}`, `${LEVELS.join(', ')}레벨에서 기술 레벨`),
      line(`Chance each attack at ${LEVELS.join(', ')}`, `${LEVELS.join(', ')}레벨에서 공격마다 확률`),
    ],
    rows: order.map((id) => {
      const s = skills.get(id);
      const name: Line = s ? { en: `<a href="${s.href}">${s.name.en}</a>`, ko: `<a href="${s.href}">${s.name.ko}</a>` } : line(id, id);
      const opens = Math.max(HIRE_LEVEL[type], (REQ_LEVELS as Record<string, number>)[id] ?? 1);
      // An aura he bears, or Iron Skin or Cyclone Armor on his body: never rolled, always on while it's open.
      if (kindOf(type)!.skills[id]?.always || id === 'ironSkin' || id === 'cycloneArmor') {
        const levels = LEVELS.map((l) => bornLevel(type, id, l) ?? '-');
        return [name, String(opens), join(levels), line('Always on', '항상 켜짐')];
      }
      const at = LEVELS.map((l) => mercPicks(type, [id], mercStats(type, l))[0]);
      const chances = at.map((p) => (!p ? '-' : p.chance >= 100 ? '100%' : `${p.chance}%`));
      return [name, String(opens), join(at.map((p) => p?.level ?? '-')), join(chances)];
    }),
  };
}

function sections(d: WikiData): Section[] {
  const skills = skillIndex(d);
  const sk = (id: string): Line => skills.get(id)?.name ?? line(id, id);
  const kashya = ko('Kashya');
  const akara = ko('Akara');
  const charsi = ko('Charsi');
  const rogue = TYPE.rogue;
  const desert = TYPE.desert;
  const wolf = TYPE.ironWolf;
  const barb = TYPE.barbarian;
  const grump = TYPE.frostGrump;
  const eventHire = game(EVENT_HIRE, '크리스마스 한정, 1월 1일까지');
  // His regeneration as his body has it (merc.ts setMercLevel: monstats DamageRegen), a share of his life a second.
  const regen = (type: MercType) => {
    const body = mercPlayer(type, LEVELS[0], TEMPLATE[type], {}, MERC_LIFE.nightmare);
    return `${((body.regen / body.maxLife) * 100).toFixed(1)}%`;
  };
  const reachesEvery = (type: MercType, id: string) => {
    for (let l = HIRE_LEVEL[type]; l <= MAX_MERC_LEVEL; l++) if ((mercPicks(type, [id], mercStats(type, l))[0]?.chance ?? 0) >= 100) return l;
    return null;
  };
  const jabEvery = reachesEvery('desert', 'jab');
  // The Rogue's Fire Arrow at 100% or more: from where her rows reach it to the level before the next row drops it.
  const arrowAt = (l: number) => mercPicks('rogue', ['fireArrow'], mercStats('rogue', l))[0]?.chance ?? 0;
  const arrowFrom = reachesEvery('rogue', 'fireArrow')!;
  let arrowTo = arrowFrom;
  while (arrowTo < MAX_MERC_LEVEL && arrowAt(arrowTo + 1) >= 100) arrowTo++;
  const arrowAfter = arrowAt(arrowTo + 1);
  // Charsi's three wares for him: the same maximum each (meta.ts POWER_UPS).
  const wareRanks = [...new Set((['mercLife', 'mercResist', 'mercDefense'] as const).map((id) => POWER_UPS[id].maxRank))];
  const healing = affixOf('healing')!;
  const yoursFree = game(`${MERC_TYPE_NAMES.rogue} · yours · free`, `${MERC_TYPE_NAMES.rogue} · yours · free`);
  // Plain fighters of the kinds that go for him (enemies.ts GOES_FOR_MERC): melee and ranged ones, by their game names.
  const plainNames = ['Fallen', 'Zombie', 'Goatman', 'Quill Rat'].map((n) => game(n, n));
  const plain = { en: 'Fallen, Zombies, Goatmen, Quill Rats', ko: plainNames.map((l) => l.ko).join(', ') };
  const lifeAfterKill = game('Life after each Kill', '처치 시 생명력');
  const paladinPlus = game('+2 to Paladin Skill Levels', '+2 성기사 기술 레벨');
  const jabFirst = mercPicks('desert', ['jab'], mercStats('desert', HIRE_LEVEL.desert))[0]!.chance;
  // Prayer's first level past 1: below it the knob keeps him at level 1, from his hire (HOR-3973).
  const prayerUp = (() => {
    for (let l = HIRE_LEVEL.desert; l <= MAX_MERC_LEVEL; l++) if ((bornLevel('desert', 'prayer', l) ?? 0) > 1) return l;
    return null;
  })();
  const capLevel = (() => {
    const top = resurrectPrice(MAX_MERC_LEVEL);
    for (let l = 1; l <= MAX_MERC_LEVEL; l++) if (resurrectPrice(l) === top) return l;
    return MAX_MERC_LEVEL;
  })();
  const cap = resistCap({}, 'fire');
  const climb30 = tierDamageClimb(30);
  const evolutions = MERC_TYPES.flatMap((t) => MERC_POOL[t]).filter((id) => skills.get(id)?.evolved);
  const evoNames = evolutions.map(sk);
  const azure = game('Azurewrath', 'Azurewrath');
  // The portrait's own line (mercPortrait.ts portraitState), for an Iron Wolf.
  const joins = game(`Joins at level ${HIRE_LEVEL.ironWolf}`, `레벨 ${HIRE_LEVEL.ironWolf}에 합류`);
  const fallen = game('Fallen: back on his feet soon', '쓰러짐: 곧 다시 일어납니다');
  const nextRun = game('Fallen: back in your next run', '쓰러짐: 다음 판에 돌아옵니다');
  const strikingIds = ['sanctuary', 'holyFire', 'holyFreeze', 'holyShock', 'conviction'];
  const striking = { en: strikingIds.map((id) => sk(id).en).join(', '), ko: strikingIds.map((id) => sk(id).ko).join(', ') };
  const typeRows = (fn: (type: MercType) => (Line | string | number)[]) => MERC_TYPES.map((t) => [TYPE[t], ...fn(t)]);
  return [
    {
      id: 'hiring',
      title: line('Hiring at Kashya', '카샤에게서 고용'),
      intro: line(
        `A mercenary is Diablo II’s hireling: he fights at your side in a run, monsters attack him, and he can fall. You hire him from Kashya in the camp (<a href="@wiki/camp/">The camp</a>).`,
        `용병은 디아블로 II의 고용병입니다. 판에서 곁에서 싸우며, 괴물에게 공격받고, 쓰러질 수 있습니다. 야영지의 ${kashya}에게서 고용합니다(<a href="@wiki/camp/">야영지</a>).`,
      ),
      tables: [
        {
          head: [
            line('Type', '종류'),
            line('Sent by', '보낸 사람'),
            line('Open once a hero reaches', '열리는 시점'),
            line('Hire price', '고용 가격'),
            line('Joins at level', '합류 레벨'),
            line('Starts with', '처음 기술'),
          ],
          rows: typeRows((t) => [
            SENT_BY[t] ? game(SENT_BY[t]!, SENT_BY[t]!) : game('Kashya', kashya),
            EVENT_ONLY.has(t) ? eventHire : OPENS_IN[t] === 1 ? line('From the start', '처음부터') : line(`Act ${ACT[OPENS_IN[t] - 1]}`, `${OPENS_IN[t]}막`),
            line(`<b>${n(HIRE_PRICE[t])}</b> gold`, `<b>${n(HIRE_PRICE[t])}</b> 골드`),
            String(HIRE_LEVEL[t]),
            { en: TEMPLATE[t].map((id) => sk(id).en).join(', '), ko: TEMPLATE[t].map((id) => sk(id).ko).join(', ') },
          ]),
        },
      ],
      rules: [
        line(
          `Click Kashya for her menu: Hire, Resurrect while your mercenary is dead (his name and price under it), and Cancel.`,
          `${josa(kashya, '을', '를')} 클릭하면 메뉴가 열립니다. 고용, 용병이 죽어 있는 동안의 부활(이름과 가격 표시), 취소입니다.`,
        ),
        line(
          `Hire lists a new one of each type open, under one of Diablo II’s names for his type, rolled anew after each of your class’s runs. His line says his type, the level he’d fight at and his price.`,
          `고용을 누르면 열린 종류마다 새 용병이 디아블로 II의 그 종류 이름 중 하나로 나오며, 이름은 직업의 판이 끝날 때마다 새로 정해집니다. 줄에는 종류, 싸울 레벨, 가격이 나옵니다.`,
        ),
        line(
          `A type opens for the whole save the first time any hero reaches its act. Greiz’s, Asheara’s and Qual-Kehk’s men say who sent them, as Diablo II’s captains hire their own.`,
          `종류는 어느 영웅이든 그 막에 처음 도착하면 저장 데이터 전체에 열립니다. 그레이즈, 아셰라, 퀄케크의 용병은 디아블로 II의 대장들이 자기 용병을 고용하듯 누가 보냈는지 알려 줍니다.`,
        ),
        // literal: src/game/hire.ts HIRE_PRICE and resurrectPrice, a tenth of hireling.txt's Gold and of D2's formula.
        line(
          `Prices are a tenth of Diablo II’s, as gold comes here at about a tenth of its pace. They are paid once, from your banked gold.`,
          `가격은 디아블로 II의 10분의 1입니다. 이 게임에서는 골드가 대략 10분의 1 속도로 모이기 때문입니다. 보관한 골드로 한 번만 냅니다.`,
        ),
        line(
          `Once Blood Raven falls to a class that has never hired a ${rogue.en}, its first ${rogue.en} is free, Diablo II’s reward for the Sisters’ Burial Grounds. A banner says so as she falls.`,
          `${rogue.ko}을 한 번도 고용하지 않은 직업이 핏빛 큰까마귀를 쓰러뜨리면 첫 ${josa(rogue.ko, '이', '가')} 무료입니다. 자매들의 매장지에 대한 디아블로 II의 보상입니다. 쓰러뜨릴 때 알림이 나옵니다.`,
        ),
        line(
          `One mercenary fights for a class at a time. Hiring another type sends the one fighting to wait with Kashya, his name, picks and gear kept. One waiting comes first in her list (“${yoursFree.en}”): taking him back costs nothing.`,
          `한 직업에는 한 번에 용병 하나만 싸웁니다. 다른 종류를 고용하면 싸우던 용병은 이름, 선택 기술, 장비를 그대로 지닌 채 ${kashya}에게서 기다립니다. 기다리는 용병은 목록 맨 위에 나오며(“${yoursFree.ko}”), 다시 데려오는 데 비용이 없습니다.`,
        ),
        line(
          `A class keeps one of each type. A new hire of a type you keep replaces him, so it takes a second click. He hands back what he wore: into your inventory, else your stash tabs (personal, then shared), else it waits on your personal tab until there is room. Unlike Diablo II 1.14, nothing he wore is lost with him.`,
          `직업마다 종류별로 하나씩 남습니다. 이미 있는 종류를 새로 고용하면 그 용병을 대신하므로 두 번 눌러야 합니다. 그는 입던 장비를 돌려줍니다. 인벤토리로, 없으면 보관함 탭(개인, 그다음 공유)으로, 그래도 없으면 자리가 날 때까지 개인 탭에서 기다립니다. 디아블로 II 1.14와 달리 그가 입던 장비는 사라지지 않습니다.`,
        ),
      ],
    },
    {
      id: 'level',
      title: line('His level and numbers', '레벨과 수치'),
      rules: [
        line(
          `His level is your hero’s, up to Diablo II’s <b>${MAX_MERC_LEVEL}</b>. He has no experience of his own.`,
          `용병의 레벨은 영웅의 레벨과 같으며, 디아블로 II의 <b>${MAX_MERC_LEVEL}</b>까지입니다. 자기 경험치는 없습니다.`,
        ),
        line(
          `Below his type’s hire level he isn’t in the run. He walks in at your side as you reach it.`,
          `영웅이 그 종류의 합류 레벨보다 낮으면 용병은 판에 없습니다. 그 레벨에 도달하면 곁으로 걸어 들어옵니다.`,
        ),
        line(
          `His life, Defense, Strength, Dexterity, damage and resistances are Diablo II’s hireling table’s at his level. One set of numbers serves every difficulty, as in Diablo II: Resurrected.`,
          `생명력, 방어력, 힘, 민첩, 피해, 저항은 그 레벨에서 디아블로 II의 고용병 표 값입니다. 디아블로 II: 레저렉션처럼 모든 난이도에 같은 수치를 씁니다.`,
        ),
        line(
          `Unlike yours, his Defense becomes Damage Reduced, and monsters’ blows always hit him. His resistances take the difficulty’s penalty, and Diablo II’s cap of <b>${cap}%</b>. In a Terror tier too: Terror’s higher caps are your hero’s alone (<a href="@wiki/terror/">Terror tiers</a>).`,
          `영웅과 달리 방어력은 피해 감소가 되며, 괴물의 공격은 항상 적중합니다. 저항에는 난이도 불이익이 적용되고, 디아블로 II의 상한 <b>${cap}%</b>가 있습니다. 공포 영역 단계에서도 같습니다. 공포 영역의 더 높은 상한은 영웅에게만 적용됩니다(<a href="@wiki/terror/">공포 영역 단계</a>).`,
        ),
        line(
          `His Strength adds to his blows by his weapon’s share, his Dexterity to his bow’s, as yours do.`,
          `힘은 무기의 비율만큼 공격에, 민첩은 활 공격에 더해지며, 영웅과 같습니다.`,
        ),
        line(
          `An ethereal weapon raises his blows as in Diablo II: his own damage and the weapon’s, its base half again and raised by its own Enhanced Damage, so an ethereal Infinity hits about 40% harder than the same Infinity on a normal base.`,
          `무형 무기는 디아블로 II처럼 용병의 공격을 올립니다. 용병 자신의 피해에 무기의 피해가 더해지고, 무기의 기본 피해가 1.5배가 된 뒤 무기 자체의 피해 증가가 적용되므로, 무형 무한은 같은 무한을 일반 기본 아이템에 둔 것보다 약 40% 더 강하게 칩니다.`,
        ),
        line(
          `His skills are the classes’ own, cast at the level Diablo II’s table gives him, read onto this game’s levels as gear’s chances to cast and charges are.`,
          `용병의 기술은 각 직업의 기술이며, 디아블로 II 표가 주는 레벨로 시전하고, 장비의 시전 확률과 충전 기술처럼 이 게임의 레벨로 환산됩니다.`,
        ),
        line(
          `His damage is the same on every difficulty and Terror tier for his level and gear: unlike his life, the tiers don’t raise it.`,
          `피해는 레벨과 장비가 같으면 모든 난이도와 공포 영역 단계에서 같습니다. 생명력과 달리 단계가 피해를 올리지 않습니다.`,
        ),
      ],
      tables: [
        {
          head: [
            line('Type', '종류'),
            line(`Life at ${LEVELS.join(', ')}, from Nightmare`, `악몽부터 ${LEVELS.join(', ')}레벨 생명력`),
            line(`Damage Reduced at ${LEVELS.join(', ')}`, `${LEVELS.join(', ')}레벨 피해 감소`),
            line(`Resistances at ${LEVELS.join(', ')}, before the penalty`, `불이익 전 ${LEVELS.join(', ')}레벨 저항`),
            line('Life regained a second', '초당 생명력 회복'),
          ],
          rows: typeRows((t) => {
            const bodies = LEVELS.map((l) => mercPlayer(t, l, TEMPLATE[t], {}, MERC_LIFE.nightmare));
            return [
              join(bodies.map((p) => n(Math.round(p.maxLife)))),
              join(bodies.map((p) => `${Math.round(p.damageReduced ?? 0)}%`)),
              join(LEVELS.map((l) => mercStats(t, l).resist)),
              regen(t),
            ];
          }),
        },
      ],
    },
    {
      id: 'life',
      title: line('His life and healing', '생명력과 회복'),
      rules: [
        line(
          `On Normal he has <b>${pct(MERC_LIFE.normal)}</b> of the life above, and all of it from Nightmare on.`,
          `보통에서는 위 생명력의 <b>${pct(MERC_LIFE.normal)}</b>이고, 악몽부터는 전부입니다.`,
        ),
        line(
          `In a Terror tier his life grows with how much harder the tier’s monsters hit than tier 1’s, so they take as many blows to kill him: <b>${climb30.toFixed(1)}×</b> at tier 30.`,
          `공포 영역 단계에서는 단계의 괴물이 1단계보다 세게 치는 만큼 생명력이 늘어나, 그를 쓰러뜨리는 데 같은 횟수의 공격이 필요합니다. 30단계에서 <b>${climb30.toFixed(1)}배</b>입니다.`,
        ),
        line(`He regains life on his own (the table above), as Diablo II’s hirelings do.`, `디아블로 II의 고용병처럼 스스로 생명력을 회복합니다(위 표).`),
        line(
          `Every healing potion you drink heals him too while he stands, <b>${HIRELING_POTION_LIFE}×</b> its Diablo II points at his life’s scale, as Diablo II’s hirelings drink, and never a smaller share of his life than it healed of yours. A Full Rejuvenation Potion heals all his life. An Antidote, Thawing or mana potion heals him nothing.`,
          `영웅이 마시는 모든 치유 물약은 용병이 서 있는 동안 디아블로 II의 고용병처럼 그 디아블로 II 수치의 <b>${HIRELING_POTION_LIFE}배</b>만큼 용병의 생명력 척도로 회복시키며, 영웅에게 회복시킨 비율보다 적게 회복시키지는 않습니다. 완전 회복 물약은 생명력을 모두 채웁니다. 해독 물약, 해동 물약, 마나 물약은 용병을 회복시키지 않습니다.`,
        ),
        line(
          `A Terror tier’s ${healing.name} affix cuts his healing from potions as it cuts yours.`,
          `공포 영역 단계의 ${game(healing.name, healing.name).ko} 속성은 영웅처럼 용병의 물약 회복도 줄입니다.`,
        ),
        line(
          `He starts each act at full life, coming through the portal at your side. A fallen one gets up again on his own (Death and resurrection, below).`,
          `막이 시작될 때마다 생명력이 가득 찬 채 차원문을 지나 곁에 옵니다. 쓰러진 용병은 스스로 다시 일어납니다(아래 죽음과 부활).`,
        ),
        line(
          `Charsi sells wares for him, account-wide, up to <b>${wareRanks.join(', ')}</b> ranks each, then ranks past the maximum: <b>+${CHARSI_MERC_LIFE}%</b> of his own life, <b>+${CHARSI_MERC_RESIST}</b> to each resistance and <b>+${CHARSI_MERC_DEFENSE}%</b> of his own Defense a rank.`,
          `${josa(charsi, '은', '는')} 용병을 위한 상품을 계정 전체에 팝니다. 각각 최대 <b>${wareRanks.join(', ')}</b>단계이며, 그 뒤로도 최대를 넘는 단계가 있습니다. 단계마다 용병 자신의 생명력 <b>+${CHARSI_MERC_LIFE}%</b>, 각 저항 <b>+${CHARSI_MERC_RESIST}</b>, 용병 자신의 방어력 <b>+${CHARSI_MERC_DEFENSE}%</b>입니다.`,
        ),
        line(
          `They go on his own numbers, before his gear’s, so his regeneration grows with his life. A rank bought at Baal’s wares goes on him at once.`,
          `이 효과는 장비보다 먼저 용병 자신의 수치에 적용되므로, 회복량도 생명력과 함께 늘어납니다. 바알 이후 상점에서 산 단계는 바로 적용됩니다.`,
        ),
      ],
    },
    {
      id: 'picks',
      title: line('His picks', '선택 기술'),
      rules: [
        line(
          `He fights with two picks from his type’s pool, never the same one twice and at most one aura. A new hire has his type’s Diablo II 1.14 picks.`,
          `용병은 그 종류의 목록에서 고른 두 기술로 싸웁니다. 같은 기술을 두 번 고를 수 없고, 오라는 하나까지입니다. 새로 고용한 용병은 그 종류의 디아블로 II 1.14 기술을 가집니다.`,
        ),
        line(
          `You change his picks freely from his panel in the camp. In a run they are fixed.`,
          `야영지에서 용병 창으로 선택 기술을 자유롭게 바꿉니다. 판 도중에는 바꿀 수 없습니다.`,
        ),
        line(
          `A pick opens at its Diablo II required level. Until he reaches it, he passes it by.`,
          `선택 기술은 디아블로 II의 요구 레벨에 열립니다. 그 레벨이 되기 전에는 쓰지 않습니다.`,
        ),
        line(
          `Each attack, Diablo II’s AI rolls his picks in the tables’ order, each at its Chance; the first that comes up is what he does, else his plain attack. He has no mana: the Chance stands in for it.`,
          `공격할 때마다 디아블로 II의 AI가 표의 순서대로 선택 기술의 확률을 굴립니다. 먼저 나온 것을 쓰고, 아무것도 나오지 않으면 기본 공격을 합니다. 마나는 없으며, 확률이 그 역할을 합니다.`,
        ),
        line(
          `A pick at 100% that doesn’t last takes every attack, so the other never comes up. The ${rogue.en}’s arrows are at 100% from level <b>${arrowFrom}</b> to <b>${arrowTo}</b> (Diablo II’s table gives them more there), then <b>${arrowAfter}%</b>: with two arrows as her picks, she shoots only one of them at those levels. An aura is never rolled.`,
          `지속되지 않는 100% 기술은 모든 공격을 차지하므로, 다른 기술은 나오지 않습니다. ${rogue.ko}의 화살은 <b>${arrowFrom}</b>~<b>${arrowTo}</b>레벨에서 100%이고(디아블로 II 표가 그보다 높은 확률을 줍니다), 그 뒤로는 <b>${arrowAfter}%</b>입니다. 화살 두 개를 고르면 그 레벨에서는 그중 하나만 쏩니다. 오라는 굴리지 않습니다.`,
        ),
        line(`A pick that lasts (a curse, a buff, an armor) is cast again only once it has run out.`, `지속되는 기술(저주, 강화, 방어구)은 효과가 끝난 뒤에만 다시 시전합니다.`),
        line(
          `His gear’s +to All Skills raises every pick, as Diablo II adds a hireling’s item +skills. A class’s +skills (“${paladinPlus.en}”) stay yours alone.`,
          `장비의 모든 기술 +는 디아블로 II처럼 모든 선택 기술을 올립니다. 직업 기술 +(“${paladinPlus.ko}”)는 영웅에게만 적용됩니다.`,
        ),
        line(
          `${evoNames
            .slice(0, -1)
            .map((l) => l.en)
            .join(', ')} and ${evoNames.at(-1)!.en} are evolutions here, with one level.`,
          `${josa(evoNames.map((l) => l.ko).join(', '), '은', '는')} 이 게임에서 진화 기술이며, 레벨이 1뿐입니다.`,
        ),
        line(
          `His panel’s hover says what a pick does from him where that isn’t your skill’s text: a share of it, on him rather than you, or only near him.`,
          `용병 창에서 마우스를 올리면, 영웅의 기술 설명과 다른 경우 그 기술이 용병에게서 무엇을 하는지 알려 줍니다. 일부만 적용되거나, 영웅이 아니라 용병에게 적용되거나, 용병 근처에서만 적용되는 경우입니다.`,
        ),
      ],
    },
    {
      id: 'rogue',
      title: rogue,
      rules: [
        line(
          `Kashya’s archer hangs back behind you and shoots, at the act boss while he is within her range, else at the nearest monster her shot can hurt. She keeps shooting while you walk, and hurries back to her place only once she falls too far behind it.`,
          `${kashya}의 궁수는 뒤에 물러서서 활을 쏩니다. 막 우두머리가 그녀의 사거리 안에 있으면 그를, 아니면 화살이 피해를 줄 수 있는 가장 가까운 괴물을 쏩니다. 영웅이 걷는 동안에도 계속 활을 쏘며, 자기 자리에서 너무 멀어졌을 때만 서둘러 돌아옵니다.`,
        ),
        line(`Her arrows are the Amazon’s own, cast from her at her level.`, `화살은 아마존의 기술이며, 용병에게서 그녀의 레벨로 시전됩니다.`),
        line(
          `Her left hand takes a quiver of Arrows, never Bolts, as yours does: it stays on beside her bow, and its stats count on her as your quiver’s count on you.`,
          `왼손에는 영웅처럼 화살 화살통을 착용하며, 석궁 화살통은 착용하지 않습니다. 활 옆에 그대로 남고, 그 속성은 영웅의 화살통처럼 그녀에게 적용됩니다.`,
        ),
        line(
          `Her ${sk('innerSight').en} lowers the guard of the monsters round her, as far as the Amazon’s own reaches (Diablo II’s radius), at <b>${pct(SIGHT_SHARE)}</b> of the Amazon’s strength, and Diablo II’s mark shows over each monster it holds. It lasts a while on them, and she can cast it again on any shot, as in Diablo II, so the monsters that come up after it take it too.`,
          `${sk('innerSight').ko}는 아마존의 것과 같은 거리(디아블로 II의 범위)까지 주위 괴물의 방어를 낮추며, 아마존 기술의 <b>${pct(SIGHT_SHARE)}</b> 세기이며, 걸린 괴물마다 머리 위에 디아블로 II의 표시가 나타납니다. 괴물에게 한동안 지속되며, 디아블로 II처럼 어느 화살에서든 다시 시전할 수 있어 나중에 다가온 괴물도 걸립니다.`,
        ),
      ],
      tables: [poolTable('rogue', skills)],
    },
    {
      id: 'desert',
      title: desert,
      rules: [
        line(
          `Greiz’s spearman fights in melee: he takes on what comes near you, and while you hold your ground he goes for the nearest monster close by.`,
          `그레이즈의 창병은 근접전을 합니다. 영웅에게 다가오는 괴물과 싸우며, 영웅이 한자리에 서 있으면 근처의 가장 가까운 괴물에게 갑니다.`,
        ),
        line(
          `${sk('jab').en} is the Amazon’s, at <b>${jabFirst}%</b> as he joins and every attack from level <b>${jabEvery}</b>.`,
          `${josa(sk('jab').ko, '은', '는')} 아마존의 기술이며, 합류할 때 <b>${jabFirst}%</b>, <b>${jabEvery}</b>레벨부터는 모든 공격입니다.`,
        ),
        line(
          `His aura is always on while he stands, never rolled. It lifts you and your summons only while they are within its Diablo II radius of him.`,
          `오라는 서 있는 동안 항상 켜져 있으며 굴리지 않습니다. 영웅과 소환수가 그에게서 디아블로 II의 오라 범위 안에 있을 때만 강화합니다.`,
        ),
        line(
          `Your summons in its radius take it as you do, as in Diablo II: ${sk('defiance').en} makes the blows they take hurt less, ${sk('prayer').en} heals them, ${sk('thorns').en} strikes back at what hits them, and a ${sk('fanaticism').en} from his gear quickens their attacks. ${sk('might').en}’s damage reaches them through yours: what a summon deals grows with your damage.`,
          `그의 오라 범위 안의 소환수도 디아블로 II처럼 영웅과 똑같이 오라를 받습니다. ${josa(sk('defiance').ko, '은', '는')} 소환수가 받는 공격의 피해를 줄이고, ${josa(sk('prayer').ko, '은', '는')} 소환수를 회복시키며, ${josa(sk('thorns').ko, '은', '는')} 소환수를 친 괴물에게 피해를 되돌리고, 그의 장비의 ${josa(sk('fanaticism').ko, '은', '는')} 소환수의 공격을 빠르게 합니다. ${sk('might').ko}의 피해는 영웅을 통해 소환수에 닿습니다. 소환수의 피해는 영웅의 피해와 함께 커집니다.`,
        ),
        line(
          `${sk('holyFreeze').en} slows and strikes the monsters round him, as far as a Paladin’s own of its level reaches (Diablo II’s radius), and adds no cold to your attacks. Its slow, as any chill’s, skips a cold immune and one Diablo II spares from cold (neither slowed nor struck), and holds less on one that resists cold.`,
          `${josa(sk('holyFreeze').ko, '은', '는')} 같은 레벨의 성기사 오라가 닿는 거리(디아블로 II의 범위)까지 주위 괴물을 느리게 하고 공격하며, 영웅의 공격에 냉기를 더하지 않습니다. 다른 냉기 효과처럼 냉기 면역 괴물과 디아블로 II가 냉기에서 면하는 괴물은 느려지지도 공격받지도 않으며, 냉기 저항이 있는 괴물은 덜 오래 느려집니다.`,
        ),
        line(
          `His aura doesn’t stack with yours or your gear’s: of one aura, the highest level counts. It goes as he falls.`,
          `오라는 영웅이나 장비의 오라와 겹치지 않습니다. 같은 오라는 가장 높은 레벨만 적용됩니다. 그가 쓰러지면 사라집니다.`,
        ),
        line(
          `${sk('prayer').en} stands <b>${-AURA_OFFSET.prayer}</b> levels below the others, but never below level 1: he bears it from his hire, at level 1 until he reaches level <b>${prayerUp}</b>.`,
          `${josa(sk('prayer').ko, '은', '는')} 다른 오라보다 <b>${-AURA_OFFSET.prayer}</b>레벨 낮지만 1레벨 아래로는 내려가지 않습니다. 고용한 때부터 적용되며, 용병이 <b>${prayerUp}</b>레벨이 될 때까지는 1레벨입니다.`,
        ),
      ],
      tables: [poolTable('desert', skills)],
    },
    {
      id: 'iron-wolf',
      title: wolf,
      rules: [
        line(
          `Asheara’s man is a caster in every element. He hangs back behind you, and walks up to his monster for his sword’s swing, or into the reach of ${sk('inferno').en} and ${sk('staticField').en}.`,
          `아셰라의 용병은 모든 원소를 쓰는 시전자입니다. 뒤에 물러서 있다가, 검을 휘두르거나 ${josa(sk('inferno').ko, '과', '와')} ${sk('staticField').ko}의 범위에 들기 위해 괴물에게 다가갑니다.`,
        ),
        line(
          `His spells are the Sorceress’s own, cast from him at his level. He casts at his Faster Cast Rate.`,
          `주문은 원소술사의 기술이며, 그에게서 그의 레벨로 시전됩니다. 시전 속도 증가가 적용됩니다.`,
        ),
        line(
          `His ${sk('staticField').en} takes its share of an elite’s or a boss’s life as of any monster’s, as Diablo II’s does, where the Sorceress’s own takes a third of it from them. In Hell and Terror it never takes a monster below half its life.`,
          `${josa(sk('staticField').ko, '은', '는')} 디아블로 II처럼 정예와 우두머리에게서도 다른 괴물과 같은 비율의 생명력을 빼앗습니다. 원소술사의 것은 그들에게서 그 삼분의 일만 빼앗습니다. 지옥과 공포에서는 괴물의 생명력을 절반 아래로 내리지 않습니다.`,
        ),
        line(
          `His ${sk('enchant').en} goes on you: fire on every attack you make, not your spells, at <b>${pct(ENCHANT_SHARE)}</b> of Diablo II’s, for Diablo II’s length, cast again as it runs out.`,
          `${josa(sk('enchant').ko, '은', '는')} 영웅에게 걸립니다. 주문이 아닌 모든 공격에 디아블로 II의 <b>${pct(ENCHANT_SHARE)}</b>만큼 화염 피해를 더하며, 디아블로 II의 지속 시간 동안 유지되고 끝나면 다시 시전합니다.`,
        ),
        line(
          `His ${sk('frozenArmor').en} and ${sk('chillingArmor').en} armor him, not you.`,
          `${josa(sk('frozenArmor').ko, '과', '와')} ${josa(sk('chillingArmor').ko, '은', '는')} 영웅이 아니라 그에게 걸립니다.`,
        ),
        line(
          `His shield never blocks: no Diablo II hireling blocks. It gives its Defense and resistances alone.`,
          `방패는 막지 않습니다. 디아블로 II의 고용병은 막기를 하지 않습니다. 방어력과 저항만 줍니다.`,
        ),
      ],
      tables: [poolTable('ironWolf', skills)],
    },
    {
      id: 'barbarian',
      title: barb,
      rules: [
        line(
          `Qual-Kehk’s man is a melee fighter, the fastest of them all to regain his life (the table above). He keeps at your side and steps in to swing.`,
          `퀄케크의 용병은 용병 중 생명력을 가장 빨리 회복하는 근접 전사입니다(위 표). 곁에 붙어 있다가 다가가 휘두릅니다.`,
        ),
        line(
          `${sk('bash').en}, ${sk('stun').en} and ${sk('frenzy').en} land through his own swing. ${sk('bash').en} knocks back, and ${sk('stun').en} holds what it strikes.`,
          `${sk('bash').ko}, ${sk('stun').ko}, ${josa(sk('frenzy').ko, '은', '는')} 그의 휘두르기로 들어갑니다. ${josa(sk('bash').ko, '은', '는')} 밀쳐 내고, ${josa(sk('stun').ko, '은', '는')} 맞은 괴물을 붙잡아 둡니다.`,
        ),
        // literal: src/game/mercs/barbarian.ts haste (0.1 a stack), his swings' quickening.
        line(
          `With ${sk('frenzy').en} as a pick he wields a sword in each hand and swings both. Each hit adds a stack, up to <b>${FRENZY_STACKS.max}</b>, and each stack quickens his swings a tenth. They last <b>${FRENZY_STACKS.time}</b> seconds from his last hit, then all go.`,
          `${josa(sk('frenzy').ko, '을', '를')} 고르면 양손에 검을 들고 둘 다 휘두릅니다. 맞힐 때마다 최대 <b>${FRENZY_STACKS.max}</b>번까지 쌓이며, 쌓일 때마다 휘두르기가 10분의 1씩 빨라집니다. 마지막으로 맞힌 뒤 <b>${FRENZY_STACKS.time}</b>초가 지나면 모두 사라집니다.`,
        ),
        line(
          `His ${sk('battleCry').en} makes the monsters round him take more damage, at <b>${pct(BATTLE_CRY_SHARE)}</b> of the Barbarian’s. His ${sk('taunt').en} calls the toughest monster near him out to him: it comes at him, hits softer, and goes for him even with you nearer.`,
          `${josa(sk('battleCry').ko, '은', '는')} 주위 괴물이 받는 피해를 늘리며, 야만용사 기술의 <b>${pct(BATTLE_CRY_SHARE)}</b>입니다. ${josa(sk('taunt').ko, '은', '는')} 근처에서 가장 강한 괴물을 불러냅니다. 그 괴물은 그에게 오고, 약하게 치며, 영웅이 더 가까워도 그를 노립니다.`,
        ),
        line(
          `${sk('ironSkin').en} is no cast: while it is a pick, it adds to his own Damage Reduced, not yours.`,
          `${josa(sk('ironSkin').ko, '은', '는')} 시전하지 않습니다. 선택 기술인 동안 영웅이 아니라 그의 피해 감소를 늘립니다.`,
        ),
      ],
      tables: [poolTable('barbarian', skills)],
    },
    {
      id: 'frost-grump',
      title: grump,
      rules: [
        line(
          `Ours, not Diablo II’s: a grumpy cold brawler for Christmas, Diablo II’s Frozen Horror in green. Kashya hires him only while the Christmas event runs, until 1 January; once hired he is your class’s for good, and you can take him back free after it.`,
          `디아블로 II가 아닌 이 게임의 용병입니다. 크리스마스를 위한 심술궂은 냉기 싸움꾼으로, 디아블로 II의 얼어붙은 공포를 초록빛으로 칠했습니다. ${josa(kashya, '은', '는')} 크리스마스 이벤트 동안, 1월 1일까지만 그를 고용해 줍니다. 한 번 고용하면 그 직업의 용병으로 계속 남으며, 이벤트가 끝난 뒤에도 무료로 다시 데려올 수 있습니다.`,
        ),
        line(
          `He fights in melee with a Druid’s body, wielding axes, maces and clubs, never a shield; he wears any helm or a Druid’s pelt. His own cold resistance is <b>${OWN_COLD}</b> above the others.`,
          `드루이드의 몸으로 근접전을 벌이며 도끼, 철퇴, 곤봉을 쓰고 방패는 쓰지 않습니다. 투구나 드루이드의 가죽 투구를 씁니다. 그의 냉기 저항은 다른 저항보다 <b>${OWN_COLD}</b> 높습니다.`,
        ),
        line(
          `${sk('arcticBlast').en} is the Druid’s spell, breathed from him. ${sk('maul').en} charges his blows: each adds <b>${pct(MAUL_CHARGE)}</b> to the next, up to <b>${MAUL_MOST}</b>, and full charges freeze the monster he strikes.`,
          `${josa(sk('arcticBlast').ko, '은', '는')} 그가 내뿜는 드루이드의 주문입니다. ${josa(sk('maul').ko, '은', '는')} 일격을 충전합니다. 일격마다 다음 일격에 <b>${pct(MAUL_CHARGE)}</b>씩, 최대 <b>${MAUL_MOST}</b>번까지 더하며, 충전이 가득 차면 맞은 괴물을 빙결시킵니다.`,
        ),
        // literal: src/game/mercs/frostGrump.ts SHOCK_EVERY is 3, "every third".
        line(
          `With ${sk('shockWave').en} he Mauls, and every third blow stomps out a shock wave that strikes and freezes everything within <b>${SHOCK_RADIUS}</b>.`,
          `${josa(sk('shockWave').ko, '을', '를')} 고르면 ${sk('maul').ko}를 쓰며, 세 번째 일격마다 충격파를 일으켜 <b>${SHOCK_RADIUS}</b> 안의 모든 것을 타격하고 빙결시킵니다.`,
        ),
        // His Heart of Wolverine at his level 45 and 78 rows' Maul levels (frostGrump.ts wolverineBoon).
        line(
          `${sk('heartOfWolverine').en} is no cast and opens at his level <b>${REQ_LEVELS.heartOfWolverine}</b>: while he stands, your weapon blows and your summons’ physical hits deal <b>+${grumpWolverine(1).damage}%</b> damage at his level 45 and <b>+${grumpWolverine(2).damage}%</b> at 78, and your blows gain <b>+${grumpWolverine(1).crit}%</b> and <b>+${grumpWolverine(2).crit}%</b> chance of a critical strike. Spells take none, as in Diablo II.`,
          `${josa(sk('heartOfWolverine').ko, '은', '는')} 시전하지 않으며 그의 레벨 <b>${REQ_LEVELS.heartOfWolverine}</b>에 열립니다. 그가 서 있는 동안 당신의 무기 일격과 소환수의 물리 타격이 그의 레벨 45에서 <b>+${grumpWolverine(1).damage}%</b>, 78에서 <b>+${grumpWolverine(2).damage}%</b> 피해를 더 주고, 일격의 치명타 확률이 <b>+${grumpWolverine(1).crit}%</b>, <b>+${grumpWolverine(2).crit}%</b> 오릅니다. 디아블로 II처럼 주문에는 적용되지 않습니다.`,
        ),
        line(
          `${sk('hurricane').en} raises a storm round him, not you, for <b>${STORM_TIME}</b> seconds: it chills and strikes everything within <b>${STORM_RADIUS}</b> with cold. ${sk('cycloneArmor').en} is no cast: while it is a pick, winds round him add up to <b>${CYCLONE_MOST}%</b> to his fire, cold and lightning resistances.`,
          `${josa(sk('hurricane').ko, '은', '는')} 영웅이 아닌 그를 둘러싼 폭풍을 <b>${STORM_TIME}</b>초 동안 일으켜 <b>${STORM_RADIUS}</b> 안의 모든 것에 냉기 피해를 주고 오한을 겁니다. ${josa(sk('cycloneArmor').ko, '은', '는')} 시전하지 않습니다. 선택 기술인 동안 그를 감싼 바람이 그의 화염, 냉기, 번개 저항을 최대 <b>${CYCLONE_MOST}%</b> 높입니다.`,
        ),
        line(
          `He can hold a second one-handed axe, mace or club in his left hand, never a shield. With a weapon in each hand his blows go right, then left, each with its own weapon’s damage and attack properties, as your own two weapons strike.`,
          `왼손에 한손 도끼, 철퇴, 곤봉을 하나 더 들 수 있으며, 방패는 들지 않습니다. 양손에 무기를 들면 일격이 오른손, 왼손 순으로 번갈아 나가고, 영웅의 두 무기처럼 각 손은 자기 무기의 피해와 공격 속성으로 타격합니다.`,
        ),
        line(
          `Diablo II has no portrait for him, so the game makes one from his own art on your machine.`,
          `디아블로 II에는 그의 초상화가 없어서, 게임이 당신의 컴퓨터에서 그의 그림으로 초상화를 만듭니다.`,
        ),
      ],
      tables: [poolTable('frostGrump', skills)],
    },
    {
      id: 'fighting',
      title: line('In a fight', '전투'),
      rules: [
        line(
          `He keeps on your far side from the monsters round you, so you stand between him and them; with few near, behind you.`,
          `주위 괴물의 반대편에 서서 영웅이 그와 괴물 사이에 있게 합니다. 근처에 괴물이 적으면 영웅 뒤에 섭니다.`,
        ),
        line(
          `He fights only near you. Farther, he comes back to you first, and once you leave him off the screen he is at your side at once, as Diablo II’s hireling is.`,
          `영웅 근처에서만 싸웁니다. 멀어지면 먼저 돌아오며, 화면 밖으로 벗어나면 디아블로 II의 고용병처럼 바로 곁에 나타납니다.`,
        ),
        line(
          `Only the plain fighters and the casters whose skills are missiles go for him when he is nearer than you: those that walk up and swing, keep off and shoot, swoop, leap or charge (${plain.en} and the like), and Zakarum priests and Fallen Shamans. Every other monster with a skill of its own (curse-givers, summoners, spiders, breathers and the rest) and every act boss keep to you.`,
          `그가 영웅보다 가까우면 그를 노리는 것은 단순한 전투 괴물과 투사체 기술을 쓰는 시전자뿐입니다. 다가와 휘두르거나, 떨어져서 쏘거나, 덮치거나, 뛰어들거나, 돌진하는 괴물(${plain.ko} 등), 그리고 자카룸 사제와 몰락자 주술사입니다. 그 밖에 자기 기술이 있는 괴물(저주를 거는 괴물, 소환하는 괴물, 거미, 숨을 내뿜는 괴물 등)과 모든 막 우두머리는 영웅을 노립니다.`,
        ),
        line(`A monster missile that meets him strikes him, whoever it was aimed at.`, `괴물의 투사체는 누구를 노렸든 그에게 닿으면 그를 맞힙니다.`),
        line(
          `Your summons stand in as he does: the nearest of you, him and them is the one a monster goes for (see <a href="@wiki/skill-systems/#summons">Skill systems</a>).`,
          `소환수도 그처럼 대신 맞습니다. 괴물은 나, 그, 소환수 중 가장 가까운 대상을 노립니다(<a href="@wiki/skill-systems/#summons">기술 체계</a> 참고).`,
        ),
        line(
          `A blow on him is his alone: his life, his Damage Reduced and resistances. None of what a hit on you brings (afflictions, flinching, your gear’s procs) comes with it.`,
          `그가 맞은 공격은 그의 것입니다. 그의 생명력, 피해 감소, 저항으로 받습니다. 영웅이 맞을 때 생기는 것(상태 이상, 경직, 영웅 장비의 발동)은 없습니다.`,
        ),
        line(
          `His kills drop their experience and loot as yours do, and count for Cain’s quests, but give you no Life after each Kill, and roll none of your gear’s procs.`,
          `그가 처치한 괴물도 영웅처럼 경험치와 전리품을 떨어뜨리고 케인의 퀘스트에도 인정되지만, ${lifeAfterKill.ko}은 주지 않고 영웅 장비의 발동도 굴리지 않습니다.`,
        ),
        line(
          `What his auras strike down (the ${desert.en}’s ${sk('holyFreeze').en}, a striking aura on his gear) counts as your own kill: it gives your Life after each Kill.`,
          `그의 오라가 쓰러뜨린 괴물(${desert.ko}의 ${sk('holyFreeze').ko}, 장비의 공격 오라)은 영웅이 처치한 것으로 셉니다. ${lifeAfterKill.ko}을 줍니다.`,
        ),
        line(
          `His damage counts for none of the One Tree quests’ trees (<a href="@wiki/quests/#conditions">Quests</a>).`,
          `그의 피해는 하나의 트리 퀘스트에서 어느 트리로도 세지 않습니다(<a href="@wiki/quests/#conditions">퀘스트</a>).`,
        ),
      ],
    },
    {
      id: 'gear',
      title: line('His gear', '장비'),
      rules: [
        line(
          `He wears a weapon, a helm and a body armour, and the ${rogue.en}, the ${wolf.en}, the ${barb.en} and the ${grump.en} a left hand too. Every type also wears an amulet and two rings, which no hireling in Diablo II does. Diablo II’s requirements apply to him: gear he doesn’t meet yet reads red and gives nothing until he does. What each type wields is on <a href="@wiki/items/#mercenary">Items</a>.`,
          `용병은 무기, 투구, 갑옷을 착용하며, ${rogue.ko}, ${wolf.ko}, ${barb.ko}, ${josa(grump.ko, '은', '는')} 왼손도 있습니다. 모든 종류가 목걸이 하나와 반지 두 개도 착용하며, 디아블로 II의 용병은 그렇지 않습니다. 디아블로 II의 착용 조건이 적용되며, 조건을 채우지 못한 장비는 빨간색으로 표시되고 채울 때까지 효과가 없습니다. 종류마다 쓰는 무기는 <a href="@wiki/items/#mercenary">아이템</a>에 있습니다.`,
        ),
        line(
          `His gear works on him as yours does on you: Enhanced Damage, life, Damage Reduction, resistances and the rest. With no weapon worn, his own weapon’s bonus from Strength or Dexterity stands. Of skill bonuses only +to All Skills raises his skills, as in Diablo II: a class’s or a skill tree’s does nothing on him.`,
          `장비는 영웅에게처럼 그에게 적용됩니다. 피해 증가, 생명력, 피해 감소, 저항 등입니다. 무기가 없으면 그 자신의 무기에 대한 힘이나 민첩 보너스가 적용됩니다. 기술 보너스는 디아블로 II처럼 모든 기술 +만 그의 기술을 올리며, 직업이나 기술 트리의 보너스는 효과가 없습니다.`,
        ),
        line(
          `A monster he kills drops with his Magic Find and yours added together, as in Diablo II, and favours your class’s items as your own kills do. One you kill drops with yours alone (<a href="@wiki/items/#magic-find">Items</a>).`,
          `그가 처치한 괴물은 디아블로 II처럼 그의 마법 발견과 나의 마법 발견을 더해 아이템을 떨어뜨리며, 내가 처치할 때처럼 내 직업의 아이템이 더 잘 나옵니다. 내가 처치한 괴물은 나의 마법 발견만 적용됩니다(<a href="@wiki/items/#magic-find">아이템</a>).`,
        ),
        line(`You can change his gear in a run too, from his panel: it takes hold at once.`, `판 도중에도 용병 창에서 장비를 바꿀 수 있으며, 바로 적용됩니다.`),
        line(
          `His gear’s procs are his own, as on a Diablo II hireling: his blows, the hits he takes and his kills roll them, and they cast from him. Those he rolled as he fell are dropped.`,
          `장비의 발동 기술은 디아블로 II의 고용병처럼 그의 것입니다. 그의 공격, 그가 맞은 공격, 그의 처치가 발동을 굴리며, 그에게서 시전됩니다. 쓰러질 때 굴린 것은 사라집니다.`,
        ),
        line(
          `His gear’s charges cast nothing, as Diablo II gives a hireling none, and neither do its skills of another class (Enigma’s ${sk('teleport').en}).`,
          `디아블로 II가 고용병에게 충전 기술을 주지 않듯, 장비의 충전 기술은 시전되지 않으며, 다른 직업의 기술(${ko('Enigma')}의 ${sk('teleport').ko})도 마찬가지입니다.`,
        ),
        line(
          `A proc of ${sk('fade').en}, ${sk('boneArmor').en} or ${sk('cycloneArmor').en} on his gear goes on him, as your gear’s goes on you, at the item’s level for Diablo II’s length: ${ko('Treachery')}’s ${sk('fade').en} raises his resistances and cuts the physical damage he takes, and he shows its Diablo II look while it lasts, as you do with yours. It ends as he falls. A proc of ${sk('slowMissiles').en} slows every monster’s missiles, as yours does.`,
          `용병 장비의 ${sk('fade').ko}, ${sk('boneArmor').ko}, ${sk('cycloneArmor').ko} 발동은 당신의 장비처럼 그에게 걸리며, 아이템의 레벨로 디아블로 II의 지속 시간 동안 유지됩니다. ${ko('Treachery')}의 ${sk('fade').ko}는 그의 저항력을 올리고 그가 받는 물리 피해를 줄이며, 지속되는 동안 당신의 것처럼 디아블로 II의 모습이 그에게 보입니다. 그가 쓰러지면 사라집니다. ${sk('slowMissiles').ko} 발동은 당신의 것처럼 모든 괴물의 투사체를 늦춥니다.`,
        ),
        line(
          `A proc of ${sk('lowerResist').en} on his gear (Medusa’s Gaze) curses every monster near the one he strikes or that strikes him, as far as Diablo II’s curse reaches at the item’s level, for Diablo II’s length, with Diablo II’s curse drawn over each: everyone’s hits on them take it. ${sk('enchant').en} and ${sk('venom').en} go on his own blows.`,
          `용병 장비의 ${sk('lowerResist').ko} 발동(${ko("Medusa's Gaze")})은 그가 공격하거나 그를 공격한 괴물 주위의 모든 괴물에게, 아이템의 레벨에서 디아블로 II의 저주가 닿는 범위만큼, 디아블로 II의 지속 시간 동안 저주를 걸며, 그 위에 디아블로 II의 저주 모습이 나옵니다. 그 괴물들은 모두의 공격에 그 효과를 받습니다. ${sk('enchant').ko}와 ${sk('venom').ko}은 그의 공격에 걸립니다.`,
        ),
        line(
          `An aura on his gear radiates from him at the item’s level, as Diablo II starts an item’s aura on whoever wears it: ${azure.en}’s ${sk('sanctuary').en} on an ${wolf.en} or a ${barb.en}. It goes as he falls or the item comes off.`,
          `장비의 오라는 디아블로 II처럼 착용한 자에게서 아이템 레벨로 퍼집니다. ${josa(wolf.ko, '이나', '나')} ${barb.ko}의 ${josa(azure.ko, '이', '가')} 주는 ${sk('sanctuary').ko}이 그 예입니다. 그가 쓰러지거나 아이템을 벗으면 사라집니다.`,
        ),
        line(
          `Lifting auras from his gear lift you and your summons within their radius of him, but ${sk('meditation').en} (Insight’s) lifts you alone. The offensive ones (${striking.en}) work on the monsters round him, striking with his power, as far from him as Diablo II’s radius at the item’s level. Of one aura, the highest level counts, yours or his.`,
          `그의 장비의 강화 오라는 그의 범위 안에 있는 영웅과 소환수를 강화하며, ${josa(sk('meditation').ko, '은', '는')}(${ko('Insight')}) 영웅만 강화합니다. 공격 오라(${striking.ko})는 그의 주위 괴물에게 작용하며, 그의 힘으로 공격합니다. 아이템 레벨의 디아블로 II 범위만큼 닿습니다. 같은 오라는 영웅과 그 중 가장 높은 레벨만 적용됩니다.`,
        ),
        line(
          `Your character screen counts the auras that lift you, his own and his gear’s, in the camp too, as Diablo II’s does while he stands by: the ${desert.en}’s ${sk('might').en} raises the damage it shows there.`,
          `캐릭터 화면은 영웅을 강화하는 그의 오라(그 자신의 것과 장비의 것)를 야영지에서도 계산합니다. 디아블로 II에서 그가 곁에 있을 때와 같습니다. ${desert.ko}의 ${josa(sk('might').ko, '이', '가')} 그곳에 표시되는 피해를 올립니다.`,
        ),
        line(`His set items count toward his own sets. Your charms give him nothing.`, `그의 세트 아이템은 그 자신의 세트로 계산됩니다. 영웅의 부적은 그에게 효과가 없습니다.`),
      ],
    },
    {
      id: 'death',
      title: line('Death and resurrection', '죽음과 부활'),
      rules: [
        line(
          `At no life he falls: his death plays, his body fades, and a banner says so. <b>${MERC_BACK}</b> seconds of play later he gets up again on his own, at full life at your side, his gear still on him. Under menus and level-up cards the seconds wait, as the run does. His portrait lights up again from the bottom as they pass.`,
          `생명력이 0이 되면 쓰러집니다. 죽는 모습이 나오고, 몸이 사라지며, 알림이 나옵니다. 플레이 <b>${MERC_BACK}</b>초 뒤 스스로 다시 일어나 생명력이 가득 찬 채 장비를 그대로 지니고 곁에 섭니다. 메뉴와 레벨 업 카드가 열려 있는 동안에는 판처럼 시간도 멈춥니다. 그동안 초상화가 아래부터 다시 밝아집니다.`,
        ),
        line(
          `One a run ended before his seconds were out is up at your next run’s start. The save keeps his death till then, so a closed tab doesn’t mend it.`,
          `그 시간이 끝나기 전에 판이 끝나면 다음 판이 시작될 때 일어납니다. 그때까지 저장 데이터에 죽음이 남으므로 탭을 닫아도 되살아나지 않습니다.`,
        ),
        line(
          `To have him back sooner, Kashya resurrects him in the camp. Mid-run, an act’s smith by the portal, or Charsi’s wares after Baal or a Terror tier, have a Resurrect line while he is dead.`,
          `더 빨리 돌아오게 하려면 야영지에서 ${josa(kashya, '이', '가')} 부활시킵니다. 판 도중에는 차원문 옆 막의 대장장이나, 바알 또는 공포 영역 단계 뒤 ${charsi}의 상점에 그가 죽어 있는 동안 부활 줄이 있습니다.`,
        ),
        line(
          `The price is Diablo II’s at a tenth, by the level he’d fight at, from your banked gold: <b>${n(resurrectPrice(20))}</b> at level 20, <b>${n(resurrectPrice(60))}</b> at 60, and <b>${n(resurrectPrice(capLevel))}</b> from ${capLevel}. Mid-run the run’s gold so far is banked first.`,
          `가격은 디아블로 II의 10분의 1이며, 그가 싸울 레벨에 따라 보관한 골드로 냅니다. 20레벨 <b>${n(resurrectPrice(20))}</b>, 60레벨 <b>${n(resurrectPrice(60))}</b>, ${capLevel}레벨부터 <b>${n(resurrectPrice(capLevel))}</b>입니다. 판 도중에는 그때까지 모은 판의 골드를 먼저 보관합니다.`,
        ),
        line(
          `In the camp the level he’d fight at is the one your hero stands at there (the saved run’s, else the bank’s), never below his hire level. Mid-run it is your level now. The line is greyed when the bank can’t pay.`,
          `야영지에서 그가 싸울 레벨은 영웅이 야영지에 서 있는 레벨(저장된 판의 레벨, 없으면 보관된 영웅의 레벨)이며, 합류 레벨보다 낮지 않습니다. 판 도중에는 지금 영웅의 레벨입니다. 골드가 모자라면 줄이 회색입니다.`,
        ),
        line(`Resurrected, he is up at once at full life at your side, his gear still on him.`, `부활하면 바로 생명력이 가득 찬 채 곁에 서며, 장비도 그대로입니다.`),
      ],
      tables: [
        {
          head: [line('His level', '용병 레벨'), line('Resurrection', '부활 가격')],
          numeric: true,
          rows: [10, 20, 30, 40, 50, 60, 70, capLevel].map((l) => [String(l), n(resurrectPrice(l))]),
        },
      ],
    },
    {
      id: 'portrait',
      title: line('The portrait and his panel', '초상화와 용병 창'),
      rules: [
        // literal: src/game/mercPortrait.ts portraitState (0.5 and 0.25 of his life), the bar's colours.
        line(
          `His type’s Diablo II portrait stands in the top-left corner, with Diablo II’s party life bar under it: green while he is well, yellow from half his life, red under a quarter.`,
          `왼쪽 위 구석에 그 종류의 디아블로 II 초상화가 있고, 그 아래 디아블로 II의 파티 생명력 막대가 있습니다. 건강하면 초록, 생명력 절반부터 노랑, 4분의 1 미만이면 빨강입니다.`,
        ),
        line(
          `Its hover box has his name and type, then his level and life. Before he joins it is dimmed, and says “${joins.en}” under its bar and in its box. While he is down in a run it is dark with an empty bar and lights up again from the bottom as he comes back, its box saying “${fallen.en}”; in the camp, one still fallen says “${nextRun.en}”. With none hired it is gone.`,
          `마우스를 올리면 이름과 종류, 그 아래 레벨과 생명력이 나옵니다. 합류 전에는 흐리고, 막대 아래와 정보 창에 “${joins.ko}”라고 나옵니다. 판 도중에 쓰러져 있으면 어둡고 막대가 비며, 돌아오는 동안 아래부터 다시 밝아지고 정보 창에 “${fallen.ko}”라고 나옵니다. 야영지에서 아직 쓰러져 있으면 “${nextRun.ko}”라고 나옵니다. 고용한 용병이 없으면 사라집니다.`,
        ),
        line(`In the camp it shows the one fighting for your class, at the level he’d fight at next.`, `야영지에서는 직업을 위해 싸우는 용병을 다음에 싸울 레벨로 보여 줍니다.`),
        line(
          `Your summons’ portraits follow his, one for each kind you have out, as Diablo II draws them.`,
          `소환수의 초상화는 디아블로 II처럼 그의 뒤에 종류마다 하나씩 이어집니다.`,
        ),
        line(
          `A click on the portrait, O, the pad’s RT or the mini panel’s Party button opens his panel: his stats, his two picks and his slots.`,
          `초상화 클릭, O, 패드의 RT, 미니 패널의 파티 버튼으로 용병 창을 엽니다. 능력치, 선택 기술 두 개, 장비 칸이 있습니다.`,
        ),
        line(
          `With his panel open, W, the inventory’s I / II tabs and a controller’s swap button still swap your weapon set, as in Diablo II.`,
          `용병 창이 열려 있어도 디아블로 II처럼 W, 소지품의 I / II 탭, 컨트롤러의 교체 버튼으로 무기 세트를 바꿀 수 있습니다.`,
        ),
      ],
    },
    {
      id: 'kept',
      title: line('Between runs, restarts and Hardcore', '판 사이, 다시 시작, 하드코어'),
      rules: [
        line(
          `The save keeps, for each class, the type fighting and each type it has hired: his name, his picks, his gear, and whether he is dead. Which types are open is the whole save’s.`,
          `저장 데이터에는 직업마다 싸우는 용병의 종류와 고용한 각 종류의 이름, 선택 기술, 장비, 죽었는지가 남습니다. 열린 종류는 저장 데이터 전체의 것입니다.`,
        ),
        line(
          `Nothing of him is in a saved run: his level is your hero’s, and his life is full at an act’s start.`,
          `저장된 판에는 용병의 정보가 없습니다. 레벨은 영웅과 같고, 막이 시작될 때 생명력이 가득 찹니다.`,
        ),
        line(
          `A class’s hireling serves its one hero. A hero Akara starts over keeps him, his level following the hero’s back from 1, and a retired hero swapped back in finds the same one.`,
          `직업의 용병은 그 직업의 한 영웅을 섬깁니다. ${josa(akara, '이', '가')} 다시 시작시킨 영웅도 같은 용병을 두며, 용병의 레벨도 영웅을 따라 1부터 다시 오릅니다. 은퇴했다가 다시 바꿔 넣은 영웅도 같은 용병을 만납니다.`,
        ),
        line(
          `In Hardcore, your hero’s death takes the gear of the one fighting for the hero: he waits for the class’s next hero, at the fallen hero’s level. The ones waiting with Kashya keep theirs.`,
          `하드코어에서 영웅이 죽으면 그 영웅을 위해 싸우던 용병의 장비도 사라집니다. 용병은 그 직업의 다음 영웅을 그 레벨로 기다립니다. ${kashya}에게서 기다리는 용병들은 장비를 그대로 가집니다.`,
        ),
      ],
    },
  ];
}

export const page: WrittenPage = {
  slug: 'mercenaries/',
  group: 'world',
  title: { en: 'Mercenaries', ko: '용병' },
  sub: {
    en: 'Kashya’s four hirelings: hiring, picks, life, gear, death and resurrection.',
    ko: '카샤의 용병 네 종류: 고용, 선택 기술, 생명력, 장비, 죽음과 부활.',
  },
  description:
    'D2 Survivors mercenaries: hiring the Rogue Scout, Desert Mercenary, Iron Wolf and Barbarian at Kashya, and the Frost Grump at Christmas, their picks and skill levels, life and scaling, gear, auras and procs, death and resurrection, the portrait and Hardcore.',
  covers: [
    'src/game/hire.ts',
    'src/game/merc.ts',
    'src/game/mercKinds.ts',
    'src/game/mercGear.ts',
    'src/game/mercPortrait.ts',
    'src/game/mercView.ts',
    'src/game/hirelingArt.ts',
    'src/game/mercs/rogue.ts',
    'src/game/mercs/desert.ts',
    'src/game/mercs/ironWolf.ts',
    'src/game/mercs/barbarian.ts',
    'src/game/mercs/frostGrump.ts',
    'src/game/mercs/frostGrumpInfo.ts',
    'src/game/gearSkills.ts',
    'src/game/enemies.ts',
    'src/game/pickups.ts',
    'src/game/dropFind.ts',
    'src/game/belt.ts',
    'src/game/meta.ts',
    'src/game/Game.ts',
    'src/game/combat.ts',
    'src/game/monsterMissiles.ts',
    'src/game/petPortraits.ts',
    'src/game/padControl.ts',
    'src/game/terrorAffixes.ts',
    'src/game/classes/barbarian.ts',
    'src/game/classes/paladin.ts',
    'src/game/classes/reqLevels.ts',
  ],
  checked: '4c87bb0ad',
  sections,
};
