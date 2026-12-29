// Bodies made of numbers. Nothing here is motion capture or a model file: people,
// animals and serpents are skeletons solved every frame from the beat clock, and
// the shader grows flesh around the bones.
//
// A bone is [ax, ay, az, ra, bx, by, bz, rb]: two points, two radii.

import { clamp, fract, lerp, mod, rng, smoothstep, TAU, v3 } from '../core/math.js';

const { add, sub, mul, mad, norm, cross, len } = v3;

/** Two-bone IK: where the elbow or knee goes. `pole` is the way it points. */
function joint(a, target, l1, l2, pole) {
  let d = sub(target, a), L = len(d);
  const max = (l1 + l2) * 0.998, min = Math.abs(l1 - l2) + 0.01;
  const D = clamp(L, min, max);
  d = L > 1e-5 ? mul(d, 1 / L) : [0, -1, 0];
  const end = mad(a, d, D);
  const x = (l1 * l1 - l2 * l2 + D * D) / (2 * D);
  const y = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  let p = sub(pole, mul(d, v3.dot(pole, d)));
  if (len(p) < 1e-4) p = [0, 0, 1];
  p = norm(p);
  return [add(mad(a, d, x), mul(p, y)), end];
}

const yawed = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * v[0] + s * v[2], v[1], -s * v[0] + c * v[2]]; };
const pitched = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [v[0], c * v[1] - s * v[2], s * v[1] + c * v[2]]; };
const rolled = (v, a) => { const c = Math.cos(a), s = Math.sin(a); return [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]]; };

// ---- choreography -----------------------------------------------------------
// Hands are given relative to the shoulder in arm lengths: [out, up, forward].
// Feet are [out, forward, lift] in metres. Everything else is radians or metres.
const REST = { drop: 0.03, sx: 0, yaw: 0, lean: 0, side: 0, twist: 0, nod: 0, turn: 0, tilt: 0, L: [0.35, -0.85, 0.2], R: [0.35, -0.85, 0.2], lf: [0.13, 0.02, 0], rf: [0.13, -0.02, 0] };
const P = (o) => ({ ...REST, ...o });
export const POSES = {
  idle: P({}),
  sky: P({ L: [0.35, 0.92, 0.1], R: [0.35, 0.92, 0.1], nod: -0.45, lean: -0.1, lf: [0.18, 0, 0], rf: [0.18, 0, 0] }),
  punch: P({ L: [0.18, 0.96, 0.15], R: [0.45, -0.25, 0.45], side: 0.16, twist: 0.3, nod: -0.2, drop: 0.08, lf: [0.26, 0.1, 0], rf: [0.28, -0.1, 0] }),
  cactus: P({ L: [0.75, 0.42, 0.1], R: [0.75, 0.42, 0.1], drop: 0.12, lf: [0.28, 0, 0], rf: [0.28, 0, 0] }),
  wide: P({ L: [0.98, 0.12, 0], R: [0.98, 0.12, 0], nod: -0.3, lf: [0.22, 0, 0], rf: [0.22, 0, 0] }),
  crouch: P({ drop: 0.38, lean: 0.55, L: [0.4, -0.3, 0.7], R: [0.4, -0.3, 0.7], nod: 0.3, lf: [0.3, 0.05, 0], rf: [0.3, -0.05, 0] }),
  lunge: P({ drop: 0.3, sx: 0.12, yaw: 0.5, lean: 0.12, L: [0.55, 0.65, 0.3], R: [0.7, -0.45, -0.3], lf: [0.42, 0.2, 0], rf: [0.4, -0.35, 0] }),
  reach: P({ L: [0.05, 0.25, 0.95], R: [0.4, -0.5, 0.25], lean: 0.22, twist: -0.35, nod: -0.15, drop: 0.12, lf: [0.16, 0.25, 0], rf: [0.18, -0.2, 0] }),
  offer: P({ L: [0.35, 0.1, 0.85], R: [0.35, 0.1, 0.85], nod: 0.25, lean: 0.05 }),
  shield: P({ L: [-0.35, 0.35, 0.55], R: [-0.35, 0.2, 0.6], nod: 0.35, drop: 0.14, lf: [0.22, 0.05, 0], rf: [0.22, -0.05, 0] }),
  wave: P({ L: [0.8, 0.6, 0.05], R: [0.8, -0.6, 0.05], side: -0.3, tilt: -0.25, sx: 0.08, drop: 0.1, lf: [0.26, 0, 0], rf: [0.2, 0, 0] }),
  robot: P({ L: [0.2, -0.2, 0.75], R: [0.3, 0.45, 0.6], turn: 0.7, twist: 0.25, drop: 0.06 }),
  kick: P({ drop: 0.1, sx: -0.1, side: -0.28, L: [0.8, 0.3, 0.3], R: [0.6, 0.7, 0.1], lf: [0.45, 0.35, 0.55], rf: [0.05, 0, 0] }),
  headhold: P({ L: [-0.05, 0.5, 0.2], R: [-0.05, 0.5, 0.2], lean: -0.18, nod: -0.35, drop: 0.1, lf: [0.2, 0.05, 0], rf: [0.2, 0, 0] }),
  step: P({ L: [0.45, -0.35, 0.5], R: [0.5, -0.5, -0.4], twist: 0.35, drop: 0.1, lf: [0.12, 0.25, 0.12], rf: [0.14, -0.18, 0] }),
  arch: P({ L: [0.5, 0.75, -0.35], R: [0.6, 0.65, -0.35], lean: -0.38, nod: -0.6, drop: 0.12, lf: [0.18, 0.1, 0], rf: [0.18, -0.12, 0] }),
  sway: P({ sx: 0.12, side: 0.2, tilt: 0.2, L: [0.5, -0.5, 0.35], R: [0.45, 0.15, 0.6], lf: [0.2, 0, 0], rf: [0.24, 0, 0.0] }),
  hammer: P({ L: [0.1, 0.55, 0.65], R: [0.1, 0.55, 0.65], lean: 0.3, drop: 0.2, nod: 0.2, lf: [0.28, 0.12, 0], rf: [0.28, -0.12, 0] }),
};
const SETS = {
  groove: ['idle', 'sway', 'step', 'robot', 'offer', 'cactus', 'wave', 'step'],
  peak: ['sky', 'punch', 'lunge', 'cactus', 'kick', 'hammer', 'arch', 'crouch', 'wide', 'wave', 'headhold', 'punch'],
  slow: ['arch', 'offer', 'reach', 'headhold', 'sky', 'shield', 'wide', 'wave'],
};

