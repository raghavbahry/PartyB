// The routines: what each prop is, the poses that belong to it, and how they follow each other.

import { Q, V } from './rig.js';

const Y = [0, 1, 0];

// ---------------------------------------------------------------------- things to hold
export const POLE = { orbit: true, thick: 0.021, point: (a, root) => ({ p: [0, (a.on ?? 0) + root[1], 0], bar: Y }) };
// ---------------------------------------------------------------------- the pole
// `at` is where the pole stands as she sees it. Heights of hands are measured from her hips.
const poles = {
  stand: { floor: 1, at: [0.3, 0.04], y: 0.9, pelvis: { up: [0.14, 1, 0.02], fwd: [-0.22, 0, 1] }, chest: { up: [-0.1, 1, -0.05], fwd: [0.1, 0, 1] }, head: { up: [0.08, 1, 0], fwd: [0.05, 0, 1] }, legL: { t: [0.05, -1, 0.02], s: [0.02, -1, -0.03], flat: true, toe: [0.25, 1] }, legR: { t: [-0.16, -0.9, 0.42], s: [0.08, -0.92, -0.34], p: 0.75 }, armL: { on: 0.62, el: [0.6, -0.5, -0.5] }, armR: { t: [-0.62, -0.72, -0.3], f: [0.72, -0.5, 0.46], h: [0.6, -0.5, 0.3] }, show: -0.25 },
  hair: { floor: 1, at: [0.3, 0.04], y: 0.9, pelvis: { up: [-0.13, 1, 0.02], fwd: [0.2, 0, 1] }, chest: { up: [0.12, 1, -0.12], fwd: [-0.1, 0.1, 1] }, head: { up: [-0.12, 1, -0.25], fwd: [-0.2, 0.2, 1] }, legR: { t: [-0.06, -1, 0.0], s: [-0.02, -1, -0.03], flat: true, toe: [-0.25, 1] }, legL: { t: [0.1, -0.9, 0.42], s: [-0.08, -0.92, -0.34], p: 0.75 }, armL: { on: 0.66, el: [0.6, -0.5, -0.5] }, armR: { t: [-0.65, 0.66, 0.25], f: [0.72, 0.42, -0.42] }, show: 0.2 },
  lean: { floor: 1, at: [0.62, 0.02], y: 0.9, pelvis: { up: [-0.28, 1, 0], fwd: [0, 0, 1] }, chest: { up: [-0.52, 0.9, -0.12], fwd: [0.12, 0.08, 1] }, head: { up: [-0.5, 0.75, -0.45], fwd: [-0.15, 0.5, 1] }, legL: { t: [0.24, -1, 0.03], s: [0.24, -1, 0], flat: true, toe: [0.3, 1] }, legR: { t: [-0.1, -0.93, 0.34], s: [-0.05, -0.8, -0.6], p: 0.8 }, armL: { on: 0.5, el: [0, -1, -0.2] }, armR: { t: [-0.85, -0.1, -0.35], f: [-0.9, 0.25, -0.1] }, show: 0.1 },
  arch: { floor: 1, at: [0.03, 0.36], y: 0.88, pelvis: { up: [0, 1, -0.02], fwd: [0, 0.1, 1] }, chest: { up: [0, 0.78, -0.62], fwd: [0, 0.5, 0.85] }, head: { up: [0, 0.35, -0.95], fwd: [0, 0.95, 0.3] }, legL: { t: [0.1, -1, 0.1], s: [0.06, -1, -0.1], flat: true, toe: [0.2, 1] }, legR: { t: [-0.16, -0.62, 0.78], s: [-0.02, -0.95, -0.12], p: 0.8 }, armL: { on: 0.46, el: [0.7, -0.6, 0] }, armR: { on: 0.6, el: [-0.7, -0.6, 0] }, show: 1.25 },
  back: { floor: 1, at: [0.0, -0.17], y: 0.9, pelvis: { up: [0.08, 1, 0.05], fwd: [0.2, 0, 1] }, chest: { up: [-0.06, 1, -0.06], fwd: [0, 0, 1] }, head: { up: [0.2, 1, -0.1], fwd: [0.3, 0.05, 1] }, legL: { t: [0.05, -1, 0.1], s: [0.03, -1, 0.0], flat: true, toe: [0.2, 1] }, legR: { t: [0.02, -0.92, 0.4], s: [-0.06, -0.95, -0.28], p: 0.7 }, armL: { on: 0.72, el: [0.9, 0.2, 0.3] }, armR: { on: 0.8, el: [-0.9, 0.2, 0.3] }, show: 0 },
  low: { floor: 1, at: [0.0, -0.2], y: 0.42, pelvis: { up: [0.1, 1, 0.22], fwd: [0.75, 0, 0.8] }, chest: { up: [0.0, 1, 0.1], fwd: [0.35, 0, 1] }, head: { up: [0.05, 1, 0], fwd: [0, 0.05, 1] }, legL: { t: [0.7, 0.12, 0.75], s: [0.08, -1, -0.3], flat: true, toe: [0.75, 0.7] }, legR: { t: [0.62, 0.02, 0.82], s: [-0.12, -1, -0.42], flat: true, toe: [0.75, 0.7] }, armL: { on: 0.92, el: [0.9, 0.3, 0.3] }, armR: { t: [-0.35, -0.55, 0.75], f: [0.8, -0.1, 0.5] }, show: -0.35 },
  walk0: { floor: 1, at: [0.55, 0.0], y: 0.9, pelvis: { up: [-0.06, 1, 0.02], fwd: [0.15, 0, 1] }, chest: { up: [-0.14, 1, -0.05], fwd: [-0.1, 0, 1] }, head: { up: [-0.05, 1, 0], fwd: [-0.5, 0.05, 1] }, legL: { t: [0.02, -0.93, 0.36], s: [0.0, -1, 0.1], flat: true, toe: [0.1, 1] }, legR: { t: [0.03, -0.97, -0.25], s: [0.02, -0.78, -0.62], p: 0.75 }, armL: { on: 0.55, el: [0.2, -1, -0.3] }, armR: { t: [-0.45, -0.85, 0.1], f: [-0.35, -0.8, 0.5] } },
  walk1: { floor: 1, at: [0.55, 0.0], y: 0.93, pelvis: { up: [0.1, 1, 0.02], fwd: [0, 0, 1] }, chest: { up: [-0.16, 1, -0.05], fwd: [0, 0, 1] }, head: { up: [-0.05, 1, 0], fwd: [-0.5, 0.05, 1] }, legL: { t: [0.05, -1, 0.02], s: [0.03, -1, -0.03], flat: true, toe: [0.1, 1] }, legR: { t: [-0.06, -0.85, 0.52], s: [0.02, -0.72, -0.72], p: 0.85 }, armL: { on: 0.55, el: [0.2, -1, -0.3] }, armR: { t: [-0.5, -0.84, -0.1], f: [-0.4, -0.85, 0.3] } },
  walk2: { floor: 1, at: [0.55, 0.0], y: 0.9, pelvis: { up: [-0.1, 1, 0.02], fwd: [-0.15, 0, 1] }, chest: { up: [-0.14, 1, -0.05], fwd: [0.1, 0, 1] }, head: { up: [-0.05, 1, 0], fwd: [-0.5, 0.05, 1] }, legR: { t: [-0.02, -0.93, 0.36], s: [0.0, -1, 0.1], flat: true, toe: [-0.1, 1] }, legL: { t: [-0.03, -0.97, -0.25], s: [-0.02, -0.78, -0.62], p: 0.75 }, armL: { on: 0.55, el: [0.2, -1, -0.3] }, armR: { t: [-0.45, -0.85, -0.3], f: [-0.4, -0.85, 0.05] } },
  walk3: { floor: 1, at: [0.55, 0.0], y: 0.93, pelvis: { up: [-0.14, 1, 0.02], fwd: [0, 0, 1] }, chest: { up: [-0.12, 1, -0.05], fwd: [0, 0, 1] }, head: { up: [-0.05, 1, 0], fwd: [-0.5, 0.05, 1] }, legR: { t: [-0.05, -1, 0.02], s: [-0.03, -1, -0.03], flat: true, toe: [-0.1, 1] }, legL: { t: [0.06, -0.85, 0.52], s: [-0.02, -0.72, -0.72], p: 0.85 }, armL: { on: 0.55, el: [0.2, -1, -0.3] }, armR: { t: [-0.5, -0.84, -0.1], f: [-0.4, -0.85, 0.3] } },
  // in the air
  reach: { floor: 0.6, at: [0.34, 0.16], y: 0.95, pelvis: { up: [0.05, 1, 0.05], fwd: [0.3, 0, 1] }, chest: { up: [0.05, 1, 0.02], fwd: [0.3, 0, 1] }, head: { fwd: [0.4, 0.3, 1] }, legL: { t: [0.1, -0.8, 0.6], s: [0.05, -0.8, -0.6], p: 0.9 }, legR: { t: [-0.05, -1, -0.05], s: [0, -1, -0.05], p: 0.6 }, armL: { on: 0.92, el: [0.6, 0, -0.6] }, armR: { on: 0.78, el: [-0.7, -0.5, 0.2] } },
  hook: { at: [0.17, 0.35], y: 1.2, pelvis: { up: [-0.06, 1, -0.12], fwd: [0.1, 0, 1] }, chest: { up: [-0.12, 0.96, -0.3], fwd: [0.2, 0.3, 1] }, head: { up: [-0.2, 0.8, -0.6], fwd: [0, 0.6, 1] }, legL: { t: [0.18, -0.05, 1], s: [0.42, -0.5, -0.8], p: 1 }, legR: { t: [-0.18, -0.72, -0.62], s: [-0.1, -0.2, -1], p: 1 }, armL: { on: 0.74, el: [0.8, -0.3, -0.2] }, armR: { on: 0.42, el: [-0.8, -0.5, 0] } },
  open: { at: [0.17, 0.35], y: 1.2, pelvis: { up: [-0.14, 1, -0.12], fwd: [0, 0, 1] }, chest: { up: [-0.4, 0.86, -0.42], fwd: [0.05, 0.42, 1] }, head: { up: [-0.5, 0.55, -0.75], fwd: [-0.2, 0.8, 0.7] }, legL: { t: [0.18, -0.05, 1], s: [0.42, -0.5, -0.8], p: 1 }, legR: { t: [-0.28, -0.6, -0.75], s: [-0.24, -0.45, -0.95], p: 1 }, armL: { on: 0.62, el: [0.8, -0.3, -0.2] }, armR: { t: [-0.9, 0.2, -0.35], f: [-0.85, 0.5, -0.1] } },
  chair: { at: [0.25, 0.17], y: 1.18, pelvis: { up: [-0.05, 1, -0.1], fwd: [0, 0, 1] }, chest: { up: [-0.12, 1, -0.1], fwd: [0.1, 0, 1] }, head: { up: [-0.1, 1, -0.1], fwd: [-0.45, 0.08, 1] }, legL: { t: [0.02, 0.1, 1], s: [0.0, -1, 0.14], p: 1 }, legR: { t: [-0.02, 0.2, 1], s: [0.05, -0.95, 0.3], p: 1 }, armL: { on: 0.76, el: [0.8, -0.2, -0.4] }, armR: { on: 0.28, el: [-0.5, -0.8, 0.2] } },
  fire: { at: [0.02, 0.21], y: 1.2, pelvis: { up: [0, 1, -0.22], fwd: [0, 0, 1] }, chest: { up: [0, 0.93, -0.38], fwd: [0, 0.3, 1] }, head: { up: [0, 0.8, -0.6], fwd: [0, 0.6, 1] }, legL: { t: [0.3, 0.02, 0.95], s: [-0.36, -0.86, -0.4], p: 1 }, legR: { t: [-0.3, 0.08, 0.95], s: [0.36, -0.9, -0.2], p: 1 }, armL: { on: 0.55, el: [0.8, -0.6, 0] }, armR: { on: 0.7, el: [-0.8, -0.6, 0] } },
  climbA: { at: [0.02, 0.19], y: 1.2, pelvis: { up: [0, 1, -0.12], fwd: [0, 0, 1] }, chest: { up: [0, 1, 0.02], fwd: [0, 0, 1] }, head: { up: [0, 0.95, -0.35], fwd: [0, 0.45, 1] }, legL: { t: [0.24, 0.3, 0.9], s: [-0.24, -0.95, -0.28], p: 0.9 }, legR: { t: [-0.24, 0.2, 0.92], s: [0.26, -0.95, -0.12], p: 0.7 }, armL: { on: 0.84, el: [0.6, -0.4, 0] }, armR: { on: 0.98, el: [-0.6, -0.4, 0] } },
  climbB: { at: [0.02, 0.17], y: 1.5, pelvis: { up: [0, 1, 0.0], fwd: [0, 0, 1] }, chest: { up: [0, 0.97, -0.2], fwd: [0, 0.2, 1] }, head: { up: [0, 0.9, -0.45], fwd: [0, 0.5, 1] }, legL: { t: [0.16, -0.94, 0.42], s: [-0.18, -0.98, 0.08], p: 0.9 }, legR: { t: [-0.16, -0.9, 0.5], s: [0.2, -0.98, 0.0], p: 0.8 }, armL: { on: 0.42, el: [0.8, -0.5, -0.1] }, armR: { on: 0.56, el: [-0.8, -0.5, -0.1] } },
  sit: { at: [0.03, 0.15], y: 1.35, pelvis: { up: [0, 1, -0.1], fwd: [0, 0, 1] }, chest: { up: [-0.06, 1, -0.16], fwd: [0.05, 0.1, 1] }, head: { up: [-0.1, 1, -0.1], fwd: [-0.55, 0.1, 1] }, legL: { t: [-0.06, 0.16, 1], s: [-0.24, -0.75, 0.7], p: 1 }, legR: { t: [0.06, 0.02, 1], s: [0.24, -0.9, 0.42], p: 1 }, armL: { on: 0.4, el: [0.8, -0.6, 0] }, armR: { t: [-0.8, 0.15, -0.35], f: [-0.75, 0.65, 0.2] } },
  layback: { at: [0.03, 0.15], y: 1.35, pelvis: { up: [0, 0.62, -0.8], fwd: [0, 0.75, 0.66] }, chest: { up: [0, -0.35, -1], fwd: [0, 1, -0.3] }, head: { up: [0, -0.75, -0.7], fwd: [0, 0.7, -0.75] }, legL: { t: [-0.06, 0.2, 1], s: [-0.22, -0.62, 0.8], p: 1 }, legR: { t: [0.06, 0.06, 1], s: [0.22, -0.8, 0.55], p: 1 }, armL: { t: [0.55, -0.45, -0.75], f: [0.3, -0.75, -0.6] }, armR: { t: [-0.5, -0.5, -0.75], f: [-0.2, -0.9, -0.4] } },
  invert: { at: [0.0, 0.13], y: 1.38, pelvis: { up: [0, -1, -0.16], fwd: [0, -0.16, 1] }, chest: { up: [0, -0.94, -0.4], fwd: [0, -0.4, 0.94] }, head: { up: [0, -0.85, -0.6], fwd: [0, -0.6, 0.85] }, legL: { t: [-0.05, 0.98, 0.2], s: [0.16, 1, -0.04], p: 1, k: [0, -0.2, 1] }, legR: { t: [0.05, 0.98, 0.16], s: [-0.16, 1, 0.02], p: 1, k: [0, -0.2, 1] }, armL: { t: [-0.9, -0.2, -0.25], f: [-0.9, -0.5, 0.1] }, armR: { t: [0.9, -0.2, -0.25], f: [0.9, -0.5, 0.1] } },
  gemini: { at: [-0.1, 0.32], y: 1.42, pelvis: { up: [0.2, -0.85, -0.5], fwd: [0, -0.5, 0.86] }, chest: { up: [0.3, -0.9, -0.42], fwd: [0, -0.42, 0.9] }, head: { up: [0.3, -0.75, -0.7], fwd: [0, -0.8, 0.6] }, legL: { t: [-0.1, 0.35, 1], s: [-0.35, 0.05, -0.9], p: 1 }, legR: { t: [0.35, 0.92, -0.1], s: [0.3, 0.9, -0.35], p: 1, k: [0, -0.1, 1] }, armL: { t: [-0.8, -0.45, 0.2], f: [-0.6, -0.8, 0.35] }, armR: { t: [0.75, -0.55, -0.1], f: [0.85, -0.3, 0.3] } },
  flag: { at: [0.8, 0.02], y: 1.32, pelvis: { up: [1, 0.05, 0.02], fwd: [0, 0.1, 1] }, chest: { up: [1, 0.12, 0.0], fwd: [0, 0.1, 1] }, head: { up: [0.95, 0.4, 0], fwd: [-0.1, 0.1, 1] }, legR: { t: [-1, 0.3, 0.18], s: [-1, 0.34, 0.02], p: 1, k: [0, 0.1, 1] }, legL: { t: [-1, -0.16, -0.2], s: [-0.9, 0.02, -0.55], p: 1 }, armR: { on: 0.52, el: [-0.3, 0.6, -0.6], lift: 0.3 }, armL: { on: -0.44, el: [-0.4, -0.6, -0.5], lift: 0.1 } },
  flagB: { at: [0.8, 0.02], y: 1.32, pelvis: { up: [1, -0.04, 0.02], fwd: [0, 0.1, 1] }, chest: { up: [1, 0.08, 0.0], fwd: [0, 0.1, 1] }, head: { up: [0.95, 0.35, 0], fwd: [-0.2, 0.1, 1] }, legR: { t: [-0.95, 0.42, -0.1], s: [-0.75, -0.2, -0.65], p: 1 }, legL: { t: [-1, -0.02, 0.28], s: [-1, 0.02, 0.22], p: 1, k: [0, 0.1, 1] }, armR: { on: 0.52, el: [-0.3, 0.6, -0.6], lift: 0.3 }, armL: { on: -0.44, el: [-0.4, -0.6, -0.5], lift: 0.1 } },
};
for (const p of Object.values(poles)) p.hands ||= ['L', 'R'].map((s) => (p[`arm${s}`].on !== undefined ? 'bar' : 'ballet'));

