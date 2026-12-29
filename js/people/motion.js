// Real dancers' movement, bent to the beat. Every take carries its own beat grid, so the
// foot that hit the floor in the studio hits it on your kick, at any tempo.

import { clamp, lerp, rng } from '../core/math.js';
import { Q, V } from './rig.js';

const decoded = new Map(), CH = 73;

/** Undo the packing: second differences, one channel after another, low bytes before high. */
export function clip(moves, name) {
  let c = decoded.get(name); if (c) return c;
  const m = moves.clips[name], n = m.n, b = new Uint8Array(moves.buffer, moves.at + m.at, n * CH * 2), d = new Float32Array(n * CH);
  for (let k = 0; k < CH; k++) { let v = 0, x = 0; for (let i = 0; i < n; i++) { v = ((v + (b[k * n + i] | (b[(CH + k) * n + i] << 8))) << 16) >> 16; x = ((x + v) << 16) >> 16; d[i * CH + k] = x / (k < 69 ? 8000 : 4000); } }
  mend(d, n);
  c = { name, n, d, beats: m.beats, bpm: m.bpm, pair: m.pair, fps: moves.fps }; decoded.set(name, c); return c;
}

/**
 * Studio markers get lost and swapped: a thigh turns right round for a few frames, a wrist
 * flips and flips back. No body does that, so those frames are drawn again from the good
 * ones either side, and the shiver of the cameras is smoothed away.
 */
function mend(d, n) {
  const q = new Float32Array(n * 4), o = new Float32Array(n * 4);
  for (let j = 0; j < 23; j++) {
    const k = j * 3, most = j === 10 || j === 14 || j === 17 || j === 18 || j === 21 || j === 22 ? 0.8 : j < 7 ? 0.42 : 0.6;
    for (let f = 0; f < n; f++) { const a = f * CH + k, x = d[a], y = d[a + 1], z = d[a + 2]; let w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)), s = 1; if (f) { const b = (f - 1) * 4; if (q[b] * x + q[b + 1] * y + q[b + 2] * z + q[b + 3] * w < 0) s = -1; } q.set([x * s, y * s, z * s, w * s], f * 4); }
    const turn = (a, b) => { const p = a * 4, r = b * 4; return 2 * Math.acos(Math.min(1, Math.abs(q[p] * q[r] + q[p + 1] * q[r + 1] + q[p + 2] * q[r + 2] + q[p + 3] * q[r + 3]))); };
    for (let round = 0; round < 3; round++) {
      let any = false; for (let f = 1; f < n; f++) if (turn(f - 1, f) > most) {
        let end = f; for (let g = f + 1; g < Math.min(n, end + 15); g++) if (turn(g - 1, g) > most) end = g; let a = Math.max(0, f - 1 - round), b = Math.min(n - 1, Math.max(end, f + 1) + round); while (b < n - 1 && b - a < 24 && turn(a, b) / (b - a) > most * 0.6) { b++; if (a > 0) a--; }
        const A = q.slice(a * 4, a * 4 + 4), B = q.slice(b * 4, b * 4 + 4); if (A[0] * B[0] + A[1] * B[1] + A[2] * B[2] + A[3] * B[3] < 0) for (let i = 0; i < 4; i++) B[i] = -B[i]; for (let g = a + 1; g < b; g++) { let t = (g - a) / (b - a); t = t * t * (3 - 2 * t); let l = 0; for (let i = 0; i < 4; i++) { const v = A[i] + (B[i] - A[i]) * t; q[g * 4 + i] = v; l += v * v; } l = 1 / Math.sqrt(l || 1); for (let i = 0; i < 4; i++) q[g * 4 + i] *= l; } any = true; f = b; }
      if (!any) break;
    }
    for (let f = 1; f < n; f++) { const a = f * 4, b = a - 4; if (q[a] * q[b] + q[a + 1] * q[b + 1] + q[a + 2] * q[b + 2] + q[a + 3] * q[b + 3] < 0) for (let i = 0; i < 4; i++) q[a + i] = -q[a + i]; }
    for (let r = 0; r < (most > 0.7 ? 2 : 1); r++) { o.set(q); for (let f = 0; f < n; f++) for (let i = 0; i < 4; i++) { const at = (g) => o[Math.min(n - 1, Math.max(0, f + g)) * 4 + i]; q[f * 4 + i] = (at(-2) + 4 * at(-1) + 6 * at(0) + 4 * at(1) + at(2)) / 16; } }
    for (let f = 0; f < n; f++) { const a = f * 4, l = (q[a + 3] < 0 ? -1 : 1) / (Math.hypot(q[a], q[a + 1], q[a + 2], q[a + 3]) || 1); for (let i = 0; i < 3; i++) d[f * CH + k + i] = q[a + i] * l; }
  }
  for (let k = 69; k < CH; k++) { for (let f = 0; f < n; f++) o[f] = d[f * CH + k]; for (let f = 0; f < n; f++) { const at = (g) => o[Math.min(n - 1, Math.max(0, f + g))]; d[f * CH + k] = (at(-2) + 4 * at(-1) + 6 * at(0) + 4 * at(1) + at(2)) / 16; } }
}

