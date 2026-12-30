// Sea and sky: an octopus the size of the room, a whale with a galaxy inside it, and a dragon.

import { byBeat } from './beat.js';
import { add, clamp, cross, dot, drawFlesh, homeWall, len, lerp, mad, mul, norm, skinProgram, stride, sub } from './flesh.js';
import { curve, drop, roads, toEye, wild } from './wild.js';
import { fract, rng, smoothstep } from '../core/math.js';

const TAU = Math.PI * 2, hash = (n) => fract(Math.sin(n * 127.1 + 11.7) * 43758.5453), bez = (a, b, c, d, t) => { const u = 1 - t; return [0, 1, 2].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * d[k]); };

// ---- kraken --------------------------------------------------------------------------
/** Everywhere in the room an arm could take hold: a grid over every surface that is lit. */
function holds(room) {
  const eye = room.eye || [0, 0, 3.4], out = [];
  room.views.forEach((f, i) => { const nu = clamp(Math.round(f.size[0] * 3.2), 2, 9), nv = clamp(Math.round(f.size[1] * 3.2), 2, 6); for (let a = 0; a < nu; a++) for (let b = 0; b < nv; b++) { const S = add(add(f.O, mul(f.U, (a + 0.5) / nu)), mul(f.V, (b + 0.5) / nv)), d = sub(S, eye), n = dot(f.N, d) > 0 ? mul(f.N, -1) : f.N; if ((f.surface?.cuts || []).some((c) => { const u = (a + 0.5) / nu, v = (b + 0.5) / nv; return u > c.x && u < c.x + c.w && v > c.y && v < c.y + c.h; })) continue; out.push({ p: add(eye, mul(d, 0.975)), n, i }); } });
  return out;
}
const KRAKEN = `
vec3 skin(vec3 n, vec3 rd){
  int k = vK.x; float id = float(vK.y), v = vS.y, side = abs(fract(v + .5) - .5) * 2.; if (k == 4) return iris(n, rd, -1., vX.y, id) ;
  float sig_ = vX.z, hue = uPhrase + uG[4] + uTime * .02 + vX.x, wave = .5 + .5 * sin(sig_ * .55 - uBeat * PI * .5 + id * .8), flash = pow(fract(-uBeat * .25 + sig_ * .035 + id * .125), 6.); vec3 m = n, c;
  if (k == 1 && side > .58) { // the underside: two rows of suckers, each a little cup with a lit rim
    float a = (v - .5) * TAU, p = .92, best = 9.; vec2 at = vec2(0.); for (int j = 0; j < 2; j++) { float o = j == 0 ? -.44 : .44; vec2 q = vec2(a - o, (fract(sig_ / p + float(j) * .5) - .5) * p); if (dot(q, q) < best) { best = dot(q, q); at = q; } }
    float d = sqrt(best), w = fwidth(d) + .01; vec3 pale = mix(vec3(.8, .55, .5), hot(hue + .5), .55) * .55; m = bump(n, normalize(vT), at * (smoothstep(.14, .3, d) * smoothstep(.46, .36, d) * 3. - smoothstep(.2, .0, d) * 2.));
    c = lit(pale * (d < .4 ? mix(.25, 1., smoothstep(.1, .3, d)) * (.8 + .2 * sin(atan(at.y, at.x) * 14.)) : .55), m, rd, .3, 0., 1.); c += hot(hue + .5 + sig_ * .02) * smoothstep(w + .035, 0., abs(d - .33)) * (.35 + 1.5 * flash + .5 * uPulse); return mix(c, c * .6, smoothstep(.62, .58, side)); }
  vec2 q = k == 0 ? vec2(v * 26., vS.z * 15.) : vec2(v * 13., sig_ * 1.9), id2; float d = cellD(q, id2), h = h21(id2 + id * 3.), open = .16 + .3 * wave + .16 * sin(uTime * .7 + h * TAU) + .2 * uDropAmt * exp(-uDrop), w = fwidth(q.y) + .02;
  float skinN = noise(vec3(q * .9, id)) ; m = bump(n, normalize(vT), vec2(noise(vec3(q * 2.6, 1.)) - .5, noise(vec3(q * 2.6, 9.)) - .5) * .9 * smoothstep(.9, .2, w));
  vec3 base = hot(hue + .16 * skinN + sig_ * .012) * (.1 + .16 * skinN), dotc = hot(hue + .4 + .22 * h + sig_ * .008); c = mix(base, dotc * .95, smoothstep(open + w * .5, open - .05 - w * .5, d));
  if (h > .8) { float r = abs(d - .27); c = mix(c, vec3(.01), smoothstep(.42, .3, d)); c += hot(hue + .62) * smoothstep(.07 + w * .4, 0., r) * (.7 + 2.2 * flash + .9 * uPulse); } // the ones that warn you
  vec3 o = lit(c, m, rd, .2, .08, 1.); o += dotc * smoothstep(open, open - .1, d) * flash * 1.7 + hot(hue + .5 + .3 * dot(n, vec3(.3, .8, .2))) * pow(1. - sat(dot(n, -rd)), 2.5) * .5; return o; }`;
