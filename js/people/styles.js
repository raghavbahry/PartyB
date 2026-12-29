// Twelve ways to dance, five of them Indian, seven of them slow and close, and a club crew.
// A style names its takes, its costume and what the body adds on top of the capture.
// Everyone here is an adult and everyone is dressed; that is part of the design.

import { TAU, clamp, smoothstep } from '../core/math.js';
import { Q, V } from './rig.js';
import { cloth, flounce, sash, skirt, slots } from './wardrobe.js';

const C = { crimson: [0.4, 0.008, 0.03], magenta: [0.48, 0.012, 0.15], peacock: [0.0, 0.13, 0.18], emerald: [0.0, 0.17, 0.065], marigold: [0.72, 0.23, 0.01], violet: [0.13, 0.018, 0.27], royal: [0.008, 0.035, 0.32], saffron: [0.75, 0.14, 0.006], ivory: [0.72, 0.62, 0.46], black: [0.012, 0.012, 0.015], gold: [0.85, 0.5, 0.14], rose: [0.5, 0.09, 0.13], wine: [0.13, 0.004, 0.018], teal: [0.0, 0.22, 0.2], lime: [0.33, 0.42, 0.01], silver: [0.6, 0.62, 0.68], midnight: [0.006, 0.012, 0.06], champagne: [0.6, 0.42, 0.28] };
const pick = (R, a) => a[Math.floor(R() * a.length)];
const list = (...n) => n.map((take) => (typeof take === 'string' ? { take } : take));
const S = Math.sin, PI = Math.PI;
const between = (x, a, b) => { const p = ((x % b) + b) % b; return p >= a; };

/** The garment cut out of the body itself: see `topCut` and `botCut` in glsl.js. */
const cut = {
  choli: (hem = 0.6, sleeve = 0.34, front = 0.85, back = 0.88) => ({ top: [hem, front, back, sleeve], topB: [0.125, 2.3, 0.0035, 0], topC: [0, 0, 0, 0] }),
  tights: (len = 1.0, waist = 0.3, thick = 0.003) => ({ bot: [waist, len, thick, 0] }),
};

/** Dress lying over one shoulder: a front and a back fall, pleated where they are pinned. */
function drape(t, { scale, side = 1, long = 1.25, wide = 0.42, sheer = 0.55, slot = 2, waist = false, border = 2 }) {
  const y = t.y(0.99), a0 = side * 0.95, f = t.around(y, a0 * 0.95), b = t.around(y, side * 2.25), out = [];
  const at = (q, c, n, w) => { const u = c / (n - 1) - 0.5; return { ...t.pin(q.i), v: V.add(V.add(q.p, V.mul(q.n, 0.014)), [u * w * 0.3, 0.004 + Math.abs(u) * -0.01, u * w * -side]) }; };
  const hip = waist ? t.around(t.y(0.3), -side * 1.1) : null;
  out.push(sash({ scale, wide, long: waist ? 0.86 : long, slot, sheer, border, rows: 24, pin: (c, r, n, m) => (r === 0 ? at(f, c, n, 0.07) : waist && r === m - 1 ? { ...t.pin(hip.i), v: V.add(V.add(hip.p, V.mul(hip.n, 0.014)), [0, (c / (n - 1) - 0.5) * 0.12, 0]) } : null) }));
  out.push(sash({ scale, wide, long, slot, sheer, border, rows: 26, pin: (c, r, n) => (r === 0 ? at(b, c, n, 0.07) : null) })); out.forEach((c) => (c.body = 'all')); return out;
}
/** Long fabric held in a hand. */
const held = (t, s, { scale, long = 1.75, wide = 0.6, sheer = 0.3, slot = 2, air = 0.8 }) => { const w = t.J[t.ix[`wrist.${s}`]], m = t.J[t.ix[`finger3-1.${s}`]], i = t.J[t.ix[`finger2-1.${s}`]], l = t.J[t.ix[`finger5-1.${s}`]], b = t.ix[`wrist.${s}`]; const c = sash({ scale, long, wide, sheer, slot, air, border: 0, rows: 30, cols: 7, weight: 0.3, bunch: 0.2, damp: 0.995, pleats: 3, depth: 0.01, pin: (c, r, n) => (r === 0 ? { v: V.add(V.lerp(m, w, 0.15), V.mul(V.sub(i, l), (c / (n - 1) - 0.5) * 0.6)), b: [b, 0, 0, 0], w: [1, 0, 0, 0] } : null) }); c.body = 'all'; return c; };

const classical = [['katakamukha', 'alapadma'], ['alapadma', 'alapadma'], ['pataka', 'pataka'], ['tripataka', 'tripataka'], ['katakamukha', 'katakamukha'], ['hamsasya', 'alapadma'], ['mayura', 'pataka'], ['ardhachandra', 'shikhara'], ['kartari', 'kartari'], ['tripataka', 'katakamukha']];
/** The classical side-to-side slide of the neck, two bars out of four. */
const attami = (k) => (sig, f) => { const b = sig.beat - (f.lag || 0); return between(b, 8, 16) ? k * S(PI * b) * (0.5 + 0.5 * sig.energy) : 0.25 * k * S(PI * b * 0.5); };

