// Costumes and jewellery. Everything is measured on the wearer and built in code.

import { TAU, rng } from '../core/math.js';
import { Cloth } from './cloth.js';
import { Q, V } from './rig.js';

export const CUT_NONE = { top: [9, 0, 0, 0], topB: [0.1, 2, 0, 0], topC: [0, 0, 0, 0], bot: [-9, 0, 0, 0], botB: [0, 0, 0, 0], more: [0, 9, 0, 0], hose: [0, 0, 0, 0] };
export const FAB = { plain: 0, silk: 1, brocade: 2, sequin: 3, velvet: 4, leather: 5, mirror: 6, stripe: 7, sheer: 8, corset: 9, crystal: 10, lace: 11, liquid: 12 };
export const GEM = { gold: 0, ruby: 1, pearl: 2, silver: 3, emerald: 4, marigold: 5, jasmine: 6, lacquer: 7, hair: 8, cloth: 9, rose: 10, chrome: 11, plume: 12, plume2: 13, flame: 14, ember: 15, wood: 16 };

/** One slot of fabric: colour, second colour, motif size, roughness, metal, sheen, pattern and border strength. */
export const cloth = (kind, a, b = a, { size = 14, rough = 0.36, metal = 0, sheen = 0.4, work = 0 } = {}) => [...a, FAB[kind], ...b, size, rough, metal, sheen, work];
const NONE = cloth('plain', [0.02, 0.02, 0.02]);
export const slots = (...s) => new Float32Array([...s, NONE, NONE, NONE, NONE].slice(0, 4).flat());

/** Collects small solids, each fixed to one bone. */
export class Jewels {
  constructor(t) { this.t = t; this.sets = {}; this.ix = t.ix; }
  add(shape, p, { up = [0, 1, 0], fwd = null, s = 0.01, bone = 'head', kind = 0, trail = 0, age = 0 }) {
    const y = V.unit(up); let z = fwd ? V.sub(fwd, V.mul(y, V.dot(fwd, y))) : V.cross([1, 0, 0], y); if (V.len(z) < 1e-4) z = V.cross([0, 0, 1], y); z = V.unit(z); const x = V.cross(y, z), k = typeof s === 'number' ? [s, s, s] : s;
    (this.sets[shape] ||= []).push(x[0] * k[0], y[0] * k[1], z[0] * k[2], p[0], x[1] * k[0], y[1] * k[1], z[1] * k[2], p[1], x[2] * k[0], y[2] * k[1], z[2] * k[2], p[2], typeof bone === 'number' ? bone : this.ix[bone], kind, trail, age); return this;
  }
  done() { return Object.fromEntries(Object.entries(this.sets).map(([k, v]) => [k, new Float32Array(v)])); }

