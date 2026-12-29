import { RAY } from '../render/lib.glsl.js';

export const kinetic = {
  id: 'kinetic', name: 'Kinetic wall', about: 'The real wall breaks into pistons with true shadows',
  roles: { groove: 1, peak: 0.9, drop: 0.8, build: 0.6, intro: 0.6 },
  traits: { scale: 0.4, detail: 0.5, motion: 0.7, light: 0.6, organic: 0 },
  glsl: `
float C; // cell size
float H(vec2 id){
  vec2 p = (id + .5) * C; float r = length(p), h = 0.;
  float a = h21(id), m = uG[1];
  if (m < .2) h = .5 * shock(r, 1.9, .22) + .1 * sin(r * 5. - uBeat * PI);                       // rings from the kick
  else if (m < .4) { float v = spec(sat(abs(p.x) * .42 + .02)); h = v * smoothstep(v * 1.25, v * 1.25 - .5, abs(p.y)) * .62; }
  else if (m < .6) { float b = floor(uBeat), e = 1. - pow(1. - sat(fract(uBeat) * 3.), 3.);        // tiles re-deal every beat
    h = mix(h21(id + b * 7.), h21(id + (b + 1.) * 7.), e); h = pow(h, 2.6) * .75 - .05; }
  else if (m < .8) { float w = p.x * cos(uSeed * 40.) + p.y * sin(uSeed * 40.); h = .28 * pow(.5 + .5 * sin(w * 4. - uBeat * PI * .5), 3.) + .16 * pow(.5 + .5 * sin(w * 9. + uFlow * 2.), 4.) * uBand.z; }
  else { float n = noise(vec3(p * 1.5, uFlow * .35)); h = smoothstep(.45, .8, n) * .55 + .12 * uKick * step(.7, a); }
  h += uTension * (.25 * a + .12 * step(.5, fract(uBeat * 2. + a)));
  float pit = step(.9 - .1 * uEnergy, h21(id + 31.)) ;                                               // some fall away completely
  h -= pit * (.7 * smoothstep(.2, .8, sin(uBar * .8 + a * 20.) * .5 + .5));
  float blast = uDropAmt * exp(-uDrop * 1.1);
  h += blast * (a * 1.1 - .25) * (.6 + .4 * sin(uDrop * 16. - r * 6.));
  return h;
}
bool dda(vec3 ro, vec3 rd, int steps, out float t, out vec3 n, out vec2 id){
  vec2 cell = floor(ro.xy / C), rs = sign(rd.xy) + step(abs(rd.xy), vec2(1e-6));
  vec2 ri = 1. / (rd.xy + rs * 1e-6), side = ((cell + .5 + rs * .5) * C - ro.xy) * ri, del = abs(C * ri);
  t = 0.; n = vec3(0., 0., 1.);
  for (int i = 0; i < steps; i++){
    float h = H(cell), z = ro.z + rd.z * t;
    if (z < h && i > 0) { id = cell; return true; }
    float te = min(side.x, side.y);
    if (rd.z < 0. && ro.z + rd.z * te < h) { t = max(t, (h - ro.z) / rd.z); n = vec3(0., 0., 1.); id = cell; return true; }
    if (rd.z > 0. && z > 1.7) return false;
    if (side.x < side.y) { t = side.x; side.x += del.x; cell.x += rs.x; n = vec3(-rs.x, 0., 0.); }
    else { t = side.y; side.y += del.y; cell.y += rs.y; n = vec3(0., -rs.y, 0.); }
  }
  return false;
}
vec3 scene(){
  C = 2. / floor(mix(7., 17., uG[0]));
  vec3 rd = RDL; float top = 1.35;
  vec3 ro = vec3(P, 0.) - rd * (top / max(-rd.z, .15)); ro.z = top;
  float t; vec3 n; vec2 id;
  if (!dda(ro, rd, int(46. * uQ), t, n, id)) return vec3(0);
  vec3 p = ro + rd * t; float h = H(id), a = h21(id + 3.);
  vec3 L = vec3(1.7 * sin(uFlow * .31), 1.1 * cos(uFlow * .23) + .3, 1.15 + .3 * uG[4]);
  vec3 l = L - p; float ld = length(l); l /= ld;
  float ts; vec3 ns; vec2 is;
  float sh = dda(p + n * .002 + l * .001, l, int(20. * uQ), ts, ns, is) && ts < ld ? 0. : 1.;
  float dif = sat(dot(n, l)) / (.42 + ld * ld * ld * .62);
  vec2 f = abs(fract(p.xy / C) - .5);
  float occ = 1.;
  if (n.z > .5) {
    vec2 q = fract(p.xy / C); float k = 0.;
    k += sat((H(id + vec2(1, 0)) - h) * 4.) * smoothstep(.45, 1., q.x); k += sat((H(id - vec2(1, 0)) - h) * 4.) * smoothstep(.55, 0., q.x);
    k += sat((H(id + vec2(0, 1)) - h) * 4.) * smoothstep(.45, 1., q.y); k += sat((H(id - vec2(0, 1)) - h) * 4.) * smoothstep(.55, 0., q.y);
    occ = exp(-k * 1.1);
  } else occ = sat(.35 + (p.z - H(id + n.xy)) * 1.6);
  float bev = n.z > .5 ? smoothstep(.5, .47, max(f.x, f.y)) : 1.;
  vec3 c; float st = uG[2];
  vec3 r = reflect(rd, n);
  if (st < .4) { // plaster under a moving lamp
    c = mix(uPal[4], uPal[0], .25) * dif * sh * 1.9 * mix(.6, 1., bev);
    c *= mix(vec3(1.), cyc(a * .3 + uPhrase) * 1.6, uG[5]);
    c += uPal[3] * .22 * occ + uPal[1] * .55 * sat(dot(n, normalize(vec3(-L.xy, .4)))) * occ * .5;
  } else if (st < .7) { // black mirror blocks, glowing sides
    vec3 rr = r; c = env(vec3(rr.x, rr.y, rr.z)) * (n.z > .5 ? .55 : .25) * occ * bev;
    float g = n.z > .5 ? 0. : exp(-(h - p.z) * 5.);
    c += cyc(a * .25 + uPhrase) * g * (.3 + 2.6 * uPulse) * sat(h * 4.);
    c += uPal[4] * (1. - bev) * .5 * sat(h * 5. + .1);
  } else { // light from underneath
    float deep = sat(.5 - p.z);
    c = vec3(.1) * dif * sh * bev + uPal[4] * .02;
    c += ramp(.35 + deep * .9) * deep * (n.z > .5 ? smoothstep(0., -.3, h) : 1.) * (.7 + 2.4 * uPulse);
    c += cyc(a + uPhrase) * step(.86, a) * bev * step(.5, n.z) * (.2 + 1.8 * exp(-4. * fract(uBeat + a * 4.)));
  }
  return c * mix(.55, 1., occ);
}`,
};

