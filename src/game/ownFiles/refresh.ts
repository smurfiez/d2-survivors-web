// What the website's setup does when the stored game files won't do as they are (HOR-867): a new build that extracts
// some parts differently, or files gone. The player picked their Diablo II folder once; the setup reads it again
// from the handle kept then (picker.ts) rather than ask for it:
//   - the browser still lets the page read it (Chrome's "allow on every visit"): at once, no click;
//   - it asks first (Chrome and Edge's usual, on a later visit): one click, UPDATE GAME FILES, and its prompt;
//   - no handle (Firefox and Safari keep none, or it was never kept) or the browser refused it: the folder is picked
//     again, and the page says which one was picked last time.
// Kept apart from the page so it can be tested in Node.
import type { DataCheck } from '../../../tools/extract/parts.ts';

/** The kept folder handle: none, or the browser's permission to read it (FileSystemHandle.queryPermission()). */
export type KeptAccess = 'none' | 'granted' | 'prompt' | 'denied';

export type RefreshPlan =
  /** The stored files are whole and current. */
  | { action: 'play' }
  /** Nothing known to read again: the setup's first page. */
  | { action: 'setup' }
  /**
   * Read the folder again: `steps` alone over what's stored (an update's outdated parts), or everything afresh when
   * undefined. `how`: from the kept handle at once (`silent`), after one click for the browser's prompt (`click`),
   * or by picking the folder again (`pick`).
   */
  | { action: 'refresh'; how: 'silent' | 'click' | 'pick'; steps?: string[] };

/**
 * `check`: what's stored (tools/extract/parts.ts checkData()). `choseOwn`: this browser played with its own files before
 * (choice.ts), so stored files that are all gone were there once. `access`: the kept handle's.
 */
export function refreshPlan(check: DataCheck, choseOwn: boolean, access: KeptAccess): RefreshPlan {
  if (check.state === 'ok') return { action: 'play' };
  // Nothing stored and never played with: a first visit (or a handle kept from a pick that never got as far).
  if (check.state === 'first' && !choseOwn) return { action: 'setup' };
  const how = access === 'granted' ? 'silent' : access === 'prompt' ? 'click' : 'pick';
  // A first extraction that never finished, with no folder to read again: the setup's first page, as before.
  if (check.state === 'missing' && !choseOwn && how === 'pick') return { action: 'setup' };
  const steps = check.state === 'outdated' ? check.outdated : undefined;
  return { action: 'refresh', how, steps };
}
