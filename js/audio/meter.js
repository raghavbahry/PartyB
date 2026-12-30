// The sense of time. Takes the network's fifty guesses a second ("this instant feels
// like a beat", "like the first beat of a bar") and works out where in the bar the
// music is, how fast it is going, and when the next beat will land.
//
// Every tempo from a slow ballad to drum and bass, in bars of three and four, is
// followed at the same time; the evidence decides which one is right. On top sits a
// steady clock that only ever moves a little, unless the music really has changed.

import { clamp, fract, lerp, mod } from '../core/math.js';

const FPS = 100;             // two steps for each guess, fine enough for 215 BPM
const ZONE = 16;             // the first sixteenth of a beat is "on the beat"
const METRES = [4, 3];

export class Meter {
  constructor({ minBpm = 54, maxBpm = 215, supple = 110, centre = 118, spread = 0.52, trust = 0.58, doubt = 4e-8, patience = 1.2, bass = 0.8 } = {}) {
    this.lo = Math.floor((60 * FPS) / maxBpm); this.hi = Math.ceil((60 * FPS) / minBpm); this.opts = { minBpm, maxBpm, trust, doubt, patience, bass };
    this.R = this.hi - this.lo + 1;
    // Chance of moving from one tempo to another between two beats: people do push and
    // pull, but not by much.
    this.jump = [];
    for (let to = 0; to < this.R; to++) {
      const row = []; for (let from = Math.max(0, to - 14); from <= Math.min(this.R - 1, to + 14); from++) { const p = Math.exp(-supple * Math.abs((to + this.lo) / (from + this.lo) - 1)); if (p > 1e-5) row.push([from, p]); }
      this.jump.push(row);
    }
    for (let from = 0; from < this.R; from++) { let s = 0; for (const r of this.jump) for (const e of r) if (e[0] === from) s += e[1]; for (const r of this.jump) for (const e of r) if (e[0] === from) e[1] /= s; }
    this.taste = Float64Array.from({ length: this.R }, (_, i) => { const bpm = (60 * FPS) / (i + this.lo); return Math.exp(-0.5 * (Math.log2(bpm / centre) / spread) ** 2); });
    this.reset();
  }

  reset() {
    // lanes[metre][beat][tempo] is a ring; `at` says where its beat zone starts.
    this.lanes = METRES.map((m) => Array.from({ length: m }, () => Array.from({ length: this.R }, (_, i) => new Float64Array(i + this.lo).fill(this.taste[i] / (m * (i + this.lo))))));
    this.at = new Int32Array(this.R);
    this.last = [0, 0, 0.33]; this.t = 0; this.n = 0;
    this.bpm = 0; this.beatPos = 0; this.bar = 4; this.one = 0; this.conf = 0; this.sure = 0;
    this.off = 0; this.age = 0; this.floating = 0; this.seen = []; this.metreVote = 0; this.oneVote = 0; this.map = null; this.heard = 0;
  }

  /** One guess from the network, for time t in seconds. */
  feed(t, beat, down, low = 0.33) {
    const [pb, pd, pl] = this.last; this.last = [beat, down, low];
    this.heard = lerp(this.heard, Math.max(beat, down), 0.02);
    if (this.t && t - this.t > 0.5) this.t = 0;                      // the sound stopped and came back
    this.#step((pb + beat) / 2, (pd + down) / 2, (pl + low) / 2); this.#step(beat, down, low);
    this.#clock(t);
    this.t = t;
  }

