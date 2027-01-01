import type { Bit, Spec } from '../src/game/halls.ts';

/** Walls round some cells, with other pieces at the named edges: 'i,j,d' as an edge has them. */
export function rooms(cells: readonly (readonly [number, number])[], l: number, other: Readonly<Record<string, Bit | null>> = {}): Spec[] {
  const has = new Set(cells.map(([i, j]) => `${i},${j}`));
  const list: Spec[] = [];
  const edge = (i: number, j: number, d: number): void => {
    const bit = other[`${i},${j},${d}`] === undefined ? 'wall' : other[`${i},${j},${d}`]!;
    if (bit) list.push({ bit, l, i, j, d });
  };
  for (const [i, j] of cells) {
    if (!has.has(`${i},${j - 1}`)) edge(i, j, 0);
    if (!has.has(`${i - 1},${j}`)) edge(i, j, 1);
    if (!has.has(`${i},${j + 1}`)) edge(i, j + 1, 0);
    if (!has.has(`${i + 1},${j}`)) edge(i + 1, j, 1);
  }
  // Walls between rooms are named as well.
  for (const [k, bit] of Object.entries(other)) {
    const [i, j, d] = k.split(',').map(Number) as [number, number, number];
    if (bit && !list.some((p) => p.i === i && p.j === j && p.d === d)) list.push({ bit, l, i, j, d });
  }
  return list;
}
export const block = (i0: number, j0: number, w: number, d: number): [number, number][] => Array.from({ length: w * d }, (_, n) => [i0 + (n % w), j0 + Math.floor(n / w)]);
export const each = (bit: Bit, cells: readonly (readonly [number, number])[], l = 0, d = 0): Spec[] => {
  // From the first cell outwards, so that each one touches what is there.
  const left = [...cells];
  const done: (readonly [number, number])[] = [left.shift()!];
  while (left.length) {
    const n = left.findIndex(([i, j]) => done.some(([a, b]) => Math.abs(a - i) + Math.abs(b - j) === 1));
    done.push(left.splice(Math.max(0, n), 1)[0]!);
  }
  return done.map(([i, j]) => ({ bit, l, i, j, d }));
};

/** A hut of two by three, as small as a house gets. */
export const HUT: Spec[] = [
  ...each('floor', block(0, 0, 2, 3)), ...rooms(block(0, 0, 2, 3), 0, { '0,3,0': 'door', '1,3,0': 'window', '2,1,1': 'window' }),
  ...each('roof', block(0, 0, 2, 3)), { bit: 'bed', l: 0, i: 0, j: 1, d: 0 }, { bit: 'hearth', l: 0, i: 1, j: 0, d: 0 },
];

const WING = block(0, 0, 4, 3);
const SIDE = block(4, 0, 3, 5);
/** Two wings, a veranda, and an upper floor over one of them. */
export const MANOR: Spec[] = [
  ...each('floor', [...WING, ...SIDE, ...block(0, 3, 4, 1)]),
  ...rooms([...WING, ...SIDE], 0, { '1,3,0': 'door', '0,3,0': 'window', '2,3,0': 'window', '3,3,0': 'window', '5,5,0': 'window', '4,5,0': 'window', '0,1,1': 'window', '7,1,1': 'window', '7,3,1': 'window', '1,0,0': 'window', '4,0,1': 'wall', '4,1,1': 'door', '4,2,1': 'wall', '6,3,0': 'arch', '5,3,0': 'arch', '4,3,0': 'wall', '4,3,1': 'window', '4,4,1': 'window' }),
  { bit: 'rail', l: 0, i: 0, j: 3, d: 1 }, { bit: 'rail', l: 0, i: 0, j: 4, d: 0 }, { bit: 'arch', l: 0, i: 1, j: 4, d: 0 }, { bit: 'rail', l: 0, i: 2, j: 4, d: 0 }, { bit: 'rail', l: 0, i: 3, j: 4, d: 0 },
  { bit: 'stairs', l: 0, i: 6, j: 2, d: 0 },
  ...each('floor', SIDE.filter(([i, j]) => !(i === 6 && (j === 1 || j === 2))), 1),
  ...rooms(SIDE, 1, { '5,0,0': 'window', '4,0,0': 'window', '4,1,1': 'window', '4,3,1': 'window', '7,2,1': 'window', '5,5,0': 'window', '6,5,0': 'window', '7,4,1': 'window' }),
  ...each('roof', [...WING, ...block(0, 3, 4, 1)]), ...each('roof', SIDE, 1),
  { bit: 'rail', l: 1, i: 6, j: 1, d: 1 }, { bit: 'rail', l: 1, i: 6, j: 2, d: 1 }, { bit: 'rail', l: 1, i: 6, j: 3, d: 0 },
  { bit: 'hearth', l: 0, i: 2, j: 0, d: 0 }, { bit: 'table', l: 0, i: 2, j: 1, d: 0 }, { bit: 'rug', l: 0, i: 2, j: 1, d: 0 }, { bit: 'shelf', l: 0, i: 0, j: 0, d: 0 }, { bit: 'bed', l: 0, i: 4, j: 4, d: 0 },
  { bit: 'bed', l: 1, i: 4, j: 1, d: 0 }, { bit: 'bed', l: 1, i: 4, j: 3, d: 2 }, { bit: 'shelf', l: 1, i: 5, j: 0, d: 0 },
];

/** A bedroom built on to the right of a pegged-out house. */
export const ANNEX: Spec[] = [
  ...each('floor', [[2, 2], [2, 1], [3, 1], [3, 2], [2, 0], [3, 0]]), { bit: 'door', l: 0, i: 2, j: 2, d: 1 },
  ...rooms(block(2, 0, 2, 3), 0, { '2,0,1': null, '2,1,1': null, '2,2,1': null, '3,3,0': 'window', '2,0,0': 'window', '4,1,1': 'window' }),
  ...each('roof', block(2, 0, 2, 3)), { bit: 'bed', l: 0, i: 3, j: 1, d: 0 }, { bit: 'table', l: 0, i: 3, j: 2, d: 0 },
];
