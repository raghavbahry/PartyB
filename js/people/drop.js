// A length of silk from the ceiling: taut and gathered as far as the last place it is
// held, loose from there down, with the tail swinging behind the spin.

import { TAU, clamp } from '../core/math.js';
import { beats } from './cloth.js';
import { Q, V } from './rig.js';

const STEP = 1 / 90, NODES = 13;

export class Drop {
  constructor({ side, prop, wide = 0.62, long = 1.7, cols = 6, rows = 40, tail = 17, scale = 1 }) {
    Object.assign(this, { side, prop, wide, long, cols, rows, tail, scale }); this.P = new Float32Array(cols * rows * 3); this.fresh = true; this.clock = 0; this.rounds = 1; this.C = null; this.t = side === 'L' ? 0 : 2.1;
  }
  hold() {}
  drape() { this.fresh = false; this.C = null; }
  /** Where one of the named places on the body is, in her own frame. */
  place(name, r, y) {
    const s = name.slice(-1), at = (n) => r.X[r.i(`${n}.${s}`)];
    if (name.startsWith('hand')) return V.lerp(at('wrist'), at('finger3-1'), 0.85);
    if (name.startsWith('foot')) return V.lerp(at('foot'), at('toe1-1'), 0.35);
    if (name.startsWith('knee')) return at('lowerleg01');
    if (name.startsWith('hip')) return V.add(at('upperleg01'), Q.rot(r.W[0], [s === 'L' ? 0.055 : -0.055, 0.03, -0.075]));
    return [0, y, 0];
  }
  step(dt, body, floor, wind) {
    const f = this.f, r = f.r, A = f.actor, a = A.from?.silk || A.to.silk, b = A.to.silk, k = A.cur.k ?? 1, sc = r.place.s, one = (S) => S[this.side].map((n) => this.place(n, r, A.cur.y)), pa = one(a), pb = one(b);
    const pts = [this.prop.top(this.side), ...pb.map((p, i) => V.lerp(pa[i], p, k))].map((p) => r.stage(p)), last = pts[pts.length - 1];
    // the loose end: a chain of points
    const seg = (this.long / (NODES - 1)) * sc; if (!this.C) { this.C = Array.from({ length: NODES }, (_, i) => { const q = [last[0] + 0.02 * i * sc, Math.max(floor + 0.012, last[1] - i * seg), last[2]]; return { p: [...q], o: [...q] }; }); this.from = last; }
    if (!(dt > 0)) return; const [n, h] = beats(dt, STEP, 5), q0 = this.h ? h / this.h : 1; if (q0 !== 1) for (const c of this.C) for (let i = 0; i < 3; i++) c.o[i] = c.p[i] - (c.p[i] - c.o[i]) * q0; this.h = h;
    for (let q = 1; q <= n; q++) {
      const h2 = h * h; this.C[0].p = V.lerp(this.from, last, q / n);
      for (let i = 1; i < NODES; i++) { const { p, o } = this.C[i], v = V.mul(V.sub(p, o), 0.992); this.C[i].o = [...p]; const low = p[1] < floor + 0.02 ? 0.6 : 1; for (let c = 0; c < 3; c++) p[c] += v[c] * low + (c === 1 ? -7.4 * sc * h2 : wind[c] * h2 * sc * 2); }
      for (let it = 0; it < 7; it++) for (let i = 1; i < NODES; i++) { const x = this.C[i - 1].p, y = this.C[i].p, d = V.sub(y, x), l = V.len(d) || 1e-6; if (l < seg && i > 1) continue; const m = (l - seg) / l; if (i === 1) for (let c = 0; c < 3; c++) y[c] -= d[c] * m; else for (let c = 0; c < 3; c++) { x[c] += d[c] * m * 0.4; y[c] -= d[c] * m * 0.6; } if (y[1] < floor + 0.012) y[1] = floor + 0.012; }
    }
    this.from = last; this.t += dt;
    // sheet rows along the taut part, then along the tail
    const { cols, rows, tail, P } = this, up = rows - tail, L = []; let sum = 0; for (let i = 1; i < pts.length; i++) { const l = V.len(V.sub(pts[i], pts[i - 1])); L.push(l); sum += l; } const yaw = r.place.yaw + (this.side === 'L' ? 0.35 : -0.35), mid = []; let acc = 0, s = 0; const marks = [0]; for (const l of L) marks.push((acc += l) / sum);
    for (let i = 0; i < up; i++) { const u = i / (up - 1); while (s < L.length - 1 && u > marks[s + 1]) s++; const w = clamp((u - marks[s]) / (marks[s + 1] - marks[s] || 1), 0, 1), near = Math.min(...marks.slice(1).map((m) => Math.abs(u - m) * sum)), open = clamp(near / (0.75 * sc), 0, 1); mid.push({ p: V.lerp(pts[s], pts[s + 1], w), w: 0.05 + (s === 0 ? 0.3 : 0.12) * this.wide * open * open * (3 - 2 * open), tw: yaw + (s === 0 ? 0.5 : 1.1) * Math.sin(u * 5 + this.t * 0.35) }); }
    for (let i = 0; i < tail; i++) { const x = ((i + 1) / tail) * (NODES - 1), j = Math.min(NODES - 2, Math.floor(x)), u = (i + 1) / tail; mid.push({ p: V.lerp(this.C[j].p, this.C[j + 1].p, x - j), w: 0.05 + this.wide * 0.8 * Math.pow(u, 0.75), tw: yaw + 0.9 * Math.sin(u * 3.2 - this.t * 1.1) + 0.5 * u }); }
    for (let i = 0; i < rows; i++) { const a0 = mid[Math.max(0, i - 1)].p, b0 = mid[Math.min(rows - 1, i + 1)].p, d = V.unit(V.sub(b0, a0)), m = mid[i]; let e = [Math.cos(m.tw), 0, -Math.sin(m.tw)]; e = V.unit(V.sub(e, V.mul(d, V.dot(e, d)))); const nrm = V.cross(d, e); for (let c = 0; c < cols; c++) { const u = c / (cols - 1) - 0.5, bow = (0.25 - u * u) * m.w * 0.55 * sc * Math.sin(i * 0.7 + this.t * 1.3), q = (i * cols + c) * 3; for (let x = 0; x < 3; x++) P[q + x] = m.p[x] + e[x] * u * m.w * sc + nrm[x] * bow; } }
    void TAU; void body;
  }
}
export const drops = (prop, scale, o = {}) => ['L', 'R'].map((side) => { const sim = new Drop({ side, prop, scale, ...o }); return { sim, cols: sim.cols, rows: sim.rows, ring: false, slot: o.slot ?? 2, sheer: o.sheer ?? 0.2, border: 0, fringe: 0, pleat: [9, 0.012, 1, 0], size: [sim.wide, 5], fine: [30, 160], kind: 'drop' }; });
