// Pure planning helpers for applying the subreddit refresh.

export function describeChanges(about, copy) {
  // restrict_posting is intentionally absent: Reddit ignores the legacy flag
  // for public subreddits and verification checks old.reddit type=public.
  const desired = {
    title: copy.title,
    public_description: copy.publicDescription,
    description: copy.sidebarDescription,
    key_color: copy.settings.keyColor,
  };
  const changes = [];
  for (const [key, want] of Object.entries(desired)) {
    const have = about[key];
    const same =
      typeof want === "boolean"
        ? have === want
        : String(have ?? "").toLowerCase() === String(want ?? "").toLowerCase();
    if (!same) changes.push(`${key}: ${have} -> ${want}`);
  }
  return changes;
}

export function classifyKeyColor(errorOrMessage) {
  const msg = String(errorOrMessage?.message ?? errorOrMessage);
  return /color/i.test(msg) && /invalid|not allowed|bad|illegal/i.test(msg) ? "skip" : "fail";
}

// Reddit only appends rules at the end and deletes by name, so the plan keeps
// the longest matching prefix and replaces everything after it. Applying
// delete-then-add yields exactly the desired order.
export function rulesPlan(currentRules, desiredRules) {
  let prefix = 0;
  while (
    prefix < currentRules.length &&
    prefix < desiredRules.length &&
    currentRules[prefix].short_name === desiredRules[prefix].short_name &&
    currentRules[prefix].description === desiredRules[prefix].description
  ) {
    prefix++;
  }
  return {
    add: desiredRules.slice(prefix),
    delete: currentRules.slice(prefix),
  };
}

export function flairsPlan(currentTemplates, desiredFlairs) {
  const create = [];
  const update = [];
  const deleteTemplates = [];
  const desiredTexts = new Set(desiredFlairs.map((f) => f.text));
  for (const cur of currentTemplates) {
    if (!desiredTexts.has(cur.text)) deleteTemplates.push(cur);
  }
  for (const want of desiredFlairs) {
    const cur = currentTemplates.find((t) => t.text === want.text);
    if (!cur) {
      create.push(want);
      continue;
    }
    const bgMismatch =
      cur.background != null && cur.background.toLowerCase() !== want.background.toLowerCase();
    const modMismatch = cur.modOnly !== undefined && cur.modOnly !== want.modOnly;
    if (bgMismatch || modMismatch) update.push({ ...want, id: cur.id });
  }
  return { create, update, delete: deleteTemplates };
}

export function findExistingWelcome(posts, title) {
  return posts.find((p) => p.title === title) ?? null;
}

export function parseFlairTemplates(html) {
  const out = [];
  const blocks = html.match(
    /<div class="flairtemplate[^"]*"[\s\S]*?<form[\s\S]*?<\/form>/g,
  ) ?? [];
  for (const block of blocks) {
    const type = /name="flair_type" value="([^"]+)"/.exec(block)?.[1];
    if (type !== "LINK_FLAIR") continue;
    const id = /name="flair_template_id" value="([^"]+)"/.exec(block)?.[1] ?? null;
    const text = /name="text" value="([^"]*)"/.exec(block)?.[1] ?? "";
    // The page ends with an empty "add template" form carrying the same classes.
    if (!id || !text) continue;
    const background = /background-color:\s*(#[0-9a-fA-F]{6})/.exec(block)?.[1]?.toLowerCase() ?? null;
    const modCheckbox = /name="mod_only"[^>]*>/.exec(block)?.[0];
    const modOnly = modCheckbox ? /checked/.test(modCheckbox) : undefined;
    out.push({ id, type, text, background, modOnly });
  }
  return out;
}

// Rich-text media posts serialize their inline image as the first line
// `![img](<mediaId>)`; Reddit serves it at i.redd.it/<mediaId>.<ext>.
export function parseWelcomeImageLine(line) {
  return /^!\[img\]\(([A-Za-z0-9]+)\)\s*$/.exec(String(line).trim())?.[1] ?? null;
}

// /r/<sub>/about/sticky.json 302-redirects to the slot-1 sticky post.
export function parseStickyRedirect(location) {
  return /\/comments\/([a-z0-9]+)\//.exec(String(location || ""))?.[1] ?? null;
}
