// What happens when virtual things meet your real surfaces.
//
// The solver gives every wall, floor, table top and ceiling a true position and
// angle. Here they become solid. Bodies burst out of one surface, fall with gravity,
// bounce off whatever they meet at the angle it is really at, and leap back in.
//
// The trick that makes it musical: every hop is aimed. When a body touches the
// ground we know when the next beat lands, so we solve the arc that brings it down
// exactly then. The physics is honest, the choreography is in the launch.
//
// Blacked-out parts of a wall are solid too: a window or a television stands out as a
// block, so things bounce off its sides and hop along its top instead of vanishing in it.

import { clamp, lerp, rng, v3 } from '../core/math.js';
import { openAt } from './geometry.js';

const { add, sub, mul, mad, dot, cross, len, norm } = v3;
export const MAX_BODIES = 26, MAX_HITS = 10, MAX_PORTALS = 4;
export const GRAVITY = 7.8; // a two-unit wall is about 2.5 metres, so this is Earth

// ---- quaternions [x, y, z, w] ------------------------------------------------------
const qmul = (a, b) => [a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0], a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
const qnorm = (q) => { const l = Math.hypot(...q) || 1; return q.map((v) => v / l); };
const qaxis = (a, t) => { const s = Math.sin(t / 2); return [a[0] * s, a[1] * s, a[2] * s, Math.cos(t / 2)]; };
const qrot = (q, v) => { const u = [q[0], q[1], q[2]], c = add(cross(u, v), mul(v, q[3])); return add(v, mul(cross(u, c), 2)); };

export class Physics {
  constructor(seed = 1) {
    this.R = rng(Math.floor(seed * 1e6) + 17);
    this.bodies = []; this.hits = []; this.portals = []; this.serial = 0; this.lastBeat = null;
    this.setRoom([], null, null);
  }

  /** frames: surfaces in stage space with O, U, V, N, size and kind. */
  setRoom(frames, floor, bounds, sight = null) {
    this.sight = sight;
    this.solids = frames.map((f, i) => ({ i, O: f.O, N: f.N, U: norm(f.U), V: norm(f.V), w: f.size[0], h: f.size[1], size: f.size, kind: f.kind || 'wall', cuts: f.surface?.cuts || [] }));
    this.blocks = this.solids.flatMap((s) => s.cuts.filter((c) => c.solid !== false).map((c) => { const deep = s.kind === 'wall' ? 0.42 : 0.3; return { s, round: c.round, hw: (c.w * s.w) / 2, hh: (c.h * s.h) / 2, hd: deep / 2, C: add(s.O, add(add(mul(s.U, (c.x + c.w / 2) * s.w), mul(s.V, (c.y + c.h / 2) * s.h)), mul(s.N, deep / 2))) }; }));
    const lo = bounds?.lo || [-1.78, -1, -0.02], hi = bounds?.hi || [1.78, 1, 0.02];
    this.floor = floor;
    this.ground = floor ? floor.y : bounds ? lo[1] : -1;
    // With no floor mapped, things land on the bottom edge of the wall, just in front of it.
    this.box = { x0: Math.min(lo[0], floor?.x0 ?? 9), x1: Math.max(hi[0], floor?.x1 ?? -9), z0: lo[2] - 0.05, z1: floor ? Math.max(floor.z1, lo[2] + 0.42) : hi[2] + Math.min(0.95, 0.8 * (hi[0] - lo[0])), top: Math.max(hi[1], this.ground + 1.8) + 0.5 };
    this.walls = this.solids.filter((s) => s.kind === 'wall'); this.levels = this.solids.filter((s) => s.kind === 'floor');
    // A wall is solid all the way up, even above the part being lit. A table's front is not.
    for (const s of this.walls) s.tall = s.O[1] > this.ground + 1.3;
    if (!this.walls.length) this.walls = this.levels; // a floor alone throws things up out of itself
    // A corner lit eighty, ten and ten percent is mostly one wall: keep to the part of the
    // room where things would land in the light, and make them small enough to fit in it.
    this.most = 9; const V = sight?.volume({ ...this.box, y0: this.ground }); if (V) { const b = this.box, m = 0.16; b.x0 = Math.max(b.x0, V.x0 - m); b.x1 = Math.min(b.x1, V.x1 + m); b.z1 = Math.min(b.z1, Math.max(V.z1 + m, b.z0 + 0.45)); this.most = Math.max(0.045, 0.2 * Math.min(b.x1 - b.x0, (b.z1 - b.z0) * 1.6)); }
    // How high can something jump at each spot before it leaves the light?
    this.lid = null; if (sight) { const b = this.box, L = (this.lid = { nx: 14, nz: 5, y: new Float32Array(14 * 5) }); for (let j = 0; j < 5; j++) for (let i = 0; i < 14; i++) { const x = b.x0 + ((b.x1 - b.x0) * (i + 0.5)) / 14, z = b.z0 + ((b.z1 - b.z0) * (j + 0.5)) / 5; let y = 0, miss = 0; for (let h = 0.06; h < 2.6 && miss < 2; h += 0.12) { if (sight.seen([x, this.ground + h, z], 0.03)) { y = h; miss = 0; } else miss++; } L.y[j * 14 + i] = y; } }
    this.hub = [(this.box.x0 + this.box.x1) / 2, this.ground + 1.05, floor ? lerp(Math.max(floor.z0, lo[2]), floor.z1, 0.45) : hi[2] + 0.45];
  }

