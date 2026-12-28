// The skill chart's page (tools/skill-chart/chart.ts, HOR-1260): skill-evolutions.html and findings.md from extract.ts's
// evolutions.json and art.ts's art-index.json, into the chart's folder. Returns the page and its content hash: the
// page's data, the template and the art, without the build, date and commit, so a release that changes no skill
// leaves it as published (published.json). The "What's new" list (snapshot.ts, against published-data.json) is left
// out of the hash too: stamping empties it, and that alone is no change to republish.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { snapshotOf, whatsNew } from './snapshot.ts';

export function buildPage(out) {
  const full = JSON.parse(readFileSync(join(out, 'evolutions.json'), 'utf8'));
  const template = readFileSync(fileURLToPath(new URL('template.html', import.meta.url)), 'utf8');
  /** art.ts's: where each class's tree art and icon strip went, and each icon's place in its strip. */
  const art = JSON.parse(readFileSync(join(out, 'art-index.json'), 'utf8'));

  const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  const CLASS_NAMES = Object.fromEntries(full.classes.map((c) => [c.id, c.name]));

  /** What a class's T panel shows that D2's tree doesn't, or doesn't show: facts from the game's layout (layoutTree). */
  function panelNotes(c) {
    const name = (id) => (c.skills.find((s) => s.id === id) ?? c.passives.find((p) => p.id === id)).name;
    const p = c.panel;
    const notes = [];
    if (p.freeSlots.length) {
      const icon = (f) => (f.iconClass === c.id ? `${f.icon}’s icon` : `the ${CLASS_NAMES[f.iconClass] ?? f.iconClass}’s ${f.icon} icon`);
      const names = p.freeSlots.map((f) => name(f.id));
      const text =
        p.freeSlots.length === 1
          ? `${names[0]} isn’t a D2 skill of the ${c.name}, so D2’s grid has no slot for it; the game gives it a free slot on its tree and ${icon(p.freeSlots[0])}.`
          : `${list(names)} aren’t D2 skills of the ${c.name}, so D2’s grid has no slot for them; the game gives each a free slot on its tree and a stand-in icon: ${p.freeSlots.map((f) => `${name(f.id)}, ${icon(f)}`).join('; ')}.`;
      notes.push({ kind: 'free-slot', text, refs: p.freeSlots.map((f) => f.id) });
    }
    if (p.rowMismatches.length) {
      const items = p.rowMismatches.map((m) => (m.d2 ? `${name(m.id)} (${m.req === m.reqD2 ? m.req : `opens at ${m.req}`}) on its D2 slot, the level-${m.rowLevel} row` : `${name(m.id)} (${m.req}) on the level-${m.rowLevel} row`));
      notes.push({ kind: 'row', text: `Each row stands for a required level, 1, 6, 12, 18, 24 and 30, as in D2. Off their level’s row: ${items.join('; ')}.`, refs: p.rowMismatches.map((m) => m.id) });
    }
    const shared = p.off.filter((id) => c.passives.find((x) => x.id === id)?.shared);
    const other = p.off.filter((id) => !shared.includes(id));
    if (shared.length) notes.push({ kind: 'off', text: `Off the tree: ${list(shared.map(name))}, shared passives the game shows as items in your slots.`, refs: shared });
    if (other.length) notes.push({ kind: 'off', text: `Not on the tree at all: ${list(other.map(name))}.`, refs: other });
    p.labels.forEach((label, i) => {
      const ko = p.labelsKo[i];
      if (ko && /[A-Za-z]/.test(ko))
        notes.push({ kind: 'ko-label', text: `In 한국어 the game draws the “${label.replace(/\n/g, ' ')}” tab as “${ko.replace(/\n/g, ' / ')}”: ko.json has no line for it.`, refs: [] });
    });
    return notes;
  }

  /** A skill's or aura's modifier options for the page (HOR-2581): name, Korean, what it does, lean; none when it has none. */
  const mods = (x) => (x.mods.length ? x.mods.map((m) => ({ name: m.name, ko: m.ko, d: m.describe, dk: m.describeKo || undefined, lean: m.lean })) : undefined);
  /** Every level's line, its Korean where ko.json has it, and a skill's recharge in seconds. */
  const levels = (x) => x.levels.map((l) => ({ t: l.text, k: l.ko || undefined, cd: typeof l.cooldown === 'number' ? Number(l.cooldown.toFixed(3)) : undefined }));

  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const fmt = (n) => n.toLocaleString('en-US');

  // ——— The page's data: only what it shows ———
  const page = {
    build: full.build,
    buildDate: full.buildDate,
    commit: full.commit,
    classes: full.classes.map((c) => ({
      id: c.id,
      name: c.name,
      ko: c.ko,
      prefix: c.prefix,
      trees: c.trees.map((t) => ({ page: t.page, letter: t.letter, name: t.name, ko: t.ko })),
      tiers: c.tiers,
      counts: c.counts,
      skills: c.skills.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        ko: s.ko,
        tree: s.tree,
        req: s.req,
        reqD2: s.reqD2,
        first: s.firstCardException || undefined,
        max: s.maxLevel,
        el: s.element,
        evolved: s.evolved || undefined,
        evo: s.evolution ? { p: s.evolution.passive, into: s.evolution.into, keeps: s.evolution.keeps || undefined, opens: s.evolution.opensAt } : undefined,
        from: s.evolvesFrom.length ? s.evolvesFrom : undefined,
        syn: s.synergies.length ? s.synergies.map((x) => ({ from: x.from, p: x.perLevel })) : undefined,
        lv: levels(s),
        caveat: s.caveat || undefined,
        synHover: s.synergyHover.length ? s.synergyHover : undefined,
        synHoverKo: s.synergyHover.length ? s.synergyHoverKo.map((k) => k || null) : undefined,
        mods: mods(s),
      })),
      passives: c.passives.map((p) => ({
        id: p.id,
        code: p.code,
        name: p.name,
        ko: p.ko,
        shared: p.shared || undefined,
        tree: p.tree || undefined,
        req: p.req,
        max: p.maxLevel,
        desc: p.describe,
        dk: p.describeKo || undefined,
        lv: levels(p),
        cat: p.catalyses.length ? p.catalyses : undefined,
        mods: mods(p),
      })),
      chains: c.chains.map((ch) => ({
        root: ch.root,
        returns: ch.returns,
        steps: ch.steps.map((st) => (st.via ? { id: st.id, via: { p: st.via.passive, opens: st.via.opensAt, maxed: st.via.baseMaxedAt } } : { id: st.id })),
      })),
      none: c.noEvolution,
      panel: {
        pages: art.classes[c.id].pages,
        tabs: art.tabs[c.id],
        labels: c.panel.labels,
        labelsKo: c.panel.labelsKo,
        sprite: { file: art.classes[c.id].icons.file, count: art.classes[c.id].icons.count },
        slots: c.panel.slots.map((s) => ({ id: s.id, page: s.page, row: s.row, column: s.column, d2: s.d2 || undefined, i: art.classes[c.id].at[`${s.icon.sheet}:${s.icon.frame}`] })),
        notes: panelNotes(c).map((n) => ({ text: n.text, refs: n.refs })),
      },
      odd: c.oddities.map((g) => ({ kind: g.kind, title: g.title, items: g.items.map((i) => ({ text: i.text, refs: i.refs })) })),
    })),
    /** The T panel in its art's pixels (d2hud.ts TREE and TABS; style.css .tree 320 × 432; ui.json's 48 px icons). */
    geo: { w: 320, h: 432, icon: full.panel.iconSize, tree: full.panel.tree, tabs: full.panel.tabs },
    checks: { total: full.checks.total, failed: full.checks.failed.length },
  };
  for (const c of page.classes) for (const s of c.panel.slots) if (typeof s.i !== 'number') throw new Error(`${c.id}/${s.id}: no icon in its strip`);
  if (full.checks.failed.length) throw new Error(`checks failed: ${full.checks.failed.join('; ')}`);

  const sum = (f) => full.classes.reduce((n, c) => n + f(c), 0);
  const totals = {
    skills: sum((c) => c.counts.skills),
    evolutions: sum((c) => c.counts.evolutions),
    chains: sum((c) => c.counts.chains),
    own: sum((c) => c.counts.ownPassives),
    mods: sum((c) => c.counts.mods),
  };
  const totalsHtml = `<b>7</b> classes · <b>${totals.skills}</b> skills, <b>${totals.evolutions}</b> of them evolutions on <b>${totals.chains}</b> paths · <b>${totals.own}</b> class passives and <b>5</b> shared · <b>${totals.mods}</b> skill modifiers`;
  const checksText = `${fmt(full.checks.total)} checks on the data passed: every evolution’s target and catalyst exist and belong to the class (or are shared), every evolution has one level and exactly one base and is never offered on level-ups, no path loops, every skill has a tree and a required level and a line for each of its levels, every skill with modifiers has two or three, and every name has its Korean.`;

  // ——— Modifier points: the Horadric Codex's numbers (codexDrop.ts, skillModSave.ts) ———
  const mp = full.rules.modPoints;
  const pc = (x) => `${Number((x * 100).toFixed(2))}%`;
  const modPointsText = `Each Horadric Codex you read gives your class one point, up to ${mp.max}. A champion drops one ${pc(mp.chance.champion)} of the time, a unique ${pc(mp.chance.boss)} and an act boss ${pc(mp.chance.actBoss)}, never two in a run. Magic Find raises the chance, and each run without one adds ${pc(mp.luckStep)} of it, up to ${mp.luckMost} times the chance.`;

  // ——— What's new since the published version (published-data.json, written by --stamp) ———
  const PUBLISHED_DATA = fileURLToPath(new URL('published-data.json', import.meta.url));
  const now = snapshotOf(full, null);
  const news = existsSync(PUBLISHED_DATA) ? whatsNew(JSON.parse(readFileSync(PUBLISHED_DATA, 'utf8')), now, { ...CLASS_NAMES, shared: 'Shared passives' }) : null;
  /** Each kind's words, in the order listed: first what was added, removed or moved, then the lines whose text changed. */
  const NEWS_KINDS = {
    added: ['addition', 'additions'],
    removed: ['removal', 'removals'],
    renamed: ['new name', 'new names'],
    levels: ['level change', 'level changes'],
    evolutions: ['evolution change', 'evolution changes'],
    modifiers: ['modifier added or removed', 'modifiers added or removed'],
  };
  const NEWS_TEXT = { descriptions: ['description', 'descriptions'], modtext: ['modifier line', 'modifier lines'] };
  const NEWS_ORDER = Object.keys(NEWS_KINDS);
  const plural = (n, [one, many]) => `${n} ${n === 1 ? one : many}`;
  function newsItem(i) {
    const lines = [];
    if (i.from) lines.push(`<span class="was"><span class="lbl">Was</span> ${esc(i.from)}</span>`, `<span class="now"><span class="lbl">Now</span> ${esc(i.to)}</span>`);
    else if (i.to) lines.push(`<span class="now">${esc(i.to)}</span>`);
    return `<li><span class="what">${esc(i.text)}</span>${lines.join('')}</li>`;
  }
  function newsHtml() {
    if (!news) return '';
    const since = `Version ${news.since.version}`;
    const all = news.groups.flatMap((g) => g.items);
    const total = (kind) => all.filter((i) => i.kind === kind).length;
    const groups = news.groups.map((g) => {
      const structural = g.items.filter((i) => NEWS_KINDS[i.kind]).sort((a, b) => NEWS_ORDER.indexOf(a.kind) - NEWS_ORDER.indexOf(b.kind));
      const counts = NEWS_ORDER.map((k) => [k, structural.filter((i) => i.kind === k).length]).filter(([, n]) => n);
      const text = Object.entries(NEWS_TEXT).map(([kind, words]) => [kind, words, g.items.filter((i) => i.kind === kind)]).filter(([, , items]) => items.length);
      const summary = [...counts.map(([k, n]) => plural(n, NEWS_KINDS[k])), ...text.map(([, words, items]) => `${plural(items.length, words)} changed`)].join(', ');
      const lists = text.map(([, words, items]) => `<details class="news-text"><summary>${plural(items.length, words)} changed, each as it was and is now</summary><ul>${items.map(newsItem).join('')}</ul></details>`);
      return `<details class="news-group"><summary><b>${esc(g.name)}</b> <span>${summary}</span></summary>${structural.length ? `<ul>${structural.map(newsItem).join('')}</ul>` : ''}${lists.join('')}</details>`;
    });
    const kinds = NEWS_ORDER.map((k) => [k, total(k)]).filter(([, n]) => n);
    const sentences = [];
    if (kinds.length) sentences.push(`${kinds.map(([k, n]) => plural(n, NEWS_KINDS[k])).join(', ')}.`);
    if (total('descriptions') || total('modtext')) sentences.push(`The text of ${plural(total('descriptions'), NEWS_TEXT.descriptions)} and ${plural(total('modtext'), NEWS_TEXT.modtext)} changed.`);
    if (!['added', 'removed', 'levels', 'evolutions', 'modifiers'].some(total)) sentences.push('No skill, passive or modifier was added or removed, and no level or evolution changed.');
    const lead = groups.length ? sentences.join(' ') : `No skill, passive or modifier has changed since ${since}.`;
    return `<section class="box news" id="news" aria-labelledby="news-h">
        <h2 id="news-h">What’s new since ${since}</h2>
        <p class="news-note">What the game changed from build ${esc(news.since.build)}, shown in ${since} of this page, to build ${esc(full.build)}. ${lead}</p>
        ${groups.join('')}
      </section>`;
  }

  const tabsHtml = page.classes
    .map((c, i) => `<button type="button" class="tab" role="tab" id="tab-${c.id}" data-cls="${c.id}" aria-controls="view" aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">${esc(c.name)}</button>`)
    .join('');
  // Inside a script element: no "<" at all, so nothing in the data can close it.
  const json = JSON.stringify(page).replace(/</g, '\\u003c');

  const html = template
    .replaceAll('{{BUILD}}', esc(full.build))
    .replaceAll('{{DATE}}', esc(full.buildDate))
    .replaceAll('{{COMMIT_SHORT}}', esc(full.commit.slice(0, 8)))
    .replaceAll('{{TOTALS}}', totalsHtml)
    .replaceAll('{{CHECKS}}', esc(checksText))
    .replaceAll('{{MOD_POINTS}}', esc(modPointsText))
    .replace('{{WHATS_NEW}}', () => newsHtml())
    .replaceAll('{{TABS}}', tabsHtml)
    .replace('{{DATA}}', () => json);
  if (/\{\{[A-Z_]+\}\}/.test(html)) throw new Error('a placeholder is left');
  writeFileSync(join(out, 'skill-evolutions.html'), html);

  // ——— findings.md: the same facts, one line a class under each kind ———
  /** What each kind means, once, in plain words. */
  const KIND_NOTES = {
    'catalyst-opens-later': 'The evolution opens at the higher of its own and its catalyst’s required level (upgrades.ts evolutionState).',
    'base-maxes-after-opening': 'A skill’s level can’t pass character level − required level + 1 (upgrades.ts levelCap), so the base reaches max later than the level the game shows for the step.',
    'first-card-exception': 'reqLevels.ts FIRST_CARD_EXCEPTIONS: open from level 1 everywhere (upgrades.ts requiredLevel).',
    'one-catalyst-several': 'One level of the passive counts for every evolution it catalyses; a chest evolves one ready skill at a time.',
    'element-changes': 'Element decides which mastery and which +element gear raise the skill.',
    'own-evolution-synergy-left-out':
      'skills.ts listSynergies drops an Amazon’s, a Barbarian’s or a Paladin’s skill’s own evolutions from its D2 synergies, though since HOR-1073 a non-`keeps` base can be learned again beside its evolution; the four casters’ skills count them, a level each (HOR-4340). Checked with synergyBonus: 0 from the evolution. Listed as base: dropped sources.',
  };
  const ORDER = [
    'evolution-not-above-base',
    'catalyst-opens-later',
    'base-maxes-after-opening',
    'first-card-exception',
    'one-catalyst-several',
    'element-changes',
    'own-evolution-synergy-left-out',
  ];
  const kinds = ORDER.map((kind) => ({ kind, title: full.classes.flatMap((c) => c.oddities).find((g) => g.kind === kind)?.title })).filter((k) => k.title);
  const lines = [
    '# Skill evolutions: findings',
    '',
    `Data: D2 Survivors \`${full.branch}\` at \`${full.commit.slice(0, 8)}\` (build ${full.build}, ${full.buildDate}), read from the game's code by \`tools/skill-chart/extract.ts\`. Facts only.`,
    '',
    `## Checks: ${fmt(full.checks.total)}, all passed`,
    '',
    '- Every `evolution.into` is a skill of the same class, marked evolved; every catalyst is the class’s own passive or a shared one (none from another class).',
    '- Every evolution has one level, exactly one base (no two bases evolve into one skill) and is never offered on level-ups; no path loops.',
    '- Every skill has a tree (page 1-3) and a required level; no evolution’s required level is at or below its base’s.',
    '- Every skill and passive name has an exact Korean entry in `ko.json`; every level’s description renders, with a recharge for each of a skill’s levels.',
    '- A base learned again beside its evolution gets 0 synergy from it (checked with the game’s `synergyBonus`).',
    '',
    '## Oddities',
    '',
  ];
  for (const k of kinds) {
    lines.push(`### ${k.title}`, '');
    if (KIND_NOTES[k.kind]) lines.push(KIND_NOTES[k.kind], '');
    for (const c of full.classes) {
      const g = c.oddities.find((o) => o.kind === k.kind);
      if (!g) continue;
      if (g.items.length === 1) lines.push(`- ${c.name}: ${g.items[0].text}.`);
      else lines.push(`- ${c.name}:`, ...g.items.map((i) => `  - ${i.text}.`));
    }
    lines.push('');
  }
  lines.push('## The T panel', '', 'From the game’s own layout (d2hud.ts layoutTree, run as it is) and ui.json’s icons: every skill and class passive is on its tree’s page, no two share a slot.', '');
  for (const c of full.classes) {
    const notes = panelNotes(c);
    if (notes.length === 1) lines.push(`- ${c.name}: ${notes[0].text}`);
    else if (notes.length) lines.push(`- ${c.name}:`, ...notes.map((n) => `  - ${n.text}`));
  }
  lines.push('');
  lines.push('## Other facts', '');
  lines.push(
    `- Class passives that catalyse no evolution: ${full.classes.map((c) => `${c.name} ${c.counts.ownPassives - c.counts.ownCatalysts} of ${c.counts.ownPassives}`).join(', ')}.`,
    `- Shared passives used as catalysts: ${full.classes.map((c) => `${c.name} ${c.counts.sharedCatalysts}`).join(', ')} (of 5).`,
    `- Base skills that don't evolve: ${full.classes.map((c) => `${c.name} ${c.counts.noEvolution} of ${c.counts.base}`).join(', ')}.`,
    `- Paths whose base can't be learned again once it evolves (\`keeps\`): ${full.classes
      .flatMap((c) => c.chains.filter((ch) => !ch.returns).map((ch) => `${c.skills.find((s) => s.id === ch.root).name} (${c.name})`))
      .join(', ')}.`,
    `- Longest paths, 4 skills: ${full.classes
      .flatMap((c) => c.chains.filter((ch) => ch.steps.length >= 4).map((ch) => ch.steps.map((st) => c.skills.find((s) => s.id === st.id).name).join(' → ')))
      .join('; ')}.`,
    '',
  );
  writeFileSync(join(out, 'findings.md'), lines.join('\n'));

  const hash = createHash('sha256')
    .update(JSON.stringify({ page: { ...page, build: undefined, buildDate: undefined, commit: undefined }, modPointsText, template, art: art.files.map((f) => [f.path, f.sha256]) }))
    .digest('hex');
  return { html, json, hash, findings: lines.length, snapshot: now, news };
}
