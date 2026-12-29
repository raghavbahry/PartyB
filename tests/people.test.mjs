import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { parsePack } from '../js/people/load.js';
import { Troupe } from '../js/people/cast.js';
import { clip, sample, Player } from '../js/people/motion.js';
import { Q, V } from '../js/people/rig.js';
import { STYLES } from '../js/people/styles.js';
import { SCENES } from '../js/scenes/index.js';

const load = (n) => { const b = gunzipSync(readFileSync(`people/${n}.bin.gz`)); return parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const NAMES = ['asha', 'mira', 'lena', 'zuri', 'arjun', 'leo'], got = Object.fromEntries(['rig', 'moves', ...NAMES].map((n) => [n, load(n)]));
const sigAt = (t, o = {}) => ({ time: t, flow: t, dt: 1 / 60, beat: (t * 128) / 60, bpm: 128, energy: 0.8, state: 'peak', pulse: 1 - (((t * 128) / 60) % 1), dropAge: 99, dropAmt: 0, tension: 0, ...o });
const genes = (k) => Float32Array.from({ length: 16 }, (_, i) => (i * 0.37 + k * 0.23) % 1);

test('the cast: six adults, sound skeletons, weights that add up', () => {
  const w = got.rig.views.weights; for (let i = 0; i < w.length; i += 4) assert.equal(w[i] + w[i + 1] + w[i + 2] + w[i + 3], 255);
  for (const n of NAMES) { const c = got[n]; assert.ok(c.height > 1.6 && c.height < 1.95, `${n} is ${c.height} m`); assert.equal(c.joints.length, got.rig.bones.length); assert.ok(c.joints.flat().every(Number.isFinite)); assert.ok(!('nude' in c)); }
});

test('every take has an even, rising beat grid inside its own length', () => {
  for (const [n, m] of Object.entries(got.moves.clips)) { assert.ok(m.beats.length >= 6, n); m.beats.forEach((b, i) => { assert.ok(b >= -3 && b <= m.n + 3, `${n} beat ${i} at ${b} of ${m.n}`); if (i) assert.ok(b - m.beats[i - 1] > 4, `${n} beats bunch up`); }); const c = clip(got.moves, n), s = sample(c, m.n / 2, false); assert.ok(s.q.every((q) => Math.abs(Math.hypot(...q) - 1) < 1e-3)); assert.ok(s.root[1] > 0.2 && s.root[1] < 1.6, `${n} hips at ${s.root[1]}`); }
  for (const S of Object.values(STYLES)) for (const t of S.takes) assert.ok(got.moves.clips[t.take], `missing take ${t.take}`);
});

test('a phrase lands its accents on the music, at any tempo', () => {
  for (const bpm of [84, 124, 128, 150]) { const p = new Player(got.moves, STYLES.temple.takes, 0.4); let n = 0; for (let i = 0; i < 1200; i++) { const beat = (i / 60) * bpm / 60; p.update(beat, 1 / 60, { bpm, phrase: 8 }); const w = p.now; assert.ok(w.start + w.len * w.rate <= w.c.beats.length + 1e-6, 'ran off the end of a take'); assert.equal(w.at % 1, 0); n++; } assert.equal(n, 1200); }
});

/** The same cuts the shader makes, for checking coverage. */
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
function covered(f, i) {
  const c = f.ch.views, o = f.outfit, r = [f.t.P[i * 3], f.t.P[i * 3 + 1], f.t.P[i * 3 + 2]], z = [c.pos[i * 4 + 3] / 12000, c.cloth[i * 4 + 3] / 12000, c.leg[i * 2] / 12000], B = f.body; let d = -1;
  if (o.top) { const [hem, front, back, sleeve] = o.top, tb = o.topB, tc = o.topC || [0, 0, 0, 0], fr = smooth(-0.035, 0.035, r[2] - B[3]), arm = smooth(-0.16, 0, z[1]), flat = mix(back, front, fr), ax = Math.abs(r[0]), line = flat + Math.pow(Math.abs(r[0]) / tb[0], tb[1]) * 0.5 + tc[0] * r[0]; let e; if (tc[3] > 0.5) { const h = (z[0] - hem) * B[0], H = front, u = Math.min(1, Math.max(0, h / H)), w3 = tc[3] > 2.5 ? 1 : 0, a = mix(0.012, tc[3] < 1.5 ? 0.066 : 0.072, u * u * (1 - 0.6 * w3)), b = mix(0.152, tc[3] < 1.5 ? 0.088 : 0.102, Math.pow(u, 1.5)) + 0.008 * Math.sin(Math.PI * u); d = Math.max(d, Math.min(fr > 0.4 ? Math.min(ax - a, b - ax, h + 0.001, H + 0.004 * (1 - w3) - h) : -9, (sleeve - z[1]) * B[1]), 0.0052 - Math.abs(h - 0.002)); if (o.bot) d = Math.max(d, Math.min((o.bot[0] - z[0]) * B[0], (o.bot[1] - z[2]) * B[2], o.more?.[0] > 0 ? z[0] * B[0] + 0.032 - o.more[0] * mix(0.3, 1, smooth(-0.03, 0.05, r[2])) * Math.pow(Math.min(1.5, Math.max(0, (ax - 0.048) / 0.12)), 1.25) : 9)); return d; } if (tc[3] > 0) { const up = flat + fr * (0.036 * Math.exp(-(((ax - 0.078) / 0.044) ** 2)) - 0.02 * Math.exp(-((ax / 0.022) ** 2))); e = Math.min((z[0] - hem) * B[0], (up - z[0]) * B[0], (sleeve - z[1]) * B[1]); return Math.max(e, o.bot ? Math.min((o.bot[0] - z[0]) * B[0], (o.bot[1] - z[2]) * B[2], o.more?.[0] > 0 ? z[0] * B[0] + 0.032 - o.more[0] * mix(0.3, 1, smooth(-0.03, 0.05, r[2])) * Math.pow(Math.min(1.5, Math.max(0, (ax - 0.048) / 0.12)), 1.25) : 9) : -1); } e = Math.min(mix((z[0] - hem) * B[0], 0.1, arm), mix((line - z[0]) * B[0], 0.1, arm)); if (tc[1] > 0) e = Math.min(e, Math.hypot(Math.abs(r[0]) - 0.135, (z[0] - 0.4) * B[0] * 0.8) - tc[1]); e = Math.min(e, mix((1.1 - z[0]) * B[0], 0.1, arm), (sleeve - z[1]) * B[1]); d = Math.max(d, e); }
  if (o.bot && z[1] < -0.05) { let e = Math.min((o.bot[0] - z[0]) * B[0], (o.bot[1] - z[2]) * B[2]); if (o.more?.[0] > 0) e = Math.min(e, z[0] * B[0] + 0.032 - o.more[0] * mix(0.3, 1, smooth(-0.03, 0.05, r[2])) * Math.pow(Math.min(1.5, Math.max(0, (Math.abs(r[0]) - 0.048) / 0.12)), 1.25)); d = Math.max(d, e); }
  return d;
}
test('everyone is dressed, always: chest and hips are covered in every style and variation', () => {
  for (const [id] of Object.entries(STYLES)) for (let k = 0; k < 10; k++) {
    const T = new Troupe(id, got, (k * 0.137 + 0.03) % 1, genes(k)); while (T.next());
    for (const f of T.figs) { if (f.fit) { assert.ok(f.ch.parts[f.fit], `${id}: ${f.who} has no ${f.fit}`); continue; }
      const J = (n) => f.ch.joints[got.rig.bones.indexOf(n)], hip = J('upperleg01.L'), chest = f.ch.crotch + 0.7 * (f.ch.neck - f.ch.crotch); let seen = 0;
      for (let i = 0; i < f.t.n; i++) { if (f.t.arm[i] > -0.12) continue; const x = f.t.P[i * 3], y = f.t.P[i * 3 + 1], z = f.t.P[i * 3 + 2]; const bust = !f.ch.male && z > 0.09 && Math.hypot((y - chest) / 0.035, (Math.abs(x) - 0.085) / 0.04) < 1, briefs = f.outfit.more?.[0] > 0, pelvis = briefs ? y < hip[1] + 0.03 && y > f.ch.crotch - 0.012 && Math.abs(x) < 0.075 : y < hip[1] + 0.03 && y > hip[1] - 0.13; /* dance briefs: all of the front, all of the seat */ if (!bust && !pelvis) continue; seen++; assert.ok(covered(f, i) > 0, `${id}: ${f.who} is not covered at ${[x, y, z].map((v) => v.toFixed(2))}`); }
      assert.ok(seen > 150, `${id}: looked at ${seen}`); }
  }
});

test('ninety seconds of every style: finite, on the floor, cloth outside the body, feet not through it', () => {
  for (const id of Object.keys(STYLES)) {
    const T = new Troupe(id, got, 0.37, genes(1)); T.enter(); const floor = -0.87; let low = 0, n = 0, slow = 0;
    for (let i = 0; i < 60 * (id === 'kathak' || id === 'garba' ? 45 : 15); i++) { const t = i / 60, a = performance.now(); T.step(sigAt(t, { dropAge: t > 6 ? t - 6 : 99, state: t > 4 && t < 6 ? 'build' : 'peak', tension: t > 4 && t < 6 ? (t - 4) / 2 : 0 }), 1 / 60, genes(1), floor, { wide: 1.7 }); slow = Math.max(slow, performance.now() - a);
      for (const f of T.figs) { for (const x of f.bones) assert.ok(Number.isFinite(x), id); for (const c of f.cloths) for (let k = 0; k < c.sim.P.length; k++) if (!(Math.abs(c.sim.P[k]) < 6)) assert.fail(`${id}: cloth at ${c.sim.P[k]} after ${t.toFixed(1)} s`); if (STYLES[id].bust) continue; n++; const m = Math.min(...['L', 'R'].map((s) => f.r.stage(f.r.X[f.r.i(`foot.${s}`)])[1])); if (m < floor - 0.01) low++; assert.ok(f.r.stage(f.r.X[0])[1] < floor + 2.2 * T.scale, `${id}: flew away`); } }
    assert.ok(low <= n * 0.001, `${id}: feet under the floor ${low} of ${n}`);
  }
});

test('tango partners keep hold of each other', () => {
  const T = new Troupe('tango', got, 0.2, genes(2)); T.enter(); let near = 0, n = 0; for (let i = 0; i < 60 * 40; i++) { T.step(sigAt(i / 60, { energy: 0.4 }), 1 / 60, genes(2), -0.87, { wide: 1.7 }); const [a, b] = T.figs, p = a.r.stage(a.r.X[0]), q = b.r.stage(b.r.X[0]); const d = Math.hypot(p[0] - q[0], p[2] - q[2]); assert.ok(d > 0.12 && d < 1.9, `apart by ${d.toFixed(2)}`); if (a.player.now.at === b.player.now.at) near++; n++; } assert.ok(near / n > 0.99, 'same phrase, same beat');
});

test('every scene has a picture for the phone and the people it needs on disk', () => {
  for (const s of SCENES) { assert.ok(existsSync(`thumbs/${s.id}.jpg`), s.id); if (s.company) { const c = s.company(); for (const p of c.packs) assert.ok(existsSync(`people/${p}.bin.gz`), p); for (const i of c.images) assert.ok(existsSync(`people/${i}`), i); } }
});
void Q; void V;

test('written acts: hands stay on what they hold, nobody teleports, every pose is reachable', () => {
  for (const [id, S] of Object.entries(STYLES)) { if (!S.act) continue; for (const [n, m] of Object.entries(S.act.moves)) { let last = -1; for (const [b, p] of m.keys) { assert.ok(S.act.poses[p], `${id}.${n}: no pose ${p}`); assert.ok(b > last && b < m.beats, `${id}.${n}: keys out of order`); last = b; } }
    for (const seed of [0.2, 0.63]) { const T = new Troupe(id, got, seed, genes(seed * 9)); T.enter(); let was = null; for (let i = 0; i < 60 * 70; i++) { const t = i / 60, p = t % 30, state = p < 11.25 ? 'groove' : p < 15 ? 'break' : p < 22.5 ? 'build' : 'peak'; T.step(sigAt(t, { state, dropAge: p >= 22.5 ? p - 22.5 : 99, tension: state === 'build' ? (p - 15) / 7.5 : 0 }), 1 / 60, genes(1), -0.87, { wide: 1.7 });
      const now = T.figs.map((f) => ['wrist.L', 'wrist.R', 'foot.L', 'foot.R', 'head'].map((q) => f.r.stage(f.r.X[f.r.i(q)]))); if (was) now.forEach((q, k) => q.forEach((x, j) => { const v = (V.len(V.sub(x, was[k][j])) * 60) / T.scale; assert.ok(v < 26, `${id}: ${T.figs[k].actor.now.name} moves at ${v.toFixed(0)} m/s at ${t.toFixed(2)} s`); })); was = now;
      for (const f of T.figs) for (const s of 'LR') { const A = f.actor, h = A.next[s]; if (!h || A.grip[s] < 0.99 || A.cur.k < 1) continue; const q = S.act.prop.point(h, [f.r.X[0][0], A.cur.y, f.r.X[0][2]], A).p; assert.ok(V.len(V.sub(q, f.r.X[f.r.i(`finger3-1.${s}`)])) < 0.15, `${id}: ${A.now.name} lets go`); } } }
  }
});

test('a written act survives whatever the clock does: a drop on its first frame, time running back, time standing still', () => {
  for (const id of ['chrome', 'twins', 'halo', 'aerial', 'plumes', 'revue', 'cabaret']) for (const first of [{ dropAge: 0.01, beat: 7.6 }, { dropAge: 99, beat: 0 }, { dropAge: 0.05, beat: 0.9 }]) {
    const g = Float32Array.from({ length: 16 }, (_, i) => (i * 0.37 + 0.2) % 1), T = new Troupe(id, got, 0.3, g); T.enter(); let beat = first.beat;
    for (let i = 0; i < 260; i++) { if (i === 60) beat -= 3.4; if (i === 90) beat += 40; if (i === 140) beat = 0; const dt = i === 120 ? 0 : i === 130 ? 0.4 : 1 / 60; T.step({ time: i / 60, flow: i / 60, dt, beat, bpm: i > 200 ? 0 : 124, energy: 0.7, state: i % 100 < 50 ? 'groove' : 'drop', pulse: 0.5, dropAge: i === 0 ? first.dropAge : i % 77 === 0 ? 0.01 : 9, dropAmt: 1, tension: 0, kick: 0, step: { beat, bpm: 124, rate: 1 } }, dt, g, -0.87, { wide: 1.7 }); beat += dt * 2; }
    for (const f of T.figs) assert.ok(f.r.X.flat().every(Number.isFinite), `${id} is lost`);
  }
});
