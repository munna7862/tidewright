import * as THREE from 'three';
import { clamp, damp, lerp, smoothstep } from '../core/math.ts';
import type { Act, Who } from '../game/crew.ts';
import type { GuestName } from '../game/guests.ts';
import { makeMaterial } from './globals.ts';
import { egg, finish, limb, long3, meshing, smax, smin, trunk, type Field3, type P3 } from './solid.ts';

/**
 * People. Each is a set of soft shapes, one for every garment, turned into a skin once and then bent by
 * fifteen bones. They stand on y 0, look along -z, and their right hand is at +x.
 */
export type { Act, Who };
/** Everybody who can be drawn. */
export type Body = Who | GuestName;

const HIPS = 0, CHEST = 1, HEAD = 2, ARM_R = 3, FORE_R = 4, HAND_R = 5, ARM_L = 6, FORE_L = 7, HAND_L = 8;
const THIGH_R = 9, SHIN_R = 10, FOOT_R = 11, THIGH_L = 12, SHIN_L = 13, FOOT_L = 14;
const PARENT = [-1, 0, 1, 1, 3, 4, 1, 6, 7, 0, 9, 10, 0, 12, 13] as const;

/** At rest the arms stand away from the body, by this angle. */
const OUT = 0.7;
const SHOULDER = { x: 0.142, y: 1.362 } as const;
const along = (s: number, far: number): P3 => [s * (SHOULDER.x + Math.sin(OUT) * far), SHOULDER.y - Math.cos(OUT) * far, 0];
const ELBOW = 0.262, WRIST = 0.495, TIPS = 0.67;
const HIP = { x: 0.088, y: 0.9 } as const;
const KNEE = 0.485, ANKLE = 0.085;

const JOINTS: readonly P3[] = [
  [0, 0.95, 0], [0, 1.08, 0.01], [0, 1.455, 0.012],
  along(1, 0), along(1, ELBOW), along(1, WRIST), along(-1, 0), along(-1, ELBOW), along(-1, WRIST),
  [HIP.x, HIP.y, 0], [HIP.x, KNEE, 0], [HIP.x, ANKLE, 0.01], [-HIP.x, HIP.y, 0], [-HIP.x, KNEE, 0], [-HIP.x, ANKLE, 0.01],
];
/** The lines that skin follows, one for each bone. */
const LINES: readonly [P3, P3][] = [
  [[0, 0.88, 0], [0, 1.0, 0]], [[0, 1.14, 0], [0, 1.36, 0]], [[0, 1.5, 0], [0, 1.66, 0]],
  [along(1, 0.03), along(1, ELBOW)], [along(1, ELBOW), along(1, WRIST)], [along(1, WRIST), along(1, TIPS)],
  [along(-1, 0.03), along(-1, ELBOW)], [along(-1, ELBOW), along(-1, WRIST)], [along(-1, WRIST), along(-1, TIPS)],
  [[HIP.x, HIP.y - 0.05, 0], [HIP.x, KNEE, 0]], [[HIP.x, KNEE, 0], [HIP.x, ANKLE + 0.03, 0]], [[HIP.x, 0.05, 0.02], [HIP.x, 0.03, -0.14]],
  [[-HIP.x, HIP.y - 0.05, 0], [-HIP.x, KNEE, 0]], [[-HIP.x, KNEE, 0], [-HIP.x, ANKLE + 0.03, 0]], [[-HIP.x, 0.05, 0.02], [-HIP.x, 0.03, -0.14]],
];

/** What a surface is: the shader knows how each one looks. */
const SKIN = 0, HAIR = 1, WOOL = 2, CANVAS = 3, LEATHER = 4, EYE = 5, SCARF = 6, BRASS = 7, STRAW = 8;

interface Garment { kind: number; field: Field3; lo: P3; hi: P3; cell: number; bones: readonly number[]; /** How sharply one bone hands over to the next. */ crisp?: number }

const both = (f: (s: 1 | -1) => Field3): Field3 => {
  const [a, b] = [f(1), f(-1)];
  return (x, y, z) => (x > 0 ? a(x, y, z) : b(x, y, z));
};
const mirrored = (f: Field3): Field3 => (x, y, z) => f(Math.abs(x), y, z);
const join = (k: number, ...all: Field3[]): Field3 => (x, y, z) => all.reduce((d, f) => smin(d, f(x, y, z), k), 1e3);
const cut = (f: Field3, plane: Field3, k = 0.004): Field3 => (x, y, z) => smax(f(x, y, z), plane(x, y, z), k);

const HX = 0, HY = 1.572, HZ = -0.004;

/** The head, given as a woman's or a man's. */
/** What makes one face differ from another: how wide the face and the jaw are, how far down the chin, and how full nose and lips. */
interface Face { wide: number; jaw: number; chin: number; nose: number; lips: number }
const PLAIN: Face = { wide: 1, jaw: 1, chin: 0, nose: 1, lips: 1 };
const FACES: Record<Body, Face> = {
  juno: PLAIN, tam: PLAIN,
  tori: { wide: 1.03, jaw: 1.08, chin: 0, nose: 1.22, lips: 1.3 },
  kira: { wide: 1.07, jaw: 1.02, chin: 0.005, nose: 0.9, lips: 0.95 },
  lyra: { wide: 0.96, jaw: 0.94, chin: -0.005, nose: 0.96, lips: 1.02 },
};

function head(who: Body): Field3 {
  const m = who === 'tam';
  const own = FACES[who];
  const skull = egg([HX, HY + 0.03, HZ + 0.016], [0.077, 0.087, 0.093]);
  const face = egg([0, HY - 0.026, HZ - 0.022], [(m ? 0.064 : 0.0575) * own.wide, 0.082, 0.07]);
  const jaw = egg([0, HY - 0.073, HZ - 0.036], [(m ? 0.047 : 0.034) * own.jaw, 0.032, 0.039]);
  const chin = egg([0, HY - (m ? 0.098 : 0.095) + own.chin, HZ - 0.06], [m ? 0.021 : 0.0145, 0.0145, 0.0155]);
  const cheek = mirrored(egg([0.036, HY - 0.03, HZ - 0.056], [0.023, 0.021, 0.02]));
  const brow = mirrored(egg([0.027, HY + 0.02, HZ - 0.072], [m ? 0.027 : 0.024, 0.0095, 0.014]));
  const socket = mirrored(egg([0.0305, HY + 0.0005, HZ - 0.0955], [0.0185, 0.0125, 0.0165]));
  const bridge = limb([0, HY + 0.008, HZ - 0.0835], [0, HY - 0.032, HZ - (m ? 0.107 : 0.103)], 0.0075, (m ? 0.0108 : 0.0092) * own.nose);
  const wings = mirrored(egg([0.0095 * own.nose, HY - 0.036, HZ - 0.0935], [0.0072 * own.nose, 0.0062, 0.0085]));
  const upper = mirrored(egg([0.0075, HY - 0.0605, HZ - 0.0895], [0.0145, 0.0046 * own.lips, 0.0095]));
  const lower = egg([0, HY - 0.0695, HZ - 0.0885], [0.0165, 0.0056 * own.lips, 0.0095]);
  // The corners of the mouth turn up a little.
  const slit = egg([0, HY - 0.0652, HZ - 0.102], [0.0235, 0.0013, 0.0095]);
  const line: Field3 = (x, y, z) => slit(x, y - Math.min(0.003, x * x * 7), z);
  const lid = mirrored(egg([0.0305, HY + 0.0075, HZ - 0.0785], [0.0165, 0.006, 0.0135]));
  const bag = mirrored(egg([0.0305, HY - 0.0088, HZ - 0.0775], [0.0155, 0.0045, 0.0125]));
  const ear = mirrored(egg([0.0775, HY - 0.008, HZ + 0.014], [0.0085, 0.029, 0.017]));
  const shell = mirrored(egg([0.086, HY - 0.006, HZ + 0.01], [0.006, 0.018, 0.0095]));
  const neck = limb([0, 1.36, 0.022], [0, HY - 0.05, HZ + 0.026], m ? 0.057 : 0.047, m ? 0.053 : 0.0435);
  const throat = join(0.02, neck, limb([0, 1.35, 0.01], [0, 1.4, 0.012], 0.075, 0.05));
  return (x, y, z) => {
    let d = smin(skull(x, y, z), face(x, y, z), 0.035);
    d = smin(d, jaw(x, y, z), 0.03);
    d = smin(d, chin(x, y, z), 0.018);
    d = smin(d, cheek(x, y, z), 0.022);
    d = smin(d, brow(x, y, z), 0.016);
    d = smax(d, -socket(x, y, z), 0.012);
    d = smin(d, bridge(x, y, z), 0.011);
    d = smin(d, wings(x, y, z), 0.006);
    d = smin(d, lid(x, y, z), 0.004);
    d = smin(d, bag(x, y, z), 0.005);
    d = smin(d, upper(x, y, z), 0.007);
    d = smin(d, lower(x, y, z), 0.006);
    d = smax(d, -line(x, y, z), 0.003);
    d = smin(d, smax(ear(x, y, z), -shell(x, y, z), 0.005), 0.007);
    return smin(d, throat(x, y, z), 0.022);
  };
}