export const cathedral = {
  id: 'cathedral', name: 'Cathedral', about: 'Endless vaults with light through the windows on every beat',
  roles: { break: 0.9, groove: 0.7, build: 0.8, intro: 0.9 },
  traits: { scale: 0.9, detail: 0.7, motion: 0.4, light: 0.3, organic: 0.1 },
  glsl: `
const float ZP = 1.5;
float gBrut;
float vault(vec2 p, float w, float h){ // pointed arch, negative inside
  p.x = abs(p.x);
  float k = mix(.55, 1.4, uG[3]) * w;
  float c = length(p - vec2(-k, h)) - (w + k);
  float b = p.y < h ? p.x - w : c;
  return mix(b, max(p.x - w, p.y - h - w * 1.1), gBrut);
}
float map(vec3 p){
  p.xy *= rot(p.z * .055 * (uG[4] - .5));
  p.y += .25;
  float iz = floor(p.z / ZP + .5); vec3 q = p; q.z -= iz * ZP;
  float hall = -vault(p.xy, 1.18, .55);
  float rib = max(-vault(p.xy, 1.02, .5), abs(q.z) - .075);
  rib = max(rib, vault(p.xy, 1.3, .6));
  vec3 a = q; a.x = abs(a.x) - 1.03;
  float col = length(a.xz) - .1; float an = atan(a.z, a.x);
  col = min(col - .012 * cos(an * 8.), 1e3);
  col = mix(col, sdBox(a.xz, vec2(.13, .16)), gBrut);
  col = min(col, sdBox(a - vec3(0., .5, 0.), vec3(.16, .035, .16)));
  vec3 w = p; w.z = mod(p.z, ZP) - ZP * .5;
  float win = vault(vec2(w.z, w.y + .02), .17, .42); win = max(win, -(w.y + .62));
  hall = max(hall, -win);
  float d = min(hall, min(rib, col));
  d = min(d, p.y + 1.12);
  return d * .85;
}
${RAY}
float lit(float iz){ float k = mod(iz, 4.); return .12 + 1.9 * exp(-3.4 * fract(uBeat * .25 - k * .25)) * (.5 + .5 * uEnergy) + .5 * uTension * step(.5, fract(uBeat * 2. + k * .5)); }
vec3 scene(){
  gBrut = step(.6, uG[2]);
  vec3 ro = RO, rd = RD; ro.z -= uFlow * .55; ro.xy *= .2; ro.y -= .2;
  float t = march(ro, rd, .02, 17., 96, .0012);
  float T = t < 0. ? 17. : t;
  vec3 L = normalize(vec3(.95, .62 , .18 * sin(uFlow * .1)));
  vec3 c = vec3(0);
  if (t > 0.) {
    vec3 p = ro + rd * t, n = normalAt(p, .002 + t * .0006);
    float o = ao(p, n, .07);
    float iz = floor(p.z / ZP);
    vec3 alb = vec3(.34) * (.5 + .7 * fbm3(p * 5.)); 
    vec3 w = p + L * ((1.18 - p.x) / L.x); float zz = mod(w.z, ZP) - ZP * .5;
    float in1 = smoothstep(.03, -.03, max(vault(vec2(zz, w.y + .23), .17, .42), -(w.y + .87))) * step(p.x, 1.17);
    c = alb * mix(uPal[0], uPal[4], .45) * in1 * sat(dot(n, L)) * lit(floor(w.z / ZP)) * 4.2;
    c += alb * uPal[3] * .7 * o * (.6 + .4 * n.y);
    c += alb * uPal[1] * .35 * o * sat(-n.x * .8 + .1) * lit(iz + 2.);
    if (p.y < -1.35) { vec3 r = reflect(rd, n); c += env(r) * .05 * (.2 + pow(1. - sat(dot(n, -rd)), 4.)) + uPal[0] * shock(abs(p.z - ro.z + 3.), 3., .3) * .2; }
    if (abs(p.x) > 1.2) c += mix(uPal[0], uPal[4], .3) * lit(iz) * 1.8;
    c *= exp(-t * .11);
  }
  float dt = min(T, 10.) / (34. * uQ), s = dt * (.3 + .7 * h21(gl_FragCoord.xy)); vec3 v = vec3(0);
  for (float i = 0.; i < 34. * uQ; i++){
    vec3 p = ro + rd * s; vec3 w = p + L * ((1.18 - p.x) / L.x); float zz = mod(w.z, ZP) - ZP * .5;
    float b = smoothstep(.04, -.03, max(vault(vec2(zz, w.y + .23), .17, .42), -(w.y + .87)));
    v += b * lit(floor(w.z / ZP)) * exp(-s * .16) * smoothstep(.1, 1.3, s) * (.45 + .9 * noise(p * 2.4 + vec3(0., 0., uFlow * .3)));
    s += dt;
  }
  c += mix(uPal[0], uPal[4], .2) * v * dt * .85;
  c += uPal[1] * exp(-(17. - T) * .9) * (.3 + 2. * uPulse) * .7;
  return c;
}`,
};

