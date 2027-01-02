import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { shouldEnableTouch, installTouch, autoLandscape } from "../shim/touch.js";

const TOUCH_CSS = fs.readFileSync(new URL("../shim/touch.css", import.meta.url), "utf8");

const mm = (coarse) => () => ({ matches: coarse });

test("enables on coarse pointers or ?touch=1", () => {
  assert.equal(shouldEnableTouch(mm(true), ""), true);
  assert.equal(shouldEnableTouch(mm(false), "?touch=1"), true);
  assert.equal(shouldEnableTouch(mm(false), ""), false);
  assert.equal(shouldEnableTouch(mm(false), "?foo=1&touch=1&bar=2"), true);
  assert.equal(shouldEnableTouch(mm(false), "?touch=0"), false);
  assert.equal(shouldEnableTouch(mm(false), "?mytouch=1"), false);
});

function fakeClassList() {
  const set = new Set();
  return {
    add: (name) => set.add(name),
    remove: (name) => set.delete(name),
    contains: (name) => set.has(name),
    toString: () => [...set].join(" "),
  };
}

function fakeDoc({ portrait = false, pathname = undefined } = {}) {
  const children = [];
  const links = () => children.filter((el) => el.tagName === "link");
  const meta = {
    tagName: "meta",
    attrs: { content: "width=device-width, initial-scale=1.0" },
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = v; },
  };
  const doc = {
    location: pathname === undefined ? undefined : { pathname },
    documentElement: { classList: fakeClassList() },
    body: { classList: fakeClassList() },
    head: {
      children,
      querySelector(sel) {
        if (sel.startsWith("link")) return links().find((el) => el.attrs.href === "/shim/touch.css") ?? null;
        return null;
      },
      appendChild(el) { children.push(el); return el; },
    },
    querySelector(sel) {
      if (sel.startsWith('meta[name="viewport"]')) return meta;
      return null;
    },
    createElement(tag) {
      const el = {
        tagName: tag,
        attrs: {},
        getAttribute(k) { return this.attrs[k] ?? null; },
        setAttribute(k, v) { this.attrs[k] = v; },
      };
      return el;
    },
    defaultView: { innerWidth: portrait ? 390 : 844, innerHeight: portrait ? 844 : 390, addEventListener() {} },
    addEventListener() {},
    meta,
  };
  return doc;
}

test("installTouch adds the root class, stylesheet link and viewport-fit once", () => {
  const doc = fakeDoc();
  installTouch(doc);
  assert.equal(doc.documentElement.classList.contains("d2s-touch"), true);
  const links = doc.head.children.filter((el) => el.tagName === "link");
  assert.equal(links.length, 1);
  assert.equal(links[0].attrs.rel, "stylesheet");
  assert.equal(links[0].attrs.href, "/shim/touch.css");
  assert.match(doc.meta.getAttribute("content"), /viewport-fit=cover/);
  assert.equal(doc.body.classList.contains("d2s-portrait"), false);

  installTouch(doc);
  assert.equal(doc.head.children.filter((el) => el.tagName === "link").length, 1);
});

test("installTouch marks portrait screens and tolerates a minimal doc", () => {
  const doc = fakeDoc({ portrait: true });
  installTouch(doc);
  assert.equal(doc.body.classList.contains("d2s-portrait"), true);
  assert.doesNotThrow(() => installTouch({}));
  assert.doesNotThrow(() => installTouch(null));
});

