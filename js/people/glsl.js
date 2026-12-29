// The look of the dancers: skin, eyes, hair, fabric, metal, and the lamps over them.

/** Where a garment starts and stops on the body, in metres, positive inside. Shared by both stages. */
const CUT = `
uniform vec4 uTop, uTopB, uTopC; // hem, neckline front, neckline back, sleeve | opening, curve, thickness, how closely it follows the body | slant, waist cut-out, cinch, strap (half its width; above 0 makes a bodice)
uniform vec4 uBot, uBotB;        // waist, leg, thickness, trim | knee-high boots from, -, -, -
uniform vec4 uMore;             // how far the leg line rises over the hip, gloves from here down the arm, their fabric, -
uniform vec4 uBody;              // torso length, arm length, leg length, depth of the shoulder line
float topCut(vec3 r, vec4 z){
  if (uTop.x > 5.) return -1.;
  float front = smoothstep(-.035, .035, r.z - uBody.w), line = mix(uTop.z, uTop.y, front), arm = smoothstep(-.16, .0, z.y);
  if (uTopC.w > .5) { // a bikini: two cups on a narrow band, held by straps. uTop: under the bust, height of the cups, -, sleeve; uTopC.w: 1 halter, 2 straps, 3 no straps
    float ax = abs(r.x), h = (z.x - uTop.x) * uBody.x, H = uTop.y, u = clamp(h / H, 0., 1.), belly = sin(3.1416 * u), w3 = step(2.5, uTopC.w), in_ = mix(.012, uTopC.w < 1.5 ? .066 : .072, u * u * (1. - .6 * w3)) , out_ = mix(.152, uTopC.w < 1.5 ? .088 : .102, pow(u, 1.5)) + .008 * belly;
    float cup = min(min(ax - in_, out_ - ax), min(h + .001, H + .004 * (1. - w3) - h)) + step(front, .4) * -9., tie = .0052 - abs(h - .002), str = -9.;
    if (uTopC.w < 1.5) { float t = clamp((z.x - uTop.x - H / uBody.x) / (1.03 - uTop.x - H / uBody.x), 0., 1.2); str = min(front > .4 ? .0036 - abs(ax - mix(.077, .05, t)) : -9., min(h - H + .012, (1.035 - z.x) * uBody.x)); str = max(str, .0036 - abs(z.x - 1.02 - .02 * (1. - front)) * uBody.x - step(.2, front) * 9.); }
    else if (w3 < .5) { float t = clamp((z.x - uTop.x) / (1.05 - uTop.x), 0., 1.); str = min(.0042 - abs(ax - mix(.088, .1, t)), min(h - (front > .4 ? H - .012 : 0.), (1.13 - z.x) * uBody.x)); }
    return min(max(max(cup, tie), str), (uTop.w - z.y) * uBody.y); }
  if (uTopC.w > 0.) { // a bodice: sweetheart line in front, straight behind, with or without straps
    float ax = abs(r.x), up = line + front * (.036 * exp(-pow((ax - .078) / .044, 2.)) - .02 * exp(-pow(ax / .022, 2.))), b = min(min((z.x - uTop.x) * uBody.x, (up - z.x) * uBody.x), (uTop.w - z.y) * uBody.y);
    if (uTopC.w > .002) b = max(b, min(uTopC.w - abs(ax - mix(.084, .1, smoothstep(up, 1., z.x))), min((z.x - up + .03) * uBody.x, (1.13 - z.x) * uBody.x)));
    return b; }
  line += pow(abs(r.x) / uTopB.x, uTopB.y) * .5 + uTopC.x * r.x;
  float d = min(mix((z.x - uTop.x) * uBody.x, .1, arm), mix((line - z.x) * uBody.x, .1, arm));
  if (uTopC.y > 0.) { vec2 w = vec2(abs(r.x) - .135, (z.x - .4) * uBody.x); d = min(d, (length(w * vec2(1., .8)) - uTopC.y)); }
  d = min(d, mix((1.1 - z.x) * uBody.x, .1, arm)); // never past the throat
  return min(d, (uTop.w - z.y) * uBody.y);
}
float shoeCut(vec3 r, vec4 z){
  if (uBotB.x < .5 || z.y > -.05) return -1.;
  if (uBotB.x < 1.5) { float s = (r.z - uBotB.y) / .23; return .064 * (1. - smoothstep(.0, .34, s)) + .021 + .034 * smoothstep(.58, .84, s) - r.y; } // a pump, open over the instep
  return (z.z - uBotB.y) * uBody.z;                                                        // a boot, from here down
}
float botCut(vec3 r, vec4 z){
  if (uBot.x < -5. || z.y > -.05) return -1.;
  float d = min((uBot.x - z.x) * uBody.x, (uBot.y - z.z) * uBody.z);
  if (uMore.x > 0.) d = min(d, z.x * uBody.x + .032 - uMore.x * mix(.3, 1., smoothstep(-.03, .05, r.z)) * pow(clamp((abs(r.x) - .048) / .12, 0., 1.5), 1.25)); // cut higher at the hip than at the seat
  return d;
}
uniform vec4 uMask;              // half the distance between the eyes, their height, on
/** A half mask across the eyes, cut like a cat's. */
float maskCut(vec3 r, vec4 z){ if (uMask.z < .5 || z.x < 1. || z.y > -.05 || r.z < .06) return -1.; float ax = abs(r.x), y = r.y - uMask.y, d = min(.031 + .55 * max(ax - .026, 0.) - y, y + .027 - .016 * exp(-pow(ax / .012, 2.)) - .75 * max(ax - .044, 0.)); return min(d, (length(vec2((ax - uMask.x) / .0205, (y - .12 * (ax - uMask.x)) / .0118)) - 1.) * .0118); }
float gloveCut(vec4 z){ return (z.y - uMore.y) * uBody.y; }`;

const SKIN = `
uniform highp sampler2D uBones; uniform int uRow; uniform mat4 uVP; uniform float uMirror; uniform vec3 uPiv, uCamP; uniform mat3 uCamI; uniform float uFlip;
vec3 spin(vec4 q, vec3 v){ return v + 2. * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
/**
 * Flesh over joints. Averaging where each bone would put a point pinches elbows and knees
 * like a bent straw; averaging the turns themselves (dual quaternions) keeps them round but
 * bulges. Two thirds of one and a third of the other is what a limb looks like.
 */
void bend(uvec4 b, vec4 w, inout vec3 p, inout vec3 n, inout vec3 t){
  float s = length(texelFetch(uBones, ivec2(int(b[0]) * 3 + 1, uRow), 0).xyz); vec4 q = vec4(0.), d = q, first = q; vec3 l = vec3(0.), a = p * s; float all = 0.;
  for (int i = 0; i < 4; i++){ if (w[i] < .002) continue; int x = int(b[i]) * 2; vec4 r = texelFetch(uBones, ivec2(x, uRow + 8), 0); vec3 m = texelFetch(uBones, ivec2(x + 1, uRow + 8), 0).xyz; l += w[i] * (spin(r, a) + m); all += w[i];
    if (i == 0) first = r; float k = dot(r, first) < 0. ? -w[i] : w[i]; q += k * r; d += k * .5 * vec4(r.w * m + cross(m, r.xyz), -dot(m, r.xyz)); }
  float k = 1. / length(q); q *= k; d *= k; l /= all; vec3 u = spin(q, a) + 2. * (q.w * d.xyz - d.w * q.xyz + cross(q.xyz, d.xyz)); p = mix(l, u, .66); n = spin(q, n); t = spin(q, t);
}
/** The camera moves the virtual world, never the room; a mirrored copy makes the floor's reflection. */
vec4 project(vec3 p){ if (uMirror > -90.) p.y = 2. * uMirror - p.y; vec4 q = uVP * vec4(uCamI * (p - uPiv - uCamP) + uPiv, 1.); q.y *= uFlip; return q; }
`;
const HEADV = `#version 300 es
precision highp float; precision highp int;
`;

