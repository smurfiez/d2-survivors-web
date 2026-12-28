// The save the hosted version's end page offers (HOR-5702, plain.ts): Softcore's, as the same code SAVES exports
// (saveTransfer.ts), to download as a file or copy. Hardcore's never (the owner's line, HOR-3532: Hardcore saves stay
// where they're played): the page only says so. Nothing here writes a save; the page reads Softcore's as SAVES does.
// No DOM, so the tests read it.
import { rememberedClass } from '../classSelect.ts';
import { loadSave, saveCode, type Save } from '../meta.ts';
import { hardcore, saveKeys } from '../saveMode.ts';

/** Which saves this browser holds: what the page offers (Softcore's) and what it says stays (Hardcore's). */
export function savesHeld(): { softcore: boolean; hardcore: boolean } {
  const held = (key: string) => {
    try {
      return localStorage.getItem(key) !== null;
    } catch {
      return false;
    }
  };
  return { softcore: held(saveKeys('softcore').save), hardcore: held(saveKeys('hardcore').save) };
}

/**
 * Softcore's stored save and its code, or null: none stored, or a page whose mode is Hardcore's (main.ts fixes the
 * page's as Softcore's, so its reads are Softcore's save). saveCode makes no code of a Hardcore save whatever asks.
 */
export async function endedExport(): Promise<{ save: Save; code: string } | null> {
  if (hardcore() || !savesHeld().softcore) return null;
  const save = loadSave(rememberedClass() ?? 'sorceress');
  if (save.mode === 'hc') return null;
  return { save, code: await saveCode(save) };
}
