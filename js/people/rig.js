// The skeleton. Every joint turns relative to the pose the body was modelled in, so a
// rotation means the same thing on every character whatever their proportions.

export const Q = {
  id: () => [0, 0, 0, 1],
  mul: (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
  inv: (a) => [-a[0], -a[1], -a[2], a[3]],
  axis: (v, t) => { const s = Math.sin(t / 2), l = Math.hypot(v[0], v[1], v[2]) || 1; return [(v[0] / l) * s, (v[1] / l) * s, (v[2] / l) * s, Math.cos(t / 2)]; },
  euler: (x, y, z) => Q.mul(Q.axis([0, 1, 0], y), Q.mul(Q.axis([1, 0, 0], x), Q.axis([0, 0, 1], z))), // turn, then nod, then tilt
  rot: (q, v) => { const [x, y, z, w] = q, tx = 2 * (y * v[2] - z * v[1]), ty = 2 * (z * v[0] - x * v[2]), tz = 2 * (x * v[1] - y * v[0]); return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx]; },
  norm: (q) => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; },
  slerp: (a, b, t) => { let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]; const s = d < 0 ? -1 : 1; d *= s; if (d > 0.9995) return Q.norm([0, 1, 2, 3].map((i) => a[i] + (b[i] * s - a[i]) * t)); const o = Math.acos(Math.min(1, d)), k = Math.sin(o), x = Math.sin((1 - t) * o) / k, y = (Math.sin(t * o) / k) * s; return [a[0] * x + b[0] * y, a[1] * x + b[1] * y, a[2] * x + b[2] * y, a[3] * x + b[3] * y]; },
  /** The shortest turn from one direction to another. */
  arc: (a, b) => { const la = Math.hypot(...a) || 1, lb = Math.hypot(...b) || 1, d = (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / la / lb; if (d < -0.9999) return Q.axis(Math.abs(a[0]) < 0.8 * la ? [0, -a[2], a[1]] : [a[2], 0, -a[0]], Math.PI); const c = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map((x) => x / la / lb); return Q.norm([...c, 1 + d]); },
  /** Split a turn into the part about an axis and the rest. */
  twist: (q, ax) => { const l = Math.hypot(...ax) || 1, d = (q[0] * ax[0] + q[1] * ax[1] + q[2] * ax[2]) / l; return Q.norm([(ax[0] / l) * d, (ax[1] / l) * d, (ax[2] / l) * d, q[3] || 1e-9]); },
};
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(a[0], a[1], a[2]);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a) => mul(a, 1 / (len(a) || 1));
export const V = { sub, add, mul, dot, len, cross, unit, lerp: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t] };

/** Spare bones after the hair, for whatever dangles. */
export const EXTRA = 24;

export class Rig {
  constructor(ch, rig) {
    this.ch = ch; this.names = rig.bones; this.parent = rig.parent; this.n = rig.bones.length; this.slots = rig.chains * rig.nodes + EXTRA; this.extra = rig.bones.length + rig.chains * rig.nodes;
    this.ix = Object.fromEntries(rig.bones.map((b, i) => [b, i]));
    this.J = ch.joints; this.T = ch.tails;
    this.L = Array.from({ length: this.n }, Q.id); this.W = Array.from({ length: this.n }, Q.id); this.X = this.J.map((j) => [...j]);
    this.root = [0, 0, 0]; this.place = { p: [0, 0, 0], s: 1, yaw: 0 };
    this.out = new Float32Array((this.n + this.slots) * 12); this.dq = new Float32Array((this.n + this.slots) * 8);
    this.off = this.J.map((j, i) => (this.parent[i] < 0 ? j : sub(j, this.J[this.parent[i]])));
    this.order = [...Array(this.n).keys()].sort((a, b) => this.depth(a) - this.depth(b));
    // how each finger bends: across the finger, towards the palm
    this.fingers = {};
    for (const s of 'LR') {
      const at = (n) => this.J[this.ix[`${n}.${s}`]], w = at('wrist'), palm = unit(cross(sub(at('finger2-1'), w), sub(at('finger5-1'), w))), side = s === 'L' ? 1 : -1; // back of the hand on the left, palm on the right
      const back = mul(palm, side);
      this.fingers[s] = { back, set: [1, 2, 3, 4, 5].map((f) => { const d = unit(sub(this.T[this.ix[`finger${f}-3.${s}`]], at(`finger${f}-1`))); return { ix: [1, 2, 3].map((k) => this.ix[`finger${f}-${k}.${s}`]), curl: unit(cross(back, d)), dir: d }; }), palmDir: unit(sub(at('finger3-1'), w)) };
    }
  }
  depth(i) { let d = 0; while (this.parent[i] >= 0) { i = this.parent[i]; d++; } return d; }
  i(name) { return this.ix[name]; }
  reset() { for (let i = 0; i < this.n; i++) this.L[i] = [0, 0, 0, 1]; this.root = [0, 0, 0]; }
  set(name, q) { this.L[this.ix[name]] = q; }
  turn(name, q) { const i = this.ix[name]; this.L[i] = Q.mul(this.L[i], q); }

