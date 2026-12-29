// Acts nobody could record for us: pole, hoop, silks, chair. Key poses are written by hand
// as directions of limbs, solved on each dancer's own skeleton, and strung into routines.
// Hands stay locked to the thing they hold, and a spin speeds up when the body tucks in.

import { TAU, clamp, damp, rng } from '../core/math.js';
import { dress, soles } from './motion.js';
import { Q, V } from './rig.js';

const Y = [0, 1, 0], PI = Math.PI;
const PARENT = [-1, 0, 1, 2, 3, 4, 5, 3, 7, 8, 9, 3, 11, 12, 13, 0, 15, 16, 17, 0, 19, 20, 21], FLIP = [0, 1, 2, 3, 4, 5, 6, 11, 12, 13, 14, 7, 8, 9, 10, 19, 20, 21, 22, 15, 16, 17, 18];
const ortho = (a, u) => { const r = V.sub(a, V.mul(u, V.dot(a, u))); return V.len(r) < 1e-4 ? null : V.unit(r); };

/** The turn whose columns are three directions at right angles. */
function columns(x, y, z) {
  const m00 = x[0], m10 = x[1], m20 = x[2], m01 = y[0], m11 = y[1], m21 = y[2], m02 = z[0], m12 = z[1], m22 = z[2], t = m00 + m11 + m22;
  if (t > 0) { const s = 0.5 / Math.sqrt(t + 1); return [(m21 - m12) * s, (m02 - m20) * s, (m10 - m01) * s, 0.25 / s]; }
  if (m00 > m11 && m00 > m22) { const s = 2 * Math.sqrt(1 + m00 - m11 - m22); return [0.25 * s, (m01 + m10) / s, (m02 + m20) / s, (m21 - m12) / s]; }
  if (m11 > m22) { const s = 2 * Math.sqrt(1 + m11 - m00 - m22); return [(m01 + m10) / s, 0.25 * s, (m12 + m21) / s, (m02 - m20) / s]; }
  const s = 2 * Math.sqrt(1 + m22 - m00 - m11); return [(m02 + m20) / s, (m12 + m21) / s, 0.25 * s, (m10 - m01) / s];
}
/** Stand a body part up along `up`, looking along `fwd`. */
const frame = (up, fwd) => { const y = V.unit(up), z = ortho(fwd, y) || ortho([0, 0, 1], y) || [1, 0, 0]; return columns(V.cross(y, z), y, z); };
/** Turn a limb from its modelled direction and hinge to new ones. */
const limb = (d0, k0, d, k) => { const a = V.unit(d0), b = V.unit(d), f = (u, w) => { const n = ortho(w, u) || ortho([0.1, 0.2, 1], u); return columns(u, n, V.cross(u, n)); }; return Q.norm(Q.mul(f(b, k), Q.inv(f(a, k0)))); };

/** How a hand takes hold: a wrist beside the bar and the turn that wraps the palm round it. `bar` is the way the bar runs there. */
export function grip(from, point, bar, side, thick = 0.02) {
  const d = V.unit(V.sub(point, from)), lie = V.dot(d, bar), flat = ortho(d, bar) || ortho([0, 0, 1], bar), b = 0.62 * Math.asin(clamp(lie, -1, 1)), h = V.unit(V.add(V.mul(flat, Math.cos(b)), V.mul(bar, Math.sin(b)))), t = ortho(bar, h), n = side === 'L' ? V.cross(h, t) : V.cross(t, h);
  return { wrist: V.sub(V.sub(point, V.mul(h, 0.078)), V.mul(n, 0.016 + thick)), h, t };
}
const handRest = (r, s) => { const w = r.J[r.i(`wrist.${s}`)]; return [V.sub(r.J[r.i(`finger3-1.${s}`)], w), V.sub(r.J[r.i(`finger2-1.${s}`)], r.J[r.i(`finger5-1.${s}`)])]; };

