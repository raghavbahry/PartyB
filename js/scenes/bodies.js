// Figures: the colossus, the crew, the hunt, the serpent. One renderer, any
// skeleton. Materials, stage and lighting are genes, so a "dancer" can be liquid
// chrome in front of a light wall tonight and an x-ray in fog ten minutes later.

import { clamp, fract, lerp, smoothstep } from '../core/math.js';
import { RAY } from '../render/lib.glsl.js';
import { MAX_BONES, SPECIES, beast, danceAt, human, packBones, serpent } from './figures.js';

const GLSL = `
uniform vec4 uB[${MAX_BONES * 2}];
uniform int uFN;
uniform vec4 uFP[8];   // position, scale
uniform vec4 uFI[8];   // first bone, last bone, mirror, tint
uniform vec4 uFC[8];   // bounding sphere in figure space
uniform vec2 uFY[8];   // facing: cos, sin of yaw
uniform float uNear;   // how far in front of the wall figures may stand
uniform float uMelt;   // how softly flesh joins
uniform vec4 uStage;   // floor height, backdrop depth, figure style, backdrop style
uniform float uWrap;   // scale pattern strength (serpent)
int gLive; float gTint; vec3 gLocal; float gWho; vec2 gSp;

float bones(vec3 p, int a, int b){
  float d = 1e3;
  for (int i = a; i < b; i++){
    vec4 A = uB[i * 2], B = uB[i * 2 + 1];
    vec3 pa = p - A.xyz, ba = B.xyz - A.xyz;
    float h = sat(dot(pa, ba) / dot(ba, ba));
    float e = length(pa - ba * h) - mix(A.w, B.w, h);
    if (uWrap > 0. && e < d) { // where we are along and around the serpent
      vec3 u = normalize(ba), v = normalize(cross(u, vec3(.0, 1., .05))), w = cross(u, v), o = pa - ba * h;
      gSp = vec2(atan(dot(o, w), dot(o, v)) / TAU * 11., (float(i) + h) * 2.6);
    }
    d = smin(d, e, uMelt);
  }
  return d;
}
/** Armour seams: rings along the height, broken by staggered verticals. */
float plates(vec3 q){
  float y = q.y * 6.5 + .55 * abs(q.x) + .12 * sin(q.z * 14.), k = floor(y);
  float a = atan(q.z + .02, q.x) * 1.35 + k * 1.7;
  return min(abs(fract(y) - .5) / 6.5, abs(fract(a) - .5) * .11);
}
float skin(vec3 q, float d){
  int st = int(uStage.z);
  if (st == 1) { // armour: plates with thin seams
    float seam = plates(q);
    d += .006 * (1. - smoothstep(.0, .016, seam));
  } else if (st == 4) d += .008 * (fbm3(q * 7.) - .5);
  if (uWrap > 0.) { vec2 s = gSp; s.x += .5 * mod(floor(s.y), 2.); vec2 f = fract(s) - .5; d -= uWrap * .0085 * (1. - smoothstep(.1, .66, length(f * vec2(1., .8) + vec2(0., .18)))) ; }
  return d;
}
float map(vec3 p){
  float best = 1e3;
  for (int i = 0; i < uFN; i++){
    if ((gLive & (1 << i)) == 0) continue;
    vec4 T = uFP[i]; vec3 q = (p - T.xyz) / T.w; vec2 y = uFY[i]; q.xz = vec2(y.x * q.x - y.y * q.z, y.y * q.x + y.x * q.z); q.x *= uFI[i].z;
    float bnd = length(q - uFC[i].xyz) - uFC[i].w, d;
    if (bnd > .3) d = bnd;
    else { d = bones(q, int(uFI[i].x), int(uFI[i].y)); if (d < .05) d = skin(q, d); }
    d *= T.w * .92;
    if (d < best){ best = d; gTint = uFI[i].w; gLocal = q; gWho = float(i); }
  }
  return best;
}
${RAY}
int cull(vec3 ro, vec3 rd){
  int m = 0;
  for (int i = 0; i < uFN; i++){
    vec4 T = uFP[i]; vec3 k0 = vec3(uFC[i].x * uFI[i].z, uFC[i].yz); vec2 y = uFY[i]; k0.xz = vec2(y.x * k0.x + y.y * k0.z, -y.y * k0.x + y.x * k0.z); vec3 c = T.xyz + k0 * T.w; float r = uFC[i].w * T.w;
    vec3 oc = ro - c; float b = dot(oc, rd), k = dot(oc, oc) - r * r;
    if (b * b - k > 0. && (-b + sqrt(b * b - k)) > 0.) m |= 1 << i;
  }
  return m;
}
/** Everything behind the figures. */
vec3 backdrop(vec3 ro, vec3 rd){
  int bg = int(uStage.w);
  float z = uStage.y;
  float t = (z - ro.z) / min(rd.z, -1e-3);
  vec2 q = ro.xy + rd.xy * t;
  vec3 c = vec3(0);
  if (rd.z > -.02) return c;
  if (bg == 0){ // a ring of light, like an eclipse
    float r = length(q - vec2(0., .25)), R = 1.35 + .12 * uKick;
    float g = abs(r - R);
    c += mix(uPal[0], uPal[4], exp(-g * 26.)) * (.012 / (g * g + .004)) * (.35 + 1.1 * uPulse);
    c += uPal[1] * .05 / (g + .12) * smoothstep(R + .1, R - .9, r);
    float a = atan(q.x, q.y - .25);
    c += uPal[1] * pow(noise(vec2(a * 9., uFlow * .35)), 4.) * exp(-max(r - R, 0.) * 1.4) * step(R, r) * .8;
  } else if (bg == 1){ // a wall of light bars driven by the spectrum
    vec2 n = vec2(28., 14.); vec2 s = q * vec2(3.6, 3.2); vec2 id = floor(s), f = fract(s) - .5;
    float v = specAt(fract(abs(id.x) / 22. + .02), sat(abs(id.y) / 26.));
    float pick = step(.35, h21(id + floor(uBeat * .5) * 3.));
    float bar = smoothstep(.02, -.02, sdBox(f, vec2(.42, .06 + .16 * uG[7])));
    c += cyc(id.x * .03 + uPhrase) * bar * (v * v * 1.9 * pick + .03) * smoothstep(9., 2., length(q));
    c += uPal[0] * exp(-length(q) * .55) * .16 * (.4 + uPulse);
  } else if (bg == 2){ // gates receding to infinity
    for (int i = 0; i < 9; i++){
      float zz = -1.4 - (float(i) + 1. - fract(uFlow * .25)) * 1.5;
      float tt = (zz - ro.z) / rd.z; vec2 w = ro.xy + rd.xy * tt; w.y -= .15;
      w *= rot(float(i) * .1 * (uG[7] - .5) + sin(uFlow * .1) * .1);
      float d = abs(sdBox(w, vec2(1.75, 1.2)));
      float fade = exp(-float(i) * .23) * smoothstep(0., .15, fract(uFlow * .25) + float(8 - i));
      float on = .25 + 1.6 * exp(-6. * fract(uBeat - float(i) * .125));
      c += cyc(float(i) * .08 + uPhrase) * (.0025 / (d * d + .0009) + .02 / (d + .06)) * fade * on * .5;
    }
  } else if (bg == 3){ // searchlights through haze
    for (int i = 0; i < 7; i++){
      float fi = float(i) - 3.;
      vec3 a = vec3(fi * .75, 2.7, z * .72);
      vec3 dir = normalize(vec3(sin(uFlow * .4 + fi * 1.3) * .45, -1., .22 * cos(uFlow * .31 + fi)));
      vec3 w = ro - a; float b = dot(rd, dir), d0 = dot(rd, w), e0 = dot(dir, w), den = max(1. - b * b, 1e-3);
      float s = (b * d0 - 1. * e0) / -den; float u = (b * e0 - d0) / den;
      s = max(s, 0.); vec3 m = ro + rd * max(u, 0.) - (a + dir * s);
      float w2 = .035 + s * .055;
      float beam = exp(-dot(m, m) / (w2 * w2)) / (1. + s * .8);
      beam *= .55 + .9 * noise(vec3(a.xy + dir.xy * s * 3., uFlow * .6 + s));
      c += mix(uPal[mod(float(i), 2.) < .5 ? 0 : 1], uPal[4], .15 + .4 * beam) * beam * (.35 + 1.4 * exp(-5. * fract(uBeat * .5 + float(i) * .25)));
    }
  } else { // smoke lit from behind
    vec3 s = vec3(q * .8, uFlow * .16);
    float f = fbm(s + fbm3(s * 1.7 + 4.) * 1.3);
    float core = exp(-dot(q - vec2(0., .2), q - vec2(0., .2)) * .42);
    c += ramp(pow(f, 1.6) * core * (1.05 + .7 * uPulse)) * 1.2;
  }
  return c;
}
vec3 mirrorWorld(vec3 ro, vec3 r){ return env(r) + .7 * backdrop(ro, r) ; }

vec3 shade(vec3 p, vec3 rd, float t){
  vec3 q = gLocal; float tint = gTint, who = gWho;
  float px = t * .0016;
  vec3 n = normalAt(p, max(.0012, px));
  float occ = ao(p, n, .045);
  float nv = sat(dot(n, -rd)); float fr = pow(1. - nv, 5.);
  vec3 r = reflect(rd, n);
  int st = int(uStage.z);
  vec3 key = cyc(tint + uPhrase * .5), c;
  vec3 L = normalize(vec3(.55 * sin(uFlow * .2), .8, .5)), B = normalize(vec3(-.5, .35, -1.));
  float rim = pow(1. - nv, 2.6) * sat(.35 + dot(n, B));
  if (st == 0){ // liquid chrome
    vec3 f0 = mix(vec3(.86), film(nv, .55 + .5 * uG[6]) * .5 + .55, .55 * uG[5]);
    f0 *= mix(vec3(1.), key * 1.6 + .2, .4);
    c = env(r) * mix(f0, vec3(1.), fr) * mix(.35, 1., occ);
    c += uPal[4] * ggx(n, normalize(L - rd), .16) * .25 * occ;
  } else if (st == 1){ // armour with light in the seams
    float seam = plates(q);
    float hot = 1. - smoothstep(.001, .0075 + px, seam);
    float run = pow(.5 + .5 * sin(q.y * 5. - uBeat * PI * .5 + who), 6.);
    vec3 base = env(r) * mix(vec3(.05), vec3(.9), fr) + uPal[3] * sat(dot(n, L)) * .5;
    base += uPal[4] * ggx(n, normalize(L - rd), .28) * .12;
    c = base * occ + mix(key, uPal[4], .25) * hot * (.35 + 4.2 * run * (.35 + uPulse));
  } else if (st == 2){ // strata: the body as slices of light
    float k = 34. + 60. * uG[6];
    float y = q.y + .05 * sin(q.x * 8. + uFlow);
    float w = fwidth(y * k); float l = abs(fract(y * k - uFlow * .7) - .5);
    float line = smoothstep(.16 + w, .16 - w, l);
    float band = spec(fract(q.y * .5 + .02));
    c = mix(key, uPal[4], .25 + .4 * uKick) * line * (.25 + 1.9 * band) * (.4 + .6 * nv) + key * rim * .9;
  } else if (st == 4){ // basalt with fire inside
    float f = fbm3(q * 5. + .3 * noise(q * 14.)); float cr = abs(f - .5 + .03 * sin(uFlow));
    float vein = exp(-cr * (120. - 45. * uEnergy)) * smoothstep(.25, .6, noise(q * 2.3 + uFlow * .1));
    c = vec3(.018) * (sat(dot(n, L)) + .25) * occ + env(r) * .12 * fr;
    c += ramp(.35 + vein * .9) * vein * (.6 + 2.6 * uPulse) + uPal[0] * rim * .6;
  } else { // shadow: black against the light
    c = env(r) * fr * .35;
  }
  c += mix(uPal[0], uPal[1], .5 + .5 * n.y) * rim * (st == 5 ? .8 : .55) * (.6 + .9 * uPulse) * occ;
  return c;
}

vec3 scene(){
  vec3 ro = RO, rd = RD;
  gLive = cull(ro, rd);
  int st = int(uStage.z);
  float far = (uStage.y - 1. - ro.z) / min(rd.z, -.02);
  float tf = rd.y < -1e-3 ? (uStage.x - ro.y) / rd.y : 1e5; if (tf < 0.) tf = 1e5;
  float t0 = max(0., ro.z - uNear);
  vec3 c = vec3(0);
  if (st == 3){ // x-ray: march through and collect
    float t = t0, glow = 0., core = 0.; float tint = 0.;
    if (gLive != 0) for (int i = 0; i < int(56. * uQ); i++){
      vec3 p = ro + rd * t; float d = map(p);
      float shell = exp(-abs(d) * 120.);
      glow += shell * .024; if (d < 0.) core += exp(d * 26.) * .0035 + .011 * smoothstep(-.045, -.07, d) * (.4 + 1.6 * pow(.5 + .5 * sin(gLocal.y * 46. - uBeat * PI), 6.));
      tint = mix(tint, gTint, shell); t += max(abs(d) * .55, .011);
      if (t > min(far, tf)) break;
    }
    vec3 key = cyc(tint + uPhrase * .5);
    vec3 bg = backdrop(ro, rd);
    c = bg * exp(-(glow + core) * 2.) * .55 + key * glow * glow * 3.4 * (.55 + uPulse) + key * glow * .35 + mix(uPal[1], uPal[4], .5) * core * 2.6;
    if (tf < far) c *= .35;
    return c;
  }
  float t = gLive != 0 ? march(ro, rd, t0, min(far, tf), 78, .0011) : -1.;
  if (t > 0.) { c = shade(ro + rd * t, rd, t); }
  else if (tf < far){ // wet floor
    vec3 p = ro + rd * tf;
    float rip = shock(length(p.xz - vec2(0., -.6)), 1.7, .1);
    vec3 n = normalize(vec3((noise(p.xz * 7. + uFlow) - .5) * .05 + rip * .05, 1., (noise(p.xz * 7. + 9. - uFlow) - .5) * .05));
    vec3 r = reflect(rd, n); float fr = .1 + .9 * pow(1. - sat(dot(n, -rd)), 4.);
    vec3 q = p + n * .01;
    gLive = cull(q, r);
    float t2 = gLive != 0 ? march(q, r, .02, 6., 34, .004) : -1.;
    vec3 h = t2 > 0. ? shade(q + r * t2, r, tf + t2) : backdrop(q, r);
    c = h * fr * exp(-max(0., tf - 4.) * .12) + uPal[0] * rip * .25;
    float con = 1.; for (int i = 0; i < uFN; i++) con *= 1. - .8 * exp(-dot(p.xz - uFP[i].xz, p.xz - uFP[i].xz) * 9. / (uFP[i].w * uFP[i].w));
    c *= con;
  } else c = backdrop(ro, rd);
  return c;
}
`;

