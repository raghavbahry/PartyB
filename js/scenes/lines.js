export const lasers = {
  id: 'lasers', name: 'Laser cage', about: 'Fans and sheets of laser in real depth, stepping on the beat',
  roles: { peak: 1, drop: 1, groove: 0.8, build: 0.9 },
  traits: { scale: 0.3, detail: 0.4, motion: 0.9, light: 0.6, organic: 0 },
  glsl: `
/** Distance between the view ray and a beam, plus how far along the beam. */
vec2 beam(vec3 o, vec3 d){
  vec3 w = RO - o; float b = dot(RD, d), p = dot(RD, w), q = dot(d, w), k = max(1. - b * b, 1e-4);
  float s = max((q - b * p) / k, 0.), u = max((b * q - p) / k, 0.);
  return vec2(length(RO + RD * u - o - d * s), s);
}
vec3 scene(){
  vec3 c = vec3(0); float m = uG[0], step4 = floor(uBeat * (uG[7] > .5 ? 2. : 1.)), e = 1. - exp(-9. * fract(uBeat * (uG[7] > .5 ? 2. : 1.)));
  float haze = .35 + 1.3 * pow(fbm3(vec3(P * 1.6, uFlow * .4)), 1.6);
  int fans = m < .25 ? 2 : m < .5 ? 4 : m < .75 ? 3 : 1; int per = m < .25 ? 12 : m < .5 ? 6 : m < .75 ? 8 : 24;
  for (int f = 0; f < fans; f++) for (int i = 0; i < per; i++){
    float fi = float(f), k = (float(i) - float(per - 1) * .5) / float(per);
    float on = step(.25 + .3 * (1. - uEnergy), h21(vec2(float(i) + fi * 40., step4))); vec3 o, d;
    float s0 = h11(step4 + fi * 9.), s1 = h11(step4 + 1. + fi * 9.), sw = mix(s0, s1, e) - .5;
    if (m < .25) { o = vec3(fi < .5 ? -2.3 : 2.3, -1.25, -2.2); float a = PI * .5 + (fi < .5 ? -.55 : .55) + k * (1.1 + .5 * sin(uBar)) + sw * .5; d = normalize(vec3(cos(a), sin(a), .28 + .3 * sin(uFlow * .3 + fi))); }
    else if (m < .5) { o = vec3((fi - 1.5) * 1.1, 1.4, -2.4); float a = -PI * .5 + k * 1.5 + sw * 1.3 * (mod(fi, 2.) < .5 ? 1. : -1.); d = normalize(vec3(cos(a), sin(a), .5)); }
    else if (m < .75) { float a = TAU * (float(i) / float(per)) + uBar * .8 + fi * .26; float r = .25 + .5 * fi; o = vec3(cos(a) * r, sin(a) * r, -4.); d = normalize(vec3(cos(a + 1.2 + sw * 2.) * (.18 + .12 * uG[3]), sin(a + 1.2 + sw * 2.) * (.18 + .12 * uG[3]), 1.)); }
    else { float x = k * 5.; o = vec3(x, -1.8, -1.2 - .8 * sin(x * 2. + uFlow)); d = normalize(vec3(sin(uFlow * .5 + x * 1.3) * .5 + sw, 1., .1)); on = smoothstep(.15, .6, spec(sat(abs(k) * 1.7 + .02))); }
    vec2 b = beam(o, d); float w = .0032;
    float core = w * w / (b.x * b.x + w * w), halo = .0021 / (b.x + .014);
    vec3 key = cyc(fi * .33 + (uG[4] > .6 ? k * .7 : 0.) + uPhrase);
    c += on * (mix(key, uPal[4], .4) * core * 3.4 + key * halo) * haze * (.6 + 1.4 * uPulse) / (1. + b.y * .16);
    c += on * key * .012 / (dot(P - o.xy, P - o.xy) + .03) * .12;
  }
  // The sheet: one flat plane of light with smoke sliding through it.
  float y = -.55 + 1.1 * (.5 + .5 * sin(uFlow * .4)); float tp = (y - RO.y) / RD.y;
  if (tp > 0. && uG[5] > .35) { vec3 p = RO + RD * tp; float n = fbm(vec3(p.xz * 1.5, uFlow * .25)); c += uPal[1] * pow(n, 3.) * 1.5 * exp(-max(0., -p.z) * .3) * (.25 + uKick) * smoothstep(3.5, 0., abs(p.x)); }
  return c;
}`,
};

