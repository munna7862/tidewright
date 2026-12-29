import type { Shot } from '../src/main.ts';

/** Places and hours worth looking at after every change to the picture. */
export const VIEWS: Record<string, Shot> = {
  'bay-morning': { x: 40, z: 676, yaw: 0.25, pitch: 0.03, hours: 8.4 },
  'mill-noon': { x: -350, z: 440, at: [-120, 90, -300], up: 3, hours: 12.5 },
  'tarn-evening': { x: 150, z: 40, at: [120, 90, -300], up: 4, hours: 18.6 },
  'cliff-west': { x: -690, z: -230, at: [-560, 70, -330], up: 12, hours: 16 },
  'summit-sunset': { x: -34, z: -330, at: [-600, 60, 300], up: 3, hours: 19.6 },
  'bay-night': { x: 40, z: 676, yaw: 0.25, pitch: 0.12, hours: 23.3 },
  'moon-sea': { x: 60, z: 690, at: [-100, 60, 1500], up: 2, hours: 23.8 },
  'surf': { x: 30, z: 712, at: [-200, 2, 860], up: 1.7, hours: 9.2, time: 63 },
  'surf-sunset': { x: 60, z: 716, at: [-900, 0, 800], up: 1.7, hours: 18.9, time: 63 },
  'tarn': { x: 210, z: -20, at: [130, 80, -300], up: 1.7, hours: 9 },
  'river': { x: 446, z: 292, at: [470, 20, 370], up: 3, hours: 13 },
  'causeway': { x: 780, z: 640, at: [905, 12, 716], up: 3, hours: 10.5 },
  'cliff-sea': { x: -790, z: 60, at: [-900, 0, -200], up: 6, hours: 15 },
  'outlet': { x: 206, z: -4, at: [225, 60, 30], up: 4, hours: 10 },
  'mouth-low': { x: 520, z: 400, at: [640, 0, 470], up: 3, hours: 18 },
  'crag': { x: 60, z: -190, at: [-10, 200, -350], up: 3, hours: 10.5 },
  'wood': { x: 440, z: -150, yaw: -0.3, pitch: 0.02, hours: 9 },
  'valley': { x: 330, z: 236, at: [240, 40, 90], up: 2.2, hours: 16.5 },
  'meadow': { x: -60, z: 420, yaw: 0.2, pitch: -0.05, hours: 17.5 },
  'trees': { x: -300, z: 440, at: [-330, 40, 300], up: 3, hours: 11 },
  'above': { x: 300, z: 1150, at: [0, 20, 0], up: 420, hours: 10 },
  'path-close': { x: -210, z: 566, at: [-268, 24, 500], hours: 9.5 },
};
