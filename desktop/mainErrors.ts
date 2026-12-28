// The main process's own errors (HOR-3175), apart from Electron for tests. StormLib's Emscripten build
// (@wowserhq/stormjs, which tools/install.ts brings into the main process to look at an install) adds Node handlers as
// it loads: one that throws every uncaught exception again, one that aborts on every unhandled rejection. Either ends
// the process at once, and since they're there Electron's own "A JavaScript error occurred" box never shows: any slip
// in the main process closed the whole app with no word (exit code 7), as a player's first extraction did at its end.
// So the app takes those two events back: an uncaught exception is logged and said in a box, once each, and the app
// goes on, as Electron does by default; an unhandled rejection is logged, as Node's default does.

export interface MainErrorHandlers {
  exception: (error: Error) => void;
  rejection: (reason: unknown) => void;
}

/** Puts `handlers` in place of every other listener for the process's uncaught exceptions and unhandled rejections. */
export function takeOverErrors(proc: NodeJS.Process, handlers: MainErrorHandlers) {
  proc.removeAllListeners('uncaughtException');
  proc.removeAllListeners('unhandledRejection');
  proc.on('uncaughtException', (error) => handlers.exception(error instanceof Error ? error : new Error(String(error))));
  proc.on('unhandledRejection', (reason) => handlers.rejection(reason));
}

/** An error in a line or two for the box: its message, and the first frame its stack names. */
export function errorSummary(error: Error): string {
  const frame = error.stack
    ?.split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith('at '));
  return frame ? `${error.message}\n${frame}` : error.message;
}