  /** Local turns to world turns and joint positions (character metres). */
  solve() {
    for (const i of this.order) { const p = this.parent[i]; if (p < 0) { this.W[i] = this.L[i]; this.X[i] = add(this.J[i], this.root); } else { this.W[i] = Q.mul(this.W[p], this.L[i]); this.X[i] = add(this.X[p], Q.rot(this.W[p], this.off[i])); } }
  }
  /** Re-solve one limb after changing it. */
  under(i0) { for (const i of this.order) { let j = i, hit = false; while (j >= 0) { if (j === i0) { hit = true; break; } j = this.parent[j]; } if (!hit) continue; const p = this.parent[i]; this.W[i] = Q.mul(this.W[p], this.L[i]); this.X[i] = add(this.X[p], Q.rot(this.W[p], this.off[i])); } }

  /**
   * Bend a two-bone limb so its end reaches a point. `pole` is the way the elbow or knee
   * should point. Weight fades the correction in.
   */
  reach(a, b, c, goal, pole, weight = 1) {
    if (weight <= 0) return;
    const A = this.X[a], l1 = len(sub(this.J[b], this.J[a])), l2 = len(sub(this.J[c], this.J[b])); let g = V.lerp(this.X[c], goal, weight), d = sub(g, A), D = len(d); const far = (l1 + l2) * 0.9985;
    if (D > far) { d = mul(d, far / D); D = far; } if (D < Math.abs(l1 - l2) * 1.05 + 1e-3) D = Math.abs(l1 - l2) * 1.05 + 1e-3;
    const u = unit(d), x = (l1 * l1 + D * D - l2 * l2) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    let k = pole ? sub(pole, mul(u, dot(pole, u))) : sub(sub(this.X[b], A), mul(u, dot(sub(this.X[b], A), u))); if (len(k) < 1e-4) k = cross(u, [1, 0, 0]); k = unit(k);
    const B = add(A, add(mul(u, x), mul(k, h))), C = add(A, mul(u, D)), chain = this.path(a, b), low = this.path(b, c);
    this.swing(a, chain, this.X[b], B); this.swing(b, low, this.X[c], C);
  }
  path(a, b) { const out = []; let i = this.parent[b]; while (i !== a && i >= 0) { out.push(i); i = this.parent[i]; } return out; }
  /** Turn joint `a` so the point that is at `from` lands on `to`. */
  swing(a, _path, from, to) { const A = this.X[a], r = Q.arc(sub(from, A), sub(to, A)), w = Q.mul(r, this.W[a]), p = this.parent[a]; this.L[a] = Q.mul(Q.inv(this.W[p]), w); this.under(a); }
  /** Set a joint's world turn directly. */
  world(i, w, weight = 1) { const t = weight >= 1 ? w : Q.slerp(this.W[i], w, weight); this.L[i] = Q.mul(Q.inv(this.W[this.parent[i]]), t); this.under(i); }

