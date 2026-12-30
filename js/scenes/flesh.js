// Bodies for creatures. Everything alive in the wild scenes is made of lofts: a line
// through space with a cross-section at every point along it. A snake is one loft, its
// jaw another; a whale is one and its fins are flat ones; an eye is a loft along the
// direction it looks, which puts the pupil exactly at the pole.
//
// The skeletons are solved on the CPU from the beat and written into a small texture. The
// GPU skins them, so a dragon with a mane costs less than a page of ray marching, stays
// razor sharp, and has every scale drawn.

import { clamp, lerp, rng, v3 } from '../core/math.js';
import { surfaceViewProj } from '../map/geometry.js';
import { RAY } from '../render/lib.glsl.js';

const { add, sub, mul, mad, norm, cross, dot, len } = v3;
export const RINGS = 168;
/** Three grades of detail: bodies, limbs, threads. [rings, sides, how many of them there may be] */
const GRADES = [[RINGS, 34, 14], [48, 20, 60], [26, 8, 120]];
const ROWS = GRADES.reduce((s, g) => s + g[2], 0);

export class Flesh {
  constructor(gpu) {
    const gl = (this.gl = gpu.gl); this.gpu = gpu; this.data = new Float32Array(RINGS * ROWS * 4 * 4);
    this.tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, RINGS, ROWS * 4, 0, gl.RGBA, gl.FLOAT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    let base = 0; this.grades = GRADES.map(([R, S, n]) => {
      const idx = new Uint16Array((R - 1) * S * 6); let k = 0; for (let i = 0; i < R - 1; i++) for (let j = 0; j < S; j++) { const a = i * (S + 1) + j, b = a + S + 1; idx.set([a, b, a + 1, a + 1, b, b + 1], k); k += 6; }
      const vao = gl.createVertexArray(), buf = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW); gl.bindVertexArray(gpu.vao);
      const g = { R, S, most: n, base, vao, buf, count: k, n: 0 }; base += n; return g; });
  }
  begin() { for (const g of this.grades) g.n = 0; }
  /**
   * One loft. `at(t)` gives, for t from 0 to 1: p position, r radius, and optionally up,
   * w / a / b (how wide, how far up, how far down the section is), s distance along, hue,
   * glow. `kind` picks the skin, `id` tells individuals apart.
   */
  loft(grade, at, { kind = 0, id = 0, up = [0, 1, 0], keep = 0.12 } = {}) {
    const G = this.grades[grade]; if (G.n >= G.most) return; const row = G.base + G.n++, R = G.R, D = this.data, W = RINGS * 4, o0 = row * 4 * W;
    let s = 0, prev = null, N = null; const pts = (this.pts ||= []); for (let i = 0; i < R; i++) pts[i] = at(i / (R - 1));
    for (let i = 0; i < R; i++) {
      const q = pts[i], a = pts[Math.max(0, i - 1)].p, b = pts[Math.min(R - 1, i + 1)].p; let T = sub(b, a); const l = len(T); T = l > 1e-7 ? mul(T, 1 / l) : [1, 0, 0]; if (prev) s += len(sub(q.p, prev)); prev = q.p;
      const want = q.up || up; let n = N ? add(N, mul(want, keep)) : want; n = sub(n, mul(T, dot(n, T))); if (len(n) < 1e-4) n = N || cross(T, [0.3, 0.2, 0.9]); N = norm(n);
      const x = i * 4; let k = o0 + x; D[k] = q.p[0]; D[k + 1] = q.p[1]; D[k + 2] = q.p[2]; D[k + 3] = Math.max(q.r, 1e-5);
      k += W; D[k] = N[0]; D[k + 1] = N[1]; D[k + 2] = N[2]; D[k + 3] = q.s ?? s;
      k += W; D[k] = q.w ?? 1; D[k + 1] = q.a ?? 1; D[k + 2] = q.b ?? 1; D[k + 3] = q.hue ?? 0;
      k += W; D[k] = kind; D[k + 1] = id; D[k + 2] = q.glow ?? 0; D[k + 3] = q.x ?? 0;
    }
  }
  /** An eyeball looking along `dir`. */
  eye(p, dir, r, { kind = 4, id = 0, up = [0, 1, 0], wide = 0.5, lid = 0, hue = 0 } = {}) { this.loft(1, (t) => { const a = t * Math.PI; return { p: mad(p, dir, r * Math.cos(a)), r: r * Math.max(0.004, Math.sin(a)), hue, glow: wide, x: lid, s: t }; }, { kind, id, up, keep: 1 }); }
  upload() {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tex);
    for (const g of this.grades) if (g.n) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, g.base * 4, RINGS, g.n * 4, gl.RGBA, gl.FLOAT, this.data, g.base * 4 * RINGS * 4);
  }
  free() { const gl = this.gl; gl.deleteTexture(this.tex); for (const g of this.grades) { gl.deleteBuffer(g.buf); gl.deleteVertexArray(g.vao); } }
}

