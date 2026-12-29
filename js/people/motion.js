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
  c = { name, n, d, beats: m.beats, bpm: m.bpm, pair: m.pair, fps: moves.fps }; decoded.set(name, c); return c;
}

const MIRROR = [0, 1, 2, 3, 4, 5, 6, 11, 12, 13, 14, 7, 8, 9, 10, 19, 20, 21, 22, 15, 16, 17, 18];

/** One frame of a take: local turns for 23 joints, hips in leg lengths, lowest foot. */
export function sample(c, frame, mirror, out) {
  const f = clamp(frame, 0, c.n - 1.001), i = Math.floor(f), t = f - i, a = i * CH, b = a + CH, d = c.d; out ||= { q: Array.from({ length: 23 }, Q.id), root: [0, 0, 0], low: 0 };
  for (let j = 0; j < 23; j++) {
    const k = j * 3, x0 = d[a + k], y0 = d[a + k + 1], z0 = d[a + k + 2], w0 = Math.sqrt(Math.max(0, 1 - x0 * x0 - y0 * y0 - z0 * z0)); let x1 = d[b + k], y1 = d[b + k + 1], z1 = d[b + k + 2], w1 = Math.sqrt(Math.max(0, 1 - x1 * x1 - y1 * y1 - z1 * z1));
    if (x0 * x1 + y0 * y1 + z0 * z1 + w0 * w1 < 0) { x1 = -x1; y1 = -y1; z1 = -z1; w1 = -w1; }
    let x = x0 + (x1 - x0) * t, y = y0 + (y1 - y0) * t, z = z0 + (z1 - z0) * t, w = w0 + (w1 - w0) * t; const l = 1 / (Math.hypot(x, y, z, w) || 1); x *= l; y *= l; z *= l; w *= l;
    out.q[mirror ? MIRROR[j] : j] = mirror ? [x, -y, -z, w] : [x, y, z, w];
  }
  const L = (k) => d[a + k] + (d[b + k] - d[a + k]) * t; out.root = [mirror ? -L(69) : L(69), L(70), L(71)]; out.low = L(72); return out;
}

/** The frame that belongs to a (fractional) beat of the take. */
export function frameAt(c, beat) {
  const B = c.beats, n = B.length - 1, i = clamp(Math.floor(beat), 0, n - 1); return B[i] + (B[i + 1] - B[i]) * (beat - i);
}

/**
 * Plays phrases from a list of takes. A phrase starts on a bar, runs 8 to 16 beats, and
 * flows into the next without a cut: the difference between the two poses melts away.
 */
export class Player {
  constructor(moves, list, seed = 1) { this.moves = moves; this.list = list; this.R = rng(Math.floor(seed * 99991) + 7); this.now = null; this.pose = null; this.left = 0; this.off = null; this.k = 0; this.used = []; }

  pick(beat, bpm, opts) {
    const R = this.R; let best = null;
    for (let tries = 0; tries < 12; tries++) {
      const e = this.list[Math.floor(R() * this.list.length)], c = clip(this.moves, e.take), rate = [0.5, 1, 2].reduce((a, r) => (Math.abs(Math.log2((r * bpm * (opts.tempo || 1)) / c.bpm)) < Math.abs(Math.log2((a * bpm * (opts.tempo || 1)) / c.bpm)) ? r : a), 1) * (e.rate || 1);
      const want = opts.phrase || 8, lo = e.from || 0, hi = Math.min(e.to || 1e9, c.beats.length - 1) - want * rate - 0.5; if (hi < lo) { if (!best) best = { c, e, rate: Math.min(rate, (c.beats.length - 2) / want), start: 0, len: want }; continue; }
      const start = Math.floor(lo + R() * (hi - lo + 1)), key = `${e.take}:${start >> 2}`; if (this.used.includes(key)) continue;
      this.used.push(key); if (this.used.length > Math.min(8, this.list.length)) this.used.shift(); best = { c, e, rate, start, len: want }; break;
    }
    return best;
  }
  /** Begin a phrase. Give `same` to follow a partner's choice. */
  start(beat, bpm, opts = {}, same = null) {
    const p = same || this.pick(beat, bpm, opts); if (!p) return; const next = { ...p, at: Math.round(beat), mirror: same ? same.mirror : (opts.mirror ?? this.R() < 0.5) };
    // every phrase is danced around the dancer's own spot
    let mx = 0, mz = 0, fx = 0, fz = 0; next.yaw = 0; if (!next.c.pair) { const o = this.probe || (this.probe = undefined); for (let i = 0; i < 12; i++) { const s = sample(next.c, frameAt(next.c, next.start + ((i + 0.5) / 12) * next.len * next.rate), next.mirror, o); mx += s.root[0] / 12; mz += s.root[2] / 12; const f = Q.rot(s.q[0], [0, 0, 1]); fx += f[0] / 12; fz += f[2] / 12; } if (Math.hypot(fx, fz) > 0.3) next.yaw = -Math.atan2(fx, fz) * 0.85; next.turn = Q.axis([0, 1, 0], next.yaw); } next.mid = [mx, 0, mz];
    if (this.pose) { const to = sample(next.c, frameAt(next.c, next.start), next.mirror); to.root = V.sub(to.root, next.mid); if (next.yaw) { to.q[0] = Q.mul(next.turn, to.q[0]); to.root = Q.rot(next.turn, to.root); } this.off = { q: this.pose.q.map((q, j) => Q.mul(q, Q.inv(to.q[j]))), root: V.sub(this.pose.root, to.root), low: this.pose.low - to.low }; this.k = 1; }
    this.now = next; return next;
  }
  update(beat, dt, { bpm = 128, snap = 0.35, phrase = 8, mirror, melt = 1.1, tempo = 1, hold = 0 } = {}) {
    if (!this.now || beat - this.now.at >= this.now.len || beat < this.now.at - 1) this.start(beat, bpm, { phrase, mirror, tempo });
    const w = this.now; let b = (beat - w.at) * w.rate; const f = b - Math.floor(b); b = w.start + Math.floor(b) + f - (snap / (2 * Math.PI)) * Math.sin(2 * Math.PI * f); // arrive on the beat, linger, then hurry to the next
    const s = sample(w.c, frameAt(w.c, b), w.mirror, this.buf); this.buf = s; let q = s.q, root = V.sub(s.root, w.mid), low = s.low; if (w.yaw) { q[0] = Q.mul(w.turn, q[0]); root = Q.rot(w.turn, root); }
    if (this.k > 0) { this.k = Math.max(0, this.k - (dt * bpm) / 60 / melt); const e = this.k * this.k * (3 - 2 * this.k); if (e > 0) { q = q.map((x, j) => Q.mul(Q.slerp([0, 0, 0, 1], this.off.q[j], e), x)); root = V.add(root, V.mul(this.off.root, e)); low += this.off.low * e; } }
    this.pose = { q: q.map((x) => [...x]), root: [...root], low: Math.max(0, low) }; void hold; return this.pose;
  }
}

Player.clip = clip;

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
export { lerp };
