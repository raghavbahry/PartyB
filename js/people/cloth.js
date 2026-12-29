// Cloth, hair and dangling things: points with weight, held together by threads that
// cannot stretch, pushed out of the body and off the floor.

import { Q, V } from './rig.js';

const STEP = 1 / 180;
/**
 * How to cut a frame into equal steps. The steps always fill the frame exactly: with a
 * fixed step, some frames get one more than others, and everything that hangs shudders.
 */
export function beats(dt, step, most) { const n = Math.max(1, Math.min(most, Math.round(dt / step))); return [n, Math.min(dt, step * most) / n]; }

/** The parts of a body that cloth must stay outside of, as capsules in stage space. */
export class Body {
  constructor(rig, set = 'all') {
    this.rig = rig; const I = (n) => rig.i(n), k = rig.ch.male ? 1.12 : 1; this.list = [];
    const add = (a, b, r0, r1, oa = [0, 0, 0], ob = [0, 0, 0]) => this.list.push({ a: I(a), b: I(b), r0: r0 * k, r1: r1 * k, oa, ob });
    for (const s of ['L', 'R']) { add(`upperleg01.${s}`, `lowerleg01.${s}`, 0.094, 0.062, [0, 0, 0.012], [0, 0, 0.01]); add(`lowerleg01.${s}`, `foot.${s}`, 0.062, 0.043, [0, 0, -0.014], [0, 0, 0]); add(`foot.${s}`, `toe1-1.${s}`, 0.045, 0.035); }
    add('upperleg01.L', 'upperleg01.R', 0.115, 0.115, [0, 0.015, -0.025], [0, 0.015, -0.025]); add('spine05', 'spine03', 0.118, 0.108, [0, 0.02, -0.005], [0, 0, 0]);
    if (set === 'mane') { this.list.length = 0; add('spine03', 'spine01', 0.112, 0.118); add('clavicle.L', 'clavicle.R', 0.088, 0.088, [0.03, -0.025, -0.012], [-0.03, -0.025, -0.012]); add('neck01', 'neck03', 0.058, 0.055); for (const s of ['L', 'R']) { add(`clavicle.${s}`, `upperarm01.${s}`, 0.062, 0.058); add(`upperarm01.${s}`, `lowerarm01.${s}`, 0.054, 0.042); } add('spine02', 'spine02', 0.074, 0.074, [0.07, 0.045, 0.075], [0.071, 0.045, 0.075]); add('spine02', 'spine02', 0.074, 0.074, [-0.07, 0.045, 0.075], [-0.071, 0.045, 0.075]); }
    if (set === 'hair') { add('spine04', 'spine01', 0.1, 0.1, [0, 0, 0.0], [0, 0, 0.0]); add('clavicle.L', 'clavicle.R', 0.08, 0.08, [0.03, -0.03, 0], [-0.03, -0.03, 0]); for (const s of ['L', 'R']) add(`upperarm01.${s}`, `lowerarm01.${s}`, 0.05, 0.04); }
    if (set === 'all') { add('spine03', 'spine01', 0.108, 0.118); add('clavicle.L', 'clavicle.R', 0.095, 0.095, [0.03, -0.02, -0.01], [-0.03, -0.02, -0.01]); add('neck01', 'head', 0.06, 0.06); add('head', 'head', 0.098, 0.098, [0, 0.075, 0.015], [0, 0.076, 0.015]); for (const s of ['L', 'R']) { add(`upperarm01.${s}`, `lowerarm01.${s}`, 0.055, 0.042); add(`lowerarm01.${s}`, `wrist.${s}`, 0.042, 0.028); } }
    this.c = new Float32Array(this.list.length * 8); this.p = new Float32Array(this.list.length * 8);
  }
  update() {
    this.p.set(this.c); const R = this.rig, s = R.place.s;
    this.list.forEach((q, k) => { const a = R.stage(V.add(R.X[q.a], Q.rot(R.W[q.a], q.oa))), b = R.stage(V.add(R.X[q.b], Q.rot(R.W[q.b], q.ob))); this.c.set([a[0], a[1], a[2], q.r0 * s, b[0], b[1], b[2], q.r1 * s], k * 8); });
  }
  /** Push one point out. Returns true when it touched. */
  static push(c, n, P, i, pad) {
    let hit = false;
    for (let k = 0; k < n; k++) {
      const o = k * 8, ax = c[o], ay = c[o + 1], az = c[o + 2], bx = c[o + 4] - ax, by = c[o + 5] - ay, bz = c[o + 6] - az, px = P[i] - ax, py = P[i + 1] - ay, pz = P[i + 2] - az, bb = bx * bx + by * by + bz * bz; let t = bb > 1e-9 ? (px * bx + py * by + pz * bz) / bb : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
      const dx = px - bx * t, dy = py - by * t, dz = pz - bz * t, r = c[o + 3] + (c[o + 7] - c[o + 3]) * t + pad, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < r * r && d2 > 1e-12) { const m = r / Math.sqrt(d2) - 1; P[i] += dx * m; P[i + 1] += dy * m; P[i + 2] += dz * m; hit = true; }
    }
    return hit;
  }
}

