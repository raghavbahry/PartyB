// Other planets: a fungus world you fly low over, a cloud of moths that knows the way
// round your room, and a wall that looks back.

import { Route, add, drawFlesh, homeWall, lerp, mul, norm, skinProgram, smoothTarget, stride, sub } from './flesh.js';
import { bez, hash, v3lerp } from './deep.js';
import { curve, drop, wild } from './wild.js';
import { fract, smoothstep } from '../core/math.js';
import { surfaceViewProj } from '../map/geometry.js';

const TAU = Math.PI * 2;

// ---- the garden ----------------------------------------------------------------------
const GARDEN = `float hash1(float x){ return fract(sin(x * 91.7) * 4373.5); }
uniform float uGround;
vec3 skin(vec3 n, vec3 rd){
  int k = vK.x; float id = float(vK.y), v = vS.y, u = vS.x, hue = uPhrase + uG[4] + vX.x, nv = sat(dot(n, -rd)); if (k == 4) return iris(n, rd, 0., vX.y, id); vec3 c;
  if (k == 0) { // a mushroom, stem to crown
    float cap = vX.z, wave = pow(fract(-uBeat * .25 + hash1(id)), 4.); vec3 A = hot(hue), B = hot(hue + .42);
    if (cap < .5) { float g = noise(vec2(v * 40., vS.z * 22.)); c = lit(mix(vec3(.6, .55, .5), B, .55) * (.25 + .3 * g), n, rd, .6, 0., sat(.35 + vS.z * 2.)); c += B * (.06 + .5 * pow(sat(u / .5), 6.)) * (.6 + uPulse); return c; } // stem, lit by its own gills
    if (cap < 1.5) { float g = .5 + .5 * cos(v * TAU * 34.); c = B * (.12 + .95 * pow(g, 3.)) * (.55 + 1. * uPulse + 2.2 * wave) ; return c; }
    float up = cap - 2.; vec2 id2; vec2 q = vec2(v * 9., up * 4.2); float d = cellD(q, id2), h = h21(id2 + id), spot = smoothstep(.36, .3, d) * step(.3, h); vec3 m = bump(n, normalize(vT), (vec2(noise(q * 3.) - .5, noise(q * 3. + 9.) - .5)) * .4);
    vec3 a = mix(A * (.3 + .55 * up) + A * .3 * pow(sat(1. - up), 4.), B * 1.1, spot); a *= .75 + .35 * noise(vec2(v * 60., up * 7.)); c = lit(a, m, rd, .24, .05, 1.); c += B * spot * (.35 + .8 * uPulse + 2. * wave) + A * smoothstep(.12, .0, up) * (.6 + 1.4 * wave); c += hot(hue + .2) * pow(1. - nv, 3.) * .5; return c; }
  // the walkers: hide like wet bark with light moving under it
  float run = pow(fract(-uBeat * .25 + vS.z * .3 + id * .1), 6.); vec2 id2; float d = cellD(vec2(v * 10., vS.z * 14.), id2); vec3 a = hot(hue + .1 * h21(id2)) * (.12 + .2 * smoothstep(.0, .5, d)); c = lit(a, bump(n, normalize(vT), vec2(noise(vS.yz * 50.) - .5, 0.)), rd, .3, .2, 1.); c += hot(hue + .45 + vS.z * .05) * smoothstep(.42, .55, d) * (.25 + 2.4 * run + .5 * uPulse); return c + hot(hue + .5) * pow(1. - nv, 2.5) * .5; }`;
