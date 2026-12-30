// The LOOT FILTER's panel (HOR-1641, lootFilter.ts), from GAME OPTIONS and from the Esc menu over a run, as HOR-9429
// laid it out: a PRESET line stepping through the ready-made filters, then one line a rule, each with an action, IN MY
// COLLECTION and RUNEWORDS each with an ethereal switch under it (HOR-6684, HOR-6787), PER ITEM (the Uniques tab's
// cards at KEEP and SELL, read only), BY KIND (the gear kinds' lines, WEAPONS to AMULETS, on a page of their own),
// CHARMS, JEWELS with CHASED JEWELS (HOR-9009), the Codex's, AFFIX & ROLL RULES (QoL #13: the eight curated affix
// rules, ROLL QUALITY and ETHEREAL UPGRADE on their own page), PROFILES & SHARE (QoL #13: built-in profiles, four saved
// slots and D2SF1 filter codes on their own page), and PREVIOUS MENU. The chosen line shows every action it has as words,
// the one set in its colour and the rest grey, as D2 greys what isn't picked (the Uniques tab's All, Kept, Missing); a
// click or tap on a word sets it. Under the lines one live sentence (lootFilter.ts outcome) says what the chosen line's
// items really get and which line wins, red where it takes what the player probably meant to keep, then what the filter
// never touches.
// Drawn in D2's font16 lines as CONTROLLER's (controllerScreen.ts), the chosen one gold, centred in the view on a
// desktop, a phone held sideways and one upright alike; where the action words don't fit beside the names (a phone held
// upright), they wrap, and the lines under them make room. A click or tap on a line chooses it, on the chosen one steps
// it on; the arrows, the D-pad or the stick step either way, and Esc or the pad's back leaves (a subpage: back to main).
// PRESET from CUSTOM asks first: a preset sets every line. The import overlay is plain DOM in D2's dark stone and bronze
// bevel, matching saveTransfer.ts's boxes.
import { play } from '../audio.ts';
import { TOUCH } from '../config.ts';
import { tr } from '../lang/index.ts';
import { isSidewaysPhone } from '../portrait.ts';
import {
  ACTION_NAMES,
  AFFIX_RULES,
  AFFIX_RULE_HINTS,
  AFFIX_RULE_NAMES,
  BY_KIND_HINT,
  BY_KIND_NAME,
  CHASED_JEWELS_NAME,
  chasesJewels,
  ETH_ONLY_NAMES,
  ETH_ONLY_STATES,
  ETH_RULES,
  ethOnly,
  KIND_PAGE,
  kindsSet,
  lineActions,
  LOOT_PRESETS,
  LOOT_RULES,
  outcome,
  outcomeLines,
  PER_ITEM_HINT,
  PER_ITEM_NAME,
  perItem,
  PRESET_ASK,
  presetHint,
  presetName,
  ROLL_MIN_OPTIONS,
  RULE_NAMES,
  ruleAction,
  stepPreset,
  stepRule,
  toggleAffixRule,
  withAffixRule,
  withChaseJewels,
  withEthOnly,
  withEthUpgrade,
  withRollMin,
  withRule,
  type AffixRuleId,
  type EthRule,
  type LineAction,
  type LootFilter,
  type LootRule,
} from '../lootFilter.ts';
import {
  BUILTIN_LOOT_PROFILES,
  PROFILE_SLOTS,
  decodeFilter,
  encodeFilterChecked,
  loadLootProfiles,
  saveLootProfile,
  type BuiltinLootProfile,
  type LootProfileSlot,
} from '../lootProfiles.ts';
import type { Context } from './screens.ts';
import { dim, wrapped } from './screens.ts';
import { HEIGHT, WIDTH, type Screen, type View } from './surface.ts';

/** The main page's opener for AFFIX & ROLL RULES (QoL #13). */
export const AFFIXES_NAME = 'AFFIX & ROLL RULES';
/** The main page's opener for PROFILES & SHARE (QoL #13). */
export const PROFILES_NAME = 'PROFILES & SHARE';
/** The affix page's roll-perfection line (QoL #13). */
export const ROLL_QUALITY_NAME = 'ROLL QUALITY';
/** The affix page's ethereal-upgrade switch (QoL #13). */
export const ETH_UPGRADE_NAME = 'ETHEREAL UPGRADE';
/** The profiles page's copy / import lines (QoL #13). */
export const COPY_CODE_NAME = 'COPY FILTER CODE';
export const IMPORT_CODE_NAME = 'IMPORT FILTER CODE';
/** The profile slots' actions. */
export const LOAD_NAME = 'LOAD';
export const SAVE_NAME = 'SAVE';
const AFFIXES_HINT = 'Pick up chosen rolls, whatever your lines say';
const PROFILES_HINT = 'Built-in profiles, your saved profiles and filter codes';
const ROLL_HINT = 'BETTER ONLY also keeps a twin at this roll or better';
const ETH_UPGRADE_HINT = 'At BETTER ONLY, keeps an ethereal twin when the copy you kept is not ethereal';
const COPY_HINT = 'Copies this filter as a D2SF1 code';
const IMPORT_HINT = 'Paste a D2SF1 filter code to use it';
const IMPORTED_HINT = 'Filter imported';
const PASTE_CODE_HINT = 'Paste a filter code here';
const SLOT_HINT = 'LOAD uses this profile, SAVE keeps the current filter';

