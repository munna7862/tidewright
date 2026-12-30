const $ = <T extends HTMLElement>(id: string): T => {
  const e = document.getElementById(id);
  if (!e) throw new Error(`The page has no #${id}`);
  return e as T;
};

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

  offer(label: string | null): void {
    const text = label ?? '';
    if (text === this.shown) return;
    this.shown = text;
    this.prompt.classList.toggle('on', text !== '');
    // A touch screen has a button for the other wheel.
    const plain = document.documentElement.classList.contains('by-touch') ? text.replace(/ +\((Q: |Q turns).*\)/, '') : text;
    if (text) this.promptText.textContent = plain;
  }

  say(text: string, good = false): void {
    this.said.textContent = document.documentElement.classList.contains('by-touch') ? text.replace(/ +\(Tab\)/, '').replace(/Press [BC] to/, 'Use the button on the left to') : text;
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
