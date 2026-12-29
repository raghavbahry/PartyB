// Things that live in your actual room. They burst out of the walls, land on the
// real floor on the beat, bounce off each surface at its true angle, and leap back
// into the screen. The walls and the floor themselves catch the light, the shadows
// and the reflections, which is what makes a flat projection read as solid.

import { MAX_BODIES, MAX_HITS, MAX_PORTALS, Physics } from '../map/physics.js';
import { MAX_SURFACES } from '../map/geometry.js';

const v3n = (a) => { const l = Math.hypot(...a) || 1; return a.map((x) => x / l); };

/** The room as uniforms: every solid surface with its frame and role. */
export function roomUniforms(room, out = {}) {
  const O = (out.uRO ||= new Float32Array(MAX_SURFACES * 4)), U = (out.uRU ||= new Float32Array(MAX_SURFACES * 4)), V = (out.uRV ||= new Float32Array(MAX_SURFACES * 4)), N = (out.uRN ||= new Float32Array(MAX_SURFACES * 3));
  const list = room.views.slice(0, MAX_SURFACES);
  list.forEach((f, i) => { O.set([...f.O, f.kind === 'floor' ? 1 : f.kind === 'ceiling' ? 2 : 0], i * 4); U.set([...v3n(f.U), f.size[0]], i * 4); V.set([...v3n(f.V), f.size[1]], i * 4); N.set(f.N, i * 3); });
  out.uRC = list.length; return out;
}

