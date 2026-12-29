// The late show: pole, air, feathers, fire. Everyone is an adult, everyone is dressed for
// the stage, and nobody takes anything off.

import { TAU } from '../core/math.js';
import { drops } from './drop.js';
import { C, PI, S, between, cut, list, pick } from './kit.js';
import { Q, V } from './rig.js';
import { CHAIR_ACT, FAN_ACT, HOOP_ACT, LINE_ACT, POLE_ACT, RING, SILKS, SILK_ACT } from './routines.js';
import { cloth, skirt, slots } from './wardrobe.js';

const pump = (t) => [1, t.J[t.ix['foot.L']][2] - 0.055, 0, 0], boots = (from) => [2, from, 0, 0];
const WHO = [['lena', 'olive'], ['zuri', 'deep'], ['mira', 'wheat'], ['asha', 'honey']], AUBURN = [0.1, 0.04, 0.016, 1], BLONDE = [0.3, 0.17, 0.07, 1];
const MANE = { lena: 'waves', zuri: 'curls', mira: 'sleek', asha: 'waves' };
const PAIRS = [[C.crimson, C.black], [C.violet, C.gold], [C.teal, C.silver], [C.magenta, C.gold], [C.black, C.silver], [C.wine, C.gold]];
const face = { dangle: true, kohl: 1, lips: 1, lip: [0.42, 0.008, 0.03], glow: 1 };
/** Slow hips for whoever has both feet on the floor. */
const sway = (a = 1) => (sig, f, e) => { const b = sig.beat - (f.lag || 0); return { roll: 0.13 * a * S(PI * b * 0.5), x: 0.038 * a * S(PI * b * 0.5), yaw: 0.09 * a * S(PI * b * 0.25), pitch: 0.05 * a * S(PI * b * 0.5 + 1), chest: [0.08 * a * S(PI * b * 0.5 - 0.7), 0, 0], y: -0.012 * e - 0.03 * e * (0.5 + 0.5 * Math.cos(TAU * b)) * (sig.state === 'break' ? 0.4 : 1) }; };
/** Hips that hit: out on the beat, round on the bar. */
const snapHips = (a = 1) => (sig, f, e) => { const b = sig.beat - (f.lag || 0), h = Math.pow(0.5 + 0.5 * Math.cos(TAU * b), 2.2), s = Math.round(b) % 2 ? 1 : -1, roll = between(b, 12, 16) ? S(PI * b) : 0; return { roll: a * (0.12 * s * h * e + 0.05 * roll), x: a * (0.035 * s * h + 0.02 * roll), yaw: 0.1 * a * S(PI * b * 0.5), pitch: 0.07 * a * roll, y: -0.02 * e * h, chest: [0.1 * a * S(PI * b * 0.5), 0, 0] }; };