  /** Beads on a curve across the chest. `drop` is how far the centre hangs, in metres. */
  necklace({ y = 0.985, drop = 0.05, width = 2.1, n = 40, r = 0.0045, kinds = [0], pend = null, out = 0.004 }) {
    const t = this.t, Y = t.y(y); let prev = null;
    for (let i = 0; i < n; i++) { const u = (i / (n - 1)) * 2 - 1, a = u * width, h = Y - drop * (1 - Math.pow(Math.abs(u), 1.7)), q = t.around(h, a), p = V.add(q.p, V.mul(q.n, out + r)); this.add('bead', p, { s: r, bone: h < t.y(0.93) ? 'spine01' : 'neck01', kind: kinds[i % kinds.length] }); if (pend && i % pend.every === 0) this.add(pend.shape || 'petal', V.add(p, [0, -r - pend.s * 0.9, 0.002]), { s: [pend.s * 0.6, pend.s, pend.s * 0.5], bone: h < t.y(0.93) ? 'spine01' : 'neck01', kind: pend.kind ?? 0 }); prev = p; }
    void prev; return this;
  }
  /** Close round the throat. */
  choker({ kind = 3, rows = 2, r = 0.0032 }) { const t = this.t; for (let k = 0; k < rows; k++) { const Y = t.y(1.04) + k * r * 2.1, n = 46; for (let i = 0; i < n; i++) { const a = (i / n) * TAU, q = t.around(Y - 0.012 * Math.cos(a), a); this.add('bead', V.add(q.p, V.mul(q.n, r * 0.9)), { s: r, bone: 'neck01', kind }); } } return this; }
  belt({ y = 0.3, rows = 2, r = 0.006, kinds = [0], hang = 0, coin = false }) {
    const t = this.t; for (let k = 0; k < rows; k++) { const Y = t.y(y) - k * r * 2.4, n = 64; for (let i = 0; i < n; i++) { const a = (i / n) * TAU, q = t.around(Y - 0.012 * Math.cos(a), a), p = V.add(q.p, V.mul(q.n, r * 0.9)); this.add('bead', p, { s: r, bone: 'root', kind: kinds[(i + k) % kinds.length] }); if (k === rows - 1 && hang && i % 2 === 0) for (let h = 0; h < hang; h++) this.add(coin ? 'coin' : 'petal', V.add(p, V.add(V.mul(q.n, 0.004 + 0.003 * h), [0, -0.016 - 0.02 * h, 0])), { up: coin ? V.add(q.n, [0, 0.2, 0]) : [0, 1, 0], s: coin ? 0.0115 : [0.005, 0.01, 0.005], bone: 'root', kind: coin ? 0 : 2 }); } }
    const c = t.around(t.y(y), 0); this.add('coin', V.add(c.p, [0, -0.004, 0.012]), { up: [0, 0, 1], s: 0.024, bone: 'root', kind: 0 }); this.add('bead', V.add(c.p, [0, -0.004, 0.016]), { s: 0.009, bone: 'root', kind: 1 }); return this;
  }
  /** Little bows at the hips: two loops and two ends that hang. */
  bows({ y = 0.152, kind = 0, r = 0.011 }) { const t = this.t; for (const g of [-1, 1]) { const q = t.around(t.y(y), g * 1.62), o = V.add(q.p, V.mul(q.n, 0.005)), f = [0, 0, 1]; this.add('bead', o, { s: 0.0048, bone: 'root', kind }); for (const d of [-1, 1]) { this.add('ring', V.add(o, V.mul([0, 0.25, d], r * 0.95)), { up: q.n, fwd: f, s: [r, r * 0.8, r * 0.72], bone: 'root', kind }); for (let i = 1; i < 9; i++) this.add('bead', V.add(o, [q.n[0] * 0.002 * i, -0.0062 * i, d * 0.0022 * i]), { s: 0.0022 + (i === 8 ? 0.0022 : 0), bone: g > 0 ? 'upperleg01.L' : 'upperleg01.R', kind }); } } return this; }
  /** A fine chain round the waist, and one that drops from it. */
  chain({ y = 0.4, drop = 0.045, kind = 0, r = 0.0021, centre = 0.0065 }) { const t = this.t; for (const [k, d] of [[0, drop], [1, drop * 0.25]]) for (let i = 0; i < 84; i++) { const a = (i / 84) * TAU, front = Math.max(0, Math.cos(a)), Y = t.y(y) - d * front * front - 0.004 * k, q = t.around(Y, a); this.add('bead', V.add(q.p, V.mul(q.n, r)), { s: r, bone: Y > t.y(0.42) ? 'spine04' : 'spine05', kind }); } const c = t.around(t.y(y) - drop, 0); this.add('bead', V.add(c.p, [0, -centre, centre * 0.7]), { s: centre, bone: 'spine05', kind: 1 }); return this; }
  bangles({ n = 8, from = 0.74, step = 0.02, kinds = [0], thick = 1, both = true }) {
    for (const s of both ? ['L', 'R'] : ['L']) for (let i = 0; i < n; i++) { const c = this.t.cuff(`lowerarm01.${s}`, `wrist.${s}`, from + i * step), w = c.r * 1.09 + 0.0012; this.add('ring', c.o, { up: c.u, s: [w, w * 0.75 * thick, w], bone: `lowerarm02.${s}`, kind: kinds[i % kinds.length] }); } return this;
  }
  armlet({ at = 0.46, kinds = [0, 1] }) { for (const s of 'LR') { const c = this.t.cuff(`upperarm01.${s}`, `lowerarm01.${s}`, at), w = c.r * 1.05; this.add('ring', c.o, { up: c.u, s: [w, w, w], bone: `upperarm02.${s}`, kind: kinds[0] }); const f = V.unit(V.sub([s === 'L' ? 0.8 : -0.8, 0, 0.8], V.mul(c.u, V.dot([s === 'L' ? 0.8 : -0.8, 0, 0.8], c.u)))); this.add('coin', V.add(c.o, V.mul(f, c.r + 0.006)), { up: f, s: 0.015, bone: `upperarm02.${s}`, kind: 0 }); this.add('bead', V.add(c.o, V.mul(f, c.r + 0.01)), { s: 0.006, bone: `upperarm02.${s}`, kind: kinds[1] }); } return this; }
  /** Rows of small bells sewn on an ankle pad. */
  ghungroo({ rows = 4, n = 15 }) {
    for (const s of 'LR') for (let k = 0; k < rows; k++) { const c = this.t.cuff(`lowerleg01.${s}`, `foot.${s}`, 0.93 - k * 0.036), a0 = V.unit(V.cross(c.u, [1, 0, 0])), b0 = V.cross(c.u, a0); for (let i = 0; i < n; i++) { const a = ((i + (k & 1) * 0.5) / n) * TAU, d = V.add(V.mul(a0, Math.cos(a)), V.mul(b0, Math.sin(a))); this.add('bead', V.add(c.o, V.mul(d, c.r + 0.0075)), { s: 0.0078, bone: `lowerleg02.${s}`, kind: 0 }); } } return this;
  }
  anklet({ kind = 0 }) { for (const s of 'LR') { const c = this.t.cuff(`lowerleg01.${s}`, `foot.${s}`, 0.95); this.add('ring', c.o, { up: c.u, s: [c.r * 1.12, c.r * 0.8, c.r * 1.12], bone: `lowerleg02.${s}`, kind }); } return this; }
  /** Earrings hang from their own little bones, so they swing. Slots 0 and 1 of the extras. */
  jhumka({ size = 1, base, kind = 0, stone = 1 }) { ['L', 'R'].forEach((s, k) => { const e = V.add(this.t.lobe(s), [s === 'L' ? 0.003 : -0.003, 0, 0.004]); this.add('bead', e, { s: 0.0055 * size, bone: 'head', kind: stone }); this.add('bell', V.add(e, [0, -0.02 * size, 0]), { s: [0.0115 * size, 0.0125 * size, 0.0115 * size], bone: base + k, kind }); for (let i = 0; i < 7; i++) { const a = (i / 7) * TAU; this.add('bead', V.add(e, [Math.cos(a) * 0.0095 * size, -0.026 * size, Math.sin(a) * 0.0095 * size]), { s: 0.0021 * size, bone: base + k, kind: 2 }); } }); return this; }
  drop({ base, kind = 3, len = 5 }) { ['L', 'R'].forEach((s, k) => { const e = V.add(this.t.lobe(s), [s === 'L' ? 0.003 : -0.003, 0, 0.004]); this.add('bead', e, { s: 0.0035, bone: 'head', kind }); for (let i = 0; i < len; i++) this.add('bead', V.add(e, [0, -0.008 - i * 0.0085, 0]), { s: 0.0018 + 0.0006 * i, bone: base + k, kind }); }); return this; }
  hoops({ base, r = 0.022, kind = 0 }) { ['L', 'R'].forEach((s, k) => { const e = V.add(this.t.lobe(s), [s === 'L' ? 0.003 : -0.003, 0, 0.002]); this.add('ring', V.add(e, [0, -r, 0]), { up: [1, 0, 0.3], s: [r, r * 0.6, r], bone: base + k, kind }); }); return this; }
  bindi(kind = 1) { const e = this.t.J[this.ix['eye.L']], p = this.t.face(0, e[1] + 0.026); this.add('coin', p, { up: [0, 0.15, 1], s: [0.0045, 0.003, 0.0045], kind }); return this; }
  tikka({ kind = 0, stone = 1, band = true }) { // a chain down the parting and a pendant on the forehead
    const e = this.t.J[this.ix['eye.L']], y0 = e[1] + 0.046; for (let i = 0; i < 9; i++) { const p = this.t.face(0, y0 + 0.006 + i * 0.0075); this.add('bead', V.add(p, [0, 0, 0.0025]), { s: 0.0024, kind }); } const p = this.t.face(0, y0 - 0.004); this.add('coin', V.add(p, [0, 0, 0.003]), { up: [0, 0.2, 1], s: 0.0095, kind }); this.add('bead', V.add(p, [0, 0, 0.0055]), { s: 0.0042, kind: stone }); this.add('bead', V.add(p, [0, -0.0125, 0.003]), { s: 0.0026, kind: 2 });
    if (band) for (const g of [-1, 1]) for (let i = 1; i < 15; i++) { const u = i / 14, x = g * 0.066 * Math.sin(u * 1.5), y = y0 + 0.045 - 0.052 * u * u; const q = this.t.face(x, y); if (q[2] > this.t.J[this.ix.head][2] - 0.02) this.add('bead', V.add(q, [g * 0.002 * u, 0.001, 0.0028]), { s: i % 3 === 0 ? 0.0034 : 0.0024, kind: i % 3 === 0 ? 2 : kind }); } return this;
  }
  nath(kind = 0) { const e = this.t.J[this.ix['eye.L']], p = this.t.face(0.0125, e[1] - 0.036); this.add('ring', V.add(p, [0.004, -0.007, -0.001]), { up: [0.9, 0, 0.4], s: [0.0075, 0.006, 0.0075], kind }); this.add('bead', V.add(p, [0.003, 0, 0.0005]), { s: 0.0022, kind: 1 }); return this; }
  /** Jasmine wound round a bun. */
  gajra({ bun, r = 0.05, kind = 6, accent = 5, n = 26 }) { for (let k = 0; k < 2; k++) for (let i = 0; i < n; i++) { const a = ((i + k * 0.5) / n) * TAU, p = V.add(bun, [Math.cos(a) * (r + k * 0.008), Math.sin(a) * (r + k * 0.008), 0.012 - k * 0.012]); this.add('petal', p, { up: [Math.cos(a), Math.sin(a), -0.5], s: 0.0095, kind: (i + k) % 5 === 0 ? accent : kind }); } return this; }
  /** A braid that hangs on the string bones, flowers and gold woven in. */
  braid({ rest, base, flowers = true, thick = 0.021 }) {
    for (let i = 0; i + 1 < rest.length; i++) { const a = rest[i], b = rest[i + 1], d = V.sub(b, a), L = V.len(d), u = V.mul(d, 1 / L), w = thick * (1 - 0.5 * (i / rest.length)), side = V.unit(V.cross(u, [0, 0, 1])), bk = V.cross(side, u);
      for (let k = 0; k < 3; k++) { const g = (i * 3 + k) % 2 ? 1 : -1, p = V.add(V.add(a, V.mul(d, (k + 0.5) / 3)), V.mul(side, g * w * 0.42)); this.add('petal', p, { up: V.add(u, V.mul(side, -g * 0.75)), fwd: bk, s: [w * 0.86, L * 0.36, w * 0.9], bone: base + i, kind: 8 }); }
      if (flowers && i % 2 === 0 && i < rest.length - 3) for (let k = 0; k < 7; k++) { const an = (k / 6 - 0.5) * 2.6; this.add('petal', V.add(V.add(a, V.mul(bk, -Math.cos(an) * w * 1.05)), V.mul(side, Math.sin(an) * w * 1.1)), { up: V.add(V.mul(bk, -Math.cos(an)), V.mul(side, Math.sin(an))), s: 0.0085, bone: base + i, kind: i % 4 === 0 ? 6 : 5 }); }
      if (i === rest.length - 2) for (let k = 0; k < 3; k++) this.add('bell', V.add(b, [(k - 1) * 0.013, -0.012, 0]), { s: 0.012, bone: base + i, kind: 0 }); } return this;
  }
  heel({ pitch, kind = 7 }) { for (const s of 'LR') { const f = this.t.J[this.ix[`foot.${s}`]], d = Q.rot(Q.axis([1, 0, 0], -pitch), [0, -1, 0]), top = [f[0], 0.012, f[2] - 0.04], t1 = this.t.J[this.ix[`toe1-1.${s}`]], h = Math.sin(pitch) * (t1[2] - top[2]) + 0.012; this.add('spike', V.add(top, V.mul(d, h * 0.5)), { up: V.mul(d, -1), s: [0.0145, h * 0.5, 0.0145], bone: `foot.${s}`, kind }); } return this; }
  stick({ kind = 0 }) { for (const s of 'LR') { const w = this.t.J[this.ix[`wrist.${s}`]], m = this.t.J[this.ix[`finger3-1.${s}`]], i = this.t.J[this.ix[`finger2-1.${s}`]], l = this.t.J[this.ix[`finger5-1.${s}`]], ac = V.unit(V.sub(i, l)), pd = V.unit(V.cross(V.sub(i, w), V.sub(l, w))), sg = s === 'L' ? -1 : 1, c = V.add(V.lerp(w, m, 0.95), V.mul(pd, sg * 0.028)), up = V.unit(V.add(ac, V.mul(V.unit(V.sub(m, w)), 0.35))); for (let k = 0; k < 7; k++) this.add('rod', V.add(c, V.mul(up, 0.025 + (k - 1.2) * 0.06)), { up, s: [0.0085, 0.03, 0.0085], bone: `wrist.${s}`, kind: k % 2 ? kind : [1, 5, 4][(k >> 1) % 3] }); } return this; }
  turban({ kind = 9 }) { const h = this.t.J[this.ix.head], e = this.t.J[this.ix['eye.L']]; const c = [0, e[1] + 0.066, h[2] + 0.018]; this.add('turban', c, { s: 1.06, kind }); const f = [0, e[1] + 0.115, h[2] + 0.155]; this.add('coin', f, { up: [0, 0.3, 1], s: 0.016, kind: 0 }); this.add('bead', V.add(f, [0, 0.002, 0.005]), { s: 0.008, kind: 1 }); for (let i = 0; i < 9; i++) { const a = (i / 8 - 0.5) * 0.8; this.add('petal', V.add(f, [Math.sin(a) * 0.045, 0.035 + Math.cos(a) * 0.03, -0.012]), { up: [Math.sin(a), Math.cos(a), -0.1], s: [0.007, 0.032, 0.002], kind: 0 }); } return this; }
  /** Feathers opened like a hand of cards from one point. `axis` is the middle one, `face` the side people see. */
  feathers({ at, axis, face, n = 11, spread = 1.2, len = 0.42, bone, kind = 12, trail = 0, layer = 0, wide = 1 }) { const a = V.unit(axis), f = V.unit(V.sub(face, V.mul(a, V.dot(face, a)))), side = V.cross(a, f); for (let i = 0; i < n; i++) { const u = n > 1 ? (i / (n - 1)) * 2 - 1 : 0, d = V.add(V.mul(a, Math.cos(u * spread)), V.mul(side, Math.sin(u * spread))), l = len * (1 - 0.13 * u * u) * (i % 2 ? 0.95 : 1); this.add('plume', V.add(V.add(at, V.mul(d, 0.02)), V.mul(f, (i % 2 ? 0.006 : -0.006) - layer * 0.02)), { up: d, fwd: f, s: [l * wide, l, l], bone, kind, trail, age: (i * 0.37 + layer * 0.2) % 1 }); } return this; }
  /** A fan of plumes in each fist, opening along the thumb. */
  fans({ len = 0.46 }) { ['L', 'R'].forEach((s, k) => { const at = (n) => this.t.J[this.ix[`${n}.${s}`]], w = at('wrist'), m = at('finger3-1'), i = at('finger2-1'), l = at('finger5-1'), th = V.unit(V.sub(i, l)), pd = V.unit(V.cross(V.sub(i, w), V.sub(l, w))), sg = s === 'L' ? -1 : 1, c = V.add(V.lerp(w, m, 0.95), V.mul(pd, sg * 0.028)), face = V.mul(pd, sg); this.feathers({ at: c, axis: th, face, n: 13, spread: 1.35, len, bone: `wrist.${s}`, trail: k + 1 }); this.feathers({ at: c, axis: th, face, n: 12, spread: 1.22, len: len * 0.86, bone: `wrist.${s}`, trail: k + 1, layer: 1, kind: 13 }); for (let j = 0; j < 9; j++) { const u = (j / 8) * 2 - 1, d = V.add(V.mul(th, Math.cos(u * 1.3)), V.mul(V.cross(th, face), Math.sin(u * 1.3))); this.add('rod', V.add(c, V.mul(d, 0.05)), { up: d, s: [0.004, 0.05, 0.002], bone: `wrist.${s}`, kind: 0 }); } }); return this; }
  tophat({ tilt = 0.28 }) { const h = this.t.J[this.ix.head], e = this.t.J[this.ix['eye.L']], c = [0.02, e[1] + 0.074, h[2] + 0.024], up = [Math.sin(tilt) * 0.8, Math.cos(tilt), 0.12]; this.add('hat', c, { up, fwd: [0, 0, 1], s: 0.138, kind: 7 }); this.add('ring', V.add(c, V.mul(V.unit(up), 0.013)), { up, fwd: [0, 0, 1], s: [0.0855, 0.13, 0.0955], kind: 1 }); return this; }
  rose({ at, n = 3 }) { const R = rng(5); for (let k = 0; k < n; k++) { const c = V.add(at, [k * 0.018 - 0.01, -k * 0.026, -k * 0.012]); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 0.004 + 0.0013 * i; this.add('petal', V.add(c, [Math.cos(a) * r * 0.5, Math.sin(a) * r * 0.9, r * 0.2]), { up: [Math.cos(a) * 0.6, Math.sin(a), 0.5 + R() * 0.3], s: [0.012, 0.013 + 0.0004 * i, 0.004], kind: 10 }); } } return this; }
}

