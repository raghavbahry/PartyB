// The music brain. Pure JavaScript, no browser APIs, so the same code that runs
// at the party runs in the tests against tracks with a known answer.
//
//   samples -> spectrum -> onsets -> tempo -> beat clock -> bars and phrases
//                       -> tonality                      -> break / build / drop
//                       -> loudness, weight, sparkle     -> verse / chorus
//   networks (nets.js, in a worker) -> beats for any music -> the clock (meter.js)
//                                   -> what kind of music  -> palate.js
//
// With the networks running it follows anything with a pulse, drums or no drums. If they
// cannot load, the part that listens for kicks still runs a club night by itself.
//
// The beat clock is predictive. Once locked it knows when the next kick lands,
// which lets the renderer run early enough to cancel a slow wireless projector.

import { clamp, fract, lerp, mod, smoothstep } from '../core/math.js';
import { FFTPlan } from './fft.js';
import { Meter } from './meter.js';
import { Palate } from './palate.js';
import { Arc } from './arc.js';

export const HOP = 512;
const FFT = 2048;
const FFT_LONG = 8192;
export const SPECTRUM_BANDS = 64;

/** Running mean and deviation, used for adaptive thresholds. */
class Stats {
  constructor(tau, rate) { this.k = 1 - Math.exp(-1 / (tau * rate)); this.m = 0; this.v = 0; }
  push(x) {
    const d = x - this.m;
    this.m += this.k * d;
    this.v += this.k * (d * d - this.v);
  }
  get sd() { return Math.sqrt(this.v); }
}

const BANDS = {
  sub: [25, 60, 0.35], kick: [45, 120, 0.4], low: [110, 260, 0.22], lowmid: [260, 650, 0.12],
  mid: [650, 2200, 0.06], high: [2200, 6500, 0.022], air: [6500, 15000, 0.008],
};
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
export const NOTES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];

export class Brain {
  constructor(sampleRate = 48000, opts = {}) {
    this.sr = sampleRate;
    this.rate = sampleRate / HOP;
    this.opts = { minBpm: 88, maxBpm: 178, centreBpm: 130, sensitivity: 1, ...opts };
    this.reset();
  }

  reset() {
    const r = this.rate;
    this.ring = new Float32Array(FFT_LONG * 2);
    this.w = 0;
    this.time = 0;
    this.frames = 0;
    this.fft = new FFTPlan(FFT);
    this.fftL = new FFTPlan(FFT_LONG);
    this.mag = new Float32Array(FFT / 2);
    this.logm = new Float32Array(FFT / 2);
    this.hist = [0, 1, 2].map(() => new Float32Array(FFT / 2));
    this.magL = new Float32Array(FFT_LONG / 2);
    this.ref = 1e-4;
    this.longRef = 1e-4;
    this.quiet = 4;

    this.bands = {}; this.peak = {}; this.env = {};
    for (const k in BANDS) { this.bands[k] = 0; this.peak[k] = 1e-5; this.env[k] = 0; }
    this.spectrum = new Float32Array(SPECTRUM_BANDS);
    this.specEdges = [];
    for (let i = 0; i <= SPECTRUM_BANDS; i++) this.specEdges.push(30 * Math.pow(15000 / 30, i / SPECTRUM_BANDS));
    this.specPeak = new Float32Array(SPECTRUM_BANDS).fill(1e-4);

    // Time-domain low path: catches a kick about 10 ms after it starts.
    this.lp = [0, 0, 0, 0]; this.lpE = 0; this.lpSlow = 0;
    this.lpPeak = 0; this.lpPrev = 0; this.thump = 0; // how hard this room's kick hits the low path
    this.stats = { kick: new Stats(1.6, r), snare: new Stats(1.4, r), hat: new Stats(1.0, r) };
    this.last = { kick: -9, snare: -9, hat: -9 };
    this.pending = { kick: null, snare: null, hat: null };
    this.hits = { kick: 0, snare: 0, hat: 0 };

    this.N = Math.ceil(11 * r);
    this.onset = new Float32Array(this.N);
    this.onsetLow = new Float32Array(this.N);
    this.on = 0;
    this.normE = [0, 1, 2, 3].map(() => new Stats(5, r));
    const { minBpm, maxBpm } = this.opts;
    this.cand = [];
    for (let b = minBpm; b <= maxBpm; b += 0.25) this.cand.push(b);
    this.score = new Float32Array(this.cand.length);

    this.bpm = 0; this.conf = 0;
    this.beatPos = 0; this.beatIndex = 0;
    this.offCount = 0; this.rivalBpm = 0; this.rivalCount = 0;
    this.lockAge = 0;
    this.barScore = new Float32Array(4);
    this.barOffset = 0; this.barLocked = false;
    this.phraseOrigin = 0;
    this.beatSpec = new Float32Array(24); this.prevBeatSpec = new Float32Array(24); this.beatSpecN = 0;
    this.beatClap = 0;

    this.kickHist = [];
    this.kickPresence = 0;
    this.state = 'silence'; this.stateBeat = 0; this.stateTime = 0;
    this.breakFrom = 0;
    this.tension = 0;
    this.build = { hi0: 0, cen0: 0, loud0: 0 };
    this.trend = { hi: 0, cen: 0, loud: 0 };
    this.snareTimes = [];
    this.energy = 0; this.loud = 0; this.loudSlow = 0;
    this.centroid = 0; this.flat = 0;
    this.lead = 0.5; this.leadAmt = 0;
    this.chroma = new Float32Array(12); this.key = 9; this.major = false; this.keyConf = 0;
    this.verify = null;
    this.gapArmed = true;
    this.arc = new Arc(r); this.meter = new Meter(); this.heardAt = -99; this.barLen = 4; this.palate = new Palate(); this.turned = -99; this.meter.onjump = (now, was) => { const r = now / was; if (![0.5, 2 / 3, 0.75, 4 / 3, 1.5, 2].some((k) => Math.abs(r / k - 1) < 0.04)) this.turned = this.time; }; // counting the same beat in halves or thirds is not a new tempo
    this.log = []; this.lastRise = -999; this.calm = 0; this.tones = []; this.usual = undefined; this.sum = { l: 0, lo: 0, hi: 0, d: 0, n: 0 }; this.level = 0.5; this.drive = 0.5; this.driven = true; this.changedBeat = -99; this.lift = 0;
    this.events = [];
    this.wave = new Float32Array(512);
  }

