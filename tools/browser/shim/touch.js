// Injected touch layer for phones and tablets (design §7.10).
// Nothing here edits the game bundle: boot.js calls installTouch(document)
// after shouldEnableTouch() says yes, and touch.css does the styling.

const TOUCH_CLASS = "d2s-touch";
const PORTRAIT_CLASS = "d2s-portrait";
const PLAY_PAGE_CLASS = "d2s-play-page";
const STYLE_HREF = "/shim/touch.css";

/** True on coarse pointers or with an explicit ?touch=1 override. */
export function shouldEnableTouch(matchMedia, search) {
  try {
    if (typeof matchMedia === "function" && matchMedia("(pointer: coarse)")?.matches) return true;
  } catch {
    // A broken matchMedia should not prevent the explicit override.
  }
  return /(?:^\?|&)touch=1(?:&|$)/.test(String(search ?? ""));
}

function addClass(el, name) {
  if (!el) return;
  if (el.classList && typeof el.classList.add === "function") {
    el.classList.add(name);
    return;
  }
  if (typeof el.className === "string") {
    const parts = el.className.split(/\s+/).filter(Boolean);
    if (!parts.includes(name)) parts.push(name);
    el.className = parts.join(" ");
  }
}

function removeClass(el, name) {
  if (!el) return;
  if (el.classList && typeof el.classList.remove === "function") {
    el.classList.remove(name);
    return;
  }
  if (typeof el.className === "string") {
    el.className = el.className
      .split(/\s+/)
      .filter((c) => c && c !== name)
      .join(" ");
  }
}

function findStylesheet(doc) {
  const head = doc.head ?? doc.querySelector?.("head") ?? null;
  if (!head) return { head: null, link: null };
  let link = null;
  try {
    if (typeof head.querySelector === "function") {
      link = head.querySelector(`link[href="${STYLE_HREF}"]`);
    }
  } catch {
    link = null;
  }
  if (!link && Array.isArray(head.children)) {
    link =
      head.children.find(
        (el) => el?.getAttribute?.("href") === STYLE_HREF || el?.href === STYLE_HREF,
      ) ?? null;
  }
  return { head, link };
}

function ensureStylesheet(doc) {
  const { head, link } = findStylesheet(doc);
  if (!head || link) return;
  const el = doc.createElement?.("link");
  if (!el) return;
  if (typeof el.setAttribute === "function") {
    el.setAttribute("rel", "stylesheet");
    el.setAttribute("href", STYLE_HREF);
  } else {
    el.rel = "stylesheet";
    el.href = STYLE_HREF;
  }
  if (typeof head.appendChild === "function") head.appendChild(el);
  else if (Array.isArray(head.children)) head.children.push(el);
}

function ensureViewport(doc) {
  let meta = null;
  try {
    meta = doc.querySelector?.('meta[name="viewport"]') ?? null;
  } catch {
    meta = null;
  }
  if (!meta) return;
  const current =
    (typeof meta.getAttribute === "function" ? meta.getAttribute("content") : meta.content) ?? "";
  if (/viewport-fit\s*=/.test(current)) return;
  const sep = current && !/;\s*$/.test(current) ? ", " : "";
  const next = `${current}${sep}viewport-fit=cover`;
  if (typeof meta.setAttribute === "function") meta.setAttribute("content", next);
  else meta.content = next;
}

function syncPortrait(doc) {
  const body = doc.body;
  if (!body) return;
  const view = doc.defaultView;
  const w = Number(view?.innerWidth);
  const h = Number(view?.innerHeight);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;
  if (h > w) addClass(body, PORTRAIT_CLASS);
  else removeClass(body, PORTRAIT_CLASS);
}

function suppressGestures(doc) {
  const prevent = (e) => {
    if (e && typeof e.preventDefault === "function") e.preventDefault();
  };
  if (typeof doc.addEventListener === "function") {
    doc.addEventListener("contextmenu", prevent);
    doc.addEventListener("gesturestart", prevent);
  }
  const view = doc.defaultView;
  if (view && typeof view.addEventListener === "function") {
    const onResize = () => syncPortrait(doc);
    view.addEventListener("resize", onResize);
    view.addEventListener("orientationchange", onResize);
  }
}

/**
 * On a phone the game is landscape-first. Installed PWAs lock immediately from
 * the manifest; browsers need fullscreen + a user gesture to lock orientation.
 * The first tap asks fullscreen, then locks landscape. Unsupported browsers
 * (iOS Safari) keep the CSS rotate hint.
 */
export function autoLandscape(doc) {
  if (!doc) return;
  const view = doc.defaultView;
  const orientation = view?.screen?.orientation;
  const type = typeof orientation?.type === "string" ? orientation.type : "";
  if (type.startsWith("landscape")) return;
  const lock = async () => {
    try {
      if (!doc.fullscreenElement && typeof doc.documentElement?.requestFullscreen === "function") {
        await doc.documentElement.requestFullscreen({ navigationUI: "hide" });
      }
    } catch {
      // Fullscreen may already be unavailable; still try the lock.
    }
    try {
      if (orientation && typeof orientation.lock === "function") {
        await orientation.lock("landscape");
      }
    } catch {
      // Orientation lock unsupported or refused; the rotate hint stays.
    }
  };
  if (orientation && typeof orientation.lock === "function") {
    Promise.resolve()
      .then(() => orientation.lock("landscape"))
      .catch(() => {});
  }
  const onGesture = () => {
    try {
      if (typeof doc.removeEventListener === "function") {
        doc.removeEventListener("pointerdown", onGesture, true);
      }
    } catch {
      // ignore
    }
    void lock();
  };
  try {
    if (typeof doc.addEventListener === "function") {
      doc.addEventListener("pointerdown", onGesture, { capture: true, passive: true });
    }
  } catch {
    // ignore
  }
}

function isPlayPage(doc, options) {
  if (options && typeof options.playPage === "boolean") return options.playPage;
  let pathname = "";
  try {
    pathname = String(doc.location?.pathname ?? doc.defaultView?.location?.pathname ?? "");
  } catch {
    pathname = "";
  }
  return pathname === "/play" || pathname.startsWith("/play/");
}

/** Adds the d2s-touch root class, the stylesheet link, viewport-fit and portrait state. */
export function installTouch(doc, options = {}) {
  if (!doc) return;
  addClass(doc.documentElement, TOUCH_CLASS);
  if (isPlayPage(doc, options)) addClass(doc.documentElement, PLAY_PAGE_CLASS);
  else removeClass(doc.documentElement, PLAY_PAGE_CLASS);
  ensureStylesheet(doc);
  ensureViewport(doc);
  syncPortrait(doc);
  suppressGestures(doc);
  if (isPlayPage(doc, options)) autoLandscape(doc);
}
