import { rng } from "../js/core/math.js";

/** What a phone or laptop mic across a room does to a club track. */
export function throughMic(x, sr, { hp = 130, noise = 0.01, gain = 0.05, seed = 3, crowd = 0 } = {}) {
  const R = rng(seed), y = new Float32Array(x.length);
  const k = 1 - Math.exp((-2 * Math.PI * hp) / sr);
  let a = 0, b = 0;
  const taps = [[0.011, 0.35], [0.023, 0.28], [0.037, 0.2], [0.061, 0.14]].map(([t, g]) => [Math.floor(t * sr), g]);
  // people talking over it, feet on the floor, an air conditioner
  let b1 = 0, b2 = 0, r1 = 0, loud = 0, talk = 0, want = 0;
  for (let i = 0; i < x.length; i++) {
    let v = x[i];
    for (const [d, g] of taps) if (i >= d) v += x[i - d] * g;
    a += k * (v - a); let h = v - a; b += k * (h - b); h -= b;
    if (crowd) { const w = R() - 0.5; b1 += 0.12 * (w - b1); b2 += 0.02 * (b1 - b2); r1 += 0.006 * (w - r1); if (i % 9000 === 0) want = 0.3 + R(); talk += (want - talk) * 0.0004; if (i % 60000 < 900) loud = 1; loud *= 0.9995; h += crowd * ((b1 - b2) * 1.4 * talk + r1 * (2.2 + 5 * loud)); }
    y[i] = (h + (R() - 0.5) * 2 * noise) * gain;
  }
  return y;
}