  emit(type, data = {}) { this.events.push({ type, time: this.time, beat: this.beatPos, ...data }); }
  drain() { const e = this.events; this.events = []; return e; }

  /** One reading from the beat network, stamped with the moment it is about. */
  hear(t, beat, down, low) { if (this.quiet > 1.5) { beat *= 0.2; down *= 0.2; } this.meter.feed(t, beat, down, low); this.heardAt = this.time; }
  /** What the other network says this sounds like. */
  taste(tags) { if (this.quiet > 1) return; this.palate.add(tags, this); if (this.palate.fresh) this.#newSong(); }
  /** Nothing learnt from the last song holds for this one: whether it is built on a kick, what its verse sounds like, how far through a build it was. */
  #newSong() {
    this.songAt = this.time; this.arc.song(this.beatPos); this.driven = this.arc.floored; this.log = []; this.tones = []; this.usual = undefined; this.calm = 0; this.lastRise = this.beatPos; if (this.state === 'break' || this.state === 'build') this.#set('groove'); this.emit('song');
  }
  get style() { return this.palate.style; }
  /** True while the networks are at work and have found a pulse. */
  get following() { return this.meter.bpm > 0 && this.time - this.heardAt < 2; }

  /** Feed exactly HOP mono samples. `endTime` is the time of the last sample. */
  process(block, endTime) {
    const dt = HOP / this.sr;
    this.time = endTime ?? this.time + dt;
    this.frames++; if (this.meter.hold && this.time > (this.manualUntil || 0)) this.meter.hold = false;
    const { ring } = this;
    let rms = 0;
    const k1 = 1 - Math.exp((-2 * Math.PI * 150) / this.sr);
    let rise = 0, lpMax = 0;
    for (let i = 0; i < HOP; i++) {
      const x = block[i] || 0;
      ring[this.w] = x;
      this.w = (this.w + 1) % ring.length;
      rms += x * x;
      const l = this.lp;
      l[0] += k1 * (x - l[0]); l[1] += k1 * (l[0] - l[1]); l[2] += k1 * (l[1] - l[2]);
      this.lpE += (l[2] * l[2] - this.lpE) * 0.004;
      this.lpSlow += (this.lpE - this.lpSlow) * 0.0004;
      if ((i & 63) === 63) {
        const d = Math.log((this.lpE + 1e-9) / (this.lpSlow + 1e-9));
        if (d > rise) rise = d;
        if (this.lpE > lpMax) lpMax = this.lpE;
      }
    }
    this.lpPeak = Math.max(lpMax, this.lpPrev); this.lpPrev = lpMax;
    this.thump *= 1 - 1 / (this.rate * 90);
    rms = Math.sqrt(rms / HOP);
    this.wave.set(block.length === 512 ? block : block.subarray(0, 512));
    this.rms = rms;

    this.fft.mags(ring, this.w, this.mag);
    this.#levels(rms, dt);
    const flux = this.#flux(rise);
    this.#onsets(flux);
    this.#advance(dt);
    if (this.frames % Math.round(this.rate / 4) === 0 && this.time - this.heardAt > 2) this.#tempo();
    if (this.frames % 6 === 0) this.#tonality();
    this.#structure(dt);
    return this;
  }

  #levels(rms, dt) {
    const { mag } = this;
    const hz = this.sr / FFT;
    let total = 0, cen = 0, cw = 0;
    for (let i = 1; i < mag.length; i++) {
      const m = mag[i];
      total += m * m;
      const w = m * Math.sqrt(i * hz);
      cen += w * Math.log2(i * hz + 1); cw += w;
    }
    total = Math.sqrt(total);
    // Automatic gain: quick up, slow down, so a mic across the room still reads full scale.
    this.ref = Math.max(total, this.ref * Math.exp(-dt / 9), 3e-4);
    this.longRef = Math.max(total, this.longRef * Math.exp(-dt / 90), 3e-4);
    this.total = total;

    let geo = 0, ari = 0, n = 0;
    const a = Math.floor(1000 / hz), b = Math.floor(10000 / hz);
    for (let i = a; i < b; i++) { geo += Math.log(mag[i] + 1e-9); ari += mag[i]; n++; }
    this.flat = lerp(this.flat, clamp((Math.exp(geo / n) / (ari / n + 1e-9)) * 1.3), 0.08);

