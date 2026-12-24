import test from "node:test";
import assert from "node:assert/strict";
import { shouldEnableTouch, installTouch } from "../shim/touch.js";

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

function fakeDoc({ portrait = false } = {}) {
  const children = [];
  const links = () => children.filter((el) => el.tagName === "link");
  const meta = {
    tagName: "meta",
    attrs: { content: "width=device-width, initial-scale=1.0" },
    getAttribute(k) { return this.attrs[k] ?? null; },
    setAttribute(k, v) { this.attrs[k] = v; },
  };
  const doc = {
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
