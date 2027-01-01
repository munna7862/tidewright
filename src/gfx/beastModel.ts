import * as THREE from 'three';
import { smoothstep } from '../core/math.ts';
import type { Beast, Species } from '../game/beasts.ts';
import { makeMaterial } from './globals.ts';
import { SHADED } from './plants.ts';
import { egg, limb, mesh, smax, smin, type Field3, type P3 } from './solid.ts';

/** What a corner of the skin is. */
const COAT = 0, BARE = 1, DARK = 2, RED = 3, HORN = 4, EYE = 5;
/** Which part of the body it moves with. */
const BODY = 0, HEAD = 1, LEG = 2, TAIL = 3;

interface Bit { field: Field3; lo: P3; hi: P3; cell: number; kind: number; part: number; /** For a leg: when it steps, 0 to 1. */ beat?: number }

const blend = (k: number, ...all: Field3[]): Field3 => (x, y, z) => all.reduce((d, f) => smin(d, f(x, y, z), k), 1e3);
const twin = (f: Field3): Field3 => (x, y, z) => f(Math.abs(x), y, z);
const box = (f: Field3, lo: P3, hi: P3, cell: number, kind: number, part: number, beat = 0): Bit => ({ field: f, lo, hi, cell, kind, part, beat });

/** Every animal stands on y 0 and looks along -z. */
interface Build { bits: () => Bit[]; neck: P3; hip: number; tail: P3 }
const BUILD: Record<Exclude<Species, 'calf'>, Build> = {
  hen: {
    neck: [0, 0.25, -0.075], hip: 0.155, tail: [0, 0.27, 0.12],
    bits: () => [
      box(blend(0.05, egg([0, 0.215, 0.01], [0.082, 0.088, 0.135]), egg([0, 0.235, -0.07], [0.062, 0.07, 0.065]), limb([0, 0.24, 0.09], [0, 0.31, 0.185], 0.05, 0.016)), [-0.12, 0.1, -0.17], [0.12, 0.36, 0.24], 0.0105, COAT, BODY),
      // Folded wings lie against her sides.
      box(twin(egg([0.079, 0.225, 0.03], [0.019, 0.052, 0.1])), [-0.12, 0.15, -0.1], [0.12, 0.3, 0.16], 0.009, COAT, BODY),
      box((x, y, z) => smin(egg([0, 0.35, 0.165], [0.026, 0.1, 0.06])(x, y, z), smin(egg([0, 0.375, 0.21], [0.02, 0.085, 0.045])(x, y, z), limb([0, 0.27, 0.1], [0, 0.34, 0.18], 0.045, 0.03)(x, y, z), 0.03), 0.02) + 0.004 * Math.sin((z - y * 0.5) * 210), [-0.06, 0.2, 0.04], [0.06, 0.48, 0.28], 0.0095, COAT, TAIL),
      box(blend(0.022, limb([0, 0.25, -0.075], [0, 0.36, -0.125], 0.047, 0.026), egg([0, 0.378, -0.135], [0.0245, 0.026, 0.03])), [-0.08, 0.19, -0.2], [0.08, 0.42, 0], 0.0075, COAT, HEAD),
      box(limb([0, 0.373, -0.155], [0, 0.366, -0.188], 0.0105, 0.0025), [-0.02, 0.35, -0.2], [0.02, 0.39, -0.14], 0.0042, HORN, HEAD),
      box((x, y, z) => Math.max(egg([0, 0.402, -0.132], [0.006, 0.026, 0.032])(x, y, z) + 0.003 * Math.sin(z * 380), 0.385 - y), [-0.02, 0.38, -0.18], [0.02, 0.44, -0.08], 0.004, RED, HEAD),
      box(twin(egg([0.009, 0.346, -0.158], [0.0055, 0.018, 0.009])), [-0.03, 0.32, -0.18], [0.03, 0.37, -0.14], 0.004, RED, HEAD),
      box(twin(egg([0.0235, 0.384, -0.145], [0.004, 0.005, 0.005])), [-0.035, 0.375, -0.155], [0.035, 0.395, -0.135], 0.0025, EYE, HEAD),
      ...([1, -1] as const).map((s) => box(blend(0.006, limb([s * 0.036, 0.16, 0.01], [s * 0.038, 0.02, 0.0], 0.011, 0.0062), limb([s * 0.038, 0.01, 0], [s * 0.038, 0.006, -0.052], 0.006, 0.0035), limb([s * 0.038, 0.01, 0], [s * 0.038 + 0.027, 0.006, -0.04], 0.006, 0.0032), limb([s * 0.038, 0.01, 0], [s * 0.038 - 0.027, 0.006, -0.04], 0.006, 0.0032), limb([s * 0.038, 0.01, 0], [s * 0.038, 0.006, 0.03], 0.006, 0.003)),
        [s * 0.038 - 0.05, -0.005, -0.07], [s * 0.038 + 0.05, 0.18, 0.05], 0.0055, BARE, LEG, s > 0 ? 0 : 0.5)),
    ],
  },
  goat: {
    neck: [0, 0.66, -0.3], hip: 0.46, tail: [0, 0.7, 0.37],
    bits: () => [
      box(blend(0.09, egg([0, 0.58, 0.02], [0.155, 0.165, 0.36]), egg([0, 0.6, -0.24], [0.125, 0.15, 0.14]), egg([0, 0.6, 0.26], [0.135, 0.145, 0.13])), [-0.22, 0.36, -0.44], [0.22, 0.8, 0.46], 0.021, COAT, BODY),
      box(twin(egg([0.03, 0.42, 0.22], [0.032, 0.05, 0.045])), [-0.09, 0.35, 0.14], [0.09, 0.49, 0.29], 0.012, BARE, BODY),
      box(blend(0.02, limb([0, 0.68, 0.36], [0, 0.76, 0.45], 0.028, 0.014)), [-0.05, 0.62, 0.3], [0.05, 0.81, 0.5], 0.011, COAT, TAIL),
      box(blend(0.05, limb([0, 0.64, -0.29], [0, 0.88, -0.43], 0.1, 0.062), egg([0, 0.915, -0.47], [0.062, 0.066, 0.085]), limb([0, 0.9, -0.5], [0, 0.855, -0.625], 0.05, 0.034)), [-0.15, 0.5, -0.7], [0.15, 1.01, -0.15], 0.0165, COAT, HEAD),
      box(twin(limb([0.06, 0.93, -0.445], [0.155, 0.905, -0.43], 0.022, 0.011)), [-0.19, 0.86, -0.5], [0.19, 0.97, -0.38], 0.0085, COAT, HEAD),
      // Horns sweep up and back.
      box(twin(blend(0.012, limb([0.028, 0.965, -0.46], [0.045, 1.065, -0.42], 0.018, 0.014), limb([0.045, 1.065, -0.42], [0.075, 1.12, -0.33], 0.014, 0.006))), [-0.1, 0.93, -0.5], [0.1, 1.14, -0.3], 0.0085, HORN, HEAD),
      box(limb([0, 0.835, -0.565], [0, 0.735, -0.565], 0.02, 0.004), [-0.035, 0.71, -0.6], [0.035, 0.86, -0.53], 0.008, COAT, HEAD),
      box(twin(egg([0.052, 0.93, -0.515], [0.011, 0.013, 0.014])), [-0.07, 0.91, -0.54], [0.07, 0.95, -0.49], 0.0052, EYE, HEAD),
      box(egg([0, 0.862, -0.655], [0.026, 0.02, 0.012]), [-0.04, 0.83, -0.68], [0.04, 0.89, -0.63], 0.0065, DARK, HEAD),
      ...([[1, -0.24, 0], [-1, -0.24, 0.5], [1, 0.27, 0.5], [-1, 0.27, 0]] as const).flatMap(([s, z, beat]) => {
        const x = s * 0.095;
        const back = z > 0 ? 0.035 : 0;
        return [
          box(blend(0.02, limb([x, 0.54, z], [x, 0.29, z + back], 0.062, 0.03), limb([x, 0.29, z + back], [x, 0.06, z], 0.03, 0.021)), [x - 0.09, 0.03, z - 0.1], [x + 0.09, 0.62, z + 0.13], 0.0145, COAT, LEG, beat),
          box(limb([x, 0.05, z - 0.004], [x, 0.018, z - 0.012], 0.026, 0.031), [x - 0.045, -0.004, z - 0.06], [x + 0.045, 0.085, z + 0.035], 0.0095, DARK, LEG, beat),
        ];
      }),
    ],
  },
  cow: {
    neck: [0, 1.16, -0.62], hip: 0.84, tail: [0, 1.28, 0.86],
    bits: () => [
      box(blend(0.16, egg([0, 0.99, 0.02], [0.345, 0.37, 0.74]), egg([0, 1.04, -0.46], [0.27, 0.36, 0.3]), egg([0, 1.08, 0.58], [0.31, 0.31, 0.3]), limb([0, 1.3, -0.4], [0, 1.31, 0.7], 0.06, 0.07)), [-0.44, 0.55, -0.86], [0.44, 1.46, 0.96], 0.042, COAT, BODY),
      box(blend(0.03, egg([0, 0.62, 0.42], [0.17, 0.13, 0.19]), ...([-1, 1] as const).flatMap((a) => [0.35, 0.49].map((z) => limb([a * 0.065, 0.54, z], [a * 0.068, 0.47, z], 0.022, 0.016)))), [-0.22, 0.42, 0.18], [0.22, 0.8, 0.66], 0.021, BARE, BODY),
      box(blend(0.02, limb([0, 1.28, 0.86], [0, 1.18, 0.95], 0.034, 0.026), limb([0, 1.18, 0.95], [0, 0.66, 0.96], 0.026, 0.017), egg([0, 0.55, 0.96], [0.04, 0.12, 0.04])), [-0.08, 0.4, 0.8], [0.08, 1.36, 1.04], 0.019, COAT, TAIL),
      box(blend(0.09, limb([0, 1.12, -0.62], [0, 1.33, -0.98], 0.22, 0.13), limb([0, 0.9, -0.68], [0, 1.18, -0.95], 0.08, 0.06), egg([0, 1.38, -1.06], [0.125, 0.13, 0.15]), limb([0, 1.35, -1.1], [0, 1.22, -1.33], 0.105, 0.082)), [-0.34, 0.75, -1.48], [0.34, 1.58, -0.38], 0.034, COAT, HEAD),
      box(egg([0, 1.2, -1.375], [0.084, 0.07, 0.06]), [-0.12, 1.1, -1.46], [0.12, 1.3, -1.28], 0.016, BARE, HEAD),
      box(twin(egg([0.036, 1.215, -1.425], [0.013, 0.016, 0.011])), [-0.06, 1.19, -1.45], [0.06, 1.24, -1.4], 0.0075, DARK, HEAD),
      box(twin(blend(0.02, limb([0.1, 1.42, -1.0], [0.26, 1.39, -0.98], 0.028, 0.038), limb([0.26, 1.39, -0.98], [0.32, 1.36, -0.97], 0.038, 0.012))), [-0.37, 1.3, -1.08], [0.37, 1.48, -0.9], 0.0165, COAT, HEAD),
      box(twin(blend(0.012, limb([0.075, 1.48, -1.03], [0.17, 1.53, -1.04], 0.028, 0.022), limb([0.17, 1.53, -1.04], [0.215, 1.61, -1.08], 0.022, 0.007))), [-0.26, 1.42, -1.13], [0.26, 1.64, -0.96], 0.0135, HORN, HEAD),
      box(twin(egg([0.108, 1.39, -1.135], [0.016, 0.02, 0.022])), [-0.14, 1.36, -1.17], [0.14, 1.42, -1.1], 0.0085, EYE, HEAD),
      ...([[1, -0.5, 0], [-1, -0.5, 0.5], [1, 0.62, 0.5], [-1, 0.62, 0]] as const).flatMap(([a, z, beat]) => {
        const x = a * 0.19;
        const back = z > 0 ? 0.07 : 0;
        return [
          box(blend(0.05, limb([x, 0.96, z], [x, 0.5, z + back], z > 0 ? 0.15 : 0.12, 0.062), limb([x, 0.5, z + back], [x, 0.12, z], 0.062, 0.044)), [x - 0.2, 0.06, z - 0.22], [x + 0.2, 1.14, z + 0.27], 0.031, COAT, LEG, beat),
          box(limb([x, 0.1, z - 0.008], [x, 0.036, z - 0.024], 0.05, 0.064), [x - 0.09, -0.01, z - 0.12], [x + 0.09, 0.17, z + 0.07], 0.02, DARK, LEG, beat),
        ];
      }),
    ],
  },
  deer: {
    neck: [0, 0.98, -0.36], hip: 0.7, tail: [0, 1.0, 0.44],
    bits: () => [
      box(blend(0.1, egg([0, 0.86, 0.02], [0.155, 0.175, 0.42]), egg([0, 0.9, -0.28], [0.13, 0.18, 0.16]), egg([0, 0.9, 0.3], [0.145, 0.16, 0.16])), [-0.24, 0.6, -0.52], [0.24, 1.14, 0.54], 0.023, COAT, BODY),
      box(blend(0.02, limb([0, 0.99, 0.43], [0, 0.9, 0.51], 0.036, 0.02)), [-0.06, 0.82, 0.36], [0.06, 1.07, 0.57], 0.011, COAT, TAIL),
      box(blend(0.05, limb([0, 0.96, -0.36], [0, 1.34, -0.55], 0.1, 0.058), egg([0, 1.38, -0.59], [0.06, 0.064, 0.085]), limb([0, 1.37, -0.63], [0, 1.31, -0.79], 0.05, 0.03)), [-0.16, 0.8, -0.86], [0.16, 1.5, -0.2], 0.019, COAT, HEAD),
      box(twin(limb([0.05, 1.42, -0.55], [0.17, 1.49, -0.53], 0.024, 0.01)), [-0.21, 1.37, -0.6], [0.21, 1.54, -0.48], 0.0085, COAT, HEAD),
      // Antlers: a beam that sweeps back and up, with two tines.
      box(twin(blend(0.008, limb([0.03, 1.43, -0.58], [0.1, 1.6, -0.5], 0.016, 0.013), limb([0.1, 1.6, -0.5], [0.17, 1.78, -0.56], 0.013, 0.005), limb([0.06, 1.51, -0.545], [0.08, 1.6, -0.66], 0.011, 0.004), limb([0.125, 1.66, -0.52], [0.21, 1.72, -0.44], 0.01, 0.004))), [-0.25, 1.4, -0.7], [0.25, 1.81, -0.4], 0.0095, HORN, HEAD),
      box(twin(egg([0.05, 1.39, -0.635], [0.011, 0.014, 0.015])), [-0.07, 1.37, -0.66], [0.07, 1.41, -0.61], 0.0052, EYE, HEAD),
      box(egg([0, 1.315, -0.815], [0.024, 0.02, 0.014]), [-0.04, 1.28, -0.84], [0.04, 1.35, -0.79], 0.0065, DARK, HEAD),
      ...([[1, -0.28, 0], [-1, -0.28, 0.5], [1, 0.32, 0.5], [-1, 0.32, 0]] as const).flatMap(([s, z, beat]) => {
        const x = s * 0.09;
        const back = z > 0 ? 0.05 : 0;
        return [
          box(blend(0.02, limb([x, 0.82, z], [x, 0.44, z + back], 0.068, 0.027), limb([x, 0.44, z + back], [x, 0.07, z], 0.025, 0.017)), [x - 0.1, 0.03, z - 0.1], [x + 0.1, 0.92, z + 0.15], 0.016, COAT, LEG, beat),
          box(limb([x, 0.06, z - 0.004], [x, 0.018, z - 0.014], 0.021, 0.026), [x - 0.04, -0.004, z - 0.055], [x + 0.04, 0.09, z + 0.03], 0.009, DARK, LEG, beat),
        ];
      }),
    ],
  },
  rabbit: {
    neck: [0, 0.13, -0.09], hip: 0.08, tail: [0, 0.12, 0.14],
    bits: () => [
      box(blend(0.04, egg([0, 0.11, 0.04], [0.062, 0.068, 0.095]), egg([0, 0.105, -0.06], [0.046, 0.05, 0.06])), [-0.09, 0.02, -0.15], [0.09, 0.2, 0.16], 0.0095, COAT, BODY),
      box(egg([0, 0.125, 0.145], [0.026, 0.028, 0.024]), [-0.04, 0.09, 0.11], [0.04, 0.16, 0.18], 0.007, BARE, TAIL),
      box(blend(0.02, egg([0, 0.165, -0.13], [0.036, 0.037, 0.05]), limb([0, 0.13, -0.08], [0, 0.155, -0.12], 0.036, 0.03)), [-0.06, 0.08, -0.2], [0.06, 0.22, -0.04], 0.0075, COAT, HEAD),
      box(twin(egg([0.018, 0.245, -0.105], [0.0125, 0.058, 0.008])), [-0.04, 0.18, -0.13], [0.04, 0.31, -0.08], 0.0048, COAT, HEAD),
      box(twin(egg([0.031, 0.175, -0.145], [0.0065, 0.0085, 0.0085])), [-0.042, 0.163, -0.158], [0.042, 0.187, -0.132], 0.0034, EYE, HEAD),
      box(egg([0, 0.162, -0.18], [0.007, 0.005, 0.005]), [-0.012, 0.153, -0.189], [0.012, 0.171, -0.171], 0.003, RED, HEAD),
      ...([[1, -0.07, 0], [-1, -0.07, 0.1], [1, 0.07, 0.5], [-1, 0.07, 0.6]] as const).map(([s, z, beat]) => box(blend(0.012, limb([s * 0.033, 0.08, z], [s * 0.032, 0.018, z], z > 0 ? 0.034 : 0.017, 0.011), limb([s * 0.032, 0.012, z + (z > 0 ? 0.03 : 0)], [s * 0.032, 0.012, z - (z > 0 ? 0.045 : 0.02)], 0.011, 0.009)),
        [s * 0.033 - 0.045, -0.003, z - 0.07], [s * 0.033 + 0.045, 0.12, z + 0.06], 0.0068, COAT, LEG, beat)),
    ],
  },
  cat: {
    neck: [0, 0.2, -0.13], hip: 0.15, tail: [0, 0.2, 0.17],
    bits: () => [
      box(blend(0.045, egg([0, 0.178, 0.02], [0.054, 0.06, 0.16]), egg([0, 0.182, -0.1], [0.05, 0.057, 0.062]), egg([0, 0.178, 0.12], [0.056, 0.062, 0.07])), [-0.09, 0.09, -0.2], [0.09, 0.27, 0.22], 0.0098, COAT, BODY),
      box(blend(0.012, limb([0, 0.205, 0.165], [0, 0.29, 0.235], 0.019, 0.016), limb([0, 0.29, 0.235], [0, 0.4, 0.23], 0.016, 0.013), limb([0, 0.4, 0.23], [0, 0.445, 0.205], 0.013, 0.009)), [-0.035, 0.17, 0.13], [0.035, 0.47, 0.27], 0.0078, COAT, TAIL),
      box((x, y, z) => {
        const a = Math.abs(x);
        let d = smin(limb([0, 0.195, -0.12], [0, 0.245, -0.175], 0.045, 0.036)(x, y, z), egg([0, 0.268, -0.195], [0.047, 0.042, 0.045])(x, y, z), 0.025);
        d = smin(d, egg([0, 0.253, -0.232], [0.02, 0.0155, 0.017])(x, y, z), 0.014);
        // Ears are small tents, open in front.
        const ear = Math.max(Math.abs(a - 0.03 - (y - 0.3) * 0.1) - 0.02 + (y - 0.292) * 0.42, Math.abs(z + 0.186 - (y - 0.3) * 0.1) - 0.007, 0.285 - y, y - 0.338);
        d = smin(d, ear, 0.005);
        return smax(d, -egg([0.031, 0.31, -0.2], [0.011, 0.02, 0.009])(a, y, z), 0.003);
      }, [-0.08, 0.13, -0.27], [0.08, 0.35, -0.07], 0.0066, COAT, HEAD),
      box(twin(egg([0.019, 0.273, -0.2355], [0.0088, 0.0088, 0.0068])), [-0.035, 0.258, -0.25], [0.035, 0.289, -0.222], 0.0032, EYE, HEAD),
      box(egg([0, 0.2605, -0.2485], [0.006, 0.0042, 0.004]), [-0.012, 0.252, -0.256], [0.012, 0.268, -0.24], 0.0025, RED, HEAD),
      ...([[1, -0.105, 0], [-1, -0.105, 0.5], [1, 0.125, 0.5], [-1, 0.125, 0]] as const).map(([s, z, beat]) => box(blend(0.012, limb([s * 0.031, 0.165, z], [s * 0.03, 0.03, z], z > 0 ? 0.034 : 0.026, 0.0145), egg([s * 0.03, 0.013, z - 0.012], [0.017, 0.0135, 0.024])), [s * 0.031 - 0.045, -0.003, z - 0.05], [s * 0.031 + 0.045, 0.21, z + 0.045], 0.0078, COAT, LEG, beat)),
    ],
  },
};

