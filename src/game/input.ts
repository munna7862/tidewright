import type { Steer } from './player.ts';

/** Keyboard and mouse. Dragging works too, for pages that may not hide the mouse. */
export class Input {
  private readonly down = new Set<string>();
  private readonly pressed = new Set<string>();
  private dragging = false;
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
    addEventListener('blur', () => {
      this.down.clear();
      this.dragging = false;
    });
    document.addEventListener('pointerlockchange', () => {
      this.settling = 2;
      // The browser grants the mouse a moment after it is asked, and a menu may have opened since.
      if (this.locked && !this.active) document.exitPointerLock();
    });
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.active || e.button !== 0) return;
      this.pressed.add('Click');
      if (!this.locked) {
        this.dragging = true;
        this.grab();
      }
    });
    addEventListener('pointerup', () => (this.dragging = false));
    addEventListener('pointermove', (e) => {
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
    this.down.clear();
    this.dragging = false;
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
    return {
      forward: axis(this.held('KeyW', 'ArrowUp'), this.held('KeyS', 'ArrowDown')),
      side: axis(this.held('KeyD', 'ArrowRight'), this.held('KeyA', 'ArrowLeft')),
      run: this.held('ShiftLeft', 'ShiftRight'),
      jump: this.held('Space') || this.took('Space'),
    };
  }
}
