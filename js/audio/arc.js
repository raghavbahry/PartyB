// The shape of a dance record: the floor goes, something hangs in the air, the floor lands.
//
// Listening for a loud kick on every beat finds the drop in a festival track and misses it
// nearly everywhere else. In deep and Afro house the kick is soft, buried under shakers and
// congas, and nothing announces it. In UK club music the drop is two-step or half-time and
// lands on one or two beats a bar, under a bass that was not there before.
//
// What all of them share is weight. So this learns what the bottom of the room feels like
// when a track is full, in level and in punch, and then only asks two questions, whatever
// the pattern: has that gone, and is it back?

import { clamp, fract, lerp, mod, smoothstep } from '../core/math.js';

const N = 2048, dB = (x) => 10 * Math.log10(x + 1e-12);

export class Arc {
  constructor(rate) { this.rate = rate; this.reset(); }

  reset() {
    this.e = new Float64Array(N); this.p = new Float64Array(N); this.t = new Float64Array(N); this.s = new Float64Array(N); this.m = new Float64Array(N); this.idle = 0.13; this.n = 0; // running sums, so any window is one subtraction
    this.full = null; // { level, punch, peak } of a full floor in this room
    this.hollow = false; this.floored = false; this.from = 0; this.fromBeat = 0; this.body = 0;
    this.top = -120; this.beatTop = -120; this.under = -120; this.beat = -1; this.good = 0; this.poor = 0; this.steady = 0; this.trial = null; this.first = null; this.last = -120; this.birth = 0; this.landed = -99; this.fickle = 0; this.need = 0.19;
  }

  /** A different song: it has not shown its own floor yet, but the room is the same room. */
  song(beat) { this.fickle = 0; if (this.hollow) { this.floored = false; this.fromBeat = beat; this.steady = 0; } this.birth = beat; this.first = null; }

  mean(a, hops) { const h = Math.min(Math.round(hops), this.n - 1, N - 2); if (h < 1) return 0; return (a[this.n % N] - a[(this.n - h) % N]) / h; }

  /** How much of the floor is there over the last few beats: 1 is all of it. */
  weight(hops) {
    const F = this.full; if (!F) return 0;
    const e = dB(this.mean(this.e, hops)), low = clamp(1 + (e - F.level) / 9), deep = clamp(1.25 + (dB(this.mean(this.s, hops)) - F.sub) / 9); // congas can fill the space a kick left, but not underneath it
    const tilt = clamp(1.15 + (e - dB(this.mean(this.m, hops)) - F.tilt) / 9), idle = Math.min(this.idle, F.punch * 0.8);                // when the floor goes, the tune stays: this one does not care how loud the room is
    return 0.36 * Math.min(low, 0.45 * low + 0.55 * deep) + 0.22 * tilt + 0.42 * clamp((this.mean(this.p, hops) - idle) / (F.punch * 0.93 - idle));
  }

