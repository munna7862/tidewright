import * as THREE from 'three';
import { clamp, lerp, smoothstep, wrapAngle } from '../core/math.ts';
import { Ears, type Heard } from '../audio/ears.ts';
import type { Sound } from '../audio/sound.ts';
import { Life } from '../gfx/life.ts';
import { Engine } from '../gfx/engine.ts';
import { G } from '../gfx/globals.ts';
import { makeLandmarks } from '../gfx/landmarks.ts';
import { CrewModel } from '../gfx/crewModel.ts';
import { RodModel } from '../gfx/rodModel.ts';
import { FarmModel } from '../gfx/farmModel.ts';
import { HomeModel } from '../gfx/homeModel.ts';
import { LightModel } from '../gfx/lightModel.ts';
import { BoatModel } from '../gfx/boatModel.ts';
import { CycleModel } from '../gfx/cycleModel.ts';
import { GuestsModel } from '../gfx/guestsModel.ts';
import { WreckModel } from '../gfx/wreckModel.ts';
import { GUESTS, Guests, newGuests, reachOf } from './guests.ts';
import { choose, type Room } from './lights.ts';
import { type Friend, isGuest, Minds, nameOf, type World } from './minds.ts';
import type { Food } from './farm.ts';
import { below, LampModel } from '../gfx/lampModel.ts';
import { LIGHTS } from '../gfx/globals.ts';
import { DIRS, Fest, newFest, type Reveller } from './fest.ts';
import { beatsOf, noteAt, TUNES, under } from './tunes.ts';
import { FEAST } from './voices.ts';
import { FestModel } from '../gfx/festModel.ts';
import { HeartModel } from '../gfx/heartModel.ts';
import { newWreck, Wreck } from './wreck.ts';
import { DialModel } from '../gfx/dialModel.ts';
import { LockModel } from '../gfx/lockModel.ts';
import { LANTERN, MillModel } from '../gfx/millModel.ts';
import { WoodsModel } from '../gfx/woodsModel.ts';
import { BENCH, LOCK, LIGHT, MILL, PASTURES, place, PLACES } from '../world/layout.ts';
import { Solids } from '../world/scatter.ts';
import { Ground, type Terrain } from '../world/terrain.ts';
import { freshWaterAt, toStream } from '../world/waterways.ts';
import { DAY_SECONDS, heavens } from './clock.ts';
import type { Cry } from './farm.ts';
import { Cycle, PERCH, SADDLE, type Road } from './cycle.ts';
import type { Noise } from './woods.ts';
import { BITS, Hall } from './halls.ts';
import { comforts, type Berth, HOUSE, outward, plan, roofed, within } from './homes.ts';
import { Nap } from './nap.ts';
import { BENCH_YAW, Dusk, type Sitting, SITS } from './dusk.ts';
import type { Angler, Noise as Plash, Pools } from './angling.ts';
import { blockSolids, Homestead } from './homestead.ts';
import { Flock } from './flock.ts';
import { Wild, type Land } from './wild.ts';
import { Herd } from '../gfx/beastModel.ts';
import { Input } from './input.ts';
import type { Waters } from './boat.ts';
import { aboard, ADRIFT, canalWater, lockSolids, walkAlong } from './lock.ts';
import { insideTower, lightSolids } from './light.ts';
import { goRound, insideMill, millSolids } from './mill.ts';
import { Crew, NAMES, newCrew, type Who } from './crew.ts';
import { EYE, type Footing, type Player } from './player.ts';
import { Pacer, type Quality } from './quality.ts';
import { storeSave, type Save } from './save.ts';
import { Mood } from './weather.ts';
import { pickDeed, Story, type Deed, type Told } from './story.ts';

/** Which way the clouds sail. */
const DRIFT = { x: 0.6, z: -0.8 } as const;

/** What the game tells the page to show. */
export interface Watcher {
  offer(label: string | null, mute?: boolean): void;
  say(text: string, good?: boolean): void;
  arrive(name: string): void;
  /** What you have gathered, while that matters. */
  tally(text: string | null): void;
  /** The eyes close, or open again. */
  blink(shut: boolean): void;
}

const STILL = { forward: 0, side: 0, run: false, jump: false } as const;

const LINE_NOISES: ReadonlySet<string> = new Set<Plash>(['plop', 'reel', 'snap']);
const WOOD_NOISES: ReadonlySet<string> = new Set<Noise>(['chop', 'creak', 'crash', 'rip', 'twist', 'knock']);

export class Game {
  readonly engine: Engine;
  readonly ground: Ground;
  readonly input: Input;
  readonly crew: Crew;
  readonly crewModel: CrewModel;
  readonly cycle: Cycle;
  private readonly cycleModel = new CycleModel();
  private readonly lampModel = new LampModel();
  private sinceRide = 0;
  readonly wreck: Wreck;
  readonly guests: Guests;
  readonly minds: Minds;
  readonly fest: Fest;
  readonly festModel = new FestModel();
  readonly dusk = new Dusk();
  private readonly heartModel: HeartModel;
  /** Called after every step, for whatever on the page moves with the picture. */
  drawn: () => void = () => {};
  readonly wreckModel: WreckModel;
  readonly guestsModel = new GuestsModel();
  /** A game begun just now: news waits until you have looked about. */
  private readonly fresh: boolean;
  readonly solids: Solids;
  readonly story: Story;
  readonly homestead: Homestead;
  readonly woodsModel: WoodsModel;
  readonly homeModel: HomeModel;
  readonly farmModel: FarmModel;
  readonly rodModel = new RodModel();
  /** Seconds until the last words have been read. */
  private reading = 0;
  /** Where the eyes come from when you become the other one, and how far along they are. */
  private flight: { x: number; y: number; z: number; yaw: number; pitch: number; t: number } | null = null;
  /** The hour has leapt: the sky is painted whole for one frame, or clouds from before would hang in it for a second. */
  private jumped = false;
  /** You are asleep, or nearly. */
  private nap: Nap | null = null;
  /** Who lies in which bed, while the picture shows it. */
  private abed: { bed: Berth; who: readonly Who[] } | null = null;
  readonly millModel: MillModel;
  readonly lightModel: LightModel;
  readonly lockModel: LockModel;
  /** One for every boat of the story, in the same order. */
  private readonly boatModels: BoatModel[] = [];
  readonly dialModel: DialModel;
  private waters!: Waters;
  private seated = false;
  /** What you keep hold of for as long as the key is down. */
  private grip: string | null = null;
  /** What this press of the key was for. It does not go over to the next thing by itself. */
  private press: string | null = null;
  /** Seconds since the hands were last at work. Right after that, E is not for talking. */
  private sinceWork = 9;
  /** What Q does just now, if what you look at has a say in it. */
  turning: (() => void) | null = null;
  /** What a button for Q says. */
  turnsTo = 'Other kind';
  readonly flocks: Flock[];
  readonly life: Life;
  readonly wild: Wild;
  private readonly land: Land;
  private readonly herds = [new Herd('deer', 8), new Herd('rabbit', 8)];
  mood: Mood;
  readonly ears: Ears;
  /** Null until the player has pressed something, as browsers ask. */
  sound: Sound | null = null;
  private heard: Heard | null = null;
  private sinceHeard = 0;
  watcher: Watcher | null = null;
  /** Hours since midnight before the first day. You land in the morning. */
  hours = 8.4;
  /** Seconds of play; waves, wind and stars run on it. */
  time = 0;
  /** How fast the sun moves; 0 stops it. */
  clockRate = 1;
  /** How strongly lightning lights the land; 0 for people who asked for less movement. */
  flashes = 1;
  /** True while a menu or the journal is open: the world waits. */
  paused = true;
  /** Off when the page only shows fixed views, or when you have asked to begin again. */
  keeping = true;
  readonly pacer = new Pacer();
  private last = 0;
  private sinceSave = 0;
  private readonly canvas: HTMLCanvasElement;

