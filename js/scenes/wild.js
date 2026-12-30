// The wild ones: creatures that cross from wall to wall and never notice the corners.

import { byBeat } from './beat.js';
import { Flesh, Route, add, clamp, cross, drawFlesh, len, lerp, mad, mul, norm, skinProgram, stride, sub } from './flesh.js';
import { fract, rng, smoothstep } from '../core/math.js';

const TAU = Math.PI * 2;
/** Read a smooth curve off a few numbers. */
const curve = (a, t) => { const x = clamp(t) * (a.length - 1), i = Math.min(a.length - 2, Math.floor(x)), f = x - i, k = f * f * (3 - 2 * f); return a[i] + (a[i + 1] - a[i]) * lerp(f, k, 0.5); };
/** The parts every wild scene shares: a body, a road, a clock. */
function wild(ctx, opts) {
  const { store, gpu, room, wide, seed } = ctx; store.flesh ||= new Flesh(gpu); if (store.for !== room) { store.for = room; store.road = new Route(room, wide, seed, opts); store.roads = null; }
  store.go ??= seed * 9; store.floor = room.floor ? room.floor.y : null; store.flesh.begin(); return store.flesh;
}
const roads = (ctx, n, opts) => (ctx.store.roads ||= Array.from({ length: n }, (_, i) => new Route(ctx.room, ctx.wide, ctx.seed + i * 0.0917, opts)));
const drop = ({ store }) => { store.flesh?.free(); store.flesh = null; store.for = null; };
const toEye = (ctx, p, k = 0.7) => { const e = ctx.room.eye || [0, 0, 3.4], d = norm(sub(e, p)); return norm([d[0] * k, d[1] * k + (1 - k) + 0.15, d[2] * k]); };