function hand(s: 1 | -1): Field3 {
  // Along the arm, across the palm towards the thumb, which points forwards, and out of the back of the hand.
  const at = (far: number, thumb: number, back: number): P3 => {
    const p = along(s, WRIST + far);
    return [p[0] + s * Math.cos(OUT) * back, p[1] + Math.sin(OUT) * back, -thumb];
  };
  const palm = join(0.012, limb(at(0.015, 0.012, 0), at(0.075, 0.021, 0), 0.0165, 0.0135), limb(at(0.015, -0.01, 0), at(0.072, -0.021, 0), 0.0165, 0.012), limb(at(0.0, 0, 0), at(0.05, 0, 0), 0.022, 0.015));
  const fingers = [0, 1, 2, 3].map((i) => {
    const w = 0.0255 - i * 0.0168;
    const long = [0.036, 0.041, 0.038, 0.029][i]!;
    const r = 0.0083 - i * 0.0004;
    return join(0.003, limb(at(0.08, w, 0), at(0.08 + long, w * 1.04, -0.008), r, r * 0.95), limb(at(0.08 + long, w * 1.04, -0.008), at(0.08 + long * 1.62, w, -0.034), r * 0.95, r * 0.8));
  });
  const thumb = join(0.006, limb(at(0.018, 0.02, -0.004), at(0.055, 0.044, -0.012), 0.0125, 0.0098), limb(at(0.055, 0.044, -0.012), at(0.087, 0.05, -0.022), 0.0098, 0.0078));
  const wrist = limb(along(s, WRIST - 0.09), along(s, WRIST + 0.01), 0.0275, 0.0205);
  return (x, y, z) => {
    let d = 1e3;
    for (const f of fingers) d = Math.min(d, f(x, y, z));
    d = smin(d, palm(x, y, z), 0.008);
    d = smin(d, thumb(x, y, z), 0.009);
    return smin(d, wrist(x, y, z), 0.016);
  };
}

/** Everything from the neck down. Women's clothes are cut alike, and dyed each in her own colours. */
function clothes(m: boolean): Garment[] {
  const list: Garment[] = [];
  const box = (kind: number, field: Field3, lo: P3, hi: P3, cell: number, bones: readonly number[], crisp?: number): void => {
    list.push({ kind, field, lo, hi, cell, bones, ...(crisp ? { crisp } : {}) });
  };
  for (const s of [1, -1] as const) {
    const [a, b] = [along(s, WRIST - 0.1), along(s, TIPS + 0.02)];
    box(SKIN, hand(s), [Math.min(a[0], b[0]) - 0.05, b[1] - 0.05, -0.08], [Math.max(a[0], b[0]) + 0.05, a[1] + 0.05, 0.06], 0.0062, s > 0 ? [FORE_R, HAND_R] : [FORE_L, HAND_L]);
  }

  // Trousers of heavy canvas, wide enough to work in, turned up above the boots.
  const leg = both((s) => join(0.03, limb([s * HIP.x, HIP.y - 0.02, 0.004], [s * (HIP.x + 0.004), KNEE, -0.006], m ? 0.094 : 0.093, 0.067), limb([s * (HIP.x + 0.004), KNEE, -0.006], [s * HIP.x, 0.2, 0.012], 0.067, 0.064)));
  const seat = trunk([[0.8, 0.13, 0.095, 0.012], [0.88, m ? 0.158 : 0.165, 0.112, 0.012], [0.95, m ? 0.15 : 0.152, 0.106, 0.008], [1.06, m ? 0.146 : 0.128, 0.094, 0.0]]);
  const cuff = both((s) => limb([s * HIP.x, 0.235, 0.012], [s * HIP.x, 0.205, 0.012], 0.071, 0.071));
  const trousers: Field3 = (x, y, z) => {
    const folds = 0.0022 * Math.sin(y * 74 + Math.sin(x * 30 + z * 22) * 2) * smoothstep(0.62, 0.4, y) + 0.003 * Math.sin((y - 0.86) * 52 + Math.abs(x) * 40) * smoothstep(0.72, 0.84, y) * smoothstep(0.93, 0.86, y);
    return smin(smin(leg(x, y, z), seat(x, y, z), 0.035), Math.max(cuff(x, y, z), 0.19 - y, y - 0.25), 0.004) + folds;
  };
  box(CANVAS, cut(trousers, (_x, y) => Math.max(0.186 - y, y - 0.915)), [-0.22, 0.15, -0.15], [0.22, 1.08, 0.16], 0.0125, [HIPS, THIGH_R, SHIN_R, THIGH_L, SHIN_L]);

  for (const s of [1, -1] as const) {
    const shaft = limb([s * HIP.x, 0.25, 0.014], [s * HIP.x, 0.1, 0.014], 0.053, 0.046);
    const foot = join(0.03, egg([s * HIP.x, 0.052, 0.026], [0.04, 0.05, 0.048]), limb([s * HIP.x, 0.056, -0.02], [s * (HIP.x + 0.008), 0.038, -0.13], 0.042, 0.037), egg([s * (HIP.x + 0.006), 0.04, -0.135], [0.044, 0.034, 0.05]));
    const sole = (x: number, y: number, z: number): number => Math.max(foot(x, 0.035, z) - 0.005, y - 0.02, -y);
    const boot: Field3 = (x, y, z) => {
      const lace = y > 0.075 && z < 0 ? 0.0022 * Math.max(0, Math.cos(y * 230)) * smoothstep(0.02, 0.008, Math.abs(x - s * HIP.x)) : 0;
      return Math.min(smax(smin(shaft(x, y, z), foot(x, y, z), 0.028) - lace, 0.012 - y, 0.004), sole(x, y, z));
    };
    box(LEATHER, boot, [s * HIP.x - 0.075, -0.01, -0.21], [s * HIP.x + 0.075, 0.31, 0.1], 0.0088, s > 0 ? [SHIN_R, FOOT_R] : [SHIN_L, FOOT_L]);
  }

  // A thick jersey with ribbed hem, cuffs and collar.
  const body = trunk(m
    ? [[0.86, 0.158, 0.114, 0.008], [0.95, 0.157, 0.113, 0.004], [1.08, 0.158, 0.113, 0.0], [1.22, 0.172, 0.125, 0.0], [1.31, 0.166, 0.116, 0.006], [1.385, 0.108, 0.083, 0.014], [1.425, 0.074, 0.066, 0.014]]
    : [[0.86, 0.172, 0.12, 0.012], [0.93, 0.166, 0.117, 0.01], [1.06, 0.137, 0.102, 0.002], [1.19, 0.146, 0.115, -0.006], [1.25, 0.149, 0.118, -0.008], [1.33, 0.136, 0.096, 0.004], [1.39, 0.09, 0.074, 0.014], [1.425, 0.066, 0.06, 0.014]]);
  const thick = m ? 1.14 : 1;
  const sleeve = both((s) => join(0.02, limb(along(s, 0.012), along(s, ELBOW), 0.0525 * thick, 0.047 * thick), limb(along(s, ELBOW), along(s, WRIST - 0.045), 0.047 * thick, 0.039 * thick)));
  const wristband = both((s) => limb(along(s, WRIST - 0.075), along(s, WRIST - 0.035), 0.036, 0.0335));
  const jersey: Field3 = (x, y, z) => {
    const far = Math.max(0, Math.abs(x) - 0.16);
    const folds = 0.0028 * Math.sin(far * 105 + z * 26) * smoothstep(0.05, 0.12, far) * smoothstep(0.34, 0.2, far) + 0.0028 * Math.sin(y * 62 + x * 9) * smoothstep(0.93, 0.98, y) * smoothstep(1.13, 1.03, y);
    let d = smin(body(x, y, z), sleeve(x, y, z), 0.045) + folds;
    d = smin(d, wristband(x, y, z), 0.006);
    // The hem is drawn in and turned under.
    return smax(d + 0.006 * smoothstep(0.91, 0.885, y), 0.868 - y, 0.012);
  };
  const reach = along(1, WRIST)[0] + 0.02;
  box(WOOL, jersey, [-reach, along(1, WRIST)[1] - 0.05, -0.16], [reach, 1.45, 0.16], 0.0115, [HIPS, CHEST, ARM_R, FORE_R, ARM_L, FORE_L]);
  const collar: Field3 = (x, y, z) => {
    const r = long3(x / 1.04, z - 0.018 + (y - 1.42) * 0.12);
    return Math.max(long3(r - (m ? 0.0625 : 0.0545), Math.max(0, Math.abs(y - 1.424) - 0.013)) - 0.0105, -1);
  };
  box(WOOL, collar, [-0.09, 1.385, -0.09], [0.09, 1.465, 0.115], 0.0062, [CHEST, HEAD]);

  // A belt with a brass buckle and a pouch.
  const belt: Field3 = (x, y, z) => Math.max(Math.abs(body(x, 0.93, z) - 0.006) - 0.0035, Math.abs(y - 0.925 + Math.abs(x) * 0.03) - 0.019);
  box(LEATHER, belt, [-0.2, 0.89, -0.15], [0.2, 0.96, 0.16], 0.0066, [HIPS]);
  box(BRASS, (x, y, z) => Math.max(Math.max(Math.abs(x) - 0.026, Math.abs(y - 0.925) - 0.024, Math.abs(z + (m ? 0.121 : 0.119)) - 0.005), -Math.max(Math.abs(x) - 0.017, Math.abs(y - 0.925) - 0.015)), [-0.04, 0.89, -0.14], [0.04, 0.96, -0.1], 0.0036, [HIPS]);
  box(LEATHER, (x, y, z) => { const q = [Math.max(0, Math.abs(x - 0.177) - 0.012), Math.max(0, Math.abs(y - 0.872) - 0.043), Math.max(0, Math.abs(z - 0.0) - 0.038)] as const; return Math.min(long3(q[0], q[1], q[2]) - 0.012, long3(Math.max(0, Math.abs(x - 0.181) - 0.013), Math.max(0, Math.abs(y - 0.895) - 0.018), q[2]) - 0.0145); }, [0.14, 0.8, -0.065], [0.225, 0.945, 0.065], 0.0066, [HIPS]);

  return list;
}