export const VS_PERSON = `${HEADV}
layout(location=0) in vec4 aPos; layout(location=1) in vec4 aNrm; layout(location=2) in vec4 aCloth; layout(location=3) in vec4 aCnrm; layout(location=4) in vec2 aLeg;
layout(location=5) in vec4 aSmile; layout(location=6) in vec4 aBlink; layout(location=7) in vec2 aUV; layout(location=8) in uvec4 aBone; layout(location=9) in vec4 aWeight;
uniform int uKind; uniform vec2 uFace;
out vec2 vUV; out vec3 vP, vN, vR; out vec4 vZ;
${CUT}${SKIN}
void main(){
  vec3 p = (aPos.xyz + vec3(0., 32000., 0.)) / 26000., n = aNrm.xyz / 127., t = vec3(0.);
  vR = p; vZ = vec4(aPos.w / 12000., aCloth.w / 12000., aLeg.x / 12000., aNrm.w / 254. + .5); vUV = vec2(aUV.x, 1. - aUV.y);
  p += (aSmile.xyz * uFace.x + aBlink.xyz * uFace.y) * (.02 / 127.);
  if (uKind == 0) {
    float a = topCut(vR, vZ), b = botCut(vR, vZ), c = shoeCut(vR, vZ), d = max(max(a, b), c), k = smoothstep(-.002, .045, d); vec3 cn = aCnrm.xyz / 127.;
    if (uTopC.z > 0.) { float g = uTopC.z * exp(-pow((vZ.x - .43) / .15, 2.)) * step(vZ.y, -.05); p.x *= 1. - g; p.z = mix(p.z, uBody.w - .012, g * .7); } // laced in at the waist
    p += k * (c > 0. ? 1. : 1. - uTopB.w) * aCloth.xyz / 104000. + cn * (c > 0. ? .0035 : a > b ? uTopB.z : uBot.z) * smoothstep(-.012, .012, d); n = normalize(mix(n, cn, k)); p += n * (.0016 * smoothstep(-.004, .004, gloveCut(vZ)) + .0032 * smoothstep(-.002, .002, maskCut(vR, vZ)));
  }
  if (uKind == 2) t = aCloth.xyz;
  bend(aBone, aWeight, p, n, t); vP = p; vN = n; if (uKind == 2) vZ.xyz = t; gl_Position = project(p);
}`;

/** Simulated cloth: a grid of points in a texture, drawn four times finer than it is simulated. */
/** Strands: each a ribbon that follows three simulated locks and always turns its face to the eye. */
export const VS_HAIR = `${HEADV}
layout(location=10) in vec4 aRoot; layout(location=11) in vec4 aLock; layout(location=12) in vec4 aMix; // root, chance | three locks, chance | their weights, length
uniform highp sampler2D uMane; uniform vec4 uManeA, uManeB, uManeC, uManeD; // row, points, segments, head bone | wave, turns, clump, frizz | half width, light on roots, tie, scale | smallest half width in pixels, pixels across, -, -
uniform vec3 uFrom;
out vec2 vUV; out vec3 vP, vN, vR; out vec4 vZ;
${SKIN}
void main(){
  int k = gl_VertexID >> 1, N = int(uManeA.y), row = int(uManeA.x); float side = float(gl_VertexID & 1) * 2. - 1., u = float(k) / uManeA.z, s = min(u * aMix.w, 1.), x = min(s, .9999) * float(N - 1); int i = int(x); float f = x - float(i);
  float f2 = f * f, f3 = f2 * f; vec4 h = .5 * vec4(-f + 2. * f2 - f3, 2. - 5. * f2 + 3. * f3, f + 4. * f2 - 3. * f3, -f2 + f3), dh = .5 * vec4(-1. + 4. * f - 3. * f2, -10. * f + 9. * f2, 1. + 8. * f - 9. * f2, -2. * f + 3. * f2);
  vec3 p = vec3(0.), T = p, o = p; for (int g = 0; g < 3; g++) { int r = row + int(aLock[g] + .5); vec3 a = texelFetch(uMane, ivec2(max(i - 1, 0), r), 0).xyz, b = texelFetch(uMane, ivec2(i, r), 0).xyz, c = texelFetch(uMane, ivec2(i + 1, r), 0).xyz, d = texelFetch(uMane, ivec2(min(i + 2, N - 1), r), 0).xyz; p += aMix[g] * (a * h.x + b * h.y + c * h.z + d * h.w); T += aMix[g] * (a * dh.x + b * dh.y + c * dh.z + d * dh.w); o += aMix[g] * texelFetch(uMane, ivec2(0, r), 0).xyz; }
  int B = int(uManeA.w) * 3; vec4 ma = texelFetch(uBones, ivec2(B, uRow), 0), mb = texelFetch(uBones, ivec2(B + 1, uRow), 0), mc = texelFetch(uBones, ivec2(B + 2, uRow), 0); vec4 q = vec4(aRoot.xyz, 1.); vec3 root = vec3(dot(ma, q), dot(mb, q), dot(mc, q)), off = root - o; float S = uManeC.w;
  T = normalize(T + 1e-7); float tie = uManeC.z, keep = tie > 0. ? mix(1., .16, smoothstep(0., tie, s)) + .5 * smoothstep(tie, 1., s) : mix(1., 1. - uManeB.z, smoothstep(.05, .75, s)); p += off * keep;
  vec3 mid = vec3(ma.w, mb.w, mc.w) + vec3(dot(ma.xyz, uFrom), dot(mb.xyz, uFrom), dot(mc.xyz, uFrom)), O = normalize(p - mid + vec3(0., .02 * S, 0.)), U = normalize(O - T * dot(O, T) + 1e-5), V = cross(T, U);
  float lk = fract(aLock.x * .618 + aLock.y * .27), ph = s * uManeB.y * 6.2832 + lk * 40. + aRoot.w * 1.1, ramp = smoothstep(tie > 0. ? tie : .06, tie > 0. ? tie + .25 : .4, s), wv = uManeB.x * S * ramp * (.75 + .5 * aLock.w); p += (U * cos(ph) + V * sin(ph)) * wv; vec3 T0 = T; T = normalize(T + (V * cos(ph) - U * sin(ph)) * min(uManeB.x * uManeB.y * 9., .9) * ramp);
  vec3 fz = vec3(sin(aRoot.w * 311. + s * 31.), sin(aLock.w * 173. + s * 27.), sin(aRoot.w * 97. + s * 23.)); p += fz * uManeB.w * S * (.25 + ramp) + (U * (aLock.w - .5) + V * (aRoot.w - .5)) * .009 * S * smoothstep(.0, .35, s) * (tie > 0. ? 1. - smoothstep(0., tie, s) * (1. - smoothstep(tie, tie + .3, s)) : 1.);
  vec4 c0 = project(p); vec3 to = normalize(uFrom2_() - p); float px = c0.w * uManeD.y, wide = uManeC.x * S * (.7 + .6 * aRoot.w) * mix(1., .35, smoothstep(.72, 1., u)), w = max(wide, px * uManeD.x); vec3 X = normalize(cross(T, to) + 1e-6);
  vP = p + X * side * w; vN = normalize(U + O * .5); vR = vec3(s, aRoot.w, pow(wide / w, .55)); vZ = vec4(T, lk); vUV = vec2(side, u); gl_Position = project(vP);
}`.replace('uFrom2_()', 'uEyeP').replace('uniform vec3 uFrom;', 'uniform vec3 uFrom, uEyeP;');

export const VS_CLOTH = `${HEADV}
uniform highp sampler2D uGrid; uniform ivec4 uCloth; // columns, rows, first row in the texture, closed ring
uniform vec4 uPleat;                                 // pleats around, depth, sharpness, hem flare
uniform ivec2 uFine; uniform vec2 uClothSize;        // drawn columns, rows | metres around, metres down
out vec2 vUV; out vec3 vP, vN, vR; out vec4 vZ;
${SKIN}
vec3 g(int c, int r){ c = uCloth.w == 1 ? (c + uCloth.x) % uCloth.x : clamp(c, 0, uCloth.x - 1); return texelFetch(uGrid, ivec2(c, uCloth.z + clamp(r, 0, uCloth.y - 1)), 0).xyz; }
vec4 cr(float t){ float a = t * t, b = a * t; return .5 * vec4(-b + 2. * a - t, 3. * b - 5. * a + 2., -3. * b + 4. * a + t, b - a); }
vec4 cd(float t){ float a = t * t; return .5 * vec4(-3. * a + 4. * t - 1., 9. * a - 10. * t, -9. * a + 8. * t + 1., 3. * a - 2. * t); }
void main(){
  ivec2 q = ivec2(gl_VertexID % (uFine.x + 1), gl_VertexID / (uFine.x + 1));
  vec2 s = vec2(q) / vec2(uFine), f = s * vec2(float(uCloth.w == 1 ? uCloth.x : uCloth.x - 1), float(uCloth.y - 1)); ivec2 i = min(ivec2(floor(f)), ivec2(uCloth.x - (uCloth.w == 1 ? 1 : 2), uCloth.y - 2)); f -= vec2(i);
  vec4 wx = cr(f.x), wy = cr(f.y), dx = cd(f.x), dy = cd(f.y); vec3 p = vec3(0.), du = p, dv = p;
  for (int b = 0; b < 4; b++) for (int a = 0; a < 4; a++) { vec3 k = g(i.x + a - 1, i.y + b - 1); p += k * wx[a] * wy[b]; du += k * dx[a] * wy[b]; dv += k * wx[a] * dy[b]; }
  vec3 n = normalize(cross(dv, du) + 1e-9);
  float open = 1.;
  if (uPleat.y > 0.) { // gathered cloth: folds that are deep where it is bunched and open where it swings out
    float w = uClothSize.x / float(uCloth.x); open = length(du) / w; float deep = uPleat.y * smoothstep(1.15, .35, open) * smoothstep(0., .12, s.y) * mix(.55, 1., s.y);
    float ph = s.x * uPleat.x * 6.28318, wob = .35 * sin(s.x * 23. + s.y * 3.); float h = sin(ph + wob), hs = sign(h) * pow(abs(h), uPleat.z), dh = cos(ph + wob);
    p += n * hs * deep; vec3 tu = normalize(du + 1e-9); n = normalize(n - tu * dh * deep * uPleat.x * 6.28318 / max(length(du) * float(uCloth.x), .05) * .8);
  }
  vP = p; vN = n; vR = vec3(s, open); vUV = s * uClothSize; vZ = vec4(s, 0., 1.); gl_Position = project(p);
}`;