const ABYSS = `
uniform float uGround; uniform vec4 uBody;
vec3 hot(float x){ return mix(.5 + .5 * cos(TAU * (x + vec3(0., .33, .67))), cyc(x) * 1.35, .5); }
float caustic(vec2 p, float t){ vec2 i = p; float c = 0.; for (int n = 0; n < 4; n++) { float a = t * (1. - 3.5 / float(n + 1)); i = p + vec2(cos(a - i.x) + sin(a + i.y), sin(a - i.y) + cos(a + i.x)); c += 1. / length(vec2(p.x / (sin(i.x + a) / .005), p.y / (cos(i.y + a) / .005))); } c = 1.17 - pow(c / 4., 1.4); return pow(abs(c), 8.); }
vec3 scene(){ // the room itself is under water: light from the surface plays on your real walls
  vec3 n = abs(uN); vec2 p = n.y > .6 ? WP.xz : vec2(WP.x + WP.z, WP.y); float d = length(WP - uBody.xyz), t = uFlow * .55; vec3 deep = mix(uPal[3] * .55, hot(uPhrase + uG[4] + .5) * .16, smoothstep(-1., 1.2, WP.y)); vec3 c = deep * (.5 + .7 * fbm3(vec3(p * 1.3, uFlow * .12)));
  float k = caustic(mod(p * 2.4, TAU) - 250., t); c += mix(uPal[0], hot(uPhrase + .3 + p.x * .1), .5) * min(k, 2.) * (n.y > .6 ? .5 : .24 * smoothstep(-1.3, 1., WP.y)) * (.5 + .7 * uPulse);
  for (int i = 0; i < 3; i++) { float s = P.x * (1.1 + .5 * float(i)) + P.y * .5 + float(i) * 3.; c += hot(uPhrase + .15 * float(i)) * pow(noise(vec2(s * 2. + uFlow * .1, uFlow * .16 + float(i) * 9.)), 5.) * smoothstep(-1.4, 1.2, P.y) * .3; }
  float ink = uDropAmt * exp(-uDrop * .9), puff = fbm(WP * 1.9 - vec3(0., uDrop * .3, uDrop * .4)); c = mix(c, hot(puff * 1.4 + uDrop * .15 + uPhrase) * pow(puff, 2.) * 1.6, ink * smoothstep(uDrop * 2.6 + .3, uDrop * 1.2, d)); // it lets go of its ink
  c += hot(d * .5 - uFlow * .1) * shock(d, 1.7, .05) * .3; for (int i = 0; i < 2; i++) { vec2 g = P * (7. + 6. * float(i)) + vec2(.3 * sin(uFlow * .4 + P.y * 2.), uFlow * (.3 + .2 * float(i))), q = floor(g); float h = h21(q + float(i) * 40.); c += hot(h + uPhrase) * smoothstep(.12, 0., length(fract(g) - .5 - .3 * (h22(q) - .5))) * step(.86, h) * (.25 + uHat); }
  return c; }`;
