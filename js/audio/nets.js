// Two small neural networks that were trained on real records, so the show does not
// depend on anyone's idea of what "music" is. Plain JavaScript: the same code runs
// in a worker at the party and in the tests.
//
//   Pulse    BeatNet (CC BY 4.0): fifty times a second, how much this instant feels
//            like a beat, and how much like the first beat of a bar.
//   Taster   YAMNet (Apache 2.0): every couple of seconds, what this sounds like:
//            Bollywood, techno, a waltz, a sad song, a crowd talking.

import { ChirpPlan, FFTPlan } from './fft.js';

// Sixteen multiplications at a time where the processor can (tools/nets/dense.wat), one at a
// time where it cannot. Weights live in the module's own memory, so nothing is copied.
const DENSE = 'AGFzbQEAAAABCgFgBn9/f39/fwADAgEABQMBAAEHDwIDbWVtAgAFZGVuc2UAAAruAgHrAgMCfwR7AX0CQANAIARFDQEgAiEGIAUhB/0MAAAAAAAAAAAAAAAAAAAAACEI/QwAAAAAAAAAAAAAAAAAAAAAIQn9DAAAAAAAAAAAAAAAAAAAAAAhCv0MAAAAAAAAAAAAAAAAAAAAACELAkADQCAHQRBIDQEgCCAB/QAEACAG/QAEAP3mAf3kASEIIAkgAf0ABBAgBv0ABBD95gH95AEhCSAKIAH9AAQgIAb9AAQg/eYB/eQBIQogCyAB/QAEMCAG/QAEMP3mAf3kASELIAFBwABqIQEgBkHAAGohBiAHQRBrIQcMAAsLIAggCf3kASAKIAv95AH95AEhCCAI/R8AIAj9HwGSIAj9HwIgCP0fA5KSIQwCQANAIAdFDQEgDCABKgIAIAYqAgCUkiEMIAFBBGohASAGQQRqIQYgB0EBayEHDAALCyAAIAwgAyoCAJI4AgAgAEEEaiEAIANBBGohAyAEQQFrIQQMAAsLCw==';
let core = null;
try { core = new WebAssembly.Module(Uint8Array.from(atob(DENSE), (c) => c.charCodeAt(0))); } catch { core = null; }

/** Where one network keeps its numbers. Sized once, because growing would move everything. */
class Bench {
  constructor(numbers) {
    this.top = 16; this.size = numbers * 4 + 65536;
    try { this.run = core ? new WebAssembly.Instance(core).exports : null; if (this.run) this.run.mem.grow(Math.ceil(this.size / 65536)); } catch { this.run = null; }
  }
  room(n) { const at = this.top; if (!this.run || at + n * 4 + 32 > this.size) return new Float32Array(n); this.top = (at + n * 4 + 31) & ~15; return new Float32Array(this.run.mem.buffer, at, n); }
  /** out = weights x + bias */
  dense(out, w, x, bias, rows, cols, xi = 0, oi = 0) {
    const m = this.run && this.run.mem.buffer;
    if (m && w.buffer === m && x.buffer === m && out.buffer === m && bias.buffer === m) { this.run.dense(out.byteOffset + oi * 4, w.byteOffset, x.byteOffset + xi * 4, bias.byteOffset, rows, cols); return; }
    for (let i = 0; i < rows; i++) out[oi + i] = dot(w, i * cols, x, xi, cols) + bias[i];
  }
}

/** Reads the packed weight files written by tools/nets/export.py. */
export function unpack(buffer) {
  const n = new DataView(buffer).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 4, n)));
  const base = 4 + n, out = { ...head, t: {} }, sizes = Object.values(head.tensors).map((t) => t.shape.reduce((a, b) => a * b, 1));
  const bench = out.bench = new Bench(sizes.reduce((a, b) => a + b + 8, 0) + 420000);
  for (const [name, t] of Object.entries(head.tensors)) {
    const len = t.shape.reduce((a, b) => a * b, 1);
    const f = bench.room(len); out.t[name] = f; if (t.type === 'f32') { f.set(new Float32Array(buffer, base + t.at, len)); continue; }
    const rows = t.shape[0], w = len / rows, q = new Int8Array(buffer, base + t.at, len), s = new Float32Array(buffer, base + t.scale, rows);
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0; c < w; c++, i++) f[i] = q[i] * s[r];
  }
  return out;
}