/** Real legs, measured: how far the flesh sits in front of the bone and how thick it is, hip to knee and knee to ankle. */
const THIGH = [[0.004, 0.094], [0.012, 0.09], [0.0205, 0.084], [0.0225, 0.079], [0.0175, 0.0755], [0.0145, 0.068], [0.0105, 0.058], [0.001, 0.056]], SHIN = [[-0.0155, 0.054], [-0.02, 0.056], [-0.02, 0.052], [-0.014, 0.046], [-0.012, 0.039], [-0.004, 0.036]];
/** The legs as a string of balls: a skirt must stay outside all of them, measured the way it hangs. */
export class Hull {
  constructor(rig) {
    this.rig = rig; const k = rig.ch.male ? 1.1 : 1, I = (n) => rig.i(n); this.s = [];
    for (const s of 'LR') { const h = I(`upperleg01.${s}`), n = I(`lowerleg01.${s}`), f = I(`foot.${s}`), t = I(`toe1-1.${s}`); THIGH.forEach(([z, r], i) => this.s.push([h, n, i / 7, r * k, z, h])); SHIN.forEach(([z, r], i) => this.s.push([n, f, (i + 1) / 6, r * k, z, n])); this.s.push([f, t, 0.6, 0.045 * k]); }
    this.s.push([I('upperleg01.L'), I('upperleg01.R'), 0.24, 0.106 * k, -0.018, 0], [I('upperleg01.L'), I('upperleg01.R'), 0.76, 0.106 * k, -0.018, 0]); this.c = new Float32Array(this.s.length * 4); this.p = new Float32Array(this.c.length); this.yaw = 0; this.was = 0;
  }
  update() { this.p.set(this.c); const R = this.rig, s = R.place.s; this.s.forEach(([a, b, t, r, z, o], k) => { let q = V.lerp(R.X[a], R.X[b], t); if (z) q = V.add(q, Q.rot(R.W[o], [0, o ? 0 : 0.02, z])); q = R.stage(q); this.c.set([q[0], q[1], q[2], r * s], k * 4); }); const f = Q.rot(R.W[0], [0, 0, 1]); this.was = this.yaw; this.yaw = Math.atan2(f[0], f[2]) + R.place.yaw; let d = this.yaw - this.was; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2)); this.was = this.yaw - d; }
}

/**
 * A sheet of cols x rows. Pins follow the body; everything else falls, swings and flares.
 * `width(r)` and `drop` give its cut in metres.
 */
