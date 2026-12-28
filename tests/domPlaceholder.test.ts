// HOR-1081: lang/dom.ts translates a text box's placeholder, title and label (the game's words), never what's in it
// (the player's), so the SAVES window's import box reads in Korean.
import { beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('../src/game/lang/index.ts', () => ({
  tr: (text: string) => ({ 'Paste a save code here': '여기에 저장 코드를 붙여 넣으십시오', Import: '가져오기' })[text] ?? text,
}));

const { translateNode } = await import('../src/game/lang/dom.ts');

/** A bare element, as far as translateNode reads one: its tag, attributes and children. */
function element(tag: string, attributes: Record<string, string> = {}, childNodes: unknown[] = [], noTranslate = false) {
  return {
    nodeType: 1,
    tagName: tag,
    attributes,
    childNodes,
    matches: (selector: string) => selector.split(',').some((s) => s === tag || (s === '[data-no-translate]' && noTranslate)),
    closest: (selector: string) => (selector === '[data-no-translate]' && noTranslate ? {} : null),
    getAttribute: (name: string) => attributes[name] ?? null,
    setAttribute: (name: string, value: string) => (attributes[name] = value),
  };
}

describe("a text box's own words in Korean (lang/dom.ts)", () => {
  beforeEach(() => {
    vi.stubGlobal('Node', { TEXT_NODE: 3, ELEMENT_NODE: 1 });
  });

  test("the import box's placeholder reads in Korean; what the player pasted stays", () => {
    const pasted = { nodeType: 3, nodeValue: 'Import', parentElement: null as unknown };
    const box = element('textarea', { placeholder: 'Paste a save code here' }, [pasted]);
    pasted.parentElement = { closest: (s: string) => (s.includes('textarea') ? box : null) };
    const window = element('div', {}, [box]);
    translateNode(window as never);
    expect(box.attributes.placeholder).toBe('여기에 저장 코드를 붙여 넣으십시오');
    expect(pasted.nodeValue).toBe('Import');
  });

  test('an input marked data-no-translate keeps its placeholder', () => {
    const box = element('input', { placeholder: 'Paste a save code here' }, [], true);
    translateNode(box as never);
    expect(box.attributes.placeholder).toBe('Paste a save code here');
  });
});
