// Shared Milestone 2 anti-cheat guards. Kept byte-identical between
// d2-replay/src/sim/anticheatGuards.ts and d2-survivors-web/src/game/anticheatGuards.ts.

export interface MoveVector { x: number; y: number }
export type ScreenName = 'levelUp' | 'boons';
export interface ScreenGuardResult { ok: true; value?: unknown }
export interface ScreenGuardFault { ok: false; fault: 'stale_screen_cmd' }

export function clampMoveVector(move: MoveVector): MoveVector {
  const x = Number(move?.x);
  const y = Number(move?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: 0, y: 0 };
  const len = Math.sqrt(x * x + y * y);
  if (len > 1) return { x: x / len, y: y / len };
  return { x, y };
}

export function isIllegalMoveVector(move: MoveVector): boolean {
  const x = Number(move?.x);
  const y = Number(move?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return true;
  return Math.sqrt(x * x + y * y) > 1.01;
}

export function createScreenGuard() {
  let activeModal: ScreenName | null = null;
  let pendingPicks = 0;
  return {
    get activeModal(): ScreenName | null { return activeModal; },
    get pendingPicks(): number { return pendingPicks; },
    open(modal: ScreenName, picks: number): void {
      activeModal = modal;
      pendingPicks = Math.max(0, Math.floor(Number(picks) || 0));
    },
    close(): void {
      activeModal = null;
      pendingPicks = 0;
    },
    consume<T = unknown>(screen: ScreenName, call?: () => T): ScreenGuardResult | ScreenGuardFault {
      if (screen !== activeModal || pendingPicks <= 0) return { ok: false, fault: 'stale_screen_cmd' };
      pendingPicks -= 1;
      const value = call ? call() : undefined;
      return { ok: true, ...(call ? { value } : {}) };
    },
  };
}

export function stripDebugHandles(globalObj: Record<string, unknown>, isProd: boolean): Record<string, unknown> {
  if (isProd) {
    try { delete globalObj.__d2game; } catch { /* non-configurable handle */ }
  }
  return globalObj;
}