/** A calf is a small cow. */
const shape = (kind: Species): Exclude<Species, 'calf'> => (kind === 'calf' ? 'cow' : kind);
const SIZE: Record<Species, number> = { hen: 1, goat: 1, cat: 1, cow: 1, calf: 0.56, deer: 1, rabbit: 1.15 };

function sew(kind: Species): THREE.InstancedBufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  for (const b of BUILD[shape(kind)].bits()) {
    const s = mesh(b.field, b.lo, b.hi, b.cell);
    const base = position.length / 3;
    for (const v of s.position) position.push(v);
    for (const v of s.normal) normal.push(v);
    for (let i = 0; i < s.position.length / 3; i++) part.push(b.kind, b.part, b.beat ?? 0);
    for (const i of s.index) index.push(base + i);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 3));
  g.setIndex(index);
  return g;
}

const f3 = (p: P3): string => `vec3(${p.map((v) => v.toFixed(4)).join(',')})`;
const vertex = (what: Species): string => {
  const kind = shape(what);
  const b = BUILD[kind];
  // How far the head goes down to eat, how far legs swing, and how low the body lies at rest.
  const [nod, swing, low] = { hen: ['1.75', '.62', '.10'], goat: ['1.5', '.42', '.36'], cat: ['.5', '.55', '.105'], cow: ['1.35', '.40', '.62'], deer: ['1.72', '.50', '.56'], rabbit: ['.55', '.75', '.03'] }[kind];
  const [fore, aft] = { hen: [0, 0], goat: [-0.24, 0.27], cat: [-0.105, 0.125], cow: [-0.5, 0.62], deer: [-0.28, 0.32], rabbit: [-0.07, 0.07] }[kind];
  return /* glsl */ `in vec3 aPart; in vec4 iAt,iHow; in vec4 iMore; out vec3 vNormal,vPos,vRest; flat out vec2 vKind;
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,s,-s,c); }
void main(){ vec3 p=position,n=normal; float gait=iHow.x*6.2831853,go=iHow.y,rest=iMore.y; vRest=position;
  if(aPart.y>1.5&&aPart.y<2.5){ float a=sin(gait+aPart.z*6.2831853)*${swing}*smoothstep(.0,.3,go); vec3 h=vec3(0.,${b.hip.toFixed(3)},p.z>0.?${aft!.toFixed(3)}:${fore!.toFixed(3)}); a=mix(a,h.z>0.?-1.35:1.35,rest${kind === 'hen' ? '*0.' : ''}); p-=h; p.yz=rot(a)*p.yz; n.yz=rot(a)*n.yz; p+=h; }
  if(aPart.y>.5&&aPart.y<1.5){ vec3 h=${f3(b.neck)}; float a=-iHow.z*${nod}+.04*sin(uTime*1.7+iMore.x*40.)-rest*${kind === 'goat' || kind === 'cow' || kind === 'deer' ? '.1' : kind === 'cat' ? '.42' : '-.25'}${kind === 'hen' ? '+.22*sin(gait*2.)*smoothstep(.0,.3,go)' : ''}; p-=h; p.yz=rot(a)*p.yz; n.yz=rot(a)*n.yz; float b=iMore.w; p.xz=rot(b)*p.xz; n.xz=rot(b)*n.xz; p+=h; }
  if(aPart.y>2.5){ vec3 h=${f3(b.tail)}; float a=sin(uTime*(1.3+iMore.z*5.)+iMore.x*30.)*(.10+.35*iMore.z); p-=h; p.xy=rot(a)*p.xy; ${kind === 'cat' ? 'float q=rest*1.5; p.yz=rot(-q)*p.yz; n.yz=rot(-q)*n.yz; float w=rest*2.1*smoothstep(.0,.2,length(p)); p.xz=rot(w)*p.xz;' : ''} p+=h; }
  p.y-=rest*${low}*(aPart.y>1.5&&aPart.y<2.5?.55:1.); p.y=mix(p.y,max(p.y,.012+position.y*.02),rest); p.y+=abs(sin(gait))*${kind === 'deer' ? '.07' : kind === 'rabbit' ? '.09' : kind === 'goat' || kind === 'cow' ? '.02' : '.006'}*go; p.y+=.004*sin(uTime*2.2+iMore.x*20.)*step(aPart.y,.5);
  p*=${SIZE[what].toFixed(2)}; p.yz=rot(iHow.w)*p.yz; float c=cos(iAt.w),s=sin(iAt.w); mat3 m=mat3(c,0.,-s,0.,1.,0.,s,0.,c); vec3 w=m*p+iAt.xyz; vPos=w; vNormal=m*n; vKind=vec2(aPart.x,iMore.x); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }`;
};
const COATS: Record<Exclude<Species, 'calf'>, string> = {
  deer: `float f=vnoise3(vec3(p.x*70.,p.y*18.,p.z*44.)); h=f; amount=.008; float back=smoothstep(.78,1.0,p.y); s.albedo=mix(vec3(.30,.155,.065),vec3(.175,.085,.038),back)*(.74+.5*f); vec2 q=vec2(p.z*11.,p.y*13.); vec2 c0=floor(q); float spot=smoothstep(.2,.13,length(fract(q)-.5-.3*(vec2(hash12(c0),hash12(c0+7.))-.5))); s.albedo=mix(s.albedo,vec3(.52,.44,.33),spot*smoothstep(.06,.1,abs(p.x))*step(.8,p.y)*step(p.y,1.02)*step(-.34,p.z)*.8); s.albedo=mix(s.albedo,vec3(.55,.48,.38),max(smoothstep(.76,.69,p.y)*step(.6,p.y)*step(-.4,p.z),smoothstep(.45,.49,p.z)*step(.8,p.y))*.85); s.rough=.8; s.thin=.05;`,
  rabbit: `float f=vnoise3(vec3(p.x*190.,p.y*110.,p.z*120.)); h=f; amount=.004; s.albedo=mix(vec3(.25,.175,.105),vec3(.15,.11,.08),step(.5,id)*.8)*(.7+.55*f); s.albedo=mix(s.albedo,vec3(.5,.46,.4),smoothstep(.065,.045,p.y)*.8); s.rough=.85; s.thin=.15;`,
  cow: `float f=vnoise3(vec3(p.x*60.,p.y*22.,p.z*40.)); h=f; amount=.006; float patchy=smoothstep(.485,.515,vfbm3(p*1.55+id*9.+1.3)+.10*smoothstep(-.8,-1.05,p.z)); s.albedo=mix(vec3(.60,.56,.49),vec3(.23,.095,.040),patchy)*(.78+.4*f); s.albedo=mix(s.albedo,vec3(.62,.58,.52),smoothstep(.055,.035,abs(p.x))*step(p.z,-1.05)*step(1.2,p.y)); s.albedo=mix(s.albedo,vec3(.60,.56,.49),smoothstep(.45,.36,p.y)*step(p.z,.9)); s.albedo*=mix(vec3(1.),vec3(.62,.52,.42),smoothstep(.35,.05,p.y)*.7); s.rough=.72; s.thin=.04;`,
  hen: `float k=floor(id*4.); vec3 a=k<1.?vec3(.27,.095,.028):k<2.?vec3(.36,.20,.075):k<3.?vec3(.55,.50,.41):vec3(.05,.042,.04); vec3 q=vec3(p.x*9.,p.y*62.+sin(p.z*30.)*.5,p.z*52.+p.y*20.); float scale=length(fract(vec2(q.z+.5*floor(q.y),q.y))-vec2(.5,.1)); h=scale; float lace=smoothstep(.42,.62,scale); s.albedo=a*(.72+.55*vfbm3(p*24.))*mix(1.,.55,lace*mid); s.albedo=mix(s.albedo,vec3(.035,.045,.038),smoothstep(.29,.37,p.y)*step(.1,p.z)*(k==2.?.25:1.)); s.albedo=mix(s.albedo,vec3(.45,.05,.035),smoothstep(.022,.012,length((p.yz-vec2(.378,-.152))*vec2(1.,.8)))*step(.012,abs(p.x))); s.albedo=mix(s.albedo,a*vec3(1.55,1.35,1.),smoothstep(.27,.34,p.y)*step(p.z,-.03)); amount=.006; s.rough=.62;`,
  goat: `float f=vnoise3(vec3(p.x*70.,p.y*16.,p.z*42.)); h=f; amount=.010; float patchy=smoothstep(.47,.53,vfbm3(p*3.1+3.)); s.albedo=mix(vec3(.60,.54,.44),vec3(.20,.105,.052),patchy)*(.72+.5*f); s.albedo=mix(s.albedo,vec3(.05,.036,.028),smoothstep(.025,.008,abs(p.x))*smoothstep(.68,.74,p.y)*step(-.3,p.z)*.7); s.rough=.8; s.thin=.08;`,
  cat: `float f=vnoise3(vec3(p.x*220.,p.y*120.,p.z*90.)); h=f; amount=.0035; float band=sin(p.z*62.+sin(p.y*30.)*.8+(p.y>.28&&p.z>.1?p.y*70.:0.)); vec3 a=vec3(.17,.165,.16),b=vec3(.055,.053,.055); s.albedo=mix(a,b,smoothstep(.15,.75,band)*.8)*(.75+.5*f); s.albedo=mix(s.albedo,vec3(.55,.53,.50),max(smoothstep(.145,.12,p.y)*step(p.z,-.02)*step(.05,p.y),max(smoothstep(.035,.02,p.y),smoothstep(.262,.25,p.y)*step(p.z,-.215)))); s.rough=.75; s.thin=.05;`,
};
const fragment = (what: Species): string => ((kind) => /* glsl */ `in vec3 vNormal,vPos,vRest; flat in vec2 vKind; layout(location=0) out vec4 o;
vec3 bump(vec3 n,float h,float amount){ vec3 px=dFdx(vPos),py=dFdy(vPos); vec3 r1=cross(py,n),r2=cross(n,px); float det=dot(px,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-amount*g+n*1e-7); }
void main(){ vec3 n=normalize(vNormal),p=vRest,v=normalize(uCamPos-vPos); float id=vKind.y,d=distance(vPos,uCamPos),mid=smoothstep(9.,2.,d); float h=0.,amount=0.; Surface s; s.metal=0.; s.thin=0.; s.glow=vec3(0.); s.rough=.7; s.ao=smoothstep(-.1,${kind === 'cow' ? '.9' : kind === 'goat' ? '.5' : kind === 'deer' ? '.75' : '.2'},p.y)*.55+.45; gGloss=.4;
  int k=int(vKind.x+.5); if(k==${COAT}){ ${COATS[kind]} }
  else if(k==${BARE}){ s.albedo=${kind === 'hen' ? 'vec3(.55,.34,.075)' : kind === 'rabbit' ? 'vec3(.72,.70,.66)' : 'vec3(.50,.30,.25)'}*(.7+.5*vnoise3(p*160.)); }
  else if(k==${DARK}) s.albedo=vec3(.035,.03,.028);
  else if(k==${RED}) s.albedo=${kind === 'cat' ? 'vec3(.40,.20,.19)' : 'vec3(.55,.035,.025)'};
  else if(k==${HORN}){ s.albedo=${kind === 'hen' ? 'vec3(.55,.38,.14)' : 'vec3(.23,.19,.145)*(.85+.25*sin(p.y*330.))'}; s.rough=.45; }
  else { s.albedo=${kind === 'cat' ? 'mix(vec3(.35,.42,.06),vec3(.004),smoothstep(.0042,.0030,abs(abs(p.x)-.0195)))' : 'vec3(.012,.008,.006)'}; s.rough=.12; gGloss=1.; s.ao=1.; }
  if(amount>0.) n=bump(n,h,amount*mid); s.normal=n; soak(s,uWet*.35); o=vec4(shade(s,vPos,v,keyShade(vPos+n*.02,n,gl_FragCoord.xy)),1.); }`)(shape(what));