export const LATE = {
  chrome: { // one pole, one lamp, one very strong woman
    set: 15, takes: [], act: POLE_ACT, scale: 0.78, reach: 2.7, tempo: 1, phrase: 8, gaze: 0.75, smile: 0.25, lids: 0.18, wind: 0.2, haze: 0.55, ripple: 0.3, layers: { hips: sway(1) },
    look: (R) => ({ kit: Math.floor(R() * 4), silk: pick(R, [C.crimson, C.black, C.violet, C.gold, C.teal]) }),
    cast: (R, L) => { const [who, tone] = pick(R, WHO); return [{ ...face, who, tone, silk: [L.silk], heels: 0.55, hair: 'hair_long', cut: pick(R, [MANE[who], 'pony']), hairC: who === 'lena' ? AUBURN : undefined, home: [0, 0], wear: wearPole }]; },
  },
  twins: { // two poles, one routine, mirrored to the finger
    set: 15, takes: [], act: POLE_ACT, scale: 0.72, reach: 2.7, tempo: 1, phrase: 8, unison: true, gaze: 0.75, smile: 0.25, lids: 0.18, wind: 0.2, haze: 0.55, ripple: 0.3, layers: { hips: sway(1) },
    look: (R) => ({ kit: Math.floor(R() * 4), silk: pick(R, [C.crimson, C.black, C.violet, C.teal, C.magenta]) }),
    cast: (R, L) => { const p = pick(R, [[0, 1], [2, 3], [1, 2]]); return p.map((i, k) => ({ ...face, who: WHO[i][0], tone: WHO[i][1], silk: [L.silk], heels: 0.55, hair: 'hair_long', cut: MANE[WHO[i][0]], hairC: WHO[i][0] === 'lena' ? AUBURN : undefined, flip: k === 1, home: [k ? 0.98 : -0.98, 0], lag: 0, wear: wearPole })); },
  },
  halo: { // a ring of light that flies
    set: 16, takes: [], act: HOOP_ACT, scale: 0.8, reach: 2.2, tempo: 1, phrase: 8, gaze: 0.5, smile: 0.2, lids: 0.2, wind: 0.4, haze: 0.45, ripple: 0.4,
    look: (R) => ({ silk: pick(R, [C.black, C.violet, C.midnight, C.crimson, C.teal]) }),
    cast: (R, L) => { const [who, tone] = pick(R, WHO); return [{ ...face, who, tone, silk: [L.silk], hair: 'hair_long', cut: MANE[who], hairC: who === 'lena' ? BLONDE : undefined, flip: R() < 0.5, home: [0, 0], wear: wearHalo }]; },
  },
  aerial: { // two lengths of silk under the big top
    set: 23, takes: [], act: SILK_ACT, scale: 0.78, reach: 3.4, tempo: 1, phrase: 8, gaze: 0.45, smile: 0.25, lids: 0.18, wind: 0.5, ripple: 0.4,
    look: (R) => ({ silk: pick(R, [[C.crimson, C.gold], [C.magenta, C.gold], [C.violet, C.silver], [C.ivory, C.gold], [C.teal, C.gold]]) }),
    cast: (R, L) => { const [who, tone] = pick(R, WHO); return [{ ...face, who, tone, silk: L.silk, hair: who === 'zuri' ? 'hair_afro' : 'hair_long', cut: who === 'zuri' ? undefined : 'pony', flip: R() < 0.5, home: [0, 0], wear: wearAerial }]; },
  },
  plumes: { // burlesque, the old way: two fans, a corset, all the time in the world
    set: 17, takes: [], act: FAN_ACT, feathers: true, scale: 0.77, reach: 1.8, tempo: 1, phrase: 8, gaze: 0.85, smile: 0.55, joy: 0.1, lids: 0.2, wind: 0.2, layers: { hips: sway(1.3), shrug: (sig, f, s, e) => 0.1 * e * Math.max(0, S(PI * sig.beat + (s === 'L' ? 0 : PI))) }, petals: 'rose',
    look: (R) => ({ silk: pick(R, [[C.crimson, C.ivory], [C.black, C.crimson], [C.ivory, C.rose], [C.teal, C.gold], [C.violet, C.rose]]) }),
    cast: (R, L) => { const [who, tone] = pick(R, WHO); return [{ ...face, who, tone, silk: L.silk, heels: 0.55, hair: who === 'zuri' ? 'hair_afro' : who === 'lena' ? 'hair_bob' : 'hair_bun', hairC: who === 'lena' ? AUBURN : undefined, home: [0, 0.08], wear: wearPlumes }]; },
  },
  revue: { // the kick line
    set: 21, takes: [], act: LINE_ACT, feathers: true, scale: 0.86, reach: 1.7, unison: true, tempo: 1, phrase: 8, gaze: 0.9, smile: 0.95, joy: 0.2, lids: 0.08, layers: { hips: sway(0.8) }, petals: 'confetti',
    look: (R) => ({ silk: pick(R, [[C.crimson, C.ivory], [C.silver, C.magenta], [C.gold, C.crimson], [C.teal, C.gold], [C.violet, C.ivory]]) }),
    cast: (R, L) => ['mira', 'lena', 'asha', 'zuri', 'lena'].map((who, k) => ({ ...face, who, tone: ['wheat', 'fair', 'honey', 'deep', 'olive'][k], silk: L.silk, heels: 0.5, hair: 'hair_bun', hairC: k === 1 ? BLONDE : undefined, home: [(k - 2) * 0.62, 0.05], lag: 0, wear: wearRevue })),
  },
  cabaret: { // a chair, a top hat, a window with the blinds down
    set: 22, takes: [], act: CHAIR_ACT, scale: 0.88, tempo: 1, phrase: 8, gaze: 0.85, smile: 0.2, lids: 0.22, layers: { hips: sway(1.6) },
    look: (R) => ({ silk: pick(R, [[C.black, C.crimson], [C.wine, C.black], [C.black, C.gold], [C.midnight, C.silver]]) }),
    cast: (R, L) => { const [who, tone] = pick(R, WHO); return [{ ...face, who, tone, silk: L.silk, heels: 0.55, hair: who === 'lena' ? 'hair_bob' : 'hair_bun', hairC: who === 'lena' ? AUBURN : undefined, home: [0, 0], wear: wearCabaret }]; },
  },
  heels: { // choreography with sharp corners
    set: 18, scale: 0.9, tempo: 1, snap: 0.5, phrase: 8, takes: list('club1', 'club2', 'salsaF1', 'salsaF3', 'salsaF8', 'salsaF13', 'lambada', 'bharat14', 'bharat12'), unison: true, travel: 0.5, gaze: 0.85, smile: 0.12, lids: 0.2, wind: 0.3, shapes: [['soft', 'soft'], ['splay', 'soft'], ['ballet', 'ballet'], ['fist', 'fist']], handEvery: 4, melt: 1.25,
    layers: { hips: snapHips(1.25), shrug: (sig, f, s, e) => 0.12 * e * S(TAU * sig.beat * 0.5) },
    look: (R) => ({ silk: pick(R, [[C.black, C.silver], [C.crimson, C.black], [C.violet, C.silver], [C.magenta, C.black]]) }),
    cast: (R, L) => ['zuri', 'lena', 'mira', 'asha'].slice(0, R() < 0.3 ? 3 : 4).map((who, k, a) => ({ ...face, who, tone: ['deep', 'olive', 'wheat', 'honey'][k], silk: L.silk, kit: k, size: k ? 0.93 : 1, heels: 0.55, hair: 'hair_long', cut: ['curls', 'pony', 'sleek', 'pony'][k], hairC: k === 1 ? BLONDE : undefined, home: a.length === 3 ? [[0, 0.28], [-0.95, -0.2], [0.95, -0.2]][k] : [[-0.42, 0.25], [0.42, 0.25], [-1.22, -0.25], [1.22, -0.25]][k], lag: 0, wear: wearHeels })),
  },
  fuego: { // fire on chains, on a beach, at the end of the night
    set: 19, tempo: 0.8, snap: 0.25, phrase: 8, takes: list('lambada', 'bharat16', 'bharat9', 'salsaF5', 'modern12', 'bharat13'), travel: 0.5, gaze: 0.5, smile: 0.15, lids: 0.18, wind: 0.5, shapes: [['fist', 'fist']], handEvery: 16, melt: 1.8, petals: 'ember', fire: true, feathers: true,
    layers: { hips: (sig, f, e) => { const q = sway(1.4)(sig, f, e); return q; }, arms: (sig, f, r) => wheel(sig, f, r) }, props: (f, sig, dt, h, T) => poi(f, sig, dt, h, T),
    look: (R) => ({ silk: pick(R, [[C.crimson, C.gold], [C.black, C.gold], [C.saffron, C.gold], [C.wine, C.gold]]) }),
    cast: (R, L) => { const n = R() < 0.55 ? 1 : 3, o = R() < 0.5 ? 0 : 1; return Array.from({ length: n }, (_, k) => { const [who, tone] = WHO[(k + o * 2) % 4]; return { ...face, who, tone, silk: L.silk, hair: 'hair_long', home: n === 1 ? [0, 0.05] : [(k - 1) * 1.3, k === 1 ? 0.2 : -0.35], lag: n > 1 ? k * 0.5 : 0, alta: 0.4, wear: wearFire }; }); },
  },
  masque: { // gowns, gloves and gilded masks by candlelight
    set: 20, tempo: 0.6, snap: 0.2, phrase: 16, takes: list('adagio9', 'adagio12', 'modern2', 'salsaF5', 'bharat16', 'whirl', 'lambada'), travel: 0.55, gaze: 0.8, smile: 0.25, lids: 0.12, wind: 0.2, feathers: true, shapes: [['ballet', 'ballet'], ['soft', 'ballet']], handEvery: 8, melt: 2.4, ripple: 0.3,
    spins: (sig) => (between(sig.beat, 14, 16) ? (TAU * (sig.bpm || 128)) / 60 * 0.3 : 0), layers: { hips: sway(0.8) },
    look: (R) => ({ silk: pick(R, [[C.wine, C.gold], [C.black, C.gold], [C.midnight, C.silver], [C.emerald, C.gold]]) }),
    cast: (R, L) => { const n = R() < 0.4 ? 1 : 3; return Array.from({ length: n }, (_, k) => { const [who, tone] = WHO[[0, 1, 3][k]], silk = k === 1 ? [C.crimson, L.silk[1]] : L.silk; return { ...face, who, tone, silk, masked: true, heels: 0.5, hair: 'hair_bun', hairC: who === 'lena' ? AUBURN : undefined, home: n === 1 ? [0, 0.05] : [[0, 0.22], [-1.12, -0.3], [1.12, -0.3]][k], lag: k * 0.75, wear: wearMasque }; }); },
  },
};

