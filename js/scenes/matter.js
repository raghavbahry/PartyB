import { RAY } from '../render/lib.glsl.js';

export const ferro = {
  id: 'ferro', name: 'Liquid metal', about: 'Mercury and ferrofluid. The bass grows the spikes',
  roles: { groove: 1, break: 0.7, peak: 0.8, build: 0.8, intro: 0.6 },
  traits: { scale: 0.7, detail: 0.6, motion: 0.5, light: 0.5, organic: 0.8 },
  glsl: `
vec4 gB[7];
// Nearest point on a spherical Fibonacci lattice (Keinert et al.), for even spikes.
vec4 sfib(vec3 p, float n){
  const float phi = 1.61803398875;
  float m = 1. - 1. / n, ph = min(atan(p.y, p.x), PI), ct = p.z;
  float k = max(2., floor(log(n * PI * sqrt(5.) * (1. - ct * ct)) / log(phi + 1.)));
  float Fk = pow(phi, k) / sqrt(5.); vec2 F = vec2(round(Fk), round(Fk * phi));
  vec2 ka = 2. * F / n, kb = TAU * (fract((F + 1.) * phi) - (phi - 1.));
  mat2 iB = mat2(ka.y, -ka.x, kb.y, -kb.x) / (ka.y * kb.x - ka.x * kb.y);
  vec2 c = floor(iB * vec2(ph, ct - m)); float d = 8.; vec3 best = p;
  for (int s = 0; s < 4; s++){
    vec2 uv = vec2(float(s - 2 * (s / 2)), float(s / 2));
    float i = clamp(dot(F, uv + c), 0., n - 1.), a = TAU * fract(i * phi), cz = m - 2. * i / n, sz = sqrt(max(0., 1. - cz * cz));
    vec3 q = vec3(cos(a) * sz, sin(a) * sz, cz); float dd = dot(q - p, q - p); if (dd < d) { d = dd; best = q; }
  }
  return vec4(best, sqrt(d));
}
float map(vec3 p){
  float d = 1e3;
  if (uG[0] < .5) {
    for (int i = 0; i < 7; i++) d = smin(d, length(p - gB[i].xyz) - gB[i].w, .42);
    d += .012 * uBand.z * sin(p.x * 17. + uFlow * 3.) * sin(p.y * 15. - uFlow * 2.) * sin(p.z * 16.);
    d -= .045 * shock(length(p - vec3(0., 0., -.6)) , 1.2, .1);
  } else {
    vec3 q = p - vec3(0., 0., -.55); q.xz *= rot(uFlow * .17); q.xy *= rot(uFlow * .11);
    float r = length(q); vec3 n = q / r; float R = .62 + .05 * uKick;
    if (r < R + .75) {
      float cnt = floor(mix(60., 260., uG[4]));
      vec4 s = sfib(n, cnt); float w = 3.1 / sqrt(cnt);
      float grow = .06 + .42 * uBand.x * noise(s.xyz * 1.6 + uFlow * .5) + .22 * uKick + .3 * uTension * h31(s.xyz * 40.);
      float cone = pow(sat(1. - s.w / w), 1.7) * grow;
      d = (r - R - cone) * .48;
    } else d = r - R - .6;
    for (int i = 0; i < 3; i++) d = smin(d, length(p - gB[i].xyz * 1.45 - vec3(0., 0., .2)) - gB[i].w * .3, .22);
  }
  return d;
}
${RAY}
vec3 look(vec3 ro, vec3 rd){
  vec3 c = env(rd) * .0;
  float a = abs(length(P) - 1.05); c += uPal[0] * .012 / (a + .03) * (.15 + uPulse) * smoothstep(1.6, .6, length(P));
  return c;
}
vec3 scene(){
  float spread = .55 + .55 * uG[2] + .4 * uDropAmt * exp(-uDrop * 1.4);
  for (int i = 0; i < 7; i++){
    float f = float(i), s = uFlow * (.35 + .07 * f);
    gB[i] = vec4(spread * vec3(sin(s + f * 2.4) * (1.15 + .3 * uG[5]), sin(s * 1.3 + f * 1.7) * .72, cos(s * .9 + f) * .6) + vec3(0., 0., -.6), (.2 + .16 * h11(f)) * (1. + .22 * uKick) + .05 * uBand.x);
  }
  float t = march(RO, RD, max(0., RO.z - 1.6), RO.z + 3.5, 88, .001);
  if (t < 0.) return look(RO, RD);
  vec3 p = RO + RD * t, n = normalAt(p, .0018), r = reflect(RD, n);
  float nv = sat(dot(n, -RD)), fr = pow(1. - nv, 5.), o = ao(p, n, .06);
  // One real inter-reflection sells the metal.
  float t2 = march(p + n * .012, r, .02, 3., 26, .004);
  vec3 e = env(r);
  if (t2 > 0.) { vec3 p2 = p + r * t2, n2 = normalAt(p2, .004); e = env(reflect(r, n2)) * .7; }
  vec3 f0 = uG[0] < .5 ? mix(vec3(.88), film(nv, .35 + .8 * uG[6]) * .75 + .4, step(.45, uG[3]) * .9) : vec3(.3);
  if (uG[7] > .72) f0 = mix(f0, uPal[0] * 2.2 + .1, .8);
  vec3 c = e * mix(f0, vec3(1.), fr) * mix(.35, 1., o);
  vec3 L = normalize(vec3(sin(uFlow * .3), 1., .6));
  c += uPal[4] * ggx(n, normalize(L - RD), .1) * .22;
  return c;
}`,
};

