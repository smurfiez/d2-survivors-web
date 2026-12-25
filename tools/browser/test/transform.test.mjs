import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import {
  REQUIRED_GAME_PATCHES,
  addMobileNav,
  addPlayOnMobileButton,
  fixSetupLinks,
  hasRelativeSetupLink,
  injectBuild,
  missingGamePatches,
  removeHelpCheckRuns,
  rewriteApiBase,
  transformGameAsset,
  transformPlayHtml,
} from "../lib/transform.mjs";

const REAL = "extracted/desktop/dist/web/play/index.html";

const SCREENS_SRC = [
  "let v2127 = v2121.online ? [fn2126(`PLAY ONLINE`, v2124.playOnline ?? v2124.online), fn2126(`PLAY OFFLINE`, v2124.offline)] : [fn2126(`PLAY`, v2124.offline)];",
  "...(v1863.replays ? [{ label: `HELP CHECK RUNS`, toggle: `replays`, hint: str190 }] : []), ...(v1864 && v1863.files ? [{ label: `GAME FILES`, files: true, hint: `Where art and sound come from` }] : []), obj192];",
  "if (v2347.files) { lang_g(() => location.assign(new URL(`setup.html`, document.baseURI))); }",
].join("\n");

const GAME_SRC = [
  "ownFiles: () => lang_g(() => location.assign(new URL(`setup.html`, document.baseURI))),",
  "ok: () => lang_g(() => location.assign(new URL(`setup.html?use=hosted`, document.baseURI))),",
].join("\n");

const GAME_CHUNK_SRC =
  "location.replace(new URL(`setup.html${v325 ? `?reason=${v325}` : ``}`, document.baseURI));\n";
const PLAIN_SRC = [
  "let fn40 = () => location.assign(new URL(`setup.html`, document.baseURI));",
  "let icon = new URL(`../icon-512.png`, document.baseURI);",
  "let uRL37 = new URL(`setup.html${v36 ? `?hosted=${encodeURIComponent(v36)}` : ``}`, document.baseURI);",
].join("\n");
const REPORT_SRC =
  "location.replace(new URL(`setup.html?reason=outdated`, document.baseURI));\n";

test("wraps the real game page", () => {
  const out = transformPlayHtml(readFileSync(REAL, "utf8"));
  assert.match(out, /window\.__d2GameModule = "\/assets\/game-[A-Za-z0-9_-]+\.js"/);
  assert.match(out, /<script type="module" src="\/boot\.js"><\/script>/);
  assert.ok(!out.includes('src="../assets/game-'));
  assert.ok(!out.includes("crossorigin src=\"../assets/game-"));
});