const PLANET = `
uniform float uGround, uTravel, uLand;
vec3 hot(float x){ return mix(.5 + .5 * cos(TAU * (x + vec3(0., .33, .67))), cyc(x) * 1.35, .5); }
float cell(vec2 p, out vec2 id){ vec2 g = floor(p), f = fract(p); float d = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), q = o + .15 + .7 * h22(g + o + 11.) - f; float l = dot(q, q); if (l < d) { d = l; id = g + o; } } return sqrt(d); }
vec3 heavens(vec3 rd){
  float h = rd.y; vec3 q = rd * 1.8; float a = fbm(q + vec3(uFlow * .02, 0., 3.)), cur = pow(sat(1. - abs(h - .34 - .16 * sin(rd.x * 3. + a * 3. + uFlow * .1)) * 5.5), 2.); vec3 c = mix(hot(uPhrase + uG[5]) * .34, uPal[3] * .4, smoothstep(.0, .5, h)) * exp(-max(h, 0.) * 2.2); float neb = fbm(q * 2. + a * 2.2 + 5.); c += hot(uPhrase + a * 1.4 + neb * .6 + .3) * pow(sat(neb * 1.5 - .35), 2.) * smoothstep(-.05, .3, h) * (.5 + .4 * uPulse);
  c += hot(uPhrase + a + h * 1.2) * cur * (.35 + .65 * pow(noise(vec2(rd.x * 26. + a * 4., uFlow * .3)), 2.)) * (.6 + .7 * uPulse); // aurora
  for (int i = 0; i < 2; i++) { vec3 s = rd * (30. + 34. * float(i)), g = floor(s); float z = h31(g); vec3 o = fract(s) - .5; float d = length(o - rd * dot(o, rd)); c += mix(vec3(1.), hot(z * 5.), .5) * step(.94, z) * exp(-d * d * 80.) * smoothstep(.0, .3, h); }
  for (int i = 0; i < 3; i++) { float fi = float(i); vec3 pc = normalize(vec3(vec3(-.62, .5, .16)[i] * (uG[6] > .5 ? -1. : 1.), vec3(.33, .5, .2)[i], -1.)); float R = vec3(.3, .1, .06)[i]; vec3 ux = normalize(cross(pc, vec3(.2, 1., .1))), uy = cross(ux, pc); float cd = dot(rd, pc); vec2 w = vec2(dot(rd, ux), dot(rd, uy)) / max(cd, .01) / R; float r = length(w); if (cd < 0.) continue;
    if (r < 1.) { vec3 n = vec3(w, sqrt(1. - r * r)); float b = i == 0 ? fbm(vec3(n.x * .7 + uFlow * .02, n.y * 6. + fbm3(n * 3.), 4.)) : fbm3(n * 5. + fi * 9.); c = hot(b * 1.5 + uPhrase + fi * .3) * (.08 + sat(dot(n, normalize(vec3(.6, .5, .6))))) + hot(uPhrase + .5 + fi * .2) * pow(1. - n.z, 3.); } else c += hot(uPhrase + .5 + fi * .2) * exp(-(r - 1.) * 7.) * .22; }
  return c; }
vec3 scene(){
  float g = uGround > -50. ? uGround : -.92, B = 15.; vec3 ro = RO, rd = RD, cen = vec3(0., g - B, .2), oc = ro - cen; float b = dot(oc, rd), k = b * b - dot(oc, oc) + B * B; if (k < 0. || -b - sqrt(k) < 0.) { float graze = exp(k * .25); return heavens(rd) + hot(uPhrase + uG[5]) * graze * .4; }
  float t = -b - sqrt(k); vec3 p = ro + rd * t, n = normalize(p - cen); vec2 q = vec2(p.x, p.z - uTravel), id; float far = exp(-max(t - 3., 0.) * .28);
  float hgt = fbm(q * 1.3), vein = abs(fbm(q * .9 + 9.) - .5), d = cell(q * 5.5 + hgt * 1.5, id), h = h21(id); vec2 e = vec2(.03, 0.); vec2 s = vec2(fbm(q * 1.3 + e) - hgt, fbm(q * 1.3 + e.yx) - hgt) / e.x; n = normalize(n - vec3(s.x, 0., s.y) * .3); float nl = sat(dot(n, normalize(vec3(-.5, .7, .3)))), px = fwidth(q.x * 5.5) + fwidth(q.y * 5.5);
  vec3 c = hot(uPhrase + uG[4] + hgt * .7 + h * .12) * (.05 + .22 * nl) * (.55 + .45 * smoothstep(.55, .1, d)); c += hot(uPhrase + uG[4] + .4 + h * .3) * smoothstep(.2, .1, d) * step(.55, h) * (.12 + .7 * uPulse * step(.5, fract(h * 7. + floor(uBeat) * .5))) * smoothstep(1.2, .2, px); // polyps that blink in turns
  c += hot(uPhrase + .5 + q.y * .06) * smoothstep(.045, .0, vein) * (.45 + .6 * uPulse); float rr = length(p - vec3(0., g, -.4)); c += hot(rr * .3 - uFlow * .1 + uPhrase) * (shock(rr, 1.9, .06) * .8 + shock(rr, 1.9, .3) * .12); // rivers of light, and the kick rolling out over the hills
  vec3 r = reflect(rd, n); c += heavens(normalize(vec3(r.x, abs(r.y) + .02, r.z))) * pow(1. - sat(dot(n, -rd)), 4.) * .5; return mix(hot(uPhrase + uG[5]) * .3 + uPal[3] * .1, c, far); }`;
