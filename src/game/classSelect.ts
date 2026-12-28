// The character select before a run: D2's seven classes idling in a row, the playable ones selectable.
// Plain DOM over the canvas; the idle sheets come straight from classes.json, one small sheet per class.
// A hero with a saved run (HOR-314) says where on its card; picked, it continues that run (Continue, Enter), or New
// run (N) replaces it, as the front end's campfire offers.
import { asset } from './ui.ts';
import { classManifest, sheetFor } from './classes/art.ts';
import { kitFor, ROSTER, type ClassName, type Kit } from './classes/index.ts';
import { saveKeys } from './saveMode.ts';
import type { SheetInfo } from './sprites.ts';
import type { SavedRunView } from './frontend/heroSelect.ts';
import './classSelect.css';

/** The last hero picked, each mode its own (saveMode.ts, HOR-3532): `d2-survivors/class/v1`, `d2-survivors/hc/class/v1`. */
const pickKey = () => saveKeys().classPick;
const IDLE_FPS = 10;
// Each preview canvas, with the hero's feet at FEET.
const CANVAS = { width: 100, height: 110 };
const FEET = { x: 50, y: 100 };
// D2's direction 4 faces the camera (sprites.ts).
const FACING_CAMERA = 4;

interface Preview {
  image: HTMLImageElement;
  info: SheetInfo;
}

/** The class picked last time, if it's still playable. */
export function rememberedClass(): ClassName | null {
  try {
    const id = localStorage.getItem(pickKey());
    return id && kitFor(id) ? (id as ClassName) : null;
  } catch {
    return null;
  }
}

/** Saves the pick for next time (the front end's hero select shares it). */
export function rememberClass(id: ClassName) {
  try {
    localStorage.setItem(pickKey(), id);
  } catch {
    // Private mode or storage off: the pick lasts until reload.
  }
}

export class ClassSelect {
  private root = document.createElement('div');
  private cards: HTMLButtonElement[] = [];
  private canvases: HTMLCanvasElement[] = [];
  private previews: (Preview | null)[] = [];
  private hint = document.createElement('p');
  private transferButton = tag('button', 'Saves', 'transfer');
  private reportButton = tag('button', 'Report', 'report');
  private continueButton = tag('button', 'Continue', 'continue');
  private newRunButton = tag('button', 'New run', 'new-run');
  private savedTags: HTMLElement[] = [];
  /** Each hero's saved run, read as the screen opens. */
  private runs: (SavedRunView | null)[] = [];
  private selected = 0;
  private onPick: ((kit: Kit) => void) | null = null;
  private onResume: ((kit: Kit) => void) | null = null;
  private loading = false;
  private frame = 0;
  private started = 0;
  private saved: (cls: ClassName) => SavedRunView | null;

  /**
   * `transfer` opens SAVES, the front end's main menu's too (HOR-718); `saved` is a hero's saved run (HOR-314); `report`
   * opens REPORT (HOR-2524), the main menu's way to it being the front end's.
   */
  constructor(transfer: () => void, saved: (cls: ClassName) => SavedRunView | null, report: () => void) {
    this.saved = saved;
    this.root.id = 'class-select';
    this.root.className = 'overlay hidden';
    const title = document.createElement('h2');
    title.textContent = 'Select Hero Class';
    const row = document.createElement('div');
    row.className = 'class-row';
    ROSTER.forEach((entry, i) => {
      const playable = !!kitFor(entry.id);
      const card = document.createElement('button');
      card.className = playable ? 'class-card' : 'class-card locked';
      card.dataset.class = entry.id;
      const canvas = document.createElement('canvas');
      canvas.width = CANVAS.width;
      canvas.height = CANVAS.height;
      card.append(canvas, tag('strong', entry.name), tag('span', entry.blurb, 'blurb'));
      if (!playable) card.append(tag('em', 'Coming soon'));
      const savedTag = tag('em', '', 'saved hidden');
      card.append(savedTag);
      this.savedTags.push(savedTag);
      card.onclick = () => {
        this.select(i);
        this.confirm();
      };
      card.onmouseenter = () => this.select(i);
      row.append(card);
      this.cards.push(card);
      this.canvases.push(canvas);
      this.previews.push(null);
    });
    this.hint.className = 'hint';
    this.transferButton.onclick = () => {
      // Enter goes back to the heroes once the dialog closes, not to this button.
      this.transferButton.blur();
      if (!this.loading) transfer();
    };
    this.reportButton.onclick = () => {
      this.reportButton.blur();
      if (!this.loading) report();
    };
    this.continueButton.onclick = () => this.confirm();
    this.newRunButton.onclick = () => this.confirm(true);
    const actions = tag('div', '', 'actions');
    actions.append(this.continueButton, this.newRunButton, this.transferButton, this.reportButton);
    this.root.append(title, row, this.hint, actions);
    document.body.append(this.root);
    addEventListener('keydown', (e) => this.onKey(e));
    void this.loadPreviews();
  }