  /**
   * One reading. `now` = { time, beat, bpm, one (beats since the last bar began), low, total,
   * punch, kicks (share of beats with a kick on them), quiet }. Returns what just happened, or null.
   */
  hear(now) {
    const i = this.n % N, j = (this.n + 1) % N; this.e[j] = this.e[i] + now.low; this.p[j] = this.p[i] + now.punch; this.t[j] = this.t[i] + now.total; this.s[j] = this.s[i] + now.sub; this.m[j] = this.m[i] + now.tune; this.n++;
    this.need = now.club ? 0.15 : 0.185;
    if (now.quiet || !now.bpm) { this.trial = null; this.first = null; return null; }
    const T = (this.rate * 60) / now.bpm, level = dB(now.low), peak = Math.max(level, this.last), hit = now.punch > 0.24 && level > this.last - 1; this.last = level;
    this.top = Math.max(this.top, level);
    const idx = Math.floor(now.beat + 0.12); let out = null;
    if (idx !== this.beat) { this.beat = idx; this.beatTop = this.top; this.top = level; out = this.#beat(now, T); }
    if (out) return out;
    if (this.trial) return this.#prove(now, T);
    return this.#landing(now, T, peak, hit);
  }

  #beat(now, T) {
    if (this.n < T * 5) return null;
    const a = dB(this.mean(this.e, T * 4)), p = this.mean(this.p, T * 4), share = a - dB(this.mean(this.t, T * 4)), F = this.full;
    if (!F) { // nothing to compare with yet: is this simply what a full floor sounds like?
      this.under = lerp(this.under < -110 ? this.beatTop : this.under, this.beatTop, 0.2);
      this.steady = (p > 0.175 && share > -15) || (p > 0.15 && share > -11) ? this.steady + 1 : 0;
      if (this.steady >= 8) { this.full = { level: a, sub: dB(this.mean(this.s, T * 4)), tilt: Math.min(2, a - dB(this.mean(this.m, T * 4))), punch: p, peak: this.beatTop, kicks: now.kicks }; this.floored = p > this.need; this.hollow = false; this.steady = 0; }
      return null;
    }
    this.fickle *= 0.988;
    const w4 = this.weight(T * 4), w2 = this.weight(T * 2), w1 = this.weight(T); this.body = lerp(this.body, w2, 0.5);
    if (!this.hollow) {
      // it learns a heavier floor quickly and forgets one slowly
      const learn = (k, v, up, down) => { F[k] += (v - F[k]) * (v > F[k] ? up : down); };
      if (w4 > 0.78) { learn('level', a, 0.14, 0.06); learn('sub', dB(this.mean(this.s, T * 4)), 0.14, 0.06); learn('tilt', Math.min(2, a - dB(this.mean(this.m, T * 4))), 0.08, 0.1); learn('punch', p, 0.1, 0.06); learn('peak', this.beatTop, 0.12, 0.06); learn('kicks', now.kicks, 0.08, 0.08); this.good++; if (this.good > 3 && F.punch > this.need) this.floored = true; }
      const young = now.beat - this.landed, deep = w2 < 0.36 && young > 3, gone = F.kicks > 0.8 ? 0.45 * clamp(1 - now.kicks / 0.6) : 0, soft = w4 * (1 - gone) < 0.66 && this.weight(T * 8) * (1 - gone) < 0.78 && young > 7; // where every beat had a kick on it, its absence counts as much as the weight
      this.poor = deep || soft ? this.poor + 1 : 0; // a bass line with holes in it teaches it patience
      if (this.poor >= (deep ? 1 : 3) + Math.round(this.fickle * 2)) {
        const back = deep ? 2 : 6; this.hollow = true; this.poor = 0; this.steady = 0; this.good = 0; this.depth = w2; this.from = now.time - (back * T) / this.rate; this.fromBeat = Math.round(now.beat - back); this.under = this.beatTop; this.first = null;
        return this.floored ? { type: 'leave', from: this.from } : null;
      }
      return null;
    }
    this.under = lerp(this.under, this.beatTop, this.beatTop > this.under ? 0.1 : 0.35); this.depth = Math.min(this.depth, w2); if (a < F.level - 7 && now.beat - this.fromBeat > 6) this.idle = lerp(this.idle, clamp(p, 0.08, F.punch * 0.8), 0.1); // what this room sounds like with nobody hitting anything
    // A song with less bass than the last one is not a breakdown that lasts for ever.
    const age = now.beat - this.fromBeat, beating = p > 0.175 && (now.kicks > 0.62 || p > 0.2) && share > -18, young = now.beat - this.birth < 64; this.steady = beating && w4 > (young ? 0.4 : 0.64) ? this.steady + 1 : Math.max(0, this.steady - 2);
    if (this.steady >= (young ? 12 : 40) || (age > 128 && beating)) { this.full = { level: a, sub: dB(this.mean(this.s, T * 4)), tilt: Math.min(2, a - dB(this.mean(this.m, T * 4))), punch: p, peak: this.beatTop, kicks: now.kicks }; this.hollow = false; this.floored = true; this.steady = 0; return { type: 'settle' }; }
    if (this.floored && age > 144) this.floored = false; // this is not a breakdown any more, it is a quiet song
    const solid = F.kicks < 0.8 || now.kicks > 0.45, past = age - Math.round(age / 16) * 16; if (age > 14 && past > 0.4 && past < 2 && w1 > 0.86 && solid) return this.#land(now, T, 1, 6); // it came back without an attack to catch it by, but where one would
    if (w2 > 0.84 && w1 > 0.74 && solid) return this.#land(now, T, 2, 6);
    return null;
  }