export const ridges = {
  id: 'ridges', name: 'Seismograph', about: 'The last seconds of sound drawn as a landscape',
  roles: { groove: 0.9, intro: 1, peak: 0.6, break: 0.6 },
  traits: { scale: 0.3, detail: 0.8, motion: 0.5, light: 0.4, organic: 0.2 },
  glsl: `
float hgt(float x, float ago){
  float a = abs(x); float s = specAt(sat(a * .62 + .015), ago);
  float env = exp(-x * x * (1.3 - .7 * uG[2]));
  return (s * s * .55 + .05 * noise(vec2(x * 9., ago * 40. - uFlow)) + .02) * env;
}
vec3 scene(){
  vec3 c = vec3(0); bool polar = uG[0] > .62; vec2 p = P; const float N = 46.;
  float fr = fract(uFlow * 1.6);
  if (polar) { float r = length(p), a = atan(p.x, p.y) / PI; a = abs(a);
    for (float i = 0.; i < N; i++){ // rings, outermost hides the rest
      float k = (N - i + fr) / N, base = .16 + 1.35 * k * k, h = hgt((a - .5) * 1.8, (1. - k) * .9 ) * (.55 * (.25 + k));
      float y = r - base - h * .8; float w = fwidth(r) * .8 + .0012;
      if (y > 0.) { float g = .0009 / (y + .0025); c += cyc(k * .5 + uPhrase) * g * .5 * (1. - k * .4); if (y < w * 2.) { c += mix(cyc(k * .6 + uPhrase), uPal[4], h * 1.6) * smoothstep(w * 2., 0., y) * (.35 + 1.5 * h + uKick * .5); } if (i > 0.) break; }
      else if (y > -w * 2.) { c += mix(cyc(k * .6 + uPhrase), uPal[4], h * 1.6) * smoothstep(-w * 2., 0., y) * (.35 + 1.5 * h); break; }
    }
    c += uPal[4] * smoothstep(.15 + .03 * uKick, .14, r) * uPulse * .9; return c; }
  for (float i = 0.; i < N; i++){ // front to back with hidden lines
    float k = (i + 1. - fr) / N; float z = 1. / (1. - .62 * k); float base = -1.02 + 1.55 * (1. - pow(1. - k, 1.45)); float x = p.x * mix(.8, 1.9, k);
    float h = hgt(x, k * .92) * mix(1.15, .42, k), y = p.y - base - h, w = fwidth(p.y) * 1.1 + .0013;
    float glow = .0011 / (abs(y) + .004) * (1. - k);
    vec3 col = mix(cyc(k * .45 + uPhrase), uPal[4], sat(h * 2.2));
    if (y < w) { c += col * smoothstep(-w * 1.4, 0., y) * (.3 + 2.4 * h + .35 * uKick) * exp(-k * 1.1); c += uPal[3] * sat(h * 1.5 + y * 2.) * .28; break; }
    c += col * glow * .35;
  }
  return c;
}`,
};