export const fractal = {
  id: 'fractal', name: 'Reliquary', about: 'Folding fractals with infinite detail, turning on the bar',
  roles: { break: 0.7, groove: 0.8, peak: 0.8, build: 1, drop: 0.7 },
  traits: { scale: 0.8, detail: 1, motion: 0.5, light: 0.5, organic: 0.3 },
  glsl: `
vec4 gT; mat3 gR1, gR2;
mat3 euler(vec3 a){ vec3 c = cos(a), s = sin(a); return mat3(c.y * c.z, c.y * s.z, -s.y, s.x * s.y * c.z - c.x * s.z, s.x * s.y * s.z + c.x * c.z, s.x * c.y, c.x * s.y * c.z + s.x * s.z, c.x * s.y * s.z - s.x * c.z, c.x * c.y); }
float relic(vec3 p){ // kaleidoscopic IFS, bounded
  p -= vec3(0., 0., -.75); p.xz *= rot(uFlow * .12); p.yz *= rot(uFlow * .07);
  float s = 1., sc = 2.25 + .8 * uG[2]; vec3 off = vec3(1., .72 + .4 * uG[3], .5 + .6 * uG[4]); gT = vec4(9.);
  p *= .98; int K = 4 + int(uG[11] * 1.99); float zc = .5 * off.z * (sc - 1.) / sc;
  for (int i = 0; i < K; i++){ // a Menger sponge whose folds are allowed to turn
    p = gR1 * p; p = abs(p);
    if (p.x < p.y) p.xy = p.yx; if (p.x < p.z) p.xz = p.zx; if (p.y < p.z) p.yz = p.zy;
    p = gR2 * p; p.z = zc - abs(p.z - zc);
    p.xy = p.xy * sc - off.xy * (sc - 1.); p.z *= sc; s *= sc;
    gT = min(gT, vec4(abs(p), dot(p, p)));
  }
  return (sdBox(p, vec3(.98)) - .012) / s / .98;
}
float gasket(vec3 p){ // Apollonian packing, endless
  float k = 1.18 + .16 * uG[2] + .05 * sin(uBar * .3) + .03 * uKick, s = 1.; gT = vec4(9.);
  for (int i = 0; i < 8; i++){
    p = -1. + 2. * fract(.5 * p + .5);
    float r2 = dot(p, p); gT = min(gT, vec4(abs(p), r2));
    float q = k / r2; p *= q; s *= q;
  }
  return .25 * abs(uG[5] < .5 ? p.y : min(p.y, length(p.xz) - .02)) / s;
}
float map(vec3 p){ return uG[0] < .55 ? relic(p) : gasket(p); }
${RAY}
vec3 scene(){
  float ph = uBar * .5; float st = floor(ph) + smoothstep(0., .35, fract(ph)); // snaps round every two bars
  gR1 = euler(vec3((uG[6] - .5) * .34 + .1 * sin(st * 1.1), (uG[7] - .5) * .3 + .05 * sin(uFlow * .3), .12 * (uLead - .5)));
  gR2 = euler(vec3(.15 * uTension, (uG[8] - .5) * .34 + .04 * sin(uFlow * .21), (uG[9] - .5) * .3));
  bool inf = uG[0] >= .55; vec3 ro = RO, rd = RD;
  if (inf) { float s = uFlow * .11; ro = vec3(1.9 * cos(.1 + .9 * s), .42 + .22 * cos(1.3 * s), 1.9 * cos(.5 + 1.1 * s)) + vec3(RO.xy * .04, 0.); vec3 ww = normalize(vec3(.6 * cos(1.2 * s), .38, .6 * cos(1.5 + .8 * s)) * 1.6 - ro), uu = normalize(cross(ww, vec3(sin(.3 * s) * .4, 1., 0.))), vv = cross(uu, ww); rd = normalize(uu * rd.x * 1.5 + vv * rd.y * 1.5 - ww * rd.z); }
  float t = inf ? .01 : max(0., RO.z - .8), tm = inf ? 9. : RO.z + 3.4, g = 0.; bool hit = false; int n = int(108. * uQ), i = 0;
  float mg = 9.;
  for (; i < n; i++){
    float d = map(ro + rd * t); mg = min(mg, d / t);
    g += exp(-d * (inf ? 60. : 34.)) ;
    if (d < .00055 * t) { hit = true; break; } t += d * .92; if (t > tm) break;
  }
  vec3 c = vec3(0);
  float run = exp(-abs(fract(gT.w * .6 - uBeat * .25) - .5) * 14.);
  if (hit) {
    vec4 tr = gT; vec3 p = ro + rd * t, nn = normalAt(p, .0011 * t + .0004);
    float o = pow(sat(1. - float(i) / float(n)), 1.4) , nv = sat(dot(nn, -rd));
    vec3 key = cyc(tr.w * .5 + uG[10] + uPhrase * .5);
    vec3 L = normalize(vec3(sin(uFlow * .2), .8, .6));
    c = mix(key, vec3(.8), .25) * (sat(dot(nn, L)) * .8 + .06) * o;
    c += env(reflect(rd, nn)) * (.12 + .7 * pow(1. - nv, 5.)) * o;
    c += mix(uPal[1], uPal[4], .4) * exp(-tr.x * (18. - 10. * uEnergy)) * (.15 + 2.6 * uPulse) * run * 2.;
    c *= inf ? exp(-t * .5) : 1.;
  } else c += uPal[0] * exp(-mg * 60.) * .25;
  c += mix(uPal[0], uPal[1], .4) * g * (inf ? .0045 : .0065) * (.35 + 1.1 * uPulse);
  return c;
}`,
};