/** Fewer points in every sheet when there are many dancers; the drawing stays as fine. */
let fineness = 1;
export const setFineness = (k) => { fineness = k; };

/** A skirt cut to the waist it is pinned on. `slit` (an angle) leaves it open there. */
export function skirt(t, { waist = 0.3, drop = 0.85, hem = 3.2, cols = 48, rows = 14, pleats = 26, depth = 0.012, sharp = 0.8, slot = 1, sheer = 0, border = 1, slit = null, curve = 1, flare = 0.0, scale, air, weight, gather = 1.35, fringe = 0, stiff, off = 0.008, carry, swell, fine, volume = 0.5, wrap = 0.75, pad = 0.008 }) {
  const asked = [cols * 5, rows * 4]; cols = Math.max(28, Math.round((cols * fineness) / 2) * 2); rows = Math.max(7, Math.round(rows * fineness)); fine ||= asked;
  const y = t.y(waist), ring = slit === null, pins = [], angles = [], lift = []; let girth = 0; const pts = [];
  for (let c = 0; c < cols; c++) { const a = ring ? (c / cols) * TAU : slit + (c / (cols - 1)) * (TAU + wrap), q = t.around(y - 0.012 * Math.cos(a), a), over = ring ? 0 : 0.012 * Math.max(0, (a - slit - TAU + wrap * 0.4) / (wrap * 1.4)), p = V.add(q.p, V.mul(q.n, off + over)); pts.push(p); angles.push(a); lift.push(over); pins.push({ i: c, ...t.pin(q.i), v: p }); }
  pts.forEach((p, c) => { if (ring || c) girth += V.len(V.sub(p, pts[(c + cols - 1) % cols])); });
  const width = (u) => girth * gather + (hem - girth * gather) * Math.pow(u, curve) + flare * u * u, top = girth;
  const C = new Cloth({ cols, rows, ring: true, width: (u) => (u < 0.001 ? top : width(u)), drop, pins, scale, air, weight, stiff, carry, swell, volume, angles, lift, pad }); if (!ring) { C.open = true; }
  return { sim: C, cols, rows, ring, slot, sheer, border, fringe, pleat: [pleats, depth, sharp, 0], size: [width(0.6), drop], fine: fine || [cols * 5, rows * 4], kind: 'skirt' };
}
/** A flounce sewn onto a row of another skirt. */
export function flounce(on, row, { drop = 0.3, hem = 4, rows = 7, pleats = 48, depth = 0.026, slot = 2, border = 0, gather = 1.8, off = 0.012, scale, weight = 0.8 }) {
  const cols = on.cols, pins = Array.from({ length: cols }, (_, c) => ({ i: c, on, at: row * cols + c, off })), top = on.sim.width(row / (on.rows - 1)), C = new Cloth({ cols, rows, ring: true, width: (u) => top * (1 + (gather - 1) * Math.min(1, u * 4)) + (hem - top * gather) * u, drop, pins, scale, air: 0.4, weight, carry: 3, volume: 0.6, angles: on.sim.angles });
  return { sim: C, cols, rows, ring: true, slot, sheer: 0, border, fringe: 0, pleat: [pleats, depth, 0.9, 0], size: [hem, drop], fine: [cols * 5, rows * 4], kind: 'skirt' };
}
/** A length of fabric hanging from pins. `pins(c, r)` returns a pin or null. */
export function sash({ cols = 7, rows = 26, wide = 0.4, long = 1.6, pin, slot = 2, sheer = 0.7, border = 2, scale, air = 0.5, weight = 0.7, bunch = 0.4, pleats = 6, depth = 0.006, damp }) {
  const asked = [cols * 5, rows * 4]; rows = Math.max(12, Math.round(rows * fineness)); if (fineness < 0.9) cols = Math.min(cols, 5);
  const pins = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const p = pin(c, r, cols, rows); if (p) pins.push({ i: r * cols + c, ...p }); }
  const C = new Cloth({ cols, rows, ring: false, width: (u) => wide * (bunch + (1 - bunch) * Math.min(1, u * 5)), drop: long, pins, scale, air, weight, stiff: 0.12, carry: 0, pad: 0.014, damp });
  return { sim: C, cols, rows, ring: false, slot, sheer, border, fringe: 0, pleat: [pleats, depth, 1, 0], size: [wide, long], fine: asked, kind: 'sash' };
}