const dot = (a, ai, b, bi, n) => {
  let s0 = 0, s1 = 0, s2 = 0, s3 = 0, i = 0;
  for (; i + 3 < n; i += 4) { s0 += a[ai + i] * b[bi + i]; s1 += a[ai + i + 1] * b[bi + i + 1]; s2 += a[ai + i + 2] * b[bi + i + 2]; s3 += a[ai + i + 3] * b[bi + i + 3]; }
  for (; i < n; i++) s0 += a[ai + i] * b[bi + i];
  return s0 + s1 + s2 + s3;
};

/** Changes the sample rate of a stream, with the clock kept exact. */
export class Resampler {
  constructor(from, to, half = 14) {
    this.step = from / to; this.scale = Math.min(1, to / from) * 0.94;
    this.half = Math.ceil(half / this.scale); this.taps = this.half * 2; this.phases = 64;
    this.table = new Float32Array((this.phases + 1) * this.taps);
    for (let p = 0; p <= this.phases; p++) {
      let sum = 0;
      for (let i = 0; i < this.taps; i++) {
        const x = i - this.half + 1 - p / this.phases, w = Math.abs(x) < this.half ? 0.5 + 0.5 * Math.cos((Math.PI * x) / this.half) : 0, y = x * this.scale * Math.PI;
        const v = w * (Math.abs(y) < 1e-9 ? 1 : Math.sin(y) / y); this.table[p * this.taps + i] = v; sum += v;
      }
      for (let i = 0; i < this.taps; i++) this.table[p * this.taps + i] /= sum;
    }
    this.buf = new Float32Array(this.taps * 4 + 8192); this.n = this.half; this.pos = this.half; this.seen = -this.half;
  }
  /** Calls out(sample, index of that sample in the input stream). */
  push(x, out) {
    if (this.n + x.length > this.buf.length) {
      const drop = Math.floor(this.pos) - this.half; this.buf.copyWithin(0, drop, this.n); this.n -= drop; this.pos -= drop; this.seen += drop;
    }
    this.buf.set(x, this.n); this.n += x.length;
    while (this.pos + this.half + 1 < this.n) {
      const i = Math.floor(this.pos), p = Math.round((this.pos - i) * this.phases);
      out(dot(this.buf, i - this.half + 1, this.table, p * this.taps, this.taps), this.seen + this.pos);
      this.pos += this.step;
    }
  }
}

/**
 * Brings any microphone to the loudness of a finished record, which is what the
 * networks were raised on. Quick to turn down, slow to turn up, frozen in silence.
 */
class Level {
  constructor(rate, target) { this.k = 1 / (rate * 5); this.fast = 1 / (rate * 0.6); this.target = target; this.p = 0; this.n = 0; this.rate = rate; this.gain = 1; }
  push(v) {
    const e = v * v; this.n++;
    if (e > 1e-9 || this.p) this.p += (e - this.p) * Math.max(this.k, Math.min(this.fast, 1 / this.n));
    if (!(this.n & 255)) { const want = Math.min(400, this.target / Math.sqrt(this.p + 1e-9)); this.gain += (want - this.gain) * (want < this.gain ? 0.2 : 0.02 + 0.3 * Math.exp(-this.n / this.rate / 3)); }
    return v * this.gain;
  }
}

class Lstm {
  constructor(net, name, layer, size) {
    this.n = size; const t = net.t; this.bench = net.bench;
    [this.wi, this.wh, this.bi, this.bh] = ['weight_ih', 'weight_hh', 'bias_ih', 'bias_hh'].map((k) => t[`${name}.${k}_l${layer}`]);
    this.h = this.bench.room(size); this.c = new Float32Array(size); this.g = this.bench.room(size * 4); this.r = this.bench.room(size * 4);
  }
  step(x) {
    const { n, g, r, h, c, wi, wh, bi, bh } = this;
    this.bench.dense(g, wi, x, bi, 4 * n, n); this.bench.dense(r, wh, h, bh, 4 * n, n); for (let i = 0; i < 4 * n; i++) g[i] += r[i];
    for (let i = 0; i < n; i++) {
      const a = 1 / (1 + Math.exp(-g[i])), f = 1 / (1 + Math.exp(-g[n + i])), o = 1 / (1 + Math.exp(-g[3 * n + i]));
      c[i] = f * c[i] + a * Math.tanh(g[2 * n + i]); h[i] = o * Math.tanh(c[i]);
    }
    return h;
  }
}

