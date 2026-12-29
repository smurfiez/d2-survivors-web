// Silent background shell updater for the Electrobun main process.
//
// Checks GitHub Releases for a newer shell (Electrobun picks bsdiff .patch
// deltas when available and falls back to .tar.zst), downloads it quietly,
// and pushes status into the page's update UI through the preload bridge.
// Offline/background network failures stay silent.

export interface ShellUpdateStatus {
  kind: "idle" | "checking" | "downloading" | "ready" | "installing" | "current" | "error";
  at?: number;
  percent?: number;
  build?: string;
  message?: string;
  manual?: boolean;
}

export interface UpdateCheckInfo {
  error?: string | null;
  updateAvailable?: boolean;
  version?: string | null;
}

export interface ShellUpdaterApi {
  checkForUpdate(): Promise<unknown>;
  downloadUpdate(): Promise<unknown>;
  updateInfo(): unknown;
  applyUpdate(): Promise<unknown>;
}

export interface MessageBoxOptions {
  type?: "info" | "question" | "error" | "warning";
  title?: string;
  message?: string;
  detail?: string;
  buttons?: string[];
  defaultId?: number;
  cancelId?: number;
}

export interface ShellUpdaterOptions {
  updater: ShellUpdaterApi;
  reply: (script: string) => void;
  showMessageBox: (options: MessageBoxOptions) => Promise<{ response?: number }> | { response?: number };
  windowTitle: string;
  isPackaged: boolean;
  startupDelayMs?: number;
  intervalMs?: number;
}

const DEFAULT_STARTUP_DELAY_MS = 5000;
const DEFAULT_INTERVAL_MS = 4 * 60 * 60 * 1000;

export function createShellUpdater(opts: ShellUpdaterOptions) {
  const startupDelayMs = opts.startupDelayMs ?? DEFAULT_STARTUP_DELAY_MS;
  const intervalMs = opts.intervalMs ?? DEFAULT_INTERVAL_MS;
  let running = false;
  let applying = false;
  let lastStatus: ShellUpdateStatus | null = null;
  let startupTimer: ReturnType<typeof setTimeout> | null = null;
  let intervalTimer: ReturnType<typeof setInterval> | null = null;

  function pushStatus(status: ShellUpdateStatus): void {
    lastStatus = status;
    opts.reply(
      `window.__d2sShellUpdateStatus && window.__d2sShellUpdateStatus(${JSON.stringify(status)})`,
    );
  }

  async function reportError(error: unknown, interactive: boolean): Promise<void> {
    if (!interactive) return;
    const detail = error instanceof Error ? error.message : String(error);
    try {
      await opts.showMessageBox({
        type: "error",
        title: opts.windowTitle,
        message: "Update failed",
        detail,
        buttons: ["OK"],
      });
    } catch {
      // A failing dialog must not leave the running guard stuck.
    }
  }

  async function apply(): Promise<boolean> {
    if (applying) return false;
    const info = opts.updater.updateInfo() as { updateReady?: boolean } | null | undefined;
    if (!info?.updateReady) {
      pushStatus({ kind: "error", at: Date.now() });
      return false;
    }
    applying = true;
    try {
      pushStatus({ kind: "installing", at: Date.now() });
      await opts.updater.applyUpdate();
      return true;
    } catch {
      pushStatus({ kind: "error", at: Date.now() });
      return false;
    } finally {
      applying = false;
    }
  }

  async function check({ interactive = false }: { interactive?: boolean } = {}): Promise<void> {
    if (running) return;
    running = true;
    try {
      let info: UpdateCheckInfo | null | undefined;
      try {
        info = (await opts.updater.checkForUpdate()) as UpdateCheckInfo | null | undefined;
      } catch (error) {
        await reportError(error, interactive);
        return;
      }
      if (info?.error) {
        await reportError(info.error, interactive);
        return;
      }
      if (!info?.updateAvailable) {
        if (interactive) {
          try {
            await opts.showMessageBox({
              type: "info",
              title: opts.windowTitle,
              message: "You're up to date.",
              detail: info?.version ? `Version ${info.version} is the latest release.` : "",
              buttons: ["OK"],
            });
          } catch {
            // The current status still reaches the page.
          }
        }
        pushStatus({ kind: "current", at: Date.now() });
        return;
      }

      pushStatus({ kind: "downloading", percent: 0, at: Date.now() });
      try {
        await opts.updater.downloadUpdate();
      } catch (error) {
        pushStatus({ kind: "error", at: Date.now() });
        await reportError(error, interactive);
        return;
      }
      const updateInfo = opts.updater.updateInfo() as { updateReady?: boolean } | null | undefined;
      if (!updateInfo?.updateReady) {
        pushStatus({ kind: "error", at: Date.now() });
        await reportError(new Error("The update did not finish downloading."), interactive);
        return;
      }
      const build = String(info.version || "new");
      pushStatus({ kind: "ready", build, at: Date.now() });
      if (!interactive) return;

      let response = 1;
      try {
        const answer = await opts.showMessageBox({
          type: "question",
          title: opts.windowTitle,
          message: `Version ${info.version} is ready. Restart now?`,
          detail:
            "Restart to finish installing the update. Your saves and extracted game files stay on this device.",
          buttons: ["Restart now", "Later"],
          defaultId: 0,
          cancelId: 1,
        });
        response = answer?.response ?? 1;
      } catch {
        response = 1;
      }
      if (response === 0) {
        const applied = await apply();
        if (!applied) await reportError(new Error("The update could not be installed."), true);
      }
    } finally {
      running = false;
    }
  }

  function handleMessage(detail: unknown): boolean {
    if (!detail || typeof detail !== "object") return false;
    const type = (detail as { type?: unknown }).type;
    if (type === "d2s:update:check") {
      void check({ interactive: false });
      return true;
    }
    if (type === "d2s:update:apply") {
      void apply();
      return true;
    }
    if (type === "d2s:update:state") {
      if (lastStatus) pushStatus(lastStatus);
      return true;
    }
    return false;
  }

  function start(): void {
    if (!opts.isPackaged) return;
    if (startupTimer !== null || intervalTimer !== null) return;
    startupTimer = setTimeout(() => {
      startupTimer = null;
      void check({ interactive: false });
    }, startupDelayMs);
    startupTimer.unref?.();
    intervalTimer = setInterval(() => {
      void check({ interactive: false });
    }, intervalMs);
    intervalTimer.unref?.();
  }

  function dispose(): void {
    if (startupTimer !== null) {
      clearTimeout(startupTimer);
      startupTimer = null;
    }
    if (intervalTimer !== null) {
      clearInterval(intervalTimer);
      intervalTimer = null;
    }
  }

  return { check, apply, handleMessage, start, dispose };
}
