// The dancers. One scene per style; they share a renderer, a set designer and a wardrobe.

import { clamp, damp, rng } from '../core/math.js';
import { gather, image, pack } from '../people/load.js';
import { Troupe } from '../people/cast.js';
import { Company } from '../people/draw.js';
import { LIGHT } from '../people/glsl.js';
import { SETS, SETS_LATE } from '../people/stage.js';
import { STYLES } from '../people/styles.js';
import { lookAt, ortho } from '../people/view.js';

const WOMEN = ['asha', 'mira', 'lena', 'zuri'], ALWAYS = ['paint.webp', 'skin_f.webp', 'eyes.webp', 'brows.webp', 'lashes.webp', 'hair_bun.webp', 'hair_long.webp', 'hair_bob.webp', 'hair_afro.webp'];
const MEN = ['skin_m.webp', 'hair_short.webp', 'hair_crop.webp', 'fit_suit.webp', 'fit_shirt.webp', 'fit_shirt_n.webp', 'shoe.webp'];
const needs = (style) => { const men = { tango: ['leo'], bhangra: ['arjun', 'leo'], crew: ['arjun', 'leo'] }[style] || []; return { packs: ['rig', 'moves', ...(style === 'bhangra' ? [] : WOMEN), ...men], images: men.length ? [...ALWAYS, ...MEN] : ALWAYS }; };

/** Start the downloads; safe to call as often as you like. */
export const fetchPeople = (style) => { const n = needs(style); n.packs.forEach(pack); n.images.forEach(image); return !!gather(n.packs, n.images); };

const WARM = { 1: [1, 0.84, 0.66], 3: [1, 0.88, 0.76], 4: [1, 0.76, 0.52], 6: [1, 0.88, 0.76], 7: [1, 0.86, 0.72], 8: [1, 0.82, 0.62], 10: [1, 0.8, 0.6], 15: [1, 0.9, 0.84], 16: [0.86, 0.92, 1], 17: [1, 0.86, 0.7], 19: [1, 0.74, 0.5], 20: [1, 0.84, 0.64], 22: [1, 0.84, 0.66], 23: [1, 0.9, 0.78], 2: [0.8, 0.88, 1], 11: [0.8, 0.9, 1] };

/** Which sets have a back wall that can catch a shadow, and how well. Open skies cannot. */
const WALL = { 0: 0.4, 1: 0.35, 2: 0.55, 3: 0.15, 5: 0.2, 6: 1, 7: 1, 10: 0.9, 12: 1, 13: 0.4, 15: 0.85, 17: 0.8, 18: 0.35, 20: 0.7, 21: 0.25, 22: 1, 23: 0.8 };

/**
 * The stage this room really has: how big they can be and still fit in the light, where
 * the lit ground is, and how far left and right a group may spread.
 */
const stages = new WeakMap();
function stageFor(room, S, wide) {
  let m = stages.get(room); if (!m) stages.set(room, (m = new Map())); let q = m.get(S); if (q) return q;
  const F = room.floor, M0 = room.sight?.main, foot = M0 && M0.kind === 'wall' ? Math.min(M0.O[1], M0.O[1] + M0.V[1], M0.O[1] + M0.U[1] + M0.V[1]) : -1, floor = F ? F.y : S.giant ? 0.9 - 1.8 * S.scale : foot + 0.065 * Math.min(2, Math.abs(M0 ? M0.V[1] : 2)), z = F ? clamp(F.z0 + (F.z1 - F.z0) * 0.36, -0.2, 1.2) : 0.05, base = S.scale || 0.95, sight = room.sight; q = { floor, z, k: 1, x: 0, half: F ? (F.x1 - F.x0) / 2 : wide };
  if (sight && !S.giant && !S.bust) { const one = sight.spot([[0, 0]], { floor, tall: 1.72 * base, half: 0.24, z, real: F }); q.k = one.k; const M = sight.main; if (M) { const w = Math.abs(M.U[0]) / 2; if (M.share > 0.6 || sight.list.length === 1) q.half = Math.min(q.half, Math.max(0.55, w)); } }
  m.set(S, q); return q;
}

