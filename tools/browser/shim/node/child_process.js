// `child_process` stub: the replay path never reaches it in the browser.
const unavailable = () => {
  throw new Error("not available in the browser");
};

export const spawn = unavailable;
export const spawnSync = unavailable;
export const exec = unavailable;
export const execSync = unavailable;
export const execFile = unavailable;
export const execFileSync = unavailable;
export const fork = unavailable;

const childProcess = { spawn, spawnSync, exec, execSync, execFile, execFileSync, fork };
export default childProcess;