export const garden = {
  id: 'garden', trip: 0.8, name: 'Garden planet', about: 'You fly low over another world. Things grow on the beat, and something very tall is walking there',
  roles: { groove: 1, break: 1, intro: 0.9, build: 0.7, drop: 0.8, peak: 0.8 }, traits: { scale: 0.9, detail: 0.9, motion: 0.6, light: 0.5, organic: 1 }, mesh: true, steady: 0.5, grounded: true,
  step(ctx) {
    const { sig, store, dt, g, seed, wide } = ctx, F = wild(ctx), y0 = store.floor ?? -0.92, D = sig.dropFade(1.6), B = 15; store.trip = (store.trip ?? seed * 40) + dt * stride(sig, 0.42); const X = Math.max(2.4, wide * 1.7), span = 9.5, n = 30, floorAt = (x, z) => y0 - B + Math.sqrt(Math.max(1, B * B - x * x - (z - 0.2) ** 2));
    for (let i = 0; i < n; i++) {
      const lane = i / n + 0.031 * hash(i), run = store.trip / span + lane, lap = Math.floor(run), f = run - lap, k = i * 7.13 + lap * 3.77 + seed * 90, z = -7.6 + f * span, side = i % 2 ? 1 : -1, x = side * (lerp(0.42, X, hash(k) ** 0.8) + 0.25 * smoothstep(-1.5, 0.8, z)) * (1 + 0.12 * Math.max(0, -z)), big = 0.42 + 1.25 * hash(k + 1) ** 2, own = fract(sig.beat * 0.5 + hash(k + 2)), hop = Math.exp(-own * 5) * sig.energy;
      const born = smoothstep(0, 0.12, f), H = big * born * (1 + 0.1 * hop + 0.35 * D), R = H * lerp(0.34, 0.62, hash(k + 3)) * (1 + 0.16 * hop - 0.08 * sig.tension), o = [x, floorAt(x, z) - 0.02, z], bend = 0.16 * H * Math.sin(sig.flow * 0.5 + k) , kind = hash(k + 4), dome = kind < 0.4 ? 0.85 : kind < 0.75 ? 0.5 : 1.7, st = R * lerp(0.13, 0.22, hash(k + 5));
      F.loft(1, (t) => { let y, r, cap; if (t < 0.42) { const u = t / 0.42; y = u * H; r = st * (1.5 - 0.75 * Math.sin(u * 2.2)); cap = 0; } else if (t < 0.54) { const u = (t - 0.42) / 0.12; y = H * (1 + 0.012 * u) ; r = lerp(st * 0.85, R, u); cap = 1; } else { const u = (t - 0.54) / 0.46, a = u * Math.PI * 0.5; y = H * 1.012 + R * dome * (0.02 + Math.sin(a) ** 0.9); r = R * Math.max(0.004, Math.cos(a) ** 0.75) * (1 + 0.05 * Math.sin(u * 9)); cap = 2 + u; } const w = y / Math.max(H, 1e-3); return { p: [o[0] + bend * w * w, o[1] + y, o[2] + 0.4 * bend * w * w], r: r * born + 1e-4, x: cap, hue: 0.33 * hash(k + 6), up: [0, 0, 1] }; }, { kind: 0, id: Math.floor(hash(k) * 900), up: [0, 0, 1], keep: 1 });
    }
    // The walkers. Every foot comes down on a beat.
    const walkers = 1 + (g[3] > 0.45 ? 1 : 0); for (let w = 0; w < walkers; w++) {
      const dir = w % 2 ? -1 : 1, pace = 0.34, trek = X * 2 + 4, cx = dir * ((((sig.beat * pace * 0.5 + w * 3.1 + seed * 7) % trek) + trek) % trek - trek / 2), z = -1.15 - w * 1.3, Hb = 1.35 + 0.25 * w + 0.03 * Math.sin(sig.beat * Math.PI), S = [dir, 0, 0], body = [cx, floorAt(cx, z) + Hb, z], id = 200 + w * 40;
      F.loft(1, (t) => ({ p: add(body, [dir * lerp(-0.42, 0.34, t), 0.1 * Math.sin(t * 3 + 0.4) + 0.02 * Math.sin(sig.beat * Math.PI), 0.02 * Math.sin(t * 9 + sig.beat)]), r: 0.17 * curve([0.05, 0.55, 0.9, 1, 0.95, 0.7, 0.42, 0.3], t), w: 1.05, a: 1.1, b: 0.9, hue: 0.1 * w }), { kind: 1, id });
      const nk = add(body, [dir * 0.32, 0.12, 0]), sway = 0.12 * Math.sin(sig.beat * Math.PI * 0.5), hd = add(nk, [dir * (0.52 + 0.08 * sway), 0.42 + sway - 0.25 * D, 0.14]); F.loft(1, (t) => ({ p: bez(nk, add(nk, [dir * 0.28, -0.05, 0]), add(hd, [-dir * 0.3, 0.1, 0]), hd, t), r: lerp(0.055, 0.03, t), hue: 0.1 * w }), { kind: 1, id: id + 1 }); F.loft(1, (t) => ({ p: add(hd, [dir * lerp(-0.07, 0.24, t), 0.02 * Math.sin(t * 3) - 0.09 * t * t, 0]), r: 0.075 * curve([0.4, 0.9, 1, 0.8, 0.5, 0.35, 0.1], t), hue: 0.1 * w }), { kind: 1, id: id + 2 }); F.eye(add(hd, [dir * 0.02, 0.03, 0.06]), norm([dir * 0.3, 0, 1]), 0.032, { id: 5, wide: 0.6 });
      for (let i = 0; i < 6; i++) { F.loft(2, (t) => ({ p: add(add(body, [dir * (-0.36 + 0.1 * i), 0.16, 0]), [-dir * (0.1 + 0.18 * t) * t, (0.34 + 0.12 * Math.sin(i)) * t, 0.05 * Math.sin(t * 5 + sig.beat * Math.PI * 0.5 + i)]), r: 0.018 * (1 - 0.5 * t) + 0.03 * smoothstep(0.86, 1, t), hue: 0.4 }), { kind: 1, id: id + 3 }); }
      for (let i = 0; i < 6; i++) { // six stilts, two at a time
        const gate = i % 3, cyc = sig.beat * 0.5 / 1.5 + gate / 3 + w * 0.17, st = Math.floor(cyc), u = cyc - st, lift = smoothstep(0.62, 1, u), sideZ = i < 3 ? -0.34 : 0.34, step_ = pace * 0.5 * 3, home = cx + dir * lerp(-0.45, 0.45, gate / 2), planted = home - dir * (u - 0.31) * step_, next = planted + dir * step_ * lift, fx = lift > 0 ? next : planted, foot = [fx, floorAt(fx, z + sideZ) + 0.22 * Math.sin(lift * Math.PI), z + sideZ], hip = add(body, [dir * lerp(-0.3, 0.24, gate / 2), -0.04, sideZ * 0.3]), knee = add(mul(add(hip, foot), 0.5), [dir * 0.1, 0.42, sideZ * 0.75]);
        F.loft(1, (t) => ({ p: v3lerp(hip, knee, t), r: lerp(0.048, 0.024, t) + 0.012 * Math.exp(-(((t - 1) * 14) ** 2)), hue: 0.1 * w }), { kind: 1, id: id + 5 + i }); F.loft(1, (t) => ({ p: v3lerp(knee, foot, t), r: lerp(0.026, 0.011, t) + 0.022 * smoothstep(0.95, 1, t), hue: 0.1 * w }), { kind: 1, id: id + 15 + i });
      }
    }
    F.upload();
  },
  uniforms: ({ store }) => ({ uGround: store.floor ?? -99, uTravel: store.trip || 0 }),
  after(ctx, target, view, whole) { drawFlesh(ctx, target, view, whole, { key: 'garden', skin: GARDEN, far: 4.6, lamp: [0.3, 2.1, 2.2, 3.6] }); }, skin: (e) => skinProgram(e, 'garden', GARDEN), dispose: drop, glsl: PLANET,
};