export const singularity = {
  id: 'singularity', name: 'Singularity', about: 'A black hole bending real light paths. The disc spins on the beat',
  roles: { break: 1, build: 1, drop: 0.8 }, rare: true,
  traits: { scale: 1, detail: 0.6, motion: 0.4, light: 0.4, organic: 0.4 },
  glsl: `
vec3 sky(vec3 d){
  vec3 c = vec3(0); vec3 q = d * 60.; vec3 i = floor(q); float h = h31(i);
  c += step(.985, h) * smoothstep(.45, .1, length(fract(q) - .5)) * mix(uPal[1], uPal[4], fract(h * 90.)) * (.8 + 2. * uHat * step(.5, fract(h * 700.)));
  float n = fbm(d * 2.6 + 3.); c += uPal[3] * pow(n, 3.) * 2.; c += uPal[0] * pow(fbm(d * 3.7 - 2.), 5.) * 2.;
  return c;
}
vec3 scene(){
  float tilt = mix(.08, .55, uG[1]) + .12 * sin(uFlow * .07);
  vec3 ro = (RO - vec3(0., .02, -.7)) , rd = RD;
  float roll = (uG[2] - .5) * 1.1 + .1 * sin(uFlow * .05);
  ro.xy *= rot(roll); rd.xy *= rot(roll); ro.yz *= rot(tilt); rd.yz *= rot(tilt);
  float rs = .2 + .035 * uKick + .06 * uG[3] + .05 * uTension, sc = 1. / rs;
  vec3 p = ro * sc, v = rd; float h2 = dot(cross(p, v), cross(p, v));
  float skip = max(0., length(p) - 14.); p += v * skip;
  vec3 c = vec3(0); float a = 1.; bool in_ = false;
  float Rin = 2.4, Rout = 7.2 + 1.6 * uEnergy;
  for (int i = 0; i < int(150. * uQ); i++){
    float r = length(p); if (r < 1.) { in_ = true; break; } if (r > 16. && dot(p, v) > 0.) break;
    float dt = clamp(.075 * r, .03, .55); vec3 q = p + v * dt;
    if (p.y * q.y < 0.) {
      vec3 m = mix(p, q, p.y / (p.y - q.y)); float R = length(m.xz);
      if (R > Rin * .9 && R < Rout) {
        float om = 2.4 / pow(R, 1.5), an = atan(m.z, m.x) + uFlow * om * 2.2 + uBeat * .12;
        float n = fbm(vec3(cos(an) * R * 1.3, R * 2.4 - uFlow * .15, sin(an) * R * 1.3));
        n = .35 + 1.5 * pow(n, 1.5) * (.6 + .8 * noise(vec2(R * 9., 3.)));
        float edge = smoothstep(Rin * .9, Rin * 1.15, R) * smoothstep(Rout, Rout * .55, R);
        float dop = 1. + .62 * dot(normalize(vec3(-m.z, 0., m.x)), normalize(v)) / sqrt(R * .5);
        float heat = pow(Rin / R, 1.25) * n * edge;
        float wave = .5 + 1.5 * shock((R - Rin) * .22, 1.1, .12);
        vec3 e = ramp(.22 + heat * (1. + .4 * uPulse)) * heat * pow(max(dop, .15), 3.) * (1.6 + 1.6 * uPulse) * wave;
        c += e * a; a *= exp(-edge * n * 1.15);
      }
    }
    p = q; float r2 = dot(p, p); v += -1.5 * h2 * p / (r2 * r2 * sqrt(r2)) * dt;
    c += mix(uPal[0], uPal[4], .5) * .0016 / (abs(r - 1.5) + .06) * a * dt * (1. + 2. * uPulse);
  }
  if (!in_) c += sky(normalize(v)) * a * .8;
  return c;
}`,
};