// ---- serpents ------------------------------------------------------------------------
const HEAD = { w: [0.7, 0.78, 1.0, 1.28, 1.3, 1.05, 0.84, 0.72, 0.55, 0.05], a: [0.7, 0.74, 0.86, 0.98, 1.0, 0.8, 0.6, 0.5, 0.36, 0.04], b: [0.66, 0.4, 0.24, 0.2, 0.2, 0.2, 0.18, 0.16, 0.12, 0.02] };
const JAW = { w: [0.6, 0.95, 1.16, 1.12, 0.92, 0.74, 0.62, 0.4, 0.03], a: 0.1, b: [0.5, 0.5, 0.46, 0.4, 0.34, 0.28, 0.2, 0.12, 0.02] };
/** One snake with its whole head on. `pos(s)`: the road; `s0` where its nose is; `L` how long it is; `g` how thick. */
function serpent(F, ctx, { pos, s0, L, g, id = 0, gape = 0, flick = 0, glow = 0, crest = 0, swell = 0 }) {
  const beat = ctx.sig.beat;
  F.loft(0, (t) => { const s = s0 - t * L, p = pos(s), r = g * curve([0.7, 0.86, 1, 1.06, 1.05, 1, 0.9, 0.74, 0.52, 0.3, 0.1, 0.012], t) * (1 + swell * Math.exp(-(((fract(beat * 0.25 + id * 0.3) * 1.3 - t) * 14) ** 2))); return { p, r, up: toEye(ctx, p), s: s0 - s, w: 1.06, a: 0.94, b: 0.86, glow, hue: id * 0.137, x: t }; }, { kind: 0, id });
  const P0 = pos(s0), f0 = norm(sub(pos(s0 + g * 1.4), pos(s0 - g * 0.5))), up0 = toEye(ctx, P0, 0.62), S = norm(cross(f0, up0)), U = norm(cross(S, f0)), Lh = g * 3.5, bob = 0.1 * Math.sin(beat * Math.PI);
  const f = norm(mad(f0, U, 0.16 * gape + bob)), at = (x, y, z) => add(P0, add(mul(f, z), add(mul(S, x), mul(U, y)))), o = { id, up: U, keep: 1 };
  F.loft(1, (t) => ({ p: at(0, g * (0.05 + 0.12 * Math.sin(t * 2.6)), t * Lh - g * 0.25), r: g, w: curve(HEAD.w, t), a: curve(HEAD.a, t) + (t > 0.36 && t < 0.6 ? 0.06 : 0), b: curve(HEAD.b, t), s: -t * Lh, glow, hue: id * 0.137, x: t }), { ...o, kind: 1 });
  const ja = 0.1 + gape * 0.95, jf = norm(mad(f0, U, -Math.tan(ja * 0.75))), jp = (z, y = 0) => add(at(0, -g * 0.16, g * 0.3), add(mul(jf, z), mul(U, y)));
  F.loft(1, (t) => ({ p: jp(t * Lh * 0.86), r: g, w: curve(JAW.w, t) * 0.92, a: JAW.a, b: curve(JAW.b, t), s: -t * Lh, glow, hue: id * 0.137, x: t }), { ...o, kind: 2 });
  if (gape > 0.06) for (const k of [-1, 1]) { const b = at(k * g * 0.46, -g * 0.08, Lh * 0.74); F.loft(2, (t) => ({ p: add(b, add(mul(U, -g * 0.95 * gape ** 0.4 * t), mul(f, -g * 0.34 * t * t))), r: g * 0.1 * (1 - t) ** 0.7 }), { kind: 5, id }); const c = jp(Lh * 0.6, 0); F.loft(2, (t) => ({ p: add(add(c, mul(S, k * g * 0.42)), add(mul(U, g * 0.34 * gape ** 0.5 * t), mul(jf, -g * 0.1 * t))), r: g * 0.06 * (1 - t) }), { kind: 5, id }); }
  if (flick > 0.03) for (const k of [-1, 1]) F.loft(2, (t) => { const z = Lh * 0.62 + t * g * 3.4 * flick, fork = Math.max(0, t - 0.62) / 0.38; return { p: at(k * g * 0.42 * fork ** 1.3, -g * 0.16 - g * (0.35 * Math.sin(t * 3 + beat * 9) + 0.2 * t) * flick, z), r: g * 0.07 * (1 - 0.75 * t), w: 1.6, a: 0.5, b: 0.5 }; }, { kind: 3, id, up: U });
  for (const k of [-1, 1]) F.eye(at(k * g * 0.98, g * 0.5, Lh * 0.5), norm(add(mul(S, k * 0.86), add(mul(U, 0.32), mul(f, 0.42)))), g * 0.3, { id, up: U, wide: 0.25 + 0.7 * ctx.sig.dropFade(1.5) + 0.2 * ctx.sig.kick, lid: byBeat(beat + id * 2.3, 16) > 0.93 ? 0.9 : 0, hue: id * 0.137 });
  if (crest) for (let i = 0; i < 7; i++) for (const k of [-1, 1]) { const a = 0.25 + i * 0.24, b = at(k * g * 0.8, g * (0.7 - i * 0.11), Lh * 0.2); F.loft(2, (t) => ({ p: add(b, add(mul(f, -g * (1.5 + 0.8 * Math.sin(i * 2)) * t * crest), add(mul(S, k * g * Math.sin(a) * 1.7 * t ** 0.8 * crest * (1 + 0.15 * Math.sin(beat * Math.PI + i))), mul(U, g * Math.cos(a) * 1.5 * t * crest)))), r: g * 0.16 * (1 - t) ** 0.8, hue: i * 0.08 + id * 0.137, glow: 0.5 * t }), { kind: 5, id }); }
}
const SERPENT = `
uniform float uGirth, uPattern;
vec3 scales(vec3 n, vec3 rd, float pat, bool head){
  float s = vS.z, v = vS.y, side = abs(fract(v + .5) - .5) * 2., id = float(vK.y), N = head ? 18. : 30., dens = N / (TAU * uGirth) / 1.22, belly = head ? 0. : smoothstep(.7, .74, side);
  vec2 q = vec2(v * N, s * dens); float row = floor(q.y); q.x += .5 * mod(row, 2.); vec2 c = floor(q), f = fract(q) - .5; float far = max(fwidth(q.y), fwidth(q.x) * step(.02, v) * step(v, .98)), crisp = smoothstep(.85, .25, far), d = length(vec2(f.x, f.y * .82 + .1) * vec2(1., 1.)), rim = smoothstep(.3, .52, d), keel = exp(-f.x * f.x * 220.) * (1. - rim);
  float bs = s * dens * .5, bf = fract(bs) - .5; // the plates it walks on
  float sc = (row + .5) / dens, vc = (c.x + .5 - .5 * mod(row, 2.)) / N, sd = abs(fract(vc + .5) - .5) * 2., g = sc / uGirth, hue = vX.x + uG[4] + uPhrase + uTime * .012, run = pow(fract(-uBeat * .25 + s * .16 + id * .31), 7.); vec3 a = vec3(.02), glow = vec3(0.); float metal = .25, rough = .34;
  if (pat < 1.) { // diamonds, each one a jewel with a dark setting
    float k = g * .22, z = abs(fract(k) - .5) * 2. + sd * 1.35, w = floor(k); a = z < .42 ? hot(hue + w * .11) * .95 : z < .6 ? vec3(.012) : z < .74 ? mix(vec3(1., .72, .25), uPal[4], .3) : hot(hue + .45 + .05 * sin(g)) * .34; if (z < .16) a = hot(hue + w * .11 + .5); glow = a * (z < .42 ? 1. : .12) * run * 1.8; }
  else if (pat < 2.) { // coral snake: hard bands
    float k = fract(g * .115), w = floor(g * .115); vec3 A = hot(hue + w * .07), B = hot(hue + .5 + w * .07); a = k < .34 ? A : k < .42 ? vec3(.012) : k < .5 ? vec3(1., .85, .5) : k < .58 ? vec3(.012) : k < .92 ? B * .8 : vec3(.012); a *= .72 + .45 * h21(c); glow = a * run * 1.6; metal = .1; }
  else if (pat < 3.) { // a net of dark lines with a coloured eye in every hole
    vec2 id2; float z = cellD(vec2(vc * 7., g * .55), id2), h = h21(id2 + 3.); a = mix(hot(hue + h * .25 + z * .6), vec3(.012), smoothstep(.36, .5, z)); a = mix(a, hot(hue + .5 + h * .25) * 1.2, smoothstep(.2, .12, z)); a = mix(a, vec3(.015), smoothstep(.1, .06, z)); glow = a * run * 1.7; }
  else if (pat < 4.) { // rainbow boa: nearly black until the light catches it
    a = vec3(.03); metal = .92; rough = .12; float nv = sat(dot(n, -rd)); a = pow(wheel(nv * 1.25 + g * .035 + hue), vec3(1.5)) * .95 + .02; float z = length(vec2((sd - .52) * 2.6, (fract(g * .16) - .5) * 1.9)); a = mix(a, vec3(.02), smoothstep(.42, .36, z) * step(.26, z)); glow = hot(hue + g * .03) * run * .8; }
  else if (pat < 5.) { // cooled lava
    a = vec3(.035, .03, .034) * (.6 + .8 * h21(c)); metal = .35; rough = .4; float heat = .35 + .65 * noise(vec3(vc * 9., g * .4, uTime * .35)) + 1.4 * run; float vein = smoothstep(.3, .62, noise(vec3(vc * 7., g * .22, uTime * .12 + id))); glow = mix(ramp(heat * .8), hot(hue + g * .02) * heat, .5) * pow(rim, 2.) * vein * .95 * crisp + hot(hue + g * .02) * vein * heat * (1. - crisp) * .1; }
  else { // every scale its own stone
    float h = h21(c + id * 7.); a = hot(hue + g * .045 + (h - .5) * .22) * (.35 + .9 * h); metal = .55; rough = .16; glow = a * step(.86, fract(h * 7. + uBeat * .5)) * .9 * uPulse + a * run * 1.3; }
  vec3 under = mix(hot(hue + .08) * .5 + vec3(.3, .26, .18), vec3(.6), .2); a = mix(a, under * (.7 + .3 * smoothstep(.5, .3, abs(bf))), belly);
  vec2 tilt = mix(vec2(f.x * 1.5, (f.y + .1) * 1.05) * smoothstep(.12, .5, d) + vec2(sign(f.x) * keel * abs(f.x) * 9., 0.), vec2(0., bf * 1.5), belly) * crisp * .8; vec3 m = bump(n, normalize(vT), tilt);
  a *= mix(1., mix(1. - .8 * rim * crisp, 1. - .7 * smoothstep(.38, .5, abs(bf)) * crisp, belly), pat >= 4. && pat < 5. ? .3 : 1.);
  vec3 o = lit(a, m, rd, rough, metal, 1.) + glow * (1. - belly); o += film(sat(dot(m, -rd)), .7 + .1 * sin(g * .2)) * pow(1. - sat(dot(m, -rd)), 2.) * .35 * (.4 + uPulse); return o + hot(hue) * vX.y * .6; }
vec3 skin(vec3 n, vec3 rd){
  int k = vK.x; float id = float(vK.y), pat = mod(uPattern + id, 6.);
  if (k == 4) return iris(n, rd, 1., vX.y, id) + hot(id * .137 + uPhrase) * .12; if (k == 5) return horn(n, rd); if (k == 3) return flesh(n, rd) * 1.3;
  if (k == 2 && dot(vN, vN) > 0. && abs(fract(vS.y + .5) - .5) < .22) return flesh(n, rd); // the inside of the mouth
  if (k == 1 && abs(fract(vS.y + .5) - .5) > .3) return flesh(n, rd);
  vec3 c = scales(n, rd, pat, k > 0); if (k == 1) { float v = fract(vS.y + .5) - .5; float nose = length(vec2((abs(v) - .1) * 9., (vS.x - .9) * 16.)); c *= smoothstep(.35, .6, nose); } return c; }`;