// ---- moths ---------------------------------------------------------------------------
const WINGS = 360, WU = 9, WV = 7;
const mothProgram = ({ gpu, library, head }) => (library['moths.draw'] ||= gpu.program(head.replace('in vec2 vUV;', 'in vec3 vW, vN; in vec3 vQ; flat in vec4 vI; const vec2 vUV = vec2(.5);') + `
vec3 wheel(float x){ return .5 + .5 * cos(TAU * (x + vec3(0., .33, .67))); } vec3 hot(float x){ return mix(wheel(x), cyc(x) * 1.3, .5); }
/** The outline of a moth: a broad fore wing swept to a point, and a round hind wing with a tail. */
float wing(vec2 q, out float part){ vec2 a = q - vec2(.46, .30); a = rot(-.32) * a; float f = length(a * vec2(1.05, 1.9 + .8 * a.x)) - .52, h = length((q - vec2(.30, -.30)) * vec2(1.3, 1.12)) - .37; h = min(h, max(abs(q.x - .34 - .1 * sin(q.y * 6.)) - .045, max(-q.y - .98, q.y + .4))); part = f < h ? 0. : 1.; return min(f, h); }
void main(){ vec3 rd = normalize(vW - uEye), n = normalize(vN); if (dot(n, rd) > 0.) n = -n; vec2 q = vQ.xy; float part, d = wing(q, part), w = fwidth(d); if (d > 0.) discard; float hue = vI.x * .3 + uPhrase + uG[4] + uTime * .02, far = smoothstep(.02, .09, w);
  vec2 c = part < .5 ? vec2(.55, .3) : vec2(.32, -.3); float r = length((q - c) * (part < .5 ? vec2(1., 1.25) : vec2(1.))) * 1.25, a = atan(q.y, q.x + .1), band = fract(-d * 9. + .15 * sin(a * 9.)), vein = smoothstep(.06, .0, abs(fract(a * 3.4) - .5)); vec3 o = hot(hue + part * .22 + length(q) * .35) * (.28 + .5 * smoothstep(-.02, -.3, d));
  o = mix(o, hot(hue + .5) * .9, smoothstep(.25, .1, abs(band - .5)) * smoothstep(-.02, -.05, d) * smoothstep(-.24, -.12, d)); o = mix(o, vec3(.012), vein * .5 * (1. - far)); // then the eye that frightens birds
  o = mix(o, vec3(.01), smoothstep(.215, .2, r)); o = mix(o, hot(hue + .6) * 1.25, smoothstep(.185, .17, r)); o = mix(o, hot(hue + .82) * 1.1, smoothstep(.135, .12, r)); o = mix(o, vec3(.006), smoothstep(.09, .075, r)); o += vec3(1.) * smoothstep(.028, .012, length(q - c - vec2(.022, .03))) * (1. - far);
  o = mix(o, vec3(.015), smoothstep(-.035, -.01, d) * .85); o += hot(hue + .3) * smoothstep(.02, .0, abs(d + .045)) * .5; float body = length(q * vec2(9., 1.15) - vec2(0., .05)); o = mix(o, hot(hue + .5) * .2 * (.6 + .4 * sin(q.y * 70.)), smoothstep(.6, .45, body));
  vec3 L = normalize(vec3(.4, 1.2, 1.6) - vW); float nl = abs(dot(n, L)), nv = abs(dot(n, rd)); o = o * (.3 + .85 * nl) * 1.35 + o * uPulse * .55 + film(nv, .6 + vI.x) * pow(1. - nv, 2.) * .4; o *= exp(-max(length(vW - uEye) - 4.6, 0.) * .4); outColor = vec4(min(o, vec3(30.)), 1.); }`, `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uRoad; uniform mat4 uVP; uniform mat3 uCam; uniform vec3 uCamT, uO, uX, uY; uniform float uGo, uLong, uBeat, uFlow, uSit, uR, uKick, uEnergy, uDrop, uDropAmt, uSd, uTension, uMirror; out vec3 vW, vN, vQ; flat out vec4 vI;
float h(float x){ return fract(sin(x * 127.1 + uSd * 91.) * 43758.5453); }
vec3 road(float s){ float x = fract(s / uLong) * 512.; int i = int(floor(x)); return mix(texelFetch(uRoad, ivec2(i & 511, 0), 0).xyz, texelFetch(uRoad, ivec2((i + 1) & 511, 0), 0).xyz, fract(x)); }
vec3 where(float id, float g, out float near){
  float a = h(id), b = h(id + 9.), c = h(id + 21.), s = g * (.8 + .4 * a) + (a * .55 + floor(b * 3.) / 3.) * uLong; vec3 p = road(s); float th = c * 6.2832 + g * (1.4 + a) , rr = .1 + .42 * sqrt(b); p += rr * vec3(cos(th) * (.7 + .3 * sin(g * 2. + id)), sin(th * 1.13 + a * 5.), .8 * sin(th * .9 + b * 7.)); p.y += .05 * sin(uBeat * 3.1416 + a * 6.);
  // settled: petals of a mandala, each ring turning against the next, breathing with the bar
  float ring = floor(sqrt(id / 2.85)), n0 = 2.85 * ring * ring, cnt = 2.85 * (2. * ring + 1.), k = (id - n0) / cnt, ang = k * 6.2832 + ring * .37 + uFlow * .06 * (mod(ring, 2.) < .5 ? 1. : -1.), R = uR * (.045 + .094 * ring + .03 * floor(ring / 3.)) * (1. + .05 * sin(uBeat * 1.5708 - ring * .7) + .05 * uKick); vec3 q = uO + (uX * cos(ang) + uY * sin(ang)) * R + cross(uX, uY) * (.02 + .012 * sin(id));
  float sit = smoothstep(b * .5, b * .5 + .5, uSit); near = sit; float bl = uDropAmt * exp(-uDrop * 1.1); vec3 away = normalize(q - uO + vec3(a - .5, b - .5, c * 1.4 + .2)) * bl * (1. - exp(-uDrop * 5.)) * (.6 + 2.4 * c); return mix(p, q, sit) + away * (1. - sit * .0); }
void main(){ float id = float(gl_InstanceID >> 1), side = (gl_InstanceID & 1) == 0 ? 1. : -1.; int i = gl_VertexID % ${WU}, j = gl_VertexID / ${WU}; vec2 q = vec2(float(i) / ${WU - 1}. * 1.06, float(j) / ${WV - 1}. * 1.66 - .99);
  float sit, s2, a = h(id), b = h(id + 9.); vec3 p = where(id, uGo, sit), p2 = where(id, uGo + .05, s2), f = p2 - p; f = length(f) > 1e-5 ? normalize(f) : vec3(0., 1., 0.); vec3 out_ = p - uO; vec3 rad = length(out_) > 1e-4 ? normalize(out_) : uY; vec3 N0 = normalize(cross(uX, uY)); f = normalize(mix(f, rad, sit) + 1e-4); vec3 up = normalize(mix(vec3(.25 * sin(id), 1., .55 + .4 * sin(id * 3.)), N0, sit)); vec3 S = normalize(cross(f, up)), U = normalize(cross(S, f));
  float rate = 6.2832 * (1. + floor(a * 2.)), fl = mix(.35 + 1.05 * sin(uBeat * rate + b * 6.), .12 + .2 * sin(uBeat * 1.5708 + a * 6.) + .55 * uKick * step(.6, b), sit), sz = (.088 + .035 * b * b) * mix(1.3, 1.05, sit) * (1. + .4 * step(.985, a)), c = cos(fl), s = sin(fl); vec3 W = S * side * c + U * s; float curl = .16 * q.x * q.x; vec3 w = p + (W * q.x + f * q.y + (U * c - S * side * s) * curl * sin(uBeat * rate - 1. + b * 6.)) * sz;
  vN = normalize(cross(W, f)); if (uMirror > -50.) { w.y = 2. * uMirror - w.y; vN.y = -vN.y; } vW = w; vQ = vec3(q, side); vI = vec4(a, b, sit, id); vec3 piv = vec3(0., 0., -.6); gl_Position = uVP * vec4(transpose(uCam) * (w - piv - uCamT) + piv, 1.); gl_Position.y = -gl_Position.y; }`, 'moths'));