/** Solve one written pose on one skeleton. `S` is in the dancer's own frame: x to her left, z ahead. */
export function bake(r, S, prop, heels = 0) {
  const P = S.at || [0, 0], rho = Math.hypot(P[0], P[1]), psi = rho > 1e-3 && prop.orbit ? -Math.atan2(-P[0], -P[1]) : 0, T = Q.axis(Y, psi), go = (v) => Q.rot(T, v), J = (n) => r.J[r.i(n)];
  const pel = S.pelvis || {}, che = S.chest || {}, up0 = pel.up || Y, fw0 = pel.fwd || [0, 0, 1], up1 = che.up || up0, fw1 = che.fwd || fw0, hd = S.head || {}, W = Array.from({ length: 23 }, Q.id);
  W[0] = frame(go(up0), go(fw0)); W[3] = frame(go(up1), go(fw1)); W[1] = Q.slerp(W[0], W[3], 0.38); W[2] = Q.slerp(W[0], W[3], 0.72);
  W[6] = hd.up || hd.fwd ? frame(go(hd.up || up1), go(hd.fwd || fw1)) : W[3]; W[4] = Q.slerp(W[3], W[6], 0.35); W[5] = Q.slerp(W[3], W[6], 0.7);
  for (const [s, l, o] of [['L', 15, S.legL], ['R', 19, S.legR]]) {
    const hip = J(`upperleg01.${s}`), kn = J(`lowerleg01.${s}`), an = J(`foot.${s}`), t = V.unit(o.t), c = V.unit(o.s || o.t), bend = ortho(V.mul(c, -1), t), k = o.k || (bend && V.dot(t, c) < 0.997 ? bend : fw0);
    W[l] = limb(V.sub(kn, hip), [0, 0, 1], go(t), go(k)); W[l + 1] = limb(V.sub(an, kn), [0, 0, 1], go(c), go(ortho(k, c) || k));
    if (o.flat) W[l + 2] = frame(Y, go([o.toe?.[0] ?? k[0], 0, o.toe?.[1] ?? k[2]])); else W[l + 2] = Q.mul(W[l + 1], Q.axis([1, 0, 0], (o.p ?? 1) * 1.0 - (heels || 0))); W[l + 3] = W[l + 2];
  }
  const locals = () => W.map((w, i) => (PARENT[i] < 0 ? w : Q.mul(Q.inv(W[PARENT[i]]), w)));
  for (const [c, s] of [[7, 'L'], [11, 'R']]) { // a raised arm takes its shoulder along
    const a = S[`arm${s}`], sg = s === 'L' ? 1 : -1, to = a.on !== undefined || a.p ? null : V.unit(a.t), lift = clamp(a.lift ?? (to ? V.dot(to, V.unit(up1)) * 0.3 : 0.24), -0.1, 0.42); W[c] = Q.mul(W[3], Q.mul(Q.axis([0, 0, 1], sg * lift), Q.axis([0, 1, 0], -sg * (a.pull || 0)))); W[c + 1] = W[c + 2] = W[c + 3] = W[c];
  }
  const root = [0, S.y ?? 0.95, rho]; if (!prop.orbit) { root[0] = P[0]; root[2] = P[1]; } const pose = { q: locals(), root: [0, 0, 0] }; dress(r, pose, { heels: 0 }); pose.root = V.mul(root, 1 / r.legs); dress(r, pose, { heels: 0 }); r.solve();
  const hold = { L: null, R: null };
  for (const [c, s] of [[7, 'L'], [11, 'R']]) {
    const a = S[`arm${s}`], sh = r.X[r.i(`upperarm01.${s}`)], el = J(`lowerarm01.${s}`), wr = J(`wrist.${s}`), up = J(`upperarm01.${s}`), l1 = V.len(V.sub(el, up)), l2 = V.len(V.sub(wr, el)), [h0, t0] = handRest(r, s); let t, f, hw = null;
    if (a.on !== undefined || a.p) {
      const on = prop.point({ ...a, s }, root, { cy: root[1] - (S.dy || 0) }), g = grip(sh, on.p, on.bar, s, prop.thick), d = V.sub(g.wrist, sh); let D = V.len(d); const u = V.mul(d, 1 / D); D = Math.min(D, (l1 + l2) * 0.998); const x = (l1 * l1 + D * D - l2 * l2) / (2 * D), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)), k = ortho(go(a.el || [0, -1, -0.4]), u) || [0, 0, -1];
      t = V.add(V.mul(u, x), V.mul(k, h)); f = V.sub(V.mul(u, D), t); hw = limb(h0, t0, g.h, g.t); hold[s] = { ...a, s, el: go(a.el || [0, -1, -0.4]) };
    } else { t = go(V.unit(a.t)); f = go(V.unit(a.f || a.t)); }
    const back = ortho(V.mul(f, -1), V.unit(t)), k = V.len(V.sub(V.unit(f), V.unit(t))) > 0.08 && back ? back : ortho(go(a.el || (V.dot(V.unit(t), Y) > 0.5 ? [0, 0, -1] : [0, -0.6, -1])), V.unit(t)) || [0, 0, -1];
    W[c + 1] = limb(V.sub(el, up), [0, 0, -1], t, k); W[c + 2] = limb(V.sub(wr, el), [0, 0, -1], f, ortho(k, V.unit(f)) || k); W[c + 3] = hw || (a.h ? limb(h0, t0, go(V.unit(a.h)), go(a.palm || [0, 1, 0])) : W[c + 2]);
  }
  return { q: locals(), root: V.mul(root, 1 / r.legs), foot: S.floor ?? 0, hold, psi, face: S.show || 0, hands: S.hands || null, dy: S.dy || 0, silk: S.silk || null, tag: S };
}
/** The same pose seen in a mirror. */
export function mirrored(p) {
  const q = Array(23), m = (v) => (v ? [-v[0], v[1], v[2]] : v); p.q.forEach(([x, y, z, w], j) => { q[FLIP[j]] = [x, -y, -z, w]; });
  const o = (s) => (s === 'L' ? 'R' : 'L'), sw = (h) => (h ? { ...h, s: o(h.s), el: m(h.el), ang: h.ang === undefined ? undefined : -h.ang, x: h.x === undefined ? undefined : -h.x } : null);
  return { ...p, q, root: [-p.root[0], p.root[1], p.root[2]], hold: { L: sw(p.hold.R), R: sw(p.hold.L) }, psi: -p.psi, face: -p.face, hands: p.hands ? [p.hands[1], p.hands[0]] : null };
}