  /** Height of whatever is underfoot at (x, z): a table if there is one, else the ground. */
  under(x, z) {
    let y = this.ground;
    for (const s of this.levels) { const d = sub([x, s.O[1], z], s.O), a = dot(d, s.U), b = dot(d, s.V); if (a >= 0 && a <= s.w && b >= 0 && b <= s.h && s.O[1] > y) y = s.O[1]; }
    return y;
  }
  /** Room above a spot, counting only what is lit. */
  above(x, z) { const L = this.lid, b = this.box; if (!L) return b.top - 0.55 - this.ground; const i = clamp(Math.floor(((x - b.x0) / (b.x1 - b.x0)) * L.nx), 0, L.nx - 1), j = clamp(Math.floor(((z - b.z0) / (b.z1 - b.z0)) * L.nz), 0, L.nz - 1); return Math.max(0.12, L.y[j * L.nx + i]); }
  /** Is this spot on the ground in front of every wall? */
  clear(x, z, r) {
    const y = this.under(x, z) + r;
    return this.outside([x, y, z], r) && this.walls.every((s) => { if (s.kind === 'floor') return true; const d = sub([x, y, z], s.O), a = dot(d, s.U); return a < -0.02 || a > s.w + 0.02 || dot(d, s.N) > r * 1.05; });
  }
  /** Not inside, or touching, any blacked-out block. */
  outside(p, r) { return this.blocks.every((k) => { const d = sub(p, k.C); return Math.hypot(Math.max(Math.abs(dot(d, k.s.U)) - k.hw, 0), Math.max(Math.abs(dot(d, k.s.V)) - k.hh, 0), Math.max(Math.abs(dot(d, k.s.N)) - k.hd, 0)) >= r; }); }
  spot(r) {
    const b = this.box, zb = this.floor ? Math.max(this.floor.z0, b.z0) : b.z0;
    for (let k = 0; k < 24; k++) { const x = this.R.range(b.x0 + r * 1.2, b.x1 - r * 1.2), z = this.R.range(zb + r, b.z1 - r); if (this.clear(x, z, r) && (k > 18 || !this.lid || this.above(x, z) > 0.35 + r) && (k > 21 || !this.sight || this.sight.seen([x, this.under(x, z) + r, z], r * 0.5))) return [x, z]; }
    return [this.hub[0], Math.min(b.z1 - r, this.hub[2] + 0.2)];
  }
  support(b, n) { if (!b.box) return b.r; const X = qrot(b.q, [1, 0, 0]), Y = qrot(b.q, [0, 1, 0]), Z = qrot(b.q, [0, 0, 1]); return b.r * (Math.abs(dot(X, n)) + Math.abs(dot(Y, n)) + Math.abs(dot(Z, n))); }

