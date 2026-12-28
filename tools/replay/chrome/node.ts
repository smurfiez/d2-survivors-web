// What play.ts and trace.ts import from Node, in the replay's browser page (HOR-8019, chrome/vite.config.ts's aliases):
// nothing is read or written from a page, and no git is asked (play.ts simulationCommit: the page sets
// D2S_REPLAY_ANY_BUILD, so it's never called).
export const existsSync = () => false;
export const readFileSync = (): never => {
  throw new Error('no files in the replay page');
};
export const writeFileSync = () => {};
export const appendFileSync = () => {};
export const execFileSync = (): never => {
  throw new Error('no processes in the replay page');
};
export const fileURLToPath = (url: string | URL) => String(url);