/** A line: PRESET, a rule's, a rule's ethereal switch under it (HOR-6684), CHASED JEWELS, PER ITEM, BY KIND,
 * AFFIX & ROLL RULES, one affix rule, ROLL QUALITY, ETHEREAL UPGRADE, PROFILES & SHARE, a built-in profile, a saved
 * slot, COPY FILTER CODE, IMPORT FILTER CODE or PREVIOUS MENU. */
type Row =
  | { kind: 'preset' }
  | { kind: 'rule'; rule: LootRule }
  | { kind: 'eth'; rule: EthRule }
  | { kind: 'chase' }
  | { kind: 'items' }
  | { kind: 'kinds' }
  | { kind: 'affixes' }
  | { kind: 'profiles' }
  | { kind: 'affix'; rule: AffixRuleId }
  | { kind: 'roll' }
  | { kind: 'ethUpgrade' }
  | { kind: 'builtin'; index: number }
  | { kind: 'slot'; slot: number }
  | { kind: 'copy' }
  | { kind: 'import' }
  | { kind: 'back' };

/** The main page's lines (HOR-9429): the rarities, the collection's, PER ITEM, NOT FOR MY CLASS, BY KIND, the rest. */
const MAIN_ROWS: readonly Row[] = [
  { kind: 'preset' },
  ...LOOT_RULES.filter((rule) => !KIND_PAGE.includes(rule)).flatMap((rule): Row[] => [
    // NOT FOR MY CLASS's page-2 lines after it, as BY KIND.
    { kind: 'rule', rule },
    ...ETH_RULES.filter((line) => line === rule).map((line) => ({ kind: 'eth', rule: line }) as const),
    ...(rule === 'runeword' ? [{ kind: 'items' } as const] : []),
    ...(rule === 'other' ? [{ kind: 'kinds' } as const] : []),
    ...(rule === 'jewel' ? [{ kind: 'chase' } as const] : []),
  ]),
  { kind: 'affixes' },
  { kind: 'profiles' },
  { kind: 'back' },
];
/** The kinds page (HOR-9429): the gear kinds' lines, and PREVIOUS MENU back to the main page. */
const KIND_ROWS: readonly Row[] = [...KIND_PAGE.map((rule) => ({ kind: 'rule', rule }) as const), { kind: 'back' }];
/** The affixes page (QoL #13): the eight affix rules, ROLL QUALITY, ETHEREAL UPGRADE and PREVIOUS MENU. */
const AFFIX_ROWS: readonly Row[] = [
  ...AFFIX_RULES.map((rule) => ({ kind: 'affix', rule }) as const),
  { kind: 'roll' },
  { kind: 'ethUpgrade' },
  { kind: 'back' },
];
/** The profiles page (QoL #13): the three built-ins, four saved slots, COPY, IMPORT and PREVIOUS MENU. */
const PROFILE_ROWS: readonly Row[] = [
  ...BUILTIN_LOOT_PROFILES.map((_, index) => ({ kind: 'builtin', index }) as const),
  ...Array.from({ length: PROFILE_SLOTS }, (_, slot) => ({ kind: 'slot', slot }) as const),
  { kind: 'copy' },
  { kind: 'import' },
  { kind: 'back' },
];

type Page = 'main' | 'kinds' | 'affixes' | 'profiles';

/** The steps between lines, as the view's height allows: CONTROLLER's 22 where it's short, up to 31, for a finger on a phone. */
const STEP = { min: 18, max: 31 };
const TITLE_ROOM = 40;
/** Where D2's control panel starts over a run, in landscape: the life and mana numbers sit just above it. */
const PANEL_TOP = 548;
/**
 * Where the control panel starts on a phone held sideways, which draws it larger than the frame (style.css --sp-ctrl
 * over --ui-scale, HOR-2269): the hints under the lines ran onto it (HOR-3738).
 */
function sidewaysPanelTop() {
  const root = document.documentElement.style;
  const larger = (parseFloat(root.getPropertyValue('--sp-ctrl')) || 1) / (parseFloat(root.getPropertyValue('--ui-scale')) || 1);
  return HEIGHT - (HEIGHT - PANEL_TOP) * Math.max(1, larger);
}

/**
 * The foot of a screen drawn over a run (this one, the run's end screen: HOR-8682): clear of D2's control panel in
 * landscape, the view's own bottom upright (portrait's view already ends above it).
 */
export function overRunBottom(v: View) {
  return v.portrait ? v.bottom : Math.min(v.bottom, isSidewaysPhone() ? sidewaysPanelTop() : PANEL_TOP);
}

/** A half line between PRESET and the rules, and between the rules and PREVIOUS MENU. */
const GAP = 0.5;
/** Between two action words on the chosen line. */
const WORD_GAP = 14;

