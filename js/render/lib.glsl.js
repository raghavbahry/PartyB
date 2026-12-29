// Shared GLSL. Every scene gets the same view of the room, the music and the palette.

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec2 vUV;
out vec4 outColor;
#define TAU 6.28318530718
#define PI 3.14159265359
#define sat(x) clamp(x, 0., 1.)

// --- the wall being drawn ----------------------------------------------------
uniform vec2 uRes;
uniform vec3 uO, uU, uV, uN, uEye;       // wall origin, edges, normal; audience eye
uniform vec2 uFO, uFU, uFV, uSize;       // the same wall on the unfolded sheet
uniform mat3 uCam; uniform vec3 uCamT;   // camera move applied to the virtual world
uniform int uPolyN; uniform vec2 uPoly[14];
uniform float uSurf;
uniform vec4 uCut[6]; uniform vec2 uCutK[6]; uniform int uCutN; // parts left dark: centre, half size | round

// --- the music -----------------------------------------------------------------
uniform float uTime, uFlow, uBeat, uBar, uPhrase;
uniform float uKick, uSnare, uHat, uPulse;
uniform vec4 uBand;                      // sub, low, mid, high (0..1)
uniform float uAir, uEnergy, uTension;
uniform float uDrop, uDropAmt;           // seconds since the drop, how big it was
uniform float uLead, uLeadAmt, uNoise;
uniform vec4 uKicks;                     // seconds since the last four kicks
uniform sampler2D uSpec;                 // x: frequency, y: history

// --- the look --------------------------------------------------------------------
uniform float uSeed, uQ; uniform vec2 uJit; // sub-pixel shift, a different one every frame
uniform float uG[16];                    // this variation's genes
uniform vec3 uPal[5];                    // key, accent, second, deep, hot (linear)

vec2 UV, P;                              // wall 0..1 (y down), sheet position (y up)
vec3 WP, RO, RD, RDL;                    // point on the wall, world ray, wall-local ray

mat2 rot(float a){ float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
uint pcg(uint v){ uint s = v * 747796405u + 2891336453u; uint w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u; return (w >> 22u) ^ w; }
float h11(float p){ return float(pcg(floatBitsToUint(p + uSeed * 17.13))) / 4294967295.; }
float h21(vec2 p){ uvec2 q = uvec2(ivec2(floor(p)) + 32768); return float(pcg(q.x + pcg(q.y + uint(uSeed * 977.)))) / 4294967295.; }
vec2 h22(vec2 p){ uvec2 q = uvec2(ivec2(floor(p)) + 32768); uint a = pcg(q.x + pcg(q.y + uint(uSeed * 977.))); return vec2(a, pcg(a)) / 4294967295.; }
float h31(vec3 p){ uvec3 q = uvec3(ivec3(floor(p)) + 32768); return float(pcg(q.x + pcg(q.y + pcg(q.z)))) / 4294967295.; }

uniform sampler2D uNoiseTex;              // one fetch per 3D noise sample
float noise(vec3 p){
  vec3 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  vec2 rg = textureLod(uNoiseTex, (i.xy + vec2(37., 17.) * i.z + f.xy + .5) / 256., 0.).rg;
  return mix(rg.x, rg.y, f.z);
}
float noise(vec2 p){
  vec2 i = floor(p), f = p - i; f = f * f * (3. - 2. * f);
  return mix(mix(h21(i), h21(i + vec2(1,0)), f.x), mix(h21(i + vec2(0,1)), h21(i + vec2(1,1)), f.x), f.y);
}
const mat3 M3 = mat3(0., .8, .6, -.8, .36, -.48, -.6, -.48, .64);
float fbm(vec3 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * noise(p); p = M3 * p * 2.02 + 3.1; a *= .5; } return s; }
float fbm3(vec3 p){ float a = .55, s = 0.; for (int i = 0; i < 3; i++){ s += a * noise(p); p = M3 * p * 2.03 + 1.7; a *= .5; } return s; }
float fbm(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < 5; i++){ s += a * noise(p); p = rot(.6) * p * 2.03 + 7.7; a *= .5; } return s; }