  constructor(canvas: HTMLCanvasElement, terrain: Terrain, quality: Quality, save: Save | null) {
    this.canvas = canvas;
    this.fresh = !save;
    this.ground = new Ground(terrain);
    this.engine = new Engine(canvas, this.ground, quality);
    this.input = new Input(canvas);
    this.solids = new Solids(this.engine.plants.solids);
    this.story = new Story(save, PLACES.flatMap((p) => (p.stream && !terrain.streams.some((s) => s.id === p.stream) ? [p.stream] : [])));
    this.kept = save?.kept ?? [];
    this.homestead = new Homestead(this.engine.plants, this.solids, save?.homestead, quality.forest);
    this.homestead.survey((x, z) => this.ground.height(x, z), (x, z) => this.ground.mask(x, z, 0), (x, z) => toStream(this.ground, x, z));
    this.homestead.waters(terrain.streams.map((s) => s.id), !save);
    blockSolids(this.solids, (x, z) => this.ground.height(x, z));
    this.woodsModel = new WoodsModel(this.ground, this.engine.forest);
    this.homeModel = new HomeModel(this.ground);
    this.farmModel = new FarmModel(this.ground);
    this.millModel = new MillModel(this.ground);
    this.lightModel = new LightModel(this.ground);
    const marks = makeLandmarks(this.ground, this.solids);
    this.engine.built.add(this.millModel.group, this.lightModel.group, marks.group);
    this.engine.builtShadows.add(this.millModel.shadows, this.lightModel.shadows, marks.shadows);
    millSolids(this.solids);
    lightSolids(this.solids);
    lockSolids(this.solids, this.story.lock);
    this.lockModel = new LockModel((x, z) => this.ground.height(x, z));
    this.dialModel = new DialModel(this.ground, this.solids);
    this.engine.built.add(this.lockModel.group, this.dialModel.group);
    this.engine.builtShadows.add(this.lockModel.shadows, this.dialModel.shadows);
    this.engine.water.addSheet(this.lockModel.water);
    // Beams are light in the air, so they come after everything else.
    const land = {
      height: (x: number, z: number) => this.ground.height(x, z),
      slope: (x: number, z: number) => this.ground.slope(x, z, 2),
      push: (x: number, z: number, y: number, r: number) => this.solids.push(x, z, y, r),
    };
    this.flocks = PASTURES.map((p, i) => new Flock(p, p.count, land, i));
    this.land = {
      ...land,
      free: (x, z) => this.ground.height(x, z) > 3 && land.slope(x, z) < 0.6 && toStream(this.ground, x, z) > 0.8 && freshWaterAt(this.ground, x, z, 0) < this.ground.height(x, z) && !this.homestead.all.some((h) => within(h, x, z, 1.5)),
    };
    this.wild = new Wild(this.land);
    for (const h of this.herds) {
      this.engine.built.add(h.mesh);
      this.engine.builtShadows.add(h.shadow);
    }
    this.life = new Life(this.flocks, Math.min(1.5, quality.grass + 0.2));
    this.engine.built.add(this.life.group, this.woodsModel.group);
    this.engine.builtShadows.add(this.life.shadows, this.woodsModel.shadows);
    this.engine.built.add(this.rodModel.group);
    this.engine.builtShadows.add(this.rodModel.shadows);
    this.engine.built.add(this.homeModel.group, this.farmModel.group);
    this.engine.builtShadows.add(this.homeModel.shadows, this.farmModel.shadows);
    this.engine.water.scene.add(this.life.sparks, this.homeModel.airs, this.lampModel.airs);
    this.engine.built.add(this.lampModel.group);
    this.engine.builtShadows.add(this.lampModel.shadows);
    this.engine.post.beams = this.lightModel.beams;

    const start = place('landing');
    // The barge has to float at the right height before anyone is set down on it.
    this.story.lock.sea = heavens(save?.hours ?? this.hours).sea;
    this.homestead.afloat = (kind) => this.story.boats.filter((b) => b.state.kind === kind).length;
    this.homestead.farm.mill = () => this.story.mill.state.mended && this.story.mill.speed > 0.05;
    this.homestead.farm.meadow = {
      height: (x, z, y) => Math.max(this.lay(x, z), this.solids.floor(x, z, y)), push: (x, z, y, r) => this.solids.push(x, z, y, r),
      wet: (x, z) => this.waterAt(x, z) > this.ground.height(x, z) + 0.05,
    };
    const world: Footing = {
      height: (x, z, y) => Math.max(this.lay(x, z), this.solids.floor(x, z, y)),
      made: (x, z, y) => this.solids.floor(x, z, y) > this.lay(x, z),
      water: (x, z) => this.waterAt(x, z),
      // Walls come last, so that no animal can push anybody through one.
      push: (x, z, y, radius) => this.solids.push(...this.homestead.farm.push(x, z, y, radius), y, radius),
    };
    this.wreck = new Wreck(save?.wreck ?? newWreck(), (x, z) => this.ground.height(x, z), this.homestead);
    this.solids.shape(this.wreck.shape());
    this.guests = new Guests(world, this.homestead, this.wreck, save?.guests ?? newGuests());
    this.solids.shape(this.guests.shape());
    this.fest = new Fest(save?.fest ?? newFest(), (x, z) => this.ground.height(x, z), this.homestead);
    this.solids.shape(this.fest.shape());
    this.heartModel = new HeartModel({ x: BENCH.x, y: this.ground.height(BENCH.x, BENCH.z), z: BENCH.z, yaw: BENCH_YAW });
    this.engine.built.add(this.heartModel.group);
    this.engine.builtShadows.add(this.heartModel.shadows);
    for (const s of [-0.5, 0.5]) this.solids.add(BENCH.x - BENCH.look.z * s, BENCH.z + BENCH.look.x * s, 0.34, this.ground.height(BENCH.x, BENCH.z) + 3);
    this.engine.built.add(this.festModel.group);
    this.engine.builtShadows.add(this.festModel.shadows);
    this.engine.water.scene.add(this.festModel.airs);
    this.guests.revel = (who) => this.fest.part(who);
    this.guests.arriving = (i, you) => this.fest.arrival(i, you, world);
    this.homestead.wet = (x, z) => this.waterAt(x, z);
    this.homestead.chamber = (x, y, z) => this.chamber(x, y, z);
    this.homestead.solid = (a, b) => insideMill(a.x, a.z) !== insideMill(b.x, b.z) || insideTower(a.x, a.y, a.z) !== insideTower(b.x, b.y, b.z);
    this.homestead.barred = (x, z) => (canalWater(this.story.lock, x, z) > -Infinity || aboard(this.story.lock, x, z) ? 'Nothing may stand on the canal' : null);
    this.homestead.kindle();
    this.wreckModel = new WreckModel(this.wreck);
    this.engine.built.add(this.wreckModel.group, this.guestsModel.group);
    this.engine.builtShadows.add(this.wreckModel.shadows, this.guestsModel.shadows);
    this.engine.water.scene.add(this.wreckModel.airs);
    this.crew = new Crew(world, this.homestead, { x: save?.x ?? start.x, z: save?.z ?? start.z, yaw: save?.yaw ?? 0.62, ...(save?.y ? { y: save.y } : {}) }, save?.crew ?? newCrew());
    this.crew.round = (a, b) => this.wreck.way(a, b);
    this.crew.revel = (who) => this.fest.part(who) ?? this.dusk.part(who);
    this.guests.sits = (who) => this.dusk.part(who);
    this.crew.arrive = (you) => this.fest.arrival(3, you, world);
    this.minds = new Minds(this.mindful(), save ? save.minds : { memories: [], lost: [], friends: {} });
    this.minds.needs = (who) => this.guests.needs(who);
    this.guests.runs = (id) => this.story.runs(id);
    this.guests.minds = this.minds;
    this.crew.talk = () => this.minds.open(this.crew.mate.who);
    const road: Road = {
      ...world,
      worn: (x, z) => Math.max(this.ground.mask(x, z, 0), this.solids.floor(x, z, 99) > this.ground.height(x, z) ? 1 : 0),
      closed: (x, z) => insideMill(x, z) || insideTower(x, this.ground.height(x, z) + 0.5, z) || aboard(this.story.lock, x, z) || this.wreck.inside(x, z) || [...this.homestead.homes, ...this.homestead.halls].some((h) => h.built > 0 && within(h, x, z, 0.15)),
    };
    this.cycle = new Cycle(road, save?.cycle);
    this.engine.built.add(this.cycleModel.group);
    this.engine.builtShadows.add(this.cycleModel.shadows);
    this.crewModel = new CrewModel();
    this.engine.built.add(this.crewModel.group);
    this.engine.builtShadows.add(this.crewModel.shadows);
    if (save) this.hours = save.hours;
    this.mood = new Mood(this.hours);
    this.waters = {
      sea: this.story.lock.sea,
      water: (x, z) => this.waterAt(x, z),
      ground: (x, z) => this.ground.height(x, z),
      push: (x, z, y, r) => this.solids.push(x, z, y, r),
      wind: { angle: 0, force: 0 },
    };
    this.ears = new Ears(this.ground, this.engine.plants);
    this.ears.indoors = (x, y, z) => this.homestead.homes.some((h) => roofed(h, x, y, z)) || this.homestead.halls.some((h) => h.sheltered(x, y, z));
    this.fit();
    addEventListener('resize', () => this.fit());
  }

  /** Ground the streams leave alone, as it was when they came. */
  private readonly kept: Save['kept'];

  /** The one whose eyes you look through. */
  get player(): Player {
    return this.crew.you.body;
  }

  /** The sea where the land is low, otherwise the tarn or the river. */
  /** The ground under your feet: as it lies, or dug away under the floor of a house. */
  private lay(x: number, z: number): number {
    const floor = this.homestead.dug(x, z);
    return floor === null ? this.ground.height(x, z) : floor - 0.05;
  }

  private waterAt(x: number, z: number): number {
    const y = this.ground.height(x, z);
    const fresh = freshWaterAt(this.ground, x, z, G.uSeaLevel.value);
    const canal = canalWater(this.story.lock, x, z);
    if (canal > -Infinity) return canal;
    const sea = y < 2.5 ? this.engine.water.heightAt(this.ground, x, z, this.time) : -Infinity;
    return Math.max(fresh > y ? fresh : -Infinity, sea);
  }

  private fit(): void {
    this.engine.resize(
      this.canvas.clientWidth, this.canvas.clientHeight, Math.min(devicePixelRatio, 2) * this.pacer.ease,
    );
  }

