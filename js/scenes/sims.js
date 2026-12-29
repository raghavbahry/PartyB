// Scenes that carry state from frame to frame: real fluid dynamics, chemical
// growth, a particle swarm, and a wall that physically comes apart.

import { clamp, lerp, rng, smoothstep, TAU, v3 } from '../core/math.js';
import { surfaceViewProj } from '../map/geometry.js';
import { roomUniforms } from './ricochet.js';
import { MAX_BONES, SPECIES, beast, danceAt, human, packBones } from './figures.js';

const SIM = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
in vec2 vUV; out vec4 o;
`;

/** The flat sheet covering every wall, so ink flows from one to the next. */
function domain(room) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const f of room.views)
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      const x = f.flatO[0] + f.flatU[0] * u + f.flatV[0] * v, y = f.flatO[1] + f.flatU[1] * u + f.flatV[1] * v;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
  const px = 0.04 * (x1 - x0), py = 0.04 * (y1 - y0);
  return [x0 - px, y0 - py, x1 - x0 + 2 * px, y1 - y0 + 2 * py];
}
const sizeFor = (d, base) => { const a = d[2] / d[3]; return a > 1 ? [Math.round(base * Math.min(a, 4)), base] : [base, Math.round(base / Math.max(a, 0.25))]; };

function prog(ctx, key, src, vs) {
  const lib = ctx.library;
  return (lib[key] ||= ctx.gpu.program(src, vs, key));
}
function pass(ctx, p, target, u) {
  ctx.gpu.bind(target); p.use(u); ctx.gpu.quad()
}

// ---- fluid ---------------------------------------------------------------------
/** Where the fluid may be: a coarse map of the sheet with the dark parts of the walls as solid islands. */
function islands(ctx, d, w, h) {
  const { store, gpu, room } = ctx; if (store.openFor === room && store.open) return store.open; if (store.open) gpu.free(store.open); store.openFor = room;
  const cuts = room.views.flatMap((v) => (v.surface?.cuts || []).filter((c) => c.solid !== false).map((c) => [v, c])); if (!cuts.length) return (store.open = gpu.texture(1, 1, { data: new Uint8Array([255]), format: 'r8' }));
  const m = new Uint8Array(w * h).fill(255);
  for (const [v, c] of cuts) { const uu = v.flatU[0] ** 2 + v.flatU[1] ** 2, vv = v.flatV[0] ** 2 + v.flatV[1] ** 2; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const px = d[0] + (d[2] * (x + 0.5)) / w - v.flatO[0], py = d[1] + (d[3] * (y + 0.5)) / h - v.flatO[1], a = ((px * v.flatU[0] + py * v.flatU[1]) / uu - c.x - c.w / 2) / (c.w / 2), b = ((px * v.flatV[0] + py * v.flatV[1]) / vv - c.y - c.h / 2) / (c.h / 2); if (c.round ? a * a + b * b < 1 : Math.abs(a) < 1 && Math.abs(b) < 1) m[y * w + x] = 0; } }
  return (store.open = gpu.texture(w, h, { data: m, format: 'r8' }));
}

export const fluid = {
  id: 'fluid', name: 'Ink', about: 'Navier-Stokes fluid. Kicks detonate in it, the lead line stirs it',
  roles: { break: 0.9, groove: 0.8, intro: 0.8, drop: 0.5 },
  traits: { scale: 0.7, detail: 0.8, motion: 0.6, light: 0.4, organic: 0.8 },
  step(ctx) {
    const { gpu, sig, g, store, dt, seed } = ctx;
    const d = domain(ctx.room);
    const [vw, vh] = sizeFor(d, ctx.q > 0.7 ? 208 : 144), [dw, dh] = sizeFor(d, ctx.q > 0.7 ? 640 : 400);
    if (!store.vel || store.key !== `${vw}x${vh}`) {
      this.dispose(ctx);
      store.key = `${vw}x${vh}`;
      store.vel = gpu.pingpong(vw, vh, { format: 'rgba16f' });
      store.prs = gpu.pingpong(vw, vh, { format: gpu.f32 ? 'r16f' : 'rgba16f', filter: 'nearest' });
      store.tmp = gpu.target(vw, vh, { format: 'rgba16f' });
      store.dye = gpu.pingpong(dw, dh, { format: 'rgba16f' });
    }
    store.dom = d;
    const { vel, prs, tmp, dye } = store;
    const h = Math.min(dt, 1 / 30), tx = [1 / vw, 1 / vh], ext = [d[2], d[3]];
    const adv = prog(ctx, 'fl.adv', `${SIM}uniform sampler2D uV, uS, uOpen; uniform vec2 uExt; uniform float uH, uK;
      void main(){ vec2 v = texture(uV, vUV).xy; vec2 a = vUV - uH * v / uExt; vec4 s = texture(uS, a);
        o = s * uK * texture(uOpen, vUV).r; }`), open = islands(ctx, d, vw, vh);
    pass(ctx, adv, vel.write, { uV: vel.read, uS: vel.read, uExt: ext, uH: h, uK: Math.exp(-h * 0.35), uOpen: open }); vel.swap();
    // Forces: stirring rods on Lissajous paths, blasts on kicks, heat rising.
    const em = store.em ||= Array.from({ length: 5 }, () => [0, 0]);
    const S = new Float32Array(20), F = new Float32Array(20), C = new Float32Array(15);
    for (let i = 0; i < 5; i++) {
      const s = sig.flow * (0.42 + 0.09 * i) + i * 2.1 + seed * 40;
      const r = 0.72 + 0.2 * Math.sin(s * 0.31);
      const x = d[0] + d[2] * (0.5 + 0.42 * r * Math.sin(s * (1 + 0.13 * i)) + 0.05 * (sig.lead - 0.5) * Math.sin(i * 9));
      const y = d[1] + d[3] * (0.5 + 0.38 * r * Math.cos(s * (0.83 + 0.11 * i) + i));
      const vx = clamp((x - em[i][0]) / Math.max(dt, 1e-3), -3, 3), vy = clamp((y - em[i][1]) / Math.max(dt, 1e-3), -3, 3);
      const first = em[i][0] === 0; em[i] = [x, y];
      const on = first ? 0 : 1;
      S.set([x, y, 0.035 + 0.04 * sig.bands[0], i], i * 4);
      F.set([vx * 1.5 * on, vy * 1.5 * on, (i < 3 ? 1 : 0.6) * sig.kickHit * 3.4, 0], i * 4);
      const a = (0.2 + 1.3 * sig.bands[(i % 4)]) * h * 2.6 * on;
      C.set([i % 3 === 0 ? a : 0, i % 3 === 1 ? a : 0, (i % 3 === 2 ? a * 0.5 : 0) + sig.kickHit * 0.07], i * 3);
    }
    const splat = prog(ctx, 'fl.splat', `${SIM}uniform sampler2D uS; uniform vec4 uP[5], uF[5]; uniform vec3 uC[5]; uniform vec2 uO2, uExt; uniform float uMode, uH, uBuoy; uniform sampler2D uD;
      void main(){ vec4 s = texture(uS, vUV); vec2 p = uO2 + uExt * vUV;
        for (int i = 0; i < 5; i++){ vec2 d = p - uP[i].xy; float r = uP[i].z, g = exp(-dot(d, d) / (r * r));
          if (uMode < .5) { s.xy += uF[i].xy * g * .5; float R = length(d); s.xy += d / (R + .02) * uF[i].z * exp(-R * R / (r * r * 9.)); }
          else s.xyz += uC[i] * g; }
        if (uMode < .5) { vec3 q = texture(uD, vUV).xyz; s.y += (q.x + q.y + 2. * q.z) * uBuoy * uH; vec2 e = smoothstep(vec2(0.), vec2(.03), vUV) * smoothstep(vec2(1.), vec2(.97), vUV); s.xy *= e.x * e.y; }
        o = s; }`);
    const su = { uP: S, uF: F, uC: C, uO2: [d[0], d[1]], uExt: ext, uH: h };
    pass(ctx, splat, vel.write, { ...su, uS: vel.read, uD: dye.read, uMode: 0, uBuoy: lerp(-0.25, 0.9, g[3]) }); vel.swap();
    const vort = prog(ctx, 'fl.vort', `${SIM}uniform sampler2D uV; uniform vec2 uT; uniform float uH, uE;
      float curl(vec2 p){ return texture(uV, p + vec2(uT.x, 0.)).y - texture(uV, p - vec2(uT.x, 0.)).y - texture(uV, p + vec2(0., uT.y)).x + texture(uV, p - vec2(0., uT.y)).x; }
      void main(){ float c = curl(vUV); vec2 g = vec2(abs(curl(vUV + vec2(0., uT.y))) - abs(curl(vUV - vec2(0., uT.y))), abs(curl(vUV - vec2(uT.x, 0.))) - abs(curl(vUV + vec2(uT.x, 0.))));
        g /= length(g) + 1e-4; vec2 v = texture(uV, vUV).xy + g * c * uE * uH; o = vec4(clamp(v, -6., 6.), 0., 0.); }`);
    pass(ctx, vort, vel.write, { uV: vel.read, uT: tx, uH: h, uE: 1.2 + 3.5 * g[4] + 2 * sig.energy }); vel.swap();
    const div = prog(ctx, 'fl.div', `${SIM}uniform sampler2D uV; uniform vec2 uT;
      void main(){ float a = texture(uV, vUV + vec2(uT.x, 0.)).x - texture(uV, vUV - vec2(uT.x, 0.)).x + texture(uV, vUV + vec2(0., uT.y)).y - texture(uV, vUV - vec2(0., uT.y)).y; o = vec4(a * .5, 0., 0., 1.); }`);
    pass(ctx, div, tmp, { uV: vel.read, uT: tx });
    const jac = prog(ctx, 'fl.jac', `${SIM}uniform sampler2D uP, uD; uniform vec2 uT;
      void main(){ float s = texture(uP, vUV + vec2(uT.x, 0.)).r + texture(uP, vUV - vec2(uT.x, 0.)).r + texture(uP, vUV + vec2(0., uT.y)).r + texture(uP, vUV - vec2(0., uT.y)).r; o = vec4((s - texture(uD, vUV).r) * .25, 0., 0., 1.); }`);
    for (let i = 0; i < 18; i++) { pass(ctx, jac, prs.write, { uP: prs.read, uD: tmp, uT: tx }); prs.swap(); }
    const grad = prog(ctx, 'fl.grad', `${SIM}uniform sampler2D uP, uV, uOpen; uniform vec2 uT;
      void main(){ vec2 g = vec2(texture(uP, vUV + vec2(uT.x, 0.)).r - texture(uP, vUV - vec2(uT.x, 0.)).r, texture(uP, vUV + vec2(0., uT.y)).r - texture(uP, vUV - vec2(0., uT.y)).r); o = vec4((texture(uV, vUV).xy - g * .5) * texture(uOpen, vUV).r, 0., 0.); }`);
    pass(ctx, grad, vel.write, { uP: prs.read, uV: vel.read, uT: tx, uOpen: open }); vel.swap();
    pass(ctx, adv, dye.write, { uV: vel.read, uS: dye.read, uExt: ext, uH: h, uK: Math.exp(-h * lerp(0.35, 0.8, sig.energy)), uOpen: open }); dye.swap();
    pass(ctx, splat, dye.write, { ...su, uS: dye.read, uMode: 1 }); dye.swap();
  },
  uniforms: ({ store }) => ({ uDye: store.dye?.read, uVel: store.vel?.read, uDom: store.dom || [0, 0, 1, 1], uDT: store.dye ? [1 / store.dye.w, 1 / store.dye.h] : [1, 1] }),
  dispose({ gpu, store }) { for (const k of ['vel', 'prs', 'tmp', 'dye', 'open']) if (store[k]) { gpu.free(store[k]); store[k] = null; } store.openFor = null; },
  glsl: `