/** Behind a serpent: a lotus as big as a house, opening and closing, over black water. */
const LOTUS = `
uniform float uGround;
vec3 hot(float x){ return mix(.5 + .5 * cos(TAU * (x + vec3(0., .33, .67))), cyc(x) * 1.35, .5); }
vec3 lotus(vec3 ro, vec3 rd){
  if (rd.z > -.02) return vec3(0.); vec2 q = ro.xy + rd.xy * ((-3.4 - ro.z) / rd.z) - vec2(0., .5); float r = length(q), a = atan(q.y, q.x); vec3 c = uPal[3] * .5 * exp(-r * .35);
  for (int k = 6; k >= 0; k--) { float n = 6. + 4. * float(k), R = .32 + .42 * float(k) * (1. + .12 * sin(uBar * PI * .5 - float(k) * .5)) + .05 * uKick, w = a + uFlow * (mod(float(k), 2.) < .5 ? .05 : -.05), f = abs(fract(w / TAU * n) - .5) * 2., e = R * (.62 + .38 * pow(1. - f, .65)), d = e - r, px = fwidth(d) * .8 + 1e-4;
    if (d > -px) { vec3 was = c; float vein = .5 + .5 * cos(f * 26.), t = r / e; c = hot(float(k) * .13 - uFlow * .04 + t * .3 + uPhrase) * (.05 + .3 * t * t * t) * (.55 + .45 * vein) * (.65 + .5 * uPulse); c *= smoothstep(0., .22 * R, d) * .75 + .25; c += hot(float(k) * .13 + .4 + uPhrase) * smoothstep(.05, .0, abs(d)) * .55; c = mix(was, c, smoothstep(-px, px, d)); } }
  c += uPal[4] * exp(-r * r * 26.) * (.6 + 1.4 * uPulse); return c * .62 * exp(-max(r - 3.4, 0.) * .7); }
vec3 scene(){
  if (uGround > -50. && RD.y < -.001 && uN.y > .5) { vec3 p = RO + RD * ((uGround - RO.y) / RD.y); vec3 n = normalize(vec3(.05 * sin(p.x * 9. + uFlow * 1.7 + 2. * noise(p * 3.)) + .03 * sin(p.z * 21. - uFlow * 2.), 1., .05 * cos(p.z * 11. - uFlow * 1.3 + 2. * noise(p * 3. + 9.)))); n = normalize(n + vec3(p.x, 0., p.z) * .12 * shock(length(p.xz), 1.9, .1)); vec3 r = reflect(RD, n); return lotus(p, normalize(vec3(r.x, abs(r.y), r.z))) * .55 + hot(length(p.xz) * .4 - uFlow * .1 + uPhrase) * shock(length(p.xz), 1.9, .05) * .28; }
  return lotus(RO, RD); }`;