const MIRROR = [0, 1, 2, 3, 4, 5, 6, 11, 12, 13, 14, 7, 8, 9, 10, 19, 20, 21, 22, 15, 16, 17, 18];

/** One frame of a take: local turns for 23 joints, hips in leg lengths, lowest foot. */
export function sample(c, frame, mirror, out) {
  const f = clamp(frame, 0, c.n - 1.001), i = Math.floor(f), t = f - i, a = i * CH, b = a + CH, d = c.d; out ||= { q: Array.from({ length: 23 }, Q.id), root: [0, 0, 0], low: 0 };
  const z = Math.max(0, i - 1) * CH, e = Math.min(c.n - 1, i + 2) * CH, t2 = t * t, t3 = t2 * t, w0 = 0.5 * (-t + 2 * t2 - t3), w1 = 0.5 * (2 - 5 * t2 + 3 * t3), w2 = 0.5 * (t + 4 * t2 - 3 * t3), w3 = 0.5 * (t3 - t2);
  for (let j = 0; j < 23; j++) {
    const k = j * 3; let x = 0, y = 0, zz = 0, w = 0, rx = 0, ry = 0, rz = 0, rw = 0;
    for (const [o, g] of [[a, w1], [b, w2], [z, w0], [e, w3]]) { const qx = d[o + k], qy = d[o + k + 1], qz = d[o + k + 2], qw = Math.sqrt(Math.max(0, 1 - qx * qx - qy * qy - qz * qz)); if (o === a) { rx = qx; ry = qy; rz = qz; rw = qw; } const s = rx * qx + ry * qy + rz * qz + rw * qw < 0 ? -g : g; x += qx * s; y += qy * s; zz += qz * s; w += qw * s; }
    const l = 1 / (Math.hypot(x, y, zz, w) || 1); x *= l; y *= l; zz *= l; w *= l; out.q[mirror ? MIRROR[j] : j] = mirror ? [x, -y, -zz, w] : [x, y, zz, w];
  }
  const L = (k) => d[z + k] * w0 + d[a + k] * w1 + d[b + k] * w2 + d[e + k] * w3; out.root = [mirror ? -L(69) : L(69), L(70), L(71)]; out.low = Math.max(0, L(72)); return out;
}

/** The frame that belongs to a (fractional) beat of the take. */
export function frameAt(c, beat) {
  const B = c.beats, n = B.length - 1, i = clamp(Math.floor(beat), 0, n - 1), t = beat - i; if (t < 0 || t > 1) return B[i] + (B[i + 1] - B[i]) * t;
  const m = (k) => (k <= 0 ? B[1] - B[0] : k >= n ? B[n] - B[n - 1] : (B[k + 1] - B[k - 1]) / 2), t2 = t * t, t3 = t2 * t; return (2 * t3 - 3 * t2 + 1) * B[i] + (t3 - 2 * t2 + t) * m(i) + (3 * t2 - 2 * t3) * B[i + 1] + (t3 - t2) * m(i + 1); // no kink at a beat
}