uniform sampler2D uDye, uVel; uniform vec4 uDom; uniform vec2 uDT;
vec3 D(vec2 q){ return texture(uDye, q).xyz; }
float hD(vec2 q){ vec3 d = D(q); return log(1. + d.x + d.y + d.z * 1.6); }
vec3 scene(){
  vec2 q = (P - uDom.xy) / uDom.zw; vec3 d = D(q); float m = uG[0];
  vec2 e = uDT * 1.3; vec2 g = vec2(hD(q + vec2(e.x, 0.)) - hD(q - vec2(e.x, 0.)), hD(q + vec2(0., e.y)) - hD(q - vec2(0., e.y)));
  vec3 n = normalize(vec3(-g * 5.5, 1.)); float h = hD(q); vec3 c;
  vec3 dye = uPal[0] * d.x + uPal[1] * d.y + uPal[4] * d.z * .8;
  if (m < .4) { // luminous ink
    c = dye * (.55 + 1.6 * smoothstep(0., .22, length(g))) / (1. + .5 * h); float sp = pow(sat(dot(reflect(vec3(0., 0., -1.), n), normalize(vec3(.5, .7, .6)))), 26.);
    c += uPal[4] * sp * .5 * sat(h); c += mix(uPal[0], uPal[2], .5) * length(g) * 1.1;
  } else if (m < .7) { // oil on black water
    vec3 r = reflect(normalize(vec3(RDL.xy * .5, -1.)), n); c = env(r) * (film(n.z, .5 + h * 1.5) * .8 + .12) * smoothstep(.02, .7, h) * .8 + dye * .1;
  } else { // fire and smoke
    float t = 1. - exp(-(d.x * .5 + d.y * .7 + d.z * 1.4) * .75); c = ramp(t * 1.25) * t * 1.5; c *= .5 + .9 * smoothstep(0., .35, length(g));
  }
  return c * (.8 + .5 * uPulse);
}`,
};

// ---- reaction-diffusion --------------------------------------------------------
const REGIMES = [[0.0545, 0.062], [0.0367, 0.0649], [0.029, 0.057], [0.078, 0.061], [0.039, 0.058], [0.026, 0.051]];
export const coral = {
  id: 'coral', name: 'Growth', about: 'Living patterns that grow like coral and get burned back by the kick',
  roles: { intro: 0.9, groove: 0.9, break: 0.7, build: 0.8 },
  traits: { scale: 0.3, detail: 1, motion: 0.3, light: 0.6, organic: 0.9 },
  step(ctx) {
    const { gpu, sig, g, store, seed } = ctx;
    const d = domain(ctx.room), [w, h] = sizeFor(d, ctx.q > 0.7 ? 360 : 260);
    const fresh = !store.rd || store.key !== `${w}x${h}` || store.seed !== seed;
    if (!store.rd || store.key !== `${w}x${h}`) {
      this.dispose(ctx);
      store.rd = gpu.pingpong(w, h, { format: gpu.f32 && gpu.f32linear ? 'rgba32f' : 'rgba16f', wrap: 'clamp' });
      store.key = `${w}x${h}`;
    }
    store.dom = d; store.seed = seed;
    const R = REGIMES[Math.floor(g[1] * 5.999)];
    const p = prog(ctx, 'rd.step', `${SIM}uniform sampler2D uS; uniform vec2 uT, uExt, uO2; uniform vec4 uFK; uniform float uInit, uSd, uRing, uBurn, uTm;
      uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
      float h(vec2 p){ uvec2 q = uvec2(ivec2(floor(p)) + 4096); return float(pcg(q.x + pcg(q.y + uint(uSd * 9999.)))) / 4294967295.; }
      void main(){ vec2 q = vUV; if (uInit > .5) { float a = step(.86, h(floor(q * uExt * 8.))); o = vec4(1. - a * .5, a * .5, 0., 1.); return; }
        vec2 c = texture(uS, q).xy;
        vec2 l = -c; vec2 e = uT;
        l += .2 * (texture(uS, q + vec2(e.x, 0.)).xy + texture(uS, q - vec2(e.x, 0.)).xy + texture(uS, q + vec2(0., e.y)).xy + texture(uS, q - vec2(0., e.y)).xy);
        l += .05 * (texture(uS, q + e).xy + texture(uS, q - e).xy + texture(uS, q + vec2(e.x, -e.y)).xy + texture(uS, q + vec2(-e.x, e.y)).xy);
        vec2 P = uO2 + uExt * q; float r = length(P);
        float f = uFK.x + .006 * sin(P.x * 1.7 + uTm) * uFK.z, k = uFK.y + .0016 * sin(P.y * 2.3 - uTm * .7) * uFK.z;
        float ring = exp(-pow((r - uRing) / .05, 2.)) * uBurn; k += ring * .0045 * smoothstep(.1, .5, uRing);
        float abb = c.x * c.y * c.y; vec2 v = c + vec2(1. * l.x - abb + f * (1. - c.x), .5 * l.y + abb - (k + f) * c.y);
        float sd = step(.9994, h(floor(q * uExt * 14.) + floor(uTm * 3.) * 31.)); v = mix(v, vec2(.5, .3), sd);
        o = vec4(clamp(v, 0., 1.), v.y - c.y, 1.); }`);
    const u = { uT: [1 / w, 1 / h], uExt: [d[2], d[3]], uO2: [d[0], d[1]], uFK: [R[0], R[1], 1, 0], uSd: seed % 1, uRing: sig.kicks[0] * 1.5, uBurn: Math.exp(-sig.kicks[0] * 1.6) * (0.4 + sig.energy), uTm: sig.flow };
    if (fresh) { for (let i = 0; i < 2; i++) { pass(ctx, p, store.rd.write, { ...u, uInit: 1, uS: store.rd.read }); store.rd.swap(); } store.age = 0; }
    store.age++;
    const n = store.age < 50 ? 52 : Math.round(8 + 10 * sig.energy);
    for (let i = 0; i < n; i++) { pass(ctx, p, store.rd.write, { ...u, uInit: 0, uS: store.rd.read }); store.rd.swap(); }
  },
  uniforms: ({ store }) => ({ uRD: store.rd?.read, uDom: store.dom || [0, 0, 1, 1], uDT: store.rd ? [1 / store.rd.w, 1 / store.rd.h] : [1, 1] }),
  dispose({ gpu, store }) { if (store.rd) { gpu.free(store.rd); store.rd = null; } },
  glsl: `
