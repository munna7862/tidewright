import type { Steer } from './player.ts';

/** How far, in page pixels, a thumb slides from where it landed to walk at full pace. */
export const THUMB = 52;

/** What a thumb that has slid this far asks for. Sliding it well past full pace runs. */
export function thumb(dx: number, dy: number): Steer {
  const far = Math.hypot(dx, dy);
  // A thumb is never quite still, so the first few pixels count for nothing.
  if (far < 7) return { forward: 0, side: 0, run: false, jump: false };
  const pace = Math.min(1, far / THUMB) / far;
  return { forward: -dy * pace, side: dx * pace, run: far > THUMB * 1.5, jump: false };
}

/**
 * Keyboard and mouse. Dragging works too, for pages that may not hide the mouse.
 * On a touch screen the left thumb walks and the right one looks around.
 */
export class Input {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private dragging = false;
  private walking: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
  private looking: { id: number; x: number; y: number } | null = null;
  /** Hears of the walking thumb: where it landed and how far it has slid, or null when it lifts. */
  onThumb: (at: { x: number; y: number; dx: number; dy: number } | null) => void = () => {};
  /** On for screens worked by fingers: the left thumb walks, and the mouse is never captured. */
  thumbs = false;
  private spun = 0;
  private settling = 0;
  private turn: [number, number] = [0, 0];
  private again = 0;
  private readonly canvas: HTMLCanvasElement;
  sensitivity = 0.0022;
  /** False while a menu is open. */
  active = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      this.down.add(e.code);
      this.pressed.add(e.code);
      if (this.active && (e.code === 'Space' || e.code.startsWith('Arrow') || e.code === 'Tab')) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.letGo());
    document.addEventListener('pointerlockchange', () => {
      this.settling = 2;
      // The browser grants the mouse a moment after it is asked, and a menu may have opened since.
      if (this.locked && !this.active) document.exitPointerLock();
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || e.button !== 0) return;
      if (this.thumbs && e.pointerType === 'touch') {
        if (e.clientX < innerWidth * 0.42 && !this.walking) {
          this.walking = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
          this.onThumb(this.walking);
        } else if (!this.looking) this.looking = { id: e.pointerId, x: e.clientX, y: e.clientY };
        return;
      }
      this.pressed.add('Click');
      if (!this.locked) {
        this.dragging = true;
        this.grab();
      }
    });
    for (const over of ['pointerup', 'pointercancel'] as const) {
      addEventListener(over, (e) => {
        if (e.pointerType !== 'touch' || !this.thumbs) this.dragging = false;
        if (e.pointerId === this.looking?.id) this.looking = null;
        if (e.pointerId !== this.walking?.id) return;
        this.walking = null;
        this.onThumb(null);
      });
    }
    canvas.addEventListener('wheel', (e) => {
      if (this.active) this.spun += e.deltaY;
      e.preventDefault();
    }, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('pointermove', (e) => {
      if (this.thumbs && e.pointerType === 'touch') {
        const { walking: w, looking: l } = this;
        if (w && e.pointerId === w.id) {
          [w.dx, w.dy] = [e.clientX - w.x, e.clientY - w.y];
          this.onThumb(w);
        } else if (l && e.pointerId === l.id && this.active) {
          this.turn[0] += (e.clientX - l.x) * this.sensitivity * 2.2;
          this.turn[1] += (e.clientY - l.y) * this.sensitivity * 2.2;
          [l.x, l.y] = [e.clientX, e.clientY];
        }
        return;
      }
      if (!this.active || (!this.locked && !this.dragging)) return;
      // Some browsers report one huge jump just after the mouse is captured.
      if (this.settling > 0 && this.settling-- && Math.hypot(e.movementX, e.movementY) > 200) return;
      const k = this.sensitivity * (this.locked ? 1 : 2);
      this.turn[0] += e.movementX * k;
      this.turn[1] += e.movementY * k;
    });
  }

  get locked(): boolean {
    return document.pointerLockElement === this.canvas;
  }

  /** Asks to hide the mouse. If the page is not allowed to, dragging still looks around. */
  grab(retry = true): void {
    if (this.thumbs) return;
    try {
      const asked = this.canvas.requestPointerLock?.() as Promise<void> | undefined;
      asked?.catch?.(() => {
        // Browsers refuse for about a second after Esc, so ask once more when that is over.
        clearTimeout(this.again);
        if (retry) this.again = window.setTimeout(() => this.active && !this.locked && this.grab(false), 1400);
      });
    } catch {
      // Dragging is enough.
    }
  }

  release(): void {
    if (this.locked) document.exitPointerLock();
    this.letGo();
  }

  private letGo(): void {
    this.down.clear();
    this.dragging = false;
    this.walking = this.looking = null;
    this.onThumb(null);
  }

  /** Makes something on the page work like a key, for as long as a finger rests on it. */
  asKey(what: HTMLElement, code: string): void {
    const on = new Set<number>();
    what.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      what.setPointerCapture(e.pointerId);
      on.add(e.pointerId);
      this.down.add(code);
      this.pressed.add(code);
    });
    // A screen reader or a keyboard clicks without any pointer: that is one press.
    what.addEventListener('click', (e) => {
      if (this.active && e.detail === 0) this.pressed.add(code);
    });
    for (const over of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      what.addEventListener(over, (e) => {
        on.delete(e.pointerId);
        if (on.size === 0) this.down.delete(code);
      });
    }
  }

  /** How far the mouse wheel has turned since this was last asked. A notch counts once, and a smooth pad not at every touch. */
  /** Forgets what the wheel did while nothing asked for it. */
  stillWheel(): void {
    this.spun = 0;
  }

  takeWheel(): number {
    if (Math.abs(this.spun) < 40) return 0;
    const t = this.spun;
    this.spun = 0;
    return t;
  }

  takeTurn(): [number, number] {
    const t = this.turn;
    this.turn = [0, 0];
    return t;
  }

  /** True once for each press. */
  took(code: string): boolean {
    return this.pressed.delete(code);
  }

  endFrame(): void {
    this.pressed.clear();
  }

  held(...codes: string[]): boolean {
    return codes.some((c) => this.down.has(c));
  }

  steer(): Steer {
    if (!this.active) return { forward: 0, side: 0, run: false, jump: false };
    const axis = (a: boolean, b: boolean): number => Number(a) - Number(b);
    const slid = thumb(this.walking?.dx ?? 0, this.walking?.dy ?? 0);
    return {
      forward: slid.forward + axis(this.held('KeyW', 'ArrowUp'), this.held('KeyS', 'ArrowDown')),
      side: slid.side + axis(this.held('KeyD', 'ArrowRight'), this.held('KeyA', 'ArrowLeft')),
      run: slid.run || this.held('ShiftLeft', 'ShiftRight'),
      jump: this.held('Space') || this.took('Space'),
    };
  }
}
