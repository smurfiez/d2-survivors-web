// The wiki's pages as HTML (HOR-3881): one per class, skill and passive, the Terror tiers' page and the front pages,
// from data.ts's WikiData. Each is a page of the site like the FAQ: chrome.ts draws its header bar, footer and tags
// (the <!--site:...--> marks), Vite bundles its script (wiki.ts) and style. Every line is in both languages, the page's
// shown (data-in, site.css). Runs in Node, through Vite's module loader (tools/wiki/extract.ts) and in the tests: no DOM.
import type { Both, TierRow, WikiClass, WikiData, WikiPassive, WikiSkill } from './data.ts';
import { CLASS_NOTES } from './pages/classes/index.ts';
import { WRITTEN } from './pages/index.ts';
import { changesSince, snapshotOf, type Published } from './snapshot.ts';
import { skillRules } from './pages/skills.ts';
import { terrorRules, terrorWalls } from './pages/terror.ts';
import type { Group, Section, Table, WrittenPage } from './pages/types.ts';
import { COMING, CRAFT_LINES_TEXT, ELEMENTS, GROUPS, ITEMS_TEXT, JEWELS_TEXT, RUNEWORD_GROUPS, RUNEWORD_TYPES, RUNEWORDS_TEXT, WIKI, type Line } from './text.ts';
import { MAX_LEVEL } from '../game/config.ts';

/** A page: its path under the site's root ("wiki/skills/sorceress/"), always ending in a slash, and its HTML. */
export interface WikiPage {
  path: string;
  html: string;
}

/** A search entry: names in both languages, the page's path, its kind and its class. */
export interface SearchEntry {
  en: string;
  ko: string | null;
  path: string;
  kind: 'page' | 'class' | 'skill' | 'passive';
  cls?: Both;
}

const esc = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A line of the game's or the wiki's, in both languages: the Korean beside the English where there is one. */
function t(line: Both | Line, tag = 'span') {
  if (!line.ko || line.ko === line.en) return esc(line.en);
  return `<${tag} data-in="en">${esc(line.en)}</${tag}><${tag} data-in="ko" lang="ko">${esc(line.ko)}</${tag}>`;
}
/** A written rule in both languages, its HTML (<b>) kept. */
const rule = (line: Line, tag = 'span') => `<${tag} data-in="en">${line.en}</${tag}><${tag} data-in="ko" lang="ko">${line.ko}</${tag}>`;

const ROOT = 'wiki/';
const SKILLS = `${ROOT}skills/`;
const TERROR = `${ROOT}terror/`;
const classPath = (c: WikiClass) => `${SKILLS}${c.id}/`;
const SHARED = `${SKILLS}all-classes/`;
const UNIQUES = `${ROOT}items/uniques/`;
const SETS = `${ROOT}items/sets/`;

/** A link from the page at `from` to the page at `to`, both under the site's root. */
const rel = (from: string, to: string) => '../'.repeat(from.split('/').filter(Boolean).length) + to;

/** A skill's or passive's icon: wiki.ts paints D2's from the hosted files; without them, its element's colour and initial. */
function icon(name: string, element: string, size: 'm' | 'l' = 'm') {
  return `<span class="wiki-icon wiki-icon-${size}" data-icon="${esc(name)}" data-el="${esc(element)}" aria-hidden="true"><span>${esc(name.slice(0, 1))}</span></span>`;
}

const sec = (seconds: number) => (seconds >= 10 ? seconds.toFixed(1) : seconds.toFixed(2)).replace(/\.?0+$/, '');
const mult = (x: number) => `${x >= 10 ? x.toFixed(1) : x.toFixed(2)}×`;
const num = (x: number) => Math.round(x).toLocaleString('en-US');

interface Crumb {
  label: Line | Both;
  path: string;
}

interface Shell {
  path: string;
  title: Line | Both;
  sub: Line | Both;
  description: string;
  crumbs: Crumb[];
  body: string;
  build: string;
  /** Data for wiki.ts, as JSON in the page. */
  data?: unknown;
}

/** A link of the side contents: a page's name and path. */
interface TocLink {
  label: Line | Both;
  path: string;
}

/** A fold of the side contents: a class (its page, then its skill trees' skills and passives) or the shared passives. */
interface TocFold {
  label: Line | Both;
  /** Its own page. */
  path: string;
  /** The path its pages are under: the fold is open on each of them. */
  under: string;
  /** Its pages under a heading each: a skill tree's name, or none. */
  parts: { head: Line | Both | null; links: TocLink[] }[];
}

/** A group of the side contents, as the front page's: its pages, then its folds. */
interface TocGroup {
  label: Line;
  links: TocLink[];
  folds: TocFold[];
}

/** Every page of the wiki by group, for the side contents on each page (tocHtml); renderWiki sets it before writing any page. */
let toc: TocGroup[] = [];