  /** Give a body the velocity that puts it at `to` after `tau` seconds of real gravity. */
  aim(b, to, tau, g) {
    b.v = [(to[0] - b.p[0]) / tau, (to[1] - b.p[1]) / tau + 0.5 * g * tau, (to[2] - b.p[2]) / tau];
    if (b.box) { // tumble, but land flat on a face
      const face = qmul(qaxis([0, 1, 0], this.R() * 6.283), [[0, 0, 0, 1], qaxis([1, 0, 0], Math.PI / 2), qaxis([0, 0, 1], Math.PI / 2), qaxis([1, 0, 0], Math.PI)][this.R.int(0, 3)]);
      let d = qmul(face, [-b.q[0], -b.q[1], -b.q[2], b.q[3]]); if (d[3] < 0) d = d.map((v) => -v);
      const a = 2 * Math.acos(clamp(d[3], -1, 1)), ax = a > 1e-3 ? norm([d[0], d[1], d[2]]) : [1, 0, 0];
      b.w = mul(ax, (a + (tau > 0.6 && this.R() < 0.6 ? 2 * Math.PI : 0)) / tau); b.settle = face; b.landAt = tau;
    } else b.w = mul(norm([this.R() - 0.5, this.R() - 0.5, this.R() - 0.5]), 3 / Math.max(tau, 0.2));
  }

  hit(b, s, p, strength, n = s ? s.N : [0, 1, 0]) {
    if (strength > b.squash * 0.8) { b.squash = Math.max(b.squash, 0.34 * strength / (0.6 + b.r * 2.2)); b.sqN = n; b.sqV = 0; } // soft things give, then ring
    b.glow = Math.max(b.glow, 0.35 + 0.65 * strength);
    this.hits.unshift({ p, n, t: 0, s: strength, hue: b.hue, on: s ? s.i : -1 });
    if (this.hits.length > MAX_HITS) this.hits.length = MAX_HITS;
    this.count = (this.count || 0) + 1;
  }

  spawn(r, box, beat, spb, g) {
    r = Math.min(r, this.most); const s = this.bigWall(); if (!s) return;
    const up = s.kind === 'floor', b = { id: ++this.serial, r, box, q: qnorm([this.R() - 0.5, this.R() - 0.5, this.R() - 0.5, this.R() - 0.5]), w: [0, 0, 0], hue: this.R(), glow: 0, age: 0, bounces: 0, life: this.R.int(4, 11), pass: s.i, size: 1, squash: 0, sqV: 0, sqN: [0, 1, 0] };
    const pr = r * (box ? 2.3 : 1.7);
    let c;
    for (let k = 0; k < 12; k++) { // a doorway that fits on the wall and clears the floor
      const a = this.R.range(Math.min(pr, s.w / 2), Math.max(s.w - pr, s.w / 2)), h = this.R.range(Math.min(pr, s.h / 2), Math.max(s.h * 0.72, s.h / 2));
      c = add(s.O, add(mul(s.U, a), mul(s.V, h))); if ((up || c[1] - pr > this.under(c[0], c[2] + 0.1) + 0.02) && openAt(s.cuts, s.size, a, h, pr)) break;
      if (k === 11 && !openAt(s.cuts, s.size, a, h, pr)) return; // nowhere to come out: wait for the next beat
    }
    const [x, z] = this.spot(r); let tau = (Math.ceil(beat + 1.2) - beat) * spb; if (tau < 0.35) tau += spb;
    b.p = c; this.aim(b, [x, this.under(x, z) + r, z], tau, g);
    const dir = norm(b.v); b.p = mad(c, dot(dir, s.N) > 0.12 ? dir : norm(add(dir, s.N)), -pr * 1.5); b.from = s.i;
    this.bodies.push(b); this.portals.unshift({ c, r: pr, on: s.i, n: s.N, t: 0, hue: b.hue, hold: 0.55, id: b.id }); if (this.portals.length > MAX_PORTALS) this.portals.length = MAX_PORTALS;
  }

  /** A wall to come out of: the more light on it, the likelier. */
  bigWall(not = -1) { const L = this.walls.filter((s) => s.i !== not), W = L.map((s) => (this.sight?.list[s.i]?.share ?? 1) + 0.03); let x = this.R() * W.reduce((a, b) => a + b, 0); for (let i = 0; i < L.length; i++) { x -= W[i]; if (x <= 0) return L[i]; } return L[L.length - 1]; }

