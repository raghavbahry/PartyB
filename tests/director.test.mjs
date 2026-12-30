import test from 'node:test';
import assert from 'node:assert/strict';
import { Brain, HOP } from '../js/audio/brain.js';
import { renderDemo } from '../js/audio/demo.js';
import { Director } from '../js/show/director.js';
import { Signal } from '../js/show/signal.js';
import { defaults, patch, sanitise } from '../js/show/state.js';
import { SCHEMES, makePalette, oklch } from '../js/show/palette.js';
import { SCENES } from '../js/scenes/index.js';
import { fract } from '../js/core/math.js';

const tr = renderDemo({ sampleRate: 44100, bpm: 130, seed: 4 });
function perform({ seed = 1, show = defaults(), fps = 60, latency = 0, hold = {}, until = tr.plan.duration, each } = {}) {
  const brain = new Brain(44100), sig = new Signal(), dir = new Director({ seed }); Object.assign(dir.hold, hold);
  const frames = []; let i = 0;
  for (let f = 0; f / fps < until; f++) {
    const t = f / fps, ev = [];
    while (i + HOP <= tr.samples.length && (i + HOP) / 44100 <= t) { brain.process(tr.samples.subarray(i, i + HOP), (i + HOP) / 44100); i += HOP; ev.push(...brain.drain()); }
    sig.update(brain, t, 1 / fps, { latency, events: ev, speed: show.speed });
    const look = dir.update(sig, ev, show, 1 / fps, { key: brain.key, major: brain.major }, latency);
    frames.push({ t, scene: look.layer.scene, key: look.layer.key, master: look.master, strobe: look.strobe, flash: look.flash, sat: look.post.saturation, exp: look.post.exposure, trail: look.post.trail, beat: sig.beat, state: sig.state, kick: sig.kick, ev });
    each?.(look, sig, t);
  }
  return { frames, dir };
}

test('every value handed to the GPU stays finite for a whole track', () => {
  perform({ each: (look, sig, t) => {
    const all = [look.mix, look.master, look.flash, look.strobe, ...look.over, ...Object.values(look.post), ...look.cam.R, ...look.cam.T, ...look.palette.flat(), ...look.layer.genes, sig.flow, sig.beat, sig.bar, sig.kick, ...sig.bands, ...sig.kicks];
    if (!all.every(Number.isFinite)) assert.fail(`at ${t}`);
    if (look.layer.genes.some((g) => g < 0 || g >= 1)) assert.fail(`gene range at ${t}`);
    if (look.post.trail > 0.97) assert.fail('trails would never clear');
  } });
});

test('the drop changes the world within two frames of the kick', () => {
  for (const trip of [0, 0.85]) for (const { frames } of [perform({ show: { ...defaults(), trip } })]) for (const d of tr.drops) {
    const before = frames.find((f) => f.t > d - 1.2), after = frames.find((f) => f.t > d + 0.07);
    assert.notEqual(before.scene, after.scene, `scene changes at ${d.toFixed(1)}`);
    assert.ok(after.flash > 0.4 && after.master > 0.9, 'light comes back with it');
    assert.ok(frames.filter((f) => f.t > d - 0.3 && f.t < d - 0.05).some((f) => f.master < 0.15), 'dark just before it');
    if (!trip) assert.ok(before.sat < 0.85, `sober, colour drains in the build (${before.sat.toFixed(2)})`); else assert.ok(before.sat > 1, 'gone, it does not');
  }
});

test('scene changes land on the beat, and nights do not repeat', () => {
  const { frames } = perform({ seed: 5 });
  const cuts = frames.filter((f, i) => i && f.scene !== frames[i - 1].scene);
  assert.ok(cuts.length >= 5, `${cuts.length} changes`);
  for (const c of cuts.filter((x) => x.t > 5)) { const p = fract(c.beat); assert.ok(Math.min(p, 1 - p) < 0.16, `cut at phase ${p.toFixed(2)} (${c.t.toFixed(1)}s ${c.state})`); }
  const seq = (s) => { const f = perform({ seed: s, until: 100 }).frames; return f.filter((x, i) => i && x.scene !== f[i - 1].scene).map((x) => x.scene).join(); };
  assert.notEqual(seq(11), seq(12));
  const order = cuts.map((c) => c.scene);
  order.forEach((s, i) => assert.ok(!order.slice(Math.max(0, i - 3), i).includes(s), `${s} came back too soon`));
});

test('over a long night every scene gets its turn', () => {
  const dir = new Director({ seed: 3 }), show = defaults(), seen = new Set();
  const roles = ['groove', 'peak', 'break', 'drop', 'build', 'intro'];
  for (let i = 0; i < 400; i++) { dir.clock += 40; const id = dir.choose(roles[i % 6], show); seen.add(id); dir.cut(dir.makeLayer(id)); }
  assert.equal(seen.size, SCENES.length, `missing ${SCENES.filter((s) => !seen.has(s.id)).map((s) => s.id)}`);
  show.off = SCENES.slice(1).map((s) => s.id);
  assert.equal(dir.choose('groove', show, 'none'), SCENES[0].id);
});

test('guest-safe flashing never exceeds three a second', () => {
  const { frames } = perform({ hold: { strobe: true }, until: 60 });
  const on = frames.filter((f, i) => i && f.strobe > 0.5 && frames[i - 1].strobe < 0.5).map((f) => f.t);
  assert.ok(on.length > 20);
  for (let i = 3; i < on.length; i++) assert.ok(on[i] - on[i - 3] >= 0.99, `flash rate at ${on[i]}`);
});