export const hyperbolic = {
  id: 'hyperbolic', name: 'Rose window', about: 'Stained glass in hyperbolic space, folding forever',
  roles: { groove: 0.9, break: 0.7, peak: 0.8 },
  traits: { scale: 0.5, detail: 0.9, motion: 0.5, light: 0.7, organic: 0.2 },
  glsl: `
vec2 cmul(vec2 a, vec2 b){ return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b){ return vec2(dot(a, b), a.y * b.x - a.x * b.y) / dot(b, b); }
vec3 scene(){
  float R = 1.02; vec2 z = P / R; float r0 = length(z);
  bool band = uG[1] > .55;
  if (band) { z = z * PI * .25 * 1.02; vec2 e = exp(2. * z.y) * vec2(1., 1.); // strip model fills any wall
    float a = 2. * z.x + uFlow * .16, b = 2. * z.y; z = vec2(sinh(a), sin(b)) / (cosh(a) + cos(b)); r0 = length(z); if (abs(P.y / R) > 1.) return vec3(0); }
  else if (r0 > 1.) { float g = r0 - 1.; return uPal[0] * .02 / (g + .03) * (.3 + uPulse) * exp(-g * 3.); }
  vec2 m = .42 * vec2(sin(uFlow * .13), cos(uFlow * .17)) * (band ? .3 : 1.);
  z = cdiv(z - m, vec2(1., 0.) - cmul(vec2(m.x, -m.y), z)); z *= rot(uBar * .13);
  float p = floor(4. + 4.99 * uG[2]), q = floor(3. + 3.99 * uG[3]); if ((p - 2.) * (q - 2.) <= 4.) q = p < 4.5 ? 5. : p < 6.5 ? 4. : 3.;
  float ap = PI / p, aq = PI / q; // mirrors of the {p,q} tiling
  float cd = cos(aq), sd = sin(ap), dn = sqrt(max(cd * cd - sd * sd, 1e-4)), cx = cd / dn, cr = sd / dn;
  float k = 0., flip = 0.; float px = length(fwidth(P)) / max(1. - min(r0, .999) * min(r0, .999), .02);
  for (int i = 0; i < 34; i++){
    float a = atan(z.y, z.x), s = floor(a / (2. * ap) + .5); z *= rot(-s * 2. * ap); // turn into the first wedge
    vec2 v = z - vec2(cx, 0.); float r2 = dot(v, v); if (r2 >= cr * cr) break;
    z = vec2(cx, 0.) + v * (cr * cr / r2); k++; flip = 1. - flip;
  }
  float t = length(z), a = abs(atan(z.y, z.x)), rin = cx - cr, u = t / rin; // u = 1 at the middle of an edge
  float edge = abs(length(z - vec2(cx, 0.)) - cr) / (1. - t * t), aa = px * 1.1;
  float petal = u - .56 - .3 * cos(a * p) * cos(uFlow * .2 + k), star = abs(sin(a * p * .5)) * u;
  float lead = smoothstep(.03 + aa, .03 - aa * .5, edge);
  lead = max(lead, smoothstep(.055 + aa * 4., .055 - aa, abs(petal))); lead = max(lead, step(uG[4], .6) * smoothstep(.05 + aa * 4., .05 - aa, star) * step(0., petal));
  float ph = fract(uBeat * .25 - k * .17), on = exp(-ph * 3.2) * (.4 + .6 * uEnergy) + .3 * uPulse, fade = exp(-k * .045);
  vec3 inner = cyc(k * .21 + uPhrase + uG[5]), outer = cyc(k * .21 + .38 + a * .12 + uPhrase + uG[5]);
  vec3 glass = petal < 0. ? inner * (1.15 - .55 * u) : outer * (.35 + .5 * smoothstep(.6, 1.5, u));
  glass *= .55 + .8 * noise(vec3(z * 9., k * 3.)) ; glass *= mix(.55, 1.25, flip);
  vec3 c = glass * (.28 + 1.9 * on) * fade * (1. - lead * .985);
  c += mix(inner, uPal[4], .6) * smoothstep(.2, 0., u) * (.4 + 2.6 * uKick) * fade;
  c += uPal[4] * lead * .16 * uPulse * fade;
  return c * smoothstep(1., .985, band ? abs(P.y / R) : length(P) / R);
}`,
};

export const signal = {
  id: 'signal', name: 'Signal', about: 'Circuitry growing across the walls, carrying pulses of light',
  roles: { groove: 1, build: 0.7, intro: 0.8, peak: 0.5 },
  traits: { scale: 0.2, detail: 0.8, motion: 0.6, light: 0.4, organic: 0 },
  glsl: `
vec2 tile(vec2 p, float s, float seed, out float along, out float hid){
  vec2 q = p * s, id = floor(q), f = fract(q) - .5; float h = h21(id + seed); hid = h; along = 0.;
  if (h < .5) f.x = -f.x; // two quarter arcs or a crossing
  float par = mod(id.x + id.y, 2.) * 2. - 1.; if (h > .82) { float a = abs(f.y), b = abs(f.x); along = a < b ? f.x : f.y; return vec2(min(a, b), .5); }
  vec2 g = f.x + f.y > 0. ? f - .5 : f + .5; float a = atan(g.y, g.x) / (PI * .5); along = abs(a) * par * (h < .5 ? -1. : 1.);
  return vec2(abs(length(g) - .5), 1.);
}
vec3 scene(){
  vec3 c = vec3(0); float mode = uG[0];
  vec2 p = P; if (mode > .66) { float r = length(p); p = vec2(atan(p.x, p.y) / TAU * 12., log(r + .02) * 1.9 - uFlow * .12); }
  else p += vec2(uFlow * .035, uFlow * .02);
  for (int L = 0; L < 3; L++){
    float fl = float(L), s = floor(mix(2.5, 5., uG[1])) * exp2(fl), al, h; if (mode > .66) s = exp2(fl);
    vec2 d = tile(p, s, fl * 17. + floor(uSeed * 40.), al, h); vec2 id = floor(p * s);
    float px = fwidth(p.y) * s, wid = mix(.045, .1, uG[2]) * (1. + fl * .2);
    float grow = smoothstep(0., .12, uEnergy * 1.25 + .35 - noise(vec3(id * .33 / exp2(fl), uBar * .11)) - fl * .1);
    float line = smoothstep(wid + px, wid - px, d.x) * grow, bus = uG[3] > .5 ? smoothstep(px, -px, abs(d.x - wid * 2.2) - wid * .28) * grow : 0.;
    float ph = fract(al * .5 + dot(id, vec2(.37, .61)) * .5 - uBeat * (L == 0 ? .5 : .25) + h);
    float pulse = pow(ph, 9.) + .6 * pow(ph, 40.);
    float v = spec(fract(h * 3. + fl * .3));
    vec3 key = cyc(h * .25 + fl * .3 + uPhrase);
    c += key * (line * (.05 + .16 * v) + bus * .12) * (1. - fl * .2);
    c += mix(key, uPal[4], .5) * line * pulse * (1.1 + 2. * uPulse) * exp(-fl * .35);
    c += key * exp(-d.x * 9.) * pulse * .22 * grow;
    vec2 f = fract(p * s) - .5; float node = length(f); if (h > .93) { float ring = abs(node - .3 - .1 * uKick); c += mix(key, uPal[4], .5) * smoothstep(.05 + px, .05 - px, ring) * (.4 + 2.2 * exp(-4. * fract(uBeat + h * 8.))) * grow; }
  }
  c += uPal[1] * shock(length(P), 1.9, .03) * .6;
  return c;
}`,
};