// -------------------------------------------------------------------- fire
/** Hands that lead two weights on chains: small circles, sides, then overhead. */
function wheel(sig, f, r) {
  const b = Math.max(0, sig.beat - (f.lag || 0)), k = Math.floor(b / 8) % 3, u = Math.min(1, (b / 8 - Math.floor(b / 8)) * 5), e = u * u * (3 - 2 * u), G = [[0.4, 0.02, 0.28], [0.2, 0.5, 0.18], [0.52, 0.22, 0.1]], a = G[(k + 2) % 3], c = G[k]; r.solve(); const chest = r.X[r.i('spine01')], w = r.W[r.i('spine02')];
  for (const s of 'LR') { const sg = s === 'L' ? 1 : -1, p = TAU * b * 0.5 * sg, g = V.lerp(a, c, e), q = [sg * g[0] + 0.045 * S(p), g[1] + 0.045 * Math.cos(p), g[2]]; r.reach(r.i(`upperarm01.${s}`), r.i(`lowerarm01.${s}`), r.i(`wrist.${s}`), V.add(chest, Q.rot(w, q)), Q.rot(w, [sg * 0.8, -0.7, -0.3]), 0.85); }
}
const LINKS = 7;
/** Two flames on chains, and where they have just been. */
function poi(f, sig, dt, h, T) {
  void T; const r = f.r, L = 0.5, at0 = r.extra - r.n + 3, b = Math.max(0, sig.beat - (f.lag || 0)), k = Math.floor(b / 8) % 3; f.tail ||= { L: [], R: [] }; f.face_ = (f.face_ ?? 0) + ((k === 1 ? 1 : k === 2 ? 0.45 : 0) - (f.face_ ?? 0)) * Math.min(1, dt * 2.2);
  const wr = Q.rot(r.W[0], [0, 0, 1]), yaw = Math.atan2(wr[0], wr[2]); ['L', 'R'].forEach((s, n) => {
    const sg = n ? -1 : 1, hand = V.lerp(r.X[r.i(`wrist.${s}`)], r.X[r.i(`finger3-1.${s}`)], 0.9), th = PI * b * (sig.state === 'peak' || sig.state === 'drop' ? 1 : 0.5) * 1 + (n ? PI * (k === 2 ? 0 : 1) : 0), side = [0, Math.cos(th), S(th)], front = [S(th) * sg, Math.cos(th), 0.08], d = V.unit(Q.rot(Q.axis([0, 1, 0], yaw), V.lerp(side, front, f.face_))), ball = V.add(hand, V.mul(d, L));
    // the chain runs along its own bone; the ghosts of the flame remember stage positions
    h[at0 + n] = { w: Q.arc([0, -1, 0], d), x: hand, j: [0, 0, 0] }; const now = r.stage(ball), t = f.tail[s]; t.unshift({ p: now, at: sig.time }); while (t.length > 90) t.pop();
    for (let i = 0; i < LINKS; i++) { const want = sig.time - (i + 1) * 0.034; let q = t.find((x) => x.at <= want) || t[t.length - 1]; if (want < sig.time - 1 || !q) q = t[0]; h[at0 + 2 + n * LINKS + i] = { w: [0, 0, 0, 1], x: r.local(q.p), j: [0, 0, 0] }; }
    const D = (f.drag ||= new Float32Array(12)), o = t[Math.min(3, t.length - 1)]; for (let c = 0; c < 3; c++) D[(n + 1) * 3 + c] = (o.p[c] - now[c]) * 0.5;
  });
}