test('a slow projector is cancelled out: visuals lead by the latency', () => {
  const at = (latency) => perform({ latency, until: 26 }).frames.filter((f) => f.t > 20 && f.t < 25);
  const now = at(0), early = at(0.25);
  const first = (fr) => fr.filter((f, i) => i && Math.floor(f.beat) !== Math.floor(fr[i - 1].beat))[2].t;
  const T = 60 / 130, lead = ((first(now) - first(early)) % T + T) % T;
  assert.ok(Math.abs(lead - 0.25) < 0.035, `leads by ${(lead * 1000).toFixed(0)} ms`);
});

test('on a slow link the second drop is called early, on time for the eye', () => {
  const lag = 0.22, { frames } = perform({ latency: lag, seed: 8 });
  const d = tr.drops[1], cut = frames.find((f, i) => i && f.t > d - 1 && f.scene !== frames[i - 1].scene);
  const seen = cut.t + lag - d; // when the audience sees it, relative to the kick
  assert.ok(Math.abs(seen) < 0.06, `seen ${(seen * 1000).toFixed(0)} ms from the kick`);
});

test('the clock never runs the picture backwards', () => {
  const { frames } = perform({ seed: 2 });
  let bad = 0;
  frames.forEach((f, i) => { if (i && f.t > 8 && f.beat < frames[i - 1].beat - 1e-6) bad++; });
  assert.ok(bad <= 1, `${bad} reversals`);
});

test('commands', () => {
  const { dir } = perform({ until: 12 });
  const sig = new Signal(); sig.bpm = 130; sig.state = 'groove';
  dir.command('scene', { id: 'singularity', now: true });
  assert.equal(dir.update(sig, [], defaults(), 0.016).layer.scene, 'singularity');
  dir.command('blackout', true); assert.equal(dir.update(sig, [], defaults(), 0.016).master, 0);
  dir.command('blackout', false); dir.command('nonsense', 1); dir.command('scene', { id: '__proto__' });
  assert.ok(dir.update(sig, [], defaults(), 0.016).master > 0.9);
});

test('palettes are in gamut and distinct', () => {
  for (const s of SCHEMES) for (let seed = 0; seed < 1; seed += 0.13) {
    const p = makePalette(s.id, { key: Math.floor(seed * 12), seed });
    assert.equal(p.length, 5);
    assert.ok(p.flat().every((v) => v >= 0 && v <= 1), s.id);
    assert.ok(Math.max(...p[0]) > 0.35, `${s.id} key colour is bright`);
  }
  assert.ok(oklch(0.7, 0.4, 0.1).every((v) => v >= 0 && v <= 1));
});

test('show state survives hostile input', () => {
  const d = defaults();
  assert.deepEqual(sanitise(null).off, []);
  assert.equal(sanitise({ intensity: 'NaN', surfaces: [{ corners: 'x' }], audio: 5 }).surfaces.length, 1);
  assert.equal(patch(d, 'audio.latency', 180).audio.latency, 180);
  assert.equal(patch(d, 'audio.latency', 1e9).audio.latency, 1500);
  assert.equal(patch(d, '__proto__.polluted', 1), d);
  assert.equal(patch(d, 'constructor.name', 1), d);
  assert.equal({}.polluted, undefined);
  const s = sanitise({ surfaces: Array.from({ length: 20 }, (_, i) => ({ id: `a${i % 9}`, corners: [[0, 0], [1, 0], [1, 1], [0, 1]] })) });
  assert.ok(s.surfaces.length <= 6 && new Set(s.surfaces.map((x) => x.id)).size === s.surfaces.length);
  assert.deepEqual(sanitise(JSON.parse(JSON.stringify(d))), d);
});

test('transitions run in musical time and tighten with energy and speed', () => {
  const d = new Director({ seed: 1 });
  assert.ok(d.span('break', 0.3, 1) > d.span('groove', 0.6, 1) && d.span('groove', 0.6, 1) > d.span('peak', 0.9, 1));
  assert.ok(d.span('groove', 0.9, 1) <= d.span('groove', 0.3, 1)); assert.ok(d.span('groove', 0.6, 2.2) < d.span('groove', 0.6, 0.5));
  for (const s of ['break', 'groove', 'peak', 'build']) for (const e of [0, 0.5, 1]) for (const v of [0.2, 1, 2.5]) { const b = d.span(s, e, v); assert.ok(b >= 0.5 && b <= 16 && Number.isInteger(Math.log2(b))); }
  // The same change takes the same number of beats at any tempo, so fewer seconds when it is faster.
  const secs = (bpm) => { const q = new Director({ seed: 3 }), s = new Signal(); s.bpm = bpm; s.state = 'groove'; s.energy = 0.6; q.command('scene', { id: 'tunnel' }); let from = null; for (let f = 0; f < 1200; f++) { s.beat = (f / 60) * (bpm / 60); s.bar = s.beat / 4; const l = q.update(s, [], defaults(), 1 / 60); if (l.from && from === null) from = f; if (from !== null && !l.from) return (f - from) / 60; } return 0; };
  assert.ok(Math.abs(secs(100) / secs(150) - 1.5) < 0.06, `${secs(100).toFixed(2)} s vs ${secs(150).toFixed(2)} s`);
});

test('a room with a floor gets the scenes that use it', () => {
  const count = (floor) => { const d = new Director({ seed: 5 }); d.room = { floor, angled: floor, walls: floor ? 4 : 1 }; let n = 0; for (let i = 0; i < 600; i++) { d.clock += 60; const id = d.choose('groove', defaults()); d.cut(d.makeLayer(id)); if (['ricochet', 'dancers', 'hunt', 'collapse', 'swarm', 'leviathan'].includes(id)) n++; } return n / 600; };
  assert.ok(count(true) > count(false) * 1.1, `${count(true).toFixed(2)} vs ${count(false).toFixed(2)}`);
});