uniform sampler2D uRD; uniform vec4 uDom; uniform vec2 uDT;
float V(vec2 q){ // smooth out the grid
  vec2 e = uDT * .5; return .25 * (texture(uRD, q + e).y + texture(uRD, q - e).y + texture(uRD, q + vec2(e.x, -e.y)).y + texture(uRD, q + vec2(-e.x, e.y)).y); }
vec3 scene(){
  vec2 q = (P - uDom.xy) / uDom.zw; float v = V(q); vec2 e = uDT;
  vec2 g = vec2(V(q + vec2(e.x, 0.)) - V(q - vec2(e.x, 0.)), V(q + vec2(0., e.y)) - V(q - vec2(0., e.y)));
  vec3 n = normalize(vec3(-g * 11., 1.)); float h = smoothstep(.06, .34, v), m = uG[0]; vec3 L = normalize(vec3(sin(uFlow * .4), cos(uFlow * .3), .55)); vec3 c;
  float front = sat(abs(texture(uRD, q).z) * 260.); vec3 r = reflect(normalize(vec3(RDL.xy * .6, -1.)), n);
  float edge = exp(-pow((v - .17) / .035, 2.)), wave = shock(length(P), 1.5, .16);
  if (m < .36) { c = env(r) * h * .75 * mix(vec3(1.), film(n.z, .8) * 1.3, uG[5]) + uPal[1] * edge * (.1 + 1.6 * wave); }
  else if (m < .7) { c = cyc(v * 1.4 + uPhrase + length(P) * .15) * edge * (.45 + 2.2 * wave + .5 * uPulse) + uPal[3] * h * .6 + uPal[4] * front * .35; }
  else { float d = sat(dot(n, L)); c = mix(uPal[3] * .25, mix(uPal[0], uPal[4], .35), h) * (d * d * 1.3 + .05); c += uPal[4] * pow(sat(dot(reflect(-L, n), vec3(0., 0., 1.))), 30.) * h * .7; c += uPal[1] * edge * wave * 1.5; }
  return c;
}`,
};

// ---- swarm ---------------------------------------------------------------------
const NOISE = `
uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float h(uint n){ return float(pcg(n)) / 4294967295.; }
vec3 sn(vec3 p){ return vec3(sin(p.y * 1.7 + cos(p.z * 1.3)) + .5 * sin(p.z * 3.7 + 1.3 * sin(p.x * 2.9)), sin(p.z * 1.9 + cos(p.x * 1.1)) + .5 * sin(p.x * 3.3 + 1.7 * sin(p.y * 3.1)), sin(p.x * 1.5 + cos(p.y * 1.7)) + .5 * sin(p.y * 3.9 + 1.1 * sin(p.z * 2.7))); }
vec3 curl(vec3 p){ const float e = .08; vec3 dx = vec3(e, 0, 0), dy = vec3(0, e, 0), dz = vec3(0, 0, e);
  vec3 a = sn(p + dx) - sn(p - dx), b = sn(p + dy) - sn(p - dy), c = sn(p + dz) - sn(p - dz);
  return vec3(b.z - c.y, c.x - a.z, a.y - b.x) / (2. * e); }`;
export const swarm = {
  id: 'swarm', name: 'Swarm', about: 'A quarter of a million particles that become dancers, animals, sand and galaxies',
  roles: { groove: 0.9, break: 0.9, build: 1, drop: 1, peak: 0.8 },
  traits: { scale: 0.6, detail: 0.9, motion: 0.9, light: 0.4, organic: 0.7 }, particles: true, grounded: true,
  step(ctx) {
    const { gpu, sig, g, store, dt, seed, wide } = ctx;
    const n = ctx.q > 0.85 ? 512 : ctx.q > 0.6 ? 400 : 256;
    if (!store.pos || store.n !== n) {
      this.dispose(ctx);
      const o = { format: gpu.f32 ? 'rgba32f' : 'rgba16f', filter: 'nearest' };
      store.pos = gpu.pingpong(n, n, o); store.vel = gpu.pingpong(n, n, o); store.n = n; store.fresh = true;
    }
    const mode = store.mode = [0, 1, 2, 3, 4, 5, 0, 3][Math.floor(g[0] * 7.999)];
    let bones = null, total = 0, at = [0, 0, 0, 1];
    if (mode === 0 || mode === 4) {
      const hot = sig.energy > 0.7;
      const body = mode === 0 ? human(danceAt(sig.beat, seed, { mood: sig.state === 'break' ? 'slow' : hot ? 'peak' : 'groove', every: sig.state === 'break' ? 4 : 1, energy: 0.6 + 0.4 * sig.energy }))
        : beast(sig.beat, Object.keys(SPECIES)[Math.floor(g[2] * 3.999)], { stride: 1 });
      bones = store.bones ||= new Float32Array(MAX_BONES * 8);
      bones.fill(0);
      const [r] = packBones([body], bones); store.nb = r[1];
      for (let i = 0; i < r[1]; i++) {
        const b = body.bones[i];
        total += (v3.len(v3.sub([b[4], b[5], b[6]], [b[0], b[1], b[2]])) + b[3]) * (b[3] + b[7]);
      }
      const fl = ctx.room.floor, z = fl ? Math.min(0.75, fl.z1 * 0.45) : -0.35;
      at = mode === 0 ? [0, fl ? fl.y : -1.0, z, 1.12] : [0.1, fl ? fl.y : -0.85, z, fl ? 1.05 : 1.3];
    }
    const b = ctx.room.bounds || { lo: [-1.8, -1, 0], hi: [1.8, 1, 0] }, fl = ctx.room.floor;
    if (store.for !== ctx.room) { store.for = ctx.room; store.solid = roomUniforms(ctx.room); }
    const u = {
      uPos: store.pos.read, uVel: store.vel.read, uH: Math.min(dt, 1 / 30), uT: sig.flow, uMode: mode, uFresh: store.fresh ? 1 : 0, uSd: seed,
      uKick: sig.kick, uHit: sig.kickHit, uTen: sig.tension, uDropHit: sig.dropHit, uEn: sig.energy, uBeat: sig.beat, uWide: wide, uG4: [g[3], g[4], g[5], g[6]],
      ...store.solid, uZ: fl ? [0, fl.z1] : [-1.4, 0.1], uLo: fl ? fl.y : b.lo[1], uB: bones || store.zero || (store.zero = new Float32Array(MAX_BONES * 8)), uNB: store.nb || 0, uTot: total, uAt: at, uN: n, uBand: sig.bands,
    };
    const head = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
out vec4 o; uniform sampler2D uPos, uVel; uniform float uH, uT, uSd, uKick, uHit, uTen, uDropHit, uEn, uBeat, uWide, uLo, uTot; uniform int uMode, uFresh, uNB, uN; uniform vec4 uG4, uAt, uBand; uniform vec2 uZ; uniform vec4 uB[${MAX_BONES * 2}]; uniform vec4 uRO[6], uRU[6], uRV[6]; uniform vec3 uRN[6]; uniform int uRC;
${NOISE}
const float TAU = 6.2831853;
vec3 ball(uint i){ float a = h(i) * TAU, z = h(i + 1u) * 2. - 1.; return vec3(sqrt(1. - z * z) * vec2(cos(a), sin(a)), z); }
vec3 body(uint id){ // a fixed spot on the moving skin
  float w = h(id * 7u + 3u) * uTot, s = 0.; int k = 0;
  for (int i = 0; i < uNB; i++){ vec4 A = uB[i * 2], B = uB[i * 2 + 1]; s += (length(B.xyz - A.xyz) + A.w) * (A.w + B.w); k = i; if (s >= w) break; }
  vec4 A = uB[k * 2], B = uB[k * 2 + 1]; float t = h(id * 7u + 5u); vec3 d = B.xyz - A.xyz; float L = length(d); d = L > 1e-4 ? d / L : vec3(0, 1, 0);
  vec3 r = ball(id * 7u + 9u); r = normalize(r - d * dot(r, d) * (t > .06 && t < .94 ? 1. : .2)); return (mix(A.xyz, B.xyz, t) + r * mix(A.w, B.w, t) * .98) * uAt.w + uAt.xyz; }
void main(){ ivec2 c = ivec2(gl_FragCoord.xy); uint id = uint(c.x + c.y * uN) + uint(uSd * 1e5) * 17u; vec4 P = texelFetch(uPos, c, 0), V = texelFetch(uVel, c, 0);
  vec3 p = P.xyz, v = V.xyz; float r1 = h(id * 3u + 1u), r2 = h(id * 3u + 2u);`;
    const force = prog(ctx, 'sw.vel', `${head}
  vec3 f = vec3(0); float drag = 1.6, loose = step(.93, r1);
  if (uMode == 0 || uMode == 4) { vec3 tg = body(id); vec3 d = tg - p; float k = mix(150., 5., loose) * (1. - .55 * uTen); f += d * k; drag = mix(17., 2., loose);
    f += curl(p * 2.2 + uT * .3) * (loose * 2.2 + .5 + 5. * uTen * r2); f += normalize(p - uAt.xyz - vec3(0., .9, 0.) + 1e-3) * uKick * (3. + 22. * step(.8, r2)); }
  else if (uMode == 1) { vec3 q = p - vec3(0., 0., -.7); float t = .5 * uG4.x + .2; q.yz *= mat2(cos(t), -sin(t), sin(t), cos(t)); float r = length(q.xz) + .02; float R = .15 + 1.9 * sqrt(r2);
    float a = atan(q.z, q.x); vec3 tn = vec3(-sin(a), 0., cos(a)); float arm = cos(a * 2. + log(r) * 4.5 - uT * .5); vec3 w = tn * 1.15 / sqrt(r + .1) + vec3(cos(a), 0., sin(a)) * (R - r) * 1.6 - tn * arm * .3; w.y = -q.y * 4. + .3 * uKick * sin(r * 9.);
    w.yz *= mat2(cos(-t), -sin(-t), sin(-t), cos(-t)); f += (w - v) * 5.; drag = .2; f += curl(p * 3. + uT * .2) * .5; }
  else if (uMode == 2) { vec3 w = curl(p * (.7 + uG4.y) + vec3(0., 0., uT * .16)) * .75; w += curl(p * 2.7 - uT * .1) * .18; f += (w * (.5 + uEn + uKick) - v) * 4.; f -= p * .35 * dot(p, p) * .25; drag = .1; }
  else if (uMode == 3) { f.y -= 3.6; drag = .15; f.x += .5 * sin(uT * .6 + p.y * 2.); f += curl(p * 1.6 + uT * .2) * .35; if (p.y < uLo + .06) { float n = pow(abs(sin(p.x * 3.14159 * (2. + floor(uG4.y * 4.))) * sin(p.z * 6. + uBeat)), .7); v.y += uHit * (1.6 + 3.4 * n) * (.35 + r2); v.xz += (ball(id + uint(uBeat * 4.)).xz) * uHit * .5; } }
  else { float s = floor(uBeat / 8.); float e = smoothstep(0., .25, fract(uBeat / 8.)); vec3 A, B; for (int k = 0; k < 2; k++){ float m = mod(s + float(k) + floor(uG4.z * 5.), 5.); vec3 b = ball(id * 11u), q; float a = h(id * 13u) * TAU, u2 = h(id * 13u + 1u);
      if (m < 1.) q = b * .92; else if (m < 2.) { vec3 g = floor(vec3(h(id), h(id + 9u), h(id + 19u)) * 7.) / 3. - 1.; q = g * .75; } else if (m < 3.) { float w = a * 1.; q = vec3((.68 + .24 * cos(3. * w)) * cos(2. * w), (.68 + .24 * cos(3. * w)) * sin(2. * w), .3 * sin(3. * w)) * 1.05 + b * .09; } else if (m < 4.) { q = vec3((u2 - .5) * 3.4, .5 * sin((u2 - .5) * 9. + uT) * cos(a * 2.) + .18 * sin(a), .4 * cos(a)); } else { float hgt = u2 * 2. - 1.; float R = .12 + .75 * hgt * hgt; q = vec3(cos(a + hgt * 3. + uT) * R, hgt * .95, sin(a + hgt * 3. + uT) * R); }
      if (k == 0) A = q; else B = q; } vec3 tg = mix(A, B, e); float t = uT * .25; tg.xz *= mat2(cos(t), -sin(t), sin(t), cos(t)); tg.z -= .5; f += (tg * (1. + .13 * uKick) - p) * 34.; drag = 7.; f += curl(p * 2.5 + uT * .4) * (.6 + 5. * uTen); }
  f += (vec3(0., 0., -.4) - p) * uTen * uTen * 16. * (.4 + r1); // everything is pulled in before the drop
  vec3 away = p - vec3(0., -.1, -.6); v += normalize(away + 1e-3) * uDropHit * (3. + 9. * r2) ;
  v += f * uH; v *= exp(-drag * uH); float sp = length(v); if (sp > 14.) v *= 14. / sp;
  if (uMode == 3) for (int s = 0; s < uRC; s++){ if (uRO[s].w > .5) continue; vec3 q = p - uRO[s].xyz; float d = dot(q, uRN[s]), a = dot(q, uRU[s].xyz); if (d < .015 && a > 0. && a < uRU[s].w && dot(v, uRN[s]) < 0.) v -= 1.55 * dot(v, uRN[s]) * uRN[s]; } // grains bounce off each wall
  if (uFresh == 1) v = vec3(0); o = vec4(v, 0.); }`);
    const move = prog(ctx, 'sw.pos', `${head}
  p += v * uH; if (uMode == 3) { if (p.y < uLo + .01) p.y = uLo + .01 + (uLo + .01 - p.y) * .25; float X = uWide * 1.02; if (abs(p.x) > X) p.x = sign(p.x) * X - (p.x - sign(p.x) * X); if (P.w < 0.) { p = vec3((h(id + uint(uT * 60.)) * 2. - 1.) * X, 1.15 + r1 * .5, mix(uZ.x + .05, uZ.y, r2)); } p.z = clamp(p.z, uZ.x, uZ.y);
    if (uZ.y > .2) for (int s = 0; s < uRC; s++){ if (uRO[s].w > .5) continue; vec3 q = p - uRO[s].xyz; float d = dot(q, uRN[s]), a = dot(q, uRU[s].xyz); if (d < .012 && a > 0. && a < uRU[s].w) p += uRN[s] * (.012 - d); } }
  float life = P.w - uH * (uMode == 3 ? .22 : .08) * (.5 + r1); if (life < 0. && uMode != 3) life = 1.; if (uMode == 3 && P.w < 0.) life = 1.;
  if (dot(p, p) > 60.) p = ball(id) * 1.5; if (uFresh == 1) { p = uMode == 0 || uMode == 4 ? body(id) + ball(id) * .2 : vec3((r1 * 2. - 1.) * uWide, r2 * 2. - 1., -h(id) * 1.2); life = h(id * 5u); }
  o = vec4(p, life); }`);
    // Run the physics at a steady rate so slow projectors do not change the choreography.
    pass(ctx, force, store.vel.write, u); store.vel.swap();
    pass(ctx, move, store.pos.write, { ...u, uVel: store.vel.read }); store.pos.swap();
    store.fresh = false;
  },
  uniforms: () => ({}),
  after(ctx, target, view) { // points on top of the faint background
    const { gpu, store, sig, common } = ctx; const gl = gpu.gl;
    const p = prog(ctx, 'sw.draw', `#version 300 es
precision highp float; in vec4 vC; out vec4 o; void main(){ vec2 q = gl_PointCoord * 2. - 1.; float r = dot(q, q); if (r > 1.) discard; o = vec4(vC.rgb * (1. - r) * vC.a, 0.); }`, `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D uPos, uVel; uniform mat4 uVP; uniform mat3 uCam; uniform vec3 uCamT, uPal[5]; uniform vec2 uRes; uniform float uSize, uPulse, uPhrase, uAmp, uHat, uMode, uSd; uniform int uN; out vec4 vC;
${NOISE}
vec3 cyc(float t){ t = fract(t) * 3.; float f = fract(t); f = f * f * (3. - 2. * f); return t < 1. ? mix(uPal[0], uPal[1], f) : t < 2. ? mix(uPal[1], uPal[2], f) : mix(uPal[2], uPal[0], f); }
void main(){ ivec2 c = ivec2(gl_VertexID % uN, gl_VertexID / uN); vec4 P = texelFetch(uPos, c, 0); vec3 v = texelFetch(uVel, c, 0).xyz; uint id = uint(gl_VertexID);
  vec3 piv = vec3(0., 0., -.6); vec3 w = transpose(uCam) * (P.xyz - piv - uCamT) + piv; vec4 q = uVP * vec4(w, 1.); q.y = -q.y; gl_Position = q; float sp = length(v), r = h(id * 91u);
  float big = pow(r, 14.); gl_PointSize = clamp(uSize * (1. + 3.5 * big) / q.w, 1., 26.);
  vec3 col = mix(cyc(uPhrase + .16 * r + sp * .06 + P.y * .16), uPal[4], clamp(sp * .035 + big * .5 + uHat * step(.985, r), 0., 1.)); float fade = smoothstep(0., .08, P.w) * smoothstep(1., .92, P.w); if (uMode < .5 || uMode > 3.5) fade = 1.;
  vC = vec4(col, uAmp * fade * (.55 + .9 * uPulse) * (1. + 6. * big + 9. * uHat * step(.99, r)) * clamp(1.6 - q.w * .12, .3, 1.4)); }`);
    gpu.bind(target); gpu.blend('add');
    p.use({ ...common, uPos: store.pos.read, uVel: store.vel.read, uVP: surfaceViewProj(view, view.eye), uRes: [target.w, target.h], uSize: (target.h / 1080) * 9.5, uAmp: (store.mode === 3 && ctx.room.floor ? 0.3 : 1) * 0.5 * (512 * 512) / (store.n * store.n) * clamp(700 / target.h, 0.5, 2.4) * 0.12, uN: store.n, uMode: store.mode });
    gl.drawArrays(gl.POINTS, 0, store.n * store.n);
    gpu.blend(null); void sig;
  },
  dispose({ gpu, store }) { for (const k of ['pos', 'vel']) if (store[k]) { gpu.free(store[k]); store[k] = null; } },
  glsl: `vec3 scene(){ float r = length(P * vec2(.8, 1.)); vec3 c = uPal[3] * exp(-r * r * 1.4) * (.1 + .25 * uPulse); c += uPal[0] * shock(r, 1.8, .05) * .05; return c; }`,
};