/** Jewellery, bells, beads: small solids stamped along bones. */
export const VS_GEM = `${HEADV}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN;
layout(location=10) in vec4 iA; layout(location=11) in vec4 iB; layout(location=12) in vec4 iC; layout(location=13) in vec4 iD; // three rows of a matrix, then bone, colour, shape scale
uniform float uTime; uniform vec3 uDrag[4]; // which way loose things trail: nothing, left hand, right hand, head
out vec2 vUV; out vec3 vP, vN, vR; out vec4 vZ;
${SKIN}
void main(){
  vec4 q = vec4(aP, 1.); vec3 p = vec3(dot(iA, q), dot(iB, q), dot(iC, q)), n = vec3(dot(iA.xyz, aN), dot(iB.xyz, aN), dot(iC.xyz, aN)), t = vec3(0.);
  int k = int(iD.y + .5), who = int(iD.z + .5);
  if (k == 14 || k == 15) { // fire stands up whatever holds it, leans away from where it is going and never keeps still
    vec3 c = vec3(iA.w, iB.w, iC.w), z0 = vec3(0.); bend(uvec4(uint(iD.x), 0u, 0u, 0u), vec4(1., 0., 0., 0.), c, z0, t); float s = length(vec3(iA.x, iB.x, iC.x)) * .8, h = max(aP.y + .4, 0.), sd = iA.w * 91. + iB.w * 57. + iD.w * 13.; vec3 w = vec3(sin(uTime * 11. + sd + aP.y * 3.4), 0., cos(uTime * 9.3 + sd * 1.7 + aP.y * 2.9)) * .13 * h; p = c + (aP * vec3(1., .85 + .3 * sin(uTime * 13. + sd), 1.) + w) * s + uDrag[who] * h * h * .5; n = aN; }
  else { bend(uvec4(uint(iD.x), 0u, 0u, 0u), vec4(1., 0., 0., 0.), p, n, t); if (k == 12 || k == 13) { float w = aP.y * aP.y + abs(aP.x) * .8, sd = iD.w * 6.3; p += uDrag[who] * w + vec3(sin(uTime * 1.7 + sd + aP.y * 2.), .6 * sin(uTime * 2.3 + sd * 1.3), cos(uTime * 1.3 + sd * .7)) * .012 * w; } }
  vP = p; vN = n; vUV = vec2(iD.z, 0.); vR = aP; vZ = vec4(iD.y, iD.w, 0., 1.); gl_Position = project(p);
}`;

/** Whatever fills the air: petals, gold leaf, paper, sparks. Each finds its own way from a seed. */
export const VS_AIR = `${HEADV}
layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=10) in vec4 iA;
uniform float uClock, uFloorY, uMuch; uniform vec4 uAir_; uniform vec3 uAt; // kind, fall speed, size, spread
out vec2 vUV; out vec3 vP, vN, vR; out vec4 vZ;
${SKIN}
void main(){
  float up = uAir_.x > 3.5 ? 1. : -1., t = uClock * uAir_.y * (.6 + .8 * iA.w) + iA.x * 37., k = fract(t), id = floor(t); vec3 r = fract(sin(vec3(iA.y, iA.z, iA.w) * 91.7 + id * vec3(12.9, 78.2, 37.7)) * 4375.5);
  vec3 c = uAt + vec3((r.x - .5) * uAir_.w, 0., (r.y - .62) * 2.6); float a = 6.28 * (r.z + uClock * (.25 + .4 * iA.w)); c.x += .16 * sin(a) + .1 * up * k; c.z += .1 * cos(a * .8); c.y = uFloorY + (up < 0. ? (1. - k) * 2.75 : k * 2.4);
  float land = up < 0. ? smoothstep(.0, .02, c.y - uFloorY - .012) : 1.; vec3 e = vec3(a * 1.7, a * 1.1, r.x * 6.) * land + vec3(1.5708 * (1. - land), r.x * 6. * (1. - land), 0.); float cx = cos(e.x), sx = sin(e.x), cy = cos(e.y), sy = sin(e.y);
  mat3 R = mat3(cy, 0., -sy, 0., 1., 0., sy, 0., cy) * mat3(1., 0., 0., 0., cx, sx, 0., -sx, cx); float s = uAir_.z * (.6 + .8 * r.y) * step(iA.x, uMuch) * smoothstep(0., .04, k) * smoothstep(1., .94, k);
  vP = c + R * (aP * vec3(1., .75, .5)) * s; vN = R * aN; vUV = vec2(0.); vR = aP; vZ = vec4(uAir_.x, r.z, 0., 1.); gl_Position = project(vP);
}`;

