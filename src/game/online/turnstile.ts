// Turnstile on the website (HOR-7088): the server asks a code's request to carry a Turnstile token (the design,
// section 2: scripted accounts kept out). Cloudflare's script, loaded the first time a code is asked for, runs its check
// unseen ('interaction-only'): only when it wants the player to tick its box does its widget show, in D2's dark, and
// PLAY ONLINE stands it under its panel, above the stones (HOR-7092). The desktop app's main process gets its own token (desktop/online.ts), so there this is never loaded.
import { diagnostics } from '../diagnostics.ts';

interface TurnstileApi {
  render(box: HTMLElement, options: Record<string, unknown>): string;
  remove(id: string): void;
}

const SCRIPT = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
/** How long the check may take, the player's tick included, before the request goes without it (and is refused). */
const WAIT_MS = 120_000;

let loading: Promise<TurnstileApi | null> | null = null;

/**
 * What Cloudflare's script throws from a widget of its own (a TurnstileError: its check failed, a widget gone) is the
 * check's failure, which the call has answered already: kept in COPY DIAGNOSTICS as a warning, not the game's error.
 */
let quieted = false;

function quietTurnstile() {
  if (quieted) return;
  quieted = true;
  const own = (thrown: unknown) => /TurnstileError/.test(thrown instanceof Error ? `${thrown.name}: ${thrown.message}` : String(thrown));
  globalThis.addEventListener?.(
    'error',
    (e) => {
      if (!own(e.error ?? e.message)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      diagnostics.note('warn', `turnstile: ${String(e.error?.message ?? e.message).slice(0, 200)}`);
    },
    true,
  );
  globalThis.addEventListener?.(
    'unhandledrejection',
    (e) => {
      if (!own(e.reason)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      diagnostics.note('warn', `turnstile: ${String((e.reason as Error)?.message ?? e.reason).slice(0, 200)}`);
    },
    true,
  );
}

function load(): Promise<TurnstileApi | null> {
  quietTurnstile();
  loading ??= new Promise((resolve) => {
    const script = document.createElement('script');
    script.src = SCRIPT;
    script.async = true;
    script.onload = () => resolve((globalThis as { turnstile?: TurnstileApi }).turnstile ?? null);
    script.onerror = () => {
      loading = null;
      resolve(null);
    };
    document.head.append(script);
  });
  return loading;
}

/**
 * A Turnstile token for `siteKey`'s widget, or null where the check couldn't run or didn't pass. Each call renders a
 * fresh widget in a fresh box, and takes both away once it's answered, so a try after a failure (TRY AGAIN, SEND CODE
 * again) starts clean. Cloudflare's own retries and refreshes are off: they reset the widget later, in a box this has
 * taken away by then ("Nothing to reset found for provided container", HOR-7088's 600010 in an embedded browser).
 * Whatever Cloudflare's script throws, here or later from the widget, is a failed check, never the game's error.
 */
export async function turnstileToken(siteKey: string, lang: 'en' | 'ko', ask?: (box: HTMLElement | null) => void): Promise<string | null> {
  const api = await load();
  if (!api) return null;
  const box = document.createElement('div');
  box.className = 'online-turnstile';
  document.body.append(box);
  return new Promise((resolve) => {
    let id: string | null = null;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const done = (token: string | null) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      ask?.(null);
      // The widget first, while its box is still there, then the box: after a callback, once Cloudflare is done.
      setTimeout(() => {
        try {
          if (id !== null) api.remove(id);
        } catch {
          // Already gone: nothing to take away.
        }
        box.remove();
      }, 0);
      resolve(token);
    };
    try {
      id = api.render(box, {
        sitekey: siteKey,
        appearance: 'interaction-only',
        theme: 'dark',
        language: lang,
        // Cloudflare wants a tick: the screen places the box and says so.
        'before-interactive-callback': () => ask?.(box),
        retry: 'never',
        'refresh-expired': 'never',
        'refresh-timeout': 'never',
        callback: (token: string) => done(token),
        'error-callback': () => {
          done(null);
          // Handled: Cloudflare's script doesn't throw it on.
          return true;
        },
        'expired-callback': () => done(null),
        'timeout-callback': () => done(null),
      });
    } catch {
      done(null);
      return;
    }
    timer = setTimeout(() => done(null), WAIT_MS);
  });
}