// ---- collapse --------------------------------------------------------------------
/** Voronoi shards of a w x h wall, extruded. Front faces fan out from the seed. */
export function shatter(w, h, n, seed, thick = 0.09) {
  const R = rng(seed), pts = [];
  for (let i = 0; i < n; i++) {
    let best = null, bd = -1;
    for (let k = 0; k < 5; k++) { // spread the seeds so shards vary but never splinter
      const c = [R() * w, R() * h]; let d = 1e9;
      for (const p of pts) d = Math.min(d, Math.hypot(p[0] - c[0], p[1] - c[1]));
      if (d > bd) { bd = d; best = c; }
    }
    pts.push(best);
  }
  const V = [];
  const push = (x, y, z, nx, ny, nz, cx, cy, r, e) => V.push(x, y, z, nx, ny, nz, cx, cy, r, e);
  pts.forEach((c, i) => {
    let poly = [[0, 0], [w, 0], [w, h], [0, h]];
    const near = pts.map((p, j) => [Math.hypot(p[0] - c[0], p[1] - c[1]), j]).sort((a, b) => a[0] - b[0]);
    for (const [d, j] of near) {
      if (j === i) continue;
      const rad = Math.max(...poly.map((q) => Math.hypot(q[0] - c[0], q[1] - c[1])));
      if (d > 2 * rad) break;
      const q = pts[j], m = [(c[0] + q[0]) / 2, (c[1] + q[1]) / 2], nx = q[0] - c[0], ny = q[1] - c[1];
      const side = (a) => (a[0] - m[0]) * nx + (a[1] - m[1]) * ny, out = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length], sa = side(a), sb = side(b);
        if (sa <= 0) out.push(a);
        if (sa * sb < 0) { const t = sa / (sa - sb); out.push([lerp(a[0], b[0], t), lerp(a[1], b[1], t)]); }
      }
      poly = out; if (poly.length < 3) return;
    }
    const r = R(), th = thick * (0.6 + 0.9 * R());
    for (let k = 0; k < poly.length; k++) {
      const a = [poly[k][0] - c[0], poly[k][1] - c[1]], b = [poly[(k + 1) % poly.length][0] - c[0], poly[(k + 1) % poly.length][1] - c[1]];
      push(0, 0, 0, 0, 0, 1, c[0], c[1], r, 0); push(a[0], a[1], 0, 0, 0, 1, c[0], c[1], r, 1); push(b[0], b[1], 0, 0, 0, 1, c[0], c[1], r, 1);
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l;
      for (const [p, z] of [[a, 0], [b, 0], [b, -th], [a, 0], [b, -th], [a, -th]]) push(p[0], p[1], z, nx, ny, 0, c[0], c[1], r, 1 + z / th);
      push(0, 0, -th, 0, 0, -1, c[0], c[1], r, 0); push(b[0], b[1], -th, 0, 0, -1, c[0], c[1], r, 0); push(a[0], a[1], -th, 0, 0, -1, c[0], c[1], r, 0);
    }
  });
  return new Float32Array(V);
}