  snapshot(): Save {
    return {
      version: 1, hours: this.hours, x: this.player.x, y: this.player.y, z: this.player.z, yaw: this.player.yaw,
      carried: this.story.carried, taken: this.story.taken, places: [...this.story.places], mill: this.story.mill.state,
      found: this.story.found, bag: this.story.bag, light: this.story.light.state,
      lock: this.story.lock.state, boat: this.story.boats[0]!.state, fleet: this.story.fleet, dial: this.story.dial.state, beam: this.story.beam,
      homestead: this.homestead.state, crew: this.crew.state, kept: this.kept, cycle: this.cycle.kept, wreck: this.wreck.state, guests: this.guests.state, fest: this.fest.state, ...(this.minds.state ? { minds: this.minds.state } : {}),
    };
  }

  /** Writes the game down. False if this browser will not keep it. */
  store(): boolean {
    return this.keeping && storeSave(this.snapshot());
  }

  start(): void {
    this.last = performance.now();
    const frame = (now: number): void => {
      if (this.engine.lost) return;
      requestAnimationFrame(frame);
      const real = (now - this.last) / 1000;
      this.last = now;
      if (this.pacer.tick(real)) this.fit();
      this.step(this.paused ? 0 : Math.min(real, 0.1));
      this.engine.render(heavens(this.hours), this.jumped);
      this.jumped = false;
    };
    requestAnimationFrame(frame);
  }

  step(dt: number): void {
    this.time += dt;
    this.hours += (dt * 24 * this.clockRate) / DAY_SECONDS + this.dusk.hurry(dt);
    G.uTime.value = this.time;
    this.engine.aim(heavens(this.hours));
    this.weather(dt);
    const wind = G.uWind.value;
    const [dx, dy] = this.input.takeTurn();
    if (!this.paused) {
      if (!this.nap && !this.dusk.sitting) this.player.look(dx, dy);
      if (this.story.boat.state.aboard) this.sail(dt);
      else if (this.cycle.state.riding) this.ride(dt);
      this.drift(dt);
      if (this.dusk.sitting) this.linger(dt);
      else if (this.fest.dance) this.fest.lead(this.player, dt);
      else if (!this.story.boat.state.aboard && !this.cycle.state.riding && !this.nap) {
        this.player.pace = this.hours < this.homestead.farm.fed ? 1.18 : 1;
        this.player.step(dt, this.input.steer());
      }
    } else if (this.story.boat.y === 0) {
      // A loaded game shows her on the tide before you go on.
      for (const b of this.story.boats) b.ride(0, this.seas());
    }
    this.placeCamera();
    const from = Math.atan2(-wind.y, -wind.x);
    if (!this.paused) {
      // Whoever stands on the barge goes where it goes.
      const { lock } = this.story;
      const p = this.player;
      const before = lock.float();
      const riding = p.grounded && aboard(lock, p.x, p.z) && p.y > before.y + 0.3 && p.y < before.y + 1;
      this.story.step(dt, p.x, p.z, wind.z, from, G.uSeaLevel.value);
      if (riding) {
        const now = lock.float();
        const swing = now.turn - before.turn;
        const [rx, rz] = [p.x - before.x, p.z - before.z];
        p.x = now.x + rx * Math.cos(swing) - rz * Math.sin(swing);
        p.z = now.z + rx * Math.sin(swing) + rz * Math.cos(swing);
        p.yaw -= swing;
      } else if (this.grip === 'haul' && lock.state.barge < ADRIFT) {
        // Whoever hauls it walks along with it.
        walkAlong(p, lock.float().x - before.x, (x, z, y) => Math.max(this.lay(x, z), this.solids.floor(x, z, y)),
          (x, z, y, r) => this.solids.push(x, z, y, r), G.uSeaLevel.value);
      }
      if (this.story.lift) {
        p.put(this.story.lift.x, this.story.lift.y, this.story.lift.z);
        this.story.lift = null;
      }
      this.meddle(dt);
      const { boat } = this.story;
      this.evening(dt);
      this.revels(dt);
      if (!this.nap) this.crew.step(dt, { hours: this.hours, water: (x, z) => this.waterAt(x, z), seat: boat.state.aboard ? boat.bench() : this.cycle.state.riding ? this.cycle.perch() : null, cycle: this.cycle.state.riding ? this.cycle.state.yaw : null, waters: this.casting });
      this.wreck.step(dt, this.player, this.time - (this.fresh ? 240 : 0));
      if (this.wreck.opened) this.sound?.chime(false);
      if (!this.nap) this.guests.step(dt, { hours: this.hours, you: this.player, mate: this.crew.mate.body, away: boat.state.aboard || this.cycle.state.riding });
      // What was called through the door is old news once it is open.
      if (this.wreck.opened) this.company.splice(0, Infinity, ...this.company.filter((t) => t.good));
      this.think(dt);
      const words = [...this.wreck.tell.splice(0), ...this.guests.tell.splice(0), ...this.fest.tell.splice(0), ...this.minds.tell.filter((t) => t.at === undefined)];
      this.minds.tell.splice(0, Infinity, ...this.minds.tell.filter((t) => t.at !== undefined));
      if (words.some((t) => t.now)) this.company.splice(0, Infinity, ...this.company.filter((t) => !t.now));
      this.company.push(...words);
      this.angle(dt);
      Object.assign(this.homestead.lights.mended, { mill: this.story.mill.state.mended, light: this.story.light.state.mended });
      this.homestead.step(dt, this.hours, [this.player, this.crew.mate.body], { rain: this.mood.air.rain, night: G.uNight.value });
      for (const n of this.homestead.launched.splice(0)) {
        this.story.launch(n.kind, n.x, n.z, n.turn);
        this.sound?.launch();
      }
      for (const f of this.flocks) f.step(dt, this.player.x, this.player.z);
      this.wild.step(dt, G.uNight.value, [this.player, this.crew.mate.body], this.land);
      this.listen(dt);
    }
    this.millModel.update(this.story.mill, this.story.taken, G.uNight.value);
    this.life.update(this.flocks, this.engine.post.exposure);
    for (const h of this.herds) h.set(this.wild.beasts, this.engine.camera.position);
    this.dialModel.update(this.story.dial);
    this.woodsModel.update(dt, this.homestead, this.engine.camera);
    this.homeModel.update(dt, this.homestead, this.engine, [this.player, this.crew.mate.body, ...this.guests.walkers]);
    this.farmModel.update(dt, this.homestead, this.engine.camera);
    this.fleet();
    this.cycleModel.update(dt, this.cycle, this.engine.camera.position);
    const { boat, boats } = this.story;
    if (this.abed) this.crewModel.sleep(dt, this.abed);
    else this.crewModel.update(dt, this.crew, this.engine.camera.position, this.crew.riding ? { pose: this.cycleModel.pose, bench: PERCH, yaw: 0 } : this.crew.sailing ? { pose: this.boatModels[boats.indexOf(boat)]!.pose, bench: boat.make.bench } : null);
    if (this.aback > 0.25) {
      const at = Dusk.side(1);
      const t = this.dusk.sitting?.t ?? 0;
      this.crewModel.seat(dt, this.crew.you.who, { ...at, y: this.ground.height(at.x, at.z), yaw: BENCH_YAW }, this.dusk.sitting?.with && t > SITS * 0.45 && t < SITS * 0.62 ? 0.7 : 0);
    }
    this.rodModel.update(dt, this.homestead.angling, this.engine.camera, this.crew, this.crewModel);
    this.lockModel.update(this.story.lock, this.story.found, this.time);
    this.lightModel.update(this.story.light, this.story.found, this.engine.post.exposure, this.engine.camera.position);
    this.light();
    this.wreckModel.update(dt, this.engine);
    this.guestsModel.update(dt, this.guests, this.engine.camera.position, this.time > 20 && Math.hypot(this.player.x - this.wreck.at.x, this.player.z - this.wreck.at.z) < 260, (x, z) => this.ground.height(x, z));
    const dear = this.minds.hearts.state.with;
    this.heartModel.update(!dear || dear === this.crew.you.who ? null : isGuest(dear) ? this.guestsModel.figure(dear) : this.crewModel.figures[dear]);
    this.festModel.update(dt, this.fest, this.engine, (who) => (isGuest(who) ? this.guestsModel.figure(who) : this.crewModel.figures[who]));
    this.lanterns(dt);
    this.drawn();
    this.input.endFrame();
    this.sinceSave += dt;
    if (this.sinceSave > 8) {
      this.sinceSave = 0;
      this.store();
    }
  }

  /** What the boat has to reckon with just now. */
  private seas(): Waters {
    const w = this.waters;
    w.sea = G.uSeaLevel.value;
    w.wind.angle = this.mood.angle;
    w.wind.force = this.mood.air.wind;
    w.others = this.story.boats;
    return w;
  }

  /** Lets the boat find her level for a picture. */
  settle(dt: number): void {
    for (const b of this.story.boats) {
      b.fill = b.state.aboard ? 1 : 0;
      b.ride(dt, this.seas());
    }
  }

  /** Draws every boat, and makes a picture of any that is new. */
  private fleet(): void {
    this.story.boats.forEach((b, i) => {
      let m = this.boatModels[i];
      if (!m) {
        m = this.boatModels[i] = new BoatModel(b);
        this.engine.built.add(m.group);
        this.engine.builtShadows.add(m.shadows);
      }
      m.update(b, this.time, i);
    });
    const { state, speed, make } = this.story.boat;
    G.uHull.value.set(state.x, state.z, Math.cos(state.turn), Math.sin(state.turn));
    G.uWake.value = speed;
    G.uAstern.value = make.long / 2;
  }