/** For the tests and the pose sheets: hold one pose still. */
export const still = { pose: null, yaw: 0 };
const ease = (x) => { const t = clamp(x, 0, 1); return t * t * t * (t * (6 * t - 15) + 10); };

/** Plays a routine: picks moves that follow from each other and from what the music does. */
export class Actor {
  constructor(r, act, seed, { flip = false, heels = 0 } = {}) {
    this.r = r; this.act = act; this.R = rng(Math.floor(seed * 9973) + 5); this.flip = flip; this.heels = heels; this.cache = new Map(); this.yaw = 0; this.spin = 0; this.mom = 0; this.rise = act.start?.y ?? 0; this.free = act.home || 'floor'; this.now = null; this.last = []; this.next = { L: null, R: null }; this.on = { L: null, R: null }; this.grip = { L: 0, R: 0 };
  }
  pose(n) { let p = this.cache.get(n); if (!p) { const S = this.act.poses[n]; if (!S) throw new Error(`no pose ${n}`); p = bake(this.r, S, this.act.prop, this.heels); if (this.flip) p = mirrored(p); this.cache.set(n, p); } return p; }
  /** Every pose solved ahead of time, so nothing is worked out mid-show. */
  ready() { for (const n of Object.keys(this.act.poses)) this.pose(n); }