/** The side contents from `from`: every group's pages, the class it's under folded open, its own page marked with its sections under it. */
function tocHtml(from: string, body: string) {
  // The page's own sections, from its body (section()): their anchors under its link, once it has two or more.
  const outline = [...body.matchAll(/<section id="([^"]+)"><h2>([\s\S]*?)<\/h2>/g)];
  const here = outline.length > 1 ? `<ul class="wiki-toc-here">${outline.map(([, id, title]) => `<li><a href="#${id}">${title}</a></li>`).join('')}</ul>` : '';
  const link = (l: TocLink) => (l.path === from ? `<li><a href="${rel(from, l.path)}" aria-current="page">${t(l.label)}</a>${here}</li>` : `<li><a href="${rel(from, l.path)}">${t(l.label)}</a></li>`);
  const fold = (f: TocFold) =>
    `<li><details class="wiki-toc-fold"${from.startsWith(f.under) ? ' open' : ''}><summary><a href="${rel(from, f.path)}"${f.path === from ? ' aria-current="page"' : ''}>${t(f.label)}</a></summary>${f.path === from ? here : ''}${f.parts
      .map((part) => `${part.head ? `<p class="wiki-toc-sub">${t(part.head)}</p>` : ''}<ul>${part.links.map(link).join('')}</ul>`)
      .join('')}</details></li>`;
  return `<nav class="wiki-toc" id="wiki-toc" aria-label="${esc(WIKI.contents.en)}"><a class="wiki-toc-home" href="${rel(from, ROOT)}"${from === ROOT ? ' aria-current="page"' : ''}>${t(WIKI.wikiTitle)}</a>${toc
    .map((g) => `<div class="wiki-toc-group"><p class="wiki-toc-head">${t(g.label)}</p><ul>${g.links.map(link).join('')}${g.folds.map(fold).join('')}</ul></div>`)
    .join('')}</nav>`;
}

/** The side contents' groups from `d`: the front page's cards by group, and under Skills a fold for each class and one for the shared passives. */
function tocOf(d: WikiData): TocGroup[] {
  const byReq = <T extends { req: number; name: Both }>(xs: T[]) => [...xs].sort((a, b) => a.req - b.req || a.name.en.localeCompare(b.name.en));
  const classFold = (c: WikiClass): TocFold => ({
    label: c.name,
    path: classPath(c),
    under: classPath(c),
    parts: [
      ...c.trees.map((tree, i) => ({
        head: tree,
        links: [...byReq(c.skills.filter((s) => s.tree === i + 1)), ...byReq(c.passives.filter((p) => p.tree === i + 1))].map((x) => ({ label: x.name, path: `${classPath(c)}${x.slug}/` })),
      })),
      ...(c.passives.some((p) => !p.tree) ? [{ head: WIKI.passives, links: byReq(c.passives.filter((p) => !p.tree)).map((p) => ({ label: p.name, path: `${classPath(c)}${p.slug}/` })) }] : []),
    ],
  });
  const shared: TocFold = { label: WIKI.sharedPassives, path: `${SKILLS}#shared`, under: SHARED, parts: [{ head: null, links: byReq(d.shared).map((p) => ({ label: p.name, path: `${SHARED}${p.slug}/` })) }] };
  return (Object.keys(GROUPS) as Group[]).map((g) => ({
    label: GROUPS[g],
    links: frontCards()
      .filter((c) => c.group === g)
      .map((c) => ({ label: c.title, path: c.path })),
    folds: g === 'skills' ? [...d.classes.map(classFold), shared] : [],
  }));
}

