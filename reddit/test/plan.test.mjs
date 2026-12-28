import { test } from "node:test";
import assert from "node:assert/strict";
import { describeChanges, classifyKeyColor } from "../lib/plan.mjs";
import { COPY } from "../copy.mjs";

const currentAbout = {
  title: "diablo2survivors",
  public_description: "https://d2survivors.lol",
  description: "https://d2survivors.lol",
  restrict_posting: true,
  primary_color: "#5B3FFF",
  key_color: "",
};

test("describeChanges lists every differing setting", () => {
  const changes = describeChanges(currentAbout, COPY);
  const fields = changes.map((c) => c.split(":")[0]);
  assert.deepEqual(fields.sort(), [
    "description",
    "key_color",
    "public_description",
    "restrict_posting",
    "title",
  ]);
  assert.ok(changes.includes("restrict_posting: true -> false"));
  assert.ok(changes.includes("key_color:  -> #a87a2c"));
});

test("describeChanges is empty when the subreddit already matches", () => {
  const matched = {
    title: COPY.title,
    public_description: COPY.publicDescription,
    description: COPY.sidebarDescription,
    restrict_posting: false,
    primary_color: "#a87a2c",
    key_color: "#a87a2c",
  };
  assert.deepEqual(describeChanges(matched, COPY), []);
});

test("key_color comparison is case-insensitive", () => {
  const matched = {
    title: COPY.title,
    public_description: COPY.publicDescription,
    description: COPY.sidebarDescription,
    restrict_posting: false,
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

import { rulesPlan, flairsPlan, findExistingWelcome, parseFlairTemplates } from "../lib/plan.mjs";

const desiredRules = COPY.rules.map((r) => ({ short_name: r.name, description: r.description }));

test("rulesPlan adds all five when subreddit has none", () => {
  const plan = rulesPlan([], desiredRules);
  assert.equal(plan.add.length, 5);
  assert.deepEqual(plan.delete, []);
});

test("rulesPlan is a no-op when rules already match", () => {
  const plan = rulesPlan(desiredRules, desiredRules);
  assert.deepEqual(plan.add, []);
  assert.deepEqual(plan.delete, []);
});

test("rulesPlan deletes stale rules and replaces changed descriptions", () => {
  const current = [
    { short_name: "No spam", description: "old stock rule" },
    { short_name: "Be civil", description: "different text" },
    ...desiredRules.slice(1),
  ];
  const plan = rulesPlan(current, desiredRules);
  assert.deepEqual(plan.delete.map((r) => r.short_name), ["No spam", "Be civil"]);
  assert.deepEqual(plan.add.map((r) => r.short_name), ["Be civil"]);
});

const desiredFlairs = COPY.flairs.map((f) => ({ text: f.text, background: f.background }));

test("flairsPlan creates only missing flairs", () => {
  assert.equal(flairsPlan([], desiredFlairs).create.length, 6);
  const existing = [{ text: "News" }, { text: "Clip" }];
  const plan = flairsPlan(existing, desiredFlairs);
  assert.deepEqual(plan.create.map((f) => f.text), ["Discussion", "Question", "Build", "Bug Report"]);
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
  assert.deepEqual(parsed, [{ id: "t1", type: "LINK_FLAIR", text: "News", background: "#a87a2c" }]);
});
