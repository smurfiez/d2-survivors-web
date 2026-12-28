// What the wiki says, line by line, and what changed since the last release (HOR-3882): the "Changed this build" page.
// After each live deploy the maintainer stamps the release's wiki into published.json (tools/wiki/stamp.ts); each build
// then lists every line that differs from it: a skill's level line, a required level, a modifier, a Terror number, a
// written rule. English only: a line's Korean follows its English.
import type { WikiData } from './data.ts';
import { CLASS_NOTES } from './pages/classes/index.ts';
import { WRITTEN } from './pages/index.ts';
import type { Section } from './pages/types.ts';
import { skillRules } from './pages/skills.ts';
import { terrorRules, terrorWalls } from './pages/terror.ts';

/** A release's wiki: its build and every line by its key, "<group> · <thing> · <what>". */
export interface Published {
  build: string;
  lines: Record<string, string>;
}

export interface Change {
  /** The key's first part: a class, Terror, a page's title. */
  group: string;
  /** The rest of the key: the thing and what of it. */
  what: string;
  was: string | null;
  now: string | null;
}

const plain = (html: string) => html.replace(/<[^>]+>/g, '');

/** Every line the wiki shows a player, by key. */
export function snapshotOf(d: WikiData): Record<string, string> {
  const lines: Record<string, string> = {};
  const put = (group: string, thing: string, what: string, text: string | number) => {
    lines[`${group} · ${thing} · ${what}`] = String(text);
  };
  for (const c of d.classes) {
    for (const s of c.skills) {
      put(c.name.en, s.name.en, 'required level', s.req);
      put(c.name.en, s.name.en, 'max level', s.maxLevel);
      for (const l of s.levels) put(c.name.en, s.name.en, `level ${l.level}`, `${l.text.en}${l.recharge === null ? '' : ` (${l.recharge.toFixed(2)} s)`}`);
      if (s.evolution) {
        const { into, passive, opensAt } = s.evolution;
        const name = (id: string) => [...c.skills, ...c.passives, ...d.shared].find((x) => x.id === id)?.name.en ?? id;
        put(c.name.en, s.name.en, 'evolution', `${name(into)} with ${name(passive)} from level ${opensAt}`);
      }
      for (const m of s.mods) put(c.name.en, s.name.en, `modifier ${m.name.en}`, m.describe.en);
      s.synergies.forEach((x, i) => put(c.name.en, s.name.en, `synergy ${i + 1}`, x.en));
    }
    for (const p of c.passives) {
      put(c.name.en, p.name.en, 'required level', p.req);
      for (const l of p.levels) put(c.name.en, p.name.en, `level ${l.level}`, l.text.en);
      for (const m of p.mods) put(c.name.en, p.name.en, `modifier ${m.name.en}`, m.describe.en);
    }
  }
  for (const p of d.shared) {
    put('Every class', p.name.en, 'required level', p.req);
    for (const l of p.levels) put('Every class', p.name.en, `level ${l.level}`, l.text.en);
  }
  for (const r of d.terror.rows) {
    if (r.tier > 100 || (r.tier > 10 && r.tier % 10 !== 0)) continue;
    put('Terror tiers', `tier ${r.tier}`, 'monsters', r.monsters);
    put('Terror tiers', `tier ${r.tier}`, 'life', `${r.life.toFixed(2)}×`);
    put('Terror tiers', `tier ${r.tier}`, 'damage', `${r.damage.toFixed(2)}×`);
    put('Terror tiers', `tier ${r.tier}`, 'experience', `${r.xp.toFixed(2)}×`);
    put('Terror tiers', `tier ${r.tier}`, 'affixes', r.affixes);
  }
  terrorRules(d.terror).forEach((s) => s.rules.forEach((r, i) => put('Terror tiers', s.title.en, `rule ${i + 1}`, plain(r.en))));
  skillRules(d).forEach((r, i) => put('Skills', 'How skills work', `rule ${i + 1}`, plain(r.en)));
  for (const notes of Object.values(CLASS_NOTES)) {
    const cls = d.classes.find((c) => CLASS_NOTES[c.id] === notes)!;
    for (const s of notes!.overview(d)) (s.rules ?? []).forEach((r, i) => put(cls.name.en, s.title.en, `rule ${i + 1}`, plain(r.en)));
    for (const [id, lines] of Object.entries(notes!.notes(d))) {
      const name = [...cls.skills, ...cls.passives].find((x) => x.id === id)?.name.en ?? id;
      lines.forEach((r, i) => put(cls.name.en, name, `note ${i + 1}`, plain(r.en)));
    }
  }
  const putSection = (page: string, s: Section) => {
    if (s.intro) put(page, s.title.en, 'intro', plain(s.intro.en));
    (s.rules ?? []).forEach((r, i) => put(page, s.title.en, `rule ${i + 1}`, plain(r.en)));
    (s.tables ?? []).forEach((t, i) =>
      t.rows.forEach((row) => put(page, s.title.en, `table ${i + 1} · ${typeof row[0] === 'object' ? row[0].en : row[0]}`, row.slice(1).map((c) => (typeof c === 'object' ? c.en : c)).join(' | '))),
    );
  };
  for (const page of WRITTEN) for (const s of page.sections(d)) putSection(page.title.en, s);
  // The Terror page's affix table (HOR-8751), drawn beside its rules.
  putSection('Terror tiers', terrorWalls(d));
  return lines;
}

/** The lines that differ from the release's, in the wiki's order: added, changed and gone. */
export function changesSince(published: Published, now: Record<string, string>): Change[] {
  const keys = [...new Set([...Object.keys(now), ...Object.keys(published.lines)])];
  return keys
    .filter((k) => now[k] !== published.lines[k])
    .map((k) => {
      const [group, ...rest] = k.split(' · ');
      return { group, what: rest.join(' · '), was: published.lines[k] ?? null, now: now[k] ?? null };
    });
}