const mirror = (p) => ({ ...p, sx: -p.sx, yaw: -p.yaw, side: -p.side, twist: -p.twist, turn: -p.turn, tilt: -p.tilt, L: p.R, R: p.L, lf: p.rf, rf: p.lf });
function blend(a, b, t) {
  const o = {};
  for (const k in REST) o[k] = Array.isArray(REST[k]) ? a[k].map((v, i) => lerp(v, b[k][i], t)) : lerp(a[k], b[k], t);
  return o;
}

/**
 * Which pose at which beat. Moves are written by the seed and never repeat a
 * predefined clip, but arrive on the beat with a little overshoot like a dancer.
 */
export function danceAt(beat, seed, { mood = 'groove', every = 1, snap = 0.45, energy = 0.7 } = {}) {
  const set = SETS[mood] || SETS.groove;
  const at = (i) => {
    // Phrase structure: a four-move motif repeated with its last move changed.
    const bar = Math.floor(i / 8), motif = mod(i, 4), rep = mod(Math.floor(i / 4), 2);
    const R = rng(Math.floor(seed * 1e4) + bar * 131 + (motif === 3 && rep ? 7 : 0) * 17 + motif * 7 + 3);
    R();
    const p = POSES[set[Math.floor(R() * set.length)]];
    return R() < 0.5 !== !!rep ? mirror(p) : p;
  };
  const x = beat / every, i = Math.floor(x), f = x - i;
  // The move leads the beat: it arrives at full extension as the kick lands.
  const s = clamp((f - (1 - snap)) / snap);
  const e = s * s * (3 - 2 * s);
  const over = Math.sin(f * 9) * Math.exp(-f * 7) * 0.1 * energy;
  const p = blend(at(i), at(i + 1), e);
  for (const h of ['L', 'R']) p[h] = p[h].map((v) => v * (1 + over));
  const ph = fract(beat);
  const dip = Math.exp(-ph * 4.5) * (1 - Math.exp(-ph * 30));
  p.drop += (mood === 'slow' ? 0.02 : 0.11) * energy * dip;
  p.nod += (mood === 'slow' ? 0.05 : 0.28) * energy * dip;
  p.sx += Math.sin(beat * Math.PI) * 0.035 * energy;
  p.twist += Math.sin(beat * Math.PI) * 0.1 * energy;
  return p;
}