const styleOf = (g, list) => list[Math.min(list.length - 1, Math.floor(g * list.length))];

/** 0 inside the wall, 1 out on the real floor: a leap every `span` beats. */
function leap(beat, span, share = 0.55, hop = 1) {
  const x = fract(beat / span) * span, on = clamp(x / hop), off = clamp((x - span * share) / hop), k = smoothstep(0, 1, on) - smoothstep(0, 1, off);
  const air = (t) => 4 * t * (1 - t);
  return { out: k, lift: Math.max(on < 1 ? air(on) : 0, off > 0 && off < 1 ? air(off) : 0) };
}

/** Shared uniform packing for any set of figures. */
function pack(store, figs) {
  store.bones ||= new Float32Array(MAX_BONES * 8);
  let near = 1;
  const uniq = [...new Set(figs.map((f) => f.body))];
  const ranges = packBones(uniq, store.bones);
  const FP = new Float32Array(32), FI = new Float32Array(32), FC = new Float32Array(32), FY = new Float32Array(16);
  figs.slice(0, 8).forEach((f, i) => {
    const r = ranges[uniq.indexOf(f.body)];
    FP.set([...f.at, f.scale], i * 4);
    FI.set([r[0], r[1], f.flip ? -1 : 1, f.tint || 0], i * 4);
    FC.set([...f.body.centre, f.body.radius], i * 4);
    FY.set([Math.cos(f.yaw || 0), Math.sin(f.yaw || 0)], i * 2);
    near = Math.max(near, f.at[2] + (f.body.radius + Math.abs(f.body.centre[2])) * f.scale + 0.1);
  });
  return { uB: store.bones, uFN: Math.min(8, figs.length), uFP: FP, uFI: FI, uFC: FC, uFY: FY, uNear: near };
}

