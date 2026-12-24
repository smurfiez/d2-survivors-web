import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { transformPlayHtml, rewriteApiBase, injectBuild } from "../lib/transform.mjs";

const REAL = "extracted/desktop/dist/web/play/index.html";

test("wraps the real game page", () => {
  const out = transformPlayHtml(readFileSync(REAL, "utf8"));
  assert.match(out, /window\.__d2GameModule = "\/assets\/game-[A-Za-z0-9_-]+\.js"/);
  assert.match(out, /<script type="module" src="\/boot\.js"><\/script>/);
  assert.ok(!out.includes('src="../assets/game-'));
  assert.ok(!out.includes("crossorigin src=\"../assets/game-"));
});

test("throws when the anchor is missing", () => {
  assert.throws(() => transformPlayHtml("<html></html>"), /game script tag not found/);
});

test("throws when the anchor appears twice", () => {
  const tag = '<script type="module" crossorigin src="../assets/game-abc.js"></script>';
  assert.throws(() => transformPlayHtml(tag + tag), /game script tag not found/);
});

test("rewrites the API base and throws when the anchor is gone", () => {
  const src = 'const a = "https://api.d2survivors.lol/v1/x"; const b = "https://api.d2survivors.lol";';
  assert.equal((rewriteApiBase(src, "https://play.example.com").match(/https:\/\/play\.example\.com/g) ?? []).length, 2);
  assert.equal(rewriteApiBase('a "https://api.d2survivors.lol"', "https://play.example.com/"), 'a "https://play.example.com"');
  assert.throws(() => rewriteApiBase("no constant", "https://play.example.com"), /API constant not found/);
  assert.equal(rewriteApiBase("no constant", "https://api.d2survivors.lol"), "no constant");
});

test("rewrites the real shipped JS that holds the constant", () => {
  const src = readFileSync("extracted/desktop/dist/web/assets/site-Bw3kZ6A-.js", "utf8");
  const out = rewriteApiBase(src, "https://play.example.com");
  assert.equal(out.includes("https://api.d2survivors.lol"), false);
  assert.equal((out.match(/https:\/\/play\.example\.com/g) ?? []).length, 2);
});

test("injects the fork build id before the boot script", () => {
  const out = injectBuild('<script type="module" src="/boot.js"></script>', "1.0.0");
  assert.match(out, /window\.__d2Build = "1\.0\.0"/);
  assert.ok(out.indexOf("__d2Build") < out.indexOf("/boot.js"));
  assert.throws(() => injectBuild("<html></html>", "1.0.0"));
});