// ---- human ---------------------------------------------------------------------
export function human(pose, { fingers = false, bulk = 1, long = 1 } = {}) {
  const b = [];
  const bone = (a, ra, c, rc) => b.push([...a, ra, ...c, rc]);
  const p = pose;
  const pelvis = [p.sx, 0.95 * long - p.drop, -p.lean * 0.08];
  const frame = (v, k = 1) => yawed(rolled(pitched(yawed(v, p.twist * k), p.lean * k), -p.side * k), p.yaw);
  const spine = (x, y, z) => add(pelvis, frame([x, y, z], clamp(y / 0.42)));
  const waist = spine(0, 0.16, 0.005);
  const neck = spine(0, 0.535, -0.012);
  const headUp = (v) => { const q = frame(yawed(rolled(pitched(v, p.nod), -p.tilt), p.turn)); return add(neck, q); };

  bone(add(pelvis, yawed([-0.075, 0.02, -0.012], p.yaw)), 0.102 * bulk, add(pelvis, yawed([0.075, 0.02, -0.012], p.yaw)), 0.102 * bulk);
  bone(add(pelvis, yawed([0, 0.05, 0], p.yaw)), 0.118 * bulk, waist, 0.108 * bulk);
  for (const s of [-1, 1]) {
    bone(spine(s * 0.055, 0.2, 0.012), 0.088 * bulk, spine(s * 0.082, 0.42, 0), 0.104 * bulk);
    bone(spine(s * 0.07, 0.395, 0.078), 0.056 * bulk, spine(s * 0.115, 0.42, 0.055), 0.05 * bulk);
    bone(spine(s * 0.035, 0.5, -0.025), 0.05, spine(s * 0.155, 0.478, -0.012), 0.052 * bulk);
  }
  bone(neck, 0.053, headUp([0, 0.09, 0.012]), 0.048);
  bone(headUp([0, 0.205, -0.018]), 0.088, headUp([0, 0.165, 0.025]), 0.08);
  bone(headUp([0, 0.15, 0.03]), 0.068, headUp([0, 0.098, 0.062]), 0.038);
  bone(headUp([0, 0.17, 0.103]), 0.012, headUp([0, 0.142, 0.116]), 0.015);
  const head = headUp([0, 0.17, 0]);

  const hands = [];
  for (const s of [-1, 1]) {
    const h = s < 0 ? p.L : p.R;
    const sh = spine(s * 0.182, 0.462, -0.008);
    const tgt = add(sh, mul(frame([s * h[0], h[1], h[2]]), 0.555 * long));
    const pole = frame([s * 0.6, h[1] > 0.3 ? 0.1 : -0.7, -0.75]);
    const [el, wr] = joint(sh, tgt, 0.285 * long, 0.262 * long, pole);
    const dir = norm(sub(wr, el));
    bone(sh, 0.06 * bulk, mad(sh, sub(el, sh), 0.45), 0.047 * bulk);
    bone(mad(sh, sub(el, sh), 0.4), 0.047 * bulk, el, 0.035);
    bone(el, 0.037, mad(el, sub(wr, el), 0.35), 0.038 * bulk);
    bone(mad(el, sub(wr, el), 0.3), 0.038 * bulk, wr, 0.022);
    const palm = mad(wr, dir, 0.082);
    if (!fingers) { bone(mad(wr, dir, 0.02), 0.025, palm, 0.03); bone(palm, 0.026, mad(wr, dir, 0.17), 0.012); } else {
      let w = norm(cross(dir, frame([0, 0, 1])));
      if (!Number.isFinite(w[0]) || len(w) < 0.5) w = [1, 0, 0];
      const nrm = norm(cross(w, dir));
      const curl = fingers === true ? 0.25 : fingers;
      bone(mad(mad(wr, dir, 0.025), w, -0.018), 0.02, mad(palm, w, -0.024), 0.019);
      bone(mad(mad(wr, dir, 0.025), w, 0.018), 0.02, mad(palm, w, 0.024), 0.019);
      for (let f = 0; f < 4; f++) {
        const o = (f - 1.5) * 0.02, L = [0.075, 0.088, 0.083, 0.066][f];
        const k0 = mad(palm, w, o);
        const d1 = norm(mad(mad(dir, w, (f - 1.5) * 0.12), nrm, curl * 0.7));
        const k1 = mad(k0, d1, L * 0.55);
        const k2 = mad(k1, norm(mad(d1, nrm, curl * 1.5)), L * 0.55);
        bone(k0, 0.0115, k1, 0.0098); bone(k1, 0.0098, k2, 0.0072);
      }
      const th = mad(mad(wr, dir, 0.035), w, -s * 0.03);
      bone(th, 0.014, mad(mad(th, dir, 0.05), w, -s * 0.045), 0.0095);
    }
    hands.push(palm);
  }
  for (const s of [-1, 1]) {
    const f = s < 0 ? p.lf : p.rf;
    const hip = add(pelvis, yawed([s * 0.088, -0.02, 0], p.yaw));
    const foot = add([p.sx * 0.35, 0.075 + f[2], 0], yawed([s * f[0], 0, f[1]], p.yaw * 0.6));
    const [kn, an] = joint(hip, foot, 0.445 * long, 0.435 * long, yawed([s * 0.28, 0, 1], p.yaw));
    const shin = sub(an, kn);
    bone(add(hip, [0, 0, -0.045]), 0.088 * bulk, mad(hip, sub(kn, hip), 0.25), 0.083 * bulk);
    bone(mad(hip, sub(kn, hip), 0.15), 0.083 * bulk, kn, 0.05);
    bone(kn, 0.048, mad(mad(kn, shin, 0.32), yawed([0, 0, -1], p.yaw), 0.018), 0.052 * bulk);
    bone(mad(mad(kn, shin, 0.3), yawed([0, 0, -1], p.yaw), 0.014), 0.05 * bulk, an, 0.03);
    const toe = add(an, yawed([s * 0.045, -0.045 + f[2] * -0.1, 0.15], p.yaw));
    bone(add(an, yawed([0, -0.035, -0.035], p.yaw)), 0.034, toe, 0.026);
  }
  return { bones: b, head, hands, centre: [pelvis[0], 0.92, 0], radius: 1.25 };
}

