// `os` shim: availableParallelism from navigator.hardwareConcurrency.

export function availableParallelism() {
  const n = globalThis.navigator?.hardwareConcurrency;
  return typeof n === "number" && n > 0 ? n : 1;
}

export function cpus() {
  return Array.from({ length: availableParallelism() }, () => ({}));
}

export function platform() {
  return "browser";
}

export function endianness() {
  return "LE";
}

export function totalmem() {
  return 0;
}

export function freemem() {
  return 0;
}

// The replay kit calls setPriority(PRIORITY_LOW) in a try/catch; no-op here.
export function setPriority() {}

export const constants = {
  priority: {
    PRIORITY_LOW: 19,
    PRIORITY_BELOW_NORMAL: 10,
    PRIORITY_NORMAL: 0,
    PRIORITY_ABOVE_NORMAL: -5,
    PRIORITY_HIGH: -10,
    PRIORITY_HIGHEST: -20,
  },
};

const os = { availableParallelism, cpus, platform, endianness, totalmem, freemem, setPriority, constants };
export default os;