export const STYLES = {
  // ------------------------------------------------------------------ Indian
  temple: {
    set: 1, tempo: 1, snap: 0.5, phrase: 16, takes: list('bharat1', 'bharat2', 'bharat3', 'bharat4', 'bharat5', 'bharat6', 'bharat7', 'bharat10', 'bharat11', 'bharat12'), shapes: classical, handEvery: 4, gaze: 0.75, smile: 0.45, unison: true, travel: 0.45, layers: { neck: attami(0.16) }, petals: 'gold',
    look: (R) => ({ silk: pick(R, [[C.crimson, C.gold], [C.emerald, C.crimson], [C.violet, C.gold], [C.peacock, C.magenta], [C.saffron, C.crimson]]) }),
    cast: (R, L) => { const n = R() < 0.4 ? 1 : 3; void L; return Array.from({ length: n }, (_, k) => ({ who: n === 1 || k === 1 ? 'asha' : k ? 'mira' : 'zuri', tone: ['honey', 'wheat', 'brown'][k % 3], home: n === 1 ? [0, 0] : [(k - 1) * 1.18, k === 1 ? 0.12 : -0.28], hair: 'hair_bun', braid: 0.72, dangle: true, alta: 0.95, kohl: 1, lips: 0.95, lip: [0.42, 0.012, 0.03], lag: 0, wear: wearTemple })); },
  },
  kathak: {
    set: 2, tempo: 1, snap: 0.42, phrase: 16, takes: list('whirl', 'bharat6', 'bharat8', 'bharat9', 'bharat10', 'bharat13', 'whirl'), shapes: [['hamsasya', 'alapadma'], ['alapadma', 'alapadma'], ['pataka', 'pataka'], ['soft', 'hamsasya']], handEvery: 4, gaze: 0.6, smile: 0.4, travel: 0.5, layers: { neck: attami(0.1) }, petals: 'rose', wind: 0.4,
    // chakkars: spins on the last bar of every four, all through a build, and out of a drop
    spins: (sig, f) => { const b = sig.beat - (f.lag || 0), on = sig.state === 'build' || sig.dropAge < 3 || between(b, 12, 16); return on ? (TAU * (sig.bpm || 128)) / 60 * (sig.state === 'build' ? 0.35 + 0.35 * sig.tension : 0.5) * (f.flip ? -1 : 1) : 0; },
    look: (R) => ({ silk: pick(R, [[C.ivory, C.gold], [C.teal, C.gold], [C.rose, C.ivory], [C.violet, C.gold], [C.crimson, C.gold]]) }),
    cast: (R) => { const n = R() < 0.45 ? 1 : 3; return Array.from({ length: n }, (_, k) => ({ who: ['mira', 'asha', 'lena'][n === 1 ? 0 : k], tone: ['wheat', 'honey', 'olive'][k % 3], home: n === 1 ? [0, 0] : [(k - 1) * 1.3, k === 1 ? 0.1 : -0.35], lag: n > 1 ? Math.abs(k - 1) * 0.5 : 0, hair: 'hair_bun', braid: 0.86, dangle: true, alta: 0.5, kohl: 0.95, wear: wearKathak })); },
  },
  garba: {
    set: 3, tempo: 1, snap: 0.4, phrase: 8, takes: list('bharat8', 'bharat12', 'bharat14', 'bharat11', 'salsaF8', 'salsaF13', 'whirl'), shapes: [['grip', 'grip']], handEvery: 8, gaze: 0.35, smile: 0.7, joy: 0.3, travel: 0.35, petals: 'marigold', wind: 0.2,
    layers: { arms: (sig, f, r, e, T) => clash(sig, f, r, e, T) },
    path: (sig, f, T) => { const n = T.figs.length, k = T.figs.indexOf(f), a = (k / n) * TAU + sig.beat * 0.1, dir = 1; return { x: 1.15 * S(a), z: 0.42 * Math.cos(a) - 0.12, yaw: 0.55 * S(a + PI * 0.5) * dir }; },
    spins: (sig) => (between(sig.beat, 14, 16) || sig.dropAge < 1.4 ? (TAU * (sig.bpm || 128)) / 60 * 0.5 : 0),
    look: () => ({}), cast: () => [['mira', 'wheat', C.magenta, C.marigold], ['asha', 'honey', C.royal, C.crimson], ['zuri', 'brown', C.emerald, C.magenta], ['lena', 'olive', C.saffron, C.violet]].map(([who, tone, a, b], k) => ({ who, tone, size: 0.9, silk: [a, b], hair: k % 2 ? 'hair_bun' : 'hair_long', braid: k % 2 ? 0.7 : 0, dangle: true, alta: 0.4, lag: 0, wear: wearGarba })),
  },
  bhangra: {
    set: 4, tempo: 1, snap: 0.45, phrase: 8, air: 1.25, takes: list('bharat15', 'bharat4', 'bharat1', 'bharat14', 'bharat11', 'club1', 'charleston'), shapes: [['kartari', 'kartari'], ['pataka', 'pataka'], ['shikhara', 'shikhara'], ['splay', 'splay'], ['mushti', 'kartari']], handEvery: 4, gaze: 0.5, smile: 0.6, joy: 0.4, unison: true, travel: 0.45, petals: 'confetti',
    layers: { shrug: (sig, f, s, e) => 0.2 * e * Math.max(0, S(TAU * (sig.beat - (f.lag || 0)))), hips: (sig, f, e) => ({ y: -0.035 * e * Math.pow(Math.abs(S(PI * (sig.beat - (f.lag || 0)))), 0.7), roll: 0.05 * e * S(PI * sig.beat) }) },
    look: () => ({}), cast: () => [[C.marigold, C.royal, 'honey'], [C.crimson, C.black, 'wheat'], [C.lime, C.magenta, 'brown']].map(([a, b, tone], k) => ({ who: k === 1 ? 'leo' : 'arjun', tone, silk: [a, b], size: 0.98, home: [(k - 1) * 1.2, k === 1 ? 0.12 : -0.2], lag: 0, fit: 'fit_shirt', fitC: [...a.map((x) => x * 1.1 + 0.01), 9], beard: 0.92, kohl: 0.15, lips: 0.1, wear: wearBhangra })),
  },
  filmi: {
    set: 5, tempo: 1, snap: 0.42, phrase: 8, takes: list('salsaF1', 'salsaF3', 'salsaF8', 'salsaF13', 'bharat12', 'bharat14', 'bharat2', 'club1', 'charleston'), shapes: [['alapadma', 'alapadma'], ['splay', 'splay'], ['hamsasya', 'hamsasya'], ['soft', 'soft'], ['pataka', 'pataka']], handEvery: 4, gaze: 0.8, smile: 0.7, joy: 0.3, unison: true, travel: 0.6, petals: 'marigold', wind: 0.6,
    layers: { hips: (sig, f, e) => { const b = sig.beat - (f.lag || 0); return { roll: 0.11 * e * S(PI * b), x: 0.03 * e * S(PI * b), yaw: 0.08 * S(PI * b * 0.5) }; }, neck: attami(0.08) },
    look: (R) => ({ silk: pick(R, [[C.magenta, C.gold], [C.saffron, C.magenta], [C.teal, C.gold], [C.crimson, C.gold]]) }),
    cast: (R, L) => Array.from({ length: 5 }, (_, k) => ({ who: ['mira', 'zuri', 'asha', 'lena', 'zuri'][k], tone: ['wheat', 'brown', 'honey', 'olive', 'deep'][k], silk: k ? [C.midnight, C.gold] : L.silk, lead: !k, size: k ? 0.86 : 0.98, home: [[0, 0.22], [-0.72, -0.25], [0.72, -0.25], [-1.38, -0.6], [1.38, -0.6]][k], lag: k ? 0.25 : 0, hair: 'hair_long', dangle: true, kohl: 0.95, lips: 0.95, lip: [0.45, 0.02, 0.06], wear: wearFilmi })),
  },

  // ------------------------------------------------------------------ slow burn
  tango: {
    set: 6, tempo: 0.55, snap: 0.55, phrase: 16, mirror: false, takes: list('salsaM8', 'salsaM11', 'salsaM12', 'salsaM5', 'salsaM1'), gaze: 0.15, smile: 0.1, lids: 0.2, travel: 0.9, petals: 'rose', shapes: [['hold', 'hold'], ['ballet', 'soft']], handEvery: 8, melt: 2,
    look: (R) => ({ dress: pick(R, [C.crimson, C.wine, C.black, C.emerald]) }),
    cast: (R, L) => [{ who: 'leo', tone: 'olive', fit: 'fit_suit', fitC: [0.02, 0.02, 0.026, 2], shoe: 'shoe', shoeTex: 'shoe.webp', shoeC: [0.01, 0.01, 0.01, 0.18], hair: 'hair_crop', lips: 0.1, kohl: 0.1, beard: 0.35, home: [0, 0], wear: () => ({ outfit: { fab: slots() } }) },
      { who: 'lena', tone: 'fair', partner: 0, silk: [L.dress], heels: 0.62, hair: 'hair_bun', dangle: true, kohl: 1, lips: 1, lip: [0.48, 0.006, 0.02], home: [0, 0], wear: wearTango }],
  },
  velvet: { // body rolls and hips, one woman, one lamp
    set: 7, tempo: 0.6, snap: 0.25, phrase: 8, takes: list('lambada', 'salsaF13', 'wait', 'salsaF5', 'bharat16', 'club2'), gaze: 0.7, smile: 0.2, lids: 0.26, travel: 0.5, ripple: 0.5, wind: 0.5, shapes: [['soft', 'ballet'], ['ballet', 'soft'], ['soft', 'soft']], handEvery: 8, melt: 2,
    layers: { hips: (sig, f, e) => { const b = sig.beat - (f.lag || 0); return { roll: 0.17 * S(PI * b * 0.5), x: 0.05 * S(PI * b * 0.5), z: 0.02 * S(PI * b), yaw: 0.14 * S(PI * b * 0.25), pitch: 0.06 * S(PI * b * 0.5 + 1), chest: [0.1 * S(PI * b * 0.5 - 0.7), 0, 0], y: -0.02 * e }; }, neck: (sig) => 0.05 * S(PI * sig.beat * 0.25) },
    look: (R) => ({ silk: pick(R, [C.champagne, C.wine, C.emerald, C.midnight, C.crimson]) }),
    cast: (R, L) => { const who = pick(R, ['lena', 'zuri', 'mira']); return [{ who, tone: { lena: 'olive', zuri: 'deep', mira: 'wheat' }[who], silk: [L.silk], glow: 1, hair: 'hair_long', hairC: who === 'lena' ? [0.09, 0.035, 0.014, 1] : undefined, dangle: true, kohl: 0.9, lips: 0.9, lip: [0.36, 0.02, 0.03], home: [0, 0.1], wear: wearSlip }]; },
  },
  oasis: { // belly dance: isolations over a still upper body
    set: 8, tempo: 0.7, snap: 0.2, phrase: 8, takes: list('bharat16', 'wait', 'lambada', 'bharat9', 'bharat13'), gaze: 0.65, smile: 0.3, lids: 0.2, travel: 0.4, ripple: 0.8, wind: 0.5, shapes: [['hamsasya', 'hamsasya'], ['soft', 'soft'], ['ballet', 'ballet']], handEvery: 8, melt: 2, petals: 'gold',
    layers: {
      hips: (sig, f, e) => { const b = sig.beat - (f.lag || 0), sh = 0.055 * e * (between(b, 4, 8) ? 1 : 0.25) * S(TAU * b * 2), hit = Math.pow(1 - ((b % 1) + 1) % 1, 3); return { roll: 0.19 * S(PI * b * 0.5) + sh + 0.07 * hit * (Math.floor(b) % 2 ? 1 : -1), yaw: 0.2 * S(PI * b * 0.5 + PI / 2) + sh * 0.6, x: 0.055 * S(PI * b * 0.5), pitch: 0.1 * S(PI * b * 0.5 + 0.8), z: 0.015 * S(PI * b), y: -0.035, chest: [0.12 * S(PI * b * 0.5 + 2.4), 0, 0.05 * S(PI * b * 0.5)] }; },
      arms: (sig, f, r) => snake(sig, f, r), neck: attami(0.1),
    },
    look: (R) => ({ silk: pick(R, [[C.crimson, C.gold], [C.teal, C.gold], [C.violet, C.gold], [C.black, C.gold]]) }),
    cast: (R, L) => { const n = R() < 0.6 ? 1 : 3; return Array.from({ length: n }, (_, k) => ({ who: ['mira', 'asha', 'zuri'][n === 1 ? 0 : k], tone: ['wheat', 'honey', 'brown'][k], silk: L.silk, glow: 0.9, home: n === 1 ? [0, 0.05] : [(k - 1) * 1.2, k === 1 ? 0.15 : -0.3], lag: n > 1 ? Math.abs(k - 1) : 0, hair: 'hair_long', dangle: true, kohl: 1, lips: 0.9, alta: 0.3, wear: wearOasis })); },
  },
  strut: { // heels, long legs, a wet street at night
    set: 9, tempo: 1, snap: 0.3, phrase: 16, mirror: false, takes: list('catwalk', 'strut', 'catwalk2', 'catwalk'), gaze: 0.9, smile: 0.08, lids: 0.16, chin: 0.03, travel: 0, wind: 0.6, gust: -1.6, shapes: [['soft', 'soft'], ['ballet', 'soft']], handEvery: 16, melt: 1.6, scroll: 1.2,
    layers: { hips: (sig, f, e) => { const b = sig.beat - (f.lag || 0); return { roll: 0.09 * e * S(PI * b), x: 0.02 * S(PI * b) }; } },
    look: (R) => ({ gloss: pick(R, [C.black, C.wine, C.midnight, C.violet]) }),
    cast: (R, L) => ['lena', 'zuri', 'mira'].map((who, k) => ({ who, tone: ['fair', 'deep', 'wheat'][k], kit: k, silk: [k === 1 ? C.silver : L.gloss], heels: 0.62, home: [[0, 0.3], [-0.85, -0.25], [0.85, -0.25]][k], lag: k ? k * 0.5 : 0, hair: ['hair_long', 'hair_afro', 'hair_bun'][k], hairC: k === 0 ? [0.12, 0.05, 0.02, 1] : undefined, dangle: k === 1, kohl: 1, lips: 1, lip: [0.4, 0.008, 0.03], wear: wearStrut })),
  },
  duende: { // flamenco heat
    set: 10, tempo: 0.8, snap: 0.6, phrase: 8, takes: list('bharat9', 'bharat8', 'bharat13', 'modern12', 'bharat16', 'salsaF3'), gaze: 0.55, smile: 0.0, lids: 0.14, travel: 0.5, ripple: 1, shapes: [['ballet', 'ballet'], ['soft', 'ballet'], ['splay', 'ballet']], handEvery: 4, melt: 1.4, petals: 'ember',
    layers: { arms: (sig, f, r) => braceo(sig, f, r), hips: (sig, f, e) => ({ yaw: 0.16 * S(PI * sig.beat * 0.5), pitch: -0.05, y: -0.015 * e * Math.abs(S(PI * sig.beat)) }) },
    look: (R) => ({ silk: pick(R, [[C.crimson, C.black], [C.black, C.crimson], [C.wine, C.crimson]]) }),
    cast: (R, L) => [{ who: pick(R, ['lena', 'asha']), tone: 'olive', silk: L.silk, heels: 0.35, hair: 'hair_bun', dangle: true, kohl: 1, lips: 1, lip: [0.46, 0.006, 0.015], home: [0, 0], wear: wearDuende }],
  },
  silk: { // contemporary, barefoot, on black water
    set: 11, tempo: 0.62, snap: 0.15, phrase: 8, takes: list('modern18', 'modern7', 'modern2', 'modern4', 'adagio22', 'adagio12', 'adagio10', 'whirl', 'modern11'), gaze: 0.2, smile: 0.12, lids: 0.3, travel: 0.8, ripple: 0.4, wind: 0.9, shapes: [['ballet', 'ballet'], ['soft', 'ballet']], handEvery: 8, melt: 2.4,
    look: (R) => ({ silk: pick(R, [C.ivory, C.crimson, C.champagne, C.midnight, C.violet]) }),
    cast: (R, L) => { const two = R() < 0.4; return (two ? ['lena', 'zuri'] : [pick(R, ['lena', 'asha', 'zuri'])]).map((who, k) => ({ who, tone: { lena: 'fair', asha: 'honey', zuri: 'deep' }[who], silk: [k ? C.ivory : L.silk], glow: 0.8, home: two ? [(k - 0.5) * 1.7, -k * 0.2] : [0, 0], lag: k * 2, hair: who === 'zuri' ? 'hair_bun' : 'hair_long', kohl: 0.6, lips: 0.6, wear: wearSilk })); },
  },
  afterhours: { // fringe, sequins and hips under a mirror ball
    set: 12, tempo: 0.8, snap: 0.35, phrase: 8, takes: list('salsaF8', 'salsaF1', 'salsaF11', 'salsaF12', 'salsaF3', 'club1', 'charleston'), gaze: 0.7, smile: 0.35, lids: 0.18, travel: 0.45, shapes: [['soft', 'soft'], ['splay', 'soft'], ['ballet', 'ballet']], handEvery: 4, melt: 1.3,
    layers: { hips: (sig, f, e) => { const b = sig.beat - (f.lag || 0), sh = between(b, 6, 8) ? 0.06 * e * S(TAU * b * 2) : 0; return { roll: 0.13 * e * S(PI * b) + sh, x: 0.035 * S(PI * b), yaw: 0.1 * S(PI * b * 0.5) + sh }; } },
    look: (R) => ({ glitter: pick(R, [C.gold, C.silver, C.magenta, C.emerald]) }),
    cast: (R, L) => ['zuri', 'lena', 'mira'].slice(0, R() < 0.35 ? 1 : 3).map((who, k, a) => ({ who, tone: ['deep', 'fair', 'wheat'][k], silk: [L.glitter, [C.gold, C.silver, C.rose][k]], heels: 0.55, glow: 0.8, home: a.length === 1 ? [0, 0.1] : [[0, 0.2], [-1.02, -0.2], [1.02, -0.2]][k], lag: k * 0.5, hair: ['hair_afro', 'hair_bob', 'hair_long'][k], hairC: k === 1 ? [0.2, 0.09, 0.03, 1] : undefined, dangle: true, kohl: 1, lips: 0.95, lip: [0.42, 0.01, 0.04], wear: wearFringe })),
  },

  // ------------------------------------------------------------------ giants
  colossus: { // one body, three storeys tall, in metal, glass or stone
    set: 13, tempo: 0.5, snap: 0.3, phrase: 16, scale: 1.55, giant: true, takes: list('modern18', 'modern2', 'modern4', 'modern7', 'adagio9', 'adagio12', 'adagio22', 'bharat2', 'bharat5', 'bharat10'), gaze: 0.35, smile: 0, lids: 0.1, travel: 0.25, ripple: 0.3, wind: 0.6, shapes: [['ballet', 'ballet'], ['soft', 'splay'], ['pataka', 'pataka']], handEvery: 8, melt: 2.6, petals: 'gold',
    look: (R, g) => ({ statue: [1 + Math.min(5, Math.floor((g?.[0] ?? R()) * 6)), 1.6, 1, 0], silk: pick(R, [C.crimson, C.ivory, C.midnight, C.violet, C.gold]) }),
    cast: (R, L) => [{ who: pick(R, ['lena', 'asha', 'zuri']), tone: 'fair', silk: [L.silk], hair: 'hair_bun', home: [0, 0], wear: wearColossus }],
  },
  visage: { // faces the size of the wall
    set: 14, tempo: 0.5, snap: 0.1, phrase: 16, scale: 5.6, bust: true, takes: list('adagio9', 'adagio22'), gaze: 0, smile: 0.12, lids: 0.12, travel: 0, melt: 3, handEvery: 16,
    look: (R, g) => { const k = Math.floor((g?.[0] ?? R()) * 7); return { statue: [k, 0.9, 1, 0], pair: (g?.[2] ?? R()) > 0.55 }; },
    cast: (R, L) => (L.pair ? [['lena', -1], ['zuri', 1]] : [[pick(R, ['asha', 'mira', 'zuri', 'lena']), 0]]).map(([who, side]) => ({ who, side, tone: { lena: 'olive', asha: 'honey', mira: 'wheat', zuri: 'deep' }[who], glow: 1, hair: 'hair_bun', kohl: 1, lips: 0.9, home: [0, 0], wear: wearBust })),
  },

  // ------------------------------------------------------------------ the crew
  crew: {
    set: 0, tempo: 1, snap: 0.42, phrase: 8, takes: list('club1', 'club2', 'salsaM3', 'salsaF3', 'salsaF1', 'salsaM13', 'charleston', 'bharat15', 'bharat14', 'salsaM8'), gaze: 0.5, smile: 0.3, joy: 0.3, travel: 0.5, shapes: [['soft', 'soft'], ['fist', 'soft'], ['splay', 'splay'], ['kartari', 'soft'], ['shikhara', 'soft']], handEvery: 4,
    layers: { hips: (sig, f, e) => { const b = sig.beat - (f.lag || 0); return { y: -0.045 * e * (0.5 + 0.5 * Math.cos(TAU * b)), roll: 0.07 * e * S(PI * b), chest: [0.09 * e * Math.cos(TAU * b), 0, 0] }; }, shrug: (sig, f, s, e) => 0.06 * e * S(TAU * sig.beat) },
    look: () => ({}), cast: (R) => [['zuri', 'deep', 'hair_afro'], ['arjun', 'honey', 'hair_short'], ['lena', 'fair', 'hair_bob'], ['leo', 'olive', 'hair_crop'], ['mira', 'wheat', 'hair_long']].slice(0, 3 + Math.floor(R() * 3)).map(([who, tone, hair], k, a) => ({ who, tone, hair, kit: k, size: 0.92, fit: who === 'arjun' || who === 'leo' ? 'fit_shirt' : undefined, fitC: who === 'leo' ? [0.03, 0.03, 0.036, 8] : [0.03, 0.05, 0.1, -1], shoe: who === 'arjun' || who === 'leo' ? 'shoe' : undefined, shoeTex: 'shoe.webp', shoeC: [0.02, 0.02, 0.02, 0.3], beard: who === 'arjun' ? 0.8 : 0.3, lips: who === 'arjun' || who === 'leo' ? 0.05 : 0.7, kohl: who === 'arjun' || who === 'leo' ? 0.05 : 0.85, home: [(k - (a.length - 1) / 2) * (3 / a.length), k % 2 ? -0.32 : 0.12], lag: 0, wear: wearCrew })),
  },
};

