// HOR-4230: after a lost display came back, players reported the run paused with no menu, or "stopped": the Esc menu it
// waited on is drawn on a canvas the GPU's loss can take too. The run now waits on the back screen, plain HTML: a tap
// anywhere, Enter, Space or Esc takes it up, once, and the screen goes with it.
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hideDisplayBack, showDisplayBack } from '../src/game/display.ts';

type Listener = (e: { code?: string; preventDefault(): void }) => void;

/** The few DOM calls the back screen makes, and what's on the page. */
class FakeElement {
  id = '';
  textContent = '';
  style: Record<string, string> = {};
  children: FakeElement[] = [];
  parent: FakeElement | null = null;
  listeners = new Map<string, Listener[]>();
  append(...nodes: FakeElement[]) {
    for (const node of nodes) {
      node.parent = this;
      this.children.push(node);
    }
  }
  remove() {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
    this.parent = null;
  }
  addEventListener(type: string, listener: Listener) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }
  dispatch(type: string) {
    for (const listener of this.listeners.get(type) ?? []) listener({ preventDefault() {} });
  }
}

const body = new FakeElement();
const windowKeys = new Set<Listener>();
const onPage = () => body.children.filter((c) => c.id === 'display-back');
const press = (code: string) => {
  let prevented = false;
  for (const listener of [...windowKeys]) listener({ code, preventDefault: () => (prevented = true) });
  return prevented;
};

beforeEach(() => {
  vi.stubGlobal('document', { createElement: () => new FakeElement(), body });
  vi.stubGlobal('addEventListener', (type: string, listener: Listener) => type === 'keydown' && windowKeys.add(listener));
  vi.stubGlobal('removeEventListener', (type: string, listener: Listener) => type === 'keydown' && windowKeys.delete(listener));
});

afterEach(() => {
  hideDisplayBack();
  body.children = [];
  windowKeys.clear();
  vi.unstubAllGlobals();
});

test('the back screen shows once, says the display is back, and a tap takes the run up once', () => {
  const resume = vi.fn();
  showDisplayBack(resume);
  showDisplayBack(resume);
  expect(onPage()).toHaveLength(1);
  const [screen] = onPage();
  expect(screen.children[0].children.map((c) => c.textContent)).toEqual(['The display is back', 'Click to continue the run']);
  screen.dispatch('click');
  expect(resume).toHaveBeenCalledOnce();
  expect(onPage()).toHaveLength(0);
  // Its keys go with it.
  expect(windowKeys.size).toBe(0);
});

test('Enter, Space or Esc takes the run up, before the game sees the key; other keys do nothing', () => {
  for (const code of ['Enter', 'Space', 'Escape']) {
    const resume = vi.fn();
    showDisplayBack(resume);
    expect(press('KeyW')).toBe(false);
    expect(resume).not.toHaveBeenCalled();
    expect(press(code)).toBe(true);
    expect(resume).toHaveBeenCalledOnce();
    expect(onPage()).toHaveLength(0);
  }
});

test('the run taken up some other way (the game resumed it) takes the screen down, with nothing resumed twice', () => {
  const resume = vi.fn();
  showDisplayBack(resume);
  hideDisplayBack();
  expect(onPage()).toHaveLength(0);
  expect(windowKeys.size).toBe(0);
  expect(press('Enter')).toBe(false);
  expect(resume).not.toHaveBeenCalled();
});