/** Face and hair, and what is worn over it. */
function top(who: Body): Garment[] {
  const m = who === 'tam';
  const list: Garment[] = [];
  const box = (kind: number, field: Field3, lo: P3, hi: P3, cell: number, bones: readonly number[], crisp?: number): void => {
    list.push({ kind, field, lo, hi, cell, bones, ...(crisp ? { crisp } : {}) });
  };
  const face = head(who);
  box(SKIN, face, [-0.1, 1.36, -0.13], [0.1, 1.71, 0.125], 0.0056, [CHEST, HEAD]);
  box(EYE, mirrored(egg([0.0305, HY - 0.0002, HZ - 0.0765], [0.0128, 0.0128, 0.0128])), [-0.05, HY - 0.02, HZ - 0.095], [0.05, HY + 0.02, HZ - 0.055], 0.0028, [HEAD]);
  const brows = mirrored(join(0.004, limb([0.0135, HY + 0.0255, HZ - 0.0905], [0.029, HY + 0.0285, HZ - 0.0868], m ? 0.0036 : 0.0025, m ? 0.0036 : 0.0025), limb([0.029, HY + 0.0285, HZ - 0.0868], [0.0465, HY + 0.022, HZ - 0.0725], m ? 0.0036 : 0.0025, 0.0012)));
  box(HAIR, brows, [-0.056, HY + 0.01, HZ - 0.1], [0.056, HY + 0.036, HZ - 0.062], 0.0024, [HEAD]);

  const strands = (x: number, y: number, z: number): number => 0.0016 * Math.sin(Math.atan2(x, y - HY) * 46 + z * 30) + 0.0012 * Math.sin(Math.atan2(x, y - HY) * 97 - z * 50);
  if (who === 'juno') {
    // Hair drawn back from a parting into one thick braid, under a scarf.
    const cap = egg([0, HY + 0.031, HZ + 0.02], [0.087, 0.0955, 0.099]);
    const nape = egg([0, HY - 0.028, HZ + 0.062], [0.064, 0.055, 0.045]);
    const sides = mirrored(egg([0.068, HY - 0.004, HZ + 0.012], [0.017, 0.043, 0.038]));
    const window = egg([0, HY - 0.024, HZ - 0.095], [0.0665, 0.0935, 0.08]);
    const hair: Field3 = (x, y, z) => {
      let d = smin(smin(cap(x, y, z), nape(x, y, z), 0.02), sides(x, y, z), 0.014);
      d = smax(d, -window(x, y, z), 0.01);
      const part = 0.0035 * Math.exp(-((x / 0.0035) ** 2)) * smoothstep(HY + 0.05, HY + 0.08, y);
      return d + strands(x, y, z) + part;
    };
    box(HAIR, hair, [-0.105, HY - 0.09, -0.11], [0.105, HY + 0.145, 0.135], 0.005, [HEAD]);
    const knots = Array.from({ length: 11 }, (_, i): Field3 => {
      const t = i / 10;
      const [y, z] = [HY - 0.052 - t * 0.285, HZ + 0.1 + 0.034 * Math.sin(Math.min(1, t * 1.6) * 1.9) + (t > 0.5 ? (t - 0.5) * 0.02 : 0)];
      const r = lerp(0.0265, 0.0155, t);
      return join(0.004, egg([(i % 2 ? 1 : -1) * r * 0.36, y, z], [r * 0.86, r * 1.05, r * 0.78]), egg([(i % 2 ? -1 : 1) * r * 0.42, y - r * 0.45, z + 0.002], [r * 0.7, r * 0.9, r * 0.7]));
    });
    const tail = join(0.006, limb([0, HY - 0.352, HZ + 0.118], [0, HY - 0.405, HZ + 0.116], 0.012, 0.0075), limb([0, HY - 0.06, HZ + 0.075], [0, HY - 0.045, HZ + 0.1], 0.03, 0.026));
    box(HAIR, (x, y, z) => { let d = tail(x, y, z); for (const f of knots) d = Math.min(d, f(x, y, z)); return d + 0.0009 * Math.sin(y * 900 + x * 700); }, [-0.045, HY - 0.43, HZ + 0.045], [0.045, HY - 0.01, HZ + 0.175], 0.0048, [CHEST, HEAD], 3);
    box(SCARF, limb([0, HY - 0.337, HZ + 0.121], [0, HY - 0.349, HZ + 0.12], 0.0165, 0.0165), [-0.03, HY - 0.38, HZ + 0.09], [0.03, HY - 0.31, HZ + 0.15], 0.0042, [CHEST]);
    // The scarf lies over the crown and is tied at the nape.
    const cloth: Field3 = (x, y, z) => {
      const shell = Math.abs(cap(x, y, z) - 0.0035) - 0.0028;
      const lean = (y - HY) * 0.94 - (z - HZ) * 0.34;
      return Math.max(shell, Math.abs(lean - 0.062 + Math.abs(x) * 0.18) - 0.021) + 0.0012 * Math.sin(lean * 330);
    };
    box(SCARF, cloth, [-0.105, HY - 0.03, -0.12], [0.105, HY + 0.145, 0.14], 0.005, [HEAD]);
  } else if (who === 'tori') {
    // Short, close curls, a wide band, and a ring in each ear.
    const cap = egg([0, HY + 0.036, HZ + 0.02], [0.0925, 0.0985, 0.1025]);
    const nape = egg([0, HY - 0.022, HZ + 0.058], [0.07, 0.05, 0.044]);
    const window = egg([0, HY - 0.026, HZ - 0.096], [0.0655, 0.0945, 0.08]);
    const over = mirrored(egg([0.088, HY - 0.018, HZ + 0.004], [0.022, 0.03, 0.024]));
    const curl = (x: number, y: number, z: number): number => 0.0042 * (Math.sin(x * 210 + Math.sin(z * 90) * 1.4) * Math.sin(y * 200 + 1) * Math.sin(z * 205 + Math.sin(x * 80)) + 0.5 * Math.sin(x * 120 - z * 130) * Math.sin(y * 125));
    box(HAIR, (x, y, z) => smax(smax(smin(cap(x, y, z), nape(x, y, z), 0.02), -window(x, y, z), 0.008), -over(x, y, z), 0.006) + curl(x, y, z), [-0.112, HY - 0.085, -0.115], [0.112, HY + 0.15, 0.14], 0.0044, [HEAD]);
    const band: Field3 = (x, y, z) => {
      const lean = (y - HY) * 0.95 - (z - HZ) * 0.31;
      return Math.max(Math.abs(cap(x, y, z) - 0.005) - 0.0032, Math.abs(lean - 0.078) - 0.0135);
    };
    box(SCARF, band, [-0.115, HY + 0.01, -0.13], [0.115, HY + 0.145, 0.14], 0.005, [HEAD]);
    const ring: Field3 = (x, y, z) => long3(long3(y - HY + 0.052, z - HZ - 0.016) - 0.0145, Math.abs(x) - 0.083) - 0.0019;
    box(BRASS, ring, [-0.09, HY - 0.075, HZ - 0.005], [0.09, HY - 0.03, HZ + 0.037], 0.0028, [HEAD]);
  } else if (who === 'kira') {
    // A straight bob to the jaw with a fringe, and a cloth knotted over it.
    const cap = egg([0, HY + 0.031, HZ + 0.018], [0.0895, 0.0965, 0.1]);
    const fall = mirrored(join(0.02, limb([0.066, HY + 0.02, HZ + 0.01], [0.071, HY - 0.072, HZ - 0.006], 0.026, 0.021), limb([0.05, HY + 0.01, HZ + 0.05], [0.054, HY - 0.075, HZ + 0.052], 0.036, 0.028)));
    const back = egg([0, HY - 0.03, HZ + 0.064], [0.068, 0.06, 0.042]);
    const window = egg([0, HY - 0.036, HZ - 0.1], [0.058, 0.086, 0.082]);
    const fringe: Field3 = (x, y, z) => Math.max(cap(x, y, z) - 0.001, HY + 0.033 + 0.05 * x * x * 40 * 0.1 - y, z - HZ + 0.03);
    box(HAIR, (x, y, z) => {
      let d = smin(smin(cap(x, y, z), fall(x, y, z), 0.018), back(x, y, z), 0.018);
      d = smax(d, -window(x, y, z), 0.008);
      d = smin(d, fringe(x, y, z), 0.004);
      return smax(d, HY - 0.083 - y, 0.005) + 0.0015 * Math.sin(Math.atan2(x, z - HZ) * 60 + y * 12);
    }, [-0.115, HY - 0.1, -0.115], [0.115, HY + 0.145, 0.14], 0.005, [HEAD]);
    const cloth: Field3 = (x, y, z) => {
      const lean = (y - HY) * 0.9 - (z - HZ) * 0.43;
      return Math.max(Math.abs(cap(x, y, z) - 0.0042) - 0.003, 0.052 - lean) + 0.0014 * Math.sin(lean * 210 + x * 40);
    };
    box(SCARF, cloth, [-0.115, HY - 0.02, -0.12], [0.115, HY + 0.15, 0.145], 0.005, [HEAD]);
    box(SCARF, join(0.006, egg([0, HY - 0.012, HZ + 0.122], [0.017, 0.013, 0.012]), limb([0.006, HY - 0.018, HZ + 0.122], [0.028, HY - 0.075, HZ + 0.13], 0.008, 0.013), limb([-0.006, HY - 0.018, HZ + 0.122], [-0.02, HY - 0.085, HZ + 0.128], 0.008, 0.012)), [-0.05, HY - 0.11, HZ + 0.095], [0.055, HY + 0.01, HZ + 0.155], 0.0048, [HEAD]);
  } else if (who === 'lyra') {
    // Long fair hair in one loose plait over the shoulder, under a wide straw hat.
    const cap = egg([0, HY + 0.028, HZ + 0.02], [0.088, 0.0945, 0.0985]);
    const nape = egg([0, HY - 0.035, HZ + 0.055], [0.07, 0.06, 0.046]);
    const sides = mirrored(limb([0.07, HY + 0.01, HZ + 0.006], [0.066, HY - 0.068, HZ + 0.016], 0.019, 0.013));
    const window = egg([0, HY - 0.026, HZ - 0.095], [0.0655, 0.0945, 0.08]);
    box(HAIR, (x, y, z) => smax(smin(smin(cap(x, y, z), nape(x, y, z), 0.02), sides(x, y, z), 0.012), -window(x, y, z), 0.01) + strands(x, y, z), [-0.11, HY - 0.105, -0.11], [0.11, HY + 0.145, 0.135], 0.005, [HEAD]);
    // From behind the left ear, forwards over the collar and down.
    const path = (t: number): P3 => [lerp(-0.055, -0.082, smoothstep(0, 0.35, t)), HY - 0.075 - t * 0.4, lerp(HZ + 0.055, -0.108, smoothstep(0, 0.42, t))];
    const knots = Array.from({ length: 13 }, (_, i): Field3 => {
      const [x, y, z] = path(i / 12);
      const r = lerp(0.025, 0.0145, i / 12);
      return join(0.004, egg([x + (i % 2 ? 1 : -1) * r * 0.36, y, z], [r * 0.86, r * 1.05, r * 0.74]), egg([x + (i % 2 ? -1 : 1) * r * 0.42, y - r * 0.45, z - 0.002], [r * 0.7, r * 0.9, r * 0.66]));
    });
    const end = path(1);
    const tail = limb([end[0], end[1] - 0.012, end[2]], [end[0], end[1] - 0.06, end[2] + 0.002], 0.011, 0.007);
    box(HAIR, (x, y, z) => { let d = tail(x, y, z); for (const f of knots) d = Math.min(d, f(x, y, z)); return d + 0.0009 * Math.sin(y * 900 + x * 700); }, [-0.125, HY - 0.55, -0.145], [-0.02, HY - 0.03, HZ + 0.095], 0.0048, [CHEST, HEAD]);
    const hat: Field3 = (x, y, z) => {
      const [u, v] = [(y - HY - 0.062) * 0.985 - (z - HZ) * 0.16, (z - HZ - 0.018) * 0.985 + (y - HY - 0.062) * 0.16];
      const r = long3(x, v);
      const droop = -0.02 * smoothstep(0.1, 0.24, r) + 0.006 * Math.sin(Math.atan2(x, v) * 3 + 0.7) * smoothstep(0.14, 0.24, r);
      const brim = Math.max(Math.abs(u - droop) - 0.0034, r - 0.238, 0.088 - r);
      const crown = Math.max(Math.abs(Math.max(long3(r * 0.98, Math.max(0, u - 0.03) * 1.35) - 0.0985, u - 0.085)) - 0.0034, -0.004 - u);
      return smin(brim, crown, 0.006);
    };
    box(STRAW, hat, [-0.25, HY - 0.01, -0.26], [0.25, HY + 0.2, 0.27], 0.0078, [HEAD]);
    const ribbon: Field3 = (x, y, z) => {
      const [u, v] = [(y - HY - 0.062) * 0.985 - (z - HZ) * 0.16, (z - HZ - 0.018) * 0.985 + (y - HY - 0.062) * 0.16];
      return Math.max(Math.abs(long3(x, v) * 0.98 - 0.1035) - 0.003, Math.abs(u - 0.016) - 0.0125);
    };
    box(SCARF, ribbon, [-0.12, HY + 0.02, -0.13], [0.12, HY + 0.12, 0.14], 0.005, [HEAD]);
  } else {
    const crop = egg([0, HY + 0.031, HZ + 0.02], [0.0835, 0.092, 0.0965]);
    const window = egg([0, HY - 0.028, HZ - 0.092], [0.068, 0.0935, 0.076]);
    const over = mirrored(egg([0.09, HY - 0.012, HZ + 0.008], [0.028, 0.032, 0.026]));
    box(HAIR, (x, y, z) => smax(smax(smax(crop(x, y, z), -window(x, y, z), 0.008), -over(x, y, z), 0.008), HY - 0.055 - y + (z - HZ) * -0.1, 0.006) + strands(x, y, z), [-0.1, HY - 0.08, -0.11], [0.1, HY + 0.14, 0.13], 0.005, [HEAD]);
    // A short beard follows the jaw and leaves the lips free.
    const lips = egg([0, HY - 0.0655, HZ - 0.098], [0.0235, 0.0105, 0.03]);
    const beard: Field3 = (x, y, z) => {
      const line = HY - 0.03 - smoothstep(0.012, 0.06, Math.abs(x)) * -0.004 - smoothstep(0.03, 0.012, Math.abs(x)) * 0.0125;
      const front = z - (HZ + 0.012);
      return smax(smax(smax(face(x, y, z) - 0.0052 - 0.004 * smoothstep(HY - 0.08, HY - 0.11, y), y - line, 0.006), front, 0.008), smax(HY - 0.125 - y, -lips(x, y, z), 0.005), 0.005) + 0.0012 * Math.sin(x * 700 + y * 300) * Math.sin(z * 600);
    };
    box(HAIR, beard, [-0.09, HY - 0.135, -0.13], [0.09, HY - 0.015, 0.03], 0.0046, [HEAD]);
    // A knitted cap, rolled up at the edge.
    const dome = egg([0, HY + 0.042, HZ + 0.022], [0.0905, 0.1, 0.1035]);
    const tilt = (y: number, z: number): number => (y - HY) * 0.97 - (z - HZ) * 0.26;
    const knit: Field3 = (x, y, z) => Math.min(smax(dome(x, y, z), 0.045 - tilt(y, z), 0.008), smax(Math.abs(dome(x, y, z) - 0.002) - 0.0072, Math.abs(tilt(y, z) - 0.053) - 0.0185, 0.008));
    box(SCARF, knit, [-0.11, HY + 0.0, -0.12], [0.11, HY + 0.16, 0.145], 0.0056, [HEAD]);
  }
  return list;
}

