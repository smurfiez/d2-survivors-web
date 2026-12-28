#!/usr/bin/env node
// Apply and verify the r/diablo2survivors refresh.
//
// Some community-appearance fields (icon, banners, Base color) are UI-only:
// Reddit's media upload API returns 403 for web sessions. Those were set
// through the operator's real Chrome (Look and Feel -> Community appearance);
// this script applies everything the legacy mod endpoints accept (settings,
// rules, flairs, welcome-post metadata) and verifies the whole result.
import { readFile } from "node:fs/promises";
import { loadSession } from "./lib/session.mjs";
import { formPost, getJson, RedditError, UA } from "./lib/api.mjs";
import {
  describeChanges,
  classifyKeyColor,
  rulesPlan,
  flairsPlan,
  findExistingWelcome,
  parseFlairTemplates,
} from "./lib/plan.mjs";
import { COPY } from "./copy.mjs";

const SR = "diablo2survivors";
const OLD = "https://old.reddit.com";
const WWW = "https://www.reddit.com";
const ABOUT_URL = `${WWW}/r/${SR}/about.json?raw_json=1`;
const EDIT_URL = `${WWW}/r/${SR}/about/edit.json?raw_json=1`;
const RULES_URL = `${WWW}/r/${SR}/about/rules.json`;
const FLAIR_PAGE = `${OLD}/r/${SR}/about/flair/`;
const OLD_EDIT_PAGE = `${OLD}/r/${SR}/about/edit/`;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => String(s ?? "").replace(/&amp;/g, "&");
const lower = (s) => String(s ?? "").toLowerCase();

async function getAbout(session) {
  return (await getJson(`${ABOUT_URL}&t=${Date.now()}`, { cookie: session.cookie })).data;
}

async function fetchText(url, cookie, accept = "text/html") {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: accept, Cookie: cookie },
  });
  if (!res.ok) throw new RedditError(`GET ${url} -> HTTP ${res.status}`);
  return res.text();
}

async function fetchBytes(url) {
  const res = await fetch(url, { headers: { "User-Agent": UA } });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get("content-type") || "", buf };
}

function pngSize(buf) {
  const isPng = buf.length > 24 && buf[0] === 0x89 && buf.subarray(1, 4).toString() === "PNG";
  return isPng ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null;
}

async function getNewPosts(session) {
  const j = await getJson(`${WWW}/r/${SR}/.json?limit=100&t=${Date.now()}`, {
    cookie: session.cookie,
  });
  return j.data.children.map((c) => c.data);
}

async function getFlairTemplates(session) {
  const html = await fetchText(`${FLAIR_PAGE}?t=${Date.now()}`, session.cookie);
  return parseFlairTemplates(html);
}

// ---------- apply ----------

function siteAdminFields(edit, session) {
  const fields = {};
  for (const [k, v] of Object.entries(edit)) {
    if (
      ["default_set", "subreddit_id", "subreddit_type", "content_options", "domain",
       "suggested_comment_sort", "welcome_message_text"].includes(k)
    ) continue;
    if (v === null || v === undefined) continue;
    fields[k] = typeof v === "object" ? JSON.stringify(v) : String(v);
  }
  fields.type = edit.subreddit_type || "public";
  fields.link_type = edit.content_options || "any";
  fields.sr = edit.subreddit_id;
  fields.name = SR;
  return fields;
}

async function applySettings(session, { dryRun }) {
  const about = await getAbout(session);
  const changes = describeChanges(about, COPY);
  console.log("settings changes:", changes.length ? "\n  " + changes.join("\n  ") : "(none)");
  if (dryRun || changes.length === 0) return;
  const edit = (await getJson(`${EDIT_URL}&t=${Date.now()}`, { cookie: session.cookie })).data;
  const fields = siteAdminFields(edit, session);
  fields.title = COPY.title;
  fields.public_description = COPY.publicDescription;
  fields.description = COPY.sidebarDescription;
  fields.restrict_posting = String(COPY.settings.restrictPosting);
  fields.key_color = COPY.settings.keyColor;
  try {
    await formPost(`${OLD}/api/site_admin`, fields, session);
    console.log("settings: applied via /api/site_admin");
  } catch (e) {
    if (classifyKeyColor(e) === "skip") {
      console.log(`settings: key_color skipped (${e.message})`);
      const fallback = { ...fields, key_color: "" };
      await formPost(`${OLD}/api/site_admin`, fallback, session);
    } else throw e;
  }
  console.log(
    "note: Base color and images live in Look and Feel -> Community appearance (UI-only); see README.",
  );
}

async function applyRules(session, { dryRun }) {
  const current = (await getJson(`${RULES_URL}?t=${Date.now()}`, { cookie: session.cookie })).rules;
  const desired = COPY.rules.map((r) => ({
    short_name: r.name,
    description: r.description,
    kind: "all",
  }));
  const plan = rulesPlan(current, desired);
  console.log(
    `rules: ${plan.delete.length} to remove, ${plan.add.length} to add`,
    plan.add.map((r) => r.short_name),
  );
  if (dryRun) return;
  for (const r of plan.delete) {
    await formPost(`${OLD}/api/remove_subreddit_rule`, { short_name: r.short_name }, session);
    await sleep(1300);
  }
  for (const r of plan.add) {
    await formPost(
      `${OLD}/api/add_subreddit_rule`,
      {
        kind: "all",
        short_name: r.short_name,
        description: r.description,
        violation_reason: r.short_name,
      },
      session,
    );
    await sleep(1300);
  }
}

