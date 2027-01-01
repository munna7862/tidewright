import * as THREE from 'three';
import { makeRng } from '../core/noise.ts';
import { BLOCK } from '../world/layout.ts';
import type { Homestead } from '../game/homestead.ts';
import { stature, type Planted } from '../game/grove.ts';
import { TREE_KINDS, TREES, Woods, type Pile, type Tree } from '../game/woods.ts';
import type { Ground } from '../world/terrain.ts';
import { Copies, Part } from './craft.ts';
import type { Forest } from './forest.ts';
import { Kit, type Finish } from './kit.ts';

const DARK: Finish = { stuff: 'wood', tone: 0.32 };
const EARTH: Finish = { stuff: 'earth' };
const CUT: Finish = { stuff: 'wood', tone: 1 };

/** A log lying along x, with pale ends. */
export function log(k: Kit, long: number, r: number, tone = 0.32): void {
  const h = long / 2;
  k.turn('z', -Math.PI / 2, () => {
    k.lathe([[r * 1.04, -h], [r, 0], [r * 0.97, h]], 9, { stuff: 'wood', tone });
    k.lathe([[r * 0.97, h], [0.001, h]], 9, CUT, { sharp: true });
    k.lathe([[0.001, -h], [r * 1.04, -h]], 9, CUT, { sharp: true });
  });
}

function stump(): Kit {
  const k = new Kit();
  k.lathe([[0.62, -0.35], [0.47, 0.02], [0.41, 0.25], [0.4, 0.52]], 11, DARK);
  // The cut slopes a little, as axes leave it.
  k.turn('z', 0.1, () => k.lathe([[0.4, 0.52], [0.2, 0.56], [0.001, 0.53]], 11, CUT));
  for (let i = 0; i < 4; i++) k.turn('y', i * 1.6 + 0.4, () => k.beam([0.3, 0.12, 0], [0.86, -0.12, 0.1], 0.17, 0.15, DARK));
  return k;
}

const GREEN: Finish = { stuff: 'cane' };
/** What is left of a clump of bamboo. */
function stubs(): Kit {
  const k = new Kit();
  for (let i = 0; i < 15; i++) {
    const r = 0.62 * Math.sqrt((i + 0.5) / 15);
    const a = i * 2.39996;
    k.move(Math.cos(a) * r, 0, Math.sin(a) * r, () => k.lathe([[0.05, -0.1], [0.05, 0.1 + (i % 4) * 0.045], [0.03, 0.1 + (i % 4) * 0.045]], 6, GREEN));
  }
  return k;
}

/** Cut canes, tied together. */
function bundle(): Kit {
  const k = new Kit();
  const rng = makeRng(29);
  for (const [z, y] of [[-0.12, 0.06], [0, 0.06], [0.12, 0.06], [-0.06, 0.16], [0.06, 0.16], [0, 0.26]] as const) {
    k.move((rng() - 0.5) * 0.3, y, z, () => k.turn('z', -Math.PI / 2, () => k.lathe([[0.052, -1.1], [0.05, 0], [0.04, 1.1]], 7, GREEN)));
  }
  for (const x of [-0.5, 0.5]) k.move(x, 0.14, 0, () => k.turn('z', Math.PI / 2, () => k.lathe([[0.2, -0.03], [0.215, 0], [0.2, 0.03]], 9, { stuff: 'rope' })));
  return k;
}

/** Long fibre, folded and laid down. */
function hank(): Kit {
  const k = new Kit();
  for (let i = 0; i < 5; i++) k.move(0, 0.05 + (i > 2 ? 0.09 : 0), (i > 2 ? i - 3.5 : i - 1) * 0.15, () => k.turn('z', -Math.PI / 2, () => k.lathe([[0.03, -0.62], [0.075, -0.45], [0.06, 0], [0.075, 0.45], [0.03, 0.62]], 7, { stuff: 'rope' })));
  return k;
}

/** Earth drawn up round a young tree. */
function mound(): Kit {
  const k = new Kit();
  const rng = makeRng(5);
  k.lathe([[0.5, -0.1], [0.38, 0.01], [0.27, 0.06], [0.14, 0.1], [0.001, 0.09]], 15, EARTH);
  for (let i = 0; i < 16; i++) {
    const a = i * 0.7 + rng() * 0.3;
    const r = 0.16 + rng() * 0.28;
    const s = 0.02 + rng() * 0.03;
    k.move(Math.cos(a) * r, 0.085 - r * 0.17, Math.sin(a) * r, () => k.lathe([[0.001, -s], [s * 1.3, 0], [s * 0.8, s * 0.8], [0.001, s]], 5, EARTH));
  }
  return k;
}