export const kraken = {
  id: 'kraken', trip: 0.7, oil: 0.55, glow: 0.75, name: 'Kraken', about: 'An octopus as big as the room. Every surface you mapped has at least one arm holding on to it',
  roles: { break: 1, groove: 0.9, build: 0.9, drop: 1, peak: 0.8 }, traits: { scale: 1, detail: 1, motion: 0.5, light: 0.4, organic: 1 }, mesh: true, steady: 0.3, grounded: true,
  step(ctx) {
    const { sig, g, store, dt, room, seed } = ctx, F = wild(ctx), eye = room.eye || [0, 0, 3.4], T = sig.tension, D = sig.dropFade(1.2);
    if (store.held !== room) {
      store.held = room; store.holds = holds(room); const M = homeWall(room), mi = room.views.indexOf(M); const S = add(add(M.O, mul(M.U, 0.5)), mul(M.V, 0.42)); store.home = add(eye, mul(sub(S, eye), 1.12)); store.size = clamp(0.5 * Math.min(M.size[1] * 0.56, M.size[0] * 0.42), 0.15, 0.66);
      const flat = (p) => { const d = sub(p, eye); return [d[0] / -d[2], d[1] / -d[2]]; }, c = flat(store.home), n = room.views.length; store.angle = (h) => { const q = flat(h.p); return Math.atan2(q[1] - c[1], q[0] - c[0]); };
      store.arms = Array.from({ length: 8 }, (_, i) => ({ want: (i + 0.5) / 8 * TAU, surf: i < n ? i : -1, from: null, to: null, at: -99, r: hash(i + seed * 50) }));
      for (const a of store.arms) if (a.surf >= 0) { const own = store.holds.filter((h) => h.i === a.surf); if (own.length && a.surf !== mi) { const h = own[Math.floor(a.r * own.length)]; a.want = store.angle(h); } else a.surf = -1; }
      for (const a of store.arms) a.from = a.to = this.grip(store, a, 0.5);
    }
    const beat = Math.floor(sig.beat); if (beat !== store.beat) { store.beat = beat; const quick = sig.state === 'peak' || sig.state === 'drop' ? 2 : sig.state === 'break' ? 0 : 1; for (let k = 0; k < Math.max(quick, beat % 2 ? 0 : 1); k++) { const a = store.arms[(beat * (quick > 1 ? 3 : 1) + k * 4) % 8]; if (sig.beat - a.at > 1.6) { a.from = a.to; a.to = this.grip(store, a, hash(beat * 3.3 + k)); a.at = sig.beat; } } }
    const K = store.size * (1 + 0.05 * Math.sin(sig.bar * Math.PI) + 0.07 * sig.kick * sig.energy + 0.12 * D - 0.12 * T), C = add(store.home, [0.12 * Math.sin(sig.flow * 0.31), 0.06 * Math.sin(sig.flow * 0.43 + 1), 0.05 * Math.sin(sig.flow * 0.27)]), f = norm(sub(eye, C)), S = norm(cross([0, 1, 0], f)), U = cross(f, S), at = (x, y, z) => add(C, add(add(mul(S, x * K), mul(U, y * K)), mul(f, z * K))); store.body = C;
    // the bag of a body, leaning back and breathing
    const sway = 0.16 * Math.sin(sig.flow * 0.4), puff = 1 + 0.09 * Math.sin(sig.bar * TAU) + 0.1 * D; F.loft(0, (t) => ({ p: bez(at(0, -0.62, 0.42), at(0, -0.1, 0.62), at(sway, 0.62, 0.36), at(sway * 2.6, 1.62, -0.35), t), r: K * curve([0.05, 0.62, 0.78, 0.72, 0.66, 0.74, 0.92, 1.0, 0.96, 0.8, 0.5, 0.04], t) * (t > 0.4 ? puff : 1), w: 1.06, a: 0.92, b: 0.92, x: t * 26, hue: 0 }), { kind: 0, id: 0, up: f });
    const look = norm(add(mul(f, 1), [0.5 * Math.sin(sig.flow * 0.23 + 1) + 0.3 * Math.sin(Math.floor(sig.beat / 4) * 2.1), 0.22 * Math.sin(Math.floor(sig.beat / 4) * 1.3), 0])); for (const k of [-1, 1]) { const e = at(k * 0.66, -0.02, 0.86); F.eye(e, norm(add(look, mul(S, k * 0.42))), K * 0.235, { id: 3, up: U, wide: 0.25 + 0.75 * D + 0.25 * sig.kick * sig.energy, lid: byBeat(sig.beat + 0.7, 16) > 0.965 ? 0.96 : 0.16 + 0.1 * T }); F.loft(1, (t) => { const a = lerp(-0.4, Math.PI + 0.4, t); return { p: add(e, add(mul(S, Math.cos(a) * K * 0.25), add(mul(U, Math.sin(a) * K * 0.21), mul(f, K * 0.1)))), r: K * 0.085 * (0.6 + 0.4 * Math.sin(t * Math.PI)), x: t * 9 }; }, { kind: 0, id: 1 }); }
    for (let i = 0; i < 8; i++) this.arm(F, ctx, store.arms[i], i, { at, S, U, f, K, T, D }); F.upload();
  },
  grip(store, a, r) { let best = store.holds[0], bs = -1e9; store.holds.forEach((h, j) => { if (a.surf >= 0 && h.i !== a.surf) return; const da = Math.abs(((store.angle(h) - a.want + Math.PI * 3) % TAU) - Math.PI), far = len(sub(h.p, store.home)), s = -da * 1.7 + Math.min(far, 1.7) * 0.7 + hash(j * 1.7 + r * 91) * 1.1; if (far > store.size * 1.35 && s > bs) { bs = s; best = h; } }); return best; },
  arm(F, ctx, a, i, { at, S, U, f, K, T, D }) {
    const { sig, store } = ctx, e = smoothstep(0, 1.35, sig.beat - a.at), h = Math.sin(e * Math.PI), G = mad(v3lerp(a.from.p, a.to.p, e), f, h * 0.34), n = norm(v3lerp(a.from.n, a.to.n, e)), ang = (i + 0.5) / 8 * TAU, out = [Math.cos(ang), Math.sin(ang)], b = at(out[0] * 0.5, -0.42 + out[1] * 0.34, 0.42);
    const b1 = add(b, add(add(mul(S, out[0] * K * 1.1), mul(U, out[1] * K * 0.9)), mul(f, K * (0.7 + 0.3 * Math.sin(sig.flow * 0.5 + i))))), g1 = add(G, mul(n, 0.3 + 0.2 * h)), N = 168, P = (store.path ||= Array.from({ length: 8 }, () => [])), Q = P[i]; const cut = 0.6;
    for (let k = 0; k < N; k++) { const t = k / (N - 1); if (t <= cut) Q[k] = bez(b, b1, g1, G, t / cut); else { const p = Q[k - 1], was = k > cut * N + 1.5 ? store.dir[i] : ((store.dir ||= [])[i] = norm(sub(Q[k - 1], Q[k - 2]))); if (!was.curl) { let d = norm(sub(was, mul(n, dot(was, n) * 0.85))); d.axis = norm(add(cross(d, n), mul(n, 0.5 * Math.sin(i * 2.4)))); d.curl = true; store.dir[i] = d; }
      const d = store.dir[i], u = (t - cut) / (1 - cut), turn = (0.03 + 0.155 * u * u * (1 + 0.35 * Math.sin(sig.beat * Math.PI * 0.5 + i) + 0.5 * T + 0.3 * h)) * (i % 2 ? 1 : -1), ax = d.axis, c = Math.cos(turn), s = Math.sin(turn), nd = norm(add(add(mul(d, c), mul(cross(ax, d), s)), mul(ax, dot(ax, d) * (1 - c) + 0.004))); nd.axis = ax; nd.curl = true; store.dir[i] = nd; Q[k] = add(p, mul(nd, 0.0125 * (0.7 + 0.5 * a.r) * (1 - 0.35 * u) * Math.min(1.5, K / 0.4))); } }
    let sum = 0; F.loft(0, (t) => { const k = Math.round(t * (N - 1)), wob = 0.055 * smoothstep(0, 0.3, t) * (1 - 0.55 * t) * Math.sin(t * 11 - sig.beat * Math.PI * 0.5 + i * 1.7) * (0.4 + sig.energy), p = mad(mad(Q[k], S, wob * Math.abs(out[1]) + wob * 0.4), U, wob * Math.abs(out[0])), r = K * (0.29 * (1 - t) ** 1.15 + 0.012) * (1 + 0.1 * D); if (k) sum += len(sub(p, store.lastP)) / r; store.lastP = p; const tw = 0.7 + 3.4 * t + 0.4 * Math.sin(sig.flow * 0.3 + i), fe = toEye(ctx, p, 1); return { p, r, up: add(mul(fe, Math.cos(tw)), mul(S, Math.sin(tw) * (i % 2 ? 1 : -1))), x: sum, w: 1.06, b: 0.72, hue: i * 0.035 }; }, { kind: 1, id: i, keep: 0.3 });
  },
  uniforms: ({ store }) => ({ uGround: store.floor ?? -99, uBody: [...(store.body || [0, 0, 0]), store.size || 0.5] }),
  after(ctx, target, view, whole) { drawFlesh(ctx, target, view, whole, { key: 'kraken', skin: KRAKEN, floor: ctx.store.floor, far: 5, lamp: [0.5, 1.7, 1.8, 2.6] }); },
  skin: (e) => skinProgram(e, 'kraken', KRAKEN), dispose: drop, glsl: ABYSS,
};
const v3lerp = (a, b, t) => [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * t);