/** The page around `body`: the site's marks for chrome.ts, the side contents, the wiki's nav and search, the heading. */
function shell(s: Shell) {
  const up = rel(s.path, '');
  // The front page is the wiki itself: its tab says so once.
  const front = s.path === ROOT;
  const titleEn = front ? `${WIKI.wiki.en} · D2 Survivors` : `${s.title.en} · ${WIKI.wiki.en} · D2 Survivors`;
  const titleKo = front ? `${WIKI.wiki.ko} · D2 Survivors` : `${s.title.ko ?? s.title.en} · ${WIKI.wiki.ko} · D2 Survivors`;
  const crumbs = [{ label: WIKI.wiki, path: ROOT }, ...s.crumbs]
    .map((c) => (c.path === s.path ? `<span aria-current="page">${t(c.label)}</span>` : `<a href="${rel(s.path, c.path)}">${t(c.label)}</a>`))
    .join('<span class="wiki-sep" aria-hidden="true">›</span>');
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <title>${esc(titleEn)}</title>
    <meta name="description" content="${esc(s.description)}" />
    <!-- Written by src/wiki/build.ts from the game's code (HOR-3881): edit src/wiki/, not this file. -->
    <!--site:head-->
    <!--site:seo-->
    <link rel="icon" type="image/png" sizes="32x32" href="${up}favicon-32.png" />
    <link rel="icon" type="image/png" sizes="48x48" href="${up}favicon-48.png" />
    <link rel="apple-touch-icon" href="${up}apple-touch-icon.png" />
    <meta name="theme-color" content="#11151b" />
    <script type="module" src="/src/wiki/wiki.ts"></script>
  </head>
  <body class="site doc-page wiki" data-title-en="${esc(titleEn)}" data-title-ko="${esc(titleKo)}">
    <!--site:bar-->
    <main class="doc wiki-main">
      <aside class="wiki-side">
        <button type="button" class="wiki-side-toggle" aria-expanded="false" aria-controls="wiki-toc">${t(WIKI.contents)}</button>
        ${tocHtml(s.path, s.body)}
      </aside>
      <div class="wiki-page">
      <nav class="wiki-nav" aria-label="${esc(WIKI.wiki.en)}">
        <div class="wiki-crumbs">${crumbs}</div>
        <div class="wiki-search">
          <input type="search" class="wiki-search-input" autocomplete="off" spellcheck="false" data-ph-en="${esc(WIKI.search.en)}" data-ph-ko="${esc(WIKI.search.ko)}" placeholder="${esc(WIKI.search.en)}" aria-label="${esc(WIKI.search.en)}" />
          <div class="wiki-search-results" hidden data-none-en="${esc(WIKI.noResults.en)}" data-none-ko="${esc(WIKI.noResults.ko)}"></div>
        </div>
      </nav>
      <div class="doc-head">
        <h1 class="doc-title">${t(s.title)}</h1>
        <p class="doc-sub">${t(s.sub)}</p>
      </div>
      <article class="doc-body wiki-body">
${s.body.replace(/href="@([^"]*)"/g, (_whole, to: string) => `href="${rel(s.path, to)}"`)}
        <p class="wiki-build quiet">${t(WIKI.build)} ${esc(s.build)}.</p>
      </article>
      </div>
    </main>
    <!--site:footer-->${s.data === undefined ? '' : `\n    <script type="application/json" id="wiki-data">${JSON.stringify(s.data).replace(/</g, '\\u003c')}</script>`}
  </body>
</html>
`;
}

const section = (id: string, title: Line | Both, body: string) => `<section id="${id}"><h2>${t(title)}</h2>${body}</section>`;
const rules = (lines: Line[]) => `<ul class="wiki-rules">${lines.map((l) => `<li>${rule(l)}</li>`).join('')}</ul>`;
const facts = (rows: [Line | Both, string][]) => `<dl class="wiki-facts">${rows.map(([k, v]) => `<div><dt>${t(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;

/** Everything a skill or passive page links by id: the class's skills and passives and the shared passives. */
type Named = { id: string; name: Both; path: string; icon: string; element: string };

function lookup(d: WikiData, c: WikiClass): Map<string, Named> {
  const map = new Map<string, Named>();
  for (const s of c.skills) map.set(s.id, { id: s.id, name: s.name, path: `${classPath(c)}${s.slug}/`, icon: s.icon, element: s.element });
  for (const p of c.passives) map.set(p.id, { id: p.id, name: p.name, path: `${classPath(c)}${p.slug}/`, icon: p.icon, element: 'passive' });
  for (const p of d.shared) map.set(p.id, { id: p.id, name: p.name, path: `${SHARED}${p.slug}/`, icon: p.icon, element: 'passive' });
  return map;
}

const chip = (from: string, x: Named | undefined) => (x ? `<a class="wiki-chip" href="${rel(from, x.path)}">${icon(x.icon, x.element)}${t(x.name)}</a>` : '');

function modsBlock(mods: WikiSkill['mods']) {
  if (!mods.length) return '';
  return section(
    'mods',
    WIKI.mods,
    `<p class="quiet">${t(WIKI.modsNote)}</p><ul class="wiki-mods">${mods.map((m) => `<li><strong>${t(m.name)}</strong> ${t(m.describe)}</li>`).join('')}</ul>`,
  );
}

/** A skill's or passive's written notes from its class's (pages/classes/), as "In this game". */
function notesBlock(d: WikiData, c: WikiClass, id: string) {
  const notes = CLASS_NOTES[c.id]?.notes(d)[id];
  return notes?.length ? section('notes', WIKI.inThisGame, rules(notes)) : '';
}

function skillPage(d: WikiData, c: WikiClass, s: WikiSkill, build: string): WikiPage {
  const path = `${classPath(c)}${s.slug}/`;
  const named = lookup(d, c);
  const element = ELEMENTS[s.element] ?? { en: s.element, ko: s.element };
  const tree = c.trees[s.tree - 1];
  const max = s.levels.at(-1)!;
  const kind = s.evolved ? WIKI.evolution : WIKI.skill;
  const head = `<div class="wiki-hero">${icon(s.icon, s.element, 'l')}<div>${facts([
    [kind, `${t(c.name)} · ${t(tree)}`],
    [WIKI.element, t(element)],
    [WIKI.required, `${s.req}${s.reqD2 !== null && s.reqD2 !== s.req ? ` <span class="quiet">(${t(WIKI.requiredD2)}: ${s.reqD2})</span>` : ''}`],
    [WIKI.maxLevel, String(s.maxLevel)],
  ])}</div></div>`;
  const what = section(
    'what',
    WIKI.whatItDoes,
    s.maxLevel === 1
      ? `<p>${t(s.levels[0].text)}</p>`
      : facts([
          [WIKI.atLevel1, t(s.levels[0].text)],
          [WIKI.atMax, t(max.text)],
        ]) + (s.caveat ? `<p class="wiki-note">${t(s.caveat)}</p>` : ''),
  );
  let evo = '';
  if (s.evolved || s.evolution) {
    const parts: string[] = [];
    const base = c.skills.find((x) => x.id === s.evolvesFrom[0]);
    if (s.evolved) {
      parts.push(`<p>${t(WIKI.onlyChest)}</p>`);
      parts.push(
        facts([
          [WIKI.evolvesFrom, s.evolvesFrom.map((id) => chip(path, named.get(id))).join(' ')],
          ...(base?.evolution
            ? ([
                [WIKI.catalyst, chip(path, named.get(base.evolution.passive))],
                [WIKI.opensAt, String(base.evolution.opensAt)],
              ] as [Line, string][])
            : []),
        ]),
      );
    }
    if (s.evolution) {
      const note = s.evolved && base ? { en: WIKI.again.en.replace('{base}', base.name.en), ko: WIKI.again.ko.replace('{base}', base.name.ko ?? base.name.en) } : s.evolution.keeps ? WIKI.keeps : WIKI.returns;
      parts.push(
        `${s.evolved ? `<h3>${t(WIKI.evolvesInto)}</h3>` : ''}<div class="wiki-path">${chip(path, named.get(s.id))}<span class="wiki-arrow" aria-hidden="true">→</span>${chip(path, named.get(s.evolution.into))}</div>` +
          facts([
            [WIKI.catalyst, chip(path, named.get(s.evolution.passive))],
            [WIKI.opensAt, String(s.evolution.opensAt)],
          ]) +
          `<p class="quiet">${t(note)}</p>`,
      );
    }
    evo = section('evolution', WIKI.evolution, parts.join(''));
  }
  const synergies = s.synergies.length
    ? section('synergies', WIKI.synergies, `<p class="quiet">${t(WIKI.synergiesNote)}</p><ul class="wiki-plain">${s.synergies.map((x) => `<li>${t(x)}</li>`).join('')}</ul>`)
    : '';
  const levels =
    s.maxLevel > 1
      ? section(
          'levels',
          WIKI.everyLevel,
          `<div class="wiki-scroll"><table class="wiki-table wiki-levels"><thead><tr><th>${t(WIKI.level)}</th><th>${t(WIKI.whatItDoes)}</th><th>${t(WIKI.recharge)}</th></tr></thead><tbody>${s.levels
            .map((l) => `<tr><td>${l.level}</td><td>${t(l.text)}</td><td>${l.recharge === null ? '—' : `${sec(l.recharge)}${t(WIKI.seconds)}`}</td></tr>`)
            .join('')}</tbody></table></div><p class="quiet">${t(WIKI.rechargeNote)}</p>`,
        )
      : '';
  return {
    path,
    html: shell({
      path,
      title: s.name,
      sub: { en: `${c.name.en} · ${tree.en}`, ko: `${c.name.ko ?? c.name.en} · ${tree.ko ?? tree.en}` },
      description: `${s.name.en}, the ${c.name.en}'s ${s.evolved ? 'evolution' : 'skill'} in D2 Survivors: ${s.levels[0].text.en}`,
      crumbs: [
        { label: WIKI.skills, path: SKILLS },
        { label: c.name, path: classPath(c) },
        { label: s.name, path },
      ],
      body: head + what + notesBlock(d, c, s.id) + evo + synergies + modsBlock(s.mods) + levels,
      build,
    }),
  };
}

