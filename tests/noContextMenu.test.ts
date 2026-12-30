// The browser's own right-click menu never opens on the game's or website's pages: a right-click belongs to the page,
// and one that no element claims does nothing rather than taking the keyboard.
import { describe, expect, test } from 'vitest';
import { installNoContextMenu } from '../src/noContextMenu.ts';

describe("the browser's own right-click menu", () => {
  test('is prevented on the page, in the capture phase, without stopping the event', () => {
    const listeners: { type: string; listener: (event: Event) => void; capture?: boolean }[] = [];
    const target = {
      addEventListener(type: string, listener: (event: Event) => void, capture?: boolean) {
        listeners.push({ type, listener, capture });
      },
    } as unknown as EventTarget;
    installNoContextMenu(target);
    expect(listeners).toHaveLength(1);
    expect(listeners[0].type).toBe('contextmenu');
    expect(listeners[0].capture).toBe(true);
    let stopped = false;
    const event = Object.assign(new Event('contextmenu', { cancelable: true }), {
      stopPropagation: () => (stopped = true),
      stopImmediatePropagation: () => (stopped = true),
    });
    listeners[0].listener(event);
    expect(event.defaultPrevented).toBe(true);
    expect(stopped).toBe(false);
  });
});