export class Cloth {
  constructor({ cols, rows, ring = false, width, drop, pins, air = 0.35, damp = 0.9975, carry = 5, weight = 1, stiff = 0.25, scale = 1, pad = 0.008, swell = 0, volume = 0, angles = null, lift = null, rounds = 7 }) {
    Object.assign(this, { cols, rows, ring, pins, air, damp, carry, weight, stiff, scale, pad, swell, volume, angles, lift, rounds }); const n = cols * rows; this.n = n;
    this.P = new Float32Array(n * 3); this.O = new Float32Array(n * 3); this.im = new Float32Array(n).fill(1); this.goal = new Float32Array(n * 3); this.was = new Float32Array(n * 3); this.width = width; this.drop = drop; this.dl = drop / (rows - 1);
    this.pinned = []; for (const p of pins) { this.im[p.i] = 0; this.pinned.push(p.i); }
    // tether: nothing may hang further from its pin than its own thread allows
    this.tether = []; for (let c = 0; c < cols; c++) { let last = -1; for (let r = 0; r < rows; r++) { const i = r * cols + c; if (!this.im[i]) last = r; else if (last >= 0) this.tether.push([i, last * cols + c, (r - last) * this.dl]); } }
    this.fresh = true; this.clock = 0; this.open = false;
  }
  /** Where the pins are now, in stage space. */
  hold(at) { this.was.set(this.goal); this.pinned.forEach((i, k) => { const g = at(this.pins[k]); this.goal[i * 3] = g[0]; this.goal[i * 3 + 1] = g[1]; this.goal[i * 3 + 2] = g[2]; }); }
  /** Lay it out hanging from its pins before the first frame. */
  drape(centre) {
    this.clock = 0;
    const { cols, rows, P, O } = this, s = this.scale;
    for (let c = 0; c < cols; c++) { let last = -1; for (let r = 0; r < rows; r++) { const i = r * cols + c; if (!this.im[i]) { last = i; for (let k = 0; k < 3; k++) P[i * 3 + k] = this.goal[i * 3 + k]; continue; }
      const p = last >= 0 ? last : this.pinned[0], up = last >= 0 ? r - Math.floor(last / cols) : r, dx = P[p * 3] - centre[0], dz = P[p * 3 + 2] - centre[2], l = Math.hypot(dx, dz) || 1, o = this.ring ? 0.35 : 0.05; P[i * 3] = P[p * 3] + (dx / l) * up * this.dl * s * o + (last < 0 ? c * 0.02 * s : 0); P[i * 3 + 1] = P[p * 3 + 1] - up * this.dl * s * 0.92; P[i * 3 + 2] = P[p * 3 + 2] + (dz / l) * up * this.dl * s * o; } }
    O.set(P); this.was.set(this.goal); this.fresh = false;
  }
  step(dt, body, floorY, wind = [0, 0, 0]) {
    if (!(dt > 0)) return; const [n, h] = beats(dt, STEP, 8); this.span = n * h; this.age = (this.age || 0) + dt;
    if (this.h && Math.abs(h / this.h - 1) > 1e-4) { const { P, O } = this, k = h / this.h; for (let i = 0; i < P.length; i++) O[i] = P[i] - (P[i] - O[i]) * k; } this.h = h;
    for (let k = 1; k <= n; k++) this.sub(h, k / n, body, floorY, wind);
  }
  /** Every thread once, so the inner loop has nothing to work out. */
  weave() {
    const { cols, rows, ring, dl } = this, H = [], S = [], join = ring && !this.open;
    for (let r = 1; r < rows; r++) { const w = this.width(r / (rows - 1)) / (join ? cols : cols - 1); for (let c = 0; c < cols - (join ? 0 : 1); c++) H.push(r * cols + c, r * cols + ((c + 1) % cols), w); }
    for (let r = 0; r < rows - 1; r++) { const w = this.width((r + 0.5) / (rows - 1)) / cols, D = Math.hypot(w, dl); for (let c = 0; c < cols - (join ? 0 : 1); c++) { const j = (c + 1) % cols; S.push(r * cols + c, (r + 1) * cols + j, D, r * cols + j, (r + 1) * cols + c, D); } }
    this.H = new Float64Array(H); this.S = new Float64Array(S); this.T = new Float64Array(this.tether.flat()); this.az = new Float32Array(cols); for (let c = 0; c < cols; c++) this.az[c] = this.angles ? this.angles[c] : (c / cols) * Math.PI * 2;
  }
  sub(h, t, body, floorY, wind) {
    if (!this.H) this.weave();
    const hull = body instanceof Hull ? body : null; if (hull) body = null; const { P, O, im, cols, rows, scale: s, air } = this, turn = this.ring, ring = this.ring && !this.open, g = -9.81 * s * h * h * this.weight, N = this.n, nc = body ? body.list.length : 0, C = body ? (this.cap ||= new Float32Array(nc * 8)) : null, damp = Math.pow(this.damp, h * 90);
    if (body) for (let i = 0; i < nc * 8; i++) C[i] = body.p[i] + (body.c[i] - body.p[i]) * t;
    // pleats are stiff around the waist: they carry a turn down into the skirt, and the turn throws it outwards
    let wy = 0, cx = 0, cz = 0; if (turn) { let num = 0, den = 1e-9, mx = 0, mz = 0; const m = this.pinned.length; for (const i of this.pinned) { cx += this.goal[i * 3] / m; cz += this.goal[i * 3 + 2] / m; mx += (this.goal[i * 3] - this.was[i * 3]) / m; mz += (this.goal[i * 3 + 2] - this.was[i * 3 + 2]) / m; } if (this.carry) { for (const i of this.pinned) { const rx = this.goal[i * 3] - cx, rz = this.goal[i * 3 + 2] - cz, qx = this.goal[i * 3] - this.was[i * 3] - mx, qz = this.goal[i * 3 + 2] - this.was[i * 3 + 2] - mz; num += rz * qx - rx * qz; den += rx * rx + rz * rz; } wy = (num / den) * (h / Math.max(this.span || h, h)); } cx -= mx * (1 - t); cz -= mz * (1 - t); }
    // The air is never quite still. It pushes on the face of the cloth, not along it, so a turning skirt lifts and floats.
    const T = this.age || 0, stir = 0.16 + 0.35 * Math.hypot(wind[0], wind[2]), ka = Math.min(0.9, air * h * 14), hs = h * s, lim = 9 * hs;
    for (let i = 0; i < N; i++) {
      const a = i * 3; if (!im[i]) { for (let k = 0; k < 3; k++) { const v = this.was[a + k] + (this.goal[a + k] - this.was[a + k]) * t; O[a + k] = P[a + k]; P[a + k] = v; } continue; }
      let vx = (P[a] - O[a]) * damp, vy = (P[a + 1] - O[a + 1]) * damp, vz = (P[a + 2] - O[a + 2]) * damp; const r = (i / cols) | 0, c = i - r * cols;
      if (air > 0) { const l = ring ? r * cols + ((c + cols - 1) % cols) : r * cols + (c > 0 ? c - 1 : 0), q = ring ? r * cols + ((c + 1) % cols) : r * cols + (c < cols - 1 ? c + 1 : c), u = (r > 0 ? r - 1 : 0) * cols + c, d = (r < rows - 1 ? r + 1 : r) * cols + c;
        const ux = P[q * 3] - P[l * 3], uy = P[q * 3 + 1] - P[l * 3 + 1], uz = P[q * 3 + 2] - P[l * 3 + 2], wx = P[d * 3] - P[u * 3], wY = P[d * 3 + 1] - P[u * 3 + 1], wz = P[d * 3 + 2] - P[u * 3 + 2]; let nx = uy * wz - uz * wY, ny = uz * wx - ux * wz, nz = ux * wY - uy * wx; const m = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= m; ny /= m; nz /= m;
        const e = stir * Math.sin((P[a] * 2.3 + P[a + 2] * 1.7) / s + T * 1.9 + Math.sin(T * 0.7 + (P[a + 1] * 3.1) / s) * 1.6), rv = (vx - (wind[0] + e) * hs) * nx + (vy - wind[1] * hs) * ny + (vz - (wind[2] + e * 0.7) * hs) * nz; vx -= nx * rv * ka; vy -= ny * rv * ka; vz -= nz * rv * ka; if (this.swell) { const w = this.swell * h * hs * (r / rows); vx += nx * w; vy += ny * w; vz += nz * w; } }
      if (wy) { const k = this.carry * h * (1 - 0.6 * (r / rows)), rx = P[a] - cx, rz = P[a + 2] - cz; vx += (wy * rz - vx) * k; vz += (-wy * rx - vz) * k; }
      const v = Math.sqrt(vx * vx + vy * vy + vz * vz); if (v > lim) { const k = lim / v; vx *= k; vy *= k; vz *= k; }
      O[a] = P[a]; O[a + 1] = P[a + 1]; O[a + 2] = P[a + 2]; P[a] += vx; P[a + 1] += vy + g; P[a + 2] += vz;
    }
    const dl = this.dl * s, vol = this.volume, { H, S } = this, soft = this.stiff, rub = 1 - Math.exp(-14 * h), laps = this.laps || 3;
    let B = null, nb = 0, yaw = 0; if (hull) { nb = hull.s.length; B = this.balls ||= new Float32Array(nb * 4); for (let i = 0; i < nb * 4; i++) B[i] = hull.p[i] + (hull.c[i] - hull.p[i]) * t; yaw = hull.was + (hull.yaw - hull.was) * t; }
    for (let it = 0; it < laps; it++) {
      for (let q = 0; q < H.length; q += 3) { // round the cloth: it folds freely but cannot be pulled wider than it was cut
        const a = H[q] * 3, b = H[q + 1] * 3, w = H[q + 2] * s, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, wa = im[H[q]], wb = im[H[q + 1]], ww = wa + wb; if (!ww) continue; let L, k; if (d > w) { L = w; k = 0.95; } else if (vol && d < w * vol) { L = w * vol; k = 0.5; } else if (!vol && d < w * 0.45) { L = w * 0.45; k = soft * 0.4; } else continue;
        const m = ((d - L) / d / ww) * k, x = dx * m, y = dy * m, z = dz * m; if (wa) { P[a] += x; P[a + 1] += y; P[a + 2] += z; } if (wb) { P[b] -= x; P[b + 1] -= y; P[b + 2] -= z; } }
      for (let q = 0; q < S.length; q += 3) { const a = S[q] * 3, b = S[q + 1] * 3, L = S[q + 2] * s, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 < L * L) continue; const d = Math.sqrt(d2), wa = im[S[q]], wb = im[S[q + 1]], ww = wa + wb; if (!ww) continue; const m = ((d - L) / d / ww) * 0.4, x = dx * m, y = dy * m, z = dz * m; if (wa) { P[a] += x; P[a + 1] += y; P[a + 2] += z; } if (wb) { P[b] -= x; P[b + 1] -= y; P[b + 2] -= z; } }
      for (let i = 0; i < N - cols; i++) { // down the cloth, waist first
        const a = i * 3, b = a + cols * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, wa = im[i], wb = im[i + cols], ww = wa + wb; if (ww) { const m = (d - dl) / d / ww, x = dx * m, y = dy * m, z = dz * m; if (wa) { P[a] += x; P[a + 1] += y; P[a + 2] += z; } if (wb) { P[b] -= x; P[b + 1] -= y; P[b + 2] -= z; } }
        if (i < N - 2 * cols && soft > 0) { const e = b + cols * 3, ex = P[e] - P[a], ey = P[e + 1] - P[a + 1], ez = P[e + 2] - P[a + 2], l = Math.sqrt(ex * ex + ey * ey + ez * ez) + 1e-9, we = im[i + 2 * cols], wt = wa + we; if (l < dl * 2 && wt) { const m = ((l - dl * 2) / l / wt) * soft * 0.3; if (wa) { P[a] += ex * m; P[a + 1] += ey * m; P[a + 2] += ez * m; } if (we) { P[e] -= ex * m; P[e + 1] -= ey * m; P[e + 2] -= ez * m; } } } }
      if (it === laps - 1) for (let q = 0, Z = this.T; q < Z.length; q += 3) { const a = Z[q + 1] * 3, b = Z[q] * 3, L = Z[q + 2] * s * 1.015, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > L * L) { const m = L / Math.sqrt(d2) - 1; P[b] += dx * m; P[b + 1] += dy * m; P[b + 2] += dz * m; } }
      if (body && it !== 0) for (let i = 0; i < N; i++) if (im[i] && Body.push(C, nc, P, i * 3, this.pad * s) && it === laps - 1) { const a = i * 3; O[a] += (P[a] - O[a]) * rub; O[a + 1] += (P[a + 1] - O[a + 1]) * rub; O[a + 2] += (P[a + 2] - O[a + 2]) * rub; } // skin drags cloth along
      if (hull && it === laps - 1) this.clear(B, nb, yaw, cx, cz, rub);
      if (floorY !== undefined) for (let i = 0; i < N; i++) { const a = i * 3; if (im[i] && P[a + 1] < floorY + 0.004) { P[a + 1] = floorY + 0.004; O[a] += (P[a] - O[a]) * rub * 2.2; O[a + 2] += (P[a + 2] - O[a + 2]) * rub * 2.2; } }
    }
    if (!Number.isFinite(P[N * 3 - 1] + P[(N >> 1) * 3])) this.fresh = true;
  }
  /**
   * Keep a skirt outside the legs. Seen from the waist, every leg is a string of balls and
   * every point moves straight out until it is past them. A thread guards the gap to its
   * neighbours too, so a pointed foot cannot slip out between two of them.
   */
  clear(B, nb, yaw, cx, cz, rub) {
    const { P, O, im, cols, scale: s, lift, az } = this, N = this.n, pad0 = this.pad * s, gapY = this.dl * s * 0.5, arc = Math.PI / cols;
    for (let i = cols; i < N; i++) {
      if (!im[i]) continue; const a = i * 3, c = i % cols, rx = P[a] - cx, rz = P[a + 2] - cz, rr = Math.sqrt(rx * rx + rz * rz), th = az[c] + yaw, w = Math.min(1, rr / (0.16 * s)); let dx = Math.sin(th) * (1.15 - w), dz = Math.cos(th) * (1.15 - w); if (rr > 1e-6) { dx += (rx / rr) * w; dz += (rz / rr) * w; } const dm = Math.hypot(dx, dz) || 1; dx /= dm; dz /= dm;
      const pad = lift ? pad0 + lift[c] * s : pad0, own = P[a] * dx + P[a + 2] * dz, gapX = arc * rr; let need = -1e9;
      for (let k = 0; k < nb; k++) { const o = k * 4, R = B[o + 3] + pad; let dy = P[a + 1] - B[o + 1]; dy = dy > gapY ? dy - gapY : dy < -gapY ? dy + gapY : 0; if (dy > R || dy < -R) continue; let l = Math.abs((P[a] - B[o]) * dz - (P[a + 2] - B[o + 2]) * dx); l = l > gapX ? l - gapX : 0; const q = R * R - dy * dy - l * l; if (q <= 0) continue; const e = B[o] * dx + B[o + 2] * dz + Math.sqrt(q); if (e > need) need = e; }
      if (need > own) { const m = Math.min(need - own, 0.06 * s); P[a] += dx * m; P[a + 2] += dz * m; O[a] += dx * m * 0.8 + (P[a] - O[a]) * rub; O[a + 1] += (P[a + 1] - O[a + 1]) * rub; O[a + 2] += dz * m * 0.8 + (P[a + 2] - O[a + 2]) * rub; }
    }
  }
}