export const POLE_ACT = {
  snap: 0.35, groove: 1,
  prop: POLE, poses: poles, home: 'floor', onDrop: { floor: 'leap', air: (up) => (up < 0.1 ? 'plunge' : 'slip') },
  moves: {
    pose: { from: 'floor', beats: 8, keys: [[0, 'stand', 2], [4, 'hair', 2]], slow: 1.2, drop: 0 },
    walk: { from: 'floor', beats: 8, step: 0.36, keys: [0, 1, 2, 3, 4, 5, 6, 7].map((b) => [b, `walk${b % 4}`, 1.15]), slow: 1, drop: 0 },
    lean: { from: 'floor', beats: 8, keys: [[0, 'lean', 2.5], [4, 'stand', 2], [6, 'lean', 2]], slow: 1.3, drop: 0 },
    arch: { from: 'floor', beats: 8, keys: [[0, 'arch', 3], [5, 'stand', 2.5]], slow: 1.2, drop: 0 },
    slide: { from: 'floor', beats: 12, keys: [[0, 'back', 2], [3, 'low', 3], [8, 'back', 3]], slow: 1.3, drop: 0 },
    mount: { from: 'floor', to: 'air', beats: 8, spin: 1.1, keys: [[0, 'reach', 1], [1, 'hook', 1.5, { y: 1.3 }], [4, 'open', 2, { y: 1.18, yd: 4 }]], odds: 1.4, build: 0.3, slow: 0.5 },
    chairUp: { from: 'floor', to: 'air', beats: 8, spin: 1.2, keys: [[0, 'reach', 1], [1, 'chair', 1.5, { y: 1.32 }], [4, 'hook', 2, { y: 1.2, yd: 4 }]], odds: 1.2, build: 0.3, slow: 0.4 },
    leap: { from: 'floor', to: 'air', beats: 8, spin: 1.9, keys: [[0, 'hook', 0.8, { y: 1.42 }], [2, 'open', 1.5, { y: 1.3, yd: 6 }], [6, 'chair', 1.5]], odds: 0.2, drop: 3, slow: 0 },
    rise: { from: 'floor', to: 'air', beats: 8, spin: 0.35, keys: [[0, 'reach', 1], [1, 'climbA', 1, { y: 0.98 }], [2, 'climbB', 1.5, { y: 1.24 }], [4, 'climbA', 1.2, { y: 1.26 }], [6, 'climbB', 1.5, { y: 1.48 }]], build: 3, drop: 0 },
    hook: { from: 'air', beats: 8, spin: 1.1, keys: [[0, 'hook', 2, { y: 1.35 }], [4, 'open', 2, { y: 1.2, yd: 4 }]], slow: 0.8 },
    chair: { from: 'air', beats: 8, spin: 1.3, keys: [[0, 'chair', 2, { y: 1.4, yd: 2 }], [4, 'chair', 1, { y: 1.18, yd: 4 }]] },
    climb: { from: 'air', beats: 8, spin: 0.5, keys: [[0, 'climbA', 1.5, { y: 1.1 }], [2, 'climbB', 1.5, { y: 1.32 }], [4, 'climbA', 1.2, { y: 1.32 }], [6, 'climbB', 1.5, { y: 1.5 }]], build: 3, odds: 0.7 },
    sit: { from: 'air', beats: 12, spin: 0.7, keys: [[0, 'sit', 2.5, { y: 1.42 }], [5, 'layback', 3, { y: 1.4 }], [10, 'sit', 2.5, { y: 1.4 }]], slow: 2 },
    invert: { from: 'air', beats: 12, spin: 0.9, keys: [[0, 'sit', 1.5, { y: 1.45 }], [2, 'layback', 2, { y: 1.45 }], [4, 'invert', 2.5, { y: 1.42 }], [9, 'gemini', 2]], build: 2.6, slow: 1 },
    gemini: { from: 'air', beats: 8, spin: 1.2, keys: [[0, 'gemini', 2.5], [5, 'hook', 2.5, { y: 1.3 }]], slow: 0.7 },
    flag: { from: 'air', beats: 8, spin: 1.2, keys: [[0, 'flag', 2, { y: 1.35 }], [4, 'flagB', 2, { y: 1.35 }]], drop: 2, slow: 0.15 },
    plunge: { from: 'air', beats: 8, spin: 2.1, keys: [[0, 'invert', 0.9, { y: 1.12, yd: 0.9 }], [3, 'flag', 1.6, { y: 1.3 }]], odds: 0.15, drop: 3, slow: 0 },
    slip: { from: 'air', beats: 8, spin: 2.1, keys: [[0, 'fire', 0.8, { y: 0.98, yd: 0.9 }], [2, 'hook', 1.5, { y: 1.15 }], [5, 'flag', 2, { y: 1.3 }]], odds: 0.1, drop: 1.5, slow: 0 },
    down: { from: 'air', to: 'floor', beats: 8, spin: 0.9, keys: [[0, 'fire', 2.4, { y: 1.35 }], [2.5, 'fire', 1, { y: 0.98, yd: 2.5 }], [5.5, 'lean', 2.2]], odds: 0.8, slow: 1.1, drop: 0 },
  },
};

