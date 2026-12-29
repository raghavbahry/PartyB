import { RAY } from '../render/lib.glsl.js';

export const visage = {
  id: 'visage', name: 'Visage', about: 'A face pressing through the wall. It opens its eyes on the drop',
  roles: { break: 1, build: 1, drop: 0.6 }, rare: true,
  traits: { scale: 1, detail: 0.7, motion: 0.2, light: 0.4, organic: 1 },
  prepare({ sig, g }) {
    const wake = Math.max(sig.dropFade(6), sig.tension * 0.9 - 0.25);
    return {
      uFace: [
        Math.sin(sig.beat * 0.11 + g[3] * 6) * 0.38 + 0.05 * Math.sin(sig.beat * 0.5), // turn
        -0.05 + 0.09 * Math.sin(sig.beat * 0.17) + 0.07 * sig.pulse * sig.energy, // nod
        Math.min(1, Math.max(0, wake)), // eyes
        Math.min(1, sig.dropFade(2.2) + 0.25 * sig.tension * sig.pulse), // jaw
      ],
    };
  },
  glsl: `
uniform vec4 uFace;
float gEye, gLid; vec3 gQ;
float head(vec3 p){
  vec3 o = p; float jaw = uFace.w;
  p.x = sqrt(p.x * p.x + .0004);
  float d = sdEll(p - vec3(0., .24, -.24), vec3(.64, .7, .76));
  d = smin(d, sdEll(p - vec3(0., -.1, .06), vec3(.49, .74, .52)), .24);
  vec3 j = p; j.y += .15 * jaw * smoothstep(-.2, -.7, p.y);
  d = smin(d, sdEll(j - vec3(0., -.54, .15), vec3(.33, .3, .37)), .2);
  d = smin(d, length(j - vec3(0., -.79, .38)) - .1, .16);
  d = smin(d, sdEll(p - vec3(.35, -.1, .34), vec3(.15, .1, .14)), .16);
  d = smax(d, -(sdEll(p - vec3(.42, -.36, .47), vec3(.12, .2, .1))), .18);
  d = smin(d, sdCaps(p, vec3(.06, .205, .575), vec3(.36, .225, .43), .045), .12);
  d = smax(d, -(length(p - vec3(.2, .075, .665)) - .115), .11);
  d = smin(d, sdCaps(p, vec3(0., .16, .575), vec3(0., -.1, .69), .042), .09);
  d = smin(d, length(p - vec3(0., -.135, .705)) - .058, .07);
  d = smin(d, sdEll(p - vec3(.07, -.155, .635), vec3(.045, .04, .055)), .05);
  d = smax(d, -(length(p - vec3(.04, -.2, .66)) - .022), .03);
  float up = sdCaps(p, vec3(.015, -.325, .625), vec3(.155, -.365, .53), .03);
  float lo = sdCaps(j, vec3(0., -.415, .61), vec3(.13, -.38, .53), .037);
  float mouth = sdEll(j - vec3(0., -.37 + .02 * jaw, .62), vec3(.15, .008 + .07 * jaw, .12));
  d = smin(d, up, .05); d = smin(d, lo, .055);
  d = smax(d, -mouth, .025);
  d = smin(d, sdEll(p - vec3(.63, .02, -.12), vec3(.05, .15, .09)), .05);
  d = smin(d, sdCaps(p, vec3(0., -.55, -.2), vec3(0., -1.7, -.35), .33), .22);
  vec3 e = p - vec3(.2, .075, .492);
  float ball = length(e) - .094;
  float open = mix(-.012, .058, uFace.z);
  float lid = max(length(e) - .108, -(max(abs(e.y + .006) - open * (1. - 3.5 * e.x * e.x), -e.z)));
  gEye = ball; gLid = lid;
  d = smin(d, lid, .03);
  return min(d, ball);
}
float map(vec3 p){
  vec3 q = p - vec3(0., .02, -.32);
  q /= 1.06;
  q.yz *= rot(uFace.y); q.xz *= rot(uFace.x);
  gQ = q;
  float d = head(q) * 1.06;
  float mode = uG[0];
  if (mode < .34) { // the wall itself stretches over the face
    float w = p.z + .16 + .012 * sin(p.x * 14. + p.y * 9. + uFlow * 2.) * uBand.y;
    float r = length(p.xy);
    w += .05 * shock(r, 1.5, .09) * uEnergy;
    d = smin(d, w, .34);
  } else if (mode > .62 && mode < .82) { // plates
    float a = q.y * 9. + .25 * sin(q.x * 6.);
    d += .014 * smoothstep(.08, .0, abs(fract(a) - .5)) ;
  }
  return d * .82;
}
${RAY}
vec3 scene(){
  float t = march(RO, RD, max(0., RO.z - 1.3), RO.z + 3.2, 92, .0009);
  vec3 bg = uPal[0] * .05 / (.15 + abs(length(P) - 1.15)) * (.2 + uPulse) * .5;
  bg += uPal[1] * shock(length(P), 1.6, .05) * .5;
  if (t < 0.) return bg;
  vec3 p = RO + RD * t, n = normalAt(p, .0016); map(p); vec3 q = gQ;
  bool eye = gEye < .03 && gEye < gLid - .002;
  float o = ao(p, n, .05), nv = sat(dot(n, -RD)), fr = pow(1. - nv, 5.);
  vec3 r = reflect(RD, n);
  vec3 L1 = normalize(vec3(sin(uFlow * .17) * 1.4, .7, .65)), L2 = normalize(vec3(-sin(uFlow * .17) * 1.6, -.2, .12));
  float k1 = sat(dot(n, L1)) * shadow(p + n * .01, L1, .02, 1.6, 9.), k2 = sat(dot(n, L2));
  vec3 c; float mode = uG[0];
  if (eye && uFace.z > .02){
    vec2 e = vec2(abs(q.x) - .2, q.y - .075);
    float ir = length(e), a = atan(e.y, e.x);
    float iris = smoothstep(.062, .052, ir) * smoothstep(.014 + .012 * uKick, .022, ir);
    c = uPal[4] * .5 + mix(uPal[4], uPal[1], sat(ir * 20.)) * iris * (4. + 9. * uPulse) * (.6 + .6 * noise(vec2(a * 7., ir * 40.)));
    c *= smoothstep(0., .4, uFace.z);
  } else if (mode < .34 || (mode > .62 && mode < .82)){ // chrome skin
    vec3 f0 = mix(vec3(.82), film(nv, .4 + .6 * uG[6]) * .6 + .45, uG[5]);
    c = env(r) * mix(f0, vec3(1.), fr) * mix(.18, 1., o);
    c += uPal[4] * ggx(n, normalize(L1 - RD), .13) * k1 * .35;
    c += uPal[1] * k2 * .22;
  } else if (mode < .62){ // slices of light
    float y = q.y * (26. + 34. * uG[6]) - uFlow * .5;
    float w = fwidth(y), l = smoothstep(.2 + w, .2 - w, abs(fract(y) - .5));
    float v = spec(fract(.5 + q.y * .42));
    c = mix(uPal[0], uPal[4], k1 * .6) * l * (k1 * 1.5 + k2 * .5 + .06 + v * .7);
  } else { // marble cracked open by light
    float f = fbm3(q * 2.7 + .35 * noise(q * 9.)), crk = abs(f - .5) * 1.4;
    float v = exp(-crk * mix(85., 30., sat(uTension + uFace.z * .5)));
    c = vec3(.42) * k1 * o + uPal[3] * k2 + uPal[4] * ggx(n, normalize(L1 - RD), .3) * k1 * .1;
    c = c * .8 + ramp(.4 + v * .8) * v * (.35 + 2.2 * uPulse);
  }
  c += mix(uPal[0], uPal[1], .5) * pow(1. - nv, 3.) * o * (.35 + .6 * uPulse);
  float fade = smoothstep(1.75, 1., length(p.xy * vec2(.72, 1.)));
  return mix(bg, c, fade) ;
}`,
};

