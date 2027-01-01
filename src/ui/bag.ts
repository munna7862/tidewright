import type { Carried } from '../game/bag.ts';

/** Small drawings, 24 wide and high, made of a few strokes each. */
const INK = '#3a2617';
const s = (d: string, colour = INK, wide = 1.6): string => `<path d="${d}" fill="none" stroke="${colour}" stroke-width="${wide}" stroke-linecap="round" stroke-linejoin="round"/>`;
const f = (d: string, fill: string, line = INK): string => `<path d="${d}" fill="${fill}" stroke="${line}" stroke-width="1.1" stroke-linejoin="round"/>`;
const o = (x: number, y: number, r: number, fill: string, line = INK): string => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${line}" stroke-width="1.1"/>`;
const leaf = '#6f9a3c';
const ICONS: Record<string, string> = {
  axe: f('M8.5 21.5 16 5l2 1-7.300 16.300z', '#b9854d') + f('M13.500 3.200c3-1.200 6 .2 7.600 3.300-2 .6-3.300 1.700-4.100 3.700l-5-2.300z', '#c9d0d2'),
  rod: s('M4 21 19 3', '#b9854d', 2.2) + s('M19 3c2 4 1.500 8 .5 11', '#e9dfc6', 0.9) + s('M19.500 14a1.800 1.800 0 1 1-2.400 1.800', '#c9d0d2', 1.3),
  wood: f('M3 9.500h13a3 3 0 0 1 0 6H3z', '#9a6a3c') + `<ellipse cx="16.500" cy="12.500" rx="2.700" ry="3" fill="#dcb481" stroke="${INK}" stroke-width="1.100"/>` + s('M5 11.500h7M6 13.700h5', '#6d4726', 0.9) + f('M6 15.500h11a2.700 2.700 0 0 1 0 5.400H6z', '#8a5c33') + `<ellipse cx="17.300" cy="18.200" rx="2.300" ry="2.700" fill="#d3a873" stroke="${INK}" stroke-width="1.100"/>`,
  cane: [6, 11, 16].map((x, i) => f(`M${x} ${4 + i}h3v${17 - i}h-3z`, i % 2 ? '#a9b64a' : '#95a63d') + s(`M${x} ${10 + i}h3M${x} ${15.5 + i * 0.5}h3`, INK, 0.9)).join(''),
  vine: s('M5 3c9 2-2 7 5 10s-1 6 8 8', '#5c8436', 2) + f('M11 7c2-3 5-3 6.500-2-1 2.500-4 3-6.500 2z', leaf) + f('M9 14c-3-2-5-1-6 .5 1.500 2 4 2 6-.5z', leaf) + o(16, 15, 2, '#f0c63f'),
  rope: [7, 12, 17].map((y, i) => `<ellipse cx="12" cy="${y}" rx="${8 - i * 0.3}" ry="3.300" fill="none" stroke="#3a2617" stroke-width="4.200"/><ellipse cx="12" cy="${y}" rx="${8 - i * 0.3}" ry="3.300" fill="none" stroke="#d8b673" stroke-width="2.600"/>`).join(''),
  sprout: f('M7 15h10l-1.300 6.500H8.300z', '#b4623a') + s('M12 15V8', '#5c8436', 1.800) + f('M12 10c-1-5-5-6-8-5 .5 4 4 6 8 5z', leaf) + f('M12 8c1-4 4-5.500 7.500-5-.5 4-3.500 6-7.500 5z', '#86b04a'),
  frond: f('M7 15h10l-1.300 6.500H8.300z', '#b4623a') + [[-8, 3], [-5, -3], [0, -5], [5, -3], [8, 3]].map(([x, y]) => s(`M12 15q${x! * 0.4} ${y! - 8} ${x} ${y! - 4}`, leaf, 2.200)).join(''),
  shoot: f('M7 15h10l-1.300 6.500H8.300z', '#b4623a') + s('M10 15V3M14 15V6', '#95a63d', 2.200) + s('M10 7l-4-2M14 9l4-2', leaf, 1.700),
  carrot: f('M9 9c2-2 5-1 6 1 0 4-5 9-9 11.500C5.500 17 6 12 9 9z', '#e8833a') + s('M13 8c0-3 1-4 3-5M14 9c2-2 4-2 6-1.500', leaf, 1.800),
  cabbage: o(12, 13, 8, '#a9c76a') + s('M12 21V8M12 14c-3-1-5-3-5.500-5M12 16c3-1 5-3 5.500-6', '#6f8f3c', 1.200),
  strawberry: f('M5 9c3-2 11-2 14 0 0 6-4 11-7 12.500C9 20 5 15 5 9z', '#d8402f') + f('M7 8.500 12 4l5 4.500-5 1.500z', leaf) + [[9, 12], [14, 12], [11.500, 16]].map(([x, y]) => o(x!, y!, 0.500, '#f6d98a', '#f6d98a')).join(''),
  sunflower: Array.from({ length: 10 }, (_, i) => `<ellipse cx="12" cy="5" rx="2.100" ry="4" fill="#f0bd2f" stroke="#a87b14" stroke-width=".700" transform="rotate(${i * 36} 12 12)"/>`).join('') + o(12, 12, 4, '#6d4322'),
  wheat: s('M12 22V7', '#b98f2e', 1.500) + [6, 10, 14].map((y) => f(`M12 ${y + 3}c-4 0-5-2-5-4 3 0 5 1 5 4zM12 ${y + 3}c4 0 5-2 5-4-3 0-5 1-5 4z`, '#e3bb4a')).join('') + f('M12 6c-2-2-1.500-4 0-5 1.500 1 2 3 0 5z', '#e3bb4a'),
  potato: f('M4 14c0-5 5-8 9-7.500S21 10 20 14s-5 6-9 5.500S4 18 4 14z', '#c79a5c') + [[9, 12], [14, 11], [12, 16]].map(([x, y]) => o(x!, y!, 0.600, '#8a6232', '#8a6232')).join(''),
  pumpkin: f('M12 8c5-3 9 1 9 6s-4 8-9 7c-5 1-9-2-9-7s4-9 9-6z', '#e58a2c') + s('M12 8v13M7.500 8.500c-2 4-2 8 .5 12M16.500 8.500c2 4 2 8-.5 12', '#a85a14', 1) + s('M12 8c0-2 1-3 2.500-4', '#5c7a2f', 2),
  egg: f('M12 3c4 0 6.500 6 6.500 10.500S15.500 21 12 21s-6.500-3-6.500-7.500S8 3 12 3z', '#f3e6cf'),
  milk: f('M8 3h8v4c2 1.500 2.500 3 2.500 5v7.500H5.500V12c0-2 .5-3.500 2.500-5z', '#f5f2ea') + s('M8 7h8', INK, 1) + f('M5.500 13h13v6.500h-13z', '#e4ecee'),
  flour: f('M6 7c-2 5-2 10-.5 14h13C20 17 20 12 18 7z', '#e9ddc3') + f('M7 3.500h10L15.500 7h-7z', '#d9c9a8') + s('M12 18v-6M12 14c-2 0-2.500-1-2.500-2M12 14c2 0 2.500-1 2.500-2', '#b98f2e', 1.200),
  fish: f('M2.500 12C6 6.500 13 6 17 11l4.500-4v10L17 13c-4 5-11 4.500-14.500-1z', '#8fb4c4') + o(7, 11, 0.900, '#1d2a30') + s('M11 9.500c1 1.500 1 3.500 0 5', '#4f7484', 1),
  coconut: o(12, 13, 8, '#7a5230') + [[9.500, 9], [14.500, 9], [12, 12.500]].map(([x, y]) => o(x!, y!, 1, '#3b2414', '#3b2414')).join('') + s('M7 17c2 2 6 2.500 9 1', '#a87a4c', 1),
  banana: f('M6 4c0 8 4 13 13 13.500l1.500 2C11 22.500 3 15 4 4.500z', '#f0cf48') + s('M7 6c1 7 5 11 11 12', '#b8962a', 1),
  mango: f('M6 8c3-4 9-4 12 0s2 11-4 12.500S4 15 6 8z', '#eda13a') + f('M12 6c1-3 4-4 7-3-1 3-4 4-7 3z', leaf) + s('M8 11c-.5 2 0 4 1 5.500', '#f8cf7f', 1.300),
  wheel: Array.from({ length: 8 }, (_, i) => `<rect x="10.400" y="1.500" width="3.200" height="4" fill="#8f6334" stroke="${INK}" stroke-width=".800" transform="rotate(${i * 45} 12 12)"/>`).join('') + o(12, 12, 7.200, '#b9854d') + o(12, 12, 2.300, '#e9dfc6'),
  oil: f('M6 9h9v12H6z', '#b4623a') + f('M8 5h5v4H8z', '#c9d0d2') + s('M15 11c3 0 5-2 6-5', INK, 1.800) + s('M9.500 3.500h2', INK, 1.600),
  panel: f('M7 3h10l2 18H5z', '#bfe0df') + s('M8 7c3 1.500 5 1.500 8 0M7.500 11c3 2 6 2 9 0M7 15.500c3 2 7 2 10 0', '#5f9a9c', 1.100),
  windlass: s('M5 20 9 8h9', '#6b7377', 3) + s('M18 8v6', '#b9854d', 3.400) + o(5, 20, 2, '#c9d0d2'),
};

