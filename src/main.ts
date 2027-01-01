import * as THREE from 'three';
import { Sound } from './audio/sound.ts';
import { clockText, heavens, nextTides } from './game/clock.ts';
import { THUMB } from './game/input.ts';
import { Game } from './game/game.ts';
import { FISH_KINDS, type Angling, type Catch } from './game/angling.ts';
import { SEEDS, tilled, type Tilled } from './game/farm.ts';
import { begin as stake, Hall, type Bit, type Spec } from './game/halls.ts';
import { survey, type HomeState, type Pegged } from './game/homes.ts';
import { newBoat, type BuiltBoat } from './game/boat.ts';
import { newLock, type LockState } from './game/lock.ts';
import { PERCH, SADDLE } from './game/cycle.ts';
import { CAMP } from './game/wreck.ts';
import { newLight } from './game/light.ts';
import { isQuality, QUALITY, type QualityName } from './game/quality.ts';
import { dropSave, loadSave } from './game/save.ts';
import { forecast, type WeatherName } from './game/weather.ts';
import { Figure, IDLE, type Body, type Doing } from './gfx/figure.ts';
import { FishModel } from './gfx/fishModel.ts';
import { NAMES } from './game/crew.ts';
import { carried } from './game/bag.ts';
import { Bag, LOOKS, type Look } from './ui/bag.ts';
import { TalkBox } from './ui/talk.ts';
import { StepsRow } from './ui/steps.ts';
import { Tray } from './ui/tray.ts';
import { Hud, plain } from './ui/hud.ts';
import { Chart } from './ui/map.ts';
import { loadTerrain } from './world/load.ts';

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const title = $('title');
const note = $('note');
const begin = $<HTMLButtonElement>('begin');

/** Fixed views for checking the picture, used by tools/shoot.ts. */
export interface Shot {
  x: number;
  z: number;
  /** Metres above the ground. */
  up?: number;
  /** A spot to look at. */
  at?: readonly [number, number, number];
  yaw?: number;
  pitch?: number;
  hours: number;
  time?: number;
  /** Degrees from top to bottom of the picture, for a close look. */
  fov?: number;
  /** Shows the mill finished and running. */
  mended?: boolean;
  /** Shows the lighthouse lit and turning, at this angle. */
  beam?: number;
  /** Sets up the lock: anything in its saved state. */
  lock?: Partial<LockState>;
  /** Puts you in the boat, sailing. */
  boat?: { x: number; z: number; turn: number; speed: number; kind?: BuiltBoat };
  /** Boats that lie about. */
  moored?: readonly { x: number; z: number; turn: number; kind: BuiltBoat }[];
  /** How hard the water runs through its sluices. */
  rush?: number;
  /** Seen from the saddle. */
  ride?: boolean;
  /** Where the cycle is, and whether somebody rides it. */
  cycle?: { x: number; z: number; yaw: number; speed?: number; side?: number; riding?: boolean; rolled?: number };
  weather?: WeatherName;
  /** Trees within so many metres of a spot are down, and logs lie beside them. */
  felled?: readonly [number, number, number];
  /** One tree near a spot is falling, for so many seconds, and the axe is in your hands. */
  falling?: readonly [number, number, number];
  /** The axe is in your hands, this far through a stroke. */
  chopping?: number;
  /** People to look at: who, where, which way they face, and what they do. */
  /** The wreck: how far the mast is up, which crates are open, and where the three of her are. */
  wreck?: { spar?: number; crates?: readonly number[]; guests?: 'wait' | 'along' | 'home'; wait?: number };
  people?: readonly { who: Body; x: number; z: number; y?: number; yaw: number; doing?: Partial<Doing>; /** Sits on the back of the cycle. */ cycle?: boolean }[];
  /** A house: where, its turn, and how many pieces stand. With `pegs` it is only being thought of; `toil` is work done on the next piece. */
  house?: { x: number; z: number; turn: number; built: number; pegs?: boolean; toil?: number };
  /** Gardens and yards: how far along the beds are, and whether the goat and the cat are there. */
  works?: readonly (HomeState & { kind: Pegged; toil?: number })[];
  /** Houses drawn piece by piece: where, and rows of pieces as `plans.ts` writes them. */
  halls?: readonly { x: number; z: number; turn: number; on?: boolean; draw: readonly Spec[]; up?: number; lift?: number }[];
  /** What is in your hands while you draw. */
  drawing?: { bit: Bit | 'take'; yaw: number; pitch: number };
  grown?: number;
  tame?: boolean;
  /** A rod in your hands, at this moment of fishing. With `mate`, somebody fishes beside you. */
  rod?: { phase: Angling['phase']; t: number; tension?: number; dip?: number; fish?: Catch; float?: readonly [number, number]; mate?: { x: number; z: number; yaw: number; float: readonly [number, number]; fish?: Catch } };
  /** All the kinds of fish in a row before you, half of them at a time. */
  fishes?: 0 | 1;
}