// ---- whale ---------------------------------------------------------------------------
const WHALE = `
vec3 inside(vec3 p, vec3 rd, float id){ // a galaxy, seen through the skin
  vec3 c = vec3(0.); vec3 q = p * .9 + rd * .35 + id * 3.; float a = fbm(q * 1.7 + vec3(0., 0., uTime * .03)), b = fbm3(q * 3.1 + a * 2.4); c += hot(a * 1.5 + b * .5 + uPhrase + uG[4]) * pow(b, 2.4) * 2.4 + hot(a + .45 + uPhrase) * pow(a, 4.) * 2.2;
  for (int i = 0; i < 4; i++) { float z = .25 + .5 * float(i), k = 13. + 9. * float(i); vec3 s = (p + rd * z) * k, g = floor(s); float h = h31(g + id * 9.); vec3 o = fract(s) - .5 - .5 * (vec3(h31(g + 5.), h31(g + 17.), h31(g + 29.)) - .5); float d = length(o - rd * dot(o, rd)); c += mix(vec3(1.), hot(h * 7.), .5) * step(.8, h) * exp(-d * d * 190.) * (1.4 + 1.2 * sin(uTime * 3. + h * 90.) + 2.5 * uHat) * .9; }
  return c; }
vec3 skin(vec3 n, vec3 rd){
  int k = vK.x; float id = float(vK.y), v = fract(vS.y + .5) - .5, side = abs(v) * 2., s = vX.z; if (k == 4) return iris(n, rd, 0., vX.y, id) * .8;
  float hue = uPhrase + uG[4] + id * .2, nv = sat(dot(n, -rd)), rim = pow(1. - nv, 2.2); vec3 c = inside(vW, refract(rd, n, .8), id) * (.2 + .5 * nv), m = n;
  if (k == 0) { float pleat = smoothstep(.62, .7, side) * smoothstep(.62, .5, s) * smoothstep(.02, .08, s), g = abs(fract(side * 21.) - .5) * 2.; c = mix(c, c * .5 + hot(hue + .3 + side) * (.12 + .5 * pow(g, 5.)) * (.6 + .8 * uPulse), pleat); float jaw = smoothstep(.012, .0, abs(side - .5 - .1 * sin(s * 9.)) - .002) * smoothstep(.27, .22, s); c = mix(c, vec3(.0), jaw * .8);
    for (int i = 0; i < 3; i++) { float y = .3 + .13 * float(i) + .03 * sin(s * 14.), w = s * 46.; float d = length(vec2((side - y) * 6., (fract(w) - .5) * .5)); float on = pow(fract(-uBeat * .25 + s * 1.2 + float(i) * .1), 5.); c += hot(hue + .5 + s) * smoothstep(.13, .02, d) * (.5 + 4. * on) * smoothstep(.98, .8, s); } // lights along its side, running nose to tail
    c += hot(hue + .15) * smoothstep(.62, .8, noise(vec2(vS.y * 40., s * 60.))) * .12; }
  else { float ray = .5 + .5 * sin(v * 90.); c += hot(hue + vS.x * .6) * (.08 + .2 * ray * vS.x); }
  c += mix(hot(hue + .55 + nv * .5), uPal[4], .3) * rim * (.5 + .8 * uPulse); vec3 r = reflect(rd, n); c += env(r) * (.02 + .35 * pow(1. - nv, 5.)); return c; }`;