const giant = (S, room) => (room.floor ? Math.min(S.scale, ((room.bounds?.hi[1] ?? 1) - room.floor.y - 0.12) / 1.86) : S.scale);

/** Three lamps on the floor. They answer each other beat by beat, so the giants on the wall change sides; the third only joins for a drop. */
function footlights(sig, p, x, z, f, S) {
  const gain = S.bust || S.giant ? 0 : (WALL[S.set] || 0), y = f + 1.5, at = [x, y, z], b = sig.step?.beat ?? sig.beat, bpm = sig.step?.bpm ?? sig.bpm ?? 120, slow = bpm > 165 ? 0.5 : 1, u = b * slow, n = Math.floor(u), hit = Math.exp(-(u - n) * 2.6), odd = ((n % 2) + 2) % 2, e = sig.energy, calm = sig.state === 'break' || sig.state === 'intro', rise = sig.dropAge < 8 ? Math.exp(-sig.dropAge * 0.35) * (sig.dropAmt || 0) : 0;
  const lamp = (i, k) => [p[i * 3] * k, p[i * 3 + 1] * k, p[i * 3 + 2] * k], even = (c) => { const m = Math.max(...c, 1e-3); return c.map((v) => (v / m) * Math.min(m, 1)); }, sway = Math.sin((b * Math.PI) / 8), base = calm ? 0.36 : 0.14 + 0.1 * e, beat = calm ? 0.16 : 0.66 * e;
  // shadows only have colour if the lamps do not match: when the palette is all one colour, the second lamp goes to the other side of the wheel
  const A = even(lamp(0, 1)), B0 = even(lamp(1, 1)), len = (c) => Math.hypot(...c) || 1, same = (A[0] * B0[0] + A[1] * B0[1] + A[2] * B0[2]) / len(A) / len(B0), k = clamp((same - 0.72) / 0.2), other = [A[2] * 0.8 + 0.06, A[1] * 0.55 + 0.1, A[0] * 0.9 + 0.1], B = B0.map((v, i) => v + (other[i] - v) * k);
  return { uFlat: null, uGiant: gain, uFVP: ortho(lookAt([x, y, z + 4], at), 1.9, 1, 7), uFoot: [x - 1.05 - 0.35 * sway, f + 0.2, z + 2.1, x + 1.05 - 0.35 * sway, f + 0.2, z + 2.1, x + 0.25 * sway, f + 0.08, z + 1.45], uFootC: [...A.map((c) => c * (base + beat * (odd ? 0.15 : 1) * hit)), ...B.map((c) => c * (base + beat * (odd ? 1 : 0.15) * hit)), ...even(lamp(2, 1)).map((c) => c * 0.8 * rise)] };
}

