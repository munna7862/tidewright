import { clamp, smoothstep, TAU } from '../core/math.ts';

export type Vec3 = [number, number, number];

/** A whole day on Skerrow takes this many real seconds. */
export const DAY_SECONDS = 24 * 60;
const LATITUDE = (56 * Math.PI) / 180;
/** Late spring: long evenings, short blue nights. */
const SUN_TILT = (13 * Math.PI) / 180;
const MOON_TILT = (9 * Math.PI) / 180;
/** Island days from one full moon to the next. */
const MOON_MONTH = 12;

/** Direction towards something in the sky. x east, y up, z south. */
function skyDirection(hourAngle: number, tilt: number): Vec3 {
  const up = Math.sin(LATITUDE) * Math.sin(tilt) + Math.cos(LATITUDE) * Math.cos(tilt) * Math.cos(hourAngle);
  const east = -Math.cos(tilt) * Math.sin(hourAngle);
  const north = Math.cos(LATITUDE) * Math.sin(tilt) - Math.sin(LATITUDE) * Math.cos(tilt) * Math.cos(hourAngle);
  return [east, up, -north];
}

export interface Heavens {
  sun: Vec3;
  moon: Vec3;
  /** Part of the moon that is lit, 0 to 1. */
  moonLit: number;
  /** Metres above the mean sea level. */
  sea: number;
  /** 0 by day, 1 when it is fully dark. */
  night: number;
}

/** `hours` counts from midnight before the first day and keeps growing. */
export function heavens(hours: number): Heavens {
  const day = hours / 24;
  const sunAngle = ((hours % 24) / 24) * TAU - Math.PI;
  // 0 at new moon, half a turn at full. The first night has a nearly full moon.
  const phase = ((day / MOON_MONTH + 0.46) % 1) * TAU;
  const moonAngle = sunAngle - phase;
  const sun = skyDirection(sunAngle, SUN_TILT);
  const moon = skyDirection(moonAngle, MOON_TILT);
  // The moon lifts the sea twice a day, and the sun helps or hinders: springs and neaps.
  const sea = 0.82 * Math.cos(2 * moonAngle) + 0.2 * Math.cos(2 * sunAngle);
  return {
    sun, moon, sea,
    moonLit: clamp((1 - Math.cos(phase)) / 2),
    night: smoothstep(0.02, -0.2, sun[1]),
  };
}

/** When the sea next stands lowest and highest after `hours`. */
export function nextTides(hours: number): { low: number; high: number } {
  const step = 0.05;
  const at = (h: number): number => heavens(h).sea;
  let [low, high] = [NaN, NaN];
  for (let h = hours + step; Number.isNaN(low) || Number.isNaN(high); h += step) {
    const [a, b, c] = [at(h - step), at(h), at(h + step)];
    if (Number.isNaN(low) && b <= a && b < c) low = h;
    if (Number.isNaN(high) && b >= a && b > c) high = h;
  }
  return { low, high };
}

export function clockText(hours: number): string {
  const minutes = Math.floor((((hours % 24) + 24) % 24) * 60);
  return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}
