// Frame assembly. For every wall: scene -> trails and overlays, in HDR and in that
// wall's own flat space. One perspective-correct warp puts them all into the projector
// image, still in HDR. Glow is added there, across the whole room at once, so light
// spills round corners from one wall to the next. Grading comes last.

import { applyH, clamp, m3, quadHomography, v3 } from '../core/math.js';
import { MAX_CUTS, MAX_SURFACES, SHAPES, soloFrame, solveRoom } from '../map/geometry.js';
import { Sight } from '../map/sight.js';
import { GPU } from './gl.js';
import { HEAD, MAIN } from './lib.glsl.js';
import { SCENES, byId } from '../scenes/index.js';

const BLOOM = 6;

const COMBINE = `${HEAD}
uniform sampler2D uA, uB2, uPrev;
uniform vec2 uUseA, uUseB, uTexA;
uniform float uMix, uWipe, uDecay, uZoom, uSpin, uSharp, uHasB, uOrder;
uniform float uSweep0; uniform vec4 uFront; // where a transition starts (or its direction) and how far it has to go
uniform vec4 uOver;   // contour, grid, room light, shockwave
uniform vec2 uLampP;
vec3 A(vec2 q){ return textureLod(uA, clamp(q, vec2(0.), vec2(1.)) * uUseA, 0.).rgb; }
vec3 sharp(vec2 q){
  vec3 c = A(q); if (uSharp < .01) return c;
  vec2 e = 1. / uTexA; vec3 n = A(q + vec2(0., e.y)), s = A(q - vec2(0., e.y)), r = A(q + vec2(e.x, 0.)), l = A(q - vec2(e.x, 0.));
  vec3 lo = min(c, min(min(n, s), min(r, l))), hi = max(c, max(max(n, s), max(r, l)));
  return clamp(c + (c - .25 * (n + s + r + l)) * uSharp, lo, hi);
}
uniform float uFold; // how many times the picture is folded round its centre; 0 for not at all
vec2 uvOf(vec2 p){ vec2 d = p - uFO; return vec2(dot(d, uFU) / dot(uFU, uFU), dot(d, uFV) / dot(uFV, uFV)); }
float inside(vec2 q){ return step(abs(q.x - .5), .5) * step(abs(q.y - .5), .5); }
vec2 mir(vec2 q){ return 1. - abs(1. - mod(q, 2.)); } // past the edge, the picture carries on as its own reflection
vec3 B(vec2 q){ return textureLod(uB2, clamp(q, vec2(0.), vec2(1.)) * uUseB, 0.).rgb * inside(q); }
/** Broken glass: which piece is this, and how far to its edge. */
vec3 shard(vec2 p){ vec2 g = p * 2.7, i = floor(g), f = fract(g), id = i; float d = 9., e = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), q = o + h22(i + o + 40.) * .92 - f; float l = dot(q, q); if (l < d) { e = d; d = l; id = i + o; } else e = min(e, l); } return vec3(h21(id + 7.), sqrt(e) - sqrt(d), h21(id + 19.)); }
/** Changes with a body to them: the old picture burns, flips, is swept away, sucked in, or smashed. */
vec3 leave(vec3 c, float k){
  vec2 at = uFront.xy, d = P - at; float r = length(d), n = fbm(WP * 2.6 + uSeed * 40.);
  if (uWipe < 7.) { // burns through like paper
    float e = k * 1.35 - n * 1.05 - .12, m = smoothstep(0., .012, e), sp = step(.985, h21(floor(P * 90.) + floor(uTime * 24.))) * smoothstep(.0, .1, e) * smoothstep(.3, .1, e); vec3 b = B(vUV) * (1. - .92 * smoothstep(-.13, -.01, e)); vec3 hot = mix(vec3(2.6, .5, .04), vec3(5., 2.6, .9), noise(WP * 14. + uTime * 3.));
    return mix(b, c, m) + hot * (exp(-abs(e) * 60.) * 1.1 + sp * 1.4); }
  if (uWipe < 8.) { // blocks turn over, a wave of them
    vec2 id = floor(P * 4.5), cc = (id + .5) / 4.5; float ord = .4 * h21(id) + .6 * sat(length(cc - at) / uFront.w), t = sat((k * 1.55 - ord) * 1.9), s = cos(t * PI); vec2 l = P - cc; l.x /= max(abs(s), .03); float in_ = step(abs(l.x), .111); vec2 q = uvOf(cc + l);
    vec3 a = t < .5 ? B(q) : A(q) * inside(q); float lit = .3 + .7 * abs(s), edge = smoothstep(.1, .111, max(abs(l.x), abs(l.y))) * sin(t * PI); return a * in_ * lit + cyc(ord + uPhrase) * edge * 1.6 * in_; }
  if (uWipe < 9.) { // a curtain drawn across, old picture and all
    float pos = (dot(WP, uFront.xyz) + uSweep0) / uFront.w, e = k * 1.5 - pos - .05 * sin(P.y * 2.6 + k * 8.), near = exp(min(e, 0.) * 7.), fold = pos * 58. + 5. * near + sin(P.y * 1.7) * .8; if (e > 0.) return c * smoothstep(0., .07, e) * 1. + c * (1. - smoothstep(0., .07, e)) * .25;
    vec2 q = uvOf(P + normalize(uFront.xy + 1e-4) * near * (.14 + .035 * sin(fold))); return B(q) * mix(1., .35 + .75 * (.5 + .5 * cos(fold)), near) + uPal[4] * pow(.5 + .5 * cos(fold), 12.) * near * .3; }
  if (uWipe < 10.) { // everything falls into one point, and the next world comes out of it
    float R = uFront.w, w = .56; if (k < w) { float a = k / w, z = 1. - a * a * a, g = r / max(z, 1e-3), tw = 3.4 * a * a * exp(-r * 1.2); vec2 q = rot(tw) * d / max(z, 1e-3); float hole = R * a * a * .1; return B(mir(uvOf(at + q))) * smoothstep(1.5 - .9 * a, .9 - .8 * a, r / R) * smoothstep(hole, hole * 1.5 + .01, r) * (1. + 2.5 * a * exp(-r * 4.)) + mix(uPal[0], uPal[4], .6) * exp(-abs(r - hole * 1.3) * 26.) * a * 1.6 * step(g, 99.); }
    float a = (k - w) / (1. - w), e = 1. - pow(1. - a, 3.), rr = R * 1.15 * e; vec2 q = uvOf(at + d / mix(.35, 1., e)); return A(mir(q)) * smoothstep(rr, rr - .08, r) + mix(uPal[1], uPal[4], .6) * exp(-abs(r - rr) * 16.) * 2.2 * (1. - a); }
  // struck: cracks race out from the blow, then the pieces drop
  vec3 o = c, v0 = shard(P); bool got = false;
  for (int i = 0; i < 7 && !got; i++) { float f = float(i) / 6., drop = f * f * 3.; vec2 q = P + vec2(0., drop); vec3 v = shard(q); float hit = length(q - at) / uFront.w, t = max(0., k * 1.5 - .16 - hit * .55 - v.x * .22), fall = t * t * 9.; if (abs(fall - drop) < .09 + drop * .22 || (i == 0 && t <= 0.)) { vec2 p2 = P + vec2(0., fall); if ((shard(p2).x == v.x && inside(uvOf(p2)) > .5) || t <= 0.) { o = B(uvOf(p2)) * (t > 0. ? .8 + .6 * v.z : 1.); float line = smoothstep(.05, .0, shard(p2).y) * smoothstep(0., .1, k * 2.4 - hit); o += mix(uPal[4], vec3(1.), .4) * line * 1.5; got = true; } } }
  return o;
}
void main(){
  setupView();
  vec2 q0 = vUV; if (uFold > .5) { vec2 d = P; float a = atan(d.y, d.x) + uBeat * .1, w = TAU / uFold; a = abs(mod(a, w) - .5 * w); q0 = uvOf(length(d) * vec2(cos(a), sin(a))); q0 = 1. - abs(1. - mod(q0, 2.)); }
  vec3 c = uFold > .5 ? A(q0) : sharp(vUV);
  if (uHasB > .5 && uWipe >= 6.) c = leave(c, uMix);
  else if (uHasB > .5) {
    // The change travels through the room itself, so it runs off one wall, across the
    // floor and up the next without a jump at the seams.
    vec3 b = textureLod(uB2, vUV * uUseB, 0.).rgb; float k = uMix, m, soft = .5 * (1. - k) * k + .015, n = fbm(WP * 2.3 + uSeed * 40.);
    if (uWipe < 1.) m = k;                                                                       // dissolve
    else if (uWipe < 2.) m = smoothstep(0., .14, k * 1.28 - n - .02);                            // spreads like ink through the walls
    else if (uWipe < 3.) m = smoothstep(-soft, soft, k * uFront.w * 1.08 - length(WP - uFront.xyz)); // a sphere growing from the impact
    else if (uWipe < 4.) m = smoothstep(-soft, soft, (k * 1.12 - .06) * uFront.w - uSweep0 - dot(WP, uFront.xyz) + (n - .5) * .12); // a front crossing the room
    else if (uWipe < 5.) m = smoothstep(0., .22, k * 1.25 - uOrder - .03);                       // surface by surface, in step
    else m = smoothstep(0., .25, k * 1.6 - (1. - sat(lum(b) * 1.4)) * .9);                       // brightest first
    float rim = m * (1. - m) * 4.;
    c = mix(b, c, m) + mix(uPal[0], uPal[4], .5) * rim * (uWipe >= 1. && uWipe < 4. ? .55 : 0.);
  }
  // Overlays that belong to the architecture rather than to a scene.
  float d = edgeDist(), in_ = step(d, 0.);
  if (uOver.x > .001) {
    vec2 q = UV * uSize - uSize * .5; float a = atan(q.y, q.x) / TAU;
    float run = pow(.5 + .5 * cos(TAU * (a * 1. - uBeat * .25 + uSurf * .25)), 14.) + pow(.5 + .5 * cos(TAU * (a + uBeat * .25)), 40.);
    float line = .010 / (abs(d + .012) + .006), core = smoothstep(.012, .004, abs(d + .012));
    c += uOver.x * in_ * (cyc(uSurf * .21 + uPhrase) * line * (.09 + .5 * uPulse + 1.3 * run) + uPal[4] * core * (.25 + 1.2 * run + uPulse));
    float inset = abs(fract((d * 5.) + uBeat * .5) - .5); c += uOver.x * uOver.x * in_ * cyc(uPhrase + d) * smoothstep(.04, .0, inset) * exp(d * 5.) * .45 * uEnergy;
  }
  if (uOver.y > .001) {
    vec2 g = abs(fract(P * 4.) - .5), w = fwidth(P * 4.) * .75; float ln = max(smoothstep(.5 - w.x * 1.6, .5, g.x), smoothstep(.5 - w.y * 1.6, .5, g.y));
    vec2 lamp = uLampP; c += uOver.y * mix(uPal[0], uPal[4], .3) * ln * (exp(-dot(P - lamp, P - lamp) * 2.2) * 1.5 + shock(length(P), 1.8, .1) * 1.4);
  }
  if (uOver.z > .001) { // a lamp really moving through the room: each wall answers with its own angle
    vec3 L = vec3(uLampP * vec2(1.3, 1.), .55) - WP; float r2 = dot(L, L); float l = sat(dot(uN, L / sqrt(r2))) / (.16 + r2 * 1.7);
    c *= mix(1., .12 + 2.1 * l, uOver.z * .8); c += uOver.z * uPal[4] * l * .05;
  }
  if (uOver.w > .001) c += uOver.w * mix(uPal[1], uPal[4], .5) * (shock(length(P), 1.7, .022) * .55 + shock(length(P), 1.7, .14) * .12);
  // Trails: the past, drifting and decaying.
  vec2 z = (vUV - .5) * uSize; z = rot(uSpin) * z * (1. - uZoom); vec3 prev = textureLod(uPrev, z / uSize + .5, 0.).rgb;
  c = max(c, prev * uDecay * step(max(abs(z.x / uSize.x), abs(z.y / uSize.y)), .5));
  outColor = vec4(min(max(c, 0.), vec3(48.)), 1.);
  if (any(isnan(c)) || any(isinf(c))) outColor = vec4(0., 0., 0., 1.);
}`;

