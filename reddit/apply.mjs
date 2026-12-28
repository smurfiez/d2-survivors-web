#!/usr/bin/env node
// Apply and verify the r/diablo2survivors refresh.
//
// Some community-appearance fields (icon, banners, Base color) are UI-only:
// Reddit's media upload API returns 403 for web sessions. Those were set
// through the operator's real Chrome (Look and Feel -> Community appearance);
// this script applies everything the legacy mod endpoints accept (settings,
// rules, flairs, welcome-post metadata) and verifies the whole result.
import { loadSession } from "./lib/session.mjs";
import { formPost, getJson, RedditError, UA } from "./lib/api.mjs";
import {
  describeChanges,
  classifyKeyColor,
  rulesPlan,
  flairsPlan,
  parseFlairTemplates,
  parseWelcomeImageLine,
  parseStickyRedirect,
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
const STICKY_URL = `${WWW}/r/${SR}/about/sticky.json`;
const LIST_URL = `${WWW}/r/${SR}/.json?limit=100`;
const TIMEOUT_MS = 30000;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unescapeHtml = (s) => String(s ?? "").replace(/&amp;/g, "&");
const lower = (s) => String(s ?? "").toLowerCase();

async function getAbout(session) {
  return (await getJson(`${ABOUT_URL}&t=${Date.now()}`, { cookie: session.cookie })).data;
}

async function fetchText(url, cookie, accept = "text/html") {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: accept, Cookie: cookie },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new RedditError(`GET ${url} -> HTTP ${res.status}`);
  return res.text();
}

async function fetchBytes(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const buf = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: res.headers.get("content-type") || "", buf };
}

function pngSize(buf) {
  const isPng = buf.length > 24 && buf[0] === 0x89 && buf.subarray(1, 4).toString() === "PNG";
  return isPng ? { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) } : null;
}

async function getNewPosts(session) {
  const j = await getJson(`${LIST_URL}&t=${Date.now()}`, { cookie: session.cookie });
  return j.data.children.map((c) => c.data);
}

async function listAllPosts(session, maxPages = 10) {
  const out = [];
  const seen = new Set();
  let after = null;
  for (let page = 0; page < maxPages; page++) {
    const url = `${LIST_URL}${after ? `&after=${encodeURIComponent(after)}` : ""}&t=${Date.now()}`;
    const j = await getJson(url, { cookie: session.cookie });
    for (const c of j.data.children) {
      if (!seen.has(c.data.id)) {
        seen.add(c.data.id);
        out.push(c.data);
      }
    }
    after = j.data.after;
    if (!after) break;
  }
  return out;
}