export const medusa = {
  id: 'medusa', name: 'Medusa', about: 'Bioluminescent jellyfish that pump with the kick',
  roles: { break: 1, intro: 1, groove: 0.6 },
  traits: { scale: 0.6, detail: 0.6, motion: 0.3, light: 0.3, organic: 1 },
  glsl: `
vec4 gJ;
vec2 jelly(vec3 p, float id){
  float ph = uBeat * .5 + id * .37;
  float f = fract(ph), beat = exp(-f * 3.2) * (1. - exp(-f * 16.));
  float open = 1. - .3 * beat;
  p.y -= .12 * beat;
  float R = .42 * open;
  vec3 q = p; q.y *= .92 + .35 * beat;
  float r = length(q.xz), a = atan(q.z, q.x);
  float frill = .028 * sin(a * 12. + id) * smoothstep(.12, -.12, q.y);
  float bell = abs(length(vec3(q.x, q.y * 1.25, q.z)) - R - frill) - .004;
  bell = smax(bell, -(q.y + .1), .05);
  float ribs = .5 + .5 * cos(a * 16.);
  // tentacles hang and lag behind the pump
  float y = -q.y;
  float n = 9., s = TAU / n, k = floor(a / s + .5), aa = a - k * s;
  vec2 w = r * vec2(cos(aa), sin(aa));
  float sway = smoothstep(0., 1.4, y);
  w.x -= R * (.86 - .22 * sway) + .1 * sway * sin(y * 5. - uBeat * 1.57 + k * 1.7 + id);
  w.y -= .07 * sway * cos(y * 4. - uBeat * 1.1 + k * 2.3);
  float len = 1.1 + .5 * fract(k * .37 + id);
  float ten = max(length(w) - .0035, max(-y + .05, y - len));
  vec2 m = q.xz; float ang = y * 2.2 + uFlow * .6 + id; m *= rot(ang);
  m = abs(m) - .045 * (1. - .5 * sway);
  float arm = max(length(m) - .02 * (1. + .6 * sin(y * 24. - uFlow * 5.)) , max(-y - .02, y - .85));
  gJ = vec4(ribs, y, a, beat);
  float d = min(bell, min(ten, arm));
  return vec2(d, bell < min(ten, arm) ? 0. : ten < arm ? 1. : 2.);
}
vec3 scene(){
  vec3 c = vec3(0);
  float water = fbm3(vec3(P * 1.1, uFlow * .14));
  c += uPal[3] * pow(water, 2.6) * .55;
  for (int i = 0; i < 2; i++){ // shafts from the surface
    float s = P.x * (1.2 + float(i)) + P.y * .45; float v = noise(vec2(s * 2.2 + uFlow * .12, uFlow * .2 + float(i) * 9.));
    c += uPal[0] * pow(v, 6.) * smoothstep(-1.2, 1.3, P.y) * .55;
  }
  int N = 2 + int(uG[1] * 4.99);
  for (int j = 0; j < N; j++){
    float id = float(j) + floor(uSeed * 50.);
    float h1 = h11(id * 3.1), h2 = h11(id * 5.7 + 1.), sc = (j == 0 ? 1.35 : .55 + .55 * h1);
    float drift = fract(h2 + uFlow * .018 / sc) ;
    vec3 o = vec3((h1 - .5) * 3. * (j == 0 ? .25 : 1.) + .18 * sin(uFlow * .3 + id), mix(-2.1, 2.4, j == 0 ? .52 + .05 * sin(uFlow * .2) : drift), -.4 - 1.2 * h2 * float(j > 0));
    vec3 ro = (RO - o) / sc; ro.xy *= rot(.25 * sin(uFlow * .23 + id)); vec3 rd = RD; rd.xy *= rot(.25 * sin(uFlow * .23 + id));
    float b = dot(ro - vec3(0., -.45, 0.), rd), disc = b * b - dot(ro - vec3(0., -.45, 0.), ro - vec3(0., -.45, 0.)) + 1.25;
    if (disc < 0.) continue;
    float t = max(0., -b - sqrt(disc)), te = -b + sqrt(disc);
    vec3 key = cyc(h1 + uG[2] + uPhrase * .3), acc = vec3(0);
    for (int i = 0; i < int(52. * uQ); i++){
      vec3 p = ro + rd * t; vec2 d = jelly(p, id);
      float g = exp(-abs(d.x) * (d.y < .5 ? 60. : 95.));
      float run = pow(.5 + .5 * sin(gJ.y * 9. + uBeat * PI), 8.);
      if (d.y < .5) acc += g * (key * (.25 + .8 * gJ.x) + uPal[4] * .5 * gJ.w * gJ.x) * .05 * (.6 + 1.6 * gJ.w);
      else if (d.y < 1.5) acc += g * mix(uPal[1], uPal[4], run) * (.04 + .22 * run * (.4 + uPulse));
      else acc += g * mix(key, uPal[2], .6) * .05;
      acc += key * exp(-dot(p, p) * 9.) * .012 * (.5 + 2. * gJ.w);
      t += max(abs(d.x) * .62, .009); if (t > te) break;
    }
    c = c * exp(-lum(acc) * .5) + acc * (j == 0 ? 1. : .75) * 1.25;
  }
  vec2 g = P * 9. + vec2(0., uFlow * .4); vec2 gi = floor(g); float mote = h21(gi);
  c += uPal[1] * smoothstep(.09, 0., length(fract(g) - .5 - .3 * (h22(gi) - .5))) * step(.9, mote) * (.2 + uHat);
  return c;
}`,
};