async function applyFlairs(session, { dryRun }) {
  const existing = await getFlairTemplates(session);
  const plan = flairsPlan(existing, COPY.flairs);
  console.log(`flairs: ${plan.create.length} to create`, plan.create.map((f) => f.text));
  if (dryRun) return;
  for (const f of plan.create) {
    const res = await formPost(
      `${OLD}/r/${SR}/api/flairtemplate_v2`,
      {
        flair_type: "LINK_FLAIR",
        text: f.text,
        background_color: f.background,
        text_color: "light",
        mod_only: String(f.modOnly),
        allowable_content: "all",
        text_editable: "false",
        css_class: "",
      },
      session,
    );
    console.log(`flairs: created ${f.text} (${res.id})`);
    await sleep(1300);
  }
  await formPost(
    `${OLD}/r/${SR}/api/flairconfig`,
    {
      flair_enabled: "true",
      flair_position: "right",
      flair_self_assign_enabled: "true",
      link_flair_position: "right",
      link_flair_self_assign_enabled: "true",
    },
    session,
  );
  console.log("flairs: config saved (enabled + users can assign)");
}

async function applyPost(session, { dryRun }) {
  const posts = await getNewPosts(session);
  const post = findExistingWelcome(posts, COPY.welcomePost.title);
  if (!post) {
    throw new Error(
      "Welcome post not found. Create it with the welcome-card image embedded through " +
        "Reddit's editor (media upload API is UI-only) — see reddit/README.md.",
    );
  }
  const fullname = post.name || `t3_${post.id}`;
  const needFlair = post.link_flair_text !== "News";
  const needDist = post.distinguished !== "moderator";
  const needSticky = !post.stickied;
  console.log("post:", fullname, { needFlair, needDist, needSticky });
  if (dryRun) return;
  if (needFlair) {
    const templates = await getFlairTemplates(session);
    const news = templates.find((t) => t.text === "News");
    if (!news?.id) throw new Error("News flair template not found");
    await formPost(
      `${OLD}/r/${SR}/api/selectflair`,
      { link: fullname, flair_template_id: news.id, text: "News" },
      session,
    );
    await sleep(1300);
  }
  if (needDist) {
    await formPost(`${OLD}/api/distinguish`, { id: fullname, how: "yes" }, session);
    await sleep(1300);
  }
  if (needSticky) {
    await formPost(
      `${OLD}/api/set_subreddit_sticky`,
      { id: fullname, state: "true", num: "1" },
      session,
    );
    await sleep(1300);
  }
}

async function applyImages() {
  console.log(
    "images: community icon, desktop banner and mobile banner are applied in Chrome via " +
      "Mod Tools -> Look and Feel -> Community appearance (icon 256x256, banner 1920x384, " +
      "mobile banner 1600x480). Verify with: node reddit/verify.mjs",
  );
}

// ---------- verify ----------