export const storm = {
  id: 'storm', name: 'Storm', about: 'Volumetric clouds. Every clap is lightning',
  roles: { break: 0.9, build: 1, intro: 0.7, drop: 0.5 },
  traits: { scale: 0.9, detail: 0.5, motion: 0.4, light: 0.35, organic: 0.7 },
  glsl: `
float den(vec3 p){
  vec3 q = p * mix(.8, 1.5, uG[1]) + vec3(uFlow * .1, -uFlow * .035, uFlow * .16);
  float n = fbm(q * 1.35 + .9 * noise(q * .8 + 4.)); n = n * 1.12 + .16 * noise(q * 6.3);
  float shape = uG[0] < .5 ? 1. - abs(p.y) * .5 : 1.25 - abs(length(p.xy) - .95) * 1.25; // a bank, or an eye
  return sat((n * 1.7 - 1.42 + .5 * shape + .12 * uTension) * 4.2);
}
float bolt(vec2 p, float s){
  float y = p.y; float x = 0., a = .32, f = 1.3;
  for (int i = 0; i < 5; i++){ x += a * (noise(vec2(y * f + s * 7., s + float(i) * 3.)) - .5) * 2.; a *= .52; f *= 2.15; }
  return abs(p.x - x);
}
vec3 scene(){
  vec3 ro = RO, rd = RD; float t = max(0., (RO.z - .9) / max(-RD.z, .1));
  float id = floor(uBeat * .5) + floor(uSeed * 90.); vec2 lp = (h22(vec2(id, 3.)) - .5) * vec2(2.6, 1.);
  float fl = uSnare * uSnare * 1.6 + uDropAmt * exp(-uDrop * 3.) * 2. + uTension * uKick;
  vec3 A = vec3(lp, -1.1), B = vec3(1.1 * sin(uFlow * .13), .3, -1.35);
  vec3 c = vec3(0); float tr = 1., n = 34. * uQ, dt = 3.6 / n; t += dt * h21(gl_FragCoord.xy + fract(uTime) * 61.);
  for (float i = 0.; i < n; i++){
    vec3 p = ro + rd * t; float d = den(p);
    if (d > .004) {
      vec3 la = A - p, lb = B - p; float da = dot(la, la), db = dot(lb, lb);
      float sb = pow(sat(1. - .75 * den(p + normalize(lb) * .22) - .45 * den(p + normalize(lb) * .5)), 2.) + .02, sa = exp(-2.2 * den(p + normalize(la) * .2));
      vec3 e = mix(uPal[0], uPal[4], .15) * sb * (1.9 + 2.6 * uPulse) / (.25 + db) + mix(uPal[1], uPal[4], .65) * sa * fl * 1.5 / (.12 + da) + uPal[3] * .06 * (1. - d * .6);
      float a = 1. - exp(-d * dt * 4.6); c += e * a * tr * 1.7; tr *= 1. - a; if (tr < .02) break;
    }
    t += dt;
  }
  float b = min(bolt(P - vec2(lp.x, 0.), id), bolt(P * vec2(1., -1.) - vec2(lp.x + .1, .3), id + 5.) + step(0., P.y));
  float strike = smoothstep(.25, .8, uSnare) + uDropAmt * exp(-uDrop * 5.);
  c += mix(uPal[1], uPal[4], .8) * (.0035 / (b + .0025)) * strike * mix(.35, 1., tr);
  c += uPal[3] * tr * .25 * smoothstep(1.4, 0., abs(P.y));
  return c;
}`,
};
