// vite.config.ts runs in Node; the project installs no Node types, so this declares the few calls it makes.
declare module 'node:child_process' {
  export function execSync(command: string, options: { cwd: string; encoding: 'utf8' }): string;
}
declare module 'node:crypto' {
  interface Hash {
    update(data: string | Uint8Array): Hash;
    digest(encoding: 'hex'): string;
  }
  export function createHash(algorithm: string): Hash;
}
declare module 'node:fs' {
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void;
  export function existsSync(path: string): boolean;
  export function readdirSync(path: string, options: { withFileTypes: true }): { name: string; isDirectory(): boolean; isFile(): boolean; isSymbolicLink(): boolean }[];
  export function readdirSync(path: string): string[];
  export function readFileSync(path: string, encoding: 'utf8'): string;
  export function readFileSync(path: string): Uint8Array;
  export function statSync(path: string): { mtimeMs: number; size: number; ino: number; isDirectory(): boolean };
  export function mkdirSync(path: string, options: { recursive: true; mode?: number }): void;
  export function writeFileSync(path: string, data: string | Uint8Array): void;
  // tools/online-mod.ts's invite codes to a new file, the owner's alone (HOR-7814).
  export function writeFileSync(path: string, data: string | Uint8Array, options: { flag?: string; mode?: number }): void;
}
// tools/recolor.ts, which the build runs (HOR-706).
declare module 'node:path' {
  export function join(...parts: string[]): string;
}
declare module 'node:zlib' {
  export function inflateSync(data: Uint8Array): Uint8Array;
}
declare const process: { env: Record<string, string | undefined> };
