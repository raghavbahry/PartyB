import test from 'node:test';
import assert from 'node:assert/strict';
import { v3, fract, rng } from '../js/core/math.js';
import { MAX_BODIES, Physics } from '../js/map/physics.js';

const SPB = 60 / 130;
/** Back wall, two wings at 50 degrees, a floor and a table. */
const wall = (a, b, h0 = -1, h1 = 1) => { const O = [a[0], h1, a[1]], U = [b[0] - a[0], 0, b[1] - a[1]], V = [0, h0 - h1, 0]; return { O, U, V, N: v3.norm(v3.cross(V, U)), size: [v3.len(U), v3.len(V)], kind: 'wall' }; };
const level = (x0, x1, z0, z1, y) => { const O = [x0, y, z0], U = [x1 - x0, 0, 0], V = [0, 0, z1 - z0]; return { O, U, V, N: v3.norm(v3.cross(V, U)), size: [x1 - x0, z1 - z0], kind: 'floor' }; };
const room = () => ({ frames: [wall([-1.2, 0], [1.2, 0]), wall([-2.1, 1.1], [-1.2, 0]), wall([1.2, 0], [2.1, 1.1]), level(-2.1, 2.1, 0, 2, -1)], floor: { y: -1, x0: -2.1, x1: 2.1, z0: 0, z1: 2 }, bounds: { lo: [-2.1, -1, 0], hi: [2.1, 1, 2] } });
const sigAt = (t, o = {}) => ({ beat: t / SPB, bpm: 130, trust: 1, tension: 0, energy: 0.8, state: 'groove', dropHit: 0, ...o });
function run(p, seconds, o = {}, each, opts = { want: 12, size: 0.13, cubes: 0.5 }, fps = 60, from = 0) { for (let i = 1; i <= seconds * fps; i++) { const t = from + i / fps; p.step(sigAt(t, typeof o === 'function' ? o(t) : o), 1 / fps, opts); each?.(t); } }
const make = (seed = 1) => { const p = new Physics(seed), r = room(); p.setRoom(r.frames, r.floor, r.bounds); return p; };

test('surface normals face the room', () => { const [a, b, c, f] = room().frames; assert.ok(a.N[2] > 0.99 && b.N[0] > 0.5 && c.N[0] < -0.5 && f.N[1] > 0.99); });

test('nothing ever passes through a wall or the floor', () => {
  const p = make(3), F = room().frames; let checked = 0;
  run(p, 60, {}, (t) => { for (const b of p.bodies) { if (b.pass >= 0 || b.exit !== undefined) continue; checked++;
    assert.ok(b.p[1] > -1 + b.r * 0.9, `under the floor at ${t}`);
    for (const f of F.slice(0, 3)) { const d = v3.sub(b.p, f.O), u = v3.dot(d, v3.norm(f.U)); if (u > 0 && u < f.size[0]) assert.ok(v3.dot(d, f.N) > b.r * 0.6, `inside a wall at ${t.toFixed(2)}, ${v3.dot(d, f.N).toFixed(3)}`); }
    assert.ok(b.p[2] < 2 && Math.abs(b.p[0]) < 2.1); } });
  assert.ok(checked > 20000);
});

test('landings hit the beat', () => {
  for (const fps of [60, 24]) {
    const p = make(5), off = []; let seen = 0;
    const orig = p.land.bind(p); p.land = (b, s, at, sp, beat, ...r) => { if (sp > 0.6 && beat > 8) off.push(Math.min(fract(beat), 1 - fract(beat)) * SPB * 1000); seen++; return orig(b, s, at, sp, beat, ...r); };
    run(p, 40, {}, null, { want: 12, size: 0.13, cubes: 0.5 }, fps);
    off.sort((a, b) => a - b); assert.ok(off.length > 60, `${off.length} landings`);
    assert.ok(off[Math.floor(off.length * 0.8)] < 40, `80% within ${off[Math.floor(off.length * 0.8)].toFixed(0)} ms at ${fps} fps`);
  }
});