/** Four logs in a heap, as long as a tall person's stride. */
export function heap(): Kit {
  const k = new Kit();
  const rng = makeRng(17);
  for (const [z, y] of [[-0.3, 0.13], [0, 0.13], [0.3, 0.13], [-0.14, 0.36], [0.16, 0.35]] as const) {
    k.move((rng() - 0.5) * 0.16, y, z, () => k.turn('y', (rng() - 0.5) * 0.12, () => log(k, 1.7, 0.135, 0.28 + rng() * 0.12)));
  }
  return k;
}

/** The axe: its handle stands on y, and the edge looks along +x. */
export function axe(k: Kit): void {
  k.beam([0, 0, 0], [0.015, 0.42, 0], 0.028, 0.04, { stuff: 'wood', tone: 0.85 });
  k.beam([0.015, 0.42, 0], [0, 0.78, 0], 0.028, 0.036, { stuff: 'wood', tone: 0.85 });
  const V = THREE.Vector3;
  const iron: Finish = { stuff: 'iron', tone: 1 };
  k.box(-0.01, 0.725, 0, 0.09, 0.085, 0.05, iron);
  // The blade spreads and thins towards its edge.
  const s = [new V(0.03, 0.69, 0.022), new V(0.17, 0.645, 0.002), new V(0.18, 0.79, 0.002), new V(0.03, 0.765, 0.022)];
  k.face(s, iron);
  k.face(s.map((p) => new V(p.x, p.y, -p.z)).reverse(), iron);
  k.face([s[3]!, s[2]!, new V(0.18, 0.79, -0.002), new V(0.03, 0.765, -0.022)], iron);
  k.face([new V(0.03, 0.69, -0.022), new V(0.17, 0.645, -0.002), s[1]!, s[0]!], iron);
}

/** A stout post with a peg and a hook, for twisting rope on. */
export function ropePost(k: Kit): void {
  k.beam([0, -0.4, 0], [0, 1.32, 0], 0.15, 0.15, { stuff: 'wood', tone: 0.45 });
  k.beam([-0.16, 1.12, 0], [0.24, 1.12, 0], 0.045, 0.045, { stuff: 'wood', tone: 0.8 });
  k.move(0, 1.2, 0, () => k.lathe([[0.108, -0.035], [0.122, 0], [0.108, 0.035]], 8, { stuff: 'iron' }));
  for (let i = 0; i < 5; i++) k.move(0, 0.72 + i * 0.036, 0, () => k.turn('y', i, () => k.lathe([[0.1, 0], [0.125, 0.018], [0.1, 0.036]], 9, { stuff: 'rope' })));
  k.beam([0.12, 0.74, 0.02], [0.17, 0.2, 0.05], 0.028, 0.028, { stuff: 'rope' });
}

/** Stumps, heaps of logs, and the axe in your hand. */
export class WoodsModel {
  readonly group = new THREE.Group();
  readonly shadows = new THREE.Group();
  private readonly stumps = new Copies(stump(), 'stumps', 400);
  private readonly mounds = new Copies(mound(), 'mounds', 210);
  private readonly heaps = new Copies(heap(), 'logs', 80);
  private readonly stubs = new Copies(stubs(), 'bamboo stubs', 120);
  private readonly canes = new Copies(bundle(), 'canes', 60);
  private readonly fibre = new Copies(hank(), 'fibre', 40);
  private sownAt = -1;
  private since = 0;
  private held = '';
  private readonly inBlock: Part;
  private readonly inHand: Part;
  private readonly ground: Ground;
  private readonly forest: Forest;
  private seen = 0;
  private raised = 0;
  private swing = 0;
  private tipped: Tree[] = [];
  private eye = new THREE.Vector3(1e9, 0, 0);