export const ricochet = {
  id: 'ricochet', name: 'Ricochet', about: 'Leaps out of the walls, bounces across the real floor on the beat, and jumps back in',
  roles: { groove: 1, peak: 1, drop: 1, build: 0.9, break: 0.6 }, spatial: true, still: true,
  traits: { scale: 0.4, detail: 0.4, motion: 1, light: 0.4, organic: 0.2 },
  step(ctx) {
    const { sig, g, store, seed, dt, room } = ctx;
    if (!store.px) store.px = new Physics(seed);
    if (store.for !== room) { store.for = room; store.px.setRoom(room.views, room.floor, room.bounds, room.sight); store.room = roomUniforms(room); }
    const giant = g[2] < 0.16, size = giant ? 0.4 : 0.085 + 0.15 * (1 - g[2]);
    store.px.step(sig, dt, { want: giant ? 3 : Math.round(6 + 17 * g[2]), size, cubes: g[1] < 0.35 ? 0 : g[1] > 0.7 ? 1 : 0.5, lively: sig.energy });
    store.u = store.px.pack(store.u);
  },
  uniforms: ({ store }) => ({ ...store.u, ...store.room }),
  glsl: `
uniform vec4 uBP[${MAX_BODIES}], uBQ[${MAX_BODIES}], uBM[${MAX_BODIES}], uBS[${MAX_BODIES}]; uniform int uBN;
/** Undo the squash: flat along the blow, fat around it, same volume. */
vec3 give(vec3 v, vec4 s){ float f = 1. - s.w, w = inversesqrt(f), a = dot(v, s.xyz); return (v - s.xyz * a) / w + s.xyz * a / f; }
uniform vec4 uCt[${MAX_HITS}], uCs[${MAX_HITS}]; uniform int uCN;
uniform vec4 uPt[${MAX_PORTALS}], uPi[${MAX_PORTALS}]; uniform int uPN;
uniform vec4 uRO[${MAX_SURFACES}], uRU[${MAX_SURFACES}], uRV[${MAX_SURFACES}]; uniform vec3 uRN[${MAX_SURFACES}]; uniform int uRC;
vec3 qr(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 bodyCol(int i){ return cyc(uBM[i].y * .8 + uG[4] + uPhrase); }
float hitAll(vec3 ro, vec3 rd, float tm, int skip, out int id, out vec3 n){
  id = -1; n = vec3(0., 1., 0.); float best = tm;
  for (int i = 0; i < uBN; i++){
    if (i == skip) continue; vec4 B = uBP[i]; vec3 oc = ro - B.xyz; bool box = uBM[i].x > .5; float R = B.w * (box ? 1.74 : 1.) * (1. + abs(uBS[i].w)), b = dot(oc, rd), h = b * b - dot(oc, oc) + R * R;
    if (h < 0.) continue; h = sqrt(h); if (-b + h < 0. || -b - h > best) continue;
    vec3 so = give(oc, uBS[i]), sd = give(rd, uBS[i]);
    if (!box) { float A = dot(sd, sd), k = dot(so, sd), c = dot(so, so) - B.w * B.w, q = k * k - A * c; if (q < 0.) continue; float t = (-k - sqrt(q)) / A; if (t > 1e-3 && t < best) { best = t; id = i; n = normalize(give((so + sd * t) / B.w, uBS[i])); } continue; }
    vec4 qc = vec4(-uBQ[i].xyz, uBQ[i].w); vec3 o = qr(qc, so), d = qr(qc, sd); d += vec3(1e-6) * (step(0., d) * 2. - 1.);
    vec3 m = 1. / d, k = abs(m) * B.w, t1 = -m * o - k, t2 = -m * o + k; float tn = max(max(t1.x, t1.y), t1.z), tf = min(min(t2.x, t2.y), t2.z);
    if (tn > tf || tn < 1e-3 || tn > best) continue; best = tn; id = i;
    vec3 nn = -sign(d) * step(t1.yzx, t1.xyz) * step(t1.zxy, t1.xyz), q = (o + d * tn) / B.w; // round the edges so they catch the light
    vec3 e = smoothstep(vec3(.86), vec3(1.), abs(q)) * sign(q); n = qr(uBQ[i], normalize(nn + e * .7 * (1. - abs(nn))));
  }
  return best;
}
float shade_(vec3 p, vec3 l, float d, int skip){ // soft shadow cast by every body
  float s = 1.; for (int i = 0; i < uBN; i++){ if (i == skip) continue; vec3 oc = p - uBP[i].xyz; float r = uBP[i].w * (uBM[i].x > .5 ? 1.18 : 1.), b = dot(oc, l), c = dot(oc, oc) - r * r, h = b * b - c; if (-b < 0. || -b > d) continue; float m = sqrt(max(0., r * r - h)) - r; s *= smoothstep(-.02, 1., 9. * m / max(-b, .05) + 1.) ; }
  return s; }
vec3 lampAt(){ return vec3(1.5 * sin(uFlow * .23), 1.25 + .3 * uG[5], .9 + .7 * sin(uFlow * .17 + 2.)); }
/** Light thrown by hits: a shell that spreads in space, so it climbs from the floor up the walls. */
vec3 waves(vec3 p){
  vec3 c = vec3(0); for (int i = 0; i < uCN; i++){ float t = uCt[i].w, d = length(p - uCt[i].xyz), s = uCs[i].x; vec3 k = cyc(uCs[i].y * .8 + uG[4] + uPhrase);
    float w = .018 + .05 * t, e = (d - t * 1.9) / w; c += k * s * exp(-e * e) * exp(-t * 2.4) * 1.5; c += mix(k, uPal[4], .5) * s * s * exp(-d * d * 30.) * exp(-t * 7.) * 3.; }
  return c; }
/** What a real surface looks like at p, lit by everything in the room. */
vec3 plaster(int s, vec3 p, bool full){
  vec3 n = uRN[s], c = vec3(0); float st = uG[0]; bool fl = uRO[s].w > .5 && uRO[s].w < 1.5;
  vec2 uv = vec2(dot(p - uRO[s].xyz, uRU[s].xyz), dot(p - uRO[s].xyz, uRV[s].xyz));
  vec2 q = abs(fract(uv * 2.5) - .5); float ln = smoothstep(.485, .5, max(q.x, q.y)), check = mod(floor(uv.x * 2.5) + floor(uv.y * 2.5), 2.);
  float alb = mix(1., .55 + .45 * check, step(.55, uG[6])) * (1. - .55 * ln);
  for (int i = 0; i < uBN; i++){ vec3 l = uBP[i].xyz - p; float r = uBP[i].w, d2 = dot(l, l), dn = dot(l, n); if (dn < -r) continue; float e = (st < .45 ? .55 : .05) + 1.6 * uBM[i].z;
    c += bodyCol(i) * e * max(dn + r * .5, 0.) * r * r / (d2 * sqrt(d2) + r * r * r * .4) * 1.5;
    if (full) { float hgt = max(dn, r * .9); vec3 f = p + n * hgt - uBP[i].xyz; c *= 1. - .8 * exp(-dot(f, f) / (r * r) * 1.1) * smoothstep(r * 3.2, r * .9, hgt); } } // contact shade
  vec3 L = lampAt() - p; float ld = length(L); L /= ld; float dif = 1.35 * sat(dot(n, L)) / (.45 + ld * ld * .7); if (full && dif > .002) dif *= shade_(p + n * .004, L, ld, -1);
  c += mix(uPal[4], uPal[0], .4) * dif * dif * (st < .45 ? .16 : .85) + uPal[3] * (.05 + .1 * uPulse);
  c = c * alb + waves(p);
  return c; }
vec3 inside(vec3 p, vec3 rd, vec3 n, vec3 c0, float r){ // looking down a doorway
  vec3 c = vec3(0); float cs = max(-dot(rd, n), .15); vec3 u = normalize(cross(n, vec3(.02, 1., .03))), v = cross(n, u);
  for (int i = 0; i < 7; i++){ float z = (float(i) + fract(uFlow * 1.4)) * .28; vec3 q = p + rd * (z / cs) - c0; q += n * z; float d = abs(length(vec2(dot(q, u), dot(q, v))) - r * .96); c += cyc(float(i) * .1 + uPhrase) * (.0012 / (d * d + .0007)) * exp(-z * 1.5) * .5; }
  return c + uPal[1] * .1; }
vec3 bodyShade(int i, vec3 p, vec3 n, vec3 rd, bool deep){
  float st = uG[0], nv = sat(dot(n, -rd)), fr = pow(1. - nv, 4.); vec3 k = bodyCol(i), c; float glow = uBM[i].z;
  vec3 L = lampAt() - p; float ld = length(L); L /= ld; float sh = deep ? shade_(p + n * .006, L, ld, i) : 1., dif = sat(dot(n, L)) * sh / (.3 + ld * ld * .35);
  vec3 r = reflect(rd, n), e = env(r);
  if (deep) { int j; vec3 m; float t = hitAll(p + n * .004, r, 6., i, j, m); if (j >= 0) { float nn = sat(dot(m, -r)); e = bodyCol(j) * (.25 + .9 * sat(dot(m, normalize(lampAt() - p))) + 1.5 * uBM[j].z) + env(reflect(r, m)) * .5; }
    else { float bt = 1e3; int bs = -1; for (int s = 0; s < uRC; s++){ float dn = dot(r, uRN[s]); if (dn > -1e-3) continue; float tt = dot(uRO[s].xyz - p, uRN[s]) / dn; if (tt < .001 || tt > bt) continue; vec3 q = p + r * tt - uRO[s].xyz; float a = dot(q, uRU[s].xyz), b = dot(q, uRV[s].xyz); if (a < 0. || a > uRU[s].w || b < 0. || b > uRV[s].w) continue; bt = tt; bs = s; } if (bs >= 0) e = mix(e * .35, plaster(bs, p + r * bt, false) * 1.6, .75); } }
  if (st < .45) { // glowing glass
    c = k * (.22 + 1.3 * pow(nv, 2.2)) * (.55 + .5 * uPulse) + e * (.12 + .88 * fr) + k * fr * .8;
  } else if (st < .75) c = e * mix(mix(vec3(.9), k * 1.7 + .12, .35), vec3(1.), fr) + uPal[4] * ggx(n, normalize(L - rd), .1) * sh * .3; // chrome
  else { c = (k * .85 + .05) * (dif * 2.1 + .07) + uPal[1] * sat(-n.x * .5 + .1) * .12 + e * fr * .6 + uPal[4] * ggx(n, normalize(L - rd), .22) * sh * .16; } // ceramic
  return c + mix(k, uPal[4], .55) * glow * glow * 2.6; }
vec3 scene(){
  int me = int(uSurf + .5); vec3 ro = uEye, p = WP, rd = normalize(p - ro), n = uN; float D = length(p - ro);
  int hole = -1; float rim = 0.; vec3 rc = vec3(0);
  for (int i = 0; i < uPN; i++){ if (int(uPi[i].x + .5) != me || uPt[i].w < .004) continue; float d = length(p - uPt[i].xyz) - uPt[i].w; if (d < 0.) hole = i; float g = .0045 / (abs(d) + .006) + smoothstep(.012, .004, abs(d)) * 1.6; rim += g; rc += cyc(uPi[i].y * .8 + uG[4] + uPhrase) * g; }
  int id; vec3 m; float t = hitAll(ro, rd, hole >= 0 ? 1e3 : D, -1, id, m); vec3 c;
  if (id >= 0) return bodyShade(id, ro + rd * t, m, rd, true);
  if (hole >= 0) c = inside(p, rd, n, uPt[hole].xyz, uPt[hole].w);
  else {
    c = plaster(me, p, true); bool fl = uRO[me].w > .5 && uRO[me].w < 1.5; float gloss = fl ? .85 : .3; // a polished floor, satin walls
    vec3 nn = normalize(n + (fl ? .02 : .008) * vec3(noise(p * 9.) - .5, noise(p * 9. + 5.) - .5, noise(p * 9. + 11.) - .5)); vec3 r = reflect(rd, nn); float fr = .07 + .93 * pow(1. - sat(dot(nn, -rd)), 4.); int j; vec3 k; float tr = hitAll(p + n * .003, r, 6., -1, j, k);
    if (j >= 0) c += bodyShade(j, p + r * tr, k, r, false) * fr * gloss;
    else if (fl) for (int s = 0; s < uRC; s++){ if (s == me) continue; float dn = dot(r, uRN[s]); if (dn > -1e-3) continue; float tt = dot(uRO[s].xyz - p, uRN[s]) / dn; vec3 q = p + r * tt - uRO[s].xyz; float a = dot(q, uRU[s].xyz), b = dot(q, uRV[s].xyz); if (tt < .001 || a < 0. || a > uRU[s].w || b < 0. || b > uRV[s].w) continue; c += plaster(s, p + r * tt, false) * fr * gloss; }
  }
  return c + rc * (.5 + .6 * uPulse);
}`,
};