    for (const k in BANDS) {
      const [lo, hi, share] = BANDS[k];
      let s = 0;
      const i0 = Math.max(1, Math.floor(lo / hz)), i1 = Math.max(i0 + 1, Math.ceil(hi / hz));
      for (let i = i0; i < i1; i++) s += mag[i] * mag[i];
      s = Math.sqrt(s); (this.raw ||= {})[k] = s;
      this.peak[k] = Math.max(s, this.peak[k] * Math.exp(-dt / 12), this.ref * share);
      const v = clamp((s / this.peak[k]) * (this.quiet > 2 ? 0 : 1));
      this.bands[k] = v;
      this.env[k] = v > this.env[k] ? lerp(this.env[k], v, 0.75) : lerp(this.env[k], v, 1 - Math.exp(-dt / 0.11));
    }
    for (let i = 0; i < SPECTRUM_BANDS; i++) {
      const i0 = Math.max(1, Math.floor(this.specEdges[i] / hz)), i1 = Math.max(i0 + 1, Math.ceil(this.specEdges[i + 1] / hz));
      let s = 0;
      for (let j = i0; j < i1 && j < mag.length; j++) s = Math.max(s, mag[j]);
      this.specPeak[i] = Math.max(s, this.specPeak[i] * Math.exp(-dt / 10), this.ref * 0.004);
      const v = this.quiet > 2 ? 0 : Math.pow(s / this.specPeak[i], 0.8);
      this.spectrum[i] = v > this.spectrum[i] ? lerp(this.spectrum[i], v, 0.7) : lerp(this.spectrum[i], v, 1 - Math.exp(-dt / 0.12));
    }

    const loud = clamp(total / this.longRef);
    this.loud = lerp(this.loud, loud, 1 - Math.exp(-dt / 0.35));
    this.loudFast = lerp(this.loudFast || 0, loud, 1 - Math.exp(-dt / 0.05));
    this.loudSlow = lerp(this.loudSlow, loud, 1 - Math.exp(-dt / 8));
    const c = cw > 1e-6 ? clamp((cen / cw - 6) / 7) : 0;
    this.centroid = lerp(this.centroid, c, 1 - Math.exp(-dt / 0.25));

    // Silence is relative to how loud this room has been, not an absolute level.
    if (rms < 0.0006 || total < this.longRef * 0.035) this.quiet = Math.min(12, this.quiet + dt); else { if (this.quiet > 0.8) this.turned = this.time; this.quiet = Math.max(0, Math.min(4, this.quiet) - dt * 12); }