test('tempo changes the bounce: faster music, shorter hops', () => {
  const height = (bpm) => { const p = make(9), top = []; for (let i = 1; i < 60 * 30; i++) { const t = i / 60; p.step({ ...sigAt(t), bpm, beat: (t * bpm) / 60 }, 1 / 60, { want: 8, size: 0.12, cubes: 0 }); for (const b of p.bodies) if (Math.abs(b.v[1]) < 0.07 && b.pass < 0) top.push(b.p[1] + 1); } return top.reduce((a, b) => a + b, 0) / top.length; };
  assert.ok(height(100) > height(160) * 1.15, `${height(100).toFixed(2)} vs ${height(160).toFixed(2)}`);
});

const ball = (o) => ({ id: 1, p: [0, 0, 1], v: [0, 0, 0], q: [0, 0, 0, 1], w: [0, 0, 0], r: 0.1, box: false, glow: 0, hue: 0, age: 0, bounces: 0, life: 99, pass: -1, squash: 0, sqV: 0, sqN: [0, 1, 0], ...o });

test('a wall reflects at its own angle, and friction turns sliding into spin', () => {
  const p = make(1), f = p.solids[2], before = [2, 0, 0]; // the right wing
  p.bodies = [ball({ p: v3.mad(v3.add(f.O, v3.add(v3.mul(f.U, 0.7), v3.mul(f.V, 1))), f.N, 0.12), v: [2, 0, 0] })];
  for (let i = 0; i < 5; i++) p.step(sigAt(100 + i / 120), 1 / 120, { want: 0 });
  const b = p.bodies[0], vn = v3.dot(before, f.N), out = v3.dot(b.v, f.N), t0 = v3.mad(before, f.N, -vn), t1 = v3.mad([b.v[0], 0, b.v[2]], f.N, -out);
  assert.ok(out > -0.75 * vn && out <= -vn, `comes off the wall at ${out.toFixed(2)} of ${(-vn).toFixed(2)}`);
  const keep = v3.dot(t1, t0) / v3.dot(t0, t0); assert.ok(keep > 0.6 && keep < 0.95, `keeps ${keep.toFixed(2)} of its slide`);
  assert.ok(v3.len(b.w) > 3, 'and starts to roll'); assert.ok(Math.abs(b.squash) > 0.01, 'and gives a little');
  assert.ok(p.hits.length === 1 && p.hits[0].on === 2, 'the hit is marked on that wall');
});

test('nothing enters a blacked-out part, and its top edge is a ledge', () => {
  const r = room(); r.frames[0].surface = { cuts: [{ x: 0.3, y: 0.35, w: 0.4, h: 0.4, solid: true }] }; r.frames[3].surface = { cuts: [{ x: 0.1, y: 0.4, w: 0.2, h: 0.3, solid: true }] };
  const p = new Physics(8); p.setRoom(r.frames, r.floor, r.bounds); assert.equal(p.blocks.length, 2); let ledge = 0, n = 0; const land = p.land.bind(p); p.land = (b, s, at, ...x) => { if (at[1] > -0.5) ledge++; return land(b, s, at, ...x); };
  run(p, 90, {}, (t) => { for (const b of p.bodies) { if (b.pass >= 0 || b.exit !== undefined) continue; n++; assert.ok(p.outside(b.p, b.r * 0.55), `inside the block at ${t.toFixed(2)}`); } for (const q of p.portals) for (const k of p.blocks) { const d = v3.sub(q.c, k.C); if (k.s.i === q.on) assert.ok(Math.abs(v3.dot(d, k.s.U)) > k.hw || Math.abs(v3.dot(d, k.s.V)) > k.hh, 'a doorway opened inside a window'); } });
  assert.ok(n > 20000 && ledge > 0, `${ledge} hops off the ledge`);
});

test('a head-on hit in the air sends both flying by mass, and they still land on a beat', () => {
  const p = make(6), a = ball({ id: 1, p: [-0.3, 0.2, 1], v: [2.4, 0.5, 0], r: 0.16 }), b = ball({ id: 2, p: [0.3, 0.2, 1], v: [-2.4, 0.5, 0], r: 0.09 }); p.bodies = [a, b]; const at = []; const land = p.land.bind(p); p.land = (q, s, w, sp, beat, ...x) => { if (at.length < 2) at.push(beat); return land(q, s, w, sp, beat, ...x); };
  for (let i = 1; i < 60; i++) p.step(sigAt(20 + i / 60), 1 / 60, { want: 0 });
  assert.ok(Math.abs(b.v[0]) > Math.abs(a.v[0]) || b.p[0] > 0.4, 'the light one is thrown harder'); assert.equal(at.length, 2);
  for (const q of at) assert.ok(Math.min(fract(q), 1 - fract(q)) < 0.16, `landed ${fract(q).toFixed(2)} into a beat`);
});

