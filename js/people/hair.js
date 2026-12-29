// Hair that is really there: thousands of strands growing out of the scalp, carried by a
// few dozen simulated locks. A lock has weight, cannot stretch, is slowed by the air,
// lies on the skull, slides over the shoulders and swings on after the head has stopped.

import { clamp, rng, smoothstep } from '../core/math.js';
import { beats } from './cloth.js';
import { V } from './rig.js';

export const NODES = 14, MANE_H = 512;
const STEP = 1 / 120;

/** The ways to wear it. Lengths in metres. `keep` is how strongly the first part holds its styling. */
export const CUTS = {
  waves: { length: 0.5, vary: 0.2, wave: 0.0085, turns: 3.4, clump: 0.5, frizz: 0.0022, keep: [0.62, 0.3, 0.13, 0.05, 0.02], lift: 0.4, part: 0.022, drag: 1.5 },
  sleek: { length: 0.62, vary: 0.06, wave: 0.0012, turns: 1, clump: 0.8, frizz: 0.0007, keep: [0.7, 0.34, 0.12, 0.03], lift: 0.12, part: 0, drag: 1.1 },
  curls: { length: 0.36, vary: 0.25, wave: 0.0135, turns: 7.5, clump: 0.45, frizz: 0.005, keep: [0.7, 0.42, 0.26, 0.16, 0.09, 0.05], lift: 1.0, part: 0.03, drag: 2 },
  pony: { length: 0.6, vary: 0.16, wave: 0.006, turns: 2.6, clump: 0.5, frizz: 0.0014, keep: [], lift: 0, part: 0, drag: 1.2, tie: [0, 0.112, -0.078], pinned: 5, spread: 0.026 },
};

/** Where hair starts: height above the eyes, going round from the forehead to the nape. */
const LINE = [[0, 0.074], [28, 0.075], [46, 0.066], [60, 0.044], [72, 0.012], [84, 0.02], [98, 0.034], [112, 0.022], [126, -0.014], [145, -0.058], [180, -0.072]];
const hairline = (deg) => { const a = Math.abs(deg); for (let i = 1; i < LINE.length; i++) if (a <= LINE[i][0]) { const [x0, y0] = LINE[i - 1], [x1, y1] = LINE[i]; return y0 + ((y1 - y0) * (a - x0)) / (x1 - x0); } return LINE[LINE.length - 1][1]; };

const scalps = new WeakMap();
/** Points on the head that can grow hair, evenly spread, with the way the skin faces. */
function scalp(ch, rig) {
  let s = scalps.get(ch); if (s) return s;
  const p = ch.views.pos, I = rig.views.index, S = 1 / 26000, at = (i) => [p[i * 4] * S, (p[i * 4 + 1] + 32000) * S, p[i * 4 + 2] * S], ix = (n) => rig.bones.indexOf(n), eye = ch.joints[ix('eye.L')], H = ch.joints[ix('head')];
  const mid = [0, eye[1] + 0.03, 0]; let lo = [9, 9, 9], hi = [-9, -9, -9]; const skull = [];
  for (let i = 0; i < p.length / 4; i++) { const q = at(i); if (q[1] < eye[1] + 0.03 || Math.abs(q[0]) > 0.13) continue; skull.push(q); for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); } }
  mid[2] = (lo[2] + hi[2]) / 2; const rad = [(hi[0] - lo[0]) / 2, hi[1] - mid[1], (hi[2] - lo[2]) / 2], R = rng(77), tris = []; let sum = 0;
  const grows = (q) => { const az = (Math.atan2(q[0], q[2] - mid[2]) * 180) / Math.PI, h = q[1] - eye[1] - hairline(az); return smoothstep(-0.002, 0.011, h); };
  for (let t = 0; t < I.length; t += 3) { const a = at(I[t]), b = at(I[t + 1]), c = at(I[t + 2]), m = V.mul(V.add(V.add(a, b), c), 1 / 3); if (m[1] < eye[1] - 0.09 || Math.abs(m[0]) > 0.12 || m[2] > hi[2] + 0.01 || Math.hypot(m[0], m[2] - mid[2]) < 0.03 && m[1] < mid[1]) continue; const n = V.cross(V.sub(b, a), V.sub(c, a)), A = V.len(n) / 2; if (A < 1e-9) continue; const u = V.mul(n, 0.5 / A), out = V.sub(m, mid), g = Math.max(grows(a), grows(b), grows(c)); if (g <= 0 || V.dot(u, V.unit(out)) < 0.35) continue; sum += A; tris.push([a, b, c, u, sum]); }
  const pts = [], pick = () => { const x = R() * sum; let i = 0, j = tris.length - 1; while (i < j) { const k = (i + j) >> 1; if (tris[k][4] < x) i = k + 1; else j = k; } const [a, b, c, n] = tris[i]; let u = R(), v = R(); if (u + v > 1) { u = 1 - u; v = 1 - v; } return { p: V.add(a, V.add(V.mul(V.sub(b, a), u), V.mul(V.sub(c, a), v))), n }; };
  let guard = 0; while (pts.length < 7000 && guard++ < 60000) { const q = pick(); if (R() < grows(q.p)) pts.push(q); }
  s = { pts, mid, rad, eye, head: H, bone: ix('head') }; scalps.set(ch, s); return s;
}

