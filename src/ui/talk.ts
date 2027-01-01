import type { Minds } from '../game/minds.ts';
import { nameOf } from '../game/minds.ts';

/** The words of whoever you talk with, and what you can answer. Keys, the wheel, a mouse and a finger all work. */
export class TalkBox {
  private readonly box: HTMLElement;
  private readonly pick: (i: number) => void;
  private shown = '';

  constructor(box: HTMLElement, pick: (i: number) => void) {
    this.box = box;
    this.pick = pick;
  }

  show(minds: Minds): void {
    const { talk } = minds;
    const key = talk ? `${talk.with} ${talk.text} ${talk.pick} ${talk.choices.map((c) => c.label).join('|')}` : '';
    if (key === this.shown) return;
    this.shown = key;
    this.box.hidden = !talk;
    if (!talk) return this.box.replaceChildren();
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string, name = ''): HTMLElementTagNameMap[K] => Object.assign(document.createElement(tag), { textContent: text, className: name });
    const list = make('ol', '');
    talk.choices.forEach((c, i) => {
      const item = document.createElement('li');
      const b = make('button', '', i === talk.pick ? 'on' : '');
      b.append(make('kbd', String((i + 1) % 10)), make('span', c.label));
      b.type = 'button';
      b.addEventListener('pointerdown', (e) => e.preventDefault());
      b.addEventListener('click', () => this.pick(i));
      item.append(b);
      list.append(item);
    });
    const words = make('p', `“${talk.text}”`, 'words');
    words.setAttribute('aria-live', 'polite');
    this.box.replaceChildren(make('h2', `${nameOf(talk.with)}`), words, list, make('p', 'Q or the wheel moves, E answers', 'how'));
  }
}