  /** Send a body from the ground into a wall: the ground jumping onto the screen. */
  leave(b, beat, spb, g) {
    const list = this.walls.filter((s) => s.i !== b.from && s.kind !== 'floor'), s = list.length ? (this.R() < 0.5 ? this.R.pick(list) : this.bigWall(b.from)) : this.bigWall(); if (!s || s.kind === 'floor') return false;
    const pr = b.r * (b.box ? 2.3 : 1.7); let a, h, k = 0; do { a = this.R.range(Math.min(pr, s.w / 2), Math.max(s.w - pr, s.w / 2)); h = this.R.range(s.h * 0.25, s.h * 0.6); } while (!openAt(s.cuts, s.size, a, h, pr) && ++k < 10); if (k >= 10) return false;
    const c = add(s.O, add(mul(s.U, a), mul(s.V, h)));
    if (dot(sub(b.p, s.O), s.N) < b.r) return false;
    const tau = Math.max(0.4, (Math.round(beat) + (spb < 0.5 ? 2 : 1) - beat) * spb);
    this.aim(b, c, tau, g); if (dot(b.v, s.N) > -0.15) return false;
    b.exit = s.i; b.pass = s.i;
    this.portals.unshift({ c, r: pr, on: s.i, n: s.N, t: 0, hue: b.hue, hold: tau + 0.3, id: b.id }); if (this.portals.length > MAX_PORTALS) this.portals.length = MAX_PORTALS;
    return true;
  }

  /**
   * Advance to the moment described by `sig`. `want` is how many bodies, `size` their
   * radius, `cubes` the share that are boxes.
   */
  step(sig, dt, { want = 10, size = 0.14, cubes = 0.4, lively = 0.8 } = {}) {
    const spb = 60 / (sig.bpm || 118), locked = sig.trust > 0.25 || !sig.bpm, T = clamp(sig.tension), slow = sig.state === 'break' || sig.state === 'silence' || sig.state === 'intro';
    // Breakdowns are nearly weightless. A build lifts everything off the ground.
    const g = GRAVITY * (slow ? 0.3 : 1) * Math.max(-0.12, 1 - 1.3 * Math.pow(T, 1.3)), floaty = T > 0.35;
    this.g = g;
    if (this.lastBeat === null) this.lastBeat = sig.beat;
    const time = Math.min(dt, 0.1), n = Math.max(1, Math.ceil(time * 240)), h = time / n;
    if (sig.dropHit) { // everything thrown from the hub, everything lands together two beats later
      const G = GRAVITY, tau = (Math.ceil(sig.beat + 1.5) - sig.beat) * spb;
      for (const b of this.bodies) { if (b.exit !== undefined) continue; const [x, z] = this.spot(b.r); b.pass = -1; this.aim(b, [x, this.under(x, z) + b.r, z], tau, G); b.glow = 1; }
      this.push = 1; this.shatter(sig.beat, spb, G);
    }
    this.push = (this.push || 0) * Math.exp(-dt * 2);
    const tick = Math.floor(sig.beat) > Math.floor(this.lastBeat); this.lastBeat = sig.beat;
    if ((tick || !this.bodies.length) && !floaty) {
      const free = this.bodies.filter((b) => b.exit === undefined).length;
      for (let k = 0; k < (sig.dropHit || this.push > 0.3 ? 5 : 2) && free + k < want && this.bodies.length < MAX_BODIES; k++) this.spawn(size * this.R.range(0.72, 1.3), this.R() < cubes, sig.beat, spb, Math.max(1.5, g));
    }

    for (let k = 0; k < n; k++) {
      const beat = sig.beat - (time - (k + 1) * h) / spb;
      for (const b of this.bodies) {
        b.v[1] -= g * h;
        if (floaty && b.exit === undefined) { // drawn into a slow orbit before the drop
          const d = sub(this.hub, b.p), k2 = 5.5 * T * T; b.v = mad(b.v, d, k2 * h); b.v = mad(b.v, norm(cross([0, 1, 0], d)), -2.6 * T * h); b.v = mul(b.v, Math.exp(-1.3 * T * h));
        }
        const sp = len(b.v); if (sp > 9) b.v = mul(b.v, 9 / sp);
        b.p = mad(b.p, b.v, h); b.age += h;
        const wl = len(b.w); if (wl > 1e-4) b.q = qnorm(qmul(qaxis(mul(b.w, 1 / wl), wl * h), b.q));
        this.collide(b, beat, spb, g, { locked, floaty, slow, lively });
      }
      this.separate(beat, spb, g, locked && !floaty);
    }
    this.bodies = this.bodies.filter((b) => {
      if (b.lost) return false; // slipped round the end of a wall: let it be reborn
      if (![...b.p, ...b.v, ...b.q].every(Number.isFinite)) return false;
      if (b.exit !== undefined) { const s = this.solids[b.exit]; if (!s || dot(sub(b.p, s.O), s.N) < -b.r * 2) return false; if (b.age > 40) return false; }
      return len(b.p) < 30;
    });
    if (this.bodies.length > want + 4) { const old = this.bodies.find((b) => b.exit === undefined); if (old) old.life = 0; }
    for (const b of this.bodies) { b.glow *= Math.exp(-dt * 4.5); const w = 26 / (0.6 + b.r * 3), m = Math.max(1, Math.ceil(dt * 120)); for (let k = 0; k < m; k++) { const q = dt / m; b.sqV += (-w * w * b.squash - 7 * b.sqV) * q; b.squash += b.sqV * q; } b.squash = clamp(b.squash, -0.2, 0.4); }
    for (const q of this.hits) q.t += dt; this.hits = this.hits.filter((q) => q.t < 2.2);
    for (const q of this.portals) { q.t += dt; const b = this.bodies.find((x) => x.id === q.id); if (!b && q.hold > q.t) q.hold = q.t; else if (b && b.pass === q.on) q.hold = Math.max(q.hold, q.t + 0.12); }
    this.portals = this.portals.filter((q) => q.t < q.hold + 0.45);
  }

