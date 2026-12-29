// Cloth, hair and dangling things: points with weight, held together by threads that
// cannot stretch, pushed out of the body and off the floor.

import { Q, V } from './rig.js';

const STEP = 1 / 90;

/** The parts of a body that cloth must stay outside of, as capsules in stage space. */
export class Body {
  constructor(rig, set = 'all') {
    this.rig = rig; const I = (n) => rig.i(n), k = rig.ch.male ? 1.12 : 1; this.list = [];
    const add = (a, b, r0, r1, oa = [0, 0, 0], ob = [0, 0, 0]) => this.list.push({ a: I(a), b: I(b), r0: r0 * k, r1: r1 * k, oa, ob });
    for (const s of ['L', 'R']) { add(`upperleg01.${s}`, `lowerleg01.${s}`, 0.092, 0.062); add(`lowerleg01.${s}`, `foot.${s}`, 0.062, 0.043); add(`foot.${s}`, `toe1-1.${s}`, 0.045, 0.035); }
    add('upperleg01.L', 'upperleg01.R', 0.115, 0.115, [0, 0.015, -0.025], [0, 0.015, -0.025]); add('spine05', 'spine03', 0.118, 0.108, [0, 0.02, -0.005], [0, 0, 0]);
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

/** The legs as a string of balls: a skirt must stay outside all of them, measured the way it hangs. */
export class Hull {
  constructor(rig) {
    this.rig = rig; const k = rig.ch.male ? 1.1 : 1, I = (n) => rig.i(n); this.s = [];
    for (const s of 'LR') { const h = I(`upperleg01.${s}`), n = I(`lowerleg01.${s}`), f = I(`foot.${s}`), t = I(`toe1-1.${s}`); for (let i = 1; i <= 7; i++) this.s.push([h, n, i / 7, (0.088 - 0.032 * (i / 7)) * k]); for (let i = 1; i <= 6; i++) this.s.push([n, f, i / 6, (0.062 - 0.02 * (i / 6)) * k]); this.s.push([f, t, 0.6, 0.045 * k]); }
    this.s.push([I('upperleg01.L'), I('upperleg01.R'), 0.24, 0.106 * k, -0.018], [I('upperleg01.L'), I('upperleg01.R'), 0.76, 0.106 * k, -0.018]); this.c = new Float32Array(this.s.length * 4); this.p = new Float32Array(this.c.length); this.yaw = 0; this.was = 0;
  }
  update() { this.p.set(this.c); const R = this.rig, s = R.place.s; this.s.forEach(([a, b, t, r, z], k) => { let q = V.lerp(R.X[a], R.X[b], t); if (z) q = V.add(q, Q.rot(R.W[0], [0, 0.02, z])); q = R.stage(q); this.c.set([q[0], q[1], q[2], r * s], k * 4); }); const f = Q.rot(R.W[0], [0, 0, 1]); this.was = this.yaw; this.yaw = Math.atan2(f[0], f[2]) + R.place.yaw; let d = this.yaw - this.was; d -= Math.PI * 2 * Math.round(d / (Math.PI * 2)); this.was = this.yaw - d; }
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
    this.clock = Math.min(this.clock + dt, STEP * 5); const n = Math.floor(this.clock / STEP); if (n < 1) return; this.clock -= n * STEP; this.span = n * STEP;
    for (let k = 1; k <= n; k++) this.sub(STEP, k / n, body, floorY, wind);
  }
  sub(h, t, body, floorY, wind) {
    const hull = body instanceof Hull ? body : null; if (hull) body = null; const { P, O, im, cols, rows, scale: s, damp, air } = this, turn = this.ring, ring = this.ring && !this.open, g = -9.81 * s * h * h * this.weight, N = this.n, nc = body ? body.list.length : 0, C = body ? (this.cap ||= new Float32Array(nc * 8)) : null;
    if (body) for (let i = 0; i < nc * 8; i++) C[i] = body.p[i] + (body.c[i] - body.p[i]) * t;
    // pleats are stiff around the waist: they carry a turn down into the skirt, and the turn throws it outwards
    let wy = 0, cx = 0, cz = 0; if (turn && this.carry) { let num = 0, den = 1e-9, mx = 0, mz = 0; const m = this.pinned.length; for (const i of this.pinned) { cx += this.goal[i * 3] / m; cz += this.goal[i * 3 + 2] / m; mx += (this.goal[i * 3] - this.was[i * 3]) / m; mz += (this.goal[i * 3 + 2] - this.was[i * 3 + 2]) / m; } for (const i of this.pinned) { const rx = this.goal[i * 3] - cx, rz = this.goal[i * 3 + 2] - cz, qx = this.goal[i * 3] - this.was[i * 3] - mx, qz = this.goal[i * 3 + 2] - this.was[i * 3 + 2] - mz; num += rz * qx - rx * qz; den += rx * rx + rz * rz; } wy = (num / den) * (h / Math.max(this.span || h, h)); }
    // air pushes on the face of the cloth, not along it, so a turning skirt lifts and floats
    for (let i = 0; i < N; i++) {
      const a = i * 3; if (!im[i]) { for (let k = 0; k < 3; k++) { const v = this.was[a + k] + (this.goal[a + k] - this.was[a + k]) * t; O[a + k] = P[a + k]; P[a + k] = v; } continue; }
      let vx = (P[a] - O[a]) * damp, vy = (P[a + 1] - O[a + 1]) * damp, vz = (P[a + 2] - O[a + 2]) * damp;
      if (air > 0) { const c = i % cols, r = (i / cols) | 0, l = ring ? r * cols + ((c + cols - 1) % cols) : r * cols + Math.max(c - 1, 0), q = ring ? r * cols + ((c + 1) % cols) : r * cols + Math.min(c + 1, cols - 1), u = Math.max(r - 1, 0) * cols + c, d = Math.min(r + 1, rows - 1) * cols + c;
        const ux = P[q * 3] - P[l * 3], uy = P[q * 3 + 1] - P[l * 3 + 1], uz = P[q * 3 + 2] - P[l * 3 + 2], wx = P[d * 3] - P[u * 3], wy = P[d * 3 + 1] - P[u * 3 + 1], wz = P[d * 3 + 2] - P[u * 3 + 2]; let nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx; const m = Math.hypot(nx, ny, nz) || 1; nx /= m; ny /= m; nz /= m;
        const rv = (vx - wind[0] * h * s) * nx + (vy - wind[1] * h * s) * ny + (vz - wind[2] * h * s) * nz, k = Math.min(0.9, air * h * 14); vx -= nx * rv * k; vy -= ny * rv * k; vz -= nz * rv * k; if (this.swell) { const w = this.swell * h * h * s * (r / rows); const sg = ny < 0 ? 1 : -1; void sg; vx += nx * w; vy += ny * w; vz += nz * w; } }
      if (wy) { const k = this.carry * h * (1 - 0.6 * (((i / cols) | 0) / rows)); const rx = P[a] - cx, rz = P[a + 2] - cz; vx += (wy * rz - vx) * k; vz += (-wy * rx - vz) * k; }
      const lim = 0.09 * s, v = Math.hypot(vx, vy, vz); if (v > lim) { const k = lim / v; vx *= k; vy *= k; vz *= k; }
      O[a] = P[a]; O[a + 1] = P[a + 1]; O[a + 2] = P[a + 2]; P[a] += vx; P[a + 1] += vy + g; P[a + 2] += vz;
    }
    const link = (i, j, L, k, only) => { const a = i * 3, b = j * 3, dx = P[b] - P[a], dy = P[b + 1] - P[a + 1], dz = P[b + 2] - P[a + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, w = im[i] + im[j]; if (w === 0 || (only && d < L)) return; const m = ((d - L) / d / w) * k; if (im[i]) { P[a] += dx * m; P[a + 1] += dy * m; P[a + 2] += dz * m; } if (im[j]) { P[b] -= dx * m; P[b + 1] -= dy * m; P[b + 2] -= dz * m; } };
    const dl = this.dl * s, vol = this.volume; let B = null, D = null, nb = 0;
    if (hull) { nb = hull.s.length; B = this.balls ||= new Float32Array(nb * 4); for (let i = 0; i < nb * 4; i++) B[i] = hull.p[i] + (hull.c[i] - hull.p[i]) * t; const yaw = hull.was + (hull.yaw - hull.was) * t; D = this.dirs ||= new Float32Array(cols * 2); for (let c = 0; c < cols; c++) { const a = (this.angles ? this.angles[c] : (c / cols) * Math.PI * 2) + yaw; D[c * 2] = Math.sin(a); D[c * 2 + 1] = Math.cos(a); } }
    const last = (this.rounds - 1) & ~1; for (let it = 0; it < this.rounds; it++) {
      for (let r = 0; r < rows; r++) { const w = (this.width(r / (rows - 1)) / (ring ? cols : cols - 1)) * s; for (let c = 0; c < cols - (ring ? 0 : 1); c++) { const i = r * cols + c, j = r * cols + ((c + 1) % cols); link(i, j, w, 0.9, true); if (vol) { const a = i * 3, b = j * 3, m = Math.hypot(P[b] - P[a], P[b + 1] - P[a + 1], P[b + 2] - P[a + 2]); if (m < w * vol) link(i, j, w * vol, 0.6, false); } else if (!ring || this.stiff > 0) link(i, j, w * 0.45, this.stiff * 0.4, false); } }
      for (let r = 0; r < rows - 1; r++) for (let c = 0; c < cols; c++) { const i = r * cols + c; link(i, i + cols, dl, 1, false); if (r < rows - 2) link(i, i + 2 * cols, dl * 2, this.stiff * 0.35, false); if (ring || c < cols - 1) { const j = (r + 1) * cols + ((c + 1) % cols), w = (this.width((r + 0.5) / (rows - 1)) / cols) * s, D = Math.hypot(w, dl); link(i, j, D, 0.35, true); link(r * cols + ((c + 1) % cols), i + cols, D, 0.35, true); } }
      for (const [i, j, L] of this.tether) link(j, i, L * s * 1.015, 1, true);
      if (body && (it & 1) === 0) for (let i = 0; i < N; i++) if (im[i] && Body.push(C, nc, P, i * 3, this.pad * s) && it === last) { const a = i * 3; O[a] += (P[a] - O[a]) * 0.35; O[a + 1] += (P[a + 1] - O[a + 1]) * 0.35; O[a + 2] += (P[a + 2] - O[a + 2]) * 0.35; } // skin drags cloth along
      if (hull && (it === last || it === last - 2)) { const pad0 = this.pad * s; for (let i = cols; i < N; i++) { if (!im[i]) continue; const a = i * 3, ci = i % cols, c = ci * 2, dx = D[c], dz = D[c + 1], pad = this.lift ? pad0 + this.lift[ci] * s : pad0; let need = -1e9; const own = P[a] * dx + P[a + 2] * dz;
        for (let k = 0; k < nb; k++) { const o = k * 4, R = B[o + 3] + pad, dy = P[a + 1] - B[o + 1]; if (dy > R || dy < -R) continue; const l = (P[a] - B[o]) * dz - (P[a + 2] - B[o + 2]) * dx, q = R * R - dy * dy - l * l; if (q <= 0) continue; const e = B[o] * dx + B[o + 2] * dz + Math.sqrt(q); if (e > need) need = e; }
        if (need > own) { const m = Math.min(need - own, 0.05 * s); P[a] += dx * m; P[a + 2] += dz * m; if (it === last) { O[a] += dx * m * 0.85 + (P[a] - O[a]) * 0.12; O[a + 2] += dz * m * 0.85 + (P[a + 2] - O[a + 2]) * 0.12; } } } }
      if (floorY !== undefined) for (let i = 0; i < N; i++) { const a = i * 3; if (im[i] && P[a + 1] < floorY + 0.004) { P[a + 1] = floorY + 0.004; O[a] += (P[a] - O[a]) * 0.4; O[a + 2] += (P[a + 2] - O[a + 2]) * 0.4; } }
    }
    for (let i = 0; i < N * 3; i++) if (!Number.isFinite(P[i])) { this.fresh = true; break; }
  }
}

/** Strings of points: loose hair, a braid, earrings. Each springs back towards its resting shape. */
export class Strings {
  constructor(list, scale) { this.scale = scale; this.list = list.map((c) => ({ ...c, len: c.rest.slice(1).map((p, i) => V.len(V.sub(p, c.rest[i]))), P: null, O: null })); this.clock = 0; }
  step(rig, dt, body, wind = [0, 0, 0]) {
    this.clock = Math.min(this.clock + dt, STEP * 5); const n = Math.floor(this.clock / STEP); this.clock -= n * STEP; const s = this.scale, C = body?.c, nc = body?.list.length || 0;
    for (const c of this.list) {
      const at = (p) => rig.stage(V.add(rig.X[c.bone], Q.rot(rig.W[c.bone], V.sub(p, rig.J[c.bone])))), goal = c.rest.map(at), hold = 0.08 + 0.92 * Math.min(1, Math.max(0, Q.rot(rig.W[c.bone], [0, 1, 0])[1] * 1.15)); if (!c.P) { c.P = goal.map((p) => [...p]); c.O = goal.map((p) => [...p]); c.from = goal[0]; }
      const g0 = c.from; for (let k = 1; k <= n; k++) {
        const t = k / n, root = V.lerp(g0, goal[0], t); c.P[0] = root;
        for (let i = 1; i < c.P.length; i++) { const p = c.P[i], o = c.O[i], v = V.mul(V.sub(p, o), c.damp ?? 0.975), l = V.len(v), m = 0.1 * s; if (l > m) for (let q = 0; q < 3; q++) v[q] *= m / l; c.O[i] = [...p]; const h2 = STEP * STEP; for (let q = 0; q < 3; q++) p[q] += v[q] + (q === 1 ? -9.81 * s * h2 * (c.weight ?? 1) : 0) + wind[q] * h2 * s * 4; const sp = (c.spring || 0) * hold * (1 - (i - 1) / c.P.length); for (let q = 0; q < 3; q++) p[q] += (goal[i][q] - p[q]) * sp; }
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