export class Mane {
  /** `share` (0 to 1) thins the count for a crowd. */
  constructor(ch, rig, cut, { seed = 0.5, share = 1, length, body }) {
    const K = this.cut = { ...CUTS[cut] || CUTS.waves }; if (length) K.length = length; this.body = body; const s = this.s = scalp(ch, rig), R = rng(Math.floor(seed * 9999) + 3), G = this.G = Math.round(20 + 24 * share), N = NODES; this.count = Math.round(5600 * share); this.wide = Math.sqrt(1 / share);
    const src = Array.from({ length: this.count }, (_, i) => s.pts[(i * 7919 + Math.floor(seed * 1000)) % s.pts.length]);
    // guides stand as far from each other as they can
    const g = [src[0]], far = src.map((q) => V.len(V.sub(q.p, src[0].p))); while (g.length < G) { let b = 0; for (let i = 0; i < src.length; i += 2) if (far[i] > far[b]) b = i; g.push(src[b]); for (let i = 0; i < src.length; i++) far[i] = Math.min(far[i], V.len(V.sub(src[i].p, src[b].p))); }
    this.pinned = K.pinned || 1; this.rest = new Float32Array(G * N * 3); this.seg = new Float32Array(G); const T = K.tie && [K.tie[0] + s.mid[0], K.tie[1] * (s.rad[1] / 0.105) + s.mid[1], s.mid[2] + K.tie[2] * (s.rad[2] / 0.095)];
    g.forEach((q, i) => {
      const L = K.length * (1 - K.vary * 0.5 * R()), put = (k, p) => this.rest.set(p, (i * N + k) * 3); put(0, q.p); const o = V.sub(q.p, s.mid), top = clamp(o[1] / s.rad[1]), side = q.p[0] - K.part > 0 ? 1 : -1;
      if (T) { // combed over the skull to the tie, then free
        const a = V.unit(V.sub(q.p, s.mid)), b = V.unit(V.sub(T, s.mid)), r0 = V.len(o), r1 = V.len(V.sub(T, s.mid)), P = this.pinned; for (let k = 1; k < P; k++) { const t = k / (P - 1), d = V.unit(V.lerp(a, b, t)), e = 1 / Math.hypot(d[0] / (s.rad[0] + 0.006), d[1] / (s.rad[1] + 0.007), d[2] / (s.rad[2] + 0.006)), r = Math.max(e, r0 + (r1 - r0) * t) * (k === P - 1 ? r1 / Math.max(e, r1) : 1); put(k, V.add(s.mid, V.mul(d, r))); }
        const L1 = L / (N - P), jit = [(R() - 0.5) * 2, R() - 0.5, (R() - 0.5) * 2]; for (let k = P; k < N; k++) { const t = (k - P + 1) / (N - P); put(k, V.add(T, [jit[0] * K.spread * t, 0.045 * Math.sin(Math.min(1, t * 2.4) * Math.PI) - L * t * 0.93, -0.035 - 0.06 * Math.sqrt(t) + jit[2] * K.spread * t])); } this.seg[i] = L1; return; }
      const l = L / (N - 1); this.seg[i] = l; let p = [...q.p], d = V.unit(V.add(V.mul(q.n, 0.35 + 0.9 * K.lift), [side * (0.25 + 0.75 * top), -0.9 * (1 - top) - 0.1, o[2] > 0 ? -0.75 * top - 0.1 : -0.35])); const front = smoothstep(-0.01, 0.05, o[2]), goal = [side * (0.12 + 0.35 * front), -1, -0.16 - 0.5 * front];
      for (let k = 1; k < N; k++) { p = V.add(p, V.mul(d, l)); const e = V.sub(p, s.mid), m = Math.hypot(e[0] / (s.rad[0] + 0.012 + 0.02 * K.lift), e[1] / (s.rad[1] + 0.012 + 0.02 * K.lift), e[2] / (s.rad[2] + 0.012 + 0.016 * K.lift)); if (m < 1) p = V.add(s.mid, V.mul(e, 1 / m)); put(k, p); d = V.unit(V.lerp(d, V.unit(goal), 0.34)); }
    });
    // neighbours keep a distance: that is what gives hair its body
    this.near = []; for (let a = 0; a < G; a++) { const d = g.map((q, b) => [b, V.len(V.sub(q.p, g[a].p))]).filter((x) => x[0] !== a).sort((x, y) => x[1] - y[1]).slice(0, 4); for (const [b, l] of d) if (a < b || !this.near.some((x) => x[0] === b && x[1] === a)) this.near.push([a, b, clamp(l, 0.008, 0.028) * (K.tie ? 0.45 : 0.85)]); }
    this.data = new Float32Array(this.count * 12); const sideOf = (p) => (p[0] > K.part ? 1 : -1); src.forEach((q, i) => { const d = g.map((x, b) => [b, Math.hypot((x.p[0] - q.p[0]) * 2.2, x.p[1] - q.p[1], x.p[2] - q.p[2]) + 1e-3 + (!K.tie && sideOf(x.p) !== sideOf(q.p) ? 9 : 0)]).sort((x, y) => x[1] - y[1]).slice(0, 3), w = d.map((x) => 1 / x[1] ** 3), sw = w[0] + w[1] + w[2], stray = R() < 0.05; this.data.set([...q.p, R(), d[0][0], d[1][0], d[2][0], R(), w[0] / sw, w[1] / sw, w[2] / sw, (stray ? 1.03 : 1) * (1 - K.vary * R() * R())], i * 12); });
    const n = G * N * 3; this.P = new Float32Array(n); this.O = new Float32Array(n); this.goal = new Float32Array(n); this.fresh = true; this.clock = 0; this.M = new Float32Array(12); this.W = new Float32Array(12); this.tex = new Float32Array(G * N * 4); this.row = 0;
  }

