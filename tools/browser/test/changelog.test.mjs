import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  CHANGELOG_BUILD_RE,
  ISO_DATE_RE,
  validateChangelog,
  renderNoteListHtml,
  nextChangelogBuild,
} from "../lib/changelog.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, "../../..");

const entry = (build, date, lines = [{ kind: "new", text: "A change" }]) => ({
  build,
  date,
  lines,
});

test("changelog regex exports match the expected shapes", () => {
  assert.ok(CHANGELOG_BUILD_RE instanceof RegExp);
  assert.ok(ISO_DATE_RE instanceof RegExp);
  assert.equal(CHANGELOG_BUILD_RE.test("20261229.1"), true);
  assert.equal(CHANGELOG_BUILD_RE.test("20261224.1-fork.2"), false);
  assert.equal(ISO_DATE_RE.test("2026-12-29"), true);
});

test("validateChangelog accepts the real public/changelog.json", () => {
  const entries = JSON.parse(
    fs.readFileSync(path.join(REPO_ROOT, "public/changelog.json"), "utf8"),
  );
  assert.equal(validateChangelog(entries), entries);
  assert.ok(entries.length > 0);
});

test("validateChangelog rejects invalid builds, duplicates, bad order, empty lines and bad kinds", () => {
  assert.throws(
    () => validateChangelog([entry("20261224.1-fork.2", "2026-12-24")]),
    /YYYYMMDD\.N/,
  );
  assert.throws(() => validateChangelog([entry("0.2.1", "2026-12-24")]), /YYYYMMDD\.N/);
  assert.throws(() => validateChangelog([]), /non-empty array/);
  assert.throws(() => validateChangelog("nope"), /non-empty array/);
  assert.throws(
    () =>
      validateChangelog([
        entry("20261224.1", "2026-12-24"),
        entry("20261224.1", "2026-12-23"),
      ]),
    /duplicate build/,
  );
  assert.throws(
    () =>
      validateChangelog([
        entry("20261222.1", "2026-12-22"),
        entry("20261224.1", "2026-12-24"),
      ]),
    /newest-first/,
  );
  assert.throws(
    () => validateChangelog([entry("20261224.1", "2026-12-24", [])]),
    /non-empty lines/,
  );
  assert.throws(
    () => validateChangelog([entry("20261224.1", "2026-12-24", [{ kind: "fix", text: "   " }])]),
    /non-empty string/,
  );
  assert.throws(
    () => validateChangelog([entry("20261224.1", "2026-12-24", [{ kind: "other", text: "x" }])]),
    /"new" or "fix"/,
  );
  assert.throws(
    () => validateChangelog([entry("20261224.1", "12/24/2026")]),
    /YYYY-MM-DD/,
  );
});

test("renderNoteListHtml renders up to ten open entries with new/fix groups and escaped text", () => {
  const entries = [
    entry("20261224.1", "2026-12-24", [
      { kind: "new", text: 'A "quoted" <tag> & more' },
      { kind: "fix", text: "Fixed thing" },
    ]),
  ];
  const html = renderNoteListHtml(entries, { "Fixed thing": "고친 것" });
  assert.ok(html.startsWith('<div class="note-list">'));
  assert.ok(html.endsWith("\n      </div>"));
  assert.ok(html.includes('<article class="slab note" id="v20261224.1">'));
  assert.ok(html.includes("<header class=\"note-head\"><h2>20261224.1</h2><time datetime=\"2026-12-24\"><span data-in=\"en\">24 Dec 2026</span><span data-in=\"ko\" lang=\"ko\">2026년 12월 24일</span></time></header>"));
  assert.ok(html.includes('<h3 class="note-k note-new"><span data-in="en">New</span><span data-in="ko" lang="ko">새 기능</span></h3>'));
  assert.ok(html.includes('<h3 class="note-k note-fix"><span data-in="en">Fixed</span><span data-in="ko" lang="ko">수정</span></h3>'));
  assert.ok(html.includes('A &quot;quoted&quot; &lt;tag&gt; &amp; more'));
  assert.ok(html.includes('<span data-in="ko" lang="ko">고친 것</span>'));
  assert.equal(html.includes("note-older"), false);
});

test("renderNoteListHtml folds entries past ten under details and keeps Korean fallback", () => {
  const entries = Array.from({ length: 11 }, (_, i) =>
    entry(`202612${String(24 - i).padStart(2, "0")}.1`, `2026-12-${String(24 - i).padStart(2, "0")}`, [
      { kind: "fix", text: `Fix ${i}` },
    ]),
  );
  const html = renderNoteListHtml(entries, {});
  assert.ok(html.includes('<details class="note-older"><summary><span data-in="en">Older releases</span><span data-in="ko" lang="ko">이전 릴리스</span></summary>'));
  assert.equal((html.match(/<article class="slab note"/g) ?? []).length, 11);
  assert.ok(html.includes("Fix 10"));
  assert.ok(html.includes("<li>Fix 0</li>"));
});

test("renderNoteListHtml mirrors the quiet game-name wording of the site pages", () => {
  const html = renderNoteListHtml([
    entry("20261224.1", "2026-12-24", [
      { kind: "fix", text: "With both Diablo II and Diablo II: Resurrected on your computer" },
    ]),
  ]);
  assert.ok(html.includes("the original and the remaster"));
  assert.equal(html.includes("Diablo II"), false);
});

test("nextChangelogBuild uses today's local YYYYMMDD and bumps that day's count", () => {
  const now = new Date(2026, 11, 29, 12, 0, 0);
  assert.equal(nextChangelogBuild([], now), "20261229.1");
  assert.equal(
    nextChangelogBuild(
      [entry("20261229.1", "2026-12-29"), entry("20261228.2", "2026-12-28")],
      now,
    ),
    "20261229.2",
  );
  assert.equal(nextChangelogBuild([entry("20261229.9", "2026-12-29")], now), "20261229.10");
  assert.equal(nextChangelogBuild([entry("20261224.3", "2026-12-24")], now), "20261229.1");
});
