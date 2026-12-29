// A techno track written in maths. It is the "no music yet" input in the app and
// the ground truth in the tests: we know every kick, bar, break and drop exactly.

import { rng, TAU } from '../core/math.js';

const SECTIONS = {
  intro: { kick: 1, hat: 1 },
  groove: { kick: 1, hat: 1, clap: 1, bass: 1, shaker: 1 },
  break: { pad: 1, bell: 1 },
  build: { pad: 1, roll: 1, riser: 1, acid: 0.4 },
  gap: {},
  drop: { kick: 1, hat: 1, clap: 1, bass: 1, shaker: 1, acid: 1, ride: 1, crash: 1 },
  outro: { kick: 1, hat: 1, shaker: 1 },
};

/** [section, bars]. A `gap` steals the last beat of the bar before a drop. */
export const DEMO_ARRANGEMENT = [
  ['intro', 4], ['groove', 12], ['break', 8], ['build', 8], ['drop', 16], ['groove', 8], ['break', 4], ['build', 4], ['drop', 16], ['outro', 4],
];

export function demoPlan(bpm = 132, arrangement = DEMO_ARRANGEMENT) {
  const beat = 60 / bpm;
  const out = [];
  let bar = 0;
  for (const [name, bars] of arrangement) {
    out.push({ name, bar, bars, start: bar * 4 * beat, end: (bar + bars) * 4 * beat });
    bar += bars;
  }
  return { bpm, beat, bars: bar, duration: bar * 4 * beat, sections: out };
}