// -------------------------------------------------------------------- props that hang on nothing
/** The pole stands where she turns, so it turns with her. */
const pole = (J, base) => J.add('pole', [0, 0, 0], { s: [0.0215, 4.2, 0.0215], bone: base + 2, kind: 11 }).add('coin', [0, 0.004, 0], { s: [0.13, 0.05, 0.13], bone: base + 2, kind: 11 });
function chair(J, base) {
  const b = base + 2, w = { bone: b, kind: 16 }, rod = (x0, y0, z0, x1, y1, z1, r = 0.0125) => { const a = [x0, y0, z0], c = [x1, y1, z1], d = V.sub(c, a); J.add('rod', V.lerp(a, c, 0.5), { ...w, up: d, s: [r, V.len(d) / 2, r] }); };
  J.add('coin', [0, 0.465, 0], { ...w, s: [0.205, 0.15, 0.195] }).add('bent', [0, 0.452, 0], { ...w, s: [0.2, 0.2, 0.19] }).add('bent', [0, 0.215, 0], { ...w, s: [0.16, 0.12, 0.155] }).add('bent', [0, 0.72, -0.2], { ...w, up: [0, 0.06, 1], s: [0.185, 0.18, 0.27] }).add('bent', [0, 0.68, -0.198], { ...w, up: [0, 0.06, 1], s: [0.12, 0.12, 0.2] });
  for (const x of [-1, 1]) { rod(x * 0.145, 0.46, 0.13, x * 0.185, 0, 0.19); rod(x * 0.145, 0.46, -0.13, x * 0.175, 0, -0.23); }
}