export const colossus = {
  id: 'colossus', name: 'Colossus', shader: 'bodies', glsl: GLSL,
  about: 'A giant in the room, reaching out of the wall',
  roles: { break: 1, build: 0.8, drop: 0.7, intro: 0.5 }, rare: true, grounded: true,
  traits: { scale: 1, detail: 0.7, motion: 0.3, light: 0.4, organic: 1 },
  prepare(ctx) {
    const { sig, g, store, seed } = ctx;
    const slow = sig.state === 'drop' || sig.state === 'peak';
    const pose = danceAt(sig.beat, seed, { mood: 'slow', every: slow ? 4 : 8, snap: slow ? 0.35 : 0.8, energy: 0.5 });
    // Breathing, and hands that open as the tension climbs.
    pose.lean += 0.03 * Math.sin(sig.beat * 0.39) + 0.1 * sig.tension;
    const body = human(pose, { fingers: lerp(0.75, 0.08, sig.tension), bulk: 0.96 + 0.14 * g[8] });
    const fl = ctx.room.floor;
    // On a mapped floor the giant stands on it, one stride out of the wall by the drop.
    const s = fl ? 1.12 + 0.1 * g[2] : 1.55 + 0.85 * g[2];
    const y = fl ? fl.y : -1.25 * s * (0.72 + 0.12 * g[3]);
    const z = fl ? lerp(-0.7, Math.min(0.5, fl.z1 * 0.35), Math.max(sig.tension, sig.dropFade(9))) : -0.95 - 0.25 * s;
    return {
      ...pack(store, [{ body, at: [0, y, z], scale: s, tint: g[4] }]),
      uMelt: 0.036, uWrap: 0,
      uStage: [fl ? fl.y : -60, -4.2, styleOf(g[0], [0, 1, 4, 0, 5, 1, 2, 3]), styleOf(g[1], [0, 4, 3, 0, 2, 4])],
    };
  },
};