const COSMOS = `
uniform float uGround;
vec3 hot(float x){ return mix(.5 + .5 * cos(TAU * (x + vec3(0., .33, .67))), cyc(x) * 1.35, .5); }
vec3 space(vec3 rd){
  vec3 q = rd * 2.1 + vec3(uFlow * .02, 0., 7.); float a = fbm(q + vec3(0., 0., uFlow * .015)), b = fbm(q * 2.3 + a * 1.8), l = pow(sat(b * 1.35 - .28), 2.); vec3 c = hot(a * 1.3 + uPhrase + uG[5]) * l * (.55 + .5 * uPulse) + uPal[3] * .16;
  for (int i = 0; i < 3; i++) { vec3 s = rd * (24. + 26. * float(i)), g = floor(s); float h = h31(g); vec3 o = fract(s) - .5; float d = length(o - rd * dot(o, rd)); c += mix(vec3(1.), hot(h * 5.), .5) * step(.93, h) * exp(-d * d * 70.) * (.8 + uHat * 2. + .5 * sin(uTime * 2. + h * 80.)); }
  vec3 pc = normalize(vec3(.55 * (uG[6] > .5 ? 1. : -1.), .32, -1.)); float R = .3, cd = dot(rd, pc), d = acos(clamp(cd, -1., 1.)); // a world with rings
  vec3 ux = normalize(cross(pc, vec3(.2, 1., .1))), uy = cross(ux, pc); vec2 w = vec2(dot(rd, ux), dot(rd, uy)) / max(cd, .01); if (cd > 0.) {
    vec2 e = rot(.45) * w; e.y /= .24; float rr = length(e); vec3 ring = hot(rr * 1.4 + uPhrase) * smoothstep(.36, .4, rr) * smoothstep(.72, .66, rr) * (.4 + .6 * noise(vec2(rr * 70., 1.))) * (.5 + .5 * uPulse) * 1.1; bool front = (rot(.45) * w).y < 0.;
    if (length(w) < R) { vec2 z = w / R; vec3 n = vec3(z, sqrt(max(0., 1. - dot(z, z)))); float band = fbm(vec3(n.x * .6 + uFlow * .03, n.y * 5.5 + .8 * fbm3(n * 3. + uFlow * .04), 3.)); vec3 pl = hot(band * 1.6 + uPhrase + .2) * (.1 + 1.1 * sat(dot(n, normalize(vec3(-.6, .5, .5))))); c = pl + hot(uPhrase + .6) * pow(1. - n.z, 3.) * .9; } else c += hot(uPhrase + .6) * exp(-(length(w) - R) * 16.) * .25;
    if (length(w) > R || front) c = mix(c, ring, sat(lum(ring) * 2.2)); }
  return c; }
vec3 scene(){ if (uGround > -50. && uN.y > .5 && RD.y < -.001) { vec3 p = RO + RD * ((uGround - RO.y) / RD.y), n = normalize(vec3(.04 * sin(p.x * 8. + uFlow * 1.4 + 3. * noise(p * 2.)), 1., .04 * cos(p.z * 9. - uFlow * 1.2))); n = normalize(n + vec3(p.x, 0., p.z) * .15 * shock(length(p.xz), 1.8, .1)); vec3 r = reflect(RD, n); return space(normalize(vec3(r.x, abs(r.y), r.z))) * .6 + hot(length(p.xz) * .3 + uPhrase) * shock(length(p.xz), 1.8, .04) * .25; } return space(RD); }`;
/** `pos(s)`: where on the road; `L` nose to tail. */
function cetacean(F, ctx, { pos, s0, L, id = 0, lag = 0 }) {
  const { sig } = ctx, ph = sig.beat * Math.PI * 0.5 - lag, kick = 0.65 + 0.6 * sig.energy, W = [0, 1, 0], frame = (t) => { const s = s0 - t * L, q = pos(s), T = norm(sub(pos(s + 0.04), pos(s - 0.04))), S = norm(cross(T, W)), U = cross(S, T), heave = kick * L * (0.012 + 0.085 * t * t) * Math.sin(ph - t * 2.5); return { p: mad(q, U, heave), T, S, U }; }, R = L * 0.152;
  F.loft(0, (t) => { const f = frame(t); return { p: f.p, r: R, up: f.U, w: curve([0.03, 0.4, 0.7, 0.9, 1, 1, 0.93, 0.78, 0.56, 0.36, 0.2, 0.12], t), a: curve([0.03, 0.32, 0.54, 0.74, 0.86, 0.86, 0.78, 0.64, 0.48, 0.36, 0.25, 0.13], t), b: curve([0.03, 0.46, 0.84, 1.04, 1.06, 0.98, 0.84, 0.64, 0.45, 0.31, 0.2, 0.12], t), x: t }; }, { kind: 0, id, keep: 1 });
  const wing = (o, dir, back, up, span, chord, bend, grade = 1) => F.loft(grade, (t) => ({ p: add(add(o, mul(dir, span * t)), add(mul(back, span * (0.12 * t + 0.62 * t * t)), mul(up, bend * span * t * t))), r: chord * curve([0.62, 0.95, 1, 0.92, 0.72, 0.42, 0.03], t), w: 1, a: 0.1 * (1 - 0.6 * t) + 0.02, b: 0.1 * (1 - 0.6 * t) + 0.02, up, x: t }), { kind: 1, id, keep: 1 });
  const tail = frame(0.99), prev = frame(0.93), Tb = norm(sub(tail.p, prev.p)), Ut = norm(cross(tail.S, Tb).map((v) => -v)), flap = 0.55 * Math.cos(ph - 2.6) * kick; for (const k of [-1, 1]) wing(mad(tail.p, Tb, -0.02 * L), mul(tail.S, k), Tb, Ut, L * 0.165, L * 0.058, -flap);
  const chest = frame(0.3); for (const k of [-1, 1]) { const row = Math.sin(ph * 0.5 + 0.6), d = norm(add(mul(chest.S, k * 0.9), mul(chest.U, -0.42 + 0.3 * row))); wing(add(chest.p, add(mul(chest.S, k * R * 0.86), mul(chest.U, -R * 0.42))), d, mul(chest.T, -1), norm(add(chest.U, mul(chest.T, 0.25 * row))), L * 0.25, L * 0.042, -0.3 + 0.35 * row); }
  const fin = frame(0.66); F.loft(1, (t) => ({ p: add(fin.p, add(mul(fin.U, R * (0.6 + 0.42 * t)), mul(fin.T, -L * 0.05 * t * t))), r: L * 0.034 * (1 - t) ** 0.6, w: 1, a: 0.16, b: 0.16, up: fin.S, x: t }), { kind: 1, id, keep: 1 });
  const eye = frame(0.155); for (const k of [-1, 1]) F.eye(add(eye.p, add(mul(eye.S, k * R * 0.66), mul(eye.U, -R * 0.12))), norm(add(mul(eye.S, k), mul(eye.T, 0.25))), L * 0.0135, { id: 2, up: eye.U, wide: 0.6 });
}
export const whale = {
  id: 'whale', trip: 0.8, oil: 0.7, glow: 0.75, name: 'Star whale', about: 'A whale with a galaxy inside it swims through the walls, and its young follow',
  roles: { break: 1.1, intro: 1, groove: 0.8, build: 0.6, drop: 0.6, peak: 0.5, silence: 0.6 }, traits: { scale: 1, detail: 0.8, motion: 0.4, light: 0.6, organic: 0.9 }, mesh: true, steady: 0.4, grounded: true,
  step(ctx) {
    const { sig, g, store, dt } = ctx, F = wild(ctx, { near: 0.9, deep: 1.3, more: 0.6 }); store.go += dt * stride(sig, 0.44); const L = clamp(ctx.wide * 1.45, 1.3, 3.2) * (0.9 + 0.35 * g[2]);
    const pos = (s) => { let p = [0, 0, 0]; for (let k = -3; k <= 3; k++) p = add(p, store.road.at(s + k * L * 0.13)); return mul(p, 1 / 7); }; // too big to turn sharply
    cetacean(F, ctx, { pos, s0: store.go, L, id: 0 }); const n = 1 + Math.floor(g[3] * 2.99); for (let i = 0; i < n; i++) { const off = [0.34 * L * Math.sin(i * 2.3 + sig.flow * 0.11), (0.26 + 0.05 * Math.sin(sig.flow * 0.3 + i)) * L * (i % 2 ? -1 : 1), 0.16 * L * Math.cos(i * 1.9)]; cetacean(F, ctx, { pos: (s) => add(pos(s), off), s0: store.go - L * (0.5 + 0.42 * i) + 0.2 * Math.sin(sig.flow * 0.2 + i), L: L * (0.36 - 0.05 * i), id: i + 1, lag: 1.1 + i }); }
    F.upload();
  },
  uniforms: ({ store }) => ({ uGround: store.floor ?? -99 }),
  after(ctx, target, view, whole) { drawFlesh(ctx, target, view, whole, { key: 'whale', skin: WHALE, floor: ctx.store.floor, far: 7 }); }, skin: (e) => skinProgram(e, 'whale', WHALE), dispose: drop, glsl: COSMOS,
};