// -------------------------------------------------------------------- arms
const toChar = (r, p) => p;
/** Sticks that meet overhead or in front, exactly on the beat. */
function clash(sig, f, r, e, T) {
  const b = sig.beat, ph = b - Math.floor(b), near = Math.pow(Math.max(0, Math.cos(PI * Math.min(ph, 1 - ph) * 2)), 2), bar = Math.floor(b) % 4; r.solve(); void T; void e;
  const chest = r.X[r.i('spine01')], w = r.W[r.i('spine02')], up = bar === 3 ? 0.42 : bar === 1 ? 0.02 : 0.2, fwd = bar === 3 ? 0.12 : 0.36; for (const s of ['L', 'R']) { const sg = s === 'L' ? 1 : -1, open = 0.2 + 0.34 * (1 - near), g = V.add(chest, Q.rot(w, [sg * open * 0.62, up - 0.05 * (1 - near), fwd - 0.08 * (1 - near)])); r.reach(r.i(`upperarm01.${s}`), r.i(`lowerarm01.${s}`), r.i(`wrist.${s}`), toChar(r, g), Q.rot(w, [sg * 0.8, -0.7, -0.2]), 0.82); }
}
/** Serpent arms: a wave that leaves one hand, crosses the shoulders and arrives in the other. */
function snake(sig, f, r) {
  const b = (sig.beat - (f.lag || 0)) * 0.25, on = 0.72; r.solve(); const chest = r.X[r.i('spine01')], w = r.W[r.i('spine02')], lift = 0.5 + 0.5 * S(TAU * b * 0.25);
  for (const s of ['L', 'R']) { const sg = s === 'L' ? 1 : -1, p = TAU * b + (s === 'L' ? 0 : PI), y = 0.05 + 0.16 * S(p) + 0.34 * lift, g = V.add(chest, Q.rot(w, [sg * (0.46 - 0.24 * lift), y, 0.14 + 0.08 * Math.cos(p)])); r.reach(r.i(`upperarm01.${s}`), r.i(`lowerarm01.${s}`), r.i(`wrist.${s}`), g, Q.rot(w, [sg * 0.7, -0.5 + 0.9 * S(p - 1), -0.4]), on); const k = r.i(`wrist.${s}`); r.turn(`wrist.${s}`, Q.axis(V.unit(V.sub(r.J[r.i('finger5-1.' + s)], r.J[r.i('finger2-1.' + s)])), 0.5 * S(p - 1.6))); r.under(k); }
}
/** Flamenco arms: held round above the head or low at the hip, turning over on the bar. */
function braceo(sig, f, r) {
  const b = sig.beat * 0.125, u = b - Math.floor(b), k = Math.floor(b) % 4, high = [1, 0, 1, 0], low = [1, 1, 0, 0], ease = smoothstep(0, 0.35, u); r.solve(); const chest = r.X[r.i('spine01')], w = r.W[r.i('spine02')];
  for (const s of ['L', 'R']) { const T = s === 'L' ? high : low, a = T[(k + 3) % 4], c = T[k], h = a + (c - a) * ease, sg = s === 'L' ? 1 : -1, sway = 0.04 * S(TAU * sig.beat * 0.25), hi = [sg * 0.13 + sway, 0.56, 0.12], lo = [sg * 0.27, -0.3, 0.2], mid = [sg * 0.5, 0.12, 0.26], q = h < 0.5 ? V.lerp(lo, mid, h * 2) : V.lerp(mid, hi, h * 2 - 1); r.reach(r.i(`upperarm01.${s}`), r.i(`lowerarm01.${s}`), r.i(`wrist.${s}`), V.add(chest, Q.rot(w, q)), Q.rot(w, [sg * 1, 0.1, -0.25]), 0.85); }
}