float smin(float a, float b, float k){ float h = max(k - abs(a - b), 0.) / k; return min(a, b) - h * h * k * .25; }
float smax(float a, float b, float k){ return -smin(-a, -b, k); }
float sdBox(vec3 p, vec3 b){ vec3 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, max(q.y, q.z)), 0.); }
float sdBox(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
float sdCaps(vec3 p, vec3 a, vec3 b, float r){ vec3 pa = p - a, ba = b - a; return length(pa - ba * sat(dot(pa, ba) / dot(ba, ba))) - r; }
float sdSeg(vec2 p, vec2 a, vec2 b){ vec2 pa = p - a, ba = b - a; return length(pa - ba * sat(dot(pa, ba) / dot(ba, ba))); }
float sdTorus(vec3 p, vec2 t){ return length(vec2(length(p.xy) - t.x, p.z)) - t.y; }
float sdEll(vec3 p, vec3 r){ float k0 = length(p / r), k1 = length(p / (r * r)); return k0 * (k0 - 1.) / max(k1, 1e-4); }

/** Smooth cyclic run through the three lead colours. */
vec3 cyc(float t){
  t = fract(t) * 3.; float f = fract(t); f = f * f * (3. - 2. * f);
  return t < 1. ? mix(uPal[0], uPal[1], f) : t < 2. ? mix(uPal[1], uPal[2], f) : mix(uPal[2], uPal[0], f);
}
/** Black, deep, key, accent, hot: for anything that behaves like heat or light. */
vec3 ramp(float t){
  t = clamp(t, 0., 1.6);
  vec3 c = mix(vec3(0), uPal[3], smoothstep(0., .25, t));
  c = mix(c, uPal[0], smoothstep(.18, .5, t));
  c = mix(c, uPal[1] * 1.3, smoothstep(.45, .78, t));
  return mix(c, uPal[4] * 1.8, smoothstep(.75, 1.15, t));
}
float lum(vec3 c){ return dot(c, vec3(.2126, .7152, .0722)); }
float spec(float x){ return textureLod(uSpec, vec2(x, .5 / 64.), 0.).r; }
float specAt(float x, float ago){ return textureLod(uSpec, vec2(x, (ago * 63. + .5) / 64.), 0.).r; }
/** Expanding rings launched by the last four kicks. d in stage units. */
float shock(float d, float speed, float width){
  vec4 r = abs(vec4(d) - uKicks * speed);
  vec4 e = exp(-r * r / (width * width)) * exp(-uKicks * 1.7) * step(vec4(0.), uKicks);
  return e.x + e.y + e.z + e.w;
}

/** The imaginary studio every reflective thing lives in. */
vec3 env(vec3 d){
  float az = atan(d.x, d.z) / TAU;
  vec3 c = uPal[3] * (.05 + .1 * sat(d.y * .5 + .5));
  float s1 = smoothstep(.13, .05, abs(fract(az * 3. + uFlow * .013) - .5)) * smoothstep(-.75, -.2, d.y) * smoothstep(.95, .5, d.y);
  float s2 = smoothstep(.05, .015, abs(fract(az * 5. - uFlow * .021 + .3) - .5)) * smoothstep(.9, .2, abs(d.y));
  c += uPal[0] * s1 * (1.5 + 1.8 * uPulse);
  c += uPal[4] * s2 * 2.6;
  c += mix(uPal[1], uPal[4], .35) * smoothstep(.78, .93, d.y) * 3.;
  c += uPal[1] * exp(-abs(d.y + .06) * 26.) * (.8 + 2.4 * uKick);
  c += uPal[2] * smoothstep(-.45, -1., d.y) * .3;
  return c;
}
/** Oil-on-metal colour shift with viewing angle. */
vec3 film(float cosT, float thick){
  vec3 ph = thick * (1.2 + .8 * cosT) * vec3(1., 1.24, 1.55) * TAU;
  return .5 + .5 * cos(ph);
}
float ggx(vec3 n, vec3 h, float a){ float d = sat(dot(n, h)); float q = d * d * (a * a - 1.) + 1.; return a * a / (PI * q * q); }

/** How deep a point is inside a blacked-out part, in stage units. Negative in the light. */
float cutDist(vec2 uv){
  float d = -1e3; for (int i = 0; i < uCutN; i++) { vec2 q = abs(uv * uSize - uCut[i].xy), h = uCut[i].zw; float e; if (uCutK[i].x > .5) { float k0 = length(q / h), k1 = length(q / (h * h)); e = k0 < 1e-4 ? -min(h.x, h.y) : k0 * (k0 - 1.) / k1; } else { vec2 b = q - h; e = length(max(b, 0.)) + min(max(b.x, b.y), 0.); } d = max(d, -e); }
  return d; }
float outline_(){
  vec2 p = UV * uSize;
  if (uPolyN == 0) { vec2 c = (UV - .5) * 2.; float k = length(c); return (k - 1.) * min(uSize.x, uSize.y) * .5; }
  float d = 1e9, s = 1.;
  for (int i = 0, j = uPolyN - 1; i < uPolyN; j = i, i++){
    vec2 a = uPoly[i] * uSize, b = uPoly[j] * uSize, e = b - a, w = p - a;
    vec2 q = w - e * sat(dot(w, e) / dot(e, e));
    d = min(d, dot(q, q));
    bvec3 c = bvec3(p.y >= a.y, p.y < b.y, e.x * w.y > e.y * w.x);
    if (all(c) || all(not(c))) s = -s;
  }
  return s * sqrt(d);
}
/** Distance to the edge of the light on this wall in stage units, negative inside. Blacked-out parts count as edges. */
float edgeDist(){ return max(outline_(), cutDist(UV)); }

void setupView(){
  UV = vUV + uJit;
  WP = uO + uU * UV.x + uV * UV.y;
  P = uFO + uFU * UV.x + uFV * UV.y;
  vec3 rd = normalize(WP - uEye);
  RDL = vec3(dot(rd, normalize(uU)), -dot(rd, normalize(uV)), dot(rd, uN));
  const vec3 piv = vec3(0., 0., -.6);
  RO = uCam * (uEye - piv) + piv + uCamT;
  RD = uCam * rd;
}
`;

/** Sphere-tracing helpers. The scene defines `float map(vec3 p)` before this. */
export const RAY = `
float march(vec3 ro, vec3 rd, float t, float tmax, int steps, float eps){
  int n = int(float(steps) * uQ);
  for (int i = 0; i < n; i++){
    float d = map(ro + rd * t);
    if (d < eps * (1. + t * .3)) return t;
    t += d; if (t > tmax) break;
  }
  return -1.;
}
vec3 normalAt(vec3 p, float e){
  vec3 n = vec3(0);
  for (int i = min(int(uTime), 0); i < 4; i++){ vec3 k = .5773 * (2. * vec3((((i + 3) >> 1) & 1), ((i >> 1) & 1), (i & 1)) - 1.); n += k * map(p + k * e); }
  return normalize(n);
}
float ao(vec3 p, vec3 n, float s){
  float o = 0., w = 1.;
  for (int i = 1; i <= 4; i++){ float h = s * float(i); o += (h - map(p + n * h)) * w; w *= .62; }
  return sat(1. - o * .9 / s * .35);
}
float shadow(vec3 ro, vec3 rd, float t, float tmax, float k){
  float r = 1.;
  for (int i = 0; i < 22; i++){ float d = map(ro + rd * t); r = min(r, k * d / t); t += clamp(d, .015, .25); if (r < .004 || t > tmax) break; }
  r = sat(r); return r * r * (3. - 2. * r);
}
`;

export const MAIN = `
void main(){ setupView(); vec3 c = scene(); outColor = vec4(min(max(c, 0.), vec3(60.)), 1.); if (any(isnan(c)) || any(isinf(c))) outColor = vec4(0., 0., 0., 1.); }`;
