// Shared by every style: colours, cuts, drapes.

import { V } from './rig.js';
import { sash } from './wardrobe.js';

export const C = { crimson: [0.4, 0.008, 0.03], magenta: [0.48, 0.012, 0.15], peacock: [0.0, 0.13, 0.18], emerald: [0.0, 0.17, 0.065], marigold: [0.72, 0.23, 0.01], violet: [0.13, 0.018, 0.27], royal: [0.008, 0.035, 0.32], saffron: [0.75, 0.14, 0.006], ivory: [0.72, 0.62, 0.46], black: [0.012, 0.012, 0.015], gold: [0.85, 0.5, 0.14], rose: [0.5, 0.09, 0.13], wine: [0.13, 0.004, 0.018], teal: [0.0, 0.22, 0.2], lime: [0.33, 0.42, 0.01], silver: [0.6, 0.62, 0.68], midnight: [0.006, 0.012, 0.06], champagne: [0.6, 0.42, 0.28] };
export const pick = (R, a) => a[Math.floor(R() * a.length)];
export const list = (...n) => n.map((take) => (typeof take === 'string' ? { take } : take));
export const S = Math.sin, PI = Math.PI;
export const between = (x, a, b) => { const p = ((x % b) + b) % b; return p >= a; };

/** The garment cut out of the body itself: see `topCut` and `botCut` in glsl.js. */
export const cut = {
  choli: (hem = 0.6, sleeve = 0.34, front = 0.85, back = 0.88) => ({ top: [hem, front, back, sleeve], topB: [0.125, 2.3, 0.0035, 0], topC: [0, 0, 0, 0] }),
  /** Laced and boned, no straps: from the hip to just under the arms. */
  corset: (hem = 0.27, front = 0.755, back = 0.7, cinch = 0.13) => ({ top: [hem, front, back, -0.045], topB: [1, 2, 0.006, 0.75], topC: [0, 0, cinch, 0.001] }),
  /** A stage two-piece: a full cup and a wide band, straps over the shoulder. */
  band: (hem = 0.625, front = 0.75, back = 0.675, strap = 0.0065) => ({ top: [hem, front, back, -0.045], topB: [1, 2, 0.0045, 0.8], topC: [0, 0, 0, strap] }),
  /** A bikini top: two cups on a narrow band. `tie` 1 goes round the neck, 2 over the shoulders, 3 stays up by itself. */
  bikini: (tie = 1, high = 0.112, hem = 0.612) => ({ top: [hem, high, 0, -0.045], topB: [1, 2, 0.0035, 0.95], topC: [0, 0, 0, tie] }),
  /** And the bottom that goes with it, narrow at the hip. */
  tiny: (waist = 0.172, rise = 0.112, thick = 0.003) => ({ bot: [waist, 0.12, thick, 0], more: [rise, 9, 0, 0] }),
  /** Dance briefs, higher at the hip. */
  briefs: (waist = 0.25, rise = 0.075, thick = 0.004) => ({ bot: [waist, 0.12, thick, 0], more: [rise, 9, 0, 0] }),
  gloves: (o, from = 0.5, slot = 2) => ({ ...o, more: [o.more?.[0] || 0, from, slot, 0] }),
  tights: (len = 1.0, waist = 0.3, thick = 0.003) => ({ bot: [waist, len, thick, 0] }),
};

/** Dress lying over one shoulder: a front and a back fall, pleated where they are pinned. */
export function drape(t, { scale, side = 1, long = 1.25, wide = 0.42, sheer = 0.55, slot = 2, waist = false, border = 2 }) {
  const y = t.y(0.99), a0 = side * 0.95, f = t.around(y, a0 * 0.95), b = t.around(y, side * 2.25), out = [];
  const at = (q, c, n, w) => { const u = c / (n - 1) - 0.5; return { ...t.pin(q.i), v: V.add(V.add(q.p, V.mul(q.n, 0.014)), [u * w * 0.3, 0.004 + Math.abs(u) * -0.01, u * w * -side]) }; };
  const hip = waist ? t.around(t.y(0.3), -side * 1.1) : null;
  out.push(sash({ scale, wide, long: waist ? 0.86 : long, slot, sheer, border, rows: 24, pin: (c, r, n, m) => (r === 0 ? at(f, c, n, 0.07) : waist && r === m - 1 ? { ...t.pin(hip.i), v: V.add(V.add(hip.p, V.mul(hip.n, 0.014)), [0, (c / (n - 1) - 0.5) * 0.12, 0]) } : null) }));
  out.push(sash({ scale, wide, long, slot, sheer, border, rows: 26, pin: (c, r, n) => (r === 0 ? at(b, c, n, 0.07) : null) })); out.forEach((c) => (c.body = 'all')); return out;
}
/** Long fabric held in a hand. */
export const held = (t, s, { scale, long = 1.75, wide = 0.6, sheer = 0.3, slot = 2, air = 0.8 }) => { const w = t.J[t.ix[`wrist.${s}`]], m = t.J[t.ix[`finger3-1.${s}`]], i = t.J[t.ix[`finger2-1.${s}`]], l = t.J[t.ix[`finger5-1.${s}`]], b = t.ix[`wrist.${s}`]; const c = sash({ scale, long, wide, sheer, slot, air, border: 0, rows: 30, cols: 7, weight: 0.3, bunch: 0.2, damp: 0.995, pleats: 3, depth: 0.01, pin: (c, r, n) => (r === 0 ? { v: V.add(V.lerp(m, w, 0.15), V.mul(V.sub(i, l), (c / (n - 1) - 0.5) * 0.6)), b: [b, 0, 0, 0], w: [1, 0, 0, 0] } : null) }); c.body = 'all'; return c; };
/** The classical side-to-side slide of the neck, two bars out of four. */
export const attami = (k) => (sig, f) => { const b = sig.beat - (f.lag || 0); return between(b, 8, 16) ? k * S(PI * b) * (0.5 + 0.5 * sig.energy) : 0.25 * k * S(PI * b * 0.5); };