/** How much a take moves in each of its beats, so nobody stands about while the music is loud. */
export function liveliness(c) {
  if (c.live) return c.live; const out = new Float32Array(c.beats.length - 1), W = [3, 1, 1, 2, 1, 1, 1, 0.5, 2, 1.5, 0.5, 0.5, 2, 1.5, 0.5, 2.5, 2, 0.5, 0, 2.5, 2, 0.5, 0];
  for (let i = 0; i < out.length; i++) { const f0 = clamp(Math.round(c.beats[i]), 0, c.n - 2), f1 = clamp(Math.round(c.beats[i + 1]), f0 + 1, c.n - 1); let s = 0; for (let f = f0; f < f1; f += 2) { const g = Math.min(f + 2, c.n - 1); for (let j = 0; j < 23; j++) if (W[j]) { const a = f * CH + j * 3, b = g * CH + j * 3; s += W[j] * Math.hypot(c.d[a] - c.d[b], c.d[a + 1] - c.d[b + 1], c.d[a + 2] - c.d[b + 2]); } } out[i] = s; } return (c.live = out);
}

/**
 * The studio had walls on every side and this room has one crowd. Slow wandering turns are
 * unwound ahead of time, so the dance is always given to the audience; real spins stay
 * whole. The steps are laid out again along the way, so nobody slides.
 */
export function toCrowd(c) {
  if (c.crowd) return c.crowd; const n = c.n, F = new Float64Array(n), beat = ((c.fps || 60) * 60) / c.bpm; let was = 0;
  for (let f = 0; f < n; f++) { const a = f * CH, x = c.d[a], y = c.d[a + 1], z = c.d[a + 2], w = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z)); let h = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y)); h += Math.round((was - h) / (2 * Math.PI)) * 2 * Math.PI; F[f] = was = h; }
  const G = Float64Array.from(F), W = Math.round(beat * 2.6); let gone = 0;
  for (let f = 0, base = 0; f < n; f++) { // a whole turn inside two and a half beats is a spin
    let g = 0; for (let k = 8; k <= W && f + k < n; k += 2) if (Math.abs(F[f + k] - F[f]) > 5.3) { g = f + k; break; }
    if (!g) { G[f] = F[f] - base; continue; } while (g < n - 1 && Math.abs(F[g + 1] - F[f]) > Math.abs(F[g] - F[f]) + 0.01 && Math.abs(F[g] - F[f]) < 6.28) g++; const s = Math.sign(F[g] - F[f]) * 2 * Math.PI; for (let k = f; k <= g; k++) { const t = (k - f) / (g - f); G[k] = F[k] - base - s * t * t * (3 - 2 * t); } base += s; f = g; gone++;
  }
  const sg = beat * 0.45, R = Math.ceil(sg * 2.6), K = Array.from({ length: R + 1 }, (_, i) => Math.exp(-0.5 * (i / sg) ** 2)), yaw = new Float32Array(n), x = new Float32Array(n), z = new Float32Array(n);
  for (let f = 0; f < n; f++) { let v = 0, m = 0; for (let k = -R; k <= R; k += 2) { const g = Math.min(n - 1, Math.max(0, f + k)), w = K[Math.abs(k)]; v += G[g] * w; m += w; } v /= m; yaw[f] = -v + 0.4 * Math.sin(v); }
  for (let f = 1; f < n; f++) { const a = f * CH, dx = c.d[a + 69] - c.d[a - CH + 69], dz = c.d[a + 71] - c.d[a - CH + 71], C = Math.cos(yaw[f]), S = Math.sin(yaw[f]); x[f] = x[f - 1] + dx * C + dz * S; z[f] = z[f - 1] - dx * S + dz * C; }
  return (c.crowd = { yaw, x, z, spins: gone });
}

/**
 * Plays phrases from a list of takes. A phrase starts on a bar, runs 8 to 16 beats, and
 * flows into the next without a cut: the difference between the two poses melts away.
 */
export class Player {
  constructor(moves, list, seed = 1) { this.moves = moves; this.list = list; this.R = rng(Math.floor(seed * 99991) + 7); this.now = null; this.pose = null; this.left = 0; this.off = null; this.k = 0; this.used = []; }