// -------------------------------------------------------------------- wardrobes
const gloss = (c, r = 0.13) => cloth('leather', c, V.add(V.mul(c, 1.5), [0.03, 0.02, 0.03]), { rough: r }), silver = () => cloth('leather', C.silver, C.silver, { rough: 0.24, metal: 0.75 }), black = (r = 0.1) => cloth('leather', C.black, C.black, { rough: r });

const lace = (a, b = C.black) => cloth('lace', a, b, { rough: 0.3 }), crystal = (a) => cloth('crystal', V.mul(a, 0.55), C.silver, { size: 15 }), liquid = (a, b = V.add(V.mul(a, 1.7), [0.05, 0.04, 0.05])) => cloth('liquid', a, b, { rough: 0.24 }), spark = (a, b) => cloth('sequin', V.mul(a, 0.7), b, { size: 18 });
/** A square of chiffon knotted at one hip. */
const wrapped = (t, scale, o = {}) => skirt(t, { waist: 0.215, drop: 0.4, hem: 1.7, cols: 40, rows: 11, pleats: 9, depth: 0.011, slot: 2, sheer: 0.55, scale, border: 0, slit: 1.1, gather: 1.08, weight: 0.55, air: 0.75, volume: 0.15, wrap: 0.35, ...o });

/** Four ways to dress for the pole: laced, crystal, liquid metal, and lace with a chain. */
function wearPole(t, J, { base, look, k }) {
  const a = look.silk, kit = look.kit, m = a === C.black || a === C.teal ? 3 : 0; void k; pole(J, base);
  if (kit === 0) { J.drop({ base, kind: 3, len: 8 }).choker({ kind: 3 }).heel({ pitch: 0.55 }); return { outfit: cut.gloves({ ...cut.corset(0.33, 0.755, 0.7, 0.13), ...cut.tiny(0.19), botB: pump(t), hose: [2, 0.33, 0, 0], fab: slots(lace(a), liquid(V.mul(a, 0.8)), cloth('silk', C.black, V.mul(a, 0.5), { rough: 0.3 }), black()) }, 0.46) }; }
  if (kit === 1) { J.hoops({ base, r: 0.028, kind: 3 }).choker({ kind: 3, rows: 3 }).chain({ kind: 3 }).bows({ kind: 3 }).bangles({ n: 3, from: 0.84, kinds: [3] }).heel({ pitch: 0.55 }); return { outfit: { ...cut.bikini(1), ...cut.tiny(), botB: boots(0.5), fab: slots(crystal(a), crystal(a), cloth('plain', C.black), silver()) } }; }
  if (kit === 2) { J.drop({ base, kind: m, len: 7 }).chain({ kind: m, y: 0.45, drop: 0.09 }).bows({ kind: m }).heel({ pitch: 0.55 }); return { outfit: cut.gloves({ ...cut.bikini(2, 0.106), ...cut.tiny(), botB: boots(0.36), fab: slots(liquid(a), liquid(a), liquid(a), black()) }, 0.42) }; }
  J.hoops({ base, r: 0.03, kind: m }).choker({ kind: m, rows: 2 }).chain({ kind: m }).bows({ kind: m }).bangles({ n: 4, from: 0.82, kinds: [m] }).anklet({ kind: m }); return { outfit: { ...cut.bikini(1, 0.108), ...cut.tiny(0.165, 0.118), hose: [0, 0, 0, 0], fab: slots(spark(a, m ? C.silver : C.gold), spark(a, m ? C.silver : C.gold)) } };
}
function wearHalo(t, J, { base, look, R }) {
  const a = look.silk; J.add('hoop', [0, 0, 0], { up: [0, 0, 1], fwd: [0, 1, 0], s: RING, bone: base + 2, kind: 17 }).add('pole', [0, RING, 0], { s: [0.006, 4, 0.006], bone: base + 2, kind: 3 }).add('bead', [0, RING + 0.012, 0], { s: 0.022, bone: base + 2, kind: 3 });
  J.drop({ base, kind: 3, len: 8 }).bangles({ n: 3, from: 0.84, kinds: [3] }).anklet({ kind: 3 }).chain({ kind: 3, y: 0.43, drop: 0.07 }).bows({ kind: 3 }); const two = R() < 0.5;
  return { outfit: two ? { ...cut.bikini(1), ...cut.tiny(), hose: [0, 0, 0, 0], fab: slots(crystal(a), crystal(a)) } : { ...cut.bikini(2, 0.106), ...cut.tiny(0.18), hose: [1, 0.02, 0, 0], fab: slots(liquid(a), liquid(a)) } };
}
function wearAerial(t, J, { base, look, scale, R }) {
  const [a, b] = look.silk, m = b === C.silver ? 3 : 0; J.drop({ base, kind: m, len: 6 }).anklet({ kind: m }).bangles({ n: 2, from: 0.86, kinds: [m] }).chain({ kind: m, y: 0.42 }).bows({ kind: m }); const two = R() < 0.5;
  return { outfit: { ...cut.bikini(two ? 1 : 2, 0.11), ...cut.tiny(0.18), fab: slots(two ? spark(a, b) : crystal(a), two ? spark(a, b) : crystal(a), cloth('silk', a, V.mul(a, 1.6), { rough: 0.4, sheen: 0.8 })) }, cloths: drops(SILKS, scale) };
}
function wearPlumes(t, J, { base, look }) {
  const [a, b] = look.silk; J.drop({ base, kind: 2, len: 6 }).necklace({ y: 1.01, drop: 0.03, width: 2.2, n: 54, r: 0.0042, kinds: [2] }).necklace({ y: 1.0, drop: 0.06, width: 1.9, n: 54, r: 0.0042, kinds: [2] }).heel({ pitch: 0.55 }).fans({}); const L = t.lobe('L'); J.feathers({ at: V.add(L, [-0.004, 0.06, -0.03]), axis: [0.5, 0.9, -0.25], face: [0.8, -0.2, 0.55], n: 3, spread: 0.35, len: 0.2, bone: 'head', trail: 3 }); J.rose({ at: V.add(L, [0.002, 0.058, -0.02]), n: 1 });
  return { outfit: cut.gloves({ ...cut.corset(0.32, 0.755, 0.69, 0.15), ...cut.tiny(0.19), botB: pump(t), hose: [look.silk[0] === C.ivory ? 1 : 2, look.silk[0] === C.ivory ? 0.02 : 0.33, 0, 0], fab: slots(lace(a, b), cloth('silk', V.mul(a, 0.8), b, { rough: 0.32 }), cloth('silk', V.add(V.mul(b, 0.85), [0.02, 0.02, 0.02]), a, { rough: 0.34 }), black()) }, 0.44, 1) };
}
function wearRevue(t, J, { base, look }) {
  const [a, b] = look.silk, head = t.J[t.ix.head], e = t.J[t.ix['eye.L']]; J.drop({ base, kind: 3, len: 7 }).choker({ kind: 3, rows: 4 }).belt({ y: 0.235, rows: 3, r: 0.0055, kinds: [3, 3, 1], hang: 2 }).bangles({ n: 6, from: 0.78, kinds: [3] }).heel({ pitch: 0.5 });
  const top = [0, e[1] + 0.085, head[2] + 0.02]; J.feathers({ at: top, axis: [0, 1, -0.16], face: [0, 0.16, 1], n: 9, spread: 1.15, len: 0.4, bone: 'head', trail: 3 }); J.feathers({ at: V.add(top, [0, 0, -0.02]), axis: [0, 1, -0.3], face: [0, 0.3, 1], n: 8, spread: 0.95, len: 0.46, bone: 'head', trail: 3, kind: 13 });
  for (let i = 0; i < 17; i++) { const u = (i / 16) * 2 - 1, p = t.face(u * 0.058, e[1] + 0.052 - 0.014 * u * u); J.add('bead', V.add(p, [0, 0, 0.004]), { s: 0.0052, kind: 3 }); J.add('petal', V.add(p, [0, 0.018 + 0.012 * (1 - Math.abs(u)), 0.002]), { up: [u * 0.5, 1, -0.1], s: [0.006, 0.015 + 0.011 * (1 - Math.abs(u)), 0.004], kind: i % 2 ? 3 : 1 }); }
  const w = t.around(t.y(0.24), PI); J.feathers({ at: V.add(w.p, [0, 0, -0.01]), axis: [0, 0.75, -0.6], face: [0, 0.6, 0.75], n: 11, spread: 1.7, len: 0.5, bone: 'root', trail: 3 });
  const g = cloth('crystal', V.mul(a, 0.7), C.silver, { size: 16 }); return { outfit: cut.gloves({ ...cut.bikini(2, 0.112), ...cut.tiny(0.185, 0.108), botB: pump(t), hose: [1, 0.02, 0, 0], fab: slots(g, g, cloth('silk', b, a, { rough: 0.36 }), silver()) }, 0.5) };
}
function wearCabaret(t, J, { base, look }) {
  const [a, b] = look.silk; chair(J, base); J.tophat({}).drop({ base, kind: 3, len: 5 }).choker({ kind: 1, rows: 2 }).heel({ pitch: 0.55 });
  return { outfit: cut.gloves({ ...cut.corset(0.32, 0.755, 0.69, 0.15), ...cut.tiny(0.19), botB: pump(t), hose: [1, 0.02, 0, 0], fab: slots(lace(a, b), cloth('silk', V.mul(a, 0.9), b, { rough: 0.3 }), cloth('silk', C.black, V.mul(b, 0.4), { rough: 0.3 }), black()) }, 0.44) };
}
function wearHeels(t, J, { base, look, k }) {
  const [a, b] = look.silk, m = b === C.silver ? 3 : 7; J.heel({ pitch: 0.55 });
  if (k === 0) { J.hoops({ base, r: 0.03, kind: 3 }).choker({ kind: m }); return { outfit: { ...cut.corset(0.34), ...cut.tiny(0.19), hose: [1, 0.02, 0, 0], botB: boots(0.4), fab: slots(lace(a, b), liquid(a), cloth('plain', C.black), black()) } }; }
  if (k === 1) { J.drop({ base, kind: 3, len: 9 }).chain({ kind: 3 }).bows({ kind: 3 }); return { outfit: { ...cut.bikini(1), ...cut.tiny(), botB: boots(0.55), fab: slots(crystal(a), crystal(a), cloth('plain', C.black), silver()) } }; }
  if (k === 2) { J.hoops({ base, r: 0.026, kind: 3 }).bangles({ n: 4, from: 0.82, kinds: [3] }).chain({ kind: 3, y: 0.45, drop: 0.08 }).bows({ kind: 3 }); return { outfit: { ...cut.bikini(2, 0.106), ...cut.tiny(), hose: [1, 0.02, 0, 0], botB: boots(0.62), fab: slots(liquid(a), liquid(a), cloth('plain', C.black), black()) } }; }
  J.drop({ base, kind: 3, len: 7 }).choker({ kind: 3, rows: 3 }).chain({ kind: 3 }).bows({ kind: 3 }); return { outfit: cut.gloves({ ...cut.bikini(1, 0.11), ...cut.tiny(), botB: boots(0.34), fab: slots(spark(a, b), spark(a, b), gloss(a, 0.16), black()) }, 0.48) };
}
function wearFire(t, J, { base, look, scale }) {
  const [a, b] = look.silk; J.hoops({ base, r: 0.026 }).armlet({}).bangles({ n: 6, from: 0.76, kinds: [0] }).anklet({}).ghungroo({ rows: 2, n: 14 }).belt({ y: 0.25, rows: 2, r: 0.0055, kinds: [0], hang: 3, coin: true }).necklace({ y: 1.0, drop: 0.07, width: 1.9, n: 40, r: 0.0045, kinds: [0], pend: { every: 2, s: 0.012, shape: 'coin' } });
  for (let n = 0; n < 2; n++) { const c = base + 3 + n; for (let i = 0; i < 13; i++) J.add('ring', [0, -0.03 - i * 0.034, 0], { up: i % 2 ? [1, 0, 0] : [0, 0, 1], s: [0.0085, 0.011, 0.0115], bone: c, kind: 3 }); J.add('bead', [0, -0.5, 0], { s: 0.034, bone: c, kind: 7 }); J.add('flame', [0, -0.5, 0], { s: 0.125, bone: c, kind: 14, trail: n + 1, age: 0.2 }).add('flame', [0.02, -0.5, 0.015], { s: 0.095, bone: c, kind: 14, trail: n + 1, age: 0.6 }); for (let i = 0; i < LINKS; i++) J.add('flame', [0, 0, 0], { s: 0.1 * (1 - i / (LINKS + 1.5)), bone: base + 5 + n * LINKS + i, kind: 15, trail: n + 1, age: (i + 1) / LINKS }); }
  return { outfit: { ...cut.bikini(1, 0.112), ...cut.tiny(0.19), fab: slots(cloth('sequin', a, b, { size: 17 }), cloth('sequin', a, b, { size: 17 }), cloth('sheer', a, b, { size: 12, work: 1.1, rough: 0.3 })) }, cloths: [skirt(t, { waist: 0.24, drop: 0.72, hem: 2.6, cols: 48, rows: 13, pleats: 16, depth: 0.015, slot: 2, sheer: 0.36, scale, border: 1.3, slit: 0.7, gather: 1.2, weight: 0.8, wrap: 0.2 })] };
}
function wearMasque(t, J, { base, scale, look, k }) {
  const [a, b] = k === 1 ? [C.crimson, look.silk[1]] : look.silk, m = b === C.silver ? 3 : 0; J.drop({ base, kind: m, len: 9 }).necklace({ y: 1.0, drop: 0.05, width: 2.1, n: 46, r: 0.0046, kinds: [m, m, 1], pend: { every: 5, s: 0.012, kind: 1 } }).heel({ pitch: 0.5 }); const e = t.J[t.ix['eye.L']], p = [0.07, e[1] + 0.03, t.J[t.ix.head][2] + 0.07]; J.feathers({ at: p, axis: [0.45, 1, -0.35], face: [0.7, 0, 0.75], n: 5, spread: 0.5, len: 0.27, bone: 'head', trail: 3, kind: 13 }); J.add('coin', V.add(p, [0.004, 0, 0.012]), { up: [0.6, 0.1, 0.8], s: 0.014, kind: m }).add('bead', V.add(p, [0.01, 0.001, 0.02]), { s: 0.007, kind: 1 });
  const s = { rough: 0.36, sheen: 0.7, size: 11, work: 1.2 }; return { outfit: cut.gloves({ ...cut.corset(0.24, 0.76, 0.7, 0.14), ...cut.tights(0.3, 0.32, 0.003), botB: pump(t), hose: [2, 0.33, 0, 0], fab: slots(cloth('corset', a, b, { rough: 0.34 }), cloth('brocade', a, b, s), cloth('silk', C.black, V.mul(a, 0.6), { rough: 0.3 }), black()) }, 0.42), cloths: [skirt(t, { waist: 0.3, drop: 1.0, hem: 4.6, cols: 54, rows: 15, pleats: 30, depth: 0.02, sharp: 0.8, scale, border: 2, gather: 1.45, slit: 0.55, off: 0.012 })] };
}
