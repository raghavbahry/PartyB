import { RAY } from '../render/lib.glsl.js';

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