// ---- animals ----------------------------------------------------------------------
export const SPECIES = {
  wolf: { leg: 0.5, body: 0.62, girth: 0.135, waist: 0.085, neck: 0.3, neckUp: 0.42, head: 0.17, snout: 0.19, limb: 0.036, tail: 0.5, ears: 1, mane: 0.05 },
  panther: { leg: 0.44, body: 0.74, girth: 0.125, waist: 0.1, neck: 0.24, neckUp: 0.18, head: 0.13, snout: 0.09, limb: 0.045, tail: 0.85, ears: 0.6, mane: 0 },
  stag: { leg: 0.7, body: 0.66, girth: 0.145, waist: 0.115, neck: 0.46, neckUp: 1.05, head: 0.14, snout: 0.2, limb: 0.03, tail: 0.14, ears: 1, mane: 0.03, antlers: 1 },
  horse: { leg: 0.76, body: 0.78, girth: 0.17, waist: 0.14, neck: 0.55, neckUp: 0.85, head: 0.18, snout: 0.28, limb: 0.038, tail: 0.5, ears: 0.8, mane: 0.07 },
};

/** Gallop: one stride per `stride` beats, so hooves land with the kick. */
export function beast(beat, species = 'wolf', { stride = 1, power = 1 } = {}) {
  const S = SPECIES[species], b = [];
  const bone = (a, ra, c, rc) => b.push([...a, ra, ...c, rc]);
  const ph = beat / stride;
  const s1 = Math.sin(ph * TAU), c1 = Math.cos(ph * TAU);
  const bounce = 0.055 * power * c1, flex = 0.16 * power * s1, pitch = 0.11 * power * Math.sin(ph * TAU + 0.9);
  const y0 = S.leg + 0.03;
  // Runs along +x. Rump, loin, withers.
  const hipP = [-S.body / 2 * (1 - 0.1 * s1 * power), y0 + bounce - pitch * 0.4, 0];
  const shoP = [S.body / 2 * (1 + 0.04 * s1 * power), y0 + bounce + pitch * 0.4 + 0.02, 0];
  const mid = [0, y0 + bounce + flex * 0.35 + 0.035, 0];
  bone(hipP, S.girth * 0.92, mid, S.waist);
  bone(mid, S.waist, shoP, S.girth);
  bone(mad(shoP, [0.03, -0.045, 0], 1), S.girth * 0.95, add(shoP, [-0.17, -0.06, 0]), S.girth * 0.82);
  const up = S.neckUp + 0.12 * s1 * power;
  const nd = norm([1, up, 0]);
  const nk = mad(add(shoP, [0.04, 0.04, 0]), nd, S.neck);
  bone(add(shoP, [0.02, 0.03, 0]), S.girth * 0.72 + S.mane, nk, S.head * 0.44 + S.mane * 0.3);
  const hd = norm([1, -0.34 + 0.12 * c1, 0]);
  const skull = add(nk, [0.03, 0.02, 0]);
  bone(skull, S.head * 0.52, mad(skull, hd, S.snout * 0.45), S.head * 0.4);
  const nose = mad(skull, hd, S.snout + 0.05);
  bone(mad(skull, hd, S.snout * 0.35), S.head * 0.33, nose, S.head * 0.2);
  const jaw = 0.05 + 0.03 * Math.max(0, s1) * power;
  bone(mad(skull, [0.4, -1, 0], S.head * 0.3), S.head * 0.24, add(nose, [-0.03, -jaw, 0]), S.head * 0.13);
  for (const z of [-1, 1]) {
    bone(add(skull, [-0.02, S.head * 0.35, z * S.head * 0.3]), 0.022, add(skull, [-0.055 - 0.02 * s1, S.head * 0.35 + 0.085 * S.ears, z * S.head * 0.45]), 0.006);
    if (S.antlers) {
      const r = add(skull, [-0.02, S.head * 0.4, z * 0.035]);
      const a1 = add(r, [-0.1, 0.17, z * 0.12]), a2 = add(a1, [0.02, 0.2, z * 0.1]), a3 = add(a2, [0.12, 0.12, z * -0.02]);
      bone(r, 0.016, a1, 0.013); bone(a1, 0.013, a2, 0.011); bone(a2, 0.011, a3, 0.005);
      bone(mad(r, sub(a1, r), 0.35), 0.011, add(r, [0.14, 0.12, z * 0.07]), 0.004);
      bone(a1, 0.011, add(a1, [0.15, 0.08, z * 0.03]), 0.004);
      bone(mad(a1, sub(a2, a1), 0.6), 0.01, add(a1, [-0.08, 0.27, z * 0.1]), 0.004);
    }
  }
  const legs = [[shoP, 0.0, 1, 1], [shoP, 0.14, -1, 1], [hipP, 0.5, 1, 0], [hipP, 0.62, -1, 0]];
  for (const [root, off, z, front] of legs) {
    const f = fract(ph + off);
    // Stance sweeps back along the ground, swing lifts and reaches.
    const st = 0.38, reach = S.leg * 0.62 * power;
    let fx, fy;
    if (f < st) { const k = f / st; fx = lerp(reach, -reach, k); fy = 0; } else { const k = (f - st) / (1 - st); fx = lerp(-reach, reach, smoothstep(0, 1, k)); fy = Math.sin(k * Math.PI) * S.leg * 0.44 * power; }
    const hip = add(root, [front ? 0.03 : -0.04, -0.05, z * S.girth * 0.55]);
    const foot = [hip[0] + fx + (front ? 0.05 : -0.02), 0.035 + fy, z * S.girth * 0.5];
    const l1 = S.leg * 0.5, l2 = S.leg * 0.56;
    const lift = add(foot, [front ? -0.02 : -0.05, S.leg * 0.24, 0]);
    const [kn, hock] = joint(hip, lift, l1 * 0.92, l2 * 0.72, front ? [-1, 0.1, 0] : [1, 0.1, 0]);
    const ft = add(hock, sub(foot, lift));
    bone(hip, S.girth * 0.62, mad(hip, sub(kn, hip), 0.6), S.limb * 1.75);
    bone(mad(hip, sub(kn, hip), 0.45), S.limb * 1.9, kn, S.limb * 1.25);
    bone(kn, S.limb * 1.2, hock, S.limb * 0.8);
    bone(hock, S.limb * 0.8, ft, S.limb * 0.72);
    bone(ft, S.limb * 0.8, add(ft, [0.05, -0.012, 0]), S.limb * 0.62);
  }
  let t = add(hipP, [-S.girth * 0.7, 0.05, 0]);
  for (let i = 0; i < 4; i++) {
    const a = 0.25 + 0.35 * Math.sin(ph * TAU - i * 0.8) - i * 0.12;
    const n = add(t, mul([-Math.cos(a), Math.sin(a), 0.12 * Math.sin(ph * Math.PI - i)], S.tail / 4));
    const r = species === 'panther' ? 0.024 : 0.03 + 0.02 * Math.sin((i + 1) * 0.8);
    bone(t, r, n, i === 3 ? 0.008 : r); t = n;
  }
  return { bones: b, head: skull, hands: [], centre: [0.1, S.leg, 0], radius: 1.35 };
}

