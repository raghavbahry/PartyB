// Movement between written poses. A body never stops at a pose: speed is carried through
// it, the hips go first, and the ribs, shoulders, elbows and hands arrive one after the
// other. What is loose overshoots a little and settles, the way weight does.

import { clamp } from '../core/math.js';
import { Q, V } from './rig.js';

const log = (q) => { const s = q[3] < 0 ? -1 : 1, l = Math.hypot(q[0], q[1], q[2]), a = 2 * Math.atan2(l, q[3] * s), k = l < 1e-9 ? 2 * s : (a / l) * s; return [q[0] * k, q[1] * k, q[2] * k]; };
const exp = (v) => { const a = Math.hypot(v[0], v[1], v[2]), s = a < 1e-6 ? 0.5 : Math.sin(a / 2) / a; return [v[0] * s, v[1] * s, v[2] * s, Math.cos(a / 2)]; };
const between = (a, b) => log(Q.mul(Q.inv(a), b));
export const Turn = { log, exp, between };

/** Seconds each joint runs behind the hips: spine, neck, head, then down each arm. */
const LAG = [0, 0.018, 0.034, 0.05, 0.066, 0.078, 0.09, 0.055, 0.066, 0.092, 0.13, 0.055, 0.066, 0.092, 0.13, 0, 0.012, 0.026, 0.04, 0, 0.012, 0.026, 0.04], AHEAD = 0.075;

/** The speed to pass a pose at, given the way in and the way out. Turning points slow down, straight lines do not. */
const through = (i, ti, o, to) => { const w = ti / (ti + to), a = [0, 1, 2].map((k) => i[k] / ti), b = [0, 1, 2].map((k) => o[k] / to), la = V.len(a), lb = V.len(b); if (la < 1e-6 || lb < 1e-6) return [0, 0, 0]; const c = V.dot(a, b) / la / lb, m = 0.3 + 0.7 * clamp(0.5 + 0.8 * c), v = [0, 1, 2].map((k) => (a[k] * (1 - w) + b[k] * w) * m), l = V.len(v), cap = 1.9 * Math.min(la, lb) + 0.12 * Math.max(la, lb); return l > cap ? V.mul(v, cap / l) : v; };
const line = (i, ti, o, to) => { const a = i / ti, b = o / to; return a * b <= 0 ? 0 : Math.sign(a) * Math.min(1.8 * Math.min(Math.abs(a), Math.abs(b)), Math.abs((a * to + b * ti) / (ti + to))); };
const H = (u) => { const u2 = u * u, u3 = u2 * u; return [u3 - 2 * u2 + u, -2 * u3 + 3 * u2, u3 - u2]; };
const settle = (x) => (1 - Math.exp(-2 * x)) / 2;

export class Flow {
  constructor(snap = 0.35) { this.snap = snap; this.segs = []; }
  /** Musical time bends: it lingers on the beat and hurries to the next. */
  bend(t) { return t - (this.snap / (2 * Math.PI)) * Math.sin(2 * Math.PI * t); }