export const dancers = {
  id: 'dancers', name: 'The crew', shader: 'bodies', glsl: GLSL,
  about: 'A troupe that hits every beat together',
  roles: { groove: 1, peak: 1, drop: 0.9, build: 0.5 }, grounded: true,
  traits: { scale: 0.5, detail: 0.6, motion: 0.9, light: 0.6, organic: 1 },
  prepare(ctx) {
    const { sig, g, store, seed, wide } = ctx;
    const hot = sig.state === 'drop' || sig.state === 'peak' || sig.energy > 0.75;
    const o = { mood: hot ? 'peak' : 'groove', every: g[5] < 0.3 ? 2 : 1, snap: hot ? 0.34 : 0.5, energy: 0.55 + 0.45 * sig.energy };
    const a = human(danceAt(sig.beat, seed, o));
    const canon = g[6] < 0.45 ? 0 : g[6] < 0.75 ? 0.5 : 1; // the back row answers late
    const b = canon ? human(danceAt(sig.beat - canon, seed, o)) : human(danceAt(sig.beat, seed + 0.31, o));
    const n = [3, 5, 7, 1, 5, 3][Math.floor(g[2] * 5.99)];
    const gap = Math.min(0.92, (wide * 0.92) / Math.max(1, (n - 1) / 2));
    const figs = [], fl = ctx.room.floor, base = fl ? fl.y : -0.98;
    for (let i = 0; i < n; i++) {
      const k = i - (n - 1) / 2, row = Math.abs(k);
      // With a real floor they jump out of the wall onto it, dance there, and jump back.
      const j = fl ? leap(sig.beat - row, 16) : { out: 0, lift: 0 }, z = -0.75 - ((g[7] < 0.6) ? row : (n - 1) / 2 - row) * 0.38;
      figs.push({
        body: Math.round(row) % 2 ? b : a, flip: k < 0,
        at: [k * gap, base + 0.32 * j.lift, lerp(z, clamp((fl?.z1 || 0) * 0.55, 0.3, 1.05) - row * 0.14, j.out)], scale: (n === 1 ? 1.12 : 1.02 - 0.03 * row) * (fl ? 0.84 : 1), // small enough that raised hands stay on the wall behind
        tint: g[4] + row * 0.07,
      });
    }
    return {
      ...pack(store, figs), uMelt: 0.034, uWrap: 0,
      uStage: [base, -4.4, styleOf(g[0], [0, 5, 2, 3, 0, 5, 1, 4]), styleOf(g[1], [1, 3, 2, 4, 0, 1, 3])],
    };
  },
};

