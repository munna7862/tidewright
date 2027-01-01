/** Dance tunes written for the festival. A letter is a note, a dot holds the one before it, and a dash is a rest. All are in D. */
export interface Tune { name: string; /** Beats in a minute. */ bpm: number; /** Notes to a beat. */ split: 2 | 3; /** Beats to a bar. */ bar: number; a: string; b: string; /** The low string under each bar. */ under: readonly [string, string] }

export const TUNES: readonly Tune[] = [
  {
    name: 'The Chalk Line', bpm: 112, split: 2, bar: 2, under: ['DDGADDAD', 'DGDADGAD'],
    a: 'A.dA F.AF G.BG E.FG A.dA F.Ad e.dc d..A', b: 'f.fe d.cB A.dF E..A f.fe d.cB A.ce d...',
  },
  {
    name: 'Kira’s Third Step', bpm: 108, split: 3, bar: 2, under: ['DGADDGAD', 'DDGADDAD'],
    a: 'D.FA.F G.BA.F E.GF.D E..C.. D.FA.F G.Bd.B A.FE.F D.....', b: 'd.fe.c d.BA.F G.BA.F E.FE.C d.fe.c d.BA.F G.EA.C D.....',
  },
  {
    name: 'High Water at the Turn of the Night', bpm: 84, split: 2, bar: 3, under: ['DDGDGDDA', 'DAGDGDAD'],
    a: 'A.d.e. f..ed. B.d.A. F..... G.A.B. d..BA. F.E.D. E.....', b: 'f.a.f. e..dB. d.e.d. A..... B.d.e. f..ed. A.F.E. D.....',
  },
];
/** The last of them is slow, and played late. */
export const SLOW = TUNES.length - 1;

/** Half steps above the D that is next to middle C. F and C are sharp, as they are in D. */
const STEPS: Record<string, number> = { C: -1, D: 0, E: 2, F: 4, G: 5, A: 7, B: 9, c: 11, d: 12, e: 14, f: 16, g: 17, a: 19, b: 21 };
const D4 = 293.66;
const pitch = (letter: string): number => D4 * 2 ** (STEPS[letter]! / 12);

const flat = TUNES.map((t) => {
  const [a, b] = [t.a.replaceAll(' ', ''), t.b.replaceAll(' ', '')];
  return a + a + b + b;
});
const bars = TUNES.map((t) => t.under[0] + t.under[0] + t.under[1] + t.under[1]);

/** How many beats once through is. */
export const beatsOf = (tune: number): number => flat[tune]!.length / TUNES[tune]!.split;

/** What sounds from the n-th place of a tune: the note and for how many places it is held, or null if nothing begins there. */
export function noteAt(tune: number, n: number): { hz: number; long: number } | null {
  const line = flat[tune]!;
  const i = n % line.length;
  const letter = line[i]!;
  if (letter === '.' || letter === '-') return null;
  let long = 1;
  while (line[i + long] === '.') long++;
  return { hz: pitch(letter), long };
}

/** The low string under the n-th place. */
export function under(tune: number, n: number): number {
  const t = TUNES[tune]!;
  return pitch(bars[tune]![Math.floor((n % flat[tune]!.length) / (t.split * t.bar))]!) / 2;
}