  /**
   * Shape a hand. curl: five values (thumb first), 0 straight, 1 fist. spread fans the
   * fingers; each finger may carry its own three-joint curl.
   */
  hand(s, h, k = 1) {
    const F = this.fingers[s], sg = s === 'L' ? 1 : -1;
    F.set.forEach((f, n) => { const c = h.curl[n], j = Array.isArray(c) ? c : [c * 1.15, c * 1.6, c * 1.05], th = n === 0, sp = (h.spread || 0) * [0.9, 0.55, 0.1, -0.35, -0.85][n] * sg;
      f.ix.forEach((i, m) => { let q = Q.axis(th ? unit(add(mul(f.curl, 0.75), mul(F.palmDir, -0.55 * sg))) : f.curl, j[m] * (th ? 0.75 : 1) * k); if (m === 0) { q = Q.mul(Q.axis(F.back, sp * k), q); if (th && h.across) q = Q.mul(Q.axis(F.palmDir, h.across * sg * k), q); } this.L[i] = q; }); });
  }

  /** Final matrices, in stage space, ready for the bone texture. */
  matrices(hair) {
    const { p, s, yaw } = this.place, c = Math.cos(yaw) * s, n = Math.sin(yaw) * s, o = this.out, dq = this.dq, hy = Math.sin(yaw / 2), hc = Math.cos(yaw / 2);
    const put = (k, w, x, j) => { const [qx, qy, qz, qw] = w, m = [1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw), 2 * (qx * qz + qy * qw), 2 * (qx * qy + qz * qw), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw), 2 * (qx * qz - qy * qw), 2 * (qy * qz + qx * qw), 1 - 2 * (qx * qx + qy * qy)];
      const t = [x[0] - (m[0] * j[0] + m[1] * j[1] + m[2] * j[2]), x[1] - (m[3] * j[0] + m[4] * j[1] + m[5] * j[2]), x[2] - (m[6] * j[0] + m[7] * j[1] + m[8] * j[2])], b = k * 12;
      for (let i = 0; i < 3; i++) { o[b + i] = c * m[i] + n * m[6 + i]; o[b + 4 + i] = s * m[3 + i]; o[b + 8 + i] = -n * m[i] + c * m[6 + i]; }
      o[b + 3] = c * t[0] + n * t[2] + p[0]; o[b + 7] = s * t[1] + p[1]; o[b + 11] = -n * t[0] + c * t[2] + p[2];
      const e = k * 8; dq[e] = hc * qx + hy * qz; dq[e + 1] = hc * qy + hy * qw; dq[e + 2] = hc * qz - hy * qx; dq[e + 3] = hc * qw - hy * qy; dq[e + 4] = o[b + 3]; dq[e + 5] = o[b + 7]; dq[e + 6] = o[b + 11]; };
    for (let i = 0; i < this.n; i++) put(i, this.W[i], this.X[i], this.J[i]);
    const head = this.ix.head; for (let k = 0; k < this.slots; k++) { const h = hair?.[k]; if (h) put(this.n + k, h.w, h.x, h.j); else put(this.n + k, this.W[head], this.X[head], this.J[head]); }
    return o;
  }
  /** Stage space back to character space. */
  local(x) { const { p, s, yaw } = this.place, c = Math.cos(yaw), n = Math.sin(yaw), a = (x[0] - p[0]) / s, b = (x[2] - p[2]) / s; return [c * a - n * b, (x[1] - p[1]) / s, n * a + c * b]; }
  /** Character space to stage space. */
  stage(x) { const { p, s, yaw } = this.place, c = Math.cos(yaw), n = Math.sin(yaw); return [(c * x[0] + n * x[2]) * s + p[0], x[1] * s + p[1], (-n * x[0] + c * x[2]) * s + p[2]]; }
}