const VS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uSp; uniform int uR, uS, uBase; uniform mat4 uVP; uniform mat3 uCamI; uniform vec3 uPiv, uCamP; uniform float uMirror;
out vec3 vW, vN, vT; out vec4 vS, vX; flat out ivec2 vK;
vec4 F(int i, int r){ return texelFetch(uSp, ivec2(clamp(i, 0, uR - 1), (gl_InstanceID + uBase) * 4 + r), 0); }
void main(){
  int i = gl_VertexID / (uS + 1), j = gl_VertexID % (uS + 1); vec4 A = F(i, 0), B = F(i, 1), C = F(i, 2), D = F(i, 3), P = F(i - 1, 0), Q = F(i + 1, 0);
  vec3 d = Q.xyz - P.xyz; float L = max(length(d), 1e-6); vec3 T = d / L, N = normalize(B.xyz - T * dot(B.xyz, T)), S = cross(T, N); float v = float(j) / float(uS), a = 6.2831853 * v, c = cos(a), s = sin(a), h = c > 0. ? C.y : C.z;
  vec3 w = A.xyz + A.w * (N * c * h + S * s * C.x), n = normalize(N * c / max(h, .02) + S * s / max(C.x, .02)) - T * clamp((Q.w - P.w) / L, -9., 9.);
  n = normalize(n); if (uMirror > -50.) { w.y = 2. * uMirror - w.y; n.y = -n.y; T.y = -T.y; }
  vW = w; vN = n; vT = T; vS = vec4(float(i) / float(uR - 1), v, B.w, A.w); vX = vec4(C.w, D.z, D.w, C.x); vK = ivec2(int(D.x + .5), int(D.y + .5));
  gl_Position = uVP * vec4(uCamI * (w - uPiv - uCamP) + uPiv, 1.); gl_Position.y = -gl_Position.y; }`;

/** What every skin starts from. A scene adds `vec3 skin(...)`. */
const FS = `
in vec3 vW, vN, vT; in vec4 vS, vX; flat in ivec2 vK;
uniform vec3 uEyeP; uniform float uMirror, uFar; uniform vec4 uLamp; // where the light is, how strong
vec3 wheel(float x){ return .5 + .5 * cos(TAU * (x + vec3(0., .33, .67))); }
vec3 hot(float x){ return mix(wheel(x), cyc(x) * 1.3, .5); }
float cellD(vec2 p, out vec2 id){ vec2 g = floor(p), f = fract(p); float d = 9.; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(x, y), q = o + .15 + .7 * h22(g + o + 11.) - f; float l = dot(q, q); if (l < d) { d = l; id = g + o; } } return sqrt(d); }
/** Light on wet skin: a lamp that moves, a cold edge from behind, and the studio in the shine. */
vec3 lit(vec3 alb, vec3 n, vec3 rd, float rough, float metal, float occ){
  vec3 L = uLamp.xyz - vW; float ld = length(L); L /= ld; float nv = sat(dot(n, -rd)), nl = dot(n, L), fr = pow(1. - nv, 5.), wrap = sat((nl + .35) / 1.35);
  vec3 f0 = mix(vec3(.05), alb, metal), key = mix(uPal[4], vec3(1.), .4) * uLamp.w / (.6 + ld * ld * .35);
  vec3 c = alb * (1. - metal * .8) * (key * wrap * wrap * 1.5 + uPal[3] * .5 + uPal[0] * .1 * sat(-n.y * .5 + .5));
  c += (f0 + (1. - f0) * fr) * env(reflect(rd, n)) * mix(.85, .16, rough) * occ; c += f0 * key * ggx(n, normalize(L - rd), max(.08, rough * .6)) * sat(nl) * .16;
  float rim = pow(1. - nv, 3.) * sat(.4 - .6 * dot(n, vec3(0., 0., 1.)) + .5 * n.y); c += mix(uPal[1], uPal[4], .3) * rim * (.9 + .9 * uPulse); return c * occ; }