export const optic = {
  id: 'optic', name: 'Optic', about: 'Op-art that makes flat walls bulge and breathe',
  roles: { groove: 0.8, peak: 0.8, build: 0.9 },
  traits: { scale: 0.4, detail: 0.6, motion: 0.7, light: 0.9, organic: 0.2 },
  glsl: `
vec3 scene(){
  vec2 p = P; float bump = 0., hh = 0.; vec2 off = vec2(0);
  int N = 2 + int(uG[1] * 4.);
  for (int i = 0; i < N; i++){ // spheres pushing out of the plane
    float f = float(i); vec2 c = vec2(1.35 * sin(uFlow * (.17 + .05 * f) + f * 2.4 + uSeed * 9.), .62 * cos(uFlow * (.23 + .04 * f) + f * 1.9));
    float R = (.42 + .32 * h11(f)) * (1. + .16 * uKick); vec2 d = p - c; float r = length(d);
    if (r < R) { float z = sqrt(R * R - r * r) / R, k = r / R; off -= d * (1. - (asin(k) / (PI * .5)) / max(k, 1e-3)) * mix(1.25, -.9, step(.7, h11(f + 9.))); bump = max(bump, z); hh += z; }
  }
  p += off; p += .03 * vec2(sin(p.y * 6. + uFlow), cos(p.x * 5. - uFlow)) * uBand.y;
  float m = uG[0], freq = floor(mix(9., 26., uG[2])), v;
  float wave = .055 * shock(length(P), 1.7, .12) * freq;
  if (m < .25) v = length(p) * freq - uBeat * .5;
  else if (m < .5) v = p.y * freq + sin(p.x * 3. + uFlow) * (1. + 2. * uTension) + uFlow * .5;
  else if (m < .75) { vec2 q = p * freq * .45; q *= rot(uBar * .1); v = (floor(q.x) + floor(q.y)) + .5 * smoothstep(.0, 1., abs(fract(q.x) - .5)); vec2 g = abs(fract(q * .5) - .5) - .25; float w = fwidth(q.x) * .5; float ck = smoothstep(-w, w, g.x) , cy = smoothstep(-w, w, g.y); v = mix(ck, 1. - ck, cy); }
  else { float a = atan(p.y, p.x) / TAU; v = a * floor(freq * .6) * 2. + log(length(p) + .01) * 3. * (uG[3] - .5) * 2. - uBeat * .25; }
  v += wave; float s;
  if (m >= .5 && m < .75) s = v; else { float w = min(fwidth(v), fwidth(fract(v + .5))) * 1.1; w = min(w, 1.); float t = abs(fract(v) - .5) * 2.; float duty = .5 + .22 * uPulse; s = smoothstep(duty - w, duty + w, t); }
  float lit = 1.; { vec2 n2 = vec2(dFdx(bump), dFdy(bump)); lit = mix(1., .35 + 1.1 * bump, step(.001, bump)); } vec3 ink = uG[4] < .5 ? uPal[4] : cyc(length(P) * .2 + hh * .2 + uPhrase);
  vec3 c = ink * s * lit * 1.15 + uPal[3] * (1. - s) * bump * bump * .8;
  c += mix(uPal[1], uPal[4], .3) * pow(bump, 6.) * .4 * uPulse;
  return c * smoothstep(3.6, 1.6, length(P));
}`,
};