  collide(b, beat, spb, g, m) {
    if (b.pass >= 0 && b.exit === undefined) { const s = this.solids[b.pass]; const out = !s || dot(sub(b.p, s.O), s.N) > this.support(b, s.N) * 1.02; if (out || b.age > 1.6 || b.p[1] < this.under(b.p[0], b.p[2]) + b.r) b.pass = -1; if (!out && b.pass >= 0) return; } // through the doorway, or as far as the room lets it
    if (b.exit !== undefined) return;
    for (const s of this.solids) {
      const d = sub(b.p, s.O), dist = dot(d, s.N), r = this.support(b, s.N);
      if (dist >= r) continue;
      const a = dot(d, s.U), c = dot(d, s.V), e = b.r * 0.4; if (a < -e || a > s.w + e || (!s.tall && c < -e) || c > s.h + e) continue;
      if (dist < -r * 1.5 - 0.06) { if (s.tall && a > 0 && a < s.w && dist > -1.5) b.lost = true; continue; }
      const vn = dot(b.v, s.N); b.p = mad(b.p, s.N, r - dist);
      if (vn >= 0) continue;
      const at = mad(b.p, s.N, -r);
      if (s.kind === 'floor') this.land(b, s, at, -vn, beat, spb, g, m);
      else { // a true reflection about the angle this surface really has
        this.bounce(b, s.N, vn, s.kind === 'ceiling' ? 0.6 : 0.86);
        if (-vn > 0.35) this.hit(b, s, at, clamp(-vn / 4.5));
      }
    }
    for (const k of this.blocks) {
      const d = sub(b.p, k.C), l = [dot(d, k.s.U), dot(d, k.s.V), dot(d, k.s.N)], H = [k.hw, k.hh, k.hd], R = b.r * (b.box ? 1.25 : 1); let n, deep;
      if (Math.abs(l[0]) > H[0] + R || Math.abs(l[1]) > H[1] + R || Math.abs(l[2]) > H[2] + R) continue;
      const q = l.map((v, i) => clamp(v, -H[i], H[i])), e = [l[0] - q[0], l[1] - q[1], l[2] - q[2]], L = Math.hypot(...e);
      if (L > 1e-5) { if (L >= R) continue; n = add(add(mul(k.s.U, e[0] / L), mul(k.s.V, e[1] / L)), mul(k.s.N, e[2] / L)); deep = R - L; }
      else { const a = H[0] - Math.abs(l[0]), c = H[1] - Math.abs(l[1]), z = H[2] - l[2]; n = a < c && a < z ? mul(k.s.U, Math.sign(l[0]) || 1) : c < z ? mul(k.s.V, Math.sign(l[1]) || 1) : k.s.N; deep = Math.min(a, c, z) + R; }
      b.p = mad(b.p, n, deep); const vn = dot(b.v, n); if (vn >= 0) continue; const at = mad(b.p, n, -R);
      if (n[1] > 0.75 && !m.floaty) { this.land(b, null, at, -vn, beat, spb, g, m); continue; } // a ledge is a floor: take the next hop from there
      this.bounce(b, n, vn, 0.8); if (-vn > 0.35) this.hit(b, k.s, at, clamp(-vn / 4.5), n);
    }
    // The ground continues past the mapped floor, and unseen rails keep things in the light.
    const r = this.support(b, [0, 1, 0]); if (b.p[1] < this.ground + r) { const vn = b.v[1]; b.p[1] = this.ground + r; if (vn < 0) this.land(b, this.levels.find((s) => Math.abs(s.O[1] - this.ground) < 0.05) || null, [b.p[0], this.ground, b.p[2]], -vn, beat, spb, g, m); }
    const X = this.box, q = b.r;
    if (b.p[0] < X.x0 + q) { b.p[0] = X.x0 + q; b.v[0] = Math.abs(b.v[0]) * 0.7; } else if (b.p[0] > X.x1 - q) { b.p[0] = X.x1 - q; b.v[0] = -Math.abs(b.v[0]) * 0.7; }
    if (b.p[2] > X.z1 - q) { b.p[2] = X.z1 - q; b.v[2] = -Math.abs(b.v[2]) * 0.7; } else if (b.p[2] < X.z0 + q) { b.p[2] = X.z0 + q; b.v[2] = Math.abs(b.v[2]) * 0.7; }
    if (b.p[1] > X.top) { b.p[1] = X.top; b.v[1] = Math.min(0, b.v[1]); }
  }