export const moths = {
  id: 'moths', trip: 0.35, oil: 0.5, name: 'Moths', about: 'Hundreds of moths with eyes on their wings pour from wall to wall, and settle into a mandala',
  roles: { break: 1, build: 1, groove: 0.8, drop: 1, peak: 0.7 }, traits: { scale: 0.4, detail: 1, motion: 0.9, light: 0.5, organic: 0.8 }, mesh: true, steady: 0.4, grounded: true,
  step(ctx) {
    const { store, sig, dt, gpu, room, wide } = ctx; if (!store.idx) { const gl = gpu.gl, a = []; for (let j = 0; j < WV - 1; j++) for (let i = 0; i < WU - 1; i++) { const p = j * WU + i, q = p + WU; a.push(p, q, p + 1, p + 1, q, q + 1); } store.vao = gl.createVertexArray(); store.idx = gl.createBuffer(); gl.bindVertexArray(store.vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, store.idx); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(a), gl.STATIC_DRAW); gl.bindVertexArray(gpu.vao); store.n = a.length; }
    if (store.for !== room) { const gl = gpu.gl; store.for = room; const F = store; F.tex ||= gl.createTexture(); const road = new Route(room, wide, ctx.seed, { more: 0.9 }), d = new Float32Array(512 * 4 * 2); for (let i = 0; i < 512; i++) { d.set([...road.at((i / 512) * road.long), 0], i * 4); }
      // where they settle: rings on the biggest wall, spilling over on to the others
      const M = homeWall(room), O = M ? add(M.O, mul(add(M.U, M.V), 0.5)) : [0, 0, 0], h = M ? Math.min(M.size[0], M.size[1]) : 2; store.O = O; store.X = M ? norm(M.U) : [1, 0, 0]; store.Y = M ? norm(mul(M.V, -1)) : [0, 1, 0]; store.R = h; store.long = road.long;
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, F.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 512, 2, 0, gl.RGBA, gl.FLOAT, d); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.REPEAT], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); }
    store.go = (store.go ?? ctx.seed * 5) + dt * stride(sig, 0.75); const phrase = (((sig.bar % 8) + 8) % 8), rest = sig.state === 'break' ? 1 : sig.state === 'build' ? 1 - 0.0 * sig.tension : phrase > 5.2 && sig.state !== 'drop' ? 0.9 : 0; const want = sig.dropAge < 6 ? 0 : rest; store.sit = (store.sit ?? 0) + (want - (store.sit ?? 0)) * (1 - Math.exp(-dt * (want > (store.sit ?? 0) ? 0.9 : 3.4)));
    store.floor = room.floor ? room.floor.y : null;
  },
  uniforms: ({ store, sig }) => ({ uGround: store.floor ?? -99, uSit: store.sit || 0, uLampAt: store.O || [0, 0, 0], uTen: sig.tension }),
  after(ctx, target, view, whole) {
    const { gpu, store, library } = ctx, gl = gpu.gl, p = mothProgram(ctx); if (!p.ready() || !store.tex) return;
    const res = (library.fleshOut ||= gpu.program('#version 300 es\nprecision highp float; in vec2 vUV; out vec4 o; uniform sampler2D uS; uniform vec2 uUse; void main(){ o = textureLod(uS, vUV * uUse, 0.); }', undefined, 'flesh resolve')); const ms = smoothTarget(ctx, target, whole);
    gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo); gl.viewport(0, 0, target.w, target.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); p.use({ ...ctx.common, uEye: view.eye, uVP: surfaceViewProj(view, view.eye), uRoad: store.tex, uO: store.O, uX: store.X, uY: store.Y, uR: store.R, uLong: store.long, uGo: store.go, uSit: store.sit, uSd: ctx.seed, uMirror: -99 }); gl.bindVertexArray(store.vao); const n = Math.round(WINGS * (ctx.q > 0.7 ? 1 : 0.7)) * 2;
    if (store.floor !== null && view.kind === 'floor') { p.set({ uMirror: store.floor }); gl.drawElementsInstanced(gl.TRIANGLES, store.n, gl.UNSIGNED_SHORT, 0, n); p.set({ uMirror: -99 }); } gl.drawElementsInstanced(gl.TRIANGLES, store.n, gl.UNSIGNED_SHORT, 0, n);
    gl.bindVertexArray(gpu.vao); gl.disable(gl.DEPTH_TEST); ms.resolve(target.w, target.h); gpu.bind(target); gpu.blend('alpha'); res.use({ uS: ms.out, uUse: [target.w / ms.w, target.h / ms.h] }); gpu.quad(); gpu.blend(null);
  },
  skin: mothProgram, dispose({ gpu, store }) { const gl = gpu.gl; if (store.tex) gl.deleteTexture(store.tex); if (store.idx) { gl.deleteBuffer(store.idx); gl.deleteVertexArray(store.vao); } store.tex = store.idx = store.for = null; },
  glsl: `
uniform float uGround, uSit, uTen; uniform vec3 uLampAt;
vec3 hot(float x){ return mix(.5 + .5 * cos(TAU * (x + vec3(0., .33, .67))), cyc(x) * 1.35, .5); }
vec3 night(vec3 ro, vec3 rd){ vec3 c = uPal[3] * .16; if (rd.z > -.02) return c; vec2 q = ro.xy + rd.xy * ((-2.6 - ro.z) / rd.z) - uLampAt.xy; float r = length(q), a = atan(q.y, q.x); // a moon they cannot leave alone
  float m = smoothstep(.62, .6, r), cr = fbm(vec3(q * 5., 3.)); c += mix(hot(uPhrase + cr * .7 + uG[5]) * (.12 + .7 * cr * cr) * (.6 + .6 * uPulse), vec3(0.), 1. - m); for (int i = 0; i < 5; i++) { float R = .8 + .34 * float(i) + .05 * sin(uBar * PI - float(i)), n = 6. + 6. * float(i), w = a + uFlow * .07 * (mod(float(i), 2.) < .5 ? 1. : -1.), e = R + .06 * cos(w * n), d = abs(r - e); c += hot(uPhrase + float(i) * .17 + r * .1) * (smoothstep(.02, .0, d) * .6 + smoothstep(.11, .0, d) * .16 * (.5 + .5 * cos(w * n * 2.))) * (.4 + .9 * uPulse) * (.4 + .6 * uSit); }
  c += hot(uPhrase + .4 - r * .15) * exp(-max(r - .6, 0.) * 1.9) * .13 * step(.6, r); return c; }
vec3 scene(){ if (uGround > -50. && uN.y > .5 && RD.y < -.001) { vec3 p = RO + RD * ((uGround - RO.y) / RD.y), n = normalize(vec3(.05 * sin(p.x * 10. + uFlow * 1.5 + 2. * noise(p * 3.)), 1., .05 * cos(p.z * 11. - uFlow))); vec3 r = reflect(RD, n); return night(p, normalize(vec3(r.x, abs(r.y), r.z))) * .6 + hot(length(p.xz) * .3 + uPhrase) * shock(length(p.xz), 1.8, .05) * .25; } return night(RO, RD); }`,
};