  /**
   * Opens the screen with the remembered (or first playable) class selected; `onPick` gets the chosen kit for a new
   * run, `onResume` one whose saved run continues.
   */
  show(onPick: (kit: Kit) => void, onResume: (kit: Kit) => void) {
    this.onPick = onPick;
    this.onResume = onResume;
    this.loading = false;
    this.runs = ROSTER.map((entry) => (kitFor(entry.id) ? this.saved(entry.id) : null));
    this.runs.forEach((run, i) => {
      this.savedTags[i].textContent = run ? `${savedWhere(run)}, level ${run.level}` : '';
      this.savedTags[i].classList.toggle('hidden', !run);
    });
    const remembered = rememberedClass();
    const first = ROSTER.findIndex((c) => kitFor(c.id));
    const index = remembered ? ROSTER.findIndex((c) => c.id === remembered) : first;
    this.select(index >= 0 ? index : first);
    this.root.classList.remove('hidden');
    this.started = performance.now();
    cancelAnimationFrame(this.frame);
    this.frame = requestAnimationFrame(() => this.draw());
  }

  /** Keeps the screen up with a short note while the class loads. */
  showLoading(name: string) {
    this.loading = true;
    this.root.classList.remove('hidden');
    this.setHint(`Loading the ${name}…`);
  }

  hide() {
    this.root.classList.add('hidden');
    this.onPick = null;
    this.onResume = null;
    cancelAnimationFrame(this.frame);
  }

  private get open() {
    return !this.root.classList.contains('hidden');
  }

  private select(index: number) {
    if (this.loading) return;
    this.selected = index;
    this.cards.forEach((card, i) => card.classList.toggle('selected', i === index));
    const entry = ROSTER[index];
    const run = this.runs[index];
    this.continueButton.classList.toggle('hidden', !run);
    this.newRunButton.classList.toggle('hidden', !run);
    if (!kitFor(entry.id)) this.setHint(`The ${entry.name} is coming soon`);
    else if (run) this.setHint('← → to choose · Enter to continue · N for a new run');
    else this.setHint('← → to choose · Enter to play');
  }

  /** Plays the selected hero: its saved run if it has one, unless `fresh` asks for a new run (which replaces it). */
  private confirm(fresh = false) {
    const entry = ROSTER[this.selected];
    const kit = kitFor(entry.id);
    const onPick = this.onPick;
    const onResume = this.onResume;
    if (!kit || !onPick || !onResume || this.loading) return;
    rememberClass(entry.id);
    this.onPick = this.onResume = null;
    if (this.runs[this.selected] && !fresh) onResume(kit);
    else onPick(kit);
  }

  private onKey(e: KeyboardEvent) {
    // A focused button (Saves, Report) takes Enter and Space itself.
    if (!this.open || this.loading || e.defaultPrevented || e.target instanceof HTMLButtonElement) return;
    const step = e.code === 'ArrowRight' || e.code === 'KeyD' ? 1 : e.code === 'ArrowLeft' || e.code === 'KeyA' ? -1 : 0;
    if (step) this.select((this.selected + step + ROSTER.length) % ROSTER.length);
    else if (e.code === 'Enter' || e.code === 'Space') this.confirm();
    else if (e.code === 'KeyN' && this.runs[this.selected]) this.confirm(true);
    else return;
    e.preventDefault();
  }

  private setHint(text: string) {
    this.hint.textContent = text;
  }

  /** Each class's idle sheet: the playable ones in their kit's loadout, the rest in their default one. */
  private async loadPreviews() {
    const manifest = await classManifest();
    await Promise.all(
      ROSTER.map(async (entry, i) => {
        const sheets = manifest?.[entry.id];
        const info = sheets && sheetFor(sheets, 'NU', kitFor(entry.id)?.weaponClass);
        if (!info) return;
        const image = new Image();
        image.src = asset(info.file);
        try {
          await image.decode();
          this.previews[i] = { image, info };
        } catch {
          // No art: the card keeps its name and blurb.
        }
      }),
    );
  }

  /** Every hero idles; the selected one at full speed, the rest slower, like the campfire in D2's select screen. */
  private draw() {
    const t = (performance.now() - this.started) / 1000;
    this.previews.forEach((preview, i) => {
      const ctx = this.canvases[i].getContext('2d');
      if (!ctx || !preview) return;
      const { image, info } = preview;
      const fps = i === this.selected ? IDLE_FPS : IDLE_FPS / 2;
      const f = Math.floor(t * fps) % info.framesPerDirection;
      const d = Math.min(FACING_CAMERA, info.directions - 1);
      ctx.imageSmoothingEnabled = false;
      ctx.clearRect(0, 0, CANVAS.width, CANVAS.height);
      ctx.drawImage(
        image,
        f * info.frameWidth,
        d * info.frameHeight,
        info.frameWidth,
        info.frameHeight,
        FEET.x - info.originX,
        FEET.y - info.originY,
        info.frameWidth,
        info.frameHeight,
      );
    });
    this.frame = requestAnimationFrame(() => this.draw());
  }
}

/** "Saved at the start of Act II", with the difficulty past Normal (as the campfire says it). */
const savedWhere = (run: SavedRunView) => `Saved at the start of Act ${run.act}${run.difficulty === 'Normal' ? '' : ` on ${run.difficulty}`}`;

function tag(name: string, text: string, className = '') {
  const node = document.createElement(name);
  node.textContent = text;
  if (className) node.className = className;
  return node;
}
