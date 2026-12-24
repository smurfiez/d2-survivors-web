// `readline` stub: the replay path never reaches it in the browser.
export function createInterface() {
  throw new Error("not available in the browser");
}

const readline = { createInterface };
export default readline;