const SETTINGS = 'tidewright.settings';
interface Settings { quality: QualityName; mouse: number; volume: number; bag: Look }

/** Whether fingers are the main way to point at this screen. */
const byTouch = (): boolean => matchMedia('(pointer: coarse)').matches;

function readSettings(): Settings {
  // Phones and tablets have small graphics chips; whoever wants more can choose it.
  const s: Settings = { quality: byTouch() ? 'low' : 'high', mouse: 1, volume: 0.7, bag: byTouch() ? 'small' : 'names' };
  try {
    const raw = JSON.parse(localStorage.getItem(SETTINGS) ?? '{}') as Partial<Settings>;
    if (isQuality(raw.quality ?? null)) s.quality = raw.quality!;
    if (typeof raw.mouse === 'number' && raw.mouse >= 0.3 && raw.mouse <= 3) s.mouse = raw.mouse;
    if (typeof raw.volume === 'number' && raw.volume >= 0 && raw.volume <= 1) s.volume = raw.volume;
    if (LOOKS.includes(raw.bag!)) s.bag = raw.bag!;
  } catch {
    // The defaults will do.
  }
  const asked = new URLSearchParams(location.search).get('quality');
  if (isQuality(asked)) s.quality = asked;
  return s;
}

function keepSettings(s: Settings): void {
  try {
    localStorage.setItem(SETTINGS, JSON.stringify(s));
  } catch {
    // They will be asked for again next time.
  }
}