// ---- dragon --------------------------------------------------------------------------
const DRAGON = `
uniform float uGirth;
vec3 skin(vec3 n, vec3 rd){
  int k = vK.x; float v = vS.y, side = abs(fract(v + .5) - .5) * 2., s = vS.z, hue = uPhrase + uG[4] + vX.x; vec3 gold = mix(vec3(1., .66, .2), hot(hue + .5), .35);
  if (k == 4) return iris(n, rd, 1., vX.y, 1.) + gold * .4; if (k == 7) { float nv = sat(dot(n, -rd)); return hot(vS.x + uTime * .1 + uPhrase) * (.4 + 1.4 * nv) + vec3(1.) * pow(nv, 3.) * (1.4 + 2. * uPulse); } if (k == 3) return flesh(n, rd); if (k == 5) return horn(n, rd) + gold * .18 * pow(1. - sat(dot(n, -rd)), 2.);
  if (k == 6) { // hair and fins: fire that has forgotten it is fire
    float a = vX.z, f = .6 + .4 * sin(v * TAU * 3. + s * 30.); return hot(hue + .5 * a - uTime * .15 + s * .1) * (.25 + 1.1 * (1. - a)) * f * (.8 + .6 * uPulse) + ramp(1.1 - a) * .35; }
  if (k == 8) { float h = cos(v * TAU), t = fract(s / uGirth * .42), top = .22 + .78 * pow(1. - abs(t * 2. - 1.), .7) ; if (h > top || h < -.2) discard; float ray = .5 + .5 * sin(s / uGirth * 34.); vec3 c = hot(hue + .5 + h * .35 + s * .05 - uTime * .1) * (.25 + .9 * smoothstep(top - .35, top, h)) * (.55 + .6 * ray); return c * (.8 + .7 * uPulse); }
  if (k == 2 && abs(fract(v + .5) - .5) < .22) return flesh(n, rd); if (k == 1 && side > .62) return flesh(n, rd);
  float N = k == 0 ? 26. : k == 9 ? 14. : 16., dens = N / (TAU * uGirth) / 1.05 * (k == 9 ? 1.8 : 1.), belly = k == 0 ? smoothstep(.66, .7, side) : 0.; vec2 q = vec2(v * N, s * dens); q.x += .5 * mod(floor(q.y), 2.); vec2 c = floor(q), f = fract(q) - .5; float w = max(fwidth(q.y), 1e-3), crisp = smoothstep(.9, .3, w), d = length(vec2(f.x, f.y * .7 + .22)), rim = smoothstep(.36, .5, d), h = h21(c);
  float bs = s * dens * .42, bf = fract(bs) - .5, run = pow(fract(-uBeat * .25 + s * .12), 6.); vec3 a = hot(hue + s * .035 + side * .16 + (h - .5) * .06) * (.45 + .35 * h); a = mix(a, gold, .85 * rim * crisp); a = mix(a, gold * (.65 + .35 * smoothstep(.5, .35, abs(bf))), belly);
  vec3 m = bump(n, normalize(vT), mix(vec2(f.x * 1.5, (f.y + .2) * 1.3) * smoothstep(.1, .5, d), vec2(0., bf * 1.7), belly) * crisp); vec3 o = lit(a, m, rd, .18, .62, mix(1., .55, rim * crisp * (1. - belly))); o += hot(hue + s * .035) * run * 1.8 * (1. - rim) * (1. - belly) + film(sat(dot(m, -rd)), .8) * pow(1. - sat(dot(m, -rd)), 2.) * .4; return o; }`;