/**
 * Settles the picture over time: each frame samples a different point inside every pixel,
 * and history is kept only where it still agrees with its surroundings, so edges go
 * smooth while strobes and cuts stay instant.
 */
const SETTLE = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vUV; out vec4 o; uniform sampler2D uS, uOld; uniform vec2 uUse, uT; uniform float uKeep;
vec3 f(vec3 c){ return c / (1. + max(c.r, max(c.g, c.b))); } vec3 g(vec3 c){ return c / max(1. - max(c.r, max(c.g, c.b)), .015); }
vec3 y(vec3 c){ return vec3(dot(c, vec3(.25, .5, .25)), dot(c, vec3(.5, 0., -.5)), dot(c, vec3(-.25, .5, -.25))); } vec3 r(vec3 c){ return vec3(c.x + c.y - c.z, c.x + c.z, c.x - c.y - c.z); }
void main(){
  vec2 u = vUV * uUse; vec3 m = vec3(0.), s = vec3(0.), c = vec3(0.); for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) { vec3 q = y(f(textureLod(uS, clamp(u + vec2(i, j) * uT, uT * .5, uUse - uT * .5), 0.).rgb)); m += q; s += q * q; if (i == 0 && j == 0) c = q; }
  m /= 9.; s = sqrt(max(s / 9. - m * m, 0.)); vec3 h = y(f(textureLod(uOld, u, 0.).rgb)), lo = m - s * 1.15, hi = m + s * 1.15; vec3 k = clamp(h, lo, hi); float off = length(h - k); o = vec4(g(clamp(r(mix(c, k, uKeep * exp(-off * 5.))), 0., .985)), 1.); }`;

const POST = `#version 300 es
precision highp float; precision highp sampler2D; in vec2 vUV; out vec4 o; uniform sampler2D uS; uniform vec2 uT; uniform float uFirst;`;
const DOWN = `${POST}
vec3 s(float x, float y){ vec3 c = textureLod(uS, vUV + uT * vec2(x, y), 0.).rgb; return c; }
float k(vec3 c){ return 1. / (1. + max(c.r, max(c.g, c.b)) * .25); }
void main(){ vec3 a = s(-2., 2.), b = s(0., 2.), c = s(2., 2.), d = s(-2., 0.), e = s(0., 0.), f = s(2., 0.), g = s(-2., -2.), h = s(0., -2.), i = s(2., -2.), j = s(-1., 1.), l = s(1., 1.), m = s(-1., -1.), n = s(1., -1.);
  if (uFirst > .5) { vec3 A = (a + b + d + e) * .25, B = (b + c + e + f) * .25, C = (d + e + g + h) * .25, D = (e + f + h + i) * .25, E = (j + l + m + n) * .25;
    float wa = k(A) * .125, wb = k(B) * .125, wc = k(C) * .125, wd = k(D) * .125, we = k(E) * .5; vec3 r = (A * wa + B * wb + C * wc + D * wd + E * we) / (wa + wb + wc + wd + we);
    float br = max(r.r, max(r.g, r.b)); r *= smoothstep(.05, .9, br); o = vec4(r, 1.); }
  else o = vec4(e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + l + m + n) * .125, 1.); }`;
const UP = `${POST} uniform float uK, uStreak;
void main(){ vec2 t = uT * vec2(1. + uStreak * 3., 1.); vec3 c = textureLod(uS, vUV, 0.).rgb * 4.;
  c += (textureLod(uS, vUV + vec2(t.x, 0.), 0.).rgb + textureLod(uS, vUV - vec2(t.x, 0.), 0.).rgb + textureLod(uS, vUV + vec2(0., t.y), 0.).rgb + textureLod(uS, vUV - vec2(0., t.y), 0.).rgb) * 2.;
  c += textureLod(uS, vUV + t, 0.).rgb + textureLod(uS, vUV - t, 0.).rgb + textureLod(uS, vUV + vec2(t.x, -t.y), 0.).rgb + textureLod(uS, vUV + vec2(-t.x, t.y), 0.).rgb; o = vec4(c / 16. * uK, 1.); }`;

const WARP_VS = `#version 300 es
precision highp float; uniform mat3 uH; uniform vec2 uWarp[16]; uniform float uHasWarp; out vec2 vUV;
const int N = 28;
void main(){ int c = gl_VertexID / 6, k = gl_VertexID % 6; ivec2 q = ivec2(c % N, c / N); ivec2 a = q + ivec2(k == 1 || k == 2 || k == 4 ? 1 : 0, k == 2 || k == 4 || k == 5 ? 1 : 0);
  vUV = vec2(a) / float(N); vec3 p = uH * vec3(vUV, 1.); vec2 s = p.xy / p.z;
  if (uHasWarp > .5) { vec2 t = vUV, i = 1. - t; vec4 bx = vec4(i.x*i.x*i.x, 3.*t.x*i.x*i.x, 3.*t.x*t.x*i.x, t.x*t.x*t.x), by = vec4(i.y*i.y*i.y, 3.*t.y*i.y*i.y, 3.*t.y*t.y*i.y, t.y*t.y*t.y);
    for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) s += uWarp[y * 4 + x] * bx[x] * by[y]; }
  gl_Position = vec4((s.x * 2. - 1.) * p.z, (1. - s.y * 2.) * p.z, 0., p.z); }`;
const FINAL = `${HEAD}
uniform sampler2D uImg;
uniform vec4 uFx;     // aberration, glitch, ripple, grain
uniform vec4 uJoin; // left, top, right, bottom: 1 where another surface continues
uniform vec3 uTint; uniform float uGain, uFeather, uEdit, uMark; uniform float uGridOnly, uHole;
vec3 patternGrid(){
  vec2 q = UV * uSize, g = abs(fract(q * 4.) - .5); vec2 w = fwidth(q * 4.); float l = max(smoothstep(.5 - w.x * 1.5, .5, g.x), smoothstep(.5 - w.y * 1.5, .5, g.y));
  vec2 c = (UV - .5) * uSize; float r = length(c), fw = fwidth(r), m = min(uSize.x, uSize.y) * .42; float ring = smoothstep(fw * 2., 0., abs(r - m)); float cross_ = max(smoothstep(fw * 1.8, 0., abs(c.x)), smoothstep(fw * 1.8, 0., abs(c.y))) * step(r, m);
  vec3 col = cyc(uSurf * .21) * .9 + .1; vec3 o = col * l * .5 + vec3(ring + cross_); float n = uSurf + 1.;
  for (float i = 0.; i < 6.; i++) if (i < n) o += vec3(1.) * smoothstep(.034, .028, length(c - vec2((i - (n - 1.) * .5) * .1, -m * .5)));
  return o + step(abs(edgeDist() + .012), .012); }