/** A thing with height: tilt the normal by how it changes along and around the body. */
vec3 bump(vec3 n, vec3 T, vec2 g){ vec3 S = normalize(cross(T, n)); return normalize(n - T * g.y - S * g.x); }
vec3 iris(vec3 n, vec3 rd, float slit, float open, float id){
  float e = vS.x, a = vS.y * TAU, r = e / (slit > .5 ? .42 : slit < -.5 ? .34 : .3); // the pole of the loft is the middle of the pupil
  if (e < .5) { float lid = vX.z; vec2 q = vec2(sin(a), cos(a)) * r; if (abs(q.y) > 1.9 * (1. - lid)) return lit(hot(id * .13 + .1) * .3, n, rd, .5, 0., 1.); }
  vec3 white = (slit > .5 ? wheel(id * .17 + .05) * .08 : mix(vec3(.75, .7, .62), uPal[1], .25)) * (.5 + .5 * sat(1.6 - r)); vec2 q = vec2(sin(a), cos(a)) * r; float pw = mix(.42, .85, open), p = slit > .5 ? length(q / vec2(.18 + .5 * open * .6, .92)) : slit < -.5 ? length(max(abs(q) - vec2(.5, .02), 0.)) / (.12 + .28 * open) : r / pw;
  float fib = noise(vec2(a * 9., r * 3. + uTime * .1)) * .6 + noise(vec2(a * 31., r * 5.)) * .4, k = smoothstep(1., .92, r); vec3 ir = wheel(id * .17 + .12 * r + .25 * fib + uTime * .03) * (.25 + 1.5 * pow(fib, 1.6)) * (1.3 - .5 * r) + uPal[4] * smoothstep(.12, .0, abs(p - 1.12)) * .3; ir *= smoothstep(1.02, .86, r);
  vec3 c = mix(white * .5, ir * .85, k); c = mix(c, vec3(.004), smoothstep(1.06, .94, p) * k); vec3 rr = reflect(rd, n); c += pow(sat(dot(rr, normalize(uLamp.xyz - vW))), 90.) * 6. + env(rr) * .1; return c; }
vec3 horn(vec3 n, vec3 rd){ float g = noise(vec2(vS.y * 24., vS.x * 3.)) * .5 + .5 * sin(vS.x * 60.); return lit(mix(vec3(.75, .62, .42), vec3(.16, .1, .07), sat(1.2 - vS.x * 1.6)) * (.75 + .25 * g), n, rd, .35, .1, 1.) + hot(vX.x) * vX.y; }
vec3 flesh(vec3 n, vec3 rd){ return lit(mix(vec3(.55, .05, .09), uPal[0], .25) * (.7 + .4 * noise(vS.yz * vec2(22., 40.))), n, rd, .15, 0., 1.) + uPal[0] * .1; }`;
const TAIL = `
void main(){ vec3 rd = normalize(vW - uEyeP), n = normalize(vN); if (dot(n, rd) > 0.) n = -n; vec3 c = skin(n, rd); float away = length(vW - uEyeP);
  c *= exp(-max(away - uFar, 0.) * .45); if (uMirror > -50.) { if (vW.y > uMirror) discard; c *= .42 * exp(-(uMirror - vW.y) * 1.1); } outColor = vec4(min(max(c, 0.), vec3(40.)), 1.); if (any(isnan(c))) outColor = vec4(0., 0., 0., 1.); }`;

/** What the camera sees of the virtual world, for one surface. */
function camera(view, common) {
  const R = common.uCam, I = [R[0], R[3], R[6], R[1], R[4], R[7], R[2], R[5], R[8]], piv = [0, 0, -0.6], e = sub(view.eye, piv), T = common.uCamT;
  return { uVP: surfaceViewProj(view, view.eye), uCamI: I, uPiv: piv, uCamP: T, uEyeP: [0, 1, 2].map((i) => R[i] * e[0] + R[3 + i] * e[1] + R[6 + i] * e[2] + piv[i] + T[i]) };
}

/** Skins take a moment to compile, so the engine asks for them long before a creature is due (see `skin` on each scene). */
export const skinProgram = ({ gpu, library, head }, key, skin) => (library['flesh.' + key] ||= gpu.program(head.replace('in vec2 vUV;', 'const vec2 vUV = vec2(.5);') + FS + skin + TAIL, VS, 'flesh ' + key));
/** The smooth-edged target everything solid is drawn into. There is one, shared with the dancers: it is the biggest thing in memory. */
export function smoothTarget({ gpu, library }, target, whole) {
  const co = library.company; if (co) { if (co.ms && library.fleshMS && co.ms !== library.fleshMS) { library.fleshMS.free(); library.fleshMS = null; } co.ms ||= library.fleshMS; }
  let ms = co ? co.ms : library.fleshMS; if (!ms || ms.w < target.w || ms.h < target.h) { const w = Math.max(whole[0], target.w, ms?.w || 0), h = Math.max(whole[1], target.h, ms?.h || 0); ms?.free(); ms = gpu.msaa(w, h); }
  library.fleshMS = ms; if (co) co.ms = ms; return ms;
}
/** Draw a skeleton that `ctx.store.flesh` holds, over what is already on the surface. */
export function drawFlesh(ctx, target, view, whole, { key, skin, lamp = [0.4, 1.5, 1.6, 2.4], far = 4.4, floor = null, uniforms = {} }) {
  const { gpu, store, library } = ctx, gl = gpu.gl, F = store.flesh; if (!F) return;
  const p = skinProgram(ctx, key, skin), res = (library.fleshOut ||= gpu.program(`#version 300 es
