import assert from 'node:assert/strict';
import { test } from 'node:test';
import { solveRoom } from '../js/map/geometry.js';
import { Sight } from '../js/map/sight.js';
import { Route, homeWall } from '../js/scenes/flesh.js';
import { GROUPS, SCENES, byId } from '../js/scenes/index.js';
import { WILD, isPeople } from '../js/show/sense.js';
import { DOSES, Trip } from '../js/show/trip.js';
import { build } from './rooms.test.mjs';

const ROOMS = ['80 left, 10 right, 10 floor', '50 left, 40 right, 10 floor', 'five surfaces, all uneven'];
const room = (name) => { const { surfaces } = build(name), r = solveRoom(surfaces, { throwRatio: 1.2, aspect: 16 / 9 }); return { views: r.frames, eye: r.eye, sight: r.sight || new Sight(r.frames, r.eye), floor: r.floor }; };

test('the road a creature takes visits every surface you mapped, however small, and never jumps', () => {
  for (const name of ROOMS) for (const seed of [0.1, 0.42, 0.77]) {
    const R = room(name), road = new Route(R, 1.8, seed), seen = new Set(); let last = null, step = 0;
    for (let i = 0; i <= 600; i++) { const p = road.at((i / 600) * road.long), f = R.sight.on(p); if (f) seen.add(f.i); if (last) step = Math.max(step, Math.hypot(...p.map((x, k) => x - last[k]))); last = p; }
    assert.equal(seen.size, R.views.length, `${name}: seen on ${seen.size} of ${R.views.length}`); assert.ok(step < road.long / 60, `${name}: a jump of ${step.toFixed(2)}`);
    const a = road.at(0), b = road.at(road.long - 1e-6); assert.ok(Math.hypot(...a.map((x, k) => x - b[k])) < 0.02, 'it closes');
  }
});
test('whatever lives on one wall picks a wall, not the floor', () => { for (const name of ROOMS) { const f = homeWall(room(name)); assert.ok(f && f.kind !== 'floor' && f.kind !== 'ceiling', name); } });

const sig = (o = {}) => ({ state: 'groove', tension: 0, energy: 0.7, kick: 0, bar: 1, dropFade: () => 0, ...o }), layer = (seed, scene = 'nest') => ({ key: `${scene}${seed}`, scene, seed });
test('the trip comes on slowly, deepens in a breakdown, and is nothing at all when the slider is at zero', () => {
  const T = new Trip(), run = (t, s, want = 0.85, hold = 1) => { let o; for (let i = 0; i < t * 60; i++) o = T.update(s, layer(0.3), want, hold, 1 / 60); return o; };
  const early = run(3, sig()).a[0], late = run(40, sig()).a[0], deep = run(12, sig({ state: 'break' })).a[0]; assert.ok(late > early * 1.2, `${early} ${late}`); assert.ok(deep > late, `${late} ${deep}`);
  const off = run(20, sig(), 0); for (const v of [...off.a, off.fold, off.trail]) assert.ok(Math.abs(v) < 0.02, `still on: ${v}`);
});
test('dancers stay readable: people get a fraction of what creatures get', () => { const at = (hold) => { const T = new Trip(); let o; for (let i = 0; i < 1800; i++) o = T.update(sig(), layer(0.3), 1, hold, 1 / 60); return o; }; const a = at(1), b = at(0.22); assert.ok(b.a[0] < a.a[0] * 0.3 && b.a[3] < a.a[3] * 0.3 && b.fold < 0.01); });
test('nothing in the trip flashes or runs away, through a whole build and drop', () => {
  for (let k = 0; k < 24; k++) { const T = new Trip(); let age = 99, last = null; for (let i = 0; i < 60 * 40; i++) { const t = i / 60, st = t < 10 ? 'groove' : t < 20 ? 'break' : t < 28 ? 'build' : t < 36 ? 'drop' : 'peak'; if (t >= 28) age = t - 28; const o = T.update(sig({ state: st, tension: st === 'build' ? (t - 20) / 8 : 0, bar: t / 2, dropFade: (s) => Math.exp(-age / s) }), layer(k / 24 + 0.01), 1, 1, 1 / 60); for (const v of [...o.a, ...o.b, o.fold, o.trail, o.t]) assert.ok(Number.isFinite(v)); assert.ok(o.trail <= 0.965 && o.fold <= 1 && o.a.every((v) => v >= 0 && v < 3.2)); if (last) assert.ok(Math.abs(o.fold - last.fold) < 0.12 && Math.abs(o.trail - last.trail) < 0.06, 'it drifts, it does not blink'); last = o; } }
  assert.ok(new Set(DOSES.map((d) => d.kind)).size >= 5);
});
test('every reel is in one group on the phone, and the wild ones are not dancers', () => {
  const ids = GROUPS.flatMap((g) => g.ids); assert.deepEqual([...ids].sort(), SCENES.map((s) => s.id).sort()); for (const id of WILD) assert.ok(byId[id] && !isPeople(id), id);
  assert.equal(GROUPS[0].name, 'Indian'); assert.equal(GROUPS[1].name, 'Slow burn'); assert.equal(GROUPS[2].name, 'Late show'); // the phone's two dancer switches count on this order
});