  /** Let it fall into place once, standing still. That shape is what the styling remembers. */
  groom(rig) {
    const s = rig.place.s, keep = { ...rig.place }; rig.reset(); rig.place.p = [0, 0, 0]; rig.place.yaw = 0; rig.solve(); rig.matrices(null); this.body.update(); this.body.update(); const o = this.s.bone * 12, M = rig.out.slice(o, o + 12), { P, O, rest, G, pinned } = this;
    for (let i = 0; i < P.length; i += 3) { const x = rest[i], y = rest[i + 1], z = rest[i + 2]; P[i] = M[0] * x + M[1] * y + M[2] * z + M[3]; P[i + 1] = M[4] * x + M[5] * y + M[6] * z + M[7]; P[i + 2] = M[8] * x + M[9] * y + M[10] * z + M[11]; } O.set(P);
    for (let i = 0; i < 320; i++) { this.sub(M, 1, s, [0, 0, 0]); if (i < 200) for (let j = 0; j < P.length; j++) O[j] += (P[j] - O[j]) * 0.06; }
    for (let c = 0; c < G; c++) for (let k = pinned; k < NODES; k++) { const i = (c * NODES + k) * 3; for (let a = 0; a < 3; a++) rest[i + a] = (P[i + a] - M[a * 4 + 3]) / s; } Object.assign(rig.place, keep); this.fresh = true;
  }