function makeChecker() {
  const results = [];
  const check = (name, ok, detail = "") => {
    results.push({ name, ok: !!ok, detail: String(detail).slice(0, 200) });
    console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `: ${detail}`}`);
    return !!ok;
  };
  return { results, check, ok: () => results.every((r) => r.ok) };
}

export async function verifySettings(session, log = console.log) {
  const { results, check, ok } = makeChecker();
  const about = await getAbout(session);
  check("title", about.title === COPY.title, about.title);
  check("public_description", about.public_description === COPY.publicDescription);
  check("description", about.description === COPY.sidebarDescription);
  check(
    "key_color (buttons/links)",
    lower(about.key_color) === lower(COPY.settings.keyColor),
    about.key_color,
  );
  check(
    "primary_color (New Reddit key color mirror)",
    lower(about.primary_color) === lower(COPY.settings.keyColor),
    about.primary_color,
  );
  const oldEdit = await fetchText(`${OLD_EDIT_PAGE}?t=${Date.now()}`, session.cookie);
  check(
    "posting open (old.reddit type=public)",
    /name="type"[^>]*value="public"[^>]*checked|checked[^>]*name="type"[^>]*value="public"/.test(oldEdit),
    "type=public not selected",
  );

  const images = [
    ["community icon", about.community_icon, (d) => d && d.w === 256 && d.h === 256, "256x256"],
    [
      "desktop banner",
      about.banner_background_image,
      (d) => d && d.w >= 1920 && Math.abs(d.w / d.h - 5) < 0.02,
      "5:1 >= 1920",
    ],
    ["mobile banner", about.mobile_banner_image, (d) => d && d.w === 1600 && d.h === 480, "1600x480"],
  ];
  for (const [name, rawUrl, want, label] of images) {
    if (!rawUrl) {
      check(name, false, "missing URL");
      continue;
    }
    const url = unescapeHtml(rawUrl);
    const { status, type, buf } = await fetchBytes(url);
    const dims = pngSize(buf);
    check(
      `${name} image (${label})`,
      status === 200 && type.startsWith("image/") && want(dims),
      `status=${status} type=${type} dims=${dims ? `${dims.w}x${dims.h}` : "not png"}`,
    );
  }
  return { ok: ok(), results };
}

export async function verifyRules(session) {
  const { results, check, ok } = makeChecker();
  const rules = (await getJson(`${RULES_URL}?t=${Date.now()}`, { cookie: session.cookie })).rules;
  check("rule count", rules.length === COPY.rules.length, `${rules.length}`);
  COPY.rules.forEach((want, i) => {
    const got = rules[i];
    check(
      `rule ${i + 1}: ${want.name}`,
      got &&
        got.priority === i &&
        got.short_name === want.name &&
        got.description === want.description,
      got ? `${got.short_name} | ${got.description.slice(0, 40)}` : "missing",
    );
  });
  return { ok: ok(), results };
}

export async function verifyFlairs(session) {
  const { results, check, ok } = makeChecker();
  const templates = await getFlairTemplates(session);
  check("link flair count", templates.length === COPY.flairs.length, `${templates.length}`);
  for (const want of COPY.flairs) {
    const matches = templates.filter((t) => t.text === want.text);
    check(
      `flair: ${want.text}`,
      matches.length === 1 && lower(matches[0].background) === lower(want.background),
      matches.map((m) => m.background).join(",") || "missing",
    );
  }
  const news = templates.filter((t) => t.text === "News");
  check("News flair template id present", news.length === 1 && !!news[0].id);
  return { ok: ok(), results };
}

export async function verifyPost(session) {
  const { results, check, ok } = makeChecker();
  const posts = await getNewPosts(session);
  const matches = posts.filter((p) => p.title === COPY.welcomePost.title);
  check("welcome post count", matches.length === 1, `${matches.length}`);
  const p = matches[0];
  if (!p) return { ok: false, results };
  check("welcome post stickied", p.stickied === true);
  check("welcome post moderated", p.distinguished === "moderator", p.distinguished);
  check("welcome post flair News", p.link_flair_text === "News", p.link_flair_text);
  const firstLine = (p.selftext || "").split("\n")[0].trim();
  // Rich-text media posts serialize the inline image as ![img](<mediaId>).
  const mediaMatch = /^!\[img\]\(([a-z0-9]+)\)$/.exec(firstLine);
  check("welcome card is Reddit-hosted image at top", !!mediaMatch, firstLine.slice(0, 60));
  check(
    "welcome post body sections",
    // The rich-text editor normalizes "## X" headings to "# X".
    ["**Welcome.**", "# How to play", "# Links", "# Rules, in short"].every((s) =>
      (p.selftext || "").includes(s),
    ),
  );
  if (mediaMatch) {
    // Canonical media host for the same mediaId Reddit embeds at the top.
    const url = `https://i.redd.it/${mediaMatch[1]}.jpeg`;
    const { status, type, buf } = await fetchBytes(url);
    check(
      "welcome card URL resolves to image",
      status === 200 && type.startsWith("image/") && buf.length > 5000,
      `status=${status} type=${type} bytes=${buf.length}`,
    );
  }
  return { ok: ok(), results };
}

// ---------- CLI ----------

export async function runVerifyAll(session, log = console.log) {
  const parts = [
    ["settings", verifySettings],
    ["rules", verifyRules],
    ["flairs", verifyFlairs],
    ["post", verifyPost],
  ];
  let allOk = true;
  for (const [name, fn] of parts) {
    log(`--- ${name} ---`);
    const r = await fn(session, log);
    if (!r.ok) allOk = false;
  }
  log(allOk ? "ALL CHECKS PASSED" : "SOME CHECKS FAILED");
  return allOk;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMain) {
  const cmd = process.argv[2];
  const dryRun = process.argv.includes("--dry-run");
  try {
    const session = await loadSession();
    switch (cmd) {
      case "settings":
        await applySettings(session, { dryRun });
        break;
      case "rules":
        await applyRules(session, { dryRun });
        break;
      case "flairs":
        await applyFlairs(session, { dryRun });
        break;
      case "post":
        await applyPost(session, { dryRun });
        break;
      case "images":
        await applyImages();
        break;
      case "verify-settings":
        if (!(await verifySettings(session)).ok) process.exitCode = 1;
        break;
      case "verify-rules":
        if (!(await verifyRules(session)).ok) process.exitCode = 1;
        break;
      case "verify-flairs":
        if (!(await verifyFlairs(session)).ok) process.exitCode = 1;
        break;
      case "verify-post":
        if (!(await verifyPost(session)).ok) process.exitCode = 1;
        break;
      default:
        console.error(
          "usage: node reddit/apply.mjs <settings|rules|flairs|post|images|" +
            "verify-settings|verify-rules|verify-flairs|verify-post> [--dry-run]",
        );
        process.exitCode = 2;
    }
  } catch (e) {
    console.error(`error: ${e.message}`);
    process.exitCode = 1;
  }
}