const CLOUDS = `
uniform float uGround; uniform vec3 uPearl;
vec3 hot(float x){ return mix(.5 + .5 * cos(TAU * (x + vec3(0., .33, .67))), cyc(x) * 1.35, .5); }
/** Clouds the way they are carved on temples: curls inside curls, each with a lit edge. */
vec4 curls(vec2 p, float k){
  vec2 id = floor(p); float best = 0., z = -9.; vec3 col = vec3(0.); for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = id + vec2(x, y), o = g + .5 + .32 * (h22(g + k) - .5), q = p - o; float h = h21(g + k * 3.), R = .62 + .22 * h, r = length(q); if (r > R) continue; float zz = h + g.y * -.35; if (zz < z) continue; float a = atan(q.y, q.x) * (h > .5 ? 1. : -1.), sp = fract(log(r / R + .02) * -1.05 + a / TAU + uFlow * .035 * (h > .5 ? 1. : -1.)); z = zz; float e = smoothstep(.0, .09, sp) * smoothstep(1., .72, sp); col = hot(uPhrase + h * .3 + .4 * r / R + k * .13) * (.05 + .22 * sp * sp) + mix(uPal[4], hot(uPhrase + h), .5) * smoothstep(.1, .0, abs(sp - .97)) * .32 + uPal[4] * smoothstep(.05, .0, R - r) * .25; col *= .5 + .5 * e; best = smoothstep(R, R - .02, r); }
  return vec4(col, best); }
vec3 sky(vec3 ro, vec3 rd){
  vec3 c = mix(uPal[3] * .35, hot(uPhrase + .55) * .12, smoothstep(-.3, .6, rd.y)); vec2 m = rd.xy / max(-rd.z, .05) - vec2(.5 * (uG[6] - .5), .34); float r = length(m); c += hot(uPhrase + .1) * exp(-r * 3.) * .35; float crater = fbm(vec3(m * 11., 2.)); c = mix(c, mix(uPal[4], hot(uPhrase + .2 + crater * .4), .55) * (.1 + .75 * crater * crater) * (.7 + .5 * uPulse), smoothstep(.155, .15, r)); c += hot(uPhrase + r * 2. - uFlow * .1) * smoothstep(.012, .0, abs(fract(r * 6. - uFlow * .12) - .5) * .16) * exp(-r * 2.6) * .3 * step(.15, r);
  if (rd.z < -.02) for (int i = 0; i < 4; i++) { float z = -4.6 + float(i) * 1.05, t = (z - ro.z) / rd.z; if (t < 0.) continue; vec3 p = ro + rd * t; float k = 1.5 - .12 * float(i); vec2 q = p.xy * k + vec2(uFlow * (.05 + .045 * float(i)) * (mod(float(i), 2.) < .5 ? 1. : -1.) + float(i) * 7., 0.); float line = .95 - .62 * float(i) + .28 * sin(p.x * 1.3 + float(i) * 2.) + .15 * uKick; vec4 l = curls(q, float(i)); float in_ = l.a * smoothstep(line + .5, line - .2, p.y); vec3 near = p - uPearl; l.rgb *= .42 + .16 * float(i) + 3. * exp(-dot(near, near) * 1.6) + 1.2 * uKick * exp(-length(q - vec2(uSeed * 5., 0.)) * .5); c = mix(c, l.rgb, in_); }
  return c; }
vec3 scene(){ if (uGround > -50. && uN.y > .5 && RD.y < -.001) { vec3 p = RO + RD * ((uGround - RO.y) / RD.y); vec4 l = curls(p.xz * 1.9 + vec2(0., uFlow * .1), 9.); vec3 n = p - uPearl; return l.rgb * l.a * (.9 + 2.6 * exp(-dot(n, n) * 1.6)) + hot(length(p.xz) * .3 + uPhrase) * shock(length(p.xz), 1.8, .05) * .3 + uPal[3] * .05; } return sky(RO, RD); }`;
export const dragon = {
  id: 'dragon', trip: 0.7, oil: 0.4, glow: 0.6, name: 'Dragon', about: 'A dragon hunts its pearl through the clouds, off one wall and on to the next',
  roles: { drop: 1.2, peak: 1.1, build: 0.9, groove: 0.8, break: 0.6 }, traits: { scale: 1, detail: 1, motion: 0.8, light: 0.6, organic: 0.9 }, mesh: true, steady: 0.35, grounded: true,
  step(ctx) {
    const { sig, g, store, dt } = ctx, F = wild(ctx, { near: 0.86, deep: 1.4 }), D = sig.dropFade(1.1), beat = sig.beat; store.go += dt * stride(sig, 0.78); const G = store.girth = 0.1 + 0.05 * g[2], L = (6 + 3 * g[3]) * (0.7 + 0.3 * clamp(ctx.wide / 1.8)), s0 = store.go, pos = (s) => store.road.wind(s, 0.2, 1.5), up = (p) => toEye(ctx, p, 0.42);
    const rad = (t) => G * curve([0.72, 0.84, 1.04, 1.12, 1.08, 1.02, 0.96, 0.84, 0.66, 0.44, 0.24, 0.05], t); F.loft(0, (t) => { const s = s0 - t * L, p = pos(s); return { p, r: rad(t), up: up(p), s: -(s - s0), hue: 0 }; }, { kind: 0 });
    F.loft(0, (t) => { const tt = 0.03 + 0.95 * t, s = s0 - tt * L, p = pos(s), T = norm(sub(pos(s + 0.03), pos(s - 0.03))), u0 = up(p), U = norm(sub(u0, mul(T, dot(u0, T)))); return { p: mad(p, U, rad(tt) * 0.72), r: G * (0.95 - 0.35 * tt) * (1 + 0.12 * Math.sin(beat * Math.PI - tt * 9)), up: U, w: 0.07, a: 1, b: 0.3, s: -(s - s0), x: tt }; }, { kind: 8, keep: 1 });
    // legs that paddle the air
    for (const [at, ph] of [[0.17, 0], [0.56, 1.3]]) for (const k of [-1, 1]) { const s = s0 - at * L, p = pos(s), T = norm(sub(pos(s + 0.05), pos(s - 0.05))), u0 = up(p), U = norm(sub(u0, mul(T, dot(u0, T)))), S = cross(T, U), w = beat * Math.PI * 0.5 + ph + (k > 0 ? Math.PI * 0.5 : 0), hip = add(p, add(mul(S, k * G * 0.7), mul(U, -G * 0.35))), knee = add(hip, add(mul(S, k * G * 1.25), add(mul(U, -G * (0.5 + 0.35 * Math.sin(w))), mul(T, -G * 0.9)))), foot = add(knee, add(mul(S, k * G * 0.25), add(mul(U, -G * (1.0 + 0.4 * Math.sin(w + 0.5))), mul(T, G * (1.0 + 0.7 * Math.cos(w)))))); F.loft(1, (t) => ({ p: bez(hip, mad(hip, S, k * G * 0.7), knee, knee, t), r: G * lerp(0.5, 0.26, t), up: U, s: t * G * 3 }), { kind: 9 }); F.loft(1, (t) => ({ p: v3lerp(knee, foot, t), r: G * lerp(0.27, 0.15, t) * (1 + 0.5 * smoothstep(0.8, 1, t)), up: U, s: t * G * 3 }), { kind: 9 });
      const fd = norm(add(mul(T, 0.8), mul(U, -0.5))); for (let c = -1; c <= 1; c++) F.loft(2, (t) => ({ p: add(foot, add(mul(fd, G * 0.75 * t), add(mul(S, c * G * 0.3 * (0.4 + t)), mul(U, -G * 0.45 * t * t + G * 0.16 * Math.sin(t * 3))))), r: G * 0.1 * (1 - t) ** 0.6 }), { kind: 5 }); }
    // the head
    const P0 = pos(s0), f0 = norm(sub(pos(s0 + G * 2), pos(s0 - G * 0.6))), u0 = up(P0), S = norm(cross(f0, u0)), U = norm(cross(S, f0)), gape = clamp(0.22 + 0.28 * Math.exp(-fract(beat * 0.5) * 3) * sig.energy + 0.7 * D + 0.3 * sig.tension), f = norm(mad(f0, U, 0.12 + 0.14 * gape)), h = G * 1.12, Lh = h * 4.1, at = (x, y, z) => add(P0, add(mul(f, z), add(mul(S, x), mul(U, y)))), o = { up: U, keep: 1 };
    F.loft(1, (t) => ({ p: at(0, h * (0.08 + 0.3 * Math.sin(t * 2.4) + 0.14 * smoothstep(0.75, 0.95, t)), t * Lh - h * 0.4), r: h, w: curve([0.75, 0.95, 1.2, 1.22, 0.98, 0.72, 0.6, 0.6, 0.66, 0.5, 0.04], t), a: curve([0.8, 0.86, 1.0, 1.08, 0.72, 0.5, 0.44, 0.46, 0.56, 0.4, 0.03], t), b: curve([0.75, 0.5, 0.26, 0.2, 0.2, 0.2, 0.2, 0.2, 0.18, 0.12, 0.02], t), s: -t * Lh }), { ...o, kind: 1 });
    const jf = norm(mad(f0, U, -Math.tan(0.12 + gape * 0.75))), jb = at(0, -h * 0.12, h * 0.4), jaw = (z, x = 0, y = 0) => add(jb, add(mul(jf, z), add(mul(S, x), mul(U, y)))); F.loft(1, (t) => ({ p: jaw(t * Lh * 0.8), r: h, w: curve([0.6, 0.95, 1.0, 0.76, 0.56, 0.5, 0.48, 0.34, 0.03], t), a: 0.09, b: curve([0.5, 0.52, 0.42, 0.34, 0.3, 0.3, 0.3, 0.2, 0.02], t), s: -t * Lh }), { ...o, kind: 2 });
    for (const k of [-1, 1]) {
      for (let i = 0; i < 5; i++) { const z = 0.42 + i * 0.115, big = i === 4 ? 1.7 : 1 - 0.12 * Math.abs(i - 2), b = at(k * h * lerp(0.86, 0.44, i / 4), h * (0.12 + 0.12 * (i === 4)), Lh * z); F.loft(2, (t) => ({ p: add(b, add(mul(U, -h * 0.42 * big * t), mul(f, -h * 0.12 * t * t))), r: h * 0.085 * (1 - t) }), { kind: 5 }); const c = jaw(Lh * 0.8 * (0.36 + i * 0.125), k * h * lerp(0.72, 0.34, i / 4), 0); F.loft(2, (t) => ({ p: add(c, mul(U, h * 0.32 * (i === 4 ? 1.6 : 1) * t)), r: h * 0.07 * (1 - t) }), { kind: 5 }); }
      F.eye(at(k * h * 0.82, h * 0.86, Lh * 0.4), norm(add(mul(S, k * 0.8), add(mul(U, 0.35), mul(f, 0.55)))), h * 0.25, { up: U, wide: 0.15 + 0.6 * D + 0.2 * sig.kick }); F.loft(1, (t) => ({ p: add(at(k * h * 0.7, h * 1.05, Lh * 0.52), add(mul(f, -h * 1.5 * t), add(mul(S, k * h * 0.75 * t), mul(U, h * (0.18 * Math.sin(t * 3) + 0.25 * t))))), r: h * 0.17 * (1 - t) ** 0.7, x: t }), { kind: 6 }); // brow
      const hb = at(k * h * 0.5, h * 0.95, Lh * 0.16), hp = (t) => add(hb, add(mul(f, -h * 3.1 * t), add(mul(S, k * h * (0.9 * t + 0.5 * Math.sin(t * 3))), mul(U, h * (1.5 * t - 0.5 * t * t))))); F.loft(1, (t) => ({ p: hp(t), r: h * 0.2 * (1 - t) ** 0.65, hue: 0.1 }), { kind: 5 }); for (const [q, y] of [[0.34, 1.1], [0.62, 0.75]]) F.loft(2, (t) => ({ p: add(hp(q), add(mul(U, h * y * t), mul(f, h * (0.35 - 0.8 * t) * t))), r: h * 0.11 * (1 - t) ** 0.7 }), { kind: 5 }); // antlers
      F.loft(1, (t) => { const s = s0 + Lh * 0.72 - t * 2.4 * (0.8 + 0.4 * hash(k)), near = at(k * h * 0.5, h * 0.35, Lh * 0.86), far = add(pos(Math.min(s, s0 + G)), add(mul(S, k * (0.2 + 0.32 * Math.sin(t * 2.6))), mul(U, 0.16 * Math.sin(t * 7 - beat * Math.PI * 0.5 + k) + 0.1))); return { p: v3lerp(near, far, smoothstep(0, 0.55, t)), r: h * 0.07 * (1 - t) ** 0.6, x: t }; }, { kind: 6 }); // whiskers
    }
    for (let i = 0; i < 34; i++) { const a = (i / 33 - 0.5) * 4.3, r1 = hash(i * 3.1), Ln = 0.55 + 0.75 * r1, b = at(h * 0.8 * Math.sin(a), h * 0.8 * Math.cos(a), h * (0.1 + 0.3 * r1)); F.loft(2, (t) => { const s = s0 - t * Ln, q = pos(s), fly = (0.35 + 0.9 * t) * h * 1.45; return { p: v3lerp(b, add(q, add(mul(S, Math.sin(a + 0.3 * Math.sin(beat * Math.PI * 0.5 + i)) * fly * (1 + 0.5 * t)), mul(U, Math.cos(a) * fly + 0.05 * Math.sin(t * 8 - beat * Math.PI * 0.5 + i)))), smoothstep(0, 0.4, t)), r: h * 0.12 * (1 - t) ** 0.6, w: 1.5, a: 0.6, b: 0.6, x: t, hue: 0.12 * r1 }; }, { kind: 6 }); } // mane
    const lead = s0 + Lh + 0.55 + 0.35 * Math.sin(sig.flow * 0.4) + 0.4 * D, pe = store.pearl = add(pos(lead), [0, 0.05 * Math.sin(beat * Math.PI), 0]); F.eye(pe, [0, 0, 1], G * (0.42 + 0.14 * sig.kick + 0.2 * D), { kind: 7 }); F.upload();
  },
  uniforms: ({ store }) => ({ uGround: store.floor ?? -99, uPearl: store.pearl || [0, 0, 0] }),
  after(ctx, target, view, whole) { const p = ctx.store.pearl; drawFlesh(ctx, target, view, whole, { key: 'dragon', skin: DRAGON, floor: ctx.store.floor, far: 5, lamp: [p[0] * 0.6 + 0.2, p[1] + 0.8, p[2] + 0.9, 1.7], uniforms: { uGirth: ctx.store.girth } }); }, skin: (e) => skinProgram(e, 'dragon', DRAGON), dispose: drop, glsl: CLOUDS,
};
export { bez, hash, rng, roads, v3lerp };