export const tunnel = {
  id: 'tunnel', name: 'Hyperloop', about: 'Falling through a machine at 130 BPM',
  roles: { peak: 1, drop: 1, build: 1, groove: 0.7 },
  traits: { scale: 0.7, detail: 0.7, motion: 1, light: 0.7, organic: 0 },
  glsl: `
vec2 path(float z){ return vec2(sin(z * .21) * .8 + sin(z * .083) * 1.1, cos(z * .17) * .6) * (.35 + .9 * uG[3]); }
float gGlow, gN, gWall; vec2 gCell;
float poly(vec2 p, float n){ if (n < .5) return length(p); float a = atan(p.x, p.y) + PI / n, s = TAU / n; return cos(floor(.5 + a / s) * s - a) * length(p); }
float map(vec3 p){
  p.xy -= path(p.z);
  p.xy *= rot(p.z * .12 * (uG[4] - .5) * 2. + uBar * .05);
  float wall = 1.22 - poly(p.xy, gN), z = p.z / .8, fz = abs(fract(z) - .5) * .8;
  float rib = max(smax(abs(wall - .03) - .07, abs(fz - .4) - .05, .04), -wall - .2);
  float iz = floor(z + .5), on = step(3.5, mod(iz + 128., 4.));
  float ring = length(vec2(wall - .12, fz - .4)) - .016 - .008 * uKick;
  gGlow = mix(1., ring, on);
  float a = atan(p.y, p.x) / TAU, ra = (abs(fract(a * 4.) - .5)) * TAU * .25;
  gGlow = min(gGlow, length(vec2(wall - .17, ra)) - .012);
  gCell = vec2(floor(p.z / .4), a * max(gN, 8.) * 2.); gWall = wall;
  return min(min(rib, gGlow), wall) * .8;
}
${RAY}
vec3 scene(){
  float gs = floor(uG[0] * 5.99); gN = gs < 1. ? 0. : gs < 2. ? 3. : gs < 3. ? 4. : gs < 4. ? 6. : gs < 5. ? 8. : 0.;
  float z0 = -uFlow * 2.4 - 40.;
  vec3 ro = RO * vec3(.16, .16, 0.) + vec3(path(z0), z0), rd = RD;
  vec2 ahead = path(z0 - 2.5) - path(z0); rd = normalize(rd + vec3(ahead / 2.5 * .8, 0.)); rd.xy *= rot(.15 * sin(uBar * .4));
  float t = .05; vec3 glow = vec3(0); bool hit = false;
  for (int i = 0; i < int(92. * uQ); i++){
    vec3 p = ro + rd * t; float d = map(p);
    float iz = floor(p.z / 2.);
    float on = .15 + 1.5 * exp(-5. * fract(uBeat - iz * .25));
    glow += cyc(iz * .09 + uPhrase) * on * .0022 / (abs(gGlow) + .012) * min(d + .03, .12) * 8. * exp(-t * .1);
    if (d < .0012 * (1. + t)) { hit = true; break; } t += d; if (t > 22.) break;
  }
  vec3 c = vec3(0);
  if (hit) {
    vec3 p = ro + rd * t; map(p); bool em = gGlow < .006 * (1. + t); vec3 n = normalAt(p, .002);
    vec3 r = reflect(rd, n); float iz = floor(p.z / 2.);
    vec3 key = cyc(iz * .09 + uPhrase);
    if (em) c = mix(key, uPal[4], .6) * 2.5 * (.3 + 1.2 * exp(-5. * fract(uBeat - iz * .25)));
    else {
      vec2 id = floor(gCell), f = abs(fract(vec2(p.z / .4, gCell.y)) - .5); float on = exp(-5. * fract(uBeat - iz * .25)), near = abs(fract(p.z / 3.2 + .5) - .5) * 2.;
      float pane = smoothstep(.47, .44, max(f.x, f.y)) * step(gWall, .02), pick = h21(id), v = spec(fract(pick * 7.) * .85);
      float fr = pow(1. - sat(dot(n, -rd)), 3.);
      c = key * pow(near, 5.) * (.08 + 1.1 * on) + env(r) * (.025 + .5 * fr) * mix(1., .4 + .6 * pick, pane);
      c += mix(key, uPal[4], .3) * pane * step(.72, pick) * v * v * 2.4 * exp(-dot(f, f) * 5.);
      c *= mix(.12, 1., step(.02, gWall) + pane);
    }
    c *= exp(-t * .13);
  }
  c += glow * .055;
  c += mix(uPal[0], uPal[4], .25 + .5 * uPulse) * pow(sat(1. - length(rd.xy) * 1.5), 12.) * (.25 + 2.6 * uPulse) * uEnergy;
  return c;
}`,
};