void main(){
  UV = vUV; vec2 q = vUV; P = uFO + uFU * UV.x + uFV * UV.y;
  if (uHole > .5) { float k = cutDist(UV), w = max(fwidth(k), 1e-5); outColor = vec4(0., 0., 0., smoothstep(-w * .6 - uFeather * .5, w * .6, k)); return; }
  float d = edgeDist(); float aa = max(fwidth(d), 1e-5); float fe = max(aa * 1.2, uFeather * 2.), mask = smoothstep(0., fe, -d);
  if (uJoin.x >= 0.) { vec4 e = vec4(UV.x * uSize.x, UV.y * uSize.y, (1. - UV.x) * uSize.x, (1. - UV.y) * uSize.y) + uJoin * 1e3; mask = smoothstep(0., fe, min(min(e.x, e.y), min(e.z, e.w))); }
  if (uCutN > 0) { float k = cutDist(UV), w = max(fwidth(k), 1e-5); mask *= smoothstep(w * .6, -w * .6 - uFeather * .5, k); }
  if (mask <= 0.) discard;
  if (uGridOnly > .5) { outColor = vec4(patternGrid() * mask, mask); return; }
  if (uFx.z > .001) { float r = length(P); vec2 dir = P / max(r, .05); float s = shock(r, 1.7, .11); vec2 off = dir * s * uFx.z * .05; q += vec2(dot(off, uFU) / dot(uFU, uFU), dot(off, uFV) / dot(uFV, uFV)); }
  if (uFx.y > .001) { float t = floor(uBeat * 8.); vec2 b = vec2(floor(q.x * 5.), floor(q.y * mix(10., 26., h11(t)))); float g = step(1. - uFx.y * .6, h21(b + t)); q.x += g * (h21(b + t + 7.) - .5) * .22 * uFx.y; }
  vec3 c; vec2 ab = (vUV - .5) * uFx.x * .014;
  c = vec3(textureLod(uImg, q + ab, 0.).r, textureLod(uImg, q, 0.).g, textureLod(uImg, q - ab, 0.).b);
  c *= uGain * uTint; if (uEdit > .001) c = mix(c, patternGrid(), uEdit);
  outColor = vec4(min(c, vec3(48.)) * mask, mask);
}`;
const GRADE = `${HEAD}
uniform sampler2D uImg, uGlow;
uniform vec4 uGrade;  // exposure, saturation, contrast, bloom
uniform vec4 uMaster; // dimmer, flash, strobe, gamma
uniform float uGrain, uRaw;
vec3 tone(vec3 c){ // keeps neon saturated, then rolls to white the way a hot light does
  float p = max(c.r, max(c.g, c.b)); if (p < 1e-5) return vec3(0); vec3 h = c / p; float t = 1. - exp(-p * 1.45);
  return mix(h * t, vec3(t), smoothstep(1.1, 8., p) * .8); }