export const hunt = {
  id: 'hunt', name: 'The hunt', shader: 'bodies', glsl: GLSL,
  about: 'Wolves, panthers, horses and stags, one stride per kick',
  roles: { groove: 0.8, peak: 1, drop: 0.8, build: 0.8 }, grounded: true,
  traits: { scale: 0.6, detail: 0.6, motion: 1, light: 0.5, organic: 0.9 },
  prepare(ctx) {
    const { sig, g, store, wide } = ctx;
    const names = Object.keys(SPECIES);
    const sp = names[Math.floor(g[2] * 3.999)];
    const stride = sig.state === 'break' ? 2 : 1;
    const a = beast(sig.beat, sp, { stride, power: 0.75 + 0.3 * sig.energy });
    const b = beast(sig.beat + 0.37, sp, { stride, power: 0.75 + 0.3 * sig.energy });
    const n = [1, 3, 2, 4, 1][Math.floor(g[3] * 4.99)];
    const s = n === 1 ? 1.35 : 1.0;
    const dir = g[5] < 0.5;
    const figs = [], fl = ctx.room.floor;
    if (fl) { // they run a loop through the wall: out onto your floor, round, and back in
      const rx = 0.78 * wide, rz = Math.min(1.15, fl.z1 * 0.5) + 0.35, zc = Math.min(0.35, fl.z1 * 0.2), way = dir ? 1 : -1, m = Math.max(2, n), bs = 0.86;
      for (let i = 0; i < m; i++) {
        const th = way * (sig.beat * (Math.PI / 8)) + (i / m) * Math.PI * 2, x = rx * Math.cos(th), z = zc + rz * Math.sin(th), tx = -Math.sin(th) * rx * way, tz = Math.cos(th) * rz * way, L = Math.hypot(tx, tz) || 1;
        figs.push({ body: i % 2 ? b : a, yaw: Math.atan2(-tz / L, tx / L), at: [x, fl.y + 0.34 * Math.exp(-((z / 0.3) ** 2)), z], scale: bs, tint: g[4] + i * 0.09 });
      }
    } else for (let i = 0; i < n; i++) {
      // They surge past each other over the bar.
      const x = n === 1 ? 0.25 * Math.sin(sig.beat * 0.2) : (i - (n - 1) / 2) * Math.min(1.5, (1.7 * wide) / n) + 0.35 * Math.sin(sig.beat * 0.16 + i * 2.1);
      figs.push({ body: i % 2 ? b : a, flip: !dir, at: [x, n === 1 ? -1.0 : -0.95 + 0.03 * i, -0.8 - (i % 3) * 0.55], scale: s * (1 - 0.06 * (i % 3)), tint: g[4] + i * 0.09 });
    }
    return {
      ...pack(store, figs), uMelt: 0.05, uWrap: 0,
      uStage: [fl ? fl.y : n === 1 ? -1 : -0.95, -4.4, styleOf(g[0], [0, 5, 3, 2, 4, 5, 0]), styleOf(g[1], [4, 0, 3, 2, 4, 1])],
    };
  },
};

