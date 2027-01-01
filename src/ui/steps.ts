import { DIRS, type Dir, type Fest } from '../game/fest.ts';
import type { Input } from '../game/input.ts';

const SIGN: Record<Dir, string> = { up: '↑', right: '→', down: '↓', left: '←' };
const KEY: Record<Dir, string> = { up: 'KeyW', right: 'KeyD', down: 'KeyS', left: 'KeyA' };
/** How far apart two beats are on the line, in em. */
const WIDE = 2.3;

/** The steps of a dance, running towards the mark where they fall due. On a touch screen there are four big buttons for them. */
export class StepsRow {
  private readonly box: HTMLElement;
  private readonly line: HTMLElement;
  private readonly words: HTMLElement;
  private marks: HTMLElement[] = [];
  private shown: object | null = null;

  constructor(box: HTMLElement, input: Input) {
    this.box = box;
    const make = (tag: string, name: string): HTMLElement => Object.assign(document.createElement(tag), { className: name });
    const lane = make('div', 'lane');
    this.line = make('div', 'line');
    this.words = make('p', 'how');
    lane.append(make('i', 'mark'), this.line);
    const pads = make('div', 'pads');
    for (const d of ['left', 'up', 'down', 'right'] as const) {
      const b = make('button', '') as HTMLButtonElement;
      b.type = 'button';
      b.textContent = SIGN[d];
      b.ariaLabel = `Step ${d}`;
      input.asKey(b, KEY[d]);
      pads.append(b);
    }
    box.append(lane, this.words, pads);
  }

  /** Called for every picture. */
  show(fest: Fest): void {
    const { dance } = fest;
    if (dance !== this.shown) {
      this.shown = dance;
      this.box.hidden = !dance;
      this.line.replaceChildren();
      this.marks = (dance?.steps ?? []).map((s, i) => {
        const m = document.createElement('span');
        m.textContent = SIGN[s.want];
        m.dataset.way = String(DIRS.indexOf(s.want));
        // Its own letters are larger than those of the line.
        m.style.left = `${(fest.due(i) * WIDE) / 1.35}em`;
        this.line.append(m);
        return m;
      });
    }
    if (!dance) return;
    this.line.style.transform = `translateX(${(-fest.beat * WIDE).toFixed(3)}em)`;
    dance.steps.forEach((s, i) => (this.marks[i]!.className = s.got === null ? '' : s.got ? 'good' : 'bad'));
    const fresh = dance.told && fest.beat - dance.told.beat < 1;
    this.box.classList.toggle('hit', !!fresh && dance.told!.good);
    const done = dance.steps.filter((s) => s.got).length;
    const text = fest.beat < fest.due(0) - 1 ? (document.documentElement.classList.contains('by-touch') ? 'Tap each arrow as it reaches the ring' : 'Step with W A S D or the arrow keys, each as it reaches the ring') : `${done} of ${dance.steps.length} in step`;
    if (this.words.textContent !== text) this.words.textContent = text;
  }
}