  constructor(ground: Ground, forest: Forest) {
    this.ground = ground;
    this.forest = forest;
    const k = new Kit();
    axe(k);
    this.inBlock = new Part(k, 'axe in the block');
    const h = new Kit();
    axe(h);
    this.inHand = new Part(h, 'axe in the hand');
    this.inHand.mesh.frustumCulled = false;
    const beach = new Kit();
    const y = ground.height(BLOCK.x, BLOCK.z);
    beach.move(BLOCK.x, y, BLOCK.z, () => {
      beach.lathe([[0.36, -0.3], [0.33, 0.1], [0.32, 0.52]], 13, DARK);
      beach.lathe([[0.32, 0.52], [0.001, 0.53]], 13, CUT);
      beach.move(0.95, 0.12, 0.35, () => beach.turn('y', 0.8, () => log(beach, 0.6, 0.13)));
      beach.move(0.75, 0.12, 0.72, () => beach.turn('y', 0.3, () => log(beach, 0.6, 0.12)));
    });
    beach.move(BLOCK.post.x, ground.height(BLOCK.post.x, BLOCK.post.z), BLOCK.post.z, () => beach.turn('y', 0.5, () => ropePost(beach)));
    const place = new Part(beach, 'chopping block');
    place.put(new THREE.Matrix4());
    // Its edge is in the wood and its handle points up and away.
    this.inBlock.put(new THREE.Matrix4().makeTranslation(BLOCK.x, y + 0.5, BLOCK.z)
      .multiply(new THREE.Matrix4().makeRotationY(-0.5)).multiply(new THREE.Matrix4().makeRotationZ(-2.25))
      .multiply(new THREE.Matrix4().makeScale(1.12, 1.12, 1.12)).multiply(new THREE.Matrix4().makeTranslation(-0.165, -0.72, 0)));
    this.group.add(this.mounds.mesh, this.stubs.mesh, this.canes.mesh, this.fibre.mesh, this.stumps.mesh, this.heaps.mesh, place.mesh, this.inBlock.mesh, this.inHand.mesh);
    this.shadows.add(this.canes.shadow, this.fibre.shadow, this.stumps.shadow, this.heaps.shadow, place.shadow, this.inBlock.shadow);
  }

  update(dt: number, home: Homestead, camera: THREE.Camera): void {
    const { woods } = home;
    if (home.axe && this.inBlock.mesh.visible) this.inBlock.put(null);
    // Falling trees lean over a little further every frame.
    const tipping = woods.falling.map((f) => f.tree);
    for (const f of woods.falling) {
      const how = { tip: Woods.lean(f), towards: f.angle };
      this.forest.stand(f.tree.kind, f.tree.x, f.tree.z, how);
      if ((f.tree.vine || TREES[f.tree.kind].fruit) && !woods.bare.has(f.tree.id)) this.forest.drape(f.tree.kind, f.tree.x, f.tree.z, f.tree.size, how);
    }
    if (this.seen !== woods.changes || this.tipped.length !== tipping.length) {
      this.sort(woods, new Set(tipping));
      this.seen = woods.changes;
      this.eye.set(1e9, 0, 0);
    }
    this.tipped = tipping;
    if (Math.hypot(camera.position.x - this.eye.x, camera.position.z - this.eye.z) > 25) {
      this.eye.copy(camera.position);
      this.gather(woods);
    }
    this.nursery(dt, home);
    this.hold(dt, home, camera);
  }

  /** Planted trees, and the seedling that would go in where you look. */
  private nursery(dt: number, home: Homestead): void {
    const { grove, woods, planting: p } = home;
    const held = p && p.why === null ? `${p.kind} ${p.x.toFixed(2)} ${p.z.toFixed(2)}` : '';
    const falling = new Map(woods.falling.filter((f) => f.tree.planted).map((f) => [f.tree.id, f]));
    this.since += dt;
    // They grow too slowly to look at more often.
    if (this.sownAt === grove.changes + woods.changes && this.held === held && !falling.size && this.since < 3) return;
    [this.sownAt, this.held, this.since] = [grove.changes + woods.changes, held, 0];
    const up = grove.trees.filter((t) => t.grown < 1 || (woods.trees.has(t.id) && (falling.has(t.id) || !woods.felled.has(t.id))));
    const shown = (t: Planted): { x: number; y: number; z: number; size: number; fruit: boolean; tip?: { tip: number; towards: number } } => {
      const timber = woods.trees.get(t.id);
      const f = falling.get(t.id);
      return { x: t.x, y: t.y, z: t.z, size: t.size * stature(t.grown), fruit: !!timber && (woods.fruit(timber) !== null || (!!f && !woods.bare.has(t.id))), ...(f && { tip: { tip: Woods.lean(f), towards: f.angle } }) };
    };
    const y = held ? this.ground.height(p!.x, p!.z) : 0;
    for (const kind of TREE_KINDS) {
      const list = up.filter((t) => t.kind === kind).map(shown);
      if (held && p!.kind === kind) list.push({ x: p!.x, y: y + 0.12, z: p!.z, size: stature(0), fruit: false });
      this.forest.sow(kind, list);
    }
    // The earth settles while the tree grows.
    this.mounds.place(up.filter((t) => t.grown < 0.6).map((t) => new THREE.Matrix4().makeRotationY(t.x).scale(new THREE.Vector3(1, 1 - t.grown, 1)).setPosition(t.x, t.y, t.z)));
  }

