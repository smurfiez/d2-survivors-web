// Pure planning helpers for applying the subreddit refresh.

export function describeChanges(about, copy) {
  const desired = {
    title: copy.title,
    public_description: copy.publicDescription,
    description: copy.sidebarDescription,
    restrict_posting: copy.settings.restrictPosting,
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

export function rulesPlan(currentRules, desiredRules) {
  const add = [];
  const del = [];
  const desiredNames = new Set(desiredRules.map((r) => r.short_name));
  for (const cur of currentRules) {
    const match = desiredRules.find(
      (r) => r.short_name === cur.short_name && r.description === cur.description,
    );
    if (!match) del.push(cur);
  }
  for (const want of desiredRules) {
    const match = currentRules.find(
      (r) => r.short_name === want.short_name && r.description === want.description,
    );
    if (!match) add.push(want);
  }
  return { add, delete: del };
}

export function flairsPlan(currentTemplates, desiredFlairs) {
  const have = new Set(currentTemplates.map((t) => t.text));
  return {
    create: desiredFlairs.filter((f) => !have.has(f.text)),
    existing: currentTemplates,
  };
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
    out.push({ id, type, text, background });
  }
  return out;
}