test("hides the static HUD from first paint until the game removes no-run", () => {
  const html =
    '<!doctype html><html><head>\n' +
    '<script type="module" crossorigin src="../assets/game-AbC123.js"></script>\n' +
    '<link rel="stylesheet" crossorigin href="../assets/game-Xyz.css">\n' +
    '</head><body class="no-run"><div id="hud"></div></body></html>';
  const out = transformPlayHtml(html);
  const style = out.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  assert.ok(style, "inline critical style is injected into the play page");
  assert.match(style[1], /body\.no-run #hud[^{]*\{[^}]*visibility:\s*hidden/);
  assert.match(style[1], /body\.no-run #ctrlpnl/);
  assert.match(style[1], /body\.no-run #touch/);
  assert.ok(
    out.indexOf("<style") < out.indexOf('rel="stylesheet"'),
    "inline hide rule comes before the game stylesheet links",
  );
});

test("fails loudly when the initial no-run body class moves", () => {
  const html =
    '<!doctype html><html><head>\n' +
    '<script type="module" crossorigin src="../assets/game-AbC123.js"></script>\n' +
    "</head><body><div id=\"hud\"></div></body></html>";
  assert.throws(() => transformPlayHtml(html), /no-run body not found/);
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

test("addPlayOnMobileButton adds PLAY ON MOBILE under both menu branches", () => {
  const out = addPlayOnMobileButton(SCREENS_SRC);
  assert.ok(
    out.includes(
      "fn2126(`PLAY OFFLINE`, v2124.offline), fn2126(`PLAY ON MOBILE`, v2124.mobile)] : [fn2126(`PLAY`, v2124.offline), fn2126(`PLAY ON MOBILE`, v2124.mobile)]",
    ),
    out,
  );
  assert.equal((out.match(/PLAY ON MOBILE/g) ?? []).length, 2);
  assert.throws(() => addPlayOnMobileButton("no menu here"), /game build changed/);
});

test("removeHelpCheckRuns removes the Help CHECK RUNS spread and keeps GAME FILES", () => {
  const out = removeHelpCheckRuns(SCREENS_SRC);
  assert.equal(out.includes("HELP CHECK RUNS"), false);
  assert.equal(out.includes("toggle: `replays`"), false);
  assert.ok(out.includes("GAME FILES"));
  assert.throws(() => removeHelpCheckRuns("no help menu here"), /game build changed/);
});

test("fixSetupLinks rewrites relative setup URLs to root /setup.html on location.origin", () => {
  const out = fixSetupLinks(GAME_SRC);
  assert.ok(out.includes("new URL(`/setup.html`, location.origin)"));
  assert.ok(out.includes("new URL(`/setup.html?use=hosted`, location.origin)"));
  assert.equal(out.includes("document.baseURI"), false);
  assert.throws(() => fixSetupLinks("no setup link here"), /game build changed/);
});

test("fixSetupLinks rewrites dynamic setup template URLs in other game chunks", () => {
  const game = transformGameAsset("game-CDVx6gyk.js", GAME_CHUNK_SRC);
  assert.deepEqual(game.applied, ["setup-links"]);
  assert.equal(
    game.source,
    "location.replace(new URL(`/setup.html${v325 ? `?reason=${v325}` : ``}`, location.origin));\n",
  );

  const report = transformGameAsset("report-ARrbgexO.js", REPORT_SRC);
  assert.deepEqual(report.applied, ["setup-links"]);
  assert.equal(
    report.source,
    "location.replace(new URL(`/setup.html?reason=outdated`, location.origin));\n",
  );

  const plain = transformGameAsset("plain-DzC2-BWy.js", PLAIN_SRC);
  assert.deepEqual(plain.applied, ["setup-links"]);
  assert.ok(plain.source.includes("location.assign(new URL(`/setup.html`, location.origin))"));
  assert.ok(
    plain.source.includes(
      "new URL(`/setup.html${v36 ? `?hosted=${encodeURIComponent(v36)}` : ``}`, location.origin)",
    ),
  );
  assert.ok(plain.source.includes("new URL(`../icon-512.png`, document.baseURI)"));
});

test("hasRelativeSetupLink flags leftover setup links for the build/serve guard", () => {
  assert.equal(hasRelativeSetupLink(SCREENS_SRC), true);
  assert.equal(hasRelativeSetupLink(GAME_CHUNK_SRC), true);
  assert.equal(hasRelativeSetupLink(PLAIN_SRC), true);
  assert.equal(hasRelativeSetupLink(REPORT_SRC), true);
  assert.equal(hasRelativeSetupLink(fixSetupLinks(SCREENS_SRC)), false);
  assert.equal(hasRelativeSetupLink("new URL(`../icon-512.png`, document.baseURI)"), false);
});

test("addMobileNav inserts mobile after ownFiles", () => {
  const out = addMobileNav(fixSetupLinks(GAME_SRC));
  assert.ok(
    out.includes(
      "mobile: () => lang_g(() => location.assign(new URL(`/shim/sync.html?mode=send&from=play`, location.origin))),",
    ),
    out,
  );
  assert.ok(
    out.indexOf("ownFiles:") < out.indexOf("mobile:"),
    "mobile comes after ownFiles",
  );
  assert.throws(() => addMobileNav("no own files here"), /game build changed/);
});

test("transformGameAsset applies the right patches per asset name (case-sensitive)", () => {
  const screens = transformGameAsset("screens-AbC.js", SCREENS_SRC);
  for (const name of ["play-on-mobile", "hide-help-check-runs", "setup-links"]) {
    assert.ok(screens.applied.includes(name), `screens applied missing ${name}`);
  }
  assert.ok(screens.source.includes("PLAY ON MOBILE"));
  assert.equal(screens.source.includes("HELP CHECK RUNS"), false);
  assert.ok(screens.source.includes("new URL(`/setup.html`, location.origin)"));

  const game = transformGameAsset("Game-Xyz.js", GAME_SRC);
  for (const name of ["setup-links", "mobile-nav"]) {
    assert.ok(game.applied.includes(name), `Game applied missing ${name}`);
  }
  assert.ok(game.source.includes("/shim/sync.html?mode=send&from=play"));

  const lowercaseGame = transformGameAsset("game-Xyz.js", GAME_SRC);
  assert.deepEqual(lowercaseGame.applied, ["setup-links"]);
  for (const name of ["Game-Xyz.css", "screens-AbC.js.map", "Screens-Xyz.js", "other.js"]) {
    assert.deepEqual(transformGameAsset(name, GAME_SRC), { source: GAME_SRC, applied: [] }, name);
  }
});

test("missingGamePatches lists required patches in order", () => {
  assert.deepEqual(
    missingGamePatches(new Set(["play-on-mobile"])),
    ["hide-help-check-runs", "setup-links", "mobile-nav"],
  );
  assert.deepEqual(missingGamePatches(REQUIRED_GAME_PATCHES), []);
  assert.deepEqual(missingGamePatches([]), [...REQUIRED_GAME_PATCHES]);
});

test("real de-minified screens and Game assets carry the required patches", () => {
  const assetsDir = path.resolve("work/deminified/web/assets");
  if (!existsSync(assetsDir)) return;
  const screensFile = readdirSync(assetsDir).find((name) => /^screens-.*\.js$/.test(name));
  const gameFile = readdirSync(assetsDir).find((name) => /^Game-.*\.js$/.test(name));
  assert.ok(screensFile, "screens-*.js present");
  assert.ok(gameFile, "Game-*.js present");

  const screensSrc = readFileSync(path.join(assetsDir, screensFile), "utf8");
  const gameSrc = readFileSync(path.join(assetsDir, gameFile), "utf8");
  const screens = transformGameAsset(screensFile, screensSrc);
  const game = transformGameAsset(gameFile, gameSrc);

  assert.deepEqual(screens.applied, ["play-on-mobile", "hide-help-check-runs", "setup-links"]);
  assert.deepEqual(game.applied, ["setup-links", "mobile-nav"]);
  const allApplied = new Set([...screens.applied, ...game.applied]);
  assert.deepEqual(missingGamePatches(allApplied), []);

  assert.ok(screens.source.includes("PLAY ON MOBILE"));
  assert.equal(screens.source.includes("HELP CHECK RUNS"), false);
  for (const out of [screens.source, game.source]) {
    assert.ok(out.includes("new URL(`/setup.html`, location.origin)"));
    assert.equal(/new URL\(`[^`]*setup\.html[^`]*`, document\.baseURI\)/.test(out), false);
  }
  assert.ok(game.source.includes("/shim/sync.html?mode=send&from=play"));
});