/** The fragment side. HEAD supplies the music, the palette and the noise. */
export const LIGHT = `
uniform highp sampler2DShadow uShadow; uniform mat4 uLVP;
uniform vec3 uKeyP, uKeyC, uRimA, uRimB, uFillC; uniform vec4 uLamp; // spread, ambience, haze, floor height
uniform vec3 uEyeP;
struct Mat { vec3 alb; float rough, metal, sss, sheen, ao, glint; vec3 T; float aniso; vec3 glow; };
float lit(vec3 p, vec3 n){
  vec4 q = uLVP * vec4(p + n * .012, 1.); q.xyz /= q.w; q.xyz = q.xyz * .5 + .5; if (any(greaterThan(abs(q.xy - .5), vec2(.5)))) return 1.;
  float s = 0., a = h31(vec3(gl_FragCoord.xy, 3.)) * TAU; mat2 R = rot(a);
  for (int i = 0; i < 9; i++) { float r = sqrt((float(i) + .5) / 9.), t = float(i) * 2.39996; s += texture(uShadow, vec3(q.xy + R * vec2(cos(t), sin(t)) * r * .0036, q.z - .0009)); }
  return s / 9.;
}
/** The studio as skin and cloth see it: three big soft lamps instead of thin tubes. */
float box(vec3 d, vec3 l, float a, float k){ return smoothstep(a - .1 - k * .75, a + .06 + k * .3, dot(d, l)) / (1. + k * 3.); }
vec3 room(vec3 d, float k){
  vec3 c = mix(uPal[3] * .12, uFillC * .8, sat(d.y * .5 + .5));
  c += uKeyC * box(d, normalize(vec3(uKeyP.x * .4, .55, .75)), .9, k) * 1.3 + uRimA * box(d, normalize(vec3(-.95, .15, .1)), .86, k) * 1.4 + uRimB * box(d, normalize(vec3(.95, .15, .1)), .86, k) * 1.4 + uPal[4] * box(d, vec3(0., 1., 0.), .88, k) * .5;
  return c + uPal[1] * exp(-abs(d.y + .1) * 9. / (1. + k * 6.)) * .12 * (1. + uPulse); }
float fres(float c){ float f = 1. - c, g = f * f; return g * g * f; }
vec3 lobe(Mat m, vec3 n, vec3 v, vec3 l, vec3 f0){
  vec3 h = normalize(l + v); float nl = max(dot(n, l), 0.), nv = max(abs(dot(n, v)), .04), nh = max(dot(n, h), 0.), a = max(m.rough * m.rough, .003), D;
  if (m.aniso > 0.) { float th = dot(m.T, h), at = a * (1. + m.aniso * 3.), k = th * th / (at * at) + nh * nh; vec3 b = cross(n, m.T); float bh = dot(b, h), ab = max(a / (1. + m.aniso * 3.), .002); k = bh * bh / (ab * ab) + th * th / (at * at) + nh * nh; D = 1. / (PI * at * ab * k * k); }
  else { float q = nh * nh * (a * a - 1.) + 1.; D = a * a / (PI * q * q); }
  float k = (m.rough + 1.); k = k * k * .125; float G = 1. / ((nl * (1. - k) + k) * (nv * (1. - k) + k)) * .25;
  return (f0 + (1. - f0) * fres(max(dot(v, h), 0.))) * min(D * G, 60.) * nl;
}
vec3 shade(vec3 p, vec3 n, vec3 v, Mat m){
  vec3 f0 = mix(vec3(.035), m.alb, m.metal), dif = m.alb * (1. - m.metal), c = m.glow; float nv = max(dot(n, v), 0.);
  // key: one hard theatrical lamp with a real shadow
  vec3 L = uKeyP - p; float d2 = dot(L, L); L /= sqrt(d2); float sh = lit(p, n), ndl = dot(n, L);
  vec3 K = uKeyC * uLamp.x / (uLamp.x + d2 * .5); vec3 w = vec3(.42, .16, .09) * m.sss, wrap = sat((ndl + w) / (1. + w)); wrap *= wrap * .35 + .65;
  vec3 soft = m.sss > 0. ? vec3(sh) * vec3(1.) + (1. - sh) * sh * 2.2 * vec3(.55, .1, .04) * m.sss : vec3(sh); // red bleeds into the edge of a shadow on skin
  c += dif * wrap * soft * K + lobe(m, n, v, L, f0) * sh * K * 2.2;
  // two coloured lamps behind, for the outline
  for (int i = 0; i < 2; i++) { vec3 l = normalize(i == 0 ? vec3(-.86, .42, -.62) : vec3(.86, .3, -.66)), k = i == 0 ? uRimA : uRimB; float nl = sat(dot(n, l)), thin = m.sss * pow(sat(dot(-v, l) * .5 + .5), 3.) * .25;
    c += (dif * (nl + thin * vec3(1., .35, .2)) + lobe(m, n, v, l, f0) * 1.5) * k * mix(1., m.ao, .6); c += m.sheen * m.alb * k * pow(1. - nv, 3.) * nl * 1.6; }
  // the room answering back
  float up = n.y * .5 + .5; vec3 amb = mix(uFillC * .45, uFillC, up) + uRimA * .05 * sat(-n.x) + uRimB * .05 * sat(n.x); c += dif * amb * uLamp.y * m.ao * (m.sss > 0. ? mix(vec3(1.), vec3(1.25, .95, .85), 1. - m.ao) : vec3(1.));
  vec3 fr = f0 + (max(vec3(1. - m.rough), f0) - f0) * fres(nv); vec3 r = reflect(-v, n); c += fr * (m.metal > .5 && m.rough < .32 ? env(r) : room(r, m.rough * .8)) * mix(1., .55, m.rough) * mix(m.ao, 1., .3) * (m.metal > .5 ? 1. : .55);
  c += m.sheen * m.alb * (uFillC + K * .25) * pow(1. - nv, 4.) * m.ao;
  if (m.glint > 0.) c += m.glint * uPal[4] * (.4 + sh) * 3.;
  return c;
}
vec3 bump(vec3 n, vec3 p, float h, float k){ vec3 dx = dFdx(p), dy = dFdy(p); float a = dFdx(h), b = dFdy(h); vec3 r1 = cross(dy, n), r2 = cross(n, dx); float d = dot(dx, r1); vec3 g = sign(d) * (a * r1 + b * r2); return normalize(max(abs(d), 1e-12) * n - g * k); }
/** Strand or thread direction: the way v runs on the surface. */
vec3 along(vec3 p, vec2 t, vec3 n){ vec3 a = dFdx(p), b = dFdy(p); vec2 c = dFdx(t), d = dFdy(t); vec3 T = (b * c.x - a * d.x) * sign(c.x * d.y - c.y * d.x); T -= n * dot(n, T); return normalize(T + 1e-9); }
`;