/** Hands. Thumb first; 0 is straight, 1 a fist; negatives bend back. */
export const HANDS = {
  soft: { curl: [0.25, 0.16, 0.24, 0.32, 0.38], spread: 0.12 }, ballet: { curl: [0.5, 0.05, 0.36, 0.34, 0.08], spread: 0.15 }, splay: { curl: [0, 0.02, 0, 0.02, 0.05], spread: 0.3 }, fist: { curl: [0.8, 1, 1, 1, 1], spread: 0 }, grip: { curl: [0.7, 0.8, 0.85, 0.85, 0.85], spread: 0 }, bar: { curl: [[0.5, 0.55, 0.5], [0.95, 1.15, 0.6], [1.0, 1.15, 0.6], [1.0, 1.2, 0.6], [1.0, 1.2, 0.6]], spread: 0, across: 0.75 }, hold: { curl: [0.3, 0.42, 0.45, 0.48, 0.5], spread: 0.05 },
  pataka: { curl: [0.75, 0, 0, 0, 0.02], spread: 0, across: 0.35 }, tripataka: { curl: [0.75, 0, 0, [1.2, 1.2, 0.3], 0], spread: 0.02, across: 0.35 }, ardhachandra: { curl: [-0.35, 0, 0, 0, 0], spread: 0, across: -0.5 }, kartari: { curl: [0.95, 0, 0.0, 1, 1], spread: 0.22, across: 0.5 },
  mayura: { curl: [0.75, 0, 0.02, [0.95, 0.9, 0.35], -0.05], spread: 0.18, across: 0.55 }, alapadma: { curl: [-0.2, [0.55, 0.35, 0.1], [0.3, 0.2, 0.05], [0.05, 0.1, 0], [-0.25, 0.05, 0]], spread: 0.55, across: -0.3 }, katakamukha: { curl: [0.72, [0.85, 0.75, 0.3], [0.85, 0.72, 0.3], [0.1, 0.12, 0.05], -0.15], spread: 0.25, across: 0.55 }, hamsasya: { curl: [0.72, [0.8, 0.8, 0.3], 0.05, 0, -0.1], spread: 0.35, across: 0.5 }, shikhara: { curl: [-0.3, 1, 1, 1, 1], spread: 0 }, mushti: { curl: [0.95, 1, 1, 1, 1], spread: 0, across: 0.3 },
};
/** Ease between two hands. */
export function blendHand(a, b, t) { const j = (c) => (Array.isArray(c) ? c : [c * 1.15, c * 1.6, c * 1.05]); return { curl: a.curl.map((c, i) => { const x = j(c), y = j(b.curl[i]); return x.map((v, k) => v + (y[k] - v) * t); }), spread: (a.spread || 0) + ((b.spread || 0) - (a.spread || 0)) * t, across: (a.across || 0) + ((b.across || 0) - (a.across || 0)) * t }; }