export const leviathan = {
  id: 'leviathan', trip: 0.75, oil: 0.45, glow: 0.7, name: 'Leviathan', about: 'One enormous snake, every scale drawn, sliding round your walls and over the floor',
  roles: { break: 0.9, build: 0.7, groove: 0.7, drop: 0.8, peak: 0.6 }, traits: { scale: 1, detail: 0.9, motion: 0.6, light: 0.5, organic: 1 }, mesh: true, steady: 0.35, grounded: true,
  step(ctx) {
    const { sig, g, store, dt } = ctx, F = wild(ctx, { more: 1 }); store.go += dt * stride(sig, 0.62); const G = lerp(0.15, 0.25, g[2]), pos = (s) => store.road.wind(s, 0.17, 1.15), bite = Math.max(sig.dropFade(0.9), 0.75 * smoothstep(0.55, 1, sig.tension)); store.girth = G;
    serpent(F, ctx, { pos, s0: store.go, L: lerp(5, 8.5, g[3]) * (0.7 + 0.3 * clamp(ctx.wide / 1.8)), g: G, id: Math.floor(ctx.seed * 40) % 6, gape: clamp(0.05 + bite), flick: bite > 0.3 ? 0 : smoothstep(0.6, 0.95, Math.sin(sig.beat * Math.PI * 0.5)), crest: g[0] > 0.6 ? 0.55 + 0.6 * bite + 0.12 * sig.kick : 0, swell: 0.16 });
    F.upload();
  },
  uniforms: ({ store }) => ({ uGround: store.floor ?? -99 }),
  after(ctx, target, view, whole) { drawFlesh(ctx, target, view, whole, { key: 'serpent', skin: SERPENT, floor: ctx.store.floor, uniforms: { uGirth: ctx.store.girth, uPattern: Math.floor(ctx.g[1] * 5.99) } }); },
  skin: (e) => skinProgram(e, 'serpent', SERPENT), dispose: drop, glsl: LOTUS, shader: 'lotus',
};