async function main(): Promise<void> {
  const query = new URLSearchParams(location.search);
  const settings = readSettings();
  if (!canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' })) {
    note.textContent = 'This game needs WebGL 2, and this browser has it switched off or does not support it.';
    return;
  }
  const bar = $('bar');
  const still = query.has('still');
  const save = still ? null : loadSave();
  const terrain = await loadTerrain((done) => (bar.style.transform = `scaleX(${done * 0.9})`), save?.kept);
  await new Promise((r) => setTimeout(r, 30));
  const game = new Game(canvas, terrain, QUALITY[settings.quality], save);
  game.keeping = !still;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
    game.flashes = 0;
    game.fest.calm = true;
  }
  game.engine.onLost = () => {
    game.sound?.volume(0);
    title.classList.remove('gone');
    game.paused = true;
    game.input.active = false;
    game.input.release();
    $('choices').hidden = true;
    note.textContent = 'The browser lost its connection to the graphics card. Reload the page to go on.';
  };
  await game.engine.prepare();
  bar.style.transform = 'scaleX(1)';
  $('track').hidden = true;
  $('choices').hidden = false;

  const hud = new Hud();
  game.watcher = hud;
  const bag = new Bag($('bag'));
  bag.look = settings.bag;
  const fill = (): void => bag.show(carried(game.homestead, game.story));
  fill();
  // Four times a second is soon enough to see something land in the row.
  setInterval(() => void (game.paused || settings.bag === 'off' || fill()), 250);
  const choice = $<HTMLSelectElement>('things');
  const turnBag = (look: Look): void => {
    settings.bag = bag.look = look;
    choice.value = look;
    fill();
    keepSettings(settings);
  };
  choice.value = settings.bag;
  choice.addEventListener('change', () => turnBag(LOOKS.find((l) => l === choice.value) ?? 'names'));
  // While you draw a house, the pieces stand in a row at the bottom.
  const tray = new Tray($('tray'), (bit) => {
    game.homestead.choose(bit);
    if (!byTouch()) canvas.focus?.();
  });
  setInterval(() => {
    const { drawing, bill } = game.homestead;
    document.body.classList.toggle('drawing', !!drawing);
    tray.show(drawing?.bit ?? null, bill);
  }, 90);
  const talk = new TalkBox($('talk'), (i) => game.minds.choose(i));
  setInterval(() => {
    talk.show(game.minds);
    document.body.classList.toggle('talking', !!game.minds.talk);
  }, 60);
  const steps = new StepsRow($('steps'), game.input);
  game.drawn = () => {
    steps.show(game.fest);
    document.body.classList.toggle('dancing', !!game.fest.dance);
  };
  const chart = new Chart(game.ground, $<HTMLCanvasElement>('chart'));
  const journal = $('journal');

  const touched = byTouch();
  const keys = touched ? 'Your left thumb walks, and runs if it slides far. Your right thumb looks around. Tap the words that appear to do things.'
    : 'W A S D walk, mouse looks, Shift runs, Space jumps, E does things, B pegs out what you want to build, H draws a house of your own, piece by piece, L lights your lantern, F takes out your fishing rod, T your seedlings, V whistles for your cycle, Q turns or changes what is in your hands, C changes to your companion, I shows or hides the row of things along the top, Tab opens your map and journal.';
  note.textContent = keys;
  if (save) {
    begin.textContent = 'Go on';
    $('fresh').hidden = false;
  }
  begin.focus();

  // Browsers only let a page make sound after you have pressed something on it.
  let speaker: AudioContext | null = null;
  const speak = (loud: boolean): void => {
    if (!speaker && loud) {
      try {
        speaker = new AudioContext();
        game.sound = new Sound(speaker);
      } catch {
        return; // No sound card, or none allowed: the game is as good without it.
      }
    }
    game.sound?.volume(loud ? settings.volume : 0);
    if (loud) speaker?.resume().catch(() => {});
  };

  const open = (what: 'play' | 'menu' | 'journal'): void => {
    const play = what === 'play';
    title.classList.toggle('gone', what !== 'menu');
    journal.hidden = what !== 'journal';
    $('hud').hidden = !play;
    game.paused = !play;
    game.input.active = play;
    speak(play);
    if (play) {
      canvas.focus();
      game.input.grab();
      return;
    }
    game.input.release();
    const kept = still || game.store();
    if (what === 'menu') {
      note.textContent = kept ? keys : 'This browser is not letting the game save, so what you do is lost when you leave.';
      $('fresh').hidden = false;
      begin.textContent = 'Go on';
      begin.focus();
      return;
    }
    const { player, story } = game;
    chart.draw(player.x, player.z, player.yaw, story.places, story.boats.map((b) => b.state), game.homestead.all, game.crew.met ? { ...game.crew.mate.body, name: NAMES[game.crew.mate.who] } : null, game.cycle.state.riding ? null : game.cycle.state,
      game.wreck.state.heard ? game.wreck.at : null, game.guests.out ? (game.guests.state.how === 'along' ? game.guests.people[0]!.body : game.guests.state) : null, game.fest.state.asked || game.fest.state.built >= 1 ? game.fest.at : null);
    $('when').textContent = `Day ${Math.floor(game.hours / 24) + 1}, ${clockText(game.hours)}. ${tideText(game.hours, !story.dial.state.mended)} ${story.dial.state.mended ? tideTimes(game.hours) : ''}${forecast(game.hours)}`;
    const { crew } = game;
    const mate = NAMES[crew.mate.who];
    const beside = !crew.met ? `${mate} is waving at you, close by.` : crew.order === 'stay' ? (crew.site ? `${mate} stays and works here.` : `${mate} waits where you asked.`) : `${mate} comes along with you, and works on whatever you have begun.`;
    $('aim').replaceChildren(...[...story.aims, ...[game.wreck.aim, game.guests.aim, game.fest.aim].filter((t) => t !== null), ...game.minds.aims, game.cycle.state.known ? 'The cycle carries two. V whistles for it, wherever you left it.' : 'An old cycle with a second seat stands beside the path at Landing Bay.', ...game.homestead.aims, beside].map((line) => Object.assign(document.createElement('p'), { textContent: plain(line) })));
    const load = [
      ...(story.carried.length ? [`${story.carried.length === 1 ? 'a wheel' : 'wheels'} of ${story.carried.join(' and ')} teeth`] : []),
      ...(story.bag.includes('oil') ? ['a can of lamp oil'] : []),
      ...(story.bag.includes('windlass') ? ['an iron windlass'] : []),
      ...(story.bag.includes('panel') ? ['a glass lens panel'] : []),
    ];
    const { wood, vine, rope, cane } = game.homestead.stores;
    if (game.homestead.axe) load.push('an axe');
    if (wood) load.push(`${wood} log${wood > 1 ? 's' : ''}`);
    if (vine) load.push(vine > 1 ? `${vine} lengths of vine` : 'a length of vine');
    if (cane) load.push(`${cane} bamboo cane${cane > 1 ? 's' : ''}`);
    if (rope) load.push(`${rope} rope${rope > 1 ? 's' : ''}`);
    const shelf = game.homestead.farm.shelf;
    $('larder').textContent = shelf ? `In the larder: ${shelf}.` : '';
    $('carrying').textContent = load.length ? `You carry ${load.length > 1 ? `${load.slice(0, -1).join(', ')}, and ${load.at(-1)}` : load[0]}.` : '';
  };

  begin.addEventListener('click', () => open('play'));
  if (touched) {
    document.documentElement.classList.add('by-touch');
    $('touch').hidden = false;
    $('shut').hidden = false;
    document.querySelector<HTMLElement>('.keys')!.hidden = true;
    game.input.thumbs = true;
    const prompt = $('prompt');
    prompt.setAttribute('role', 'button');
    prompt.tabIndex = 0;
    game.input.asKey(prompt, 'KeyE');
    game.input.asKey($('t-jump'), 'Space');
    game.input.asKey($('t-wheel'), 'KeyQ');
    for (const [id, what] of [['t-menu', 'menu'], ['t-map', 'journal']] as const) {
      // While one finger walks, the browser makes no click for a second one.
      $(id).addEventListener('pointerup', () => open(what));
      $(id).addEventListener('click', (e) => e.detail === 0 && open(what));
    }
    $('shut').addEventListener('click', () => open('play'));
    const ring = $('thumb');
    game.input.onThumb = (at) => {
      ring.hidden = !at;
      if (!at) return;
      ring.style.left = `${at.x}px`;
      ring.style.top = `${at.y}px`;
      const far = Math.max(1, Math.hypot(at.dx, at.dy) / THUMB);
      (ring.firstElementChild as HTMLElement).style.transform = `translate(${at.dx / far}px, ${at.dy / far}px)`;
    };
    game.input.asKey($('t-build'), 'KeyB');
    game.input.asKey($('t-swap'), 'KeyC');
    game.input.asKey($('t-rod'), 'KeyF');
    game.input.asKey($('t-plant'), 'KeyT');
    game.input.asKey($('t-cycle'), 'KeyV');
    game.input.asKey($('t-draw'), 'KeyH');
    game.input.asKey($('t-light'), 'KeyL');
    setInterval(() => {
      const { axe, drawing } = game.homestead;
      const pegging = game.homestead.pegging ?? drawing;
      $('t-draw').hidden = !axe || !!game.homestead.pegging || game.cycle.state.riding || game.story.boat.state.aboard;
      $('t-draw').textContent = drawing ? 'Done' : 'House';
      const { cycle, player } = game;
      const { riding, known } = cycle.state;
      $('t-cycle').hidden = !known || !!pegging || (!riding && (game.story.boat.state.aboard || Math.hypot(cycle.state.x - player.x, cycle.state.z - player.z) < 3));
      $('t-cycle').textContent = riding ? 'Bell' : 'Cycle';
      $('t-jump').hidden = riding;
      $('t-build').hidden = !axe || riding || !!drawing;
      $('t-swap').hidden = !game.crew.met || !!pegging || riding || game.story.boat.state.aboard;
      const { planting, grove } = game.homestead;
      $('t-plant').hidden = (!grove.count && !planting) || !!pegging || riding || game.story.boat.state.aboard;
      $('t-plant').textContent = planting ? 'Put away' : 'Plant';
      $('t-rod').hidden = !game.homestead.angling.rods || !!pegging || riding;
      $('t-rod').textContent = game.homestead.angling.out ? 'Rod away' : 'Fish';
      $('t-swap').textContent = `Be ${NAMES[game.crew.mate.who]}`;
      $('t-build').textContent = !pegging ? 'Build' : game.homestead.following ? 'Next' : 'Put away';
      const { lights } = game.homestead;
      $('t-light').hidden = !!pegging || riding || (!lights.held && !game.dim);
      $('t-light').textContent = lights.held ? 'Put out' : 'Lantern';
      $('t-wheel').hidden = !!drawing || (!pegging && !game.turning && !game.choosing && game.story.carried.length < 2);
      $('t-wheel').textContent = pegging ? 'Turn' : lights.placing ? 'Other light' : game.choosing ? 'Set down a light' : game.turning ? game.turnsTo : 'Other wheel';
    }, 250);
  }
  let sure = false;
  $('fresh').addEventListener('click', () => {
    if (!sure) {
      sure = true;
      $('fresh').textContent = 'Press again to lose this game';
      return;
    }
    game.keeping = false;
    dropSave();
    location.reload();
  });
  const quality = $<HTMLSelectElement>('quality');
  quality.value = settings.quality;
  quality.addEventListener('change', () => {
    if (!isQuality(quality.value)) return;
    // Every texture and shadow map changes size, so the island is built again.
    if (!game.store() && game.time > 0) {
      quality.value = settings.quality;
      note.textContent = 'Changing the picture builds the island again, and this browser is not letting the game save. '
        + 'Reload the page and choose before you begin.';
      return;
    }
    keepSettings({ ...settings, quality: quality.value });
    if (readSettings().quality === quality.value) return location.reload();
    const url = new URL(location.href);
    url.searchParams.set('quality', quality.value);
    location.replace(url);
  });
  const mouse = $<HTMLInputElement>('mouse');
  mouse.value = String(settings.mouse);
  const applyMouse = (): void => {
    settings.mouse = Number(mouse.value);
    game.input.sensitivity = 0.0022 * settings.mouse;
  };
  applyMouse();
  mouse.addEventListener('input', () => {
    applyMouse();
    keepSettings(settings);
  });

  const volume = $<HTMLInputElement>('volume');
  volume.value = String(settings.volume);
  volume.addEventListener('input', () => {
    settings.volume = Number(volume.value);
    keepSettings(settings);
  });
  // A page out of sight falls silent.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) speaker?.suspend().catch(() => {});
    else if (!game.paused) speaker?.resume().catch(() => {});
  });

  let measuring = query.has('fps');
  addEventListener('keydown', (e) => {
    if (e.code === 'Tab' && (game.input.active || !journal.hidden)) {
      e.preventDefault();
      if (!e.repeat) open(journal.hidden ? 'journal' : 'play');
    } else if (e.code === 'Escape' && !journal.hidden) open('play');
    else if (e.code === 'Escape' && game.input.active && !game.input.locked) open('menu');
    else if (e.code === 'KeyI' && game.input.active && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) turnBag(LOOKS[(LOOKS.indexOf(settings.bag) + 1) % LOOKS.length]!);
    else if (e.code === 'F3') {
      e.preventDefault();
      measuring = !measuring;
    }
  });
  // The browser frees the mouse itself when Esc is pressed, and that is the moment to stop.
  let held = false;
  document.addEventListener('pointerlockchange', () => {
    if (held && !game.input.locked && game.input.active) open('menu');
    held = game.input.locked;
  });
  addEventListener('pagehide', () => game.store());
  setInterval(() => {
    if (!measuring) return hud.measure(null);
    const i = game.engine.renderer.info;
    hud.measure(`${(1 / game.pacer.frame).toFixed(0)} fps  ${settings.quality} ${Math.round(game.pacer.ease * 100)}%\n`
      + `${(i.render.triangles / 1e6).toFixed(2)} M triangles\n${clockText(game.hours)}`);
  }, 400);

  const sitters: Map<Body, Figure>[] = [];
  const row: FishModel[] = [];
  const shoot = (s: Shot): void => {
    const cam = game.engine.camera;
    game.hours = s.hours;
    game.time = s.time ?? 40;
    if (s.mended) {
      const { mill } = game.story;
      Object.assign(mill.state, { wallower: 32, nut: 18, cloths: true, brake: false, mended: true, cap: 2.2 });
      mill.flour = 1;
      game.story.taken = [32, 18];
    }
    if (s.beam === undefined) {
      game.story.light.state = newLight();
      game.story.found = [];
    }
    else {
      const { light } = game.story;
      Object.assign(light.state, { panel: true, oil: true, lit: true, wound: 1, notch: 2, mended: true });
      light.turn = s.beam;
      game.story.found = ['oil', 'panel'];
    }
    game.story.lock.state = { ...newLock(), ...s.lock };
    game.mood.fixed = s.weather ?? 'fair';
    game.mood.wet = s.weather === 'rain' || s.weather === 'storm' ? 1 : 0;
    game.story.lock.sea = heavens(s.hours).sea;
    game.story.lock.rush = s.rush ?? 0;
    if (s.cycle) {
      const { speed = 0, side = 0, riding = false, rolled = 0, ...at } = s.cycle;
      Object.assign(game.cycle.state, at);
      game.cycle.y = game.ground.height(at.x, at.z);
      game.cycle.step(0.0001, { forward: 0, side: 0, run: false, jump: false });
      Object.assign(game.cycle, { rolled, pedalled: rolled / 4, bars: side, lean: side * 0.2, speed });
      game.cycle.state.riding = riding;
    }
    const { woods } = game.homestead;
    if (s.felled) {
      const [x, z, r] = s.felled;
      woods.near(x, z, r, (t) => {
        for (let i = 0; i < 20; i++) woods.chop(t, 0.5, { x: t.x + 1, z: t.z - 1 }, s.hours);
        woods.step(9, s.hours, []);
      });
    }
    if (s.house) {
      const { x, z, turn, built, pegs, toil } = s.house;
      const h = game.homestead;
      h.homes.length = 0;
      h.pegging = { spin: 0, kind: 'house', first: 'house' };
      h.aimPegs(x + Math.sin(turn) * 6.2, z + Math.cos(turn) * 6.2, turn);
      if (h.site!.why) console.warn(h.site!.why);
      if (!pegs) {
        h.homes.push({ x, z, y: h.site!.y, turn, built });
        if (toil) h.toil.set(h.homes[0]!, toil);
        h.stores.wood = 20;
        h.pegging = h.site = null;
      }
    }
    game.homestead.halls.length = 0;
    for (const d of s.halls ?? []) {
      const h = game.homestead;
      const base = d.on ? h.homes[0]! : null;
      const at = base ?? stake(h.plot!, d.x, d.z, d.turn);
      const hall = new Hall({ x: at.x, z: at.z, y: at.y + (d.lift ?? 0), turn: at.turn }, base);
      hall.plot = h.plot;
      h.stores.wood = h.stores.rope = 999;
      h.halls.push(hall);
      for (const p of d.draw) {
        const why = hall.refuses(p) ?? hall.ground(p, h.all);
        if (why) console.warn(p, why);
        const m = hall.mark(p);
        if (m && hall.bits.length <= (d.up ?? 1e9)) h.finish(hall, m);
      }
    }
    game.homestead.drawing = null;
    if (s.drawing) {
      const h = game.homestead;
      h.draw();
      h.choose(s.drawing.bit);
      const y = Math.max(game.ground.height(s.x, s.z), h.halls[0]?.covers(s.x, s.z) ? h.halls[0].y : 0);
      h.aimDrawing({ x: s.x, y: y + 1.62, z: s.z }, y, s.drawing.yaw, s.drawing.pitch);
    }
    if (s.works) {
      const h = game.homestead;
      h.works.length = 0;
      for (const { toil, ...w } of s.works) {
        const lot = { ...w, y: survey(h.plot!, w.x, w.z, w.turn, [], w.kind).y };
        h.works.push(lot);
        if (toil) h.toil.set(lot, toil);
      }
      h.farm.goat.tame = s.tame ?? false;
      h.farm.cat = s.tame ?? false;
      for (const w of h.works) if (tilled(w)) h.farm.bedsOf(w).forEach((b, i) => Object.assign(b, { crop: s.grown === undefined ? null : SEEDS[w.kind as Tilled][i % SEEDS[w.kind as Tilled].length]!, grown: s.grown ?? 0, wet: i % 3 ? 5 : 0 }));
      for (let i = 0; i < 200; i++) h.farm.step(0.05, s.hours, 0, s.hours > 20 ? 1 : 0, []);
    }
    if (s.falling) {
      const [x, z, t] = s.falling;
      const tree = [...woods.trees.values()].sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0]!;
      while (woods.stands(tree)) woods.chop(tree, 0.5, { x: s.x, z: s.z }, s.hours);
      woods.step(t, s.hours, []);
    }
    if (s.wreck) {
      const { spar = 0, crates = [], guests } = s.wreck;
      Object.assign(game.wreck.state, { spar, seen: true, heard: true, crates: game.wreck.state.crates.map((_, i) => crates.includes(i)) });
      game.guests.state = { how: 'shut', x: 0, z: 0, day: 1e5 };
      if (guests) {
        game.guestsModel.prepare(true);
        const house = game.homestead.homes[0];
        const camp = game.wreck.spot(CAMP.x, CAMP.z);
        Object.assign(game.guests.state, { how: guests, ...(guests === 'home' && house ? { x: house.x, z: house.z } : { x: camp.x, z: camp.z }) });
        game.hours = s.hours;
        for (let i = 0; i < (s.wreck.wait ?? 40); i++) game.guests.step(0.05, { hours: s.hours, you: Object.assign(game.player, { x: s.x, z: s.z }), mate: game.crew.mate.body, away: false });
      }
      for (let i = 0; i < 80; i++) game.wreckModel.update(0.05, game.engine);
    }
    game.step(0);
    const { boats } = game.story;
    boats.length = 1;
    for (const b of [...(s.boat?.kind ? [s.boat] : []), ...(s.moored ?? [])]) game.story.launch(b.kind!, b.x, b.z, b.turn);
    game.story.mine = s.boat?.kind ? 1 : 0;
    const { boat } = game.story;
    if (!s.boat?.kind) boat.state = newBoat();
    boat.y = 0;
    if (s.boat) {
      Object.assign(boat.state, { x: s.boat.x, z: s.boat.z, turn: s.boat.turn, aboard: true });
      Object.assign(boat, { speed: s.boat.speed, fill: 1 });
    }
    // Lets her settle on the waves of this moment.
    for (let i = 0; i < 40; i++) game.settle(1 / 30);
    boat.speed = s.boat?.speed ?? 0;
    game.step(0);
    const y = Math.max(game.ground.height(s.x, s.z), 0) + (s.up ?? 1.68);
    cam.position.set(s.x, y, s.z);
    cam.fov = s.fov ?? 62;
    cam.updateProjectionMatrix();
    if (s.at) cam.lookAt(...s.at);
    else cam.rotation.set(s.pitch ?? 0, s.yaw ?? 0, 0, 'YXZ');
    if (s.ride) {
      const back = game.cycle.out(0, SADDLE.back);
      cam.position.set(back.x, game.cycle.y + SADDLE.eye, back.z);
      cam.rotation.set(s.pitch ?? -0.16, s.yaw ?? 0, 0, 'YXZ');
    }
    for (const both of sitters) for (const f of both.values()) f.hide();
    s.people?.forEach((p, i) => {
      const own = (sitters[i] ??= new Map<Body, Figure>());
      const f = own.get(p.who) ?? new Figure(p.who);
      own.set(p.who, f);
      game.engine.built.add(f.mesh);
      game.engine.builtShadows.add(f.shadow);
      if (p.cycle) return f.stand(0, PERCH.x, PERCH.y, PERCH.z, 0, { ...IDLE, ...p.doing }, game.cyclePose);
      f.stand(0, p.x, p.y ?? game.ground.height(p.x, p.z), p.z, p.yaw, { ...IDLE, ...p.doing });
    });
    if (s.rod) {
      const { rod } = s;
      const { homestead: { angling }, crew } = game;
      cam.updateMatrixWorld();
      const at = ([fx, fz]: readonly [number, number]): { x: number; y: number; z: number } => ({ x: fx, y: heavens(s.hours).sea, z: fz });
      Object.assign(angling, { out: true, phase: rod.phase, t: rod.t, tension: rod.tension ?? 0, dip: rod.dip ?? 0, fish: rod.fish ?? null });
      if (rod.float) Object.assign(angling.float, at(rod.float));
      if (rod.mate) {
        const { mate } = crew;
        mate.body.put(rod.mate.x, game.ground.height(rod.mate.x, rod.mate.z), rod.mate.z);
        mate.body.yaw = rod.mate.yaw;
        mate.act = 'fish';
        Object.assign(angling.mate, { fishing: true, float: at(rod.mate.float), show: rod.mate.fish ? 2 : 0, fish: rod.mate.fish ?? null });
        game.crewModel.update(0, crew, cam.position, null);
      }
      game.rodModel.update(0, angling, cam, crew, game.crewModel);
    }
    row.forEach((f) => f.put(null, null));
    if (s.fishes !== undefined) {
      cam.updateMatrixWorld();
      FISH_KINDS.slice(s.fishes * 6, s.fishes * 6 + 6).forEach((kind, i) => {
        const f = (row[i] ??= new FishModel());
        game.engine.built.add(f.mesh);
        const long = kind === 'conger' ? 0.95 : 0.62;
        f.put(kind, new THREE.Matrix4().makeScale(long, long, long).setPosition(-0.98 + (i % 3) * 0.7 - (kind === 'conger' ? 0.15 : 0), 0.33 - Math.floor(i / 3) * 0.62, -1.5).premultiply(cam.matrixWorld));
      });
    }
    // The fire and the floors are those near the camera, which has only now come to its place.
    if (s.halls) for (let i = 0; i < 2; i++) game.homeModel.update(0.5, game.homestead, game.engine, [{ x: s.x, y, z: s.z }]);
    if (s.chopping !== undefined) {
      cam.updateMatrixWorld();
      game.homestead.busy = { with: 'axe', phase: s.chopping };
      game.woodsModel.update(1, game.homestead, cam);
    }
    game.engine.render(heavens(game.hours), true);
    game.engine.render(heavens(game.hours), true);
  };
  Object.assign(window, { tidewright: { game, shoot, Sound } });
  if (still) document.documentElement.dataset.ready = 'yes';
  else game.start();
}

function tideTimes(hours: number): string {
  const { low, high } = nextTides(hours);
  return `Next low water ${clockText(low)}, high water ${clockText(high)}. `;
}

function tideText(hours: number, rough: boolean): string {
  const now = heavens(hours).sea;
  const soon = heavens(hours + 0.1).sea;
  const way = soon > now ? 'coming in' : 'going out';
  if (now < -0.65) return 'Low water. The causeway is dry.';
  // A rough idea for everyone; the dial on Merrow Rock gives the hour.
  const { low } = nextTides(hours);
  const h = low % 24;
  const part = h < 5 ? 'in the night' : h < 11 ? 'in the morning' : h < 14 ? 'about noon' : h < 18 ? 'in the afternoon' : h < 22 ? 'in the evening' : 'late at night';
  return `${now > 0.65 ? 'High water.' : `The tide is ${way}.`}${now < -0.25 ? ' The causeway is dry.' : ''}${rough ? ` Low water comes ${part}.` : ''}`;
}

main().catch((reason: unknown) => {
  console.error(reason);
  note.textContent = `The island could not be built: ${reason instanceof Error ? reason.message : String(reason)}`;
});