// ---------------------------------------------------------------------- the hoop
// It flies: `dy` is how far her hips are from its centre, so the ring goes where she goes.
export const RING = 0.5;
export const HOOP = { orbit: false, thick: 0.017, point: (a, root, ctx) => { const u = a.ang, side = Math.abs(Math.sin(u)) > 0.45, t = side ? (Math.sin(u) > 0 ? [-Math.cos(u), Math.sin(u), 0] : [Math.cos(u), -Math.sin(u), 0]) : [a.s === 'L' ? -1 : 1, 0, 0]; return { p: [RING * Math.sin(u), ctx.cy + RING * Math.cos(u), 0], bar: V.unit(t) }; } };
const hoops = {
  sit: { at: [0, 0.03], y: 1.1, dy: -0.4, pelvis: { up: [0.04, 1, -0.06], fwd: [0, 0, 1] }, chest: { up: [-0.06, 1, -0.12], fwd: [0.08, 0.05, 1] }, head: { up: [0.12, 1, -0.05], fwd: [0.1, 0.05, 1] }, legL: { t: [0.02, -0.02, 1], s: [-0.08, -1, 0.05], p: 1 }, legR: { t: [0.1, 0.14, 1], s: [0.2, -0.95, 0.25], p: 1 }, armL: { ang: 0.92, on: 0, el: [0.7, -0.7, 0] }, armR: { ang: -0.72, on: 0, el: [-0.7, -0.6, -0.2] } },
  salute: { at: [0.02, 0.04], y: 1.1, dy: -0.4, pelvis: { up: [-0.1, 1, -0.16], fwd: [0.1, 0, 1] }, chest: { up: [-0.42, 0.9, -0.28], fwd: [0.1, 0.25, 1] }, head: { up: [-0.55, 0.75, -0.4], fwd: [-0.15, 0.45, 1] }, legL: { t: [0.04, 0.0, 1], s: [0.02, -0.45, 0.9], p: 1 }, legR: { t: [0.0, 0.34, 0.95], s: [0.05, -0.9, -0.25], p: 1 }, armL: { ang: 0.6, on: 0, el: [0.7, -0.6, 0] }, armR: { t: [-0.9, 0.05, -0.2], f: [-0.8, 0.55, 0.1] } },
  moon: { at: [-0.03, 0.0], y: 1.1, dy: -0.385, pelvis: { up: [-0.74, 0.62, 0.0], fwd: [0.4, 0.55, 0.74] }, chest: { up: [-0.36, 0.93, 0.02], fwd: [0.5, 0.2, 0.85] }, head: { up: [-0.02, 1, -0.05], fwd: [0.35, 0.05, 1] }, legL: { t: [0.86, 0.42, 0.2], s: [0.8, 0.3, 0.05], p: 1 }, legR: { t: [0.5, 0.86, 0.26], s: [0.72, -0.62, 0.05], p: 1 }, armL: { ang: 0.12, on: 0, el: [0.2, -0.4, 1] }, armR: { t: [-0.62, -0.78, 0.14], f: [-0.4, -0.92, 0.2] } },
  hang: { at: [0.0, 0.0], y: 1.02, dy: -0.89, pelvis: { up: [0, -1, -0.16], fwd: [0, -0.16, 1] }, chest: { up: [0, -0.93, -0.42], fwd: [0, -0.42, 0.93] }, head: { up: [0, -0.8, -0.7], fwd: [0, -0.7, 0.8] }, legL: { t: [-0.06, 1, 0.12], s: [-0.02, 0.02, -1], p: 1, k: [0, 0.1, 1] }, legR: { t: [0.06, 1, 0.12], s: [0.02, -0.2, -1], p: 1, k: [0, 0.1, 1] }, armL: { t: [-0.85, -0.4, 0.05], f: [-0.7, -0.8, 0.3] }, armR: { t: [0.85, -0.4, 0.05], f: [0.7, -0.8, 0.3] } },
  one: { at: [0.0, 0.02], y: 1.02, dy: -0.88, pelvis: { up: [0.12, -1, -0.2], fwd: [0, -0.2, 1] }, chest: { up: [0.3, -0.9, -0.5], fwd: [0, -0.5, 0.9] }, head: { up: [0.3, -0.75, -0.75], fwd: [0, -0.75, 0.75] }, legL: { t: [-0.08, 1, 0.1], s: [-0.05, -0.1, -1], p: 1, k: [0, 0.1, 1] }, legR: { t: [0.62, 0.5, 0.6], s: [0.7, 0.42, 0.5], p: 1, k: [0, 0.6, 0.8] }, armL: { t: [-0.55, -0.85, -0.1], f: [-0.2, -1, 0.1] }, armR: { t: [0.9, -0.25, -0.1], f: [0.95, 0.1, 0.1] } },
  drape: { at: [0.0, 0.1], y: 1.18, dy: -0.36, pelvis: { up: [0, 0.05, -1], fwd: [0, 1, 0.05] }, chest: { up: [0, -0.86, -0.5], fwd: [0, 0.5, -0.86] }, head: { up: [0, -0.95, 0.1], fwd: [0, -0.1, -1] }, legL: { t: [0.05, 0.08, 1], s: [0.0, -0.72, 0.72], p: 1 }, legR: { t: [-0.05, 0.42, 0.9], s: [0.0, -0.9, 0.35], p: 1 }, armL: { t: [0.4, -0.9, 0.1], f: [0.15, -1, 0.15] }, armR: { t: [-0.4, -0.85, -0.2], f: [-0.25, -1, 0.1] } },
  under: { at: [0.0, 0.0], y: 0.98, dy: -1.52, pelvis: { up: [0, 1, 0.14], fwd: [0.35, 0, 1] }, chest: { up: [0, 1, -0.14], fwd: [0.1, 0.1, 1] }, head: { up: [0, 0.9, -0.4], fwd: [0, 0.4, 1] }, legL: { t: [0.1, -0.5, 0.86], s: [0.05, -0.62, -0.75], p: 1 }, legR: { t: [-0.05, -0.92, -0.35], s: [0.0, -0.55, -0.85], p: 1 }, armL: { ang: 2.75, on: 0, el: [0.7, 0, 0.3] }, armR: { ang: -2.75, on: 0, el: [-0.7, 0, 0.3] } },
};
for (const p of Object.values(hoops)) p.hands = ['L', 'R'].map((s) => (p[`arm${s}`].ang !== undefined ? 'bar' : 'ballet'));
export const HOOP_ACT = {
  snap: 0.25, groove: 0.8,
  flies: true, prop: HOOP, poses: hoops, home: 'air', onDrop: { air: 'release' },
  moves: {
    sit: { from: 'air', beats: 8, spin: 0.7, keys: [[0, 'sit', 2.5, { y: 1.08 }], [4, 'salute', 2.5, { y: 1.12 }]], slow: 1.2 },
    moon: { from: 'air', beats: 12, spin: 0.6, keys: [[0, 'moon', 3, { y: 1.1 }], [8, 'sit', 2.5, { y: 1.1 }]], slow: 1.6 },
    hang: { from: 'air', beats: 12, spin: 0.9, keys: [[0, 'salute', 2, { y: 1.2 }], [2, 'hang', 3, { y: 1.02 }], [6, 'one', 2.5, { y: 1.02 }]], slow: 0.8 },
    drape: { from: 'air', beats: 12, spin: 0.7, keys: [[0, 'drape', 3, { y: 1.22 }], [8, 'sit', 3, { y: 1.12 }]], slow: 1.6 },
    under: { from: 'air', beats: 8, spin: 1.1, keys: [[0, 'under', 2.5, { y: 0.98 }], [5, 'sit', 2.5, { y: 1.14 }]], slow: 0.6 },
    fly: { from: 'air', beats: 8, spin: 1.6, keys: [[0, 'sit', 2, { y: 1.2, yd: 8 }], [4, 'moon', 2, { y: 1.42, yd: 4 }]], build: 4, slow: 0, odds: 0.4 },
    release: { from: 'air', beats: 8, spin: 2.1, keys: [[0, 'hang', 1.3, { y: 1.0, yd: 1.2 }], [3, 'one', 1.5, { y: 1.02 }]], odds: 0.2, drop: 3, slow: 0 },
  },
};

