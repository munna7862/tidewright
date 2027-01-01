const $ = <T extends HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`The page has no #${id}`);
  return e as T;
};

/** The same words for somebody who has buttons on the glass and no keys. */
export const plain = (text: string): string => (document.documentElement.classList.contains('by-touch')
  ? text.replace(/ +\(Tab\)/, '').replace(/\(Tab shows/, '(Map shows').replace(/press E to dance/, 'tap the words to dance').replace(/ +\((Q: |Q turns|Q other|B puts|T puts).*\)/, '').replace(/Press B (outside )?to/g, 'Press Build $1to').replace(/Press C to/g, `Press ${$('t-swap').textContent} to`).replace(/Press F /g, 'Press Fish on the left ').replace(/Press T (on open ground )?to/g, 'Press Plant $1to').replace(/F again/g, 'Rod away').replace(/Press L /g, 'Press Lantern on the right ').replace(/Q goes on to lights that you can set down: /, 'The button on the right has lights to set down: ').replace(/ L puts it out again\./, '').replace(/Q changes/g, 'The button on the right changes') : text);

/** The words over the picture. */
export class Hud {
  private readonly prompt = $('prompt');
  private readonly promptText = $('prompt-text');
  private readonly said = $('said');
  private readonly arrival = $('arrival');
  private readonly stores = $('stores');
  private readonly lids = $('lids');
  private readonly speed = $('speed');
  private sayTimer = 0;
  private placeTimer = 0;
  private shown = '';

  offer(label: string | null, mute = false): void {
    const text = label ?? '';
    this.prompt.classList.toggle('mute', mute);
    if (text === this.shown) return;
    this.shown = text;
    this.prompt.classList.toggle('on', text !== '');
    if (text) this.promptText.textContent = plain(text);
  }

  say(text: string, good = false): void {
    this.said.textContent = plain(text);
    this.said.classList.toggle('good', good);
    this.said.classList.add('on');
    clearTimeout(this.sayTimer);
    this.sayTimer = window.setTimeout(() => this.said.classList.remove('on'), 2600 + text.length * 55);
  }

  arrive(name: string): void {
    this.arrival.textContent = name;
    this.arrival.classList.add('on');
    clearTimeout(this.placeTimer);
    this.placeTimer = window.setTimeout(() => this.arrival.classList.remove('on'), 4200);
  }

  tally(text: string | null): void {
    this.stores.classList.toggle('on', !!text);
    if (text) this.stores.textContent = text;
  }

  blink(shut: boolean): void {
    this.lids.classList.toggle('on', shut);
  }

  measure(text: string | null): void {
    this.speed.hidden = text === null;
    if (text !== null) this.speed.textContent = text;
  }
}