const skins = new Map<Species, THREE.InstancedBufferGeometry>();

/** All the animals of one kind. */
export class Herd {
  readonly mesh: THREE.Mesh;
  readonly shadow: THREE.Mesh;
  readonly kind: Species;
  private readonly geometry: THREE.InstancedBufferGeometry;
  private readonly near: THREE.InstancedBufferGeometry;
  private readonly at: THREE.InstancedBufferAttribute;
  private readonly how: THREE.InstancedBufferAttribute;
  private readonly more: THREE.InstancedBufferAttribute;
  private readonly room: number;

  constructor(kind: Species, room: number) {
    this.kind = kind;
    this.room = room;
    let g = skins.get(kind);
    if (!g) skins.set(kind, g = sew(kind));
    this.geometry = g;
    const live = (size: number): THREE.InstancedBufferAttribute => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(room * size), size);
      a.setUsage(THREE.DynamicDrawUsage);
      return a;
    };
    g.setAttribute('iAt', (this.at = live(4)));
    g.setAttribute('iHow', (this.how = live(4)));
    g.setAttribute('iMore', (this.more = live(4)));
    this.mesh = new THREE.Mesh(g, makeMaterial({ name: kind, vertex: vertex(kind), fragment: fragment(kind) }));
    const h = this.near = new THREE.InstancedBufferGeometry();
    Object.assign(h.attributes, g.attributes);
    h.setIndex(g.index);
    this.shadow = new THREE.Mesh(h, makeMaterial({ name: `${kind} shadow`, vertex: vertex(kind), fragment: 'layout(location=0) out vec4 o; void main(){ o=vec4(1.); }' }));
    this.mesh.frustumCulled = this.shadow.frustumCulled = false;
    this.set([], { x: 0, z: 0 });
  }

  /** `eye` is where to look for what is near enough to draw. */
  set(all: readonly Beast[], eye: { x: number; z: number }): void {
    let i = 0;
    const away = (b: Beast): number => Math.hypot(b.x - eye.x, b.z - eye.z);
    const mine = all.filter((b) => b.kind === this.kind && away(b) < (b.kind === 'hen' || b.kind === 'cat' || b.kind === 'rabbit' ? 90 : 160)).sort((a, b) => away(a) - away(b)).slice(0, this.room);
    for (const b of mine) {
      this.at.setXYZW(i, b.x, b.y, b.z, b.yaw);
      this.how.setXYZW(i, b.gait, smoothstep(0, 1.2, b.speed), b.head, b.pitch);
      // A head turns towards whoever is close.
      const [dx, dz] = [eye.x - b.x, eye.z - b.z];
      const far = Math.hypot(dx, dz);
      const off = Math.atan2(-dx, -dz) - b.yaw;
      const look = far < 4 && b.head < 0.3 ? Math.max(-0.9, Math.min(0.9, Math.atan2(Math.sin(off), Math.cos(off)))) : 0;
      this.more.setXYZW(i, (b.id * 0.29 + 0.12) % 1, b.rest, Math.min(1, b.glad), Math.abs(look) > 0.88 ? 0 : look);
      i++;
    }
    this.at.needsUpdate = this.how.needsUpdate = this.more.needsUpdate = true;
    this.geometry.instanceCount = i;
    this.near.instanceCount = mine.filter((b) => away(b) < SHADED).length;
    this.mesh.visible = i > 0;
    this.shadow.visible = this.near.instanceCount > 0;
  }
}
