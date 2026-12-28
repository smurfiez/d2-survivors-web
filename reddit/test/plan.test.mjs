import { test } from "node:test";
import assert from "node:assert/strict";
import {
  describeChanges,
  classifyKeyColor,
  rulesPlan,
  flairsPlan,
  findExistingWelcome,
  parseFlairTemplates,
  parseWelcomeImageLine,
  parseStickyRedirect,
} from "../lib/plan.mjs";
import { COPY } from "../copy.mjs";

const currentAbout = {
  title: "diablo2survivors",
  public_description: "https://d2survivors.lol",
  description: "https://d2survivors.lol",
  restrict_posting: true,
  primary_color: "#5B3FFF",
  key_color: "",
};

test("describeChanges lists every differing API-settable setting", () => {
  const changes = describeChanges(currentAbout, COPY);
  const fields = changes.map((c) => c.split(":")[0]);
  assert.deepEqual(fields.sort(), [
    "description",
    "key_color",
    "public_description",
    "title",
  ]);
  assert.ok(changes.includes("key_color:  -> #a87a2c"));
});

test("describeChanges is empty when the subreddit already matches", () => {
  const matched = {
    title: COPY.title,
    public_description: COPY.publicDescription,
    description: COPY.sidebarDescription,
    primary_color: "#a87a2c",
    key_color: "#a87a2c",
  };
  assert.deepEqual(describeChanges(matched, COPY), []);
});

test("describeChanges ignores the legacy restrict_posting flag", () => {
  const matched = {
    title: COPY.title,
    public_description: COPY.publicDescription,
    description: COPY.sidebarDescription,
    key_color: "#a87a2c",
    restrict_posting: true,
  };
  assert.deepEqual(describeChanges(matched, COPY), []);
});

test("key_color comparison is case-insensitive", () => {
  const matched = {
    title: COPY.title,
    public_description: COPY.publicDescription,
    description: COPY.sidebarDescription,
    key_color: "#A87A2C",
  };
  assert.deepEqual(describeChanges(matched, COPY), []);
});

test("classifyKeyColor skips only color rejections", () => {
  assert.equal(classifyKeyColor("INVALID_COLOR: that color is not allowed"), "skip");
  assert.equal(classifyKeyColor("BAD_KEY_COLOR: invalid key_color"), "skip");
  assert.equal(classifyKeyColor("RATELIMIT: you are doing that too much"), "fail");
  assert.equal(classifyKeyColor("USER_REQUIRED: please log in"), "fail");
});

const desiredRules = COPY.rules.map((r) => ({ short_name: r.name, description: r.description }));

function simulateRules(current, desired) {
  const plan = rulesPlan(current, desired);
  const state = current.filter((c) => !plan.delete.some((d) => d.short_name === c.short_name));
  return [...state, ...plan.add];
}

test("rulesPlan adds all five when subreddit has none", () => {
  const plan = rulesPlan([], desiredRules);
  assert.equal(plan.add.length, 5);
  assert.deepEqual(plan.delete, []);
});

test("rulesPlan is a no-op when rules already match in order", () => {
  const plan = rulesPlan(desiredRules, desiredRules);
  assert.deepEqual(plan.add, []);
  assert.deepEqual(plan.delete, []);
});

test("rulesPlan deletes stale trailing rules without touching matched prefix", () => {
  const current = [...desiredRules, { short_name: "No spam", description: "old stock rule" }];
  const plan = rulesPlan(current, desiredRules);
  assert.deepEqual(plan.delete.map((r) => r.short_name), ["No spam"]);
  assert.deepEqual(plan.add, []);
});

test("rulesPlan restores spec order after an edited or out-of-order rule", () => {
  const editedFirst = [
    { ...desiredRules[0], description: "different text" },
    ...desiredRules.slice(1),
  ];
  for (const current of [
    editedFirst,
    [desiredRules[2], desiredRules[0], desiredRules[1], desiredRules[3], desiredRules[4]],
    desiredRules.slice(2),
  ]) {
    const final = simulateRules(current, desiredRules);
    assert.deepEqual(
      final.map((r) => r.short_name),
      desiredRules.map((r) => r.short_name),
    );
    assert.deepEqual(final.map((r) => r.description), desiredRules.map((r) => r.description));
  }
});

test("converges after partial apply: any previously added prefix", () => {
  for (let i = 0; i <= desiredRules.length; i++) {
    const state = desiredRules.slice(0, i);
    const plan = rulesPlan(state, desiredRules);
    assert.deepEqual(plan.delete, []);
    assert.deepEqual(
      plan.add.map((r) => r.short_name),
      desiredRules.slice(i).map((r) => r.short_name),
    );
    const final = simulateRules(state, desiredRules);
    assert.deepEqual(
      final.map((r) => r.short_name),
      desiredRules.map((r) => r.short_name),
    );
    assert.equal(rulesPlan(final, desiredRules).add.length, 0);
  }
});

