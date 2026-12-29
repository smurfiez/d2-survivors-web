// Changelog validation, latest.yml version stamping and static patch-notes
// rendering shared by build-web.mjs and its CLI. Pure ESM, zero dependencies.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CHANGELOG_BUILD_RE = /^(\d{8})\.(\d+)$/;
export const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const DEFAULT_CHANGELOG = path.join(REPO_ROOT, "public/changelog.json");

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const NOTES = {
  new: { en: "New", ko: "새 기능" },
  fix: { en: "Fixed", ko: "수정" },
  older: { en: "Older releases", ko: "이전 릴리스" },
};

function parseBuild(build) {
  const match = typeof build === "string" ? CHANGELOG_BUILD_RE.exec(build) : null;
  if (!match) return null;
  return { day: match[1], count: Number(match[2]) };
}

function compareBuilds(a, b) {
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return a.count === b.count ? 0 : a.count < b.count ? -1 : 1;
}

export function validateChangelog(entries, sourceLabel = "changelog.json") {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new Error(`${sourceLabel}: expected a non-empty array of releases`);
  }
  const seen = new Set();
  let previousBuild = null;
  let previousParsed = null;
  for (let i = 0; i < entries.length; i += 1) {
    const entry = entries[i];
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`${sourceLabel}: entry ${i} must be an object`);
    }
    const parsed = parseBuild(entry.build);
    if (!parsed) {
      throw new Error(
        `${sourceLabel}: entry ${i} build ${JSON.stringify(entry.build)} is invalid; ` +
          `in-game NEWS only accepts YYYYMMDD.N build IDs (e.g. 20261229.1)`,
      );
    }
    if (seen.has(entry.build)) {
      throw new Error(`${sourceLabel}: duplicate build ID ${entry.build}`);
    }
    seen.add(entry.build);
    if (typeof entry.date !== "string" || !ISO_DATE_RE.test(entry.date)) {
      throw new Error(
        `${sourceLabel}: entry ${entry.build} date ${JSON.stringify(entry.date)} must be YYYY-MM-DD`,
      );
    }
    if (!Array.isArray(entry.lines) || entry.lines.length === 0) {
      throw new Error(`${sourceLabel}: entry ${entry.build} must have a non-empty lines array`);
    }
    for (let j = 0; j < entry.lines.length; j += 1) {
      const line = entry.lines[j];
      if (!line || typeof line !== "object" || Array.isArray(line)) {
        throw new Error(`${sourceLabel}: entry ${entry.build} line ${j} must be an object`);
      }
      if (line.kind !== "new" && line.kind !== "fix") {
        throw new Error(
          `${sourceLabel}: entry ${entry.build} line ${j} kind ${JSON.stringify(line.kind)} must be "new" or "fix"`,
        );
      }
      if (typeof line.text !== "string" || line.text.trim() === "") {
        throw new Error(`${sourceLabel}: entry ${entry.build} line ${j} text must be a non-empty string`);
      }
    }
    if (previousParsed && compareBuilds(previousParsed, parsed) <= 0) {
      throw new Error(
        `${sourceLabel}: releases must be ordered newest-first (${previousBuild} appears before ${entry.build})`,
      );
    }
    previousBuild = entry.build;
    previousParsed = parsed;
  }
  return entries;
}

export function toLatestYmlVersion(build) {
  const match = typeof build === "string" ? CHANGELOG_BUILD_RE.exec(build) : null;
  if (!match) {
    throw new Error(
      `invalid changelog build ID ${JSON.stringify(build)}: expected YYYYMMDD.N (e.g. 20261229.1)`,
    );
  }
  const digits = match[1];
  return `${digits.slice(0, 4)}.${digits.slice(4, 8)}.${match[2]}`;
}

export function stampLatestYml(ymlText, build) {
  const version = toLatestYmlVersion(build);
  if (!/^version:\s*.*$/m.test(ymlText)) {
    throw new Error("latest.yml is missing a version: line");
  }
  return ymlText.replace(/^version:\s*.*$/m, `version: ${version}`);
}

const esc = (text) =>
  String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

function both(line) {
  if (line.en === line.ko) return esc(line.en);
  return (
    `<span data-in="en">${esc(line.en)}</span>` +
    `<span data-in="ko" lang="ko">${esc(line.ko)}</span>`
  );
}