test("installTouch marks play pages with d2s-play-page", () => {
  for (const pathname of ["/play/", "/play", "/play/index.html"]) {
    const doc = fakeDoc({ pathname });
    installTouch(doc);
    assert.equal(doc.documentElement.classList.contains("d2s-play-page"), true, pathname);
  }
  for (const pathname of ["/setup.html", "/shim/sync.html", "/"]) {
    const doc = fakeDoc({ pathname });
    installTouch(doc);
    assert.equal(doc.documentElement.classList.contains("d2s-play-page"), false, pathname);
  }

  // Explicit playPage wins over the pathname and clears a stale class.
  const forcedOn = fakeDoc({ pathname: "/setup.html" });
  installTouch(forcedOn, { playPage: true });
  assert.equal(forcedOn.documentElement.classList.contains("d2s-play-page"), true);
  const forcedOff = fakeDoc({ pathname: "/play/" });
  installTouch(forcedOff, { playPage: false });
  assert.equal(forcedOff.documentElement.classList.contains("d2s-play-page"), false);
  forcedOff.documentElement.classList.add("d2s-play-page");
  installTouch(forcedOff, { playPage: false });
  assert.equal(forcedOff.documentElement.classList.contains("d2s-play-page"), false);
});

test("autoLandscape locks landscape from a gesture after requesting fullscreen", async () => {
  const calls = [];
  const handlers = new Map();
  const orientation = { type: "portrait-primary", lock: async (value) => { calls.push(`lock:${value}`); } };
  const doc = {
    fullscreenElement: null,
    documentElement: {
      requestFullscreen: async (opts) => { calls.push(`fullscreen:${opts?.navigationUI}`); },
    },
    defaultView: { screen: { orientation }, innerWidth: 390, innerHeight: 844 },
    addEventListener: (type, fn) => handlers.set(type, fn),
    removeEventListener: (type) => handlers.delete(type),
  };
  autoLandscape(doc);
  await Promise.resolve();
  assert.ok(calls.includes("lock:landscape"));
  calls.length = 0;
  handlers.get("pointerdown")?.();
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(calls, ["fullscreen:hide", "lock:landscape"]);
  assert.equal(handlers.has("pointerdown"), false);

  // Already landscape: no work.
  let locked = false;
  const doc2 = {
    defaultView: { screen: { orientation: { type: "landscape-primary", lock: async () => { locked = true; } } } },
    addEventListener: () => {},
  };
  autoLandscape(doc2);
  await Promise.resolve();
  assert.equal(locked, false);
  assert.doesNotThrow(() => autoLandscape(null));
  assert.doesNotThrow(() => autoLandscape({ defaultView: {} }));
});

test("installTouch leaves setup unlocked and locks landscape on the play page", async () => {
  const calls = [];
  const orientation = { type: "portrait-primary", lock: async (value) => { calls.push(value); } };
  const setup = fakeDoc({ portrait: true, pathname: "/setup.html" });
  setup.defaultView.screen = { orientation };
  installTouch(setup);
  assert.equal(setup.documentElement.classList.contains("d2s-play-page"), false);
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(calls, []);
  const play = fakeDoc({ portrait: true, pathname: "/play/" });
  play.defaultView.screen = { orientation };
  installTouch(play);
  await Promise.resolve();
  await Promise.resolve();
  assert.ok(calls.includes("landscape"));
});

test("touch.css scopes the portrait blocker to play pages and drops destructive overrides", () => {
  assert.ok(TOUCH_CSS.includes("html.d2s-touch.d2s-play-page body.d2s-portrait::before"));
  assert.equal(/html\.d2s-touch\s+body\.d2s-portrait::before/.test(TOUCH_CSS), false);
  assert.equal(/min-height:\s*(?:44|48)px/.test(TOUCH_CSS), false);
  assert.equal(/\.overlay\s+(?:button|input|select)/.test(TOUCH_CSS), false);
  assert.equal(/#touch button[^{]*\{[^}]*min-height/.test(TOUCH_CSS), false);
  for (const id of ["#build", "#clock", "#run-info", "#boss"]) {
    assert.equal(TOUCH_CSS.includes(id), false, `${id} safe-area override removed`);
  }
  assert.ok(TOUCH_CSS.includes("html.d2s-touch body:not(.d2ui) .overlay"));
  assert.ok(TOUCH_CSS.includes("touch-action: none"));
  assert.ok(TOUCH_CSS.includes("html.d2s-touch #touch"));
});