export const collapse = {
  id: 'collapse', name: 'Collapse', about: 'Your actual walls crack, burst, fall under gravity and rebuild themselves',
  roles: { drop: 1, build: 0.9, peak: 0.8, groove: 0.5 }, mesh: true, grounded: true,
  traits: { scale: 0.6, detail: 0.7, motion: 0.8, light: 0.5, organic: 0 },
  step(ctx) {
    const { gpu, sig, g, store, seed } = ctx; const gl = gpu.gl;
    const key = `${seed.toFixed(5)}|${ctx.room.views.map((v) => v.size.map((s) => s.toFixed(2))).join()}`;
    if (store.key !== key) {
      this.dispose(ctx); store.key = key;
      const area = ctx.room.views.reduce((s, v) => s + v.size[0] * v.size[1], 0), dens = lerp(26, 60, g[1]);
      // The floor stays whole: it is what the rubble lands on.
      const break_ = ctx.room.floor ? ctx.room.views.filter((v) => v.kind !== 'floor') : ctx.room.views;
      store.parts = (break_.length ? break_ : ctx.room.views).map((v, i) => {
        const data = shatter(v.size[0], v.size[1], Math.round(clamp((dens * v.size[0] * v.size[1] * 7) / Math.max(area, 7), 12, 320)), Math.floor(seed * 1e6) + i * 7);
        const vao = gl.createVertexArray(), vbo = gl.createBuffer();
        gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        [[0, 3, 0], [1, 3, 12], [2, 4, 24]].forEach(([loc, n, off]) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, 40, off); });
        gl.bindVertexArray(gpu.vao);
        return { vao, vbo, count: data.length / 10, view: v };
      });
    }
    // Timeline, in beats. Drops always burst; otherwise once per phrase.
    const b = ((sig.phraseBeat % 32) + 32) % 32, beat = 60 / (sig.bpm || 128);
    let fall = -1, heal = 0;
    if (sig.state === 'build') { heal = smoothstep(0.05, 0.75, sig.tension); fall = heal >= 1 ? -1 : 1.6; }
    else if (sig.dropAge < 12 * beat) { fall = sig.dropAge; heal = smoothstep(8 * beat, 12 * beat, sig.dropAge); }
    else if (b >= 16 && b < 30) { fall = (b - 16) * beat; heal = smoothstep(9, 14, b - 16); }
    const fl = ctx.room.floor;
    store.u = { uGround: fl ? fl.y : -99, uFall: fall, uHeal: heal, uCrack: clamp(0.12 + 0.9 * sig.kick * sig.energy + 0.8 * sig.tension), uImpact: [Math.sin(sig.phraseIndex * 2.4 + seed * 50) * 0.8, 0.4 * Math.cos(sig.phraseIndex * 1.7 + seed * 9), 0] };
  },
  after(ctx, target, view) {
    const { gpu, store, common, g } = ctx; const gl = gpu.gl;
    const p = prog(ctx, 'co.draw', ctx.head.replace('in vec2 vUV;', 'in vec3 vW, vN; in vec4 vD; const vec2 vUV = vec2(.5);') + `
uniform vec3 uSN2; uniform float uStyle, uFall, uHeal, uCrack;
void main(){ vec3 n = normalize(vN), rd = normalize(vW - uEye); if (dot(n, rd) > 0.) n = -n; float r = vD.x, e = vD.y, side = vD.z, age = vD.w; vec3 rf = reflect(rd, n), c;
  float nv = sat(dot(n, -rd)); vec3 L = vec3(1.6 * sin(uFlow * .3), 1.1, 1.4) - vW; float ld = length(L); L /= ld; float dif = sat(dot(n, L)) / (.4 + ld * ld * .3);
  float grain = fbm3(vW * 0. + vec3(vD.x * 90. + n.xy * 3., 1.) + vec3(vW.xy * 7., 0.));
  float rim = smoothstep(.86, 1., e) * (1. - side), back = exp(-length(vW - vec3(0., 0., -1.4)) * .7);
  vec3 key = cyc(r * .3 + uPhrase);
  if (uStyle < .35) c = vec3(.62) * (.55 + .7 * grain) * dif * 1.5 + uPal[3] * .15;
  else if (uStyle < .68) c = env(rf) * mix(vec3(.85), film(nv, .5 + r), .35) * .8;
  else c = env(rf) * (.08 + .8 * pow(1. - nv, 4.)) + key * (.03 + .4 * step(.8, spec(r))) * (1. - side);
  c += mix(uPal[0], uPal[4], .2) * side * (.22 + 1.9 * uCrack) * mix(1., .4, sat(age * .5)) * (.5 + e);
  c += mix(key, uPal[4], .4) * rim * (.12 + 1.9 * uPulse * uCrack);
  c += uPal[0] * back * sat(dot(n, normalize(vec3(0., 0., -1.4) - vW))) * .9;
  outColor = vec4(min(c, vec3(40.)), 1.); }`, `#version 300 es
precision highp float; layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec4 aC;
uniform vec3 uSO, uSU, uSV, uSN, uImpact, uCamT; uniform mat3 uCam; uniform mat4 uVP; uniform float uFall, uHeal, uCrack, uSpin, uGround; out vec3 vW, vN; out vec4 vD;
float h(float x){ return fract(sin(x * 127.1 + 3.7) * 43758.5453); }
mat3 rotm(vec3 a, float t){ float c = cos(t), s = sin(t), k = 1. - c; return mat3(k*a.x*a.x+c, k*a.x*a.y+s*a.z, k*a.x*a.z-s*a.y, k*a.x*a.y-s*a.z, k*a.y*a.y+c, k*a.y*a.z+s*a.x, k*a.x*a.z+s*a.y, k*a.y*a.z-s*a.x, k*a.z*a.z+c); }
void main(){ mat3 F = mat3(uSU, uSV, uSN); vec3 cen = uSO + uSU * aC.x + uSV * aC.y; float r = aC.z; vec3 rel = cen - uImpact; float dist = length(rel);
  vec3 l = F * aP, n = F * aN; float t = uFall < 0. ? 0. : max(0., uFall - dist * .16 - r * .08);
  float heal = smoothstep(r * .55, r * .55 + .45, uHeal); heal = 1. - pow(1. - heal, 3.); float k = 1. - heal;
  vec3 ax = normalize(vec3(h(r) - .5, h(r + 1.) - .5, h(r + 2.) - .5) + 1e-3);
  vec3 v0 = normalize(rel + uSN * (.35 + .9 * h(r + 5.)) * (h(r + 6.) < (uGround > -50. ? .72 : .3) ? 1.6 : -1.)) * (1.1 + 1.9 * h(r + 3.)) / (.45 + dist); v0.y += .7 * h(r + 4.);
  vec3 off = v0 * t; off.y -= 2.1 * t * t; float rate = 1.5 + 5. * h(r + 7.), ang = t * rate, lie = 0.;
  if (uGround > -50. && t > 0.) { // rubble hits the real floor, hops once and lies flat
    float G = uGround + .035 + .05 * h(r + 11.), y0 = cen.y - G, t1 = (v0.y + sqrt(max(v0.y * v0.y + 8.4 * y0, 0.))) / 4.2;
    if (t > t1) { float vy = .34 * abs(v0.y - 4.2 * t1), t2 = vy / 2.1, s = min(t - t1, t2); off = v0 * t1; off.xz += v0.xz * .45 * s; off.y = -y0 + vy * s - 2.1 * s * s; ang = rate * (t1 + .4 * s); lie = smoothstep(0., max(t2, .08), t - t1); } }
  mat3 R = rotm(ax, ang * k + uCrack * (h(r + 8.) - .5) * .28 * k); if (uFall < 0.) { R = rotm(ax, uCrack * (h(r + 8.) - .5) * .22); }
  vec3 rl = R * l; float ph = h(r + 12.) * 6.28; mat3 flat_ = mat3(vec3(cos(ph), 0., sin(ph)), vec3(-sin(ph), 0., cos(ph)), vec3(0., 1., 0.)); rl = mix(rl, flat_ * aP, lie * k); vec3 rn = normalize(mix(R * n, flat_ * aN, lie * k) + 1e-4);
  vec3 w = cen + rl * .985 + off * k; w += uSN * uCrack * (h(r + 9.) * .22 - .04) * (uFall < 0. ? 1. : heal); w += (uSU * rel.x + uSV * 0.) * uCrack * .012;
  vW = w; vN = rn; vD = vec4(r, aC.w, 1. - abs(aN.z), t * k); gl_Position = uVP * vec4(w, 1.); gl_Position.y = -gl_Position.y; }`);
    gpu.bind(target); gl.enable(gl.DEPTH_TEST); gl.clear(gl.DEPTH_BUFFER_BIT);
    p.use({ ...common, ...store.u, uVP: surfaceViewProj(view, view.eye), uEye: view.eye, uStyle: g[0], uSpin: g[4] });
    for (const s of store.parts) {
      const f = s.view;
      p.set({ uSO: f.O, uSU: v3.norm(f.U), uSV: v3.norm(f.V), uSN: f.N });
      gl.bindVertexArray(s.vao); gl.drawArrays(gl.TRIANGLES, 0, s.count);
    }
    gl.bindVertexArray(gpu.vao); gl.disable(gl.DEPTH_TEST);
  },
  uniforms: ({ store }) => store.u || {},
  dispose({ gpu, store }) { for (const s of store.parts || []) { gpu.gl.deleteBuffer(s.vbo); gpu.gl.deleteVertexArray(s.vao); } store.parts = null; store.key = ''; },
  glsl: `
uniform float uCrack, uFall, uGround;
vec3 beyond(vec3 o, vec3 d);
vec3 scene(){
  if (uGround > -50. && uN.y > .7) { // the real floor: dark, polished, lit through the hole in the wall
    vec3 d = normalize(WP - uEye), n = normalize(uN + .03 * vec3(noise(WP * 8.) - .5, 0., noise(WP * 8. + 7.) - .5)), r = reflect(d, n); float open = uFall >= 0. ? 1. : uCrack * .5;
    float fr = .16 + .84 * pow(1. - sat(dot(n, -d)), 3.); return beyond(WP, r) * fr * open * .8 + mix(uPal[0], uPal[4], .2) * open * .35 / (.4 + WP.z * WP.z * 1.6) * (.4 + .8 * uPulse) + uPal[3] * .05; }
  return beyond(RO, RD);
}
vec3 beyond(vec3 o, vec3 d){ // what was hiding behind the wall
  if (d.z > -.02) return vec3(0); vec2 q = o.xy + d.xy * ((-2.6 - o.z) / min(d.z, -.05)); float r = length(q);
  float f = fbm(vec3(q * 1.1, uFlow * .2) + fbm3(vec3(q * 2.1, uFlow * .13)) * 1.4);
  vec3 c = ramp(pow(f, 1.7) * exp(-r * .5) * (1.2 + .9 * uPulse)) * 1.2;
  float a = atan(q.x, q.y); c += uPal[1] * pow(noise(vec2(a * 7., uFlow * .4)), 3.) * exp(-r * .7) * (.5 + 1.5 * uPulse);
  c += uPal[4] * .05 / (r * r + .05) * (.3 + uPulse);
  return c;
}`,
};
export { TAU };