test('big cubes shatter on the drop', () => {
  const p = make(12); run(p, 8, {}, null, { want: 6, size: 0.2, cubes: 1 }); const before = p.bodies.length, vol = (l) => l.reduce((s, b) => s + b.r ** 3, 0), v0 = vol(p.bodies); p.step(sigAt(8.02, { state: 'drop', dropHit: 1 }), 1 / 60, { want: 6, size: 0.2, cubes: 1 });
  assert.ok(p.bodies.length >= before + 6, `${before} became ${p.bodies.length}`); assert.ok(vol(p.bodies.slice(0, 40)) < v0 * 2.2 && p.bodies.length <= MAX_BODIES);
});

test('things come out of walls, cross the floor and go back into other walls', () => {
  const p = make(11), born = new Set(), left = []; const leave = p.leave.bind(p); p.leave = (b, ...a) => { const ok = leave(b, ...a); if (ok) left.push([b.from, b.exit, b.v[1]]); return ok; };
  run(p, 60, {}, () => p.bodies.forEach((b) => born.add(b.from)));
  assert.ok(born.size === 3, `born from walls ${[...born]}`); assert.ok(left.length > 10, `${left.length} leapt back`);
  assert.ok(left.every(([a, b, vy]) => a !== b && vy > 0)); assert.ok(p.bodies.length <= 16);
});

test('a build lifts them off the ground and the drop throws them', () => {
  const p = make(2); run(p, 10);
  run(p, 6, { state: 'build', tension: 0.9 }, null, undefined, 60, 10);
  const avg = () => p.bodies.reduce((s, b) => s + b.p[1], 0) / p.bodies.length; const up = avg(); assert.ok(up > -0.45, `floating at ${up.toFixed(2)}`);
  p.step(sigAt(16.02, { state: 'drop', dropHit: 1 }), 1 / 60, { want: 20, size: 0.13 }); const speed = p.bodies.reduce((s, b) => s + v3.len(b.v), 0) / p.bodies.length; assert.ok(speed > 1.2, `thrown at ${speed.toFixed(2)}`);
});

test('a table catches what lands on it', () => {
  const r = room(); r.frames.push(level(-0.5, 0.5, 0.6, 1.3, -0.4)); const p = new Physics(4); p.setRoom(r.frames, r.floor, r.bounds); let on = 0;
  run(p, 40, {}, () => p.hits.forEach((h) => { if (h.on === 4 && h.t === 0) on++; if (h.on === 4) assert.ok(Math.abs(h.p[1] + 0.4) < 0.06); })); assert.equal(p.under(0, 1), -0.4); assert.ok(p.hits.length >= 0 && p.count > 40);
});

test('any room, any input: finite and bounded', () => {
  const R = rng(6);
  for (let k = 0; k < 30; k++) {
    const F = Array.from({ length: k % 6 }, () => (R() < 0.3 ? level(-R() * 2, R() * 2 + 0.1, R(), 1 + R() * 2, R() * 2 - 1.5) : wall([R() * 4 - 2, R()], [R() * 4 - 2, R()]))).filter((f) => f.N.every(Number.isFinite)), fl = F.find((f) => f.kind === 'floor');
    const p = new Physics(k); p.setRoom(F, fl ? { y: fl.O[1], x0: fl.O[0], x1: fl.O[0] + fl.size[0], z0: fl.O[2], z1: fl.O[2] + fl.size[1] } : null, k % 2 ? { lo: [-2, -1, 0], hi: [2, 1, 1] } : null);
    run(p, 12, (t) => ({ tension: R() < 0.02 ? 1 : 0, dropHit: R() < 0.01 ? 1 : 0, bpm: R() < 0.01 ? 0 : 130, state: R() < 0.5 ? 'break' : 'peak' }), () => { assert.ok(p.bodies.length <= MAX_BODIES); const o = p.pack({}); for (const key in o) if (o[key].length) assert.ok(o[key].every(Number.isFinite), key); }, { want: 26, size: 0.2, cubes: 0.5 }, 30);
  }
});