  to(pose, t0, d, { y, yd = d, next = null, gap = 1, nextD = 1, nextY = y } = {}) {
    const P = this.segs[this.segs.length - 1]; let A;
    if (!P) A = { q: pose.q, v: pose.q.map(() => [0, 0, 0]), root: pose.root, rv: [0, 0, 0], y, yv: 0, foot: pose.foot, dy: pose.dy || 0 };
    else { P.end = t0; const e = 1e-3, n = pose.q.length, q = [], v = []; for (let j = 0; j < n; j++) { const a = this.joint(P, j, t0 - e), b = this.joint(P, j, t0); q.push(b); v.push(V.mul(between(a, b), 1 / e)); } const r0 = this.root(P, t0 - e), r1 = this.root(P, t0), y1 = this.height(P, t0); A = { q, v, root: r1, rv: V.mul(V.sub(r1, r0), 1 / e), y: y1, yv: (y1 - this.height(P, t0 - e)) / e, foot: this.mix(P, t0, 'foot'), dy: this.mix(P, t0, 'dy') }; }
    const flows = next && gap < 0.3, B = { q: pose.q, root: pose.root, y, foot: pose.foot, dy: pose.dy || 0 }, S = { t0, d, yd, A, B, end: Infinity, k: null };
    S.r = pose.q.map((b, j) => between(A.q[j], b));
    // the speed on arrival: on through to the next pose, or a last bit of weight before resting
    B.v = S.r.map((r, j) => (flows ? through(r, d, between(pose.q[j], next.q[j]), nextD) : V.mul(r, 0.22 / d)));
    B.w = B.v.map((v, j) => { const r = S.r[j], c = V.cross(r, v); return V.add(v, V.add(V.mul(c, 0.5), V.mul(V.cross(r, c), 1 / 12))); });
    B.rv = [0, 1, 2].map((k) => (flows ? line(pose.root[k] - A.root[k], d, next.root[k] - pose.root[k], nextD) : 0)); B.yv = flows && Math.abs(yd - d) < 0.01 ? line(y - A.y, d, nextY - y, nextD) : 0;
    this.segs.push(S); if (this.segs.length > 4) this.segs.shift();
  }
  seg(t) { const L = this.segs; let i = L.length - 1; while (i > 0 && t < L[i].t0) i--; return L[i]; }
  joint(S, j, t) {
    const x = t - S.t0; if (x <= 0) return S.A.q[j]; if (x >= S.d) return Q.norm(Q.mul(S.B.q[j], exp(V.mul(S.B.v[j], settle(x - S.d)))));
    const [a, b, c] = H(x / S.d), r = S.r[j], u = S.A.v[j], w = S.B.w[j], D = S.d; return Q.norm(Q.mul(S.A.q[j], exp([u[0] * D * a + r[0] * b + w[0] * D * c, u[1] * D * a + r[1] * b + w[1] * D * c, u[2] * D * a + r[2] * b + w[2] * D * c])));
  }
  root(S, t) { const x = clamp((t - S.t0) / S.d), [a, b, c] = H(x); return [0, 1, 2].map((k) => S.A.root[k] + S.A.rv[k] * S.d * a + (S.B.root[k] - S.A.root[k]) * b + S.B.rv[k] * S.d * c); }
  height(S, t) { const x = clamp((t - S.t0) / S.yd), [a, b, c] = H(x); return S.A.y + clamp(S.A.yv * S.yd, -1, 1) * a + (S.B.y - S.A.y) * b + S.B.yv * S.yd * c; }
  mix(S, t, n) { const x = clamp((t - S.t0) / S.d); return S.A[n] + (S.B[n] - S.A[n]) * x * x * (3 - 2 * x); }

  /** Everything at one moment. */
  at(beat, bps) {
    const L = this.segs, now = this.bend(beat + AHEAD * bps * 0.5), S = L[L.length - 1], q = [];
    for (let j = 0; j < 23; j++) { const t = this.bend(beat + (AHEAD * 0.5 - LAG[j]) * bps); q.push(this.joint(this.seg(t), j, t)); }
    const R = this.seg(now), x = clamp((now - S.t0) / S.d); return { q, root: this.root(R, now), y: this.height(R, now), foot: this.mix(R, now, 'foot'), dy: this.mix(R, now, 'dy'), k: x * x * (3 - 2 * x), from: S.A, x };
  }
}

/** Natural frequency (turns a second) and damping of what hangs off the trunk. Hips and legs carry the weight and stay exact. */
const LOOSE = { 3: [6.5, 0.85], 4: [5, 0.7], 5: [4.6, 0.66], 6: [4, 0.6], 7: [6, 0.8], 8: [4.6, 0.7], 9: [4, 0.62], 10: [3.1, 0.5], 11: [6, 0.8], 12: [4.6, 0.7], 13: [4, 0.62], 14: [3.1, 0.5], 17: [6, 0.7], 21: [6, 0.7] };

/** A body with weight: each loose joint chases where it should be, and overshoots a little. */
export class Spring {
  constructor() { this.q = null; this.w = null; }
  step(goal, dt, held = () => 0) {
    if (!this.q || dt > 0.5) { this.q = goal.map((x) => [...x]); this.w = goal.map(() => [0, 0, 0]); return goal.map((x) => [...x]); }
    const n = Math.max(1, Math.ceil(dt * 140)), h = dt / n;
    return goal.map((g, j) => {
      const p = LOOSE[j]; if (!p) { this.q[j] = [...g]; return [...g]; }
      const o = 2 * Math.PI * p[0], k = o * o, c = 2 * p[1] * o; let q = this.q[j], w = this.w[j];
      for (let i = 0; i < n; i++) { const e = between(q, g); w = [0, 1, 2].map((a) => (w[a] + e[a] * k * h) / (1 + c * h)); const l = V.len(w); if (l > 24) w = V.mul(w, 24 / l); q = Q.norm(Q.mul(q, exp(V.mul(w, h)))); }
      const f = held(j); if (f > 0) q = Q.slerp(q, g, f); this.q[j] = q; this.w[j] = w; return [...q];
    });
  }
}