  pick(beat, bpm, opts) {
    const R = this.R; let best = null, bs = -1; const want = opts.phrase || 8, T = opts.tempo || 1, wish = opts.wish ?? 0.7;
    for (let tries = 0, found = 0; tries < 26 && found < 7; tries++) {
      const e = this.list[Math.floor(R() * this.list.length)], c = clip(this.moves, e.take), aim = T < 0.85 ? 0.45 : 0, off = (r) => Math.abs(Math.log2((r * bpm * T) / c.bpm) + aim), rate = [0.5, 1, 2].reduce((a, r) => (off(r) < off(a) ? r : a), 1) * (e.rate || 1); // slow styles run below studio speed
      const lo = e.from || 0, hi = Math.min(e.to || 1e9, c.beats.length - 1) - want * rate - 0.5; if (hi < lo) { if (!best) best = { c, e, rate: Math.min(rate, (c.beats.length - 2) / want), start: 0, len: want }; continue; }
      const start = Math.floor(lo + R() * (hi - lo + 1)), key = `${e.take}:${start >> 2}`; if (this.used.includes(key)) continue; found++;
      const L = liveliness(c); let v = 0, n = 0, dull = 1e9; for (let i = start; i < start + want * rate && i < L.length; i++) { v += L[i]; dull = Math.min(dull, L[i]); n++; } v = (v / n) * rate; this.level = this.level ? this.level + (v - this.level) * 0.08 : v;
      
      const s = Math.exp(-(((v / this.level - (0.62 + 0.9 * wish)) / 0.55) ** 2)) * Math.min(1, 0.35 + (dull * rate) / (this.level * 0.5)) * (0.6 + 0.4 * R()); if (s > bs) { bs = s; best = { c, e, rate, start, len: want, key }; }
    }
    if (best?.key) { this.used.push(best.key); if (this.used.length > Math.min(8, this.list.length)) this.used.shift(); }
    return best;
  }
  /** Where the hips are on the unwound path, and how far round it is turned. */
  path(w, b) { const T = w.front, f = clamp(frameAt(w.c, b), 0, w.c.n - 1.001), i = Math.floor(f), t = f - i, m = w.mirror ? -1 : 1, L = (a) => a[i] + (a[i + 1] - a[i]) * t; return [L(T.x) * m, L(T.z), L(T.yaw) * m]; }
  give(w, b, s) { const [x, z, y] = this.path(w, b); s.q[0] = Q.mul(Q.axis([0, 1, 0], y), s.q[0]); s.root = [x, s.root[1], z]; return s; }
  /** Begin a phrase. Give `same` to follow a partner's choice. */
  start(beat, bpm, opts = {}, same = null) {
    const p = same || this.pick(beat, bpm, opts); if (!p) return; const next = { ...p, at: Math.round(beat), mirror: same ? same.mirror : (opts.mirror ?? this.R() < 0.5) };
    // every phrase is danced around the dancer's own spot
    let mx = 0, mz = 0, fx = 0, fz = 0; next.yaw = 0; next.front = opts.front ? toCrowd(next.c) : null; if (next.front) { for (let i = 0; i < 12; i++) { const p = this.path(next, next.start + ((i + 0.5) / 12) * next.len * next.rate); mx += p[0] / 12; mz += p[1] / 12; } } else if (!next.c.pair) { const o = this.probe || (this.probe = undefined); for (let i = 0; i < 12; i++) { const s = sample(next.c, frameAt(next.c, next.start + ((i + 0.5) / 12) * next.len * next.rate), next.mirror, o); mx += s.root[0] / 12; mz += s.root[2] / 12; const f = Q.rot(s.q[0], [0, 0, 1]); fx += f[0] / 12; fz += f[2] / 12; } if (Math.hypot(fx, fz) > 0.3) next.yaw = -Math.atan2(fx, fz) * 0.85; next.turn = Q.axis([0, 1, 0], next.yaw); } next.mid = [mx, 0, mz];
    if (this.pose) { const to = sample(next.c, frameAt(next.c, next.start), next.mirror); if (next.front) this.give(next, next.start, to); to.root = V.sub(to.root, next.mid); if (next.yaw) { to.q[0] = Q.mul(next.turn, to.q[0]); to.root = Q.rot(next.turn, to.root); } this.off = { q: this.pose.q.map((q, j) => Q.mul(q, Q.inv(to.q[j]))), root: V.sub(this.pose.root, to.root), low: this.pose.low - to.low }; this.k = 1; }
    this.now = next; return next;
  }
  update(beat, dt, { bpm = 128, snap = 0.35, phrase = 8, mirror, melt = 1.1, tempo = 1, hold = 0, wish = 0.7, front = false } = {}) {
    if (!this.now || beat - this.now.at >= this.now.len || beat < this.now.at - 1) this.start(beat, bpm, { phrase, mirror, tempo, wish, front });
    const w = this.now; let b = (beat - w.at) * w.rate; const f = b - Math.floor(b); b = w.start + Math.floor(b) + f - (snap / (2 * Math.PI)) * Math.sin(2 * Math.PI * f); // arrive on the beat, linger, then hurry to the next
    const s = sample(w.c, frameAt(w.c, b), w.mirror, this.buf); this.buf = s; if (w.front) this.give(w, b, s); let q = s.q, root = V.sub(s.root, w.mid), low = s.low; if (w.yaw) { q[0] = Q.mul(w.turn, q[0]); root = Q.rot(w.turn, root); }
    if (this.k > 0) { this.k = Math.max(0, this.k - (dt * bpm) / 60 / melt); const e = this.k * this.k * (3 - 2 * this.k); if (e > 0) { q = q.map((x, j) => Q.mul(Q.slerp([0, 0, 0, 1], this.off.q[j], e), x)); root = V.add(root, V.mul(this.off.root, e)); low += this.off.low * e; } }
    this.pose = { q: q.map((x) => [...x]), root: [...root], low: Math.max(0, low) }; void hold; return this.pose;
  }
}

