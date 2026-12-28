// The skill chart's record of the published page's text (tools/skill-chart/chart.ts, HOR-1260): snapshotOf makes the
// compact copy that `--stamp` writes to published-data.json beside published.json, and whatsNew lists, class by class,
// what the game has changed since: skills, passives and modifiers new or gone, required and max levels, evolutions, and
// the level-1 and max-level descriptions. Text only, never the art.

/** Each class's skills and own passives, then the five shared ones once, by id: what the page says of each. */
export function snapshotOf(data, version) {
  const lines = (first, max) => (max && max !== first ? [first, max] : [first]);
  const mods = (x) => x.mods.map((m) => [m.id, m.name, m.describe]);
  const skill = (s) => ({
    kind: 'skill',
    name: s.name,
    lines: lines(s.describe1, s.describeMax),
    max: s.maxLevel,
    req: s.req,
    evolution: s.evolution ? { into: s.evolution.into, passive: s.evolution.passive } : null,
    mods: mods(s),
  });
  const passive = (p) => ({ kind: 'passive', name: p.name, lines: lines(p.describe, p.atMax), max: p.maxLevel, req: p.req, evolution: null, mods: mods(p) });
  const classes = {};
  for (const c of data.classes) {
    classes[c.id] = Object.fromEntries([...c.skills.map((s) => [s.id, skill(s)]), ...c.passives.filter((p) => !p.shared).map((p) => [p.id, passive(p)])]);
  }
  classes.shared = Object.fromEntries(data.classes[0].passives.filter((p) => p.shared).map((p) => [p.id, passive(p)]));
  return { version, build: data.build, commit: data.commit.slice(0, 8), classes };
}

/**
 * What changed from the snapshot `old` to `now` (both snapshotOf's), a group per class and one for the shared passives,
 * each item a kind and its words: { kind, text } or, for a changed line, { kind, text, from, to }.
 */
export function whatsNew(old, now, names) {
  const groups = [];
  for (const [id, entries] of Object.entries(now.classes)) {
    const before = old.classes[id] ?? {};
    const name = (key) => entries[key]?.name ?? before[key]?.name ?? key;
    const items = [];
    for (const [key, x] of Object.entries(entries)) {
      const was = before[key];
      if (!was) {
        items.push({ kind: 'added', text: `New ${x.kind}: ${x.name} (required level ${x.req}, max ${x.max})` });
        continue;
      }
      if (was.name !== x.name) items.push({ kind: 'renamed', text: `${was.name} is now ${x.name}` });
      if (was.req !== x.req) items.push({ kind: 'levels', text: `${x.name}: required level ${was.req} → ${x.req}` });
      if (was.max !== x.max) items.push({ kind: 'levels', text: `${x.name}: max level ${was.max} → ${x.max}` });
      const evo = (e) => (e ? `${name(e.into)} with ${name(e.passive)}` : null);
      if (evo(was.evolution) !== evo(x.evolution)) {
        items.push({ kind: 'evolutions', text: x.evolution ? `${x.name} evolves into ${evo(x.evolution)}${was.evolution ? `, not ${evo(was.evolution)}` : ''}` : `${x.name} no longer evolves` });
      }
      const oldMods = new Map(was.mods.map((m) => [m[0], m]));
      const newIds = new Set(x.mods.map((m) => m[0]));
      for (const [mid, mname, mtext] of x.mods) {
        const m = oldMods.get(mid);
        if (!m) items.push({ kind: 'modifiers', text: `${x.name}: new modifier ${mname}`, to: mtext });
        else {
          if (m[1] !== mname) items.push({ kind: 'renamed', text: `${x.name}: modifier ${m[1]} is now ${mname}` });
          if (m[2] !== mtext) items.push({ kind: 'modtext', text: `${x.name}, ${mname}`, from: m[2], to: mtext });
        }
      }
      for (const m of was.mods) if (!newIds.has(m[0])) items.push({ kind: 'modifiers', text: `${x.name}: modifier ${m[1]} removed` });
      const levels = [1, x.max];
      x.lines.forEach((line, i) => {
        const prev = was.lines[i] ?? was.lines.at(-1);
        if (line !== prev) items.push({ kind: 'descriptions', text: x.lines.length > 1 ? `${x.name}, level ${levels[i]}` : x.name, from: prev, to: line });
      });
    }
    for (const [key, x] of Object.entries(before)) if (!entries[key]) items.push({ kind: 'removed', text: `Removed ${x.kind}: ${x.name}` });
    if (items.length) groups.push({ id, name: names[id] ?? id, items });
  }
  return { since: { version: old.version, build: old.build, commit: old.commit }, groups };
}

/** published-data.json's text: one line per skill or passive, so a stamp's diff shows what changed. */
export function snapshotText(snapshot) {
  const { classes, ...head } = snapshot;
  const groups = Object.entries(classes).map(([id, entries]) => `  ${JSON.stringify(id)}: {\n${Object.entries(entries).map(([key, x]) => `   ${JSON.stringify(key)}: ${JSON.stringify(x)}`).join(',\n')}\n  }`);
  return `${JSON.stringify(head).slice(0, -1)},\n "classes": {\n${groups.join(',\n')}\n }\n}\n`;
}