void main(){
  vec4 s = textureLod(uImg, vUV, 0.); if (s.a < .002) { outColor = vec4(0., 0., 0., 1.); return; } // never light anything that is not mapped
  vec3 c = s.rgb / s.a; if (uRaw > .5) { outColor = vec4(c * s.a, 1.); return; }
  c += textureLod(uGlow, vUV, 0.).rgb * uGrade.w; c *= uGrade.x; float l = lum(c); c = max(mix(vec3(l), c, uGrade.y), 0.); c += uPal[4] * uMaster.y;
  c = tone(c); c = mix(c, c * c * (3. - 2. * c), uGrade.z); c = pow(c * uMaster.x * uMaster.z, vec3(1. / uMaster.w));
  float n = h31(vec3(gl_FragCoord.xy, fract(uTime * 7.) * 997.)) + h31(vec3(gl_FragCoord.yx, fract(uTime * 3.) * 991.)) - 1.;
  c += n * (1. / 255. + uGrain * .02 * l); outColor = vec4(c * s.a, 1.);
}`;
const SCAN = `#version 300 es
precision highp float; precision highp int; in vec2 vUV; out vec4 o; uniform vec2 uN; uniform int uKind, uBit, uInv;
void main(){ if (uKind < 2) { o = vec4(vec3(uKind == 0 ? 1. : 0.), 1.); return; } vec2 q = vec2(vUV.x, 1. - vUV.y); int i = int(floor((uKind == 2 ? q.x : q.y) * (uKind == 2 ? uN.x : uN.y))); int g = i ^ (i >> 1); o = vec4(vec3(float(((g >> uBit) & 1) ^ uInv)), 1.); }`;
const MARK = `#version 300 es
precision highp float; in vec2 vUV; out vec4 o; uniform vec2 uAt, uPx; uniform float uT;
void main(){ vec2 d = (vec2(vUV.x, 1. - vUV.y) - uAt) * uPx; float r = length(d), R = 26. + 8. * sin(uT * 7.); float a = smoothstep(1.6, .4, abs(r - R)) + smoothstep(1.4, .3, min(abs(d.x), abs(d.y))) * step(r, 70.) * step(5., r) + smoothstep(2.6, 1.6, r); a = min(a, 1.); if (a < .01) discard; o = vec4(vec3(1.) * a, a); }`;

export class Engine {
  constructor(canvas, { quality = 1, maxScale = 1 } = {}) {
    this.canvas = canvas;
    this.gpu = new GPU(canvas);
    this.q = quality; this.maxScale = maxScale;
    this.frame = 0;
    this.lost = false;
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; this.onlost?.(); });
    canvas.addEventListener('webglcontextrestored', () => { this.gpu.setup(); this.init(); this.lost = false; this.setRoom(this.roomArgs[0], this.roomArgs[1]); this.onrestored?.(); });
    this.init();
  }

  init() {
    const g = this.gpu;
    this.library = {}; this.scenePrograms = new Map(); this.stores = new Map(); this.surf = new Map();
    this.pCombine = g.program(COMBINE, undefined, 'combine');
    this.pSettle = g.program(SETTLE, undefined, 'settle');
    this.pDown = g.program(DOWN, undefined, 'bloom down');
    this.pUp = g.program(UP, undefined, 'bloom up');
    this.pFinal = g.program(FINAL, WARP_VS, 'warp');
    this.pGrade = g.program(GRADE, undefined, 'grade');
    this.out = null;
    this.pScan = g.program(SCAN, undefined, 'scan');
    this.pMark = g.program(MARK, undefined, 'marker');
    // 3D value noise packed in one 2D fetch: G is R shifted by one z slice.
    const n = 256, r = new Float32Array(n * n), d = new Float32Array(n * n * 4);
    let s = 1234567;
    for (let i = 0; i < n * n; i++) { s = (Math.imul(s, 1103515245) + 12345) >>> 0; r[i] = ((s >>> 8) & 0xffff) / 65535; }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x; d[i * 4] = r[i]; d[i * 4 + 1] = r[((y + 17) % n) * n + ((x + 37) % n)]; d[i * 4 + 3] = 1; }
    const gl = g.gl;
    this.noise = g.texture(n, n, { format: 'rgba16f', wrap: 'repeat', data: toHalf(d) });
    this.specData = new Uint8Array(64 * 64);
    this.spec = g.texture(64, 64, { format: 'r8' });
    void gl;
  }

  // ---- shaders ------------------------------------------------------------------
  program(scene) {
    const key = scene.shader || scene.id;
    let p = this.scenePrograms.get(key);
    if (!p) { p = this.gpu.program(HEAD + scene.glsl + MAIN, undefined, key); this.scenePrograms.set(key, p); }
    return p;
  }
  ready(id) { const s = byId[id]; return !!s && (!s.loaded || s.loaded()) && this.program(s).ready(); }
  /** Scenes this machine cannot run are quietly left out of the show. */
  broken(id) { return !!this.condemned?.has(id) || !!this.scenePrograms.get(byId[id]?.shader || id)?.failed; }
  condemn(id) { (this.condemned ||= new Set()).add(id); }
  /** Compile one waiting shader. Call on quiet frames; returns true when all are done. */
  warm(first = []) {
    for (const id of [...first, ...SCENES.map((s) => s.id)]) {
      const key = byId[id]?.shader || id;
      if (byId[id] && !this.scenePrograms.has(key)) { this.program(byId[id]); return false; }
    }
    let done = true;
    for (const p of this.scenePrograms.values()) if (!p.ready() && !p.failed) done = false;
    return done;
  }

  // ---- room -----------------------------------------------------------------------
  setRoom(surfaces, opts = {}) {
    this.roomArgs = [surfaces, opts];
    const aspect = this.canvas.width / this.canvas.height;
    this.room = solveRoom(surfaces.slice(0, MAX_SURFACES), { ...opts, aspect });
    this.routing = opts.routing || 'world';
    const fr = this.room.frames;
    this.views = fr.map((f, i) => {
      if (this.routing === 'world') return { ...f, eye: this.room.eye };
      const s = soloFrame(f);
      if (this.routing === 'mirror' && i % 2) { // odd walls are reflections
        s.O = v3.add(s.O, s.U); s.U = v3.mul(s.U, -1);
        s.flatO = [s.flatO[0] + s.flatU[0], s.flatO[1] + s.flatU[1]]; s.flatU = [-s.flatU[0], -s.flatU[1]];
      }
      return s;
    });
    for (const v of this.views) v.inv = m3.inv(v.H);
    this.views.forEach((v, i) => {
      const sh = v.surface.points || SHAPES[v.surface.shape];
      v.poly = new Float32Array(28); v.polyN = v.surface.shape === 'ellipse' ? 0 : Math.min(14, sh.length);
      if (v.polyN) v.poly.set(sh.slice(0, 14).flat());
      v.cutA = new Float32Array(24); v.cutK = new Float32Array(12); const cuts = (v.surface.cuts || []).slice(0, MAX_CUTS); v.cutN = cuts.length;
      cuts.forEach((c, k) => { v.cutA.set([(c.x + c.w / 2) * v.size[0], (c.y + c.h / 2) * v.size[1], (c.w / 2) * v.size[0], (c.h / 2) * v.size[1]], k * 4); v.cutK.set([c.round ? 1 : 0, 0], k * 2); });
      v.index = i; v.join = this.joined(v);
    });
    const mx = Math.max(0.5, ...this.views.map((v) => Math.max(...[v.O, v3.add(v.O, v.U), v3.add(v3.add(v.O, v.U), v.V)].map((p) => Math.abs(p[0])))));
    this.wide = mx * 1.12;
    const world = this.routing === 'world';
    this.roomCtx = { views: this.views, bounds: world ? this.room.bounds : null, eye: this.room.eye, floor: world ? this.room.floor : null, sight: world ? this.room.sight : new Sight(this.views, this.views[0]?.eye || [0, 0, 3.4]) };
    // Walls stand on the floor, so they are painted over it wherever the two overlap.
    this.paint = [...this.views].sort((a, b) => Number(a.kind === 'wall') - Number(b.kind === 'wall'));
    this.allocate();
    return this.room;
  }

  /** Edges where the light carries on onto a neighbour get no border, so no dark seam. */
  joined(v) {
    if (v.surface.shape !== 'quad' || v.surface.points || v.surface.warp) return [-1, 0, 0, 0];
    const c = v.surface.corners, at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    const lit = (p) => this.views.some((w) => { if (w.id === v.id || !w.inv) return false; const [x, y, z] = applyH(w.inv, p); return Number.isFinite(z) && x > -0.012 && x < 1.012 && y > -0.012 && y < 1.012; });
    return [[3, 0], [0, 1], [1, 2], [2, 3]].map(([a, b]) => Number([0.05, 0.3, 0.5, 0.7, 0.95].every((t) => lit(at(c[a], c[b], t)))));
  }

  allocate() {
    const g = this.gpu, H = this.canvas.height, live = new Set();
    for (const v of this.views) {
      live.add(v.id);
      const cap = Math.min(2560, g.maxTex);
      let w = v.px[0] * H, h = v.px[1] * H; const k = Math.min(1, cap / Math.max(w, h)) * this.maxScale;
      w = Math.max(48, Math.ceil((w * k) / 16) * 16); h = Math.max(48, Math.ceil((h * k) / 16) * 16);
      const old = this.surf.get(v.id);
      if (old && old.w === w && old.h === h) continue;
      this.release(old);
      const s = { w, h, A: g.target(w, h, { depth: true }), B: null, fb: g.pingpong(w, h) };
      this.surf.set(v.id, s);
    }
    for (const [id, s] of this.surf) if (!live.has(id)) { this.release(s); this.surf.delete(id); }
  }
  release(s) { if (!s) return; [s.A, s.B, s.fb, s.hist].forEach((t) => this.gpu.free(t)); }
  /** The projector image in HDR, plus its glow pyramid. */
  output() {
    const g = this.gpu, w = this.canvas.width, h = this.canvas.height;
    if (this.out && this.out.w === w && this.out.h === h) return this.out;
    if (this.out) [this.out.img, ...this.out.bloom].forEach((t) => g.free(t));
    const bloom = []; let bw = w, bh = h;
    for (let i = 0; i < BLOOM && Math.min(bw, bh) > 12; i++) { bw >>= 1; bh >>= 1; bloom.push(g.target(bw, bh)); }
    return (this.out = { w, h, img: g.target(w, h), bloom });
  }

  resize(w, h) {
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w; this.canvas.height = h;
    if (this.roomArgs) this.setRoom(...this.roomArgs);
  }

  /**
   * The room as the crowd sees it, instead of what the projector must send. Lets you
   * judge a mapped room on a laptop with no projector plugged in.
   */
  crowdH(v) {
    if (this.crowdFor !== this.room) {
      const e = this.room.eye, b = this.room.bounds, mid = [(b.lo[0] + b.hi[0]) / 2, (b.lo[1] + b.hi[1]) / 2, (b.lo[2] + b.hi[2]) / 2], aspect = this.canvas.width / this.canvas.height;
      const f = v3.norm(v3.sub(mid, e)), r = v3.norm(v3.cross(f, [0, 1, 0])), u = v3.cross(r, f);
      const flat = (p) => { const d = v3.sub(p, e), z = Math.max(v3.dot(d, f), 0.05); return [v3.dot(d, r) / z, v3.dot(d, u) / z]; };
      const all = this.views.flatMap((w) => w.corners.map(flat)), X = all.map((p) => p[0]), Y = all.map((p) => p[1]), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y), k = Math.max((x1 - x0) / aspect, y1 - y0) * 1.05, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      this.crowd = Object.fromEntries(this.views.map((w) => [w.id, quadHomography(w.corners.map((c) => { const [x, y] = flat(c); return [(x - cx) / k / aspect + 0.5, 0.5 - (y - cy) / k]; }))])); this.crowdFor = this.room;
    }
    return this.crowd[v.id] || v.H;
  }

  // ---- frame -------------------------------------------------------------------------
  uploadSpectrum(sig) {
    const gl = this.gpu.gl, d = this.specData;
    // Shift history one row about 45 times a second, whatever the frame rate.
    this.specClock = (this.specClock || 0) + sig.dt;
    while (this.specClock > 1 / 45) { this.specClock -= 1 / 45; d.copyWithin(64, 0, 63 * 64); }
    for (let i = 0; i < 64; i++) d[i] = clamp(sig.spectrum[i]) * 255;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.spec.tex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 64, gl.RED, gl.UNSIGNED_BYTE, d);
  }

  common(sig, look) {
    const pal = new Float32Array(15);
    look.palette.forEach((c, i) => pal.set(c, i * 3));
    return {
      uSpec: this.spec, uNoiseTex: this.noise, uPal: pal, uQ: 0.62 + 0.38 * this.q,
      uTime: sig.time, uFlow: sig.flow, uBeat: sig.beat, uBar: sig.bar, uPhrase: look.hueShift || 0,
      uKick: sig.kick, uSnare: sig.snare, uHat: sig.hat, uPulse: sig.pulse, uBand: sig.bands, uAir: sig.air,
      uEnergy: sig.energy, uTension: sig.tension, uDrop: sig.dropAge, uDropAmt: sig.dropAmt,
      uLead: sig.lead, uLeadAmt: sig.leadAmt, uNoise: sig.noise, uKicks: sig.kicks,
      uCam: m3.toGL(look.cam.R), uCamT: look.cam.T,
    };
  }
  viewUniforms(v) {
    return { uO: v.O, uU: v.U, uV: v.V, uN: v.N, uEye: v.eye, uFO: v.flatO, uFU: v.flatU, uFV: v.flatV, uSize: v.size, uPolyN: v.polyN, uPoly: v.poly, uSurf: v.index, uCut: v.cutA, uCutK: v.cutK, uCutN: v.cutN };
  }

  layerState(layer) {
    let s = this.stores.get(layer.key);
    if (!s) { s = { store: {}, scene: layer.scene }; this.stores.set(layer.key, s); }
    s.seen = this.frame;
    return s;
  }

  /** Let the next scene get ready a little at a time while this one plays. */
  prime(layer) { const s = layer && byId[layer.scene]; if (!s?.prime || this.lost || !this.roomCtx) return; const st = this.layerState(layer); s.prime({ gpu: this.gpu, g: layer.genes, seed: layer.seed, store: st.store, room: this.roomCtx, wide: this.wide, library: this.library, head: HEAD }); }

  /** Move a scene's simulation on without drawing it (used by tests to skip ahead). */
  drawLayer(layer, slot, sig, common, dry = false) {
    const g = this.gpu, scene = byId[layer.scene], st = this.layerState(layer), p = this.program(scene);
    // Once things stand on your real floor, the camera may not move: the room does not.
    if (scene.still || (scene.grounded && this.roomCtx.floor)) common = { ...common, uCam: m3.toGL(m3.id()), uCamT: [0, 0, 0] };
    else if (scene.steady !== undefined && common.uCamT) common = { ...common, uCamT: common.uCamT.map((v) => v * scene.steady) }; // people should not lose their heads to a camera move
    if (!p.ready()) return false;
    const ctx = { gpu: g, sig, g: layer.genes, seed: layer.seed, dt: sig.dt, store: st.store, room: this.roomCtx, wide: this.wide, q: this.q, library: this.library, head: HEAD, common };
    if (scene.step && st.stepped !== this.frame) { st.stepped = this.frame; scene.step(ctx); }
    if (dry) return true;
    const extra = { ...(scene.uniforms?.(ctx) || {}), ...(scene.prepare?.(ctx) || {}) };
    const scale = scene.mesh || scene.particles ? Math.max(this.q, 0.75) : this.q;
    for (const v of this.views) {
      const s = this.surf.get(v.id);
      if (slot === 'B' && !s.B) s.B = g.target(s.w, s.h, { depth: true });
      const T = s[slot], w = Math.max(32, Math.round(s.w * scale)), h = Math.max(32, Math.round(s.h * scale));
      const part = { fbo: T.fbo, tex: T.tex, rb: T.rb, w, h };
      s[`use${slot}`] = [w / s.w, h / s.h];
      const seed = this.routing === 'solo' ? layer.seed + v.index * 0.137 : layer.seed;
      const calm = slot === 'A' && !scene.mesh && !scene.particles && !scene.crisp && this.pSettle.ready(), n = this.frame % 8 + 1, hal = (b) => { let f = 1, r = 0, i = n; while (i) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - 0.5; };
      const u = { ...common, ...this.viewUniforms(v), uJit: calm ? [(hal(2) * 0.9) / w, (hal(3) * 0.9) / h] : [0, 0], uRes: [w, h], uSeed: seed, uG: layer.genes, ...extra };
      if (scene.before) Object.assign(u, scene.before({ ...ctx, common: u }, part, v));
      g.bind(part); p.use(u); g.quad();
      if (calm) { // blend with what was here a moment ago, then hand the settled picture on
        const old = s.hist && s.histKey === layer.key && s.histW === w; s.hist ||= g.pingpong(s.w, s.h); g.bind({ fbo: s.hist.write.fbo, w, h }); this.pSettle.use({ uS: T, uOld: old ? s.hist.read : T, uUse: s[`use${slot}`], uT: [1 / s.w, 1 / s.h], uKeep: old && sig.dt > 0 ? Math.pow(0.82, Math.min(sig.dt * 60, 4)) : 0 }); g.quad(); s.hist.swap(); s.histKey = layer.key; s.histW = w; s.settled = s.hist.read;
      } else if (slot === 'A') s.settled = null;
      if (scene.after) { ctx.common = { ...u }; scene.after(ctx, part, v, [s.w, s.h]); }
    }
    return true;
  }

  render(sig, look) {
    if (this.lost || !this.room) return;
    const g = this.gpu, gl = g.gl;
    this.frame++;
    gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
    if (look.scan) return this.renderScan(look.scan);
    this.uploadSpectrum(sig);
    const common = this.common(sig, look);
    const test = look.test === 'grid';
    if (!test) {
      if (look.freeze && this.drawn) { /* hold the last picture */ } else {
        this.drawn = this.drawLayer(look.layer, 'A', sig, common);
        const hasB = look.from && look.mix < 1 && this.drawLayer(look.from, 'B', sig, common);
        const post = look.post, k = sig.dt * 60;
        const lamp = look.lamp || [1.2 * Math.sin(sig.flow * 0.5), 0.6 * Math.cos(sig.flow * 0.37)];
        for (const v of this.views) {
          const s = this.surf.get(v.id), vu = this.viewUniforms(v);
          g.bind(s.fb.write);
          this.pCombine.use({
            ...common, ...vu, uSeed: look.layer.seed, uA: s.settled || s.A, uB2: hasB ? s.B : null, uPrev: s.fb.read, uUseA: s.useA || [1, 1], uUseB: s.useB || [1, 1],
            uTexA: [s.w * (s.useA?.[0] || 1), s.h * (s.useA?.[1] || 1)], uHasB: hasB ? 1 : 0, uMix: look.mix, uWipe: look.wipe || 0, ...this.front(look, v), uDecay: Math.pow(post.trail, k), uZoom: post.zoom * k, uSpin: post.spin * k,
            uSharp: (s.useA?.[0] || 1) < 0.98 ? 0.55 : 0, uOver: [look.over[0], look.over[1] * this.mixOf(look, 'marks'), look.over[2], look.over[3] * this.mixOf(look, 'marks')], uLampP: lamp, uFold: look.fold || 0,
          });
          g.quad(); s.fb.swap();
        }
      }
    }
    const out = this.output(), post = look.post;
    g.bind(out.img, true);
    g.blend('alpha');
    for (const v of this.paint) {
      const s = this.surf.get(v.id), sf = v.surface;
      this.pFinal.use({
        ...common, ...this.viewUniforms(v), uSeed: 0.5, uH: m3.toGL(look.crowd ? this.crowdH(v) : v.H), uHasWarp: sf.warp ? 1 : 0, uWarp: sf.warp ? sf.warp.flat() : new Float32Array(32),
        uImg: s.fb.read, uFx: [post.aberration, post.glitch, post.ripple, post.grain],
        uJoin: v.join, uTint: sf.tint, uGain: sf.gain, uHole: 0, uFeather: sf.feather, uEdit: look.edit || 0, uGridOnly: test ? 1 : 0,
      });
      gl.drawArrays(gl.TRIANGLES, 0, 28 * 28 * 6);
    }
    // Last word: a dark part stays dark even where another surface overlaps it.
    if (this.views.some((v) => v.cutN)) {
      gl.blendFunc(gl.ZERO, gl.ONE_MINUS_SRC_ALPHA);
      for (const v of this.views) { if (!v.cutN) continue; const sf = v.surface; this.pFinal.use({ ...this.viewUniforms(v), uH: m3.toGL(look.crowd ? this.crowdH(v) : v.H), uHasWarp: sf.warp ? 1 : 0, uWarp: sf.warp ? sf.warp.flat() : new Float32Array(32), uFeather: sf.feather, uHole: 1 }); gl.drawArrays(gl.TRIANGLES, 0, 28 * 28 * 6); }
    }
    g.blend(null);
    if (!test) {
      let src = out.img;
      out.bloom.forEach((b, i) => { g.bind(b); this.pDown.use({ uS: src, uT: [1 / src.w, 1 / src.h], uFirst: i ? 0 : 1 }); g.quad(); src = b; });
      g.blend('add');
      for (let i = out.bloom.length - 1; i > 0; i--) { const a = out.bloom[i], b = out.bloom[i - 1]; g.bind(b); this.pUp.use({ uS: a, uT: [1 / a.w, 1 / a.h], uK: 0.86, uStreak: post.streak }); g.quad(); }
      g.blend(null);
    }
    g.bind(null);
    this.pGrade.use({ ...common, uSeed: 0.5, uImg: out.img, uGlow: out.bloom[0], uGrade: [post.exposure, 1 + (post.saturation - 1) * this.mixOf(look, 'colour'), post.contrast, post.bloom * this.mixOf(look, 'glow')], uMaster: [look.master, look.flash, look.strobe, look.gamma || 2.2], uGrain: post.grain, uRaw: test ? 1 : 0 });
    g.quad();
    if (look.mark) { g.blend('alpha'); this.pMark.use({ uAt: look.mark, uPx: [this.canvas.width, this.canvas.height], uT: sig.time }); g.quad(); g.blend(null); }
    if (this.frame % 60 === 0) for (const [k, s] of this.stores) if (this.frame - s.seen > 90) { byId[s.scene].dispose?.({ gpu: g, store: s.store }); this.stores.delete(k); }
  }

  /** A scene may ask for less glow or colour than the show in general; blends across a transition. */
  mixOf(look, key) { const a = byId[look.layer.scene]?.[key] ?? 1, b = look.from ? byId[look.from.scene]?.[key] ?? 1 : a; return b + (a - b) * (look.from ? look.mix : 1); }

  /** Turn the director's idea of a transition into this room's geometry. */
  front(look, v) {
    const pts = this.views.flatMap((w) => w.corners.map((c, i) => (this.routing === 'world' ? c : v3.add(w.O, v3.add(v3.mul(w.U, i === 1 || i === 2 ? 1 : 0), v3.mul(w.V, i > 1 ? 1 : 0)))))), dir = look.wipeDir || [1, 0, 0], n = this.views.length;
    if (look.wipe === 3 || look.wipe === 8) { const d = pts.map((p) => v3.dot(p, dir)), lo = Math.min(...d), hi = Math.max(...d); return { uFront: [...dir, hi - lo], uSweep0: -lo, uOrder: 0 }; }
    const c = look.wipeAt || [0, 0, 0], order = dir[0] >= 0 ? v.index : n - 1 - v.index;
    return { uFront: [...c, Math.max(...pts.map((p) => v3.len(v3.sub(p, c)))) + 0.1], uSweep0: 0, uOrder: n > 1 ? order / n : 0 };
  }

  renderScan({ step, plan }) {
    const g = this.gpu; g.bind(null);
    this.pScan.use({ uN: [plan.nx, plan.ny], uKind: { white: 0, black: 1, x: 2, y: 3 }[step.kind], uBit: step.bit || 0, uInv: step.inv || 0 });
    g.quad();
  }

  /** Keep the frame rate. Called once per displayed frame with its duration. */
  govern(ms, target = 1000 / 60) {
    const gv = (this.gv ||= { avg: target, good: 0, bad: 0, cap: 1, hold: 0 });
    if (ms > 250) return; // tab switch, not load
    gv.avg += (ms - gv.avg) * 0.05;
    if (gv.hold > 0) { gv.hold--; return; }
    if (gv.avg > target * 1.22) { gv.good = 0; if (++gv.bad > 24 && this.q > 0.34) { gv.cap = Math.min(gv.cap, this.q - 0.02); this.q = Math.max(0.34, this.q * 0.88); gv.bad = 0; gv.hold = 30; } } else if (gv.avg < target * 1.08) {
      gv.bad = 0;
      if (++gv.good > 420 && this.q < Math.min(1, gv.cap)) { this.q = Math.min(1, gv.cap, this.q * 1.06); gv.good = 0; gv.hold = 30; }
      if (gv.good > 3600) { gv.cap = 1; gv.good = 0; } // try again once a minute
    }
  }
}

function toHalf(f) {
  const out = new Uint16Array(f.length), b = new ArrayBuffer(4), F = new Float32Array(b), I = new Uint32Array(b);
  for (let i = 0; i < f.length; i++) { F[0] = f[i]; const x = I[0], e = ((x >> 23) & 255) - 112; out[i] = e <= 0 ? 0 : e >= 31 ? 0x7bff : ((x >> 16) & 0x8000) | (e << 10) | ((x >> 13) & 1023); }
  return out;
}