Player.clip = clip;

/** Dance it bigger: whatever the body does around its own running average, it does a little more of. Feet and elbows stay honest. */
export class Zest {
  constructor() { this.m = null; }
  apply(q, dt, k) {
    if (!this.m || dt > 0.2) { this.m = q.map((x) => [...x]); return q; } const a = 1 - Math.exp(-dt / 0.8);
    return q.map((x, j) => { const g = GAIN[j]; this.m[j] = Q.slerp(this.m[j], x, a); if (!g || k <= 0) return x; const m = this.m[j]; let d = Q.mul(Q.inv(m), x); if (d[3] < 0) d = d.map((v) => -v); const ang = 2 * Math.acos(Math.min(1, d[3])), more = Math.min(0.32, ang * g * k); return ang < 1e-4 ? x : Q.mul(x, pow(d, more / ang)); });
  }
}
const GAIN = [0, 0.3, 0.3, 0.3, 0.15, 0.15, 0.1, 0.25, 0.32, 0, 0, 0.25, 0.32, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

const pow = (q, t) => Q.slerp([0, 0, 0, 1], q, t);
/** Spread 23 captured joints over the full skeleton, twist included, so wrists and shoulders never wring. */
export function dress(rig, pose, { heels = 0 } = {}) {
  const q = pose.q; rig.reset(); const J = (n) => rig.J[rig.i(n)];
  rig.set('root', q[0]); rig.set('spine05', pow(q[1], 0.55)); rig.set('spine04', pow(q[1], 0.45)); rig.set('spine03', q[2]); rig.set('spine02', pow(q[3], 0.6)); rig.set('spine01', pow(q[3], 0.4));
  rig.set('neck01', q[4]); rig.set('neck02', pow(q[5], 0.5)); rig.set('neck03', pow(q[5], 0.5)); rig.set('head', q[6]);
  for (const [s, o, l] of [['L', 7, 15], ['R', 11, 19]]) {
    rig.set(`clavicle.${s}`, pow(q[o], 0.85));
    const ax = V.sub(J(`lowerarm01.${s}`), J(`upperarm01.${s}`)), arm = q[o + 1], tw = Q.twist(arm, ax), sw = Q.mul(arm, Q.inv(tw)); rig.set(`upperarm01.${s}`, Q.mul(sw, pow(tw, 0.35))); rig.set(`upperarm02.${s}`, pow(tw, 0.65));
    rig.set(`lowerarm01.${s}`, q[o + 2]);
    const bx = V.sub(J(`wrist.${s}`), J(`lowerarm01.${s}`)), h = q[o + 3], ht = Q.twist(h, bx); rig.set(`lowerarm02.${s}`, pow(ht, 0.6)); rig.set(`wrist.${s}`, Q.mul(Q.inv(pow(ht, 0.6)), h));
    const cx = V.sub(J(`lowerleg01.${s}`), J(`upperleg01.${s}`)), leg = q[l], lt = Q.twist(leg, cx); rig.set(`upperleg01.${s}`, Q.mul(Q.mul(leg, Q.inv(lt)), pow(lt, 0.5))); rig.set(`upperleg02.${s}`, pow(lt, 0.5)); rig.set(`lowerleg01.${s}`, q[l + 1]);
    rig.set(`foot.${s}`, heels ? Q.mul(q[l + 2], Q.axis([1, 0, 0], heels)) : q[l + 2]); rig.set(`toe1-1.${s}`, heels ? Q.mul(q[l + 3], Q.axis([1, 0, 0], -heels)) : q[l + 3]);
  }
  rig.legs = V.len(V.sub(J('upperleg01.L'), J('lowerleg01.L'))) + V.len(V.sub(J('lowerleg01.L'), J('foot.L')));
  const mid = V.mul(V.add(J('upperleg01.L'), J('upperleg01.R')), 0.5), o = Q.rot(q[0], V.sub(mid, J('root'))); rig.root = V.sub(V.sub(V.mul(pose.root, rig.legs), o), J('root'));
}
/** Heel, ball and tip of a foot where they are now. */
export function soles(rig, s) {
  const f = rig.i(`foot.${s}`), t = rig.i(`toe1-1.${s}`), jf = rig.J[f], jt = rig.J[t], at = (i, r) => V.add(rig.X[i], Q.rot(rig.W[i], V.sub(r, rig.J[i])));
  return { heel: at(f, [jf[0], 0.006, jf[2] - 0.045]), ball: at(t, [jt[0], 0.004, jt[2]]), tip: at(t, [rig.T[t][0], 0.006, rig.T[t][2] + 0.015]), jf, jt };
}
/** Stand on the floor: the lowest sole goes exactly as high as the dancer's was. */
export function ground(rig, low, lift = 0) {
  let m = 1e9; for (const s of 'LR') { const f = soles(rig, s); m = Math.min(m, lift ? rig.X[rig.i(`foot.${s}`)][1] - 0.045 : f.heel[1], f.ball[1], f.tip[1]); }
  const d = low * rig.legs - m; rig.root = V.add(rig.root, [0, d, 0]); for (const x of rig.X) x[1] += d; return d;
}
/**
 * A foot that carries weight does not slide. It is held where it landed until it lifts or
 * the leg runs out, then let go gently. `slip` moves the ground (a dancer on a moving street).
 */
export function plant(rig, held, floor, dt, may = true) {
  const s = rig.place.s; if (dt > 0.2) { held.L = held.R = null; return; }
  for (const k of 'LR') {
    const f = soles(rig, k), i = rig.i(`foot.${k}`), a = rig.stage(rig.X[i]), h = (held[k] ||= { on: false, at: [a[0], a[2]], v: [0, 0], off: [0, 0], t: 1 }), low = Math.min(f.heel[1], f.ball[1], f.tip[1]) - (floor - rig.place.p[1]) / s, down = may && low < (h.on ? 0.035 : 0.016), was = h.at;
    let at; if (h.on && down && Math.hypot(h.at[0] - a[0], h.at[1] - a[2]) < 0.16 * s) { const q = Math.exp(-dt * 22); h.v = [h.v[0] * q, h.v[1] * q]; at = [h.at[0] + h.v[0] * dt, h.at[1] + h.v[1] * dt]; } // it lands, and stops within a few hundredths of a second
    else { if (h.on) { h.on = false; h.off = [h.at[0] - a[0], h.at[1] - a[2]]; h.t = 0; } h.t = Math.min(1, h.t + dt / 0.26); const q = 1 - h.t * h.t * (3 - 2 * h.t); at = [a[0] + h.off[0] * q, a[2] + h.off[1] * q]; h.v = dt > 1e-4 ? [clampV((at[0] - was[0]) / dt, 3 * s), clampV((at[1] - was[1]) / dt, 3 * s)] : [0, 0]; if (down && h.t > 0.5) h.on = true; }
    h.at = at; if (Math.hypot(at[0] - a[0], at[1] - a[2]) < 1e-4) continue; const w = [...rig.W[i]]; rig.reach(rig.i(`upperleg01.${k}`), rig.i(`lowerleg01.${k}`), i, rig.local([at[0], a[1], at[1]]), null, 1); rig.world(i, w);
  }
}
const clampV = (v, m) => Math.max(-m, Math.min(m, v));
export { lerp };