  /** What each tree looked like when it was last drawn: standing, and with a vine. */
  private readonly drawn = new Map<number, number>();

  /** Shows every tree as it is now. */
  private sort(woods: Woods, falling: ReadonlySet<Tree>): void {
    for (const t of woods.gone) {
      if (this.drawn.get(t.id) === -1) continue;
      this.drawn.set(t.id, -1);
      this.forest.stand(t.kind, t.x, t.z, false);
      this.forest.drape(t.kind, t.x, t.z, 0, false);
    }
    for (const t of woods.trees.values()) {
      const now = falling.has(t) ? 4 : (woods.stands(t) ? 1 : 0) + (woods.hangs(t) || woods.fruit(t) ? 2 : 0);
      if ((this.drawn.get(t.id) ?? 1) === now) continue;
      this.drawn.set(t.id, now);
      if (now === 4) continue;
      this.forest.stand(t.kind, t.x, t.z, (now & 1) === 1);
      if (t.vine || TREES[t.kind].fruit) this.forest.drape(t.kind, t.x, t.z, t.size, (now & 2) === 2);
    }
  }

  private gather(woods: Woods): void {
    const near = <T extends { x: number; z: number }>(list: Iterable<T>, room: number): T[] =>
      [...list].map((t) => ({ t, d: Math.hypot(t.x - this.eye.x, t.z - this.eye.z) }))
        .filter((e) => e.d < 220).sort((a, b) => a.d - b.d).slice(0, room).map((e) => e.t);
    const down = [...woods.felled.keys()].map((id) => woods.trees.get(id)!)
      .filter((t) => !t.planted && !woods.covered(t.x, t.z));
    this.stubs.place(near(down.filter((t) => t.kind === 'bamboo'), 120).map((t) => new THREE.Matrix4().makeRotationY(t.x).scale(new THREE.Vector3(t.size, 1, t.size)).setPosition(t.x, t.y, t.z)));
    this.stumps.place(near(down.filter((t) => t.kind !== 'bamboo'), 400).map((t) => {
      const s = t.size * (t.kind === 'oak' ? 1.12 : t.kind === 'mango' ? 1 : t.kind === 'pine' ? 0.68 : t.kind === 'banana' ? 0.4 : 0.46);
      return new THREE.Matrix4().makeRotationY(t.x).scale(new THREE.Vector3(s, 0.75 + s * 0.3, s)).setPosition(t.x, t.y + 0.08, t.z);
    }));
    this.heaps.place(near(woods.piles.filter((p) => !p.of), 80).map((p) => this.lie(p)));
    this.canes.place(near(woods.piles.filter((p) => p.of === 'cane'), 60).map((p) => this.lie(p)));
    this.fibre.place(near(woods.piles.filter((p) => p.of === 'vine'), 40).map((p) => this.lie(p)));
  }

  /** Logs lie along the slope. */
  private lie(p: Pile): THREE.Matrix4 {
    const h = (dx: number, dz: number): number => this.ground.height(p.x + dx, p.z + dz);
    const up = new THREE.Vector3(h(-0.7, 0) - h(0.7, 0), 1.4, h(0, -0.7) - h(0, 0.7)).normalize();
    const tilt = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    const m = new THREE.Matrix4().makeRotationFromQuaternion(tilt).multiply(new THREE.Matrix4().makeRotationY(p.turn));
    return m.scale(new THREE.Vector3(1, 1, 1).multiplyScalar(1.1 + p.logs * 0.05)).setPosition(p.x, h(0, 0), p.z);
  }

  /** The axe comes up while you chop and goes away when you stop. */
  private hold(dt: number, home: Homestead, camera: THREE.Camera): void {
    const chopping = home.busy?.with === 'axe';
    this.raised += (Number(chopping) - this.raised) * Math.min(1, dt * 9);
    if (chopping) this.swing = home.busy!.phase;
    if (this.raised < 0.02) return this.inHand.put(null);
    // Back slowly, then down fast into the wood, which is where the beat ends.
    const p = this.swing;
    const back = p < 0.68 ? Math.sin((p / 0.68) * Math.PI * 0.5) : 1 - ((p - 0.68) / 0.32) ** 2;
    const m = new THREE.Matrix4().makeTranslation(0.34 - back * 0.02, -0.52 - (1 - this.raised) * 0.6 + back * 0.17, -0.62 + back * 0.12)
      .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-0.35 + back * 0.55, 0.35 + Math.PI * 0.86, -0.62 + back * 1.15, 'YXZ')));
    this.inHand.put(m.premultiply(camera.matrixWorld));
  }
}