// ---------------------------------------------------------------------- two lengths of silk
// `silk` names what each length runs past on its way down, from the ceiling to the loose tail.
const SKY = 4.4;
export const SILKS = { orbit: false, thick: 0.022, top: (s) => [s === 'L' ? 0.07 : -0.07, SKY, 0], point: (a, root) => { const p = [a.x ?? (a.s === 'L' ? 0.08 : -0.08), root[1] + a.on, a.z ?? 0]; return { p, bar: V.unit(V.sub([p[0] * 0.3, SKY, 0], p)) }; } };
const silken = {
  hold: { at: [0, 0.05], y: 1.12, pelvis: { up: [0.05, 1, 0.06], fwd: [0.15, 0, 1] }, chest: { up: [0, 1, -0.18], fwd: [0, 0.1, 1] }, head: { up: [0.05, 0.85, -0.5], fwd: [0, 0.5, 1] }, legL: { t: [0.05, -1, 0.12], s: [0.02, -1, -0.05], p: 1 }, legR: { t: [-0.12, -0.82, 0.55], s: [0.1, -0.75, -0.65], p: 1 }, armL: { on: 0.86, el: [0.8, 0, 0] }, armR: { on: 0.98, el: [-0.8, 0, 0] }, silk: { L: ['handL', 'footL'], R: ['handR', 'footL'] } },
  split: { at: [0, 0], y: 1.12, pelvis: { up: [0, 1, 0.08], fwd: [0, 0, 1] }, chest: { up: [0, 1, -0.16], fwd: [0, 0.1, 1] }, head: { up: [0, 1, -0.2], fwd: [0.1, 0.15, 1] }, legL: { t: [0.06, 0.05, 1], s: [0.02, 0.12, 1], p: 1, k: [0, 1, 0] }, legR: { t: [-0.08, -0.16, -1], s: [-0.04, 0.05, -1], p: 1, k: [0, -1, -0.1] }, armL: { on: 0.6, x: 0.44, el: [0.4, -1, -0.2] }, armR: { on: 0.6, x: -0.44, el: [-0.4, -1, -0.2] }, silk: { L: ['handL', 'footL'], R: ['handR', 'footR'] } },
  angel: { at: [0, 0], y: 1.25, pelvis: { up: [0, 0.42, 0.9], fwd: [0, -0.9, 0.42] }, chest: { up: [0, 0.66, 0.75], fwd: [0, -0.75, 0.66] }, head: { up: [0, 0.98, 0.15], fwd: [0, -0.05, 1] }, legL: { t: [0.1, -0.12, -1], s: [0.05, 0.12, -1], p: 1, k: [0, -1, 0] }, legR: { t: [-0.12, -0.75, -0.62], s: [0.1, 0.45, -0.9], p: 1 }, armL: { t: [0.95, 0.3, -0.12], f: [0.9, 0.12, -0.42] }, armR: { t: [-0.95, 0.3, -0.12], f: [-0.9, 0.12, -0.42] }, silk: { L: ['hipL', 'footL'], R: ['hipR', 'kneeR'] } },
  swing: { at: [0, 0.02], y: 1.12, pelvis: { up: [0.05, 1, -0.2], fwd: [0.1, 0, 1] }, chest: { up: [-0.12, 1, -0.24], fwd: [0.1, 0.1, 1] }, head: { up: [-0.2, 1, -0.2], fwd: [0.1, 0.1, 1] }, legL: { t: [0.05, 0.05, 1], s: [-0.1, -0.75, 0.65], p: 1 }, legR: { t: [0.03, 0.2, 1], s: [0.22, -0.95, 0.2], p: 1 }, armL: { on: 0.52, x: 0.3, el: [0.6, -0.8, 0] }, armR: { on: 0.62, x: -0.3, el: [-0.6, -0.8, 0] }, silk: { L: ['handL', 'hipL'], R: ['handR', 'hipR'] } },
  fall: { at: [0, 0], y: 1.2, pelvis: { up: [0, -1, 0.05], fwd: [0, 0.05, 1] }, chest: { up: [0, -0.96, -0.3], fwd: [0, -0.3, 0.96] }, head: { up: [0, -0.85, -0.55], fwd: [0, -0.55, 0.85] }, legL: { t: [-0.05, 1, 0.05], s: [-0.02, 1, -0.02], p: 1, k: [0, 0, 1] }, legR: { t: [0.5, 0.45, 0.72], s: [-0.62, 0.25, -0.72], p: 1 }, armL: { t: [-0.95, -0.25, -0.05], f: [-0.9, -0.5, 0.2] }, armR: { t: [0.95, -0.25, -0.05], f: [0.9, -0.5, 0.2] }, silk: { L: ['footL', 'hipL'], R: ['footL', 'hipR'] } },
  bow: { at: [0, 0.03], y: 1.15, pelvis: { up: [0, 0.94, -0.34], fwd: [0, 0.34, 0.94] }, chest: { up: [-0.15, 0.42, -0.9], fwd: [0, 0.9, 0.42] }, head: { up: [-0.1, -0.05, -1], fwd: [0, 1, -0.05] }, legL: { t: [0.05, -0.95, 0.3], s: [0.02, -1, 0.0], p: 1 }, legR: { t: [-0.08, -0.25, 0.97], s: [0.05, -0.8, -0.6], p: 1 }, armL: { on: 0.42, x: 0.1, el: [0.8, -0.3, 0] }, armR: { t: [-0.6, 0.25, -0.75], f: [-0.4, -0.35, -0.85] }, silk: { L: ['handL', 'footL'], R: ['handL', 'footL'] } },
};
for (const p of Object.values(silken)) p.hands = ['L', 'R'].map((s) => (p[`arm${s}`].on !== undefined ? 'bar' : 'ballet'));
export const SILK_ACT = {
  snap: 0.25, groove: 0.8,
  prop: SILKS, poses: silken, home: 'air', onDrop: { air: 'fall' },
  moves: {
    hold: { from: 'air', beats: 8, spin: 0.5, keys: [[0, 'hold', 2.5, { y: 1.12 }], [4, 'bow', 2.5, { y: 1.15 }]] },
    split: { from: 'air', beats: 12, spin: 0.7, keys: [[0, 'hold', 2, { y: 1.15 }], [2, 'split', 3, { y: 1.12 }]], slow: 1.4 },
    angel: { from: 'air', beats: 12, spin: 0.8, keys: [[0, 'angel', 3, { y: 1.28 }], [9, 'hold', 2.5]], slow: 1.4 },
    swing: { from: 'air', beats: 8, spin: 0.7, keys: [[0, 'swing', 2.5, { y: 1.12 }]], slow: 1.3 },
    climb: { from: 'air', beats: 8, spin: 0.9, keys: [[0, 'hold', 1.5, { y: 1.1 }], [2, 'swing', 1.5, { y: 1.22 }], [4, 'hold', 1.5, { y: 1.34 }], [6, 'fall', 1.8, { y: 1.55 }]], build: 4, slow: 0, odds: 0.4 },
    invert: { from: 'air', beats: 12, spin: 0.9, keys: [[0, 'fall', 3, { y: 1.3 }], [9, 'hold', 2.5]], slow: 0.8 },
    fall: { from: 'air', beats: 8, spin: 1.9, keys: [[0, 'fall', 1.2, { y: 0.98, yd: 1.1 }], [3, 'angel', 2, { y: 1.25 }]], odds: 0.15, drop: 3, slow: 0 },
  },
};

