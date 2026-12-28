import { test } from "node:test";
import assert from "node:assert/strict";
import { COPY } from "../copy.mjs";

test("public description fits Reddit's 500 char limit", () => {
  assert.ok(COPY.publicDescription.length <= 500, `len=${COPY.publicDescription.length}`);
  assert.match(COPY.publicDescription, /d2s\.smurfiez\.com/);
  assert.match(COPY.publicDescription, /Browser port/i);
});

test("five rules within Reddit limits", () => {
  assert.equal(COPY.rules.length, 5);
  for (const r of COPY.rules) {
    assert.ok(r.name.length > 0 && r.name.length <= 50, r.name);
    assert.ok(r.description.length > 0 && r.description.length <= 500, r.name);
  }
  assert.deepEqual(
    COPY.rules.map((r) => r.name),
    [
      "Be civil",
      "Keep it about D2 Survivors and this port",
      "No game files, keys, or piracy",
      "No cheating on the ladder",
      "No spam or hard self-promotion",
    ],
  );
});

test("six post flairs with one mod-only News flair", () => {
  assert.equal(COPY.flairs.length, 6);
  const mod = COPY.flairs.filter((f) => f.modOnly);
  assert.equal(mod.length, 1);
  assert.equal(mod[0].text, "News");
  assert.equal(mod[0].background, "#a87a2c");
  assert.equal(mod[0].textColor, "#fff1c4");
  assert.match(COPY.flairs.find((f) => f.text === "Bug Report").background, /^#[0-9a-f]{6}$/);
});

test("sidebar description links play, setup, wiki, leaderboards and credits", () => {
  const s = COPY.sidebarDescription;
  for (const needle of [
    "https://d2s.smurfiez.com/play/",
    "https://d2s.smurfiez.com/setup",
    "https://d2s.smurfiez.com/wiki/",
    "https://d2s.smurfiez.com/leaderboards/",
    "https://d2s.smurfiez.com/patch-notes/",
    "https://d2survivors.lol",
    "https://discord.gg/QPdAMTSeNu",
    "Original game by framara / Horchata Studio",
    "https://framara.net/projects/D2Survivors",
  ]) {
    assert.ok(s.includes(needle), `missing ${needle}`);
  }
  assert.ok(s.includes("Original concept by Framara"), "missing original concept credit");
});

test("welcome post body structure and placeholder", () => {
  const b = COPY.welcomePost.body;
  assert.equal(COPY.welcomePost.title, "Welcome to r/diablo2survivors — play D2 Survivors in your browser");
  assert.ok(b.startsWith("![D2 Survivors — play in your browser]({{WELCOME_CARD_URL}})"));
  for (const h of ["## What it is", "## What you need", "## How to play", "## Links", "## Rules, in short"]) {
    assert.ok(b.includes(`\n${h}\n`), `missing heading ${h}`);
  }
  const how = b.slice(b.indexOf("## How to play"), b.indexOf("## Links"));
  assert.ok(how.includes("https://d2s.smurfiez.com/play/"));
  assert.ok(!how.includes("d2survivors.lol"), "how-to-play step must point at the fork, not upstream");
  assert.ok(b.includes("https://framara.net/projects/D2Survivors"), "missing Framara concept link");
  assert.ok(b.includes("Original concept by Framara"), "missing original concept credit");
});

test("no insecure http:// links in any copy", () => {
  const all = JSON.stringify(COPY);
  assert.equal(all.includes("http://"), false);
});
