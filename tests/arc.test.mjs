import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Brain, HOP } from '../js/audio/brain.js';
import { rng } from '../js/core/math.js';
import { throughMic } from '../tools/mic.mjs';

const SR = 44100;
/**
 * The hard kind of dance record: a soft kick under loud shakers and congas, pads and a voice
 * that are louder than the drums, and no riser, roll or crash to announce anything.
 * `plan`: [bars, 'k' kick, 'b' bass, 's' shaker, 'c' conga, 'p' pad].
 */
function record(plan, { bpm = 120, steps = [0, 1, 2, 3], soft = 0.5, seed = 3 } = {}) {
  const T = 60 / bpm, bars = plan.reduce((s, p) => s + p[0], 0), x = new Float32Array(Math.ceil((bars * 4 * T + 1) * SR)), R = rng(seed), at = []; let b0 = 0;
  const put = (t, n, f) => { const i0 = Math.round(t * SR); for (let i = 0; i < n * SR && i0 + i < x.length; i++) x[i0 + i] += f(i / SR); };
  for (const [n, parts] of plan) {
    at.push(b0 * 4 * T); for (let b = b0; b < b0 + n; b++) {
      const B = b * 4 * T, has = (c) => parts.includes(c);
      if (has('k')) for (const q of steps) { let ph = 0; put(B + q * T, 0.32, (t) => { ph += (48 + 95 * Math.exp(-t * 36)) / SR; return soft * Math.sin(ph * 6.2832) * Math.exp(-t * 8.5); }); }
      if (has('b')) for (const q of [0.5, 1.5, 2.5, 3.25]) put(B + q * T, 0.4 * T, (t) => 0.22 * Math.sin(6.2832 * 55 * t) * Math.min(1, t * 90) * Math.min(1, (0.4 * T - t) * 60));
      if (has('s')) for (let q = 0; q < 4; q += 0.25) { let h = 0; put(B + q * T, 0.06, (t) => { const n1 = R() * 2 - 1, y = n1 - h; h = n1; return 0.09 * y * Math.exp(-t * 60); }); }
      if (has('c')) for (const [q, f] of [[0.5, 330], [1.25, 260], [2.25, 210], [2.75, 330], [3.5, 260]]) put(B + q * T, 0.2, (t) => 0.13 * Math.sin(6.2832 * f * t) * Math.exp(-t * 17));
      if (has('p')) put(B, 4 * T, (t) => { let s = 0; for (const f of [220, 261.6, 329.6, 440]) s += Math.sin(6.2832 * f * t) + 0.5 * Math.sin(12.566 * f * t + 1); return 0.055 * s * Math.min(1, t * 6) * Math.min(1, (4 * T - t) * 6); });
    } b0 += n;
  }
  return { x, at, T };
}
/** `T`: play the part of the beat network too, for rhythms no kick detector could count. */
function listen(x, opts, T = 0) { const y = opts ? throughMic(x, SR, opts) : x.map((v) => v * 0.6), B = new Brain(SR), ev = []; let f = 0; for (let i = 0; i + HOP <= y.length; i += HOP) { if (T) for (; f * 0.02 + 0.045 < (i + HOP) / SR; f++) { const p = (f * 0.02) / T, d = Math.abs(p - Math.round(p)) * T, one = Math.round(p) % 4 === 0, hit = Math.exp(-((d / 0.014) ** 2)); B.hear(f * 0.02, one ? 0.03 : 0.75 * hit, one ? 0.75 * hit : 0.02, 0.33); } B.process(y.subarray(i, i + HOP), (i + HOP) / SR); ev.push(...B.drain().filter((e) => ['drop', 'state', 'fakeout'].includes(e.type))); } return { ev, B }; }
const drops = (ev) => ev.filter((e) => e.type === 'drop' && !e.chorus && e.strength > 0.45), breaks = (ev) => ev.filter((e) => e.type === 'state' && e.state === 'break');
const near = (list, t, before, after) => list.some((e) => e.time > t - before && e.time < t + after);

for (const [name, mic] of [['on the desk', null], ['through a mic across the room', {}], ['over a crowd', { crowd: 0.35 }]]) test(`deep house: finds the drop that nobody announces, ${name}`, () => {
  const { x, at, T } = record([[16, 'kbscp'], [16, 'scp'], [12, 'kbscp'], [8, 'p'], [8, 'kbscp']]), { ev } = listen(x, mic), D = drops(ev);
  assert.ok(near(breaks(ev), at[1], 0.3, 8 * T), 'hears the floor go'); assert.ok(near(D, at[2], 0.3, 2.6 * T), `first drop at ${at[2]}: ${D.map((e) => e.time.toFixed(1))}`); assert.ok(near(D, at[4], 0.3, 2.6 * T), `second drop at ${at[4]}: ${D.map((e) => e.time.toFixed(1))}`);
  const stray = D.filter((e) => e.time > 6 && ![at[2], at[4]].some((t) => e.time > t - 0.4 && e.time < t + 3 * T)); assert.ok(stray.length <= (mic?.crowd ? 1 : 0), `strays ${stray.map((e) => e.time.toFixed(1))}`);
});
test('club music without a kick on every beat still has a floor', () => {
  const { x, at, T } = record([[12, 'kbsp'], [12, 'p'], [12, 'kbsp']], { bpm: 134, steps: [0, 1.5, 2.5], soft: 1 }), { ev } = listen(x, {}, T), D = drops(ev);
  assert.ok(near(breaks(ev), at[1], 0.3, 9 * T), 'break'); assert.ok(near(D, at[2], 0.3, 2.6 * T), D.map((e) => e.time.toFixed(1)).join());
});
test('a bar without a kick is a fill, not a drop', () => { const { x } = record([[15, 'kbscp'], [1, 'scp'], [15, 'kbscp'], [1, 'scp'], [12, 'kbscp']]), { ev } = listen(x, {}); assert.equal(drops(ev).filter((e) => e.time > 6).length, 0); });
test('a breakdown keeps the tempo it came in with, and counts towards the next drop', () => {
  const { x, at } = record([[16, 'kbscp'], [16, 'p'], [4, 'kbscp']]), y = throughMic(x, SR, {}), B = new Brain(SR); let held = 0, n = 0, squeeze = 0, middle = 0;
  for (let i = 0; i + HOP <= y.length; i += HOP) { const t = (i + HOP) / SR; B.process(y.subarray(i, i + HOP), t); B.drain(); if (t > at[1] + 6 && t < at[2]) { n++; if (Math.abs(B.bpm - 120) < 1.5) held++; } if (t > at[2] - 2.5 && t < at[2] - 0.2) squeeze = Math.max(squeeze, B.tension); if (t > at[1] + 9 && t < at[1] + 11) middle = Math.max(middle, B.tension); }
  assert.ok(held / n > 0.95, `tempo held ${(held / n).toFixed(2)}`); assert.ok(squeeze > middle + 0.15, `it leans in before bar 16: ${middle.toFixed(2)} then ${squeeze.toFixed(2)}`);
});