// ---------------------------------------------------------------------- a chair
export const CHAIR = { orbit: false, thick: 0.016, point: (a, root) => (a.grab === 'back' ? { p: [a.x ?? 0, 0.72 + 0.27 * Math.sqrt(Math.max(0, 1 - Math.pow((a.x ?? 0) / 0.185, 2))), -0.205], bar: [a.s === 'L' ? -1 : 1, 0, 0] } : { p: [a.x ?? 0, 0.49, a.z ?? 0], bar: a.along || [0, 0, 1] }) };
/** The same pose turned about the seat, so the room sees it from the side. */
function turned(p, by) {
  const q = Q.axis(Y, by), v = (x) => (x ? Q.rot(q, x) : x), part = (o) => o && { ...o, up: v(o.up), fwd: v(o.fwd) }, limb = (o) => { const r = { ...o }; for (const k of ['t', 's', 'k', 'f', 'el']) if (o[k]) r[k] = v(o[k]); if (o.toe) { const t = v([o.toe[0], 0, o.toe[1]]); r.toe = [t[0], t[2]]; } if (o.on !== undefined && !o.grab) { const h = v([o.x, 0, o.z]); r.x = h[0]; r.z = h[2]; r.along = v([0, 0, 1]); } return r; }, at = v([p.at[0], 0, p.at[1]]);
  return { ...p, at: [at[0], at[2]], pelvis: part(p.pelvis), chest: part(p.chest), head: part(p.head), legL: limb(p.legL), legR: limb(p.legR), armL: limb(p.armL), armR: limb(p.armR) };
}
const step = (x) => ({ t: [x * 0.06, -1, 0.02], s: [x * 0.03, -1, -0.03], flat: true, toe: [x * 0.25, 1] });
const chairs = {
  cross: { at: [0, 0.02], y: 0.585, floor: 0, pelvis: { up: [0.04, 1, -0.04], fwd: [0.12, 0, 1] }, chest: { up: [-0.06, 1, -0.08], fwd: [0, 0.03, 1] }, head: { up: [0.1, 1, 0], fwd: [0, 0.03, 1] }, legL: { t: [0.06, -0.08, 1], s: [-0.05, -1, -0.08], flat: true, toe: [0.1, 1] }, legR: { t: [0.22, 0.18, 0.95], s: [0.3, -0.86, 0.36], p: 0.9 }, armR: { t: [-0.32, -0.75, 0.55], f: [0.55, 0.1, 0.85] }, armL: { grab: 'back', on: 0, x: 0.13, el: [0.9, -0.2, -0.3] } },
  kick: { at: [0, 0.04], y: 0.585, floor: 0, pelvis: { up: [0.02, 0.96, -0.24], fwd: [0, 0.1, 1] }, chest: { up: [-0.05, 0.9, -0.42], fwd: [0, 0.4, 1] }, head: { up: [-0.1, 0.92, -0.3], fwd: [0, 0.2, 1] }, legL: { t: [0.06, -0.08, 1], s: [-0.02, -1, -0.12], flat: true, toe: [0.1, 1] }, legR: { t: [-0.02, 0.62, 0.78], s: [0.0, 0.66, 0.75], p: 1, k: [0, 0.8, -0.6] }, armL: { on: 0, x: 0.21, z: -0.02, el: [0.7, -0.1, -0.8] }, armR: { on: 0, x: -0.21, z: -0.02, el: [-0.7, -0.1, -0.8] } },
  side: { at: [0.0, 0.0], y: 0.585, floor: 0, pelvis: { up: [-0.12, 1, 0], fwd: [1, 0, 0.35] }, chest: { up: [-0.42, 0.92, 0.02], fwd: [0.7, 0.2, 0.75] }, head: { up: [-0.3, 0.95, 0], fwd: [0.1, 0.05, 1] }, legL: { t: [0.95, -0.02, 0.3], s: [0.05, -1, -0.02], flat: true, toe: [1, 0.3] }, legR: { t: [0.93, -0.24, 0.42], s: [0.9, -0.36, 0.2], p: 1, k: [0.2, 0.9, 0.2] }, armL: { grab: 'back', on: 0, x: 0.05, el: [0.2, 0.3, -1] }, armR: { t: [-0.75, 0.35, 0.35], f: [-0.4, 0.88, 0.1] } },
  drop: { at: [0, 0.12], y: 0.6, floor: 0, pelvis: { up: [0, 0.4, -0.92], fwd: [0, 0.92, 0.4] }, chest: { up: [0, 0.12, -1], fwd: [0, 1, 0.12] }, head: { up: [0, -0.35, -0.95], fwd: [0, 0.95, -0.35] }, legL: { t: [0.06, 0.02, 1], s: [0.02, -1, 0.1], flat: true, toe: [0.1, 1] }, legR: { t: [-0.04, 0.78, 0.62], s: [0.0, 0.1, 1], p: 1 }, armL: { t: [0.5, 0.35, -0.8], f: [0.2, -0.4, -0.9] }, armR: { t: [-0.4, 0.1, -0.92], f: [-0.2, -0.75, -0.65] } },
  foot: { floor: 1, at: [-0.44, 0.02], y: 0.9, pelvis: { up: [-0.1, 1, 0.05], fwd: [0.25, 0, 1] }, chest: { up: [0.12, 1, 0.12], fwd: [0.1, 0, 1] }, head: { up: [-0.05, 1, 0], fwd: [0.1, 0.03, 1] }, legR: step(-1), legL: { t: [0.72, -0.12, 0.62], s: [0.24, -1, -0.32], flat: true, toe: [0.6, 1] }, armL: { t: [0.52, -0.6, 0.6], f: [0.28, -0.78, 0.55] }, armR: { t: [-0.6, 0.72, 0.1], f: [0.55, 0.82, -0.1] } },
  behind: { floor: 1, at: [0.02, -0.62], y: 0.86, pelvis: { up: [0.12, 0.92, 0.36], fwd: [-0.2, -0.3, 1] }, chest: { up: [0, 0.72, 0.7], fwd: [0.05, -0.55, 0.8] }, head: { up: [0.08, 1, 0.1], fwd: [0, 0.05, 1] }, legL: { t: [0.12, -1, -0.08], s: [0.1, -1, -0.1], flat: true, toe: [0.3, 1] }, legR: { t: [-0.1, -0.95, 0.24], s: [0.06, -0.86, -0.5], p: 0.8 }, armL: { grab: 'back', on: 0, x: 0.14, el: [0.8, -0.4, -0.3] }, armR: { grab: 'back', on: 0, x: -0.14, el: [-0.8, -0.4, -0.3] } },
  glance: { floor: 1, at: [0.5, -0.12], y: 0.9, pelvis: { up: [0.12, 1, 0], fwd: [0.35, 0, -1] }, chest: { up: [-0.08, 1, 0.1], fwd: [0.75, 0, -0.7] }, head: { up: [0, 1, 0], fwd: [0.95, 0.03, 0.45] }, legL: { t: [0.0, -1, -0.02], s: [0.0, -1, 0.03], flat: true, toe: [-0.1, -1] }, legR: { t: [0.0, -0.93, -0.36], s: [0.02, -0.92, 0.34], p: 0.75 }, armR: { t: [0.62, 0.55, -0.4], f: [-0.4, 0.88, 0.1] }, armL: { grab: 'back', on: 0, x: 0.17, el: [-0.2, -0.4, -1] } },
};
Object.assign(chairs, {
  uncross: { ...chairs.cross, legR: { t: [-0.1, -0.08, 1], s: [0.08, -1, -0.06], flat: true, toe: [-0.05, 1] }, legL: { t: [-0.2, 0.2, 0.95], s: [-0.3, -0.86, 0.36], p: 0.9 }, pelvis: { up: [-0.04, 1, -0.04], fwd: [-0.12, 0, 1] }, chest: { up: [0.1, 1, 0.12], fwd: [0, -0.06, 1] }, head: { up: [-0.1, 1, 0], fwd: [0, 0.03, 1] }, armR: { t: [-0.75, 0.55, 0.25], f: [0.6, 0.75, -0.15] } },
  lunge: { ...chairs.foot, pelvis: { up: [0.12, 0.94, 0.3], fwd: [0.35, -0.2, 1] }, chest: { up: [0.32, 0.72, 0.62], fwd: [0.25, -0.5, 0.8] }, head: { up: [0.05, 1, 0.05], fwd: [0.05, 0.05, 1] }, armL: { t: [0.42, -0.72, 0.55], f: [0.05, -0.98, 0.2] }, armR: { t: [0.1, -0.75, 0.66], f: [0.45, -0.85, 0.3] } },
  prowl: { ...chairs.behind, at: [-0.03, -0.66], pelvis: { up: [-0.14, 0.86, 0.5], fwd: [0.22, -0.45, 1] }, chest: { up: [0.05, 0.5, 0.86], fwd: [-0.05, -0.75, 0.62] }, head: { up: [-0.05, 0.98, 0.2], fwd: [0, 0.0, 1] }, legR: { t: [-0.12, -1, -0.12], s: [-0.1, -1, -0.12], flat: true, toe: [-0.3, 1] }, legL: { t: [0.1, -0.92, 0.2], s: [-0.06, -0.84, -0.54], p: 0.8 } },
  over: { ...chairs.glance, pelvis: { up: [-0.13, 1, 0], fwd: [0.1, 0, -1] }, chest: { up: [0.12, 1, 0.04], fwd: [0.35, 0, -0.95] }, head: { up: [0.1, 1, 0], fwd: [1, 0.05, 0.1] }, legR: { t: [0.0, -1, -0.02], s: [0.0, -1, 0.03], flat: true, toe: [0.1, -1] }, legL: { t: [0.0, -0.93, -0.36], s: [-0.02, -0.92, 0.34], p: 0.75 }, armR: { t: [0.62, -0.72, 0.28], f: [-0.7, -0.52, -0.45], h: [-0.6, -0.5, -0.3] } },
});
chairs.kick = turned(chairs.kick, 1.2); chairs.kick.head = { up: [-0.1, 1, 0], fwd: [0.45, 0.05, 1] }; chairs.drop = turned(chairs.drop, 1.3);
for (const p of Object.values(chairs)) p.hands = ['L', 'R'].map((s) => (p[`arm${s}`].on !== undefined ? 'bar' : 'ballet'));
export const CHAIR_ACT = {
  snap: 0.45, groove: 1.1,
  prop: CHAIR, poses: chairs, home: 'floor', onDrop: { floor: 'kicks' },
  moves: {
    cross: { from: 'floor', beats: 8, keys: [[0, 'cross', 2.2], [2.5, 'uncross', 1.5], [4, 'kick', 1.5], [6, 'cross', 1.5]] },
    side: { from: 'floor', beats: 8, keys: [[0, 'side', 2.5], [5, 'cross', 2.5]], slow: 1.2 },
    drop: { from: 'floor', beats: 12, keys: [[0, 'cross', 2], [3, 'drop', 3], [9, 'cross', 2.5]], slow: 1.4 },
    foot: { from: 'floor', beats: 8, keys: [[0, 'foot', 2], [2.5, 'lunge', 2], [5, 'foot', 2]], slow: 0.9 },
    behind: { from: 'floor', beats: 8, keys: [[0, 'behind', 2], [2, 'prowl', 2], [4, 'behind', 1.8], [6, 'prowl', 1.8]], slow: 1.1 },
    glance: { from: 'floor', beats: 8, keys: [[0, 'over', 2], [2, 'glance', 1.8], [4, 'over', 1.8], [6, 'glance', 1.8]], slow: 1.1 },
    round: { from: 'floor', beats: 12, keys: [[0, 'glance', 2.2], [3, 'behind', 2.5], [6, 'prowl', 1.5], [8, 'foot', 2.5]], slow: 1.2 },
    kicks: { from: 'floor', beats: 8, keys: [[0, 'kick', 0.8], [2, 'cross', 1.2], [4, 'kick', 1], [6, 'drop', 1.6]], odds: 0.5, build: 1.5, drop: 3, slow: 0 },
  },
};