    // Lead line: the most prominent narrow peak between 250 Hz and 4 kHz.
    let best = 0, bi = 0, sum = 0;
    const l0 = Math.floor(250 / hz), l1 = Math.floor(4000 / hz);
    for (let i = l0; i < l1; i++) { const m = mag[i] * Math.sqrt(i); sum += m; if (m > best) { best = m; bi = i; } }
    const prom = clamp((best / (sum / (l1 - l0) + 1e-9) - 4) / 18);
    this.leadAmt = lerp(this.leadAmt, prom, 0.12);
    if (prom > 0.12) this.lead = lerp(this.lead, clamp(Math.log2((bi * hz) / 250) / 4), 0.3);
  }

  #flux(rise) {
    const { mag, logm, hist } = this;
    const g = 60 / this.ref;
    const hz = this.sr / FFT;
    const prev = hist[(this.frames + 1) % 3]; // two hops back: rides over window overlap
    let lo = 0, knock = 0, mid = 0, hi = 0;
    const b1 = Math.ceil(210 / hz), n1 = Math.floor(800 / hz), m0 = Math.floor(900 / hz), m1 = Math.floor(5000 / hz), h0 = Math.floor(7000 / hz), h1 = Math.min(mag.length, Math.floor(15000 / hz));
    for (let i = 1; i < mag.length; i++) {
      const v = Math.log1p(g * mag[i]);
      const d = v - prev[i];
      logm[i] = v;
      if (d > 0) { if (i <= b1) lo += d; else if (i <= n1) knock += d; else if (i >= m0 && i < m1) mid += d; else if (i >= h0 && i < h1) hi += d; }
    }
    hist[this.frames % 3].set(logm);
    return { low: (lo / b1) * 0.6 + clamp(rise / 2.2, 0, 1.5) * 0.9 * (this.quiet > 2 ? 0 : 1), knock: knock / (n1 - b1), mid: mid / (m1 - m0), high: hi / (h1 - h0) };
  }

  #onsets(flux) {
    const q = this.quiet > 2;
    const e = [flux.low, flux.mid, flux.high, flux.knock].map((x, i) => {
      const s = this.normE[i];
      s.push(x);
      return q ? 0 : clamp((x - s.m) / (s.sd + 0.02), 0, 5);
    });
    // A rolling bassline has low attacks too, sometimes louder than the kick. What
    // it lacks is the kick's pitch sweep and click, so the clock only trusts low
    // hits that also knock at 200-800 Hz and click above 900 Hz at that instant.
    const body = Math.cbrt(e[0] * e[3] * (0.25 + e[1]));
    this.onset[this.on % this.N] = body + 0.25 * e[0] + 0.35 * e[1] + 0.15 * e[2];
    this.onsetLow[this.on % this.N] = body;
    this.on++;
    this.flux = flux;

    const sens = this.opts.sensitivity;
    const pick = (name, x, floor, k, gap) => {
      const s = this.stats[name];
      const thr = Math.max(floor, s.m + (k / sens) * s.sd);
      const fire = !q && x > thr && this.time - this.last[name] > gap;
      s.push(x);
      this.hits[name] *= Math.exp(-1 / (this.rate * 0.13));
      if (!fire) return false;
      const strength = clamp((x - thr) / (3 * s.sd + 0.05) + 0.45);
      this.last[name] = this.time;
      this.hits[name] = Math.max(this.hits[name], strength);
      this.emit(name, { strength });
      return true;
    };
    // A real kick has low end that is loud right now, not only a rising edge.
    // "Loud" is judged against the kicks already heard in this room, so a clap roll
    // in a breakdown never passes for a kick, even on a mic with no bass.
    const hollow = this.state === 'break' || this.state === 'build';
    const solid = this.lpPeak > this.thump * (hollow ? 0.3 : 0.12) && Math.max(this.bands.kick, this.bands.low * 0.85) > 0.2;
    if (solid && pick('kick', flux.low, 0.28, 1.25, 0.2)) {
      this.thump = this.thump ? lerp(this.thump, this.lpPeak, hollow ? 0.02 : 0.1) : this.lpPeak;
      this.kickHist.push(this.time);
      if (this.kickHist.length > 32) this.kickHist.shift();
      this.kickJust = true;
    } else if (!solid) this.stats.kick.push(flux.low);
    if (pick('snare', flux.mid, 0.12, 1.7, 0.085)) {
      this.snareTimes.push(this.time);
      if (this.snareTimes.length > 64) this.snareTimes.shift();
    }
    pick('hat', flux.high, 0.12, 1.3, 0.06);
  }

  #at(buf, ago) {
    // Linear interpolation into the onset ring, `ago` frames in the past.
    const p = this.on - 1 - ago;
    if (p < 0 || ago >= this.N - 1) return 0;
    const i = Math.floor(p), f = p - i;
    const a = buf[i % this.N], b = buf[(i + 1) % this.N];
    return a + (b - a) * f;
  }

  #tempo() {
    const have = Math.min(this.on, this.N);
    if (have < this.rate * 2.5) return;
    // Autocorrelation of the onset curve, then a comb over eight beats: the long
    // lags are what make the tempo accurate to a fraction of a BPM.
    const maxLag = Math.min(Math.floor(have * 0.72), Math.ceil((this.rate * 60 * 8) / this.opts.minBpm));
    if (!this.acf || this.acf.length < maxLag + 2) this.acf = new Float32Array(this.N);
    const start = this.on - have;
    const lin = (this.linear ||= new Float32Array(this.N));
    let mean = 0;
    for (let i = 0; i < have; i++) { lin[i] = this.onset[(start + i) % this.N]; mean += lin[i]; }
    mean /= have;
    let zero = 0;
    for (let i = 0; i < have; i++) { lin[i] -= mean; zero += lin[i] * lin[i]; }
    if (zero < 1e-3) { this.conf *= 0.96; return; }
    for (let L = 0; L <= maxLag; L++) {
      let s = 0;
      for (let i = L; i < have; i++) s += lin[i] * lin[i - L];
      this.acf[L] = s / zero / (1 - (0.75 * L) / have);
    }
    const acfAt = (x) => { const i = Math.floor(x); return i + 1 > maxLag ? 0 : lerp(this.acf[i], this.acf[i + 1], x - i); };
    let best = -1, bi = 0;
    for (let c = 0; c < this.cand.length; c++) {
      const bpm = this.cand[c];
      const T = (this.rate * 60) / bpm;
      let s = 0, n = 0, off = 0;
      for (let k = 1; k <= 8; k++) {
        if (k * T > maxLag) break;
        const w = k === 1 || k === 2 || k === 4 || k === 8 ? 1.25 : 0.85;
        s += w * acfAt(k * T); off += w * acfAt((k - 0.5) * T); n += w;
      }
      if (n) { s /= n; off /= n; }
      const prior = Math.exp(-0.5 * (Math.log2(bpm / this.opts.centreBpm) / 0.33) ** 2);
      const v = Math.max(0, s - 0.35 * Math.max(0, off)) * prior;
      this.score[c] = lerp(this.score[c], v, 0.35);
      if (this.score[c] > best) { best = this.score[c]; bi = c; }
    }
    let bpm = this.cand[bi];
    if (bi > 0 && bi < this.cand.length - 1) {
      const a = this.score[bi - 1], b = this.score[bi], c = this.score[bi + 1];
      const d = a - 2 * b + c;
      if (d < -1e-9) bpm += 0.25 * 0.5 * ((a - c) / d);
    }
    const strength = clamp(best / 0.42);
    const steady = this.kickPresence > 0.35 || !this.bpm;

    if (!this.bpm) {
      if (strength > 0.25) { this.bpm = bpm; this.conf = strength * 0.5; this.#phase(1); }
      return;
    }
    if (this.manualUntil && this.time < this.manualUntil) { this.#phase(0.25); return; }
    if (!steady && this.lockAge > 6) {
      // Breakdown: trust the clock, not the pads. Techno does not change tempo here.
      this.conf = Math.max(this.conf * 0.998, 0.5);
      return;
    }
    const diff = Math.abs(bpm / this.bpm - 1);
    if (diff < 0.035) {
      this.bpm = lerp(this.bpm, bpm, this.lockAge < 8 ? 0.5 : 0.18);
      this.conf = lerp(this.conf, strength, 0.2);
      this.rivalCount = 0;
      this.lockAge += 0.25;
    } else {
      if (Math.abs(bpm / (this.rivalBpm || 1) - 1) < 0.03) this.rivalCount++; else { this.rivalBpm = bpm; this.rivalCount = 1; }
      this.conf *= 0.97;
      const patience = this.lockAge > 10 ? 14 : 5;
      if (this.rivalCount >= patience && strength > 0.22) {
        this.bpm = bpm; this.rivalCount = 0; this.lockAge = 0; this.#phase(1);
        this.emit('tempo', { bpm });
        return;
      }
    }
    this.#phase(this.lockAge < 3 ? 0.6 : 0.3);
  }

  /** Align the clock to the kicks heard over the last few seconds. */
  #phase(gain) {
    const T = (this.rate * 60) / this.bpm;
    const beats = Math.min(12, Math.floor((Math.min(this.on, this.N) - 4) / T) - 1);
    if (beats < 3) return;
    let best = -1, bo = 0;
    const steps = Math.ceil(T * 2);
    const vals = (this.phaseVals ||= new Float32Array(512));
    for (let s = 0; s < steps; s++) {
      const o = s / 2;
      let v = 0, w = 1;
      for (let k = 0; k < beats; k++) {
        const at = o + k * T;
        v += w * (this.#at(this.onsetLow, at) + 0.5 * (this.#at(this.onsetLow, at - 1) + this.#at(this.onsetLow, at + 1)));
        w *= 0.9;
      }
      vals[s] = v;
      if (v > best) { best = v; bo = s; }
    }
    const a = vals[mod(bo - 1, steps)], b = vals[bo], c = vals[(bo + 1) % steps];
    const den = a - 2 * b + c;
    const o = (bo + (den < -1e-6 ? clamp((0.5 * (a - c)) / den, -1, 1) : 0)) / 2;
    const LAG = 0.03; // detector delay in seconds, measured against synthetic kicks
    const target = fract(o / T + (LAG * this.bpm) / 60);
    let err = target - fract(this.beatPos);
    if (err > 0.5) err -= 1;
    if (err < -0.5) err += 1;
    if (Math.abs(err) > 0.18 && gain < 1) {
      this.offCount++;
      if (this.offCount < 6) return;
      gain = 1;
    }
    this.offCount = 0;
    this.phaseErr = err;
    this.beatPos += err * gain;
  }

  #advance(dt) {
    { const S = this.sum, r = this.raw; S.l += this.total * this.total; S.lo += r.sub * r.sub + r.kick * r.kick + r.low * r.low; S.hi += r.high * r.high + r.air * r.air; S.d += this.flux.mid + this.flux.high + 0.5 * this.flux.knock; S.n++; const T = (this.tone ||= new Float32Array(20)); for (let i = 0; i < 20; i++) { const a = Math.floor(this.specEdges[i * 3 + 2] / (this.sr / FFT)), b = Math.max(a + 1, Math.floor(this.specEdges[i * 3 + 5] / (this.sr / FFT))); let e = 0; for (let k = a; k < b && k < this.mag.length; k++) e += this.mag[k] * this.mag[k]; T[i] += e; } }
    if (this.following) {
      const m = this.meter, want = m.beatAt(this.time), next = this.beatPos + (dt * m.bpm) / 60, err = want - next, fresh = !this.bpm || Math.abs(m.bpm / this.bpm - 1) > 0.05;
      if (fresh && this.bpm) this.emit('tempo', { bpm: m.bpm }); this.bpm = m.bpm; this.conf = m.conf; this.lockAge = m.age;
      if (Math.abs(err) > 0.22) { this.beatPos = want; if (Math.abs(want - this.beatIndex) > 2) this.beatIndex = Math.floor(want) - 1; } else this.beatPos = next + err * Math.min(1, dt * 7);
      if (m.bar !== this.barLen || mod(m.one - this.barOffset, m.bar)) { this.barLen = m.bar; this.barOffset = mod(m.one, m.bar); this.phraseOrigin = this.barOffset + m.bar * Math.round((this.phraseOrigin - this.barOffset) / m.bar); }
    } else if (!this.bpm) return; else this.beatPos += (dt * this.bpm) / 60;
    // Collect a coarse spectrum per beat to spot where bars begin.
    for (let i = 0; i < 24; i++) this.beatSpec[i] += this.spectrum[Math.floor((i * SPECTRUM_BANDS) / 24)];
    this.beatSpecN++;
    if (fract(this.beatPos) < 0.3) this.beatClap = Math.max(this.beatClap, this.flux.mid);
    const idx = Math.floor(this.beatPos);
    if (idx > this.beatIndex) { this.beatIndex = idx; this.#onBeat(idx); }
    else if (idx < this.beatIndex - 1) this.beatIndex = idx;
  }

  #onBeat(idx) {
    let nov = 0, e = 0;
    for (let i = 0; i < 24; i++) {
      const v = this.beatSpec[i] / Math.max(1, this.beatSpecN);
      nov += Math.max(0, v - this.prevBeatSpec[i]); e += v;
      this.prevBeatSpec[i] = v; this.beatSpec[i] = 0;
    }
    this.beatSpecN = 0;
    // The beat that just ended is idx - 1.
    const j = mod(idx - 1, 4);
    for (let i = 0; i < 4; i++) this.barScore[i] *= 0.997;
    this.clapAvg = lerp(this.clapAvg || 0, this.beatClap, 0.1);
    const clap = clamp((this.beatClap - this.clapAvg) * 3, -1, 1);
    const fresh = nov / (e + 0.5);
    this.freshAvg = lerp(this.freshAvg ?? fresh, fresh, 0.06);
    if (this.kickPresence > 0.5) this.barScore[j] += clamp(fresh - this.freshAvg, -0.3, 0.3) - clap * 0.12;
    this.beatClap = 0;
    if (!this.barLocked && this.lockAge > 4 && !this.following) {
      let b = this.barOffset;
      for (let i = 0; i < 4; i++) if (this.barScore[i] > this.barScore[b] + 0.8) b = i;
      if (b !== this.barOffset) { this.barOffset = b; this.phraseOrigin = idx - mod(idx - b, 4); }
    }

    // Did a kick land on this beat (or just before the clock ticked)?
    const T = 60 / this.bpm;
    const hit = this.kickHist.some((t) => Math.abs(this.time - T - t) < T * 0.24);
    this.kickPresence = lerp(this.kickPresence, hit ? 1 : 0, 0.3);
    this.emit('beat', { index: idx, inBar: mod(idx - this.barOffset, this.barLen), inPhrase: mod(idx - this.phraseOrigin, this.barLen * 8), bar: Math.floor((idx - this.phraseOrigin) / this.barLen) });
    this.#sections(idx);
  }

  /**
   * Verse, chorus, bridge. Not every song has a breakdown and a drop, but nearly every song
   * gets bigger and smaller, and does it where a phrase begins. Once a beat: is this louder,
   * heavier, brighter and busier than the last few bars were?
   */
  #sections(idx) {
    const S = this.sum, db = (x) => 10 * Math.log10(x / Math.max(1, S.n) + 1e-10), L = this.log; if (S.n < 4) return;
    { const T = this.tone, v = Array.from(T, db), m = v.reduce((a, b) => a + b) / 20; (this.tones ||= []).push(v.map((x) => x - m)); T.fill(0); if (this.tones.length > 24) this.tones.shift(); } L.push([db(S.l), db(S.lo), db(S.hi), S.d / S.n]); this.sum = { l: 0, lo: 0, hi: 0, d: 0, n: 0 }; if (L.length > 160) L.shift();
    const n = L.length, mean = (a, b, k) => { let s = 0; for (let i = Math.max(0, a); i < b; i++) s += L[i][k]; return s / Math.max(1, b - Math.max(0, a)); }; if (n < 10) return;
    const loud = L.map((x) => x[0]).sort((a, b) => a - b), lo = loud[Math.floor(n * 0.1)], hi = loud[Math.floor(n * 0.92)]; this.level = lerp(this.level, clamp((mean(n - 4, n, 0) - lo) / Math.max(5, hi - lo)), 0.4);
    const since = idx - this.changedBeat, line = mod(idx - this.phraseOrigin, this.barLen * 4) <= 1, bar1 = mod(idx - this.barOffset, this.barLen) <= 1, now = line ? 1 : 2, from = n - now - this.barLen * 2, d = [0, 1, 2].map((k) => mean(n - now, n, k) - mean(from, n - now, k)), bz = mean(n - now, n, 3) / (mean(from, n - now, 3) + 1e-3);
    // new instruments change the colour of the sound even when a loud master hides the lift
    const T = this.tones, tn = T.length, avg = (a, b) => { const o = new Float32Array(20); for (let i = Math.max(0, a); i < b; i++) for (let k = 0; k < 20; k++) o[k] += T[i][k] / (b - Math.max(0, a)); return o; }, A = avg(tn - now, tn), Z = avg(tn - now - this.barLen * 2, tn - now); let far = 0; for (let k = 0; k < 20; k++) far += (A[k] - Z[k]) ** 2; far = Math.sqrt(far / 20); this.usual = lerp(this.usual ?? far, far, 0.03); const fresh = clamp(far / (this.usual + 0.6) - 1.15, 0, 1.4);
    const raw = clamp(d[0] / 5, -1.6, 1.6) + 0.6 * clamp(d[1] / 7, -1.5, 1.5) + 0.5 * clamp(d[2] / 6, -1.5, 1.5) + 0.5 * clamp(Math.log2(bz + 0.1), -1.2, 1.2), up = raw + (raw > -0.12 ? 0.75 : -0.4) * fresh; this.lift = up; this.calm = (this.calm || 0) * 0.982;
    if (since < this.barLen * 3 || !(line || bar1)) return; const need = (line ? 0.92 : 1.35) + this.calm;
    if (up > need) { this.changedBeat = idx - now + 1; this.calm += 0.5; if (!this.driven || !this.palate.club) this.phraseOrigin = this.barOffset + this.barLen * Math.round((idx - this.barOffset) / this.barLen); this.emit('section', { up: true, strength: clamp(0.35 + 0.28 * up) }); this.#chapter(true, up); }
    else if (up < -need) { this.changedBeat = idx - now + 1; this.calm += 0.25; if (!this.driven || !this.palate.club) this.phraseOrigin = this.barOffset + this.barLen * Math.round((idx - this.barOffset) / this.barLen); this.emit('section', { up: false, strength: clamp(0.35 - 0.28 * up) }); this.#chapter(false, -up); }
  }
  /** Songs that are not built on a kick drum move through the same moods as the ones that are. */
  #chapter(up, how) {
    if (this.state === 'silence' || (this.driven && (this.state === 'break' || this.state === 'build'))) return;
    if (up) { const s = clamp(0.4 + 0.22 * how); if (this.driven && this.palate.club) return; const far = this.beatPos - (this.lastRise ?? -999); if (how > 0.95 && far > this.barLen * 11) { this.lastRise = this.beatPos; { const k = this.arc.hollow || !this.arc.full ? Math.min(s, 0.55) : s; this.emit('drop', { strength: k, beats: 0, small: k < 0.5, chorus: true }); }; this.#set('drop'); } else if (this.level > 0.55 && this.state === 'groove') this.#set('peak'); } else if (!this.driven) this.#set('groove'); // with a kick drum running, only its absence is a breakdown
  }

  #tonality() {
    if (this.quiet > 1) return;
    this.fftL.mags(this.ring, this.w, this.magL);
    const hz = this.sr / FFT_LONG;
    const c = new Float32Array(12);
    const m = this.magL;
    for (let i = Math.floor(80 / hz); i < 2000 / hz; i++) {
      if (m[i] < m[i - 1] || m[i] < m[i + 1]) continue;
      const d = m[i - 1] - 2 * m[i] + m[i + 1];
      const f = (i + (d ? (0.5 * (m[i - 1] - m[i + 1])) / d : 0)) * hz;
      const note = 69 + 12 * Math.log2(f / 440);
      const pc = Math.round(note);
      const w = 1 - 2 * Math.abs(note - pc);
      if (w > 0) c[mod(pc, 12)] += w * Math.sqrt(m[i]);
    }
    let max = 0;
    for (let i = 0; i < 12; i++) max = Math.max(max, c[i]);
    if (max < 1e-4) return;
    for (let i = 0; i < 12; i++) this.chroma[i] = lerp(this.chroma[i], c[i] / max, 0.012);
    if (this.frames % 48 !== 0) return;
    const mean = this.chroma.reduce((a, b) => a + b) / 12;
    let best = -9, second = -9, key = 0, major = false;
    for (const [prof, isMaj] of [[MAJOR, true], [MINOR, false]]) {
      const pm = prof.reduce((a, b) => a + b) / 12;
      for (let k = 0; k < 12; k++) {
        let n = 0, da = 0, db = 0;
        for (let i = 0; i < 12; i++) {
          const x = this.chroma[(i + k) % 12] - mean, y = prof[i] - pm;
          n += x * y; da += x * x; db += y * y;
        }
        const r = n / (Math.sqrt(da * db) + 1e-9);
        if (r > best) { second = best; best = r; key = k; major = isMaj; } else if (r > second) second = r;
      }
    }
    this.keyConf = clamp((best - second) * 6 + (best - 0.5));
    if (key !== this.key || major !== this.major) {
      this.keyVotes = this.keyCand === `${key}${major}` ? (this.keyVotes || 0) + 1 : 1;
      this.keyCand = `${key}${major}`;
      if (this.keyVotes >= 6) { this.key = key; this.major = major; this.keyVotes = 0; this.emit('key', { key, major }); }
    } else this.keyVotes = 0;
  }

  #set(state) {
    if (state === this.state) return;
    const from = this.state;
    this.state = state; this.stateBeat = this.beatPos; this.stateTime = this.time;
    this.emit('state', { state, from });
  }

  #structure(dt) {
    const T = this.bpm ? 60 / this.bpm : 0.47;
    const sinceKick = (this.time - this.last.kick) / T;
    const kick = this.kickJust; this.kickJust = false;

    // Overall energy: loudness, low end and how busy the top is.
    const target = this.driven ? clamp(0.45 * this.loud + 0.35 * Math.max(clamp(1.3 - sinceKick / 3) * (this.arc.hollow ? 0.3 : 1), clamp(this.arc.body)) + 0.2 * (this.env.high * 0.5 + this.env.air * 0.5)) : clamp(0.16 + 0.34 * this.level + 0.24 * this.loud + 0.16 * clamp(this.hits.snare + this.hits.hat) + 0.24 * clamp(this.palate.vigour));
    this.energy = lerp(this.energy, this.quiet > 2 ? 0 : target, 1 - Math.exp(-dt / 1.1));

    const slow = 1 - Math.exp(-dt / 1.5);
    const hiNow = clamp(this.env.high * 0.5 + this.env.air * 0.5);
    this.trend.hi = lerp(this.trend.hi, hiNow, slow);
    this.trend.cen = lerp(this.trend.cen, this.centroid, slow);
    this.trend.loud = lerp(this.trend.loud, this.loud, slow);

    if (this.quiet > 3) { this.#set('silence'); this.tension = lerp(this.tension, 0, slow); return; }
    if (this.state === 'silence') { this.#set(kick ? 'groove' : 'intro'); this.log.length = 0; }
    // Where the floor is. Everything below follows from this.
    const A = this.arc, was = this.driven, ev = A.hear({ time: this.time, beat: this.beatPos, bpm: this.bpm, origin: this.barOffset, bar: this.barLen, low: this.raw.sub ** 2 + this.raw.kick ** 2, sub: this.raw.sub ** 2, tune: this.raw.lowmid ** 2 + this.raw.mid ** 2, total: this.total ** 2, punch: this.flux.low, kicks: this.kickPresence, kick: this.time - this.last.kick < 0.03, club: this.palate.club, quiet: this.quiet > 1 });
    this.driven = A.floored; this.drive = A.body; this.meter.float(A.hollow && A.floored);
    if (ev?.type === 'leave') { this.breakFrom = ev.from; this.build = { hi0: this.trend.hi, cen0: this.trend.cen, loud0: this.trend.loud }; this.#set('break'); }
    if (ev?.type === 'settle' && (this.state === 'break' || this.state === 'build' || this.state === 'intro')) this.#set('groove');
    if (ev?.type === 'fake') { this.emit('fakeout'); if (ev.from) this.breakFrom = ev.from; if (was || this.driven) this.#set('break'); else this.#set('groove'); }
    if (ev?.type === 'land') {
      const long = ev.beats, known = this.time - (this.songAt ?? 0) > 5, strength = clamp((long < 6 ? 0.2 : 0.3) + 0.3 * smoothstep(6, 40, long) + 0.28 * this.tension + 0.14 * smoothstep(3, 14, ev.jump)) * (known ? 1 : 0.6);
      if (!ev.on && !ev.late && long > 14 && this.following && !this.manualUntil) { this.meter.strike(this.time - 0.012); this.beatPos = this.meter.beatAt(this.time); this.beatIndex = Math.floor(this.beatPos); ev.on = true; } // the clock wandered while there was nothing to hold on to
      if (this.barOffsetManual !== true && ev.on) {
        // Drops land on the one. Use it to fix the bar and the phrase.
        const beat = Math.round(this.beatPos); this.phraseOrigin = beat;
        this.barOffset = mod(beat, this.barLen); if (this.following && !this.meter.locked) this.meter.one = this.barOffset;
        this.barScore.fill(0); this.barScore[this.barOffset] = 4;
      }
      this.lastRise = this.beatPos; this.changedBeat = Math.round(this.beatPos); this.emit('drop', { strength, beats: long, small: strength < 0.5, late: ev.late || 0, dip: long < 10 }); this.#set('drop');
    }

    if (!this.driven) {
      // no floor to wait for: the song's own rise and fall is the story
      const age = this.beatPos - this.stateBeat; this.breakFrom = this.time;
      if (this.state === 'break' || this.state === 'build') this.#set('groove'); if (this.state === 'intro' && age > this.barLen * 2) this.#set('groove');
      if (this.state === 'drop' && age > this.barLen * 4) this.#set(this.level > 0.5 ? 'peak' : 'groove'); if (this.state === 'peak' && (age > this.barLen * 24 || this.level < 0.35)) this.#set('groove');
      const swell = clamp((this.trend.loud - (this.swell ?? this.trend.loud)) * 3); this.swell = lerp(this.swell ?? this.trend.loud, this.trend.loud, 1 - Math.exp(-dt / 9)); this.tension = lerp(this.tension, swell * 0.55, 1 - Math.exp(-dt / 1.2)); this.gapArmed = true; return;
    }
    if (this.state === 'intro' && !A.hollow) this.#set('groove');

    if (this.state === 'break' || this.state === 'build') {
      const beats = (this.time - this.breakFrom) / T;
      this.build.hi0 = Math.min(this.build.hi0, this.trend.hi);
      this.build.cen0 = Math.min(this.build.cen0, this.trend.cen);
      this.build.loud0 = Math.min(this.build.loud0, this.trend.loud);
      const roll = this.snareTimes.filter((t) => this.time - t < 4 * T).length / 4; // hits per beat
      // Some records tell you a drop is coming. The ones that do not still count in eights.
      const due = A.due(this.beatPos, this.barLen), told =
        0.42 * smoothstep(0.7, 3.2, roll) * smoothstep(0.02, 0.2, this.trend.hi - this.build.hi0 + 0.06) +
        0.3 * smoothstep(0.03, 0.3, this.trend.hi - this.build.hi0) +
        0.22 * smoothstep(0.02, 0.14, this.trend.cen - this.build.cen0) +
        0.18 * smoothstep(0.03, 0.3, this.trend.loud - this.build.loud0) +
        0.12 * smoothstep(4, 40, beats);
      const raw = Math.max(told, told * 0.6 + 0.62 * due.odds * smoothstep(9, 1, due.beats)); this.due = due.beats;
      this.tension = lerp(this.tension, clamp(raw), 1 - Math.exp(-dt / 0.9));
      if (this.state === 'break' && this.tension > 0.42 && beats > 6) this.#set('build');
      else if (this.state === 'build' && this.tension < 0.2) this.#set('break');

      // The held breath before a drop: everything cuts out for a moment.
      if ((this.state === 'build' || beats > 12) && this.gapArmed && this.loudFast < this.trend.loud * 0.3) { this.gapArmed = false; this.emit('gap'); }
    } else {
      this.tension = lerp(this.tension, 0, 1 - Math.exp(-dt / 0.5));
      this.gapArmed = true; this.due = 99;
    }

    if (this.state === 'drop' && this.beatPos - this.stateBeat > this.barLen * 8) this.#set('peak');
    if (this.state === 'peak' && this.beatPos - this.stateBeat > 64) this.#set('groove');
  }

  // ---- clock ------------------------------------------------------------------
  /** Beat position at a time in the near future (or past). */
  beatAt(t) { return this.bpm ? this.beatPos + ((t - this.time) * this.bpm) / 60 : t * 2; }
  barAt(t) { return (this.beatAt(t) - this.barOffset) / this.barLen; }
  phraseAt(t) { return (this.beatAt(t) - this.phraseOrigin) / (this.barLen * 8); }

  /** "This is the one": snap bar and phrase to the nearest beat. */
  setOne() {
    const b = Math.round(this.beatPos);
    this.phraseOrigin = b; this.barOffset = mod(b, this.barLen); this.barLocked = true; this.barOffsetManual = true; this.meter.one = this.barOffset; this.meter.locked = true;
  }
  tap(t) {
    const taps = (this.taps ||= []);
    if (taps.length && t - taps[taps.length - 1] > 2) taps.length = 0;
    taps.push(t);
    if (taps.length > 8) taps.shift();
    if (taps.length >= 4) {
      this.bpm = (60 * (taps.length - 1)) / (t - taps[0]);
      while (this.bpm < this.opts.minBpm) this.bpm *= 2;
      while (this.bpm > this.opts.maxBpm) this.bpm /= 2;
      this.beatPos = Math.round(this.beatPos) + ((this.time - t) * this.bpm) / 60;
      this.beatIndex = Math.floor(this.beatPos);
      this.conf = 0.9; this.lockAge = 8;
      this.manualUntil = this.time + 20; Object.assign(this.meter, { bpm: this.bpm, beatPos: this.beatPos, t: this.time, age: 20, seen: [], off: 0, hold: true });
    }
    return taps.length;
  }
  releaseManual() { this.manualUntil = 0; this.barLocked = false; this.barOffsetManual = false; this.meter.hold = false; this.meter.locked = false; }
}