function passivePage(d: WikiData, c: WikiClass | null, p: WikiPassive, build: string): WikiPage {
  const path = c ? `${classPath(c)}${p.slug}/` : `${SHARED}${p.slug}/`;
  const catalysis = p.catalyses.map((x) => {
    const cls = d.classes.find((k) => k.skills.some((s) => s.id === x.from))!;
    const named = lookup(d, cls);
    return `<li>${c ? '' : `<span class="quiet">${t(cls.name)}</span> `}<span class="wiki-path">${chip(path, named.get(x.from))}<span class="wiki-arrow" aria-hidden="true">→</span>${chip(path, named.get(x.into))}</span></li>`;
  });
  const tree = c && p.tree ? c.trees[p.tree - 1] : null;
  const head = `<div class="wiki-hero">${icon(p.icon, 'passive', 'l')}<div>${facts([
    [WIKI.passive, c ? `${t(c.name)}${tree ? ` · ${t(tree)}` : ''}` : t(WIKI.sharedPassives)],
    [WIKI.required, String(p.req)],
    [WIKI.maxLevel, String(p.maxLevel)],
  ])}</div></div>`;
  const levels =
    p.maxLevel > 1 && p.levels.some((l) => l.text.en !== p.describe.en)
      ? section(
          'levels',
          WIKI.everyLevel,
          `<div class="wiki-scroll"><table class="wiki-table wiki-levels"><thead><tr><th>${t(WIKI.level)}</th><th>${t(WIKI.whatItDoes)}</th></tr></thead><tbody>${p.levels
            .map((l) => `<tr><td>${l.level}</td><td>${t(l.text)}</td></tr>`)
            .join('')}</tbody></table></div>`,
        )
      : '';
  return {
    path,
    html: shell({
      path,
      title: p.name,
      sub: c ? { en: `${c.name.en} · ${WIKI.passive.en}`, ko: `${c.name.ko ?? c.name.en} · ${WIKI.passive.ko}` } : WIKI.sharedNote,
      description: `${p.name.en}, ${c ? `the ${c.name.en}'s passive` : 'a passive every class has'} in D2 Survivors: ${p.describe.en}`,
      crumbs: [{ label: WIKI.skills, path: SKILLS }, ...(c ? [{ label: c.name, path: classPath(c) }] : [{ label: WIKI.sharedPassives, path: SKILLS }]), { label: p.name, path }],
      body:
        head +
        section('what', WIKI.whatItDoes, `<p>${t(p.describe)}</p>`) +
        (c ? notesBlock(d, c, p.id) : '') +
        (catalysis.length ? section('catalyst', WIKI.catalystOf, `<ul class="wiki-plain">${catalysis.join('')}</ul>`) : '') +
        modsBlock(p.mods) +
        levels,
      build,
    }),
  };
}

/** A row of a class page's list: icon, name, required level, max level. */
function listRow(from: string, x: Named, req: number, max: number, extra = '') {
  return `<li><a class="wiki-row" href="${rel(from, x.path)}">${icon(x.icon, x.element)}<span class="wiki-row-name">${t(x.name)}${extra}</span><span class="wiki-row-meta">${req} · ${max}</span></a></li>`;
}