// -------------------------------------------------------------------- wardrobes
function wearTemple(t, J, { base, hairs, braid, look, scale }) {
  const [a, b] = look.silk; J.necklace({ y: 1.03, drop: 0.018, width: 2.4, n: 40, r: 0.004, kinds: [0, 0, 1] }).necklace({ y: 0.99, drop: 0.075, width: 1.7, n: 40, r: 0.0055, kinds: [0], pend: { every: 3, s: 0.011, kind: 0 } }).necklace({ y: 0.98, drop: 0.16, width: 1.35, n: 44, r: 0.005, kinds: [0, 0, 1, 0, 0, 4], pend: { every: 21, s: 0.024, shape: 'coin' } });
  J.belt({ y: 0.33, rows: 4, r: 0.0065, kinds: [0, 0, 0, 1] }).bangles({ n: 9, from: 0.72, step: 0.02, kinds: [0, 0, 1, 0, 0, 4] }).armlet({ at: 0.5 }).ghungroo({ rows: 5, n: 16 }).jhumka({ base, size: 1.25 }).tikka({}).nath().bindi(); J.gajra({ bun: [0, braid[0][1] + 0.03, braid[0][2] + 0.012] }).braid({ rest: braid, base: hairs });
  return { outfit: { ...cut.choli(0.6, 0.36, 0.86, 0.87), ...cut.tights(0.96, 0.33, 0.012), fab: slots(cloth('brocade', a, b, { size: 26, work: 0.9, rough: 0.5 }), cloth('brocade', a, b, { size: 17, work: 1, rough: 0.5 })) },
    cloths: [skirt(t, { waist: 0.31, drop: 0.5, hem: 2.1, pleats: 34, depth: 0.017, sharp: 0.55, scale, rows: 11, border: 1.4, gather: 1.6 })] };
}
function wearKathak(t, J, { base, hairs, braid, look, scale }) {
  const [a, b] = look.silk; J.necklace({ y: 1.02, drop: 0.03, width: 2.1, n: 40, r: 0.0045, kinds: [0, 2] }).necklace({ y: 0.985, drop: 0.12, width: 1.4, n: 40, r: 0.004, kinds: [2, 2, 0], pend: { every: 39, s: 0.02, shape: 'coin' } }).bangles({ n: 6, from: 0.78, kinds: [0, 3] }).ghungroo({ rows: 6, n: 17 }).jhumka({ base }).tikka({ band: false }).bindi().braid({ rest: braid, base: hairs, flowers: true }); J.belt({ y: 0.5, rows: 2, r: 0.005, kinds: [0, 2] });
  return { outfit: { top: [0.46, 0.88, 0.94, 0.93], topB: [0.12, 2.2, 0.004, 0], topC: [0, 0, 0, 0], ...cut.tights(1.0, 0.5, 0.003), fab: slots(cloth('brocade', a, b, { size: 22, work: 0.8, rough: 0.5 }), cloth('brocade', a, b, { size: 11, work: 1.2, sheen: 0.6, rough: 0.46 }), cloth('sheer', b, a, { size: 16, work: 1, rough: 0.34 })) },
    cloths: [skirt(t, { waist: 0.48, drop: 0.92, hem: 5.4, cols: 56, rows: 15, pleats: 40, depth: 0.018, sharp: 0.8, scale, border: 1.6, curve: 1.05, gather: 1.25, air: 0.3 }), ...drape(t, { scale, side: 1, waist: true, long: 0.9, sheer: 0.42 })] };
}
function wearGarba(t, J, { base, hairs, braid, scale, k }) {
  const [a, b] = STYLES.garba.cast()[k].silk; J.necklace({ y: 1.02, drop: 0.03, width: 2.2, n: 40, r: 0.0055, kinds: [3, 3, 1] }).necklace({ y: 0.98, drop: 0.13, width: 1.5, n: 40, r: 0.006, kinds: [3], pend: { every: 3, s: 0.012, kind: 3, shape: 'coin' } }).bangles({ n: 14, from: 0.6, step: 0.021, kinds: [2, 1, 2, 5], thick: 1.2 }).armlet({ kinds: [3, 1] }).anklet({ kind: 3 }).jhumka({ base, size: 1.3, kind: 3 }).tikka({ kind: 3, band: false }).bindi().stick({ kind: 0 }).belt({ y: 0.34, rows: 2, kinds: [3], hang: 2 }); if (braid) J.gajra({ bun: [0, braid[0][1] + 0.03, braid[0][2] + 0.012] }).braid({ rest: braid, base: hairs });
  return { outfit: { ...cut.choli(0.605, 0.42, 0.85, 0.8), ...cut.tights(0.5, 0.33, 0.003), fab: slots(cloth('mirror', b, a, { size: 34, work: 0.7 }), cloth('mirror', a, b, { size: 15, work: 1.4 }), cloth('mirror', b, a, { size: 16, work: 1, rough: 0.4 })) },
    cloths: [skirt(t, { waist: 0.32, drop: 0.8, hem: 5, cols: 56, rows: 14, pleats: 36, depth: 0.02, sharp: 0.75, scale, border: 1.8, gather: 1.5, air: 0.32 }), ...drape(t, { scale, side: -1, waist: true, long: 0.7, sheer: 0.2, wide: 0.4 })] };
}
function wearBhangra(t, J, { scale, k }) {
  const [a, b] = STYLES.bhangra.cast()[k].silk; J.turban({}); J.necklace({ y: 0.97, drop: 0.14, width: 1.3, n: 36, r: 0.006, kinds: [0], pend: { every: 35, s: 0.026, shape: 'coin' } }).ghungroo({ rows: 2, n: 14 }).bangles({ n: 1, from: 0.86, kinds: [3], thick: 2.2 });
  return { outfit: { fab: slots(cloth('silk', a, C.gold, { rough: 0.6, work: 0.5, size: 20 }), cloth('brocade', b, C.gold, { size: 12, work: 1.3, rough: 0.55 }), cloth('brocade', b, C.gold, { rough: 0.6, size: 9 })) },
    cloths: [skirt(t, { waist: 0.27, drop: 0.36, hem: 2, slot: 0, rows: 9, pleats: 10, depth: 0.008, scale, off: 0.055, pad: 0.026, border: 1.2, gather: 1.15 }), skirt(t, { waist: 0.24, drop: 0.9, hem: 2.5, rows: 13, pleats: 22, depth: 0.014, scale, border: 1.6, off: 0.045, gather: 1.3 })] };
}
function wearFilmi(t, J, { base, scale, look, k }) {
  const [a, b] = k ? [C.midnight, look.silk[0]] : look.silk; J.necklace({ y: 1.02, drop: 0.045, width: 2.1, n: 42, r: 0.005, kinds: [3, 1, 3] }).bangles({ n: 7, from: 0.76, kinds: [0, 1] }).jhumka({ base, size: 1.15 }).bindi(); if (!k) J.tikka({ band: false }).belt({ y: 0.32, rows: 2, r: 0.005, kinds: [0, 1], hang: 1 }); J.anklet({});
  return { outfit: { ...cut.choli(0.6, 0.12, 0.83, 0.78), ...cut.tights(0.45, 0.32, 0.003), fab: slots(cloth('sequin', a, b, { size: 16, work: 0.6 }), cloth(k ? 'silk' : 'brocade', a, b, { size: 13, work: 1.4, rough: 0.3 }), cloth('sheer', b, a, { size: 18, work: 1, rough: 0.28 })) },
    cloths: [skirt(t, { waist: 0.3, drop: 0.86, hem: k ? 3.4 : 5, cols: k ? 44 : 56, rows: 13, pleats: 34, depth: 0.017, scale, border: 1.6, gather: 1.35 }), ...drape(t, { scale, side: 1, waist: true, long: 0.95, sheer: 0.4 })] };
}
function wearTango(t, J, { base, scale, look }) {
  J.drop({ base, kind: 3, len: 6 }).bangles({ n: 2, from: 0.86, kinds: [3], both: false }).heel({ pitch: 0.62 }); const bun = t.ch.views['hair_bun.pos']; void bun; J.rose({ at: V.add(t.lobe('R'), [-0.012, 0.05, -0.045]) });
  return { outfit: { top: [0.24, 0.79, 0.52, -0.05], topB: [0.115, 1.7, 0.0035, 0], topC: [0, 0, 0, 0], ...cut.tights(0.3, 0.3, 0.003), botB: [1, t.J[t.ix['foot.L']][2] - 0.055, 0, 0], fab: slots(cloth('silk', look.dress, V.mul(look.dress, 1.8), { rough: 0.4, sheen: 0.6 }), cloth('silk', look.dress, V.mul(look.dress, 1.8), { rough: 0.4, sheen: 0.6 }), cloth('plain', C.black), cloth('leather', V.mul(look.dress, 0.8), C.black, { rough: 0.18 })) },
    cloths: [skirt(t, { waist: 0.27, drop: 0.78, hem: 3, cols: 50, rows: 14, pleats: 9, depth: 0.016, sharp: 1.2, scale, border: 0, slit: 0.75, gather: 1.16, curve: 1.15, volume: 0.3 })] };
}
function wearSlip(t, J, { base, scale, look }) {
  J.drop({ base, kind: 3, len: 7 }).necklace({ y: 0.99, drop: 0.085, width: 1.55, n: 60, r: 0.0016, kinds: [3], pend: { every: 59, s: 0.008 } }).bangles({ n: 1, from: 0.88, kinds: [3], both: false });
  return { outfit: { top: [0.26, 0.76, 0.55, -0.06], topB: [0.105, 1.6, 0.004, 0], topC: [0, 0, 0, 0], ...cut.tights(0.3, 0.28, 0.003), fab: slots(cloth('silk', look.silk, V.mul(look.silk, 1.7), { rough: 0.38, sheen: 0.7 }), cloth('silk', look.silk, V.mul(look.silk, 1.7), { rough: 0.38, sheen: 0.7 })) },
    cloths: [skirt(t, { waist: 0.29, drop: 0.74, hem: 2, cols: 48, rows: 14, pleats: 7, depth: 0.01, sharp: 1.3, scale, border: 0, slit: -0.8, gather: 1.16, curve: 1, volume: 0.2 })] };
}
function wearOasis(t, J, { base, scale, look }) {
  const [a, b] = look.silk; J.necklace({ y: 1.0, drop: 0.07, width: 1.9, n: 40, r: 0.0045, kinds: [0], pend: { every: 2, s: 0.011, shape: 'coin' } }).belt({ y: 0.26, rows: 2, r: 0.006, kinds: [0], hang: 3, coin: true }).bangles({ n: 5, from: 0.78, kinds: [0, 1] }).armlet({}).anklet({}).jhumka({ base, size: 1.1 }).tikka({ band: true });
  return { outfit: { top: [0.605, 0.83, 0.74, 0.02], topB: [0.115, 1.7, 0.005, 0], topC: [0, 0, 0, 0], ...cut.tights(0.34, 0.26, 0.004), fab: slots(cloth('sequin', a, b, { size: 17, work: 0.6 }), cloth('sequin', a, b, { size: 15 }), cloth('sheer', a, b, { size: 10, work: 1.1, rough: 0.25 })) },
    cloths: [skirt(t, { waist: 0.24, drop: 0.84, hem: 4.2, cols: 56, rows: 14, pleats: 24, depth: 0.018, slot: 2, sheer: 0.42, scale, border: 1.3, slit: 0.6, gather: 1.3, weight: 0.8 })] };
}
function wearStrut(t, J, { base, scale, look, k }) {
  const g = k === 1 ? C.silver : look.gloss; if (k === 1) J.hoops({ base, r: 0.03, kind: 3 }); J.heel({ pitch: 0.62 }); const fz = t.J[t.ix['foot.L']][2] - 0.055;
  if (k === 0) return { outfit: { top: [0.2, 0.86, 0.98, 0.95], topB: [0.07, 1.4, 0.004, 0], ...cut.tights(1.02, 0.34, 0.003), botB: [2, 0.62, 0, 0], fab: slots(cloth('leather', g, g, { rough: 0.2 }), cloth('leather', g, g, { rough: 0.2 }), cloth('plain', g), cloth('leather', C.black, C.black, { rough: 0.12 })) }, cloths: [skirt(t, { waist: 0.36, drop: 1.0, hem: 2.6, cols: 48, rows: 15, pleats: 8, depth: 0.014, slot: 0, scale, border: 0, slit: 0, gather: 1.1, off: 0.022, pad: 0.03 })] };
  if (k === 1) return { outfit: { top: [0.2, 0.8, 0.5, -0.05], topB: [0.12, 1.8, 0.004, 0], topC: [0, 0.06, 0, 0], ...cut.tights(0.34, 0.33, 0.004), botB: [2, 0.42, 0, 0], fab: slots(cloth('sequin', g, C.gold, { size: 18 }), cloth('sequin', g, C.gold, { size: 18 }), cloth('plain', g), cloth('leather', C.silver, C.silver, { rough: 0.16, metal: 0.8 })) }, cloths: [] };
  return { outfit: { top: [0.6, 0.98, 1.0, 0.9], topB: [0.06, 1.5, 0.004, 0], ...cut.tights(1.02, 0.42, 0.004), botB: [1, fz, 0, 0], fab: slots(cloth('velvet', g, g), cloth('leather', C.wine, g, { rough: 0.24 }), cloth('plain', g), cloth('leather', C.black, C.black, { rough: 0.12 })) }, cloths: [] };
}
function wearDuende(t, J, { base, scale, look }) {
  const [a, b] = look.silk; J.hoops({ base, r: 0.026 }).rose({ at: V.add(t.lobe('L'), [0.002, 0.055, -0.045]), n: 2 }).heel({ pitch: 0.35 }).bangles({ n: 2, from: 0.86, kinds: [0] });
  const L = { scale, border: 0, sharp: 0.9 }; return { outfit: { top: [0.2, 0.83, 0.72, 0.36], topB: [0.12, 1.8, 0.004, 0], topC: [0, 0, 0, 0], ...cut.tights(0.6, 0.32, 0.003), botB: [1, t.J[t.ix['foot.L']][2] - 0.055, 0, 0], fab: slots(cloth('velvet', a, b), cloth('silk', a, b, { rough: 0.38 }), cloth('silk', b, a, { rough: 0.4 }), cloth('leather', C.black, C.black, { rough: 0.15 })) },
    cloths: (() => { const m = skirt(t, { ...L, waist: 0.22, drop: 0.86, hem: 4.4, cols: 56, rows: 15, pleats: 20, depth: 0.012, gather: 1.08, curve: 2 }); return [m, flounce(m, 6, { scale, slot: 2, drop: 0.27, hem: 3.6 }), flounce(m, 9, { scale, slot: 1, drop: 0.27, hem: 4.6 }), flounce(m, 12, { scale, slot: 2, drop: 0.26, hem: 5.6 })]; })() };
}
function wearSilk(t, J, { scale, look }) {
  void J; const a = look.silk, c = (k, s) => cloth(k, a, V.mul(a, 1.5), s); return { outfit: { top: [0.2, 0.85, 0.6, -0.04], topB: [0.12, 2, 0.0035, 0], topC: [0, 0, 0, 0], ...cut.tights(0.34, 0.33, 0.003), fab: slots(c('velvet', { rough: 0.7, sheen: 0.8 }), c('velvet', { rough: 0.7, sheen: 0.8 }), c('sheer', { rough: 0.32, sheen: 0.8 })) },
    cloths: [skirt(t, { waist: 0.3, drop: 0.82, hem: 4.4, cols: 54, rows: 15, pleats: 14, depth: 0.016, slot: 2, sheer: 0.4, scale, border: 0, slit: 0.9, gather: 1.25, weight: 0.55, air: 0.6 }), held(t, 'L', { scale }), held(t, 'R', { scale })] };
}
function wearFringe(t, J, { base, scale, look, k }) {
  const g = look.glitter, m = [C.gold, C.silver, C.rose][k]; J.drop({ base, kind: k === 1 ? 3 : 0, len: 8 }).bangles({ n: 4, from: 0.8, kinds: [k === 1 ? 3 : 0] }).heel({ pitch: 0.55 }); const fr = (waist, drop, o) => skirt(t, { waist, drop, hem: 1.5, cols: 52, rows: 8, pleats: 0, depth: 0, slot: 2, scale, border: 0, fringe: 150, gather: 1.12, off: o, weight: 1.2, stiff: 0.02, volume: 0, fine: [260, 24] });
  return { outfit: { top: [0.16, 0.82, 0.62, -0.03], topB: [0.12, 1.9, 0.004, 0], topC: [k === 1 ? 1.1 : 0, 0, 0, 0], ...cut.tights(0.3, 0.33, 0.004), botB: k === 2 ? [2, 0.52, 0, 0] : [1, t.J[t.ix['foot.L']][2] - 0.055, 0, 0], fab: slots(cloth('sequin', g, m, { size: 17 }), cloth('sequin', V.mul(g, 0.8), m, { size: 17 }), cloth('silk', V.mul(g, 0.9), m, { rough: 0.28, metal: 0.6 }), cloth('leather', m, m, { rough: 0.2, metal: 0.5 })) }, cloths: [fr(0.3, 0.24, 0.01), fr(0.14, 0.26, 0.016), fr(0.62, 0.2, 0.012)] };
}
function wearColossus(t, J, { scale, look }) {
  void J; const a = look.silk; return { outfit: { top: [0.2, 0.84, 0.7, -0.02], topB: [0.12, 1.9, 0.004, 0], topC: [0.9, 0, 0, 0], ...cut.tights(0.6, 0.33, 0.004), fab: slots(cloth('silk', a, V.mul(a, 1.6), { rough: 0.42, sheen: 0.7 }), cloth('silk', a, V.mul(a, 1.6), { rough: 0.42 }), cloth('silk', a, V.mul(a, 1.6), { rough: 0.36, sheen: 0.7 })) },
    cloths: [skirt(t, { waist: 0.33, drop: 0.95, hem: 3.8, cols: 56, rows: 15, pleats: 16, depth: 0.017, slot: 2, scale, border: 0, gather: 1.25, air: 0.5, pad: 0.02 }), ...drape(t, { scale, side: 1, waist: true, long: 1.5, sheer: 0, border: 0, wide: 0.5 })] };
}
function wearBust(t, J, { look }) { void t; void look; void J; return { outfit: { top: [0.3, 0.93, 1.0, 0.95], topB: [0.1, 1.7, 0.004, 0], topC: [0, 0, 0, 0], ...cut.tights(1, 0.35), fab: slots(cloth('velvet', C.black, C.midnight), cloth('plain', C.black)) } }; }
function wearCrew(t, J, { base, scale, k }) {
  if (k === 1 || k === 3) return { outfit: { fab: slots() } }; const fz = t.J[t.ix['foot.L']][2] - 0.055; void fz;
  if (k === 0) { J.hoops({ base, r: 0.03 }).bangles({ n: 5, from: 0.76, kinds: [0] }); return { outfit: { ...cut.choli(0.6, -0.04, 0.9, 0.7), ...cut.tights(0.98, 0.42, 0.006), botB: [2, 0.86, 0, 0], fab: slots(cloth('sequin', C.gold, C.saffron, { size: 18 }), cloth('leather', C.black, C.black, { rough: 0.3 }), cloth('plain', C.black), cloth('leather', C.ivory, C.ivory, { rough: 0.35 })) } }; }
  if (k === 2) return { outfit: { top: [0.24, 0.94, 0.98, 0.5], topB: [0.1, 2, 0.012, 0], ...cut.tights(0.36, 0.3, 0.006), botB: [2, 0.6, 0, 0], fab: slots(cloth('stripe', C.ivory, C.crimson, { size: 28 }), cloth('leather', C.wine, C.wine, { rough: 0.28 }), cloth('plain', C.black), cloth('leather', C.black, C.black, { rough: 0.2 })) }, cloths: [skirt(t, { waist: 0.32, drop: 0.34, hem: 1.8, rows: 8, pleats: 24, depth: 0.012, scale, border: 0, gather: 1.3 })] };
  J.necklace({ y: 0.99, drop: 0.1, width: 1.5, n: 50, r: 0.002, kinds: [0], pend: { every: 49, s: 0.01, shape: 'coin' } }); return { outfit: { ...cut.choli(0.58, 0.05, 0.86, 0.9), ...cut.tights(1.0, 0.36, 0.009), botB: [2, 0.93, 0, 0], fab: slots(cloth('velvet', C.violet, C.magenta), cloth('silk', C.teal, C.violet, { rough: 0.35 }), cloth('plain', C.black), cloth('leather', C.black, C.black, { rough: 0.25 })) } };
}
void clamp;