function between(p: readonly number[], [a, b]: readonly [P3, P3]): number {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
  const t = clamp(((p[0]! - a[0]) * d[0] + (p[1]! - a[1]) * d[1] + (p[2]! - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2));
  return long3(p[0]! - a[0] - d[0] * t, p[1]! - a[1] - d[1] * t, p[2]! - a[2] - d[2] * t);
}

/** One garment as a skin, with the bones that move each corner. */
interface Cut { position: number[]; normal: number[]; bone: number[]; weight: number[]; index: number[]; kind: number }

function* tailor(garments: readonly Garment[]): Generator<void, Cut[]> {
  const cuts: Cut[] = [];
  for (const g of garments) {
    const s = yield* meshing(g.field, g.lo, g.hi, g.cell);
    const cutOut: Cut = { position: s.position, normal: s.normal, bone: [], weight: [], index: s.index, kind: g.kind };
    for (let i = 0; i < s.position.length; i += 3) {
      if (i % 600 === 0) yield;
      const p = [s.position[i]!, s.position[i + 1]!, s.position[i + 2]!];
      const power = g.crisp ?? 7;
      const pulls = g.bones
        // One leg never pulls at the other.
        .filter((b) => b < THIGH_R || b > FOOT_L || (b < THIGH_L) === (p[0]! > 0) || Math.abs(p[0]!) < 0.012)
        // What the jersey covers stays with the hips, or it would come through when a leg swings.
        .map((b) => ({ b, w: (1 / (between(p, LINES[b]!) + 0.012) ** power) * (b === THIGH_R || b === THIGH_L ? smoothstep(0.9, 0.8, p[1]!) + 1e-6 : 1) })).sort((a, b) => b.w - a.w).slice(0, 4);
      const sum = pulls.reduce((t, q) => t + q.w, 0);
      for (let k = 0; k < 4; k++) {
        cutOut.bone.push(pulls[k]?.b ?? 0);
        cutOut.weight.push((pulls[k]?.w ?? 0) / sum);
      }
    }
    cuts.push(cutOut);
  }
  return cuts;
}

const wardrobes = new Map<boolean, Cut[]>();

/** Sews all the garments into one skin. Clothes that somebody else already wears are not cut again. */
function* sew(who: Body): Generator<void, THREE.BufferGeometry> {
  const m = who === 'tam';
  let worn = wardrobes.get(m);
  if (!worn) wardrobes.set(m, worn = yield* tailor(clothes(m)));
  const all = [...worn, ...(yield* tailor(top(who)))];
  const geometry = new THREE.BufferGeometry();
  const corners = all.reduce((n, c) => n + c.position.length / 3, 0);
  const attribute = (name: string, size: number, pick: (c: Cut) => readonly number[]): void => {
    const data = new Float32Array(corners * size);
    let at = 0;
    for (const c of all) {
      data.set(pick(c), at);
      at += (c.position.length / 3) * size;
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(data, size));
  };
  attribute('position', 3, (c) => c.position);
  attribute('normal', 3, (c) => c.normal);
  attribute('aBone', 4, (c) => c.bone);
  attribute('aPull', 4, (c) => c.weight);
  attribute('aKind', 1, (c) => new Array<number>(c.position.length / 3).fill(c.kind));
  const index = new Uint32Array(all.reduce((n, c) => n + c.index.length, 0));
  let [base, at] = [0, 0];
  for (const c of all) {
    for (const i of c.index) index[at++] = base + i;
    base += c.position.length / 3;
  }
  geometry.setIndex(new THREE.BufferAttribute(index, 1));
  return geometry;
}

const BEND = /* glsl */ `in vec4 aBone,aPull; uniform mat4 uBones[15];
mat4 bent(){ return uBones[int(aBone.x+.5)]*aPull.x+uBones[int(aBone.y+.5)]*aPull.y+uBones[int(aBone.z+.5)]*aPull.z+uBones[int(aBone.w+.5)]*aPull.w; }`;
const VERTEX = /* glsl */ `in float aKind; out vec3 vPos,vNormal,vRest,vRestN; flat out int vKind; ${BEND}
void main(){ mat4 m=bent(); vec4 w=m*vec4(position,1.); vPos=w.xyz; vNormal=mat3(m)*normal; vRest=position; vRestN=normal; vKind=int(aKind+.5); gl_Position=projectionMatrix*viewMatrix*w; }`;
const SHADE_VERTEX = `${BEND} void main(){ gl_Position=projectionMatrix*viewMatrix*bent()*vec4(position-normal*.004,1.); }`;

const FRAGMENT = /* glsl */ `in vec3 vPos,vNormal,vRest,vRestN; flat in int vKind; layout(location=0) out vec4 o; uniform vec3 uSkin,uHair,uWool,uCloth,uBoot,uScarf; uniform float uBlink,uBeard; uniform vec2 uGaze;
vec3 bump(vec3 n,float h,float amount){ vec3 px=dFdx(vPos),py=dFdy(vPos); vec3 r1=cross(py,n),r2=cross(n,px); float det=dot(px,r1); vec3 g=sign(det)*(dFdx(h)*r1+dFdy(h)*r2); return normalize(abs(det)*n-amount*g+n*1e-7); }
void main(){ vec3 n=normalize(vNormal),v=normalize(uCamPos-vPos),p=vRest; if(!gl_FrontFacing) n=-n; float d=distance(vPos,uCamPos),fine=smoothstep(7.,1.5,d),mid=smoothstep(22.,6.,d); Surface s; s.metal=0.; s.thin=0.; s.glow=vec3(0.); s.ao=1.; s.rough=.8;
  vec3 f=p-vec3(0.,${HY.toFixed(4)},${HZ.toFixed(4)});
  if(vKind==${SKIN}){ float blot=vfbm3(p*38.); s.albedo=uSkin*(.93+.14*blot); float ax=abs(f.x);
    float cheek=exp(-dot((vec2(ax,f.y)-vec2(.039,-.030))/vec2(.020,.017),(vec2(ax,f.y)-vec2(.039,-.030))/vec2(.020,.017)))*step(f.z,-.03); s.albedo=mix(s.albedo,uSkin*vec3(1.16,.74,.68),cheek*.42);
    float nose=exp(-dot((f.xy-vec2(0.,-.033))/vec2(.012,.011),(f.xy-vec2(0.,-.033))/vec2(.012,.011)))*step(f.z,-.08); s.albedo=mix(s.albedo,uSkin*vec3(1.10,.80,.74),nose*.35);
    float bow=.0052-.0017*exp(-ax*ax/.000012)*step(-.065,f.y); float lip=smoothstep(1.15,.8,length(vec2(ax/.0225,(f.y+.0655)/(f.y>-.0655?bow+.0035:.0092))))*step(f.z,-.07); s.albedo=mix(s.albedo,uSkin*vec3(1.02,.56,.53),lip*.72);
    float seam=smoothstep(.0016,.0004,abs(f.y+.0652-min(.003,ax*ax*7.)))*smoothstep(.024,.018,ax)*step(f.z,-.07); s.albedo*=1.-.55*seam;
    /* Shade in the sockets, dark lashes along the upper lid. */ vec2 e=(vec2(ax,f.y)-vec2(.0305,.0005))/vec2(.021,.0135); float eye=exp(-dot(e,e)*.9)*step(f.z,-.05); s.albedo*=1.-.22*eye; float lash=smoothstep(.0020,.0006,abs(f.y-.0052-.0028*(1.-pow((ax-.0305)/.0150,2.))))*smoothstep(.0165,.0135,abs(ax-.0305))*step(f.z,-.066); s.albedo=mix(s.albedo,vec3(.02,.013,.01),lash*.85);
    float under=smoothstep(-.085,-.125,f.y)*step(p.y,1.5)*step(1.4,p.y); s.ao=1.-.45*under; s.rough=mix(.52,.40,lip); n=bump(n,vnoise3(p*900.),.0004*fine); s.thin=.10; gGloss=.75; }
  else if(vKind==${HAIR}){ float a=atan(f.x,f.y),q=vnoise(vec2(a*52.,f.z*16.+f.y*9.)),r=vnoise(vec2(p.x*600.,p.y*46.)); s.albedo=uHair*(.55+.9*mix(q,r,step(f.y,-.06))); n=bump(n,q,.0016*mid); s.rough=.46; gGloss=.55; s.ao=.85; }
  else if(vKind==${WOOL}){ /* Knitted: small Vs in columns. The columns run down the body and along the arms. */ float arm=smoothstep(.17,.20,abs(p.x)); vec2 body=vec2(atan(p.x,-p.z)*.13,p.y); vec2 q0=vec2(abs(p.x)-.142,1.362-p.y); vec2 sl=vec2(atan(p.z,dot(q0,vec2(.765,.644)))*.05,dot(q0,vec2(.644,.765))); vec2 u=arm>.5?sl:body; u*=vec2(118.,150.); float c=abs(fract(u.x)-.5); float k=fract(u.y+c*1.5); float st=smoothstep(.0,.35,k)*smoothstep(1.,.65,k)*smoothstep(.02,.16,c)*smoothstep(.5,.40,c);
    float rib=max(max(smoothstep(.925,.915,p.y),smoothstep(1.405,1.412,p.y)),arm*smoothstep(.412,.418,sl.y)); float ribs=.5+.5*sin(u.x*3.14159); st=mix(st,ribs,rib);
    float cable=(1.-arm)*(1.-rib)*step(p.z,0.)*smoothstep(.052,.040,abs(abs(p.x)-.045+.0)); float tw=sin(p.y*88.+sign(p.x)*1.5+(abs(p.x)-.045)*60.); st=mix(st,.5+.5*tw,cable*.55*smoothstep(.022,.012,abs(abs(p.x)-.045)));
    s.albedo=uWool*(.70+.42*mix(.72,st,fine))*(.86+.28*vfbm3(p*14.)); n=bump(n,st+.4*vnoise3(p*260.),.0022*fine); s.rough=.95; s.thin=.05; gGloss=.25; }
  else if(vKind==${CANVAS}){ vec2 q=vec2(p.x+p.z,p.y)*820.; float w=sin(q.x)*sin(q.y); float worn=vfbm3(p*7.); s.albedo=uCloth*(.78+.45*worn)*(1.+.12*w*fine); float seam=smoothstep(.0022,.0008,abs(abs(p.x)-.158+.02*(1.-p.y)))*step(p.y,.9); s.albedo*=1.-.4*seam; float cuff=smoothstep(.003,.0,abs(p.y-.246)); s.albedo*=1.-.35*cuff; s.albedo=mix(s.albedo,vec3(.16,.12,.075),smoothstep(.5,.75,vfbm3(p*11.+4.))*smoothstep(.62,.25,p.y)*.35); n=bump(n,w,.0006*fine); s.rough=.9; gGloss=.4; }
  else if(vKind==${LEATHER}){ float c=vfbm3(p*30.); s.albedo=uBoot*(.65+.7*c); s.albedo*=mix(.30,1.,smoothstep(.018,.022,p.y)); s.albedo=mix(s.albedo,vec3(.17,.13,.085),smoothstep(.10,.02,p.y)*smoothstep(.4,.7,c)*.6); n=bump(n,c,.004*mid); s.rough=.55; gGloss=.7; }
  else if(vKind==${EYE}){ vec3 c=vec3(f.x>0.?.0305:-.0305,-.0002,-.0765); vec3 q=normalize(f-c); vec2 g=q.xy-uGaze; float r=length(g); float iris=smoothstep(.50,.46,r); s.albedo=mix(vec3(.74,.70,.65),mix(vec3(.10,.045,.018),vec3(.21,.105,.04),smoothstep(.46,.18,r)+.3*vnoise(vec2(atan(g.y,g.x)*9.,r*3.))),iris); s.albedo*=mix(1.,.05,smoothstep(.235,.205,r)); s.albedo*=mix(1.,.45,smoothstep(.47,.50,r)*iris); s.albedo*=1.-.55*smoothstep(.05,.62,q.y); s.rough=.06; s.ao=.6; s.glow=vec3(.0); if(uBlink>.5){ s.albedo=uSkin*.88; s.rough=.5; if(abs(q.y+.28)<.09) s.albedo=vec3(.03,.02,.015); } }
  else if(vKind==${SCARF}){ vec2 q=vec2(atan(f.x,f.y)*34.,(f.z-f.y)*230.); float dots=uBeard<.5?smoothstep(.30,.22,length(fract(vec2(atan(f.x,-f.z)*9.,(f.y*.94-f.z*.34)*62.+.5*mod(floor(atan(f.x,-f.z)*9.),2.)))-.5)):0.; float k=vnoise(q*2.); s.albedo=mix(uScarf,vec3(.78,.72,.60),dots*.85)*(.75+.4*k); if(uBeard>.5){ float ribs=.5+.5*sin(atan(f.x,-f.z)*130.); s.albedo*=.75+.35*ribs; n=bump(n,ribs,.002*fine); } s.rough=.92; s.thin=.08; gGloss=.3; }
  else if(vKind==${STRAW}){ float r=length(f.xz),a=atan(f.x,f.z); float plait=.5+.5*sin(r*620.+2.*sin(a*60.)); float k=sin(a*90.+r*300.); s.albedo=vec3(.56,.43,.21)*(.72+.34*mix(.7,plait,fine))*(.9+.14*k*fine); n=bump(n,plait,.0016*fine); s.rough=.8; s.thin=.25; gGloss=.3; }
  else { s.albedo=vec3(.75,.52,.22)*(.7+.4*vnoise3(p*90.)); s.metal=1.; s.rough=.32; }
  /* Arms, chin and hem shade what is close under them. */ s.ao*=mix(.72,1.,smoothstep(.0,.35,vPos.y-groundHeight(vPos.xz))); s.normal=n; soak(s,uWet*.45); o=vec4(shade(s,vPos,v,keyShade(vPos+n*.012,n,gl_FragCoord.xy)),1.); }`;

const LOOKS: Record<Body, { tall: number; colours: Record<string, readonly [number, number, number]> }> = {
  juno: { tall: 1, colours: { uSkin: [0.42, 0.235, 0.14], uHair: [0.022, 0.014, 0.011], uWool: [0.62, 0.345, 0.05], uCloth: [0.045, 0.105, 0.125], uBoot: [0.13, 0.062, 0.03], uScarf: [0.36, 0.045, 0.035] } },
  tam: { tall: 1.055, colours: { uSkin: [0.46, 0.275, 0.18], uHair: [0.04, 0.022, 0.014], uWool: [0.045, 0.075, 0.14], uCloth: [0.17, 0.125, 0.08], uBoot: [0.07, 0.045, 0.03], uScarf: [0.33, 0.085, 0.04] } },
  tori: { tall: 1.045, colours: { uSkin: [0.17, 0.085, 0.05], uHair: [0.012, 0.009, 0.008], uWool: [0.4, 0.075, 0.05], uCloth: [0.05, 0.055, 0.09], uBoot: [0.06, 0.035, 0.025], uScarf: [0.62, 0.42, 0.08] } },
  kira: { tall: 0.955, colours: { uSkin: [0.47, 0.285, 0.185], uHair: [0.012, 0.011, 0.014], uWool: [0.03, 0.2, 0.19], uCloth: [0.2, 0.155, 0.1], uBoot: [0.15, 0.075, 0.03], uScarf: [0.5, 0.05, 0.04] } },
  lyra: { tall: 0.995, colours: { uSkin: [0.52, 0.31, 0.215], uHair: [0.42, 0.33, 0.19], uWool: [0.27, 0.2, 0.42], uCloth: [0.3, 0.27, 0.21], uBoot: [0.1, 0.055, 0.035], uScarf: [0.2, 0.3, 0.12] } },
};

/** What a person is doing, for the picture. */
export interface Doing {
  /** Metres walked, and how fast. */
  stride: number;
  speed: number;
  act: Act;
  /** How far through one stroke or gesture, 0 to 1. */
  phase: number;
  /** Logs on the shoulder. */
  carry: boolean;
  swimming: boolean;
  /** Where the head turns, in angles from straight ahead. */
  look: readonly [number, number];
  /** The eyes stay shut and the toes point down. */
  asleep?: boolean;
}

export const IDLE: Doing = { stride: 0, speed: 0, act: 'none', phase: 0, carry: false, swimming: false, look: [0, 0] };

/** Angles of a pose. Arms: swing forwards, away from the side, turned inwards, elbow. Legs: forwards, outwards, knee, foot. */
interface Pose {
  hips: [number, number, number];
  chest: [number, number, number];
  head: [number, number, number];
  armR: [number, number, number, number];
  armL: [number, number, number, number];
  legR: [number, number, number, number];
  legL: [number, number, number, number];
  hand: [number, number];
  lift: number;
}
const KEYS = ['hips', 'chest', 'head', 'armR', 'armL', 'legR', 'legL', 'hand'] as const;

function strike(d: Doing, time: number): Pose {
  const breath = Math.sin(time * 1.7);
  const p: Pose = {
    hips: [0, 0, 0], chest: [0.02 + breath * 0.012, 0, 0], head: [d.look[1], d.look[0], 0],
    armR: [0.04, 0.1 + breath * 0.008, 0, 0.2], armL: [0.02, 0.1 + breath * 0.008, 0, 0.22],
    legR: [0, 0.03, 0.03, 0], legL: [0, 0.03, 0.03, 0], hand: [0.05, 0.05], lift: 0,
  };
  if (d.asleep) {
    p.armR = [0.02, 0.0, 0, 0.05];
    p.armL = [0.02, 0.0, 0, 0.05];
    p.legR = [0, 0.03, 0.02, -0.45];
    p.legL = [0, 0.03, 0.02, -0.45];
    return p;
  }
  const go = clamp(d.speed / 1.2);
  if (d.swimming) {
    const a = time * 3.2;
    p.hips = [-1.1, 0, 0];
    p.head = [0.75, 0, 0];
    p.armR = [1.4 + 0.7 * Math.sin(a), 0.5 + 0.4 * Math.cos(a), 0, 0.5 + 0.4 * Math.cos(a)];
    p.armL = [1.4 + 0.7 * Math.sin(a), 0.5 + 0.4 * Math.cos(a), 0, 0.5 + 0.4 * Math.cos(a)];
    p.legR = [0.3 * Math.sin(a * 2), 0.1, 0.4 + 0.3 * Math.cos(a * 2), -0.6];
    p.legL = [-0.3 * Math.sin(a * 2), 0.1, 0.4 - 0.3 * Math.cos(a * 2), -0.6];
    return p;
  }
  if (go > 0.02) {
    const run = smoothstep(3.2, 5.5, d.speed);
    // One beat for each pair of steps; running steps are longer.
    const a = (d.stride / lerp(1.42, 2.7, run)) * Math.PI * 2;
    const swing = lerp(0.42, 0.78, run) * go;
    const leg = (at: number): [number, number, number, number] => {
      const s = Math.sin(at);
      const c = Math.cos(at);
      // The knee bends while the leg comes forwards, and a little as it takes the weight.
      const knee = go * (lerp(0.95, 1.55, run) * Math.max(0, c) ** 1.4 + 0.16 * Math.max(0, Math.sin(at - 0.5)) + 0.08 + 0.2 * run);
      return [swing * s + 0.10 * go + 0.1 * run, 0.015, knee, go * (0.26 * Math.max(0, s) - lerp(0.35, 0.6, run) * Math.max(0, -s) * (0.4 + 0.6 * Math.max(0, -c)))];
    };
    p.legR = leg(a);
    p.legL = leg(a + Math.PI);
    const arm = lerp(0.42, 0.85, run) * go;
    p.armR = [-arm * Math.sin(a) + 0.05 + 0.15 * run, 0.1 + 0.06 * run, 0.1 * run, lerp(0.28, 1.45, run) + 0.12 * -Math.sin(a) * go];
    p.armL = [arm * Math.sin(a) + 0.05 + 0.15 * run, 0.1 + 0.06 * run, 0.1 * run, lerp(0.28, 1.45, run) + 0.12 * Math.sin(a) * go];
    p.hips = [-0.04 * go - 0.1 * run, 0.09 * Math.sin(a) * go, 0.035 * Math.cos(a) * go];
    p.chest = [-0.02 - 0.05 * run, -0.17 * Math.sin(a) * go, -0.03 * Math.cos(a) * go];
    p.head = [0.05 + 0.1 * run + d.look[1], 0.07 * Math.sin(a) * go + d.look[0], 0];
    p.lift = run * 0.045 * Math.abs(Math.cos(a));
  } else if (d.act === 'none' || d.act === 'talk') {
    // Weight goes slowly from one leg to the other.
    const w = Math.sin(time * 0.31) * 0.5 + Math.sin(time * 0.17 + 1) * 0.5;
    p.hips = [0, 0.05 * w, 0.045 * w];
    p.chest[2] = -0.05 * w;
    p.legR = [0.05 + 0.06 * Math.max(0, w), 0.05, 0.05 + 0.2 * Math.max(0, w), 0];
    p.legL = [0.05 + 0.06 * Math.max(0, -w), 0.05, 0.05 + 0.2 * Math.max(0, -w), 0];
    p.head[2] = 0.05 * w;
    if (d.act === 'talk') {
      const g = Math.sin(time * 3.1) * 0.5 + 0.5;
      p.armR = [0.45 + 0.2 * g, 0.16, -0.5, 1.35 + 0.25 * Math.sin(time * 4.3)];
      p.hand = [-0.4 + 0.3 * g, 0.05];
      p.head[0] += 0.05 * Math.sin(time * 3.7);
    }
  }
  const t = d.phase;
  if (d.act === 'chop' && go < 0.3) {
    // Round from the right, slowly back and fast into the wood.
    const back = t < 0.68 ? Math.sin((t / 0.68) * Math.PI * 0.5) : 1 - ((t - 0.68) / 0.32) ** 2;
    p.hips = [-0.1, -0.12 - 0.35 * back, 0];
    p.chest = [-0.16, 0.05 - 0.75 * back, -0.05 * back];
    p.head = [0.02, 0.05 + 0.9 * back, 0];
    p.armR = [1.12 + 0.35 * back, 0.1 + 0.55 * back, -0.35, 0.5 + 0.85 * back];
    p.armL = [1.1 + 0.12 * back, -0.15, -0.55 - 0.25 * back, 0.42 + 0.2 * back];
    p.legR = [-0.16, 0.16, 0.18 + 0.12 * back, 0];
    p.legL = [0.34, 0.12, 0.34 - 0.12 * back, 0];
    p.hand = [-0.15, -0.15];
  } else if (d.act === 'hammer' && go < 0.3) {
    const up = t < 0.6 ? Math.sin((t / 0.6) * Math.PI * 0.5) : 1 - ((t - 0.6) / 0.4) ** 2;
    p.chest = [-0.08, -0.1 - 0.12 * up, 0];
    p.head = [-0.02, 0.08, 0];
    p.armR = [1.0 + 0.55 * up, 0.18, -0.1, 0.85 + 0.75 * up];
    p.armL = [1.15, 0.1, -0.25, 0.75];
    p.legR = [-0.08, 0.1, 0.1, 0];
    p.legL = [0.16, 0.08, 0.14, 0];
    p.hand = [-0.1 + 0.4 * up, -0.35];
  } else if (d.act === 'pull') {
    const s = Math.sin(t * Math.PI * 2);
    p.chest = [0.1 - 0.12 * s, 0.14 * s, 0];
    p.head = [0.38, 0, 0];
    p.armR = [2.35 - 0.6 * Math.max(0, s), 0.16, -0.1, 0.35 + 0.95 * Math.max(0, s)];
    p.armL = [2.35 - 0.6 * Math.max(0, -s), 0.16, -0.1, 0.35 + 0.95 * Math.max(0, -s)];
    p.legR = [-0.1, 0.08, 0.1, 0];
    p.legL = [0.2, 0.06, 0.2, 0];
  } else if (d.act === 'lift') {
    const k = Math.sin(clamp(t) * Math.PI);
    p.hips = [-0.55 * k, 0, 0];
    p.chest = [-0.5 * k, 0, 0];
    p.head = [0.3 * k, 0, 0];
    p.armR = [0.95 * k + 0.05, 0.12, -0.15, 0.25 + 0.15 * k];
    p.armL = [0.95 * k + 0.05, 0.12, -0.15, 0.25 + 0.15 * k];
    p.legR = [1.35 * k, 0.16, 1.55 * k + 0.03, 0.3 * k];
    p.legL = [1.1 * k, 0.12, 1.45 * k + 0.03, 0.2 * k];
  } else if (d.act === 'twist' || d.act === 'measure') {
    const s = d.act === 'twist' ? Math.sin(t * Math.PI * 4) : 0.3 * Math.sin(t * Math.PI * 2);
    p.chest = [-0.1, 0.06 * s, 0];
    p.head = [-0.22, 0.12 * s, 0];
    const wide = d.act === 'measure' ? 0.42 : 0.05;
    p.armR = [0.95 + 0.12 * s, wide, -0.25, 0.95 - 0.12 * s];
    p.armL = [0.95 - 0.12 * s, wide, -0.25, 0.95 + 0.12 * s];
    p.hand = [0.3 * s, -0.3 * s];
  } else if (d.act === 'sit') {
    p.hips = [0.05, 0, 0];
    p.chest = [-0.08 + breath * 0.012, 0, 0];
    p.legR = [1.5, 0.12, 1.45, 0];
    p.legL = [1.42, 0.12, 1.3, 0];
    p.armR = [0.5, 0.12, -0.3, 0.75];
    p.armL = [0.5, 0.12, -0.3, 0.75];
  } else if (d.act === 'ride') {
    // Behind somebody on a cycle: feet on the pegs, hands on the rail of the saddle in front.
    p.hips = [-0.06, 0, 0];
    p.chest = [-0.1 + breath * 0.012, 0, 0];
    p.legR = [1.22, 0.2, 1.3, 0.1];
    p.legL = [1.22, 0.2, 1.3, 0.1];
    p.armR = [0.72, 0.1, -0.12, 0.5];
    p.armL = [0.72, 0.1, -0.12, 0.5];
  } else if (d.act === 'fish') {
    // Both hands on the rod, and the weight shifting now and then.
    const s = Math.sin(t * Math.PI * 2);
    p.chest = [0.02 + breath * 0.012, -0.12, 0];
    p.head = [-0.1, 0.12, 0];
    p.armR = [0.62 + 0.03 * s, 0.1, -0.2, 1.05];
    p.armL = [0.88 + 0.03 * s, 0.02, -0.42, 0.72];
    p.legR = [-0.06, 0.08, 0.08, 0];
    p.legL = [0.14, 0.07, 0.12, 0];
    p.hand = [-0.1, -0.1];
  } else if (d.act === 'sow') {
    // Down on one knee, pressing seeds in one after another.
    const s = Math.sin(t * Math.PI * 4);
    p.hips = [-0.5, 0, 0];
    p.chest = [-0.42, 0.1 * s, 0];
    p.head = [0.1, 0.05 * s, 0];
    p.armR = [1.0 + 0.18 * s, 0.12, -0.2, 0.35 - 0.2 * s];
    p.armL = [0.95 - 0.1 * s, 0.14, -0.25, 0.5];
    p.legR = [0.15, 0.1, 1.75, 0.9];
    p.legL = [1.55, 0.14, 1.65, 0.15];
  } else if (d.act === 'milk') {
    // Low beside the cow, one hand after the other.
    const s = Math.sin(t * Math.PI * 6);
    p.hips = [-0.35, 0, 0];
    p.chest = [-0.3, 0, 0];
    p.head = [0.1, 0.35, 0];
    p.armR = [1.05, 0.08, -0.2, 0.35 + 0.22 * s];
    p.armL = [1.05, 0.08, -0.2, 0.35 - 0.22 * s];
    p.legR = [1.5, 0.25, 2.0, 0.45];
    p.legL = [1.4, 0.25, 1.95, 0.5];
  } else if (d.act === 'water') {
    // The can swings slowly from side to side.
    const s = Math.sin(t * Math.PI * 2);
    p.hips = [-0.08, 0.1 * s, 0];
    p.chest = [-0.2, 0.26 * s, 0];
    p.head = [-0.3, 0.1 * s, 0];
    p.armR = [0.85, 0.16, -0.25, 0.55];
    p.armL = [0.25, 0.2, -0.1, 0.35];
    p.legR = [-0.1, 0.1, 0.1, 0];
    p.legL = [0.2, 0.08, 0.18, 0];
  } else if (d.act === 'wave') {
    p.armR = [0.25, 2.35, 0, 0.55 + 0.35 * Math.sin(t * Math.PI * 6)];
    p.head[2] = 0.08;
  } else if (d.act === 'dance') {
    // A hop on every beat, one foot and then the other, with the arms up.
    const a = t * Math.PI * 4;
    const hop = Math.abs(Math.sin(a));
    const side = Math.sin(t * Math.PI * 2);
    p.lift = 0.055 * hop;
    p.hips = [-0.03, 0.16 * side, 0.07 * side];
    p.chest = [0.02, -0.2 * side, -0.09 * side];
    p.head = [0.04, 0.1 * side, 0.08 * side];
    p.armR = [1.15 + 0.28 * side, 0.3 + 0.12 * hop, -0.1, 0.85 + 0.35 * side];
    p.armL = [1.15 - 0.28 * side, 0.3 + 0.12 * hop, -0.1, 0.85 - 0.35 * side];
    const [r, l] = [Math.max(0, side), Math.max(0, -side)];
    p.legR = [0.1 + 0.75 * r, 0.06, 0.12 + 1.15 * r, 0.25 * r];
    p.legL = [0.1 + 0.75 * l, 0.06, 0.12 + 1.15 * l, 0.25 * l];
  } else if (d.act === 'clap') {
    const open = Math.abs(Math.sin(t * Math.PI * 2));
    p.hips[2] += 0.05 * Math.sin(t * Math.PI * 2);
    p.chest[2] -= 0.04 * Math.sin(t * Math.PI * 2);
    p.armR = [0.95, 0.06 + 0.24 * open, -0.42 + 0.3 * open, 1.0];
    p.armL = [0.95, 0.06 + 0.24 * open, -0.42 + 0.3 * open, 1.0];
    p.head[0] += 0.04 * open;
  } else if (d.act === 'fiddle') {
    // The left hand out along the neck, the bow across with the right.
    const s = Math.sin(t * Math.PI * 4);
    p.chest = [0.02, 0.06 * s, 0.03];
    p.head = [-0.16, 0.4, 0.2];
    p.armL = [1.28, 0.5, -0.05, 0.72];
    p.armR = [0.95 + 0.06 * s, 0.38 + 0.12 * s, -0.55, 1.5 - 0.42 * s];
    p.legR = [0.06 + 0.3 * Math.max(0, Math.sin(t * Math.PI * 4)) * 0.3, 0.08, 0.1, 0.18 * Math.max(0, s)];
  } else if (d.act === 'drum') {
    const s = Math.abs(Math.sin(t * Math.PI * 2));
    p.chest = [-0.05, 0.06 * Math.sin(t * Math.PI * 2), 0];
    p.head = [-0.08 + 0.07 * s, 0.15, 0];
    p.armL = [0.95, 0.3, -0.3, 1.1];
    p.armR = [0.85, 0.24 + 0.1 * s, -0.45, 1.25 + 0.5 * s];
    p.hand = [0.4 * s, 0];
  } else if (d.act === 'pipe') {
    const s = Math.sin(t * Math.PI * 4);
    p.head = [-0.1, 0.03 * s, 0];
    p.armR = [0.98 + 0.02 * s, 0.1, -0.5, 1.52];
    p.armL = [1.12 - 0.02 * s, 0.1, -0.5, 1.5];
    p.hips[2] += 0.03 * Math.sin(t * Math.PI * 2);
  }
  if (d.carry) {
    // One arm up over the logs on the right shoulder, the other free.
    p.armR = [1.55, 0.55, -0.9, 1.95];
    p.chest[2] -= 0.05;
    p.head[1] += 0.12;
  }
  return p;
}

const skins = new Map<Body, THREE.BufferGeometry>();

/** One person, drawn. */
export class Figure {
  readonly mesh: THREE.Mesh;
  readonly shadow: THREE.Mesh;
  readonly who: Body;
  /** Where the right and left hand are, for tools, and the chest, for loads. */
  readonly right = new THREE.Matrix4();
  readonly left = new THREE.Matrix4();
  readonly back = new THREE.Matrix4();
  /** What is worn in the hair goes here, in the measures of the standing figure. */
  readonly head = new THREE.Matrix4();
  private readonly bones = Array.from({ length: 15 }, () => new THREE.Matrix4());
  private readonly material: THREE.ShaderMaterial;
  private pose: Pose | null = null;
  private time = Math.random() * 20;
  private blink = 2;

  /** Somebody new, drawn in small steps so that the game does not stumble. */
  static* drawn(who: Body): Generator<void, Figure> {
    if (!skins.has(who)) skins.set(who, yield* sew(who));
    return new Figure(who);
  }

  constructor(who: Body) {
    this.who = who;
    let skin = skins.get(who);
    if (!skin) skins.set(who, skin = finish(sew(who)));
    const look = LOOKS[who];
    const uniforms: Record<string, { value: unknown }> = { uBones: { value: this.bones }, uBlink: { value: 0 }, uBeard: { value: who === 'tam' ? 1 : 0 }, uGaze: { value: new THREE.Vector2() } };
    for (const [name, c] of Object.entries(look.colours)) uniforms[name] = { value: new THREE.Color(...c) };
    this.material = makeMaterial({ name: who, vertex: VERTEX, fragment: FRAGMENT, uniforms });
    this.mesh = new THREE.Mesh(skin, this.material);
    this.shadow = new THREE.Mesh(skin, makeMaterial({ name: `${who} shadow`, vertex: SHADE_VERTEX, fragment: 'out vec4 o; void main(){ o=vec4(1.); }', uniforms: { uBones: { value: this.bones } }, params: { side: THREE.DoubleSide } }));
    this.mesh.frustumCulled = this.shadow.frustumCulled = false;
  }

  hide(): void {
    this.mesh.visible = this.shadow.visible = false;
  }

  /** Stands at a spot, turned like a player, and does something. `root` tips the whole body, as a boat does. */
  stand(dt: number, x: number, y: number, z: number, yaw: number, doing: Doing, root?: THREE.Matrix4): void {
    this.mesh.visible = this.shadow.visible = true;
    this.time += dt;
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.6 + Math.random() * 3.6;
    this.material.uniforms.uBlink!.value = doing.asleep || this.blink < 0 ? 1 : 0;
    const t = this.time;
    (this.material.uniforms.uGaze!.value as THREE.Vector2).set(0.05 * Math.sin(Math.floor(t * 0.9) * 2.1), -0.02 + 0.03 * Math.sin(Math.floor(t * 0.7) * 1.3));
    const want = strike(doing, t);
    // Moves that need speed are followed closely; everything else flows.
    const rate = doing.act === 'chop' || doing.act === 'hammer' ? 26 : doing.speed > 0.4 ? 18 : 9;
    if (!this.pose || dt === 0) this.pose = want;
    else {
      for (const k of KEYS) for (let i = 0; i < want[k].length; i++) (this.pose[k] as number[])[i] = damp(this.pose[k][i]!, want[k][i]!, rate, dt);
      this.pose.lift = damp(this.pose.lift, want.lift, rate, dt);
    }
    this.bend(this.pose, new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z), doing, root);
  }

  private bend(p: Pose, place: THREE.Matrix4, doing: Doing, root?: THREE.Matrix4): void {
    const turn = (a: number, b: number, c: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(a, b, c, 'YXZ'));
    const local: THREE.Matrix4[] = [];
    // Bending forwards is a turn about -x for the body, and about +x for limbs that hang down.
    local[HIPS] = turn(p.hips[0], p.hips[1], p.hips[2]);
    local[CHEST] = turn(p.chest[0], p.chest[1], p.chest[2]);
    local[HEAD] = turn(p.head[0], p.head[1], p.head[2]);
    const X = new THREE.Vector3(1, 0, 0);
    const spin = (axis: THREE.Vector3, a: number): THREE.Matrix4 => new THREE.Matrix4().makeRotationAxis(axis, a);
    for (const [s, arm, a, h] of [[1, p.armR, ARM_R, p.hand[0]], [-1, p.armL, ARM_L, p.hand[1]]] as const) {
      const lift = new THREE.Matrix4().makeRotationZ(s * (arm[1] - OUT));
      local[a] = spin(X, arm[0]).multiply(new THREE.Matrix4().makeRotationY(s * -arm[2])).multiply(lift);
      const hinge = new THREE.Vector3(Math.cos(OUT), s * Math.sin(OUT), 0);
      local[a + 1] = spin(hinge, arm[3]);
      local[a + 2] = spin(hinge, h);
    }
    for (const [s, leg, a] of [[1, p.legR, THIGH_R], [-1, p.legL, THIGH_L]] as const) {
      // Hips that lean do not take the legs along.
      local[a] = turn(-p.hips[0], -p.hips[1], -p.hips[2]).multiply(spin(X, leg[0])).multiply(new THREE.Matrix4().makeRotationZ(s * leg[1]));
      local[a + 1] = spin(X, -leg[2]);
      local[a + 2] = spin(X, leg[2] - leg[0] + leg[3]);
    }
    const out: THREE.Matrix4[] = [];
    JOINTS.forEach((j, i) => {
      const own = new THREE.Matrix4().makeTranslation(...j).multiply(local[i]!).multiply(new THREE.Matrix4().makeTranslation(-j[0], -j[1], -j[2]));
      const parent = PARENT[i]!;
      out[i] = parent < 0 ? own : out[parent]!.clone().multiply(own);
    });
    // The lower foot stands on the ground, whatever the legs do.
    let low = Infinity;
    if (doing.asleep) low = 0;
    else if (doing.act === 'sit' || doing.act === 'ride') low = JOINTS[HIPS]![1] - 0.09;
    else for (const [a, s] of [[FOOT_R, 1], [FOOT_L, -1]] as const) {
      for (const z of [0.07, -0.18]) low = Math.min(low, new THREE.Vector3(s * HIP.x, 0, z).applyMatrix4(out[a]!).y);
    }
    if (doing.swimming) low = 0.15;
    const tall = LOOKS[this.who].tall;
    const base = root ? root.clone().multiply(place) : place;
    base.multiply(new THREE.Matrix4().makeScale(tall, tall, tall)).multiply(new THREE.Matrix4().makeTranslation(0, p.lift - low, 0));
    out.forEach((m, i) => this.bones[i]!.multiplyMatrices(base, m));
    const grip = (a: number, s: number): THREE.Matrix4 => {
      // y runs along the palm towards the thumb, so a handle put there is held.
      const c = along(s, WRIST + 0.066);
      const basis = new THREE.Matrix4().makeBasis(new THREE.Vector3(s * Math.cos(OUT), Math.sin(OUT), 0), new THREE.Vector3(0, 0, -1), new THREE.Vector3(-s * Math.sin(OUT) * s, Math.cos(OUT) * s, 0));
      return this.bones[a]!.clone().multiply(basis.setPosition(c[0] - s * Math.cos(OUT) * 0.022, c[1] - Math.sin(OUT) * 0.022, 0));
    };
    this.right.copy(grip(HAND_R, 1));
    this.left.copy(grip(HAND_L, -1));
    this.back.copy(this.bones[CHEST]!);
    this.head.copy(this.bones[HEAD]!);
  }
}