export const FABRIC = `
uniform vec4 uFab[12]; // per slot: colour+kind, second colour+motif size, rough/metal/sheen/pattern
vec2 cell(vec2 q, float s, out vec2 id){ q *= s; q.x += .5 * mod(floor(q.y), 2.); id = floor(q); return fract(q) - .5; }
/** A paisley-like drop with a flower inside: positive on the thread. */
float buti(vec2 f){ f.y += .05; float r = length(f * vec2(1.25, 1.) + vec2(.16 * f.y * step(0., f.y), 0.)), a = atan(f.y, f.x); float drop = .3 - r - .05 * sin(a * 3. + 1.); float ring = .022 - abs(drop - .03), pet = .16 + .045 * cos(a * 6.) - length(f); return max(max(ring, min(pet, abs(pet - .06) - .012)), .025 - length(f)); }
float gHigh = 0.; // metres above the underbust
float gThread = 1.; // lace: how much of this point is thread and not skin
/** Net with flowers worked into it: petals round an eye, joined by bars. */
float lacework(vec2 q, float px){
  vec2 k = q * 34.; k.x += .5 * mod(floor(k.y), 2.); vec2 id = floor(k), f = fract(k) - .5; float w = px * 34., a = atan(f.y, f.x), r = length(f), pet = .33 + .09 * cos(a * 5. + h21(id) * 6.3), rim = smoothstep(.05 + w, .02, abs(r - pet)), in_ = smoothstep(w, -w, r - pet) * (.42 + .5 * smoothstep(.2, .45, abs(sin(a * 10.)) * r * 3.)), eye = smoothstep(w, -w, abs(r - .085) - .028);
  vec2 n = abs(fract(q * 235. + vec2(q.y * 235., 0.)) - .5); float nw = px * 235., net = mix(smoothstep(.36 - nw, .44, max(n.x, n.y)), .3, smoothstep(.3, .9, nw)); return clamp(max(max(rim, eye), max(in_, net * .8)), 0., 1.); }
float diamond(vec2 f){ return .5 - abs(f.x) - abs(f.y); }
/** q: metres across and down. e: metres from the garment's edge. */
Mat fabric(int s, vec2 q, float px, float e, vec3 p, inout vec3 n, float ao){
  vec4 A = uFab[s * 3], B = uFab[s * 3 + 1], C = uFab[s * 3 + 2]; int k = int(A.w + .5); Mat m = Mat(A.rgb, C.x, C.y, 0., C.z, ao, 0., normalize(cross(n, vec3(.03, 0., 1.)) + 1e-6), 0., vec3(0.));
  float lod = smoothstep(.0035, .001, px); vec2 id; float thread = 0.;
  vec3 v = normalize(uEyeP - p); float nv = abs(dot(n, v));
  if (k == 1 || k == 2 || k == 8) { m.aniso = .55; m.alb = mix(A.rgb, B.rgb, (k == 8 ? .75 : .3) * pow(1. - nv, 1.5)); m.rough = C.x + .06 * (noise(q * vec2(900., 60.)) - .5) * lod; m.T = normalize(vec3(0., 1., 0.) - n * n.y + 1e-5); }  // silk: warp and weft in different colours
  if (k == 2) { vec2 f = cell(q, B.w, id); thread = smoothstep(-px * B.w, px * B.w, buti(f)) * C.w; }
  if (k == 3) { // sequins: every disc hangs at its own angle, so a few catch a lamp at any moment
    vec2 f = cell(q, B.w * 14., id); float a = h21(id) * TAU, t = .16 + .28 * h21(id + 9.); vec3 u = normalize(cross(n, vec3(0., 1., .02))), w = cross(n, u); float far = smoothstep(.5, 1.4, px * B.w * 14.);
    n = normalize(n + (u * cos(a) + w * sin(a)) * t * (1. - .4 * far)); m.alb = mix(A.rgb, B.rgb, h21(id + 4.) * .5); m.metal = .92; m.rough = mix(.2, .38, far); m.ao *= mix(.45 + .55 * smoothstep(.5, .36, length(f)), .85, far);
    vec3 r = reflect(-v, n); m.glint = pow(sat(dot(r, normalize(vec3(sin(id.x * 1.7 + uBeat * .8), 1.2, 1. + cos(id.y))))), 90.) * (1. + 2. * uPulse); }
  if (k == 4) { m.sheen = 1.6; m.rough = .8; m.alb = A.rgb * (.75 + .5 * noise(q * 60.) * lod); }                            // velvet
  if (k == 5) { m.rough = C.x; float w = noise(vec3(q * vec2(16., 9.), 1.)) + .5 * noise(vec3(q * 34., 4.)); n = bump(n, p, w * .0022, 1.); }        // leather and latex
  if (k == 6) { // mirror work: stitched rounds with a little looking-glass in each
    vec2 f = cell(q, B.w, id); float r = length(f), w = px * B.w; float glass = smoothstep(w, -w, r - .17), rim = smoothstep(w, -w, abs(r - .22) - .035), pet = smoothstep(w, -w, abs(r - .33 - .035 * cos(atan(f.y, f.x) * 10.)) - .014);
    vec3 c2 = h21(id) < .33 ? B.rgb : h21(id) < .66 ? vec3(.9, .55, .06) : vec3(.05, .42, .38); m.alb = mix(m.alb, c2, max(rim, pet * .8)); vec3 u = normalize(cross(n, vec3(0., 1., .02))), g = normalize(n + (u * (h21(id + 3.) - .5) + cross(n, u) * (h21(id + 5.) - .5)) * .5);
    n = mix(n, g, glass); m.alb = mix(m.alb, vec3(.95), glass); m.metal = max(m.metal, glass); m.rough = mix(m.rough, .06, glass); thread = rim * .2; vec3 r2 = reflect(-v, n); m.glint = glass * pow(sat(r2.y * .5 + r2.z * .8), 40.) * .7; }
  if (k == 9) { // a corset: satin panels, boned seams, a steel busk in front and lacing behind
    float a = q.x / .15, w = px, hp = abs(a) / PI; m.aniso = .5; m.T = normalize(vec3(0., 1., 0.) - n * n.y + 1e-5); m.alb = mix(A.rgb, B.rgb, .35 * pow(1. - nv, 1.5)); float s = q.x / .034 + .5, c = abs(fract(s) - .5) * .034, rib = smoothstep(.0052, .0035, c), st = smoothstep(.0009 + w, .0004, abs(c - .0058)) * step(.4, fract(q.y * 260.)) * lod; m.alb = mix(m.alb, B.rgb, st * .8);
    float h = rib * .0016 + .0008 * noise(vec2(q.x * 60., q.y * 24.)); float busk = smoothstep(.0105, .009, abs(q.x)); h += busk * .0014; vec2 k2 = vec2(q.x, (fract(q.y / .036) - .5) * .036); float clasp = smoothstep(w, -w, max(abs(k2.x) - .0085, abs(k2.y) - .0032)); m.alb = mix(m.alb, vec3(.9, .88, .84), clasp); m.metal = clasp; m.rough = mix(m.rough, .2, clasp); h += clasp * .002;
    float bx = (1. - hp) * PI * .15; if (bx < .03) { float y = fract(q.y / .03), l = min(abs(bx / .022 - y), abs(bx / .022 - 1. + y)); float lace = smoothstep(.12, .06, l) * step(bx, .024), eye = smoothstep(w, -w, length(vec2(bx - .024, (fract(q.y / .03 + .5) - .5) * .03)) - .0036); m.alb = mix(m.alb * .35, B.rgb, lace); m.alb = mix(m.alb, vec3(.8, .75, .6), eye); m.metal = max(m.metal, eye); h += lace * .002; }
    n = bump(n, p, h, 1.); m.ao *= 1. - .3 * smoothstep(.0045, .0062, c) * smoothstep(.0085, .0062, c); }
  if (k == 10) { // stones set close on net, each its own little mirror
    vec2 f = cell(q, B.w * 7., id); float r = length(f), w = px * B.w * 7., far = smoothstep(.5, 1.3, w), big = .2 + .16 * h21(id + 2.), g = mix(smoothstep(w, -w, r - big), .3, far); vec3 u = normalize(cross(n, vec3(0., 1., .02))); float an = floor(atan(f.y, f.x) / TAU * 6.) * TAU / 6. + h21(id) * 3.; vec3 fn = normalize(n + (u * cos(an) + cross(n, u) * sin(an)) * .45 * step(big * .45, r)); n = normalize(mix(n, fn, g * (1. - far)));
    m.alb = mix(m.alb, mix(vec3(.95), B.rgb * 1.4 + .05, .5), g); m.metal = g * .9; m.rough = mix(m.rough, .09 + .2 * far, g); vec3 r2 = reflect(-v, n); m.glint = g * pow(sat(dot(r2, normalize(vec3(sin(id.x * 2.1 + uBeat), 1.1, .9 + cos(id.y * 1.3))))), 60.) * (1.4 + 2.5 * uPulse); }
  gThread = 1.;
  if (k == 11) { // a lace corset: satin over the bust, boned lace at the waist, a scalloped edge
    float a = q.x / .15, w = px, solid = smoothstep(-.004, .004, gHigh + .012 * cos(q.x * 90.)), s = q.x / .036 + .5, c = abs(fract(s) - .5) * .036, rib = smoothstep(.0046, .0032, c), hem = smoothstep(.009, .007, e), th = lacework(q, px);
    gThread = max(max(solid, rib), max(hem * (.6 + .4 * th), th)); m.alb = mix(A.rgb * .8, B.rgb, max(rib * .25, hem * .3) + .5 * th * (1. - solid)); m.rough = mix(.6, C.x, max(solid, rib)); m.aniso = .4 * solid; m.T = normalize(vec3(0., 1., 0.) - n * n.y + 1e-5);
    float h = rib * .0013 + th * .0005 * (1. - solid); float clasp = smoothstep(w, -w, max(abs(q.x) - .0068, abs((fract(q.y / .032) - .5) * .032) - .0028)) * (1. - solid); m.alb = mix(m.alb, vec3(.9, .88, .84), clasp); m.metal = clasp; m.rough = mix(m.rough, .2, clasp); gThread = max(gThread, clasp); h += clasp * .0016; n = bump(n, p, h, 1.); }
  if (k == 12) { m.alb = mix(A.rgb, B.rgb, .6 * pow(1. - nv, 1.3)); m.metal = .75; m.rough = C.x; float cr = noise(vec3(q * vec2(22., 13.), 2.)) + .5 * noise(vec3(q * 47., 5.)); n = bump(n, p, cr * .0024, 1.); m.glint = .15 * pow(h21(floor(q * 900.)), 30.) * lod; } // liquid metal jersey
  if (k == 7) { float w = max(abs(fract(q.x * B.w) - .5), 0.); m.alb = mix(A.rgb, B.rgb, smoothstep(.24, .26, w)); }                                // stripes
  // the woven border: bands, a row of temples, dots
  float T = B.w > 0. ? uFab[s * 3 + 2].w * .07 : 0.; if (e < T && k != 3 && k != 5 && k < 10) { float t = e / T, w = px / T; vec2 r = vec2(q.x * 26., t); float band = smoothstep(w, -w, abs(t - .08) - .05) + smoothstep(w, -w, abs(t - .62) - .03), tri = smoothstep(w * 1.5, -w * 1.5, t - .66 - .3 * (1. - abs(fract(r.x) - .5) * 2.)) * step(.62, t), dots = smoothstep(.05, -.05, length(vec2((fract(r.x * 1.5) - .5) / 1.5 * 1.5, (t - .35) * 1.6)) - .22); thread = max(thread, max(max(band, tri), dots) * .95); m.alb = mix(m.alb, B.rgb * .8 + .02, step(t, .6) * .7); }
  vec3 zari = vec3(1., .66, .26); m.alb = mix(m.alb, zari, thread); m.metal = mix(m.metal, .95, thread); m.rough = mix(m.rough, .3, thread); m.aniso *= 1. - thread; n = bump(n, p, thread * .0012 * lod, 1.);
  if (thread > .3) m.glint += .25 * pow(h21(floor(q * 700.)), 24.) * lod;
  return m;
}`;