  /**
   * One contact, done properly: restitution along the surface normal, Coulomb friction
   * across it. Friction trades sliding for spin, so a grazing hit sets things rolling
   * and a spinning cube kicks off at an angle.
   */
  bounce(b, n, vn, e) {
    const heavy = clamp(1.12 - b.r * 0.9, 0.62, 1); b.v = mad(b.v, n, -(1 + e * heavy) * vn);
    const r = mul(n, -b.r), slip = add(mad(b.v, n, -dot(b.v, n)), cross(b.w, r)), sl = len(slip); if (sl < 1e-4) return;
    const inertia = b.box ? 1 / 6 * 4 : 0.4, jt = Math.min(0.45 * (1 + e) * -vn, sl / (1 + 1 / inertia)), dir = mul(slip, -1 / sl);
    b.v = mad(b.v, dir, jt); b.w = mad(b.w, cross(r, dir), jt / (inertia * b.r * b.r)); const wl = len(b.w); if (wl > 22) b.w = mul(b.w, 22 / wl);
  }

  /** On the drop the biggest cubes break into eight, as many as there is room for. */
  shatter(beat, spb, g) {
    const big = this.bodies.filter((b) => b.box && b.r > 0.11 && b.pass < 0 && b.exit === undefined).sort((a, b) => b.r - a.r).slice(0, 2);
    for (const b of big) {
      const room = MAX_BODIES - this.bodies.length + 1; if (room < 4) return; const n = Math.min(8, room), r = b.r * 0.46; this.bodies.splice(this.bodies.indexOf(b), 1); this.hits.unshift({ p: [...b.p], n: [0, 1, 0], t: 0, s: 1, hue: b.hue, on: -1 }); if (this.hits.length > MAX_HITS) this.hits.length = MAX_HITS;
      for (let i = 0; i < n; i++) {
        const o = [i & 1 ? 1 : -1, i & 2 ? 1 : -1, i & 4 ? 1 : -1], off = qrot(b.q, mul(o, b.r * 0.52)), c = { id: ++this.serial, r, box: true, q: [...b.q], w: [0, 0, 0], hue: b.hue + (i % 2) * 0.06, glow: 1, age: 0, bounces: 0, life: this.R.int(1, 4), pass: -1, size: 1, squash: 0, sqV: 0, sqN: [0, 1, 0], p: add(b.p, off), v: [0, 0, 0] };
        const [x, z] = this.spot(r), to = [lerp(b.p[0] + off[0] * 7, x, 0.35), 0, lerp(b.p[2] + off[2] * 5, z, 0.35)]; to[0] = clamp(to[0], this.box.x0 + r, this.box.x1 - r); to[2] = clamp(to[2], this.box.z0 + r * 2, this.box.z1 - r); to[1] = this.under(to[0], to[2]) + r;
        this.aim(c, to, (Math.ceil(beat + 0.6 + (i % 3) * 0.5) - beat) * spb + 0.02, g); this.bodies.push(c);
      }
    }
  }