export const nest = {
  id: 'nest', trip: 0.75, oil: 0.4, glow: 0.7, name: 'The nest', about: 'Nine snakes, nine patterns, plaiting themselves through every wall at once',
  roles: { peak: 1, groove: 0.9, drop: 0.9, build: 0.9, break: 0.4 }, traits: { scale: 0.7, detail: 1, motion: 0.8, light: 0.4, organic: 1 }, mesh: true, steady: 0.35, grounded: true,
  step(ctx) {
    const { sig, g, store, dt, seed } = ctx, F = wild(ctx, {}); store.go += dt * stride(sig, 0.5); const n = 6 + Math.floor(g[3] * 3.99), R = roads(ctx, 3, { more: 0.9 }), G = store.girth = 0.078 + 0.03 * g[2], T = sig.tension * sig.tension, m = ctx.room.sight?.main, mid = m ? add(m.O, mul(add(m.U, m.V), 0.5)) : [0, 0, 0];
    for (let i = 0; i < n; i++) { const r = R[i % R.length], ph = i / n, turn = i * 2.399;
      const pos = (s) => { const p = r.wind(s, 0.13, 0.95), q = r.at(s + 0.05), t = norm(sub(q, r.at(s - 0.05))), S = norm(cross(t, [0.1, 1, 0.2])), U = cross(S, t), a = s * 2.6 + turn, rr = 0.2 + 0.09 * Math.sin(s * 1.3 + i); const o = add(p, add(mul(S, rr * Math.cos(a)), mul(U, rr * Math.sin(a)))); return T > 0.01 ? add(mid, mul(sub(o, mid), 1 - 0.45 * T)) : o; }; // before a drop the knot is pulled tight
      serpent(F, ctx, { pos, s0: store.go * (1 + 0.12 * Math.sin(i * 1.7)) + ph * r.long + seed * 3, L: 2.5 + 0.8 * Math.sin(i * 2.1), g: G * (0.8 + 0.4 * fract(i * 0.618)), id: i, gape: clamp(0.04 + sig.dropFade(1) + (i === Math.floor(sig.beat) % n ? 0.5 * Math.exp(-fract(sig.beat) * 4) * sig.energy : 0)), flick: smoothstep(0.7, 1, Math.sin(sig.beat * Math.PI * 0.5 + i * 1.3)), swell: 0.1 }); }
    F.upload();
  },
  uniforms: ({ store }) => ({ uGround: store.floor ?? -99 }),
  after(ctx, target, view, whole) { drawFlesh(ctx, target, view, whole, { key: 'serpent', skin: SERPENT, floor: ctx.store.floor, uniforms: { uGirth: ctx.store.girth, uPattern: Math.floor(ctx.g[1] * 5.99) } }); },
  skin: (e) => skinProgram(e, 'serpent', SERPENT), dispose: drop, glsl: LOTUS, shader: 'lotus',
};
export { SERPENT, curve, drop, len, rng, roads, serpent, toEye, wild, TAU };