export const FS_PERSON = `
in vec3 vP, vN, vR; in vec4 vZ;
uniform int uKind; uniform sampler2D uTex, uPaint; uniform vec4 uTone, uMake, uHairC; // skin tone + sheen | lips, eyes, nails, beard | hair colour + gloss
uniform vec4 uStatue; // 0 flesh, 1 chrome, 2 gold, 3 black glass, 4 marble, 5 mother of pearl, 6 light under the skin | glow
uniform float uClipY; uniform vec4 uHose; uniform vec3 uLip; uniform float uMirror; uniform vec2 uFaceY; // where hair may begin
${CUT.replace('uniform vec4 uTop', 'uniform vec4 uTop')}
vec4 statue(vec3 v, vec3 n, float ao){
  int k = int(uStatue.x + .5); vec3 q = vR * 6., rn = vR; float vein = 0., nv = max(dot(n, v), 0.); vec3 r = reflect(-v, n), c;
  if (uKind == 0) { float g = lum(texture(uTex, vUV).rgb); n = bump(n, vP, g * .0025, 1.); r = reflect(-v, n); }
  if (k == 4) { vein = pow(1. - abs(fbm(vec3(q * .6)) * 2. - 1.), 9.) + .5 * pow(1. - abs(fbm(vec3(q * 1.7 + 4.)) * 2. - 1.), 12.); Mat m = Mat(mix(vec3(.72, .69, .66), vec3(.12, .11, .13), sat(vein)), .32, 0., .55, .1, ao, 0., vec3(0.), 0., vec3(0.)); float cr = smoothstep(.985, .999, 1. - abs(fbm(vec3(q * .9 + 9.)) * 2. - 1.)); m.glow = cyc(q.y * .05) * cr * (1.5 + 5. * uPulse) * (.3 + uEnergy); return vec4(shade(vP, n, v, m), 1.); }
  Mat m = Mat(k == 2 ? vec3(1., .6, .2) : k == 3 ? vec3(.012) : k == 5 ? vec3(.86, .84, .82) : vec3(.93, .94, .97), k == 3 ? .06 : k == 5 ? .22 : k == 2 ? .16 : .07, k == 3 || k == 5 ? 0. : 1., 0., 0., ao, 0., vec3(0.), 0., vec3(0.));
  if (k == 6) { float f = pow(1. - nv, 2.4), w = fbm(vec3(q * .7 + vec3(0., -uFlow * .5, 0.))), l = smoothstep(.03, .0, abs(fract(w * 7. - uBeat * .25) - .5) * .5); c = cyc(w + uPhrase) * (f * 2.2 + l * (1. + 2.5 * uPulse)) + env(r) * .16; return vec4(c * mix(.4, 1., ao), 1.); }
  c = shade(vP, n, v, m) * (k < 3 ? .55 : 1.) + (k == 3 || k == 5 ? env(r) * (.04 + .96 * pow(1. - nv, 5.)) * 1.4 : env(r) * m.alb * .75 * mix(.45, 1., ao));
  if (k == 5 || k == 1) c *= mix(vec3(1.), .55 + .9 * film(nv, .8 + .5 * fbm3(vec3(q * .4))), k == 5 ? .75 : .22);
  float run = exp(-pow((vR.y - fract(uBeat * .25) * 2.4) * 9., 2.)); c += cyc(vR.y * .4 + uPhrase) * run * uStatue.y * (.4 + uPulse); // a band of light climbing with the bar
  return vec4(c, 1.); }
vec4 scene_(){
  if (uMirror > -90. && vP.y < uMirror - .002 || vP.y < uClipY) discard;
  vec3 v = normalize(uEyeP - vP), n = normalize(vN); if (uKind > 1 && dot(n, v) < 0.) n = -n; float ao = vZ.w;
  if (uStatue.x > .5 && (uKind == 0 || uKind == 5 || uKind == 4)) { // the figure is stone or metal; what it wears is still cloth
    float a = uKind == 0 ? topCut(vR, vZ) : -1., b = uKind == 0 ? botCut(vR, vZ) : -1.; if (max(a, b) <= 0.) return statue(v, n, ao * (1. - .5 * smoothstep(-.02, 0., max(a, b))));
    vec2 q = vec2(atan(vR.x, vR.z) * .15, vR.y); float cr = noise(vec3(vR.xy * vec2(9., 26.), vR.z * 9.)); vec3 nn = bump(n, vP, cr * .006, .6); Mat f = fabric(a > 0. ? 0 : 1, q, length(fwidth(vR)), a > 0. ? a : b, vP, nn, ao); return vec4(shade(vP, nn, v, f), 1.); }
  if (uKind == 0) {
    vec3 t = texture(uTex, vUV).rgb; vec4 mk = texture(uPaint, vUV); t *= t; float g = lum(t);
    float dt = topCut(vR, vZ), db = botCut(vR, vZ), ds = shoeCut(vR, vZ), dg = gloveCut(vZ), e = max(max(dt, db), max(ds, dg)), w = fwidth(e) + 1e-5, k = smoothstep(-w, w, e);
    Mat m = Mat(t * uTone.rgb, .46, 0., 1., .12, ao, 0., vec3(0.), 0., vec3(0.));
    if (k < 1.) {
      n = bump(n, vP, g * .0035, 1.); vec3 pore = vec3(noise(vR * 900.), noise(vR * 900. + 7.), noise(vR * 900. + 13.)) - .5; n = normalize(n + pore * .1 * smoothstep(.004, .0008, length(fwidth(vR))));
      float head = smoothstep(1., 1.06, vZ.x) * step(vZ.y, -.05), brow = max(max(step(uFaceY.x, vR.y), step(.045, abs(vR.x))), step(vR.z, .075)), sc = mk.r * brow * head, lp = mk.r * (1. - brow) * head * uMake.x, jaw = step(.94, vZ.x) * step(vZ.y, -.05), bd = mk.b * jaw * uMake.w;
      m.alb = mix(m.alb, uHairC.rgb * 1.6 + m.alb * .04, sc * .93); m.rough = mix(m.rough, .6, sc);               // roots at the hairline
      float hs = noise(vec3(vR.x * 1300., vR.y * 420., vR.z * 1300.)) * .6 + noise(vR * 2300.) * .4, fine = smoothstep(.0016, .0004, length(fwidth(vR))); hs = mix(.5, hs, fine); float cov = smoothstep(hs - .34, hs + .3, bd * 1.15) * smoothstep(0., .25, bd);
      m.alb = mix(m.alb, uHairC.rgb * (.7 + .9 * hs) + m.alb * .1, cov * .93); m.rough = mix(m.rough, .62, cov); m.ao *= 1. - .25 * cov * (1. - hs); // beard
      m.alb = mix(m.alb, uLip, lp); m.rough = mix(m.rough, .24, lp); mk.b *= 1. - jaw;                            // lips
      m.alb = mix(m.alb, m.alb * vec3(.42, .24, .24), mk.g * .75 * uMake.y); m.alb = mix(m.alb, vec3(.012, .008, .01), smoothstep(.8, .99, mk.g) * uMake.y); m.alb = mix(m.alb, vec3(.5, .015, .03), mk.b * uMake.z); // kohl, and red on fingertips and soles
      m.rough = mix(m.rough, .3, uTone.w * .6); m.sheen += uTone.w * .15; m.ao *= mix(1., smoothstep(-.03, -.001, -abs(min(e, 0.)) * -1. * -1.), 0.);
      { float mk_ = maskCut(vR, vZ), wm = fwidth(mk_) + 1e-5, on = smoothstep(-wm, wm, mk_); if (on > 0.) { // gilt scrolls on black lacquer
        vec2 q = vec2(abs(vR.x), vR.y - uMask.y) * 95.; float a = fbm(vec3(q * .45, 3.)) * 6., sc = abs(sin(q.x * 1.3 + sin(q.y * 1.1 + a) * 1.6)), gilt = max(smoothstep(.24, .1, sc), smoothstep(.0028, .0016, abs(mk_ - .0022))), dot_ = smoothstep(.34, .2, length(fract(q * .55) - .5)) * step(.7, h21(floor(q * .55))); gilt = max(gilt, dot_); Mat g_ = Mat(mix(vec3(.012, .01, .014), vec3(1., .5, .12), gilt), mix(.22, .36, gilt), gilt, 0., .1, 1., 0., vec3(0.), 0., vec3(0.)); vec3 nm = bump(n, vP, gilt * .0012, 1.); if (on > .5) return vec4(shade(vP, nm, v, g_), 1.); } else m.ao *= 1. - .4 * smoothstep(-.005, 0., mk_); }
      if (uHose.x > .5 && vZ.y < -.05) { // fishnet, or a fine stocking that darkens where the leg turns away
        float dh = (vZ.z - uHose.y) * uBody.z, wh = fwidth(dh) + 1e-5, on = smoothstep(-wh, wh, dh), px = length(fwidth(vR)); vec2 q = vec2(atan(vR.z - .02, abs(vR.x) - .12) * .062, vR.y);
        if (uHose.x < 1.5) { vec2 k = vec2(q.x * 1.35 + q.y, q.x * 1.35 - q.y) * 62.; vec2 f = abs(fract(k) - .5), fw = fwidth(k); float net = max(smoothstep(.41 - fw.x, .44 + fw.x, f.x), smoothstep(.41 - fw.y, .44 + fw.y, f.y)); net = mix(net, .26, smoothstep(.25, .8, max(fw.x, fw.y))); m.alb = mix(m.alb, vec3(.012), net * on * .95); m.sss *= 1. - net * on; }
        else { float f = pow(1. - max(dot(n, v), 0.), 1.4); m.alb = mix(m.alb, m.alb * .16 + vec3(.004, .004, .005), on * (.62 + .36 * f)); m.rough = mix(m.rough, .4, on); m.sheen += .5 * on; m.sss *= 1. - .7 * on; float band = on * smoothstep(.05, .046, dh), lace = .55 + .45 * smoothstep(.1, .3, abs(sin(q.x * 330.) * sin(vR.y * 330.))); m.alb = mix(m.alb, vec3(.01), band * lace); m.sss *= 1. - band; }
        m.ao *= 1. - .35 * smoothstep(-.012, 0., dh) * step(dh, 0.); }
      m.ao *= 1. - .55 * smoothstep(-.014, 0., e) * step(e, 0.);                                                  // the garment presses its shadow into the skin
    }
    if (k > 0.) { bool top = dt >= 0. && (dt >= db || db < 0.) || db < 0.; if (dt > 0.) top = true; float ed = top ? dt : db; vec2 q = vUV * vec2(1.6, 1.6); if (vZ.z > .02 && !top) q = vec2(atan(vR.z, abs(vR.x) - .1) * .09, vR.y); else q = vec2(atan(vR.x, vR.z) * .15, vR.y);
      vec3 nn = n; float cr = noise(vec3(vR.xy * vec2(9., 26.), vR.z * 9.)) + .5 * noise(vec3(vR.xy * vec2(24., 60.), vR.z * 20.)); nn = bump(nn, vP, cr * .0045, .6); gHigh = (vZ.x - .615) * uBody.x; if (dg > 0.) { q = vec2(vUV.x * 1.2, vZ.y * uBody.y); ed = 9.; } Mat f = fabric(ds > 0. ? 3 : dg > 0. ? int(uMore.z + .5) : top ? 0 : 1, q, length(fwidth(vR)), ds > 0. ? 9. : ed, vP, nn, ao); k *= gThread;
      n = normalize(mix(n, nn, k)); m = Mat(mix(m.alb, f.alb, k), mix(m.rough, f.rough, k), mix(m.metal, f.metal, k), m.sss * (1. - k), mix(m.sheen, f.sheen, k), m.ao, f.glint * k, f.T, k > .5 ? f.aniso : 0., f.glow); }
    return vec4(shade(vP, n, v, m), 1.);
  }
  if (uKind == 1) { // eyes: a wet lens over a painted iris
    vec4 tx = texture(uTex, vUV); if (tx.a < .5) discard; if (dot(n, v) < 0.) n = -n; vec3 t = tx.rgb; t *= t; if (uStatue.x > .5) { float ir = smoothstep(.42, .2, lum(t)); vec3 g = uStatue.x > 3.5 && uStatue.x < 4.5 ? vec3(.6) : cyc(uPhrase + .3) * ir * (2. + 6. * uPulse) + .02; return vec4(shade(vP, n, v, Mat(vec3(.02), .06, 0., 0., 0., .6, 0., vec3(0.), 0., g * uStatue.z)), 1.); } Mat m = Mat(t * .5, .1, 0., .35, 0., .62, 0., vec3(0.), 0., vec3(0.)); vec3 c = shade(vP, n, v, m); vec3 r = reflect(-v, n); c += uKeyC * .5 * smoothstep(.965, .985, dot(r, normalize(uKeyP - vP))); return vec4(c, 1.);
  }
  vec4 t = texture(uTex, vUV); float a = t.a;
  if (uKind == 3) { a = smoothstep(.12, .6, a); if (a < .02) discard; Mat m = Mat(uHairC.rgb * .5, .6, 0., 0., 0., 1., 0., vec3(0.), 0., vec3(0.)); return vec4(shade(vP, n, v, m), a); }
  if (uKind == 4) { vec3 b = t.rgb * t.rgb; Mat m = Mat(mix(b, uHairC.rgb * (.3 + 1.4 * lum(b)), .85), uHairC.w, 0., 0., .1, 1., 0., vec3(0.), 0., vec3(0.)); return vec4(shade(vP, n, v, m), 1.); }
  if (uKind == 5) { // tailored cloth: the photographed weave, folds from its relief, dyed
    vec3 b = t.rgb * t.rgb, r = texture(uPaint, vUV).rgb; if (dot(r, r) > .1) { vec3 T = along(vP, vUV, n), B = cross(n, T); vec3 q = r * 2. - 1.; n = normalize(n * max(q.z, .2) + (B * q.x - T * q.y) * 1.1); }
    else { float cr = noise(vec3(vR.xy * vec2(12., 30.), vR.z * 10.)); n = bump(n, vP, cr * .006 + lum(b) * .002, .7); }
    float l = lum(b); Mat m = Mat(mix(b, uHairC.rgb * (.35 + .65 * min(l * uHairC.w, 2.)), step(0., uHairC.w) * (1. - smoothstep(.45, .7, l))), .62, 0., 0., .5, ao, 0., vec3(0.), 0., vec3(0.)); return vec4(shade(vP, n, v, m), 1.); }
  // hair: two shifted highlights along the strand, light leaking through the tips
  float w = fwidth(a); a = sat((a - .42) / max(w, .24) + .5); if (a < .03) discard;
  if (uStatue.x > .5) { float l = lum(t.rgb); vec3 nn = normalize(n + normalize(vZ.xyz + 1e-6) * (l - .35) * .9); return vec4(statue(v, nn, ao * ao).rgb * (.35 + l), a); }
  float l = lum(t.rgb * t.rgb); vec3 T = normalize(vZ.xyz - n * dot(n, vZ.xyz) + 1e-6); T = normalize(T + n * (l * 1.6 - .28)); vec3 b = uHairC.rgb * (.3 + 2.4 * l) , c = vec3(0.); float occ = ao * ao, sh = lit(vP, n);
  for (int i = 0; i < 3; i++) { vec3 L = i == 0 ? uKeyP - vP : i == 1 ? vec3(-.86, .42, -.62) : vec3(.86, .3, -.66), K = i == 0 ? uKeyC * uLamp.x / (uLamp.x + dot(L, L) * .5) * sh : i == 1 ? uRimA : uRimB; L = normalize(L); vec3 h = normalize(L + v);
    float tl = dot(T, L), dh = sqrt(max(0., 1. - tl * tl)), t1 = dot(normalize(T + n * .12), h), t2 = dot(normalize(T - n * .16), h); float s1 = pow(max(0., 1. - t1 * t1), 90. * uHairC.w), s2 = pow(max(0., 1. - t2 * t2), 18. * uHairC.w), wr = sat(dot(n, L) * .6 + .4);
    c += K * (b * dh * wr * .8 + vec3(s1) * .14 * wr + b * s2 * 1.5 * wr + b * pow(sat(dot(-v, L)), 6.) * 1.4) * mix(.35, 1., occ); }
  c += b * uFillC * uLamp.y * occ + room(reflect(-v, n), .3) * .03 * occ; return vec4(c, a);
}`;