  /** Nobody is at the tiller of these. */
  private drift(dt: number): void {
    const { boat, boats } = this.story;
    if (!boat.state.aboard) this.seated = false;
    for (const b of boats) if (!b.state.aboard) b.step(dt, STILL, this.seas());
  }

  /** You sit at the tiller, and the boat carries you. */
  private sail(dt: number): void {
    const { boat } = this.story;
    const p = this.player;
    if (!this.seated) {
      // You sit down facing the bow.
      this.seated = true;
      p.yaw = wrapAngle(-boat.state.turn - Math.PI / 2);
      p.pitch = -0.04;
    }
    const before = boat.state.turn;
    boat.step(dt, this.input.steer(), this.seas());
    if (boat.bump > 1.2) this.sound?.knock();
    p.yaw = wrapAngle(p.yaw - wrapAngle(boat.state.turn - before));
    const seat = boat.seat();
    [p.x, p.y, p.z] = [seat.x, seat.y, seat.z];
    p.vx = p.vy = p.vz = 0;
    p.eye = seat.y + boat.make.seat.eye;
    p.grounded = p.swimming = false;
  }

  /** Where the cycle is, for a picture of somebody on it. */
  get cyclePose(): THREE.Matrix4 {
    return this.cycleModel.pose;
  }

  /** You sit on the saddle, and the cycle carries you. */
  private ride(dt: number): void {
    const { cycle, player: p } = this;
    const before = cycle.state.yaw;
    const from = { x: cycle.state.x, z: cycle.state.z };
    cycle.step(dt, this.input.steer());
    p.yaw = wrapAngle(p.yaw + wrapAngle(cycle.state.yaw - before));
    if (cycle.bump > 2.5) this.sound?.knock();
    [p.x, p.y, p.z] = [cycle.state.x, cycle.y, cycle.state.z];
    [p.vx, p.vy, p.vz] = dt > 0 ? [(p.x - from.x) / dt, 0, (p.z - from.z) / dt] : [0, 0, 0];
    p.eye += (p.y + SADDLE.eye - p.eye) * (1 - Math.exp(-14 * dt));
    p.grounded = true;
    p.swimming = false;
    this.sound?.wheels(cycle.rolled, cycle.coasting > 0.1);
  }

  /** Whoever stands near enough to lend a hand. */
  private helper(): string | null {
    const { you, mate, met } = this.crew;
    return met && Math.hypot(mate.body.x - you.body.x, mate.body.z - you.body.z) < 9 ? NAMES[mate.who] : null;
  }

  /** What the wreck and the people from it have to say, one thing after another. */
  private readonly company: Told[] = [];

  /** Onto the cycle, or off it again. */
  private mount(on: boolean): void {
    const { cycle, player: p, homestead } = this;
    cycle.stop();
    cycle.state.riding = on;
    if (on) {
      if (!cycle.state.known) this.story.tell.push({ text: 'Forward pedals and back brakes, left and right steer, and running makes you stand on the pedals. There is a seat behind for two. V whistles for it, wherever you left it.' });
      cycle.state.known = true;
      homestead.pegging = homestead.planting = null;
      homestead.angling.away();
      p.yaw = cycle.state.yaw;
      p.pitch = -0.16;
      [p.x, p.y, p.z] = [cycle.state.x, cycle.y, cycle.state.z];
      return;
    }
    const to = cycle.aside();
    p.put(to.x, to.y, to.z);
  }

  /** A bell while you ride, a whistle when you do not. */
  private whistle(): void {
    const { cycle, player: p, crew } = this;
    const say = (text: string): void => void this.story.tell.push({ text });
    if (cycle.state.riding) return this.sound?.bell();
    if (!cycle.state.known) return say('Nothing comes to your whistle yet. There is an old cycle beside the path at Landing Bay.');
    if (Math.hypot(cycle.state.x - p.x, cycle.state.z - p.z) < 3 && !cycle.shut) return say('The cycle is right here.');
    if (this.story.boat.state.aboard || p.swimming || !p.grounded) return say('Not out here. Whistle for the cycle on dry land.');
    if (!cycle.fetch({ x: p.x, y: p.y, z: p.z, yaw: p.yaw })) return say('There is no room for the cycle here. Try somewhere more open.');
    this.sound?.bell();
    if (!crew.brought()) say('You whistle, and there the cycle stands, as if it had followed you.');
  }

  /** The way out of the boat, if there is one just here. */
  private leave(): Deed {
    const { boat } = this.story;
    const w = this.seas();
    const spot = boat.ashore(w, (x, z) => Math.max(this.ground.height(x, z), this.solids.floor(x, z, 99)));
    return {
      id: 'leave', x: spot?.x ?? 0, y: 0, z: spot?.z ?? 0, near: 0, label: spot ? 'Step ashore' : 'Slip over the side',
      act: () => {
        boat.leave();
        const { x, z, turn } = boat.state;
        // Over the side means clear of the hull, on whichever side there is water.
        const clear = boat.make.wide / 2 + 0.77;
        const over = [1, -1].map((s) => ({ x: x - Math.sin(turn) * clear * s, z: z + Math.cos(turn) * clear * s }))
          .sort((a, b) => this.ground.height(a.x, a.z) - this.ground.height(b.x, b.z))[0]!;
        const to = spot ?? { ...over, y: Math.max(this.ground.height(over.x, over.z), w.sea - 1.2) };
        this.player.put(to.x, to.y, to.z);
      },
    };
  }

  /** Hands the weather to everything that draws it. */
  private weather(dt: number): void {
    const { mood } = this;
    mood.coax = this.story.wantsWind;
    mood.step(dt, this.hours);
    const { air } = mood;
    const [x, z] = [Math.cos(mood.angle), Math.sin(mood.angle)];
    G.uWind.value.set(x, z, air.wind, 0);
    const run = dt * (3 + 9 * air.wind);
    G.uRun.value.x += x * run;
    G.uRun.value.y += z * run;
    // The clouds slide the other way through their pattern. They keep one heading, or far ones would swing round.
    const drift = 0.35 + this.hours * 0.42;
    G.uCloudMove.value.set(-DRIFT.x * drift, -DRIFT.z * drift);
    G.uCloud.value.set(air.cover, air.tall, air.dense, air.cirrus);
    G.uRain.value = air.rain;
    G.uWet.value = mood.wet;
    G.uHaze.value = air.haze;
    G.uMist.value.set(air.mist, 5, 24 + air.rain * 60, smoothstep(0.0022, 0.0045, air.mist + air.rain * 0.004));
    // Eyes used to the dark would be blinded, so a stroke is weaker at night. It never lasts through a pause.
    const flash = this.paused ? 0 : mood.flash * this.flashes * 2.6 * Math.min(1, 0.55 / this.engine.post.exposure);
    G.uFlash.value.set(Math.cos(mood.flashAngle), Math.sin(mood.flashAngle), 0, flash);
    this.engine.gloom = smoothstep(0.45, 0.95, air.cover) * (1 - 0.45 * air.thunder);
  }

  /** The deed in reach, if any. */
  private reach(): Deed | null {
    const { boat } = this.story;
    const { angling: rod } = this.homestead;
    if (this.fest.dance) return { id: 'fest-stop', x: 0, y: 0, z: 0, near: 0, label: 'Stop dancing', act: () => this.fest.stop() };
    if (this.dusk.sitting) return { id: 'rise', x: 0, y: 0, z: 0, near: 0, label: 'Stand up', act: () => (this.dusk.sitting && this.dusk.sitting.t > 0.6 ? this.dusk.stop() : undefined) };
    if (boat.state.aboard && rod.busy) return rod.deed(this.angler, this.pools());
    if (boat.state.aboard && rod.out && Math.abs(boat.speed) < 1.2) {
      // The shore you look at comes before the water beside it.
      const out = this.leave();
      const { x, z, yaw } = this.player;
      const ashore = out.label === 'Step ashore' && Math.abs(wrapAngle(Math.atan2(x - out.x, z - out.z) - yaw)) < 0.8;
      return ashore ? out : rod.deed(this.angler, this.pools()) ?? out;
    }
    if (boat.state.aboard) {
      const deed = Math.abs(boat.speed) < 2.6 ? this.leave() : null;
      return deed && (deed.label === 'Step ashore' || Math.abs(boat.speed) < 0.25) ? deed : null;
    }
    const { cycle } = this;
    if (cycle.state.riding) return Math.abs(cycle.speed) < 3 && this.sinceRide > 0.5 ? { id: 'off', x: 0, y: 0, z: 0, near: 0, label: 'Get off the cycle', act: () => this.mount(false) } : null;
    const eye = this.engine.camera.position;
    const look = new THREE.Vector3(0, 0, -1).applyQuaternion(this.engine.camera.quaternion);
    if (this.homestead.drawing) return this.homestead.drawDeed;
    if (this.homestead.pegging) return this.homestead.pegDeed;
    if (this.homestead.planting) return this.homestead.seedDeed;
    if (this.homestead.lights.placing) return this.homestead.lights.deed;
    const { x, z } = this.player;
    if (rod.busy) return rod.deed(this.angler, this.pools());
    const { mate } = this.crew;
    const two = this.crew.met && this.crew.order === 'along' && Math.hypot(mate.body.x - x, mate.body.z - z) < 8;
    // Faint, so that whoever or whatever you look at beside it comes first.
    const saddle: Deed = { id: 'cycle', x: cycle.state.x, y: cycle.y + 0.8, z: cycle.state.z, near: 2.4, aim: 0.7, faint: true, label: two ? `Ride the cycle with ${NAMES[mate.who]}` : 'Ride the cycle', act: () => this.mount(true) };
    const here = pickDeed([...(this.player.swimming || Math.hypot(cycle.state.x - x, cycle.state.z - z) > 2.5 || !(cycle.shut || cycle.open(this.player, cycle.state, this.player.y)) ? [] : [saddle]), ...this.story.deeds(), ...this.homestead.deeds(x, z, this.player.y), ...this.wreck.deeds(this.player, this.helper()), ...this.dusk.deeds(this.hours, this.fair, this.partner(), this.ground.height(BENCH.x, BENCH.z)), ...this.fest.deeds(this.player, this.helper(), nameOf, this.fest.find, (who) => this.minds.open(who)), ...(this.sinceWork < 1.2 ? [] : this.fest.on && Math.hypot(x - this.fest.at.x, z - this.fest.at.z) < 14 ? (this.crew.met ? [] : this.crew.deeds()) : [...this.crew.deeds(), ...this.guests.deeds(this.player)])], eye, look, (x, z) => this.ground.height(x, z), this.grip);
    // A rod in the hands wants water, unless you look straight at something to do.
    if (!rod.out || this.player.swimming || this.crew.home()) return here;
    if (here && !here.last && here.id !== this.grip) {
      const to = new THREE.Vector3(here.x, Number.isNaN(here.y) ? this.ground.height(here.x, here.z) + 0.4 : here.y, here.z).sub(eye).normalize();
      if (to.dot(look) > (here.faint ? 0.95 : 0.88)) return here;
    } else if (here && !here.last) return here;
    return rod.deed(this.angler, this.pools()) ?? here;
  }