// ---- watchers ------------------------------------------------------------------------
export const watchers = {
  id: 'watchers', trip: 0.75, oil: 0.6, name: 'Watchers', about: 'The walls are covered in eyes. They open on the beat and follow a firefly all the way round the room',
  roles: { build: 1, groove: 0.8, break: 0.8, drop: 0.9, peak: 0.8 }, traits: { scale: 0.5, detail: 1, motion: 0.4, light: 0.4, organic: 1 }, still: true,
  step(ctx) { const { store, room, wide, seed, sig, dt } = ctx; if (store.for !== room) { store.for = room; store.road = new Route(room, wide, seed, { near: 0.98, deep: 1.02, more: 1.2 }); } store.go = (store.go ?? seed * 5) + dt * stride(sig, 0.85); const p = store.road.at(store.go); store.at = p; let best = 1e9, flat = [0, 0]; for (const v of room.views) { const e = v.eye || room.eye, d = sub(p, e), k = d[0] * v.N[0] + d[1] * v.N[1] + d[2] * v.N[2], o = sub(v.O, e), t = (o[0] * v.N[0] + o[1] * v.N[1] + o[2] * v.N[2]) / (Math.abs(k) < 1e-5 ? 1e-5 : k); if (t <= 0) continue; const q = sub(add(e, mul(d, t)), v.O), u = (q[0] * v.U[0] + q[1] * v.U[1] + q[2] * v.U[2]) / (v.size[0] ** 2), w = (q[0] * v.V[0] + q[1] * v.V[1] + q[2] * v.V[2]) / (v.size[1] ** 2), off = Math.max(Math.abs(u - 0.5), Math.abs(w - 0.5)); if (off < best) { best = off; flat = [v.flatO[0] + v.flatU[0] * u + v.flatV[0] * w, v.flatO[1] + v.flatU[1] * u + v.flatV[1] * w]; } } store.fly = store.fly ? store.fly.map((x, i) => x + (flat[i] - x) * Math.min(1, dt * 9)) : flat; },
  uniforms: ({ store }) => ({ uFly: store.fly || [0, 0] }),
  glsl: `
uniform vec2 uFly;
vec3 hot(float x){ return mix(.5 + .5 * cos(TAU * (x + vec3(0., .33, .67))), cyc(x) * 1.35, .5); }
/** One eye: q from -1 to 1 across it. */
vec3 eye(vec2 q, vec2 at, float id, float open, float px, float who){
  float hue = uPhrase + uG[4] + id * .33, lidT = open * .78 * sqrt(max(0., 1. - q.x * q.x * .96)) , y = q.y, d = lidT - abs(y); vec3 c;
  // skin round the eye, folded, each fold lit from the side
  float r = length(q * vec2(1., 1.35)), fold = sin(max(-d, 0.) * 34. - 1.2), fine = noise(vec2(atan(q.y, q.x) * 14., r * 16.)); c = hot(hue + .5 + r * .22) * (.08 + .3 * smoothstep(1.3, .4, r)) * (.6 + .55 * fold * exp(max(-d, 0.) * -2.2)) * (.65 + .6 * fine); c += hot(hue + .2) * smoothstep(.07, .0, abs(d)) * .4;
  if (d > -px) { vec2 look = clamp((at) * .5, vec2(-.42, -.3), vec2(.42, .3)); look *= min(1., length(at) + .15); vec3 n = vec3(q, sqrt(max(.02, 1.15 - dot(q, q)))); vec2 g = (q - look) / (.52 - .07 * length(look)); float a = atan(g.y, g.x), e = length(g), slit = step(.72, fract(id * 7.3)), wide = .3 + .22 * uDropAmt * exp(-uDrop * .7) + .1 * uTension + .05 * uKick, pr = mix(e / wide, length(g / vec2(.1 + .5 * wide * .6, .78)), slit);
    float fib = noise(vec2(a * 13. + id * 9., e * 2.2)), f2 = noise(vec2(a * 41. + id * 5., e * 6.)), cr = smoothstep(.1, .0, abs(e - .56 - .06 * sin(a * 11. + id))); vec3 ir = hot(hue + .16 * e + .3 * fib) * (.18 + 1.5 * pow(fib * .6 + f2 * .45, 1.8)) + hot(hue + .5) * cr * (.45 + .5 * f2); ir *= smoothstep(1.02, .86, e) * (1.25 - .5 * e); // deep inside the pupil something is turning
    vec3 well = vec3(0.); if (pr < 1.05) { float l = log(max(pr, .02)), s = fract(l * 1.6 + a / TAU * 3. - uFlow * .35 + id), z = fract(l * 1.6 - a / TAU * 3. - uFlow * .3); well = hot(hue + l * .4 - uFlow * .1) * (smoothstep(.12, .0, abs(s - .5)) + smoothstep(.1, .0, abs(z - .5)) * .7) * smoothstep(.04, .5, pr) * (.3 + 1.6 * uDropAmt * exp(-uDrop * .5) + .6 * uPulse) * .7; }
    vec3 w = mix(vec3(.6, .55, .5), hot(hue + .3), .4) * (.1 + .42 * sat(n.z)) * (1. - .5 * smoothstep(.75, 1.1, length(q))); float vn = smoothstep(.035, .0, abs(fbm(q * 5. + id * 20.) - .5)) * smoothstep(.45, 1., length(q)); w = mix(w, vec3(.5, .04, .05), vn * .55); vec3 b = mix(w, ir, smoothstep(1.02, .97, e)); b = mix(b, well, smoothstep(1.04, .97, pr) * step(e, 1.));
    b *= smoothstep(-.02, .26, d) * .85 + .15; b += vec3(1.) * (smoothstep(.12, .07, length(q - vec2(-.24, .26))) * .95 + smoothstep(.05, .02, length(q - vec2(.2, -.2))) * .5); b += uPal[4] * exp(-dot(at, at) * 1.6) * .06; c = mix(c, b, smoothstep(-px, px, d)); }
  // lashes
  float la = q.x * 15. + .8 * q.y * sign(q.x), lash = smoothstep(.16, .0, abs(fract(la) - .5) - .0) * smoothstep(-.34 * open - .02, -.0, d) * step(d, 0.) * step(0., y) * open; c = mix(c, vec3(.004), lash * .85); return c; }
vec3 scene(){
  // big eyes, and small ones wherever there is room between them
  float S = mix(1.35, 2.5, uG[2]); vec2 p = P * S; p += .06 * vec2(sin(p.y * 1.3 + uFlow * .3), cos(p.x * 1.1 - uFlow * .25)); vec3 c = vec3(0.); float best = 9.;
  for (int lv = 0; lv < 2; lv++) { float k = lv == 0 ? 1. : 2.3; vec2 q = p * k * vec2(1., 1.18) + (lv == 0 ? 0. : 3.7); q.x += .5 * mod(floor(q.y), 2.); vec2 id = floor(q), f = fract(q) - .5; float h = h21(id + float(lv) * 50.); if (lv == 0 ? h < .14 : (best < 1.06)) continue; vec2 e = f * vec2(2.16, 2.16); e *= rot((h - .5) * 1.2); e *= .92 + .3 * fract(h * 5.3); vec2 mid = (id + .5); mid.x -= .5 * mod(id.y, 2.); mid = (mid - (lv == 0 ? 0. : 3.7)) / k / vec2(1., 1.18) / S;
    float turn_ = fract(h * 9.7 + floor(uBeat) * .25), blink = smoothstep(.0, .06, abs(fract(uBeat / 8. + h) - .5) - .012), wake = smoothstep(.02, .4, uEnergy + .5 * uTension + .25 - .35 * h * (1. - uTension)), open = blink * wake * (.72 + .28 * exp(-fract(uBeat + h * .0) * 4.) * step(.5, turn_) + .2 * uTension); vec2 at = (uFly - mid) * S * k; float px = fwidth(q.y) * 2.6; vec3 col = eye(e, at, h, clamp(open, 0.02, 1.), px, h); float r = length(e * vec2(1., 1.2)); if (lv == 0) best = r; c = lv == 0 ? col : mix(col, c, smoothstep(1.22, 1.06, best)); if (lv == 0 && r > 1.22) best = 9.; }
  float fd = length(P - uFly); vec3 fl = hot(uFlow * .1 + uPhrase); c *= .72 + 1.5 * exp(-fd * fd * 3.); c += (fl * .02 / (fd * fd + .006) + uPal[4] * smoothstep(.05, .01, fd) * 3.) * (.6 + .7 * uPulse); float flap = abs(sin(uTime * 19.)); vec2 w = P - uFly; w.x = abs(w.x); c += fl * smoothstep(.02, .0, length((w - vec2(.045 * flap + .01, .012)) * vec2(.6 / (flap + .2), 1.)) - .028) * 1.6; return c + hot(fd * .4 + uPhrase) * shock(fd, 1.7, .05) * .4; }`,
};