async function getStickySlot1Id(session) {
  const res = await fetch(STICKY_URL, {
    headers: { "User-Agent": UA, Accept: "application/json", Cookie: session.cookie },
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (res.status >= 300 && res.status < 400) return parseStickyRedirect(res.headers.get("location"));
  if (res.status === 200) {
    const j = await res.json();
    return j?.data?.children?.[0]?.data?.id ?? null;
  }
  if (res.status === 404) return null; // no stickied post
  throw new RedditError(`sticky lookup failed (HTTP ${res.status})`);
}

async function findWelcomeState(session) {
  const stickyId = await getStickySlot1Id(session);
  const byId = new Map((await listAllPosts(session)).map((p) => [p.id, p]));
  if (stickyId && !byId.has(stickyId)) {
    const j = await getJson(`${WWW}/r/${SR}/comments/${stickyId}/.json?limit=1&t=${Date.now()}`, {
      cookie: session.cookie,
    });
    const p = (Array.isArray(j) ? j[0] : j).data.children[0]?.data;
    if (p) byId.set(stickyId, p);
  }
  const matches = [...byId.values()].filter((p) => p.title === COPY.welcomePost.title);
  return { stickyId, matches };
}

async function getFlairTemplates(session) {
  const html = await fetchText(`${FLAIR_PAGE}?t=${Date.now()}`, session.cookie);
  return parseFlairTemplates(html);
}

// ---------- apply ----------

function siteAdminFields(edit) {
  const fields = {};
  for (const [k, v] of Object.entries(edit)) {
    if (
      [
        "default_set",
        "subreddit_id",
        "subreddit_type",
        "content_options",
        "domain",
        "suggested_comment_sort",
        "welcome_message_text",
      ].includes(k)
    ) {
      continue;
    }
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
  const fields = siteAdminFields(edit);
  fields.title = COPY.title;
  fields.public_description = COPY.publicDescription;
  fields.description = COPY.sidebarDescription;
  fields.key_color = COPY.settings.keyColor;
  try {
    await formPost(`${OLD}/api/site_admin`, fields, session);
    console.log("settings: applied via /api/site_admin");
  } catch (e) {
    if (classifyKeyColor(e) === "skip") {
      console.log(`settings: key_color skipped (${e.message})`);
      await formPost(`${OLD}/api/site_admin`, { ...fields, key_color: "" }, session);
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

function flairFields(f) {
  const fields = {
    flair_type: "LINK_FLAIR",
    text: f.text,
    background_color: f.background,
    text_color: "light",
    mod_only: String(f.modOnly),
    allowable_content: "all",
    text_editable: "false",
    css_class: "",
  };
  if (f.id) fields.flair_template_id = f.id;
  return fields;
}

async function applyFlairs(session, { dryRun }) {
  const existing = await getFlairTemplates(session);
  const plan = flairsPlan(existing, COPY.flairs);
  const changed = plan.delete.length + plan.update.length + plan.create.length;
  console.log(
    `flairs: ${plan.delete.length} to delete, ${plan.update.length} to update, ${plan.create.length} to create`,
  );
  if (dryRun) return;
  if (changed === 0) {
    console.log("flairs: already up to date");
    return;
  }
  for (const t of plan.delete) {
    await formPost(
      `${OLD}/r/${SR}/api/deleteflairtemplate`,
      { flair_template_id: t.id },
      session,
    );
    await sleep(1300);
  }
  for (const f of [...plan.update, ...plan.create]) {
    const res = await formPost(
      `${OLD}/r/${SR}/api/flairtemplate_v2`,
      flairFields(f),
      session,
    );
    console.log(`flairs: ${f.id ? "updated" : "created"} ${f.text} (${res.id})`);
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
  const { stickyId, matches } = await findWelcomeState(session);
  if (matches.length === 0) {
    throw new Error(
      "Welcome post not found. Create it with the welcome-card image embedded through " +
        "Reddit's editor (media upload API is UI-only) — see reddit/README.md.",
    );
  }
  if (matches.length > 1) {
    throw new Error(
      `Multiple welcome posts found (${matches.map((p) => p.id).join(", ")}); remove duplicates by hand.`,
    );
  }
  const post = matches[0];
  const fullname = post.name || `t3_${post.id}`;
  const state = {
    needFlair: post.link_flair_text !== "News",
    needDist: post.distinguished !== "moderator",
    needSticky: !post.stickied,
    needPinSlot1: stickyId !== post.id,
  };
  console.log("post:", fullname, state);
  if (dryRun) return;
  if (state.needFlair) {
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
  if (state.needDist) {
    await formPost(`${OLD}/api/distinguish`, { id: fullname, how: "yes" }, session);
    await sleep(1300);
  }
  if (state.needSticky || state.needPinSlot1) {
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

export async function verifySettings(session) {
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
    /name="type"[^>]*value="public"[^>]*checked|checked[^>]*name="type"[^>]*value="public"/.test(
      oldEdit,
    ),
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
  let modOnlyExposed = true;
  for (const want of COPY.flairs) {
    const matches = templates.filter((t) => t.text === want.text);
    const got = matches[0];
    check(
      `flair: ${want.text}`,
      matches.length === 1 && lower(got.background) === lower(want.background),
      matches.map((m) => m.background).join(",") || "missing",
    );
    if (got && got.modOnly === undefined) modOnlyExposed = false;
    else if (got) {
      check(`flair: ${want.text} mod-only=${want.modOnly}`, got.modOnly === want.modOnly, String(got.modOnly));
    }
  }
  if (!modOnlyExposed) {
    console.log(
      "note: legacy flair HTML does not expose mod_only; templates are created with modOnly per copy.mjs",
    );
  }
  const news = templates.filter((t) => t.text === "News");
  check("News flair template id present", news.length === 1 && !!news[0].id);
  return { ok: ok(), results };
}

export async function verifyPost(session) {
  const { results, check, ok } = makeChecker();
  const { stickyId, matches } = await findWelcomeState(session);
  check("welcome post count", matches.length === 1, `${matches.length}`);
  const p = matches[0];
  if (!p) return { ok: false, results };
  check("welcome post stickied", p.stickied === true);
  check("welcome post pinned to slot 1", stickyId === p.id, `slot1=${stickyId ?? "none"}`);
  check("welcome post moderated", p.distinguished === "moderator", p.distinguished);
  check("welcome post flair News", p.link_flair_text === "News", p.link_flair_text);
  const firstLine = (p.selftext || "").split("\n")[0].trim();
  // Rich-text media posts serialize the inline image as ![img](<mediaId>).
  const mediaId = parseWelcomeImageLine(firstLine);
  check("welcome card is Reddit-hosted image at top", !!mediaId, firstLine.slice(0, 60));
  check(
    "welcome post body sections",
    // The rich-text editor normalizes "## X" headings to "# X".
    [
      "**Welcome.**",
      "# How to play",
      "# Links",
      "# Rules, in short",
      "Original concept by Framara",
      "https://framara.net/projects/D2Survivors",
    ].every((s) => (p.selftext || "").includes(s)),
  );
  if (mediaId) {
    let resolved = null;
    for (const ext of ["jpeg", "jpg", "png"]) {
      const url = `https://i.redd.it/${mediaId}.${ext}`;
      const { status, type, buf } = await fetchBytes(url);
      if (status === 200 && type.startsWith("image/") && buf.length > 5000) {
        resolved = { url, type, bytes: buf.length };
        break;
      }
    }
    check(
      "welcome card URL resolves to image",
      !!resolved,
      resolved ? `${resolved.type} ${resolved.bytes}B` : `no image for media id ${mediaId}`,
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
    try {
      const r = await fn(session, log);
      if (!r.ok) allOk = false;
    } catch (e) {
      log(`FAIL ${name}: ${e.message}`);
      allOk = false;
    }
  }
  log(allOk ? "ALL CHECKS PASSED" : "SOME CHECKS FAILED");
  return allOk;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;

if (isMain) {
  const cmd = process.argv[2];
  const dryRun = process.argv.includes("--dry-run");
  const usage =
    "usage: node reddit/apply.mjs <settings|rules|flairs|post|images|" +
    "verify-settings|verify-rules|verify-flairs|verify-post> [--dry-run]";
  if (cmd === "images") {
    await applyImages();
  } else if (
    ![
      "settings",
      "rules",
      "flairs",
      "post",
      "verify-settings",
      "verify-rules",
      "verify-flairs",
      "verify-post",
    ].includes(cmd)
  ) {
    console.error(usage);
    process.exitCode = 2;
  } else {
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
      }
    } catch (e) {
      console.error(`error: ${e.message}`);
      process.exitCode = 1;
    }
  }
}