  /** `rig.out` must hold this frame's matrices. */
  step(rig, dt, wind = [0, 0, 0]) {
    const o = this.s.bone * 12, M = rig.out.subarray(o, o + 12), { G, P, O, goal, rest, seg, cut, near } = this, N = NODES, scale = rig.place.s; this.scale = scale;
    const place = (m, out) => { for (let i = 0; i < G * N * 3; i += 3) { const x = rest[i], y = rest[i + 1], z = rest[i + 2]; out[i] = m[0] * x + m[1] * y + m[2] * z + m[3]; out[i + 1] = m[4] * x + m[5] * y + m[6] * z + m[7]; out[i + 2] = m[8] * x + m[9] * y + m[10] * z + m[11]; } };
    let turn = 0; for (const a of [0, 1, 2, 4, 5, 6, 8, 9, 10]) turn += M[a] * this.M[a]; const jump = Math.hypot(M[3] - this.M[3], M[7] - this.M[7], M[11] - this.M[11]) > 1.2 || turn < 1.4 * scale * scale; if (this.fresh || jump) { this.M.set(M); place(M, P); O.set(P); this.fresh = false; for (let i = 0; i < 30; i++) this.sub(M, 1, scale, wind); O.set(P); this.pack(); return; }
    if (dt > 0) { const [n, h] = beats(dt, STEP, 5); if (this.h && this.h !== h) { const q = h / this.h; for (let i = 0; i < P.length; i++) O[i] = P[i] - (P[i] - O[i]) * q; } this.h = h; for (let k = 1; k <= n; k++) { const t = k / n; for (let i = 0; i < 12; i++) this.W[i] = this.M[i] + (M[i] - this.M[i]) * t; this.sub(this.W, t, scale, wind); } this.M.set(M); }
    this.pack(); void goal; void seg; void cut; void near;
  }
  sub(M, t, s, wind) {
    const { G, P, O, rest, seg, cut, near, pinned } = this, N = NODES, h = this.h || STEP, g = 9.81 * s * h * h, up = M[5] / s, hold = clamp(0.12 + 0.95 * up, 0.04, 1), drag = Math.exp(-cut.drag * h), lim = 9 * h * s, keep = cut.keep, wx = wind[0] * h * s * 0.5, wz = wind[2] * h * s * 0.5;
    for (let c = 0; c < G; c++) for (let k = 0; k < N; k++) {
      const i = (c * N + k) * 3, x = rest[i], y = rest[i + 1], z = rest[i + 2], fixed = k < pinned, kp = fixed ? 1 : keep[k - 1] || 0; let gx = 0, gy = 0, gz = 0; if (kp) { gx = M[0] * x + M[1] * y + M[2] * z + M[3]; gy = M[4] * x + M[5] * y + M[6] * z + M[7]; gz = M[8] * x + M[9] * y + M[10] * z + M[11]; }
      if (fixed) { O[i] = P[i]; O[i + 1] = P[i + 1]; O[i + 2] = P[i + 2]; P[i] = gx; P[i + 1] = gy; P[i + 2] = gz; continue; }
      const f = (1 - drag) * (0.5 + k / N); let vx = (P[i] - O[i]) * drag + wx * f, vy = (P[i + 1] - O[i + 1]) * drag, vz = (P[i + 2] - O[i + 2]) * drag + wz * f; const l = Math.sqrt(vx * vx + vy * vy + vz * vz); if (l > lim) { const q = lim / l; vx *= q; vy *= q; vz *= q; }
      O[i] = P[i]; O[i + 1] = P[i + 1]; O[i + 2] = P[i + 2]; P[i] += vx; P[i + 1] += vy - g; P[i + 2] += vz; if (kp) { const q = kp * hold * 0.35; P[i] += (gx - P[i]) * q; P[i + 1] += (gy - P[i + 1]) * q; P[i + 2] += (gz - P[i + 2]) * q; }
    }
    // the skull, as an egg in the head's own frame, and the shoulders, neck and back
    const side0 = (c) => rest[c * N * 3] - cut.part || 1, e = this.s, rx = e.rad[0] + 0.007, ry = e.rad[1] + 0.007, rz = e.rad[2] + 0.007, i2 = 1 / (s * s), B = this.body, C = B?.c, p0 = B?.p, nb = B ? B.list.length : 0;
    for (let it = 0; it < 3; it++) {
      for (const [a, b, d] of near) for (let k = pinned + 1; k < N; k++) { const i = (a * N + k) * 3, j = (b * N + k) * 3, dx = P[j] - P[i], dy = P[j + 1] - P[i + 1], dz = P[j + 2] - P[i + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, w = d * s * (1 + 0.5 * (k / N)); if (l > w) continue; const q = ((l - w) / l) * 0.22; P[i] += dx * q; P[i + 1] += dy * q; P[i + 2] += dz * q; P[j] -= dx * q; P[j + 1] -= dy * q; P[j + 2] -= dz * q; }
      for (let c = 0; c < G; c++) { const L = seg[c] * s; for (let k = pinned; k < N; k++) {
        const i = (c * N + k) * 3; if (k + 1 < N) { const j = i + 3, a = i - 3, dx = P[j] - P[a], dy = P[j + 1] - P[a + 1], dz = P[j + 2] - P[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, w = L * 1.62; if (l < w && k > pinned) { const q = ((w - l) / l) * 0.3; P[j] += dx * q; P[j + 1] += dy * q; P[j + 2] += dz * q; } }
        const X = P[i] - M[3], Y = P[i + 1] - M[7], Z = P[i + 2] - M[11]; let x = (M[0] * X + M[4] * Y + M[8] * Z) * i2 - e.mid[0], y = (M[1] * X + M[5] * Y + M[9] * Z) * i2 - e.mid[1], z = (M[2] * X + M[6] * Y + M[10] * Z) * i2 - e.mid[2]; { const fx = x / 0.071, fy = (y + 0.052) / 0.088, fz = (z - 0.052) / 0.075, q = fx * fx + fy * fy + fz * fz; if (q < 1 && k > 1) { const a = Math.sign(x || side0(c)) * 0.071 * Math.sqrt(Math.max(0, 1 - fy * fy - fz * fz)), nx = x + (a - x) * 0.5, dx = nx - x; const wx = M[0] * dx, wy = M[4] * dx, wz = M[8] * dx; P[i] += wx; P[i + 1] += wy; P[i + 2] += wz; O[i] += wx * 0.8; O[i + 1] += wy * 0.8; O[i + 2] += wz * 0.8; x = nx; } }
        const low = y < 0 ? 0.86 : 1, m = (x * x) / (rx * rx * low * low) + (y * y) / (ry * ry * 1.7) * (y < 0 ? 1 : 1.7) + (z * z) / (rz * rz);
        if (m < 1 && m > 1e-6) { const q = 1 / Math.sqrt(m); x = x * q + e.mid[0]; y = y * q + e.mid[1]; z = z * q + e.mid[2]; const nx = M[0] * x + M[1] * y + M[2] * z + M[3], ny = M[4] * x + M[5] * y + M[6] * z + M[7], nz = M[8] * x + M[9] * y + M[10] * z + M[11]; O[i] += (nx - P[i]) * 0.8 + (P[i] - O[i]) * 0.12; O[i + 1] += (ny - P[i + 1]) * 0.8 + (P[i + 1] - O[i + 1]) * 0.12; O[i + 2] += (nz - P[i + 2]) * 0.8 + (P[i + 2] - O[i + 2]) * 0.12; P[i] = nx; P[i + 1] = ny; P[i + 2] = nz; }
        if (k > 2) for (let b = 0; b < nb; b++) { const o = b * 8, u = 1 - t, ax = p0[o] * u + C[o] * t, ay = p0[o + 1] * u + C[o + 1] * t, az = p0[o + 2] * u + C[o + 2] * t, bx = p0[o + 4] * u + C[o + 4] * t - ax, by = p0[o + 5] * u + C[o + 5] * t - ay, bz = p0[o + 6] * u + C[o + 6] * t - az, qx = P[i] - ax, qy = P[i + 1] - ay, qz = P[i + 2] - az, bb = bx * bx + by * by + bz * bz; let f = bb > 1e-9 ? (qx * bx + qy * by + qz * bz) / bb : 0; f = f < 0 ? 0 : f > 1 ? 1 : f; const dx = qx - bx * f, dy = qy - by * f, dz = qz - bz * f, r = C[o + 3] + (C[o + 7] - C[o + 3]) * f + 0.005 * s, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= r * r || d2 < 1e-12) continue; const q = r / Math.sqrt(d2) - 1; P[i] += dx * q; P[i + 1] += dy * q; P[i + 2] += dz * q; O[i] += dx * q * 0.8 + (P[i] - O[i]) * 0.06; O[i + 1] += dy * q * 0.8 + (P[i + 1] - O[i + 1]) * 0.06; O[i + 2] += dz * q * 0.8 + (P[i + 2] - O[i + 2]) * 0.06; }
      } }
      // threads pull both ways; after a few rounds what is left is taken out from the scalp down
      for (let c = 0; c < G; c++) { const L = seg[c] * s; for (let r = 0; r < 2; r++) for (let q = 0; q < N - pinned; q++) { const k = r ? N - 1 - q : pinned + q, i = (c * N + k) * 3, a = i - 3, dx = P[i] - P[a], dy = P[i + 1] - P[a + 1], dz = P[i + 2] - P[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, m = (L / l - 1) * (k === pinned ? 1 : 0.5); P[i] += dx * m; P[i + 1] += dy * m; P[i + 2] += dz * m; if (k > pinned) { P[a] -= dx * m; P[a + 1] -= dy * m; P[a + 2] -= dz * m; } } }
    }
    for (let c = 0; c < G; c++) { const L = seg[c] * s; for (let k = pinned; k < N; k++) { const i = (c * N + k) * 3, a = i - 3, dx = P[i] - P[a], dy = P[i + 1] - P[a + 1], dz = P[i + 2] - P[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, q = L / l - 1, cx = dx * q, cy = dy * q, cz = dz * q; P[i] += cx; P[i + 1] += cy; P[i + 2] += cz; O[i] += cx * 0.9; O[i + 1] += cy * 0.9; O[i + 2] += cz * 0.9; }
      // strands rub against each other: speeds along a lock even out
      for (let k = N - 1; k > pinned; k--) { const i = (c * N + k) * 3; for (let q = 0; q < 3; q++) { const v = P[i + q] - O[i + q], u = P[i + q - 3] - O[i + q - 3], m = (u - v) * 0.045; O[i + q] -= m; if (k > pinned + 1) O[i + q - 3] += m; } } }
    if (!Number.isFinite(P[(N - 1) * 3])) this.fresh = true;
  }
  pack() { const { P, tex } = this; for (let i = 0, j = 0; i < P.length; i += 3, j += 4) { tex[j] = P[i]; tex[j + 1] = P[i + 1]; tex[j + 2] = P[i + 2]; } }
}