export const leviathan = {
  id: 'leviathan', name: 'Leviathan', shader: 'bodies', glsl: GLSL,
  about: 'A horned serpent swimming from wall to wall',
  roles: { break: 0.7, build: 1, peak: 0.7, groove: 0.6 }, rare: true, grounded: true,
  traits: { scale: 0.9, detail: 0.8, motion: 0.6, light: 0.45, organic: 1 },
  prepare(ctx) {
    const { sig, g, store, seed, wide } = ctx;
    const fl = ctx.room.floor, zc = fl ? Math.min(0.55, fl.z1 * 0.32) : -0.85, zr = fl ? Math.min(1.1, fl.z1 * 0.45 + 0.25) : 0.5 + 0.3 * g[5];
    const body = serpent(sig.flow * 0.55, sig.beat, seed, { girth: 0.17 + 0.07 * g[2] + 0.015 * sig.kick, coils: 0.8 + 0.7 * g[3], spread: [Math.min(3, (fl ? 0.56 : 1.05) * wide), fl ? 0.5 : 0.72, zr] });
    body.radius = 1.6 + wide;
    return {
      ...pack(store, [{ body, at: [0, fl ? 0.08 : 0, zc + 0.75], scale: 1, tint: g[4] }]), uMelt: 0.03, uWrap: 1, // out of the wall, over the floor, back in
      uStage: [fl ? fl.y : -1.0, -4.0, styleOf(g[0], [0, 1, 4, 0, 3, 2]), styleOf(g[1], [4, 3, 0, 2, 4])],
    };
  },
};

export { fract, smoothstep };