  #landing(now, T, peak, hit) {
    if (!hit) return null;
    const F = this.full, near = now.beat - Math.round(now.beat), on = Math.abs(near) < 0.2, b = Math.round(now.beat), one = on && mod(b - now.origin, now.bar) === 0;
    if (!F) { // the very first arrival of the night
      if (this.n > T * 12 && peak > this.under + 11 && now.beat - this.birth > 7) { const quick = peak > this.under + 14 && now.beat - this.birth > 15; this.trial = { cold: true, quick, beat: now.beat, time: now.time, before: dB(this.mean(this.e, T * 8)), jump: peak - this.under }; return quick && { type: 'land', beats: now.beat - this.birth, jump: peak - this.under, on: true, cold: true }; }
      return null;
    }
    if (!this.hollow || (F.kicks > 0.8 && !now.kick && this.under > F.peak - 9)) return null; // the bass kept going: only the kick itself will do
    const age = now.beat - this.fromBeat, even = on && age > 7 && Math.abs(age - Math.round(age / 16) * 16) < 1.6, easy = (one ? 1 : 0) + (even ? 1 : 0);
    if (peak < F.peak - 4 - easy * 1.2 || peak < this.under + Math.max(5.5 - easy * 1.3, this.depth > 0.36 ? 4.6 : 3)) return null;
    // On the first beat of a bar this is it. Anywhere else it may be a fill: wait for the next one.
    if (!easy || age < 1.5) { const f = this.first; if (!f || now.beat - f > 2.3) { this.first = now.beat; return null; } if (now.beat - f < 0.7) return null; }
    return this.#land(now, T, 0, peak - this.under);
  }

  #land(now, T, late, jump) {
    // It thinned out for a bar or two, or this song's bass line simply has holes in it: nobody would call that a drop.
    const beats = now.beat - late - this.fromBeat, short = beats < 14; if (short) this.fickle = Math.min(4, this.fickle + 1);
    if ((short && (this.depth > 0.36 || jump < 6 || this.fickle > 1.6 || now.beat - this.landed < 24)) || (!this.floored && this.full.punch < this.need && (short || jump < 8))) { this.hollow = false; this.good = 0; this.poor = 0; this.first = null; this.landed = now.beat; return { type: 'settle' }; }
    this.landed = now.beat - late; this.trial = late ? null : { beat: now.beat, time: now.time, from: this.from, fromBeat: this.fromBeat, was: this.floored }; this.hollow = false; this.good = 0; this.poor = 0; this.first = null; this.floored = this.floored || this.full.punch > this.need;
  return { type: 'land', beats, jump, late, on: Math.abs(now.beat - Math.round(now.beat)) < 0.2 };
  }

  /** One thump in a breakdown is not a drop. Two beats later we know. */
  #prove(now, T) {
    const R = this.trial, d = now.beat - R.beat; if (d < 1.9) return null;
    if (R.cold) {
      const a = dB(this.mean(this.e, T * 1.9)), p = this.mean(this.p, T * 1.9); if (d < 3.9 && !(a > R.before + 7 && p > 0.16)) return null;
      this.trial = null; if (a > R.before + 7 && p > 0.15) { this.full = { level: a, sub: dB(this.mean(this.s, T * 4)), tilt: Math.min(2, a - dB(this.mean(this.m, T * 4))), punch: p, peak: this.beatTop, kicks: now.kicks }; this.hollow = false; this.floored = p > this.need; return R.quick ? null : { type: 'land', beats: R.beat - this.birth, jump: R.jump, late: d, on: false }; } return R.quick ? { type: 'fake' } : null;
    }
    const w = this.weight(T * 1.9); if (w > 0.58) { this.trial = null; return null; }
    if (d < 3 && w > 0.4) return null;
    this.trial = null; this.hollow = true; this.from = R.from; this.fromBeat = R.fromBeat; this.floored = R.was; return { type: 'fake', from: R.from };
  }

  /** Records are built in blocks of eight bars. How many beats until the next place a drop could land, and how likely it is. */
  due(beat, bar = 4) {
    if (!this.hollow) return { beats: 99, odds: 0 };
    const age = beat - this.fromBeat, block = bar * 4, next = (Math.floor(age / block) + 1) * block, k = Math.round(next / block);
    return { beats: next - age, odds: age < block * 0.6 ? 0.1 : k % 4 === 0 ? 0.95 : k % 2 === 0 ? 0.8 : 0.4 };
  }
}