// Mirrors src/site/quiet.ts: the plain website says the game's marks plainly
// (the original / the remaster), which the vendored patch-notes page expects.
const KO_PARTICLE = {
  가: "이",
  를: "을",
  와: "과",
  는: "은",
  나: "이나",
  로: "으로",
  랑: "이랑",
  야: "이야",
};
const DETERMINER =
  /(?:\b(?:a|an|A|An|one|One|its|Its|his|His|her|Her|their|Their|own|your|Your|the|The|every|Every|each|Each|classic)|\w['’]s)\s$/;
const atStart = (before) =>
  /(?:^|[>.!?:“"]\s*|\n\s*)$/.test(before) && !/\b(?:e\.g|i\.e|vs)\.\s*$/.test(before);
const cap = (s) => s[0].toUpperCase() + s.slice(1);

function quiet(text) {
  let out = text
    .replace(/\b(Battle\.net )?Diablo II: Resurrected install(s?)\b/g, "$1install$2 of the remaster")
    .replace(/\bDiablo II(?:: Resurrected)? or D2R\b/g, "the original or the remaster")
    .replace(/\bDiablo II and D2R\b/g, "the original and the remaster")
    .replace(/\bDiablo II(?: and| \+) Lord of Destruction\b/g, "the original and its expansion")
    .replace(/\bLord of Destruction(['’]s files)/g, "the expansion$1")
    .replace(/\bDiablo II: Resurrected\b/g, "the remaster")
    .replace(/\bD2R\b(?! (?:Kodia|Iris))/g, (_m, at, all) =>
      /[가-힣]\s?$/.test(all.slice(at - 2, at)) || /^[가-힣]/.test(all.slice(at + 3, at + 4))
        ? "리마스터판"
        : "the remaster",
    )
    .replace(/\bResurrected(?=['’]s)/g, "the remaster")
    .replace(/\ba Diablo III or IV folder\b/g, "a folder of a later game")
    .replace(/\bBlizzard(?:['’]s)? (files?)\b/g, "the original’s $1")
    .replace(/\byour own Diablo II files\b/g, "your own game files")
    .replace(
      /\bBlizzard['’]s copyright notice for Diablo II, Lord of Destruction and the remaster\b/g,
      "the copyright notice for the original, its expansion and the remaster",
    )
    .replace(/\b(as in|the ones) Resurrected\b/g, "$1 the remaster");
  out = out.replace(
    /\bDiablo (?:II|2)\b(['’]s)?/g,
    (_m, poss, at, all) => {
      const before = all.slice(Math.max(0, at - 40), at);
      const after = all.slice(at + _m.length, at + _m.length + 2);
      let word;
      if (poss) word = "the original’s";
      else if (DETERMINER.test(before) && /^ [A-Za-z]/.test(after)) word = "original";
      else word = "the original";
      return atStart(before) ? cap(word) : word;
    },
  );
  out = out
    .replace(/\b(a|A) (original|install)\b/g, (_m, a, w) => `${a}n ${w}`)
    .replace(/\b(the|The) the original/g, "$1 original");
  out = out
    .replace(/디아블로 II: 레저렉션|레저렉션/g, "리마스터판")
    .replace(/디아블로 II(?: \+ |와 )파괴의 군주/g, "원작과 확장팩")
    .replace(/디아블로 III나 IV 폴더/g, "후속작 폴더")
    .replace(/블리자드(의)? 파일/g, "원작$1 파일")
    .replace(/파괴의 군주 파일/g, "확장팩 파일")
    .replace(
      /디아블로 (?:II|2)(가|를|와|는|나|로|랑|야)?/g,
      (_m, p) => `원작${p ? KO_PARTICLE[p] : ""}`,
    )
    .replace(/원작, 파괴의 군주, 리마스터판에 대한 Blizzard의 /g, "원작, 확장팩, 리마스터판에 대한 ");
  return out;
}

function releaseDate(iso) {
  const [y, m, d] = iso.split("-").map(Number);
  return { en: `${d} ${MONTHS[m - 1]} ${y}`, ko: `${y}년 ${m}월 ${d}일` };
}

export function renderNoteListHtml(entries, koMap = {}) {
  const line = (text) => both({ en: quiet(text), ko: quiet(koMap[text] ?? text) });
  const release = (r) => {
    const group = (kind, label) => {
      const own = r.lines.filter((l) => l.kind === kind);
      return own.length
        ? `<h3 class="note-k note-${kind}">${both(label)}</h3><ul class="note-lines">${own
            .map((l) => `<li>${line(l.text)}</li>`)
            .join("")}</ul>`
        : "";
    };
    return `<article class="slab note" id="v${esc(r.build)}">
          <header class="note-head"><h2>${esc(r.build)}</h2><time datetime="${esc(r.date)}">${both(
            releaseDate(r.date),
          )}</time></header>
          ${group("new", NOTES.new)}${group("fix", NOTES.fix)}
        </article>`;
  };
  const recent = entries.slice(0, 10);
  const older = entries.slice(10);
  return `<div class="note-list">
        ${recent.map(release).join("\n        ")}
        ${
          older.length
            ? `<details class="note-older"><summary>${both(NOTES.older)}</summary>${older
                .map(release)
                .join("\n")}</details>`
            : ""
        }
      </div>`;
}

const NOTE_LIST_RE = /<div class="note-list">[\s\S]*?<\/div>\s*<\/main>/;

export function patchNotesHtml(templateHtml, entries, koMap = {}) {
  if (!NOTE_LIST_RE.test(templateHtml)) {
    throw new Error(
      'patch-notes template is missing the <div class="note-list"> ... </main> anchor',
    );
  }
  const rendered = renderNoteListHtml(entries, koMap);
  return templateHtml.replace(NOTE_LIST_RE, () => `${rendered}\n    </main>`);
}

export function nextChangelogBuild(entries, now = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  const day = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}`;
  let max = 0;
  for (const entry of entries ?? []) {
    if (typeof entry?.build !== "string") continue;
    const match = CHANGELOG_BUILD_RE.exec(entry.build);
    if (match && match[1] === day) max = Math.max(max, Number(match[2]));
  }
  return `${day}.${max + 1}`;
}

function readChangelog(file) {
  let raw;
  try {
    raw = fs.readFileSync(file, "utf8");
  } catch {
    throw new Error(`changelog: missing ${file}`);
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`${file}: invalid JSON: ${err?.message ?? err}`);
  }
  return validateChangelog(parsed, file);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, fileArg] = process.argv.slice(2);
  const file = fileArg ? path.resolve(fileArg) : DEFAULT_CHANGELOG;
  try {
    if (command === "check") {
      const entries = readChangelog(file);
      console.log(`changelog: ok (${entries.length} releases, latest ${entries[0].build})`);
    } else if (command === "next") {
      const entries = readChangelog(file);
      console.log(nextChangelogBuild(entries));
    } else {
      console.error("usage: node tools/browser/lib/changelog.mjs <check|next> [path]");
      process.exitCode = 2;
    }
  } catch (err) {
    console.error(String(err?.message ?? err));
    process.exitCode = 1;
  }
}