function classPage(d: WikiData, c: WikiClass, build: string): WikiPage {
  const path = classPath(c);
  const named = lookup(d, c);
  const trees = c.trees
    .map((tree, i) => {
      const skills = c.skills.filter((s) => s.tree === i + 1).sort((a, b) => a.req - b.req || a.name.en.localeCompare(b.name.en));
      const passives = c.passives.filter((p) => p.tree === i + 1).sort((a, b) => a.req - b.req);
      return `<div class="wiki-tree"><h3>${t(tree)}</h3><p class="wiki-row-head quiet"><span>${t(WIKI.skill)}</span><span>${t(WIKI.required)} · ${t(WIKI.maxLevel)}</span></p><ul class="wiki-list">${[
        ...skills.map((s) => listRow(path, named.get(s.id)!, s.req, s.maxLevel, s.evolved ? ` <span class="wiki-tag">${t(WIKI.evolution)}</span>` : '')),
        ...passives.map((p) => listRow(path, named.get(p.id)!, p.req, p.maxLevel, ` <span class="wiki-tag">${t(WIKI.passive)}</span>`)),
      ].join('')}</ul></div>`;
    })
    .join('');
  const loose = c.passives.filter((p) => !p.tree);
  const chains = c.skills
    .filter((s) => s.evolution && !s.evolved)
    .map((root) => {
      const steps = [root];
      for (let at = root; at.evolution; ) {
        const next = c.skills.find((x) => x.id === at.evolution!.into);
        if (!next || steps.includes(next)) break;
        steps.push(next);
        at = next;
      }
      return `<li class="wiki-path">${steps
        .map((s, i) => (i ? `<span class="wiki-arrow" aria-hidden="true">→</span><span class="wiki-via">${chip(path, named.get(steps[i - 1].evolution!.passive))}</span>` : '') + chip(path, named.get(s.id)))
        .join('')}</li>`;
    });
  return {
    path,
    html: shell({
      path,
      title: c.name,
      sub: c.blurb,
      description: `The ${c.name.en}'s skills, passives and evolutions in D2 Survivors.`,
      crumbs: [
        { label: WIKI.skills, path: SKILLS },
        { label: c.name, path },
      ],
      body:
        (CLASS_NOTES[c.id] ? sectionsHtml(CLASS_NOTES[c.id]!.overview(d)) : '') +
        `<div class="wiki-trees">${trees}</div>` +
        (loose.length ? section('passives', WIKI.passives, `<ul class="wiki-list">${loose.map((p) => listRow(path, named.get(p.id)!, p.req, p.maxLevel)).join('')}</ul>`) : '') +
        section('evolutions', WIKI.evolutions, `<ul class="wiki-plain wiki-chains">${chains.join('')}</ul>`),
      build,
    }),
  };
}

function classCards(from: string, d: WikiData) {
  return `<ul class="wiki-cards">${d.classes
    .map((c) => `<li><a class="wiki-card" href="${rel(from, classPath(c))}"><strong>${t(c.name)}</strong><span>${t(c.blurb)}</span></a></li>`)
    .join('')}</ul>`;
}

