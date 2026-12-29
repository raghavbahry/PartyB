import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Pulse, Taster, unpack } from '../js/audio/nets.js';
import { Brain, HOP } from '../js/audio/brain.js';
import { rng } from '../js/core/math.js';
import { throughMic } from '../tools/mic.mjs';

const open = (n) => { const b = readFileSync(new URL(`../nets/${n}.bin`, import.meta.url)); return unpack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const beatNet = open('beat'), SR = 44100;

/** A small band. Each pattern is one bar: what is struck, and where in the bar (in beats). */
function band({ bpm, bar = 4, seconds = 26, swing = 0, kick = [], snare = [], hat = [], low = [], high = [], chord = [], melody = [], push = 0 }) {
  const x = new Float32Array(seconds * SR), R = rng(9), spb = 60 / bpm, add = (t, len, f) => { const a = Math.round(t * SR), n = Math.min(x.length - a, Math.round(len * SR)); for (let i = 0; i < n; i++) if (a + i >= 0) x[a + i] += f(i / SR, i); };
  const noise = () => R() * 2 - 1, note = (hz, amp, decay) => (t) => amp * Math.exp(-t * decay) * (Math.sin(6.2832 * hz * t) + 0.4 * Math.sin(12.566 * hz * t) + 0.2 * Math.sin(18.85 * hz * t)) * Math.min(1, t * 300);
  const drum = (f0, f1, amp, decay) => (t) => amp * Math.exp(-t * decay) * Math.sin(6.2832 * (f1 * t + ((f0 - f1) / 40) * (1 - Math.exp(-40 * t)))), at = (b, k) => { const beat = Math.floor(b), f = b - beat; return (k * bar + beat + (swing && Math.abs(f - 0.5) < 0.01 ? 0.5 + swing : f)) * spb + push * (R() - 0.5); };
  const roots = [220, 174.6, 130.8, 196]; const beats = []; for (let k = 0; (k + 1) * bar * spb < seconds; k++) {
    for (let b = 0; b < bar; b++) beats.push((k * bar + b) * spb); const root = roots[k % 4];
    for (const b of kick) add(at(b, k), 0.35, drum(140, 48, 0.8, 11)); for (const b of low) add(at(b, k), 0.4, drum(110, 70, 0.6, 9)); for (const b of high) add(at(b, k), 0.12, drum(420, 330, 0.35, 32));
    for (const b of snare) { let y = 0; add(at(b, k), 0.2, (t) => { y = noise() * 0.6 - y * 0.2; return Math.exp(-t * 22) * (y + 0.3 * Math.sin(1200 * t)); }); } for (const b of hat) { let p = 0; add(at(b, k), 0.05, (t) => { const n = noise(), o = n - p; p = n; return 0.16 * Math.exp(-t * 80) * o; }); }
    for (const b of chord) for (const m of [1, 1.26, 1.5]) add(at(b, k), 0.9, note(root * m, 0.14, 4)); for (const [b, m] of melody) add(at(b, k), 0.7, note(root * m, 0.2, 5)); add(k * bar * spb, bar * spb, note(root / 4, 0.18, 0.8));
  }
  return { x, beats, bpm, bar };
}
const every = (n, step, from = 0) => Array.from({ length: Math.round(n / step) }, (_, i) => from + i * step);
const SONGS = {
  'house, 126': { bpm: 126, kick: every(4, 1), snare: [1, 3], hat: every(4, 1, 0.5) },
  'drum and bass, 172': { bpm: 172, kick: [0, 2.5], snare: [1, 3], hat: every(4, 0.5) },
  'hip-hop, 88': { bpm: 88, kick: [0, 0.75, 2.5], snare: [1, 3], hat: every(4, 0.5) },
  'rock, 142': { bpm: 142, kick: [0, 2, 2.5], snare: [1, 3], hat: every(4, 0.5), chord: every(4, 0.5) },
  'pop, 104': { bpm: 104, kick: [0, 1.5, 2], snare: [1, 3], hat: every(4, 0.5), chord: [0, 2], melody: [[0, 2], [0.5, 2.25], [1.5, 2.5], [3, 2]] },
  'dholak in eight (keherwa), 98': { bpm: 98, low: [0, 1.5, 2.5], high: [0.5, 1, 2, 3, 3.5], snare: [1, 3], chord: [0], melody: [[0, 2], [1, 2.25], [2, 2.5], [3, 2.25]] },
  'bhangra dhol and claps, 100': { bpm: 100, swing: 0.14, low: [0, 2.5, 3], high: every(4, 0.5), snare: [1, 3], melody: [[0, 2], [1, 2], [2, 2.25], [3, 2]] },
  'reggaeton, 94': { bpm: 94, kick: every(4, 1), snare: [0.75, 1.5, 2.75, 3.5], hat: every(4, 0.5) },
  'swing, 150': { bpm: 150, swing: 0.17, hat: [0, 1, 1.5, 2, 3, 3.5], kick: [0, 2], snare: [1, 3], chord: [1.5, 3], melody: [[0, 2], [1, 2.5], [2, 3], [3, 2.5]] },
  'waltz, no drums, 126': { bpm: 126, bar: 3, chord: [1, 2], melody: [[0, 1], [0, 2], [1, 2.5], [2, 3]] },
  'ballad, piano only, 72': { bpm: 72, push: 0.012, chord: [0, 2], melody: [[0, 2], [1, 2.5], [2, 3], [3, 2.25], [3.5, 2]] },
};
for (const [name, plan] of Object.entries(SONGS)) test(`finds the beat through a room: ${name}`, () => {
  const { x: dry, beats, bpm } = band(plan), x = throughMic(dry, SR), net = new Pulse(beatNet, SR), B = new Brain(SR), got = []; let last = null, n = 0;
  for (let k = 0; k + HOP <= x.length; k += HOP) { net.push(x.subarray(k, k + HOP), (at, b, d, l) => B.hear(at / SR, b, d, l)); n = k + HOP; B.process(x.subarray(k, k + HOP), n / SR); B.drain(); if (!B.bpm) continue; const f = Math.floor(B.beatPos); if (last !== null && f > last) got.push(n / SR - ((B.beatPos - f) * 60) / B.bpm); last = f; }
  const ratio = B.bpm / bpm, step = [0.5, 1, 2].reduce((a, r) => (Math.abs(ratio - r) < Math.abs(ratio - a) ? r : a)); assert.ok(Math.abs(ratio / step - 1) < 0.03, `heard ${B.bpm.toFixed(1)} for ${bpm}`);
  const grid = step === 2 ? beats.flatMap((t) => [t, t + 30 / bpm]) : beats, late = got.filter((t) => t > 9 && t < 24).map((t) => { const e = Math.min(...grid.map((g) => Math.abs(g - t))); return e; }), good = late.filter((e) => e < 0.07).length / late.length; assert.ok(late.length > 8 && good > 0.8, `${(good * 100).toFixed(0)}% of ${late.length} beats within 70 ms`);
});

test('tells a dance floor from a piano, and never claims to be sure of silence', () => {
  const tags = open('tags'), hear = (x) => { const T = new Taster(tags, SR), B = new Brain(SR); for (let k = 0, h = 0; k + HOP <= x.length; k += HOP, h++) { T.push(x.subarray(k, k + HOP)); B.process(x.subarray(k, k + HOP), (k + HOP) / SR); if (h % 172 === 171 && T.ready) B.taste(T.taste()); } return B.palate; };
  const club = hear(band(SONGS['house, 126']).x), piano = hear(band(SONGS['ballad, piano only, 72']).x), hush = hear(new Float32Array(12 * SR));
  assert.ok(piano.feel.tender > club.feel.tender + 0.15, `piano ${piano.feel.tender.toFixed(2)} club ${club.feel.tender.toFixed(2)}`); assert.ok(club.vigour > piano.vigour, 'more vigour'); assert.ok(!hush.style || hush.sure < 0.5, `silence is ${hush.style} ${hush.sure}`);
});