export class Pulse {
  constructor(net, sampleRate, { target = 0.16 } = {}) {
    this.net = net; this.sr = sampleRate;
    const win = new Float32Array(net.win); for (let i = 0; i < net.win; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (net.win - 1));
    this.dft = new ChirpPlan(net.win, win); this.mag = new Float32Array(net.win >> 1);
    this.rs = new Resampler(sampleRate, net.sr); this.level = new Level(net.sr, target);
    this.ring = new Float32Array(net.win * 2); this.w = 0; this.count = 0; this.due = net.win;
    this.B = net.start.length; this.last = new Float32Array(this.B); this.x = new Float32Array(this.B * 2);
    this.votes = net.models.map((m) => ({
      m, conv: net.t[`${m}.conv1.weight`], cb: net.t[`${m}.conv1.bias`], lin: net.t[`${m}.linear0.weight`], lb: net.t[`${m}.linear0.bias`],
      rnn: [0, 1].map((l) => new Lstm(net, `${m}.lstm`, l, 150)), out: net.t[`${m}.linear.weight`], ob: net.t[`${m}.linear.bias`],
    }));
    this.flat = net.bench.room(262); this.mid = net.bench.room(150);
  }
  /** Feed samples; calls out(input sample index, beat, downbeat) for every 20 ms. */
  push(samples, out) {
    const { win, hop } = this.net, L = win * 2;
    this.rs.push(samples, (v, at) => {
      v = this.level.push(v);
      this.ring[this.w] = v; this.w = (this.w + 1) % L; this.count++;
      if (this.count < this.due) return;
      this.due += hop;
      const f = (this.frame ||= new Float32Array(win));
      let p = (this.w - win + L) % L; for (let i = 0; i < win; i++) { f[i] = this.ring[p]; if (++p === L) p = 0; }
      const r = this.look(f);
      out(at - (win / 2) * this.rs.step, r[0], r[1], r[2]);
    });
  }
  look(frame) {
    const { net, mag, x, last, B, flat, mid } = this, bank = net.t.bank;
    this.dft.mags(frame, mag);
    for (let b = 0, w = 0; b < B; b++) {
      const n = net.count[b], v = Math.log10(1 + dot(mag, net.start[b], bank, w, n)); w += n;
      x[b] = v; x[B + b] = Math.max(0, v - last[b]); last[b] = v;
    }
    // how hard the bottom end just hit, against how hard it usually does here
    let low = 0; for (let b = 0; b < 16; b++) low += x[B + b]; this.lowMean = (this.lowMean ?? low) * 0.996 + low * 0.004; low /= this.lowMean * 3 + 1e-3;
    let beat = 0, down = 0;
    for (const v of this.votes) {
      for (let c = 0; c < 2; c++) for (let i = 0; i < 131; i++) {
        const a = dot(v.conv, c * 10, x, i * 2, 10), b = dot(v.conv, c * 10, x, i * 2 + 1, 10);
        flat[c * 131 + i] = Math.max(0, Math.max(a, b) + v.cb[c]);
      }
      net.bench.dense(mid, v.lin, flat, v.lb, 150, 262);
      const h = v.rnn[1].step(v.rnn[0].step(mid));
      const o = [0, 1, 2].map((i) => dot(v.out, i * 150, h, 0, 150) + v.ob[i]), m = Math.max(...o), e = o.map((q) => Math.exp(q - m)), s = e[0] + e[1] + e[2];
      beat += e[0] / s; down += e[1] / s;
    }
    return [beat / this.votes.length, down / this.votes.length, low];
  }
}