  /** You, as far as a fishing line is concerned. */
  private get angler(): Angler {
    const { x, z, eye, yaw, pitch } = this.player;
    return { x, y: eye, z, yaw, pitch };
  }

  private readonly pool: Pools = {
    water: (x, z) => this.waterAt(x, z), ground: (x, z) => this.ground.height(x, z), sea: 0,
    still: (x, z) => {
      const y = this.ground.height(x, z);
      const canal = canalWater(this.story.lock, x, z);
      const fresh = freshWaterAt(this.ground, x, z, G.uSeaLevel.value);
      return canal > -Infinity ? canal : Math.max(fresh > y ? fresh : -Infinity, y < 2.5 ? G.uSeaLevel.value : -Infinity);
    },
    river: (x, z) => freshWaterAt(this.ground, x, z, G.uSeaLevel.value) > -Infinity || canalWater(this.story.lock, x, z) > -Infinity, hours: 0, rain: 0,
    covered: (x, z) => this.story.boats.some((b) => b.covers(x, z)) || this.solids.floor(x, z, 99) > this.waterAt(x, z),
  };
  private pools(): Pools {
    return Object.assign(this.pool, { sea: G.uSeaLevel.value, hours: this.hours, rain: this.mood.air.rain });
  }

  /** What a companion asks about while you fish. */
  private get casting(): ((a: Angler) => boolean) | null {
    const { angling } = this.homestead;
    return angling.out && angling.since < 40 ? (a) => angling.landing(a, this.pools()) !== null : null;
  }

  /** Your line and your companion's. */
  private angle(dt: number): void {
    const { homestead: { angling, busy }, crew, player } = this;
    if (angling.out && ((busy && !angling.busy) || player.swimming || this.homestead.pegging || this.homestead.drawing)) angling.away();
    const before = angling.phase;
    angling.step(dt, this.angler, this.pools());
    if (before === 'fight' && angling.phase === 'landed') crew.caught(angling.fish, true);
    const { mate, sailing } = crew;
    const { boat } = this.story;
    const on = sailing ? angling.out && angling.since < 40 && Math.abs(boat.speed) < 1.2 : mate.act === 'fish';
    const b = mate.body;
    const at = on ? { x: b.x, y: b.y + (sailing ? 1 : 1.5), z: b.z, yaw: sailing ? -boat.state.turn - Math.PI / 2 - 1.1 : b.yaw, pitch: -0.12 } : null;
    crew.caught(angling.beside(dt, at, this.pools()), false);
  }

  private meddle(dt: number): void {
    if (this.flight && (this.flight.t += dt / 0.8) >= 1) this.flight = null;
    const { story, input } = this;
    const { homestead } = this;
    // Keys wait while you sleep.
    const up = homestead.wake === null;
    if (this.minds.talk) this.converse();
    if (this.fest.dance) this.tread();
    // And while you sit, only getting up is for the hands.
    if (this.dusk.sitting) for (const k of ['KeyB', 'KeyT', 'KeyH', 'KeyC', 'KeyF', 'KeyV', 'KeyL', 'KeyQ']) input.took(k);
    const riding = this.cycle.state.riding;
    this.sinceRide = riding ? this.sinceRide + dt : 0;
    if (input.took('KeyV') && up) this.whistle();
    if (input.took('KeyB') && !story.boat.state.aboard && !riding && up) homestead.peg();
    if (input.took('KeyF') && !homestead.pegging && !riding && up) {
      if (this.player.swimming) homestead.angling.tell.push({ text: 'Not while you swim. Find somewhere to stand.' });
      else {
        homestead.planting = homestead.drawing = null;
        homestead.angling.toggle();
      }
      this.sound?.knock();
    }
    if (input.took('KeyT') && !story.boat.state.aboard && !riding && !this.player.swimming && up) {
      homestead.seed();
      this.sound?.knock();
    }
    if (input.took('KeyL') && up) {
      if (this.player.swimming) homestead.angling.tell.push({ text: 'Not while you swim. It would go out.' });
      else homestead.lights.toggle();
      this.sound?.knock();
    }
    if (input.took('KeyC')) this.trade();
    if (input.took('KeyH') && !story.boat.state.aboard && !riding && !this.player.swimming && up) {
      homestead.draw();
      this.sound?.knock();
    }
    if (homestead.drawing) {
      if (input.took('KeyX')) homestead.choose(homestead.drawing.bit === 'take' ? 'floor' : 'take');
      const turned = input.takeWheel();
      if (turned) homestead.leaf(Math.sign(turned));
      BITS.forEach((bit, n) => {
        if (n < 10 && input.took(`Digit${(n + 1) % 10}`)) homestead.choose(bit);
      });
    } else if (!this.minds.talk) input.stillWheel();
    homestead.met = this.crew.met;
    if (story.boat.state.aboard) homestead.pegging = null;
    if (story.boat.state.aboard || this.player.swimming || riding) homestead.drawing = null;
    if (story.boat.state.aboard || this.player.swimming) homestead.planting = null;
    const { lights } = homestead;
    if (homestead.drawing || homestead.pegging || homestead.planting || homestead.angling.out || riding || this.player.swimming || story.boat.state.aboard) lights.placing = lights.spot = null;
    if (input.took('KeyQ') && up) {
      if (homestead.drawing) homestead.leaf(1);
      else if (homestead.pegging) homestead.pegging.spin += Math.PI / 8;
      else if (this.turning) this.turning();
      else if (this.choosing) lights.turn();
      else story.hand++;
    }
    homestead.aimPegs(this.player.x, this.player.z, this.player.yaw);
    homestead.aimDrawing({ x: this.player.x, y: this.player.eye, z: this.player.z }, this.player.y, this.player.yaw, this.player.pitch);
    homestead.aimSeedling(this.player.x, this.player.z, this.player.yaw);
    lights.aim(this.player);
    this.sleep(dt);
    this.sinceWork += dt;
    if (!input.held('KeyE')) this.grip = this.press = null;
    const deed = !this.nap && !this.minds.talk ? this.reach() : null;
    if (deed?.id !== this.grip) this.grip = null;
    this.watcher?.offer(deed?.label ?? null, deed?.mute);
    this.turning = deed?.turn ?? null;
    this.turnsTo = deed?.turnsTo ?? 'Other kind';
    const fresh = input.took('KeyE');
    if (deed && (deed.hold ? fresh || (input.held('KeyE') && this.press === deed.id) : fresh)) {
      if (deed.hold) {
        this.grip = this.press = deed.id;
        this.sinceWork = 0;
      }
      deed.act(dt);
      // Whatever you gather makes its own sound.
      if (!deed.hold && !this.homestead.woods.noises.length) this.sound?.knock();
    }
    if (story.swing) {
      // You walk the winch round, so you go with the pole.
      goRound(this.player, story.swing);
      story.swing = 0;
    }
    this.watcher?.tally(this.homestead.angling.gauge);
    // What happens while you talk is told afterwards.
    const told = this.minds.talk ? [] : [...story.tell.splice(0), ...this.homestead.tell.splice(0), ...this.homestead.angling.tell.splice(0)];
    this.reading -= dt;
    // A companion waits until other words have been read.
    // Answers wait for nobody. Everything else is said one thing after another.
    const answer = [this.crew.tell, this.company].flatMap((q) => q.flatMap((t, i) => (t.now ? [() => q.splice(i, 1)] : [])))[0];
    const { minds } = this;
    // Small talk comes last, and never while you are in the middle of something.
    const next = this.company.length ? this.company : this.crew.tell.length ? this.crew.tell : minds.tell;
    for (const t of minds.talk ? [] : told.length ? told : answer ? answer() : this.reading > 0 ? [] : next.splice(0, 1)) {
      this.reading = 2 + t.text.length * 0.05;
      this.watcher?.say(t.text, t.good);
      if (t.mended) this.sound?.chime(true);
    }
    if (story.arrived) {
      this.watcher?.arrive(story.arrived);
      this.sound?.chime(false);
    }
  }