// ---------------------------------------------------------------------- two fans of feathers
export const NOTHING = { orbit: false, thick: 0.02, point: () => ({ p: [0, 1, 0], bar: Y }) };
const contra = (k) => (k > 0 ? { legL: step(1), legR: { t: [-0.1, -0.93, 0.34], s: [0.12, -0.94, -0.3], p: 0.75 }, pelvis: { up: [-0.11, 1, 0.02], fwd: [0.14, 0, 1] } } : { legR: step(-1), legL: { t: [0.1, -0.93, 0.34], s: [-0.12, -0.94, -0.3], p: 0.75 }, pelvis: { up: [0.11, 1, 0.02], fwd: [-0.14, 0, 1] } });
// `h` is where the fingers point, `palm` where the thumb points: the fan opens along the thumb.
const fanned = {
  veil: { floor: 1, ...contra(1), chest: { up: [0.05, 1, -0.05], fwd: [0, 0, 1] }, head: { up: [0.1, 1, 0], fwd: [0.1, 0.03, 1] }, armL: { t: [0.45, -0.75, 0.45], f: [-0.45, 0.35, 0.85], h: [-1, 0.1, 0.35], palm: [-0.25, 1, 0.2] }, armR: { t: [-0.45, -0.85, 0.35], f: [0.35, -0.15, 0.95], h: [1, -0.1, 0.35], palm: [0.35, -1, 0.35] } },
  wings: { floor: 1, ...contra(-1), chest: { up: [0, 1, -0.16], fwd: [0, 0.1, 1] }, head: { up: [0, 1, -0.12], fwd: [0, 0.12, 1] }, armL: { t: [0.95, 0.12, 0.05], f: [0.88, 0.45, 0.15], h: [0.92, 0.2, 0.22], palm: [0.0, 1, 0] }, armR: { t: [-0.95, 0.12, 0.05], f: [-0.88, 0.45, 0.15], h: [-0.92, 0.2, 0.22], palm: [0.0, 1, 0] } },
  crown: { floor: 1, ...contra(1), chest: { up: [0, 1, -0.12], fwd: [0, 0.05, 1] }, head: { up: [-0.1, 1, -0.05], fwd: [0, 0.05, 1] }, armL: { t: [0.55, 0.8, 0.05], f: [-0.32, 0.94, 0.05], h: [-0.72, 0.6, 0.25], palm: [0.6, 0.8, 0] }, armR: { t: [-0.55, 0.8, 0.05], f: [0.32, 0.94, 0.05], h: [0.72, 0.6, 0.25], palm: [-0.6, 0.8, 0] } },
  tail: { floor: 1, ...contra(-1), chest: { up: [-0.08, 1, 0.04], fwd: [0.5, 0, 0.9] }, head: { up: [0, 1, 0], fwd: [-0.1, 0.05, 1] }, armL: { t: [0.45, -0.72, -0.52], f: [-0.25, -0.4, -0.88], h: [-0.6, -0.1, -0.8], palm: [0.6, 0.75, -0.3] }, armR: { t: [-0.65, 0.35, 0.65], f: [0.15, 0.5, 0.85], h: [0.8, 0.2, 0.5], palm: [-0.55, 0.85, 0.1] } },
  sweep: { floor: 1, ...contra(1), chest: { up: [0.2, 1, -0.05], fwd: [-0.35, 0, 1] }, head: { up: [0.1, 1, 0], fwd: [0, 0.03, 1] }, armL: { t: [0.8, 0.6, 0.1], f: [0.45, 0.88, 0.1], h: [-0.5, 0.8, 0.25], palm: [0.85, 0.55, 0] }, armR: { t: [0.05, -0.55, 0.85], f: [0.8, 0.0, 0.62], h: [0.95, 0.0, 0.3], palm: [0.0, 0.95, 0.3] } },
  bloom: { floor: 1, ...contra(-1), pelvis: { up: [0, 1, 0.02], fwd: [1, 0, 0.2] }, chest: { up: [-0.15, 0.96, -0.2], fwd: [0.8, 0.2, 0.55] }, head: { up: [-0.2, 0.95, -0.2], fwd: [0.2, 0.15, 1] }, legL: { t: [0.05, -1, -0.05], s: [0.0, -1, -0.03], flat: true, toe: [1, 0.2] }, legR: { t: [0.42, -0.9, 0.05], s: [-0.22, -0.96, 0.02], p: 0.8 }, armL: { t: [0.2, 0.9, -0.35], f: [0.55, 0.82, 0.05], h: [0.7, 0.6, 0.25], palm: [-0.2, 1, 0] }, armR: { t: [-0.5, -0.45, 0.72], f: [-0.75, 0.2, 0.62], h: [-0.92, 0.1, 0.25], palm: [-0.1, 1, 0] } },
};
for (const p of Object.values(fanned)) { p.hands = ['fist', 'fist']; p.y = 0.9; p.at = [0, 0]; }
export const FAN_ACT = {
  snap: 0.35, groove: 1.25,
  prop: NOTHING, poses: fanned, home: 'floor', onDrop: { floor: 'burst' },
  moves: {
    tease: { from: 'floor', beats: 8, keys: [[0, 'veil', 2.5], [4, 'wings', 2.5]] },
    crown: { from: 'floor', beats: 8, keys: [[0, 'crown', 2.5], [4, 'sweep', 2.5]] },
    tail: { from: 'floor', beats: 8, keys: [[0, 'tail', 2.5], [4, 'bloom', 2.5]], slow: 1.2 },
    turn: { from: 'floor', beats: 8, spin: 1, keys: [[0, 'wings', 2], [3, 'crown', 2], [6, 'veil', 1.8]], build: 2, slow: 0.4 },
    burst: { from: 'floor', beats: 8, keys: [[0, 'crown', 0.7], [2, 'wings', 1.5], [4, 'veil', 1.5], [6, 'crown', 1.4]], odds: 0.4, drop: 3, slow: 0 },
  },
};