export class Taster {
  constructor(net, sampleRate, { target = 0.12 } = {}) {
    this.net = net; this.rs = new Resampler(sampleRate, net.sr); this.level = new Level(net.sr, target);
    this.plan = new FFTPlan(net.fft); this.ring = new Float32Array(1024); this.w = 0; this.count = 0; this.due = net.win;
    this.win = new Float32Array(net.win); for (let i = 0; i < net.win; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / net.win);
    this.mel = new Float32Array(96 * 64); this.rows = 0; this.buf = new Float32Array(net.fft); this.m = new Float32Array(257); this.bufs = [net.bench.room(100000), net.bench.room(100000)]; this.sum = net.bench.room(1024); this.logit = net.bench.room(net.labels.length);
  }
  push(samples) {
    const { win, hop, fft, start, count, t, offset } = this.net;
    this.rs.push(samples, (v) => {
      this.ring[this.w] = this.level.push(v); this.w = (this.w + 1) & 1023; this.count++;
      if (this.count < this.due) return;
      this.due += hop;
      this.buf.fill(0); for (let i = 0, p = this.w - win + 1024; i < win; i++) this.buf[i] = this.ring[(p + i) & 1023] * this.win[i];
      this.plan.run(this.buf);
      for (let i = 0; i <= fft / 2; i++) this.m[i] = Math.hypot(this.plan.re[i], this.plan.im[i]);
      const r = (this.rows % 96) * 64;
      for (let b = 0, w = 0; b < 64; b++) { this.mel[r + b] = Math.log(dot(this.m, start[b], t.mel, w, count[b]) + offset); w += count[b]; }
      this.rows++;
    });
  }
  get ready() { return this.rows >= 96; }
  /** One pass of the network over the last second. Returns { label: probability }. */
  taste(patch) {
    const { t, layers, labels } = this.net;
    const bench = this.net.bench; let H = 96, W = 64, C = 1, x = this.bufs[0];
    if (patch) x.set(patch); else { const s = (this.rows % 96) * 64; x.set(this.mel.subarray(s)); x.set(this.mel.subarray(0, s), 96 * 64 - s); }
    layers.forEach((l, li) => {
      const w = t[`l${li}.w`], b = t[`l${li}.b`], S = l.stride, k = l.k, oH = Math.ceil(H / S), oW = Math.ceil(W / S);
      const pT = Math.max(0, ((oH - 1) * S + k - H) >> 1), pL = Math.max(0, ((oW - 1) * S + k - W) >> 1), y = this.bufs[(li + 1) & 1], N = oH * oW * l.n;
      if (l.dw) {
        for (let i = 0; i < oH; i++) for (let j = 0; j < oW; j++) {
          const o = (i * oW + j) * C; for (let c = 0; c < C; c++) y[o + c] = b[c];
          for (let u = 0; u < 3; u++) { const yy = i * S + u - pT; if (yy < 0 || yy >= H) continue;
            for (let v = 0; v < 3; v++) { const xx = j * S + v - pL; if (xx < 0 || xx >= W) continue;
              const q = (yy * W + xx) * C, kk = u * 3 + v; for (let c = 0; c < C; c++) y[o + c] += x[q + c] * w[c * 9 + kk]; } }
        }
      } else if (k === 1) {
        for (let i = 0; i < H * W; i++) bench.dense(y, w, x, b, l.n, C, i * C, i * l.n);
      } else {
        for (let i = 0; i < oH; i++) for (let j = 0; j < oW; j++) for (let c = 0; c < l.n; c++) {
          let s = b[c];
          for (let u = 0; u < 3; u++) { const yy = i * S + u - pT; if (yy < 0 || yy >= H) continue; for (let v = 0; v < 3; v++) { const xx = j * S + v - pL; if (xx < 0 || xx >= W) continue; s += x[yy * W + xx] * w[c * 9 + u * 3 + v]; } }
          y[(i * oW + j) * l.n + c] = s;
        }
      }
      const cap = l.cap || 1e9; for (let i = 0; i < N; i++) { const v = y[i]; y[i] = v < 0 ? 0 : v > cap ? cap : v; }
      x = y; H = oH; W = oW; C = l.n;
    });
    const m = this.sum.fill(0); for (let i = 0; i < H * W; i++) for (let c = 0; c < C; c++) m[c] += x[i * C + c] / (H * W);
    bench.dense(this.logit, t['fc.w'], m, t['fc.b'], labels.length, C);
    const out = {}; labels.forEach((name, i) => { out[name] = 1 / (1 + Math.exp(-this.logit[i])); });
    return out;
  }
}