export const LOOKS = ['names', 'small', 'off'] as const;
export type Look = (typeof LOOKS)[number];
export const hasIcon = (name: string): boolean => name in ICONS;

/** The row along the top that shows all you have. */
export class Bag {
  private readonly row: HTMLElement;
  private readonly shown = new Map<string, { chip: HTMLElement; count: HTMLElement; name: HTMLElement; many: number; fade: number }>();
  private first = true;

  constructor(row: HTMLElement) {
    this.row = row;
    row.setAttribute('role', 'list');
  }

  set look(look: Look) {
    // Coming back into sight, nothing in it is news.
    if (this.row.dataset.look === 'off') this.first = true;
    this.row.dataset.look = look;
  }

  show(list: readonly Carried[]): void {
    const now = new Set(list.map((c) => c.id));
    for (const [id, { chip }] of this.shown) if (!now.has(id)) {
      chip.remove();
      this.shown.delete(id);
    }
    let before: Element | null = this.row.firstElementChild;
    for (const c of list) {
      let s2 = this.shown.get(c.id);
      if (!s2) {
        const chip = document.createElement('li');
        chip.className = c.kind;
        chip.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[c.icon] ?? ''}</svg><b></b><span></span>`;
        s2 = { chip, count: chip.querySelector('b')!, name: chip.querySelector('span')!, many: NaN, fade: 0 };
        this.shown.set(c.id, s2);
      }
      if (s2.chip === before) before = before.nextElementSibling;
      else this.row.insertBefore(s2.chip, before);
      if (s2.name.textContent !== c.name) s2.name.textContent = c.name;
      if (s2.many === c.many) continue;
      s2.chip.setAttribute('aria-label', c.many ? `${c.name}: ${c.many}` : c.name);
      // What has just changed stands out for a moment.
      if (!this.first) {
        const { chip } = s2;
        chip.classList.remove('new');
        void chip.offsetWidth;
        chip.classList.add('new');
        clearTimeout(s2.fade);
        // Taken off by the clock, or every mark would play again each time the journal closes.
        s2.fade = window.setTimeout(() => chip.classList.remove('new'), 1150);
      }
      s2.many = c.many;
      s2.count.textContent = c.many ? `${c.many}` : '';
    }
    this.first = false;
  }
}
