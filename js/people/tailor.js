// Measures a body, so jewellery sits on skin and waistbands fit, whoever wears them.

import { V } from './rig.js';

export class Tailor {
  constructor(ch, rig) {
    this.ch = ch; this.rig = rig; const p = ch.views.pos, c = ch.views.cloth, l = ch.views.leg, n = p.length / 4, S = 1 / 26000; this.n = n;
    this.P = new Float32Array(n * 3); this.arm = new Float32Array(n); this.leg = new Float32Array(n); this.b = rig.views.bones; this.w = rig.views.weights;
    for (let i = 0; i < n; i++) { this.P[i * 3] = p[i * 4] * S + (c[i * 4] * S) / 4; this.P[i * 3 + 1] = (p[i * 4 + 1] + 32000) * S + (c[i * 4 + 1] * S) / 4; this.P[i * 3 + 2] = p[i * 4 + 2] * S + (c[i * 4 + 2] * S) / 4; this.arm[i] = c[i * 4 + 3] / 12000; this.leg[i] = l[i * 2] / 12000; }
    this.bands = new Map(); for (let i = 0; i < n; i++) { if (this.arm[i] > -0.12) continue; const k = Math.floor(this.P[i * 3 + 1] * 40); let a = this.bands.get(k); if (!a) this.bands.set(k, (a = [])); a.push(i); } this.memo = new Map();
    this.ix = Object.fromEntries(rig.bones.map((b, i) => [b, i])); this.J = ch.joints; this.T = ch.tails; this.H = ch.neck - ch.crotch;
  }
  at(i) { return [this.P[i * 3], this.P[i * 3 + 1], this.P[i * 3 + 2]]; }
  y(torso) { return this.ch.crotch + torso * this.H; }
  /** Point of the torso in a direction (0 = front, turning towards the left hand) at a height. */
  around(y, a, cz = null) {
    const Z = cz ?? this.axisZ(y), dx = Math.sin(a), dz = Math.cos(a), k0 = Math.floor(y * 40); let best = -1, bs = 1e9;
    for (let k = k0 - 2; k <= k0 + 2; k++) for (const i of this.bands.get(k) || []) { const py = this.P[i * 3 + 1] - y; if (Math.abs(py) > 0.05) continue; const x = this.P[i * 3], z = this.P[i * 3 + 2] - Z, r = Math.hypot(x, z), off = (dz * x - dx * z), f = dx * x + dz * z; if (f <= 0) continue; const s = py * py + off * off * 1.0 - r * 0.0002; if (s < bs) { bs = s; best = i; } }
    const p = this.at(best), r = Math.hypot(p[0], p[2] - Z); return { i: best, p: [dx * r, y, Z + dz * r], n: [dx, 0, dz], r };
  }
  axisZ(y) { const k = Math.round(y * 50); this.az ||= {}; if (this.az[k] === undefined) { let lo = 1e9, hi = -1e9; for (let i = 0; i < this.n; i++) if (this.arm[i] <= -0.12 && Math.abs(this.P[i * 3 + 1] - y) < 0.02 && Math.abs(this.P[i * 3]) < 0.04) { lo = Math.min(lo, this.P[i * 3 + 2]); hi = Math.max(hi, this.P[i * 3 + 2]); } this.az[k] = hi > lo ? (lo + hi) / 2 : 0; } return this.az[k]; }
  /** Girth of a limb: `t` along the bone from a to b. */
  cuff(a, b, t) {
    const key = `${a}|${b}|${t.toFixed(3)}`; let c = this.memo.get(key); if (!c) { c = this.girth(a, b, t); this.memo.set(key, c); } return c;
  }
  girth(a, b, t) {
    const A = this.J[this.ix[a]], B = this.J[this.ix[b]], d = V.sub(B, A), L = V.len(d), u = V.mul(d, 1 / L), o = V.add(A, V.mul(d, t)); let c = [0, 0, 0], k = 0; const near = []; for (let i = 0; i < this.n; i++) { if (Math.abs(this.P[i * 3] - o[0]) > 0.11 || Math.abs(this.P[i * 3 + 1] - o[1]) > 0.11 || Math.abs(this.P[i * 3 + 2] - o[2]) > 0.11) continue; const q = V.sub(this.at(i), o), h = V.dot(q, u); if (Math.abs(h) > 0.014) continue; const r = V.sub(q, V.mul(u, h)); if (V.len(r) > 0.1) continue; near.push(r); c = V.add(c, r); k++; } c = V.mul(c, 1 / Math.max(k, 1)); const r = near.reduce((s, q) => s + V.len(V.sub(q, c)), 0) / Math.max(k, 1); return { o: V.add(o, c), u, r: r || 0.03 };
  }
  /** Front-most point of the head at a height and offset. */
  face(x, y) { let best = -1, bz = -9; const H = this.ix.head; if (!this.skull) { this.skull = []; for (let i = 0; i < this.n; i++) if (this.P[i * 3 + 1] > this.J[H][1] - 0.02 && this.arm[i] < -0.1) this.skull.push(i); } for (const i of this.skull) { if (Math.abs(this.P[i * 3] - x) > 0.011) continue; const d = Math.hypot(this.P[i * 3] - x, this.P[i * 3 + 1] - y); if (d < 0.011 && this.P[i * 3 + 2] - d * 0.8 > bz) { bz = this.P[i * 3 + 2] - d * 0.8; best = i; } } return best < 0 ? [x, y, this.J[H][2] + 0.1] : [x, y, this.P[best * 3 + 2]]; }
  /** Lobe of an ear. */
  lobe(s) { const sg = s === 'L' ? 1 : -1, e = this.J[this.ix[`eye.${s}`]]; let best = 0, bx = -9; for (let i = 0; i < this.n; i++) { const y = this.P[i * 3 + 1]; if (y > e[1] - 0.028 || y < e[1] - 0.05) continue; const x = this.P[i * 3] * sg - Math.abs(y - e[1] + 0.04) * 0.4; if (this.arm[i] > -0.2) continue; if (x > bx) { bx = x; best = i; } } return this.at(best); }
  /** Four-bone skinning of one body vertex on the CPU, for pins. */
  pin(i, extra = [0, 0, 0]) { return { v: V.add(this.at(i), extra), b: [0, 1, 2, 3].map((k) => this.b[i * 4 + k]), w: [0, 1, 2, 3].map((k) => this.w[i * 4 + k] / 255) }; }
}

/** Where a pinned point is on the posed body, stage space. */
export function posed(rig, pin) {
  const o = rig.out; let x = 0, y = 0, z = 0; const v = pin.v;
  for (let k = 0; k < 4; k++) { const w = pin.w[k]; if (!w) continue; const m = pin.b[k] * 12; x += w * (o[m] * v[0] + o[m + 1] * v[1] + o[m + 2] * v[2] + o[m + 3]); y += w * (o[m + 4] * v[0] + o[m + 5] * v[1] + o[m + 6] * v[2] + o[m + 7]); z += w * (o[m + 8] * v[0] + o[m + 9] * v[1] + o[m + 10] * v[2] + o[m + 11]); }
  return [x, y, z];
}
