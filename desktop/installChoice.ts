// Which of the Diablo II installs found on the computer the setup works from (HOR-9513), apart from Electron for tests.
import type { InstallCheck } from '../src/setup/types.ts';

/**
 * The first of the `pinned` installs that checks out (D2S_INSTALL, then the one the app remembers: a player's install
 * never changes on its own); else, among those `found` in the usual places, Diablo II: Resurrected before the classic
 * game, whichever is listed first, since the Warlock is only in its files; else the first folder there was, to say
 * what's wrong with it; else null.
 */
export function chooseInstall(pinned: readonly InstallCheck[], found: readonly InstallCheck[]): InstallCheck | null {
  const good = found.filter((c) => c.ok);
  return pinned.find((c) => c.ok) ?? good.find((c) => c.kind === 'd2r') ?? good[0] ?? pinned[0] ?? found[0] ?? null;
}