export const FS_HAIR = `
in vec3 vP, vN, vR; in vec4 vZ; uniform vec4 uHairC, uTint; uniform float uMirror; uniform vec4 uStatue;
vec4 scene_(){
  if (uMirror > -90. && vP.y < uMirror - .002) discard;
  float s = vR.x, r = vR.y, a = vR.z * (1. - smoothstep(.55, 1., abs(vUV.x)) * .7); if (a < h31(vec3(gl_FragCoord.xy, r * 91.)) * .96) discard; vec3 v = normalize(uEyeP - vP), T = normalize(vZ.xyz), O = normalize(vN), n = normalize(v - T * dot(v, T)); n = normalize(n + O * .9 + cross(T, n) * vUV.x * .5);
  // locks lie in front of locks: the ones underneath and the parts near the scalp see less light
  float deep = fract(r * 7.13 + vZ.w * 3.), occ = mix(.3, 1., smoothstep(.0, .4, deep)) * mix(.55, 1., smoothstep(.0, .22, s)) * mix(.7, 1., sat(dot(O, v) + .55)), sh = lit(vP + O * .004, O);
  vec3 b = mix(uHairC.rgb, uTint.rgb, uTint.w * smoothstep(.3, .95, s)) * (.65 + .9 * fract(r * 13.7) + .5 * vZ.w), c = vec3(0.); T = normalize(T + O * (fract(r * 31.) - .5) * .22);
  for (int i = 0; i < 3; i++) { vec3 L = i == 0 ? uKeyP - vP : i == 1 ? vec3(-.86, .42, -.62) : vec3(.86, .3, -.66), K = i == 0 ? uKeyC * uLamp.x / (uLamp.x + dot(L, L) * .5) * sh : i == 1 ? uRimA : uRimB; L = normalize(L); vec3 h = normalize(L + v);
    float tl = dot(T, L), dh = sqrt(max(0., 1. - tl * tl)), t1 = dot(normalize(T + O * .1), h), t2 = dot(normalize(T - O * .14), h), s1 = pow(max(0., 1. - t1 * t1), 110. * uHairC.w), s2 = pow(max(0., 1. - t2 * t2), 22. * uHairC.w), wr = sat(dot(O, L) * .55 + .45);
    c += K * (b * dh * wr * .75 + vec3(s1) * .2 * wr + b * s2 * 1.9 * wr + b * pow(sat(dot(-v, L)), 5.) * 1.8 * (.4 + s)) * occ; }
  c += b * uFillC * uLamp.y * occ + room(reflect(-v, n), .3) * .035 * occ; return vec4(c, 1.);
}`;