const desiredFlairs = COPY.flairs.map((f) => ({
  text: f.text,
  background: f.background,
  modOnly: f.modOnly,
}));

test("flairsPlan creates only missing flairs", () => {
  const plan = flairsPlan([], desiredFlairs);
  assert.equal(plan.create.length, 6);
  assert.deepEqual(plan.update, []);
  assert.deepEqual(plan.delete, []);
});

test("flairsPlan reports color/mod_only mismatches as updates and extras as deletes", () => {
  const current = [
    { id: "a", text: "News", background: "#000000" },
    { id: "b", text: "Clip", background: "#2a2119", modOnly: false },
    { id: "x", text: "Stale", background: "#111111" },
  ];
  const plan = flairsPlan(current, desiredFlairs);
  assert.deepEqual(plan.create.map((f) => f.text), ["Discussion", "Question", "Build", "Bug Report"]);
  assert.deepEqual(plan.update, [
    { id: "a", text: "News", background: "#a87a2c", modOnly: true },
  ]);
  assert.deepEqual(plan.delete.map((t) => t.text), ["Stale"]);
});

test("flairsPlan detects mod_only mismatch when the template exposes it", () => {
  const current = desiredFlairs.map((f) => ({
    id: f.text,
    text: f.text,
    background: f.background,
    modOnly: f.text === "News" ? false : f.modOnly,
  }));
  const plan = flairsPlan(current, desiredFlairs);
  assert.deepEqual(plan.update.map((u) => u.id), ["News"]);
});

test("flairsPlan treats undefined modOnly as compatible (old.reddit omits it)", () => {
  const current = desiredFlairs.map((f) => ({
    id: f.text,
    text: f.text,
    background: f.background,
  }));
  assert.deepEqual(flairsPlan(current, desiredFlairs).update, []);
});

test("findExistingWelcome finds the post by title and ignores others", () => {
  const posts = [{ id: "a", title: "Something else" }, { id: "b", title: COPY.welcomePost.title }];
  assert.equal(findExistingWelcome(posts, COPY.welcomePost.title).id, "b");
  assert.equal(findExistingWelcome([], COPY.welcomePost.title), null);
});

test("parseFlairTemplates reads link flair templates from old.reddit HTML", () => {
  const html = `
  <div class="flairtemplate flairrow"><form action="/post/flairtemplate" id=t1 method="post" class="flair-entry">
    <input type="hidden" name="flair_template_id" value="t1" /><input type="hidden" name="flair_type" value="LINK_FLAIR" />
    <span class="flairrichtext flaircolorlight linkflairlabel " title="News" style="background-color: #a87a2c; border-color: #a87a2c;"><span>News</span></span>
    <input type="text" size="32" maxlength="64" name="text" value="News" />
    <input type="checkbox" name="mod_only" checked />
  </form></div>
  <div class="flairtemplate flairrow"><form action="/post/flairtemplate" id=t2 method="post" class="flair-entry">
    <input type="hidden" name="flair_template_id" value="t2" /><input type="hidden" name="flair_type" value="USER_FLAIR" />
    <input type="text" name="text" value="Mod" />
  </form></div>
  <div class="flairtemplate flairrow"><form action="/post/flairtemplate" method="post" class="flair-entry">
    <input type="hidden" name="flair_type" value="LINK_FLAIR" />
    <input type="text" name="text" value="" />
  </form></div>`;
  const parsed = parseFlairTemplates(html);
  assert.deepEqual(parsed, [
    { id: "t1", type: "LINK_FLAIR", text: "News", background: "#a87a2c", modOnly: true },
  ]);
});

test("parseFlairTemplates leaves modOnly undefined when the page omits it", () => {
  const html = `<div class="flairtemplate flairrow"><form action="/post/flairtemplate" method="post">
    <input type="hidden" name="flair_template_id" value="t1" /><input type="hidden" name="flair_type" value="LINK_FLAIR" />
    <span style="background-color: #a87a2c"></span><input type="text" name="text" value="News" />
  </form></div>`;
  assert.equal(parseFlairTemplates(html)[0].modOnly, undefined);
});

test("parseWelcomeImageLine reads the rich-text media placeholder, case-insensitive", () => {
  assert.equal(parseWelcomeImageLine("![img](zfq90h0fjcai1)"), "zfq90h0fjcai1");
  assert.equal(parseWelcomeImageLine("![img](AbC123XYZ)"), "AbC123XYZ");
  assert.equal(parseWelcomeImageLine("https://preview.redd.it/abc.jpeg"), null);
});

test("parseStickyRedirect extracts the post id from a sticky.json redirect", () => {
  assert.equal(
    parseStickyRedirect(
      "https://www.reddit.com/r/diablo2survivors/comments/1yvtczs/welcome_to_rdiablo2survivors_play_d2_survivors_in/",
    ),
    "1yvtczs",
  );
  assert.equal(parseStickyRedirect(""), null);
});