// ---------------------------------------------------------------------- the kick line
const line = (o) => ({ floor: 1, y: 0.9, at: [0, 0], pelvis: { up: [0, 1, 0.02], fwd: [0, 0, 1] }, chest: { up: [0, 1, -0.07], fwd: [0, 0.03, 1] }, head: { up: [0, 1, 0], fwd: [0, 0.05, 1] }, armL: { t: [0.62, -0.72, -0.42], f: [0.88, -0.22, -0.34] }, armR: { t: [-0.62, -0.72, -0.42], f: [-0.88, -0.22, -0.34] }, legL: step(1), legR: step(-1), hands: ['soft', 'soft'], ...o });
const lift = { t: [0, 0.12, 1], s: [0, -1, -0.32], p: 1 }, high = { t: [0, 0.76, 0.66], s: [0, 0.8, 0.6], p: 1, k: [0, 0.6, -0.8] }, back = { up: [0, 1, -0.14], fwd: [0, 0.14, 1] };
const lines = {
  stand: line({}), kneeL: line({ legL: lift }), kneeR: line({ legR: lift }), kickL: line({ legL: high, chest: back }), kickR: line({ legR: high, chest: back }),
  poseL: line({ ...contra(1), chest: { up: [0.06, 1, -0.1], fwd: [0.1, 0.05, 1] }, armL: { t: [0.7, 0.7, 0.05], f: [0.35, 0.93, 0.05] }, armR: { t: [-0.62, -0.72, -0.3], f: [0.72, -0.5, 0.46] }, hands: ['ballet', 'ballet'] }),
  poseR: line({ ...contra(-1), chest: { up: [-0.06, 1, -0.1], fwd: [-0.1, 0.05, 1] }, armR: { t: [-0.7, 0.7, 0.05], f: [-0.35, 0.93, 0.05] }, armL: { t: [0.62, -0.72, -0.3], f: [-0.72, -0.5, 0.46] }, hands: ['ballet', 'ballet'] }),
  fan: line({ ...contra(1), chest: { up: [0, 1, -0.16], fwd: [0, 0.1, 1] }, armL: { t: [0.8, 0.6, 0], f: [0.72, 0.7, 0] }, armR: { t: [-0.8, 0.6, 0], f: [-0.72, 0.7, 0] }, hands: ['splay', 'splay'] }),
  bow: line({ ...contra(-1), pelvis: { up: [0.05, 0.92, 0.38], fwd: [0, -0.38, 0.92] }, chest: { up: [0, 0.8, 0.6], fwd: [0, -0.55, 0.85] }, armL: { t: [0.5, -0.45, -0.75], f: [0.45, 0.0, -0.9] }, armR: { t: [-0.5, -0.45, -0.75], f: [-0.45, 0.0, -0.9] }, hands: ['ballet', 'ballet'] }),
};
const four = (n) => Array.from({ length: n }, (_, k) => { const s = k % 2 ? 'R' : 'L', b = k * 4; return [[b, `knee${s}`, 0.9], [b + 1, 'stand', 0.9], [b + 2, `kick${s}`, 0.95], [b + 3, 'stand', 0.95]]; }).flat();
export const LINE_ACT = {
  snap: 0.5, groove: 0.7,
  prop: NOTHING, poses: lines, home: 'floor', onDrop: { floor: 'kicks' },
  moves: {
    kicks: { from: 'floor', beats: 16, keys: four(4), odds: 1.2, drop: 3, slow: 0.1, build: 1 },
    pose: { from: 'floor', beats: 8, keys: [[0, 'poseL', 1.6], [2, 'poseR', 1.6], [4, 'poseL', 1.6], [6, 'fan', 1.6]], slow: 1 },
    sway: { from: 'floor', beats: 8, keys: [[0, 'poseR', 3], [4, 'poseL', 3]], slow: 2, drop: 0 },
    fan: { from: 'floor', beats: 8, keys: [[0, 'bow', 2], [4, 'fan', 2]], slow: 1 },
    turn: { from: 'floor', beats: 8, spin: 1, keys: [[0, 'fan', 2], [6, 'stand', 1.8]], build: 1.6, slow: 0.2 },
  },
};