  land(b, s, at, speed, beat, spb, g, m) {
    if (m.floaty) { b.v[1] = 0.25 * speed + 0.2; return; }
    if (speed > 0.3) this.hit(b, s, at, clamp(speed / 4.5));
    b.bounces++;
    if (b.box && b.settle) { b.q = b.settle; b.settle = null; b.p[1] = at[1] + b.r; }
    if (b.bounces > b.life && this.leave(b, beat, spb, Math.max(1.5, g))) return;
    // Pick the beat to come down on: big arcs, but never higher than the room.
    const room = Math.min(this.box.top - 0.55 - at[1] - b.r, this.above(b.p[0], b.p[2]) * 1.05); let k = this.R.pick(m.slow ? [2, 4] : m.lively > 0.7 ? [1, 2, 2, 3] : [1, 2, 2]);
    const near = Math.round(beat), base = Math.abs(beat - near) < 0.3 ? near : Math.ceil(beat);
    let tau = (base + k - beat) * spb; while (k > 1 && (g * tau * tau) / 8 > room) { k--; tau = (base + k - beat) * spb; }
    if (tau < 0.22) tau += spb;
    if (!m.locked) tau *= 0.85 + 0.3 * this.R();
    let x = b.p[0] + b.v[0] * 0.8 * tau + (this.R() - 0.5) * 0.9, z = b.p[2] + b.v[2] * 0.8 * tau + (this.R() - 0.5) * 0.7; const X = this.box;
    // Glancing off a wall on the way is welcome. Landing outside the light is not.
    if (x < X.x0 + b.r || x > X.x1 - b.r || z > X.z1 - b.r || (z < X.z0 + b.r && this.R() < 0.5)) [x, z] = this.spot(b.r);
    if (this.sight && !this.sight.seen([x, this.under(x, z) + b.r, z], b.r * 0.4)) [x, z] = this.spot(b.r);
    this.aim(b, [x, this.under(x, z) + b.r, z], tau, Math.max(1.2, g));
  }