/** A serpent swimming through the room along a knot, flexing with the bar. */
export function serpent(time, beat, seed, { n = 38, girth = 0.16, coils = 1, spread = [1.5, 0.75, 0.55] } = {}) {
  const b = [], R = rng(Math.floor(seed * 9999) + 1);
  const a1 = R.int(1, 2), a2 = R.int(2, 3), ph = R() * TAU;
  const at = (s) => {
    const u = time * 0.55 - s * 2.6 * coils;
    return [
      spread[0] * Math.sin(u * a1 * 0.7 + ph) + 0.16 * Math.sin(u * 5 + beat * 0.4),
      spread[1] * Math.sin(u * a2 * 0.62) + 0.13 * Math.cos(u * 4.3),
      -0.75 + spread[2] * Math.cos(u * 1.1 + ph * 2),
    ];
  };
  const rad = (s) => girth * Math.pow(Math.sin(Math.PI * clamp(0.1 + s * 0.9)), 0.6) * (1 - 0.55 * s);
  let prev = at(0);
  for (let i = 1; i <= n; i++) {
    const p = at(i / n);
    b.push([...prev, rad((i - 1) / n), ...p, i === n ? 0.01 : rad(i / n)]);
    prev = p;
  }
  const h = at(0), f = norm(sub(at(-0.015), at(0.03)));
  let side = norm(cross(f, [0, 1, 0]));
  const up = norm(cross(side, f));
  const g = girth, o = (x, y, z) => add(h, add(add(mul(side, x * g), mul(up, y * g)), mul(f, z * g)));
  const gape = 0.25 + 0.45 * Math.max(0, Math.sin(beat * Math.PI * 0.5));
  const head = [];
  head.push([...o(0, 0.05, 0.1), g * 0.92, ...o(0, 0.18, 1.3), g * 0.62]);
  head.push([...o(0, 0.2, 1.2), g * 0.6, ...o(0, 0.12, 2.7), g * 0.3]);
  head.push([...o(0, -0.35, 0.5), g * 0.5, ...o(0, -0.45 - gape, 2.4), g * 0.2]);
  for (const z of [-1, 1]) {
    head.push([...o(z * 0.55, 0.65, 0.6), g * 0.2, ...o(z * 1.15, 1.15, -1.5), g * 0.03]);
    head.push([...o(z * 0.75, 0.2, 0.3), g * 0.16, ...o(z * 1.6, 0.35, -1.1), g * 0.03]);
  }
  return { bones: [...head, ...b], head: h, hands: [], headBones: head.length, centre: [0, 0, -0.75], radius: 3.2 };
}

/** Pack figures into one uniform block. Returns the ranges the shader needs. */
export const MAX_BONES = 88;
export function packBones(figures, out) {
  let n = 0;
  const ranges = [];
  for (const f of figures) {
    const start = n;
    for (const b of f.bones) { if (n >= MAX_BONES) break; out.set(b, n * 8); n++; }
    ranges.push([start, n]);
  }
  return ranges;
}
