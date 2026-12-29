#!/usr/bin/env node
// Release gate: the tag must be electrobun/v<version>, and that version must
// match both package.json and app.version in electrobun.config.ts, so GitHub
// Releases and the updater metadata agree.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function fail(message) {
  console.error(`check-release-tag: ${message}`);
  process.exit(1);
}

const config = readFileSync(path.join(root, "electrobun.config.ts"), "utf8");
const match = /app:\s*\{[\s\S]*?\bversion:\s*["']([^"']+)["']/.exec(config);
if (!match) fail("could not read app.version from electrobun.config.ts");
const version = match[1];

let pkg;
try {
  pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));
} catch (err) {
  fail(`could not read version from package.json: ${err?.message ?? err}`);
}
if (!pkg || typeof pkg.version !== "string" || !pkg.version) {
  fail("could not read version from package.json");
}
if (pkg.version !== version) {
  fail(`package.json version ${pkg.version} does not match app.version ${version}`);
}

const ref = (process.env.GITHUB_REF_NAME ?? process.argv[2] ?? "").trim();
const prefix = "electrobun/v";
if (!ref.startsWith(prefix)) {
  fail(`tag must start with ${prefix} (got ${JSON.stringify(ref)})`);
}
const tagVersion = ref.slice(prefix.length);
if (tagVersion !== version) {
  fail(`tag ${ref} does not match app.version ${version}`);
}
console.log(`electrobun release tag ${ref} matches app.version ${version}`);
