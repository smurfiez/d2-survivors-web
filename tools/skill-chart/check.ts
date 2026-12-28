// The skill chart's page check (tools/skill-chart/chart.ts, HOR-1260), without a browser: the artifact contract, the
// embedded JSON, the art files, the script's syntax (node --check), tag balance, and the page script run in a stub DOM
// over every class, both languages, search, path lighting and the tree's hover boxes, each skill's and passive's levels
// table and lines; its HTML balanced and free of undefined and NaN. Returns the problems found.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';

export function checkPage(out) {
  const html = readFileSync(join(out, 'skill-evolutions.html'), 'utf8');
  const problems = [];
  const ok = (cond, what) => {
    if (!cond) problems.push(what);
  };

  // ——— Contract ———
  ok(html.startsWith('<title>D2 Survivors Evolutions</title>\n<meta name="claude:viewport-fit-sides" content="cover">'), 'title + viewport meta at the very top');
  ok(!/<!doctype|<html[\s>]|<head[\s>]|<body[\s>]/i.test(html), 'no doctype/html/head/body tags');
  ok(!/\b(alert|confirm|prompt)\s*\(/.test(html.replace(/<script type="application\/json"[\s\S]*?<\/script>/, '')), 'no alert/confirm/prompt');
  ok(!/window\.print|download=/.test(html), 'no print or download');
  const urls = [...html.matchAll(/(?:src|href)="(https?:[^"]+)"/g)].map((m) => m[1]);
  ok(urls.every((u) => /^https:\/\/fonts\.(googleapis|gstatic)\.com(\/|$)/.test(u)), `only Google Fonts loaded: ${urls.join(', ')}`);
  ok(!/<script[^>]+src=/.test(html), 'no external scripts');
  ok(/padding-left: max\(16px, env\(safe-area-inset-left, 0px\)\)/.test(html) && /padding-right: max\(16px, env\(safe-area-inset-right, 0px\)\)/.test(html), 'side gutters');
  ok(/prefers-reduced-motion/.test(html) && /:focus-visible/.test(html), 'reduced motion and focus styles');
  ok(/color-scheme: dark/.test(html), 'color-scheme dark');

  // ——— JSON ———
  const jsonText = /<script type="application\/json" id="evo-data">([\s\S]*?)<\/script>/.exec(html)?.[1];
  let data = null;
  try {
    data = JSON.parse(jsonText);
  } catch (e) {
    problems.push(`embedded JSON: ${e.message}`);
  }
  ok(data && data.classes.length === 7, 'seven classes in the data');
  for (const c of data?.classes ?? []) {
    for (const x of [...c.skills, ...c.passives]) {
      ok(x.lv.length === x.max && x.lv.every((l) => l.t) && !!x.lv.at(-1).t, `${c.id}/${x.id}: a line for every level to its max (${x.max})`);
      if (c.skills.includes(x)) ok(x.lv.every((l) => typeof l.cd === 'number' && l.cd > 0), `${c.id}/${x.id}: a recharge at every level`);
    }
  }
  // What's new: against published-data.json, when it's there (snapshot.ts).
  ok(!/\{\{WHATS_NEW\}\}/.test(html), "What's new filled in");
    if (!data) return { problems, summary: '' };

  // ——— Art: relative files in art/, each referenced, none missing, no data: URIs, about 4 MB at most ———
  ok(!/data:(image|font|application)/.test(html), 'no data: URIs');
  const refs = new Set();
  for (const c of data?.classes ?? []) {
    for (const f of [...c.panel.pages, c.panel.tabs, c.panel.sprite.file]) refs.add(f);
    ok(c.panel.slots.every((s) => Number.isInteger(s.i) && s.i >= 0 && s.i < c.panel.sprite.count), `${c.id}: every icon's place in its strip`);
  }
  for (const f of refs) {
    ok(/^art\/[a-z0-9-]+\.webp$/.test(f), `relative art path: ${f}`);
    ok(existsSync(join(out, f)), `art file exists: ${f}`);
  }
  const artFiles = existsSync(join(out, 'art')) ? readdirSync(join(out, 'art')).map((n) => `art/${n}`) : [];
  ok(artFiles.every((f) => refs.has(f)), `every art file is used: ${artFiles.filter((f) => !refs.has(f)).join(', ')}`);
  const artBytes = artFiles.reduce((n, f) => n + statSync(join(out, f)).size, 0);
  ok(artBytes < 4 * 1024 * 1024, `art under 4 MB: ${artBytes}`);
  const webpHeader = (f) => {
    const b = readFileSync(join(out, f));
    return b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';
  };
  ok(artFiles.every(webpHeader), 'every art file is a webp');

  // ——— Script syntax ———
  const script = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  ok(script.length === 1, 'one inline script');
  const dir = mkdtempSync(join(tmpdir(), 'evo-check-'));
  writeFileSync(join(dir, 'page.js'), script[0]);
  try {
    execFileSync(process.execPath, ['--check', join(dir, 'page.js')], { stdio: 'pipe' });
  } catch (e) {
    problems.push(`node --check: ${e.stderr}`);
  }

  // ——— Tag balance ———
  const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
  function balance(src, where) {
    const stack = [];
    let i = 0;
    while (i < src.length) {
      const lt = src.indexOf('<', i);
      if (lt < 0) break;
      if (src.startsWith('<!--', lt)) {
        i = src.indexOf('-->', lt) + 3;
        continue;
      }
      const m = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)/.exec(src.slice(lt, lt + 40));
      if (!m) {
        i = lt + 1;
        continue;
      }
      // Walk the attributes, quotes and all, to the tag's end.
      let j = lt + m[0].length;
      let quote = null;
      for (; j < src.length; j++) {
        const ch = src[j];
        if (quote) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") quote = ch;
        else if (ch === '>') break;
      }
      const raw = src.slice(lt, j + 1);
      if (/=\s*[^"'\s>]+[<]/.test(raw)) problems.push(`${where}: odd attribute in ${raw.slice(0, 60)}`);
      const name = m[2].toLowerCase();
      if (m[1]) {
        const top = stack.pop();
        if (top !== name) {
          problems.push(`${where}: </${name}> closes <${top}> near ${JSON.stringify(src.slice(Math.max(0, lt - 60), lt + 20))}`);
          return;
        }
      } else if (!VOID.has(name) && !raw.endsWith('/>')) {
        if (name === 'script' || name === 'style') {
          const end = src.indexOf(`</${name}>`, j);
          i = end + name.length + 3;
          continue;
        }
        stack.push(name);
      }
      i = j + 1;
    }
    if (stack.length) problems.push(`${where}: unclosed ${stack.join(' > ')}`);
  }
  balance(html, 'page');

  // ——— Run the script in a stub DOM ———
  class ClassList {
    constructor() {
      this.s = new Set();
    }
    toggle(c, on = !this.s.has(c)) {
      if (on) this.s.add(c);
      else this.s.delete(c);
      return on;
    }
    add(c) {
      this.s.add(c);
    }
    remove(c) {
      this.s.delete(c);
    }
    contains(c) {
      return this.s.has(c);
    }
  }
  /** Elements parsed out of an HTML string: their attributes, enough for the script's selectors. */
  function parsed(src) {
    const out = [];
    for (const m of src.matchAll(/<([a-z0-9]+)((?:\s+[a-z-]+="[^"]*")*)\s*\/?>/gi)) {
      const attrs = Object.fromEntries([...m[2].matchAll(/([a-z-]+)="([^"]*)"/gi)].map((a) => [a[1], a[2].replace(/&gt;/g, '>').replace(/&lt;/g, '<').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')]));
      out.push({ tag: m[1], attrs, classList: new ClassList(), getAttribute: (k) => attrs[k] ?? null, scrollIntoView() {}, focus() {} });
    }
    return out;
  }
  function element(id) {
    const el = {
      id,
      innerHTML: '',
      textContent: '',
      value: '',
      attrs: {},
      listeners: {},
      classList: new ClassList(),
      setAttribute(k, v) {
        this.attrs[k] = String(v);
      },
      getAttribute(k) {
        return this.attrs[k] ?? null;
      },
      addEventListener(type, f) {
        (this.listeners[type] ??= []).push(f);
      },
      fire(type, event) {
        for (const f of this.listeners[type] ?? []) f(event);
      },
      querySelectorAll(sel) {
        const all = parsed(this.innerHTML);
        if (sel === '[data-ref]') return all.filter((e) => 'data-ref' in e.attrs);
        if (sel === '[data-id]') return all.filter((e) => 'data-id' in e.attrs);
        if (sel === '.pinned') return [];
        return [];
      },
      querySelector() {
        return null;
      },
      contains() {
        return false;
      },
      focus() {},
      scrollIntoView() {},
    };
    return el;
  }
  const els = Object.fromEntries(['evo-data', 'view', 'tabs', 'q', 'hits', 'lang-en', 'lang-ko', 'odd-sec'].map((id) => [id, element(id)]));
  els['evo-data'].textContent = jsonText;
  const windowListeners = {};
  const storage = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  const context = {
    document: { getElementById: (id) => els[id] ?? (id.startsWith('tab-') ? element(id) : null) },
    location: { hash: '#sorceress' },
    localStorage: storage,
    matchMedia: () => ({ matches: false }),
    window: { addEventListener: (t, f) => ((windowListeners[t] ??= []).push(f)) },
    console,
  };
  context.window.location = context.location;
  vm.createContext(context);
  try {
    vm.runInContext(script[0], context, { filename: 'page.js' });
  } catch (e) {
    problems.push(`script threw: ${e.stack}`);
  }
  const view = els.view;
  const box = { innerHTML: '', hidden: true, offsetWidth: 220, offsetHeight: 120, style: {} };
  const wrap = { getBoundingClientRect: () => ({ left: 0, top: 0, width: 1000, height: 600 }), querySelector: (sel) => (sel === '.d2box' ? box : null) };
  // The view's own box: the stub's querySelectorAll finds it as the page's does.
  {
    const find = els.view.querySelectorAll.bind(els.view);
    els.view.querySelectorAll = (sel) => (sel === '.d2box' ? [box] : find(sel));
  }
  const target = (attrs) => {
    const self = { getAttribute: (k) => attrs[k] ?? null, classList: new ClassList(), getBoundingClientRect: () => ({ left: 100, top: 300, width: 48, height: 48, right: 148, bottom: 348 }) };
    self.closest = (sel) => {
      if (sel === '.d2wrap') return wrap;
      const names = sel.match(/data-[a-z]+/g) ?? [];
      return names.some((n) => n in attrs) ? self : null;
    };
    return self;
  };
  const escHtml = (s) => String(s).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  function checkView(where, cls, lang) {
    const src = view.innerHTML;
    ok(src.length > 1000, `${where}: view rendered`);
    balance(src, where);
    balance(els.tabs.innerHTML, `${where} tabs`);
    ok(!/undefined|NaN|\[object|>null</.test(src), `${where}: no undefined/NaN/null in the view`);
    const c = data.classes.find((x) => x.id === cls);
    for (const s of c.skills) ok(src.includes(`>${s.code}<`), `${where}: ${s.code} shown`);
    for (const p of c.passives) ok(src.includes(`>${p.code}<`), `${where}: ${p.code} shown`);
    ok(view.getAttribute('aria-labelledby') === `tab-${cls}`, `${where}: panel labelled by its tab`);
    ok((src.match(/class="d2page[ "]/g) ?? []).length === 3, `${where}: three tree pages`);
    ok((src.match(/class="d2slot/g) ?? []).length === c.panel.slots.length, `${where}: every icon on the tree (${c.panel.slots.length})`);
    ok((src.match(/class="d2tab/g) ?? []).length === 9, `${where}: three tabs a page`);
    ok(src.indexOf('id="h-panel"') < src.indexOf('id="h-paths"'), `${where}: the tree comes before the paths`);
    for (const f of [...c.panel.pages, c.panel.sprite.file]) ok(src.includes(`url('${f}')`), `${where}: ${f} used`);
    // Every skill's and passive's levels table: a row a level; its max-level line on the card; Korean where it has it.
    for (const x of [...c.skills, ...c.passives]) {
      const at = src.indexOf(`data-rows="${x.id}"`);
      const table = at < 0 ? '' : src.slice(at, src.indexOf('</table>', at));
      ok((table.match(/<tr class="r">/g) ?? []).length === x.max, `${where}/${x.id}: the levels table has ${x.max} rows`);
      const shown = (en, ko) => (lang === 'ko' && ko ? `<span lang="ko">${escHtml(ko)}</span>` : escHtml(en));
      const last = x.lv.at(-1);
      if (x.max > 1) ok(src.includes(`data-max="${x.max}"><span class="lbl">Level ${x.max}</span>${shown(last.t, last.k)}</p>`), `${where}/${x.id}: its max-level line`);
      ok(src.includes(shown(x.desc ?? x.lv[0].t, x.desc ? x.dk : x.lv[0].k)), `${where}/${x.id}: its level-1 line`);
      for (const m of x.mods ?? []) ok(src.includes(shown(m.d, m.dk)), `${where}/${x.id}/${m.name}: the modifier's line`);
      if (lang === 'ko' && x.lv.some((l) => l.k)) ok(table.includes('lang="ko"'), `${where}/${x.id}: Korean in the levels table`);
    }
  }
  ok(view.innerHTML.includes('Sorceress'), 'starts on the hash class (#sorceress)');
  checkView('initial', 'sorceress');
  for (const lang of ['en', 'ko']) {
    els[`lang-${lang}`].fire('click', {});
    for (const c of data.classes) {
      els.tabs.fire('click', { target: target({ 'data-cls': c.id }) });
      checkView(`${lang}/${c.id}`, c.id, lang);
      ok(context.location.hash === c.id || context.location.hash === `#${c.id}`, `${lang}/${c.id}: hash written`);
      if (lang === 'ko') ok(view.innerHTML.includes(`lang="ko">${c.ko}`), `${lang}/${c.id}: Korean class name`);
    }
  }
  // Search, in English, Korean and by code; a match in another class lists it. The Sorceress's first path with a middle
  // step gives the skills: its base, the middle step and the middle's catalyst.
  const sor = data.classes.find((c) => c.id === 'sorceress');
  const middle = sor.skills.find((s) => s.from && s.evo);
  const base = sor.skills.find((s) => s.id === middle.from[0]);
  const catalyst = sor.passives.find((p) => p.id === base.evo.p);
  els['lang-en'].fire('click', {});
  els.tabs.fire('click', { target: target({ 'data-cls': 'sorceress' }) });
  for (const [q, expect] of [
    [middle.name.toLowerCase(), '1 found in Sorceress'],
    [middle.ko, '1 found in Sorceress'],
    [middle.code.toLowerCase(), '1 found in Sorceress'],
    ['bone spear', 'Nothing in Sorceress; also in'],
  ]) {
    els.q.value = q;
    els.q.fire('input', {});
    ok(els.hits.innerHTML.includes(expect), `search ${q}: "${expect}" in ${els.hits.innerHTML.slice(0, 120)}`);
    balance(els.hits.innerHTML, `hits ${q}`);
  }
  // A modifier's name and a line's words find their skill, in both languages.
  const modded = sor.skills.find((s) => s.mods && s.mods[0].dk);
  const words = modded.lv[0].t.split(' ').slice(0, 4).join(' ');
  for (const [q, what] of [
    [modded.mods[0].name, 'a modifier name'],
    [modded.mods[0].ko, 'a modifier’s Korean name'],
    [modded.mods[0].dk, 'a modifier’s Korean line'],
    [words, 'a description’s words'],
  ]) {
    els.q.value = q;
    els.q.fire('input', {});
    ok(/\d+ found in Sorceress/.test(els.hits.innerHTML), `search ${what} (${q}): ${els.hits.innerHTML.slice(0, 120)}`);
  }
  // A whole code finds that skill alone (ASN-M1, not ASN-M10 too).
  els.tabs.fire('click', { target: target({ 'data-cls': 'assassin' }) });
  els.q.value = 'ASN-M1';
  els.q.fire('input', {});
  ok(els.hits.innerHTML.includes('1 found in Assassin'), `exact code: ${els.hits.innerHTML.slice(0, 120)}`);
  els.q.value = '';
  els.q.fire('input', {});
  ok(els.hits.innerHTML === '', 'search cleared');
  els.tabs.fire('click', { target: target({ 'data-cls': 'sorceress' }) });
  // Lighting: hover, pin, unpin, an oddity's refs.
  const lit = () => view.classList.contains('lighting');
  view.fire('pointerover', { target: target({ 'data-ref': base.id }) });
  ok(lit(), 'hover lights a path');
  view.fire('pointerleave', {});
  ok(!lit(), 'leaving clears it');
  view.fire('click', { target: target({ 'data-ref': catalyst.id }) });
  ok(lit(), 'tap pins a path');
  view.fire('click', { target: target({ 'data-ref': catalyst.id }) });
  ok(!lit(), 'tapping again clears it');
  view.fire('click', { target: target({ 'data-refs': `${base.id} ${middle.id} ${catalyst.id}` }) });
  ok(lit(), 'an oddity lights its refs');
  view.fire('keydown', { key: 'Escape' });
  ok(!lit(), 'Escape clears');
  // A click inside a levels table opens it and lights nothing.
  {
    const inside = target({ 'data-ref': base.id });
    const closest = inside.closest;
    inside.closest = (sel) => (sel === 'details' ? inside : closest(sel));
    view.fire('click', { target: inside });
    ok(!lit(), 'opening a levels table lights nothing');
  }
  // A tree icon's hover box: the game's lines; pinned by a tap, cleared by a second.
  view.fire('pointerover', { target: target({ 'data-ref': middle.id, 'data-tip': middle.id }) });
  ok(!box.hidden && box.innerHTML.includes(middle.name) && box.innerHTML.includes(`Required Level: ${middle.req}`) && box.innerHTML.includes('Evolves from') && box.innerHTML.includes('Evolves into'), `hover box: ${box.innerHTML.slice(0, 160)}`);
  balance(box.innerHTML, 'hover box');
  ok(box.style.top === `${300 - 120 - 8}px` && box.style.left === `${Math.round(100 + 24 - 110)}px`, `hover box placed over the icon: ${box.style.left} ${box.style.top}`);
  view.fire('pointerleave', {});
  ok(box.hidden, 'leaving the view hides the box');
  view.fire('click', { target: target({ 'data-ref': catalyst.id, 'data-tip': catalyst.id }) });
  ok(!box.hidden && box.innerHTML.includes(`Evolves ${base.name} into ${middle.name}`) && lit(), 'a tapped passive pins its box and its path');
  view.fire('click', { target: target({ 'data-ref': catalyst.id, 'data-tip': catalyst.id }) });
  ok(box.hidden && !lit(), 'tapping it again lets go');
  for (const c of data.classes) {
    els.tabs.fire('click', { target: target({ 'data-cls': c.id }) });
    for (const s of c.panel.slots) {
      view.fire('pointerover', { target: target({ 'data-ref': s.id, 'data-tip': s.id }) });
      ok(!box.hidden && box.innerHTML.includes('Required Level') && !/undefined|NaN/.test(box.innerHTML), `${c.id}/${s.id}: hover box`);
    }
    view.fire('pointerleave', {});
  }
  els.tabs.fire('click', { target: target({ 'data-cls': 'sorceress' }) });
  view.fire('click', { target: target({ 'data-tab': '2' }) });
  ok(view.innerHTML.includes('Lightning'), 'a tab turns the page without breaking the view');
  view.fire('click', { target: target({ 'data-refs': 'chargedBolt chainLightning energyShield' }) });
  ok(lit(), 'a note lights its skills');
  view.fire('keydown', { key: 'Escape' });

  // Deep link by hash change.
  context.location.hash = '#necromancer';
  for (const f of windowListeners.hashchange ?? []) f({});
  ok(view.innerHTML.includes('Necromancer'), 'hashchange switches class');


  rmSync(dir, { recursive: true, force: true });
  return { problems, summary: `page OK: ${(html.length / 1024).toFixed(0)} KB, JSON ${(jsonText.length / 1024).toFixed(0)} KB, script parses, tags balance, every class renders in EN and KO with every code, level table, max-level line and modifier shown, search, lighting and deep links work` };
}
