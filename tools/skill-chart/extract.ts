// The skill chart's extractor (npm run skill-chart, tools/skill-chart/chart.ts, HOR-1260), run through Vitest
// (tests/skillChart.test.ts) so it loads the game's modules as the tests do. Reads every class's kit, the shared
// passives, D2's required levels, the trees, the T panel's layout, each skill's modifier options and ko.json as the
// game does, checks the evolution links, derives the page's reference codes and the factual oddities, and writes
// evolutions.json for page.ts.
import { execSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
// skills.ts first, as the game loads it: the class modules wait on it.
import { SKILLS, synergiesOf, synergyBonus } from '../../src/game/skills.ts';
import { baseSkills, classPassives, kitFor, ROSTER, type Kit, type PassiveId, type SkillId } from '../../src/game/classes/index.ts';
import { SHARED_PASSIVE_IDS, SYNERGY_SCALE, type ClassName } from '../../src/game/classes/kit.ts';
import { FIRST_CARD_EXCEPTIONS, REQ_LEVELS } from '../../src/game/classes/reqLevels.ts';
import { CLASS_TREES } from '../../src/game/classes/trees.ts';
import { MAX_PASSIVES, MAX_SKILLS, SLOTS_PER_DIFFICULTY } from '../../src/game/config.ts';
import { langKey, Translator } from '../../src/game/lang/translate.ts';
import { CODEX_CHANCE, CODEX_LUCK_MOST, CODEX_LUCK_STEP } from '../../src/game/codexDrop.ts';
import { SKILL_MODS } from '../../src/game/skillMods.ts';
import { MAX_MOD_POINTS } from '../../src/game/skillModSave.ts';
import { ICONS } from '../../src/game/ui.ts';
import { newBuild, PASSIVES, passiveTree, requiredLevel, synergyLine, synergyLines } from '../../src/game/upgrades.ts';
import { transformSync } from 'esbuild';

/** The page's tab order (alphabetical, as the owner listed them). */
const ORDER: ClassName[] = ['amazon', 'assassin', 'barbarian', 'druid', 'necromancer', 'paladin', 'sorceress'];
/** Page conventions, not game data: a class prefix and a letter per tree for the reference codes. */
const PREFIX: Record<ClassName, string> = { warlock: 'WAR', amazon: 'AMA', assassin: 'ASN', barbarian: 'BAR', druid: 'DRU', necromancer: 'NEC', paladin: 'PAL', sorceress: 'SOR' };
/**
 * A tree's letter is its name's initial, but P marks a passive: the Amazon's Passive and Magic is M, the Necromancer's
 * Poison and Bone B; and the Druid's Shape Shifting, whose S is Summoning's, is W (wereforms).
 */
const LETTER_OVERRIDE: Partial<Record<string, string>> = { 'amazon:2': 'M', 'necromancer:2': 'B', 'druid:2': 'W' };

/** The checkout's root, with its slash. */
const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const koTable = JSON.parse(readFileSync(`${ROOT}src/game/lang/ko.json`, 'utf8')) as Record<string, string>;
const translator = new Translator([koTable]);
const exactKo = new Map(Object.entries(koTable).map(([en, ko]) => [langKey(en), ko]));
const HANGUL = /[가-힣]/;
/** Korean as the game shows it (translate.ts), and whether ko.json has the name itself rather than a pattern. */
function korean(en: string) {
  const shown = translator.translate(en);
  return { ko: HANGUL.test(shown) ? shown : null, koExact: exactKo.has(langKey(en)) };
}
/** A line's Korean as the game shows it, or null where ko.json has none (the page shows the English). */
const koLine = (en: string | null) => (en ? korean(en).ko : null);

const nameOf = (id: string) => (id in SKILLS ? SKILLS[id as SkillId].name : id in PASSIVES ? PASSIVES[id as PassiveId].name : id);
const classOfSkill = (id: string) => ROSTER.find(({ id: c }) => Object.hasOwn(kitFor(c)?.skills ?? {}, id))?.id ?? null;
const classOfPassive = (id: string) =>
  (SHARED_PASSIVE_IDS as readonly string[]).includes(id) ? 'shared' : (ROSTER.find(({ id: c }) => Object.hasOwn(kitFor(c)?.passives ?? {}, id))?.id ?? null);
/** Whether `other` lies along `id`'s evolutions (skills.ts evolvesTo). */
function evolvesTo(id: string, other: string) {
  for (let step = SKILLS[id as SkillId]?.evolution?.into as string | undefined, n = 0; step && n < 8; step = SKILLS[step as SkillId]?.evolution?.into as string | undefined, n++) {
    if (step === other) return true;
  }
  return false;
}
/** A skill's or aura's modifier options (skillMods.ts SKILL_MODS, HOR-2581): its name, Korean, what it does, its lean. */
const modsOf = (id: string) => (SKILL_MODS[id] ?? []).map((o) => ({ id: o.id, name: o.name, ...korean(o.name), describe: o.describe, describeKo: koLine(o.describe), lean: o.lean }));
const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

function safe<T>(f: () => T): { value: T | null; error: string | null } {
  try {
    return { value: f(), error: null };
  } catch (e) {
    return { value: null, error: e instanceof Error ? e.message : String(e) };
  }
}

// ——— The T panel: d2hud.ts's own layoutTree and geometry, run as the game runs them ———

/** The text from `from` through the end of the first `{...}` or `[...]` after it, strings and template literals skipped. */
function blockAt(src: string, from: number) {
  let depth = 0;
  const templates: number[] = [];
  for (let i = from; i < src.length; i++) {
    const ch = src[i];
    if (templates.length && templates[templates.length - 1] === depth) {
      if (ch === '\\') i++;
      else if (ch === '`') templates.pop();
      else if (ch === '$' && src[i + 1] === '{') {
        depth++;
        i++;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      for (i++; src[i] !== ch; i++) if (src[i] === '\\') i++;
      continue;
    }
    if (ch === '`') templates.push(depth);
    else if (ch === '{' || ch === '[') depth++;
    else if (ch === '}' || ch === ']') {
      depth--;
      if (depth === 0) return src.slice(from, i + 1);
    }
  }
  throw new Error('unbalanced');
}

interface TreeSlot {
  page: number;
  row: number;
  column: number;
}
interface Panel {
  layoutTree: (kit: Kit, manifest: unknown) => Map<string, TreeSlot>;
  /** Each row's top in the panel's art (D2's rows: 68 apart but the last two, 69). */
  TREE: { left: number; tops: number[]; stepX: number; rows: number; columns: number };
  TABS: { page: number; top: number }[];
  TREE_CLOSE_X: Record<string, [number, number, number]>;
}
/**
 * d2hud.ts's layoutTree, TREE, TABS and TREE_CLOSE_X, cut out of the module with esbuild's types stripped (it drops the
 * comments too) and run as they are: the game's own placement of every icon on the T panel, not a copy of it. The DEV
 * check inside (a console.error for a wrong tree) is off.
 */
function gamePanel(): Panel {
  const ts = readFileSync(`${ROOT}src/game/d2hud.ts`, 'utf8');
  const js = transformSync(ts, { loader: 'ts', target: 'es2022' }).code;
  const take = (head: string) => {
    const at = js.indexOf(head);
    if (at < 0) throw new Error(`d2hud.ts has no ${head}`);
    return blockAt(js, at);
  };
  const code = ['const TREE = ', 'const TABS = ', 'const TREE_CLOSE_X = ', 'function treeCloseX(', 'function treeCloseColumn(', 'function layoutTree(']
    .map(take)
    .join(';\n')
    .replace(/import\.meta\.env\.DEV/g, 'false');
  return new Function('ICONS', 'CLASS_TREES', 'SHARED_PASSIVE_IDS', `${code}\nreturn { layoutTree, TREE, TABS, TREE_CLOSE_X };`)(ICONS, CLASS_TREES, SHARED_PASSIVE_IDS);
}
/** D2's tiers: a tree's row stands for its required level (skills.txt reqlevel 1, 6, 12, 18, 24, 30). */
const ROW_LEVELS = [1, 6, 12, 18, 24, 30];

interface OddGroup {
  kind: string;
  title: string;
  items: { text: string; refs: string[]; long: string }[];
}
/** Each kind's heading on the page, in the order shown. */
const ODD_TITLES = {
  'evolution-not-above-base': 'Evolution not above its base’s required level',
  'catalyst-opens-later': 'The catalyst opens later than the evolution’s own required level',
  'base-maxes-after-opening': 'The base can’t be maxed by the time its evolution opens',
  'first-card-exception': 'Opens at level 1 as the class’s first card',
  'one-catalyst-several': 'One passive is the catalyst of several evolutions',
  'element-changes': 'The element changes along the path',
  'own-evolution-synergy-left-out': 'D2 synergies from the skill’s own evolutions are left out (the Amazon’s, the Barbarian’s and the Paladin’s), also once the base is learned again',
} as const;
const ODD_ORDER = Object.keys(ODD_TITLES);

/** Writes `out`/evolutions.json: every class's skills, passives, paths, T panel and oddities, and the checks' result. */
export function extractChart(out: string) {
  const commit = execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
  const changelog = JSON.parse(readFileSync(`${ROOT}public/changelog.json`, 'utf8')) as { build: string; date: string }[];
  const problems: string[] = [];
  const checks: { what: string; ok: boolean }[] = [];
  const check = (what: string, ok: boolean) => {
    checks.push({ what, ok });
    if (!ok) problems.push(what);
  };

  const manifest = JSON.parse(readFileSync(`${ROOT}public/d2/ui.json`, 'utf8')) as {
    classTrees: Record<string, { tabs: string; pages: string[]; labels: string[] }>;
    skillIcons: { size: number; sheets: Record<string, { file: string; columns: number; count: number }>; skills: Record<string, { sheet: string; frame: number; page: number; row: number; column: number }> };
  };
  const game = gamePanel();
  // The page places each row at its top (template.html slotHtml): a geometry the page can't read shows as NaN there.
  check('the T panel: a top for each of its rows and a column step', game.TREE.tops?.length === game.TREE.rows && game.TREE.tops.every(Number.isFinite) && Number.isFinite(game.TREE.left) && Number.isFinite(game.TREE.stepX));
  const sheetClass = Object.fromEntries(Object.entries(CLASS_TREES).map(([c, t]) => [t.charclass, c]));

  const classes = ORDER.map((cls) => {
    const kit = kitFor(cls) as Kit;
    if (!kit) throw new Error(`no kit for ${cls}`);
    const build = newBuild(kit);
    const req = (id: string) => requiredLevel(build, id as SkillId);
    const skillIds = Object.keys(kit.skills) as SkillId[];
    const bases = new Set(baseSkills(kit));
    const passiveIds = [...SHARED_PASSIVE_IDS, ...classPassives(kit)] as PassiveId[];

    const trees = CLASS_TREES[cls].trees.map((t, i) => ({ page: i + 1, letter: LETTER_OVERRIDE[`${cls}:${i + 1}`] ?? t.name[0], name: t.name, ...korean(t.name) }));
    check(`${cls}: tree letters are distinct and none is P (passives)`, new Set(trees.map((t) => t.letter)).size === 3 && !trees.some((t) => t.letter === 'P'));

    const skills = skillIds.map((id) => {
      const def = SKILLS[id];
      const desc = safe(() => def.describe(1));
      const evo = def.evolution;
      // Every level as a level-up card words it (upgrades.ts describe: def.describe(level)), with its recharge.
      const levels = Array.from({ length: def.maxLevel }, (_, i) => {
        const text = safe(() => def.describe(i + 1));
        const cooldown = safe(() => def.cooldown(i + 1)).value;
        return { level: i + 1, text: text.value, ko: koLine(text.value), cooldown: Number.isFinite(cooldown) && cooldown! > 0 ? cooldown : null, error: text.error };
      });
      return {
        id,
        code: '',
        name: def.name,
        ...korean(def.name),
        tree: def.tree,
        treeName: CLASS_TREES[cls].trees[def.tree - 1]?.name ?? null,
        /** D2's required level (reqLevels.ts) and the one the game uses (upgrades.ts requiredLevel: the first-card exception). */
        reqD2: REQ_LEVELS[id] ?? null,
        req: req(id),
        firstCardException: FIRST_CARD_EXCEPTIONS[cls] === id,
        maxLevel: def.maxLevel,
        element: def.element,
        evolved: !!def.evolved,
        offeredOnLevelUp: bases.has(id),
        evolution: evo ? { passive: evo.passive as string, into: evo.into as string, keeps: !!evo.keeps, opensAt: Math.max(req(evo.into), req(evo.passive)) } : null,
        evolvesFrom: skillIds.filter((other) => SKILLS[other].evolution?.into === id) as string[],
        /** What the game applies a level (synergiesOf: D2's figure × SYNERGY_SCALE, an evolution's own plus its base's). */
        synergies: synergiesOf(id).map((s) => ({ from: s.from as string, name: nameOf(s.from), perLevel: s.perLevel, kind: s.from in SKILLS ? 'skill' : 'passive' })),
        /** The game's own fullest wording of them (upgrades.ts synergyLine), as cards and the skill tree show it. */
        synergyText: synergyLine(id)[0] ?? null,
        /** D2's figures as the kit declares them. */
        synergiesD2: (def.synergies ?? []).map((s) => ({ from: s.from as string, name: nameOf(s.from), perLevel: s.perLevel })),
        /** D2 synergies the game leaves out because they're the skill's own evolutions (skills.ts listSynergies: the Amazon's, the Barbarian's and the Paladin's, HOR-4340). */
        droppedSynergies: (def.synergies ?? []).filter((s) => evolvesTo(id, s.from as string) && !synergiesOf(id).some((o) => o.from === s.from)).map((s) => s.from as string),
        /** The skill tree hover's synergy lines in their fullest wording (upgrades.ts synergyLines): "Fire Bolt: +7% Fire Damage per Level". */
        synergyHover: synergyLines(id).map((w) => w[0]),
        synergyHoverKo: synergyLines(id).map((w) => koLine(w[0])),
        describe1: desc.value,
        describeMax: levels.at(-1)?.text ?? null,
        /** describe(level) and cooldown(level) for every level from 1 to max, each line's Korean (koLine). */
        levels,
        describeError: desc.error,
        caveat: def.caveat ?? null,
        /** Its modifier options, a point each (HOR-2581). */
        mods: modsOf(id),
      };
    });
    const S = Object.fromEntries(skills.map((s) => [s.id, s]));

    const passives = passiveIds.map((id) => {
      const def = PASSIVES[id];
      const shared = (SHARED_PASSIVE_IDS as readonly string[]).includes(id);
      const tree = passiveTree(cls, id);
      return {
        id,
        code: '',
        name: def.name,
        ...korean(def.name),
        shared,
        /** The class's D2 tree it's on (upgrades.ts passiveTree): gear's +skills reach it. Null for the shared ones but the Sorceress's Telekinesis. */
        tree,
        treeName: tree ? CLASS_TREES[cls].trees[tree - 1].name : null,
        reqD2: REQ_LEVELS[id] ?? null,
        req: req(id),
        maxLevel: def.maxLevel,
        describe: def.describe,
        describeKo: koLine(def.describe),
        atMax: safe(() => def.at?.(def.maxLevel) ?? null).value,
        /**
         * What it gives at each level (at(level), a held passive's hover); describe where it has no at, which says it
         * at every level.
         */
        levels: Array.from({ length: def.maxLevel }, (_, i) => {
          const text = safe(() => def.at?.(i + 1) ?? def.describe);
          return { level: i + 1, text: text.value, ko: koLine(text.value), error: text.error };
        }),
        catalyses: skillIds.filter((s) => SKILLS[s].evolution?.passive === id).map((s) => ({ from: s as string, into: SKILLS[s].evolution!.into as string })),
        /** An aura's modifier options, as a skill's (HOR-2581). */
        mods: modsOf(id),
      };
    });
    const P = Object.fromEntries(passives.map((p) => [p.id, p]));

    // ——— Reference codes (page convention) ———
    const byReq = <T extends { req: number; name: string }>(a: T, b: T) => a.req - b.req || a.name.localeCompare(b.name);
    for (const t of trees) skills.filter((s) => s.tree === t.page).sort(byReq).forEach((s, i) => (s.code = `${PREFIX[cls]}-${t.letter}${i + 1}`));
    passives
      .filter((p) => !p.shared)
      .sort((a, b) => (a.tree ?? 0) - (b.tree ?? 0) || byReq(a, b))
      .forEach((p, i) => (p.code = `${PREFIX[cls]}-P${i + 1}`));
    passives.filter((p) => p.shared).forEach((p) => (p.code = `ALL-P${SHARED_PASSIVE_IDS.indexOf(p.id as never) + 1}`));
    const codes = [...skills, ...passives].map((x) => x.code);
    check(`${cls}: every code is unique`, new Set(codes).size === codes.length && codes.every(Boolean));

    // ——— The T panel as the game lays it out (d2hud.ts layoutTree), with D2's art and icons from ui.json ———
    const charclass = CLASS_TREES[cls].charclass;
    const art = manifest.classTrees[cls];
    const placed = game.layoutTree(kit, manifest);
    const iconOf = (id: string) => (ICONS as Record<string, string>)[id];
    const slots = [...placed.entries()].map(([id, at]) => {
      const name = iconOf(id);
      const info = manifest.skillIcons.skills[name];
      // On D2's own slot for it: the class's own D2 skill, at skilldesc.txt's SkillPage, SkillRow, SkillColumn.
      const d2 = !!info && info.sheet === charclass && info.page === at.page && info.row === at.row && info.column === at.column;
      return { id, page: at.page, row: at.row, column: at.column, d2, icon: { name, sheet: info?.sheet ?? null, frame: info?.frame ?? null } };
    });
    const everything = [...skillIds, ...passiveIds] as string[];
    const off = everything.filter((id) => !placed.has(id));
    for (const s of slots) check(`${cls}/${s.id}: its tree icon ${s.icon.name} is in ui.json`, s.icon.sheet !== null && s.icon.frame !== null && !!manifest.skillIcons.sheets[s.icon.sheet]);
    check(`${cls}: no two icons share a tree slot`, new Set(slots.map((s) => `${s.page}.${s.row}.${s.column}`)).size === slots.length);
    check(`${cls}: every skill is on the tree`, skillIds.every((id) => placed.has(id)));
    check(`${cls}: every class passive is on the tree`, classPassives(kit).every((id) => placed.has(id)));
    check(`${cls}: every icon is on its own tree's page`, slots.every((s) => (S[s.id] ? S[s.id].tree : P[s.id].tree) === s.page));
    check(`${cls}: art for the tabs and three pages`, !!art && art.pages.length === 3 && art.labels.length === 3);
    const panel = {
      tabs: art.tabs,
      pages: art.pages,
      labels: art.labels,
      labelsKo: art.labels.map((l) => korean(l).ko),
      closeX: game.TREE_CLOSE_X[cls],
      slots,
      off,
      /** Not on D2's grid for the class: the game puts them in a free slot of their tree (layoutTree), with a stand-in icon. */
      freeSlots: slots.filter((s) => !s.d2).map((s) => ({ id: s.id, icon: s.icon.name, iconClass: sheetClass[s.icon.sheet!] ?? s.icon.sheet })),
      /** Icons whose row isn't the one D2 keeps for their required level (ROW_LEVELS). */
      rowMismatches: slots
        .filter((s) => ROW_LEVELS[s.row - 1] !== (S[s.id] ?? P[s.id]).req)
        .map((s) => ({ id: s.id, row: s.row, rowLevel: ROW_LEVELS[s.row - 1], req: (S[s.id] ?? P[s.id]).req, reqD2: (S[s.id] ?? P[s.id]).reqD2, d2: s.d2 })),
    };

    // ——— Chains: from every root (a skill with an evolution that no skill evolves into) along `into` ———
    const roots = skills.filter((s) => s.evolution && s.evolvesFrom.length === 0).sort((a, b) => a.tree - b.tree || byReq(a, b));
    const chains = roots.map((root) => {
      const steps: { id: string; via?: { passive: string; opensAt: number; baseMaxedAt: number; earliest: number } }[] = [{ id: root.id }];
      let earliest = 0;
      const seen = new Set<string>([root.id]);
      for (let at = root; at?.evolution; ) {
        const evo = at.evolution;
        // levelCap (upgrades.ts): a skill's level can't pass character level - required level + 1, so it's maxed at
        // required level + max - 1 at the soonest; an evolution has one level, maxed as it comes.
        const baseMaxedAt = Math.max(earliest, at.req + at.maxLevel - 1);
        earliest = Math.max(baseMaxedAt, evo.opensAt);
        steps.push({ id: evo.into, via: { passive: evo.passive, opensAt: evo.opensAt, baseMaxedAt, earliest } });
        check(`${cls}: ${at.name}'s chain has no loop at ${evo.into}`, !seen.has(evo.into));
        if (seen.has(evo.into)) break;
        seen.add(evo.into);
        at = S[evo.into];
      }
      return { root: root.id, returns: !root.evolution!.keeps, steps };
    });

    // ——— Checks: links resolve within the class ———
    for (const s of skills) {
      check(`${cls}/${s.id}: has a tree page 1-3`, [1, 2, 3].includes(s.tree));
      check(`${cls}/${s.id}: has a required level`, typeof s.reqD2 === 'number');
      check(`${cls}/${s.id}: describe(1) works`, !s.describeError);
      check(`${cls}/${s.id}: describe and cooldown work at every level to max`, s.levels.length === s.maxLevel && s.levels.every((l) => l.text && !l.error && l.cooldown !== null) && !!s.describeMax);
      check(`${cls}/${s.id}: has a Korean name`, !!s.ko);
      if (s.evolved) {
        check(`${cls}/${s.id}: an evolution has one level`, s.maxLevel === 1);
        check(`${cls}/${s.id}: an evolution has exactly one base`, s.evolvesFrom.length === 1);
        check(`${cls}/${s.id}: an evolution isn't offered on level-ups`, !s.offeredOnLevelUp);
      } else check(`${cls}/${s.id}: a base skill isn't anything's evolution`, s.evolvesFrom.length === 0);
      if (s.evolution) {
        const { into, passive } = s.evolution;
        check(`${cls}/${s.id}: evolves into ${into}, a skill of this class`, into in SKILLS && classOfSkill(into) === cls);
        check(`${cls}/${s.id}: evolves into ${into}, marked evolved`, !!SKILLS[into as SkillId]?.evolved);
        check(`${cls}/${s.id}: catalyst ${passive} is a passive of this class or shared`, passive in PASSIVES && [cls, 'shared'].includes(classOfPassive(passive) ?? ''));
      }
      for (const syn of s.synergies) check(`${cls}/${s.id}: synergy source ${syn.from} is this class's`, [cls, 'shared'].includes((syn.kind === 'skill' ? classOfSkill(syn.from) : classOfPassive(syn.from)) ?? ''));
    }
    for (const p of passives) {
      check(`${cls}/${p.id}: passive has a required level`, typeof p.reqD2 === 'number');
      check(`${cls}/${p.id}: passive has a Korean name`, !!p.ko);
      check(`${cls}/${p.id}: a line for every level to max`, p.levels.length === p.maxLevel && p.levels.every((l) => l.text && !l.error));
    }
    for (const x of [...skills, ...passives]) {
      if (!x.mods.length) continue;
      check(`${cls}/${x.id}: two or three modifier options, each named apart`, [2, 3].includes(x.mods.length) && new Set(x.mods.map((m) => m.name)).size === x.mods.length);
      for (const m of x.mods) check(`${cls}/${x.id}/${m.id}: the modifier has a Korean name and a description`, !!m.ko && !!m.describe);
    }

    // ——— Oddities: facts about the data a reader may want to question, grouped by kind, each item short ———
    const N = (id: string) => S[id]?.name ?? P[id]?.name ?? id;
    const groups = new Map<string, OddGroup>();
    const add = (kind: keyof typeof ODD_TITLES, text: string, refs: string[], long: string) => {
      if (!groups.has(kind)) groups.set(kind, { kind, title: ODD_TITLES[kind], items: [] });
      groups.get(kind)!.items.push({ text, refs: [...new Set(refs)], long });
    };
    for (const s of skills) {
      if (!s.evolution) continue;
      const into = S[s.evolution.into];
      const p = P[s.evolution.passive];
      if (into.req <= s.req) add('evolution-not-above-base', `${into.name} ${into.req}, ${s.name} ${s.req}`, [s.id, into.id], `${into.name} (required level ${into.req}) is not above its base ${s.name} (${s.req}).`);
      if (p.req > into.req)
        add(
          'catalyst-opens-later',
          `${into.name}: required level ${into.req}, but ${p.name} opens at ${p.req}`,
          [s.id, into.id, p.id],
          `${into.name} has required level ${into.req}, but its catalyst ${p.name} opens at ${p.req}, so ${s.name} evolves from level ${s.evolution.opensAt} at the soonest.`,
        );
      const maxedAt = s.req + s.maxLevel - 1;
      if (s.maxLevel > 1 && maxedAt > s.evolution.opensAt)
        add(
          'base-maxes-after-opening',
          `${s.name} maxes at ${maxedAt} at the soonest; ${into.name} opens at ${s.evolution.opensAt}`,
          [s.id, into.id],
          `${s.name} (required level ${s.req}, max ${s.maxLevel}) can be maxed at character level ${maxedAt} at the soonest; ${into.name} opens at ${s.evolution.opensAt}.`,
        );
      if (s.firstCardException)
        add(
          'first-card-exception',
          `${s.name} opens at 1 (D2: ${s.reqD2}), so it can be maxed by level ${maxedAt}; ${into.name} opens at ${s.evolution.opensAt}`,
          [s.id, into.id],
          `${s.name} opens at level 1 (D2's required level is ${s.reqD2}) as this class's first card, so it can be maxed by level ${maxedAt}; ${into.name} opens at ${s.evolution.opensAt}.`,
        );
    }
    // Element changes: a path at a time, every step's element.
    for (const c of chains) {
      const els = c.steps.map((st) => S[st.id].element);
      if (new Set(els).size < 2) continue;
      // Only from the first step that changes, so a path that starts plain names where it turns.
      const ids = c.steps.map((st) => st.id);
      add(
        'element-changes',
        ids.map((id) => `${N(id)} (${S[id].element})`).join(' → '),
        ids,
        `Along ${ids.map(N).join(' → ')} the element goes ${els.join(' → ')}.`,
      );
    }
    for (const p of passives) {
      if (p.catalyses.length < 2) continue;
      const pathOf = (from: string) => chains.find((c) => c.steps.some((st) => st.id === from))!.root;
      const paths = new Set(p.catalyses.map((c) => pathOf(c.from)));
      const onOne = paths.size < p.catalyses.length;
      add(
        'one-catalyst-several',
        `${p.name}: ${p.catalyses.map((c) => `${N(c.from)} → ${N(c.into)}`).join('; ')}${onOne ? (paths.size === 1 ? ' (one path)' : ' (two on one path)') : ''}`,
        [p.id, ...p.catalyses.flatMap((c) => [c.from, c.into])],
        `${p.name} is the catalyst of ${p.catalyses.length} evolutions: ${p.catalyses.map((c) => `${N(c.from)} → ${N(c.into)}`).join('; ')}${onOne ? `; ${paths.size === 1 ? 'all on one path' : 'two of them on one path'}, so once held the later step waits only on the character level` : ''}.`,
      );
    }
    for (const s of skills) {
      if (!s.droppedSynergies.length) continue;
      const root = chains.find((c) => c.root === s.id);
      if (!root?.returns) continue;
      // Checked on the game's own function: the base held again beside its first evolution gets nothing from it.
      const bonus = synergyBonus(s.id as SkillId, { skills: [{ id: s.evolution!.into as SkillId, level: 1 }, { id: s.id as SkillId, level: s.maxLevel }], passives: {} });
      check(`${cls}/${s.id}: a base held again beside its evolution gets no synergy from it`, bonus === 0);
      add(
        'own-evolution-synergy-left-out',
        `${s.name}: ${list(s.droppedSynergies.map(N))}`,
        [s.id, ...s.droppedSynergies],
        `${s.name}'s D2 synergies include ${list(s.droppedSynergies.map(N))}; the game leaves out an Amazon's, a Barbarian's or a Paladin's skill's own evolutions as sources (skills.ts listSynergies), also when ${s.name} is learned again beside them (synergyBonus gives ${bonus}).`,
      );
    }
    const oddities = [...groups.values()].sort((a, b) => ODD_ORDER.indexOf(a.kind) - ODD_ORDER.indexOf(b.kind));

    const own = passives.filter((p) => !p.shared);
    return {
      id: cls,
      name: ROSTER.find((r) => r.id === cls)!.name,
      ...korean(ROSTER.find((r) => r.id === cls)!.name),
      prefix: PREFIX[cls],
      trees,
      tiers: [...new Set([...skills.map((s) => s.req)])].sort((a, b) => a - b),
      skills,
      passives,
      chains,
      noEvolution: skills.filter((s) => !s.evolved && !s.evolution).sort((a, b) => a.tree - b.tree || byReq(a, b)).map((s) => s.id),
      counts: {
        skills: skills.length,
        base: skills.filter((s) => !s.evolved).length,
        evolutions: skills.filter((s) => s.evolved).length,
        chains: chains.length,
        noEvolution: skills.filter((s) => !s.evolved && !s.evolution).length,
        ownPassives: own.length,
        ownCatalysts: own.filter((p) => p.catalyses.length).length,
        sharedCatalysts: passives.filter((p) => p.shared && p.catalyses.length).length,
        keeps: chains.filter((c) => !c.returns).length,
        mods: [...skills, ...passives].reduce((n, x) => n + x.mods.length, 0),
        modded: [...skills, ...passives].filter((x) => x.mods.length).length,
      },
      firstCardException: FIRST_CARD_EXCEPTIONS[cls] ?? null,
      panel,
      oddities,
    };
  });

  const data = {
    game: 'D2 Survivors',
    build: changelog[0].build,
    buildDate: changelog[0].date,
    commit,
    branch: execSync('git rev-parse --abbrev-ref HEAD', { cwd: ROOT, encoding: 'utf8' }).trim(),
    extractedAt: new Date().toISOString(),
    rules: {
      slots: { normal: { skills: MAX_SKILLS, passives: MAX_PASSIVES }, morePerDifficulty: SLOTS_PER_DIFFICULTY },
      synergyScale: SYNERGY_SCALE,
      /** Skill modifier points (skillModSave.ts MAX_MOD_POINTS) and the Horadric Codex's drop (codexDrop.ts). */
      modPoints: { max: MAX_MOD_POINTS, chance: CODEX_CHANCE, luckStep: CODEX_LUCK_STEP, luckMost: CODEX_LUCK_MOST, source: 'src/game/codexDrop.ts, src/game/skillModSave.ts' },
      source: 'src/game/upgrades.ts evolutionState, openChest, learnable; src/game/classes/kit.ts SkillDef.evolution',
    },
    /** The T panel's geometry (d2hud.ts TREE, TABS) and icon size (ui.json skillIcons.size), in the panel's 320 × 432 art. */
    panel: { tree: game.TREE, tabs: game.TABS, iconSize: manifest.skillIcons.size, sheets: manifest.skillIcons.sheets, source: 'src/game/d2hud.ts layoutTree; public/d2/ui.json classTrees, skillIcons' },
    classes,
    checks: { total: checks.length, failed: problems },
  };
  writeFileSync(`${out}/evolutions.json`, JSON.stringify(data, null, 1));
  console.log(`evolutions.json: build ${data.build}, commit ${commit.slice(0, 8)}; ${checks.length} checks, ${problems.length} failed`);
  for (const f of problems) console.log(' FAILED', f);
  return data;
}