function make(id, name, about, roles, traits, extra = {}) {
  const S = STYLES[id], sizeIn = (room, wide) => (S.giant ? giant(S, room) : S.bust ? undefined : (S.scale || 0.95) * stageFor(room, S, wide).k), build = (ctx, got, size = sizeIn(ctx.room, ctx.wide)) => Object.assign(new Troupe(id, got, ctx.seed, ctx.g, size), { size });
  const curtain = (ctx, got, size) => { const w = ctx.store.ready, t = w && w.size === size ? w : build(ctx, got, size); ctx.store.ready = ctx.store.work = null; t.enter(); return t; };
  return {
    id, name, about, roles, traits, shader: S.set > 14 ? 'late' : 'people', grounded: true, solid: true, mesh: true, steady: 0.3, marks: 0, glow: 0.42, colour: 0.5, ...extra,
    company: () => needs(id), loaded: () => fetchPeople(id),
    /** Backstage: a slice of the work per frame, so nothing stutters when they walk on. */
    prime(ctx) {
      const { store, library, gpu, head } = ctx; if (store.troupe || !fetchPeople(id)) return; const co = (library.company ||= new Company(gpu, head)); if (!co.ready()) return;
      if (!store.work) { const n = needs(id), got = gather(n.packs, n.images); store.work = (function* () { for (const p of n.packs) if (got[p].joints && Array.isArray(got[p].joints[0])) { co.mesh(got[p], got.rig); yield; } for (const i of n.images) { co.picture(i, got[i]); yield; } const t = build(ctx, got); while (t.next()) yield; store.ready = t; })(); }
      if (!store.ready) store.work.next();
    },
    step(ctx) {
      const { store, sig, dt, g, room } = ctx, n = needs(id); store.ok = false; const got = gather(n.packs, n.images); if (!got) { fetchPeople(id); return; }
      const co = (ctx.library.company ||= new Company(ctx.gpu, ctx.head)); if (!co.ready()) return; store.co = co;
      const F = room.floor, st = stageFor(room, S, ctx.wide); if (store.sizeFor !== room) { store.sizeFor = room; const k = sizeIn(room, ctx.wide); if (store.troupe && Math.abs((store.troupe.size ?? k) / k - 1) > 0.04) store.troupe = null; } // on a real floor they step out of the wall and onto it
      // A giant with no floor to stand on is seen from the hips up. With one, it fills the wall from floor to ceiling.
      const size = sizeIn(room, ctx.wide), t = (store.troupe ||= curtain(ctx, got, size)), floor = st.floor, wide = st.half;
      if (store.spotFor !== room) { store.spotFor = room; const c = Math.min(1, wide / 1.5), p = S.bust || !room.sight ? { x: F ? (F.x0 + F.x1) / 2 : 0, z: st.z } : room.sight.spot(t.figs.map((f) => [f.home[0] * c, f.home[1]]), { floor, tall: 1.72 * (size || 0.95), half: 0.26, z: st.z, real: F, reach: S.act ? 0.25 : 0 }); if (p.lit !== undefined && p.lit < 0.05) { p.x = 0; } store.goal = p; }
      store.dx = store.dx === undefined ? store.goal.x : damp(store.dx, store.goal.x, 1.5, dt); store.dz = store.dz === undefined ? store.goal.z : damp(store.dz, store.goal.z, 1.5, dt); const cx = store.dx, z = store.dz;
      const feet = Object.assign((store.feet ||= Object.create(sig)), { beat: sig.step?.beat ?? sig.beat, bpm: sig.step?.bpm ?? sig.bpm, dt }); t.step(feet, dt, g, floor, { wide, z, x: cx, squeeze: 1, mid: 0.05 }); store.floor = floor; store.z = z; store.x = cx; store.scroll = (store.scroll || 0) + dt * (S.scroll || 0) * (sig.bpm || 120) / 120; store.ok = true;
    },
    prepare(ctx) {
      const { store, sig, common, room } = ctx; if (!store.ok) return { uOk: 0, uSet: S.set, uFl: -0.93, uAim: [0, 0, 0], uKeyP: [0, 3, 2], uKeyC: [0, 0, 0], uFillC: [0, 0, 0], uRimA: [0, 0, 0], uRimB: [0, 0, 0], uLamp: [1, 1, 0, 0], uShadow: null, uFlat: null, uGiant: 0, uScroll: 0 };
      const p = common.uPal, R = rng(Math.floor(ctx.seed * 1e6) + 3), side = R() < 0.5 ? -1 : 1, x = store.x, z = store.z, f = store.floor, a = ctx.g[9] * 0.8 + 0.25, sway = 0.18 * Math.sin(sig.flow * 0.21), pal = (i, k) => [p[i * 3] * k, p[i * 3 + 1] * k, p[i * 3 + 2] * k];
      const key = [x + side * (0.8 * a + 0.35) + sway, f + 2.55, z + 2.7], aim = [x, f + 0.62, z], w = WARM[S.set] || [1, 0.92, 0.84], hot = 1.85 + 0.6 * sig.pulse * sig.energy + (sig.dropAge < 2 ? 1.2 * Math.exp(-sig.dropAge * 3) : 0), dim = sig.state === 'break' ? 0.72 : 1;
      const L = { uKeyP: key, uKeyC: w.map((c, i) => c * hot * dim * (0.85 + 0.15 * p[12 + i])), uAim: aim, uRimA: pal(0, 0.75 + 0.75 * sig.pulse), uRimB: pal(1, 0.75 + 0.75 * sig.pulse), uFillC: [0, 1, 2].map((i) => 0.07 + 0.05 * p[9 + i]), uLamp: [3, 1, S.haze ?? 1, f], uLVP: ortho(lookAt(key, aim), 1.95, 1, 7), ...footlights(sig, p, x, z, f, S), uSet: S.set, uReal: room.floor ? 1 : 0, uClipY: S.bust && room.floor ? f : -99, uFl: f, uScroll: store.scroll, uShadow: store.co.shadow, uOk: 1 }; L.uFlat = store.co.flat;
      const A = { rose: [0, 0.16, 0.021, 4], gold: [1, 0.12, 0.011, 4], marigold: [2, 0.2, 0.017, 4.4], confetti: [3, 0.24, 0.015, 4.6], ember: [4, 0.22, 0.0055, 3.6] }[S.petals]; // the air fills up after a drop and thins out in a break
      store.much = damp(store.much ?? 0.2, sig.dropAge < 9 ? 1 : 0.1 + 0.4 * sig.energy, sig.dropAge < 1 ? 6 : 0.5, sig.dt); L.air = A ? { kind: A[0], speed: A[1], size: A[2] * 1.1, spread: A[3], clock: sig.flow * 0.6 + sig.time * 0.5, floor: f, much: store.much, at: [x, 0, z] } : null;
      store.L = L; store.co.upload(store.troupe.figs, store.troupe.data, store.troupe.rows); store.co.shadows(store.troupe.figs, L.uLVP, sig.time); if (L.uGiant) store.co.shadows(store.troupe.figs, L.uFVP, sig.time, store.co.flat); return L;
    },
    before(ctx, part, view) { const s = ctx.store; return s.ok ? s.co.mirror(s.troupe.figs, { ...ctx.common, ...s.L }, view, part.w, part.h, s.floor) : {}; },
    after(ctx, part, view, whole) { const s = ctx.store; if (s.ok) s.co.picture3(s.troupe.figs, { ...ctx.common, ...s.L }, view, part, whole); },
    glsl: LIGHT + (S.set > 14 ? SETS_LATE : SETS),
  };
}
const T = (scale, detail, motion, light, organic) => ({ scale, detail, motion, light, organic });