/** Strings of points: loose hair, a braid, earrings. Each springs back towards its resting shape. */
export class Strings {
  constructor(list, scale) { this.scale = scale; this.list = list.map((c) => ({ ...c, len: c.rest.slice(1).map((p, i) => V.len(V.sub(p, c.rest[i]))), P: null, O: null })); this.clock = 0; }
  step(rig, dt, body, wind = [0, 0, 0]) {
    if (!(dt > 0)) return; const [n, h] = beats(dt, 1 / 120, 5), q0 = this.h ? h / this.h : 1; this.h = h; const s = this.scale, C = body?.c, nc = body?.list.length || 0;
    for (const c of this.list) {
      const at = (p) => rig.stage(V.add(rig.X[c.bone], Q.rot(rig.W[c.bone], V.sub(p, rig.J[c.bone])))), goal = c.rest.map(at), hold = 0.08 + 0.92 * Math.min(1, Math.max(0, Q.rot(rig.W[c.bone], [0, 1, 0])[1] * 1.15)); if (!c.P) { c.P = goal.map((p) => [...p]); c.O = goal.map((p) => [...p]); c.from = goal[0]; }
      if (q0 !== 1) c.P.forEach((p, i) => { for (let q = 0; q < 3; q++) c.O[i][q] = p[q] - (p[q] - c.O[i][q]) * q0; }); const g0 = c.from, dk = Math.pow(c.damp ?? 0.975, h * 90); for (let k = 1; k <= n; k++) {
        const t = k / n, root = V.lerp(g0, goal[0], t); c.P[0] = root;
        for (let i = 1; i < c.P.length; i++) { const p = c.P[i], o = c.O[i], v = V.mul(V.sub(p, o), dk), l = V.len(v), m = 9 * h * s; if (l > m) for (let q = 0; q < 3; q++) v[q] *= m / l; c.O[i] = [...p]; const h2 = h * h; for (let q = 0; q < 3; q++) p[q] += v[q] + (q === 1 ? -9.81 * s * h2 * (c.weight ?? 1) : 0) + wind[q] * h2 * s * 4; const sp = (1 - Math.pow(1 - (c.spring || 0), h * 90)) * hold * (1 - (i - 1) / c.P.length); for (let q = 0; q < 3; q++) p[q] += (goal[i][q] - p[q]) * sp; }
        for (let it = 0; it < 4; it++) { for (let i = 1; i < c.P.length; i++) { const a = c.P[i - 1], b = c.P[i], d = V.sub(b, a), l = V.len(d) || 1e-6, L = c.len[i - 1] * s, m = (l - L) / l; if (i === 1) for (let q = 0; q < 3; q++) b[q] -= d[q] * m; else for (let q = 0; q < 3; q++) { a[q] += d[q] * m * 0.35; b[q] -= d[q] * m * 0.65; } } if (C && c.pad !== undefined) for (let i = 1; i < c.P.length; i++) Body.push(C, nc, c.P[i], 0, c.pad * s); }
      }
      c.from = goal[0];
    }
  }
  /** One bone per segment: where it is and how it has turned from rest. */
  bones(rig, out = []) {
    const { p, s, yaw } = rig.place, iy = Q.axis([0, 1, 0], -yaw); let k = 0; const back = (x) => V.mul(Q.rot(iy, V.sub(x, p)), 1 / s);
    for (const c of this.list) for (let i = 0; i + 1 < c.rest.length; i++) { const a = back(c.P[i]), d = Q.rot(iy, V.sub(c.P[i + 1], c.P[i])), r = Q.rot(rig.W[c.bone], V.sub(c.rest[i + 1], c.rest[i])); out[k++] = { w: Q.mul(Q.arc(r, d), rig.W[c.bone]), x: a, j: c.rest[i] }; }
    out.length = k; return out;
  }
}