export function renderDemo({ sampleRate = 44100, bpm = 132, seed = 7, root = 45, arrangement = DEMO_ARRANGEMENT, onProgress } = {}) {
  const plan = demoPlan(bpm, arrangement);
  const sr = sampleRate, beat = plan.beat, s16 = beat / 4;
  const n = Math.ceil(plan.duration * sr);
  const out = new Float32Array(n);
  const wet = new Float32Array(n);
  const R = rng(seed);
  const kicks = [];
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  const add = (buf, t, len, fn) => {
    const a = Math.floor(t * sr), m = Math.min(n - a, Math.floor(len * sr));
    for (let i = 0; i < m; i++) buf[a + i] += fn(i / sr, i);
  };
  let nz = 1;
  const noise = () => { nz = (Math.imul(nz, 1664525) + 1013904223) | 0; return nz / 2147483648; };

  const kick = (t) => {
    kicks.push(t);
    let ph = 0;
    add(out, t, 0.34, (x) => {
      const f = 47 + 180 * Math.exp(-x * 42) + 900 * Math.exp(-x * 260);
      ph += (TAU * f) / sr;
      return Math.tanh(Math.sin(ph) * 2.2) * Math.exp(-x * 7.5) * 0.85 * Math.min(1, x * 900) + noise() * Math.exp(-x * 500) * 0.18;
    });
  };
  const hat = (t, open, g) => {
    let l = 0, b = 0;
    add(out, t, open ? 0.16 : 0.045, (x) => {
      const w = noise(); l += (w - l) * 0.62; const h = w - l; b += (h - b) * 0.8;
      return (h + b * 0.3) * Math.exp(-x * (open ? 19 : 80)) * g;
    });
  };
  const clap = (t, g) => {
    let l = 0, h = 0;
    add(out, t, 0.2, (x) => {
      const w = noise(); l += (w - l) * 0.35; h += (l - h) * 0.09;
      const e = x < 0.03 ? Math.exp(-(x % 0.011) * 260) : Math.exp(-(x - 0.03) * 22);
      const v = (l - h) * e * g;
      const k = Math.floor((t + x) * sr); if (k < n) wet[k] += v * 0.4;
      return v;
    });
  };
  const bass = (t, m, g) => {
    let p = 0, l1 = 0, l2 = 0;
    add(out, t, s16 * 0.92, (x) => {
      p = (p + hz(m) / sr) % 1;
      const c = 0.035 + 0.05 * Math.exp(-x * 24);
      l1 += (2 * p - 1 - l1) * c; l2 += (l1 - l2) * c;
      return l2 * g * Math.min(1, x * 400) * Math.exp(-x * 5);
    });
  };
  const acid = (t, m, cut, acc, slide, g) => {
    let p = 0, lp = 0, bp = 0;
    const f0 = hz(m);
    add(out, t, s16 * (slide ? 1.2 : 0.8), (x) => {
      p = (p + f0 / sr) % 1;
      const s = p < 0.5 ? 1 : -1;
      const fc = Math.min(0.45, (2 * Math.sin((Math.PI * Math.min(9000, cut * (1 + 3 * acc * Math.exp(-x * 18)))) / sr)));
      for (let k = 0; k < 2; k++) { const hp = s * 0.6 - lp - 0.18 * bp; bp += fc * 0.5 * hp; lp += fc * 0.5 * bp; }
      return Math.tanh(lp * 1.5) * g * Math.exp(-x * 4) * Math.min(1, x * 500);
    });
  };
  const chords = [[0, 3, 7, 10], [-4, 0, 3, 7], [-2, 2, 5, 9], [-5, 0, 3, 8]];
  const pattern = Array.from({ length: 16 }, () => ({ on: R() < 0.72, n: R.pick([0, 0, 0, 3, 7, 10, 12, 12, 15]), acc: R() < 0.35 ? 1 : 0.35, sl: R() < 0.25 }));
  const bassPat = Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? 0 : R() < 0.8 ? 1 : 0));

  plan.sections.forEach((sec, si) => {
    const on = SECTIONS[sec.name];
    const nextDrop = plan.sections[si + 1]?.name === 'drop';
    const beats = sec.bars * 4;
    for (let b = 0; b < beats; b++) {
      const t = sec.start + b * beat;
      const last = nextDrop && b === beats - 1; // the held breath
      if (on.kick) kick(t);
      if (on.hat) hat(t + beat / 2, true, 0.2);
      if (on.clap && b % 2 === 1) clap(t, 0.5);
      if (on.crash && b === 0) add(out, t, 2.2, (x) => noise() * Math.exp(-x * 2.2) * 0.2);
      if (on.ride && b >= 32) hat(t, true, 0.1);
      for (let s = 0; s < 4; s++) {
        const ts = t + s * s16, i = (b * 4 + s) % 16;
        if (on.shaker) hat(ts, false, 0.07 + 0.05 * (s === 2 ? 1 : 0));
        if (on.bass && bassPat[i]) bass(ts, root - 12, 0.8);
        if (on.acid && pattern[i].on && !last) {
          const k = (b + s / 4) / beats;
          const cut = sec.name === 'build' ? 250 + 1500 * k : 500 + 1700 * (0.5 - 0.5 * Math.cos(k * TAU * 2));
          acid(ts, root + pattern[i].n, cut, pattern[i].acc, pattern[i].sl, 0.2 * on.acid);
        }
        if (on.bell && (i === 0 || i === 6 || i === 11)) {
          const ch = chords[Math.floor(b / 8) % 4];
          const f = hz(root + 24 + ch[(b + s) % 4]);
          add(out, ts, 1.1, (x) => Math.sin(TAU * f * x + 2 * Math.sin(TAU * f * 2 * x) * Math.exp(-x * 6)) * Math.exp(-x * 3.4) * 0.07);
        }
      }
      if (on.roll && !last) {
        const k = b / beats, div = k < 0.5 ? 1 : k < 0.75 ? 2 : 4;
        for (let d = 0; d < div; d++) clap(t + (d * beat) / div, 0.22 + 0.32 * k);
      }
    }
    if (on.pad) {
      for (let b = 0; b < sec.bars; b += 2) {
        const len = Math.min(2, sec.bars - b) * 4 * beat;
        const cut = nextDrop && b + 2 >= sec.bars ? beat : 0;
        for (const st of chords[(b / 2) % 4]) {
          const f = hz(root + 12 + st);
          let l = 0, p1 = R(), p2 = R();
          add(out, sec.start + b * 4 * beat, len - cut, (x) => {
            p1 = (p1 + (f * 1.004) / sr) % 1; p2 = (p2 + (f * 0.996) / sr) % 1;
            const open = sec.name === 'build' ? 0.05 + (0.2 * (x + b * 4 * beat)) / (sec.bars * 4 * beat) : 0.05;
            l += (p1 + p2 - 1 - l) * open;
            return l * 0.09 * Math.min(1, x * 3) * Math.min(1, (len - cut - x) * 8);
          });
        }
      }
    }
    if (on.riser) {
      const len = sec.end - sec.start - (nextDrop ? beat : 0);
      let l = 0, bp = 0;
      add(out, sec.start, len, (x) => {
        const k = x / len;
        const f = 0.05 + 0.75 * k * k;
        const hp = noise() - l - 0.35 * bp; bp += f * hp; l += f * bp;
        return bp * 0.26 * k * k;
      });
    }
    onProgress?.((si + 1) / plan.sections.length);
  });

  // Rumble and room: two short feedback delays, enough to glue it together.
  const d1 = Math.floor(sr * 0.0713), d2 = Math.floor(sr * 0.1131);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    if (i >= d1) wet[i] += wet[i - d1] * 0.42;
    if (i >= d2) wet[i] += wet[i - d2] * 0.35;
    out[i] = Math.tanh((out[i] + wet[i] * 0.5) * 0.9);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < n; i++) out[i] *= 0.89 / peak;
  return { samples: out, sampleRate: sr, plan, kicks, drops: plan.sections.filter((s) => s.name === 'drop').map((s) => s.start) };
}