  /**
   * Bodies meet in three dimensions, with mass and friction. High in the air they knock
   * each other off course; each then has its fall nudged, by a few percent, so that it
   * still comes down on a beat. Near the ground they only shove sideways.
   */
  separate(beat = 0, spb = 0.5, g = GRAVITY, locked = false) {
    const B = this.bodies;
    const retime = (b) => { // the nearest beat this fall could plausibly end on
      const y = b.p[1] - this.under(b.p[0], b.p[2]) - b.r; if (g < 1.5 || y < 0.05) return; const t = (b.v[1] + Math.sqrt(Math.max(0, b.v[1] * b.v[1] + 2 * g * y))) / g, want = (Math.max(1, Math.round(beat + t / spb - Math.floor(beat))) + Math.floor(beat) - beat) * spb; if (want > 0.12 && Math.abs(want - t) < 0.55 * spb) b.v[1] = 0.5 * g * want - y / want;
    };
    for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) {
      const a = B[i], b = B[j]; if (a.pass >= 0 || b.pass >= 0) continue;
      const d = sub(b.p, a.p), R = (a.r * (a.box ? 1.2 : 1) + b.r * (b.box ? 1.2 : 1)), l = len(d); if (l >= R || l < 1e-5) continue;
      const high = Math.min(a.p[1] - this.under(a.p[0], a.p[2]) - a.r, b.p[1] - this.under(b.p[0], b.p[2]) - b.r) > 0.14;
      let n = high ? [...d] : [d[0], 0, d[2]]; if (len(n) < 1e-4) n = [1, 0, 0]; n = norm(n);
      const ma = a.r ** 3, mb = b.r ** 3, push = (R - l) * 0.5; a.p = mad(a.p, n, (-push * mb) / (ma + mb)); b.p = mad(b.p, n, (push * ma) / (ma + mb));
      const vn = dot(sub(b.v, a.v), n); if (vn >= 0) continue;
      const J = (-1.85 * vn) / (1 / ma + 1 / mb); a.v = mad(a.v, n, -J / ma); b.v = mad(b.v, n, J / mb);
      { // rub: surfaces sliding past each other at the contact turn into spin
        const rv = sub(add(b.v, cross(b.w, mul(n, -b.r))), add(a.v, cross(a.w, mul(n, a.r)))), tv = mad(rv, n, -dot(rv, n)), tl = len(tv); if (tl > 1e-3) { const jt = Math.min(0.35 * J, tl / (3.5 * (1 / ma + 1 / mb))), u = mul(tv, -1 / tl); a.w = mad(a.w, cross(mul(n, a.r), u), -jt / (0.4 * ma * a.r * a.r)); b.w = mad(b.w, cross(mul(n, -b.r), u), jt / (0.4 * mb * b.r * b.r)); }
        const k = clamp(-vn / 5); for (const [q, sg] of [[a, 1], [b, -1]]) { const wl = len(q.w); if (wl > 22) q.w = mul(q.w, 22 / wl); if (k > 0.12) { q.squash = Math.max(q.squash, 0.26 * k / (0.6 + q.r * 2.2)); q.sqN = mul(n, sg); q.sqV = 0; } }
      }
      if (high && locked) { retime(a); retime(b); }
      if (-vn > 0.9) { a.glow = Math.max(a.glow, 0.5); b.glow = Math.max(b.glow, 0.5); }
    }
  }

  /** Everything the shader needs, as flat arrays. */
  pack(out = {}) {
    const P = (out.uBP ||= new Float32Array(MAX_BODIES * 4)), Q = (out.uBQ ||= new Float32Array(MAX_BODIES * 4)), M = (out.uBM ||= new Float32Array(MAX_BODIES * 4)), C = (out.uCt ||= new Float32Array(MAX_HITS * 4)), S = (out.uCs ||= new Float32Array(MAX_HITS * 4)), D = (out.uPt ||= new Float32Array(MAX_PORTALS * 4)), E = (out.uPi ||= new Float32Array(MAX_PORTALS * 4)), Z = (out.uBS ||= new Float32Array(MAX_BODIES * 4));
    const n = Math.min(MAX_BODIES, this.bodies.length);
    for (let i = 0; i < n; i++) { const b = this.bodies[i]; P.set([...b.p, b.r], i * 4); Q.set(b.q, i * 4); M.set([b.box ? 1 : 0, b.hue, b.glow, 0], i * 4); Z.set([...b.sqN, b.squash], i * 4); }
    this.hits.forEach((q, i) => { C.set([...q.p, q.t], i * 4); S.set([q.s, q.hue, q.on, 0], i * 4); });
    this.portals.forEach((q, i) => { const o = clamp(q.t / 0.16) * clamp((q.hold + 0.45 - q.t) / 0.4), e = o * (2 - o) * (1 + 0.25 * Math.sin(Math.min(1, q.t / 0.3) * Math.PI)); D.set([...q.c, q.r * e], i * 4); E.set([q.on, q.hue, q.t, 0], i * 4); });
    return Object.assign(out, { uBN: n, uCN: this.hits.length, uPN: this.portals.length });
  }
}