/**
 * Each action's colour on its line: PICK UP plain, KEEP a set item's green, HIDDEN D2's red, SELL and BETTER ONLY gold,
 * HIDE AND SELL D2's crafted orange (HOR-9429), so it no longer reads as SELL.
 */
const ACTION_COLORS: Record<LineAction, 'white' | 'green' | 'red' | 'gold' | 'orange'> = { pick: 'white', keep: 'green', hide: 'red', sell: 'gold', hidesell: 'orange', better: 'gold' };

/** The ethereal switches' hint (HOR-6684), under IN MY COLLECTION and RUNEWORDS alike. */
const ETH_ONLY_HINT = 'At ON, ethereal copies are always picked up and the line above acts on the rest';
/** CHASED JEWELS's hint (HOR-9009, lootFilter.ts CHASED_JEWEL_STATS). */
const CHASE_HINT = 'At ON, jewels with Skill Damage, Enemy Resistance, Attack Speed or Enhanced Damage are always picked up';
/** PRESET's hint where the panel's lines are no preset's. */
const CUSTOM_HINT = 'You set each line below';
// The three chase charms are always picked up (HOR-7178, lootFilter.ts ALWAYS_PICKED).
const NEVER_HINT = "Never hides or sells new uniques, Annihilus, Torches, Gheed's Fortunes, quest items or your drops. Buy Back keeps sales";

type ChoiceColor = 'white' | 'green' | 'red' | 'gold' | 'orange';
/** One action word on a chosen line: what it reads, whether it is the one set, its colour, and what it sets. Null leaves the filter as it is. */
type Choice = { word: string; lit: boolean; color: ChoiceColor; set: () => LootFilter | null };

/** A filter copied whole, arrays included, so a profile or preset opens without sharing the save's arrays. */
function cloneFilter(filter: LootFilter): LootFilter {
  return {
    ...filter,
    ...(filter.ethOnly && { ethOnly: { ...filter.ethOnly } }),
    ...(filter.keepAll && { keepAll: [...filter.keepAll] }),
    ...(filter.sellAll && { sellAll: [...filter.sellAll] }),
    ...(filter.affixRules && { affixRules: [...filter.affixRules] }),
  };
}

/**
 * A loaded profile's filter with the player's current Uniques-tab marks unless the profile carries its own (HOR-5272,
 * HOR-9330): a profile's LOAD keeps mid-run commands small and never drops the cards the player set by hand, while a
 * profile saved with its own KEEP ALL or SELL ALL loads those instead. A key in both is kept, as a card has one choice.
 */
function loadProfileFilter(profile: LootFilter, current: LootFilter): LootFilter {
  const next = cloneFilter(profile);
  const explicitKeep = profile.keepAll?.length ? [...profile.keepAll] : undefined;
  const explicitSell = profile.sellAll?.length ? [...profile.sellAll] : undefined;
  const explicitSold = new Set(explicitSell ?? []);
  const keep = explicitKeep ?? current.keepAll?.filter((key) => !explicitSold.has(key));
  const held = new Set(keep ?? []);
  const sell = (explicitSell ?? current.sellAll)?.filter((key) => !held.has(key));
  if (keep?.length) next.keepAll = keep;
  else delete next.keepAll;
  if (sell?.length) next.sellAll = sell;
  else delete next.sellAll;
  return next;
}

/** PER ITEM's value: the cards at KEEP and at SELL, or NONE. */
function perItemValue(filter: LootFilter) {
  const { keep, sell } = perItem(filter);
  return keep || sell ? `${keep} KEEP · ${sell} SELL` : 'NONE';
}
/** BY KIND's value: how many of its lines are set, or PICK UP while every one is. */
const kindsValue = (filter: LootFilter) => {
  const set = kindsSet(filter);
  return set ? `${set} SET` : ACTION_NAMES.pick;
};
/** Whether any affix rule, roll quality or ethereal upgrade is set. */
const affixesOn = (filter: LootFilter) => !!(filter.affixRules?.length || filter.rollMin !== undefined || filter.ethUpgrade === true);
/** A switch's two settings, as a rule's ON and OFF words. */
const onOffChoices = (on: boolean, set: (to: boolean) => LootFilter): Choice[] => [
  { word: ETH_ONLY_STATES.on, lit: on, color: 'gold', set: () => set(true) },
  { word: ETH_ONLY_STATES.off, lit: !on, color: 'white', set: () => set(false) },
];

/** D2's dark stone and bronze bevel, matching saveTransfer.ts's boxes and the plan's input style. */
function domEl<K extends keyof HTMLElementTagNameMap>(tag: K, style: Partial<CSSStyleDeclaration>, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node.style, style);
  if (text) node.textContent = text;
  return node;
}

