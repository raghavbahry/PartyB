import test from 'node:test';
import assert from 'node:assert/strict';
import { Brain, HOP } from '../js/audio/brain.js';
import { renderDemo } from '../js/audio/demo.js';
import { throughMic } from '../tools/mic.mjs';
import { fract, rng } from '../js/core/math.js';

const cache = new Map();
const track = (o) => {
  const k = JSON.stringify(o);
  if (!cache.has(k)) cache.set(k, renderDemo({ sampleRate: 44100, ...o }));
  return cache.get(k);
};


function run(samples, sr, opts) {
  const brain = new Brain(sr, opts);
  const events = [], log = [];
  for (let i = 0; i + HOP <= samples.length; i += HOP) {
    const t = (i + HOP) / sr;
    brain.process(samples.subarray(i, i + HOP), t);
    for (const e of brain.drain()) events.push(e);
    if (((i / HOP) | 0) % 9 === 0) log.push({ t, bpm: brain.bpm, beat: brain.beatPos, bar: brain.barAt(t), state: brain.state, tension: brain.tension, conf: brain.conf, energy: brain.energy, kp: brain.kickPresence });
  }
  return { brain, events, log };
}

/** Worst beat error in milliseconds after the lock period, over kicks only. */
function phaseError(tr, log, from) {
  const T = 60 / tr.plan.bpm;
  const errs = log.filter((l) => l.t > from).map((l) => {
    let e = fract(l.beat) - fract(l.t / T);
    if (e > 0.5) e -= 1; if (e < -0.5) e += 1;
    return e * T * 1000;
  }).sort((a, b) => Math.abs(a) - Math.abs(b));
  const mean = errs.reduce((a, b) => a + b, 0) / errs.length;
  return { mean, p95: Math.abs(errs[Math.floor(errs.length * 0.95)]) };
}

for (const [label, mic] of [['clean feed', null], ['mic across the room', {}], ['tiny mic, no bass at all, noisy', { hp: 220, noise: 0.05, gain: 0.02 }]]) {
  for (const bpm of [124, 132, 146]) {
    test(`tempo, beat and drops at ${bpm} BPM, ${label}`, () => {
      const tr = track({ bpm, seed: bpm });
      const x = mic ? throughMic(tr.samples, tr.sampleRate, mic) : tr.samples;
      const { events, log } = run(x, tr.sampleRate);

      const end = log[log.length - 1];
      assert.ok(Math.abs(end.bpm - bpm) < 0.4, `tempo ${end.bpm.toFixed(2)} vs ${bpm}`);
      const lock = log.find((l) => Math.abs(l.bpm - bpm) < 1.2);
      assert.ok(lock && lock.t < 8, `locked at ${lock?.t}`);
      const pe = phaseError(tr, log, 12);
      assert.ok(pe.p95 < 28, `beat error p95 ${pe.p95.toFixed(1)} ms, mean ${pe.mean.toFixed(1)} ms`);

      const drops = events.filter((e) => e.type === 'drop' && e.strength > 0.5);
      for (const d of tr.drops) {
        const hit = drops.find((e) => Math.abs(e.time - d) < 0.12);
        assert.ok(hit, `drop at ${d.toFixed(1)}s found; got ${drops.map((e) => e.time.toFixed(1))}`);
      }
      const wrong = drops.filter((e) => !tr.drops.some((d) => Math.abs(e.time - d) < 0.12));
      assert.equal(wrong.length, 0, `false drops at ${wrong.map((e) => e.time.toFixed(1))}`);

      // Builds are recognised before the drop arrives.
      for (const s of tr.plan.sections.filter((q) => q.name === 'build')) {
        assert.ok(log.some((l) => l.t > s.start && l.t < s.end && l.state === 'build'), `build seen in ${s.start.toFixed(0)}..${s.end.toFixed(0)}`);
      }
      // Bar one is right after the first drop.
      const barErr = log.filter((l) => l.t > tr.drops[0] + 1).map((l) => Math.abs(((l.bar - l.t / (240 / bpm)) % 1 + 1.5) % 1 - 0.5));
      assert.ok(barErr.every((e) => e < 0.05), 'bars aligned');
    });
  }
}

test('silence reads as silence and never crashes', () => {
  const { brain, events } = run(new Float32Array(44100 * 6), 44100);
  assert.equal(brain.state, 'silence');
  assert.equal(events.filter((e) => e.type === 'kick' || e.type === 'drop').length, 0);
  assert.ok([brain.energy, brain.tension, brain.centroid, ...brain.spectrum].every(Number.isFinite));
});

test('garbage input stays finite', () => {
  const R = rng(1), x = new Float32Array(44100 * 4);
  for (let i = 0; i < x.length; i++) x[i] = (R() - 0.5) * (i % 9000 < 40 ? 50 : 0.3);
  const { brain, log } = run(x, 44100);
  assert.ok(log.every((l) => Number.isFinite(l.beat) && Number.isFinite(l.energy)));
  assert.ok(brain.bpm === 0 || (brain.bpm > 80 && brain.bpm < 185));
});

test('tonality: finds the key of the demo track', () => {
  // Root 45 is A; the chords are A minor / F / G / Dm-ish.
  const tr = track({ bpm: 132, seed: 132 });
  const { brain, events } = run(tr.samples.subarray(0, 44100 * 60), 44100);
  const related = new Set(['9false', '0true', '4false', '5true', '2false', '7true']); // Am and its neighbours
  assert.ok(related.has(`${brain.key}${brain.major}`), `key ${brain.key} ${brain.major}; ${events.filter((e) => e.type === 'key').length} changes`);
});

test('tap tempo takes over', () => {
  const b = new Brain(44100);
  for (let i = 0; i < 6; i++) b.tap(1 + i * 0.4);
  assert.ok(Math.abs(b.bpm - 150) < 0.01);
});
