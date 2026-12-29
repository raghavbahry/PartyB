// Colour from harmony. Palettes are built in OKLCH so every hue has equal punch,
// and the hue comes from the musical key: neighbours on the circle of fifths get
// neighbouring colours, so a track that modulates gently also shifts gently.

import { clamp, damp, fract, lerp, rng } from '../core/math.js';

export function oklch(L, C, h) {
  for (let i = 0; i < 24; i++) { // walk chroma in until it fits the projector's gamut
    const a = C * Math.cos(h * Math.PI * 2), b = C * Math.sin(h * Math.PI * 2);
    const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const c = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
    if (Math.min(...c) >= -0.002 && Math.max(...c) <= 1.002) return c.map((v) => clamp(v));
    C *= 0.93;
  }
  return [L ** 3, L ** 3, L ** 3];
}

/** Schemes: hue offsets for accent and second, chroma, and how white the hot end is. */
export const SCHEMES = [
  { id: 'ember', name: 'Ember', fixed: 0.09, a: -0.05, s: 0.07, d: -0.06, c: 0.24, hot: [0.95, 0.07, 0.24] },
  { id: 'glacier', name: 'Glacier', fixed: 0.66, a: -0.08, s: 0.07, c: 0.2, hot: [0.97, 0.03, 0.6] },
  { id: 'ultraviolet', name: 'Ultraviolet', fixed: 0.81, a: 0.13, s: -0.12, c: 0.27, hot: [0.95, 0.05, 0.9] },
  { id: 'fireice', name: 'Fire and ice', fixed: 0.115, a: 0.5, s: 0.56, d: 0.6, c: 0.22, hot: [0.97, 0.03, 0.2] },
  { id: 'acid', name: 'Acid', fixed: 0.36, a: 0.15, s: 0.52, d: 0.3, c: 0.25, hot: [0.97, 0.08, 0.33] },
  { id: 'bloodmoon', name: 'Blood moon', fixed: 0.075, a: 0.02, s: -0.06, c: 0.25, hot: [0.93, 0.05, 0.12] },
  { id: 'chrome', name: 'Chrome', fixed: 0.68, a: 0.02, s: 0.45, c: 0.035, hot: [0.98, 0.008, 0.6] },
  { id: 'gold', name: 'Gold leaf', fixed: 0.225, a: -0.07, s: -0.12, d: -0.15, c: 0.16, hot: [0.97, 0.06, 0.26] },
  { id: 'aurora', name: 'Aurora', fixed: 0.45, a: 0.16, s: 0.38, c: 0.22, hot: [0.96, 0.04, 0.45] },
  { id: 'split', name: 'From the key', a: 0.42, s: 0.58, c: 0.23, hot: [0.96, 0.04, null] },
  { id: 'near', name: 'From the key, close', a: 0.09, s: -0.09, c: 0.24, hot: [0.96, 0.05, null] },
  { id: 'triad', name: 'From the key, wide', a: 0.33, s: 0.66, c: 0.22, hot: [0.97, 0.03, null] },
];

/** Circle of fifths to hue. Minor keys sit slightly cooler and deeper. */
export const keyHue = (key, major) => fract(((key * 7) % 12) / 12 + 0.03 + (major ? 0 : -0.045));

export function makePalette(schemeId, { key = 9, major = false, seed = 0.5 } = {}) {
  const s = SCHEMES.find((x) => x.id === schemeId) || SCHEMES[0];
  const R = rng(Math.floor(seed * 1e6) + 5); R();
  const j = (R() - 0.5) * 0.05;
  const h = (s.fixed ?? keyHue(key, major)) + j;
  const dir = s.fixed === undefined && R() < 0.5 ? -1 : 1;
  const L = 0.67 + 0.05 * R();
  const C = s.c < 0.05 ? s.c : s.c + 0.06; // ask for more than fits; the gamut walk finds the edge
  return [
    oklch(L, C, h),
    oklch(L + 0.06, C, h + s.a * dir),
    oklch(L - 0.04, C, h + s.s * dir),
    oklch(0.33, Math.min(0.14, C * 0.7), h + (s.d ?? s.s) * dir),
    oklch(s.hot[0], s.hot[1], s.hot[2] ?? h),
  ];
}

export const mixPalettes = (a, b, t) => a.map((c, i) => c.map((v, k) => lerp(v, b[i][k], t)));
export const easePalette = (cur, target, rate, dt) => cur.map((c, i) => c.map((v, k) => damp(v, target[i][k], rate, dt)));
export const toCss = (c) => `rgb(${c.map((v) => Math.round(255 * Math.pow(clamp(v), 1 / 2.2))).join(' ')})`;