export const FS_CLOTH = `
in vec3 vP, vN, vR; in vec4 vZ;
uniform vec4 uSkirt; // fabric slot, transparency, hem trim strength, waist-to-hem darkening
uniform vec2 uClothSize; uniform float uMirror;
vec4 scene_(){
  if (uMirror > -90. && vP.y < uMirror - .002) discard;
  vec3 v = normalize(uEyeP - vP), n = normalize(vN); bool back = dot(n, v) < 0.; if (back) n = -n;
  if (uSkirt.w > 0. && vZ.y > .05) { float k = vZ.x * uSkirt.w, id = floor(k); if (abs(fract(k) - .5) > .27 || vZ.y > .86 + .14 * h11(id)) discard; } // cut into fringe
  float hem = (1. - vZ.y) * uClothSize.y, side = min(vZ.x, 1. - vZ.x) * uClothSize.x, e = uSkirt.z > 0. ? min(hem, uSkirt.z > 1.5 ? side : 9.) : 9.;
  Mat m = fabric(int(uSkirt.x), vUV, length(fwidth(vUV)), e, vP, n, mix(.55, 1., smoothstep(0., .5, vZ.y)) * mix(1., .55, float(back)) * mix(1., .75, smoothstep(.9, .4, vR.z)));
  float a = 1.;
  if (uSkirt.y > 0.) { float f = abs(dot(n, v)); a = 1. - uSkirt.y * mix(.25, 1., f) * (1. - m.metal); a = max(a, .16); a = step(h31(vec3(gl_FragCoord.xy, floor(uTime * 0.))), a) * .001 + a; }
  vec3 c = shade(vP, n, v, m);
  if (m.metal < .5) { vec3 L = normalize(uKeyP - vP); c += m.alb * uKeyC * sat(dot(-n, L)) * lit(vP, -n) * (.12 + .5 * uSkirt.y) + m.alb * (uRimA * sat(dot(-n, normalize(vec3(-.86, .42, -.62)))) + uRimB * sat(dot(-n, normalize(vec3(.86, .3, -.66))))) * (.18 + .7 * uSkirt.y); } // light through the weave
  return vec4(c, a);
}`;

export const FS_GEM = `
in vec3 vP, vN, vR; in vec4 vZ; uniform float uMirror; uniform vec4 uHairC;
vec4 scene_(){
  if (uMirror > -90. && vP.y < uMirror - .002) discard;
  vec3 v = normalize(uEyeP - vP), n = normalize(vN); if (dot(n, v) < 0.) n = -n; int k = int(vZ.x + .5);
  Mat m = Mat(vec3(1., .56, .17), .27, 1., 0., 0., 1., 0., vec3(0.), 0., vec3(0.));                         // gold
  if (k == 1) { m.alb = vec3(.62, .012, .03); m.metal = .55; m.rough = .1; }                                // ruby
  else if (k == 2) { m.alb = vec3(.9, .86, .8); m.metal = 0.; m.rough = .22; m.sheen = .4; }                // pearl and jasmine
  else if (k == 3) { m.alb = vec3(.92, .93, .96); m.rough = .12; }                                          // silver
  else if (k == 4) { m.alb = vec3(.01, .3, .16); m.metal = .55; m.rough = .1; }                             // emerald
  else if (k == 5) { m.alb = vec3(.85, .3, .02); m.metal = 0.; m.rough = .7; m.sheen = .5; }                // marigold
  else if (k == 6) { m.alb = vec3(.95, .9, .78); m.metal = 0.; m.rough = .8; m.sheen = .7; }                // jasmine
  else if (k == 7) { m.alb = vec3(.02); m.metal = 0.; m.rough = .25; }                                      // black lacquer
  else if (k == 8) { m.alb = uHairC.rgb * (1. + .8 * noise(vR * vec3(9., 2., 9.) * 3.)); m.metal = 0.; m.rough = .34; m.sheen = .3; m.T = normalize(cross(n, vec3(1., 0., .02))); m.aniso = .7; m.ao = .75; } // a braid
  else if (k == 9) { vec2 q = vec2(atan(vR.x, vR.z) * .12, vR.y); m = fabric(2, q, length(fwidth(vR)), 9., vP, n, .55 + .45 * smoothstep(-.02, .06, vR.y)); m.aniso = 0.; } // a turban
  else if (k == 10) { m.alb = vec3(.42, .006, .02); m.metal = 0.; m.rough = .55; m.sheen = .9; }
  else if (k == 11) { m.alb = vec3(.9, .92, .96); m.rough = .13; vec3 r = reflect(-v, n); r.y *= .2; r = normalize(r); return vec4(shade(vP, n, v, m) * .5 + room(r, .12) * 1.5 + uPal[4] * .5 * smoothstep(.25, .0, abs(r.x + .35)) * sat(r.z), 1.); } // polished chrome
  else if (k == 12 || k == 13) { m.alb = k == 12 ? uFab[6].rgb : uFab[7].rgb; float tip = sat(abs(vR.x) * 4.5); m.alb *= .55 + .6 * tip; m.metal = 0.; m.rough = .85; m.sss = .9; m.sheen = 1.1; m.ao = .45 + .55 * tip; } // ostrich
  else if (k == 14 || k == 15) { float nv = sat(dot(n, v)), h = sat((vR.y + .4) / 1.9), nz = noise(vec3(vP.xz * 26., vP.y * 16. - uTime * 7.)); if (h * .95 + (1. - nv) * .85 > .78 + nz * .75) discard; float hot = sat(nv * 1.25 - h * .75); vec3 c = mix(vec3(1.7, .26, .02), mix(vec3(3.2, 1.05, .16), vec3(4.6, 2.9, 1.1), hot), sat(hot * 1.6)); if (k == 15) c = mix(c, vec3(1.3, .16, .015), sat(vZ.y)) * (1.05 - .75 * vZ.y); return vec4(c * (.8 + .5 * uPulse), 1.); }
  else if (k == 16) { m.alb = vec3(.055, .02, .009) * (.7 + .6 * noise(vR * vec3(6., 40., 6.))); m.metal = 0.; m.rough = .2; m.sheen = .1; } // bentwood
  else if (k == 17) return vec4(mix(cyc(uPhrase + vR.x * .12 + uTime * .05), uPal[4], .35) * (1.5 + 2.6 * uPulse), 1.); // a tube of light
  vec3 r = reflect(-v, n); m.glint = (k == 2 || k > 4 ? 0. : 1.) * pow(sat(dot(r, normalize(vec3(sin(vP.x * 90. + uBeat), 1.1, 1.)))), 120.) * (.6 + uPulse);
  return vec4(shade(vP, n, v, m), 1.);
}`;

export const FS_AIR = `
in vec3 vP, vN, vR; in vec4 vZ; uniform float uMirror;
vec4 scene_(){
  if (uMirror > -90. && vP.y < uMirror - .002) discard; vec3 v = normalize(uEyeP - vP), n = normalize(vN); if (dot(n, v) < 0.) n = -n; int k = int(vZ.x + .5);
  if (k == 4) return vec4(mix(vec3(3.2, .9, .12), vec3(1.6, .25, .03), vZ.y) * (.6 + uPulse), 1.);
  Mat m = Mat(vec3(.4, .008, .03), .55, 0., .3, .8, 1., 0., vec3(0.), 0., vec3(0.)); if (k == 1) { m.alb = vec3(1., .56, .17); m.rough = .25; m.metal = 1.; m.sss = 0.; } else if (k == 2) m.alb = mix(vec3(.85, .3, .01), vec3(.75, .12, .005), vZ.y); else if (k == 3) { m.alb = cyc(vZ.y * 1.3) * .8 + .04; m.rough = .35; m.sss = 0.; }
  m.glint = k == 1 || k == 3 ? pow(sat(dot(reflect(-v, n), normalize(vec3(.2, .9, .6)))), 40.) * .8 : 0.; return vec4(shade(vP, n, v, m), 1.);
}`;

/** HDR edges alias even with multisampling, so colours are squeezed before the resolve. */
export const OUT = `
void main(){ vec4 c = scene_(); c.rgb = min(max(c.rgb, 0.), vec3(40.)); if (any(isnan(c))) c = vec4(0., 0., 0., 1.); outColor = vec4(c.rgb / (1. + max(c.r, max(c.g, c.b))), c.a); }`;

export const FS_DEPTH = `#version 300 es
precision highp float; precision highp int; in vec2 vUV; in vec3 vP, vN, vR; in vec4 vZ; uniform int uKind; uniform sampler2D uTex; uniform vec4 uSkirt; out vec4 o;
void main(){ if ((uKind == 2 || uKind == 3) && texture(uTex, vUV).a < .4) discard; if (uSkirt.y > .5 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.) < 1.) discard; o = vec4(1.); }`;
export const FS_RESOLVE = `#version 300 es
precision highp float; in vec2 vUV; out vec4 o; uniform sampler2D uS; uniform vec2 uUse;
void main(){ vec4 c = textureLod(uS, vUV * uUse, 0.); float k = 1. - c.a; if (k < .002) discard; vec3 q = c.rgb / k; q /= max(1. - max(q.r, max(q.g, q.b)), .02); o = vec4(q * k, c.a); }`;
