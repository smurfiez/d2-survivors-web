// HOR-2437: the website extraction's failure on Firefox and Safari showed a stack frame and never the error, since
// their `stack` holds the frames alone. A worker sends `Name: message` first, which the setup screen shows.
import { describe, expect, test } from 'vitest';
import { errorText } from '../tools/web/protocol.ts';

const withStack = (error: Error, stack: string | undefined) => Object.assign(error, { stack });

describe("a worker's error as the page reads it (protocol.ts errorText)", () => {
  test("Firefox's and Safari's stack, frames alone: the error first, the frames after it", () => {
    const error = withStack(new TypeError('Buffer.alloc is not a function'), 'Y/</d.onmessage@https://d2survivors.example/import/worker.js:1:9573\n');
    expect(errorText(error).split('\n')[0]).toBe('TypeError: Buffer.alloc is not a function');
    expect(errorText(error)).toContain('d.onmessage@');
  });

  test("Chrome's stack, which starts with the error: sent as it is", () => {
    const stack = 'TypeError: Buffer.alloc is not a function\n    at d.onmessage (worker.js:1:9573)';
    expect(errorText(withStack(new TypeError('Buffer.alloc is not a function'), stack))).toBe(stack);
  });

  test('no stack, or not an Error', () => {
    expect(errorText(withStack(new RangeError('too far'), undefined))).toBe('RangeError: too far');
    expect(errorText('lost')).toBe('lost');
  });
});