  /** Where somebody stands who can be asked for a dance. */
  private readonly finds = (who: Reveller): { x: number; y: number; z: number } | null => {
    if (!isGuest(who)) return who === this.crew.mate.who ? this.crew.mate.body : null;
    const g = this.guests.people.find((p) => p.who === who)!;
    return g.hidden ? null : g.body;
  };

  /** Steps by keys, while you dance. */
  private tread(): void {
    const { input, fest } = this;
    const keys = { up: ['KeyW', 'ArrowUp'], right: ['KeyD', 'ArrowRight'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'] } as const;
    for (const d of DIRS) {
      const hit = keys[d].map((k) => input.took(k)).some(Boolean);
      if (!hit) continue;
      const good = fest.tread(d);
      if (good !== null) this.sound?.tread(good);
    }
    // Everything else can wait for the end of the tune.
    for (const k of ['KeyB', 'KeyT', 'KeyH', 'KeyC', 'KeyF', 'KeyV', 'KeyL', 'KeyQ']) input.took(k);
  }

  /** Weather to see the sun go down in. */
  private get fair(): boolean {
    const { rain, thunder, cover, mist } = this.mood.air;
    return rain < 0.15 && thunder < 0.3 && cover < 0.78 && mist < 0.002;
  }

  /** Who has come to the bench with you: somebody you asked out, or else whoever stands nearest. */
  private partner(): { id: Friend; name: string } | null {
    const { crew, guests, player: p } = this;
    const all = [
      ...(crew.met && !crew.sailing && crew.order === 'along' ? [{ id: crew.mate.who as Friend, b: crew.mate.body }] : []),
      ...guests.people.filter((g) => !g.hidden && g.bed === null && (guests.state.how === 'along' || guests.state.out === g.who)).map((g) => ({ id: g.who as Friend, b: g.body })),
    ].map((e) => ({ id: e.id, d: Math.hypot(e.b.x - p.x, e.b.z - p.z) })).filter((e) => e.d < 9).sort((a, b) => a.d - b.d);
    const best = all.find((e) => e.id === guests.state.out) ?? all[0];
    return best ? { id: best.id, name: nameOf(best.id) } : null;
  }

  /** You sit on the bench, and the sun goes down. */
  private linger(dt: number): void {
    const { player: p, input, dusk } = this;
    const at = Dusk.side(1);
    const k = 1 - Math.exp(-6 * dt);
    p.x += (at.x - p.x) * k;
    p.z += (at.z - p.z) * k;
    p.y = this.ground.height(p.x, p.z);
    p.vx = p.vy = p.vz = 0;
    p.eye += (p.y + 1.24 - p.eye) * k;
    if (dusk.sitting!.t < 1.6) {
      p.yaw += Math.atan2(Math.sin(BENCH_YAW - p.yaw), Math.cos(BENCH_YAW - p.yaw)) * k;
      p.pitch += (0.02 - p.pitch) * k;
    }
    const steer = input.steer();
    if (dusk.sitting!.t > 1 && (Math.hypot(steer.forward, steer.side) > 0.5 || steer.jump)) dusk.stop();
  }

  /** How far the picture has drawn back from your eyes to show who sits on the bench, 0 to 1. */
  private aback = 0;

  /** Who sat here a moment ago, if anybody did. */
  private sat: Sitting | null = null;

  /** Both of you get up, and stand in front of the bench. */
  private rise(who: Friend | null): void {
    const { player: p, crew, guests, engine: { camera } } = this;
    const turn = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ');
    this.flight = { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: turn.y, pitch: turn.x, t: 0 };
    this.aback = 0;
    const put = (b: Player, s: 1 | -1): void => {
      const at = Dusk.side(s);
      const [x, z] = [at.x + BENCH.look.x * 0.95, at.z + BENCH.look.z * 0.95];
      b.put(x, this.ground.height(x, z), z);
    };
    const yaw = p.yaw;
    put(p, 1);
    p.yaw = yaw;
    const mate = who === null ? null : isGuest(who) ? guests.people.find((g) => g.who === who) : crew.mate.who === who ? crew.mate : null;
    if (!mate) return;
    put(mate.body, -1);
    mate.act = 'none';
  }

  private evening(dt: number): void {
    const { dusk, minds } = this;
    dusk.step(dt, this.mood.air.rain < 0.3);
    if (this.sat && !dusk.sitting) this.rise(this.sat.with);
    this.sat = dusk.sitting;
    const t = dusk.sitting?.t ?? SITS;
    this.aback = clamp(this.aback + (t > 1.2 && t < SITS - 1.8 ? dt : -dt) / 1.7);
    if (dusk.speaks) minds.tell.unshift({ text: `${nameOf(dusk.speaks)}: “${minds.dusk(dusk.speaks)}”`, now: true });
    if (dusk.over?.with) minds.sunset(dusk.over.with);
  }

  /** The festival: who is there, and what comes of it. */
  private revels(dt: number): void {
    const { fest, crew, guests, minds, homestead } = this;
    fest.find = this.finds;
    fest.party = [...(crew.met && !crew.sailing ? [crew.mate.who] : []), ...(guests.out ? GUESTS : [])];
    const soon = guests.state.how === 'home' ? 60 : homestead.dwellings.length && crew.met && !guests.out ? 420 : Infinity;
    const wind = G.uWind.value;
    if (fest.dance && (minds.talk || this.nap)) fest.stop();
    fest.step(dt, { hours: this.hours, rain: this.mood.air.rain, wind: { x: wind.x, z: wind.y, force: wind.z }, you: this.player, soon, asleep: this.nap !== null && this.nap.shut });
    if (fest.danced) {
      const { with: who, score } = fest.danced;
      minds.tell.push({ text: minds.danced(who, score, fest.state.held + 1), now: true });
      if (score >= 0.8) this.sound?.chime(false);
    }
    if (fest.over?.whole && fest.over.here.length) minds.remember(`fest:${fest.state.held}`, fest.over.here);
  }

  /** The notes of the next moment, a little before they are due, so that the picture cannot make them stumble. */
  private music(): void {
    const { fest, sound, player: p } = this;
    if (!sound || !fest.on) return;
    const { at, tune, beat } = fest;
    const t = TUNES[tune]!;
    const far = Math.hypot(at.x - p.x, at.z - p.z);
    const loud = far > 170 ? 0 : 1 / (1 + (far / 16) ** 1.7);
    const side = ((at.x - p.x) * Math.cos(p.yaw) - (at.z - p.z) * Math.sin(p.yaw)) / (far + 4) * 0.7;
    const perBeat = 60 / t.bpm;
    if (tune !== this.played.tune || beat < this.played.beat - 0.01) this.played.next = Math.ceil(beat * t.split);
    Object.assign(this.played, { tune, beat });
    const { playing } = fest;
    while (this.played.next / t.split < beat + 0.14 / perBeat) {
      const n = this.played.next++;
      const wait = (n / t.split - beat) * perBeat;
      if (wait < -0.05 || n / t.split >= beatsOf(tune) * 2) continue;
      // With nobody left to play, somebody claps and everybody sings.
      const by = playing.tune === 'lyra' ? 'fiddle' : playing.tune ? 'pipe' : playing.voice ? 'voice' : null;
      if (!by && !playing.drum) continue;
      sound.dance(wait, { note: by ? noteAt(tune, n) : null, under: under(tune, n), beat: n % t.split === 0, bar: n % (t.split * t.bar) === 0, step: perBeat / t.split }, by ?? 'voice', playing.drum !== null || playing.voice, loud, side);
    }
    if (Math.random() < 0.2) sound.crackle(1 / (1 + (far / 6) ** 1.5), side);
  }
  private readonly played = { tune: -1, beat: 0, next: 0 };

  /** Dark enough to want a lantern. */
  get dim(): boolean {
    return G.uNight.value > 0.15 || this.chamber(this.player.x, this.player.y + 0.3, this.player.z) !== null;
  }

  /** What everybody can see of the island, for those who remember it. */
  private mindful(): World {
    const { story } = this;
    const near = (b: { x: number; z: number }, reach: number): boolean => Math.hypot(b.x - this.player.x, b.z - this.player.z) < reach;
    const stock = (what: string): number => (what in this.homestead.stores ? this.homestead.stores[what as 'wood'] : this.homestead.farm.larder[what as Food]);
    const self = this;
    return {
      get hours() { return self.hours; },
      get rain() { return self.mood.air.rain; },
      get storm() { return self.mood.air.thunder > 0.5; },
      get night() { return G.uNight.value; },
      facts: () => {
        const { homestead: h, guests, wreck } = this;
        const lit = h.lights.all.filter((l) => !l.public);
        return [
          ...(wreck.free ? ['rescue'] : []), ...(h.dwellings.length ? ['house'] : []),
          ...(story.mill.state.mended ? ['mill'] : []), ...(story.light.state.mended ? ['light'] : []), ...(story.lock.state.mended ? ['lock'] : []), ...(story.dial.state.mended ? ['dial'] : []),
          ...new Set(story.fleet.boats.map((b) => `boat:${b.kind}`)), ...[5, 20].filter((n) => h.grove.trees.length >= n).map((n) => `trees:${n}`),
          ...(h.farm.goat.tame ? ['goat'] : []), ...(h.farm.cat ? ['cat'] : []), ...(h.works.some((w) => w.kind === 'garden' && w.built >= plan(w).pieces.length) ? ['garden'] : []),
          ...(lit.length >= 4 ? ['lights:4'] : []), ...(lit.some((l) => l.kind === 'post') ? ['post'] : []),
          ...[...h.farm.cooked].map((d) => `dish:${d}`), ...[...h.angling.caught.keys()].map((k) => `fish:${k}`), ...[...story.places].filter((p) => p !== 'landing').map((p) => `place:${p}`),
          ...(guests.state.how === 'home' ? ['home'] : []),
        ];
      },
      beside: () => [
        ...(this.crew.met && near(this.crew.mate.body, 45) ? [this.crew.mate.who] : []),
        ...(this.guests.out ? this.guests.people.filter((g) => !g.hidden && g.bed === null && near(g.body, 45)).map((g) => g.who) : []),
      ],
      known: () => [...(this.crew.met ? [this.crew.mate.who] : []), ...(this.guests.out ? GUESTS : [])],
      has: stock,
      gain: (what, n) => (what in this.homestead.stores ? this.homestead.gain(what as 'wood', n) : this.homestead.farm.gain(what as Food, n)),
      along: () => [
        ...(this.crew.met && this.crew.order === 'along' && near(this.crew.mate.body, 45) ? [this.crew.mate.who] : []),
        ...this.guests.people.filter((g) => !g.hidden && g.bed === null && near(g.body, 45) && (this.guests.state.how === 'along' || this.guests.state.out === g.who)).map((g) => g.who),
      ],
      you: () => this.crew.you.who,
      runs: (id) => story.runs(id),
      line: (f) => (this.fest.on ? FEAST[f][Math.floor(this.time / 7) % FEAST[f].length]! : isGuest(f) ? this.guests.line(f) : null),
      advice: () => story.next,
      here: () => PLACES.filter((p) => near(p, reachOf(p.id))).map((p) => p.id),
      requests: (f) => (this.fest.part(f) ? [{ label: 'Shall we dance?', act: () => (this.fest.ask(f, this.player), this.minds.close(), null) }] : isGuest(f) ? this.guests.requests(f) : [{ label: this.crew.order === 'along' ? (this.crew.site ? 'Stay here and work' : 'Wait here') : 'Come along', act: () => (this.crew.ask(), null) }]),
      work: (f) => (this.fest.part(f) ? 'Tonight? Nothing at all, and as much of it as I can. There is a festival on.' : isGuest(f) ? this.guests.doing(f) : this.crew.doing),
    };
  }

  /** Lets everybody notice what has happened, and keeps whoever you talk with by you. */
  private think(dt: number): void {
    const { minds, crew, guests, player: p } = this;
    guests.rain = this.mood.air.rain > 0.3;
    const { talk } = minds;
    const mate = crew.mate;
    if (talk) {
      const b = isGuest(talk.with) ? guests.people.find((g) => g.who === talk.with)! : mate;
      const gone = 'hidden' in b && (b.hidden || b.bed !== null);
      if (gone || b.body === p || this.nap || Math.hypot(b.body.x - p.x, b.body.z - p.z) > 6) minds.close();
    }
    crew.talking = minds.talk?.with === mate.who;
    guests.talking = minds.talk && isGuest(minds.talk.with) ? minds.talk.with : null;
    const close = (b: { x: number; z: number }): number => Math.hypot(b.x - p.x, b.z - p.z);
    const near = [
      ...(crew.met ? [{ who: mate.who as Friend, d: close(mate.body) }] : []),
      ...(guests.out ? guests.people.filter((g) => !g.hidden && g.bed === null).map((g) => ({ who: g.who as Friend, d: close(g.body) })) : []),
    ].filter((e) => e.d < 8).sort((a, b) => a.d - b.d).map((e) => e.who);
    const busy = this.nap !== null || this.reading > 0 || this.company.length > 0 || crew.tell.length > 0 || this.homestead.busy !== null || this.homestead.drawing !== null;
    const two = guests.pair(p);
    const beside = crew.met && two ? guests.people.find((g) => two.includes(g.who) && Math.hypot(g.body.x - mate.body.x, g.body.z - mate.body.z) < 4) : null;
    // Juno or Tam joins in with one of them now and then.
    minds.step(dt, busy ? [] : near, busy ? null : beside && Math.floor(this.time / 80) % 3 === 0 ? [mate.who, beside.who] : two);
  }

  /** Answers by keys, while a talk is on the screen. */
  private converse(): void {
    const { input, minds } = this;
    for (let n = 0; n < 10; n++) if (input.took(`Digit${(n + 1) % 10}`) && minds.talk) minds.choose(n);
    const wheel = input.takeWheel();
    if (wheel) minds.next(Math.sign(wheel));
    if (input.took('KeyQ')) minds.next();
    if (input.took('KeyE')) minds.choose();
    // Nothing else is done with the hands meanwhile.
    for (const k of ['KeyB', 'KeyT', 'KeyH', 'KeyC', 'KeyF', 'KeyV']) input.took(k);
  }

  /** Your lantern is in your hand, and Q chooses lights to set down. */
  get choosing(): boolean {
    const { homestead: h, story, player } = this;
    return h.lights.held && !h.drawing && !h.pegging && !h.planting && !h.angling.out && !player.swimming && !this.cycle.state.riding && !story.boat.state.aboard && story.carried.length < 2;
  }

  /** You become the other one. */
  private trade(): void {
    const { crew, player: p } = this;
    if (!crew.met || this.dusk.sitting || this.story.boat.state.aboard || this.cycle.state.riding || this.homestead.wake !== null) return;
    this.homestead.pegging = this.homestead.planting = this.homestead.drawing = this.homestead.lights.placing = null;
    this.homestead.angling.away();
    this.flight = { x: p.x, y: p.eye, z: p.z, yaw: p.yaw, pitch: p.pitch, t: 0 };
    crew.swap();
    this.player.pitch = 0;
    this.player.eye = this.player.y + EYE;
    this.grip = this.press = null;
    this.sound?.knock();
  }

  /** You lie down, the eyes close, and it is another hour when they open. */
  private sleep(dt: number): void {
    const { homestead } = this;
    if (homestead.wake === null) return;
    const home = this.crew.home();
    if (!this.nap) {
      this.nap = new Nap();
      homestead.angling.away();
      const p = this.player;
      p.put(p.x, this.solids.floor(p.x, p.z, p.y + 0.1), p.z);
    }
    const { nap } = this;
    if (this.input.took('KeyE') || this.input.took('Space')) nap.hurry();
    const leap = nap.step(dt);
    const bed = homestead.berth ?? (home && comforts(home).beds[0]);
    this.abed = nap.scene && home && bed ? { bed, who: this.crew.retires(home) ? [this.crew.you.who, this.crew.mate.who] : [this.crew.you.who] } : null;
    this.watcher?.blink(nap.shut);
    if (leap) {
      this.hours = Math.max(this.hours, homestead.wake);
      this.mood = new Mood(this.hours);
      // The clouds of the new hour, before the sky is painted.
      this.weather(0);
      this.jumped = true;
      this.crew.wake(home, this.hours % 24 < 12);
      const house = homestead.dwellings.find((h) => within(h, this.player.x, this.player.z));
      if (house) homestead.farm.slept(house);
      this.store();
    }
    if (nap.over) this.nap = homestead.wake = null;
  }

  private listen(dt: number): void {
    const { sound, player: p, mood } = this;
    if (!sound) {
      this.homestead.woods.noises.length = this.homestead.farm.noises.length = this.homestead.angling.noises.length = 0;
      return;
    }
    const mill = this.story.mill;
    this.sinceHeard += dt;
    if (!this.heard || this.sinceHeard > 0.12) {
      this.heard = this.ears.hear(p.x, p.eye, p.z, p.yaw, mood.air, G.uSunDir.value.y, mill);
      this.sinceHeard = 0;
      // Water that rushes through the lock sounds like a small fall.
      const { rush } = this.story.lock;
      const near = 1 / (1 + (Math.hypot(p.x - LOCK.lowerGate + 10, p.z - LOCK.z) / 14) ** 2);
      const { boat } = this.story;
      const wash = boat.state.aboard ? Math.min(0.6, Math.abs(boat.speed) / 12) : 0;
      this.heard.river = Math.max(this.heard.river, rush * near, wash);
    }
    sound.update(dt, this.heard, mill.sails, mill.speed, mill.state.nut !== null && mill.state.wallower !== null);
    sound.tick(this.story.light.turn, this.heard.clock);
    if (p.grounded) sound.walk(p.stride, this.ears.underfoot(p.x, p.y, p.z, this.waterAt(p.x, p.z)), Math.hypot(p.vx, p.vz), this.heard.walls > 0);
    for (const { bleat } of this.flocks) {
      if (!bleat) continue;
      const [dx, dz] = [bleat.x - p.x, bleat.z - p.z];
      const far = Math.hypot(dx, dz);
      if (far < 90) sound.bleat(1 / (1 + far / 9), ((dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / (far + 2)) * 0.8, bleat.size);
    }
    const thud = this.wreck.knock ? [{ noise: 'knock' as const, ...this.wreck.spot(-4.5, 0.5) }] : this.wreck.opened ? [{ noise: 'creak' as const, ...this.wreck.spot(-4.5, 0.5) }] : [];
    for (const n of [...thud, ...this.homestead.woods.noises.splice(0), ...this.homestead.farm.noises.splice(0), ...this.homestead.angling.noises.splice(0)]) {
      const [dx, dz] = [n.x - p.x, n.z - p.z];
      const far = Math.hypot(dx, dz);
      const [loud, side] = [1 / (1 + (far / 7) ** 1.4), ((dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)) / (far + 2)) * 0.8];
      if (WOOD_NOISES.has(n.noise)) sound.work(n.noise as Noise, loud, side);
      else if (LINE_NOISES.has(n.noise)) sound.line(n.noise as Plash, loud, side);
      else sound.farm(n.noise as Cry, loud, side);
    }
    this.music();
    if (mood.thunder !== null) sound.thunder(mood.thunder);
  }

  private light(): void {
    this.engine.lamp(0, MILL.x + LANTERN.x, MILL.y + LANTERN.y, MILL.z + LANTERN.z, 9, 9);
    this.lightModel.lamps(this.engine, this.story.light, this.engine.camera.position);
    if (this.abed) {
      // A candle by the bed, in place of the mill's lantern, which nobody can see from here.
      const { bed } = this.abed;
      const at = outward(bed, this.beside(bed) * (HOUSE.bed.w + 0.5), -0.1);
      this.engine.lamp(0, at.x, bed.y + 1.7, at.z, 7, 2.2);
    }
  }

  /** The room round a pair of eyes or a hand: a house, or one of the buildings that always stood here. */
  private chamber(x: number, y: number, z: number): Room | null {
    const own = this.homestead.room(x, y, z);
    if (own) return own;
    const whole = (at: { x: number; z: number }, w: number): Room => ({ x: at.x, z: at.z, turn: 0, w, d: w, y0: -99, y1: 999 });
    if (insideMill(x, z)) return whole(MILL, MILL.outer);
    if (insideTower(x, y, z)) return whole(LIGHT, 5);
    if (this.wreck.inside(x, z)) return whole(this.wreck.at, 11);
    return null;
  }

  /** Every lantern, torch and candle, in hands and where they stand. */
  private lanterns(dt: number): void {
    const { homestead, player: p, crew, engine, guests } = this;
    const { lights } = homestead;
    const eye = engine.camera.position;
    const night = G.uNight.value;
    const { riding } = this.cycle.state;
    const asleep = this.nap !== null;
    this.glow += (Number(lights.held && !p.swimming && !asleep) - this.glow) * Math.min(1, dt * 6);
    const shine = lights.shining(eye.x, eye.z, 90);
    const blaze = this.festModel.glow;
    if (blaze > 0.02) {
      const { at } = this.fest;
      const flicker = 0.88 + 0.08 * Math.sin(this.time * 8.3) * Math.sin(this.time * 5.1 + 1) + 0.04 * Math.sin(this.time * 17);
      shine.push({ x: at.x, y: at.y + 1.9, z: at.z, reach: 34, power: 95 * blaze * flicker, room: null });
    }
    if (this.glow > 0.02) {
      const [fx, fz] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
      const room = this.chamber(p.x, p.y + 0.3, p.z);
      shine.push({ x: eye.x + fx * 0.35 + fz * 0.3, y: eye.y - 0.1, z: eye.z + fz * 0.35 - fx * 0.3, reach: 18, power: (room ? 11 : 20) * this.glow, room });
    }
    const hands: { at: THREE.Matrix4; lit: number }[] = [];
    const dusk = smoothstep(0.3, 0.5, night);
    if (dusk > 0 && !asleep) {
      // Whoever walks with you brings a light, unless both hands are wanted.
      const { mate } = crew;
      const free = mate.act === 'none' || mate.act === 'wave' || mate.act === 'talk';
      if (crew.met && crew.order === 'along' && !crew.riding && !crew.sailing && free && !mate.logs && !mate.body.swimming && Math.hypot(mate.body.x - eye.x, mate.body.z - eye.z) < 60) {
        const at = below(this.crewModel.figures[mate.who].left, mate.body.yaw);
        hands.push({ at, lit: dusk });
        const e = at.elements;
        shine.push({ x: e[12]!, y: e[13]!, z: e[14]!, reach: 13, power: 9 * dusk, room: this.chamber(mate.body.x, mate.body.y + 0.3, mate.body.z) });
      }
      const far = (q: { x: number; z: number }): number => Math.hypot(q.x - eye.x, q.z - eye.z);
      // One light is enough for the three, and it is in the hands of the nearest.
      const first = guests.out ? [...guests.people].filter((q) => !q.hidden && q.bed === null && q.rung === null && !q.body.swimming).sort((q, r) => far(q.body) - far(r.body))[0] ?? null : null;
      const hand = first && (first.act === 'none' || first.act === 'talk') && Math.hypot(first.body.x - eye.x, first.body.z - eye.z) < 60 ? this.guestsModel.hand(first.who) : null;
      if (first && hand) {
        const at = below(hand, first.body.yaw);
        hands.push({ at, lit: dusk });
        const e = at.elements;
        shine.push({ x: e[12]!, y: e[13]!, z: e[14]!, reach: 13, power: 9 * dusk, room: this.chamber(first.body.x, first.body.y + 0.3, first.body.z) });
      }
      if (riding) {
        const at = this.cycle.out(0, -1.5);
        shine.push({ x: at.x, y: this.cycle.y + 1.1, z: at.z, reach: 24, power: 30 * dusk, room: null });
      }
    }
    this.lampModel.update(dt, lights, engine.camera, engine.post.exposure, hands, this.abed ? null : { lit: this.glow, away: !lights.held || p.swimming || homestead.busy !== null || homestead.angling.out || riding, stride: p.stride, speed: Math.hypot(p.vx, p.vz) });
    engine.kindle(choose(shine, eye, LIGHTS));
  }
  private glow = 0;

  /** Which side of a bed has room to look at it from: 1 right, -1 left, 0 neither, and then the foot has to do. */
  private beside(bed: Berth): number {
    const home = this.crew.home();
    if (!(home instanceof Hall)) return 1;
    return [1, -1].find((s) => {
      const p = outward(bed, s * 1.62, 0.35);
      return home.sheltered(p.x, bed.y + 0.1, p.z) && !home.parts({ ...p, y: bed.y }, bed);
    }) ?? 0;
  }

  placeCamera(): void {
    const p = this.player;
    const { riding } = this.cycle.state;
    const sway = p.grounded && !riding ? Math.min(1, Math.hypot(p.vx, p.vz) / 3) : 0;
    const beat = (p.stride / 0.78) * Math.PI;
    const cam = this.engine.camera;
    // A wave may roll over your head, but the view stays above it.
    const eye = Math.max(p.eye, this.waterAt(p.x, p.z) + 0.2);
    cam.position.set(p.x, eye + Math.abs(Math.sin(beat)) * 0.045 * sway, p.z);
    if (riding) {
      const back = this.cycle.out(0, SADDLE.back);
      cam.position.set(back.x, eye, back.z);
    }
    // The boat leans further than your head does.
    const { boat } = this.story;
    const facing = Math.PI / 2 + p.yaw + boat.state.turn;
    const lean = boat.state.aboard ? 0.45 : 0;
    const nod = lean * (boat.pitch * Math.cos(facing) + boat.roll * Math.sin(facing));
    const tilt = lean * (boat.pitch * Math.sin(facing) - boat.roll * Math.cos(facing));
    cam.rotation.set(p.pitch + nod, p.yaw, Math.sin(beat) * 0.0022 * sway + tilt + (riding ? this.cycle.lean * 0.5 : 0), 'YXZ');
    if (this.abed) {
      // From beside the fire.
      const { bed } = this.abed;
      const side = this.beside(bed);
      const at = side ? outward(bed, side * 1.5, 0.35) : outward(bed, 0.35, 1.45);
      const to = outward(bed, side * 0.1, side ? -0.55 : -0.5);
      cam.position.set(at.x, bed.y + 2.05, at.z);
      cam.lookAt(to.x, bed.y + 0.6, to.z);
    }
    if (this.aback > 0) {
      const k = smoothstep(0, 1, this.aback);
      const { look } = BENCH;
      const y = this.ground.height(BENCH.x, BENCH.z);
      const [back, off] = [3.1, 0.55];
      cam.position.lerp(new THREE.Vector3(BENCH.x - look.x * back - look.z * off, y + 1.5, BENCH.z - look.z * back + look.x * off), k);
      cam.rotation.set(cam.rotation.x * (1 - k) + 0.03 * k, p.yaw + wrapAngle(BENCH_YAW - 0.12 - p.yaw) * k, 0, 'YXZ');
    }
    const from = this.flight;
    if (from) {
      const k = smoothstep(0, 1, from.t);
      const far = Math.hypot(from.x - p.x, from.z - p.z);
      cam.position.set(lerp(from.x, cam.position.x, k), lerp(from.y, cam.position.y, k) + Math.sin(k * Math.PI) * Math.min(14, far * 0.16), lerp(from.z, cam.position.z, k));
      cam.rotation.set(lerp(from.pitch, cam.rotation.x, k), from.yaw + wrapAngle(p.yaw - from.yaw) * k, 0, 'YXZ');
    }
    cam.updateMatrixWorld();
  }
}