  /** Move every hypothesis on by a hundredth of a second and weigh it. */
  #step(b, d, l) {
    const { R, lo, at, lanes, jump } = this, non = Math.max(0.02, 1 - b - d) / (ZONE - 1), y = this.opts.trust, kick = Math.exp(this.opts.bass * (Math.min(l, 2.2) - 0.33)), gb = kick * ((b + 0.004) / non) ** y, gd = kick * ((d + 0.004) / non) ** y;
    // Beats that end now hand over to the next beat, at the same tempo or a little off it.
    const born = (this.born ||= METRES.map((m) => Array.from({ length: m }, () => new Float64Array(R))));
    lanes.forEach((L, mi) => {
      const m = METRES[mi];
      for (let k = 0; k < m; k++) {
        const src = L[(k + m - 1) % m], out = born[mi][k], ends = (this.ends ||= new Float64Array(R));
        for (let i = 0; i < R; i++) { const n = i + lo; ends[i] = src[i][(at[i] + n - 1) % n]; }
        for (let i = 0; i < R; i++) { let s = 0; for (const [f, p] of jump[i]) s += ends[f] * p; out[i] = s; }
      }
    });
    for (let i = 0; i < R; i++) at[i] = (at[i] + i + lo - 1) % (i + lo);   // the ring turns, nothing is copied
    let sum = 0;
    lanes.forEach((L, mi) => {
      for (let k = 0; k < L.length; k++) {
        const g = k ? gb : gd;
        for (let i = 0; i < R; i++) { const n = i + lo, a = L[k][i], z = Math.max(1, Math.round(n / ZONE)); a[at[i]] = born[mi][k][i]; for (let j = 0; j < z; j++) a[(at[i] + j) % n] *= g; }
      }
    });
    if (++this.n % 8) return;
    lanes.forEach((L) => L.forEach((r) => r.forEach((a) => { for (let j = 0; j < a.length; j++) sum += a[j]; })));
    // A little doubt is always kept, so a new song can be believed quickly.
    const s = 1 / (sum + 1e-300); lanes.forEach((L) => L.forEach((r) => r.forEach((a, i) => { const e = (this.opts.doubt * this.taste[i]) / a.length; for (let j = 0; j < a.length; j++) a[j] = a[j] * s + e; })));
  }

  /** The most likely tempo, bar and place in it, from everything still in the running. */
  #best() {
    const { lanes, R, lo, at } = this; const mass = METRES.map(() => new Float64Array(R)); const tot = [0, 0]; let all = 0;
    lanes.forEach((L, mi) => L.forEach((r) => r.forEach((a, i) => { let s = 0; for (let j = 0; j < a.length; j++) s += a[j]; mass[mi][i] += s; tot[mi] += s; all += s; })));
    let bi = 0, bv = -1; const tempo = new Float64Array(R);
    for (let i = 0; i < R; i++) tempo[i] = mass[0][i] + mass[1][i];
    for (let i = 0; i < R; i++) { const v = (tempo[i - 1] || 0) + tempo[i] + (tempo[i + 1] || 0); if (v > bv) { bv = v; bi = i; } }
    const mi = tot[1] > tot[0] ? 1 : 0, L = lanes[mi], m = METRES[mi];
    // Average the place in the bar as an angle over tempos near the winner.
    let x = 0, y = 0, w = 0, tw = 0, bx = 0, by = 0; const beatMass = new Float64Array(m);
    for (let i = Math.max(0, bi - 2); i <= Math.min(R - 1, bi + 2); i++) for (let k = 0; k < m; k++) { const a = L[k][i], n = a.length; for (let j = 0; j < n; j++) { const v = a[(at[i] + j) % n]; if (v < 1e-9) continue; const p = j / n, f = 2 * Math.PI * p; x += v * Math.cos(f); y += v * Math.sin(f); const g = (2 * Math.PI * (k + p)) / m; bx += v * Math.cos(g); by += v * Math.sin(g); w += v; tw += v * n; beatMass[k] += v; } }
    const phase = fract(Math.atan2(y, x) / (2 * Math.PI)), barPos = fract(Math.atan2(by, bx) / (2 * Math.PI)) * m;
    return { bpm: (60 * FPS) / (tw / w), phase, barPos, metre: m, metreSure: tot[mi] / all, tempoSure: bv / all, tight: Math.hypot(x, y) / w, barTight: Math.hypot(bx, by) / w };
  }

  #clock(t) {
    const dt = this.t ? t - this.t : 0;
    if (this.bpm) this.beatPos += (dt * this.bpm) / 60;
    this.#collect(t);
    if (this.n % 8 >= 2) return;
    const m = this.map = this.#best();
    const good = m.tempoSure * m.tight; this.sure = lerp(this.sure, good, 0.15); this.conf = clamp(this.sure * 1.25);
    if (this.hold) return;
    if (!this.bpm) { if (good > 0.35 && this.n > 200) { this.bpm = m.bpm; this.beatPos = Math.round(m.barPos - m.phase) + m.phase; this.bar = m.metre; this.one = 0; this.age = 0; this.born = this.born; this.seen = []; } return; }
    const T = 60 / this.bpm, err = mod(m.phase - this.beatPos + 0.5, 1) - 0.5, ratio = m.bpm / this.bpm;
    this.age += 0.08;
    const near = Math.abs(ratio - 1) < 0.045, close = Math.abs(err) < 0.17;
    if (near && close) { this.off = Math.max(0, this.off - 2); if (this.seen.length < 6) { this.beatPos += err * 0.12; this.bpm = lerp(this.bpm, m.bpm, 0.06); } }
    else if (good > 0.45) {
      // The evidence points somewhere else. Small slips are pulled in; a different tempo or
      // the other side of the beat has to insist for a moment, longer once we are settled.
      this.off += good;
      if (this.off > (this.age > 12 ? 26 : 13) * this.opts.patience * Math.min(1.4, T / 0.5) * (this.floating ? 9 : 1)) {
        const before = this.bpm; this.beatPos = Math.round(this.beatPos - m.phase) + m.phase; this.bpm = m.bpm; this.seen = []; this.off = 0;
        if (Math.abs(before / m.bpm - 1) > 0.045) { this.age = 0; this.onjump?.(m.bpm, before); }
        this.one = mod(Math.round(this.beatPos - m.barPos), m.metre); this.bar = m.metre;
      }
    }
    // Which beat is the one, and are there three of them or four?
    if (this.locked) return;
    if (m.metre !== this.bar) { this.metreVote += m.metreSure - 0.5; if (this.metreVote > 16) { this.bar = m.metre; this.metreVote = 0; this.oneVote = 99; } } else this.metreVote = Math.max(0, this.metreVote - 1);
    if (m.metre === this.bar && m.barTight > 0.55) {
      const one = mod(Math.round(this.beatPos - m.barPos), this.bar);
      if (one !== mod(this.one, this.bar)) { this.oneVote += m.barTight; if (this.oneVote > (this.age > 12 ? 30 : 12)) { this.one = one; this.oneVote = 0; } } else this.oneVote = Math.max(0, this.oneVote - 2);
    }
  }

  /**
   * Polish. After each beat has passed, look at exactly when it was heard, and fit a
   * straight line through the recent ones: steady for machines, supple for people.
   */
  #collect(t) {
    const h = (this.trace ||= []); h.push([t, this.last[0] + this.last[1]]); if (h.length > 60) h.shift();
    if (!this.bpm) return;
    const T = 60 / this.bpm, late = 0.08, passed = Math.floor(this.beatPos - late / T);
    if (passed === this.done) return; this.done = passed;
    const due = t - (this.beatPos - passed) * T, r = Math.min(0.09, T * 0.2); let bw = 0, bt = 0;
    for (let i = 1; i < h.length - 1; i++) { const [q, v] = h[i]; if (Math.abs(q - due) > r || v < h[i - 1][1] || v < h[i + 1][1] || v <= bw) continue; const a = h[i - 1][1], c = h[i + 1][1], den = a - 2 * v + c; bw = v; bt = q + (den < -1e-9 ? clamp((0.5 * (a - c)) / den, -0.5, 0.5) : 0) * (h[i + 1][0] - h[i][0]); }
    const fine = this.refine?.(due, r);                                // a drum hit is a sharper ruler than the network
    if (fine) { bt = bw > 0.05 ? lerp(bt, fine.t, fine.w) : fine.t; bw = Math.max(bw, fine.w * 0.6); }
    if (bw < 0.06) return;
    const S = this.seen; S.push([passed, bt, bw]); if (S.length > 40) S.shift();
    if (S.length < 5) return;
    const fit = (len, forget) => {
      let w = 0, x = 0, y = 0, xx = 0, xy = 0; const o = passed;
      for (let i = Math.max(0, S.length - len); i < S.length; i++) { const [n, q, v] = S[i], k = v * forget ** (o - n), a = n - o, b = q - bt; w += k; x += k * a; y += k * b; xx += k * a * a; xy += k * a * b; }
      const den = w * xx - x * x; if (den < 1e-9) return null; const s = (w * xy - x * y) / den, c = (y - s * x) / w;
      let e = 0, ew = 0; for (let i = Math.max(0, S.length - 6); i < S.length; i++) { const [n, q, v] = S[i]; e += v * Math.abs(q - bt - c - s * (n - o)); ew += v; }
      return { T: s, at: bt + c, e: e / ew };
    };
    const slow = fit(40, 0.965), quick = fit(9, 0.8); if (!quick || !slow) return;
    const f = slow.e < quick.e + 0.006 || S.length < 9 ? slow : quick; this.loose = f.e;
    if (Math.abs(f.T / T - 1) > 0.05) return;
    if (this.floating) { const k = 60 / f.T / this.floating; if (Math.abs(k - 1) > 0.012) return; } // a pad cannot tell the time; the record is still running at the speed it was
    this.bpm = lerp(this.bpm, 60 / f.T, this.floating ? 0.12 : 0.5);
    const want = passed + (t - f.at) / f.T, err = want - this.beatPos;
    if (Math.abs(err) < 0.2) this.beatPos += err * (this.floating ? 0.15 : 0.5);
  }

  /** The floor has dropped out: keep the tempo it had. Call with false when it is back. */
  float(on) { if (!!this.floating === on) return; this.floating = on && this.age > 6 ? this.bpm : 0; this.off = 0; if (!on) this.seen = this.seen.slice(-6); }
  /** The beat is here, now. */
  strike(t) { const p = this.beatAt(t), n = Math.round(p); this.beatPos += n - p; this.seen = []; this.off = 0; return n; }

  beatAt(t) { return this.beatPos + ((t - this.t) * this.bpm) / 60; }
}