export function lootFilterScreen(c: Context, back: () => void, overRun: boolean): Screen {
  const { surface } = c;
  let page: Page = 'main';
  let chosen = 0;
  /** PRESET pressed once from CUSTOM, asking before it replaces every line (HOR-9429): the way it would step. */
  let asking: number | null = null;
  /** COPY FILTER CODE's confirmation and IMPORT FILTER CODE's, shown until the page turns. */
  let copied = false;
  let imported = false;
  /** COPY FILTER CODE's refusal when the filter is too large for a code (QoL #13, MAX_FILTER_CODE_LENGTH). */
  let copyError: string | null = null;
  /** Where each line was drawn last, for the pointer; and the chosen line's action words. */
  let placed: { left: number; right: number; top: number; bottom: number }[] = [];
  let words: { left: number; right: number; top: number; bottom: number; set: () => void }[] = [];

  const rowsFor = (p: Page): readonly Row[] => (p === 'main' ? MAIN_ROWS : p === 'kinds' ? KIND_ROWS : p === 'affixes' ? AFFIX_ROWS : PROFILE_ROWS);
  const rows = () => rowsFor(page);
  const filter = (): LootFilter => c.lootFilter?.get() ?? {};
  const set = (next: LootFilter) => {
    copyError = null;
    c.lootFilter?.set(next);
  };
  const slotProfile = (slot: number): LootProfileSlot | null => loadLootProfiles()[slot] ?? null;
  const choose = (i: number) => {
    if (i !== chosen) asking = null;
    chosen = i;
  };
  const turn = (to: Page, from?: Page) => {
    play('click');
    page = to;
    asking = null;
    copied = false;
    imported = false;
    copyError = null;
    const list = rowsFor(to);
    // Back on the main page, the opener that led here is chosen again; a subpage opens on its first line.
    chosen = to === 'main' && from ? Math.max(0, list.findIndex((row) => row.kind === from)) : 0;
  };
  const leave = () => {
    if (page !== 'main') return turn('main', page);
    play('click');
    back();
  };
  const label = (row: Row): string => {
    switch (row.kind) {
      case 'preset':
        return 'PRESET';
      case 'rule':
        return RULE_NAMES[row.rule];
      case 'eth':
        return ETH_ONLY_NAMES[row.rule];
      case 'chase':
        return CHASED_JEWELS_NAME;
      case 'items':
        return PER_ITEM_NAME;
      case 'kinds':
        return BY_KIND_NAME;
      case 'affixes':
        return AFFIXES_NAME;
      case 'profiles':
        return PROFILES_NAME;
      case 'affix':
        return AFFIX_RULE_NAMES[row.rule];
      case 'roll':
        return ROLL_QUALITY_NAME;
      case 'ethUpgrade':
        return ETH_UPGRADE_NAME;
      case 'builtin':
        return BUILTIN_LOOT_PROFILES[row.index].name;
      case 'slot':
        return slotProfile(row.slot)?.name ?? `Profile ${row.slot + 1}`;
      case 'copy':
        return COPY_CODE_NAME;
      case 'import':
        return IMPORT_CODE_NAME;
      case 'back':
        return 'PREVIOUS MENU';
    }
  };
  /** A switch's setting (an ethereal switch, CHASED JEWELS, an affix rule, ETHEREAL UPGRADE): ON or OFF. */
  const switched = (row: Row): boolean | null => {
    if (row.kind === 'eth') return ethOnly(filter(), row.rule);
    if (row.kind === 'chase') return chasesJewels(filter());
    if (row.kind === 'affix') return !!filter().affixRules?.includes(row.rule);
    if (row.kind === 'ethUpgrade') return filter().ethUpgrade === true;
    return null;
  };
  const value = (row: Row): string | null => {
    const now = filter();
    switch (row.kind) {
      case 'preset':
        return presetName(now);
      case 'rule':
        return ACTION_NAMES[ruleAction(now, row.rule)];
      case 'eth':
      case 'chase':
      case 'affix':
      case 'ethUpgrade':
        return ETH_ONLY_STATES[switched(row) ? 'on' : 'off'];
      case 'items':
        return perItemValue(now);
      case 'kinds':
        return kindsValue(now);
      case 'affixes':
        return ETH_ONLY_STATES[affixesOn(now) ? 'on' : 'off'];
      case 'profiles':
        return null;
      case 'roll':
        return now.rollMin !== undefined ? `${now.rollMin}%` : ETH_ONLY_STATES.off;
      case 'builtin':
        return LOAD_NAME;
      case 'slot':
        return slotProfile(row.slot) ? LOAD_NAME : 'EMPTY';
      case 'copy':
        return copied ? 'COPIED' : 'COPY';
      case 'import':
        return imported ? 'IMPORTED' : 'IMPORT';
      case 'back':
        return null;
    }
  };
  /** The words a chosen line shows (HOR-9429): a rule's every action, a switch's ON and OFF; each with what it sets and its colour. */
  const choices = (row: Row): Choice[] | null => {
    const now = filter();
    if (row.kind === 'rule') {
      const at = ruleAction(now, row.rule);
      return lineActions(row.rule).map((action) => ({ word: ACTION_NAMES[action], lit: action === at, color: ACTION_COLORS[action], set: () => withRule(filter(), row.rule, action) }));
    }
    if (row.kind === 'eth') return onOffChoices(ethOnly(now, row.rule), (to) => withEthOnly(filter(), row.rule, to));
    if (row.kind === 'chase') return onOffChoices(chasesJewels(now), (to) => withChaseJewels(filter(), to));
    if (row.kind === 'affix') return onOffChoices(!!now.affixRules?.includes(row.rule), (to) => withAffixRule(filter(), row.rule, to));
    if (row.kind === 'ethUpgrade') return onOffChoices(now.ethUpgrade === true, (to) => withEthUpgrade(filter(), to));
    if (row.kind === 'roll') {
      const at = now.rollMin;
      return [
        { word: ETH_ONLY_STATES.off, lit: at === undefined, color: 'white', set: () => withRollMin(filter(), null) },
        ...ROLL_MIN_OPTIONS.map((option) => ({ word: `${option}%`, lit: at === option, color: 'gold' as const, set: () => withRollMin(filter(), option) })),
      ];
    }
    if (row.kind === 'slot') {
      const stored = slotProfile(row.slot);
      return [
        {
          word: LOAD_NAME,
          lit: !!stored,
          color: 'white',
          set: () => {
            if (!stored) return null;
            return loadProfileFilter(stored.filter, filter());
          },
        },
        {
          word: SAVE_NAME,
          lit: false,
          color: 'gold',
          set: () => {
            saveLootProfile(row.slot, stored?.name ?? '', filter());
            return null;
          },
        },
      ];
    }
    return null;
  };
  /** Copies the filter as a D2SF1 code, its confirmation in the COPY line's value, or its refusal below the lines. */
  const copyCode = () => {
    const result = encodeFilterChecked(filter());
    if (!result.ok) {
      copied = false;
      copyError = result.error;
      return;
    }
    copyError = null;
    const code = result.code;
    const done = () => {
      copied = true;
      imported = false;
    };
    const clip = typeof navigator === 'undefined' ? undefined : navigator.clipboard;
    if (clip && typeof clip.writeText === 'function') {
      done();
      try {
        void Promise.resolve(clip.writeText(code)).catch(() => (copied = false));
      } catch {
        copied = false;
      }
      return;
    }
    // Without the clipboard API (an http page, or permission refused): the old way, through a selected box.
    if (typeof document !== 'undefined') {
      const box = domEl('textarea', { position: 'fixed', left: '-9999px', top: '0' });
      box.value = code;
      box.readOnly = true;
      document.body?.append(box);
      box.select();
      try {
        document.execCommand?.('copy');
      } catch {
        // No copy command: the confirmation still says the code was made.
      }
      box.remove();
    }
    done();
  };
  /** The IMPORT FILTER CODE overlay: dark recessed box, bronze bevel, D2's text, matching saveTransfer.ts's fields. */
  const openImport = () => {
    if (typeof document === 'undefined' || !document.body) return;
    const root = domEl('div', {
      position: 'fixed',
      inset: '0',
      zIndex: '70',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(0, 0, 0, 0.78)',
      padding: '16px',
      boxSizing: 'border-box',
    });
    root.id = 'loot-filter-import';
    root.className = 'overlay';
    const panel = domEl('div', {
      display: 'flex',
      flexDirection: 'column',
      gap: '10px',
      width: 'min(560px, calc(100vw - 32px))',
      padding: '18px 22px',
      boxSizing: 'border-box',
      background: '#0c0a08',
      border: '2px solid #6e5a3a',
      boxShadow: 'inset 0 0 0 1px #9c8353',
      borderRadius: '0px',
      color: '#e8dcc4',
      fontFamily: 'var(--title-font)',
    });
    const heading = domEl('h2', { margin: '0', color: '#e8dcc4', fontFamily: 'var(--title-font)', fontWeight: 'normal', fontSize: '22px', letterSpacing: '0.04em', textAlign: 'center', borderRadius: '0px' }, tr(IMPORT_CODE_NAME));
    const hint = domEl('p', { margin: '0', color: '#9e9585', fontFamily: 'var(--title-font)', fontSize: '13px', textAlign: 'center' }, tr(IMPORT_HINT));
    const box = domEl('textarea', {
      width: '100%',
      minHeight: '96px',
      boxSizing: 'border-box',
      padding: '8px',
      resize: 'vertical',
      background: '#0c0a08',
      color: '#e8dcc4',
      border: '1px solid #6e5a3a',
      borderRadius: '0px',
      fontFamily: 'var(--title-font)',
      fontSize: '13px',
      lineHeight: '1.4',
      wordBreak: 'break-all',
    });
    box.placeholder = tr(PASTE_CODE_HINT);
    box.setAttribute('aria-label', tr(PASTE_CODE_HINT));
    box.spellcheck = false;
    box.autocomplete = 'off';
    box.rows = 4;
    const message = domEl('p', { margin: '0', minHeight: '1.4em', color: '#b82418', fontFamily: 'var(--title-font)', fontSize: '13px', textAlign: 'center' });
    const buttonStyle: Partial<CSSStyleDeclaration> = {
      padding: '8px 18px',
      background: '#14100c',
      color: '#e8dcc4',
      border: '1px solid #6e5a3a',
      borderRadius: '0px',
      fontFamily: 'var(--title-font)',
      fontSize: '14px',
      letterSpacing: '0.04em',
      textTransform: 'uppercase',
      cursor: 'pointer',
    };
    const importButton = domEl('button', buttonStyle, tr('IMPORT'));
    const cancelButton = domEl('button', buttonStyle, tr('CANCEL'));
    importButton.type = 'button';
    cancelButton.type = 'button';
    const actions = domEl('div', { display: 'flex', justifyContent: 'center', gap: '12px' });
    actions.append(importButton, cancelButton);
    panel.append(heading, hint, box, message, actions);
    root.append(panel);
    document.body.append(root);
    const close = () => {
      document.removeEventListener('keydown', keys, true);
      root.remove();
    };
    const runImport = () => {
      const result = decodeFilter(box.value);
      if (!result.ok) {
        message.textContent = tr(result.error);
        return;
      }
      close();
      imported = true;
      copied = false;
      set(result.filter);
    };
    const keys = (e: KeyboardEvent) => {
      e.stopPropagation();
      if (e.code === 'Escape') {
        e.preventDefault();
        close();
      } else if ((e.code === 'Enter' || e.code === 'NumpadEnter') && e.target === box) {
        e.preventDefault();
        runImport();
      }
    };
    importButton.onclick = runImport;
    cancelButton.onclick = close;
    document.addEventListener('keydown', keys, true);
    box.focus();
  };
  const step = (row: Row, by: number) => {
    if (row.kind === 'back') return leave();
    if (row.kind === 'kinds') return turn('kinds');
    if (row.kind === 'affixes') return turn('affixes');
    if (row.kind === 'profiles') return turn('profiles');
    if (row.kind === 'items') return;
    if (row.kind === 'copy') {
      play('click');
      return copyCode();
    }
    if (row.kind === 'import') {
      play('click');
      return openImport();
    }
    play('click');
    if (row.kind === 'preset') {
      // From CUSTOM, the first press asks and the second, the same way, replaces every line (HOR-9429).
      if (presetName(filter()) === 'CUSTOM' && asking !== by) return void (asking = by);
      asking = null;
      return set(stepPreset(filter(), by));
    }
    if (row.kind === 'affix') return set(toggleAffixRule(filter(), row.rule));
    if (row.kind === 'roll') {
      const options: (number | null)[] = [null, ...ROLL_MIN_OPTIONS];
      const at = Math.max(0, options.findIndex((option) => (option ?? null) === (filter().rollMin ?? null)));
      return set(withRollMin(filter(), options[(at + by + options.length) % options.length] as (typeof ROLL_MIN_OPTIONS)[number] | null));
    }
    if (row.kind === 'ethUpgrade') return set(withEthUpgrade(filter(), filter().ethUpgrade !== true));
    if (row.kind === 'builtin') {
      const profile: BuiltinLootProfile = BUILTIN_LOOT_PROFILES[row.index];
      return set(loadProfileFilter(profile.filter, filter()));
    }
    if (row.kind === 'slot') {
      const stored = slotProfile(row.slot);
      if (stored) return set(loadProfileFilter(stored.filter, filter()));
      return void saveLootProfile(row.slot, '', filter());
    }
    // A switch has two settings, so either way flips it.
    set(row.kind === 'eth' ? withEthOnly(filter(), row.rule, !ethOnly(filter(), row.rule)) : row.kind === 'chase' ? withChaseJewels(filter(), !chasesJewels(filter())) : stepRule(filter(), row.rule, by));
  };
  /** The chosen line's sentence, in the player's language; red where it warns. */
  const said = (row: Row): { text: string; red: boolean } => {
    const now = filter();
    switch (row.kind) {
      case 'rule': {
        const o = outcome(now, row.rule);
        return { text: outcomeLines(o, tr).join(' '), red: o.warn };
      }
      case 'preset':
        return asking !== null ? { text: TOUCH ? PRESET_ASK.tap : PRESET_ASK.click, red: true } : { text: presetHint(now) ?? CUSTOM_HINT, red: false };
      case 'eth':
        return { text: ETH_ONLY_HINT, red: false };
      case 'chase':
        return { text: CHASE_HINT, red: false };
      case 'items':
        return { text: TOUCH ? PER_ITEM_HINT.tap : PER_ITEM_HINT.click, red: false };
      case 'kinds':
        return { text: BY_KIND_HINT, red: false };
      case 'affixes':
        return { text: AFFIXES_HINT, red: false };
      case 'profiles':
        return { text: PROFILES_HINT, red: false };
      case 'affix':
        return { text: AFFIX_RULE_HINTS[row.rule], red: false };
      case 'roll':
        return { text: ROLL_HINT, red: false };
      case 'ethUpgrade':
        return { text: ETH_UPGRADE_HINT, red: false };
      case 'builtin':
        return { text: BUILTIN_LOOT_PROFILES[row.index].hint, red: false };
      case 'slot':
        return { text: SLOT_HINT, red: false };
      case 'copy':
        return { text: copyError ?? COPY_HINT, red: !!copyError };
      case 'import':
        return { text: imported ? IMPORTED_HINT : IMPORT_HINT, red: false };
      case 'back':
        return { text: TOUCH ? 'Tap a line to change it' : 'Enter or arrows to change - Esc to go back', red: false };
    }
  };
  const inside = (p: { left: number; right: number; top: number; bottom: number }, x: number, y: number) => x >= p.left && x < p.right && y >= p.top && y < p.bottom;
  const rowAt = (x: number, y: number) => placed.findIndex((p) => inside(p, x, y));

  return {
    draw(g) {
      const v = surface.view;
      const lines = rows();
      // Over a run, the run darkened more than the Esc menu's: font16's lines over the floor's names must still read.
      if (!overRun) surface.picture(g, c.manifest.menu);
      dim(v, g, overRun ? 0.6 : 0.75);
      // Over a run in landscape, clear of D2's control panel along the bottom (portrait's view already ends above it).
      const bottom = overRun ? overRunBottom(v) : v.bottom;
      const tan = surface.color('tan');
      const grey = surface.color('grey');
      const gold = surface.color('gold');
      const white = surface.color('white');
      // Under the lines, the chosen one's sentence and what the filter never touches, wrapped to the view (a phone held
      // upright wraps each to two or three rows). Room for the tallest any line of the page says, so the lines never
      // move as the choice does.
      const now = said(lines[chosen]);
      const sentence = wrapped(surface, v, now.text, { font: 'font16', color: now.red ? surface.color('red') : tan });
      const never = wrapped(surface, v, NEVER_HINT, { font: 'font8', color: grey });
      const tallest = Math.max(sentence.height, ...lines.map((row) => wrapped(surface, v, said(row).text, { font: 'font16', color: tan }).height));
      const hintRoom = 8 + tallest + 4 + never.height + 4;
      // One column, names right of the split and values left of it, shrunk together where the view is narrow (a phone
      // held upright): the widest name and the widest value fit either side.
      const width = (text: string) => surface.text(text, { font: 'font16' }).width;
      const allRows = [...MAIN_ROWS, ...KIND_ROWS, ...AFFIX_ROWS, ...PROFILE_ROWS];
      const widest = Math.max(...allRows.map((row) => width(label(row))));
      const values = [
        ...LOOT_PRESETS.map((preset) => preset.name),
        'CUSTOM',
        ...Object.values(ACTION_NAMES),
        ...Object.values(ETH_ONLY_STATES),
        ...Object.values(AFFIX_RULE_NAMES),
        ...ROLL_MIN_OPTIONS.map((option) => `${option}%`),
        ...BUILTIN_LOOT_PROFILES.map((profile) => profile.name),
        LOAD_NAME,
        SAVE_NAME,
        'EMPTY',
        'COPY',
        'COPIED',
        'IMPORT',
        'IMPORTED',
        perItemValue(filter()),
        kindsValue(filter()),
      ];
      const longest = Math.max(...values.map(width));
      const scale = Math.min(1, (v.width - 32 - 16) / (widest + longest));
      // The widest row of action words (IN MY COLLECTION's six): beside the names where the view has the room, and the
      // whole block centred on it; wrapped under itself where it hasn't.
      const rowWidth = (row: Row) => (choices(row) ?? []).reduce((sum, choice, i) => sum + (i ? WORD_GAP : 0) + width(choice.word), 0);
      const widestRow = Math.max(...allRows.map(rowWidth));
      const block = (widest + 16 + widestRow) * scale;
      const fits = block <= v.width - 32;
      const split = fits
        ? Math.round(v.x + (v.width - block) / 2 + widest * scale + 8)
        : Math.min(Math.max(WIDTH / 2, v.x + 16 + widest * scale + 8), v.x + v.width - 16 - longest * scale - 8);
      const right = v.x + v.width - 16;
      /** The chosen line's words laid out from the split, wrapping where they reach the view's edge: each word's place and row. */
      const layout = (row: Row) => {
        const placedWords: { x: number; line: number }[] = [];
        let x = split + 8;
        let line = 0;
        for (const choice of choices(row) ?? []) {
          const w = width(choice.word) * scale;
          if (x > split + 8 && x + w > right) {
            line++;
            x = split + 8;
          }
          placedWords.push({ x, line });
          x += w + WORD_GAP * scale;
        }
        return { placedWords, rows: 1 + (placedWords.at(-1)?.line ?? 0) };
      };
      // Room for the most rows a chosen line's words take on this page, wherever it is.
      const extra = Math.max(0, ...lines.map((row) => layout(row).rows - 1));
      const room = bottom - v.top - 16 - TITLE_ROOM - hintRoom;
      const ruled = lines.filter((row) => row.kind !== 'preset' && row.kind !== 'back').length;
      // PRESET (the first page's), the rules, PREVIOUS MENU, the half lines between, and the chosen line's wrapped words.
      const spans = (page === 'main' ? 1 + 2 * GAP : GAP) + ruled + 1 + extra;
      const lineStep = Math.max(STEP.min, Math.min(STEP.max, Math.floor(room / spans)));
      const height = TITLE_ROOM + spans * lineStep + hintRoom;
      const first = Math.round(Math.max(v.top + 8, (v.top + bottom) / 2 - height / 2));
      surface.printFit(g, 'LOOT FILTER', WIDTH / 2, first, { font: 'font30' }, v.width - 16);
      // Each line's row, PRESET's half a line above the rules and PREVIOUS MENU's half a line under them, and the chosen
      // line's wrapped words taking the rows under it.
      let y = first + TITLE_ROOM;
      words = [];
      placed = lines.map((row, i) => {
        if (row.kind === 'back') y += GAP * lineStep;
        const top = y - (lineStep - 16) / 2;
        const lit = i === chosen;
        const shown = value(row);
        const wordsOf = lit ? choices(row) : null;
        const laid = wordsOf ? layout(row) : null;
        const tall = (laid?.rows ?? 1) * lineStep;
        let spot: { left: number; right: number; top: number; bottom: number };
        if (shown === null) {
          const text = surface.text(label(row), { font: 'font16', color: lit ? gold : white });
          g.drawImage(text, Math.round(WIDTH / 2 - text.width / 2), y);
          surface.target(label(row), WIDTH / 2 - text.width / 2, top, text.width, lineStep);
          spot = { left: -Infinity, right: Infinity, top, bottom: top + lineStep };
        } else {
          const name = surface.text(label(row), { font: 'font16', color: lit ? gold : grey });
          g.drawImage(name, Math.round(split - 8 - name.width * scale), y, name.width * scale, name.height * scale);
          if (wordsOf && laid) {
            // Every action as a word (HOR-9429): the one set in its colour, the rest grey; each takes its own press.
            wordsOf.forEach((choice, n) => {
              const at = laid.placedWords[n];
              const text = surface.text(choice.word, { font: 'font16', color: choice.lit ? surface.color(choice.color) : grey });
              const wy = y + at.line * lineStep;
              g.drawImage(text, Math.round(at.x), wy, text.width * scale, text.height * scale);
              const wTop = wy - (lineStep - 16) / 2;
              surface.target(`${label(row)}: ${choice.word}`, at.x - WORD_GAP / 2, wTop, text.width * scale + WORD_GAP, lineStep);
              words.push({
                left: at.x - (WORD_GAP * scale) / 2,
                right: at.x + text.width * scale + (WORD_GAP * scale) / 2,
                top: wTop,
                bottom: wTop + lineStep,
                set: () => {
                  play('click');
                  const next = choice.set();
                  if (next) set(next);
                },
              });
            });
          } else {
            const action = row.kind === 'rule' ? ruleAction(filter(), row.rule) : null;
            // A switch at ON in gold, as the actions that take a drop are; OFF plain, as PICK UP. PER ITEM and BY KIND
            // plain, the preset gold while chosen.
            const on = !!switched(row);
            const color = action
              ? surface.color(ACTION_COLORS[action])
              : on
                ? gold
                : switched(row) === false
                  ? white
                  : row.kind === 'copy' && copied
                    ? gold
                    : lit && row.kind === 'preset'
                      ? gold
                      : white;
            const setting = surface.text(shown, { font: 'font16', color });
            g.drawImage(setting, Math.round(split + 8), y, setting.width * scale, setting.height * scale);
          }
          // The whole line takes a press, its name and its action alike.
          surface.target(label(row), split - 8 - widest * scale, top, widest * scale + 16 + longest * scale, lineStep);
          spot = { left: -Infinity, right: Infinity, top, bottom: top + tall };
        }
        y += tall;
        if (row.kind === 'preset') y += GAP * lineStep;
        return spot;
      });
      g.drawImage(sentence, Math.round(WIDTH / 2 - sentence.width / 2), y + 8);
      g.drawImage(never, Math.round(WIDTH / 2 - never.width / 2), y + 12 + tallest);
    },
    pointerMove(x, y) {
      const i = rowAt(x, y);
      if (i >= 0) choose(i);
    },
    pointerDown(x, y) {
      // A word on the chosen line sets its action.
      const word = words.find((w) => inside(w, x, y));
      if (word) return word.set();
      const i = rowAt(x, y);
      if (i < 0) return;
      // A line with words not yet chosen (a finger's first tap) is chosen, its words shown; the chosen one steps on, as
      // before. One without words (PRESET, PER ITEM, BY KIND, PREVIOUS MENU) acts on the first tap, as it always did.
      if (i !== chosen && TOUCH && choices(rows()[i])) return choose(i);
      choose(i);
      step(rows()[i], 1);
    },
    key(e) {
      const lines = rows();
      const row = lines[chosen];
      // Left and right cycle only a line with settings to step through: never COPY, IMPORT, a profile, a slot or a
      // subpage opener, so a stray arrow starts no action.
      const cycles = row.kind === 'preset' || row.kind === 'rule' || row.kind === 'eth' || row.kind === 'chase' || row.kind === 'affix' || row.kind === 'roll' || row.kind === 'ethUpgrade';
      if (e.code === 'ArrowDown' || e.code === 'KeyS') choose((chosen + 1) % lines.length);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') choose((chosen + lines.length - 1) % lines.length);
      else if ((e.code === 'ArrowLeft' || e.code === 'KeyA') && cycles) step(row, -1);
      else if ((e.code === 'ArrowRight' || e.code === 'KeyD') && cycles) step(row, 1);
      else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') step(row, 1);
      else if (e.code === 'Escape') leave();
      else return false;
      return true;
    },
  };
}