function skillsPage(d: WikiData, build: string): WikiPage {
  const path = SKILLS;
  const shared = d.shared.map((p) => `<li><a class="wiki-row" href="${rel(path, `${SHARED}${p.slug}/`)}">${icon(p.icon, 'passive')}<span class="wiki-row-name">${t(p.name)}</span><span class="wiki-row-meta">${p.req} · ${p.maxLevel}</span></a></li>`);
  return {
    path,
    html: shell({
      path,
      title: WIKI.skills,
      sub: WIKI.skillsSub,
      description: 'Every skill, passive, evolution and skill modifier in D2 Survivors, class by class.',
      crumbs: [{ label: WIKI.skills, path }],
      body: section('classes', WIKI.classes, classCards(path, d)) + section('how', WIKI.howSkills, rules(skillRules(d))) + section('shared', WIKI.sharedPassives, `<ul class="wiki-list">${shared.join('')}</ul>`),
      build,
    }),
  };
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function terrorPage(d: WikiData, build: string): WikiPage {
  const path = TERROR;
  const tr = d.terror;
  const most = Math.max(...tr.waves.field);
  const strip = `<figure class="wiki-strip"><figcaption>${t(WIKI.wavesStrip)}</figcaption><ol>${tr.waves.field
    .map((f, i) => `<li><span class="wiki-strip-v">${f}</span><span class="wiki-strip-bar" style="height:${Math.round((f / most) * 100)}%"></span><span class="wiki-strip-k">${i + 1}</span></li>`)
    .join('')}</ol></figure>`;
  const dial = section(
    'tier',
    WIKI.anyTier,
    `<p class="quiet">${t(WIKI.anyTierNote)}</p><div class="wiki-dial"><div class="wiki-dial-top"><output class="wiki-dial-tier">${t(WIKI.tier)} 1</output><input type="range" min="1" max="100" value="1" class="wiki-dial-range" aria-label="${esc(WIKI.tier.en)}" /><div class="wiki-dial-jumps">${[1, 10, 25, 50, 75, 100]
      .map((x) => `<button type="button" data-tier="${x}">${x}</button>`)
      .join('')}</div></div><div class="wiki-tiles"></div></div>`,
  );
  const ruleSections = terrorRules(tr).map((s) => section(s.id, s.title, rules(s.rules)));
  const affixes = `<div class="wiki-scroll"><table class="wiki-table"><thead><tr><th>${t(WIKI.affix)}</th><th>${t(WIKI.fromTier)}</th></tr></thead><tbody>${tr.affixes
    .map((a) => `<tr><td>${t(a.name)}</td><td>${a.from}</td></tr>`)
    .join('')}</tbody></table></div>`;
  const milestones = [1, 5, 10, 15, 20, 25, 30, 40, 50, 60, 70, 80, 90, 100].map((x) => tr.rows.find((r) => r.tier === x)!);
  const table = section(
    'milestones',
    WIKI.milestones,
    `<div class="wiki-scroll"><table class="wiki-table wiki-num"><thead><tr><th>${t(WIKI.tier)}</th><th>${t(WIKI.monsterLevel)}</th><th>${t(WIKI.monsters)}</th><th>${t(WIKI.life)}</th><th>${t(WIKI.damage)}</th><th>${t(WIKI.experience)}</th><th>${t(WIKI.affixes)}</th></tr></thead><tbody>${milestones
      .map((r) => `<tr><td>${r.tier}</td><td>${r.monsterLevel}</td><td>${num(r.monsters)}</td><td>${mult(r.life)}</td><td>${mult(r.damage)}</td><td>${mult(r.xp)}</td><td>${r.affixes}</td></tr>`)
      .join('')}</tbody></table></div>`,
  );
  const [waves, clockRules, climb, monsters, affixRules] = ruleSections;
  const compact = (r: TierRow) => [r.tier, r.monsterLevel, r.bossLevel, r.players, r.monsters, +r.life.toFixed(3), +r.damage.toFixed(3), +r.xp.toFixed(3), r.affixes, r.itemLevel, r.magicFind, r.gold, r.items];
  return {
    path,
    html: shell({
      path,
      title: WIKI.terror,
      sub: WIKI.terrorSub,
      description: `How D2 Survivors' Terror tiers work: ${tr.waves.count} waves and the boss within ${clock(tr.limit)}, monster strength by tier, affixes, fast clears and the climb's rules.`,
      crumbs: [{ label: WIKI.terror, path }],
      body: strip + dial + waves + clockRules + climb + monsters + affixRules.replace('</section>', `${affixes}</section>`) + sectionsHtml([terrorWalls(d)]) + table,
      build,
      data: { rows: tr.rows.filter((r) => r.tier <= 100).map(compact), text: { monsters: WIKI.monsters, perWave: WIKI.perWave, monsterLevel: WIKI.monsterLevel, boss: WIKI.boss, life: WIKI.life, damage: WIKI.damage, experience: WIKI.experience, eachMonster: WIKI.eachMonster, eachHit: WIKI.eachHit, eachKill: WIKI.eachKill, affixes: WIKI.affixes, itemLevel: WIKI.itemLevel, tier: WIKI.tier, magicFind: WIKI.magicFind, gold: WIKI.gold, items: WIKI.items }, waves: tr.waves.count },
    }),
  };
}

/**
 * The empty list items.ts fills in the browser (the Uniques, Sets and Runewords pages'): its filter, its picker, the
 * loading line, and what it says without the site's d2/ files, linking the setup.
 */
function itemsBrowser(kind: 'uniques' | 'sets' | 'runewords', filter: Line) {
  const x = ITEMS_TEXT;
  return `<div class="wiki-items" data-items="${kind}">
          <div class="wiki-items-bar" hidden>
            <input type="search" class="wiki-items-filter" autocomplete="off" spellcheck="false" data-ph-en="${esc(filter.en)}" data-ph-ko="${esc(filter.ko)}" placeholder="${esc(filter.en)}" aria-label="${esc(filter.en)}" />
            <select class="wiki-items-category" aria-label="${esc(x.category.en)}"></select>
            <span class="wiki-items-count" aria-live="polite"></span>
          </div>
          <p class="wiki-items-status quiet">${t(x.loading)}</p>
          <div class="wiki-items-none" hidden><p>${t(x.needFiles)}</p><p><a class="wiki-items-setup" href="@play/setup.html">${t(x.setUp)}</a></p></div>
          <div class="wiki-items-list"></div>
        </div>`;
}

/**
 * The Runewords page's list (HOR-4450), under its rules: its heading and words, and the empty list items.ts fills in
 * the browser by item type, each runeword with its runes and properties. Every runeword is Diablo II's, from the
 * player's files: none of them is in this HTML, as on the Uniques page.
 */
function runewordsList() {
  const x = RUNEWORDS_TEXT;
  const level = (l: Line): Line => ({ en: l.en.replace('{level}', String(MAX_LEVEL)), ko: l.ko.replace('{level}', String(MAX_LEVEL)) });
  return section('list', x.title, `<p>${t(x.intro)}</p><p class="quiet">${t(level(x.boxNote))}</p>${itemsBrowser('runewords', x.filter)}`);
}

/**
 * The Items page's jewel affix list (HOR-6125), in its Sockets and jewels section: its words and the empty list items.ts
 * fills in the browser, prefixes and suffixes. Every row is Diablo II's (and this game's caster rows), drawn from the
 * game while the files are on: none of them is in this HTML, as on the Runewords page.
 */
function jewelsList() {
  const x = ITEMS_TEXT;
  return `<p>${t(JEWELS_TEXT.intro)}</p><div class="wiki-items" data-items="jewels">
          <p class="wiki-items-status quiet">${t(x.loading)}</p>
          <div class="wiki-items-none" hidden><p>${t(x.needFiles)}</p><p><a class="wiki-items-setup" href="@play/setup.html">${t(x.setUp)}</a></p></div>
          <div class="wiki-items-list"></div>
        </div>`;
}

/**
 * The Tools of the Trade page's lines (HOR-8848): its words, a class and a base picker, and the empty table
 * craftLines.ts fills in the browser from the game's code and the files, as the jewel affixes are.
 */
function craftLinesList() {
  const x = ITEMS_TEXT;
  const c = CRAFT_LINES_TEXT;
  return `<p>${t(c.intro)}</p><div class="wiki-items" data-items="craftLines">
          <div class="wiki-items-bar" hidden>
            <select class="wiki-items-category wiki-craft-class" aria-label="${esc(c.cls.en)}"></select>
            <select class="wiki-items-category wiki-craft-base" aria-label="${esc(c.base.en)}"></select>
            <span class="wiki-items-count" aria-live="polite"></span>
          </div>
          <p class="wiki-items-status quiet">${t(x.loading)}</p>
          <div class="wiki-items-none" hidden><p>${t(x.needFiles)}</p><p><a class="wiki-items-setup" href="@play/setup.html">${t(x.setUp)}</a></p></div>
          <div class="wiki-items-list"></div>
        </div>`;
}

/**
 * The Uniques or Sets page (HOR-3885): its intro and an empty list that items.ts fills in the browser from the site's
 * d2/ files, as the leaderboards draw their item boxes. Every item's properties are Diablo II's own, from the player's
 * files: never in this HTML. Without the files, the list says it needs them and links the setup.
 */
function itemsPage(kind: 'uniques' | 'sets', build: string): WikiPage {
  const path = kind === 'uniques' ? UNIQUES : SETS;
  const x = ITEMS_TEXT;
  const [title, sub, intro, filter] = kind === 'uniques' ? [x.uniques, x.uniquesSub, x.uniquesIntro, x.filterUniques] : [x.sets, x.setsSub, x.setsIntro, x.filterSets];
  const level = (l: Line): Line => ({ en: l.en.replace('{level}', String(MAX_LEVEL)), ko: l.ko.replace('{level}', String(MAX_LEVEL)) });
  // The items' own rules page, once it's written (pages/), above these two in the crumbs.
  const items = WRITTEN.find((p) => p.slug === 'items/');
  const browser = itemsBrowser(kind, filter);
  const words = { all: x.all, category: x.category, count: kind === 'uniques' ? x.countUniques : x.countSets, none: x.none, setBonuses: x.setBonuses, pieces: x.pieces, fullSet: x.fullSet };
  return {
    path,
    html: shell({
      path,
      title,
      sub,
      description:
        kind === 'uniques'
          ? 'Every unique item in D2 Survivors by category, each with its picture and item box, drawn from Diablo II’s own files.'
          : 'Every set in D2 Survivors with its pieces and set bonuses, each with its picture and item box, drawn from Diablo II’s own files.',
      crumbs: [...(items ? [{ label: items.title, path: `${ROOT}${items.slug}` }] : []), { label: title, path }],
      body: `<p>${t(intro)}</p><p class="quiet">${t(level(x.boxNote))}${kind === 'sets' ? ` ${t(x.setNote)}` : ''}</p>${browser}`,
      build,
      data: { items: { kind, words, level: MAX_LEVEL } },
    }),
  };
}

/** A card on the front page: the generated sections' and every written page's, by group. */
export interface FrontCard {
  group: Group;
  path: string;
  title: Line;
  sub: Line;
}

/** The generated sections' cards; the written pages add theirs (pages/index.ts). */
const FRONT: FrontCard[] = [
  { group: 'skills', path: SKILLS, title: WIKI.skills, sub: WIKI.skillsSub },
  { group: 'items', path: UNIQUES, title: ITEMS_TEXT.uniques, sub: ITEMS_TEXT.uniquesSub },
  { group: 'items', path: SETS, title: ITEMS_TEXT.sets, sub: ITEMS_TEXT.setsSub },
  { group: 'endgame', path: TERROR, title: WIKI.terror, sub: WIKI.terrorSub },
  { group: 'reference', path: `${ROOT}changes/`, title: WIKI.changes, sub: WIKI.changesSub },
];

/** Every line that differs from the last release's wiki (snapshot.ts), by group: what it was and what it is now. */
function changesPage(d: WikiData, published: Published | null, build: string): WikiPage {
  const path = `${ROOT}changes/`;
  let body: string;
  if (!published) body = `<p>${t(WIKI.changesFirst)}</p>`;
  else {
    const changes = changesSince(published, snapshotOf(d));
    const groups = [...new Set(changes.map((c) => c.group))];
    const val = (x: string | null) => (x === null ? `<span class="quiet">—</span>` : esc(x));
    body =
      `<p>${t(WIKI.changesSince)} <strong>${esc(published.build)}</strong>.</p>` +
      (changes.length
        ? groups
            .map((g, i) =>
              section(
                `c${i + 1}`,
                { en: g, ko: null },
                `<div class="wiki-scroll"><table class="wiki-table wiki-changes"><thead><tr><th></th><th>${t(WIKI.was)}</th><th>${t(WIKI.now)}</th></tr></thead><tbody>${changes
                  .filter((c) => c.group === g)
                  .map((c) => `<tr><td>${esc(c.what)}</td><td>${val(c.was)}</td><td>${val(c.now)}</td></tr>`)
                  .join('')}</tbody></table></div>`,
              ),
            )
            .join('')
        : `<p>${t(WIKI.changesNone)}</p>`);
  }
  return { path, html: shell({ path, title: WIKI.changes, sub: WIKI.changesSub, description: 'What changed in the D2 Survivors wiki since the last release: skills, passives, modifiers, Terror numbers and rules.', crumbs: [{ label: WIKI.changes, path }], body, build }) };
}

/** The front page's cards: the generated sections' and every written page's. */
const frontCards = (): FrontCard[] => [...FRONT, ...WRITTEN.map((p) => ({ group: p.group, path: `${ROOT}${p.slug}`, title: p.title, sub: p.sub }))];

function frontPage(d: WikiData, build: string): WikiPage {
  const path = ROOT;
  const cards = frontCards();
  const card = (c: FrontCard) => `<li><a class="wiki-card" href="${rel(path, c.path)}"><strong>${t(c.title)}</strong><span>${t(c.sub)}</span></a></li>`;
  const groups = (Object.keys(GROUPS) as Group[])
    .map((g) => {
      const mine = cards.filter((c) => c.group === g);
      return mine.length ? section(`g-${g}`, GROUPS[g], `<ul class="wiki-cards">${mine.map(card).join('')}</ul>`) : '';
    })
    .join('');
  return {
    path,
    html: shell({
      path,
      title: WIKI.wikiTitle,
      sub: WIKI.wikiSub,
      description: "The D2 Survivors wiki: how the game works, from its own code. Every class's skills, passives, evolutions and skill modifiers, the Terror tiers, and the game's rules.",
      crumbs: [],
      body:
        groups +
        section('classes', WIKI.classes, classCards(path, d)) +
        (COMING.length ? section('coming', WIKI.coming, `<ul class="wiki-plain quiet">${COMING.map((c) => `<li>${t(c)}</li>`).join('')}</ul>`) : ''),
      build,
    }),
  };
}

/** A cell of a written page's table: a line in both languages, or a plain value. */
const cell = (c: Line | string | number) => (typeof c === 'object' ? rule(c) : esc(String(c)));

function tableHtml(table: Table) {
  return `<div class="wiki-scroll"><table class="wiki-table${table.numeric ? ' wiki-num' : ''}"><thead><tr>${table.head.map((h) => `<th>${rule(h)}</th>`).join('')}</tr></thead><tbody>${table.rows
    .map((row) => `<tr>${row.map((c) => `<td>${cell(c)}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
}

/** A written page's sections: each its intro, its rules, its tables and the list the browser fills. */
export function sectionsHtml(sections: Section[]) {
  return sections
    .map((x) =>
      section(
        x.id,
        x.title,
        `${x.intro ? `<p>${rule(x.intro)}</p>` : ''}${x.rules?.length ? rules(x.rules) : ''}${(x.tables ?? []).map(tableHtml).join('')}${x.list === 'jewels' ? jewelsList() : x.list === 'craftLines' ? craftLinesList() : ''}`,
      ),
    )
    .join('');
}

function writtenPage(d: WikiData, p: WrittenPage, build: string): WikiPage {
  const path = `${ROOT}${p.slug}`;
  // A page under another written page (items/runewords/ under items/) has it in its crumbs.
  const parent = WRITTEN.find((q) => q !== p && p.slug.startsWith(q.slug));
  const crumbs = [...(parent ? [{ label: parent.title, path: `${ROOT}${parent.slug}` }] : []), { label: p.title, path }];
  const sections = p.sections(d);
  const list = p.list === 'runewords' ? runewordsList() : '';
  const data =
    p.list === 'runewords'
      ? { runewords: { words: { ...RUNEWORDS_TEXT, none: ITEMS_TEXT.none }, groups: RUNEWORD_GROUPS, types: RUNEWORD_TYPES, level: MAX_LEVEL } }
      : sections.some((x) => x.list === 'jewels')
        ? { jewels: { words: JEWELS_TEXT } }
        : sections.some((x) => x.list === 'craftLines')
          ? { craftLines: { words: CRAFT_LINES_TEXT } }
          : undefined;
  return {
    path,
    html: shell({ path, title: p.title, sub: p.sub, description: p.description, crumbs, body: sectionsHtml(sections) + list, build, ...(data && { data }) }),
  };
}

/** Every page of the wiki, and its search index, from `d` as of `build`; `published`, the last release's wiki (snapshot.ts). */
export function renderWiki(d: WikiData, build: string, published: Published | null = null): { pages: WikiPage[]; search: SearchEntry[] } {
  toc = tocOf(d);
  const pages: WikiPage[] = [frontPage(d, build), skillsPage(d, build), terrorPage(d, build), changesPage(d, published, build), itemsPage('uniques', build), itemsPage('sets', build), ...WRITTEN.map((p) => writtenPage(d, p, build))];
  const search: SearchEntry[] = [
    { en: WIKI.skills.en, ko: WIKI.skills.ko, path: SKILLS, kind: 'page' },
    { en: WIKI.terror.en, ko: WIKI.terror.ko, path: TERROR, kind: 'page' },
    { en: ITEMS_TEXT.uniques.en, ko: ITEMS_TEXT.uniques.ko, path: UNIQUES, kind: 'page' },
    { en: ITEMS_TEXT.sets.en, ko: ITEMS_TEXT.sets.ko, path: SETS, kind: 'page' },
    ...WRITTEN.map((p): SearchEntry => ({ en: p.title.en, ko: p.title.ko, path: `${ROOT}${p.slug}`, kind: 'page' })),
  ];
  for (const c of d.classes) {
    pages.push(classPage(d, c, build));
    search.push({ en: c.name.en, ko: c.name.ko, path: classPath(c), kind: 'class' });
    for (const s of c.skills) {
      pages.push(skillPage(d, c, s, build));
      search.push({ en: s.name.en, ko: s.name.ko, path: `${classPath(c)}${s.slug}/`, kind: 'skill', cls: c.name });
    }
    for (const p of c.passives) {
      pages.push(passivePage(d, c, p, build));
      search.push({ en: p.name.en, ko: p.name.ko, path: `${classPath(c)}${p.slug}/`, kind: 'passive', cls: c.name });
    }
  }
  for (const p of d.shared) {
    pages.push(passivePage(d, null, p, build));
    search.push({ en: p.name.en, ko: p.name.ko, path: `${SHARED}${p.slug}/`, kind: 'passive' });
  }
  return { pages, search };
}