precision highp float; in vec2 vUV; out vec4 o; uniform sampler2D uS; uniform vec2 uUse; void main(){ o = textureLod(uS, vUV * uUse, 0.); }`, undefined, 'flesh resolve')); if (!p.ready() || !res.ready()) return;
  const ms = smoothTarget(ctx, target, whole);
  gl.bindFramebuffer(gl.FRAMEBUFFER, ms.fbo); gl.viewport(0, 0, target.w, target.h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
  const u = { ...ctx.common, ...uniforms, ...camera(view, ctx.common), uSp: F.tex, uLamp: lamp, uFar: far };
  for (const m of floor !== null && view.kind === 'floor' ? [floor, -99] : [-99]) { p.use({ ...u, uMirror: m }); for (const g of F.grades) if (g.n) { p.set({ uR: g.R, uS: g.S, uBase: g.base }); gl.bindVertexArray(g.vao); gl.drawElementsInstanced(gl.TRIANGLES, g.count, gl.UNSIGNED_SHORT, 0, g.n); } }
  gl.bindVertexArray(gpu.vao); gl.disable(gl.DEPTH_TEST); ms.resolve(target.w, target.h); gpu.bind(target); gpu.blend('alpha'); res.use({ uS: ms.out, uUse: [target.w / ms.w, target.h / ms.h] }); gpu.quad(); gpu.blend(null);
}

// ---- ways through the room --------------------------------------------------------
/**
 * A closed road that visits every surface you mapped, however small, and swings out in
 * front of some and deep behind others. Whatever swims along it crosses the corners.
 */
export class Route {
  constructor(room, wide, seed, { near = 0.86, deep = 1.35, more = 1 } = {}) {
    const R = rng(Math.floor(seed * 99991) + 5), eye = room.eye || [0, 0, 3.4], V = room.views, area = (f) => f.size[0] * f.size[1], big = Math.max(...V.map(area)), pts = [];
    for (const f of V) {
      const n = Math.max(1, Math.round((V.length === 1 ? 6 : 3.4 * (area(f) / big) ** 0.7) * more)), wall = f.kind !== 'floor' && f.kind !== 'ceiling';
      for (let i = 0; i < n; i++) { // spread out, not on top of one another
        let best = null, bd = -1; for (let k = 0; k < 7; k++) { const u = lerp(0.12, 0.88, R()), v = lerp(0.18, 0.82, R()), S = add(add(f.O, mul(f.U, u)), mul(f.V, v)), d = Math.min(9, ...pts.map((q) => len(sub(q.S, S)))); if (d > bd) { bd = d; best = S; } }
        const k = wall ? lerp(near, deep, R()) : lerp(0.8, 0.95, R()); pts.push({ S: best, p: add(eye, mul(sub(best, eye), k)) });
      }
    }
    if (V.length === 1) { const f = V[0], m = add(f.O, mul(add(f.U, f.V), 0.5)); for (const s of [-1, 1]) { const S = add(add(m, mul(f.U, s * 0.68)), mul(f.V, (R() - 0.5) * 0.5)); pts.push({ S, p: add(eye, mul(sub(S, eye), 1.1)) }); } } // on a single wall it leaves and comes back
    const left = pts.map((q) => q.p), tour = [left.shift()]; while (left.length) { const at = tour[tour.length - 1]; let b = 0, bd = 1e9; left.forEach((q, i) => { const d = len(sub(q, at)); if (d < bd) { bd = d; b = i; } }); tour.push(left.splice(b, 1)[0]); }
    for (let pass = 0; pass < 6; pass++) for (let i = 1; i < tour.length - 1; i++) for (let j = i + 1; j < tour.length; j++) { const a = tour[i - 1], b = tour[i], c = tour[j], d = tour[(j + 1) % tour.length]; if (len(sub(a, c)) + len(sub(b, d)) < len(sub(a, b)) + len(sub(c, d)) - 1e-6) tour.splice(i, j - i + 1, ...tour.slice(i, j + 1).reverse()); }
    while (tour.length < 5) tour.push(mad(tour[tour.length % 3 % tour.length], [R() - 0.5, R() - 0.5, R() - 0.5], 0.9));
    this.stops = tour; const n = 420, raw = Array.from({ length: n }, (_, i) => this.#raw((i / n) * tour.length)); this.table = [0]; for (let i = 1; i <= n; i++) this.table.push(this.table[i - 1] + len(sub(raw[i % n], raw[i - 1]))); this.long = this.table[n]; this.raw = raw; this.n = n; this.w1 = 5 + 2 * R(); this.w2 = R() * 6;
  }
  #raw(x) { const P = this.stops, n = P.length, i = Math.floor(x), t = x - i, g = (k) => P[(((i + k) % n) + n) % n], [a, b, c, d] = [g(-1), g(0), g(1), g(2)], t2 = t * t, t3 = t2 * t; return [0, 1, 2].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t2 + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t3)); }
  /** The point `s` metres along, round and round. */
  at(s) { const L = this.long; s = ((s % L) + L) % L; const T = this.table; let lo = 0, hi = this.n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= s) lo = m; else hi = m; } const t = (s - T[lo]) / Math.max(1e-6, T[hi] - T[lo]); return v3.lerp ? v3.lerp(this.raw[lo % this.n], this.raw[hi % this.n], t) : add(mul(this.raw[lo % this.n], 1 - t), mul(this.raw[hi % this.n], t)); }
  /** The same, but winding from side to side: the bends belong to the road, so a body follows its own head exactly. */
  wind(s, amp, long = 1) { const p = this.at(s), q = this.at(s + 0.05), T = norm(sub(q, p)), S = norm(cross(T, [0.05, 1, 0.1])), U = cross(S, T), n = Math.max(1, Math.round(this.long / long)), k = (Math.PI * 2 * n) / this.long; return add(p, add(mul(S, amp * Math.sin(k * s)), mul(U, amp * 0.55 * Math.sin(k * 0.5 * Math.round(2) * s + this.w2)))); }
}
/** The wall to live on: the one in the middle, unless another one is far bigger. */
export function homeWall(room) {
  const V = room.views, W = V.filter((f) => f.kind !== 'floor' && f.kind !== 'ceiling'), L = W.length ? W : V, share = (f) => (f.px ? f.px[0] * f.px[1] : f.size[0] * f.size[1]), big = Math.max(...L.map(share)), off = (f) => Math.abs(f.O[0] + (f.U[0] + f.V[0]) / 2 - (room.eye?.[0] || 0));
  return L.filter((f) => share(f) > big * 0.45).sort((a, b) => off(a) - off(b))[0] || L[0];
}
export { add, sub, mul, mad, norm, cross, dot, len, clamp, lerp, RAY };
/** How fast something should move: steady with the tempo, a surge on every beat, a dash after a drop. */
export function stride(sig, base = 0.5) { const T = 60 / (sig.bpm || 118), step = Math.exp(-((((sig.beat % 1) + 1) % 1) * T) * 5); return base * (sig.speed || 1) * (0.45 + 0.55 * sig.energy + 0.75 * step * sig.energy + 2.6 * sig.dropFade(1.3)) * (sig.state === 'break' ? 0.7 : 1) * Math.sqrt((sig.bpm || 118) / 118); }