  choose(sig) {
    const st = sig.state, M = this.act.moves, w = [];
    for (const [n, m] of Object.entries(M)) { if (m.from !== this.free) continue; let k = m.odds ?? 1; if (sig.dropAge < 2.5) k *= m.drop ?? 0.15; else if (st === 'build') k *= m.build ?? 0.6; else if (st === 'break' || st === 'intro' || st === 'outro') k *= m.slow ?? 0.4; if (this.last.includes(n)) k *= 0.12; if (k > 0) w.push([n, k]); }
    let x = this.R() * w.reduce((a, b) => a + b[1], 0); for (const [n, k] of w) { x -= k; if (x <= 0) return n; } return w[0][0];
  }
  begin(name, at) { this.now = { name, m: this.act.moves[name], at, key: -1 }; this.last.push(name); if (this.last.length > 3) this.last.shift(); }
  go(name, beat, d, opt = {}) {
    const p = this.pose(name); this.from = this.cur ? { q: this.cur.q.map((x) => [...x]), root: [...this.cur.root], foot: this.cur.foot, y: this.cur.y, dy: this.cur.dy, silk: this.cur.silk } : null; this.to = p; this.t0 = beat; this.d = d; this.toY = opt.y ?? p.root[1] * this.legs; this.dY = opt.yd ?? d; if (!this.from) { this.from = { q: p.q.map((x) => [...x]), root: [...p.root], foot: p.foot, y: this.toY, dy: p.dy, silk: p.silk }; this.d = 0.01; this.yaw = -p.psi + p.face; } this.left = { ...this.on }; this.next = p.hold;
  }
  /** One step. Returns a pose for `dress`, how firmly the feet are on the floor, and what each hand holds. */
  update(sig, beat, dt) {
    this.legs ||= (() => { this.pose(Object.keys(this.act.poses)[0]); return this.r.legs; })();
    if (still.pose && this.act.poses[still.pose]) { const p = this.pose(still.pose); this.from = null; this.to = p; this.yaw = still.yaw - p.psi + p.face; this.next = p.hold; this.left = null; this.grip = { L: p.hold.L ? 1 : 0, R: p.hold.R ? 1 : 0 }; this.cy = p.root[1] * this.legs - p.dy; return (this.cur = { q: p.q.map((x) => [...x]), root: [...p.root], foot: p.foot, y: p.root[1] * this.legs, low: 0, hands: p.hands, dy: p.dy, silk: p.silk, k: 1 }); }
    // the drop never waits for a phrase to end
    if (sig.dropAge < 0.12 && !this.hit) { this.hit = true; let n = this.act.onDrop?.[this.now ? (beat - this.now.at > 2 && this.now.m.to) || this.free : this.free]; if (typeof n === 'function') n = n(this.cur ? Q.rot(this.cur.q[0], Y)[1] : 1); if (n) { this.free = this.act.moves[n].from; this.begin(n, Math.round(beat)); } } if (sig.dropAge > 1) this.hit = false;
    let guard = 0; if (!this.now || beat < this.now.at - 4) this.begin(this.choose(sig), Math.floor(beat));
    while (beat >= this.now.at + this.now.m.beats && guard++ < 6) { const at = this.now.at + this.now.m.beats; this.free = this.now.m.to || this.now.m.from; this.begin(this.choose(sig), beat - at > 8 ? Math.floor(beat) : at); }
    const N = this.now, keys = N.m.keys; while (N.key + 1 < keys.length && beat >= N.at + keys[N.key + 1][0]) { N.key++; const [b, n, d = 2, o = {}] = keys[N.key]; const t0 = Math.max(N.at + b, beat - 0.02), end = N.at + b + d; this.go(n, t0, Math.max(end - t0, Math.min(d, 0.75)), o); } // a late start still lands on the beat, without a jump
    const a = this.from, b = this.to, k = ease((beat - this.t0) / this.d), ky = ease((beat - this.t0) / this.dY), q = b.q.map((x, i) => Q.slerp(a.q[i], x, k)), y = a.y + (this.toY - a.y) * ky, root = V.lerp(a.root, b.root, k), foot = a.foot + (b.foot - a.foot) * k; root[1] = y / this.legs; const dy = (a.dy || 0) + (b.dy - (a.dy || 0)) * k; this.cy = y - dy;
    // crossing the floor takes steps, not a slide
    const far = Math.hypot(b.root[0] - a.root[0], b.root[2] - a.root[2]) * this.legs, turn = Math.abs(this.w || 0) * this.d * 60 / (sig.bpm || 128); if (foot > 0.55 && !N.m.step && (far > 0.12 || turn > 0.6) && k > 0 && k < 1) { const n = Math.max(1, Math.round(far / 0.4 + turn / 1.2)), p = k * n * TAU, up = Math.min(1, (far + turn * 0.3) * 3) * Math.sin(Math.PI * k); for (const [l, sg] of [[15, 1], [19, -1]]) { const u = Math.max(0, Math.sin(p) * sg) * up; q[l] = Q.mul(q[l], Q.axis([1, 0, 0], -0.42 * u)); q[l + 1] = Q.mul(q[l + 1], Q.axis([1, 0, 0], 0.75 * u)); } }
    for (const s of 'LR') { const on = b.hold[s] ? 1 : 0; this.grip[s] += clamp((on ? ease((beat - this.t0) / (this.d * 0.8)) : Math.min(this.grip[s], 1 - ease((beat - this.t0) / (this.d * 0.45)))) - this.grip[s], -dt * 5, dt * 5); }
    // turning: momentum is kept, so arms and legs pulled in make it faster
    const m = N.m, bps = (sig.bpm || 128) / 60; let w;
    if (m.step) { w = (m.step / Math.max(0.2, b.root[2] * this.legs)) * bps * (this.flip ? -1 : 1); this.mom = w; } else if (m.spin) { const go = (m.spin * TAU * bps) / 4 * (this.flip ? -1 : 1) * (0.75 + 0.5 * (sig.state === 'build' ? sig.tension : sig.energy)); this.mom = damp(this.mom, go, sig.dropAge < 1.5 ? 6 : 1.6, dt); w = this.mom * clamp(0.13 / this.inertia(), 0.55, 1.9); } else { this.mom = damp(this.mom, 0, 2.5, dt); const goal = -b.psi + b.face, near = goal + TAU * Math.round((this.yaw - goal) / TAU); w = this.mom; this.yaw = damp(this.yaw, near, Math.abs(this.mom) < 1.2 ? 2.2 : 0, dt); }
    this.yaw += w * dt; this.w = w;
    return (this.cur = { q, root, foot, y, low: 0, hands: b.hands, k, dy, silk: b.silk });
  }
  /** Resistance to turning about the prop's axis, from where the heavy parts are. */
  inertia() { const r = this.r, at = (n, m) => { const x = r.X[r.i(n)]; return m * (x[0] * x[0] + x[2] * x[2]); }; return 0.035 + at('root', 0.32) + at('spine02', 0.3) + at('head', 0.08) + ['L', 'R'].reduce((a, s) => a + at(`lowerleg01.${s}`, 0.09) + at(`foot.${s}`, 0.04) + at(`lowerarm01.${s}`, 0.025) + at(`wrist.${s}`, 0.015), 0); }
  /** After the body has been posed: feet to the floor, hands to the bar. */
  settle(prop) {
    const r = this.r, c = this.cur; r.solve(); let m = 1e9; for (const s of 'LR') { const f = soles(r, s); m = Math.min(m, this.heels ? 1e9 : f.heel[1], f.ball[1], f.tip[1]); } const d = Math.max(-m * c.foot, -m); if (d) { r.root = V.add(r.root, [0, d, 0]); r.solve(); }
    this.hang(prop);
  }
  hang(prop) {
    const r = this.r, y = this.cur.y, k = ease(this.cur.k ?? 1); for (const s of 'LR') {
      const h = this.next[s], was = this.left?.[s], w = this.grip[s]; let on = h ? prop.point(h, [r.X[0][0], y, r.X[0][2]], this) : null;
      if (was && (!on || k < 1)) { const p = V.add(was.p, [0, y, 0]); on = on ? { p: V.lerp(p, on.p, k), bar: V.unit(V.lerp(was.bar, on.bar, k)) } : { p, bar: was.bar }; } // slide along the bar from wherever the hand was
      this.on[s] = on && w > 0.01 ? { p: V.sub(on.p, [0, y, 0]), bar: on.bar } : null; if (!on) this.grip[s] = 0; if (!on || w < 0.01) continue;
      const a = r.i(`upperarm01.${s}`), e = r.i(`lowerarm01.${s}`), i = r.i(`wrist.${s}`), g = grip(r.X[a], on.p, on.bar, s, prop.thick), [h_, t_] = handRest(r, s); r.reach(a, e, i, g.wrist, null, w); r.world(i, limb(h_, t_, g.h, g.t), w * 0.92);
    }
  }
}
