// Rooms are not symmetrical. The projector may throw eighty percent of its light on one
// wall, a tenth on the next and a tenth on the floor. This works out, from where the crowd
// stands, what light each point in the room would land on, so that dancers and objects
// can stand where there is light, whole, and not folded round a corner.

import { clamp, smoothstep, v3 } from '../core/math.js';

const { sub, dot } = v3;

export class Sight {
  /** `views`: surfaces in stage space. `eye`: where the crowd looks from. */
  constructor(views, eye) {
    this.eye = eye;
    this.list = views.map((f, i) => { const uu = dot(f.U, f.U), vv = dot(f.V, f.V), px = f.px ? f.px[0] * f.px[1] : Math.sqrt(uu * vv); return { i, O: f.O, U: f.U, V: f.V, N: f.N, uu, vv, kind: f.kind || 'wall', cuts: f.surface?.cuts || [], share: px, size: [Math.sqrt(uu), Math.sqrt(vv)] }; });
    const all = this.list.reduce((s, f) => s + f.share, 0) || 1; for (const f of this.list) f.share /= all;
    this.main = this.list.filter((f) => f.kind === 'wall').sort((a, b) => b.share - a.share)[0] || [...this.list].sort((a, b) => b.share - a.share)[0] || null;
    this.floor = this.list.filter((f) => f.kind === 'floor').reduce((s, f) => s + f.share, 0);
  }

  /** The surface a point is seen on, or null if it would land in the dark. */
  on(p, edge = 0) {
    let best = null, bd = 1e9; const e = this.eye, d = sub(p, e);
    for (const f of this.list) {
      const k = dot(d, f.N); if (Math.abs(k) < 1e-6) continue; const t = dot(sub(f.O, e), f.N) / k; if (!(t > 0.05) || t > bd) continue;
      const q = [e[0] + d[0] * t - f.O[0], e[1] + d[1] * t - f.O[1], e[2] + d[2] * t - f.O[2]], u = dot(q, f.U) / f.uu, v = dot(q, f.V) / f.vv, eu = edge / f.size[0], ev = edge / f.size[1];
      if (u < eu || u > 1 - eu || v < ev || v > 1 - ev) continue; if (f.cuts.some((c) => u > c.x && u < c.x + c.w && v > c.y && v < c.y + c.h)) continue; best = f; bd = t;
    }
    return best;
  }
  seen(p, edge = 0) { return this.on(p, edge) !== null; }

  /**
   * The best place for a group to stand. `homes` are their places relative to the middle,
   * `tall` and `half` how much room one needs. Returns the shift, a smaller size if the
   * light is too low for them, and how much of them will really be seen.
   */
  spot(homes, { floor, tall = 1.55, half = 0.3, z = 0.05, real = null, wide = 1.8, reach = 0 }) {
    const H = [0.03, 0.12, 0.3, 0.5, 0.68, 0.84, 0.97], W = [-0.8, 0, 0.8], main = this.main; let best = { x: 0, z, k: 1, lit: 0, score: -1e9 };
    const z0 = real ? real.z0 : z - 0.05, z1 = real ? real.z1 : z + 0.05, zs = real ? [...new Set([0.08, 0.2, 0.36, 0.55].map((t) => +(z0 + Math.max(0.06, (z1 - z0) * t)).toFixed(3)))] : [z];
    const far = Math.max(...homes.map((h) => Math.abs(h[0]))), lo = Math.min(...this.list.map((f) => Math.min(f.O[0], f.O[0] + f.U[0], f.O[0] + f.V[0]))), hi = Math.max(...this.list.map((f) => Math.max(f.O[0], f.O[0] + f.U[0], f.O[0] + f.V[0])));
    for (const k of [1, 0.9, 0.8, 0.7, 0.6]) {
      for (const zz of zs) for (let i = 0; i <= 28; i++) {
        const x = lo + ((hi - lo) * i) / 28; let lit = 0, n = 0, bend = 0, faces = 0, feet = 0;
        for (const [hx, hz] of homes) { const at = new Map(); for (const h of H) for (const w of W) { const f = this.on([x + hx * k + w * half * k, floor + h * tall * k, zz + (hz || 0) * k], 0.015), g = h > 0.9 || Math.abs(w) > 0.5 ? 0.7 : 1; n += g; if (f) { lit += g; at.set(f.i, (at.get(f.i) || 0) + g); if (h < 0.05) feet++; } } if (reach) for (const h of [0.35, 0.75, 1]) { n += 0.5; if (this.on([x + hx * k, floor + tall * k + h * reach, zz], 0)) lit += 0.5; }
          // folded across a corner: what counts is how much is on the lesser face, and how sharp the corner is. A floor under the feet is not a fold.
          const v = [...at.entries()].filter(([j]) => this.list[j].kind === 'wall').sort((a, b) => b[1] - a[1]); if (v.length > 1) { const a = this.list[v[0][0]], b = this.list[v[1][0]]; bend += (v[1][1] / (v[0][1] + v[1][1])) * (1 - dot(a.N, b.N)) * 1.6; } if (v.length) faces += this.list[v[0][0]].share; }
        lit /= n; bend /= homes.length; faces /= homes.length; feet /= homes.length * 3; const mid = main ? Math.abs(x - (main.O[0] + (main.U[0] + main.V[0]) / 2)) : 0;
        const score = 3.2 * lit - 1.1 * bend + 0.5 * faces + 0.25 * feet - 0.1 * mid - 1.1 * (1 - k) - 0.12 * Math.abs(zz - zs[Math.min(2, zs.length - 1)]) - 0.02 * Math.abs(x); if (score > best.score) best = { x, z: zz, k, lit, bend, score };
      }
      if (best.lit > 0.93) break; // no need to shrink anybody
    }
    void far; void wide; return best;
  }

  /** The part of the room that is worth filling: where a body in the air would be seen. */
  volume(box, r = 0.1) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9, y1 = -1e9, n = 0; const y0 = box.y0;
    for (let i = 0; i <= 16; i++) for (let j = 0; j <= 6; j++) for (const h of [0.12, 0.5, 0.9, 1.4]) { const p = [box.x0 + ((box.x1 - box.x0) * i) / 16, y0 + h, box.z0 + ((box.z1 - box.z0) * j) / 6]; if (!this.seen(p, r * 0.6)) continue; n++; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[2]); z1 = Math.max(z1, p[2]); y1 = Math.max(y1, p[1]); }
    return n < 6 ? null : { x0, x1, z0, z1, y1 };
  }
}

/** Where the middle of the picture belongs: in the middle of the main wall when one wall carries the show. */
export const lean = (share) => smoothstep(0.52, 0.76, clamp(share));