export const temple = make('temple', 'Temple', 'Bharatanatyam: deep half-sits, stamping feet, speaking hands, temple gold', { groove: 0.9, peak: 1, build: 0.7, break: 0.6 }, T(0.5, 0.95, 0.7, 0.5, 0.7));
export const kathak = make('kathak', 'Kathak', 'Spins that throw a six-metre skirt into the air, faster as the build climbs', { build: 1, drop: 0.9, peak: 0.9, groove: 0.7 }, T(0.5, 0.95, 0.85, 0.5, 0.7));
export const garba = make('garba', 'Garba', 'A circle of dancers in mirror work, sticks meeting on every beat', { groove: 1, peak: 1, drop: 0.7 }, T(0.45, 0.95, 0.9, 0.7, 0.6));
export const bhangra = make('bhangra', 'Bhangra', 'Turbans, shoulders and jumps in front of a setting sun', { peak: 1, drop: 1, groove: 0.8 }, T(0.5, 0.9, 1, 0.6, 0.6));
export const filmi = make('filmi', 'Filmi', 'The big film number: a lead, four behind, sequins and marigolds', { peak: 1, drop: 1, groove: 0.7 }, T(0.45, 1, 0.9, 0.9, 0.6));
export const tango = make('tango', 'Tango', 'Two people, one spotlight, a red curtain', { break: 1, groove: 0.6, build: 0.5 }, T(0.5, 0.9, 0.4, 0.3, 0.8));
export const velvet = make('velvet', 'Velvet', 'One woman in silk, slow hips, a single warm lamp', { break: 1, groove: 0.7, intro: 0.8 }, T(0.6, 0.9, 0.3, 0.3, 0.9));
export const oasis = make('oasis', 'Oasis', 'Belly dance by lantern light, coins answering the hi-hats', { break: 0.9, groove: 0.9, build: 0.5 }, T(0.5, 0.95, 0.5, 0.4, 0.9));
export const strut = make('strut', 'Strut', 'Three in heels walking out of the neon on a wet street', { groove: 1, peak: 0.8, build: 0.6 }, T(0.5, 0.9, 0.6, 0.9, 0.5));
export const duende = make('duende', 'Duende', 'Flamenco: round arms, hard heels, a storm of ruffles', { break: 0.8, build: 0.9, groove: 0.6 }, T(0.55, 0.9, 0.6, 0.4, 0.8));
export const silk = make('silk', 'Silk', 'Barefoot on black water with four metres of silk', { break: 1, intro: 0.9, outro: 0.9 }, T(0.55, 0.85, 0.35, 0.3, 1));
export const afterhours = make('afterhours', 'After hours', 'Fringe, sequins and hips under a mirror ball', { groove: 1, peak: 0.7 }, T(0.5, 0.95, 0.75, 0.7, 0.6));
export const colossus = make('colossus', 'Colossus', 'One dancer three storeys tall, in chrome, gold, black glass, marble, pearl or light', { build: 0.9, drop: 1, peak: 0.8, break: 0.8, intro: 0.9 }, T(1, 0.8, 0.4, 0.5, 0.7), { glow: 0.6 });
export const visage = make('visage', 'Visage', 'A face as big as the wall, flesh or metal, looking back at the room', { break: 1, build: 0.8, intro: 1 }, T(1, 0.7, 0.25, 0.4, 0.9), { glow: 0.55 });
export const crew = make('crew', 'The crew', 'Your own dance floor: a handful of people who know the track', { groove: 1, peak: 1, drop: 0.8 }, T(0.45, 0.9, 0.9, 0.8, 0.6));
export const chrome = make('chrome', 'Chrome', 'Solo pole: climbs through the build, lets go on the drop', { groove: 0.9, build: 1, drop: 1, break: 0.8, peak: 0.8 }, T(0.55, 0.95, 0.6, 0.6, 0.7));
export const twins = make('twins', 'Twins', 'Two poles, one routine, mirrored to the finger', { groove: 0.9, build: 0.9, drop: 1, peak: 1 }, T(0.5, 0.95, 0.7, 0.6, 0.7));
export const halo = make('halo', 'Halo', 'A ring of light that flies, and someone turning in it', { break: 1, build: 0.9, drop: 0.7, intro: 0.8 }, T(0.55, 0.85, 0.4, 0.5, 0.9));
export const aerial = make('aerial', 'Aerial', 'Splits and falls on two lengths of silk under the big top', { break: 0.9, build: 1, drop: 0.9, groove: 0.6 }, T(0.55, 0.9, 0.5, 0.6, 0.9));
export const plumes = make('plumes', 'Plumes', 'Burlesque with two ostrich fans and all the time in the world', { groove: 0.9, break: 0.8, drop: 0.7 }, T(0.55, 1, 0.5, 0.6, 0.8));
export const revue = make('revue', 'Revue', 'A kick line in feathers and crystal, all legs on the beat', { peak: 1, drop: 1, groove: 0.8 }, T(0.45, 1, 0.95, 0.9, 0.6));
export const cabaret = make('cabaret', 'Cabaret', 'One chair, one top hat, the blinds half down', { groove: 1, break: 0.8, build: 0.5 }, T(0.6, 0.85, 0.45, 0.3, 0.7));
export const heels = make('heels', 'Heels', 'Hard choreography in boots in front of a wall of pixels', { peak: 1, drop: 1, groove: 1 }, T(0.5, 0.9, 1, 1, 0.4));
export const fuego = make('fuego', 'Fire', 'Fire on chains, on a beach, at the end of the night', { groove: 0.9, peak: 0.9, drop: 0.9, break: 0.6 }, T(0.5, 0.85, 0.7, 0.6, 1), { glow: 0.6 });
export const masque = make('masque', 'Masquerade', 'Gowns, gloves and gilded masks by candlelight', { break: 1, intro: 0.9, groove: 0.6, outro: 0.8 }, T(0.5, 1, 0.35, 0.3, 0.8));
